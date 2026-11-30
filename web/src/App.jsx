import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { Layout } from "@astryxdesign/core/Layout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { StackItem } from "@astryxdesign/core/Stack";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { useSpeech } from "./hooks/useSpeech.js";
import { useSpeak } from "./hooks/useSpeak.js";
import { prefersReducedMotion } from "./motion.js";
import { buildReply, buildSpokenReply } from "./describe.js";
import ActionLog from "./components/ActionLog.jsx";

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
  const { speak, speaking, muted, setMuted } = useSpeak({ lang });

  const runCommand = useCallback(
    async (text, confidence) => {
      setBusy("interpreting");
      let ok = true;
      let reply;
      let spoken;
      try {
        const res = await fetch("/interpret", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript: text, confidence, lang }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setBusy("acting");
        ok = data.actions.length > 0;
        reply = buildReply(data);
        spoken = buildSpokenReply(data);
        // "stop listening" is handled here: it pauses hands-free mode.
        if (data.actions.some((a) => a.type === "stop_listening")) speechRef.current?.stop();
      } catch (err) {
        console.log("[interpret] failed", err);
        ok = false;
        reply = "I could not reach the server.";
        spoken = reply;
      }
      setEntries((list) => [
        { id: nextId.current++, text, ok, reply, time: new Date().toLocaleTimeString() },
        ...list,
      ]);
      setBusy(null);
      speak(spoken);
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
        ? gsap.to(el, { scale: 1.04, duration: 0.8, repeat: -1, yoyo: true, ease: "sine.inOut" })
        : gsap.to(el, { scale: 1, duration: 0.2 });
    return () => tween.kill();
  }, [phase]);

  const toggleMic = () => (speech.state === "listening" ? speech.stop() : speech.start());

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
        <HStack justify="between" align="center" paddingBlock={3} paddingInline={4}>
          <HStack gap={2} align="center">
            <Heading level={1} type="display-3">Vocara</Heading>
            <Badge label={modeBadge.label} variant={modeBadge.variant} />
          </HStack>
          <Badge label={PHASES[phase].label} variant={PHASES[phase].variant} />
        </HStack>
      }
      contentWidth={720}
      padding={4}
    >
      <VStack gap={4} paddingBlock={4}>
        <VStack gap={1}>
          <Heading level={2} type="display-2">Talk to your computer.</Heading>
          <Text color="secondary">Everyday access for all. Tap the mic and speak, or type a command.</Text>
        </VStack>

        {!speech.supported && (
          <Banner
            status="warning"
            title="Voice needs Chrome or Edge"
            description="This browser has no speech recognition. The typed box below works everywhere."
            collapsible={false}
          />
        )}
        {speech.error && (
          <Banner
            status={speech.error.code === "network" ? "warning" : "error"}
            title={speech.error.message}
            description={
              speech.error.code === "denied"
                ? "Click the lock icon in the address bar, set Microphone to Allow, then reload. You can keep typing meanwhile."
                : "You can keep using the typed box."
            }
            collapsible={false}
          />
        )}

        <Card>
          <VStack gap={4} hAlign="center">
            <Button
              ref={micRef}
              variant="primary"
              size="lg"
              icon={<Icon icon={speech.state === "listening" ? "stop" : "microphone"} />}
              width={280}
              label={speech.state === "listening" ? "Stop listening" : "Tap to speak"}
              isDisabled={!speech.supported}
              disabledMessage="Voice needs Chrome or Edge"
              clickAction={toggleMic}
            />
            <VStack gap={1} hAlign="center" aria-live="polite">
              <Text type="label" color="secondary">Transcript</Text>
              <Text type="large">{speech.interim || entries[0]?.text || "Nothing heard yet."}</Text>
            </VStack>
          </VStack>
        </Card>

        <HStack gap={4} align="center" wrap="wrap">
          <SegmentedControl
            label="Mic mode"
            value={handsFree ? "hands-free" : "tap"}
            onChange={(v) => setHandsFree(v === "hands-free")}
          >
            <SegmentedControlItem value="tap" label="Tap to talk" />
            <SegmentedControlItem value="hands-free" label="Hands-free" />
          </SegmentedControl>
          <SegmentedControl label="Language" value={lang} onChange={setLang}>
            <SegmentedControlItem value="en-IN" label="EN-IN" />
            <SegmentedControlItem value="hi-IN" label="HI-IN" />
          </SegmentedControl>
          <Switch label="Spoken replies" value={!muted} onChange={(on) => setMuted(!on)} />
        </HStack>

        <HStack gap={2} align="end">
          <StackItem size="fill">
          <TextInput
            ref={typedRef}
            width="100%"
            label="Typed command"
            value={typed}
            onChange={setTyped}
            onEnter={submitTyped}
            placeholder="open Wikipedia and search Elon Musk"
          />
          </StackItem>
          <Button variant="secondary" label="Run" clickAction={submitTyped} isDisabled={!typed.trim()} />
        </HStack>

        <ActionLog entries={entries} />
      </VStack>
    </Layout>
  );
}
