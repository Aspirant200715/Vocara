import { useState } from "react";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { TextInput } from "@astryxdesign/core/TextInput";
import { useVoiceTarget } from "./registry.jsx";

/** Stands in for a coding agent such as Claude Code, Codex or OpenCode. */
export default function AgentApp() {
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState([]);

  const run = () => {
    const text = prompt.trim();
    if (!text) return;
    setPrompt("");
    setOutput((o) => [...o, `> ${text}`, "Planning steps...", "Demo agent: task received. No code was changed."]);
  };

  const inputRef = useVoiceTarget("prompt", { kind: "input", aliases: ["prompt box"], submit: run, setValue: setPrompt });
  const runRef = useVoiceTarget("run", { aliases: ["send", "send it", "submit", "run it"] });
  const clearRef = useVoiceTarget("clear output", { aliases: ["new chat", "clear"] });

  return (
    <VStack gap={4}>
      <HStack justify="between" align="center">
        <Heading level={2}>Coding agent</Heading>
        <Button ref={clearRef} label="Clear output" variant="secondary" clickAction={() => setOutput([])} />
      </HStack>
      <HStack gap={2} align="end">
        <StackItem size="fill">
          <TextInput ref={inputRef} label="Prompt" width="100%" value={prompt} onChange={setPrompt} onEnter={run} />
        </StackItem>
        <Button ref={runRef} label="Run" variant="primary" clickAction={run} />
      </HStack>
      <Card variant="muted">
        <VStack gap={1}>
          {output.length === 0 ? (
            <Text color="secondary">Output appears here.</Text>
          ) : (
            output.map((line, i) => (
              <Text key={i} type="code" display="block">{line}</Text>
            ))
          )}
        </VStack>
      </Card>
    </VStack>
  );
}
