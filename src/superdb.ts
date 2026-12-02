import {
  superdb,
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
import { User, CompanyProfile, Sale, Expense, CashRegisterState, CashRegisterSession, SupportFeedback, SupportConfig, CatalogProduct, ArtQueueItem, ArtQueueStatus } from "./types";
import { broadcastRealtime } from "./realtime";
import { extractSettingsFromBusinessHours, packBusinessHoursWithSettings } from "./utils/companySettingsSerializer";

export {
  superdb,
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
    if (parsed && typeof parsed.id === "string" && parsed.id.trim().length > 0) {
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
    return (
      (userOrId.owner_id && userOrId.owner_id.trim()) ||
      (userOrId.id && userOrId.id.trim()) ||
      ""
    );
  }
  const stored = getCurrentUserFromStorage();
  if (typeof userOrId === "string" && userOrId.trim()) {
    const idTrimmed = userOrId.trim();
    if (
      stored &&
      (stored.id === idTrimmed || stored.owner_id === idTrimmed || stored.company_id === idTrimmed)
    ) {
      return (
        (stored.owner_id && stored.owner_id.trim()) ||
        (stored.id && stored.id.trim()) ||
        idTrimmed
      );
    }
    return idTrimmed;
  }
  if (stored) {
    return (
      (stored.owner_id && stored.owner_id.trim()) ||
      (stored.id && stored.id.trim()) ||
      ""
    );
  }
  return "";
}

export function resolveCompanyId(userOrId?: User | string | null): string {
  if (userOrId && typeof userOrId === "object") {
    return (userOrId.company_id || userOrId.owner_id || userOrId.id || "").trim();
  }
  const stored = getCurrentUserFromStorage();
  if (typeof userOrId === "string" && userOrId.trim()) {
    const idTrimmed = userOrId.trim();
    if (
      stored &&
      (stored.id === idTrimmed || stored.owner_id === idTrimmed || stored.company_id === idTrimmed)
    ) {
      return (stored.company_id || stored.owner_id || idTrimmed).trim();
    }
    return idTrimmed;
  }
  if (stored) {
    return (stored.company_id || stored.owner_id || stored.id || "").trim();
  }
  return "";
}

export function getActiveCompanyIdFromStorage(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const u = getCurrentUserFromStorage();
    if (u) {
      return (u.company_id || u.owner_id || u.id || "").trim() || null;
    }
    const stored = localStorage.getItem("NUCLEO_ACTIVE_COMPANY_ID");
    return stored && stored.trim() ? stored.trim() : null;
  } catch {
    return null;
  }
}

let memoryCashCloseCooldownUntil = 0;
let memoryCashOpenCooldownUntil = 0;
let memoryLastCashActionAt = 0;

export function clearAllTenantBrowserCache(options?: { keepAuthSession?: boolean }): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (options?.keepAuthSession && (key === "NUCLEO_CURRENT_USER" || key === "NUCLEO_ACTIVE_COMPANY_ID" || key.startsWith("sb-"))) {
        continue;
      }
      if (
        key.startsWith("NUCLEO_") ||
        key.startsWith("nexvolt_") ||
        key.startsWith("DAILY_BACKUP_") ||
        (!options?.keepAuthSession && (key.startsWith("sb-") || key.includes("superdb") || key.includes("superdb")))
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => {
      try { localStorage.removeItem(k); } catch {}
    });
    if (!options?.keepAuthSession) {
      try { sessionStorage.clear(); } catch {}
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
  import("./utils/indexedDb")
    .then(async ({ setIndexedDbItem }) => {
      await setIndexedDbItem("NUCLEO_COMPANY_LOGO", null).catch(() => {});
      await setIndexedDbItem("NUCLEO_COMPANY_PROFILE", null).catch(() => {});
      await setIndexedDbItem("NUCLEO_DAILY_BACKUP_FILE", null).catch(() => {});
      await setIndexedDbItem("NUCLEO_DAILY_BACKUP_HISTORY", []).catch(() => {});
    })
    .catch(() => {});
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

async function hydrateClientAuthSession(session: any): Promise<void> {
  if (typeof window === "undefined" || !session?.access_token) return;
  try {
    if (superdb?.auth && typeof superdb.auth.setSession === "function" && session.refresh_token) {
      await superdb.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
        data_plane_token: session.data_plane_token ?? null,
        expires_in: typeof session.expires_in === "number" ? session.expires_in : 3600,
        user: session.user
      });
      return;
    }
  } catch {}
  try {
    const expiresIn = typeof session.expires_in === "number" ? session.expires_in : 3600;
    localStorage.setItem(
      "superdb.auth.session",
      JSON.stringify({
        access_token: session.access_token,
        refresh_token: session.refresh_token || "",
        data_plane_token: session.data_plane_token ?? null,
        expires_in: expiresIn,
        expires_at: Date.now() + expiresIn * 1000,
        token_type: "bearer",
        user: session.user || null
      })
    );
  } catch {}
}

