import React, { useRef, useState } from "react";
import {
  BellRing,
  Clock,
  Package,
  AlertTriangle,
  Receipt,
  Sunset,
  RotateCcw,
  Save,
  CheckCircle2,
  Eye,
  MessageSquareText,
  Sparkles,
  ShieldCheck,
  Copy,
  Bell,
} from "lucide-react";
import { CompanyProfile } from "../types";
import {
  DEFAULT_OVERDUE_PICKUP_MESSAGE,
  DEFAULT_TODAY_DELIVERY_MESSAGE,
  DEFAULT_OVERDUE_BILLS_MESSAGE,
  DEFAULT_CASH_CLOSING_MESSAGE,
  formatNotificationTemplate,
} from "../utils/notificationTemplates";

interface AutoNotificationsPanelProps {
  overduePickupAlertEnabled: boolean;
  onChangeOverduePickupEnabled: (next: boolean) => void;
  overduePickupAlertMessage: string;
  onChangeOverduePickupMessage: (next: string) => void;

  todayDeliveryAlertEnabled: boolean;
  onChangeTodayDeliveryEnabled: (next: boolean) => void;
  todayDeliveryAlertMessage: string;
  onChangeTodayDeliveryMessage: (next: string) => void;

  overdueBillsAlertEnabled: boolean;
  onChangeOverdueBillsEnabled: (next: boolean) => void;
  overdueBillsAlertMessage: string;
  onChangeOverdueBillsMessage: (next: string) => void;

  cashClosingReminderEnabled: boolean;
  onChangeCashClosingEnabled: (next: boolean) => void;
  cashClosingReminderTime: string;
  onChangeCashClosingTime: (next: string) => void;
  cashClosingReminderMessage: string;
  onChangeCashClosingMessage: (next: string) => void;
  defaultClosingTime: string;
  onTestCashClosingReminder: () => void;

  onPersistPartial: (overrides: Partial<CompanyProfile>, feedbackText: string) => Promise<void>;
  savingKey: string | null;
  feedbackBanner: { type: "success" | "error"; text: string } | null;
}

type NotificationCardId = "overdue_pickup" | "today_delivery" | "overdue_bills" | "cash_closing";

