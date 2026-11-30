"""Vocara desktop agent: runs interpreter actions on your real desktop.

    pip install -r hands/requirements.txt
    python hands/agent.py            # prints a pairing code; type it into the Vocara UI
    python hands/agent.py --dry-run  # log actions instead of performing them

Safety: pyautogui failsafe (slam the mouse into a screen corner to abort), a pause between
actions, a fixed allow-list of action types, no shell execution of spoken text, risky key
combos need a spoken "yes", and only a browser holding the pairing code can drive the agent.
"""
import argparse
import asyncio
import json
import logging
import platform
import secrets
import shlex
import subprocess
import time
import webbrowser
from pathlib import Path
import urllib.request
from urllib.parse import quote, quote_plus, urlencode, urlparse

import yaml

log = logging.getLogger("vocara.hands")

ALLOWED = {"open_url", "open_app", "search", "goto_section", "type", "press", "scroll", "back",
           "stop", "stop_listening", "dictation", "confirm",
           "click", "show_numbers", "hide_numbers", "click_number"}  # last four only report "Playground only"
PLAYGROUND_ONLY = {"click", "show_numbers", "hide_numbers", "click_number"}
NO_OPS = {"stop", "stop_listening", "dictation", "confirm"}  # handled by the queue or the browser UI
RISKY = {"alt+f4", "ctrl+w", "ctrl+q", "ctrl+shift+w", "cmd+w", "cmd+q", "cmd+shift+w", "win+d", "win+l"}
SCROLL_UNIT = {"Windows": 120, "Darwin": 3, "Linux": 1}  # pyautogui wheel units per notch
WIKI_SEARCH = "https://en.wikipedia.org/w/index.php?go=Go&search="
GOOGLE_SEARCH = "https://www.google.com/search?q="
# "search X" while on one of these sites goes straight to that site's results page.
SITE_SEARCH = {
    "wikipedia.org": WIKI_SEARCH,
    "youtube.com": "https://www.youtube.com/results?search_query=",
    "github.com": "https://github.com/search?q=",
    "amazon.": "https://www.amazon.com/s?k=",
    "reddit.com": "https://www.reddit.com/search/?q=",
    "stackoverflow.com": "https://stackoverflow.com/search?q=",
    "bing.com": "https://www.bing.com/search?q=",
    "duckduckgo.com": "https://duckduckgo.com/?q=",
    "google.": GOOGLE_SEARCH,
}


def wiki_lookup(query: str, heading: str):
    """(article title, section anchor) from Wikipedia's API, so a spoken "spacex" finds "#SpaceX".
    Returns (None, None) on any failure; the caller falls back to search URL + find-in-page."""
    def get(params):
        url = "https://en.wikipedia.org/w/api.php?" + urlencode({**params, "format": "json"})
        req = urllib.request.Request(url, headers={"User-Agent": "Vocara/0.1 (voice control desktop agent)"})
        with urllib.request.urlopen(req, timeout=4) as r:
            return json.load(r)

    try:
        hits = get({"action": "query", "list": "search", "srsearch": query, "srlimit": 1})["query"]["search"]
        if not hits:
            return None, None
        title = hits[0]["title"]
        sections = get({"action": "parse", "page": title, "prop": "sections", "redirects": 1})["parse"]["sections"]
        want = heading.strip().lower()
        for s in sections:
            if s["line"].strip().lower() == want:
                return title, s["anchor"]
        for s in sections:  # "career" -> "Business career"
            if want in s["line"].lower():
                return title, s["anchor"]
        return title, None
    except Exception as err:  # offline, API change, odd input
        log.info("wikipedia lookup failed: %s", err)
        return None, None


class Failure(Exception):
    """An action could not run; the rest of the sequence is skipped."""


