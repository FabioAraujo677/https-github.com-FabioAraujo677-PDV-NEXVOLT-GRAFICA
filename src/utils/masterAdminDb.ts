import {
  ensureMasterAuthenticatedSession,
  getSuperdb,
  isMissingColumnError,
  runPublicSelectWithColumnFallback,
  sanitizeApiErrorMessage,
} from "../superdb";
import { broadcastRealtime } from "../realtime";

export { ensureMasterAuthenticatedSession };

export const MASTER_ADMIN_EMAIL = "vendas.impactodigital2@gmail.com";
const DAY_MS = 24 * 60 * 60 * 1000;
const LIFETIME_DATE_ISO = "2099-12-31T23:59:59.000Z";

export type MasterAccountStatusKind =
  | "trial"
  | "active"
  | "blocked"
  | "lifetime"
  | "expired";

export interface MasterSubUser {
  id: string;
  name: string;
  email: string;
  username: string;
  role: string;
  status: string;
  isBlocked: boolean;
  companyId: string | null;
  ownerId: string | null;
  sourceTables: string[];
  createdAt?: string | null;
}

export interface MasterCompanyAccount {
  id: string; // Chave estável (preferencialmente ownerId || companyId)
  ownerId: string | null;
  companyId: string;
  companyProfileId: string | null;
  companyName: string;
  ownerName: string;
  email: string;
  username: string;
  phone?: string | null;
  statusKind: MasterAccountStatusKind;
  subscriptionStatus: string;
  trialEndsAt: string | null;
  paidUntil: string | null;
  expiresAt: string | null;
  isLifetime: boolean;
  isBlocked: boolean;
  isMaster: boolean;
  autoRenew: boolean;
  mpPreapprovalId: string | null;
  createdAt?: string | null;
  sourceTables: string[];
  subUsers: MasterSubUser[];
}

export interface MasterRemainingDaysInfo {
  label: string;
  subLabel: string;
  days: number; // sempre inteiro (Math.round)
  progress: number; // sempre inteiro 0..100 (Math.round)
  isLifetime: boolean;
  isExpired: boolean;
}

export function isStrictMasterEmail(email?: string | null): boolean {
  return String(email || "").trim().toLowerCase() === MASTER_ADMIN_EMAIL;
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const msg = `${error.message || ""} ${error.details || ""}`.toLowerCase();
  return (
    error.code === "42P01" ||
    error.status === 404 ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    (msg.includes("relation") && msg.includes("not exist"))
  );
}

const SUB_USER_ROLES = new Set([
  "atendente",
  "seller",
  "vendedor",
  "operador",
  "sub_usuario",
  "subuser",
  "sub-usuario",
  "funcionario",
  "funcionário",
  "funcionario de campo",
  "orcamentista",
  "orçamentista",
  "ormamentistas",
  "arte_finalista",
  "artefinalista",
  "caixa",
]);

function isSubUserRecord(row: any, tableName: string): boolean {
  const email = String(row.email || "").trim().toLowerCase();
  if (email === MASTER_ADMIN_EMAIL) return false;

  if (tableName === "atendentes" || tableName === "sub_usuarios") {
    return true;
  }

  const role = String(row.role || row.cargo || row.cargo_funcao || "")
    .trim()
    .toLowerCase();
  if (SUB_USER_ROLES.has(role)) return true;

  const ownerRef = String(row.owner_id || row.usuario_principal_id || "").trim();
  const rowId = String(row.id || "").trim();
  if (ownerRef && ownerRef !== rowId && row.is_admin !== true && role !== "admin" && role !== "administrador" && role !== "master") {
    return true;
  }

  return false;
}

function parseDateMs(val?: string | null): number | null {
  if (!val) return null;
  const t = new Date(String(val)).getTime();
  return Number.isFinite(t) ? t : null;
}

function isLifetimeDate(iso?: string | null): boolean {
  const ms = parseDateMs(iso);
  if (ms === null) return false;
  return new Date(ms).getUTCFullYear() >= 2090;
}

