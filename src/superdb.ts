import {
  superdb,
  createEphemeralSuperDbClient,
  getSuperdb,
  getSuperDbUrl,
  getSuperDbAnonKey,
  getSuperDbProject,
  isSuperDbConfigured,
  isHtmlPayload,
  sanitizeApiErrorMessage,
  parseJsonResponseSafe,
  cleanClientEnv,
  extractProjectFromJwt,
  isValidSuperdbJwt
} from "./services/superdb";
import {
  User,
  CompanyProfile,
  Sale,
  Expense,
  CashRegisterState,
  CashRegisterSession,
  SupportFeedback,
  SupportConfig,
  CatalogProduct,
  ArtQueueItem,
  ArtQueueStatus,
  BusinessSegment,
  inferSaleSegment,
  inferExpenseSegment,
  inferProductSegment,
  normalizeBusinessSegment,
  normalizeExpenseSegment,
} from "./types";
import {
  loadExpenseSegmentMap,
  loadProductSegmentMap,
  setExpenseSegmentInCache,
  setProductSegmentInCache,
} from "./utils/segmentStorage";
import { broadcastRealtime, realtimeManager } from "./realtime";
import { extractSettingsFromBusinessHours, packBusinessHoursWithSettings } from "./utils/companySettingsSerializer";
import { dedupeById } from "./utils/dedupe";
import { sanitizeImageOrUrl, sanitizeRecordForDb, sanitizeTextInput } from "./utils/sanitize";
import { beginPendingWrite, endPendingWrite } from "./utils/atomicSync";

export {
  superdb,
  createEphemeralSuperDbClient,
  getSuperdb,
  getSuperDbUrl,
  getSuperDbAnonKey,
  getSuperDbProject,
  isSuperDbConfigured,
  isHtmlPayload,
  sanitizeApiErrorMessage,
  parseJsonResponseSafe
};

export type SuperDBClient = any;

const MASTER_ADMIN_EMAIL = "vendas.impactodigital2@gmail.com";
const AUTH_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INVALID_TENANT_TOKENS = new Set([
  "",
  "global",
  "default",
  "general",
  "null",
  "undefined",
  "none",
  "nan",
]);

export function isValidTenantToken(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  return trimmed.length > 0 && !INVALID_TENANT_TOKENS.has(trimmed.toLowerCase());
}

function isCurrentStoredUserMaster(): boolean {
  const cur = getCurrentUserFromStorage();
  if (!cur) return false;
  const role = String(cur.role || cur.cargo || "").trim().toLowerCase();
  const email = String(cur.email || "").trim().toLowerCase();
  return role === "master" || email === MASTER_ADMIN_EMAIL;
}

function buildTenantAllowedSet(
  userOrId?: User | string | null,
  extraIds: Array<string | null | undefined> = []
): Set<string> {
  const allowed = new Set<string>();
  const cid = resolveCompanyId(userOrId);
  const oid = getAuthenticatedOwnerUserId(userOrId);
  if (isValidTenantToken(cid)) allowed.add(cid.trim());
  if (isValidTenantToken(oid)) allowed.add(oid.trim());
  if (typeof userOrId === "string" && isValidTenantToken(userOrId)) {
    allowed.add(userOrId.trim());
  } else if (userOrId && typeof userOrId === "object") {
    if (isValidTenantToken(userOrId.id)) allowed.add(userOrId.id.trim());
    if (isValidTenantToken(userOrId.company_id)) allowed.add(userOrId.company_id.trim());
    if (isValidTenantToken(userOrId.owner_id)) allowed.add(userOrId.owner_id.trim());
  }
  for (const extra of extraIds) {
    if (isValidTenantToken(extra)) allowed.add(extra.trim());
  }
  return allowed;
}

export function doesClientRowBelongToTenant(
  row: any,
  allowedIds: Set<string> | string[],
  options?: { allowMatchingRowId?: boolean }
): boolean {
  const allowed = allowedIds instanceof Set ? allowedIds : new Set(allowedIds.filter(isValidTenantToken));
  if (allowed.size === 0 || !row || typeof row !== "object") return false;

  const tenantCandidates: string[] = [];
  const rawCols = [
    row.company_id,
    row.companyId,
    row.empresa_id,
    row.tenant_id,
    row.tenantId,
    row.owner_id,
    row.ownerId,
    row.usuario_principal_id,
    row.usuario_id,
  ];
  for (const c of rawCols) {
    if (c !== null && c !== undefined && String(c).trim() !== "") {
      tenantCandidates.push(String(c).trim());
    }
  }

  let parsedJsonObj: any = null;
  const rawUid = row.user_id ?? row.userId;
  if (rawUid !== null && rawUid !== undefined && String(rawUid).trim() !== "") {
    const uidStr = String(rawUid).trim();
    if (uidStr.startsWith("{")) {
      try {
        const cleanJson = uidStr.substring(uidStr.indexOf("{"), uidStr.lastIndexOf("}") + 1);
        parsedJsonObj = JSON.parse(cleanJson || uidStr);
      } catch {}
      if (parsedJsonObj && typeof parsedJsonObj === "object") {
        const jsonCols = [
          parsedJsonObj.company_id,
          parsedJsonObj.companyId,
          parsedJsonObj.empresa_id,
          parsedJsonObj.tenant_id,
          parsedJsonObj.tenantId,
          parsedJsonObj.owner_id,
          parsedJsonObj.ownerId,
          parsedJsonObj.user_id,
          parsedJsonObj.userId,
        ];
        for (const jc of jsonCols) {
          if (jc !== null && jc !== undefined && String(jc).trim() !== "") {
            tenantCandidates.push(String(jc).trim());
          }
        }
      }
    } else {
      tenantCandidates.push(uidStr);
    }
  }

  if (options?.allowMatchingRowId && row.id && allowed.has(String(row.id).trim())) {
    if (tenantCandidates.length === 0) return true;
  }

  if (tenantCandidates.length === 0) {
    return false;
  }

  return tenantCandidates.some((c) => isValidTenantToken(c) && allowed.has(c));
}

export function generateTenantUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getCurrentUserFromStorage(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("NUCLEO_CURRENT_USER");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && isValidTenantToken(parsed.id)) {
      return parsed;
    }
  } catch {}
  return null;
}

export function getAuthenticatedUserIdFromStorage(): string | null {
  const parsed = getCurrentUserFromStorage();
  return parsed?.id?.trim() || null;
}

export function getAuthenticatedOwnerUserId(userOrId?: User | string | null): string {
  if (userOrId && typeof userOrId === "object") {
    if (isValidTenantToken(userOrId.owner_id)) return userOrId.owner_id.trim();
    if (isValidTenantToken(userOrId.id)) return userOrId.id.trim();
    return "";
  }
  const stored = getCurrentUserFromStorage();
  if (typeof userOrId === "string" && isValidTenantToken(userOrId)) {
    const idTrimmed = userOrId.trim();
    if (
      stored &&
      (stored.id === idTrimmed || stored.owner_id === idTrimmed || stored.company_id === idTrimmed)
    ) {
      if (isValidTenantToken(stored.owner_id)) return stored.owner_id.trim();
      if (isValidTenantToken(stored.id)) return stored.id.trim();
      return idTrimmed;
    }
    return idTrimmed;
  }
  if (stored) {
    if (isValidTenantToken(stored.owner_id)) return stored.owner_id.trim();
    if (isValidTenantToken(stored.id)) return stored.id.trim();
  }
  return "";
}

export function resolveCompanyId(userOrId?: User | string | null): string {
  if (userOrId && typeof userOrId === "object") {
    const candidate = userOrId.company_id || userOrId.owner_id || userOrId.id || "";
    return isValidTenantToken(candidate) ? candidate.trim() : "";
  }
  const stored = getCurrentUserFromStorage();
  if (typeof userOrId === "string" && isValidTenantToken(userOrId)) {
    const idTrimmed = userOrId.trim();
    if (
      stored &&
      (stored.id === idTrimmed || stored.owner_id === idTrimmed || stored.company_id === idTrimmed)
    ) {
      const candidate = stored.company_id || stored.owner_id || idTrimmed;
      return isValidTenantToken(candidate) ? candidate.trim() : "";
    }
    return idTrimmed;
  }
  if (stored) {
    const candidate = stored.company_id || stored.owner_id || stored.id || "";
    return isValidTenantToken(candidate) ? candidate.trim() : "";
  }
  return "";
}

export function getActiveCompanyIdFromStorage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const u = getCurrentUserFromStorage();
    if (u) {
      const resolved = u.company_id || u.owner_id || u.id || "";
      return isValidTenantToken(resolved) ? resolved.trim() : null;
    }
    const stored = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
    return isValidTenantToken(stored) ? stored.trim() : null;
  } catch {
    return null;
  }
}

let memoryCashCloseCooldownUntil = 0;
let memoryCashOpenCooldownUntil = 0;
let memoryLastCashActionAt = 0;

export async function clearTenantIndexedDbCache(): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const { setIndexedDbItem } = await import("./utils/indexedDb");
    await Promise.allSettled([
      setIndexedDbItem("NUCLEO_COMPANY_LOGO", null),
      setIndexedDbItem("NUCLEO_COMPANY_PROFILE", null),
      setIndexedDbItem("NUCLEO_DAILY_BACKUP_FILE", null),
      setIndexedDbItem("NUCLEO_DAILY_BACKUP_HISTORY", []),
      setIndexedDbItem("NUCLEO_SAVED_ORCAMENTOS_V1", []),
      setIndexedDbItem("NUCLEO_CARTS_V1", []),
    ]);
  } catch {}
}

export function clearAllTenantBrowserCache(options?: { keepAuthSession?: boolean }): void {
  if (typeof window === "undefined") return;
  const preservedAuthKeys = new Set([
    "NUCLEO_CURRENT_USER",
    "NUCLEO_ACTIVE_COMPANY_ID",
    "NUCLEO_ACTIVE_USER_ID",
    "NUCLEO_SOUND_ENABLED",
    "NUCLEO_PRINTER_FORMAT",
    "superdb.auth.session",
  ]);
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (key === "NUCLEO_DEVICE_UNIQUE_ID") continue;
      if (options?.keepAuthSession && (preservedAuthKeys.has(key) || key.startsWith("sb-"))) {
        continue;
      }
      const lower = key.toLowerCase();
      if (
        key.startsWith("NUCLEO_") ||
        key.startsWith("nexvolt_") ||
        key.startsWith("DAILY_BACKUP_") ||
        key.startsWith("offline_mirror_") ||
        key === "offline_sync_queue" ||
        lower.startsWith("quick_sales") ||
        lower.startsWith("quicksales") ||
        lower.startsWith("vendas_rapidas") ||
        key.startsWith("product_meta_") ||
        key.startsWith("WAL_") ||
        key.startsWith("app_orcamentos_count_") ||
        (!options?.keepAuthSession && (key.startsWith("sb-") || lower.includes("superdb")))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => {
      try { localStorage.removeItem(k); } catch {}
    });
    if (!options?.keepAuthSession) {
      try { sessionStorage.clear(); } catch {}
      try { realtimeManager.resetCompanyId(); } catch {}
    } else {
      try {
        sessionStorage.removeItem("NUCLEO_STANDBY_ACTIVE");
        sessionStorage.removeItem("NUCLEO_ACTIVE_TAB");
        sessionStorage.removeItem("NUCLEO_ADMIN_UNLOCKED");
      } catch {}
    }
  } catch (e) {
    console.warn("Erro ao limpar cache local do navegador:", e);
  }
  memoryCashCloseCooldownUntil = 0;
  memoryCashOpenCooldownUntil = 0;
  memoryLastCashActionAt = 0;
  clearTenantIndexedDbCache().catch(() => {});
}

export function isMissingColumnError(error: any, columnName = "company_id"): boolean {
  if (!error) return false;
  const msg = String(error.message || error.details || error.hint || "").toLowerCase();
  const col = columnName.toLowerCase();
  return (
    msg.includes(`'${col}'`) ||
    msg.includes(`"${col}"`) ||
    (msg.includes(col) && (msg.includes("does not exist") || msg.includes("could not find") || msg.includes("schema cache")))
  );
}

export function normalizeUserString(str: string): string {
  return (str || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^@/, "");
}

export function getAdminDomain(email?: string, username?: string): string {
  if (email && email.includes("@")) {
    const domain = email.split("@")[1].toLowerCase().trim();
    const publicDomains = ["gmail.com", "hotmail.com", "outlook.com", "yahoo.com", "yahoo.com.br", "bol.com.br", "uol.com.br", "live.com"];
    if (publicDomains.includes(domain)) {
      const localPart = email.split("@")[0].toLowerCase().trim().replace(/[^a-z0-9]/g, "");
      return `${localPart}.${domain}`;
    }
    return domain;
  }
  const fallbackUser = (username || "empresa").toLowerCase().trim().replace(/[^a-z0-9]/g, "");
  return `${fallbackUser}.local`;
}

function translateSuperdbAuthError(err: any, fallback: string): string {
  const code = String(err?.code || "").toLowerCase().trim();
  const rawMsg = sanitizeApiErrorMessage(err?.message || err, err?.status, fallback);
  const lower = rawMsg.toLowerCase();

  if (
    code === "invalid_credentials" ||
    lower.includes("invalid email or password") ||
    lower.includes("invalid login credentials")
  ) {
    return "E-mail ou senha incorretos.";
  }
  if (code === "invalid_otp" || code === "otp_expired" || lower.includes("otp") && (lower.includes("invalid") || lower.includes("expired") || lower.includes("expir"))) {
    return "Código de verificação inválido ou expirado. Confira os 6 dígitos e tente novamente.";
  }
  if (code === "user_already_exists" || lower.includes("already registered") || lower.includes("already exists") || lower.includes("já existe")) {
    return "Este e-mail já está cadastrado. Faça login ou use a opção 'Esqueci minha senha'.";
  }
  if (lower.includes("current_password") || lower.includes("senha atual")) {
    return "Este e-mail já possui uma conta com senha cadastrada. Faça login na tela inicial ou clique em 'Esqueci minha senha'.";
  }
  if (lower.includes("rate limit") || err?.status === 429) {
    return "Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.";
  }
  return rawMsg || fallback;
}

function normalizePermissionsField(raw: any): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

async function safeSyncUserRecordDirect(client: any, user: User): Promise<{ ok: boolean; error?: string }> {
  if (!client || !user?.id) return { ok: false, error: "Dados do usuário inválidos." };
  const nowIso = new Date().toISOString();
  const defaultTrialEnd = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
  const isAttendant =
    user.role === "atendente" ||
    user.role === "seller" ||
    (!!user.owner_id && user.owner_id !== user.id && !user.is_admin);
  const finalRole = isAttendant ? "atendente" : (user.role === "master" ? "master" : "admin");
  const finalCompanyId = user.company_id || user.owner_id || user.id;
  const finalOwnerId = isAttendant ? (user.owner_id || null) : null;
  const finalName = String(user.name || user.username || "Usuário").trim();
  const finalUsername = String(user.username || (user.email ? user.email.split("@")[0] : "usuario")).trim().replace(/^@/, "");
  const finalStatus = user.status_assinatura || user.status || "trial";
  const finalPerms = isAttendant
    ? (Array.isArray(user.permissions) && user.permissions.length > 0
      ? user.permissions
      : ["ver_vendas", "registrar_caixa", "cadastrar_produtos", "ver_clientes"])
    : [];

  const usersRes = await safeTableUpsert(client, "users", {
    id: user.id,
    user_id: user.id,
    company_id: finalCompanyId,
    owner_id: finalOwnerId,
    name: finalName,
    nome: finalName,
    username: finalUsername,
    usuario: finalUsername,
    email: user.email || null,
    password: "",
    role: finalRole,
    cargo: user.cargo || finalRole,
    tipo: isAttendant ? "atendente" : "admin",
    is_admin: !isAttendant,
    permissions: finalPerms,
    status: user.status || "trial",
    status_sistema: user.status_sistema || "ativo",
    status_assinatura: finalStatus,
    plano: (user as any).plano || "trial",
    trial_end: user.trial_end || defaultTrialEnd,
    data_expiracao: user.data_expiracao || defaultTrialEnd,
    created_at: user.created_at || nowIso,
    updated_at: nowIso
  });

  const usuariosRes = await safeTableUpsert(client, "usuarios", {
    id: user.id,
    company_id: finalCompanyId,
    empresa_id: finalCompanyId,
    usuario_principal_id: finalOwnerId,
    owner_id: finalOwnerId,
    user_id: user.id,
    nome_completo: finalName,
    nome: finalName,
    name: finalName,
    login: finalUsername,
    username: finalUsername,
    usuario: finalUsername,
    email: user.email || null,
    senha_hash: "",
    role: finalRole,
    cargo_funcao: finalRole,
    cargo: finalRole,
    permissoes: finalPerms,
    status: user.status || "trial",
    created_at: user.created_at || nowIso,
    updated_at: nowIso
  }).catch(() => ({ error: null }));

  await safeTableUpsert(client, "profiles", {
    id: user.id,
    company_id: finalCompanyId,
    user_id: user.id,
    owner_id: finalOwnerId,
    name: finalName,
    nome: finalName,
    email: user.email || null,
    password: "",
    role: finalRole,
    status: user.status || "trial",
    status_sistema: user.status_sistema || "ativo",
    status_assinatura: finalStatus,
    plano: (user as any).plano || "trial",
    trial_end: user.trial_end || defaultTrialEnd,
    data_expiracao: user.data_expiracao || defaultTrialEnd,
    created_at: user.created_at || nowIso,
    updated_at: nowIso
  }).catch(() => {});

  if (usersRes?.error && usuariosRes?.error) {
    return {
      ok: false,
      error: usersRes.error.message || "Erro ao gravar dados do usuário no SuperDB."
    };
  }
  return { ok: true };
}

async function ensureInitialCompanyProfileDirect(
  client: any,
  userId: string,
  companyId: string,
  companyName?: string
): Promise<void> {
  if (!client || !userId || !companyId) return;
  const nowIso = new Date().toISOString();
  const displayName = String(companyName || "Minha Gráfica").trim() || "Minha Gráfica";

  try {
    let { data: existing } = await client
      .from("company_profile")
      .select("id,company_id")
      .eq("company_id", companyId)
      .limit(1);

    if (!Array.isArray(existing) || existing.length === 0) {
      const trialEndsAtIso = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
      await upsertWithSchemaFallback(client, "company_profile", {
        id: companyId,
        company_id: companyId,
        user_id: userId,
        name: displayName,
        nome: displayName,
        trading_name: displayName,
        nome_fantasia: displayName,
        subscription_status: "trial",
        trial_ends_at: trialEndsAtIso,
        paid_until: null,
        last_payment_id: null,
        created_at: nowIso,
        updated_at: nowIso
      });
    }
  } catch {}

  try {
    await safeTableUpsert(client, "empresa_config", {
      id: companyId,
      user_id: userId,
      company_id: companyId,
      nome: displayName,
      trading_name: displayName,
      updated_at: nowIso
    });
  } catch {}
}

async function resolveEmailByUsernameDirect(client: any, rawUsername: string): Promise<string | null> {
  const clean = rawUsername.trim().toLowerCase().replace(/^@/, "");
  if (!clean || !client) return null;
  if (AUTH_EMAIL_REGEX.test(clean)) return clean;

  const tables = [
    { name: "users", cols: ["username", "usuario"] },
    { name: "atendentes", cols: ["login", "username"] },
    { name: "usuarios", cols: ["login", "username", "usuario"] },
    { name: "sub_usuarios", cols: ["login", "username"] }
  ];

  for (const tbl of tables) {
    for (const col of tbl.cols) {
      try {
        const { data, error } = await client
          .from(tbl.name)
          .select("email")
          .eq(col, clean)
          .limit(1)
          .maybeSingle();
        if (!error && data?.email && AUTH_EMAIL_REGEX.test(String(data.email).trim())) {
          return String(data.email).trim().toLowerCase();
        }
      } catch {}
    }
  }
  return null;
}

async function enrichAuthUserFromDbDirect(client: any, authUser: any): Promise<{ user: User; dbUser: any }> {
  const emailStr = String(authUser?.email || "").trim().toLowerCase();
  const meta = (authUser?.user_metadata && typeof authUser.user_metadata === "object") ? authUser.user_metadata : {};
  const fallbackName = String(meta.name || meta.nome || meta.fullName || emailStr.split("@")[0] || "Usuário").trim();
  const fallbackUsername = String(meta.username || emailStr.split("@")[0] || "usuario").trim().replace(/^@/, "");

  let dbUser: any = null;
  const tablesToCheck = ["users", "usuarios", "atendentes", "sub_usuarios", "profiles"];

  for (const tbl of tablesToCheck) {
    try {
      const byId = await runPublicSelectWithColumnFallback(tbl, (cols) =>
        client.from(tbl).select(cols).eq("id", authUser.id).limit(1).maybeSingle()
      );
      if (byId?.data) {
        dbUser = byId.data;
        break;
      }
      if (emailStr) {
        const byEmail = await runPublicSelectWithColumnFallback(tbl, (cols) =>
          client.from(tbl).select(cols).eq("email", emailStr).limit(1).maybeSingle()
        );
        if (byEmail?.data) {
          dbUser = byEmail.data;
          break;
        }
      }
    } catch {}
  }

  const dbOwner = dbUser?.owner_id || dbUser?.usuario_principal_id || meta.owner_id || null;
  const rawRole = String(
    dbUser?.role || dbUser?.cargo || dbUser?.cargo_funcao || dbUser?.tipo || meta.role || "admin"
  ).toLowerCase().trim();

  const isAttendantUser =
    rawRole === "atendente" ||
    rawRole === "seller" ||
    rawRole === "vendedor" ||
    (!!dbOwner && dbOwner !== authUser.id);

  let realCompanyId = String(
    dbUser?.company_id || dbUser?.empresa_id || meta.company_id || ""
  ).trim();

  if (isAttendantUser && !realCompanyId && dbOwner) {
    for (const pTbl of ["users", "usuarios"]) {
      try {
        const pRes = await client.from(pTbl).select("id,company_id").eq("id", dbOwner).limit(1).maybeSingle();
        if (pRes?.data?.company_id) {
          realCompanyId = String(pRes.data.company_id).trim();
          break;
        }
      } catch {}
    }
  }

  if (!realCompanyId) {
    realCompanyId = isAttendantUser ? (dbOwner || authUser.id) : authUser.id;
  }

  const isExactMaster = emailStr === MASTER_ADMIN_EMAIL;
  const resolvedIsAdmin = isExactMaster ? true : !isAttendantUser;
  const resolvedRole = isExactMaster ? "master" : (isAttendantUser ? "atendente" : "admin");
  const resolvedCargo = isExactMaster ? "master" : (dbUser?.cargo || dbUser?.cargo_funcao || resolvedRole);
  const resolvedStatus = isExactMaster ? "ativo" : String(dbUser?.status || dbUser?.status_assinatura || "trial").trim();
  const resolvedStatusAssinatura = isExactMaster ? "ativo" : String(dbUser?.status_assinatura || dbUser?.status || "trial").trim();
  const resolvedStatusSistema = isExactMaster ? "ativo" : String(dbUser?.status_sistema || dbUser?.status || "ativo").trim();
  const resolvedPermissions = !isExactMaster && isAttendantUser
    ? normalizePermissionsField(dbUser?.permissions ?? dbUser?.permissoes ?? meta.permissions)
    : [];

  const enrichedUser: User = {
    id: authUser.id,
    name: dbUser?.name || dbUser?.nome || dbUser?.nome_completo || fallbackName,
    username: dbUser?.username || dbUser?.usuario || dbUser?.login || fallbackUsername,
    email: emailStr,
    password: "",
    owner_id: isExactMaster ? authUser.id : (isAttendantUser ? dbOwner : undefined),
    company_id: isExactMaster ? authUser.id : realCompanyId,
    role: resolvedRole,
    cargo: resolvedCargo,
    permissions: resolvedPermissions,
    status: resolvedStatus,
    status_assinatura: resolvedStatusAssinatura,
    status_sistema: resolvedStatusSistema,
    trial_end: dbUser?.trial_end || dbUser?.data_expiracao,
    data_expiracao: dbUser?.data_expiracao || dbUser?.trial_end,
    created_at: dbUser?.created_at || authUser.created_at || new Date().toISOString(),
    is_admin: resolvedIsAdmin
  };

  return { user: enrichedUser, dbUser };
}

export async function dbSendRegistrationOtp(email: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "SuperDB não configurado." };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { success: false, error: "Por favor, informe um e-mail válido." };
  }

  try {
    const { error } = await client.auth.signInWithOtp({
      email: cleanEmail,
      options: { channel: "email" }
    });
    if (error) {
      return { success: false, error: translateSuperdbAuthError(error, "Não foi possível enviar o código de verificação.") };
    }
    return { success: true, error: null };
  } catch (err: any) {
    return { success: false, error: translateSuperdbAuthError(err, "Falha de conexão ao enviar código de verificação.") };
  }
}

export async function dbVerifyRegistrationOtpAndSetup(params: {
  email: string;
  code: string;
  fullName: string;
  username: string;
  password: string;
}): Promise<{ user: User | null; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { user: null, error: "SuperDB não configurado." };
  }

  const cleanEmail = params.email.trim().toLowerCase();
  const cleanCode = params.code.replace(/\s+/g, "").trim();
  const cleanName = params.fullName.trim();
  const cleanUsername = params.username.trim().toLowerCase().replace(/^@/, "");
  const password = params.password;

  if (!cleanEmail || !AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { user: null, error: "E-mail inválido." };
  }
  if (!cleanCode || cleanCode.length < 6) {
    return { user: null, error: "Digite o código de 6 dígitos enviado para o seu e-mail." };
  }
  if (!cleanName || !cleanUsername) {
    return { user: null, error: "Preencha nome completo e usuário de login." };
  }
  if (!password || password.length < 8) {
    return { user: null, error: "A senha deve ter no mínimo 8 caracteres." };
  }

  try {
    const { data: verifyData, error: verifyErr } = await client.auth.verifyOtp({
      email: cleanEmail,
      code: cleanCode
    });

    if (verifyErr || !verifyData?.user?.id) {
      return {
        user: null,
        error: translateSuperdbAuthError(verifyErr, "Código inválido ou expirado. Confira os 6 dígitos e tente novamente.")
      };
    }

    const authUser = verifyData.user;
    const existingMeta = (authUser.user_metadata && typeof authUser.user_metadata === "object") ? authUser.user_metadata : {};
    const generatedCompanyId =
      (typeof existingMeta.company_id === "string" && existingMeta.company_id.trim())
        ? existingMeta.company_id.trim()
        : generateTenantUUID();

    const { error: updateErr } = await client.auth.updateUser({
      password,
      data: {
        name: cleanName,
        nome: cleanName,
        username: cleanUsername,
        role: "admin",
        cargo: "admin",
        is_admin: true,
        owner_id: null,
        company_id: generatedCompanyId
      }
    });

    if (updateErr) {
      await client.auth.signOut("local").catch(() => {});
      return {
        user: null,
        error: translateSuperdbAuthError(updateErr, "Não foi possível definir a senha da conta.")
      };
    }

    const nowIso = new Date().toISOString();
    const trialEndIso = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const registeredUser: User = {
      id: authUser.id,
      name: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      password: "",
      company_id: generatedCompanyId,
      role: "admin",
      cargo: "admin",
      permissions: [],
      status: "trial",
      status_assinatura: "trial",
      status_sistema: "ativo",
      trial_end: trialEndIso,
      data_expiracao: trialEndIso,
      created_at: nowIso,
      is_admin: true
    };

    const syncRes = await safeSyncUserRecordDirect(client, registeredUser);
    if (!syncRes.ok) {
      await client.auth.signOut("local").catch(() => {});
      return { user: null, error: syncRes.error || "Erro ao salvar cadastro da empresa no SuperDB." };
    }

    await ensureInitialCompanyProfileDirect(client, authUser.id, generatedCompanyId, cleanName);

    // Clear OTP setup session so user completes daily login cleanly with password
    await client.auth.signOut("local").catch(() => {});

    return { user: registeredUser, error: null };
  } catch (err: any) {
    await client.auth.signOut("local").catch(() => {});
    return {
      user: null,
      error: translateSuperdbAuthError(err, "Erro ao validar código de verificação no SuperDB.")
    };
  }
}

export async function dbSendPasswordResetEmail(email: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "SuperDB não configurado." };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { success: false, error: "Informe um endereço de e-mail válido." };
  }
  try {
    const redirectTo = typeof window !== "undefined" ? window.location.origin : undefined;
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, redirectTo ? { redirectTo } : undefined);
    if (error) {
      return { success: false, error: translateSuperdbAuthError(error, "Não foi possível enviar o e-mail de recuperação.") };
    }
    return { success: true, error: null };
  } catch (err: any) {
    return { success: false, error: translateSuperdbAuthError(err, "Falha ao solicitar recuperação de senha.") };
  }
}

export async function dbSendPasswordRecoveryOtp(email: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "SuperDB não configurado." };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { success: false, error: "Informe um endereço de e-mail válido." };
  }

  try {
    const { error } = await client.auth.signInWithOtp({
      email: cleanEmail,
      options: { channel: "email" }
    });
    if (error) {
      return { success: false, error: translateSuperdbAuthError(error, "Não foi possível enviar o código de recuperação.") };
    }
    return { success: true, error: null };
  } catch (err: any) {
    return { success: false, error: translateSuperdbAuthError(err, "Falha de conexão ao enviar código de recuperação.") };
  }
}

