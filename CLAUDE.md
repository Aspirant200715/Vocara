# Vocara

No-touch interface for computers. Speak to open apps, dictate, click, scroll and
talk to AI agents with no keyboard or trackpad. Theme: Everyday access for all.

## Submission rules

- A fresh clone with **no `.env`** must run with `docker compose up` and serve the
  real main screen at `http://localhost:3000`.
- Never commit secrets. `.env` is git-ignored; only `.env.example` (placeholders) is tracked.
- A missing LLM key must never break anything. The rules parser is the default and the fallback.
- 300+ lines of original code written during the hackathon, with a commit history that shows it.
- Own placeholder content only. Do not copy Wikipedia text.
- Every control must also work by mouse and keyboard.
- Commit small and often; one phase spans several commits.

## Architecture

One interpreter turns text into a list of actions. Two executors run them:
the in-browser Playground and the local desktop agent.

```
voice input (mic or typed box) -> transcript
  -> Interpreter (rules parser default, optional LLM tier)
  -> actions -> Playground (mock apps in the browser)
             -> Desktop agent (hands/agent.py, over WebSocket, runs locally)
```

- `web/`   React (Vite) frontend, built in Docker stage 1.
- `api/`   FastAPI backend, serves the built frontend and `/interpret`, `/ws/hands`.
- `hands/` Desktop agent (pyautogui). Runs on the host, **not** in Docker.

## Action schema

| Action | Arguments | Example phrase | Runs in |
|---|---|---|---|
| `open_url` | `url` | "open Wikipedia" | Both |
| `open_app` | `name` | "open Claude" | Desktop |
| `search` | `query` | "search for Elon Musk" | Both |
| `goto_section` | `heading`, `anchor` (optional) | "go to SpaceX" | Both |
| `click` | `label` | "click send" | Playground |
| `show_numbers`, `hide_numbers`, `click_number` | `n` (click_number) | "show numbers", "click 4" | Playground |
| `type` | `text` | "type hello" | Both |
| `press` | `keys` | "send it", "new chat" | Both |
| `scroll` | `direction`, `amount` | "scroll down" | Both |
| `back`, `stop` | none | "go back", "stop" | Both |
| `dictation` | `on` | "start dictation" | Both (UI types every utterance) |
| `confirm` | none | "yes" | Both (releases a held risky step) |
| `stop_listening` | none | "stop listening" | Web UI only (pauses hands-free) |

Notes: `press.keys` is either a key combo (`enter`, `ctrl+c`) or a named shortcut (`send`, `new_chat`)
that each executor resolves per app. `scroll.direction` also allows `top`/`bottom`. After `type`, the rest
of the utterance is dictation; only a trailing "send it" / "press enter" is split off. Arguments keep the
speaker's casing. Only http(s) URLs are ever emitted.

Interpreter response (same shape from the rules parser and the LLM tier):

```json
{"transcript": "open wikipedia and search elon musk", "mode": "rules",
 "actions": [{"type": "open_url", "url": "https://en.wikipedia.org"},
             {"type": "search", "query": "elon musk"}], "unmatched": []}
```

## Voice states

idle -> listening -> interpreting -> acting -> speaking, then back to listening
(hands-free) or idle (push-to-talk). Any mic error goes to a help state where the
typed box keeps working. Recognition is paused while the app speaks.

## Conventions

- Backend: Python 3.12, FastAPI, env vars read with safe defaults.
- Frontend: React + Vite, plain CSS.
- Safety for the desktop agent: allow-listed action types only, no shell execution.

## UI rules (Astryx)

- UI is built with Astryx (`@astryxdesign/core`, neutral theme), React 19. Read `web/AGENTS.md`.
- No raw `<div>`/`<span>`, no hex or px values, no custom CSS files. Use components, props, then tokens.
- Look up props with `npx astryx component <Name>` before using a component.
- Run `npx astryx doctor --built web/dist` and `--built web` before delivering UI changes.
- Motion uses GSAP and must check `prefersReducedMotion()` (`web/src/motion.js`).

## Tests

```
pip install -r api/requirements-dev.txt
pytest api hands
```

## Playground (web/src/playground)

- Every voice-controllable control registers through `useVoiceTarget(label, {kind, aliases})`.
  `click` fuzzy-matches visible labels; `type` goes to the focused input of the active app.
- `Playground.jsx` holds the executor: one step every 450 ms with a highlight ring, a history
  stack for `back`, and an epoch counter so `stop` cancels the running and queued sequences.
- Page text is original placeholder copy. Never paste Wikipedia text.

## Desktop agent (hands/)

- `python hands/agent.py [--dry-run] [--code 123456]` prints a pairing code; the browser enters it.
- `/ws/hands` (api/hands.py) relays only between sockets holding the same code, and validates actions.
- The agent allow-lists action types, never shells out spoken text, aborts the rest of a sequence on a
  failed step, and refuses risky combos (alt+f4, ctrl+w, ...) unless `confirmed` (set after a spoken "yes").
- Per-app launch commands, window titles and shortcuts live in `hands/apps.yaml`; test them per machine.

## Interpreter tiers and Hinglish

- `api/interpreters.py`: `RulesInterpreter` (default) and `LLMInterpreter` (LLM_PROVIDER=gemini|groq + LLM_API_KEY).
  Rules run first; the LLM only sees transcripts with unmatched clauses. Its JSON is validated against the
  schema; invalid output, timeouts and the rate limit fall back to the rules with a `note`. Results are cached.
- `api/hinglish.py` rewrites Roman Hinglish and Devanagari clauses into English command forms before parsing.
  Dictated text after `type`/`likho` is never rewritten. Avoid `\b` after Devanagari; use `(?=\s|$)`.

## Accessibility and privacy rules

- Landmarks: header (`HStack as="header"`), `main` (Playground), `aside` (voice panel). Keep them.
- `body` sets `background: var(--color-background-body)` in index.html; without it contrast checks see white.
- Small `supporting`/`label` text must not use the secondary color (fails 4.5:1). Announce results with
  Astryx `useAnnounce`, not ad-hoc aria-live attributes.
- Every panel needs loading, empty and error states. Respect `prefersReducedMotion()` for any motion.
- The server never logs transcripts unless VOCARA_LOG_TRANSCRIPTS=1. No audio ever reaches the server.
- The agent never navigates the browser with the keyboard (Ctrl+L failed whenever focus stayed on another
  window). Every page opens via a new tab with the final URL: `open_url` followed by `search` goes straight
  to the site's results (`SITE_SEARCH`), and Wikipedia sections resolve their anchor through the Wikipedia
  API (`wiki_lookup`). `begin_run()` refocuses the last opened app before typing into it.
  In the interpreter, `open_url(searchable site)` + `type` folds into `search`.

## Voice in and out

- `useSpeech` listens continuously and submits after a 1.2 s pause (1.8 s if Chrome never finalizes), so a
  sentence with a breath in it arrives whole. It sends up to 3 recognizer guesses; `/interpret` picks the one
  the rules understand best (`pick_transcript` in api/main.py).
- `useSpeak` never queues speech in the same tick as `cancel()` (Chrome drops it), keeps a reference to the
  utterance, and has a safety timer so `speaking` (which pauses the mic) always clears.
- Astryx `useAnnounce()` returns the announce function itself. Never let an announcement throw before `speak()`.