export function AutoNotificationsPanel({
  overduePickupAlertEnabled,
  onChangeOverduePickupEnabled,
  overduePickupAlertMessage,
  onChangeOverduePickupMessage,
  todayDeliveryAlertEnabled,
  onChangeTodayDeliveryEnabled,
  todayDeliveryAlertMessage,
  onChangeTodayDeliveryMessage,
  overdueBillsAlertEnabled,
  onChangeOverdueBillsEnabled,
  overdueBillsAlertMessage,
  onChangeOverdueBillsMessage,
  cashClosingReminderEnabled,
  onChangeCashClosingEnabled,
  cashClosingReminderTime,
  onChangeCashClosingTime,
  cashClosingReminderMessage,
  onChangeCashClosingMessage,
  defaultClosingTime,
  onTestCashClosingReminder,
  onPersistPartial,
  savingKey,
  feedbackBanner,
}: AutoNotificationsPanelProps) {
  const [previewOpen, setPreviewOpen] = useState<Record<NotificationCardId, boolean>>({
    overdue_pickup: false,
    today_delivery: false,
    overdue_bills: false,
    cash_closing: false,
  });
  const [copiedId, setCopiedId] = useState<NotificationCardId | null>(null);

  const overduePickupRef = useRef<HTMLTextAreaElement>(null);
  const todayDeliveryRef = useRef<HTMLTextAreaElement>(null);
  const overdueBillsRef = useRef<HTMLTextAreaElement>(null);

  const activeTotal = [
    overduePickupAlertEnabled,
    todayDeliveryAlertEnabled,
    overdueBillsAlertEnabled,
    cashClosingReminderEnabled,
  ].filter(Boolean).length;

  const insertTagAtCursor = (
    ref: React.RefObject<HTMLTextAreaElement | null>,
    currentVal: string,
    tag: string,
    setter: (next: string) => void
  ) => {
    const el = ref.current;
    if (!el) {
      setter(`${currentVal}${currentVal && !currentVal.endsWith(" ") ? " " : ""}${tag}`);
      return;
    }
    const start = el.selectionStart ?? currentVal.length;
    const end = el.selectionEnd ?? currentVal.length;
    const nextVal = `${currentVal.slice(0, start)}${tag}${currentVal.slice(end)}`;
    setter(nextVal);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + tag.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleCopyPreview = async (id: NotificationCardId, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const effectiveClosingTime = cashClosingReminderTime || defaultClosingTime || "18:00";

  const previewOverduePickup = formatNotificationTemplate(
    overduePickupAlertMessage || DEFAULT_OVERDUE_PICKUP_MESSAGE,
    {
      cliente: "Maria Silva",
      dias_atraso: 3,
      itens: "2x Banner 1,20x0,80m",
      valor_restante: "R$ 85,00",
    }
  );

  const previewTodayDelivery = formatNotificationTemplate(
    todayDeliveryAlertMessage || DEFAULT_TODAY_DELIVERY_MESSAGE,
    {
      cliente: "João Souza",
      itens: "500x Cartões de Visita",
      valor_restante: "R$ 45,00",
    }
  );

  const previewOverdueBills = formatNotificationTemplate(
    overdueBillsAlertMessage || DEFAULT_OVERDUE_BILLS_MESSAGE,
    {
      cliente: "Ana Costa",
      dias_atraso: 5,
      valor_restante: "R$ 160,00",
    }
  );

  return (
    <div className="space-y-4 md:space-y-5 bg-slate-950/60 border border-cyan-500/25 rounded-2xl p-3.5 md:p-6 shadow-[0_0_30px_rgba(6,182,212,0.08)]">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-800/90 pb-4">
        <div className="flex items-start md:items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-gradient-to-br from-cyan-500/20 via-slate-900 to-fuchsia-500/20 border border-cyan-400/40 text-cyan-300 shadow-[0_0_15px_rgba(6,182,212,0.2)] shrink-0">
            <BellRing className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm md:text-base font-black text-white uppercase tracking-wider">
                Central de Avisos Automáticos do Sistema
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-400/35">
                {activeTotal}/4 Ativas
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Ative, desative e personalize as mensagens de cada aviso automático. Tudo é salvo no perfil da sua empresa na nuvem (isolado por conta).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[10px] font-semibold text-emerald-300 shrink-0 self-start md:self-auto">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>Sincronizado no SuperDB</span>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedbackBanner && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center gap-2 animate-fade-in ${
            feedbackBanner.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
              : "bg-rose-500/10 border-rose-500/35 text-rose-300"
          }`}
        >
          {feedbackBanner.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedbackBanner.text}</span>
        </div>
      )}

      {/* Grid of 4 Automatic Notifications */}
      <div className="grid grid-cols-1 gap-4">
        {/* A) AVISO DE RETIRADAS EM ATRASO (1º ACESSO DO DIA) */}
        <div
          className={`rounded-2xl border p-4 md:p-5 transition-all space-y-4 ${
            overduePickupAlertEnabled
              ? "bg-gradient-to-br from-slate-950 via-slate-900/90 to-rose-950/20 border-rose-500/35 shadow-[0_0_20px_rgba(244,63,94,0.06)]"
              : "bg-slate-950/70 border-slate-800/80 opacity-85"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`p-2.5 rounded-xl border shrink-0 ${
                  overduePickupAlertEnabled
                    ? "bg-rose-500/15 border-rose-500/35 text-rose-300"
                    : "bg-slate-900 border-slate-800 text-slate-500"
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs md:text-sm font-black text-white uppercase tracking-wide">
                    a) Aviso de Retiradas em Atraso (1º acesso do dia)
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border ${
                      overduePickupAlertEnabled
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {overduePickupAlertEnabled ? "Ativado" : "Desativado"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Exibe um alerta no primeiro acesso do dia listando pedidos cuja data de entrega já passou e que ainda aguardam retirada ou pagamento, com atalho de envio no WhatsApp.
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0 self-end sm:self-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {savingKey === "overduePickup" ? "Salvando..." : overduePickupAlertEnabled ? "Ligado" : "Desligado"}
              </span>
              <input
                type="checkbox"
                checked={overduePickupAlertEnabled}
                disabled={savingKey !== null}
                onChange={(e) => {
                  const next = e.target.checked;
                  onChangeOverduePickupEnabled(next);
                  void onPersistPartial(
                    { overduePickupAlertEnabled: next },
                    next
                      ? "Aviso de Retiradas em Atraso ATIVADO e salvo!"
                      : "Aviso de Retiradas em Atraso DESATIVADO e salvo!"
                  );
                }}
                className="sr-only peer"
              />
              <div className="relative w-12 h-6 bg-slate-900 border border-slate-700 rounded-full peer peer-checked:bg-gradient-to-r peer-checked:from-rose-500 peer-checked:to-pink-500 peer-checked:border-rose-400 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-[18px] after:w-[18px] after:transition-all peer-checked:after:translate-x-[24px] peer-disabled:opacity-60" />
            </label>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <MessageSquareText className="h-3.5 w-3.5 text-rose-400" />
                <span>Mensagem Padrão de Retirada em Atraso</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewOpen((prev) => ({ ...prev, overdue_pickup: !prev.overdue_pickup }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Eye className="h-3 w-3 text-cyan-400" />
                  <span>{previewOpen.overdue_pickup ? "Ocultar Prévia" : "Prévia"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeOverduePickupMessage(DEFAULT_OVERDUE_PICKUP_MESSAGE);
                    void onPersistPartial(
                      { overduePickupAlertMessage: DEFAULT_OVERDUE_PICKUP_MESSAGE },
                      "Mensagem padrão de Retirada em Atraso restaurada!"
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar</span>
                </button>
                <button
                  type="button"
                  disabled={savingKey !== null}
                  onClick={() =>
                    void onPersistPartial(
                      { overduePickupAlertMessage },
                      "Mensagem de Retirada em Atraso salva com sucesso!"
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-200 text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Save className="h-3 w-3" />
                  <span>Salvar Mensagem</span>
                </button>
              </div>
            </div>

            <textarea
              ref={overduePickupRef}
              rows={3}
              value={overduePickupAlertMessage}
              onChange={(e) => onChangeOverduePickupMessage(e.target.value)}
              onBlur={() => {
                void onPersistPartial(
                  { overduePickupAlertMessage },
                  "Mensagem de Retirada em Atraso salva!"
                );
              }}
              placeholder={DEFAULT_OVERDUE_PICKUP_MESSAGE}
              className="w-full bg-slate-950 border border-slate-700/90 focus:border-rose-400 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors resize-y leading-relaxed"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 mr-1">
                Tags disponíveis (clique para inserir):
              </span>
              {["{cliente}", "{dias_atraso}", "{itens}", "{valor_restante}"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    insertTagAtCursor(
                      overduePickupRef,
                      overduePickupAlertMessage,
                      tag,
                      onChangeOverduePickupMessage
                    )
                  }
                  className="px-2 py-0.5 rounded-md bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/30 text-rose-200 font-mono text-[10px] font-bold cursor-pointer transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>

            {previewOpen.overdue_pickup && (
              <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    Exemplo de como chega no WhatsApp
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPreview("overdue_pickup", previewOverduePickup)}
                    className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedId === "overdue_pickup" ? "Copiado!" : "Copiar"}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-line">
                  {previewOverduePickup}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* B) AVISO DE ENTREGAS / MATERIAIS DE HOJE */}
        <div
          className={`rounded-2xl border p-4 md:p-5 transition-all space-y-4 ${
            todayDeliveryAlertEnabled
              ? "bg-gradient-to-br from-slate-950 via-slate-900/90 to-cyan-950/25 border-cyan-500/35 shadow-[0_0_20px_rgba(6,182,212,0.06)]"
              : "bg-slate-950/70 border-slate-800/80 opacity-85"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`p-2.5 rounded-xl border shrink-0 ${
                  todayDeliveryAlertEnabled
                    ? "bg-cyan-500/15 border-cyan-500/35 text-cyan-300"
                    : "bg-slate-900 border-slate-800 text-slate-500"
                }`}
              >
                <Package className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs md:text-sm font-black text-white uppercase tracking-wide">
                    b) Aviso de Entregas / Materiais de Hoje
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border ${
                      todayDeliveryAlertEnabled
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {todayDeliveryAlertEnabled ? "Ativado" : "Desativado"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Controla o alerta automático diário de entregas agendadas para hoje e personaliza a mensagem enviada ao cliente direto pelo modal "Materiais de Hoje".
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0 self-end sm:self-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {savingKey === "todayDelivery" ? "Salvando..." : todayDeliveryAlertEnabled ? "Ligado" : "Desligado"}
              </span>
              <input
                type="checkbox"
                checked={todayDeliveryAlertEnabled}
                disabled={savingKey !== null}
                onChange={(e) => {
                  const next = e.target.checked;
                  onChangeTodayDeliveryEnabled(next);
                  void onPersistPartial(
                    { todayDeliveryAlertEnabled: next },
                    next
                      ? "Aviso de Entregas de Hoje ATIVADO e salvo!"
                      : "Aviso de Entregas de Hoje DESATIVADO e salvo!"
                  );
                }}
                className="sr-only peer"
              />
              <div className="relative w-12 h-6 bg-slate-900 border border-slate-700 rounded-full peer peer-checked:bg-gradient-to-r peer-checked:from-cyan-500 peer-checked:to-sky-500 peer-checked:border-cyan-400 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-[18px] after:w-[18px] after:transition-all peer-checked:after:translate-x-[24px] peer-disabled:opacity-60" />
            </label>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <MessageSquareText className="h-3.5 w-3.5 text-cyan-400" />
                <span>Mensagem de Aviso de Entrega do Dia</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewOpen((prev) => ({ ...prev, today_delivery: !prev.today_delivery }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Eye className="h-3 w-3 text-cyan-400" />
                  <span>{previewOpen.today_delivery ? "Ocultar Prévia" : "Prévia"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeTodayDeliveryMessage(DEFAULT_TODAY_DELIVERY_MESSAGE);
                    void onPersistPartial(
                      { todayDeliveryAlertMessage: DEFAULT_TODAY_DELIVERY_MESSAGE },
                      "Mensagem padrão de Entrega do Dia restaurada!"
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar</span>
                </button>
                <button
                  type="button"
                  disabled={savingKey !== null}
                  onClick={() =>
                    void onPersistPartial(
                      { todayDeliveryAlertMessage },
                      "Mensagem de Entrega do Dia salva com sucesso!"
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Save className="h-3 w-3" />
                  <span>Salvar Mensagem</span>
                </button>
              </div>
            </div>

            <textarea
              ref={todayDeliveryRef}
              rows={3}
              value={todayDeliveryAlertMessage}
              onChange={(e) => onChangeTodayDeliveryMessage(e.target.value)}
              onBlur={() => {
                void onPersistPartial(
                  { todayDeliveryAlertMessage },
                  "Mensagem de Entrega do Dia salva!"
                );
              }}
              placeholder={DEFAULT_TODAY_DELIVERY_MESSAGE}
              className="w-full bg-slate-950 border border-slate-700/90 focus:border-cyan-400 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors resize-y leading-relaxed"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 mr-1">
                Tags disponíveis (clique para inserir):
              </span>
              {["{cliente}", "{itens}", "{valor_restante}"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    insertTagAtCursor(
                      todayDeliveryRef,
                      todayDeliveryAlertMessage,
                      tag,
                      onChangeTodayDeliveryMessage
                    )
                  }
                  className="px-2 py-0.5 rounded-md bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 text-cyan-200 font-mono text-[10px] font-bold cursor-pointer transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>

            {previewOpen.today_delivery && (
              <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    Exemplo de como chega no WhatsApp
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPreview("today_delivery", previewTodayDelivery)}
                    className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedId === "today_delivery" ? "Copiado!" : "Copiar"}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-line">
                  {previewTodayDelivery}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* C) AVISO DE CONTAS / CARNÊS VENCIDOS OU PENDENTES */}
        <div
          className={`rounded-2xl border p-4 md:p-5 transition-all space-y-4 ${
            overdueBillsAlertEnabled
              ? "bg-gradient-to-br from-slate-950 via-slate-900/90 to-fuchsia-950/20 border-fuchsia-500/35 shadow-[0_0_20px_rgba(217,70,239,0.06)]"
              : "bg-slate-950/70 border-slate-800/80 opacity-85"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`p-2.5 rounded-xl border shrink-0 ${
                  overdueBillsAlertEnabled
                    ? "bg-fuchsia-500/15 border-fuchsia-500/35 text-fuchsia-300"
                    : "bg-slate-900 border-slate-800 text-slate-500"
                }`}
              >
                <Receipt className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs md:text-sm font-black text-white uppercase tracking-wide">
                    c) Aviso de Contas / Carnês Vencidos ou Pendentes
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border ${
                      overdueBillsAlertEnabled
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {overdueBillsAlertEnabled ? "Ativado" : "Desativado"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Avisa sobre contas/carnês em atraso no primeiro acesso do dia e define o texto padrão de cobrança amigável para clientes.
                </p>
              </div>
            </div>

            <label className="relative inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0 self-end sm:self-center">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {savingKey === "overdueBills" ? "Salvando..." : overdueBillsAlertEnabled ? "Ligado" : "Desligado"}
              </span>
              <input
                type="checkbox"
                checked={overdueBillsAlertEnabled}
                disabled={savingKey !== null}
                onChange={(e) => {
                  const next = e.target.checked;
                  onChangeOverdueBillsEnabled(next);
                  void onPersistPartial(
                    { overdueBillsAlertEnabled: next },
                    next
                      ? "Aviso de Contas / Carnês Vencidos ATIVADO e salvo!"
                      : "Aviso de Contas / Carnês Vencidos DESATIVADO e salvo!"
                  );
                }}
                className="sr-only peer"
              />
              <div className="relative w-12 h-6 bg-slate-900 border border-slate-700 rounded-full peer peer-checked:bg-gradient-to-r peer-checked:from-fuchsia-500 peer-checked:to-purple-500 peer-checked:border-fuchsia-400 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-[18px] after:w-[18px] after:transition-all peer-checked:after:translate-x-[24px] peer-disabled:opacity-60" />
            </label>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <MessageSquareText className="h-3.5 w-3.5 text-fuchsia-400" />
                <span>Mensagem de Cobrança Amigável</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setPreviewOpen((prev) => ({ ...prev, overdue_bills: !prev.overdue_bills }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Eye className="h-3 w-3 text-cyan-400" />
                  <span>{previewOpen.overdue_bills ? "Ocultar Prévia" : "Prévia"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeOverdueBillsMessage(DEFAULT_OVERDUE_BILLS_MESSAGE);
                    void onPersistPartial(
                      { overdueBillsAlertMessage: DEFAULT_OVERDUE_BILLS_MESSAGE },
                      "Mensagem padrão de Cobrança Amigável restaurada!"
                    );
                  }}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restaurar</span>
                </button>
                <button
                  type="button"
                  disabled={savingKey !== null}
                  onClick={() =>
                    void onPersistPartial(
                      { overdueBillsAlertMessage },
                      "Mensagem de Cobrança Amigável salva com sucesso!"
                    )
                  }
                  className="px-3 py-1 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/40 text-fuchsia-200 text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                >
                  <Save className="h-3 w-3" />
                  <span>Salvar Mensagem</span>
                </button>
              </div>
            </div>

            <textarea
              ref={overdueBillsRef}
              rows={3}
              value={overdueBillsAlertMessage}
              onChange={(e) => onChangeOverdueBillsMessage(e.target.value)}
              onBlur={() => {
                void onPersistPartial(
                  { overdueBillsAlertMessage },
                  "Mensagem de Cobrança Amigável salva!"
                );
              }}
              placeholder={DEFAULT_OVERDUE_BILLS_MESSAGE}
              className="w-full bg-slate-950 border border-slate-700/90 focus:border-fuchsia-400 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors resize-y leading-relaxed"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold text-slate-400 mr-1">
                Tags disponíveis (clique para inserir):
              </span>
              {["{cliente}", "{dias_atraso}", "{valor_restante}"].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() =>
                    insertTagAtCursor(
                      overdueBillsRef,
                      overdueBillsAlertMessage,
                      tag,
                      onChangeOverdueBillsMessage
                    )
                  }
                  className="px-2 py-0.5 rounded-md bg-fuchsia-500/10 hover:bg-fuchsia-500/20 border border-fuchsia-400/30 text-fuchsia-200 font-mono text-[10px] font-bold cursor-pointer transition-colors"
                >
                  {tag}
                </button>
              ))}
            </div>

            {previewOpen.overdue_bills && (
              <div className="p-3 rounded-xl bg-emerald-950/25 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1">
                    <Sparkles className="h-3 w-3" />
                    Exemplo de como chega no WhatsApp
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyPreview("overdue_bills", previewOverdueBills)}
                    className="text-[10px] font-bold text-cyan-300 hover:text-cyan-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Copy className="h-3 w-3" />
                    <span>{copiedId === "overdue_bills" ? "Copiado!" : "Copiar"}</span>
                  </button>
                </div>
                <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-line">
                  {previewOverdueBills}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* D) LEMBRETE DE FECHAMENTO DE CAIXA (18:00) */}
        <div
          className={`rounded-2xl border p-4 md:p-5 transition-all space-y-4 ${
            cashClosingReminderEnabled
              ? "bg-gradient-to-br from-slate-950 via-slate-900/90 to-amber-950/25 border-amber-500/35 shadow-[0_0_20px_rgba(245,158,11,0.06)]"
              : "bg-slate-950/70 border-slate-800/80 opacity-85"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className={`p-2.5 rounded-xl border shrink-0 ${
                  cashClosingReminderEnabled
                    ? "bg-amber-500/15 border-amber-500/35 text-amber-300"
                    : "bg-slate-900 border-slate-800 text-slate-500"
                }`}
              >
                <Sunset className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs md:text-sm font-black text-white uppercase tracking-wide">
                    d) Lembrete de Fechamento de Caixa ({effectiveClosingTime})
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border ${
                      cashClosingReminderEnabled
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                        : "bg-slate-900 border-slate-700 text-slate-400"
                    }`}
                  >
                    {cashClosingReminderEnabled ? `Ativo • ${effectiveClosingTime}` : "Desativado"}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-1">
                  Sincronizado com a Seção 2 (Horários). Regra obrigatória:{" "}
                  <strong className="text-amber-300">só dispara se o caixa estiver ABERTO</strong> ao atingir o horário configurado.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
              <button
                type="button"
                onClick={onTestCashClosingReminder}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Bell className="h-3 w-3" />
                <span>Testar</span>
              </button>

              <label className="relative inline-flex items-center gap-2.5 cursor-pointer select-none shrink-0">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {savingKey === "cashClosing" ? "Salvando..." : cashClosingReminderEnabled ? "Ligado" : "Desligado"}
                </span>
                <input
                  type="checkbox"
                  checked={cashClosingReminderEnabled}
                  disabled={savingKey !== null}
                  onChange={(e) => {
                    const next = e.target.checked;
                    onChangeCashClosingEnabled(next);
                    const nextTime = cashClosingReminderTime || defaultClosingTime || "18:00";
                    if (next && !cashClosingReminderTime) {
                      onChangeCashClosingTime(nextTime);
                    }
                    void onPersistPartial(
                      {
                        cashClosingReminderEnabled: next,
                        cashClosingReminderTime: next ? nextTime : cashClosingReminderTime,
                      },
                      next
                        ? `Lembrete de Fechamento de Caixa ATIVADO (${nextTime}) e salvo!`
                        : "Lembrete de Fechamento de Caixa DESATIVADO e salvo!"
                    );
                  }}
                  className="sr-only peer"
                />
                <div className="relative w-12 h-6 bg-slate-900 border border-slate-700 rounded-full peer peer-checked:bg-gradient-to-r peer-checked:from-amber-500 peer-checked:to-orange-500 peer-checked:border-amber-400 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-[18px] after:w-[18px] after:transition-all peer-checked:after:translate-x-[24px] peer-disabled:opacity-60" />
              </label>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-slate-800/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 bg-slate-950 rounded-xl border border-slate-800/80">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                <span>Horário de aviso de fim de expediente:</span>
              </div>
              <input
                type="time"
                value={effectiveClosingTime}
                disabled={savingKey !== null}
                onChange={(e) => {
                  const nextTime = e.target.value;
                  onChangeCashClosingTime(nextTime);
                  void onPersistPartial(
                    { cashClosingReminderTime: nextTime },
                    `Horário do fechamento atualizado para ${nextTime} e salvo!`
                  );
                }}
                className="bg-slate-900 border border-amber-500/40 rounded-xl px-3 py-1.5 text-sm font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400 cursor-pointer shrink-0"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                  <MessageSquareText className="h-3.5 w-3.5 text-amber-400" />
                  <span>Mensagem do Aviso de Fechamento</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeCashClosingMessage(DEFAULT_CASH_CLOSING_MESSAGE);
                      void onPersistPartial(
                        { cashClosingReminderMessage: DEFAULT_CASH_CLOSING_MESSAGE },
                        "Mensagem padrão de fechamento restaurada!"
                      );
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Restaurar</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingKey !== null}
                    onClick={() =>
                      void onPersistPartial(
                        { cashClosingReminderMessage },
                        "Mensagem de Fechamento de Caixa salva com sucesso!"
                      )
                    }
                    className="px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 text-[10px] font-extrabold uppercase flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <Save className="h-3 w-3" />
                    <span>Salvar Mensagem</span>
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                value={cashClosingReminderMessage}
                onChange={(e) => onChangeCashClosingMessage(e.target.value)}
                onBlur={() => {
                  void onPersistPartial(
                    { cashClosingReminderMessage },
                    "Mensagem de Fechamento de Caixa salva!"
                  );
                }}
                placeholder={DEFAULT_CASH_CLOSING_MESSAGE}
                className="w-full bg-slate-950 border border-slate-700/90 focus:border-amber-400 rounded-xl p-3 text-xs text-slate-100 placeholder-slate-500 focus:outline-none transition-colors resize-y leading-relaxed"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
