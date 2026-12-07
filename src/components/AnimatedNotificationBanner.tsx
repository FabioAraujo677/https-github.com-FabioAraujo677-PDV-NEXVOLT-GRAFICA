import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { BellRing, Clock, Sparkles, Trophy, X, AlarmClock } from "lucide-react";

export interface AnimatedBannerItem {
  id: string;
  lembreteId?: string;
  kind: "reminder" | "goal" | "test";
  title: string;
  message: string;
  time?: string;
}

interface AnimatedNotificationBannerProps {
  banners: AnimatedBannerItem[];
  onDismiss: (id: string) => void;
  onSnooze?: (banner: AnimatedBannerItem, minutes: number) => void;
}

export function AnimatedNotificationBanner({
  banners,
  onDismiss,
  onSnooze,
}: AnimatedNotificationBannerProps) {
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[10060] w-[calc(100%-1.5rem)] max-w-lg flex flex-col gap-2.5 pointer-events-none">
      <AnimatePresence mode="popLayout">
        {banners.map((banner) => {
          const isGoal = banner.kind === "goal";
          const isTest = banner.kind === "test";

          const borderGlow = isGoal
            ? "border-emerald-400/60 bg-gradient-to-r from-slate-950 via-emerald-950/90 to-slate-950 shadow-emerald-500/25"
            : isTest
            ? "border-cyan-400/60 bg-gradient-to-r from-slate-950 via-cyan-950/90 to-slate-950 shadow-cyan-500/25"
            : "border-amber-400/60 bg-gradient-to-r from-slate-950 via-amber-950/85 to-slate-950 shadow-amber-500/25";

          const iconBox = isGoal
            ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-300"
            : isTest
            ? "bg-cyan-500/20 border-cyan-400/40 text-cyan-300"
            : "bg-amber-500/20 border-amber-400/40 text-amber-300";

          const badgeLabel = isGoal
            ? "META DIÁRIA BATIDA"
            : isTest
            ? "TESTE DE NOTIFICAÇÃO"
            : "LEMBRETE PROGRAMADO";

          return (
            <motion.div
              key={banner.id}
              layout
              initial={{ opacity: 0, y: -28, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -24, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 360, damping: 26 }}
              className={`pointer-events-auto relative overflow-hidden rounded-2xl border p-4 shadow-2xl backdrop-blur-md ${borderGlow}`}
            >
              <div className="flex items-start gap-3">
                <div
                  className={`p-2.5 rounded-xl border shrink-0 animate-bounce ${iconBox}`}
                >
                  {isGoal ? (
                    <Trophy className="h-5 w-5" />
                  ) : isTest ? (
                    <Sparkles className="h-5 w-5" />
                  ) : (
                    <BellRing className="h-5 w-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-white/80 flex items-center gap-1.5">
                      <span>{badgeLabel}</span>
                      {banner.time && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-white/60">
                          <Clock className="h-3 w-3" />
                          {banner.time}
                        </span>
                      )}
                    </span>

                    <button
                      type="button"
                      onClick={() => onDismiss(banner.id)}
                      aria-label="Fechar aviso"
                      className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <h4 className="text-sm font-extrabold text-white leading-snug break-words">
                    {banner.title}
                  </h4>

                  {banner.message && (
                    <p className="text-xs text-slate-200/90 leading-relaxed break-words">
                      {banner.message}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => onDismiss(banner.id)}
                      className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold uppercase tracking-wide cursor-pointer transition-colors"
                    >
                      Entendido
                    </button>
                    {banner.kind === "reminder" && onSnooze && (
                      <button
                        type="button"
                        onClick={() => onSnooze(banner, 10)}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-200 text-[11px] font-bold uppercase tracking-wide flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <AlarmClock className="h-3.5 w-3.5" />
                        <span>Adiar 10 min</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
