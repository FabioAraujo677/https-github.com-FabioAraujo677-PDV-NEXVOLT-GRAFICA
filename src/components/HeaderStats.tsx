import React from "react";
import { PiggyBank, TrendingDown, Trophy, Wallet } from "lucide-react";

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

const formatBRLValue = (val: number) =>
  `R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * 4 cartões financeiros didáticos no topo (ordem sequencial esquerda -> direita):
 * 1. Entrou no Caixa -> 2. Saiu / Gastou -> 3. Cobrindo a Meta -> 4. Lucro Livre no Bolso.
 */
export const HeaderStats = React.memo(function HeaderStats({
  effectiveTodayRevenue,
  effectiveTodayExpense,
  hideMetaValues,
  metaDiariaFixa,
  onRevenueClick,
  onExpenseClick,
  onProfitClick,
  onGoalClick,
}: HeaderStatsProps) {
  const entrouNoCaixa = Number((Number(effectiveTodayRevenue) || 0).toFixed(2));
  const totalGastos = Number((Number(effectiveTodayExpense) || 0).toFixed(2));
  const saldoOperacional = Number((entrouNoCaixa - totalGastos).toFixed(2));
  const sobraOperacional = Number(Math.max(0, saldoOperacional).toFixed(2));
  const metaPeriodo = Number(Math.max(0, Number(metaDiariaFixa) || 0).toFixed(2));
  const falta = Number(Math.max(0, metaPeriodo - sobraOperacional).toFixed(2));

  const isNegative = saldoOperacional < 0;
  const metaBatida = metaPeriodo > 0 && sobraOperacional >= metaPeriodo;
  const excedenteLivre = Number(Math.max(0, sobraOperacional - metaPeriodo).toFixed(2));
  const pctBruto =
    metaPeriodo > 0
      ? (sobraOperacional / metaPeriodo) * 100
      : sobraOperacional > 0
        ? 100
        : 0;
  const pctExibido = Math.max(0, Math.min(100, Math.round(pctBruto)));

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 w-full min-w-0">
      {/* 1. ENTROU NO CAIXA (Verde Neon) */}
      <button
        type="button"
        onClick={onRevenueClick}
        title="Abrir Painel de Vendas filtrado neste período"
        className="group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 py-2.5 px-3.5 bg-gradient-to-br from-emerald-950/90 via-[#051812] to-[#060d0b] border border-emerald-500/60 hover:border-emerald-400 rounded-xl shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_16px_rgba(16,185,129,0.14)] hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
      >
        <div className="h-11 w-11 rounded-xl bg-emerald-500/15 border border-emerald-400/55 flex items-center justify-center text-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.22)] shrink-0">
          <Wallet className="h-5 w-5" />
        </div>
        <div className="border-l border-white/15 pl-3 leading-tight min-w-0 flex-1">
          <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-white/95 block whitespace-nowrap truncate">
            1. Entrou no Caixa
          </span>
          <span className="text-lg sm:text-[21px] font-black text-emerald-400 tabular-nums leading-tight block truncate mt-0.5">
            {hideMetaValues ? "R$ ••••••" : formatBRLValue(entrouNoCaixa)}
          </span>
          <span className="text-[11px] text-emerald-100/75 font-medium block truncate mt-0.5">
            Dinheiro real recebido
          </span>
        </div>
      </button>

      {/* 2. SAIU / GASTOU (Vermelho/Rosa Neon) */}
      <button
        type="button"
        onClick={onExpenseClick}
        title="Abrir aba Despesas filtrada neste período"
        className="group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 py-2.5 px-3.5 bg-gradient-to-br from-rose-950/90 via-[#1a0810] to-[#0d0609] border border-rose-500/60 hover:border-rose-400 rounded-xl shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_16px_rgba(244,63,94,0.14)] hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-rose-400/60"
      >
        <div className="h-11 w-11 rounded-xl bg-rose-500/15 border border-rose-400/55 flex items-center justify-center text-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.22)] shrink-0">
          <TrendingDown className="h-5 w-5" />
        </div>
        <div className="border-l border-white/15 pl-3 leading-tight min-w-0 flex-1">
          <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-white/95 block whitespace-nowrap truncate">
            2. Saiu / Gastou
          </span>
          <span className="text-lg sm:text-[21px] font-black text-rose-400 tabular-nums leading-tight block truncate mt-0.5">
            {hideMetaValues ? "R$ ••••••" : formatBRLValue(totalGastos)}
          </span>
          <span className="text-[11px] text-rose-100/75 font-medium block truncate mt-0.5">
            Materiais + despesas
          </span>
        </div>
      </button>

      {/* 3. COBRINDO A META (X%) (Roxo/Âmbar Neon) */}
      <button
        type="button"
        onClick={onGoalClick}
        title="Abrir aba Gastos & Meta (configurar contas fixas e meta)"
        className={`group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 py-2.5 px-3.5 bg-gradient-to-br rounded-xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
          metaBatida
            ? "from-purple-950/90 via-[#1b0e2e] to-[#0d0716] border border-amber-400/75 shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_18px_rgba(251,191,36,0.2)] hover:border-amber-300 focus:ring-amber-400/60"
            : "from-purple-950/90 via-[#150a26] to-[#0a0612] border border-purple-500/60 shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_16px_rgba(168,85,247,0.16)] hover:border-purple-400 focus:ring-purple-400/60"
        }`}
      >
        <div
          className={`relative h-11 w-11 rounded-xl border flex items-center justify-center shrink-0 ${
            metaBatida
              ? "bg-amber-500/15 border-amber-400/60 text-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.28)]"
              : "bg-purple-500/15 border-purple-400/55 text-purple-300 shadow-[0_0_12px_rgba(168,85,247,0.22)]"
          }`}
        >
          <Trophy className="h-5 w-5" />
          <span
            className={`absolute -bottom-1.5 -right-1.5 px-1 py-[1px] rounded text-[9px] font-black tabular-nums border ${
              metaBatida
                ? "bg-[#221406] border-amber-400/70 text-amber-300"
                : "bg-[#160b29] border-purple-400/65 text-purple-200"
            }`}
          >
            {pctExibido}%
          </span>
        </div>

        <div className="border-l border-white/15 pl-3 leading-tight min-w-0 flex-1">
          <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-white/95 block whitespace-nowrap truncate">
            3. Cobrindo a Meta ({pctExibido}%)
          </span>

          {hideMetaValues ? (
            <span className="text-lg sm:text-[21px] font-black text-white tabular-nums leading-tight block truncate mt-0.5">
              R$ ••••••
            </span>
          ) : metaBatida ? (
            <span className="text-base sm:text-lg font-black text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.4)] tabular-nums leading-tight block truncate mt-0.5">
              META BATIDA! (100%)
            </span>
          ) : (
            <div className="flex items-baseline gap-1 mt-0.5 min-w-0 truncate">
              <span className="text-lg sm:text-[20px] font-black text-white tabular-nums leading-tight shrink-0">
                {formatBRLValue(sobraOperacional)}
              </span>
              <span className="text-xs sm:text-sm font-bold text-slate-300/80 tabular-nums truncate">
                / {formatBRLValue(metaPeriodo)}
              </span>
            </div>
          )}

          <span
            className={`text-[11px] font-medium block truncate mt-0.5 ${
              metaBatida ? "text-amber-200/90" : "text-purple-100/80"
            }`}
          >
            {hideMetaValues
              ? "Valor oculto"
              : metaBatida
                ? `Meta de ${formatBRLValue(metaPeriodo)} quitada!`
                : metaPeriodo > 0
                  ? `Falta ${formatBRLValue(falta)} p/ pagar a meta`
                  : "Defina a meta em Gastos & Meta"}
          </span>

          <div className="w-full bg-slate-900/95 border border-purple-500/35 rounded-full h-1.5 mt-1 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                metaBatida
                  ? "bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 shadow-[0_0_10px_rgba(251,191,36,0.8)]"
                  : "bg-gradient-to-r from-purple-500 via-fuchsia-500 to-pink-500 shadow-[0_0_8px_rgba(168,85,247,0.55)]"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, pctBruto))}%` }}
            />
          </div>
        </div>
      </button>

      {/* 4. LUCRO LIVRE NO BOLSO (Ciano/Azul Neon ou Verde/Ciano quando acima da meta) */}
      <button
        type="button"
        onClick={onProfitClick}
        title="Abrir aba Relatórios (Demonstrativo Financeiro)"
        className={`group relative overflow-hidden text-left cursor-pointer flex items-center gap-3 py-2.5 px-3.5 bg-gradient-to-br rounded-xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
          isNegative
            ? "from-rose-950/90 via-[#1b0a12] to-[#0d0609] border border-rose-500/65 shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_16px_rgba(244,63,94,0.16)] hover:border-rose-400 focus:ring-rose-400/60"
            : sobraOperacional > metaPeriodo
              ? "from-cyan-950/90 via-[#061e2b] to-[#050f16] border border-emerald-400/75 shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_18px_rgba(52,211,153,0.22)] hover:border-cyan-300 focus:ring-emerald-400/60"
              : "from-cyan-950/85 via-[#071622] to-[#050b12] border border-cyan-500/60 shadow-[0_6px_18px_rgba(0,0,0,0.45),0_0_16px_rgba(6,182,212,0.14)] hover:border-cyan-400 focus:ring-cyan-400/60"
        }`}
      >
        <div
          className={`h-11 w-11 rounded-xl border flex items-center justify-center shrink-0 ${
            isNegative
              ? "bg-rose-500/15 border-rose-400/55 text-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.22)]"
              : sobraOperacional > metaPeriodo
                ? "bg-emerald-500/15 border-emerald-400/60 text-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.28)]"
                : "bg-cyan-500/15 border-cyan-400/55 text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.22)]"
          }`}
        >
          <PiggyBank className="h-5 w-5" />
        </div>
        <div className="border-l border-white/15 pl-3 leading-tight min-w-0 flex-1">
          <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-white/95 block whitespace-nowrap truncate">
            4. Lucro Livre no Bolso
          </span>
          <span
            className={`text-lg sm:text-[21px] font-black tabular-nums leading-tight block truncate mt-0.5 ${
              isNegative
                ? "text-rose-400"
                : sobraOperacional > metaPeriodo
                  ? "text-emerald-300 drop-shadow-[0_0_10px_rgba(52,211,153,0.45)]"
                  : "text-cyan-400"
            }`}
          >
            {hideMetaValues
              ? "R$ ••••••"
              : isNegative
                ? `- ${formatBRLValue(Math.abs(saldoOperacional))}`
                : sobraOperacional <= metaPeriodo
                  ? "R$ 0,00"
                  : formatBRLValue(excedenteLivre)}
          </span>
          <span
            className={`text-[11px] font-medium block truncate mt-0.5 ${
              isNegative
                ? "text-rose-200/85"
                : sobraOperacional > metaPeriodo
                  ? "text-emerald-200/90"
                  : "text-cyan-100/75"
            }`}
          >
            {hideMetaValues
              ? "Valor oculto"
              : isNegative
                ? "Saiu mais do que entrou"
                : sobraOperacional <= metaPeriodo
                  ? `Só sobra após pagar ${formatBRLValue(metaPeriodo)}`
                  : "Lucro livre acima da meta!"}
          </span>
        </div>
      </button>
    </div>
  );
});
