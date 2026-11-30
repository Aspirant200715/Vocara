"""Rules interpreter: free text -> schema-valid actions. No network, no key.

Pipeline: normalize -> split_clauses -> parse_clause (pattern table) -> validate.
Arguments keep the speaker's casing (headings, dictation); keyword matching ignores case.
Chrome returns unpunctuated text, so clauses are also split on command words, not just commas.
"""
import logging
import re
import unicodedata
from typing import Optional
from urllib.parse import quote_plus

from pydantic import ValidationError
from rapidfuzz import fuzz, process

from . import config, hinglish
from .actions import validate_action

log = logging.getLogger("vocara.rules")

# --------------------------------------------------------------------------- normalize

_SLIPS = [
    (re.compile(p, re.I), r)
    for p, r in [
        (r"\bwiki\s+pedia\b", "wikipedia"),
        (r"\bscroll\s+(?:town|dawn)\b", "scroll down"),
        (r"\bscrawl\b", "scroll"),
        (r"\bgo\s+bak\b", "go back"),
    ]
]
_QUOTES = str.maketrans({"‘": "'", "’": "'", "“": '"', "”": '"'})

_LEAD_FILLER = re.compile(
    r"^(?:(?:uh+|um+|erm?|hey|hi|ok(?:ay)?|alright|so|well|and|then|also|please|kindly|just|zara|kripya|can you|could you|would you|"
    r"will you|i want you to|i want to|i would like to|i'd like to|i need you to|go ahead and|let's|lets)"
    r"\b[\s,.:;!?-]*)+",
    re.I,
)
_TRAIL_FILLER = re.compile(r"(?:[\s,.:;!?]+(?:please|for me|thanks|thank you|now|and|then))+[\s.!?]*$", re.I)
_EDGE_PUNCT = " \t,;.!?\u0964"  # \u0964 is the Devanagari full stop


def normalize(text: str) -> str:
    """Tidy whitespace, quotes and common speech slips. Case is kept for arguments."""
    text = unicodedata.normalize("NFKC", text or "").translate(_QUOTES)
    text = re.sub(r"\s+", " ", text).strip()
    for pattern, repl in _SLIPS:
        text = pattern.sub(repl, text)
    return text


def _strip_fillers(clause: str, trailing: bool = True) -> str:
    clause = _LEAD_FILLER.sub("", clause.strip())
    if trailing:
        clause = _TRAIL_FILLER.sub("", clause)
    return clause


def _label(clause: str) -> str:
    return _strip_fillers(clause).strip(_EDGE_PUNCT)


# --------------------------------------------------------------------------- split

_VERBS = (
    r"open|launch|run|visit|search|look up|google|go to|go back|click|tap|scroll|type|write|press|hit|send|"
    r"new chat|show|hide|stop|back|select|switch|start"
)
_TYPE_START = re.compile(r"^(?:(?:type|write|dictate|likho)\b|लिखो(?=\s|$))", re.I)
_FREE_START = re.compile(r"^(?:search|look\s+up|lookup|google|press|hit)\b", re.I)

_SEP_PUNCT = re.compile(r"[,;.!?\u0964]+(?:\s+|$)")
_SEP_THEN = re.compile(
    r"\s+(?:and\s+)?then\s+|\s+(?:and\s+)?after\s+that\s+|\s+afterwards\s+|\s+(?:%s)\s+" % hinglish.THEN_WORDS, re.I
)
_SEP_AND_ALWAYS = re.compile(r"\s+(?:and|%s)\s+" % hinglish.AND_WORDS, re.I)
_SEP_AND_VERB = re.compile(r"\s+and\s+(?=(?:%s)\b)" % _VERBS, re.I)

_NEW_CHAT = r"(?:(?:start|open|begin|create|make)\s+(?:a\s+)?)?new\s+(?:chat|conversation|thread)"
_COMMON = [r"send\s+it", r"(?:show|hide)\s+(?:the\s+)?numbers", r"go\s+back", r"scroll\s+(?:up|down)", r"go\s+to\b"]
_IMPLICIT_ALL = re.compile(
    r"(?<=\s)(?:" + "|".join([_NEW_CHAT] + _COMMON + [r"(?:click|tap)\b", r"scroll\s+to\b", r"open\b",
                                                        r"search\b", r"look\s+up\b", r"type\b", r"write\b"]) + ")",
    re.I,
)
# Inside a search or key phrase the words are probably part of the argument, so cut less eagerly.
_IMPLICIT_FREE = re.compile(r"(?<=\s)(?:" + "|".join(_COMMON) + ")", re.I)
# "go to open code", "click open", "start a new chat": a command word after these is an argument.
_BLOCK_PREV = {"to", "the", "on", "for", "a", "an", "click", "tap", "press", "select", "choose", "hit", "of",
               "in", "about", "with", "from", "at", "by", "my", "your"}