export function calcRemainingDaysRounded(
  account: Pick<
    MasterCompanyAccount,
    "isMaster" | "isLifetime" | "isBlocked" | "statusKind" | "expiresAt" | "paidUntil" | "trialEndsAt" | "createdAt"
  >
): MasterRemainingDaysInfo {
  if (account.isMaster) {
    return {
      label: "Master",
      subLabel: "Acesso total permanente",
      days: 9999,
      progress: 100,
      isLifetime: true,
      isExpired: false,
    };
  }

  if (account.isLifetime || account.statusKind === "lifetime") {
    return {
      label: "Vitalício",
      subLabel: "Sem vencimento",
      days: 9999,
      progress: 100,
      isLifetime: true,
      isExpired: false,
    };
  }

  if (account.isBlocked || account.statusKind === "blocked") {
    const blockedTargetIso = account.expiresAt || account.paidUntil || account.trialEndsAt;
    const blockedTargetMs = parseDateMs(blockedTargetIso);
    const dateLabel =
      blockedTargetMs !== null
        ? new Date(Math.min(blockedTargetMs, Date.now() - DAY_MS)).toLocaleDateString("pt-BR")
        : new Date(Date.now() - DAY_MS).toLocaleDateString("pt-BR");
    return {
      label: "0 dias",
      subLabel: `Bloqueado (${dateLabel})`,
      days: 0,
      progress: 0,
      isLifetime: false,
      isExpired: true,
    };
  }

  const targetIso =
    account.statusKind === "active"
      ? account.paidUntil || account.expiresAt || account.trialEndsAt
      : account.expiresAt || account.trialEndsAt || account.paidUntil;

  const targetMs = parseDateMs(targetIso);
  if (targetMs !== null) {
    const diffMs = targetMs - Date.now();
    const days = Math.round(diffMs / DAY_MS);
    const baseWindow = account.statusKind === "active" ? 30 : 15;
    const progress = Math.round(
      Math.max(0, Math.min(100, (Math.max(0, days) / baseWindow) * 100))
    );
    const dateLabel = new Date(targetMs).toLocaleDateString("pt-BR");

    if (diffMs <= 0 || days <= 0) {
      return {
        label: "0 dias",
        subLabel: `Venceu em ${dateLabel}`,
        days: 0,
        progress: 0,
        isLifetime: false,
        isExpired: true,
      };
    }

    return {
      label: `${days} ${days === 1 ? "dia" : "dias"}`,
      subLabel: `Até ${dateLabel}`,
      days,
      progress,
      isLifetime: false,
      isExpired: false,
    };
  }

  // Fallback pela data de criação (+15 dias)
  const createdMs = parseDateMs(account.createdAt);
  if (createdMs !== null) {
    const endMs = createdMs + 15 * DAY_MS;
    const diffMs = endMs - Date.now();
    const days = Math.round(diffMs / DAY_MS);
    const progress = Math.round(
      Math.max(0, Math.min(100, (Math.max(0, days) / 15) * 100))
    );
    if (diffMs <= 0 || days <= 0) {
      return {
        label: "0 dias",
        subLabel: "Período encerrado",
        days: 0,
        progress: 0,
        isLifetime: false,
        isExpired: true,
      };
    }
    return {
      label: `${days} ${days === 1 ? "dia" : "dias"}`,
      subLabel: `Até ${new Date(endMs).toLocaleDateString("pt-BR")}`,
      days,
      progress,
      isLifetime: false,
      isExpired: false,
    };
  }

  return {
    label: "—",
    subLabel: "Sem data definida",
    days: 0,
    progress: 0,
    isLifetime: false,
    isExpired: false,
  };
}

/**
 * Executa update em uma tabela removendo automaticamente colunas ausentes do schema.
 */
async function updateWithColumnFallback(
  client: any,
  table: string,
  matchCol: string,
  matchVal: string,
  rawPayload: Record<string, any>
): Promise<{ updated: boolean; error?: string; tableMissing?: boolean }> {
  const payload = { ...rawPayload };
  for (let attempt = 0; attempt < 20; attempt++) {
    if (Object.keys(payload).length === 0) return { updated: false };
    const { data, error } = await client
      .from(table)
      .update(payload)
      .eq(matchCol, matchVal)
      .select("id");

    if (!error) {
      return { updated: Array.isArray(data) ? data.length > 0 : true };
    }

    if (isMissingTableError(error)) {
      return { updated: false, tableMissing: true };
    }

    // Tenta detectar coluna ausente
    const missingKey = Object.keys(payload).find((k) => isMissingColumnError(error, k));
    if (missingKey) {
      delete payload[missingKey];
      continue;
    }

    // Fallback se a tabela não tiver coluna matchCol
    if (isMissingColumnError(error, matchCol)) {
      return { updated: false };
    }

    return {
      updated: false,
      error: sanitizeApiErrorMessage(
        error.message || error.details,
        error.status,
        `Erro ao atualizar tabela ${table}`
      ),
    };
  }
  return { updated: false };
}

/**
 * Executa delete em uma tabela tratando erro de tabela/coluna ausente vs erro real de banco/RLS.
 */
async function deleteSafeCheck(
  client: any,
  table: string,
  matchCol: string,
  matchVal: string
): Promise<{ deletedCount: number; error?: string; tableMissing?: boolean }> {
  if (!matchVal) return { deletedCount: 0 };
  const { data, error } = await client
    .from(table)
    .delete()
    .eq(matchCol, matchVal)
    .select("id");

  if (!error) {
    return { deletedCount: Array.isArray(data) ? data.length : 0 };
  }
  if (isMissingTableError(error) || isMissingColumnError(error, matchCol)) {
    return { deletedCount: 0, tableMissing: isMissingTableError(error) };
  }
  return {
    deletedCount: 0,
    error: sanitizeApiErrorMessage(
      error.message || error.details,
      error.status,
      `Erro ao excluir em ${table}`
    ),
  };
}

