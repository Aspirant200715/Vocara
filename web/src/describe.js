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

const APP_NAMES = {
  chatgpt: "ChatGPT", vscode: "VS Code", opencode: "OpenCode", chat: "Chat", page: "Page", agent: "Agent",
};
const appName = (n) => APP_NAMES[n] || n.charAt(0).toUpperCase() + n.slice(1);

/** One finished step in the past tense, as it is spoken: "opened Chat", "sent it". */
function spokenStep(a) {
  switch (a.type) {
    case "open_url":
      try {
        return `opened ${new URL(a.url).hostname.replace(/^www\./, "")}`;
      } catch {
        return "opened the page";
      }
    case "open_app":
      return `opened ${appName(a.name)}`;
    case "search":
      return `searched for ${trim(a.query, 40)}`;
    case "goto_section":
      return `jumped to ${trim(a.heading, 30)}`;
    case "click":
      return `clicked ${trim(a.label, 30)}`;
    case "show_numbers":
      return "numbered the buttons";
    case "hide_numbers":
      return "hid the numbers";
    case "click_number":
      return `clicked number ${a.n}`;
    case "type":
      return a.text.length > 40 ? "typed your text" : `typed ${a.text}`;
    case "press":
      return { send: "sent it", new_chat: "started a new chat", enter: "pressed enter" }[a.keys] || `pressed ${a.keys.replace(/\+/g, " ")}`;
    case "scroll":
      return { top: "scrolled to the top", bottom: "scrolled to the bottom" }[a.direction] || `scrolled ${a.direction}`;
    case "back":
      return "went back";
    case "stop":
      return "stopped";
    case "dictation":
      return a.on ? "turned dictation on" : "turned dictation off";
    default:
      return null; // confirm, stop_listening: nothing to say
  }
}

const joinList = (items) =>
  items.length <= 1 ? items.join("")
    : items.length === 2 ? `${items[0]} and ${items[1]}`
      : `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;

/** A natural spoken reply after a command has run: "Done. I opened Chat, started a new chat, and sent it." */
export function buildSpokenReply({ actions, unmatched }, results = []) {
  if (!actions.length && !unmatched.length) return "Sorry, I didn't catch that.";
  const failed = results.findIndex((r) => r && !r.ok);
  const doneSteps = actions.slice(0, failed === -1 ? actions.length : failed).map(spokenStep).filter(Boolean);
  const parts = [];
  if (failed !== -1) {
    parts.push(doneSteps.length ? `I ${joinList(doneSteps)}, but then hit a problem. ${results[failed].message}` : results[failed].message);
  } else if (doneSteps.length > 5) {
    parts.push(`Done. I ran all ${actions.length} steps.`);
  } else if (doneSteps.length) {
    parts.push(`Done. I ${joinList(doneSteps)}.`);
  }
  if (unmatched.length) parts.push(`I didn't catch “${trim(unmatched[0], 40)}”.`);
  return parts.join(" ");
}
