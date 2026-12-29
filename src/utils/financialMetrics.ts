import {
  Sale,
  Expense,
  getSaleTotalCost,
  doesSaleMatchPeriod,
  doesSaleCostMatchPeriod,
  isCelularOsSale,
  inferSaleSegment,
  inferExpenseSegment,
  BusinessSegment,
  getTodayBrasiliaYMD,
  parseLocalDateStr,
} from "../types";
import { dedupeById } from "./dedupe";

export type FinancialFilterPeriod = "all" | "today" | "yesterday" | "week" | "month" | "custom";

export const getTodaySaoPauloYMD = (): string => getTodayBrasiliaYMD();

export function getLocalDateFromISO(isoStr: string): string {
  return parseLocalDateStr(isoStr);
}

export function createPeriodRangeMatcher(
  filterPeriod: FinancialFilterPeriod,
  customStartDate = "",
  customEndDate = "",
  customDate = "",
  todayOverride?: string
): (dateStr: string) => boolean {
  const todayStr = todayOverride || getTodayBrasiliaYMD();
  const yesterdayStr = shiftYmd(todayStr, -1);
  const weekStartStr = shiftYmd(todayStr, -6);
  const monthPrefix = todayStr.slice(0, 7);

  if (filterPeriod === "all") {
    return (dateStr: string) => Boolean(dateStr);
  }
  if (filterPeriod === "today") {
    return (dateStr: string) => !!dateStr && getLocalDateFromISO(dateStr) === todayStr;
  }
  if (filterPeriod === "yesterday") {
    return (dateStr: string) => !!dateStr && getLocalDateFromISO(dateStr) === yesterdayStr;
  }
  if (filterPeriod === "week") {
    return (dateStr: string) => {
      if (!dateStr) return false;
      const ymd = getLocalDateFromISO(dateStr);
      return !!ymd && ymd >= weekStartStr && ymd <= todayStr;
    };
  }
  if (filterPeriod === "month") {
    return (dateStr: string) => {
      if (!dateStr) return false;
      const ymd = getLocalDateFromISO(dateStr);
      return !!ymd && ymd.startsWith(monthPrefix);
    };
  }
  // custom
  const start = customStartDate || "";
  const end = customEndDate || "";
  if (start && end) {
    const lo = start <= end ? start : end;
    const hi = start <= end ? end : start;
    return (dateStr: string) => {
      if (!dateStr) return false;
      const ymd = getLocalDateFromISO(dateStr);
      return !!ymd && ymd >= lo && ymd <= hi;
    };
  }
  if (start) {
    return (dateStr: string) => {
      if (!dateStr) return false;
      const ymd = getLocalDateFromISO(dateStr);
      return !!ymd && ymd >= start;
    };
  }
  if (end) {
    return (dateStr: string) => {
      if (!dateStr) return false;
      const ymd = getLocalDateFromISO(dateStr);
      return !!ymd && ymd <= end;
    };
  }
  const fallback = customDate || todayStr;
  return (dateStr: string) => !!dateStr && getLocalDateFromISO(dateStr) === fallback;
}

export function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return ymd;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function countDaysInclusive(startYmd: string, endYmd: string): number {
  const [sy, sm, sd] = startYmd.split("-").map(Number);
  const [ey, em, ed] = endYmd.split("-").map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return 1;
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  const diff = Math.round((endMs - startMs) / 86400000) + 1;
  return Math.max(1, diff);
}

export function computeGoalForYmd(
  ymd: string,
  dailyMetaGoal: number,
  customWeekdayGoals: Record<number, number> = {}
): number {
  const target = new Date(`${ymd}T12:00:00`);
  if (isNaN(target.getTime())) return Number((Number(dailyMetaGoal) || 0).toFixed(2));
  const dow = target.getDay();
  if (customWeekdayGoals[dow] !== undefined && Number.isFinite(Number(customWeekdayGoals[dow]))) {
    return Number(Math.max(0, Number(customWeekdayGoals[dow])).toFixed(2));
  }
  return Number(Math.max(0, Number(dailyMetaGoal) || 0).toFixed(2));
}

export function computeGoalSumForRange(
  startYmd: string,
  endYmd: string,
  dailyMetaGoal: number,
  customWeekdayGoals: Record<number, number> = {}
): number {
  if (!startYmd || !endYmd) return Number(Math.max(0, Number(dailyMetaGoal) || 0).toFixed(2));
  const lo = startYmd <= endYmd ? startYmd : endYmd;
  const hi = startYmd <= endYmd ? endYmd : startYmd;
  const totalDays = Math.min(3660, countDaysInclusive(lo, hi));
  let acc = 0;
  for (let i = 0; i < totalDays; i++) {
    acc += computeGoalForYmd(shiftYmd(lo, i), dailyMetaGoal, customWeekdayGoals);
  }
  return Number(acc.toFixed(2));
}