export async function fetchMasterHierarchy(): Promise<{
  accounts: MasterCompanyAccount[];
  orphanSubUsers: MasterSubUser[];
  authRequired?: boolean;
  error?: string;
}> {
  const client = getSuperdb();
  if (!client) {
    return {
      accounts: [],
      orphanSubUsers: [],
      error: "Cliente SuperDB não está configurado.",
    };
  }

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      accounts: [],
      orphanSubUsers: [],
      authRequired: true,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth (role authenticated ausente).",
    };
  }

  try {
    const safeSelect = async (table: string) => {
      try {
        const res = await runPublicSelectWithColumnFallback(table, (cols) =>
          client.from(table).select(cols)
        );
        if (res.error) {
          if (isMissingTableError(res.error)) return { rows: [], error: null };
          return {
            rows: [],
            error: sanitizeApiErrorMessage(
              res.error.message || res.error.details,
              res.error.status,
              `Erro ao ler ${table}`
            ),
          };
        }
        return { rows: Array.isArray(res.data) ? res.data : [], error: null };
      } catch (e: any) {
        return { rows: [], error: e?.message || `Falha ao ler ${table}` };
      }
    };

    const [
      compRes,
      usersRes,
      profilesRes,
      usuariosRes,
      atendentesRes,
      subUsuariosRes,
    ] = await Promise.all([
      safeSelect("company_profile"),
      safeSelect("users"),
      safeSelect("profiles"),
      safeSelect("usuarios"),
      safeSelect("atendentes"),
      safeSelect("sub_usuarios"),
    ]);

    // Complementa e-mails reais do Auth se o endpoint existir
    let authRows: any[] = [];
    try {
      const r = await fetch("/api/admin/users");
      if (r.ok) {
        const parsed = await r.json();
        if (Array.isArray(parsed)) authRows = parsed;
      }
    } catch {
      // opcional
    }

    const errorsFound = [compRes.error, usersRes.error].filter(Boolean) as string[];

    // Indexar company_profile por company_id e user_id
    const compByCompanyId = new Map<string, any>();
    const compByUserId = new Map<string, any>();
    for (const cp of compRes.rows) {
      const cid = String(cp.company_id || cp.id || "").trim();
      const uid = String(cp.user_id || "").trim();
      if (cid) compByCompanyId.set(cid, cp);
      if (uid) compByUserId.set(uid, cp);
    }

    // Separar owners vs sub-usuários
    const ownerMap = new Map<string, { row: any; tables: Set<string> }>();
    const subMap = new Map<string, MasterSubUser>();

    const registerSubUser = (raw: any, tableName: string) => {
      const id = String(raw.id || "").trim();
      if (!id) return;
      const existing = subMap.get(id);
      const st = String(raw.status_sistema || raw.status || existing?.status || "ativo")
        .trim()
        .toLowerCase();
      const isBlocked = st === "bloqueado" || st === "blocked" || st === "inativo";
      const tables = new Set(existing?.sourceTables || []);
      tables.add(tableName);

      subMap.set(id, {
        id,
        name: String(
          raw.name || raw.nome || raw.nome_completo || existing?.name || "Atendente"
        ).trim(),
        email: String(raw.email || existing?.email || "").trim().toLowerCase(),
        username: String(
          raw.username || raw.login || raw.usuario || existing?.username || ""
        ).trim(),
        role: String(
          raw.cargo || raw.cargo_funcao || raw.role || existing?.role || "atendente"
        ).trim(),
        status: isBlocked ? "bloqueado" : "ativo",
        isBlocked,
        companyId:
          String(
            raw.company_id || raw.empresa_id || existing?.companyId || ""
          ).trim() || null,
        ownerId:
          String(
            raw.owner_id || raw.usuario_principal_id || existing?.ownerId || ""
          ).trim() || null,
        sourceTables: Array.from(tables),
        createdAt: raw.created_at || existing?.createdAt || null,
      });
    };

    const registerOwner = (raw: any, tableName: string) => {
      const id = String(raw.id || "").trim();
      if (!id) return;
      const existing = ownerMap.get(id);
      const tables = existing?.tables || new Set<string>();
      tables.add(tableName);
      ownerMap.set(id, {
        row: { ...(existing?.row || {}), ...raw, id },
        tables,
      });
    };

    // Ordem: menos autoritativo -> mais autoritativo
    for (const r of profilesRes.rows) {
      if (isSubUserRecord(r, "profiles")) registerSubUser(r, "profiles");
      else registerOwner(r, "profiles");
    }
    for (const r of usuariosRes.rows) {
      if (isSubUserRecord(r, "usuarios")) registerSubUser(r, "usuarios");
      else registerOwner(r, "usuarios");
    }
    for (const r of usersRes.rows) {
      if (isSubUserRecord(r, "users")) {
        ownerMap.delete(String(r.id));
        registerSubUser(r, "users");
      } else {
        registerOwner(r, "users");
      }
    }
    for (const r of atendentesRes.rows) {
      ownerMap.delete(String(r.id));
      registerSubUser(r, "atendentes");
    }
    for (const r of subUsuariosRes.rows) {
      ownerMap.delete(String(r.id));
      registerSubUser(r, "sub_usuarios");
    }

    // Mesclar auth users (sem promover sub-usuários já identificados)
    for (const au of authRows) {
      const id = String(au.id || "").trim();
      if (!id) continue;
      const meta = au.user_metadata || {};
      if (subMap.has(id) || isSubUserRecord({ id, email: au.email, ...meta }, "auth")) {
        registerSubUser(
          {
            id,
            email: au.email,
            name: meta.name || meta.nome || meta.full_name,
            username: meta.username,
            role: meta.role || meta.cargo || "atendente",
            company_id: meta.company_id,
            owner_id: meta.owner_id,
            created_at: au.created_at,
          },
          "auth"
        );
      } else {
        const prev = ownerMap.get(id)?.row || {};
        registerOwner(
          {
            ...prev,
            id,
            email: au.email || prev.email || "",
            name: prev.name || prev.nome || meta.name || meta.nome || meta.full_name || "",
            username: prev.username || meta.username || "",
            company_id: prev.company_id || meta.company_id || id,
            created_at: prev.created_at || au.created_at,
          },
          "auth"
        );
      }
    }

    // Construir lista de contas principais (Donos de Gráfica)
    const accounts: MasterCompanyAccount[] = [];
    const consumedCompanyIds = new Set<string>();
    const accountByCompanyId = new Map<string, MasterCompanyAccount>();
    const accountByOwnerId = new Map<string, MasterCompanyAccount>();

    const buildAccount = (
      ownerRow: any | null,
      ownerTables: string[],
      cpRow: any | null
    ): MasterCompanyAccount => {
      const ownerId = ownerRow?.id ? String(ownerRow.id).trim() : cpRow?.user_id ? String(cpRow.user_id).trim() : null;
      const companyId = String(
        cpRow?.company_id || ownerRow?.company_id || ownerRow?.empresa_id || cpRow?.id || ownerId || ""
      ).trim();
      const email = String(ownerRow?.email || cpRow?.email || "").trim().toLowerCase();
      const isMaster = isStrictMasterEmail(email);

      const cpTrading = String(
        cpRow?.trading_name || cpRow?.nome_fantasia || cpRow?.name || cpRow?.nome || ""
      ).trim();
      const ownerName = String(
        ownerRow?.name || ownerRow?.nome || ownerRow?.nome_completo || cpTrading || email || "Empresa sem nome"
      ).trim();
      const companyName = cpTrading || ownerName;

      const userStatus = String(
        ownerRow?.status_sistema || ownerRow?.status || ownerRow?.status_assinatura || ""
      )
        .trim()
        .toLowerCase();
      const userPlan = String(ownerRow?.plano || ownerRow?.plan || "").trim().toLowerCase();
      const cpSubStatus = String(
        cpRow?.subscription_status || cpRow?.subscriptionStatus || ""
      )
        .trim()
        .toLowerCase();

      const trialEndsAt: string | null =
        cpRow?.trial_ends_at || ownerRow?.trial_end || ownerRow?.data_expiracao || null;
      const paidUntil: string | null = cpRow?.paid_until || null;

      const isLifetime =
        isMaster ||
        userPlan === "lifetime" ||
        cpSubStatus === "lifetime" ||
        isLifetimeDate(paidUntil);

      const isBlocked =
        !isMaster &&
        (cpSubStatus === "blocked" ||
          cpSubStatus === "bloqueado" ||
          userStatus === "blocked" ||
          userStatus === "bloqueado");

      const now = Date.now();
      const paidMs = parseDateMs(paidUntil);
      const trialMs = parseDateMs(trialEndsAt);

      let statusKind: MasterAccountStatusKind = "trial";
      let expiresAt: string | null = trialEndsAt;

      if (isLifetime) {
        statusKind = "lifetime";
        expiresAt = null;
      } else if (isBlocked) {
        statusKind = "blocked";
        expiresAt = paidUntil || trialEndsAt;
      } else if (
        (cpSubStatus === "active" || cpSubStatus === "ativo") &&
        (paidMs === null || paidMs > now)
      ) {
        statusKind = "active";
        expiresAt = paidUntil;
      } else if (paidMs !== null && paidMs > now) {
        statusKind = "active";
        expiresAt = paidUntil;
      } else if (trialMs !== null && trialMs > now) {
        statusKind = "trial";
        expiresAt = trialEndsAt;
      } else if (
        cpSubStatus === "expired" ||
        cpSubStatus === "vencido" ||
        userStatus === "expired" ||
        userStatus === "vencido" ||
        (paidMs !== null && paidMs <= now) ||
        (trialMs !== null && trialMs <= now)
      ) {
        statusKind = "expired";
        expiresAt = paidUntil || trialEndsAt;
      } else if (userStatus === "ativo" || userStatus === "active") {
        statusKind = "active";
        expiresAt = paidUntil || trialEndsAt;
      } else {
        statusKind = "trial";
        expiresAt = trialEndsAt;
      }

      let cpBH = cpRow?.business_hours || cpRow?.businessHours || null;
      if (typeof cpBH === "string") {
        try { cpBH = JSON.parse(cpBH); } catch { cpBH = null; }
      }
      const cpSys = (cpBH && typeof cpBH === "object" ? cpBH._systemSettings : null) || {};
      const autoRenew = Boolean(
        !isBlocked &&
          (cpRow?.auto_renew ??
            cpRow?.autoRenew ??
            cpSys.autoRenew ??
            ownerRow?.auto_renew ??
            false)
      );
      const mpPreapprovalId: string | null =
        (cpRow?.mp_preapproval_id && String(cpRow.mp_preapproval_id).trim()) ||
        (cpSys.mpPreapprovalId && String(cpSys.mpPreapprovalId).trim()) ||
        (ownerRow?.mp_preapproval_id && String(ownerRow.mp_preapproval_id).trim()) ||
        null;

      const tables = new Set<string>(ownerTables);
      if (cpRow) tables.add("company_profile");

      return {
        id: ownerId || companyId,
        ownerId,
        companyId,
        companyProfileId: cpRow?.id ? String(cpRow.id) : null,
        companyName,
        ownerName,
        email,
        username: String(ownerRow?.username || ownerRow?.login || "").trim(),
        phone: cpRow?.phone || cpRow?.telefone || null,
        statusKind,
        subscriptionStatus: cpSubStatus || (isLifetime ? "active" : statusKind),
        trialEndsAt,
        paidUntil,
        expiresAt,
        isLifetime,
        isBlocked,
        isMaster,
        autoRenew,
        mpPreapprovalId,
        createdAt: ownerRow?.created_at || cpRow?.created_at || null,
        sourceTables: Array.from(tables),
        subUsers: [],
      };
    };

    for (const { row, tables } of ownerMap.values()) {
      const uid = String(row.id);
      const cid = String(row.company_id || row.empresa_id || "").trim();
      const cpRow =
        (cid ? compByCompanyId.get(cid) : undefined) ||
        compByUserId.get(uid) ||
        compByCompanyId.get(uid) ||
        null;

      const acc = buildAccount(row, Array.from(tables), cpRow);
      accounts.push(acc);
      if (acc.companyId) {
        consumedCompanyIds.add(acc.companyId);
        accountByCompanyId.set(acc.companyId, acc);
      }
      if (cpRow?.id) consumedCompanyIds.add(String(cpRow.id));
      if (acc.ownerId) accountByOwnerId.set(acc.ownerId, acc);
    }

    // Incluir company_profile órfãs (sem linha em users)
    for (const cp of compRes.rows) {
      const cid = String(cp.company_id || cp.id || "").trim();
      const cpId = String(cp.id || "").trim();
      if (!cid || consumedCompanyIds.has(cid) || (cpId && consumedCompanyIds.has(cpId))) {
        continue;
      }
      const acc = buildAccount(null, [], cp);
      accounts.push(acc);
      consumedCompanyIds.add(cid);
      accountByCompanyId.set(cid, acc);
      if (acc.ownerId && !accountByOwnerId.has(acc.ownerId)) {
        accountByOwnerId.set(acc.ownerId, acc);
      }
    }

    // Vincular sub-usuários às suas respectivas gráficas
    const orphanSubUsers: MasterSubUser[] = [];
    for (const sub of subMap.values()) {
      const parent =
        (sub.companyId ? accountByCompanyId.get(sub.companyId) : undefined) ||
        (sub.ownerId ? accountByOwnerId.get(sub.ownerId) : undefined) ||
        (sub.ownerId ? accountByCompanyId.get(sub.ownerId) : undefined) ||
        (sub.companyId ? accountByOwnerId.get(sub.companyId) : undefined);

      if (parent) {
        parent.subUsers.push(sub);
      } else {
        orphanSubUsers.push(sub);
      }
    }

    // Ordenar: Master no topo, depois mais recentes
    accounts.sort((a, b) => {
      if (a.isMaster && !b.isMaster) return -1;
      if (!a.isMaster && b.isMaster) return 1;
      const ta = parseDateMs(a.createdAt) || 0;
      const tb = parseDateMs(b.createdAt) || 0;
      return tb - ta;
    });

    for (const acc of accounts) {
      acc.subUsers.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    }

    return {
      accounts,
      orphanSubUsers,
      error:
        accounts.length === 0 && errorsFound.length > 0
          ? errorsFound.join(" | ")
          : undefined,
    };
  } catch (err: any) {
    return {
      accounts: [],
      orphanSubUsers: [],
      error: err?.message || "Erro inesperado ao carregar dados do SuperDB.",
    };
  }
}

