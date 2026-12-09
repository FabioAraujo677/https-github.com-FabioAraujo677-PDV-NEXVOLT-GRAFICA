import React, { useState, useEffect, useCallback } from "react";
import {
  Bell,
  BellRing,
  BellOff,
  CheckCircle2,
  Clock,
  Calendar,
  Plus,
  Trash2,
  Repeat,
  Play,
  Pause,
  RefreshCw,
  Volume2,
  VolumeX,
  Smartphone,
  Trophy,
  Sunset,
  AlertTriangle,
  Sparkles,
  Loader2,
} from "lucide-react";
import { CompanyProfile, DbLembrete, LembreteRepeticao, User } from "../types";
import {
  dbGetLembretes,
  dbSaveLembrete,
  dbToggleLembreteAtivo,
  dbDeleteLembrete,
} from "../superdb";
import {
  DeviceNotificationStatus,
  getDeviceNotificationStatus,
  requestDeviceNotificationPermission,
  sendPwaNotification,
  playReminderNotificationSound,
  isIosDevice,
  isStandalonePwa,
} from "../utils/pwaNotifications";
import { dedupeById } from "../utils/dedupe";

interface NotificationCenterSectionProps {
  currentUser: User | null;
  company: CompanyProfile;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
  goalsReminderEnabled: boolean;
  onToggleGoalsReminder: () => void;
  goalsReminderTime: string;
  onChangeGoalsReminderTime: (val: string) => void;
  cashClosingReminderEnabled: boolean;
  cashClosingReminderTime: string;
  onTestCashClosingReminder: () => void;
  addToast?: (
    message: string,
    type?: "success" | "info" | "warning" | "error" | "goal" | "reminder"
  ) => void;
}

function getLocalTodayStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getDefaultNextTimeStr(): string {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  const h = String(d.getHours()).padStart(2, "0");
  const m = String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, "0");
  return `${h}:${m}`;
}

