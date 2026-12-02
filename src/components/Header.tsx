import { ClipboardList, LayoutDashboard, Building2, TrendingDown, LogOut, User as UserIcon, Cloud, CloudOff, Users, UserCheck, BarChart3, Boxes, Calculator, Clock, Calendar, Fingerprint, Package, Lock, Bell, Trash2, Check, X, Search, ShieldAlert, Trophy, Wallet, RefreshCw, Sun, Moon, Headphones, Coffee, Maximize, Minimize, Palette } from "lucide-react";
import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { User } from "../types";
import { isSuperDbConfigured, dbGetSupportFeedbacks } from "../superdb";
import { NexvoltLogo } from "./NexvoltLogo";
import { RemindersCalendarModal } from "./RemindersCalendarModal";
import { CalculatorModal } from "./CalculatorModal";

interface HeaderProps {
  activeTab: "sale" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes";
  setActiveTab: (tab: "sale" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes") => void;
  companyName: string;
  companyLogo?: string | null;
  currentUser?: User | null;
  onLogout?: () => void;
  dailyMetaGoal: number;
  todayNetProfitLive: number;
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
}

function FuturisticHeaderClock() {
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const hours = now.toLocaleTimeString("pt-BR", { hour: "2-digit" });
  const minutes = now.toLocaleTimeString("pt-BR", { minute: "2-digit" });
  const seconds = now.toLocaleTimeString("pt-BR", { second: "2-digit" });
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
      <div className="flex items-center gap-1.5 md:gap-2 px-2 py-1 md:px-3 md:py-1.5 bg-slate-950/85 border border-slate-800/80 hover:border-brand-magenta/40 rounded-xl text-slate-200 text-[11px] md:text-xs shadow-inner transition-colors">
        <Calendar className="h-3.5 w-3.5 md:h-4 md:w-4 text-brand-magenta shrink-0" />
        <span className="px-1.5 py-0.5 rounded bg-brand-magenta/15 text-brand-magenta font-mono font-black text-[9px] uppercase border border-brand-magenta/30">
          {formattedWeekday}
        </span>
        <span className="font-semibold text-slate-100 capitalize">
          {formattedDay} de {formattedMonth}
        </span>
      </div>
    </div>
  );
}