_TRAIL_SEND_A = re.compile(
    r"(?:[,;.]+\s*(?:(?:and\s+)?then\s+|and\s+)?|\s+(?:(?:and\s+)?then\s+|and\s+)?)"
    r"(send\s+it|press\s+enter|hit\s+enter)[\s.!?]*$",
    re.I,
)
# A bare "send" ends dictation only after an explicit separator, so "type I need to send" is kept whole.
_TRAIL_SEND_B = re.compile(
    r"(?:[,;.]+\s*(?:(?:and\s+)?then\s+|and\s+)?|\s+(?:(?:and\s+)?then|and)\s+)(send)[\s.!?]*$", re.I
)


_TRAIL_SEND_H = re.compile(
    r"(?:[,;.\u0964]+\s*|\s+(?:%s|%s)\s+)(%s)[\s.!?\u0964]*$"
    % (hinglish.THEN_WORDS, hinglish.AND_WORDS, hinglish.SEND_WORDS),
    re.I,
)
# "elon musk search karo": an English command word followed by a Hindi verb ends a clause, not starts one.
_HINDI_DO = re.compile(r"\S+\s+(?:karo|kar\s+do|kijiye|करो|कर\s+दो)(?:\s|$)", re.I)


def _split_trailing_send(text: str) -> tuple:
    for rx in (_TRAIL_SEND_A, _TRAIL_SEND_B, _TRAIL_SEND_H):
        m = rx.search(text)
        if m:
            return text[: m.start()].rstrip(), re.sub(r"\s+", " ", m.group(1).lower())
    return text, None


def _first_cut(rest: str, free: bool) -> Optional[tuple]:
    candidates = []
    seps = [_SEP_PUNCT, _SEP_THEN, _SEP_AND_VERB if free else _SEP_AND_ALWAYS]
    for rx in seps:
        m = rx.search(rest)
        if m:
            candidates.append((m.start(), m.end()))
    for m in (_IMPLICIT_FREE if free else _IMPLICIT_ALL).finditer(rest):
        if m.start() == 0:
            continue
        prev = rest[: m.start()].split()[-1].lower().strip(_EDGE_PUNCT)
        if prev in _BLOCK_PREV or _HINDI_DO.match(rest, m.start()):
            continue
        if re.fullmatch(r"(?:(?:on|in)\s+)?%s(?:\s+(?:pe|par))?" % _SITES_RX, rest[: m.start()].strip(), re.I):
            continue
        candidates.append((m.start(), m.start()))
        break
    return min(candidates) if candidates else None


def split_clauses(text: str) -> list:
    """Split a transcript into one clause per command.

    After `type`, the rest of the transcript is dictation; only a trailing "send it" /
    "press enter" (or ", and send") is split off.
    """
    rest = normalize(text)
    clauses = []
    while True:
        rest = rest.lstrip(_EDGE_PUNCT)
        if not rest:
            break
        probe = _LEAD_FILLER.sub("", rest, count=1)
        if _TYPE_START.match(probe):
            body, tail = _split_trailing_send(probe)
            clauses.append(body)
            if tail:
                clauses.append(tail)
            break
        cut = _first_cut(rest, free=bool(_FREE_START.match(probe)))
        if cut is None:
            clauses.append(rest)
            break
        clauses.append(rest[: cut[0]].strip())
        rest = rest[cut[1]:]
    return clauses


# --------------------------------------------------------------------------- resolvers

_ARTICLES = re.compile(r"^(?:the|my|a|an)\s+", re.I)
_TARGET_SUFFIX = re.compile(r"\s+(?:app|application|website|web\s?site|site|program)$", re.I)
_DOMAIN = re.compile(r"^(?:https?://)?((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(/\S*)?$", re.I)

