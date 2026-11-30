"""Table-driven tests for the rules interpreter. Written before the implementation."""
import pytest

from api.actions import validate_action
from api.rules import interpret, resolve_app, resolve_site, split_clauses

WIKI = {"type": "open_url", "url": "https://en.wikipedia.org"}


def goto(heading, anchor=None):
    return {"type": "goto_section", "heading": heading, "anchor": anchor or heading[0].upper() + heading[1:].replace(" ", "_")}


def search(q):
    return {"type": "search", "query": q}


def typ(t):
    return {"type": "type", "text": t}


def press(k):
    return {"type": "press", "keys": k}


def scroll(direction, amount=3):
    return {"type": "scroll", "direction": direction, "amount": amount}


def app(name):
    return {"type": "open_app", "name": name}


NEW_CHAT = press("new_chat")
SEND = press("send")

CLIP_TYPED = "can you go and research about how overall sentiments are about the Apple Fold phone, which is the new, phone from Apple?"

# (phrase, expected actions). Every phrase here must have no unmatched clauses.
CASES = [
    # --- the demo clip, with and without punctuation ---
    ("Open Claude. New chat. Type. Uh, can you go and research about how overall sentiments are about the Apple Fold "
     "phone, which is the new, uh, phone from Apple? Send it.", [app("claude"), NEW_CHAT, typ(CLIP_TYPED), SEND]),
    ("Open Wikipedia. Search for Elon Musk. Personal life, business career, SpaceX.",
     [WIKI, search("Elon Musk"), goto("Personal life"), goto("business career", "Business_career"), goto("SpaceX")]),
    ("Open Codex. New chat. Type hello there. Send it.", [app("codex"), NEW_CHAT, typ("hello there"), SEND]),
    ("Go to OpenCode. Type this is how I talk to all my coding agents. Send it.",
     [app("opencode"), typ("this is how I talk to all my coding agents"), SEND]),
    ("open claude new chat type hello send it", [app("claude"), NEW_CHAT, typ("hello"), SEND]),
    ("open wikipedia search elon musk go to spacex", [WIKI, search("elon musk"), goto("spacex", "Spacex")]),
    # --- test checklist scenarios ---
    ("open wikipedia", [WIKI]),
    ("open Wikipedia, search Elon Musk and go to SpaceX", [WIKI, search("Elon Musk"), goto("SpaceX")]),
    ("open Claude, new chat, type hello, send it", [app("claude"), NEW_CHAT, typ("hello"), SEND]),
    ("click send", [{"type": "click", "label": "send"}]),
    ("show numbers", [{"type": "show_numbers"}]),
    ("click 3", [{"type": "click_number", "n": 3}]),
    ("scroll down", [scroll("down")]),
    ("go back", [{"type": "back"}]),
    ("stop", [{"type": "stop"}]),
    # --- openers and resolvers ---
    ("open codex", [app("codex")]),  # exact alias beats the fuzzy match to "code"
    ("open code", [app("vscode")]),
    ("open the Chrome app", [app("chrome")]),
    ("open cloud", [app("claude")]),  # common mishearing
    ("open spotifi", [app("spotify")]),  # fuzzy
    ("open youtube", [{"type": "open_url", "url": "https://www.youtube.com"}]),
    ("open example.com", [{"type": "open_url", "url": "https://example.com"}]),
    ("go to youtube", [{"type": "open_url", "url": "https://www.youtube.com"}]),
    # --- fillers ---
    ("please can you open wikipedia", [WIKI]),
    ("hey, uh, open Wikipedia please", [WIKI]),
    # --- clicks ---
    ("click on the send button", [{"type": "click", "label": "send"}]),
    ("click number four", [{"type": "click_number", "n": 4}]),
    ("click the third one", [{"type": "click_number", "n": 3}]),
    ("hide numbers", [{"type": "hide_numbers"}]),
    ("press the submit button", [{"type": "click", "label": "submit"}]),
    # --- typing ---
    ("type hello world", [typ("hello world")]),
    ("write Good morning team", [typ("Good morning team")]),
    ("type salt and pepper", [typ("salt and pepper")]),
    ("type I need to send", [typ("I need to send")]),  # bare "send" is not stripped
    ("type hello, send it", [typ("hello"), SEND]),
    ("type hello and send it", [typ("hello"), SEND]),
    ("type hello then press enter", [typ("hello"), press("enter")]),
    # --- keys ---
    ("press enter", [press("enter")]),
    ("press control c", [press("ctrl+c")]),
    ("hit escape", [press("escape")]),
    ("press the tab key", [press("tab")]),
    ("send it", [SEND]),
    ("new chat", [NEW_CHAT]),
    ("start a new chat", [NEW_CHAT]),
    # --- scroll ---
    ("scroll up a little", [scroll("up", 1)]),
    ("scroll down a lot", [scroll("down", 8)]),
    ("scroll down 5", [scroll("down", 5)]),
    ("scroll down twice", [scroll("down", 2)]),
    ("scroll to the top", [scroll("top", 1)]),
    ("scroll to the bottom", [scroll("bottom", 1)]),
    ("scroll down scroll down", [scroll("down"), scroll("down")]),
    # --- navigation / control ---
    ("back", [{"type": "back"}]),
    ("cancel", [{"type": "stop"}]),
    ("stop listening", [{"type": "stop_listening"}]),
    ("open wikipedia then stop", [WIKI, {"type": "stop"}]),
    ("open wikipedia then scroll down", [WIKI, scroll("down")]),
    # --- search ---
    ("search for elon musk", [search("elon musk")]),
    ("look up the apple fold phone", [search("the apple fold phone")]),
    ("search for salt and pepper", [search("salt and pepper")]),
    ("google best pizza near me", [search("best pizza near me")]),
    ("go to the SpaceX section", [goto("SpaceX")]),
    # --- dictation and confirmation (Phase 4) ---
    ("start dictation", [{"type": "dictation", "on": True}]),
    ("stop dictation", [{"type": "dictation", "on": False}]),
    ("yes", [{"type": "confirm"}]),
    ("press alt f4", [press("alt+f4")]),
    # --- sites: open then search (feedback: only the first step ran) ---
    ("go to google and search for cats", [{"type": "open_url", "url": "https://www.google.com"}, search("cats")]),
    ("go to google, type cats and press enter", [{"type": "open_url", "url": "https://www.google.com"}, search("cats")]),
    ("open youtube and type lofi music", [{"type": "open_url", "url": "https://www.youtube.com"}, search("lofi music")]),
    ("search lofi music on youtube", [{"type": "open_url", "url": "https://www.youtube.com"}, search("lofi music")]),
    ("search for restaurants in delhi", [search("restaurants in delhi")]),
    ("search youtube for cats", [{"type": "open_url", "url": "https://www.youtube.com"}, search("cats")]),
    ("search on youtube for cats", [{"type": "open_url", "url": "https://www.youtube.com"}, search("cats")]),
    ("on youtube search for cats", [{"type": "open_url", "url": "https://www.youtube.com"}, search("cats")]),
    ("youtube search cats", [{"type": "open_url", "url": "https://www.youtube.com"}, search("cats")]),
    ("search google for cats", [{"type": "open_url", "url": "https://www.google.com"}, search("cats")]),
    ("Search for lofi music in YouTube.", [{"type": "open_url", "url": "https://www.youtube.com"}, search("lofi music")]),
    ("search for youtube tutorials", [search("youtube tutorials")]),
    ("open claude and type hello", [app("claude"), typ("hello")]),  # apps keep real typing
    # --- regressions from edge-case probing ---
    ("open wikipedia and", [WIKI]),  # dangling connector
    ("stop stop", [{"type": "stop"}]),
    ("show me numbers", [{"type": "show_numbers"}]),
    ("open chrome and go to youtube and search for cats",
     [app("chrome"), {"type": "open_url", "url": "https://www.youtube.com"}, search("cats")]),
    ("type 3.5 is a number. send it", [typ("3.5 is a number"), SEND]),
    ("go to open code. type hi. send it", [app("opencode"), typ("hi"), SEND]),
    ("search for how to start a new chat", [search("how to start a new chat")]),
]


