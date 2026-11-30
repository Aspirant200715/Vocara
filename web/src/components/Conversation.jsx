import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ClickableCard } from "@astryxdesign/core/ClickableCard";
import { Icon } from "@astryxdesign/core/Icon";
import { Avatar } from "@astryxdesign/core/Avatar";
import { Switch } from "@astryxdesign/core/Switch";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import {
  ChatComposer, ChatComposerInput, ChatLayout, ChatMessage, ChatMessageBubble, ChatMessageList, ChatMessageMetadata,
} from "@astryxdesign/core/Chat";
import VoiceOrb from "./VoiceOrb.jsx";
import StepList from "./StepList.jsx";

const GREETING_STYLE = {
  backgroundImage:
    "linear-gradient(90deg, var(--color-data-categorical-blue), var(--color-data-categorical-purple), var(--color-data-categorical-pink))",
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  color: "transparent",
};


function Message({ m }) {
  if (m.role === "user") {
    return (
      <ChatMessage sender="user">
        <ChatMessageBubble metadata={<ChatMessageMetadata timestamp={m.time} />}>{m.text}</ChatMessageBubble>
      </ChatMessage>
    );
  }
  return (
    <ChatMessage sender="assistant" avatar={<Avatar name="Vocara" size="sm" />}>
      <ChatMessageBubble
        variant="ghost"
        name="Vocara"
        metadata={
          <ChatMessageMetadata
            timestamp={m.time}
            footer={
              <HStack gap={1}>
                {m.target && <Badge label={m.target === "desktop" ? "Desktop" : "Workspace"} variant={m.target === "desktop" ? "success" : "neutral"} />}
                {m.mode === "ai" && <Badge label="AI" variant="purple" />}
              </HStack>
            }
          />
        }
      >
        <VStack gap={2}>
          <Text>{m.text}</Text>
          {m.steps?.length > 0 && <StepList steps={m.steps} />}
        </VStack>
      </ChatMessageBubble>
    </ChatMessage>
  );
}

function EmptyState({ phase, listening, interim, onMic, suggestions, onRun, micSupported, note }) {
  if (listening || interim) {
    return (
      <VStack hAlign="center" gap={4} paddingBlock={4} paddingInline={6}>
        <VoiceOrb phase={phase} size={132} />
        <Text type="label">Listening…</Text>
        <Heading level={2} type="display-3" justify="center" textWrap="balance">
          {interim || "Go ahead, I'm listening."}
        </Heading>
        <Button label="Stop listening" icon={<Icon icon="stop" />} clickAction={onMic} />
      </VStack>
    );
  }
  return (
    <VStack hAlign="center" gap={3} paddingBlock={2} paddingInline={4}>
      <VoiceOrb phase={phase} size={88} />
      <VStack hAlign="center" gap={1}>
        <Heading level={2} type="display-1" style={GREETING_STYLE}>Hi, I'm Vocara</Heading>
        <Text type="large" justify="center">Tell me what to do on your computer. I open apps, search, type and click for you.</Text>
      </VStack>
      <Button variant="primary" size="lg" label={listening ? "Stop listening" : "Tap to speak"}
        icon={<Icon icon={listening ? "stop" : "microphone"} />} isDisabled={!micSupported}
        disabledMessage="Voice needs Chrome or Edge" clickAction={onMic} />
      <HStack gap={3} wrap="wrap" hAlign="center">
        {suggestions.map((s) => (
          <ClickableCard key={s.phrase} label={`Try: ${s.phrase}`} onClick={() => onRun(s.phrase)} width={300} elevation="low" padding={3}>
            <HStack gap={3} align="start">
              <Card variant={s.color} padding={1.5}>
                <Icon icon={s.icon} />
              </Card>
              <VStack gap={0.5}>
                <Text weight="semibold">{s.title}</Text>
                <Text type="supporting">“{s.phrase}”</Text>
              </VStack>
            </HStack>
          </ClickableCard>
        ))}
      </HStack>
      {note && <Text type="supporting" justify="center">{note}</Text>}
    </VStack>
  );
}

/** The voice-assistant conversation: greeting and suggestions, then a chat of commands and results. */
export default function Conversation({
  messages, phase, speech, micRef, typed, setTyped, onSubmit, onStop, busy, suggestions, onRun,
  handsFree, setHandsFree, lang, setLang, muted, setMuted, banners, note,
}) {
  const listening = speech.state === "listening";
  const toggleMic = () => (listening ? speech.stop() : speech.start());

  return (
    <VStack height="100%">
      {banners}
      <ChatLayout
        density="spacious"
        style={{ flex: 1, minHeight: 0 }}
        composer={
          <ChatComposer
            value={typed}
            onChange={setTyped}
            onSubmit={(v) => onSubmit(v)}
            placeholder="Ask Vocara to do something, or tap the mic…"
            input={<ChatComposerInput label="Type a command" placeholder="Ask Vocara to do something, or tap the mic…" />}
            isStopShown={busy === "acting"}
            onStop={onStop}
            sendActions={
              <Button
                ref={micRef}
                label={listening ? "Stop listening" : "Tap to speak"}
                isIconOnly
                variant={listening ? "primary" : "secondary"}
                icon={<Icon icon={listening ? "stop" : "microphone"} />}
                isDisabled={!speech.supported}
                disabledMessage="Voice needs Chrome or Edge"
                clickAction={toggleMic}
              />
            }
            footerActions={
              <HStack gap={3} align="center" wrap="wrap">
                <SegmentedControl label="Language" size="sm" value={lang} onChange={setLang}>
                  <SegmentedControlItem value="en-IN" label="EN" />
                  <SegmentedControlItem value="hi-IN" label="हिं" />
                </SegmentedControl>
                <Switch size="sm" label="Hands-free" value={handsFree} onChange={setHandsFree} />
                <Switch size="sm" label="Voice replies" value={!muted} onChange={(on) => setMuted(!on)} />
              </HStack>
            }
          />
        }
      >
        {messages.length === 0 && (
          <VStack paddingBlockStart={2}>
            <EmptyState phase={phase} listening={listening} interim={speech.interim} onMic={toggleMic} suggestions={suggestions}
              onRun={onRun} micSupported={speech.supported} note={note} />
          </VStack>
        )}
        {messages.length > 0 && (
          <ChatMessageList>
            {messages.map((m) => (
              <Message key={m.id} m={m} />
            ))}
            {(listening || speech.interim) && (
              <ChatMessage sender="user">
                <ChatMessageBubble variant="ghost">
                  <HStack gap={2} align="center">
                    <VoiceOrb phase={phase} size={20} />
                    <Text color={speech.interim ? "primary" : "secondary"}>{speech.interim || "Listening…"}</Text>
                  </HStack>
                </ChatMessageBubble>
              </ChatMessage>
            )}
          </ChatMessageList>
        )}
      </ChatLayout>
      <HStack hAlign="center" paddingBlock={1.5} paddingInline={4}>
        <Text type="supporting" justify="center">
          Chrome's speech service processes your audio. Vocara stores no audio and keeps transcripts on this device.
        </Text>
      </HStack>
    </VStack>
  );
}
