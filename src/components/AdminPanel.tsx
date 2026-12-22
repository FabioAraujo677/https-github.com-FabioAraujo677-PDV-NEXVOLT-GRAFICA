import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Trash2,
  RefreshCw,
  Clock,
  Search,
  Infinity as InfinityIcon,
  Sparkles,
  Calendar,
  CalendarPlus,
  AlertCircle,
  MessageSquare,
  Settings,
  Send,
  Lock,
  Unlock,
  Users,
  Volume2,
  UserPlus,
  Pencil,
  ChevronDown,
  ChevronRight,
  Building2,
  Crown,
  X,
  AlertTriangle,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  dbCreateCompanyAccountAsMaster,
  dbGetSupportConfig,
  dbSaveSupportConfig,
  dbSignIn,
} from "../superdb";
import { SupportConfig } from "../types";
import { dedupeById } from "../utils/dedupe";
import {
  SupportMessageRecord,
  fetchAllSupportMessagesForMaster,
  replySupportMessage,
  isSafeSupportMediaUrl,
} from "../utils/supportMessagesDb";
import {
  MASTER_ADMIN_EMAIL,
  MasterAccountStatusKind,
  MasterCompanyAccount,
  MasterSubUser,
  calcRemainingDaysRounded,
  ensureMasterAuthenticatedSession,
  fetchMasterHierarchy,
  isStrictMasterEmail,
  masterAddDaysToCompany,
  masterDeleteCompanyRoot,
  masterDeleteSubUser,
  masterSetCompanyStatus,
  masterUpdateCompanyAccount,
  masterUpdateSubUser,
} from "../utils/masterAdminDb";

const DAY_MS = 24 * 60 * 60 * 1000;

interface FeedbackBanner {
  type: "success" | "error";
  message: string;
}

