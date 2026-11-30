import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { Icon } from "@astryxdesign/core/Icon";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ClockIcon, QuestionMarkCircleIcon } from "@heroicons/react/24/outline";

const STATE_ICON = {
  waiting: () => <Icon icon={ClockIcon} label="Waiting" />,
  running: () => <Spinner size="sm" aria-label="Running" />,
  ok: () => <Icon icon="check" color="success" label="Done" />,
  fail: () => <Icon icon="error" color="error" label="Failed" />,
  unmatched: () => <Icon icon={QuestionMarkCircleIcon} color="warning" label="Not understood" />,
};

/** The steps of the current (or last) command, ticking off as they run. */
export default function NowRunning({ run }) {
  if (!run) return null;
  return (
    <Card>
      <VStack gap={2}>
        <HStack justify="between" align="center">
          <Heading level={2}>{run.done ? "Last command" : "Now running"}</Heading>
          <HStack gap={1}>
            {run.mode === "ai" && <Badge label="AI" variant="purple" />}
            <Badge label={run.target === "desktop" ? "Desktop" : "Playground"} variant={run.target === "desktop" ? "success" : "neutral"} />
          </HStack>
        </HStack>
        <Text type="supporting">“{run.text}”</Text>
        <List density="compact">
          {run.steps.map((s, i) => (
            <Item
              key={i}
              as="li"
              startContent={STATE_ICON[s.state]()}
              label={s.label}
              description={s.message || undefined}
              descriptionLines={3}
            />
          ))}
        </List>
      </VStack>
    </Card>
  );
}