export function createSegmentMatcherForSale(
  selectedSegment: "all" | "Tudo Junto" | BusinessSegment,
  activeSegCount = 3
): (sale: Sale) => boolean {
  if (
    activeSegCount <= 1 ||
    selectedSegment === "all" ||
    selectedSegment === "Tudo Junto"
  ) {
    return () => true;
  }
  return (sale: Sale) => {
    const seg = isCelularOsSale(sale) ? "Celular" : inferSaleSegment(sale);
    return seg === selectedSegment;
  };
}

export function createSegmentMatcherForExpense(
  selectedSegment: "all" | "Tudo Junto" | BusinessSegment,
  activeSegCount = 3
): (expense: Expense) => boolean {
  if (
    activeSegCount <= 1 ||
    selectedSegment === "all" ||
    selectedSegment === "Tudo Junto"
  ) {
    return () => true;
  }
  return (expense: Expense) => {
    const expSeg = inferExpenseSegment(expense);
    return expSeg === selectedSegment;
  };
}

export interface ConsolidatedFinancialsInput {
  sales: Sale[];
  expenses: Expense[];
  isWithinRange: (dateStr: string) => boolean;
  matchesSaleSegment?: (sale: Sale) => boolean;
  matchesExpenseSegment?: (expense: Expense) => boolean;
}

export interface ConsolidatedFinancialsResult {
  filteredSales: Sale[];
  filteredExpenses: Expense[];
  faturamentoTotal: number;
  totalRevenuePaid: number;
  totalCustosOp: number;
  totalDespesasGerais: number;
  totalSaidasGeral: number;
  lucroLiquidoReal: number;
  margemLucro: number;
  activeDates: Set<string>;
}

export const normalizePaymentMethodKey = (raw?: string | null): "dinheiro" | "pix" | "cartão" => {
  const norm = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (norm === "pix") return "pix";
  if (
    norm === "cartao" ||
    norm === "card" ||
    norm === "debito" ||
    norm === "credito" ||
    norm.includes("cart") ||
    norm.includes("debito") ||
    norm.includes("credito")
  ) {
    return "cartão";
  }
  return "dinheiro";
};

export const isCashPaymentMethod = (raw?: string | null): boolean => {
  const norm = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  return norm === "dinheiro" || norm === "cash" || norm === "especie";
};