export function Header({ 
  activeTab, 
  setActiveTab, 
  companyName, 
  companyLogo,
  currentUser, 
  onLogout, 
  dailyMetaGoal, 
  todayNetProfitLive, 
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
  onArtQueueClick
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

  const [unansweredSupportCount, setUnansweredSupportCount] = React.useState(0);

  React.useEffect(() => {
    if (isGeneralAdmin) {
      const checkFeedbacks = async () => {
        try {
          const fbs = await dbGetSupportFeedbacks();
          const unanswered = fbs.filter(f => !f.resposta_admin);
          setUnansweredSupportCount(unanswered.length);
        } catch (err) {
          console.error("Error fetching admin support feedbacks:", err);
        }
      };

      checkFeedbacks();
      // Check every 30 seconds for real-time responsiveness
      const interval = setInterval(checkFeedbacks, 30000);
      return () => clearInterval(interval);
    }
  }, [isGeneralAdmin]);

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

  const targetMissingValue = Math.max(0, dailyMetaGoal - todayNetProfitLive);
  const progressPercent = dailyMetaGoal > 0 ? (todayNetProfitLive / dailyMetaGoal) * 100 : 0;
  const isGoalReached = dailyMetaGoal > 0 && todayNetProfitLive >= dailyMetaGoal;
  const isNearGoal = dailyMetaGoal > 0 && !isGoalReached && progressPercent >= 90;

  const isMasterUser = currentUser?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" || currentUser?.role === "master";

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
        const updated = safeParsed.map((r: any) => r.id === id ? { ...r, completed: !r.completed } : r);
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updated));
        setReminders(updated);
        window.dispatchEvent(new Event("storage"));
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
        const updated = safeParsed.filter((r: any) => r.id !== id);
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updated));
        setReminders(updated);
        window.dispatchEvent(new Event("storage"));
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
    tab: "sale" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes",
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

  return (
    <header className="border-b border-slate-800 bg-brand-dark-navy py-2 px-2.5 md:py-3 md:px-6 relative md:sticky top-0 z-50 backdrop-blur-md bg-opacity-95 shadow-xl font-sans select-none max-w-full overflow-x-hidden">
      <div className="max-w-[1700px] 2xl:max-w-[1920px] mx-auto flex flex-col gap-2 md:gap-3">
        
        {/* ROW 1: Branding Header with Company Name, Futuristic Digital Clock and Date */}
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-2 md:gap-3 w-full">
          <div className="flex flex-wrap items-center gap-2.5 md:gap-4 w-full justify-between lg:justify-start">
            <div className="flex items-center gap-2.5 md:gap-4 min-w-0">
              <div className="relative flex items-center justify-center shrink-0 group">
                {/* Dynamic Neon Glow Ring behind Logo */}
                <div className="absolute -inset-2 bg-gradient-to-r from-brand-magenta via-brand-cyan to-purple-600 rounded-3xl opacity-30 blur-xl group-hover:opacity-60 transition duration-1000 animate-pulse"></div>
                
                {companyLogo ? (
                  <div
                    className="relative flex h-12 w-12 md:h-24 md:w-24 items-center justify-center bg-transparent rounded-xl md:rounded-2xl border border-white/10 p-1 overflow-hidden"
                    style={{ background: "transparent" }}
                  >
                    <img 
                      src={companyLogo} 
                      alt={companyName || "Logo"} 
                      style={{ background: "transparent" }}
                      className="max-h-full max-w-full object-contain bg-transparent group-hover:scale-110 transition-transform duration-500"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                ) : (
                  <div className="relative">
                    <div className="absolute -inset-1 rounded-2xl bg-gradient-to-r from-brand-magenta to-brand-cyan opacity-75 blur-md animate-pulse"></div>
                    <div className="relative flex h-11 w-11 md:h-16 md:w-16 items-center justify-center rounded-xl md:rounded-2xl bg-slate-950 border border-slate-700/80 overflow-hidden shadow-2xl">
                      <NexvoltLogo iconSize={44} />
                    </div>
                  </div>
                )}
              </div>
              <div className="flex flex-col justify-center min-w-0">
                <h1 className="text-base md:text-3xl font-black tracking-tighter text-white flex flex-wrap items-center gap-1.5 md:gap-3 leading-none drop-shadow-sm">
                  <span className="truncate max-w-full">{(companyName || "SISTEMA DE VENDAS").toUpperCase()}</span>
                  <span className="text-[9px] md:text-[10px] font-mono px-1.5 md:px-2 py-0.5 rounded-full bg-brand-magenta/25 text-brand-magenta border border-brand-magenta/40 font-black shadow-sm">NÚCLEO</span>
                </h1>
                <p className="text-[11px] md:text-sm text-slate-400 mt-1 md:mt-2 font-medium tracking-wide truncate">Emissão de Recibos, Controle de Gastos e Lucros</p>
              </div>
            </div>


            {/* Separador estético vertical */}
            <div className="hidden xl:block h-8 w-px bg-slate-800/80 mx-1" />

            {/* Relógio Digital Maior e Futurista com Data na Sequência */}
            <FuturisticHeaderClock />
          </div>
        </div>

        {/* Separator Line */}
        <div className="border-t border-slate-800/60 w-full my-0.5"></div>

        {/* ROW 2: Horizontal Menu Navigation Tabs & User Account Profile */}
        <div className="flex flex-col lg:flex-row items-center justify-between gap-2 md:gap-3 w-full">
          {/* Menu Navigation container */}
          <div className="flex flex-wrap bg-slate-900/60 p-1 rounded-xl border border-slate-800 self-stretch md:self-auto gap-1">
            {onOpenStandby && (
              <button
                type="button"
                onClick={onOpenStandby}
                className="flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-extrabold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 hover:scale-[1.02] shadow-sm"
                title="Voltar para a Tela de Início / Standby"
              >
                <Coffee className="h-4 w-4 text-emerald-400 animate-pulse" />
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
              className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 whitespace-nowrap ${
                !isCashRegisterOpen
                  ? "bg-slate-900/40 text-slate-500 border border-slate-800 opacity-60 cursor-not-allowed"
                  : activeTab === "sale"
                    ? "bg-gradient-to-r from-brand-magenta to-brand-magenta/80 text-white shadow-lg shadow-brand-magenta/25 cursor-pointer"
                    : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40 cursor-pointer"
              }`}
            >
              <ClipboardList className="h-4 w-4" />
              <span>Nova Venda</span>
              {!isCashRegisterOpen && (
                <span className="text-[9px] bg-red-950/80 border border-red-800/60 text-red-400 px-1 py-0.5 rounded font-mono uppercase">
                  Bloqueado
                </span>
              )}
            </button>

            {/* Employee Operational Access Buttons: Clientes, Produtos, Relatorios (when permitted), Caixa */}
            {isAttendant && !adminUnlocked && (
              <>
                {canViewClientes && (
                  <button
                    type="button"
                    onClick={() => handleTabClick("clientes", "Acesso a Clientes")}
                    className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "clientes"
                        ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 border border-cyan-550/20"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/60 bg-slate-900/80 border border-slate-800"
                    }`}
                    title="Consultar clientes cadastrados e pedidos"
                  >
                    <Users className="h-4 w-4 text-cyan-400" />
                    <span>Clientes</span>
                  </button>
                )}

                {canViewProdutos && (
                  <button
                    type="button"
                    onClick={() => handleTabClick("produtos", "Acesso ao Catálogo de Produtos")}
                    className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "produtos"
                        ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25 border border-emerald-550/20"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/60 bg-slate-900/80 border border-slate-800"
                    }`}
                    title="Consultar e cadastrar produtos do estoque"
                  >
                    <Boxes className="h-4 w-4 text-emerald-400" />
                    <span>Produtos</span>
                  </button>
                )}

                {canViewRelatorios && (
                  <button
                    type="button"
                    onClick={() => handleTabClick("relatorios", "Acesso aos Relatórios")}
                    className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                      activeTab === "relatorios"
                        ? "bg-gradient-to-r from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-550/25 border border-violet-550/20"
                        : "text-slate-300 hover:text-white hover:bg-slate-800/60 bg-slate-900/80 border border-slate-800"
                    }`}
                    title="Visualizar relatórios financeiros"
                  >
                    <BarChart3 className="h-4 w-4 text-violet-400" />
                    <span>Relatórios</span>
                  </button>
                )}

                {onCashRegisterClick && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!canOperateCaixa && onRequestAdminUnlock) {
                        onRequestAdminUnlock(() => onCashRegisterClick(), "Operação de caixa exige autorização do Administrador.");
                        return;
                      }
                      onCashRegisterClick();
                    }}
                    className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap border shadow-sm ${
                      isCashRegisterOpen
                        ? "bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border-emerald-500/35"
                        : "bg-red-500/20 hover:bg-red-500/30 text-red-300 border-red-500/35"
                    }`}
                    title={isCashRegisterOpen ? "Caixa Aberto (clique para fechar ou gerenciar)" : "Caixa Fechado (clique para abrir o caixa)"}
                  >
                    <Wallet className={`h-4 w-4 ${isCashRegisterOpen ? "text-emerald-400" : "text-red-400"}`} />
                    <span>{isCashRegisterOpen ? "Caixa Aberto" : "Caixa Fechado"}</span>
                  </button>
                )}
              </>
            )}
            
            {(!isAttendant || adminUnlocked) && (
              <>
                <button
                  onClick={() => handleTabClick("dashboard", "Acesso ao Painel de Transações liberado por padrão.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "dashboard"
                      ? "bg-gradient-to-r from-brand-cyan to-brand-cyan/80 text-white shadow-lg shadow-brand-cyan/25"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <LayoutDashboard className="h-4 w-4" />
                  <span>Painel</span>
                </button>

                <button
                  onClick={() => handleTabClick("gastos", "Acesso à área de Despesas de Empresa exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "gastos"
                      ? "bg-gradient-to-r from-red-500 to-red-650 text-white shadow-lg shadow-red-500/25 border border-red-550/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <TrendingDown className="h-4 w-4" />
                  <span className="flex items-center gap-1">
                    Despesas {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-red-400 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("gastosMeta", "Acesso ao Planejamento de Metas de Gastos exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "gastosMeta"
                      ? "bg-gradient-to-r from-brand-magenta to-indigo-650 text-white shadow-lg shadow-brand-magenta/25 border border-brand-magenta/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <Calculator className="h-4 w-4 text-brand-cyan" />
                  <span className="flex items-center gap-1">
                    Gastos & Meta {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-brand-magenta shrink-0 animate-pulse" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("produtos", "Acesso ao controle de estoque de Produtos exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "produtos"
                      ? "bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-lg shadow-emerald-500/25 border border-emerald-550/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <Boxes className="h-4 w-4 text-emerald-300" />
                  <span className="flex items-center gap-1">
                    Produtos {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-emerald-450 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("clientes", "Acesso ao Cadastro de Clientes exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "clientes"
                      ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg shadow-cyan-500/25 border border-cyan-550/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <Users className="h-4 w-4 text-cyan-300" />
                  <span className="flex items-center gap-1">
                    Clientes {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-cyan-455 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("suporte", "Acesso ao Suporte Técnico.")}
                  className={`relative flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "suporte"
                      ? "bg-gradient-to-r from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-500/25 border border-violet-550/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <Headphones className="h-4 w-4 text-violet-300" />
                  <span>Suporte</span>
                  {isGeneralAdmin && unansweredSupportCount > 0 && (
                    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[9px] font-black text-white animate-bounce shadow-md shadow-red-500/20">
                      {unansweredSupportCount}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => handleTabClick("relatorios", "Acesso aos Relatórios de Fechamento Financeiro exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "relatorios"
                      ? "bg-gradient-to-r from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-550/25 border border-violet-550/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <BarChart3 className="h-4 w-4" />
                  <span className="flex items-center gap-1">
                    Relatórios {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-violet-400 shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("company", "Acesso às Configurações da Empresa e Atendentes exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "company"
                      ? "bg-slate-800 text-white border border-slate-700 shadow-md"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <Building2 className="h-4 w-4 text-brand-magenta" />
                  <span className="flex items-center gap-1">
                    Empresa {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-brand-magenta shrink-0" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("atendentes", "Acesso ao painel e relatórios dos Atendentes exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "atendentes"
                      ? "bg-gradient-to-r from-cyan-600 via-teal-600 to-blue-600 text-white shadow-lg shadow-cyan-600/30 border border-cyan-400/30"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <UserCheck className="h-4 w-4 text-cyan-400" />
                  <span className="flex items-center gap-1">
                    Atendentes {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-cyan-400 shrink-0 font-bold" />}
                  </span>
                </button>

                <button
                  onClick={() => handleTabClick("usuarios", "Acesso ao controle de Usuários Administradores exige autorização do Administrador.")}
                  className={`flex-grow sm:flex-grow-0 flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-bold rounded-lg transition-all duration-200 cursor-pointer whitespace-nowrap ${
                    activeTab === "usuarios"
                      ? "bg-gradient-to-r from-teal-500 to-teal-700 text-white shadow-lg shadow-teal-500/25 border border-teal-500/20"
                      : "text-slate-400 hover:text-slate-105 hover:bg-slate-800/40"
                  }`}
                >
                  <Users className="h-4 w-4 text-brand-cyan" />
                  <span className="flex items-center gap-1">
                    Usuários {isAttendant && !adminUnlocked && <Lock className="h-2.5 w-2.5 text-brand-cyan shrink-0 font-bold" />}
                  </span>
                </button>
              </>
            )}
          </div>

          {/* User Account Details */}
          {currentUser && (
            <div className="flex flex-wrap items-center bg-slate-950/45 p-1 px-2.5 rounded-xl border border-slate-850 gap-3 shrink-0 self-stretch lg:self-auto justify-between lg:justify-end">
              <div className="flex items-center gap-2">
                <div className="h-6.5 w-6.5 rounded bg-brand-cyan/10 border border-brand-cyan/25 flex items-center justify-center text-brand-cyan font-semibold">
                  <UserIcon className="h-3.5 w-3.5" />
                </div>
                <div className="text-left leading-none">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <p className="text-[10px] font-bold text-slate-200">{currentUser.name}</p>
                    {isMasterUser ? (
                      <div className="flex items-center gap-1">
                        <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[8px] font-black font-sans uppercase bg-gradient-to-r from-amber-500/25 to-purple-500/25 text-amber-300 border border-amber-500/40 shadow-sm shadow-amber-500/20">
                          👑 MASTER ADMIN
                        </span>
                        <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[7px] font-mono font-bold uppercase bg-purple-950/60 text-purple-300 border border-purple-800/50">
                          master
                        </span>
                      </div>
                    ) : isAttendant ? (
                      <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[7px] font-black font-sans uppercase bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                        👤 Atendente
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-1.5 py-0.25 rounded text-[7px] font-black font-sans uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                        👑 Administrador
                      </span>
                    )}
                    {!isMasterUser && currentUser.status_assinatura !== "ativo" && (
                      <button 
                        type="button"
                        onClick={() => {
                          if (onOpenCheckout) {
                            onOpenCheckout();
                          } else {
                            alert("Para assinar ou renovar sua licença, acesse a aba Empresa ou fale com o suporte.");
                          }
                        }}
                        className="inline-flex items-center px-1.5 py-0.5 rounded text-[8px] font-extrabold font-sans uppercase bg-amber-500/15 text-amber-400 border border-amber-500/30 cursor-pointer hover:bg-amber-500/25 transition-colors animate-pulse" 
                        title="Clique aqui para ir para a página de pagamento e assinatura via Asaas."
                      >
                        Teste (Clique para Assinar)
                      </button>
                    )}
                  </div>
                  <p className="text-[8px] text-slate-500 font-mono mt-0.5">@{currentUser.username}</p>
                </div>
              </div>

              {/* Admin Unlock mode indicator */}
              {isAttendant && (
                <div>
                  {adminUnlocked ? (
                    <button
                      type="button"
                      onClick={onLockAdmin}
                      className="flex items-center gap-1 text-[8px] text-pink-400 bg-pink-950/45 border border-pink-900 px-2 py-0.5 rounded-full font-mono font-bold hover:bg-pink-900/40 cursor-pointer select-none"
                      title="Sessão autorizada por Administrador. Clique aqui para re-bloquear e voltar ao modo restrito."
                    >
                      <Fingerprint className="h-2 w-2 text-pink-450 animate-pulse" />
                      <span>🔑 ADMIN LIBERADO</span>
                    </button>
                  ) : (
                    <div 
                      className="flex items-center gap-1 text-[8px] text-slate-400 bg-slate-900 border border-slate-800 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                      title="Sessão restrita. Atividades de administrador exigem liberação por senha."
                    >
                      <Lock className="h-2 w-2 text-slate-500" />
                      <span>ATENDENTE</span>
                    </div>
                  )}
                </div>
              )}

              {/* SuperDB sync status indicator badge */}
              <div>
                {isSuperDbConfigured() ? (
                  <div 
                    className="flex items-center gap-1 text-[8px] text-emerald-400 bg-emerald-950/35 border border-emerald-900/40 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                    title="Conectado à nuvem SuperDB em tempo real."
                  >
                    <Cloud className="h-2 w-2 text-emerald-400" />
                    <span>NUVEM</span>
                  </div>
                ) : (
                  <div 
                    className="flex items-center gap-1 text-[8px] text-slate-400 bg-slate-900/60 border border-slate-800 px-2 py-0.5 rounded-full font-mono font-bold select-none cursor-help"
                    title="Utilizando armazenamento local temporário. Configure chaves SuperDB para ativar a nuvem."
                  >
                    <CloudOff className="h-2 w-2 text-slate-505" />
                    <span>OFFLINE</span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleFullscreen}
                className={`p-2 rounded-xl active:scale-95 transition-all cursor-pointer border shadow-sm ${
                  isFullscreen
                    ? "bg-brand-cyan/20 text-brand-cyan border-brand-cyan/40"
                    : "text-slate-400 hover:text-brand-cyan hover:bg-brand-cyan/10 border-transparent hover:border-brand-cyan/20"
                }`}
                title={isFullscreen ? "Sair do Modo Tela Cheia (Esc)" : "Ativar Modo Tela Cheia (Full Screen)"}
              >
                {isFullscreen ? (
                  <Minimize className="h-4.5 w-4.5" />
                ) : (
                  <Maximize className="h-4.5 w-4.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="p-2 rounded-xl text-slate-400 hover:text-amber-400 hover:bg-amber-500/10 active:scale-95 transition-all cursor-pointer border border-transparent hover:border-amber-500/20 shadow-sm"
                title={theme === "dark" ? "Alternar para Modo Claro" : "Alternar para Modo Escuro"}
              >
                {theme === "dark" ? (
                  <Sun className="h-4.5 w-4.5" />
                ) : (
                  <Moon className="h-4.5 w-4.5" />
                )}
              </button>

              {onLogout && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onLogout();
                  }}
                  className="p-2 rounded-xl text-slate-400 hover:text-red-400 hover:bg-red-500/10 active:scale-95 transition-all cursor-pointer border border-transparent hover:border-red-500/20 shadow-sm"
                  title="Sair da Conta"
                >
                  <LogOut className="h-4.5 w-4.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* ROW 3: Real-time Telemetry Widgets (Reminders, Goals, Deliveries, Actions) aligned horizontally */}
        <div className="flex flex-wrap items-center justify-start lg:justify-end gap-1.5 md:gap-2 bg-slate-950/20 p-1.5 md:p-2 rounded-xl md:rounded-2xl border border-slate-850/45 w-full">
          {/* Real-time "Meus Lembretes" Animated & Clickable Panel - ONLY APPEARS IF CONFIGURED AND LOGGED IN */}
          {currentUser && pendingReminders.length > 0 && (
            <div className="relative group shrink-0 max-w-full">
              <button
                type="button"
                onClick={() => setIsCalendarOpen(true)}
                className={`p-1.5 px-2.5 md:px-3 border rounded-xl flex items-center justify-between gap-2 md:gap-3 text-left transition-all duration-300 hover:scale-[1.02] cursor-pointer select-none h-8 md:h-9 max-w-full md:max-w-[350px] ${
                  isCalendarOpen
                    ? "border-brand-magenta/80 bg-slate-900/90 shadow-[0_0_15px_rgba(236,72,153,0.25)] text-slate-100"
                    : "border-brand-magenta/30 bg-brand-magenta/5 text-slate-200 hover:border-brand-magenta/60 shadow-[0_0_8px_rgba(236,72,153,0.1)]"
                }`}
                title="Clique para abrir o Calendário de Lembretes"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div className="relative flex items-center justify-center shrink-0">
                    <Bell className="h-4 w-4 text-brand-magenta shrink-0 animate-pulse" />
                  </div>
                  <div className="flex flex-col min-w-0 leading-none">
                    <span className="text-[9px] uppercase tracking-wider text-slate-350 font-black flex items-center gap-1">
                      Meus Lembretes
                    </span>
                    <span className="text-[8.5px] text-brand-magenta font-bold mt-0.5 truncate max-w-[120px] sm:max-w-[180px]">
                      {pendingReminders[0].title}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 ml-1">
                  <span className="bg-brand-magenta/25 text-brand-magenta text-[8px] font-mono font-black px-1 rounded border border-brand-magenta/40 shrink-0">
                    {pendingReminders.length}
                  </span>
                  <span className="text-slate-700 text-[10px] shrink-0">|</span>
                  <span className="text-[10px] text-brand-magenta font-black group-hover:scale-105 transition-all text-xs uppercase tracking-wider shrink-0">
                    Agenda
                  </span>
                </div>
              </button>

              {/* Hover Dropdown / Tooltip showing active reminder titles */}
              <div className="absolute right-0 top-full mt-2 w-80 bg-slate-950 border border-slate-800 rounded-2xl p-3 shadow-[0_10px_30px_rgba(0,0,0,0.5)] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none group-hover:pointer-events-auto font-sans">
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2">
                  <span className="text-[10px] font-black uppercase text-brand-magenta tracking-widest">
                    🔔 Lembretes Agendados ({pendingReminders.length})
                  </span>
                  <span className="text-[8px] bg-brand-magenta/15 text-brand-magenta font-mono font-bold px-1.5 py-0.5 rounded border border-brand-magenta/20 uppercase">
                    Ativos
                  </span>
                </div>
                
                <div className="space-y-2 max-h-56 overflow-y-auto custom-scrollbar pr-1">
                  {(Array.isArray(pendingReminders) ? pendingReminders : []).slice(0, 5).map((rem) => (
                    <div key={rem.id} className="p-2.5 rounded-xl bg-slate-900 border border-slate-850 hover:border-slate-800 transition-all space-y-1">
                      <p className="text-xs font-bold text-slate-200 break-words leading-tight">
                        {rem.title}
                      </p>
                      <div className="flex items-center gap-1.5 text-[8px] font-mono text-slate-450">
                        <span className="text-brand-magenta font-semibold">{formatReminderSchedule(rem)}</span>
                      </div>
                    </div>
                  ))}
                  {pendingReminders.length > 5 && (
                    <p className="text-[9px] text-center text-brand-magenta font-black uppercase pt-1 tracking-wider animate-pulse">
                      + {pendingReminders.length - 5} outros na agenda • Clique para ver todos
                    </p>
                  )}
                </div>
                
                <div className="mt-2.5 pt-2 border-t border-slate-850/60 text-center">
                  <span className="text-[9px] text-slate-400 font-bold block">
                    💡 Clique no botão para abrir o calendário completo
                  </span>
                </div>
              </div>

              <RemindersCalendarModal
                isOpen={isCalendarOpen}
                onClose={() => setIsCalendarOpen(false)}
              />
            </div>
          )}

          {/* Real-time "Falta para Meta" Square Card directly below the clock */}
          {(!isAttendant || adminUnlocked) && dailyMetaGoal > 0 && (
            <div className={`p-1.5 px-3 rounded-xl border flex flex-col justify-center text-center select-none duration-300 transition-all shrink-0 h-9 ${
              isGoalReached
                ? "border-emerald-500/30 bg-emerald-950/20 text-emerald-400"
                : isNearGoal
                  ? "border-sky-500/30 bg-sky-950/20 text-sky-450 shadow-[0_0_12px_rgba(14,165,233,0.15)]"
                  : "border-amber-500/20 bg-amber-950/10 text-amber-500"
            }`}>
              <div className="flex items-center justify-between gap-3 text-left leading-none">
                <div className="flex items-center gap-1">
                  <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
                    {!isGoalReached && !isNearGoal && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-60" />
                    )}
                    {isNearGoal && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-80" />
                    )}
                    {isGoalReached && (
                      <span className="animate-pulse absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-35" />
                    )}
                    <Fingerprint className={`h-3 w-3 shrink-0 ${
                      isGoalReached 
                        ? "text-emerald-400" 
                        : isNearGoal 
                          ? "text-sky-450 animate-pulse scale-105" 
                          : "text-amber-500 animate-pulse"
                    }`} />
                  </span>
                  
                  <span className="text-[9px] uppercase tracking-wider text-slate-450 font-bold">
                    {isGoalReached 
                      ? "Passou da Meta!" 
                      : isNearGoal 
                        ? "Falta pouco!" 
                        : "Falta Meta"}
                  </span>
                </div>
                <span className={`text-[8px] font-mono font-bold px-1 py-0.2 rounded shrink-0 ${
                  isGoalReached 
                    ? "bg-emerald-500/15 text-emerald-400" 
                    : isNearGoal 
                      ? "bg-sky-500/15 text-sky-450" 
                      : "bg-amber-500/15 text-amber-500"
                }`}>
                  {Math.round(progressPercent)}%
                </span>
              </div>
              
              <div className="mt-0.5 text-left font-mono font-bold text-slate-100 flex items-center justify-between gap-4 leading-none">
                {hideMetaValues ? (
                  <span className="text-slate-500 tracking-widest text-[9px]">R$ ••••••</span>
                ) : (
                  <span className={`text-[11px] font-black tracking-tight shrink-0 ${isGoalReached ? "text-emerald-400" : isNearGoal ? "text-sky-355 font-black" : "text-amber-405 font-bold"}`}>
                    {isGoalReached ? (
                      `+ R$ ${(todayNetProfitLive - dailyMetaGoal).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    ) : (
                      `R$ ${targetMissingValue.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    )}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Real-time "Materiais para entregar hoje" clickable */}
          {onDeliveriesClick && (
            <button
              type="button"
              onClick={() => {
                if (!isCashRegisterOpen) {
                  onCashRegisterClick?.();
                  return;
                }
                onDeliveriesClick();
              }}
              className={`p-1.5 px-3 border rounded-xl flex items-center justify-between gap-2.5 text-left transition-all duration-200 hover:scale-[1.02] cursor-pointer shrink-0 h-9 ${
                todaysDeliveriesCount > 0
                  ? "bg-brand-cyan/15 hover:bg-brand-cyan/25 border-brand-cyan/50 text-brand-cyan shadow-[0_0_12px_rgba(34,211,238,0.15)] animate-pulse hover:animate-none"
                  : "bg-slate-900/50 hover:bg-slate-900/90 border-slate-800 text-slate-400"
              }`}
              title="Clique para ver os clientes e materiais com entrega agendada para hoje"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Package className={`h-3.5 w-3.5 shrink-0 ${todaysDeliveriesCount > 0 ? "text-brand-cyan" : "text-slate-400"}`} />
                <div className="flex flex-col min-w-0 leading-none">
                  <span className="text-[9px] uppercase tracking-wider text-slate-200 font-black">
                    Materiais de Hoje
                  </span>
                  <span className={`text-[8px] font-bold mt-0.5 whitespace-nowrap overflow-hidden text-ellipsis ${todaysDeliveriesCount > 0 ? "text-brand-cyan font-black" : "text-slate-400"}`}>
                    {todaysDeliveriesCount > 0 
                      ? `${todaysDeliveriesCount} para entregar` 
                      : "Tudo entregue hoje"}
                  </span>
                </div>
              </div>
            </button>
          )}

          {/* RELOCATED ACTIONS ON HEADER ROW */}
          
          {/* 1. Localizar Cliente Button */}
          {onLocateClientClick && (
            <button
              type="button"
              onClick={() => {
                if (!isCashRegisterOpen) {
                  onCashRegisterClick?.();
                  return;
                }
                onLocateClientClick();
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 active:scale-95 transition-all duration-200 cursor-pointer shadow-md border border-cyan-400/20 shrink-0 h-9"
              title="Buscar Cliente & Histórico de Pedidos"
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span>Buscar Cliente & Pedidos</span>
            </button>
          )}

          {/* 1.5 Fila de Artes Button */}
          {onArtQueueClick && (
            <button
              type="button"
              onClick={onArtQueueClick}
              className="px-3 py-1.5 bg-slate-900/75 hover:bg-slate-900 rounded-xl border border-rose-500/35 hover:border-rose-400/60 flex items-center gap-2 text-slate-100 transition-colors cursor-pointer text-xs font-bold shrink-0 h-9 whitespace-nowrap"
              title="Abrir Fila de Artes & Lembretes"
            >
              <Palette className="h-4 w-4 text-rose-400 shrink-0" />
              <span>Fila de Artes</span>
              <span
                className={`min-w-[20px] h-5 px-1.5 rounded-md font-mono tabular-nums font-black text-[11px] flex items-center justify-center shrink-0 ${
                  artQueueCount > 0
                    ? "bg-red-600 text-white shadow-sm"
                    : "bg-red-600/20 text-red-300 border border-red-500/35"
                }`}
              >
                {artQueueCount}
              </span>
            </button>
          )}

          {/* 2. Retiradas Button */}
          {pendingSalesCount > 0 && onRetiradasClick && (
            <button
              type="button"
              onClick={() => {
                if (!isCashRegisterOpen) {
                  onCashRegisterClick?.();
                  return;
                }
                onRetiradasClick();
              }}
              className="px-3 py-1.5 bg-yellow-500/10 hover:bg-yellow-500/15 rounded-xl border border-yellow-500/20 flex items-center gap-1.5 text-yellow-500 transition-all cursor-pointer text-xs font-bold shrink-0 h-9"
              title="Vendas com retirada pendente ou saldo a receber"
            >
              <ShieldAlert className="h-4 w-4 text-yellow-500 shrink-0" />
              <span>Retiradas:</span>
              <span className="text-white font-mono font-black shrink-0 bg-yellow-550/20 px-1 rounded">
                {pendingSalesCount}
              </span>
            </button>
          )}

          {/* 3. Metas da Semana Button */}
          {(!isAttendant || adminUnlocked) && onMetasSemanaClick && (
            <button
              type="button"
              onClick={() => {
                if (!isCashRegisterOpen) {
                  onCashRegisterClick?.();
                  return;
                }
                onMetasSemanaClick();
              }}
              className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/15 rounded-xl border border-emerald-500/20 flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300 transition-all cursor-pointer text-xs font-bold shrink-0 h-9"
              title="Ver Metas da Semana"
            >
              <Trophy className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>Metas da Semana</span>
            </button>
          )}

          {/* 4. Caixa Aberto / Caixa Fechado Button */}
          {onCashRegisterClick && (
            <button
              type="button"
              onClick={onCashRegisterClick}
              className={`px-3 py-1.5 rounded-xl border flex items-center gap-1.5 transition-all cursor-pointer text-xs font-bold shrink-0 h-9 ${
                isCashRegisterOpen
                  ? "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/35 text-emerald-400 shadow-sm shadow-emerald-500/10"
                  : "bg-red-500/15 hover:bg-red-500/25 border-red-500/35 text-red-400"
              }`}
              title={isCashRegisterOpen ? "Caixa Aberto (clique para gerenciar/fechar)" : "Caixa Fechado (clique para abrir o caixa)"}
            >
              <Wallet className="h-4 w-4 shrink-0" />
              <span>{isCashRegisterOpen ? "Caixa Aberto" : "Caixa Fechado"}</span>
            </button>
          )}

          {/* 5. NEW: Calculadora Button */}
          <button
            type="button"
            onClick={() => setIsCalculatorOpen(true)}
            className="px-3 py-1.5 bg-slate-900/50 hover:bg-slate-900/90 border border-brand-cyan/25 hover:border-brand-cyan/60 rounded-xl flex items-center justify-center gap-1.5 text-brand-cyan hover:text-brand-cyan-light transition-all cursor-pointer text-xs font-bold shrink-0 h-9"
            title="Abrir Calculadora Rápida"
          >
            <Calculator className="h-4 w-4 text-brand-cyan shrink-0" />
            <span>Calculadora</span>
          </button>
        </div>

        {/* Modal Declarations */}
        <CalculatorModal
          isOpen={isCalculatorOpen}
          onClose={() => setIsCalculatorOpen(false)}
        />
      </div>
    </header>
  );
}
