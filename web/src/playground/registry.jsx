import { createContext, useContext, useEffect, useId, useRef } from "react";

/**
 * Voice label registry. Every voice-controllable control registers its label, aliases and app.
 * kind: "button" (clickable), "input" (typing target), "section" (goto_section target).
 */
export function createRegistry() {
  const entries = new Map();
  return {
    entries,
    focusedInput: null,
    add(entry) {
      entries.set(entry.id, entry);
    },
    remove(id) {
      entries.delete(id);
      if (this.focusedInput === id) this.focusedInput = null;
    },
    list(filter) {
      return [...entries.values()].filter((e) => e.ref.current && (!filter || filter(e)));
    },
  };
}

const RegistryContext = createContext(null);
const AppScope = createContext("global");

export const RegistryProvider = ({ registry, children }) => (
  <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>
);
export const AppScopeProvider = ({ app, children }) => <AppScope.Provider value={app}>{children}</AppScope.Provider>;

/** Register a control. Returns a ref to put on the element. */
export function useVoiceTarget(label, { kind = "button", aliases = [], submit, setValue } = {}) {
  const registry = useContext(RegistryContext);
  const app = useContext(AppScope);
  const id = useId();
  const ref = useRef(null);
  const live = useRef({});
  live.current = { submit, setValue };

  useEffect(() => {
    registry.add({
      id, app, kind, label, aliases, ref,
      submit: () => live.current.submit?.(),
      setValue: (fn) => live.current.setValue?.(fn),
    });
    const el = ref.current;
    const onFocus = () => (registry.focusedInput = id);
    if (kind === "input") el?.addEventListener("focus", onFocus);
    return () => {
      el?.removeEventListener("focus", onFocus);
      registry.remove(id);
    };
  }, [registry, app, id, kind, label, aliases.join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  return ref;
}

// ---------------------------------------------------------------- matching

export const norm = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

function bigrams(s) {
  const out = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    out.set(g, (out.get(g) || 0) + 1);
  }
  return out;
}

/** Dice similarity on character bigrams, 0..1. */
export function similarity(a, b) {
  a = norm(a);
  b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const A = bigrams(a);
  const B = bigrams(b);
  let overlap = 0;
  for (const [g, n] of A) overlap += Math.min(n, B.get(g) || 0);
  return (2 * overlap) / (a.length - 1 + (b.length - 1));
}

/** Best entry for a spoken label: exact label/alias, then prefix/contains, then fuzzy (>= 0.6). */
export function bestMatch(entries, spoken) {
  const q = norm(spoken);
  let best = null;
  let bestScore = 0;
  for (const e of entries) {
    for (const name of [e.label, ...e.aliases].map(norm)) {
      let score = similarity(q, name);
      if (q === name) score = 2;
      else if (name.startsWith(q) || q.startsWith(name)) score = Math.max(score, 0.9);
      else if (name.includes(q)) score = Math.max(score, 0.8);
      if (score > bestScore) {
        best = e;
        bestScore = score;
      }
    }
  }
  return bestScore >= 0.6 ? best : null;
}

/** Visible clickables in reading order (top to bottom, then left to right). */
export function orderedButtons(registry, activeApp) {
  return registry
    .list((e) => e.kind === "button" && (e.app === activeApp || e.app === "global") && e.ref.current.offsetParent)
    .map((e) => ({ e, r: e.ref.current.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && r.bottom > 0 && r.top < window.innerHeight) // on screen only
    .sort((x, y) => Math.round(x.r.top - y.r.top) || x.r.left - y.r.left)
    .map((x) => x.e);
}