export interface MasterEditCompanyInput {
  companyName: string;
  ownerName: string;
  email: string;
  statusKind: "trial" | "active" | "blocked" | "lifetime";
  expiresDateYmd: string; // YYYY-MM-DD (vazio se lifetime)
}

export async function masterUpdateCompanyAccount(
  account: MasterCompanyAccount,
  input: MasterEditCompanyInput
): Promise<{ success: boolean; authRequired?: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado." };

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      success: false,
      authRequired: true,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth. Faça login novamente antes de alterar dados.",
    };
  }

  const cleanCompanyName = input.companyName.trim();
  const cleanOwnerName = input.ownerName.trim() || cleanCompanyName;
  const cleanEmail = input.email.trim().toLowerCase();
  if (!cleanCompanyName || !cleanEmail) {
    return { success: false, error: "Nome e e-mail são obrigatórios." };
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const isLifetime = input.statusKind === "lifetime";
  const isBlocked = input.statusKind === "blocked";
  const isActive = input.statusKind === "active";

  let targetIso: string | null = null;
  if (isLifetime) {
    targetIso = LIFETIME_DATE_ISO;
  } else if (isBlocked) {
    const yesterdayIso = new Date(nowMs - DAY_MS).toISOString();
    if (input.expiresDateYmd) {
      const parsed = new Date(`${input.expiresDateYmd}T23:59:59.000Z`);
      if (!Number.isNaN(parsed.getTime()) && parsed.getTime() < nowMs) {
        targetIso = parsed.toISOString();
      } else {
        targetIso = yesterdayIso;
      }
    } else {
      targetIso = yesterdayIso;
    }
  } else if (input.expiresDateYmd) {
    const parsed = new Date(`${input.expiresDateYmd}T23:59:59.000Z`);
    if (!Number.isNaN(parsed.getTime())) {
      targetIso = parsed.toISOString();
    }
  }

  const cpSubStatus = isBlocked
    ? "blocked"
    : isLifetime || isActive
    ? "active"
    : "trial";

  const cpPayload: Record<string, any> = {
    name: cleanCompanyName,
    nome: cleanCompanyName,
    trading_name: cleanCompanyName,
    nome_fantasia: cleanCompanyName,
    subscription_status: cpSubStatus,
    is_lifetime: isLifetime,
    updated_at: nowIso,
  };

  if (isLifetime) {
    cpPayload.paid_until = LIFETIME_DATE_ISO;
    cpPayload.expires_at = LIFETIME_DATE_ISO;
  } else if (isBlocked && targetIso) {
    cpPayload.trial_ends_at = targetIso;
    cpPayload.paid_until = targetIso;
    cpPayload.expires_at = targetIso;
    cpPayload.auto_renew = false;
  } else if (isActive && targetIso) {
    cpPayload.paid_until = targetIso;
    cpPayload.expires_at = targetIso;
  } else if (input.statusKind === "trial" && targetIso) {
    cpPayload.trial_ends_at = targetIso;
    cpPayload.expires_at = targetIso;
    // Se mudou de active para trial, limpa paid_until futuro se houver
    cpPayload.paid_until = null;
    cpPayload.auto_renew = false;
  }

  const userStatusStr = isBlocked ? "bloqueado" : isActive || isLifetime ? "ativo" : "trial";
  const userPlanStr = isLifetime ? "lifetime" : isActive ? "mensal" : "trial";
  const userPayload: Record<string, any> = {
    name: cleanOwnerName,
    nome: cleanOwnerName,
    email: cleanEmail,
    status: userStatusStr,
    status_sistema: isBlocked ? "bloqueado" : "ativo",
    status_assinatura: userStatusStr,
    plano: userPlanStr,
    plan: userPlanStr,
    is_lifetime: isLifetime,
    ...(isBlocked ? { auto_renew: false } : {}),
    updated_at: nowIso,
  };
  if (targetIso) {
    userPayload.trial_end = isLifetime ? null : targetIso;
    userPayload.trial_ends_at = isLifetime ? null : targetIso;
    userPayload.data_expiracao = isLifetime ? null : targetIso;
    userPayload.expires_at = isLifetime ? null : targetIso;
  }

  const errors: string[] = [];
  let anyUpdated = false;

  // 1. Atualiza company_profile
  if (account.companyProfileId) {
    const r = await updateWithColumnFallback(
      client,
      "company_profile",
      "id",
      account.companyProfileId,
      cpPayload
    );
    if (r.error) errors.push(`company_profile: ${r.error}`);
    if (r.updated) anyUpdated = true;
  } else if (account.companyId) {
    const r = await updateWithColumnFallback(
      client,
      "company_profile",
      "company_id",
      account.companyId,
      cpPayload
    );
    if (r.error) errors.push(`company_profile: ${r.error}`);
    if (r.updated) anyUpdated = true;
  }

  // Se não existia company_profile ainda, tenta criar para garantir persistência das colunas de assinatura
  if (!anyUpdated && account.companyId && errors.length === 0) {
    const { error: insErr } = await client.from("company_profile").insert({
      id: account.companyId,
      company_id: account.companyId,
      ...(account.ownerId ? { user_id: account.ownerId } : {}),
      trading_name: cleanCompanyName,
      name: cleanCompanyName,
      subscription_status: cpSubStatus,
      ...(cpPayload.trial_ends_at !== undefined ? { trial_ends_at: cpPayload.trial_ends_at } : {}),
      ...(cpPayload.paid_until !== undefined ? { paid_until: cpPayload.paid_until } : {}),
      created_at: nowIso,
      updated_at: nowIso,
    });
    if (!insErr) anyUpdated = true;
  }

  // 2. Atualiza users / profiles / usuarios
  if (account.ownerId) {
    for (const tbl of ["users", "profiles", "usuarios"]) {
      const r = await updateWithColumnFallback(
        client,
        tbl,
        "id",
        account.ownerId,
        userPayload
      );
      if (r.error && !r.tableMissing) {
        if (tbl === "users") errors.push(`users: ${r.error}`);
      }
      if (r.updated) anyUpdated = true;
    }
  }

  if (errors.length > 0 && !anyUpdated) {
    return { success: false, error: errors.join(" | ") };
  }
  if (!anyUpdated) {
    return {
      success: false,
      error:
        "Nenhum registro foi alterado no SuperDB. Verifique as permissões (RLS) das tabelas company_profile e users.",
    };
  }

  if (account.companyId) {
    broadcastRealtime(account.companyId, "company_profile_updated", {
      profile: {
        tradingName: cleanCompanyName,
        subscriptionStatus: cpSubStatus,
        isLifetime,
        ...(cpPayload.trial_ends_at !== undefined ? { trialEndsAt: cpPayload.trial_ends_at } : {}),
        ...(cpPayload.paid_until !== undefined ? { paidUntil: cpPayload.paid_until } : {}),
      },
    });
  }

  return { success: true };
}