_ALIAS_TO_APP = {alias: app for app, aliases in config.KNOWN_APPS.items() for alias in aliases}
_APP_ALIASES = list(_ALIAS_TO_APP)
_SITE_NAMES = list(config.KNOWN_SITES)


def _clean_target(name: str) -> str:
    n = re.sub(r"\s+dot\s+", ".", (name or "").strip().lower())
    n = n.strip(_EDGE_PUNCT + "\"'")
    n = _ARTICLES.sub("", n)
    return _TARGET_SUFFIX.sub("", n).strip()


def resolve_app(name: str) -> Optional[str]:
    """Canonical app name for a spoken name, or None. Exact alias first, then a close fuzzy match."""
    n = _clean_target(name)
    if not n:
        return None
    if n in _ALIAS_TO_APP:
        return _ALIAS_TO_APP[n]
    if len(n) < 5:
        return None
    match = process.extractOne(n, _APP_ALIASES, scorer=fuzz.ratio, score_cutoff=config.APP_FUZZY_CUTOFF)
    return _ALIAS_TO_APP[match[0]] if match else None


def resolve_site(name: str, fallback: bool = True) -> Optional[str]:
    """URL for a spoken site name. Unknown names become a web search URL, or None if fallback=False."""
    n = _clean_target(name)
    if not n:
        return None
    if n in config.KNOWN_SITES:
        return config.KNOWN_SITES[n]
    m = _DOMAIN.match(n)
    if m:
        return "https://" + m.group(1) + (m.group(2) or "")
    if len(n) >= 5:
        match = process.extractOne(n, _SITE_NAMES, scorer=fuzz.ratio, score_cutoff=config.SITE_FUZZY_CUTOFF)
        if match:
            return config.KNOWN_SITES[match[0]]
    return config.SEARCH_URL + quote_plus(name.strip()) if fallback else None


def goto_section(heading: str) -> dict:
    """Section action with a Wikipedia-style anchor (spaces to underscores, first letter capital)."""
    heading = heading.strip()
    return {"type": "goto_section", "heading": heading, "anchor": heading[:1].upper() + heading[1:].replace(" ", "_")}


# --------------------------------------------------------------------------- numbers and keys

_NUM = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen "
    "seventeen eighteen nineteen twenty".split())}
_ORD = {w: i + 1 for i, w in enumerate(
    "first second third fourth fifth sixth seventh eighth ninth tenth".split())}
_NUM_RX = r"\d{1,3}|" + "|".join(sorted(list(_NUM) + list(_ORD), key=len, reverse=True))


def _to_int(token: str) -> Optional[int]:
    t = token.lower()
    if t.isdigit():
        return int(t)
    return _NUM.get(t, _ORD.get(t))


_KEYS = {
    "control": "ctrl", "ctrl": "ctrl", "command": "cmd", "cmd": "cmd", "alt": "alt", "option": "alt",
    "shift": "shift", "windows": "win", "win": "win", "super": "win", "enter": "enter", "return": "enter",
    "escape": "escape", "esc": "escape", "tab": "tab", "space": "space", "spacebar": "space",
    "backspace": "backspace", "delete": "delete", "del": "delete", "up": "up", "down": "down", "left": "left",
    "right": "right", "home": "home", "end": "end", "pageup": "pageup", "pagedown": "pagedown",
}


def parse_keys(spoken: str) -> Optional[str]:
    """'control c' -> 'ctrl+c'. None if any word is not a key."""
    s = re.sub(r"\b(?:the|key|keys|button|arrow)\b", " ", spoken.lower())
    s = s.replace("page up", "pageup").replace("page down", "pagedown")
    tokens = [t for t in re.split(r"\s*\+\s*|\s+(?:and|plus)\s+|\s+", s.strip()) if t]
    keys = []
    for t in tokens:
        if t in _KEYS:
            keys.append(_KEYS[t])
        elif re.fullmatch(r"f(?:[1-9]|1[0-2])|[a-z0-9]", t):
            keys.append(t)
        else:
            return None
    return "+".join(keys) if keys else None


# --------------------------------------------------------------------------- handlers

def _clean_arg(s: str) -> str:
    return s.strip().strip("\"'").strip(_EDGE_PUNCT).strip()