async function clearAuxiliaryPasswordsForVerifiedEmail(client: any, verifiedSessionEmail: string): Promise<void> {
  const cleanVerifiedEmail = verifiedSessionEmail.trim().toLowerCase();
  if (!client || !cleanVerifiedEmail || !AUTH_EMAIL_REGEX.test(cleanVerifiedEmail)) return;
  const nowIso = new Date().toISOString();

  const targets: Array<{ table: string; patch: Record<string, any> }> = [
    { table: "users", patch: { password: "", updated_at: nowIso } },
    { table: "usuarios", patch: { senha_hash: "", updated_at: nowIso } },
    { table: "profiles", patch: { password: "", updated_at: nowIso } },
    { table: "company_profile", patch: { updated_at: nowIso } }
  ];

  for (const target of targets) {
    try {
      await client
        .from(target.table)
        .update(target.patch)
        .eq("email", cleanVerifiedEmail);
    } catch {}
  }
}

export async function dbCompletePasswordRecoveryWithOtp(params: {
  lockedEmail: string;
  otpCode: string;
  newPassword: string;
}): Promise<{
  success: boolean;
  verifiedEmail?: string;
  needsResetLinkFallback?: boolean;
  error: string | null;
}> {
  if (!isSuperDbConfigured()) {
    return { success: false, error: "SuperDB não configurado." };
  }

  const lockedEmail = String(params.lockedEmail || "").trim().toLowerCase();
  const cleanCode = String(params.otpCode || "").replace(/\s+/g, "").trim();
  const newPassword = String(params.newPassword || "");

  if (!lockedEmail || !AUTH_EMAIL_REGEX.test(lockedEmail)) {
    return {
      success: false,
      error: "E-mail da solicitação de recuperação ausente ou inválido. Reinicie o processo."
    };
  }
  if (!cleanCode || cleanCode.length < 6) {
    return { success: false, error: "Digite o código de 6 dígitos enviado para o seu e-mail." };
  }
  if (!newPassword || newPassword.length < 8) {
    return { success: false, error: "A nova senha deve ter no mínimo 8 caracteres." };
  }

  const recoveryClient = createEphemeralSuperDbClient();
  if (!recoveryClient) {
    return { success: false, error: "SuperDB não configurado no ambiente." };
  }
  try {
    const { data: verifyData, error: verifyErr } = await recoveryClient.auth.verifyOtp({
      email: lockedEmail,
      code: cleanCode
    });

    if (verifyErr || !verifyData?.session?.access_token || !verifyData?.user) {
      await recoveryClient.auth.signOut("local").catch(() => {});
      return {
        success: false,
        error: translateSuperdbAuthError(verifyErr, "Código OTP inválido ou expirado. Confira o código enviado para " + lockedEmail + ".")
      };
    }

    const sessionEmail = String(
      verifyData.session.user?.email || verifyData.user?.email || ""
    ).trim().toLowerCase();

    if (!sessionEmail || sessionEmail !== lockedEmail) {
      await recoveryClient.auth.signOut("local").catch(() => {});
      return {
        success: false,
        error: "O e-mail autenticado pelo código OTP não corresponde ao e-mail original da solicitação."
      };
    }

    const { error: updateErr } = await recoveryClient.auth.updateUser({
      password: newPassword
    });

    if (updateErr) {
      await recoveryClient.auth.signOut("local").catch(() => {});
      const errMsgLower = String(updateErr?.message || "").toLowerCase();
      const requiresCurrentPassword =
        errMsgLower.includes("current_password") ||
        errMsgLower.includes("senha atual") ||
        errMsgLower.includes("current password");

      return {
        success: false,
        needsResetLinkFallback: requiresCurrentPassword,
        error: requiresCurrentPassword
          ? `Esta conta já possui senha cadastrada. Envie o link oficial de redefinição para ${lockedEmail} para concluir a troca.`
          : translateSuperdbAuthError(updateErr, "Não foi possível atualizar a senha desta conta.")
      };
    }

    // Atualiza tabelas auxiliares filtrando estritamente pelo session.user.email verificado no verifyOtp
    await clearAuxiliaryPasswordsForVerifiedEmail(recoveryClient, sessionEmail);
    await recoveryClient.auth.signOut("local").catch(() => {});

    return {
      success: true,
      verifiedEmail: sessionEmail,
      error: null
    };
  } catch (err: any) {
    await recoveryClient.auth.signOut("local").catch(() => {});
    return {
      success: false,
      error: translateSuperdbAuthError(err, "Erro ao validar código OTP e redefinir a senha.")
    };
  }
}