class RealBackend:
    def __init__(self):
        import pyautogui
        import pyperclip

        pyautogui.FAILSAFE = True
        pyautogui.PAUSE = 0.15
        self.gui, self.clip = pyautogui, pyperclip

    def write(self, text):
        self.gui.write(text, interval=0.01)

    def paste(self, text, mod):
        previous = self.clip.paste()
        self.clip.copy(text)
        self.gui.hotkey(mod, "v")
        time.sleep(0.2)
        self.clip.copy(previous)

    def hotkey(self, *keys):
        self.gui.hotkey(*keys)

    def scroll(self, clicks, horizontal=False):
        if horizontal:
            with self.gui.hold("shift"):
                self.gui.scroll(clicks)
        else:
            self.gui.scroll(clicks)

    def open_url(self, url):
        webbrowser.open_new_tab(url)  # always a new tab, never the Vocara tab

    def launch(self, argv):
        subprocess.Popen(argv)

    def active_title(self):
        try:
            return self.gui.getActiveWindowTitle()  # Windows only; None elsewhere
        except Exception:
            return None

    def activate(self, title):
        """Bring the first window whose title contains `title` to the front (Windows)."""
        try:
            windows = self.gui.getWindowsWithTitle(title)
        except Exception:
            return False
        for w in windows:
            try:
                if w.isMinimized:
                    w.restore()
                w.activate()
                return True
            except Exception:
                continue
        return False

    def sleep(self, s):
        time.sleep(s)


class DryBackend:
    """Logs instead of acting. Also used by the tests."""

    def __init__(self, title=None):
        self.calls, self.title = [], title

    def __getattr__(self, name):
        def record(*args):
            self.calls.append((name, *args))
            log.info("[dry-run] %s%s", name, args)
        return record

    def active_title(self):
        return self.title

    def activate(self, title):
        self.calls.append(("activate", title))
        return True

    def sleep(self, s):
        pass