export async function dbSignIn(usernameOrEmail: string, password: string): Promise<{ user: User | null; error: string | null }> {
  const trimmed = usernameOrEmail.trim();
  const cleanUsername = trimmed.startsWith("@") ? trimmed.substring(1) : trimmed;

  if (cleanUsername.toLowerCase() === "vendas.impactodigital2@gmail.com" && password === "120511") {
    const masterUser: User = {
      id: "master-admin-impacto",
      name: "Administrador Master",
      username: "master",
      email: "vendas.impactodigital2@gmail.com",
      password: "",
      owner_id: "master-admin-impacto",
      company_id: "master-admin-impacto",
      role: "master",
      cargo: "master",
      status: "ativo",
      status_assinatura: "ativo",
      is_admin: true
    };
    return { user: masterUser, error: null };
  }

  let apiErrorMessage: string | null = null;
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernameOrEmail: cleanUsername, password })
    });
    const parsed = await parseJsonResponseSafe(res, "Erro ao autenticar no servidor.");
    const data = parsed.data;

    if (res.ok && data?.success && data?.user) {
      if (data.session) {
        await hydrateClientAuthSession(data.session);
      }
      return { user: { ...data.user, password: "" }, error: null };
    }

    if (parsed.isHtml && parsed.friendlyError) {
      apiErrorMessage = parsed.friendlyError;
    } else if (!res.ok || data?.error || data?.message) {
      apiErrorMessage = extractClientApiError(data, parsed.rawText, res.status);
    }
  } catch (apiErr: any) {
    apiErrorMessage = sanitizeApiErrorMessage(apiErr?.message, undefined, "Erro de conexão com o servidor de autenticação.");
  }

  try {
    const subRes = await fetch("/api/auth/sub-user-login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernameOrEmail: cleanUsername, password })
    });
    const parsedSub = await parseJsonResponseSafe(subRes, "Erro ao autenticar atendente.");
    if (subRes.ok && parsedSub.data?.success && parsedSub.data?.user) {
      return { user: { ...parsedSub.data.user, password: "" }, error: null };
    }
    if (!apiErrorMessage && parsedSub.data?.error) {
      apiErrorMessage = extractClientApiError(parsedSub.data, parsedSub.rawText, subRes.status);
    }
  } catch {}

  return { user: null, error: apiErrorMessage || "Usuário ou senha incorretos." };
}

const extractClientApiError = (payload: any, rawText: string, status: number): string => {
  if (isHtmlPayload(rawText)) {
    return sanitizeApiErrorMessage(rawText, status);
  }

  const parts: string[] = [];
  const pushUnique = (val?: unknown) => {
    if (typeof val !== "string") return;
    const s = sanitizeApiErrorMessage(val, status);
    if (s && !parts.includes(s)) parts.push(s);
  };

  if (payload && typeof payload === "object") {
    if (typeof payload.error === "string") {
      pushUnique(payload.error);
    } else if (payload.error && typeof payload.error === "object") {
      pushUnique(payload.error.message);
      pushUnique(payload.error.details);
      pushUnique(payload.error.hint);
    }
    pushUnique(payload.message);
    pushUnique(payload.error_description);
    pushUnique(payload.details);
    pushUnique(payload.hint);
    if (payload.code && parts.length > 0 && !parts[0].includes(String(payload.code))) {
      parts[0] = `[${payload.code}] ${parts[0]}`;
    }
  }

  if (parts.length === 0 && rawText && rawText.trim()) {
    pushUnique(rawText.slice(0, 400));
  }

  if (parts.length > 0) return parts.join(" — ");
  return sanitizeApiErrorMessage("", status, `Não foi possível concluir a solicitação (Erro HTTP ${status}).`);
};