export async function dbConfirmPasswordReset(token: string, newPassword: string): Promise<{ success: boolean; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "SuperDB não configurado." };
  }
  const cleanToken = token.replace(/^Bearer\s+/i, "").trim();
  if (!cleanToken) {
    return { success: false, error: "Token de recuperação ausente ou inválido. Solicite um novo link." };
  }
  if (!newPassword || newPassword.length < 8) {
    return { success: false, error: "A nova senha deve ter no mínimo 8 caracteres." };
  }

  try {
    const { error } = await client.auth.resetPassword({
      token: cleanToken,
      password: newPassword
    });
    if (!error) {
      return { success: true, error: null };
    }

    // Fallback if token was an implicit session access_token JWT
    if (cleanToken.split(".").length === 3) {
      try {
        const res = await fetch(`${getSuperDbUrl()}/auth/v1/user/password`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cleanToken}`,
            apikey: getSuperDbAnonKey(),
            "X-SuperDB-Project": getSuperDbProject()
          },
          body: JSON.stringify({ new_password: newPassword })
        });
        if (res.ok) {
          try {
            const userRes = await fetch(`${getSuperDbUrl()}/auth/v1/user`, {
              method: "GET",
              headers: {
                Authorization: `Bearer ${cleanToken}`,
                apikey: getSuperDbAnonKey(),
                "X-SuperDB-Project": getSuperDbProject()
              }
            });
            const userJson = await userRes.json().catch(() => null);
            const verifiedEmail = String(userJson?.user?.email || userJson?.email || "").trim().toLowerCase();
            if (verifiedEmail) {
              await clearAuxiliaryPasswordsForVerifiedEmail(client, verifiedEmail);
            }
          } catch {}
          return { success: true, error: null };
        }
      } catch {}
    }

    return {
      success: false,
      error: translateSuperdbAuthError(error, "Link de recuperação inválido ou expirado. Solicite um novo link.")
    };
  } catch (err: any) {
    return { success: false, error: translateSuperdbAuthError(err, "Erro ao redefinir a senha.") };
  }
}

export async function ensureMasterAuthenticatedSession(): Promise<{
  authenticated: boolean;
  email?: string;
  error?: string;
}> {
  const client = getSuperdb();
  if (!client) {
    return {
      authenticated: false,
      error: "SuperDB não configurado.",
    };
  }

  try {
    const { data, error } = await client.auth.getSession();
    const accessToken = data?.session?.access_token;
    if (error || !accessToken) {
      return {
        authenticated: false,
        error: "Sessão Master sem autenticação ativa (role authenticated) no SuperDB.",
      };
    }

    const { data: userData, error: userErr } = await client.auth.getUser();
    const authUser = userData?.user || data?.session?.user;
    const authEmail = String(authUser?.email || "").trim().toLowerCase();
    if (userErr || !authUser) {
      return {
        authenticated: false,
        error: "Sessão Master expirada ou inválida no SuperDB Auth.",
      };
    }

    if (authEmail !== MASTER_ADMIN_EMAIL) {
      return {
        authenticated: false,
        email: authEmail,
        error: `Sessão autenticada como "${authEmail}", diferente da conta Master (${MASTER_ADMIN_EMAIL}).`,
      };
    }

    return { authenticated: true, email: authEmail };
  } catch (err: any) {
    return {
      authenticated: false,
      error: translateSuperdbAuthError(err, "Falha ao validar sessão Master no SuperDB Auth."),
    };
  }
}

export async function dbCreateCompanyAccountAsMaster(
  fullName: string,
  username: string,
  email: string,
  password: string
): Promise<{ user: User | null; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { user: null, error: "SuperDB não configurado." };
  }

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      user: null,
      error: authCheck.error || "Sessão Master não autenticada no SuperDB Auth.",
    };
  }

  const cleanName = fullName.trim();
  const cleanUser = username.trim().toLowerCase().replace(/^@/, "");
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanName || !cleanUser || !AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { user: null, error: "Preencha nome, usuário e e-mail válido." };
  }
  if (!password || password.length < 8) {
    return { user: null, error: "A senha deve ter no mínimo 8 caracteres." };
  }

  try {
    const companyId = generateTenantUUID();
    const ephClient = createEphemeralSuperDbClient();
    if (!ephClient) {
      return { user: null, error: "SuperDB não configurado no ambiente." };
    }
    const { data, error } = await ephClient.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          name: cleanName,
          nome: cleanName,
          username: cleanUser,
          role: "admin",
          cargo: "admin",
          is_admin: true,
          owner_id: null,
          company_id: companyId,
        },
      },
    });
    await ephClient.auth.signOut("local").catch(() => {});

    if (error || !data?.user?.id) {
      return {
        user: null,
        error: translateSuperdbAuthError(error, "Falha ao registrar nova gráfica no SuperDB Auth."),
      };
    }

    const trialEndIso = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const newUser: User = {
      id: data.user.id,
      name: cleanName,
      username: cleanUser,
      email: cleanEmail,
      password: "",
      company_id: companyId,
      role: "admin",
      cargo: "admin",
      permissions: [],
      status: "trial",
      status_assinatura: "trial",
      status_sistema: "ativo",
      trial_end: trialEndIso,
      data_expiracao: trialEndIso,
      created_at: new Date().toISOString(),
      is_admin: true,
    };

    const syncRes = await safeSyncUserRecordDirect(client, newUser);
    if (!syncRes.ok) {
      return {
        user: null,
        error: syncRes.error || "Usuário criado no Auth, mas houve erro ao salvar no banco.",
      };
    }
    await ensureInitialCompanyProfileDirect(client, data.user.id, companyId, cleanName);
    return { user: newUser, error: null };
  } catch (err: any) {
    return {
      user: null,
      error: translateSuperdbAuthError(err, "Falha de conexão ao criar nova gráfica no SuperDB."),
    };
  }
}

export async function dbSignIn(usernameOrEmail: string, password: string): Promise<{ user: User | null; error: string | null }> {
  const trimmed = usernameOrEmail.trim();
  const cleanUsername = trimmed.startsWith("@") ? trimmed.substring(1) : trimmed;

  const client = getSuperdb();
  if (!client) {
    return { user: null, error: "SuperDB não configurado." };
  }

  try {
    const isMasterAttempt =
      cleanUsername.toLowerCase() === MASTER_ADMIN_EMAIL ||
      cleanUsername.toLowerCase() === "master";

    let loginEmail = isMasterAttempt
      ? MASTER_ADMIN_EMAIL
      : cleanUsername.includes("@")
        ? cleanUsername.toLowerCase()
        : await resolveEmailByUsernameDirect(client, cleanUsername);

    if (!loginEmail) {
      loginEmail = `${cleanUsername.toLowerCase()}@empresa.local`;
    }

    const { data, error } = await client.auth.signInWithPassword({
      email: loginEmail,
      password
    });

    if (error || !data?.user) {
      return {
        user: null,
        error: translateSuperdbAuthError(error, "E-mail ou senha incorretos.")
      };
    }

    const enriched = await enrichAuthUserFromDbDirect(client, data.user);
    if (!enriched.dbUser) {
      await safeSyncUserRecordDirect(client, enriched.user).catch(() => {});
      if (enriched.user.role === "admin") {
        await ensureInitialCompanyProfileDirect(client, enriched.user.id, resolveCompanyId(enriched.user), enriched.user.name);
      }
    }

    return { user: { ...enriched.user, password: "" }, error: null };
  } catch (err: any) {
    return {
      user: null,
      error: translateSuperdbAuthError(err, "Erro de conexão com o SuperDB Auth.")
    };
  }
}

export async function dbVerifyAdminCredentials(usernameOrEmail: string, password: string): Promise<{ user: User | null; error: string | null }> {
  const trimmed = usernameOrEmail.trim();
  const cleanUsername = trimmed.startsWith("@") ? trimmed.substring(1) : trimmed;

  if (!cleanUsername || !password) {
    return { user: null, error: "Informe usuário/e-mail e senha de Administrador." };
  }

  // Autenticação Master delegada ao endpoint seguro no servidor (usa variável de ambiente no backend, sem senha hardcoded no cliente)
  if (cleanUsername.toLowerCase() === MASTER_ADMIN_EMAIL || cleanUsername.toLowerCase() === "master") {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usernameOrEmail: MASTER_ADMIN_EMAIL, password })
      });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json?.user) {
        return { user: { ...json.user, password: "" }, error: null };
      }
    } catch {}
  }

  const ephClient = createEphemeralSuperDbClient();
  if (!ephClient) {
    return { user: null, error: "SuperDB não configurado no ambiente." };
  }
  const activeClient = getSuperdb() || ephClient;

  try {
    let loginEmail = cleanUsername.includes("@")
      ? cleanUsername.toLowerCase()
      : await resolveEmailByUsernameDirect(activeClient, cleanUsername);

    if (!loginEmail) {
      return { user: null, error: "Informe um e-mail de Administrador válido." };
    }

    const { data, error } = await ephClient.auth.signInWithPassword({
      email: loginEmail,
      password
    });

    if (error || !data?.user) {
      return { user: null, error: translateSuperdbAuthError(error, "Senha incorreta de Administrador.") };
    }

    const enriched = await enrichAuthUserFromDbDirect(ephClient, data.user);
    await ephClient.auth.signOut("local").catch(() => {});
    return { user: { ...enriched.user, password: "" }, error: null };
  } catch (err: any) {
    return { user: null, error: translateSuperdbAuthError(err, "Falha de conexão ao autorizar Administrador.") };
  }
}

export async function dbSaveAttendantAccount(params: {
  id?: string | null;
  name: string;
  username: string;
  email: string;
  password?: string;
  permissions?: string[];
  ownerId: string;
  companyId: string;
  adminEmail?: string;
}): Promise<{ success: boolean; user?: User; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado." };

  const cleanName = params.name.trim();
  const cleanUsername = params.username.trim().toLowerCase().replace(/^@/, "");
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanPassword = (params.password || "").trim();
  const adminEmail = (params.adminEmail || "").trim().toLowerCase();
  const targetCompanyId = params.companyId.trim();
  const targetOwnerId = params.ownerId.trim();
  const normalizedPerms = Array.isArray(params.permissions) && params.permissions.length > 0
    ? params.permissions.map(String)
    : ["ver_vendas", "registrar_caixa", "cadastrar_produtos", "ver_clientes"];

  if (!cleanName || !cleanUsername || !cleanEmail) {
    return { success: false, error: "Nome, usuário e e-mail são obrigatórios." };
  }
  if (!AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { success: false, error: "Informe um e-mail válido para a atendente." };
  }
  if (adminEmail && cleanEmail === adminEmail && (!params.id || params.id !== targetOwnerId)) {
    return { success: false, error: "O e-mail da atendente deve ser diferente do e-mail do Administrador." };
  }
  if (!params.id && cleanPassword.length < 6) {
    return { success: false, error: "A senha da atendente deve conter no mínimo 6 caracteres." };
  }
  if (params.id && cleanPassword.length > 0 && cleanPassword.length < 6) {
    return { success: false, error: "A nova senha deve conter no mínimo 6 caracteres." };
  }
  if (!targetCompanyId || !targetOwnerId) {
    return { success: false, error: "Empresa ou Administrador não identificados." };
  }

  try {
    // Verify unique email across team tables
    for (const tbl of ["users", "usuarios", "atendentes", "sub_usuarios"]) {
      try {
        const dup = await client.from(tbl).select("id,email").eq("email", cleanEmail).limit(1).maybeSingle();
        if (dup?.data && (!params.id || String(dup.data.id) !== String(params.id))) {
          return { success: false, error: "Já existe um usuário cadastrado com este e-mail." };
        }
      } catch {}
    }

    let targetId = params.id ? String(params.id).trim() : "";

    // When creating a new attendant, register them natively in SuperDB Auth via ephemeral client
    // so the current Admin's active session is never overwritten.
    if (!targetId) {
      const ephClient = createEphemeralSuperDbClient();
      if (!ephClient) {
        return { success: false, error: "SuperDB não configurado no ambiente." };
      }
      const { data: signUpData, error: signUpErr } = await ephClient.auth.signUp({
        email: cleanEmail,
        password: cleanPassword,
        options: {
          data: {
            name: cleanName,
            nome: cleanName,
            username: cleanUsername,
            role: "atendente",
            cargo: "atendente",
            is_admin: false,
            owner_id: targetOwnerId,
            company_id: targetCompanyId,
            permissions: normalizedPerms
          }
        }
      });
      await ephClient.auth.signOut("local").catch(() => {});

      if (signUpErr || !signUpData?.user?.id) {
        return {
          success: false,
          error: translateSuperdbAuthError(signUpErr, "Não foi possível criar o acesso da atendente no SuperDB Auth.")
        };
      }
      targetId = signUpData.user.id;
    }

    const nowIso = new Date().toISOString();
    const attendantUser: User = {
      id: targetId,
      name: cleanName,
      username: cleanUsername,
      email: cleanEmail,
      password: "",
      owner_id: targetOwnerId,
      company_id: targetCompanyId,
      role: "atendente",
      cargo: "atendente",
      permissions: normalizedPerms,
      status: "ativo",
      status_assinatura: "ativo",
      status_sistema: "ativo",
      is_admin: false,
      created_at: nowIso
    };

    const syncRes = await safeSyncUserRecordDirect(client, attendantUser);
    await safeTableUpsert(client, "atendentes", {
      id: targetId,
      owner_id: targetOwnerId,
      usuario_principal_id: targetOwnerId,
      empresa_id: targetCompanyId,
      company_id: targetCompanyId,
      nome_completo: cleanName,
      nome: cleanName,
      name: cleanName,
      login: cleanUsername,
      username: cleanUsername,
      email: cleanEmail,
      senha_hash: "",
      senha: "",
      password: "",
      role: "atendente",
      cargo_funcao: "atendente",
      cargo: "atendente",
      permissoes: normalizedPerms,
      status: "ativo",
      updated_at: nowIso
    }).catch(() => {});

    await safeTableUpsert(client, "sub_usuarios", {
      id: targetId,
      usuario_principal_id: targetOwnerId,
      owner_id: targetOwnerId,
      company_id: targetCompanyId,
      nome_completo: cleanName,
      login: cleanUsername,
      email: cleanEmail,
      senha_hash: "",
      cargo_funcao: "atendente",
      permissoes: normalizedPerms
    }).catch(() => {});

    if (!syncRes.ok) {
      return { success: false, error: syncRes.error || "Erro ao salvar atendente nas tabelas do SuperDB." };
    }

    broadcastRealtime(targetCompanyId, "users_updated", { user: attendantUser });
    return { success: true, user: attendantUser };
  } catch (err: any) {
    return { success: false, error: translateSuperdbAuthError(err, "Erro ao cadastrar atendente.") };
  }
}

export async function dbSignUp(fullName: string, username: string, emailOptional: string, password: string): Promise<{ user: User | null; error: string | null }> {
  const client = getSuperdb();
  if (!client) {
    return { user: null, error: "SuperDB não configurado." };
  }
  const cleanName = fullName.trim();
  const cleanUser = username.trim().toLowerCase().replace(/^@/, "");
  const cleanEmail = emailOptional.trim().toLowerCase();
  if (!cleanName || !cleanUser || !AUTH_EMAIL_REGEX.test(cleanEmail)) {
    return { user: null, error: "Preencha todos os dados corretamente." };
  }
  if (!password || password.length < 8) {
    return { user: null, error: "A senha deve ter no mínimo 8 caracteres." };
  }
  try {
    clearAllTenantBrowserCache({ keepAuthSession: false });
    const companyId = generateTenantUUID();
    const { data, error } = await client.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          name: cleanName,
          nome: cleanName,
          username: cleanUser,
          role: "admin",
          cargo: "admin",
          is_admin: true,
          owner_id: null,
          company_id: companyId
        }
      }
    });
    if (error || !data?.user?.id) {
      return { user: null, error: translateSuperdbAuthError(error, "Falha ao registrar empresa no SuperDB.") };
    }
    const trialEndIso = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
    const newUser: User = {
      id: data.user.id,
      name: cleanName,
      username: cleanUser,
      email: cleanEmail,
      password: "",
      company_id: companyId,
      role: "admin",
      cargo: "admin",
      permissions: [],
      status: "trial",
      status_assinatura: "trial",
      status_sistema: "ativo",
      trial_end: trialEndIso,
      data_expiracao: trialEndIso,
      created_at: new Date().toISOString(),
      is_admin: true
    };
    await safeSyncUserRecordDirect(client, newUser);
    await ensureInitialCompanyProfileDirect(client, data.user.id, companyId, cleanName);
    return { user: newUser, error: null };
  } catch (err: any) {
    return { user: null, error: translateSuperdbAuthError(err, "Falha de conexão com o SuperDB Auth.") };
  }
}

export async function dbSignOut(): Promise<void> {
  const client = getSuperdb();
  try {
    if (client?.auth) {
      await client.auth.signOut("local").catch(() => {});
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("superdb.auth.session");
    }
  } catch {}
}

export async function dbVerifyUserSession(userId: string): Promise<User | null> {
  if (!userId || !userId.trim() || !getAuthenticatedUserIdFromStorage()) return null;
  if (userId === "master-admin-impacto") {
    return getCurrentUserFromStorage();
  }

  const client = getSuperdb();
  if (!client) return null;

  try {
    for (const tbl of ["users", "usuarios", "atendentes", "sub_usuarios", "profiles"]) {
      const { data, error } = await runPublicSelectWithColumnFallback(tbl, (cols) =>
        client.from(tbl).select(cols).eq("id", userId).limit(1).maybeSingle()
      );
      if (!error && data) {
        const currentStored = getCurrentUserFromStorage();
        const isAtt =
          data.role === "atendente" ||
          data.role === "seller" ||
          (!!data.owner_id && data.owner_id !== data.id && !data.is_admin);
        return {
          ...(currentStored || {}),
          id: data.id,
          name: data.name || data.nome || data.nome_completo || currentStored?.name || "Usuário",
          username: data.username || data.usuario || data.login || currentStored?.username || "",
          email: data.email || currentStored?.email || "",
          password: "",
          owner_id: data.owner_id || data.usuario_principal_id || currentStored?.owner_id,
          company_id: data.company_id || data.empresa_id || currentStored?.company_id || data.owner_id || data.id,
          role: isAtt ? "atendente" : (data.role || currentStored?.role || "admin"),
          cargo: data.cargo || data.cargo_funcao || currentStored?.cargo || "admin",
          permissions: normalizePermissionsField(data.permissions ?? data.permissoes ?? currentStored?.permissions),
          status: data.status || data.status_assinatura || currentStored?.status || "ativo",
          status_assinatura: data.status_assinatura || data.status || currentStored?.status_assinatura || "ativo",
          status_sistema: data.status_sistema || data.status || currentStored?.status_sistema || "ativo",
          trial_end: data.trial_end || data.data_expiracao || currentStored?.trial_end,
          data_expiracao: data.data_expiracao || data.trial_end || currentStored?.data_expiracao,
          is_admin: !isAtt && (data.is_admin !== false)
        } as User;
      }
    }
    return null;
  } catch (err) {
    console.error("Error verifying database user session directly:", err);
    return null;
  }
}

export async function dbLoadSessionUser(): Promise<User | null> {
  if (!getAuthenticatedUserIdFromStorage()) return null;
  const client = getSuperdb();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session?.access_token) {
      if (error && typeof window !== "undefined") {
        localStorage.removeItem("superdb.auth.session");
      }
      return null;
    }

    const { data: userData, error: userErr } = await client.auth.getUser();
    if (userErr || !userData?.user) {
      if (typeof window !== "undefined") {
        localStorage.removeItem("superdb.auth.session");
      }
      return null;
    }

    const enriched = await enrichAuthUserFromDbDirect(client, userData.user);
    return enriched.user;
  } catch (e: any) {
    console.error("Error retrieving user session directly from SuperDB:", e);
  }
  return null;
}

export async function dbUpdateSubscriptionStatus(userId: string, status: string): Promise<boolean> {
  if (!userId || !userId.trim() || !getAuthenticatedUserIdFromStorage()) return false;
  const client = getSuperdb();
  if (!client) return false;
  try {
    const { error } = await client
      .from("users")
      .update({ status_assinatura: status })
      .eq("id", userId);
    return !error;
  } catch {
    return false;
  }
}

const toSafeNum = (val: any, fallback = 0): number => {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
};

const extractMissingColFromErr = (err: any): string | null => {
  const msg = String(err?.message || "");
  const code = String(err?.code || "");
  const m =
    msg.match(/Could not find the '([^']+)' column/i) ||
    msg.match(/column "([^"]+)" of relation "[^"]+" does not exist/i) ||
    msg.match(/column ([^\s]+) of relation "[^"]+" does not exist/i);
  if (m && m[1]) return m[1].replace(/^["']|["']$/g, "");
  if (code === "PGRST204" || code === "42703") {
    const g = msg.match(/'([^']+)'/) || msg.match(/"([^"]+)"/);
    if (g && g[1]) return g[1];
  }
  return null;
};

const SENSITIVE_AUTH_COLUMN_NAMES = new Set([
  "password",
  "senha",
  "senha_hash",
  "password_hash",
  "pass",
  "secret",
  "token",
]);

export const PUBLIC_USER_TABLE_COLUMNS: Record<string, string[]> = {
  users: [
    "id", "company_id", "owner_id", "user_id", "name", "nome", "username", "usuario",
    "email", "role", "cargo", "tipo", "is_admin", "permissions", "status",
    "status_sistema", "status_assinatura", "plano", "trial_end", "data_expiracao",
    "created_at", "updated_at",
  ],
  usuarios: [
    "id", "company_id", "empresa_id", "user_id", "owner_id", "usuario_principal_id",
    "nome_completo", "nome", "name", "login", "username", "usuario", "email",
    "cargo_funcao", "cargo", "role", "permissoes", "permissions", "status",
    "created_at", "updated_at",
  ],
  atendentes: [
    "id", "company_id", "empresa_id", "user_id", "owner_id", "usuario_principal_id",
    "nome_completo", "nome", "name", "login", "username", "email",
    "cargo_funcao", "cargo", "role", "permissoes", "permissions",
    "created_at", "updated_at",
  ],
  sub_usuarios: [
    "id", "company_id", "empresa_id", "user_id", "owner_id", "usuario_principal_id",
    "nome_completo", "login", "email", "cargo_funcao", "permissoes",
    "criado_em", "created_at", "updated_at",
  ],
  profiles: [
    "id", "company_id", "user_id", "owner_id", "name", "nome", "email", "role",
    "status", "status_sistema", "status_assinatura", "plano", "trial_end",
    "data_expiracao", "created_at", "updated_at",
  ],
  company_profile: [
    "id", "company_id", "user_id", "owner_id", "trading_name", "nome_fantasia",
    "name", "nome", "email", "subscription_status", "paid_until", "trial_ends_at",
    "created_at", "updated_at",
  ],
};

export async function runPublicSelectWithColumnFallback<T = any>(
  table: string,
  runQuery: (selectClause: string) => Promise<{ data: T; error: any }>,
  overrideColumns?: string[]
): Promise<{ data: T; error: any }> {
  const baseCols = (
    overrideColumns && overrideColumns.length > 0
      ? overrideColumns
      : PUBLIC_USER_TABLE_COLUMNS[table] || ["id"]
  ).filter((col) => {
    const clean = String(col || "").trim().toLowerCase();
    return clean !== "*" && clean.length > 0 && !SENSITIVE_AUTH_COLUMN_NAMES.has(clean);
  });

  let cols = Array.from(new Set(baseCols));
  if (cols.length === 0) cols = ["id"];

  let lastRes: { data: T; error: any } = { data: null as unknown as T, error: null };
  const maxAttempts = Math.min(cols.length, 20);
  for (let i = 0; i < maxAttempts; i++) {
    lastRes = await runQuery(cols.join(","));
    if (!lastRes?.error) return lastRes;

    const missingCol = extractMissingColFromErr(lastRes.error);
    if (missingCol) {
      const target = missingCol.toLowerCase();
      const nextCols = cols.filter((c) => c.toLowerCase() !== target);
      if (nextCols.length > 0 && nextCols.length < cols.length) {
        cols = nextCols;
        continue;
      }
    }
    return lastRes;
  }
  return lastRes;
}

const safeTableUpsert = async (client: any, table: string, initialPayload: Record<string, any>) => {
  const payload = sanitizeRecordForDb({ ...initialPayload });
  const protectedKeys = new Set(["id", "user_id", "usuario_id"]);
  for (let i = 0; i < 18; i++) {
    const res = await client.from(table).upsert(payload, { onConflict: "id" });
    if (!res.error) return res;
    const missing = extractMissingColFromErr(res.error);
    if (missing && !protectedKeys.has(missing) && Object.prototype.hasOwnProperty.call(payload, missing)) {
      delete payload[missing];
      continue;
    }
    if (isMissingColumnError(res.error, "company_id") && Object.prototype.hasOwnProperty.call(payload, "company_id")) {
      delete payload.company_id;
      delete payload.companyId;
      continue;
    }
    return res;
  }
  return await client.from(table).upsert(payload, { onConflict: "id" });
};

const parseCleanPhoneAndMeta = (rawPhone: any, rawDeliveryAddress?: any) => {
  let phoneStr = String(rawPhone ?? "").trim();
  let metaObj: any = null;

  if (phoneStr.includes("::")) {
    const idx = phoneStr.indexOf("::");
    const left = phoneStr.slice(0, idx).trim();
    const right = phoneStr.slice(idx + 2).trim();
    phoneStr = left;
    if (right) {
      try {
        metaObj = JSON.parse(right);
      } catch {}
    }
  }

  if (phoneStr.startsWith("{") && phoneStr.endsWith("}")) {
    try {
      const parsed = JSON.parse(phoneStr);
      if (parsed && typeof parsed === "object") {
        if (!metaObj) metaObj = parsed;
        phoneStr = String(parsed.phone || parsed.clientPhone || parsed.telefone || "").trim();
      }
    } catch {
      phoneStr = "";
    }
  }

  let deliveryAddress = rawDeliveryAddress ? String(rawDeliveryAddress).trim() : "";
  if (!deliveryAddress && metaObj?.deliveryAddress) {
    deliveryAddress = String(metaObj.deliveryAddress).trim();
  }
  if (deliveryAddress.startsWith("{") && deliveryAddress.endsWith("}")) {
    try {
      const parsedAddr = JSON.parse(deliveryAddress);
      if (parsedAddr && typeof parsedAddr === "object") {
        deliveryAddress = String(
          parsedAddr.deliveryAddress || parsedAddr.address || parsedAddr.endereco || parsedAddr.observacao || ""
        ).trim();
      }
    } catch {
      deliveryAddress = "";
    }
  }

  return { phoneStr, metaObj, deliveryAddress };
};

export async function dbGetSales(
  userId?: string,
  options?: { limit?: number }
): Promise<Sale[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  if (!companyId) return [];
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);
  const limitCount =
    typeof options?.limit === "number" && options.limit > 0
      ? Math.floor(options.limit)
      : 0;

  try {
    let query = client
      .from("sales")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });
    if (limitCount > 0) query = query.limit(limitCount);
    let { data, error } = await query;

    if (error && isMissingColumnError(error, "created_at")) {
      let retryDateQuery = client
        .from("sales")
        .select("*")
        .eq("company_id", companyId)
        .order("date", { ascending: false });
      if (limitCount > 0) retryDateQuery = retryDateQuery.limit(limitCount);
      const retryDate = await retryDateQuery;
      data = retryDate.data;
      error = retryDate.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      let retryOwnerQuery = client
        .from("sales")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
      if (limitCount > 0) retryOwnerQuery = retryOwnerQuery.limit(limitCount);
      const retry = await retryOwnerQuery;
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      const parseSafeArr = (val: any): any[] => {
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

      const filtered = data.filter((row: any) => {
        if (!doesClientRowBelongToTenant(row, allowedIds)) return false;
        const idStr = String(row?.id || "");
        const cname = String(row?.client_name || row?.clientName || "").trim().toUpperCase();
        return (
          cname !== "CASH_REGISTER_SYNCED_STATE" &&
          !cname.startsWith("CASH_REGISTER") &&
          !idStr.startsWith("cash_register_state") &&
          !idStr.startsWith("quick_sales_config") &&
          !idStr.startsWith("deletion_audit_log")
        );
      });

      const mapped = filtered.map((row: any) => {
        const { phoneStr, metaObj, deliveryAddress } = parseCleanPhoneAndMeta(
          row.client_phone ?? row.clientPhone ?? "",
          row.delivery_address ?? row.deliveryAddress ?? ""
        );

        const rawItems = parseSafeArr(row.items).map((it: any) => {
          const qty = toSafeNum(it?.quantity ?? it?.quantidade ?? it?.qty, 1);
          const unitVal = toSafeNum(it?.unitValue ?? it?.unit_value ?? it?.price, 0);
          const totVal = toSafeNum(it?.totalValue ?? it?.total_value ?? it?.total, qty * unitVal);
          return {
            ...it,
            description: String(it?.description || it?.name || "Item"),
            quantity: qty,
            unitValue: unitVal,
            unitCost: toSafeNum(it?.unitCost ?? it?.unit_cost ?? it?.custo ?? it?.costPrice ?? it?.cost_price, 0),
            totalValue: totVal
          };
        });

        const parsedCostItems = parseSafeArr(row.cost_items ?? row.costItems);
        const costItemsSum = parsedCostItems.reduce((acc: number, ci: any) => acc + toSafeNum(ci?.value ?? ci?.valor, 0), 0);
        const itemsCostSum = rawItems.reduce((acc: number, it: any) => acc + (toSafeNum(it?.unitCost, 0) * toSafeNum(it?.quantity, 1)), 0);

        const totalValue = toSafeNum(row.total_value ?? row.totalValue ?? row.total, 0);
        const downPayment = toSafeNum(row.down_payment ?? row.downPayment ?? row.amount_paid ?? row.amountPaid, 0);
        const rawBalance = row.balance_due ?? row.balanceDue;
        const balanceDue = rawBalance !== undefined && rawBalance !== null
          ? toSafeNum(rawBalance, Math.max(0, totalValue - downPayment))
          : Math.max(0, Number((totalValue - downPayment).toFixed(2)));
        const directOpCost = toSafeNum(
          row.operation_cost ?? row.operationCost ?? row.gasto_operacional ?? row.custo_operacional ?? row.cost_total ?? row.custo_total,
          0
        );
        const extraCostVal = Math.max(
          0,
          toSafeNum(metaObj?.extraCost ?? row.extra_cost ?? row.extraCost ?? row.custo_extra, 0)
        );
        const extraCostReasonVal = String(
          metaObj?.extraCostReason ?? row.extra_cost_reason ?? row.extraCostReason ?? ""
        ).trim();
        const operationCost = Number(
          Math.max(directOpCost, costItemsSum + extraCostVal, itemsCostSum + extraCostVal).toFixed(2)
        );
        const motoboyCost = toSafeNum(row.motoboy_cost ?? row.motoboyCost ?? metaObj?.motoboyCost, 0);
        const netProfit = row.net_profit !== undefined && row.net_profit !== null
          ? toSafeNum(row.net_profit, totalValue - operationCost)
          : (totalValue - operationCost);

        const rawPayments = Array.isArray(metaObj?.payments)
          ? metaObj.payments
          : parseSafeArr(row.payment_history ?? row.paymentHistory);
        const payments = rawPayments.map((p: any) => ({
          ...p,
          id: p?.id || `pay_${Date.now()}`,
          amount: toSafeNum(p?.amount, 0),
          date: p?.date || row.date || row.created_at || new Date().toISOString(),
          method: p?.method || "dinheiro"
        }));

        const createdAt = row.created_at || row.date || new Date().toISOString();

        const baseMappedSale: Sale = {
          id: row.id || `sale_${Date.now()}`,
          clientName: row.client_name || row.clientName || "Cliente",
          clientPhone: phoneStr,
          items: rawItems,
          useMotoboy: row.use_motoboy !== undefined ? Boolean(row.use_motoboy) : Boolean(metaObj?.useMotoboy),
          motoboyCost,
          deliveryAddress: deliveryAddress || undefined,
          discount: toSafeNum(row.discount, 0),
          downPayment,
          operationCost,
          extraCost: extraCostVal,
          extraCostReason: extraCostReasonVal || undefined,
          costItems: parsedCostItems,
          totalValue,
          balanceDue,
          netProfit,
          clientImage: row.client_image ?? row.clientImage ?? null,
          date: row.date || createdAt,
          created_at: createdAt,
          isBudget: Boolean(row.is_budget ?? row.isBudget),
          paymentMethod: (row.payment_method || row.paymentMethod || "dinheiro") as any,
          orderDate: metaObj?.orderDate || undefined,
          deliveryDate: metaObj?.deliveryDate || undefined,
          deliveryReason: metaObj?.deliveryReason || undefined,
          payments,
          materialEntregue: metaObj?.materialEntregue !== undefined ? Boolean(metaObj.materialEntregue) : Boolean(row.material_entregue),
          sellerId: metaObj?.sellerId || row.seller_id || undefined,
          sellerName: metaObj?.sellerName || row.seller_name || undefined,
          sellerRole: metaObj?.sellerRole || row.seller_role || undefined,
          deliveredBy: metaObj?.deliveredBy || undefined,
          deliveredAt: metaObj?.deliveredAt || undefined,
          deliveredRole: metaObj?.deliveredRole || undefined,
          auditLog: Array.isArray(metaObj?.auditLog) ? metaObj.auditLog : [],
          orderNumber: row.order_number ?? metaObj?.orderNumber ?? undefined,
          ...(metaObj?.celularOsData ? { celularOsData: metaObj.celularOsData } : {}),
          userId: row.user_id || row.userId || userId,
          companyId: row.company_id || row.companyId || companyId
        } as Sale;
        const resolvedSeg =
          normalizeBusinessSegment(row.segmento ?? row.segment ?? metaObj?.segmento ?? metaObj?.segment) ||
          inferSaleSegment(baseMappedSale);
        return {
          ...baseMappedSale,
          segmento: resolvedSeg,
          segment: resolvedSeg,
        } as Sale;
      });

      mapped.sort((a: any, b: any) => {
        const ta = new Date(a.created_at || a.date || 0).getTime() || 0;
        const tb = new Date(b.created_at || b.date || 0).getTime() || 0;
        return tb - ta;
      });

      return dedupeById(mapped);
    }
  } catch {}
  return [];
}

export async function dbSaveSale(arg1: Sale | string, arg2?: string | Sale): Promise<boolean> {
  let sale: Sale;
  let userId: string | undefined;
  if (typeof arg1 === "string") {
    userId = arg1;
    sale = arg2 as Sale;
  } else {
    sale = arg1;
    userId = typeof arg2 === "string" ? arg2 : undefined;
  }
  if (!sale || !sale.id) return false;

  // Never allow cash register state to be saved in sales table
  if (
    String(sale.clientName || "").trim().toUpperCase() === "CASH_REGISTER_SYNCED_STATE" ||
    String(sale.id).startsWith("cash_register_state")
  ) {
    return false;
  }

  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userId || (sale as any).companyId || (sale as any).userId);
  if (!companyId) return false;

  try {
    const saleSegment =
      normalizeBusinessSegment(sale.segmento ?? sale.segment) ||
      inferSaleSegment(sale);
    const { phoneStr: cleanPhone } = parseCleanPhoneAndMeta(sale.clientPhone || "");
    const metaStr = JSON.stringify({
      orderDate: sale.orderDate || "",
      deliveryDate: sale.deliveryDate || "",
      deliveryReason: sale.deliveryReason || "",
      deliveryAddress: sale.deliveryAddress || "",
      motoboyCost: toSafeNum(sale.motoboyCost, 0),
      useMotoboy: Boolean(sale.useMotoboy),
      payments: Array.isArray(sale.payments) ? sale.payments : [],
      materialEntregue: Boolean(sale.materialEntregue),
      sellerId: sale.sellerId || userId || "",
      sellerName: sale.sellerName || "",
      sellerRole: sale.sellerRole || "",
      deliveredBy: sale.deliveredBy || "",
      deliveredAt: sale.deliveredAt || "",
      deliveredRole: sale.deliveredRole || "",
      auditLog: Array.isArray(sale.auditLog) ? sale.auditLog : [],
      orderNumber: sale.orderNumber,
      segmento: saleSegment,
      extraCost: Math.max(0, toSafeNum(sale.extraCost, 0)),
      extraCostReason: String(sale.extraCostReason || "").trim(),
      ...(sale.celularOsData ? { celularOsData: sale.celularOsData } : {}),
    });
    const clientPhoneWithMeta = `${cleanPhone}::${metaStr}`;

    const totalVal = toSafeNum(sale.totalValue ?? (sale as any).total, 0);
    const downPay = toSafeNum(sale.downPayment ?? (sale as any).amountPaid, 0);
    const opCost = toSafeNum(sale.operationCost, 0);
    const balDue = sale.balanceDue !== undefined ? toSafeNum(sale.balanceDue, Math.max(0, totalVal - downPay)) : Math.max(0, totalVal - downPay);
    const netProf = sale.netProfit !== undefined ? toSafeNum(sale.netProfit, totalVal - opCost) : (totalVal - opCost);
    const nowIso = new Date().toISOString();

    const ownerUserId = getAuthenticatedOwnerUserId(userId || (sale as any).userId) || companyId;
    const payload: Record<string, any> = {
      id: sale.id,
      user_id: ownerUserId,
      company_id: companyId,
      tenant_id: companyId,
      owner_id: ownerUserId,
      client_name: sale.clientName || "Cliente",
      client_phone: clientPhoneWithMeta,
      items: Array.isArray(sale.items) ? sale.items : [],
      use_motoboy: Boolean(sale.useMotoboy),
      motoboy_cost: toSafeNum(sale.motoboyCost, 0),
      discount: toSafeNum(sale.discount, 0),
      down_payment: downPay,
      operation_cost: opCost,
      cost_items: Array.isArray(sale.costItems) ? sale.costItems : [],
      total_value: totalVal,
      balance_due: balDue,
      net_profit: netProf,
      client_image: sale.clientImage || null,
      date: sale.date || nowIso,
      created_at: (sale as any).created_at || sale.date || nowIso,
      is_budget: Boolean(sale.isBudget),
      payment_method: sale.paymentMethod || "dinheiro",
      segmento: saleSegment,
      segment: saleSegment,
    };

    beginPendingWrite();
    try {
      const { error } = await safeTableUpsert(client, "sales", payload);
      if (error) {
        console.error("[dbSaveSale Error]:", error);
        return false;
      }
      broadcastRealtime(companyId, "sales_updated", { sale });
      return true;
    } finally {
      endPendingWrite();
    }
  } catch (err: any) {
    console.error("[dbSaveSale Exception]:", err);
    return false;
  }
}

export async function dbDeleteSaleDetailed(
  saleId: string,
  userId?: string
): Promise<{ success: boolean; error?: string; deletedCount?: number }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "Conexão com o SuperDB não configurada." };
  }
  const cleanId = String(saleId || "").trim();
  if (!cleanId) {
    return { success: false, error: "ID do pedido inválido para exclusão." };
  }
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) {
    return { success: false, error: "Empresa não identificada para exclusão." };
  }

  beginPendingWrite();
  try {
    let deletedCount = 0;
    let lastError: any = null;

    // 1. Delete scoped by id + company_id
    const resByComp = await client
      .from("sales")
      .delete()
      .eq("id", cleanId)
      .eq("company_id", companyId)
      .select("id");

    if (resByComp.error) {
      if (!isMissingColumnError(resByComp.error, "company_id")) {
        lastError = resByComp.error;
      }
    } else if (Array.isArray(resByComp.data)) {
      deletedCount += resByComp.data.length;
    }

    // 2. Fallback for legacy rows scoped by user_id when 0 rows matched company_id
    if (deletedCount === 0 && !lastError && ownerUserId) {
      const resByUser = await client
        .from("sales")
        .delete()
        .eq("id", cleanId)
        .eq("user_id", ownerUserId)
        .select("id");

      if (resByUser.error) {
        if (!isMissingColumnError(resByUser.error, "user_id")) {
          lastError = resByUser.error;
        }
      } else if (Array.isArray(resByUser.data)) {
        deletedCount += resByUser.data.length;
      }
    }

    if (deletedCount === 0 && !lastError && companyId && companyId !== ownerUserId) {
      const resByCompUser = await client
        .from("sales")
        .delete()
        .eq("id", cleanId)
        .eq("user_id", companyId)
        .select("id");

      if (!resByCompUser.error && Array.isArray(resByCompUser.data)) {
        deletedCount += resByCompUser.data.length;
      }
    }

    if (lastError) {
      const msg = lastError?.message || lastError?.details || "Erro desconhecido ao excluir na tabela sales.";
      console.error("[dbDeleteSaleDetailed] SuperDB delete error:", lastError);
      return { success: false, error: msg };
    }

    // 3. Verify the row is actually gone within tenant scope if PostgREST returned 0 rows
    if (deletedCount === 0) {
      let checkRes = await client
        .from("sales")
        .select("id")
        .eq("id", cleanId)
        .eq("company_id", companyId)
        .limit(1);

      if (checkRes.error && isMissingColumnError(checkRes.error, "company_id") && ownerUserId) {
        checkRes = await client
          .from("sales")
          .select("id")
          .eq("id", cleanId)
          .eq("user_id", ownerUserId)
          .limit(1);
      }

      if (!checkRes.error && Array.isArray(checkRes.data) && checkRes.data.length > 0) {
        const rlsMsg =
          "O pedido não pôde ser removido do SuperDB (bloqueado por permissão/RLS de DELETE na tabela sales).";
        console.error("[dbDeleteSaleDetailed] Row still exists after DELETE:", cleanId);
        return { success: false, error: rlsMsg };
      }
    }

    if (companyId) {
      broadcastRealtime(companyId, "sales_updated", { deletedId: cleanId, saleId: cleanId });
    }
    return { success: true, deletedCount };
  } catch (err: any) {
    console.error("[dbDeleteSaleDetailed Exception]:", err);
    return {
      success: false,
      error: err?.message || "Falha de comunicação ao excluir o pedido no SuperDB.",
    };
  } finally {
    endPendingWrite();
  }
}

export async function dbDeleteSale(saleId: string, userId?: string): Promise<boolean> {
  const res = await dbDeleteSaleDetailed(saleId, userId);
  return res.success;
}

export async function dbGetExpenses(userId?: string): Promise<Expense[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  if (!companyId) return [];
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);

  try {
    let { data, error } = await client
      .from("expenses")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });

    if (error && isMissingColumnError(error, "created_at")) {
      const retryDate = await client
        .from("expenses")
        .select("*")
        .eq("company_id", companyId)
        .order("date", { ascending: false });
      data = retryDate.data;
      error = retryDate.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("expenses")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      const expSegMap = loadExpenseSegmentMap(companyId);
      const mapped = data
        .filter((row: any) => doesClientRowBelongToTenant(row, allowedIds))
        .map((row: any) => {
          const rowId = row.id || `exp_${Date.now()}`;
          const rawSeg = normalizeExpenseSegment(row.segmento ?? row.segment ?? row.modulo ?? expSegMap[rowId]);
          const resolvedSeg = rawSeg || "Geral";
          return {
            id: rowId,
            description: row.description || row.descricao || "",
            category: row.category || row.categoria || "Geral",
            value: toSafeNum(row.value ?? row.amount ?? row.valor, 0),
            date: row.date || row.created_at || new Date().toISOString(),
            created_at: row.created_at || row.date || new Date().toISOString(),
            paymentMethod: row.payment_method || row.paymentMethod || "dinheiro",
            tipo_gasto: row.tipo_gasto || undefined,
            itens_detalhados: Array.isArray(row.itens_detalhados) ? row.itens_detalhados : undefined,
            segmento: resolvedSeg,
            segment: resolvedSeg,
            userId: row.user_id || row.userId || userId,
            companyId: row.company_id || row.companyId || companyId
          };
        });

      mapped.sort((a: any, b: any) => {
        const ta = new Date(a.created_at || a.date || 0).getTime() || 0;
        const tb = new Date(b.created_at || b.date || 0).getTime() || 0;
        return tb - ta;
      });
      return dedupeById(mapped);
    }
  } catch {}
  return [];
}

export async function dbSaveExpense(arg1: Expense | string, arg2?: string | Expense): Promise<{ success: boolean; error?: string }> {
  let expense: Expense;
  let userId: string | undefined;
  if (typeof arg1 === "string") {
    userId = arg1;
    expense = arg2 as Expense;
  } else {
    expense = arg1;
    userId = typeof arg2 === "string" ? arg2 : undefined;
  }

  const client = getSuperdb();
  if (!client || !expense) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const expId = expense.id || `exp_${Date.now()}`;
    const expSeg = inferExpenseSegment(expense);
    setExpenseSegmentInCache(companyId, expId, expSeg);

    const amt = toSafeNum((expense as any).value ?? (expense as any).amount, 0);
    const nowIso = new Date().toISOString();
    const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
    const payload: Record<string, any> = {
      id: expId,
      description: expense.description,
      category: expense.category || "Outros",
      value: amt,
      date: expense.date || nowIso,
      payment_method: expense.paymentMethod || "dinheiro",
      tipo_gasto: expense.tipo_gasto || "operacional_comprovante",
      itens_detalhados: Array.isArray(expense.itens_detalhados) ? expense.itens_detalhados : [],
      segmento: expSeg,
      segment: expSeg,
      user_id: ownerUserId,
      company_id: companyId,
      tenant_id: companyId,
      owner_id: ownerUserId,
      created_at: (expense as any).created_at || expense.date || nowIso
    };

    beginPendingWrite();
    try {
      const { error } = await safeTableUpsert(client, "expenses", payload);
      if (error) {
        return { success: false, error: error.message };
      }
      broadcastRealtime(companyId, "expenses_updated", { expense: { ...expense, id: expId, segmento: expSeg } });
      return { success: true };
    } finally {
      endPendingWrite();
    }
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar despesa" };
  }
}

export async function dbDeleteExpense(expenseId: string, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    let { error } = await client
      .from("expenses")
      .delete()
      .eq("id", expenseId)
      .eq("company_id", companyId);
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("expenses")
        .delete()
        .eq("id", expenseId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }
    if (error) return { success: false, error: error.message };
    broadcastRealtime(companyId, "expenses_updated", { expenseId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir despesa" };
  }
}

function extractMissingColumnFromPayload(error: any, payload: Record<string, any>): string | null {
  if (!error) return null;
  const msg = String(error.message || error.details || error.hint || "");
  if (!msg) return null;
  const protectedKeys = new Set(["id", "user_id"]);
  for (const key of Object.keys(payload)) {
    if (protectedKeys.has(key)) continue;
    const lowerMsg = msg.toLowerCase();
    const lowerKey = key.toLowerCase();
    if (
      lowerMsg.includes(`'${lowerKey}'`) ||
      lowerMsg.includes(`"${lowerKey}"`) ||
      (lowerMsg.includes(lowerKey) && (lowerMsg.includes("does not exist") || lowerMsg.includes("could not find") || lowerMsg.includes("schema cache")))
    ) {
      return key;
    }
  }
  return null;
}

async function upsertWithSchemaFallback(
  client: any,
  table: string,
  initialPayload: Record<string, any>
): Promise<{ error: any }> {
  const payload: Record<string, any> = sanitizeRecordForDb({ ...initialPayload });
  for (let attempt = 0; attempt < 14; attempt++) {
    const { error } = await client.from(table).upsert(payload, { onConflict: "id" });
    if (!error) return { error: null };
    const missingCol = extractMissingColumnFromPayload(error, payload);
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    return { error };
  }
  return { error: { message: `Falha de compatibilidade de colunas ao salvar em ${table}.` } };
}

export async function dbGetClientes(userId?: string): Promise<any[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) return [];
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);

  try {
    let { data, error } = await client
      .from("clientes")
      .select("*")
      .eq("company_id", companyId)
      .order("name", { ascending: true });

    if (error && isMissingColumnError(error, "name")) {
      const retryName = await client
        .from("clientes")
        .select("*")
        .eq("company_id", companyId);
      data = retryName.data;
      error = retryName.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("clientes")
        .select("*")
        .eq("user_id", ownerUserId);
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      return dedupeById(
        data
          .filter((row: any) => doesClientRowBelongToTenant(row, allowedIds))
          .map((row: any) => ({
            ...row,
            id: row.id,
            name: row.name || row.nome || "",
            phone: row.phone || row.telefone || row.celular || "",
            email: row.email || "",
            address: row.address || row.endereco || "",
            notes: row.notes ?? row.observacoes ?? "",
            tipo: row.tipo || "fisica",
            companyName: row.company_name || row.companyName || "",
            responsibleName: row.responsible_name || row.responsibleName || "",
            document: row.document || "",
            cep: row.cep || "",
            street: row.street || row.logradouro || "",
            neighborhood: row.neighborhood || row.bairro || "",
            cityState: row.city_state || row.cityState || "",
            number: row.number || row.numero || "",
            complement: row.complement || ""
          }))
          .sort((a: any, b: any) => String(a.name || "").localeCompare(String(b.name || "")))
      );
    }
  } catch {}
  return [];
}

export async function dbSaveCliente(clientObj: any, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    const cleanName = String(clientObj.name || clientObj.nome || "").trim();
    const cleanPhone = String(clientObj.phone || clientObj.telefone || clientObj.celular || "").trim();
    const cleanEmail = clientObj.email ? String(clientObj.email).trim() : null;
    const cleanAddress = (clientObj.address || clientObj.endereco) ? String(clientObj.address || clientObj.endereco).trim() : null;
    const cleanNotes = clientObj.notes ?? clientObj.observacoes ?? "";
    const notesVal = String(cleanNotes).trim();

    const payload: Record<string, any> = {
      id: clientObj.id || `cli_${Date.now()}`,
      name: cleanName,
      nome: cleanName,
      phone: cleanPhone,
      telefone: cleanPhone,
      email: cleanEmail,
      address: cleanAddress,
      endereco: cleanAddress,
      notes: notesVal,
      observacoes: notesVal,
      tipo: clientObj.tipo || clientObj.clientType || "fisica",
      company_name: clientObj.companyName || clientObj.company_name || "",
      responsible_name: clientObj.responsibleName || clientObj.responsible_name || "",
      document: clientObj.document || "",
      cep: clientObj.cep || "",
      street: clientObj.street || clientObj.logradouro || "",
      neighborhood: clientObj.neighborhood || clientObj.bairro || "",
      city_state: clientObj.cityState || clientObj.cidade_uf || "",
      number: clientObj.number || clientObj.numero || "",
      complement: clientObj.complement || "",
      user_id: ownerUserId,
      company_id: companyId,
      tenant_id: companyId,
      owner_id: ownerUserId,
      updated_at: new Date().toISOString()
    };

    const { error } = await upsertWithSchemaFallback(client, "clientes", payload);
    if (error) {
      return { success: false, error: error.message || error.details || "Erro ao salvar cliente no SuperDB" };
    }
    broadcastRealtime(companyId, "clientes_updated", { clientObj });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar cliente" };
  }
}

export async function dbDeleteCliente(clienteId: string, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    let { error } = await client
      .from("clientes")
      .delete()
      .eq("id", clienteId)
      .eq("company_id", companyId);
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("clientes")
        .delete()
        .eq("id", clienteId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }
    if (error) return { success: false, error: error.message };
    broadcastRealtime(companyId, "clientes_updated", { clienteId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir cliente" };
  }
}

export async function dbGetCatalogProducts(userId?: string): Promise<CatalogProduct[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) return [];
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);

  try {
    let { data, error } = await client
      .from("produtos")
      .select("*")
      .eq("company_id", companyId)
      .order("name", { ascending: true });

    if (error && isMissingColumnError(error, "name")) {
      const retryName = await client
        .from("produtos")
        .select("*")
        .eq("company_id", companyId);
      data = retryName.data;
      error = retryName.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("produtos")
        .select("*")
        .eq("user_id", ownerUserId);
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      const prodSegMap = loadProductSegmentMap(companyId);
      return dedupeById(
        data
          .filter((row: any) => doesClientRowBelongToTenant(row, allowedIds))
          .map((row: any) => {
            const prodId = row.id || `prod_${Date.now()}`;
            const st = Number(row.current_stock ?? row.currentStock ?? row.estoque_atual ?? row.stock ?? 0);
            const cost = Number(row.cost_price ?? row.costPrice ?? row.preco_custo ?? row.valor_custo ?? 0);
            const sale = Number(row.sale_price ?? row.salePrice ?? row.preco_venda ?? row.valor_venda ?? 0);
            const minSt = Number(row.min_stock ?? row.minStock ?? row.estoque_minimo ?? 0);
            const pDesc = row.description || row.name || row.nome || row.descricao || "";
            const pCat = row.categoria || row.category || "Geral";
            const pUnit = row.unidade || row.unit || "un";
            const pBarcode = String(row.codigo_barras || row.barcode || row.ean || "").trim();
            const pColor = row.pdv_color || row.cor || undefined;
            const pImages = Array.isArray(row.images) ? row.images : (row.image ? [row.image] : []);
            const baseProd = {
              id: prodId,
              name: pDesc,
              nome: pDesc,
              description: pDesc,
              category: pCat,
              categoria: pCat,
              barcode: pBarcode,
              codigo_barras: pBarcode,
              pdvColor: pColor,
              costPrice: cost,
              preco_custo: cost,
              salePrice: sale,
              preco_venda: sale,
              profit: Number(row.profit ?? row.lucro ?? (sale - cost)),
              stock: st,
              currentStock: st,
              estoque_atual: st,
              minStock: minSt,
              unit: pUnit,
              unidade: pUnit,
              images: pImages,
              status: row.status || "ativo",
              is_draft: Boolean(row.is_draft),
              userId: row.user_id || row.userId || ownerUserId,
              companyId: row.company_id || row.companyId || companyId
            } as unknown as CatalogProduct;
            const pSeg =
              normalizeBusinessSegment(row.segmento ?? row.segment ?? row.modulo ?? prodSegMap[prodId]) ||
              inferProductSegment(baseProd);
            return {
              ...baseProd,
              segmento: pSeg,
              segment: pSeg,
            } as CatalogProduct;
          })
          .sort((a: any, b: any) => String(a.description || a.name || "").localeCompare(String(b.description || b.name || "")))
      );
    }
  } catch {}
  return [];
}

export async function dbSaveCatalogProduct(
  productOrUserId: CatalogProduct | string,
  userIdOrProduct?: string | CatalogProduct
): Promise<{ success: boolean; error?: string }> {
  let product: any = productOrUserId;
  let userId: string | undefined = typeof userIdOrProduct === "string" ? userIdOrProduct : undefined;
  if (typeof productOrUserId === "string" && userIdOrProduct && typeof userIdOrProduct === "object") {
    userId = productOrUserId;
    product = userIdOrProduct;
  }

  if (!product || typeof product !== "object") {
    return { success: false, error: "Dados do produto inválidos." };
  }

  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const ownerUserId = getAuthenticatedOwnerUserId(userId);
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const prodId = product.id || `prod_${Date.now()}`;
    const pDesc = String(product.description || product.name || product.nome || product.descricao || "").trim();
    const cost = Number(product.costPrice ?? product.cost_price ?? product.preco_custo ?? product.valor_custo ?? 0);
    const sale = Number(product.salePrice ?? product.sale_price ?? product.preco_venda ?? product.valor_venda ?? 0);
    const st = Number(product.currentStock ?? product.current_stock ?? product.estoque_atual ?? product.stock ?? 0);
    const minSt = Number(product.minStock ?? product.min_stock ?? product.estoque_minimo ?? 0);
    const profit = Number(product.profit ?? product.lucro ?? (sale - cost));
    const pCat = String(product.categoria || product.category || "Geral");
    const pUnit = String(product.unidade || product.unit || "un");
    const pBarcode = String(product.codigo_barras || product.barcode || "").trim();
    const pColor = product.pdvColor || product.pdv_color || undefined;
    const pSeg =
      normalizeBusinessSegment(product.segmento ?? product.segment) ||
      inferProductSegment(product);

    setProductSegmentInCache(companyId, prodId, pSeg);

    const payload: Record<string, any> = {
      id: prodId,
      user_id: ownerUserId || companyId,
      company_id: companyId,
      tenant_id: companyId,
      owner_id: ownerUserId || companyId,
      description: pDesc,
      descricao: pDesc,
      name: pDesc,
      nome: pDesc,
      cost_price: cost,
      preco_custo: cost,
      valor_custo: cost,
      sale_price: sale,
      preco_venda: sale,
      valor_venda: sale,
      profit: profit,
      lucro: profit,
      min_stock: minSt,
      estoque_minimo: minSt,
      current_stock: st,
      estoque_atual: st,
      unidade: pUnit,
      categoria: pCat,
      category: pCat,
      segmento: pSeg,
      segment: pSeg,
      ...(pBarcode ? { codigo_barras: pBarcode, barcode: pBarcode } : {}),
      ...(pColor ? { pdv_color: pColor } : {}),
      status: product.status || "ativo",
      is_draft: Boolean(product.is_draft),
      updated_at: new Date().toISOString()
    };

    const { error } = await upsertWithSchemaFallback(client, "produtos", payload);
    if (error) {
      return {
        success: false,
        error: error.message || error.details || error.hint || "Erro desconhecido ao salvar produto no SuperDB."
      };
    }
    broadcastRealtime(companyId, "produtos_updated", { product: { ...product, id: prodId, segmento: pSeg } });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar produto" };
  }
}

export async function dbDeleteCatalogProduct(productId: string, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    let { error: lastError } = await client
      .from("produtos")
      .delete()
      .eq("id", productId)
      .eq("company_id", companyId);

    if (lastError && isMissingColumnError(lastError, "company_id")) {
      const retry = await client
        .from("produtos")
        .delete()
        .eq("id", productId)
        .eq("user_id", ownerUserId);
      lastError = retry.error;
    }

    if (lastError) {
      return {
        success: false,
        error: lastError?.message || "Produto não pôde ser excluído do banco de dados."
      };
    }

    broadcastRealtime(companyId, "produtos_updated", { deletedId: productId, productId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir produto" };
  }
}

const isPartialEmpresaConfigRow = (data: any): boolean => {
  if (!data || typeof data !== "object") return true;
  return (
    data.cnpj_cpf === undefined &&
    data.cnpj === undefined &&
    data.phone === undefined &&
    data.telefone === undefined &&
    data.cep === undefined &&
    data.address === undefined &&
    data.logradouro === undefined &&
    data.pix_key === undefined &&
    data.business_hours === undefined
  );
};

async function fetchCompanyProfileFromServer(
  ownerUserId: string,
  companyId: string
): Promise<CompanyProfile | null> {
  if (typeof window === "undefined") return null;
  const qs = `userId=${encodeURIComponent(ownerUserId || companyId)}&companyId=${encodeURIComponent(companyId || ownerUserId)}`;
  const endpoints = [`/api/superdb/company-profile?${qs}`, `/api/company-profile?${qs}`];

  for (const url of endpoints) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 6000) : null;
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) continue;
      const parsed = await parseJsonResponseSafe(res);
      if (parsed.isHtml || !parsed.data) continue;
      const remoteData = parsed.data.data ?? (parsed.data.tradingName ? parsed.data : null);
      if (remoteData && typeof remoteData === "object") {
        return {
          ...remoteData,
          company_id: remoteData.company_id || companyId,
          companyId: remoteData.companyId || remoteData.company_id || companyId,
        } as CompanyProfile;
      }
      if (parsed.data.success === true && parsed.data.data === null) {
        return null;
      }
    } catch {
      // Try next endpoint
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return null;
}

async function saveCompanyProfileToServer(
  ownerUserId: string,
  companyId: string,
  payload: { profile?: CompanyProfile; logoUrl?: string }
): Promise<{ success: boolean; data?: CompanyProfile | null; error?: string }> {
  if (typeof window === "undefined") {
    return { success: false, error: "Ambiente sem acesso ao endpoint do servidor." };
  }
  const endpoints = ["/api/superdb/company-profile", "/api/company-profile"];
  let lastErr = "Falha ao salvar dados da empresa no servidor.";

  for (const url of endpoints) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 10000) : null;
    try {
      const body = payload.profile
        ? { userId: ownerUserId || companyId, companyId: companyId || ownerUserId, profile: payload.profile }
        : { userId: ownerUserId || companyId, companyId: companyId || ownerUserId, logoUrl: payload.logoUrl };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        ...(controller ? { signal: controller.signal } : {}),
      });
      const parsed = await parseJsonResponseSafe(res);
      if (parsed.isHtml) {
        lastErr = parsed.friendlyError || lastErr;
        continue;
      }
      if (res.ok && parsed.data?.success !== false) {
        return { success: true, data: parsed.data?.data ?? null };
      }
      lastErr = parsed.data?.error || parsed.friendlyError || lastErr;
    } catch (err: any) {
      lastErr = err?.message || lastErr;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  return { success: false, error: lastErr };
}

const normalizeDirectCompanyProfileRow = (data: any, companyId: string): CompanyProfile | null => {
  if (!data || typeof data !== "object") return null;
  let rawBH = data.business_hours || data.businessHours || data.horario_funcionamento;
  if (typeof rawBH === "string") {
    try { rawBH = JSON.parse(rawBH); } catch { rawBH = {}; }
  }
  const sys = (rawBH && typeof rawBH === "object" ? rawBH._systemSettings : null) || {};
  let cleanBusinessHours: any;
  if (rawBH && typeof rawBH === "object") {
    const dayKeys = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
    if (dayKeys.some((k) => rawBH[k] !== undefined)) {
      cleanBusinessHours = {};
      for (const k of dayKeys) {
        if (rawBH[k]) cleanBusinessHours[k] = rawBH[k];
      }
    }
  }
  const resolvedLogo =
    (data.logo_url && String(data.logo_url).startsWith("http") ? data.logo_url : null) ||
    (data.logo && String(data.logo).startsWith("http") ? data.logo : null) ||
    data.logo_url ||
    data.logo ||
    null;

  const resolvedEnablePapelaria =
    data.enable_papelaria !== undefined && data.enable_papelaria !== null
      ? Boolean(data.enable_papelaria)
      : data.enablePapelaria !== undefined && data.enablePapelaria !== null
        ? Boolean(data.enablePapelaria)
        : Boolean(sys.enablePapelaria ?? false);

  const resolvedEnableCelular =
    data.enable_celular !== undefined && data.enable_celular !== null
      ? Boolean(data.enable_celular)
      : data.enableCelular !== undefined && data.enableCelular !== null
        ? Boolean(data.enableCelular)
        : Boolean(sys.enableCelular ?? false);

  let resolvedEnableGrafica =
    data.enable_grafica !== undefined && data.enable_grafica !== null
      ? Boolean(data.enable_grafica)
      : data.enableGrafica !== undefined && data.enableGrafica !== null
        ? Boolean(data.enableGrafica)
        : sys.enableGrafica !== undefined && sys.enableGrafica !== null
          ? Boolean(sys.enableGrafica)
          : true;

  if (!resolvedEnableGrafica && !resolvedEnablePapelaria && !resolvedEnableCelular) {
    resolvedEnableGrafica = true;
  }

  return {
    id: data.id || companyId,
    company_id: data.company_id || companyId,
    companyId: data.company_id || companyId,
    tradingName: data.trading_name || data.nome_fantasia || data.name || data.nome || "",
    name: data.name || data.nome || data.trading_name || "",
    phone: data.phone || data.telefone || "",
    cep: data.cep || "",
    address: data.address || data.logradouro || data.endereco || "",
    number: data.number || data.numero || "",
    neighborhood: data.neighborhood || data.bairro || "",
    city: data.city || data.cidade || "",
    state: data.state || data.uf || data.estado || "",
    cnpjCpf: data.cnpj_cpf || data.cnpj || "",
    logo: resolvedLogo,
    pixKey: data.pix_key || data.pixKey || "",
    openingTime: sys.openingTime || undefined,
    closingTime: sys.closingTime || undefined,
    autoCloseRegisterEnabled: sys.autoCloseRegisterEnabled,
    goalsReminderEnabled: sys.goalsReminderEnabled,
    goalsReminderTime: sys.goalsReminderTime || undefined,
    autoBackupDownloadEnabled: sys.autoBackupDownloadEnabled,
    dailyAutoBackupEnabled: sys.dailyAutoBackupEnabled,
    dailyAutoBackupMode: sys.dailyAutoBackupMode || undefined,
    dailyAutoBackupTime: sys.dailyAutoBackupTime || undefined,
    dailyAutoBackupUseClosingTime: sys.dailyAutoBackupUseClosingTime,
    cashClosingReminderEnabled: data.cash_closing_reminder_enabled ?? data.cashClosingReminderEnabled ?? sys.cashClosingReminderEnabled,
    cashClosingReminderTime: data.cash_closing_reminder_time || data.cashClosingReminderTime || sys.cashClosingReminderTime || undefined,
    cashClosingReminderMessage: data.cash_closing_reminder_message || data.cashClosingReminderMessage || sys.cashClosingReminderMessage || undefined,
    overduePickupAlertEnabled: data.overdue_pickup_alert_enabled ?? data.overduePickupAlertEnabled ?? sys.overduePickupAlertEnabled,
    overduePickupAlertMessage: data.overdue_pickup_alert_message || data.overduePickupAlertMessage || sys.overduePickupAlertMessage || undefined,
    todayDeliveryAlertEnabled: data.today_delivery_alert_enabled ?? data.todayDeliveryAlertEnabled ?? sys.todayDeliveryAlertEnabled,
    todayDeliveryAlertMessage: data.today_delivery_alert_message || data.todayDeliveryAlertMessage || sys.todayDeliveryAlertMessage || undefined,
    overdueBillsAlertEnabled: data.overdue_bills_alert_enabled ?? data.overdueBillsAlertEnabled ?? sys.overdueBillsAlertEnabled,
    overdueBillsAlertMessage: data.overdue_bills_alert_message || data.overdueBillsAlertMessage || sys.overdueBillsAlertMessage || undefined,
    printerFormat: sys.printerFormat || undefined,
    enableMotoboyDelivery: sys.enableMotoboyDelivery,
    defaultMotoboyFee: sys.defaultMotoboyFee,
    enableAutoPrintOnSave: sys.enableAutoPrintOnSave,
    enableGrafica: resolvedEnableGrafica,
    enable_grafica: resolvedEnableGrafica,
    enablePapelaria: resolvedEnablePapelaria,
    enable_papelaria: resolvedEnablePapelaria,
    enableCelular: resolvedEnableCelular,
    enable_celular: resolvedEnableCelular,
    customPdvColors: Array.isArray(sys.customPdvColors) ? sys.customPdvColors : undefined,
    celularQuickShortcuts: Array.isArray(sys.celularQuickShortcuts)
      ? sys.celularQuickShortcuts
      : undefined,
    businessHours: cleanBusinessHours,
    subscriptionStatus: data.subscription_status ?? data.subscriptionStatus ?? null,
    subscription_status: data.subscription_status ?? data.subscriptionStatus ?? null,
    trialEndsAt: data.trial_ends_at ?? data.trialEndsAt ?? null,
    trial_ends_at: data.trial_ends_at ?? data.trialEndsAt ?? null,
    paidUntil: data.paid_until ?? data.paidUntil ?? null,
    paid_until: data.paid_until ?? data.paidUntil ?? null,
    lastPaymentId: data.last_payment_id ?? data.lastPaymentId ?? null,
    last_payment_id: data.last_payment_id ?? data.lastPaymentId ?? null,
    autoRenew: Boolean(data.auto_renew ?? data.autoRenew ?? sys.autoRenew ?? false),
    auto_renew: Boolean(data.auto_renew ?? data.autoRenew ?? sys.autoRenew ?? false),
    mpPreapprovalId: data.mp_preapproval_id ?? data.mpPreapprovalId ?? sys.mpPreapprovalId ?? null,
    mp_preapproval_id: data.mp_preapproval_id ?? data.mpPreapprovalId ?? sys.mpPreapprovalId ?? null,
    isLifetime: Boolean(
      data.is_lifetime ??
        data.isLifetime ??
        (String(data.subscription_status ?? data.subscriptionStatus ?? "").toLowerCase() === "lifetime") ??
        (String(data.subscription_status ?? data.subscriptionStatus ?? "").toLowerCase() === "vitalicio")
    ),
    is_lifetime: Boolean(
      data.is_lifetime ??
        data.isLifetime ??
        (String(data.subscription_status ?? data.subscriptionStatus ?? "").toLowerCase() === "lifetime") ??
        (String(data.subscription_status ?? data.subscriptionStatus ?? "").toLowerCase() === "vitalicio")
    ),
    ...(isPartialEmpresaConfigRow(data) ? { _isPartialFallback: true } : {}),
  } as CompanyProfile;
};

export async function dbGetCompanyProfile(userId?: string): Promise<CompanyProfile | null> {
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) return null;
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);
  const client = getSuperdb();

  let row: any = null;
  let partialCfgRow: any = null;

  if (client) {
    try {
      let { data, error } = await client
        .from("company_profile")
        .select("*")
        .eq("company_id", companyId)
        .order("updated_at", { ascending: false })
        .limit(1);

      if (error && isMissingColumnError(error, "updated_at")) {
        const retry = await client.from("company_profile").select("*").eq("company_id", companyId).limit(1);
        data = retry.data;
        error = retry.error;
      }

      if (!error && Array.isArray(data) && data[0] && doesClientRowBelongToTenant(data[0], allowedIds, { allowMatchingRowId: true })) {
        row = data[0];
      }

      if (!row && ownerUserId) {
        const retryUser = await client.from("company_profile").select("*").eq("user_id", ownerUserId).limit(1);
        if (!retryUser.error && Array.isArray(retryUser.data) && retryUser.data[0] && doesClientRowBelongToTenant(retryUser.data[0], allowedIds, { allowMatchingRowId: true })) {
          row = retryUser.data[0];
        }
      }

      if (!row) {
        const retryId = await client.from("company_profile").select("*").eq("id", companyId).limit(1);
        if (!retryId.error && Array.isArray(retryId.data) && retryId.data[0] && doesClientRowBelongToTenant(retryId.data[0], allowedIds, { allowMatchingRowId: true })) {
          row = retryId.data[0];
        }
      }

      if (!row) {
        let cfg = await client.from("empresa_config").select("*").eq("company_id", companyId).limit(1);
        if ((cfg.error || !Array.isArray(cfg.data) || cfg.data.length === 0) && ownerUserId) {
          cfg = await client.from("empresa_config").select("*").eq("user_id", ownerUserId).limit(1);
        }
        if (!cfg.error && Array.isArray(cfg.data) && cfg.data[0] && doesClientRowBelongToTenant(cfg.data[0], allowedIds, { allowMatchingRowId: true })) {
          partialCfgRow = cfg.data[0];
        }
      }
    } catch (err) {
      console.warn("[dbGetCompanyProfile] Direct SuperDB read failed:", err);
    }
  }

  if (row) {
    return normalizeDirectCompanyProfileRow(row, companyId);
  }

  // Fallback via authenticated server proxy (/api/superdb/company-profile with service role key)
  const serverProfile = await fetchCompanyProfileFromServer(ownerUserId, companyId);
  if (serverProfile) {
    return serverProfile;
  }

  if (partialCfgRow) {
    return normalizeDirectCompanyProfileRow(partialCfgRow, companyId);
  }

  return null;
}

export interface CompanySubscriptionSnapshot {
  subscriptionStatus: string | null;
  trialEndsAt: string | null;
  paidUntil: string | null;
  lastPaymentId: string | null;
  autoRenew?: boolean;
  mpPreapprovalId?: string | null;
  found: boolean;
  error?: string;
}

/**
 * Consulta diretamente na tabela company_profile do SuperDB as colunas de assinatura
 * (sempre dados frescos, sem cache local).
 */
export async function dbGetCompanySubscription(
  userOrId?: User | string | null
): Promise<CompanySubscriptionSnapshot> {
  const client = getSuperdb();
  if (!client) {
    return {
      subscriptionStatus: null,
      trialEndsAt: null,
      paidUntil: null,
      lastPaymentId: null,
      found: false,
      error: "SuperDB não conectado.",
    };
  }
  const userIdStr = typeof userOrId === "string" ? userOrId : userOrId?.id;
  const companyId = resolveCompanyId(userOrId);
  const ownerUserId = getAuthenticatedOwnerUserId(userIdStr) || companyId;
  if (!companyId) {
    return {
      subscriptionStatus: null,
      trialEndsAt: null,
      paidUntil: null,
      lastPaymentId: null,
      found: false,
      error: "Empresa não identificada.",
    };
  }

  try {
    let { data, error } = await client
      .from("company_profile")
      .select("id, company_id, subscription_status, trial_ends_at, paid_until, last_payment_id")
      .eq("company_id", companyId)
      .limit(1);

    if (error || !Array.isArray(data) || data.length === 0) {
      const retryFull = await client
        .from("company_profile")
        .select("*")
        .eq("company_id", companyId)
        .limit(1);
      if (!retryFull.error && Array.isArray(retryFull.data) && retryFull.data.length > 0) {
        data = retryFull.data;
        error = null;
      } else if (ownerUserId) {
        const retryUser = await client
          .from("company_profile")
          .select("*")
          .eq("user_id", ownerUserId)
          .limit(1);
        if (!retryUser.error && Array.isArray(retryUser.data) && retryUser.data.length > 0) {
          data = retryUser.data;
          error = null;
        } else if (retryUser.error) {
          error = retryUser.error;
        }
      }
    }

    if (error) {
      return {
        subscriptionStatus: null,
        trialEndsAt: null,
        paidUntil: null,
        lastPaymentId: null,
        found: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao consultar assinatura."),
      };
    }

    const row = Array.isArray(data) ? data[0] : null;
    if (!row) {
      return {
        subscriptionStatus: null,
        trialEndsAt: null,
        paidUntil: null,
        lastPaymentId: null,
        found: false,
      };
    }

    let rowBH = row.business_hours || row.businessHours || null;
    if (typeof rowBH === "string") {
      try { rowBH = JSON.parse(rowBH); } catch { rowBH = null; }
    }
    const rowSys = (rowBH && typeof rowBH === "object" ? rowBH._systemSettings : null) || {};

    return {
      subscriptionStatus: row.subscription_status ?? row.subscriptionStatus ?? null,
      trialEndsAt: row.trial_ends_at ?? row.trialEndsAt ?? null,
      paidUntil: row.paid_until ?? row.paidUntil ?? null,
      lastPaymentId: row.last_payment_id ?? row.lastPaymentId ?? null,
      autoRenew: Boolean(row.auto_renew ?? row.autoRenew ?? rowSys.autoRenew ?? false),
      mpPreapprovalId: row.mp_preapproval_id ?? row.mpPreapprovalId ?? rowSys.mpPreapprovalId ?? null,
      found: true,
    };
  } catch (err: any) {
    return {
      subscriptionStatus: null,
      trialEndsAt: null,
      paidUntil: null,
      lastPaymentId: null,
      found: false,
      error: err?.message || "Erro ao consultar assinatura.",
    };
  }
}

/**
 * Atualiza subscription_status = 'active', paid_until (+30 dias) e last_payment_id
 * na tabela company_profile após confirmação oficial (approved) da API do Mercado Pago.
 */
export async function dbActivateCompanySubscription(
  userOrId: User | string | null | undefined,
  params: {
    paidUntil: string;
    lastPaymentId: string;
    autoRenew?: boolean;
    mpPreapprovalId?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado." };
  const userIdStr = typeof userOrId === "string" ? userOrId : userOrId?.id;
  const companyId = resolveCompanyId(userOrId);
  const ownerUserId = getAuthenticatedOwnerUserId(userIdStr) || companyId;
  if (!companyId) return { success: false, error: "Empresa não identificada." };

  const nowIso = new Date().toISOString();
  const hasAutoRenew = typeof params.autoRenew === "boolean";
  const cleanPreapprovalId = params.mpPreapprovalId ? String(params.mpPreapprovalId).trim() : null;

  const payload: Record<string, any> = {
    subscription_status: "active",
    paid_until: params.paidUntil,
    last_payment_id: String(params.lastPaymentId),
    ...(hasAutoRenew ? { auto_renew: params.autoRenew } : {}),
    ...(cleanPreapprovalId ? { mp_preapproval_id: cleanPreapprovalId } : {}),
    updated_at: nowIso,
  };

  try {
    // Preserva _systemSettings existentes e grava fallback de autoRenew/mpPreapprovalId em business_hours
    if (hasAutoRenew || cleanPreapprovalId) {
      try {
        const cur = await client
          .from("company_profile")
          .select("id, business_hours")
          .eq("company_id", companyId)
          .limit(1);
        const curRow = Array.isArray(cur.data) ? cur.data[0] : null;
        if (curRow) {
          let bh = curRow.business_hours;
          if (typeof bh === "string") {
            try { bh = JSON.parse(bh); } catch { bh = {}; }
          }
          const baseBh = bh && typeof bh === "object" ? { ...bh } : {};
          const prevSys = baseBh._systemSettings && typeof baseBh._systemSettings === "object"
            ? { ...baseBh._systemSettings }
            : {};
          if (hasAutoRenew) prevSys.autoRenew = params.autoRenew;
          if (cleanPreapprovalId) prevSys.mpPreapprovalId = cleanPreapprovalId;
          baseBh._systemSettings = prevSys;
          payload.business_hours = baseBh;
        }
      } catch {}
    }

    let res = await updateCompanyProfileWithFallback(client, "company_id", companyId, payload);
    if (!res.updated && ownerUserId) {
      res = await updateCompanyProfileWithFallback(client, "user_id", ownerUserId, payload);
    }

    if (res.error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(res.error.message || res.error.details, res.error.status, "Erro ao ativar assinatura no SuperDB."),
      };
    }

    if (ownerUserId) {
      const userActivatePayload: Record<string, any> = {
        status: "ativo",
        status_assinatura: "ativo",
        status_sistema: "ativo",
        plano: "mensal",
        plan: "mensal",
        trial_end: params.paidUntil,
        data_expiracao: params.paidUntil,
        ...(hasAutoRenew ? { auto_renew: params.autoRenew } : {}),
        ...(cleanPreapprovalId ? { mp_preapproval_id: cleanPreapprovalId } : {}),
        updated_at: nowIso,
      };
      await updateTableRowWithColumnFallback(client, "users", "id", ownerUserId, userActivatePayload).catch(() => {});
      await updateTableRowWithColumnFallback(client, "profiles", "id", ownerUserId, userActivatePayload).catch(() => {});
    }

    broadcastRealtime(companyId, "company_profile_updated", {
      profile: {
        subscriptionStatus: "active",
        paidUntil: params.paidUntil,
        lastPaymentId: String(params.lastPaymentId),
        ...(hasAutoRenew ? { autoRenew: params.autoRenew, auto_renew: params.autoRenew } : {}),
        ...(cleanPreapprovalId ? { mpPreapprovalId: cleanPreapprovalId, mp_preapproval_id: cleanPreapprovalId } : {}),
      },
    });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao ativar assinatura no SuperDB." };
  }
}

async function updateTableRowWithColumnFallback(
  client: any,
  table: string,
  filterCol: string,
  filterVal: string,
  initialPayload: Record<string, any>
): Promise<void> {
  const payload = { ...initialPayload };
  for (let i = 0; i < 12; i++) {
    if (Object.keys(payload).length === 0) return;
    const { error } = await client.from(table).update(payload).eq(filterCol, filterVal);
    if (!error) return;
    const missingCol = extractMissingColumnFromPayload(error, payload);
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    return;
  }
}

async function updateCompanyProfileWithFallback(
  client: any,
  filterCol: string,
  filterVal: string,
  initialUpdatePayload: Record<string, any>
): Promise<{ updated: boolean; error: any }> {
  const payload: Record<string, any> = { ...initialUpdatePayload };
  for (let attempt = 0; attempt < 16; attempt++) {
    const { data, error } = await client
      .from("company_profile")
      .update(payload)
      .eq(filterCol, filterVal)
      .select("id");
    if (!error) {
      return { updated: Array.isArray(data) && data.length > 0, error: null };
    }
    const missingCol = extractMissingColumnFromPayload(error, payload);
    if (missingCol && missingCol in payload) {
      delete payload[missingCol];
      continue;
    }
    return { updated: false, error };
  }
  return { updated: false, error: null };
}

export async function dbSaveCompanyProfile(arg1: CompanyProfile | string, arg2?: string | CompanyProfile): Promise<boolean> {
  let profile: CompanyProfile;
  let userId: string | undefined;
  if (typeof arg1 === "string") {
    userId = arg1;
    profile = arg2 as CompanyProfile;
  } else {
    profile = arg1;
    userId = typeof arg2 === "string" ? arg2 : undefined;
  }
  if (!profile) return false;
  const companyId = resolveCompanyId(userId || (profile as any).companyId || (profile as any).company_id);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) return false;
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);
  const client = getSuperdb();

  try {
    const nowISO = new Date().toISOString();
    let existingRow: any = null;
    let savedSuccessfully = false;
    let lastError: any = null;

    if (client) {
      const exByComp = await client
        .from("company_profile")
        .select("*")
        .eq("company_id", companyId)
        .limit(1);
      if (Array.isArray(exByComp.data) && exByComp.data[0] && doesClientRowBelongToTenant(exByComp.data[0], allowedIds, { allowMatchingRowId: true })) {
        existingRow = exByComp.data[0];
      } else if (ownerUserId) {
        const exByUser = await client
          .from("company_profile")
          .select("*")
          .eq("user_id", ownerUserId)
          .limit(1);
        if (Array.isArray(exByUser.data) && exByUser.data[0] && doesClientRowBelongToTenant(exByUser.data[0], allowedIds, { allowMatchingRowId: true })) {
          existingRow = exByUser.data[0];
        }
      }
      if (!existingRow) {
        const exById = await client
          .from("company_profile")
          .select("*")
          .eq("id", companyId)
          .limit(1);
        if (Array.isArray(exById.data) && exById.data[0] && doesClientRowBelongToTenant(exById.data[0], allowedIds, { allowMatchingRowId: true })) {
          existingRow = exById.data[0];
        }
      }
    }

    let existingBH: any = existingRow?.business_hours;
    if (typeof existingBH === "string") {
      try { existingBH = JSON.parse(existingBH); } catch { existingBH = {}; }
    }
    const existingSys = (existingBH && typeof existingBH === "object" ? existingBH._systemSettings : null) || {};
    const packedBusinessHours = packBusinessHoursWithSettings(profile);
    if (packedBusinessHours && typeof packedBusinessHours === "object") {
      packedBusinessHours._systemSettings = {
        ...existingSys,
        ...packedBusinessHours._systemSettings,
      };
    }

    const tradingName = String(profile.tradingName || (profile as any).nome_fantasia || (profile as any).name || existingRow?.trading_name || "").trim();
    const cnpjVal = String(profile.cnpjCpf ?? (profile as any).cnpj ?? existingRow?.cnpj_cpf ?? existingRow?.cnpj ?? "").trim();
    const phoneVal = String(profile.phone ?? (profile as any).telefone ?? existingRow?.phone ?? existingRow?.telefone ?? "").trim();
    const cepVal = String(profile.cep ?? existingRow?.cep ?? "").trim();
    const addressVal = String(profile.address ?? (profile as any).logradouro ?? existingRow?.address ?? existingRow?.logradouro ?? "").trim();
    const numberVal = String(profile.number ?? (profile as any).numero ?? existingRow?.number ?? existingRow?.numero ?? "").trim();
    const neighborhoodVal = String(profile.neighborhood ?? (profile as any).bairro ?? existingRow?.neighborhood ?? existingRow?.bairro ?? "").trim();
    const cityVal = String(profile.city ?? (profile as any).cidade ?? existingRow?.city ?? existingRow?.cidade ?? "").trim();
    const stateVal = String(profile.state ?? (profile as any).uf ?? existingRow?.state ?? existingRow?.uf ?? "").trim();
    const pixVal = profile.pixKey !== undefined || (profile as any).pix_key !== undefined
      ? (String(profile.pixKey ?? (profile as any).pix_key ?? "").trim() || null)
      : (existingRow?.pix_key ?? null);
    const logoVal = profile.logo !== undefined ? profile.logo : (existingRow?.logo_url || existingRow?.logo || null);

    // APENAS campos cadastrais e módulos do formulário — NUNCA sobrescreve subscription_status, paid_until, trial_ends_at ou is_lifetime
    const formFieldsPayload: Record<string, any> = {
      name: tradingName || "Empresa",
      nome: tradingName || "Empresa",
      nome_fantasia: tradingName,
      trading_name: tradingName,
      cnpj_cpf: cnpjVal,
      cnpj: cnpjVal,
      phone: phoneVal,
      telefone: phoneVal,
      cep: cepVal,
      address: addressVal,
      logradouro: addressVal,
      number: numberVal,
      numero: numberVal,
      neighborhood: neighborhoodVal,
      bairro: neighborhoodVal,
      city: cityVal,
      cidade: cityVal,
      state: stateVal,
      uf: stateVal,
      pix_key: pixVal,
      logo: logoVal,
      logo_url: logoVal,
      business_hours: packedBusinessHours,
      cash_closing_reminder_enabled: Boolean(profile.cashClosingReminderEnabled),
      cash_closing_reminder_time: profile.cashClosingReminderTime ? String(profile.cashClosingReminderTime).trim() : null,
      cash_closing_reminder_message: profile.cashClosingReminderMessage ? String(profile.cashClosingReminderMessage).trim() : null,
      overdue_pickup_alert_enabled: profile.overduePickupAlertEnabled ?? true,
      overdue_pickup_alert_message: profile.overduePickupAlertMessage ? String(profile.overduePickupAlertMessage).trim() : null,
      today_delivery_alert_enabled: profile.todayDeliveryAlertEnabled ?? true,
      today_delivery_alert_message: profile.todayDeliveryAlertMessage ? String(profile.todayDeliveryAlertMessage).trim() : null,
      overdue_bills_alert_enabled: profile.overdueBillsAlertEnabled ?? true,
      overdue_bills_alert_message: profile.overdueBillsAlertMessage ? String(profile.overdueBillsAlertMessage).trim() : null,
      enable_grafica:
        (profile.enableGrafica ?? profile.enable_grafica) !== undefined
          ? Boolean(profile.enableGrafica ?? profile.enable_grafica)
          : true,
      enable_papelaria: Boolean(profile.enablePapelaria ?? profile.enable_papelaria),
      enable_celular: Boolean(profile.enableCelular ?? profile.enable_celular),
      updated_at: nowISO,
    };

    if (client) {
      if (existingRow?.id) {
        const res = await updateCompanyProfileWithFallback(
          client,
          "id",
          existingRow.id,
          formFieldsPayload
        );
        savedSuccessfully = res.updated;
        lastError = res.error;
      }

      if (!savedSuccessfully) {
        const resByComp = await updateCompanyProfileWithFallback(
          client,
          "company_id",
          companyId,
          formFieldsPayload
        );
        savedSuccessfully = resByComp.updated;
        if (resByComp.error) lastError = resByComp.error;
      }

      if (!savedSuccessfully && ownerUserId) {
        const resByUser = await updateCompanyProfileWithFallback(
          client,
          "user_id",
          ownerUserId,
          formFieldsPayload
        );
        savedSuccessfully = resByUser.updated;
        if (resByUser.error) lastError = resByUser.error;
      }

      if (!savedSuccessfully) {
        const resById = await updateCompanyProfileWithFallback(
          client,
          "id",
          companyId,
          formFieldsPayload
        );
        savedSuccessfully = resById.updated;
        if (resById.error) lastError = resById.error;
      }

      // Só cria registro novo se realmente não existir nenhuma linha para a empresa
      if (!savedSuccessfully && !existingRow) {
        const preservedSubStatus =
          profile.subscriptionStatus ?? (profile as any).subscription_status;
        const preservedTrialEnds =
          profile.trialEndsAt ?? (profile as any).trial_ends_at;
        const preservedPaidUntil =
          profile.paidUntil ?? (profile as any).paid_until;
        const preservedLastPaymentId =
          profile.lastPaymentId ?? (profile as any).last_payment_id;
        const preservedIsLifetime =
          profile.isLifetime ?? (profile as any).is_lifetime;

        const insertPayload: Record<string, any> = {
          id: companyId,
          user_id: ownerUserId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: ownerUserId,
          ...formFieldsPayload,
          subscription_status: preservedSubStatus || (preservedIsLifetime ? "active" : "trial"),
          trial_ends_at:
            preservedTrialEnds ||
            new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString(),
          paid_until: preservedPaidUntil ?? null,
          last_payment_id: preservedLastPaymentId ?? null,
          ...(preservedIsLifetime !== undefined ? { is_lifetime: Boolean(preservedIsLifetime) } : {}),
        };

        const { error } = await upsertWithSchemaFallback(client, "company_profile", insertPayload);
        if (error) {
          lastError = error;
        } else {
          savedSuccessfully = true;
        }
      }
    }

    // Fallback obrigatório ao proxy do servidor quando o client direto falha ou retorna 0 linhas atualizadas (ex: RLS)
    if (!savedSuccessfully) {
      const serverRes = await saveCompanyProfileToServer(ownerUserId, companyId, {
        profile: {
          ...profile,
          tradingName,
          cnpjCpf: cnpjVal,
          phone: phoneVal,
          cep: cepVal,
          address: addressVal,
          number: numberVal,
          neighborhood: neighborhoodVal,
          city: cityVal,
          state: stateVal,
          pixKey: pixVal || "",
          logo: logoVal,
        },
      });
      if (serverRes.success) {
        savedSuccessfully = true;
      } else {
        console.error("[dbSaveCompanyProfile] SuperDB error (direct + server):", lastError || serverRes.error);
        return false;
      }
    }

    if (client) {
      await safeTableUpsert(client, "empresa_config", {
        id: companyId,
        user_id: ownerUserId,
        company_id: companyId,
        nome: tradingName,
        trading_name: tradingName,
        logo: logoVal,
        updated_at: nowISO
      }).catch(() => {});
    }

    // Garante que o broadcast nunca propague campos de assinatura vazios/undefined
    const safeBroadcastProfile: CompanyProfile = {
      ...profile,
      tradingName,
      cnpjCpf: cnpjVal,
      phone: phoneVal,
      cep: cepVal,
      address: addressVal,
      number: numberVal,
      neighborhood: neighborhoodVal,
      city: cityVal,
      state: stateVal,
      pixKey: pixVal || "",
      logo: logoVal,
      subscriptionStatus:
        existingRow?.subscription_status ??
        profile.subscriptionStatus ??
        (profile as any).subscription_status ??
        undefined,
      trialEndsAt:
        existingRow?.trial_ends_at ??
        profile.trialEndsAt ??
        (profile as any).trial_ends_at ??
        undefined,
      paidUntil:
        existingRow?.paid_until ??
        profile.paidUntil ??
        (profile as any).paid_until ??
        undefined,
      lastPaymentId:
        existingRow?.last_payment_id ??
        profile.lastPaymentId ??
        (profile as any).last_payment_id ??
        undefined,
      isLifetime:
        existingRow?.is_lifetime !== undefined
          ? Boolean(existingRow.is_lifetime)
          : profile.isLifetime ?? (profile as any).is_lifetime,
      is_lifetime:
        existingRow?.is_lifetime !== undefined
          ? Boolean(existingRow.is_lifetime)
          : (profile as any).is_lifetime ?? profile.isLifetime,
    };

    broadcastRealtime(companyId, "company_profile_updated", { profile: safeBroadcastProfile });
    return true;
  } catch (err) {
    console.error("[dbSaveCompanyProfile] Exception:", err);
    return false;
  }
}

export async function dbSaveCompanyLogoUrl(arg1: string, arg2?: string): Promise<boolean> {
  let logoUrl = "";
  let userId: string | undefined;
  const isUrlOrData = (v?: string) => !!v && (v.startsWith("http") || v.startsWith("data:") || v.startsWith("/") || v.includes("."));
  if (isUrlOrData(arg1) && !isUrlOrData(arg2)) {
    logoUrl = arg1;
    userId = arg2;
  } else if (isUrlOrData(arg2)) {
    userId = arg1;
    logoUrl = arg2!;
  } else {
    logoUrl = arg1;
    userId = arg2;
  }

  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId || !logoUrl) return false;
  const client = getSuperdb();

  try {
    const nowISO = new Date().toISOString();
    if (client) {
      let existingRow: any = null;
      const ex = await client.from("company_profile").select("id").eq("company_id", companyId).limit(1);
      if (Array.isArray(ex.data) && ex.data[0]) existingRow = ex.data[0];
      if (!existingRow && ownerUserId) {
        const exUser = await client.from("company_profile").select("id").eq("user_id", ownerUserId).limit(1);
        if (Array.isArray(exUser.data) && exUser.data[0]) existingRow = exUser.data[0];
      }

      if (existingRow?.id) {
        const res = await updateCompanyProfileWithFallback(client, "id", existingRow.id, {
          logo: logoUrl,
          logo_url: logoUrl,
          updated_at: nowISO,
        });
        if (res.updated) return true;
      } else {
        const { error } = await upsertWithSchemaFallback(client, "company_profile", {
          id: companyId,
          user_id: ownerUserId,
          company_id: companyId,
          logo: logoUrl,
          logo_url: logoUrl,
          updated_at: nowISO
        });
        if (!error) return true;
      }
    }

    const serverRes = await saveCompanyProfileToServer(ownerUserId, companyId, { logoUrl });
    return serverRes.success;
  } catch {
    const serverRes = await saveCompanyProfileToServer(ownerUserId, companyId, { logoUrl });
    return serverRes.success;
  }
}

export async function dbUploadLogoDetailed(fileOrBlob: File | Blob, userId?: string): Promise<{ success: boolean; url?: string; error?: string }> {
  const client = getSuperdb();
  const companyId = resolveCompanyId(userId);
  if (!companyId) {
    return { success: false, error: "Empresa não identificada para upload do logo." };
  }

  try {
    if (client?.storage) {
      const ext = (fileOrBlob as File).name ? (fileOrBlob as File).name.split(".").pop() : "png";
      const fileName = `logos/${companyId}_${Date.now()}.${ext}`;

      const { error: uploadErr } = await client.storage.from("logos").upload(fileName, fileOrBlob, {
        contentType: fileOrBlob.type || "image/png",
        upsert: true
      });

      if (!uploadErr) {
        const { data: publicData } = client.storage.from("logos").getPublicUrl(fileName);
        const publicUrl = publicData?.publicUrl;
        if (publicUrl) {
          await dbSaveCompanyLogoUrl(userId || companyId, publicUrl);
          return { success: true, url: publicUrl };
        }
      }
    }
  } catch {}

  // Fallback to base64 data URL and persist via /api/superdb/company-profile
  try {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = reject;
      reader.readAsDataURL(fileOrBlob);
    });
    if (base64) {
      await dbSaveCompanyLogoUrl(userId || companyId, base64);
      return { success: true, url: base64 };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro no upload de logo." };
  }
  return { success: false, error: "Erro ao processar arquivo de logo." };
}

export async function dbGetUsers(ownerId?: string): Promise<User[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(ownerId);
  const ownerUserId = getAuthenticatedOwnerUserId(ownerId) || ownerId || companyId;
  if (!companyId) return [];

  try {
    const mergedRows: any[] = [];
    const seenIds = new Set<string>();
    const tables = ["atendentes", "sub_usuarios", "usuarios", "users"];

    for (const tbl of tables) {
      try {
        let { data, error } = await runPublicSelectWithColumnFallback(tbl, (cols) =>
          client.from(tbl).select(cols).eq("company_id", companyId)
        );

        if (error && isMissingColumnError(error, "company_id") && ownerUserId) {
          const retryOwner = await runPublicSelectWithColumnFallback(tbl, (cols) =>
            client.from(tbl).select(cols).eq("owner_id", ownerUserId)
          );
          data = retryOwner.data;
          error = retryOwner.error;
          if (error && isMissingColumnError(error, "owner_id")) {
            const retryPrin = await runPublicSelectWithColumnFallback(tbl, (cols) =>
              client.from(tbl).select(cols).eq("usuario_principal_id", ownerUserId)
            );
            data = retryPrin.data;
          }
        }

        if (Array.isArray(data)) {
          for (const row of data) {
            const rid = String(row?.id || "").trim();
            const rComp = String(row?.company_id || row?.empresa_id || "").trim();
            const rOwner = String(row?.owner_id || row?.usuario_principal_id || "").trim();
            const belongs =
              rComp === companyId ||
              (ownerUserId && (rid === ownerUserId || rOwner === ownerUserId));
            if (!belongs || !rid || seenIds.has(rid)) continue;
            seenIds.add(rid);
            mergedRows.push(row);
          }
        }
      } catch {}
    }

    return mergedRows.map((row: any) => ({
      id: row.id || `usr_${Date.now()}`,
      name: row.name || row.nome || row.nome_completo || "Atendente",
      username: row.username || row.login || row.usuario || "",
      email: row.email || "",
      password: "",
      role: row.role || row.cargo || row.cargo_funcao || "atendente",
      permissions: (() => {
        const rawPerms = row.permissions ?? row.permissoes;
        if (Array.isArray(rawPerms)) return rawPerms;
        if (typeof rawPerms === "string") {
          try {
            const parsedPerms = JSON.parse(rawPerms);
            return Array.isArray(parsedPerms) ? parsedPerms : [];
          } catch {
            return [];
          }
        }
        return [];
      })(),
      owner_id: row.owner_id || row.usuario_principal_id || ownerUserId,
      company_id: row.company_id || row.empresa_id || companyId,
      status: row.status || "ativo",
      is_admin: !!row.is_admin || row.role === "admin" || row.role === "administrador"
    }));
  } catch {}
  return [];
}

export async function dbSaveUser(user: User, ownerId?: string): Promise<{ success: boolean; user?: User; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(ownerId || user);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(ownerId || user) || ownerId || companyId;

  try {
    const payload: Record<string, any> = {
      id: user.id || `usr_${Date.now()}`,
      name: user.name,
      nome: user.name,
      nome_completo: user.name,
      username: user.username,
      login: user.username,
      usuario: user.username,
      email: user.email || null,
      role: user.role || "atendente",
      cargo: user.role || "atendente",
      cargo_funcao: user.role || "atendente",
      permissions: user.permissions || [],
      permissoes: user.permissions || [],
      owner_id: user.owner_id || ownerUserId,
      usuario_principal_id: user.owner_id || ownerUserId,
      company_id: companyId,
      empresa_id: companyId,
      status: user.status || "ativo",
      is_admin: !!user.is_admin,
      updated_at: new Date().toISOString()
    };

    if (user.password && user.password.trim().length > 0) {
      payload.password = user.password;
      payload.senha = user.password;
      payload.senha_hash = user.password;
    }

    let savedOk = false;
    const tables = ["atendentes", "usuarios", "users"];
    for (const t of tables) {
      const res = await upsertWithSchemaFallback(client, t, payload);
      if (!res.error) {
        savedOk = true;
      }
    }

    if (!savedOk) {
      return { success: false, error: "Erro ao salvar usuário nas tabelas do SuperDB." };
    }

    const sanitizedUser: User = {
      ...user,
      password: "",
      owner_id: user.owner_id || ownerUserId,
      company_id: companyId
    };
    broadcastRealtime(companyId, "users_updated", { user: sanitizedUser });
    return { success: true, user: sanitizedUser };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar usuário" };
  }
}

export async function dbUpdateUserAdminActions(userId: string, updateFields: Record<string, any>): Promise<boolean> {
  const client = getSuperdb();
  if (!client || !isValidTenantToken(userId)) return false;
  const isMaster = isCurrentStoredUserMaster();
  const callerOwnerId = getAuthenticatedOwnerUserId();
  const callerCompanyId = resolveCompanyId();
  if (!isMaster && !callerOwnerId && !callerCompanyId) return false;

  try {
    const cleanFields = sanitizeRecordForDb({ ...updateFields });
    delete (cleanFields as any).password;
    delete (cleanFields as any).senha;
    delete (cleanFields as any).senha_hash;
    const payload = {
      ...cleanFields,
      updated_at: new Date().toISOString()
    };
    for (const tbl of ["users", "usuarios", "atendentes"]) {
      let query = client.from(tbl).update(payload).eq("id", userId);
      if (!isMaster && callerCompanyId) {
        query = query.eq("company_id", callerCompanyId);
      }
      await query.catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export async function dbDeleteUser(userId: string, ownerId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(ownerId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(ownerId) || companyId;

  try {
    const tables = ["atendentes", "sub_usuarios", "usuarios", "users"];
    for (const t of tables) {
      const res = await client.from(t).delete().eq("id", userId).eq("company_id", companyId);
      if (res.error && isMissingColumnError(res.error, "company_id")) {
        const retryOwner = await client.from(t).delete().eq("id", userId).eq("owner_id", ownerUserId);
        if (retryOwner.error && isMissingColumnError(retryOwner.error, "owner_id")) {
          await client.from(t).delete().eq("id", userId).eq("usuario_principal_id", ownerUserId);
        }
      }
    }
    broadcastRealtime(companyId, "users_updated", { userId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir usuário" };
  }
}

export async function dbGetQuickSales(
  userId?: string,
  segmentoFilter?: BusinessSegment
): Promise<any[]> {
  const client = getSuperdb();
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  const queryIds = Array.from(
    new Set([companyId, ownerUserId, userId].filter(isValidTenantToken).map((id) => id.trim()))
  );
  if (queryIds.length === 0 || !companyId) return [];
  const allowedIds = buildTenantAllowedSet(userId, queryIds);

  const rawRows: any[] = [];

  // 1. Fetch from server-side endpoint /api/quick-sales (has admin access and merges all tables)
  if (typeof window !== "undefined") {
    try {
      const qUser = ownerUserId || companyId;
      const res = await fetch(
        `/api/quick-sales?userId=${encodeURIComponent(qUser)}&companyId=${encodeURIComponent(companyId)}`,
        {
          headers: { Accept: "application/json" },
        }
      );
      if (res.ok) {
        const json = await res.json();
        if (json?.success && Array.isArray(json.data)) {
          for (const item of json.data) {
            if (item && doesClientRowBelongToTenant(item, allowedIds)) {
              rawRows.push(item);
            }
          }
        }
      }
    } catch {}
  }

  // 2. Direct Supabase queries across produtos, quick_sales, and vendas_rapidas_itens strictly scoped by tenant
  if (client) {
    try {
      // Query produtos table
      for (const qId of queryIds) {
        try {
          const prodComp = await client.from("produtos").select("*").eq("company_id", qId);
          if (Array.isArray(prodComp.data)) {
            for (const r of prodComp.data) {
              if (doesClientRowBelongToTenant(r, allowedIds)) {
                rawRows.push({ ...r, _table: "produtos" });
              }
            }
          }
        } catch {}
        try {
          const prodUser = await client.from("produtos").select("*").eq("user_id", qId);
          if (Array.isArray(prodUser.data)) {
            for (const r of prodUser.data) {
              if (doesClientRowBelongToTenant(r, allowedIds)) {
                rawRows.push({ ...r, _table: "produtos" });
              }
            }
          }
        } catch {}
      }

      // Query quick_sales
      for (const qId of queryIds) {
        try {
          const byComp = await client.from("quick_sales").select("*").eq("company_id", qId);
          if (Array.isArray(byComp.data)) {
            for (const r of byComp.data) {
              if (doesClientRowBelongToTenant(r, allowedIds)) {
                rawRows.push({ ...r, _table: "quick_sales" });
              }
            }
          }
        } catch {}
        try {
          const byUser = await client.from("quick_sales").select("*").eq("user_id", qId);
          if (Array.isArray(byUser.data)) {
            for (const r of byUser.data) {
              if (doesClientRowBelongToTenant(r, allowedIds)) {
                rawRows.push({ ...r, _table: "quick_sales" });
              }
            }
          }
        } catch {}
      }

      // Query vendas_rapidas_itens
      for (const qId of queryIds) {
        try {
          const vrComp = await client.from("vendas_rapidas_itens").select("*").eq("company_id", qId);
          if (Array.isArray(vrComp.data)) {
            for (const r of vrComp.data) {
              if (doesClientRowBelongToTenant(r, allowedIds)) {
                rawRows.push({ ...r, _table: "vendas_rapidas_itens" });
              }
            }
          }
        } catch {}
        try {
          const vrUser = await client.from("vendas_rapidas_itens").select("*").eq("user_id", qId);
          if (Array.isArray(vrUser.data)) {
            for (const r of vrUser.data) {
              if (doesClientRowBelongToTenant(r, allowedIds)) {
                rawRows.push({ ...r, _table: "vendas_rapidas_itens" });
              }
            }
          }
        } catch {}
      }
    } catch {}
  }

  const parseQsMoney = (val: unknown): number | null => {
    if (val === null || val === undefined || val === "") return null;
    if (typeof val === "number") return Number.isFinite(val) ? val : null;
    const str = String(val).trim();
    if (!str) return null;
    let clean = str.replace(/[^\d.,-]/g, "");
    if (!clean) return null;
    if (clean.includes(",") && clean.includes(".")) {
      const lastComma = clean.lastIndexOf(",");
      const lastDot = clean.lastIndexOf(".");
      if (lastComma > lastDot) {
        clean = clean.replace(/\./g, "").replace(",", ".");
      } else {
        clean = clean.replace(/,/g, "");
      }
    } else if (clean.includes(",")) {
      clean = clean.replace(",", ".");
    }
    const num = parseFloat(clean);
    return Number.isFinite(num) ? num : null;
  };

  const extractQsSalePrice = (obj: any): number | null => {
    if (!obj || typeof obj !== "object") return null;
    const candidates = [
      obj.price,
      obj.salePrice,
      obj.sale_price,
      obj.preco_venda,
      obj.preco,
      obj.valor,
      obj.unitPrice,
      obj.value,
      obj.valor_venda,
      obj.unitValue,
    ];
    let foundZero: number | null = null;
    for (const raw of candidates) {
      const parsed = parseQsMoney(raw);
      if (parsed !== null) {
        if (parsed > 0) return parsed;
        if (foundZero === null) foundZero = parsed;
      }
    }
    return foundZero;
  };

  const extractQsCostPrice = (obj: any): number | null => {
    if (!obj || typeof obj !== "object") return null;
    const candidates = [
      obj.cost,
      obj.costPrice,
      obj.cost_price,
      obj.preco_custo,
      obj.custo,
      obj.valor_custo,
    ];
    let foundZero: number | null = null;
    for (const raw of candidates) {
      const parsed = parseQsMoney(raw);
      if (parsed !== null) {
        if (parsed > 0) return parsed;
        if (foundZero === null) foundZero = parsed;
      }
    }
    return foundZero;
  };

  // 3. Deduplicate and filter in JavaScript unpacking user_id JSON if present
  const seenIds = new Set<string>();
  const seenSignatures = new Set<string>();
  const resultById = new Map<string, any>();
  const result: any[] = [];

  for (const row of rawRows) {
    if (!row) continue;

    let parsedJson: any = null;
    const rawUserId = String(row.user_id || "").trim();
    if (rawUserId.startsWith("{")) {
      try {
        parsedJson = JSON.parse(rawUserId);
      } catch {
        try {
          const clean = rawUserId.substring(rawUserId.indexOf("{"), rawUserId.lastIndexOf("}") + 1);
          if (clean) parsedJson = JSON.parse(clean);
        } catch {}
      }
    }

    let desc = String(row.description || row.descricao || row.name || row.nome || "").trim();
    const rowPrice = extractQsSalePrice(row);
    const jsonPrice = parsedJson && typeof parsedJson === "object" ? extractQsSalePrice(parsedJson) : null;
    const price =
      rowPrice !== null && rowPrice > 0
        ? rowPrice
        : jsonPrice !== null && jsonPrice > 0
        ? jsonPrice
        : rowPrice ?? jsonPrice ?? 0;

    const rowCost = extractQsCostPrice(row);
    const jsonCost = parsedJson && typeof parsedJson === "object" ? extractQsCostPrice(parsedJson) : null;
    const cost =
      rowCost !== null && rowCost > 0
        ? rowCost
        : jsonCost !== null && jsonCost > 0
        ? jsonCost
        : rowCost ?? jsonCost ?? 0;

    let gradient = String(row.gradient || row.cor || row.color || row.pdvColor || "").trim();
    let modulo = String(row.modulo || row.module || "").trim();
    let segmento = String(row.segmento || row.segment || "").trim();
    let category = String(row.categoria || row.category || "").trim();
    const realRowId = String(row.id || "");
    let effectiveId = realRowId;

    if (parsedJson && typeof parsedJson === "object") {
      if (!desc) {
        desc = String(parsedJson.description || parsedJson.descricao || parsedJson.name || parsedJson.nome || "").trim();
      }
      if (!gradient && (parsedJson.gradient || parsedJson.cor || parsedJson.pdvColor)) {
        gradient = String(parsedJson.gradient || parsedJson.cor || parsedJson.pdvColor || "").trim();
      }
      if (!modulo && (parsedJson.modulo || parsedJson.module)) {
        modulo = String(parsedJson.modulo || parsedJson.module || "").trim();
      }
      if (!segmento && (parsedJson.segmento || parsedJson.segment)) {
        segmento = String(parsedJson.segmento || parsedJson.segment || "").trim();
      }
      if (!category && (parsedJson.category || parsedJson.categoria)) {
        category = String(parsedJson.category || parsedJson.categoria || "").trim();
      }
      if (parsedJson.id) {
        effectiveId = String(parsedJson.id);
      }
    }

    if (!desc) continue;

    const normStr = (str: string) =>
      str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim();

    const modLower = normStr(modulo);
    const segLower = normStr(segmento);
    const catLower = normStr(category);

    const isExplicitCelular =
      modLower.includes("celular") ||
      modLower.includes("assistencia") ||
      modLower === "os" ||
      segLower.includes("celular") ||
      segLower.includes("assistencia") ||
      segLower === "os" ||
      catLower.includes("celular") ||
      catLower.includes("assistencia");
    const isExplicitPapelaria =
      modLower.includes("papelaria") ||
      segLower.includes("papelaria") ||
      catLower.includes("papelaria");

    let itemSegment: BusinessSegment = "Gráfica";
    if (isExplicitCelular) itemSegment = "Celular";
    else if (isExplicitPapelaria) itemSegment = "Papelaria";

    if (segmentoFilter === "Gráfica" || !segmentoFilter) {
      if (isExplicitCelular || isExplicitPapelaria) continue;
    } else if (segmentoFilter === "Celular") {
      if (!isExplicitCelular) continue;
    } else if (segmentoFilter === "Papelaria") {
      if (!isExplicitPapelaria) continue;
    }

    const sig = `${desc.toLowerCase()}|${price.toFixed(2)}`;
    const existingItem =
      (effectiveId && resultById.get(effectiveId)) ||
      (realRowId && resultById.get(realRowId));
    if (existingItem) {
      if (existingItem.price === 0 && price > 0) existingItem.price = price;
      if (existingItem.cost === 0 && cost > 0) existingItem.cost = cost;
      continue;
    }
    if (
      (effectiveId && seenIds.has(effectiveId)) ||
      (realRowId && seenIds.has(realRowId)) ||
      seenSignatures.has(sig)
    ) {
      continue;
    }
    if (effectiveId) seenIds.add(effectiveId);
    if (realRowId) seenIds.add(realRowId);
    seenSignatures.add(sig);

    const itemObj = {
      id: effectiveId || realRowId || `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      dbId: realRowId || effectiveId,
      dbTable: row._table || "quick_sales",
      description: desc,
      name: desc,
      price,
      cost,
      gradient: gradient || "from-purple-600 via-fuchsia-600 to-pink-500",
      segmento: itemSegment,
      segment: itemSegment,
      modulo:
        itemSegment === "Gráfica"
          ? "grafica"
          : itemSegment === "Celular"
          ? "celular"
          : "papelaria",
      company_id: row.company_id || companyId,
      user_id: row.user_id || userId,
    };
    if (effectiveId) resultById.set(effectiveId, itemObj);
    if (realRowId) resultById.set(realRowId, itemObj);
    result.push(itemObj);
  }

  return result;
}

