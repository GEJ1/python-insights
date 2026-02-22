"""
Python Insights – Sandbox Runner
=================================
A *tiny* FastAPI app that runs INSIDE each Docker container.
It receives code from the main API, traces it with sys.settrace,
and returns the serialized steps.

The main API never exposes this server to the internet –
it's only reachable on localhost:18xxx from the host machine.
"""

from __future__ import annotations

from fastapi import FastAPI
from pydantic import BaseModel

from backend.core.tracer import trace_code

app = FastAPI(title="Python Insights Sandbox Runner", docs_url=None, redoc_url=None)


class RunRequest(BaseModel):
    source: str


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/run")
def run(req: RunRequest):
    result = trace_code(req.source)
    return result


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)  # noqa: S104
