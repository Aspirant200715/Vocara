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

/** The steps of one command, ticking off as they run. */
export default function StepList({ steps }) {
  return (
    <List density="compact">
      {steps.map((s, i) => (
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
  );
}
