import { useCallback, useEffect, useRef, useState } from "react";

const synth = typeof window !== "undefined" ? window.speechSynthesis : null;

/** Spoken replies through speechSynthesis, with a mute toggle. `speaking` drives the echo guard. */
export function useSpeak({ lang = "en-IN" } = {}) {
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);
  mutedRef.current = muted;

  const speak = useCallback(
    (text) => {
      if (!synth || mutedRef.current || !text) return;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = lang;
      utterance.onstart = () => setSpeaking(true);
      // Chrome can skip onend after cancel(), so clear on error too.
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      synth.speak(utterance);
    },
    [lang],
  );

  useEffect(() => {
    if (muted) {
      synth?.cancel();
      setSpeaking(false);
    }
  }, [muted]);

  useEffect(() => () => synth?.cancel(), []);

  return { speak, speaking, muted, setMuted, supported: Boolean(synth) };
}
