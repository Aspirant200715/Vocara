import { useCallback, useEffect, useRef, useState } from "react";
import { Layout, LayoutPanel } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { TextInput } from "@astryxdesign/core/TextInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { useAnnounce } from "@astryxdesign/core/hooks";
import {
  ChatBubbleLeftRightIcon, CommandLineIcon, ComputerDesktopIcon, GlobeAltIcon, MagnifyingGlassIcon, MicrophoneIcon,
  PlayCircleIcon,
} from "@heroicons/react/24/outline";
import { useHands, isRisky } from "./hooks/useHands.js";
import { useSpeech } from "./hooks/useSpeech.js";
import { useSpeak } from "./hooks/useSpeak.js";
import { buildReply, buildSpokenReply, describeAction } from "./describe.js";
import Conversation from "./components/Conversation.jsx";
import DesktopPanel from "./components/DesktopPanel.jsx";
import Playground from "./playground/Playground.jsx";

const PHASES = {
  idle: { label: "Ready", variant: "neutral" },
  listening: { label: "Listening", variant: "info" },
  interpreting: { label: "Understanding", variant: "purple" },
  acting: { label: "Working", variant: "orange" },
  speaking: { label: "Speaking", variant: "success" },
  error: { label: "Mic problem", variant: "error" },
};

const MAX_CHARS = 2000;
const chunk = (text, size) => text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) || [];
const CONFIRM_PROMPT = "That can close a window. Say yes to continue, or anything else to cancel.";
const SUGGESTIONS = {
  playground: [
    { icon: GlobeAltIcon, color: "green", title: "Research a topic", phrase: "open page and search Elon Musk" },
    { icon: ChatBubbleLeftRightIcon, color: "blue", title: "Send a message", phrase: "open chat, new chat, type hello, send it" },
    { icon: CommandLineIcon, color: "purple", title: "Brief a coding agent", phrase: "open agent, type build a todo app, send it" },
    { icon: PlayCircleIcon, color: "red", title: "Search the web", phrase: "search lofi music on YouTube" },
  ],
  desktop: [
    { icon: ChatBubbleLeftRightIcon, color: "blue", title: "Message Claude", phrase: "open Claude, new chat, type hello, send it" },
    { icon: GlobeAltIcon, color: "green", title: "Jump into an article", phrase: "open Wikipedia, search Elon Musk and go to SpaceX" },
    { icon: PlayCircleIcon, color: "red", title: "Find a video", phrase: "search lofi music on YouTube" },
    { icon: MagnifyingGlassIcon, color: "orange", title: "Search Google", phrase: "go to Google and search for cats" },
  ],
};