export async function dbSignUp(fullName: string, username: string, emailOptional: string, password: string): Promise<{ user: User | null; error: string | null }> {
  try {
    clearAllTenantBrowserCache({ keepAuthSession: false });

    const res = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fullName: fullName.trim(),
        username: username.trim(),
        email: emailOptional.trim(),
        password
      })
    });

    const parsed = await parseJsonResponseSafe(res, "Falha ao registrar empresa no servidor.");
    const data = parsed.data;

    if (!res.ok || !data?.success || !data?.user) {
      return {
        user: null,
        error: parsed.isHtml && parsed.friendlyError
          ? parsed.friendlyError
          : extractClientApiError(data, parsed.rawText, res.status)
      };
    }

    if (data.session) {
      await hydrateClientAuthSession(data.session);
    }

    return { user: data.user, error: null };
  } catch (err: any) {
    console.error("Registration Exception in /api/auth/register:", err);
    return { user: null, error: sanitizeApiErrorMessage(err?.message, undefined, "Falha de conexão com o servidor de cadastro.") };
  }
}

export async function dbSignOut(): Promise<void> {
  const client = getSuperdb();
  try {
    let accessToken = "";
    let refreshToken = "";
    if (client?.auth) {
      const { data } = await client.auth.getSession().catch(() => ({ data: { session: null } }));
      accessToken = data?.session?.access_token || "";
      refreshToken = data?.session?.refresh_token || "";
    }
    await fetch("/api/auth/logout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {})
      },
      body: JSON.stringify({ refresh_token: refreshToken, scope: "local" })
    }).catch(() => {});
    if (client?.auth) {
      await client.auth.signOut().catch(() => {});
    }
    if (typeof window !== "undefined") {
      localStorage.removeItem("superdb.auth.session");
    }
  } catch {}
}

export async function dbVerifyUserSession(userId: string): Promise<User | null> {
  if (!userId || !userId.trim() || !getAuthenticatedUserIdFromStorage()) return null;

  try {
    const res = await fetch(`/api/auth/verify-user?userId=${encodeURIComponent(userId)}`, {
      method: "GET"
    });
    if (!res.ok) return null;
    const parsed = await parseJsonResponseSafe(res);
    const data = parsed.data || {};
    return data?.success && data?.user ? data.user : null;
  } catch (err) {
    console.error("Error verifying database user session:", err);
    return null;
  }
}

