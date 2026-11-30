import { useCallback, useEffect, useRef, useState } from "react";

const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
const NATURAL = /natural|neural|online|google/i;

/** Best installed voice for a language: natural/neural voices first, then any voice for that language. */
function pickVoice(lang) {
  const voices = synth?.getVoices() || [];
  const base = lang.split("-")[0];
  return (
    voices.find((v) => v.lang === lang && NATURAL.test(v.name)) ||
    voices.find((v) => v.lang === lang) ||
    voices.find((v) => v.lang.startsWith(base) && NATURAL.test(v.name)) ||
    voices.find((v) => v.lang.startsWith(base)) ||
    null
  );
}

/**
 * Spoken replies through speechSynthesis, with a mute toggle. `speaking` drives the echo guard, so it
 * turns on before audio starts and always turns off again, even when Chrome never fires onend.
 */
export function useSpeak({ lang = "en-IN" } = {}) {
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  mutedRef.current = muted;
  const current = useRef(null); // keeps the utterance alive: Chrome can garbage-collect it mid-sentence
  const safety = useRef(null);

  const done = useCallback(() => {
    clearTimeout(safety.current);
    current.current = null;
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text) => {
      if (!synth || mutedRef.current || !text) return;
      // Replies are English unless they contain Devanagari, so the Hindi mic setting still gets an English voice.
      const voiceLang = /[ऀ-ॿ]/.test(text) ? "hi-IN" : lang === "hi-IN" ? "en-IN" : lang;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voiceLang;
      const voice = pickVoice(voiceLang) || pickVoice("en-US");
      if (voice) u.voice = voice;
      u.rate = 1.03;
      u.onend = done;
      u.onerror = (e) => {
        if (e.error !== "interrupted" && e.error !== "canceled") console.log("[speak] error", e.error);
        done();
      };
      current.current = u;
      const start = () => {
        synth.resume(); // Chrome sometimes leaves the queue paused
        synth.speak(u);
        clearTimeout(safety.current);
        safety.current = setTimeout(done, 2500 + text.length * 90);
      };
      setSpeaking(true); // pause the mic before any sound comes out
      // Chrome drops an utterance queued in the same tick as cancel(), so wait a moment after cancelling.
      if (synth.speaking || synth.pending) {
        synth.cancel();
        setTimeout(start, 150);
      } else {
        start();
      }
    },
    [lang, done],
  );

  useEffect(() => {
    synth?.getVoices(); // starts loading voices so the first reply can use a natural one
    const load = () => synth?.getVoices();
    synth?.addEventListener?.("voiceschanged", load);
    return () => synth?.removeEventListener?.("voiceschanged", load);
  }, []);

  useEffect(() => {
    if (muted) {
      synth?.cancel();
      done();
    }
  }, [muted, done]);

  useEffect(() => () => synth?.cancel(), []);

  return { speak, speaking, muted, setMuted, supported: Boolean(synth) };
}
