import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { StackItem } from "@astryxdesign/core/Stack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Button } from "@astryxdesign/core/Button";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Icon } from "@astryxdesign/core/Icon";
import { LockClosedIcon } from "@heroicons/react/24/outline";
import { useState } from "react";
import { useVoiceTarget } from "./registry.jsx";

export const SECTIONS = ["Early life", "Education", "Business career", "SpaceX", "Personal life", "Public image", "Legacy"];

// Original placeholder text. Nothing here is copied from Wikipedia.
const paragraph = (title, section) =>
  `This is placeholder text for the ${section} section about ${title}, written for the Vocara demo. ` +
  `Say "go to" followed by any heading to jump between sections, or "scroll down" and "go back" to move around.`;

function Section({ title, name }) {
  const ref = useVoiceTarget(name, { kind: "section" });
  return (
    <VStack gap={2}>
      <Heading ref={ref} level={3} id={`section-${name.replace(/\s+/g, "_")}`}>{name}</Heading>
      {[0, 1, 2].map((i) => (
        <Text key={i} display="block" as="p">{paragraph(title, name)}</Text>
      ))}
    </VStack>
  );
}

/** A wiki-style page. `article` is the searched title, or null for the start page. */
export default function PageApp({ article, query, setQuery, onSearch }) {
  const [error, setError] = useState(null);
  const submit = () => {
    if (!query.trim()) {
      setError("Type a topic to search for.");
      return;
    }
    setError(null);
    onSearch(query.trim());
  };
  const inputRef = useVoiceTarget("search box", { kind: "input", aliases: ["search field"], submit, setValue: setQuery });
  const searchRef = useVoiceTarget("search", { aliases: ["go", "find"] });

  const address = `vocara.wiki/${article ? `wiki/${article.replace(/\s+/g, "_")}` : ""}`;
  return (
    <VStack gap={4}>
      <TextInput label="Address" isLabelHidden isReadOnly size="sm" value={address} startIcon={<Icon icon={LockClosedIcon} size="sm" />} />
      <HStack gap={2} align="end">
        <StackItem size="fill">
          <TextInput ref={inputRef} type="search" label="Search the encyclopedia" width="100%" value={query} onEnter={submit}
            onChange={(v) => {
              setQuery(v);
              setError(null);
            }}
            status={error ? { type: "error", message: error } : undefined} />
        </StackItem>
        <Button ref={searchRef} label="Search" variant="primary" clickAction={submit} />
      </HStack>
      {article ? (
        <VStack gap={5}>
          <VStack gap={1}>
            <Heading level={2} type="display-2">{article}</Heading>
            <Text color="secondary">From the Vocara demo encyclopedia</Text>
          </VStack>
          {SECTIONS.map((name) => (
            <Section key={name} title={article} name={name} />
          ))}
        </VStack>
      ) : (
        <Text color="secondary">Search for a topic, for example "search for Elon Musk".</Text>
      )}
    </VStack>
  );
}
