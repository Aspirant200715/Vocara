import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Icon } from "@astryxdesign/core/Icon";
import { Switch } from "@astryxdesign/core/Switch";
import { TextInput } from "@astryxdesign/core/TextInput";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import ActionLog from "./ActionLog.jsx";

export const EXAMPLES = [
  "open chat, new chat, type hello, send it",
  "open page and search Elon Musk",
  "go to SpaceX",
  "scroll down",
  "go back",
  "show numbers",
  "click 3",
  "open agent, type build a todo app, send it",
];

export default function VoicePanel({
  speech, micRef, lastText, handsFree, setHandsFree, lang, setLang, muted, setMuted,
  typed, setTyped, typedRef, onSubmitTyped, onRun, entries, showKeyBanner, connection, busy,
}) {
  const listening = speech.state === "listening";
  return (
    <VStack as="aside" aria-label="Voice controls" gap={4} width={380} height="100%" isScrollable paddingBlock={4} paddingInline={4}>
      {connection && (
        <Banner
          status="error"
          title={connection === "offline" ? "You are offline" : "Can't reach the Vocara server"}
          description={connection === "offline"
            ? "Voice recognition needs Chrome's online speech service. Commands work again when you reconnect."
            : "Check that docker compose up is still running. Vocara retries every 15 seconds."}
          collapsible={false}
        />
      )}
      {showKeyBanner && (
        <Banner status="info" title="Basic mode: no AI key set"
          description="Every command in the examples works offline. Add LLM_PROVIDER and LLM_API_KEY to .env for looser phrasing."
          isDismissable dismissLabel="Dismiss" collapsible={false} />
      )}
      {!speech.supported && (
        <Banner status="warning" title="Voice needs Chrome or Edge"
          description="This browser has no speech recognition. The typed box works everywhere." collapsible={false} />
      )}
      {speech.error && (
        <Banner
          status={speech.error.code === "network" ? "warning" : "error"}
          title={speech.error.message}
          description={speech.error.code === "denied"
            ? "Click the lock icon in the address bar, set Microphone to Allow, then reload. You can keep typing meanwhile."
            : "You can keep using the typed box."}
          collapsible={false}
        />
      )}

      <Card>
        <VStack gap={3} hAlign="center">
          <Button
            ref={micRef}
            variant="primary"
            size="lg"
            width="100%"
            icon={<Icon icon={listening ? "stop" : "microphone"} />}
            label={listening ? "Stop listening" : "Tap to speak"}
            isDisabled={!speech.supported}
            disabledMessage="Voice needs Chrome or Edge"
            clickAction={() => (listening ? speech.stop() : speech.start())}
          />
          <VStack gap={1} hAlign="center">
            <Text type="label">Transcript</Text>
            <Text type="large" justify="center">{speech.interim || lastText || "Nothing heard yet."}</Text>
          </VStack>
          <Text type="supporting" justify="center">
            Chrome's speech service processes your audio. Vocara stores no audio and keeps transcripts on this device.
          </Text>
        </VStack>
      </Card>

      <VStack gap={2}>
        <SegmentedControl label="Mic mode" layout="fill" value={handsFree ? "hands-free" : "tap"}
          onChange={(v) => setHandsFree(v === "hands-free")}>
          <SegmentedControlItem value="tap" label="Tap to talk" />
          <SegmentedControlItem value="hands-free" label="Hands-free" />
        </SegmentedControl>
        <HStack gap={3} align="center" justify="between">
          <SegmentedControl label="Language" value={lang} onChange={setLang}>
            <SegmentedControlItem value="en-IN" label="EN-IN" />
            <SegmentedControlItem value="hi-IN" label="HI-IN" />
          </SegmentedControl>
          <Switch label="Spoken replies" value={!muted} onChange={(on) => setMuted(!on)} />
        </HStack>
      </VStack>

      <HStack gap={2} align="end">
        <StackItem size="fill">
          <TextInput ref={typedRef} label="Typed command" width="100%" value={typed} onChange={setTyped}
            onEnter={onSubmitTyped} placeholder="open page and search Elon Musk" />
        </StackItem>
        <Button label="Run" clickAction={onSubmitTyped} isDisabled={!typed.trim()} />
      </HStack>

      <Card>
        <VStack gap={2}>
          <Heading level={2}>Try saying</Heading>
          <HStack gap={2} wrap="wrap">
            {EXAMPLES.map((p) => (
              <Button key={p} variant="secondary" label={p} clickAction={() => onRun(p)} />
            ))}
          </HStack>
        </VStack>
      </Card>

      <ActionLog entries={entries} busy={busy} />
    </VStack>
  );
}
