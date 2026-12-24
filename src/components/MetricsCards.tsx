import { DollarSign, ShieldAlert, BadgePercent, TrendingUp, HandCoins, Truck, LayoutDashboard, Trophy, Sparkles, PartyPopper, Wallet } from "lucide-react";
import React, { useEffect, useRef } from "react";
import confetti from "canvas-confetti";
import { Sale, Expense, doesSaleMatchPeriod, doesSaleCostMatchPeriod, getSaleOperationCost, isQuickSaleClient, getTodayBrasiliaYMD, parseLocalDateStr } from "../types";

interface MetricsCardsProps {
  sales: Sale[];
  expenses?: Expense[];
  filterPeriod?: "all" | "today" | "yesterday" | "week" | "month" | "custom";
  customDate?: string;
  customStartDate?: string;
  customEndDate?: string;
  isDailyGoalAchieved?: boolean;
  dailyGoalValue?: number;
  onPendingClick?: () => void;
  onWeeklyGoalClick?: () => void;
  onCardClick?: (cardType: "faturamento" | "entradas" | "pendentes" | "custos" | "lucro" | "saldo_caixa") => void;
  cashRegister?: any;
}

export function MetricsCards({ 
  sales, 
  expenses = [], 
  filterPeriod = "today",
  customDate = "",
  customStartDate = "",
  customEndDate = "",
  isDailyGoalAchieved,
  dailyGoalValue = 0,
  onPendingClick,
  onWeeklyGoalClick,
  onCardClick,
  cashRegister
}: MetricsCardsProps) {
  
  const getLocalDateFromISO = (isoStr: string): string => parseLocalDateStr(isoStr);

  // Target dates normalized to Brasília (America/Sao_Paulo)
  const shiftYmd = (ymd: string, deltaDays: number): string => {
    const [y, m, d] = ymd.split("-").map(Number);
    if (!y || !m || !d) return ymd;
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  };

  const todayStr = getTodayBrasiliaYMD();
  const yesterdayStr = shiftYmd(todayStr, -1);
  const weekStartStr = shiftYmd(todayStr, -6);
  const monthPrefix = todayStr.slice(0, 7);
  const targetDateStr = filterPeriod === "yesterday"
    ? yesterdayStr
    : filterPeriod === "custom" && (customStartDate || customDate)
      ? (customStartDate || customDate)
      : todayStr;

  // Check if date falls in selected period
  const isDateInPeriod = (dateStr: string): boolean => {
    if (!dateStr) return false;
    const itemLocalDate = getLocalDateFromISO(dateStr);
    if (!itemLocalDate) return false;

    if (filterPeriod === "today") {
      return itemLocalDate === todayStr;
    }
    if (filterPeriod === "yesterday") {
      return itemLocalDate === yesterdayStr;
    }
    if (filterPeriod === "week") {
      return itemLocalDate >= weekStartStr && itemLocalDate <= todayStr;
    }
    if (filterPeriod === "month") {
      return itemLocalDate.startsWith(monthPrefix);
    }
    if (filterPeriod === "custom") {
      if (customStartDate && customEndDate) {
        const lo = customStartDate <= customEndDate ? customStartDate : customEndDate;
        const hi = customStartDate <= customEndDate ? customEndDate : customStartDate;
        return itemLocalDate >= lo && itemLocalDate <= hi;
      }
      if (customStartDate) return itemLocalDate >= customStartDate;
      if (customEndDate) return itemLocalDate <= customEndDate;
      return itemLocalDate === targetDateStr;
    }
    return true; // "all"
  };

  const safeSalesList = Array.isArray(sales) ? sales : [];
  const safeExpensesList = Array.isArray(expenses) ? expenses : [];

  // 2. Entradas do Período (Receitas Pagas no período: payments ou sinal legado no período)
  let totalRevenuePaid = 0;
  safeSalesList.forEach(sale => {
    if (sale.isBudget) return;
    if (sale.payments && sale.payments.length > 0) {
      sale.payments.forEach(payment => {
        if (isDateInPeriod(payment.date)) {
          totalRevenuePaid += Number(payment.amount) || 0;
        }
      });
    } else {
      // Legacy fallback
      if ((Number(sale.downPayment) || 0) > 0 && doesSaleCostMatchPeriod(sale, isDateInPeriod)) {
        totalRevenuePaid += Number(sale.downPayment) || 0;
      }
    }
  });

  // 1. Faturamento Total (Soma de todos os serviços/vendas fechados na data/período selecionada - Bruto Gerado)
  const salesInPeriod = safeSalesList.filter((s) => !s.isBudget && doesSaleMatchPeriod(s, isDateInPeriod));
  const salesWithCostInPeriod = safeSalesList.filter((s) => !s.isBudget && doesSaleCostMatchPeriod(s, isDateInPeriod));
  const totalSalesValue = salesInPeriod.reduce((sum, s) => sum + (Number(s.totalValue) || 0), 0);

  // 3. Pendentes de Caixa (Saldo devedor total acumulado geral de clientes identificados - Backlog)
  const pendingSalesList = safeSalesList.filter((s) => !s.isBudget && !isQuickSaleClient(s.clientName) && (s.balanceDue || 0) > 0.001);
  const totalPending = pendingSalesList.reduce((sum, sale) => sum + (Number(sale.balanceDue) || 0), 0);
  const activePendingCount = pendingSalesList.length;

  // Extra indicators (Discounts and motoboy costs matching sale origin/cost period)
  const totalMotoboy = salesWithCostInPeriod.reduce((sum, sale) => {
    if (sale.useMotoboy) {
      return sum + (Number(sale.motoboyCost ?? (sale as any).motoboy_cost) || 0);
    }
    return sum;
  }, 0);

  // 4. Custos Operacionais do período (Despesas + 100% Custos dos Produtos/Vendas + Motoboy na data da venda)
  const expensesInPeriod = safeExpensesList.filter((e) => {
    const tipo = e.tipo_gasto || "operacional_comprovante";
    if (tipo !== "operacional_comprovante") return false;
    const isInPeriod = isDateInPeriod(e.date);
    const isWithdrawal = e.description && /retirada|sangria/i.test(e.description);
    return isInPeriod && !isWithdrawal;
  });
  const totalStandaloneExpenses = expensesInPeriod.reduce((sum, exp) => sum + (Number(exp.value) || 0), 0);
  const totalSaleOperationCost = salesWithCostInPeriod.reduce((sum, sale) => {
    return sum + getSaleOperationCost(sale);
  }, 0);
  const totalProductAndDeliveryCost = Number((totalSaleOperationCost + totalMotoboy).toFixed(2));
  const totalOperationCost = Number((totalProductAndDeliveryCost + totalStandaloneExpenses).toFixed(2));

  // 5. Lucro Líquido Real do Período (Receitas Pagas - Custos dos Produtos - Despesas)
  const totalNetProfit = Number((totalRevenuePaid - totalProductAndDeliveryCost - totalStandaloneExpenses).toFixed(2));

  const totalDiscount = salesInPeriod.reduce((sum, sale) => {
    return sum + (Number(sale.discount) || 0);
  }, 0);

  // 6. Novo: Saldo Estimado em Dinheiro (Gaveta)
  const currentSession = cashRegister?.currentSession;
  const startingCash = currentSession?.valorAbertura || 0;

  let totalCashRevenue = 0;
  sales.forEach(sale => {
    if (sale.isBudget) return;
    if (sale.payments && sale.payments.length > 0) {
      sale.payments.forEach(p => {
        if (isDateInPeriod(p.date) && String(p.method || "dinheiro").toLowerCase() === "dinheiro") {
          totalCashRevenue += p.amount;
        }
      });
    } else if (isDateInPeriod(sale.date) && String(sale.paymentMethod || "dinheiro").toLowerCase() === "dinheiro") {
      totalCashRevenue += (sale.balanceDue === 0 ? sale.totalValue : (sale.downPayment || 0));
    }
  });

  const totalCashExpenses = expenses
    .filter(e => {
      if (!isDateInPeriod(e.date)) return false;
      const desc = (e.description || "").toLowerCase();
      // Heuristic for cash expenses if paymentMethod isn't explicitly set
      const isExplicitNonCash = desc.includes("[pix]") || desc.includes("[cartão]") || desc.includes("[cartao]");
      return !isExplicitNonCash;
    })
    .reduce((sum, e) => sum + e.value, 0);

  const estimatedDrawerBalance = startingCash + totalCashRevenue - totalCashExpenses;

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(val);
  };

  // Check if daily goal is reached
  const effectiveIsDailyGoalAchieved = React.useMemo(() => {
    if (typeof isDailyGoalAchieved === "boolean") {
      return isDailyGoalAchieved;
    }
    // Fallback detection from storage or props
    try {
      if (dailyGoalValue > 0 && totalNetProfit >= dailyGoalValue) {
        return true;
      }
      const savedGoal = localStorage.getItem("NUCLEO_GOAL_VALUE");
      const parsedGoal = savedGoal ? parseFloat(savedGoal.replace(/\./g, "").replace(",", ".")) : 0;
      if (parsedGoal > 0 && totalNetProfit >= parsedGoal) return true;

      const weekdayGoals = localStorage.getItem("NUCLEO_WEEKDAY_GOALS");
      if (weekdayGoals) {
        const parsedWeekday = JSON.parse(weekdayGoals);
        const todayDay = new Date().getDay();
        const goalToday = parsedWeekday[todayDay];
        if (typeof goalToday === "number" && goalToday > 0 && totalNetProfit >= goalToday) {
          return true;
        }
      }
    } catch {
      // ignore
    }
    return false;
  }, [isDailyGoalAchieved, dailyGoalValue, totalNetProfit]);

  const hasFiredCelebrationRef = useRef(false);

  useEffect(() => {
    if (effectiveIsDailyGoalAchieved && !hasFiredCelebrationRef.current) {
      hasFiredCelebrationRef.current = true;
      try {
        confetti({
          particleCount: 60,
          spread: 70,
          origin: { y: 0.65 },
          colors: ['#10b981', '#34d399', '#f43f5e', '#ec4899', '#fbbf24', '#06b6d4']
        });
      } catch {
        // ignore
      }
    } else if (!effectiveIsDailyGoalAchieved) {
      hasFiredCelebrationRef.current = false;
    }
  }, [effectiveIsDailyGoalAchieved]);

  const triggerCardConfetti = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (effectiveIsDailyGoalAchieved) {
      try {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (rect.left + rect.width / 2) / window.innerWidth;
        const y = (rect.top + rect.height / 2) / window.innerHeight;
        confetti({
          particleCount: 45,
          spread: 60,
          origin: { x, y },
          colors: ['#10b981', '#34d399', '#f43f5e', '#ec4899', '#fbbf24', '#06b6d4']
        });
      } catch {
        // ignore
      }
    }
  };

  const periodLabelStr =
    filterPeriod === "today" ? "hoje" :
    filterPeriod === "yesterday" ? "ontem" :
    filterPeriod === "week" ? "7 dias" :
    filterPeriod === "month" ? "este mês" :
    filterPeriod === "custom"
      ? (customStartDate && customEndDate && customStartDate !== customEndDate
          ? `${customStartDate.split("-").reverse().slice(0, 2).join("/")} - ${customEndDate.split("-").reverse().slice(0, 2).join("/")}`
          : `em ${targetDateStr.split("-").reverse().join("/")}`) :
    "acumulado";

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 md:gap-4">
      {/* 1. Sinais Recebidos (Dinheiro de Entrada) */}
      <button
        type="button"
        id="card-entradas"
        onClick={() => onCardClick?.("entradas")}
        className="relative text-left group overflow-hidden rounded-2xl bg-slate-900 border border-slate-800 p-3.5 md:p-5 hover:border-brand-cyan/40 hover:bg-slate-900/90 transition-all duration-300 cursor-pointer select-none active:scale-[0.99]"
      >
        <div className="absolute top-0 right-0 w-24 h-24 bg-brand-cyan/5 rounded-full blur-2xl group-hover:bg-brand-cyan/10 transition-all"></div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] xs:text-xs font-medium text-slate-400 uppercase tracking-wider flex flex-wrap items-center gap-1.5 leading-none">
              <span>Entradas / Sinais</span>
              <span className="text-[8px] xs:text-[9px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 text-brand-cyan font-mono tracking-tight font-bold uppercase whitespace-nowrap">
                {periodLabelStr}
              </span>
            </p>
            <h3 className="mt-1 md:mt-2 text-lg md:text-2xl font-bold font-mono text-brand-cyan tracking-tight truncate">
              {formatBRL(totalRevenuePaid)}
            </h3>
            <p className="mt-1 md:mt-1.5 text-[10px] md:text-xs text-slate-400 flex flex-wrap items-center gap-1 leading-normal">
              <span className="truncate">Inflow real de caixa {filterPeriod === "today" ? "(hoje)" : filterPeriod === "yesterday" ? "(ontem)" : filterPeriod === "week" ? "(7 dias)" : filterPeriod === "month" ? "(este mês)" : filterPeriod === "custom" ? "(período)" : "(acumulado)"}</span>
              <span className="text-brand-cyan font-semibold opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap text-[9px] md:text-[11px]">→ ver baixas</span>
            </p>
          </div>
          <div className="p-2.5 md:p-3 bg-brand-cyan/10 rounded-xl border border-brand-cyan/20 text-brand-cyan shadow-inner group-hover:bg-brand-cyan/20 transition-colors shrink-0">
            <HandCoins className="h-4 w-4 md:h-5 md:w-5" />
          </div>
        </div>
      </button>

      {/* 2. Custos Operacionais (Gastos) */}
      <button
        type="button"
        id="card-custos"
        onClick={() => onCardClick?.("custos")}
        className="relative text-left group overflow-hidden rounded-2xl bg-slate-900 border border-slate-800 p-3.5 md:p-5 hover:border-red-500/40 hover:bg-slate-900/90 transition-all duration-300 cursor-pointer select-none active:scale-[0.99]"
      >
        <div className="absolute top-0 right-0 w-24 h-24 bg-red-500/5 rounded-full blur-2xl group-hover:bg-red-500/10 transition-all"></div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] xs:text-xs font-medium text-slate-400 uppercase tracking-wider flex flex-wrap items-center gap-1.5 leading-none">
              <span>Custos Operacionais</span>
              <span className="text-[8px] xs:text-[9px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 text-red-400 font-mono tracking-tight lowercase whitespace-nowrap">
                {periodLabelStr}
              </span>
            </p>
            <h3 className="mt-1 md:mt-2 text-lg md:text-2xl font-bold font-mono text-red-400 tracking-tight truncate">
              {formatBRL(totalOperationCost)}
            </h3>
            <p className="mt-1 md:mt-1.5 text-[10px] md:text-xs text-slate-400 flex flex-wrap items-center gap-1 leading-normal">
              <span className="truncate">Gastos e insumos vinculados</span>
              <span className="text-red-400 font-semibold opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap text-[9px] md:text-[11px]">→ gerenciar</span>
            </p>
          </div>
          <div className="p-2.5 md:p-3 bg-red-500/10 rounded-xl border border-red-500/20 text-red-500 shadow-inner group-hover:bg-red-500/20 transition-colors shrink-0">
            <BadgePercent className="h-4 w-4 md:h-5 md:w-5" />
          </div>
        </div>
      </button>

      {/* 3. Lucro Líquido Total - PROEMINENT CARD with a gorgeous dual gradient border */}
      <button
        type="button"
        id="card-lucro"
        onClick={(e) => {
          triggerCardConfetti(e);
          onCardClick?.("lucro");
        }}
        className={`relative text-left group overflow-hidden rounded-2xl p-3.5 md:p-5 lg:col-span-1 cursor-pointer select-none active:scale-[0.99] transition-all duration-500 ${
          effectiveIsDailyGoalAchieved
            ? "bg-gradient-to-br from-emerald-950/70 via-slate-900 to-teal-950/60 border-2 border-emerald-400 shadow-xl shadow-emerald-500/20 ring-2 ring-emerald-400/40 hover:border-emerald-300 hover:shadow-2xl hover:shadow-emerald-500/30"
            : totalNetProfit < 0
              ? "bg-gradient-to-br from-rose-950/40 via-slate-900 to-slate-900 border-2 border-rose-500/50 shadow-lg shadow-rose-500/10 hover:border-rose-400/70 hover:bg-slate-900/90"
              : "bg-gradient-to-br from-brand-card to-slate-900 border-2 border-brand-cyan/30 shadow-lg shadow-brand-cyan/5 hover:border-brand-cyan/60 hover:bg-slate-900/90"
        }`}
      >
        {effectiveIsDailyGoalAchieved ? (
          <>
            <div className="absolute -right-4 -top-4 w-36 h-36 bg-gradient-to-br from-emerald-400 to-teal-400 opacity-25 rounded-full blur-2xl animate-pulse"></div>
            <div className="absolute top-0 right-0 left-0 h-[2px] bg-gradient-to-r from-emerald-400 via-teal-300 to-yellow-400 animate-pulse"></div>
          </>
        ) : (
          <div className="absolute -right-4 -top-4 w-32 h-32 bg-gradient-to-br from-brand-cyan to-brand-magenta opacity-10 rounded-full blur-2xl group-hover:opacity-20 transition-all"></div>
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 md:space-y-1 min-w-0 flex-1">
            <p className="text-[9px] md:text-[10px] font-bold uppercase tracking-wider flex flex-wrap items-center gap-1.5 leading-none">
              <span className={effectiveIsDailyGoalAchieved ? "text-emerald-300 font-black flex items-center gap-1" : totalNetProfit < 0 ? "text-rose-400 font-black" : "text-brand-cyan"}>
                {effectiveIsDailyGoalAchieved && <Sparkles className="h-3 w-3 text-yellow-300 animate-bounce" />}
                ✨ LUCRO REAL DO PERÍODO
              </span>
              <span className={`text-[7.5px] md:text-[8px] px-1 py-0.2 rounded border font-mono lowercase tracking-normal whitespace-nowrap ${
                effectiveIsDailyGoalAchieved
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
                  : totalNetProfit < 0
                    ? "bg-rose-500/15 text-rose-300 border-rose-400/30"
                    : "bg-brand-cyan/10 text-brand-cyan border-brand-cyan/20"
              }`}>
                {periodLabelStr}
              </span>
              {effectiveIsDailyGoalAchieved && (
                <span className="inline-flex items-center gap-1 text-[8px] md:text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-200 font-black border border-emerald-400/50 shadow-sm animate-pulse tracking-tight whitespace-nowrap">
                  <Trophy className="h-2.5 w-2.5 text-yellow-300" />
                  META ATINGIDA 🏆
                </span>
              )}
            </p>
            <h3 className={`text-lg md:text-2xl font-extrabold font-mono tracking-tight truncate ${
              effectiveIsDailyGoalAchieved
                ? "text-emerald-300 drop-shadow-[0_0_12px_rgba(52,211,153,0.5)]"
                : totalNetProfit < 0
                  ? "text-rose-400"
                  : "text-transparent bg-clip-text bg-gradient-to-r from-brand-cyan via-emerald-400 to-brand-magenta"
            }`}>
              {totalNetProfit < 0
                ? `- R$ ${Math.abs(totalNetProfit).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : formatBRL(totalNetProfit)}
            </h3>
            <p className={`text-[10px] md:text-[11px] leading-normal truncate ${
              effectiveIsDailyGoalAchieved ? "text-emerald-200/90 font-medium" : totalNetProfit < 0 ? "text-rose-300/90 font-medium" : "text-slate-300"
            }`}>
              {effectiveIsDailyGoalAchieved
                ? "🎉 Parabéns! O alvo diário foi superado hoje!"
                : totalNetProfit < 0
                  ? "Caixa negativo: custos superam o valor já recebido"
                  : "Recebimentos reais - Custos operacionais do período"}
            </p>
          </div>
          <div className={`rounded-xl text-white shadow-xl transition-all duration-300 shrink-0 ${
            effectiveIsDailyGoalAchieved
              ? "p-2.5 md:p-3 bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-emerald-500/30 group-hover:scale-110 ring-2 ring-emerald-300/50"
              : "p-2 md:p-2.5 bg-gradient-to-r from-brand-cyan to-brand-magenta shadow-brand-cyan/20 group-hover:scale-105"
          }`}>
            {effectiveIsDailyGoalAchieved ? (
              <Trophy className="h-4 w-4 md:h-5 md:w-5 text-yellow-300 animate-bounce" />
            ) : (
              <TrendingUp className="h-3.5 w-3.5 md:h-4 md:w-4" />
            )}
          </div>
        </div>
      </button>

      {/* 4. Saldo Estimado em Dinheiro (Gaveta) - NEW CARD */}
      <button
        type="button"
        id="card-saldo-caixa"
        onClick={() => onCardClick?.("saldo_caixa")}
        className="relative text-left group overflow-hidden rounded-2xl bg-slate-900 border border-slate-800 p-3.5 md:p-5 hover:border-amber-500/40 hover:bg-slate-900/90 transition-all duration-300 cursor-pointer select-none active:scale-[0.99]"
      >
        <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-full blur-2xl group-hover:bg-amber-500/10 transition-all"></div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] md:text-xs font-medium text-slate-400 uppercase tracking-wider flex flex-wrap items-center gap-1.5 leading-none">
              <span>Saldo em Dinheiro</span>
              <span className="text-[8px] md:text-[9px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800 text-amber-400 font-mono tracking-tight font-bold uppercase whitespace-nowrap">
                GAVETA
              </span>
            </p>
            <h3 className="mt-1 md:mt-2 text-lg md:text-2xl font-bold font-mono text-amber-400 tracking-tight truncate">
              {formatBRL(estimatedDrawerBalance)}
            </h3>
            <p className="mt-1 md:mt-1.5 text-[10px] md:text-xs text-slate-400 truncate">
              Abertura + Entradas Dinheiro - Gastos Dinheiro
            </p>
          </div>
          <div className="p-2.5 md:p-3 bg-amber-500/10 rounded-xl border border-amber-500/20 text-amber-500 shadow-inner group-hover:bg-amber-500/20 transition-colors shrink-0">
            <Wallet className="h-4 w-4 md:h-5 md:w-5" />
          </div>
        </div>
      </button>

      {/* 5. Faturamento Bruto (Total Vendas) */}
      <button
        type="button"
        id="card-faturamento"
        onClick={(e) => {
          triggerCardConfetti(e);
          onCardClick?.("faturamento");
        }}
        className={`relative text-left group overflow-hidden rounded-2xl p-3.5 md:p-5 cursor-pointer select-none active:scale-[0.99] transition-all duration-500 ${
          effectiveIsDailyGoalAchieved
            ? "bg-gradient-to-br from-pink-950/60 via-slate-900 to-purple-950/60 border-2 border-brand-magenta shadow-xl shadow-brand-magenta/20 ring-2 ring-brand-magenta/35 hover:border-pink-400 hover:shadow-2xl hover:shadow-brand-magenta/30"
            : "bg-slate-900 border border-slate-800 hover:border-brand-magenta/40 hover:bg-slate-900/90"
        }`}
      >
        {effectiveIsDailyGoalAchieved ? (
          <>
            <div className="absolute top-0 right-0 w-32 h-32 bg-brand-magenta/20 rounded-full blur-2xl animate-pulse"></div>
            <div className="absolute top-0 right-0 left-0 h-[2px] bg-gradient-to-r from-brand-magenta via-pink-400 to-yellow-400 animate-pulse"></div>
          </>
        ) : (
          <div className="absolute top-0 right-0 w-24 h-24 bg-brand-magenta/5 rounded-full blur-2xl group-hover:bg-brand-magenta/10 transition-all"></div>
        )}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] xs:text-xs font-medium uppercase tracking-wider flex flex-wrap items-center gap-1.5 leading-none">
              <span className={effectiveIsDailyGoalAchieved ? "text-pink-300 font-bold" : "text-slate-400"}>
                Entrada de Serviços
              </span>
              <span className={`text-[8px] xs:text-[9px] px-1.5 py-0.5 rounded border font-mono tracking-tight lowercase whitespace-nowrap ${
                effectiveIsDailyGoalAchieved
                  ? "bg-brand-magenta/20 text-pink-300 border-brand-magenta/30"
                  : "bg-slate-950 text-slate-400 border-slate-800"
              }`}>
                {periodLabelStr}
              </span>
            </p>
            <h3 className={`mt-1 md:mt-2 text-lg md:text-2xl font-bold font-mono tracking-tight truncate ${
              effectiveIsDailyGoalAchieved
                ? "text-transparent bg-clip-text bg-gradient-to-r from-pink-300 via-rose-200 to-yellow-200 drop-shadow-[0_0_12px_rgba(244,63,94,0.4)]"
                : "text-white"
            }`}>
              {formatBRL(totalSalesValue)}
            </h3>
            <p className="mt-1 md:mt-1.5 text-[10px] md:text-xs text-slate-400 truncate">
              Valor bruto total dos serviços fechados
            </p>
          </div>
          <div className={`rounded-xl shadow-inner transition-all duration-300 shrink-0 ${
            effectiveIsDailyGoalAchieved
              ? "p-2.5 md:p-3 bg-gradient-to-r from-brand-magenta to-rose-500 border border-pink-400/40 text-white shadow-pink-500/25 group-hover:scale-110 ring-2 ring-pink-400/30"
              : "p-2.5 bg-brand-magenta/10 border border-brand-magenta/20 text-brand-magenta group-hover:bg-brand-magenta/20"
          }`}>
            {effectiveIsDailyGoalAchieved ? (
              <PartyPopper className="h-4 w-4 md:h-5 md:w-5 text-yellow-300 animate-bounce" />
            ) : (
              <DollarSign className="h-4 w-4 md:h-5 md:w-5" />
            )}
          </div>
        </div>
      </button>

      {/* 6. Valores Pendentes (Clicável para controle de retiradas) */}
      <button
        type="button"
        id="card-pendentes"
        onClick={() => {
          onPendingClick?.();
          onCardClick?.("pendentes");
        }}
        className={`relative text-left group overflow-hidden rounded-2xl bg-slate-900 border p-3.5 md:p-5 transition-all duration-300 cursor-pointer select-none active:scale-[0.99] ${
          totalPending > 0
            ? "border-yellow-600/60 hover:border-yellow-500 hover:bg-slate-900/80 hover:shadow-xl hover:shadow-yellow-500/5 hover:-translate-y-0.5"
            : "border-slate-800"
        }`}
      >
        <div className="absolute top-0 right-0 w-24 h-24 bg-yellow-500/5 rounded-full blur-2xl group-hover:bg-yellow-500/10 transition-all"></div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] md:text-xs font-medium text-slate-400 uppercase tracking-wider flex flex-wrap items-center gap-1.5 leading-none">
              <span>Pendentes a Receber</span>
              {activePendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-yellow-500 text-slate-950 font-bold font-mono text-[8px] md:text-[9px] scale-95 origin-left whitespace-nowrap">
                  {activePendingCount}
                </span>
              )}
            </p>
            <h3 className="mt-1 md:mt-2 text-lg md:text-2xl font-bold font-mono text-yellow-500 tracking-tight truncate">
              {formatBRL(totalPending)}
            </h3>
            <p className="mt-1 md:mt-1.5 text-[10px] md:text-xs text-slate-400 truncate">
              {activePendingCount > 0 ? "👉 Clique para controlar" : "Nenhuma pendência"}
            </p>
          </div>
          <div className="p-2.5 md:p-3 bg-yellow-500/10 rounded-xl border border-yellow-500/20 text-yellow-500 shadow-inner group-hover:bg-yellow-400 group-hover:text-slate-950 hover:scale-105 transition-all duration-300 shrink-0">
            <ShieldAlert className="h-4 w-4 md:h-5 md:w-5" />
          </div>
        </div>
      </button>

      {/* Extra helper stats */}
      <div className="md:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-3 bg-slate-900/60 p-2.5 md:p-3 rounded-xl border border-slate-800 text-[11px] md:text-xs text-slate-400 font-mono">
        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <span className="text-slate-500 flex items-center gap-1 truncate"><Truck className="h-3.5 w-3.5" /> Motoboys:</span>
          <span className="text-brand-cyan font-bold whitespace-nowrap">{formatBRL(totalMotoboy)}</span>
        </div>
        <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <span className="text-slate-500 flex items-center gap-1 truncate">🏷️ Descontos:</span>
          <span className="text-brand-magenta font-bold whitespace-nowrap">{formatBRL(totalDiscount)}</span>
        </div>
        <div className="md:col-span-1 flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-800">
          <span className="text-slate-500 flex items-center gap-1 truncate"><LayoutDashboard className="h-3.5 w-3.5" /> Pedidos:</span>
          <span className="text-slate-200 font-bold whitespace-nowrap">{salesInPeriod.length}</span>
        </div>
      </div>
    </div>
  );
}