def _click_label(s: str) -> str:
    s = _ARTICLES.sub("", _clean_arg(s))
    return re.sub(r"\s+(?:button|link|tab|icon|option)$", "", s, flags=re.I).strip()


def _h_click_number(m):
    n = _to_int(m.group("n"))
    return [{"type": "click_number", "n": n}] if n is not None and 1 <= n <= 99 else None


def _h_click(m):
    label = _click_label(m.group("l"))
    return [{"type": "click", "label": label}] if label else None


def _h_press(m):
    keys = parse_keys(m.group("k"))
    if keys:
        return [{"type": "press", "keys": keys}]
    label = _click_label(m.group("k"))  # "press the submit button" is a click
    return [{"type": "click", "label": label}] if label else None


_SCROLL_AMOUNTS = [
    (re.compile(r"^(?:a\s+)?(?:little|bit|slightly)(?:\s+bit)?$", re.I), lambda m: 1),
    (re.compile(r"^(?:a\s+lot|a\s+ton|lots|way|far|quickly|fast)(?:\s+more)?$", re.I), lambda m: 8),
    (re.compile(r"^once$", re.I), lambda m: 1),
    (re.compile(r"^twice$", re.I), lambda m: 2),
    (re.compile(r"^(?:by\s+)?(?P<n>%s)(?:\s+(?:times|notches|steps|clicks|lines|pages?))?$" % _NUM_RX, re.I),
     lambda m: _to_int(m.group("n"))),
]


def _h_scroll(m):
    direction = m.group("d").lower()
    direction = "bottom" if direction == "end" else direction
    rest = m.group("rest").strip(_EDGE_PUNCT + " ")
    if direction in ("top", "bottom"):
        return [{"type": "scroll", "direction": direction, "amount": 1}] if not rest else None
    amount = 3
    if rest:
        amount = None
        for rx, fn in _SCROLL_AMOUNTS:
            hit = rx.match(rest)
            if hit:
                amount = fn(hit)
                break
    if amount is None or not 1 <= amount <= 50:
        return None
    return [{"type": "scroll", "direction": direction, "amount": amount}]


_SEARCH_NOISE = {"for", "about", "up", "the web", "web", "online", "google", "the internet", "internet"}


def _h_search(m):
    q = _clean_arg(m.group("q"))
    return [{"type": "search", "query": q}] if q and q.lower() not in _SEARCH_NOISE else None


_SITES_RX = r"(?:you\s*tube|youtube|google|wikipedia|wiki|github|amazon|reddit|stack\s*overflow|bing|duck\s*duck\s*go)"


def _h_site_search(m):
    """'search youtube for cats', 'on youtube search cats', 'youtube search cats'."""
    q = _clean_arg(m.group("q"))
    url = resolve_site(m.group("site"), fallback=False)
    if not q or q.lower() in _SEARCH_NOISE or not url:
        return None
    return [{"type": "open_url", "url": url}, {"type": "search", "query": q}]


def _h_search_on(m):
    """'search cats on youtube' -> open YouTube, then search there. Unknown 'on X' stays part of the query."""
    q, site = _clean_arg(m.group("q")), _clean_arg(m.group("site"))
    if not q or q.lower() in _SEARCH_NOISE:
        return None
    url = resolve_site(site, fallback=False)
    if url and any(h in url for h in config.SEARCHABLE_HOSTS):
        return [{"type": "open_url", "url": url}, {"type": "search", "query": q}]
    return [{"type": "search", "query": f"{q} {m.group('prep')} {site}"}]


def _h_goto(m):
    target = _clean_arg(m.group("t"))
    is_section = bool(re.search(r"\s+(?:section|part|heading|header)$", target, re.I))
    target = re.sub(r"\s+(?:section|part|heading|header)$", "", _ARTICLES.sub("", target), flags=re.I).strip()
    if not target:
        return None
    if re.fullmatch(r"(?:the\s+)?top(?:\s+of\s+(?:the\s+)?page)?", target, re.I):
        return [{"type": "scroll", "direction": "top", "amount": 1}]
    if re.fullmatch(r"(?:the\s+)?(?:bottom|end)(?:\s+of\s+(?:the\s+)?page)?", target, re.I):
        return [{"type": "scroll", "direction": "bottom", "amount": 1}]
    if not is_section:
        app = resolve_app(target)
        if app:
            return [{"type": "open_app", "name": app}]
        url = resolve_site(target, fallback=False)
        if url:
            return [{"type": "open_url", "url": url}]
    return [goto_section(target)]


