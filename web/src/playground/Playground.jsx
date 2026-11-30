import { Component, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { Badge } from "@astryxdesign/core/Badge";
import { Text } from "@astryxdesign/core/Text";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { Icon } from "@astryxdesign/core/Icon";
import { Divider } from "@astryxdesign/core/Divider";
import { ChatBubbleLeftRightIcon, CommandLineIcon, GlobeAltIcon, LightBulbIcon } from "@heroicons/react/24/outline";
import { prefersReducedMotion } from "../motion.js";
import { AppScopeProvider, RegistryProvider, bestMatch, createRegistry, orderedButtons, useVoiceTarget } from "./registry.jsx";
import ChatApp from "./ChatApp.jsx";
import PageApp from "./PageApp.jsx";
import AgentApp from "./AgentApp.jsx";

const STEP_MS = 450;
const SCROLL_STEP_PX = 120;
const APPS = { chat: "Chat", page: "Page", agent: "Agent" };
const APP_META = {
  chat: { icon: ChatBubbleLeftRightIcon, color: "blue", about: "Practice chat. Works like Claude or ChatGPT." },
  page: { icon: GlobeAltIcon, color: "green", about: "A wiki-style web page to search and read." },
  agent: { icon: CommandLineIcon, color: "purple", about: "A coding agent, like Codex or OpenCode." },
};
const GUIDE_KEY = "vocara.guideDone";
const readGuideDone = () => {
  try {
    return localStorage.getItem(GUIDE_KEY) === "1";
  } catch {
    return false;
  }
};

export const AppIcon = ({ app, size = "md" }) => (
  <Card variant={APP_META[app].color} padding={size === "lg" ? 2 : 1.5}>
    <Icon icon={APP_META[app].icon} size={size} />
  </Card>
);
// Desktop app names from the interpreter, mapped onto the mock apps.
const APP_MAP = {
  chat: "chat", claude: "chat", chatgpt: "chat",
  page: "page", chrome: "page", edge: "page", firefox: "page",
  agent: "agent", codex: "agent", opencode: "agent", vscode: "agent", terminal: "agent",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (message) => ({ ok: true, message });
const fail = (message) => ({ ok: false, message });
const titleCase = (s) => (s === s.toLowerCase() ? s.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) : s);

function flash(el, block = "nearest") {
  el.scrollIntoView?.({ block, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  el.style.outline = "3px solid var(--color-accent)";
  el.style.outlineOffset = "3px";
  setTimeout(() => {
    el.style.outline = "";
    el.style.outlineOffset = "";
  }, 900);
}

function scrollParent(el) {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (/(auto|scroll)/.test(overflowY) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement;
}

/** Keeps one broken mock app from taking down the whole screen. */
class AppErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err) {
    console.log("[playground] app crashed", err);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Banner status="error" title="This app hit a problem" collapsible={false}
        description="The rest of Vocara still works. Switch apps or reload the page to reset it."
        endContent={<Button label="Reset app" clickAction={() => this.setState({ failed: false })} />} />
    );
  }
}

function DockButton({ app, active, onOpen }) {
  const ref = useVoiceTarget(APPS[app].toLowerCase(), { aliases: [`${APPS[app]} app`, `open ${APPS[app]}`] });
  return (
    <Button ref={ref} label={APPS[app]} size="lg" icon={<Icon icon={APP_META[app].icon} />}
      variant={active ? "secondary" : "ghost"} width="100%" clickAction={() => onOpen(app)} />
  );
}

function Guide({ onRun, onClose }) {
  return (
    <Card variant="muted">
      <VStack gap={3}>
        <HStack gap={2} align="center">
          <Icon icon={LightBulbIcon} color="warning" />
          <Heading level={2}>Welcome! This is your practice desktop</Heading>
        </HStack>
        <Text>Everything here can be done by voice, and nothing here touches your real computer.</Text>
        <VStack gap={1.5}>
          {[
            "Tap “Tap to speak” on the right, or pick Hands-free to keep listening.",
            "Say a command, for example “open page and search Elon Musk”.",
            "Watch each step tick off under Now running. Say “go back” or “stop” any time.",
          ].map((step, i) => (
            <HStack key={i} gap={2} align="start">
              <Badge label={String(i + 1)} variant="info" />
              <Text>{step}</Text>
            </HStack>
          ))}
        </VStack>
        <HStack gap={2}>
          <Button variant="primary" label="Show me" clickAction={() => onRun("open page and search Elon Musk")} />
          <Button variant="secondary" label="Got it" clickAction={onClose} />
        </HStack>
      </VStack>
    </Card>
  );
}

function NumbersOverlay({ registry, active }) {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const update = () =>
      setItems(orderedButtons(registry, active).map((e, i) => {
        const r = e.ref.current.getBoundingClientRect();
        return { n: i + 1, top: r.top - 10, left: r.left - 10 };
      }));
    update();
    const timer = setInterval(update, 300); // follows scrolling, resizing and app switches
    return () => clearInterval(timer);
  }, [registry, active]);
  return createPortal(
    items.map(({ n, top, left }) => (
      <StackItem key={n} aria-hidden="true" style={{ position: "fixed", top, left, zIndex: 1000, pointerEvents: "none" }}>
        <Badge label={String(n)} variant="info" />
      </StackItem>
    )),
    document.body,
  );
}

