import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BadgeDollarSign,
  Bell,
  CheckCircle2,
  FileCheck2,
  Info,
  Sparkles,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import type { GlobalToastItem, ToastVariant } from "../utils/globalFeedback";

interface GlobalToastContainerProps {
  toasts: GlobalToastItem[];
  onDismiss: (id: string) => void;
}

interface VariantStyle {
  label: string;
  cardClass: string;
  glowBg: string;
  iconBoxClass: string;
  badgeClass: string;
  barClass: string;
  amountClass: string;
  shake: boolean;
  icon: React.ReactNode;
}

function getVariantStyle(variant: ToastVariant): VariantStyle {
  switch (variant) {
    case "sale":
      return {
        label: "Venda / Recebimento",
        cardClass:
          "border-emerald-400/70 shadow-[0_10px_35px_rgba(16,185,129,0.32),0_0_18px_rgba(52,211,153,0.22)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(16,185,129,0.34), transparent 62%)",
        iconBoxClass:
          "bg-emerald-500/20 border-emerald-400/60 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.45)]",
        badgeClass: "text-emerald-300",
        barClass:
          "bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-500 shadow-[0_0_10px_rgba(52,211,153,0.8)]",
        amountClass:
          "bg-emerald-500/20 border-emerald-400/50 text-emerald-200",
        shake: false,
        icon: <BadgeDollarSign className="h-5 w-5" />,
      };

    case "quote":
      return {
        label: "Orçamento / PDF",
        cardClass:
          "border-cyan-400/70 shadow-[0_10px_35px_rgba(6,182,212,0.32),0_0_18px_rgba(34,211,238,0.22)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(6,182,212,0.34), transparent 62%)",
        iconBoxClass:
          "bg-cyan-500/20 border-cyan-400/60 text-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.45)]",
        badgeClass: "text-cyan-300",
        barClass:
          "bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500 shadow-[0_0_10px_rgba(34,211,238,0.8)]",
        amountClass: "bg-cyan-500/20 border-cyan-400/50 text-cyan-200",
        shake: false,
        icon: <FileCheck2 className="h-5 w-5" />,
      };

    case "register":
      return {
        label: "Cadastro Salvo",
        cardClass:
          "border-teal-400/65 shadow-[0_10px_32px_rgba(20,184,166,0.28),0_0_16px_rgba(45,212,191,0.2)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(20,184,166,0.3), transparent 62%)",
        iconBoxClass:
          "bg-teal-500/20 border-teal-400/55 text-teal-300 shadow-[0_0_12px_rgba(45,212,191,0.4)]",
        badgeClass: "text-teal-300",
        barClass:
          "bg-gradient-to-r from-teal-400 via-emerald-300 to-cyan-400 shadow-[0_0_10px_rgba(45,212,191,0.75)]",
        amountClass: "bg-teal-500/20 border-teal-400/50 text-teal-200",
        shake: false,
        icon: <CheckCircle2 className="h-5 w-5" />,
      };

    case "status":
      return {
        label: "Status Atualizado",
        cardClass:
          "border-violet-400/70 shadow-[0_10px_35px_rgba(139,92,246,0.32),0_0_18px_rgba(192,132,252,0.22)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(139,92,246,0.34), transparent 62%)",
        iconBoxClass:
          "bg-violet-500/20 border-violet-400/60 text-violet-300 shadow-[0_0_14px_rgba(139,92,246,0.45)]",
        badgeClass: "text-violet-300",
        barClass:
          "bg-gradient-to-r from-fuchsia-400 via-violet-400 to-cyan-400 shadow-[0_0_10px_rgba(167,139,250,0.8)]",
        amountClass: "bg-violet-500/20 border-violet-400/50 text-violet-200",
        shake: false,
        icon: <Sparkles className="h-5 w-5" />,
      };

    case "deleted":
      return {
        label: "Item Excluído",
        cardClass:
          "border-amber-400/70 shadow-[0_10px_35px_rgba(245,158,11,0.3),0_0_18px_rgba(251,146,60,0.22)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(245,158,11,0.34), transparent 62%)",
        iconBoxClass:
          "bg-amber-500/20 border-amber-400/60 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.45)]",
        badgeClass: "text-amber-300",
        barClass:
          "bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 shadow-[0_0_10px_rgba(251,146,60,0.8)]",
        amountClass: "bg-amber-500/20 border-amber-400/50 text-amber-200",
        shake: false,
        icon: <Trash2 className="h-5 w-5" />,
      };

    case "error":
    case "warning":
      return {
        label: variant === "error" ? "Atenção / Alerta" : "Campo / Aviso",
        cardClass:
          "border-rose-500/80 shadow-[0_10px_38px_rgba(244,63,94,0.38),0_0_20px_rgba(239,68,68,0.26)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(244,63,94,0.38), transparent 62%)",
        iconBoxClass:
          "bg-rose-500/20 border-rose-400/65 text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.5)]",
        badgeClass: "text-rose-300",
        barClass:
          "bg-gradient-to-r from-rose-500 via-red-400 to-orange-400 shadow-[0_0_10px_rgba(244,63,94,0.85)]",
        amountClass: "bg-rose-500/20 border-rose-400/50 text-rose-200",
        shake: true,
        icon: <AlertTriangle className="h-5 w-5" />,
      };

    case "goal":
      return {
        label: "Meta Alcançada",
        cardClass:
          "border-yellow-400/80 shadow-[0_10px_38px_rgba(234,179,8,0.34),0_0_20px_rgba(16,185,129,0.24)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(250,204,21,0.32), transparent 62%)",
        iconBoxClass:
          "bg-yellow-500/20 border-yellow-400/65 text-yellow-300 shadow-[0_0_14px_rgba(250,204,21,0.5)]",
        badgeClass: "text-yellow-300",
        barClass:
          "bg-gradient-to-r from-yellow-300 via-emerald-400 to-cyan-400 shadow-[0_0_10px_rgba(250,204,21,0.85)]",
        amountClass: "bg-yellow-500/20 border-yellow-400/50 text-yellow-200",
        shake: false,
        icon: <Trophy className="h-5 w-5" />,
      };

    case "reminder":
      return {
        label: "Lembrete",
        cardClass:
          "border-amber-400/75 shadow-[0_10px_35px_rgba(245,158,11,0.35),0_0_18px_rgba(251,191,36,0.24)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(251,191,36,0.34), transparent 62%)",
        iconBoxClass:
          "bg-amber-500/20 border-amber-400/60 text-amber-300 animate-bounce",
        badgeClass: "text-amber-300",
        barClass:
          "bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-400 shadow-[0_0_10px_rgba(251,191,36,0.85)]",
        amountClass: "bg-amber-500/20 border-amber-400/50 text-amber-200",
        shake: false,
        icon: <Bell className="h-5 w-5" />,
      };

    case "info":
    default:
      return {
        label: "Notificação",
        cardClass:
          "border-sky-400/60 shadow-[0_10px_32px_rgba(14,165,233,0.25),0_0_14px_rgba(56,189,248,0.18)]",
        glowBg:
          "radial-gradient(circle at 0% 0%, rgba(14,165,233,0.28), transparent 62%)",
        iconBoxClass:
          "bg-sky-500/20 border-sky-400/50 text-sky-300 shadow-[0_0_12px_rgba(56,189,248,0.35)]",
        badgeClass: "text-sky-300",
        barClass:
          "bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400 shadow-[0_0_10px_rgba(56,189,248,0.75)]",
        amountClass: "bg-sky-500/20 border-sky-400/50 text-sky-200",
        shake: false,
        icon: <Info className="h-5 w-5" />,
      };
  }
}

