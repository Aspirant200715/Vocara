"""Request and response shapes for the interpreter (see CLAUDE.md action schema)."""
from typing import Literal, Optional

from pydantic import BaseModel, Field


class InterpretRequest(BaseModel):
    transcript: str = Field(min_length=1, max_length=2000)
    confidence: Optional[float] = None
    lang: str = "en-IN"


class InterpretResponse(BaseModel):
    transcript: str
    mode: Literal["rules", "ai"] = "rules"
    actions: list[dict] = []
    unmatched: list[str] = []
    note: Optional[str] = None  # e.g. why AI mode fell back to Basic mode