export async function masterAddDaysToCompany(
  account: MasterCompanyAccount,
  extraDays: number
): Promise<{ success: boolean; authRequired?: boolean; newDateIso?: string; error?: string }> {
  if (account.isMaster) {
    return { success: false, error: "A conta Master já possui acesso permanente." };
  }
  const safeDays = Math.round(Number(extraDays));
  if (!Number.isFinite(safeDays) || safeDays <= 0 || safeDays > 3650) {
    return { success: false, error: "Informe uma quantidade válida de dias (1 a 3650)." };
  }

  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado." };

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      success: false,
      authRequired: true,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth. Faça login novamente antes de alterar prazos.",
    };
  }

  const now = Date.now();
  const isPaidActive = account.statusKind === "active" && !account.isLifetime;
  const currentExpMs = parseDateMs(
    isPaidActive ? account.paidUntil || account.expiresAt : account.trialEndsAt || account.expiresAt
  );
  const baseMs = currentExpMs !== null && currentExpMs > now ? currentExpMs : now;
  const newDateIso = new Date(baseMs + safeDays * DAY_MS).toISOString();
  const nowIso = new Date().toISOString();

  const nextCpStatus = isPaidActive ? "active" : "trial";
  const cpPayload: Record<string, any> = {
    subscription_status: nextCpStatus,
    ...(isPaidActive ? { paid_until: newDateIso } : { trial_ends_at: newDateIso }),
    updated_at: nowIso,
  };

  const userPayload: Record<string, any> = {
    status: isPaidActive ? "ativo" : "trial",
    status_sistema: "ativo",
    status_assinatura: isPaidActive ? "ativo" : "trial",
    trial_end: newDateIso,
    data_expiracao: newDateIso,
    updated_at: nowIso,
  };

  const errors: string[] = [];
  let anyUpdated = false;

  if (account.companyProfileId || account.companyId) {
    const r = await updateWithColumnFallback(
      client,
      "company_profile",
      account.companyProfileId ? "id" : "company_id",
      account.companyProfileId || account.companyId,
      cpPayload
    );
    if (r.error) errors.push(`company_profile: ${r.error}`);
    if (r.updated) anyUpdated = true;
  }

  if (account.ownerId) {
    for (const tbl of ["users", "profiles", "usuarios"]) {
      const r = await updateWithColumnFallback(client, tbl, "id", account.ownerId, userPayload);
      if (r.error && tbl === "users") errors.push(`users: ${r.error}`);
      if (r.updated) anyUpdated = true;
    }
  }

  if (!anyUpdated) {
    return {
      success: false,
      error:
        errors.join(" | ") ||
        "Não foi possível somar os dias no SuperDB (nenhuma linha atualizada).",
    };
  }

  if (account.companyId) {
    broadcastRealtime(account.companyId, "company_profile_updated", {
      profile: {
        subscriptionStatus: nextCpStatus,
        ...(isPaidActive ? { paidUntil: newDateIso } : { trialEndsAt: newDateIso }),
      },
    });
  }

  return { success: true, newDateIso };
}

