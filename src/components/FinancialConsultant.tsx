import React, { useState, useMemo, useEffect } from "react";
import { Sale, Expense, getSaleOrderDate, getSaleOperationCost, isQuickSaleClient } from "../types";
import {
  Brain,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Target,
  ShieldAlert,
  Calendar,
  Sparkles,
  ArrowUpRight,
  ArrowDownRight,
  Percent,
  Coins,
  Scale,
  RefreshCw,
  Volume2
} from "lucide-react";

interface FinancialConsultantProps {
  sales: Sale[];
  expenses: Expense[];
  formatBRL: (val: number) => string;
}

// Web Audio API sound synthesizer (100% free, no external files)
const playAudioTone = (type: "scan" | "alert" | "success") => {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();
    if (ctx.state === "suspended") {
      ctx.resume();
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === "scan") {
      // Gentle tech sweep sound
      osc.type = "sine";
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === "alert") {
      // Soft attention warning tone
      osc.type = "triangle";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.setValueAtTime(420, now + 0.15);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.35);
    } else if (type === "success") {
      // Positive victory chord
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.2); // G5
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    }
  } catch (e) {
    console.warn("AudioContext not allowed or supported:", e);
  }
};

// Animated Counter component for smooth number count-up
function AnimatedNumber({ value, formatFn }: { value: number; formatFn: (v: number) => string }) {
  const [displayVal, setDisplayVal] = useState(0);

  useEffect(() => {
    let start = 0;
    const duration = 750; // 750ms
    const startTime = performance.now();

    const updateCounter = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(1, elapsed / duration);
      // easeOutExpo
      const easedProgress = progress === 1 ? 1 : 1 - Math.pow(2, -10 * progress);
      const current = start + (value - start) * easedProgress;

      setDisplayVal(current);

      if (progress < 1) {
        requestAnimationFrame(updateCounter);
      }
    };

    requestAnimationFrame(updateCounter);
  }, [value]);

  return <span>{formatFn(displayVal)}</span>;
}

