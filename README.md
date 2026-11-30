# Vocara

**Talk to your computer. No keyboard, no trackpad.**
Speak to open apps, dictate, click, scroll and drive AI coding agents, in English, Hinglish or Hindi.
Built for people with motor disabilities and RSI, and for anyone who would rather just say it.

Theme: **Everyday access for all.**

![Vocara: a voice-assistant conversation on the left, the practice workspace on the right](docs/screenshot.png)

## Quick start

```bash
git clone https://github.com/Aspirant200715/Vocara.git
cd Vocara
docker compose up
```

Open **http://localhost:3000** in **Chrome or Edge**, tap **Tap to speak** and say *"open page and search Elon Musk"*.

- **No keys and no `.env` needed.** The offline rules interpreter handles every command below.
- Voice needs Chrome or Edge (the Web Speech API). In other browsers the typed command box does everything.
- Allow microphone access when the browser asks. If you said no, click the lock icon in the address bar.
- Searches like *"search lofi music on YouTube"* open a new tab. Browsers block tabs opened by voice until you
  allow pop-ups for `localhost:3000` (click the blocked pop-up icon at the end of the address bar).

## How it works

```
 mic (Web Speech API) ─┐                    ┌─> Playground: mock apps in the browser
                       ├─> /interpret ──────┤
 typed command box ────┘   rules parser     └─> /ws/hands ──> hands/agent.py on your desktop
                           (+ optional LLM)       pairing code      (pyautogui, runs outside Docker)
```

1. **Listen.** Chrome turns speech into text. You see a live caption; only the final sentence is sent.
2. **Interpret.** `api/rules.py` splits the sentence into clauses and maps each to an action
   (`open_url`, `open_app`, `search`, `goto_section`, `click`, `type`, `press`, `scroll`, `back`, `stop` ...).
   It works without punctuation, so *"open claude new chat type hello send it"* becomes four steps.
   Anything it can't understand is reported back as "I didn't understand ...".
3. **Act.** The **Workspace** (practice apps on the right) runs actions with a highlight on each target,
   and the conversation shows every step ticking off. Real websites and web searches open in a **new tab**.
   **Desktop mode** sends the actions to the local agent, which drives your real apps.
4. **Confirm.** A short spoken reply. The mic pauses while Vocara speaks so it never hears itself.

Mic modes: **Tap to talk** (one sentence per tap) or **Hands-free** (keeps listening; say *"stop listening"* to pause).

## Command cheat sheet

| Say | What happens |
|---|---|
| open Wikipedia · open Claude · go to OpenCode | open a site or app |
| search for Elon Musk · look up apple fold phone | search (opens a new browser tab on the desktop) |
| search lofi music on YouTube · search YouTube for cats · go to Google and search for cats | search on a site |
| go to SpaceX · go to the personal life section | jump to a heading |
| click send · press the submit button | click a visible button |
| show numbers · click 3 · hide numbers | click by number |
| type hello world, send it | type, then send |
| new chat · send it · press enter · press control c | keys and shortcuts |
| scroll down · scroll up a little · scroll down 5 · scroll to the top | scroll |
| go back | back |
| stop · cancel | stop the running steps |
| stop listening | pause hands-free mode |
| start dictation … stop dictation | type everything said in between |
| yes | confirm a risky step (for example *press alt f4*) |

Chain steps with *and*, *then*, commas, or nothing at all:
*"open Wikipedia, search Elon Musk and go to SpaceX"*.

**Hinglish and Hindi** (switch the mic to **HI-IN**):

| Say | Means |
|---|---|
| wikipedia kholo · विकिपीडिया खोलो | open Wikipedia |
| elon musk search karo · एलन मस्क खोजो | search |
| spacex pe jao · स्पेसएक्स पर जाओ | go to a section |
| hello likho aur bhejo · नमस्ते लिखो और भेजो | type, then send |
| neeche · upar · wapas jao · नीचे · ऊपर · वापस जाओ | scroll down, up, back |
| naya chat · ruko · haan · नया चैट · रुको · हाँ | new chat, stop, yes |

Connect steps with *phir / फिर* and *aur / और*.

## Desktop agent