export async function dbSaveAllQuickSales(
  itemsOrUserId: any[] | string,
  userIdOrItems?: string | any[],
  segmentoScope?: BusinessSegment
): Promise<boolean> {
  const client = getSuperdb();
  const items = Array.isArray(itemsOrUserId)
    ? itemsOrUserId
    : (Array.isArray(userIdOrItems) ? userIdOrItems : []);
  const userId = typeof itemsOrUserId === "string"
    ? itemsOrUserId
    : (typeof userIdOrItems === "string" ? userIdOrItems : undefined);
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);
  const resolvedScopeSeg = normalizeBusinessSegment(segmentoScope) || undefined;

  try {
    const currentIds = items.map((i: any) => String(i.id)).filter(Boolean);

    // 1. Reconcile deleted items from database tables strictly scoped to this tenant
    if (client) {
      try {
        const existing = await client
          .from("quick_sales")
          .select("*")
          .eq("company_id", companyId);
        if (Array.isArray(existing?.data)) {
          for (const ex of existing.data) {
            if (!doesClientRowBelongToTenant(ex, allowedIds)) continue;
            if (!currentIds.includes(String(ex.id))) {
              await client.from("quick_sales").delete().eq("id", ex.id).eq("company_id", companyId);
            }
          }
        }
      } catch {}

      try {
        const existingVr = await client
          .from("vendas_rapidas_itens")
          .select("*")
          .eq("company_id", companyId);
        if (Array.isArray(existingVr?.data)) {
          for (const ex of existingVr.data) {
            if (!doesClientRowBelongToTenant(ex, allowedIds)) continue;
            if (!currentIds.includes(String(ex.id))) {
              await client.from("vendas_rapidas_itens").delete().eq("id", ex.id).eq("company_id", companyId);
            }
          }
        }
      } catch {}
    }

    // 2. Upsert each quick sale item into database tables strictly stamped with tenant IDs
    for (const item of items) {
      const desc = String(item.description || item.name || item.nome || "").trim();
      const itemId = String(item.id || `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
      const priceVal = Number(item.price ?? item.preco ?? 0);
      const costVal = Number(item.cost ?? item.custo ?? 0);
      const gradVal = String(item.gradient || "from-purple-600 via-fuchsia-600 to-pink-500");

      if (client) {
        const qsPayload = {
          id: itemId,
          description: desc,
          price: priceVal,
          cost: costVal,
          gradient: gradVal,
          user_id: ownerUserId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: ownerUserId,
        };
        try {
          await safeTableUpsert(client, "quick_sales", qsPayload);
        } catch (e) {}

        const vrPayload = {
          id: itemId,
          description: desc,
          descricao: desc,
          price: priceVal,
          preco: priceVal,
          cost: costVal,
          custo: costVal,
          gradient: gradVal,
          cor: gradVal,
          user_id: ownerUserId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: ownerUserId,
        };
        await safeTableUpsert(client, "vendas_rapidas_itens", vrPayload);
      }
    }

    // 3. Persist full metadata in tenant-scoped sales config row and via server endpoint
    if (client) {
      try {
        await safeTableUpsert(client, "sales", {
          id: `quick_sales_config_${companyId}`,
          user_id: ownerUserId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: ownerUserId,
          client_name: "QUICK_SALES_CONFIG",
          client_phone: "CONFIG",
          items: items.map((it: any) => ({
            id: String(it.id),
            description: String(it.description || it.name || ""),
            price: Number(it.price || 0),
            cost: Number(it.cost || 0),
            gradient: String(it.gradient || "from-purple-600 via-fuchsia-600 to-pink-500"),
            modulo: "grafica",
            segmento: "Gráfica",
          })),
          date: new Date().toISOString(),
        });
      } catch {}
    }

    if (typeof window !== "undefined") {
      try {
        await fetch("/api/quick-sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: ownerUserId,
            companyId,
            items: items.map((it: any) => ({
              id: String(it.id),
              description: String(it.description || it.name || ""),
              price: Number(it.price || 0),
              cost: Number(it.cost || 0),
              gradient: String(it.gradient || "from-purple-600 via-fuchsia-600 to-pink-500"),
              modulo: "grafica",
              segmento: "Gráfica",
            })),
          }),
        });
      } catch {}
    }

    broadcastRealtime(companyId, "quick_sales_updated", { items, segmento: resolvedScopeSeg });
    return true;
  } catch (err) {
    console.warn("[dbSaveAllQuickSales Error]:", err);
    return false;
  }
}

export async function dbSaveQuickSale(item: any, userId?: string): Promise<boolean> {
  const client = getSuperdb();
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    const desc = String(item.description || item.name || item.nome || "").trim();
    const itemId = String(item.id || `qs_${Date.now()}`);
    const priceVal = Number(item.price ?? item.preco ?? 0);
    const costVal = Number(item.cost ?? item.custo ?? 0);
    const gradVal = String(item.gradient || "from-purple-600 via-fuchsia-600 to-pink-500");

    if (client) {
      const qsPayload = {
        id: itemId,
        description: desc,
        price: priceVal,
        cost: costVal,
        gradient: gradVal,
        user_id: ownerUserId,
        company_id: companyId,
        tenant_id: companyId,
        owner_id: ownerUserId,
      };
      try {
        await safeTableUpsert(client, "quick_sales", qsPayload);
      } catch (e) {}

      const vrPayload = {
        id: itemId,
        description: desc,
        descricao: desc,
        price: priceVal,
        preco: priceVal,
        cost: costVal,
        custo: costVal,
        gradient: gradVal,
        cor: gradVal,
        user_id: ownerUserId,
        company_id: companyId,
        tenant_id: companyId,
        owner_id: ownerUserId,
      };
      await safeTableUpsert(client, "vendas_rapidas_itens", vrPayload);
    }

    if (typeof window !== "undefined") {
      try {
        await fetch("/api/quick-sales", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: ownerUserId,
            companyId,
            item: {
              id: itemId,
              description: desc,
              price: priceVal,
              cost: costVal,
              gradient: gradVal,
              modulo: "grafica",
              segmento: "Gráfica",
            },
          }),
        });
      } catch {}
    }

    broadcastRealtime(companyId, "quick_sales_updated", { item });
    return true;
  } catch {
    return false;
  }
}

export async function dbDeleteQuickSale(
  itemId: string,
  userId?: string,
  dbRowId?: string,
  tableName?: string
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  const queryIds = Array.from(
    new Set([companyId, ownerUserId, userId].filter(isValidTenantToken).map((id) => id.trim()))
  );
  if (!companyId || queryIds.length === 0) {
    return { success: false, error: "Empresa ou usuário autenticado não identificado para exclusão." };
  }
  const allowedIds = buildTenantAllowedSet(userId, queryIds);
  const realDbId = dbRowId || itemId;

  let dbError: string | null = null;
  let deletedAny = false;

  // 1. Try server-side deletion via /api/quick-sales/:id (uses server admin privileges, tenant-scoped)
  if (typeof window !== "undefined") {
    try {
      const qUser = ownerUserId || companyId;
      const params = new URLSearchParams({
        userId: qUser,
        companyId,
        dbId: realDbId,
        table: tableName || "",
      });
      const res = await fetch(`/api/quick-sales/${encodeURIComponent(itemId)}?${params.toString()}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: qUser, companyId, dbId: realDbId, table: tableName }),
      });
      if (res.ok) {
        deletedAny = true;
      } else {
        const errJson = await res.json().catch(() => null);
        if (errJson?.error) {
          dbError = String(errJson.error);
        }
      }
    } catch (err: any) {
      console.warn("[dbDeleteQuickSale server error]:", err);
    }
  }

  // 2. Direct client deletion strictly scoped by tenant across produtos, quick_sales, vendas_rapidas_itens, and sales
  if (client) {
    const deleteScopedFromTable = async (tbl: string, targetId: string) => {
      if (!targetId) return;
      try {
        const delComp = await client.from(tbl).delete().eq("id", targetId).eq("company_id", companyId);
        if (!delComp.error) {
          deletedAny = true;
        } else if (isMissingColumnError(delComp.error, "company_id")) {
          for (const qId of queryIds) {
            const delUser = await client.from(tbl).delete().eq("id", targetId).eq("user_id", qId);
            if (!delUser.error) deletedAny = true;
          }
        } else {
          dbError = delComp.error.message || String(delComp.error);
        }
      } catch (err: any) {
        dbError = err?.message || String(err);
      }
      for (const qId of queryIds) {
        try {
          const delU = await client.from(tbl).delete().eq("id", targetId).eq("user_id", qId);
          if (!delU.error) deletedAny = true;
        } catch {}
      }
    };

    await deleteScopedFromTable("produtos", realDbId);
    if (itemId !== realDbId) await deleteScopedFromTable("produtos", itemId);
    try {
      await client.from("produtos").delete().eq("company_id", companyId).like("user_id", `%"id":"${itemId}"%`);
      if (realDbId !== itemId) {
        await client.from("produtos").delete().eq("company_id", companyId).like("user_id", `%"id":"${realDbId}"%`);
      }
    } catch {}

    await deleteScopedFromTable("quick_sales", realDbId);
    if (itemId !== realDbId) await deleteScopedFromTable("quick_sales", itemId);
    try {
      await client.from("quick_sales").delete().eq("company_id", companyId).like("user_id", `%"id":"${itemId}"%`);
      if (realDbId !== itemId) {
        await client.from("quick_sales").delete().eq("company_id", companyId).like("user_id", `%"id":"${realDbId}"%`);
      }
    } catch {}

    await deleteScopedFromTable("vendas_rapidas_itens", realDbId);
    if (itemId !== realDbId) await deleteScopedFromTable("vendas_rapidas_itens", itemId);

    // D. Remove from sales table quick_sales_config strictly matching this tenant
    try {
      for (const qId of queryIds) {
        const configId = `quick_sales_config_${qId}`;
        const existingCfg = await client
          .from("sales")
          .select("id, items, company_id, user_id")
          .eq("id", configId)
          .eq("company_id", companyId)
          .maybeSingle();
        if (existingCfg?.data?.items && doesClientRowBelongToTenant(existingCfg.data, allowedIds)) {
          let items = existingCfg.data.items;
          if (typeof items === "string") {
            try {
              items = JSON.parse(items);
            } catch {
              items = [];
            }
          }
          if (Array.isArray(items)) {
            const filtered = items.filter(
              (it: any) =>
                String(it?.id) !== String(itemId) &&
                String(it?.id) !== String(realDbId) &&
                String(it?.dbId) !== String(itemId) &&
                String(it?.dbId) !== String(realDbId)
            );
            await client.from("sales").update({ items: filtered }).eq("id", configId).eq("company_id", companyId);
          }
        }
      }
    } catch {}
  }

  broadcastRealtime(companyId, "quick_sales_updated", { deletedId: itemId, dbId: realDbId });

  if (!deletedAny && dbError) {
    return { success: false, error: dbError };
  }
  return { success: true };
}

