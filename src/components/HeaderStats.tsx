import React from "react";
import { TrendingDown, TrendingUp, Trophy, Wallet } from "lucide-react";

interface HeaderStatsProps {
  effectiveTodayRevenue: number;
  effectiveTodayExpense: number;
  resolvedRevenueLabel: string;
  resolvedExpenseLabel: string;
  resolvedProfitLabel: string;
  resolvedGoalLabel: string;
  hideMetaValues: boolean;
  isOperacionalNegative: boolean;
  hasExceededMeta: boolean;
  isAbatendoMetaFixa: boolean;
  isGoalReached: boolean;
  metaDiariaFixa: number;
  saldoOperacionalHoje: number;
  faltaParaMeta: number;
  progressPercent: number;
  lucroLiquidoReal: number;
  onRevenueClick: () => void;
  onExpenseClick: () => void;
  onProfitClick: () => void;
  onGoalClick: () => void;
}

/**
 * Isolated top 4 clickable financial cards (Receitas, Despesas, Lucro, Meta).
 * Wrapped in React.memo to preserve exact visual layout with zero redundant re-renders.
 */
export const HeaderStats = React.memo(function HeaderStats({
  effectiveTodayRevenue,
  effectiveTodayExpense,
  resolvedRevenueLabel,
  resolvedExpenseLabel,
  resolvedProfitLabel,
  resolvedGoalLabel,
  hideMetaValues,
  isOperacionalNegative,
  hasExceededMeta,
  isAbatendoMetaFixa,
  isGoalReached,
  metaDiariaFixa,
  saldoOperacionalHoje,
  faltaParaMeta,
  progressPercent,
  lucroLiquidoReal,
  onRevenueClick,
  onExpenseClick,
  onProfitClick,
  onGoalClick,
}: HeaderStatsProps) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2 w-full 2xl:w-auto 2xl:min-w-[680px] min-w-0">
      {/* Card 1 (Verde Esmeralda Neon): Receitas do Período -> Painel (Vendas) */}
      <button
        type="button"
        onClick={onRevenueClick}
        title="Abrir Painel de Vendas filtrado neste período"
        className="text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border border-emerald-400/50 rounded-2xl shadow-[0_0_18px_rgba(16,185,129,0.2)] hover:border-emerald-300 hover:bg-emerald-950/30 hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
      >
        <div className="h-7 w-7 xl:h-8 xl:w-8 rounded-xl bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.25)] shrink-0">
          <TrendingUp className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
        </div>
        <div className="leading-tight min-w-0 flex-1">
          <span className="text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300/90 block whitespace-nowrap truncate">
            {resolvedRevenueLabel}
          </span>
          <span className="text-sm md:text-base xl:text-[15px] font-mono font-black text-white tabular-nums block truncate">
            {hideMetaValues ? "R$ ••••••" : `R$ ${effectiveTodayRevenue.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </span>
          <span className="text-[8.5px] font-mono text-emerald-300/70 block whitespace-nowrap truncate">
            Ver vendas do período
          </span>
        </div>
      </button>

      {/* Card 2 (Magenta/Rosa Neon): Despesas do Período -> Aba Despesas */}
      <button
        type="button"
        onClick={onExpenseClick}
        title="Abrir aba Despesas filtrada neste período"
        className="text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border border-pink-500/50 rounded-2xl shadow-[0_0_18px_rgba(236,72,153,0.2)] hover:border-pink-300 hover:bg-pink-950/30 hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-pink-400/60"
      >
        <div className="h-7 w-7 xl:h-8 xl:w-8 rounded-xl bg-pink-500/20 border border-pink-400/45 flex items-center justify-center text-pink-300 shadow-[0_0_10px_rgba(236,72,153,0.25)] shrink-0">
          <TrendingDown className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
        </div>
        <div className="leading-tight min-w-0 flex-1">
          <span className="text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider text-pink-300/90 block whitespace-nowrap truncate">
            {resolvedExpenseLabel}
          </span>
          <span className="text-sm md:text-base xl:text-[15px] font-mono font-black text-white tabular-nums block truncate">
            {hideMetaValues ? "R$ ••••••" : `R$ ${effectiveTodayExpense.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </span>
          <span className="text-[8.5px] font-mono text-pink-300/70 block whitespace-nowrap truncate">
            Custos + despesas manuais
          </span>
        </div>
      </button>

      {/* Card 3 (Lucro Líquido Real após Meta Fixa): -> Aba Relatórios */}
      <button
        type="button"
        onClick={onProfitClick}
        title="Abrir aba Relatórios (Demonstrativo Financeiro)"
        className={`text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border rounded-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
          isOperacionalNegative
            ? "border-rose-500/60 shadow-[0_0_18px_rgba(244,63,94,0.25)] hover:border-rose-300 hover:bg-rose-950/30 focus:ring-rose-400/60"
            : hasExceededMeta
              ? "border-emerald-400/70 shadow-[0_0_20px_rgba(16,185,129,0.28)] hover:border-emerald-300 hover:bg-emerald-950/30 focus:ring-emerald-400/60"
              : "border-cyan-400/50 shadow-[0_0_18px_rgba(6,182,212,0.2)] hover:border-cyan-300 hover:bg-cyan-950/30 focus:ring-cyan-400/60"
        }`}
      >
        <div
          className={`h-7 w-7 xl:h-8 xl:w-8 rounded-xl border flex items-center justify-center shrink-0 ${
            isOperacionalNegative
              ? "bg-rose-500/20 border-rose-400/45 text-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.25)]"
              : hasExceededMeta
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                : "bg-cyan-500/20 border-cyan-400/45 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.25)]"
          }`}
        >
          <Wallet className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
        </div>
        <div className="leading-tight min-w-0 flex-1">
          <span
            className={`text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider block whitespace-nowrap truncate ${
              isOperacionalNegative
                ? "text-rose-400"
                : hasExceededMeta
                  ? "text-emerald-300"
                  : "text-cyan-300/90"
            }`}
          >
            {resolvedProfitLabel}
          </span>
          <span
            className={`text-sm md:text-base xl:text-[15px] font-mono font-black tabular-nums block truncate ${
              isOperacionalNegative
                ? "text-rose-400"
                : hasExceededMeta
                  ? "text-emerald-300 drop-shadow-[0_0_8px_rgba(16,185,129,0.65)]"
                  : "text-white"
            }`}
          >
            {hideMetaValues
              ? "R$ ••••••"
              : isOperacionalNegative
                ? `- R$ ${Math.abs(lucroLiquidoReal).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : `R$ ${lucroLiquidoReal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </span>
          {!hideMetaValues && (
            <span
              className={`text-[8.5px] xl:text-[9px] font-mono font-semibold block whitespace-nowrap truncate mt-0.5 ${
                isOperacionalNegative
                  ? "text-rose-300/85"
                  : hasExceededMeta
                    ? "text-emerald-300/85"
                    : "text-amber-300/85"
              }`}
            >
              {isOperacionalNegative
                ? "Prejuízo no período"
                : isAbatendoMetaFixa && metaDiariaFixa > 0
                  ? "Abatendo meta fixa"
                  : "Lucro livre após meta"}
            </span>
          )}
        </div>
      </button>

      {/* Card 4 (Meta do Período): -> Aba Gastos & Meta (3 valores claros) */}
      <button
        type="button"
        onClick={onGoalClick}
        title="Abrir aba Gastos & Meta (configurar meta diária fixa)"
        className={`text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border rounded-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
          isGoalReached
            ? "border-emerald-400/70 shadow-[0_0_20px_rgba(52,211,153,0.28)] hover:border-amber-300 hover:bg-emerald-950/25 focus:ring-emerald-400/60"
            : "border-violet-500/50 shadow-[0_0_18px_rgba(139,92,246,0.2)] hover:border-violet-300 hover:bg-violet-950/25 focus:ring-violet-400/60"
        }`}
      >
        <div
          className={`h-7 w-7 xl:h-8 xl:w-8 rounded-xl border flex items-center justify-center shrink-0 ${
            isGoalReached
              ? "bg-emerald-500/20 border-emerald-400/50 text-amber-300 shadow-[0_0_10px_rgba(52,211,153,0.3)]"
              : "bg-violet-500/20 border-violet-400/45 text-violet-300 shadow-[0_0_10px_rgba(139,92,246,0.25)]"
          }`}
        >
          <Trophy className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
        </div>
        <div className="leading-tight min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1 min-w-0">
            <span
              className={`text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider whitespace-nowrap truncate ${
                isGoalReached ? "text-emerald-300" : "text-violet-300/90"
              }`}
            >
              {resolvedGoalLabel}
            </span>
            <span
              className={`text-[9px] xl:text-[10px] font-mono font-black tabular-nums shrink-0 ${
                isGoalReached
                  ? "text-amber-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                  : "text-violet-300"
              }`}
            >
              {Math.max(0, Math.round(progressPercent))}%
            </span>
          </div>
          <span
            className={`text-xs md:text-[13px] xl:text-[14px] font-mono font-black tabular-nums block truncate ${
              isGoalReached ? "text-emerald-300" : "text-white"
            }`}
          >
            {hideMetaValues
              ? "R$ ••••••"
              : faltaParaMeta > 0
                ? `Falta R$ ${faltaParaMeta.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : "R$ 0,00 - Meta Batida!"}
          </span>
          <div className="w-full bg-slate-800/90 rounded-full h-1 mt-0.5 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isGoalReached
                  ? "bg-gradient-to-r from-emerald-400 via-lime-300 to-amber-300 shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                  : "bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
          {!hideMetaValues && (
            <span
              className={`text-[8px] xl:text-[8.5px] font-mono font-bold block truncate mt-0.5 tabular-nums ${
                faltaParaMeta > 0
                  ? "text-amber-200/95"
                  : "text-emerald-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.65)]"
              }`}
            >
              {`Meta: R$ ${metaDiariaFixa.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Sobra: ${saldoOperacionalHoje < 0 ? "-" : ""}R$ ${Math.abs(saldoOperacionalHoje).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          )}
        </div>
      </button>
    </div>
  );
});
