import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Layout } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { useSpeech } from "./hooks/useSpeech.js";
import { useSpeak } from "./hooks/useSpeak.js";
import { prefersReducedMotion } from "./motion.js";
import { buildReply, buildSpokenReply } from "./describe.js";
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

export default function App() {
  const [serverMode, setServerMode] = useState("checking");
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

  const { speak, speaking, muted, setMuted } = useSpeak({ lang });

  const addEntry = (text, ok, reply) =>
    setEntries((list) => [{ id: nextId.current++, text, ok, reply, time: new Date().toLocaleTimeString() }, ...list]);

  const runCommand = useCallback(
    async (text, confidence) => {
      setBusy("interpreting");
      let data;
      try {
        const res = await fetch("/interpret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: text, confidence, lang }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await res.json();
      } catch (err) {
        console.log("[interpret] failed", err);
        setBusy(null);
        addEntry(text, false, "I could not reach the server.");
        speak("I could not reach the server.");
        return;
      }

      // "stop" must cut in ahead of the queue; "stop listening" pauses hands-free mode.
      if (data.actions.some((a) => a.type === "stop")) playground.current.cancel();
      if (data.actions.some((a) => a.type === "stop_listening")) speechRef.current?.stop();

      setBusy("acting");
      const startEpoch = playground.current.epoch();
      const job = queue.current.then(() => playground.current.run(data.actions, startEpoch));
      queue.current = job.catch(() => {});
      const results = await job;
      setBusy(null);

      const failures = results.filter((r) => !r.ok).map((r) => r.message);
      const allFailed = failures.length > 0 && failures.length === data.actions.length;
      const reply = allFailed
        ? [...failures, data.unmatched.length ? `I didn't understand: ${data.unmatched.join("; ")}.` : ""].join(" ").trim()
        : [buildReply(data), ...failures].join(" ");
      addEntry(text, data.actions.length > 0 && failures.length === 0, reply);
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

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setServerMode(d.mode))
      .catch(() => setServerMode("offline"));
  }, []);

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
        <HStack justify="between" align="center" paddingBlock={3} paddingInline={4} wrap="wrap" gap={3}>
          <HStack gap={2} align="center">
            <Heading level={1} type="display-3">Vocara</Heading>
            <Badge label={modeBadge.label} variant={modeBadge.variant} />
            <Badge label={PHASES[phase].label} variant={PHASES[phase].variant} />
          </HStack>
          <HStack gap={2} align="center">
            <Text color="secondary" type="supporting">Desktop mode unlocks when hands/agent.py connects.</Text>
            <SegmentedControl label="Target" value="playground" onChange={() => {}}>
              <SegmentedControlItem value="playground" label="Playground" />
              <SegmentedControlItem value="desktop" label="Desktop" isDisabled />
            </SegmentedControl>
          </HStack>
        </HStack>
      }
      content={
        <VStack padding={4} height="100%">
          <Playground controlRef={playground} />
        </VStack>
      }
      end={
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
        />
      }
    />
  );
}
