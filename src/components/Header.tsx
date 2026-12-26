import { AlertTriangle, Calculator, Clock, Cloud, CloudOff, Bell, Fingerprint, FileText, Lock, LogOut, Maximize, Minimize, Moon, Package, Palette, RefreshCw, Search, ShieldAlert, Sun, Trophy, User as UserIcon, Volume2, VolumeX, Wallet } from "lucide-react";
import React from "react";
import { User } from "../types";
import { isSuperDbConfigured } from "../superdb";
import { NexvoltLogo } from "./NexvoltLogo";
import { RemindersCalendarModal } from "./RemindersCalendarModal";
import { CalculatorModal } from "./CalculatorModal";
import { emitGlobalToast } from "../utils/globalFeedback";
import { ActiveSessionsPill } from "./ActiveSessionsPill";
import { LiveClock } from "./LiveClock";
import { HeaderStats } from "./HeaderStats";

interface HeaderProps {
  activeTab: "sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "orcamento";
  setActiveTab: (tab: "sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "orcamento") => void;
  companyName: string;
  companyLogo?: string | null;
  currentUser?: User | null;
  onLogout?: () => void;
  onForceLogout?: (options?: { remoteForceLogout?: boolean }) => void;
  dailyMetaGoal: number;
  todayNetProfitLive: number;
  todayRevenue?: number;
  todayExpense?: number;
  revenueLabel?: string;
  expenseLabel?: string;
  profitLabel?: string;
  goalLabel?: string;
  hideMetaValues: boolean;
  todaysDeliveriesCount: number;
  todaysMaterialsCount: number;
  onDeliveriesClick: () => void;
  adminUnlocked?: boolean;
  onRequestAdminUnlock?: (callback: () => void, message?: string) => void;
  onLockAdmin?: () => void;
  onLocateClientClick?: () => void;
  pendingSalesCount?: number;
  onRetiradasClick?: () => void;
  onMetasSemanaClick?: () => void;
  isCashRegisterOpen?: boolean;
  onCashRegisterClick?: () => void;
  dbSyncing?: boolean;
  onOpenStandby?: () => void;
  onOpenCheckout?: () => void;
  artQueueCount?: number;
  onArtQueueClick?: () => void;
  subscriptionAccess?: {
    state: string;
    showTrialBadge: boolean;
    daysRemaining: number | null;
  };
  pendingSupportCount?: number;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
  isOnline?: boolean;
  offlinePendingCount?: number;
  savedOrcamentosCount?: number;
  onOrcamentosClick?: () => void;
  onRevenueCardClick?: () => void;
  onExpenseCardClick?: () => void;
  onProfitCardClick?: () => void;
  onGoalCardClick?: () => void;
  minimizedBillAlertsCount?: number;
  onExpandBillAlerts?: () => void;
}

export const Header = React.memo(function Header({
  setActiveTab,
  companyName,
  companyLogo,
  currentUser,
  onLogout,
  onForceLogout,
  dailyMetaGoal,
  todayNetProfitLive,
  todayRevenue = 0,
  todayExpense = 0,
  revenueLabel,
  expenseLabel,
  profitLabel,
  goalLabel,
  hideMetaValues,
  todaysDeliveriesCount,
  onDeliveriesClick,
  adminUnlocked = false,
  onLockAdmin,
  onLocateClientClick,
  pendingSalesCount = 0,
  onRetiradasClick,
  onMetasSemanaClick,
  isCashRegisterOpen = false,
  onCashRegisterClick,
  onOpenCheckout,
  artQueueCount = 0,
  onArtQueueClick,
  subscriptionAccess,
  soundEnabled = true,
  onToggleSound,
  isOnline = true,
  offlinePendingCount = 0,
  savedOrcamentosCount = 0,
  onOrcamentosClick,
  onRevenueCardClick,
  onExpenseCardClick,
  onProfitCardClick,
  onGoalCardClick,
  minimizedBillAlertsCount = 0,
  onExpandBillAlerts,
}: HeaderProps) {
  const [isFullscreen, setIsFullscreen] = React.useState(!!document.fullscreenElement);

  React.useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.error("Error attempting to enable fullscreen:", err);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch((err) => {
          console.error("Error attempting to exit fullscreen:", err);
        });
      }
    }
  };

  // Contador de chamados pendentes vem centralizado do monitor em tempo real do App (exclusivo Master)

  const [isCalculatorOpen, setIsCalculatorOpen] = React.useState(false);
  const [theme, setTheme] = React.useState<"dark" | "light">(() => {
    const saved = localStorage.getItem("NUCLEO_THEME");
    return (saved === "light") ? "light" : "dark";
  });

  React.useEffect(() => {
    if (theme === "light") {
      document.body.classList.add("light");
      document.documentElement.classList.add("light");
    } else {
      document.body.classList.remove("light");
      document.documentElement.classList.remove("light");
    }
    localStorage.setItem("NUCLEO_THEME", theme);
  }, [theme]);

  const metaDiariaFixa = Number(Math.max(0, Number(dailyMetaGoal) || 0).toFixed(2));
  const saldoOperacionalHoje = Number((Number(todayNetProfitLive) || 0).toFixed(2));
  const faltaParaMeta = Number(Math.max(0, metaDiariaFixa - Math.max(0, saldoOperacionalHoje)).toFixed(2));
  const progressPercent = metaDiariaFixa > 0
    ? (Math.max(0, saldoOperacionalHoje) / metaDiariaFixa) * 100
    : (saldoOperacionalHoje > 0 ? 100 : 0);
  const isGoalReached = metaDiariaFixa > 0 && faltaParaMeta === 0;
  const hasExceededMeta = saldoOperacionalHoje > metaDiariaFixa;
  const isOperacionalNegative = saldoOperacionalHoje < 0;
  const isAbatendoMetaFixa = !isOperacionalNegative && !hasExceededMeta;
  const lucroLiquidoReal = hasExceededMeta
    ? Number((saldoOperacionalHoje - metaDiariaFixa).toFixed(2))
    : isOperacionalNegative
      ? saldoOperacionalHoje
      : 0;

  const resolvedRevenueLabel = revenueLabel || "Receitas Hoje";
  const resolvedExpenseLabel = expenseLabel || "Despesas Hoje";
  const resolvedProfitLabel = profitLabel || "Lucro Hoje";
  const resolvedGoalLabel = goalLabel || "Meta do Dia";

  const isMasterUser =
    currentUser?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";

  const isAttendant = !isMasterUser && currentUser && (
    currentUser.role === "atendente" ||
    currentUser.role === "seller" ||
    (currentUser.owner_id && currentUser.owner_id !== currentUser.id && currentUser.role !== "administrador" && !currentUser.is_admin)
  );

  // Reminders state & sync
  const [reminders, setReminders] = React.useState<any[]>(() => {
    const saved = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    if (!saved) return [];
    try {
      const parsed = JSON.parse(saved);
      const userReminders = (Array.isArray(parsed) ? parsed : []).filter(
        (item: any) => item.id !== "welcome-reminder" && !item.title?.includes("Boas-vindas à Gráfica") && !item.title?.includes("Bem-vindo ao nosso sistema")
      );
      if (userReminders.length !== parsed.length) {
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(userReminders));
      }
      return userReminders;
    } catch {
      return [];
    }
  });
  const [isPanelOpen, setIsPanelOpen] = React.useState(false);
  const [isCalendarOpen, setIsCalendarOpen] = React.useState(false);

  React.useEffect(() => {
    let lastSavedRaw = "";
    const syncReminders = () => {
      const saved = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS") || "";
      if (saved === lastSavedRaw) return;
      lastSavedRaw = saved;
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const safeParsed = Array.isArray(parsed) ? parsed : [];
          const userReminders = safeParsed.filter(
            (item: any) => item.id !== "welcome-reminder" && !item.title?.includes("Boas-vindas à Gráfica") && !item.title?.includes("Bem-vindo ao nosso sistema")
          );
          if (userReminders.length !== safeParsed.length) {
            const jsonStr = JSON.stringify(userReminders);
            lastSavedRaw = jsonStr;
            localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", jsonStr);
          }
          setReminders(userReminders);
        } catch (e) {
          console.error("Error reading reminders in Header:", e);
        }
      } else {
        setReminders([]);
      }
    };
    syncReminders();
    window.addEventListener("storage", syncReminders);
    window.addEventListener("reminders_updated", syncReminders);
    const interval = setInterval(syncReminders, 15000);
    return () => {
      window.removeEventListener("storage", syncReminders);
      window.removeEventListener("reminders_updated", syncReminders);
      clearInterval(interval);
    };
  }, []);

  const pendingReminders = (Array.isArray(reminders) ? reminders : []).filter((r) => !r.completed);

  const handleToggleCompleted = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const current = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    if (current) {
      try {
        const parsed = JSON.parse(current);
        const safeParsed = Array.isArray(parsed) ? parsed : [];
        const target = safeParsed.find((r: any) => r.id === id);
        const updated = safeParsed.map((r: any) => r.id === id ? { ...r, completed: !r.completed } : r);
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updated));
        setReminders(updated);
        window.dispatchEvent(new Event("storage"));
        emitGlobalToast(
          target && !target.completed
            ? `Lembrete "${target.title || "Item"}" marcado como concluído!`
            : `Lembrete "${target?.title || "Item"}" reaberto.`,
          "status"
        );
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleDeleteReminder = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const current = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    if (current) {
      try {
        const parsed = JSON.parse(current);
        const safeParsed = Array.isArray(parsed) ? parsed : [];
        const target = safeParsed.find((r: any) => r.id === id);
        const updated = safeParsed.filter((r: any) => r.id !== id);
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updated));
        setReminders(updated);
        window.dispatchEvent(new Event("storage"));
        emitGlobalToast(
          `Lembrete "${target?.title || "Item"}" excluído.`,
          "deleted"
        );
      } catch (err) {
        console.error(err);
      }
    }
  };

  const formatReminderSchedule = (rem: any) => {
    const weekdays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    if (rem.type === "date") {
      const dateParts = rem.date ? rem.date.split("-") : [];
      const formattedDateStr = dateParts.length === 3 ? `${dateParts[2]}/${dateParts[1]}` : rem.date || "";
      return rem.isAllDay ? `🌅 O Dia Todo • ${formattedDateStr}` : `⏰ ${rem.time} • ${formattedDateStr}`;
    } else {
      const dayName = rem.dayOfWeek !== undefined && rem.dayOfWeek >= 0 && rem.dayOfWeek <= 6 ? weekdays[rem.dayOfWeek] : "Semanal";
      return rem.isAllDay ? `🌅 O Dia Todo • Toda ${dayName}` : `⏰ ${rem.time} • Toda ${dayName}`;
    }
  };

  const effectiveTodayRevenue = todayRevenue ?? 0;
  const effectiveTodayExpense = todayExpense ?? 0;

  return (
    <header className="border-b border-cyan-500/20 bg-[#05080f]/95 pt-2 pb-2.5 px-2.5 sm:px-4 md:px-6 relative md:sticky top-0 z-50 shadow-[0_10px_30px_rgba(0,0,0,0.6)] font-sans select-none w-full max-w-full overflow-x-hidden">
      <div className="max-w-[1600px] mx-auto w-full min-w-0">

        {/* ========================================================================= */}
        {/* LINHA 1: LOGO GIGANTE + NOME CENTRAL PREENCHENDO + DIREITA LIMPA           */}
        {/* ========================================================================= */}
        <div className="rounded-2xl border border-cyan-500/30 bg-[#080d14] px-3.5 sm:px-5 py-2.5 mb-2.5 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4 shadow-[0_8px_28px_rgba(0,0,0,0.45)] w-full min-w-0">
          {/* Esquerda: Logo livre transparente maior + divisória + Nome Fantasia preenchendo o centro */}
          <div className="flex items-center gap-3.5 sm:gap-4 min-w-0 flex-1">
            <div className="border-r border-cyan-400/50 pr-3.5 sm:pr-4 shrink-0 flex items-center justify-center">
              {companyLogo ? (
                <img
                  src={companyLogo}
                  alt={companyName || "Logo"}
                  className="h-16 sm:h-20 lg:h-[88px] w-auto max-w-[200px] object-contain shrink-0 border-none bg-transparent rounded-none shadow-none"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="h-16 sm:h-20 lg:h-[88px] flex items-center justify-center border-none bg-transparent rounded-none shadow-none shrink-0">
                  <NexvoltLogo iconSize={56} />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0">
              <h1 className="text-2xl sm:text-3xl lg:text-[36px] font-black tracking-wide text-white uppercase leading-none truncate">
                {(companyName || "SISTEMA DE VENDAS").toUpperCase()}
              </h1>
              <p className="text-sm sm:text-base text-slate-300/80 mt-1.5 truncate">
                Emissão de recibos, controle de gastos e lucros
              </p>
            </div>
          </div>

          {/* Direita: Limpa (sem borda/caixa externa), alinhada à direita */}
          <div className="border-none bg-transparent p-0 flex flex-col justify-center divide-y divide-cyan-500/20 w-full lg:w-auto shrink-0 min-w-0">
            {/* Linha de cima: Relógio Digital Ciano Neon Grande + Data */}
            <div className="pb-1.5 min-w-0">
              <LiveClock />
            </div>

            {/* Linha de baixo: Usuário + Selo + • X Online + Contas Minimizadas + Nuvem + Controles */}
            {currentUser && (
              <div className="pt-1.5 flex flex-wrap items-center justify-between lg:justify-end gap-2 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <UserIcon className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span className="text-xs font-bold text-slate-100 truncate max-w-[140px] sm:max-w-[180px]">
                    {currentUser.name}
                  </span>
                  {isMasterUser ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-gradient-to-r from-amber-500/25 to-purple-500/25 text-amber-300 border border-amber-500/40 shrink-0">
                      MASTER ADMIN
                    </span>
                  ) : isAttendant ? (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                      ATENDENTE
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/45 shrink-0">
                      ADMINISTRADOR
                    </span>
                  )}

                  {!isMasterUser && subscriptionAccess?.showTrialBadge && subscriptionAccess.daysRemaining !== null && (
                    <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/35 shrink-0">
                      <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-amber-300 whitespace-nowrap">
                        <Clock className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                        Teste Grátis: {subscriptionAccess.daysRemaining}{" "}
                        {subscriptionAccess.daysRemaining === 1 ? "dia" : "dias"}
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenCheckout?.()}
                        className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer transition-colors whitespace-nowrap"
                        title="Assinar plano mensal de R$ 24,99"
                      >
                        Assinar
                      </button>
                    </div>
                  )}
                </div>

                <div className="h-3.5 w-px bg-white/15 hidden sm:block shrink-0" aria-hidden="true" />

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {/* Monitor discreto de aparelhos online neste login (isolado por user_id) */}
                  <ActiveSessionsPill
                    currentUser={currentUser}
                    onForceLogout={onForceLogout}
                  />

                  {/* Pílula discreta pulsante de contas minimizadas dentro da linha do usuário */}
                  {minimizedBillAlertsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onExpandBillAlerts?.()}
                      className="flex items-center gap-1 text-[9.5px] text-rose-100 bg-gradient-to-r from-rose-950/95 via-[#2a0a16] to-slate-950 border border-rose-400/75 hover:border-rose-300 px-2 py-0.5 rounded-full font-extrabold uppercase tracking-wide shadow-[0_0_12px_rgba(244,63,94,0.3)] animate-pulse cursor-pointer whitespace-nowrap shrink-0"
                      title="Clique para restaurar os alertas de contas minimizadas"
                    >
                      <AlertTriangle className="h-2.5 w-2.5 text-rose-300 shrink-0" />
                      <span>
                        {minimizedBillAlertsCount === 1
                          ? "1 Conta Minimizada"
                          : `${minimizedBillAlertsCount} Contas Minimizadas`}
                      </span>
                    </button>
                  )}

                  {/* Status Nuvem / Offline */}
                  <div className="shrink-0">
                    {!isOnline ? (
                      <div
                        className="flex items-center gap-1 text-[9px] text-amber-300 bg-amber-950/60 border border-amber-500/45 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help whitespace-nowrap"
                        title={
                          offlinePendingCount > 0
                            ? `Sem internet. ${offlinePendingCount} registro(s) na fila offline aguardando conexão.`
                            : "Sem internet. Novos registros serão salvos na fila offline."
                        }
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-pulse shrink-0" />
                        <span>
                          {offlinePendingCount > 0
                            ? `Offline (${offlinePendingCount})`
                            : "Offline"}
                        </span>
                      </div>
                    ) : offlinePendingCount > 0 ? (
                      <div
                        className="flex items-center gap-1 text-[9px] text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help whitespace-nowrap"
                        title={`Sincronizando ${offlinePendingCount} registro(s) salvo(s) offline com o SuperDB...`}
                      >
                        <RefreshCw className="h-2.5 w-2.5 text-cyan-400 animate-spin shrink-0" />
                        <span>Sincronizando ({offlinePendingCount})</span>
                      </div>
                    ) : isSuperDbConfigured() ? (
                      <div
                        className="flex items-center gap-1 text-[9.5px] text-emerald-300 bg-emerald-950/55 border border-emerald-500/45 px-2.5 py-0.5 rounded-full font-semibold select-none cursor-help"
                        title="Conectado à nuvem SuperDB em tempo real."
                      >
                        <Cloud className="h-2.5 w-2.5 text-emerald-400" />
                        <span>Nuvem</span>
                      </div>
                    ) : (
                      <div
                        className="flex items-center gap-1 text-[9px] text-slate-400 bg-slate-900/60 border border-slate-800 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                        title="Armazenamento local temporário."
                      >
                        <CloudOff className="h-2.5 w-2.5 text-slate-500" />
                        <span>Offline</span>
                      </div>
                    )}
                  </div>

                  {/* Admin Unlock toggle if attendant */}
                  {isAttendant && (
                    <div className="shrink-0">
                      {adminUnlocked ? (
                        <button
                          type="button"
                          onClick={onLockAdmin}
                          className="flex items-center gap-1 text-[8px] text-pink-400 bg-pink-950/45 border border-pink-900 px-2 py-0.5 rounded-full font-mono font-bold hover:bg-pink-900/40 cursor-pointer select-none"
                          title="Clique para re-bloquear modo admin."
                        >
                          <Fingerprint className="h-2 w-2 text-pink-400 animate-pulse" />
                          <span>ADMIN ON</span>
                        </button>
                      ) : (
                        <div
                          className="flex items-center gap-1 text-[8px] text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-full font-mono font-bold select-none"
                          title="Modo restrito para atendentes."
                        >
                          <Lock className="h-2 w-2 text-slate-500" />
                          <span>BLOQUEADO</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Meus Lembretes Agenda Button if pending */}
                  {pendingReminders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsCalendarOpen(true)}
                      className="relative p-1 rounded-lg bg-brand-magenta/15 hover:bg-brand-magenta/25 border border-brand-magenta/35 text-brand-magenta active:scale-95 transition-all cursor-pointer shrink-0"
                      title={`${pendingReminders.length} lembretes agendados`}
                    >
                      <Bell className="h-3.5 w-3.5 animate-pulse" />
                      <span className="absolute -top-1 -right-1 bg-brand-magenta text-white font-mono font-black text-[7px] h-3.5 w-3.5 rounded-full flex items-center justify-center">
                        {pendingReminders.length}
                      </span>
                    </button>
                  )}

                  {/* Quick Sound Effects Toggle Button */}
                  {onToggleSound && (
                    <button
                      type="button"
                      onClick={() => onToggleSound(!soundEnabled)}
                      aria-label={soundEnabled ? "Silenciar efeitos sonoros" : "Ativar efeitos sonoros"}
                      className={`p-1 rounded-lg active:scale-95 transition-all cursor-pointer border shrink-0 ${
                        soundEnabled
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25"
                          : "bg-slate-900/70 text-slate-500 border-slate-700/60 hover:text-rose-300 hover:border-rose-500/30"
                      }`}
                      title={soundEnabled ? "Efeitos Sonoros ATIVADOS (clique para silenciar)" : "Efeitos Sonoros SILENCIADOS (clique para ativar)"}
                    >
                      {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                    </button>
                  )}

                  {/* Fullscreen Button */}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className={`p-1 rounded-lg active:scale-95 transition-all cursor-pointer border shrink-0 ${
                      isFullscreen
                        ? "bg-brand-cyan/20 text-brand-cyan border-brand-cyan/40"
                        : "text-slate-400 hover:text-brand-cyan hover:bg-brand-cyan/10 border-transparent hover:border-brand-cyan/20"
                    }`}
                    title={isFullscreen ? "Sair do Modo Tela Cheia (Esc)" : "Ativar Modo Tela Cheia"}
                  >
                    {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
                  </button>

                  {/* Theme Toggle Button */}
                  <button
                    type="button"
                    onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                    className="p-1 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 active:scale-95 transition-all cursor-pointer border border-transparent hover:border-amber-500/20 shrink-0"
                    title={theme === "dark" ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
                  >
                    {theme === "dark" ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  </button>

                  {/* Logout Button */}
                  {onLogout && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onLogout();
                      }}
                      className="p-1 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 active:scale-95 transition-all cursor-pointer border border-transparent hover:border-red-500/20 shrink-0"
                      title="Sair da Conta"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* LINHA 2: 4 CARTÕES FINANCEIROS COMPACTOS (SLIM HORIZONTAL)                */}
        {/* ========================================================================= */}
        <div className="mb-2.5">
          <HeaderStats
            effectiveTodayRevenue={effectiveTodayRevenue}
            effectiveTodayExpense={effectiveTodayExpense}
            resolvedRevenueLabel={resolvedRevenueLabel}
            resolvedExpenseLabel={resolvedExpenseLabel}
            resolvedProfitLabel={resolvedProfitLabel}
            resolvedGoalLabel={resolvedGoalLabel}
            hideMetaValues={hideMetaValues}
            isOperacionalNegative={isOperacionalNegative}
            hasExceededMeta={hasExceededMeta}
            isAbatendoMetaFixa={isAbatendoMetaFixa}
            isGoalReached={isGoalReached}
            metaDiariaFixa={metaDiariaFixa}
            saldoOperacionalHoje={saldoOperacionalHoje}
            faltaParaMeta={faltaParaMeta}
            progressPercent={progressPercent}
            lucroLiquidoReal={lucroLiquidoReal}
            onRevenueClick={() => (onRevenueCardClick ? onRevenueCardClick() : setActiveTab("dashboard"))}
            onExpenseClick={() => (onExpenseCardClick ? onExpenseCardClick() : setActiveTab("gastos"))}
            onProfitClick={() => (onProfitCardClick ? onProfitCardClick() : setActiveTab("relatorios"))}
            onGoalClick={() => (onGoalCardClick ? onGoalCardClick() : setActiveTab("gastosMeta"))}
          />
        </div>

        {/* ========================================================================= */}
        {/* LINHA 3: FAIXA ÚNICA DE 8 ATALHOS ESTICADOS DE PONTA A PONTA (w-full)     */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 w-full min-w-0">
          {/* 1: MATERIAIS DE HOJE */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onDeliveriesClick();
            }}
            className={`w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap ${
              todaysDeliveriesCount > 0
                ? "bg-gradient-to-r from-cyan-950/90 to-slate-950 border-cyan-400/65 text-cyan-200 shadow-[0_0_14px_rgba(6,182,212,0.22)]"
                : "bg-gradient-to-r from-slate-900/95 to-slate-950 hover:border-cyan-400/60 border-cyan-500/35 text-cyan-100"
            }`}
            title="Clique para ver os clientes e materiais com entrega agendada para hoje"
          >
            <Package className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Materiais de Hoje</span>
            {todaysDeliveriesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-cyan-500/25 border border-cyan-400/45 text-[10px] font-mono font-black text-cyan-200 shrink-0">
                {todaysDeliveriesCount}
              </span>
            )}
          </button>

          {/* 2: BUSCAR CLIENTE & PEDIDO */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onLocateClientClick?.();
            }}
            className="w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight text-cyan-100 bg-gradient-to-r from-blue-950/90 to-slate-950 hover:from-cyan-950/90 hover:to-blue-950/90 border border-cyan-400/50 hover:border-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.18)] active:scale-95 transition-all duration-200 cursor-pointer whitespace-nowrap"
            title="Buscar Cliente & Histórico de Pedidos"
          >
            <Search className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Buscar Cliente & Pedido</span>
          </button>

          {/* 3: RETIRADAS */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onRetiradasClick?.();
            }}
            className={`w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap ${
              pendingSalesCount > 0
                ? "bg-gradient-to-r from-rose-950/90 to-slate-950 border-rose-400/60 hover:border-rose-300 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.2)]"
                : "bg-gradient-to-r from-slate-900/95 to-slate-950 border-rose-500/35 hover:border-rose-400/65 text-rose-200/90"
            }`}
            title="Abrir Retirada de Material & Recebimento de Saldos"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Retiradas ({pendingSalesCount})</span>
          </button>

          {/* 4: ORÇAMENTOS */}
          <button
            type="button"
            onClick={() => onOrcamentosClick?.()}
            className="w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-amber-950/85 to-slate-950 border-amber-500/45 hover:border-amber-400 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.16)]"
            title="Abrir lista completa de Orçamentos Guardados"
          >
            <FileText className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Orçamentos ({savedOrcamentosCount})</span>
          </button>

          {/* 5: FILA DE ARTES */}
          <button
            type="button"
            onClick={onArtQueueClick}
            className="w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-purple-950/85 to-slate-950 border-purple-500/45 hover:border-purple-400 text-purple-200 shadow-[0_0_14px_rgba(168,85,247,0.16)]"
            title="Abrir Fila de Artes & Lembretes"
          >
            <Palette className="h-3.5 w-3.5 text-purple-300 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Fila de Artes ({artQueueCount})</span>
          </button>

          {/* 6: METAS DA SEMANA */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onMetasSemanaClick?.();
            }}
            className="w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-amber-950/80 to-slate-950 border-yellow-500/45 hover:border-yellow-400 text-yellow-200 shadow-[0_0_14px_rgba(234,179,8,0.15)]"
            title="Ver Metas da Semana"
          >
            <Trophy className="h-3.5 w-3.5 text-yellow-400 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Metas da Semana</span>
          </button>

          {/* 7: CAIXA ABERTO / FECHADO */}
          <button
            type="button"
            onClick={onCashRegisterClick}
            className={`w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all cursor-pointer border whitespace-nowrap active:scale-95 ${
              isCashRegisterOpen
                ? "bg-gradient-to-r from-emerald-950/90 to-slate-950 border-emerald-400/60 hover:border-emerald-300 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.2)]"
                : "bg-gradient-to-r from-rose-950/90 to-slate-950 border-rose-400/60 hover:border-rose-300 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.2)]"
            }`}
            title={isCashRegisterOpen ? "Caixa Aberto (clique para gerenciar/fechar)" : "Caixa Fechado (clique para abrir o caixa)"}
          >
            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${isCashRegisterOpen ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" : "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]"}`} />
            <Wallet className="h-3.5 w-3.5 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">
              {isCashRegisterOpen ? "Caixa Aberto" : "Caixa Fechado"}
            </span>
          </button>

          {/* 8: CALCULADORA */}
          <button
            type="button"
            onClick={() => setIsCalculatorOpen(true)}
            className="w-full min-w-0 min-h-[42px] flex items-center justify-center gap-1.5 py-2.5 px-2.5 rounded-full font-bold text-[10.5px] xl:text-xs leading-tight transition-all cursor-pointer border whitespace-nowrap bg-gradient-to-r from-slate-900/95 to-slate-950 border-slate-600/60 hover:border-cyan-400/70 text-slate-200 hover:text-white shadow-[0_4px_12px_rgba(0,0,0,0.4)] active:scale-95"
            title="Abrir Calculadora Rápida"
          >
            <Calculator className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <span className="tracking-wide uppercase font-bold truncate">Calculadora</span>
          </button>
        </div>

        {/* Modal Declarations */}
        <CalculatorModal
          isOpen={isCalculatorOpen}
          onClose={() => setIsCalculatorOpen(false)}
        />
        <RemindersCalendarModal
          isOpen={isCalendarOpen}
          onClose={() => setIsCalendarOpen(false)}
        />
      </div>
    </header>
  );
});