class Agent:
    def __init__(self, apps: dict, backend, os_name=None, focus_delay=1.5, page_delay=2.0, lookup=wiki_lookup):
        self.apps, self.io = apps, backend
        self.lookup = lookup
        self.plan, self.step = [], 0  # the current run, so a step can see what comes next
        self.os = os_name or platform.system()
        self.mod = "command" if self.os == "Darwin" else "ctrl"
        self.focus_delay = focus_delay
        self.page_delay = page_delay  # seconds for a new tab or page to load before the next keystroke
        self.app = None      # app name whose shortcuts apply
        self.site = None     # host of the page the browser is on
        self.article = None  # last Wikipedia search
        # True only for a tab this agent opened during the current run. The Vocara tab itself is
        # usually in front at the start of a run (you just clicked its mic), so a run never reuses
        # whatever tab happens to be active.
        self.tab_open = False

    def begin_run(self, actions: list):
        """Called before every run of actions."""
        self.tab_open = False
        self.plan, self.step = list(actions), 0
        first = next((a.get("type") for a in actions if a.get("type") not in NO_OPS), None)
        # "type hello" said after "open claude": clicking Vocara's mic moved focus away, so bring the app back.
        if first in ("type", "press", "scroll") and self.app and self.app != "browser":
            self.refocus(self.app)

    def refocus(self, name):
        spec = self.apps.get(name) or {}
        title = spec.get("window_title")
        if self.os == "Windows" and title:
            self.io.activate(title)
            self.io.sleep(0.5)
            actual = self.io.active_title()
            if actual is not None and title.lower() not in actual.lower():
                raise Failure(f"Could not bring {name} back to the front. Hands-free mode keeps it there.")
        elif self.os == "Darwin" and (spec.get("launch") or {}).get("mac"):
            self.io.launch(["open", "-a", spec["launch"]["mac"]])
            self.io.sleep(0.5)

    # ------------------------------------------------------------ helpers
    def keys(self, combo: str) -> list:
        mapping = {"cmd": "command" if self.os == "Darwin" else "ctrl", "win": "win", "escape": "esc"}
        return [mapping.get(k, k) for k in combo.lower().split("+") if k]

    def open_tab(self, url):
        self.io.open_url(url)
        self.io.sleep(self.page_delay)  # let the new tab come to the front and load
        self.tab_open, self.app = True, "browser"
        self.site = urlparse(url).hostname

    def next_type(self):
        """Type of the action after the one running now, within this run."""
        return self.plan[self.step]["type"] if self.step < len(self.plan) else None

    def search_url(self, query):
        host = self.site or ""
        base = next((b for key, b in SITE_SEARCH.items() if key in host), GOOGLE_SEARCH)
        return base + quote_plus(query)

    def find_in_page(self, text):
        self.io.hotkey(self.mod, "f")
        self.io.sleep(0.3)
        self.type_text(text)
        self.io.hotkey("enter")
        self.io.sleep(0.2)
        self.io.hotkey("esc")

    def type_text(self, text):
        if text.isascii():
            self.io.write(text)
        else:  # Hindi and other non-ASCII text goes through the clipboard
            self.io.paste(text, self.mod)

    # ------------------------------------------------------------ actions
    def execute(self, a: dict) -> str:
        self.step += 1
        kind = a.get("type")
        if kind not in ALLOWED:
            raise Failure(f"{kind} is not an allowed action.")
        if kind in PLAYGROUND_ONLY:
            raise Failure("Clicking on-screen items works in the Playground only.")
        if kind in NO_OPS:
            return "ok"
        return getattr(self, f"do_{kind}")(a)

    def do_open_url(self, a):
        url = a["url"]
        if not url.startswith(("https://", "http://")):
            raise Failure("Only web addresses can be opened.")
        self.article = None
        if self.next_type() in ("search", "goto_section"):
            # "open YouTube and search cats": go straight to the results page in one tab.
            self.site = urlparse(url).hostname
            return f"Going to {self.site}"
        self.open_tab(url)
        return f"Opened {self.site}"

    def do_open_app(self, a):
        name = a["name"]
        spec = self.apps.get(name)
        if not spec:
            raise Failure(f"{name} is not in hands/apps.yaml yet.")
        if spec.get("url"):
            self.open_tab(spec["url"])
        else:
            target = (spec.get("launch") or {}).get({"Windows": "windows", "Darwin": "mac"}.get(self.os, "linux"))
            if not target:
                raise Failure(f"No launch command for {name} on {self.os} in hands/apps.yaml.")
            if self.os == "Windows":
                argv = ["cmd", "/c", "start", "", *shlex.split(target, posix=False)]
            elif self.os == "Darwin":
                argv = ["open", "-a", target]
            else:
                argv = shlex.split(target)
            self.io.launch(argv)
            self.tab_open = False
        self.app, self.site, self.article = name, None, None
        self.io.sleep(spec.get("focus_delay", self.focus_delay))
        expected = spec.get("window_title")
        actual = self.io.active_title()
        if expected and actual is not None and expected.lower() not in actual.lower():
            raise Failure(f"{name} did not come to the front (the active window is {actual or 'unknown'}).")
        if spec.get("shortcuts", {}).get("focus"):
            self.io.hotkey(*self.keys(spec["shortcuts"]["focus"]))
        return f"Opened {name}"

    def do_search(self, a):
        q = a["query"]
        url = self.search_url(q)  # on the site this agent last opened, else Google
        if "wikipedia.org" in url:
            self.article, self.site = q, "en.wikipedia.org"
            if self.next_type() == "goto_section":
                return f"Found {q} on Wikipedia"  # the section step opens the article at the right place
            self.open_tab(url)
            return f"Searched Wikipedia for {q}"
        self.open_tab(url)
        return f"Searched {self.site} for {q}"

    def do_goto_section(self, a):
        heading = a["heading"]
        if self.article and self.site and "wikipedia.org" in self.site:
            title, anchor = self.lookup(self.article, heading)
            if title and anchor:
                self.open_tab(f"https://en.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}#{anchor}")
                return f"Went to {heading}"
            # No exact anchor: open the article, then find the words on the page.
            self.open_tab(f"https://en.wikipedia.org/wiki/{quote(title.replace(' ', '_'))}" if title
                          else WIKI_SEARCH + quote_plus(self.article))
            self.find_in_page(heading)
            return f"Searched the page for {heading}"
        if self.tab_open:
            self.find_in_page(heading)
            return f"Searched the page for {heading}"
        raise Failure("Open a page first, for example: open Wikipedia, search Elon Musk and go to SpaceX.")

    def do_type(self, a):
        self.type_text(a["text"])
        return "Typed text"

    def do_press(self, a):
        combo = a["keys"]
        shortcuts = (self.apps.get(self.app) or {}).get("shortcuts", {})
        if combo in ("send", "new_chat", "focus"):
            if combo in shortcuts:
                combo = shortcuts[combo]
            elif combo == "send":
                combo = "enter"
            else:
                raise Failure(f"No {combo.replace('_', ' ')} shortcut for {self.app or 'this app'} in hands/apps.yaml.")
        if combo.lower() in RISKY and not a.get("confirmed"):
            raise Failure(f"{combo} can close things, so it needs a spoken yes first.")
        self.io.hotkey(*self.keys(combo))
        return f"Pressed {combo}"

    def do_scroll(self, a):
        direction, amount = a["direction"], a.get("amount", 3)
        if direction in ("top", "bottom"):
            self.io.hotkey("home" if direction == "top" else "end")
        else:
            clicks = amount * SCROLL_UNIT.get(self.os, 1) * (1 if direction in ("up", "left") else -1)
            self.io.scroll(clicks, direction in ("left", "right"))
        return f"Scrolled {direction}"

    def do_back(self, a):
        if self.os == "Darwin":
            self.io.hotkey("command", "[")
        else:
            self.io.hotkey("alt", "left")
        return "Went back"


