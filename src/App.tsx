import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import confetti from "canvas-confetti";
import ReactMarkdown from "react-markdown";
import { Header } from "./components/Header";
import { StandbyScreen } from "./components/StandbyScreen";
import { ClosedRegisterGate } from "./components/ClosedRegisterGate";
import { AdminUnlockModal } from "./components/AdminUnlockModal";
import { MetricsCards } from "./components/MetricsCards";
import { SaleForm, clearNovaVendaDraftStorage } from "./components/SaleForm";
import { SalesHistory } from "./components/SalesHistory";
import { DashboardCharts } from "./components/DashboardCharts";
import { PendingSalesModal } from "./components/PendingSalesModal";
import { ClientSearchModal } from "./components/ClientSearchModal";
import { ArtQueueModal, playArtReminderChime } from "./components/ArtQueueModal";
import { GoalCelebrationModal } from "./components/GoalCelebrationModal";
import { MonthlyBill } from "./components/MonthlyExpensesMeta";
import { MonthlyBillAlertsBanner, MonthlyBillPayModal } from "./components/MonthlyBillAlertsAndPayModal";
import {
  fetchMonthlyBillsFromSuperDb,
  getActiveAlertBills,
  getCurrentMonthKey,
  getDismissedBillAlertIdsStorageKey,
  mapDbRowToMonthlyBill,
  saveMonthlyBillToSuperDb,
} from "./utils/monthlyBills";
import { CalculatorModal, FloatingCalculatorWidget } from "./components/CalculatorModal";
import { QuickAreaCalculatorModal } from "./components/QuickAreaCalculatorModal";
import { FullscreenModuleShell } from "./components/FullscreenModuleShell";
import { ActiveSessionsPill } from "./components/ActiveSessionsPill";
import { GlobalToastContainer } from "./components/GlobalToastContainer";
import {
  emitGlobalToast,
  playFeedbackSound,
  setSoundEffectsEnabled,
  subscribeGlobalToast,
  subscribeSoundPreference,
  type GlobalToastItem,
  type GlobalToastOptions,
  type RawToastType,
} from "./utils/globalFeedback";

const CompanySettings = React.lazy(() => import("./components/CompanySettings").then(m => ({ default: m.CompanySettings })));
const ExpensesManager = React.lazy(() => import("./components/ExpensesManager").then(m => ({ default: m.ExpensesManager })));
const UsersManager = React.lazy(() => import("./components/UsersManager").then(m => ({ default: m.UsersManager })));
const FinancialReports = React.lazy(() => import("./components/FinancialReports").then(m => ({ default: m.FinancialReports })));
const ProductCatalogManager = React.lazy(() => import("./components/ProductCatalogManager").then(m => ({ default: m.ProductCatalogManager })));
const ClientesManager = React.lazy(() => import("./components/ClientesManager").then(m => ({ default: m.ClientesManager })));
const MonthlyExpensesMeta = React.lazy(() => import("./components/MonthlyExpensesMeta").then(m => ({ default: m.MonthlyExpensesMeta })));
const SupportPanel = React.lazy(() => import("./components/SupportPanel").then(m => ({ default: m.SupportPanel })));
const AttendantsManager = React.lazy(() => import("./components/AttendantsManager").then(m => ({ default: m.AttendantsManager })));
const AdminPanel = React.lazy(() => import("./components/AdminPanel").then(m => ({ default: m.AdminPanel })));
const OrcamentoView = React.lazy(() => import("./components/OrcamentoView").then(m => ({ default: m.OrcamentoView })));
const PapelariaPdvView = React.lazy(() => import("./components/PapelariaPdvView").then(m => ({ default: m.PapelariaPdvView })));
const CelularAssistenciaView = React.lazy(() => import("./components/CelularAssistenciaView").then(m => ({ default: m.CelularAssistenciaView })));

const LazyLoader = () => (
  <div className="flex flex-col items-center justify-center min-h-[400px] w-full p-8 rounded-2xl bg-slate-900/40 border border-slate-850/60 animate-fade-in">
    <div className="relative flex items-center justify-center">
      <div className="w-12 h-12 rounded-full border-4 border-slate-800 border-t-brand-magenta animate-spin"></div>
      <div className="absolute inset-0 w-12 h-12 rounded-full border border-brand-cyan/20 animate-pulse"></div>
    </div>
    <p className="mt-4 text-xs font-mono font-bold uppercase tracking-widest text-slate-400 animate-pulse">
      Carregando Painel...
    </p>
  </div>
);
import { Sale, CompanyProfile, Expense, User, CatalogProduct, BusinessSegment, getSaleOrderDate, getSaleOperationCost, getSaleTotalCost, getSaleRevenueOnDate, calculateSaleRealProfitOnDate, doesSaleMatchPeriod, doesSaleCostMatchPeriod, resolveCompanyModules, inferSaleSegment, normalizeBusinessSegment, CustomReminder, CashRegisterState, CashRegisterSession, isQuickSaleClient, isPendingRetiradaOrBaixa, isCelularOsSale, DeletionAuditRecord, BusinessHours, ArtQueueItem, ArtQueueStatus, getTodayBrasiliaYMD, parseLocalDateStr } from "./types";
import { dedupeById } from "./utils/dedupe";
import { isPerfLiteDevice } from "./utils/perfMode";
import {
  markCurrentSessionLoggedOut,
  markFreshLoginStarted,
  REMOTE_LOGOUT_NOTICE,
  upsertCurrentSessionHeartbeat,
} from "./utils/activeSessions";
import { hasPendingWrites, mergeRecordsByIdLatest } from "./utils/atomicSync";
import {
  computeConsolidatedFinancials,
  computeGoalForYmd,
  computeGoalSumForRange,
  createSegmentMatcherForSale,
  createSegmentMatcherForExpense,
  getLocalDateFromISO as getFinancialLocalDate,
  shiftYmd as shiftFinancialYmd,
  countDaysInclusive as countFinancialDaysInclusive,
} from "./utils/financialMetrics";
import { setProductSegmentInCache, setExpenseSegmentInCache } from "./utils/segmentStorage";
import { loadProductMetaMap, saveProductMetaMap } from "./utils/productCategories";
import { getLocalDeletionAuditRecords, saveLocalDeletionAuditRecord, clearLocalDeletionAuditRecords, fetchDeletionAuditFromSuperDB } from "./utils/deletionAudit";
import { writeToSalesWal, updateSalesWalEntryStatus, flushSalesWalQueue, getPendingWalCount, removeSalesWalEntry } from "./utils/salesWal";
import {
  enqueueOfflineSync,
  flushOfflineSyncQueue,
  getOfflineSyncCount,
  isBrowserOnline,
  isLikelyNetworkError,
  loadOfflineMirror,
  saveOfflineMirror,
  subscribeOfflineQueue,
} from "./utils/offlineSyncQueue";
import { extractSettingsFromBusinessHours } from "./utils/companySettingsSerializer";
import {
  DAILY_BACKUP_DISMISSED_DATE_KEY,
  DAILY_BACKUP_LAST_DATE_KEY,
  DAILY_BACKUP_SNOOZE_UNTIL_KEY,
  getEffectiveDailyBackupTime,
  getTodayLocalDateStr,
  runDailyAutoBackup,
} from "./utils/dailyBackup";
import {
  DEFAULT_TODAY_DELIVERY_MESSAGE,
  formatNotificationTemplate,
  calculateDaysLate,
  normalizeDateToYmd,
} from "./utils/notificationTemplates";
import {
  OverduePickupsModal,
} from "./components/SequentialNotificationModals";
import {
  resolveUserBackgroundUrl,
} from "./utils/backgroundPreferences";
import { AuthScreen } from "./components/AuthScreen";
import { AdminMensalistas } from "./components/AdminMensalistas";
import { Sparkles, DollarSign, Building2, ShieldAlert, ShieldCheck, TrendingDown, RefreshCw, X, Trophy, CheckCircle, Info, AlertTriangle, Trash2, Bell, Volume2, VolumeX, Package, MapPin, Calendar, Clock, Check, Gift, Fingerprint, Eye, EyeOff, Phone, Wallet, Search, UserCheck, Sunset, BellRing, Moon, Rocket, MessageCircle, LogOut, Database, Download, Ruler, PartyPopper, Music, Pencil, Printer, Smartphone, LayoutDashboard, Boxes, Users, BarChart3, Headphones, Coffee, Monitor, Calculator, ClipboardList, Zap, ShoppingCart } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { WeeklyGoalModal } from "./components/WeeklyGoalModal";
import { TrialCountdown } from "./components/TrialCountdown";
import { WelcomeModal } from "./components/WelcomeModal";
import { CashRegisterModal } from "./components/CashRegisterModal";
import { SavedOrcamentosModal, type BudgetAuthorizationPayload } from "./components/SavedOrcamentosModal";
import {
  buildOrcamentoSaleTransfer,
  SavedOrcamento,
  convertSavedOrcamentoToSale,
} from "./utils/orcamentoHelpers";
import {
  isSuperDbConfigured,
  getSuperdb,
  dbGetCompanyProfile,
  dbSaveCompanyProfile,
  dbGetSales,
  dbSaveSale,
  dbDeleteSale,
  dbDeleteSaleDetailed,
  dbGetExpenses,
  dbSaveExpense,
  dbDeleteExpense,
  dbGetGoals,
  dbSaveGoals,
  dbSignOut,
  dbVerifyUserSession,
  dbLoadSessionUser,
  dbUpdateProductStock,
  dbGetCashRegister,
  dbSaveCashRegister,
  dbCheckGlobalCashRegister,
  dbOpenGlobalCashRegister,
  dbCloseGlobalCashRegister,
  dbUpsertCaixaStatus,
  markCashRegisterJustClosed,
  clearCashRegisterCloseCooldown,
  isCashRegisterInCloseCooldown,
  markCashRegisterJustOpened,
  clearCashRegisterOpenCooldown,
  isCashRegisterInOpenCooldown,
  recordLastCashActionTimestamp,
  getLastCashActionTimestamp,
  getCaixaRowTimestampMs,
  pickNewestCaixaStatusRow,
  dbGetClientes,
  dbSaveCliente,
  dbDeleteCliente,
  dbGetCatalogProducts,
  dbSaveCatalogProduct,
  dbDeleteCatalogProduct,
  dbUpdateSubscriptionStatus,
  isCashSessionActiveOrOpen,
  isCashSessionExplicitlyClosed,
  dbPublishSystemStructure,
  dbGetSystemConfig,
  runPublicSelectWithColumnFallback,
  downloadSystemBackupFile,
  clearAllTenantBrowserCache,
  clearTenantIndexedDbCache,
  resolveCompanyId,
  isValidTenantToken,
  isMissingColumnError,
  getCurrentUserFromStorage,
  dbGetArtQueue,
  dbSaveArtQueueItem,
  dbUpdateArtQueueItem,
  dbDeleteArtQueueItem,
  getLocalArtQueueCache,
  sortArtQueueItems,
  dbMigrateLegacyOrcamentosFromBrowser,
  dbGetOrcamentos,
  dbSaveOrcamento,
  dbDeleteOrcamento,
  dbGetLembretes,
  dbMarkLembreteDisparado,
  type SuperDbLembrete,
  type CompanySubscriptionSnapshot,
} from "./superdb";
import { subscribeRealtime, broadcastRealtime, realtimeManager } from "./realtime";
import {
  AnimatedNotificationBanner,
  type AnimatedBannerItem,
} from "./components/AnimatedNotificationBanner";
import { SubscriptionScreen } from "./components/SubscriptionScreen";
import { evaluateCompanySubscriptionAccess } from "./utils/subscriptionAccess";
import {
  sendPwaNotification,
  playReminderNotificationSound,
  playGoalCelebrationMelody,
} from "./utils/pwaNotifications";
import { fetchAllSupportMessagesForMaster } from "./utils/supportMessagesDb";

const getTenantProductsStorageKey = (companyId?: string | null): string => {
  const clean = String(companyId || "").trim();
  return isValidTenantToken(clean) ? `NUCLEO_PRODUCTS_${clean}` : "";
};

const syncTenantProductsCache = (companyId: string | null | undefined, list: CatalogProduct[]): void => {
  const key = getTenantProductsStorageKey(companyId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(list));
    localStorage.removeItem("NUCLEO_PRODUCTS");
  } catch {}
};

const hasMatchingTenantLocalCache = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    const u = getCurrentUserFromStorage();
    if (!u || !u.id) return false;
    const expectedCompanyId = resolveCompanyId(u);
    if (!isValidTenantToken(expectedCompanyId)) return false;
    const activeCompanyId = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
    const activeUserId = localStorage.getItem("NUCLEO_ACTIVE_USER_ID");
    return activeCompanyId === expectedCompanyId && activeUserId === String(u.id).trim();
  } catch {
    return false;
  }
};

export function parseBrazilianValue(val: string): number {
  let cleaned = val.trim();
  if (!cleaned) return 0;
  
  // Remove currency symbols if present
  cleaned = cleaned.replace(/R\$\s?/gi, "");

  // If it contains both dots and commas (e.g. 1.289.308,50 or 1.500,00)
  if (cleaned.includes(".") && cleaned.includes(",")) {
    if (cleaned.indexOf(".") < cleaned.indexOf(",")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    // Only comma (e.g. 1500,50)
    cleaned = cleaned.replace(",", ".");
  } else if (cleaned.includes(".")) {
    // Only dots (e.g. 289.308 or 1.500)
    const parts = cleaned.split(".");
    const lastPart = parts[parts.length - 1];
    if (lastPart.length === 3) {
      cleaned = cleaned.replace(/\./g, "");
    }
  }
  
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

export const cleanDefaultCompanyProfile: CompanyProfile = {
  tradingName: "",
  phone: "",
  cep: "",
  address: "",
  number: "",
  neighborhood: "",
  city: "",
  state: "",
  cnpjCpf: "",
  logo: null,
  pixKey: "",
  openingTime: "08:00",
  closingTime: "18:00",
  autoCloseRegisterEnabled: false,
  autoBackupDownloadEnabled: true,
  dailyAutoBackupEnabled: false,
  dailyAutoBackupMode: "auto_save_and_download",
  dailyAutoBackupTime: "18:00",
  dailyAutoBackupUseClosingTime: true,
  goalsReminderEnabled: false,
  goalsReminderTime: "09:00",
  cashClosingReminderEnabled: false,
  enableGrafica: true,
  enable_grafica: true,
  enablePapelaria: false,
  enable_papelaria: false,
  enableCelular: false,
  enable_celular: false,
};

export const getLocalDateFromISO = (isoStr: string): string => parseLocalDateStr(isoStr);

export const getLocalDateFormatFromISO = (isoStr: string): string => {
  const ymd = getLocalDateFromISO(isoStr);
  if (!ymd) return "";
  const parts = ymd.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return ymd;
};

export const isValidUUID = (id?: string | null): boolean => {
  return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
};

export const generateUUID = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const isDateInSession = (dateStr: string, session: any): boolean => {
  if (!session) return false;
  if (!dateStr) return false;
  
  // Calendar day check fallback: if it's the same local calendar day as the session's opening day
  const cleanDate = getLocalDateFromISO(dateStr);
  const startLocalDate = getLocalDateFromISO(session.dataAbertura);
  const endLocalDate = getLocalDateFromISO(session.dataFechamento || new Date().toISOString());
  
  if (cleanDate === startLocalDate) {
    return true;
  }

  const openTime = new Date(session.dataAbertura).getTime();
  const closeTime = session.dataFechamento ? new Date(session.dataFechamento).getTime() : Date.now();
  
  // Check if dateStr contains hours/time (is a full ISO or timestamp)
  const isFullISO = dateStr.includes("T") || (dateStr.includes("-") && dateStr.includes(":"));
  if (isFullISO) {
    try {
      const t = new Date(dateStr).getTime();
      if (!isNaN(t)) {
        if (t >= openTime && t <= (closeTime + 2000)) {
          return true;
        }
      }
    } catch (e) {}
  }
  
  return cleanDate >= startLocalDate && cleanDate <= endLocalDate;
};

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem("NUCLEO_CURRENT_USER");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (!parsed || typeof parsed.id !== "string" || !parsed.id.trim() || parsed.id.trim() === "master-admin-impacto") {
          localStorage.removeItem("NUCLEO_CURRENT_USER");
          return null;
        }
        const isMaster = parsed?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";
        if (isMaster) {
          return {
            ...parsed,
            role: "master",
            cargo: "master",
            is_admin: true,
            status: "ativo",
            status_sistema: "ativo",
            status_assinatura: "ativo"
          };
        }
        return parsed;
      }
      return null;
    } catch (err) {
      console.warn("NUCLEO_CURRENT_USER parse failed", err);
      return null;
    }
  });

  const isMasterUser =
    currentUser?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";

  // Subscription & 15-day Trial logic
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [showSubscriptionModal, setShowSubscriptionModal] = useState(false);
  const [checkoutInitialMethod, setCheckoutInitialMethod] = useState<"pix" | "card" | null>(null);
  const [showExitBackupModal, setShowExitBackupModal] = useState(false);
  const [exportingOnExit, setExportingOnExit] = useState(false);
  const [showDailyBackupPrompt, setShowDailyBackupPrompt] = useState(false);
  const [dailyBackupPromptMode, setDailyBackupPromptMode] = useState<"notify_only" | "local_saved">("notify_only");
  const [runningDailyBackupAction, setRunningDailyBackupAction] = useState(false);
  const dailyBackupRunningRef = useRef(false);

  const [isSavingCompanyProfile, setIsSavingCompanyProfile] = useState(false);

  const trialDaysRemaining = useMemo(() => {
    if (!currentUser) return 15;
    const isUserAdmin = 
      currentUser.role === "admin" || 
      currentUser.role === "administrador" || 
      currentUser.is_admin === true || 
      currentUser.email === "sistemavendaadm@gmail.com" || 
      currentUser.email === "sistemadevendaadm@gmail.com" || 
      currentUser.email === "vendas.impactodigital2@gmail.com" ||
      !currentUser.owner_id ||
      currentUser.owner_id === currentUser.id;
      
    if (isUserAdmin || isMasterUser) return 15;

    if (!currentUser.created_at) return 15;
    try {
      const createdDate = new Date(currentUser.created_at);
      const currentDate = new Date();
      const diffTime = currentDate.getTime() - createdDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      return Math.max(0, 15 - diffDays);
    } catch {
      return 15;
    }
  }, [currentUser]);

  const handleSubscribeNow = async () => {
    if (!currentUser) return;
    setIsSubscribing(true);
    try {
      const success = await dbUpdateSubscriptionStatus(currentUser.id, "ativo");
      if (success) {
        const updated = { ...currentUser, status_assinatura: "ativo" };
        setCurrentUser(updated);
        localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updated));
        
        playGoalBeep();
        try {
          confetti({
            particleCount: 150,
            spread: 80,
            origin: { y: 0.6 }
          });
        } catch {}
        addToast("🎉 Assinatura de R$ 25,00/mês ativada com sucesso! Obrigado pelo apoio!", "success");
      } else {
        addToast("Falha ao ativar assinatura. Verifique sua conexão.", "error");
      }
    } catch (err) {
      console.error("Error activating subscription:", err);
      addToast("Erro ao processar assinatura.", "error");
    } finally {
      setIsSubscribing(false);
    }
  };

  // Admin Unlock States
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem("NUCLEO_ADMIN_UNLOCKED") === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem("NUCLEO_ADMIN_UNLOCKED", String(adminUnlocked));
    } catch (e) {}
  }, [adminUnlocked]);

  const [adminUnlockOpen, setAdminUnlockOpen] = useState(false);
  const [adminUnlockSuccessCallback, setAdminUnlockSuccessCallback] = useState<{ fn: () => void } | null>(null);
  const [adminUnlockMessage, setAdminUnlockMessage] = useState("");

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

  const requestAdminUnlock = (callback: () => void, message?: string) => {
    if (!isAttendant || adminUnlocked) {
      callback();
      return;
    }
    setAdminUnlockSuccessCallback({ fn: callback });
    setAdminUnlockMessage(message || "Esta operação ou área exige autorização do Administrador.");
    setAdminUnlockOpen(true);
  };

  const handleAdminUnlockSuccess = () => {
    setAdminUnlocked(true);
    if (adminUnlockSuccessCallback?.fn) {
      adminUnlockSuccessCallback.fn();
    }
    setAdminUnlockSuccessCallback(null);
  };

  // Routing hook for /admin/mensalistas
  const [isAdminPath, setIsAdminPath] = useState(() => {
    return window.location.pathname === "/admin/mensalistas";
  });

  useEffect(() => {
    const handleLocationChange = () => {
      setIsAdminPath(window.location.pathname === "/admin/mensalistas");
    };
    window.addEventListener("popstate", handleLocationChange);
    
    // Override pushState and replaceState to catch programmatical routing changes
    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;
    
    window.history.pushState = function(...args) {
      originalPushState.apply(this, args);
      handleLocationChange();
    };
    window.history.replaceState = function(...args) {
      originalReplaceState.apply(this, args);
      handleLocationChange();
    };
    
    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
    };
  }, []);

  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Prompt before leaving only when there are unsaved changes
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const msg = "Você possui alterações não salvas. Deseja realmente sair?";
      e.preventDefault();
      e.returnValue = msg;
      return msg;
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  // Periodic interval status check to detect subscription updates in background
  React.useEffect(() => {
    if (!currentUser?.id) return;

    const interval = setInterval(async () => {
      try {
        const client = getSuperdb();
        if (!client) return;

        const { data, error } = await runPublicSelectWithColumnFallback(
          'users',
          (cols) => client.from('users').select(cols).eq('id', currentUser.id).maybeSingle(),
          ['id', 'status', 'status_assinatura']
        );

        if (error || !data) return;

        if (data) {
          const dbStatus = (data.status || data.status_assinatura || "").toString().trim();
          const dbStatusLower = dbStatus.toLowerCase();
          const localStatusLower = (currentUser.status || currentUser.status_assinatura || "").toString().trim().toLowerCase();

          if (dbStatusLower && dbStatusLower !== localStatusLower) {
            console.log(`[Background Sync] Atualizando status do usuário silenciosamente: ${dbStatus}`);
            const updatedUser = { ...currentUser, status_assinatura: dbStatus, status: dbStatus };
            try {
              localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updatedUser));
            } catch (e) {}
            setCurrentUser(updatedUser);
          }
        }
      } catch (err) {
        console.error("Erro na checagem periódica:", err);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [currentUser?.id, currentUser?.status, currentUser?.status_assinatura]);


  const [activeTab, setActiveTab] = useState<"sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "adminMaster" | "orcamento">(() => {
    try {
      const saved = sessionStorage.getItem("NUCLEO_ACTIVE_TAB") || localStorage.getItem("NUCLEO_ACTIVE_TAB");
      const validTabs = ["sale", "papelaria", "celular", "dashboard", "company", "gastos", "usuarios", "relatorios", "produtos", "gastosMeta", "clientes", "suporte", "atendentes", "adminMaster", "orcamento"];
      if (saved && validTabs.includes(saved)) {
        return saved as any;
      }
    } catch (e) {}
    return "sale";
  });

  useEffect(() => {
    try {
      if (activeTab) {
        sessionStorage.setItem("NUCLEO_ACTIVE_TAB", activeTab);
        localStorage.setItem("NUCLEO_ACTIVE_TAB", activeTab);
      }
    } catch (e) {}
  }, [activeTab]);

  useEffect(() => {
    if (currentUser && activeTab === "adminMaster" && !isMasterUser) {
      setActiveTab("sale");
      try {
        sessionStorage.setItem("NUCLEO_ACTIVE_TAB", "sale");
        localStorage.setItem("NUCLEO_ACTIVE_TAB", "sale");
      } catch (e) {}
    }
  }, [currentUser?.email, activeTab, isMasterUser]);

  // Monitor em tempo real (a cada 10s) de novos chamados pendentes em support_messages (EXCLUSIVO MASTER)
  const [pendingSupportCount, setPendingSupportCount] = useState(0);
  const [masterAdminInitialTab, setMasterAdminInitialTab] = useState<
    "usuarios" | "suporte_mensagens" | "suporte_config"
  >("usuarios");
  const seenPendingSupportIdsRef = useRef<Set<string>>(new Set());
  const supportMonitorInitRef = useRef(false);

  useEffect(() => {
    if (!isMasterUser || !currentUser?.email) {
      setPendingSupportCount(0);
      seenPendingSupportIdsRef.current.clear();
      supportMonitorInitRef.current = false;
      return;
    }

    let cancelled = false;
    const pollSupportInbox = async () => {
      try {
        const res = await fetchAllSupportMessagesForMaster();
        if (cancelled || res.error) return;

        const pendingList = res.messages.filter((m) => m.status === "pending");
        setPendingSupportCount(pendingList.length);

        const currentIds = new Set(pendingList.map((m) => m.id));
        if (!supportMonitorInitRef.current) {
          seenPendingSupportIdsRef.current = currentIds;
          supportMonitorInitRef.current = true;
          return;
        }

        const newlyArrived = pendingList.filter(
          (m) => !seenPendingSupportIdsRef.current.has(m.id)
        );
        seenPendingSupportIdsRef.current = currentIds;

        if (newlyArrived.length > 0) {
          const latest = newlyArrived[0];
          playReminderNotificationSound();
          void sendPwaNotification({
            title:
              newlyArrived.length === 1
                ? "Novo chamado de suporte!"
                : `${newlyArrived.length} novos chamados de suporte!`,
            body: `${latest.company_name}: ${latest.subject}`,
            tag: `support-msg-${latest.id}`,
            vibrate: [250, 100, 250, 100, 250],
            requireInteraction: true,
          });
          setToasts((prev) => [
            ...prev,
            {
              id: `sup_alert_${Date.now()}`,
              message: `Novo chamado de suporte de ${latest.company_name}: "${latest.subject}" (${pendingList.length} pendente${pendingList.length === 1 ? "" : "s"})`,
              type: "info",
            },
          ]);
        }
      } catch {
        // segue no próximo ciclo de 10s
      }
    };

    void pollSupportInbox();
    const interval = setInterval(() => {
      void pollSupportInbox();
    }, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [isMasterUser, currentUser?.email]);

  // Deletion Audit Records state
  const [deletionAuditRecords, setDeletionAuditRecords] = useState<DeletionAuditRecord[]>([]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const ownerId = resolveCompanyId(currentUser);
    if (!ownerId) return;

    // Load from local storage immediately
    const local = getLocalDeletionAuditRecords(ownerId);
    setDeletionAuditRecords(local);

    // Sync from SuperDB in background if configured
    if (isSuperDbConfigured()) {
      fetchDeletionAuditFromSuperDB(ownerId).then((records) => {
        if (records && records.length > 0) {
          setDeletionAuditRecords(records);
        }
      });
    }

    // Real-time listener for local updates
    const handleUpdate = (e: any) => {
      if (e.detail && Array.isArray(e.detail)) {
        setDeletionAuditRecords(e.detail);
      }
    };
    window.addEventListener("deletion-audit-updated", handleUpdate);
    return () => window.removeEventListener("deletion-audit-updated", handleUpdate);
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  // Sobe automaticamente orçamentos e materiais antigos do localStorage/IndexedDB para o SuperDB ao abrir o sistema
  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    dbMigrateLegacyOrcamentosFromBrowser(currentUser)
      .then(({ migratedOrcamentos, migratedMateriais }) => {
        if (cancelled) return;
        if (migratedOrcamentos > 0 || migratedMateriais > 0) {
          addToast(
            `Sincronização concluída: ${migratedOrcamentos} orçamento(s) e ${migratedMateriais} material(is) antigos enviados para a nuvem.`,
            "success"
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  const handleClearDeletionRecords = () => {
    if (!currentUser) return;
    const ownerId = resolveCompanyId(currentUser);
    if (ownerId) {
      clearLocalDeletionAuditRecords(ownerId);
      setDeletionAuditRecords([]);
      addToast("Histórico arquivado de exclusões foi limpo.", "info");
    }
  };

  // Hard protection: redirect attendants away from management tabs if not permitted and admin mode is not unlocked
  useEffect(() => {
    if (!isAttendant || adminUnlocked) return;
    const tabPermissions: Record<string, string> = {
      clientes: "ver_clientes",
      produtos: "cadastrar_produtos",
      relatorios: "ver_relatorios",
    };
    if (tabPermissions[activeTab]) {
      if (!hasAttendantPermission(tabPermissions[activeTab])) {
        setActiveTab("sale");
      }
      return;
    }
    const restrictedTabs = ["dashboard", "company", "usuarios", "gastos", "gastosMeta", "suporte", "atendentes", "adminMaster"];
    if (restrictedTabs.includes(activeTab)) {
      setActiveTab("sale");
    }
  }, [isAttendant, adminUnlocked, activeTab, currentUser?.permissions]);

  const [showSavedOrcamentosModal, setShowSavedOrcamentosModal] = useState<boolean>(false);
  const [pendingOrcamentoToEdit, setPendingOrcamentoToEdit] = useState<SavedOrcamento | null>(null);
  const [dbSavedOrcamentos, setDbSavedOrcamentos] = useState<SavedOrcamento[]>([]);

  useEffect(() => {
    if (!currentUser) {
      setDbSavedOrcamentos([]);
      return;
    }

    let cancelled = false;
    const companyOwnerId = resolveCompanyId(currentUser);

    if (companyOwnerId) {
      const initialCached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
      if (initialCached.length > 0) {
        setDbSavedOrcamentos((prev) => (prev.length > 0 ? prev : initialCached));
      }
    }

    const refreshOrcamentosCount = async () => {
      if (!isSuperDbConfigured() || !isBrowserOnline()) {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
        if (!cancelled) setDbSavedOrcamentos(cached);
        return;
      }
      try {
        const res = await dbGetOrcamentos(currentUser);
        if (!cancelled) {
          if (!res.error && Array.isArray(res.data)) {
            setDbSavedOrcamentos(res.data);
            if (companyOwnerId) {
              saveOfflineMirror("orcamentos", companyOwnerId, res.data);
            }
          } else {
            const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
            setDbSavedOrcamentos(cached);
          }
        }
      } catch {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
        if (!cancelled) setDbSavedOrcamentos(cached);
      }
    };

    void refreshOrcamentosCount();

    const handleSyncEvent = (e?: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) {
        if (Array.isArray(detail.savedOrcamentos)) {
          setDbSavedOrcamentos(detail.savedOrcamentos);
        } else if (detail.upsert && detail.upsert.id) {
          setDbSavedOrcamentos((prev) => [
            detail.upsert,
            ...prev.filter((o) => o.id !== detail.upsert.id),
          ]);
        } else if (detail.deletedId) {
          setDbSavedOrcamentos((prev) => prev.filter((o) => o.id !== detail.deletedId));
          setBudgets((prev) => prev.filter((b) => b.id !== detail.deletedId));
        }
      }
      void refreshOrcamentosCount();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshOrcamentosCount();
      }
    };
    window.addEventListener("orcamentos_updated", handleSyncEvent);
    window.addEventListener("app_remote_sync", handleSyncEvent);
    window.addEventListener("focus", handleSyncEvent);
    document.addEventListener("visibilitychange", handleVisibility);

    const sb = getSuperdb();
    let channel: any = null;
    if (sb && isValidTenantToken(companyOwnerId)) {
      channel = sb
        .channel(`app_orcamentos_count_${companyOwnerId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "orcamentos" }, () => {
          void refreshOrcamentosCount();
        })
        .subscribe();
    }

    return () => {
      cancelled = true;
      window.removeEventListener("orcamentos_updated", handleSyncEvent);
      window.removeEventListener("app_remote_sync", handleSyncEvent);
      window.removeEventListener("focus", handleSyncEvent);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (sb && channel) {
        try {
          sb.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);
  const [isFullscreenModuleOpen, setIsFullscreenModuleOpen] = useState<boolean>(false);
  const [isFullscreenCalcOpen, setIsFullscreenCalcOpen] = useState<boolean>(false);
  const fullscreenOriginRef = useRef<"standby" | "main">("main");

  const [isStandbyActive, setIsStandbyActive] = useState<boolean>(false);

  useEffect(() => {
    try {
      sessionStorage.setItem("NUCLEO_STANDBY_ACTIVE", String(isStandbyActive));
      localStorage.setItem("NUCLEO_STANDBY_ACTIVE", String(isStandbyActive));
    } catch (e) {}
  }, [isStandbyActive]);

  // Auto-Standby after 2 minutes (120,000ms) of user inactivity
  useEffect(() => {
    if (!currentUser || isStandbyActive) return;

    let inactivityTimer: NodeJS.Timeout;

    const resetInactivityTimer = () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      // 2 minutes = 2 * 60 * 1000 = 120,000 ms
      inactivityTimer = setTimeout(() => {
        setIsFullscreenModuleOpen(false);
        setIsStandbyActive(true);
      }, 120000);
    };

    const userActivityEvents = [
      "mousemove",
      "mousedown",
      "keydown",
      "touchstart",
      "scroll",
      "click",
    ];

    userActivityEvents.forEach((evt) => {
      window.addEventListener(evt, resetInactivityTimer, { passive: true });
    });

    // Start timer initially
    resetInactivityTimer();

    return () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      userActivityEvents.forEach((evt) => {
        window.removeEventListener(evt, resetInactivityTimer);
      });
    };
  }, [currentUser, isStandbyActive]);
  const [showPendingModal, setShowPendingModal] = useState(false);
  const [showArtQueueModal, setShowArtQueueModal] = useState(false);
  const [artQueueLoading, setArtQueueLoading] = useState(false);
  const [artQueueItems, setArtQueueItems] = useState<ArtQueueItem[]>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return [];
      return sortArtQueueItems(getLocalArtQueueCache());
    } catch {
      return [];
    }
  });
  const [activeArtAlarmItem, setActiveArtAlarmItem] = useState<ArtQueueItem | null>(null);
  const lastRungArtAlarmKeyRef = useRef<string | null>(null);
  const [showDailyGoalPrompt, setShowDailyGoalPrompt] = useState(false);
  const [showCongratsOverlay, setShowCongratsOverlay] = useState(false);
  const [showDeliveryDueOverlay, setShowDeliveryDueOverlay] = useState(false);
  const [notifQueue, setNotifQueue] = useState<Array<"overdue_pickups" | "today_deliveries">>([]);
  const [notifQueueCompleted, setNotifQueueCompleted] = useState<number>(0);
  const notifQueueEnqueuedRef = useRef<Set<string>>(new Set());
  const [todaysDeliveries, setTodaysDeliveries] = useState<Sale[]>([]);

  // Rescheduling Delivery and reasons
  const [reschedulingSale, setReschedulingSale] = useState<Sale | null>(null);
  const [newDeliveryDate, setNewDeliveryDate] = useState("");
  const [newDeliveryReason, setNewDeliveryReason] = useState("");

  // AI Logistics Center States
  const [showLogisticsAiModal, setShowLogisticsAiModal] = useState(false);
  const [logisticsAiContent, setLogisticsAiContent] = useState("");
  const [logisticsAiLoading, setLogisticsAiLoading] = useState(false);
  const [logisticsAiError, setLogisticsAiError] = useState("");
  const [logisticsRightTab, setLogisticsRightTab] = useState<"checklist" | "ai">("checklist");
  const [checkedLogisticsItems, setCheckedLogisticsItems] = useState<Record<string, boolean>>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return {};
      const saved = localStorage.getItem("NUCLEO_LOGISTICS_CHECKLIST");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Helper helper to persist checked items
  const toggleCheckedLogisticsItem = (itemId: string) => {
    setCheckedLogisticsItems(prev => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      try {
        localStorage.setItem("NUCLEO_LOGISTICS_CHECKLIST", JSON.stringify(next));
      } catch (e) {
        console.warn("Failed to set logistics checklist", e);
      }
      return next;
    });
  };

  const [tempGoalValue, setTempGoalValue] = useState(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return "";
      const saved = localStorage.getItem("NUCLEO_GOAL_VALUE");
      return saved && parseBrazilianValue(saved) > 0 ? saved : "";
    } catch (err) {
      return "";
    }
  });
  const [tempGoalType, setTempGoalType] = useState<"daily" | "overall">("daily");

  const [catalogProducts, setCatalogProducts] = useState<CatalogProduct[]>([]);
  const [locateClientClicks, setLocateClientClicks] = useState(0);
  const [showClientSearchModal, setShowClientSearchModal] = useState(false);
  
  // Load sales data immediately from localStorage on mount (only if tenant matches)
  const [sales, setSales] = useState<Sale[]>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return [];
      const saved = localStorage.getItem("NUCLEO_SALES");
      const parsed = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((s: any) => {
          const cname = String(s?.clientName || "").trim().toUpperCase();
          const sid = String(s?.id || "").trim().toLowerCase();
          return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER") && !sid.startsWith("cash_register_state");
        })
        .sort((a: any, b: any) => (new Date(b?.created_at || b?.date || 0).getTime() || 0) - (new Date(a?.created_at || a?.date || 0).getTime() || 0));
    } catch (err) {
      console.warn("NUCLEO_SALES parse failed", err);
      return [];
    }
  });

  // Load budgets/estimates data immediately from localStorage on mount (only if tenant matches)
  const [budgets, setBudgets] = useState<Sale[]>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return [];
      const saved = localStorage.getItem("NUCLEO_BUDGETS");
      const parsed = saved ? JSON.parse(saved) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((s: any) => {
          const cname = String(s?.clientName || "").trim().toUpperCase();
          const sid = String(s?.id || "").trim().toLowerCase();
          return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER") && !sid.startsWith("cash_register_state");
        })
        .sort((a: any, b: any) => (new Date(b?.created_at || b?.date || 0).getTime() || 0) - (new Date(a?.created_at || a?.date || 0).getTime() || 0));
    } catch (err) {
      console.warn("NUCLEO_BUDGETS parse failed", err);
      return [];
    }
  });

  const salesRef = useRef<Sale[]>(sales);
  salesRef.current = sales;
  const budgetsRef = useRef<Sale[]>(budgets);
  budgetsRef.current = budgets;
  const fullSalesHistoryLoadedRef = useRef<boolean>(false);

  // Unified budgets: combines Nova Venda budgets (sales with is_budget = true)
  // and Orçamentos e Medidas (orcamentos table), deduplicating by ID and excluding converted sales
  const unifiedBudgets = useMemo<Sale[]>(() => {
    if (!currentUser) return [];
    const convertedSaleIds = new Set<string>(
      (Array.isArray(sales) ? sales : [])
        .filter((s) => s && !s.isBudget && s.id)
        .map((s) => String(s.id))
    );
    const list: Sale[] = [];
    const seenIds = new Set<string>();

    if (Array.isArray(budgets)) {
      for (const b of budgets) {
        if (!b || !b.id || b.isBudget === false || convertedSaleIds.has(String(b.id)) || seenIds.has(String(b.id))) continue;
        seenIds.add(String(b.id));
        list.push(b);
      }
    }

    if (Array.isArray(dbSavedOrcamentos)) {
      for (const saved of dbSavedOrcamentos) {
        if (!saved || !saved.id || convertedSaleIds.has(String(saved.id)) || seenIds.has(String(saved.id))) continue;
        seenIds.add(String(saved.id));
        list.push(convertSavedOrcamentoToSale(saved));
      }
    }

    return list.sort((a, b) => {
      const tA = new Date(a.date || a.orderDate || 0).getTime() || 0;
      const tB = new Date(b.date || b.orderDate || 0).getTime() || 0;
      return tB - tA;
    });
  }, [currentUser, sales, budgets, dbSavedOrcamentos]);

  const savedOrcamentosCount = unifiedBudgets.length;

  // Real-time check of user status directly from SuperDB 'users' table
  useEffect(() => {
    const checkLiveUserStatus = async () => {
      if (!currentUser?.id || !isSuperDbConfigured()) return;
      
      try {
        const client = getSuperdb();
        if (!client) return;

        let dbStatus = "";
        
        // 1. Consulta diretamente a tabela 'users' (onde o Realtime está habilitado)
        try {
          const { data: userData, error: userErr } = await runPublicSelectWithColumnFallback(
            'users',
            (cols) => client.from('users').select(cols).eq('id', currentUser.id).maybeSingle(),
            ['id', 'status', 'status_assinatura', 'status_sistema']
          );
          if (!userErr && userData) {
            dbStatus = (userData.status || userData.status_assinatura || "").toString().trim();
            const s = (userData.status || "").toString().trim().toLowerCase();
            const ss = ((userData as any).status_sistema || "").toString().trim().toLowerCase();
            const sa = ((userData as any).status_assinatura || "").toString().trim().toLowerCase();
            if (!isMasterUser && (s === "bloqueado" || ss === "bloqueado" || sa === "bloqueado" || s === "blocked" || ss === "blocked" || sa === "blocked")) {
              console.log("[Realtime Check] Usuário com status bloqueado detectado no SuperDB. Atualizando estado...");
              const updatedUser = { 
                ...currentUser, 
                status_assinatura: "bloqueado", 
                status: "bloqueado",
                status_sistema: "bloqueado"
              };
              localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updatedUser));
              setCurrentUser(updatedUser);
              return;
            }
          }
        } catch (e) {}

        // 2. Fallback secundário e sincronização de perfis (tabela 'profiles')
        try {
          const { data: profileData, error: profErr } = await runPublicSelectWithColumnFallback(
            'profiles',
            (cols) => client.from('profiles').select(cols).eq('id', currentUser.id).maybeSingle(),
            ['id', 'status', 'status_assinatura', 'plano', 'plan', 'trial_end', 'data_expiracao']
          );
          if (!profErr && profileData) {
            const pStatus = (profileData.status || profileData.status_assinatura || "").toString().trim();
            const pPlan = (profileData.plano || profileData.plan || "").toString().trim();
            const pTrialEnd = profileData.trial_end || profileData.data_expiracao || null;
            if (!dbStatus && pStatus) {
              dbStatus = pStatus;
            }
            if (pPlan || pTrialEnd) {
              setCurrentUser(prev => {
                if (!prev) return null;
                const nextPlano = pPlan || (prev as any).plano;
                const nextPlan = pPlan || (prev as any).plan;
                const nextTrialEnd = pTrialEnd !== undefined ? pTrialEnd : (prev as any).trial_end;
                if (
                  (prev as any).plano === nextPlano &&
                  (prev as any).plan === nextPlan &&
                  (prev as any).trial_end === nextTrialEnd
                ) {
                  return prev;
                }
                return {
                  ...prev,
                  plano: nextPlano,
                  plan: nextPlan,
                  trial_end: nextTrialEnd
                };
              });
            }
          }
        } catch (e) {}

        if (dbStatus) {
          const dbStatusUpper = dbStatus.toUpperCase();
          const localStatusUpper = (currentUser.status || currentUser.status_assinatura || "").toString().trim().toUpperCase();
          
          if (dbStatusUpper !== localStatusUpper) {
            console.log(`[Real-time Check] Atualizando status do usuário diretamente da tabela 'users': ${dbStatus}`);
            const updatedUser = { 
              ...currentUser, 
              status_assinatura: dbStatusUpper === "ATIVO" ? "ativo" : dbStatus, 
              status: dbStatus 
            };
            localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updatedUser));
            setCurrentUser(updatedUser);
          }
        }
      } catch (err) {
        console.error("Erro ao verificar status imediato do usuário na tabela 'users':", err);
      }
    };

    checkLiveUserStatus();
  }, [activeTab, currentUser?.id]);

  // Sincronização local de status de assinatura/usuário (sem WebSocket .channel)
  useEffect(() => {
    if (!currentUser?.id || !isSuperDbConfigured()) return;

    const refreshUserStatus = async () => {
      try {
        const u = await dbVerifyUserSession(currentUser.id);
        if (!u) return;

        const s = String(u.status || "").trim().toLowerCase();
        const ss = String(u.status_sistema || "").trim().toLowerCase();
        const sa = String(u.status_assinatura || "").trim().toLowerCase();
        if (!isMasterUser && (s === "bloqueado" || ss === "bloqueado" || sa === "bloqueado" || s === "blocked" || ss === "blocked" || sa === "blocked")) {
          setCurrentUser((prev) => {
            if (!prev || prev.status === "bloqueado") return prev;
            const updated = { ...prev, status: "bloqueado", status_assinatura: "bloqueado", status_sistema: "bloqueado" };
            try { localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updated)); } catch {}
            return updated;
          });
        } else if (s || sa) {
          const targetStatus = s === "active" || s === "ativo" || sa === "active" || sa === "ativo" ? "ativo" : (s || sa);
          setCurrentUser((prev) => {
            if (!prev || (prev.status === targetStatus && prev.status_assinatura === targetStatus)) return prev;
            const updated = { ...prev, status: targetStatus, status_assinatura: targetStatus, status_sistema: targetStatus };
            try { localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updated)); } catch {}
            return updated;
          });
        }
      } catch {}
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") refreshUserStatus();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [currentUser?.id, isMasterUser]);

  // Compile all orders for AI context beautifully and compactly
  const allOrdersForAi = React.useMemo(() => {
    const safeSales = Array.isArray(sales) ? sales : [];
    const safeBudgets = Array.isArray(budgets) ? budgets : [];
    const combinedSales = safeSales.map(s => ({
      id: s.id,
      clientName: s.clientName,
      clientPhone: s.clientPhone || "Não informado",
      items: (Array.isArray(s.items) ? s.items : []).map(it => ({ description: it.description, quantity: it.quantity })),
      deliveryDate: s.deliveryDate || "Sem data informada",
      totalValue: s.totalValue,
      balanceDue: s.balanceDue,
      isBudget: false,
      status: s.balanceDue > 0 ? "Pendente" : "Concluído"
    }));

    const combinedBudgets = safeBudgets.map(b => ({
      id: b.id,
      clientName: b.clientName,
      clientPhone: b.clientPhone || "Não informado",
      items: (Array.isArray(b.items) ? b.items : []).map(it => ({ description: it.description, quantity: it.quantity })),
      deliveryDate: b.deliveryDate || "Sem data informada",
      totalValue: b.totalValue,
      balanceDue: b.balanceDue,
      isBudget: true,
      status: "Orçamento / Pendente"
    }));

    return [...combinedSales, ...combinedBudgets];
  }, [sales, budgets]);

  // Secure API Call for Gemini Assistant
  const fetchLogisticsAi = async () => {
    setLogisticsAiLoading(true);
    setLogisticsAiError("");
    setLogisticsAiContent("");
    
    try {
      const localDate = new Date();
      const todayStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
      const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
      // Portuguese formatting for prompt
      const formattedToday = `${String(localDate.getDate()).padStart(2, '0')} de ${months[localDate.getMonth()]} de ${localDate.getFullYear()}`;

      const response = await fetch("/api/analyze-logistics", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sales: allOrdersForAi,
          todayDate: `${formattedToday} (${todayStr})`,
        }),
      });

      if (!response.ok) {
        throw new Error("Falha ao comunicar com o servidor do Google AI Studio.");
      }

      const data = await response.json();
      if (data.error) {
        throw new Error(data.error);
      }

      setLogisticsAiContent(data.result);
    } catch (err: any) {
      console.error(err);
      setLogisticsAiError(err.message || "Ocorreu um erro ao buscar análise da inteligência artificial.");
    } finally {
      setLogisticsAiLoading(false);
    }
  };

  // Load standalone expenses from localStorage (only if tenant matches)
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return [];
      const saved = localStorage.getItem("NUCLEO_EXPENSES");
      return saved ? JSON.parse(saved) : [];
    } catch (err) {
      console.warn("NUCLEO_EXPENSES parse failed", err);
      return [];
    }
  });

  // Elevated state for monthly bills & days worked for "Falta para Meta" live calculation
  const [bills, setBills] = useState<MonthlyBill[]>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return [];
      const saved = localStorage.getItem("NUCLEO_MONTHLY_BILLS");
      return saved ? JSON.parse(saved) : [];
    } catch (err) {
      console.warn("NUCLEO_MONTHLY_BILLS parse failed", err);
      return [];
    }
  });
  const [billPendingPayment, setBillPendingPayment] = useState<MonthlyBill | null>(null);
  const [billCelebrationNotice, setBillCelebrationNotice] = useState<{
    id: number;
    billName: string;
    formattedAmount: string;
    formattedDateBR: string;
  } | null>(null);

  useEffect(() => {
    if (!billCelebrationNotice) return;
    const timer = window.setTimeout(() => {
      setBillCelebrationNotice((prev) =>
        prev?.id === billCelebrationNotice.id ? null : prev
      );
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [billCelebrationNotice]);

  const [daysWorked, setDaysWorked] = useState<number>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return 26;
      const saved = localStorage.getItem("NUCLEO_MONTHLY_WORKDAYS");
      return saved ? parseInt(saved, 10) : 26;
    } catch (err) {
      return 26;
    }
  });

  const [hideMetaValues, setHideMetaValues] = useState<boolean>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return false;
      const saved = localStorage.getItem("NUCLEO_HIDE_META_VALUES");
      return saved === "true";
    } catch (err) {
      return false;
    }
  });

  useEffect(() => {
    if (!currentUser?.id) return;
    localStorage.setItem("NUCLEO_MONTHLY_BILLS", JSON.stringify(bills));
  }, [bills, currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) return;
    localStorage.setItem("NUCLEO_MONTHLY_WORKDAYS", String(daysWorked));
  }, [daysWorked, currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) return;
    localStorage.setItem("NUCLEO_HIDE_META_VALUES", String(hideMetaValues));
  }, [hideMetaValues, currentUser?.id]);


  // Load company profile data immediately from localStorage on mount (only if tenant matches)
  const [company, setCompany] = useState<CompanyProfile>(() => {
    if (!hasMatchingTenantLocalCache()) {
      return { ...cleanDefaultCompanyProfile };
    }
    const saved = localStorage.getItem("NUCLEO_COMPANY_PROFILE");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return parsed;
      } catch (err) {
        console.error("Error parsing stored company profile:", err);
      }
    }
    return { ...cleanDefaultCompanyProfile };
  });

  const [isSyncing, setIsSyncing] = useState(false);
  const isSyncingRef = useRef<boolean>(false);
  const companyLoadedForUserId = useRef<string | null>(currentUser ? resolveCompanyId(currentUser) : null);

  const companyModules = React.useMemo(
    () => resolveCompanyModules(company),
    [
      company?.enableGrafica,
      (company as any)?.enable_grafica,
      company?.enablePapelaria,
      (company as any)?.enable_papelaria,
      company?.enableCelular,
      (company as any)?.enable_celular,
    ]
  );
  const isGraficaEnabled = companyModules.grafica;
  const isPapelariaEnabled = companyModules.papelaria;
  const isCelularEnabled = companyModules.celular;
  const activeModulesCount = companyModules.activeCount;
  const defaultSaleTab = companyModules.defaultSaleTab;

  const isSubscriptionLocked = useMemo(() => {
    if (!currentUser) return false;

    if (isMasterUser) {
      return false;
    }

    const compSubAccess = evaluateCompanySubscriptionAccess(company, { isMasterUser });
    const compSubStatus = String(
      company?.subscriptionStatus ?? company?.subscription_status ?? ""
    )
      .trim()
      .toLowerCase();
    const compIsLifetime =
      company?.isLifetime === true ||
      company?.is_lifetime === true ||
      compSubStatus === "lifetime" ||
      compSubStatus === "vitalicio";
    const status = (currentUser.status_assinatura || (currentUser as any).status || "")
      .toString()
      .trim()
      .toLowerCase();
    const sysStatus = ((currentUser as any).status_sistema || "").toString().trim().toLowerCase();
    const userStatus = (currentUser.status || "").toString().trim().toLowerCase();

    const plan = ((currentUser as any).plano || (currentUser as any).plan || "")
      .toString()
      .trim()
      .toLowerCase();
    const userIsLifetime =
      plan === "lifetime" ||
      Boolean((currentUser as any)?.is_lifetime) ||
      Boolean((currentUser as any)?.isLifetime) ||
      status === "lifetime" ||
      status === "vitalicio";
    if (compIsLifetime || userIsLifetime) {
      return false;
    }

    if (
      status === "blocked" ||
      status === "bloqueado" ||
      sysStatus === "blocked" ||
      sysStatus === "bloqueado" ||
      userStatus === "blocked" ||
      userStatus === "bloqueado" ||
      compSubAccess.isLocked
    ) {
      return true;
    }

    if (compSubAccess.state === "active" || compSubAccess.state === "trial") {
      return false;
    }

    if (status === "vencido" || status === "expired") {
      return true;
    }

    const trialEnd = (currentUser as any).trial_end || (currentUser as any).data_expiracao;
    if (trialEnd && status !== "ativo" && status !== "active") {
      try {
        const endDate = new Date(trialEnd);
        if (!isNaN(endDate.getTime()) && endDate.getTime() < Date.now()) {
          return true;
        }
      } catch (e) {
        console.error("Error calculating trial_end:", e);
      }
    }

    const isUserAdmin =
      currentUser.role === "admin" ||
      currentUser.role === "administrador" ||
      currentUser.is_admin === true ||
      currentUser.email === "sistemadevendaadm@gmail.com" ||
      currentUser.email === "vendas.impactodigital2@gmail.com" ||
      !currentUser.owner_id ||
      currentUser.owner_id === currentUser.id;

    if (isUserAdmin || isMasterUser) {
      return false;
    }

    if (status === "ativo" || status === "active") return false;

    const createdAtStr = currentUser.created_at;
    if (!createdAtStr) return false;

    try {
      const createdDate = new Date(createdAtStr);
      const currentDate = new Date();
      const diffTime = currentDate.getTime() - createdDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));
      return diffDays > 15;
    } catch (e) {
      console.error("Error calculating trial days:", e);
      return false;
    }
  }, [currentUser, company, isMasterUser]);

  useEffect(() => {
    if (isSyncing) return;
    if (activeTab === "sale" && !isGraficaEnabled) {
      setActiveTab(defaultSaleTab);
    } else if (activeTab === "papelaria" && !isPapelariaEnabled) {
      setActiveTab(defaultSaleTab);
    } else if (activeTab === "celular" && !isCelularEnabled) {
      setActiveTab(defaultSaleTab);
    }
  }, [activeTab, isGraficaEnabled, isPapelariaEnabled, isCelularEnabled, defaultSaleTab, isSyncing]);

  // Debounced LocalStorage Persistence to reduce main thread blocking (only when authenticated)
  useEffect(() => {
    if (!currentUser?.id) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(company));
      } catch (e) {
        console.warn("Failed to persist company profile:", e);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [company, currentUser?.id]);

  useEffect(() => {
    if (!currentUser?.id) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem("NUCLEO_SALES", JSON.stringify(sales));
      } catch (e) {}
    }, 2000);
    return () => clearTimeout(timer);
  }, [sales, currentUser?.id]);

  // Load local heavy cached company logo from IndexedDB asynchronously ONLY when tenant matches
  useEffect(() => {
    if (!currentUser?.id || !hasMatchingTenantLocalCache()) return;
    const loadCompanyLogoFromIndexedDb = async () => {
      try {
        const { getIndexedDbItem } = await import("./utils/indexedDb");
        const cached = await getIndexedDbItem<{data: string, updatedAt: string} | string>("NUCLEO_COMPANY_LOGO");
        const logoData = typeof cached === "string" ? cached : cached?.data;
        if (logoData) {
          setCompany((prev) => {
            if (prev.logo === logoData) return prev;
            return { ...prev, logo: logoData };
          });
        }
      } catch (err) {
        console.error("Failed to load company logo from IndexedDB fallback:", err);
      }
    };
    loadCompanyLogoFromIndexedDb();
  }, [currentUser?.id]);

  // One-time cleanup to ensure no fake/default welcome reminders trigger active alarms
  useEffect(() => {
    try {
      const savedRemindersRaw = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
      if (savedRemindersRaw) {
        const parsed = JSON.parse(savedRemindersRaw);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(
            (r: any) => r.id !== "welcome-reminder" && !r.title?.includes("Bem-vindo ao nosso sistema") && !r.title?.includes("Boas-vindas à Gráfica")
          );
          if (cleaned.length !== parsed.length) {
            localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(cleaned));
            window.dispatchEvent(new Event("storage"));
          }
        }
      }
      const savedRingingRaw = localStorage.getItem("NUCLEO_RINGING_REMINDER_IDS");
      if (savedRingingRaw) {
        const parsedIds = JSON.parse(savedRingingRaw);
        if (Array.isArray(parsedIds)) {
          const cleanedIds = parsedIds.filter((id: string) => id !== "welcome-reminder");
          if (cleanedIds.length !== parsedIds.length) {
            localStorage.setItem("NUCLEO_RINGING_REMINDER_IDS", JSON.stringify(cleanedIds));
          }
        }
      }
    } catch (e) {
      console.warn("Reminders purge failed:", e);
    }
  }, []);


  // Track active editing invoice reference
  const [activeEditingSale, setActiveEditingSale] = useState<Sale | null>(null);
  const [saleFormResetNonce, setSaleFormResetNonce] = useState<number>(0);
  const [activeEditingCelularSale, setActiveEditingCelularSale] = useState<Sale | null>(null);
  const [preselectedClient, setPreselectedClient] = useState<{ 
    name: string; 
    phone?: string; 
    serviceDescription?: string; 
    notes?: string;
    items?: Array<{
      description: string;
      quantity: string;
      unitValue: string;
      totalValue: number;
      unitCost?: string;
    }>;
    images?: Array<{
      id: string;
      url: string;
    }>;
    downPayment?: number;
  } | null>(null);

  const [toasts, setToasts] = useState<GlobalToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    return subscribeGlobalToast((incoming) => {
      setToasts((prev) => {
        // Prevent identical message spamming while already visible
        const filtered = prev.filter((t) => t.message !== incoming.message);
        const next = [...filtered, incoming];
        return next.slice(-5);
      });
    });
  }, []);

  const addToast = useCallback(
    (
      message: string,
      type: RawToastType = "success",
      options?: GlobalToastOptions
    ) => {
      emitGlobalToast(message, type, options);
    },
    []
  );

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("NUCLEO_SOUND_ENABLED");
    return saved !== "false"; // Default to true if not set
  });

  useEffect(() => {
    return subscribeSoundPreference((enabled) => {
      setSoundEnabled(enabled);
    });
  }, []);

  const [cashRegister, setCashRegister] = useState<CashRegisterState>(() => {
    if (!hasMatchingTenantLocalCache()) return { currentSession: null, history: [] };
    const saved = localStorage.getItem("NUCLEO_CASH_REGISTER");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return {
          currentSession: parsed?.currentSession && isCashSessionActiveOrOpen(parsed.currentSession) ? parsed.currentSession : null,
          history: Array.isArray(parsed?.history) ? parsed.history : []
        };
      } catch (e) {
        console.error("Error parsing NUCLEO_CASH_REGISTER from localStorage", e);
      }
    }
    return { currentSession: null, history: [] };
  });

  const cashRegisterRef = useRef<CashRegisterState>(cashRegister);
  useEffect(() => {
    cashRegisterRef.current = cashRegister;
  }, [cashRegister]);

  const [bypassTodayClosure, setBypassTodayClosure] = useState<boolean>(false);

  // Computed checks to enforce mandatory single daily cash register turns
  const hasClosedRegisterToday = useMemo(() => {
    if (bypassTodayClosure) return false;
    const todayStr = getLocalDateFromISO(new Date().toISOString());
    const historyList = Array.isArray(cashRegister?.history) ? cashRegister.history : [];
    return historyList.some(session => {
      const closedDate = getLocalDateFromISO(session.dataFechamento || session.dataAbertura);
      return closedDate === todayStr && session.status === "fechado";
    });
  }, [cashRegister?.history, bypassTodayClosure]);

  const todayClosedSession = useMemo(() => {
    const todayStr = getLocalDateFromISO(new Date().toISOString());
    const historyList = Array.isArray(cashRegister?.history) ? cashRegister.history : [];
    return historyList.find(session => {
      const closedDate = getLocalDateFromISO(session.dataFechamento || session.dataAbertura);
      return closedDate === todayStr && session.status === "fechado";
    });
  }, [cashRegister?.history]);

  const cashRegisterCloseCooldownUntilRef = useRef<number>(0);
  const cashRegisterOpenCooldownUntilRef = useRef<number>(0);
  const isCloseCooldownActive = () =>
    Date.now() < cashRegisterCloseCooldownUntilRef.current || isCashRegisterInCloseCooldown();
  const isOpenCooldownActive = () =>
    Date.now() < cashRegisterOpenCooldownUntilRef.current || isCashRegisterInOpenCooldown();

  const hasCachedCashRegister = (() => {
    try {
      const saved = localStorage.getItem("NUCLEO_CASH_REGISTER");
      if (!saved) return false;
      const parsed = JSON.parse(saved);
      return !!(parsed && (parsed.currentSession || Array.isArray(parsed.history)));
    } catch {
      return false;
    }
  })();

  // 1. Estado de verificação inicial do caixa (usa cache local imediatamente sem bloquear a tela)
  const [isCheckingCashStatus, setIsCheckingCashStatus] = useState<boolean>(
    () => isSuperDbConfigured() && !hasCachedCashRegister
  );
  const [isGlobalRegisterOpen, setIsGlobalRegisterOpen] = useState<boolean>(() => {
    try {
      if (isCashRegisterInOpenCooldown()) return true;
      if (isCashRegisterInCloseCooldown()) return false;
      const saved = localStorage.getItem("NUCLEO_CASH_REGISTER");
      if (saved) {
        const parsed = JSON.parse(saved);
        return !!parsed?.currentSession && isCashSessionActiveOrOpen(parsed.currentSession);
      }
    } catch (e) {}
    return false;
  });

  useEffect(() => {
    let isMounted = true;
    if (!currentUser?.id) return;
    const companyId = resolveCompanyId(currentUser);
    if (!companyId) return;

    const superdb = getSuperdb();
    if (!superdb) {
      setIsCheckingCashStatus(false);
      return;
    }

    // Só exibe estado de bloqueio se ainda não houver cache local do caixa
    if (!hasCachedCashRegister) {
      setIsCheckingCashStatus(true);
    }

    // 2. Consulta inicial imediata exclusivamente na tabela caixa_status via rota server-side (SUPERDB_SERVICE_ROLE_KEY)
    const checkInitialSession = async () => {
      try {
        if (isCloseCooldownActive()) {
          if (isMounted) setIsGlobalRegisterOpen(false);
          return;
        }
        if (isOpenCooldownActive()) {
          if (isMounted) setIsGlobalRegisterOpen(true);
          return;
        }

        const targetCompanyId = resolveCompanyId(currentUser) || companyId;
        const remoteCash = await dbCheckGlobalCashRegister(targetCompanyId);

        if (!isMounted) return;
        if (isCloseCooldownActive()) {
          setIsGlobalRegisterOpen(false);
          return;
        }
        if (isOpenCooldownActive()) {
          setIsGlobalRegisterOpen(true);
          return;
        }

        if (remoteCash && remoteCash._hasRecord) {
          const remoteTsMs = remoteCash._updatedAt ? (new Date(remoteCash._updatedAt).getTime() || 0) : 0;
          const localLastActionMs = getLastCashActionTimestamp();
          const isStaleRemote = remoteTsMs > 0 && localLastActionMs > 0 && remoteTsMs < localLastActionMs;

          if (!isStaleRemote) {
            if (remoteCash._explicitlyClosed) {
              if (remoteTsMs > 0) recordLastCashActionTimestamp(remoteTsMs);
              setIsGlobalRegisterOpen(false);
              setCashRegister((prev) => {
                const updated = {
                  currentSession: null,
                  history: Array.isArray(remoteCash.history) && remoteCash.history.length > 0 ? remoteCash.history : (prev?.history || [])
                };
                cashRegisterRef.current = updated;
                try {
                  localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated));
                  localStorage.removeItem("NUCLEO_CASH_REGISTER_ACTIVE");
                } catch (e) {}
                return updated;
              });
              return;
            }

            if (remoteCash._isOpen && remoteCash.currentSession) {
              if (remoteTsMs > 0) recordLastCashActionTimestamp(remoteTsMs);
              const wasOpenLocally = !!cashRegisterRef.current?.currentSession && isCashSessionActiveOrOpen(cashRegisterRef.current.currentSession);
              setIsGlobalRegisterOpen(true);
              if (!isExitCashCheckActiveRef.current && !wasOpenLocally) {
                setShowCashRegisterModal(false);
              }

              const activeSession: CashRegisterSession = {
                id: remoteCash.currentSession.id || "session_" + Date.now(),
                status: "aberto",
                valorAbertura: Number(remoteCash.currentSession.valorAbertura) || 0,
                dataAbertura: remoteCash.currentSession.dataAbertura || remoteCash._updatedAt || new Date().toISOString(),
                operador: remoteCash.currentSession.operador || currentUser?.name || (currentUser as any)?.nome || "Operador"
              };

              setCashRegister((prev) => {
                const currentSession = prev?.currentSession;
                const isAlreadyOpen = currentSession && isCashSessionActiveOrOpen(currentSession);
                const updated = {
                  currentSession: isAlreadyOpen ? currentSession : activeSession,
                  history: Array.isArray(remoteCash.history) && remoteCash.history.length > 0 ? remoteCash.history : (prev?.history || [])
                };
                cashRegisterRef.current = updated;
                try {
                  localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated));
                  localStorage.setItem("NUCLEO_CASH_REGISTER_ACTIVE", "true");
                } catch (e) {}
                return updated;
              });
              return;
            }
          }
        }

        // Sem registro explícito de FECHADO em caixa_status ou erro de rede: NUNCA sobrescreve sessão aberta no localStorage!
        const currentLocal = cashRegisterRef.current || cashRegister;
        let localSession = currentLocal?.currentSession;
        if (!localSession) {
          try {
            const rawLocal = localStorage.getItem("NUCLEO_CASH_REGISTER");
            if (rawLocal) {
              const parsedLocal = JSON.parse(rawLocal);
              if (parsedLocal?.currentSession && isCashSessionActiveOrOpen(parsedLocal.currentSession)) {
                localSession = parsedLocal.currentSession;
              }
            }
          } catch {}
        }
        if (localSession && isCashSessionActiveOrOpen(localSession)) {
          setIsGlobalRegisterOpen(true);
          setCashRegister((prev) => {
            if (prev?.currentSession && isCashSessionActiveOrOpen(prev.currentSession)) return prev;
            const updated = { ...prev, currentSession: localSession! };
            cashRegisterRef.current = updated;
            return updated;
          });
        } else {
          setIsGlobalRegisterOpen(false);
        }
      } catch (err) {
        console.warn("Aviso ao carregar status inicial de caixa_status:", err);
        const currentLocal = cashRegisterRef.current || cashRegister;
        const localSession = currentLocal?.currentSession;
        if (localSession && isCashSessionActiveOrOpen(localSession)) {
          setIsGlobalRegisterOpen(true);
        } else {
          setIsGlobalRegisterOpen(false);
        }
      } finally {
        if (isMounted) {
          setIsCheckingCashStatus(false);
        }
      }
    };

    checkInitialSession();

    // Listener para eventos locais entre abas
    const handleLocalSync = (e: any) => {
      if (e.detail?.closed) {
        if (isOpenCooldownActive()) return;
        const evTs = e.detail?.updated_at ? new Date(e.detail.updated_at).getTime() : 0;
        const localLastMs = getLastCashActionTimestamp();
        if (evTs > 0 && localLastMs > 0 && evTs < localLastMs) return;
        setIsGlobalRegisterOpen(false);
        setCashRegister((prev) => ({ ...prev, currentSession: null }));
      } else if (e.detail?.isOpen && e.detail?.session) {
        if (isCloseCooldownActive()) return;
        setIsGlobalRegisterOpen(true);
        setCashRegister((prev) => ({ ...prev, currentSession: e.detail.session }));
      }
    };
    window.addEventListener("cash_register_remote_sync", handleLocalSync);

    return () => {
      isMounted = false;
      window.removeEventListener("cash_register_remote_sync", handleLocalSync);
    };
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  // Realtime channel for company_profile table (instant logo and name sync for header)
  useEffect(() => {
    if (!currentUser?.id) return;
    const targetCompanyId = resolveCompanyId(currentUser);
    const companyOwnerId = targetCompanyId || currentUser.owner_id || currentUser.id;
    if (!companyOwnerId && !targetCompanyId) return;

    // 1. Initial query via direct SuperDB with fallback to /api/superdb/company-profile (SUPERDB_SERVICE_ROLE_KEY)
    (async () => {
      try {
        const profileData = await dbGetCompanyProfile(targetCompanyId || companyOwnerId);
        if (profileData) {
          const isPartial = Boolean((profileData as any)._isPartialFallback);
          setCompany((prev) => {
            const pickStr = (remote?: string | null, local?: string | null) =>
              isPartial ? (remote || local || "") : (remote ?? local ?? "");
            const merged: CompanyProfile = {
              ...prev,
              ...(isPartial ? {} : profileData),
              company_id: profileData.company_id || prev.company_id,
              tradingName: profileData.tradingName || prev.tradingName,
              phone: pickStr(profileData.phone, prev.phone),
              cep: pickStr(profileData.cep, prev.cep),
              address: pickStr(profileData.address, prev.address),
              number: pickStr(profileData.number, prev.number),
              neighborhood: pickStr(profileData.neighborhood, prev.neighborhood),
              city: pickStr(profileData.city, prev.city),
              state: pickStr(profileData.state, prev.state),
              cnpjCpf: pickStr(profileData.cnpjCpf, prev.cnpjCpf),
              pixKey: pickStr(profileData.pixKey, prev.pixKey),
              logo:
                profileData.logo !== undefined && profileData.logo !== null
                  ? profileData.logo
                  : isPartial
                    ? prev.logo
                    : null,
              subscriptionStatus:
                profileData.subscriptionStatus ?? profileData.subscription_status ?? prev.subscriptionStatus,
              trialEndsAt:
                profileData.trialEndsAt ?? profileData.trial_ends_at ?? prev.trialEndsAt,
              paidUntil:
                profileData.paidUntil ?? profileData.paid_until ?? prev.paidUntil,
              lastPaymentId:
                profileData.lastPaymentId ?? profileData.last_payment_id ?? prev.lastPaymentId,
              isLifetime:
                profileData.isLifetime ?? profileData.is_lifetime ?? prev.isLifetime,
              is_lifetime:
                profileData.is_lifetime ?? profileData.isLifetime ?? prev.is_lifetime,
            };
            try {
              if (JSON.stringify(prev) === JSON.stringify(merged)) {
                return prev;
              }
              localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(merged));
              if (merged.tradingName) {
                localStorage.setItem("NUCLEO_COMPANY_TRADING_NAME", merged.tradingName);
              }
            } catch {}
            return merged;
          });
        }
      } catch (e) {
        console.warn("Aviso ao buscar perfil da empresa:", e);
      }
    })();

    // 2. Local cross-tab listener for company_profile updates (WebSocket .channel disabled)
    const handleCompanySync = (evt: any) => {
      const detail = evt?.detail;
      if (!detail || typeof detail !== "object") return;
      const name = detail.tradingName || detail.trading_name || detail.nome;
      const logo = detail.logo_url !== undefined ? detail.logo_url : detail.logo;
      const hasGrafica = detail.enableGrafica !== undefined || detail.enable_grafica !== undefined;
      const hasPapelaria = detail.enablePapelaria !== undefined || detail.enable_papelaria !== undefined;
      const hasCelular = detail.enableCelular !== undefined || detail.enable_celular !== undefined;
      if (name || logo !== undefined || hasGrafica || hasPapelaria || hasCelular) {
        setCompany((prev) => ({
          ...prev,
          ...(name ? { tradingName: name } : {}),
          ...(logo !== undefined ? { logo } : {}),
          ...(hasGrafica
            ? {
                enableGrafica: Boolean(detail.enableGrafica ?? detail.enable_grafica),
                enable_grafica: Boolean(detail.enableGrafica ?? detail.enable_grafica),
              }
            : {}),
          ...(hasPapelaria
            ? {
                enablePapelaria: Boolean(detail.enablePapelaria ?? detail.enable_papelaria),
                enable_papelaria: Boolean(detail.enablePapelaria ?? detail.enable_papelaria),
              }
            : {}),
          ...(hasCelular
            ? {
                enableCelular: Boolean(detail.enableCelular ?? detail.enable_celular),
                enable_celular: Boolean(detail.enableCelular ?? detail.enable_celular),
              }
            : {}),
        }));
      }
    };
    window.addEventListener("company_remote_sync", handleCompanySync);

    return () => {
      window.removeEventListener("company_remote_sync", handleCompanySync);
    };
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  const checkingRegisterRef = useRef<Promise<boolean> | null>(null);

  const checkGlobalRegisterStatus = async (userIdToUse?: string): Promise<boolean> => {
    const companyOwnerId = resolveCompanyId(currentUser) || userIdToUse;
    if (!currentUser?.id && (!userIdToUse || !userIdToUse.trim())) return false;
    if (!companyOwnerId || !String(companyOwnerId).trim()) return false;

    // Never allow a delayed poller/check to reopen during close cooldown or close during open cooldown
    if (isCloseCooldownActive()) {
      setIsGlobalRegisterOpen(false);
      return false;
    }
    if (isOpenCooldownActive()) {
      setIsGlobalRegisterOpen(true);
      return true;
    }

    // Avoid re-entrant or racing checks
    if (checkingRegisterRef.current) {
      return checkingRegisterRef.current;
    }

    const checkPromise = (async () => {
      if (isCloseCooldownActive()) {
        setIsGlobalRegisterOpen(false);
        return false;
      }
      if (isOpenCooldownActive()) {
        setIsGlobalRegisterOpen(true);
        return true;
      }

      // 0. Fonte única da verdade: tabela caixa_status via /api/superdb/caixa-status (SUPERDB_SERVICE_ROLE_KEY)
      try {
        const targetCompanyId = resolveCompanyId(currentUser) || companyOwnerId;
        const remoteCash = await dbCheckGlobalCashRegister(targetCompanyId);

        if (isCloseCooldownActive()) {
          setIsGlobalRegisterOpen(false);
          return false;
        }
        if (isOpenCooldownActive()) {
          setIsGlobalRegisterOpen(true);
          return true;
        }

        if (remoteCash && remoteCash._hasRecord) {
          const remoteTsMs = remoteCash._updatedAt ? (new Date(remoteCash._updatedAt).getTime() || 0) : 0;
          const localLastActionMs = getLastCashActionTimestamp();
          const isStaleRemote = remoteTsMs > 0 && localLastActionMs > 0 && remoteTsMs < localLastActionMs;

          if (isStaleRemote) {
            const currentLocal = cashRegisterRef.current || cashRegister;
            const isLocalOpen = !!currentLocal?.currentSession && isCashSessionActiveOrOpen(currentLocal.currentSession);
            setIsGlobalRegisterOpen(isLocalOpen);
            return isLocalOpen;
          }

          if (remoteCash._isOpen && remoteCash.currentSession) {
            if (remoteTsMs > 0) recordLastCashActionTimestamp(remoteTsMs);
            const wasOpenLocally = !!cashRegisterRef.current?.currentSession && isCashSessionActiveOrOpen(cashRegisterRef.current.currentSession);
            setIsGlobalRegisterOpen(true);
            if (!isExitCashCheckActiveRef.current && !wasOpenLocally) {
              setShowCashRegisterModal(false);
            }

            setCashRegister((prev) => {
              const currentSession = prev?.currentSession;
              const isAlreadyOpen = currentSession && isCashSessionActiveOrOpen(currentSession);
              if (!isAlreadyOpen) {
                const restoredSession: CashRegisterSession = {
                  id: remoteCash.currentSession.id || "session_" + Date.now(),
                  status: "aberto",
                  valorAbertura: Number(remoteCash.currentSession.valorAbertura) || 0,
                  dataAbertura: remoteCash.currentSession.dataAbertura || remoteCash._updatedAt || new Date().toISOString(),
                  operador: remoteCash.currentSession.operador || currentUser?.name || (currentUser as any)?.nome || "Operador"
                };
                const updated = {
                  currentSession: restoredSession,
                  history: Array.isArray(remoteCash.history) && remoteCash.history.length > 0 ? remoteCash.history : (prev?.history || [])
                };
                cashRegisterRef.current = updated;
                try {
                  localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated));
                  localStorage.setItem("NUCLEO_CASH_REGISTER_ACTIVE", "true");
                } catch (e) {}
                return updated;
              }
              return prev;
            });

            try {
              localStorage.setItem("NUCLEO_CASH_REGISTER_ACTIVE", "true");
            } catch (e) {}
            return true;
          } else if (remoteCash._explicitlyClosed) {
            if (remoteTsMs > 0) recordLastCashActionTimestamp(remoteTsMs);
            setIsGlobalRegisterOpen(false);
            setCashRegister((prev) => {
              if (!prev?.currentSession) return prev;
              const updated = {
                currentSession: null,
                history: Array.isArray(remoteCash.history) && remoteCash.history.length > 0 ? remoteCash.history : (prev?.history || [])
              };
              cashRegisterRef.current = updated;
              try {
                localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated));
                localStorage.removeItem("NUCLEO_CASH_REGISTER_ACTIVE");
              } catch (e) {}
              return updated;
            });
            return false;
          }
        }
      } catch (e) {
        console.warn("Aviso ao checar caixa_status:", e);
      }

      // Nunca feche o caixa caso a consulta em caixa_status retorne vazio (null) ou erro de rede
      const currentLocal = cashRegisterRef.current || cashRegister;
      const isLocalOpen = !!currentLocal?.currentSession && isCashSessionActiveOrOpen(currentLocal.currentSession);

      setIsGlobalRegisterOpen(isLocalOpen);
      return isLocalOpen;
    })();

    checkingRegisterRef.current = checkPromise;
    try {
      return await checkPromise;
    } finally {
      checkingRegisterRef.current = null;
    }
  };

  const checkGlobalRegisterStatusRef = useRef(checkGlobalRegisterStatus);
  checkGlobalRegisterStatusRef.current = checkGlobalRegisterStatus;
  const handleRefreshRegisterStable = useCallback(() => {
    void checkGlobalRegisterStatusRef.current();
  }, []);

  const isRegisterOpenForToday = useMemo(() => {
    if (isCheckingCashStatus && isSuperDbConfigured() && !isOpenCooldownActive()) {
      return false;
    }
    const session = cashRegister?.currentSession;
    if (session && session.status === "aberto") {
      return true;
    }
    if (isGlobalRegisterOpen) {
      return true;
    }
    return false;
  }, [cashRegister?.currentSession, isGlobalRegisterOpen, isCheckingCashStatus]);

  const [readOnlyMode, setReadOnlyMode] = useState<boolean>(false);
  const [openingOperatorName, setOpeningOperatorName] = useState<string>("");
  const [openingFloatValue, setOpeningFloatValue] = useState<string>("100.00");

  const [showWeeklyGoalModal, setShowWeeklyGoalModal] = useState<boolean>(false);
  const [showCashRegisterModal, setShowCashRegisterModal] = useState<boolean>(false);
  const [isQuickAreaCalcOpen, setIsQuickAreaCalcOpen] = useState<boolean>(false);
  const [mounted, setMounted] = useState<boolean>(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Global keyboard shortcut F4 for Quick Area Calculator
  useEffect(() => {
    const handleGlobalF4 = (e: KeyboardEvent) => {
      if (e.key === "F4") {
        e.preventDefault();
        setIsQuickAreaCalcOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalF4);
    return () => window.removeEventListener("keydown", handleGlobalF4);
  }, []);
  const [isExitCashCheckActive, setIsExitCashCheckActive] = useState<boolean>(false);
  const isExitCashCheckActiveRef = useRef<boolean>(false);
  const setExitCashCheckMode = (active: boolean) => {
    isExitCashCheckActiveRef.current = active;
    setIsExitCashCheckActive(active);
  };
  const [showAutoClosePrompt, setShowAutoClosePrompt] = useState<boolean>(false);
  const [isTestingAutoClose, setIsTestingAutoClose] = useState<boolean>(false);
  const [testAutoClosePreview, setTestAutoClosePreview] = useState<{ message?: string; time?: string } | null>(null);

  const playExitCashAlertSound = () => {
    if (!soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      if (audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime + 0.02;
      const playTone = (freq: number, start: number, duration: number, volume = 0.2) => {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.type = "triangle";
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.frequency.setValueAtTime(freq, start);
        gainNode.gain.setValueAtTime(0.0001, start);
        gainNode.gain.linearRampToValueAtTime(volume, start + 0.015);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);
        osc.start(start);
        osc.stop(start + duration + 0.02);
      };
      // Aviso sonoro curto de atenção (2 toques)
      playTone(880, now, 0.13, 0.2);
      playTone(698.46, now + 0.15, 0.22, 0.22);
      setTimeout(() => {
        try {
          void audioCtx.close();
        } catch {}
      }, 700);
    } catch (e) {
      console.error("Audio exit cash alert failed:", e);
    }
  };

  const playCloseRegisterSound = () => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const now = audioCtx.currentTime;
      const playTone = (freq: number, start: number, duration: number, volume = 0.25) => {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        osc.frequency.setValueAtTime(freq, start);
        gainNode.gain.setValueAtTime(volume, start);
        gainNode.gain.exponentialRampToValueAtTime(0.001, start + duration);
        osc.start(start);
        osc.stop(start + duration);
      };
      // Descending store closing chime chord
      playTone(783.99, now, 0.2, 0.25); // G5
      playTone(659.25, now + 0.12, 0.2, 0.22); // E5
      playTone(523.25, now + 0.24, 0.25, 0.22); // C5
      playTone(392.00, now + 0.36, 0.5, 0.3); // G4
    } catch (e) {
      console.error("Audio close register failed:", e);
    }
  };

  const [closingAlarmMuted, setClosingAlarmMuted] = useState<boolean>(false);

  const closingAudioCtxRef = useRef<AudioContext | null>(null);

  const stopClosingMelodyAudio = () => {
    try {
      if (closingAudioCtxRef.current && closingAudioCtxRef.current.state !== "closed") {
        void closingAudioCtxRef.current.close().catch(() => {});
      }
    } catch {}
    closingAudioCtxRef.current = null;
  };

  const playContinuousCashClosingAlarm = (forcePlay = false) => {
    if ((!forcePlay && !soundEnabled) || (!forcePlay && closingAlarmMuted)) return;
    try {
      stopClosingMelodyAudio();
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      closingAudioCtxRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        void audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime + 0.04;

      const playBellNote = (
        freq: number,
        start: number,
        duration: number,
        vol = 0.16,
        type: OscillatorType = "triangle"
      ) => {
        const osc = audioCtx.createOscillator();
        const overtone = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        const overtoneGain = audioCtx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);

        // Soft octave shimmer for a joyful music-box / marimba feel
        overtone.type = "sine";
        overtone.frequency.setValueAtTime(freq * 2, start);

        gainNode.gain.setValueAtTime(0.0001, start);
        gainNode.gain.linearRampToValueAtTime(vol, start + 0.025);
        gainNode.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        overtoneGain.gain.setValueAtTime(0.0001, start);
        overtoneGain.gain.linearRampToValueAtTime(vol * 0.22, start + 0.02);
        overtoneGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.65);

        osc.connect(gainNode);
        overtone.connect(overtoneGain);
        gainNode.connect(audioCtx.destination);
        overtoneGain.connect(audioCtx.destination);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + duration + 0.02);
        overtone.stop(start + duration + 0.02);
      };

      // Cheerful uplifting end-of-shift melody in C Major (C5 - E5 - G5 - A5 - G5 - E5 - G5 - C6 - D6 - C6)
      const melody: Array<{ f: number; t: number; d: number; v: number }> = [
        { f: 523.25, t: 0.0, d: 0.28, v: 0.15 },  // C5
        { f: 659.25, t: 0.16, d: 0.28, v: 0.16 }, // E5
        { f: 783.99, t: 0.32, d: 0.32, v: 0.17 }, // G5
        { f: 880.0, t: 0.50, d: 0.28, v: 0.17 },  // A5
        { f: 783.99, t: 0.68, d: 0.36, v: 0.16 }, // G5
        { f: 659.25, t: 0.92, d: 0.26, v: 0.15 }, // E5
        { f: 783.99, t: 1.08, d: 0.28, v: 0.16 }, // G5
        { f: 1046.5, t: 1.26, d: 0.34, v: 0.19 }, // C6
        { f: 1174.66, t: 1.48, d: 0.28, v: 0.17 },// D6
        { f: 1046.5, t: 1.68, d: 0.85, v: 0.20 }, // C6 (warm finale)
      ];

      // Gentle warm harmony pads beneath the melody
      playBellNote(261.63, now + 0.0, 0.9, 0.07, "sine");   // C4
      playBellNote(349.23, now + 0.50, 0.65, 0.06, "sine"); // F4
      playBellNote(392.0, now + 0.92, 0.55, 0.06, "sine");  // G4
      playBellNote(523.25, now + 1.68, 0.9, 0.08, "sine");  // C5
      playBellNote(659.25, now + 1.68, 0.9, 0.07, "sine");  // E5
      playBellNote(783.99, now + 1.68, 0.9, 0.07, "sine");  // G5

      melody.forEach((n) => playBellNote(n.f, now + n.t, n.d, n.v, "triangle"));

      setTimeout(() => {
        if (closingAudioCtxRef.current === audioCtx && audioCtx.state !== "closed") {
          void audioCtx.close().catch(() => {});
          closingAudioCtxRef.current = null;
        }
      }, 2900);
    } catch (e) {
      console.warn("Audio closing melody failed:", e);
    }
  };

  // Trigger celebratory confetti burst when the cash closing reminder modal opens
  useEffect(() => {
    const hasOpenCash = Boolean(
      isRegisterOpenForToday &&
      cashRegister?.currentSession &&
      isCashSessionActiveOrOpen(cashRegister.currentSession)
    );
    if (!currentUser || !showAutoClosePrompt) return;
    if (!isTestingAutoClose && (!hasOpenCash || company?.cashClosingReminderEnabled !== true)) return;
    try {
      const colors = ["#F59E0B", "#FBBF24", "#38BDF8", "#34D399", "#FB7185", "#FEF08A"];
      confetti({
        particleCount: 48,
        spread: 70,
        origin: { y: 0.52 },
        colors,
        zIndex: 10050,
        disableForReducedMotion: true,
      });
      const secondBurst = setTimeout(() => {
        try {
          confetti({
            particleCount: 24,
            angle: 60,
            spread: 50,
            origin: { x: 0.12, y: 0.6 },
            colors,
            zIndex: 10050,
            disableForReducedMotion: true,
          });
          confetti({
            particleCount: 24,
            angle: 120,
            spread: 50,
            origin: { x: 0.88, y: 0.6 },
            colors,
            zIndex: 10050,
            disableForReducedMotion: true,
          });
        } catch {}
      }, 320);
      return () => clearTimeout(secondBurst);
    } catch {}
  }, [currentUser, showAutoClosePrompt, isTestingAutoClose, company?.cashClosingReminderEnabled, isRegisterOpenForToday, cashRegister?.currentSession]);

  // Cheerful melody loop for cash closing reminder until user dismisses or mutes
  useEffect(() => {
    const hasOpenCash = Boolean(
      isRegisterOpenForToday &&
      cashRegister?.currentSession &&
      isCashSessionActiveOrOpen(cashRegister.currentSession)
    );
    const canShow = isTestingAutoClose || (company?.cashClosingReminderEnabled === true && hasOpenCash);
    if (!currentUser || !showAutoClosePrompt || closingAlarmMuted || !canShow) {
      stopClosingMelodyAudio();
      return;
    }

    // Play immediately
    playContinuousCashClosingAlarm(isTestingAutoClose);

    // Repeat cheerful melody gently every 4.2 seconds until dismissed or muted
    const interval = setInterval(() => {
      playContinuousCashClosingAlarm(isTestingAutoClose);
    }, 4200);

    return () => {
      clearInterval(interval);
      stopClosingMelodyAudio();
    };
  }, [currentUser, showAutoClosePrompt, closingAlarmMuted, soundEnabled, isTestingAutoClose, company?.cashClosingReminderEnabled, isRegisterOpenForToday, cashRegister?.currentSession]);

  // Automatically dismiss end-of-day reminder if the cash register gets closed
  useEffect(() => {
    const hasOpenCash = Boolean(
      isRegisterOpenForToday &&
      cashRegister?.currentSession &&
      isCashSessionActiveOrOpen(cashRegister.currentSession)
    );
    if (showAutoClosePrompt && !isTestingAutoClose && !hasOpenCash) {
      stopClosingMelodyAudio();
      setShowAutoClosePrompt(false);
    }
  }, [showAutoClosePrompt, isTestingAutoClose, isRegisterOpenForToday, cashRegister?.currentSession]);

  const playPleasantClosingChime = () => {
    playContinuousCashClosingAlarm(true);
  };

  // Test event listener for cash closing reminder from CompanySettings
  useEffect(() => {
    const handleTestReminder = (ev: Event) => {
      const detail = (ev as CustomEvent<{ message?: string; time?: string }>)?.detail;
      setTestAutoClosePreview(detail ? { message: detail.message, time: detail.time } : null);
      setIsTestingAutoClose(true);
      setClosingAlarmMuted(false);
      setShowAutoClosePrompt(true);
      void sendPwaNotification({
        title: `🌅 ${company?.tradingName || "Gráfica"} — Fechamento de Caixa`,
        body:
          detail?.message ||
          company?.cashClosingReminderMessage ||
          "Hora de conferir e fechar o caixa do dia!",
        tag: `nucleo-cash-close-test-${Date.now()}`,
      });
    };
    const handleTestDailyBackup = () => {
      setDailyBackupPromptMode(
        company?.dailyAutoBackupMode === "local_only" ? "local_saved" : "notify_only"
      );
      setShowDailyBackupPrompt(true);
      if (soundEnabled) {
        playAlertSound("info");
      }
    };
    window.addEventListener("TEST_CASH_CLOSING_REMINDER", handleTestReminder);
    window.addEventListener("TEST_DAILY_AUTO_BACKUP", handleTestDailyBackup);
    return () => {
      window.removeEventListener("TEST_CASH_CLOSING_REMINDER", handleTestReminder);
      window.removeEventListener("TEST_DAILY_AUTO_BACKUP", handleTestDailyBackup);
    };
  }, [soundEnabled, company?.dailyAutoBackupMode, company?.tradingName, company?.cashClosingReminderMessage]);

  // Global animated notification banners (lembretes SuperDB, meta diária batida e testes)
  const [animatedBanners, setAnimatedBanners] = useState<AnimatedBannerItem[]>([]);
  const cloudLembretesRef = useRef<SuperDbLembrete[]>([]);

  const pushAnimatedBanner = React.useCallback((item: AnimatedBannerItem) => {
    setAnimatedBanners((prev) => {
      if (prev.some((b) => b.id === item.id)) return prev;
      return [item, ...prev].slice(0, 4);
    });
  }, []);

  const dismissAnimatedBanner = React.useCallback((id: string) => {
    setAnimatedBanners((prev) => prev.filter((b) => b.id !== id));
  }, []);

  const snoozeAnimatedBanner = React.useCallback(
    (banner: AnimatedBannerItem, minutes: number) => {
      dismissAnimatedBanner(banner.id);
      if (!currentUser) return;
      const compScope = resolveCompanyId(currentUser);
      if (!compScope) return;
      const key = `NUCLEO_SNOOZED_LEMBRETES_${compScope}`;
      try {
        const raw = localStorage.getItem(key);
        const map: Record<string, { until: number; title: string; time?: string }> = raw
          ? JSON.parse(raw)
          : {};
        const targetId = banner.lembreteId || banner.id;
        map[targetId] = {
          until: Date.now() + minutes * 60 * 1000,
          title: banner.title,
          time: banner.time,
        };
        localStorage.setItem(key, JSON.stringify(map));
        addToast(`⏰ Lembrete adiado por ${minutes} minutos.`, "info");
      } catch {
        // ignore
      }
    },
    [currentUser, dismissAnimatedBanner]
  );

  // Listener para exibição de banner animado disparado pela Central de Notificações (ex: botão de teste)
  useEffect(() => {
    const handleShowBanner = (ev: Event) => {
      const detail = (ev as CustomEvent<AnimatedBannerItem>)?.detail;
      if (!detail || !detail.title) return;
      pushAnimatedBanner({
        id: detail.id || `banner-${Date.now()}`,
        lembreteId: detail.lembreteId,
        kind: detail.kind || "reminder",
        title: detail.title,
        message: detail.message || "",
        time: detail.time,
      });
    };
    window.addEventListener("SHOW_ANIMATED_REMINDER_BANNER", handleShowBanner);
    return () => {
      window.removeEventListener("SHOW_ANIMATED_REMINDER_BANNER", handleShowBanner);
    };
  }, [pushAnimatedBanner]);

  // Monitor global de lembretes sincronizados no SuperDB (dispara em TODOS os aparelhos conectados)
  useEffect(() => {
    if (!currentUser?.id) {
      cloudLembretesRef.current = [];
      return;
    }

    const compScope = resolveCompanyId(currentUser);
    if (!compScope) {
      cloudLembretesRef.current = [];
      return;
    }
    const firedKey = `NUCLEO_FIRED_LEMBRETES_${compScope}`;
    const snoozeKey = `NUCLEO_SNOOZED_LEMBRETES_${compScope}`;

    const fetchCloudLembretes = async () => {
      const res = await dbGetLembretes(currentUser);
      if (!res.error) {
        cloudLembretesRef.current = res.data;
      }
    };

    const checkCloudLembretes = () => {
      const now = new Date();
      const y = now.getFullYear();
      const m = String(now.getMonth() + 1).padStart(2, "0");
      const d = String(now.getDate()).padStart(2, "0");
      const todayStr = `${y}-${m}-${d}`;
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      const currentHHMM = `${hh}:${mm}`;

      // 1. Verificar lembretes adiados (soneca)
      try {
        const rawSnooze = localStorage.getItem(snoozeKey);
        if (rawSnooze) {
          const snoozeMap: Record<string, { until: number; title: string; time?: string }> =
            JSON.parse(rawSnooze);
          let snoozeDirty = false;
          Object.entries(snoozeMap).forEach(([remId, entry]) => {
            if (entry && Date.now() >= entry.until) {
              delete snoozeMap[remId];
              snoozeDirty = true;
              if (soundEnabled) playReminderNotificationSound();
              pushAnimatedBanner({
                id: `snooze-${remId}-${Date.now()}`,
                lembreteId: remId,
                kind: "reminder",
                title: entry.title,
                message: "Lembrete adiado disparado agora.",
                time: currentHHMM,
              });
              void sendPwaNotification({
                title: `⏰ Lembrete — ${company?.tradingName || "Gráfica"}`,
                body: entry.title,
                tag: `nucleo-lemb-snooze-${remId}`,
                requireInteraction: true,
              });
            }
          });
          if (snoozeDirty) {
            localStorage.setItem(snoozeKey, JSON.stringify(snoozeMap));
          }
        }
      } catch {
        // ignore
      }

      // 2. Verificar lembretes ativos vindos do SuperDB
      const list = cloudLembretesRef.current;
      if (!Array.isArray(list) || list.length === 0) return;

      let firedMap: Record<string, string> = {};
      try {
        const rawFired = localStorage.getItem(firedKey);
        if (rawFired) firedMap = JSON.parse(rawFired) || {};
      } catch {
        firedMap = {};
      }

      let firedDirty = false;
      for (const rem of list) {
        if (!rem.ativo || !rem.titulo || !rem.horario) continue;
        const token = `${todayStr}_${rem.horario}`;
        if (firedMap[rem.id] === token) continue;

        const isDue =
          rem.repeticao === "diario"
            ? (!rem.data || todayStr >= rem.data) && currentHHMM >= rem.horario
            : rem.data === todayStr && currentHHMM >= rem.horario;

        if (!isDue) continue;

        firedMap[rem.id] = token;
        firedDirty = true;

        if (soundEnabled) {
          playReminderNotificationSound();
        }

        pushAnimatedBanner({
          id: `lemb-${rem.id}-${token}`,
          lembreteId: rem.id,
          kind: "reminder",
          title: rem.titulo,
          message:
            rem.repeticao === "diario"
              ? `Lembrete diário programado para ${rem.horario}.`
              : `Lembrete programado para hoje às ${rem.horario}.`,
          time: rem.horario,
        });

        addToast(`⏰ LEMBRETE: ${rem.titulo}`, "reminder");

        void sendPwaNotification({
          title: `⏰ Lembrete — ${company?.tradingName || "Gráfica"}`,
          body: rem.titulo,
          tag: `nucleo-lemb-${rem.id}-${todayStr}`,
          vibrate: [220, 100, 220, 100, 260],
          requireInteraction: true,
        });

        if (rem.ultimo_disparo !== todayStr) {
          rem.ultimo_disparo = todayStr;
          void dbMarkLembreteDisparado(rem.id, todayStr, currentUser).then(() => {
            window.dispatchEvent(new CustomEvent("lembretes_cloud_updated"));
          });
        }
      }

      if (firedDirty) {
        try {
          // Mantém apenas entradas recentes para não crescer indefinidamente
          const entries = Object.entries(firedMap).slice(-200);
          localStorage.setItem(firedKey, JSON.stringify(Object.fromEntries(entries)));
        } catch {
          // ignore
        }
      }
    };

    void fetchCloudLembretes().then(checkCloudLembretes);

    const checkInterval = setInterval(checkCloudLembretes, 10000);
    const syncInterval = setInterval(() => {
      void fetchCloudLembretes().then(checkCloudLembretes);
    }, 45000);

    const handleCloudRefresh = () => {
      void fetchCloudLembretes().then(checkCloudLembretes);
    };
    const handleFocus = () => {
      void fetchCloudLembretes().then(checkCloudLembretes);
    };

    window.addEventListener("lembretes_cloud_updated", handleCloudRefresh);
    window.addEventListener("focus", handleFocus);

    return () => {
      clearInterval(checkInterval);
      clearInterval(syncInterval);
      window.removeEventListener("lembretes_cloud_updated", handleCloudRefresh);
      window.removeEventListener("focus", handleFocus);
    };
  }, [currentUser?.id, soundEnabled, company?.tradingName, pushAnimatedBanner]);

  const handleToggleSound = useCallback((enabled: boolean) => {
    setSoundEnabled(enabled);
    setSoundEffectsEnabled(enabled);
    if (enabled) {
      playFeedbackSound("toggle_on", true);
    }
    emitGlobalToast(
      enabled
        ? "Sons e efeitos sonoros ATIVADOS! 🔊"
        : "Efeitos sonoros SILENCIADOS neste aparelho. 🔇",
      "info",
      { silent: true, title: enabled ? "Áudio Ativado" : "Áudio Silenciado", duration: 2800 }
    );
  }, []);

  // custom high-priority notification state
  const [highPriorityNotification, setHighPriorityNotification] = useState<{
    id: string;
    title: string;
    clientName: string;
    totalValue: number;
    paymentMethod: string;
    useMotoboy?: boolean;
    motoboyCost?: number;
    deliveryAddress?: string;
  } | null>(null);

  useEffect(() => {
    if (highPriorityNotification) {
      const timer = setTimeout(() => {
        setHighPriorityNotification(null);
      }, 7000);
      return () => clearTimeout(timer);
    }
  }, [highPriorityNotification]);

  const playCashRegisterSound = () => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playFreq = (freq: number, start: number, duration: number, volume = 0.3) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.02);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };
      const now = audioCtx.currentTime;
      // Beautiful triple chime for receipt alert
      playFreq(880, now, 0.12, 0.22);
      playFreq(1320, now + 0.08, 0.15, 0.22);
      playFreq(1760, now + 0.16, 0.4, 0.28);
    } catch (e) {
      console.error("Audio failed:", e);
    }
  };

  const playLoginBeep = () => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number, volume = 0.25) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.02);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };

      const now = audioCtx.currentTime;
      // Elegant rising chime
      playTone(523.25, now, 0.15, 0.22); // C5
      playTone(659.25, now + 0.08, 0.15, 0.22); // E5
      playTone(783.99, now + 0.16, 0.20, 0.25); // G5
      playTone(1046.50, now + 0.26, 0.35, 0.30); // C6
    } catch (e) {
      console.error("Audio login beep failed:", e);
    }
  };

  const playAlertSound = (type: "success" | "delete" | "info") => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const now = audioCtx.currentTime;
      
      const playTone = (freq: number, start: number, duration: number, volume = 0.18) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.02);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };

      if (type === "success") {
        playTone(600, now, 0.08, 0.15);
        playTone(900, now + 0.06, 0.12, 0.18);
      } else if (type === "delete") {
        playTone(450, now, 0.10, 0.15);
        playTone(300, now + 0.08, 0.18, 0.15);
      } else {
        playTone(700, now, 0.12, 0.12);
      }
    } catch (e) {
      console.error("Audio alert beep failed:", e);
    }
  };

  const playReminderSound = () => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number, type: "sine" | "triangle" | "sawtooth" | "square" = "sine", volume = 0.25) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.02);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };

      const now = audioCtx.currentTime;
      // High-end marimba double chime (different sound than any other beep)
      playTone(440, now, 0.12, "sine", 0.25); // A4
      playTone(880, now + 0.06, 0.12, "sine", 0.25); // A5
      playTone(659.25, now + 0.14, 0.12, "sine", 0.25); // E5
      playTone(1318.51, now + 0.20, 0.40, "sine", 0.30); // E6
    } catch (e) {
      console.error("Audio reminder sound failed:", e);
    }
  };

  // Load goal configurations from localStorage (only if tenant matches)
  const [goalValue, setGoalValue] = useState<number>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return 0;
      const saved = localStorage.getItem("NUCLEO_GOAL_VALUE");
      return saved ? parseBrazilianValue(saved) : 0;
    } catch {
      return 0;
    }
  });

  const [goalType, setGoalType] = useState<"daily" | "overall">(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return "daily";
      const saved = localStorage.getItem("NUCLEO_GOAL_TYPE");
      return (saved as "daily" | "overall") || "daily";
    } catch {
      return "daily";
    }
  });

  const [notifiedGoalValue, setNotifiedGoalValue] = useState<number>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return -1;
      const saved = localStorage.getItem("NUCLEO_NOTIFIED_GOAL_VALUE");
      return saved ? parseFloat(saved) : -1;
    } catch {
      return -1;
    }
  });

  const [notifiedGoalDate, setNotifiedGoalDate] = useState<string>(() => {
    try {
      if (!hasMatchingTenantLocalCache()) return "";
      return localStorage.getItem("NUCLEO_NOTIFIED_GOAL_DATE") || "";
    } catch {
      return "";
    }
  });

  const [dbSyncing, setDbSyncing] = useState(false);

  const hasLocalStartupCache = (user: User | null): boolean => {
    if (!user || !user.id) return false;
    try {
      const staticKeys = [
        "NUCLEO_SALES",
        "NUCLEO_EXPENSES",
        "NUCLEO_CATALOG_PRODUCTS",
        "NUCLEO_COMPANY_PROFILE",
        "NUCLEO_CASH_REGISTER",
      ];
      if (staticKeys.some((k) => {
        const val = localStorage.getItem(k);
        return !!val && val !== "[]" && val !== "null";
      })) {
        return true;
      }
      const cid = resolveCompanyId(user);
      if (cid) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i) || "";
          if (key.includes(cid) && (key.startsWith("NUCLEO_SALES") || key.startsWith("NUCLEO_PRODUCTS") || key.startsWith("NUCLEO_EXPENSES"))) {
            return true;
          }
        }
      }
    } catch {}
    return false;
  };

  const [isInitialLoading, setIsInitialLoading] = useState(() => {
    try {
      if (!isSuperDbConfigured()) return false;
      const savedLocal = localStorage.getItem("NUCLEO_CURRENT_USER");
      if (!savedLocal) return false;
      const parsed = JSON.parse(savedLocal) as User;
      if (!parsed || typeof parsed.id !== "string" || !parsed.id.trim()) return false;
      const isMaster =
        parsed.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" ||
        parsed.id === "master-admin-impacto";
      // Em tablet/mobile (touch ou <= 1024px), nunca bloqueia com tela de carregamento se houver usuário salvo
      if (isPerfLiteDevice()) return false;
      // Master desktop continua exigindo confirmação imediata do JWT antes de abrir o painel
      if (isMaster) return true;
      // Para usuários comuns com cache local, abre instantaneamente (< 0.5s) e sincroniza em segundo plano
      return !hasLocalStartupCache(parsed);
    } catch {
      return false;
    }
  });

  // Check for active SuperDB Auth session on initial mount (cache-first + parallel background sync)
  useEffect(() => {
    const checkSession = async () => {
      if (!isSuperDbConfigured()) {
        setIsInitialLoading(false);
        return;
      }

      // Bloqueio estrito antes do login: nunca consultar SuperDB/API na tela "Iniciar Sessão"
      let savedLocalUser: User | null = null;
      try {
        const savedLocal = localStorage.getItem("NUCLEO_CURRENT_USER");
        if (savedLocal) {
          const parsed = JSON.parse(savedLocal);
          if (parsed && typeof parsed.id === "string" && parsed.id.trim().length > 0) {
            savedLocalUser = parsed;
          } else {
            localStorage.removeItem("NUCLEO_CURRENT_USER");
          }
        }
      } catch {
        localStorage.removeItem("NUCLEO_CURRENT_USER");
      }

      if (!savedLocalUser) {
        setCurrentUser(null);
        setIsInitialLoading(false);
        return;
      }

      const savedIsMasterEarly =
        savedLocalUser.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" ||
        savedLocalUser.id === "master-admin-impacto";
      const isTabletOrMobile = isPerfLiteDevice();
      const canOpenFromCacheImmediately =
        isTabletOrMobile || (!savedIsMasterEarly && hasLocalStartupCache(savedLocalUser));

      // Abertura instantânea: exibe imediatamente com dados em cache e sincroniza SuperDB em paralelo em segundo plano (com timeout máx de 3s)
      if (canOpenFromCacheImmediately) {
        const cachedCompanyId = resolveCompanyId(savedLocalUser);
        if (cachedCompanyId) {
          realtimeManager.setCompanyId(cachedCompanyId);
        }
        setCurrentUser((prev) => prev || savedLocalUser);
        setIsInitialLoading(false);

        const bgTasks = Promise.all([
          dbLoadSessionUser().catch((sessionErr) => {
            console.warn("Background dbLoadSessionUser notice:", sessionErr);
            return null;
          }),
          triggerRemoteSync(savedLocalUser, true).catch((syncErr) => {
            console.warn("Background initial triggerRemoteSync failed:", syncErr);
          }),
        ]);
        const timeoutCap = new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), 3000)
        );

        Promise.race([bgTasks.then(([sessionUser]) => sessionUser), timeoutCap]).then((sessionUser) => {
          if (sessionUser && sessionUser.id) {
            const isMaster = sessionUser.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";
            if (isMaster) {
              sessionUser.role = "master";
              sessionUser.cargo = "master";
              sessionUser.is_admin = true;
            }
            const targetCompanyId = resolveCompanyId(sessionUser);
            if (targetCompanyId) {
              localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", targetCompanyId);
              realtimeManager.setCompanyId(targetCompanyId);
            }
            localStorage.setItem("NUCLEO_ACTIVE_USER_ID", String(sessionUser.id));
            localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(sessionUser));
            setCurrentUser((prev) => {
              if (prev && prev.id === sessionUser.id && prev.status === sessionUser.status && prev.role === sessionUser.role && prev.company_id === sessionUser.company_id) {
                return prev;
              }
              return sessionUser;
            });
          } else if (savedLocalUser) {
            dbVerifyUserSession(savedLocalUser.id)
              .then((dbUser) => {
                if (dbUser && dbUser.id) {
                  localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(dbUser));
                  setCurrentUser((prev) => {
                    if (prev && prev.id === dbUser.id && prev.status === dbUser.status && prev.role === dbUser.role && prev.company_id === dbUser.company_id) {
                      return prev;
                    }
                    return dbUser;
                  });
                }
              })
              .catch((verifyErr) => {
                console.warn("Background dbVerifyUserSession notice:", verifyErr);
              });
          }
        });
        return;
      }

      try {
        let sessionUser: User | null = null;
        try {
          sessionUser = await dbLoadSessionUser();
        } catch (sessionErr) {
          console.error("Error calling dbLoadSessionUser:", sessionErr);
        }

        if (sessionUser && sessionUser.id) {
          const isMaster = sessionUser.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";
          if (isMaster) {
            sessionUser.role = "master";
            sessionUser.cargo = "master";
            sessionUser.is_admin = true;
          }

          const targetCompanyId = resolveCompanyId(sessionUser);
          const prevActiveCompany = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
          const prevActiveUser = localStorage.getItem("NUCLEO_ACTIVE_USER_ID");
          if (
            (prevActiveCompany && prevActiveCompany !== targetCompanyId) ||
            (prevActiveUser && prevActiveUser !== String(sessionUser.id))
          ) {
            clearAllTenantBrowserCache({ keepAuthSession: true });
          }
          if (targetCompanyId) {
            localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", targetCompanyId);
            realtimeManager.setCompanyId(targetCompanyId);
          }
          localStorage.setItem("NUCLEO_ACTIVE_USER_ID", String(sessionUser.id));

          setCurrentUser((prev) => {
            if (prev && prev.id === sessionUser.id && prev.status === sessionUser.status && prev.role === sessionUser.role && prev.company_id === sessionUser.company_id) {
              return prev;
            }
            return sessionUser;
          });
          localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(sessionUser));
          setIsInitialLoading(false); // Stop initial loading immediately once user is active

          // Dispara sincronização em segundo plano imediatamente em paralelo sem esperar 1s
          triggerRemoteSync(sessionUser, true).catch((syncErr) => {
            console.error("Background initial triggerRemoteSync failed:", syncErr);
          });
        } else {
          const savedIsMaster =
            savedLocalUser.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" ||
            savedLocalUser.id === "master-admin-impacto";

          if (savedIsMaster && isSuperDbConfigured()) {
            // Sessão Master exige JWT authenticated válido no SuperDB Auth (nunca cai em modo anon/localStorage)
            localStorage.removeItem("NUCLEO_CURRENT_USER");
            localStorage.removeItem("superdb.auth.session");
            setCurrentUser(null);
            setIsInitialLoading(false);
            return;
          }

          // Verify saved local user session (only when savedLocalUser exists)
          try {
            let activeUser = savedLocalUser;
            try {
              const dbUser = await dbVerifyUserSession(savedLocalUser.id);
              if (dbUser) activeUser = dbUser;
            } catch (verifyErr) {
              console.warn("dbVerifyUserSession notice, preserving local user:", verifyErr);
            }

            const targetCompanyId = resolveCompanyId(activeUser);
            const prevActiveCompany = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
            const prevActiveUser = localStorage.getItem("NUCLEO_ACTIVE_USER_ID");
            if (
              (prevActiveCompany && prevActiveCompany !== targetCompanyId) ||
              (prevActiveUser && prevActiveUser !== String(activeUser.id))
            ) {
              clearAllTenantBrowserCache({ keepAuthSession: true });
            }
            if (targetCompanyId) {
              localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", targetCompanyId);
              realtimeManager.setCompanyId(targetCompanyId);
            }
            localStorage.setItem("NUCLEO_ACTIVE_USER_ID", String(activeUser.id));

            setCurrentUser((prev) => {
              if (prev && prev.id === activeUser.id && prev.status === activeUser.status && prev.role === activeUser.role && prev.company_id === activeUser.company_id) {
                return prev;
              }
              return activeUser;
            });
            localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(activeUser));
            setIsInitialLoading(false);

            setTimeout(() => {
              triggerRemoteSync(activeUser, true).catch((syncErr) => {
                console.error("Background initial triggerRemoteSync failed for user:", syncErr);
              });
            }, 1000);
            return;
          } catch (err) {
            console.error("Error verifying local user session:", err);
          }
          setCurrentUser(null);
          setIsInitialLoading(false);
        }
      } catch (err) {
        console.error("Failed to check active SuperDB session on startup:", err);
        const savedIsMaster =
          savedLocalUser?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" ||
          savedLocalUser?.id === "master-admin-impacto";
        if (savedIsMaster && isSuperDbConfigured()) {
          localStorage.removeItem("NUCLEO_CURRENT_USER");
          setCurrentUser(null);
        } else {
          setCurrentUser(savedLocalUser);
        }
        setIsInitialLoading(false);
      }
    };
    checkSession();
  }, []);

  // Listen to SuperDB Auth state changes and handle token/session expiration gracefully
  useEffect(() => {
    if (!currentUser?.id || !isSuperDbConfigured()) return;
    const superdb = getSuperdb();
    if (!superdb) return;

    console.log("[Auth] Registering onAuthStateChange listener to monitor token validity...");
    
    // Flag to prevent multiple consecutive alerts/redirects
    let isRedirecting = false;

    const { data: { subscription } } = superdb.auth.onAuthStateChange(async (event, session) => {
      console.log(`[Auth] Event: ${event}, Session Active: ${!!session}`);

      if (event === "SIGNED_OUT") {
        const savedUser = localStorage.getItem("NUCLEO_CURRENT_USER");
        if (savedUser && !isRedirecting) {
          try {
            const parsed = JSON.parse(savedUser);
            // Verify if user is a standard Auth user. If they are a local attendant who doesn't use SuperDB Auth session,
            // we should not log them out just because SuperDB Auth signed out.
            const isLocalAttendant = parsed.owner_id && parsed.owner_id !== parsed.id && parsed.role !== "administrador";
            
            if (!isLocalAttendant) {
              isRedirecting = true;
              console.warn("[Auth] Standard SuperDB Auth user was signed out. Checking if we can refresh session...");
              
              // Attempt to recover/refresh the session first as a automatic background renewal
              const { data: refreshData, error: refreshError } = await superdb.auth.refreshSession();
              if (refreshError || !refreshData.session) {
                console.error("[Auth] Session recovery failed. Redirecting to login...", refreshError?.message);
                
                // Show a clear, polite warning toast instead of crashing the system
                addToast("Sua sessão expirou por inatividade. Faça login novamente para continuar com segurança. 🔒", "warning");
                
                // Delay slightly to let the user see the warning, then redirect cleanly without F5
                setTimeout(() => {
                  setCurrentUser(null);
                  localStorage.removeItem("NUCLEO_CURRENT_USER");
                  localStorage.removeItem("NUCLEO_USERS");
                  // Preservar NUCLEO_CASH_REGISTER para que o caixa permaneça aberto o dia todo
                  sessionStorage.clear();
                  isRedirecting = false;
                }, 1800);
              } else {
                console.log("[Auth] Session recovered successfully via onAuthStateChange refresh!");
                addToast("Sua conexão foi restabelecida com sucesso! 🟢", "success");
                isRedirecting = false;
              }
            }
          } catch (err) {
            console.error("[Auth] Error handling SIGNED_OUT event:", err);
            isRedirecting = false;
          }
        }
      } else if (event === "TOKEN_REFRESHED") {
        console.log("[Auth] Session token refreshed successfully in background!");
        addToast("Sua sessão foi revalidada com segurança. 🟢", "info");
      }
    });

    // Highly professional tab focus listener: when the computer/tab wakes up or is focused, 
    // proactively check and renew the session to avoid subsequent database call authorization errors!
    const handleWindowFocus = async () => {
      console.log("[Auth] Tab focused/woken up, proactively validating active session...");
      try {
        const { data: { session: activeSession } } = await superdb.auth.getSession();
        if (activeSession) {
          // Check if token is nearing expiration (e.g., less than 15 minutes remaining)
          const expiresAt = activeSession.expires_at || 0;
          const nowInSecs = Math.floor(Date.now() / 1000);
          const timeRemaining = expiresAt - nowInSecs;
          
          if (timeRemaining < 900) { // Less than 15 minutes
            console.log(`[Auth] Token is expiring in ${timeRemaining}s, initiating automatic proactive refresh...`);
            const { data: refreshRes, error: refreshErr } = await superdb.auth.refreshSession();
            if (refreshErr) {
              console.warn("[Auth] Proactive token refresh failed on focus:", refreshErr.message);
            } else if (refreshRes.session) {
              console.log("[Auth] Proactive token refresh on focus completed successfully!");
            }
          }
        }
      } catch (err) {
        console.error("[Auth] Exception during proactive session check on window focus:", err);
      }
    };

    window.addEventListener("focus", handleWindowFocus);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [currentUser]);

  // Automatic user ID migration to valid UUID to avoid PostgreSQL parse constraints (code 22P02)
  useEffect(() => {
    if (currentUser) {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!uuidRegex.test(currentUser.id)) {
        // Deterministically map any non-UUID string to a valid RFC4122 v4 UUID format
        let hex = "";
        for (let i = 0; i < currentUser.id.length; i++) {
          hex += currentUser.id.charCodeAt(i).toString(16);
        }
        hex = hex.padEnd(32, "0").toLowerCase();
        const migratedId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
        
        const migratedUser = { ...currentUser, id: migratedId };
        setCurrentUser(migratedUser);
        localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(migratedUser));

        // Sync list of users
        const savedUsers = localStorage.getItem("NUCLEO_USERS");
        if (savedUsers) {
          try {
            const parsed: User[] = JSON.parse(savedUsers);
            const updated = (Array.isArray(parsed) ? parsed : []).map((u) => 
              u.id === currentUser.id || u.username.toLowerCase() === currentUser.username.toLowerCase()
                ? { ...u, id: migratedId }
                : u
            );
            localStorage.setItem("NUCLEO_USERS", JSON.stringify(updated));
          } catch (e) {
            console.error("Error migrating user list:", e);
          }
        }
        console.log(`Successfully migrated user ID from '${currentUser.id}' to valid stable UUID format: '${migratedId}'`);
      }
    }
  }, [currentUser?.id]);

  // Component-level function to trigger remote data synchronization
  const triggerRemoteSync = async (userRecord?: User, isBackground = false, forceAll = false) => {
    const activeUser = userRecord || currentUser;
    if (!activeUser || !activeUser.id || !String(activeUser.id).trim()) return;
    if (!isSuperDbConfigured()) return;
    
    // Guard against concurrent execution overlapping or overwriting in-flight writes
    if (isSyncingRef.current) {
      console.log("Database sync already in progress, skipping duplicate call.");
      return;
    }
    if (isBackground && hasPendingWrites()) {
      return;
    }

    try {
      isSyncingRef.current = true;
      if (!isBackground) {
        setDbSyncing(true);
      }

      const activeUserId = String(activeUser.id).trim();
      const targetCompanyId = resolveCompanyId(activeUser);
      const companyOwnerId = targetCompanyId || activeUser.owner_id || activeUserId;
      if (isValidTenantToken(targetCompanyId)) {
        realtimeManager.setCompanyId(targetCompanyId);
      }
      const prevActiveCompanyId = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
      const prevActiveUserId = localStorage.getItem("NUCLEO_ACTIVE_USER_ID");
      const isNewCompanyContext =
        (companyLoadedForUserId.current !== null && companyLoadedForUserId.current !== targetCompanyId) ||
        (prevActiveCompanyId !== null && prevActiveCompanyId !== targetCompanyId) ||
        (prevActiveUserId !== null && prevActiveUserId !== activeUserId);

      if (!companyLoadedForUserId.current) {
        companyLoadedForUserId.current = targetCompanyId;
      }
      if (targetCompanyId && prevActiveCompanyId !== targetCompanyId) {
        localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", targetCompanyId);
      }
      if (activeUserId && prevActiveUserId !== activeUserId) {
        localStorage.setItem("NUCLEO_ACTIVE_USER_ID", activeUserId);
      }

      if (isNewCompanyContext) {
        console.log(`[Data Isolation] Tenant shift detected (${companyLoadedForUserId.current} -> ${targetCompanyId}). Wiping local state for total isolation.`);
        setSales([]);
        setBudgets([]);
        setExpenses([]);
        setCatalogProducts([]);
        setBills([]);
        setCompany({ ...cleanDefaultCompanyProfile });
        setCashRegister({ currentSession: null, history: [] });
        setIsGlobalRegisterOpen(false);
        setGoalValue(0);
        setTempGoalValue("");
        setDbSavedOrcamentos([]);
        setArtQueueItems([]);
        setActiveArtAlarmItem(null);
        setCheckedLogisticsItems({});
        setDeletionAuditRecords([]);
        clearAllTenantBrowserCache({ keepAuthSession: true });
        if (targetCompanyId) {
          localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", targetCompanyId);
          realtimeManager.setCompanyId(targetCompanyId);
        }
        if (activeUserId) {
          localStorage.setItem("NUCLEO_ACTIVE_USER_ID", activeUserId);
        }
        companyLoadedForUserId.current = targetCompanyId;
        salesRef.current = [];
        budgetsRef.current = [];
        fullSalesHistoryLoadedRef.current = false;
        cashRegisterRef.current = { currentSession: null, history: [] };
      }

      console.log(`Starting ${isBackground ? "background" : "foreground"} remote sync with SuperDB (forceAll: ${forceAll || isNewCompanyContext})...`);

      // Fetch lightweight metadata first for sales and expenses (including cash register row in sales)
      let shouldSyncSales = true;
      let shouldSyncExpenses = true;
      let shouldSyncCashRegister = true;

      const initialPromises: Promise<any>[] = [];
      let metadataPromiseIndex = -1;
      let staticPromiseIndex = -1;

      // 1. Fetch sales and expenses metadata in parallel (if not forcing all)
      if (!forceAll && !isNewCompanyContext) {
        const superdb = getSuperdb();
        if (superdb) {
          metadataPromiseIndex = initialPromises.length;
          initialPromises.push(
            Promise.all([
              (async () => {
                let res = await superdb.from("sales").select("id, date, total_value, client_name").eq("company_id", targetCompanyId);
                if (res.error && isMissingColumnError(res.error, "company_id")) {
                  res = await superdb.from("sales").select("id, date, total_value, client_name").eq("user_id", companyOwnerId);
                }
                return res;
              })(),
              (async () => {
                let res = await superdb.from("expenses").select("id, date, value, description").eq("company_id", targetCompanyId);
                if (res.error && isMissingColumnError(res.error, "company_id")) {
                  res = await superdb.from("expenses").select("id, date, value, description").eq("user_id", companyOwnerId);
                }
                return res;
              })(),
            ])
          );
        }
      }

      // 2. Fetch static/configuration tables (Company Profile, Goals, Bills, Product Catalog) in parallel
      const shouldSyncStatic = !isBackground || forceAll || isNewCompanyContext || companyLoadedForUserId.current !== targetCompanyId || !company?.tradingName;
      if (shouldSyncStatic) {
        const superdb = getSuperdb();
        staticPromiseIndex = initialPromises.length;
        initialPromises.push(
          Promise.all([
            dbGetCompanyProfile(targetCompanyId || companyOwnerId),
            dbGetGoals(targetCompanyId || companyOwnerId),
            (async () => {
              if (!superdb) return { data: [], error: null };
              let res = await superdb.from("gastos_mensais").select("*").eq("company_id", targetCompanyId).order("created_at", { ascending: true });
              if (res.error && isMissingColumnError(res.error, "company_id")) {
                res = await superdb.from("gastos_mensais").select("*").eq("user_id", companyOwnerId).order("created_at", { ascending: true });
              }
              return res;
            })(),
            dbGetCatalogProducts(targetCompanyId || companyOwnerId),
          ])
        );
      }

      // Execute all initial requests concurrently!
      const initialResults = await Promise.all(initialPromises);

      // Process Metadata Results (to determine if we can skip sales / expenses full downloads)
      if (metadataPromiseIndex !== -1) {
        const metadataRes = initialResults[metadataPromiseIndex];
        if (metadataRes) {
          const [salesMetaRes, expensesMetaRes] = metadataRes;

          if (salesMetaRes && !salesMetaRes.error && Array.isArray(salesMetaRes.data)) {
            const remoteSalesMeta = salesMetaRes.data;
            const actualSalesMeta = remoteSalesMeta.filter((r: any) => {
              const sid = String(r.id || "");
              const cname = String(r.client_name || "").trim().toUpperCase();
              return (
                cname !== "CASH_REGISTER_SYNCED_STATE" &&
                !cname.startsWith("CASH_REGISTER") &&
                !sid.startsWith("cash_register_state") &&
                !sid.startsWith("quick_sales_config") &&
                !sid.startsWith("deletion_audit_log")
              );
            });
            const localSalesCombined = [...salesRef.current, ...budgetsRef.current];

            let salesMismatched = false;
            if (actualSalesMeta.length !== localSalesCombined.length) {
              salesMismatched = true;
            } else {
              const localMap = new Map<string, Sale>();
              for (const s of localSalesCombined) {
                localMap.set(s.id, s);
              }
              for (const r of actualSalesMeta) {
                const local = localMap.get(r.id);
                if (!local) {
                  salesMismatched = true;
                  break;
                }
                if (
                  getLocalDateFromISO(local.date) !== getLocalDateFromISO(r.date) ||
                  Number(local.totalValue) !== Number(r.total_value) ||
                  local.clientName !== r.client_name
                ) {
                  salesMismatched = true;
                  break;
                }
              }
            }

            if (!salesMismatched) {
              shouldSyncSales = false;
              console.log("Sales & budgets are already up-to-date (metadata match). Skipping full fetch!");
            }

            // Cash register status is synced exclusively from caixa_status, never from sales rows
            shouldSyncCashRegister = !isCloseCooldownActive() && !isOpenCooldownActive();
          }

          if (expensesMetaRes && !expensesMetaRes.error && Array.isArray(expensesMetaRes.data)) {
            const remoteExpensesMeta = expensesMetaRes.data;
            let expensesMismatched = false;
            if (remoteExpensesMeta.length !== expenses.length) {
              expensesMismatched = true;
            } else {
              const localMap = new Map<string, Expense>();
              for (const e of expenses) {
                localMap.set(e.id, e);
              }
              for (const r of remoteExpensesMeta) {
                const local = localMap.get(r.id);
                if (!local) {
                  expensesMismatched = true;
                  break;
                }
                const localVal = typeof local.value === "string" ? Number(local.value) : local.value;
                if (
                  getLocalDateFromISO(local.date) !== getLocalDateFromISO(r.date) ||
                  Number(localVal) !== Number(r.value) ||
                  local.description !== r.description
                ) {
                  expensesMismatched = true;
                  break;
                }
              }
            }

            if (!expensesMismatched) {
              shouldSyncExpenses = false;
              console.log("Expenses are already up-to-date (metadata match). Skipping full fetch!");
            }
          }
        }
      }

      // Process Static Configuration Results
      if (staticPromiseIndex !== -1) {
        const staticRes = initialResults[staticPromiseIndex];
        if (staticRes) {
          const [remoteCompany, remoteGoals, staticBillsRes, staticProductsRes] = staticRes;

          // 2.1 Company Profile (NEVER wipe loaded subscription or profile on transient empty/partial remote)
          if (remoteCompany && (remoteCompany.tradingName || remoteCompany.cnpjCpf || remoteCompany.phone || remoteCompany.logo || remoteCompany.subscriptionStatus || remoteCompany.paidUntil || remoteCompany.isLifetime)) {
            const isPartial = Boolean((remoteCompany as any)._isPartialFallback);
            setCompany((prev) => {
              const pickStr = (remote?: string | null, local?: string | null) =>
                isPartial ? (remote || local || "") : (remote ?? local ?? "");
              const mergedCompany: CompanyProfile = {
                ...prev,
                ...(isPartial ? {} : remoteCompany),
                company_id: remoteCompany.company_id || prev.company_id,
                tradingName: remoteCompany.tradingName || prev.tradingName,
                phone: pickStr(remoteCompany.phone, prev.phone),
                cep: pickStr(remoteCompany.cep, prev.cep),
                address: pickStr(remoteCompany.address, prev.address),
                number: pickStr(remoteCompany.number, prev.number),
                neighborhood: pickStr(remoteCompany.neighborhood, prev.neighborhood),
                city: pickStr(remoteCompany.city, prev.city),
                state: pickStr(remoteCompany.state, prev.state),
                cnpjCpf: pickStr(remoteCompany.cnpjCpf, prev.cnpjCpf),
                pixKey: pickStr(remoteCompany.pixKey, prev.pixKey),
                logo:
                  remoteCompany.logo !== undefined && remoteCompany.logo !== null
                    ? remoteCompany.logo
                    : isPartial
                      ? prev.logo
                      : null,
                subscriptionStatus:
                  remoteCompany.subscriptionStatus ?? remoteCompany.subscription_status ?? prev.subscriptionStatus,
                trialEndsAt:
                  remoteCompany.trialEndsAt ?? remoteCompany.trial_ends_at ?? prev.trialEndsAt,
                paidUntil:
                  remoteCompany.paidUntil ?? remoteCompany.paid_until ?? prev.paidUntil,
                lastPaymentId:
                  remoteCompany.lastPaymentId ?? remoteCompany.last_payment_id ?? prev.lastPaymentId,
                isLifetime:
                  remoteCompany.isLifetime ?? remoteCompany.is_lifetime ?? prev.isLifetime,
                is_lifetime:
                  remoteCompany.is_lifetime ?? remoteCompany.isLifetime ?? prev.is_lifetime,
              };
              if (JSON.stringify(prev) === JSON.stringify(mergedCompany)) return prev;
              try {
                localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(mergedCompany));
                if (mergedCompany.tradingName) {
                  localStorage.setItem("NUCLEO_COMPANY_TRADING_NAME", mergedCompany.tradingName);
                }
              } catch (e) {}
              return mergedCompany;
            });
          } else if (isNewCompanyContext) {
            setCompany({ ...cleanDefaultCompanyProfile });
          }

          // 2.2 Goals
          if (remoteGoals) {
            setGoalValue((prev) => prev === remoteGoals.goalValue ? prev : remoteGoals.goalValue);
            setGoalType((prev) => prev === remoteGoals.goalType ? prev : remoteGoals.goalType);
            setNotifiedGoalValue((prev) => prev === remoteGoals.notifiedGoalValue ? prev : remoteGoals.notifiedGoalValue);
            setNotifiedGoalDate((prev) => prev === remoteGoals.notifiedGoalDate ? prev : remoteGoals.notifiedGoalDate);
            
            localStorage.setItem("NUCLEO_GOAL_VALUE", String(remoteGoals.goalValue));
            localStorage.setItem("NUCLEO_GOAL_TYPE", remoteGoals.goalType);
            localStorage.setItem("NUCLEO_NOTIFIED_GOAL_VALUE", String(remoteGoals.notifiedGoalValue));
            localStorage.setItem("NUCLEO_NOTIFIED_GOAL_DATE", remoteGoals.notifiedGoalDate);
          }

          // 2.3 Monthly Bills
          if (staticBillsRes && !staticBillsRes.error && Array.isArray(staticBillsRes.data)) {
            const mappedBills: MonthlyBill[] = staticBillsRes.data.map(mapDbRowToMonthlyBill);
            setBills((prev) => {
              if (
                prev.length === mappedBills.length &&
                prev.every(
                  (b, i) =>
                    b.id === mappedBills[i].id &&
                    b.value === mappedBills[i].value &&
                    b.dueDate === mappedBills[i].dueDate &&
                    b.paidMonth === mappedBills[i].paidMonth &&
                    b.alertEnabled === mappedBills[i].alertEnabled &&
                    b.observation === mappedBills[i].observation
                )
              ) {
                return prev;
              }
              localStorage.setItem("NUCLEO_MONTHLY_BILLS", JSON.stringify(mappedBills));
              return mappedBills;
            });
          }

          // 2.4 Product Catalog
          if (Array.isArray(staticProductsRes)) {
            setCatalogProducts((prev) => {
              if (prev.length === staticProductsRes.length && prev.every((p, i) => p.id === staticProductsRes[i].id && p.currentStock === staticProductsRes[i].currentStock && p.salePrice === staticProductsRes[i].salePrice)) {
                return prev;
              }
              syncTenantProductsCache(targetCompanyId || companyOwnerId, staticProductsRes);
              return staticProductsRes;
            });
          } else if (staticProductsRes && !staticProductsRes.error && Array.isArray(staticProductsRes.data)) {
            const mappedProds: CatalogProduct[] = staticProductsRes.data.map((d: any) => {
              const cost = Number(d.cost_price ?? d.costPrice ?? d.preco_custo ?? d.valor_custo ?? 0);
              const sale = Number(d.sale_price ?? d.salePrice ?? d.preco_venda ?? d.valor_venda ?? 0);
              return {
                id: d.id,
                description: d.description || d.name || d.nome || d.descricao || "",
                costPrice: cost,
                salePrice: sale,
                profit: sale - cost,
                minStock: Number(d.min_stock ?? d.minStock ?? d.estoque_minimo ?? 0),
                currentStock: Number(d.current_stock ?? d.currentStock ?? d.estoque_atual ?? 0)
              };
            });
            setCatalogProducts((prev) => {
              if (prev.length === mappedProds.length && prev.every((p, i) => p.id === mappedProds[i].id && p.currentStock === mappedProds[i].currentStock && p.salePrice === mappedProds[i].salePrice)) {
                return prev;
              }
              syncTenantProductsCache(targetCompanyId || companyOwnerId, mappedProds);
              return mappedProds;
            });
          }
        }
      }

      // 3. Fetch actual Sales, Expenses and/or Cash Register States in parallel if they are mismatched/outdated
      const dataPromises: Promise<any>[] = [];
      let salesPromiseIdx = -1;
      let expensesPromiseIdx = -1;
      let registerPromiseIdx = -1;

      const shouldFetchFullSalesHistory = Boolean(forceAll || fullSalesHistoryLoadedRef.current);
      if (shouldSyncSales) {
        salesPromiseIdx = dataPromises.length;
        dataPromises.push(dbGetSales(companyOwnerId, { limit: shouldFetchFullSalesHistory ? 0 : 150 }));
      }
      if (shouldSyncExpenses) {
        expensesPromiseIdx = dataPromises.length;
        dataPromises.push(dbGetExpenses(companyOwnerId));
      }
      if (shouldSyncCashRegister && !isCloseCooldownActive()) {
        registerPromiseIdx = dataPromises.length;
        dataPromises.push(dbGetCashRegister(companyOwnerId));
      }

      // If we have any data to pull, execute them in parallel!
      if (dataPromises.length > 0) {
        const dataResults = await Promise.all(dataPromises);

        // If a local write started while we were fetching, skip overwriting local state
        if (isBackground && hasPendingWrites()) {
          return;
        }

        // 3.1 Sync Sales & Budgets (atomic merge by id keeping newest timestamp, excluding any cash_register rows)
        if (salesPromiseIdx !== -1) {
          const remoteSales = dataResults[salesPromiseIdx];
          if (remoteSales) {
            if (shouldFetchFullSalesHistory) {
              fullSalesHistoryLoadedRef.current = true;
            }
            const cleanRemote = (Array.isArray(remoteSales) ? remoteSales : []).filter((s: any) => {
              const cname = String(s?.clientName || "").trim().toUpperCase();
              const sid = String(s?.id || "").trim().toLowerCase();
              return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER") && !sid.startsWith("cash_register_state");
            });

            const finalSales = cleanRemote.filter((s: any) => !s.isBudget);
            const finalBudgets = cleanRemote.filter((s: any) => s.isBudget);

            // PROTEÇÃO ATÔMICA: Mesclar por ID preservando sempre o registro mais recente
            setSales((prevLocalSales) => {
              const cleanLocal = prevLocalSales.filter((s) => {
                const cname = String(s?.clientName || "").trim().toUpperCase();
                return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER");
              });
              const merged = mergeRecordsByIdLatest(cleanLocal, finalSales, { keepLocalOnly: true });

              const isSame =
                prevLocalSales.length === merged.length &&
                prevLocalSales.every(
                  (s, i) =>
                    s.id === merged[i]?.id &&
                    s.totalValue === merged[i]?.totalValue &&
                    s.balanceDue === merged[i]?.balanceDue &&
                    s.date === merged[i]?.date &&
                    s.materialEntregue === merged[i]?.materialEntregue &&
                    (s as any).updated_at === (merged[i] as any)?.updated_at
                );
              if (isSame) return prevLocalSales;

              localStorage.setItem("NUCLEO_SALES", JSON.stringify(merged));
              salesRef.current = merged;
              return merged;
            });

            setBudgets((prevLocalBudgets) => {
              const merged = mergeRecordsByIdLatest(prevLocalBudgets, finalBudgets, { keepLocalOnly: true });

              const isSame =
                prevLocalBudgets.length === merged.length &&
                prevLocalBudgets.every(
                  (b, i) =>
                    b.id === merged[i]?.id &&
                    b.totalValue === merged[i]?.totalValue &&
                    (b as any).updated_at === (merged[i] as any)?.updated_at
                );
              if (isSame) return prevLocalBudgets;

              localStorage.setItem("NUCLEO_BUDGETS", JSON.stringify(merged));
              budgetsRef.current = merged;
              return merged;
            });
          }
        }

        // 3.2 Sync Expenses (atomic merge by id keeping newest timestamp)
        if (expensesPromiseIdx !== -1) {
          const remoteExpenses = dataResults[expensesPromiseIdx];
          if (Array.isArray(remoteExpenses)) {
            setExpenses((prev) => {
              const merged = mergeRecordsByIdLatest(prev, remoteExpenses, { keepLocalOnly: true });
              const isSame =
                prev.length === merged.length &&
                prev.every(
                  (e, i) =>
                    e.id === merged[i]?.id &&
                    e.value === merged[i]?.value &&
                    e.date === merged[i]?.date &&
                    (e as any).updated_at === (merged[i] as any)?.updated_at
                );
              if (isSame) return prev;
              localStorage.setItem("NUCLEO_EXPENSES", JSON.stringify(merged));
              return merged;
            });
          }
        }

        // 3.3 Sync Cash Register (blocked during close/open cooldowns; never close from empty polling)
        if (registerPromiseIdx !== -1 && !isCloseCooldownActive() && !isOpenCooldownActive()) {
          const remote = dataResults[registerPromiseIdx];
          if (remote && remote._hasRecord) {
            const remoteTsMs = remote._updatedAt ? (new Date(remote._updatedAt).getTime() || 0) : 0;
            const localLastActionMs = getLastCashActionTimestamp();
            const isStaleRemote = remoteTsMs > 0 && localLastActionMs > 0 && remoteTsMs < localLastActionMs;

            if (!isStaleRemote) {
              const currentLocal = cashRegisterRef.current;
              const isRemoteActive = Boolean(remote._isOpen && remote.currentSession && isCashSessionActiveOrOpen(remote.currentSession));

              if (isRemoteActive) {
                const normalizedState: CashRegisterState = {
                  currentSession: remote.currentSession,
                  history: Array.isArray(remote.history) && remote.history.length > 0 ? remote.history : (currentLocal?.history || [])
                };
                setCashRegister(normalizedState);
                cashRegisterRef.current = normalizedState;
                setIsGlobalRegisterOpen(true);
                try {
                  localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(normalizedState));
                  localStorage.setItem("NUCLEO_CASH_REGISTER_ACTIVE", "true");
                } catch (e) {}
              } else if (remote._explicitlyClosed === true && !isOpenCooldownActive()) {
                const closedState: CashRegisterState = {
                  currentSession: null,
                  history: Array.isArray(remote.history) ? remote.history : (currentLocal?.history || [])
                };
                setCashRegister(closedState);
                cashRegisterRef.current = closedState;
                setIsGlobalRegisterOpen(false);
                try {
                  localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(closedState));
                  localStorage.removeItem("NUCLEO_CASH_REGISTER_ACTIVE");
                } catch (e) {}
              }
            }
          }
        }
      }

      // 4. Update the global register open status state from database (skipped during cooldowns)
      if (!isCloseCooldownActive() && !isOpenCooldownActive()) {
        await checkGlobalRegisterStatus(targetCompanyId || companyOwnerId);
      }

      console.log(`SuperDB remote sync completed successfully! (${isBackground ? "background" : "foreground"})`);

      // Play upbeat startup sound only for first/manual sync
      if (!isBackground && soundEnabled) {
        setTimeout(() => {
          playLoginBeep();
        }, 500);
      }
    } finally {
      if (!isBackground) {
        setDbSyncing(false);
      }
      setIsInitialLoading(false);
      isSyncingRef.current = false;
    }
  };

  // Auto-sync remote data from SuperDB once on database session start / user ID change
  const initialSyncDoneForUserRef = useRef<string | null>(null);
  useEffect(() => {
    if (currentUser?.id && initialSyncDoneForUserRef.current !== currentUser.id) {
      initialSyncDoneForUserRef.current = currentUser.id;
      triggerRemoteSync(currentUser, true, true);
    }
  }, [currentUser?.id]);

  // --- Fila de Artes & Lembretes: load + 15-second alarm polling ---
  const refreshArtQueue = useCallback(async () => {
    if (!currentUser?.id) return;
    const ownerOrCompany = resolveCompanyId(currentUser);
    if (!ownerOrCompany) return;
    setArtQueueLoading(true);
    try {
      const list = await dbGetArtQueue(ownerOrCompany);
      setArtQueueItems(Array.isArray(list) ? list : []);
    } catch (err) {
      console.warn("[ArtQueue] Erro ao carregar fila:", err);
    } finally {
      setArtQueueLoading(false);
    }
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  useEffect(() => {
    if (!currentUser?.id) {
      setArtQueueItems([]);
      setActiveArtAlarmItem(null);
      lastRungArtAlarmKeyRef.current = null;
      return;
    }
    refreshArtQueue();
  }, [currentUser?.id, refreshArtQueue]);

  useEffect(() => {
    if (!currentUser?.id) return;

    const evaluateArtAlarms = () => {
      const nowMs = Date.now();
      const dueItems = sortArtQueueItems(
        (Array.isArray(artQueueItems) ? artQueueItems : []).filter(
          (item) =>
            item.status === "pendente" &&
            item.horario_aviso &&
            !Number.isNaN(new Date(item.horario_aviso).getTime()) &&
            new Date(item.horario_aviso).getTime() <= nowMs
        )
      );

      if (dueItems.length > 0) {
        const nextDue = dueItems[0];
        setActiveArtAlarmItem(nextDue);
        const alarmKey = `${nextDue.id}:${nextDue.horario_aviso}`;
        if (lastRungArtAlarmKeyRef.current !== alarmKey) {
          lastRungArtAlarmKeyRef.current = alarmKey;
          if (soundEnabled) {
            playArtReminderChime();
          }
        }
      } else {
        setActiveArtAlarmItem(null);
      }
    };

    evaluateArtAlarms();
    const timer = setInterval(evaluateArtAlarms, 15000);
    return () => clearInterval(timer);
  }, [currentUser?.id, artQueueItems, soundEnabled]);

  const handleAddArtQueueItem = async (payload: {
    cliente: string;
    servico: string;
    observacao?: string;
    horario_aviso: string;
  }): Promise<boolean> => {
    const ownerOrCompany = resolveCompanyId(currentUser);
    const res = await dbSaveArtQueueItem(
      {
        cliente: payload.cliente,
        servico: payload.servico,
        observacao: payload.observacao,
        horario_aviso: payload.horario_aviso,
        status: "pendente",
        created_by: currentUser?.name || currentUser?.username || ""
      },
      currentUser?.id || ownerOrCompany
    );
    setArtQueueItems((prev) =>
      sortArtQueueItems([...(Array.isArray(prev) ? prev : []).filter((x) => x.id !== res.item.id), res.item])
    );
    if (!res.success && res.error) {
      addToast(`Arte salva localmente (aviso SuperDB: ${res.error})`, "warning");
    } else {
      addToast(`Arte de "${res.item.cliente}" adicionada à fila!`, "success");
    }
    return true;
  };

  const handleChangeArtQueueStatus = async (id: string, status: ArtQueueStatus): Promise<void> => {
    const ownerOrCompany = resolveCompanyId(currentUser);
    const targetItem = (Array.isArray(artQueueItems) ? artQueueItems : []).find((it) => it.id === id);
    const statusLabels: Record<string, string> = {
      pendente: "Pendente",
      enviada: "Arte Enviada",
      aprovada: "Aprovada",
      finalizada: "Finalizada",
      producao: "Em Produção",
      concluida: "Concluída",
    };
    const friendlyStage = statusLabels[status] || String(status).toUpperCase();
    setArtQueueItems((prev) =>
      sortArtQueueItems(
        (Array.isArray(prev) ? prev : []).map((it) =>
          it.id === id ? { ...it, status, updated_at: new Date().toISOString() } : it
        )
      )
    );
    if (activeArtAlarmItem?.id === id && status !== "pendente") {
      setActiveArtAlarmItem(null);
      lastRungArtAlarmKeyRef.current = null;
    }
    const res = await dbUpdateArtQueueItem(id, { status }, currentUser?.id || ownerOrCompany);
    if (!res.success && res.error) {
      addToast(`Status atualizado localmente (${res.error})`, "warning");
    } else {
      addToast(
        `Fila de Artes: "${targetItem?.cliente || "Pedido"}" movido para ${friendlyStage}.`,
        "status"
      );
    }
  };

  const handleSnoozeArtAlarm15Min = async (item: ArtQueueItem): Promise<void> => {
    const ownerOrCompany = resolveCompanyId(currentUser);
    const nextIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    setActiveArtAlarmItem(null);
    lastRungArtAlarmKeyRef.current = null;
    setArtQueueItems((prev) =>
      sortArtQueueItems(
        (Array.isArray(prev) ? prev : []).map((it) =>
          it.id === item.id ? { ...it, horario_aviso: nextIso, updated_at: new Date().toISOString() } : it
        )
      )
    );
    await dbUpdateArtQueueItem(item.id, { horario_aviso: nextIso }, currentUser?.id || ownerOrCompany);
    addToast(`Lembrete de "${item.cliente}" adiado em 15 minutos.`, "info");
  };

  const handleDeleteArtQueueItem = async (id: string): Promise<void> => {
    const ownerOrCompany = resolveCompanyId(currentUser);
    const targetItem = (Array.isArray(artQueueItems) ? artQueueItems : []).find((it) => it.id === id);
    setArtQueueItems((prev) => (Array.isArray(prev) ? prev : []).filter((it) => it.id !== id));
    if (activeArtAlarmItem?.id === id) {
      setActiveArtAlarmItem(null);
      lastRungArtAlarmKeyRef.current = null;
    }
    await dbDeleteArtQueueItem(id, currentUser?.id || ownerOrCompany);
    addToast(
      `Arte de "${targetItem?.cliente || "Item"}" removida da fila.`,
      "deleted"
    );
  };

  const handleSendArtToPdv = (item: ArtQueueItem) => {
    clearNovaVendaDraftStorage();
    setActiveEditingSale(null);
    setPreselectedClient({
      name: item.cliente,
      serviceDescription: item.servico,
      notes: item.observacao
    });
    setShowArtQueueModal(false);
    handleSwitchTab("sale", undefined, { preserveIncomingData: true });
    addToast(`"${item.cliente} - ${item.servico}" preenchido no PDV!`, "success");
  };

  const artQueuePendingCount = useMemo(
    () =>
      (Array.isArray(artQueueItems) ? artQueueItems : []).filter(
        (item) => item.status === "pendente" || item.status === "enviada"
      ).length,
    [artQueueItems]
  );

  // Write-Ahead Logging (WAL) Flush Worker: Guarantees zero data loss even after power outage or network drop
  useEffect(() => {
    if (!currentUser) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;

    const runSalesWalFlush = () => {
      if (isSuperDbConfigured()) {
        flushSalesWalQueue(companyOwnerId, dbSaveSale, dbDeleteSale)
          .then((result) => {
            if (result.synced > 0) {
              console.log(`[WAL Worker] Successfully recovered and flushed ${result.synced} uncommitted sale transactions to SuperDB.`);
              addToast(`🔄 WAL: ${result.synced} venda(s) recuperada(s) e salvas no banco com sucesso!`, "success");
            }
          })
          .catch((err) => console.error("[WAL Worker Error]:", err));
      }
    };

    // Run WAL flush immediately on mount / login / reconnect
    runSalesWalFlush();

    const handleOnline = () => {
      console.log("[WAL Worker] Connection restored. Flushing WAL queue...");
      runSalesWalFlush();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("sales_wal_updated", runSalesWalFlush as any);
    const interval = setInterval(runSalesWalFlush, 15000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("sales_wal_updated", runSalesWalFlush as any);
      clearInterval(interval);
    };
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  // Lightweight Offline Continuity: network status + offline_sync_queue count + silent background mirrors + auto-flush on reconnect
  const [isBrowserConnected, setIsBrowserConnected] = useState<boolean>(() => isBrowserOnline());
  const [offlinePendingCount, setOfflinePendingCount] = useState<number>(0);

  useEffect(() => {
    const companyOwnerId = currentUser ? resolveCompanyId(currentUser) : undefined;
    setOfflinePendingCount(getOfflineSyncCount(companyOwnerId));

    const handleOnlineState = () => setIsBrowserConnected(true);
    const handleOfflineState = () => setIsBrowserConnected(false);

    window.addEventListener("online", handleOnlineState);
    window.addEventListener("offline", handleOfflineState);
    const unsubQueue = subscribeOfflineQueue((count) => {
      setOfflinePendingCount(count);
    }, companyOwnerId);

    return () => {
      window.removeEventListener("online", handleOnlineState);
      window.removeEventListener("offline", handleOfflineState);
      unsubQueue();
    };
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  // Auto-flush offline_sync_queue silently when connection returns (and once after login if pending items exist)
  useEffect(() => {
    if (!currentUser || !isSuperDbConfigured()) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;

    const runOfflineQueueFlush = async () => {
      if (!isBrowserOnline()) return;
      if (getOfflineSyncCount(companyOwnerId) === 0) return;
      const result = await flushOfflineSyncQueue(companyOwnerId, {
        saveSale: dbSaveSale,
        saveOrcamento: dbSaveOrcamento,
        saveCliente: dbSaveCliente,
      });
      setOfflinePendingCount(result.remaining);
      if (result.synced > 0) {
        addToast(
          `Conexão restaurada! ${result.synced} ${result.synced === 1 ? "registro sincronizado" : "registros sincronizados"} com o SuperDB.`,
          "success"
        );
        window.dispatchEvent(new CustomEvent("app_remote_sync", { detail: { event: "sync" } }));
      }
    };

    runOfflineQueueFlush();
    const onReconnect = () => {
      void runOfflineQueueFlush();
    };
    window.addEventListener("online", onReconnect);
    return () => window.removeEventListener("online", onReconnect);
  }, [currentUser?.id, currentUser?.company_id, currentUser?.owner_id]);

  // Silent non-blocking background mirrors (read reserve if Wi-Fi drops mid-shift)
  useEffect(() => {
    if (!currentUser || isInitialLoading) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;
    saveOfflineMirror("vendas", companyOwnerId, sales);
  }, [sales, currentUser?.id, currentUser?.company_id, currentUser?.owner_id, isInitialLoading]);

  useEffect(() => {
    if (!currentUser || isInitialLoading) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;
    saveOfflineMirror("despesas", companyOwnerId, expenses);
  }, [expenses, currentUser?.id, currentUser?.company_id, currentUser?.owner_id, isInitialLoading]);

  useEffect(() => {
    if (!currentUser || isInitialLoading) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;
    saveOfflineMirror("produtos", companyOwnerId, catalogProducts);
  }, [catalogProducts, currentUser?.id, currentUser?.company_id, currentUser?.owner_id, isInitialLoading]);

  useEffect(() => {
    if (!currentUser || isInitialLoading) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;
    if (budgets.length > 0) {
      saveOfflineMirror("orcamentos", companyOwnerId, budgets);
    }
  }, [budgets, currentUser?.id, currentUser?.company_id, currentUser?.owner_id, isInitialLoading]);

  // Active real-time background sync loop to keep data perfectly synchronized across multiple machines (every 45s fallback)
  useEffect(() => {
    if (!currentUser?.id || !isSuperDbConfigured()) return;

    const syncInterval = setInterval(() => {
      triggerRemoteSync(currentUser, true);
    }, 20000); // Polls every 20 seconds in the background as a lightweight connection-drop failsafe

    return () => {
      clearInterval(syncInterval);
    };
  }, [currentUser?.id]);

  // Automatic cash register auto-closing COMPLETELY DISABLED: Cash register stays open until manually closed by user
  useEffect(() => {
    // Intentionally left empty - cash register must remain open once opened until manual closure
  }, []);

  const fetchSalesTimeoutRef = useRef<any>(null);
  const fetchExpensesTimeoutRef = useRef<any>(null);

  // Busca e sincroniza vendas e orçamentos da tabela 'sales' em tempo real (atômico, com paginação inicial de 150)
  const fetchSales = useCallback(async (immediate = false, fetchAll = false) => {
    if (!currentUser?.id || !isSuperDbConfigured()) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;

    const doFetch = async () => {
      if (!fetchAll && hasPendingWrites()) return;
      try {
        const shouldLoadAll = Boolean(fetchAll || fullSalesHistoryLoadedRef.current);
        const remoteSales = await dbGetSales(companyOwnerId, { limit: shouldLoadAll ? 0 : 150 });
        if (!fetchAll && hasPendingWrites()) return;
        if (remoteSales) {
          if (shouldLoadAll) {
            fullSalesHistoryLoadedRef.current = true;
          }
          const cleanRemote = (Array.isArray(remoteSales) ? remoteSales : []).filter((s: any) => {
            const cname = String(s?.clientName || "").trim().toUpperCase();
            const sid = String(s?.id || "").trim().toLowerCase();
            return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER") && !sid.startsWith("cash_register_state");
          });

          const finalSales = cleanRemote.filter((s: any) => !s.isBudget);
          const finalBudgets = cleanRemote.filter((s: any) => s.isBudget);

          setSales((prevLocalSales) => {
            const cleanLocal = prevLocalSales.filter((s) => {
              const cname = String(s?.clientName || "").trim().toUpperCase();
              return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER");
            });
            const merged = mergeRecordsByIdLatest(cleanLocal, finalSales, { keepLocalOnly: true });
            const isSame =
              prevLocalSales.length === merged.length &&
              prevLocalSales.every(
                (s, i) =>
                  s.id === merged[i]?.id &&
                  s.totalValue === merged[i]?.totalValue &&
                  s.balanceDue === merged[i]?.balanceDue &&
                  s.date === merged[i]?.date &&
                  s.materialEntregue === merged[i]?.materialEntregue &&
                  s.clientName === merged[i]?.clientName &&
                  s.motoboyCost === merged[i]?.motoboyCost &&
                  s.deliveryAddress === merged[i]?.deliveryAddress &&
                  (s as any).updated_at === (merged[i] as any)?.updated_at
              );
            if (isSame) return prevLocalSales;
            localStorage.setItem("NUCLEO_SALES", JSON.stringify(merged));
            salesRef.current = merged;
            return merged;
          });

          setBudgets((prevLocalBudgets) => {
            const merged = mergeRecordsByIdLatest(prevLocalBudgets, finalBudgets, { keepLocalOnly: true });
            const isSame =
              prevLocalBudgets.length === merged.length &&
              prevLocalBudgets.every(
                (b, i) =>
                  b.id === merged[i]?.id &&
                  b.totalValue === merged[i]?.totalValue &&
                  b.clientName === merged[i]?.clientName &&
                  (b as any).updated_at === (merged[i] as any)?.updated_at
              );
            if (isSame) return prevLocalBudgets;
            localStorage.setItem("NUCLEO_BUDGETS", JSON.stringify(merged));
            budgetsRef.current = merged;
            return merged;
          });
        }
      } catch (err) {
        console.error("[Realtime] Erro ao buscar vendas via fetchSales:", err);
      }
    };

    if (immediate) {
      if (fetchSalesTimeoutRef.current) clearTimeout(fetchSalesTimeoutRef.current);
      await doFetch();
    } else {
      if (fetchSalesTimeoutRef.current) clearTimeout(fetchSalesTimeoutRef.current);
      fetchSalesTimeoutRef.current = setTimeout(doFetch, 300);
    }
  }, [currentUser]);

  // Busca e sincroniza despesas da tabela 'expenses' em tempo real (com debounce e merge atômico)
  const fetchExpenses = useCallback(async (immediate = false) => {
    if (!currentUser?.id || !isSuperDbConfigured()) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) return;

    const doFetch = async () => {
      if (hasPendingWrites()) return;
      try {
        const remoteExpenses = await dbGetExpenses(companyOwnerId);
        if (hasPendingWrites()) return;
        if (remoteExpenses) {
          setExpenses((prev) => {
            const merged = mergeRecordsByIdLatest(prev, remoteExpenses, { keepLocalOnly: true });
            const isSame =
              prev.length === merged.length &&
              prev.every(
                (e, i) =>
                  e.id === merged[i]?.id &&
                  e.value === merged[i]?.value &&
                  e.date === merged[i]?.date &&
                  (e as any).updated_at === (merged[i] as any)?.updated_at
              );
            if (isSame) return prev;
            localStorage.setItem("NUCLEO_EXPENSES", JSON.stringify(merged));
            return merged;
          });
        }
      } catch (err) {
        console.error("[Realtime] Erro ao buscar despesas via fetchExpenses:", err);
      }
    };

    if (immediate) {
      if (fetchExpensesTimeoutRef.current) clearTimeout(fetchExpensesTimeoutRef.current);
      await doFetch();
    } else {
      if (fetchExpensesTimeoutRef.current) clearTimeout(fetchExpensesTimeoutRef.current);
      fetchExpensesTimeoutRef.current = setTimeout(doFetch, 300);
    }
  }, [currentUser]);

  // Estado e contagem de rascunhos para o usuário administrador exclusivo (sistemadevendaadm@gmail.com)
  const [isApplyingStructure, setIsApplyingStructure] = useState<boolean>(false);

  const pendingDraftsCount = useMemo(() => {
    if (currentUser?.email?.toLowerCase().trim() !== "sistemadevendaadm@gmail.com") return 0;
    return (Array.isArray(catalogProducts) ? catalogProducts : []).filter((p) => p.status === "rascunho" || p.is_draft).length;
  }, [currentUser, catalogProducts]);

  // Handler para receber e aplicar estrutura do sistema publicada dentro da mesma empresa
  const handleApplyRemoteSystemStructure = useCallback((payload: any) => {
    const activeCompanyId = resolveCompanyId(currentUser);
    const payloadCompanyId = String(payload?.company_id || payload?.dados_estrutura?.companyId || "").trim();
    if (!activeCompanyId || (payloadCompanyId && payloadCompanyId !== activeCompanyId)) {
      return;
    }
    console.log("[Client Realtime] Recebida atualização da estrutura global (configuracoes_sistema):", payload);

    // 1. Se o payload contém snapshot dos produtos, aplica de imediato na memória e armazenamento local
    if (payload?.dados_estrutura?.produtos && Array.isArray(payload.dados_estrutura.produtos)) {
      const newProds = payload.dados_estrutura.produtos;
      setCatalogProducts(newProds);
      syncTenantProductsCache(activeCompanyId, newProds);
    } else {
      // Recarrega catálogo de produtos do SuperDB
      dbGetCatalogProducts(activeCompanyId).then((prods) => {
        if (Array.isArray(prods)) {
          setCatalogProducts(prods);
          syncTenantProductsCache(activeCompanyId, prods);
        }
      }).catch(console.warn);
    }

    // 2. Se contém snapshot do perfil da empresa / configurações globais
    if (payload?.dados_estrutura?.company) {
      setCompany((prev) => ({ ...prev, ...payload.dados_estrutura.company }));
      try {
        localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(payload.dados_estrutura.company));
      } catch (e) {}
    }

    // 3. Dispara eventos locais para atualização reativa de outros módulos da aplicação
    window.dispatchEvent(new CustomEvent("products_remote_sync", { detail: payload }));
    window.dispatchEvent(new CustomEvent("app_remote_sync", { detail: { table: "configuracoes_sistema", payload } }));

    addToast("✨ Nova estrutura do sistema aplicada com sucesso em tempo real!", "success");
    playAlertSound("info");
  }, [currentUser, addToast, playAlertSound]);

  // Ação exclusiva do administrador (sistemadevendaadm@gmail.com) para aplicar a nova estrutura global
  const handleApplyNewStructure = async () => {
    if (currentUser?.email?.toLowerCase().trim() !== "sistemadevendaadm@gmail.com") {
      addToast("Apenas o administrador do sistema (sistemadevendaadm@gmail.com) pode aplicar a nova estrutura.", "error");
      return;
    }

    const confirmApply = window.confirm(
      "🚀 APLICAR NOVA ESTRUTURA GLOBAL\n\n" +
      "Esta ação atualizará a tabela global 'configuracoes_sistema' no SuperDB para ativa e aplicará todas as modificações estruturais e novos produtos instantaneamente para todas as telas dos clientes em tempo real via SuperDB Realtime.\n\n" +
      "Deseja aplicar agora?"
    );
    if (!confirmApply) return;

    setIsApplyingStructure(true);
    try {
      const activeProducts = (Array.isArray(catalogProducts) ? catalogProducts : []).map((p) => ({
        ...p,
        status: "ativo",
        is_draft: false
      }));

      const structureSnapshot = {
        produtos: activeProducts,
        company: company,
        appliedBy: currentUser.email,
        timestamp: Date.now()
      };

      const res = await dbPublishSystemStructure(currentUser.email, structureSnapshot);

      // Atualiza produtos em memória para o administrador
      setCatalogProducts(activeProducts);
      syncTenantProductsCache(resolveCompanyId(currentUser), activeProducts);

      addToast(
        `🚀 Nova estrutura ativada com sucesso! ${res.countPublished > 0 ? `${res.countPublished} produto(s) ativados. ` : ""}Todas as telas dos clientes foram sincronizadas em tempo real.`,
        "success"
      );
      playAlertSound("success");
    } catch (err: any) {
      console.error("Erro ao aplicar nova estrutura no SuperDB:", err);
      addToast("Falha ao aplicar nova estrutura: " + (err?.message || "Erro desconhecido"), "error");
    } finally {
      setIsApplyingStructure(false);
    }
  };

  // Multi-terminal sync via localStorage & custom window events (WebSocket .channel disabled)
  useEffect(() => {
    if (!currentUser || !currentUser.id) return;

    const handleExpensesSync = () => {
      fetchExpenses();
    };
    const handleProductsSync = () => {
      triggerRemoteSync(currentUser, true, true);
    };
    const handleBillsSync = () => {
      fetchMonthlyBillsFromSuperDb(currentUser)
        .then((remoteBills) => {
          if (remoteBills) {
            setBills(remoteBills);
            try {
              localStorage.setItem("NUCLEO_MONTHLY_BILLS", JSON.stringify(remoteBills));
            } catch {}
          }
        })
        .catch(() => {});
    };

    window.addEventListener("expenses_remote_sync", handleExpensesSync);
    window.addEventListener("products_remote_sync", handleProductsSync);
    window.addEventListener("bills_remote_sync", handleBillsSync);

    return () => {
      window.removeEventListener("expenses_remote_sync", handleExpensesSync);
      window.removeEventListener("products_remote_sync", handleProductsSync);
      window.removeEventListener("bills_remote_sync", handleBillsSync);
    };
  }, [currentUser, fetchExpenses]);

  // Sincronização multi-terminal garantida diretamente via SuperDB Realtime (sem SSE / rotas Vercel legadas)

  // Listener para eventos de sincronização remota via window custom events (app_remote_sync)
  useEffect(() => {
    if (!currentUser?.id) return;
    const handleRemoteEvent = (evt: any) => {
      const d = evt.detail;
      if (
        d?.event === "system_structure_published" ||
        d?.event === "structure_applied" ||
        d?.table === "configuracoes_sistema"
      ) {
        handleApplyRemoteSystemStructure(d?.data || d?.payload || d);
      }
    };
    window.addEventListener("app_remote_sync" as any, handleRemoteEvent);
    return () => {
      window.removeEventListener("app_remote_sync" as any, handleRemoteEvent);
    };
  }, [currentUser?.id, handleApplyRemoteSystemStructure]);

  // Instant Real-Time Cross-Terminal Synchronizer (SSE Stream + Custom Event Bus)
  useEffect(() => {
    if (!currentUser?.id) return;
    const targetCompanyId = resolveCompanyId(currentUser);
    const companyOwnerId = targetCompanyId || currentUser.owner_id || currentUser.id;
    if (!companyOwnerId && !targetCompanyId) return;

    // 1. Window custom event listener for cash register sync
    const handleCashRegisterSync = (evt: any) => {
      const detail = evt.detail;
      if (detail?.state) {
        const remoteState = detail.state;
        const isOpen = !!remoteState.currentSession && isCashSessionActiveOrOpen(remoteState.currentSession);
        if (isOpen && isCloseCooldownActive()) return;
        if (!isOpen && isOpenCooldownActive()) return;
        setCashRegister(remoteState);
        cashRegisterRef.current = remoteState;
        setIsGlobalRegisterOpen(isOpen);
        try {
          localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(remoteState));
        } catch (e) {}
      } else if (detail?.closed) {
        if (isOpenCooldownActive()) return;
        setIsGlobalRegisterOpen(false);
        setCashRegister((prev) => {
          const updated = { ...prev, currentSession: null };
          cashRegisterRef.current = updated;
          try { localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated)); } catch (e) {}
          return updated;
        });
      } else if (detail?.session) {
        if (isCloseCooldownActive()) return;
        const s = detail.session;
        setIsGlobalRegisterOpen(true);
        setCashRegister((prev) => {
          const updated: CashRegisterState = {
            currentSession: {
              id: s.id || `session_${Date.now()}`,
              status: "aberto",
              valorAbertura: Number(s.valorAbertura) || 0,
              dataAbertura: s.dataAbertura || new Date().toISOString(),
              operador: s.operador || currentUser.name || "Operador"
            },
            history: prev?.history || []
          };
          cashRegisterRef.current = updated;
          try { localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated)); } catch (e) {}
          return updated;
        });
      }
    };

    // 2. Window custom event listener for sales sync
    const handleSalesSync = () => {
      fetchSales();
    };

    // 2.1 Window custom event listener for full backup restore sync
    const handleBackupRestored = async () => {
      console.log("[App.tsx] backup_restored_sync received, refreshing company profile & data live...");
      try {
        const localSaved = localStorage.getItem("NUCLEO_COMPANY_PROFILE");
        if (localSaved) {
          const parsed = JSON.parse(localSaved);
          if (parsed && (parsed.tradingName || parsed.nome)) {
            if (!parsed.logo) {
              try {
                const { getIndexedDbItem } = await import("./utils/indexedDb");
                const dbLogo = await getIndexedDbItem<string>("NUCLEO_COMPANY_LOGO");
                if (dbLogo) parsed.logo = dbLogo;
              } catch (e) {}
            }
            setCompany(parsed);
          }
        }
      } catch (e) {}

      try {
        const localSales = localStorage.getItem("NUCLEO_SALES");
        if (localSales) {
          const parsed = JSON.parse(localSales);
          if (Array.isArray(parsed)) {
            setSales(parsed);
            salesRef.current = parsed;
          }
        }
        const localBudgets = localStorage.getItem("NUCLEO_BUDGETS");
        if (localBudgets) {
          const parsed = JSON.parse(localBudgets);
          if (Array.isArray(parsed)) {
            setBudgets(parsed);
            budgetsRef.current = parsed;
          }
        }
      } catch (e) {}

      try {
        const tenantProdKey = getTenantProductsStorageKey(resolveCompanyId(currentUser));
        const localProds = tenantProdKey ? localStorage.getItem(tenantProdKey) : null;
        if (localProds) {
          const parsed = JSON.parse(localProds);
          if (Array.isArray(parsed)) setCatalogProducts(parsed);
        }
      } catch (e) {}

      try {
        const localExp = localStorage.getItem("NUCLEO_EXPENSES");
        if (localExp) {
          const parsed = JSON.parse(localExp);
          if (Array.isArray(parsed)) setExpenses(parsed);
        }
      } catch (e) {}

      if (currentUser) {
        triggerRemoteSync(currentUser, false, true);
      }
    };

    window.addEventListener("cash_register_remote_sync" as any, handleCashRegisterSync);
    window.addEventListener("sales_remote_sync" as any, handleSalesSync);
    window.addEventListener("backup_restored_sync" as any, handleBackupRestored);

    // 3. Real-Time Engine (WebSocket + SSE) for instant synchronization across all open links and terminals
    realtimeManager.setCompanyId(targetCompanyId || companyOwnerId);

    const handleRealtimeDispatch = (evType: string, data: any = {}) => {
      try {
        if (evType === "cash_register_updated" || evType === "cash_register_broadcast") {
          const currentIsOpen = !!cashRegisterRef.current?.currentSession && isCashSessionActiveOrOpen(cashRegisterRef.current.currentSession);
          const evTs = data?.updated_at ? new Date(data.updated_at).getTime() : 0;
          const localLastMs = getLastCashActionTimestamp();
          if (evTs > 0 && localLastMs > 0 && evTs < localLastMs) return;

          if (data.state) {
            const remoteState = data.state;
            const isOpen = !!remoteState.currentSession && isCashSessionActiveOrOpen(remoteState.currentSession);
            if (isOpen && isCloseCooldownActive()) return;
            if (!isOpen && isOpenCooldownActive()) return;
            if (evTs > 0) recordLastCashActionTimestamp(evTs);
            setCashRegister(remoteState);
            cashRegisterRef.current = remoteState;
            setIsGlobalRegisterOpen(isOpen);
            if (isOpen) {
              if (!currentIsOpen) {
                setIsStandbyActive(false);
                addToast("🔓 Caixa aberto! Sistema liberado para todos os computadores em tempo real.", "success");
              }
              if (!isExitCashCheckActiveRef.current && !currentIsOpen) {
                setShowCashRegisterModal(false);
              }
            } else {
              if (currentIsOpen) {
                addToast("🔒 Caixa encerrado em outro terminal.", "info");
              }
            }
            try {
              localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(remoteState));
            } catch (e) {}
          } else if (data.session) {
            if (isCloseCooldownActive()) return;
            if (evTs > 0) recordLastCashActionTimestamp(evTs);
            const s = data.session;
            setIsGlobalRegisterOpen(true);
            if (!isExitCashCheckActiveRef.current && !currentIsOpen) {
              setShowCashRegisterModal(false);
            }
            if (!currentIsOpen) {
              setIsStandbyActive(false);
              addToast(`🔓 Caixa aberto por ${s.operador || "Operador"}! Sincronizado em tempo real.`, "success");
            }
            setCashRegister((prev) => {
              const updated: CashRegisterState = {
                currentSession: {
                  id: s.id || `session_${Date.now()}`,
                  status: "aberto",
                  valorAbertura: Number(s.valorAbertura) || 0,
                  dataAbertura: s.dataAbertura || new Date().toISOString(),
                  operador: s.operador || "Operador"
                },
                history: prev?.history || []
              };
              cashRegisterRef.current = updated;
              try { localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated)); } catch (e) {}
              return updated;
            });
          } else if (data.closed) {
            if (isOpenCooldownActive()) return;
            if (evTs > 0) recordLastCashActionTimestamp(evTs);
            setIsGlobalRegisterOpen(false);
            if (currentIsOpen) {
              addToast("🔒 Caixa encerrado em outro terminal.", "info");
            }
            setCashRegister((prev) => {
              const updated = { ...prev, currentSession: null };
              cashRegisterRef.current = updated;
              try { localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updated)); } catch (e) {}
              return updated;
            });
          } else if (!isCloseCooldownActive() && !isOpenCooldownActive()) {
            checkGlobalRegisterStatus(companyOwnerId);
          }
          window.dispatchEvent(new CustomEvent("cash_register_remote_sync", { detail: data }));
        } else if (evType === "sales_updated" || evType === "sales_broadcast") {
          if (data.deletedId) {
            setSales((prev) => prev.filter((s) => s.id !== data.deletedId));
            setBudgets((prev) => prev.filter((b) => b.id !== data.deletedId));
          } else if (data.sale) {
            const s = data.sale;
            if (s.isBudget) {
              setBudgets((prev) => [s, ...prev.filter((b) => b.id !== s.id)]);
            } else {
              setSales((prev) => [s, ...prev.filter((item) => item.id !== s.id)]);
            }
          }
          fetchSales(true);
          window.dispatchEvent(new CustomEvent("sales_remote_sync", { detail: data }));
          if (companyOwnerId && isSuperDbConfigured()) {
            dbGetCatalogProducts(companyOwnerId).then((prods) => {
              if (Array.isArray(prods)) {
                setCatalogProducts(prods);
                syncTenantProductsCache(companyOwnerId, prods);
              }
            }).catch(() => {});
          }
        } else if (evType === "expenses_updated" || evType === "expenses_broadcast") {
          if (data.deletedId) {
            setExpenses((prev) => prev.filter((ex) => ex.id !== data.deletedId));
          } else if (data.expense) {
            setExpenses((prev) => [data.expense, ...prev.filter((ex) => ex.id !== data.expense.id)]);
          }
          fetchExpenses(true);
          window.dispatchEvent(new CustomEvent("expenses_remote_sync", { detail: data }));
        } else if (evType === "products_updated" || evType === "products_broadcast") {
          if (data.deletedId) {
            setCatalogProducts((prev) => {
              const next = prev.filter((p) => p.id !== data.deletedId);
              syncTenantProductsCache(companyOwnerId, next);
              return next;
            });
          } else if (data.product) {
            setCatalogProducts((prev) => [data.product, ...prev.filter((p) => p.id !== data.product.id)]);
          } else if (data.productId && data.newStock !== undefined) {
            setCatalogProducts((prev) =>
              prev.map((p) => (p.id === data.productId ? { ...p, currentStock: data.newStock } : p))
            );
          }
          window.dispatchEvent(new CustomEvent("products_remote_sync", { detail: data }));
          if (companyOwnerId && isSuperDbConfigured()) {
            dbGetCatalogProducts(companyOwnerId).then((prods) => {
              if (Array.isArray(prods)) {
                setCatalogProducts(prods);
                syncTenantProductsCache(companyOwnerId, prods);
              }
            }).catch(() => {});
          }
        } else if (evType === "clients_updated" || evType === "clients_broadcast") {
          window.dispatchEvent(new CustomEvent("clients_remote_sync", { detail: data }));
        } else if (evType === "gastos_mensais_updated" || evType === "bills_updated") {
          window.dispatchEvent(new CustomEvent("bills_remote_sync", { detail: data }));
          window.dispatchEvent(new CustomEvent("app_remote_sync", { detail: data }));
        } else if (evType === "quick_sales_updated") {
          window.dispatchEvent(new CustomEvent("quick_sales_remote_sync", { detail: data }));
        } else if (evType === "company_profile_updated") {
          const profile = data?.profile || data;
          if (profile && (profile.tradingName || profile.trading_name)) {
            const { cleanBusinessHours, extractedSettings } = extractSettingsFromBusinessHours(
              profile.businessHours || profile.business_hours
            );
            const mappedProfile: CompanyProfile = {
              tradingName: profile.tradingName || profile.trading_name || "",
              phone: profile.phone || profile.telefone || "",
              cep: profile.cep || "",
              address: profile.address || profile.endereco || "",
              number: profile.number || profile.numero || "",
              neighborhood: profile.neighborhood || profile.bairro || "",
              city: profile.city || profile.cidade || "",
              state: profile.state || profile.estado || profile.uf || "",
              cnpjCpf: profile.cnpjCpf || profile.cnpj_cpf || "",
              logo:
                (profile.logo_url && String(profile.logo_url).startsWith("http") ? profile.logo_url : null) ||
                (profile.logo && String(profile.logo).startsWith("http") ? profile.logo : null) ||
                profile.logo_url ||
                profile.logo ||
                null,
              pixKey: profile.pixKey || profile.pix_key || "",
              ...extractedSettings,
              ...(profile.openingTime !== undefined ? { openingTime: profile.openingTime } : {}),
              ...(profile.closingTime !== undefined ? { closingTime: profile.closingTime } : {}),
              ...(profile.goalsReminderEnabled !== undefined ? { goalsReminderEnabled: profile.goalsReminderEnabled } : {}),
              ...(profile.goalsReminderTime !== undefined ? { goalsReminderTime: profile.goalsReminderTime } : {}),
              ...(profile.autoBackupDownloadEnabled !== undefined ? { autoBackupDownloadEnabled: profile.autoBackupDownloadEnabled } : {}),
              ...(profile.dailyAutoBackupEnabled !== undefined ? { dailyAutoBackupEnabled: profile.dailyAutoBackupEnabled } : {}),
              ...(profile.dailyAutoBackupMode !== undefined ? { dailyAutoBackupMode: profile.dailyAutoBackupMode } : {}),
              ...(profile.dailyAutoBackupTime !== undefined ? { dailyAutoBackupTime: profile.dailyAutoBackupTime } : {}),
              ...(profile.dailyAutoBackupUseClosingTime !== undefined ? { dailyAutoBackupUseClosingTime: profile.dailyAutoBackupUseClosingTime } : {}),
              ...(profile.cashClosingReminderEnabled !== undefined ? { cashClosingReminderEnabled: profile.cashClosingReminderEnabled } : {}),
              ...(profile.cashClosingReminderTime !== undefined ? { cashClosingReminderTime: profile.cashClosingReminderTime } : {}),
              ...(profile.cashClosingReminderMessage !== undefined ? { cashClosingReminderMessage: profile.cashClosingReminderMessage } : {}),
              ...((profile.subscriptionStatus ?? profile.subscription_status) !== undefined
                ? { subscriptionStatus: profile.subscriptionStatus ?? profile.subscription_status }
                : {}),
              ...((profile.trialEndsAt ?? profile.trial_ends_at) !== undefined
                ? { trialEndsAt: profile.trialEndsAt ?? profile.trial_ends_at }
                : {}),
              ...((profile.paidUntil ?? profile.paid_until) !== undefined
                ? { paidUntil: profile.paidUntil ?? profile.paid_until }
                : {}),
              ...((profile.lastPaymentId ?? profile.last_payment_id) !== undefined
                ? { lastPaymentId: profile.lastPaymentId ?? profile.last_payment_id }
                : {}),
              ...((profile.enable_grafica ?? profile.enableGrafica) !== undefined
                ? {
                    enableGrafica: Boolean(profile.enable_grafica ?? profile.enableGrafica),
                    enable_grafica: Boolean(profile.enable_grafica ?? profile.enableGrafica),
                  }
                : {}),
              ...((profile.enable_papelaria ?? profile.enablePapelaria) !== undefined
                ? {
                    enablePapelaria: Boolean(profile.enable_papelaria ?? profile.enablePapelaria),
                    enable_papelaria: Boolean(profile.enable_papelaria ?? profile.enablePapelaria),
                  }
                : {}),
              ...((profile.enable_celular ?? profile.enableCelular) !== undefined
                ? {
                    enableCelular: Boolean(profile.enable_celular ?? profile.enableCelular),
                    enable_celular: Boolean(profile.enable_celular ?? profile.enableCelular),
                  }
                : {}),
              ...((profile.isLifetime ?? profile.is_lifetime) !== undefined
                ? {
                    isLifetime: Boolean(profile.isLifetime ?? profile.is_lifetime),
                    is_lifetime: Boolean(profile.isLifetime ?? profile.is_lifetime),
                  }
                : {}),
              businessHours: cleanBusinessHours
            };
            setCompany((prev) => {
              const merged: CompanyProfile = {
                ...prev,
                ...mappedProfile,
                subscriptionStatus: mappedProfile.subscriptionStatus ?? prev.subscriptionStatus,
                trialEndsAt: mappedProfile.trialEndsAt ?? prev.trialEndsAt,
                paidUntil: mappedProfile.paidUntil ?? prev.paidUntil,
                lastPaymentId: mappedProfile.lastPaymentId ?? prev.lastPaymentId,
                isLifetime: mappedProfile.isLifetime ?? mappedProfile.is_lifetime ?? prev.isLifetime,
                is_lifetime: mappedProfile.is_lifetime ?? mappedProfile.isLifetime ?? prev.is_lifetime,
              };
              try { localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(merged)); } catch (e) {}
              return merged;
            });
          }
        } else if (evType === "goals_updated") {
          if (data.customWeekdayGoals) {
            setCustomWeekdayGoals(data.customWeekdayGoals);
            try { localStorage.setItem("NUCLEO_WEEKDAY_GOALS", JSON.stringify(data.customWeekdayGoals)); } catch (e) {}
          }
        } else if (evType === "lembretes_updated") {
          window.dispatchEvent(new CustomEvent("lembretes_cloud_updated", { detail: data }));
        } else if (evType === "goal_reached_alert") {
          const remoteDate = String(data?.date || "");
          const remoteGoal = Number(data?.effectiveGoal || 0);
          const remoteAchieved = Number(data?.achieved || 0);
          const localNotifDate = localStorage.getItem("NUCLEO_NOTIFIED_GOAL_DATE");
          const localNotifVal = Number(localStorage.getItem("NUCLEO_NOTIFIED_GOAL_VALUE") || "0");
          if (remoteDate && (localNotifDate !== remoteDate || localNotifVal !== remoteGoal)) {
            localStorage.setItem("NUCLEO_NOTIFIED_GOAL_DATE", remoteDate);
            if (remoteGoal > 0) localStorage.setItem("NUCLEO_NOTIFIED_GOAL_VALUE", String(remoteGoal));
            playGoalCelebrationMelody();
            try {
              confetti({
                particleCount: 55,
                spread: 75,
                origin: { y: 0.55 },
                zIndex: 10050,
                disableForReducedMotion: true,
              });
            } catch {}
            const goalMsg = `Lucro líquido atingiu R$ ${remoteAchieved.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (Meta: R$ ${remoteGoal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})!`;
            pushAnimatedBanner({
              id: `goal-remote-${remoteDate}-${remoteGoal}`,
              kind: "goal",
              title: "🏆 Meta Diária Batida!",
              message: goalMsg,
            });
            void sendPwaNotification({
              title: "🏆 Meta Diária Batida!",
              body: goalMsg,
              tag: `nucleo-goal-${remoteDate}`,
              vibrate: [200, 80, 200, 80, 300],
            });
          }
        } else if (evType === "cloud_backups_updated" || evType === "backup_sync" || evType === "backup_restored") {
          window.dispatchEvent(new CustomEvent("cloud_backups_updated", { detail: data }));
          window.dispatchEvent(new CustomEvent("backup_restored_sync", { detail: data }));
          const backupTitle = data?.backup?.titulo || data?.title || "Cópia de Segurança";
          addToast(`💾 Novo Backup: "${backupTitle}"! Sincronizado para todos os terminais.`, "info");
          fetchSales(true);
          fetchExpenses(true);
          checkGlobalRegisterStatus(companyOwnerId);
        }
      } catch (err) {}
    };

    const unsubscribeRealtime = subscribeRealtime(handleRealtimeDispatch);

    return () => {
      window.removeEventListener("cash_register_remote_sync" as any, handleCashRegisterSync);
      window.removeEventListener("sales_remote_sync" as any, handleSalesSync);
      window.removeEventListener("backup_restored_sync" as any, handleBackupRestored);
      unsubscribeRealtime();
    };
  }, [currentUser, fetchSales, fetchExpenses]);

  // Terminal Heartbeat Poller: verifica exclusivamente caixa_status em tempo real
  useEffect(() => {
    if (!currentUser?.id) return;
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId || !isSuperDbConfigured()) return;

    const interval = setInterval(() => {
      if (isCloseCooldownActive() || isOpenCooldownActive()) return;
      checkGlobalRegisterStatus(companyOwnerId).catch(() => {});
    }, 30000);

    return () => clearInterval(interval);
  }, [currentUser]);

  // Trigger Daily Goal prompt registration suggestion once per day on first load/login! Removed to not prompt automatically on login.
  useEffect(() => {
    // Automated auto-trigger modal removed by user request
  }, [currentUser]);

  // Keep todaysDeliveries synchronized whenever sales load or update!
  useEffect(() => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;

    const dueToday = sales.filter(s => {
      if (s.isBudget) return false;
      if (!s.deliveryDate) return false;

      let dClean = String(s.deliveryDate).replace(/['"]/g, "").trim();
      if (dClean.includes("T")) dClean = dClean.split("T")[0];
      if (dClean.includes(" ")) dClean = dClean.split(" ")[0];
      if (dClean.includes("/")) {
        const p = dClean.split("/");
        if (p.length === 3 && p[2].length === 4) {
          dClean = `${p[2]}-${p[1].padStart(2, '0')}-${p[0].padStart(2, '0')}`;
        }
      }
      const isToday = dClean.substring(0, 10) === todayStr;
      // It needs to be delivered today if not yet marked as delivered, or if it still has a balance due
      return isToday && (!s.materialEntregue || s.balanceDue > 0);
    });
    setTodaysDeliveries(dueToday);
  }, [sales]);

  // Pre-fill rescheduling fields when a sale is selected
  useEffect(() => {
    if (reschedulingSale) {
      setNewDeliveryDate(reschedulingSale.deliveryDate || "");
      setNewDeliveryReason(reschedulingSale.deliveryReason || "");
    }
  }, [reschedulingSale]);

  const handleConfirmReschedule = () => {
    if (!reschedulingSale) return;
    if (!newDeliveryDate) {
      addToast("Por favor, selecione uma data de entrega válida.", "error");
      return;
    }

    const updatedSale: Sale = {
      ...reschedulingSale,
      deliveryDate: newDeliveryDate,
      deliveryReason: newDeliveryReason.trim() || undefined
    };

    handleSaleSaved(updatedSale);
    addToast(`🚚 Entrega de ${reschedulingSale.clientName} atualizada para ${newDeliveryDate.split("-").reverse().join("/")}!`, "success");
    setReschedulingSale(null);
  };

  const handleConfirmDeliveryOnly = (sale: Sale) => {
    const nowIso = new Date().toISOString();
    const updatedSale: Sale = {
      ...sale,
      materialEntregue: true,
      deliveredAt: nowIso,
      deliveryDate: sale.deliveryDate || nowIso.substring(0, 10),
    };
    handleSaleSaved(updatedSale);
    addToast(`📦 Material entregue com sucesso para ${sale.clientName}!`, "success");
    playAlertSound("success");
  };

  const handleLogisticsQuickBaja = (sale: Sale) => {
    const amountPaidNow = sale.balanceDue;
    if (amountPaidNow <= 0) {
      handleConfirmDeliveryOnly(sale);
      return;
    }

    const updatedDownPayment = sale.downPayment + amountPaidNow;
    const updatedBalanceDue = 0;
    const updatedNetProfit = Number((sale.totalValue - getSaleOperationCost(sale)).toFixed(2));

    const currentPayments = sale.payments && sale.payments.length > 0 
      ? sale.payments 
      : (sale.downPayment > 0 
          ? [{
              id: Math.random().toString(36).substring(2, 9).toUpperCase(),
              amount: sale.downPayment,
              date: sale.date || new Date().toISOString(),
              method: sale.paymentMethod || 'dinheiro' as const
            }]
          : []
        );

    const nowIso = new Date().toISOString();
    const updatedPayments = [...currentPayments, {
      id: Math.random().toString(36).substring(2, 9).toUpperCase(),
      amount: amountPaidNow,
      date: nowIso,
      method: sale.paymentMethod || 'dinheiro' as const
    }];

    const originalOrderDate = sale.orderDate || (sale.date ? getLocalDateFromISO(sale.date) : getLocalDateFromISO(nowIso));

    const updatedSale: Sale = {
      ...sale,
      downPayment: updatedDownPayment,
      balanceDue: updatedBalanceDue,
      netProfit: updatedNetProfit,
      payments: updatedPayments,
      orderDate: originalOrderDate,
      materialEntregue: true,
      deliveredAt: nowIso,
      deliveryDate: sale.deliveryDate || nowIso.substring(0, 10),
    };

    handleSaleSaved(updatedSale);
    addToast(`✅ Baixa e entrega registradas para ${sale.clientName}! Saldo recebido: R$ ${amountPaidNow.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`, "success");
    playAlertSound("success");
  };

  // Compute overdue sales/orders & approved budgets for the logged-in user: pending delivery/pickup and deliveryDate strictly before today
  const overduePickups = React.useMemo(() => {
    if (!currentUser?.id) return [];
    const localDate = new Date();
    const todayStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
    const safeSales = Array.isArray(sales) ? sales : [];
    return safeSales
      .filter((s) => {
        if (!s || s.isBudget || !isPendingRetiradaOrBaixa(s) || !s.deliveryDate) return false;
        const normalizedDelivery = normalizeDateToYmd(s.deliveryDate);
        return Boolean(normalizedDelivery && normalizedDelivery < todayStr);
      })
      .map((sale) => ({
        sale,
        daysLate: calculateDaysLate(sale.deliveryDate),
      }))
      .sort((a, b) => b.daysLate - a.daysLate);
  }, [sales, currentUser?.id]);

  const getDailyNotifSeenKey = (
    userId: string,
    kind: "overdue_pickups" | "today_deliveries",
    dateStr: string
  ) => `NUCLEO_NOTIF_SEEN_${userId}_${dateStr}_${kind}`;

  // Central Sequential Queue Manager: enqueue unseen enabled notifications strictly ONCE per user per day (YYYY-MM-DD)
  useEffect(() => {
    if (!currentUser?.id) return;
    const localDate = new Date();
    const todayStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
    const userKey = currentUser.id;

    // Wait until the user's company profile has hydrated (or is already present)
    const isCompanyReady = Boolean(companyLoadedForUserId.current || company?.tradingName);
    if (!isCompanyReady) return;

    const candidates: Array<"overdue_pickups" | "today_deliveries"> = [];

    // 1. Entregas e Retiradas em Atraso (somente vendas/pedidos e orçamentos aprovados)
    if (
      company?.overduePickupAlertEnabled !== false &&
      overduePickups.length > 0 &&
      !localStorage.getItem(getDailyNotifSeenKey(userKey, "overdue_pickups", todayStr)) &&
      !notifQueueEnqueuedRef.current.has(`${userKey}_${todayStr}_overdue_pickups`)
    ) {
      candidates.push("overdue_pickups");
    }

    // 2. Entregas / Materiais de Hoje
    if (
      company?.todayDeliveryAlertEnabled !== false &&
      todaysDeliveries.length > 0 &&
      !localStorage.getItem(getDailyNotifSeenKey(userKey, "today_deliveries", todayStr)) &&
      !notifQueueEnqueuedRef.current.has(`${userKey}_${todayStr}_today_deliveries`)
    ) {
      candidates.push("today_deliveries");
    }

    if (candidates.length > 0) {
      candidates.forEach((kind) => {
        notifQueueEnqueuedRef.current.add(`${userKey}_${todayStr}_${kind}`);
      });
      setNotifQueue((prev) => {
        const merged = [...prev];
        for (const kind of candidates) {
          if (!merged.includes(kind)) merged.push(kind);
        }
        return merged;
      });
    }
  }, [
    currentUser?.id,
    company?.tradingName,
    company?.overduePickupAlertEnabled,
    company?.todayDeliveryAlertEnabled,
    overduePickups.length,
    todaysDeliveries.length,
  ]);

  // Immediately skip any notification that the user disables in Empresa -> NOTIFICAÇÕES
  useEffect(() => {
    setNotifQueue((prev) => {
      if (prev.length === 0) return prev;
      const filtered = prev.filter((kind) => {
        if (kind === "overdue_pickups") {
          return company?.overduePickupAlertEnabled !== false && overduePickups.length > 0;
        }
        if (kind === "today_deliveries") {
          return company?.todayDeliveryAlertEnabled !== false && todaysDeliveries.length > 0;
        }
        return false;
      });
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [
    company?.overduePickupAlertEnabled,
    company?.todayDeliveryAlertEnabled,
    overduePickups.length,
    todaysDeliveries.length,
  ]);

  const handleAcknowledgeQueuedNotif = (
    kind: "overdue_pickups" | "today_deliveries",
    onAfter?: () => void
  ) => {
    const localDate = new Date();
    const todayStr = `${localDate.getFullYear()}-${String(localDate.getMonth() + 1).padStart(2, '0')}-${String(localDate.getDate()).padStart(2, '0')}`;
    if (currentUser?.id) {
      localStorage.setItem(getDailyNotifSeenKey(currentUser.id, kind, todayStr), "1");
    }
    if (kind === "today_deliveries") {
      localStorage.setItem("NUCLEO_LAST_DELIVERY_ALERT_DATE", todayStr);
      setShowDeliveryDueOverlay(false);
    }
    setNotifQueue((prev) => {
      const next = prev.filter((item) => item !== kind);
      if (next.length === 0) {
        setNotifQueueCompleted(0);
      } else {
        setNotifQueueCompleted((c) => c + 1);
      }
      return next;
    });
    if (onAfter) onAfter();
  };

  // Active single notification displayed (NEVER overlaps with another modal, goal prompt, or cash closing prompt)
  const activeQueuedNotif =
    !showAutoClosePrompt && !showDailyGoalPrompt && notifQueue.length > 0
      ? notifQueue[0]
      : null;
  const activeQueuePosition = notifQueueCompleted + 1;
  const activeQueueTotal = notifQueueCompleted + notifQueue.length;

  const todaysMaterialsCount = React.useMemo(() => {
    const safeDeliveries = Array.isArray(todaysDeliveries) ? todaysDeliveries : [];
    return safeDeliveries.reduce((sum, sale) => {
      if (!Array.isArray(sale.items)) return sum;
      return sum + sale.items.reduce((s, item) => s + item.quantity, 0);
    }, 0);
  }, [todaysDeliveries]);

  const isDateInCurrentWeek = (dateStr: string): boolean => {
    if (!dateStr) return false;
    const target = new Date(dateStr + "T12:00:00");
    if (isNaN(target.getTime())) return false;
    const now = new Date();
    const currentDayOfWeek = now.getDay();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - currentDayOfWeek);
    startOfWeek.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);
    endOfWeek.setHours(23, 59, 59, 999);
    return target >= startOfWeek && target <= endOfWeek;
  };

  const isDateInCurrentMonth = (dateStr: string): boolean => {
    if (!dateStr) return false;
    const target = new Date(dateStr + "T12:00:00");
    if (isNaN(target.getTime())) return false;
    const now = new Date();
    return target.getFullYear() === now.getFullYear() && target.getMonth() === now.getMonth();
  };

  const shiftBrasiliaYmd = (ymd: string, deltaDays: number): string => {
    const [y, m, d] = ymd.split("-").map(Number);
    if (!y || !m || !d) return ymd;
    const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
  };

  type GlobalPeriod = "all" | "today" | "yesterday" | "week" | "month" | "custom";

  const [filterPeriod, setFilterPeriod] = useState<GlobalPeriod>("today");
  const [customDate, setCustomDate] = useState<string>(() => getTodayBrasiliaYMD());
  const [customStartDate, setCustomStartDate] = useState<string>(() => getTodayBrasiliaYMD());
  const [customEndDate, setCustomEndDate] = useState<string>(() => getTodayBrasiliaYMD());

  const [salesStatusFilter, setSalesStatusFilter] = useState<"all" | "pending" | "paid" >("all");
  const [salesDateFilter, setSalesDateFilter] = useState<"today" | "yesterday" | "week" | "month" | "all" | "custom">("today");
  const [selectedSegmentFilter, setSelectedSegmentFilter] = useState<"all" | BusinessSegment>("all");

  // Single unified setter keeping top bar, DE/ATÉ inputs, SalesHistory, ExpensesManager, and FinancialReports in lockstep
  const applyGlobalPeriod = React.useCallback((period: GlobalPeriod) => {
    const todayStr = getTodayBrasiliaYMD();
    setFilterPeriod(period);
    setSalesDateFilter(period);

    if (period === "today") {
      setCustomStartDate(todayStr);
      setCustomEndDate(todayStr);
      setCustomDate(todayStr);
    } else if (period === "yesterday") {
      const yStr = shiftBrasiliaYmd(todayStr, -1);
      setCustomStartDate(yStr);
      setCustomEndDate(yStr);
      setCustomDate(yStr);
    } else if (period === "week") {
      setCustomStartDate(shiftBrasiliaYmd(todayStr, -6));
      setCustomEndDate(todayStr);
      setCustomDate(todayStr);
    } else if (period === "month") {
      setCustomStartDate(`${todayStr.slice(0, 7)}-01`);
      setCustomEndDate(todayStr);
      setCustomDate(todayStr);
    } else if (period === "all") {
      setCustomStartDate("");
      setCustomEndDate("");
      if (!fullSalesHistoryLoadedRef.current) {
        void fetchSales(true, true);
      }
    } else if (period === "custom") {
      setCustomStartDate((prev) => prev || todayStr);
      setCustomEndDate((prev) => prev || todayStr);
    }
  }, [fetchSales]);

  const handleGlobalDateRangeChange = React.useCallback((start: string, end: string) => {
    setFilterPeriod("custom");
    setSalesDateFilter("custom");
    setCustomStartDate(start);
    setCustomEndDate(end);
    if (start) setCustomDate(start);
    if (start && !fullSalesHistoryLoadedRef.current) {
      void fetchSales(true, true);
    }
  }, [fetchSales]);

  const filteredSales = React.useMemo(() => {
    const todayStr = getTodayBrasiliaYMD();
    const yesterdayStr = shiftBrasiliaYmd(todayStr, -1);
    const weekStartStr = shiftBrasiliaYmd(todayStr, -6);
    const monthPrefix = todayStr.slice(0, 7);

    const safeSales = Array.isArray(sales) ? sales : [];
    return safeSales.filter((sale) => {
      if (!sale.date) return false;

      // Filter by status if salesStatusFilter is active
      if (salesStatusFilter === "pending") {
        if (!isPendingRetiradaOrBaixa(sale)) return false;
      } else if (salesStatusFilter === "paid") {
        if ((sale.balanceDue || 0) > 0.001) return false;
      }

      // Filter by effective sale / settlement date
      const isDateInSelectedPeriod = (dateStr: string): boolean => {
        if (!dateStr) return false;
        const cleanDate = getLocalDateFromISO(dateStr);
        if (!cleanDate) return false;
        if (filterPeriod === "today") return cleanDate === todayStr;
        if (filterPeriod === "yesterday") return cleanDate === yesterdayStr;
        if (filterPeriod === "week") return cleanDate >= weekStartStr && cleanDate <= todayStr;
        if (filterPeriod === "month") return cleanDate.startsWith(monthPrefix);
        if (filterPeriod === "custom") {
          if (customStartDate && customEndDate) {
            const lo = customStartDate <= customEndDate ? customStartDate : customEndDate;
            const hi = customStartDate <= customEndDate ? customEndDate : customStartDate;
            return cleanDate >= lo && cleanDate <= hi;
          }
          if (customStartDate) return cleanDate >= customStartDate;
          if (customEndDate) return cleanDate <= customEndDate;
          return cleanDate === customDate;
        }
        return true;
      };

      return doesSaleMatchPeriod(sale, isDateInSelectedPeriod);
    });
  }, [sales, filterPeriod, salesStatusFilter, customDate, customStartDate, customEndDate]);

  const filteredExpenses = React.useMemo(() => {
    const todayStr = getTodayBrasiliaYMD();
    const yesterdayStr = shiftBrasiliaYmd(todayStr, -1);
    const weekStartStr = shiftBrasiliaYmd(todayStr, -6);
    const monthPrefix = todayStr.slice(0, 7);

    const safeExpenses = dedupeById(Array.isArray(expenses) ? expenses : []);
    return safeExpenses.filter((exp) => {
      const tipo = exp.tipo_gasto || "operacional_comprovante";
      if (tipo !== "operacional_comprovante") return false;
      if (!exp.date) return false;
      const expLocalDate = getLocalDateFromISO(exp.date);
      if (!expLocalDate) return false;
      if (filterPeriod === "today") return expLocalDate === todayStr;
      if (filterPeriod === "yesterday") return expLocalDate === yesterdayStr;
      if (filterPeriod === "week") return expLocalDate >= weekStartStr && expLocalDate <= todayStr;
      if (filterPeriod === "month") return expLocalDate.startsWith(monthPrefix);
      if (filterPeriod === "custom") {
        if (customStartDate && customEndDate) {
          const lo = customStartDate <= customEndDate ? customStartDate : customEndDate;
          const hi = customStartDate <= customEndDate ? customEndDate : customStartDate;
          return expLocalDate >= lo && expLocalDate <= hi;
        }
        if (customStartDate) return expLocalDate >= customStartDate;
        if (customEndDate) return expLocalDate <= customEndDate;
        return expLocalDate === customDate;
      }
      return true;
    });
  }, [expenses, filterPeriod, customDate, customStartDate, customEndDate]);

  const currentBoxBalance = React.useMemo(() => {
    let totalInflow = 0;

    const todayStr = getTodayBrasiliaYMD();
    const yesterdayStr = shiftBrasiliaYmd(todayStr, -1);
    const weekStartStr = shiftBrasiliaYmd(todayStr, -6);
    const monthPrefix = todayStr.slice(0, 7);
    const targetDateStr = filterPeriod === "custom" && customDate ? customDate : todayStr;

    const isDateInPeriod = (dateStr: string): boolean => {
      if (!dateStr) return false;
      const itemLocalDate = getLocalDateFromISO(dateStr);
      if (!itemLocalDate) return false;
      if (filterPeriod === "today") return itemLocalDate === todayStr;
      if (filterPeriod === "yesterday") return itemLocalDate === yesterdayStr;
      if (filterPeriod === "week") return itemLocalDate >= weekStartStr && itemLocalDate <= todayStr;
      if (filterPeriod === "month") return itemLocalDate.startsWith(monthPrefix);
      if (filterPeriod === "custom") {
        if (customStartDate && customEndDate) {
          const lo = customStartDate <= customEndDate ? customStartDate : customEndDate;
          const hi = customStartDate <= customEndDate ? customEndDate : customStartDate;
          return itemLocalDate >= lo && itemLocalDate <= hi;
        }
        if (customStartDate) return itemLocalDate >= customStartDate;
        if (customEndDate) return itemLocalDate <= customEndDate;
        return itemLocalDate === targetDateStr;
      }
      return true;
    };

    const safeSales = Array.isArray(sales) ? sales : [];
    const safeFilteredExpenses = Array.isArray(filteredExpenses) ? filteredExpenses : [];

    safeSales.forEach(sale => {
      if (sale.isBudget) return;
      if (Array.isArray(sale.payments) && sale.payments.length > 0) {
        sale.payments.forEach(payment => {
          if (isDateInPeriod(payment.date)) {
            totalInflow += payment.amount;
          }
        });
      } else {
        if (sale.downPayment > 0 && isDateInPeriod(sale.date)) {
          totalInflow += sale.downPayment;
        }
      }
    });

    const totalSaleOperationCost = safeSales
      .filter((s) => !s.isBudget)
      .reduce((sum, sale) => {
        if (doesSaleCostMatchPeriod(sale, isDateInPeriod)) {
          return sum + getSaleTotalCost(sale);
        }
        return sum;
      }, 0);

    const totalSpent = safeFilteredExpenses.reduce((acc, e) => acc + e.value, 0) + totalSaleOperationCost;
    return totalInflow - totalSpent;
  }, [sales, filteredExpenses, filterPeriod, customDate, customStartDate, customEndDate]);

  const todayConsolidatedMetrics = React.useMemo(() => {
    const todayStr = getTodayBrasiliaYMD();

    // Detailed audit list for debugging inside browser terminal
    const auditSaleEntries: any[] = [];
    const safeSales = Array.isArray(sales) ? sales : [];
    const safeExpenses = dedupeById(Array.isArray(expenses) ? expenses : []);

    // Real Cash Basis: Valor efetivamente recebido hoje - 100% do Custo Total das vendas de hoje - Despesas Avulsas de hoje
    let todaySalesRealProfit = 0;
    let todayRevenueReceived = 0;
    let todaySalesFullCosts = 0;

    safeSales.forEach(sale => {
      if (sale.isBudget) return;
      const { receivedToday, proportionalCost: costToday, realProfitToday, totalSaleCost } = calculateSaleRealProfitOnDate(sale, todayStr);
      if (receivedToday > 0 || costToday > 0) {
        todayRevenueReceived += receivedToday;
        todaySalesFullCosts += costToday;
        todaySalesRealProfit += realProfitToday;

        auditSaleEntries.push({
          id: sale.id,
          cliente: sale.clientName,
          dataHoje: todayStr,
          recebidoHoje: receivedToday,
          valorTotalVenda: sale.totalValue,
          custoTotalVenda: totalSaleCost,
          custoIntegralAbatidoHoje: costToday,
          lucroRealHoje: realProfitToday
        });
      }
    });

    // Standalone operational/receipt expenses of today, excluding sale cost rows and cash withdrawals/sangrias
    const auditExpensesEntries: any[] = [];
    const todayStandaloneExpenses = safeExpenses
      .filter((e) => {
        const tipo = e.tipo_gasto || "operacional_comprovante";
        if (tipo !== "operacional_comprovante") return false;
        const isToday = !!e.date && getLocalDateFromISO(e.date) === todayStr;
        const isWithdrawal = !!(e.description && /retirada|sangria/i.test(e.description));

        if (isToday) {
          auditExpensesEntries.push({
            id: e.id,
            descricao: e.description,
            valor: Number(e.value) || 0,
            data: getLocalDateFromISO(e.date),
            isWithdrawal
          });
        }
        return isToday && !isWithdrawal;
      })
      .reduce((sum, e) => sum + (Number(e.value) || 0), 0);

    const revenue = Number(todayRevenueReceived.toFixed(2));
    const expense = Number((todayStandaloneExpenses + todaySalesFullCosts).toFixed(2));
    const netProfitToday = Number((revenue - expense).toFixed(2));

    console.group(`📊 [AUDITORIA] RESUMO FINANCEIRO & LUCRO LÍQUIDO REAL DE HOJE - DATA (BRASÍLIA): ${todayStr}`);
    console.log("Receitas Recebidas Hoje:", revenue);
    console.log("Custos de Vendas de Hoje:", Number(todaySalesFullCosts.toFixed(2)));
    console.log("Despesas Standalone / Comprovantes de Hoje:", Number(todayStandaloneExpenses.toFixed(2)));
    console.log("Despesas Consolidadas Hoje (Standalone + Custos de Vendas):", expense);
    console.log("Vendas consideradas hoje:", auditSaleEntries);
    console.log("Detalhamento das despesas standalone de hoje:", auditExpensesEntries);
    console.log(`Cálculo exato: Receitas (${revenue.toFixed(2)}) - Despesas Consolidadas (${expense.toFixed(2)}) = Lucro Hoje: R$ ${netProfitToday.toFixed(2)}`);
    console.groupEnd();

    return {
      revenue,
      expense,
      netProfitToday,
      salesRealProfit: Number(todaySalesRealProfit.toFixed(2)),
    };
  }, [sales, expenses]);

  const todayNetProfitLive = todayConsolidatedMetrics.netProfitToday;

  const todayFinancialSummary = React.useMemo(() => ({
    revenue: todayConsolidatedMetrics.revenue,
    expense: todayConsolidatedMetrics.expense,
  }), [todayConsolidatedMetrics.revenue, todayConsolidatedMetrics.expense]);

  const totalNetProfitLive = React.useMemo(() => {
    let totalRevenuePaid = 0;
    let totalSalesCosts = 0;
    const auditSalesTotal: any[] = [];
    const safeSales = Array.isArray(sales) ? sales : [];
    const safeExpenses = Array.isArray(expenses) ? expenses : [];

    safeSales.forEach(sale => {
      if (sale.isBudget) return;

      const paidForSale = Array.isArray(sale.payments) && sale.payments.length > 0
        ? sale.payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0)
        : (Number(sale.downPayment) || 0);
      const saleCost = getSaleTotalCost(sale);

      totalRevenuePaid += paidForSale;
      totalSalesCosts += saleCost;

      auditSalesTotal.push({
        id: sale.id,
        cliente: sale.clientName,
        valorTotal: sale.totalValue,
        recebido: paidForSale,
        custoOperacionalTotal: saleCost,
        lucroRealVenda: paidForSale - saleCost
      });
    });

    const totalExpensesValue = safeExpenses
      .filter(e => !(e.description && /retirada|sangria/i.test(e.description)))
      .reduce((sum, e) => sum + (Number(e.value) || 0), 0);
    const accumulatedNetProfit = Number((totalRevenuePaid - totalSalesCosts - totalExpensesValue).toFixed(2));

    console.group("📊 [AUDITORIA] LUCRO LÍQUIDO HISTÓRICO ACUMULADO (RECEITAS PAGAS - CUSTOS - DESPESAS)");
    console.log("Receitas Pagas Totais (totalRevenuePaid):", totalRevenuePaid);
    console.log("Custos Operacionais das Vendas (totalSalesCosts):", totalSalesCosts);
    console.log("Soma de todas as Despesas (totalExpensesValue):", totalExpensesValue);
    console.log(`Cálculo exato acumulado: (${totalRevenuePaid}) - (${totalSalesCosts}) - (${totalExpensesValue}) = Lucro Real Geral: R$ ${accumulatedNetProfit}`);
    console.log("Detalhamento geral de todas as vendas:", auditSalesTotal);
    console.groupEnd();

    return accumulatedNetProfit;
  }, [sales, expenses]);

  // Calculations for "Falta para Meta" (worked days vs monthly expenses)
  const totalBillsValue = React.useMemo(() => {
    return (Array.isArray(bills) ? bills : []).reduce((sum, b) => sum + b.value, 0);
  }, [bills]);

  const [customWeekdayGoals, setCustomWeekdayGoals] = React.useState<{ [key: number]: number }>(() => {
    const saved = localStorage.getItem("NUCLEO_WEEKDAY_GOALS");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // ignore
      }
    }
    return {};
  });

  React.useEffect(() => {
    localStorage.setItem("NUCLEO_WEEKDAY_GOALS", JSON.stringify(customWeekdayGoals));
  }, [customWeekdayGoals]);

  const dailyMetaGoal = React.useMemo(() => {
    return daysWorked > 0 ? Number((totalBillsValue / daysWorked).toFixed(2)) : 0;
  }, [totalBillsValue, daysWorked]);

  const todayEffectiveGoal = React.useMemo(() => {
    const dayOfWeek = new Date().getDay(); // 0 to 6
    if (customWeekdayGoals[dayOfWeek] !== undefined) {
      return Number(Number(customWeekdayGoals[dayOfWeek]).toFixed(2));
    }
    return dailyMetaGoal;
  }, [customWeekdayGoals, dailyMetaGoal]);

  const targetMissingValue = React.useMemo(() => {
    return Number(Math.max(0, todayEffectiveGoal - todayNetProfitLive).toFixed(2));
  }, [todayEffectiveGoal, todayNetProfitLive]);

  const pendingSalesCount = React.useMemo(() => {
    return sales.filter(isPendingRetiradaOrBaixa).length;
  }, [sales]);

  const headerPeriodSummary = React.useMemo(() => {
    const todayStr = getTodayBrasiliaYMD();
    const mods = resolveCompanyModules(company);
    const activeSegCount = [mods.grafica, mods.papelaria, mods.celular].filter(Boolean).length;
    const applySegmentFilter = activeSegCount > 1 && selectedSegmentFilter !== "all";
    const segSuffix = applySegmentFilter ? ` • ${selectedSegmentFilter}` : "";

    const matchesSaleSegment = createSegmentMatcherForSale(selectedSegmentFilter, activeSegCount);
    const matchesExpenseSegment = createSegmentMatcherForExpense(selectedSegmentFilter, activeSegCount);

    const formatShortBr = (ymd: string): string => {
      const parts = ymd.split("-");
      if (parts.length !== 3) return ymd;
      return `${parts[2]}/${parts[1]}`;
    };

    let isDateInPeriod: (ymd: string) => boolean = (ymd) => ymd === todayStr;
    let periodGoal = todayEffectiveGoal;
    let revenueLabel = `Receitas Hoje${segSuffix}`;
    let expenseLabel = `Despesas Hoje${segSuffix}`;
    let profitLabel = `Lucro Hoje${segSuffix}`;
    let goalLabel = `Meta do Dia${segSuffix}`;

    if (filterPeriod === "yesterday") {
      const yesterdayStr = shiftFinancialYmd(todayStr, -1);
      isDateInPeriod = (ymd) => ymd === yesterdayStr;
      periodGoal = computeGoalForYmd(yesterdayStr, dailyMetaGoal, customWeekdayGoals);
      revenueLabel = `Receitas Ontem${segSuffix}`;
      expenseLabel = `Despesas Ontem${segSuffix}`;
      profitLabel = `Lucro Ontem${segSuffix}`;
      goalLabel = `Meta Ontem${segSuffix}`;
    } else if (filterPeriod === "week") {
      const startYmd = shiftFinancialYmd(todayStr, -6);
      isDateInPeriod = (ymd) => ymd >= startYmd && ymd <= todayStr;
      periodGoal = computeGoalSumForRange(startYmd, todayStr, dailyMetaGoal, customWeekdayGoals);
      revenueLabel = `Receitas (7 dias)${segSuffix}`;
      expenseLabel = `Despesas (7 dias)${segSuffix}`;
      profitLabel = `Lucro (7 dias)${segSuffix}`;
      goalLabel = `Meta (7 dias)${segSuffix}`;
    } else if (filterPeriod === "month") {
      const monthPrefix = todayStr.slice(0, 7);
      const startYmd = `${monthPrefix}-01`;
      isDateInPeriod = (ymd) => ymd.startsWith(monthPrefix);
      periodGoal = computeGoalSumForRange(startYmd, todayStr, dailyMetaGoal, customWeekdayGoals);
      revenueLabel = `Receitas (Mês)${segSuffix}`;
      expenseLabel = `Despesas (Mês)${segSuffix}`;
      profitLabel = `Lucro (Mês)${segSuffix}`;
      goalLabel = `Meta (Mês)${segSuffix}`;
    } else if (filterPeriod === "custom") {
      let startYmd = customStartDate || customDate || todayStr;
      let endYmd = customEndDate || customDate || todayStr;
      if (startYmd > endYmd) {
        const tmp = startYmd;
        startYmd = endYmd;
        endYmd = tmp;
      }
      const days = countFinancialDaysInclusive(startYmd, endYmd);
      isDateInPeriod = (ymd) => ymd >= startYmd && ymd <= endYmd;
      periodGoal = computeGoalSumForRange(startYmd, endYmd, dailyMetaGoal, customWeekdayGoals);
      const tag = days === 1 ? `(${formatShortBr(startYmd)})` : `(${days} dias)`;
      revenueLabel = `Receitas ${tag}${segSuffix}`;
      expenseLabel = `Despesas ${tag}${segSuffix}`;
      profitLabel = `Lucro ${tag}${segSuffix}`;
      goalLabel = `Meta ${tag}${segSuffix}`;
    } else if (filterPeriod === "all") {
      isDateInPeriod = () => true;
      revenueLabel = `Receitas (Tudo)${segSuffix}`;
      expenseLabel = `Despesas (Tudo)${segSuffix}`;
      profitLabel = `Lucro (Tudo)${segSuffix}`;
      goalLabel = `Meta (Tudo)${segSuffix}`;
    }

    const isWithinRange = (dateStr: string): boolean => {
      if (!dateStr) return false;
      if (filterPeriod === "all") return true;
      const itemYmd = getFinancialLocalDate(dateStr);
      if (!itemYmd) return false;
      return isDateInPeriod(itemYmd);
    };

    // Mesma função exata de cálculo usada na aba Relatórios (zero divergência)
    const consolidated = computeConsolidatedFinancials({
      sales,
      expenses,
      isWithinRange,
      matchesSaleSegment,
      matchesExpenseSegment,
    });

    if (filterPeriod === "all") {
      if (consolidated.activeDates.size === 0) {
        periodGoal = todayEffectiveGoal;
      } else {
        let sumGoal = 0;
        consolidated.activeDates.forEach((d) => {
          sumGoal += computeGoalForYmd(d, dailyMetaGoal, customWeekdayGoals);
        });
        periodGoal = Number(sumGoal.toFixed(2));
      }
    }

    return {
      revenue: consolidated.totalRevenuePaid,
      expense: consolidated.totalSaidasGeral,
      netProfit: consolidated.lucroLiquidoReal,
      goal: periodGoal,
      revenueLabel,
      expenseLabel,
      profitLabel,
      goalLabel,
    };
  }, [
    sales,
    expenses,
    filterPeriod,
    customDate,
    customStartDate,
    customEndDate,
    selectedSegmentFilter,
    company,
    dailyMetaGoal,
    todayEffectiveGoal,
    customWeekdayGoals,
    todayConsolidatedMetrics,
  ]);

  const headerPeriodCounts = React.useMemo(() => {
    const todayStr = getTodayBrasiliaYMD();
    const yesterdayStr = shiftFinancialYmd(todayStr, -1);
    const weekStartStr = shiftFinancialYmd(todayStr, -6);
    const monthPrefix = todayStr.slice(0, 7);

    let today = 0;
    let yesterday = 0;
    let week = 0;
    let month = 0;
    let all = 0;
    let custom = 0;

    const safeSales = Array.isArray(sales) ? sales : [];
    safeSales.forEach((sale) => {
      if (!sale || sale.isBudget) return;
      const cname = String(sale.clientName || "").trim().toUpperCase();
      const sid = String(sale.id || "").trim().toLowerCase();
      if (
        cname === "CASH_REGISTER_SYNCED_STATE" ||
        cname.startsWith("CASH_REGISTER") ||
        sid.startsWith("cash_register_state")
      ) {
        return;
      }

      all++;
      if (doesSaleMatchPeriod(sale, (d) => getFinancialLocalDate(d) === todayStr)) {
        today++;
      }
      if (doesSaleMatchPeriod(sale, (d) => getFinancialLocalDate(d) === yesterdayStr)) {
        yesterday++;
      }
      if (
        doesSaleMatchPeriod(sale, (d) => {
          const clean = getFinancialLocalDate(d);
          return !!clean && clean >= weekStartStr && clean <= todayStr;
        })
      ) {
        week++;
      }
      if (
        doesSaleMatchPeriod(sale, (d) => {
          const clean = getFinancialLocalDate(d);
          return !!clean && clean.startsWith(monthPrefix);
        })
      ) {
        month++;
      }
      if (
        doesSaleMatchPeriod(sale, (d) => {
          const clean = getFinancialLocalDate(d);
          if (!clean) return false;
          if (customStartDate && customEndDate) {
            const lo = customStartDate <= customEndDate ? customStartDate : customEndDate;
            const hi = customStartDate <= customEndDate ? customEndDate : customStartDate;
            return clean >= lo && clean <= hi;
          }
          if (customStartDate) return clean >= customStartDate;
          if (customEndDate) return clean <= customEndDate;
          return clean === customDate;
        })
      ) {
        custom++;
      }
    });

    return { today, yesterday, week, month, all, custom };
  }, [sales, customDate, customStartDate, customEndDate]);

  const dismissedBillIdsStorageKey = React.useMemo(
    () =>
      getDismissedBillAlertIdsStorageKey(
        resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id
      ),
    [currentUser]
  );

  const [dismissedBillIds, setDismissedBillIds] = useState<string[]>(() => {
    try {
      const key = getDismissedBillAlertIdsStorageKey(
        resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id
      );
      const raw = sessionStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });

  React.useEffect(() => {
    try {
      const raw = sessionStorage.getItem(dismissedBillIdsStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setDismissedBillIds(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
      setDismissedBillIds([]);
    }
  }, [dismissedBillIdsStorageKey]);

  const handleDismissSingleBillAlert = React.useCallback(
    (billId: string) => {
      setDismissedBillIds((prev) => {
        const next = prev.includes(billId) ? prev : [...prev, billId];
        try {
          sessionStorage.setItem(dismissedBillIdsStorageKey, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    [dismissedBillIdsStorageKey]
  );

  const handleRestoreAllBillAlerts = React.useCallback(() => {
    setDismissedBillIds([]);
    try {
      sessionStorage.removeItem(dismissedBillIdsStorageKey);
    } catch {
      // ignore storage errors
    }
  }, [dismissedBillIdsStorageKey]);

  const minimizedBillAlertsCount = React.useMemo(() => {
    if (dismissedBillIds.length === 0) return 0;
    const activeIds = new Set(
      getActiveAlertBills(bills, getTodayBrasiliaYMD()).map(({ bill }) => bill.id)
    );
    return dismissedBillIds.filter((id) => activeIds.has(id)).length;
  }, [bills, dismissedBillIds]);

  const progressPercent = React.useMemo(() => {
    const profit = Math.max(0, todayNetProfitLive);
    return todayEffectiveGoal > 0 ? (profit / todayEffectiveGoal) * 100 : 0;
  }, [todayNetProfitLive, todayEffectiveGoal]);

  const isGoalReached = todayEffectiveGoal > 0 && todayNetProfitLive >= todayEffectiveGoal;
  const isNearGoal = todayEffectiveGoal > 0 && !isGoalReached && progressPercent >= 90;

  // Track if today's expenses goal has already been celebrated (America/Sao_Paulo)
  const [notifiedExpensesGoalReached, setNotifiedExpensesGoalReached] = useState<boolean>(() => {
    const today = getTodayBrasiliaYMD();
    const saved = localStorage.getItem(`NUCLEO_NOTIFIED_EXPENSES_GOAL_${today}`);
    return saved === "true";
  });

  useEffect(() => {
    const today = getTodayBrasiliaYMD();
    if (isGoalReached) {
      const saved = localStorage.getItem(`NUCLEO_NOTIFIED_EXPENSES_GOAL_${today}`);
      if (saved !== "true") {
        // Trigger multi-burst professional confetti
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { x: 0.1, y: 0.6 }
        });
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { x: 0.9, y: 0.6 }
        });
        setTimeout(() => {
          confetti({
            particleCount: 120,
            spread: 90,
            origin: { x: 0.5, y: 0.5 }
          });
        }, 350);

        // Success Alert Toast
        addToast("🎉 Meta batida! Hora de transferir o valor para sua conta de reserva.", "goal");

        localStorage.setItem(`NUCLEO_NOTIFIED_EXPENSES_GOAL_${today}`, "true");
        setNotifiedExpensesGoalReached(true);
      }
    } else {
      const saved = localStorage.getItem(`NUCLEO_NOTIFIED_EXPENSES_GOAL_${today}`);
      if (saved === "true") {
        localStorage.removeItem(`NUCLEO_NOTIFIED_EXPENSES_GOAL_${today}`);
        setNotifiedExpensesGoalReached(false);
      }
    }
  }, [isGoalReached]);

  const handleCardClick = (cardType: "faturamento" | "entradas" | "pendentes" | "custos" | "lucro" | "entregas" | "saldo_caixa") => {
    if (cardType === "saldo_caixa") {
      setShowCashRegisterModal(true);
      return;
    }
    if (cardType === "entregas") {
    setSalesStatusFilter("pending");
    const element = document.getElementById("pending-orders-section");
    if (element) element.scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  if (cardType === "faturamento") {
    setSalesStatusFilter("all");


      setSalesDateFilter(filterPeriod);
      setTimeout(() => {
        const element = document.getElementById("sales-history-section");
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    } else if (cardType === "entradas") {
      setSalesStatusFilter("paid");
      setSalesDateFilter(filterPeriod);
      setTimeout(() => {
        const element = document.getElementById("sales-history-section");
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    } else if (cardType === "pendentes") {
      setSalesStatusFilter("pending");
      setSalesDateFilter("all");
      setTimeout(() => {
        const element = document.getElementById("sales-history-section");
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    } else if (cardType === "custos") {
      setActiveTab("gastos");
    } else if (cardType === "lucro") {
      setTimeout(() => {
        const element = document.getElementById("charts-section");
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 50);
    }
  };

  // A premium, louder, and more extensive/attention-grabbing notification sound using Web Audio API
  const playGoalBeep = () => {
    if (!soundEnabled) return;
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const playTone = (freq: number, start: number, duration: number, type: "sine" | "triangle" | "sawtooth" | "square" = "triangle", volume = 0.45) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, start);
        
        // Loud start, then nice decline
        gain.gain.setValueAtTime(volume, start);
        gain.gain.exponentialRampToValueAtTime(0.001, start + duration - 0.05);
        
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(start);
        osc.stop(start + duration);
      };

      const now = audioCtx.currentTime;
      
      // Let's create an elegant, loud attention chime of 8 vibrant tones
      // Pulse 1: Alert chimes
      playTone(587.33, now, 0.12, "triangle", 0.45);        // D5
      playTone(880.00, now + 0.10, 0.12, "triangle", 0.45);  // A5
      
      // Pulse 2: Repeated alert
      playTone(587.33, now + 0.28, 0.12, "triangle", 0.45);  // D5
      playTone(880.00, now + 0.38, 0.12, "triangle", 0.45);  // A5
      
      // Fanfare escalation for victory/attention!
      playTone(659.25, now + 0.58, 0.15, "triangle", 0.45);  // E5
      playTone(783.99, now + 0.70, 0.15, "triangle", 0.45);  // G5
      playTone(987.77, now + 0.82, 0.15, "triangle", 0.45);  // B5
      playTone(1046.50, now + 0.94, 0.45, "triangle", 0.50); // C6 (extended, loud finish)
    } catch (e) {
      console.error("Audio beep failed:", e);
    }
  };

  // Auto-sync sales changes to localized storage (only when authenticated)
  useEffect(() => {
    if (!currentUser?.id) return;
    localStorage.setItem("NUCLEO_SALES", JSON.stringify(sales));
  }, [sales, currentUser?.id]);

  // Auto-sync budgets changes to localized storage (only when authenticated)
  useEffect(() => {
    if (!currentUser?.id) return;
    localStorage.setItem("NUCLEO_BUDGETS", JSON.stringify(budgets));
  }, [budgets, currentUser?.id]);

  // Auto-sync expenses changes to localized storage (only when authenticated)
  useEffect(() => {
    if (!currentUser?.id) return;
    localStorage.setItem("NUCLEO_EXPENSES", JSON.stringify(expenses));
  }, [expenses, currentUser?.id]);

  // Auto-sync company profile changes to localized storage (only when authenticated)
  useEffect(() => {
    if (!currentUser?.id) return;
    // 1. Defend localStorage quota from huge Base64 strings to completely prevent QuotaExceededError
    const companyToSave = { ...company };
    if (companyToSave.logo && companyToSave.logo.startsWith("data:")) {
      companyToSave.logo = null;
    }
    localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(companyToSave));

    // 2. Persistent storage for heavy company logo in IndexedDB (offline robust cache)
    if (company.logo) {
      import("./utils/indexedDb").then(({ setIndexedDbItem }) => {
        setIndexedDbItem("NUCLEO_COMPANY_LOGO", company.logo);
      }).catch(err => console.error("Error writing logo to IndexedDB:", err));
    } else {
      import("./utils/indexedDb").then(({ removeIndexedDbItem }) => {
        removeIndexedDbItem("NUCLEO_COMPANY_LOGO");
      }).catch(err => console.error("Error deleting logo from IndexedDB:", err));
    }
  }, [company, currentUser?.id]);

  // O caixa permanece aberto até que o operador clique no botão de fechar manualmente.
  useEffect(() => {
    // Sem fechamento automático por virada de data ou saída de usuário.
  }, []);

  // Active ringing reminders (alarms that are currently triggering and looping sound until accepted)
  const [ringingReminders, setRingingReminders] = useState<CustomReminder[]>(() => {
    try {
      const savedIdsRaw = localStorage.getItem("NUCLEO_RINGING_REMINDER_IDS");
      const savedRemindersRaw = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
      if (savedIdsRaw && savedRemindersRaw) {
        const ids: string[] = JSON.parse(savedIdsRaw);
        const reminders: CustomReminder[] = JSON.parse(savedRemindersRaw);
        return reminders
          .filter((rem) => ids.includes(rem.id) && rem.id !== "welcome-reminder" && !rem.title?.includes("Bem-vindo ao nosso sistema") && !rem.title?.includes("Boas-vindas à Gráfica") && !rem.completed);
      }
    } catch (e) {
      console.warn("Error parsing saved ringing reminders:", e);
    }
    return [];
  });

  // Automatically save active ringing reminder IDs to localStorage to persist across reloads
  useEffect(() => {
    try {
      const ids = (Array.isArray(ringingReminders) ? ringingReminders : []).map(r => r.id);
      localStorage.setItem("NUCLEO_RINGING_REMINDER_IDS", JSON.stringify(ids));
    } catch (e) {
      console.error("Error saving ringing reminder IDs:", e);
    }
  }, [ringingReminders]);

  // Sound loop player for active alarms - ONLY runs when user is logged in
  useEffect(() => {
    if (!currentUser || !Array.isArray(ringingReminders) || ringingReminders.length === 0) return;

    // Play sound initially
    playReminderSound();

    // Loop chime/alarm every 2.5 seconds
    const interval = setInterval(() => {
      playReminderSound();
    }, 2500);

    return () => clearInterval(interval);
  }, [currentUser, ringingReminders, soundEnabled]);

  const handleAcceptRingingReminder = (reminderId: string) => {
    setRingingReminders((prev) => (Array.isArray(prev) ? prev : []).filter((r) => r.id !== reminderId));

    const savedRemindersRaw = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    if (savedRemindersRaw) {
      try {
        const list: CustomReminder[] = JSON.parse(savedRemindersRaw);
        const updatedList = (Array.isArray(list) ? list : []).map((rem) => {
          if (rem.id === reminderId) {
            if (rem.type === "date") {
              return { ...rem, completed: true, notified: true };
            } else {
              return { ...rem, notified: true };
            }
          }
          return rem;
        });
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updatedList));
        window.dispatchEvent(new Event("storage"));
      } catch (err) {
        console.error("Error marking ringing reminder as accepted:", err);
      }
    }
  };

  const handleAcceptAllRingingReminders = () => {
    const idsToAccept = (Array.isArray(ringingReminders) ? ringingReminders : []).map(r => r.id);
    setRingingReminders([]);

    const savedRemindersRaw = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    if (savedRemindersRaw) {
      try {
        const list: CustomReminder[] = JSON.parse(savedRemindersRaw);
        const updatedList = (Array.isArray(list) ? list : []).map((rem) => {
          if (idsToAccept.includes(rem.id)) {
            if (rem.type === "date") {
              return { ...rem, completed: true, notified: true };
            } else {
              return { ...rem, notified: true };
            }
          }
          return rem;
        });
        localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updatedList));
        window.dispatchEvent(new Event("storage"));
      } catch (err) {
        console.error("Error marking all ringing reminders as accepted:", err);
      }
    }
  };

  // Setup reminders background ticking - ONLY runs when user is logged in
  useEffect(() => {
    const checkRemindersAndGoals = () => {
      // ONLY RUN IF USER IS LOGGED IN!
      if (!currentUser) return;

      try {
        const now = new Date();
        const currentHHMM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
        
        // Year-month-date for local timezone
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, "0");
        const day = String(now.getDate()).padStart(2, "0");
        const todayDateStr = `${year}-${month}-${day}`;
        const currentDayOfWeek = now.getDay(); // 0 = Sunday, 1 = Monday, etc.

        // 1. CHECK DAILY GOALS REMINDER - ONLY IF CONFIGURED
        if (company?.goalsReminderEnabled) {
          const preferredTime = company.goalsReminderTime || "09:00";
          
          if (currentHHMM === preferredTime) {
            const lastShown = localStorage.getItem("NUCLEO_LAST_GOAL_REMINDER_DATE");
            if (lastShown !== todayDateStr) {
              // Trigger!
              localStorage.setItem("NUCLEO_LAST_GOAL_REMINDER_DATE", todayDateStr);
              
              const pct = progressPercent.toFixed(1);
              let msg = `🎯 Lembrete de Metas: Sua meta de lucro hoje é de R$ ${todayEffectiveGoal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}. `;
              if (todayNetProfitLive >= todayEffectiveGoal && todayEffectiveGoal > 0) {
                msg += `🎉 Parabéns! Você já bateu a meta com R$ ${todayNetProfitLive.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} conquistados! 🏆`;
              } else {
                msg += `Você realizou R$ ${todayNetProfitLive.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} (${pct}%). Faltam R$ ${targetMissingValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}!`;
              }
              
              addToast(msg, "goal");
              
              // Play sound if enabled
              if (soundEnabled) {
                playCashRegisterSound();
              }
            }
          }
        }

        // 2. CHECK CUSTOM GENERAL REMINDERS - ONLY IF CONFIGURED BY USER
        const savedRemindersRaw = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
        if (savedRemindersRaw) {
          let dirty = false;
          const rawList: CustomReminder[] = JSON.parse(savedRemindersRaw);
          const safeRawList = Array.isArray(rawList) ? rawList : [];
          // Clean up any fake default welcome reminders
          const remindersList = safeRawList.filter(
            (rem) => rem.id !== "welcome-reminder" && !rem.title?.includes("Bem-vindo ao nosso sistema") && !rem.title?.includes("Boas-vindas à Gráfica")
          );
          if (remindersList.length !== safeRawList.length) {
            dirty = true;
          }
          
          const updatedList = remindersList.map((originalRem) => {
            let rem = originalRem;

            // Automatically reset notified for weekly recurring reminders if it's a different day, allowing re-triggers!
            if (rem.type === "weekly" && rem.dayOfWeek !== currentDayOfWeek && rem.notified) {
              dirty = true;
              return { ...rem, notified: false };
            }

            if (rem.completed || rem.notified) return rem;
            
            let matches = false;
            if (!rem.isAllDay) {
              if (rem.type === "date" && rem.date === todayDateStr && currentHHMM >= rem.time) {
                matches = true;
              } else if (rem.type === "weekly" && rem.dayOfWeek === currentDayOfWeek && currentHHMM >= rem.time) {
                matches = true;
              }
            } else {
              // All-day reminders trigger on the same day as soon as checker runs (e.g. at app start on that day)
              if (rem.type === "date" && rem.date === todayDateStr) {
                matches = true;
              } else if (rem.type === "weekly" && rem.dayOfWeek === currentDayOfWeek) {
                matches = true;
              }
            }

            if (matches) {
              // Trigger only if user is actively in session
              addToast(`⏰ LEMBRETE ATIVO: ${rem.title} 🔔`, "reminder");
              
              // Push to active alarm ringing list to open persistent overlay & sound loop
              setRingingReminders((prev) => {
                if (prev.some(r => r.id === rem.id)) return prev;
                const newRingList = [...prev, rem];
                try {
                  const ids = newRingList.map(r => r.id);
                  localStorage.setItem("NUCLEO_RINGING_REMINDER_IDS", JSON.stringify(ids));
                } catch (e) {
                  console.error(e);
                }
                return newRingList;
              });

              dirty = true;
              return { ...rem, notified: true };
            }

            return rem;
          });

          if (dirty) {
            localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(updatedList));
            window.dispatchEvent(new CustomEvent("reminders_updated"));
          }
        }

        // 3. CHECK CASH CLOSING REMINDER AT END OF BUSINESS HOURS - GLOBAL (ANY SCREEN, ONCE PER DAY)
        // REGRA ESTRITA: Só pode disparar se o caixa estiver estritamente ABERTO.
        const liveCashSession = cashRegisterRef.current?.currentSession ?? cashRegister?.currentSession;
        const isCashStrictlyOpen = Boolean(
          isRegisterOpenForToday &&
          liveCashSession &&
          isCashSessionActiveOrOpen(liveCashSession) &&
          !isCloseCooldownActive()
        );
        const isReminderEnabled = company?.cashClosingReminderEnabled === true;
        const compScope = resolveCompanyId(currentUser);
        if (isReminderEnabled && isCashStrictlyOpen && compScope) {
          const triggeredKey = `NUCLEO_TRIGGERED_AUTOCLOSE_DATE_${compScope}`;
          const dismissedDate = localStorage.getItem("NUCLEO_DISMISSED_AUTOCLOSE_DATE");
          const triggeredDate = localStorage.getItem(triggeredKey);
          const snoozeUntilRaw = localStorage.getItem("NUCLEO_SNOOZE_CASH_CLOSING_UNTIL");
          const snoozeUntilNum = snoozeUntilRaw ? Number(snoozeUntilRaw) : 0;
          const isSnoozed = snoozeUntilNum > 0 && Date.now() < snoozeUntilNum;
          const snoozeExpired = snoozeUntilNum > 0 && Date.now() >= snoozeUntilNum;
          const isDismissedToday = dismissedDate === todayDateStr;
          const alreadyTriggeredToday = triggeredDate === todayDateStr && !snoozeExpired;

          // Determinar horário de fechamento efetivo de acordo com a configuração da empresa
          let effectiveTime = (company?.cashClosingReminderTime || "").trim();
          if (!effectiveTime) {
            if (company?.businessHours) {
              const dayKeys: (keyof BusinessHours)[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
              const todayKey = dayKeys[currentDayOfWeek];
              const dayConfig = company.businessHours[todayKey];
              if (dayConfig && dayConfig.isOpen && dayConfig.closeTime) {
                effectiveTime = dayConfig.closeTime;
              }
            }
          }
          if (!effectiveTime) {
            effectiveTime = company?.closingTime || "18:00";
          }

          // A tela de lembrete aparece uma vez por dia quando o horário atual >= horário configurado
          const isPastClosing = currentHHMM >= effectiveTime;

          if (isPastClosing && !isDismissedToday && !isSnoozed && !alreadyTriggeredToday && !showAutoClosePrompt) {
            localStorage.setItem(triggeredKey, todayDateStr);
            if (snoozeExpired) {
              localStorage.removeItem("NUCLEO_SNOOZE_CASH_CLOSING_UNTIL");
            }
            setIsTestingAutoClose(false);
            setTestAutoClosePreview(null);
            setClosingAlarmMuted(false);
            setShowAutoClosePrompt(true);
            void sendPwaNotification({
              title: `🌅 ${company?.tradingName || "Gráfica"} — Fechamento de Caixa`,
              body:
                company?.cashClosingReminderMessage ||
                `Expediente encerrando (${effectiveTime}). Hora de conferir e fechar o caixa!`,
              tag: `nucleo-cash-close-${todayDateStr}`,
              vibrate: [220, 100, 220],
              requireInteraction: true,
            });
          }
        }

        // 4. CHECK DAILY AUTO BACKUP AT END OF DAY
        if (company?.dailyAutoBackupEnabled === true && !dailyBackupRunningRef.current) {
          const lastBackupDate = localStorage.getItem(DAILY_BACKUP_LAST_DATE_KEY);
          const dismissedBackupDate = localStorage.getItem(DAILY_BACKUP_DISMISSED_DATE_KEY);
          const snoozeBackupUntil = localStorage.getItem(DAILY_BACKUP_SNOOZE_UNTIL_KEY);
          const isBackupSnoozed = snoozeBackupUntil ? Date.now() < Number(snoozeBackupUntil) : false;

          if (lastBackupDate !== todayDateStr && dismissedBackupDate !== todayDateStr && !isBackupSnoozed) {
            const effectiveBackupTime = getEffectiveDailyBackupTime(company);
            if (currentHHMM >= effectiveBackupTime) {
              const mode = company.dailyAutoBackupMode || "auto_save_and_download";
              const ownerId = resolveCompanyId(currentUser);

              if (mode === "notify_only") {
                if (!showDailyBackupPrompt) {
                  setDailyBackupPromptMode("notify_only");
                  setShowDailyBackupPrompt(true);
                  if (soundEnabled) {
                    playAlertSound("info");
                  }
                }
              } else {
                dailyBackupRunningRef.current = true;
                const shouldDownload = mode === "auto_save_and_download";
                runDailyAutoBackup({
                  ownerId,
                  companyName: company.tradingName || "empresa",
                  mode,
                  triggerDownload: shouldDownload,
                  syncToCloud: true,
                })
                  .then((snap) => {
                    if (snap) {
                      if (shouldDownload) {
                        addToast(
                          `💾 Backup Automático Diário salvo e baixado (${snap.fileName})! Histórico protegido.`,
                          "success"
                        );
                      } else {
                        addToast(
                          `💾 Backup Diário gravado localmente no navegador! Exporte o arquivo .json quando quiser.`,
                          "info"
                        );
                        setDailyBackupPromptMode("local_saved");
                        setShowDailyBackupPrompt(true);
                      }
                      if (soundEnabled) {
                        playAlertSound("success");
                      }
                    }
                  })
                  .finally(() => {
                    dailyBackupRunningRef.current = false;
                  });
              }
            }
          }
        }
      } catch (err) {
        console.error("Error running background reminder tick:", err);
      }
    };

    checkRemindersAndGoals();
    const interval = setInterval(checkRemindersAndGoals, 15000);
    return () => clearInterval(interval);
  }, [currentUser?.id, company, dailyMetaGoal, todayNetProfitLive, progressPercent, targetMissingValue, soundEnabled, cashRegister?.currentSession?.status, cashRegister?.currentSession?.id, isRegisterOpenForToday, showAutoClosePrompt, showDailyBackupPrompt]);

  // Centralized cash register validation helper
  const requireOpenCashRegister = (actionDescription: string): boolean => {
    if (!isRegisterOpenForToday) {
      addToast(`⛔ Caixa Fechado! É necessário abrir o caixa antes de ${actionDescription}.`, "error");
      setActiveTab("sale");
      setShowCashRegisterModal(true);
      return false;
    }
    return true;
  };

  const handleAddExpense = async (expense: Expense): Promise<boolean> => {
    if (!requireOpenCashRegister("qualquer despesa")) {
      return false;
    }
    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) {
      addToast("❌ Usuário não autenticado para salvar despesa.", "error");
      return false;
    }
    const resolvedExpense: Expense = {
      ...expense,
      segmento: expense.segmento || expense.segment || "Geral",
      segment: expense.segmento || expense.segment || "Geral",
    };
    setExpenseSegmentInCache(companyOwnerId, resolvedExpense.id, resolvedExpense.segmento);
    if (currentUser && isSuperDbConfigured()) {
      try {
        const res = await dbSaveExpense(companyOwnerId, resolvedExpense);
        if (!res.success) {
          addToast(`⚠️ Erro ao salvar despesa no SuperDB: ${res.error || "Falha de conexão"}`, "error");
          return false;
        }
      } catch (err: any) {
        console.error("Error syncing expense to SuperDB:", err);
        addToast("⚠️ Falha ao conectar ao servidor ao salvar despesa.", "error");
        return false;
      }
    }
    const stampedExpense = {
      ...resolvedExpense,
      created_at: (resolvedExpense as any).created_at || resolvedExpense.date || new Date().toISOString()
    };
    setExpenses((prev) =>
      [stampedExpense, ...prev.filter((e) => e.id !== stampedExpense.id)].sort(
        (a: any, b: any) => (new Date(b?.created_at || b?.date || 0).getTime() || 0) - (new Date(a?.created_at || a?.date || 0).getTime() || 0)
      )
    );
    playAlertSound("success");
    addToast(`Despesa registrada com sucesso: ${resolvedExpense.description}! 🧾`, "success");
    return true;
  };

  const handleConfirmPayMonthlyBill = async (
    bill: MonthlyBill,
    paidAmount: number,
    paymentMethod: "pix" | "dinheiro" | "cartão",
    paidDate: string
  ): Promise<boolean> => {
    const todayYMD = getTodayBrasiliaYMD();
    const effectivePaidDate =
      paidDate && /^\d{4}-\d{2}-\d{2}$/.test(paidDate) ? paidDate : todayYMD;
    const currentMonthKey = getCurrentMonthKey(todayYMD);
    const expenseId = `exp_fixa_${bill.id}_${currentMonthKey}_${Date.now()}`;

    const newExpense: Expense = {
      id: expenseId,
      description: `${bill.name} (Conta Fixa)`,
      value: Number(paidAmount.toFixed(2)),
      date: effectivePaidDate,
      category: bill.category || "Outros",
      paymentMethod,
      tipo_gasto: "operacional_comprovante",
      segmento: "Geral",
      segment: "Geral",
    };

    const expSaved = await handleAddExpense(newExpense);
    if (!expSaved) {
      return false;
    }

    const updatedBill: MonthlyBill = {
      ...bill,
      paidMonth: currentMonthKey,
      paidAt: effectivePaidDate,
      paidAmount: Number(paidAmount.toFixed(2)),
      paidExpenseId: expenseId,
    };

    if (currentUser && isSuperDbConfigured()) {
      const billSaved = await saveMonthlyBillToSuperDb(updatedBill, currentUser);
      if (!billSaved) {
        addToast(
          "A despesa foi lançada, mas houve falha ao atualizar o status PAGO da conta fixa no SuperDB.",
          "error"
        );
      } else {
        const companyId = resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id;
        notifyRealtimeSync(companyId, "gastos_mensais_updated", { billId: bill.id });
      }
    }

    setBills((prev) => {
      const next = prev.map((b) => (b.id === bill.id ? updatedBill : b));
      try {
        localStorage.setItem("NUCLEO_MONTHLY_BILLS", JSON.stringify(next));
      } catch {}
      return next;
    });

    setDismissedBillIds((prev) => {
      if (!prev.includes(bill.id)) return prev;
      const next = prev.filter((id) => id !== bill.id);
      try {
        if (next.length > 0) {
          sessionStorage.setItem(dismissedBillIdsStorageKey, JSON.stringify(next));
        } else {
          sessionStorage.removeItem(dismissedBillIdsStorageKey);
        }
      } catch {}
      return next;
    });

    const [py, pm, pd] = effectivePaidDate.split("-");
    const formattedDateBR = py && pm && pd ? `${pd}/${pm}/${py}` : effectivePaidDate;
    const formattedAmount = Number(paidAmount.toFixed(2)).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    setBillPendingPayment(null);
    if (isFullscreenModuleOpen) {
      setIsFullscreenModuleOpen(false);
      setIsFullscreenCalcOpen(false);
      setActiveEditingSale(null);
      setActiveEditingCelularSale(null);
      setPendingOrcamentoToEdit(null);
    }
    setIsStandbyActive(false);

    setBillCelebrationNotice({
      id: Date.now(),
      billName: bill.name,
      formattedAmount,
      formattedDateBR,
    });

    return true;
  };

  const handleDeleteExpense = (id: string) => {
    if (!cashRegister.currentSession) {
      addToast("⛔ Ação Bloqueada! Você precisa abrir o caixa antes de remover despesas.", "error");
      return;
    }
    // Check if it's an automated sale cost
    if (id.includes("-cost-") || id.includes("-direct-cost") || id.includes("-extra-cost") || id.includes("-motoboy")) {
      let saleId = "";
      if (id.includes("-cost-")) {
        saleId = id.split("-cost-")[0];
      } else if (id.includes("-direct-cost")) {
        saleId = id.split("-direct-cost")[0];
      } else if (id.includes("-extra-cost")) {
        saleId = id.split("-extra-cost")[0];
      } else if (id.includes("-motoboy")) {
        saleId = id.split("-motoboy")[0];
      }

      const saleToUpdate = sales.find((s) => s.id === saleId);
      if (saleToUpdate) {
        // Create updated copy of the sale
        const updatedSale = { ...saleToUpdate };
        let msg = "Custo automático removido!";
        
        if (id.includes("-cost-")) {
          const costIdx = parseInt(id.split("-cost-")[1], 10);
          if (updatedSale.costItems && updatedSale.costItems.length > costIdx) {
            const removedCost = updatedSale.costItems[costIdx];
            updatedSale.costItems = updatedSale.costItems.filter((_, idx) => idx !== costIdx);
            // Recalculate operationCost based on remaining costItems + extraCost
            const remainingCostSum = updatedSale.costItems.reduce((sum, item) => sum + item.value, 0);
            updatedSale.operationCost = Number((remainingCostSum + (Number(updatedSale.extraCost) || 0)).toFixed(2));
            updatedSale.netProfit = updatedSale.totalValue - updatedSale.operationCost - (updatedSale.useMotoboy ? updatedSale.motoboyCost : 0);
            msg = `Custo "${removedCost.description}" removido da venda do cliente ${saleToUpdate.clientName}! 🗑️`;
          }
        } else if (id.includes("-direct-cost")) {
          const extraKept = Math.max(0, Number(updatedSale.extraCost) || 0);
          updatedSale.operationCost = extraKept;
          updatedSale.netProfit = updatedSale.totalValue - extraKept - (updatedSale.useMotoboy ? updatedSale.motoboyCost : 0);
          msg = `Custo operacional direto zerado para a venda do cliente ${saleToUpdate.clientName}! 🗑️`;
        } else if (id.includes("-extra-cost")) {
          const extraVal = Math.max(0, Number(updatedSale.extraCost) || 0);
          updatedSale.operationCost = Math.max(0, Number(((updatedSale.operationCost || 0) - extraVal).toFixed(2)));
          updatedSale.extraCost = 0;
          updatedSale.extraCostReason = undefined;
          updatedSale.netProfit = updatedSale.totalValue - updatedSale.operationCost - (updatedSale.useMotoboy ? updatedSale.motoboyCost : 0);
          msg = `Custo extra removido da venda do cliente ${saleToUpdate.clientName}! 🗑️`;
        } else if (id.includes("-motoboy")) {
          updatedSale.useMotoboy = false;
          updatedSale.motoboyCost = 0;
          updatedSale.netProfit = updatedSale.totalValue - updatedSale.operationCost;
          msg = `Custo do motoboy removido da venda do cliente ${saleToUpdate.clientName}! 🗑️`;
        }

        // Save updated sale locally
        setSales((prev) => {
          const updatedSales = prev.map((s) => s.id === saleId ? updatedSale : s);
          localStorage.setItem("NUCLEO_SALES", JSON.stringify(updatedSales));
          return updatedSales;
        });
        
        playAlertSound("delete");
        addToast(msg, "info");

        // Sync with SuperDB if configured
        if (isSuperDbConfigured() && currentUser) {
          const companyOwnerId = resolveCompanyId(currentUser);
          dbSaveSale(companyOwnerId, updatedSale)
            .catch((err) => console.error("Error updating sale in SuperDB after cost deletion:", err));
        }
        return;
      }
    }

    // Standard standalone expense deletion logic
    const expense = expenses.find((e) => e.id === id);
    const ownerId = resolveCompanyId(currentUser);
    if (expense) {
      const auditRecord: DeletionAuditRecord = {
        id: `del_exp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        deletedAt: new Date().toISOString(),
        itemType: "despesa",
        itemId: expense.id,
        itemTitle: `Despesa - ${expense.description}`,
        totalValue: Number(expense.value) || 0,
        paidValue: Number(expense.value) || 0,
        details: `Despesa na categoria [${expense.category}] excluída`,
        deletedByUserId: currentUser?.id || "",
        deletedByName: currentUser?.name || "Administrador",
        deletedByUsername: currentUser?.username || "admin",
        deletedByRole: isAttendant ? "atendente" : "administrador"
      };
      if (ownerId) {
        saveLocalDeletionAuditRecord(auditRecord, ownerId);
        setDeletionAuditRecords(prev => [auditRecord, ...prev]);
      }
    }
    setExpenses((prev) => {
      const updatedExpenses = prev.filter((e) => e.id !== id);
      localStorage.setItem("NUCLEO_EXPENSES", JSON.stringify(updatedExpenses));
      return updatedExpenses;
    });
    
    playAlertSound("delete");
    addToast(`Despesa excluída com sucesso! 🗑️`, "info");
    if (isSuperDbConfigured()) {
      dbDeleteExpense(id, ownerId)
        .catch((err) => console.error("Error deleting expense from SuperDB:", err));
    }
  };

  // Auto-sync goal configurations to local storage and SuperDB
  useEffect(() => {
    localStorage.setItem("NUCLEO_GOAL_VALUE", String(goalValue));
    localStorage.setItem("NUCLEO_GOAL_TYPE", goalType);
    if (currentUser?.id && isSuperDbConfigured() && goalValue > 0) {
      const companyOwnerId = resolveCompanyId(currentUser);
      dbSaveGoals(companyOwnerId, goalValue, goalType, notifiedGoalValue, notifiedGoalDate)
        .catch((err) => console.error("Error syncing goals to SuperDB:", err));
    }
  }, [goalValue, goalType, notifiedGoalValue, notifiedGoalDate, currentUser]);

  const lastGoalValueRef = useRef<number>(goalValue);
  useEffect(() => {
    if (goalValue !== lastGoalValueRef.current) {
      if (goalValue > 0) {
        addToast(`Meta de lucro configurada para R$ ${goalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}! 🎯`, "info");
      }
      lastGoalValueRef.current = goalValue;
    }
  }, [goalValue]);

  const lastGoalTypeRef = useRef<string>(goalType);
  useEffect(() => {
    if (goalType !== lastGoalTypeRef.current) {
      addToast(`Tipo de meta alterado para ${goalType === 'daily' ? 'Diário' : 'Geral'}! 📅`, "info");
      lastGoalTypeRef.current = goalType;
    }
  }, [goalType]);

  // Handle Meta limits on changes
  useEffect(() => {
    const effectiveGoal = goalType === "daily" ? todayEffectiveGoal : goalValue;
    if (effectiveGoal <= 0) {
      setShowCongratsOverlay(false);
      return;
    }

    // Calculate today's net profit
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    const todayStr = `${year}-${month}-${day}`;

    const achieved = goalType === "daily" ? todayNetProfitLive : totalNetProfitLive;
    const isMet = achieved >= effectiveGoal;

    if (isMet) {
      const currentDateStr = todayStr;
      const alreadyNotifiedVal = notifiedGoalValue === effectiveGoal;
      const alreadyNotifiedDay = goalType === "daily" ? (notifiedGoalDate === currentDateStr) : true;

      if (!alreadyNotifiedVal || !alreadyNotifiedDay) {
        // Format goal summary strictly with 2 decimal places (prevents 3-decimal JS locale output)
        const goalSummary = `Você atingiu a meta de R$ ${effectiveGoal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} com um lucro de R$ ${achieved.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}!`;
        
        // Premium visualization toast alert + animated global banner
        addToast(`🎉 META ALCANÇADA! ${goalSummary} 🏆`, "goal");
        pushAnimatedBanner({
          id: `goal-${currentDateStr}-${effectiveGoal}`,
          kind: "goal",
          title: "🏆 Parabéns! Meta Diária Batida!",
          message: goalSummary,
        });

        // Native PWA notification via Service Worker
        void sendPwaNotification({
          title: `🏆 Meta Diária Batida! — ${company?.tradingName || "Gráfica"}`,
          body: goalSummary,
          tag: `nucleo-goal-${currentDateStr}`,
          vibrate: [200, 80, 200, 80, 320],
          requireInteraction: true,
        });

        // Broadcast para todos os outros aparelhos conectados da empresa
        if (currentUser) {
          const compId = resolveCompanyId(currentUser);
          if (compId) {
            broadcastRealtime(compId, "goal_reached_alert", {
              date: currentDateStr,
              effectiveGoal,
              achieved,
            });
          }
        }

        // Show congrats full screen animated celebratory screen
        setShowCongratsOverlay(true);

        // Persist notifications settings
        setNotifiedGoalValue(effectiveGoal);
        localStorage.setItem("NUCLEO_NOTIFIED_GOAL_VALUE", String(effectiveGoal));
        
        setNotifiedGoalDate(currentDateStr);
        localStorage.setItem("NUCLEO_NOTIFIED_GOAL_DATE", currentDateStr);
      }
    } else {
      setShowCongratsOverlay(false);
      if (notifiedGoalValue === effectiveGoal) {
        setNotifiedGoalValue(-1);
        localStorage.removeItem("NUCLEO_NOTIFIED_GOAL_VALUE");
      }
    }
  }, [sales, goalValue, goalType, notifiedGoalValue, notifiedGoalDate, todayEffectiveGoal, todayNetProfitLive, totalNetProfitLive]);

  const handleOpenRegister = async (valorAbertura: number, operador: string) => {
    cashRegisterCloseCooldownUntilRef.current = 0;
    cashRegisterOpenCooldownUntilRef.current = Date.now() + 30000;
    markCashRegisterJustOpened(30000);
    setBypassTodayClosure(false);

    // Block duplicate opening for same day if already confirmed open
    const localToday = new Date();
    const year = localToday.getFullYear();
    const month = String(localToday.getMonth() + 1).padStart(2, '0');
    const day = String(localToday.getDate()).padStart(2, '0');
    const todayDateStr = `${year}-${month}-${day}`;

    // check currentSession: if already open and marked open, smoothly confirm and close modal
    if (cashRegister.currentSession && cashRegister.currentSession.status === "aberto") {
      const activeSessionDate = getLocalDateFromISO(cashRegister.currentSession.dataAbertura);
      if (activeSessionDate === todayDateStr && isRegisterOpenForToday) {
        addToast("✅ O caixa já está aberto e ativo para o expediente de hoje!", "info");
        setShowCashRegisterModal(false);
        setIsGlobalRegisterOpen(true);
        return;
      }
    }

    const sessionUUID = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
      ? crypto.randomUUID()
      : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
          const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
          return v.toString(16);
        });

    const newSession: CashRegisterSession = {
      id: sessionUUID,
      status: "aberto",
      valorAbertura,
      dataAbertura: new Date().toISOString(),
      operador
    };

    const currentHistory = Array.isArray(cashRegister?.history) ? cashRegister.history : (Array.isArray(cashRegisterRef.current?.history) ? cashRegisterRef.current.history : []);
    const updatedState: CashRegisterState = {
      currentSession: newSession,
      history: currentHistory
    };

    setCashRegister(updatedState);
    cashRegisterRef.current = updatedState;
    localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updatedState));
    localStorage.setItem("NUCLEO_CASH_REGISTER_ACTIVE", "true");
    localStorage.setItem("NUCLEO_LAST_CASH_REGISTER_SYNCED_DATE", newSession.dataAbertura);
    localStorage.removeItem("NUCLEO_SNOOZE_CASH_CLOSING_UNTIL");
    localStorage.removeItem("NUCLEO_DISMISSED_AUTOCLOSE_DATE");
    setIsGlobalRegisterOpen(true);

    // Play welcome beep
    playLoginBeep();

    const companyId = resolveCompanyId(currentUser);
    if (!companyId) return;

    // Direct SuperDB persistence (caixa_status with onConflict: user_id for both profile + auth UID, sessoes_caixa, and sales mirror)
    if (isSuperDbConfigured()) {
      await dbOpenGlobalCashRegister(companyId, newSession);
      await dbSaveCashRegister(companyId, updatedState);
    }

    // Re-arm 30s open cooldown after DB writes settle so delayed background pollers cannot close
    cashRegisterOpenCooldownUntilRef.current = Date.now() + 30000;
    markCashRegisterJustOpened(30000);

    addToast(`🔓 Caixa aberto com troco de R$ ${valorAbertura.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}!`, "success");
    setShowCashRegisterModal(false);
  };

  const handleCloseRegister = async (valorFechamentoReal: number, observacoes: string) => {
    // Pause all background pollers / realtime re-open events immediately
    cashRegisterOpenCooldownUntilRef.current = 0;
    clearCashRegisterOpenCooldown();
    cashRegisterCloseCooldownUntilRef.current = Date.now() + 20000;
    markCashRegisterJustClosed(20000);

    let currentSession = cashRegister.currentSession || cashRegisterRef.current?.currentSession;
    if (!currentSession) {
      try {
        const saved = localStorage.getItem("NUCLEO_CASH_REGISTER");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.currentSession) currentSession = parsed.currentSession;
        }
      } catch (e) {}
    }
    if (!currentSession) {
      currentSession = {
        id: "session_" + Date.now(),
        status: "aberto",
        valorAbertura: 0,
        dataAbertura: new Date().toISOString(),
        operador: currentUser?.name || "Operador"
      };
    }

    let cashInflow = 0;
    let pixInflow = 0;
    let cardInflow = 0;
    let totalSales = 0;
    let operationCosts = 0;
    let totalMotoboy = 0;
    let entradasServico = 0;
    let count = 0;

    const serviceKeywords = [
      "servico", "serviço", "arte", "impressao", "impressão", "criacao", "criação", 
      "design", "mao de obra", "mão de obra", "recarregar", "plotagem", "xerox", 
      "copia", "cópia", "taxa", "encadernacao", "encadernação", "adesivo", 
      "panfleto", "cartao", "cartão", "banner", "corte", "placa", "encadernar",
      "personaliz", "estamp"
    ];

    sales.forEach((sale) => {
      if (sale.isBudget) return;
      const orderDateStr = getSaleOrderDate(sale);
      if (isDateInSession(orderDateStr, currentSession)) {
        count++;
        totalSales += sale.totalValue;
        operationCosts += getSaleOperationCost(sale);
        if (sale.useMotoboy) {
          totalMotoboy += sale.motoboyCost || 0;
        }

        if (sale.items && sale.items.length > 0) {
          sale.items.forEach(item => {
            const desc = (item.description || "").toLowerCase().trim();
            const isService = serviceKeywords.some(keyword => desc.includes(keyword));
            if (isService) {
              entradasServico += Number(item.totalValue) || 0;
            }
          });
        }
      }

      if (sale.payments && sale.payments.length > 0) {
        sale.payments.forEach((p) => {
          const amt = Number(p.amount) || 0;
          const method = String(p.method || "dinheiro").toLowerCase();
          const pDateStr = p.date || sale.date;
          if (isDateInSession(pDateStr, currentSession)) {
            if (method === "dinheiro") {
              cashInflow += amt;
            } else if (method === "pix") {
              pixInflow += amt;
            } else {
              cardInflow += amt;
            }
          }
        });
      } else {
        const sDateStr = sale.date;
        if (isDateInSession(sDateStr, currentSession)) {
          const meth = String(sale.paymentMethod || "dinheiro").toLowerCase();
          const amt = sale.balanceDue === 0 ? sale.totalValue : (sale.downPayment || 0);
          if (meth === "dinheiro") {
            cashInflow += amt;
          } else if (meth === "pix") {
            pixInflow += amt;
          } else {
            cardInflow += amt;
          }
        }
      }
    });

    // Sum standalone expenses created during active session
    let expensesTotal = 0;
    let expensesPaidInCash = 0;

    const parseExpenseDescription = (desc: string, expObj?: any) => {
      if (expObj?.paymentMethod) {
        const pm = String(expObj.paymentMethod).toLowerCase();
        if (pm.includes("pix")) return { cleanDesc: desc, method: "pix" };
        if (pm.includes("cart") || pm.includes("card")) return { cleanDesc: desc, method: "cartão" };
        if (pm.includes("dinh") || pm.includes("cash")) return { cleanDesc: desc, method: "dinheiro" };
      }
      if (!desc) return { cleanDesc: "", method: "dinheiro" };
      const trimmed = desc.trim();
      const lower = trimmed.toLowerCase();

      if (lower.startsWith("[pix]") || lower.includes("meiopag:pix")) {
        return { cleanDesc: trimmed.replace(/\[pix\]/gi, "").trim(), method: "pix" };
      }
      if (lower.startsWith("[cartão]") || lower.startsWith("[cartao]") || lower.includes("meiopag:cartao")) {
        return { cleanDesc: trimmed.replace(/\[cartã?o\]/gi, "").trim(), method: "cartão" };
      }
      if (lower.startsWith("[dinheiro]") || lower.includes("meiopag:dinheiro")) {
        return { cleanDesc: trimmed.replace(/\[dinheiro\]/gi, "").trim(), method: "dinheiro" };
      }

      if (lower.includes("[pix]")) return { cleanDesc: trimmed, method: "pix" };
      if (lower.includes("[cartão]") || lower.includes("[cartao]")) return { cleanDesc: trimmed, method: "cartão" };

      return { cleanDesc: trimmed, method: "dinheiro" };
    };

    expenses.forEach((expense) => {
      if (!expense.date) return;
      if (isDateInSession(expense.date, currentSession)) {
        const val = Number(expense.value) || 0;
        expensesTotal += val;

        const { method } = parseExpenseDescription(expense.description, expense);
        if (method === "dinheiro") {
          expensesPaidInCash += val;
        }
      }
    });

    const totalCustos = operationCosts + expensesTotal + totalMotoboy;
    const expected = currentSession.valorAbertura + cashInflow - expensesPaidInCash;
    const totalEntradas = cashInflow + pixInflow + cardInflow;
    const lucroLiquido = totalEntradas - totalCustos;

    const auditTrail = `📊 DETALHAMENTO DE FECHAMENTO DO DIA:\n` +
      `• Entradas / Sinais (Caixa): R$ ${totalEntradas.toFixed(2)}\n` +
      `• Entrada de Serviços: R$ ${totalSales.toFixed(2)}\n` +
      `• Custos / Despesas Globais: R$ ${totalCustos.toFixed(2)} (Custo Operacional: R$ ${operationCosts.toFixed(2)} | Despesas Totais: R$ ${expensesTotal.toFixed(2)} (Dinheiro: R$ ${expensesPaidInCash.toFixed(2)}) | Motoboy: R$ ${totalMotoboy.toFixed(2)})\n` +
      `• Lucro Real do Turno: R$ ${lucroLiquido.toFixed(2)}\n` +
      `• Dinheiro Líquido Esperado na Gaveta: R$ ${expected.toFixed(2)}\n` +
      `• Recebido via Dinheiro: R$ ${cashInflow.toFixed(2)} | PIX: R$ ${pixInflow.toFixed(2)} | Cartão: R$ ${cardInflow.toFixed(2)}\n` +
      `• Dinheiro Físico Contado: R$ ${valorFechamentoReal.toFixed(2)}\n` +
      `• Diferença / Quebra: R$ ${(valorFechamentoReal - expected).toFixed(2)}`;

    const finalNotes = observacoes 
      ? `${observacoes.trim()}\n\n${auditTrail}`
      : auditTrail;

    const closedSession: CashRegisterSession = {
      ...currentSession,
      status: "fechado",
      valorFechamentoEsperado: expected,
      valorFechamentoReal,
      dataFechamento: new Date().toISOString(),
      observacoes: finalNotes
    };

    const existingHist = Array.isArray(cashRegister?.history) ? cashRegister.history : (Array.isArray(cashRegisterRef.current?.history) ? cashRegisterRef.current.history : []);
    const updatedState: CashRegisterState = {
      currentSession: null,
      history: [closedSession, ...existingHist]
    };

    // Immediately set closed state locally & in localStorage before async DB writes
    setCashRegister(updatedState);
    cashRegisterRef.current = updatedState;
    try {
      localStorage.setItem("NUCLEO_CASH_REGISTER", JSON.stringify(updatedState));
      localStorage.setItem("NUCLEO_LAST_CASH_REGISTER_SYNCED_DATE", closedSession.dataFechamento);
      localStorage.removeItem("NUCLEO_CASH_REGISTER_ACTIVE");
    } catch (e) {}
    const closingFromExitFlow = isExitCashCheckActiveRef.current || isExitCashCheckActive;
    setIsGlobalRegisterOpen(false);
    if (showAutoClosePrompt && !isTestingAutoClose) {
      stopClosingMelodyAudio();
      setShowAutoClosePrompt(false);
    }
    if (!closingFromExitFlow) {
      setShowCashRegisterModal(false);
    }

    // Play closing sound
    playCloseRegisterSound();

    const companyId = resolveCompanyId(currentUser);
    if (!companyId) {
      if (closingFromExitFlow) {
        setShowCashRegisterModal(false);
        setExitCashCheckMode(false);
        executeActualLogout();
      }
      return;
    }

    // Direct SuperDB persistence (caixa_status with onConflict: 'user_id', sessoes_caixa, historico_caixas, sales mirror)
    if (isSuperDbConfigured()) {
      await dbCloseGlobalCashRegister(companyId, currentSession.id, {
        ...closedSession,
        totalVendas: totalSales,
        totalDespesas: expensesTotal
      });
      await dbSaveCashRegister(companyId, updatedState);
    }

    // Re-arm cooldown after DB writes settle so delayed background pollers cannot reopen
    cashRegisterCloseCooldownUntilRef.current = Date.now() + 20000;
    markCashRegisterJustClosed(20000);

    addToast("🔒 Caixa fechado com sucesso e históricos de turnos registrados!", "success");
    setShowCashRegisterModal(false);

    if (closingFromExitFlow) {
      setExitCashCheckMode(false);
      executeActualLogout();
      return;
    }

    // If Daily Auto Backup is enabled and hasn't been executed today yet, run/notify on register close
    if (currentUser && company?.dailyAutoBackupEnabled === true) {
      const todayCloseStr = getTodayLocalDateStr();
      const lastBackupDate = localStorage.getItem(DAILY_BACKUP_LAST_DATE_KEY);
      if (lastBackupDate !== todayCloseStr && !dailyBackupRunningRef.current) {
        const mode = company.dailyAutoBackupMode || "auto_save_and_download";
        if (mode === "notify_only") {
          setDailyBackupPromptMode("notify_only");
          setShowDailyBackupPrompt(true);
        } else {
          dailyBackupRunningRef.current = true;
          const shouldDownload = mode === "auto_save_and_download";
          runDailyAutoBackup({
            ownerId: companyId,
            companyName: company.tradingName || "empresa",
            mode,
            triggerDownload: shouldDownload,
            syncToCloud: true,
          })
            .then((snap) => {
              if (snap) {
                addToast(
                  shouldDownload
                    ? `💾 Backup Automático Diário baixado no fechamento (${snap.fileName})!`
                    : `💾 Backup Automático Diário salvo localmente no fechamento!`,
                  "success"
                );
              }
            })
            .finally(() => {
              dailyBackupRunningRef.current = false;
            });
        }
      }
    }
  };

  const handleDailyBackupDownloadAndConfirm = async () => {
    if (!currentUser) return;
    setRunningDailyBackupAction(true);
    try {
      const ownerId = resolveCompanyId(currentUser);
      const snap = await runDailyAutoBackup({
        ownerId,
        companyName: company?.tradingName || "empresa",
        mode: company?.dailyAutoBackupMode || "auto_save_and_download",
        triggerDownload: true,
        syncToCloud: true,
      });
      if (snap) {
        addToast(`💾 Backup Diário "${snap.fileName}" exportado e salvo com sucesso!`, "success");
        setShowDailyBackupPrompt(false);
      } else {
        addToast("Falha ao gerar arquivo de backup. Tente novamente.", "error");
      }
    } finally {
      setRunningDailyBackupAction(false);
    }
  };

  const handleDailyBackupSaveLocalOnly = async () => {
    if (!currentUser) return;
    setRunningDailyBackupAction(true);
    try {
      const ownerId = resolveCompanyId(currentUser);
      const snap = await runDailyAutoBackup({
        ownerId,
        companyName: company?.tradingName || "empresa",
        mode: "local_only",
        triggerDownload: false,
        syncToCloud: true,
      });
      if (snap) {
        addToast("💾 Cópia diária salva localmente no navegador (IndexedDB)!", "success");
        setShowDailyBackupPrompt(false);
      }
    } finally {
      setRunningDailyBackupAction(false);
    }
  };

  const handleDailyBackupSnooze = () => {
    const snoozeTime = Date.now() + 15 * 60 * 1000;
    localStorage.setItem(DAILY_BACKUP_SNOOZE_UNTIL_KEY, String(snoozeTime));
    setShowDailyBackupPrompt(false);
    addToast("⏰ Lembrete de backup diário adiado por 15 minutos.", "info");
  };

  const handleDailyBackupDismissToday = () => {
    localStorage.setItem(DAILY_BACKUP_DISMISSED_DATE_KEY, getTodayLocalDateStr());
    setShowDailyBackupPrompt(false);
    addToast("Notificação de backup diário dispensada por hoje.", "info");
  };

  const handleAutoCloseSnooze = () => {
    stopClosingMelodyAudio();
    if (!isTestingAutoClose) {
      const snoozeTime = Date.now() + 15 * 60 * 1000;
      localStorage.setItem("NUCLEO_SNOOZE_CASH_CLOSING_UNTIL", String(snoozeTime));
      addToast("⏰ Lembrete de fechamento adiado por 15 minutos. Bom trabalho!", "info");
    }
    setIsTestingAutoClose(false);
    setTestAutoClosePreview(null);
    setShowAutoClosePrompt(false);
  };

  const handleAutoCloseDismiss = () => {
    stopClosingMelodyAudio();
    if (!isTestingAutoClose) {
      const now = new Date();
      const year = now.getFullYear();
      const month = String(now.getMonth() + 1).padStart(2, "0");
      const day = String(now.getDate()).padStart(2, "0");
      const todayDateStr = `${year}-${month}-${day}`;
      localStorage.setItem("NUCLEO_DISMISSED_AUTOCLOSE_DATE", todayDateStr);
      addToast("🌙 Lembrete encerrado por hoje. Bom descanso!", "info");
    }
    setIsTestingAutoClose(false);
    setTestAutoClosePreview(null);
    setShowAutoClosePrompt(false);
  };

  const handleOpenCashRegisterFromReminder = () => {
    stopClosingMelodyAudio();
    setIsTestingAutoClose(false);
    setTestAutoClosePreview(null);
    setShowAutoClosePrompt(false);
    setShowCashRegisterModal(true);
  };

  const handleAutoCloseConfirm = () => {
    stopClosingMelodyAudio();
    setIsTestingAutoClose(false);
    setTestAutoClosePreview(null);
    if (!cashRegister?.currentSession) {
      setShowAutoClosePrompt(false);
      return;
    }
    
    const currentSession = cashRegister.currentSession;
    const closingTime = company?.closingTime || "18:00";
    
    let cashInflow = 0;
    let totalPixInflow = 0;
    let totalCardInflow = 0;
    let totalSalesInSession = 0;
    let salesCount = 0;
    let operationCosts = 0;
    let totalMotoboy = 0;
    let entradasServico = 0;

    const serviceKeywords = [
      "servico", "serviço", "arte", "impressao", "impressão", "criacao", "criação", 
      "design", "mao de obra", "mão de obra", "recarregar", "plotagem", "xerox", 
      "copia", "cópia", "taxa", "encadernacao", "encadernação", "adesivo", 
      "panfleto", "cartao", "cartão", "banner", "corte", "placa", "encadernar",
      "personaliz", "estamp"
    ];

    sales.forEach((sale) => {
      if (sale.isBudget) return;
      const orderDateStr = getSaleOrderDate(sale);
      if (isDateInSession(orderDateStr, currentSession)) {
        salesCount++;
        totalSalesInSession += sale.totalValue;
        operationCosts += getSaleOperationCost(sale);
        if (sale.useMotoboy) {
          totalMotoboy += sale.motoboyCost || 0;
        }

        if (sale.items && sale.items.length > 0) {
          sale.items.forEach(item => {
            const desc = (item.description || "").toLowerCase().trim();
            const isService = serviceKeywords.some(keyword => desc.includes(keyword));
            if (isService) {
              entradasServico += Number(item.totalValue) || 0;
            }
          });
        }
      }

      if (sale.payments && sale.payments.length > 0) {
        sale.payments.forEach((p) => {
          const amt = Number(p.amount) || 0;
          const method = String(p.method || "dinheiro").toLowerCase();
          const pDateStr = p.date || sale.date;
          if (isDateInSession(pDateStr, currentSession)) {
            if (method === "dinheiro") {
              cashInflow += amt;
            } else if (method === "pix") {
              totalPixInflow += amt;
            } else {
              totalCardInflow += amt;
            }
          }
        });
      } else {
        const sDateStr = sale.date;
        if (isDateInSession(sDateStr, currentSession)) {
          const meth = String(sale.paymentMethod || "dinheiro").toLowerCase();
          const amt = sale.balanceDue === 0 ? sale.totalValue : (sale.downPayment || 0);
          if (meth === "dinheiro") {
            cashInflow += amt;
          } else if (meth === "pix") {
            totalPixInflow += amt;
          } else {
            totalCardInflow += amt;
          }
        }
      }
    });

    // Sum standalone expenses created during active session
    let expensesTotal = 0;
    expenses.forEach((expense) => {
      if (!expense.date) return;
      if (isDateInSession(expense.date, currentSession)) {
        expensesTotal += Number(expense.value) || 0;
      }
    });

    const totalCustos = operationCosts + expensesTotal + totalMotoboy;
    const expectedInDrawer = currentSession.valorAbertura + cashInflow - totalCustos;
    const totalFreeVolume = cashInflow + totalPixInflow + totalCardInflow;
    const lucroLiquido = totalFreeVolume - totalCustos;

    const observations = `🔒 FECHAMENTO AUTOMÁTICO SOLICITADO (Fim do Expediente h: ${closingTime})\n\n` +
      `Contabilidade automática realizada pelo sistema pós prompt do operador:\n` +
      `• Saldo de Abertura: R$ ${currentSession.valorAbertura.toFixed(2)}\n` +
      `• Entradas / Sinais (Caixa): R$ ${totalFreeVolume.toFixed(2)}\n` +
      `• Entrada de Serviços: R$ ${totalSalesInSession.toFixed(2)}\n` +
      `• Custos Totais: R$ ${totalCustos.toFixed(2)} (Custo Operacional: R$ ${operationCosts.toFixed(2)} | Despesas: R$ ${expensesTotal.toFixed(2)} | Motoboy: R$ ${totalMotoboy.toFixed(2)})\n` +
      `• Lucro Real Calculado: R$ ${lucroLiquido.toFixed(2)}\n` +
      `• Entrada em Dinheiro Físico: + R$ ${cashInflow.toFixed(2)}\n` +
      `• Saída de Fundo via Despesas: - R$ ${totalCustos.toFixed(2)}\n` +
      `• Dinheiro Líquido Esperado na Gaveta: R$ ${expectedInDrawer.toFixed(2)}\n` +
      `• Recursos via PIX: R$ ${totalPixInflow.toFixed(2)}\n` +
      `• Recursos via Cartão: R$ ${totalCardInflow.toFixed(2)}\n` +
      `• Total de Pedidos Faturados: ${salesCount} vendas\n` +
      `• Saldo Total Entrado Livre (Dinheiro + Pix + Cartão): R$ ${totalFreeVolume.toFixed(2)}`;

    handleCloseRegister(expectedInDrawer, observations);
    setShowAutoClosePrompt(false);
  };

  // Save or edit action handler (SuperDB-first persistence before updating React state / localStorage)
  const handleSaleSaved = async (newSale: Sale, options?: { suppressToast?: boolean }): Promise<boolean> => {
    if (!requireOpenCashRegister("qualquer venda")) {
      return false;
    }
    const exists = sales.some((s) => s.id === newSale.id);

    const operatorRole: "atendente" | "administrador" = 
      (currentUser?.role === "atendente" || currentUser?.role === "seller") ? "atendente" : "administrador";
    const operatorName = currentUser?.name || currentUser?.username || "Administrador";
    const operatorId = currentUser?.id || "admin";

    const saleSegment: BusinessSegment = inferSaleSegment(newSale);
    const attributedSale: Sale = {
      ...newSale,
      segmento: saleSegment,
      segment: saleSegment,
      sellerId: newSale.sellerId || operatorId,
      sellerName: newSale.sellerName || operatorName,
      sellerRole: newSale.sellerRole || operatorRole,
      ...(((newSale as any).created_at || newSale.date) ? { created_at: (newSale as any).created_at || newSale.date } : { created_at: new Date().toISOString() })
    } as Sale;

    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) {
      addToast("❌ Usuário não autenticado para registrar venda.", "error");
      return false;
    }

    // 1. WRITE-AHEAD LOGGING (WAL) PRE-COMMIT
    const walEntry = writeToSalesWal("SAVE_SALE", attributedSale, companyOwnerId);

    // 2. Persist to SuperDB FIRST before updating React state / localStorage
    let savedOffline = false;
    if (currentUser && isSuperDbConfigured()) {
      if (!isBrowserOnline()) {
        removeSalesWalEntry(walEntry.id);
        enqueueOfflineSync({
          kind: "sale",
          recordId: attributedSale.id,
          companyId: companyOwnerId,
          payload: attributedSale,
        });
        savedOffline = true;
      } else {
        try {
          const ok = await dbSaveSale(companyOwnerId, attributedSale);
          if (!ok) {
            if (!isBrowserOnline()) {
              removeSalesWalEntry(walEntry.id);
              enqueueOfflineSync({
                kind: "sale",
                recordId: attributedSale.id,
                companyId: companyOwnerId,
                payload: attributedSale,
              });
              savedOffline = true;
            } else {
              updateSalesWalEntryStatus(walEntry.id, "failed", "dbSaveSale returned false");
              addToast("❌ Erro ao salvar venda no SuperDB. Tente novamente.", "error");
              return false;
            }
          } else {
            updateSalesWalEntryStatus(walEntry.id, "synced");
          }
        } catch (err: any) {
          if (isLikelyNetworkError(err)) {
            removeSalesWalEntry(walEntry.id);
            enqueueOfflineSync({
              kind: "sale",
              recordId: attributedSale.id,
              companyId: companyOwnerId,
              payload: attributedSale,
            });
            savedOffline = true;
          } else {
            console.error("Error syncing sale to SuperDB via WAL:", err);
            updateSalesWalEntryStatus(walEntry.id, "failed", err?.message);
            addToast("❌ Falha ao sincronizar venda com o banco de dados.", "error");
            return false;
          }
        }
      }
    }

    // 3. Decrement stock of matched catalog products OR auto-register new items in 'produtos' on a new sale
    if (!exists) {
      const processedDescriptions = new Set(
        (Array.isArray(catalogProducts) ? catalogProducts : []).map((p) => String(p.description).trim().toLowerCase())
      );

      for (const item of newSale.items) {
        const rawDesc = String(item.description || "").trim();
        if (!rawDesc) continue;
        const descMatch = rawDesc.toLowerCase();

        const matchedProduct = catalogProducts.find(
          (p) =>
            (item.productId && String(p.id) === String(item.productId)) ||
            String(p.description).trim().toLowerCase() === descMatch
        );

        if (matchedProduct) {
          const qty = Number(item.quantity) || 0;
          if (qty > 0) {
            const newStock = Math.max(0, matchedProduct.currentStock - qty);
            if (currentUser && isSuperDbConfigured()) {
              await dbUpdateProductStock(companyOwnerId, matchedProduct.id, newStock)
                .catch((err) => console.error(`Error updating stock for product ${matchedProduct.description}:`, err));
            }
            setCatalogProducts((prev) =>
              prev.map((p) => (p.id === matchedProduct.id ? { ...p, currentStock: newStock } : p))
            );
          }
        } else if (!processedDescriptions.has(descMatch)) {
          processedDescriptions.add(descMatch);
          const unitSale = Number(item.unitValue) || 0;
          const unitCost = Number(item.unitCost) || 0;
          const newCatalogProduct: CatalogProduct = {
            id: Math.random().toString(36).substring(2, 10).toUpperCase(),
            description: rawDesc,
            costPrice: unitCost,
            salePrice: unitSale,
            profit: Number((unitSale - unitCost).toFixed(2)),
            minStock: 0,
            currentStock: 0,
            segmento: saleSegment,
            segment: saleSegment,
            status: "ativo",
            is_draft: false
          };

          setProductSegmentInCache(companyOwnerId, newCatalogProduct.id, saleSegment);
          const curMeta = loadProductMetaMap(companyOwnerId);
          saveProductMetaMap(companyOwnerId, {
            ...curMeta,
            [newCatalogProduct.id]: {
              ...(curMeta[newCatalogProduct.id] || {}),
              segmento: saleSegment,
            },
          });

          if (currentUser && isSuperDbConfigured()) {
            try {
              await dbSaveCatalogProduct(newCatalogProduct, companyOwnerId);
            } catch (err) {
              console.error(`Error auto-registering product "${rawDesc}" in 'produtos':`, err);
            }
          }

          setCatalogProducts((prev) => {
            const alreadyInPrev = prev.some(
              (p) => String(p.description).trim().toLowerCase() === descMatch
            );
            const updated = alreadyInPrev ? prev : [newCatalogProduct, ...prev];
            syncTenantProductsCache(companyOwnerId, updated);
            return updated;
          });
        }
      }

      if (currentUser && isSuperDbConfigured()) {
        try {
          const freshProducts = await dbGetCatalogProducts(companyOwnerId);
          if (freshProducts) {
            setCatalogProducts(freshProducts);
            syncTenantProductsCache(companyOwnerId, freshProducts);
          }
        } catch (err) {
          console.warn("Aviso ao recarregar catálogo após venda:", err);
        }
      }
      window.dispatchEvent(new CustomEvent("products_updated"));
    }

    setSales((prev) => {
      const existsInPrev = prev.some((s) => s.id === attributedSale.id);
      if (existsInPrev) {
        return prev.map((s) => (s.id === attributedSale.id ? attributedSale : s));
      }
      return [attributedSale, ...prev];
    });
    if (!attributedSale.isBudget && attributedSale.id) {
      setBudgets((prev) => prev.filter((b) => b.id !== attributedSale.id));
      setDbSavedOrcamentos((prev) => prev.filter((o) => o.id !== attributedSale.id));
    }

    if (!exists) {
      setSalesStatusFilter("all");
      setSalesDateFilter("today");
      setFilterPeriod("today");
    }
    setActiveEditingSale(null);

    broadcastRealtime("sales_updated", { sale: attributedSale }, companyOwnerId);

    if (!options?.suppressToast) {
      setHighPriorityNotification({
        id: attributedSale.id,
        title: exists ? "Venda Atualizada!" : "Nova Venda Registrada!",
        clientName: attributedSale.clientName,
        totalValue: attributedSale.totalValue,
        paymentMethod: attributedSale.paymentMethod ? attributedSale.paymentMethod.toUpperCase() : "DINHEIRO",
      });

      const formattedSaleTotal = `R$ ${Number(attributedSale.totalValue || 0).toLocaleString("pt-BR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
      addToast(
        savedOffline
          ? `Venda de "${attributedSale.clientName}" salva offline — será sincronizada ao voltar a internet.`
          : exists
          ? `Venda de "${attributedSale.clientName}" atualizada com sucesso!`
          : `Venda de "${attributedSale.clientName}" salva com sucesso!`,
        savedOffline ? "info" : "sale",
        {
          title: savedOffline ? "Venda Salva Offline" : exists ? "Venda Atualizada" : "Venda Salva",
          amountLabel: formattedSaleTotal,
        }
      );
    }
    return true;
  };

  // Budget management handlers (SuperDB-first persistence)
  const handleBudgetSaved = async (newBudget: Sale): Promise<boolean> => {
    if (!requireOpenCashRegister("qualquer orçamento")) {
      return false;
    }
    const operatorRole: "atendente" | "administrador" = 
      (currentUser?.role === "atendente" || currentUser?.role === "seller") ? "atendente" : "administrador";
    const operatorName = currentUser?.name || currentUser?.username || "Administrador";
    const operatorId = currentUser?.id || "admin";

    const budgetSegment: BusinessSegment = inferSaleSegment(newBudget);
    const attributedBudget: Sale = {
      ...newBudget,
      segmento: budgetSegment,
      segment: budgetSegment,
      sellerId: newBudget.sellerId || operatorId,
      sellerName: newBudget.sellerName || operatorName,
      sellerRole: newBudget.sellerRole || operatorRole,
    };

    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) {
      addToast("❌ Usuário não autenticado para registrar orçamento.", "error");
      return false;
    }

    // 1. Persist to SuperDB FIRST
    let budgetSavedOffline = false;
    if (currentUser && isSuperDbConfigured()) {
      if (!isBrowserOnline()) {
        enqueueOfflineSync({
          kind: "budget",
          recordId: attributedBudget.id,
          companyId: companyOwnerId,
          payload: attributedBudget,
        });
        budgetSavedOffline = true;
      } else {
        try {
          const ok = await dbSaveSale(companyOwnerId, attributedBudget);
          if (!ok) {
            if (!isBrowserOnline()) {
              enqueueOfflineSync({
                kind: "budget",
                recordId: attributedBudget.id,
                companyId: companyOwnerId,
                payload: attributedBudget,
              });
              budgetSavedOffline = true;
            } else {
              addToast("❌ Erro ao salvar orçamento no SuperDB. Tente novamente.", "error");
              return false;
            }
          }
        } catch (err) {
          if (isLikelyNetworkError(err)) {
            enqueueOfflineSync({
              kind: "budget",
              recordId: attributedBudget.id,
              companyId: companyOwnerId,
              payload: attributedBudget,
            });
            budgetSavedOffline = true;
          } else {
            console.error("Error syncing budget to SuperDB:", err);
            addToast("❌ Falha ao conectar ao banco de dados para salvar orçamento.", "error");
            return false;
          }
        }
      }
    }

    const stampedBudget = {
      ...attributedBudget,
      created_at: (attributedBudget as any).created_at || attributedBudget.date || new Date().toISOString()
    } as Sale;
    const exists = budgets.some((b) => b.id === stampedBudget.id);
    setBudgets((prev) => {
      const existsInPrev = prev.some((b) => b.id === stampedBudget.id);
      const next = existsInPrev
        ? prev.map((b) => (b.id === stampedBudget.id ? stampedBudget : b))
        : [stampedBudget, ...prev];
      return [...next].sort(
        (a: any, b: any) => (new Date(b?.created_at || b?.date || 0).getTime() || 0) - (new Date(a?.created_at || a?.date || 0).getTime() || 0)
      );
    });
    setActiveEditingSale(null);

    if (!budgetSavedOffline) {
      broadcastRealtime("sales_updated", { sale: attributedBudget }, companyOwnerId);
    }

    playAlertSound("success");
    addToast(
      budgetSavedOffline
        ? "Orçamento salvo offline — será sincronizado ao voltar a internet."
        : exists
        ? "Orçamento atualizado com sucesso! 📝"
        : "Novo orçamento registrado! 📋",
      budgetSavedOffline ? "info" : "success"
    );
    return true;
  };

  const handleDeleteBudget = (id: string) => {
    if (!cashRegister.currentSession) {
      addToast("⛔ Ação Bloqueada! Você precisa abrir o caixa antes de remover orçamentos.", "error");
      return;
    }
    const runDeleteBudget = async () => {
      const budgetToDelete = unifiedBudgets.find((b) => b.id === id);
      const ownerId = resolveCompanyId(currentUser);
      if (!ownerId) return;

      if (isSuperDbConfigured()) {
        try {
          await dbDeleteSaleDetailed(id, ownerId);
        } catch {}
        try {
          await dbDeleteOrcamento(id, currentUser);
        } catch {}
      }

      if (budgetToDelete) {
        const auditRecord: DeletionAuditRecord = {
          id: `del_bud_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          deletedAt: new Date().toISOString(),
          itemType: "orcamento",
          itemId: budgetToDelete.id,
          itemTitle: `Orçamento #${budgetToDelete.id.slice(0, 8).toUpperCase()} - ${budgetToDelete.clientName || "Cliente"}`,
          clientName: budgetToDelete.clientName || "Cliente",
          clientPhone: budgetToDelete.clientPhone || "",
          totalValue: Number(budgetToDelete.totalValue) || 0,
          paidValue: 0,
          paymentMethod: budgetToDelete.paymentMethod || "orçamento",
          productsSummary: (Array.isArray(budgetToDelete.items) ? budgetToDelete.items : []).map(i => `${i.quantity}x ${i.description}`).join(", ") || "Sem itens detalhados",
          details: `Orçamento lançado em ${getLocalDateFromISO(budgetToDelete.date) || budgetToDelete.date} excluído definitivamente`,
          deletedByUserId: currentUser?.id || "",
          deletedByName: currentUser?.name || "Administrador",
          deletedByUsername: currentUser?.username || "admin",
          deletedByRole: isAttendant ? "atendente" : "administrador"
        };
        if (isValidTenantToken(ownerId)) {
          saveLocalDeletionAuditRecord(auditRecord, ownerId);
          setDeletionAuditRecords(prev => [auditRecord, ...prev]);
        }
      }

      setBudgets((prev) => prev.filter((b) => b.id !== id));
      setDbSavedOrcamentos((prev) => prev.filter((o) => o.id !== id));
      playAlertSound("delete");
      addToast("Orçamento excluído definitivamente do SuperDB! 🗑️", "success");
      if (activeEditingSale?.id === id) {
        setActiveEditingSale(null);
      }
      broadcastRealtime("sales_updated", { deletedId: id }, ownerId);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("orcamentos_updated", { detail: { id } }));
      }
      void fetchSales(true);
    };
    if (!isAttendant || adminUnlocked || hasAttendantPermission("excluir_registros")) {
      void runDeleteBudget();
    } else {
      requestAdminUnlock(() => { void runDeleteBudget(); }, "Excluir um orçamento registrado exige autorização do Administrador.");
    }
  };

  const handleBudgetExecuted = (id: string) => {
    setBudgets((prev) => prev.filter((b) => b.id !== id));
    setDbSavedOrcamentos((prev) => prev.filter((o) => o.id !== id));
  };

  const handleExecuteBudget = (budget: Sale) => {
    const nowIso = new Date().toISOString();
    const chosenDateIso = budget.date || nowIso;
    const chosenOrderDate = getLocalDateFromISO(chosenDateIso) || getLocalDateFromISO(nowIso);
    const operatorRole: "atendente" | "administrador" =
      (currentUser?.role === "atendente" || currentUser?.role === "seller") ? "atendente" : "administrador";
    const operatorName = currentUser?.name || currentUser?.username || "Administrador";
    const officialSale: Sale = {
      ...budget,
      isBudget: false,
      date: chosenDateIso,
      orderDate: chosenOrderDate,
      ...(Array.isArray(budget.payments) && budget.payments.length > 0
        ? {
            payments: budget.payments.map((p) => ({
              ...p,
              date: p.date || chosenDateIso,
              recordedBy: p.recordedBy || operatorName,
              recordedRole: p.recordedRole || operatorRole,
            })),
          }
        : { payments: [] }),
    };
    void (async () => {
      const ok = await handleSaleSaved(officialSale, { suppressToast: true });
      if (!ok) return;
      if (dbSavedOrcamentos.some((o) => o.id === budget.id) && isSuperDbConfigured()) {
        await dbDeleteOrcamento(budget.id, currentUser).catch(() => {});
      }
      handleBudgetExecuted(budget.id);
      addToast("Orçamento faturado e executado com sucesso! 🚀", "success");
    })();
  };

  // Direct conversion of a saved budget into an approved sale (never redirects to Gráfica form)
  const handleAuthorizeBudgetFromModal = async (payload: BudgetAuthorizationPayload): Promise<boolean> => {
    const { entry, paymentMode, paidNow, balanceDue, paymentMethod } = payload;

    if (!isRegisterOpenForToday) {
      addToast("⛔ Caixa Fechado! É necessário abrir o caixa antes de autorizar e converter o orçamento em venda.", "error");
      setShowCashRegisterModal(true);
      return false;
    }

    const companyOwnerId = resolveCompanyId(currentUser);
    if (!companyOwnerId) {
      addToast("❌ Usuário não autenticado para converter orçamento.", "error");
      return false;
    }

    const nowIso = new Date().toISOString();
    const todayLocal = getLocalDateFromISO(nowIso) || nowIso.split("T")[0];
    const operatorRole: "atendente" | "administrador" =
      currentUser?.role === "atendente" || currentUser?.role === "seller"
        ? "atendente"
        : "administrador";
    const operatorName = currentUser?.name || currentUser?.username || "Administrador";
    const operatorId = currentUser?.id || "admin";

    const buildPaymentEntries = (amountPaid: number, method: BudgetAuthorizationPayload["paymentMethod"]) =>
      amountPaid > 0
        ? [
            {
              id: `pay-${Date.now()}`,
              amount: Number(amountPaid.toFixed(2)),
              date: nowIso,
              method,
              recordedBy: operatorName,
              recordedRole: operatorRole,
            },
          ]
        : [];

    let officialSale: Sale;

    if (entry.rawType === "orcamento" && entry.rawOrcamento) {
      const converted = convertSavedOrcamentoToSale(entry.rawOrcamento);
      const origSeg: BusinessSegment =
        normalizeBusinessSegment(
          (entry.rawOrcamento as any)?.segmento ??
            (entry.rawOrcamento as any)?.segment ??
            entry.rawOrcamento.origin
        ) || inferSaleSegment(converted);
      const totalVal = Number(converted.totalValue) || 0;
      const clampedPaid = Math.max(0, Math.min(totalVal, Number(paidNow) || 0));
      const computedBal = Math.max(0, Number((totalVal - clampedPaid).toFixed(2)));
      const finalBal = Number.isFinite(balanceDue) ? Math.max(0, Math.min(totalVal, Number(balanceDue.toFixed(2)))) : computedBal;
      const finalMethod = clampedPaid > 0 ? paymentMethod : (converted.paymentMethod || "pix");

      officialSale = {
        ...converted,
        segmento: origSeg,
        segment: origSeg,
        isBudget: false,
        date: nowIso,
        orderDate: todayLocal,
        downPayment: Number(clampedPaid.toFixed(2)),
        balanceDue: finalBal,
        paymentMethod: finalMethod,
        sellerId: operatorId,
        sellerName: operatorName,
        sellerRole: operatorRole,
        payments: buildPaymentEntries(clampedPaid, paymentMethod),
        auditLog: [
          {
            action: "autorizacao_orcamento",
            timestamp: nowIso,
            userId: operatorId,
            userName: operatorName,
            userRole: operatorRole,
            details: `Orçamento #${entry.id.slice(-6).toUpperCase()} (${entry.rawOrcamento.origin || origSeg}) autorizado (${paymentMode === "full" ? "Pago Total" : paymentMode === "partial" ? "Sinal" : "Pagar na Retirada"} — Pago agora: R$ ${clampedPaid.toFixed(2)} | Pendente: R$ ${finalBal.toFixed(2)})`,
          },
        ],
        created_at: nowIso,
      } as Sale;
    } else {
      const sourceSale = entry.rawSale;
      if (!sourceSale) return false;
      const origSeg: BusinessSegment = isCelularOsSale(sourceSale) ? "Celular" : inferSaleSegment(sourceSale);
      const totalVal = Number(sourceSale.totalValue) || 0;
      const clampedPaid = Math.max(0, Math.min(totalVal, Number(paidNow) || 0));
      const computedBal = Math.max(0, Number((totalVal - clampedPaid).toFixed(2)));
      const finalBal = Number.isFinite(balanceDue) ? Math.max(0, Math.min(totalVal, Number(balanceDue.toFixed(2)))) : computedBal;
      const finalMethod = clampedPaid > 0 ? paymentMethod : (sourceSale.paymentMethod || "pix");

      officialSale = {
        ...sourceSale,
        segmento: origSeg,
        segment: origSeg,
        isBudget: false,
        date: nowIso,
        orderDate: todayLocal,
        downPayment: Number(clampedPaid.toFixed(2)),
        balanceDue: finalBal,
        paymentMethod: finalMethod,
        payments: buildPaymentEntries(clampedPaid, paymentMethod),
        sellerId: sourceSale.sellerId || operatorId,
        sellerName: sourceSale.sellerName || operatorName,
        sellerRole: sourceSale.sellerRole || operatorRole,
        auditLog: [
          ...(Array.isArray(sourceSale.auditLog) ? sourceSale.auditLog : []),
          {
            action: "autorizacao_orcamento",
            timestamp: nowIso,
            userId: operatorId,
            userName: operatorName,
            userRole: operatorRole,
            details: `Orçamento (${origSeg}) autorizado (${paymentMode === "full" ? "Pago Total" : paymentMode === "partial" ? "Sinal" : "Pagar na Retirada"} — Pago agora: R$ ${clampedPaid.toFixed(2)} | Pendente: R$ ${finalBal.toFixed(2)})`,
          },
        ],
        created_at: nowIso,
      } as Sale;
    }

    const savedOk = await handleSaleSaved(officialSale, { suppressToast: true });
    if (!savedOk) {
      return false;
    }

    if (entry.rawType === "orcamento" && isSuperDbConfigured()) {
      await dbDeleteOrcamento(entry.id, currentUser).catch((err) => {
        console.warn("Aviso ao remover orçamento convertido da tabela orcamentos:", err);
      });
    }

    handleBudgetExecuted(entry.id);
    if (activeEditingSale?.id === entry.id) {
      setActiveEditingSale(null);
    }
    if (activeEditingCelularSale?.id === entry.id) {
      setActiveEditingCelularSale(null);
    }
    setShowSavedOrcamentosModal(false);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("orcamentos_updated", { detail: { id: entry.id } }));
    }

    playAlertSound("success");
    addToast("Orçamento autorizado e convertido em venda com sucesso!", "success");
    return true;
  };

  // Select client from table history to load into form edits
  const handleEditSale = (sale: Sale) => {
    requestAdminUnlock(() => {
      if (!isFullscreenModuleOpen) {
        fullscreenOriginRef.current = isStandbyActive ? "standby" : "main";
      }
      setIsStandbyActive(false);
      if (isCelularOsSale(sale) || inferSaleSegment(sale) === "Celular") {
        setActiveEditingCelularSale(sale);
        setActiveEditingSale(null);
        setActiveTab("celular");
        setIsFullscreenModuleOpen(true);
        return;
      }
      setActiveEditingCelularSale(null);
      setActiveEditingSale(sale);
      setActiveTab("sale");
      setIsFullscreenModuleOpen(true);
    }, "Editar uma venda registrada exige autorização do Administrador.");
  };

  // Pre-fill a client name and phone for a new sale
  const handleNewOrderWithClient = (clientName: string, clientPhone: string) => {
    clearNovaVendaDraftStorage();
    if (!isFullscreenModuleOpen) {
      fullscreenOriginRef.current = isStandbyActive ? "standby" : "main";
    }
    setActiveEditingSale(null);
    setPreselectedClient({ name: clientName, phone: clientPhone });
    setIsStandbyActive(false);
    setActiveTab("sale");
    setIsFullscreenModuleOpen(true);
  };

  // Delete sale record (deletes directly in SuperDB before updating local state and counters)
  const handleDeleteSale = async (id: string): Promise<boolean> => {
    if (!cashRegister.currentSession) {
      addToast("⛔ Ação Bloqueada! Você precisa abrir o caixa antes de remover vendas do histórico.", "error");
      return false;
    }

    const runDeleteSale = async (): Promise<boolean> => {
      const saleToDelete = sales.find((s) => s.id === id);
      const companyOwnerId = resolveCompanyId(currentUser);
      if (!companyOwnerId) return false;

      // 1. Real deletion in SuperDB FIRST so errors are clearly shown and nothing vanishes only locally
      if (isSuperDbConfigured()) {
        const delResult = await dbDeleteSaleDetailed(id, companyOwnerId);
        if (!delResult.success) {
          console.error("[handleDeleteSale] Falha ao excluir no SuperDB:", delResult.error);
          playAlertSound("error");
          addToast(
            `❌ Não foi possível excluir o pedido no SuperDB: ${delResult.error || "Erro desconhecido."}`,
            "error"
          );
          return false;
        }
      }

      // 2. Register deletion audit log after confirmed DB deletion
      if (saleToDelete) {
        const auditRecord: DeletionAuditRecord = {
          id: `del_sale_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          deletedAt: new Date().toISOString(),
          itemType: "venda",
          itemId: saleToDelete.id,
          itemTitle: `Venda #${saleToDelete.id.slice(0, 8).toUpperCase()} - ${saleToDelete.clientName || "Cliente Balcão"}`,
          clientName: saleToDelete.clientName || "Cliente Balcão",
          clientPhone: saleToDelete.clientPhone || "",
          totalValue: Number(saleToDelete.totalValue) || 0,
          paidValue: Number(saleToDelete.downPayment) || 0,
          paymentMethod: saleToDelete.paymentMethod || "não especificado",
          productsSummary: (Array.isArray(saleToDelete.items) ? saleToDelete.items : []).map(i => `${i.quantity}x ${i.description}`).join(", ") || "Sem itens detalhados",
          details: `Venda lançada em ${getLocalDateFromISO(saleToDelete.date) || saleToDelete.date} excluída do sistema`,
          deletedByUserId: currentUser?.id || "",
          deletedByName: currentUser?.name || "Administrador",
          deletedByUsername: currentUser?.username || "admin",
          deletedByRole: isAttendant ? "atendente" : "administrador"
        };
        if (isValidTenantToken(companyOwnerId)) {
          saveLocalDeletionAuditRecord(auditRecord, companyOwnerId);
          setDeletionAuditRecords(prev => [auditRecord, ...prev]);
        }
      }

      // 3. Remove any superseded pending WAL entry and update state (immediately refreshes Retiradas, Receitas Hoje & Lucro Hoje)
      const walEntry = writeToSalesWal("DELETE_SALE", id, companyOwnerId);
      updateSalesWalEntryStatus(walEntry.id, "synced");

      setSales((prev) => prev.filter((s) => s.id !== id));
      if (activeEditingSale?.id === id) {
        setActiveEditingSale(null);
      }

      playAlertSound("delete");
      addToast("Pedido excluído definitivamente do SuperDB! 🗑️", "success");

      // 4. Sync other connected devices & refresh global counters (Retiradas, Fila de Artes, Receitas Hoje, Lucro Hoje)
      broadcastRealtime("sales_updated", { deletedId: id }, companyOwnerId);
      void fetchSales(true);
      void refreshArtQueue();
      return true;
    };

    if (!isAttendant || adminUnlocked || hasAttendantPermission("excluir_registros")) {
      return await runDeleteSale();
    } else {
      requestAdminUnlock(() => { void runDeleteSale(); }, "Excluir uma venda registrada exige autorização do Administrador.");
      return false;
    }
  };

  // Restore database from imported backup JSON file (strips legacy tenant IDs and persists to SuperDB)
  const handleImportBackup = async (importedSales: Sale[]) => {
    const activeCompanyId = resolveCompanyId(currentUser);
    const activeUserId = currentUser?.owner_id || currentUser?.id || activeCompanyId;
    const sanitized = (Array.isArray(importedSales) ? importedSales : []).map((raw: any) => {
      const copy = { ...raw };
      delete copy.company_id;
      delete copy.companyId;
      delete copy.user_id;
      delete copy.userId;
      delete copy.owner_id;
      delete copy.ownerId;
      delete copy.tenant_id;
      delete copy.tenantId;
      return {
        ...copy,
        companyId: activeCompanyId,
        userId: activeUserId,
      } as Sale;
    });

    if (activeCompanyId) {
      localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", activeCompanyId);
    }
    setSales(sanitized);
    addToast(`Restaurando e gravando ${sanitized.length} pedidos no SuperDB... 🔄`, "info");

    if (currentUser && activeCompanyId && isSuperDbConfigured()) {
      let saved = 0;
      let failed = 0;
      for (const sale of sanitized) {
        const ok = await dbSaveSale(activeCompanyId, sale).catch(() => false);
        if (ok) saved++;
        else failed++;
      }
      if (failed > 0 && saved === 0) {
        playAlertSound("error");
        addToast(`❌ Falha ao gravar pedidos no SuperDB (${failed} erros).`, "error");
      } else {
        playAlertSound("success");
        addToast(
          `✅ ${saved} pedidos gravados definitivamente no SuperDB${failed > 0 ? ` (${failed} ignorados)` : ""}!`,
          "success"
        );
        void fetchSales(true);
      }
    }
  };

  const handleUpdateCurrentUser = (updatedUser: User) => {
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updatedUser));
    } catch {}
  };

  const prepareFreshNovaVenda = useCallback(() => {
    clearNovaVendaDraftStorage();
    setActiveEditingSale(null);
    setPreselectedClient(null);
    setSaleFormResetNonce((n) => n + 1);
  }, []);

  const openModuleInFullscreen = useCallback(
    (
      tab: typeof activeTab,
      originOverride?: "standby" | "main",
      options?: { preserveIncomingData?: boolean }
    ) => {
      if (
        tab === "sale" &&
        !options?.preserveIncomingData &&
        (!isFullscreenModuleOpen || activeTab !== "sale")
      ) {
        prepareFreshNovaVenda();
      }
      if (!isFullscreenModuleOpen) {
        fullscreenOriginRef.current =
          originOverride || (isStandbyActive ? "standby" : "main");
      }
      setIsStandbyActive(false);
      setActiveTab(tab);
      setIsFullscreenModuleOpen(true);
    },
    [isFullscreenModuleOpen, isStandbyActive, activeTab, prepareFreshNovaVenda]
  );

  const handleCloseFullscreen = useCallback(
    (options?: { toastMessage?: string }) => {
      clearNovaVendaDraftStorage();
      setIsFullscreenModuleOpen(false);
      setIsFullscreenCalcOpen(false);
      setActiveEditingSale(null);
      setPreselectedClient(null);
      setActiveEditingCelularSale(null);
      setPendingOrcamentoToEdit(null);
      if (fullscreenOriginRef.current === "standby") {
        setIsStandbyActive(true);
      } else {
        setIsStandbyActive(false);
      }
      if (options?.toastMessage) {
        addToast(options.toastMessage, "success");
      }
    },
    [addToast]
  );

  const handleSwitchTab = (
    tab: "sale" | "papelaria" | "celular" | "dashboard" | "company" | "gastos" | "usuarios" | "relatorios" | "produtos" | "gastosMeta" | "clientes" | "suporte" | "atendentes" | "adminMaster" | "orcamento",
    originOverride?: "standby" | "main",
    options?: { preserveIncomingData?: boolean }
  ) => {
    if (tab === "sale" && !isGraficaEnabled) {
      openModuleInFullscreen(defaultSaleTab, originOverride, options);
      return;
    }
    if (tab === "papelaria" && !isPapelariaEnabled) {
      openModuleInFullscreen(defaultSaleTab, originOverride, options);
      return;
    }
    if (tab === "celular" && !isCelularEnabled) {
      openModuleInFullscreen(defaultSaleTab, originOverride, options);
      return;
    }
    if (tab === "adminMaster") {
      if (!isMasterUser) {
        addToast("Acesso negado: área exclusiva do Administrador Master.", "error");
        return;
      }
      openModuleInFullscreen("adminMaster", originOverride, options);
      return;
    }
    if (!isRegisterOpenForToday && !isMasterUser) {
      setShowCashRegisterModal(true);
      return;
    }
    const tabPermissions: Record<string, string> = {
      clientes: "ver_clientes",
      produtos: "cadastrar_produtos",
      relatorios: "ver_relatorios",
    };
    const isRestrictedTab = ["dashboard", "company", "usuarios", "relatorios", "gastos", "gastosMeta", "suporte", "atendentes", "adminMaster"].includes(tab);
    const requiresUnlock =
      isAttendant &&
      !adminUnlocked &&
      (tabPermissions[tab] ? !hasAttendantPermission(tabPermissions[tab]) : isRestrictedTab);

    if (requiresUnlock) {
      const messages: Record<string, string> = {
        dashboard: "Acesso ao Painel Geral exige autorização do Administrador.",
        gastos: "Acesso à área de Despesas de Empresa exige autorização do Administrador.",
        relatorios: "Acesso aos Relatórios Financeiros exige autorização do Administrador.",
        company: "Acesso às Configurações da Empresa exige autorização do Administrador.",
        usuarios: "Acesso ao Cadastro de Equipe/Usuários exige autorização do Administrador.",
        gastosMeta: "Acesso ao Planejamento de Metas de Gastos exige autorização do Administrador.",
        suporte: "Acesso ao Suporte exige autorização do Administrador.",
        atendentes: "Acesso ao Painel de Atendentes exige autorização do Administrador.",
        clientes: "Acesso ao Painel de Clientes exige autorização do Administrador.",
        produtos: "Acesso ao Catálogo de Produtos exige autorização do Administrador."
      };
      requestAdminUnlock(() => {
        openModuleInFullscreen(tab, originOverride, options);
      }, messages[tab] || "Esta ação exige autorização do Administrador.");
    } else {
      openModuleInFullscreen(tab, originOverride, options);
    }
  };

  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (!currentUser) return;
      // Check for ALT combination and ignore if CTRL or META is also pressed
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const key = e.key.toLowerCase();
        if (key === "v") {
          e.preventDefault();
          handleSwitchTab("sale");
          addToast("Atalho Ativado: Tela de Vendas e Caixa 🛍️", "info");
        } else if (key === "g") {
          e.preventDefault();
          handleSwitchTab("gastos");
          addToast("Atalho Ativado: Tela de Despesas / Gastos 💸", "info");
        } else if (key === "r") {
          e.preventDefault();
          handleSwitchTab("relatorios");
          addToast("Atalho Ativado: Relatórios DRE Financeiros 📊", "info");
        }
      }
    };

    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => {
      window.removeEventListener("keydown", handleGlobalShortcuts);
    };
  }, [isAttendant, adminUnlocked, currentUser]);

  // Safe redirect out of /admin/mensalistas for non-admin users (never mutate history/state during render)
  const isAdminAccess = Boolean(
    currentUser && (
      currentUser.role === "admin" ||
      currentUser.role === "administrador" ||
      currentUser.is_admin === true ||
      !currentUser.owner_id ||
      currentUser.owner_id === currentUser.id ||
      currentUser.email === "vendas.impactodigital2@gmail.com" ||
      currentUser.email === "sistemavendaadm@gmail.com" ||
      currentUser.email === "sistemadevendaadm@gmail.com"
    )
  );

  useEffect(() => {
    if (!isInitialLoading && isAdminPath && currentUser?.id && !isMasterUser && !isAdminAccess) {
      window.history.replaceState({}, "", "/");
      addToast("Acesso restrito: área exclusiva para administradores. Redirecionando...", "error");
    }
  }, [isInitialLoading, isAdminPath, currentUser?.id, isMasterUser, isAdminAccess, addToast]);

  // Sessão de autenticação e caixa permanecem ativos ao atualizar (F5) ou minimizar o navegador;
  // o caixa só fecha quando o usuário clica explicitamente em "Fechar Caixa".

  if (!currentUser || !currentUser.id) {
    return (
      <AuthScreen
        companyLogo={null}
        companyName={""}
        onLoginSuccess={(user) => {
          if (user.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com") {
            user.role = "master";
            user.cargo = "master";
            user.is_admin = true;
            user.status = "ativo";
            user.status_sistema = "ativo";
            user.status_assinatura = "ativo";
          }
          const newCompanyId = resolveCompanyId(user);
          const newUserId = String(user.id || "").trim();
          const prevCompanyId = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
          const prevUserId = localStorage.getItem("NUCLEO_ACTIVE_USER_ID");
          if (prevCompanyId !== newCompanyId || prevUserId !== newUserId) {
            clearAllTenantBrowserCache({ keepAuthSession: true });
            setSales([]);
            setBudgets([]);
            setExpenses([]);
            setCatalogProducts([]);
            setBills([]);
            setCompany({ ...cleanDefaultCompanyProfile });
            setCashRegister({ currentSession: null, history: [] });
            setIsGlobalRegisterOpen(false);
            setGoalValue(0);
            setTempGoalValue("");
            setDbSavedOrcamentos([]);
            setArtQueueItems([]);
            setActiveArtAlarmItem(null);
            setCheckedLogisticsItems({});
            setDeletionAuditRecords([]);
            salesRef.current = [];
            budgetsRef.current = [];
            cashRegisterRef.current = { currentSession: null, history: [] };
            companyLoadedForUserId.current = null;
            initialSyncDoneForUserRef.current = null;
          }
          if (newCompanyId) {
            localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", newCompanyId);
            realtimeManager.setCompanyId(newCompanyId);
          }
          if (newUserId) {
            localStorage.setItem("NUCLEO_ACTIVE_USER_ID", newUserId);
          }
          markFreshLoginStarted(newUserId);
          void upsertCurrentSessionHeartbeat(user, { isFreshLogin: true });
          if (isSuperDbConfigured()) {
            setIsCheckingCashStatus(true);
          }
          setIsFullscreenModuleOpen(false);
          setIsStandbyActive(false);
          setCurrentUser(user);
          localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(user));
          setFilterPeriod("today");
          setSalesDateFilter("today");
          // Emit login announcement beep!
          playLoginBeep();
          addToast(`Bem-vindo, ${user.name}! Sessão iniciada. 🚪🔥`, "success");
        }}
      />
    );
  }

  const handleLogout = () => {
    setExitCashCheckMode(false);
    setShowExitBackupModal(true);
  };

  const executeActualLogout = async (options?: { remoteForceLogout?: boolean }) => {
    setExitCashCheckMode(false);
    setIsFullscreenModuleOpen(false);
    setIsFullscreenCalcOpen(false);
    const logoutUserId = currentUser?.id;
    const isRemoteForceLogout = Boolean(options?.remoteForceLogout);
    // Mark current device session inactive strictly under this user_id before clearing auth
    if (logoutUserId && !isRemoteForceLogout) {
      await Promise.race([
        markCurrentSessionLoggedOut(logoutUserId),
        new Promise((resolve) => setTimeout(resolve, 400)),
      ]);
    }
    // 1. Purge ALL tenant data from localStorage, sessionStorage, realtime scope, and IndexedDB on logout
    realtimeManager.resetCompanyId();
    clearAllTenantBrowserCache({ keepAuthSession: false });

    if (isRemoteForceLogout) {
      try {
        window.sessionStorage.setItem("FORCE_LOGOUT_NOTICE", REMOTE_LOGOUT_NOTICE);
      } catch {}
    }

    // 2. Reset all in-memory React states
    setSales([]);
    setBudgets([]);
    setExpenses([]);
    setCatalogProducts([]);
    setBills([]);
    setCompany({ ...cleanDefaultCompanyProfile });
    setCashRegister({ currentSession: null, history: [] });
    setIsGlobalRegisterOpen(false);
    setGoalValue(0);
    setTempGoalValue("");
    setDbSavedOrcamentos([]);
    setCheckedLogisticsItems({});
    setDeletionAuditRecords([]);
    setArtQueueItems([]);
    setActiveArtAlarmItem(null);
    lastRungArtAlarmKeyRef.current = null;
    salesRef.current = [];
    budgetsRef.current = [];
    fullSalesHistoryLoadedRef.current = false;
    cashRegisterRef.current = { currentSession: null, history: [] };
    companyLoadedForUserId.current = null;
    initialSyncDoneForUserRef.current = null;
    setCurrentUser(null);

    // 3. Ensure IndexedDB tenant data and SuperDB auth session are cleared cleanly before reload
    await Promise.race([
      Promise.allSettled([
        isSuperDbConfigured() ? dbSignOut() : Promise.resolve(),
        clearTenantIndexedDbCache(),
      ]),
      new Promise((resolve) => setTimeout(resolve, 700)),
    ]);

    // 4. Force complete reload to clear browser RAM state and redirect cleanly to login
    window.location.replace(isRemoteForceLogout ? "/?session_ended=remote" : "/");
  };

  const proceedAfterExitBackup = () => {
    setShowExitBackupModal(false);

    const isMasterLogoutBypass =
      currentUser?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" ||
      isMasterUser;
    const hasOpenRegister =
      isRegisterOpenForToday || cashRegister?.currentSession?.status === "aberto";

    if (!hasOpenRegister || isMasterLogoutBypass) {
      executeActualLogout();
      return;
    }

    // Etapa 2: Caixa ABERTO -> bloqueia logout, toca aviso sonoro curto e abre Modal de Fechamento
    playExitCashAlertSound();
    setExitCashCheckMode(true);
    setShowCashRegisterModal(true);
  };

  const handleBackupAndLogout = async () => {
    setExportingOnExit(true);
    try {
      const ownerId = currentUser ? resolveCompanyId(currentUser) : null;
      if (!ownerId) throw new Error("ID da empresa não identificado para backup.");
      await downloadSystemBackupFile(ownerId, company?.tradingName || "empresa");
      addToast("Backup completo gerado com sucesso! Incluindo dados da empresa e logotipo.", "success");
    } catch (err) {
      console.error("Backup on exit error:", err);
    } finally {
      setExportingOnExit(false);
      proceedAfterExitBackup();
    }
  };

  // EXPLICIT FRONTEND SUBSCRIPTION WALL / SUSPENSION / EXPIRATION:
  const directStatusStr = (currentUser?.status_assinatura || (currentUser as any)?.status || "").toString().trim().toLowerCase();
  const directSysStatusStr = ((currentUser as any)?.status_sistema || "").toString().trim().toLowerCase();
  const directUserStatusStr = (currentUser?.status || "").toString().trim().toLowerCase();

  const userPlan = ((currentUser as any)?.plano || (currentUser as any)?.plan || "").toString().trim().toLowerCase();
  const companySubStatusRaw = String(
    company?.subscriptionStatus ?? company?.subscription_status ?? ""
  )
    .trim()
    .toLowerCase();
  const isLifetimePlan =
    userPlan === "lifetime" ||
    Boolean((currentUser as any)?.is_lifetime) ||
    Boolean((currentUser as any)?.isLifetime) ||
    Boolean(company?.isLifetime) ||
    Boolean(company?.is_lifetime) ||
    companySubStatusRaw === "lifetime" ||
    companySubStatusRaw === "vitalicio";

  let isDirectTrialExpired = false;
  const directTrialEnd = (currentUser as any)?.trial_end || (currentUser as any)?.data_expiracao;
  if (directTrialEnd && !isLifetimePlan && companySubStatusRaw !== "active" && companySubStatusRaw !== "ativo") {
    try {
      const dEnd = new Date(directTrialEnd);
      if (!isNaN(dEnd.getTime()) && dEnd.getTime() < Date.now()) {
        isDirectTrialExpired = true;
      }
    } catch (e) {}
  }

  // Regra principal conectada às colunas subscription_status, trial_ends_at, paid_until e last_payment_id de company_profile
  const companySubscriptionAccess = evaluateCompanySubscriptionAccess(company, {
    isMasterUser,
  });

  const handleSubscriptionVerified = (snapshot: CompanySubscriptionSnapshot) => {
    const normalizedStatus = (snapshot.subscriptionStatus || "").toLowerCase().trim();
    const isNowActive = normalizedStatus === "active" || normalizedStatus === "ativo";
    const resolvedPaidUntil =
      snapshot.paidUntil ||
      (isNowActive
        ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        : company.paidUntil);

    setCompany((prev) => {
      const nextCompany: CompanyProfile = {
        ...prev,
        subscriptionStatus: isNowActive ? "active" : snapshot.subscriptionStatus,
        trialEndsAt: snapshot.trialEndsAt ?? prev.trialEndsAt,
        paidUntil: resolvedPaidUntil,
        lastPaymentId: snapshot.lastPaymentId ?? prev.lastPaymentId,
        ...(typeof snapshot.autoRenew === "boolean"
          ? { autoRenew: snapshot.autoRenew, auto_renew: snapshot.autoRenew }
          : {}),
        ...(snapshot.mpPreapprovalId
          ? { mpPreapprovalId: snapshot.mpPreapprovalId, mp_preapproval_id: snapshot.mpPreapprovalId }
          : {}),
      };
      try {
        localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(nextCompany));
      } catch {}
      return nextCompany;
    });

    setShowSubscriptionModal(false);

    if (currentUser && isNowActive) {
      const updatedUser: User = {
        ...currentUser,
        status: "ativo",
        status_assinatura: "ativo",
        ...(resolvedPaidUntil ? { data_expiracao: resolvedPaidUntil } : {}),
        ...(typeof snapshot.autoRenew === "boolean" ? { auto_renew: snapshot.autoRenew } : {}),
        ...(snapshot.mpPreapprovalId ? { mp_preapproval_id: snapshot.mpPreapprovalId } : {}),
      };
      (updatedUser as any).status_sistema = "ativo";
      if (resolvedPaidUntil) {
        (updatedUser as any).trial_end = resolvedPaidUntil;
      }
      setCurrentUser(updatedUser);
      try {
        localStorage.setItem("NUCLEO_CURRENT_USER", JSON.stringify(updatedUser));
      } catch {}
      addToast("Assinatura ativa confirmada! Acesso 100% liberado.", "sale", {
        title: "Assinatura Liberada",
      });
    } else {
      addToast("Status de acesso atualizado com sucesso!", "status");
    }
  };

  // Se is_lifetime === true ou assinatura/trial comprovadamente dentro da validade, libera acesso;
  // caso contrário (bloqueado ou expirado), trava estritamente o sistema.
  const hasExplicitCompanyUnlock =
    isLifetimePlan ||
    companySubscriptionAccess.state === "active" ||
    companySubscriptionAccess.state === "trial";

  const isLegacyBlocked =
    !isLifetimePlan &&
    (directStatusStr === "bloqueado" ||
      directStatusStr === "blocked" ||
      directSysStatusStr === "bloqueado" ||
      directSysStatusStr === "blocked" ||
      directUserStatusStr === "bloqueado" ||
      directUserStatusStr === "blocked" ||
      companySubStatusRaw === "bloqueado" ||
      companySubStatusRaw === "blocked");

  const isLegacyExpired =
    !hasExplicitCompanyUnlock &&
    (directStatusStr === "vencido" ||
      directStatusStr === "expired" ||
      (!isLifetimePlan && isDirectTrialExpired) ||
      isSubscriptionLocked);

  const isLocked =
    !isMasterUser &&
    !isInitialLoading &&
    !isSavingCompanyProfile &&
    !isLifetimePlan &&
    (isLegacyBlocked || companySubscriptionAccess.isLocked || (!hasExplicitCompanyUnlock && isLegacyExpired));

  if (isLocked) {
    return (
      <SubscriptionScreen
        mode="lock"
        currentUser={currentUser}
        company={company}
        accessInfo={
          companySubscriptionAccess.isLocked
            ? companySubscriptionAccess
            : {
                ...companySubscriptionAccess,
                state: isLegacyBlocked ? "blocked" : "trial_expired",
                isAllowed: false,
                isLocked: true,
                expiredReason: isLegacyBlocked ? "blocked" : "trial",
              }
        }
        onSubscriptionVerified={handleSubscriptionVerified}
        onClose={() => setShowSubscriptionModal(false)}
        onLogout={executeActualLogout}
      />
    );
  }

  const handleSaveGoalPrompt = () => {
    const val = parseBrazilianValue(tempGoalValue);
    if (val <= 0) {
      addToast("Por favor, digite um valor numérico válido para a meta. ⚠️", "warning");
      return;
    }
    setGoalValue(val);
    setGoalType(tempGoalType);
    setShowDailyGoalPrompt(false);
    
    // Play the grand achievement/success tone
    playGoalBeep();
    addToast(`Meta de lucro ${tempGoalType === "daily" ? "diário" : "total"} configurada em R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}! Boas Vendas! 🏆🎯`, "success");
  };

  const isAdmin = currentUser && (
    currentUser.role === "admin" ||
    currentUser.role === "administrador" ||
    currentUser.is_admin === true ||
    !currentUser.owner_id ||
    currentUser.owner_id === currentUser.id ||
    currentUser.email === "vendas.impactodigital2@gmail.com" ||
    currentUser.email === "sistemavendaadm@gmail.com" ||
    currentUser.email === "sistemadevendaadm@gmail.com"
  );

  if (isInitialLoading) {
    return (
      <div className="min-h-[100dvh] md:min-h-screen max-w-[100vw] overflow-x-hidden bg-[#090d16] flex flex-col items-center justify-center p-4 md:p-6 select-none font-sans">
        {/* Ambient background glows */}
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-rose-600/10 rounded-full blur-[120px] pointer-events-none animate-pulse duration-[6000ms]" />
        <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-[120px] pointer-events-none animate-pulse duration-[8000ms]" />

        <div className="relative flex flex-col items-center max-w-sm w-full text-center space-y-6 animate-fade-in">
          {/* Spinning Brand Ring */}
          <div className="relative flex items-center justify-center">
            <div className="w-16 h-16 rounded-full border-4 border-slate-800/80" />
            <div className="absolute w-16 h-16 rounded-full border-4 border-t-rose-500 border-r-purple-500 border-b-transparent border-l-transparent animate-spin" />
            <div className="absolute text-rose-500 text-xs font-black tracking-widest uppercase animate-pulse">
              NÚCLEO
            </div>
          </div>

          {/* Loading text messages with a sub-label */}
          <div className="space-y-2">
            <h3 className="text-lg font-black text-white uppercase tracking-widest font-mono">
              Sincronizando Sistema
            </h3>
            <p className="text-xs text-slate-400">
              Aguarde enquanto carregamos seus dados, caixa e produtos em tempo real do banco de dados seguro...
            </p>
          </div>

          {/* Skeleton mockup container mimicking our sleek UI */}
          <div className="w-full bg-slate-900/60 border border-slate-800/60 rounded-2xl p-4 space-y-3 backdrop-blur-sm shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="h-2 w-24 bg-slate-800 rounded animate-pulse" />
              <div className="h-2 w-12 bg-slate-800 rounded animate-pulse" />
            </div>
            <div className="h-8 w-full bg-slate-800/50 rounded-xl animate-pulse" />
            <div className="h-16 w-full bg-slate-800/50 rounded-xl animate-pulse" />
            <div className="grid grid-cols-2 gap-2">
              <div className="h-10 bg-slate-800/40 rounded-lg animate-pulse" />
              <div className="h-10 bg-slate-800/40 rounded-lg animate-pulse" />
            </div>
          </div>

          {/* Tiny latency and protocol status line */}
          <div className="flex items-center justify-center gap-2 text-[10px] text-slate-500 uppercase tracking-widest font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            <span>Sincronização SuperDB Realtime Ativa</span>
          </div>
        </div>
      </div>
    );
  }

  if (isAdminPath) {
    if (isMasterUser) {
      return (
        <main className="min-h-[100dvh] md:min-h-screen max-w-[100vw] overflow-x-hidden bg-slate-950 text-slate-100 p-2.5 md:p-6">
          <AdminPanel
            isMasterUser={isMasterUser}
            currentUserEmail={currentUser?.email || ""}
            initialTab={masterAdminInitialTab}
            onPendingSupportChange={setPendingSupportCount}
          />
        </main>
      );
    } else if (!isAdmin) {
      // Redirect handled cleanly inside useEffect above to avoid updating state during render
    } else {
      return (
        <AdminMensalistas 
          currentUser={currentUser}
          onBack={() => {
            window.history.pushState({}, "", "/");
            setActiveTab("sale");
          }}
          addToast={addToast}
        />
      );
    }
  }

  const renderExitBackupModal = () => {
    if (!showExitBackupModal) return null;
    const willCheckOpenCashAfterBackup =
      (isRegisterOpenForToday || cashRegister?.currentSession?.status === "aberto") &&
      !isMasterUser &&
      currentUser?.email?.toLowerCase().trim() !== "vendas.impactodigital2@gmail.com";

    return (
      <div className="fixed inset-0 z-[100000] flex items-center justify-center p-3 md:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in font-sans">
        <motion.div
          initial={{ scale: 0.9, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          className="bg-slate-900 border border-slate-800 rounded-2xl md:rounded-3xl p-4 md:p-8 max-w-md w-full max-h-[90dvh] overflow-y-auto shadow-2xl space-y-4 md:space-y-6 text-center"
        >
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-cyan-500/20 to-brand-magenta/20 border border-cyan-500/40 flex items-center justify-center text-brand-cyan shadow-lg shadow-cyan-950/40">
            <Database className="h-8 w-8 text-cyan-400" />
          </div>
          
          <div className="space-y-2">
            <h3 className="text-lg font-black text-white leading-tight">
              Deseja realizar o backup completo do sistema antes de fechar?
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Ao confirmar, o sistema baixará automaticamente o arquivo único consolidado <strong className="text-white font-mono">.json</strong> com todos os clientes, produtos, vendas, despesas, caixa e logotipo antes de continuar.
            </p>
          </div>

          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={handleBackupAndLogout}
              disabled={exportingOnExit}
              className="w-full py-4 px-5 rounded-2xl font-black text-xs uppercase tracking-wider text-slate-950 bg-gradient-to-r from-cyan-400 via-teal-400 to-brand-cyan hover:brightness-110 shadow-xl shadow-cyan-500/25 cursor-pointer transition-all flex items-center justify-center gap-2.5 active:scale-95 disabled:opacity-50"
            >
              {exportingOnExit ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 stroke-[2.5]" />}
              <span>
                {willCheckOpenCashAfterBackup
                  ? "Fazer Backup e Continuar"
                  : "Sim, Baixar Backup Único e Sair"}
              </span>
            </button>

            <button
              type="button"
              onClick={proceedAfterExitBackup}
              disabled={exportingOnExit}
              className="w-full py-3 px-4 rounded-xl font-bold text-xs uppercase tracking-wider text-slate-300 bg-slate-800 hover:bg-slate-750 border border-slate-700 cursor-pointer transition-all active:scale-95"
            >
              {willCheckOpenCashAfterBackup
                ? "Continuar sem Backup"
                : "Sair Sem Fazer Backup"}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowExitBackupModal(false);
                setExitCashCheckMode(false);
              }}
              disabled={exportingOnExit}
              className="w-full py-2.5 px-4 rounded-xl font-semibold text-xs text-slate-500 hover:text-slate-300 cursor-pointer transition-all"
            >
              Cancelar (Continuar no Sistema)
            </button>
          </div>
        </motion.div>
      </div>
    );
  };

  const fullscreenMeta = (() => {
    switch (activeTab) {
      case "sale":
        return {
          title: activeEditingSale ? "Editar Venda" : "Nova Venda • Gráfica",
          subtitle: "Lançamento completo, produção, entrega e recibos",
          icon: <Printer className="h-5 w-5" />,
          accent: "from-emerald-500/20 to-cyan-500/20 border-emerald-400/45 text-emerald-300",
        };
      case "papelaria":
        return {
          title: "Nova Venda • Papelaria",
          subtitle: "PDV rápido de balcão e cupom térmico",
          icon: <Pencil className="h-5 w-5" />,
          accent: "from-cyan-500/20 to-indigo-500/20 border-cyan-400/45 text-cyan-300",
        };
      case "celular":
        return {
          title: "Nova Venda • Assistência & Celular",
          subtitle: "Ordem de serviço, peças e garantia",
          icon: <Smartphone className="h-5 w-5" />,
          accent: "from-violet-500/20 to-fuchsia-500/20 border-violet-400/45 text-violet-300",
        };
      case "dashboard":
        return {
          title: "Painel Geral & Indicadores",
          subtitle: "Visão consolidada de faturamento, metas e histórico",
          icon: <LayoutDashboard className="h-5 w-5" />,
          accent: "from-cyan-500/20 to-blue-500/20 border-cyan-400/45 text-cyan-300",
        };
      case "gastos":
        return {
          title: "Despesas da Empresa",
          subtitle: "Lançamento de saídas, compras e custos operacionais",
          icon: <TrendingDown className="h-5 w-5" />,
          accent: "from-rose-500/20 to-amber-500/20 border-rose-400/45 text-rose-300",
        };
      case "gastosMeta":
        return {
          title: "Gastos Fixos & Meta Diária",
          subtitle: "Planejamento mensal de contas e alvo de lucro",
          icon: <Trophy className="h-5 w-5" />,
          accent: "from-amber-500/20 to-fuchsia-500/20 border-amber-400/45 text-amber-300",
        };
      case "produtos":
        return {
          title: "Catálogo de Produtos",
          subtitle: "Cadastro, preços, custos e segmentos",
          icon: <Boxes className="h-5 w-5" />,
          accent: "from-cyan-500/20 to-violet-500/20 border-cyan-400/45 text-cyan-300",
        };
      case "clientes":
        return {
          title: "Clientes & CRM",
          subtitle: "Histórico completo de pedidos e saldo pendente",
          icon: <Users className="h-5 w-5" />,
          accent: "from-emerald-500/20 to-teal-500/20 border-emerald-400/45 text-emerald-300",
        };
      case "relatorios":
        return {
          title: "Relatórios Financeiros (DRE)",
          subtitle: "Demonstrativo detalhado e exportação em PDF",
          icon: <BarChart3 className="h-5 w-5" />,
          accent: "from-fuchsia-500/20 to-cyan-500/20 border-fuchsia-400/45 text-fuchsia-300",
        };
      case "company":
        return {
          title: "Dados da Empresa",
          subtitle: "Perfil comercial, logotipo, horários e configurações",
          icon: <Building2 className="h-5 w-5" />,
          accent: "from-pink-500/20 to-purple-500/20 border-pink-400/45 text-pink-300",
        };
      case "atendentes":
        return {
          title: "Atendentes & Auditoria",
          subtitle: "Desempenho por operador e registro de exclusões",
          icon: <UserCheck className="h-5 w-5" />,
          accent: "from-cyan-500/20 to-sky-500/20 border-cyan-400/45 text-cyan-300",
        };
      case "usuarios":
        return {
          title: "Usuários & Permissões",
          subtitle: "Gestão de contas e níveis de acesso",
          icon: <Fingerprint className="h-5 w-5" />,
          accent: "from-indigo-500/20 to-cyan-500/20 border-indigo-400/45 text-indigo-300",
        };
      case "suporte":
        return {
          title: "Suporte & Pagamento",
          subtitle: "Atendimento, assinatura e status da conta",
          icon: <Headphones className="h-5 w-5" />,
          accent: "from-amber-500/20 to-cyan-500/20 border-amber-400/45 text-amber-300",
        };
      case "adminMaster":
        return {
          title: "Painel Master Admin",
          subtitle: "Gestão central de assinaturas, usuários e suporte",
          icon: <ShieldCheck className="h-5 w-5" />,
          accent: "from-amber-500/25 to-orange-500/20 border-amber-400/50 text-amber-300",
        };
      default:
        return {
          title: "Orçamentos",
          subtitle: "Cálculo rápido e geração de propostas",
          icon: <ClipboardList className="h-5 w-5" />,
          accent: "from-amber-500/20 to-cyan-500/20 border-amber-400/45 text-amber-300",
        };
    }
  })();

  const hasFullscreenBlockingModalOpen = Boolean(
    showCashRegisterModal ||
      showPendingModal ||
      showClientSearchModal ||
      showArtQueueModal ||
      showSavedOrcamentosModal ||
      showLogisticsAiModal ||
      reschedulingSale ||
      adminUnlockOpen ||
      showWeeklyGoalModal ||
      showDailyGoalPrompt ||
      showExitBackupModal ||
      showSubscriptionModal ||
      isQuickAreaCalcOpen ||
      isFullscreenCalcOpen ||
      ringingReminders.length > 0 ||
      showAutoClosePrompt ||
      showDailyBackupPrompt ||
      showCongratsOverlay
  );

  const renderFullscreenHeaderExtra = () => {
    if (activeTab === "sale" || activeTab === "papelaria" || activeTab === "celular") {
      return (
        <>
          {activeModulesCount >= 2 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {isGraficaEnabled && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab("sale")}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all cursor-pointer active:scale-95 shrink-0 ${
                    activeTab === "sale"
                      ? "bg-gradient-to-r from-emerald-500 via-teal-500 to-green-600 text-white border-emerald-200/80"
                      : "bg-slate-950/80 hover:bg-slate-900 border-emerald-500/40 text-emerald-200 hover:text-white"
                  }`}
                >
                  <Printer className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-[11px] font-black whitespace-nowrap">
                    {activeEditingSale ? "Editar Venda" : "Gráfica"}
                  </span>
                </button>
              )}
              {isPapelariaEnabled && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab("papelaria")}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all cursor-pointer active:scale-95 shrink-0 ${
                    activeTab === "papelaria"
                      ? "bg-gradient-to-r from-cyan-500 via-sky-500 to-indigo-600 text-white border-cyan-200/80"
                      : "bg-slate-950/80 hover:bg-slate-900 border-cyan-500/40 text-cyan-200 hover:text-white"
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-[11px] font-black whitespace-nowrap">Papelaria</span>
                </button>
              )}
              {isCelularEnabled && (
                <button
                  type="button"
                  onClick={() => handleSwitchTab("celular")}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border transition-all cursor-pointer active:scale-95 shrink-0 ${
                    activeTab === "celular"
                      ? "bg-gradient-to-r from-violet-500 via-purple-600 to-fuchsia-600 text-white border-violet-200/80"
                      : "bg-slate-950/80 hover:bg-slate-900 border-violet-500/40 text-violet-200 hover:text-white"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5 shrink-0" />
                  <span className="text-[11px] font-black whitespace-nowrap">Celular</span>
                </button>
              )}
            </div>
          )}

          {activeTab === "sale" && activeEditingSale && (
            <button
              type="button"
              onClick={() => prepareFreshNovaVenda()}
              className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-300 bg-red-950/30 hover:bg-red-950/50 transition-all cursor-pointer text-[11px] font-bold whitespace-nowrap"
            >
              Cancelar Edição ({activeEditingSale.clientName.split(" ")[0]})
            </button>
          )}
        </>
      );
    }

    if (dbSyncing) {
      return (
        <div className="px-2.5 py-1 bg-slate-950 text-emerald-400 rounded-lg border border-emerald-950 flex items-center gap-1 text-[11px] font-bold">
          <RefreshCw className="h-3 w-3 animate-spin" />
          <span className="hidden sm:inline">Sincronizando</span>
        </div>
      );
    }

    return null;
  };

  const renderPeriodToolbar = () => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-2.5 md:p-3 bg-[#0c0d18] rounded-xl border border-slate-800 shadow-md">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase font-black text-slate-400 tracking-wider font-mono">
          Filtro de Período:
        </span>
        <div className="flex flex-wrap gap-1 bg-slate-950 p-[3px] rounded-lg border border-slate-850 max-w-full">
          {(["all", "today", "yesterday", "week", "custom"] as const).map((period) => (
            <button
              key={period}
              type="button"
              onClick={() => applyGlobalPeriod(period)}
              className={`px-2.5 py-1 text-[11px] font-extrabold rounded-md transition-all cursor-pointer whitespace-nowrap ${
                filterPeriod === period
                  ? "bg-brand-cyan/20 text-brand-cyan font-black"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {period === "all"
                ? "Tudo"
                : period === "today"
                  ? "Hoje"
                  : period === "yesterday"
                    ? "Ontem"
                    : period === "week"
                      ? "7 dias"
                      : "Por Data"}
            </button>
          ))}
        </div>
      </div>

      {filterPeriod === "custom" && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-slate-400 w-full sm:w-auto min-w-0">
          <input
            type="date"
            value={customStartDate}
            onChange={(e) => handleGlobalDateRangeChange(e.target.value, customEndDate)}
            className="bg-slate-950 border border-slate-850 rounded-lg px-2 py-1 text-xs text-brand-cyan font-mono font-bold focus:outline-none focus:border-brand-cyan transition-all flex-1 sm:flex-initial min-w-[125px] max-w-full"
          />
          <span className="text-slate-500 text-[10px]">Até</span>
          <input
            type="date"
            value={customEndDate}
            onChange={(e) => handleGlobalDateRangeChange(customStartDate, e.target.value)}
            className="bg-slate-950 border border-slate-850 rounded-lg px-2 py-1 text-xs text-brand-cyan font-mono font-bold focus:outline-none focus:border-brand-cyan transition-all flex-1 sm:flex-initial min-w-[125px] max-w-full"
          />
        </div>
      )}
    </div>
  );

  const renderActiveModuleContent = () => {
    if (activeTab === "adminMaster" && isMasterUser) {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <AdminPanel
            isMasterUser={isMasterUser}
            currentUserEmail={currentUser?.email || ""}
            initialTab={masterAdminInitialTab}
            onPendingSupportChange={setPendingSupportCount}
          />
        </React.Suspense>
      );
    }

    if (!isRegisterOpenForToday && !isMasterUser) {
      return (
        <ClosedRegisterGate
          onOpenRegisterClick={() => setShowCashRegisterModal(true)}
          operatorName={currentUser?.name || currentUser?.username}
        />
      );
    }

    if (activeTab === "company") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <CompanySettings
            company={company}
            onSaveCompany={async (updatedCompany, skipRemoteSave = false) => {
              setIsSavingCompanyProfile(true);
              try {
                if (!skipRemoteSave && currentUser) {
                  const targetCompanyId = resolveCompanyId(currentUser);
                  companyLoadedForUserId.current = targetCompanyId;
                  const success = await dbSaveCompanyProfile(targetCompanyId, {
                    ...company,
                    ...updatedCompany,
                    subscriptionStatus:
                      updatedCompany.subscriptionStatus ?? company.subscriptionStatus,
                    trialEndsAt:
                      updatedCompany.trialEndsAt ?? company.trialEndsAt,
                    paidUntil:
                      updatedCompany.paidUntil ?? company.paidUntil,
                    lastPaymentId:
                      updatedCompany.lastPaymentId ?? company.lastPaymentId,
                    isLifetime:
                      updatedCompany.isLifetime ?? updatedCompany.is_lifetime ?? company.isLifetime,
                    is_lifetime:
                      updatedCompany.is_lifetime ?? updatedCompany.isLifetime ?? company.is_lifetime,
                  });
                  if (!success) {
                    addToast("❌ Erro ao salvar dados da empresa no SuperDB.", "error");
                    return false;
                  }
                }

                setCompany((prev) => {
                  const merged: CompanyProfile = {
                    ...prev,
                    ...updatedCompany,
                    subscriptionStatus:
                      updatedCompany.subscriptionStatus ?? prev.subscriptionStatus,
                    trialEndsAt:
                      updatedCompany.trialEndsAt ?? prev.trialEndsAt,
                    paidUntil:
                      updatedCompany.paidUntil ?? prev.paidUntil,
                    lastPaymentId:
                      updatedCompany.lastPaymentId ?? prev.lastPaymentId,
                    isLifetime:
                      updatedCompany.isLifetime ?? updatedCompany.is_lifetime ?? prev.isLifetime,
                    is_lifetime:
                      updatedCompany.is_lifetime ?? updatedCompany.isLifetime ?? prev.is_lifetime,
                  };
                  try {
                    localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(merged));
                    if (merged.tradingName) {
                      localStorage.setItem("NUCLEO_COMPANY_TRADING_NAME", merged.tradingName);
                    }
                    window.dispatchEvent(new CustomEvent("company_remote_sync", { detail: merged }));
                  } catch (e) {}
                  return merged;
                });

                if (!skipRemoteSave) {
                  addToast("Informações da empresa salvas com sucesso! 🏢", "success");
                }
                return true;
              } finally {
                setIsSavingCompanyProfile(false);
              }
            }}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            currentUser={currentUser}
            onRefreshData={triggerRemoteSync}
            onGoToStandby={() => {
              setIsFullscreenModuleOpen(false);
              setIsStandbyActive(true);
            }}
            cashRegister={cashRegister}
            onOpenRegister={handleOpenRegister}
            onCloseRegister={handleCloseRegister}
            onNavigateToAtendentes={() => handleSwitchTab("atendentes")}
            addToast={addToast}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "sale") {
      return (
        <div className="space-y-6">
          <SaleForm
            onSaleSaved={handleSaleSaved}
            onBudgetSaved={handleBudgetSaved}
            onOrcamentoCreated={() => {
              setShowSavedOrcamentosModal(true);
            }}
            onBudgetExecuted={handleBudgetExecuted}
            onSaleFlowCompleted={(action) => {
              const msg =
                action === "budget"
                  ? "Orçamento salvo com sucesso!"
                  : action === "budget_executed"
                    ? "Orçamento convertido em venda com sucesso!"
                    : "Venda finalizada e salva com sucesso!";
              handleCloseFullscreen({ toastMessage: msg });
            }}
            onRefreshCatalog={async () => {
              const companyOwnerId = resolveCompanyId(currentUser);
              if (!companyOwnerId || !isSuperDbConfigured()) return;
              try {
                const fresh = await dbGetCatalogProducts(companyOwnerId);
                if (fresh) {
                  setCatalogProducts(fresh);
                }
              } catch (err) {
                console.warn("Erro ao recarregar produtos:", err);
              }
            }}
            activeEditingSale={activeEditingSale}
            clearActiveEditing={() => setActiveEditingSale(null)}
            company={company}
            catalogProducts={catalogProducts}
            onCatalogProductAdded={(newProduct) => {
              setCatalogProducts((prev) => {
                const exists = prev.some(
                  (p) =>
                    String(p.id) === String(newProduct.id) ||
                    p.description.trim().toLowerCase() === newProduct.description.trim().toLowerCase()
                );
                if (exists) return prev;
                const updated = [newProduct, ...prev];
                syncTenantProductsCache(resolveCompanyId(currentUser), updated);
                return updated;
              });
            }}
            existingSales={sales}
            locateClientClicks={locateClientClicks}
            currentUser={currentUser}
            adminUnlocked={adminUnlocked}
            onRequestAdminUnlock={requestAdminUnlock}
            preselectedClient={preselectedClient}
            clearPreselectedClient={() => setPreselectedClient(null)}
            cashRegister={cashRegister}
            isGlobalRegisterOpen={isRegisterOpenForToday}
            onRequestOpenRegister={() => {
              setShowCashRegisterModal(true);
            }}
            onDirtyChange={setHasUnsavedChanges}
            saleFormResetNonce={saleFormResetNonce}
          />

          <div className="pt-6 border-t border-slate-850">
            <SalesHistory
              sales={sales}
              budgets={unifiedBudgets}
              onDeleteSale={handleDeleteSale}
              onDeleteBudget={handleDeleteBudget}
              onEditSale={handleEditSale}
              onEditBudget={handleEditSale}
              onExecuteBudget={handleExecuteBudget}
              onImportBackup={handleImportBackup}
              company={company}
              onSaveSale={handleSaleSaved}
              statusFilter={salesStatusFilter}
              setStatusFilter={setSalesStatusFilter}
              dateFilter={salesDateFilter}
              setDateFilter={applyGlobalPeriod}
              customDate={customDate}
              setCustomDate={setCustomDate}
              customStartDate={customStartDate}
              customEndDate={customEndDate}
              setCustomStartDate={(d) => handleGlobalDateRangeChange(d, customEndDate)}
              setCustomEndDate={(d) => handleGlobalDateRangeChange(customStartDate, d)}
              onDateRangeChange={handleGlobalDateRangeChange}
              currentUser={currentUser}
              isAttendant={isAttendant}
              adminUnlocked={adminUnlocked}
              onRequestAdminUnlock={requestAdminUnlock}
              selectedSegmentFilter={selectedSegmentFilter}
              onSelectedSegmentChange={setSelectedSegmentFilter}
            />
          </div>
        </div>
      );
    }

    if (activeTab === "papelaria") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <PapelariaPdvView
            catalogProducts={catalogProducts}
            setCatalogProducts={setCatalogProducts}
            company={company}
            onCompanyUpdate={(updatedProfile) => {
              setCompany((prev) => {
                const merged: CompanyProfile = {
                  ...prev,
                  ...updatedProfile,
                  subscriptionStatus:
                    updatedProfile.subscriptionStatus ?? prev.subscriptionStatus,
                  trialEndsAt:
                    updatedProfile.trialEndsAt ?? prev.trialEndsAt,
                  paidUntil:
                    updatedProfile.paidUntil ?? prev.paidUntil,
                  lastPaymentId:
                    updatedProfile.lastPaymentId ?? prev.lastPaymentId,
                  isLifetime:
                    updatedProfile.isLifetime ?? updatedProfile.is_lifetime ?? prev.isLifetime,
                  is_lifetime:
                    updatedProfile.is_lifetime ?? updatedProfile.isLifetime ?? prev.is_lifetime,
                };
                try {
                  localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(merged));
                } catch {}
                return merged;
              });
            }}
            currentUser={currentUser}
            existingSales={sales}
            isGlobalRegisterOpen={isRegisterOpenForToday}
            onRequestOpenRegister={() => setShowCashRegisterModal(true)}
            onSaleSaved={handleSaleSaved}
            onSaleFlowCompleted={() => {
              handleCloseFullscreen({
                toastMessage: "Venda Papelaria finalizada e salva com sucesso!",
              });
            }}
            onBackToSales={() => handleCloseFullscreen()}
            addToast={addToast}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "celular") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <div className="space-y-6">
            <CelularAssistenciaView
              catalogProducts={catalogProducts}
              setCatalogProducts={setCatalogProducts}
              company={company}
              onCompanyUpdate={(updatedProfile) => {
                setCompany((prev) => {
                  const merged: CompanyProfile = {
                    ...prev,
                    ...updatedProfile,
                    subscriptionStatus:
                      updatedProfile.subscriptionStatus ?? prev.subscriptionStatus,
                    trialEndsAt:
                      updatedProfile.trialEndsAt ?? prev.trialEndsAt,
                    paidUntil:
                      updatedProfile.paidUntil ?? prev.paidUntil,
                    lastPaymentId:
                      updatedProfile.lastPaymentId ?? prev.lastPaymentId,
                    isLifetime:
                      updatedProfile.isLifetime ?? updatedProfile.is_lifetime ?? prev.isLifetime,
                    is_lifetime:
                      updatedProfile.is_lifetime ?? updatedProfile.isLifetime ?? prev.is_lifetime,
                  };
                  try {
                    localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(merged));
                  } catch {}
                  return merged;
                });
              }}
              currentUser={currentUser}
              existingSales={sales}
              isGlobalRegisterOpen={isRegisterOpenForToday}
              onRequestOpenRegister={() => setShowCashRegisterModal(true)}
              onSaleSaved={handleSaleSaved}
              onBudgetSaved={handleBudgetSaved}
              onBudgetExecuted={handleBudgetExecuted}
              onSaleFlowCompleted={(isBudget) => {
                handleCloseFullscreen({
                  toastMessage: isBudget
                    ? "Orçamento de OS salvo com sucesso!"
                    : "Ordem de Serviço / Venda finalizada e salva com sucesso!",
                });
              }}
              activeEditingSale={activeEditingCelularSale}
              clearActiveEditing={() => setActiveEditingCelularSale(null)}
              onBackToSales={() => handleCloseFullscreen()}
              addToast={addToast}
            />

            <div className="pt-6 border-t border-slate-850">
              <SalesHistory
                sales={sales}
                budgets={unifiedBudgets}
                onDeleteSale={handleDeleteSale}
                onDeleteBudget={handleDeleteBudget}
                onEditSale={handleEditSale}
                onEditBudget={handleEditSale}
                onExecuteBudget={handleExecuteBudget}
                onImportBackup={handleImportBackup}
                company={company}
                onSaveSale={handleSaleSaved}
                statusFilter={salesStatusFilter}
                setStatusFilter={setSalesStatusFilter}
                dateFilter={salesDateFilter}
                setDateFilter={applyGlobalPeriod}
                customDate={customDate}
                setCustomDate={setCustomDate}
                customStartDate={customStartDate}
                customEndDate={customEndDate}
                setCustomStartDate={(d) => handleGlobalDateRangeChange(d, customEndDate)}
                setCustomEndDate={(d) => handleGlobalDateRangeChange(customStartDate, d)}
                onDateRangeChange={handleGlobalDateRangeChange}
                currentUser={currentUser}
                isAttendant={isAttendant}
                adminUnlocked={adminUnlocked}
                onRequestAdminUnlock={requestAdminUnlock}
                selectedSegmentFilter={selectedSegmentFilter}
                onSelectedSegmentChange={setSelectedSegmentFilter}
              />
            </div>
          </div>
        </React.Suspense>
      );
    }

    if (activeTab === "gastos") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <div className="space-y-4">
            {renderPeriodToolbar()}
            <ExpensesManager
              expenses={expenses}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              sales={sales}
              bills={bills}
              daysWorked={daysWorked}
              cashRegister={cashRegister}
              onRequestOpenRegister={() => {
                setShowCashRegisterModal(true);
              }}
              currentUser={currentUser}
              adminUnlocked={adminUnlocked}
              globalFilterPeriod={filterPeriod}
              globalStartDate={customStartDate}
              globalEndDate={customEndDate}
              onSelectGlobalPeriod={applyGlobalPeriod}
              onGlobalDateRangeChange={handleGlobalDateRangeChange}
              company={company}
              selectedSegmentFilter={selectedSegmentFilter}
            />
          </div>
        </React.Suspense>
      );
    }

    if (activeTab === "gastosMeta") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <MonthlyExpensesMeta
            todayNetProfit={todayNetProfitLive}
            bills={bills}
            setBills={setBills}
            daysWorked={daysWorked}
            setDaysWorked={setDaysWorked}
            currentUser={currentUser}
            onRequestPayBill={(bill) => setBillPendingPayment(bill)}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "usuarios") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <UsersManager
            currentUser={currentUser}
            onUpdateCurrentUser={handleUpdateCurrentUser}
            onNavigateToAtendentes={() => handleSwitchTab("atendentes")}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "relatorios") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <div className="space-y-4">
            {renderPeriodToolbar()}
            <FinancialReports
              sales={sales}
              expenses={expenses}
              company={company}
              cashRegister={cashRegister}
              filterPeriod={filterPeriod}
              customStartDate={customStartDate}
              customEndDate={customEndDate}
              onSelectPeriod={applyGlobalPeriod}
              onDateRangeChange={handleGlobalDateRangeChange}
              periodGoal={headerPeriodSummary.goal}
              dailyMetaGoal={dailyMetaGoal}
              customWeekdayGoals={customWeekdayGoals}
            />
          </div>
        </React.Suspense>
      );
    }

    if (activeTab === "produtos") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <ProductCatalogManager
            catalogProducts={catalogProducts}
            setCatalogProducts={setCatalogProducts}
            addToast={addToast}
            currentUser={currentUser}
            company={company}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "clientes") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <ClientesManager
            addToast={addToast}
            currentUser={currentUser}
            sales={sales}
            onNewOrderWithClient={handleNewOrderWithClient}
            onEditSale={handleEditSale}
            onSaveSale={handleSaleSaved}
            company={company}
            adminUnlocked={adminUnlocked}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "atendentes") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <AttendantsManager
            currentUser={currentUser}
            sales={sales}
            budgets={budgets}
            expenses={expenses}
            deletionRecords={deletionAuditRecords}
            onClearDeletions={handleClearDeletionRecords}
            company={company}
          />
        </React.Suspense>
      );
    }

    if (activeTab === "suporte") {
      return (
        <React.Suspense fallback={<LazyLoader />}>
          <SupportPanel
            currentUser={currentUser}
            company={company}
            subscriptionAccess={companySubscriptionAccess}
            onOpenCheckout={(method) => {
              setCheckoutInitialMethod(method || null);
              setShowSubscriptionModal(true);
            }}
            addToast={addToast}
          />
        </React.Suspense>
      );
    }

    return (
      <div className="space-y-6">
        {renderPeriodToolbar()}
        <MetricsCards
          sales={sales}
          expenses={expenses}
          company={company}
          selectedSegmentFilter={selectedSegmentFilter}
          cashRegister={cashRegister}
          filterPeriod={filterPeriod}
          customDate={customDate}
          customStartDate={customStartDate}
          customEndDate={customEndDate}
          isDailyGoalAchieved={headerPeriodSummary.goal > 0 && headerPeriodSummary.netProfit >= headerPeriodSummary.goal}
          dailyGoalValue={headerPeriodSummary.goal}
          onPendingClick={() => setShowPendingModal(true)}
          onWeeklyGoalClick={() => setShowWeeklyGoalModal(true)}
          onCardClick={handleCardClick}
        />

        <div id="charts-section">
          <DashboardCharts
            sales={sales}
            expenses={expenses}
            company={company}
            selectedSegmentFilter={selectedSegmentFilter}
            goalValue={goalValue}
            setGoalValue={setGoalValue}
            goalType={goalType}
            setGoalType={setGoalType}
            onPlayBeep={playGoalBeep}
            filterPeriod={filterPeriod}
            setFilterPeriod={applyGlobalPeriod}
            customDate={customDate}
            setCustomDate={setCustomDate}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
          />
        </div>

        <div id="sales-history-section" className="pt-4 scroll-mt-6">
          <SalesHistory
            sales={sales}
            budgets={unifiedBudgets}
            onDeleteSale={handleDeleteSale}
            onDeleteBudget={handleDeleteBudget}
            onEditSale={handleEditSale}
            onEditBudget={handleEditSale}
            onExecuteBudget={handleExecuteBudget}
            onImportBackup={handleImportBackup}
            company={company}
            onSaveSale={handleSaleSaved}
            statusFilter={salesStatusFilter}
            setStatusFilter={setSalesStatusFilter}
            dateFilter={salesDateFilter}
            setDateFilter={applyGlobalPeriod}
            customDate={customDate}
            setCustomDate={setCustomDate}
            customStartDate={customStartDate}
            customEndDate={customEndDate}
            setCustomStartDate={(d) => handleGlobalDateRangeChange(d, customEndDate)}
            setCustomEndDate={(d) => handleGlobalDateRangeChange(customStartDate, d)}
            onDateRangeChange={handleGlobalDateRangeChange}
            currentUser={currentUser}
            isAttendant={isAttendant}
            adminUnlocked={adminUnlocked}
            onRequestAdminUnlock={requestAdminUnlock}
            selectedSegmentFilter={selectedSegmentFilter}
            onSelectedSegmentChange={setSelectedSegmentFilter}
          />
        </div>
      </div>
    );
  };

  const quickLaunchItems: Array<{
    id: typeof activeTab;
    label: string;
    desc: string;
    icon: React.ReactNode;
    cardClass: string;
    sheenClass: string;
    iconBoxClass: string;
  }> = [
    {
      id: defaultSaleTab,
      label: "Nova Venda",
      desc: "Iniciar pedido, OS ou PDV rápido",
      icon: <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-emerald-950/90 via-[#071612] to-slate-950 border-emerald-500/50 hover:border-emerald-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(16,185,129,0.14),inset_0_1px_0_rgba(52,211,153,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(16,185,129,0.15)_0%,transparent_45%,rgba(16,185,129,0.06)_100%)]",
      iconBoxClass: "bg-emerald-500/20 border-emerald-400/50 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.3)]",
    },
    {
      id: "orcamento",
      label: "Orçamento",
      desc: "Calcular medidas e enviar proposta",
      icon: <Calculator className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-amber-950/90 via-[#1a1207] to-slate-950 border-amber-500/50 hover:border-amber-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(245,158,11,0.14),inset_0_1px_0_rgba(251,191,36,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(245,158,11,0.15)_0%,transparent_45%,rgba(245,158,11,0.06)_100%)]",
      iconBoxClass: "bg-amber-500/20 border-amber-400/50 text-amber-300 shadow-[0_0_14px_rgba(245,158,11,0.3)]",
    },
    {
      id: "dashboard",
      label: "Painel",
      desc: "Gráficos, metas e histórico geral",
      icon: <LayoutDashboard className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-blue-950/90 via-[#081326] to-slate-950 border-blue-500/50 hover:border-blue-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(59,130,246,0.15),inset_0_1px_0_rgba(96,165,250,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(59,130,246,0.16)_0%,transparent_45%,rgba(6,182,212,0.07)_100%)]",
      iconBoxClass: "bg-blue-500/20 border-blue-400/50 text-blue-300 shadow-[0_0_14px_rgba(59,130,246,0.3)]",
    },
    {
      id: "gastos",
      label: "Despesas",
      desc: "Registrar compras e saídas",
      icon: <TrendingDown className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-rose-950/90 via-[#1a0a12] to-slate-950 border-rose-500/50 hover:border-rose-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(244,63,94,0.15),inset_0_1px_0_rgba(251,113,133,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(244,63,94,0.15)_0%,transparent_45%,rgba(244,63,94,0.06)_100%)]",
      iconBoxClass: "bg-rose-500/20 border-rose-400/50 text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.3)]",
    },
    {
      id: "gastosMeta",
      label: "Gastos & Meta",
      desc: "Contas fixas e meta diária",
      icon: <DollarSign className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-purple-950/90 via-[#140a26] to-slate-950 border-purple-500/50 hover:border-purple-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(168,85,247,0.15),inset_0_1px_0_rgba(192,132,252,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(168,85,247,0.16)_0%,transparent_45%,rgba(236,72,153,0.07)_100%)]",
      iconBoxClass: "bg-purple-500/20 border-purple-400/50 text-purple-300 shadow-[0_0_14px_rgba(168,85,247,0.3)]",
    },
    {
      id: "produtos",
      label: "Produtos",
      desc: "Catálogo, custos e segmentos",
      icon: <Boxes className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-teal-950/90 via-[#071618] to-slate-950 border-teal-500/50 hover:border-teal-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(20,184,166,0.15),inset_0_1px_0_rgba(45,212,191,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(20,184,166,0.15)_0%,transparent_45%,rgba(20,184,166,0.06)_100%)]",
      iconBoxClass: "bg-teal-500/20 border-teal-400/50 text-teal-300 shadow-[0_0_14px_rgba(20,184,166,0.3)]",
    },
    {
      id: "clientes",
      label: "Clientes",
      desc: "CRM, histórico e cobranças",
      icon: <Users className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-cyan-950/90 via-[#071722] to-slate-950 border-cyan-500/50 hover:border-cyan-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(6,182,212,0.15),inset_0_1px_0_rgba(34,211,238,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(6,182,212,0.15)_0%,transparent_45%,rgba(6,182,212,0.06)_100%)]",
      iconBoxClass: "bg-cyan-500/20 border-cyan-400/50 text-cyan-300 shadow-[0_0_14px_rgba(6,182,212,0.3)]",
    },
    {
      id: "relatorios",
      label: "Relatórios",
      desc: "DRE financeira e exportação PDF",
      icon: <BarChart3 className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-indigo-950/90 via-[#0e0f26] to-slate-950 border-indigo-500/50 hover:border-indigo-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(99,102,241,0.15),inset_0_1px_0_rgba(129,140,248,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(99,102,241,0.16)_0%,transparent_45%,rgba(168,85,247,0.06)_100%)]",
      iconBoxClass: "bg-indigo-500/20 border-indigo-400/50 text-indigo-300 shadow-[0_0_14px_rgba(99,102,241,0.3)]",
    },
    {
      id: "company",
      label: "Empresa",
      desc: "Logo, endereço, horários e caixa",
      icon: <Building2 className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-pink-950/90 via-[#1c0916] to-slate-950 border-pink-500/50 hover:border-pink-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(236,72,153,0.15),inset_0_1px_0_rgba(244,114,182,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(236,72,153,0.15)_0%,transparent_45%,rgba(244,63,94,0.06)_100%)]",
      iconBoxClass: "bg-pink-500/20 border-pink-400/50 text-pink-300 shadow-[0_0_14px_rgba(236,72,153,0.3)]",
    },
    {
      id: "atendentes",
      label: "Atendentes",
      desc: "Vendas por operador e auditoria",
      icon: <UserCheck className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-sky-950/90 via-[#081524] to-slate-950 border-sky-500/50 hover:border-sky-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(14,165,233,0.15),inset_0_1px_0_rgba(56,189,248,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(14,165,233,0.15)_0%,transparent_45%,rgba(59,130,246,0.06)_100%)]",
      iconBoxClass: "bg-sky-500/20 border-sky-400/50 text-sky-300 shadow-[0_0_14px_rgba(14,165,233,0.3)]",
    },
    {
      id: "usuarios",
      label: "Usuários",
      desc: "Contas da equipe e permissões",
      icon: <Fingerprint className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-fuchsia-950/90 via-[#1a0924] to-slate-950 border-fuchsia-500/50 hover:border-fuchsia-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(217,70,239,0.15),inset_0_1px_0_rgba(232,121,249,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(217,70,239,0.15)_0%,transparent_45%,rgba(168,85,247,0.06)_100%)]",
      iconBoxClass: "bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-300 shadow-[0_0_14px_rgba(217,70,239,0.3)]",
    },
    {
      id: "suporte",
      label: "Suporte / Pagamento",
      desc: "Chamados e renovação",
      icon: <Headphones className="h-4 w-4 sm:h-5 sm:w-5" />,
      cardClass:
        "bg-gradient-to-br from-yellow-950/90 via-[#1a1506] to-slate-950 border-yellow-500/50 hover:border-yellow-400 shadow-[0_8px_24px_rgba(0,0,0,0.6),0_0_16px_rgba(234,179,8,0.14),inset_0_1px_0_rgba(250,204,21,0.18)]",
      sheenClass: "bg-[linear-gradient(125deg,rgba(234,179,8,0.15)_0%,transparent_45%,rgba(245,158,11,0.06)_100%)]",
      iconBoxClass: "bg-yellow-500/20 border-yellow-400/50 text-yellow-300 shadow-[0_0_14px_rgba(234,179,8,0.3)]",
    },
  ];

  return (
    <div className="min-h-[100dvh] md:min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-transparent text-slate-100 flex flex-col justify-between box-border">
      {/* Fixed Top Banner for Fila de Artes Alarm */}
      {activeArtAlarmItem && (
        <div className="fixed top-0 inset-x-0 z-[9998] bg-red-950/95 border-b border-red-500/60 backdrop-blur-md px-3 sm:px-6 py-2.5 shadow-2xl">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-base sm:text-lg shrink-0" aria-hidden="true">⏰</span>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black text-white break-words">
                  Lembrete de Arte: {activeArtAlarmItem.cliente} - {activeArtAlarmItem.servico}
                </p>
                {activeArtAlarmItem.observacao && activeArtAlarmItem.observacao.trim() !== "" && (
                  <p className="text-[11px] text-red-200 truncate">
                    Obs: {activeArtAlarmItem.observacao}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSnoozeArtAlarm15Min(activeArtAlarmItem)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                Adiar 15 min
              </button>
              <button
                type="button"
                onClick={() => handleChangeArtQueueStatus(activeArtAlarmItem.id, "enviada")}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-500 hover:bg-sky-400 text-slate-950 transition-colors cursor-pointer whitespace-nowrap"
              >
                Marcar como Enviada
              </button>
            </div>
          </div>
        </div>
      )}

      {isFullscreenModuleOpen ? (
        activeTab === "orcamento" ? (
          <React.Suspense fallback={<LazyLoader />}>
            <OrcamentoView
              addToast={addToast}
              company={company}
              catalogProducts={catalogProducts}
              onCatalogProductAdded={(newProduct) => {
                setCatalogProducts((prev) => {
                  const exists = prev.some(
                    (p) =>
                      String(p.id) === String(newProduct.id) ||
                      p.description.trim().toLowerCase() === newProduct.description.trim().toLowerCase()
                  );
                  if (exists) return prev;
                  const updated = [newProduct, ...prev];
                  syncTenantProductsCache(resolveCompanyId(currentUser), updated);
                  return updated;
                });
              }}
              currentUser={currentUser}
              adminUnlocked={adminUnlocked}
              onRequestAdminUnlock={requestAdminUnlock}
              userId={currentUser ? (resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id) : undefined}
              initialEditOrcamento={pendingOrcamentoToEdit}
              onInitialEditConsumed={() => setPendingOrcamentoToEdit(null)}
              sessionMonitorSlot={
                currentUser ? (
                  <ActiveSessionsPill
                    currentUser={currentUser}
                    onForceLogout={executeActualLogout}
                  />
                ) : null
              }
              onClose={() => handleCloseFullscreen()}
              onBudgetCompleted={(msg) => {
                handleCloseFullscreen({ toastMessage: msg });
              }}
              onSendToSale={(totalAmount, description, structuredData) => {
                const depositVal = Number(structuredData?.downPayment) || 0;
                clearNovaVendaDraftStorage();
                setActiveEditingSale(null);
                setPreselectedClient({
                  name: structuredData?.clientName || "",
                  phone: structuredData?.clientPhone || "",
                  serviceDescription: description,
                  items: structuredData?.items,
                  images: structuredData?.images,
                  downPayment: depositVal > 0 ? depositVal : undefined,
                });
                openModuleInFullscreen("sale", undefined, { preserveIncomingData: true });
                addToast(
                  depositVal > 0
                    ? `Orçamento consolidado de R$ ${totalAmount.toFixed(2)} (Sinal: R$ ${depositVal.toFixed(2)}) enviado para a Nova Venda!`
                    : `Orçamento consolidado de R$ ${totalAmount.toFixed(2)} enviado para a Nova Venda!`,
                  "success"
                );
              }}
            />
          </React.Suspense>
        ) : (
          <FullscreenModuleShell
            title={fullscreenMeta.title}
            subtitle={fullscreenMeta.subtitle}
            icon={fullscreenMeta.icon}
            accentGradientClass={fullscreenMeta.accent}
            currentUser={currentUser}
            isCashRegisterOpen={isRegisterOpenForToday}
            onCashRegisterClick={() => setShowCashRegisterModal(true)}
            onOpenCalculator={() => setIsFullscreenCalcOpen(true)}
            onClose={() => handleCloseFullscreen()}
            onForceLogout={executeActualLogout}
            hasBlockingModalOpen={hasFullscreenBlockingModalOpen}
            headerExtra={renderFullscreenHeaderExtra()}
          >
            {renderActiveModuleContent()}
          </FullscreenModuleShell>
        )
      ) : isStandbyActive ? (
        <StandbyScreen
          companyProfile={company}
          currentUser={currentUser}
          sessionMonitorSlot={
            currentUser ? (
              <ActiveSessionsPill
                currentUser={currentUser}
                onForceLogout={executeActualLogout}
              />
            ) : null
          }
          onStartNewSale={() => {
            setIsFullscreenModuleOpen(false);
            setIsStandbyActive(false);
          }}
          onStartPapelariaSale={() => {
            setIsFullscreenModuleOpen(false);
            setIsStandbyActive(false);
          }}
          onStartCelularSale={() => {
            setIsFullscreenModuleOpen(false);
            setIsStandbyActive(false);
          }}
          onOpenOrcamentos={() => {
            setShowSavedOrcamentosModal(true);
          }}
          onOpenPendingSales={() => {
            setShowPendingModal(true);
          }}
          onOpenDeliveries={() => {
            playAlertSound("info");
            setShowLogisticsAiModal(true);
            fetchLogisticsAi();
          }}
          onOpenGoalsModal={() => {
            setShowWeeklyGoalModal(true);
          }}
          onNavigateDock={(target) => {
            if (target === "inicio") return;
            if (target === "sale") {
              if (!isRegisterOpenForToday && !isMasterUser) {
                setShowCashRegisterModal(true);
                return;
              }
              openModuleInFullscreen(defaultSaleTab, "standby");
              return;
            }
            if (target === "orcamento") {
              openModuleInFullscreen("orcamento", "standby");
              return;
            }
            if (target === "artQueue") {
              setShowArtQueueModal(true);
              return;
            }
            if (target === "entregas") {
              playAlertSound("info");
              setShowLogisticsAiModal(true);
              fetchLogisticsAi();
              return;
            }
            handleSwitchTab(target as any, "standby");
          }}
          onLogout={handleLogout}
          isCashRegisterOpen={isRegisterOpenForToday}
          onOpenCashRegister={() => {
            setShowCashRegisterModal(true);
          }}
          pendingSalesCount={pendingSalesCount}
          todaysDeliveriesCount={todaysDeliveries.length}
          orcamentosCount={savedOrcamentosCount}
          artQueueCount={artQueuePendingCount}
          dailyGoalValue={todayEffectiveGoal > 0 ? todayEffectiveGoal : (goalType === "daily" ? goalValue : 0)}
          todaySalesTotal={todayFinancialSummary.revenue}
          todayNetProfit={todayNetProfitLive}
          hideMetaValues={hideMetaValues}
          enableGrafica={isGraficaEnabled}
          enablePapelaria={isPapelariaEnabled}
          enableCelular={isCelularEnabled}
        />
      ) : (
        <>
          {/* Master Admin Top Navigation Bar: Exibido APENAS para vendas.impactodigital2@gmail.com */}
          {currentUser?.email?.toLowerCase().trim() === "vendas.impactodigital2@gmail.com" && (
            <div className="bg-gradient-to-r from-amber-950 via-slate-900 to-amber-950 border-b border-amber-500/40 px-2.5 md:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200 shadow-md">
              <div className="flex items-center gap-2">
                <span className="flex h-2.5 w-2.5 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
                </span>
                <span className="font-extrabold tracking-wide uppercase text-[11px] text-amber-300">
                  Painel Master Autorizado (vendas.impactodigital2@gmail.com)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {pendingSupportCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMasterAdminInitialTab("suporte_mensagens");
                      openModuleInFullscreen("adminMaster", "main");
                    }}
                    className="px-3 py-1 rounded-lg text-xs font-black bg-red-600 hover:bg-red-500 text-white border border-red-400/60 shadow-md shadow-red-600/30 animate-pulse cursor-pointer flex items-center gap-1.5"
                    title="Abrir chamados de suporte pendentes na Central Master"
                  >
                    <span>
                      {pendingSupportCount}{" "}
                      {pendingSupportCount === 1
                        ? "chamado aguardando resposta"
                        : "chamados aguardando resposta"}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMasterAdminInitialTab("usuarios");
                    openModuleInFullscreen("adminMaster", "main");
                  }}
                  className="px-3 py-1 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-1.5 shadow-sm bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Aba Painel Master</span>
                </button>
              </div>
            </div>
          )}

          {/* 1. Global Navigation header toolbar */}
          <Header
            activeTab={activeTab as any}
            setActiveTab={(tab: any) => handleSwitchTab(tab, "main")}
            companyName={company.tradingName}
            companyLogo={company.logo}
            currentUser={currentUser}
            onLogout={handleLogout}
            onForceLogout={executeActualLogout}
            onOpenStandby={() => {
              setIsStandbyActive(true);
            }}
            dailyMetaGoal={headerPeriodSummary.goal}
            todayNetProfitLive={headerPeriodSummary.netProfit}
            todayRevenue={headerPeriodSummary.revenue}
            todayExpense={headerPeriodSummary.expense}
            revenueLabel={headerPeriodSummary.revenueLabel}
            expenseLabel={headerPeriodSummary.expenseLabel}
            profitLabel={headerPeriodSummary.profitLabel}
            goalLabel={headerPeriodSummary.goalLabel}
            hideMetaValues={hideMetaValues}
            todaysDeliveriesCount={todaysDeliveries.length}
            todaysMaterialsCount={todaysMaterialsCount}
            onDeliveriesClick={() => {
              playAlertSound("info");
              setShowLogisticsAiModal(true);
              fetchLogisticsAi();
            }}
            adminUnlocked={adminUnlocked}
            onRequestAdminUnlock={requestAdminUnlock}
            onLockAdmin={() => {
              setAdminUnlocked(false);
              addToast("🔒 Direitos de Administrador bloqueados novamente.", "info");
            }}
            onLocateClientClick={() => {
              setShowClientSearchModal(true);
            }}
            pendingSalesCount={pendingSalesCount}
            onRetiradasClick={() => setShowPendingModal(true)}
            onMetasSemanaClick={() => setShowWeeklyGoalModal(true)}
            isCashRegisterOpen={isRegisterOpenForToday}
            onCashRegisterClick={() => setShowCashRegisterModal(true)}
            dbSyncing={dbSyncing}
            onOpenCheckout={() => {
              setCheckoutInitialMethod(null);
              setShowSubscriptionModal(true);
            }}
            artQueueCount={artQueuePendingCount}
            onArtQueueClick={() => setShowArtQueueModal(true)}
            subscriptionAccess={companySubscriptionAccess}
            pendingSupportCount={isMasterUser ? pendingSupportCount : 0}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            isOnline={isBrowserConnected}
            offlinePendingCount={offlinePendingCount}
            savedOrcamentosCount={savedOrcamentosCount}
            onOrcamentosClick={() => {
              setShowSavedOrcamentosModal(true);
            }}
            onRevenueCardClick={() => handleSwitchTab("dashboard", "main")}
            onExpenseCardClick={() => handleSwitchTab("gastos", "main")}
            onProfitCardClick={() => handleSwitchTab("relatorios", "main")}
            onGoalCardClick={() => handleSwitchTab("gastosMeta", "main")}
            minimizedBillAlertsCount={minimizedBillAlertsCount}
            onExpandBillAlerts={handleRestoreAllBillAlerts}
          />

          {readOnlyMode && (
            <div className="bg-gradient-to-r from-amber-600/20 to-amber-500/20 text-amber-500 border-b border-amber-500/15 py-1.5 px-4 text-[11px] font-black text-center flex items-center justify-center gap-1.5 font-mono select-none">
              <ShieldAlert className="h-3.5 w-3.5 text-amber-450 animate-pulse" />
              <span>MODO APENAS LEITURA (O CAIXA DE HOJE JÁ FOI ENCERRADO E CONSOLIDADO)</span>
            </div>
          )}

          {/* 2. Main Hub Launcher Viewport (Lightweight & Instant — modules open in Full-Screen Mode) */}
          <main className="flex-grow max-w-[1600px] w-full min-w-0 mx-auto px-3 sm:px-5 lg:px-8 pt-2.5 pb-4 space-y-2.5 overflow-x-hidden box-border">
            {isCheckingCashStatus ? (
              <div className="flex flex-col items-center justify-center py-20 text-slate-500 space-y-3 animate-fade-in">
                <RefreshCw className="h-8 w-8 animate-spin text-cyan-500 stroke-[1.5]" />
                <p className="text-xs font-mono uppercase tracking-widest text-slate-400">
                  Verificando status do caixa...
                </p>
              </div>
            ) : !isRegisterOpenForToday && !isMasterUser ? (
              <ClosedRegisterGate
                onOpenRegisterClick={() => setShowCashRegisterModal(true)}
                operatorName={currentUser?.name || currentUser?.username}
              />
            ) : (
              <section className="space-y-2.5">
                <div className="rounded-2xl border border-cyan-500/30 bg-[#080f18]/95 px-3 sm:px-4 py-2.5 mb-2.5 shadow-[0_8px_24px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] flex flex-col gap-2 w-full min-w-0">
                  <div className="flex flex-col lg:flex-row lg:flex-nowrap lg:items-center justify-between gap-2 lg:gap-2.5 w-full min-w-0">
                    {/* Esquerda: Barra vertical ciano + Título e Subtítulo */}
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 lg:max-w-[260px] xl:max-w-[330px] shrink">
                      <div
                        aria-hidden="true"
                        className="w-1 h-9 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.65)] shrink-0"
                      />
                      <div className="min-w-0">
                        <h2 className="text-[clamp(12px,1vw,16px)] font-black text-white uppercase tracking-wide leading-tight whitespace-nowrap truncate">
                          Central de Acesso Rápido
                        </h2>
                        <p className="text-[clamp(10px,0.75vw,12px)] text-slate-400 leading-tight mt-0.5 truncate">
                          Escolha qualquer módulo abaixo para abrir em Tela Cheia Focada.
                        </p>
                      </div>
                    </div>

                    {/* Centro: Pílula discreta integrada em 1 única linha horizontal (sem quebra) */}
                    <div className="flex flex-nowrap items-center justify-between gap-0.5 sm:gap-1 w-full lg:w-auto lg:flex-1 lg:max-w-[660px] min-w-0 rounded-full border border-cyan-500/35 bg-[#050a11]/95 px-1.5 py-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] overflow-x-auto lg:overflow-visible">
                      {([
                        { id: "today", label: "HOJE (DIA)", count: headerPeriodCounts.today },
                        { id: "yesterday", label: "ONTEM", count: headerPeriodCounts.yesterday },
                        { id: "week", label: "7 DIAS", count: headerPeriodCounts.week },
                        { id: "month", label: "ESTE MÊS", count: headerPeriodCounts.month },
                        { id: "all", label: "TODAS", count: headerPeriodCounts.all },
                        { id: "custom", label: "POR DATA", count: headerPeriodCounts.custom },
                      ] as const).map((periodItem, idx) => {
                        const isActive = filterPeriod === periodItem.id;
                        return (
                          <React.Fragment key={periodItem.id}>
                            {idx > 0 && (
                              <span
                                aria-hidden="true"
                                className="text-cyan-500/25 text-[9px] select-none hidden md:inline shrink-0"
                              >
                                |
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => applyGlobalPeriod(periodItem.id)}
                              className={`whitespace-nowrap shrink min-w-0 px-1.5 xl:px-2.5 py-1 rounded-full text-[clamp(9px,0.72vw,11px)] font-extrabold uppercase tracking-wide flex items-center justify-center gap-1 cursor-pointer transition-all ${
                                isActive
                                  ? "bg-gradient-to-r from-cyan-500/25 to-teal-500/20 text-cyan-200 border border-cyan-400/60 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                                  : "text-slate-300 hover:text-white hover:bg-white/5 border border-transparent"
                              }`}
                            >
                              {periodItem.id === "custom" && <Calendar className="h-3 w-3 text-cyan-300 shrink-0" />}
                              <span>{periodItem.label}</span>
                              <span className={`text-[8.5px] xl:text-[9.5px] font-mono tabular-nums shrink-0 ${isActive ? "text-cyan-300" : "text-slate-500"}`}>
                                ({periodItem.count})
                              </span>
                            </button>
                          </React.Fragment>
                        );
                      })}
                    </div>

                    {/* Direita: Botões Iniciar Nova Venda + Tela de Descanso */}
                    <div className="flex flex-nowrap items-center justify-center lg:justify-end gap-1.5 sm:gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSwitchTab(defaultSaleTab, "main")}
                        className="min-h-[36px] px-2.5 xl:px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-400 to-teal-400 hover:brightness-110 text-slate-950 font-black text-[clamp(10px,0.78vw,12px)] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-[0_0_20px_rgba(16,185,129,0.4)] whitespace-nowrap shrink-0"
                      >
                        <Zap className="h-3.5 w-3.5 fill-slate-950 shrink-0" />
                        <span>Iniciar Nova Venda</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsStandbyActive(true);
                        }}
                        className="min-h-[36px] px-2.5 xl:px-3.5 py-1.5 rounded-xl bg-[#0b1320] hover:bg-[#101c2e] hover:border-cyan-400/70 border border-cyan-500/40 text-slate-100 font-bold text-[clamp(10px,0.78vw,12px)] uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 shadow-[0_0_14px_rgba(6,182,212,0.12)] whitespace-nowrap shrink-0"
                      >
                        <Monitor className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                        <span>Tela de Descanso</span>
                      </button>
                    </div>
                  </div>

                  {/* Inputs compactos de intervalo quando POR DATA estiver ativo */}
                  {filterPeriod === "custom" && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-cyan-500/15">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-200 uppercase">
                        <span>De:</span>
                        <input
                          type="date"
                          value={customStartDate}
                          onChange={(e) => handleGlobalDateRangeChange(e.target.value, customEndDate)}
                          className="bg-[#060b12] border border-cyan-500/40 rounded-lg px-2 py-1 text-[11px] font-mono text-white focus:outline-none focus:border-cyan-400"
                        />
                      </label>
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-cyan-200 uppercase">
                        <span>Até:</span>
                        <input
                          type="date"
                          value={customEndDate}
                          onChange={(e) => handleGlobalDateRangeChange(customStartDate, e.target.value)}
                          className="bg-[#060b12] border border-cyan-500/40 rounded-lg px-2 py-1 text-[11px] font-mono text-white focus:outline-none focus:border-cyan-400"
                        />
                      </label>
                    </div>
                  )}
                </div>

                {/* Banner comemorativo motivacional ao concluir pagamento de conta */}
                <AnimatePresence>
                  {billCelebrationNotice && (
                    <motion.div
                      key={billCelebrationNotice.id}
                      initial={{ opacity: 0, y: -10, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -8, scale: 0.98 }}
                      transition={{ duration: 0.2 }}
                      className="rounded-2xl border border-emerald-400/75 bg-gradient-to-r from-emerald-950/95 via-[#0b2319]/95 to-amber-950/85 px-4 py-3 shadow-[0_10px_30px_rgba(16,185,129,0.25),0_0_20px_rgba(250,204,21,0.18)] flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-500/25 to-amber-400/25 border border-amber-300/60 flex items-center justify-center shrink-0 shadow-[0_0_14px_rgba(250,204,21,0.28)]">
                          <Trophy className="h-5 w-5 text-amber-300" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-black uppercase tracking-wide bg-gradient-to-r from-emerald-300 via-lime-200 to-amber-300 bg-clip-text text-transparent leading-snug">
                            🎉 PARABÉNS! MAIS UMA META CUMPRIDA, BORA PRA PRÓXIMA!
                          </p>
                          <p className="text-xs text-emerald-100/90 mt-0.5 break-words">
                            Pagamento de <strong className="text-white">{billCelebrationNotice.billName}</strong> (
                            <strong className="text-amber-300">R$ {billCelebrationNotice.formattedAmount}</strong>) registrado com sucesso em{" "}
                            <strong className="text-emerald-300">{billCelebrationNotice.formattedDateBR}</strong>.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBillCelebrationNotice(null)}
                        aria-label="Fechar mensagem comemorativa"
                        title="Fechar"
                        className="p-1.5 rounded-lg text-emerald-200/75 hover:text-white hover:bg-emerald-500/20 cursor-pointer transition-colors shrink-0"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Alertas automáticos de vencimento de contas mensais */}
                <MonthlyBillAlertsBanner
                  bills={bills}
                  onRequestPayBill={(bill) => setBillPendingPayment(bill)}
                  dismissedBillIds={dismissedBillIds}
                  onDismissBill={handleDismissSingleBillAlert}
                />

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                  {quickLaunchItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSwitchTab(item.id, "main")}
                      className={`group relative overflow-hidden text-left p-3 sm:p-4 rounded-2xl border transition-all cursor-pointer hover:-translate-y-0.5 active:scale-[0.98] flex items-center gap-2.5 sm:gap-3.5 min-w-0 w-full focus:outline-none focus:ring-2 focus:ring-white/25 ${item.cardClass}`}
                    >
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 ${item.sheenClass}`}
                      />
                      <div className={`relative h-9 w-9 sm:h-11 sm:w-11 rounded-xl border flex items-center justify-center shrink-0 ${item.iconBoxClass}`}>
                        {item.icon}
                      </div>
                      <div className="relative min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-black text-white uppercase tracking-tight leading-tight break-words">
                          {item.label}
                        </div>
                        <p className="text-[10.5px] sm:text-[11.5px] text-slate-300/80 mt-0.5 leading-snug line-clamp-2 break-words">
                          {item.desc}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </main>

          {/* 3. Humble layout footer with signature */}
          <footer className="border-t border-slate-900 bg-slate-950/60 py-6 text-center text-xs text-slate-500 font-mono">
            <div className="max-w-7xl mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-4">
              <p>© 2026 {company?.tradingName || "Sistema de Vendas Núcleo"} - Todos os direitos reservados.</p>
              <p className="flex items-center gap-1.5 justify-center md:justify-end">
                Desenvolvido sob o perfil de <span className="text-brand-cyan font-bold">{company?.tradingName || "Empresa"}</span>
              </p>
            </div>
          </footer>
        </>
      )}

      {/* Modal for managing material withdrawal and picking up outstanding balances */}
      <PendingSalesModal
        isOpen={showPendingModal}
        onClose={() => setShowPendingModal(false)}
        sales={sales}
        onSaveSale={handleSaleSaved}
        company={company}
        onEditSale={handleEditSale}
        onDeleteSale={handleDeleteSale}
      />

      {/* Modal for Client Search & Complete Order / Notinha History */}
      <ClientSearchModal
        isOpen={showClientSearchModal}
        onClose={() => setShowClientSearchModal(false)}
        sales={sales}
        budgets={budgets}
        company={company}
        onNewOrderWithClient={(clientName, clientPhone) => {
          clearNovaVendaDraftStorage();
          setActiveEditingSale(null);
          setPreselectedClient({ name: clientName, phone: clientPhone });
          handleSwitchTab("sale", undefined, { preserveIncomingData: true });
          addToast(`Cliente "${clientName}" selecionado para novo pedido!`, "success");
        }}
        onEditSale={handleEditSale}
        onSaveSale={handleSaleSaved}
      />

      {/* Modal for Fila de Artes & Lembretes */}
      <ArtQueueModal
        isOpen={showArtQueueModal}
        onClose={() => setShowArtQueueModal(false)}
        items={artQueueItems}
        loading={artQueueLoading}
        onRefresh={refreshArtQueue}
        onAddItem={handleAddArtQueueItem}
        onChangeStatus={handleChangeArtQueueStatus}
        onDeleteItem={handleDeleteArtQueueItem}
        onSendToPdv={handleSendArtToPdv}
      />

      {/* Interactive prompt to suggest registering daily goal on login */}
      <AnimatePresence>
        {showDailyGoalPrompt && (
          <div className="fixed inset-0 bg-slate-950/95 backdrop-blur-xl z-[99999] flex items-center justify-center p-4 overflow-y-auto">
            {/* Ambient Background Lights */}
            <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-brand-magenta/15 rounded-full blur-[120px] pointer-events-none animate-pulse" />
            <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-brand-cyan/15 rounded-full blur-[120px] pointer-events-none" />

            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 40 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 30 }}
              transition={{ type: "spring", damping: 25, stiffness: 120 }}
              className="bg-slate-900/90 border border-slate-800 rounded-3xl max-w-lg w-full p-8 space-y-6 shadow-2xl shadow-brand-magenta/5 relative overflow-hidden my-8"
            >
              {/* Top border decor accent */}
              <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-brand-magenta via-brand-cyan to-emerald-400" />

              <button
                type="button"
                onClick={() => {
                  playAlertSound("info");
                  setShowDailyGoalPrompt(false);
                }}
                className="absolute right-5 top-5 text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800/80 transition-all cursor-pointer z-10"
                title="Fechar"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex flex-col items-center text-center space-y-4">
                <div className="p-4 bg-gradient-to-br from-brand-magenta/20 to-brand-cyan/10 border border-brand-magenta/30 text-brand-magenta rounded-2xl shadow-inner relative group">
                  <Trophy className="h-12 w-12 text-brand-magenta animate-pulse" />
                  <Sparkles className="h-5 w-5 text-brand-cyan absolute -top-1 -right-1 animate-bounce" />
                </div>
                
                <div>
                  <span className="text-[10px] uppercase font-mono px-2.5 py-1 bg-brand-magenta/10 text-brand-magenta rounded-full font-bold border border-brand-magenta/20 tracking-widest">
                    ALCANCE O SUCESSO
                  </span>
                  <h3 className="text-2xl font-black text-white uppercase tracking-tight mt-3">
                    Estipular Meta de Lucro Líquido
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-sm mt-2">
                    Defina agora o seu alvo de <strong>lucro líquido (valor recebido menos custo dos produtos)</strong> para hoje! O painel exibirá as estatísticas atualizadas centavo por centavo.
                  </p>
                </div>
              </div>

              {/* Status info showing current live net profit */}
              <div className="p-4 bg-slate-950/80 rounded-2xl border border-slate-850 flex items-center justify-between font-mono text-xs text-slate-400">
                <span className="text-slate-300">Lucro Líquido Atual:</span>
                <strong className={`font-bold transition-colors ${todayNetProfitLive > 0 ? 'text-emerald-400' : todayNetProfitLive < 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                  {todayNetProfitLive < 0
                    ? `- R$ ${Math.abs(todayNetProfitLive).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : `R$ ${todayNetProfitLive.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </strong>
              </div>

              <div className="space-y-4">
                {/* Meta Type Selection */}
                <div className="space-y-2">
                  <label className="block text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
                    Tipo de Meta
                  </label>
                  <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1 rounded-2xl border border-slate-850">
                    <button
                      type="button"
                      onClick={() => {
                        playAlertSound("info");
                        setTempGoalType("daily");
                      }}
                      className={`py-3 px-3 text-xs font-extrabold rounded-xl transition-all cursor-pointer ${
                        tempGoalType === "daily"
                          ? "bg-brand-magenta text-white shadow-lg shadow-brand-magenta/20"
                          : "text-slate-400 hover:text-white hover:bg-slate-900"
                      }`}
                    >
                      Meta Diária (Hoje)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playAlertSound("info");
                        setTempGoalType("overall");
                      }}
                      className={`py-3 px-3 text-xs font-extrabold rounded-xl transition-all cursor-pointer ${
                        tempGoalType === "overall"
                          ? "bg-brand-cyan text-brand-dark-navy shadow-lg shadow-brand-cyan/20"
                          : "text-slate-400 hover:text-white hover:bg-slate-900"
                      }`}
                    >
                      Meta Acumulada
                    </button>
                  </div>
                </div>

                {/* Preset value suggestions */}
                <div className="space-y-2">
                  <label className="block text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
                    Sugestões Rápidas:
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {["100", "300", "500", "1000"].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          playAlertSound("success");
                          setTempGoalValue(preset + ",00");
                        }}
                        className="py-1.5 bg-slate-950 hover:bg-slate-850 hover:text-white text-[11px] font-mono font-bold text-slate-400 border border-slate-850 rounded-lg transition-colors cursor-pointer"
                      >
                        R$ {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Meta value input */}
                <div className="space-y-1.5">
                  <label className="block text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
                    Definir Valor do Alvo (R$)
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-mono font-black text-lg">R$</span>
                    <input
                      type="text"
                      value={tempGoalValue}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^\d.,]/g, "");
                        setTempGoalValue(val);
                      }}
                      placeholder="Ex: 500,00"
                      className="w-full bg-slate-950 font-mono font-bold text-xl text-brand-cyan placeholder-slate-700 border border-slate-850 rounded-2xl py-4.5 pl-14 pr-4 outline-none focus:border-brand-magenta focus:ring-1 focus:ring-brand-magenta transition-all"
                      autoFocus
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3">
                <button
                  type="button"
                  onClick={handleSaveGoalPrompt}
                  className="w-full bg-gradient-to-r from-brand-magenta via-brand-magenta/90 to-brand-magenta text-white font-black text-sm rounded-2xl py-4 px-5 shadow-xl shadow-brand-magenta/10 hover:shadow-brand-magenta/30 flex items-center justify-center gap-2 cursor-pointer transition-all hover:-translate-y-0.5"
                >
                  <CheckCircle className="h-5 w-5" />
                  <span>Ativar Meta de Lucro</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playAlertSound("info");
                    setShowDailyGoalPrompt(false);
                    addToast("Meta não atualizada. Você pode configurar a qualquer hora pelo painel do caixa! 👍", "info");
                  }}
                  className="w-full bg-slate-850 hover:bg-slate-800 text-slate-300 font-extrabold text-sm rounded-2xl py-4 px-5 cursor-pointer transition-colors"
                >
                  Explorar Painel Primeiro
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Sequential Notification Queue — strictly ONE modal at a time */}
      <AnimatePresence>
        {(activeQueuedNotif === "today_deliveries" || showDeliveryDueOverlay) &&
          !showAutoClosePrompt &&
          !showDailyGoalPrompt &&
          activeQueuedNotif !== "overdue_pickups" &&
          todaysDeliveries.length > 0 && (
          <div
            className="fixed inset-0 bg-[#060711] z-[999995] flex items-center justify-center p-4 overflow-y-auto"
            style={{
              backgroundImage: `url(${resolveUserBackgroundUrl(currentUser?.id)})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat",
            }}
          >
            {/* Subtle atmospheric scrim */}
            <div className="fixed inset-0 bg-[#05060e]/40 pointer-events-none" />

            {/* Custom Interactive Floating Cargo Packages Shower */}
            {Array.from({ length: 15 }).map((_, idx) => {
              const delay = idx * 0.2;
              const duration = 6 + (idx % 4) * 2;
              const leftPos = (idx * 6.5) + "%";
              
              return (
                <motion.div
                  key={idx}
                  initial={{ y: "110vh", opacity: 0, rotate: 0 }}
                  animate={{ 
                    y: "-10vh", 
                    opacity: [0, 0.7, 0.7, 0],
                    rotate: [0, 90, 180, 270] 
                  }}
                  transition={{
                    duration: duration,
                    delay: delay,
                    repeat: Infinity,
                    ease: "easeInOut"
                  }}
                  className="absolute pointer-events-none text-brand-cyan/20 select-none z-0"
                  style={{ left: leftPos }}
                >
                  <Package className="h-10 w-10 stroke-[1.2]" />
                </motion.div>
              );
            })}

            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 50 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              transition={{ type: "spring", damping: 20 }}
              className="rounded-[34px] p-[1.5px] max-w-2xl w-full relative my-8 z-10 shadow-[0_0_52px_rgba(168,85,247,0.32),0_0_40px_rgba(249,115,22,0.24),0_26px_70px_rgba(0,0,0,0.82)]"
              style={{
                background:
                  "linear-gradient(135deg, rgba(168,85,247,0.95) 0%, rgba(236,72,153,0.85) 48%, rgba(249,115,22,0.95) 100%)",
              }}
            >
              <div
                className="rounded-[32.5px] p-8 md:p-10 space-y-8 relative overflow-hidden"
                style={{
                  background: "rgba(15, 16, 28, 0.78)",
                  backdropFilter: "blur(14px)",
                  WebkitBackdropFilter: "blur(14px)",
                }}
              >

              <button
                type="button"
                onClick={() => {
                  playAlertSound("info");
                  handleAcknowledgeQueuedNotif("today_deliveries");
                }}
                className="absolute right-5 top-5 text-slate-300 hover:text-white p-2.5 rounded-2xl hover:bg-white/10 transition-all cursor-pointer z-10"
                title={activeQueuePosition < activeQueueTotal ? "Avançar para próxima notificação" : "Fechar Alerta de Entrega"}
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex flex-col items-center text-center space-y-4">
                <div className="p-5 bg-gradient-to-br from-brand-cyan/25 to-brand-magenta/10 border border-brand-cyan/30 text-brand-cyan rounded-3xl shadow-inner relative group animate-bounce">
                  <Package className="h-14 w-14 text-brand-cyan drop-shadow-[0_0_15px_rgba(34,211,238,0.5)]" />
                  <Sparkles className="h-6 w-6 text-brand-magenta absolute -top-1.5 -right-1.5 animate-pulse" />
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <span className="text-[10px] uppercase font-mono tracking-widest px-3 py-1.5 bg-brand-cyan/10 text-brand-cyan rounded-full font-bold border border-brand-cyan/20">
                      📦 HOJE É DIA DE ENTREGAR!
                    </span>
                    {activeQueueTotal > 1 && (
                      <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-black uppercase">
                        Notificação {activeQueuePosition} de {activeQueueTotal}
                      </span>
                    )}
                  </div>
                  <h2 className="text-3xl font-black text-white uppercase tracking-tight mt-3 leading-none">
                    Entregas Agendadas Para Hoje!
                  </h2>
                  <p className="text-slate-400 text-xs max-w-md mx-auto mt-2 leading-relaxed">
                    Você possui clientes esperando pelo produto hoje! Prepare as mercadorias, acione o motoboy se necessário e atenda com excelência.
                  </p>
                </div>
              </div>

              {/* Delivery stats banner */}
              <div className="grid grid-cols-2 gap-4 bg-slate-950/80 p-4 rounded-2xl border border-slate-850 text-center font-mono">
                <div>
                  <span className="text-[9px] uppercase tracking-wider text-slate-500 block">Total Entregas</span>
                  <strong className="text-xl text-brand-cyan font-black block mt-1">{todaysDeliveries.length}</strong>
                </div>
                <div className="border-l border-slate-850">
                  <span className="text-[9px] uppercase tracking-wider text-slate-500 block">A Receber Total</span>
                  <strong className="text-xl text-emerald-400 font-black block mt-1">
                    R$ {todaysDeliveries.reduce((sum, d) => sum + d.balanceDue, 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </strong>
                </div>
              </div>

              {/* Delivery list scroller */}
              <div className="space-y-3.5 max-h-[260px] overflow-y-auto pr-1 customize-scrollbar font-sans text-left">
                <div className="text-[10px] text-slate-500 mb-2 italic flex items-center gap-1 justify-center leading-none">
                  <span className="text-brand-cyan select-none">💡</span>
                  <span>Toque em um cliente para mudar a entrega ou registrar o motivo.</span>
                </div>
                {(Array.isArray(todaysDeliveries) ? todaysDeliveries : []).map((sale) => (
                  <div 
                    key={sale.id}
                    onClick={() => setReschedulingSale(sale)}
                    className="p-4 bg-slate-950/40 hover:bg-slate-950/80 rounded-2xl border border-slate-850/60 hover:border-brand-cyan/45 hover:shadow-[0_0_15px_rgba(34,211,238,0.05)] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative group cursor-pointer text-left"
                    title="Clique para reagendar entrega ou registrar motivo"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-xs text-white uppercase tracking-wide group-hover:text-brand-cyan transition-colors">
                          {sale.clientName.toUpperCase()}
                        </span>
                        {sale.useMotoboy && (
                          <span className="text-[9px] font-mono uppercase bg-brand-cyan/10 text-brand-cyan px-2 py-0.5 rounded border border-brand-cyan/20 font-semibold leading-none">
                            Motoboy Ativo
                          </span>
                        )}
                        <span className="text-[9px] font-mono text-slate-500 group-hover:text-brand-cyan flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-all">
                          <Calendar className="h-2.5 w-2.5" />
                          <span>Alterar</span>
                        </span>
                      </div>
                      
                      <div className="text-[11px] text-slate-400 leading-relaxed font-medium truncate sm:max-w-xs md:max-w-md">
                        {(Array.isArray(sale.items) ? sale.items : []).map((it) => `${it.quantity}x ${it.description}`).join(", ")}
                      </div>

                      {sale.clientPhone && (
                        <div className="text-[10px] text-slate-550 font-mono flex items-center gap-1 leading-none">
                          <MapPin className="h-3 w-3 shrink-0 text-slate-500" />
                          <span>Telefone: {sale.clientPhone}</span>
                        </div>
                      )}

                      {sale.deliveryReason && (
                        <div className="text-[10px] text-amber-500 font-mono mt-1 flex items-center gap-1 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/15 w-fit leading-tight font-semibold">
                          <AlertTriangle className="h-3 w-3 shrink-0" />
                          <span>Motivo: {sale.deliveryReason}</span>
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0 flex sm:flex-col justify-between sm:justify-start items-center sm:items-end gap-1.5 border-t sm:border-0 border-slate-850/50 pt-2 sm:pt-0">
                      <span className="text-[9px] uppercase font-mono tracking-wider text-slate-550 sm:hidden">Pendente:</span>
                      <div>
                        {sale.balanceDue > 0 ? (
                          <div className="space-y-0.5">
                            <span className="text-[10px] font-mono text-amber-550 font-black block">SALDO RESTANTE</span>
                            <strong className="text-sm font-mono text-amber-400 font-bold block">
                              R$ {sale.balanceDue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                            </strong>
                          </div>
                        ) : (
                          <span className="inline-block text-[9px] font-mono uppercase bg-emerald-500/15 text-emerald-400 px-2 py-1 rounded border border-emerald-500/25 font-black leading-none">
                            TOTALMENTE PAGO
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    playAlertSound("success");
                    handleAcknowledgeQueuedNotif("today_deliveries");
                  }}
                  className="w-full bg-gradient-to-r from-brand-cyan to-brand-cyan/80 hover:from-brand-cyan hover:to-brand-cyan text-slate-950 font-black text-sm uppercase py-4.5 px-6 rounded-2xl shadow-xl shadow-brand-cyan/15 hover:shadow-brand-cyan/30 transition-all text-center cursor-pointer active:scale-95 animate-pulse"
                >
                  {activeQueuePosition < activeQueueTotal
                    ? "CIENTE / PRÓXIMA"
                    : "Bora Entregar Todos! 🚀"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playAlertSound("info");
                    handleAcknowledgeQueuedNotif("today_deliveries", () => {
                      openModuleInFullscreen("sale");
                    });
                  }}
                  className="w-full bg-slate-850 hover:bg-slate-800 text-slate-350 hover:text-white font-extrabold text-sm rounded-2xl py-4 px-5 cursor-pointer transition-colors"
                >
                  Ir Para o Painel de Vendas
                </button>
              </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Overdue Pickups Modal (strictly sequenced in queue, never overlaps) */}
      <AnimatePresence>
        {activeQueuedNotif === "overdue_pickups" && overduePickups.length > 0 && (
          <OverduePickupsModal
            entries={overduePickups}
            messageTemplate={company?.overduePickupAlertMessage}
            userId={currentUser?.id}
            queuePosition={activeQueuePosition}
            queueTotal={activeQueueTotal}
            onAcknowledge={() => {
              playAlertSound("info");
              handleAcknowledgeQueuedNotif("overdue_pickups");
            }}
            onOpenPending={() => {
              playAlertSound("info");
              handleAcknowledgeQueuedNotif("overdue_pickups", () => {
                setShowPendingModal(true);
              });
            }}
          />
        )}
      </AnimatePresence>

      {/* Magnificent Fully Animated Congratulations Full-Screen Overlay */}
      <AnimatePresence>
        {showCongratsOverlay && (
          <GoalCelebrationModal
            goalValue={goalType === "daily" ? todayEffectiveGoal : goalValue}
            achievedValue={goalType === "daily" ? todayNetProfitLive : totalNetProfitLive}
            soundEnabled={soundEnabled}
            onClose={() => {
              playAlertSound("success");
              setShowCongratsOverlay(false);
              addToast(
                "Excelente! Continue assim para bater marcas históricas de vendas!",
                "success"
              );
            }}
          />
        )}
      </AnimatePresence>

      {/* Dynamic Gemini Logistics AI Assistant Modal */}
      <AnimatePresence>
        {showLogisticsAiModal && (
          <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[999990] flex items-center justify-center p-2.5 md:p-4 overflow-y-auto">
            {/* Ambient Background Glows */}
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[350px] rounded-full bg-brand-cyan/10 blur-[130px] pointer-events-none" />
            <div className="absolute bottom-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[350px] rounded-full bg-brand-magenta/5 blur-[125px] pointer-events-none" />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: "spring", damping: 25, stiffness: 250 }}
              className="bg-slate-900 border border-slate-800 rounded-2xl max-w-5xl w-full p-3.5 md:p-6 space-y-4 md:space-y-6 relative shadow-2xl shadow-black/90 my-4 md:my-8 max-h-[92dvh] overflow-y-auto"
            >
              {/* Top aesthetics header bar */}
              <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-brand-cyan to-brand-magenta" />

              {/* Close Button */}
              <button
                type="button"
                onClick={() => {
                  playAlertSound("info");
                  setShowLogisticsAiModal(false);
                }}
                className="absolute right-4 top-4 text-slate-400 hover:text-white p-2.5 rounded-xl hover:bg-slate-800/80 transition-all cursor-pointer z-10"
                title="Fechar Auxiliar IA"
              >
                <X className="h-4.5 w-4.5" />
              </button>

              {/* Title Header block */}
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-brand-cyan/15 text-brand-cyan rounded-xl border border-brand-cyan/20 shrink-0">
                  <Package className="h-5 w-5 text-brand-cyan animate-pulse" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[9px] uppercase tracking-widest bg-brand-cyan/10 text-brand-cyan font-bold px-2 py-0.5 rounded border border-brand-cyan/15">
                      Controle Diário
                    </span>
                    <span className="text-[9px] uppercase tracking-widest bg-emerald-500/10 text-emerald-400 font-bold px-2 py-0.5 rounded border border-emerald-500/15 animate-pulse">
                      ENTREGAS AGENDADAS PARA HOJE!
                    </span>
                  </div>
                  <h3 className="text-base font-black text-slate-105 uppercase tracking-tight mt-1 leading-none">
                    Logística Diária de Entregas
                  </h3>
                </div>
              </div>

              {/* Main content layout (no sidebar) */}
              <div className="max-w-4xl mx-auto w-full space-y-6">
                
                {/* Performance stats bar */}
                <div className="grid grid-cols-2 gap-4 bg-slate-950 p-4 rounded-xl border border-slate-850 text-center font-mono animate-fade-in">
                  <div className="p-1">
                    <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold">Total Entregas</span>
                    <strong className="text-xl text-brand-cyan font-black block mt-1">{todaysDeliveries.length}</strong>
                  </div>
                  <div className="border-l border-slate-850 p-1">
                    <span className="text-[9px] uppercase tracking-wider text-slate-400 block font-bold">A Receber Total</span>
                    <strong className="text-xl text-emerald-400 font-black block mt-1">
                      R$ {todaysDeliveries.reduce((sum, d) => sum + d.balanceDue, 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>

                {/* Client card list or Celebration Screen */}
                <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1 customize-scrollbar text-left">
                  {todaysDeliveries.length > 0 ? (
                    <>
                      <div className="text-[10px] text-slate-500 mb-2 italic flex items-center gap-1 leading-none justify-start select-none">
                        <span className="text-brand-cyan select-none">💡</span>
                        <span>Use os botões de ação abaixo de cada cliente para reagendar a entrega ou registrar a baixa do saldo.</span>
                      </div>

                      {(Array.isArray(todaysDeliveries) ? todaysDeliveries : []).map((sale) => (
                        <div 
                          key={sale.id}
                          className="p-5 bg-slate-950/50 rounded-xl border border-slate-850/70 hover:border-brand-cyan/45 hover:shadow-[0_0_15px_rgba(34,211,238,0.03)] transition-all flex flex-col justify-between gap-4 relative group text-left animate-fade-in"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-extrabold text-sm text-white uppercase tracking-wide truncate group-hover:text-brand-cyan transition-colors">
                                  {sale.clientName.toUpperCase()}
                                </span>
                                {sale.useMotoboy && (
                                  <span className="text-[8px] font-mono uppercase bg-brand-cyan/15 text-brand-cyan px-1.5 py-0.5 rounded border border-brand-cyan/20 font-bold leading-none">
                                    Motoboy
                                  </span>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                {sale.balanceDue > 0 ? (
                                  <div className="space-y-0.5">
                                    <span className="text-[8px] font-mono text-slate-500 font-bold block uppercase tracking-wider">A Receber</span>
                                    <strong className="text-xs font-mono text-amber-400 font-black flex items-center gap-1">
                                      <Wallet className="h-3 w-3 text-amber-400/80" />
                                      R$ {sale.balanceDue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                                    </strong>
                                  </div>
                                ) : (
                                  <span className="inline-block text-[8px] font-mono uppercase bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/15 font-black leading-none">
                                    Totalmente Pago
                                  </span>
                                )}
                              </div>
                            </div>
                            
                            <div className="text-xs text-slate-350 leading-relaxed font-semibold">
                              {(Array.isArray(sale.items) ? sale.items : []).map((it) => `${it.quantity}x ${it.description}`).join(", ") || "Sem itens informados"}
                            </div>

                            <div className="flex items-center gap-x-4 gap-y-1 flex-wrap pt-1 text-[10px] text-slate-500 font-mono">
                              {sale.clientPhone && (
                                <div className="flex items-center gap-1 leading-none">
                                  <Phone className="h-3 w-3 shrink-0 text-brand-cyan" />
                                  <span>{sale.clientPhone}</span>
                                </div>
                              )}
                              <div className="flex items-center gap-1 leading-none">
                                <Calendar className="h-3.5 w-3.5 text-brand-magenta" />
                                <span>Data Limite: {sale.deliveryDate ? sale.deliveryDate.split("-").reverse().join("/") : "Sem data"}</span>
                              </div>
                            </div>

                            {sale.deliveryReason && (
                              <div className="text-[10px] text-amber-500 font-mono mt-2 flex items-center gap-1 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/15 w-fit leading-tight font-semibold">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                <span>Motivo: {sale.deliveryReason}</span>
                              </div>
                            )}
                          </div>

                          {/* Action Row */}
                          <div className="border-t border-slate-900/60 pt-3 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReschedulingSale(sale);
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white rounded-lg text-[10px] font-black uppercase tracking-wider transition-all border border-slate-800 hover:border-slate-700 cursor-pointer active:scale-95"
                            >
                              <Calendar className="h-3.5 w-3.5 text-brand-cyan" />
                              <span>Reagendar</span>
                            </button>

                            {(() => {
                              const rawPhone = String(sale.clientPhone || "").replace(/\D/g, "");
                              if (rawPhone.length < 10) return null;
                              const waPhone = rawPhone.startsWith("55") ? rawPhone : `55${rawPhone}`;
                              const itemsSummary = (Array.isArray(sale.items) ? sale.items : [])
                                .map((it) => `${it.quantity}x ${it.description}`)
                                .join(", ") || "seu pedido";
                              const waText = formatNotificationTemplate(
                                company?.todayDeliveryAlertMessage?.trim() || DEFAULT_TODAY_DELIVERY_MESSAGE,
                                {
                                  cliente: sale.clientName || "Cliente",
                                  itens: itemsSummary,
                                  valor_restante: Number(sale.balanceDue || 0),
                                }
                              );
                              return (
                                <a
                                  href={`https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(waText)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all border border-emerald-400/35 cursor-pointer"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                  <span>Avisar Whats</span>
                                </a>
                              );
                            })()}

                            {sale.balanceDue > 0 ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleLogisticsQuickBaja(sale);
                                }}
                                className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-md shadow-emerald-500/10 hover:shadow-emerald-500/25 transition-all cursor-pointer active:scale-95"
                              >
                                <CheckCircle className="h-3.5 w-3.5" />
                                <span>Dar Baixa e Entregar (Receber R$ {sale.balanceDue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
                              </button>
                            ) : (
                              !sale.materialEntregue && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleConfirmDeliveryOnly(sale);
                                  }}
                                  className="flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-brand-cyan to-blue-500 hover:from-cyan-400 hover:to-blue-400 text-slate-950 rounded-lg text-[10px] font-black uppercase tracking-wider shadow-md shadow-cyan-500/10 hover:shadow-cyan-500/25 transition-all cursor-pointer active:scale-95"
                                >
                                  <CheckCircle className="h-3.5 w-3.5" />
                                  <span>Confirmar Entrega do Material</span>
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      ))}
                    </>
                  ) : (
                    <motion.div
                      initial={{ scale: 0.95, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", duration: 0.6 }}
                      className="flex flex-col items-center justify-center text-center p-8 md:p-12 bg-gradient-to-br from-slate-900/60 to-slate-950 border border-emerald-500/30 rounded-3xl space-y-6 max-w-lg mx-auto shadow-2xl relative overflow-hidden my-4"
                    >
                      {/* Festive Floating Particles / Confetti effect */}
                      <div className="absolute inset-0 pointer-events-none overflow-hidden select-none">
                        {Array.from({ length: 12 }).map((_, idx) => (
                          <motion.div
                            key={idx}
                            initial={{ y: 220, x: Math.random() * 400 - 200, opacity: 1, scale: Math.random() * 0.6 + 0.6 }}
                            animate={{
                              y: -100,
                              x: Math.random() * 400 - 200,
                              opacity: [1, 1, 0],
                              rotate: [0, 360],
                            }}
                            transition={{
                              duration: 2.5 + Math.random() * 2,
                              repeat: Infinity,
                              delay: idx * 0.15,
                              ease: "easeOut",
                            }}
                            className="absolute text-brand-cyan text-sm"
                            style={{ bottom: "10px", left: "50%" }}
                          >
                            {["🎉", "✨", "🔥", "🏆", "📦", "👏", "👑", "🚀"][idx % 8]}
                          </motion.div>
                        ))}
                      </div>

                      {/* Big Trophy/Medal icon with pulsing and rotating glow */}
                      <div className="relative">
                        <div className="absolute inset-0 rounded-full bg-emerald-500/20 blur-xl animate-pulse" />
                        <motion.div
                          animate={{ 
                            scale: [1, 1.1, 1],
                            rotate: [0, 5, -5, 0]
                          }}
                          transition={{
                            duration: 3,
                            repeat: Infinity,
                            ease: "easeInOut"
                          }}
                          className="p-6 bg-gradient-to-br from-emerald-500/25 to-teal-500/10 border border-emerald-500/30 text-emerald-400 rounded-full relative z-10"
                        >
                          <Trophy className="h-14 w-14 drop-shadow-[0_0_15px_rgba(16,185,129,0.4)]" />
                        </motion.div>
                      </div>

                      <div className="space-y-2 relative z-10">
                        <span className="text-[10px] uppercase font-mono tracking-widest px-3 py-1.5 bg-emerald-500/15 text-emerald-400 rounded-full font-black border border-emerald-500/25 block w-fit mx-auto">
                          🌟 TUDO ENTREGUE!
                        </span>
                        <h3 className="text-2xl md:text-3xl font-black text-white uppercase tracking-tight">
                          Parabéns! Você entregou tudo! 🚀
                        </h3>
                        <p className="text-slate-400 text-xs md:text-sm leading-relaxed max-w-sm mx-auto">
                          Todos os produtos agendados para hoje foram entregues e todos os saldos devedores foram baixados! Bom trabalho!
                        </p>
                      </div>

                      {/* Close button inside that also closes the modal */}
                      <button
                        type="button"
                        onClick={() => setShowLogisticsAiModal(false)}
                        className="px-6 py-3 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/30 transition-all cursor-pointer relative z-10 active:scale-95"
                      >
                        Maravilha! Fechar Painel
                      </button>
                    </motion.div>
                  )}
                </div>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Rescheduling Delivery Modal with Motive Option */}
      <AnimatePresence>
        {reschedulingSale && (
          <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[999999] flex items-center justify-center p-2.5 md:p-4 overflow-y-auto">
            {/* Ambient Background Glows */}
            <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[300px] rounded-full bg-brand-cyan/10 blur-[120px] pointer-events-none" />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: "spring", damping: 25, stiffness: 250 }}
              className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-4 md:p-6 space-y-4 md:space-y-5 relative shadow-2xl shadow-black/90 max-h-[92dvh] overflow-y-auto text-left"
            >
              {/* Close Button */}
              <button
                type="button"
                onClick={() => setReschedulingSale(null)}
                className="absolute right-4 top-4 text-slate-400 hover:text-white p-2 rounded-xl hover:bg-slate-800/80 transition-all cursor-pointer z-10"
              >
                <X className="h-4.5 w-4.5" />
              </button>

              {/* Header */}
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-brand-cyan/15 text-brand-cyan rounded-xl border border-brand-cyan/25">
                  <Calendar className="h-5 w-5" />
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-widest bg-brand-cyan/10 text-brand-cyan font-bold px-2 py-0.5 rounded border border-brand-cyan/15">
                    Modificar Logística
                  </span>
                  <h3 className="text-base font-black text-white uppercase tracking-tight mt-1 leading-none">
                    Alterar Data e Motivo
                  </h3>
                </div>
              </div>

              {/* Client Info InfoBox */}
              <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-850/80 space-y-1 font-sans">
                <div className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Cliente</div>
                <div className="text-sm font-extrabold text-white uppercase leading-none">{reschedulingSale.clientName}</div>
                <div className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                  {(Array.isArray(reschedulingSale.items) ? reschedulingSale.items : []).map((it) => `${it.quantity}x ${it.description}`).join(", ") || "Sem itens"}
                </div>
              </div>

              {/* Form Controls */}
              <div className="space-y-4 font-sans">
                {/* Delivery Date */}
                <div className="space-y-1.5 text-left">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-350 block">
                    Nova Data de Entrega
                  </label>
                  <input
                    type="date"
                    value={newDeliveryDate}
                    onChange={(e) => setNewDeliveryDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-805 rounded-xl py-2.5 px-3.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-brand-cyan/60 transition-colors font-mono"
                  />
                </div>

                {/* Motive Reason */}
                <div className="space-y-1.5 text-left">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-350 block">
                    Motivo do Reagendamento / Observação
                  </label>
                  <textarea
                    value={newDeliveryReason}
                    onChange={(e) => setNewDeliveryReason(e.target.value)}
                    placeholder="Ex: A pedido do cliente: prefere receber na parte da tarde."
                    rows={3}
                    className="w-full bg-slate-950 border border-slate-805 rounded-xl py-2.5 px-3.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-brand-cyan/60 transition-colors font-sans resize-none"
                  />

                  {/* Predefined badges helper */}
                  <div className="space-y-1 pt-1 text-left">
                    <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider block">Sugestões de Motivos:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        "A pedido do cliente",
                        "Atraso na confecção",
                        "Problemas logísticos / motoboy",
                        "Aguardando pagamento",
                        "Falta de matéria-prima"
                      ].map((sug) => (
                        <button
                          key={sug}
                          type="button"
                          onClick={() => setNewDeliveryReason(sug)}
                          className="text-[9px] font-semibold text-slate-400 hover:text-white bg-slate-950 hover:bg-slate-850 px-2.5 py-1 rounded-md border border-slate-805 transition-colors cursor-pointer"
                        >
                          {sug}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 md:gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setReschedulingSale(null)}
                  className="w-full md:w-1/2 py-2.5 px-4 bg-slate-950 hover:bg-slate-850 hover:text-white text-slate-400 text-xs uppercase font-black tracking-wider rounded-xl border border-slate-805 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReschedule}
                  className="w-full md:w-1/2 py-2.5 px-4 bg-gradient-to-r from-brand-cyan to-teal-500 hover:from-brand-cyan hover:to-teal-400 text-slate-950 text-xs uppercase font-black tracking-wider rounded-xl shadow-lg shadow-brand-cyan/15 transition-all cursor-pointer hover:shadow-brand-cyan/25"
                >
                  Salvar Reagendamento
                </button>
              </div>

            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Floating High-Importance Notification Container */}
      <AnimatePresence>
        {highPriorityNotification && (
          <motion.div
            initial={{ opacity: 0, y: -100, scale: 0.9, x: "-50%" }}
            animate={{ opacity: 1, y: 0, scale: 1, x: "-50%" }}
            exit={{ opacity: 0, y: -40, scale: 0.9, x: "-50%" }}
            className="fixed top-4 md:top-6 left-1/2 z-[9999] w-[calc(100vw-1.5rem)] md:w-full max-w-md bg-slate-900/95 border-2 border-brand-cyan/80 shadow-2xl shadow-brand-cyan/20 rounded-2xl p-3.5 md:p-4 backdrop-blur-md text-left font-sans"
            style={{ position: "fixed", left: "50%" }}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-emerald-500/15 border border-emerald-500/40 text-emerald-400 rounded-xl animate-pulse">
                <DollarSign className="h-6 w-6 text-emerald-400" />
              </div>
              <div className="flex-grow min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-mono tracking-widest text-brand-cyan font-black flex items-center gap-1.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-ping" />
                    NOTIFICAÇÃO ALTA IMPORTÂNCIA
                  </span>
                  <button 
                    onClick={() => setHighPriorityNotification(null)}
                    className="text-slate-500 hover:text-slate-350 p-1 cursor-pointer rounded-lg hover:bg-slate-800 transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <h4 className="text-sm font-black text-white mt-1 uppercase tracking-wide">
                  {highPriorityNotification.title}
                </h4>
                <div className="mt-2 text-[11px] text-slate-300 bg-slate-950/80 border border-slate-850 rounded-xl p-3 space-y-1.5 font-sans leading-relaxed">
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Cliente:</span>
                    <span className="font-extrabold text-slate-100 truncate max-w-[200px]">{highPriorityNotification.clientName.toUpperCase()}</span>
                  </div>
                  <div className="flex justify-between items-center text-sm">
                    <span className="text-slate-500 font-medium text-[11px]">Valor Total:</span>
                    <span className="font-mono font-black text-brand-cyan">
                      R$ {highPriorityNotification.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-[10px] pt-1.5 border-t border-slate-900 mt-1.5">
                    <span className="text-slate-500 font-medium">Forma de Pagamento:</span>
                    <span className="font-black uppercase text-brand-magenta py-0.5 px-2 bg-brand-magenta/15 rounded-md text-[9px] border border-brand-magenta/20">
                      {highPriorityNotification.paymentMethod}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Neon Glassmorphism Toast Notification Stack */}
      <GlobalToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* 🔔 PERSISTENT RINGING REMINDERS OVERLAY (Sound alarm keeps looping until accepted) - ONLY IF LOGGED IN */}
      <AnimatePresence>
        {currentUser && ringingReminders.length > 0 && (
          <div className="fixed inset-0 z-[10000] flex items-center justify-center p-2.5 md:p-4 bg-slate-950/90 backdrop-blur-lg">
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 30 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 30 }}
              className="relative w-full max-w-3xl max-h-[92dvh] overflow-y-auto bg-gradient-to-b from-slate-900 via-slate-950 to-slate-900 border-4 border-brand-magenta rounded-2xl md:rounded-3xl p-4 md:p-8 shadow-[0_0_60px_rgba(219,39,119,0.35)] font-sans animate-pulse-slow"
            >
              {/* Animated decorative glow beams */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-brand-magenta via-rose-500 to-brand-magenta shadow-lg animate-pulse" />
              <div className="absolute -top-12 -right-12 w-48 h-48 bg-brand-magenta/10 rounded-full blur-3xl pointer-events-none animate-pulse" />
              <div className="absolute -bottom-12 -left-12 w-48 h-48 bg-brand-cyan/5 rounded-full blur-3xl pointer-events-none" />
              
              <div className="flex flex-col items-center text-center space-y-5">
                {/* Urgent notification banner header */}
                <div className="w-full bg-red-950/40 border-2 border-red-500/30 text-red-400 py-3 px-4 rounded-2xl flex items-center gap-2.5 justify-center">
                  <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 animate-bounce" />
                  <span className="text-xs sm:text-sm font-black tracking-widest uppercase text-center font-mono">
                    ⚠️ ALERTA DE LEMBRETE IMPORTANTE ATIVO ⚠️
                  </span>
                  <AlertTriangle className="h-5 w-5 text-red-500 shrink-0 animate-bounce" />
                </div>

                {/* Megaphone/Alarm vibrating bell */}
                <div className="relative my-1">
                  <div className="absolute inset-0 bg-brand-magenta/40 rounded-full blur-2xl animate-ping" style={{ animationDuration: "1.5s" }} />
                  <div className="relative p-6 bg-brand-magenta/20 border-2 border-brand-magenta rounded-full text-brand-magenta flex items-center justify-center animate-bounce">
                    <Bell className="h-14 w-14 text-brand-magenta" />
                  </div>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xl sm:text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-white via-slate-150 to-rose-400 uppercase tracking-wider">
                    🔔 LEMBRETE ATIVO DO SISTEMA
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-lg mx-auto">
                    Este lembrete exige sua atenção imediata. O alerta continuará na tela e o alarme sonoro continuará tocando até você confirmar cada item abaixo!
                  </p>
                </div>

                {/* Reminders List inside modal */}
                <div className="w-full max-h-[260px] overflow-y-auto space-y-3 bg-slate-950/90 p-4 rounded-2xl border-2 border-slate-900 custom-scrollbar text-left mt-2">
                  {(Array.isArray(ringingReminders) ? ringingReminders : []).map((rem) => (
                    <div key={rem.id} className="p-4 bg-slate-900/90 border border-slate-800 hover:border-brand-magenta/45 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 transition-all hover:bg-slate-900 shadow-md">
                      <div className="flex gap-3.5 items-center min-w-0">
                        <div className="p-2.5 bg-brand-magenta/15 border border-brand-magenta/30 rounded-lg text-brand-magenta shrink-0 animate-pulse">
                          <Clock className="w-5 h-5 text-brand-magenta" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-base sm:text-lg font-black text-white uppercase tracking-wide block leading-snug">
                            {rem.title}
                          </span>
                          <span className="text-[11px] font-mono text-slate-400 block mt-1">
                            {rem.isAllDay ? "🌅 Lembrete para o Dia Todo" : `⏰ Horário Agendado: ${rem.time}`}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAcceptRingingReminder(rem.id)}
                        className="w-full sm:w-auto px-4.5 py-2.5 text-xs font-black text-slate-950 bg-brand-cyan hover:bg-white rounded-xl cursor-pointer transition-all uppercase tracking-wider shadow-md hover:scale-[1.03] self-stretch sm:self-center"
                      >
                        Confirmar Lembrete
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-3 w-full pt-2">
                  {ringingReminders.length > 1 && (
                    <button
                      type="button"
                      onClick={handleAcceptAllRingingReminders}
                      className="flex-1 py-3.5 bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-2xl text-xs font-bold text-slate-300 transition-all cursor-pointer uppercase tracking-wider hover:text-white"
                    >
                      Confirmar Todos ({ringingReminders.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (ringingReminders.length === 1) {
                        handleAcceptRingingReminder(ringingReminders[0].id);
                      } else {
                        handleAcceptAllRingingReminders();
                      }
                    }}
                    className="flex-1 py-4 bg-gradient-to-r from-brand-magenta via-rose-500 to-pink-600 hover:from-brand-magenta hover:to-pink-500 text-white rounded-2xl text-xs font-extrabold uppercase tracking-widest shadow-lg shadow-brand-magenta/30 transition-all cursor-pointer hover:scale-[1.02]"
                  >
                    Entendido / Dispensar Tudo
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 🌅 NOTIFICAÇÃO FESTIVA E AGRADÁVEL DE FECHAMENTO DE CAIXA / FIM DE EXPEDIENTE */}
      <AnimatePresence>
        {currentUser &&
          showAutoClosePrompt &&
          (isTestingAutoClose ||
            (company?.cashClosingReminderEnabled === true &&
              isRegisterOpenForToday &&
              Boolean(cashRegister?.currentSession && isCashSessionActiveOrOpen(cashRegister.currentSession)))) && (() => {
          const hasOpenSession = Boolean(
            isRegisterOpenForToday &&
            cashRegister?.currentSession &&
            isCashSessionActiveOrOpen(cashRegister.currentSession)
          );
          const session = cashRegister?.currentSession || {
            id: "preview-sessao",
            status: "aberto" as const,
            dataAbertura: new Date().toISOString(),
            operador: currentUser?.name || "Operador Atual",
            valorAbertura: 0
          };

          const effectiveDailyGoalModal =
            todayEffectiveGoal > 0 ? todayEffectiveGoal : (goalType === "daily" ? goalValue : 0);
          const isDailyGoalMet =
            effectiveDailyGoalModal > 0 && todayNetProfitLive >= effectiveDailyGoalModal;

          const closingTitle = isDailyGoalMet
            ? "Parabéns! Missão Cumprida, Bora pra Próxima!"
            : "Ah, que pena! Hoje não conseguimos bater a meta";

          const closingMessage = isDailyGoalMet
            ? "Excelente dia de trabalho! Você atingiu a meta do dia. Deseja realizar o fechamento do caixa e salvar seus relatórios agora?"
            : "Mas não desanime, amanhã é um novo dia e teremos novas oportunidades! Deseja realizar o fechamento do caixa e salvar seus relatórios antes de encerrar?";

          const closingHour =
            (isTestingAutoClose && testAutoClosePreview?.time?.trim()) ||
            company?.cashClosingReminderTime ||
            company?.closingTime ||
            "18:00";

          const floatingParticles = [
            { left: "10%", delay: 0, duration: 3.4, color: "bg-fuchsia-400", size: "w-2 h-2" },
            { left: "22%", delay: 0.4, duration: 3.9, color: "bg-cyan-400", size: "w-1.5 h-3" },
            { left: "34%", delay: 0.9, duration: 3.2, color: "bg-pink-400", size: "w-2 h-2" },
            { left: "48%", delay: 0.2, duration: 4.1, color: "bg-amber-300", size: "w-2.5 h-1.5" },
            { left: "62%", delay: 0.7, duration: 3.5, color: "bg-teal-400", size: "w-1.5 h-2.5" },
            { left: "76%", delay: 0.1, duration: 3.8, color: "bg-fuchsia-300", size: "w-2 h-2" },
            { left: "88%", delay: 0.5, duration: 3.3, color: "bg-cyan-300", size: "w-2 h-1.5" },
          ];

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="fixed inset-0 z-[10000] flex items-center justify-center p-2.5 md:p-4 bg-[#02040a]/90 backdrop-blur-md overflow-hidden"
            >
              {/* Soft neon magenta & cyan/teal ambient radial aura behind modal */}
              <motion.div
                aria-hidden="true"
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: [1, 1.08, 1], opacity: [0.32, 0.52, 0.32] }}
                transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                className="pointer-events-none absolute w-[460px] h-[460px] rounded-full bg-gradient-to-b from-fuchsia-500/28 via-pink-500/18 to-teal-400/28 blur-3xl"
              />

              {/* Subtle animated confetti particles */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                {floatingParticles.map((p, idx) => (
                  <motion.span
                    key={idx}
                    style={{ left: p.left }}
                    initial={{ y: "-8%", opacity: 0, rotate: 0 }}
                    animate={{
                      y: ["-8%", "108%"],
                      opacity: [0, 0.9, 0.9, 0],
                      rotate: [0, idx % 2 === 0 ? 220 : -220],
                      x: [0, idx % 2 === 0 ? 18 : -18, 0],
                    }}
                    transition={{
                      duration: p.duration,
                      delay: p.delay,
                      repeat: Infinity,
                      ease: "linear",
                    }}
                    className={`absolute top-0 rounded-sm ${p.color} ${p.size} shadow-sm`}
                  />
                ))}
              </div>

              {/* Outer Neon Gradient Border (Magenta/Pink top -> Cyan/Teal bottom) */}
              <motion.div
                initial={{ scale: 0.84, opacity: 0, y: 28 }}
                animate={{ scale: 1, opacity: 1, y: 0 }}
                exit={{ scale: 0.9, opacity: 0, y: 18 }}
                transition={{ type: "spring", damping: 20, stiffness: 280 }}
                className="relative w-full max-w-md max-h-[92dvh] rounded-2xl md:rounded-3xl p-[2px] bg-gradient-to-b from-fuchsia-500 via-pink-500/80 to-teal-400 shadow-[0_0_55px_rgba(236,72,153,0.34),0_0_45px_rgba(45,212,191,0.24)]"
              >
                <div className="relative w-full max-h-[calc(92dvh-4px)] overflow-y-auto bg-gradient-to-b from-[#080c1c] via-[#040712] to-[#02040b] rounded-[14px] md:rounded-[22px] p-4 md:p-7 font-sans">
                  {/* Decorative glowing gradient top bar */}
                  <div className="pointer-events-none absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-fuchsia-500 via-pink-400 to-teal-400" />

                  {/* Close 'X' in corner */}
                  <button
                    type="button"
                    onClick={handleAutoCloseDismiss}
                    className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full bg-slate-900/80 hover:bg-slate-800 border border-white/10 transition-colors cursor-pointer z-10"
                    title="Fechar lembrete"
                  >
                    <X className="h-4 w-4" />
                  </button>

                  <div className="flex flex-col items-center text-center space-y-4">
                    {/* Animated End-of-Shift Icon Cluster */}
                    <div className="relative pt-1">
                      <motion.div
                        animate={{ scale: [1, 1.18, 1], opacity: [0.45, 0.8, 0.45] }}
                        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                        className="absolute -inset-2 rounded-3xl bg-gradient-to-tr from-fuchsia-500/35 via-pink-500/25 to-teal-400/30 blur-lg"
                      />
                      <motion.div
                        animate={{ y: [0, -5, 0], rotate: [0, -3, 3, 0] }}
                        transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
                        className="relative p-4 bg-gradient-to-br from-fuchsia-500/20 via-[#0d1226] to-teal-400/20 border border-pink-400/45 rounded-2xl text-pink-300 flex items-center justify-center shadow-[0_0_25px_rgba(236,72,153,0.3)]"
                      >
                        {isDailyGoalMet ? (
                          <Sunset className="h-10 w-10 text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.65)]" />
                        ) : (
                          <Sunset className="h-10 w-10 text-pink-300 drop-shadow-[0_0_10px_rgba(244,114,182,0.65)]" />
                        )}
                      </motion.div>

                      <motion.div
                        animate={{ rotate: [-12, 14, -12], scale: [1, 1.15, 1] }}
                        transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                        className="absolute -top-1.5 -right-2 p-1.5 bg-gradient-to-br from-pink-500 to-purple-500 text-white rounded-full shadow-lg shadow-pink-500/40"
                      >
                        <PartyPopper className="h-3.5 w-3.5" />
                      </motion.div>

                      <motion.div
                        animate={{ scale: [0.9, 1.25, 0.9], opacity: [0.7, 1, 0.7] }}
                        transition={{ duration: 1.6, delay: 0.4, repeat: Infinity, ease: "easeInOut" }}
                        className="absolute -bottom-1 -left-2 p-1.5 bg-gradient-to-br from-cyan-400 to-teal-400 text-slate-950 rounded-full shadow-lg shadow-cyan-500/40"
                      >
                        <Sparkles className="h-3 w-3" />
                      </motion.div>
                    </div>

                    {/* Title & subtitle */}
                    <div className="space-y-2.5 px-1 w-full">
                      {/* Cheerful Melody Control Bar */}
                      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-fuchsia-500/15 via-[#0a1024] to-teal-400/15 border border-pink-400/30 text-slate-200 text-xs shadow-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <motion.div
                            animate={closingAlarmMuted ? {} : { rotate: [-10, 10, -10], scale: [1, 1.12, 1] }}
                            transition={{ duration: 0.9, repeat: Infinity, ease: "easeInOut" }}
                            className="shrink-0"
                          >
                            {closingAlarmMuted ? (
                              <VolumeX className="h-4 w-4 text-slate-400" />
                            ) : (
                              <Music className="h-4 w-4 text-pink-300" />
                            )}
                          </motion.div>
                          <span className="font-extrabold uppercase tracking-wide text-[10.5px] truncate">
                            {closingAlarmMuted ? "Música Silenciada" : "Música Alegre Tocando"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setClosingAlarmMuted((prev) => !prev)}
                          className="px-2.5 py-1 rounded-lg bg-fuchsia-500/20 hover:bg-fuchsia-500/35 border border-pink-400/35 text-pink-100 text-[10px] font-bold uppercase transition-all cursor-pointer shrink-0 flex items-center gap-1"
                          title={closingAlarmMuted ? "Reativar música alegre" : "Silenciar música"}
                        >
                          {closingAlarmMuted ? (
                            <>
                              <Volume2 className="h-3 w-3" />
                              Reativar
                            </>
                          ) : (
                            <>
                              <VolumeX className="h-3 w-3" />
                              Silenciar
                            </>
                          )}
                        </button>
                      </div>

                      {/* Selo superior "FIM DE EXPEDIENTE" com contorno dourado/âmbar */}
                      <div className="flex items-center justify-center gap-2 flex-wrap pt-0.5">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-400/75 text-amber-300 text-[11px] font-bold uppercase tracking-wider shadow-[0_0_14px_rgba(245,158,11,0.22)]">
                          <Clock className="h-3 w-3 text-amber-300" />
                          Fim de Expediente • {closingHour}
                        </span>
                        {isTestingAutoClose && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-teal-500/15 border border-teal-400/50 text-teal-300 text-[10px] font-bold uppercase tracking-wider">
                            <Sparkles className="h-3 w-3" />
                            Modo Teste
                          </span>
                        )}
                      </div>

                      <h3 className={`text-lg font-black tracking-tight bg-clip-text text-transparent ${
                        isDailyGoalMet
                          ? "bg-gradient-to-r from-amber-200 via-white to-teal-200"
                          : "bg-gradient-to-r from-pink-200 via-white to-cyan-200"
                      }`}>
                        {closingTitle}
                      </h3>

                      <p className="text-xs text-slate-200/95 leading-relaxed bg-gradient-to-br from-fuchsia-500/10 via-[#040816]/90 to-teal-400/10 p-3.5 rounded-xl border border-pink-400/25 text-left shadow-inner">
                        {closingMessage}
                      </p>
                    </div>

                    {/* Summary Card of Current Register Session */}
                    <div className="w-full bg-[#040713]/95 p-3.5 rounded-2xl border border-cyan-400/20 text-left space-y-2 text-xs">
                      <div className="flex justify-between items-center text-slate-400">
                        <span className="flex items-center gap-1.5">
                          <UserCheck className="h-3.5 w-3.5 text-pink-400/85" />
                          Operador Responsável
                        </span>
                        <strong className="text-slate-100 font-semibold">{session.operador || "Não Informado"}</strong>
                      </div>
                      <div className="flex justify-between items-center text-slate-400 border-t border-white/10 pt-2">
                        <span className="flex items-center gap-1.5">
                          <Wallet className="h-3.5 w-3.5 text-teal-400/85" />
                          {hasOpenSession ? "Fundo Inicial de Troco" : "Status do Caixa"}
                        </span>
                        {hasOpenSession ? (
                          <span className="text-teal-300 font-mono font-bold">
                            R$ {Number(session.valorAbertura || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span className="text-cyan-300 font-semibold text-[11px]">
                            Pronto para conferência
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-col gap-2 w-full pt-1">
                      <button
                        type="button"
                        onClick={handleOpenCashRegisterFromReminder}
                        className="w-full py-3 bg-gradient-to-r from-pink-500 via-fuchsia-500 to-purple-600 hover:from-pink-400 hover:via-fuchsia-400 hover:to-purple-500 text-white rounded-xl text-xs font-black transition-all cursor-pointer shadow-[0_8px_28px_rgba(236,72,153,0.4)] active:scale-[0.98] flex items-center justify-center gap-2 uppercase tracking-wide"
                      >
                        <Wallet className="h-4 w-4" />
                        Conferir e Fechar Caixa Agora
                      </button>

                      {hasOpenSession && (
                        <button
                          type="button"
                          onClick={handleAutoCloseConfirm}
                          className="w-full py-2.5 bg-[#090e20]/90 hover:bg-[#101733] text-amber-300 rounded-xl text-xs font-bold transition-all cursor-pointer border border-amber-400/75 hover:border-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.16)] active:scale-[0.98] flex items-center justify-center gap-2"
                          title="Fechar automaticamente utilizando os totais calculados pelo sistema"
                        >
                          <Trophy className="h-3.5 w-3.5 text-amber-400" />
                          Fechamento Rápido com Valores do Sistema
                        </button>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={handleAutoCloseSnooze}
                          className="py-2.5 px-3 bg-[#080d1d] hover:bg-[#0f1730] text-slate-300 rounded-xl text-[11px] font-semibold transition-all cursor-pointer border border-white/10 active:scale-[0.98] flex items-center justify-center gap-1.5"
                        >
                          <Clock className="h-3.5 w-3.5 text-amber-400" />
                          Lembrar em 15 min
                        </button>
                        <button
                          type="button"
                          onClick={handleAutoCloseDismiss}
                          className="py-2.5 px-3 bg-[#080d1d] hover:bg-[#0f1730] text-slate-300 hover:text-white rounded-xl text-[11px] font-semibold transition-all cursor-pointer border border-white/10 active:scale-[0.98] flex items-center justify-center gap-1.5"
                        >
                          <Moon className="h-3.5 w-3.5 text-teal-400" />
                          {isTestingAutoClose ? "Fechar Teste" : "Manter Aberto"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      <AdminUnlockModal
        isOpen={adminUnlockOpen}
        onClose={() => {
          setAdminUnlockOpen(false);
          setAdminUnlockSuccessCallback(null);
        }}
        onSuccess={handleAdminUnlockSuccess}
        currentUser={currentUser}
        message={adminUnlockMessage}
      />

      {/* Synchronized Cash Register Session Opener/Closer Dialog Modal */}
      <CashRegisterModal
        isOpen={showCashRegisterModal}
        onClose={() => {
          setShowCashRegisterModal(false);
          setExitCashCheckMode(false);
        }}
        cashRegister={cashRegister}
        sales={sales}
        expenses={expenses}
        activeOperatorName={currentUser?.name || ""}
        onOpenRegister={async (valorAbertura, operador) => {
          const wasStandby = isStandbyActive;
          await handleOpenRegister(valorAbertura, operador);
          if (wasStandby && !isFullscreenModuleOpen) {
            openModuleInFullscreen(defaultSaleTab, "standby");
          }
        }}
        onCloseRegister={handleCloseRegister}
        currentUser={currentUser}
        adminUnlocked={adminUnlocked}
        isCashRegisterOpen={isRegisterOpenForToday}
        onRefreshRegister={handleRefreshRegisterStable}
        exitFlowActive={isExitCashCheckActive}
        onShiftSwitchLogout={() => {
          setShowCashRegisterModal(false);
          setExitCashCheckMode(false);
          executeActualLogout();
        }}
      />

      {/* Weekday goal indicator checklist overview dashboard */}
      <WeeklyGoalModal
        isOpen={showWeeklyGoalModal}
        onClose={() => setShowWeeklyGoalModal(false)}
        sales={sales}
        expenses={expenses}
        dailyMetaGoal={dailyMetaGoal}
        customWeekdayGoals={customWeekdayGoals}
        setCustomWeekdayGoals={setCustomWeekdayGoals}
      />

      {/* 💾 NOTIFICAÇÃO DE BACKUP AUTOMÁTICO DIÁRIO (FIM DE DIA) */}
      <AnimatePresence>
        {currentUser && showDailyBackupPrompt && (
          <div className="fixed inset-0 z-[10001] flex items-center justify-center p-2.5 md:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in">
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 15 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 border border-emerald-500/40 rounded-2xl md:rounded-3xl p-4 md:p-7 shadow-2xl shadow-emerald-950/30 font-sans"
            >
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-emerald-400 via-brand-cyan to-emerald-500" />
              <button
                type="button"
                onClick={handleDailyBackupDismissToday}
                className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white rounded-full bg-slate-800/40 hover:bg-slate-800 transition-colors cursor-pointer"
                title="Fechar notificação"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex flex-col items-center text-center space-y-4">
                <div className="p-4 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl text-emerald-400 shadow-lg">
                  <Database className="h-9 w-9" />
                </div>

                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                    <Clock className="h-3 w-3" />
                    Backup Automático Diário • Fim do Dia
                  </div>
                  <h3 className="text-lg font-extrabold text-white tracking-tight">
                    {dailyBackupPromptMode === "local_saved"
                      ? "Cópia Diária Salva Localmente!"
                      : "Proteja o Histórico de Hoje"}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {dailyBackupPromptMode === "local_saved"
                      ? "O sistema gerou e armazenou automaticamente o backup completo de hoje no armazenamento local do navegador. Recomendamos baixar uma cópia física (.json) para sua segurança."
                      : "O expediente de hoje está chegando ao fim. Exporte e baixe o arquivo consolidado (.json) para garantir que vendas, clientes, despesas e caixa fiquem salvos com segurança."}
                  </p>
                </div>

                <div className="w-full bg-slate-950/80 p-3.5 rounded-2xl border border-slate-800 text-left space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-400">
                    <span>Vendas registradas no sistema:</span>
                    <strong className="text-white font-mono">{sales.length}</strong>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Despesas registradas:</span>
                    <strong className="text-white font-mono">{expenses.length}</strong>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Data da cópia:</span>
                    <strong className="text-emerald-400 font-mono">{new Date().toLocaleDateString("pt-BR")}</strong>
                  </div>
                </div>

                <div className="flex flex-col gap-2 w-full pt-1">
                  <button
                    type="button"
                    disabled={runningDailyBackupAction}
                    onClick={handleDailyBackupDownloadAndConfirm}
                    className="w-full py-3 bg-gradient-to-r from-emerald-500 via-teal-500 to-brand-cyan hover:brightness-110 text-slate-950 rounded-xl text-xs font-black transition-all cursor-pointer shadow-lg shadow-emerald-500/20 flex items-center justify-center gap-2 uppercase tracking-wide disabled:opacity-50"
                  >
                    {runningDailyBackupAction ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 stroke-[2.5]" />}
                    <span>Exportar e Baixar Backup (.json) Agora</span>
                  </button>

                  {dailyBackupPromptMode === "notify_only" && (
                    <button
                      type="button"
                      disabled={runningDailyBackupAction}
                      onClick={handleDailyBackupSaveLocalOnly}
                      className="w-full py-2.5 bg-slate-800/80 hover:bg-slate-800 text-cyan-300 rounded-xl text-xs font-bold transition-all cursor-pointer border border-cyan-500/30 flex items-center justify-center gap-2 disabled:opacity-50"
                    >
                      <Database className="h-3.5 w-3.5" />
                      <span>Salvar Apenas no Navegador (Local)</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleDailyBackupSnooze}
                      className="py-2.5 px-3 bg-slate-900 hover:bg-slate-850 text-slate-300 rounded-xl text-[11px] font-semibold transition-all cursor-pointer border border-slate-800 flex items-center justify-center gap-1.5"
                    >
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      Lembrar em 15 min
                    </button>
                    <button
                      type="button"
                      onClick={handleDailyBackupDismissToday}
                      className="py-2.5 px-3 bg-slate-900 hover:bg-slate-850 text-slate-400 hover:text-slate-200 rounded-xl text-[11px] font-semibold transition-all cursor-pointer border border-slate-800 flex items-center justify-center gap-1.5"
                    >
                      <X className="h-3.5 w-3.5 text-slate-500" />
                      Dispensar Hoje
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Exit Backup Prompt Modal */}
      {renderExitBackupModal()}

      {/* Contagem regressiva discreta de período de teste */}
      <TrialCountdown currentUser={currentUser} />

      {/* Modal de boas-vindas para primeiro acesso */}
      <WelcomeModal currentUser={currentUser} />

      {/* Modal de Assinatura Mensal R$ 24,99 (PIX / Cartão Mercado Pago) */}
      {showSubscriptionModal && (
        <SubscriptionScreen
          mode="modal"
          currentUser={currentUser}
          company={company}
          accessInfo={companySubscriptionAccess}
          initialMethod={checkoutInitialMethod}
          onSubscriptionVerified={handleSubscriptionVerified}
          onClose={() => {
            setShowSubscriptionModal(false);
            setCheckoutInitialMethod(null);
          }}
          onLogout={executeActualLogout}
        />
      )}
      {/* Banner animado global de lembretes, metas e testes */}
      <AnimatedNotificationBanner
        banners={animatedBanners}
        onDismiss={dismissAnimatedBanner}
        onSnooze={snoozeAnimatedBanner}
      />

      {/* Modal Orçamentos Guardados em Tela Cheia Responsiva (abre por cima sem trocar a tela de fundo) */}
      <SavedOrcamentosModal
        isOpen={showSavedOrcamentosModal}
        onClose={() => setShowSavedOrcamentosModal(false)}
        company={company}
        currentUser={currentUser}
        userId={currentUser ? (resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id) : undefined}
        addToast={addToast}
        budgets={budgets}
        sales={sales}
        initialDbOrcamentos={dbSavedOrcamentos}
        onDbOrcamentosChange={setDbSavedOrcamentos}
        onEditOrcamento={(saved) => {
          setShowSavedOrcamentosModal(false);
          setPendingOrcamentoToEdit(saved);
          openModuleInFullscreen("orcamento");
        }}
        onEditSaleBudget={(sale) => {
          setShowSavedOrcamentosModal(false);
          handleEditSale(sale);
        }}
        onDeleteBudget={handleDeleteBudget}
        onAuthorizeBudget={handleAuthorizeBudgetFromModal}
        onSendToSale={(savedOrSale: any) => {
          if (savedOrSale?.isBudget !== undefined || savedOrSale?.totalValue !== undefined) {
            setShowSavedOrcamentosModal(false);
            handleEditSale(savedOrSale as Sale);
            addToast(`Orçamento de "${savedOrSale.clientName || 'Cliente'}" carregado na Nova Venda!`, "success");
            return;
          }
          const saved = savedOrSale as SavedOrcamento;
          const { total, deposit, fullDescription, structuredData } = buildOrcamentoSaleTransfer(
            saved.items,
            { name: saved.clientName, phone: saved.clientPhone },
            saved.downPayment || 0
          );
          clearNovaVendaDraftStorage();
          setActiveEditingSale(null);
          setPreselectedClient({
            name: structuredData.clientName || "",
            phone: structuredData.clientPhone || "",
            serviceDescription: fullDescription,
            items: structuredData.items,
            images: structuredData.images,
            downPayment: deposit > 0 ? deposit : undefined,
          });
          setShowSavedOrcamentosModal(false);
          openModuleInFullscreen("sale", undefined, { preserveIncomingData: true });
          addToast(
            deposit > 0
              ? `Orçamento consolidado de R$ ${total.toFixed(2)} (Sinal: R$ ${deposit.toFixed(2)}) enviado para a Nova Venda!`
              : `Orçamento consolidado de R$ ${total.toFixed(2)} enviado para a Nova Venda!`,
            "success"
          );
        }}
      />

      {/* Modal de confirmação de pagamento de conta mensal fixa */}
      <MonthlyBillPayModal
        bill={billPendingPayment}
        onClose={() => setBillPendingPayment(null)}
        onConfirmPay={handleConfirmPayMonthlyBill}
      />

      {/* Calculadora acionada pela barra superior da Tela Cheia */}
      <CalculatorModal
        isOpen={isFullscreenCalcOpen}
        onClose={() => setIsFullscreenCalcOpen(false)}
      />

      {/* Botão flutuante permanente da Calculadora arrastável (F2 ou Alt+C) */}
      <FloatingCalculatorWidget hideTrigger={isStandbyActive && !isFullscreenModuleOpen} />

      {/* Botão flutuante permanente da Calculadora Rápida de m² (F4) */}
      {mounted &&
        !(isStandbyActive && !isFullscreenModuleOpen) &&
        createPortal(
          <button
            type="button"
            onClick={() => setIsQuickAreaCalcOpen(true)}
            title="Calculadora Rápida de m² (Atalho F4)"
            aria-label="Abrir Calculadora Rápida de m²"
            className="fixed bottom-4 right-16 z-[140] h-10 px-3 rounded-full bg-[#07142b]/85 hover:bg-[#0b2144]/95 text-cyan-300 hover:text-white border border-cyan-400/50 hover:border-cyan-300 shadow-[0_8px_24px_rgba(0,0,0,0.55),0_0_14px_rgba(6,182,212,0.28)] flex items-center gap-1.5 text-xs font-black backdrop-blur-md transition-all cursor-pointer print:hidden active:scale-95"
          >
            <span className="text-base leading-none">📐</span>
            <span className="hidden sm:inline">Calc m² (F4)</span>
          </button>,
          document.body
        )}

      {/* Modal da Calculadora Rápida de m² */}
      <QuickAreaCalculatorModal
        isOpen={isQuickAreaCalcOpen}
        onClose={() => setIsQuickAreaCalcOpen(false)}
        catalogProducts={catalogProducts}
        onSaveCatalogProduct={async (newProd) => {
          const companyOwnerId = (currentUser ? (resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id) : "") || "";
          setProductSegmentInCache(companyOwnerId, newProd.id, "Gráfica");
          if (isSuperDbConfigured()) {
            try {
              await dbSaveCatalogProduct(newProd, companyOwnerId);
            } catch (err) {
              console.error("Error saving catalog product from QuickAreaCalculator:", err);
            }
          }
          setCatalogProducts((prev) => {
            const updated = [newProd, ...prev.filter(p => String(p.id) !== String(newProd.id))];
            syncTenantProductsCache(companyOwnerId, updated);
            return updated;
          });
          try {
            const fresh = await dbGetCatalogProducts(companyOwnerId);
            if (fresh) {
              setCatalogProducts(fresh);
              syncTenantProductsCache(companyOwnerId, fresh);
            }
          } catch {}
        }}
        onSendToSale={(item) => {
          if (!isFullscreenModuleOpen || activeTab !== "sale") {
            clearNovaVendaDraftStorage();
          }
          setActiveEditingSale(null);
          setPreselectedClient((prev) => ({
            name: prev?.name || "",
            phone: prev?.phone || "",
            serviceDescription: prev?.serviceDescription || "",
            items: [
              ...(prev?.items || []),
              {
                description: item.description,
                quantity: String(item.quantity),
                unitValue: String(item.unitPrice),
                totalValue: item.totalValue,
                unitCost: String(item.unitCost),
              },
            ],
          }));
          openModuleInFullscreen("sale", undefined, { preserveIncomingData: true });
        }}
        addToast={addToast}
      />
    </div>
  );
}
