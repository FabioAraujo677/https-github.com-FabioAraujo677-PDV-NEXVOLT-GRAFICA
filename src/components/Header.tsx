import { ClipboardList, LayoutDashboard, Building2, TrendingDown, TrendingUp, DollarSign, LogOut, User as UserIcon, Cloud, CloudOff, Users, UserCheck, BarChart3, Boxes, Calculator, Clock, Calendar, Fingerprint, Package, Lock, Bell, Trash2, Check, X, Search, ShieldAlert, Trophy, Wallet, RefreshCw, Sun, Moon, Headphones, Coffee, Maximize, Minimize, Palette, Ruler, Volume2, VolumeX, FileText } from "lucide-react";
import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { User } from "../types";
import { isSuperDbConfigured } from "../superdb";
import { NexvoltLogo } from "./NexvoltLogo";
import { RemindersCalendarModal } from "./RemindersCalendarModal";
import { CalculatorModal } from "./CalculatorModal";
import { emitGlobalToast } from "../utils/globalFeedback";
import { ActiveSessionsPill } from "./ActiveSessionsPill";

interface HeaderProps {
  activeTab: "sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "orcamento";
  setActiveTab: (tab: "sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "orcamento") => void;
  companyName: string;
  companyLogo?: string | null;
  currentUser?: User | null;
  onLogout?: () => void;
  onForceLogout?: () => void;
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
}

const FuturisticHeaderClock = React.memo(function FuturisticHeaderClock() {
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hours = now.getHours().toString().padStart(2, "0");
  const minutes = now.getMinutes().toString().padStart(2, "0");
  const seconds = now.getSeconds().toString().padStart(2, "0");
  const formattedWeekday = now.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "").toUpperCase();
  const formattedDay = now.toLocaleDateString("pt-BR", { day: "2-digit" });
  const formattedMonth = now.toLocaleDateString("pt-BR", { month: "long" });

  return (
    <div className="flex flex-wrap items-center gap-1.5 md:gap-2.5 select-none">
      {/* Relógio Digital Maior e Futurista */}
      <div className="relative group">
        <div className="absolute -inset-0.5 bg-gradient-to-r from-cyan-500 via-emerald-400 to-brand-magenta rounded-xl blur-[3px] opacity-45 group-hover:opacity-75 transition duration-500" />
        
        <div className="relative flex items-center gap-1.5 md:gap-2 px-2 py-1 md:px-3 md:py-1.5 bg-slate-950/90 border border-cyan-500/40 rounded-xl shadow-[0_0_15px_rgba(6,182,212,0.2)] backdrop-blur-md">
          <div className="flex items-center font-mono font-black tracking-tight">
            {/* Horas */}
            <span className="text-sm md:text-2xl text-cyan-300 drop-shadow-[0_0_10px_rgba(6,182,212,0.85)]">
              {hours}
            </span>

            {/* Dois Pontos Neon */}
            <span className="text-xs md:text-xl text-brand-magenta animate-pulse px-0.5 pb-0.5 drop-shadow-[0_0_8px_rgba(236,72,153,0.9)]">
              :
            </span>

            {/* Minutos */}
            <span className="text-sm md:text-2xl text-cyan-300 drop-shadow-[0_0_10px_rgba(6,182,212,0.85)]">
              {minutes}
            </span>

            {/* Dois Pontos Neon */}
            <span className="text-xs md:text-lg text-brand-magenta animate-pulse px-0.5 pb-0.5 drop-shadow-[0_0_8px_rgba(236,72,153,0.9)]">
              :
            </span>

            {/* Segundos */}
            <span className="text-xs md:text-xl text-emerald-400 drop-shadow-[0_0_10px_rgba(52,211,153,0.85)] font-bold">
              {seconds}
            </span>
          </div>

          <div className="h-5 w-px bg-slate-800 mx-0.5 hidden md:block" />

          {/* Indicador Pulsante Futurista */}
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
          </span>
        </div>
      </div>

      {/* Data na Sequência */}
      <div className="flex items-center gap-1.5 md:gap-2 px-2 py-1 md:px-3 md:py-1.5 bg-slate-950/85 border border-slate-800/80 hover:border-brand-magenta/40 rounded-xl text-slate-200 text-[11px] md:text-xs shadow-inner transition-colors max-w-full min-w-0">
        <Calendar className="h-3.5 w-3.5 md:h-4 md:w-4 text-brand-magenta shrink-0" />
        <span className="px-1.5 py-0.5 rounded bg-brand-magenta/15 text-brand-magenta font-mono font-black text-[9px] uppercase border border-brand-magenta/30 shrink-0">
          {formattedWeekday}
        </span>
        <span className="font-semibold text-slate-100 capitalize truncate">
          {formattedDay} de {formattedMonth}
        </span>
      </div>
    </div>
  );
});

