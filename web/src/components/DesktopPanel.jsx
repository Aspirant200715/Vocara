import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { List } from "@astryxdesign/core/List";
import { Item } from "@astryxdesign/core/Item";
import { Icon } from "@astryxdesign/core/Icon";
import { ComputerDesktopIcon } from "@heroicons/react/24/outline";

export const DESKTOP_EXAMPLES = [
  "open Claude, new chat, type hello, send it",
  "open Wikipedia, search Elon Musk and go to SpaceX",
  "search lofi music on YouTube",
  "go to Google and search for cats",
];

/** Shown in the centre while commands drive the real desktop through hands/agent.py. */
export default function DesktopPanel({ status, handsFree, onHandsFree, onRun }) {
  return (
    <Card elevation="med">
      <VStack gap={4}>
        <HStack gap={3} align="center">
          <Card variant="green" padding={2}>
            <Icon icon={ComputerDesktopIcon} size="lg" />
          </Card>
          <VStack gap={0.5}>
            <Heading level={2}>Controlling your desktop</Heading>
            <Text type="supporting">
              {`Agent connected on ${status.os}`}
              {status.dry_run ? " · dry run: actions are only logged" : ""}
            </Text>
          </VStack>
        </HStack>
        <Text>Commands now run on your real computer. Searches and websites open in a new browser tab, so this tab stays put.</Text>
        {!handsFree && (
          <Banner
            status="info"
            title="Tip: switch to Hands-free"
            description="Tapping the mic brings this tab to the front. In Hands-free mode Vocara keeps listening while your other apps stay in front."
            endContent={<Button label="Use Hands-free" clickAction={onHandsFree} />}
            collapsible={false}
          />
        )}
        <VStack gap={2}>
          <Heading level={3}>Try saying</Heading>
          <HStack gap={2} wrap="wrap">
            {DESKTOP_EXAMPLES.map((p) => (
              <Button key={p} variant="secondary" label={p} clickAction={() => onRun(p)} />
            ))}
          </HStack>
        </VStack>
        <VStack gap={2}>
          <Heading level={3}>Staying safe</Heading>
          <List listStyle="disc" density="compact">
            <Item as="li" label="Say “stop” to cancel whatever is running." />
            <Item as="li" label="Move the mouse into a screen corner to abort the agent instantly." />
            <Item as="li" label="Keys that close windows wait until you say “yes”." />
            <Item as="li" label="If the right window is not in front, Vocara stops instead of typing." />
          </List>
        </VStack>
      </VStack>
    </Card>
  );
}
