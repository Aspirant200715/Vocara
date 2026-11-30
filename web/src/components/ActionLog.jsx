import { useLayoutEffect, useRef } from "react";
import gsap from "gsap";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { Text } from "@astryxdesign/core/Text";
import { VStack } from "@astryxdesign/core/VStack";
import { Icon } from "@astryxdesign/core/Icon";
import { prefersReducedMotion } from "../motion.js";

export default function ActionLog({ entries }) {
  const newestRef = useRef(null);

  // Slide the newest entry in. Skipped for reduced motion.
  useLayoutEffect(() => {
    if (!newestRef.current || prefersReducedMotion()) return;
    gsap.from(newestRef.current, { opacity: 0, y: -8, duration: 0.3, ease: "power2.out" });
  }, [entries.length]);

  return (
    <Card>
      <VStack gap={3}>
        <Heading level={2}>Action log</Heading>
        {entries.length === 0 ? (
          <Text color="secondary">No commands yet. Speak or type one above.</Text>
        ) : (
          <List density="compact" hasDividers header={<Text type="label">Most recent first</Text>}>
            {entries.map((entry, i) => (
              <Item
                key={entry.id}
                ref={i === 0 ? newestRef : undefined}
                startContent={
                  <Icon
                    icon={entry.ok ? "check" : "error"}
                    color={entry.ok ? "success" : "error"}
                    label={entry.ok ? "Succeeded" : "Failed"}
                  />
                }
                label={entry.text}
                description={`${entry.time} · ${entry.reply}`}
                descriptionLines={3}
              />
            ))}
          </List>
        )}
      </VStack>
    </Card>
  );
}
