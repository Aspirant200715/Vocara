"""Interpreter tiers. RulesInterpreter is the default and always the fallback; LLMInterpreter is optional.

LLM_PROVIDER=none|gemini|groq, LLM_API_KEY, LLM_MODEL, LLM_TIMEOUT (seconds), LLM_RATE_PER_MIN.
Check the provider's current free-tier limits, terms and model names before relying on it.
"""
import json
import logging
import os
import time
from collections import OrderedDict, deque
from typing import Callable, Optional

import httpx
from pydantic import ValidationError

from . import rules
from .actions import validate_action

log = logging.getLogger("vocara.llm")

DEFAULT_MODELS = {"gemini": "gemini-2.5-flash", "groq": "llama-3.3-70b-versatile"}

# Examples come from the rules interpreter itself, so the LLM learns exactly the tested output shape.
EXAMPLE_PHRASES = [
    "open wikipedia and search elon musk",
    "open Claude, new chat, type hello, send it",
    "go to the SpaceX section",
    "click on the send button",
    "show numbers",
    "click 3",
    "scroll down a lot",
    "go back",
    "press control c",
    "stop",
]

SYSTEM_PROMPT = """You turn a spoken computer command into JSON actions for a voice-control app.
Reply with one JSON object only: {"actions": [...], "unmatched": [...]}.

Action types (use only these, with exactly these fields):
- {"type": "open_url", "url": "https://..."}            open a website (https only)
- {"type": "open_app", "name": "<app>"}                 apps: %(apps)s
- {"type": "search", "query": "<text>"}
- {"type": "goto_section", "heading": "<heading>"}      jump to a heading on the current page
- {"type": "click", "label": "<visible label>"}
- {"type": "show_numbers"} / {"type": "hide_numbers"} / {"type": "click_number", "n": <1-99>}
- {"type": "type", "text": "<text to type, as the user said it>"}
- {"type": "press", "keys": "<enter | ctrl+c | send | new_chat ...>"}
- {"type": "scroll", "direction": "up|down|left|right|top|bottom", "amount": <1-50>}
- {"type": "back"} / {"type": "stop"} / {"type": "stop_listening"}
- {"type": "dictation", "on": true|false} / {"type": "confirm"}

Rules: keep the user's order. Keep the user's wording and casing inside text and query. Anything you
cannot map to an action goes in "unmatched" as the user's words. Never invent other action types.
The user may speak English, Hinglish or Hindi.

Examples:
%(examples)s"""


def build_system_prompt() -> str:
    from .config import KNOWN_APPS

    examples = "\n".join(
        f"{p!r} -> " + json.dumps({k: v for k, v in rules.interpret(p).items() if k in ("actions", "unmatched")})
        for p in EXAMPLE_PHRASES
    )
    return SYSTEM_PROMPT % {"apps": ", ".join(KNOWN_APPS), "examples": examples}


class RulesInterpreter:
    name = "rules"

    def interpret(self, transcript: str, lang: str = "en-IN") -> dict:
        return rules.interpret(transcript)


class LLMInterpreter:
    """Rules first; the LLM only handles transcripts the rules could not fully understand."""

    name = "ai"

    def __init__(self, provider: str, api_key: str, model: Optional[str] = None, timeout: float = 6.0,
                 rate_per_min: int = 20, transport: Optional[Callable[[str, str], str]] = None):
        self.provider, self.api_key = provider, api_key
        self.model = model or DEFAULT_MODELS.get(provider, "")
        self.timeout, self.rate_per_min = timeout, rate_per_min
        self.transport = transport or self._http
        self.rules = RulesInterpreter()
        self.cache: OrderedDict = OrderedDict()
        self.calls: deque = deque()
        self.system = build_system_prompt()

    # -------------------------------------------------------------- providers
    def _http(self, system: str, user: str) -> str:
        if self.provider == "gemini":
            r = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent",
                headers={"x-goog-api-key": self.api_key},
                json={"systemInstruction": {"parts": [{"text": system}]},
                      "contents": [{"role": "user", "parts": [{"text": user}]}],
                      "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}},
                timeout=self.timeout,
            )
            r.raise_for_status()
            return r.json()["candidates"][0]["content"]["parts"][0]["text"]
        if self.provider == "groq":
            r = httpx.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"model": self.model, "temperature": 0, "response_format": {"type": "json_object"},
                      "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]},
                timeout=self.timeout,
            )
            r.raise_for_status()
            return r.json()["choices"][0]["message"]["content"]
        raise ValueError(f"unknown LLM provider {self.provider!r}")

    # -------------------------------------------------------------- helpers
    def _allow_call(self) -> bool:
        now = time.monotonic()
        while self.calls and now - self.calls[0] > 60:
            self.calls.popleft()
        if len(self.calls) >= self.rate_per_min:
            return False
        self.calls.append(now)
        return True

    @staticmethod
    def _parse(raw: str, transcript: str) -> dict:
        data = json.loads(raw)
        if not isinstance(data, dict) or not isinstance(data.get("actions", []), list):
            raise ValueError("answer is not an object with an actions list")
        actions = [validate_action(a) for a in data.get("actions", [])]
        unmatched = data.get("unmatched", [])
        unmatched = [str(u) for u in (unmatched if isinstance(unmatched, list) else [unmatched]) if str(u).strip()]
        if not actions and not unmatched:
            raise ValueError("empty answer")
        return {"transcript": transcript, "mode": "ai", "actions": actions, "unmatched": unmatched}

    def interpret(self, transcript: str, lang: str = "en-IN") -> dict:
        ruled = self.rules.interpret(transcript)
        if not ruled["unmatched"]:  # fully understood (or empty): no need to spend an LLM call
            return ruled
        key = (transcript.strip().lower(), lang)
        if key in self.cache:
            self.cache.move_to_end(key)
            return {**self.cache[key], "transcript": transcript}
        if not self._allow_call():
            return {**ruled, "note": "AI rate limit reached, so Basic mode answered."}
        try:
            result = self._parse(self.transport(self.system, f"Language: {lang}\nCommand: {transcript}"), transcript)
        except (httpx.HTTPError, json.JSONDecodeError, ValidationError, KeyError, IndexError, TypeError, ValueError) as err:
            log.warning("LLM fell back to rules: %s: %s", type(err).__name__, err)
            return {**ruled, "note": "AI mode could not answer, so Basic mode did."}
        self.cache[key] = result
        if len(self.cache) > 256:
            self.cache.popitem(last=False)
        return result


def from_env() -> tuple:
    """(interpreter, info) from environment variables. Missing pieces mean rules mode, never an error."""
    provider = os.getenv("LLM_PROVIDER", "none").strip().lower()
    key = os.getenv("LLM_API_KEY", "").strip()
    usable = provider in DEFAULT_MODELS and key and key != "your-key-here"
    info = {"provider": provider, "key_set": bool(usable)}
    if not usable:
        return RulesInterpreter(), info
    return LLMInterpreter(provider, key, model=os.getenv("LLM_MODEL") or None,
                          timeout=float(os.getenv("LLM_TIMEOUT", "6")),
                          rate_per_min=int(os.getenv("LLM_RATE_PER_MIN", "20"))), info