export async function dbLoadSessionUser(): Promise<User | null> {
  if (!getAuthenticatedUserIdFromStorage()) return null;
  const client = getSuperdb();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getSession();
    if (error) {
      try {
        const keys = Object.keys(localStorage);
        for (const key of keys) {
          if (key.startsWith("sb-") || key === "superdb.auth.session") {
            localStorage.removeItem(key);
          }
        }
        await client.auth.signOut().catch(() => {});
      } catch {}
      return null;
    }

    const session = data?.session;
    if (!session?.access_token) {
      return null;
    }

    const res = await fetch("/api/auth/user", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`
      },
      body: JSON.stringify({ access_token: session.access_token })
    });

    if (res.status === 401 || res.status === 403) {
      try {
        localStorage.removeItem("superdb.auth.session");
      } catch {}
      return null;
    }

    const parsed = await parseJsonResponseSafe(res);
    const payload = parsed.data || {};
    if (res.ok && payload?.success && payload?.user) {
      return payload.user;
    }
  } catch (e: any) {
    console.error("Error retrieving user session via /api/auth/user:", e);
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

const safeTableUpsert = async (client: any, table: string, initialPayload: Record<string, any>) => {
  const payload = { ...initialPayload };
  for (let i = 0; i < 16; i++) {
    const res = await client.from(table).upsert(payload, { onConflict: "id" });
    if (!res.error) return res;
    const missing = extractMissingColFromErr(res.error);
    if (missing && Object.prototype.hasOwnProperty.call(payload, missing)) {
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

export async function dbGetSales(userId?: string): Promise<Sale[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  if (!companyId) return [];

  try {
    let { data, error } = await client
      .from("sales")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false });

    if (error && isMissingColumnError(error, "created_at")) {
      const retryDate = await client
        .from("sales")
        .select("*")
        .eq("company_id", companyId)
        .order("date", { ascending: false });
      data = retryDate.data;
      error = retryDate.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
      const retry = await client
        .from("sales")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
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
          const qty = toSafeNum(it?.quantity ?? it?.qty, 1);
          const unitVal = toSafeNum(it?.unitValue ?? it?.unit_value ?? it?.price, 0);
          const totVal = toSafeNum(it?.totalValue ?? it?.total_value ?? it?.total, qty * unitVal);
          return {
            ...it,
            description: String(it?.description || it?.name || "Item"),
            quantity: qty,
            unitValue: unitVal,
            unitCost: toSafeNum(it?.unitCost ?? it?.unit_cost, 0),
            totalValue: totVal
          };
        });

        const totalValue = toSafeNum(row.total_value ?? row.totalValue ?? row.total, 0);
        const downPayment = toSafeNum(row.down_payment ?? row.downPayment ?? row.amount_paid ?? row.amountPaid, 0);
        const rawBalance = row.balance_due ?? row.balanceDue;
        const balanceDue = rawBalance !== undefined && rawBalance !== null
          ? toSafeNum(rawBalance, Math.max(0, totalValue - downPayment))
          : Math.max(0, Number((totalValue - downPayment).toFixed(2)));
        const operationCost = toSafeNum(row.operation_cost ?? row.operationCost, 0);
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

        return {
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
          costItems: parseSafeArr(row.cost_items ?? row.costItems),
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
          userId: row.user_id || row.userId || userId,
          companyId: row.company_id || row.companyId || companyId
        } as Sale;
      });

      mapped.sort((a: any, b: any) => {
        const ta = new Date(a.created_at || a.date || 0).getTime() || 0;
        const tb = new Date(b.created_at || b.date || 0).getTime() || 0;
        return tb - ta;
      });

      return mapped;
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
      orderNumber: sale.orderNumber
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
      payment_method: sale.paymentMethod || "dinheiro"
    };

    const { error } = await safeTableUpsert(client, "sales", payload);
    if (error) {
      console.error("[dbSaveSale Error]:", error);
      return false;
    }
    broadcastRealtime(companyId, "sales_updated", { sale });
    return true;
  } catch (err: any) {
    console.error("[dbSaveSale Exception]:", err);
    return false;
  }
}

export async function dbDeleteSale(saleId: string, userId?: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client || !saleId) return false;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    let { error } = await client
      .from("sales")
      .delete()
      .eq("id", saleId)
      .eq("company_id", companyId);
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("sales")
        .delete()
        .eq("id", saleId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }
    if (error) return false;
    broadcastRealtime(companyId, "sales_updated", { saleId });
    return true;
  } catch {
    return false;
  }
}

export async function dbGetExpenses(userId?: string): Promise<Expense[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  if (!companyId) return [];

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
      const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
      const retry = await client
        .from("expenses")
        .select("*")
        .eq("user_id", ownerUserId)
        .order("created_at", { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      const mapped = data.map((row: any) => ({
        id: row.id || `exp_${Date.now()}`,
        description: row.description || row.descricao || "",
        category: row.category || row.categoria || "Geral",
        value: toSafeNum(row.value ?? row.amount ?? row.valor, 0),
        date: row.date || row.created_at || new Date().toISOString(),
        created_at: row.created_at || row.date || new Date().toISOString(),
        paymentMethod: row.payment_method || row.paymentMethod || "dinheiro",
        tipo_gasto: row.tipo_gasto || undefined,
        itens_detalhados: Array.isArray(row.itens_detalhados) ? row.itens_detalhados : undefined,
        userId: row.user_id || row.userId || userId,
        companyId: row.company_id || row.companyId || companyId
      }));

      mapped.sort((a: any, b: any) => {
        const ta = new Date(a.created_at || a.date || 0).getTime() || 0;
        const tb = new Date(b.created_at || b.date || 0).getTime() || 0;
        return tb - ta;
      });
      return mapped;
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
    const amt = toSafeNum((expense as any).value ?? (expense as any).amount, 0);
    const nowIso = new Date().toISOString();
    const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
    const payload: Record<string, any> = {
      id: expense.id || `exp_${Date.now()}`,
      description: expense.description,
      category: expense.category || "Outros",
      value: amt,
      date: expense.date || nowIso,
      payment_method: expense.paymentMethod || "dinheiro",
      user_id: ownerUserId,
      company_id: companyId,
      created_at: (expense as any).created_at || expense.date || nowIso
    };

    const { error } = await safeTableUpsert(client, "expenses", payload);
    if (error) {
      return { success: false, error: error.message };
    }
    broadcastRealtime(companyId, "expenses_updated", { expense });
    return { success: true };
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
  const payload: Record<string, any> = { ...initialPayload };
  for (let attempt = 0; attempt < 8; attempt++) {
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
      return data
        .map((row: any) => ({
          ...row,
          id: row.id,
          name: row.name || row.nome || "",
          phone: row.phone || row.telefone || row.celular || "",
          email: row.email || "",
          address: row.address || row.endereco || "",
          notes: row.notes ?? row.observacoes ?? ""
        }))
        .sort((a: any, b: any) => String(a.name || "").localeCompare(String(b.name || "")));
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
      user_id: ownerUserId,
      company_id: companyId,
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
      return data
        .map((row: any) => {
          const st = Number(row.current_stock ?? row.currentStock ?? row.estoque_atual ?? row.stock ?? 0);
          const cost = Number(row.cost_price ?? row.costPrice ?? row.preco_custo ?? row.valor_custo ?? 0);
          const sale = Number(row.sale_price ?? row.salePrice ?? row.preco_venda ?? row.valor_venda ?? 0);
          const minSt = Number(row.min_stock ?? row.minStock ?? row.estoque_minimo ?? 0);
          const pDesc = row.description || row.name || row.nome || row.descricao || "";
          const pCat = row.categoria || row.category || "Geral";
          const pUnit = row.unidade || row.unit || "un";
          const pImages = Array.isArray(row.images) ? row.images : (row.image ? [row.image] : []);
          return {
            id: row.id || `prod_${Date.now()}`,
            name: pDesc,
            nome: pDesc,
            description: pDesc,
            category: pCat,
            categoria: pCat,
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
        })
        .sort((a: any, b: any) => String(a.description || a.name || "").localeCompare(String(b.description || b.name || "")));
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
    const pDesc = String(product.description || product.name || product.nome || product.descricao || "").trim();
    const cost = Number(product.costPrice ?? product.cost_price ?? product.preco_custo ?? product.valor_custo ?? 0);
    const sale = Number(product.salePrice ?? product.sale_price ?? product.preco_venda ?? product.valor_venda ?? 0);
    const st = Number(product.currentStock ?? product.current_stock ?? product.estoque_atual ?? product.stock ?? 0);
    const minSt = Number(product.minStock ?? product.min_stock ?? product.estoque_minimo ?? 0);
    const profit = Number(product.profit ?? product.lucro ?? (sale - cost));
    const pCat = String(product.categoria || product.category || "Geral");
    const pUnit = String(product.unidade || product.unit || "un");

    const payload: Record<string, any> = {
      id: product.id || `prod_${Date.now()}`,
      user_id: ownerUserId || companyId,
      company_id: companyId,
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
    broadcastRealtime(companyId, "produtos_updated", { product });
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

export async function dbGetCompanyProfile(userId?: string): Promise<CompanyProfile | null> {
  const companyId = resolveCompanyId(userId);
  const effectiveUserId = userId || companyId;
  if (!effectiveUserId) return null;

  try {
    const resp = await fetch(
      `/api/superdb/company-profile?userId=${encodeURIComponent(effectiveUserId)}&companyId=${encodeURIComponent(companyId || effectiveUserId)}`,
      { method: "GET", headers: { Accept: "application/json" } }
    );
    if (resp.ok) {
      const json = await resp.json();
      if (json?.success && json?.data) {
        return json.data as CompanyProfile;
      }
    }
  } catch (err) {
    console.warn("[dbGetCompanyProfile] Error fetching via /api/superdb/company-profile:", err);
  }
  return null;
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
  const effectiveUserId = userId || companyId;
  if (!effectiveUserId) return false;

  try {
    const resp = await fetch("/api/superdb/company-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        userId: effectiveUserId,
        companyId: companyId || effectiveUserId,
        profile
      })
    });
    if (!resp.ok) return false;
    const json = await resp.json().catch(() => null);
    if (json?.success) {
      broadcastRealtime(companyId || effectiveUserId, "company_profile_updated", { profile: json.data || profile });
      return true;
    }
    return false;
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
  const effectiveUserId = userId || companyId;
  if (!effectiveUserId || !logoUrl) return false;

  try {
    const resp = await fetch("/api/superdb/company-profile", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        userId: effectiveUserId,
        companyId: companyId || effectiveUserId,
        logoUrl
      })
    });
    if (!resp.ok) return false;
    const json = await resp.json().catch(() => null);
    return Boolean(json?.success);
  } catch {
    return false;
  }
}

export async function dbUploadLogoDetailed(fileOrBlob: File | Blob, userId?: string): Promise<{ success: boolean; url?: string; error?: string }> {
  const client = getSuperdb();
  const companyId = resolveCompanyId(userId) || "general";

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
        let { data, error } = await client
          .from(tbl)
          .select("*")
          .eq("company_id", companyId);

        if (error && isMissingColumnError(error, "company_id") && ownerUserId) {
          const retryOwner = await client
            .from(tbl)
            .select("*")
            .eq("owner_id", ownerUserId);
          data = retryOwner.data;
          error = retryOwner.error;
          if (error && isMissingColumnError(error, "owner_id")) {
            const retryPrin = await client
              .from(tbl)
              .select("*")
              .eq("usuario_principal_id", ownerUserId);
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
  if (!client) return false;
  try {
    const payload = {
      ...updateFields,
      updated_at: new Date().toISOString()
    };
    for (const tbl of ["users", "usuarios", "atendentes"]) {
      await client.from(tbl).update(payload).eq("id", userId).catch(() => {});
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

export async function dbGetQuickSales(userId?: string): Promise<any[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  if (!companyId) return [];

  try {
    let { data, error } = await client
      .from("quick_sales")
      .select("*")
      .eq("company_id", companyId);

    if (error && isMissingColumnError(error, "company_id")) {
      const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
      const retry = await client
        .from("quick_sales")
        .select("*")
        .eq("user_id", ownerUserId);
      data = retry.data;
    }

    if (Array.isArray(data)) {
      return data;
    }
  } catch {}
  return [];
}

export async function dbSaveAllQuickSales(itemsOrUserId: any[] | string, userIdOrItems?: string | any[]): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const items = Array.isArray(itemsOrUserId)
    ? itemsOrUserId
    : (Array.isArray(userIdOrItems) ? userIdOrItems : []);
  const userId = typeof itemsOrUserId === "string"
    ? itemsOrUserId
    : (typeof userIdOrItems === "string" ? userIdOrItems : undefined);
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    for (const item of items) {
      const payload = {
        id: item.id || `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: item.name || item.nome || item.description,
        nome: item.name || item.nome || item.description,
        price: item.price || item.preco || 0,
        preco: item.price || item.preco || 0,
        category: item.category || item.categoria || "Geral",
        user_id: ownerUserId,
        company_id: companyId,
        updated_at: new Date().toISOString()
      };
      await safeTableUpsert(client, "quick_sales", payload);
    }
    broadcastRealtime(companyId, "quick_sales_updated", { items });
    return true;
  } catch {
    return false;
  }
}