export async function dbGetSupportFeedbacks(userId?: string): Promise<SupportFeedback[]> {
  const client = getSuperdb();
  if (!client) return [];
  const isMaster = isCurrentStoredUserMaster();
  const scopedUserId = isValidTenantToken(userId)
    ? String(userId).trim()
    : (isMaster ? "" : (getAuthenticatedOwnerUserId() || resolveCompanyId()));

  if (!isMaster && !scopedUserId) return [];
  const allowedIds = buildTenantAllowedSet(scopedUserId);

  try {
    let query = client
      .from("support_messages")
      .select("*")
      .order("created_at", { ascending: false });
    if (scopedUserId) {
      query = query.eq("user_id", scopedUserId);
    }
    const { data, error } = await query;
    if (!error && Array.isArray(data)) {
      const filteredRows = isMaster
        ? data
        : data.filter((row: any) => doesClientRowBelongToTenant(row, allowedIds));
      return filteredRows.map((row: any) => ({
        id: row.id || `sup_${Date.now()}`,
        user_id: row.user_id || scopedUserId,
        user_name: row.company_name || row.user_name || "Usuário",
        subject: row.subject || "Suporte",
        message: row.message || "",
        status: row.status === "answered" ? "respondido" : (row.status || "pending"),
        admin_response: row.admin_reply || row.admin_response || row.resposta_admin || undefined,
        resposta_admin: row.admin_reply || row.admin_response || row.resposta_admin || undefined,
        audio_url: row.audio_url || undefined,
        image_url: row.image_url || undefined,
        created_at: row.created_at || new Date().toISOString()
      })) as unknown as SupportFeedback[];
    }
  } catch {}
  return [];
}

