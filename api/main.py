"""Vocara API: serves the built frontend and the interpreter endpoints."""
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .schemas import InterpretRequest, InterpretResponse

STATIC_DIR = Path(os.getenv("STATIC_DIR", Path(__file__).resolve().parent.parent / "static"))
LLM_PROVIDER = os.getenv("LLM_PROVIDER", "none")

app = FastAPI(title="Vocara")


@app.get("/api/health")
def health():
    return {"status": "ok", "mode": "rules" if LLM_PROVIDER == "none" else "ai"}


@app.post("/interpret", response_model=InterpretResponse)
def interpret(req: InterpretRequest):
    # Phase 1 stub: echo the transcript. The rules parser lands in Phase 2.
    print(f"[interpret] {req.transcript!r} confidence={req.confidence} lang={req.lang}", flush=True)
    return InterpretResponse(transcript=req.transcript)


if STATIC_DIR.is_dir():
    app.mount("/assets", StaticFiles(directory=STATIC_DIR / "assets"), name="assets")

    @app.get("/{path:path}")
    def spa(path: str):
        candidate = STATIC_DIR / path
        if path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(STATIC_DIR / "index.html")
