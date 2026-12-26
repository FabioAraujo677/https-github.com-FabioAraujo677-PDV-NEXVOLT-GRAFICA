import React, { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Calendar,
  DollarSign,
  X,
} from "lucide-react";
import { getTodayBrasiliaYMD } from "../types";
import {
  MonthlyBill,
  getActiveAlertBills,
} from "../utils/monthlyBills";

const formatBRL = (val: number) =>
  (Number(val) || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const formatTodayBR = (ymd: string) => {
  const [y, m, d] = ymd.split("-");
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
};

interface MonthlyBillAlertsBannerProps {
  bills: MonthlyBill[];
  onRequestPayBill: (bill: MonthlyBill) => void;
  dismissedBillIds?: string[];
  onDismissBill?: (billId: string) => void;
}

export function MonthlyBillAlertsBanner({
  bills,
  onRequestPayBill,
  dismissedBillIds,
  onDismissBill,
}: MonthlyBillAlertsBannerProps) {
  const [localDismissedIds, setLocalDismissedIds] = useState<string[]>([]);
  const todayYMD = getTodayBrasiliaYMD();

  const activeDismissedSet = useMemo(() => {
    const source = dismissedBillIds !== undefined ? dismissedBillIds : localDismissedIds;
    return new Set(source);
  }, [dismissedBillIds, localDismissedIds]);

  const alertItems = useMemo(() => {
    return getActiveAlertBills(bills, todayYMD).filter(
      ({ bill }) => !activeDismissedSet.has(bill.id)
    );
  }, [bills, activeDismissedSet, todayYMD]);

  if (alertItems.length === 0) return null;

  const urgentItems = alertItems.filter(
    (item) => item.info.status === "due_today" || item.info.status === "overdue"
  );
  const tomorrowItems = alertItems.filter(
    (item) => item.info.status === "due_tomorrow"
  );

  const handleDismissSingleBanner = (billId: string) => {
    if (onDismissBill) {
      onDismissBill(billId);
    } else {
      setLocalDismissedIds((prev) =>
        prev.includes(billId) ? prev : [...prev, billId]
      );
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Alertas Vermelho/Rosa: Vence Hoje ou Atrasado */}
      {urgentItems.map(({ bill, info }) => {
        const isToday = info.status === "due_today";
        return (
          <div
            key={`alert-urgent-${bill.id}`}
            className="rounded-2xl border border-rose-500/60 bg-gradient-to-r from-rose-950/90 via-[#2a0a16]/90 to-slate-950/90 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_8px_24px_rgba(244,63,94,0.18)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-xl bg-rose-500/20 border border-rose-400/50 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-4 w-4 text-rose-300 animate-pulse" />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black text-rose-100 leading-snug break-words">
                  {isToday
                    ? `Atenção: Sua conta ${bill.name} (${formatBRL(bill.value)}) vence hoje!`
                    : `Atenção: Sua conta ${bill.name} (${formatBRL(bill.value)}) venceu em ${info.effectiveDueDateBR} e está atrasada!`}
                </p>
                <p className="text-[11px] text-rose-200/75 mt-0.5">
                  Categoria: {bill.category} • Vencimento: {info.effectiveDueDateBR}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
              <button
                type="button"
                onClick={() => onRequestPayBill(bill)}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 hover:brightness-110 text-white font-black text-[11px] uppercase tracking-wider shadow-[0_0_16px_rgba(244,63,94,0.4)] cursor-pointer transition-all active:scale-95 whitespace-nowrap"
              >
                PAGAR AGORA
              </button>
              <button
                type="button"
                onClick={() => handleDismissSingleBanner(bill.id)}
                title={`Minimizar alerta de ${bill.name} nesta sessão`}
                aria-label={`Minimizar alerta de ${bill.name}`}
                className="p-1.5 rounded-lg text-rose-300/70 hover:text-white hover:bg-rose-500/20 cursor-pointer transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}

      {/* Alertas Âmbar: Vence Amanhã */}
      {tomorrowItems.map(({ bill, info }) => (
        <div
          key={`alert-tomorrow-${bill.id}`}
          className="rounded-2xl border border-amber-500/55 bg-gradient-to-r from-amber-950/85 via-[#241606]/90 to-slate-950/90 px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-[0_8px_24px_rgba(245,158,11,0.14)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center shrink-0">
              <BellRing className="h-4 w-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-black text-amber-100 leading-snug break-words">
                Lembrete: Sua conta {bill.name} ({formatBRL(bill.value)}) vence amanhã!
              </p>
              <p className="text-[11px] text-amber-200/75 mt-0.5">
                Categoria: {bill.category} • Vencimento: {info.effectiveDueDateBR}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
            <button
              type="button"
              onClick={() => onRequestPayBill(bill)}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-400 hover:brightness-110 text-slate-950 font-black text-[11px] uppercase tracking-wider shadow-[0_0_14px_rgba(245,158,11,0.35)] cursor-pointer transition-all active:scale-95 whitespace-nowrap"
            >
              Já Paguei / Dar Baixa
            </button>
            <button
              type="button"
              onClick={() => handleDismissSingleBanner(bill.id)}
              title={`Minimizar alerta de ${bill.name} nesta sessão`}
              aria-label={`Minimizar alerta de ${bill.name}`}
              className="p-1.5 rounded-lg text-amber-300/70 hover:text-white hover:bg-amber-500/20 cursor-pointer transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

interface MonthlyBillPayModalProps {
  bill: MonthlyBill | null;
  onClose: () => void;
  onConfirmPay: (
    bill: MonthlyBill,
    paidAmount: number,
    paymentMethod: "pix" | "dinheiro" | "cartão",
    paidDate: string
  ) => Promise<boolean>;
}

export function MonthlyBillPayModal({
  bill,
  onClose,
  onConfirmPay,
}: MonthlyBillPayModalProps) {
  const todayYMD = getTodayBrasiliaYMD();
  const [amountStr, setAmountStr] = useState("");
  const [paidDate, setPaidDate] = useState<string>(todayYMD);
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "dinheiro" | "cartão">("pix");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (bill) {
      setAmountStr((Number(bill.value) || 0).toFixed(2).replace(".", ","));
      setPaidDate(getTodayBrasiliaYMD());
      setPaymentMethod("pix");
      setErrorMsg("");
      setIsSubmitting(false);
    }
  }, [bill]);

  const effectivePaidDate = paidDate && /^\d{4}-\d{2}-\d{2}$/.test(paidDate) ? paidDate : todayYMD;
  const effectivePaidDateBR = formatTodayBR(effectivePaidDate);

  const parsedValue = useMemo(() => {
    const clean = amountStr
      .replace("R$", "")
      .replace(/\./g, "")
      .replace(",", ".")
      .trim();
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : Number(num.toFixed(2));
  }, [amountStr]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bill || isSubmitting) return;

    if (parsedValue <= 0) {
      setErrorMsg("Informe um valor pago válido maior que zero.");
      return;
    }

    if (!paidDate || !/^\d{4}-\d{2}-\d{2}$/.test(paidDate)) {
      setErrorMsg("Informe uma data de pagamento válida.");
      return;
    }

    setErrorMsg("");
    setIsSubmitting(true);
    try {
      const ok = await onConfirmPay(bill, parsedValue, paymentMethod, paidDate);
      if (ok) {
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {bill && (
        <div className="fixed inset-0 z-[120] overflow-y-auto bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className="bg-slate-900 border border-emerald-500/40 rounded-2xl md:rounded-3xl w-full max-w-md shadow-[0_0_40px_rgba(16,185,129,0.2)] relative overflow-hidden"
          >
            <div className="p-4 sm:p-5 border-b border-slate-800 bg-emerald-950/20 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-white truncate">
                    Confirmar Pagamento
                  </h3>
                  <p className="text-[11px] text-emerald-300/80 truncate">
                    Lançamento automático em Despesas & Relatórios
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="h-8 w-8 rounded-lg bg-slate-950 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                Confirmar pagamento de{" "}
                <strong className="text-white">{bill.name}</strong> no valor de{" "}
                <strong className="text-emerald-400">
                  {formatBRL(parsedValue > 0 ? parsedValue : bill.value)}
                </strong>{" "}
                com data de{" "}
                <strong className="text-cyan-300">{effectivePaidDateBR}</strong>?
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Valor Pago (pode ajustar)
                  </label>
                  <div className="relative">
                    <DollarSign className="h-4 w-4 text-emerald-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={amountStr}
                      onChange={(e) => setAmountStr(e.target.value)}
                      placeholder="0,00"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-400 rounded-xl pl-8 pr-3 py-2.5 text-sm font-mono font-bold text-white outline-none transition-colors"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                    Data em que foi pago
                  </label>
                  <div className="relative">
                    <input
                      type="date"
                      value={paidDate}
                      onChange={(e) => setPaidDate(e.target.value)}
                      required
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl px-3 py-2.5 text-sm font-mono font-bold text-cyan-200 outline-none transition-colors"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 block">
                  Forma de Pagamento
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "pix", label: "PIX" },
                      { id: "dinheiro", label: "Dinheiro" },
                      { id: "cartão", label: "Cartão" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        paymentMethod === opt.id
                          ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                          : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-2.5 flex items-start gap-2 text-[11px] text-slate-300">
                <Calendar className="h-3.5 w-3.5 text-cyan-400 shrink-0 mt-0.5" />
                <span>
                  A conta será marcada como <strong>PAGO</strong> neste mês (mantendo a Meta Diária intacta) e registrada em <strong>Despesas</strong> na data{" "}
                  <strong className="text-cyan-300">{effectivePaidDateBR}</strong> como{" "}
                  <span className="text-cyan-300">"{bill.name} (Conta Fixa)"</span>.
                </span>
              </div>

              {errorMsg && (
                <p className="text-xs font-bold text-rose-400">{errorMsg}</p>
              )}

              <div className="pt-2 border-t border-slate-800 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider shadow-[0_0_16px_rgba(16,185,129,0.35)] cursor-pointer transition-all disabled:opacity-60"
                >
                  {isSubmitting ? "Registrando..." : "Confirmar Pagamento"}
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