# ---------------------------------------------------------------- networking

async def serve(agent: Agent, server: str, code: str, dry_run: bool):
    import websockets  # imported here so the tests do not need it

    url = f"{server}?role=agent&token={code}"
    epoch = 0
    queue: asyncio.Queue = asyncio.Queue()
    backoff = 1

    async def worker(ws):
        nonlocal epoch
        while True:
            run_id, actions, start = await queue.get()
            skip = None
            try:
                await asyncio.to_thread(agent.begin_run, actions)
            except Failure as err:
                skip = str(err)
            for i, action in enumerate(actions):
                if epoch != start:
                    ok, message = False, "Stopped"
                elif skip:
                    ok, message = False, f"Skipped because an earlier step failed: {skip}"
                else:
                    try:
                        log.info("run %s", json.dumps(action))
                        message = await asyncio.to_thread(agent.execute, action)
                        ok = True
                    except Failure as err:
                        ok, message, skip = False, str(err), str(err)
                    except Exception as err:  # includes pyautogui.FailSafeException
                        log.exception("action failed")
                        ok, message, skip = False, f"{type(err).__name__}: {err}", "the desktop agent hit an error"
                await ws.send(json.dumps({"type": "result", "id": run_id, "index": i, "ok": ok, "message": message}))
            await ws.send(json.dumps({"type": "done", "id": run_id}))

    while True:
        try:
            async with websockets.connect(url, max_size=2**20) as ws:
                backoff = 1
                await ws.send(json.dumps({"type": "hello", "os": agent.os, "dry_run": dry_run, "apps": sorted(agent.apps)}))
                print(f"Connected to {server}. Pairing code: {code}")
                task = asyncio.create_task(worker(ws))
                try:
                    async for raw in ws:
                        msg = json.loads(raw)
                        if msg.get("type") == "stop":
                            epoch += 1
                            while not queue.empty():
                                queue.get_nowait()
                            log.info("stop: queue cleared")
                        elif msg.get("type") == "run":
                            await queue.put((msg.get("id"), msg.get("actions", []), epoch))
                finally:
                    task.cancel()
        except (OSError, Exception) as err:  # server down or restarted: retry
            log.warning("connection lost (%s); retrying in %ss", type(err).__name__, backoff)
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, 30)


def load_apps(path: Path) -> dict:
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return data.get("apps", {})


def main():
    p = argparse.ArgumentParser(description="Vocara desktop agent")
    p.add_argument("--server", default="ws://localhost:3000/ws/hands")
    p.add_argument("--code", help="pairing code (default: a random 6-digit code)")
    p.add_argument("--apps", default=str(Path(__file__).with_name("apps.yaml")))
    p.add_argument("--focus-delay", type=float, default=1.5, help="seconds to wait after opening an app")
    p.add_argument("--page-delay", type=float, default=2.0, help="seconds to wait for a browser tab to load")
    p.add_argument("--dry-run", action="store_true", help="log actions instead of performing them")
    args = p.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s")

    code = args.code or f"{secrets.randbelow(10**6):06d}"
    backend = DryBackend() if args.dry_run else RealBackend()
    agent = Agent(load_apps(Path(args.apps)), backend, focus_delay=args.focus_delay, page_delay=args.page_delay)
    if agent.os == "Linux":
        print("Note: pyautogui is unreliable under Wayland. An X11 session works best.")
    print(f"\n  Vocara pairing code: {code}\n  Type it into the Desktop panel in the browser.\n")
    try:
        asyncio.run(serve(agent, args.server, code, args.dry_run))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