export function FinancialConsultant({ sales, expenses, formatBRL }: FinancialConsultantProps) {
  const getTodayDateString = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const getFirstDayOfMonth = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  };

  const [startDate, setStartDate] = useState<string>(getFirstDayOfMonth());
  const [endDate, setEndDate] = useState<string>(getTodayDateString());
  const [datePreset, setDatePreset] = useState<"this_month" | "last_month" | "last_3_months" | "all_year" | "custom">("this_month");
  
  // Scanning state
  const [isScanning, setIsScanning] = useState(false);
  const [scanStage, setScanStage] = useState("");

  const triggerScanAnalysis = (newStart?: string, newEnd?: string) => {
    setIsScanning(true);
    setScanStage("Iniciando varredura quântica do SuperDB...");
    playAudioTone("scan");

    setTimeout(() => {
      setScanStage("Calculando faturamento, entradas e custos operacionais...");
    }, 280);

    setTimeout(() => {
      setScanStage("Auditando riscos, estouros e margem 70/20/10...");
    }, 580);

    setTimeout(() => {
      setIsScanning(false);
      if (isGastosEstourados || isLucroQueda) {
        playAudioTone("alert");
      } else {
        playAudioTone("success");
      }
    }, 850);
  };

  const applyDatePreset = (preset: "this_month" | "last_month" | "last_3_months" | "all_year" | "custom") => {
    setDatePreset(preset);
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();

    let targetStart = startDate;
    let targetEnd = endDate;

    switch (preset) {
      case "this_month": {
        targetStart = `${year}-${String(month + 1).padStart(2, "0")}-01`;
        const lastDay = new Date(year, month + 1, 0);
        targetEnd = `${year}-${String(month + 1).padStart(2, "0")}-${String(lastDay.getDate()).padStart(2, "0")}`;
        break;
      }
      case "last_month": {
        const prevMonth = month === 0 ? 11 : month - 1;
        const prevYear = month === 0 ? year - 1 : year;
        targetStart = `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}-01`;
        const lastDay = new Date(prevYear, prevMonth + 1, 0);
        targetEnd = `${prevYear}-${String(prevMonth + 1).padStart(2, "0")}-${String(lastDay.getDate()).padStart(2, "0")}`;
        break;
      }
      case "last_3_months": {
        const past = new Date(now.getFullYear(), now.getMonth() - 2, 1);
        targetStart = `${past.getFullYear()}-${String(past.getMonth() + 1).padStart(2, "0")}-01`;
        targetEnd = getTodayDateString();
        break;
      }
      case "all_year": {
        targetStart = `${year}-01-01`;
        targetEnd = `${year}-12-31`;
        break;
      }
      case "custom":
        break;
    }

    setStartDate(targetStart);
    setEndDate(targetEnd);
    triggerScanAnalysis(targetStart, targetEnd);
  };

  const getLocalDateFromISO = (isoStr: string): string => {
    if (!isoStr) return "";
    const clean = isoStr.replace(/['"]/g, "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
    return clean.substring(0, 10);
  };

  const isWithinRange = (dateStr: string, start: string, end: string) => {
    if (!dateStr) return false;
    const local = getLocalDateFromISO(dateStr);
    return local >= start && local <= end;
  };

  const safeSales = useMemo(() => (Array.isArray(sales) ? sales : []), [sales]);
  const safeExpenses = useMemo(() => (Array.isArray(expenses) ? expenses : []), [expenses]);

  const filteredSales = useMemo(
    () => safeSales.filter((s) => !s.isBudget && isWithinRange(s.date, startDate, endDate)),
    [safeSales, startDate, endDate]
  );

  const filteredExpenses = useMemo(
    () =>
      safeExpenses.filter((e) => {
        const inRange = isWithinRange(e.date, startDate, endDate);
        const isWithdrawal = e.description && /retirada|sangria/i.test(e.description);
        return inRange && !isWithdrawal;
      }),
    [safeExpenses, startDate, endDate]
  );

  const faturamentoBruto = useMemo(
    () => filteredSales.reduce((acc, s) => acc + (Number(s.totalValue) || 0), 0),
    [filteredSales]
  );

  const entradasRecebidas = useMemo(() => {
    let sum = 0;
    safeSales.forEach((s) => {
      if (s.isBudget) return;
      if (Array.isArray(s.payments) && s.payments.length > 0) {
        s.payments.forEach((p) => {
          if (isWithinRange(p.date, startDate, endDate)) {
            sum += Number(p.amount) || 0;
          }
        });
      } else {
        if ((Number(s.downPayment) || 0) > 0 && isWithinRange(s.date, startDate, endDate)) {
          sum += Number(s.downPayment) || 0;
        }
      }
    });
    return sum;
  }, [safeSales, startDate, endDate]);

  const gastoOperacionalPedidos = useMemo(() => {
    return safeSales
      .filter((s) => !s.isBudget)
      .reduce((acc, s) => {
        const od = getSaleOrderDate(s);
        if (isWithinRange(od, startDate, endDate)) {
          return acc + getSaleOperationCost(s) + (s.useMotoboy ? Number(s.motoboyCost) || 0 : 0);
        }
        return acc;
      }, 0);
  }, [safeSales, startDate, endDate]);

  const despesasAvulsas = useMemo(
    () => filteredExpenses.reduce((acc, e) => acc + (Number(e.value) || 0), 0),
    [filteredExpenses]
  );

  const gastoTotal = gastoOperacionalPedidos + despesasAvulsas;
  const lucroLiquidoReal = entradasRecebidas - gastoTotal;

  const baseDenominator = entradasRecebidas > 0 ? entradasRecebidas : faturamentoBruto;
  const currentLucroPercent = baseDenominator > 0 ? (Math.max(0, lucroLiquidoReal) / baseDenominator) * 100 : 0;
  const currentGastosPercent = baseDenominator > 0 ? (gastoTotal / baseDenominator) * 100 : 0;

  const previousPeriodDates = useMemo(() => {
    try {
      const startObj = new Date(startDate);
      const endObj = new Date(endDate);
      const diffDays = Math.round((endObj.getTime() - startObj.getTime()) / (1000 * 3600 * 24)) + 1;
      
      const prevEndObj = new Date(startObj);
      prevEndObj.setDate(prevEndObj.getDate() - 1);
      
      const prevStartObj = new Date(prevEndObj);
      prevStartObj.setDate(prevStartObj.getDate() - diffDays + 1);

      return {
        start: `${prevStartObj.getFullYear()}-${String(prevStartObj.getMonth() + 1).padStart(2, "0")}-${String(prevStartObj.getDate()).padStart(2, "0")}`,
        end: `${prevEndObj.getFullYear()}-${String(prevEndObj.getMonth() + 1).padStart(2, "0")}-${String(prevEndObj.getDate()).padStart(2, "0")}`
      };
    } catch {
      return { start: startDate, end: endDate };
    }
  }, [startDate, endDate]);

  const prevFilteredSales = useMemo(
    () => safeSales.filter((s) => !s.isBudget && isWithinRange(s.date, previousPeriodDates.start, previousPeriodDates.end)),
    [safeSales, previousPeriodDates]
  );

  const prevEntradas = useMemo(() => {
    let sum = 0;
    safeSales.forEach((s) => {
      if (s.isBudget) return;
      if (Array.isArray(s.payments) && s.payments.length > 0) {
        s.payments.forEach((p) => {
          if (isWithinRange(p.date, previousPeriodDates.start, previousPeriodDates.end)) {
            sum += Number(p.amount) || 0;
          }
        });
      } else {
        const sDate = getSaleOrderDate(s);
        if ((Number(s.downPayment) || 0) > 0 && isWithinRange(sDate, previousPeriodDates.start, previousPeriodDates.end)) {
          sum += Number(s.downPayment) || 0;
        }
      }
    });
    return sum;
  }, [safeSales, previousPeriodDates]);

  const prevGastos = useMemo(() => {
    const op = safeSales
      .filter((s) => !s.isBudget)
      .reduce((acc, s) => {
        const od = getSaleOrderDate(s);
        if (isWithinRange(od, previousPeriodDates.start, previousPeriodDates.end)) {
          return acc + getSaleOperationCost(s) + (s.useMotoboy ? Number(s.motoboyCost) || 0 : 0);
        }
        return acc;
      }, 0);

    const exp = safeExpenses
      .filter((e) => isWithinRange(e.date, previousPeriodDates.start, previousPeriodDates.end) && !(/retirada|sangria/i.test(e.description || "")))
      .reduce((acc, e) => acc + (Number(e.value) || 0), 0);

    return op + exp;
  }, [safeSales, safeExpenses, previousPeriodDates]);

  const prevLucro = prevEntradas - prevGastos;

  const calcDiffPercent = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / Math.abs(previous)) * 100;
  };

  const salesDiff = calcDiffPercent(entradasRecebidas, prevEntradas);
  const gastosDiff = calcDiffPercent(gastoTotal, prevGastos);
  const lucroDiff = calcDiffPercent(lucroLiquidoReal, prevLucro);

  const maxAllowedGastos = baseDenominator * 0.20;
  const isGastosEstourados = gastoTotal > maxAllowedGastos;
  const excessoGastos = Math.max(0, gastoTotal - maxAllowedGastos);

  const largestVillain = useMemo(() => {
    let maxVal = gastoOperacionalPedidos;
    let name = "Custos Operacionais dos Pedidos (Matéria-prima / Insumos)";
    filteredExpenses.forEach((e) => {
      const val = Number(e.value) || 0;
      if (val > maxVal) {
        maxVal = val;
        name = e.description || "Despesa Avulsa";
      }
    });
    return { name, value: maxVal };
  }, [gastoOperacionalPedidos, filteredExpenses]);

  const isLucroQueda = currentLucroPercent < 70 || lucroLiquidoReal < prevLucro;

  const dinheiroPreso = useMemo(() => {
    return safeSales
      .filter((s) => !s.isBudget && !isQuickSaleClient(s.clientName))
      .reduce((acc, s) => acc + (Number(s.balanceDue) || 0), 0);
  }, [safeSales]);

  const pedidosPendentesCount = useMemo(() => {
    return safeSales.filter((s) => !s.isBudget && !isQuickSaleClient(s.clientName) && (Number(s.balanceDue) || 0) > 0).length;
  }, [safeSales]);

  const lowMarginItems = useMemo(() => {
    const itemMap: Record<string, { desc: string; totalSold: number; totalCost: number }> = {};
    filteredSales.forEach((s) => {
      if (Array.isArray(s.items)) {
        const saleOpCost = getSaleOperationCost(s);
        const saleTotal = Math.max(1, s.totalValue);
        s.items.forEach((item) => {
          const desc = item.description ? item.description.trim().toUpperCase() : "ITEM";
          if (!itemMap[desc]) {
            itemMap[desc] = { desc, totalSold: 0, totalCost: 0 };
          }
          itemMap[desc].totalSold += Number(item.totalValue) || 0;
          const itemRatio = (Number(item.totalValue) || 0) / saleTotal;
          itemMap[desc].totalCost += saleOpCost * itemRatio;
        });
      }
    });

    return Object.values(itemMap).filter((i) => i.totalSold > 0 && i.totalCost / i.totalSold > 0.30);
  }, [filteredSales]);

  const recommendations = useMemo(() => {
    const recs: string[] = [];

    if (isGastosEstourados) {
      const targetEconomia = excessoGastos;
      recs.push(
        `Reduzir ${formatBRL(targetEconomia)} em despesas e insumos para conter o estouro e retornar ao teto ideal de 20% de gastos (principal foco: ${largestVillain.name}).`
      );
    } else {
      recs.push(
        `Manter os gastos abaixo de 20% das entradas. Seus custos atuais estão saudáveis em ${currentGastosPercent.toFixed(1)}% do faturamento.`
      );
    }

    if (dinheiroPreso > 0) {
      recs.push(
        `Realizar cobrança imediata dos ${pedidosPendentesCount} clientes com saldo pendente na rua, totalizando ${formatBRL(dinheiroPreso)} em aberto para injetar dinheiro no caixa.`
      );
    } else {
      recs.push("Parabéns! Não há valores expressivos pendentes de recebimento na rua no momento.");
    }

    if (lowMarginItems.length > 0) {
      recs.push(
        `Reajustar a tabela de preços dos produtos com margem apertada (ex: ${lowMarginItems[0].desc}), cujo custo operacional ultrapassou 30% do valor de venda.`
      );
    } else {
      recs.push("Sua mixagem de produtos está com boa margem de lucro e custo operacional controlado abaixo de 30%.");
    }

    if (lucroDiff < 0) {
      recs.push(
        `Seu lucro líquido caiu ${Math.abs(lucroDiff).toFixed(1)}% em relação ao período anterior. Impulsione os produtos mais lucrativos e renegocie prazos com fornecedores.`
      );
    } else {
      recs.push(
        `Seu lucro líquido subiu ${lucroDiff.toFixed(1)}% em relação ao período anterior. Continue escalando as vendas e mantendo o rigor financeiro.`
      );
    }

    recs.push(
      "Meta Ideal a Seguir: Manter rigorosamente 70% de Lucro Líquido Real, teto de 20% em Gastos Operacionais e 10% de Reserva de Segurança."
    );

    return recs;
  }, [isGastosEstourados, excessoGastos, largestVillain, formatBRL, dinheiroPreso, pedidosPendentesCount, lowMarginItems, lucroDiff, currentGastosPercent]);

  // Request browser notification permission on mount if supported
  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  // Trigger browser notification and speech alert when high risk is detected
  useEffect(() => {
    if (isGastosEstourados || isLucroQueda) {
      if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
        try {
          new Notification("⚠️ Alerta Financeiro da Gráfica", {
            body: isGastosEstourados ? "Atenção: Estouro de gastos detectado acima de 20%!" : "Atenção: Queda de margem de lucro abaixo de 70%!",
            icon: "/favicon.ico"
          });
        } catch {}
      }
    }
  }, [isGastosEstourados, isLucroQueda]);

  return (
    <div className="space-y-4 md:space-y-6 font-sans animate-fade-in text-slate-100">
      {/* Risk Banner Notification in Top if High Risk */}
      {(isGastosEstourados || isLucroQueda) && (
        <div className="bg-gradient-to-r from-rose-950 via-rose-900 to-amber-950 p-3.5 md:p-4 rounded-2xl border-2 border-rose-500 shadow-[0_0_30px_rgba(244,63,94,0.35)] flex items-center justify-between gap-3 animate-pulse">
          <div className="flex items-center gap-3 text-left">
            <div className="p-2 bg-rose-500 text-white rounded-xl shrink-0">
              <ShieldAlert className="h-5 w-5 animate-bounce" />
            </div>
            <div>
              <h4 className="text-xs md:text-sm font-black uppercase text-rose-200 tracking-wider">
                🚨 ALERTA DE RISCO FINANCEIRO DETECTADO!
              </h4>
              <p className="text-[11px] text-rose-100 font-mono mt-0.5">
                {isGastosEstourados
                  ? `Seus gastos superaram o limite de 20% (${currentGastosPercent.toFixed(1)}% do faturamento).`
                  : `Sua margem de lucro ficou abaixo da meta de 70% (${currentLucroPercent.toFixed(1)}%).`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => playAudioTone("alert")}
            className="px-3 py-1.5 bg-rose-500/30 hover:bg-rose-500/50 text-white rounded-xl border border-rose-400/50 text-xs font-bold shrink-0 cursor-pointer flex items-center gap-1.5 transition"
            title="Tocar Alerta Sonoro"
          >
            <Volume2 className="h-4 w-4" />
            <span>Ouvir Alerta</span>
          </button>
        </div>
      )}

      {/* Header & Date Filter Strip */}
      <div className="bg-slate-950/70 p-4 md:p-5 rounded-2xl border border-cyan-500/35 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-left">
            <div className="p-2.5 bg-gradient-to-br from-cyan-500/20 to-fuchsia-500/20 text-cyan-300 rounded-xl border border-cyan-500/30 shrink-0">
              <Brain className="h-6 w-6 animate-pulse" />
            </div>
            <div>
              <h2 className="text-sm md:text-base font-black uppercase text-white tracking-wider flex items-center gap-2">
                Consultor Financeiro & Detector de Riscos IA
              </h2>
              <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                Análise inteligente com Web Audio API • Metas 70/20/10
              </p>
            </div>
          </div>

          {/* Analyze / Scan Button & Shortcuts */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => triggerScanAnalysis()}
              disabled={isScanning}
              className="px-3.5 py-1.5 bg-gradient-to-r from-cyan-500 to-fuchsia-600 hover:brightness-110 disabled:opacity-50 text-slate-950 font-black text-xs rounded-xl border border-cyan-300 shadow-md shadow-cyan-500/20 transition-all cursor-pointer flex items-center gap-2"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isScanning ? "animate-spin" : ""}`} />
              <span>{isScanning ? "Analisando..." : "Analisar Saúde Financeira"}</span>
            </button>

            {[
              { id: "this_month", label: "Este Mês" },
              { id: "last_month", label: "Mês Passado" },
              { id: "last_3_months", label: "Últimos 3 Meses" },
              { id: "all_year", label: "Ano Todo" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyDatePreset(p.id as any)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer border ${
                  datePreset === p.id
                    ? "bg-cyan-500 text-slate-950 border-cyan-300 shadow-md shadow-cyan-500/30"
                    : "bg-slate-900 hover:bg-slate-850 text-slate-300 border-slate-800"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Custom Inputs Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-850">
          <div className="space-y-1 text-left">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Data Inicial
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setDatePreset("custom");
                triggerScanAnalysis(e.target.value, endDate);
              }}
              className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-white font-mono outline-none"
            />
          </div>

          <div className="space-y-1 text-left">
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
              Data Final
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setDatePreset("custom");
                triggerScanAnalysis(startDate, e.target.value);
              }}
              className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-3 py-1.5 text-xs text-white font-mono outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex items-center justify-end px-2 text-xs font-mono text-slate-400">
            Período Analisado: <strong className="text-white ml-1.5">{startDate.split("-").reverse().join("/")}</strong> até <strong className="text-white ml-1.5">{endDate.split("-").reverse().join("/")}</strong>
          </div>
        </div>
      </div>

      {/* Scanning Animation Overlay Modal or Card if scanning */}
      {isScanning && (
        <div className="p-6 bg-slate-950/90 border-2 border-cyan-500/60 rounded-2xl text-center space-y-3 shadow-2xl animate-fade-in">
          <div className="inline-block p-3 bg-cyan-500/20 text-cyan-300 rounded-full animate-bounce border border-cyan-400/40">
            <RefreshCw className="h-6 w-6 animate-spin" />
          </div>
          <h3 className="text-sm md:text-base font-black text-white uppercase tracking-widest font-mono">
            {scanStage}
          </h3>
          <div className="w-full max-w-md mx-auto h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
            <div className="h-full bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-emerald-400 animate-pulse w-3/4 rounded-full" />
          </div>
        </div>
      )}

      {/* KPI Cards Grid with Animated Number Count-up */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Faturamento & Entradas */}
        <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-850 space-y-2 text-left transition-all hover:border-cyan-500/40">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Faturamento & Entradas</span>
            <DollarSign className="h-4 w-4 text-cyan-400" />
          </div>
          <div className="space-y-0.5">
            <h4 className="text-xl font-black text-white font-mono">
              <AnimatedNumber value={entradasRecebidas} formatFn={formatBRL} />
            </h4>
            <p className="text-[11px] text-slate-400 font-mono">
              Faturamento Bruto: <strong className="text-slate-200">{formatBRL(faturamentoBruto)}</strong>
            </p>
          </div>
          <div className={`text-[10px] font-bold font-mono flex items-center gap-1 ${salesDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {salesDiff >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            <span>{Math.abs(salesDiff).toFixed(1)}% vs período anterior</span>
          </div>
        </div>

        {/* Card 2: Gasto Total */}
        <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-850 space-y-2 text-left transition-all hover:border-rose-500/40">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Gasto Total (Op + Despesas)</span>
            <Coins className="h-4 w-4 text-rose-400" />
          </div>
          <div className="space-y-0.5">
            <h4 className="text-xl font-black text-rose-400 font-mono">
              <AnimatedNumber value={gastoTotal} formatFn={formatBRL} />
            </h4>
            <p className="text-[11px] text-slate-400 font-mono">
              Compromete <strong className="text-rose-300">{currentGastosPercent.toFixed(1)}%</strong> das entradas
            </p>
          </div>
          <div className={`text-[10px] font-bold font-mono flex items-center gap-1 ${gastosDiff <= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {gastosDiff <= 0 ? <ArrowDownRight className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
            <span>{Math.abs(gastosDiff).toFixed(1)}% vs período anterior</span>
          </div>
        </div>

        {/* Card 3: Lucro Líquido Real */}
        <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-850 space-y-2 text-left transition-all hover:border-emerald-500/40">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Lucro Líquido Real</span>
            <TrendingUp className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="space-y-0.5">
            <h4 className={`text-xl font-black font-mono ${lucroLiquidoReal >= 0 ? "text-emerald-400" : "text-rose-500"}`}>
              <AnimatedNumber value={lucroLiquidoReal} formatFn={formatBRL} />
            </h4>
            <p className="text-[11px] text-slate-400 font-mono">
              Margem Real: <strong className="text-emerald-300">{currentLucroPercent.toFixed(1)}%</strong>
            </p>
          </div>
          <div className={`text-[10px] font-bold font-mono flex items-center gap-1 ${lucroDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
            {lucroDiff >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}
            <span>{Math.abs(lucroDiff).toFixed(1)}% vs período anterior</span>
          </div>
        </div>

        {/* Card 4: Meta Ideal com Barras Animadas */}
        <div className="bg-gradient-to-br from-indigo-950/50 to-purple-950/50 p-4 rounded-xl border border-indigo-500/30 space-y-2.5 text-left">
          <div className="flex items-center justify-between text-indigo-300">
            <span className="text-[10px] font-extrabold uppercase tracking-wider">Meta Ideal (70 / 20 / 10)</span>
            <Target className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="space-y-1.5 font-mono text-[11px]">
            <div>
              <div className="flex justify-between items-center text-emerald-300 font-bold mb-0.5">
                <span>Lucro (70%):</span>
                <span>{currentLucroPercent.toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-emerald-500/30">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all duration-1000"
                  style={{ width: `${Math.min(100, Math.max(0, currentLucroPercent))}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center text-rose-300 font-bold mb-0.5">
                <span>Gastos (Teto 20%):</span>
                <span>{currentGastosPercent.toFixed(1)}%</span>
              </div>
              <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-rose-500/30">
                <div
                  className="h-full bg-rose-400 rounded-full transition-all duration-1000"
                  style={{ width: `${Math.min(100, Math.max(0, currentGastosPercent))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Two Main Analytical Blocks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Bloco 1 — ⚠️ Riscos Detectados */}
        <div className="bg-slate-950/70 p-4 md:p-5 rounded-2xl border border-rose-500/35 space-y-4 text-left shadow-lg">
          <div className="flex items-center gap-2.5 pb-3 border-b border-rose-500/20">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-xl border border-rose-500/30">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-xs md:text-sm font-black uppercase text-white tracking-wide">
                Bloco 1 — ⚠️ Riscos Detectados no Período
              </h3>
              <p className="text-[10px] text-slate-400 font-mono">Auditoria automática de estouros e gargalos</p>
            </div>
          </div>

          <div className="space-y-3 font-mono text-xs">
            {/* Risco A: Estouro de Gastos */}
            <div className={`p-3 rounded-xl border transition-all ${isGastosEstourados ? "bg-rose-950/40 border-rose-500/50 text-rose-200" : "bg-slate-900/40 border-slate-800 text-slate-300"}`}>
              <div className="flex items-center justify-between font-bold mb-1">
                <span className="flex items-center gap-2">
                  {isGastosEstourados ? <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" /> : <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
                  <span>Estouro de Gastos (Teto 20%)</span>
                </span>
                <span className={isGastosEstourados ? "text-rose-400 font-black" : "text-emerald-400 font-bold"}>
                  {isGastosEstourados ? `Estourado em ${formatBRL(excessoGastos)}` : "Dentro do Teto"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                {isGastosEstourados
                  ? `Seus gastos consumiram ${currentGastosPercent.toFixed(1)}% do faturamento (acima dos 20% recomendados). O maior vilão de gasto no período foi: ${largestVillain.name} (${formatBRL(largestVillain.value)}).`
                  : `Seus gastos totais estão controlados em ${currentGastosPercent.toFixed(1)}% do faturamento, abaixo do limite máximo de 20%.`}
              </p>
            </div>

            {/* Risco B: Queda de Lucro */}
            <div className={`p-3 rounded-xl border transition-all ${isLucroQueda ? "bg-amber-950/40 border-amber-500/50 text-amber-200" : "bg-slate-900/40 border-slate-800 text-slate-300"}`}>
              <div className="flex items-center justify-between font-bold mb-1">
                <span className="flex items-center gap-2">
                  {isLucroQueda ? <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" /> : <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />}
                  <span>Queda ou Meta de Lucro (70%)</span>
                </span>
                <span className={isLucroQueda ? "text-amber-400 font-black" : "text-emerald-400 font-bold"}>
                  {currentLucroPercent.toFixed(1)}% de Lucro Real
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                {isLucroQueda
                  ? `A margem de lucro líquido real (${currentLucroPercent.toFixed(1)}%) ficou abaixo da meta ideal de 70% ou apresentou retração em relação ao período anterior.`
                  : `Excelente! Sua margem de lucro líquido real está excelente, atingindo ${currentLucroPercent.toFixed(1)}%.`}
              </p>
            </div>

            {/* Risco C: Dinheiro Preso na Rua */}
            <div className={`p-3 rounded-xl border transition-all ${dinheiroPreso > 0 ? "bg-cyan-950/30 border-cyan-500/40 text-cyan-200" : "bg-slate-900/40 border-slate-800 text-slate-300"}`}>
              <div className="flex items-center justify-between font-bold mb-1">
                <span className="flex items-center gap-2">
                  <Coins className="h-4 w-4 text-cyan-400 shrink-0" />
                  <span>Dinheiro Preso na Rua (Pendentes)</span>
                </span>
                <span className="text-cyan-300 font-black">
                  {formatBRL(dinheiroPreso)} ({pedidosPendentesCount} pedidos)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                {dinheiroPreso > 0
                  ? `Existem ${pedidosPendentesCount} pedidos com saldo devedor pendente na rua, totalizando ${formatBRL(dinheiroPreso)} aguardando quitação ou retirada.`
                  : "Nenhum saldo pendente expressivo registrado na rua."}
              </p>
            </div>

            {/* Risco D: Produtos com Margem Baixa */}
            <div className={`p-3 rounded-xl border transition-all ${lowMarginItems.length > 0 ? "bg-rose-950/40 border-rose-500/50 text-rose-200" : "bg-slate-900/40 border-slate-800 text-slate-300"}`}>
              <div className="flex items-center justify-between font-bold mb-1">
                <span className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-rose-400 shrink-0" />
                  <span>Produtos com Margem Baixa</span>
                </span>
                <span className={lowMarginItems.length > 0 ? "text-rose-400 font-black" : "text-emerald-400 font-bold"}>
                  {lowMarginItems.length} itens identificados
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                {lowMarginItems.length > 0
                  ? `Foram identificados itens no período (ex: ${lowMarginItems[0].desc}) cujo custo operacional ultrapassou 30% do valor de venda.`
                  : "Todos os produtos vendidos no período mantiveram custo operacional saudável abaixo de 30%."}
              </p>
            </div>
          </div>
        </div>

        {/* Bloco 2 — ✅ O Que Fazer Para Melhorar */}
        <div className="bg-slate-950/70 p-4 md:p-5 rounded-2xl border border-emerald-500/35 space-y-4 text-left shadow-lg">
          <div className="flex items-center gap-2.5 pb-3 border-b border-emerald-500/20">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-xl border border-emerald-500/30">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-xs md:text-sm font-black uppercase text-white tracking-wide">
                Bloco 2 — ✅ Recomendações Práticas da IA
              </h3>
              <p className="text-[10px] text-slate-400 font-mono">Ações estratégicas com os números reais da gráfica</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {recommendations.map((rec, idx) => (
              <div key={idx} className="p-3 bg-slate-900/60 border border-slate-800/80 rounded-xl flex items-start gap-3">
                <div className="h-6 w-6 rounded-full bg-emerald-500/20 text-emerald-400 font-black text-xs flex items-center justify-center shrink-0 border border-emerald-500/30 font-mono mt-0.5">
                  {idx + 1}
                </div>
                <p className="text-xs text-slate-200 font-sans leading-relaxed">
                  {rec}
                </p>
              </div>
            ))}
          </div>

          <div className="p-3 bg-cyan-950/30 border border-cyan-500/30 rounded-xl flex items-center gap-3">
            <div className="p-2 bg-cyan-500/20 text-cyan-300 rounded-lg shrink-0">
              <Target className="h-4 w-4" />
            </div>
            <p className="text-[11px] text-cyan-200 font-mono leading-tight">
              Dica do Consultor: Revise sua tabela de preços semanalmente e dê baixa nos pagamentos assim que o cliente retirar o material.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
