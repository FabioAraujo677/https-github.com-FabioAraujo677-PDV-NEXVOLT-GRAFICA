import React, { useEffect, useState, useRef } from "react";
import { motion } from "motion/react";
import confetti from "canvas-confetti";
import {
  Trophy,
  Target,
  Coins,
  Flame,
  TrendingUp,
  ArrowRight,
  BarChart3,
} from "lucide-react";

interface GoalCelebrationModalProps {
  goalValue: number;
  achievedValue: number;
  soundEnabled?: boolean;
  onClose: () => void;
}

function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `R$ ${safe.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Triumphant upbeat victory fanfare synthesized purely via Web Audio API
 * (zero external audio files required).
 */
function playTriumphantVictoryFanfare(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime + 0.02;

    // Bright fanfare arpeggio + triumphant major chord resolution
    const sequence: Array<{
      freq: number;
      start: number;
      dur: number;
      gain: number;
      type: OscillatorType;
    }> = [
      // Trumpet-like opening pickup
      { freq: 523.25, start: 0.0, dur: 0.13, gain: 0.12, type: "triangle" }, // C5
      { freq: 659.25, start: 0.11, dur: 0.13, gain: 0.13, type: "triangle" }, // E5
      { freq: 783.99, start: 0.22, dur: 0.14, gain: 0.14, type: "triangle" }, // G5
      { freq: 1046.5, start: 0.34, dur: 0.26, gain: 0.16, type: "triangle" }, // C6
      // Harmonic double-tap
      { freq: 783.99, start: 0.56, dur: 0.12, gain: 0.12, type: "triangle" }, // G5
      { freq: 987.77, start: 0.66, dur: 0.12, gain: 0.11, type: "sine" }, // B5
      // Grand resolution chord (C6 + E6 + G6 + warm C5 bass)
      { freq: 261.63, start: 0.78, dur: 0.85, gain: 0.1, type: "sine" }, // C4
      { freq: 523.25, start: 0.78, dur: 0.85, gain: 0.11, type: "triangle" }, // C5
      { freq: 1046.5, start: 0.78, dur: 0.85, gain: 0.15, type: "triangle" }, // C6
      { freq: 1318.51, start: 0.78, dur: 0.85, gain: 0.1, type: "sine" }, // E6
      { freq: 1567.98, start: 0.82, dur: 0.8, gain: 0.08, type: "sine" }, // G6
    ];

    sequence.forEach(({ freq, start, dur, gain, type }) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);

      env.gain.setValueAtTime(0.0001, now + start);
      env.gain.exponentialRampToValueAtTime(gain, now + start + 0.025);
      env.gain.exponentialRampToValueAtTime(gain * 0.65, now + start + dur * 0.65);
      env.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);

      osc.connect(env);
      env.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.04);
    });

    window.setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 1900);
  } catch {
    // ignore autoplay / unsupported audio errors
  }
}

const FLOATING_RIBBONS = [
  { left: "6%", top: "18%", color: "#facc15", w: 18, h: 9, delay: 0.0, dur: 5.4, rot: 35 },
  { left: "14%", top: "30%", color: "#22d3ee", w: 14, h: 7, delay: 0.7, dur: 6.2, rot: -25 },
  { left: "18%", top: "46%", color: "#f43f9b", w: 20, h: 8, delay: 1.2, dur: 5.8, rot: 48 },
  { left: "11%", top: "63%", color: "#38bdf8", w: 16, h: 8, delay: 0.3, dur: 6.6, rot: -40 },
  { left: "21%", top: "77%", color: "#fde047", w: 10, h: 10, delay: 1.8, dur: 5.1, rot: 20 },
  { left: "8%", top: "82%", color: "#e879f9", w: 14, h: 7, delay: 0.9, dur: 6.0, rot: 60 },
  { left: "84%", top: "24%", color: "#f43f9b", w: 22, h: 9, delay: 0.4, dur: 5.7, rot: -32 },
  { left: "78%", top: "36%", color: "#facc15", w: 10, h: 10, delay: 1.4, dur: 6.4, rot: 25 },
  { left: "88%", top: "52%", color: "#22d3ee", w: 18, h: 8, delay: 0.2, dur: 5.5, rot: 42 },
  { left: "82%", top: "68%", color: "#e879f9", w: 20, h: 8, delay: 1.1, dur: 6.1, rot: -50 },
  { left: "92%", top: "74%", color: "#fde047", w: 12, h: 7, delay: 0.6, dur: 5.3, rot: 18 },
  { left: "76%", top: "84%", color: "#38bdf8", w: 15, h: 7, delay: 1.6, dur: 6.5, rot: -20 },
  { left: "30%", top: "10%", color: "#fde047", w: 8, h: 8, delay: 0.5, dur: 4.8, rot: 45 },
  { left: "70%", top: "12%", color: "#22d3ee", w: 8, h: 8, delay: 1.3, dur: 5.2, rot: -45 },
  { left: "4%", top: "48%", color: "#34d399", w: 7, h: 7, delay: 2.0, dur: 5.9, rot: 30 },
  { left: "95%", top: "34%", color: "#34d399", w: 7, h: 7, delay: 0.8, dur: 6.3, rot: -30 },
];

export function GoalCelebrationModal({
  goalValue,
  achievedValue,
  soundEnabled = true,
  onClose,
}: GoalCelebrationModalProps) {
  const safeGoal = Math.max(0, Number(goalValue) || 0);
  const safeAchieved = Math.max(0, Number(achievedValue) || 0);
  const safeExceeded = Math.max(0, safeAchieved - safeGoal);
  const targetPercent =
    safeGoal > 0 ? Math.round((safeAchieved / safeGoal) * 100) : 100;
  const displayBarWidth = Math.min(100, Math.max(8, targetPercent));

  const [animatedProfit, setAnimatedProfit] = useState(0);
  const [animatedPercent, setAnimatedPercent] = useState(0);
  const animatedExceeded = Math.max(0, animatedProfit - safeGoal);
  const fanfarePlayedRef = useRef(false);

  // Count-up animation for Lucro Líquido Real & Performance %
  useEffect(() => {
    const duration = 1400;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      // Smooth ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimatedProfit(safeAchieved * eased);
      setAnimatedPercent(Math.round(targetPercent * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setAnimatedProfit(safeAchieved);
        setAnimatedPercent(targetPercent);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeAchieved, targetPercent]);

  // Triumphant fanfare + gentle mobile vibration + canvas-confetti fireworks & side cannons
  useEffect(() => {
    if (!fanfarePlayedRef.current) {
      fanfarePlayedRef.current = true;
      if (soundEnabled) {
        playTriumphantVictoryFanfare();
      }
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate([120, 60, 120, 60, 240]);
        }
      } catch {
        // ignore unsupported vibration API
      }
    }

    const palette = [
      "#facc15",
      "#fde047",
      "#22d3ee",
      "#38bdf8",
      "#e879f9",
      "#ec4899",
      "#34d399",
      "#ffffff",
    ];

    const fireSideCannons = (count = 55) => {
      try {
        confetti({
          particleCount: count,
          angle: 60,
          spread: 62,
          startVelocity: 54,
          origin: { x: 0.01, y: 0.72 },
          colors: palette,
          zIndex: 1000001,
          disableForReducedMotion: true,
        });
        confetti({
          particleCount: count,
          angle: 120,
          spread: 62,
          startVelocity: 54,
          origin: { x: 0.99, y: 0.72 },
          colors: palette,
          zIndex: 1000001,
          disableForReducedMotion: true,
        });
      } catch {
        // ignore canvas errors
      }
    };

    const fireBurst = (x: number, y: number, count = 42) => {
      try {
        confetti({
          particleCount: count,
          spread: 95,
          startVelocity: 38,
          ticks: 180,
          gravity: 0.9,
          scalar: 0.95,
          origin: { x, y },
          colors: palette,
          zIndex: 1000001,
          disableForReducedMotion: true,
        });
      } catch {
        // ignore
      }
    };

    // Opening explosion
    fireSideCannons(65);
    const t1 = window.setTimeout(() => fireBurst(0.22, 0.26, 46), 240);
    const t2 = window.setTimeout(() => fireBurst(0.78, 0.24, 46), 540);
    const t3 = window.setTimeout(() => fireBurst(0.5, 0.16, 56), 900);
    const t4 = window.setTimeout(() => fireSideCannons(38), 1450);

    // Continuous celebratory shimmer while open
    let flip = false;
    const ambientInterval = window.setInterval(() => {
      flip = !flip;
      try {
        confetti({
          particleCount: 16,
          angle: flip ? 62 : 118,
          spread: 58,
          startVelocity: 34,
          gravity: 0.75,
          ticks: 170,
          scalar: 0.85,
          origin: { x: flip ? 0.03 : 0.97, y: 0.55 },
          colors: ["#facc15", "#fde047", "#22d3ee", "#e879f9", "#34d399"],
          zIndex: 1000001,
          disableForReducedMotion: true,
        });
      } catch {
        // ignore
      }
    }, 2600);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.clearInterval(ambientInterval);
    };
  }, [soundEnabled]);

  // ESC key closes safely
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      className="fixed inset-0 z-[999999] bg-[#030714]/95 backdrop-blur-xl flex items-center justify-center overflow-y-auto overflow-x-hidden select-none px-3 sm:px-6 pt-16 sm:pt-24 pb-6 [@media(orientation:landscape)_and_(max-height:540px)]:pt-12 [@media(orientation:landscape)_and_(max-height:540px)]:pb-3"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-celebration-title"
    >
      {/* FUTURISTIC NEON CONCENTRIC ARCS & AMBIENT SPOTLIGHTS */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        {/* Deep space ambient blooms */}
        <div className="absolute -left-24 top-1/2 -translate-y-1/2 w-[420px] h-[420px] sm:w-[560px] sm:h-[560px] rounded-full bg-fuchsia-600/18 blur-[120px] animate-pulse" />
        <div className="absolute -right-24 top-1/2 -translate-y-1/2 w-[420px] h-[420px] sm:w-[560px] sm:h-[560px] rounded-full bg-cyan-500/20 blur-[120px] animate-pulse" />
        <div className="absolute left-1/2 top-[22%] -translate-x-1/2 w-[360px] h-[240px] rounded-full bg-amber-400/15 blur-[100px]" />

        {/* Left pulsing neon magenta-cyan arc */}
        <motion.div
          animate={{ scale: [1, 1.03, 1], opacity: [0.55, 0.85, 0.55] }}
          transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[78vw] max-w-[980px] aspect-square rounded-full border-2 border-transparent"
          style={{
            background:
              "linear-gradient(#030714, #030714) padding-box, linear-gradient(90deg, rgba(232,121,249,0.85) 0%, transparent 28%, transparent 72%, rgba(34,211,238,0.85) 100%) border-box",
            boxShadow:
              "inset 30px 0 60px -30px rgba(232,121,249,0.28), inset -30px 0 60px -30px rgba(34,211,238,0.28)",
          }}
        />
        <motion.div
          animate={{ scale: [1.02, 0.99, 1.02], opacity: [0.35, 0.65, 0.35] }}
          transition={{ duration: 5.5, repeat: Infinity, ease: "easeInOut" }}
          className="hidden sm:block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[66vw] max-w-[820px] aspect-square rounded-full border border-transparent"
          style={{
            background:
              "linear-gradient(transparent, transparent) padding-box, linear-gradient(90deg, rgba(34,211,238,0.55) 0%, transparent 25%, transparent 75%, rgba(217,70,239,0.55) 100%) border-box",
          }}
        />

        {/* Subtle glowing neon floor ellipse reflection */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-[90vw] max-w-[920px] h-16 rounded-full border border-cyan-400/25 bg-gradient-to-r from-fuchsia-500/10 via-cyan-400/18 to-fuchsia-500/10 blur-sm" />

        {/* Continuous floating neon confetti ribbons & glowing particles */}
        {FLOATING_RIBBONS.map((r, idx) => (
          <motion.span
            key={idx}
            initial={{ y: -12, rotate: r.rot, opacity: 0.75 }}
            animate={{
              y: [-12, 16, -12],
              x: idx % 2 === 0 ? [-6, 8, -6] : [6, -8, 6],
              rotate: [r.rot, r.rot + (idx % 2 === 0 ? 45 : -45), r.rot],
              opacity: [0.65, 1, 0.65],
            }}
            transition={{
              duration: r.dur,
              delay: r.delay,
              repeat: Infinity,
              ease: "easeInOut",
            }}
            className="absolute block rounded-[2px]"
            style={{
              left: r.left,
              top: r.top,
              width: r.w,
              height: r.h,
              backgroundColor: r.color,
              boxShadow: `0 0 12px ${r.color}`,
            }}
          />
        ))}
      </div>

      {/* CENTRAL GLASSMORPHISM NEON CARD (WITH PROTRUDING 3D GOLD TROPHY) */}
      <motion.div
        initial={{ scale: 0.84, opacity: 0, y: 24 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.9, opacity: 0, y: 12 }}
        transition={{ type: "spring", stiffness: 220, damping: 20 }}
        className="relative z-10 w-full max-w-[740px] mx-auto my-auto mt-12"
      >
        {/* Outer double neon aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1.5 rounded-[34px] bg-gradient-to-b from-cyan-400/55 via-fuchsia-500/55 to-cyan-400/65 blur-lg opacity-80"
        />

        {/* Gradient neon border wrapper */}
        <div className="relative rounded-[30px] sm:rounded-[34px] p-[2.5px] bg-gradient-to-br from-cyan-300 via-fuchsia-500 to-cyan-300 shadow-[0_0_50px_rgba(34,211,238,0.32),0_0_50px_rgba(217,70,239,0.28),0_24px_60px_rgba(0,0,0,0.75)]">
          {/* Inner dark frosted glass card */}
          <div className="relative rounded-[28px] sm:rounded-[32px] bg-gradient-to-b from-[#071830]/92 via-[#09122b]/92 to-[#130b2c]/94 backdrop-blur-2xl px-4 sm:px-8 md:px-10 pt-20 sm:pt-24 pb-5 sm:pb-8 [@media(orientation:landscape)_and_(max-height:540px)]:pt-14 [@media(orientation:landscape)_and_(max-height:540px)]:pb-4 text-center">
            {/* Subtle inner top hairline glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[6px] rounded-[24px] border border-white/10"
            />

            {/* PROTRUDING 3D GOLDEN TROPHY + LAURELS + ROTATING RAYS */}
            <div className="absolute left-1/2 -top-16 sm:-top-20 [@media(orientation:landscape)_and_(max-height:540px)]:-top-12 -translate-x-1/2 w-56 h-36 sm:w-64 sm:h-40 [@media(orientation:landscape)_and_(max-height:540px)]:w-44 [@media(orientation:landscape)_and_(max-height:540px)]:h-28 flex items-center justify-center pointer-events-none">
              {/* Rotating golden light rays behind the trophy */}
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 18, repeat: Infinity, ease: "linear" }}
                className="absolute w-44 h-44 sm:w-56 sm:h-56 rounded-full opacity-45 blur-[1px]"
                style={{
                  background:
                    "repeating-conic-gradient(from 0deg, rgba(253,224,71,0.45) 0deg 10deg, transparent 10deg 24deg)",
                  WebkitMaskImage:
                    "radial-gradient(circle, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 45%, transparent 72%)",
                  maskImage:
                    "radial-gradient(circle, rgba(0,0,0,1) 0%, rgba(0,0,0,0.45) 45%, transparent 72%)",
                }}
              />

              {/* Warm golden core halo */}
              <div className="absolute w-28 h-28 sm:w-36 sm:h-36 rounded-full bg-amber-400/35 blur-2xl" />

              {/* Elastic bounce trophy entrance ("pulo de conquista") */}
              <motion.div
                initial={{ scale: 0.25, y: 36, opacity: 0 }}
                animate={{ scale: 1, y: 0, opacity: 1 }}
                transition={{
                  type: "spring",
                  stiffness: 290,
                  damping: 12,
                  mass: 0.85,
                  delay: 0.12,
                }}
                className="relative w-full h-full flex items-center justify-center"
              >
                <div className="relative w-52 h-36 sm:w-60 sm:h-40 [@media(orientation:landscape)_and_(max-height:540px)]:w-40 [@media(orientation:landscape)_and_(max-height:540px)]:h-28 overflow-hidden flex items-center justify-center">
                  {/* Detailed 3D Golden Trophy + Central Star + Laurel Wreaths + Neon Pedestal */}
                  <svg
                    viewBox="0 0 260 175"
                    className="w-full h-full drop-shadow-[0_10px_24px_rgba(0,0,0,0.7)]"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="trophyGoldMain" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#fff7b2" />
                        <stop offset="28%" stopColor="#facc15" />
                        <stop offset="65%" stopColor="#d97706" />
                        <stop offset="100%" stopColor="#92400e" />
                      </linearGradient>
                      <linearGradient id="trophyGoldCup" x1="12%" y1="5%" x2="88%" y2="95%">
                        <stop offset="0%" stopColor="#fef08a" />
                        <stop offset="22%" stopColor="#f59e0b" />
                        <stop offset="48%" stopColor="#fde047" />
                        <stop offset="78%" stopColor="#b45309" />
                        <stop offset="100%" stopColor="#78350f" />
                      </linearGradient>
                      <linearGradient id="trophyRim" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#b45309" />
                        <stop offset="35%" stopColor="#fef9c3" />
                        <stop offset="65%" stopColor="#facc15" />
                        <stop offset="100%" stopColor="#92400e" />
                      </linearGradient>
                      <linearGradient id="trophyStar" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#ffffff" />
                        <stop offset="35%" stopColor="#fef08a" />
                        <stop offset="100%" stopColor="#f59e0b" />
                      </linearGradient>
                      <linearGradient id="laurelGold" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#fef08a" />
                        <stop offset="50%" stopColor="#facc15" />
                        <stop offset="100%" stopColor="#b45309" />
                      </linearGradient>
                      <linearGradient id="pedestalNeon" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#22d3ee" />
                        <stop offset="50%" stopColor="#e879f9" />
                        <stop offset="100%" stopColor="#22d3ee" />
                      </linearGradient>
                      <linearGradient id="pedestalBody" x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#4c1d95" />
                        <stop offset="100%" stopColor="#0f172a" />
                      </linearGradient>
                    </defs>

                    {/* Neon Glowing Circular Pedestal at the bottom */}
                    <ellipse cx="130" cy="153" rx="68" ry="13" fill="rgba(34,211,238,0.22)" />
                    <path
                      d="M72 141 L188 141 L194 152 C194 158 165 163 130 163 C95 163 66 158 66 152 Z"
                      fill="url(#pedestalBody)"
                      stroke="url(#pedestalNeon)"
                      strokeWidth="2"
                    />
                    <ellipse
                      cx="130"
                      cy="141"
                      rx="58"
                      ry="9.5"
                      fill="#1e1b4b"
                      stroke="url(#pedestalNeon)"
                      strokeWidth="2.5"
                    />
                    <ellipse
                      cx="130"
                      cy="141"
                      rx="42"
                      ry="5.5"
                      fill="none"
                      stroke="#f0abfc"
                      strokeOpacity="0.7"
                      strokeWidth="1.5"
                    />

                    {/* Left Golden Laurel Wreath */}
                    <g fill="url(#laurelGold)" stroke="#78350f" strokeWidth="0.6">
                      <path d="M77 137 C56 126 48 100 54 70" fill="none" stroke="url(#laurelGold)" strokeWidth="2.6" strokeLinecap="round" />
                      <ellipse cx="48" cy="79" rx="4.5" ry="9" transform="rotate(-32 48 79)" />
                      <ellipse cx="59" cy="75" rx="4.2" ry="8.5" transform="rotate(24 59 75)" />
                      <ellipse cx="45" cy="95" rx="4.8" ry="9.5" transform="rotate(-48 45 95)" />
                      <ellipse cx="57" cy="92" rx="4.4" ry="8.8" transform="rotate(14 57 92)" />
                      <ellipse cx="48" cy="112" rx="5" ry="9.5" transform="rotate(-62 48 112)" />
                      <ellipse cx="60" cy="108" rx="4.5" ry="8.8" transform="rotate(2 60 108)" />
                      <ellipse cx="57" cy="127" rx="4.8" ry="9.2" transform="rotate(-74 57 127)" />
                      <ellipse cx="68" cy="123" rx="4.4" ry="8.2" transform="rotate(-14 68 123)" />
                      <ellipse cx="55" cy="63" rx="3.8" ry="8" transform="rotate(6 55 63)" />
                    </g>

                    {/* Right Golden Laurel Wreath (mirrored) */}
                    <g transform="translate(260,0) scale(-1,1)" fill="url(#laurelGold)" stroke="#78350f" strokeWidth="0.6">
                      <path d="M77 137 C56 126 48 100 54 70" fill="none" stroke="url(#laurelGold)" strokeWidth="2.6" strokeLinecap="round" />
                      <ellipse cx="48" cy="79" rx="4.5" ry="9" transform="rotate(-32 48 79)" />
                      <ellipse cx="59" cy="75" rx="4.2" ry="8.5" transform="rotate(24 59 75)" />
                      <ellipse cx="45" cy="95" rx="4.8" ry="9.5" transform="rotate(-48 45 95)" />
                      <ellipse cx="57" cy="92" rx="4.4" ry="8.8" transform="rotate(14 57 92)" />
                      <ellipse cx="48" cy="112" rx="5" ry="9.5" transform="rotate(-62 48 112)" />
                      <ellipse cx="60" cy="108" rx="4.5" ry="8.8" transform="rotate(2 60 108)" />
                      <ellipse cx="57" cy="127" rx="4.8" ry="9.2" transform="rotate(-74 57 127)" />
                      <ellipse cx="68" cy="123" rx="4.4" ry="8.2" transform="rotate(-14 68 123)" />
                      <ellipse cx="55" cy="63" rx="3.8" ry="8" transform="rotate(6 55 63)" />
                    </g>

                    {/* Left & Right Curved Trophy Handles */}
                    <path
                      d="M95 45 C68 42 63 72 80 86 C88 92 98 94 104 94"
                      fill="none"
                      stroke="url(#trophyGoldMain)"
                      strokeWidth="7.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M95 45 C71 43 68 70 82 83"
                      fill="none"
                      stroke="#fef9c3"
                      strokeOpacity="0.6"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M165 45 C192 42 197 72 180 86 C172 92 162 94 156 94"
                      fill="none"
                      stroke="url(#trophyGoldMain)"
                      strokeWidth="7.5"
                      strokeLinecap="round"
                    />
                    <path
                      d="M165 45 C189 43 192 70 178 83"
                      fill="none"
                      stroke="#fef9c3"
                      strokeOpacity="0.55"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />

                    {/* Trophy Stem & Base */}
                    <path
                      d="M121 103 L139 103 L136 124 L124 124 Z"
                      fill="url(#trophyGoldMain)"
                    />
                    <ellipse cx="130" cy="112" rx="11" ry="4.5" fill="url(#trophyRim)" />
                    <path
                      d="M111 128 C111 122 149 122 149 128 L155 138 C155 141 105 141 105 138 Z"
                      fill="url(#trophyGoldMain)"
                      stroke="#fef08a"
                      strokeWidth="1"
                    />
                    <rect x="103" y="136" width="54" height="5.5" rx="2.5" fill="url(#trophyRim)" />

                    {/* Trophy Cup Body */}
                    <path
                      d="M91 34 L169 34 C169 78 153 106 130 106 C107 106 91 78 91 34 Z"
                      fill="url(#trophyGoldCup)"
                      stroke="#fef08a"
                      strokeWidth="1.5"
                    />
                    {/* Glossy specular curve on left side of cup */}
                    <path
                      d="M99 42 C100 68 109 89 121 97 C113 84 106 66 105 42 Z"
                      fill="#ffffff"
                      fillOpacity="0.34"
                    />
                    {/* Top Cup Rim */}
                    <ellipse
                      cx="130"
                      cy="34"
                      rx="40"
                      ry="6.5"
                      fill="#92400e"
                      stroke="url(#trophyRim)"
                      strokeWidth="3.5"
                    />
                    <ellipse
                      cx="130"
                      cy="34"
                      rx="34"
                      ry="3.5"
                      fill="#451a03"
                      fillOpacity="0.55"
                    />

                    {/* Raised Central 5-Point Golden Star */}
                    <path
                      d="M130 47 L135.4 58.2 L147.8 59.9 L138.8 68.5 L141 80.8 L130 74.9 L119 80.8 L121.2 68.5 L112.2 59.9 L124.6 58.2 Z"
                      fill="url(#trophyStar)"
                      stroke="#92400e"
                      strokeWidth="1.4"
                      strokeLinejoin="round"
                    />
                  </svg>

                  {/* Sweeping metallic light beam passing across trophy every 3s */}
                  <motion.div
                    initial={{ x: "-140%" }}
                    animate={{ x: ["-140%", "220%"] }}
                    transition={{
                      duration: 0.95,
                      repeat: Infinity,
                      repeatDelay: 2.35,
                      ease: "easeInOut",
                    }}
                    className="pointer-events-none absolute inset-y-4 w-12 bg-gradient-to-r from-transparent via-white/55 to-transparent skew-x-[-24deg] blur-[2px]"
                  />
                </div>

                {/* Twinkling golden stars around the trophy */}
                <motion.span
                  animate={{ scale: [0.7, 1.35, 0.7], opacity: [0.5, 1, 0.5] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                  className="absolute top-2 right-12 sm:right-14 text-amber-200 text-lg leading-none drop-shadow-[0_0_8px_rgba(253,224,71,0.95)]"
                >
                  ✦
                </motion.span>
                <motion.span
                  animate={{ scale: [1.2, 0.6, 1.2], opacity: [1, 0.4, 1] }}
                  transition={{ duration: 2.1, repeat: Infinity, ease: "easeInOut", delay: 0.4 }}
                  className="absolute top-7 right-8 sm:right-10 text-yellow-300 text-xs leading-none drop-shadow-[0_0_6px_rgba(253,224,71,0.9)]"
                >
                  ✦
                </motion.span>
                <motion.span
                  animate={{ scale: [0.6, 1.25, 0.6], opacity: [0.4, 1, 0.4] }}
                  transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut", delay: 0.8 }}
                  className="absolute top-6 left-12 sm:left-14 text-amber-100 text-sm leading-none drop-shadow-[0_0_6px_rgba(254,240,138,0.9)]"
                >
                  ✦
                </motion.span>
              </motion.div>
            </div>

            {/* TOP GOLDEN BADGE */}
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 sm:gap-2 px-3.5 sm:px-5 py-1 rounded-full bg-[#091529]/90 border border-amber-300/60 shadow-[0_0_18px_rgba(250,204,21,0.28)] text-[10px] sm:text-xs font-black uppercase tracking-wider text-amber-300">
                <Trophy className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                <span>CONQUISTA INCRÍVEL DESBLOQUEADA</span>
                <Trophy className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              </span>
            </div>

            {/* BIG HEADLINE + MOTIVATIONAL TEXT */}
            <div className="mt-3 sm:mt-4 [@media(orientation:landscape)_and_(max-height:540px)]:mt-2 space-y-1.5">
              <h2
                id="goal-celebration-title"
                className="text-2xl sm:text-4xl [@media(orientation:landscape)_and_(max-height:540px)]:text-xl font-black italic uppercase tracking-tight leading-[1.06]"
              >
                <span className="block text-white drop-shadow-[0_4px_16px_rgba(255,255,255,0.28)]">
                  META DE LUCRO LÍQUIDO
                </span>
                <span className="block text-cyan-300 drop-shadow-[0_0_22px_rgba(34,211,238,0.75)] mt-0.5">
                  ALCANÇADA!
                </span>
              </h2>

              <p className="text-xs sm:text-sm [@media(orientation:landscape)_and_(max-height:540px)]:text-[11px] text-slate-200/90 max-w-md mx-auto leading-relaxed pt-0.5">
                Negócio próspero! Seu negócio superou a meta de lucro líquido
                planejada, com um desempenho acima do esperado.{" "}
                <BarChart3 className="inline-block h-3.5 w-3.5 text-fuchsia-400 align-text-bottom" />
              </p>
            </div>

            {/* INNER METRICS GLASS BOX (3 COLUMNS + PROGRESS BAR) */}
            <div className="mt-4 sm:mt-6 [@media(orientation:landscape)_and_(max-height:540px)]:mt-2.5 rounded-2xl bg-[#050e20]/80 border border-cyan-400/45 shadow-[inset_0_0_24px_rgba(34,211,238,0.08)] p-4 sm:p-5 [@media(orientation:landscape)_and_(max-height:540px)]:p-3 space-y-4 [@media(orientation:landscape)_and_(max-height:540px)]:space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 sm:divide-x divide-white/15 items-center">
                {/* Column 1: ALVO ESCOLHIDO */}
                <div className="sm:pr-5 text-left sm:pl-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Target className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-fuchsia-400 shrink-0" />
                    <span className="truncate">Alvo Escolhido</span>
                  </div>
                  <strong className="block mt-1 text-lg sm:text-2xl [@media(orientation:landscape)_and_(max-height:540px)]:text-base font-black text-white tabular-nums tracking-tight truncate">
                    {formatBRL(safeGoal)}
                  </strong>
                </div>

                {/* Column 2: LUCRO LÍQUIDO REAL (animated count-up) */}
                <div className="pt-3 sm:pt-0 sm:px-5 border-t sm:border-t-0 border-white/10 text-left min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-300">
                    <Coins className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-400 shrink-0" />
                    <span className="truncate">Lucro Líquido Real</span>
                  </div>
                  <strong className="block mt-1 text-lg sm:text-2xl [@media(orientation:landscape)_and_(max-height:540px)]:text-base font-black text-emerald-400 drop-shadow-[0_0_14px_rgba(52,211,153,0.55)] tabular-nums tracking-tight truncate">
                    {formatBRL(animatedProfit)}
                  </strong>
                </div>

                {/* Column 3: PASSOU DA META */}
                <div
                  className="pt-3 sm:pt-0 sm:pl-5 border-t sm:border-t-0 border-white/10 text-left min-w-0"
                  title={`Excedente além da meta: + ${formatBRL(safeExceeded)}`}
                >
                  <div className="flex items-center gap-1.5 text-[10px] sm:text-xs font-bold uppercase tracking-wider text-amber-200/95">
                    <Flame className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-400 shrink-0" />
                    <span className="truncate">Passou da Meta</span>
                  </div>
                  <strong className="block mt-1 text-lg sm:text-2xl [@media(orientation:landscape)_and_(max-height:540px)]:text-base font-black bg-gradient-to-r from-amber-300 via-yellow-300 to-cyan-300 bg-clip-text text-transparent drop-shadow-[0_0_14px_rgba(251,191,36,0.5)] tabular-nums tracking-tight truncate">
                    + {formatBRL(animatedExceeded)}
                  </strong>
                </div>
              </div>

              {/* Divider + Performance Progress Bar */}
              <div className="pt-3 [@media(orientation:landscape)_and_(max-height:540px)]:pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-slate-200 truncate">
                    Performance de Lucro Líquido
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/70 text-emerald-300 text-xs sm:text-sm font-black tabular-nums shadow-[0_0_12px_rgba(52,211,153,0.35)] shrink-0">
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span>{animatedPercent}%</span>
                  </span>
                </div>

                <div className="h-3.5 sm:h-4 w-full rounded-full bg-[#0a162c] border border-cyan-400/25 p-0.5 overflow-hidden">
                  <motion.div
                    initial={{ width: "0%" }}
                    animate={{ width: `${displayBarWidth}%` }}
                    transition={{ duration: 1.4, ease: [0.16, 1, 0.3, 1] }}
                    className="relative h-full rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-amber-300 shadow-[0_0_18px_rgba(34,211,238,0.65)] overflow-hidden"
                  >
                    <motion.div
                      initial={{ x: "-100%" }}
                      animate={{ x: ["-100%", "220%"] }}
                      transition={{
                        duration: 1.4,
                        repeat: Infinity,
                        repeatDelay: 1.6,
                        ease: "easeInOut",
                      }}
                      className="absolute inset-y-0 w-16 bg-gradient-to-r from-transparent via-white/55 to-transparent skew-x-[-20deg]"
                    />
                  </motion.div>
                </div>
              </div>
            </div>

            {/* WIDE NEON MAGENTA-TO-PURPLE CTA BUTTON WITH SWEEPING LIGHT REFLECTION */}
            <div className="mt-5 sm:mt-6 [@media(orientation:landscape)_and_(max-height:540px)]:mt-3">
              <button
                type="button"
                onClick={onClose}
                className="group relative w-full overflow-hidden rounded-2xl p-[1.5px] bg-gradient-to-r from-pink-300 via-fuchsia-300 to-purple-300 shadow-[0_0_32px_rgba(236,72,153,0.6),0_10px_28px_rgba(0,0,0,0.5)] hover:shadow-[0_0_44px_rgba(236,72,153,0.85)] hover:scale-[1.015] active:scale-[0.985] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-300"
              >
                <div className="relative w-full rounded-[14.5px] bg-gradient-to-r from-[#ec00b8] via-[#c026d3] to-[#7c3aed] group-hover:brightness-110 py-3.5 sm:py-4 [@media(orientation:landscape)_and_(max-height:540px)]:py-2.5 px-5 flex items-center justify-center gap-2.5 transition-all overflow-hidden">
                  {/* Periodic light reflection sweep */}
                  <motion.span
                    aria-hidden="true"
                    initial={{ x: "-150%" }}
                    animate={{ x: ["-150%", "260%"] }}
                    transition={{
                      duration: 1.05,
                      repeat: Infinity,
                      repeatDelay: 2.4,
                      ease: "easeInOut",
                    }}
                    className="pointer-events-none absolute inset-y-0 w-24 bg-gradient-to-r from-transparent via-white/35 to-transparent skew-x-[-25deg]"
                  />

                  <ArrowRight className="relative z-10 h-5 w-5 text-white shrink-0 group-hover:translate-x-1 transition-transform" />
                  <span className="relative z-10 text-xs sm:text-base font-black uppercase tracking-wider text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.3)] truncate">
                    SENSACIONAL! CONTINUAR VENDENDO
                  </span>
                </div>
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
