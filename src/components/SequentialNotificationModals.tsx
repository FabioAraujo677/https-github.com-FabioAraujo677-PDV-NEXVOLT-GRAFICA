import React, { useState } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  MessageCircle,
  Phone,
  Receipt,
  CheckCircle2,
  ArrowRight,
  Calendar,
  Package,
  X,
} from "lucide-react";
import type { Sale } from "../types";
import type { MonthlyBill } from "./MonthlyExpensesMeta";
import {
  DEFAULT_OVERDUE_PICKUP_MESSAGE,
  formatNotificationTemplate,
} from "../utils/notificationTemplates";

export interface OverduePickupEntry {
  sale: Sale;
  daysLate: number;
}

export interface OverdueBillEntry {
  bill: MonthlyBill;
  daysLate: number;
}

interface OverduePickupsModalProps {
  entries: OverduePickupEntry[];
  messageTemplate?: string;
  queuePosition: number;
  queueTotal: number;
  onAcknowledge: () => void;
  onOpenPending: () => void;
}

function buildWhatsAppWaMeUrl(rawPhone: string | undefined, text: string): string | null {
  const digits = String(rawPhone || "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const fullPhone = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${fullPhone}?text=${encodeURIComponent(text)}`;
}

function formatDaysLateBadge(daysLate: number): string {
  return daysLate === 1 ? "1 DIA DE ATRASO" : `${daysLate} DIAS DE ATRASO`;
}

export function OverduePickupsModal({
  entries,
  messageTemplate,
  queuePosition,
  queueTotal,
  onAcknowledge,
  onOpenPending,
}: OverduePickupsModalProps) {
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const hasMore = queuePosition < queueTotal;

  const totalPendingValue = entries.reduce(
    (sum, item) => sum + Math.max(0, Number(item.sale.balanceDue || 0)),
    0
  );

  const templateToUse =
    messageTemplate && messageTemplate.trim()
      ? messageTemplate.trim()
      : DEFAULT_OVERDUE_PICKUP_MESSAGE;

  return (
    <div className="fixed inset-0 z-[999995] flex items-center justify-center p-3 md:p-5 bg-slate-950/92 backdrop-blur-xl overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.93, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.93, y: 24 }}
        transition={{ type: "spring", damping: 22 }}
        className="relative w-full max-w-2xl bg-slate-900/95 border border-rose-500/45 rounded-3xl shadow-[0_0_55px_rgba(244,63,94,0.22)] overflow-hidden my-4"
      >
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-rose-500 via-amber-400 to-pink-500" />

        <div className="p-5 md:p-7 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-400 shrink-0 shadow-[0_0_20px_rgba(244,63,94,0.2)]">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/35 text-rose-300 text-[10px] font-mono font-extrabold uppercase tracking-wider">
                    1º Acesso do Dia
                  </span>
                  {queueTotal > 1 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-black uppercase">
                      Notificação {queuePosition} de {queueTotal}
                    </span>
                  )}
                </div>
                <h2 className="text-xl md:text-2xl font-black text-white uppercase tracking-tight mt-2 leading-none">
                  RETIRADAS EM ATRASO
                </h2>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  Envie avisos pelo WhatsApp para quantos clientes quiser (a janela permanece aberta). Quando terminar, clique em{" "}
                  <strong className="text-white">
                    {hasMore ? "CIENTE / PRÓXIMA" : "CIENTE"}
                  </strong>
                  .
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onAcknowledge}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title={hasMore ? "Avançar para a próxima notificação" : "Fechar aviso"}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Summary Bar */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-950/85 border border-slate-800 text-center font-mono">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block font-bold">
                Pedidos Atrasados
              </span>
              <strong className="text-lg md:text-xl font-black text-rose-400 block mt-0.5">
                {entries.length}
              </strong>
            </div>
            <div className="border-l border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block font-bold">
                Saldo Pendente Total
              </span>
              <strong className="text-lg md:text-xl font-black text-amber-300 block mt-0.5">
                {totalPendingValue.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
              </strong>
            </div>
          </div>

          {/* Overdue Orders List */}
          <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1 customize-scrollbar">
            {entries.map(({ sale, daysLate }) => {
              const itemsSummary =
                (Array.isArray(sale.items) ? sale.items : [])
                  .map((it) => `${it.quantity}x ${it.description}`)
                  .join(", ") || "Pedido aguardando retirada";
              const pendingBalance = Math.max(0, Number(sale.balanceDue || 0));
              const waText = formatNotificationTemplate(templateToUse, {
                cliente: sale.clientName || "Cliente",
                dias_atraso: daysLate,
                itens: itemsSummary,
                valor_restante: pendingBalance,
              });
              const waUrl = buildWhatsAppWaMeUrl(sale.clientPhone, waText);
              const wasSent = Boolean(sentIds[sale.id]);
              const isSevere = daysLate >= 3;

              return (
                <div
                  key={sale.id}
                  className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 ${
                    wasSent
                      ? "bg-emerald-950/15 border-emerald-500/30"
                      : "bg-slate-950/75 border-slate-800 hover:border-rose-500/40"
                  }`}
                >
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-white uppercase tracking-wide">
                        {sale.clientName}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-mono font-black uppercase border ${
                          isSevere
                            ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                            : "bg-amber-500/20 border-amber-400/50 text-amber-200"
                        }`}
                      >
                        {formatDaysLateBadge(daysLate)}
                      </span>
                      {wasSent && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-[10px] font-bold uppercase">
                          <CheckCircle2 className="h-3 w-3" />
                          Aberto no Whats
                        </span>
                      )}
                    </div>

                    {sale.clientPhone && (
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-cyan-300">
                        <Phone className="h-3 w-3 shrink-0" />
                        <span>{sale.clientPhone}</span>
                      </div>
                    )}

                    <div className="flex items-start gap-1.5 text-xs text-slate-300 leading-snug">
                      <Package className="h-3.5 w-3.5 text-slate-500 shrink-0 mt-0.5" />
                      <span className="break-words">{itemsSummary}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] font-mono">
                      {sale.deliveryDate && (
                        <span className="text-slate-400 flex items-center gap-1">
                          <Calendar className="h-3 w-3 text-slate-500" />
                          Prev.: {sale.deliveryDate.split("T")[0].split("-").reverse().join("/")}
                        </span>
                      )}
                      {pendingBalance > 0 ? (
                        <span className="text-amber-300 font-bold">
                          Valor pendente:{" "}
                          {pendingBalance.toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-bold">
                          Pago (aguardando retirada)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 flex sm:flex-col items-stretch sm:items-end justify-end gap-2">
                    {waUrl ? (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => {
                          setSentIds((prev) => ({ ...prev, [sale.id]: true }));
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-500 hover:from-emerald-400 hover:to-green-400 text-slate-950 text-xs font-black uppercase tracking-wide shadow-lg shadow-emerald-500/20 transition-all active:scale-95 whitespace-nowrap"
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>ENVIAR WHATSAPP</span>
                      </a>
                    ) : (
                      <span className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-500 text-[10px] font-bold uppercase text-center">
                        Sem telefone
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onOpenPending}
              className="w-full sm:w-auto px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold uppercase cursor-pointer transition-colors"
            >
              Ver Painel de Retiradas
            </button>

            <button
              type="button"
              onClick={onAcknowledge}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-rose-500 via-pink-500 to-fuchsia-500 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(244,63,94,0.3)] flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
            >
              <span>{hasMore ? "CIENTE / PRÓXIMA" : "CIENTE"}</span>
              {hasMore && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}

interface OverdueBillsQueueModalProps {
  entries: OverdueBillEntry[];
  queuePosition: number;
  queueTotal: number;
  onAcknowledge: () => void;
  onOpenMonthlyBills: () => void;
}

export function OverdueBillsQueueModal({
  entries,
  queuePosition,
  queueTotal,
  onAcknowledge,
  onOpenMonthlyBills,
}: OverdueBillsQueueModalProps) {
  const hasMore = queuePosition < queueTotal;
  const totalValue = entries.reduce((sum, item) => sum + Number(item.bill.value || 0), 0);

  return (
    <div className="fixed inset-0 z-[999995] flex items-center justify-center p-3 md:p-5 bg-slate-950/92 backdrop-blur-xl overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.93, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.93, y: 24 }}
        transition={{ type: "spring", damping: 22 }}
        className="relative w-full max-w-2xl bg-slate-900/95 border border-fuchsia-500/45 rounded-3xl shadow-[0_0_55px_rgba(217,70,239,0.2)] overflow-hidden my-4"
      >
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-400" />

        <div className="p-5 md:p-7 space-y-5">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="p-3 rounded-2xl bg-fuchsia-500/15 border border-fuchsia-500/40 text-fuchsia-300 shrink-0 shadow-[0_0_20px_rgba(217,70,239,0.2)]">
                <Receipt className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-200 text-[10px] font-mono font-extrabold uppercase tracking-wider">
                    1º Acesso do Dia
                  </span>
                  {queueTotal > 1 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-black uppercase">
                      Notificação {queuePosition} de {queueTotal}
                    </span>
                  )}
                </div>
                <h2 className="text-xl md:text-2xl font-black text-white uppercase tracking-tight mt-2 leading-none">
                  CONTAS / CARNÊS VENCIDOS
                </h2>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  Você possui contas ou carnês pendentes com data de vencimento anterior a hoje.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onAcknowledge}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              title={hasMore ? "Avançar para a próxima notificação" : "Fechar aviso"}
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Summary Bar */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-950/85 border border-slate-800 text-center font-mono">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block font-bold">
                Contas Pendentes
              </span>
              <strong className="text-lg md:text-xl font-black text-fuchsia-300 block mt-0.5">
                {entries.length}
              </strong>
            </div>
            <div className="border-l border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block font-bold">
                Total Vencido
              </span>
              <strong className="text-lg md:text-xl font-black text-amber-300 block mt-0.5">
                {totalValue.toLocaleString("pt-BR", {
                  style: "currency",
                  currency: "BRL",
                })}
              </strong>
            </div>
          </div>

          {/* Bills List */}
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1 customize-scrollbar">
            {entries.map(({ bill, daysLate }) => (
              <div
                key={bill.id}
                className="p-3.5 rounded-2xl bg-slate-950/75 border border-slate-800 hover:border-fuchsia-500/35 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-white">{bill.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-black uppercase border ${
                        daysLate >= 3
                          ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                          : "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      }`}
                    >
                      {formatDaysLateBadge(daysLate)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-400">
                    <span>{bill.category}</span>
                    {bill.dueDate && (
                      <span>
                        Venc.: {bill.dueDate.split("T")[0].split("-").reverse().join("/")}
                      </span>
                    )}
                  </div>
                </div>
                <strong className="text-sm font-mono font-black text-amber-300 shrink-0">
                  {Number(bill.value || 0).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  })}
                </strong>
              </div>
            ))}
          </div>

          {/* Footer */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onOpenMonthlyBills}
              className="w-full sm:w-auto px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold uppercase cursor-pointer transition-colors"
            >
              Ver Gastos / Contas
            </button>
            <button
              type="button"
              onClick={onAcknowledge}
              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-gradient-to-r from-fuchsia-500 to-purple-600 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider shadow-[0_0_20px_rgba(217,70,239,0.3)] flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
            >
              <span>{hasMore ? "CIENTE / PRÓXIMA" : "CIENTE"}</span>
              {hasMore && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
