import React, { useEffect, useRef, useState } from "react";
import {
  BellRing,
  Clock,
  Package,
  AlertTriangle,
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
  Smartphone,
  Volume2,
  VolumeX,
  Lock,
  Share,
} from "lucide-react";
import { CompanyProfile } from "../types";
import {
  DEFAULT_OVERDUE_PICKUP_MESSAGE,
  DEFAULT_TODAY_DELIVERY_MESSAGE,
  DEFAULT_CASH_CLOSING_MESSAGE,
  formatNotificationTemplate,
} from "../utils/notificationTemplates";
import {
  setSoundEffectsEnabled,
  unlockWebAudio,
} from "../utils/globalFeedback";
import {
  DeviceNotificationStatus,
  getDeviceNotificationStatus,
  isDeviceNotificationsMasterEnabled,
  isIosDevice,
  isStandalonePwa,
  playReminderNotificationSound,
  sendPwaNotification,
  setDeviceNotificationsMasterEnabled,
  subscribeDeviceNotificationsMaster,
  unlockDeviceAudioSync,
} from "../utils/pwaNotifications";

interface AutoNotificationsPanelProps {
  overduePickupAlertEnabled: boolean;
  onChangeOverduePickupEnabled: (next: boolean) => void;
  overduePickupAlertMessage: string;
  onChangeOverduePickupMessage: (next: string) => void;

  todayDeliveryAlertEnabled: boolean;
  onChangeTodayDeliveryEnabled: (next: boolean) => void;
  todayDeliveryAlertMessage: string;
  onChangeTodayDeliveryMessage: (next: string) => void;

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
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
  companyName?: string;
}

type NotificationCardId = "overdue_pickup" | "today_delivery" | "cash_closing";

