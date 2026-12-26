import { AlertTriangle, Calculator, Calendar, Clock, Cloud, CloudOff, Bell, Fingerprint, FileText, Lock, LogOut, Maximize, Minimize, Moon, Package, Palette, RefreshCw, Search, ShieldAlert, Sun, Trophy, User as UserIcon, Volume2, VolumeX, Wallet } from "lucide-react";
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
  filterPeriod?: "all" | "today" | "yesterday" | "week" | "month" | "custom";
  onSelectPeriod?: (period: "all" | "today" | "yesterday" | "week" | "month" | "custom") => void;
  customStartDate?: string;
  customEndDate?: string;
  onDateRangeChange?: (start: string, end: string) => void;
  periodCounts?: {
    today: number;
    yesterday: number;
    week: number;
    month: number;
    all: number;
    custom: number;
  };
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
  filterPeriod = "today",
  onSelectPeriod,
  customStartDate = "",
  customEndDate = "",
  onDateRangeChange,
  periodCounts,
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

  const handleTabClick = (
    tab: "sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "orcamento",
    message: string
  ) => {
    if (!isCashRegisterOpen) {
      if (onCashRegisterClick) {
        onCashRegisterClick();
      }
      return;
    }

    const alwaysRestricted = ["gastos", "gastosMeta", "company", "usuarios", "atendentes"].includes(tab);
    const permRestricted =
      (tab === "clientes" && !canViewClientes) ||
      (tab === "produtos" && !canViewProdutos) ||
      (tab === "relatorios" && !canViewRelatorios);
    const isRestrictedTab = alwaysRestricted || permRestricted;

    if (isAttendant && isRestrictedTab && !adminUnlocked) {
      if (onRequestAdminUnlock) {
        onRequestAdminUnlock(() => {
          setActiveTab(tab);
        }, message);
      }
    } else {
      setActiveTab(tab);
    }
  };

  const effectiveTodayRevenue = todayRevenue ?? 0;
  const effectiveTodayExpense = todayExpense ?? 0;

  return (
    <header className="border-b border-cyan-500/20 bg-[#070a12]/95 py-2.5 px-2.5 sm:px-4 md:py-3 md:px-6 relative md:sticky top-0 z-50 shadow-[0_12px_36px_rgba(0,0,0,0.65)] font-sans select-none w-full max-w-full overflow-x-hidden">
      <div className="max-w-[1600px] mx-auto flex flex-col gap-2.5 w-full min-w-0">

        {/* ========================================================================= */}
        {/* LINHA 1: LOGO/EMPRESA + RELÓGIO/DATA + BLOCO DO USUÁRIO                    */}
        {/* ========================================================================= */}
        <div className="flex flex-col xl:flex-row justify-between items-stretch xl:items-center gap-2.5 w-full min-w-0">
          {/* Esquerda: Logo, Nome, Selos e Subtítulo */}
          <div className="flex items-center gap-2.5 min-w-0 max-w-full">
            <div className="relative flex items-center justify-center shrink-0 group">
              <div className="absolute -inset-1 bg-gradient-to-r from-brand-magenta via-brand-cyan to-purple-600 rounded-2xl opacity-30 blur-md group-hover:opacity-60 transition duration-500" />
              {companyLogo ? (
                <div
                  className="relative flex h-10 w-10 md:h-11 md:w-11 items-center justify-center bg-transparent rounded-xl border border-white/10 p-0.5 overflow-hidden"
                  style={{ background: "transparent" }}
                >
                  <img
                    src={companyLogo}
                    alt={companyName || "Logo"}
                    style={{ background: "transparent" }}
                    className="max-h-full max-w-full object-contain bg-transparent group-hover:scale-105 transition-transform duration-300"
                    referrerPolicy="no-referrer"
                  />
                </div>
              ) : (
                <div className="relative flex h-10 w-10 md:h-11 md:w-11 items-center justify-center rounded-xl bg-slate-950 border border-slate-800 shadow-lg">
                  <NexvoltLogo iconSize={28} />
                </div>
              )}
            </div>
            <div className="flex flex-col justify-center min-w-0 max-w-full">
              <h1 className="text-sm sm:text-base md:text-lg font-black tracking-tight text-white flex flex-wrap items-center gap-1.5 leading-tight drop-shadow-sm min-w-0">
                <span className="truncate max-w-[190px] sm:max-w-[280px] md:max-w-[340px]">
                  {(companyName || "SISTEMA DE VENDAS").toUpperCase()}
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-brand-magenta/25 text-brand-magenta border border-brand-magenta/40 font-black shadow-sm shrink-0">
                  NÚCLEO
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold hidden sm:inline-flex shrink-0">
                  PREMIUM
                </span>
              </h1>
              <p className="text-[10px] md:text-[11px] text-slate-400 mt-0.5 font-medium tracking-wide truncate">
                Emissão de Recibos, Controle de Gastos e Lucros
              </p>
            </div>
          </div>

          {/* Centro: Relógio Digital + Data */}
          <div className="flex items-center xl:justify-center max-w-full min-w-0">
            <LiveClock />
          </div>

          {/* Direita: Bloco do Usuário (• X Online, NUVEM, som, tela cheia e sair) */}
          {currentUser && (
            <div className="flex flex-wrap items-center bg-[#0d1322] p-1.5 px-3 rounded-2xl border border-cyan-500/25 gap-2 w-full xl:w-auto max-w-full min-w-0 justify-between xl:justify-end shadow-[0_4px_18px_rgba(0,0,0,0.4)]">
              <div className="flex items-center gap-2 min-w-0">
                <div className="h-7 w-7 rounded-lg bg-brand-cyan/15 border border-brand-cyan/30 flex items-center justify-center text-brand-cyan font-semibold shrink-0">
                  <UserIcon className="h-3.5 w-3.5" />
                </div>
                <div className="text-left leading-none min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-[11px] font-bold text-slate-100 truncate max-w-[120px] sm:max-w-[150px]">
                      {currentUser.name}
                    </p>
                    {isMasterUser ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-black uppercase bg-gradient-to-r from-amber-500/25 to-purple-500/25 text-amber-300 border border-amber-500/40 shrink-0">
                        MASTER ADMIN
                      </span>
                    ) : isAttendant ? (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[7.5px] font-black uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                        ATENDENTE
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[7.5px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                        ADMINISTRADOR
                      </span>
                    )}

                    {!isMasterUser && subscriptionAccess?.showTrialBadge && subscriptionAccess.daysRemaining !== null && (
                      <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/35 shrink-0">
                        <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-amber-300 whitespace-nowrap">
                          <Clock className="h-2.5 w-2.5 text-amber-400 shrink-0" />
                          Teste Grátis: {subscriptionAccess.daysRemaining}{" "}
                          {subscriptionAccess.daysRemaining === 1 ? "dia restante" : "dias restantes"}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenCheckout?.()}
                          className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer transition-colors whitespace-nowrap"
                          title="Assinar plano mensal de R$ 24,99"
                        >
                          Assinar R$ 24,99
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-[8px] text-slate-500 font-mono mt-0.5 truncate">@{currentUser.username}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {/* Monitor discreto de aparelhos online neste login (isolado por user_id) */}
                <ActiveSessionsPill
                  currentUser={currentUser}
                  onForceLogout={onForceLogout}
                />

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
                      className="flex items-center gap-1 text-[9px] text-emerald-300 bg-emerald-950/55 border border-emerald-500/40 px-2.5 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                      title="Conectado à nuvem SuperDB em tempo real."
                    >
                      <Cloud className="h-2.5 w-2.5 text-emerald-400" />
                      <span>NUVEM</span>
                    </div>
                  ) : (
                    <div
                      className="flex items-center gap-1 text-[9px] text-slate-400 bg-slate-900/60 border border-slate-800 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                      title="Armazenamento local temporário."
                    >
                      <CloudOff className="h-2.5 w-2.5 text-slate-500" />
                      <span>OFFLINE</span>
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
                    className="relative p-1.5 rounded-lg bg-brand-magenta/15 hover:bg-brand-magenta/25 border border-brand-magenta/35 text-brand-magenta active:scale-95 transition-all cursor-pointer shadow-sm shrink-0"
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
                    className={`p-1.5 rounded-lg active:scale-95 transition-all cursor-pointer border shadow-sm shrink-0 ${
                      soundEnabled
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25 shadow-[0_0_10px_rgba(16,185,129,0.18)]"
                        : "bg-slate-900/70 text-slate-500 border-slate-700/60 hover:text-rose-300 hover:border-rose-500/30 hover:bg-rose-500/10"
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
                  className={`p-1.5 rounded-lg active:scale-95 transition-all cursor-pointer border shadow-sm shrink-0 ${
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
                  className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 active:scale-95 transition-all cursor-pointer border border-transparent hover:border-amber-500/20 shadow-sm shrink-0"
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
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-500/10 active:scale-95 transition-all cursor-pointer border border-transparent hover:border-red-500/20 shadow-sm shrink-0"
                    title="Sair da Conta"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ========================================================================= */}
        {/* LINHA 2: 4 INDICADORES FINANCEIROS 3D COM DEGRADÊ E BORDA NEON            */}
        {/* ========================================================================= */}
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

        {/* ========================================================================= */}
        {/* LINHA 3: FAIXA ÚNICA DE ATALHOS OPERACIONAIS                              */}
        {/* ========================================================================= */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-0.5 w-full min-w-0">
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
            className={`min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap ${
              todaysDeliveriesCount > 0
                ? "bg-gradient-to-r from-cyan-950/90 to-slate-950 border-cyan-400/65 text-cyan-200 shadow-[0_0_14px_rgba(6,182,212,0.22)]"
                : "bg-gradient-to-r from-slate-900/95 to-slate-950 hover:border-cyan-400/60 border-cyan-500/35 text-cyan-100"
            }`}
            title="Clique para ver os clientes e materiais com entrega agendada para hoje"
          >
            <Package className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Materiais de Hoje</span>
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
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight text-cyan-100 bg-gradient-to-r from-blue-950/90 to-slate-950 hover:from-cyan-950/90 hover:to-blue-950/90 border border-cyan-400/50 hover:border-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.18)] active:scale-95 transition-all duration-200 cursor-pointer whitespace-nowrap"
            title="Buscar Cliente & Histórico de Pedidos"
          >
            <Search className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Buscar Cliente & Pedido</span>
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
            className={`min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap ${
              pendingSalesCount > 0
                ? "bg-gradient-to-r from-rose-950/90 to-slate-950 border-rose-400/60 hover:border-rose-300 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.2)]"
                : "bg-gradient-to-r from-slate-900/95 to-slate-950 border-rose-500/35 hover:border-rose-400/65 text-rose-200/90"
            }`}
            title="Abrir Retirada de Material & Recebimento de Saldos"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Retiradas ({pendingSalesCount})</span>
          </button>

          {/* 4: ORÇAMENTOS */}
          <button
            type="button"
            onClick={() => onOrcamentosClick?.()}
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-amber-950/85 to-slate-950 border-amber-500/45 hover:border-amber-400 text-amber-200 shadow-[0_0_14px_rgba(245,158,11,0.16)]"
            title="Abrir lista completa de Orçamentos Guardados"
          >
            <FileText className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Orçamentos ({savedOrcamentosCount})</span>
          </button>

          {/* 5: FILA DE ARTES */}
          <button
            type="button"
            onClick={onArtQueueClick}
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-purple-950/85 to-slate-950 border-purple-500/45 hover:border-purple-400 text-purple-200 shadow-[0_0_14px_rgba(168,85,247,0.16)]"
            title="Abrir Fila de Artes & Lembretes"
          >
            <Palette className="h-3.5 w-3.5 text-purple-300 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Fila de Artes ({artQueueCount})</span>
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
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-amber-950/80 to-slate-950 border-yellow-500/45 hover:border-yellow-400 text-yellow-200 shadow-[0_0_14px_rgba(234,179,8,0.15)]"
            title="Ver Metas da Semana"
          >
            <Trophy className="h-3.5 w-3.5 text-yellow-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Metas da Semana</span>
          </button>

          {/* 7: CAIXA ABERTO / FECHADO */}
          <button
            type="button"
            onClick={onCashRegisterClick}
            className={`min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all cursor-pointer border whitespace-nowrap active:scale-95 ${
              isCashRegisterOpen
                ? "bg-gradient-to-r from-emerald-950/90 to-slate-950 border-emerald-400/60 hover:border-emerald-300 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.2)]"
                : "bg-gradient-to-r from-rose-950/90 to-slate-950 border-rose-400/60 hover:border-rose-300 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.2)]"
            }`}
            title={isCashRegisterOpen ? "Caixa Aberto (clique para gerenciar/fechar)" : "Caixa Fechado (clique para abrir o caixa)"}
          >
            <span className={`h-2.5 w-2.5 rounded-full shrink-0 ${isCashRegisterOpen ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" : "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.85)]"}`} />
            <Wallet className="h-3.5 w-3.5 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">
              {isCashRegisterOpen ? "Caixa Aberto" : "Caixa Fechado"}
            </span>
          </button>

          {/* 8: CALCULADORA */}
          <button
            type="button"
            onClick={() => setIsCalculatorOpen(true)}
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all cursor-pointer border whitespace-nowrap bg-gradient-to-r from-slate-900/95 to-slate-950 border-slate-600/60 hover:border-cyan-400/70 text-slate-200 hover:text-white shadow-[0_4px_12px_rgba(0,0,0,0.4)] active:scale-95"
            title="Abrir Calculadora Rápida"
          >
            <Calculator className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold">Calculadora</span>
          </button>

          {/* 9: PÍLULA DISCRETA PULSANTE DE CONTAS MINIMIZADAS */}
          {minimizedBillAlertsCount > 0 && (
            <button
              type="button"
              onClick={() => onExpandBillAlerts?.()}
              className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3.5 rounded-full font-extrabold text-[11px] sm:text-xs leading-tight transition-all duration-200 hover:-translate-y-0.5 active:scale-95 cursor-pointer border whitespace-nowrap bg-gradient-to-r from-rose-950/95 via-[#2a0a16] to-slate-950 border-rose-400/75 hover:border-rose-300 text-rose-100 shadow-[0_0_16px_rgba(244,63,94,0.3)] animate-pulse"
              title="Clique para restaurar os alertas de contas minimizadas"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-rose-300 shrink-0" />
              <span className="tracking-wide uppercase font-extrabold">
                {minimizedBillAlertsCount === 1
                  ? "1 Conta Minimizada"
                  : `${minimizedBillAlertsCount} Contas Minimizadas`}
              </span>
            </button>
          )}
        </div>

        {/* ========================================================================= */}
        {/* LINHA 4: BARRA DISCRETA E RESPONSIVA DE PERÍODO GLOBAL                   */}
        {/* ========================================================================= */}
        {onSelectPeriod && (
          <div className="flex flex-col items-center justify-center gap-2 pt-0.5 w-full min-w-0">
            <div className="flex flex-wrap items-center justify-center gap-1 bg-slate-950/95 p-1 rounded-xl border border-slate-800/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] max-w-full">
              {(
                [
                  { key: "today", label: "Hoje (Dia)", count: periodCounts?.today ?? 0 },
                  { key: "yesterday", label: "Ontem", count: periodCounts?.yesterday ?? 0 },
                  { key: "week", label: "7 Dias", count: periodCounts?.week ?? 0 },
                  { key: "month", label: "Este Mês", count: periodCounts?.month ?? 0 },
                  { key: "all", label: "Todas", count: periodCounts?.all ?? 0 },
                  { key: "custom", label: "Por Data", count: periodCounts?.custom ?? 0 },
                ] as const
              ).map(({ key, label, count }) => {
                const isActive = filterPeriod === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onSelectPeriod(key)}
                    className={`px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold uppercase rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                      isActive
                        ? "bg-brand-cyan/20 text-brand-cyan border border-brand-cyan/45 shadow-[0_0_10px_rgba(6,182,212,0.18)]"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/70 border border-transparent"
                    }`}
                  >
                    <span>{label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono tabular-nums leading-none ${
                        isActive
                          ? "bg-brand-cyan text-slate-950 font-black"
                          : "bg-slate-800/90 text-slate-400"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {filterPeriod === "custom" && onDateRangeChange && (
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-slate-400 bg-slate-950/90 border border-slate-800/90 rounded-xl px-2.5 py-1.5 max-w-full">
                <span className="text-[10px] uppercase tracking-wider text-slate-400">De:</span>
                <input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => onDateRangeChange(e.target.value, customEndDate)}
                  className="bg-slate-900 border border-slate-700/80 focus:border-brand-cyan rounded-lg px-2 py-1 text-[11px] text-cyan-200 font-mono font-bold outline-none transition-colors max-w-full"
                />
                <span className="text-[10px] uppercase tracking-wider text-slate-400">Até:</span>
                <input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => onDateRangeChange(customStartDate, e.target.value)}
                  className="bg-slate-900 border border-slate-700/80 focus:border-brand-cyan rounded-lg px-2 py-1 text-[11px] text-cyan-200 font-mono font-bold outline-none transition-colors max-w-full"
                />
              </div>
            )}
          </div>
        )}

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
