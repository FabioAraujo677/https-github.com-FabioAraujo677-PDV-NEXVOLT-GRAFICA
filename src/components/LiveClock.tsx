import React from "react";
import { Calendar, Clock } from "lucide-react";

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
  const formattedDay = now.toLocaleDateString("pt-BR", { day: "2-digit" });
  const formattedMonth = now
    .toLocaleDateString("pt-BR", { month: "long" })
    .toUpperCase();

  return (
    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 select-none w-full">
      <div className="flex items-center gap-2">
        <Clock className="h-5 w-5 text-cyan-300 shrink-0" />
        <div className="flex items-baseline font-mono font-black tracking-tight tabular-nums leading-none">
          <span className="text-2xl sm:text-[28px] text-white">
            {hours}:{minutes}
          </span>
          <span className="text-2xl sm:text-[28px] text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.7)]">
            :{seconds}
          </span>
        </div>
      </div>

      <div className="h-5 w-px bg-cyan-500/30 hidden xs:block" aria-hidden="true" />

      <div className="flex items-center gap-1.5 text-slate-100 min-w-0">
        <Calendar className="h-4 w-4 text-cyan-300 shrink-0" />
        <span className="text-xs sm:text-sm font-extrabold tracking-wide uppercase whitespace-nowrap">
          {formattedDay} DE {formattedMonth}
        </span>
      </div>
    </div>
  );
});
