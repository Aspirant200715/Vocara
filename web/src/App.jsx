import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Layout, LayoutPanel } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useHands, isRisky } from "./hooks/useHands.js";
import { useAnnounce } from "@astryxdesign/core/hooks";
import { useSpeech } from "./hooks/useSpeech.js";
import { useSpeak } from "./hooks/useSpeak.js";
import { prefersReducedMotion } from "./motion.js";
import { buildReply, buildSpokenReply, describeAction } from "./describe.js";
import DesktopPanel from "./components/DesktopPanel.jsx";
import { StackItem } from "@astryxdesign/core/Stack";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { MicrophoneIcon } from "@heroicons/react/24/outline";
import VoicePanel from "./components/VoicePanel.jsx";
import Playground from "./playground/Playground.jsx";

const PHASES = {
  idle: { label: "Idle", variant: "neutral" },
  listening: { label: "Listening", variant: "info" },
  interpreting: { label: "Interpreting", variant: "purple" },
  acting: { label: "Acting", variant: "orange" },
  speaking: { label: "Speaking", variant: "success" },
  error: { label: "Mic problem", variant: "error" },
};

const MAX_CHARS = 2000;
const chunk = (text, size) => text.match(new RegExp(`[\\s\\S]{1,${size}}`, "g")) || [];
const SUGGESTIONS = {
  chat: ["type hello, send it", "new chat", "open page and search Elon Musk", "show numbers"],
  page: ["search for Elon Musk", "go to SpaceX", "scroll down", "go back", "show numbers"],
  agent: ["type build a todo app, send it", "clear output", "open chat", "show numbers"],
};
const CONFIRM_PROMPT = "That can close a window. Say yes to continue, or anything else to cancel.";
const readCode = () => {
  try {
    return localStorage.getItem("vocara.pairCode") || "";
  } catch {
    return "";
  }
};

