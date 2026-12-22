import React, { useState, useEffect, useRef } from "react";
import { emitGlobalToast } from "../utils/globalFeedback";
import { generateSystemManualPdf } from "../utils/systemManualPdf";
import {
  Building2,
  Phone,
  MapPin,
  Search,
  Upload,
  CheckCircle,
  FileText,
  X,
  RefreshCw,
  Sparkles,
  Volume2,
  VolumeX,
  Download,
  Database,
  AlertTriangle,
  ServerCrash,
  Bell,
  Clock,
  Plus,
  Trash2,
  Calendar,
  Check,
  Edit2,
  Users,
  UserPlus,
  KeyRound,
  Mail,
  ShieldAlert,
  Eye,
  EyeOff,
  Copy,
  Wallet,
  UserCheck,
  Sunset,
  BellRing,
  Moon,
  FileCheck,
  ShoppingCart,
  Receipt,
  Package,
  BookOpen,
  Printer,
  Smartphone,
  Pencil,
  Settings2,
  ImagePlus,
  RotateCcw
} from "lucide-react";
import { CompanyProfile, PrinterFormat, User, CustomReminder, CashRegisterState, CashRegisterSession, BusinessHours, DailyAutoBackupMode, DailyAutoBackupMeta, DailyLocalBackupSnapshot, resolveCompanyModules, type BusinessModuleId } from "../types";
import {
  getPrinterFormatLabel,
  getSavedPrinterFormat,
  printTestReceipt,
  savePrinterFormatLocal,
} from "../utils/thermalPrint";
import { dbExportAllData, dbImportAllData, dbGetCompanyProfile, dbSaveCompanyProfile, dbSaveCompanyLogoUrl, dbUploadLogoDetailed, isSuperDbConfigured, getAdminDomain, normalizeUserString, notifyRealtimeSync, getSuperdb, superdb, dbResetSystemData, resolveCompanyId, isMissingColumnError, doesClientRowBelongToTenant } from "../superdb";
import { setIndexedDbItem } from "../utils/indexedDb";
import { extractSettingsFromBusinessHours } from "../utils/companySettingsSerializer";
import { sanitizeTextInput } from "../utils/sanitize";
import {
  getDailyAutoBackupMeta,
  getDailyBackupHistory,
  getEffectiveDailyBackupTime,
  getTodayLocalDateStr,
  runDailyAutoBackup,
  downloadLocalDailyBackupSnapshot,
} from "../utils/dailyBackup";
import { NotificationCenterSection } from "./NotificationCenterSection";
import { AutoNotificationsPanel } from "./AutoNotificationsPanel";
import {
  DEFAULT_OVERDUE_PICKUP_MESSAGE,
  DEFAULT_TODAY_DELIVERY_MESSAGE,
  DEFAULT_CASH_CLOSING_MESSAGE,
} from "../utils/notificationTemplates";
import {
  OFFICIAL_DEFAULT_BACKGROUND,
  USER_CUSTOM_BG_UPDATED_EVENT,
  clearUserCustomBackground,
  compressBackgroundImageFile,
  getUserCustomBackground,
  saveUserCustomBackground,
} from "../utils/backgroundPreferences";

const WEEKDAYS = [
  { key: "monday", label: "Segunda-feira" },
  { key: "tuesday", label: "Terça-feira" },
  { key: "wednesday", label: "Quarta-feira" },
  { key: "thursday", label: "Quinta-feira" },
  { key: "friday", label: "Sexta-feira" },
  { key: "saturday", label: "Sábado" },
  { key: "sunday", label: "Domingo" },
] as const;

const defaultBusinessHours: BusinessHours = {
  monday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
  tuesday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
  wednesday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
  thursday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
  friday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
  saturday: { isOpen: true, openTime: "06:00", closeTime: "14:00" },
  sunday: { isOpen: false, openTime: "09:00", closeTime: "18:00" },
};

interface CompanySettingsProps {
  company: CompanyProfile;
  onSaveCompany: (updated: CompanyProfile, skipRemoteSave?: boolean) => void | Promise<boolean | void>;
  soundEnabled?: boolean;
  onToggleSound?: (enabled: boolean) => void;
  currentUser: User | null;
  onRefreshData?: (userRecord?: User, isBackground?: boolean, forceAll?: boolean) => Promise<void>;
  cashRegister?: CashRegisterState;
  onOpenRegister?: (valorAbertura: number, operador: string) => void;
  onCloseRegister?: (valorFechamentoReal: number, observacoes?: string) => void;
  onNavigateToAtendentes?: () => void;
  onGoToStandby?: () => void;
  addToast?: (message: string, type?: "success" | "info" | "warning" | "error" | "goal" | "reminder") => void;
}

