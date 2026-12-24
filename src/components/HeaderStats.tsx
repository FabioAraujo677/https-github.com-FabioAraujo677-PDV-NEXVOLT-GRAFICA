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
 * Isolated top 4 clickable financial cards (Receitas, Despesas, Lucro, Meta)
 * with deep 3D gradients, subtle diagonal sheen, and neon borders.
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
    <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 w-full min-w-0">
      {/* 1. RECEITAS HOJE — Degradê verde-esmeralda escuro + borda verde neon */}
      <button
        type="button"
        onClick={onRevenueClick}
        title="Abrir Painel de Vendas filtrado neste período"
        className="group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 px-3.5 py-2.5 bg-gradient-to-br from-emerald-950/90 via-[#071612] to-slate-950 border border-emerald-500/50 hover:border-emerald-400 rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(16,185,129,0.14),inset_0_1px_0_rgba(52,211,153,0.18)] hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(16,185,129,0.14)_0%,transparent_45%,rgba(16,185,129,0.06)_100%)]"
        />
        <div className="relative h-9 w-9 xl:h-10 xl:w-10 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.3)] shrink-0">
          <TrendingUp className="h-4 w-4 xl:h-5 xl:w-5" />
        </div>
        <div className="relative leading-tight min-w-0 flex-1">
          <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-emerald-300/95 block whitespace-nowrap truncate">
            {resolvedRevenueLabel}
          </span>
          <span className="text-lg sm:text-xl font-mono font-black text-emerald-300 tabular-nums block truncate drop-shadow-[0_1px_8px_rgba(16,185,129,0.28)]">
            {hideMetaValues
              ? "R$ ••••••"
              : `R$ ${effectiveTodayRevenue.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </span>
          <span className="text-[9px] font-mono text-emerald-200/65 block whitespace-nowrap truncate">
            Ver vendas do período
          </span>
        </div>
      </button>

      {/* 2. DESPESAS HOJE — Degradê vinho/carmim escuro + borda rosa/vermelha neon */}
      <button
        type="button"
        onClick={onExpenseClick}
        title="Abrir aba Despesas filtrada neste período"
        className="group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 px-3.5 py-2.5 bg-gradient-to-br from-rose-950/90 via-[#1a0a12] to-slate-950 border border-rose-500/50 hover:border-rose-400 rounded-2xl shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(244,63,94,0.14),inset_0_1px_0_rgba(251,113,133,0.18)] hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-rose-400/60"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(244,63,94,0.14)_0%,transparent_45%,rgba(244,63,94,0.06)_100%)]"
        />
        <div className="relative h-9 w-9 xl:h-10 xl:w-10 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.3)] shrink-0">
          <TrendingDown className="h-4 w-4 xl:h-5 xl:w-5" />
        </div>
        <div className="relative leading-tight min-w-0 flex-1">
          <span className="text-[10px] font-mono font-extrabold uppercase tracking-wider text-rose-300/95 block whitespace-nowrap truncate">
            {resolvedExpenseLabel}
          </span>
          <span className="text-lg sm:text-xl font-mono font-black text-rose-300 tabular-nums block truncate drop-shadow-[0_1px_8px_rgba(244,63,94,0.28)]">
            {hideMetaValues
              ? "R$ ••••••"
              : `R$ ${effectiveTodayExpense.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </span>
          <span className="text-[9px] font-mono text-rose-200/65 block whitespace-nowrap truncate">
            Custos + despesas manuais
          </span>
        </div>
      </button>

      {/* 3. LUCRO HOJE — Degradê azul-marinho escuro + borda azul/ciano neon */}
      <button
        type="button"
        onClick={onProfitClick}
        title="Abrir aba Relatórios (Demonstrativo Financeiro)"
        className={`group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 px-3.5 py-2.5 bg-gradient-to-br rounded-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
          isOperacionalNegative
            ? "from-rose-950/90 via-[#1b0a12] to-slate-950 border border-rose-500/60 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_18px_rgba(244,63,94,0.2),inset_0_1px_0_rgba(251,113,133,0.18)] hover:border-rose-400 focus:ring-rose-400/60"
            : hasExceededMeta
              ? "from-blue-950/90 via-[#071928] to-slate-950 border border-cyan-400/70 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_20px_rgba(34,211,238,0.24),inset_0_1px_0_rgba(56,189,248,0.22)] hover:border-cyan-300 focus:ring-cyan-400/60"
              : "from-blue-950/90 via-[#081326] to-slate-950 border border-cyan-500/50 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(6,182,212,0.14),inset_0_1px_0_rgba(34,211,238,0.18)] hover:border-cyan-400 focus:ring-cyan-400/60"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(6,182,212,0.14)_0%,transparent_45%,rgba(59,130,246,0.08)_100%)]"
        />
        <div
          className={`relative h-9 w-9 xl:h-10 xl:w-10 rounded-xl border flex items-center justify-center shrink-0 ${
            isOperacionalNegative
              ? "bg-rose-500/20 border-rose-400/50 text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.3)]"
              : hasExceededMeta
                ? "bg-emerald-500/20 border-emerald-400/55 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.32)]"
                : "bg-cyan-500/20 border-cyan-400/50 text-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.3)]"
          }`}
        >
          <Wallet className="h-4 w-4 xl:h-5 xl:w-5" />
        </div>
        <div className="relative leading-tight min-w-0 flex-1">
          <span
            className={`text-[10px] font-mono font-extrabold uppercase tracking-wider block whitespace-nowrap truncate ${
              isOperacionalNegative
                ? "text-rose-300"
                : hasExceededMeta
                  ? "text-emerald-300"
                  : "text-cyan-300/95"
            }`}
          >
            {resolvedProfitLabel}
          </span>
          <span
            className={`text-lg sm:text-xl font-mono font-black tabular-nums block truncate ${
              isOperacionalNegative
                ? "text-rose-400"
                : hasExceededMeta
                  ? "text-emerald-300 drop-shadow-[0_0_10px_rgba(16,185,129,0.55)]"
                  : "text-cyan-200 drop-shadow-[0_1px_8px_rgba(34,211,238,0.28)]"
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
              className={`text-[9px] font-mono font-semibold block whitespace-nowrap truncate ${
                isOperacionalNegative
                  ? "text-rose-300/80"
                  : hasExceededMeta
                    ? "text-emerald-300/80"
                    : "text-sky-200/65"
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

      {/* 4. META DO DIA — Degradê roxo-índigo escuro + borda roxa/violeta neon + barra rosa-roxo */}
      <button
        type="button"
        onClick={onGoalClick}
        title="Abrir aba Gastos & Meta (configurar meta diária fixa)"
        className={`group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 px-3.5 py-2.5 bg-gradient-to-br rounded-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
          isGoalReached
            ? "from-purple-950/90 via-[#150c2b] to-slate-950 border border-emerald-400/70 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_20px_rgba(52,211,153,0.24),inset_0_1px_0_rgba(52,211,153,0.22)] hover:border-emerald-300 focus:ring-emerald-400/60"
            : "from-purple-950/90 via-[#140a26] to-slate-950 border border-purple-500/50 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(168,85,247,0.16),inset_0_1px_0_rgba(192,132,252,0.18)] hover:border-purple-400 focus:ring-purple-400/60"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(125deg,rgba(168,85,247,0.16)_0%,transparent_45%,rgba(236,72,153,0.08)_100%)]"
        />
        <div
          className={`relative h-9 w-9 xl:h-10 xl:w-10 rounded-xl border flex items-center justify-center shrink-0 ${
            isGoalReached
              ? "bg-emerald-500/20 border-emerald-400/50 text-amber-300 shadow-[0_0_14px_rgba(52,211,153,0.3)]"
              : "bg-purple-500/20 border-purple-400/50 text-purple-300 shadow-[0_0_14px_rgba(168,85,247,0.3)]"
          }`}
        >
          <Trophy className="h-4 w-4 xl:h-5 xl:w-5" />
        </div>
        <div className="relative leading-tight min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1 min-w-0">
            <span
              className={`text-[10px] font-mono font-extrabold uppercase tracking-wider whitespace-nowrap truncate ${
                isGoalReached ? "text-emerald-300" : "text-purple-300/95"
              }`}
            >
              {resolvedGoalLabel}
            </span>
            <span
              className={`text-[11px] font-mono font-black tabular-nums shrink-0 ${
                isGoalReached
                  ? "text-amber-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                  : "text-purple-200"
              }`}
            >
              {Math.max(0, Math.round(progressPercent))}%
            </span>
          </div>
          <span
            className={`text-sm sm:text-base font-mono font-black tabular-nums block truncate mt-0.5 ${
              isGoalReached ? "text-emerald-300" : "text-white"
            }`}
          >
            {hideMetaValues
              ? "R$ ••••••"
              : faltaParaMeta > 0
                ? `Falta R$ ${faltaParaMeta.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : "R$ 0,00 - Meta Batida!"}
          </span>
          <div className="w-full bg-slate-900/95 border border-purple-500/25 rounded-full h-1.5 mt-1 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isGoalReached
                  ? "bg-gradient-to-r from-emerald-400 via-lime-300 to-amber-300 shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                  : "bg-gradient-to-r from-pink-500 via-fuchsia-500 to-purple-500 shadow-[0_0_8px_rgba(236,72,153,0.5)]"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>
          {!hideMetaValues && (
            <span
              className={`text-[8.5px] font-mono font-bold block truncate mt-1 tabular-nums ${
                faltaParaMeta > 0
                  ? "text-purple-200/75"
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