interface ToastCardProps {
  toast: GlobalToastItem;
  onDismiss: (id: string) => void;
}

function ToastCard({ toast, onDismiss }: ToastCardProps) {
  const style = getVariantStyle(toast.variant);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(100);
  const remainingRef = useRef(toast.duration);
  const lastTickRef = useRef(Date.now());

  useEffect(() => {
    if (paused) return;
    lastTickRef.current = Date.now();
    const interval = window.setInterval(() => {
      const now = Date.now();
      const elapsed = now - lastTickRef.current;
      lastTickRef.current = now;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      const pct = (remainingRef.current / toast.duration) * 100;
      setProgress(pct);
      if (remainingRef.current <= 0) {
        window.clearInterval(interval);
        onDismiss(toast.id);
      }
    }, 40);
    return () => window.clearInterval(interval);
  }, [paused, toast.duration, toast.id, onDismiss]);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -22, scale: 0.92 }}
      animate={
        style.shake
          ? {
              opacity: 1,
              y: 0,
              scale: 1,
              x: [0, -10, 10, -7, 7, -3, 3, 0],
              transition: {
                opacity: { duration: 0.18 },
                y: { type: "spring", stiffness: 420, damping: 28 },
                scale: { duration: 0.18 },
                x: { duration: 0.45, ease: "easeInOut" },
              },
            }
          : {
              opacity: 1,
              y: 0,
              scale: 1,
              x: 0,
              transition: { type: "spring", stiffness: 380, damping: 26 },
            }
      }
      exit={{ opacity: 0, x: 48, scale: 0.9, transition: { duration: 0.2 } }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={`pointer-events-auto relative overflow-hidden rounded-2xl border bg-[#070d1a]/92 backdrop-blur-xl select-none ${style.cardClass}`}
    >
      {/* Subtle radial neon glow in top-left corner */}
      <div
        className="pointer-events-none absolute inset-0 opacity-90"
        style={{ background: style.glowBg }}
      />

      <div className="relative flex items-start gap-3 p-3.5 pr-3">
        {/* Animated Icon Box */}
        <motion.div
          initial={{ scale: 0.5, rotate: style.shake ? -12 : -22 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 460, damping: 18, delay: 0.04 }}
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${style.iconBoxClass}`}
        >
          {style.icon}
        </motion.div>

        {/* Body */}
        <div className="min-w-0 flex-1 font-sans">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[10px] font-black uppercase tracking-[0.14em] leading-none ${style.badgeClass}`}
            >
              {toast.title || style.label}
            </span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Fechar notificação"
              className="rounded-lg p-1 text-[#94a3b8] hover:text-[#f8fafc] hover:bg-white/10 transition-colors cursor-pointer -mt-1 -mr-1 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-1 text-[12px] leading-snug font-semibold text-[#f1f5f9] break-words">
            {toast.message}
          </p>

          {toast.amountLabel && (
            <motion.div
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.08, type: "spring", stiffness: 360, damping: 20 }}
              className={`mt-1.5 inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[11px] font-black tracking-tight ${style.amountClass}`}
            >
              <span>{toast.amountLabel}</span>
            </motion.div>
          )}
        </div>
      </div>

      {/* Regressive Progress Bar */}
      <div className="relative h-1 w-full bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-[width] duration-75 ease-linear ${style.barClass}`}
          style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
        />
      </div>
    </motion.div>
  );
}

export function GlobalToastContainer({
  toasts,
  onDismiss,
}: GlobalToastContainerProps) {
  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-3 left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-md md:top-5 md:right-5 md:left-auto md:translate-x-0 md:w-[390px] z-[99999] flex flex-col gap-2.5 pointer-events-none"
    >
      <AnimatePresence mode="popLayout">
        {(Array.isArray(toasts) ? toasts : []).map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={onDismiss} />
        ))}
      </AnimatePresence>
    </div>
  );
}