/** The mock desktop. Exposes { run(actions, epoch), cancel(), epoch() } through controlRef. */
export default function Playground({ controlRef, onRun, onActiveChange }) {
  const [registry] = useState(createRegistry);
  const [active, setActive] = useState("chat");
  const [article, setArticle] = useState(null);
  const [query, setQuery] = useState("");
  const [numbers, setNumbers] = useState(false);
  const [guideDone, setGuideDone] = useState(readGuideDone);
  useEffect(() => onActiveChange?.(active), [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeGuide = () => {
    setGuideDone(true);
    try {
      localStorage.setItem(GUIDE_KEY, "1");
    } catch {
      /* private mode */
    }
  };
  const history = useRef([]);
  const epoch = useRef(0);
  const state = useRef({});
  state.current = { active, article };

  const scrollRoot = () => {
    const anchor = registry.list((e) => e.app === state.current.active && e.ref.current.offsetParent)[0];
    return scrollParent(anchor?.ref.current);
  };
  const snapshot = () => history.current.push({ ...state.current, scroll: scrollRoot()?.scrollTop ?? 0 });
  const restoreScroll = (top) => setTimeout(() => scrollRoot()?.scrollTo({ top }), 60);
  const visibleButtons = () => orderedButtons(registry, state.current.active);
  const activate = (entry) => {
    flash(entry.ref.current);
    entry.ref.current.click();
  };
  const activeInput = () => {
    const { active } = state.current;
    const focused = registry.entries.get(registry.focusedInput);
    if (focused?.app === active && focused.ref.current) return focused;
    return registry.list((e) => e.kind === "input" && e.app === active)[0];
  };
  const openApp = (app) => {
    if (app === state.current.active) return;
    snapshot();
    setActive(app);
  };

  async function execOne(a) {
    const { active, article } = state.current;
    switch (a.type) {
      case "open_app": {
        const app = APP_MAP[a.name];
        if (!app) return fail(`${a.name} is a desktop app. Desktop mode can open it once the agent is connected.`);
        openApp(app);
        return ok(`Opened ${APPS[app]}`);
      }
      case "open_url":
        if (!/wikipedia\.org/.test(a.url)) return fail("The Playground only has the wiki-style Page. Desktop mode opens other sites.");
        openApp("page");
        return ok("Opened Page");
      case "search":
        snapshot();
        setActive("page");
        setArticle(titleCase(a.query));
        setQuery("");
        restoreScroll(0);
        return ok(`Searched for ${a.query}`);
      case "goto_section": {
        if (active !== "page" || !article) return fail("Open the Page and search for a topic first.");
        const match = bestMatch(registry.list((e) => e.kind === "section"), a.heading);
        if (!match) return fail(`There is no section called ${a.heading}.`);
        snapshot();
        flash(match.ref.current, "start");
        return ok(`Went to ${match.label}`);
      }
      case "click": {
        const match = bestMatch(visibleButtons(), a.label);
        if (!match) return fail(`I couldn't find a button called ${a.label}.`);
        activate(match);
        return ok(`Clicked ${match.label}`);
      }
      case "show_numbers":
        setNumbers(true);
        return ok("Showing numbers");
      case "hide_numbers":
        setNumbers(false);
        return ok("Numbers hidden");
      case "click_number": {
        const list = visibleButtons();
        if (a.n > list.length) return fail(`There is no number ${a.n}. I can see ${list.length}.`);
        activate(list[a.n - 1]);
        return ok(`Clicked ${list[a.n - 1].label}`);
      }
      case "type": {
        const input = activeInput();
        if (!input) return fail("There is no text box here to type into.");
        input.setValue((v) => (v ? `${v} ${a.text}` : a.text));
        input.ref.current.focus();
        flash(input.ref.current);
        return ok("Typed text");
      }
      case "press": {
        if (a.keys === "escape") {
          setNumbers(false);
          return ok("Escape");
        }
        if (a.keys === "send" || a.keys === "enter" || a.keys === "new_chat") {
          const label = a.keys === "new_chat" ? "new chat" : "send";
          const match = bestMatch(visibleButtons().filter((e) => e.app === active), label);
          if (match) {
            activate(match);
            return ok(`Pressed ${match.label}`);
          }
          const input = a.keys !== "new_chat" && activeInput();
          if (input) {
            input.submit();
            return ok("Submitted");
          }
          return fail(`There is nothing to ${label} here.`);
        }
        return fail(`The key ${a.keys} works in Desktop mode only.`);
      }
      case "scroll": {
        const el = scrollRoot();
        if (!el) return fail("Nothing to scroll here.");
        snapshot();
        const behavior = prefersReducedMotion() ? "auto" : "smooth";
        if (a.direction === "top") el.scrollTo({ top: 0, behavior });
        else if (a.direction === "bottom") el.scrollTo({ top: el.scrollHeight, behavior });
        else {
          const d = a.amount * SCROLL_STEP_PX;
          const by = { up: [0, -d], down: [0, d], left: [-d, 0], right: [d, 0] }[a.direction];
          el.scrollBy({ left: by[0], top: by[1], behavior });
        }
        return ok(`Scrolled ${a.direction}`);
      }
      case "back": {
        const prev = history.current.pop();
        if (!prev) return fail("There is nothing to go back to.");
        setActive(prev.active);
        setArticle(prev.article);
        restoreScroll(prev.scroll);
        return ok("Went back");
      }
      case "stop":
        epoch.current++;
        return ok("Stopped");
      case "stop_listening":
        return ok("Stopped listening");
      case "dictation":
        return ok(a.on ? "Dictation on" : "Dictation off");
      case "confirm":
        return ok("Nothing to confirm");
      default:
        return fail(`${a.type} is not supported in the Playground.`);
    }
  }

  async function run(actions, startEpoch, onStep) {
    const results = [];
    for (const [i, a] of actions.entries()) {
      if (epoch.current !== startEpoch) {
        results.push(fail("Stopped"));
        onStep?.(i, results[i]);
        continue;
      }
      onStep?.(i, null); // running
      let result;
      try {
        result = await execOne(a);
      } catch (err) {
        console.log("[executor] failed", a, err);
        result = fail("Something went wrong running that step.");
      }
      console.log("[executor]", a, result);
      results.push(result);
      onStep?.(i, result);
      await sleep(STEP_MS); // let React render and let viewers follow along
    }
    return results;
  }

  controlRef.current = { run, cancel: () => epoch.current++, epoch: () => epoch.current };

  return (
    <RegistryProvider registry={registry}>
      <HStack gap={4} align="stretch" height="100%">
        <VStack gap={2} width={150}>
          <Text type="label">Apps</Text>
          {Object.keys(APPS).map((app) => (
            <DockButton key={app} app={app} active={active === app} onOpen={openApp} />
          ))}
        </VStack>
        <StackItem size="fill" isScrollable>
          <VStack gap={4}>
          {!guideDone && <Guide onRun={(p) => onRun?.(p)} onClose={closeGuide} />}
          <Card elevation="med" padding={0}>
            <HStack gap={3} align="center" paddingInline={4} paddingBlock={3}>
              <AppIcon app={active} />
              <VStack gap={0.5}>
                <Heading level={2}>{APPS[active]}</Heading>
                <Text type="supporting">{APP_META[active].about}</Text>
              </VStack>
              <StackItem size="fill" />
              <Badge label="Practice app" variant="neutral" />
            </HStack>
            <Divider />
            <VStack padding={4}>
            {Object.keys(APPS).map((app) => (
              <StackItem key={app} hidden={active !== app}>
                <AppErrorBoundary>
                <AppScopeProvider app={app}>
                  {app === "chat" && <ChatApp />}
                  {app === "page" && <PageApp article={article} query={query} setQuery={setQuery} onSearch={(q) => execOne({ type: "search", query: q })} />}
                  {app === "agent" && <AgentApp />}
                </AppScopeProvider>
                </AppErrorBoundary>
              </StackItem>
            ))}
            </VStack>
          </Card>
          </VStack>
        </StackItem>
      </HStack>
      {numbers && <NumbersOverlay registry={registry} active={active} />}
    </RegistryProvider>
  );
}
