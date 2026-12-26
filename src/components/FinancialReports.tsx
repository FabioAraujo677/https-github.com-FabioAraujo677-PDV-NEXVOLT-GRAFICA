import React, { useState } from "react";
import { BusinessSegment, Sale, Expense, CompanyProfile, getSaleOrderDate, getSaleOperationCost, getSaleTotalCost, doesSaleMatchPeriod, doesSaleCostMatchPeriod, CashRegisterState, CashRegisterSession, isQuickSaleClient, inferSaleSegment, inferExpenseSegment, resolveCompanyModules } from "../types";
import {
  Calendar,
  FileDown,
  TrendingUp,
  TrendingDown,
  DollarSign,
  ArrowUpRight,
  ArrowDownRight,
  Percent,
  RefreshCw,
  ShoppingBag,
  ListFilter,
  BarChart4,
  ArrowRight,
  Lock,
  Unlock,
  PieChart as PieChartIcon,
  AlertTriangle,
  CheckCircle2,
  Zap,
  Target,
  ShieldAlert,
  Printer,
  ShoppingCart,
  Banknote,
  Wallet,
  Lightbulb,
  Info
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  ReferenceLine
} from "recharts";
import { jsPDF } from "jspdf";
import { AttendantAuditReport } from "./AttendantAuditReport";
import { FinancialConsultant } from "./FinancialConsultant";
import { Donut3DChart, Bar3DShape, Donut3DSlice } from "./Financial3DCharts";
import { dedupeById } from "../utils/dedupe";
import {
  computeConsolidatedFinancials,
  computeGoalBreakdown,
  computeGoalForYmd,
  computeGoalSumForRange,
  countDaysInclusive,
  createSegmentMatcherForExpense,
  createSegmentMatcherForSale,
  getLocalDateFromISO,
  getTodaySaoPauloYMD,
  shiftYmd,
} from "../utils/financialMetrics";

type ReportPreset = "all" | "today" | "yesterday" | "week" | "month" | "custom";

interface FinancialReportsProps {
  sales: Sale[];
  expenses: Expense[];
  company: CompanyProfile;
  cashRegister?: CashRegisterState;
  filterPeriod?: ReportPreset;
  customStartDate?: string;
  customEndDate?: string;
  onSelectPeriod?: (period: ReportPreset) => void;
  onDateRangeChange?: (start: string, end: string) => void;
  periodGoal?: number;
  dailyMetaGoal?: number;
  customWeekdayGoals?: Record<number, number>;
}