function formatDateBr(isoDate: string): string {
  if (!isoDate || !isoDate.includes("-")) return isoDate || "—";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

export function NotificationCenterSection({
  currentUser,
  company,
  soundEnabled = true,
  onToggleSound,
  goalsReminderEnabled,
  onToggleGoalsReminder,
  goalsReminderTime,
  onChangeGoalsReminderTime,
  cashClosingReminderEnabled,
  cashClosingReminderTime,
  onTestCashClosingReminder,
  addToast,
}: NotificationCenterSectionProps) {
  const [permStatus, setPermStatus] = useState<DeviceNotificationStatus>(() =>
    getDeviceNotificationStatus()
  );
  const [requestingPerm, setRequestingPerm] = useState(false);
  const [testingNotif, setTestingNotif] = useState(false);

  const [lembretes, setLembretes] = useState<DbLembrete[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [dbError, setDbError] = useState<string | null>(null);
  const [tableMissing, setTableMissing] = useState(false);

  const [titulo, setTitulo] = useState("");
  const [data, setData] = useState<string>(() => getLocalTodayStr());
  const [horario, setHorario] = useState<string>(() => getDefaultNextTimeStr());
  const [repeticao, setRepeticao] = useState<LembreteRepeticao>("unico");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  const showIosInstallHint = isIosDevice() && !isStandalonePwa();
  const todayStr = getLocalTodayStr();

  const flashFeedback = useCallback(
    (type: "success" | "error" | "info", text: string) => {
      setFeedback({ type, text });
    },
    []
  );

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 5000);
    return () => clearTimeout(t);
  }, [feedback]);

  // Atualiza status de permissão ao voltar para a aba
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

  const loadLembretes = useCallback(
    async (silent = false) => {
      if (!currentUser) return;
      if (!silent) setLoadingList(true);
      const res = await dbGetLembretes(currentUser);
      if (res.error) {
        setDbError(res.error);
        setTableMissing(Boolean(res.tableMissing));
      } else {
        setDbError(null);
        setTableMissing(false);
        setLembretes(dedupeById(res.data));
      }
      if (!silent) setLoadingList(false);
    },
    [currentUser]
  );

  useEffect(() => {
    void loadLembretes(false);
  }, [loadLembretes]);

  useEffect(() => {
    const handleRemoteUpdate = () => {
      void loadLembretes(true);
    };
    window.addEventListener("lembretes_cloud_updated", handleRemoteUpdate);
    return () => {
      window.removeEventListener("lembretes_cloud_updated", handleRemoteUpdate);
    };
  }, [loadLembretes]);

  const handleRequestPermission = async () => {
    setRequestingPerm(true);
    try {
      const res = await requestDeviceNotificationPermission();
      setPermStatus(res.status);
      if (res.status === "granted") {
        flashFeedback("success", res.message);
        addToast?.("🔔 Notificações ativadas neste aparelho!", "success");
        await sendPwaNotification({
          title: company.tradingName || "Central de Notificações",
          body: "Notificações ativadas com sucesso neste aparelho!",
          tag: "nucleo-perm-granted",
        });
      } else if (res.status === "denied") {
        flashFeedback("error", res.message);
        addToast?.(res.message, "warning");
      } else {
        flashFeedback("info", res.message);
      }
    } finally {
      setRequestingPerm(false);
    }
  };

  const handleTestNotificationNow = async () => {
    setTestingNotif(true);
    try {
      // 1. Som agradável
      playReminderNotificationSound();

      // 2. Banner animado global na tela
      window.dispatchEvent(
        new CustomEvent("SHOW_ANIMATED_REMINDER_BANNER", {
          detail: {
            id: `test-${Date.now()}`,
            kind: "test",
            title: "Notificação de Teste Funcionando!",
            message:
              "Som, vibração e aviso visual estão ativos neste aparelho. Todos os lembretes e metas serão entregues assim.",
            time: new Date().toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          },
        })
      );

      // 3. Notificação nativa via Service Worker (PWA)
      let currentPerm = getDeviceNotificationStatus();
      if (currentPerm === "default") {
        const req = await requestDeviceNotificationPermission();
        currentPerm = req.status;
        setPermStatus(currentPerm);
      }

      if (currentPerm === "granted") {
        const result = await sendPwaNotification({
          title: `🔔 ${company.tradingName || "Gráfica"} — Teste de Aviso`,
          body: "Notificação nativa via PWA funcionando perfeitamente neste aparelho!",
          tag: `nucleo-test-${Date.now()}`,
          vibrate: [200, 100, 200, 100, 250],
        });
        flashFeedback(
          "success",
          result.via === "sw"
            ? "Teste enviado com som, banner animado e notificação nativa (Service Worker)!"
            : "Teste enviado com som, banner animado e notificação do navegador!"
        );
      } else {
        flashFeedback(
          "info",
          "Som e banner animado testados! Clique em 'Ativar Notificações Neste Aparelho' para receber também fora do app."
        );
      }
    } finally {
      setTestingNotif(false);
    }
  };

  const handleAddLembrete = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = titulo.trim();
    if (!cleanTitle) {
      flashFeedback("error", "Digite o título ou mensagem do lembrete.");
      return;
    }
    if (!horario) {
      flashFeedback("error", "Selecione o horário do lembrete.");
      return;
    }

    setSavingNew(true);
    try {
      const res = await dbSaveLembrete(
        {
          titulo: cleanTitle,
          data: data || getLocalTodayStr(),
          horario,
          repeticao,
          ativo: true,
        },
        currentUser
      );

      if (!res.success || !res.data) {
        flashFeedback("error", res.error || "Erro ao salvar lembrete no SuperDB.");
        addToast?.(res.error || "Erro ao salvar lembrete no SuperDB.", "error");
        return;
      }

      setLembretes((prev) => {
        const next = [...prev.filter((r) => r.id !== res.data!.id), res.data!];
        return next.sort((a, b) =>
          `${a.data} ${a.horario}`.localeCompare(`${b.data} ${b.horario}`)
        );
      });
      setTitulo("");
      setDbError(null);
      setTableMissing(false);
      flashFeedback(
        "success",
        "Lembrete salvo e sincronizado em todos os aparelhos!"
      );
      addToast?.("🔔 Lembrete salvo na nuvem com sucesso!", "success");
      window.dispatchEvent(new CustomEvent("lembretes_cloud_updated"));
    } finally {
      setSavingNew(false);
    }
  };

  const handleToggleAtivo = async (item: DbLembrete) => {
    const nextAtivo = !item.ativo;
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const res = await dbToggleLembreteAtivo(item.id, nextAtivo, currentUser);
      if (!res.success) {
        flashFeedback("error", res.error || "Erro ao atualizar status do lembrete.");
        return;
      }
      setLembretes((prev) =>
        prev.map((r) => (r.id === item.id ? { ...r, ativo: nextAtivo } : r))
      );
      window.dispatchEvent(new CustomEvent("lembretes_cloud_updated"));
      addToast?.(
        nextAtivo ? "Lembrete ativado em todos os aparelhos." : "Lembrete pausado.",
        "info"
      );
    } finally {
      setBusyIds((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    }
  };

  const handleDelete = async (item: DbLembrete) => {
    setBusyIds((prev) => ({ ...prev, [item.id]: true }));
    try {
      const res = await dbDeleteLembrete(item.id, currentUser);
      if (!res.success) {
        flashFeedback("error", res.error || "Erro ao excluir lembrete no SuperDB.");
        addToast?.(res.error || "Erro ao excluir lembrete.", "error");
        return;
      }
      setLembretes((prev) => prev.filter((r) => r.id !== item.id));
      window.dispatchEvent(new CustomEvent("lembretes_cloud_updated"));
      addToast?.("Lembrete excluído em todos os aparelhos.", "success");
    } finally {
      setBusyIds((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    }
  };

  const activeCount = lembretes.filter((l) => l.ativo).length;
  const effectiveClosingTime =
    cashClosingReminderTime || company.closingTime || "18:00";

  return (
    <div className="space-y-4 md:space-y-6 bg-slate-950/60 border border-slate-800 rounded-2xl p-3.5 md:p-8 shadow-xl">
      {/* Cabeçalho da Central */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-slate-850 pb-4">
        <div className="flex items-start md:items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan shrink-0">
            <BellRing className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
              5. Central de Notificações e Lembretes
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Notificações nativas via PWA e lembretes sincronizados no SuperDB para PC, Tablet, Android e iPhone.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleTestNotificationNow}
          disabled={testingNotif}
          className="self-start md:self-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-500 hover:from-cyan-400 hover:to-sky-400 text-slate-950 text-xs font-extrabold uppercase tracking-wide shadow-lg shadow-cyan-500/20 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-60 shrink-0"
        >
          {testingNotif ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>Testar Notificação Agora</span>
        </button>
      </div>

      {/* Feedback rápido */}
      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
            feedback.type === "success"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
              : feedback.type === "error"
              ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
              : "bg-cyan-500/10 border-cyan-500/30 text-cyan-200"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : feedback.type === "error" ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <Bell className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 1. Permissão Individual por Aparelho + Sons */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 md:gap-4">
        <div
          className={`lg:col-span-2 rounded-xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors ${
            permStatus === "granted"
              ? "bg-emerald-950/20 border-emerald-500/35"
              : permStatus === "denied"
              ? "bg-rose-950/20 border-rose-500/35"
              : "bg-slate-950 border-slate-800"
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`p-2.5 rounded-xl border shrink-0 ${
                permStatus === "granted"
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400"
                  : permStatus === "denied"
                  ? "bg-rose-500/15 border-rose-500/40 text-rose-400"
                  : "bg-amber-500/15 border-amber-500/40 text-amber-300"
              }`}
            >
              <Smartphone className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-white uppercase tracking-wide">
                  Permissão Neste Aparelho
                </span>
                {permStatus === "granted" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-extrabold uppercase">
                    <CheckCircle2 className="h-3 w-3" />
                    Ativado
                  </span>
                ) : permStatus === "denied" ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-extrabold uppercase">
                    <BellOff className="h-3 w-3" />
                    Bloqueado no Navegador
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-extrabold uppercase">
                    <BellOff className="h-3 w-3" />
                    Desativado - Clique para ativar
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {permStatus === "granted"
                  ? "Este aparelho receberá notificações nativas (via Service Worker) para lembretes, meta diária batida e fechamento de caixa."
                  : permStatus === "denied"
                  ? "Libere as notificações clicando no cadeado ao lado da URL do navegador e recarregue a página."
                  : "Cada PC, tablet ou celular precisa autorizar uma única vez para exibir alertas nativos com som e vibração."}
              </p>
              {showIosInstallHint && (
                <p className="text-[10px] text-amber-300/90 font-medium pt-0.5">
                  Dica iPhone/iPad: instale na Tela de Início (Compartilhar → Adicionar à Tela de Início) para habilitar notificações nativas no iOS.
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleRequestPermission}
            disabled={requestingPerm}
            className={`px-4 py-2.5 rounded-xl border text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-all shrink-0 disabled:opacity-60 ${
              permStatus === "granted"
                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/25"
                : "bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950 shadow-lg shadow-amber-500/15"
            }`}
          >
            {requestingPerm ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : permStatus === "granted" ? (
              <CheckCircle2 className="h-4 w-4" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
            <span>
              {permStatus === "granted"
                ? "Ativado"
                : "Ativar Notificações Neste Aparelho"}
            </span>
          </button>
        </div>

        {/* Controle de Sons */}
        <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs font-bold text-white uppercase tracking-wide block">
              Sons de Alerta e Caixa
            </span>
            <span className="text-[11px] text-slate-400 block">
              Melodias para lembretes, vendas e meta diária batida.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onToggleSound?.(!soundEnabled)}
            className={`w-full py-2 px-4 rounded-xl border font-bold text-xs uppercase transition-all flex items-center justify-center gap-2 cursor-pointer ${
              soundEnabled
                ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/20"
                : "bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200"
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
            <span>{soundEnabled ? "Som Ativado" : "Som Desativado"}</span>
          </button>
        </div>
      </div>

      {/* Status dos Disparos Automáticos Integrados */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="bg-slate-950 border border-slate-850 rounded-xl p-3.5 flex items-start gap-3">
          <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-cyan-400 shrink-0">
            <Bell className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white">Lembretes Cadastrados</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {activeCount} {activeCount === 1 ? "ativo" : "ativos"} na nuvem. Dispara som, vibração e banner em todos os aparelhos.
            </p>
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-850 rounded-xl p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 shrink-0">
              <Trophy className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white">Meta Diária Batida</p>
                <span className="text-[10px] font-bold text-emerald-400 uppercase">
                  Automático
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Música festiva + notificação nativa na 1ª vez do dia que o lucro bater a meta.
              </p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-900">
            <button
              type="button"
              onClick={onToggleGoalsReminder}
              className={`text-[10px] font-bold uppercase px-2 py-1 rounded-lg border cursor-pointer transition-colors ${
                goalsReminderEnabled
                  ? "bg-brand-cyan/15 border-brand-cyan/35 text-brand-cyan"
                  : "bg-slate-900 border-slate-800 text-slate-400"
              }`}
            >
              Resumo diário: {goalsReminderEnabled ? "Ativo" : "Off"}
            </button>
            {goalsReminderEnabled && (
              <input
                type="time"
                value={goalsReminderTime}
                onChange={(e) => onChangeGoalsReminderTime(e.target.value)}
                className="bg-slate-900 border border-slate-800 rounded-lg py-0.5 px-2 text-[11px] text-brand-cyan font-mono font-bold focus:outline-none"
              />
            )}
          </div>
        </div>

        <div className="bg-slate-950 border border-slate-850 rounded-xl p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/25 text-amber-400 shrink-0">
              <Sunset className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white">Fechamento de Caixa</p>
                <span
                  className={`text-[10px] font-bold uppercase ${
                    cashClosingReminderEnabled
                      ? "text-amber-400"
                      : "text-slate-500"
                  }`}
                >
                  {cashClosingReminderEnabled
                    ? `Ativo • ${effectiveClosingTime}`
                    : "Desativado"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Integrado à Seção 2 (Horários). Dispara aviso festivo + notificação nativa no fim do expediente.
              </p>
            </div>
          </div>
          <div className="flex justify-end pt-2 border-t border-slate-900">
            <button
              type="button"
              onClick={onTestCashClosingReminder}
              className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 cursor-pointer transition-colors"
            >
              Testar Fechamento
            </button>
          </div>
        </div>
      </div>

      {/* 2. Formulário de Cadastro + Lista de Lembretes Sincronizados no SuperDB */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 md:gap-5">
        {/* Formulário */}
        <form
          onSubmit={handleAddLembrete}
          className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3.5 flex flex-col justify-between"
        >
          <div className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-slate-900 pb-2.5">
              <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Plus className="h-4 w-4 text-brand-magenta" />
                Novo Lembrete Personalizado
              </span>
              <span className="text-[10px] font-mono text-cyan-400">
                SuperDB Sync
              </span>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 block">
                Título / Mensagem do Lembrete
              </label>
              <input
                type="text"
                placeholder="Ex: Entregar banner cliente Marcos, Comprar tinta..."
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                maxLength={180}
                className="w-full bg-slate-900 border border-slate-700 focus:border-brand-cyan rounded-xl py-2.5 px-3 text-xs text-white placeholder-slate-500 focus:outline-none transition-colors"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {repeticao === "diario" ? "A partir de" : "Data"}
                </label>
                <input
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-brand-cyan rounded-xl py-2 px-2.5 text-xs text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  Horário
                </label>
                <input
                  type="time"
                  value={horario}
                  onChange={(e) => setHorario(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 focus:border-brand-cyan rounded-xl py-2 px-2.5 text-xs text-brand-cyan font-mono font-bold focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-300 flex items-center gap-1">
                <Repeat className="h-3.5 w-3.5 text-slate-400" />
                Repetição
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRepeticao("unico")}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-all ${
                    repeticao === "unico"
                      ? "bg-brand-magenta/20 border-brand-magenta text-white shadow-sm"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Uma única vez
                </button>
                <button
                  type="button"
                  onClick={() => setRepeticao("diario")}
                  className={`py-2 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-all flex items-center justify-center gap-1.5 ${
                    repeticao === "diario"
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200 shadow-sm"
                      : "bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Repeat className="h-3.5 w-3.5" />
                  Todos os dias
                </button>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingNew || !titulo.trim()}
            className="w-full py-2.5 px-4 rounded-xl bg-brand-magenta hover:bg-brand-magenta/90 text-white text-xs font-extrabold uppercase tracking-wide shadow-lg shadow-pink-500/15 cursor-pointer transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {savingNew ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            <span>{savingNew ? "Salvando no SuperDB..." : "Salvar Lembrete"}</span>
          </button>
        </form>

        {/* Lista de Lembretes Ativos */}
        <div className="lg:col-span-7 bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-slate-900 pb-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold text-white uppercase tracking-wider truncate">
                Lista de Lembretes Cadastrados
              </span>
              <span className="text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-300 px-2 py-0.5 rounded border border-emerald-500/30 shrink-0">
                {activeCount} {activeCount === 1 ? "ativo" : "ativos"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void loadLembretes(false)}
              disabled={loadingList}
              title="Atualizar lista do SuperDB"
              className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 cursor-pointer transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`}
              />
            </button>
          </div>

          {dbError && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">
                  {tableMissing
                    ? "Tabela 'lembretes' pendente no SuperDB"
                    : "Aviso de sincronização"}
                </p>
                <p className="text-[11px] text-amber-200/85">{dbError}</p>
              </div>
            </div>
          )}

          <div className="max-h-[280px] overflow-y-auto space-y-2 pr-1">
            {loadingList && lembretes.length === 0 ? (
              <div className="py-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <Loader2 className="h-5 w-5 animate-spin text-brand-cyan" />
                <span>Carregando lembretes do SuperDB...</span>
              </div>
            ) : lembretes.length === 0 ? (
              <div className="py-10 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl px-4">
                Nenhum lembrete cadastrado ainda. Adicione ao lado para avisar automaticamente todos os aparelhos conectados.
              </div>
            ) : (
              dedupeById(lembretes).map((rem) => {
                const isBusy = Boolean(busyIds[rem.id]);
                const firedToday = rem.ultimo_disparo === todayStr;
                return (
                  <div
                    key={rem.id}
                    className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-all ${
                      rem.ativo
                        ? "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                        : "bg-slate-950 border-slate-900 opacity-65"
                    }`}
                  >
                    <div className="min-w-0 space-y-1 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            rem.ativo ? "bg-emerald-400" : "bg-slate-600"
                          }`}
                        />
                        <span
                          className={`text-xs font-bold break-words ${
                            rem.ativo
                              ? "text-white"
                              : "text-slate-400 line-through"
                          }`}
                        >
                          {rem.titulo}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pl-4 text-[10px] font-mono">
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
                          <Calendar className="h-3 w-3 text-slate-400" />
                          {rem.repeticao === "diario"
                            ? `Desde ${formatDateBr(rem.data)}`
                            : formatDateBr(rem.data)}
                        </span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/25 text-cyan-300 font-bold">
                          <Clock className="h-3 w-3" />
                          {rem.horario}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-sans font-semibold ${
                            rem.repeticao === "diario"
                              ? "bg-indigo-500/15 border-indigo-500/30 text-indigo-300"
                              : "bg-slate-900 border-slate-700 text-slate-400"
                          }`}
                        >
                          {rem.repeticao === "diario" ? (
                            <>
                              <Repeat className="h-2.5 w-2.5" />
                              Todos os dias
                            </>
                          ) : (
                            "Única vez"
                          )}
                        </span>
                        {firedToday && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-sans font-semibold">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            Disparado hoje
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleAtivo(rem)}
                        disabled={isBusy}
                        title={rem.ativo ? "Pausar lembrete" : "Ativar lembrete"}
                        className={`px-2.5 py-1.5 rounded-lg border text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                          rem.ativo
                            ? "bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 text-amber-300"
                            : "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : rem.ativo ? (
                          <Pause className="h-3 w-3" />
                        ) : (
                          <Play className="h-3 w-3" />
                        )}
                        <span>{rem.ativo ? "Pausar" : "Ativar"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleDelete(rem)}
                        disabled={isBusy}
                        title="Excluir lembrete"
                        className="p-1.5 rounded-lg bg-slate-900 hover:bg-rose-500/20 border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