export async function masterSetCompanyStatus(
  account: MasterCompanyAccount,
  target: "active" | "blocked" | "trial" | "lifetime"
): Promise<{ success: boolean; error?: string }> {
  if (account.isMaster) {
    return { success: false, error: "A conta Master não pode ser alterada ou bloqueada." };
  }

  const now = Date.now();
  let expiresDateYmd = "";
  if (target === "active") {
    const nextMs = now + 30 * DAY_MS;
    expiresDateYmd = new Date(nextMs).toISOString().slice(0, 10);
  } else if (target === "trial") {
    const currentTrial = parseDateMs(account.trialEndsAt);
    const nextMs = currentTrial && currentTrial > now ? currentTrial : now + 15 * DAY_MS;
    expiresDateYmd = new Date(nextMs).toISOString().slice(0, 10);
  } else if (target === "blocked") {
    expiresDateYmd = new Date(now - DAY_MS).toISOString().slice(0, 10);
  }

  return masterUpdateCompanyAccount(account, {
    companyName: account.companyName,
    ownerName: account.ownerName,
    email: account.email,
    statusKind: target,
    expiresDateYmd,
  });
}

export async function masterDeleteSubUser(
  subUser: MasterSubUser
): Promise<{ success: boolean; authRequired?: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado." };
  if (isStrictMasterEmail(subUser.email)) {
    return { success: false, error: "A conta Master não pode ser excluída." };
  }

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      success: false,
      authRequired: true,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth. Faça login novamente antes de excluir.",
    };
  }

  const tables = ["atendentes", "sub_usuarios", "usuarios", "users", "profiles"];
  const errors: string[] = [];
  let totalDeleted = 0;

  for (const tbl of tables) {
    const r = await deleteSafeCheck(client, tbl, "id", subUser.id);
    if (r.error && !r.tableMissing) errors.push(`${tbl}: ${r.error}`);
    totalDeleted += r.deletedCount;
  }

  if (errors.length > 0 && totalDeleted === 0) {
    return { success: false, error: errors.join(" | ") };
  }
  if (totalDeleted === 0) {
    return {
      success: false,
      error:
        "Nenhum registro do sub-usuário foi apagado no SuperDB. Verifique as permissões DELETE (RLS) no banco.",
    };
  }
  return { success: true };
}