export function FinancialReports({
  sales,
  expenses,
  company,
  cashRegister,
  filterPeriod,
  customStartDate,
  customEndDate,
  onSelectPeriod,
  onDateRangeChange,
  periodGoal,
  dailyMetaGoal = 0,
  customWeekdayGoals = {},
}: FinancialReportsProps) {
  const [activeReportTab, setActiveReportTab] = useState<"financeiro" | "auditoria_atendente" | "acessos" | "consultor">("financeiro");
  // Date boundary defaults strictly in America/Sao_Paulo
  const getTodayDateString = () => getTodaySaoPauloYMD();

  const getFirstDayOfMonth = () => `${getTodaySaoPauloYMD().slice(0, 7)}-01`;

  const companyModules = React.useMemo(
    () => resolveCompanyModules(company),
    [
      company?.enableGrafica,
      company?.enable_grafica,
      company?.enablePapelaria,
      company?.enable_papelaria,
      company?.enableCelular,
      company?.enable_celular,
    ]
  );

  const activeSegments = React.useMemo<BusinessSegment[]>(() => {
    const list: BusinessSegment[] = [];
    if (companyModules.grafica) list.push("Gráfica");
    if (companyModules.papelaria) list.push("Papelaria");
    if (companyModules.celular) list.push("Celular");
    return list;
  }, [companyModules.grafica, companyModules.papelaria, companyModules.celular]);

  const getInitialDatesForPreset = (preset?: ReportPreset): { start: string; end: string } => {
    const todayStr = getTodayDateString();
    if (preset === "yesterday") {
      const y = shiftYmd(todayStr, -1);
      return { start: y, end: y };
    }
    if (preset === "week") {
      return { start: shiftYmd(todayStr, -6), end: todayStr };
    }
    if (preset === "month") {
      return { start: getFirstDayOfMonth(), end: todayStr };
    }
    if (preset === "all") {
      return { start: "", end: "" };
    }
    if (preset === "custom") {
      return {
        start: customStartDate !== undefined ? customStartDate : todayStr,
        end: customEndDate !== undefined ? customEndDate : todayStr,
      };
    }
    return { start: todayStr, end: todayStr };
  };

  const isValidCompleteYmd = (val: string): boolean => {
    if (!val) return true; // permite limpar o campo
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
    const [y, m, d] = val.split("-").map(Number);
    if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
    const check = new Date(Date.UTC(y, m - 1, d));
    return (
      check.getUTCFullYear() === y &&
      check.getUTCMonth() === m - 1 &&
      check.getUTCDate() === d
    );
  };

  const [startDate, setStartDate] = useState<string>(() => getInitialDatesForPreset(filterPeriod).start);
  const [endDate, setEndDate] = useState<string>(() => getInitialDatesForPreset(filterPeriod).end);
  const [draftStartDate, setDraftStartDate] = useState<string>(() => getInitialDatesForPreset(filterPeriod).start);
  const [draftEndDate, setDraftEndDate] = useState<string>(() => getInitialDatesForPreset(filterPeriod).end);
  const [activePreset, setActivePreset] = useState<ReportPreset>(() => filterPeriod || "today");
  const dateDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [rawSegmentFilter, setSegmentFilter] = useState<"Tudo Junto" | BusinessSegment>(() =>
    activeSegments.length === 1 ? activeSegments[0] : "Tudo Junto"
  );
  const [displayMode, setDisplayMode] = useState<"geral" | "entradas" | "gastos" | "lucro" | "total_vendido">("geral");

  React.useEffect(() => {
    return () => {
      if (dateDebounceRef.current) {
        clearTimeout(dateDebounceRef.current);
      }
    };
  }, []);

  const scheduleDateRangeCommit = React.useCallback(
    (nextStart: string, nextEnd: string) => {
      if (dateDebounceRef.current) {
        clearTimeout(dateDebounceRef.current);
        dateDebounceRef.current = null;
      }
      // Só aplica quando ambas as datas estiverem completas (YYYY-MM-DD válido) ou vazias
      if (!isValidCompleteYmd(nextStart) || !isValidCompleteYmd(nextEnd)) {
        return;
      }
      dateDebounceRef.current = setTimeout(() => {
        React.startTransition(() => {
          setStartDate(nextStart);
          setEndDate(nextEnd);
          setActivePreset("custom");
          if (onDateRangeChange) {
            onDateRangeChange(nextStart, nextEnd);
          }
        });
      }, 250);
    },
    [onDateRangeChange]
  );

  // Keep FinancialReports synchronized whenever global period/dates change
  React.useEffect(() => {
    if (!filterPeriod) return;
    if (dateDebounceRef.current) {
      clearTimeout(dateDebounceRef.current);
      dateDebounceRef.current = null;
    }
    setActivePreset((prev) => (prev === filterPeriod ? prev : filterPeriod));
    let nextS = "";
    let nextE = "";
    if (filterPeriod === "all") {
      nextS = "";
      nextE = "";
    } else if (filterPeriod === "today") {
      const t = getTodayDateString();
      nextS = t;
      nextE = t;
    } else if (filterPeriod === "yesterday") {
      const y = shiftYmd(getTodayDateString(), -1);
      nextS = y;
      nextE = y;
    } else if (filterPeriod === "week") {
      const t = getTodayDateString();
      nextS = shiftYmd(t, -6);
      nextE = t;
    } else if (filterPeriod === "month") {
      nextS = getFirstDayOfMonth();
      nextE = getTodayDateString();
    } else if (filterPeriod === "custom") {
      nextS = customStartDate !== undefined ? customStartDate : startDate;
      nextE = customEndDate !== undefined ? customEndDate : endDate;
    }
    setStartDate((prev) => (prev === nextS ? prev : nextS));
    setEndDate((prev) => (prev === nextE ? prev : nextE));
    setDraftStartDate((prev) => (prev === nextS ? prev : nextS));
    setDraftEndDate((prev) => (prev === nextE ? prev : nextE));
  }, [filterPeriod, customStartDate, customEndDate]);

  React.useEffect(() => {
    if (activeSegments.length === 1) {
      if (rawSegmentFilter !== activeSegments[0]) {
        setSegmentFilter(activeSegments[0]);
      }
    } else if (rawSegmentFilter !== "Tudo Junto" && !activeSegments.includes(rawSegmentFilter)) {
      setSegmentFilter("Tudo Junto");
    }
  }, [activeSegments, rawSegmentFilter]);

  const segmentFilter: "Tudo Junto" | BusinessSegment =
    activeSegments.length === 1
      ? activeSegments[0]
      : rawSegmentFilter === "Tudo Junto" || activeSegments.includes(rawSegmentFilter)
        ? rawSegmentFilter
        : "Tudo Junto";

  // Format helper
  const formatBRL = React.useCallback((val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL"
    }).format(val);
  }, []);

  const applyPreset = React.useCallback((preset: ReportPreset) => {
    if (dateDebounceRef.current) {
      clearTimeout(dateDebounceRef.current);
      dateDebounceRef.current = null;
    }
    const todayStr = getTodayDateString();
    let nextS = startDate;
    let nextE = endDate;

    switch (preset) {
      case "all": {
        nextS = "";
        nextE = "";
        break;
      }
      case "today": {
        nextS = todayStr;
        nextE = todayStr;
        break;
      }
      case "yesterday": {
        const yStr = shiftYmd(todayStr, -1);
        nextS = yStr;
        nextE = yStr;
        break;
      }
      case "week": {
        nextS = shiftYmd(todayStr, -6);
        nextE = todayStr;
        break;
      }
      case "month": {
        nextS = getFirstDayOfMonth();
        nextE = todayStr;
        break;
      }
      case "custom": {
        break;
      }
    }

    setActivePreset(preset);
    if (preset !== "custom") {
      setDraftStartDate(nextS);
      setDraftEndDate(nextE);
    }
    React.startTransition(() => {
      if (preset !== "custom") {
        setStartDate(nextS);
        setEndDate(nextE);
      }
      if (onSelectPeriod) {
        onSelectPeriod(preset);
      }
    });
  }, [onSelectPeriod, startDate, endDate]);

  // Safe memoized checks for date boundaries based on America/Sao_Paulo strings
  const isWithinRange = React.useMemo(() => {
    if (activePreset === "all" && !startDate && !endDate) {
      return (dateStr: string) => Boolean(dateStr);
    }
    const lo = startDate && endDate ? (startDate <= endDate ? startDate : endDate) : startDate;
    const hi = startDate && endDate ? (startDate <= endDate ? endDate : startDate) : endDate;
    return (dateStr: string) => {
      if (!dateStr) return false;
      const itemLocalDate = getLocalDateFromISO(dateStr);
      if (!itemLocalDate) return false;
      if (lo && hi) return itemLocalDate >= lo && itemLocalDate <= hi;
      if (lo) return itemLocalDate >= lo;
      if (hi) return itemLocalDate <= hi;
      return true;
    };
  }, [activePreset, startDate, endDate]);

  // Filter lists based on date boundaries and active segment
  const safeSales = React.useMemo(() => (Array.isArray(sales) ? sales : []), [sales]);
  const safeExpenses = React.useMemo(() => (Array.isArray(expenses) ? expenses : []), [expenses]);

  const matchesSaleSegment = React.useMemo(
    () => createSegmentMatcherForSale(segmentFilter, activeSegments.length),
    [segmentFilter, activeSegments.length]
  );

  const matchesExpenseSegment = React.useMemo(
    () => createSegmentMatcherForExpense(segmentFilter, activeSegments.length),
    [segmentFilter, activeSegments.length]
  );

  // Mesma função exata de cálculo consolidado do Cabeçalho Superior (zero divergência)
  const consolidated = React.useMemo(
    () =>
      computeConsolidatedFinancials({
        sales: safeSales,
        expenses: safeExpenses,
        isWithinRange,
        matchesSaleSegment,
        matchesExpenseSegment,
      }),
    [safeSales, safeExpenses, activePreset, startDate, endDate, segmentFilter, activeSegments.length]
  );

  const filteredSales = consolidated.filteredSales;
  const filteredExpenses = consolidated.filteredExpenses;
  const faturamentoTotal = consolidated.faturamentoTotal;
  const totalRevenuePaid = consolidated.totalRevenuePaid;
  const totalSinalRecebido = totalRevenuePaid;
  const totalCustosOp = consolidated.totalCustosOp;
  const totalDespesasGerais = consolidated.totalDespesasGerais;
  const totalSaidasGeral = consolidated.totalSaidasGeral;
  const lucroLiquidoReal = consolidated.lucroLiquidoReal;
  const margemLucro = consolidated.margemLucro;

  const totalSaldoDevedor = React.useMemo(() => {
    return safeSales
      .filter((s) => !s.isBudget && !isQuickSaleClient(s.clientName) && matchesSaleSegment(s))
      .reduce((acc, s) => acc + (Number(s.balanceDue) || 0), 0);
  }, [safeSales, matchesSaleSegment]);

  const totalDescontoConcedido = React.useMemo(() => {
    return filteredSales.reduce((acc, s) => acc + (Number(s.discount) || 0), 0);
  }, [filteredSales]);

  // Meta Fixa do período sincronizada com o cabeçalho superior
  const effectivePeriodGoal = React.useMemo(() => {
    const matchesGlobalPreset = filterPeriod !== undefined && activePreset === filterPeriod;
    if (
      matchesGlobalPreset &&
      periodGoal !== undefined &&
      Number.isFinite(Number(periodGoal)) &&
      (filterPeriod !== "custom" || (startDate === (customStartDate || "") && endDate === (customEndDate || "")))
    ) {
      return Number(Math.max(0, Number(periodGoal)).toFixed(2));
    }
    const baseDaily = Number(dailyMetaGoal) || 0;
    if (activePreset === "all" && !startDate && !endDate) {
      if (consolidated.activeDates.size === 0) return Number(Math.max(0, baseDaily).toFixed(2));
      let sum = 0;
      consolidated.activeDates.forEach((d) => {
        sum += computeGoalForYmd(d, baseDaily, customWeekdayGoals);
      });
      return Number(sum.toFixed(2));
    }
    if (startDate && endDate) {
      return computeGoalSumForRange(startDate, endDate, baseDaily, customWeekdayGoals);
    }
    if (startDate) return computeGoalForYmd(startDate, baseDaily, customWeekdayGoals);
    if (endDate) return computeGoalForYmd(endDate, baseDaily, customWeekdayGoals);
    return Number(Math.max(0, baseDaily).toFixed(2));
  }, [
    filterPeriod,
    activePreset,
    periodGoal,
    startDate,
    endDate,
    customStartDate,
    customEndDate,
    dailyMetaGoal,
    customWeekdayGoals,
    consolidated.activeDates,
  ]);

  const goalBreakdown = React.useMemo(
    () => computeGoalBreakdown(lucroLiquidoReal, effectivePeriodGoal),
    [lucroLiquidoReal, effectivePeriodGoal]
  );

  // Ticket Médio & Financial Health Metrics
  const totalVendasCount = filteredSales.length;
  const ticketMedio = totalVendasCount > 0 ? faturamentoTotal / totalVendasCount : 0;
  const proporcaoGastosSobreEntradas = totalRevenuePaid > 0 ? (totalSaidasGeral / totalRevenuePaid) * 100 : 0;

  // 3D Donut Chart Data — aligned 100% with real money (Entrou Verde, Gastou Vermelho, Sobrou Dourado)
  const donut3DSlices = React.useMemo<Donut3DSlice[]>(() => [
    {
      id: "entrou",
      label: "Entrou no Caixa",
      value: Math.max(0, totalRevenuePaid),
      topColorStart: "#4ade80",
      topColorEnd: "#059669",
      sideColorDark: "#047857",
      sideColorLight: "#10b981",
      glowColor: "rgba(16, 185, 129, 0.45)",
      rimColor: "#86efac",
    },
    {
      id: "gastou",
      label: "Gastou",
      value: Math.max(0, totalSaidasGeral),
      topColorStart: "#fb7185",
      topColorEnd: "#e11d48",
      sideColorDark: "#881337",
      sideColorLight: "#f43f5e",
      glowColor: "rgba(244, 63, 94, 0.45)",
      rimColor: "#fda4af",
    },
    {
      id: "sobra",
      label: "Sobrou no Bolso",
      value: Math.max(0, lucroLiquidoReal),
      displayValue: lucroLiquidoReal,
      topColorStart: "#fef08a",
      topColorEnd: "#f59e0b",
      sideColorDark: "#92400e",
      sideColorLight: "#fbbf24",
      glowColor: "rgba(250, 204, 21, 0.45)",
      rimColor: "#fef08a",
    },
  ], [totalRevenuePaid, totalSaidasGeral, lucroLiquidoReal]);

  // Simplified Everyday Financial Diagnosis
  const healthMode = React.useMemo(() => {
    const fmtNum = (val: number) => val.toFixed(2).replace(".", ",");

    if (faturamentoTotal === 0 && totalRevenuePaid === 0 && totalSaidasGeral === 0) {
      return {
        status: "neutral" as const,
        badge: "SEM MOVIMENTO",
        color: "border-slate-600/50 bg-gradient-to-r from-slate-900/95 via-slate-900/90 to-slate-950/95 shadow-[0_6px_22px_rgba(0,0,0,0.4)]",
        badgeColor: "bg-slate-800/90 text-slate-300 border-slate-600/60",
        message: "Sem vendas e sem gastos neste período. Troque o filtro de data acima para analisar outro período.",
      };
    }

    if (totalRevenuePaid === 0 && totalSaidasGeral > 0) {
      return {
        status: "danger" as const,
        badge: "ATENÇÃO AO CAIXA",
        color: "border-rose-500/65 bg-gradient-to-r from-rose-950/80 via-[#1f0c16]/95 to-slate-950/95 shadow-[0_0_24px_rgba(244,63,94,0.22)]",
        badgeColor: "bg-rose-500/20 text-rose-300 border-rose-400/50",
        message: `Ainda não entrou dinheiro no caixa neste período, mas houve ${formatBRL(totalSaidasGeral)} em gastos.`,
      };
    }

    const gastosPor100 = totalRevenuePaid > 0 ? (totalSaidasGeral / totalRevenuePaid) * 100 : 0;

    if (lucroLiquidoReal < 0) {
      const faltaPor100 = Math.max(0, gastosPor100 - 100);
      return {
        status: "danger" as const,
        badge: "GASTOU MAIS DO QUE ENTROU",
        color: "border-rose-500/70 bg-gradient-to-r from-rose-950/85 via-[#220d17]/95 to-slate-950/95 shadow-[0_0_26px_rgba(244,63,94,0.25)]",
        badgeColor: "bg-rose-500/20 text-rose-300 border-rose-400/55",
        message: `De cada R$ 100 que entrou no caixa, você gastou R$ ${fmtNum(gastosPor100)} e faltou R$ ${fmtNum(faltaPor100)} para fechar a conta no azul.`,
      };
    }

    const sobraPor100 = Math.max(0, 100 - gastosPor100);

    if (sobraPor100 < 20) {
      return {
        status: "warning" as const,
        badge: "SOBRA APERTADA",
        color: "border-amber-400/70 bg-gradient-to-r from-amber-950/75 via-[#221908]/95 to-slate-950/95 shadow-[0_0_26px_rgba(250,204,21,0.22)]",
        badgeColor: "bg-amber-400/20 text-amber-200 border-amber-300/60",
        message: `De cada R$ 100 que entrou no caixa, R$ ${fmtNum(gastosPor100)} foi para pagar gastos e sobrou R$ ${fmtNum(sobraPor100)} livre no bolso.`,
      };
    }

    return {
      status: "success" as const,
      badge: "CAIXA SAUDÁVEL",
      color: "border-emerald-400/70 bg-gradient-to-r from-emerald-950/75 via-[#072119]/95 to-slate-950/95 shadow-[0_0_26px_rgba(16,185,129,0.24)]",
      badgeColor: "bg-emerald-400/20 text-emerald-200 border-emerald-300/60",
      message: `De cada R$ 100 que entrou no caixa, R$ ${fmtNum(gastosPor100)} foi para pagar gastos e sobrou R$ ${fmtNum(sobraPor100)} livre no bolso.`,
    };
  }, [faturamentoTotal, totalRevenuePaid, totalSaidasGeral, lucroLiquidoReal]);

  const faturamentoVendasRapidas = React.useMemo(() => {
    return (Array.isArray(filteredSales) ? filteredSales : [])
      .filter((s) => s.clientName === "Venda Rápida")
      .reduce((acc, s) => acc + s.totalValue, 0);
  }, [filteredSales]);

  const faturamentoVendasPadrao = React.useMemo(() => {
    return (Array.isArray(filteredSales) ? filteredSales : [])
      .filter((s) => s.clientName !== "Venda Rápida")
      .reduce((acc, s) => acc + s.totalValue, 0);
  }, [filteredSales]);

  // Aggregated top selling products memo based on filteredSales
  const topProducts = React.useMemo(() => {
    const productMap: Record<string, { description: string; quantity: number; totalValue: number; salesCount: number }> = {};
    
    (Array.isArray(filteredSales) ? filteredSales : []).forEach(sale => {
      if (Array.isArray(sale.items) && sale.items.length > 0) {
        sale.items.forEach(item => {
          const desc = item.description ? item.description.trim().toUpperCase() : "";
          if (!desc) return;
          if (!productMap[desc]) {
            productMap[desc] = {
              description: item.description,
              quantity: 0,
              totalValue: 0,
              salesCount: 0
            };
          }
          productMap[desc].quantity += item.quantity || 0;
          productMap[desc].totalValue += item.totalValue || 0;
          productMap[desc].salesCount += 1;
        });
      }
    });

    return Object.values(productMap).sort((a, b) => b.quantity - a.quantity);
  }, [filteredSales]);

  // Safe checks helper for dates inside list generators
  const listIsWithinRange = (dateStr: string) => {
    if (!dateStr) return false;
    const itemLocalDate = getLocalDateFromISO(dateStr);
    return itemLocalDate >= startDate && itemLocalDate <= endDate;
  };

  // Memo for Entries list (filtered by segment)
  const entriesList = React.useMemo(() => {
    const list: { id: string; date: string; clientName: string; method: string; amount: number; saleId: string }[] = [];
    safeSales.forEach(sale => {
      if (sale.isBudget || !matchesSaleSegment(sale)) return;
      if (Array.isArray(sale.payments) && sale.payments.length > 0) {
        sale.payments.forEach((payment, idx) => {
          if (listIsWithinRange(payment.date)) {
            list.push({
              id: `${sale.id}-p-${idx}`,
              date: payment.date,
              clientName: sale.clientName,
              method: payment.method || sale.paymentMethod || "dinheiro",
              amount: payment.amount,
              saleId: sale.id
            });
          }
        });
      } else {
        if (sale.downPayment > 0 && listIsWithinRange(sale.date)) {
          list.push({
            id: `${sale.id}-down`,
            date: sale.date,
            clientName: sale.clientName,
            method: sale.paymentMethod || "dinheiro",
            amount: sale.downPayment,
            saleId: sale.id
          });
        }
      }
    });
    return list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [safeSales, startDate, endDate, segmentFilter]);

  // Memo for Expenses list
  const expensesList = React.useMemo(() => {
    const list: { id: string; date: string; description: string; category: string; value: number }[] = [];
    
    // Add administrative expenses
    (Array.isArray(filteredExpenses) ? filteredExpenses : []).forEach(exp => {
      list.push({
        id: exp.id,
        date: exp.date,
        description: exp.description,
        category: exp.category || "Despesa Administrativa",
        value: exp.value
      });
    });

    // Add operational costs of standard sales
    (Array.isArray(filteredSales) ? filteredSales : []).forEach(sale => {
      const opCost = getSaleOperationCost(sale);
      if (opCost > 0) {
        list.push({
          id: `${sale.id}-opcost`,
          date: getSaleOrderDate(sale),
          description: `Custo Operacional de Produção - Venda de ${sale.clientName}`,
          category: "Custo Operacional",
          value: opCost
        });
      }
      if (sale.useMotoboy && sale.motoboyCost > 0) {
        list.push({
          id: `${sale.id}-motoboy`,
          date: getSaleOrderDate(sale),
          description: `Taxa / Custo de Motoboy - Entrega ${sale.clientName}`,
          category: "Logística / Entrega",
          value: sale.motoboyCost
        });
      }
    });

    return dedupeById(list).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [filteredExpenses, filteredSales]);

  // Memo for Profit list (Valor Bruto - Custos dos Itens/Peças)
  const profitList = React.useMemo(() => {
    return dedupeById(
      (Array.isArray(filteredSales) ? filteredSales : []).map(sale => {
        const opCost = getSaleTotalCost(sale);
        const grossValue = Number(sale.totalValue) || 0;
        const profit = Number((grossValue - opCost).toFixed(2));
        return {
          id: sale.id,
          date: sale.date,
          clientName: sale.clientName,
          totalValue: grossValue,
          opCost,
          profit
        };
      })
    ).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [filteredSales]);

  // Memo for Sales list
  const salesList = React.useMemo(() => {
    return dedupeById(
      (Array.isArray(filteredSales) ? filteredSales : []).map(sale => ({
        id: sale.id,
        date: sale.date,
        clientName: sale.clientName,
        paymentMethod: sale.paymentMethod || "dinheiro",
        totalValue: sale.totalValue
      }))
    ).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [filteredSales]);

  // PDF report specific for top selling products
  const handleDownloadTopProductsReport = () => {
    const doc = new jsPDF();
    const todayStr = new Date().toLocaleDateString("pt-BR");
    
    // Header design
    doc.setFillColor(15, 23, 42); // dark navy
    doc.rect(0, 0, 210, 38, "F");
    
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(company.tradingName ? company.tradingName.toUpperCase() : "RELATÓRIO FINANCEIRO", 14, 15);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(`Relatório de Produtos Mais Vendidos - Gerado em ${todayStr}`, 14, 21);
    doc.text(`Período: ${new Date(startDate + "T12:00:00").toLocaleDateString("pt-BR")} até ${new Date(endDate + "T12:00:00").toLocaleDateString("pt-BR")}`, 14, 26);
    
    let y = 48;
    
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("RANKING DE PRODUTOS MAIS VENDIDOS", 14, y);
    y += 8;

    // Table mapping
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, "F");
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text("Pos.", 17, y + 5.5);
    doc.text("Descrição do Produto / Serviço", 30, y + 5.5);
    doc.text("Qtde Vendida", 115, y + 5.5);
    doc.text("Faturamento", 145, y + 5.5);
    doc.text("% Qtd", 180, y + 5.5);
    y += 9;

    const totalQuantity = topProducts.reduce((acc, p) => acc + p.quantity, 0);

    if (topProducts.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text("Nenhum produto vendido localizado neste período.", 16, y + 5);
    } else {
      topProducts.forEach((prod, index) => {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        
        doc.setFont("helvetica", index < 3 ? "bold" : "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);

        const pos = `${index + 1}º`;
        const descTrunc = prod.description.length > 50 ? prod.description.slice(0, 48) + "..." : prod.description;
        const qty = `${prod.quantity}`;
        const fat = formatBRL(prod.totalValue);
        const percentage = totalQuantity > 0 ? `${((prod.quantity / totalQuantity) * 100).toFixed(1)}%` : "0%";

        doc.text(pos, 17, y + 4.5);
        doc.text(descTrunc, 30, y + 4.5);
        doc.text(qty, 115, y + 4.5);
        doc.text(fat, 145, y + 4.5);
        doc.text(percentage, 180, y + 4.5);

        doc.setDrawColor(241, 245, 249);
        doc.line(14, y + 6.5, 196, y + 6.5);
        y += 7;
      });
      
      // Print total sum footer
      y += 3;
      doc.setFillColor(248, 250, 252);
      doc.rect(14, y, 182, 8, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text("TOTAL GERAL DE PRODUTOS VENDIDOS", 20, y + 5.5);
      doc.text(`${totalQuantity}`, 115, y + 5.5);
      const totalFat = topProducts.reduce((acc, p) => acc + p.totalValue, 0);
      doc.text(formatBRL(totalFat), 145, y + 5.5);
    }

    doc.save(`Relatorio_Produtos_Mais_Vendidos_${activePreset}_${todayStr}.pdf`);
  };

  // Memoized Recharts timeline with automatic monthly grouping for periods > 31 days
  const chartTimeline = React.useMemo(() => {
    const monthNames = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
    const hasBounds = Boolean(startDate && endDate);
    const lo = hasBounds ? (startDate <= endDate ? startDate : endDate) : "";
    const hi = hasBounds ? (startDate <= endDate ? endDate : startDate) : "";
    const daysCount = hasBounds ? countDaysInclusive(lo, hi) : 999;

    const buildBuckets = (useMonthly: boolean) => {
      const groups: { [key: string]: { label: string; key: string; faturamento: number; entrou: number; despesas: number; lucro: number } } = {};

      const ensureBucket = (rawDate: string) => {
        if (!rawDate) return null;
        const ymd = getLocalDateFromISO(rawDate);
        if (!ymd || ymd.length < 10) return null;
        const key = useMonthly ? ymd.slice(0, 7) : ymd;
        if (!groups[key]) {
          let label: string;
          if (useMonthly) {
            const [yy, mm] = ymd.split("-");
            const monthIdx = Math.max(0, Math.min(11, parseInt(mm, 10) - 1));
            label = `${monthNames[monthIdx]}/${yy.slice(2)}`;
          } else {
            const [, mm, dd] = ymd.split("-");
            label = `${dd}/${mm}`;
          }
          groups[key] = { label, key, faturamento: 0, entrou: 0, despesas: 0, lucro: 0 };
        }
        return groups[key];
      };

      // Record gross sales & operation costs on the sale's order date (respecting segmentFilter)
      (Array.isArray(filteredSales) ? filteredSales : []).forEach((sale) => {
        const orderDate = getSaleOrderDate(sale) || sale.date;
        const bucket = ensureBucket(orderDate);
        if (!bucket) return;
        bucket.faturamento += Number(sale.totalValue) || 0;
        bucket.despesas += getSaleTotalCost(sale);
      });

      // Record real cash inflow received by payment date (exact same rule as totalRevenuePaid)
      safeSales.forEach((sale) => {
        if (sale.isBudget || !matchesSaleSegment(sale)) return;
        if (Array.isArray(sale.payments) && sale.payments.length > 0) {
          sale.payments.forEach((payment) => {
            if (isWithinRange(payment.date)) {
              const bucket = ensureBucket(payment.date);
              if (bucket) bucket.entrou += Number(payment.amount) || 0;
            }
          });
        } else if ((Number(sale.downPayment) || 0) > 0 && doesSaleCostMatchPeriod(sale, isWithinRange)) {
          const bucket = ensureBucket(getSaleOrderDate(sale) || sale.date);
          if (bucket) bucket.entrou += Number(sale.downPayment) || 0;
        }
      });

      (Array.isArray(filteredExpenses) ? filteredExpenses : []).forEach((exp) => {
        const bucket = ensureBucket(exp.date);
        if (!bucket) return;
        bucket.despesas += Number(exp.value) || 0;
      });

      Object.keys(groups).forEach((k) => {
        groups[k].entrou = Number(groups[k].entrou.toFixed(2));
        groups[k].despesas = Number(groups[k].despesas.toFixed(2));
        groups[k].lucro = Number((groups[k].entrou - groups[k].despesas).toFixed(2));
      });

      return Object.keys(groups)
        .sort()
        .map((k) => groups[k]);
    };

    const startMonthly = !hasBounds || daysCount > 31;
    let data = buildBuckets(startMonthly);
    let isMonthly = startMonthly;
    if (!isMonthly && data.length > 31) {
      isMonthly = true;
      data = buildBuckets(true);
    }

    return { data, isMonthly };
  }, [startDate, endDate, filteredSales, filteredExpenses, safeSales, matchesSaleSegment, isWithinRange]);

  const chartData = chartTimeline.data;
  const isChartMonthly = chartTimeline.isMonthly;

  const entriesBreakdownTotals = React.useMemo(() => {
    let normal = 0;
    let rapida = 0;
    entriesList.forEach((e) => {
      if (e.clientName === "Venda Rápida") rapida += Number(e.amount) || 0;
      else normal += Number(e.amount) || 0;
    });
    return { normal, rapida };
  }, [entriesList]);

  const triggerHiddenIframePrint = (doc: jsPDF) => {
    if (typeof document === "undefined") return;
    try {
      doc.autoPrint();
    } catch {}
    const blob = doc.output("blob");
    const blobUrl = URL.createObjectURL(blob);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.style.visibility = "hidden";
    iframe.onload = () => {
      try {
        const win = iframe.contentWindow;
        if (win) {
          win.focus();
          setTimeout(() => {
            win.print();
          }, 160);
        }
      } finally {
        window.setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(blobUrl);
        }, 60000);
      }
    };
    iframe.src = blobUrl;
    document.body.appendChild(iframe);
  };

  // PDF Generator Block (respects both date range and active segmentFilter)
  const handleDownLoadPdfReport = (
    customStart?: string,
    customEnd?: string,
    reportTitleSuffix?: string,
    outputMode: "download" | "print" = "download"
  ) => {
    const activeStart = customStart !== undefined ? customStart : startDate;
    const activeEnd = customEnd !== undefined ? customEnd : endDate;

    const formattedStart = activeStart
      ? new Date(activeStart + "T12:00:00").toLocaleDateString("pt-BR")
      : "Início";
    const formattedEnd = activeEnd
      ? new Date(activeEnd + "T12:00:00").toLocaleDateString("pt-BR")
      : "Hoje";
    const docDate = new Date().toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    const isWithinCustomRange = (dateStr: string) => {
      if (!dateStr) return false;
      const targetDate = getLocalDateFromISO(dateStr);
      if (!targetDate) return false;

      const todayStr = getTodayDateString();
      const yesterdayStr = shiftYmd(todayStr, -1);
      const weekStartStr = shiftYmd(todayStr, -6);

      if (activePreset === "all" && !customStart && !customEnd) {
        return true;
      }
      if (activePreset === "today" && !customStart && !customEnd) {
        return targetDate === todayStr;
      }
      if (activePreset === "yesterday" && !customStart && !customEnd) {
        return targetDate === yesterdayStr;
      }
      if (activePreset === "week" && !customStart && !customEnd) {
        return targetDate >= weekStartStr && targetDate <= todayStr;
      }
      if (activeStart && activeEnd) {
        const lo = activeStart <= activeEnd ? activeStart : activeEnd;
        const hi = activeStart <= activeEnd ? activeEnd : activeStart;
        return targetDate >= lo && targetDate <= hi;
      }
      if (activeStart) return targetDate >= activeStart;
      if (activeEnd) return targetDate <= activeEnd;
      return true;
    };

    const pdfSales = safeSales.filter(
      (s) => !s.isBudget && doesSaleMatchPeriod(s, isWithinCustomRange) && matchesSaleSegment(s)
    );
    const pdfExpenses = safeExpenses.filter((e) => {
      const inRange = isWithinCustomRange(e.date);
      const isWithdrawal = e.description && /retirada|sangria/i.test(e.description);
      return inRange && !isWithdrawal && matchesExpenseSegment(e);
    });

    // Calculations for KPI numbers inside PDF
    const pdfFaturamentoTotal = pdfSales.reduce((acc, s) => acc + (Number(s.totalValue) || 0), 0);
    const pdfTotalSinalRecebido = pdfSales.reduce((acc, s) => acc + (Number(s.downPayment) || 0), 0);
    const pdfTotalSaldoDevedor = pdfSales.reduce((acc, s) => acc + (Number(s.balanceDue) || 0), 0);
    const pdfTotalDescontoConcedido = pdfSales.reduce((acc, s) => acc + (Number(s.discount) || 0), 0);

    // Real cash inflow received within the filtered period & segment ("Recebido em Caixa") for PDF
    let pdfTotalRevenuePaid = 0;
    const pdfEntries: { date: string; clientName: string; method: string; amount: number }[] = [];

    safeSales.forEach(sale => {
      if (sale.isBudget || !matchesSaleSegment(sale)) return;
      if (Array.isArray(sale.payments) && sale.payments.length > 0) {
        sale.payments.forEach(payment => {
          if (isWithinCustomRange(payment.date)) {
            const pAmt = Number(payment.amount) || 0;
            pdfTotalRevenuePaid += pAmt;
            pdfEntries.push({
              date: payment.date,
              clientName: sale.clientName,
              method: payment.method || sale.paymentMethod || "dinheiro",
              amount: pAmt
            });
          }
        });
      } else {
        const downAmt = Number(sale.downPayment) || 0;
        if (downAmt > 0 && isWithinCustomRange(sale.date)) {
          pdfTotalRevenuePaid += downAmt;
          pdfEntries.push({
            date: sale.date,
            clientName: sale.clientName,
            method: sale.paymentMethod || "dinheiro",
            amount: downAmt
          });
        }
      }
    });

    // Sort PDF entries by date oldest first
    pdfEntries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const pdfTotalCustosOp = pdfSales.reduce((acc, s) => acc + getSaleTotalCost(s), 0);
    const pdfTotalDespesasGerais = pdfExpenses.reduce((acc, e) => acc + (Number(e.value) || 0), 0);
    const pdfTotalSaidasGeral = pdfTotalCustosOp + pdfTotalDespesasGerais;

    const pdfLucroLiquidoReal = pdfFaturamentoTotal - pdfTotalSaidasGeral;
    const pdfMargemLucro = pdfFaturamentoTotal > 0 ? (pdfLucroLiquidoReal / pdfFaturamentoTotal) * 100 : 0;
    const pdfSalesCount = pdfSales.length;
    const pdfTicketMedio = pdfSalesCount > 0 ? pdfFaturamentoTotal / pdfSalesCount : 0;
    const pdfProporcaoGastos = pdfFaturamentoTotal > 0 ? (pdfTotalSaidasGeral / pdfFaturamentoTotal) * 100 : 0;
    const pdfProporcaoLucro = pdfFaturamentoTotal > 0 ? (Math.max(0, pdfLucroLiquidoReal) / pdfFaturamentoTotal) * 100 : 0;

    const doc = new jsPDF();
    // Elegant header
    doc.setFillColor(15, 23, 42); // slate navy background header block
    doc.rect(0, 0, 210, 44, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(255, 255, 255);
    doc.text((company.tradingName || "SISTEMA NÚCLEO").toUpperCase(), 14, 17);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(56, 189, 248); // light blue
    const themeLabel = reportTitleSuffix 
      ? `RELATÓRIO DE COMPROVAÇÃO DE RESULTADOS (${reportTitleSuffix.toUpperCase()})` 
      : "RELATÓRIO FINANCEIRO DE ENTRADAS, SAÍDAS E LUCROS";
    doc.text(themeLabel, 14, 24);
    doc.text(`Período: ${formattedStart} até ${formattedEnd}  |  Segmento: ${segmentFilter.toUpperCase()}`, 14, 31);

    doc.setTextColor(156, 163, 175);
    doc.text(`Gerado em: ${docDate}`, 140, 38);

    let y = 52;

    // Check page break utility
    const checkPageBreak = (neededSpace: number) => {
      if (y + neededSpace > 280) {
        doc.addPage();
        y = 20;
        return true;
      }
      return false;
    };

    // SECTION 1: DIAGNÓSTICO DE SAÚDE FINANCEIRA & TICKET MÉDIO
    checkPageBreak(38);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("1. DIAGNÓSTICO DE SAÚDE FINANCEIRA & TICKET MÉDIO", 14, y);
    y += 5;

    // Dynamic color setup based on health status
    let bgR = 240, bgG = 253, bgB = 244; // Green
    let borderR = 16, borderG = 185, borderB = 129;
    let statusText = "🚀 MODO VENDAS EM ALTA • SAÚDE FINANCEIRA EXCELENTE";
    let statusTip = `As vendas em ${segmentFilter} totalizaram ${formatBRL(pdfFaturamentoTotal)} com margem líquida real de ${pdfMargemLucro.toFixed(1)}%. Gastos controlados em ${pdfProporcaoGastos.toFixed(1)}%.`;

    if (pdfLucroLiquidoReal < 0 || pdfTotalSaidasGeral > pdfFaturamentoTotal) {
      bgR = 254; bgG = 242; bgB = 242; // Red
      borderR = 239; borderG = 68; borderB = 68;
      statusText = "🚨 MODO ALERTA VERMELHO • GASTOS SUPERARAM AS VENDAS";
      statusTip = `Atenção (${segmentFilter})! Gastos (${formatBRL(pdfTotalSaidasGeral)}) superaram o valor bruto vendido (${formatBRL(pdfFaturamentoTotal)}). Déficit: ${formatBRL(Math.abs(pdfLucroLiquidoReal))}.`;
    } else if (pdfMargemLucro < 25 || pdfProporcaoGastos > 75) {
      bgR = 254; bgG = 252; bgB = 232; // Yellow
      borderR = 245; borderG = 158; borderB = 11;
      statusText = "⚠️ MODO ATENÇÃO • MARGEM DE LUCRO COMPROMETIDA";
      statusTip = `Os gastos consumiram ${pdfProporcaoGastos.toFixed(1)}% do valor bruto em ${segmentFilter}. Lucro real: ${formatBRL(pdfLucroLiquidoReal)} (${pdfMargemLucro.toFixed(1)}%).`;
    }

    // Render Diagnostic Box
    doc.setFillColor(bgR, bgG, bgB);
    doc.rect(14, y, 182, 28, "F");
    doc.setDrawColor(borderR, borderG, borderB);
    doc.rect(14, y, 182, 28, "S");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(statusText, 18, y + 6);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    doc.text(`TICKET MÉDIO POR VENDA: ${formatBRL(pdfTicketMedio)}`, 18, y + 12);
    doc.text(`TOTAL DE VENDAS: ${pdfSalesCount} pedidos`, 105, y + 12);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(statusTip, 18, y + 18);
    doc.text(`• Valor Bruto (Verde): ${formatBRL(pdfFaturamentoTotal)} | Gastos Totais (Vermelho): ${formatBRL(pdfTotalSaidasGeral)} | Lucro Real (Amarelo): ${formatBRL(Math.max(0, pdfLucroLiquidoReal))}`, 18, y + 23);

    y += 34;

    // SECTION 2: PROPORÇÃO VISUAL (GRÁFICO DE PIZZA EM BLOCOS COLORIDOS)
    checkPageBreak(25);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("2. RESUMO DE PROPORÇÃO FINANCEIRA (GRÁFICO DE PIZZA)", 14, y);
    y += 5;

    // Block 1: Valor Bruto (Verde)
    doc.setFillColor(240, 253, 244);
    doc.rect(14, y, 58, 18, "F");
    doc.setDrawColor(16, 185, 129);
    doc.rect(14, y, 58, 18, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(22, 101, 52);
    doc.text("VALOR BRUTO (VENDAS)", 17, y + 5);
    doc.setFontSize(9);
    doc.text(formatBRL(pdfFaturamentoTotal), 17, y + 11);
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "normal");
    doc.text(`Recebido em Caixa: ${formatBRL(pdfTotalRevenuePaid)}`, 17, y + 15);

    // Block 2: Gastos Totais (Vermelho)
    doc.setFillColor(254, 242, 242);
    doc.rect(76, y, 58, 18, "F");
    doc.setDrawColor(239, 68, 68);
    doc.rect(76, y, 58, 18, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(153, 27, 27);
    doc.text("GASTOS TOTAIS (VERMELHO)", 79, y + 5);
    doc.setFontSize(9);
    doc.text(formatBRL(pdfTotalSaidasGeral), 79, y + 11);
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "normal");
    doc.text(`${pdfProporcaoGastos.toFixed(1)}% do Valor Bruto`, 79, y + 15);

    // Block 3: Lucro Real (Amarelo / Vermelho se negativo)
    doc.setFillColor(pdfLucroLiquidoReal < 0 ? 254 : 254, pdfLucroLiquidoReal < 0 ? 242 : 252, pdfLucroLiquidoReal < 0 ? 242 : 232);
    doc.rect(138, y, 58, 18, "F");
    doc.setDrawColor(pdfLucroLiquidoReal < 0 ? 239 : 245, pdfLucroLiquidoReal < 0 ? 68 : 158, pdfLucroLiquidoReal < 0 ? 68 : 11);
    doc.rect(138, y, 58, 18, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(pdfLucroLiquidoReal < 0 ? 153 : 113, pdfLucroLiquidoReal < 0 ? 27 : 63, pdfLucroLiquidoReal < 0 ? 27 : 18);
    doc.text(pdfLucroLiquidoReal < 0 ? "DÉFICIT NO PERÍODO" : "LUCRO REAL (AMARELO)", 141, y + 5);
    doc.setFontSize(9);
    doc.text(formatBRL(pdfLucroLiquidoReal), 141, y + 11);
    doc.setFontSize(6.5);
    doc.setFont("helvetica", "normal");
    doc.text(pdfLucroLiquidoReal < 0 ? "Gastos > Vendas" : `${pdfProporcaoLucro.toFixed(1)}% Margem Real`, 141, y + 15);

    y += 24;

    // SECTION 3: DEMONSTRATIVO FINANCEIRO CONSOLIDADO
    checkPageBreak(15);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("3. DEMONSTRATIVO FINANCEIRO CONSOLIDADO", 14, y);
    y += 6;

    // Draw grid headers
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("Indicador Financeiro", 16, y + 5);
    doc.text("Valor Calculado", 150, y + 5);
    y += 7;

    const indicators = [
      { name: "Faturamento Bruto (Total de Vendas)", val: formatBRL(pdfFaturamentoTotal), isBold: true },
      { name: "Entradas / Sinais (Dinheiro Líquido em Caixa)", val: formatBRL(pdfTotalRevenuePaid), isBold: true, isHighlight: true },
      { name: "  (-) Custos Operacionais das Vendas", val: formatBRL(pdfTotalCustosOp), isBold: false },
      { name: "  (-) Despesas Gerais Administrativas", val: formatBRL(pdfTotalDespesasGerais), isBold: false },
      { name: "  (=) Total de Saídas / Custos Gerais", val: formatBRL(pdfTotalSaidasGeral), isBold: true },
      { name: "Lucro Líquido Real no Período", val: formatBRL(pdfLucroLiquidoReal), isBold: true, isHighlight: true },
      { name: "Sinal / Entrada Recebida em Mão", val: formatBRL(pdfTotalSinalRecebido), isBold: false },
      { name: "Saldo Residual (Contas a Receber)", val: formatBRL(pdfTotalSaldoDevedor), isBold: false },
      { name: "Descontos Concedidos aos Clientes", val: formatBRL(pdfTotalDescontoConcedido), isBold: false },
      { name: "Margem de Lucro (% sobre Faturamento)", val: `${pdfMargemLucro.toFixed(1)}%`, isBold: true }
    ];

    indicators.forEach((ind) => {
      checkPageBreak(8);
      if (ind.isHighlight) {
        doc.setFillColor(240, 253, 244); // light lime green
        doc.rect(14, y, 182, 7, "F");
      }
      doc.setFont("helvetica", ind.isBold ? "bold" : "normal");
      doc.setFontSize(8.5);
      if (ind.isHighlight) {
        doc.setTextColor(22, 101, 52);
      } else {
        doc.setTextColor(15, 23, 42);
      }
      doc.text(ind.name, 16, y + 5);
      doc.text(ind.val, 150, y + 5);
      
      // dotted guideline
      doc.setDrawColor(226, 232, 240);
      doc.line(14, y + 7, 196, y + 7);
      y += 7;
    });

    y += 4;

    // Section 4: Detailed entries list
    checkPageBreak(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("4. REGISTRO DETALHADO DE ENTRADAS EM CAIXA (RECEBIMENTOS)", 14, y);
    y += 5;

    doc.setFillColor(15, 23, 42);
    doc.rect(14, y, 182, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text("Data", 16, y + 4.5);
    doc.text("Cliente", 34, y + 4.5);
    doc.text("Meio de Pagamento", 100, y + 4.5);
    doc.text("Valor Recebido", 164, y + 4.5);
    y += 6;

    if (pdfEntries.length === 0) {
      checkPageBreak(10);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Nenhuma entrada ou recebimento de caixa localizado neste período.", 16, y + 5);
      y += 8;
    } else {
      pdfEntries.forEach((entry) => {
        checkPageBreak(5.5);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);

        const dStr = new Date(entry.date).toLocaleDateString("pt-BR");
        const clientTrunc = entry.clientName.length > 35 ? entry.clientName.slice(0, 33) + "..." : entry.clientName;
        const method = entry.method.toUpperCase();

        doc.text(dStr, 16, y + 4);
        doc.text(clientTrunc, 34, y + 4);
        doc.text(method, 100, y + 4);
        doc.text(formatBRL(entry.amount), 164, y + 4);

        doc.setDrawColor(241, 245, 249);
        doc.line(14, y + 5.5, 196, y + 5.5);
        y += 5.5;
      });

      // Section 2 Total Row
      checkPageBreak(10);
      doc.setFillColor(241, 245, 249);
      doc.rect(14, y, 182, 6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text("TOTAL DE ENTRADAS RECEBIDAS NO PERÍODO:", 16, y + 4.5);
      doc.text(formatBRL(pdfTotalRevenuePaid), 164, y + 4.5);
      y += 9;
    }

    y += 4;

    // Section 5: Detailed transactions list
    checkPageBreak(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("5. REGISTRO DETALHADO DE VENDAS (FATURAMENTO BRUTO)", 14, y);
    y += 5;

    // Table mapping
    doc.setFillColor(15, 23, 42);
    doc.rect(14, y, 182, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text("Data", 16, y + 4.5);
    doc.text("Cliente", 34, y + 4.5);
    doc.text("Pagamento", 90, y + 4.5);
    doc.text("Faturamento", 124, y + 4.5);
    doc.text("Custos", 154, y + 4.5);
    doc.text("Lucro Líq.", 178, y + 4.5);
    y += 6;

    if (pdfSales.length === 0) {
      checkPageBreak(10);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Nenhuma venda faturada localizada neste período.", 16, y + 5);
      y += 8;
    } else {
      let totalVendaOpCost = 0;
      let totalVendaNetProfit = 0;

      pdfSales.forEach((sale) => {
        checkPageBreak(5.5);
        
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);

        const dStr = new Date(sale.date).toLocaleDateString("pt-BR");
        const clientTrunc = sale.clientName.length > 28 ? sale.clientName.slice(0, 26) + "..." : sale.clientName;
        const method = (sale.paymentMethod || "dinheiro").toUpperCase();
        
        const opCost = getSaleOperationCost(sale);
        const netProfitValue = sale.totalValue - opCost - (sale.useMotoboy ? sale.motoboyCost : 0);
        
        totalVendaOpCost += opCost;
        totalVendaNetProfit += netProfitValue;

        doc.text(dStr, 16, y + 4);
        doc.text(clientTrunc, 34, y + 4);
        doc.text(method, 90, y + 4);
        doc.text(formatBRL(sale.totalValue), 124, y + 4);
        doc.text(formatBRL(opCost), 154, y + 4);
        doc.text(formatBRL(netProfitValue), 178, y + 4);

        doc.setDrawColor(241, 245, 249);
        doc.line(14, y + 5.5, 196, y + 5.5);
        y += 5.5;
      });

      // Section 3 Total Row
      checkPageBreak(10);
      doc.setFillColor(241, 245, 249);
      doc.rect(14, y, 182, 6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text("TOTAL DE VENDAS / FATURAMENTO:", 16, y + 4.5);
      doc.text(formatBRL(pdfFaturamentoTotal), 124, y + 4.5);
      doc.text(formatBRL(totalVendaOpCost), 154, y + 4.5);
      doc.text(formatBRL(totalVendaNetProfit), 178, y + 4.5);
      y += 9;
    }

    y += 4;
    // Section 6: Detailed expenses & costs list
    checkPageBreak(20);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("6. DETALHAMENTO DE DESPESAS E CUSTOS (SAÍDAS)", 14, y);
    y += 5;

    doc.setFillColor(15, 23, 42);
    doc.rect(14, y, 182, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text("Data", 16, y + 4.5);
    doc.text("Descrição da Despesa / Custo", 36, y + 4.5);
    doc.text("Categoria", 120, y + 4.5);
    doc.text("Valor Pago", 164, y + 4.5);
    y += 6;

    // Build unified expenses & operational costs list for PDF
    const pdfExpensesAndCosts: { date: string; description: string; category: string; value: number }[] = [];
    pdfExpenses.forEach(exp => {
      pdfExpensesAndCosts.push({
        date: exp.date,
        description: exp.description,
        category: exp.category || "Despesa Administrativa",
        value: exp.value
      });
    });
    pdfSales.forEach(sale => {
      const opCost = getSaleOperationCost(sale);
      if (opCost > 0) {
        pdfExpensesAndCosts.push({
          date: getSaleOrderDate(sale),
          description: `Custo de Produção - Venda de ${sale.clientName}`,
          category: "Custo Operacional",
          value: opCost
        });
      }
      if (sale.useMotoboy && sale.motoboyCost > 0) {
        pdfExpensesAndCosts.push({
          date: getSaleOrderDate(sale),
          description: `Custo de Entrega / Motoboy - Venda de ${sale.clientName}`,
          category: "Logística",
          value: sale.motoboyCost
        });
      }
    });

    // Sort PDF expenses and costs chronologically
    pdfExpensesAndCosts.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    if (pdfExpensesAndCosts.length === 0) {
      checkPageBreak(10);
      doc.setFont("helvetica", "italic");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("Nenhuma despesa ou custo registrado neste período.", 16, y + 5);
      y += 8;
    } else {
      pdfExpensesAndCosts.forEach((item) => {
        checkPageBreak(5.5);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(15, 23, 42);

        const dStr = new Date(item.date + (item.date.includes("T") ? "" : "T12:00:00")).toLocaleDateString("pt-BR");
        const descTrunc = item.description.length > 50 ? item.description.slice(0, 48) + "..." : item.description;
        const cat = item.category.toUpperCase();

        doc.text(dStr, 16, y + 4);
        doc.text(descTrunc, 36, y + 4);
        doc.text(cat, 120, y + 4);
        doc.text(formatBRL(item.value), 164, y + 4);

        doc.setDrawColor(241, 245, 249);
        doc.line(14, y + 5.5, 196, y + 5.5);
        y += 5.5;
      });

      // Section 4 Total Row
      checkPageBreak(10);
      doc.setFillColor(241, 245, 249);
      doc.rect(14, y, 182, 6, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(15, 23, 42);
      doc.text("TOTAL DE GASTOS / SAÍDAS NO PERÍODO:", 16, y + 4.5);
      doc.text(formatBRL(pdfTotalSaidasGeral), 164, y + 4.5);
      y += 9;
    }

    // Centered footer signature
    checkPageBreak(25);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Comprovante Financeiro de uso interno para planejamento da empresa.`, 14, y + 10);
    doc.text(`Software de Gestão Núcleo v1.0.0`, 14, y + 14);

    const suffix = reportTitleSuffix ? `_${reportTitleSuffix}` : "";
    const segSlug =
      segmentFilter === "Tudo Junto"
        ? "Tudo_Junto"
        : segmentFilter.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (outputMode === "print") {
      triggerHiddenIframePrint(doc);
    } else {
      doc.save(`Relatorio_Financeiro_${segSlug}${suffix}_${activeStart}_a_${activeEnd}.pdf`);
    }
  };

  const handleDownloadAccessReport = () => {
    const doc = new jsPDF();
    const todayStr = new Date().toLocaleDateString("pt-BR");
    
    // Header design
    doc.setFillColor(15, 23, 42); // dark navy
    doc.rect(0, 0, 210, 38, "F");
    
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text(company.tradingName ? company.tradingName.toUpperCase() : "RELATÓRIO FINANCEIRO", 14, 15);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text(`Relatório de Acessos e Abertura de Caixa - Gerado em ${todayStr}`, 14, 21);
    
    let y = 48;
    
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("REGISTRO DE ACESSOS E ABERTURA DE CAIXA", 14, y);
    y += 8;

    // Table headers
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 8, "F");
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text("Status", 17, y + 5.5);
    doc.text("Responsável / Operador", 40, y + 5.5);
    doc.text("Abertura", 100, y + 5.5);
    doc.text("Valor Inicial", 145, y + 5.5);
    doc.text("Fechamento", 170, y + 5.5);
    y += 9;

    const allSessions: CashRegisterSession[] = [];
    if (cashRegister?.currentSession) {
      allSessions.push(cashRegister.currentSession);
    }
    if (Array.isArray(cashRegister?.history)) {
      allSessions.push(...cashRegister.history);
    }

    // Sort by newest opening first
    allSessions.sort((a, b) => new Date(b.dataAbertura).getTime() - new Date(a.dataAbertura).getTime());

    if (allSessions.length === 0) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text("Nenhum registro de acesso de caixa localizado.", 16, y + 5);
    } else {
      allSessions.forEach((session, index) => {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);

        const status = (session.status || "aberto").toUpperCase();
        const op = (session.operador || "Operador").toUpperCase();
        const dateOpen = new Date(session.dataAbertura).toLocaleString("pt-BR");
        const valIni = formatBRL(session.valorAbertura || 0);
        const dateClose = session.dataFechamento ? new Date(session.dataFechamento).toLocaleString("pt-BR") : "Ativo";

        doc.text(status, 17, y + 4.5);
        doc.text(op.length > 25 ? op.slice(0, 23) + "..." : op, 40, y + 4.5);
        doc.text(dateOpen, 100, y + 4.5);
        doc.text(valIni, 145, y + 4.5);
        doc.text(dateClose, 170, y + 4.5);

        doc.setDrawColor(241, 245, 249);
        doc.line(14, y + 6.5, 196, y + 6.5);
        y += 7;
      });
    }

    doc.save(`Relatorio_Acessos_Caixa_${todayStr}.pdf`);
  };

  const CustomChartTooltip = ({ active, payload, label }: any) => {
    const safePayload = Array.isArray(payload) ? payload : [];
    if (active && safePayload.length > 0) {
      return (
        <div className="bg-slate-950 border border-slate-850 p-3 rounded-xl shadow-2xl font-sans text-[11px] text-left">
          <p className="text-slate-350 font-bold mb-1 border-b border-slate-800 pb-1 uppercase tracking-wider">{label}</p>
          {safePayload.map((entry: any, index: number) => (
            <p key={index} style={{ color: entry.color }} className="flex justify-between gap-6 py-0.5">
              <span className="font-semibold">{entry.name}:</span>
              <span className="font-mono font-bold">{formatBRL(entry.value)}</span>
            </p>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div id="financial-reports-panel" className="space-y-4 md:space-y-6 max-w-full overflow-x-hidden">
      {/* Tab selection */}
      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-1.5 font-sans">
        <button
          type="button"
          onClick={() => setActiveReportTab("financeiro")}
          className={`py-2 px-3 md:px-4 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
            activeReportTab === "financeiro"
              ? "bg-brand-magenta text-white shadow-md shadow-brand-magenta/15"
              : "bg-slate-900 text-slate-400 hover:bg-slate-850 hover:text-slate-200"
          }`}
        >
          📊 Demonstrativo Financeiro
        </button>
        <button
          type="button"
          onClick={() => setActiveReportTab("auditoria_atendente")}
          className={`py-2 px-3 md:px-4 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
            activeReportTab === "auditoria_atendente"
              ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20 font-black"
              : "bg-slate-900 text-emerald-400/90 hover:bg-slate-850 hover:text-emerald-300 border border-emerald-950"
          }`}
        >
          <span>🛡️ Auditoria do Atendente (Anti-Fraude)</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveReportTab("consultor")}
          className={`py-2 px-3 md:px-4 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
            activeReportTab === "consultor"
              ? "bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white shadow-md shadow-fuchsia-500/25 font-black border border-cyan-300/50"
              : "bg-slate-900 text-fuchsia-300 hover:bg-slate-850 hover:text-white border border-fuchsia-500/30"
          }`}
        >
          <span>🧠 Consultor Financeiro & Detector de Riscos</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveReportTab("acessos")}
          className={`py-2 px-3 md:px-4 text-xs font-bold uppercase tracking-wider rounded-lg transition-all cursor-pointer ${
            activeReportTab === "acessos"
              ? "bg-brand-magenta text-white shadow-md shadow-brand-magenta/15"
              : "bg-slate-900 text-slate-400 hover:bg-slate-850 hover:text-slate-200"
          }`}
        >
          🔐 Relatório de Acesso e Abertura
        </button>
      </div>

      {activeReportTab === "consultor" ? (
        <FinancialConsultant sales={sales} expenses={expenses} formatBRL={formatBRL} />
      ) : activeReportTab === "financeiro" ? (
        <>
          {/* Title Header with Print & PDF buttons */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 md:gap-3.5 bg-slate-950/45 p-3.5 md:p-4 rounded-xl border border-slate-850 font-sans">
        <div className="text-left">
          <h2 className="text-sm font-extrabold uppercase text-white tracking-widest flex items-center gap-2">
            📊 Relatórios Financeiros Consolidados
          </h2>
          <p className="text-xs text-slate-400 mt-1">Gere demonstrativos de fluxo de caixa, custos e lucros por segmento com análise histórica</p>
        </div>
        
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            onClick={() => handleDownLoadPdfReport(undefined, undefined, undefined, "print")}
            className="flex-1 md:flex-initial py-2 px-4 bg-slate-900 hover:bg-slate-800 text-cyan-300 font-bold text-[11px] uppercase rounded-xl border border-cyan-500/40 transition-all duration-200 flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <Printer className="h-4 w-4 text-cyan-400" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownLoadPdfReport(undefined, undefined, undefined, "download")}
            className="flex-1 md:flex-initial py-2 px-4 bg-violet-650 hover:bg-violet-700 text-white font-bold text-[11px] uppercase rounded-xl border border-violet-550 transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-violet-950/40 shrink-0 cursor-pointer"
          >
            <FileDown className="h-4 w-4 text-violet-200" />
            <span>Gerar PDF</span>
          </button>
        </div>
      </div>

      {/* Top Segment Filter Buttons (Tudo Junto, Gráfica, Papelaria, Celular) */}
      <div className="bg-slate-950/75 p-2.5 md:p-3 rounded-xl border border-slate-850 font-sans">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400 shrink-0">
            Filtrar por Segmento:
          </span>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 w-full sm:w-auto">
            {(activeSegments.length <= 1
              ? activeSegments
              : (["Tudo Junto", ...activeSegments] as ReadonlyArray<"Tudo Junto" | BusinessSegment>)
            ).map((seg) => {
              const isSelected = segmentFilter === seg;
              const activeCls =
                seg === "Tudo Junto"
                  ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-cyan-300/60 shadow-[0_0_12px_rgba(34,211,238,0.25)]"
                  : seg === "Gráfica"
                  ? "bg-brand-magenta text-white border-brand-magenta shadow-[0_0_12px_rgba(255,0,127,0.25)]"
                  : seg === "Papelaria"
                  ? "bg-emerald-600 text-white border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                  : "bg-sky-600 text-white border-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.25)]";
              return (
                <button
                  key={seg}
                  type="button"
                  onClick={() => setSegmentFilter(seg)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                    isSelected
                      ? activeCls
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:bg-slate-850"
                  }`}
                >
                  {seg === "Tudo Junto"
                    ? "🌐 Tudo Junto"
                    : seg === "Gráfica"
                    ? "🖨️ Gráfica"
                    : seg === "Papelaria"
                    ? "✏️ Papelaria"
                    : "📱 Celular"}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Barra Reorganizada de Filtros de Período e Modo de Exibição (100% Largura) */}
      <div className="w-full rounded-2xl p-[1px] bg-gradient-to-r from-cyan-400/55 via-slate-700/45 to-pink-500/55 shadow-[0_0_24px_rgba(34,211,238,0.12),0_0_24px_rgba(236,72,153,0.12)]">
        <div className="w-full rounded-[15px] bg-[#0a1224]/95 p-3.5 md:p-4 font-sans">
          {/* LINHA SUPERIOR: 3 Blocos Bem Distribuídos */}
          <div className="flex flex-wrap items-end justify-between gap-3 w-full">
            {/* Bloco Esquerdo: Filtro Rápido */}
            <div className="space-y-1.5 text-left min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-cyan-300 block">
                Filtro Rápido:
              </span>
              <div className="flex flex-wrap items-center gap-1.5 md:gap-2">
                {/* BUTTON DO DIA */}
                <div className={`inline-flex items-center rounded-xl border text-xs overflow-hidden transition-all duration-200 ${
                  activePreset === "today"
                    ? "bg-gradient-to-r from-cyan-500/30 to-sky-500/20 border-cyan-300 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                    : "bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}>
                  <button
                    type="button"
                    onClick={() => applyPreset("today")}
                    className="py-2 px-3 font-bold select-none cursor-pointer outline-none transition-colors border-r border-slate-700/60 whitespace-nowrap"
                  >
                    Do Dia
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const targetDay = getTodayDateString();
                      handleDownLoadPdfReport(targetDay, targetDay, "Diario");
                    }}
                    title="Gerar PDF do Dia"
                    className="py-2 px-2 hover:bg-cyan-500/25 hover:text-white transition-colors cursor-pointer outline-none"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* BUTTON ONTEM */}
                <div className={`inline-flex items-center rounded-xl border text-xs overflow-hidden transition-all duration-200 ${
                  activePreset === "yesterday"
                    ? "bg-gradient-to-r from-cyan-500/30 to-sky-500/20 border-cyan-300 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                    : "bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}>
                  <button
                    type="button"
                    onClick={() => applyPreset("yesterday")}
                    className="py-2 px-3 font-bold select-none cursor-pointer outline-none transition-colors border-r border-slate-700/60 whitespace-nowrap"
                  >
                    Ontem
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const yDay = shiftYmd(getTodayDateString(), -1);
                      handleDownLoadPdfReport(yDay, yDay, "Ontem");
                    }}
                    title="Gerar PDF de Ontem"
                    className="py-2 px-2 hover:bg-cyan-500/25 hover:text-white transition-colors cursor-pointer outline-none"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* BUTTON DA SEMANA */}
                <div className={`inline-flex items-center rounded-xl border text-xs overflow-hidden transition-all duration-200 ${
                  activePreset === "week"
                    ? "bg-gradient-to-r from-cyan-500/30 to-sky-500/20 border-cyan-300 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                    : "bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}>
                  <button
                    type="button"
                    onClick={() => applyPreset("week")}
                    className="py-2 px-3 font-bold select-none cursor-pointer outline-none transition-colors border-r border-slate-700/60 whitespace-nowrap"
                  >
                    Da Semana
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const tStr = getTodayDateString();
                      handleDownLoadPdfReport(shiftYmd(tStr, -6), tStr, "Semanal");
                    }}
                    title="Gerar PDF da Semana (7 dias)"
                    className="py-2 px-2 hover:bg-cyan-500/25 hover:text-white transition-colors cursor-pointer outline-none"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* BUTTON DO MÊS */}
                <div className={`inline-flex items-center rounded-xl border text-xs overflow-hidden transition-all duration-200 ${
                  activePreset === "month"
                    ? "bg-gradient-to-r from-cyan-500/30 to-sky-500/20 border-cyan-300 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                    : "bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}>
                  <button
                    type="button"
                    onClick={() => applyPreset("month")}
                    className="py-2 px-3 font-bold select-none cursor-pointer outline-none transition-colors border-r border-slate-700/60 whitespace-nowrap"
                  >
                    Do Mês
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDownLoadPdfReport(getFirstDayOfMonth(), getTodayDateString(), "Mensal");
                    }}
                    title="Gerar PDF do Mês"
                    className="py-2 px-2 hover:bg-cyan-500/25 hover:text-white transition-colors cursor-pointer outline-none"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* BUTTON TUDO */}
                <button
                  type="button"
                  onClick={() => applyPreset("all")}
                  className={`py-2 px-3.5 rounded-xl border text-xs font-bold select-none cursor-pointer outline-none transition-all duration-200 whitespace-nowrap ${
                    activePreset === "all"
                      ? "bg-gradient-to-r from-cyan-500/30 to-sky-500/20 border-cyan-300 text-cyan-200 shadow-[0_0_12px_rgba(34,211,238,0.3)]"
                      : "bg-slate-900/90 border-slate-700/80 text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  Tudo
                </button>
              </div>
            </div>

            {/* Bloco Central: Período Personalizado (DE -> ATÉ) */}
            <div className="space-y-1.5 text-left min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-cyan-300 block">
                Período:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <div className={`flex items-center gap-1.5 py-2 px-2.5 rounded-xl border transition-all min-w-0 max-w-full ${
                  activePreset === "custom"
                    ? "bg-cyan-500/15 border-cyan-400 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.2)]"
                    : "bg-slate-950/90 border-slate-700/80"
                }`}>
                  <span className="text-[10px] font-mono text-slate-400 uppercase font-bold shrink-0">De:</span>
                  <input
                    type="date"
                    value={draftStartDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setDraftStartDate(nextStart);
                      scheduleDateRangeCommit(nextStart, draftEndDate);
                    }}
                    className="bg-transparent border-none text-xs font-mono font-bold text-slate-100 outline-none p-0 cursor-pointer focus:ring-0 min-w-0 max-w-full"
                  />
                </div>

                <ArrowRight className="h-3.5 w-3.5 text-slate-500 shrink-0 hidden sm:block" />

                <div className={`flex items-center gap-1.5 py-2 px-2.5 rounded-xl border transition-all min-w-0 max-w-full ${
                  activePreset === "custom"
                    ? "bg-cyan-500/15 border-cyan-400 text-cyan-200 shadow-[0_0_10px_rgba(34,211,238,0.2)]"
                    : "bg-slate-950/90 border-slate-700/80"
                }`}>
                  <span className="text-[10px] font-mono text-slate-400 uppercase font-bold shrink-0">Até:</span>
                  <input
                    type="date"
                    value={draftEndDate}
                    onChange={(e) => {
                      const nextEnd = e.target.value;
                      setDraftEndDate(nextEnd);
                      scheduleDateRangeCommit(draftStartDate, nextEnd);
                    }}
                    className="bg-transparent border-none text-xs font-mono font-bold text-slate-100 outline-none p-0 cursor-pointer focus:ring-0 min-w-0 max-w-full"
                  />
                </div>
              </div>
            </div>

            {/* Bloco Direito: Ações (Imprimir e Gerar PDF) */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleDownLoadPdfReport(startDate, endDate, "Periodo_Personalizado", "print")}
                title="Imprimir período e segmento selecionados"
                className="py-2 px-3.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 text-xs font-extrabold rounded-xl border border-cyan-400/60 shadow-[0_0_12px_rgba(34,211,238,0.16)] transition-all flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5 text-cyan-300" />
                <span>Imprimir</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownLoadPdfReport(startDate, endDate, "Periodo_Personalizado", "download")}
                title="Gerar PDF do período customizado"
                className="py-2 px-3.5 bg-slate-900 hover:bg-slate-800 text-slate-100 text-xs font-extrabold rounded-xl border border-slate-600/80 transition-all flex items-center gap-1.5 cursor-pointer select-none whitespace-nowrap"
              >
                <FileDown className="h-3.5 w-3.5 text-cyan-300" />
                <span>Gerar PDF</span>
              </button>
            </div>
          </div>

          {/* LINHA INFERIOR: Modo de Exibição Ocupando 100% da Largura */}
          <div className="border-t border-white/10 pt-3 mt-3 w-full space-y-2 text-left">
            <div className="flex items-center gap-1.5">
              <ListFilter className="h-3.5 w-3.5 text-brand-magenta shrink-0" />
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-300">
                Modo de Exibição do Relatório:
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 w-full">
              <button
                type="button"
                onClick={() => setDisplayMode("geral")}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer select-none text-center leading-tight ${
                  displayMode === "geral"
                    ? "bg-gradient-to-r from-pink-600 via-brand-magenta to-fuchsia-600 text-white border-pink-300/80 shadow-[0_0_16px_rgba(236,72,153,0.45)]"
                    : "bg-pink-950/25 border-pink-500/35 text-pink-200/85 hover:bg-pink-900/40 hover:text-white"
                }`}
              >
                <BarChart4 className="h-3.5 w-3.5 shrink-0" />
                <span>Relatório Geral</span>
              </button>

              <button
                type="button"
                onClick={() => setDisplayMode("entradas")}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer select-none text-center leading-tight ${
                  displayMode === "entradas"
                    ? "bg-gradient-to-r from-emerald-500 to-green-600 text-slate-950 border-emerald-200/85 shadow-[0_0_16px_rgba(16,185,129,0.45)]"
                    : "bg-emerald-950/30 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/45 hover:text-emerald-100"
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                <span>Só Entradas (O que Entrou)</span>
              </button>

              <button
                type="button"
                onClick={() => setDisplayMode("gastos")}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer select-none text-center leading-tight ${
                  displayMode === "gastos"
                    ? "bg-gradient-to-r from-rose-500 to-red-600 text-white border-rose-300/85 shadow-[0_0_16px_rgba(244,63,94,0.45)]"
                    : "bg-rose-950/30 border-rose-500/40 text-rose-300 hover:bg-rose-900/45 hover:text-rose-100"
                }`}
              >
                <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
                <span>Só Gastos (Saídas)</span>
              </button>

              <button
                type="button"
                onClick={() => setDisplayMode("lucro")}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer select-none text-center leading-tight ${
                  displayMode === "lucro"
                    ? "bg-gradient-to-r from-amber-400 to-yellow-500 text-slate-950 border-yellow-200/90 shadow-[0_0_16px_rgba(250,204,21,0.45)]"
                    : "bg-amber-950/30 border-amber-500/40 text-amber-300 hover:bg-amber-900/45 hover:text-amber-100"
                }`}
              >
                <Percent className="h-3.5 w-3.5 shrink-0" />
                <span>Só Ganho Real (Lucro)</span>
              </button>

              <button
                type="button"
                onClick={() => setDisplayMode("total_vendido")}
                className={`w-full py-2.5 px-3 rounded-xl border text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer select-none text-center leading-tight col-span-2 sm:col-span-1 ${
                  displayMode === "total_vendido"
                    ? "bg-gradient-to-r from-cyan-400 to-blue-600 text-white border-cyan-200/85 shadow-[0_0_16px_rgba(34,211,238,0.45)]"
                    : "bg-sky-950/30 border-sky-500/40 text-sky-300 hover:bg-sky-900/45 hover:text-sky-100"
                }`}
              >
                <DollarSign className="h-3.5 w-3.5 shrink-0" />
                <span>Só Valor Vendido</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {displayMode === "geral" && (
        <>
          {/* 4 CARTÕES SEQUENCIAIS DIDÁTICOS 3D (ESQUERDA -> DIREITA) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 w-full">
            {/* Cartão 1 — Azul / Ciano 3D: 1. TOTAL VENDIDO */}
            <div className="relative overflow-hidden rounded-2xl border-2 border-cyan-400/80 bg-gradient-to-br from-cyan-500/30 via-[#062947] to-[#041326] p-3.5 flex flex-col justify-between shadow-[0_0_24px_rgba(34,211,238,0.3),0_12px_28px_-8px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.32)] transition-transform duration-200 hover:-translate-y-0.5 min-w-0">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-cyan-200/15 to-transparent" />
              <div className="relative flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg shrink-0 flex items-center justify-center bg-gradient-to-br from-cyan-300 via-sky-500 to-blue-700 border border-cyan-200/70 shadow-[0_4px_12px_rgba(6,182,212,0.45),inset_0_1px_2px_rgba(255,255,255,0.55)]">
                  <ShoppingCart className="h-4 w-4 text-white drop-shadow" />
                </div>
                <div className="h-6 w-px bg-cyan-300/30 shrink-0" />
                <span className="text-[11px] font-black uppercase tracking-wider text-cyan-50 leading-tight truncate">
                  1. Total Vendido
                </span>
              </div>

              <div className="relative">
                <span className="block text-2xl font-bold font-mono tracking-tight my-1.5 text-cyan-200 drop-shadow-[0_2px_10px_rgba(34,211,238,0.4)] truncate">
                  {formatBRL(faturamentoTotal)}
                </span>
              </div>

              <div className="relative pt-1.5 border-t border-cyan-300/20 divide-y divide-white/10 text-xs font-mono">
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-cyan-100/85 font-sans truncate">Vendas Tradicionais:</span>
                  <span className="font-bold text-white shrink-0">{formatBRL(faturamentoVendasPadrao)}</span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-cyan-100/85 font-sans truncate">Vendas Rápidas:</span>
                  <span className="font-bold text-cyan-300 shrink-0">{formatBRL(faturamentoVendasRapidas)}</span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-cyan-100/85 font-sans truncate">A Receber (Pendente):</span>
                  <span className={`font-bold shrink-0 ${totalSaldoDevedor > 0 ? "text-amber-300" : "text-cyan-200"}`}>
                    {formatBRL(totalSaldoDevedor)}
                  </span>
                </div>
              </div>
            </div>

            {/* Cartão 2 — Verde Esmeralda Vivo 3D: 2. DINHEIRO QUE ENTROU */}
            <div className="relative overflow-hidden rounded-2xl border-2 border-emerald-400/85 bg-gradient-to-br from-emerald-500/32 via-[#063526] to-[#041913] p-3.5 flex flex-col justify-between shadow-[0_0_24px_rgba(16,185,129,0.34),0_12px_28px_-8px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.32)] transition-transform duration-200 hover:-translate-y-0.5 min-w-0">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-emerald-200/16 to-transparent" />
              <div className="relative flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg shrink-0 flex items-center justify-center bg-gradient-to-br from-emerald-300 via-emerald-500 to-green-700 border border-emerald-200/75 shadow-[0_4px_12px_rgba(16,185,129,0.5),inset_0_1px_2px_rgba(255,255,255,0.55)]">
                  <Banknote className="h-4 w-4 text-white drop-shadow" />
                </div>
                <div className="h-6 w-px bg-emerald-300/30 shrink-0" />
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-50 leading-tight truncate">
                  2. Dinheiro que Entrou
                </span>
              </div>

              <div className="relative">
                <span className="block text-2xl font-bold font-mono tracking-tight my-1.5 text-emerald-200 drop-shadow-[0_2px_10px_rgba(52,211,153,0.45)] truncate">
                  {formatBRL(totalRevenuePaid)}
                </span>
              </div>

              <div className="relative pt-1.5 border-t border-emerald-300/20 divide-y divide-white/10 text-xs font-mono">
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-emerald-100/85 font-sans truncate">Recebido no Caixa:</span>
                  <span className="font-bold text-emerald-200 shrink-0">{formatBRL(totalRevenuePaid)}</span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-emerald-100/85 font-sans truncate">Qtd. de Pedidos:</span>
                  <span className="font-bold text-white shrink-0">
                    {totalVendasCount} {totalVendasCount === 1 ? "pedido" : "pedidos"}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-emerald-100/85 font-sans truncate">Ticket Médio:</span>
                  <span className="font-bold text-emerald-300 shrink-0">{formatBRL(ticketMedio)}</span>
                </div>
              </div>
            </div>

            {/* Cartão 3 — Vermelho / Coral Neon 3D: 3. TOTAL QUE GASTOU */}
            <div className="relative overflow-hidden rounded-2xl border-2 border-rose-400/85 bg-gradient-to-br from-rose-500/34 via-[#3b0d1b] to-[#1a060d] p-3.5 flex flex-col justify-between shadow-[0_0_24px_rgba(244,63,94,0.34),0_12px_28px_-8px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.32)] transition-transform duration-200 hover:-translate-y-0.5 min-w-0">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-rose-200/16 to-transparent" />
              <div className="relative flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg shrink-0 flex items-center justify-center bg-gradient-to-br from-rose-300 via-rose-500 to-red-700 border border-rose-200/75 shadow-[0_4px_12px_rgba(244,63,94,0.5),inset_0_1px_2px_rgba(255,255,255,0.55)]">
                  <TrendingDown className="h-4 w-4 text-white drop-shadow" />
                </div>
                <div className="h-6 w-px bg-rose-300/30 shrink-0" />
                <span className="text-[11px] font-black uppercase tracking-wider text-rose-50 leading-tight truncate">
                  3. Total que Gastou
                </span>
              </div>

              <div className="relative">
                <span className="block text-2xl font-bold font-mono tracking-tight my-1.5 text-rose-200 drop-shadow-[0_2px_10px_rgba(251,113,133,0.45)] truncate">
                  {formatBRL(totalSaidasGeral)}
                </span>
              </div>

              <div className="relative pt-1.5 border-t border-rose-300/20 divide-y divide-white/10 text-xs font-mono">
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-rose-100/85 font-sans truncate">Materiais / Peças:</span>
                  <span className="font-bold text-white shrink-0">{formatBRL(totalCustosOp)}</span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-rose-100/85 font-sans truncate">Despesas:</span>
                  <span className="font-bold text-rose-200 shrink-0">{formatBRL(totalDespesasGerais)}</span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-rose-100/85 font-sans truncate">Peso sobre o Caixa:</span>
                  <span className="font-bold text-white shrink-0">
                    {totalRevenuePaid > 0 ? `${proporcaoGastosSobreEntradas.toFixed(1)}%` : "0,0%"}
                  </span>
                </div>
              </div>
            </div>

            {/* Cartão 4 — Dourado / Verde Neon (meta paga) / Vermelho (prejuízo): 4. SOBRA & META DO PERÍODO */}
            <div className={`relative overflow-hidden rounded-2xl border-2 p-3.5 flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 min-w-0 ${
              lucroLiquidoReal < 0
                ? "border-rose-500/90 bg-gradient-to-br from-rose-600/35 via-[#3e0b16] to-[#1a0509] shadow-[0_0_26px_rgba(244,63,94,0.4),0_12px_28px_-8px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.3)]"
                : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                  ? "border-emerald-400/90 bg-gradient-to-br from-emerald-500/34 via-[#063827] to-[#041913] shadow-[0_0_26px_rgba(16,185,129,0.38),0_12px_28px_-8px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.35)]"
                  : "border-amber-300/90 bg-gradient-to-br from-amber-400/34 via-[#3b2906] to-[#1a1103] shadow-[0_0_26px_rgba(250,204,21,0.36),0_12px_28px_-8px_rgba(0,0,0,0.75),inset_0_1px_1px_rgba(255,255,255,0.35)]"
            }`}>
              <div className={`pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b to-transparent ${
                lucroLiquidoReal < 0
                  ? "from-rose-200/15"
                  : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                    ? "from-emerald-200/18"
                    : "from-yellow-200/18"
              }`} />
              <div className="relative flex items-center gap-2.5">
                <div className={`h-8 w-8 rounded-lg shrink-0 flex items-center justify-center border ${
                  lucroLiquidoReal < 0
                    ? "bg-gradient-to-br from-rose-300 via-rose-500 to-red-800 border-rose-200/75 shadow-[0_4px_12px_rgba(244,63,94,0.5),inset_0_1px_2px_rgba(255,255,255,0.55)]"
                    : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                      ? "bg-gradient-to-br from-emerald-300 via-emerald-500 to-green-700 border-emerald-100/80 shadow-[0_4px_12px_rgba(16,185,129,0.5),inset_0_1px_2px_rgba(255,255,255,0.6)]"
                      : "bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-700 border-yellow-100/80 shadow-[0_4px_12px_rgba(245,158,11,0.5),inset_0_1px_2px_rgba(255,255,255,0.6)]"
                }`}>
                  {lucroLiquidoReal >= 0 ? (
                    <Wallet className={`h-4 w-4 drop-shadow-sm ${effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal ? "text-white" : "text-slate-950"}`} />
                  ) : (
                    <TrendingDown className="h-4 w-4 text-white drop-shadow" />
                  )}
                </div>
                <div className={`h-6 w-px shrink-0 ${
                  lucroLiquidoReal < 0
                    ? "bg-rose-300/30"
                    : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                      ? "bg-emerald-200/35"
                      : "bg-amber-200/35"
                }`} />
                <span className={`text-[11px] font-black uppercase tracking-wider leading-tight truncate ${
                  lucroLiquidoReal < 0
                    ? "text-rose-50"
                    : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                      ? "text-emerald-50"
                      : "text-amber-50"
                }`}>
                  4. Sobra, Meta &amp; Lucro Livre
                </span>
              </div>

              <div className="relative">
                <span className={`block text-[10px] font-bold uppercase tracking-wider mt-1 ${
                  lucroLiquidoReal < 0
                    ? "text-rose-200/80"
                    : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                      ? "text-emerald-200/85"
                      : "text-amber-200/85"
                }`}>
                  Sobra da Operação (Entrou - Gastou)
                </span>
                <span className={`block text-2xl font-bold font-mono tracking-tight my-1 truncate ${
                  lucroLiquidoReal < 0
                    ? "text-rose-300 drop-shadow-[0_2px_12px_rgba(244,63,94,0.5)]"
                    : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                      ? "text-emerald-300 drop-shadow-[0_2px_12px_rgba(16,185,129,0.5)]"
                      : "text-yellow-300 drop-shadow-[0_2px_12px_rgba(250,204,21,0.5)]"
                }`}>
                  {formatBRL(lucroLiquidoReal)}
                </span>
              </div>

              <div className={`relative pt-1.5 border-t divide-y divide-white/10 text-xs font-mono ${
                lucroLiquidoReal < 0
                  ? "border-rose-300/25"
                  : effectivePeriodGoal > 0 && lucroLiquidoReal >= effectivePeriodGoal
                    ? "border-emerald-300/25"
                    : "border-amber-200/25"
              }`}>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-amber-50/85 font-sans truncate">Sobra (Entrou - Gastou):</span>
                  <span className={`font-bold shrink-0 ${lucroLiquidoReal < 0 ? "text-rose-300" : "text-white"}`}>
                    {formatBRL(lucroLiquidoReal)}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-amber-50/85 font-sans truncate">
                    Meta Fixa ({formatBRL(effectivePeriodGoal)}):
                  </span>
                  <span className={`font-bold shrink-0 ${
                    effectivePeriodGoal > 0 && goalBreakdown.faltaParaMeta === 0
                      ? "text-emerald-300"
                      : "text-amber-300"
                  }`}>
                    {effectivePeriodGoal > 0
                      ? goalBreakdown.faltaParaMeta > 0
                        ? `Falta ${formatBRL(goalBreakdown.faltaParaMeta)}`
                        : "100% Quitada!"
                      : "Sem meta"}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1 gap-2">
                  <span className="text-amber-50/85 font-sans truncate">Lucro Livre (Acima Meta):</span>
                  <span className={`font-bold shrink-0 ${
                    lucroLiquidoReal < 0
                      ? "text-rose-300"
                      : effectivePeriodGoal > 0 && goalBreakdown.lucroLivreExcedente > 0
                        ? "text-emerald-300"
                        : "text-cyan-300"
                  }`}>
                    {formatBRL(
                      lucroLiquidoReal < 0
                        ? lucroLiquidoReal
                        : effectivePeriodGoal > 0
                          ? goalBreakdown.lucroLivreExcedente
                          : Math.max(0, lucroLiquidoReal)
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* QUADRO DE DIAGNÓSTICO SIMPLIFICADO EM LINGUAGEM DO DIA A DIA */}
          <div className={`w-full rounded-2xl border-2 px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-all overflow-hidden ${healthMode.color}`}>
            <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
              <div className={`p-2 rounded-xl border shrink-0 ${healthMode.badgeColor}`}>
                {healthMode.status === "danger" ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : healthMode.status === "warning" ? (
                  <Lightbulb className="h-4 w-4" />
                ) : healthMode.status === "success" ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <Info className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 text-left space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`text-[9.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border ${healthMode.badgeColor}`}>
                    {healthMode.badge}
                  </span>
                </div>
                <p className="text-xs sm:text-[13px] font-bold text-slate-100 leading-snug break-words">
                  {healthMode.message}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 bg-slate-950/85 px-3.5 py-2 rounded-xl border border-cyan-500/35 shrink-0 self-start md:self-center shadow-lg max-w-full">
              <Target className="h-4 w-4 text-brand-cyan shrink-0" />
              <div className="text-left min-w-0">
                <span className="text-[9px] text-slate-400 uppercase font-bold block leading-tight whitespace-nowrap">
                  Ticket Médio por Venda
                </span>
                <span className="text-sm font-black font-mono text-cyan-200 whitespace-nowrap">
                  {formatBRL(ticketMedio)}
                  <span className="text-[10px] font-semibold text-slate-400 ml-1.5">
                    ({totalVendasCount} {totalVendasCount === 1 ? "venda" : "vendas"})
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* 🏆 TOP SELLING PRODUCTS REPORT */}
          <div className="bg-slate-950/60 p-3.5 md:p-4 rounded-xl border border-slate-850 font-sans space-y-3">
            <div className="flex flex-col md:flex-row justify-between md:items-center pb-2 border-b border-slate-850 gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase text-slate-300 tracking-wider flex flex-wrap items-center gap-1.5">
                  <span>🏆 Produtos Mais Vendidos</span>
                  <span className="text-[10px] font-mono text-brand-cyan normal-case bg-brand-cyan/10 px-2 py-0.5 rounded border border-brand-cyan/15">
                    {activePreset === "today" ? "Hoje" : activePreset === "yesterday" ? "Ontem" : activePreset === "week" ? "Últimos 7 dias" : activePreset === "month" ? "Este Mês" : activePreset === "all" ? "Todo o Período" : "Período Selecionado"}
                  </span>
                </h3>
                <p className="text-[10px] text-slate-500 font-mono mt-0.5 font-sans">Ranking de quantidade física e faturamento por produto faturado</p>
              </div>
              
              <button
                type="button"
                onClick={() => handleDownloadTopProductsReport()}
                className="self-start md:self-auto py-1 px-2.5 bg-slate-900 hover:bg-slate-800 text-[10px] font-bold uppercase rounded-lg border border-slate-850 text-brand-cyan hover:text-white transition-all flex items-center gap-1 cursor-pointer"
              >
                <FileDown className="h-3 w-3" />
                <span>Gerar Relatório de Produtos (PDF)</span>
              </button>
            </div>

            {topProducts.length === 0 ? (
              <div className="py-6 flex flex-col items-center justify-center text-slate-550 border border-dashed border-slate-850 rounded-xl bg-slate-950/40 font-mono text-xs p-4">
                <span>Nenhum item vendido localizado no filtro selecionado para ranking.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {(Array.isArray(topProducts) ? topProducts : []).slice(0, 9).map((prod, index) => {
                  const totalQuantity = topProducts.reduce((acc, p) => acc + p.quantity, 0);
                  const percentage = totalQuantity > 0 ? (prod.quantity / totalQuantity) * 100 : 0;
                  
                  return (
                    <div key={index} className="p-3 bg-slate-950/80 border border-slate-850/80 rounded-xl flex flex-col justify-between hover:border-slate-800 transition-all space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-extrabold ${
                            index === 0 ? "bg-yellow-500/20 text-yellow-500 border border-yellow-500/30" :
                            index === 1 ? "bg-slate-400/20 text-slate-300 border border-slate-400/30" :
                            index === 2 ? "bg-amber-600/20 text-amber-500 border border-amber-600/30" :
                            "bg-slate-900 text-slate-400 border border-slate-850"
                          }`}>
                            {index + 1}
                          </span>
                          <span className="font-bold text-slate-150 text-xs truncate max-w-[150px] uppercase block font-sans" title={prod.description}>
                            {prod.description}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono font-bold text-brand-magenta select-none bg-brand-magenta/10 px-2 py-0.2 rounded border border-brand-magenta/15 font-sans">
                          {prod.quantity} {prod.quantity === 1 ? "un" : "uns"}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="w-full bg-slate-900 rounded-full h-1 border border-slate-850 overflow-hidden">
                          <div 
                            className="bg-brand-cyan h-full rounded-full transition-all duration-500"
                            style={{ width: `${Math.min(100, Math.max(3, percentage))}%` }}
                          />
                        </div>
                        
                        <div className="flex justify-between items-center text-[9px] font-mono text-slate-450 pt-0.5">
                          <span>Proporção: {percentage.toFixed(1)}%</span>
                          <span className="font-bold text-slate-200">{formatBRL(prod.totalValue)}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* GRÁFICOS 3D VIBRANTES ALINHADOS COM O DINHEIRO REAL */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5 w-full">
            {/* Gráfico Redondo / Rosca 3D (5 cols) */}
            <div className="lg:col-span-5 rounded-2xl border border-cyan-500/35 bg-gradient-to-b from-[#0b162a]/95 via-[#070e1d]/95 to-[#050a14]/95 p-4 md:p-5 font-sans flex flex-col justify-between gap-4 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] min-w-0">
              <div className="flex flex-wrap justify-between items-center gap-2 pb-2.5 border-b border-slate-700/60">
                <h3 className="text-xs sm:text-[13px] font-black uppercase text-white tracking-wider flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-cyan-500/15 border border-cyan-400/40 text-cyan-300">
                    <PieChartIcon className="h-4 w-4" />
                  </div>
                  <span>Proporção Financeira (Rosca 3D)</span>
                </h3>
              </div>

              {/* True 3D Extruded Donut Chart */}
              <Donut3DChart
                slices={donut3DSlices}
                formatBRL={formatBRL}
                centerLabel={lucroLiquidoReal >= 0 ? "Sobra Real" : "Faltou"}
                centerValue={formatBRL(Math.abs(lucroLiquidoReal))}
                centerValueColor={lucroLiquidoReal >= 0 ? "#fde047" : "#fb7185"}
              />

              {/* 3 Large Clear 3D Legend Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-700/50">
                <div className="p-3 rounded-xl border border-emerald-400/65 bg-gradient-to-br from-emerald-500/25 via-[#073324] to-[#041812] shadow-[0_0_16px_rgba(16,185,129,0.22),inset_0_1px_0_rgba(255,255,255,0.22)] text-left">
                  <span className="text-[10px] font-black text-emerald-200 block uppercase tracking-wide">
                    Entrou no Caixa
                  </span>
                  <span className="text-sm font-black font-mono text-emerald-300 block mt-1 truncate">
                    {formatBRL(totalRevenuePaid)}
                  </span>
                </div>

                <div className="p-3 rounded-xl border border-rose-400/65 bg-gradient-to-br from-rose-500/25 via-[#390c1a] to-[#19050b] shadow-[0_0_16px_rgba(244,63,94,0.22),inset_0_1px_0_rgba(255,255,255,0.22)] text-left">
                  <span className="text-[10px] font-black text-rose-200 block uppercase tracking-wide">
                    Gastou
                  </span>
                  <span className="text-sm font-black font-mono text-rose-300 block mt-1 truncate">
                    {formatBRL(totalSaidasGeral)}
                  </span>
                </div>

                <div className={`p-3 rounded-xl border text-left ${
                  lucroLiquidoReal >= 0
                    ? "border-amber-300/75 bg-gradient-to-br from-amber-400/28 via-[#392706] to-[#1a1103] shadow-[0_0_16px_rgba(250,204,21,0.24),inset_0_1px_0_rgba(255,255,255,0.25)]"
                    : "border-rose-500/75 bg-gradient-to-br from-rose-600/28 via-[#3d0a15] to-[#190408] shadow-[0_0_16px_rgba(244,63,94,0.28),inset_0_1px_0_rgba(255,255,255,0.2)]"
                }`}>
                  <span className={`text-[10px] font-black block uppercase tracking-wide ${
                    lucroLiquidoReal >= 0 ? "text-amber-100" : "text-rose-200"
                  }`}>
                    {lucroLiquidoReal >= 0 ? "Sobrou no Bolso" : "Faltou no Caixa"}
                  </span>
                  <span className={`text-sm font-black font-mono block mt-1 truncate ${
                    lucroLiquidoReal >= 0 ? "text-yellow-300" : "text-rose-300"
                  }`}>
                    {formatBRL(lucroLiquidoReal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Evolução por Dia / Gráfico de Barras 3D (7 cols) */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-600/45 bg-gradient-to-b from-[#0b162a]/95 via-[#070e1d]/95 to-[#050a14]/95 p-4 md:p-5 font-sans flex flex-col justify-between gap-3 shadow-[0_12px_30px_-8px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)] min-w-0">
              <div className="flex flex-wrap justify-between items-center gap-2 pb-2.5 border-b border-slate-700/60">
                <h3 className="text-xs sm:text-[13px] font-black uppercase text-white tracking-wider flex items-center gap-2">
                  <div className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-300">
                    <BarChart4 className="h-4 w-4" />
                  </div>
                  <span>
                    {isChartMonthly
                      ? "Evolução Mensal (Entradas, Gastos e Sobra)"
                      : "Evolução por Dia (Entradas, Gastos e Sobra)"}
                  </span>
                </h3>
                <span className="text-[10px] font-mono text-slate-300 bg-slate-900/90 border border-slate-700 px-2 py-0.5 rounded-md font-bold uppercase">
                  {chartData.length}{" "}
                  {isChartMonthly
                    ? chartData.length === 1 ? "mês" : "meses"
                    : chartData.length === 1 ? "dia" : "dias"}
                </span>
              </div>

              <div className="h-64 md:h-72 w-full pt-2">
                {chartData.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-slate-400 border border-dashed border-slate-700 rounded-xl bg-slate-950/40 font-mono text-xs p-6 text-center">
                    <span>Nenhuma entrada ou gasto registrado neste período para exibir o gráfico.</span>
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 14, right: 14, left: -4, bottom: 8 }} barGap={6} barCategoryGap="24%">
                      <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.45} vertical={false} />
                      <XAxis dataKey="label" stroke="#cbd5e1" fontSize={10.5} fontWeight={700} tickLine={false} axisLine={{ stroke: "#475569" }} />
                      <YAxis stroke="#cbd5e1" fontSize={10} fontWeight={600} tickLine={false} axisLine={false} tickFormatter={(v) => `R$${v}`} />
                      <ReferenceLine y={0} stroke="#64748b" strokeWidth={1.5} />
                      <Tooltip content={<CustomChartTooltip />} cursor={{ fill: "#38bdf8", opacity: 0.08 }} />
                      <Bar
                        name="Entrou no Caixa"
                        dataKey="entrou"
                        fill="#10b981"
                        isAnimationActive={chartData.length <= 12}
                        shape={<Bar3DShape colorScheme="green" />}
                      />
                      <Bar
                        name="Gastou"
                        dataKey="despesas"
                        fill="#ef4444"
                        isAnimationActive={chartData.length <= 12}
                        shape={<Bar3DShape colorScheme="red" />}
                      />
                      <Bar
                        name="Sobrou no Bolso"
                        dataKey="lucro"
                        fill="#f59e0b"
                        isAnimationActive={chartData.length <= 12}
                        shape={<Bar3DShape colorScheme="gold" />}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Clean Vivid 3D Color Legend */}
              <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 pt-2.5 border-t border-slate-700/50 text-xs font-bold">
                <span className="inline-flex items-center gap-2 text-emerald-200">
                  <span className="h-3.5 w-3.5 rounded bg-gradient-to-br from-emerald-300 via-emerald-500 to-green-800 border border-emerald-200/70 shadow-[0_0_8px_rgba(16,185,129,0.5)]" />
                  Entrou no Caixa (Verde)
                </span>
                <span className="inline-flex items-center gap-2 text-rose-200">
                  <span className="h-3.5 w-3.5 rounded bg-gradient-to-br from-rose-300 via-rose-500 to-red-800 border border-rose-200/70 shadow-[0_0_8px_rgba(244,63,94,0.5)]" />
                  Gastou (Vermelho)
                </span>
                <span className="inline-flex items-center gap-2 text-amber-100">
                  <span className="h-3.5 w-3.5 rounded bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-700 border border-yellow-100/80 shadow-[0_0_8px_rgba(250,204,21,0.5)]" />
                  Sobrou no Bolso (Dourado)
                </span>
              </div>
            </div>
          </div>

          {/* Grid listing transaction logs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Sales log list */}
            <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-850 space-y-3 font-sans">
              <h4 className="text-xs font-extrabold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                🛍️ Vendas no Período ({filteredSales.length})
              </h4>
              
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {filteredSales.length === 0 ? (
                  <p className="text-[11px] text-slate-500 font-mono pt-4 text-center italic">Não foram encontradas vendas faturadas.</p>
                ) : (
                  (Array.isArray(filteredSales) ? filteredSales : []).map((sale) => (
                    <div key={sale.id} className="p-2.5 bg-slate-950/85 border border-slate-850 rounded-lg flex items-center justify-between text-xs font-mono">
                      <div className="text-left space-y-0.5">
                        <span className="text-[10px] text-slate-500 block">{new Date(sale.date).toLocaleDateString("pt-BR")}</span>
                        <span className="font-bold text-slate-200 block truncate max-w-[170px] font-sans">{sale.clientName}</span>
                        <span className="text-[9px] font-bold text-brand-magenta select-none bg-brand-magenta/10 px-1.5 py-0.2 rounded border border-brand-magenta/15 inline-block font-sans">
                          {(sale.paymentMethod || "dinheiro").toUpperCase()}
                        </span>
                      </div>
                      <div className="text-right space-y-0.5 font-sans">
                        <span className="text-[11px] font-bold text-slate-150 block font-mono">{formatBRL(sale.totalValue)}</span>
                        <span className="text-[9px] text-red-400 block font-mono">Custos: {formatBRL(getSaleOperationCost(sale))}</span>
                        <span className="text-[9px] text-emerald-450 font-bold block font-mono">Prof: {formatBRL(sale.totalValue - getSaleOperationCost(sale) - (sale.useMotoboy ? sale.motoboyCost : 0))}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Expenses log list */}
            <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-850 space-y-3 font-sans">
              <h4 className="text-xs font-extrabold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                🧾 Despesas no Período ({filteredExpenses.length})
              </h4>
              
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                {filteredExpenses.length === 0 ? (
                  <p className="text-[11px] text-slate-500 font-mono pt-4 text-center italic">Não foram encontradas despesas avulsas.</p>
                ) : (
                  (Array.isArray(filteredExpenses) ? filteredExpenses : []).map((exp) => (
                    <div key={exp.id} className="p-2.5 bg-slate-950/85 border border-slate-850 rounded-lg flex items-center justify-between text-xs font-mono">
                      <div className="text-left space-y-0.5">
                        <span className="text-[10px] text-slate-500 block">{new Date(exp.date + "T12:00:00").toLocaleDateString("pt-BR")}</span>
                        <span className="font-bold text-slate-200 block truncate max-w-[170px] font-sans">{exp.description}</span>
                        <span className="text-[9px] text-brand-cyan uppercase bg-brand-cyan/10 border border-brand-cyan/20 px-1 rounded font-sans">
                          {exp.category || "Outros"}
                        </span>
                      </div>
                      <div className="text-right flex items-center font-sans">
                        <span className="text-xs font-bold text-red-400 font-mono">{formatBRL(exp.value)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {displayMode === "entradas" && (
        <div className="space-y-4 animate-fade-in">
          {/* KPI Banner */}
          <div className="bg-slate-950/60 rounded-xl border border-brand-cyan/25 p-3.5 md:p-5 font-sans flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 text-left">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-brand-cyan block">
                Entradas Reais em Caixa (Recebidos)
              </span>
              <h3 className="text-2xl md:text-3xl font-black text-white font-mono">{formatBRL(totalRevenuePaid)}</h3>
              <p className="text-xs text-slate-400">Total de sinais e pagamentos efetivamente recebidos no período</p>
            </div>
            <div className="text-left font-mono text-xs space-y-1 p-3 bg-slate-900/60 rounded-lg border border-slate-800">
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Vendas normais (sinais/parcelas):</span>
                <span className="font-bold text-slate-200">
                  {formatBRL(entriesBreakdownTotals.normal)}
                </span>
              </div>
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Vendas Rápidas:</span>
                <span className="font-bold text-brand-cyan">
                  {formatBRL(entriesBreakdownTotals.rapida)}
                </span>
              </div>
            </div>
          </div>

          {/* List of cash entries */}
          <div className="bg-slate-950/60 p-3.5 md:p-5 rounded-xl border border-slate-850 font-sans space-y-4">
            <h4 className="text-xs font-extrabold text-slate-355 uppercase tracking-wider text-left">
              📋 Histórico Detalhado de Entradas ({entriesList.length})
            </h4>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="py-2.5 px-2">Data</th>
                    <th className="py-2.5 px-2">Cliente</th>
                    <th className="py-2.5 px-2">Forma de Pagamento</th>
                    <th className="py-2.5 px-2 text-right">Valor Recebido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/40 text-xs font-mono">
                  {entriesList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500 italic">
                        Nenhuma entrada de caixa localizada no período.
                      </td>
                    </tr>
                  ) : (
                    (Array.isArray(entriesList) ? entriesList : []).map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-900/20 transition-all">
                        <td className="py-3 px-2 text-slate-400">
                          {new Date(entry.date).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 px-2 font-bold text-slate-200 font-sans">
                          {entry.clientName}
                        </td>
                        <td className="py-3 px-2">
                          <span className="text-[10px] font-bold text-brand-cyan uppercase bg-brand-cyan/10 px-2 py-0.5 rounded border border-brand-cyan/15 font-sans">
                            {entry.method.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right font-bold text-emerald-400">
                          {formatBRL(entry.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Sum total row/banner at the bottom */}
            <div className="pt-3 border-t border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 bg-slate-900/40 p-3.5 md:p-4 rounded-xl border border-slate-800/60">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300 font-sans">
                Valor Total de Entradas no Período:
              </span>
              <span className="text-lg font-black text-emerald-400 font-mono">
                {formatBRL(totalRevenuePaid)}
              </span>
            </div>
          </div>
        </div>
      )}

      {displayMode === "gastos" && (
        <div className="space-y-4 animate-fade-in">
          {/* KPI Banner */}
          <div className="bg-slate-950/60 rounded-xl border border-rose-500/25 p-3.5 md:p-5 font-sans flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 text-left">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-rose-500 block">
                Gastos & Custos (Saídas)
              </span>
              <h3 className="text-2xl md:text-3xl font-black text-white font-mono">{formatBRL(totalSaidasGeral)}</h3>
              <p className="text-xs text-slate-400">Despesas fixas corporativas e custos operacionais dos pedidos</p>
            </div>
            <div className="text-left font-mono text-xs space-y-1 p-3 bg-slate-900/60 rounded-lg border border-slate-800">
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Despesas Administrativas (Fixas/Gerais):</span>
                <span className="font-bold text-rose-400">{formatBRL(totalDespesasGerais)}</span>
              </div>
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Custos Operacionais de Vendas:</span>
                <span className="font-bold text-red-400">{formatBRL(totalCustosOp)}</span>
              </div>
            </div>
          </div>

          {/* List of expenses & costs */}
          <div className="bg-slate-950/60 p-3.5 md:p-5 rounded-xl border border-slate-850 font-sans space-y-4">
            <h4 className="text-xs font-extrabold text-slate-355 uppercase tracking-wider text-left">
              📋 Histórico Detalhado de Gastos ({expensesList.length})
            </h4>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="py-2.5 px-2">Data</th>
                    <th className="py-2.5 px-2">Descrição / Categoria</th>
                    <th className="py-2.5 px-2">Tipo de Gasto</th>
                    <th className="py-2.5 px-2 text-right">Valor Pago</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/40 text-xs font-mono">
                  {expensesList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500 italic">
                        Nenhuma saída de caixa localizada no período.
                      </td>
                    </tr>
                  ) : (
                    (Array.isArray(expensesList) ? expensesList : []).map((expense) => (
                      <tr key={expense.id} className="hover:bg-slate-900/20 transition-all">
                        <td className="py-3 px-2 text-slate-400">
                          {new Date(expense.date + (expense.date.includes("T") ? "" : "T12:00:00")).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 px-2">
                          <span className="font-bold text-slate-200 block font-sans">{expense.description}</span>
                          <span className="text-[9px] text-slate-450 uppercase">{expense.category}</span>
                        </td>
                        <td className="py-3 px-2">
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded border font-sans ${
                            expense.category === "Custo Operacional"
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/15"
                              : "bg-rose-500/10 text-rose-400 border-rose-500/15"
                          }`}>
                            {expense.category === "Custo Operacional" ? "Produção" : "Administrativo"}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right font-bold text-rose-400">
                          {formatBRL(expense.value)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Sum total row/banner at the bottom */}
            <div className="pt-3 border-t border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 bg-slate-900/40 p-3.5 md:p-4 rounded-xl border border-slate-800/60">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300 font-sans">
                Valor Total de Gastos no Período:
              </span>
              <span className="text-lg font-black text-rose-400 font-mono">
                {formatBRL(totalSaidasGeral)}
              </span>
            </div>
          </div>
        </div>
      )}

      {displayMode === "lucro" && (
        <div className="space-y-4 animate-fade-in">
          {/* KPI Banner */}
          <div className="bg-slate-950/60 rounded-xl border border-emerald-500/25 p-3.5 md:p-5 font-sans flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 text-left">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-emerald-400 block">
                Ganho Real (Lucro Líquido)
              </span>
              <h3 className={`text-2xl md:text-3xl font-black font-mono ${lucroLiquidoReal >= 0 ? "text-emerald-400" : "text-rose-500"}`}>
                {formatBRL(lucroLiquidoReal)}
              </h3>
              <p className="text-xs text-slate-400">Valor Bruto das vendas descontado de Custos dos Produtos e Despesas do período ({segmentFilter})</p>
            </div>
            <div className="text-left font-mono text-xs space-y-1 p-3 bg-slate-900/60 rounded-lg border border-slate-800">
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Valor Bruto (Vendas):</span>
                <span className="font-bold text-slate-200">{formatBRL(faturamentoTotal)}</span>
              </div>
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">(-) Custos dos Produtos/Peças:</span>
                <span className="font-bold text-rose-400">{formatBRL(totalCustosOp)}</span>
              </div>
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">(-) Despesas ({segmentFilter}):</span>
                <span className="font-bold text-rose-400">{formatBRL(totalDespesasGerais)}</span>
              </div>
              <div className="flex justify-between gap-3 md:gap-6 pt-1.5 border-t border-slate-800">
                <span className="text-slate-400 font-bold font-sans">Margem de Lucro Real:</span>
                <span className="font-bold text-emerald-400">{margemLucro.toFixed(1)}%</span>
              </div>
            </div>
          </div>

          {/* List of profit margins by sale */}
          <div className="bg-slate-950/60 p-3.5 md:p-5 rounded-xl border border-slate-850 font-sans space-y-4">
            <h4 className="text-xs font-extrabold text-slate-355 uppercase tracking-wider text-left">
              📋 Demonstração de Lucratividade por Venda ({profitList.length})
            </h4>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="py-2.5 px-2">Data</th>
                    <th className="py-2.5 px-2">Cliente</th>
                    <th className="py-2.5 px-2 text-right">Valor Bruto</th>
                    <th className="py-2.5 px-2 text-right">Custos Op.</th>
                    <th className="py-2.5 px-2 text-right">Lucro Real</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/40 text-xs font-mono">
                  {profitList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500 italic">
                        Nenhuma venda registrada no período.
                      </td>
                    </tr>
                  ) : (
                    (Array.isArray(profitList) ? profitList : []).map((item) => (
                      <tr key={item.id} className="hover:bg-slate-900/20 transition-all">
                        <td className="py-3 px-2 text-slate-400">
                          {new Date(item.date).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 px-2 font-bold text-slate-200 font-sans">
                          {item.clientName}
                        </td>
                        <td className="py-3 px-2 text-right text-slate-300">
                          {formatBRL(item.totalValue)}
                        </td>
                        <td className="py-3 px-2 text-right text-rose-400">
                          {formatBRL(item.opCost)}
                        </td>
                        <td className={`py-3 px-2 text-right font-bold ${item.profit >= 0 ? "text-emerald-400" : "text-rose-500"}`}>
                          {formatBRL(item.profit)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Sum total row/banner at the bottom */}
            <div className="pt-3 border-t border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 bg-slate-900/40 p-3.5 md:p-4 rounded-xl border border-slate-800/60">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300 font-sans">
                Ganho Real Total Acumulado:
              </span>
              <span className={`text-lg font-black font-mono ${lucroLiquidoReal >= 0 ? "text-emerald-400" : "text-rose-500"}`}>
                {formatBRL(lucroLiquidoReal)}
              </span>
            </div>
          </div>
        </div>
      )}

      {displayMode === "total_vendido" && (
        <div className="space-y-4 animate-fade-in">
          {/* KPI Banner */}
          <div className="bg-slate-950/60 rounded-xl border border-violet-500/25 p-3.5 md:p-5 font-sans flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1 text-left">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-violet-400 block">
                Valor Total Vendido (Faturamento Bruto)
              </span>
              <h3 className="text-2xl md:text-3xl font-black text-white font-mono">{formatBRL(faturamentoTotal)}</h3>
              <p className="text-xs text-slate-400">Somatório de todas as vendas e encomendas faturadas no período</p>
            </div>
            <div className="text-left font-mono text-xs space-y-1 p-3 bg-slate-900/60 rounded-lg border border-slate-800">
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Vendas Tradicionais:</span>
                <span className="font-bold text-slate-200">{formatBRL(faturamentoVendasPadrao)}</span>
              </div>
              <div className="flex justify-between gap-3 md:gap-6">
                <span className="text-slate-450">Vendas Rápidas PDV:</span>
                <span className="font-bold text-violet-400">{formatBRL(faturamentoVendasRapidas)}</span>
              </div>
            </div>
          </div>

          {/* List of sales */}
          <div className="bg-slate-950/60 p-3.5 md:p-5 rounded-xl border border-slate-850 font-sans space-y-4">
            <h4 className="text-xs font-extrabold text-slate-355 uppercase tracking-wider text-left">
              📋 Histórico Detalhado de Vendas ({salesList.length})
            </h4>
            
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="py-2.5 px-2">Data</th>
                    <th className="py-2.5 px-2">Cliente</th>
                    <th className="py-2.5 px-2">Meio de Pagamento</th>
                    <th className="py-2.5 px-2 text-right">Valor Faturado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/40 text-xs font-mono">
                  {salesList.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500 italic">
                        Nenhuma venda faturada localizada no período.
                      </td>
                    </tr>
                  ) : (
                    (Array.isArray(salesList) ? salesList : []).map((sale) => (
                      <tr key={sale.id} className="hover:bg-slate-900/20 transition-all">
                        <td className="py-3 px-2 text-slate-400">
                          {new Date(sale.date).toLocaleDateString("pt-BR")}
                        </td>
                        <td className="py-3 px-2 font-bold text-slate-200 font-sans">
                          {sale.clientName}
                        </td>
                        <td className="py-3 px-2">
                          <span className="text-[10px] font-bold text-violet-400 uppercase bg-violet-500/10 px-2 py-0.5 rounded border border-violet-500/15 font-sans">
                            {sale.paymentMethod.toUpperCase()}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-right font-bold text-violet-400">
                          {formatBRL(sale.totalValue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Sum total row/banner at the bottom */}
            <div className="pt-3 border-t border-slate-800 flex flex-col md:flex-row justify-between items-start md:items-center gap-2 bg-slate-900/40 p-3.5 md:p-4 rounded-xl border border-slate-800/60">
              <span className="text-xs font-black uppercase tracking-wider text-slate-300 font-sans">
                Valor Total Vendido no Período:
              </span>
              <span className="text-lg font-black text-violet-400 font-mono">
                {formatBRL(faturamentoTotal)}
              </span>
            </div>
          </div>
        </div>
      )}
        </>
      ) : activeReportTab === "auditoria_atendente" ? (
        <AttendantAuditReport sales={sales} company={company} />
      ) : (
        /* ACCESS / OPENING REPORT VIEWPORT */
        <div className="space-y-4 md:space-y-6 animate-fade-in">
          {/* Access Report Header */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3.5 bg-slate-950/45 p-3.5 md:p-4 rounded-xl border border-slate-850 font-sans">
            <div className="text-left">
              <h2 className="text-sm font-extrabold uppercase text-white tracking-widest flex items-center gap-2">
                🔐 Relatório de Acesso e Abertura de Caixa
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Monitore o histórico de aberturas, fechamentos e responsáveis pelas operações de caixa.
              </p>
            </div>
            
            <button
              type="button"
              onClick={handleDownloadAccessReport}
              className="w-full md:w-auto py-2 px-4 bg-violet-650 hover:bg-violet-700 text-white font-bold text-[11px] uppercase rounded-xl border border-violet-550 transition-all duration-200 flex items-center justify-center gap-2 shadow-lg shadow-violet-950/40 shrink-0 cursor-pointer"
            >
              <FileDown className="h-4 w-4 text-violet-200" />
              <span>Exportar PDF de Acessos</span>
            </button>
          </div>

          {/* Access report table / list */}
          <div className="bg-slate-950/60 p-3.5 md:p-5 rounded-xl border border-slate-850 font-sans space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800 text-[10px] font-black uppercase text-slate-400 tracking-wider">
                    <th className="py-3 px-2">Status</th>
                    <th className="py-3 px-2">Responsável / Operador</th>
                    <th className="py-3 px-2">Data e Hora Abertura</th>
                    <th className="py-3 px-2">Valor Inicial</th>
                    <th className="py-3 px-2">Data e Hora Fechamento</th>
                    <th className="py-3 px-2 text-right">Resultado Real</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900/60 text-xs">
                  {(() => {
                    const rawSessions: CashRegisterSession[] = [];
                    if (cashRegister?.currentSession) {
                      rawSessions.push(cashRegister.currentSession);
                    }
                    if (Array.isArray(cashRegister?.history)) {
                      rawSessions.push(...cashRegister.history);
                    }
                    const allSessions = dedupeById(rawSessions);
                    
                    // Sort by newest opening first
                    allSessions.sort((a, b) => new Date(b.dataAbertura).getTime() - new Date(a.dataAbertura).getTime());

                    if (allSessions.length === 0) {
                      return (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-550 font-mono italic">
                            Nenhum registro de acesso ao caixa localizado.
                          </td>
                        </tr>
                      );
                    }

                    return (Array.isArray(allSessions) ? allSessions : []).map((session) => {
                      const isActive = session.status === "aberto";
                      return (
                        <tr key={session.id} className="hover:bg-slate-900/30 transition-all">
                          <td className="py-3.5 px-2">
                            <span className={`inline-flex items-center gap-1 py-0.5 px-2 rounded-full text-[9px] font-black uppercase border ${
                              isActive
                                ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                                : "bg-slate-900 border-slate-800 text-slate-450"
                            }`}>
                              {isActive && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
                              {session.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-2 font-bold text-slate-150 uppercase">
                            {session.operador}
                          </td>
                          <td className="py-3.5 px-2 font-mono text-slate-400">
                            {new Date(session.dataAbertura).toLocaleString("pt-BR")}
                          </td>
                          <td className="py-3.5 px-2 font-mono text-brand-cyan font-bold">
                            {formatBRL(session.valorAbertura)}
                          </td>
                          <td className="py-3.5 px-2 font-mono text-slate-400">
                            {session.dataFechamento
                              ? new Date(session.dataFechamento).toLocaleString("pt-BR")
                              : <span className="text-emerald-400 font-bold italic">Sessão Ativa</span>}
                          </td>
                          <td className="py-3.5 px-2 font-mono font-bold text-right text-slate-200">
                            {session.valorFechamentoReal !== undefined
                              ? formatBRL(session.valorFechamentoReal)
                              : <span className="text-slate-500 italic font-normal">—</span>}
                          </td>
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