export function AutoNotificationsPanel({
  overduePickupAlertEnabled,
  onChangeOverduePickupEnabled,
  overduePickupAlertMessage,
  onChangeOverduePickupMessage,
  todayDeliveryAlertEnabled,
  onChangeTodayDeliveryEnabled,
  todayDeliveryAlertMessage,
  onChangeTodayDeliveryMessage,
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
  soundEnabled = true,
  onToggleSound,
  companyName,
}: AutoNotificationsPanelProps) {
  const [previewOpen, setPreviewOpen] = useState<Record<NotificationCardId, boolean>>({
    overdue_pickup: false,
    today_delivery: false,
    cash_closing: false,
  });
  const [copiedId, setCopiedId] = useState<NotificationCardId | null>(null);
  const [permStatus, setPermStatus] = useState<DeviceNotificationStatus>(() =>
    getDeviceNotificationStatus()
  );
  const [masterPrefEnabled, setMasterPrefEnabled] = useState<boolean>(() =>
    isDeviceNotificationsMasterEnabled()
  );
  const [requestingPerm, setRequestingPerm] = useState(false);
  const [masterFeedback, setMasterFeedback] = useState<{
    type: "success" | "info" | "denied";
    text: string;
  } | null>(null);

  useEffect(() => {
    const syncPerm = () => setPermStatus(getDeviceNotificationStatus());
    syncPerm();
    window.addEventListener("focus", syncPerm);
    document.addEventListener("visibilitychange", syncPerm);
    return () => {
      window.removeEventListener("focus", syncPerm);
      document.removeEventListener("visibilitychange", syncPerm);
    };
  }, []);

  useEffect(() => {
    return subscribeDeviceNotificationsMaster((enabled) => {
      setMasterPrefEnabled(enabled);
    });
  }, []);

  const showIosStandaloneHint = isIosDevice() && !isStandalonePwa();
  const isDeviceActive =
    masterPrefEnabled &&
    soundEnabled !== false &&
    (permStatus === "granted" || (showIosStandaloneHint && permStatus === "unsupported"));

  const handleToggleMasterNotifications = () => {
    if (isDeviceActive) {
      setDeviceNotificationsMasterEnabled(false);
      setMasterPrefEnabled(false);
      setSoundEffectsEnabled(false);
      onToggleSound?.(false);
      setMasterFeedback({
        type: "info",
        text: "Notificações nativas e alertas sonoros silenciados neste aparelho.",
      });
      return;
    }

    // Desbloqueia Web Audio e ativa preferências imediatamente no toque do usuário
    unlockWebAudio();
    unlockDeviceAudioSync();
    setDeviceNotificationsMasterEnabled(true);
    setMasterPrefEnabled(true);
    setSoundEffectsEnabled(true);
    onToggleSound?.(true);

    if (typeof window !== "undefined" && "Notification" in window) {
      const currentPerm = getDeviceNotificationStatus();
      if (currentPerm === "granted") {
        setPermStatus("granted");
        playReminderNotificationSound();
        void sendPwaNotification({
          title: companyName || "Central de Notificações",
          body: "Notificações ativadas com sucesso neste aparelho!",
          tag: "nucleo-device-master-on",
          vibrate: [200, 100, 200],
        });
        setMasterFeedback({
          type: "success",
          text: "Notificações ativadas com sucesso neste aparelho!",
        });
        return;
      }

      if (currentPerm === "denied") {
        setPermStatus("denied");
        setMasterFeedback({
          type: "denied",
          text: "Permissão bloqueada no aparelho: toque no ícone de cadeado/ajustes ao lado do endereço do site -> Permissões -> Permitir Notificações.",
        });
        return;
      }

      // Chama Notification.requestPermission() diretamente dentro do evento de clique
      setRequestingPerm(true);
      Notification.requestPermission()
        .then((result) => {
          const normalized: DeviceNotificationStatus =
            result === "granted" || result === "denied" || result === "default"
              ? result
              : "default";
          setPermStatus(normalized);
          if (normalized === "granted") {
            playReminderNotificationSound();
            void sendPwaNotification({
              title: companyName || "Central de Notificações",
              body: "Notificações ativadas com sucesso neste aparelho!",
              tag: "nucleo-device-master-on",
              vibrate: [200, 100, 200],
            });
            setMasterFeedback({
              type: "success",
              text: "Notificações ativadas com sucesso neste aparelho!",
            });
          } else if (normalized === "denied") {
            setMasterFeedback({
              type: "denied",
              text: "Permissão bloqueada no aparelho: toque no ícone de cadeado/ajustes ao lado do endereço do site -> Permissões -> Permitir Notificações.",
            });
          } else {
            setMasterFeedback({
              type: "info",
              text: "Permissão não confirmada. Toque em LIGAR novamente e escolha 'Permitir'.",
            });
          }
        })
        .catch(() => {
          setPermStatus(getDeviceNotificationStatus());
        })
        .finally(() => {
          setRequestingPerm(false);
        });
      return;
    }

    playReminderNotificationSound();
    setPermStatus("unsupported");
    setMasterFeedback({
      type: "info",
      text: showIosStandaloneHint
        ? "No iPhone: toque em Compartilhar (↑) -> Adicionar à Tela de Início para ativar as notificações."
        : "Alertas sonoros ativados neste aparelho.",
    });
  };

  const overduePickupRef = useRef<HTMLTextAreaElement>(null);
  const todayDeliveryRef = useRef<HTMLTextAreaElement>(null);

  const activeTotal = [
    overduePickupAlertEnabled,
    todayDeliveryAlertEnabled,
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
                {activeTotal}/3 Ativas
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

      {/* Grid of Automatic Notifications */}
      <div className="grid grid-cols-1 gap-4">
        {/* CHAVE MESTRA GERAL: LIGA / DESLIGA NOTIFICAÇÕES NESTE APARELHO */}
        <div
          className={`relative rounded-2xl border p-4 md:p-5 transition-all space-y-3.5 overflow-hidden ${
            isDeviceActive
              ? "bg-gradient-to-br from-slate-950 via-[#0c152b] to-cyan-950/35 border-cyan-400/55 shadow-[0_0_28px_rgba(6,182,212,0.18)]"
              : permStatus === "denied"
                ? "bg-gradient-to-br from-slate-950 via-[#1a0f18] to-rose-950/25 border-rose-500/45 shadow-[0_0_22px_rgba(244,63,94,0.12)]"
                : "bg-gradient-to-br from-slate-950 via-slate-900/95 to-purple-950/25 border-purple-500/35 shadow-[0_0_22px_rgba(168,85,247,0.12)]"
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5 min-w-0">
              <div
                className={`p-3 rounded-xl border shrink-0 transition-all ${
                  isDeviceActive
                    ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-300 shadow-[0_0_16px_rgba(34,211,238,0.3)]"
                    : permStatus === "denied"
                      ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                      : "bg-purple-500/15 border-purple-400/40 text-purple-300"
                }`}
              >
                <Smartphone className="h-6 w-6" />
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xs md:text-sm font-black text-white uppercase tracking-wider">
                    LIGA / DESLIGA NOTIFICAÇÕES NESTE APARELHO (CELULAR / COMPUTADOR)
                  </h4>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-extrabold uppercase border inline-flex items-center gap-1 ${
                      isDeviceActive
                        ? "bg-emerald-500/15 border-emerald-400/45 text-emerald-300"
                        : permStatus === "denied"
                          ? "bg-rose-500/15 border-rose-400/45 text-rose-300"
                          : "bg-slate-900 border-slate-700 text-slate-300"
                    }`}
                  >
                    {isDeviceActive ? (
                      <>
                        <Volume2 className="h-3 w-3" />
                        <span>Ativado Neste Aparelho</span>
                      </>
                    ) : permStatus === "denied" ? (
                      <>
                        <Lock className="h-3 w-3" />
                        <span>Bloqueado no Navegador</span>
                      </>
                    ) : (
                      <>
                        <VolumeX className="h-3 w-3" />
                        <span>Desligado</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Ativa os alertas sonoros e notificações nativas na barra deste dispositivo
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled={requestingPerm}
              onClick={handleToggleMasterNotifications}
              aria-pressed={isDeviceActive}
              className={`shrink-0 inline-flex items-center justify-between gap-4 px-5 py-3 rounded-2xl border font-black text-xs uppercase tracking-wider transition-all cursor-pointer active:scale-95 disabled:opacity-60 min-w-[205px] ${
                isDeviceActive
                  ? "bg-gradient-to-r from-emerald-500/20 via-cyan-500/20 to-sky-500/20 border-cyan-400/60 text-white shadow-[0_0_22px_rgba(6,182,212,0.3)] hover:brightness-110"
                  : "bg-gradient-to-r from-purple-600/25 via-fuchsia-500/20 to-orange-500/25 border-purple-400/55 text-white shadow-[0_0_18px_rgba(168,85,247,0.25)] hover:brightness-115"
              }`}
            >
              <span className="flex items-center gap-2">
                {isDeviceActive ? (
                  <Volume2 className="h-4 w-4 text-emerald-300 shrink-0" />
                ) : (
                  <BellRing className="h-4 w-4 text-fuchsia-300 shrink-0" />
                )}
                <span>
                  {requestingPerm
                    ? "Solicitando..."
                    : isDeviceActive
                      ? "DESLIGAR"
                      : "LIGAR"}
                </span>
              </span>

              <span
                className={`relative w-14 h-7 rounded-full border transition-all flex items-center px-1 ${
                  isDeviceActive
                    ? "bg-gradient-to-r from-emerald-400 to-cyan-400 border-cyan-200/70"
                    : "bg-slate-900 border-slate-600"
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full bg-white shadow-md transition-transform ${
                    isDeviceActive ? "translate-x-7" : "translate-x-0"
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Orientação caso a permissão esteja bloqueada no aparelho */}
          {permStatus === "denied" && (
            <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/45 text-rose-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <Lock className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                Permissão bloqueada no aparelho: toque no ícone de cadeado/ajustes ao lado do endereço do site -&gt; Permissões -&gt; Permitir Notificações.
              </span>
            </div>
          )}

          {/* Dica automática para iPhone aberto fora da Tela de Início */}
          {showIosStandaloneHint && (
            <div className="p-3 rounded-xl bg-cyan-950/40 border border-cyan-400/40 text-cyan-200 text-xs flex items-start gap-2.5 leading-relaxed">
              <Share className="h-4 w-4 text-cyan-300 shrink-0 mt-0.5" />
              <span>
                No iPhone: toque em Compartilhar (↑) -&gt; Adicionar à Tela de Início para ativar as notificações.
              </span>
            </div>
          )}

          {/* Feedback imediato da última interação no botão mestre */}
          {masterFeedback && masterFeedback.type !== "denied" && (
            <div
              className={`p-2.5 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                masterFeedback.type === "success"
                  ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                  : "bg-slate-900/80 border-slate-700 text-slate-200"
              }`}
            >
              {masterFeedback.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
              ) : (
                <Bell className="h-4 w-4 text-cyan-300 shrink-0" />
              )}
              <span>{masterFeedback.text}</span>
            </div>
          )}
        </div>

        {/* A) AVISO DE ENTREGAS E RETIRADAS EM ATRASO (1º ACESSO DO DIA) */}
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
                    a) Aviso de Entregas e Retiradas em Atraso (1º acesso do dia)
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
                  Exibe um alerta no primeiro acesso do dia listando pedidos e orçamentos aprovados cuja data de entrega já passou e que ainda aguardam retirada ou pagamento, com atalho de envio no WhatsApp.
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

        {/* C) LEMBRETE DE FECHAMENTO DE CAIXA (18:00) */}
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
                    c) Lembrete de Fechamento de Caixa ({effectiveClosingTime})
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