export async function masterUpdateSubUser(
  subUser: MasterSubUser,
  input: { name: string; email: string; username: string; role: string; isBlocked: boolean }
): Promise<{ success: boolean; authRequired?: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado." };

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      success: false,
      authRequired: true,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth. Faça login novamente antes de atualizar.",
    };
  }

  const cleanName = input.name.trim();
  if (!cleanName) return { success: false, error: "Informe o nome do sub-usuário." };

  const cleanEmail = input.email.trim().toLowerCase();
  const cleanUser = input.username.trim();
  const cleanRole = input.role.trim() || "atendente";
  const statusStr = input.isBlocked ? "bloqueado" : "ativo";
  const nowIso = new Date().toISOString();

  const payload: Record<string, any> = {
    name: cleanName,
    nome: cleanName,
    nome_completo: cleanName,
    ...(cleanEmail ? { email: cleanEmail } : {}),
    ...(cleanUser ? { username: cleanUser, login: cleanUser, usuario: cleanUser } : {}),
    role: cleanRole,
    cargo: cleanRole,
    cargo_funcao: cleanRole,
    status: statusStr,
    status_sistema: statusStr,
    ativo: !input.isBlocked,
    updated_at: nowIso,
  };

  const errors: string[] = [];
  let anyUpdated = false;
  for (const tbl of ["atendentes", "sub_usuarios", "usuarios", "users", "profiles"]) {
    const r = await updateWithColumnFallback(client, tbl, "id", subUser.id, payload);
    if (r.error && !r.tableMissing) errors.push(`${tbl}: ${r.error}`);
    if (r.updated) anyUpdated = true;
  }

  if (!anyUpdated) {
    return {
      success: false,
      error:
        errors.join(" | ") ||
        "Não foi possível atualizar o sub-usuário no SuperDB.",
    };
  }
  return { success: true };
}