export async function dbSaveSupportFeedback(feedback: SupportFeedback): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  try {
    const fAny = feedback as any;
    const ownerUserId = getAuthenticatedOwnerUserId(fAny.user_id || fAny.userId);
    const companyId = resolveCompanyId(fAny.company_id || ownerUserId) || ownerUserId;
    if (!ownerUserId && !companyId) return false;

    const payload = sanitizeRecordForDb({
      id: fAny.id || `sup_${Date.now()}`,
      company_id: companyId,
      user_id: ownerUserId || companyId,
      company_name: sanitizeTextInput(fAny.company_name || fAny.user_name || fAny.userName || "Gráfica"),
      user_name: sanitizeTextInput(fAny.user_name || fAny.userName || "Cliente"),
      user_email: sanitizeTextInput(fAny.user_email || fAny.email || ""),
      subject: sanitizeTextInput(fAny.subject || "Solicitação de Suporte"),
      message: sanitizeTextInput(fAny.message || ""),
      format: fAny.format || (fAny.audio_url ? "audio" : fAny.image_url ? "image" : "text"),
      status: fAny.status === "respondido" ? "answered" : "pending",
      admin_reply: fAny.admin_reply || fAny.admin_response || fAny.adminResponse ? sanitizeTextInput(fAny.admin_reply || fAny.admin_response || fAny.adminResponse) : null,
      audio_url: sanitizeImageOrUrl(fAny.audio_url || fAny.audioUrl) || null,
      image_url: sanitizeImageOrUrl(fAny.image_url || fAny.imageUrl) || null,
      created_at: fAny.created_at || fAny.createdAt || new Date().toISOString()
    });
    const { error } = await client.from("support_messages").upsert(payload, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export async function dbUpdateFeedbackResponse(feedbackId: string, response: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client || !feedbackId) return false;
  const isMaster = isCurrentStoredUserMaster();
  const callerOwnerId = getAuthenticatedOwnerUserId();
  if (!isMaster && !callerOwnerId) return false;

  try {
    const nowIso = new Date().toISOString();
    const safeReply = sanitizeTextInput(response);
    let query = client
      .from("support_messages")
      .update({
        admin_reply: safeReply,
        status: "answered",
        replied_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", feedbackId);
    if (!isMaster && callerOwnerId) {
      query = query.eq("user_id", callerOwnerId);
    }
    const { error } = await query;
    return !error;
  } catch {
    return false;
  }
}

export const dbSubmitAdminResponse = dbUpdateFeedbackResponse;

export async function dbGetSupportConfig(): Promise<SupportConfig> {
  const defaultConfig: SupportConfig = {
    whatsappNumber: "5511999999999",
    email: "suporte@sistema.com",
    enabled: true
  } as unknown as SupportConfig;
  const client = getSuperdb();
  if (!client) return defaultConfig;
  try {
    const { data, error } = await client
      .from("configuracoes_suporte")
      .select("*")
      .limit(1)
      .maybeSingle();
    if (!error && data) {
      return {
        whatsappNumber: data.whatsapp || data.whatsappNumber || (defaultConfig as any).whatsappNumber,
        email: data.email || defaultConfig.email,
        enabled: data.enabled ?? defaultConfig.enabled
      } as unknown as SupportConfig;
    }
  } catch {}
  return defaultConfig;
}

export async function dbSaveSupportConfig(config: SupportConfig): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return true;
  try {
    const cAny = config as any;
    const { error } = await client.from("configuracoes_suporte").upsert({
      id: "support_config_singleton",
      whatsapp: cAny.whatsapp || cAny.whatsappNumber,
      email: cAny.email,
      enabled: cAny.enabled,
      updated_at: new Date().toISOString()
    }, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export async function dbUploadSupportAudio(fileOrBlob: File | Blob, userId?: string): Promise<string | null> {
  const client = getSuperdb();
  if (!client) return null;
  const bucketName = "support_attachments";
  try {
    const ext = (fileOrBlob as File).name ? (fileOrBlob as File).name.split(".").pop() : "webm";
    const uniqueName = `audio_${userId || "user"}_${Date.now()}.${ext}`;
    const { error } = await client.storage.from(bucketName).upload(uniqueName, fileOrBlob, {
      contentType: fileOrBlob.type || "audio/webm",
      upsert: true
    });
    if (!error) {
      const { data: publicUrlData } = client.storage.from(bucketName).getPublicUrl(uniqueName);
      if (publicUrlData?.publicUrl) return publicUrlData.publicUrl;
    }
  } catch {}
  return null;
}

export async function dbUploadSupportImage(fileOrBlob: File | Blob, userId?: string): Promise<string | null> {
  const client = getSuperdb();
  if (!client) return null;
  const bucketName = "support_attachments";
  try {
    const ext = (fileOrBlob as File).name ? (fileOrBlob as File).name.split(".").pop() : "png";
    const uniqueName = `img_${userId || "user"}_${Date.now()}.${ext}`;
    const { error } = await client.storage.from(bucketName).upload(uniqueName, fileOrBlob, {
      contentType: fileOrBlob.type || "image/png",
      upsert: true
    });
    if (!error) {
      const { data: publicUrlData } = client.storage.from(bucketName).getPublicUrl(uniqueName);
      if (publicUrlData?.publicUrl) return publicUrlData.publicUrl;
    }
  } catch {}
  return null;
}

export async function dbResetSystemData(userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    const tablesToClear = ["sales", "expenses", "clientes", "produtos", "quick_sales", "sessoes_caixa", "historico_caixas", "fluxo_caixa", "caixa_status", "artes_fila", "goals"];
    for (const tbl of tablesToClear) {
      try {
        const res = await client.from(tbl).delete().eq("company_id", companyId);
        if (res.error && isMissingColumnError(res.error, "company_id")) {
          await client.from(tbl).delete().eq("user_id", ownerUserId);
        }
      } catch {}
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao zerar dados do sistema." };
  }
}

export async function dbExportAllData(userId?: string): Promise<any> {
  const companyId = resolveCompanyId(userId);
  const sales = await dbGetSales(userId);
  const expenses = await dbGetExpenses(userId);
  const clientes = await dbGetClientes(userId);
  const produtos = await dbGetCatalogProducts(userId);
  const profile = await dbGetCompanyProfile(userId);
  const quickSales = await dbGetQuickSales(userId);

  return {
    version: "2.0",
    exportDate: new Date().toISOString(),
    companyId,
    profile,
    sales,
    expenses,
    clientes,
    produtos,
    quickSales
  };
}

export async function dbImportAllData(
  arg1: any,
  arg2?: any
): Promise<{
  success: boolean;
  count: number;
  counts?: {
    sales: number;
    expenses: number;
    clientes: number;
    produtos: number;
    quickSales: number;
    orcamentos: number;
    materiais: number;
    profile: number;
  };
  failed?: number;
  warnings?: string[];
  error?: string;
}> {
  // Support both (jsonData, userId) and legacy (userId, jsonData) call signatures safely
  let jsonData: any;
  let userId: string | undefined;
  if (typeof arg1 === "string" && arg2 && typeof arg2 === "object") {
    userId = arg1;
    jsonData = arg2;
  } else {
    jsonData = arg1;
    userId = typeof arg2 === "string" ? arg2 : (arg2?.id || arg2?.company_id || undefined);
  }

  if (!jsonData || typeof jsonData !== "object") {
    return { success: false, count: 0, error: "Arquivo de backup inválido." };
  }

  const client = getSuperdb();
  if (!client) {
    return { success: false, count: 0, error: "Conexão com o SuperDB não configurada." };
  }

  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) {
    return {
      success: false,
      count: 0,
      error: "Não foi possível identificar a empresa/usuário logado para vincular os dados do backup.",
    };
  }

  // Unwrap nested backup formats (.data / .backup / root)
  const source =
    jsonData.data && typeof jsonData.data === "object" && !Array.isArray(jsonData.data)
      ? jsonData.data
      : jsonData.backup && typeof jsonData.backup === "object" && !Array.isArray(jsonData.backup)
        ? jsonData.backup
        : jsonData;

  const parseMaybeJsonArray = (val: any): any[] => {
    if (Array.isArray(val)) return val;
    if (typeof val === "string") {
      try {
        const parsed = JSON.parse(val);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  const makeSafeId = (rawId: any, prefix: string, idx: number): string => {
    const str = String(rawId || "").trim();
    if (str && !str.startsWith("cash_register_state")) return str;
    return `${prefix}_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`;
  };

  const counts = {
    sales: 0,
    expenses: 0,
    clientes: 0,
    produtos: 0,
    quickSales: 0,
    orcamentos: 0,
    materiais: 0,
    profile: 0,
  };
  let failed = 0;
  const warnings: string[] = [];

  try {
    // 1. Company Profile (only compatible fields, strictly bound to current tenant)
    const rawProfile =
      source.company_profile ||
      source.profile ||
      source.empresa ||
      jsonData.company_profile ||
      jsonData.profile ||
      jsonData.empresa ||
      null;
    if (rawProfile && typeof rawProfile === "object" && !Array.isArray(rawProfile)) {
      const cleanProfile: CompanyProfile = {
        tradingName: String(rawProfile.tradingName || rawProfile.trading_name || rawProfile.nome_fantasia || rawProfile.nome || rawProfile.name || "Empresa").trim(),
        phone: String(rawProfile.phone || rawProfile.telefone || "").trim(),
        cep: String(rawProfile.cep || "").trim(),
        address: String(rawProfile.address || rawProfile.endereco || rawProfile.logradouro || "").trim(),
        number: String(rawProfile.number || rawProfile.numero || "").trim(),
        neighborhood: String(rawProfile.neighborhood || rawProfile.bairro || "").trim(),
        city: String(rawProfile.city || rawProfile.cidade || "").trim(),
        state: String(rawProfile.state || rawProfile.estado || rawProfile.uf || "").trim(),
        cnpjCpf: String(rawProfile.cnpjCpf || rawProfile.cnpj_cpf || rawProfile.cnpj || "").trim(),
        logo: source.company_logo || jsonData.company_logo || rawProfile.logo || rawProfile.logo_url || null,
        pixKey: String(rawProfile.pixKey || rawProfile.pix_key || "").trim(),
        businessHours: rawProfile.businessHours || rawProfile.business_hours || undefined,
        openingTime: rawProfile.openingTime || rawProfile.opening_time || undefined,
        closingTime: rawProfile.closingTime || rawProfile.closing_time || undefined,
        goalsReminderEnabled: rawProfile.goalsReminderEnabled,
        goalsReminderTime: rawProfile.goalsReminderTime,
        autoCloseRegisterEnabled: rawProfile.autoCloseRegisterEnabled,
        autoBackupDownloadEnabled: rawProfile.autoBackupDownloadEnabled,
        dailyAutoBackupEnabled: rawProfile.dailyAutoBackupEnabled,
        dailyAutoBackupMode: rawProfile.dailyAutoBackupMode,
        dailyAutoBackupTime: rawProfile.dailyAutoBackupTime,
        dailyAutoBackupUseClosingTime: rawProfile.dailyAutoBackupUseClosingTime,
        cashClosingReminderEnabled: rawProfile.cashClosingReminderEnabled ?? rawProfile.cash_closing_reminder_enabled,
        cashClosingReminderTime: rawProfile.cashClosingReminderTime ?? rawProfile.cash_closing_reminder_time,
        cashClosingReminderMessage: rawProfile.cashClosingReminderMessage ?? rawProfile.cash_closing_reminder_message,
        enableMotoboyDelivery: rawProfile.enableMotoboyDelivery,
        defaultMotoboyFee: rawProfile.defaultMotoboyFee,
        enableAutoPrintOnSave: rawProfile.enableAutoPrintOnSave,
        enableGrafica:
          (rawProfile.enableGrafica ?? rawProfile.enable_grafica) !== undefined
            ? Boolean(rawProfile.enableGrafica ?? rawProfile.enable_grafica)
            : true,
        enable_grafica:
          (rawProfile.enableGrafica ?? rawProfile.enable_grafica) !== undefined
            ? Boolean(rawProfile.enableGrafica ?? rawProfile.enable_grafica)
            : true,
        enablePapelaria: Boolean(rawProfile.enablePapelaria ?? rawProfile.enable_papelaria),
        enable_papelaria: Boolean(rawProfile.enablePapelaria ?? rawProfile.enable_papelaria),
        enableCelular: Boolean(rawProfile.enableCelular ?? rawProfile.enable_celular),
        enable_celular: Boolean(rawProfile.enableCelular ?? rawProfile.enable_celular),
      };
      const okProf = await dbSaveCompanyProfile(companyId, cleanProfile);
      if (okProf) counts.profile = 1;
      else warnings.push("Perfil da empresa não pôde ser atualizado na nuvem.");
    }

    // 2. Sales / Pedidos (strictly re-bound to current companyId + ownerUserId, filtering out obsolete columns)
    const rawSales = Array.isArray(source)
      ? source
      : parseMaybeJsonArray(
          source.sales ||
            source.vendas ||
            source.pedidos ||
            jsonData.sales ||
            jsonData.vendas ||
            jsonData.pedidos
        );
    for (let i = 0; i < rawSales.length; i++) {
      const s = rawSales[i];
      if (!s || typeof s !== "object") continue;
      const cname = String(s.clientName || s.client_name || "").trim().toUpperCase();
      const rawIdStr = String(s.id || "");
      if (cname === "CASH_REGISTER_SYNCED_STATE" || cname.startsWith("CASH_REGISTER") || rawIdStr.startsWith("cash_register_state")) {
        continue;
      }
      const totalVal = toSafeNum(s.totalValue ?? s.total_value ?? s.total, 0);
      const downPay = toSafeNum(s.downPayment ?? s.down_payment ?? s.amountPaid, 0);
      const opCost = toSafeNum(s.operationCost ?? s.operation_cost, 0);
      const nowIso = new Date().toISOString();
      const cleanSale: Sale = {
        id: makeSafeId(s.id, "sale", i),
        clientName: String(s.clientName || s.client_name || "Cliente").trim(),
        clientPhone: String(s.clientPhone || s.client_phone || "").trim(),
        items: parseMaybeJsonArray(s.items),
        useMotoboy: Boolean(s.useMotoboy ?? s.use_motoboy),
        motoboyCost: toSafeNum(s.motoboyCost ?? s.motoboy_cost, 0),
        deliveryAddress: s.deliveryAddress || s.delivery_address || undefined,
        discount: toSafeNum(s.discount, 0),
        downPayment: downPay,
        operationCost: opCost,
        costItems: parseMaybeJsonArray(s.costItems ?? s.cost_items),
        totalValue: totalVal,
        balanceDue: s.balanceDue !== undefined || s.balance_due !== undefined
          ? toSafeNum(s.balanceDue ?? s.balance_due, Math.max(0, totalVal - downPay))
          : Math.max(0, totalVal - downPay),
        netProfit: s.netProfit !== undefined || s.net_profit !== undefined
          ? toSafeNum(s.netProfit ?? s.net_profit, totalVal - opCost)
          : totalVal - opCost,
        clientImage: s.clientImage ?? s.client_image ?? null,
        date: s.date || s.created_at || nowIso,
        created_at: s.created_at || s.date || nowIso,
        isBudget: Boolean(s.isBudget ?? s.is_budget),
        paymentMethod: (s.paymentMethod || s.payment_method || "dinheiro") as any,
        orderDate: s.orderDate || s.order_date || undefined,
        deliveryDate: s.deliveryDate || s.delivery_date || undefined,
        deliveryReason: s.deliveryReason || s.delivery_reason || undefined,
        payments: parseMaybeJsonArray(s.payments ?? s.payment_history ?? s.paymentHistory),
        materialEntregue: Boolean(s.materialEntregue ?? s.material_entregue),
        sellerId: s.sellerId || s.seller_id || undefined,
        sellerName: s.sellerName || s.seller_name || undefined,
        sellerRole: s.sellerRole || s.seller_role || undefined,
        deliveredBy: s.deliveredBy || s.delivered_by || undefined,
        deliveredAt: s.deliveredAt || s.delivered_at || undefined,
        deliveredRole: s.deliveredRole || s.delivered_role || undefined,
        auditLog: parseMaybeJsonArray(s.auditLog ?? s.audit_log),
        orderNumber: s.orderNumber ?? s.order_number ?? undefined,
        userId: ownerUserId,
        companyId,
      };
      const ok = await dbSaveSale(companyId, cleanSale);
      if (ok) counts.sales++;
      else failed++;
    }

    // 3. Expenses / Despesas
    const rawExpenses = parseMaybeJsonArray(
      source.expenses || source.despesas || source.gastos || jsonData.expenses || jsonData.despesas
    );
    for (let i = 0; i < rawExpenses.length; i++) {
      const e = rawExpenses[i];
      if (!e || typeof e !== "object") continue;
      const cleanExp: Expense = {
        id: makeSafeId(e.id, "exp", i),
        description: String(e.description || e.descricao || "Despesa").trim(),
        category: String(e.category || e.categoria || "Geral").trim(),
        value: toSafeNum(e.value ?? e.amount ?? e.valor, 0),
        date: e.date || e.created_at || new Date().toISOString(),
        paymentMethod: e.paymentMethod || e.payment_method || undefined,
        notes: e.notes || e.observacao || undefined,
      } as Expense;
      const res = await dbSaveExpense(companyId, cleanExp);
      if (res?.success) counts.expenses++;
      else failed++;
    }

    // 4. Clientes
    const rawClientes = parseMaybeJsonArray(
      source.clientes || source.clients || jsonData.clientes || jsonData.clients
    );
    for (let i = 0; i < rawClientes.length; i++) {
      const c = rawClientes[i];
      if (!c || typeof c !== "object") continue;
      const cleanClient = {
        id: makeSafeId(c.id, "cli", i),
        name: String(c.name || c.nome || "Cliente").trim(),
        phone: String(c.phone || c.telefone || c.whatsapp || "").trim(),
        email: String(c.email || "").trim(),
        cpfCnpj: String(c.cpfCnpj || c.cpf_cnpj || c.cnpj_cpf || c.document || "").trim(),
        cep: String(c.cep || "").trim(),
        address: String(c.address || c.endereco || c.logradouro || "").trim(),
        number: String(c.number || c.numero || "").trim(),
        neighborhood: String(c.neighborhood || c.bairro || "").trim(),
        city: String(c.city || c.cidade || "").trim(),
        state: String(c.state || c.estado || c.uf || "").trim(),
        notes: String(c.notes || c.observacoes || "").trim(),
        companyId,
        userId: ownerUserId,
      };
      const res = await dbSaveCliente(cleanClient, companyId);
      if (res?.success) counts.clientes++;
      else failed++;
    }

    // 5. Produtos / Catálogo
    const rawProdutos = parseMaybeJsonArray(
      source.produtos || source.products || jsonData.produtos || jsonData.products
    );
    for (let i = 0; i < rawProdutos.length; i++) {
      const p = rawProdutos[i];
      if (!p || typeof p !== "object") continue;
      const cleanProd = {
        id: makeSafeId(p.id, "prod", i),
        name: String(p.name || p.nome || p.title || "Produto").trim(),
        description: String(p.description || p.descricao || "").trim(),
        category: String(p.category || p.categoria || "Geral").trim(),
        price: toSafeNum(p.price ?? p.preco ?? p.sale_price ?? p.valor, 0),
        cost: toSafeNum(p.cost ?? p.custo ?? p.cost_price, 0),
        unit: String(p.unit || p.unidade || "un").trim(),
        stock: toSafeNum(p.stock ?? p.estoque ?? p.quantity, 0),
        minStock: toSafeNum(p.minStock ?? p.min_stock, 0),
        sku: String(p.sku || p.code || p.codigo || "").trim(),
        active: p.active !== undefined ? Boolean(p.active) : (p.ativo !== undefined ? Boolean(p.ativo) : true),
        companyId,
        userId: ownerUserId,
      };
      const ok = await dbSaveCatalogProduct(cleanProd as any, companyId);
      if (ok) counts.produtos++;
      else failed++;
    }

    // 6. Vendas Rápidas
    const rawQuickSales = parseMaybeJsonArray(
      source.quickSales ||
        source.vendas_rapidas_itens ||
        source.quick_sales ||
        jsonData.quickSales ||
        jsonData.vendas_rapidas_itens
    );
    if (rawQuickSales.length > 0) {
      const cleanQuick = rawQuickSales
        .filter((q: any) => q && typeof q === "object")
        .map((q: any, i: number) => ({
          id: makeSafeId(q.id, "qs", i),
          name: String(q.name || q.nome || q.description || "Item").trim(),
          price: toSafeNum(q.price ?? q.preco ?? q.valor, 0),
          cost: toSafeNum(q.cost ?? q.custo, 0),
          category: String(q.category || q.categoria || "Rápido").trim(),
          active: q.active !== undefined ? Boolean(q.active) : true,
          companyId,
          userId: ownerUserId,
        }));
      const okQuick = await dbSaveAllQuickSales(cleanQuick, companyId);
      if (okQuick) counts.quickSales = cleanQuick.length;
    }

    // 7. Materiais de Orçamento (orcamento_materiais - ignora silenciosamente se a tabela não existir)
    const rawMateriais = parseMaybeJsonArray(
      source.orcamento_materiais ||
        source.materiais ||
        source.materials ||
        jsonData.orcamento_materiais ||
        jsonData.materiais
    );
    for (let i = 0; i < rawMateriais.length; i++) {
      const m = rawMateriais[i];
      if (!m || typeof m !== "object") continue;
      const mName = String(m.name || m.nome || "").trim();
      const mPrice = toSafeNum(m.pricePerM2 ?? m.price_per_m2 ?? m.valor_m2 ?? m.price ?? m.preco, 0);
      if (!mName || mPrice <= 0) continue;
      const res = await dbSaveOrcamentoMaterial(
        {
          id: makeSafeId(m.id, `mat-${companyId.slice(0, 8)}`, i),
          name: mName,
          pricePerM2: mPrice,
          costPerM2: m.costPerM2 ?? m.cost_per_m2 ?? m.custo_m2 ?? undefined,
          category: m.category || m.categoria || undefined,
          description: m.description || m.descricao || undefined,
        } as any,
        companyId
      ).catch(() => ({ success: false, error: "Tabela orcamento_materiais indisponível" }));
      if (res?.success) counts.materiais++;
    }

    // 8. Orçamentos Guardados (orcamentos - ignora silenciosamente se a tabela não existir)
    const rawOrcamentos = parseMaybeJsonArray(
      source.orcamentos || source.saved_budgets || jsonData.orcamentos || jsonData.saved_budgets
    );
    for (let i = 0; i < rawOrcamentos.length; i++) {
      const o = rawOrcamentos[i];
      if (!o || typeof o !== "object") continue;
      const clientName = String(o.clientName || o.client_name || o.cliente || "").trim();
      if (!clientName) continue;
      const res = await dbSaveOrcamento(
        {
          id: makeSafeId(o.id, "orc", i),
          clientName,
          clientPhone: String(o.clientPhone || o.client_phone || o.telefone || "").trim(),
          notes: String(o.notes || o.observacoes || "").trim(),
          items: parseMaybeJsonArray(o.items ?? o.itens),
          totalAmount: toSafeNum(o.totalAmount ?? o.total_amount ?? o.total, 0),
          cardTotalAmount: o.cardTotalAmount ?? o.card_total_amount ?? undefined,
          installments: o.installments ?? o.parcelas ?? undefined,
          validUntil: o.validUntil || o.valid_until || undefined,
          createdAt: o.createdAt || o.created_at || new Date().toISOString(),
        } as any,
        companyId
      ).catch(() => ({ success: false, error: "Tabela orcamentos indisponível" }));
      if (res?.success) counts.orcamentos++;
    }

    // 9. Metas (goals)
    const rawGoals = source.goals || source.metas || jsonData.goals || null;
    if (rawGoals && typeof rawGoals === "object") {
      await dbSaveGoals(
        {
          goalValue: toSafeNum(rawGoals.goalValue ?? rawGoals.goal_value ?? rawGoals.value, 0),
          goalType: rawGoals.goalType || rawGoals.goal_type || "daily",
        },
        companyId
      ).catch(() => false);
    }

    const totalSaved =
      counts.sales +
      counts.expenses +
      counts.clientes +
      counts.produtos +
      counts.quickSales +
      counts.orcamentos +
      counts.materiais;

    if (totalSaved === 0 && failed > 0) {
      return {
        success: false,
        count: 0,
        counts,
        failed,
        warnings,
        error: `Nenhum registro pôde ser gravado no SuperDB (${failed} falhas). Verifique permissões/RLS das tabelas.`,
      };
    }

    broadcastRealtime(companyId, "sales_updated", { restored: true });
    return {
      success: true,
      count: totalSaved,
      counts,
      failed,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  } catch (err: any) {
    console.error("[dbImportAllData Exception]:", err);
    return {
      success: false,
      count: counts.sales,
      counts,
      failed,
      error: err?.message || "Erro ao importar backup para o SuperDB.",
    };
  }
}

export async function dbUploadImages(files: FileList | File[] | Blob[]): Promise<string[]> {
  const fileArr = Array.from(files || []);
  const urls: string[] = [];
  const client = getSuperdb();
  for (const f of fileArr) {
    if (!f || !(f instanceof Blob)) continue;
    try {
      if (client?.storage) {
        const ext = (f as File).name ? (f as File).name.split(".").pop() : "png";
        const fileName = `uploads/${Date.now()}_${Math.random().toString(36).substring(2, 7)}.${ext}`;
        const { error: uploadErr } = await client.storage.from("logos").upload(fileName, f, {
          contentType: f.type || "image/png",
          upsert: true
        });
        if (!uploadErr) {
          const { data: pubData } = client.storage.from("logos").getPublicUrl(fileName);
          if (pubData?.publicUrl) {
            urls.push(pubData.publicUrl);
            continue;
          }
        }
      }
    } catch {}
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(f);
      });
      if (base64) urls.push(base64);
    } catch {}
  }
  return urls;
}

export function parseClientImages(files: any): string[] {
  if (!files) return [];
  if (typeof files === "string") {
    try {
      if (files.startsWith("[")) {
        const parsed = JSON.parse(files);
        if (Array.isArray(parsed)) return parsed.map(String);
      }
    } catch {}
    return [files];
  }
  if (Array.isArray(files)) {
    return files.map(f => (typeof f === "string" ? f : "")).filter(Boolean);
  }
  if (typeof files === "object" && typeof (files as any).length === "number") {
    const arr = Array.from(files as any);
    return arr.map(f => (typeof f === "string" ? f : "")).filter(Boolean);
  }
  return [];
}

export async function dbUpsertCaixaStatus(userIdOrCompanyId: string, status: string, stateData: any): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userIdOrCompanyId);
  const ownerUserId = getAuthenticatedOwnerUserId(userIdOrCompanyId) || companyId;
  if (!companyId) return false;
  const allowedIds = buildTenantAllowedSet(userIdOrCompanyId, [companyId, ownerUserId]);

  try {
    const nowISO = new Date().toISOString();
    const todayStr = nowISO.substring(0, 10);
    const stUpper = String(status || "").toUpperCase().trim();
    const isClose = stUpper === "FECHADO" || stUpper === "CLOSED";

    let existingRow: any = null;
    const ex = await client
      .from("caixa_status")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(5);
    if (Array.isArray(ex.data) && ex.data.length > 0) {
      const scopedRows = ex.data.filter((r: any) => doesClientRowBelongToTenant(r, allowedIds));
      if (scopedRows.length > 0) existingRow = pickNewestCaixaStatusRow(scopedRows);
    }

    const incomingState = stateData?.currentSession !== undefined ? stateData : undefined;
    const incomingSession = stateData?.currentSession || (stateData?.dataAbertura ? stateData : undefined);
    const closingData = isClose ? (stateData?.closingData || (stateData?.dataFechamento ? stateData : undefined)) : undefined;
    const serializedItems = incomingState ? JSON.stringify(incomingState) : undefined;
    const validRowId = existingRow?.id || incomingSession?.id || closingData?.id || generateTenantUUID();

    if (isClose) {
      const closingDate = closingData?.dataFechamento || nowISO;
      const observedClose = closingData?.valorFechamentoReal ?? closingData?.saldo_final ?? null;
      const { error } = await safeTableUpsert(client, "caixa_status", {
        id: validRowId,
        user_id: ownerUserId,
        company_id: companyId,
        tenant_id: companyId,
        owner_id: ownerUserId,
        date: todayStr,
        status: "FECHADO",
        aberto: false,
        opened_at: closingData?.dataAbertura || existingRow?.opened_at || closingDate,
        closed_at: closingDate,
        valor_abertura: Number(closingData?.valorAbertura ?? existingRow?.valor_abertura) || 0,
        valor_fechamento: observedClose !== null && observedClose !== undefined ? Number(observedClose) || 0 : null,
        updated_at: nowISO,
        ...(serializedItems ? { items: serializedItems } : {})
      });
      if (error) return false;

      await client
        .from("sessoes_caixa")
        .update({ status: "fechado", data_fechamento: closingDate })
        .eq("company_id", companyId)
        .eq("status", "aberto")
        .catch(() => {});

      if (closingData) {
        await safeTableUpsert(client, "historico_caixas", {
          id: closingData.id || generateTenantUUID(),
          usuario_id: ownerUserId,
          user_id: ownerUserId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: ownerUserId,
          data_fechamento: closingDate,
          total_vendas: Number(closingData.totalVendas || 0) || 0,
          total_despesas: Number(closingData.totalDespesas || 0) || 0,
          saldo_final: Number(observedClose ?? 0) || 0,
          dados_completos_json: { ...closingData, closed_at: closingDate }
        }).catch(() => {});
      }

      broadcastRealtime(companyId, "cash_register_updated", { status, stateData });
      return true;
    }

    const openVal = Number(incomingSession?.valorAbertura ?? 0) || 0;
    const openDate = incomingSession?.dataAbertura || nowISO;
    const operatorName = incomingSession?.operador || "Operador";

    const { error } = await safeTableUpsert(client, "caixa_status", {
      id: validRowId,
      user_id: ownerUserId,
      company_id: companyId,
      tenant_id: companyId,
      owner_id: ownerUserId,
      date: openDate.substring(0, 10) || todayStr,
      status: "ABERTO",
      aberto: true,
      opened_at: openDate,
      data_abertura: openDate,
      closed_at: null,
      valor_abertura: openVal,
      valor_fechamento: null,
      operador: operatorName,
      updated_at: nowISO,
      ...(serializedItems ? { items: serializedItems } : {})
    });
    if (error) return false;

    if (incomingSession?.id) {
      await safeTableUpsert(client, "sessoes_caixa", {
        id: incomingSession.id,
        empresa_id: companyId,
        user_id: ownerUserId,
        company_id: companyId,
        tenant_id: companyId,
        owner_id: ownerUserId,
        operador: operatorName,
        status: "aberto",
        valor_abertura: openVal,
        data_abertura: openDate
      }).catch(() => {});
    }

    broadcastRealtime(companyId, "cash_register_updated", { status, stateData });
    return true;
  } catch {
    return false;
  }
}

export async function dbGetCashRegister(userId?: string): Promise<any> {
  const client = getSuperdb();
  if (!client) return null;
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) return null;
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);

  try {
    let { data, error } = await client
      .from("caixa_status")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(5);

    if (error && isMissingColumnError(error, "company_id") && ownerUserId) {
      const retry = await client
        .from("caixa_status")
        .select("*")
        .eq("user_id", ownerUserId)
        .limit(5);
      data = retry.data;
    }

    const scopedCaixaRows = Array.isArray(data) ? data.filter((r: any) => doesClientRowBelongToTenant(r, allowedIds)) : [];
    const newestRow = scopedCaixaRows.length > 0 ? pickNewestCaixaStatusRow(scopedCaixaRows) : null;
    let history: any[] = [];
    try {
      const histRes = await client
        .from("historico_caixas")
        .select("*")
        .eq("company_id", companyId)
        .order("data_fechamento", { ascending: false })
        .limit(30);
      if (Array.isArray(histRes.data)) {
        history = histRes.data
          .filter((h: any) => doesClientRowBelongToTenant(h, allowedIds))
          .map((h: any) => h.dados_completos_json || h);
      }
    } catch {}

    if (!newestRow) return null;

    const st = String(newestRow.status || "").toLowerCase().trim();
    const isExplicitlyClosed = st === "fechado" || st === "closed" || newestRow.aberto === false;
    const isOpen = !isExplicitlyClosed && (st === "aberto" || st === "open" || st === "ativo" || newestRow.aberto === true);

    let parsedSession: any = null;
    if (newestRow.items) {
      try {
        const parsedItems = typeof newestRow.items === "string" ? JSON.parse(newestRow.items) : newestRow.items;
        if (parsedItems?.currentSession) parsedSession = parsedItems.currentSession;
        if (Array.isArray(parsedItems?.history) && parsedItems.history.length > 0 && history.length === 0) {
          history = parsedItems.history;
        }
      } catch {}
    }

    if (isOpen && !parsedSession) {
      parsedSession = {
        id: newestRow.id || `session_${Date.now()}`,
        status: "aberto",
        valorAbertura: Number(newestRow.valor_abertura) || 0,
        dataAbertura: newestRow.opened_at || newestRow.data_abertura || newestRow.created_at || new Date().toISOString(),
        operador: newestRow.operador || "Operador"
      };
    }

    return {
      currentSession: isOpen ? { ...parsedSession, status: "aberto" } : null,
      history,
      _hasRecord: true,
      _isOpen: isOpen,
      _explicitlyClosed: isExplicitlyClosed,
      _updatedAt: newestRow.updated_at || newestRow.closed_at || newestRow.opened_at || newestRow.created_at || null,
      statusRow: newestRow
    };
  } catch {
    return null;
  }
}

export async function dbSaveCashRegister(arg1: any, arg2?: any): Promise<boolean> {
  const userId = typeof arg1 === "string" ? arg1 : (typeof arg2 === "string" ? arg2 : undefined);
  const state = typeof arg1 === "string" ? arg2 : arg1;
  const isOpen = !!state?.currentSession && isCashSessionActiveOrOpen(state.currentSession);
  return dbUpsertCaixaStatus(userId || "", isOpen ? "ABERTO" : "FECHADO", state);
}

export async function dbCheckGlobalCashRegister(userId?: string): Promise<any> {
  return dbGetCashRegister(userId);
}

export async function dbOpenGlobalCashRegister(arg1: any, arg2?: any): Promise<boolean> {
  const userId = typeof arg1 === "string" ? arg1 : (typeof arg2 === "string" ? arg2 : undefined);
  const sessionOrState = typeof arg1 === "string" ? arg2 : arg1;
  const statePayload = sessionOrState?.currentSession
    ? sessionOrState
    : { currentSession: sessionOrState, history: [] };
  return dbUpsertCaixaStatus(userId || "", "ABERTO", statePayload);
}

export async function dbCloseGlobalCashRegister(arg1: any, arg2?: any, arg3?: any): Promise<boolean> {
  const userId = typeof arg1 === "string" ? arg1 : (typeof arg2 === "string" ? arg2 : undefined);
  const closingPayload = arg3 || (typeof arg1 === "string" ? arg2 : arg1);
  return dbUpsertCaixaStatus(userId || "", "FECHADO", { currentSession: null, closingData: closingPayload });
}

let _justClosed = 0;
let _justOpened = 0;
let _lastAction = 0;

export function markCashRegisterJustClosed(ms = 20000): void { _justClosed = Date.now() + (Number(ms) || 20000); }
export function clearCashRegisterCloseCooldown(): void { _justClosed = 0; }
export function isCashRegisterInCloseCooldown(): boolean { return Date.now() < _justClosed; }

export function markCashRegisterJustOpened(ms = 30000): void { _justOpened = Date.now() + (Number(ms) || 30000); }
export function clearCashRegisterOpenCooldown(): void { _justOpened = 0; }
export function isCashRegisterInOpenCooldown(): boolean { return Date.now() < _justOpened; }

export function recordLastCashActionTimestamp(tsMs?: number): void {
  const next = typeof tsMs === "number" && tsMs > 0 ? tsMs : Date.now();
  if (next > _lastAction) _lastAction = next;
}
export function getLastCashActionTimestamp(): number { return _lastAction; }
export function getCaixaRowTimestampMs(row: any): number {
  return new Date(row?.updated_at || row?.closed_at || row?.opened_at || row?.data_abertura || row?.created_at || 0).getTime() || 0;
}
export function pickNewestCaixaStatusRow(rows: any[]): any {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows.reduce((prev, curr) => (getCaixaRowTimestampMs(curr) > getCaixaRowTimestampMs(prev) ? curr : prev));
}

export function isCashSessionActiveOrOpen(state: any): boolean {
  if (!state) return false;
  const st = String(state.status || "").toLowerCase();
  return st === "aberto" || st === "open" || st === "ativo";
}

export function isCashSessionExplicitlyClosed(state: any): boolean {
  if (!state) return false;
  const st = String(state.status || "").toLowerCase();
  return st === "fechado" || st === "closed";
}

export async function dbPublishSystemStructure(_emailOrTenantId?: string, snapshot?: any): Promise<{ success: boolean; countPublished: number }> {
  const companyId = resolveCompanyId(_emailOrTenantId);
  const ownerUserId = getAuthenticatedOwnerUserId(_emailOrTenantId) || companyId;
  if (!companyId) {
    return { success: false, countPublished: 0 };
  }
  const countPublished = Array.isArray(snapshot?.produtos) ? snapshot.produtos.length : 0;
  try {
    const client = getSuperdb();
    if (client && snapshot) {
      await safeTableUpsert(client, "configuracoes_sistema", {
        id: `system_structure_${companyId}`,
        company_id: companyId,
        user_id: ownerUserId,
        tenant_id: companyId,
        dados_estrutura: { ...snapshot, company_id: companyId },
        updated_at: new Date().toISOString()
      });
    }
  } catch {}
  return { success: true, countPublished };
}

export async function dbGetSystemConfig(userId?: string): Promise<any> {
  const client = getSuperdb();
  if (!client) return null;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return null;
  try {
    const { data } = await client.from("configuracoes_sistema").select("*").eq("company_id", companyId).maybeSingle();
    return data || null;
  } catch {
    return null;
  }
}

export function downloadSystemBackupFile(): void {
  if (typeof window === "undefined") return;
  try {
    const data = JSON.stringify({ backupAt: new Date().toISOString() }, null, 2);
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `backup-sistema-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  } catch {}
}

export async function dbUpdateProductStock(userId?: string, productId?: string, newStock?: number): Promise<boolean> {
  const client = getSuperdb();
  if (!client || !productId || newStock === undefined) return false;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  try {
    let { error } = await client
      .from("produtos")
      .update({ current_stock: Number(newStock) || 0, estoque_atual: Number(newStock) || 0 })
      .eq("id", productId)
      .eq("company_id", companyId);
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("produtos")
        .update({ current_stock: Number(newStock) || 0, estoque_atual: Number(newStock) || 0 })
        .eq("id", productId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }
    return !error;
  } catch {
    return false;
  }
}

export async function dbGetGoals(userId?: string): Promise<any> {
  const client = getSuperdb();
  if (!client) return null;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return null;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  try {
    let { data, error } = await client.from("goals").select("*").eq("company_id", companyId).maybeSingle();
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client.from("goals").select("*").eq("user_id", ownerUserId).maybeSingle();
      data = retry.data;
    }
    return data || null;
  } catch {
    return null;
  }
}

export async function dbSaveGoals(
  arg1: any,
  arg2?: any,
  arg3?: any,
  arg4?: any,
  arg5?: any
): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  let userId: string | undefined;
  let goalsObj: Record<string, any>;
  if (typeof arg1 === "string") {
    userId = arg1;
    goalsObj = {
      goalValue: arg2,
      goalType: arg3,
      notifiedGoalValue: arg4,
      notifiedGoalDate: arg5
    };
  } else {
    goalsObj = arg1 || {};
    userId = typeof arg2 === "string" ? arg2 : undefined;
  }
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  try {
    const payload = {
      id: goalsObj?.id || `goals_${companyId}`,
      company_id: companyId,
      user_id: ownerUserId,
      ...goalsObj,
      updated_at: new Date().toISOString()
    };
    const { error } = await safeTableUpsert(client, "goals", payload);
    return !error;
  } catch {
    return false;
  }
}

export function notifyRealtimeSync(): void {}

// --- Fila de Artes & Lembretes (tabela artes_fila via proxy /api/superdb/rest/artes_fila) ---

const getArtQueueCacheKey = (companyId: string) =>
  isValidTenantToken(companyId) ? `NUCLEO_ARTES_FILA_${companyId.trim()}` : "";

export function getLocalArtQueueCache(companyId?: string): ArtQueueItem[] {
  if (typeof window === "undefined") return [];
  const cid = resolveCompanyId(companyId);
  const key = getArtQueueCacheKey(cid);
  if (!cid || !key) return [];
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? dedupeById(parsed) : [];
  } catch {
    return [];
  }
}

export function setLocalArtQueueCache(companyId: string, items: ArtQueueItem[]): void {
  if (typeof window === "undefined") return;
  const key = getArtQueueCacheKey(companyId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(Array.isArray(items) ? dedupeById(items) : []));
  } catch {}
}

const normalizeArtQueueStatus = (raw: any): ArtQueueStatus => {
  const st = String(raw || "").trim().toLowerCase();
  if (st === "enviada" || st === "arte_enviada") return "enviada";
  if (st === "aprovada" || st === "ja_foi" || st === "concluida" || st === "concluido") return "aprovada";
  return "pendente";
};

const normalizeArtQueueRow = (row: any, fallbackCompanyId: string): ArtQueueItem => ({
  id: String(row?.id || generateTenantUUID()),
  company_id: String(row?.company_id || row?.companyId || fallbackCompanyId),
  user_id: row?.user_id || row?.userId || undefined,
  cliente: String(row?.cliente || row?.cliente_nome || row?.client_name || row?.clientName || "").trim(),
  servico: String(row?.servico || row?.descricao || row?.description || "").trim(),
  observacao: row?.observacao ? String(row.observacao) : (row?.notes ? String(row.notes) : ""),
  horario_aviso: row?.horario_aviso || row?.horarioAviso || row?.created_at || new Date().toISOString(),
  status: normalizeArtQueueStatus(row?.status),
  created_by: row?.created_by ? String(row.created_by) : undefined,
  created_at: row?.created_at || new Date().toISOString(),
  updated_at: row?.updated_at || row?.created_at || new Date().toISOString()
});

export function sortArtQueueItems(items: ArtQueueItem[]): ArtQueueItem[] {
  return [...(Array.isArray(items) ? items : [])].sort((a, b) => {
    const ta = new Date(a.horario_aviso || a.created_at || 0).getTime() || 0;
    const tb = new Date(b.horario_aviso || b.created_at || 0).getTime() || 0;
    return ta - tb;
  });
}

export async function dbGetArtQueue(userId?: string): Promise<ArtQueueItem[]> {
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (!companyId) return [];
  const allowedIds = buildTenantAllowedSet(userId, [companyId, ownerUserId]);
  const localCached = getLocalArtQueueCache(companyId);

  const client = getSuperdb();
  if (!client) return sortArtQueueItems(localCached);

  try {
    let { data, error } = await client
      .from("artes_fila")
      .select("*")
      .eq("company_id", companyId)
      .order("horario_aviso", { ascending: true });

    if (error && isMissingColumnError(error, "horario_aviso")) {
      const retryNoOrder = await client
        .from("artes_fila")
        .select("*")
        .eq("company_id", companyId);
      data = retryNoOrder.data;
      error = retryNoOrder.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      const retryUser = await client
        .from("artes_fila")
        .select("*")
        .eq("user_id", ownerUserId);
      data = retryUser.data;
      error = retryUser.error;
    }

    if (!error && Array.isArray(data)) {
      const normalized = dedupeById(
        sortArtQueueItems(
          data
            .filter((r: any) => doesClientRowBelongToTenant(r, allowedIds))
            .map((r: any) => normalizeArtQueueRow(r, companyId))
        )
      );
      setLocalArtQueueCache(companyId, normalized);
      return normalized;
    }
  } catch (err) {
    console.warn("[dbGetArtQueue] Fallback to local cache:", err);
  }

  return dedupeById(sortArtQueueItems(localCached));
}

export async function dbSaveArtQueueItem(
  item: Omit<ArtQueueItem, "id" | "company_id"> & { id?: string; company_id?: string },
  userId?: string
): Promise<{ success: boolean; item: ArtQueueItem; error?: string }> {
  const companyId = resolveCompanyId(userId || item.company_id);
  const ownerUserId = getAuthenticatedOwnerUserId(userId || item.user_id) || companyId;
  const nowIso = new Date().toISOString();
  const safeCliente = String(item.cliente || "").trim() || "Cliente Não Informado";
  const safeServico = String(item.servico || "").trim() || "Arte / Serviço";
  const normalizedItem: ArtQueueItem = {
    id: item.id || generateTenantUUID(),
    company_id: companyId || item.company_id || "",
    user_id: ownerUserId || undefined,
    cliente: safeCliente,
    servico: safeServico,
    observacao: item.observacao ? String(item.observacao).trim() : "",
    horario_aviso: item.horario_aviso || nowIso,
    status: normalizeArtQueueStatus(item.status),
    created_by: item.created_by || undefined,
    created_at: item.created_at || nowIso,
    updated_at: nowIso
  };

  if (companyId) {
    const existing = getLocalArtQueueCache(companyId);
    const next = sortArtQueueItems([
      ...existing.filter((x) => x.id !== normalizedItem.id),
      normalizedItem
    ]);
    setLocalArtQueueCache(companyId, next);
  }

  const client = getSuperdb();
  if (!client || !companyId) {
    return { success: true, item: normalizedItem };
  }

  try {
    const payload: Record<string, any> = {
      id: normalizedItem.id,
      company_id: companyId,
      user_id: ownerUserId || companyId,
      cliente: safeCliente,
      cliente_nome: safeCliente,
      servico: safeServico,
      descricao: safeServico,
      observacao: normalizedItem.observacao || "",
      horario_aviso: normalizedItem.horario_aviso,
      status: normalizedItem.status,
      created_by: normalizedItem.created_by || "",
      created_at: normalizedItem.created_at,
      updated_at: normalizedItem.updated_at
    };

    const { error } = await safeTableUpsert(client, "artes_fila", payload);
    if (error) {
      return { success: false, item: normalizedItem, error: error.message || "Erro ao salvar arte no banco." };
    }
    return { success: true, item: normalizedItem };
  } catch (err: any) {
    return { success: false, item: normalizedItem, error: err?.message || "Erro ao salvar arte no banco." };
  }
}

export async function dbUpdateArtQueueItem(
  id: string,
  updates: Partial<Pick<ArtQueueItem, "status" | "horario_aviso" | "observacao" | "cliente" | "servico">>,
  userId?: string
): Promise<{ success: boolean; error?: string }> {
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  const nowIso = new Date().toISOString();

  if (companyId) {
    const existing = getLocalArtQueueCache(companyId);
    const next = sortArtQueueItems(
      existing.map((it) => (it.id === id ? { ...it, ...updates, updated_at: nowIso } : it))
    );
    setLocalArtQueueCache(companyId, next);
  }

  const client = getSuperdb();
  if (!client) return { success: true };
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const payload: Record<string, any> = {
      ...updates,
      updated_at: nowIso
    };
    if (updates.cliente !== undefined) {
      const safeCliente = String(updates.cliente || "").trim() || "Cliente Não Informado";
      payload.cliente = safeCliente;
      payload.cliente_nome = safeCliente;
    }
    if (updates.servico !== undefined) {
      const safeServico = String(updates.servico || "").trim() || "Arte / Serviço";
      payload.servico = safeServico;
      payload.descricao = safeServico;
    }

    let filterByCompany = true;
    let lastError: any = null;
    for (let i = 0; i < 8; i++) {
      const q = client
        .from("artes_fila")
        .update(payload)
        .eq("id", id);
      const res = filterByCompany
        ? await q.eq("company_id", companyId)
        : await q.eq("user_id", ownerUserId);
      if (!res.error) {
        return { success: true };
      }
      lastError = res.error;
      if (filterByCompany && isMissingColumnError(res.error, "company_id")) {
        filterByCompany = false;
        continue;
      }
      const missingCol = extractMissingColFromErr(res.error);
      if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
        delete payload[missingCol];
        continue;
      }
      if (isMissingColumnError(res.error, "updated_at") && Object.prototype.hasOwnProperty.call(payload, "updated_at")) {
        delete payload.updated_at;
        continue;
      }
      break;
    }

    return { success: false, error: lastError?.message || "Erro ao atualizar status da arte." };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao atualizar status da arte." };
  }
}

export async function dbDeleteArtQueueItem(id: string, userId?: string): Promise<{ success: boolean; error?: string }> {
  const companyId = resolveCompanyId(userId);
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  if (companyId) {
    const existing = getLocalArtQueueCache(companyId);
    setLocalArtQueueCache(companyId, existing.filter((it) => it.id !== id));
  }

  const client = getSuperdb();
  if (!client) return { success: true };
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    let { error } = await client
      .from("artes_fila")
      .delete()
      .eq("id", id)
      .eq("company_id", companyId);
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("artes_fila")
        .delete()
        .eq("id", id)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }
    if (error) {
      return { success: false, error: error.message || "Erro ao excluir item da fila de artes." };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir item da fila de artes." };
  }
}

export function parsePriceInput(val: any): number {
  if (typeof val === "number") return isNaN(val) ? 0 : val;
  if (!val) return 0;
  const str = String(val).trim();
  let clean = str.replace(/[^\d.,]/g, "");
  if (clean.includes(",") && clean.includes(".")) {
    const lastComma = clean.lastIndexOf(",");
    const lastDot = clean.lastIndexOf(".");
    if (lastComma > lastDot) {
      clean = clean.replace(/\./g, "").replace(",", ".");
    } else {
      clean = clean.replace(/,/g, "");
    }
  } else if (clean.includes(",")) {
    clean = clean.replace(",", ".");
  }
  const num = parseFloat(clean);
  return isNaN(num) ? 0 : num;
}

// =============================================================================
// MÓDULO DE ORÇAMENTOS E MATERIAIS (m²) - SINCRONIZAÇÃO SQL VIA SUPERDB
// =============================================================================

export interface DbOrcamentoMaterial {
  id: string;
  name: string;
  pricePerM2: number;
}

export interface DbSavedOrcamento {
  id: string;
  clientName: string;
  clientPhone?: string;
  notes?: string;
  origin?: "Nova Venda" | "Orçamentos e Medidas" | string;
  createdAt: string;
  items: any[];
  totalAmount: number;
  cardTotal?: number;
  installments?: number;
  downPayment?: number;
}

function getOrcDownPaymentCacheKey(companyId: string): string {
  return isValidTenantToken(companyId) ? `NUCLEO_ORCAMENTO_DOWN_PAYMENTS_${companyId.trim()}` : "";
}

function readCachedOrcamentoDownPayments(companyId: string): Record<string, number> {
  if (typeof window === "undefined") return {};
  const key = getOrcDownPaymentCacheKey(companyId);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeCachedOrcamentoDownPayment(companyId: string, id: string, amount: number): void {
  if (typeof window === "undefined" || !id) return;
  const key = getOrcDownPaymentCacheKey(companyId);
  if (!key) return;
  try {
    const map = readCachedOrcamentoDownPayments(companyId);
    if (amount > 0) {
      map[id] = amount;
    } else {
      delete map[id];
    }
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

function sanitizeOrcamentoItems(items: any[]): any[] {
  if (!Array.isArray(items)) return [];
  const seenItemIds = new Set<string>();
  return items.map((item, idx) => {
    const safeUrl =
      typeof item?.dataUrl === "string" && item.dataUrl.startsWith("data:image/")
        ? item.dataUrl
        : undefined;
    let safeId = item?.id ? String(item.id) : `orc-item-${idx}`;
    if (seenItemIds.has(safeId)) {
      safeId = `${safeId}-${idx}`;
    }
    seenItemIds.add(safeId);
    return {
      ...item,
      id: safeId,
      dataUrl: safeUrl,
    };
  });
}

function resolveOrcamentoTenantIds(userOrId?: User | string | null): {
  companyId: string;
  ownerUserId: string;
} {
  const companyId = resolveCompanyId(userOrId);
  const ownerUserId = getAuthenticatedOwnerUserId(userOrId) || companyId;
  return { companyId, ownerUserId };
}

export async function dbGetOrcamentos(
  userOrId?: User | string | null
): Promise<{ data: DbSavedOrcamento[]; error?: string }> {
  const client = getSuperdb();
  if (!client) return { data: [], error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { data: [], error: "Empresa não identificada" };
  const allowedIds = buildTenantAllowedSet(userOrId, [companyId, ownerUserId]);

  try {
    let { data, error } = await client
      .from("orcamentos")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("orcamentos")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
      data = retry.data;
      error = retry.error;
    } else if (!error && Array.isArray(data) && data.length === 0 && ownerUserId && ownerUserId !== companyId) {
      const retryOwner = await client
        .from("orcamentos")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
      if (!retryOwner.error && Array.isArray(retryOwner.data) && retryOwner.data.length > 0) {
        data = retryOwner.data;
      }
    }

    if (error) {
      return {
        data: [],
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao buscar orçamentos"),
      };
    }

    if (Array.isArray(data)) {
      const cachedDeposits = readCachedOrcamentoDownPayments(companyId);
      const mapped: DbSavedOrcamento[] = data
        .filter((row: any) => doesClientRowBelongToTenant(row, allowedIds))
        .map((row: any) => {
          let parsedItems: any[] = [];
          if (Array.isArray(row.items)) {
            parsedItems = row.items;
          } else if (typeof row.items === "string") {
            try {
              const p = JSON.parse(row.items);
              if (Array.isArray(p)) parsedItems = p;
            } catch {}
          }
          const rowId = String(row.id);
          const dbDepositRaw = row.down_payment ?? row.downPayment ?? row.sinal ?? row.entrada;
          const dbDeposit =
            dbDepositRaw !== null && dbDepositRaw !== undefined && Number.isFinite(Number(dbDepositRaw))
              ? Math.max(0, Number(dbDepositRaw))
              : undefined;
          const cachedDeposit =
            dbDeposit === undefined && Number.isFinite(Number(cachedDeposits[rowId]))
              ? Math.max(0, Number(cachedDeposits[rowId]))
              : undefined;
          const resolvedDeposit = dbDeposit !== undefined ? dbDeposit : cachedDeposit;

          const itemOrigin = parsedItems.find((it: any) => it && typeof it.origin === "string" && it.origin.trim())?.origin;
          const resolvedOrigin = String(row.origin || itemOrigin || "Orçamentos e Medidas");

          return {
            id: rowId,
            clientName: String(row.client_name || row.clientName || "Sem identificação"),
            clientPhone: row.client_phone || row.clientPhone || undefined,
            notes: row.notes || undefined,
            origin: resolvedOrigin,
            createdAt: row.created_at || row.createdAt || new Date().toISOString(),
            items: sanitizeOrcamentoItems(parsedItems),
            totalAmount: Number(row.total_amount ?? row.totalAmount ?? 0) || 0,
            cardTotal:
              row.card_total !== null && row.card_total !== undefined
                ? Number(row.card_total)
                : undefined,
            installments:
              row.installments !== null && row.installments !== undefined
                ? Math.max(1, Math.min(12, parseInt(String(row.installments), 10) || 1))
                : undefined,
            downPayment: resolvedDeposit && resolvedDeposit > 0 ? resolvedDeposit : undefined,
          };
        });
      return { data: dedupeById(mapped) };
    }
    return { data: [] };
  } catch (err: any) {
    return { data: [], error: err?.message || "Erro ao carregar orçamentos" };
  }
}

export async function dbSaveOrcamento(
  record: DbSavedOrcamento,
  userOrId?: User | string | null
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  const cleanClientName = String(record.clientName || "").trim();
  if (!cleanClientName) {
    return { success: false, error: "Nome do cliente é obrigatório." };
  }

  const safeTotal = Number.isFinite(Number(record.totalAmount)) ? Math.max(0, Number(record.totalAmount)) : 0;
  const safeCardTotal =
    record.cardTotal !== undefined && Number.isFinite(Number(record.cardTotal))
      ? Math.max(0, Number(record.cardTotal))
      : safeTotal;
  const safeInstallments = Math.max(1, Math.min(12, parseInt(String(record.installments ?? 1), 10) || 1));
  const safeDownPayment =
    record.downPayment !== undefined && Number.isFinite(Number(record.downPayment))
      ? Math.max(0, Number(record.downPayment))
      : 0;

  try {
    const recordId = record.id || `orc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const resolvedOrigin =
      record.origin ||
      (Array.isArray(record.items) && record.items.find((it: any) => it?.origin)?.origin) ||
      "Orçamentos e Medidas";
    const sanitizedItems = sanitizeOrcamentoItems(record.items).map((it, idx) =>
      idx === 0 ? { ...it, origin: resolvedOrigin } : it
    );
    const payload: Record<string, any> = {
      id: recordId,
      user_id: ownerUserId,
      company_id: companyId,
      owner_id: ownerUserId,
      client_name: cleanClientName,
      client_phone: record.clientPhone ? String(record.clientPhone).trim() : null,
      notes: record.notes ? String(record.notes).trim() : null,
      origin: resolvedOrigin,
      items: sanitizedItems,
      total_amount: safeTotal,
      card_total: safeCardTotal,
      installments: safeInstallments,
      down_payment: safeDownPayment,
      created_at: record.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { error } = await upsertWithSchemaFallback(client, "orcamentos", payload);
    if (error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao salvar orçamento no SuperDB"),
      };
    }
    writeCachedOrcamentoDownPayment(companyId, recordId, safeDownPayment);
    broadcastRealtime(companyId, "orcamentos_updated", { id: payload.id });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("orcamentos_updated", { detail: { id: payload.id } }));
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar orçamento" };
  }
}

