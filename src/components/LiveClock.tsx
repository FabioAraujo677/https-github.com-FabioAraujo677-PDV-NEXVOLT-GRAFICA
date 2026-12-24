import React from "react";
import { Calendar } from "lucide-react";

/**
 * Isolated digital clock component wrapped in React.memo.
 * Ticks every 1 second strictly inside this leaf node so the rest of the
 * Header, navigation, financial cards, and active tabs NEVER re-render on each second.
 */
export const LiveClock = React.memo(function LiveClock() {
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hours = now.getHours().toString().padStart(2, "0");
  const minutes = now.getMinutes().toString().padStart(2, "0");
  const seconds = now.getSeconds().toString().padStart(2, "0");
  const formattedWeekday = now.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "").toUpperCase();
  const formattedDay = now.toLocaleDateString("pt-BR", { day: "2-digit" });
  const formattedMonth = now.toLocaleDateString("pt-BR", { month: "long" });

  return (
    <div className="flex flex-wrap items-center gap-1.5 md:gap-2.5 select-none">
      {/* Relógio Digital Maior e Futurista */}
      <div className="relative group">
        <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-500 via-emerald-400 to-brand-magenta rounded-xl blur-[3px] opacity-45 group-hover:opacity-75 transition duration-500" />

        <div className="relative flex items-center gap-1.5 md:gap-2 px-2 py-1 md:px-3 md:py-1.5 bg-slate-950/90 border border-cyan-500/40 rounded-xl shadow-[0_0_15px_rgba(6,182,212,0.2)] backdrop-blur-md">
          <div className="flex items-center font-mono font-black tracking-tight">
            {/* Horas */}
            <span className="text-sm md:text-2xl text-cyan-300 drop-shadow-[0_0_10px_rgba(6,182,212,0.85)]">
              {hours}
            </span>

            {/* Dois Pontos Neon */}
            <span className="text-xs md:text-xl text-brand-magenta animate-pulse px-0.5 pb-0.5 drop-shadow-[0_0_8px_rgba(236,72,153,0.9)]">
              :
            </span>

            {/* Minutos */}
            <span className="text-sm md:text-2xl text-cyan-300 drop-shadow-[0_0_10px_rgba(6,182,212,0.85)]">
              {minutes}
            </span>

            {/* Dois Pontos Neon */}
            <span className="text-xs md:text-lg text-brand-magenta animate-pulse px-0.5 pb-0.5 drop-shadow-[0_0_8px_rgba(236,72,153,0.9)]">
              :
            </span>

            {/* Segundos */}
            <span className="text-xs md:text-xl text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.85)] font-bold">
              {seconds}
            </span>
          </div>

          <div className="h-5 w-px bg-slate-800 mx-0.5 hidden md:block" />

          {/* Indicador Pulsante Futurista */}
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
          </span>
        </div>
      </div>

      {/* Data na Sequência */}
      <div className="flex items-center gap-1.5 md:gap-2 px-2 py-1 md:px-3 md:py-1.5 bg-slate-950/85 border border-slate-800/80 hover:border-brand-magenta/40 rounded-xl text-slate-200 text-[11px] md:text-xs shadow-inner transition-colors max-w-full min-w-0">
        <Calendar className="h-3.5 w-3.5 md:h-4 md:w-4 text-brand-magenta shrink-0" />
        <span className="px-1.5 py-0.5 rounded bg-brand-magenta/15 text-brand-magenta font-mono font-black text-[9px] uppercase border border-brand-magenta/30 shrink-0">
          {formattedWeekday}
        </span>
        <span className="font-semibold text-slate-100 capitalize truncate">
          {formattedDay} de {formattedMonth}
        </span>
      </div>
    </div>
  );
});