def _h_open(m):
    target = _clean_arg(m.group("t"))
    app = resolve_app(target)
    if app:
        return [{"type": "open_app", "name": app}]
    url = resolve_site(target, fallback=False)
    return [{"type": "open_url", "url": url}] if url else None  # unknown names are reported, not guessed


def _const(*actions):
    return lambda m: [dict(a) for a in actions]


_PATTERNS = [
    (r"^(?:start|begin|turn\s+on)\s+(?:dictation|dictating|typing\s+mode)$|^dictation\s+(?:mode|on)$",
     _const({"type": "dictation", "on": True})),
    (r"^(?:stop|end|finish|turn\s+off)\s+(?:dictation|dictating|typing\s+mode)$|^dictation\s+off$",
     _const({"type": "dictation", "on": False})),
    (r"^(?:yes|yeah|yep|yup|confirm|confirmed|do it|go ahead|sure|okay do it)$", _const({"type": "confirm"})),
    (r"^(?:stop|pause)(?:\s+the)?\s+(?:listening|mic|microphone|hands[\s-]?free(?:\s+mode)?)$",
     _const({"type": "stop_listening"})),
    (r"^(?:stop|cancel|halt|abort|never\s?mind)(?:\s+(?:that|it|this|everything|now|stop|cancel))*$", _const({"type": "stop"})),
    (r"^(?:(?:go|navigate|take me)\s+back(?:\s+(?:a|one)\s+page)?|back|previous\s+page|"
     r"go\s+to\s+(?:the\s+)?previous\s+page)$", _const({"type": "back"})),
    (r"^(?:hide|remove|clear|dismiss|turn\s+off)(?:\s+the)?\s+(?:numbers|numbering|labels)$",
     _const({"type": "hide_numbers"})),
    (r"^(?:(?:show|display|turn\s+on|give)(?:\s+me)?(?:\s+the)?\s+(?:numbers|numbering|labels)|"
     r"number\s+(?:the\s+)?(?:items|everything|buttons))$", _const({"type": "show_numbers"})),
    (r"^(?:click|tap|select|choose|press|pick|hit)(?:\s+on)?(?:\s+the)?(?:\s+(?:number|item|option|link|button))?"
     r"\s+(?P<n>%s)(?:\s+(?:one|item|option|link|button))?$" % _NUM_RX, _h_click_number),
    (r"^(?:(?:start|open|begin|create|make)\s+)?(?:a\s+)?new\s+(?:chat|conversation|thread)$",
     _const({"type": "press", "keys": "new_chat"})),
    (r"^(?:(?:press|hit)\s+)?(?:send|submit)(?:\s+(?:it|that|this|(?:the\s+)?message))?$",
     _const({"type": "press", "keys": "send"})),
    (r"^(?:press|hit|push)\s+(?P<k>.+)$", _h_press),
    (r"^(?:click|tap|select|choose)(?:\s+on)?\s+(?P<l>.+)$", _h_click),
    (r"^(?:scroll|move|go|page)(?:\s+the\s+page)?(?:\s+all\s+the\s+way)?(?:\s+to)?(?:\s+the)?"
     r"\s+(?P<d>up|down|left|right|top|bottom|end)(?:\s+of\s+(?:the\s+)?(?:page|screen))?(?P<rest>.*)$", _h_scroll),
    (r"^(?:search|look\s+up|find)\s+(?:on\s+|in\s+)?(?P<site>%s)\s+(?:for\s+|about\s+)?(?P<q>.+)$" % _SITES_RX,
     _h_site_search),
    (r"^(?:(?:on|in)\s+)?(?P<site>%s)(?:\s+(?:pe|par))?\s+(?:search|look\s+up|find)(?:\s+for)?\s+(?P<q>.+)$" % _SITES_RX,
     _h_site_search),
    (r"^(?:search|look\s+up|lookup|find)(?:\s+for)?\s+(?P<q>.+?)\s+(?P<prep>on|in)\s+(?P<site>[\w.-]+(?:\s+[\w.-]+)?)$",
     _h_search_on),
    (r"^(?:search(?:\s+(?:the\s+)?(?:web|google|online|internet))?(?:\s+(?:for|about|up))?|look\s+up|lookup|google)"
     r"\s+(?P<q>.+)$", _h_search),
    (r"^(?:go\s+to|goto|jump\s+to|navigate\s+to|switch\s+to|take\s+me\s+to|scroll\s+to)(?:\s+the)?\s+(?P<t>.+)$",
     _h_goto),
    (r"^(?:open|launch|run|visit|start|bring\s+up)(?:\s+up)?(?:\s+the)?\s+(?P<t>.+)$", _h_open),
]
_PATTERNS = [(re.compile(p, re.I), h) for p, h in _PATTERNS]

