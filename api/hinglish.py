"""Hinglish (Roman) and Hindi (Devanagari) commands, rewritten into the English forms rules.py parses.

hi-IN recognition usually returns Devanagari, so every verb has both spellings. Hindi word order puts
the verb last ("wikipedia kholo"), so most rules capture the object before the verb.
Python's \\b is unreliable after Devanagari vowel signs, so patterns use \\s and anchors instead.
Kept to a small, verified command set on purpose (see the plan's risk table).
"""
import re
from typing import Optional

# Devanagari spellings of names the resolvers know. Longest first when replacing.
NAMES = {
    "विकिपीडिया": "wikipedia", "विकिपेडिया": "wikipedia", "विकी": "wiki",
    "क्लॉड": "claude", "क्लाउड": "claude", "क्लोड": "claude",
    "कोडेक्स": "codex", "ओपनकोड": "opencode", "ओपन कोड": "opencode", "चैटजीपीटी": "chatgpt",
    "यूट्यूब": "youtube", "गूगल": "google", "क्रोम": "chrome", "नोटपैड": "notepad",
    "चैट": "chat", "पेज": "page", "एजेंट": "agent",
    "एलन मस्क": "Elon Musk", "इलॉन मस्क": "Elon Musk", "स्पेसएक्स": "SpaceX",
}
_NAME_RX = re.compile("|".join(sorted(map(re.escape, NAMES), key=len, reverse=True)))

# Connectors, used by rules.split_clauses.
THEN_WORDS = r"phir|fir|aur\s+phir|फिर|और\s+फिर"
AND_WORDS = r"aur|और"
SEND_WORDS = r"bhejo|bhej\s+do|send\s+karo|भेजो|भेज\s+दो|सेंड\s+करो"
TYPE_VERB = r"(?:likho|type\s+karo|लिखो|टाइप\s+करो)"

_DO = r"(?:\s+(?:karo|kar\s+do|kijiye|करो|कर\s+दो|कीजिए))?"
_GO = r"(?:\s+(?:jao|chalo|जाओ|चलो))?"

_RULES = [
    (rf"^(?:sunna\s+band\s+karo|सुनना\s+बंद\s+करो)$", lambda m: "stop listening"),
    (rf"^(?:naya|nayi|नया|नई)\s+(?:chat|चैट)(?:\s+(?:kholo|shuru\s+karo|खोलो|शुरू\s+करो))?{_DO}$", lambda m: "new chat"),
    (rf"^(?:ruko|ruk\s+jao|band\s+karo|stop\s+karo|रुको|रुक\s+जाओ|बंद\s+करो|स्टॉप\s+करो)$", lambda m: "stop"),
    (rf"^(?:haan|haa|ha|ji\s+haan|हाँ|हां|जी\s+हाँ|जी\s+हां)$", lambda m: "yes"),
    (rf"^(?:wapas|vapas|peeche|वापस|पीछे){_GO}$", lambda m: "go back"),
    (rf"^(?:neeche|niche|नीचे)(?:\s+(?:scroll|स्क्रॉल))?{_GO}{_DO}$", lambda m: "scroll down"),
    (rf"^(?:upar|oopar|ऊपर|उपर)(?:\s+(?:scroll|स्क्रॉल))?{_GO}{_DO}$", lambda m: "scroll up"),
    (rf"^(?:{SEND_WORDS})$", lambda m: "send it"),
    (rf"^(?:numbers?|नंबर)\s+(?:dikhao|दिखाओ)$", lambda m: "show numbers"),
    (rf"^(?:numbers?|नंबर)\s+(?:chhupao|hatao|छुपाओ|हटाओ)$", lambda m: "hide numbers"),
    (rf"^(?P<x>.+?)\s+(?:kholo|khol\s+do|kholiye|open\s+karo|खोलो|खोल\s+दो|खोलिए|ओपन\s+करो)$", lambda m: f"open {m['x']}"),
    (rf"^(?:kholo|खोलो)\s+(?P<x>.+)$", lambda m: f"open {m['x']}"),
    (rf"^(?P<site>\S+(?:\s+tube)?)\s+(?:pe|par|पे|पर)\s+(?P<x>.+?)\s+(?:search\s+karo|search\s+kar\s+do|khojo|सर्च\s+करो|खोजो)$",
     lambda m: f"search {m['x']} on {m['site']}"),
    (rf"^(?P<x>.+?)\s+(?:search\s+karo|search\s+kar\s+do|khojo|dhundo|dhoondo|सर्च\s+करो|खोजो|ढूंढो|ढूँढो)$",
     lambda m: f"search for {m['x']}"),
    (rf"^(?P<x>.+?)\s+(?:pe|par|पे|पर)\s+(?:jao|chalo|जाओ|चलो)$", lambda m: f"go to {m['x']}"),
    (rf"^(?P<x>.+?)\s+(?:click\s+karo|dabao|क्लिक\s+करो|दबाओ)$", lambda m: f"click {m['x']}"),
    (rf"^(?P<x>.+?)\s+{TYPE_VERB}$", lambda m: f"type {m['x']}"),
]
_RULES = [(re.compile(p, re.I), fn) for p, fn in _RULES]


def replace_names(text: str) -> str:
    return _NAME_RX.sub(lambda m: NAMES[m.group(0)], text)


def translate(clause: str) -> Optional[str]:
    """English command form of a Hinglish clause, or None if no Hinglish rule applies."""
    text = replace_names(clause.strip())
    for rx, build in _RULES:
        m = rx.match(text)
        if m:
            return build(m)
    return text if text != clause.strip() else None