export function CompanySettings({ 
  company, 
  onSaveCompany, 
  soundEnabled = true, 
  onToggleSound, 
  currentUser, 
  onRefreshData,
  cashRegister,
  onOpenRegister,
  onCloseRegister,
  onNavigateToAtendentes,
  onGoToStandby,
  addToast
}: CompanySettingsProps) {
  const [tradingName, setTradingName] = useState(company.tradingName);
  const [phone, setPhone] = useState(company.phone);
  const [cep, setCep] = useState(company.cep);
  const [address, setAddress] = useState(company.address);
  const [number, setNumber] = useState(company.number);
  const [neighborhood, setNeighborhood] = useState(company.neighborhood);
  const [city, setCity] = useState(company.city);
  const [state, setState] = useState(company.state);
  const [cnpjCpf, setCnpjCpf] = useState(company.cnpjCpf);
  const [logo, setLogo] = useState<string | null>(company.logo);
  const [pixKey, setPixKey] = useState(company.pixKey || "");
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [openingTime, setOpeningTime] = useState(company.openingTime || "08:00");
  const [closingTime, setClosingTime] = useState(company.closingTime || "18:00");
  const [autoCloseRegisterEnabled, setAutoCloseRegisterEnabled] = useState(company.autoCloseRegisterEnabled ?? false);
  const [autoBackupDownloadEnabled, setAutoBackupDownloadEnabled] = useState(company.autoBackupDownloadEnabled ?? true);
  const [dailyAutoBackupEnabled, setDailyAutoBackupEnabled] = useState<boolean>(company.dailyAutoBackupEnabled ?? false);
  const [dailyAutoBackupMode, setDailyAutoBackupMode] = useState<DailyAutoBackupMode>(
    company.dailyAutoBackupMode || "auto_save_and_download"
  );
  const [dailyAutoBackupTime, setDailyAutoBackupTime] = useState<string>(
    company.dailyAutoBackupTime || company.closingTime || "18:00"
  );
  const [dailyAutoBackupUseClosingTime, setDailyAutoBackupUseClosingTime] = useState<boolean>(
    company.dailyAutoBackupUseClosingTime ?? true
  );
  const [dailyBackupMeta, setDailyBackupMeta] = useState<DailyAutoBackupMeta | null>(() => getDailyAutoBackupMeta());
  const [dailyBackupHistory, setDailyBackupHistory] = useState<DailyLocalBackupSnapshot[]>([]);
  const [runningDailyBackupNow, setRunningDailyBackupNow] = useState(false);
  const [generatingManual, setGeneratingManual] = useState(false);
  const [savingDailyBackupConfig, setSavingDailyBackupConfig] = useState(false);
  const [cashClosingReminderEnabled, setCashClosingReminderEnabled] = useState<boolean>(company.cashClosingReminderEnabled ?? false);
  const [cashClosingReminderTime, setCashClosingReminderTime] = useState<string>(company.cashClosingReminderTime || "");
  const [cashClosingReminderMessage, setCashClosingReminderMessage] = useState<string>(
    company.cashClosingReminderMessage || DEFAULT_CASH_CLOSING_MESSAGE
  );
  const [overduePickupAlertEnabled, setOverduePickupAlertEnabled] = useState<boolean>(
    company.overduePickupAlertEnabled ?? true
  );
  const [overduePickupAlertMessage, setOverduePickupAlertMessage] = useState<string>(
    company.overduePickupAlertMessage?.trim() || DEFAULT_OVERDUE_PICKUP_MESSAGE
  );
  const [todayDeliveryAlertEnabled, setTodayDeliveryAlertEnabled] = useState<boolean>(
    company.todayDeliveryAlertEnabled ?? true
  );
  const [todayDeliveryAlertMessage, setTodayDeliveryAlertMessage] = useState<string>(
    company.todayDeliveryAlertMessage?.trim() || DEFAULT_TODAY_DELIVERY_MESSAGE
  );
  const [companyViewTab, setCompanyViewTab] = useState<"empresa" | "notificacoes">("empresa");
  const [savingAutoNotifKey, setSavingAutoNotifKey] = useState<string | null>(null);
  const [autoNotifFeedback, setAutoNotifFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [savingCashReminderConfig, setSavingCashReminderConfig] = useState(false);
  const [cashReminderFeedback, setCashReminderFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [printerFormat, setPrinterFormat] = useState<PrinterFormat>(() => getSavedPrinterFormat(company));
  const [savingPrinterFormat, setSavingPrinterFormat] = useState(false);
  const [enableGrafica, setEnableGrafica] = useState<boolean>(
    () => resolveCompanyModules(company).grafica
  );
  const [enablePapelaria, setEnablePapelaria] = useState<boolean>(
    () => resolveCompanyModules(company).papelaria
  );
  const [enableCelular, setEnableCelular] = useState<boolean>(
    () => resolveCompanyModules(company).celular
  );
  const [savingModuleKey, setSavingModuleKey] = useState<BusinessModuleId | null>(null);
  const userToggledModulesRef = useRef<boolean>(false);
  const latestModulesRef = useRef({
    grafica: enableGrafica,
    papelaria: enablePapelaria,
    celular: enableCelular,
  });
  latestModulesRef.current = {
    grafica: enableGrafica,
    papelaria: enablePapelaria,
    celular: enableCelular,
  };
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);
  const [customUserBg, setCustomUserBg] = useState<string | null>(() =>
    getUserCustomBackground(currentUser?.id)
  );
  const [uploadingCustomBg, setUploadingCustomBg] = useState(false);

  useEffect(() => {
    setCustomUserBg(getUserCustomBackground(currentUser?.id));
  }, [currentUser?.id]);

  useEffect(() => {
    const onBgUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ userId?: string }>).detail;
      if (!detail || detail.userId === currentUser?.id) {
        setCustomUserBg(getUserCustomBackground(currentUser?.id));
      }
    };
    window.addEventListener(USER_CUSTOM_BG_UPDATED_EVENT, onBgUpdated);
    return () => window.removeEventListener(USER_CUSTOM_BG_UPDATED_EVENT, onBgUpdated);
  }, [currentUser?.id]);

  const handleUploadUserBackground = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!currentUser?.id) {
      emitGlobalToast("Faça login para personalizar o fundo da sua conta.", "warning");
      return;
    }

    setUploadingCustomBg(true);
    try {
      const compressed = await compressBackgroundImageFile(file);
      const saved = saveUserCustomBackground(currentUser.id, compressed);
      if (!saved) {
        throw new Error("Não foi possível salvar a imagem no armazenamento local.");
      }
      setCustomUserBg(compressed);
      emitGlobalToast(
        "Imagem de fundo personalizada salva exclusivamente para a sua conta!",
        "success"
      );
    } catch (err: any) {
      emitGlobalToast(err?.message || "Erro ao processar a imagem de fundo.", "error");
    } finally {
      setUploadingCustomBg(false);
    }
  };

  const handleRestoreDefaultBackground = () => {
    if (!currentUser?.id) return;
    clearUserCustomBackground(currentUser.id);
    setCustomUserBg(null);
    emitGlobalToast(
      "Fundo Padrão Oficial da gráfica restaurado imediatamente!",
      "info"
    );
  };
  
  const [businessHours, setBusinessHours] = useState<BusinessHours>(() => {
    return company.businessHours || defaultBusinessHours;
  });

  const lastLoadedUserRef = useRef<string | null>(null);

  const [openingOperatorName, setOpeningOperatorName] = useState(currentUser?.name || "");
  const [openingFloatValue, setOpeningFloatValue] = useState("");

  useEffect(() => {
    if (currentUser?.name && !openingOperatorName) {
      setOpeningOperatorName(currentUser.name);
    }
  }, [currentUser, openingOperatorName]);

  // Sub-tabs State
  const [activeSubTab, setActiveSubTab] = useState<"empresa" | "atendentes">("empresa");

  // Attendants Registration State variables
  const [attendants, setAttendants] = useState<User[]>([]);
  const [attendantName, setAttendantName] = useState("");
  const [attendantUsername, setAttendantUsername] = useState("");
  const [attendantEmail, setAttendantEmail] = useState("");
  const [attendantPassword, setAttendantPassword] = useState("");
  const [showAttendantPassword, setShowAttendantPassword] = useState(false);
  const [attendantAdminBypassPassword, setAttendantAdminBypassPassword] = useState("");
  const [showAttendantAdminBypassPassword, setShowAttendantAdminBypassPassword] = useState(false);
  const [attendantEditingId, setAttendantEditingId] = useState<string | null>(null);
  const [attendantError, setAttendantError] = useState<string | null>(null);
  const [attendantSuccess, setAttendantSuccess] = useState<string | null>(null);
  const [newAttendantCredentials, setNewAttendantCredentials] = useState<{ name: string; username: string; password?: string; adminBypassPassword?: string } | null>(null);
  const [loadingAttendants, setLoadingAttendants] = useState(false);

  // Load attendants strictly for current company_id
  const loadAttendantsList = async () => {
    if (!currentUser?.id) return;
    setLoadingAttendants(true);
    setAttendantError(null);
    const activeCompanyId = resolveCompanyId(currentUser);
    const ownerId = currentUser.owner_id || currentUser.id;
    let allUsers: User[] = [];

    if (isSuperDbConfigured()) {
      try {
        const { dbGetUsers } = await import("../superdb");
        const dbUsers = await dbGetUsers(activeCompanyId || currentUser.id);
        if (Array.isArray(dbUsers)) {
          allUsers = dbUsers;
        }
      } catch (err) {
        console.warn("Could not load users database", err);
      }
    }

    const filtered = allUsers.filter(u => {
      const sameCompany = activeCompanyId ? u.company_id === activeCompanyId : (u.owner_id === ownerId);
      const isAtt = u.role === "atendente" || u.role === "seller" || (u.id !== ownerId && !u.is_admin);
      return sameCompany && isAtt;
    });
    setAttendants(filtered);
    setLoadingAttendants(false);
  };

  useEffect(() => {
    if (activeSubTab === "atendentes") {
      loadAttendantsList();
    }
  }, [activeSubTab, currentUser?.id]);

  // Goals Reminder states (synced with CompanyProfile)
  const [goalsReminderEnabled, setGoalsReminderEnabled] = useState(company.goalsReminderEnabled ?? false);
  const [goalsReminderTime, setGoalsReminderTime] = useState(company.goalsReminderTime || "09:00");

  // General custom reminders list
  const [reminders, setReminders] = useState<CustomReminder[]>(() => {
    const saved = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    return saved ? JSON.parse(saved) : [];
  });

  const [newReminderTitle, setNewReminderTitle] = useState("");
  const [newReminderType, setNewReminderType] = useState<"date" | "weekly">("date");
  const [newReminderDate, setNewReminderDate] = useState("");
  const [newReminderDayOfWeek, setNewReminderDayOfWeek] = useState<number>(1);
  const [newReminderTime, setNewReminderTime] = useState("09:00");
  const [newReminderIsAllDay, setNewReminderIsAllDay] = useState(false);

  useEffect(() => {
    const currentLocal = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
    const serialized = JSON.stringify(reminders);
    if (currentLocal !== serialized) {
      localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", serialized);
      window.dispatchEvent(new Event("storage"));
    }
  }, [reminders]);

  useEffect(() => {
    const handleStorageChange = () => {
      const saved = localStorage.getItem("NUCLEO_CUSTOM_REMINDERS");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (JSON.stringify(parsed) !== JSON.stringify(reminders)) {
            setReminders(parsed);
          }
        } catch (e) {
          console.error("Error parsing storage reminders:", e);
        }
      }
    };
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [reminders]);

  const handleAddReminder = () => {
    if (!newReminderTitle.trim()) {
      emitGlobalToast("Por favor, preencha o assunto do seu lembrete.", "error");
      return;
    }
    
    let selectedDate = newReminderDate;
    if (newReminderType === "date" && !selectedDate) {
      const today = new Date();
      const year = today.getFullYear();
      const month = String(today.getMonth() + 1).padStart(2, "0");
      const day = String(today.getDate()).padStart(2, "0");
      selectedDate = `${year}-${month}-${day}`;
    }

    const newRem: CustomReminder = {
      id: Math.random().toString(36).substring(2, 9),
      title: newReminderTitle.trim(),
      type: newReminderType,
      date: newReminderType === "date" ? selectedDate : undefined,
      dayOfWeek: newReminderType === "weekly" ? newReminderDayOfWeek : undefined,
      time: newReminderIsAllDay ? "00:00" : newReminderTime,
      isAllDay: newReminderIsAllDay,
      completed: false,
      notified: false
    };

    setReminders((prev) => [...(Array.isArray(prev) ? prev : []), newRem]);
    setNewReminderTitle("");
    setNewReminderIsAllDay(false);
    emitGlobalToast(`Lembrete "${newRem.title}" salvo com sucesso!`, "register");
  };

  const [editingReminderId, setEditingReminderId] = useState<string | null>(null);

  const handleStartEdit = (rem: CustomReminder) => {
    setEditingReminderId(rem.id);
    setNewReminderTitle(rem.title);
    setNewReminderType(rem.type);
    setNewReminderDate(rem.date || "");
    setNewReminderDayOfWeek(rem.dayOfWeek || 1);
    setNewReminderTime(rem.time || "09:00");
    setNewReminderIsAllDay(rem.isAllDay ?? false);
  };

  const handleSaveEdit = () => {
    if (!newReminderTitle.trim()) {
      emitGlobalToast("Por favor, preencha o assunto do seu lembrete.", "error");
      return;
    }

    setReminders((prev) =>
      (Array.isArray(prev) ? prev : []).map((r) =>
        r.id === editingReminderId
          ? {
              ...r,
              title: newReminderTitle.trim(),
              type: newReminderType,
              date: newReminderType === "date" ? newReminderDate : undefined,
              dayOfWeek: newReminderType === "weekly" ? newReminderDayOfWeek : undefined,
              time: newReminderIsAllDay ? "00:00" : newReminderTime,
              isAllDay: newReminderIsAllDay,
              notified: false,
            }
          : r
      )
    );

    handleCancelEdit();
  };

  const handleCancelEdit = () => {
    setEditingReminderId(null);
    setNewReminderTitle("");
    setNewReminderType("date");
    setNewReminderDate("");
    setNewReminderDayOfWeek(1);
    setNewReminderTime("09:00");
    setNewReminderIsAllDay(false);
  };

  const handleToggleReminderCompleted = (id: string) => {
    setReminders((prev) =>
      (Array.isArray(prev) ? prev : []).map((r) => (r.id === id ? { ...r, completed: !r.completed } : r))
    );
  };

  const handleDeleteReminder = (id: string) => {
    if (editingReminderId === id) {
      handleCancelEdit();
    }
    setReminders((prev) => (Array.isArray(prev) ? prev : []).filter((r) => r.id !== id));
  };

  interface BackupPreviewData {
    fileName: string;
    fileSize: string;
    exportedAt: string | null;
    companyName: string;
    companyLogo: string | null;
    phone?: string;
    cnpjCpf?: string;
    city?: string;
    state?: string;
    address?: string;
    salesCount: number;
    productsCount: number;
    clientsCount: number;
    expensesCount: number;
    subUsersCount: number;
    billsCount: number;
    remindersCount: number;
    rawParsedData: any;
    restoredCompanyProfile: CompanyProfile;
  }

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);
  const [backupSuccessMsg, setBackupSuccessMsg] = useState<string | null>(null);
  const [backupPreview, setBackupPreview] = useState<BackupPreviewData | null>(null);
  const [isConfirmingRestore, setIsConfirmingRestore] = useState(false);
  const [restoreCountdown, setRestoreCountdown] = useState<number>(5);
  const [restoreProgress, setRestoreProgress] = useState<number>(0);
  const [restoreStepText, setRestoreStepText] = useState<string>("");
  const backupFileInputRef = useRef<HTMLInputElement>(null);

  interface BackupCloudItem {
    id: string;
    titulo: string;
    descricao?: string | null;
    valor?: number;
    created_at: string;
    empresa_id?: string;
    user_id?: string;
  }

  const [cloudBackups, setCloudBackups] = useState<BackupCloudItem[]>([]);
  const [loadingCloudBackups, setLoadingCloudBackups] = useState<boolean>(false);
  const fetchCloudBackups = async () => {
    setLoadingCloudBackups(true);
    try {
      const ownerId = currentUser?.owner_id || currentUser?.id;
      const targetCompanyId = resolveCompanyId(currentUser) || ownerId;
      if (!ownerId && !targetCompanyId) {
        setLoadingCloudBackups(false);
        return;
      }
      
      const superdb = getSuperdb();
      if (!superdb) return;

      let { data, error } = await superdb
        .from("meus_dados")
        .select("*")
        .eq("company_id", targetCompanyId)
        .order("created_at", { ascending: false });

      if (error && isMissingColumnError(error, "company_id")) {
        const retry = await superdb
          .from("meus_dados")
          .select("*")
          .eq("user_id", ownerId)
          .order("created_at", { ascending: false });
        data = retry.data;
      }

      if (Array.isArray(data)) {
        const allowedIds = [targetCompanyId, ownerId].filter(Boolean) as string[];
        setCloudBackups(data.filter((row: any) => doesClientRowBelongToTenant(row, allowedIds)));
      }
    } catch (err) {
      console.warn("Aviso ao carregar backups:", err);
    } finally {
      setLoadingCloudBackups(false);
    }
  };

  const loadLocalDailyBackups = async () => {
    setDailyBackupMeta(getDailyAutoBackupMeta());
    const hist = await getDailyBackupHistory();
    setDailyBackupHistory(hist);
  };

  useEffect(() => {
    if (currentUser?.id) {
      fetchCloudBackups();
    }
    loadLocalDailyBackups();
    const handleBackupEvent = () => fetchCloudBackups();
    const handleDailyBackupEvent = () => loadLocalDailyBackups();
    window.addEventListener("cloud_backups_updated" as any, handleBackupEvent);
    window.addEventListener("backup_sync" as any, handleBackupEvent);
    window.addEventListener("backup_restored_sync" as any, handleBackupEvent);
    window.addEventListener("daily_backup_updated" as any, handleDailyBackupEvent);

    return () => {
      window.removeEventListener("cloud_backups_updated" as any, handleBackupEvent);
      window.removeEventListener("backup_sync" as any, handleBackupEvent);
      window.removeEventListener("backup_restored_sync" as any, handleBackupEvent);
      window.removeEventListener("daily_backup_updated" as any, handleDailyBackupEvent);
    };
  }, [currentUser?.id]);

  const handleExportBackup = async () => {
    if (!currentUser) {
      alert("Você precisa estar logado para realizar um backup.");
      return;
    }
    setExporting(true);
    setBackupSuccessMsg(null);
    setBackupError(null);
    try {
      const ownerId = resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id;
      const data = await dbExportAllData(ownerId);
      if (!data) {
        setBackupError("Erro ao ler dados para backup do servidor.");
        return;
      }

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const sanitizedName = (tradingName || "empresa").toLowerCase().replace(/[^a-z0-9]/g, "_");
      const dateStr = new Date().toISOString().split("T")[0];
      const fileName = sanitizedName && sanitizedName !== "empresa" 
        ? `backup_sistema_${sanitizedName}_${dateStr}.json` 
        : `backup_sistema_${dateStr}.json`;

      link.href = downloadUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(downloadUrl);

      const jsonString = JSON.stringify(data);
      const superdb = getSuperdb();
      let activeUserId = currentUser?.owner_id || currentUser?.id;
      if (!activeUserId) throw new Error("ID do usuário não identificado para restauração.");

      if (superdb) {
        try {
          const { data: authData } = await superdb.auth.getUser();
          if (authData?.user?.id) activeUserId = authData.user.id;
        } catch (e) {}
      }

      if (superdb && activeUserId) {
        try {
          const targetCompanyId = resolveCompanyId(currentUser) || activeUserId;
          const insertPayload: any = {
            user_id: activeUserId,
            company_id: targetCompanyId,
            titulo: sanitizeTextInput(fileName),
            descricao: jsonString,
            valor: jsonString.length
          };
          const { error: insErr } = await superdb.from("meus_dados").insert(insertPayload);
          if (insErr && isMissingColumnError(insErr, "company_id")) {
            const { company_id: _omit, ...fallback } = insertPayload;
            await superdb.from("meus_dados").insert(fallback);
          }
        } catch (e) {}
      }

      setBackupSuccessMsg("Cópia de segurança consolidada exportada com sucesso em arquivo único .json!");
      if (addToast) addToast("Backup completo baixado com sucesso em arquivo único .json! 💾", "success");
      setTimeout(() => setBackupSuccessMsg(null), 6000);
      fetchCloudBackups();
    } catch (err: any) {
      console.error(err);
      setBackupError("Falha ao exportar backup: " + (err.message || err));
    } finally {
      setExporting(false);
    }
  };

  const handleImportFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    setBackupSuccessMsg(null);
    if (!e.target.files || !e.target.files[0]) return;

    const file = e.target.files[0];
    setBackupFile(file);
    e.target.value = ""; // Clear to allow re-selection

    try {
      const text = await file.text();
      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        setBackupError("Arquivo corrompido ou formato JSON inválido. Certifique-se de que o arquivo é um .json válido.");
        return;
      }

      if (!parsed || typeof parsed !== "object") {
        setBackupError("O arquivo selecionado não contém uma estrutura de dados válida.");
        return;
      }

      const source = (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) ? parsed.data : 
                     (parsed.backup && typeof parsed.backup === "object" && !Array.isArray(parsed.backup)) ? parsed.backup : parsed;

      // Strict validation of backup schema integrity
      const hasRecognizedData = 
        source.sales || source.vendas || source.pedidos ||
        source.produtos || source.products ||
        source.clientes || source.clients ||
        source.expenses || source.despesas ||
        source.company_profile || source.empresa ||
        source.localStorageDump ||
        Array.isArray(source);

      if (!hasRecognizedData) {
        setBackupError("Arquivo inválido! O arquivo selecionado não foi reconhecido como um backup válido do sistema. Estrutura de dados ausente.");
        return;
      }

      // Extract Dump if present
      const dump = source.localStorageDump || parsed.localStorageDump || null;
      let compCandidate = source.company_profile || source.empresa || parsed.company_profile || parsed.empresa || null;
      if (!compCandidate && dump && dump["NUCLEO_COMPANY_PROFILE"]) {
        try {
          compCandidate = JSON.parse(dump["NUCLEO_COMPANY_PROFILE"]);
        } catch (e) {}
      }

      let logoCandidate: string | null = source.company_logo || parsed.company_logo || compCandidate?.logo || null;
      if (!logoCandidate && dump && dump["NUCLEO_COMPANY_LOGO"]) {
        logoCandidate = dump["NUCLEO_COMPANY_LOGO"];
      }

      const compProfile: CompanyProfile = {
        tradingName: compCandidate?.tradingName || compCandidate?.trading_name || compCandidate?.nome || "Empresa Restaurada",
        phone: compCandidate?.phone || compCandidate?.telefone || "",
        cep: compCandidate?.cep || "",
        address: compCandidate?.address || compCandidate?.endereco || "",
        number: compCandidate?.number || compCandidate?.numero || "",
        neighborhood: compCandidate?.neighborhood || compCandidate?.bairro || "",
        city: compCandidate?.city || compCandidate?.cidade || "",
        state: compCandidate?.state || compCandidate?.estado || compCandidate?.uf || "",
        cnpjCpf: compCandidate?.cnpjCpf || compCandidate?.cnpj_cpf || "",
        logo: logoCandidate,
        pixKey: compCandidate?.pixKey || compCandidate?.pix_key || "",
        businessHours: compCandidate?.businessHours || compCandidate?.business_hours || undefined,
        goalsReminderEnabled: compCandidate?.goalsReminderEnabled,
        goalsReminderTime: compCandidate?.goalsReminderTime,
        openingTime: compCandidate?.openingTime,
        closingTime: compCandidate?.closingTime,
        autoCloseRegisterEnabled: compCandidate?.autoCloseRegisterEnabled,
        autoBackupDownloadEnabled: compCandidate?.autoBackupDownloadEnabled,
        cashClosingReminderEnabled: compCandidate?.cashClosingReminderEnabled,
        cashClosingReminderTime: compCandidate?.cashClosingReminderTime,
        cashClosingReminderMessage: compCandidate?.cashClosingReminderMessage,
        overduePickupAlertEnabled: compCandidate?.overduePickupAlertEnabled,
        overduePickupAlertMessage: compCandidate?.overduePickupAlertMessage,
        todayDeliveryAlertEnabled: compCandidate?.todayDeliveryAlertEnabled,
        todayDeliveryAlertMessage: compCandidate?.todayDeliveryAlertMessage,
      };

      const salesArr = Array.isArray(source) ? source : (source.sales || source.vendas || source.pedidos || parsed.sales || parsed.vendas || parsed.pedidos || []);
      const prodArr = source.produtos || source.products || parsed.produtos || parsed.products || [];
      const clientArr = source.clientes || source.clients || parsed.clientes || parsed.clients || [];
      const expArr = source.expenses || source.despesas || source.gastos || parsed.expenses || parsed.despesas || [];
      const subUsersArr = source.sub_usuarios || source.users || source.sub_users || parsed.sub_usuarios || parsed.users || [];
      const billsArr = source.gastos_mensais || source.faturas || parsed.gastos_mensais || [];
      const remsArr = source.custom_reminders || source.reminders || parsed.custom_reminders || [];

      const sizeStr = file.size > 1024 * 1024
        ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
        : `${(file.size / 1024).toFixed(1)} KB`;

      setBackupPreview({
        fileName: file.name,
        fileSize: sizeStr,
        exportedAt: source.exported_at || parsed.exported_at || null,
        companyName: compProfile.tradingName,
        companyLogo: logoCandidate,
        phone: compProfile.phone,
        cnpjCpf: compProfile.cnpjCpf,
        city: compProfile.city,
        state: compProfile.state,
        address: compProfile.address,
        salesCount: salesArr.length,
        productsCount: prodArr.length,
        clientsCount: clientArr.length,
        expensesCount: expArr.length,
        subUsersCount: subUsersArr.length,
        billsCount: billsArr.length,
        remindersCount: remsArr.length,
        rawParsedData: parsed,
        restoredCompanyProfile: compProfile
      });
    } catch (err: any) {
      console.error(err);
      setBackupError("Falha ao analisar o arquivo de backup: " + (err.message || err));
    }
  };

  const handleConfirmRestore = async () => {
    if (!backupPreview) return;
    setIsConfirmingRestore(true);
    setBackupError(null);
    setBackupSuccessMsg(null);

    const totalRecords = (backupPreview.salesCount || 0) + 
                         (backupPreview.expensesCount || 0) + 
                         (backupPreview.productsCount || 0) + 
                         (backupPreview.clientsCount || 0) + 
                         (backupPreview.billsCount || 0);

    // Initial countdown estimation in seconds (e.g. 5 to 7 seconds)
    const initialSeconds = Math.min(8, Math.max(5, Math.ceil(totalRecords / 120)));
    setRestoreCountdown(initialSeconds);
    setRestoreProgress(10);
    setRestoreStepText("Preparando perfil da empresa e logotipo...");

    let currentSec = initialSeconds;
    const timerInterval = setInterval(() => {
      currentSec = Math.max(1, currentSec - 1);
      setRestoreCountdown(currentSec);
      setRestoreProgress((prev) => Math.min(92, prev + Math.floor(75 / initialSeconds)));
    }, 1000);

    try {
      const parsed = backupPreview.rawParsedData;
      const source = (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) ? parsed.data :
                     (parsed.backup && typeof parsed.backup === "object" && !Array.isArray(parsed.backup)) ? parsed.backup : parsed;

      // Always anchor restore strictly to the CURRENTLY logged-in company/user
      const activeCompanyId = resolveCompanyId(currentUser) || (currentUser ? (currentUser.owner_id || currentUser.id) : "");
      const activeUserId = currentUser?.owner_id || currentUser?.id || activeCompanyId;
      if (!activeCompanyId) {
        throw new Error("Usuário/empresa logada não identificada. Faça login novamente antes de restaurar.");
      }

      // Strip any legacy tenant/user IDs and stamp the active account IDs
      const rebindRecord = <T extends Record<string, any>>(item: T): T => {
        if (!item || typeof item !== "object" || Array.isArray(item)) return item;
        const copy: Record<string, any> = { ...item };
        delete copy.company_id;
        delete copy.companyId;
        delete copy.user_id;
        delete copy.userId;
        delete copy.owner_id;
        delete copy.ownerId;
        delete copy.tenant_id;
        delete copy.tenantId;
        delete copy.account_id;
        delete copy.accountId;
        return {
          ...copy,
          companyId: activeCompanyId,
          userId: activeUserId,
        } as T;
      };

      const parseArr = (val: any): any[] => {
        if (Array.isArray(val)) return val;
        if (typeof val === "string") {
          try {
            const p = JSON.parse(val);
            return Array.isArray(p) ? p : [];
          } catch {
            return [];
          }
        }
        return [];
      };

      setRestoreProgress(20);
      setRestoreStepText("Convertendo IDs antigos para a conta atual...");

      // 1. Read optional legacy localStorageDump WITHOUT overwriting auth/session/tenant isolation keys!
      // (Copying NUCLEO_ACTIVE_COMPANY_ID or session keys from old backups caused "[Data Isolation] Tenant shift detected")
      const dumpCandidate =
        (source.localStorageDump && typeof source.localStorageDump === "object" && !Array.isArray(source.localStorageDump)
          ? source.localStorageDump
          : parsed.localStorageDump && typeof parsed.localStorageDump === "object" && !Array.isArray(parsed.localStorageDump)
            ? parsed.localStorageDump
            : null);

      const getFromDump = (key: string): any => {
        if (!dumpCandidate || !(key in dumpCandidate)) return null;
        const raw = dumpCandidate[key];
        if (typeof raw === "string") {
          try { return JSON.parse(raw); } catch { return raw; }
        }
        return raw;
      };

      // 2. Extract Data Collections (filtering & rebinding every record to the logged-in tenant)
      const rawSales: any[] = Array.isArray(source)
        ? source
        : parseArr(source.sales || source.vendas || source.pedidos || parsed.sales || parsed.vendas || parsed.pedidos || getFromDump("NUCLEO_SALES"));
      const sales = rawSales
        .filter((s) => {
          if (!s || typeof s !== "object") return false;
          const cname = String(s.clientName || s.client_name || "").trim().toUpperCase();
          const idStr = String(s.id || "");
          return cname !== "CASH_REGISTER_SYNCED_STATE" && !cname.startsWith("CASH_REGISTER") && !idStr.startsWith("cash_register_state");
        })
        .map(rebindRecord);

      const produtos = parseArr(source.produtos || source.products || parsed.produtos || parsed.products || getFromDump("NUCLEO_PRODUCTS")).map(rebindRecord);
      const expenses = parseArr(source.expenses || source.despesas || source.gastos || parsed.expenses || parsed.despesas || getFromDump("NUCLEO_EXPENSES")).map(rebindRecord);
      const gastos_mensais = parseArr(source.gastos_mensais || source.faturas || parsed.gastos_mensais || getFromDump("NUCLEO_MONTHLY_BILLS")).map(rebindRecord);
      const clientes = parseArr(source.clientes || source.clients || parsed.clientes || parsed.clients || getFromDump("NUCLEO_CLIENTS")).map(rebindRecord);
      const vendas_rapidas_itens = parseArr(source.vendas_rapidas_itens || source.quickSales || source.quick_sales || parsed.vendas_rapidas_itens || parsed.quickSales || getFromDump("NUCLEO_QUICK_SALES")).map(rebindRecord);
      const orcamentos = parseArr(source.orcamentos || source.saved_budgets || parsed.orcamentos || getFromDump("NUCLEO_SAVED_ORCAMENTOS")).map(rebindRecord);
      const orcamento_materiais = parseArr(source.orcamento_materiais || source.materiais || source.materials || parsed.orcamento_materiais || parsed.materiais || getFromDump("NUCLEO_ORCAMENTO_MATERIAIS")).map(rebindRecord);
      const goals = source.goals || source.metas || parsed.goals || getFromDump("NUCLEO_GOALS") || null;
      const custom_reminders = parseArr(source.custom_reminders || source.reminders || parsed.custom_reminders || getFromDump("NUCLEO_CUSTOM_REMINDERS")).map(rebindRecord);

      // 3. Keep local tenant anchor locked to the currently logged-in company!
      localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", activeCompanyId);
      if (currentUser?.id) {
        localStorage.setItem("NUCLEO_ACTIVE_USER_ID", String(currentUser.id));
      }

      // Save ONLY sanitized data caches (never old user sessions, old sub_users, WAL queues, or old company IDs)
      if (sales.length > 0) localStorage.setItem("NUCLEO_SALES", JSON.stringify(sales));
      if (expenses.length > 0) localStorage.setItem("NUCLEO_EXPENSES", JSON.stringify(expenses));
      if (produtos.length > 0) {
        localStorage.setItem(`NUCLEO_PRODUCTS_${activeCompanyId}`, JSON.stringify(produtos));
        localStorage.removeItem("NUCLEO_PRODUCTS");
      }
      if (gastos_mensais.length > 0) {
        localStorage.setItem("NUCLEO_MONTHLY_BILLS", JSON.stringify(gastos_mensais));
        localStorage.setItem("NUCLEO_RECURRING_EXPENSES", JSON.stringify(gastos_mensais));
      }
      if (clientes.length > 0) localStorage.setItem("NUCLEO_CLIENTS", JSON.stringify(clientes));
      if (vendas_rapidas_itens.length > 0) {
        localStorage.setItem(`NUCLEO_QUICK_SALES_${activeCompanyId}`, JSON.stringify(vendas_rapidas_itens));
        localStorage.removeItem("NUCLEO_QUICK_SALES");
      }
      if (goals) localStorage.setItem("NUCLEO_GOALS", JSON.stringify(goals));
      if (custom_reminders.length > 0) localStorage.setItem("NUCLEO_CUSTOM_REMINDERS", JSON.stringify(custom_reminders));

      // 4. Update Company Profile & Logo (stripped of old tenant IDs)
      const restoredComp: CompanyProfile = {
        ...rebindRecord(backupPreview.restoredCompanyProfile as any),
      };
      localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(restoredComp));
      if (restoredComp.tradingName) {
        localStorage.setItem("NUCLEO_COMPANY_TRADING_NAME", restoredComp.tradingName);
      }
      if (restoredComp.logo) {
        try {
          await setIndexedDbItem("NUCLEO_COMPANY_LOGO", restoredComp.logo);
        } catch (e) {}
        try {
          localStorage.setItem("NUCLEO_COMPANY_LOGO", restoredComp.logo);
        } catch (e) {}
      }

      // Update local form state in CompanySettings
      setTradingName(restoredComp.tradingName);
      setPhone(restoredComp.phone);
      setCep(restoredComp.cep);
      setAddress(restoredComp.address);
      setNumber(restoredComp.number);
      setNeighborhood(restoredComp.neighborhood);
      setCity(restoredComp.city);
      setState(restoredComp.state);
      setCnpjCpf(restoredComp.cnpjCpf);
      setLogo(restoredComp.logo || null);
      setPixKey(restoredComp.pixKey || "");
      if (restoredComp.businessHours) setBusinessHours(restoredComp.businessHours);

      setRestoreProgress(50);
      setRestoreStepText(`Gravando definitivamente ${sales.length} vendas, ${clientes.length} clientes, ${produtos.length} produtos e ${expenses.length} despesas no SuperDB...`);

      // 5. Persist strictly sanitized & schema-filtered records directly to SuperDB (with correct arg order!)
      let cloudSummaryText = "";
      if (isSuperDbConfigured()) {
        const importResult = await dbImportAllData(
          {
            company_profile: restoredComp,
            company_logo: restoredComp.logo,
            sales,
            produtos,
            expenses,
            clientes,
            quickSales: vendas_rapidas_itens,
            orcamentos,
            orcamento_materiais,
            goals,
          },
          activeCompanyId
        );

        if (!importResult.success) {
          throw new Error(importResult.error || "Falha ao gravar os dados restaurados no SuperDB.");
        }

        const c = importResult.counts;
        if (c) {
          const parts = [
            `${c.sales} vendas`,
            `${c.clientes} clientes`,
            `${c.produtos} produtos`,
            `${c.expenses} despesas`,
          ];
          if (c.materiais > 0) parts.push(`${c.materiais} materiais`);
          if (c.orcamentos > 0) parts.push(`${c.orcamentos} orçamentos`);
          if (c.quickSales > 0) parts.push(`${c.quickSales} itens rápidos`);
          cloudSummaryText = parts.join(", ");
        } else {
          cloudSummaryText = `${importResult.count} registros`;
        }

        if (importResult.failed && importResult.failed > 0) {
          cloudSummaryText += ` (${importResult.failed} ignorados/incompatíveis)`;
        }

        if (addToast) {
          addToast(`✅ Backup gravado no SuperDB: ${cloudSummaryText}!`, "success");
        }
      }

      // 6. Update global company profile state without re-triggering duplicate remote write
      await onSaveCompany(restoredComp, isSuperDbConfigured());

      // Guarantee tenant anchor remains locked to current user before refresh
      localStorage.setItem("NUCLEO_ACTIVE_COMPANY_ID", activeCompanyId);

      setRestoreProgress(90);
      setRestoreStepText("Atualizando telas e sincronizando com a nuvem...");

      // 7. Refresh all system data across all tabs directly from SuperDB
      if (onRefreshData) {
        await onRefreshData(currentUser || undefined, false, true);
      }

      // 8. Dispatch custom events so all views, modals, and terminals update
      window.dispatchEvent(new CustomEvent("backup_restored_sync", { detail: { companyId: activeCompanyId } }));
      window.dispatchEvent(new CustomEvent("cloud_backups_updated"));
      window.dispatchEvent(new CustomEvent("products_updated"));
      window.dispatchEvent(new CustomEvent("sales_updated"));
      window.dispatchEvent(new CustomEvent("expenses_updated"));
      window.dispatchEvent(new CustomEvent("clients_updated"));
      window.dispatchEvent(new Event("storage"));

      loadAttendantsList();
      fetchCloudBackups();

      clearInterval(timerInterval);
      setRestoreProgress(100);
      setRestoreCountdown(0);
      setRestoreStepText("✅ Restauração gravada no SuperDB com sucesso!");

      await new Promise(res => setTimeout(res, 400));

      setBackupSuccessMsg(
        `✅ Backup restaurado e gravado na nuvem com os IDs da conta atual (${cloudSummaryText || `${sales.length} vendas, ${produtos.length} produtos, ${clientes.length} clientes`}).`
      );
      setBackupPreview(null);
    } catch (err: any) {
      clearInterval(timerInterval);
      console.error("Erro na restauração:", err);
      const errMsg = err?.message || String(err);
      setBackupError("Falha ao restaurar backup no SuperDB: " + errMsg);
      if (addToast) addToast("❌ Falha ao restaurar backup: " + errMsg, "error");
    } finally {
      setIsConfirmingRestore(false);
    }
  };

  // Danger Zone Reset System Data State
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState("");
  const [isResetting, setIsResetting] = useState(false);

  const handleConfirmReset = async () => {
    if (resetConfirmText.trim().toUpperCase() !== "ZERAR") {
      alert("Você precisa digitar exatamente a palavra ZERAR para confirmar.");
      return;
    }
    const userId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id;
    if (!userId) {
      alert("Usuário não identificado.");
      return;
    }

    setIsResetting(true);
    setBackupError(null);
    setBackupSuccessMsg(null);

    try {
      // 1. Delete in SuperDB tables for current user
      if (isSuperDbConfigured()) {
        const res = await dbResetSystemData(userId);
        if (!res.success) {
          console.warn("Aviso ao resetar no SuperDB:", res.error);
        }
      }

      // 2. Clear local storage data keys (keeping login session intact)
      const keysToClear = [
        "NUCLEO_SALES",
        "NUCLEO_EXPENSES",
        "NUCLEO_PRODUCTS",
        `NUCLEO_PRODUCTS_${userId}`,
        `NUCLEO_DELETED_PRODUCTS_${userId}`,
        "NUCLEO_CLIENTS",
        "NUCLEO_MONTHLY_BILLS",
        "NUCLEO_RECURRING_EXPENSES",
        "NUCLEO_QUICK_SALES",
        `NUCLEO_QUICK_SALES_${userId}`,
        `NUCLEO_QUICK_SALES_DELETED_${userId}`,
        `offline_mirror_produtos_${userId}`,
        `offline_mirror_vendas_${userId}`,
        `offline_mirror_despesas_${userId}`,
        `offline_mirror_orcamentos_${userId}`,
        "NUCLEO_GOALS",
        "NUCLEO_CASH_REGISTER",
        "NUCLEO_CUSTOM_REMINDERS",
        "NUCLEO_BUDGETS",
        "NUCLEO_ORCAMENTOS",
        "NUCLEO_FLUXO_CAIXA",
        "NUCLEO_USERS",
        "NUCLEO_BACKUPS"
      ];
      keysToClear.forEach(k => localStorage.removeItem(k));

      // 3. Refresh app data states immediately
      if (onRefreshData) {
        await onRefreshData(currentUser || undefined, false, true);
      }

      // 4. Dispatch events so all views and tabs update instantly
      window.dispatchEvent(new CustomEvent("sales_updated"));
      window.dispatchEvent(new CustomEvent("expenses_updated"));
      window.dispatchEvent(new CustomEvent("products_updated"));
      window.dispatchEvent(new CustomEvent("clients_updated"));
      window.dispatchEvent(new CustomEvent("cloud_backups_updated"));
      window.dispatchEvent(new Event("storage"));

      if (addToast) addToast("Sistema zerado com sucesso! 🗑️", "success");
      setBackupSuccessMsg("Sistema zerado com sucesso!");
      setTimeout(() => setBackupSuccessMsg(null), 5000);

      setShowResetModal(false);
      setResetConfirmText("");
      fetchCloudBackups();
    } catch (err: any) {
      console.error("Erro ao zerar sistema:", err);
      alert("Erro ao zerar sistema: " + (err.message || err));
    } finally {
      setIsResetting(false);
    }
  };

  const handleExportLocalStorageBackup = () => {
    try {
      const backup: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith("NUCLEO_")) {
          const val = localStorage.getItem(key);
          if (val !== null) backup[key] = val;
        }
      }
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `backup_sistema_${new Date().toISOString().split("T")[0]}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {}
  };

  const [showSqlScriptModal, setShowSqlScriptModal] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);

  const superdbSqlScript = `-- SCRIPT SQL PARA ESTRUTURA DO NUCLEO POS NO SUPERDB

