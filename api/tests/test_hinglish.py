"""Hinglish in Roman script and Hindi in Devanagari: both spellings of every verb."""
import pytest

from api.rules import interpret

WIKI = {"type": "open_url", "url": "https://en.wikipedia.org"}
SEND = {"type": "press", "keys": "send"}


def typ(t):
    return {"type": "type", "text": t}


CASES = [
    ("wikipedia kholo", [WIKI]),
    ("विकिपीडिया खोलो", [WIKI]),
    ("Wikipedia खोलो", [WIKI]),
    ("kholo wikipedia", [WIKI]),
    ("claude kholo", [{"type": "open_app", "name": "claude"}]),
    ("क्लॉड खोलो", [{"type": "open_app", "name": "claude"}]),
    ("elon musk search karo", [{"type": "search", "query": "elon musk"}]),
    ("एलन मस्क खोजो", [{"type": "search", "query": "Elon Musk"}]),
    ("spacex pe jao", [{"type": "goto_section", "heading": "spacex", "anchor": "Spacex"}]),
    ("स्पेसएक्स पर जाओ", [{"type": "goto_section", "heading": "SpaceX", "anchor": "SpaceX"}]),
    ("neeche scroll karo", [{"type": "scroll", "direction": "down", "amount": 3}]),
    ("नीचे जाओ", [{"type": "scroll", "direction": "down", "amount": 3}]),
    ("upar jao", [{"type": "scroll", "direction": "up", "amount": 3}]),
    ("ऊपर", [{"type": "scroll", "direction": "up", "amount": 3}]),
    ("wapas jao", [{"type": "back"}]),
    ("वापस जाओ", [{"type": "back"}]),
    ("bhejo", [SEND]),
    ("भेज दो", [SEND]),
    ("naya chat", [{"type": "press", "keys": "new_chat"}]),
    ("नया चैट खोलो", [{"type": "press", "keys": "new_chat"}]),
    ("ruko", [{"type": "stop"}]),
    ("रुको", [{"type": "stop"}]),
    ("haan", [{"type": "confirm"}]),
    ("हाँ", [{"type": "confirm"}]),
    ("send click karo", [{"type": "click", "label": "send"}]),
    ("नंबर दिखाओ", [{"type": "show_numbers"}]),
    ("hello likho", [typ("hello")]),
    ("नमस्ते लिखो", [typ("नमस्ते")]),
    ("likho namaste duniya phir bhejo", [typ("namaste duniya"), SEND]),
    ("लिखो नमस्ते दुनिया और भेजो", [typ("नमस्ते दुनिया"), SEND]),
    # multi-step
    ("wikipedia kholo phir elon musk search karo", [WIKI, {"type": "search", "query": "elon musk"}]),
    ("विकिपीडिया खोलो फिर एलन मस्क खोजो", [WIKI, {"type": "search", "query": "Elon Musk"}]),
    ("claude kholo, naya chat, hello likho aur bhejo",
     [{"type": "open_app", "name": "claude"}, {"type": "press", "keys": "new_chat"}, typ("hello"), SEND]),
    ("क्लॉड खोलो। नया चैट। नमस्ते लिखो और भेजो",
     [{"type": "open_app", "name": "claude"}, {"type": "press", "keys": "new_chat"}, typ("नमस्ते"), SEND]),
    ("zara wikipedia kholo", [WIKI]),
    ("youtube pe cats search karo", [{"type": "open_url", "url": "https://www.youtube.com"}, {"type": "search", "query": "cats"}]),
]


@pytest.mark.parametrize("phrase,expected", CASES, ids=[c[0] for c in CASES])
def test_hinglish(phrase, expected):
    r = interpret(phrase)
    assert r["actions"] == expected
    assert r["unmatched"] == []


def test_dictated_hindi_is_not_rewritten():
    assert interpret("type मुझे क्लॉड पसंद है")["actions"] == [typ("मुझे क्लॉड पसंद है")]


def test_english_still_works_alongside():
    assert interpret("open wikipedia and search elon musk")["actions"][1] == {"type": "search", "query": "elon musk"}
