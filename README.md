# Vocara

**Talk to your computer. No keyboard, no trackpad.**

Vocara is a voice assistant that *does things* on your computer. You say a command like
*"open Claude, new chat, type hello, send it"* and Vocara opens the app, starts a new chat, types the
message and sends it, while showing every step and telling you out loud when it's done.

It understands **English, Hinglish and Hindi**, needs **no API key**, and is built for people with motor
disabilities or RSI, and for anyone who would rather just say it.

Theme: **Everyday access for all.**

![Vocara: a voice conversation on the left, the practice workspace on the right](docs/screenshot.png)

---

## Contents

1. [Run it in 2 minutes](#1-run-it-in-2-minutes)
2. [Your first commands](#2-your-first-commands)
3. [The screen, explained](#3-the-screen-explained)
4. [Control your real desktop (optional)](#4-control-your-real-desktop-optional)
5. [Everything you can say](#5-everything-you-can-say)
6. [Troubleshooting](#6-troubleshooting)
7. [How it works](#7-how-it-works)
8. [For developers](#8-for-developers)
9. [Privacy, limits and roadmap](#9-privacy-limits-and-roadmap)

---

## 1. Run it in 2 minutes

**You need:**

| What | Why | Get it |
|---|---|---|
| Docker Desktop (running) | runs the Vocara server | [docker.com](https://www.docker.com/products/docker-desktop/) |
| Google Chrome or Microsoft Edge | voice recognition is built into these browsers | |
| A microphone | to talk | |

**Steps:**

```bash
git clone https://github.com/Aspirant200715/Vocara.git
cd Vocara
docker compose up
```

The first run builds the app (about 2–3 minutes). When the log shows `Uvicorn running on http://0.0.0.0:3000`:

1. Open **http://localhost:3000** in Chrome or Edge.
2. Click **Tap to speak** and allow the microphone when the browser asks.
3. Say: ***"open page and search Elon Musk"***

That's it. No `.env` file, no keys, no account.

**To stop:** press `Ctrl+C` in the terminal, or run `docker compose down`.
**After pulling new code:** run `docker compose up --build`.

---

## 2. Your first commands

Try these in order. Each one runs in the **practice workspace** on the right, so nothing touches your real computer yet.

| Say | What you'll see |
|---|---|
| *open page and search Elon Musk* | the practice wiki opens an article |
| *go to SpaceX* | the page jumps to that section |
| *scroll down*, then *go back* | the page scrolls, then returns |
| *open chat, new chat, type hello, send it* | a message is sent in the practice chat |
| *show numbers*, then *click 2* | every button gets a number; the second one is pressed |
| *search lofi music on YouTube* | YouTube results open in a **new browser tab** |
| *stop* | cancels whatever is running |

Prefer typing? Type the same commands into the box at the bottom and press Enter.
Not sure what to say? Click any suggestion card on the welcome screen.

---

## 3. The screen, explained

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Vocara  [Basic mode] [Ready]          [Pairing code][Pair] [Workspace|Desktop] │
├──────────────────────────────────────┬───────────────────────────────────┤
│                                      │ Practice workspace [Speak a command]│
│   Conversation                       │  [Chat] [Page] [Agent]             │
│   - what you said (right)            │  ┌──────────────────────────────┐  │
│   - what Vocara did, step by step    │  │  practice app                │  │
│     ✓ open chat  ✓ type "hello" ...  │  └──────────────────────────────┘  │
│                                      │                                    │
│  [ Ask Vocara to do something… 🎤 ➤ ]│                                    │
│  [EN|हिं]  Hands-free  Voice replies  │                                    │
└──────────────────────────────────────┴───────────────────────────────────┘
```

| Part | What it does |
|---|---|
| **Mic** (🎤 in the box, *Tap to speak*, or *Speak a command*) | starts listening. All three are the same mic. |
| **Conversation** (left) | your commands and Vocara's replies. Each step ticks off live: ⏱ waiting → spinner → ✓ done / ✕ failed. |
| **Workspace / Desktop** switch (top right) | where commands run: the practice apps, or your real computer. |
| **Practice workspace** (right) | three safe practice apps: **Chat** (like Claude/ChatGPT), **Page** (like Wikipedia), **Agent** (like Codex). |
| **EN / हिं** | recognition language: English (India) or Hindi. |
| **Hands-free** | off: one command per tap. On: keeps listening; say *"stop listening"* to pause. |
| **Voice replies** | Vocara says what it did, e.g. *"Done. I opened Chat and sent it."* |
| **Basic mode / AI mode** | Basic = offline rules (default). AI = optional LLM for looser phrasing ([section 8](#optional-ai-mode)). |

Vocara waits for a short pause (about one second) before acting, so you can take a breath in the middle of a long command.

---

## 4. Control your real desktop (optional)

The **desktop agent** is a small Python program that runs on your own computer (outside Docker) and
presses keys, types and opens apps for you.

**You need:** Python 3.10 or newer.

**Step 1: install and start the agent** (in a second terminal, from the `Vocara` folder):

```bash
pip install -r hands/requirements.txt
python hands/agent.py --dry-run     # safe first run: only prints what it would do
```

It prints a **6-digit pairing code**, for example:

```
  Vocara pairing code: 482913
```

**Step 2: pair the browser.** Type the code into **Pairing code** at the top of Vocara and click **Pair**.
The header then shows *Agent on Windows (dry run)*.

**Step 3: switch to Desktop.** Click **Desktop** in the top-right switch and say
*"open Wikipedia, search Elon Musk and go to SpaceX"*. In dry-run mode the agent terminal prints the actions.

**Step 4: go live.** Stop the agent (`Ctrl+C`), start it without `--dry-run`, and pair again with the new code:

```bash
python hands/agent.py
```

**Tips:**

- **Turn on Hands-free in Desktop mode.** Clicking the mic brings the Vocara tab to the front; hands-free keeps your other apps in front while you talk.
- Websites and searches always open in a **new tab**; your Vocara tab is never replaced.
- Apps, launch commands and shortcuts are listed in `hands/apps.yaml`. App versions differ, so test each one once.

**Per operating system:**

| OS | Extra setup |
|---|---|
| Windows | none |
| macOS | System Settings → Privacy & Security → **Accessibility** → allow your Terminal app |
| Linux | use an **X11** session (not Wayland) and install `xclip` (for typing Hindi) |

**Safety built in:**

- Move the mouse into a **screen corner** to stop the agent instantly.
- Say **"stop"** to cancel the running steps.
- Keys that close windows (Alt+F4, Ctrl+W…) wait until you say **"yes"**.
- If the expected app isn't in front, the agent stops instead of typing into the wrong window.
- Only a fixed list of actions can run; nothing you say is ever executed as a shell command.
- Only a browser holding the pairing code can control the agent.

---

## 5. Everything you can say

You can chain steps with *and*, *then*, commas, or just keep talking:
*"open Wikipedia, search Elon Musk and go to SpaceX"*.

| Say | Does |
|---|---|
| open Wikipedia · open Claude · go to OpenCode | open a website or app |
| search for Elon Musk · look up apple fold phone | web search (new tab) |
| search lofi music on YouTube · search YouTube for cats | search on a specific site |
| go to SpaceX · go to the personal life section | jump to a heading on a page |
| click send · press the submit button | click a button by its name (workspace) |
| show numbers · click 3 · hide numbers | click by number (workspace) |
| type hello world, send it | type text, then send |
| new chat · send it · press enter · press control c | keys and shortcuts |
| scroll down · scroll up a little · scroll down 5 · scroll to the top | scroll |
| go back | go back |
| stop · cancel | stop what's running |
| stop listening | pause hands-free mode |
| start dictation … stop dictation | everything said in between is typed |
| yes | confirm a risky step |

**Hinglish and Hindi** (switch the mic to **हिं**):

| Say | Means |
|---|---|
| wikipedia kholo · विकिपीडिया खोलो | open Wikipedia |
| elon musk search karo · एलन मस्क खोजो | search |
| youtube pe cats search karo | search on YouTube |
| spacex pe jao · स्पेसएक्स पर जाओ | go to a section |
| hello likho aur bhejo · नमस्ते लिखो और भेजो | type, then send |
| neeche · upar · wapas jao · नीचे · ऊपर · वापस जाओ | scroll down, up, go back |
| naya chat · ruko · haan · नया चैट · रुको · हाँ | new chat, stop, yes |

Connect steps with *phir / फिर* and *aur / और*.

---

## 6. Troubleshooting

| Problem | Fix |
|---|---|
| `docker compose up` fails with *cannot connect to the Docker daemon* | Start Docker Desktop and wait until it says it's running. |
| Port 3000 is already in use | Stop the other app, or change `3000:3000` to `3001:3000` in `docker-compose.yml` and open `localhost:3001`. |
| "Voice needs Chrome or Edge" | Open Vocara in Chrome or Edge. Typing commands works in any browser. |
| "Microphone access is blocked" | Click the lock icon in the address bar → Microphone → Allow → reload. |
| "Speech service unreachable" | Chrome's speech recognition needs internet. Check your connection. |
| No spoken replies | Make sure **Voice replies** is on, the tab isn't muted, and your system volume is up. |
| A search says the browser **blocked the new tab** | Click the blocked pop-up icon at the end of the address bar → *Always allow pop-ups from localhost:3000*. |
| "That pairing code does not match the agent" | Use the code printed by the agent you're running now (it changes on every start). Only one agent can be connected. |
| The **Desktop** switch is greyed out | The agent isn't connected: start `python hands/agent.py` and pair. |
| The agent opens an app but types nothing | Turn on **Hands-free**, increase `focus_delay` for that app in `hands/apps.yaml`, or check its `window_title`. |
| "X is not in hands/apps.yaml yet" | Add the app with its launch command (see the examples in that file). |

---

## 7. How it works

```
 you speak ──> Chrome speech recognition ──> text (+ its 3 best guesses)
                                              │
                                              ▼
                               Vocara server: /interpret
                  rules interpreter (offline)  ─┐  optional LLM tier
                  turns text into actions       │  (only for what the rules
                  e.g. open_app, type, press     │   didn't understand)
                                              ▼
                     ┌────────────────────────┴───────────────────────┐
                     ▼                                                ▼
        Practice workspace (in the browser)        Desktop agent on your computer
        mock apps with a highlight on each step    via WebSocket + pairing code
```

1. **Listen.** Chrome turns speech into text. Vocara waits for a pause, then sends the sentence plus Chrome's other guesses.
2. **Understand.** The server picks the guess it understands best and splits it into steps (actions) such as
   `open_app`, `search`, `type`, `press`. It works without punctuation, so *"open claude new chat type hello send it"* becomes four steps.
3. **Act.** The steps run one by one in the practice workspace or on your desktop, and the conversation shows each one.
4. **Reply.** Vocara speaks a short summary. The mic pauses while it talks so it never hears itself.

---

## 8. For developers

### Project layout

```
api/        FastAPI server
  rules.py          rules interpreter: text -> actions (English)
  hinglish.py       Hinglish / Hindi rewrites
  interpreters.py   optional LLM tier with fallback to the rules
  actions.py        the action schema (validated everywhere)
  hands.py          /ws/hands relay between the browser and the desktop agent
  main.py           routes: /interpret, /api/health, /ws/hands, serves the web app
web/        React + Vite frontend (Astryx design system)
  src/hooks/        useSpeech (listening), useSpeak (voice replies), useHands (agent link)
  src/components/   conversation, voice orb, step list, desktop panel
  src/playground/   practice workspace: Chat, Page, Agent apps and their executor
hands/      desktop agent (pyautogui), apps.yaml, tests
CLAUDE.md   architecture notes and project rules
```

### Run the tests

```bash
pip install -r api/requirements-dev.txt
pytest api hands
```

The 200+ tests cover the interpreter (English, Hinglish, Hindi, unpunctuated speech, nonsense input),
the action schema, recognition-guess selection, the WebSocket relay and pairing, the desktop agent
(with a recording backend, so nothing touches your screen) and the LLM fallback.

### Run without Docker (live reload)

```bash
# terminal 1: server
pip install -r api/requirements.txt
uvicorn api.main:app --reload --port 3000

# terminal 2: frontend with hot reload (opens on http://localhost:5173)
cd web
npm ci
npm run dev
```

### Optional AI mode

Vocara never needs an LLM. To accept looser phrasing, copy `.env.example` to `.env`:

```bash
LLM_PROVIDER=gemini        # or groq
LLM_API_KEY=your-key
# LLM_MODEL=...            # optional; check the provider's current model names and free-tier limits
```

Then run `docker compose up --build`. The rules still run first; the LLM is only asked about sentences
they couldn't fully understand. Its answer is checked against the action schema, and any invalid answer,
timeout or rate limit falls back to the rules. The header shows **AI mode**.

### Settings

| Where | Setting | Default |
|---|---|---|
| `.env` | `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_TIMEOUT`, `LLM_RATE_PER_MIN` | none (Basic mode) |
| `.env` | `VOCARA_LOG_TRANSCRIPTS=1` | off: transcripts are not logged |
| agent flags | `--dry-run`, `--code 123456`, `--focus-delay 1.5`, `--page-delay 2.0`, `--server ws://...` | |
| `hands/apps.yaml` | launch command, window title, shortcuts per app | |

---

## 9. Privacy, limits and roadmap

**Privacy**

- Your **audio never reaches Vocara's server.** Chrome's speech service (Google) converts it to text.
- Transcripts go only to your local server and are not stored or logged.
- In AI mode, sentences the rules couldn't understand are sent to the LLM provider you chose.

**Known limits**

- Voice needs Chrome or Edge and an internet connection (for Chrome's speech service).
- On the real desktop, *click* and *show numbers* aren't available; they work in the practice workspace.
- A command word inside a search phrase (*"search for places to go to"*) can split the sentence early.
- Hindi covers the command set above; recognition quality varies by accent and microphone.

**Roadmap**

- Offline speech recognition (Whisper) so audio never leaves the machine
- A wake word for fully hands-free use
- Pointing at any on-screen element on the real desktop
- More languages and custom commands

## License

[MIT](LICENSE)