export async function dbDeleteOrcamento(
  orcamentoId: string,
  userOrId?: User | string | null
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    let deletedRows: Array<{ id: string }> | null = null;
    let error: any = null;

    // 1. Tentativa padrão pelo company_id
    const firstTry = await client
      .from("orcamentos")
      .delete()
      .eq("id", orcamentoId)
      .eq("company_id", companyId)
      .select("id");
    deletedRows = (firstTry.data as Array<{ id: string }> | null) || null;
    error = firstTry.error;

    // 2. Fallback por user_id (caso coluna company_id não exista ou registro legado tenha sido salvo apenas com user_id)
    if (
      (error && isMissingColumnError(error, "company_id")) ||
      (!error && (!deletedRows || deletedRows.length === 0))
    ) {
      if (ownerUserId) {
        const retryOwner = await client
          .from("orcamentos")
          .delete()
          .eq("id", orcamentoId)
          .eq("user_id", ownerUserId)
          .select("id");
        if (!retryOwner.error) {
          deletedRows = (retryOwner.data as Array<{ id: string }> | null) || null;
          error = null;
        } else if (!error) {
          error = retryOwner.error;
        }
      }
    }

    // 3. Fallback extra por owner_id ou companyId como user_id (caso atendente ou registro antigo)
    if (!error && (!deletedRows || deletedRows.length === 0) && ownerUserId && ownerUserId !== companyId) {
      const retryCompanyAsUser = await client
        .from("orcamentos")
        .delete()
        .eq("id", orcamentoId)
        .eq("user_id", companyId)
        .select("id");
      if (!retryCompanyAsUser.error && Array.isArray(retryCompanyAsUser.data) && retryCompanyAsUser.data.length > 0) {
        deletedRows = retryCompanyAsUser.data as Array<{ id: string }>;
      }
    }

    if (!error && (!deletedRows || deletedRows.length === 0) && ownerUserId) {
      const retryOwnerCol = await client
        .from("orcamentos")
        .delete()
        .eq("id", orcamentoId)
        .eq("owner_id", ownerUserId)
        .select("id");
      if (!retryOwnerCol.error && Array.isArray(retryOwnerCol.data) && retryOwnerCol.data.length > 0) {
        deletedRows = retryOwnerCol.data as Array<{ id: string }>;
      }
    }

    if (error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao excluir orçamento"),
      };
    }

    // 4. Confirma se o registro realmente deixou de existir dentro do escopo da empresa
    if (!deletedRows || deletedRows.length === 0) {
      let checkRemaining = await client
        .from("orcamentos")
        .select("id")
        .eq("id", orcamentoId)
        .eq("company_id", companyId)
        .maybeSingle();
      if (checkRemaining.error && isMissingColumnError(checkRemaining.error, "company_id") && ownerUserId) {
        checkRemaining = await client
          .from("orcamentos")
          .select("id")
          .eq("id", orcamentoId)
          .eq("user_id", ownerUserId)
          .maybeSingle();
      }
      if (checkRemaining.data?.id) {
        return {
          success: false,
          error: "O SuperDB não autorizou a exclusão deste orçamento (verifique permissão RLS ou vínculo da empresa).",
        };
      }
    }

    try {
      const cacheKey = getOrcDownPaymentCacheKey(companyId);
      const cached = readCachedOrcamentoDownPayments(companyId);
      if (cacheKey && orcamentoId in cached) {
        delete cached[orcamentoId];
        localStorage.setItem(cacheKey, JSON.stringify(cached));
      }
    } catch {
      // ignore local cache cleanup error
    }

    broadcastRealtime(companyId, "orcamentos_updated", { id: orcamentoId });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("orcamentos_updated", { detail: { id: orcamentoId, deleted: true } }));
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir orçamento" };
  }
}