/**
 * Exclui definitivamente uma gráfica e todos os seus sub-usuários vinculados nas tabelas do SuperDB.
 */
export async function masterDeleteCompanyRoot(
  account: MasterCompanyAccount
): Promise<{ success: boolean; authRequired?: boolean; deletedRows: number; error?: string }> {
  if (account.isMaster) {
    return {
      success: false,
      deletedRows: 0,
      error: "O Administrador Master absoluto não pode ser excluído.",
    };
  }
  const client = getSuperdb();
  if (!client) {
    return { success: false, deletedRows: 0, error: "SuperDB não conectado." };
  }

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      success: false,
      authRequired: true,
      deletedRows: 0,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth. Faça login novamente antes de excluir.",
    };
  }

  const errors: string[] = [];
  let deletedRows = 0;

  const track = (tbl: string, r: { deletedCount: number; error?: string; tableMissing?: boolean }) => {
    deletedRows += r.deletedCount;
    if (r.error && !r.tableMissing) {
      errors.push(`${tbl}: ${r.error}`);
    }
  };

  // 1. Apagar todos os sub-usuários conhecidos individualmente
  for (const sub of account.subUsers) {
    for (const tbl of ["atendentes", "sub_usuarios", "usuarios", "users", "profiles"]) {
      track(tbl, await deleteSafeCheck(client, tbl, "id", sub.id));
    }
  }

  // 2. Varredura por vínculo de company_id / owner_id / usuario_principal_id (para não deixar sobras)
  if (account.companyId) {
    for (const tbl of ["atendentes", "sub_usuarios"]) {
      track(tbl, await deleteSafeCheck(client, tbl, "company_id", account.companyId));
      track(tbl, await deleteSafeCheck(client, tbl, "empresa_id", account.companyId));
    }
  }
  if (account.ownerId) {
    for (const tbl of ["atendentes", "sub_usuarios", "usuarios", "users"]) {
      track(tbl, await deleteSafeCheck(client, tbl, "owner_id", account.ownerId));
      track(tbl, await deleteSafeCheck(client, tbl, "usuario_principal_id", account.ownerId));
    }
  }

  // 3. Apagar company_profile e empresa_config da gráfica
  if (account.companyProfileId) {
    track("company_profile", await deleteSafeCheck(client, "company_profile", "id", account.companyProfileId));
  }
  if (account.companyId) {
    track("company_profile", await deleteSafeCheck(client, "company_profile", "company_id", account.companyId));
    track("empresa_config", await deleteSafeCheck(client, "empresa_config", "company_id", account.companyId));
    track("empresa_config", await deleteSafeCheck(client, "empresa_config", "id", account.companyId));
  }

  // 4. Apagar o dono nas tabelas de usuários
  if (account.ownerId) {
    for (const tbl of ["users", "profiles", "usuarios"]) {
      track(tbl, await deleteSafeCheck(client, tbl, "id", account.ownerId));
    }
  }

  if (errors.length > 0 && deletedRows === 0) {
    return { success: false, deletedRows: 0, error: errors.join(" | ") };
  }
  if (deletedRows === 0) {
    return {
      success: false,
      deletedRows: 0,
      error:
        "Nenhum registro foi apagado no SuperDB. Verifique se as permissões DELETE (RLS) estão liberadas nas tabelas users e company_profile.",
    };
  }
  if (errors.length > 0) {
    return {
      success: false,
      deletedRows,
      error: `Exclusão parcial (${deletedRows} registro(s) removido(s)), com erro em: ${errors.join(" | ")}`,
    };
  }

  return { success: true, deletedRows };
}
