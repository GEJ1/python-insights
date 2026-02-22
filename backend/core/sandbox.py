"""
Python Insights – Docker Sandbox Orchestrator
==============================================
Manages per-session Docker containers that execute untrusted user code.

Each session maps to one container.  The container runs a minimal FastAPI
"runner" server on a private port.  The main API forwards code to it via HTTP
and streams back the trace result.

Container lifecycle
-------------------
    create  → start → run code (idempotent) → (optional) destroy after TTL

Security model
--------------
* No network access for sandbox containers (--network=none).
* Read-only filesystem with a single writable /tmp tmpfs.
* CPU and memory limits enforced via Docker resource constraints.
* Each container is owned by one session; sessions time out after TTL.
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
import uuid
from typing import Any

import httpx

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------
SANDBOX_IMAGE = "python-insights-sandbox:latest"
SANDBOX_PORT = 8001          # port inside container
API_TIMEOUT = 30.0           # seconds to wait for a trace result
SESSION_TTL = 600            # seconds before an idle session is destroyed
MAX_SESSIONS = 50            # max concurrent containers

# DEV_MODE=true  → skip Docker; use a single sandbox_runner already listening
# on DEV_RUNNER_URL (default http://127.0.0.1:8001)
DEV_MODE = os.getenv("DEV_MODE", "false").lower() in ("1", "true", "yes")
DEV_RUNNER_URL = os.getenv("DEV_RUNNER_URL", "http://127.0.0.1:8001")


# ---------------------------------------------------------------------------
# Session registry
# ---------------------------------------------------------------------------
class _Session:
    def __init__(self, session_id: str, container_id: str, host_port: int) -> None:
        self.session_id = session_id
        self.container_id = container_id
        self.host_port = host_port
        self.last_used = time.monotonic()

    @property
    def base_url(self) -> str:
        return f"http://127.0.0.1:{self.host_port}"

    def touch(self) -> None:
        self.last_used = time.monotonic()

    def is_expired(self, ttl: float = SESSION_TTL) -> bool:
        return (time.monotonic() - self.last_used) > ttl


class SandboxManager:
    """Async-safe manager for sandbox containers."""

    def __init__(self) -> None:
        self._sessions: dict[str, _Session] = {}
        self._lock = asyncio.Lock()
        self._port_pool = iter(range(18000, 18000 + MAX_SESSIONS))

    # ------------------------------------------------------------------
    # Public API
    # ------------------------------------------------------------------

    async def get_or_create_session(self, session_id: str | None = None) -> str:
        """Return a session_id with a running sandbox container."""
        if DEV_MODE:
            # In dev mode all requests share one local runner process.
            sid = session_id or "dev-session"
            async with self._lock:
                if sid not in self._sessions:
                    self._sessions[sid] = _Session(sid, "local", 8001)
                    self._sessions[sid].host_port = int(DEV_RUNNER_URL.rsplit(":", 1)[-1])
                self._sessions[sid].touch()
            return sid

        async with self._lock:
            if session_id and session_id in self._sessions:
                self._sessions[session_id].touch()
                return session_id
            return await self._create_session()

    async def execute(self, session_id: str, source: str) -> dict:
        """
        Send *source* to the sandbox container and return the trace result.
        Raises RuntimeError if the session does not exist.
        """
        if DEV_MODE:
            async with httpx.AsyncClient(timeout=API_TIMEOUT) as client:
                response = await client.post(
                    f"{DEV_RUNNER_URL}/run",
                    json={"source": source},
                )
                response.raise_for_status()
                return response.json()

        async with self._lock:
            session = self._sessions.get(session_id)
            if session is None:
                raise RuntimeError(f"Session {session_id!r} not found.")
            session.touch()

        async with httpx.AsyncClient(timeout=API_TIMEOUT) as client:
            response = await client.post(
                f"{session.base_url}/run",
                json={"source": source},
            )
            response.raise_for_status()
            return response.json()

    async def destroy_session(self, session_id: str) -> None:
        async with self._lock:
            session = self._sessions.pop(session_id, None)
        if session:
            await _stop_container(session.container_id)

    async def cleanup_expired(self) -> None:
        """Remove expired sessions.  Call periodically from a background task."""
        async with self._lock:
            expired = [sid for sid, s in self._sessions.items() if s.is_expired()]
        for sid in expired:
            logger.info("Destroying expired session %s", sid)
            await self.destroy_session(sid)

    # ------------------------------------------------------------------
    # Internal
    # ------------------------------------------------------------------

    async def _create_session(self) -> str:
        if len(self._sessions) >= MAX_SESSIONS:
            raise RuntimeError("Maximum number of concurrent sessions reached.")

        session_id = str(uuid.uuid4())
        host_port = next(self._port_pool)

        container_id = await _start_container(host_port)
        self._sessions[session_id] = _Session(session_id, container_id, host_port)

        # Wait for the container's runner to become healthy
        await _wait_healthy(host_port)

        logger.info("Created session %s → container %s (port %d)",
                    session_id, container_id[:12], host_port)
        return session_id


# ---------------------------------------------------------------------------
# Docker helpers (thin wrappers around the CLI to avoid docker-py dependency)
# ---------------------------------------------------------------------------

async def _start_container(host_port: int) -> str:
    """Start a sandbox container and return its container ID."""
    cmd = [
        "docker", "run", "--detach",
        "--network=none",
        "--read-only",
        "--tmpfs", "/tmp:size=64m",
        "--memory=256m",
        "--cpus=0.5",
        "--pids-limit=64",
        "--security-opt=no-new-privileges",
        "-p", f"127.0.0.1:{host_port}:{SANDBOX_PORT}",
        SANDBOX_IMAGE,
    ]
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    stdout, stderr = await proc.communicate()
    if proc.returncode != 0:
        raise RuntimeError(f"Failed to start container: {stderr.decode()}")
    return stdout.decode().strip()


async def _stop_container(container_id: str) -> None:
    proc = await asyncio.create_subprocess_exec(
        "docker", "rm", "-f", container_id,
        stdout=asyncio.subprocess.DEVNULL,
        stderr=asyncio.subprocess.DEVNULL,
    )
    await proc.wait()


async def _wait_healthy(host_port: int, retries: int = 20, delay: float = 0.5) -> None:
    """Poll the container's /health endpoint until it responds."""
    url = f"http://127.0.0.1:{host_port}/health"
    async with httpx.AsyncClient(timeout=2.0) as client:
        for _ in range(retries):
            try:
                r = await client.get(url)
                if r.status_code == 200:
                    return
            except httpx.ConnectError:
                pass
            await asyncio.sleep(delay)
    raise RuntimeError(f"Sandbox on port {host_port} did not become healthy.")


# ---------------------------------------------------------------------------
# Singleton
# ---------------------------------------------------------------------------
sandbox_manager = SandboxManager()
