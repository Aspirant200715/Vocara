// Plain-language descriptions of actions, for the action log and the spoken reply.

const trim = (s, n = 40) => (s.length > n ? `${s.slice(0, n)}...` : s);

export function describeAction(a) {
  switch (a.type) {
    case "open_url":
      try {
        return `open ${new URL(a.url).hostname.replace(/^www\./, "")}`;
      } catch {
        return "open a page";
      }
    case "open_app":
      return `open ${a.name}`;
    case "search":
      return `search for ${trim(a.query)}`;
    case "goto_section":
      return `go to ${trim(a.heading)}`;
    case "click":
      return `click ${trim(a.label)}`;
    case "show_numbers":
      return "show numbers";
    case "hide_numbers":
      return "hide numbers";
    case "click_number":
      return `click ${a.n}`;
    case "type":
      return `type "${trim(a.text)}"`;
    case "press":
      return `press ${a.keys.replace("_", " ")}`;
    case "scroll":
      return `scroll ${a.direction}`;
    case "back":
      return "go back";
    case "stop":
      return "stop";
    case "stop_listening":
      return "stop listening";
    case "dictation":
      return a.on ? "start dictation" : "stop dictation";
    case "confirm":
      return "confirm";
    default:
      return a.type;
  }
}

/** Reply text for a /interpret response: what will run, plus anything that was not understood. */
export function buildReply({ actions, unmatched }) {
  const parts = [];
  if (actions.length === 1) parts.push(`Okay, ${describeAction(actions[0])}.`);
  else if (actions.length > 1) parts.push(`Okay, ${actions.length} steps: ${actions.map(describeAction).join(", then ")}.`);
  if (unmatched.length) parts.push(`I didn't understand: ${unmatched.join("; ")}.`);
  if (!parts.length) parts.push("I didn't catch that.");
  return parts.join(" ");
}

/** A shorter version for speaking aloud. */
export function buildSpokenReply({ actions, unmatched }) {
  if (!actions.length && !unmatched.length) return "I didn't catch that.";
  const head = actions.length === 1 ? `Okay, ${describeAction(actions[0])}.` : actions.length ? `Okay, ${actions.length} steps.` : "";
  const tail = unmatched.length ? ` I didn't understand ${trim(unmatched[0], 30)}.` : "";
  return `${head}${tail}`.trim();
}