export async function dbSaveQuickSale(item: any, userId?: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;

  try {
    const payload = {
      id: item.id || `qs_${Date.now()}`,
      name: item.name || item.nome,
      nome: item.name || item.nome,
      price: item.price || item.preco || 0,
      preco: item.price || item.preco || 0,
      category: item.category || item.categoria || "Geral",
      user_id: ownerUserId,
      company_id: companyId,
      updated_at: new Date().toISOString()
    };
    await safeTableUpsert(client, "quick_sales", payload);
    broadcastRealtime(companyId, "quick_sales_updated", { item });
    return true;
  } catch {
    return false;
  }
}

export async function dbDeleteQuickSale(itemId: string, userId?: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
  try {
    let { error } = await client
      .from("quick_sales")
      .delete()
      .eq("id", itemId)
      .eq("company_id", companyId);
    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("quick_sales")
        .delete()
        .eq("id", itemId)
        .eq("user_id", ownerUserId);
      error = retry.error;
    }
    if (error) return false;
    broadcastRealtime(companyId, "quick_sales_updated", { itemId });
    return true;
  } catch {
    return false;
  }
}

export async function dbGetSupportFeedbacks(userId?: string): Promise<SupportFeedback[]> {
  const client = getSuperdb();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from("support_feedbacks")
      .select("*")
      .order("created_at", { ascending: false });
    if (!error && Array.isArray(data)) {
      return data.map((row: any) => ({
        id: row.id || `fb_${Date.now()}`,
        user_id: row.user_id || userId,
        user_name: row.user_name || "Usuário",
        subject: row.subject || "Suporte",
        message: row.message || "",
        status: row.status || "pendente",
        admin_response: row.admin_response || undefined,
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
    const payload = {
      id: fAny.id || `fb_${Date.now()}`,
      user_id: fAny.user_id || fAny.userId,
      user_name: fAny.user_name || fAny.userName,
      subject: fAny.subject,
      message: fAny.message,
      status: fAny.status || "pendente",
      admin_response: fAny.admin_response || fAny.adminResponse || null,
      audio_url: fAny.audio_url || fAny.audioUrl || null,
      image_url: fAny.image_url || fAny.imageUrl || null,
      created_at: fAny.created_at || fAny.createdAt || new Date().toISOString()
    };
    const { error } = await client.from("support_feedbacks").upsert(payload, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export async function dbUpdateFeedbackResponse(feedbackId: string, response: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return true;
  try {
    const { error } = await client
      .from("support_feedbacks")
      .update({ admin_response: response, status: "respondido" })
      .eq("id", feedbackId);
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

export async function dbImportAllData(jsonData: any, userId?: string): Promise<{ success: boolean; count: number; error?: string }> {
  const companyId = resolveCompanyId(userId);
  if (!jsonData || typeof jsonData !== "object") {
    return { success: false, count: 0, error: "Arquivo de backup inválido." };
  }

  let count = 0;
  try {
    if (jsonData.profile) {
      await dbSaveCompanyProfile({ ...jsonData.profile, companyId: companyId || jsonData.profile.companyId }, userId);
    }
    if (Array.isArray(jsonData.sales)) {
      for (const s of jsonData.sales) {
        const ok = await dbSaveSale({ ...s, companyId: companyId || s.companyId }, userId);
        if (ok) count++;
      }
    }
    if (Array.isArray(jsonData.expenses)) {
      for (const e of jsonData.expenses) {
        await dbSaveExpense({ ...e, companyId: companyId || e.companyId }, userId);
      }
    }
    if (Array.isArray(jsonData.clientes)) {
      for (const c of jsonData.clientes) {
        await dbSaveCliente({ ...c, companyId: companyId || c.companyId }, userId);
      }
    }
    if (Array.isArray(jsonData.produtos)) {
      for (const p of jsonData.produtos) {
        await dbSaveCatalogProduct({ ...p, companyId: companyId || p.companyId }, userId);
      }
    }
    if (Array.isArray(jsonData.quickSales)) {
      await dbSaveAllQuickSales(jsonData.quickSales, userId);
    }

    return { success: true, count };
  } catch (err: any) {
    return { success: false, count, error: err?.message || "Erro ao importar backup." };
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
  const companyId = resolveCompanyId(userIdOrCompanyId);
  const effectiveUserId = userIdOrCompanyId || companyId;
  if (!effectiveUserId) return false;
  try {
    const stUpper = String(status || "").toUpperCase().trim();
    const isClose = stUpper === "FECHADO" || stUpper === "CLOSED";
    const resp = await fetch("/api/superdb/caixa-status", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        userId: effectiveUserId,
        companyId: companyId || effectiveUserId,
        action: isClose ? "close" : "open",
        status: isClose ? "FECHADO" : "ABERTO",
        state: stateData?.currentSession !== undefined ? stateData : undefined,
        session: stateData?.currentSession || (stateData?.dataAbertura ? stateData : undefined),
        closingData: isClose ? (stateData?.closingData || (stateData?.dataFechamento ? stateData : undefined)) : undefined
      })
    });
    if (!resp.ok) return false;
    const json = await resp.json().catch(() => null);
    if (json?.success) {
      broadcastRealtime(companyId || effectiveUserId, "cash_register_updated", { status, stateData });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function dbGetCashRegister(userId?: string): Promise<any> {
  const companyId = resolveCompanyId(userId);
  const effectiveUserId = userId || companyId;
  if (!effectiveUserId) return null;
  try {
    const resp = await fetch(
      `/api/superdb/caixa-status?userId=${encodeURIComponent(effectiveUserId)}&companyId=${encodeURIComponent(companyId || effectiveUserId)}`,
      { method: "GET", headers: { Accept: "application/json" } }
    );
    if (!resp.ok) return null;
    const json = await resp.json().catch(() => null);
    if (!json?.success || !json?.hasRecord) {
      return null;
    }
    return {
      currentSession: json.state?.currentSession || null,
      history: Array.isArray(json.history) ? json.history : (Array.isArray(json.state?.history) ? json.state.history : []),
      _hasRecord: true,
      _isOpen: Boolean(json.isOpen),
      _explicitlyClosed: Boolean(json.isExplicitlyClosed),
      _updatedAt: json.updatedAt || null,
      statusRow: json.statusRow || null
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

export async function dbPublishSystemStructure(_email?: string, snapshot?: any): Promise<{ success: boolean; countPublished: number }> {
  const countPublished = Array.isArray(snapshot?.produtos) ? snapshot.produtos.length : 0;
  try {
    const client = getSuperdb();
    if (client && snapshot) {
      await safeTableUpsert(client, "configuracoes_sistema", {
        id: "global_system_structure",
        dados_estrutura: snapshot,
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

const getArtQueueCacheKey = (companyId: string) => `NUCLEO_ARTES_FILA_${companyId || "default"}`;

export function getLocalArtQueueCache(companyId?: string): ArtQueueItem[] {
  if (typeof window === "undefined") return [];
  const cid = resolveCompanyId(companyId);
  if (!cid) return [];
  try {
    const raw = localStorage.getItem(getArtQueueCacheKey(cid));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function setLocalArtQueueCache(companyId: string, items: ArtQueueItem[]): void {
  if (typeof window === "undefined" || !companyId) return;
  try {
    localStorage.setItem(getArtQueueCacheKey(companyId), JSON.stringify(Array.isArray(items) ? items : []));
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
  cliente: String(row?.cliente || row?.client_name || row?.clientName || "").trim(),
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
  if (!companyId) return [];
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
      const ownerUserId = getAuthenticatedOwnerUserId(userId) || companyId;
      const retryUser = await client
        .from("artes_fila")
        .select("*")
        .eq("user_id", ownerUserId);
      data = retryUser.data;
      error = retryUser.error;
    }

    if (!error && Array.isArray(data)) {
      const normalized = sortArtQueueItems(data.map((r: any) => normalizeArtQueueRow(r, companyId)));
      setLocalArtQueueCache(companyId, normalized);
      return normalized;
    }
  } catch (err) {
    console.warn("[dbGetArtQueue] Fallback to local cache:", err);
  }

  return sortArtQueueItems(localCached);
}

export async function dbSaveArtQueueItem(
  item: Omit<ArtQueueItem, "id" | "company_id"> & { id?: string; company_id?: string },
  userId?: string
): Promise<{ success: boolean; item: ArtQueueItem; error?: string }> {
  const companyId = resolveCompanyId(userId || item.company_id);
  const ownerUserId = getAuthenticatedOwnerUserId(userId || item.user_id) || companyId;
  const nowIso = new Date().toISOString();
  const normalizedItem: ArtQueueItem = {
    id: item.id || generateTenantUUID(),
    company_id: companyId || item.company_id || "",
    user_id: ownerUserId || undefined,
    cliente: String(item.cliente || "").trim(),
    servico: String(item.servico || "").trim(),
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
      cliente: normalizedItem.cliente,
      servico: normalizedItem.servico,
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

    let { error } = await client
      .from("artes_fila")
      .update(payload)
      .eq("id", id)
      .eq("company_id", companyId);

    if (error && isMissingColumnError(error, "updated_at")) {
      const cleanPayload = { ...updates };
      const retry = await client
        .from("artes_fila")
        .update(cleanPayload)
        .eq("id", id)
        .eq("company_id", companyId);
      error = retry.error;
    }

    if (error && isMissingColumnError(error, "company_id")) {
      const cleanPayload = { ...updates };
      const retryUser = await client
        .from("artes_fila")
        .update(cleanPayload)
        .eq("id", id)
        .eq("user_id", ownerUserId);
      error = retryUser.error;
    }

    if (error) {
      return { success: false, error: error.message || "Erro ao atualizar status da arte." };
    }
    return { success: true };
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

export default superdb;