CREATE TABLE IF NOT EXISTS company_profile (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT UNIQUE NOT NULL,
  trading_name TEXT,
  phone TEXT,
  cep TEXT,
  address TEXT,
  number TEXT,
  neighborhood TEXT,
  city TEXT,
  state TEXT,
  cnpj_cpf TEXT,
  logo TEXT,
  pix_key TEXT,
  business_hours JSONB,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS caixa_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  date DATE NOT NULL DEFAULT CURRENT_DATE,
  status TEXT NOT NULL DEFAULT 'FECHADO',
  opened_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  valor_fechamento NUMERIC(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessoes_caixa (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  operador TEXT,
  data TEXT,
  hora_abertura TEXT,
  hora_fechamento TEXT,
  valor_abertura NUMERIC(12,2) DEFAULT 0,
  valor_fechamento_calculado NUMERIC(12,2) DEFAULT 0,
  valor_fechamento_real NUMERIC(12,2) DEFAULT 0,
  diferenca NUMERIC(12,2) DEFAULT 0,
  total_vendas NUMERIC(12,2) DEFAULT 0,
  status TEXT DEFAULT 'ABERTO',
  observacoes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS meus_dados (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  titulo TEXT NOT NULL,
  descricao TEXT,
  valor NUMERIC(12,2),
  created_at TIMESTAMPTZ DEFAULT NOW()
);
`;

  const handleCopySqlScript = () => {
    try {
      navigator.clipboard.writeText(superdbSqlScript);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 3000);
    } catch (e) {}
  };

  const handleRestoreCloudItem = (item: BackupCloudItem) => {
    setBackupError(null);
    setBackupSuccessMsg(null);
    try {
      const rawText = item.descricao;
      if (!rawText) {
        alert("Este backup em nuvem não possui conteúdo de dados válido.");
        return;
      }
      let parsed: any;
      try {
        parsed = JSON.parse(rawText);
      } catch (err) {
        alert("JSON do backup em nuvem corrompido.");
        return;
      }

      const source = (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) ? parsed.data : 
                     (parsed.backup && typeof parsed.backup === "object" && !Array.isArray(parsed.backup)) ? parsed.backup : parsed;

      const dump = source.localStorageDump || parsed.localStorageDump || null;
      let compCandidate = source.company_profile || source.empresa || parsed.company_profile || parsed.empresa || null;
      if (!compCandidate && dump && dump["NUCLEO_COMPANY_PROFILE"]) {
        try {
          compCandidate = JSON.parse(dump["NUCLEO_COMPANY_PROFILE"]);
        } catch (e) {}
      }

      let logoCandidate: string | null = source.company_logo || parsed.company_logo || compCandidate?.logo || null;
      if (!logoCandidate && dump && dump["NUCLEO_COMPANY_LOGO"]) {
        logoCandidate = dump["NUCLEO_COMPANY_LOGO"];
      }

      const compProfile: CompanyProfile = {
        tradingName: compCandidate?.tradingName || compCandidate?.trading_name || compCandidate?.nome || "Empresa Restaurada",
        phone: compCandidate?.phone || compCandidate?.telefone || "",
        cep: compCandidate?.cep || "",
        address: compCandidate?.address || compCandidate?.endereco || "",
        number: compCandidate?.number || compCandidate?.numero || "",
        neighborhood: compCandidate?.neighborhood || compCandidate?.bairro || "",
        city: compCandidate?.city || compCandidate?.cidade || "",
        state: compCandidate?.state || compCandidate?.estado || compCandidate?.uf || "",
        cnpjCpf: compCandidate?.cnpjCpf || compCandidate?.cnpj_cpf || "",
        logo: logoCandidate,
        pixKey: compCandidate?.pixKey || compCandidate?.pix_key || "",
        businessHours: compCandidate?.businessHours || compCandidate?.business_hours || undefined
      };

      const salesArr = Array.isArray(source) ? source : (source.sales || source.vendas || source.pedidos || parsed.sales || parsed.vendas || parsed.pedidos || []);
      const prodArr = source.produtos || source.products || parsed.produtos || parsed.products || [];
      const clientArr = source.clientes || source.clients || parsed.clientes || parsed.clients || [];
      const expArr = source.expenses || source.despesas || source.gastos || parsed.expenses || parsed.despesas || [];
      const subUsersArr = source.sub_usuarios || source.users || source.sub_users || parsed.sub_usuarios || parsed.users || [];
      const billsArr = source.gastos_mensais || source.faturas || parsed.gastos_mensais || [];
      const remsArr = source.custom_reminders || source.reminders || parsed.custom_reminders || [];

      const sizeInBytes = item.valor || rawText.length;
      const sizeStr = sizeInBytes > 1024 * 1024
        ? `${(sizeInBytes / (1024 * 1024)).toFixed(2)} MB`
        : `${(sizeInBytes / 1024).toFixed(1)} KB`;

      setBackupPreview({
        fileName: item.titulo || "backup_nuvem.json",
        fileSize: sizeStr,
        exportedAt: item.created_at || null,
        companyName: compProfile.tradingName,
        companyLogo: logoCandidate,
        phone: compProfile.phone,
        cnpjCpf: compProfile.cnpjCpf,
        city: compProfile.city,
        state: compProfile.state,
        address: compProfile.address,
        salesCount: salesArr.length,
        productsCount: prodArr.length,
        clientsCount: clientArr.length,
        expensesCount: expArr.length,
        subUsersCount: subUsersArr.length,
        billsCount: billsArr.length,
        remindersCount: remsArr.length,
        rawParsedData: parsed,
        restoredCompanyProfile: compProfile
      });
    } catch (err: any) {
      alert("Falha ao analisar backup da nuvem: " + (err.message || err));
    }
  };

  const handleDownloadCloudItem = (item: BackupCloudItem) => {
    try {
      if (!item.descricao) {
        alert("Conteúdo indisponível para download.");
        return;
      }
      const blob = new Blob([item.descricao], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = item.titulo || "nexvolt_backup.json";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (e) {
      alert("Erro ao baixar arquivo da nuvem.");
    }
  };

  const handleDeleteCloudItem = async (itemId: string) => {
    if (!confirm("Tem certeza que deseja apagar este arquivo de backup salvo na nuvem?")) return;
    try {
      const superdb = getSuperdb();
      const ownerId = currentUser?.owner_id || currentUser?.id;
      const targetCompanyId = resolveCompanyId(currentUser) || ownerId;
      if (superdb && (targetCompanyId || ownerId)) {
        let { error } = await superdb
          .from("meus_dados")
          .delete()
          .eq("id", itemId)
          .eq("company_id", targetCompanyId);
        if (error && isMissingColumnError(error, "company_id") && ownerId) {
          await superdb.from("meus_dados").delete().eq("id", itemId).eq("user_id", ownerId);
        }
      }

      setBackupSuccessMsg("Arquivo de backup removido da nuvem.");
      setTimeout(() => setBackupSuccessMsg(null), 4000);
      fetchCloudBackups();
    } catch (err: any) {
      alert("Erro ao excluir backup da nuvem: " + (err.message || err));
    }
  };

  const [loadingCep, setLoadingCep] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let isCancelled = false;
    const fetchProfileFromSuperDB = async () => {
      if (!currentUser?.id) return;
      const targetCompanyId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id;
      if (!targetCompanyId) return;

      setLoadingProfile(true);
      try {
        const data = await dbGetCompanyProfile(targetCompanyId);
        if (isCancelled) return;
        if (data) {
          const isPartial = Boolean((data as any)._isPartialFallback);
          const pick = (remoteVal?: string | null, fallbackVal?: string | null) => {
            const r = typeof remoteVal === "string" ? remoteVal : "";
            const f = typeof fallbackVal === "string" ? fallbackVal : "";
            return isPartial ? (r || f) : r;
          };

          const resolvedTradingName = data.tradingName || company.tradingName || "";
          const resolvedPhone = pick(data.phone, company.phone);
          const resolvedCep = pick(data.cep, company.cep);
          const resolvedAddress = pick(data.address, company.address);
          const resolvedNumber = pick(data.number, company.number);
          const resolvedNeighborhood = pick(data.neighborhood, company.neighborhood);
          const resolvedCity = pick(data.city, company.city);
          const resolvedState = pick(data.state, company.state);
          const resolvedCnpj = pick(data.cnpjCpf, company.cnpjCpf);
          const resolvedLogo = data.logo !== undefined && data.logo !== null
            ? data.logo
            : (isPartial ? (company.logo || null) : null);
          const resolvedPix = pick(data.pixKey, company.pixKey);

          setTradingName(resolvedTradingName);
          setPhone(resolvedPhone);
          setCep(resolvedCep);
          setAddress(resolvedAddress);
          setNumber(resolvedNumber);
          setNeighborhood(resolvedNeighborhood);
          setCity(resolvedCity);
          setState(resolvedState);
          setCnpjCpf(resolvedCnpj);
          setLogo(resolvedLogo);
          setPixKey(resolvedPix);
          if (data.businessHours) setBusinessHours(data.businessHours);
          if (data.openingTime) setOpeningTime(data.openingTime);
          if (data.closingTime) setClosingTime(data.closingTime);
          if (data.goalsReminderEnabled !== undefined) setGoalsReminderEnabled(data.goalsReminderEnabled);
          if (data.goalsReminderTime) setGoalsReminderTime(data.goalsReminderTime);
          if (data.autoCloseRegisterEnabled !== undefined) setAutoCloseRegisterEnabled(data.autoCloseRegisterEnabled);
          if (data.autoBackupDownloadEnabled !== undefined) setAutoBackupDownloadEnabled(data.autoBackupDownloadEnabled);
          if (data.dailyAutoBackupEnabled !== undefined) setDailyAutoBackupEnabled(data.dailyAutoBackupEnabled);
          if (data.dailyAutoBackupMode) setDailyAutoBackupMode(data.dailyAutoBackupMode);
          if (data.dailyAutoBackupTime) setDailyAutoBackupTime(data.dailyAutoBackupTime);
          if (data.dailyAutoBackupUseClosingTime !== undefined) setDailyAutoBackupUseClosingTime(data.dailyAutoBackupUseClosingTime);
          if (data.cashClosingReminderEnabled !== undefined) setCashClosingReminderEnabled(data.cashClosingReminderEnabled);
          if (data.cashClosingReminderTime !== undefined) setCashClosingReminderTime(data.cashClosingReminderTime);
          if (data.cashClosingReminderMessage !== undefined) setCashClosingReminderMessage(data.cashClosingReminderMessage);
          if (data.overduePickupAlertEnabled !== undefined) setOverduePickupAlertEnabled(data.overduePickupAlertEnabled);
          if (data.overduePickupAlertMessage) setOverduePickupAlertMessage(data.overduePickupAlertMessage);
          if (data.todayDeliveryAlertEnabled !== undefined) setTodayDeliveryAlertEnabled(data.todayDeliveryAlertEnabled);
          if (data.todayDeliveryAlertMessage) setTodayDeliveryAlertMessage(data.todayDeliveryAlertMessage);
          if (data.printerFormat) {
            setPrinterFormat(data.printerFormat);
            savePrinterFormatLocal(data.printerFormat);
          }
          const resolvedMods = resolveCompanyModules(isPartial ? company : data);
          if (!userToggledModulesRef.current) {
            setEnableGrafica(resolvedMods.grafica);
            setEnablePapelaria(resolvedMods.papelaria);
            setEnableCelular(resolvedMods.celular);
            latestModulesRef.current = {
              grafica: resolvedMods.grafica,
              papelaria: resolvedMods.papelaria,
              celular: resolvedMods.celular,
            };
          }
          lastLoadedUserRef.current = currentUser.id;

          const effectiveMods = userToggledModulesRef.current
            ? latestModulesRef.current
            : resolvedMods;

          onSaveCompany({
            ...company,
            ...data,
            tradingName: resolvedTradingName,
            phone: resolvedPhone,
            cep: resolvedCep,
            address: resolvedAddress,
            number: resolvedNumber,
            neighborhood: resolvedNeighborhood,
            city: resolvedCity,
            state: resolvedState,
            cnpjCpf: resolvedCnpj,
            logo: resolvedLogo,
            pixKey: resolvedPix,
            enableGrafica: effectiveMods.grafica,
            enable_grafica: effectiveMods.grafica,
            enablePapelaria: effectiveMods.papelaria,
            enable_papelaria: effectiveMods.papelaria,
            enableCelular: effectiveMods.celular,
            enable_celular: effectiveMods.celular,
            businessHours: data.businessHours || company.businessHours || defaultBusinessHours
          }, true);
        }
      } catch (err: any) {
        console.error("Erro ao carregar perfil do SuperDB:", err);
      } finally {
        if (!isCancelled) {
          setLoadingProfile(false);
        }
      }
    };
    fetchProfileFromSuperDB();
    return () => {
      isCancelled = true;
    };
  }, [currentUser?.id, currentUser?.owner_id, currentUser?.company_id]);

  useEffect(() => {
    if (loadingProfile) return;
    if (!currentUser) return;

    const hasMeaningfulCompany = (p?: CompanyProfile | null) =>
      Boolean(
        p &&
          (p.tradingName?.trim() ||
            p.cnpjCpf?.trim() ||
            p.phone?.trim() ||
            p.address?.trim() ||
            p.logo)
      );

    if (lastLoadedUserRef.current !== currentUser.id) {
      let initialProfile = hasMeaningfulCompany(company) ? company : null;
      if (!initialProfile) {
        try {
          const s = localStorage.getItem("NUCLEO_COMPANY_PROFILE");
          if (s) {
            const p = JSON.parse(s);
            if (hasMeaningfulCompany(p)) initialProfile = p;
          }
        } catch (e) {}
      }

      if (initialProfile) {
        lastLoadedUserRef.current = currentUser.id;
        setTradingName(initialProfile.tradingName || "");
        setPhone(initialProfile.phone || "");
        setCep(initialProfile.cep || "");
        setAddress(initialProfile.address || "");
        setNumber(initialProfile.number || "");
        setNeighborhood(initialProfile.neighborhood || "");
        setCity(initialProfile.city || "");
        setState(initialProfile.state || "");
        setCnpjCpf(initialProfile.cnpjCpf || "");
        setLogo(initialProfile.logo || null);
        setPixKey(initialProfile.pixKey || "");
        setGoalsReminderEnabled(initialProfile.goalsReminderEnabled ?? false);
        setGoalsReminderTime(initialProfile.goalsReminderTime || "09:00");
        setOpeningTime(initialProfile.openingTime || "08:00");
        setClosingTime(initialProfile.closingTime || "18:00");
        setAutoCloseRegisterEnabled(initialProfile.autoCloseRegisterEnabled ?? false);
        setAutoBackupDownloadEnabled(initialProfile.autoBackupDownloadEnabled ?? true);
        setDailyAutoBackupEnabled(initialProfile.dailyAutoBackupEnabled ?? false);
        setDailyAutoBackupMode(initialProfile.dailyAutoBackupMode || "auto_save_and_download");
        setDailyAutoBackupTime(initialProfile.dailyAutoBackupTime || initialProfile.closingTime || "18:00");
        setDailyAutoBackupUseClosingTime(initialProfile.dailyAutoBackupUseClosingTime ?? true);
        setCashClosingReminderEnabled(initialProfile.cashClosingReminderEnabled ?? false);
        setCashClosingReminderTime(initialProfile.cashClosingReminderTime || "");
        setCashClosingReminderMessage(initialProfile.cashClosingReminderMessage || DEFAULT_CASH_CLOSING_MESSAGE);
        setOverduePickupAlertEnabled(initialProfile.overduePickupAlertEnabled ?? true);
        setOverduePickupAlertMessage(initialProfile.overduePickupAlertMessage?.trim() || DEFAULT_OVERDUE_PICKUP_MESSAGE);
        setTodayDeliveryAlertEnabled(initialProfile.todayDeliveryAlertEnabled ?? true);
        setTodayDeliveryAlertMessage(initialProfile.todayDeliveryAlertMessage?.trim() || DEFAULT_TODAY_DELIVERY_MESSAGE);
        const resolvedFormat = getSavedPrinterFormat(initialProfile);
        setPrinterFormat(resolvedFormat);
        savePrinterFormatLocal(resolvedFormat);
        const initialMods = resolveCompanyModules(initialProfile);
        if (!userToggledModulesRef.current) {
          setEnableGrafica(initialMods.grafica);
          setEnablePapelaria(initialMods.papelaria);
          setEnableCelular(initialMods.celular);
        }
        if (initialProfile.businessHours) {
          setBusinessHours(initialProfile.businessHours);
        } else {
          setBusinessHours(defaultBusinessHours);
        }
      }
    }
  }, [company, currentUser?.id, loadingProfile]);

  const applyBusinessHoursPreset = (presetType: string) => {
    let newHours: BusinessHours;
    if (presetType === "preset1") {
      newHours = {
        monday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        tuesday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        wednesday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        thursday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        friday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        saturday: { isOpen: true, openTime: "06:00", closeTime: "14:00" },
        sunday: { isOpen: false, openTime: "09:00", closeTime: "18:00" },
      };
    } else if (presetType === "preset2") {
      newHours = {
        monday: { isOpen: true, openTime: "08:00", closeTime: "18:00" },
        tuesday: { isOpen: true, openTime: "08:00", closeTime: "18:00" },
        wednesday: { isOpen: true, openTime: "08:00", closeTime: "18:00" },
        thursday: { isOpen: true, openTime: "08:00", closeTime: "18:00" },
        friday: { isOpen: true, openTime: "08:00", closeTime: "18:00" },
        saturday: { isOpen: true, openTime: "08:00", closeTime: "12:00" },
        sunday: { isOpen: false, openTime: "08:00", closeTime: "18:00" },
      };
    } else if (presetType === "preset3") {
      newHours = {
        monday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        tuesday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        wednesday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        thursday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        friday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        saturday: { isOpen: true, openTime: "09:00", closeTime: "18:00" },
        sunday: { isOpen: false, openTime: "09:00", closeTime: "18:00" },
      };
    } else {
      newHours = {
        monday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
        tuesday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
        wednesday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
        thursday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
        friday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
        saturday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
        sunday: { isOpen: true, openTime: "08:00", closeTime: "22:00" },
      };
    }
    setBusinessHours(newHours);
  };

  const handleDayToggle = (dayKey: keyof BusinessHours) => {
    setBusinessHours((prev) => ({
      ...prev,
      [dayKey]: { ...prev[dayKey], isOpen: !prev[dayKey].isOpen },
    }));
  };

  const handleTimeChange = (dayKey: keyof BusinessHours, field: "openTime" | "closeTime", value: string) => {
    setBusinessHours((prev) => ({
      ...prev,
      [dayKey]: { ...prev[dayKey], [field]: value },
    }));
  };

  const handleCepChange = (val: string) => {
    const cleanStr = val.replace(/\D/g, "");
    if (cleanStr.length <= 8) {
      let formatted = cleanStr;
      if (cleanStr.length > 5) {
        formatted = `${cleanStr.slice(0, 5)}-${cleanStr.slice(5)}`;
      }
      setCep(formatted);
      if (cleanStr.length === 8) fetchAddressByCep(cleanStr);
    }
  };

  const fetchAddressByCep = async (cleanCep: string) => {
    setLoadingCep(true);
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
      const data = await response.json();
      if (data && !data.erro) {
        setAddress(data.logradouro || "");
        setNeighborhood(data.bairro || "");
        setCity(data.localidade || "");
        setState(data.uf || "");
      } else {
        alert("CEP não encontrado.");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingCep(false);
    }
  };

  const triggerCepSearch = () => {
    const cleanCep = cep.replace(/\D/g, "");
    if (cleanCep.length === 8) fetchAddressByCep(cleanCep);
  };

  const handlePhoneChange = (val: string) => {
    const numbersOnly = val.replace(/\D/g, "");
    if (numbersOnly.length <= 11) {
      let formatted = numbersOnly;
      if (numbersOnly.length > 2) formatted = `(${numbersOnly.slice(0, 2)}) ${numbersOnly.slice(2)}`;
      if (numbersOnly.length > 7) formatted = `(${numbersOnly.slice(0, 2)}) ${numbersOnly.slice(2, 7)}-${numbersOnly.slice(7)}`;
      setPhone(formatted);
    }
  };

  const processLogoFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      alert("Selecione um arquivo de imagem válido.");
      return;
    }
    setUploadingLogo(true);
    try {
      const { compressImage, compressImageToBase64 } = await import("../utils/imageCompressor");
      // Force output format to 'image/png' to preserve alpha transparency (never convert to JPEG)
      const compressedFile = await compressImage(file, 400, 400, 0.9, "image/png");

      const logoVersion = Date.now().toString();
      const activeUserId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id;

      let publicUrl: string | null = null;
      let uploadError: string | null = null;

      if (isSuperDbConfigured()) {
        try {
          const uploadPromise = dbUploadLogoDetailed(compressedFile, activeUserId);
          const timeoutPromise = new Promise<{ publicUrl: string | null; error: string | null }>((_, reject) =>
            setTimeout(() => reject(new Error("Tempo limite excedido ao enviar logotipo para o SuperDB Storage.")), 25000)
          );
          const uploadRes = await Promise.race([uploadPromise, timeoutPromise]);
          publicUrl = (uploadRes as any).url || (uploadRes as any).publicUrl;
          uploadError = uploadRes.error;
        } catch (uploadErr: any) {
          uploadError = uploadErr?.message || "Erro no envio do logotipo.";
          console.warn("SuperDB logo upload error:", uploadErr);
        }
      }

      const finalLogo = publicUrl || (await compressImageToBase64(file, 400, 400, 0.9, "image/png"));
      setLogo(finalLogo);

      // Save finalLogo (URL or PNG base64 fallback) directly to 'company_profile' via /api/superdb/company-profile
      if (finalLogo && activeUserId && isSuperDbConfigured()) {
        const logoSaved = await dbSaveCompanyLogoUrl(activeUserId, finalLogo);
        if (logoSaved) {
          setStatusMessage(publicUrl ? "Logotipo enviado ao Storage e salvo com sucesso!" : "Logotipo salvo no perfil da empresa com sucesso!");
          setTimeout(() => setStatusMessage(null), 4000);
          if (addToast) addToast("Logotipo salvo na nuvem! 🖼️", "success");
        } else {
          if (addToast) addToast("Upload concluído, clique em 'Salvar Dados da Empresa' para confirmar.", "info");
        }
      } else if (uploadError) {
        console.warn("Storage upload falhou, mantendo fallback PNG transparente:", uploadError);
      }

      // Sync local state & cache
      const { setIndexedDbItem } = await import("../utils/indexedDb");
      await setIndexedDbItem("NUCLEO_COMPANY_LOGO", {
        data: finalLogo,
        updatedAt: logoVersion
      });
      localStorage.setItem("NUCLEO_COMPANY_LOGO_VERSION", logoVersion);

      await onSaveCompany(
        {
          ...company,
          tradingName: tradingName.trim() || company.tradingName,
          phone: phone.trim(),
          cep: cep.trim(),
          address: address.trim(),
          number: number.trim(),
          neighborhood: neighborhood.trim(),
          city: city.trim(),
          state: state.trim(),
          cnpjCpf: cnpjCpf.trim(),
          logo: finalLogo,
          pixKey: pixKey.trim(),
          goalsReminderEnabled,
          goalsReminderTime,
          openingTime,
          closingTime,
          autoCloseRegisterEnabled,
          autoBackupDownloadEnabled,
          dailyAutoBackupEnabled,
          dailyAutoBackupMode,
          dailyAutoBackupTime,
          dailyAutoBackupUseClosingTime,
          businessHours,
          cashClosingReminderEnabled,
          cashClosingReminderTime,
          cashClosingReminderMessage,
          overduePickupAlertEnabled,
          overduePickupAlertMessage,
          todayDeliveryAlertEnabled,
          todayDeliveryAlertMessage,
          printerFormat,
          enableGrafica,
          enable_grafica: enableGrafica,
          enablePapelaria,
          enable_papelaria: enablePapelaria,
          enableCelular,
          enable_celular: enableCelular
        },
        true
      );
    } catch (err: any) {
      console.error("Erro ao processar imagem:", err);
      alert("Erro ao processar imagem: " + (err.message || err));
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSave = async () => {
    if (loadingProfile) {
      emitGlobalToast("Aguarde o carregamento dos dados da empresa antes de salvar.", "warning");
      return;
    }
    if (!tradingName.trim()) {
      emitGlobalToast("Por favor, preencha o Nome Fantasia da empresa.", "error");
      return;
    }

    setSavingProfile(true);
    const updated: CompanyProfile = {
      ...company,
      tradingName: tradingName.trim(),
      phone: phone.trim(),
      cep: cep.trim(),
      address: address.trim(),
      number: number.trim(),
      neighborhood: neighborhood.trim(),
      city: city.trim(),
      state: state.trim(),
      cnpjCpf: cnpjCpf.trim(),
      logo: logo,
      pixKey: pixKey.trim(),
      goalsReminderEnabled: goalsReminderEnabled,
      goalsReminderTime: goalsReminderTime,
      openingTime: openingTime,
      closingTime: closingTime,
      autoCloseRegisterEnabled: autoCloseRegisterEnabled,
      autoBackupDownloadEnabled: autoBackupDownloadEnabled,
      dailyAutoBackupEnabled: dailyAutoBackupEnabled,
      dailyAutoBackupMode: dailyAutoBackupMode,
      dailyAutoBackupTime: dailyAutoBackupTime,
      dailyAutoBackupUseClosingTime: dailyAutoBackupUseClosingTime,
      businessHours: businessHours,
      cashClosingReminderEnabled: cashClosingReminderEnabled,
      cashClosingReminderTime: cashClosingReminderTime,
      cashClosingReminderMessage: cashClosingReminderMessage,
      overduePickupAlertEnabled: overduePickupAlertEnabled,
      overduePickupAlertMessage: overduePickupAlertMessage,
      todayDeliveryAlertEnabled: todayDeliveryAlertEnabled,
      todayDeliveryAlertMessage: todayDeliveryAlertMessage,
      printerFormat: printerFormat,
      enableGrafica: enableGrafica,
      enable_grafica: enableGrafica,
      enablePapelaria: enablePapelaria,
      enable_papelaria: enablePapelaria,
      enableCelular: enableCelular,
      enable_celular: enableCelular,
    };
    savePrinterFormatLocal(printerFormat);

    try {
      const userId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id;
      if (!userId) {
        throw new Error("Nenhum ID de usuário identificado.");
      }

      // 1. Persistence to SuperDB FIRST via /api/superdb/company-profile (SUPERDB_SERVICE_ROLE_KEY)
      const savedOk = await dbSaveCompanyProfile(userId, updated);
      if (!savedOk) {
        throw new Error("Não foi possível gravar os dados da empresa no SuperDB.");
      }

      // 2. Refresh global state & localStorage after SuperDB confirmation
      await onSaveCompany(updated, true);

      // 3. Sync and toast
      if (onRefreshData) {
        await onRefreshData(currentUser || undefined, true);
      }

      setSavingProfile(false);
      emitGlobalToast("Dados da empresa salvos e sincronizados com sucesso!", "register");
      
      // REDIRECT: Go straight to "Tela de Descanso" (Standby Screen) after saving
      if (onGoToStandby) {
        onGoToStandby();
      }
    } catch (error: any) {
      console.error('Erro ao salvar dados da empresa:', error?.message || error);
      setSavingProfile(false);
      emitGlobalToast("Erro ao salvar dados da empresa: " + (error?.message || "Falha na conexão."), "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCashClosingReminder = async (overrides?: Partial<CompanyProfile>, feedbackText?: string) => {
    if (loadingProfile) {
      emitGlobalToast("Aguarde o carregamento dos dados da empresa antes de salvar.", "warning");
      return;
    }
    setSavingCashReminderConfig(true);
    setCashReminderFeedback(null);
    try {
      const updatedProfile: CompanyProfile = {
        ...company,
        tradingName: tradingName.trim() || company.tradingName,
        phone: phone.trim(),
        cep: cep.trim(),
        address: address.trim(),
        number: number.trim(),
        neighborhood: neighborhood.trim(),
        city: city.trim(),
        state: state.trim(),
        cnpjCpf: cnpjCpf.trim(),
        logo: logo,
        pixKey: pixKey.trim(),
        goalsReminderEnabled,
        goalsReminderTime,
        openingTime,
        closingTime,
        autoCloseRegisterEnabled,
        autoBackupDownloadEnabled,
        dailyAutoBackupEnabled,
        dailyAutoBackupMode,
        dailyAutoBackupTime,
        dailyAutoBackupUseClosingTime,
        businessHours,
        cashClosingReminderEnabled,
        cashClosingReminderTime,
        cashClosingReminderMessage,
        overduePickupAlertEnabled,
        overduePickupAlertMessage,
        todayDeliveryAlertEnabled,
        todayDeliveryAlertMessage,
        printerFormat,
        enableGrafica,
        enable_grafica: enableGrafica,
        enablePapelaria,
        enable_papelaria: enablePapelaria,
        enableCelular,
        enable_celular: enableCelular,
        ...overrides,
      };

      const ok = await onSaveCompany(updatedProfile);
      if (ok === false) {
        throw new Error("Falha ao sincronizar no SuperDB.");
      }

      setCashReminderFeedback({
        type: "success",
        text: feedbackText || "Salvo e sincronizado no SuperDB!",
      });
      setTimeout(() => setCashReminderFeedback(null), 3500);
    } catch (err: any) {
      console.error("[CompanySettings] Erro ao salvar lembrete de fechamento:", err);
      setCashReminderFeedback({
        type: "error",
        text: "Erro ao salvar lembrete: " + (err?.message || "Verifique sua conexão."),
      });
      setTimeout(() => setCashReminderFeedback(null), 5000);
    } finally {
      setSavingCashReminderConfig(false);
    }
  };

  const handleTestCashClosingReminder = () => {
    window.dispatchEvent(
      new CustomEvent("TEST_CASH_CLOSING_REMINDER", {
        detail: {
          message: cashClosingReminderMessage,
          time: cashClosingReminderTime || closingTime || "18:00",
        },
      })
    );
    setStatusMessage("Notificação festiva de teste disparada na tela!");
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleSaveAutoNotificationSetting = async (
    overrides: Partial<CompanyProfile>,
    feedbackText: string
  ) => {
    const busyKey =
      overrides.overduePickupAlertEnabled !== undefined || overrides.overduePickupAlertMessage !== undefined
        ? "overduePickup"
        : overrides.todayDeliveryAlertEnabled !== undefined || overrides.todayDeliveryAlertMessage !== undefined
        ? "todayDelivery"
        : "cashClosing";

    if (loadingProfile) {
      emitGlobalToast("Aguarde o carregamento dos dados da empresa antes de salvar.", "warning");
      return;
    }
    setSavingAutoNotifKey(busyKey);
    setAutoNotifFeedback(null);
    try {
      const updatedProfile: CompanyProfile = {
        ...company,
        tradingName: tradingName.trim() || company.tradingName,
        phone: phone.trim(),
        cep: cep.trim(),
        address: address.trim(),
        number: number.trim(),
        neighborhood: neighborhood.trim(),
        city: city.trim(),
        state: state.trim(),
        cnpjCpf: cnpjCpf.trim(),
        logo,
        pixKey: pixKey.trim(),
        goalsReminderEnabled,
        goalsReminderTime,
        openingTime,
        closingTime,
        autoCloseRegisterEnabled,
        autoBackupDownloadEnabled,
        dailyAutoBackupEnabled,
        dailyAutoBackupMode,
        dailyAutoBackupTime,
        dailyAutoBackupUseClosingTime,
        businessHours,
        cashClosingReminderEnabled,
        cashClosingReminderTime,
        cashClosingReminderMessage,
        overduePickupAlertEnabled,
        overduePickupAlertMessage,
        todayDeliveryAlertEnabled,
        todayDeliveryAlertMessage,
        printerFormat,
        enableGrafica,
        enable_grafica: enableGrafica,
        enablePapelaria,
        enable_papelaria: enablePapelaria,
        enableCelular,
        enable_celular: enableCelular,
        ...overrides,
      };
      const ok = await onSaveCompany(updatedProfile);
      if (ok === false) {
        throw new Error("Falha ao sincronizar no SuperDB.");
      }
      setAutoNotifFeedback({ type: "success", text: feedbackText });
      setTimeout(() => setAutoNotifFeedback(null), 3500);
    } catch (err: any) {
      setAutoNotifFeedback({
        type: "error",
        text: "Erro ao salvar notificação: " + (err?.message || "Verifique sua conexão."),
      });
      setTimeout(() => setAutoNotifFeedback(null), 5000);
    } finally {
      setSavingAutoNotifKey(null);
    }
  };

  const handleSaveDailyBackupConfig = async (overrides?: Partial<CompanyProfile>) => {
    setSavingDailyBackupConfig(true);
    setBackupError(null);
    try {
      const updatedProfile: CompanyProfile = {
        ...company,
        tradingName: tradingName.trim() || company.tradingName,
        phone: phone.trim(),
        cep: cep.trim(),
        address: address.trim(),
        number: number.trim(),
        neighborhood: neighborhood.trim(),
        city: city.trim(),
        state: state.trim(),
        cnpjCpf: cnpjCpf.trim(),
        logo: logo,
        pixKey: pixKey.trim(),
        goalsReminderEnabled,
        goalsReminderTime,
        openingTime,
        closingTime,
        autoCloseRegisterEnabled,
        autoBackupDownloadEnabled,
        dailyAutoBackupEnabled,
        dailyAutoBackupMode,
        dailyAutoBackupTime,
        dailyAutoBackupUseClosingTime,
        businessHours,
        cashClosingReminderEnabled,
        cashClosingReminderTime,
        cashClosingReminderMessage,
        overduePickupAlertEnabled,
        overduePickupAlertMessage,
        todayDeliveryAlertEnabled,
        todayDeliveryAlertMessage,
        printerFormat,
        enableGrafica,
        enable_grafica: enableGrafica,
        enablePapelaria,
        enable_papelaria: enablePapelaria,
        enableCelular,
        enable_celular: enableCelular,
        ...overrides,
      };
      const ok = await onSaveCompany(updatedProfile);
      if (ok === false) {
        throw new Error("Falha ao sincronizar configuração de backup no SuperDB.");
      }
      setBackupSuccessMsg("✅ Configuração de Backup Automático Diário salva e sincronizada!");
      setTimeout(() => setBackupSuccessMsg(null), 4500);
    } catch (err: any) {
      setBackupError("Erro ao salvar configuração de backup: " + (err?.message || err));
    } finally {
      setSavingDailyBackupConfig(false);
    }
  };

  const handleRunDailyBackupNow = async () => {
    if (!currentUser) {
      alert("Você precisa estar logado para gerar o backup.");
      return;
    }
    setRunningDailyBackupNow(true);
    setBackupError(null);
    setBackupSuccessMsg(null);
    try {
      const ownerId = resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id;
      const shouldDownload = dailyAutoBackupMode !== "local_only";
      const snap = await runDailyAutoBackup({
        ownerId,
        companyName: tradingName || company.tradingName || "empresa",
        mode: dailyAutoBackupMode,
        triggerDownload: shouldDownload,
        syncToCloud: true,
      });
      if (!snap) {
        setBackupError("Não foi possível gerar o snapshot diário.");
        return;
      }
      await loadLocalDailyBackups();
      fetchCloudBackups();
      setBackupSuccessMsg(
        shouldDownload
          ? `Backup diário "${snap.fileName}" salvo localmente e baixado com sucesso!`
          : `Backup diário "${snap.fileName}" salvo localmente no navegador (IndexedDB)!`
      );
      if (addToast) {
        addToast(
          shouldDownload
            ? `💾 Backup Diário gerado e baixado: ${snap.fileName}`
            : `💾 Backup Diário salvo localmente no navegador!`,
          "success"
        );
      }
      setTimeout(() => setBackupSuccessMsg(null), 6000);
    } catch (err: any) {
      setBackupError("Falha ao executar backup diário: " + (err?.message || err));
    } finally {
      setRunningDailyBackupNow(false);
    }
  };

  const handleTestDailyBackupNotification = () => {
    window.dispatchEvent(new CustomEvent("TEST_DAILY_AUTO_BACKUP"));
    setBackupSuccessMsg("Notificação de Backup Automático Diário disparada para visualização!");
    setTimeout(() => setBackupSuccessMsg(null), 4000);
  };

  return (
    <div className="bg-brand-card border border-slate-800 rounded-2xl p-3 md:p-6 space-y-4 md:space-y-6 relative w-full max-w-none overflow-x-hidden">
      {/* 📋 HEADER DE TÍTULO */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3 border-b border-slate-800 pb-3.5 md:pb-4">
        <div className="min-w-0">
          <h2 className="text-base md:text-xl font-black text-white flex items-center gap-2 md:gap-2.5">
            <Building2 className="h-5 w-5 text-brand-magenta shrink-0" />
            Configurações e Gestão da Empresa
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Organize o perfil da empresa, horários de expediente, abertura de caixa, equipe, backups e lembretes em um só lugar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={generatingManual}
            onClick={async () => {
              if (generatingManual) return;
              setGeneratingManual(true);
              try {
                await generateSystemManualPdf({
                  ...company,
                  tradingName: tradingName.trim() || company.tradingName,
                  cnpjCpf: cnpjCpf.trim() || company.cnpjCpf,
                  phone: phone.trim() || company.phone,
                  cep: cep.trim() || company.cep,
                  address: address.trim() || company.address,
                  number: number.trim() || company.number,
                  neighborhood: neighborhood.trim() || company.neighborhood,
                  city: city.trim() || company.city,
                  state: state.trim() || company.state,
                  logo: logo ?? company.logo,
                  openingTime: openingTime || company.openingTime,
                  closingTime: closingTime || company.closingTime,
                });
              } catch (err: any) {
                emitGlobalToast(
                  err?.message || "Erro ao gerar o Manual em PDF.",
                  "error"
                );
              } finally {
                setGeneratingManual(false);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-500 to-fuchsia-500 hover:from-cyan-400 hover:via-violet-400 hover:to-fuchsia-400 text-white font-black text-xs shadow-[0_0_20px_rgba(6,182,212,0.35)] border border-cyan-300/40 active:scale-95 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            title="Baixar Manual Oficial Ilustrado em PDF (Modo Escuro Neon)"
          >
            <BookOpen className={`h-4 w-4 shrink-0 ${generatingManual ? "animate-pulse" : ""}`} />
            <span>
              {generatingManual
                ? "Gerando Manual PDF..."
                : "📖 Baixar Manual do Sistema (PDF)"}
            </span>
          </button>

          {statusMessage && (
            <div className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-lg text-xs font-semibold animate-fade-in shrink-0">
              <CheckCircle className="h-3.5 w-3.5" />
              <span>{statusMessage}</span>
            </div>
          )}
        </div>
      </div>

      {/* 🧭 MENU INTERNO DA ABA EMPRESA (DADOS / NOTIFICAÇÕES) */}
      <div className="flex flex-wrap items-center gap-2.5 p-2 rounded-2xl bg-slate-950/80 border border-slate-800/90">
        <button
          type="button"
          onClick={() => setCompanyViewTab("empresa")}
          className={`flex-1 sm:flex-initial px-4 md:px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-all border ${
            companyViewTab === "empresa"
              ? "bg-gradient-to-r from-brand-magenta/90 to-pink-600/90 text-white border-pink-400/50 shadow-[0_0_18px_rgba(236,72,153,0.3)]"
              : "bg-slate-900/60 hover:bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700"
          }`}
        >
          <Building2 className="h-4 w-4 shrink-0" />
          <span>Dados da Empresa</span>
        </button>

        <button
          type="button"
          onClick={() => setCompanyViewTab("notificacoes")}
          className={`flex-1 sm:flex-initial px-4 md:px-5 py-2.5 rounded-xl text-xs font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition-all border ${
            companyViewTab === "notificacoes"
              ? "bg-gradient-to-r from-cyan-500 to-fuchsia-500 text-white border-cyan-300/60 shadow-[0_0_22px_rgba(6,182,212,0.4)]"
              : "bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border-cyan-500/35 hover:border-cyan-400/60 shadow-[0_0_14px_rgba(6,182,212,0.12)]"
          }`}
        >
          <BellRing className={`h-4 w-4 shrink-0 ${companyViewTab === "notificacoes" ? "animate-pulse" : ""}`} />
          <span>NOTIFICAÇÕES</span>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-black border ${
              companyViewTab === "notificacoes"
                ? "bg-slate-950/60 border-white/30 text-white"
                : "bg-cyan-950/80 border-cyan-400/35 text-cyan-200"
            }`}
          >
            {[
              overduePickupAlertEnabled,
              todayDeliveryAlertEnabled,
              cashClosingReminderEnabled,
            ].filter(Boolean).length}
            /3
          </span>
        </button>
      </div>

      {companyViewTab === "empresa" && (
        <>
      {/* 🏢 SEÇÃO 1: DADOS CADASTRAIS E PERFIL DA EMPRESA */}
      <div className="space-y-3.5 md:space-y-4 bg-slate-950/40 border border-slate-850 rounded-xl p-3 md:p-5">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-brand-magenta/10 border border-brand-magenta/30 text-brand-magenta shrink-0">
            <Building2 className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs md:text-sm font-bold text-white uppercase tracking-wider">1. Dados Cadastrais & Perfil da Empresa</h3>
            <p className="text-[11px] text-slate-400">Informações principais e logotipo usados nos relatórios e documentos.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 md:gap-4 items-start">
          {/* Inputs em Grid Compacto de 4 Linhas */}
          <div className="xl:col-span-8 min-w-0">
            <div className="grid grid-cols-12 gap-2.5 md:gap-3">
              {/* Linha 1: Nome Fantasia (7 colunas) + CNPJ/CPF (5 colunas) */}
              <div className="col-span-12 md:col-span-7 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1">
                  Nome Fantasia <span className="text-brand-magenta">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: Ar e Clima Assistência Técnica"
                  value={tradingName}
                  onChange={(e) => setTradingName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              <div className="col-span-12 md:col-span-5 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  CNPJ ou CPF <span className="text-slate-500 font-normal">(Opcional)</span>
                </label>
                <input
                  type="text"
                  placeholder="Ex: 00.000.000/0001-00"
                  value={cnpjCpf}
                  onChange={(e) => setCnpjCpf(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              {/* Linha 2: Telefone (4 colunas) + CEP (3 colunas) + Chave PIX (5 colunas) */}
              <div className="col-span-12 md:col-span-4 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  Telefone de Contato
                </label>
                <input
                  type="text"
                  placeholder="Ex: (11) 98888-7777"
                  value={phone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              <div className="col-span-12 md:col-span-3 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1">
                  CEP <span className="text-slate-500 font-normal">(Busca)</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    placeholder="01311-200"
                    value={cep}
                    onChange={(e) => handleCepChange(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 pl-3 pr-8 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all font-mono"
                  />
                  <button
                    type="button"
                    onClick={triggerCepSearch}
                    disabled={loadingCep}
                    title="Buscar endereço por CEP"
                    className="absolute right-1 top-1 bottom-1 px-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 rounded flex items-center justify-center cursor-pointer transition-colors"
                  >
                    {loadingCep ? <RefreshCw className="h-3 w-3 animate-spin text-brand-cyan" /> : <Search className="h-3 w-3" />}
                  </button>
                </div>
              </div>

              <div className="col-span-12 md:col-span-5 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  Chave PIX da Empresa
                </label>
                <input
                  type="text"
                  placeholder="Ex: CNPJ, E-mail, Celular ou Chave"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              {/* Linha 3: Logradouro / Rua (7 colunas) + Número (2 colunas) + Bairro (3 colunas) */}
              <div className="col-span-12 md:col-span-7 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  Logradouro / Rua
                </label>
                <input
                  type="text"
                  placeholder="Rua, Avenida, etc."
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              <div className="col-span-12 md:col-span-2 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  Número
                </label>
                <input
                  type="text"
                  placeholder="Nº ou S/N"
                  value={number}
                  onChange={(e) => setNumber(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              <div className="col-span-12 md:col-span-3 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  Bairro
                </label>
                <input
                  type="text"
                  placeholder="Bairro"
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              {/* Linha 4: Cidade (9 colunas) + UF / Estado (3 colunas) */}
              <div className="col-span-12 md:col-span-9 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  Cidade
                </label>
                <input
                  type="text"
                  placeholder="Cidade"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              <div className="col-span-12 md:col-span-3 space-y-1 min-w-0">
                <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider">
                  UF / Estado
                </label>
                <input
                  type="text"
                  placeholder="UF (Ex: SP)"
                  value={state}
                  maxLength={4}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg h-9 px-3 text-xs md:text-sm text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta transition-all uppercase"
                />
              </div>
            </div>
          </div>

          {/* Logo uploader em caixa slim integrada */}
          <div className="xl:col-span-4 flex flex-col justify-between h-full space-y-1">
            <label className="text-[10px] font-semibold text-slate-300 uppercase tracking-wider block">
              Logotipo da Empresa
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => e.target.files && processLogoFile(e.target.files[0])}
              className="hidden"
            />

            <div
              onClick={() => !uploadingLogo && fileInputRef.current?.click()}
              style={{ background: "transparent" }}
              className="border border-dashed border-slate-700/80 hover:border-brand-magenta/60 bg-transparent rounded-xl p-3 text-center cursor-pointer transition-all flex flex-col items-center justify-center min-h-[235px] flex-1"
            >
              {uploadingLogo ? (
                <div className="space-y-2 py-3 bg-transparent">
                  <RefreshCw className="h-6 w-6 mx-auto text-brand-magenta animate-spin" />
                  <p className="text-xs font-semibold text-slate-300">Otimizando PNG e Enviando...</p>
                </div>
              ) : logo ? (
                <div className="space-y-2.5 w-full flex flex-col items-center justify-center bg-transparent" style={{ background: "transparent" }}>
                  <div className="w-full flex items-center justify-center bg-transparent" style={{ background: "transparent" }}>
                    <img
                      src={logo}
                      alt="Logo"
                      style={{ background: "transparent" }}
                      className="w-full max-w-[92%] h-[200px] object-contain bg-transparent"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); setLogo(null); }}
                    className="text-[11px] text-red-400 hover:text-red-300 font-medium flex items-center justify-center gap-1 mx-auto transition-colors"
                  >
                    <X className="h-3 w-3" /> Remover Logotipo
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5 py-2 text-slate-500">
                  <Upload className="h-6 w-6 mx-auto text-slate-500 group-hover:text-brand-magenta transition-colors" />
                  <p className="text-xs font-medium text-slate-300">Clique para Enviar Logotipo</p>
                  <p className="text-[10px] text-slate-500">PNG com fundo transparente recomendado</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 💾 Botão de Salvar da Seção 1 (Direto e Imediato) */}
        <div className="pt-3 border-t border-slate-800/80 flex flex-col md:flex-row items-center justify-between gap-2.5">
          <p className="text-[11px] text-slate-400">
            {statusMessage ? (
              <span className="text-emerald-400 font-medium flex items-center gap-1.5">
                <CheckCircle className="h-3.5 w-3.5" /> {statusMessage}
              </span>
            ) : (
              <span>Os dados cadastrais e o logotipo ficam gravados no sistema e na nuvem.</span>
            )}
          </p>
          <button
            type="button"
            onClick={handleSave}
            disabled={savingProfile || loadingProfile}
            className="w-full md:w-auto flex items-center justify-center gap-2 py-2 px-5 rounded-lg font-bold text-white bg-gradient-to-r from-brand-magenta to-brand-magenta/80 shadow-md shadow-brand-magenta/20 cursor-pointer hover:brightness-110 active:scale-95 transition-all text-xs shrink-0 disabled:opacity-50"
          >
            {savingProfile || loadingProfile ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            <span>
              {loadingProfile
                ? "Carregando Dados..."
                : savingProfile
                  ? "Gravando Dados..."
                  : "Salvar Dados da Empresa"}
            </span>
          </button>
        </div>
      </div>

      {/* ⚙️ MÓDULOS ATIVOS DO NEGÓCIO (GRÁFICA, PAPELARIA E ASSISTÊNCIA CELULAR) */}
      <div className="bg-slate-950/55 border border-cyan-500/35 rounded-2xl p-4 md:p-5 space-y-4 shadow-[0_0_28px_rgba(34,211,238,0.09)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-cyan-500/20 via-violet-500/20 to-fuchsia-500/20 border border-cyan-400/45 text-cyan-300 shrink-0">
              <Settings2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm md:text-base font-extrabold text-white flex flex-wrap items-center gap-2">
                <span>⚙️ Módulos Ativos do Negócio</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-400/35">
                  {[enableGrafica, enablePapelaria, enableCelular].filter(Boolean).length} de 3 ativo(s)
                </span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Escolha quais segmentos sua empresa utiliza. A tela de Standby e o topo de Vendas se adaptam automaticamente mantendo caixa, estoque e relatórios 100% unificados.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                key: "grafica" as BusinessModuleId,
                title: "🖨️ Gráfica & Personalizados",
                desc: "Calculadora de m², medidas, prazos de produção, artes e orçamento rápido.",
                active: enableGrafica,
                icon: Printer,
                activeCardClass:
                  "border-emerald-400/75 bg-gradient-to-br from-emerald-500/18 via-slate-900/90 to-teal-950/55 shadow-[0_0_22px_rgba(16,185,129,0.2)]",
                activeIconClass: "bg-emerald-500/20 text-emerald-300 border-emerald-400/55",
              },
              {
                key: "papelaria" as BusinessModuleId,
                title: "✏️ Papelaria & Balcão",
                desc: "PDV rápido com leitor de código de barras, catálogo colorido e cálculo de troco.",
                active: enablePapelaria,
                icon: Pencil,
                activeCardClass:
                  "border-emerald-400/75 bg-gradient-to-br from-emerald-500/15 via-slate-900/90 to-cyan-950/50 shadow-[0_0_22px_rgba(16,185,129,0.18)]",
                activeIconClass: "bg-cyan-500/20 text-cyan-300 border-cyan-400/55",
              },
              {
                key: "celular" as BusinessModuleId,
                title: "📱 Assistência Técnica & Celular",
                desc: "Ordem de Serviço (O.S.) com aparelho, IMEI, checklist de defeito, garantia e peças.",
                active: enableCelular,
                icon: Smartphone,
                activeCardClass:
                  "border-emerald-400/75 bg-gradient-to-br from-emerald-500/15 via-slate-900/90 to-violet-950/50 shadow-[0_0_22px_rgba(16,185,129,0.18)]",
                activeIconClass: "bg-violet-500/20 text-violet-300 border-violet-400/55",
              },
            ]
          ).map((mod) => {
            const ModIcon = mod.icon;
            const isSavingThis = savingModuleKey === mod.key;
            const handleToggle = async () => {
              if (savingModuleKey !== null) return;

              const prevState = {
                grafica: enableGrafica,
                papelaria: enablePapelaria,
                celular: enableCelular,
              };
              const nextState = {
                grafica: enableGrafica,
                papelaria: enablePapelaria,
                celular: enableCelular,
                [mod.key]: !mod.active,
              };

              if (!nextState.grafica && !nextState.papelaria && !nextState.celular) {
                emitGlobalToast(
                  "Pelo menos 1 módulo do negócio deve permanecer ativo!",
                  "warning"
                );
                return;
              }

              userToggledModulesRef.current = true;
              latestModulesRef.current = nextState;
              setEnableGrafica(nextState.grafica);
              setEnablePapelaria(nextState.papelaria);
              setEnableCelular(nextState.celular);
              setSavingModuleKey(mod.key);

              try {
                const updatedProfile: CompanyProfile = {
                  ...company,
                  tradingName: tradingName.trim() || company.tradingName,
                  phone: phone.trim() || company.phone || "",
                  cep: cep.trim() || company.cep || "",
                  address: address.trim() || company.address || "",
                  number: number.trim() || company.number || "",
                  neighborhood: neighborhood.trim() || company.neighborhood || "",
                  city: city.trim() || company.city || "",
                  state: state.trim() || company.state || "",
                  cnpjCpf: cnpjCpf.trim() || company.cnpjCpf || "",
                  logo: logo ?? company.logo ?? null,
                  pixKey: pixKey.trim() || company.pixKey || "",
                  goalsReminderEnabled,
                  goalsReminderTime,
                  openingTime,
                  closingTime,
                  autoCloseRegisterEnabled,
                  autoBackupDownloadEnabled,
                  dailyAutoBackupEnabled,
                  dailyAutoBackupMode,
                  dailyAutoBackupTime,
                  dailyAutoBackupUseClosingTime,
                  businessHours,
                  cashClosingReminderEnabled,
                  cashClosingReminderTime,
                  cashClosingReminderMessage,
                  overduePickupAlertEnabled,
                  overduePickupAlertMessage,
                  todayDeliveryAlertEnabled,
                  todayDeliveryAlertMessage,
                  printerFormat,
                  enableGrafica: nextState.grafica,
                  enable_grafica: nextState.grafica,
                  enablePapelaria: nextState.papelaria,
                  enable_papelaria: nextState.papelaria,
                  enableCelular: nextState.celular,
                  enable_celular: nextState.celular,
                };
                const ok = await onSaveCompany(updatedProfile);
                if (ok === false) {
                  throw new Error("Não foi possível salvar no SuperDB.");
                }
                emitGlobalToast(
                  `${mod.title} ${nextState[mod.key] ? "ATIVADO" : "DESATIVADO"} e sincronizado!`,
                  nextState[mod.key] ? "register" : "info"
                );
              } catch (err: any) {
                latestModulesRef.current = prevState;
                setEnableGrafica(prevState.grafica);
                setEnablePapelaria(prevState.papelaria);
                setEnableCelular(prevState.celular);
                emitGlobalToast(
                  "Erro ao salvar módulo do negócio: " +
                    (err?.message || "tente novamente."),
                  "error"
                );
              } finally {
                setSavingModuleKey(null);
              }
            };

            return (
              <div
                key={mod.key}
                role="button"
                tabIndex={0}
                aria-pressed={mod.active}
                onClick={handleToggle}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleToggle();
                  }
                }}
                className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-3 transition-all cursor-pointer select-none ${
                  mod.active
                    ? mod.activeCardClass
                    : "border-slate-700/80 bg-slate-900/55 hover:border-slate-600"
                } ${savingModuleKey !== null && !isSavingThis ? "opacity-75" : ""}`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className={`p-2 rounded-xl border shrink-0 transition-colors ${
                          mod.active
                            ? mod.activeIconClass
                            : "bg-slate-900 border-slate-800 text-slate-500"
                        }`}
                      >
                        <ModIcon className="h-4 w-4" />
                      </div>
                      <h4 className="text-xs font-black text-white leading-tight">
                        {mod.title}
                      </h4>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border shrink-0 transition-colors ${
                        mod.active
                          ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/60"
                          : "bg-slate-800/90 text-slate-400 border-slate-600/80"
                      }`}
                    >
                      {mod.active ? "Ativo" : "Inativo"}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {mod.desc}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={savingModuleKey !== null}
                  aria-pressed={mod.active}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggle();
                  }}
                  className={`w-full inline-flex items-center justify-between px-3 py-2 rounded-xl font-black text-[11px] uppercase tracking-wider border transition-all cursor-pointer active:scale-[0.98] disabled:opacity-60 ${
                    mod.active
                      ? "bg-slate-950/90 hover:bg-slate-900 text-emerald-200 border-emerald-400/40"
                      : "bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700"
                  }`}
                >
                  <span>
                    {isSavingThis
                      ? "Salvando..."
                      : mod.active
                        ? "Módulo Ativado"
                        : "Ativar Módulo"}
                  </span>
                  <span
                    className={`w-9 h-5 rounded-full relative transition-colors flex items-center px-0.5 ${
                      mod.active ? "bg-emerald-500" : "bg-slate-700"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
                        mod.active ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 🖼️ IMAGEM DE FUNDO DO SISTEMA (STANDBY E AVISOS INICIAIS) */}
      <div className="space-y-4 bg-slate-950/40 border border-slate-850 rounded-2xl p-3.5 md:p-6">
        <input
          ref={bgFileInputRef}
          type="file"
          accept="image/*"
          onChange={handleUploadUserBackground}
          className="hidden"
          aria-label="Selecionar imagem de fundo personalizada para sua conta"
        />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-purple-500/15 border border-purple-400/35 text-purple-300 shrink-0">
              <ImagePlus className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
                  Imagem de Fundo da Conta (Standby e Avisos)
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${
                    customUserBg
                      ? "bg-purple-500/15 border-purple-400/40 text-purple-200"
                      : "bg-emerald-500/15 border-emerald-400/35 text-emerald-300"
                  }`}
                >
                  {customUserBg ? "Personalizado (Seu Usuário)" : "Padrão Oficial da Gráfica"}
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                O sistema utiliza o cenário oficial da gráfica por padrão. Caso queira substituir apenas na sua conta, envie uma imagem própria abaixo ou restaure o padrão a qualquer momento.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={uploadingCustomBg}
              onClick={() => bgFileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-white bg-gradient-to-r from-purple-600 via-fuchsia-500 to-orange-500 hover:brightness-110 shadow-md shadow-purple-950/40 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
            >
              <Upload className="h-4 w-4 shrink-0" />
              <span>{uploadingCustomBg ? "Enviando..." : "Enviar Imagem Própria"}</span>
            </button>

            <button
              type="button"
              disabled={!customUserBg}
              onClick={handleRestoreDefaultBackground}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs border transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 active:scale-95"
              title="Voltar imediatamente para o cenário oficial da gráfica"
            >
              <RotateCcw className="h-4 w-4 shrink-0 text-amber-300" />
              <span>Restaurar Fundo Padrão</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-1">
          <div className="md:col-span-5 lg:col-span-4">
            <div
              className="relative w-full aspect-video rounded-xl overflow-hidden border border-white/15 shadow-lg"
              style={{
                backgroundImage: `url(${customUserBg || OFFICIAL_DEFAULT_BACKGROUND})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
              }}
            >
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
              <span className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded bg-slate-950/80 border border-white/15 text-[10px] font-mono text-slate-200">
                Pré-visualização Ativa
              </span>
            </div>
          </div>

          <div className="md:col-span-7 lg:col-span-8 text-xs text-slate-400 space-y-1.5">
            <p className="text-slate-300 font-semibold">
              Como funciona a personalização:
            </p>
            <p>
              • A imagem enviada fica salva exclusivamente para o seu usuário logado, sem alterar os demais cadastros ou a tela inicial de Login.
            </p>
            <p>
              • Ao clicar em <strong className="text-slate-200">Restaurar Fundo Padrão</strong>, a tela de Standby e os modais de aviso voltam imediatamente para o cenário oficial da gráfica.
            </p>
          </div>
        </div>
      </div>

      {/* 🖨️ CONFIGURAÇÃO DE IMPRESSORA (RECIBOS E COMPROVANTES) */}
      <div className="space-y-4 bg-slate-950/40 border border-slate-850 rounded-2xl p-3.5 md:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 shrink-0">
              <Printer className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">
                Configuração de Impressora (Recibos e Comprovantes)
              </h3>
              <p className="text-xs text-slate-400">
                Escolha entre papel normal (A4) ou bobina térmica não fiscal (80mm / 58mm). O layout atual do PDF permanece intacto.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              printTestReceipt(
                {
                  ...company,
                  tradingName: tradingName.trim() || company.tradingName,
                  cnpjCpf: cnpjCpf.trim() || company.cnpjCpf,
                  phone: phone.trim() || company.phone,
                  address: address.trim() || company.address,
                  number: number.trim() || company.number,
                  neighborhood: neighborhood.trim() || company.neighborhood,
                  city: city.trim() || company.city,
                  state: state.trim() || company.state,
                },
                printerFormat
              );
              emitGlobalToast(
                `Enviando cupom de teste (${getPrinterFormatLabel(printerFormat)}) para impressão...`,
                "info"
              );
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs text-slate-950 bg-gradient-to-r from-amber-400 to-orange-400 hover:from-amber-300 hover:to-orange-300 shadow-md shadow-amber-950/30 active:scale-95 transition-all cursor-pointer shrink-0"
            title="Testar alinhamento e largura do papel na impressora selecionada"
          >
            <Printer className="h-4 w-4 shrink-0" />
            <span>🖨️ Imprimir Cupom de Teste</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: "a4" as PrinterFormat,
                title: "Papel Normal (A4 / Meia Folha)",
                subtitle: "Impressoras jato de tinta ou laser",
                desc: "Mantém o recibo completo atual em folha A4 sem nenhuma alteração.",
                badge: "Padrão Completo",
                icon: FileText,
              },
              {
                id: "thermal_80mm" as PrinterFormat,
                title: "Cupom Térmico 80mm",
                subtitle: "Padrão balcão — Elgin, Bematech, Epson",
                desc: "Bobina 80mm de alto contraste (fundo branco, texto preto puro) com etiqueta de Entrega ou Retirada.",
                badge: "Mais Usada",
                icon: Receipt,
              },
              {
                id: "thermal_58mm" as PrinterFormat,
                title: "Cupom Térmico 58mm",
                subtitle: "Mini impressoras portáteis / Bluetooth",
                desc: "Layout compacto otimizado para bobina estreita de 58mm com leitura nítida.",
                badge: "Compacta",
                icon: Smartphone,
              },
            ]
          ).map((opt) => {
            const Icon = opt.icon;
            const selected = printerFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                disabled={savingPrinterFormat}
                onClick={async () => {
                  const nextFormat = opt.id;
                  setPrinterFormat(nextFormat);
                  savePrinterFormatLocal(nextFormat);
                  setSavingPrinterFormat(true);
                  try {
                    const updatedProfile: CompanyProfile = {
                      ...company,
                      tradingName: tradingName.trim() || company.tradingName,
                      phone: phone.trim(),
                      cep: cep.trim(),
                      address: address.trim(),
                      number: number.trim(),
                      neighborhood: neighborhood.trim(),
                      city: city.trim(),
                      state: state.trim(),
                      cnpjCpf: cnpjCpf.trim(),
                      logo,
                      pixKey: pixKey.trim(),
                      goalsReminderEnabled,
                      goalsReminderTime,
                      openingTime,
                      closingTime,
                      autoCloseRegisterEnabled,
                      autoBackupDownloadEnabled,
                      dailyAutoBackupEnabled,
                      dailyAutoBackupMode,
                      dailyAutoBackupTime,
                      dailyAutoBackupUseClosingTime,
                      businessHours,
                      cashClosingReminderEnabled,
                      cashClosingReminderTime,
                      cashClosingReminderMessage,
                      overduePickupAlertEnabled,
                      overduePickupAlertMessage,
                      todayDeliveryAlertEnabled,
                      todayDeliveryAlertMessage,
                      printerFormat: nextFormat,
                      enableGrafica,
                      enable_grafica: enableGrafica,
                      enablePapelaria,
                      enable_papelaria: enablePapelaria,
                      enableCelular,
                      enable_celular: enableCelular,
                    };
                    await onSaveCompany(updatedProfile);
                    emitGlobalToast(
                      `Impressora definida para ${getPrinterFormatLabel(nextFormat)} e salva!`,
                      "register"
                    );
                  } catch {
                    emitGlobalToast(
                      `Formato ${getPrinterFormatLabel(nextFormat)} salvo localmente no navegador.`,
                      "info"
                    );
                  } finally {
                    setSavingPrinterFormat(false);
                  }
                }}
                className={`text-left p-4 rounded-xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-2.5 disabled:opacity-70 ${
                  selected
                    ? "bg-amber-500/10 border-amber-400 shadow-[0_0_20px_rgba(251,191,36,0.16)]"
                    : "bg-slate-900/60 border-slate-800 hover:border-slate-700 hover:bg-slate-900"
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`p-2 rounded-lg border shrink-0 ${
                        selected
                          ? "bg-amber-400/20 border-amber-400/40 text-amber-300"
                          : "bg-slate-950 border-slate-800 text-slate-400"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${
                        selected
                          ? "bg-amber-400 text-slate-950 border-amber-300"
                          : "bg-slate-950 text-slate-400 border-slate-800"
                      }`}
                    >
                      {selected ? "Ativo" : opt.badge}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs md:text-sm font-extrabold text-white leading-snug">
                      {opt.title}
                    </div>
                    <div className="text-[11px] font-semibold text-amber-300/90 mt-0.5">
                      {opt.subtitle}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    {opt.desc}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-bold pt-1 border-t border-slate-800/70">
                  {selected ? (
                    <>
                      <CheckCircle className="h-3.5 w-3.5 text-amber-400" />
                      <span className="text-amber-300">
                        {savingPrinterFormat ? "Salvando no SuperDB..." : "Selecionado e salvo"}
                      </span>
                    </>
                  ) : (
                    <span className="text-slate-500">Clique para selecionar</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ⏰ SEÇÃO 2: HORÁRIOS DE FUNCIONAMENTO & EXPEDIENTE */}
      <div className="space-y-4 md:space-y-6 bg-slate-950/40 border border-slate-850 rounded-2xl p-3.5 md:p-8">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-brand-cyan/10 border border-brand-cyan/30 text-brand-cyan shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">2. Horários de Funcionamento & Expediente</h3>
            <p className="text-xs text-slate-400">Configure os horários de atendimento da sua empresa por dia da semana e o lembrete de encerramento.</p>
          </div>
        </div>

        <div className="space-y-5">
          {/* Presets */}
          <div className="space-y-2">
            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider block">Preenchimento Rápido (Selecione um Padrão):</span>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => applyBusinessHoursPreset("preset1")}
                className="py-2 px-3.5 bg-slate-900 hover:bg-slate-850 text-slate-200 text-xs font-medium rounded-xl border border-slate-800 transition-all cursor-pointer"
              >
                Seg a Sex: 09h às 18h / Sáb: 06h às 14h
              </button>
              <button
                type="button"
                onClick={() => applyBusinessHoursPreset("preset2")}
                className="py-2 px-3.5 bg-slate-900 hover:bg-slate-850 text-slate-200 text-xs font-medium rounded-xl border border-slate-800 transition-all cursor-pointer"
              >
                Seg a Sex: 08h às 18h / Sáb: 08h às 12h
              </button>
              <button
                type="button"
                onClick={() => applyBusinessHoursPreset("preset3")}
                className="py-2 px-3.5 bg-slate-900 hover:bg-slate-850 text-slate-200 text-xs font-medium rounded-xl border border-slate-800 transition-all cursor-pointer"
              >
                Seg a Sáb: 09h às 18h / Dom: Fechado
              </button>
              <button
                type="button"
                onClick={() => applyBusinessHoursPreset("preset4")}
                className="py-2 px-3.5 bg-slate-900 hover:bg-slate-850 text-slate-200 text-xs font-medium rounded-xl border border-slate-800 transition-all cursor-pointer"
              >
                Todos os dias: 08h às 22h
              </button>
            </div>
          </div>

          {/* Detailed Days */}
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-900">
            <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider block mb-2">Personalização Detalhada por Dia:</span>
            {WEEKDAYS.map((day) => {
              const hoursForDay = businessHours[day.key] || { isOpen: false, openTime: "09:00", closeTime: "18:00" };
              return (
                <div key={day.key} className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-3 p-2.5 md:p-3 bg-slate-950 rounded-xl border border-slate-900">
                  <div className="flex items-center gap-3 min-w-0 md:min-w-[140px]">
                    <input
                      type="checkbox"
                      id={`day-${day.key}`}
                      checked={hoursForDay.isOpen}
                      onChange={() => handleDayToggle(day.key)}
                      className="h-4 w-4 rounded border-slate-800 bg-slate-950 text-brand-magenta cursor-pointer"
                    />
                    <label htmlFor={`day-${day.key}`} className="text-xs font-semibold text-slate-200 cursor-pointer select-none">
                      {day.label}
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    {hoursForDay.isOpen ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">Aberto</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-500/10 text-slate-400 border border-slate-500/20">Fechado</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 md:gap-3">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Início:</span>
                      <input
                        type="time"
                        value={hoursForDay.openTime}
                        disabled={!hoursForDay.isOpen}
                        onChange={(e) => handleTimeChange(day.key, "openTime", e.target.value)}
                        className="bg-slate-900 border border-slate-800 disabled:opacity-40 rounded-lg py-1 px-2.5 text-xs text-slate-200 font-mono"
                      />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] text-slate-400">Término:</span>
                      <input
                        type="time"
                        value={hoursForDay.closeTime}
                        disabled={!hoursForDay.isOpen}
                        onChange={(e) => handleTimeChange(day.key, "closeTime", e.target.value)}
                        className="bg-slate-900 border border-slate-800 disabled:opacity-40 rounded-lg py-1 px-2.5 text-xs text-slate-200 font-mono"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Lembrete Agradável de Fechamento */}
          <div className="p-3.5 md:p-5 bg-gradient-to-br from-slate-950 via-slate-900 to-amber-950/20 rounded-xl border border-amber-500/30 space-y-3.5 md:space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3 pb-3 border-b border-slate-850">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 shrink-0">
                  <Sunset className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    Lembrete Agradável de Fechamento de Caixa
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Avisa os operadores quando o expediente terminar para conferir e fechar o caixa.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompanyViewTab("notificacoes")}
                  className="px-3 py-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 text-xs font-bold border border-cyan-500/30 flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span>Ver em Notificações</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestCashClosingReminder}
                  className="px-3.5 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-bold border border-amber-500/30 flex items-center gap-1.5 cursor-pointer transition-all"
                >
                  <BellRing className="h-4 w-4" />
                  <span>Testar Notificação</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between p-4 bg-slate-950 rounded-xl border border-slate-850">
              <div className="space-y-0.5 pr-4">
                <span className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                  <span>Ativar Lembrete de Fechamento de Caixa</span>
                  {savingCashReminderConfig && (
                    <span className="text-[10px] font-bold text-amber-400 animate-pulse">Salvando...</span>
                  )}
                </span>
                <p className="text-[11px] text-slate-400">
                  Exibe uma notificação festiva com música alegre quando o horário limite for atingido. Salva automaticamente ao alterar.
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer select-none shrink-0">
                <input
                  type="checkbox"
                  checked={cashClosingReminderEnabled}
                  disabled={savingCashReminderConfig}
                  onChange={(e) => {
                    const nextEnabled = e.target.checked;
                    setCashClosingReminderEnabled(nextEnabled);
                    const nextTime = cashClosingReminderTime || closingTime || "18:00";
                    if (nextEnabled && !cashClosingReminderTime) {
                      setCashClosingReminderTime(nextTime);
                    }
                    void handleSaveCashClosingReminder(
                      {
                        cashClosingReminderEnabled: nextEnabled,
                        cashClosingReminderTime: nextEnabled ? nextTime : cashClosingReminderTime,
                      },
                      nextEnabled
                        ? "Lembrete ativado e salvo na nuvem!"
                        : "Lembrete desativado e salvo na nuvem."
                    );
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-900 border border-slate-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:bg-gradient-to-r peer-checked:from-amber-500 peer-checked:to-orange-500 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-disabled:opacity-60"></div>
              </label>
            </div>

            {cashReminderFeedback && (
              <div
                className={`px-3.5 py-2 rounded-xl text-[11px] font-semibold border flex items-center gap-2 ${
                  cashReminderFeedback.type === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                }`}
              >
                <span>{cashReminderFeedback.text}</span>
              </div>
            )}

            {cashClosingReminderEnabled && (
              <div className="space-y-3.5 pt-1">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3.5 bg-slate-950 rounded-xl border border-slate-850">
                  <div className="space-y-0.5">
                    <label className="text-xs font-semibold text-slate-200 block">
                      Horário Limite do Lembrete
                    </label>
                    <p className="text-[11px] text-slate-400">
                      Dispara uma vez por dia em qualquer tela do sistema ao atingir este horário.
                    </p>
                  </div>
                  <input
                    type="time"
                    value={cashClosingReminderTime || closingTime || "18:00"}
                    disabled={savingCashReminderConfig}
                    onChange={(e) => {
                      const nextTime = e.target.value;
                      setCashClosingReminderTime(nextTime);
                      void handleSaveCashClosingReminder(
                        { cashClosingReminderTime: nextTime },
                        `Horário atualizado para ${nextTime} e salvo!`
                      );
                    }}
                    className="bg-slate-900 border border-amber-500/40 rounded-xl px-3.5 py-2 text-sm font-mono font-bold text-amber-300 focus:outline-none focus:border-amber-400 cursor-pointer shrink-0"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-slate-300 block">
                      Mensagem Agradável Exibida na Notificação
                    </label>
                    <button
                      type="button"
                      disabled={savingCashReminderConfig}
                      onClick={() =>
                        void handleSaveCashClosingReminder(
                          { cashClosingReminderMessage },
                          "Mensagem do lembrete salva!"
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[10px] font-bold uppercase tracking-wide cursor-pointer transition-colors disabled:opacity-50"
                    >
                      Salvar Mensagem
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={cashClosingReminderMessage}
                    onChange={(e) => setCashClosingReminderMessage(e.target.value)}
                    onBlur={() => {
                      if (cashClosingReminderMessage !== (company.cashClosingReminderMessage || "")) {
                        void handleSaveCashClosingReminder(
                          { cashClosingReminderMessage },
                          "Mensagem do lembrete salva!"
                        );
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs text-slate-200 focus:outline-none focus:border-amber-500 resize-none"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 💵 SEÇÃO 3: CONTROLE E ABERTURA DO CAIXA */}
      <div className="space-y-4 md:space-y-6 bg-slate-950/40 border border-slate-850 rounded-2xl p-3.5 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 md:gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-brand-magenta/10 border border-brand-magenta/30 text-brand-magenta shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm md:text-base font-bold text-white uppercase tracking-wider">3. Controle e Abertura do Caixa (Equipe)</h3>
              <p className="text-xs text-slate-400">Gerencie o status atual do caixa compartilhado para todos os operadores.</p>
            </div>
          </div>
          <span className="self-start md:self-auto px-3 py-1 rounded-full text-xs font-mono font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/25">
            Caixa Compartilhado
          </span>
        </div>

        {cashRegister?.currentSession ? (
          <div className="p-3.5 md:p-5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl flex flex-col md:flex-row md:items-center md:justify-between gap-3 md:gap-4">
            <div className="space-y-1">
              <span className="text-xs font-bold text-emerald-400 flex items-center gap-2 uppercase tracking-wider">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                Caixa Ativo e Aberto 🔓
              </span>
              <p className="text-xs text-slate-300">
                Operador: <strong className="text-white uppercase">{cashRegister.currentSession.operador}</strong>
              </p>
              <p className="text-xs text-slate-300">
                Troco Inicial: <strong className="text-brand-cyan font-mono">R$ {Number(cashRegister.currentSession.valorAbertura || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                if (onCloseRegister) {
                  const confirmClose = window.confirm("Deseja fechar o caixa atual?");
                  if (confirmClose) {
                    const valor = prompt("Digite o valor físico encontrado em caixa:", "0.00");
                    if (valor !== null) {
                      const numericValue = parseFloat(valor) || 0;
                      const obs = prompt("Observações de encerramento:", "") || "";
                      onCloseRegister(numericValue, obs);
                    }
                  }
                }
              }}
              className="w-full md:w-auto py-2.5 px-5 bg-red-600 hover:bg-red-700 text-white font-bold text-xs uppercase rounded-xl shadow-lg cursor-pointer transition-all"
            >
              Encerrar Caixa 🔒
            </button>
          </div>
        ) : (
          <div className="p-3.5 md:p-5 bg-slate-950 rounded-xl border border-slate-850 space-y-3.5 md:space-y-4">
            <p className="text-xs text-slate-300">O caixa está atualmente <strong className="text-rose-400">FECHADO</strong>. Insira os dados para iniciar o expediente.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Responsável pela Abertura</label>
                <input
                  type="text"
                  placeholder="Nome do operador"
                  value={openingOperatorName}
                  onChange={(e) => setOpeningOperatorName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 px-3 text-sm text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Fundo de Troco Inicial (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={openingFloatValue}
                  onChange={(e) => setOpeningFloatValue(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 px-3 text-sm text-brand-cyan font-mono"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const val = Math.max(0, parseFloat(openingFloatValue) || 0);
                const op = openingOperatorName.trim() || currentUser?.name || "Operador Principal";
                if (onOpenRegister) {
                  onOpenRegister(val, op);
                  setOpeningFloatValue("");
                }
              }}
              className="py-2.5 px-6 bg-gradient-to-r from-brand-magenta to-pink-600 hover:brightness-110 text-white font-extrabold text-xs uppercase rounded-xl cursor-pointer shadow-md"
            >
              Confirmar Abertura do Caixa 🚀
            </button>
          </div>
        )}
      </div>

      {/* 👥 SEÇÃO 4: EQUIPE & ATENDENTES */}
      <div className="space-y-3.5 md:space-y-4 bg-slate-950/40 border border-slate-850 rounded-2xl p-3.5 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 md:gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 shrink-0">
              <UserCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm md:text-base font-bold text-white flex flex-wrap items-center gap-2">
                4. Atendentes Cadastrados & Auditoria de Exclusões
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">Admin</span>
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Gerencie operadores, visualize relatórios de produção e auditoria detalhada de itens apagados.
              </p>
            </div>
          </div>
          {onNavigateToAtendentes && (
            <button
              type="button"
              onClick={onNavigateToAtendentes}
              className="w-full md:w-auto px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold shadow-lg shadow-cyan-600/20 border border-cyan-400/30 flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-all"
            >
              <UserCheck className="h-4 w-4" />
              <span>Ver Relatório de Atendentes</span>
            </button>
          )}
        </div>
      </div>

      {/* 🛡️ SEÇÃO 6: CONTROLE DE BACKUP DO SISTEMA (CENTRAL DE SEGURANÇA) */}
      <div className="space-y-4 md:space-y-6 bg-slate-950/70 border border-slate-850 rounded-2xl p-3.5 md:p-8 shadow-2xl">
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4 border-b border-slate-850 pb-4 md:pb-5">
          <div className="flex items-start md:items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-brand-cyan/20 via-slate-900 to-brand-magenta/20 border border-brand-cyan/40 text-brand-cyan shadow-lg shadow-cyan-950/50 shrink-0">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm md:text-base font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
                CONTROLE DE BACKUP DO SISTEMA (CENTRAL DE SEGURANÇA)
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Proteja suas informações de vendas, clientes, despesas, faturas fixas e dados cadastrais exportando ou restaurando cópias consolidadas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 md:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setShowSqlScriptModal(true)}
              className="py-2 px-3.5 rounded-xl border border-brand-cyan/40 hover:bg-brand-cyan/10 text-brand-cyan text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Script SQL Nuvem</span>
            </button>
            <button
              type="button"
              onClick={async () => {
                if (onRefreshData) await onRefreshData(currentUser || undefined, false, true);
                fetchCloudBackups();
                setBackupSuccessMsg("Sincronização com o SuperDB concluída!");
                setTimeout(() => setBackupSuccessMsg(null), 4000);
              }}
              className="py-2 px-3.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-200 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Sincronizar</span>
            </button>
          </div>
        </div>

        <input
          ref={backupFileInputRef}
          type="file"
          accept=".json"
          onChange={handleImportFileChange}
          className="hidden"
        />

        {backupSuccessMsg && (
          <div className="bg-emerald-950/70 border border-emerald-500/40 rounded-xl p-3.5 text-emerald-300 text-xs font-semibold flex items-center gap-2 animate-fadeIn shadow-md">
            <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{backupSuccessMsg}</span>
          </div>
        )}

        {backupError && (
          <div className="bg-red-950/70 border border-red-500/40 rounded-xl p-3.5 text-red-300 text-xs font-semibold flex items-center gap-2 animate-fadeIn shadow-md">
            <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{backupError}</span>
          </div>
        )}

        {/* 🕒 0. BACKUP AUTOMÁTICO DIÁRIO (FIM DE EXPEDIENTE) */}
        {(() => {
          const todayStr = getTodayLocalDateStr();
          const doneToday = dailyBackupMeta?.date === todayStr;
          const effectiveScheduleTime = getEffectiveDailyBackupTime({
            closingTime,
            businessHours,
            dailyAutoBackupTime,
            dailyAutoBackupUseClosingTime,
          });

          return (
            <div className="rounded-2xl md:rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950/20 border-2 border-emerald-500/30 p-3.5 md:p-7 space-y-4 md:space-y-5 shadow-2xl">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800/80 pb-4">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 shrink-0">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-black text-white uppercase tracking-wider">
                        Backup Automático Diário
                      </h4>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${
                          dailyAutoBackupEnabled
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            : "bg-slate-800 text-slate-400 border-slate-700"
                        }`}
                      >
                        {dailyAutoBackupEnabled ? `Ativo • ${effectiveScheduleTime}` : "Desativado"}
                      </span>
                      {doneToday && (
                        <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 flex items-center gap-1">
                          <CheckCircle className="h-3 w-3" />
                          Realizado Hoje ({new Date(dailyBackupMeta!.timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Ao final do dia, o sistema gera e salva o arquivo de backup localmente no navegador ou dispara uma notificação destacada para garantir a exportação do histórico.
                    </p>
                  </div>
                </div>

                <label className="relative inline-flex items-center gap-3 cursor-pointer select-none shrink-0 bg-slate-950/90 px-4 py-2.5 rounded-xl border border-slate-800">
                  <span className="text-xs font-bold text-slate-200">
                    {dailyAutoBackupEnabled ? "Ativado" : "Ativar Backup Diário"}
                  </span>
                  <input
                    type="checkbox"
                    checked={dailyAutoBackupEnabled}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setDailyAutoBackupEnabled(next);
                      handleSaveDailyBackupConfig({ dailyAutoBackupEnabled: next });
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-slate-800 border border-slate-700 rounded-full relative peer-checked:bg-gradient-to-r peer-checked:from-emerald-500 peer-checked:to-teal-500 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-5"></div>
                </label>
              </div>

              {/* Comportamento ao Final do Dia */}
              <div className="space-y-2.5">
                <span className="text-xs font-bold text-slate-300 uppercase tracking-wider block">
                  Ação ao Final do Dia
                </span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <button
                    type="button"
                    onClick={() => setDailyAutoBackupMode("auto_save_and_download")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      dailyAutoBackupMode === "auto_save_and_download"
                        ? "bg-emerald-500/15 border-emerald-400/60 shadow-lg shadow-emerald-950/40"
                        : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <Download className="h-3.5 w-3.5 text-emerald-400" />
                        Salvar Local + Baixar .json
                      </span>
                      {dailyAutoBackupMode === "auto_save_and_download" && (
                        <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      Gera o arquivo completo, grava cópia local no navegador e inicia o download automático do .json.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDailyAutoBackupMode("local_only")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      dailyAutoBackupMode === "local_only"
                        ? "bg-cyan-500/15 border-cyan-400/60 shadow-lg shadow-cyan-950/40"
                        : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <Database className="h-3.5 w-3.5 text-brand-cyan" />
                        Salvar Local + Notificar
                      </span>
                      {dailyAutoBackupMode === "local_only" && (
                        <CheckCircle className="h-4 w-4 text-brand-cyan shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      Salva a cópia diária localmente no navegador e notifica com botão rápido para baixar quando quiser.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDailyAutoBackupMode("notify_only")}
                    className={`p-4 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                      dailyAutoBackupMode === "notify_only"
                        ? "bg-amber-500/15 border-amber-400/60 shadow-lg shadow-amber-950/40"
                        : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-white flex items-center gap-1.5">
                        <BellRing className="h-3.5 w-3.5 text-amber-400" />
                        Notificação de Exportação
                      </span>
                      {dailyAutoBackupMode === "notify_only" && (
                        <CheckCircle className="h-4 w-4 text-amber-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      Dispara um alerta interativo no fim do expediente para o usuário exportar e baixar o arquivo .json.
                    </p>
                  </button>
                </div>
              </div>

              {/* Horário e Controles */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-center bg-slate-950/80 border border-slate-850 rounded-2xl p-4">
                <div className="space-y-3">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={dailyAutoBackupUseClosingTime}
                      onChange={(e) => setDailyAutoBackupUseClosingTime(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-700 bg-slate-900 text-emerald-500 cursor-pointer"
                    />
                    <span className="text-xs font-semibold text-slate-200">
                      Usar horário de fechamento do expediente ({getEffectiveDailyBackupTime({ closingTime, businessHours, dailyAutoBackupUseClosingTime: true })})
                    </span>
                  </label>

                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">Horário programado:</span>
                    <input
                      type="time"
                      value={dailyAutoBackupUseClosingTime ? effectiveScheduleTime : dailyAutoBackupTime}
                      disabled={dailyAutoBackupUseClosingTime}
                      onChange={(e) => setDailyAutoBackupTime(e.target.value)}
                      className="bg-slate-900 border border-slate-800 disabled:opacity-50 rounded-lg py-1.5 px-3 text-xs text-emerald-300 font-mono font-bold focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center lg:justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleTestDailyBackupNotification}
                    className="py-2 px-3.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    <span>Testar Notificação</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRunDailyBackupNow}
                    disabled={runningDailyBackupNow}
                    className="py-2 px-3.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-brand-cyan text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                  >
                    {runningDailyBackupNow ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    <span>Executar Agora</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveDailyBackupConfig()}
                    disabled={savingDailyBackupConfig}
                    className="py-2 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition-all disabled:opacity-50"
                  >
                    {savingDailyBackupConfig ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
                    <span>Salvar Preferência</span>
                  </button>
                </div>
              </div>

              {/* Histórico Local (IndexedDB) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-2">
                    <Database className="h-3.5 w-3.5 text-emerald-400" />
                    Cópias Automáticas Salvas Localmente ({Array.isArray(dailyBackupHistory) ? dailyBackupHistory.length : 0})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Retenção local dos últimos 7 dias no navegador
                  </span>
                </div>

                {(!Array.isArray(dailyBackupHistory) || dailyBackupHistory.length === 0) ? (
                  <div className="p-4 text-center text-xs text-slate-500 font-mono bg-slate-950/60 border border-dashed border-slate-850 rounded-xl">
                    Nenhuma cópia diária salva localmente ainda. Ative acima ou clique em "Executar Agora".
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-[180px] overflow-y-auto pr-1">
                    {(Array.isArray(dailyBackupHistory) ? dailyBackupHistory : []).map((snap) => (
                      <div
                        key={snap.id}
                        className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-200 truncate font-mono">
                            {snap.fileName}
                          </p>
                          <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                            {new Date(snap.timestamp).toLocaleString("pt-BR")} • {(snap.sizeBytes / 1024).toFixed(1)} KB • {snap.salesCount} vendas
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await downloadLocalDailyBackupSnapshot(snap.id);
                            if (ok && addToast) {
                              addToast(`Arquivo "${snap.fileName}" baixado com sucesso!`, "success");
                            }
                          }}
                          className="py-1.5 px-2.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                          title="Baixar arquivo JSON salvo localmente"
                        >
                          <Download className="h-3 w-3" />
                          <span>Baixar</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {/* 1. SEÇÃO PRINCIPAL: ARQUIVO ÚNICO CONSOLIDADO (.JSON) */}
        <div className="relative overflow-hidden rounded-2xl md:rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border-2 border-slate-800 hover:border-brand-magenta/40 transition-all p-3.5 md:p-8 shadow-2xl space-y-4 md:space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-slate-850 pb-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-magenta/15 border border-brand-magenta/30 text-brand-magenta text-[11px] font-black uppercase tracking-widest">
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                <span>ARQUIVO ÚNICO CONSOLIDADO (.JSON)</span>
              </div>
              <h4 className="text-xl font-black text-white tracking-wide">
                Central de Backup e Restauração do Sistema
              </h4>
              <p className="text-xs text-slate-300 leading-relaxed">
                Baixe um arquivo único contendo toda a base de dados do sistema ou selecione um arquivo <strong className="text-white font-mono">.json</strong> previamente salvo para restaurar instantaneamente clientes, produtos, todo o histórico de vendas, despesas, caixa e logotipo.
              </p>
            </div>

            {/* Badges / summary of what is included */}
            <div className="flex flex-wrap gap-2 lg:max-w-md">
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                🏢 Dados da Empresa & Logo
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                🛒 Histórico de Vendas & Pedidos (Completo)
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                👥 Clientes
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                📦 Produtos & Estoque
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                💸 Despesas & Faturas Fixas
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                💼 Status do Caixa & Sessões
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                👤 Equipe & Atendentes
              </span>
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 flex items-center gap-1.5">
                🎯 Metas & Lembretes
              </span>
            </div>
          </div>

          {/* TWO PROMINENT BUTTONS */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Button 1: BAIXAR BACKUP DO SISTEMA */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-cyan-950/40 via-slate-900/90 to-slate-950 border border-cyan-500/30 hover:border-cyan-400 transition-all shadow-lg flex flex-col justify-between space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-cyan-400 font-black text-xs uppercase tracking-wider">
                  <Download className="h-4 w-4" />
                  <span>Exportação Consolidada</span>
                </div>
                <h5 className="text-base font-extrabold text-white">
                  Exportar Backup Completo
                </h5>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Gera e baixa um arquivo único contendo todos os clientes, produtos, histórico total de vendas/pedidos, despesas, caixa e logotipo em Base64.
                </p>
              </div>

              <button
                type="button"
                onClick={handleExportBackup}
                disabled={exporting}
                className="w-full py-4 px-6 rounded-xl bg-gradient-to-r from-cyan-500 via-teal-500 to-brand-cyan hover:brightness-110 active:scale-95 text-slate-950 font-black text-xs uppercase tracking-widest shadow-xl shadow-cyan-500/20 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 transition-all"
              >
                {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 stroke-[2.5]" />}
                <span>BAIXAR BACKUP DO SISTEMA</span>
              </button>
            </div>

            {/* Button 2: CARREGAR / RESTAURAR BACKUP */}
            <div className="p-5 rounded-2xl bg-gradient-to-br from-pink-950/40 via-slate-900/90 to-slate-950 border border-brand-magenta/30 hover:border-brand-magenta transition-all shadow-lg flex flex-col justify-between space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-brand-magenta font-black text-xs uppercase tracking-wider">
                  <Upload className="h-4 w-4" />
                  <span>Restauração Segura</span>
                </div>
                <h5 className="text-base font-extrabold text-white">
                  Restaurar do Arquivo (.json)
                </h5>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Selecione o arquivo de backup para validar a integridade dos dados e restaurar com tela de confirmação no banco SuperDB e no navegador.
                </p>
              </div>

              <button
                type="button"
                onClick={() => backupFileInputRef.current?.click()}
                disabled={importing || isConfirmingRestore}
                className="w-full py-4 px-6 rounded-xl bg-gradient-to-r from-pink-600 via-rose-600 to-brand-magenta hover:brightness-110 active:scale-95 text-white font-black text-xs uppercase tracking-widest shadow-xl shadow-brand-magenta/30 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 transition-all"
              >
                {importing ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4 stroke-[2.5]" />}
                <span>CARREGAR / RESTAURAR BACKUP</span>
              </button>
            </div>
          </div>
        </div>

        {/* 2. HISTÓRICO DE BACKUPS SALVOS NA NUVEM (SUPERDB) */}
        <div className="bg-slate-950/80 border border-slate-850 rounded-2xl p-3.5 md:p-6 space-y-3.5 md:space-y-4 shadow-xl">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-3 border-b border-slate-850 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-pink-500/15 border border-pink-500/30 text-pink-400">
                <Database className="h-4 w-4" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-white uppercase tracking-wider flex items-center gap-2">
                  Histórico de Cópias Salvas na Nuvem
                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                    {Array.isArray(cloudBackups) ? cloudBackups.length : 0}
                  </span>
                </h4>
                <p className="text-xs text-slate-400">
                  Cópias consolidadas armazenadas na nuvem para download ou restauração rápida entre estações de trabalho.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Nuvem Ativa
              </span>
              {loadingCloudBackups && (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-brand-cyan" />
              )}
            </div>
          </div>

          <div className="max-h-[260px] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
            {(!Array.isArray(cloudBackups) || cloudBackups.length === 0) ? (
              <div className="p-8 text-center text-slate-500 text-xs font-mono border border-dashed border-slate-850 rounded-xl bg-slate-950">
                Nenhum arquivo de backup encontrado na nuvem. Ao clicar em "BAIXAR BACKUP DO SISTEMA", uma cópia também é sincronizada automaticamente na nuvem.
              </div>
            ) : (
              (Array.isArray(cloudBackups) ? cloudBackups : []).map((item) => (
                <div
                  key={item.id}
                  className="p-3 bg-slate-900/90 border border-slate-800 hover:border-slate-700 rounded-xl flex items-center justify-between gap-3 transition-colors shadow-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="p-2 rounded-lg bg-pink-500/15 border border-pink-500/30 text-pink-400 shrink-0">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-200 truncate font-mono">
                        {item.titulo}
                      </p>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {new Date(item.created_at).toLocaleString("pt-BR")}
                        {item.valor ? ` • ${(item.valor / 1024).toFixed(1)} KB` : ""}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRestoreCloudItem(item)}
                      className="py-1 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 hover:bg-emerald-500/25 text-emerald-400 text-[11px] font-extrabold uppercase transition-all cursor-pointer"
                    >
                      RESTAURAR
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadCloudItem(item)}
                      title="Baixar Arquivo JSON"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-brand-cyan hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCloudItem(item.id)}
                      title="Excluir Cópia da Nuvem"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* ⚠️ ZONA DE PERIGO - RESETAR DADOS DO SISTEMA */}
      <div className="mt-8 p-5 bg-red-950/25 border-2 border-red-900/50 rounded-2xl space-y-4 shadow-xl">
        <div className="flex items-center gap-3 border-b border-red-900/40 pb-3">
          <div className="p-2.5 rounded-xl bg-red-500/20 border border-red-500/40 text-red-500 animate-pulse">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              Zona de Perigo - Resetar Dados do Sistema
            </h3>
            <p className="text-xs text-red-300/80">
              Ações críticas e irreversíveis para limpeza completa de registros e histórico.
            </p>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-white">Zerar / Resetar Todos os Dados</h4>
            <p className="text-xs text-slate-400 max-w-xl leading-relaxed">
              Esta ação apaga permanentemente vendas, orçamentos, despesas, fluxo de caixa, metas, produtos, clientes e histórico de sessões. O perfil da empresa e o login serão mantidos.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setResetConfirmText("");
              setShowResetModal(true);
            }}
            className="w-full md:w-auto justify-center px-5 py-3 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all duration-200 cursor-pointer shadow-lg shadow-red-950/60 shrink-0 flex items-center gap-2"
          >
            <ServerCrash className="h-4 w-4" />
            <span>Zerar / Resetar Todos os Dados</span>
          </button>
        </div>
      </div>

      {/* 💾 FOOTER SAVE BUTTON */}
      <div className="pt-4 md:pt-6 border-t border-slate-800 flex justify-end">
        <button
          type="button"
          onClick={handleSave}
          disabled={savingProfile}
          className="w-full md:w-auto justify-center flex items-center gap-2 py-3 px-8 rounded-xl font-bold text-white bg-gradient-to-r from-brand-magenta to-brand-magenta/80 shadow-lg shadow-brand-magenta/20 cursor-pointer hover:brightness-110 active:scale-95 transition-all text-sm font-sans disabled:opacity-50"
        >
          {savingProfile ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          <span>{savingProfile ? "Salvando..." : "Salvar Registro de Empresa"}</span>
        </button>
      </div>
        </>
      )}

      {companyViewTab === "notificacoes" && (
        <div className="space-y-4 md:space-y-6">
          <AutoNotificationsPanel
            overduePickupAlertEnabled={overduePickupAlertEnabled}
            onChangeOverduePickupEnabled={setOverduePickupAlertEnabled}
            overduePickupAlertMessage={overduePickupAlertMessage}
            onChangeOverduePickupMessage={setOverduePickupAlertMessage}
            todayDeliveryAlertEnabled={todayDeliveryAlertEnabled}
            onChangeTodayDeliveryEnabled={setTodayDeliveryAlertEnabled}
            todayDeliveryAlertMessage={todayDeliveryAlertMessage}
            onChangeTodayDeliveryMessage={setTodayDeliveryAlertMessage}
            cashClosingReminderEnabled={cashClosingReminderEnabled}
            onChangeCashClosingEnabled={setCashClosingReminderEnabled}
            cashClosingReminderTime={cashClosingReminderTime}
            onChangeCashClosingTime={setCashClosingReminderTime}
            cashClosingReminderMessage={cashClosingReminderMessage}
            onChangeCashClosingMessage={setCashClosingReminderMessage}
            defaultClosingTime={closingTime || "18:00"}
            onTestCashClosingReminder={handleTestCashClosingReminder}
            onPersistPartial={handleSaveAutoNotificationSetting}
            savingKey={savingAutoNotifKey}
            feedbackBanner={autoNotifFeedback}
            soundEnabled={soundEnabled}
            onToggleSound={onToggleSound}
            companyName={tradingName || company.tradingName}
          />

          <NotificationCenterSection
            currentUser={currentUser}
            company={company}
            soundEnabled={soundEnabled}
            onToggleSound={onToggleSound}
            goalsReminderEnabled={goalsReminderEnabled}
            onToggleGoalsReminder={() => setGoalsReminderEnabled(!goalsReminderEnabled)}
            goalsReminderTime={goalsReminderTime}
            onChangeGoalsReminderTime={setGoalsReminderTime}
            cashClosingReminderEnabled={cashClosingReminderEnabled}
            cashClosingReminderTime={cashClosingReminderTime}
            onTestCashClosingReminder={handleTestCashClosingReminder}
            addToast={addToast}
          />
        </div>
      )}

      {/* 📋 MODAL DE CONFIRMAÇÃO DE RESTAURAÇÃO DE BACKUP */}
      {backupPreview && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 md:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-750 rounded-2xl max-w-2xl w-full p-4 md:p-7 shadow-2xl space-y-4 md:space-y-6 max-h-[92dvh] md:max-h-[92vh] overflow-y-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-gradient-to-br from-brand-magenta/20 to-brand-cyan/20 border border-brand-cyan/30 text-brand-cyan">
                  <Database className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white flex items-center gap-2">
                    Confirmar Restauração de Backup
                  </h3>
                  <p className="text-xs text-slate-400">
                    Revise os dados e o logotipo identificados antes de aplicar a restauração no sistema.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBackupPreview(null)}
                disabled={isConfirmingRestore}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* File Details Chip */}
            <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-300">
                <FileCheck className="h-4 w-4 text-emerald-400" />
                <span>Arquivo: <strong className="text-white font-mono">{backupPreview.fileName}</strong></span>
              </div>
              <div className="flex items-center gap-3 text-slate-400 font-mono text-[11px]">
                <span>Tamanho: <strong className="text-brand-cyan">{backupPreview.fileSize}</strong></span>
                {backupPreview.exportedAt && (
                  <span>Exportado em: <strong className="text-slate-300">{new Date(backupPreview.exportedAt).toLocaleDateString("pt-BR")}</strong></span>
                )}
              </div>
            </div>

            {/* Identified Company Profile & Logo Card */}
            <div className="p-4 bg-slate-950/90 rounded-xl border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-brand-magenta" />
                  Perfil da Empresa Identificado
                </span>
                {backupPreview.companyLogo ? (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                    <CheckCircle className="h-3 w-3" /> Logotipo Pronto
                  </span>
                ) : (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                    Sem Logotipo
                  </span>
                )}
              </div>

              <div className="flex items-center gap-4 pt-1">
                <div className="w-16 h-16 flex items-center justify-center shrink-0 bg-transparent" style={{ background: "transparent" }}>
                  {backupPreview.companyLogo ? (
                    <img
                      src={backupPreview.companyLogo}
                      alt="Logo Empresa"
                      style={{ background: "transparent" }}
                      className="max-h-full max-w-full object-contain bg-transparent"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center">
                      <Building2 className="h-7 w-7 text-slate-600" />
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <h4 className="text-base font-extrabold text-white">
                    {backupPreview.companyName}
                  </h4>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                    {backupPreview.cnpjCpf && <span>CNPJ/CPF: <strong className="text-slate-200">{backupPreview.cnpjCpf}</strong></span>}
                    {backupPreview.phone && <span>Tel: <strong className="text-slate-200">{backupPreview.phone}</strong></span>}
                    {(backupPreview.city || backupPreview.state) && (
                      <span>Cidade: <strong className="text-slate-200">{backupPreview.city} {backupPreview.state ? `- ${backupPreview.state}` : ""}</strong></span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Identified Data Grid */}
            <div className="space-y-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Resumo dos Dados que Serão Restaurados
              </span>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 md:gap-3">
                <div className="p-3 bg-slate-950/70 border border-slate-850 rounded-xl">
                  <div className="flex items-center gap-2 text-cyan-400 text-xs font-semibold">
                    <Package className="h-4 w-4" />
                    <span>Produtos</span>
                  </div>
                  <p className="text-lg font-bold text-white mt-1 font-mono">
                    {backupPreview.productsCount}
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-850 rounded-xl">
                  <div className="flex items-center gap-2 text-pink-400 text-xs font-semibold">
                    <ShoppingCart className="h-4 w-4" />
                    <span>Vendas & Pedidos</span>
                  </div>
                  <p className="text-lg font-bold text-white mt-1 font-mono">
                    {backupPreview.salesCount}
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-850 rounded-xl">
                  <div className="flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                    <Users className="h-4 w-4" />
                    <span>Clientes</span>
                  </div>
                  <p className="text-lg font-bold text-white mt-1 font-mono">
                    {backupPreview.clientsCount}
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-850 rounded-xl">
                  <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold">
                    <Receipt className="h-4 w-4" />
                    <span>Despesas</span>
                  </div>
                  <p className="text-lg font-bold text-white mt-1 font-mono">
                    {backupPreview.expensesCount}
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-850 rounded-xl">
                  <div className="flex items-center gap-2 text-blue-400 text-xs font-semibold">
                    <UserCheck className="h-4 w-4" />
                    <span>Sub-usuários</span>
                  </div>
                  <p className="text-lg font-bold text-white mt-1 font-mono">
                    {backupPreview.subUsersCount}
                  </p>
                </div>

                <div className="p-3 bg-slate-950/70 border border-slate-850 rounded-xl">
                  <div className="flex items-center gap-2 text-purple-400 text-xs font-semibold">
                    <Calendar className="h-4 w-4" />
                    <span>Contas / Lembretes</span>
                  </div>
                  <p className="text-lg font-bold text-white mt-1 font-mono">
                    {backupPreview.billsCount + backupPreview.remindersCount}
                  </p>
                </div>
              </div>
            </div>

            {/* Informative Synchronicity Alert */}
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/25 rounded-xl text-emerald-300 text-xs flex items-start gap-2.5">
              <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <span className="font-bold text-white">Atualização Imediata em Tempo Real:</span>
                <p className="text-slate-300 text-[11px] leading-relaxed">
                  Ao confirmar, os dados e o logotipo serão salvos tanto no banco de dados SuperDB quanto no navegador. O logotipo e todos os registros reaparecerão instantaneamente no topo esquerdo e em todas as abas, sem necessidade de reiniciar o navegador.
                </p>
              </div>
            </div>

            {/* Live Countdown & Progress Indicator Panel */}
            {isConfirmingRestore && (
              <div className="p-4 bg-gradient-to-r from-slate-900 via-slate-950 to-slate-900 border border-brand-cyan/50 rounded-xl space-y-3 shadow-xl shadow-cyan-950/40 animate-in fade-in duration-200">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-brand-cyan/15 rounded-lg border border-brand-cyan/30 text-brand-cyan animate-pulse">
                      <Clock className="h-5 w-5" />
                    </div>
                    <div>
                      <span className="text-xs font-bold text-white uppercase tracking-wider block">
                        Restauração em Andamento
                      </span>
                      <span className="text-[11px] text-brand-cyan font-medium">
                        {restoreStepText || "Sincronizando banco de dados e registros..."}
                      </span>
                    </div>
                  </div>

                  {/* Reloginho / Cronômetro Decrescente */}
                  <div className="flex items-center gap-2.5 bg-slate-950 px-3.5 py-1.5 rounded-lg border border-brand-cyan/60 shadow-inner">
                    <Clock className="h-4 w-4 text-brand-cyan animate-spin" style={{ animationDuration: "3s" }} />
                    <div className="text-right">
                      <div className="text-[9px] text-slate-400 font-bold uppercase tracking-wider leading-none">
                        Tempo Estimado
                      </div>
                      <div className="text-base font-black font-mono text-emerald-400 leading-tight">
                        00:0{restoreCountdown}s
                      </div>
                    </div>
                  </div>
                </div>

                {/* Barra de Progresso com Porcentagem */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-mono text-slate-400">
                    <span>Progresso da Restauração</span>
                    <span className="text-brand-cyan font-bold">{restoreProgress}%</span>
                  </div>
                  <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden p-0.5 border border-slate-700">
                    <div 
                      className="h-full bg-gradient-to-r from-brand-cyan via-teal-400 to-emerald-400 rounded-full transition-all duration-300 shadow-md shadow-cyan-500/50"
                      style={{ width: `${restoreProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setBackupPreview(null)}
                disabled={isConfirmingRestore}
                className="py-2.5 px-5 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 font-bold text-xs uppercase cursor-pointer transition-all disabled:opacity-50"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleConfirmRestore}
                disabled={isConfirmingRestore}
                className="py-2.5 px-6 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:brightness-110 text-white font-extrabold text-xs uppercase shadow-lg shadow-emerald-600/20 flex items-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              >
                {isConfirmingRestore ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-brand-cyan" />
                    <span>Restaurando... (00:0{restoreCountdown}s)</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="h-4 w-4" />
                    <span>Confirmar e Restaurar Dados</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 📄 MODAL SCRIPT SQL NUVEM */}
      {showSqlScriptModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-2.5 md:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-slate-750 rounded-2xl max-w-2xl w-full p-4 md:p-6 shadow-2xl space-y-4 md:space-y-5 max-h-[92dvh] md:max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan">
                  <FileText className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    Script SQL Nuvem (Estrutura SuperDB)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Estrutura de tabelas para importação e restauração completa de dados no PostgreSQL/SuperDB.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSqlScriptModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
                <span>SQL DDL - PostgreSQL / SuperDB</span>
                <button
                  type="button"
                  onClick={handleCopySqlScript}
                  className="px-3 py-1 bg-brand-cyan/20 border border-brand-cyan/40 hover:bg-brand-cyan/30 text-brand-cyan rounded-lg font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{sqlCopied ? "Copiado!" : "Copiar Script SQL"}</span>
                </button>
              </div>
              <pre className="p-4 bg-slate-950 rounded-xl border border-slate-800 text-slate-300 text-xs font-mono overflow-x-auto max-h-[320px] select-all leading-relaxed">
{superdbSqlScript}
              </pre>
            </div>

            <div className="p-3.5 bg-slate-950/60 rounded-xl border border-slate-800 text-xs text-slate-400 flex items-start gap-2.5">
              <CheckCircle className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>
                Este script é executado automaticamente pelo aplicativo no SuperDB para garantir que todas as tabelas (`company_profile`, `caixa_status`, `sessoes_caixa`, `meus_dados`, etc.) existam.
              </span>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowSqlScriptModal(false)}
                className="py-2.5 px-6 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs uppercase cursor-pointer transition-all"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🛑 MODAL DE CONFIRMAÇÃO SEGURA DE RESET (ZERAR DADOS) */}
      {showResetModal && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-2.5 md:p-4 bg-black/85 backdrop-blur-md animate-fadeIn">
          <div className="bg-slate-900 border border-red-900/60 rounded-2xl max-w-lg w-full p-4 md:p-6 shadow-2xl space-y-4 md:space-y-5 max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-red-500/20 border border-red-500/40 text-red-400">
                  <AlertTriangle className="h-6 w-6 animate-bounce" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Zerar Todos os Dados do Sistema
                  </h3>
                  <p className="text-xs text-red-400 font-medium">
                    Atenção: Esta operação é irreversível!
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isResetting) {
                    setShowResetModal(false);
                    setResetConfirmText("");
                  }
                }}
                disabled={isResetting}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <p>
                Você está prestes a apagar todas as <strong>vendas, orçamentos, despesas, fluxo de caixa, metas, produtos, clientes e histórico de sessões</strong> do banco de dados e do armazenamento local.
              </p>
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Recomendamos baixar uma cópia de segurança antes de prosseguir.</span>
              </div>
            </div>

            {/* Optional backup download button inside modal */}
            <div>
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={exporting || isResetting}
                className="w-full py-2.5 px-4 bg-slate-800 hover:bg-slate-755 border border-slate-700 text-slate-200 rounded-xl text-xs font-bold uppercase transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {exporting ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4 text-brand-cyan" />}
                <span>Baixar Backup antes de Apagar (.json)</span>
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800">
              <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block">
                Digite exatamente a palavra <strong className="text-red-400 font-mono">ZERAR</strong> para confirmar:
              </label>
              <input
                type="text"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                disabled={isResetting}
                placeholder="Digite ZERAR aqui..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-red-500 transition-all placeholder:text-slate-600 uppercase"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowResetModal(false);
                  setResetConfirmText("");
                }}
                disabled={isResetting}
                className="py-2.5 px-4 rounded-xl border border-slate-700 hover:bg-slate-800 text-slate-300 font-bold text-xs uppercase cursor-pointer transition-all disabled:opacity-50"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={handleConfirmReset}
                disabled={resetConfirmText.trim().toUpperCase() !== "ZERAR" || isResetting}
                className="py-2.5 px-5 rounded-xl bg-red-600 hover:bg-red-500 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-black text-xs uppercase tracking-wider shadow-lg shadow-red-950/50 flex items-center gap-2 cursor-pointer transition-all"
              >
                {isResetting ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin text-white" />
                    <span>Zerando Sistema...</span>
                  </>
                ) : (
                  <>
                    <ServerCrash className="h-4 w-4" />
                    <span>Zerar Todos os Dados</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
