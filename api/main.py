"""Vocara API: serves the built frontend and the interpreter endpoints."""
import os
from pathlib import Path

from fastapi import FastAPI, WebSocket
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .hands import hub
from .interpreters import from_env
from .rules import interpret as rules_interpret
from .schemas import InterpretRequest, InterpretResponse

STATIC_DIR = Path(os.getenv("STATIC_DIR", Path(__file__).resolve().parent.parent / "static"))
INTERPRETER, LLM_INFO = from_env()
LOG_TRANSCRIPTS = os.getenv("VOCARA_LOG_TRANSCRIPTS") == "1"

app = FastAPI(title="Vocara")


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": INTERPRETER.name, **LLM_INFO}


def pick_transcript(first: str, alternatives: list) -> str:
    """Of the recognizer's guesses, take the first one the rules understand fully (e.g. "open Claude"
    over "open cloud nine"); otherwise the one with the fewest unknown parts. Ties keep the recognizer's order."""
    candidates = [first] + [a for a in alternatives if a and a.strip() and len(a) <= 2000 and a != first]

    def score(text):
        r = rules_interpret(text)
        return (len(r["unmatched"]), -len(r["actions"]))

    return min(candidates, key=score) if len(candidates) > 1 else first


@app.post("/interpret", response_model=InterpretResponse)
def interpret(req: InterpretRequest):
    # Rules parser is the default and the fallback; the LLM tier only runs when a key is set.
    transcript = pick_transcript(req.transcript, req.alternatives)
    result = INTERPRETER.interpret(transcript, req.lang)
    # Transcripts stay out of the logs unless VOCARA_LOG_TRANSCRIPTS=1 (debugging only).
    said = repr(req.transcript) if LOG_TRANSCRIPTS else f"{len(req.transcript)} chars"
    print(f"[interpret] {said} -> {len(result['actions'])} actions, {len(result['unmatched'])} unmatched, "
          f"mode={result['mode']}, lang={req.lang}", flush=True)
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