export const isExpensePaidInCash = (exp: Expense): boolean => {
  if (!exp) return false;
  const rawMethod = String((exp as any).paymentMethod || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (rawMethod) {
    return isCashPaymentMethod(rawMethod);
  }
  const desc = String(exp.description || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (
    desc.includes("[pix]") ||
    desc.includes("meiopag:pix") ||
    desc.includes("[cartao]") ||
    desc.includes("meiopag:cartao") ||
    desc.includes("[debito]") ||
    desc.includes("[credito]")
  ) {
    return false;
  }
  return true;
};

export const resolveEffectivePaymentMethod = (
  sale: Sale,
  payment: { method?: string | null; date?: string | null },
  paymentIndex: number,
  totalPaymentsCount: number
): "dinheiro" | "pix" | "cartão" => {
  const pRaw = payment?.method ? String(payment.method).trim() : "";
  const sRaw = sale?.paymentMethod ? String(sale.paymentMethod).trim() : "";

  if (
    totalPaymentsCount === 1 &&
    paymentIndex === 0 &&
    sRaw &&
    pRaw &&
    isCashPaymentMethod(pRaw) &&
    !isCashPaymentMethod(sRaw)
  ) {
    const pTime = new Date(payment?.date || sale.date || 0).getTime();
    const sTime = new Date(sale.date || 0).getTime();
    if (!Number.isFinite(pTime) || !Number.isFinite(sTime) || Math.abs(pTime - sTime) <= 60000) {
      return normalizePaymentMethodKey(sRaw);
    }
  }

  return normalizePaymentMethodKey(pRaw || sRaw || "dinheiro");
};

/**
 * Fonte única de verdade usada tanto pelo Cabeçalho Superior (Header)
 * quanto pela aba Relatórios Financeiros (FinancialReports),
 * garantindo 0,00 de divergência entre os dois painéis.
 */
export function computeConsolidatedFinancials({
  sales,
  expenses,
  isWithinRange,
  matchesSaleSegment = () => true,
  matchesExpenseSegment = () => true,
}: ConsolidatedFinancialsInput): ConsolidatedFinancialsResult {
  const safeSales = Array.isArray(sales) ? sales : [];
  const safeExpenses = dedupeById(Array.isArray(expenses) ? expenses : []);
  const activeDates = new Set<string>();

  const filteredSales = safeSales.filter((s) => {
    if (!s || s.isBudget) return false;
    if (!matchesSaleSegment(s)) return false;
    return doesSaleMatchPeriod(s, isWithinRange);
  });

  // Exclui sangrias/retiradas e eventuais linhas espelho automáticas de custo_venda (evita duplicidade)
  const filteredExpenses = safeExpenses.filter((e) => {
    if (!e || !e.date) return false;
    if (e.tipo_gasto === "custo_venda") return false;
    const isWithdrawal = !!(e.description && /retirada|sangria/i.test(e.description));
    if (isWithdrawal) return false;
    if (!matchesExpenseSegment(e)) return false;
    const inRange = isWithinRange(e.date);
    if (inRange) {
      const ymd = getLocalDateFromISO(e.date);
      if (ymd) activeDates.add(ymd);
    }
    return inRange;
  });

  // 1. Total Vendido (Bruto dos pedidos do período)
  const faturamentoTotal = Number(
    filteredSales.reduce((acc, s) => acc + (Number(s.totalValue) || 0), 0).toFixed(2)
  );

  // 2. Dinheiro que Entrou (Caixa Real recebido no período)
  let rawRevenuePaid = 0;
  safeSales.forEach((sale) => {
    if (!sale || sale.isBudget || !matchesSaleSegment(sale)) return;
    if (Array.isArray(sale.payments) && sale.payments.length > 0) {
      sale.payments.forEach((payment) => {
        if (payment && payment.date && isWithinRange(payment.date)) {
          const amt = Number(payment.amount) || 0;
          rawRevenuePaid += amt;
          const ymd = getLocalDateFromISO(payment.date);
          if (ymd && amt > 0) activeDates.add(ymd);
        }
      });
    } else if (
      (Number(sale.downPayment) || 0) > 0 &&
      doesSaleCostMatchPeriod(sale, isWithinRange)
    ) {
      const amt = Number(sale.downPayment) || 0;
      rawRevenuePaid += amt;
      const baseDate = sale.orderDate || sale.date || "";
      const ymd = baseDate ? getLocalDateFromISO(baseDate) : "";
      if (ymd && amt > 0) activeDates.add(ymd);
    }
  });
  const totalRevenuePaid = Number(rawRevenuePaid.toFixed(2));

  // 3. Custos de Vendas/Peças + Despesas Standalone do período
  let rawCustosOp = 0;
  filteredSales.forEach((s) => {
    const cost = getSaleTotalCost(s);
    rawCustosOp += cost;
    const baseDate = s.orderDate || s.date || "";
    const ymd = baseDate ? getLocalDateFromISO(baseDate) : "";
    if (ymd && cost > 0) activeDates.add(ymd);
  });
  const totalCustosOp = Number(rawCustosOp.toFixed(2));

  const totalDespesasGerais = Number(
    filteredExpenses.reduce((acc, e) => acc + (Number(e.value) || 0), 0).toFixed(2)
  );
  const totalSaidasGeral = Number((totalCustosOp + totalDespesasGerais).toFixed(2));

  // 4. Sobra Operacional = Dinheiro Recebido - Despesas Totais
  const lucroLiquidoReal = Number((totalRevenuePaid - totalSaidasGeral).toFixed(2));
  const margemLucro =
    totalRevenuePaid > 0
      ? (lucroLiquidoReal / totalRevenuePaid) * 100
      : faturamentoTotal > 0
        ? (lucroLiquidoReal / faturamentoTotal) * 100
        : 0;

  return {
    filteredSales,
    filteredExpenses,
    faturamentoTotal,
    totalRevenuePaid,
    totalCustosOp,
    totalDespesasGerais,
    totalSaidasGeral,
    lucroLiquidoReal,
    margemLucro,
    activeDates,
  };
}

export interface GoalBreakdown {
  metaFixa: number;
  sobraOperacional: number;
  faltaParaMeta: number;
  lucroLivreExcedente: number;
  progressPercent: number;
  isGoalReached: boolean;
  hasExceededMeta: boolean;
  isOperacionalNegative: boolean;
  isAbatendoMetaFixa: boolean;
}

export function computeGoalBreakdown(
  sobraOperacionalInput: number,
  metaFixaInput: number
): GoalBreakdown {
  const metaFixa = Number(Math.max(0, Number(metaFixaInput) || 0).toFixed(2));
  const sobraOperacional = Number((Number(sobraOperacionalInput) || 0).toFixed(2));
  const faltaParaMeta = Number(Math.max(0, metaFixa - Math.max(0, sobraOperacional)).toFixed(2));
  const progressPercent =
    metaFixa > 0
      ? (Math.max(0, sobraOperacional) / metaFixa) * 100
      : sobraOperacional > 0
        ? 100
        : 0;
  const isGoalReached = metaFixa > 0 && faltaParaMeta === 0;
  const hasExceededMeta = sobraOperacional > metaFixa;
  const isOperacionalNegative = sobraOperacional < 0;
  const isAbatendoMetaFixa = !isOperacionalNegative && !hasExceededMeta;
  const lucroLivreExcedente = hasExceededMeta
    ? Number((sobraOperacional - metaFixa).toFixed(2))
    : isOperacionalNegative
      ? sobraOperacional
      : 0;

  return {
    metaFixa,
    sobraOperacional,
    faltaParaMeta,
    lucroLivreExcedente,
    progressPercent,
    isGoalReached,
    hasExceededMeta,
    isOperacionalNegative,
    isAbatendoMetaFixa,
  };
}
