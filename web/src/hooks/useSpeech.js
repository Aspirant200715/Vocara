import { useCallback, useEffect, useRef, useState } from "react";

const SpeechRecognition =
  typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition);

const RESTART_DELAY_MS = 400;
const DUPLICATE_WINDOW_MS = 2000;
const MAX_BACKOFF_MS = 15000;

const log = (...args) => console.log("[speech]", ...args);

/**
 * Wraps Web Speech recognition as a small state machine.
 * state: "idle" | "listening" | "error"; the app layers interpreting/acting/speaking on top.
 * error: null | { code, message } for denied, offline, no-mic and similar.
 * Final text reaches onFinal({ text, confidence }) exactly once per utterance.
 */
export function useSpeech({ lang = "en-IN", handsFree = false, paused = false, onFinal }) {
  const [state, setState] = useState("idle");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState(null);

  const recRef = useRef(null);
  const wantRef = useRef(false); // user asked for the mic to be on
  const timerRef = useRef(null);
  const failuresRef = useRef(0);
  const lastFinalRef = useRef({ text: "", at: 0 });
  const live = useRef({});
  live.current = { lang, handsFree, paused, onFinal };

  const clearTimer = () => {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const begin = useCallback(() => {
    const { lang, paused } = live.current;
    if (!SpeechRecognition || !wantRef.current || paused || recRef.current) return;

    const rec = new SpeechRecognition();
    rec.lang = lang;
    rec.continuous = false;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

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
        const { transcript, confidence } = result[0];
        if (!result.isFinal) {
          partial += transcript;
          continue;
        }
        const text = transcript.trim();
        const now = Date.now();
        const last = lastFinalRef.current;
        if (!text || (text === last.text && now - last.at < DUPLICATE_WINDOW_MS)) {
          log("ignored duplicate or empty final", text);
          continue;
        }
        lastFinalRef.current = { text, at: now };
        log("final", text, confidence);
        setInterim("");
        live.current.onFinal?.({ text, confidence });
      }
      if (partial) {
        log("interim", partial);
        setInterim(partial);
      }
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
          setError({ code: "network", message: "Speech service unreachable. The typed box still works; retrying." });
          break;
        default:
          setError({ code: event.error, message: `Speech error: ${event.error}` });
      }
    };

    rec.onend = () => {
      log("end");
      recRef.current = null;
      setInterim("");
      const { handsFree, paused } = live.current;
      if (!wantRef.current) {
        setState("idle");
        return;
      }
      if (!handsFree) {
        // push-to-talk: one utterance, then back to idle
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
  }, []);

  const start = useCallback(() => {
    if (!SpeechRecognition) return;
    wantRef.current = true;
    failuresRef.current = 0;
    setError(null);
    begin();
  }, [begin]);

  const stop = useCallback(() => {
    wantRef.current = false;
    clearTimer();
    recRef.current?.abort();
    setInterim("");
    setState("idle");
  }, []);

  // Echo guard: stop hearing while the app speaks, resume afterwards.
  useEffect(() => {
    if (paused) {
      clearTimer();
      recRef.current?.abort();
      if (!live.current.handsFree) wantRef.current = false;
    } else if (wantRef.current) {
      timerRef.current = setTimeout(begin, RESTART_DELAY_MS);
    }
  }, [paused, begin]);

  // Language change restarts recognition (hands-free restarts itself in onend).
  useEffect(() => {
    recRef.current?.abort();
  }, [lang]);

  useEffect(
    () => () => {
      wantRef.current = false;
      clearTimer();
      recRef.current?.abort();
    },
    [],
  );

  return { supported: Boolean(SpeechRecognition), state, interim, error, start, stop };
}