@pytest.mark.parametrize("phrase,expected", CASES, ids=[c[0][:50] for c in CASES])
def test_phrase(phrase, expected):
    result = interpret(phrase)
    assert result["actions"] == expected
    assert result["unmatched"] == []


def test_slip_wiki_pedia():
    assert interpret("open wiki pedia")["actions"] == [WIKI]


def test_count_of_table_cases():
    assert len(CASES) >= 30


# --- unmatched handling ---------------------------------------------------

def test_nonsense_is_unmatched_not_a_crash():
    r = interpret("flibber the jabberwock")
    assert r["actions"] == [] and r["unmatched"] == ["flibber the jabberwock"]


def test_partial_match_keeps_good_clauses():
    r = interpret("open wikipedia and flibber")
    assert r["actions"] == [WIKI] and r["unmatched"] == ["flibber"]


def test_unknown_app_is_unmatched():
    r = interpret("open flibberwock")
    assert r["actions"] == [] and r["unmatched"] == ["open flibberwock"]


@pytest.mark.parametrize("phrase", ["click 0", "click 100", "click", "search for", "scroll", "open", "type", "go to"])
def test_incomplete_or_invalid_commands_are_unmatched(phrase):
    r = interpret(phrase)
    assert r["actions"] == [] and len(r["unmatched"]) == 1


