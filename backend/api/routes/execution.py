"""
/execute – run code and return the full trace.
/execute/ws – WebSocket variant that streams steps one by one.
"""
from __future__ import annotations

import json
import logging

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from backend.core.sandbox import sandbox_manager
from backend.models.trace import ExecuteRequest, ExecuteResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/execute", tags=["execution"])


@router.post("", response_model=ExecuteResponse)
async def execute(req: ExecuteRequest):
    """
    Execute user code inside a sandboxed Docker container and return the
    complete trace as a list of steps.
    """
    try:
        session_id = await sandbox_manager.get_or_create_session(req.session_id)
        result = await sandbox_manager.execute(session_id, req.source)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Unexpected error during execution")
        raise HTTPException(status_code=500, detail="Internal server error") from exc

    return {
        "session_id": session_id,
        "steps": result.get("steps", []),
        "error": result.get("error"),
        "total_steps": len(result.get("steps", [])),
    }


@router.websocket("/ws")
async def execute_ws(websocket: WebSocket):
    """
    WebSocket endpoint – streams each TraceStep as it is produced so the UI
    can animate execution in real time.

    Client sends:  {"source": "...", "session_id": "..."|null}
    Server sends:  one JSON message per step, then {"done": true}
    """
    await websocket.accept()
    try:
        data = await websocket.receive_json()
        source = data.get("source", "")
        session_id = data.get("session_id")

        session_id = await sandbox_manager.get_or_create_session(session_id)

        # Send session_id back immediately so client can reuse it
        await websocket.send_json({"event": "session", "session_id": session_id})

        result = await sandbox_manager.execute(session_id, source)

        for step in result.get("steps", []):
            await websocket.send_json({"event": "step", "data": step})

        await websocket.send_json({
            "event": "done",
            "error": result.get("error"),
            "total_steps": len(result.get("steps", [])),
        })

    except WebSocketDisconnect:
        logger.info("WebSocket client disconnected")
    except Exception as exc:
        logger.exception("WebSocket error")
        try:
            await websocket.send_json({"event": "error", "detail": str(exc)})
        except Exception:
            pass
    finally:
        await websocket.close()
