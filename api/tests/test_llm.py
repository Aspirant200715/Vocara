"""The LLM tier with a fake transport. No network, no key."""
import json

import httpx
import pytest

from api.interpreters import LLMInterpreter, RulesInterpreter, build_system_prompt, from_env

LOOSE = "could you bring up the encyclopedia and find out about the guy who runs spacex"
GOOD = json.dumps({"actions": [{"type": "open_url", "url": "https://en.wikipedia.org"},
                               {"type": "search", "query": "Elon Musk"}], "unmatched": []})


class Fake:
    def __init__(self, reply):
        self.reply, self.calls = reply, 0

    def __call__(self, system, user):
        self.calls += 1
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply


def make(reply, **kw):
    fake = Fake(reply)
    return LLMInterpreter("gemini", "k", transport=fake, **kw), fake


def test_loose_command_returns_valid_ai_actions():
    llm, _ = make(GOOD)
    r = llm.interpret(LOOSE)
    assert r["mode"] == "ai" and [a["type"] for a in r["actions"]] == ["open_url", "search"]


def test_fully_matched_phrase_skips_the_llm():
    llm, fake = make(GOOD)
    r = llm.interpret("open wikipedia")
    assert r["mode"] == "rules" and fake.calls == 0


@pytest.mark.parametrize("reply", [
    "not json",
    json.dumps({"actions": [{"type": "shell", "cmd": "rm -rf /"}]}),
    json.dumps({"actions": [{"type": "open_url", "url": "javascript:alert(1)"}]}),
    json.dumps({"actions": [], "unmatched": []}),
    json.dumps([1, 2, 3]),
    httpx.ReadTimeout("slow"),
    httpx.ConnectError("offline"),
])
def test_invalid_output_or_failure_falls_back_to_rules(reply):
    llm, _ = make(reply)
    r = llm.interpret(LOOSE)
    assert r["mode"] == "rules" and "note" in r
    assert r == {**RulesInterpreter().interpret(LOOSE), "note": r["note"]}


def test_repeated_transcript_is_cached():
    llm, fake = make(GOOD)
    llm.interpret(LOOSE)
    llm.interpret(LOOSE.upper())
    assert fake.calls == 1


def test_rate_limit_falls_back():
    llm, fake = make(GOOD, rate_per_min=1)
    llm.interpret(LOOSE)
    r = llm.interpret(LOOSE + " please now")
    assert fake.calls == 1 and r["mode"] == "rules" and "rate limit" in r["note"]


def test_prompt_contains_schema_and_tested_examples():
    prompt = build_system_prompt()
    assert '"goto_section"' in prompt and "open wikipedia and search elon musk" in prompt


@pytest.mark.parametrize("env", [{}, {"LLM_PROVIDER": "gemini"}, {"LLM_PROVIDER": "gemini", "LLM_API_KEY": "your-key-here"},
                                 {"LLM_PROVIDER": "mystery", "LLM_API_KEY": "x"}])
def test_missing_or_placeholder_key_means_rules(monkeypatch, env):
    for k in ("LLM_PROVIDER", "LLM_API_KEY"):
        monkeypatch.delenv(k, raising=False)
    for k, v in env.items():
        monkeypatch.setenv(k, v)
    interpreter, info = from_env()
    assert isinstance(interpreter, RulesInterpreter) and info["key_set"] is False


def test_key_present_means_llm(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "groq")
    monkeypatch.setenv("LLM_API_KEY", "gsk_test")
    interpreter, info = from_env()
    assert isinstance(interpreter, LLMInterpreter) and info == {"provider": "groq", "key_set": True}
