import { useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { Spinner } from "@astryxdesign/core/Spinner";
import { useVoiceTarget } from "./registry.jsx";

export default function ChatApp() {
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [replying, setReplying] = useState(false);
  const [error, setError] = useState(null);

  const send = () => {
    const text = draft.trim();
    if (!text) {
      setError("Type a message first.");
      return;
    }
    setError(null);
    setDraft("");
    setReplying(true);
    setMessages((m) => [...m, { from: "You", text }]);
    setTimeout(() => {
      setMessages((m) => [...m, { from: "Assistant", text: "Demo reply: message received." }]);
      setReplying(false);
    }, 600);
  };

  const inputRef = useVoiceTarget("message", { kind: "input", aliases: ["message box", "chat box"], submit: send, setValue: setDraft });
  const sendRef = useVoiceTarget("send", { aliases: ["send it", "submit", "send message"] });
  const newRef = useVoiceTarget("new chat", { aliases: ["new conversation", "clear chat"] });

  return (
    <VStack gap={4}>
      <HStack justify="between" align="center">
        <Heading level={2}>Chat</Heading>
        <Button ref={newRef} label="New chat" variant="secondary" clickAction={() => setMessages([])} />
      </HStack>
      {messages.length === 0 ? (
        <Text color="secondary">No messages yet. Say "type hello, send it".</Text>
      ) : (
        <List hasDividers density="compact">
          {messages.map((m, i) => (
            <Item key={i} label={m.text} description={m.from} />
          ))}
        </List>
      )}
      {replying && <Spinner size="sm" label="Assistant is replying..." />}
      <HStack gap={2} align="end">
        <StackItem size="fill">
          <TextInput ref={inputRef} label="Message" width="100%" value={draft} onEnter={send}
            onChange={(v) => {
              setDraft(v);
              setError(null);
            }}
            status={error ? { type: "error", message: error } : undefined} />
        </StackItem>
        <Button ref={sendRef} label="Send" variant="primary" clickAction={send} />
      </HStack>
    </VStack>
  );
}
