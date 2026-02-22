"""
Python Insights – Main FastAPI application
==========================================
Entry point for the primary API server (not the sandbox runner).

Start with:
    uvicorn backend.main:app --reload --port 8000
"""

from __future__ import annotations

import asyncio
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.routes.execution import router as execution_router
from backend.core.sandbox import sandbox_manager

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

app = FastAPI(
    title="Python Insights API",
    description="Visualize Python execution with memory graphs and AI explanations.",
    version="0.1.0",
)

# ---------------------------------------------------------------------------
# CORS – allow the Next.js dev server on port 3000
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Routers
# ---------------------------------------------------------------------------
app.include_router(execution_router)


# ---------------------------------------------------------------------------
# Lifecycle
# ---------------------------------------------------------------------------
@app.on_event("startup")
async def _startup() -> None:
    logger.info("Python Insights API starting up.")
    asyncio.create_task(_cleanup_loop())


@app.on_event("shutdown")
async def _shutdown() -> None:
    logger.info("Python Insights API shutting down.")


async def _cleanup_loop() -> None:
    """Background task: destroy idle sandbox containers every 60 seconds."""
    while True:
        await asyncio.sleep(60)
        try:
            await sandbox_manager.cleanup_expired()
        except Exception:
            logger.exception("Error during session cleanup")


# ---------------------------------------------------------------------------
# Health
# ---------------------------------------------------------------------------
@app.get("/health", tags=["meta"])
def health():
    return {"status": "ok"}


@app.get("/", tags=["meta"])
def root():
    return {"message": "Python Insights API – see /docs for the OpenAPI UI."}