_TYPE_RE = re.compile(
    r"^(?:(?:type|write|dictate|likho)\b|लिखो(?=\s|$))[\s,.:;!?\u0964-]*(?P<text>.*)$", re.I | re.S
)
_DISFLUENCY = re.compile(r"\b(?:uh+|um+|erm?|hmm+)\b[,.]?\s*", re.I)


def _parse_type(clause: str) -> Optional[list]:
    m = _TYPE_RE.match(_LEAD_FILLER.sub("", clause.strip()))
    if not m:
        return None
    text = _DISFLUENCY.sub("", m.group("text"))
    text = re.sub(r"\s+", " ", text).strip(" ,;.:-").strip()
    text = re.sub(r"[,;.]+$", "", text).strip()
    return [{"type": "type", "text": text}] if text else None


def parse_clause(clause: str) -> Optional[list]:
    """Actions for one clause, or None if it is not understood or fails validation."""
    base = _LEAD_FILLER.sub("", clause.strip()).strip(_EDGE_PUNCT)
    if not _TYPE_START.match(base):  # dictated text is never rewritten
        translated = hinglish.translate(base)
        if translated is not None:
            clause = translated
    if _TYPE_START.match(_LEAD_FILLER.sub("", clause.strip())):
        actions = _parse_type(clause)
    else:
        cleaned = _label(clause)
        actions = None
        for rx, handler in _PATTERNS:
            m = rx.match(cleaned)
            if m:
                actions = handler(m)  # the first matching pattern decides
                break
    if not actions:
        return None
    try:
        return [validate_action(a) for a in actions]
    except ValidationError:
        return None


def _fold_site_typing(actions: list) -> list:
    """'go to google, type cats, press enter': a page that just opened has no focused text box,
    so typing right after opening a searchable site becomes a search on that site."""
    out, i = [], 0
    while i < len(actions):
        a = actions[i]
        out.append(a)
        nxt = actions[i + 1] if i + 1 < len(actions) else None
        if a["type"] == "open_url" and any(h in a["url"] for h in config.SEARCHABLE_HOSTS)                 and nxt and nxt["type"] == "type":
            out.append({"type": "search", "query": nxt["text"]})
            i += 2
            if i < len(actions) and actions[i] == {"type": "press", "keys": "enter"}                     or i < len(actions) and actions[i] == {"type": "press", "keys": "send"}:
                i += 1
            continue
        i += 1
    return out


_BARE_HEADING = re.compile(r"[A-Za-z][A-Za-z' -]*")


def interpret(transcript: str) -> dict:
    """The interpreter response: {transcript, mode, actions, unmatched}. Never raises."""
    result = {"transcript": transcript, "mode": "rules", "actions": [], "unmatched": []}
    try:
        previous = None
        for clause in split_clauses(transcript):
            label = _label(clause)
            if not label:
                continue
            actions = parse_clause(clause)
            # "Search for Elon Musk. Personal life, business career." : bare headings after a search
            # or a section jump continue the section browsing.
            if actions is None and previous in ("search", "goto_section") and len(label.split()) <= 4 \
                    and _BARE_HEADING.fullmatch(label):
                actions = [validate_action(goto_section(label))]
            if actions is None:
                result["unmatched"].append(label)
                previous = None
                continue
            result["actions"].extend(actions)
            previous = actions[-1]["type"]
        result["actions"] = _fold_site_typing(result["actions"])
    except Exception:  # an interpreter bug must never take the app down
        log.exception("interpret failed for %r", transcript)
        result["actions"] = []
        result["unmatched"] = [normalize(transcript)]
    return result
