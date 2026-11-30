import { useCallback, useEffect, useRef, useState } from "react";

const SpeechRecognition =
  typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);

const RESTART_DELAY_MS = 150; // hands-free: reopen the mic quickly so the start of a sentence isn't lost
const END_OF_SPEECH_MS = 1200; // a pause this long after final words ends the command
const INTERIM_GRACE_MS = 1800; // if Chrome never finalizes the words, take what it heard after this pause
const DUPLICATE_WINDOW_MS = 2000;
const MAX_BACKOFF_MS = 15000;
const ALTERNATIVES = 3;

const log = (...args) => console.log("[speech]", ...args);

/**
 * Web Speech recognition as a small state machine.
 * Listens continuously and submits a command only after a deliberate pause, so a long sentence with a
 * breath in the middle arrives whole. Each command comes with the recognizer's other guesses so the
 * server can pick the one it understands.
 * state: "idle" | "listening"; error: null | { code, message }.
 */
export function useSpeech({ lang = "en-IN", handsFree = false, paused = false, onFinal }) {
  const [state, setState] = useState("idle");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState(null);

  const recRef = useRef(null);
  const wantRef = useRef(false); // user asked for the mic to be on
  const timerRef = useRef(null); // restart timer
  const silenceRef = useRef(null); // end-of-command timer
  const failuresRef = useRef(0);
  const lastFinalRef = useRef({ text: "", at: 0 });
  const segments = useRef([]); // final pieces of the command being spoken
  const pendingInterim = useRef("");
  const live = useRef({});
  live.current = { lang, handsFree, paused, onFinal };

  const clearTimer = () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  const clearSilence = () => {
    clearTimeout(silenceRef.current);
    silenceRef.current = null;
  };
  const discard = () => {
    clearSilence();
    segments.current = [];
    pendingInterim.current = "";
    setInterim("");
  };

  /** Send what was said as one command. */
  const commit = useCallback(() => {
    clearSilence();
    let segs = segments.current;
    const leftover = pendingInterim.current.trim();
    if (!segs.length && leftover) segs = [{ text: leftover, confidence: undefined, alts: [] }];
    segments.current = [];
    pendingInterim.current = "";
    setInterim("");
    if (!segs.length) return;

    const text = segs.map((s) => s.text.trim()).join(" ").replace(/\s+/g, " ").trim();
    const now = Date.now();
    const last = lastFinalRef.current;
    if (!text || (text === last.text && now - last.at < DUPLICATE_WINDOW_MS)) {
      log("ignored duplicate or empty command", text);
      return;
    }
    lastFinalRef.current = { text, at: now };
    const head = segs.slice(0, -1).map((s) => s.text.trim()).join(" ");
    const alternatives = segs[segs.length - 1].alts
      .map((a) => `${head} ${a}`.replace(/\s+/g, " ").trim())
      .filter((a) => a && a !== text);
    const scores = segs.map((s) => s.confidence).filter((c) => typeof c === "number" && c > 0);
    const confidence = scores.length ? Math.min(...scores) : undefined;
    log("command", text, { confidence, alternatives });
    live.current.onFinal?.({ text, confidence, alternatives });

    if (!live.current.handsFree) {
      // Tap to talk: one command per tap.
      wantRef.current = false;
      recRef.current?.stop();
    }
  }, []);

  const begin = useCallback(() => {
    const { lang, paused } = live.current;
    if (!SpeechRecognition || !wantRef.current || paused || recRef.current) return;

    const rec = new SpeechRecognition();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = ALTERNATIVES;

    rec.onstart = () => {
      log("start", lang);
      setState("listening");
    };

    rec.onresult = (event) => {
      failuresRef.current = 0;
      setError((e) => (e?.code === "network" ? null : e));
      let partial = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        if (result.isFinal) {
          const best = result[0];
          const alts = [...result].slice(1).map((r) => r.transcript.trim()).filter(Boolean);
          if (best.transcript.trim()) segments.current.push({ text: best.transcript, confidence: best.confidence, alts });
        } else {
          partial += result[0].transcript;
        }
      }
      pendingInterim.current = partial;
      const shown = [...segments.current.map((s) => s.text.trim()), partial.trim()].filter(Boolean).join(" ");
      setInterim(shown);
      log(partial ? "interim" : "final", shown);
      clearSilence();
      silenceRef.current = setTimeout(commit, partial ? INTERIM_GRACE_MS : END_OF_SPEECH_MS);
    };

    rec.onerror = (event) => {
      log("error", event.error);
      switch (event.error) {
        case "no-speech":
        case "aborted":
          break; // silent: onend decides whether to restart
        case "not-allowed":
        case "service-not-allowed":
          wantRef.current = false;
          setError({
            code: "denied",
            message: "Microphone access is blocked. Allow it in the address bar, then tap the mic again.",
          });
          break;
        case "audio-capture":
          wantRef.current = false;
          setError({ code: "no-mic", message: "No microphone found. Plug one in or pick another input." });
          break;
        case "network":
          failuresRef.current += 1;
          setError({ code: "network", message: "Speech service unreachable. Typing still works; retrying." });
          break;
        default:
          setError({ code: event.error, message: `Speech error: ${event.error}` });
      }
    };

    rec.onend = () => {
      log("end");
      recRef.current = null;
      if (segments.current.length || pendingInterim.current.trim()) commit(); // never lose words at the end
      setInterim("");
      const { handsFree, paused } = live.current;
      if (!wantRef.current || !handsFree) {
        wantRef.current = false;
        setState("idle");
        return;
      }
      if (paused) return; // the resume effect restarts us when speaking ends
      const delay = Math.min(RESTART_DELAY_MS * 2 ** failuresRef.current, MAX_BACKOFF_MS);
      clearTimer();
      timerRef.current = setTimeout(begin, delay);
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch (e) {
      log("start failed", e);
      recRef.current = null;
    }
  }, [commit]);

  const start = useCallback(() => {
    if (!SpeechRecognition) return;
    wantRef.current = true;
    failuresRef.current = 0;
    setError(null);
    begin();
  }, [begin]);

  /** Stop listening. Anything already said is still sent. */
  const stop = useCallback(() => {
    wantRef.current = false;
    clearTimer();
    commit();
    recRef.current?.stop();
    setState("idle");
  }, [commit]);

  // Echo guard: stop hearing while the app speaks (dropping what the mic caught of it), resume afterwards.
  useEffect(() => {
    if (paused) {
      clearTimer();
      discard();
      recRef.current?.abort();
      if (!live.current.handsFree) wantRef.current = false;
    } else if (wantRef.current) {
      timerRef.current = setTimeout(begin, RESTART_DELAY_MS);
    }
  }, [paused, begin]);

  // Language change restarts recognition (hands-free restarts itself in onend).
  useEffect(() => {
    discard();
    recRef.current?.abort();
  }, [lang]);

  useEffect(
    () => () => {
      wantRef.current = false;
      clearTimer();
      clearSilence();
      recRef.current?.abort();
    },
    [],
  );

  return { supported: Boolean(SpeechRecognition), state, interim, error, start, stop };
}