export default function App() {
  const [serverMode, setServerMode] = useState("checking");
  const [keySet, setKeySet] = useState(true);
  const [online, setOnline] = useState(() => navigator.onLine);
  const { announce } = useAnnounce();
  const [lang, setLang] = useState("en-IN");
  const [handsFree, setHandsFree] = useState(false);
  const [busy, setBusy] = useState(null); // "interpreting" | "acting" | null
  const [typed, setTyped] = useState("");
  const [entries, setEntries] = useState([]);
  const nextId = useRef(1);
  const typedRef = useRef(null);
  const micRef = useRef(null);
  const speechRef = useRef(null);
  const playground = useRef(null);
  const queue = useRef(Promise.resolve());
  const [target, setTarget] = useState("playground"); // "playground" | "desktop"
  const [dictation, setDictation] = useState(false);
  const [pairCode, setPairCode] = useState(readCode);
  const [pairDraft, setPairDraft] = useState(readCode);
  const hands = useHands(pairCode);
  const live = useRef({});
  live.current = { target, dictation, hands };
  const pendingConfirm = useRef(null);
  const [activeApp, setActiveApp] = useState("chat");
  const [current, setCurrent] = useState(null); // the command shown under "Now running"

  const { speak, speaking, muted, setMuted } = useSpeak({ lang });

  const addEntry = (text, ok, reply) => {
    announce(`${text}: ${reply}`, ok ? "polite" : "assertive");
    setEntries((list) => [{ id: nextId.current++, text, ok, reply, time: new Date().toLocaleTimeString() }, ...list].slice(0, 100));
  };

  const runCommand = useCallback(
    async (text, confidence) => {
      setBusy("interpreting");
      let data;
      if (text.length > MAX_CHARS) {
        if (!live.current.dictation) {
          setBusy(null);
          const msg = `That was too long. I can take up to ${MAX_CHARS} characters at a time.`;
          addEntry(text.slice(0, 80) + "...", false, msg);
          speak(msg);
          return;
        }
        // Very long dictation is typed in pieces instead of being interpreted.
        text = text.trim();
      }
      try {
        if (text.length > MAX_CHARS) throw Object.assign(new Error("long dictation"), { dictation: true });
        const res = await fetch("/interpret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: text, confidence, lang }),
        });
        if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
        data = await res.json();
      } catch (err) {
        if (err.dictation) {
          data = { transcript: text, mode: "rules", actions: chunk(text, 1500).map((t) => ({ type: "type", text: t })), unmatched: [], chunked: true };
        } else {
          console.log("[interpret] failed", err);
          setBusy(null);
          const msg = err.status ? "The Vocara server had a problem with that. Please try again." : "I could not reach the Vocara server.";
          addEntry(text, false, msg);
          speak(msg);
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
        addEntry(text, false, CONFIRM_PROMPT);
        speak(CONFIRM_PROMPT);
        return;
      }

      data.actions.filter((a) => a.type === "dictation").forEach((a) => setDictation(a.on));

      // "stop" must cut in ahead of the queue; "stop listening" pauses hands-free mode.
      if (data.actions.some((a) => a.type === "stop")) (desktop ? hands.stop : playground.current.cancel)();
      if (data.actions.some((a) => a.type === "stop_listening")) speechRef.current?.stop();

      setBusy("acting");
      const runId = Symbol("run");
      setCurrent({
        id: runId, text, mode: data.mode, target, done: false,
        steps: [
          ...data.actions.map((a) => ({ label: describeAction(a), state: "waiting", message: "" })),
          ...data.unmatched.map((u) => ({ label: `“${u}”`, state: "unmatched", message: "Not understood" })),
        ],
      });
      const onStep = (i, result) =>
        setCurrent((c) => {
          if (!c || c.id !== runId || i >= data.actions.length) return c;
          const steps = [...c.steps];
          steps[i] = result
            ? { ...steps[i], state: result.ok ? "ok" : "fail", message: result.ok ? "" : result.message }
            : { ...steps[i], state: "running" };
          return { ...c, steps };
        });
      const executor = desktop ? hands : playground.current;
      const startEpoch = executor.epoch();
      const job = queue.current.then(() => executor.run(data.actions, startEpoch, onStep));
      queue.current = job.catch(() => {});
      const results = await job;
      results.forEach((r, i) => onStep(i, r));
      setCurrent((c) => (c && c.id === runId ? { ...c, done: true } : c));
      setBusy(null);

      const failures = results.filter((r) => !r.ok).map((r) => r.message);
      const allFailed = failures.length > 0 && failures.length === data.actions.length;
      const reply = allFailed
        ? [...failures, data.unmatched.length ? `I didn't understand: ${data.unmatched.join("; ")}.` : ""].join(" ").trim()
        : [buildReply(data), ...failures].join(" ");
      const fullReply = data.note ? `${reply} (${data.note})` : reply;
      addEntry(text, data.actions.length > 0 && failures.length === 0, fullReply);
      speak(failures.length ? failures[0] : buildSpokenReply(data));
    },
    [lang, speak],
  );

  const speech = useSpeech({
    lang,
    handsFree,
    paused: speaking,
    onFinal: ({ text, confidence }) => runCommand(text, confidence),
  });
  speechRef.current = speech;

  // Losing the agent while in Desktop mode falls back to the Playground, visibly and audibly.
  useEffect(() => {
    if (target === "desktop" && !hands.status.connected) {
      setTarget("playground");
      const msg = "The desktop agent disconnected. Back to the Playground.";
      addEntry("Desktop agent", false, msg);
      speak(msg);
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

  // A denied or missing mic leaves the typed box as the way forward.
  useEffect(() => {
    if (speech.error?.code === "denied" || speech.error?.code === "no-mic") typedRef.current?.focus?.();
  }, [speech.error]);

  const phase =
    busy ?? (speaking ? "speaking" : speech.error && speech.state !== "listening" ? "error" : speech.state);

  // Gentle pulse on the mic while listening.
  useEffect(() => {
    const el = micRef.current;
    if (!el || prefersReducedMotion()) return;
    const tween =
      phase === "listening"
        ? gsap.to(el, { scale: 1.03, duration: 0.8, repeat: -1, yoyo: true, ease: "sine.inOut" })
        : gsap.to(el, { scale: 1, duration: 0.2 });
    return () => tween.kill();
  }, [phase]);

  const submitTyped = () => {
    const text = typed.trim();
    if (!text) return;
    setTyped("");
    runCommand(text, undefined);
  };

  const modeBadge =
    serverMode === "ai"
      ? { label: "AI mode", variant: "purple" }
      : serverMode === "rules"
        ? { label: "Basic mode", variant: "neutral" }
        : { label: serverMode === "offline" ? "Server offline" : "Connecting", variant: "warning" };

  return (
    <Layout
      header={
        <HStack as="header" justify="between" align="center" paddingBlock={3} paddingInline={4} wrap="wrap" gap={3}>
          <HStack gap={3} align="center">
            <Card variant="blue" padding={1.5}>
              <Icon icon={MicrophoneIcon} />
            </Card>
            <VStack gap={0}>
              <Heading level={1} type="display-3">Vocara</Heading>
              <Text type="supporting">Talk to your computer</Text>
            </VStack>
            <Badge label={modeBadge.label} variant={modeBadge.variant} />
            <Badge label={PHASES[phase].label} variant={PHASES[phase].variant} />
            {dictation && <Badge label="Dictation on" variant="warning" />}
          </HStack>
          <HStack gap={2} align="center" wrap="wrap">
            {hands.status.connected ? (
              <Badge label={`Agent on ${hands.status.os}${hands.status.dry_run ? " (dry run)" : ""}`} variant="success" />
            ) : (
              <>
                <Text type="supporting">
                  {pairCode ? hands.status.reason : "Run python hands/agent.py and enter its code."}
                </Text>
                <TextInput label="Pairing code" isLabelHidden width={140} placeholder="Pairing code"
                  value={pairDraft} onChange={setPairDraft} onEnter={pair} />
                <Button label="Pair" clickAction={pair} isDisabled={!pairDraft.trim()} />
              </>
            )}
            <SegmentedControl label="Target" value={target} onChange={switchTarget}>
              <SegmentedControlItem value="playground" label="Playground" />
              <SegmentedControlItem value="desktop" label="Desktop" isDisabled={!hands.status.connected} />
            </SegmentedControl>
          </HStack>
        </HStack>
      }
      content={
        <VStack as="main" padding={4} height="100%">
          <StackItem hidden={target !== "desktop"}>
            {target === "desktop" && (
              <DesktopPanel status={hands.status} handsFree={handsFree} onHandsFree={() => setHandsFree(true)}
                onRun={(p) => runCommand(p, undefined)} />
            )}
          </StackItem>
          <StackItem size="fill" hidden={target === "desktop"}>
            <Playground controlRef={playground} onRun={(p) => runCommand(p, undefined)} onActiveChange={setActiveApp} />
          </StackItem>
        </VStack>
      }
      end={
        <LayoutPanel width={380} label="Voice controls" role="complementary" hasDivider padding={4}>
        <VoicePanel
          speech={speech}
          micRef={micRef}
          lastText={entries[0]?.text}
          handsFree={handsFree}
          setHandsFree={setHandsFree}
          lang={lang}
          setLang={setLang}
          muted={muted}
          setMuted={setMuted}
          typed={typed}
          setTyped={setTyped}
          typedRef={typedRef}
          onSubmitTyped={submitTyped}
          onRun={(p) => runCommand(p, undefined)}
          entries={entries}
          showKeyBanner={serverMode === "rules" && !keySet}
          phase={phase}
          current={current}
          suggestions={target === "desktop" ? [] : SUGGESTIONS[activeApp] || SUGGESTIONS.chat}
          connection={!online ? "offline" : serverMode === "offline" ? "server" : null}
          busy={busy}
        />
        </LayoutPanel>
      }
    />
  );
}
