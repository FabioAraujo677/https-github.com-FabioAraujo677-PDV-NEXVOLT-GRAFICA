import React, { useState, useEffect } from "react";
import { motion } from "motion/react";
import {
  AlertTriangle,
  MessageCircle,
  Phone,
  CheckCircle2,
  ArrowRight,
  Calendar,
  Package,
  X,
} from "lucide-react";
import type { Sale } from "../types";
import {
  DEFAULT_OVERDUE_PICKUP_MESSAGE,
  formatNotificationTemplate,
} from "../utils/notificationTemplates";
import {
  USER_CUSTOM_BG_UPDATED_EVENT,
  resolveUserBackgroundUrl,
} from "../utils/backgroundPreferences";

export interface OverduePickupEntry {
  sale: Sale;
  daysLate: number;
}

interface OverduePickupsModalProps {
  entries: OverduePickupEntry[];
  messageTemplate?: string;
  userId?: string | null;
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
  userId,
  queuePosition,
  queueTotal,
  onAcknowledge,
  onOpenPending,
}: OverduePickupsModalProps) {
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [bgUrl, setBgUrl] = useState<string>(() => resolveUserBackgroundUrl(userId));
  const hasMore = queuePosition < queueTotal;

  useEffect(() => {
    setBgUrl(resolveUserBackgroundUrl(userId));
  }, [userId]);

  useEffect(() => {
    const handleBgUpdated = () => {
      setBgUrl(resolveUserBackgroundUrl(userId));
    };
    window.addEventListener(USER_CUSTOM_BG_UPDATED_EVENT, handleBgUpdated);
    return () => window.removeEventListener(USER_CUSTOM_BG_UPDATED_EVENT, handleBgUpdated);
  }, [userId]);

  const totalPendingValue = entries.reduce(
    (sum, item) => sum + Math.max(0, Number(item.sale.balanceDue || 0)),
    0
  );

  const templateToUse =
    messageTemplate && messageTemplate.trim()
      ? messageTemplate.trim()
      : DEFAULT_OVERDUE_PICKUP_MESSAGE;

  return (
    <div
      className="fixed inset-0 z-[999995] flex items-center justify-center p-3 md:p-5 overflow-y-auto bg-[#060711]"
      style={{
        backgroundImage: `url(${bgUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      {/* Subtle atmospheric scrim preserving left plotter & right shelves */}
      <div className="fixed inset-0 bg-[#05060e]/35 pointer-events-none" />

      <motion.div
        initial={{ opacity: 0, scale: 0.93, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.93, y: 24 }}
        transition={{ type: "spring", damping: 22 }}
        className="relative z-10 w-full max-w-2xl rounded-[28px] p-[1.5px] my-4 shadow-[0_0_52px_rgba(168,85,247,0.32),0_0_40px_rgba(249,115,22,0.24),0_26px_70px_rgba(0,0,0,0.82)]"
        style={{
          background:
            "linear-gradient(135deg, rgba(168,85,247,0.95) 0%, rgba(236,72,153,0.85) 48%, rgba(249,115,22,0.95) 100%)",
        }}
      >
        <div
          className="relative rounded-[26.5px] overflow-hidden"
          style={{
            background: "rgba(15, 16, 28, 0.78)",
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",
          }}
        >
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
                    ENTREGAS E RETIRADAS EM ATRASO
                  </h2>
                  <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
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
                className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                title={hasMore ? "Avançar para a próxima notificação" : "Fechar aviso"}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Summary Bar */}
            <div className="grid grid-cols-2 gap-3 p-3.5 rounded-2xl bg-slate-950/55 border border-white/12 text-center font-mono">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-slate-300 block font-bold">
                  PEDIDOS EM ATRASO
                </span>
                <strong className="text-lg md:text-xl font-black text-rose-400 block mt-0.5">
                  {entries.length}
                </strong>
              </div>
              <div className="border-l border-white/12">
                <span className="text-[10px] uppercase tracking-wider text-slate-300 block font-bold">
                  SALDO A RECEBER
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
                        ? "bg-emerald-950/25 border-emerald-500/35"
                        : "bg-slate-950/45 border-purple-400/25 hover:border-purple-400/50"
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

                      <div className="flex items-start gap-1.5 text-xs text-slate-200 leading-snug">
                        <Package className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                        <span className="break-words">{itemsSummary}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px] font-mono">
                        {sale.deliveryDate && (
                          <span className="text-slate-300 flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-400" />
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
                          <span>WHATSAPP</span>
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
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-3 border-t border-white/12">
              <button
                type="button"
                onClick={onOpenPending}
                className="w-full sm:w-auto px-4 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-100 text-xs font-bold uppercase cursor-pointer transition-colors"
              >
                VER PEDIDOS EM ABERTO
              </button>

              <button
                type="button"
                onClick={onAcknowledge}
                className="w-full sm:w-auto px-7 py-3 rounded-xl bg-gradient-to-r from-purple-600 via-fuchsia-500 to-orange-500 hover:brightness-110 text-white text-xs font-black uppercase tracking-wider shadow-[0_0_24px_rgba(168,85,247,0.4),0_0_18px_rgba(249,115,22,0.3)] flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
              >
                <span>{hasMore ? "CIENTE / PRÓXIMA" : "CIENTE"}</span>
                {hasMore && <ArrowRight className="h-4 w-4" />}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