The agent runs on your machine (not in Docker) and performs the same actions on your real desktop.

```bash
pip install -r hands/requirements.txt
python hands/agent.py --dry-run     # first, just log what it would do
python hands/agent.py               # then for real
```

It prints a **6-digit pairing code**. Enter it in the header, click **Pair**, then switch to **Desktop**.
Only a browser holding that code can drive the agent.

| OS | Notes |
|---|---|
| Windows | Works out of the box. Vocara checks the active window title before typing. |
| macOS | Allow your terminal under System Settings → Privacy & Security → **Accessibility**. |
| Linux | Use an **X11** session (pyautogui is unreliable on Wayland). Install `xclip` for Hindi paste. |

- **Apps and shortcuts** live in `hands/apps.yaml`: launch command per OS, the expected window title, and
  shortcuts such as *new chat*. App versions differ, so test each shortcut on your machine.
- **Safety:** moving the mouse into a screen corner aborts (pyautogui failsafe). Only a fixed list of
  action types runs, spoken text is never executed as a shell command, a failed step skips the rest
  of the sequence, and window-closing keys (alt+f4, ctrl+w, …) wait for a spoken *"yes"*.
- Hindi and other non-English text is typed through the clipboard, which is restored afterwards.
- Websites and searches always open in a **new tab**, so the Vocara tab is never navigated away.
  *"Search lofi on YouTube"* opens YouTube's results page directly, and *"go to SpaceX"* on Wikipedia
  opens the article at the right section (looked up through Wikipedia's API).
- **Use Hands-free mode on the desktop.** Tapping the mic brings the Vocara tab to the front; if you do,
  the agent brings the last app you opened back to the front before typing into it.
- If the agent disconnects, Vocara says so and switches back to the Playground.

## Optional AI mode

Vocara never needs an LLM. To accept looser phrasing, copy `.env.example` to `.env` and set:

```bash
LLM_PROVIDER=gemini        # or groq
LLM_API_KEY=your-key
# LLM_MODEL=...            # optional; check the provider's current model names and free-tier limits
```

The rules interpreter still runs first. The LLM is only asked about sentences the rules could not fully
understand, its answer is checked against the action schema, and any invalid answer, timeout or rate
limit falls back to the rules. The header shows **Basic mode** or **AI mode**.

## Tests

```bash
pip install -r api/requirements-dev.txt
pytest api hands
```

179 tests cover the interpreter (60+ English phrases including every phrase from the demo, Hinglish and
Hindi, unpunctuated speech, nonsense input), the action schema, the WebSocket relay and pairing, the
desktop agent's logic (with a recording backend, so nothing touches your screen), and the LLM fallback.

The frontend was audited with axe-core (0 violations), keyboard-only navigation and an offline check.

## Privacy

- Your **audio never reaches Vocara's server.** Chrome's speech service (Google) turns it into text,
  so Chrome's own privacy terms apply to the audio. Offline speech recognition is on the roadmap.
- Transcripts go only to your local server and are not logged unless you set `VOCARA_LOG_TRANSCRIPTS=1`.
- Nothing is stored. In AI mode, sentences the rules could not understand are sent to the LLM provider you chose.

## Known limits

- Voice needs Chrome or Edge and an internet connection (for Chrome's speech service).
- The desktop agent cannot click arbitrary on-screen elements; *click* and *show numbers* work in the Playground.
- Jumping to a Wikipedia section uses the heading's anchor when it is spoken with capitals and find-in-page otherwise.
- A command word inside a search phrase (*"search for places to go to"*) can split the sentence early.
- Hindi support covers the verified command set above; recognition quality varies by accent and microphone.

## Roadmap

- Offline speech recognition (Whisper) so audio never leaves the machine
- A wake word for fully hands-free use
- Pointing at any on-screen element on the real desktop
- More languages and per-user custom commands
- A hosted demo

## Project layout

```
api/     FastAPI server: interpreter (rules, Hinglish, optional LLM), /interpret, /ws/hands relay
web/     React + Vite frontend built with the Astryx design system
hands/   desktop agent (pyautogui), apps.yaml, tests
```

## License

[MIT](LICENSE)
