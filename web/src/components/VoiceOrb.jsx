import { useEffect, useId } from "react";
import gsap from "gsap";
import { StackItem } from "@astryxdesign/core/Stack";
import { HStack } from "@astryxdesign/core/HStack";
import { prefersReducedMotion } from "../motion.js";

// Breathing speed and size per voice state: calm when idle, lively while listening or speaking.
const MOTION = {
  idle: { scale: 1.04, beat: 2.4, spin: 14 },
  listening: { scale: 1.1, beat: 0.55, spin: 4 },
  interpreting: { scale: 1.08, beat: 0.9, spin: 6 },
  acting: { scale: 1.08, beat: 0.9, spin: 6 },
  speaking: { scale: 1.08, beat: 0.32, spin: 5 },
  error: { scale: 1, beat: 1, spin: 0 },
};

const GRADIENT =
  "conic-gradient(from 0deg, var(--color-data-categorical-blue), var(--color-data-categorical-purple), " +
  "var(--color-data-categorical-pink), var(--color-data-categorical-cyan), var(--color-data-categorical-blue))";

/** The animated voice orb. Decorative: state is also shown in text for screen readers. */
export default function VoiceOrb({ phase = "idle", size = 150 }) {
  const cls = `vocara-orb-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  useEffect(() => {
    const el = document.querySelector(`.${cls}`);
    if (!el || prefersReducedMotion()) return;
    const m = MOTION[phase] || MOTION.idle;
    const beat = gsap.to(el, { scale: m.scale, duration: m.beat, repeat: -1, yoyo: true, ease: "sine.inOut" });
    const spin = m.spin ? gsap.to(el, { rotate: "+=360", duration: m.spin, repeat: -1, ease: "none" }) : null;
    return () => {
      beat.kill();
      spin?.kill();
      gsap.to(el, { scale: 1, duration: 0.3 });
    };
  }, [phase, cls]);

  return (
    <HStack padding={size >= 60 ? 3 : 1} hAlign="center" align="center">
    <StackItem
      className={cls}
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "var(--radius-full)",
        background: GRADIENT,
        boxShadow: `0 0 ${Math.round(size / 4)}px var(--color-data-categorical-purple)`,
        opacity: phase === "error" ? 0.4 : phase === "idle" ? 0.85 : 1,
      }}
    />
    </HStack>
  );
}
