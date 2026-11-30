"""Vocara API: serves the built frontend and the interpreter endpoints."""
import os
from pathlib import Path

from fastapi import FastAPI, WebSocket
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .hands import hub
from .rules import interpret as interpret_rules
from .schemas import InterpretRequest, InterpretResponse

STATIC_DIR = Path(os.getenv("STATIC_DIR", Path(__file__).resolve().parent.parent / "static"))
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "none")

app = FastAPI(title="Vocara")


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "rules" if LLM_PROVIDER == "none" else "ai"}


@app.post("/interpret", response_model=InterpretResponse)
def interpret(req: InterpretRequest):
    # Rules parser is the default and the fallback; the optional LLM tier arrives in Phase 5.
    result = interpret_rules(req.transcript)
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