export const Header = React.memo(function Header({ 
  activeTab, 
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
  todaysMaterialsCount,
  onDeliveriesClick,
  adminUnlocked = false,
  onRequestAdminUnlock,
  onLockAdmin,
  onLocateClientClick,
  pendingSalesCount = 0,
  onRetiradasClick,
  onMetasSemanaClick,
  isCashRegisterOpen = false,
  onCashRegisterClick,
  dbSyncing = false,
  onOpenStandby,
  onOpenCheckout,
  artQueueCount = 0,
  onArtQueueClick,
  subscriptionAccess,
  pendingSupportCount = 0,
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
}: HeaderProps) {
  const isGeneralAdmin = currentUser?.email === "sistemadevendaadm@gmail.com" || currentUser?.email === "sistemavendaadm@gmail.com" || currentUser?.email === "vendas.impactodigital2@gmail.com";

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

  const hasAttendantPermission = (perm: string): boolean => {
    if (!isAttendant || adminUnlocked) return true;
    const perms = Array.isArray(currentUser?.permissions) ? currentUser.permissions : [];
    if (perms.length === 0) {
      return ["ver_vendas", "registrar_caixa", "cadastrar_produtos", "ver_clientes"].includes(perm);
    }
    return perms.includes(perm);
  };

  const canViewClientes = hasAttendantPermission("ver_clientes");
  const canViewProdutos = hasAttendantPermission("cadastrar_produtos");
  const canViewRelatorios = hasAttendantPermission("ver_relatorios");
  const canOperateCaixa = hasAttendantPermission("registrar_caixa");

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
    <header className="border-b border-cyan-500/20 bg-[#090D16]/90 py-2 px-2 sm:px-3 md:py-2.5 md:px-4 relative md:sticky top-0 z-50 backdrop-blur-xl shadow-[0_10px_34px_rgba(0,0,0,0.55)] font-sans select-none w-full max-w-full overflow-x-hidden">
      <div className="max-w-[1700px] 2xl:max-w-[1920px] mx-auto flex flex-col gap-2 md:gap-2.5 w-full min-w-0">
        
        {/* ========================================================================= */}
        {/* LINHA 1: BARRA SUPERIOR (100% RESPONSIVA COM RESUMO FINANCEIRO DO DIA)    */}
        {/* ========================================================================= */}
        <div className="flex flex-col 2xl:flex-row justify-between items-stretch 2xl:items-center gap-2.5 w-full min-w-0">
          {/* Esquerda: Logo, Nome, Selos, Subtítulo, Relógio Digital e Data */}
          <div className="flex flex-wrap items-center gap-2.5 md:gap-3.5 min-w-0 max-w-full">
            <div className="flex items-center gap-2 md:gap-2.5 min-w-0 max-w-full">
              <div className="relative flex items-center justify-center shrink-0 group">
                <div className="absolute -inset-1.5 bg-gradient-to-r from-brand-magenta via-brand-cyan to-purple-600 rounded-2xl opacity-30 blur-lg group-hover:opacity-60 transition duration-1000 animate-pulse"></div>
                {companyLogo ? (
                  <div
                    className="relative flex h-10 w-10 md:h-12 md:w-12 items-center justify-center bg-transparent rounded-xl border border-white/10 p-0.5 overflow-hidden"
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
                  <div className="relative flex h-10 w-10 md:h-12 md:w-12 items-center justify-center rounded-xl bg-slate-950 border border-slate-800 shadow-lg">
                    <NexvoltLogo iconSize={30} />
                  </div>
                )}
              </div>
              <div className="flex flex-col justify-center min-w-0 max-w-full">
                <h1 className="text-sm sm:text-base md:text-xl font-black tracking-tight text-white flex flex-wrap items-center gap-1.5 leading-tight drop-shadow-sm min-w-0">
                  <span className="truncate max-w-[180px] sm:max-w-[300px] md:max-w-[420px]">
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

            <div className="hidden 2xl:block h-7 w-px bg-slate-800 mx-1" />

            {/* Relógio Digital Futurista com Data */}
            <div className="max-w-full min-w-0">
              <FuturisticHeaderClock />
            </div>
          </div>

          {/* Direita: 4 Mini-Cards Financeiros Dinâmicos e Clicáveis (Atalhos Rápidos) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 sm:gap-2 w-full 2xl:w-auto 2xl:min-w-[680px] min-w-0">
            {/* Card 1 (Verde Esmeralda Neon): Receitas do Período -> Painel (Vendas) */}
            <button
              type="button"
              onClick={() => (onRevenueCardClick ? onRevenueCardClick() : setActiveTab("dashboard"))}
              title="Abrir Painel de Vendas filtrado neste período"
              className="text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border border-emerald-400/50 rounded-2xl shadow-[0_0_18px_rgba(16,185,129,0.2)] hover:border-emerald-300 hover:bg-emerald-950/30 hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-emerald-400/60"
            >
              <div className="h-7 w-7 xl:h-8 xl:w-8 rounded-xl bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.25)] shrink-0">
                <TrendingUp className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
              </div>
              <div className="leading-tight min-w-0 flex-1">
                <span className="text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300/90 block whitespace-nowrap truncate">
                  {resolvedRevenueLabel}
                </span>
                <span className="text-sm md:text-base xl:text-[15px] font-mono font-black text-white tabular-nums block truncate">
                  {hideMetaValues ? "R$ ••••••" : `R$ ${effectiveTodayRevenue.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
                <span className="text-[8.5px] font-mono text-emerald-300/70 block whitespace-nowrap truncate">
                  Ver vendas do período
                </span>
              </div>
            </button>

            {/* Card 2 (Magenta/Rosa Neon): Despesas do Período -> Aba Despesas */}
            <button
              type="button"
              onClick={() => (onExpenseCardClick ? onExpenseCardClick() : setActiveTab("gastos"))}
              title="Abrir aba Despesas filtrada neste período"
              className="text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border border-pink-500/50 rounded-2xl shadow-[0_0_18px_rgba(236,72,153,0.2)] hover:border-pink-300 hover:bg-pink-950/30 hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-pink-400/60"
            >
              <div className="h-7 w-7 xl:h-8 xl:w-8 rounded-xl bg-pink-500/20 border border-pink-400/45 flex items-center justify-center text-pink-300 shadow-[0_0_10px_rgba(236,72,153,0.25)] shrink-0">
                <TrendingDown className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
              </div>
              <div className="leading-tight min-w-0 flex-1">
                <span className="text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider text-pink-300/90 block whitespace-nowrap truncate">
                  {resolvedExpenseLabel}
                </span>
                <span className="text-sm md:text-base xl:text-[15px] font-mono font-black text-white tabular-nums block truncate">
                  {hideMetaValues ? "R$ ••••••" : `R$ ${effectiveTodayExpense.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
                <span className="text-[8.5px] font-mono text-pink-300/70 block whitespace-nowrap truncate">
                  Custos + despesas manuais
                </span>
              </div>
            </button>

            {/* Card 3 (Lucro Líquido Real após Meta Fixa): -> Aba Relatórios */}
            <button
              type="button"
              onClick={() => (onProfitCardClick ? onProfitCardClick() : setActiveTab("relatorios"))}
              title="Abrir aba Relatórios (Demonstrativo Financeiro)"
              className={`text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border rounded-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
              isOperacionalNegative
                ? "border-rose-500/60 shadow-[0_0_18px_rgba(244,63,94,0.25)] hover:border-rose-300 hover:bg-rose-950/30 focus:ring-rose-400/60"
                : hasExceededMeta
                  ? "border-emerald-400/70 shadow-[0_0_20px_rgba(16,185,129,0.28)] hover:border-emerald-300 hover:bg-emerald-950/30 focus:ring-emerald-400/60"
                  : "border-cyan-400/50 shadow-[0_0_18px_rgba(6,182,212,0.2)] hover:border-cyan-300 hover:bg-cyan-950/30 focus:ring-cyan-400/60"
            }`}>
              <div className={`h-7 w-7 xl:h-8 xl:w-8 rounded-xl border flex items-center justify-center shrink-0 ${
                isOperacionalNegative
                  ? "bg-rose-500/20 border-rose-400/45 text-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.25)]"
                  : hasExceededMeta
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                    : "bg-cyan-500/20 border-cyan-400/45 text-cyan-300 shadow-[0_0_10px_rgba(6,182,212,0.25)]"
              }`}>
                <Wallet className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
              </div>
              <div className="leading-tight min-w-0 flex-1">
                <span
                  className={`text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider block whitespace-nowrap truncate ${
                    isOperacionalNegative
                      ? "text-rose-400"
                      : hasExceededMeta
                        ? "text-emerald-300"
                        : "text-cyan-300/90"
                  }`}
                >
                  {resolvedProfitLabel}
                </span>
                <span className={`text-sm md:text-base xl:text-[15px] font-mono font-black tabular-nums block truncate ${
                  isOperacionalNegative
                    ? "text-rose-400"
                    : hasExceededMeta
                      ? "text-emerald-300 drop-shadow-[0_0_8px_rgba(16,185,129,0.65)]"
                      : "text-white"
                }`}>
                  {hideMetaValues
                    ? "R$ ••••••"
                    : isOperacionalNegative
                      ? `- R$ ${Math.abs(lucroLiquidoReal).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : `R$ ${lucroLiquidoReal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </span>
                {!hideMetaValues && (
                  <span className={`text-[8.5px] xl:text-[9px] font-mono font-semibold block whitespace-nowrap truncate mt-0.5 ${
                    isOperacionalNegative
                      ? "text-rose-300/85"
                      : hasExceededMeta
                        ? "text-emerald-300/85"
                        : "text-amber-300/85"
                  }`}>
                    {isOperacionalNegative
                      ? "Prejuízo no período"
                      : isAbatendoMetaFixa && metaDiariaFixa > 0
                        ? "Abatendo meta fixa"
                        : "Lucro livre após meta"}
                  </span>
                )}
              </div>
            </button>

            {/* Card 4 (Meta do Período): -> Aba Gastos & Meta (3 valores claros) */}
            <button
              type="button"
              onClick={() => (onGoalCardClick ? onGoalCardClick() : setActiveTab("gastosMeta"))}
              title="Abrir aba Gastos & Meta (configurar meta diária fixa)"
              className={`text-left cursor-pointer flex items-center gap-2 px-2.5 md:px-3 xl:px-3.5 py-1.5 md:py-2 bg-[#111827]/85 backdrop-blur-md border rounded-2xl hover:-translate-y-0.5 active:translate-y-0 transition-all min-w-0 w-full focus:outline-none focus:ring-2 ${
              isGoalReached
                ? "border-emerald-400/70 shadow-[0_0_20px_rgba(52,211,153,0.28)] hover:border-amber-300 hover:bg-emerald-950/25 focus:ring-emerald-400/60"
                : "border-violet-500/50 shadow-[0_0_18px_rgba(139,92,246,0.2)] hover:border-violet-300 hover:bg-violet-950/25 focus:ring-violet-400/60"
            }`}>
              <div className={`h-7 w-7 xl:h-8 xl:w-8 rounded-xl border flex items-center justify-center shrink-0 ${
                isGoalReached
                  ? "bg-emerald-500/20 border-emerald-400/50 text-amber-300 shadow-[0_0_10px_rgba(52,211,153,0.3)]"
                  : "bg-violet-500/20 border-violet-400/45 text-violet-300 shadow-[0_0_10px_rgba(139,92,246,0.25)]"
              }`}>
                <Trophy className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
              </div>
              <div className="leading-tight min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span
                    className={`text-[9px] xl:text-[10px] font-mono font-bold uppercase tracking-wider whitespace-nowrap truncate ${
                      isGoalReached ? "text-emerald-300" : "text-violet-300/90"
                    }`}
                  >
                    {resolvedGoalLabel}
                  </span>
                  <span className={`text-[9px] xl:text-[10px] font-mono font-black tabular-nums shrink-0 ${
                    isGoalReached
                      ? "text-amber-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.75)]"
                      : "text-violet-300"
                  }`}>
                    {Math.max(0, Math.round(progressPercent))}%
                  </span>
                </div>
                <span className={`text-xs md:text-[13px] xl:text-[14px] font-mono font-black tabular-nums block truncate ${
                  isGoalReached ? "text-emerald-300" : "text-white"
                }`}>
                  {hideMetaValues
                    ? "R$ ••••••"
                    : faltaParaMeta > 0
                      ? `Falta R$ ${faltaParaMeta.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : "R$ 0,00 - Meta Batida!"}
                </span>
                <div className="w-full bg-slate-800/90 rounded-full h-1 mt-0.5 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isGoalReached
                        ? "bg-gradient-to-r from-emerald-400 via-lime-300 to-amber-300 shadow-[0_0_10px_rgba(52,211,153,0.85)]"
                        : "bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400"
                    }`}
                    style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                  />
                </div>
                {!hideMetaValues && (
                  <span className={`text-[8px] xl:text-[8.5px] font-mono font-bold block truncate mt-0.5 tabular-nums ${
                    faltaParaMeta > 0
                      ? "text-amber-200/95"
                      : "text-emerald-300 drop-shadow-[0_0_6px_rgba(52,211,153,0.65)]"
                  }`}>
                    {`Meta: R$ ${metaDiariaFixa.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | Sobra: ${saldoOperacionalHoje < 0 ? "-" : ""}R$ ${Math.abs(saldoOperacionalHoje).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                  </span>
                )}
              </div>
            </button>
          </div>
        </div>

        {/* Separator Line */}
        <div className="border-t border-slate-800/60 w-full"></div>

        {/* ========================================================================= */}
        {/* LINHA 2: MENU DE NAVEGAÇÃO PRINCIPAL (2 FILEIRAS ORGANIZADAS)             */}
        {/* ========================================================================= */}
        <div className="flex flex-col gap-2 w-full">
          {/* FILEIRA DE CIMA (2A): Tela de Descanso até Suporte — quebra limpa em qualquer largura */}
          <div className="w-full flex flex-wrap items-center justify-start gap-1.5 md:gap-2 bg-[#111827]/85 backdrop-blur-md p-1.5 rounded-2xl border border-cyan-500/20 shadow-[0_4px_20px_rgba(0,0,0,0.35)] min-w-0">
            {onOpenStandby && (
              <button
                type="button"
                onClick={onOpenStandby}
                className="flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-extrabold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-400/40 hover:border-emerald-300/70 shadow-[0_0_12px_rgba(16,185,129,0.16)]"
                title="Voltar para a Tela de Início / Standby"
              >
                <Coffee className="h-4 w-4 text-emerald-300 shrink-0" />
                <span>Tela de Descanso</span>
              </button>
            )}

            <button
              onClick={() => {
                if (!isCashRegisterOpen) {
                  onCashRegisterClick?.();
                  return;
                }
                handleTabClick("sale", "Acesso à Nova Venda liberado por padrão.");
              }}
              disabled={!isCashRegisterOpen}
              title={!isCashRegisterOpen ? "O Caixa do Dia Está Fechado. Abertura obrigatória para registrar vendas." : "Nova Venda"}
              className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 whitespace-nowrap ${
                !isCashRegisterOpen
                  ? "bg-slate-900/40 text-slate-500 border border-slate-800 opacity-60 cursor-not-allowed"
                  : activeTab === "sale" || activeTab === "papelaria" || activeTab === "celular"
                    ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40 cursor-pointer"
                    : "text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
              }`}
            >
              <ClipboardList className={`h-4 w-4 shrink-0 ${activeTab === "sale" || activeTab === "papelaria" || activeTab === "celular" ? "text-white" : "text-pink-400"}`} />
              <span>Nova Venda</span>
              {!isCashRegisterOpen && (
                <span className="text-[9px] bg-red-950/80 border border-red-800/60 text-red-400 px-1.5 py-0.5 rounded font-mono uppercase font-black shrink-0">
                  Bloqueado
                </span>
              )}
            </button>

            <button
              onClick={() => handleTabClick("orcamento", "Acesso ao módulo de Orçamento.")}
              className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                activeTab === "orcamento"
                  ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                  : "text-slate-300 hover:text-white hover:bg-white/5"
              }`}
            >
              <Ruler className={`h-4 w-4 shrink-0 ${activeTab === "orcamento" ? "text-white" : "text-amber-400"}`} />
              <span>Orçamento</span>
              {savedOrcamentosCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-mono font-black rounded-full leading-none tabular-nums shrink-0 ${
                    activeTab === "orcamento"
                      ? "bg-white/25 text-white border border-white/30"
                      : "bg-cyan-500/20 text-cyan-300 border border-cyan-400/40"
                  }`}
                  title={`${savedOrcamentosCount} orçamento(s) guardado(s)`}
                >
                  {savedOrcamentosCount}
                </span>
              )}
            </button>

            {(!isAttendant || adminUnlocked) ? (
              <>
                <button
                  onClick={() => handleTabClick("dashboard", "Acesso ao Painel liberado.")}
                  className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "dashboard"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <LayoutDashboard className={`h-4 w-4 shrink-0 ${activeTab === "dashboard" ? "text-white" : "text-cyan-400"}`} />
                  <span>Painel</span>
                </button>

                <button
                  onClick={() => handleTabClick("gastos", "Acesso à área de Despesas.")}
                  className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "gastos"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <TrendingDown className={`h-4 w-4 shrink-0 ${activeTab === "gastos" ? "text-white" : "text-rose-400"}`} />
                  <span className="flex items-center gap-1">
                    Despesas {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-rose-400 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("gastosMeta", "Acesso ao Planejamento de Metas de Gastos.")}
                  className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "gastosMeta"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Calculator className={`h-4 w-4 shrink-0 ${activeTab === "gastosMeta" ? "text-white" : "text-sky-400"}`} />
                  <span className="flex items-center gap-1">
                    Gastos & Meta {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-pink-400 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("produtos", "Acesso ao controle de estoque de Produtos.")}
                  className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "produtos"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Boxes className={`h-4 w-4 shrink-0 ${activeTab === "produtos" ? "text-white" : "text-emerald-400"}`} />
                  <span className="flex items-center gap-1">
                    Produtos {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-emerald-400 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("clientes", "Acesso ao Cadastro de Clientes.")}
                  className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "clientes"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Users className={`h-4 w-4 shrink-0 ${activeTab === "clientes" ? "text-white" : "text-cyan-400"}`} />
                  <span className="flex items-center gap-1">
                    Clientes {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-cyan-400 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("suporte", "Acesso ao Suporte / Pagamento.")}
                  className={`relative flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "suporte"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Headphones className={`h-4 w-4 shrink-0 ${activeTab === "suporte" ? "text-white" : "text-violet-400"}`} />
                  <span>Suporte / Pagamento</span>
                  {isMasterUser && pendingSupportCount > 0 && (
                    <span
                      className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[9px] font-black text-white shadow-md shadow-rose-500/40 shrink-0"
                      title={`${pendingSupportCount} chamado(s) de suporte aguardando resposta`}
                    >
                      {pendingSupportCount}
                    </span>
                  )}
                </button>
              </>
            ) : (
              /* Permissões do Atendente */
              <>
                {canViewProdutos && (
                  <button
                    type="button"
                    onClick={() => handleTabClick("produtos", "Acesso ao Catálogo de Produtos")}
                    className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "produtos"
                        ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Boxes className={`h-4 w-4 shrink-0 ${activeTab === "produtos" ? "text-white" : "text-emerald-400"}`} />
                    <span>Produtos</span>
                  </button>
                )}
                {canViewClientes && (
                  <button
                    type="button"
                    onClick={() => handleTabClick("clientes", "Acesso a Clientes")}
                    className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "clientes"
                        ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Users className={`h-4 w-4 shrink-0 ${activeTab === "clientes" ? "text-white" : "text-cyan-400"}`} />
                    <span>Clientes</span>
                  </button>
                )}
                <button
                  onClick={() => handleTabClick("suporte", "Acesso ao Suporte / Pagamento.")}
                  className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "suporte"
                      ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                      : "text-slate-300 hover:text-white hover:bg-white/5"
                  }`}
                >
                  <Headphones className={`h-4 w-4 shrink-0 ${activeTab === "suporte" ? "text-white" : "text-violet-400"}`} />
                  <span>Suporte / Pagamento</span>
                </button>
              </>
            )}
          </div>

          {/* FILEIRA DE BAIXO (2B): À esquerda Relatórios, Empresa, Atendentes, Usuários; À direita Cartão do Usuário */}
          <div className="w-full flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-2 min-w-0">
            {/* À esquerda: Relatórios, Empresa, Atendentes, Usuários com quebra de linha fluida */}
            <div className="flex-1 min-w-0 flex flex-wrap items-center bg-[#111827]/85 backdrop-blur-md p-1.5 rounded-2xl border border-violet-500/20 gap-1.5 md:gap-2 shadow-[0_4px_16px_rgba(0,0,0,0.3)]">
              <button
                onClick={() => handleTabClick("relatorios", "Acesso aos Relatórios Financeiros.")}
                className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                  activeTab === "relatorios"
                    ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                    : "text-slate-300 hover:text-white hover:bg-white/5"
                }`}
              >
                <BarChart3 className={`h-4 w-4 shrink-0 ${activeTab === "relatorios" ? "text-white" : "text-violet-400"}`} />
                <span className="flex items-center gap-1">
                  Relatórios {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-violet-400 shrink-0" />}
                </span>
              </button>

              {(!isAttendant || adminUnlocked) && (
                <>
                  <button
                    onClick={() => handleTabClick("company", "Acesso às Configurações da Empresa.")}
                    className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "company"
                        ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Building2 className={`h-4 w-4 shrink-0 ${activeTab === "company" ? "text-white" : "text-pink-400"}`} />
                    <span className="flex items-center gap-1">
                      Empresa {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-pink-400 shrink-0" />}
                    </span>
                  </button>

                  <button
                    onClick={() => handleTabClick("atendentes", "Acesso aos Atendentes.")}
                    className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "atendentes"
                        ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <UserCheck className={`h-4 w-4 shrink-0 ${activeTab === "atendentes" ? "text-white" : "text-cyan-400"}`} />
                    <span className="flex items-center gap-1">
                      Atendentes {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-cyan-400 shrink-0 font-bold" />}
                    </span>
                  </button>

                  <button
                    onClick={() => handleTabClick("usuarios", "Acesso ao controle de Usuários.")}
                    className={`flex-1 min-w-fit flex items-center justify-center gap-1.5 md:gap-2 px-2.5 xl:px-4 py-1.5 md:py-2 text-xs xl:text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "usuarios"
                        ? "bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 text-white shadow-[0_0_20px_rgba(236,72,153,0.45)] border border-pink-300/40"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                  >
                    <Users className={`h-4 w-4 shrink-0 ${activeTab === "usuarios" ? "text-white" : "text-teal-400"}`} />
                    <span className="flex items-center gap-1">
                      Usuários {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-teal-400 shrink-0 font-bold" />}
                    </span>
                  </button>
                </>
              )}
            </div>

            {/* Alinhado à direita: Cartão compacto do usuário logado */}
            {currentUser && (
              <div className="flex flex-wrap items-center bg-[#111827]/85 backdrop-blur-md p-1.5 px-3 rounded-2xl border border-cyan-500/25 gap-2 w-full xl:w-auto max-w-full min-w-0 justify-between xl:justify-end shadow-[0_4px_16px_rgba(0,0,0,0.3)]">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 rounded-lg bg-brand-cyan/10 border border-brand-cyan/25 flex items-center justify-center text-brand-cyan font-semibold shrink-0">
                    <UserIcon className="h-3.5 w-3.5" />
                  </div>
                  <div className="text-left leading-none min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-[11px] font-bold text-slate-200 truncate max-w-[110px] sm:max-w-[140px] xl:max-w-[180px]">{currentUser.name}</p>
                      {isMasterUser ? (
                        <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[8px] font-black uppercase bg-gradient-to-r from-amber-500/25 to-purple-500/25 text-amber-300 border border-amber-500/40 shrink-0">
                          👑 MASTER ADMIN
                        </span>
                      ) : isAttendant ? (
                        <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[7.5px] font-black uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 shrink-0">
                          👤 ATENDENTE
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[7.5px] font-black uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                          👑 ADMINISTRADOR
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

                {/* Monitor discreto de aparelhos online neste login (isolado por user_id) */}
                <ActiveSessionsPill
                  currentUser={currentUser}
                  onForceLogout={onForceLogout}
                />

                {/* Status Nuvem / Offline */}
                <div className="shrink-0">
                  {!isOnline ? (
                    <div
                      className="flex items-center gap-1 text-[8px] text-amber-300 bg-amber-950/60 border border-amber-500/45 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help whitespace-nowrap"
                      title={
                        offlinePendingCount > 0
                          ? `Sem internet. ${offlinePendingCount} registro(s) na fila offline aguardando conexão.`
                          : "Sem internet. Novos registros serão salvos na fila offline."
                      }
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-orange-400 animate-pulse shrink-0" />
                      <span>
                        {offlinePendingCount > 0
                          ? `Offline (${offlinePendingCount} ${offlinePendingCount === 1 ? "pendente" : "pendentes"})`
                          : "Offline"}
                      </span>
                    </div>
                  ) : offlinePendingCount > 0 ? (
                    <div
                      className="flex items-center gap-1 text-[8px] text-cyan-300 bg-cyan-950/60 border border-cyan-500/40 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help whitespace-nowrap"
                      title={`Sincronizando ${offlinePendingCount} registro(s) salvo(s) offline com o SuperDB...`}
                    >
                      <RefreshCw className="h-2 w-2 text-cyan-400 animate-spin shrink-0" />
                      <span>Sincronizando ({offlinePendingCount})</span>
                    </div>
                  ) : isSuperDbConfigured() ? (
                    <div 
                      className="flex items-center gap-1 text-[8px] text-emerald-400 bg-emerald-950/40 border border-emerald-900/50 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                      title="Conectado à nuvem SuperDB em tempo real."
                    >
                      <Cloud className="h-2 w-2 text-emerald-400" />
                      <span>NUVEM</span>
                    </div>
                  ) : (
                    <div 
                      className="flex items-center gap-1 text-[8px] text-slate-400 bg-slate-900/60 border border-slate-800 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                      title="Armazenamento local temporário."
                    >
                      <CloudOff className="h-2 w-2 text-slate-500" />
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

                {/* Quick Sound Effects Toggle Button (🔊 / 🔇) */}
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
            )}
          </div>
        </div>

        {/* Separator Line */}
        <div className="border-t border-slate-800/60 w-full"></div>

        {/* ========================================================================= */}
        {/* LINHA 3: BARRA INFERIOR DE AÇÕES RÁPIDAS (SEM CORTAR OU VAZAR TEXTO)       */}
        {/* ========================================================================= */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:flex 2xl:flex-wrap items-stretch gap-2 w-full min-w-0">
          {/* Botão 1: MATERIAIS DE HOJE */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onDeliveriesClick();
            }}
            className={`w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-2xl font-extrabold text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center transition-all duration-200 hover:scale-[1.01] active:scale-95 cursor-pointer border backdrop-blur-md ${
              todaysDeliveriesCount > 0
                ? "bg-[#111827]/90 border-cyan-400/60 text-cyan-200 shadow-[0_0_18px_rgba(6,182,212,0.22)]"
                : "bg-[#111827]/80 hover:bg-[#162033] border-slate-700/70 hover:border-cyan-400/50 text-slate-200"
            }`}
            title="Clique para ver os clientes e materiais com entrega agendada para hoje"
          >
            <Package className={`h-4 w-4 shrink-0 ${todaysDeliveriesCount > 0 ? "text-cyan-300" : "text-cyan-400/80"}`} />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Materiais de Hoje</span>
            {todaysDeliveriesCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-md bg-cyan-500/25 border border-cyan-400/40 text-[10px] font-mono font-black text-cyan-200 shrink-0">
                {todaysDeliveriesCount}
              </span>
            )}
          </button>

          {/* Botão 2: Buscar Cliente & Pedidos */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onLocateClientClick?.();
            }}
            className="w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-2xl font-extrabold text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center text-white bg-gradient-to-r from-cyan-500 via-sky-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 active:scale-95 transition-all duration-200 cursor-pointer shadow-[0_0_20px_rgba(6,182,212,0.35)] border border-cyan-300/50"
            title="Buscar Cliente & Histórico de Pedidos"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Buscar Cliente & Pedido</span>
          </button>

          {/* Botão 3: Retiradas (Materiais para Entregar & Saldos a Receber) */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onRetiradasClick?.();
            }}
            className={`w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-2xl font-extrabold text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center transition-all duration-200 hover:scale-[1.01] active:scale-95 cursor-pointer border backdrop-blur-md ${
              pendingSalesCount > 0
                ? "bg-[#111827]/90 hover:bg-amber-950/60 border-amber-400/65 hover:border-amber-300 text-amber-200 shadow-[0_0_18px_rgba(245,158,11,0.22)]"
                : "bg-[#111827]/80 hover:bg-[#162033] border-amber-500/35 hover:border-amber-400/70 text-amber-200/90"
            }`}
            title="Abrir Retirada de Material & Recebimento de Saldos (Confirmar Entrega ou Dar Baixa)"
          >
            <ShieldAlert className="h-4 w-4 text-amber-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Retiradas</span>
            <span
              className={`min-w-[22px] h-5 px-1.5 rounded-md font-mono tabular-nums font-black text-[11px] flex items-center justify-center shrink-0 ${
                pendingSalesCount > 0
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "bg-amber-950/70 text-amber-300 border border-amber-500/40"
              }`}
            >
              {pendingSalesCount}
            </span>
          </button>

          {/* Botão 4: Orçamentos Guardados (Abertura Direta) */}
          <button
            type="button"
            onClick={() => onOrcamentosClick?.()}
            className={`w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-2xl font-extrabold text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center transition-all duration-200 hover:scale-[1.01] active:scale-95 cursor-pointer border backdrop-blur-md ${
              savedOrcamentosCount > 0
                ? "bg-[#111827]/90 hover:bg-cyan-950/60 border-cyan-400/65 hover:border-cyan-300 text-cyan-200 shadow-[0_0_18px_rgba(6,182,212,0.24)]"
                : "bg-[#111827]/80 hover:bg-[#162033] border-cyan-500/35 hover:border-cyan-400/70 text-cyan-200/90"
            }`}
            title="Abrir lista completa de Orçamentos Guardados (Nova Venda e Orçamentos & Medidas)"
          >
            <FileText className="h-4 w-4 text-cyan-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Orçamentos</span>
            <span
              className={`min-w-[22px] h-5 px-1.5 rounded-md font-mono tabular-nums font-black text-[11px] flex items-center justify-center shrink-0 ${
                savedOrcamentosCount > 0
                  ? "bg-cyan-400 text-slate-950 shadow-sm"
                  : "bg-cyan-950/70 text-cyan-300 border border-cyan-500/40"
              }`}
            >
              {savedOrcamentosCount}
            </span>
          </button>

          {/* Botão 5: Fila de Arte */}
          <button
            type="button"
            onClick={onArtQueueClick}
            className="w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 bg-[#111827]/85 hover:bg-pink-950/50 backdrop-blur-md rounded-2xl border border-pink-500/45 hover:border-pink-400 text-slate-100 transition-all cursor-pointer text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center font-extrabold shadow-[0_0_16px_rgba(236,72,153,0.16)] active:scale-95"
            title="Abrir Fila de Artes & Lembretes"
          >
            <Palette className="h-4 w-4 text-pink-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Fila de Artes</span>
            <span
              className={`min-w-[22px] h-5 px-1.5 rounded-md font-mono tabular-nums font-black text-[11px] flex items-center justify-center shrink-0 ${
                artQueueCount > 0
                  ? "bg-pink-500 text-white shadow-sm"
                  : "bg-pink-950/70 text-pink-300 border border-pink-500/40"
              }`}
            >
              {artQueueCount}
            </span>
          </button>

          {/* Botão 6: Metas da Semana */}
          <button
            type="button"
            onClick={() => {
              if (!isCashRegisterOpen) {
                onCashRegisterClick?.();
                return;
              }
              onMetasSemanaClick?.();
            }}
            className="w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 bg-[#111827]/85 hover:bg-emerald-950/50 backdrop-blur-md border border-emerald-400/45 hover:border-emerald-300 text-emerald-200 transition-all cursor-pointer text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center font-extrabold rounded-2xl shadow-[0_0_16px_rgba(16,185,129,0.15)] active:scale-95"
            title="Ver Metas da Semana"
          >
            <Trophy className="h-4 w-4 text-emerald-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Metas da Semana</span>
          </button>

          {/* Botão 7: Caixa Aberto / Caixa Fechado */}
          <button
            type="button"
            onClick={onCashRegisterClick}
            className={`w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 rounded-2xl font-extrabold text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center transition-all cursor-pointer border backdrop-blur-md active:scale-95 ${
              isCashRegisterOpen
                ? "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/60 text-emerald-200 shadow-[0_0_18px_rgba(16,185,129,0.22)]"
                : "bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/60 text-rose-200 shadow-[0_0_18px_rgba(244,63,94,0.2)]"
            }`}
            title={isCashRegisterOpen ? "Caixa Aberto (clique para gerenciar/fechar)" : "Caixa Fechado (clique para abrir o caixa)"}
          >
            <Wallet className="h-4 w-4 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">
              {isCashRegisterOpen ? "Caixa Aberto" : "Caixa Fechado"}
            </span>
            <span className={`h-2 w-2 rounded-full shrink-0 ${isCashRegisterOpen ? "bg-emerald-400" : "bg-rose-400"}`} />
          </button>

          {/* Botão 8: Calculadora */}
          <button
            type="button"
            onClick={() => setIsCalculatorOpen(true)}
            className="w-full 2xl:w-auto 2xl:flex-1 h-auto min-h-[42px] md:min-h-[46px] flex items-center justify-center gap-1.5 py-2 px-3 bg-[#111827]/85 hover:bg-violet-950/50 backdrop-blur-md border border-violet-500/45 hover:border-cyan-400 rounded-2xl text-cyan-200 hover:text-white transition-all cursor-pointer text-xs xl:text-xs 2xl:text-sm leading-tight whitespace-normal break-words text-center font-extrabold shadow-[0_0_16px_rgba(139,92,246,0.16)] active:scale-95"
            title="Abrir Calculadora Rápida"
          >
            <Calculator className="h-4 w-4 text-cyan-400 shrink-0" />
            <span className="tracking-wide uppercase font-extrabold whitespace-normal break-words text-center">Calculadora</span>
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
