"""Vocara API: serves the built frontend and the interpreter endpoints."""
import os
from pathlib import Path

from fastapi import FastAPI, WebSocket
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .hands import hub
from .interpreters import from_env
from .schemas import InterpretRequest, InterpretResponse

STATIC_DIR = Path(os.getenv("STATIC_DIR", Path(__file__).resolve().parent.parent / "static"))
INTERPRETER, LLM_INFO = from_env()

app = FastAPI(title="Vocara")


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": INTERPRETER.name, **LLM_INFO}


@app.post("/interpret", response_model=InterpretResponse)
def interpret(req: InterpretRequest):
    # Rules parser is the default and the fallback; the LLM tier only runs when a key is set.
    result = INTERPRETER.interpret(req.transcript, req.lang)
    print(f"[interpret] {req.transcript!r} -> {len(result['actions'])} actions, "
          f"{len(result['unmatched'])} unmatched (confidence={req.confidence}, lang={req.lang})", flush=True)
    return InterpretResponse(**result)


@app.websocket("/ws/hands")
async def ws_hands(ws: WebSocket, role: str = "ui", token: str = ""):
    await ws.accept()
    if role == "agent":
        await hub.agent_session(ws, token)
    else:
        await hub.ui_session(ws, token)


if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        candidate = STATIC_DIR / path
        if path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