const readCode = () => {
  try {
    return localStorage.getItem("vocara.pairCode") || "";
  } catch {
    return "";
  }
};
const now = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function App() {
  const [serverMode, setServerMode] = useState("checking");
  const [keySet, setKeySet] = useState(true);
  const [online, setOnline] = useState(() => navigator.onLine);
  // useAnnounce returns the announce function itself; an object form is accepted too, and a missing one never
  // blocks the spoken reply that follows it.
  const announceApi = useAnnounce();
  const announce = (message, politeness) => {
    try {
      (typeof announceApi === "function" ? announceApi : announceApi?.announce)?.(message, politeness);
    } catch (err) {
      console.log("[announce] failed", err);
    }
  };
  const [lang, setLang] = useState("en-IN");
  const [handsFree, setHandsFree] = useState(false);
  const [busy, setBusy] = useState(null); // "interpreting" | "acting" | null
  const [typed, setTyped] = useState("");
  const [messages, setMessages] = useState([]);
  const [target, setTarget] = useState("playground"); // "playground" | "desktop"
  const [dictation, setDictation] = useState(false);
  const [pairCode, setPairCode] = useState(readCode);
  const [pairDraft, setPairDraft] = useState(readCode);
  const nextId = useRef(1);
  const micRef = useRef(null);
  const speechRef = useRef(null);
  const playground = useRef(null);
  const queue = useRef(Promise.resolve());
  const pendingConfirm = useRef(null);
  const hands = useHands(pairCode);
  const live = useRef({});
  live.current = { target, dictation, hands };

  const { speak, speaking, muted, setMuted } = useSpeak({ lang });

  // ------------------------------------------------------------------ conversation
  const push = (...items) => setMessages((list) => [...list, ...items].slice(-200));
  const update = (id, fn) => setMessages((list) => list.map((m) => (m.id === id ? fn(m) : m)));
  /** A finished exchange with no steps, e.g. an error. */
  const reply = (text, answer, ok) => {
    announce(answer, ok ? "polite" : "assertive");
    push(
      ...(text ? [{ id: nextId.current++, role: "user", text, time: now() }] : []),
      { id: nextId.current++, role: "assistant", text: answer, time: now() },
    );
    speak(answer);
  };

  const runCommand = useCallback(
    async (text, confidence, alternatives = []) => {
      setBusy("interpreting");
      let data;
      if (text.length > MAX_CHARS && !live.current.dictation) {
        setBusy(null);
        reply(text.slice(0, 80) + "…", `That was too long. I can take up to ${MAX_CHARS} characters at a time.`, false);
        return;
      }
      try {
        // Very long dictation is typed in pieces instead of being interpreted.
        if (text.length > MAX_CHARS) throw Object.assign(new Error("long dictation"), { dictation: true });
        const res = await fetch("/interpret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: text, confidence, lang, alternatives: alternatives.slice(0, 5) }),
        });
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
        data = await res.json();
        text = data.transcript || text;
      } catch (err) {
        if (err.dictation) {
          data = { transcript: text, mode: "rules", actions: chunk(text, 1500).map((t) => ({ type: "type", text: t })), unmatched: [], chunked: true };
        } else {
          console.log("[interpret] failed", err);
          setBusy(null);
          reply(text, err.status ? "The Vocara server had a problem with that. Please try again." : "I could not reach the Vocara server.", false);
          return;
        }
      }

      const { target, dictation, hands } = live.current;
      const desktop = target === "desktop";

      // Dictation: everything except the control phrases is typed as said.
      if (dictation && !data.chunked && !(data.actions.length && data.actions.every((a) => ["dictation", "stop", "stop_listening"].includes(a.type)))) {
        data = { ...data, actions: [{ type: "type", text: desktop ? `${text} ` : text }], unmatched: [] };
      }

      // A held risky step runs only after a spoken "yes"; anything else drops it.
      const held = pendingConfirm.current;
      pendingConfirm.current = null;
      if (held && data.actions.length === 1 && data.actions[0].type === "confirm") data = { ...data, actions: held };

      if (desktop && data.actions.some(isRisky)) {
        pendingConfirm.current = data.actions.map((a) => (isRisky(a) ? { ...a, confirmed: true } : a));
        setBusy(null);
        reply(text, CONFIRM_PROMPT, false);
        return;
      }

      data.actions.filter((a) => a.type === "dictation").forEach((a) => setDictation(a.on));

      // "stop" must cut in ahead of the queue; "stop listening" pauses hands-free mode.
      if (data.actions.some((a) => a.type === "stop")) (desktop ? hands.stop : playground.current.cancel)();
      if (data.actions.some((a) => a.type === "stop_listening")) speechRef.current?.stop();

      // The exchange appears at once; its steps tick off as they run.
      const answerId = nextId.current + 1;
      push(
        { id: nextId.current++, role: "user", text, time: now() },
        {
          id: nextId.current++, role: "assistant", time: now(), mode: data.mode, target,
          text: data.actions.length ? "On it." : "I didn't catch that.",
          steps: [
            ...data.actions.map((a) => ({ label: describeAction(a), state: "waiting", message: "" })),
            ...data.unmatched.map((u) => ({ label: `“${u}”`, state: "unmatched", message: "I didn't understand this part." })),
          ],
        },
      );
      const onStep = (i, result) => {
        if (i >= data.actions.length) return;
        update(answerId, (m) => {
          const steps = [...m.steps];
          steps[i] = result
            ? { ...steps[i], state: result.ok ? "ok" : "fail", message: result.ok ? "" : result.message }
            : { ...steps[i], state: "running" };
          return { ...m, steps };
        });
      };

      setBusy("acting");
      const executor = desktop ? hands : playground.current;
      const startEpoch = executor.epoch();
      const job = queue.current.then(() => executor.run(data.actions, startEpoch, onStep));
      queue.current = job.catch(() => {});
      const results = await job;
      results.forEach((r, i) => onStep(i, r));
      setBusy(null);

      const failures = results.filter((r) => !r.ok).map((r) => r.message);
      const allFailed = failures.length > 0 && failures.length === data.actions.length;
      let answer = allFailed
        ? [...failures, data.unmatched.length ? `I didn't understand: ${data.unmatched.join("; ")}.` : ""].join(" ").trim()
        : !data.actions.length
          ? buildReply(data)
          : failures.length
            ? `Done, with a problem: ${failures[0]}`
            : data.unmatched.length
              ? `Done. I skipped what I didn't understand.`
              : "Done.";
      if (data.note) answer = `${answer} (${data.note})`;
      update(answerId, (m) => ({ ...m, text: answer }));
      announce(`${text}: ${answer}`, failures.length || !data.actions.length ? "assertive" : "polite");
      speak(buildSpokenReply(data, results));
    },
    [lang, speak], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const speech = useSpeech({
    lang,
    handsFree,
    paused: speaking,
    onFinal: ({ text, confidence, alternatives }) => runCommand(text, confidence, alternatives),
  });
  speechRef.current = speech;

  // Losing the agent while in Desktop mode falls back to the Workspace, visibly and audibly.
  useEffect(() => {
    if (target === "desktop" && !hands.status.connected) {
      setTarget("playground");
      reply("", "The desktop agent disconnected, so I switched back to the practice workspace.", false);
    }
  }, [hands.status.connected]); // eslint-disable-line react-hooks/exhaustive-deps

  const pair = () => {
    const code = pairDraft.replace(/\D/g, "");
    setPairCode(code);
    try {
      localStorage.setItem("vocara.pairCode", code);
    } catch {
      /* private mode: pairing still works for this tab */
    }
  };

  useEffect(() => {
    const check = () =>
      fetch("/api/health")
        .then((r) => r.json())
        .then((d) => {
          setServerMode(d.mode);
          setKeySet(Boolean(d.key_set));
        })
        .catch(() => setServerMode("offline"));
    const goOnline = () => {
      setOnline(true);
      check();
    };
    const goOffline = () => setOnline(false);
    check();
    const timer = setInterval(check, 15000);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  // Switching target mid-sequence stops whatever the old target was running.
  const switchTarget = (next) => {
    if (next === target) return;
    (target === "desktop" ? hands.stop : playground.current.cancel)();
    setTarget(next);
  };
  const stopAll = () => (target === "desktop" ? hands.stop : playground.current.cancel)();

  const phase =
    busy ?? (speaking ? "speaking" : speech.error && speech.state !== "listening" ? "error" : speech.state);

  const submitTyped = (value) => {
    const text = (value ?? typed).trim();
    if (!text) return;
    setTyped("");
    runCommand(text, undefined);
  };

  const connection = !online ? "offline" : serverMode === "offline" ? "server" : null;
  const banners = (
    <VStack gap={2} paddingInline={4} paddingBlockStart={3}>
      {connection && (
        <Banner status="error" collapsible={false}
          title={connection === "offline" ? "You are offline" : "Can't reach the Vocara server"}
          description={connection === "offline"
            ? "Voice recognition needs Chrome's online speech service. Commands work again when you reconnect."
            : "Check that docker compose up is still running. Vocara retries every 15 seconds."} />
      )}
      {!speech.supported && (
        <Banner status="warning" collapsible={false} title="Voice needs Chrome or Edge"
          description="This browser has no speech recognition. Typing commands works everywhere." />
      )}
      {speech.error && (
        <Banner status={speech.error.code === "network" ? "warning" : "error"} collapsible={false} title={speech.error.message}
          description={speech.error.code === "denied"
            ? "Click the lock icon in the address bar, set Microphone to Allow, then reload. You can keep typing meanwhile."
            : "You can keep typing commands."} />
      )}
    </VStack>
  );

  const modeBadge =
    serverMode === "ai" ? { label: "AI mode", variant: "purple" }
      : serverMode === "rules" ? { label: "Basic mode", variant: "neutral" }
        : { label: serverMode === "offline" ? "Server offline" : "Connecting", variant: "warning" };

  return (
    <Layout
      header={
        <HStack as="header" justify="between" align="center" paddingBlock={2} paddingInline={4} wrap="wrap" gap={3}>
          <HStack gap={3} align="center">
            <Card variant="purple" padding={1.5}>
              <Icon icon={MicrophoneIcon} />
            </Card>
            <Heading level={1} type="display-3">Vocara</Heading>
            <Badge label={modeBadge.label} variant={modeBadge.variant} />
            <Badge label={PHASES[phase].label} variant={PHASES[phase].variant} />
            {dictation && <Badge label="Dictation on" variant="warning" />}
          </HStack>
          <HStack gap={2} align="center" wrap="wrap">
            {hands.status.connected ? (
              <Badge label={`Agent on ${hands.status.os}${hands.status.dry_run ? " (dry run)" : ""}`} variant="success" />
            ) : (
              <>
                <Text type="supporting">{pairCode ? hands.status.reason : "Pair hands/agent.py to control your desktop"}</Text>
                <TextInput label="Pairing code" isLabelHidden width={130} placeholder="Pairing code"
                  value={pairDraft} onChange={setPairDraft} onEnter={pair} />
                <Button label="Pair" clickAction={pair} isDisabled={!pairDraft.trim()} />
              </>
            )}
            <SegmentedControl label="Target" value={target} onChange={switchTarget}>
              <SegmentedControlItem value="playground" label="Workspace" />
              <SegmentedControlItem value="desktop" label="Desktop" isDisabled={!hands.status.connected} />
            </SegmentedControl>
          </HStack>
        </HStack>
      }
      content={
        <VStack as="main" height="100%">
          <Conversation
            messages={messages}
            phase={phase}
            speech={speech}
            micRef={micRef}
            typed={typed}
            setTyped={setTyped}
            onSubmit={submitTyped}
            onStop={stopAll}
            busy={busy}
            suggestions={SUGGESTIONS[target]}
            onRun={(p) => runCommand(p, undefined)}
            handsFree={handsFree}
            setHandsFree={setHandsFree}
            lang={lang}
            setLang={setLang}
            muted={muted}
            setMuted={setMuted}
            banners={banners}
            note={serverMode === "rules" && !keySet
              ? "Basic mode: everything works offline with no AI key. Add LLM_PROVIDER and LLM_API_KEY to .env for looser phrasing."
              : null}
          />
        </VStack>
      }
      end={
        <LayoutPanel width={560} label="Workspace" role="complementary" hasDivider padding={4}>
          <VStack gap={3} height="100%">
            <HStack gap={2} align="center">
              <Icon icon={target === "desktop" ? ComputerDesktopIcon : GlobeAltIcon} />
              <VStack gap={0}>
                <Heading level={2}>{target === "desktop" ? "Your desktop" : "Practice workspace"}</Heading>
                <Text type="supporting">
                  {speech.state === "listening"
                    ? speech.interim || "Listening… say a command"
                    : "Speak or type a command; it runs here."}
                </Text>
              </VStack>
              <StackItem size="fill" />
              <Button
                label={speech.state === "listening" ? "Stop listening" : "Speak a command"}
                variant={speech.state === "listening" ? "primary" : "secondary"}
                icon={<Icon icon={speech.state === "listening" ? "stop" : "microphone"} />}
                isDisabled={!speech.supported}
                disabledMessage="Voice needs Chrome or Edge"
                clickAction={() => (speech.state === "listening" ? speech.stop() : speech.start())}
              />
            </HStack>
            <StackItem hidden={target !== "desktop"}>
              {target === "desktop" && (
                <DesktopPanel status={hands.status} handsFree={handsFree} onHandsFree={() => setHandsFree(true)}
                  onRun={(p) => runCommand(p, undefined)} />
              )}
            </StackItem>
            <StackItem size="fill" hidden={target === "desktop"}>
              <Playground controlRef={playground} />
            </StackItem>
          </VStack>
        </LayoutPanel>
      }
    />
  );
}