@pytest.mark.parametrize("phrase", ["", "   ", "please", "uh um", "..."])
def test_empty_input_does_nothing(phrase):
    assert interpret(phrase) == {"transcript": phrase, "mode": "rules", "actions": [], "unmatched": []}


def test_unknown_hindi_is_unmatched():
    r = interpret("कुछ भी नहीं")
    assert r["actions"] == [] and r["unmatched"] == ["कुछ भी नहीं"]


def test_dangerous_urls_are_never_emitted():
    for phrase in ["open javascript:alert(1)", "open file:///etc/passwd", "visit data:text/html,hi"]:
        r = interpret(phrase)
        assert all(a.get("url", "").startswith("https://") for a in r["actions"])
        assert not any("javascript:" in a.get("url", "") for a in r["actions"])


def test_very_long_input_is_handled():
    r = interpret("type " + "word " * 380)
    assert len(r["actions"]) == 1 and r["actions"][0]["type"] == "type"


def test_bare_headings_after_search_become_sections_but_not_after_open():
    assert interpret("open wikipedia. flibber")["actions"] == [WIKI]
    assert interpret("search for elon musk. spacex")["actions"] == [search("elon musk"), goto("spacex", "Spacex")]


# --- response shape and schema ------------------------------------------------

def test_response_matches_plan_example():
    assert interpret("open wikipedia and search elon musk") == {
        "transcript": "open wikipedia and search elon musk",
        "mode": "rules",
        "actions": [WIKI, search("elon musk")],
        "unmatched": [],
    }


def test_every_case_validates_against_schema():
    for phrase, _ in CASES:
        for a in interpret(phrase)["actions"]:
            validate_action(a)


def test_schema_rejects_unknown_and_unsafe_actions():
    for bad in [{"type": "shell", "cmd": "rm -rf /"}, {"type": "open_url", "url": "javascript:alert(1)"},
                {"type": "scroll", "direction": "sideways", "amount": 3}, {"type": "click_number", "n": 0}]:
        with pytest.raises(Exception):
            validate_action(bad)


# --- helpers ----------------------------------------------------------------

def test_split_clauses_without_punctuation():
    assert split_clauses("open claude new chat type hello send it") == ["open claude", "new chat", "type hello", "send it"]


def test_split_keeps_and_inside_arguments():
    assert split_clauses("search for salt and pepper") == ["search for salt and pepper"]


def test_resolve_app():
    assert resolve_app("Claude") == "claude"
    assert resolve_app("the claude app") == "claude"
    assert resolve_app("spacex") is None
    assert resolve_app("") is None
    assert resolve_app("ab") is None


def test_resolve_site_known_domain_and_fallback():
    assert resolve_site("wikipedia") == "https://en.wikipedia.org"
    assert resolve_site("Example.com") == "https://example.com"
    assert resolve_site("flibber thing") == "https://www.google.com/search?q=flibber+thing"
    assert resolve_site("flibber thing", fallback=False) is None