export async function dbGetOrcamentoMateriais(
  userOrId?: User | string | null
): Promise<{ data: DbOrcamentoMaterial[]; error?: string }> {
  const client = getSuperdb();
  if (!client) return { data: [], error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { data: [], error: "Empresa não identificada" };

  try {
    let { data, error } = await client
      .from("orcamento_materiais")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: true });

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("orcamento_materiais")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: true });
      data = retry.data;
      error = retry.error;
    } else if (!error && Array.isArray(data) && data.length === 0 && ownerUserId && ownerUserId !== companyId) {
      const retryOwner = await client
        .from("orcamento_materiais")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: true });
      if (!retryOwner.error && Array.isArray(retryOwner.data) && retryOwner.data.length > 0) {
        data = retryOwner.data;
      }
    }

    if (error) {
      return {
        data: [],
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao buscar materiais"),
      };
    }

    if (Array.isArray(data)) {
      const allowedIds = buildTenantAllowedSet(userOrId, [companyId, ownerUserId]);
      return {
        data: dedupeById(
          data
            .filter((row: any) => doesClientRowBelongToTenant(row, allowedIds))
            .map((row: any) => ({
              id: String(row.id),
              name: String(row.name || row.nome || ""),
              pricePerM2: Number(row.price_per_m2 ?? row.pricePerM2 ?? 0) || 0,
            }))
        ),
      };
    }
    return { data: [] };
  } catch (err: any) {
    return { data: [], error: err?.message || "Erro ao carregar materiais" };
  }
}

export async function dbSaveOrcamentoMaterial(
  material: DbOrcamentoMaterial,
  userOrId?: User | string | null
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  const cleanName = String(material.name || "").trim();
  const safePrice = Number(material.pricePerM2);
  if (!cleanName || !Number.isFinite(safePrice) || safePrice <= 0) {
    return { success: false, error: "Informe nome e valor por m² válidos." };
  }

  try {
    const payload: Record<string, any> = {
      id: material.id || `mat-${companyId.slice(0, 8)}-${Date.now()}`,
      user_id: ownerUserId,
      company_id: companyId,
      owner_id: ownerUserId,
      name: cleanName,
      price_per_m2: safePrice,
      updated_at: new Date().toISOString(),
    };

    const { error } = await upsertWithSchemaFallback(client, "orcamento_materiais", payload);
    if (error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao salvar material no SuperDB"),
      };
    }
    broadcastRealtime(companyId, "orcamento_materiais_updated", { id: payload.id });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar material" };
  }
}

export async function dbDeleteOrcamentoMaterial(
  materialId: string,
  userOrId?: User | string | null
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    let { error } = await client
      .from("orcamento_materiais")
      .delete()
      .eq("id", materialId)
      .eq("company_id", companyId);

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("orcamento_materiais")
        .delete()
        .eq("id", materialId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }

    if (error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao excluir material"),
      };
    }
    broadcastRealtime(companyId, "orcamento_materiais_updated", { id: materialId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir material" };
  }
}

export async function dbReplaceOrcamentoMateriais(
  materials: DbOrcamentoMaterial[],
  userOrId?: User | string | null
): Promise<{ success: boolean; data?: DbOrcamentoMaterial[]; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    let { error: delErr } = await client
      .from("orcamento_materiais")
      .delete()
      .eq("company_id", companyId);

    if (delErr && isMissingColumnError(delErr, "company_id")) {
      const retry = await client
        .from("orcamento_materiais")
        .delete()
        .eq("user_id", ownerUserId);
      delErr = retry.error;
    }

    if (delErr) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(delErr.message || delErr.details, delErr.status, "Erro ao restaurar materiais"),
      };
    }

    const savedList: DbOrcamentoMaterial[] = [];
    for (const mat of materials) {
      const tenantScopedId = mat.id.startsWith(`${companyId}_`) ? mat.id : `${companyId}_${mat.id}`;
      const res = await dbSaveOrcamentoMaterial(
        { id: tenantScopedId, name: mat.name, pricePerM2: mat.pricePerM2 },
        userOrId
      );
      if (!res.success) {
        return { success: false, error: res.error };
      }
      savedList.push({ id: tenantScopedId, name: mat.name, pricePerM2: mat.pricePerM2 });
    }

    return { success: true, data: savedList };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao restaurar materiais" };
  }
}

const activeOrcamentoMigrations = new Set<string>();

/**
 * Sobe automaticamente para o SuperDB (orcamentos e orcamento_materiais)
 * quaisquer orçamentos ou materiais antigos salvos no localStorage/IndexedDB
 * deste navegador que ainda não existam na nuvem para esta empresa.
 */
export async function dbMigrateLegacyOrcamentosFromBrowser(
  userOrId?: User | string | null
): Promise<{ migratedOrcamentos: number; migratedMateriais: number }> {
  if (typeof window === "undefined") {
    return { migratedOrcamentos: 0, migratedMateriais: 0 };
  }
  const client = getSuperdb();
  if (!client) return { migratedOrcamentos: 0, migratedMateriais: 0 };

  const { companyId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { migratedOrcamentos: 0, migratedMateriais: 0 };

  const migratedFlagKey = `NUCLEO_ORCAMENTO_SQL_MIGRATED_V1_${companyId}`;
  try {
    if (localStorage.getItem(migratedFlagKey) === "1") {
      return { migratedOrcamentos: 0, migratedMateriais: 0 };
    }
  } catch {}

  if (activeOrcamentoMigrations.has(companyId)) {
    return { migratedOrcamentos: 0, migratedMateriais: 0 };
  }
  activeOrcamentoMigrations.add(companyId);

  let migratedOrcamentos = 0;
  let migratedMateriais = 0;
  let hadAnyError = false;

  try {
    // 1. Coletar orçamentos antigos do localStorage e IndexedDB
    const legacyOrcMap = new Map<string, DbSavedOrcamento>();
    const addLegacyOrc = (rawList: any) => {
      if (!Array.isArray(rawList)) return;
      for (const item of rawList) {
        if (!item || typeof item !== "object") continue;
        const id = String(item.id || "").trim();
        const clientName = String(item.clientName || item.client_name || "").trim();
        if (!id || !clientName) continue;
        if (!legacyOrcMap.has(id)) {
          legacyOrcMap.set(id, {
            id,
            clientName,
            clientPhone: item.clientPhone || item.client_phone || undefined,
            notes: item.notes || undefined,
            createdAt: item.createdAt || item.created_at || new Date().toISOString(),
            items: Array.isArray(item.items) ? item.items : [],
            totalAmount: Number(item.totalAmount ?? item.total_amount ?? 0) || 0,
            cardTotal:
              item.cardTotal !== undefined
                ? Number(item.cardTotal)
                : item.card_total !== undefined
                  ? Number(item.card_total)
                  : undefined,
            installments:
              item.installments !== undefined
                ? Math.max(1, Math.min(12, parseInt(String(item.installments), 10) || 1))
                : undefined,
          });
        }
      }
    };

    try {
      const rawLsOrc = localStorage.getItem("NUCLEO_SAVED_ORCAMENTOS_V1");
      if (rawLsOrc) addLegacyOrc(JSON.parse(rawLsOrc));
    } catch {}

    try {
      const { getIndexedDbItem } = await import("./utils/indexedDb");
      const idbOrc = await getIndexedDbItem<any[]>("NUCLEO_SAVED_ORCAMENTOS_V1");
      if (idbOrc) addLegacyOrc(idbOrc);
    } catch {}

    // 2. Coletar materiais antigos do localStorage
    const legacyMatList: DbOrcamentoMaterial[] = [];
    const seenMatNames = new Set<string>();
    const addLegacyMats = (rawList: any) => {
      if (!Array.isArray(rawList)) return;
      for (const m of rawList) {
        if (!m || typeof m !== "object") continue;
        const name = String(m.name || m.nome || "").trim();
        const price = Number(m.pricePerM2 ?? m.price_per_m2 ?? 0);
        if (!name || !Number.isFinite(price) || price <= 0) continue;
        const normName = name.toLowerCase();
        if (seenMatNames.has(normName)) continue;
        seenMatNames.add(normName);
        const rawId = String(m.id || `mat-${normName.replace(/[^a-z0-9]/g, "")}`).trim();
        legacyMatList.push({ id: rawId, name, pricePerM2: price });
      }
    };

    try {
      const rawV2 = localStorage.getItem("NUCLEO_ORCAMENTO_ALL_MATERIALS_V2");
      if (rawV2) addLegacyMats(JSON.parse(rawV2));
      const rawCustom = localStorage.getItem("NUCLEO_CUSTOM_MATERIALS");
      if (rawCustom) addLegacyMats(JSON.parse(rawCustom));
    } catch {}

    // 3. Migrar orçamentos que ainda não estão no SuperDB
    if (legacyOrcMap.size > 0) {
      const remoteOrc = await dbGetOrcamentos(userOrId);
      if (remoteOrc.error) {
        hadAnyError = true;
      } else {
        const existingIds = new Set(remoteOrc.data.map((r) => r.id));
        for (const orc of legacyOrcMap.values()) {
          if (existingIds.has(orc.id)) continue;
          const res = await dbSaveOrcamento(orc, userOrId);
          if (res.success) {
            migratedOrcamentos++;
          } else {
            hadAnyError = true;
          }
        }
      }
    }

    // 4. Migrar materiais que ainda não estão no SuperDB
    if (legacyMatList.length > 0) {
      const remoteMat = await dbGetOrcamentoMateriais(userOrId);
      if (remoteMat.error) {
        hadAnyError = true;
      } else {
        const existingMatIds = new Set(remoteMat.data.map((m) => m.id));
        const existingMatNames = new Set(remoteMat.data.map((m) => m.name.trim().toLowerCase()));
        for (const mat of legacyMatList) {
          const scopedId = mat.id.startsWith(`${companyId}_`) ? mat.id : `${companyId}_${mat.id}`;
          if (existingMatIds.has(mat.id) || existingMatIds.has(scopedId) || existingMatNames.has(mat.name.toLowerCase())) {
            continue;
          }
          const res = await dbSaveOrcamentoMaterial(
            { id: scopedId, name: mat.name, pricePerM2: mat.pricePerM2 },
            userOrId
          );
          if (res.success) {
            migratedMateriais++;
          } else {
            hadAnyError = true;
          }
        }
      }
    }

    // Marca como concluída apenas quando não houve erro de rede/tabela
    if (!hadAnyError) {
      try {
        localStorage.setItem(migratedFlagKey, "1");
      } catch {}
    }

    return { migratedOrcamentos, migratedMateriais };
  } finally {
    activeOrcamentoMigrations.delete(companyId);
  }
}

// ============================================================
// CENTRAL DE NOTIFICAÇÕES E LEMBRETES (TABELA: lembretes)
// ============================================================

export interface SuperDbLembrete {
  id: string;
  company_id?: string;
  user_id?: string;
  owner_id?: string;
  titulo: string;
  data: string; // YYYY-MM-DD
  horario: string; // HH:MM
  repeticao: "unico" | "diario";
  ativo: boolean;
  ultimo_disparo?: string | null;
  created_at?: string;
  updated_at?: string;
}

function mapLembreteRow(row: any): SuperDbLembrete {
  const repRaw = String(row.repeticao || row.repeat || "unico").toLowerCase();
  return {
    id: String(row.id),
    company_id: row.company_id ? String(row.company_id) : undefined,
    user_id: row.user_id ? String(row.user_id) : undefined,
    owner_id: row.owner_id ? String(row.owner_id) : undefined,
    titulo: String(row.titulo || row.title || row.mensagem || "").trim(),
    data: String(row.data || row.date || "").slice(0, 10),
    horario: String(row.horario || row.time || "09:00").slice(0, 5),
    repeticao: repRaw === "diario" || repRaw === "daily" ? "diario" : "unico",
    ativo: row.ativo !== undefined ? Boolean(row.ativo) : true,
    ultimo_disparo: row.ultimo_disparo ? String(row.ultimo_disparo) : null,
    created_at: row.created_at ? String(row.created_at) : undefined,
    updated_at: row.updated_at ? String(row.updated_at) : undefined,
  };
}

export async function dbGetLembretes(
  userOrId?: User | string | null
): Promise<{ data: SuperDbLembrete[]; error?: string; tableMissing?: boolean }> {
  const client = getSuperdb();
  if (!client) return { data: [], error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { data: [], error: "Empresa não identificada" };

  try {
    let { data, error } = await client
      .from("lembretes")
      .select("*")
      .eq("company_id", companyId)
      .order("data", { ascending: true })
      .order("horario", { ascending: true });

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("lembretes")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
      data = retry.data;
      error = retry.error;
    } else if (!error && Array.isArray(data) && data.length === 0 && ownerUserId && ownerUserId !== companyId) {
      const retryOwner = await client
        .from("lembretes")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("data", { ascending: true })
        .order("horario", { ascending: true });
      if (!retryOwner.error && Array.isArray(retryOwner.data) && retryOwner.data.length > 0) {
        data = retryOwner.data;
      }
    }

    if (error) {
      const rawMsg = `${error.message || ""} ${error.details || ""}`.toLowerCase();
      const missing =
        error.code === "42P01" ||
        error.status === 404 ||
        rawMsg.includes("does not exist") ||
        rawMsg.includes("could not find the table") ||
        rawMsg.includes("relation") && rawMsg.includes("lembretes");
      return {
        data: [],
        tableMissing: missing,
        error: missing
          ? "A tabela 'lembretes' ainda não foi criada no SuperDB. Execute o script SQL no painel do banco."
          : sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao buscar lembretes"),
      };
    }

    const allowedIds = buildTenantAllowedSet(userOrId, [companyId, ownerUserId]);
    return {
      data: Array.isArray(data)
        ? dedupeById(data.filter((r: any) => doesClientRowBelongToTenant(r, allowedIds)).map(mapLembreteRow))
        : [],
    };
  } catch (err: any) {
    return { data: [], error: err?.message || "Erro ao carregar lembretes" };
  }
}

export async function dbSaveLembrete(
  lembrete: Omit<SuperDbLembrete, "id"> & { id?: string },
  userOrId?: User | string | null
): Promise<{ success: boolean; data?: SuperDbLembrete; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  const cleanTitulo = String(lembrete.titulo || "").trim();
  if (!cleanTitulo) {
    return { success: false, error: "Informe o título ou mensagem do lembrete." };
  }

  const id =
    lembrete.id ||
    `lemb-${companyId.slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  const payload: Record<string, any> = {
    id,
    company_id: companyId,
    user_id: ownerUserId,
    owner_id: ownerUserId,
    titulo: cleanTitulo,
    data: String(lembrete.data || nowIso.slice(0, 10)).slice(0, 10),
    horario: String(lembrete.horario || "09:00").slice(0, 5),
    repeticao: lembrete.repeticao === "diario" ? "diario" : "unico",
    ativo: lembrete.ativo !== undefined ? Boolean(lembrete.ativo) : true,
    ultimo_disparo: lembrete.ultimo_disparo ?? null,
    updated_at: nowIso,
  };

  try {
    const { error } = await upsertWithSchemaFallback(client, "lembretes", payload);
    if (error) {
      const rawMsg = `${error.message || ""} ${error.details || ""}`.toLowerCase();
      const missing =
        error.code === "42P01" ||
        error.status === 404 ||
        rawMsg.includes("does not exist") ||
        rawMsg.includes("could not find the table");
      return {
        success: false,
        error: missing
          ? "A tabela 'lembretes' ainda não foi criada no SuperDB. Execute o script SQL no painel."
          : sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao salvar lembrete no SuperDB"),
      };
    }

    broadcastRealtime(companyId, "lembretes_updated", { id, action: "save" });
    return { success: true, data: mapLembreteRow(payload) };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar lembrete" };
  }
}

export async function dbToggleLembreteAtivo(
  lembreteId: string,
  ativo: boolean,
  userOrId?: User | string | null
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    let { error } = await client
      .from("lembretes")
      .update({ ativo: Boolean(ativo), updated_at: new Date().toISOString() })
      .eq("id", lembreteId)
      .eq("company_id", companyId);

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("lembretes")
        .update({ ativo: Boolean(ativo), updated_at: new Date().toISOString() })
        .eq("id", lembreteId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }

    if (error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao atualizar lembrete"),
      };
    }

    broadcastRealtime(companyId, "lembretes_updated", { id: lembreteId, ativo, action: "toggle" });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao atualizar lembrete" };
  }
}

export async function dbDeleteLembrete(
  lembreteId: string,
  userOrId?: User | string | null
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const { companyId, ownerUserId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    let { error } = await client
      .from("lembretes")
      .delete()
      .eq("id", lembreteId)
      .eq("company_id", companyId);

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("lembretes")
        .delete()
        .eq("id", lembreteId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }

    if (error) {
      return {
        success: false,
        error: sanitizeApiErrorMessage(error.message || error.details, error.status, "Erro ao excluir lembrete"),
      };
    }

    broadcastRealtime(companyId, "lembretes_updated", { id: lembreteId, action: "delete" });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir lembrete" };
  }
}

export async function dbMarkLembreteDisparado(
  lembreteId: string,
  dateStr: string,
  userOrId?: User | string | null
): Promise<void> {
  const client = getSuperdb();
  if (!client) return;
  const { companyId } = resolveOrcamentoTenantIds(userOrId);
  if (!companyId) return;
  try {
    await client
      .from("lembretes")
      .update({ ultimo_disparo: dateStr, updated_at: new Date().toISOString() })
      .eq("id", lembreteId)
      .eq("company_id", companyId);
  } catch {
    // non-fatal
  }
}

export default superdb;