function isoToYmd(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function daysFromNowToYmd(days: number): string {
  const safe = Math.max(0, Math.round(days));
  return new Date(Date.now() + safe * DAY_MS).toISOString().slice(0, 10);
}

function ymdToDaysFromNow(ymd: string): number {
  if (!ymd) return 0;
  const parsed = new Date(`${ymd}T23:59:59.000Z`).getTime();
  if (Number.isNaN(parsed)) return 0;
  return Math.max(0, Math.round((parsed - Date.now()) / DAY_MS));
}

function isSafeHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function AdminPanel({
  isMasterUser,
  currentUserEmail,
  initialTab,
  onPendingSupportChange,
}: {
  isMasterUser: boolean;
  currentUserEmail?: string;
  initialTab?: "usuarios" | "suporte_mensagens" | "suporte_config";
  onPendingSupportChange?: (count: number) => void;
}) {
  // Bloqueio rígido: apenas vendas.impactodigital2@gmail.com
  const isAuthorized = Boolean(isMasterUser && isStrictMasterEmail(currentUserEmail));

  // Abas principais
  const [activeTab, setActiveTab] = useState<
    "usuarios" | "suporte_mensagens" | "suporte_config"
  >(initialTab || "usuarios");

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Sessão SuperDB Auth (role authenticated obrigatória para UPDATE/DELETE)
  const [masterAuthStatus, setMasterAuthStatus] = useState<
    "checking" | "authenticated" | "unauthenticated"
  >("checking");
  const [masterAuthError, setMasterAuthError] = useState<string | null>(null);
  const [reauthPassword, setReauthPassword] = useState("");
  const [reauthLoading, setReauthLoading] = useState(false);
  const [reauthError, setReauthError] = useState<string | null>(null);

  // Dados hierárquicos
  const [accounts, setAccounts] = useState<MasterCompanyAccount[]>([]);
  const [orphanSubUsers, setOrphanSubUsers] = useState<MasterSubUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [banner, setBanner] = useState<FeedbackBanner | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Filtros e expansão
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "blocked_or_expired" | MasterAccountStatusKind
  >("all");
  const [expandedCompanyIds, setExpandedCompanyIds] = useState<
    Record<string, boolean>
  >({});

  // Modal: Editar Gráfica
  const [editingCompany, setEditingCompany] =
    useState<MasterCompanyAccount | null>(null);
  const [editCompanyName, setEditCompanyName] = useState("");
  const [editOwnerName, setEditOwnerName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editStatus, setEditStatus] = useState<
    "trial" | "active" | "blocked" | "lifetime"
  >("trial");
  const [editExpiresYmd, setEditExpiresYmd] = useState("");
  const [editRemainingDays, setEditRemainingDays] = useState("15");
  const [savingCompany, setSavingCompany] = useState(false);

  // Modal: Dar + Dias de Teste / Assinatura
  const [addDaysTarget, setAddDaysTarget] =
    useState<MasterCompanyAccount | null>(null);
  const [customDaysInput, setCustomDaysInput] = useState("15");
  const [savingDays, setSavingDays] = useState(false);

  // Modal: Confirmar Exclusão da Raiz (Gráfica)
  const [deleteCompanyTarget, setDeleteCompanyTarget] =
    useState<MasterCompanyAccount | null>(null);
  const [deletingCompany, setDeletingCompany] = useState(false);

  // Modal: Editar Sub-usuário
  const [editingSubUser, setEditingSubUser] = useState<MasterSubUser | null>(
    null
  );
  const [subName, setSubName] = useState("");
  const [subEmail, setSubEmail] = useState("");
  const [subUsername, setSubUsername] = useState("");
  const [subRole, setSubRole] = useState("atendente");
  const [subIsBlocked, setSubIsBlocked] = useState(false);
  const [savingSubUser, setSavingSubUser] = useState(false);

  // Modal: Confirmar Exclusão de Sub-usuário
  const [deleteSubTarget, setDeleteSubTarget] = useState<MasterSubUser | null>(
    null
  );
  const [deletingSub, setDeletingSub] = useState(false);

  // Modal: Nova Gráfica / Dono
  const [showNewCompanyModal, setShowNewCompanyModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUsername, setNewUsername] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [creatingCompany, setCreatingCompany] = useState(false);

  // Estados de Suporte (conectado diretamente à tabela support_messages)
  const [supportMessages, setSupportMessages] = useState<SupportMessageRecord[]>([]);
  const [supportLoadError, setSupportLoadError] = useState<string | null>(null);
  const [loadingFeedbacks, setLoadingFeedbacks] = useState(false);
  const [supportConfig, setSupportConfig] = useState<SupportConfig | null>(
    null
  );
  const [savingConfig, setSavingConfig] = useState(false);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [submittingReply, setSubmittingReply] = useState<
    Record<string, boolean>
  >({});
  const [feedbackFilter, setFeedbackFilter] = useState<"all" | "unanswered">(
    "unanswered"
  );
  const [supportLightboxUrl, setSupportLightboxUrl] = useState<string | null>(
    null
  );

  const showBanner = useCallback(
    (type: "success" | "error", message: string) => {
      setBanner({ type, message });
    },
    []
  );

  const loadHierarchy = useCallback(async () => {
    if (!isAuthorized) return;
    setLoading(true);
    setLoadError(null);
    setMasterAuthStatus("checking");

    const authCheck = await ensureMasterAuthenticatedSession();
    if (!authCheck.authenticated) {
      setMasterAuthStatus("unauthenticated");
      setMasterAuthError(
        authCheck.error ||
          "Sessão Master sem autenticação ativa (role authenticated) no SuperDB."
      );
      setAccounts([]);
      setOrphanSubUsers([]);
      setLoading(false);
      return;
    }

    setMasterAuthStatus("authenticated");
    setMasterAuthError(null);

    const res = await fetchMasterHierarchy();
    if (res.authRequired) {
      setMasterAuthStatus("unauthenticated");
      setMasterAuthError(res.error || "Reautenticação Master necessária no SuperDB.");
      setAccounts([]);
      setOrphanSubUsers([]);
      setLoading(false);
      return;
    }

    setAccounts(
      dedupeById(res.accounts || []).map((acc) => ({
        ...acc,
        subUsers: dedupeById(acc.subUsers || []),
      }))
    );
    setOrphanSubUsers(dedupeById(res.orphanSubUsers || []));
    if (res.error) {
      setLoadError(res.error);
    }
    setLoading(false);
  }, [isAuthorized]);

  const handleMasterReauth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reauthPassword) {
      setReauthError("Digite a senha da conta Master para autenticar no SuperDB.");
      return;
    }
    setReauthLoading(true);
    setReauthError(null);
    try {
      const { user, error } = await dbSignIn(MASTER_ADMIN_EMAIL, reauthPassword);
      if (error || !user) {
        setReauthError(error || "Falha ao autenticar conta Master no SuperDB Auth.");
        return;
      }
      const check = await ensureMasterAuthenticatedSession();
      if (!check.authenticated) {
        setReauthError(
          check.error || "Sessão authenticated não confirmada pelo SuperDB."
        );
        return;
      }
      setReauthPassword("");
      setMasterAuthStatus("authenticated");
      setMasterAuthError(null);
      showBanner(
        "success",
        "Sessão Master autenticada no SuperDB Auth (role authenticated ativa)."
      );
      await Promise.all([loadHierarchy(), loadSupportData(false)]);
    } catch (err: any) {
      setReauthError(err?.message || "Erro ao autenticar sessão Master.");
    } finally {
      setReauthLoading(false);
    }
  };

  const loadSupportData = useCallback(
    async (silent = false) => {
      if (!isAuthorized) return;
      if (!silent) setLoadingFeedbacks(true);
      try {
        const [msgRes, cfg] = await Promise.all([
          fetchAllSupportMessagesForMaster(),
          supportConfig ? Promise.resolve(supportConfig) : dbGetSupportConfig(),
        ]);
        setSupportMessages(dedupeById(msgRes.messages || []));
        setSupportLoadError(msgRes.error || null);
        onPendingSupportChange?.(msgRes.pendingCount);
        if (cfg && !supportConfig) setSupportConfig(cfg);
      } catch (e: any) {
        setSupportLoadError(
          e?.message || "Erro ao carregar chamados de support_messages."
        );
      } finally {
        if (!silent) setLoadingFeedbacks(false);
      }
    },
    [isAuthorized, onPendingSupportChange, supportConfig]
  );

  useEffect(() => {
    if (!isAuthorized) return;
    loadHierarchy();
    void loadSupportData(false);
  }, [isAuthorized, loadHierarchy]);

  // Atualização automática a cada 10s enquanto estiver na aba SUPORTE
  useEffect(() => {
    if (!isAuthorized || activeTab !== "suporte_mensagens") return;
    const interval = setInterval(() => {
      void loadSupportData(true);
    }, 10000);
    return () => clearInterval(interval);
  }, [isAuthorized, activeTab, loadSupportData]);

  // Auto-esconder apenas banner de sucesso após 6s; erros ficam visíveis até o usuário fechar
  useEffect(() => {
    if (!banner || banner.type === "error") return;
    const t = setTimeout(() => setBanner(null), 6000);
    return () => clearTimeout(t);
  }, [banner]);

  // KPIs
  const stats = useMemo(() => {
    let active = 0;
    let trial = 0;
    let blocked = 0;
    let expired = 0;
    let lifetime = 0;
    let totalSubUsers = orphanSubUsers.length;

    for (const acc of accounts) {
      totalSubUsers += acc.subUsers.length;
      if (acc.statusKind === "lifetime") lifetime++;
      else if (acc.statusKind === "active") active++;
      else if (acc.statusKind === "trial") trial++;
      else if (acc.statusKind === "blocked") blocked++;
      else if (acc.statusKind === "expired") expired++;
    }

    return {
      totalCompanies: accounts.length,
      totalSubUsers,
      active,
      trial,
      blocked,
      expired,
      lifetime,
    };
  }, [accounts, orphanSubUsers]);

  // Contas filtradas (busca também encontra se algum sub-usuário der match)
  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (statusFilter === "blocked_or_expired") {
        if (acc.statusKind !== "blocked" && acc.statusKind !== "expired") {
          return false;
        }
      } else if (statusFilter !== "all" && acc.statusKind !== statusFilter) {
        return false;
      }
      if (!q) return true;
      const matchesCompany =
        acc.companyName.toLowerCase().includes(q) ||
        acc.ownerName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q) ||
        acc.username.toLowerCase().includes(q) ||
        String(acc.phone || "")
          .toLowerCase()
          .includes(q);
      if (matchesCompany) return true;

      return acc.subUsers.some(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.email.toLowerCase().includes(q) ||
          s.username.toLowerCase().includes(q) ||
          s.role.toLowerCase().includes(q)
      );
    });
  }, [accounts, search, statusFilter]);

  const unansweredCount = useMemo(
    () => supportMessages.filter((m) => m.status === "pending").length,
    [supportMessages]
  );

  // Ações de expansão
  const toggleExpandCompany = (id: string) => {
    setExpandedCompanyIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Abrir modal de edição de gráfica
  const openEditCompanyModal = (acc: MasterCompanyAccount) => {
    setEditingCompany(acc);
    setEditCompanyName(acc.companyName);
    setEditOwnerName(acc.ownerName);
    setEditEmail(acc.email);
    const normalizedStatus: "trial" | "active" | "blocked" | "lifetime" =
      acc.statusKind === "expired" ? "trial" : acc.statusKind;
    setEditStatus(normalizedStatus);

    const existingIso =
      normalizedStatus === "active"
        ? acc.paidUntil || acc.expiresAt || acc.trialEndsAt
        : acc.expiresAt || acc.trialEndsAt || acc.paidUntil;

    if (normalizedStatus === "lifetime") {
      setEditExpiresYmd("");
      setEditRemainingDays("9999");
    } else if (normalizedStatus === "blocked") {
      const yesterdayYmd = new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);
      const ymd = existingIso && ymdToDaysFromNow(isoToYmd(existingIso)) === 0 ? isoToYmd(existingIso) : yesterdayYmd;
      setEditExpiresYmd(ymd);
      setEditRemainingDays("0");
    } else if (existingIso) {
      const ymd = isoToYmd(existingIso);
      setEditExpiresYmd(ymd);
      setEditRemainingDays(String(ymdToDaysFromNow(ymd)));
    } else {
      const fallbackDays = normalizedStatus === "active" ? 30 : 15;
      setEditRemainingDays(String(fallbackDays));
      setEditExpiresYmd(daysFromNowToYmd(fallbackDays));
    }
  };

  const handleEditDaysChange = (val: string) => {
    setEditRemainingDays(val);
    const num = Number(val);
    if (val.trim() !== "" && Number.isFinite(num) && num >= 0 && num <= 3650) {
      setEditExpiresYmd(daysFromNowToYmd(Math.round(num)));
    }
  };

  const handleEditDateChange = (ymd: string) => {
    setEditExpiresYmd(ymd);
    if (ymd) {
      setEditRemainingDays(String(ymdToDaysFromNow(ymd)));
    }
  };

  const handleSaveCompanyEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCompany) return;
    setSavingCompany(true);
    setBanner(null);

    const res = await masterUpdateCompanyAccount(editingCompany, {
      companyName: editCompanyName,
      ownerName: editOwnerName,
      email: editEmail,
      statusKind: editStatus,
      expiresDateYmd: editStatus === "lifetime" ? "" : editExpiresYmd,
    });

    setSavingCompany(false);
    if (!res.success) {
      if (res.authRequired) {
        setMasterAuthStatus("unauthenticated");
        setMasterAuthError(res.error || null);
      }
      showBanner("error", res.error || "Falha ao atualizar gráfica no SuperDB.");
      return;
    }

    setEditingCompany(null);
    showBanner(
      "success",
      `Gráfica "${editCompanyName.trim()}" atualizada com sucesso no SuperDB.`
    );
    await loadHierarchy();
  };

  // Ação: Dar + Dias
  const handleConfirmAddDays = async (daysToAdd: number) => {
    if (!addDaysTarget) return;
    const safeDays = Math.round(Number(daysToAdd));
    if (!Number.isFinite(safeDays) || safeDays <= 0 || safeDays > 3650) {
      showBanner("error", "Informe uma quantidade válida de dias (1 a 3650).");
      return;
    }
    setSavingDays(true);
    setBanner(null);
    const res = await masterAddDaysToCompany(addDaysTarget, safeDays);
    setSavingDays(false);

    if (!res.success) {
      if (res.authRequired) {
        setMasterAuthStatus("unauthenticated");
        setMasterAuthError(res.error || null);
      }
      showBanner("error", res.error || "Erro ao adicionar dias no SuperDB.");
      return;
    }

    const formatted = res.newDateIso
      ? new Date(res.newDateIso).toLocaleDateString("pt-BR")
      : "";
    const targetName = addDaysTarget.companyName;
    setAddDaysTarget(null);
    showBanner(
      "success",
      `+${safeDays} dias adicionados para "${targetName}"${formatted ? ` (novo vencimento: ${formatted})` : ""}.`
    );
    await loadHierarchy();
  };

  // Ação rápida de status (Ativar / Bloquear / Liberar / Vitalício)
  const handleQuickStatus = async (
    acc: MasterCompanyAccount,
    target: "active" | "blocked" | "trial" | "lifetime",
    label: string
  ) => {
    setActionLoadingId(acc.id);
    setBanner(null);
    const res = await masterSetCompanyStatus(acc, target);
    setActionLoadingId(null);

    if (!res.success) {
      if (res.authRequired) {
        setMasterAuthStatus("unauthenticated");
        setMasterAuthError(res.error || null);
      }
      showBanner(
        "error",
        res.error || `Erro ao alterar status de "${acc.companyName}" no SuperDB.`
      );
      return;
    }

    showBanner("success", `"${acc.companyName}" marcado como ${label} no SuperDB.`);
    await loadHierarchy();
  };

  // Ação: Excluir Gráfica da Raiz
  const handleConfirmDeleteCompany = async () => {
    if (!deleteCompanyTarget) return;
    setDeletingCompany(true);
    setBanner(null);

    const res = await masterDeleteCompanyRoot(deleteCompanyTarget);
    setDeletingCompany(false);

    if (!res.success) {
      if (res.authRequired) {
        setMasterAuthStatus("unauthenticated");
        setMasterAuthError(res.error || null);
      }
      showBanner(
        "error",
        res.error || `Erro ao excluir "${deleteCompanyTarget.companyName}" no SuperDB.`
      );
      return;
    }

    const deletedName = deleteCompanyTarget.companyName;
    setDeleteCompanyTarget(null);
    showBanner(
      "success",
      `Gráfica "${deletedName}" e sub-usuários vinculados foram excluídos permanentemente do SuperDB (${res.deletedRows} registro(s)).`
    );
    await loadHierarchy();
  };

  // Abrir modal de edição de sub-usuário
  const openEditSubUserModal = (sub: MasterSubUser) => {
    setEditingSubUser(sub);
    setSubName(sub.name);
    setSubEmail(sub.email);
    setSubUsername(sub.username);
    setSubRole(sub.role || "atendente");
    setSubIsBlocked(sub.isBlocked);
  };

  const handleSaveSubUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubUser) return;
    setSavingSubUser(true);
    setBanner(null);

    const res = await masterUpdateSubUser(editingSubUser, {
      name: subName,
      email: subEmail,
      username: subUsername,
      role: subRole,
      isBlocked: subIsBlocked,
    });
    setSavingSubUser(false);

    if (!res.success) {
      if (res.authRequired) {
        setMasterAuthStatus("unauthenticated");
        setMasterAuthError(res.error || null);
      }
      showBanner(
        "error",
        res.error || "Erro ao atualizar sub-usuário no SuperDB."
      );
      return;
    }

    setEditingSubUser(null);
    showBanner(
      "success",
      `Sub-usuário "${subName.trim()}" atualizado no SuperDB.`
    );
    await loadHierarchy();
  };

  const handleConfirmDeleteSubUser = async () => {
    if (!deleteSubTarget) return;
    setDeletingSub(true);
    setBanner(null);

    const res = await masterDeleteSubUser(deleteSubTarget);
    setDeletingSub(false);

    if (!res.success) {
      if (res.authRequired) {
        setMasterAuthStatus("unauthenticated");
        setMasterAuthError(res.error || null);
      }
      showBanner(
        "error",
        res.error || "Erro ao excluir sub-usuário no SuperDB."
      );
      return;
    }

    const name = deleteSubTarget.name;
    setDeleteSubTarget(null);
    showBanner(
      "success",
      `Sub-usuário "${name}" excluído definitivamente do SuperDB.`
    );
    await loadHierarchy();
  };

  // Criar nova gráfica/dono (15 dias grátis) sem encerrar a sessão Master
  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    const cleanEmail = newEmail.trim().toLowerCase();
    const cleanUsername =
      newUsername.trim() ||
      cleanEmail.split("@")[0]?.replace(/[^a-zA-Z0-9._-]/g, "") ||
      `grafica_${Date.now()}`;

    if (!cleanName || !cleanEmail || newPassword.length < 8) {
      showBanner(
        "error",
        "Preencha nome da gráfica/dono, e-mail válido e senha com no mínimo 8 caracteres."
      );
      return;
    }

    setCreatingCompany(true);
    setBanner(null);
    try {
      const res = await dbCreateCompanyAccountAsMaster(
        cleanName,
        cleanUsername,
        cleanEmail,
        newPassword
      );
      if (res.error || !res.user) {
        showBanner(
          "error",
          res.error || "Não foi possível cadastrar a nova gráfica no SuperDB."
        );
        return;
      }
      setShowNewCompanyModal(false);
      setNewName("");
      setNewUsername("");
      setNewEmail("");
      setNewPassword("");
      showBanner(
        "success",
        `Gráfica "${cleanName}" criada com 15 dias de teste grátis no SuperDB.`
      );
      await loadHierarchy();
    } catch (err: any) {
      showBanner(
        "error",
        err?.message || "Erro inesperado ao cadastrar gráfica."
      );
    } finally {
      setCreatingCompany(false);
    }
  };

  // Suporte: responder ticket diretamente em support_messages
  const handleSubmitSupportReply = async (messageId: string) => {
    const text = (replyTexts[messageId] || "").trim();
    if (!text) return;
    setSubmittingReply((prev) => ({ ...prev, [messageId]: true }));
    setBanner(null);
    try {
      const res = await replySupportMessage(messageId, text);
      if (!res.success) {
        showBanner(
          "error",
          res.error || "Não foi possível salvar a resposta em support_messages."
        );
        return;
      }
      setReplyTexts((prev) => ({ ...prev, [messageId]: "" }));
      showBanner(
        "success",
        "Resposta gravada em support_messages e chamado concluído!"
      );
      await loadSupportData(true);
    } finally {
      setSubmittingReply((prev) => ({ ...prev, [messageId]: false }));
    }
  };

  // Suporte: salvar config
  const handleSaveSupportConfig = async () => {
    if (!supportConfig) return;
    setSavingConfig(true);
    try {
      const ok = await dbSaveSupportConfig(supportConfig);
      if (!ok) {
        showBanner(
          "error",
          "Erro ao salvar configurações de suporte no SuperDB."
        );
        return;
      }
      showBanner("success", "Parâmetros de suporte salvos no SuperDB.");
    } finally {
      setSavingConfig(false);
    }
  };

  // Badge de status
  const renderStatusBadge = (acc: MasterCompanyAccount) => {
    if (acc.isMaster) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 text-[11px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(245,158,11,0.18)]">
          <Crown className="h-3.5 w-3.5" />
          Master
        </span>
      );
    }
    switch (acc.statusKind) {
      case "lifetime":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-500/15 text-purple-300 border border-purple-500/40 text-[11px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(168,85,247,0.18)]">
            <InfinityIcon className="h-3.5 w-3.5" />
            Vitalício
          </span>
        );
      case "active":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[11px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(16,185,129,0.15)]">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Ativo
          </span>
        );
      case "trial":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 text-[11px] font-black uppercase tracking-wider">
            <Clock className="h-3.5 w-3.5" />
            Teste
          </span>
        );
      case "blocked":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/40 text-[11px] font-black uppercase tracking-wider">
            <Lock className="h-3.5 w-3.5" />
            Bloqueado
          </span>
        );
      case "expired":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-orange-500/15 text-orange-300 border border-orange-500/40 text-[11px] font-black uppercase tracking-wider">
            <AlertCircle className="h-3.5 w-3.5" />
            Vencido
          </span>
        );
    }
  };

  // Tela bloqueada para qualquer e-mail diferente de vendas.impactodigital2@gmail.com
  if (!isAuthorized) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900/80 backdrop-blur-xl border border-rose-500/30 rounded-3xl p-8 text-center shadow-[0_0_50px_rgba(244,63,94,0.12)] space-y-4">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <ShieldAlert className="h-8 w-8" />
          </div>
          <h2 className="text-xl font-black text-white uppercase tracking-tight">
            Acesso Restrito
          </h2>
          <p className="text-sm text-slate-400 leading-relaxed">
            A Central de Comando Master é de uso exclusivo da conta
            administradora autorizada.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1600px] mx-auto px-2.5 sm:px-4 md:px-6 py-4 md:py-6 space-y-5">
      {/* CABEÇALHO MASTER */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 border border-cyan-500/20 p-4 md:p-6 shadow-[0_20px_60px_rgba(0,0,0,0.55)]">
        <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-cyan-500/10 blur-[100px]" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-amber-500/10 blur-[100px]" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 md:w-14 md:h-14 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shadow-[0_0_25px_rgba(6,182,212,0.25)] shrink-0">
              <ShieldCheck className="h-7 w-7" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl md:text-2xl font-black text-white uppercase tracking-tight">
                  Central de Comando Master
                </h1>
                <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                  SuperDB Root
                </span>
                {masterAuthStatus === "authenticated" ? (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                    SuperDB Authenticated
                  </span>
                ) : masterAuthStatus === "unauthenticated" ? (
                  <span className="px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-mono font-bold uppercase tracking-wider">
                    Sessão Não Autenticada
                  </span>
                ) : null}
              </div>
              <p className="text-xs text-slate-400 mt-0.5 font-mono">
                Operador exclusivo:{" "}
                <span className="text-cyan-300">{MASTER_ADMIN_EMAIL}</span>
              </p>
            </div>
          </div>

          {/* Navegação de abas + ações */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("usuarios")}
              className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border ${
                activeTab === "usuarios"
                  ? "bg-cyan-500 text-slate-950 border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.35)]"
                  : "bg-slate-900/80 text-slate-300 border-slate-700/80 hover:border-cyan-500/40 hover:text-white"
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              Gráficas ({stats.totalCompanies})
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("suporte_mensagens")}
              className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border ${
                activeTab === "suporte_mensagens"
                  ? "bg-cyan-500 text-slate-950 border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.35)]"
                  : "bg-slate-900/80 text-slate-300 border-slate-700/80 hover:border-cyan-500/40 hover:text-white"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Suporte
              {unansweredCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black leading-none">
                  {unansweredCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("suporte_config")}
              className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer border ${
                activeTab === "suporte_config"
                  ? "bg-amber-500 text-slate-950 border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.35)]"
                  : "bg-slate-900/80 text-slate-300 border-slate-700/80 hover:border-amber-500/40 hover:text-white"
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              Config
            </button>

            {activeTab === "usuarios" && (
              <>
                <button
                  type="button"
                  onClick={loadHierarchy}
                  disabled={loading}
                  className="px-3 py-2 rounded-xl text-xs font-bold text-slate-200 bg-slate-900/80 border border-slate-700 hover:border-cyan-500/50 hover:text-cyan-300 flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  title="Sincronizar com SuperDB"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
                  />
                  Atualizar
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewCompanyModal(true)}
                  className="px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 flex items-center gap-1.5 shadow-[0_0_18px_rgba(16,185,129,0.28)] transition-all cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Nova Gráfica
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ALERTA INLINE (SUCESSO / ERRO REAL DO SUPERDB) */}
      <AnimatePresence>
        {banner && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={`rounded-2xl border px-4 py-3 flex items-start justify-between gap-3 shadow-lg ${
              banner.type === "error"
                ? "bg-rose-950/80 border-rose-500/50 text-rose-200"
                : "bg-emerald-950/80 border-emerald-500/50 text-emerald-200"
            }`}
          >
            <div className="flex items-start gap-2.5 text-xs sm:text-sm font-medium leading-relaxed">
              {banner.type === "error" ? (
                <XCircle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
              )}
              <span>{banner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="p-1 rounded-lg hover:bg-white/10 text-current shrink-0 cursor-pointer"
              aria-label="Fechar aviso"
            >
              <X className="h-4 w-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ALERTA DE REAUTENTICAÇÃO SUPERDB AUTH (EXIGE ROLE AUTHENTICATED ANTES DE MUTAÇÕES) */}
      {masterAuthStatus === "unauthenticated" && (
        <div className="rounded-3xl bg-slate-900/90 border border-amber-500/40 p-5 md:p-6 shadow-2xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-300 shrink-0">
              <Lock className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-black text-white uppercase tracking-tight">
                Autenticação SuperDB Necessária
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {masterAuthError ||
                  "Para executar alterações (UPDATE/DELETE) em company_profile, users e profiles, confirme a senha do Administrador Master para obter a sessão authenticated no SuperDB."}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleMasterReauth}
            className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
          >
            <div className="flex-1 space-y-1">
              <label className="text-[11px] font-bold uppercase text-slate-400">
                Senha do Master ({MASTER_ADMIN_EMAIL})
              </label>
              <input
                type="password"
                required
                value={reauthPassword}
                onChange={(e) => setReauthPassword(e.target.value)}
                placeholder="Digite sua senha Master do SuperDB Auth"
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={reauthLoading}
              className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {reauthLoading ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Autenticar Sessão Master
            </button>
          </form>

          {reauthError && (
            <p className="text-xs text-rose-300 font-medium">{reauthError}</p>
          )}
        </div>
      )}

      {/* ABA 1: GRÁFICAS & HIERARQUIA DE SUB-USUÁRIOS */}
      {activeTab === "usuarios" && masterAuthStatus !== "unauthenticated" && (
        <div className="space-y-5">
          {/* KPIs Clicáveis (Filtro Direto) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`text-left rounded-2xl bg-slate-900/70 p-4 shadow-lg border transition-all cursor-pointer active:scale-[0.99] ${
                statusFilter === "all"
                  ? "border-cyan-400 ring-2 ring-cyan-400/35 shadow-[0_0_20px_rgba(34,211,238,0.18)]"
                  : "border-slate-800 hover:border-slate-600"
              }`}
              title="Mostrar todas as gráficas"
            >
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-slate-400">
                <span>Gráficas</span>
                <Building2 className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 text-2xl font-black text-white">
                {stats.totalCompanies}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                + {stats.totalSubUsers} sub-usuário(s)
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("active")}
              className={`text-left rounded-2xl bg-slate-900/70 p-4 shadow-lg border transition-all cursor-pointer active:scale-[0.99] ${
                statusFilter === "active"
                  ? "border-emerald-400 ring-2 ring-emerald-400/35 shadow-[0_0_20px_rgba(16,185,129,0.2)]"
                  : "border-emerald-500/25 hover:border-emerald-400/60"
              }`}
              title="Filtrar apenas gráficas ativas"
            >
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-emerald-400">
                <span>Ativas</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-black text-emerald-300">
                {stats.active}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                Assinatura em dia
              </div>
              <div className="text-[11px] text-emerald-400/90 font-mono font-bold mt-1">
                Total: R${" "}
                {(stats.active * 24.99).toLocaleString("pt-BR", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("trial")}
              className={`text-left rounded-2xl bg-slate-900/70 p-4 shadow-lg border transition-all cursor-pointer active:scale-[0.99] ${
                statusFilter === "trial"
                  ? "border-cyan-400 ring-2 ring-cyan-400/35 shadow-[0_0_20px_rgba(6,182,212,0.2)]"
                  : "border-cyan-500/25 hover:border-cyan-400/60"
              }`}
              title="Filtrar apenas gráficas em teste"
            >
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-cyan-400">
                <span>Em Teste</span>
                <Clock className="h-4 w-4 text-cyan-400" />
              </div>
              <div className="mt-2 text-2xl font-black text-cyan-300">
                {stats.trial}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                Período de avaliação
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("blocked_or_expired")}
              className={`text-left rounded-2xl bg-slate-900/70 p-4 shadow-lg border transition-all cursor-pointer active:scale-[0.99] ${
                statusFilter === "blocked_or_expired"
                  ? "border-rose-400 ring-2 ring-rose-400/35 shadow-[0_0_20px_rgba(244,63,94,0.2)]"
                  : "border-rose-500/25 hover:border-rose-400/60"
              }`}
              title="Filtrar gráficas bloqueadas ou vencidas"
            >
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-rose-400">
                <span>Bloq. / Venc.</span>
                <Lock className="h-4 w-4 text-rose-400" />
              </div>
              <div className="mt-2 text-2xl font-black text-rose-300">
                {stats.blocked + stats.expired}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                {stats.blocked} bloq. · {stats.expired} venc.
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStatusFilter("lifetime")}
              className={`col-span-2 sm:col-span-1 text-left rounded-2xl bg-slate-900/70 p-4 shadow-lg border transition-all cursor-pointer active:scale-[0.99] ${
                statusFilter === "lifetime"
                  ? "border-purple-400 ring-2 ring-purple-400/35 shadow-[0_0_20px_rgba(168,85,247,0.2)]"
                  : "border-purple-500/25 hover:border-purple-400/60"
              }`}
              title="Filtrar apenas gráficas vitalícias"
            >
              <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-purple-400">
                <span>Vitalícias</span>
                <InfinityIcon className="h-4 w-4 text-purple-400" />
              </div>
              <div className="mt-2 text-2xl font-black text-purple-300">
                {stats.lifetime}
              </div>
              <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                Sem vencimento
              </div>
            </button>
          </div>

          {/* Barra de Busca em Largura Total */}
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-3 md:p-4">
            <div className="relative w-full">
              <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar gráfica, dono, e-mail ou sub-usuário..."
                className="w-full bg-slate-950/90 border border-slate-800 focus:border-cyan-500/70 rounded-xl pl-10 pr-4 py-2.5 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none transition-colors"
              />
            </div>
          </div>

          {/* Erro de carregamento */}
          {loadError && (
            <div className="rounded-2xl bg-rose-950/70 border border-rose-500/40 p-4 text-rose-200 text-xs sm:text-sm flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
              <span>{loadError}</span>
            </div>
          )}

          {/* TABELA HIERÁRQUICA (APENAS DONOS DE GRÁFICA NO NÍVEL PRINCIPAL) */}
          <div className="rounded-3xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-2xl w-full">
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="bg-slate-950/90 border-b border-slate-800 text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">
                    <th className="py-3.5 px-4">Gráfica / Dono & E-mail</th>
                    <th className="py-3.5 px-3">Status</th>
                    <th className="py-3.5 px-3">Dias Restantes</th>
                    <th className="py-3.5 px-3">Sub-usuários</th>
                    <th className="py-3.5 px-4 text-right">Ações (SuperDB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-16 text-center text-slate-400 text-sm"
                      >
                        <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-3 text-cyan-400" />
                        Carregando hierarquia de gráficas do SuperDB...
                      </td>
                    </tr>
                  ) : filteredAccounts.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-14 text-center text-slate-500 text-sm"
                      >
                        Nenhuma gráfica encontrada com os filtros atuais.
                      </td>
                    </tr>
                  ) : (
                    filteredAccounts.map((acc) => {
                      const remaining = calcRemainingDaysRounded(acc);
                      const isExpanded = Boolean(expandedCompanyIds[acc.id]);
                      const isBusy = actionLoadingId === acc.id;
                      const showOwnerSub =
                        acc.ownerName &&
                        acc.ownerName.toLowerCase() !==
                          acc.companyName.toLowerCase();

                      return (
                        <React.Fragment key={acc.id}>
                          <tr
                            className={`transition-colors ${
                              acc.isMaster
                                ? "bg-amber-500/[0.04] hover:bg-amber-500/[0.08]"
                                : isExpanded
                                ? "bg-cyan-500/[0.04]"
                                : "hover:bg-slate-800/35"
                            }`}
                          >
                            {/* Col 1: Nome da Gráfica / Dono & E-mail */}
                            <td className="py-3.5 px-4 align-middle">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-sm shrink-0 border ${
                                    acc.isMaster
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-300"
                                      : acc.statusKind === "blocked"
                                      ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                                      : "bg-slate-950 border-slate-700 text-cyan-300"
                                  }`}
                                >
                                  {(acc.companyName || "G")
                                    .charAt(0)
                                    .toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-bold text-white truncate max-w-[270px]">
                                    {acc.companyName}
                                  </div>
                                  {showOwnerSub && (
                                    <div className="text-[11px] text-slate-400 truncate max-w-[270px]">
                                      Dono: {acc.ownerName}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-cyan-300/90 font-mono truncate max-w-[270px]">
                                    {acc.email || "Sem e-mail cadastrado"}
                                  </div>
                                  {(acc.username || acc.phone) && (
                                    <div className="text-[10px] text-slate-500 font-mono truncate max-w-[270px]">
                                      {[
                                        acc.username ? `@${acc.username}` : "",
                                        acc.phone || "",
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Col 2: Status */}
                            <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                {renderStatusBadge(acc)}
                                {(acc.autoRenew || acc.mpPreapprovalId) && !acc.isMaster && !acc.isLifetime && (
                                  <span
                                    title={
                                      acc.mpPreapprovalId
                                        ? `Assinatura Mercado Pago: ${acc.mpPreapprovalId}`
                                        : "Cobrança recorrente mensal ativa"
                                    }
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                      acc.autoRenew && !acc.isBlocked
                                        ? "bg-cyan-500/10 text-cyan-300 border-cyan-500/30"
                                        : "bg-slate-800/80 text-slate-400 border-slate-700"
                                    }`}
                                  >
                                    <RefreshCw className="h-2.5 w-2.5" />
                                    {acc.autoRenew && !acc.isBlocked
                                      ? "Renovação Automática Ativa"
                                      : "Recorrência Pausada"}
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Col 3: Dias Restantes (inteiro Math.round) */}
                            <td className="py-3.5 px-3 align-middle min-w-[165px]">
                              <div className="space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={`text-xs font-black font-mono ${
                                      remaining.isLifetime
                                        ? "text-purple-300"
                                        : remaining.isExpired
                                        ? "text-rose-400"
                                        : remaining.days <= 3
                                        ? "text-amber-300"
                                        : "text-white"
                                    }`}
                                  >
                                    {remaining.label}
                                  </span>
                                  {!remaining.isLifetime && (
                                    <span className="text-[10px] font-mono text-slate-500">
                                      {remaining.progress}%
                                    </span>
                                  )}
                                </div>
                                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${
                                      acc.isMaster
                                        ? "bg-amber-400"
                                        : remaining.isLifetime
                                        ? "bg-purple-400"
                                        : remaining.isExpired
                                        ? "bg-rose-500"
                                        : acc.statusKind === "active"
                                        ? "bg-emerald-400"
                                        : "bg-cyan-400"
                                    }`}
                                    style={{ width: `${remaining.progress}%` }}
                                  />
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {remaining.subLabel}
                                </div>
                              </div>
                            </td>

                            {/* Col 4: Botão Sub-usuários (X) */}
                            <td className="py-3.5 px-3 align-middle whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => toggleExpandCompany(acc.id)}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                  acc.subUsers.length > 0
                                    ? isExpanded
                                      ? "bg-cyan-500/20 text-cyan-200 border-cyan-400/60 shadow-[0_0_14px_rgba(6,182,212,0.2)]"
                                      : "bg-slate-950 text-slate-200 border-slate-700 hover:border-cyan-500/50 hover:text-cyan-300"
                                    : "bg-slate-950/50 text-slate-500 border-slate-800 hover:border-slate-700"
                                }`}
                              >
                                <Users className="h-3.5 w-3.5" />
                                <span>
                                  Sub-usuários ({acc.subUsers.length})
                                </span>
                                {isExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </td>

                            {/* Col 5: Ações sempre visíveis */}
                            <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => openEditCompanyModal(acc)}
                                  disabled={isBusy}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
                                  title="Editar dados, status e vencimento"
                                >
                                  <Pencil className="h-3.5 w-3.5 text-cyan-400" />
                                  Editar
                                </button>

                                {!acc.isMaster && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAddDaysTarget(acc);
                                        setCustomDaysInput("15");
                                      }}
                                      disabled={isBusy}
                                      className="px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/40 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
                                      title="Adicionar dias de teste ou assinatura"
                                    >
                                      <CalendarPlus className="h-3.5 w-3.5" />
                                      + Dias
                                    </button>

                                    {acc.statusKind === "blocked" ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleQuickStatus(
                                            acc,
                                            "active",
                                            "Ativo"
                                          )
                                        }
                                        disabled={isBusy}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
                                        title="Liberar acesso (Ativo)"
                                      >
                                        <Unlock className="h-3.5 w-3.5" />
                                        Liberar
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleQuickStatus(
                                            acc,
                                            "blocked",
                                            "Bloqueado"
                                          )
                                        }
                                        disabled={isBusy}
                                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-40"
                                        title="Bloquear acesso desta gráfica"
                                      >
                                        <Lock className="h-3.5 w-3.5" />
                                        Bloquear
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuickStatus(
                                          acc,
                                          acc.isLifetime
                                            ? "active"
                                            : "lifetime",
                                          acc.isLifetime ? "Ativo" : "Vitalício"
                                        )
                                      }
                                      disabled={isBusy}
                                      className={`p-1.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-40 ${
                                        acc.isLifetime
                                          ? "bg-purple-500/30 text-purple-200 border-purple-400/60"
                                          : "bg-purple-500/10 hover:bg-purple-500/25 text-purple-300 border-purple-500/30"
                                      }`}
                                      title={
                                        acc.isLifetime
                                          ? "Remover Vitalício (voltar para Ativo)"
                                          : "Tornar Vitalício"
                                      }
                                    >
                                      <InfinityIcon className="h-3.5 w-3.5" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDeleteCompanyTarget(acc)
                                      }
                                      disabled={isBusy}
                                      className="p-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/40 transition-colors cursor-pointer disabled:opacity-40"
                                      title="Excluir gráfica e sub-usuários da raiz do SuperDB"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* LINHA EXPANDIDA: SUB-USUÁRIOS / ATENDENTES */}
                          {isExpanded && (
                            <tr className="bg-slate-950/80">
                              <td colSpan={5} className="px-4 sm:px-8 py-4">
                                <div className="rounded-2xl border border-cyan-500/20 bg-slate-900/70 p-3.5 sm:p-4 space-y-3">
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-cyan-300">
                                      <Users className="h-4 w-4" />
                                      Sub-usuários vinculados a{" "}
                                      <span className="text-white">
                                        {acc.companyName}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-200 text-[10px]">
                                        {acc.subUsers.length}
                                      </span>
                                    </div>
                                  </div>

                                  {acc.subUsers.length === 0 ? (
                                    <p className="text-xs text-slate-500 italic py-2">
                                      Nenhum atendente ou sub-login cadastrado
                                      nesta gráfica.
                                    </p>
                                  ) : (
                                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                                      {acc.subUsers.map((sub) => (
                                        <div
                                          key={sub.id}
                                          className="rounded-xl bg-slate-950/90 border border-slate-800 hover:border-slate-700 p-3 flex items-center justify-between gap-3"
                                        >
                                          <div className="min-w-0">
                                            <div className="flex items-center gap-2">
                                              <span className="text-xs font-bold text-white truncate">
                                                {sub.name}
                                              </span>
                                              <span
                                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${
                                                  sub.isBlocked
                                                    ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                                                    : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                                }`}
                                              >
                                                {sub.isBlocked
                                                  ? "Bloqueado"
                                                  : "Ativo"}
                                              </span>
                                            </div>
                                            <div className="text-[11px] text-slate-400 font-mono truncate mt-0.5">
                                              {sub.email ||
                                                (sub.username
                                                  ? `@${sub.username}`
                                                  : "Sem e-mail/login")}
                                            </div>
                                            <div className="text-[10px] text-slate-500 uppercase tracking-wider mt-0.5">
                                              Cargo: {sub.role || "atendente"}
                                            </div>
                                          </div>

                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                openEditSubUserModal(sub)
                                              }
                                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 cursor-pointer transition-colors"
                                              title="Editar sub-usuário"
                                            >
                                              <Pencil className="h-3.5 w-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setDeleteSubTarget(sub)
                                              }
                                              className="p-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 cursor-pointer transition-colors"
                                              title="Excluir sub-usuário do SuperDB"
                                            >
                                              <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* SUB-USUÁRIOS ÓRFÃOS (caso existam registros antigos sem dono ativo) */}
          {orphanSubUsers.length > 0 && (
            <div className="rounded-3xl bg-slate-900/50 border border-amber-500/25 p-4 md:p-5 space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">
                <AlertCircle className="h-4 w-4" />
                Sub-usuários sem gráfica vinculada ({orphanSubUsers.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {orphanSubUsers.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-xl bg-slate-950/80 border border-slate-800 p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {sub.name}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">
                        {sub.email || (sub.username ? `@${sub.username}` : sub.id)}
                      </div>
                      <div className="text-[10px] text-slate-500 uppercase">
                        {sub.role || "atendente"}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditSubUserModal(sub)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 cursor-pointer"
                        title="Editar sub-usuário"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteSubTarget(sub)}
                        className="p-1.5 rounded-lg bg-rose-950/80 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/30 cursor-pointer"
                        title="Excluir sub-usuário"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 2: CAIXA DE ENTRADA DE SUPORTE (support_messages) */}
      {activeTab === "suporte_mensagens" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/60 border border-slate-800 rounded-2xl p-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFeedbackFilter("unanswered")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer border transition-all ${
                  feedbackFilter === "unanswered"
                    ? "bg-amber-500 text-slate-950 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.3)]"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                Pendentes ({unansweredCount})
              </button>
              <button
                type="button"
                onClick={() => setFeedbackFilter("all")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer border transition-all ${
                  feedbackFilter === "all"
                    ? "bg-cyan-500 text-slate-950 border-cyan-400"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                Todos ({supportMessages.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => void loadSupportData(false)}
              disabled={loadingFeedbacks}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-slate-300 hover:text-cyan-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${
                  loadingFeedbacks ? "animate-spin" : ""
                }`}
              />
              Recarregar
            </button>
          </div>

          {supportLoadError && (
            <div className="rounded-2xl bg-rose-950/70 border border-rose-500/40 p-4 text-rose-200 text-xs sm:text-sm flex items-center gap-2.5">
              <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0" />
              <span>{supportLoadError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {loadingFeedbacks ? (
              <div className="col-span-full py-16 text-center text-slate-400 text-sm">
                <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-cyan-400" />
                Carregando chamados de support_messages...
              </div>
            ) : supportMessages.filter((m) =>
                feedbackFilter === "unanswered" ? m.status === "pending" : true
              ).length === 0 ? (
              <div className="col-span-full py-16 text-center text-slate-500 text-sm bg-slate-900/40 rounded-3xl border border-slate-800">
                {feedbackFilter === "unanswered"
                  ? "Nenhum chamado pendente aguardando resposta."
                  : "Nenhuma mensagem de suporte recebida ainda."}
              </div>
            ) : (
              supportMessages
                .filter((m) =>
                  feedbackFilter === "unanswered"
                    ? m.status === "pending"
                    : true
                )
                .map((m) => {
                  const isAnswered = m.status === "answered";
                  return (
                    <div
                      key={m.id}
                      className={`bg-slate-900/60 backdrop-blur-md rounded-2xl border p-4 md:p-5 space-y-4 shadow-xl ${
                        isAnswered
                          ? "border-emerald-500/25 opacity-90"
                          : "border-amber-500/40 shadow-[0_0_24px_rgba(245,158,11,0.08)]"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3 border-b border-slate-800/70 pb-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center font-black text-cyan-300 shrink-0">
                            {(m.company_name || m.user_name || "G")
                              .charAt(0)
                              .toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="text-white font-bold text-sm truncate">
                              {m.company_name}
                            </div>
                            {m.user_email && (
                              <div className="text-[11px] text-cyan-300 font-mono truncate">
                                {m.user_email}
                              </div>
                            )}
                            <div className="text-[10px] text-slate-500 font-mono flex flex-wrap items-center gap-1.5 mt-0.5">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>
                                {new Date(m.created_at).toLocaleString("pt-BR")}
                              </span>
                              <span>·</span>
                              <span className="uppercase text-slate-400">
                                {m.format === "audio"
                                  ? "Áudio"
                                  : m.format === "image"
                                  ? "Imagem"
                                  : "Texto"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {isAnswered ? (
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase shrink-0 inline-flex items-center gap-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Respondido
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 text-[10px] font-black uppercase shrink-0 animate-pulse">
                            Pendente
                          </span>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        <div className="text-xs font-black uppercase tracking-wider text-slate-300">
                          Assunto:{" "}
                          <span className="text-white normal-case font-bold">
                            {m.subject}
                          </span>
                        </div>

                        <div className="bg-slate-950/85 p-3.5 rounded-xl border border-slate-800 space-y-3">
                          {m.message ? (
                            <p className="text-slate-200 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                              {m.message}
                            </p>
                          ) : (
                            <span className="text-slate-500 font-mono text-xs flex items-center gap-1.5">
                              <Volume2 className="h-3.5 w-3.5" /> Anexo de mídia
                            </span>
                          )}

                          {m.audio_url && isSafeSupportMediaUrl(m.audio_url) && (
                            <div className="pt-2 border-t border-slate-800/80">
                              <audio
                                src={m.audio_url}
                                controls
                                className="w-full h-9"
                              />
                            </div>
                          )}

                          {m.image_url && isSafeSupportMediaUrl(m.image_url) && (
                            <div className="pt-2 border-t border-slate-800/80">
                              <button
                                type="button"
                                onClick={() => setSupportLightboxUrl(m.image_url)}
                                className="block rounded-xl overflow-hidden border border-slate-700 hover:border-cyan-400 transition-colors cursor-pointer"
                                title="Clique para ampliar imagem"
                              >
                                <img
                                  src={m.image_url}
                                  alt={`Anexo de ${m.company_name}`}
                                  referrerPolicy="no-referrer"
                                  className="max-h-52 object-contain bg-slate-900"
                                />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {isAnswered && m.admin_reply ? (
                        <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/30 p-3 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[10px] font-black text-emerald-400 uppercase tracking-wider">
                            <span className="inline-flex items-center gap-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Resposta enviada
                            </span>
                            {m.replied_at && (
                              <span className="font-mono text-emerald-400/70">
                                {new Date(m.replied_at).toLocaleString("pt-BR")}
                              </span>
                            )}
                          </div>
                          <p className="text-emerald-100 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap">
                            {m.admin_reply}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-400 uppercase tracking-wider">
                            <Sparkles className="h-3.5 w-3.5" /> Responder e
                            concluir atendimento
                          </div>
                          <textarea
                            placeholder="Digite a resposta para esta gráfica..."
                            value={replyTexts[m.id] || ""}
                            onChange={(e) =>
                              setReplyTexts((prev) => ({
                                ...prev,
                                [m.id]: e.target.value,
                              }))
                            }
                            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs sm:text-sm text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500 min-h-[84px]"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSubmitSupportReply(m.id)}
                            disabled={
                              submittingReply[m.id] ||
                              !(replyTexts[m.id] || "").trim()
                            }
                            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            {submittingReply[m.id] ? (
                              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Send className="h-3.5 w-3.5" />
                            )}
                            Responder e Concluir
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
            )}
          </div>

          {/* LIGHTBOX DE IMAGEM DO SUPORTE */}
          <AnimatePresence>
            {supportLightboxUrl && (
              <div
                onClick={() => setSupportLightboxUrl(null)}
                className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer"
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.94 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.94 }}
                  onClick={(e) => e.stopPropagation()}
                  className="relative max-w-4xl max-h-[90vh] cursor-default"
                >
                  <button
                    type="button"
                    onClick={() => setSupportLightboxUrl(null)}
                    className="absolute -top-3 -right-3 p-2 rounded-full bg-slate-900 border border-slate-700 text-white hover:bg-slate-800 shadow-xl cursor-pointer"
                    aria-label="Fechar imagem"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <img
                    src={supportLightboxUrl}
                    alt="Anexo ampliado"
                    referrerPolicy="no-referrer"
                    className="max-h-[85vh] max-w-full rounded-2xl border border-slate-700 shadow-2xl object-contain"
                  />
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* ABA 3: CONFIGURAÇÕES DE SUPORTE (PRESERVADA) */}
      {activeTab === "suporte_config" && supportConfig && (
        <div className="max-w-3xl mx-auto">
          <div className="bg-slate-900/60 backdrop-blur-xl p-5 md:p-8 rounded-3xl border border-slate-800 shadow-2xl space-y-6">
            <div className="text-center space-y-1.5">
              <h3 className="text-xl font-black text-white uppercase tracking-tight">
                Protocolos de Suporte
              </h3>
              <p className="text-xs text-slate-400">
                Configurações globais do canal de atendimento das gráficas
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  URL do Avatar do Comandante
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={supportConfig.admin_avatar || ""}
                    onChange={(e) =>
                      setSupportConfig({
                        ...supportConfig,
                        admin_avatar: e.target.value,
                      })
                    }
                    placeholder="https://..."
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-amber-500 font-mono"
                  />
                  <div className="w-11 h-11 rounded-xl bg-slate-950 border border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                    {isSafeHttpUrl(supportConfig.admin_avatar) ? (
                      <img
                        src={supportConfig.admin_avatar}
                        alt="Avatar"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <ShieldCheck className="h-5 w-5 text-slate-600" />
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Nome de Exibição
                </label>
                <input
                  type="text"
                  value={supportConfig.admin_name || ""}
                  onChange={(e) =>
                    setSupportConfig({
                      ...supportConfig,
                      admin_name: e.target.value,
                    })
                  }
                  placeholder="Ex: Suporte Master"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="col-span-full space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Mensagem de Boas-Vindas
                </label>
                <textarea
                  value={supportConfig.welcome_message || ""}
                  onChange={(e) =>
                    setSupportConfig({
                      ...supportConfig,
                      welcome_message: e.target.value,
                    })
                  }
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Início do Atendimento
                </label>
                <input
                  type="time"
                  value={supportConfig.horario_inicio || "09:00"}
                  onChange={(e) =>
                    setSupportConfig({
                      ...supportConfig,
                      horario_inicio: e.target.value,
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-wider">
                  Fim do Atendimento
                </label>
                <input
                  type="time"
                  value={supportConfig.horario_fim || "19:00"}
                  onChange={(e) =>
                    setSupportConfig({
                      ...supportConfig,
                      horario_fim: e.target.value,
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-rose-500 font-mono"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleSaveSupportConfig}
              disabled={savingConfig}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {savingConfig ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Salvar Configurações
            </button>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR GRÁFICA */}
      <AnimatePresence>
        {editingCompany && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-[95vw] max-w-lg max-h-[90dvh] overflow-y-auto mx-auto rounded-3xl bg-slate-900 border border-cyan-500/30 p-5 sm:p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <Pencil className="h-5 w-5 text-cyan-400" />
                  <h3 className="text-base font-black text-white uppercase tracking-tight">
                    Editar Gráfica
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCompany(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveCompanyEdit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Nome da Gráfica
                  </label>
                  <input
                    type="text"
                    required
                    value={editCompanyName}
                    onChange={(e) => setEditCompanyName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Nome do Dono
                    </label>
                    <input
                      type="text"
                      value={editOwnerName}
                      onChange={(e) => setEditOwnerName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      E-mail
                    </label>
                    <input
                      type="email"
                      required
                      disabled={editingCompany.isMaster}
                      value={editEmail}
                      onChange={(e) => setEditEmail(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none disabled:opacity-50"
                    />
                  </div>
                </div>

                {!editingCompany.isMaster && (
                  <>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Status no SuperDB
                      </label>
                      <select
                        value={editStatus}
                        onChange={(e) => {
                          const next = e.target.value as
                            | "trial"
                            | "active"
                            | "blocked"
                            | "lifetime";
                          setEditStatus(next);
                          if (next === "lifetime") {
                            setEditExpiresYmd("");
                            setEditRemainingDays("9999");
                          } else if (next === "blocked") {
                            setEditRemainingDays("0");
                            setEditExpiresYmd(new Date(Date.now() - DAY_MS).toISOString().slice(0, 10));
                          } else if (
                            !editExpiresYmd ||
                            Number(editRemainingDays) <= 0 ||
                            editStatus === "blocked" ||
                            editStatus === "lifetime"
                          ) {
                            const d = next === "active" ? 30 : 15;
                            setEditRemainingDays(String(d));
                            setEditExpiresYmd(daysFromNowToYmd(d));
                          }
                        }}
                        className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none"
                      >
                        <option value="trial">Teste (Trial)</option>
                        <option value="active">Ativo (Assinatura Paga)</option>
                        <option value="blocked">Bloqueado</option>
                        <option value="lifetime">Vitalício</option>
                      </select>
                    </div>

                    {editStatus !== "lifetime" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                            <Calendar className="h-3.5 w-3.5 text-cyan-400" />
                            Data de Vencimento
                          </label>
                          <input
                            type="date"
                            value={editExpiresYmd}
                            onChange={(e) =>
                              handleEditDateChange(e.target.value)
                            }
                            className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none"
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5 text-cyan-400" />
                            Dias Restantes (inteiro)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={3650}
                            step={1}
                            value={editRemainingDays}
                            onChange={(e) =>
                              handleEditDaysChange(e.target.value)
                            }
                            className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditingCompany(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingCompany}
                    className="px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {savingCompany && (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Salvar no SuperDB
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: DAR + DIAS */}
      <AnimatePresence>
        {addDaysTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto mx-auto rounded-3xl bg-slate-900 border border-cyan-500/30 p-5 sm:p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <CalendarPlus className="h-5 w-5 text-cyan-400" />
                  <h3 className="text-base font-black text-white uppercase tracking-tight">
                    Dar + Dias
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAddDaysTarget(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="text-xs text-slate-300 space-y-1">
                <div>
                  Gráfica:{" "}
                  <strong className="text-white">
                    {addDaysTarget.companyName}
                  </strong>
                </div>
                <div className="text-slate-400 font-mono">
                  Situação atual:{" "}
                  {calcRemainingDaysRounded(addDaysTarget).label} (
                  {calcRemainingDaysRounded(addDaysTarget).subLabel})
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {[7, 15, 30].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={savingDays}
                    onClick={() => handleConfirmAddDays(preset)}
                    className="py-3 rounded-xl bg-cyan-500/15 hover:bg-cyan-500 text-cyan-200 hover:text-slate-950 border border-cyan-500/40 font-black text-sm transition-all cursor-pointer disabled:opacity-50"
                  >
                    +{preset} dias
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-800">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Ou digite uma quantidade personalizada
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    step={1}
                    value={customDaysInput}
                    onChange={(e) => setCustomDaysInput(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingDays}
                    onClick={() =>
                      handleConfirmAddDays(Number(customDaysInput))
                    }
                    className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingDays && (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Somar
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: CONFIRMAR EXCLUSÃO DA RAIZ (GRÁFICA + SUB-USUÁRIOS) */}
      <AnimatePresence>
        {deleteCompanyTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto mx-auto rounded-3xl bg-slate-900 border border-rose-500/50 p-5 sm:p-6 shadow-[0_0_50px_rgba(244,63,94,0.2)] space-y-5"
            >
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                  <Trash2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white uppercase tracking-tight">
                    Excluir Gráfica da Raiz
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Esta ação remove permanentemente os registros no SuperDB e
                    não pode ser desfeita.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-rose-950/40 border border-rose-500/30 p-3.5 space-y-1 text-xs">
                <div className="text-white font-bold">
                  {deleteCompanyTarget.companyName}
                </div>
                <div className="text-rose-200 font-mono">
                  {deleteCompanyTarget.email || "Sem e-mail"}
                </div>
                <div className="text-rose-300 pt-1 font-semibold">
                  Sub-usuários vinculados que também serão apagados:{" "}
                  <span className="font-mono font-black">
                    {deleteCompanyTarget.subUsers.length}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingCompany}
                  onClick={() => setDeleteCompanyTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingCompany}
                  onClick={handleConfirmDeleteCompany}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {deletingCompany ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  Excluir Definitivamente
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: EDITAR SUB-USUÁRIO */}
      <AnimatePresence>
        {editingSubUser && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto mx-auto rounded-3xl bg-slate-900 border border-cyan-500/30 p-5 sm:p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-black text-white uppercase tracking-tight">
                  Editar Sub-usuário
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingSubUser(null)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleSaveSubUser} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-slate-400">
                    Nome
                  </label>
                  <input
                    type="text"
                    required
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-slate-400">
                    E-mail
                  </label>
                  <input
                    type="email"
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-slate-400">
                      Login / Usuário
                    </label>
                    <input
                      type="text"
                      value={subUsername}
                      onChange={(e) => setSubUsername(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-slate-400">
                      Cargo
                    </label>
                    <input
                      type="text"
                      value={subRole}
                      onChange={(e) => setSubRole(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-slate-400">
                    Status
                  </label>
                  <select
                    value={subIsBlocked ? "blocked" : "active"}
                    onChange={(e) =>
                      setSubIsBlocked(e.target.value === "blocked")
                    }
                    className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none"
                  >
                    <option value="active">Ativo</option>
                    <option value="blocked">Bloqueado</option>
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setEditingSubUser(null)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingSubUser}
                    className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingSubUser && (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Salvar
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: CONFIRMAR EXCLUSÃO DE SUB-USUÁRIO */}
      <AnimatePresence>
        {deleteSubTarget && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-[95vw] max-w-sm max-h-[90dvh] overflow-y-auto mx-auto rounded-3xl bg-slate-900 border border-rose-500/40 p-5 shadow-2xl space-y-4"
            >
              <h3 className="text-base font-black text-white uppercase tracking-tight">
                Excluir Sub-usuário
              </h3>
              <p className="text-xs text-slate-300 leading-relaxed">
                Tem certeza que deseja excluir{" "}
                <strong className="text-white">{deleteSubTarget.name}</strong> (
                <span className="font-mono text-rose-300">
                  {deleteSubTarget.email || deleteSubTarget.username || "sem login"}
                </span>
                ) definitivamente do SuperDB?
              </p>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={deletingSub}
                  onClick={() => setDeleteSubTarget(null)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={deletingSub}
                  onClick={handleConfirmDeleteSubUser}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {deletingSub && (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  )}
                  Excluir
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL: NOVA GRÁFICA / DONO (15 DIAS GRÁTIS) */}
      <AnimatePresence>
        {showNewCompanyModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto mx-auto rounded-3xl bg-slate-900 border border-emerald-500/30 p-5 sm:p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-emerald-400" />
                  <h3 className="text-base font-black text-white uppercase tracking-tight">
                    Nova Gráfica (15 Dias Grátis)
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowNewCompanyModal(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleCreateCompany} className="space-y-3.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-slate-400">
                    Nome da Gráfica / Dono
                  </label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="Ex: Gráfica Express"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold uppercase text-slate-400">
                    E-mail do Dono
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="contato@grafica.com"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-slate-400">
                      Usuário (opcional)
                    </label>
                    <input
                      type="text"
                      value={newUsername}
                      onChange={(e) => setNewUsername(e.target.value)}
                      placeholder="graficaexpress"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase text-slate-400">
                      Senha inicial
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Mín. 8 caracteres"
                      className="w-full bg-slate-950 border border-slate-800 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowNewCompanyModal(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creatingCompany}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {creatingCompany && (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Cadastrar
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
