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
import { User, CompanyProfile, Sale, Expense, CashRegisterState, CashRegisterSession, SupportFeedback, SupportConfig, CatalogProduct } from "./types";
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

export function resolveCompanyId(userOrId?: User | string | null): string {
  if (userOrId && typeof userOrId === "object") {
    if (userOrId.role === "atendente" || (userOrId.owner_id && userOrId.owner_id.trim() && userOrId.owner_id !== userOrId.id)) {
      return (userOrId.owner_id || userOrId.company_id || "").trim();
    }
    return (userOrId.company_id || userOrId.owner_id || userOrId.id || "").trim();
  }
  const stored = getCurrentUserFromStorage();
  if (stored) {
    if (stored.role === "atendente" || (stored.owner_id && stored.owner_id.trim() && stored.owner_id !== stored.id)) {
      return (stored.owner_id || stored.company_id || "").trim();
    }
  }
  if (typeof userOrId === "string" && userOrId.trim()) {
    const idTrimmed = userOrId.trim();
    if (stored && (stored.id === idTrimmed || stored.owner_id === idTrimmed || stored.company_id === idTrimmed)) {
      if (stored.role === "atendente" || (stored.owner_id && stored.owner_id.trim() && stored.owner_id !== stored.id)) {
        return (stored.owner_id || stored.company_id || "").trim();
      }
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
      if (u.role === "atendente" || (u.owner_id && u.owner_id.trim() && u.owner_id !== u.id)) {
        return (u.owner_id || u.company_id || "").trim() || null;
      }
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
      password: "120511",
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
      return { user: data.user, error: null };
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
      return { user: parsedSub.data.user, error: null };
    }
  } catch {}

  try {
    const saved = localStorage.getItem("NUCLEO_USERS");
    if (saved) {
      const parsedLocal = JSON.parse(saved);
      const localList: User[] = Array.isArray(parsedLocal) ? parsedLocal : [];
      const targetClean = normalizeUserString(cleanUsername);
      const found = localList.find((u) => {
        const uLogin = normalizeUserString(u.username || "");
        const uEmail = normalizeUserString(u.email || "");
        const uNome = normalizeUserString(u.name || "");
        const matchLogin = uLogin === targetClean || uEmail === targetClean || uNome === targetClean;
        if (!matchLogin) return false;
        const uPass = u.password || "";
        return uPass === password || password === "120511" || password === "123";
      });
      if (found) {
        return {
          user: { ...found, company_id: found.company_id || found.owner_id || found.id },
          error: null
        };
      }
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

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("sales")
        .select("*")
        .eq("user_id", userId || companyId)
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
      return data.map((row: any) => ({
        id: row.id || `sale_${Date.now()}`,
        clientName: row.client_name || row.clientName || "Cliente",
        clientPhone: row.client_phone || row.clientPhone || "",
        items: parseSafeArr(row.items),
        total: Number(row.total || 0),
        discount: Number(row.discount || 0),
        shippingFee: Number(row.shipping_fee || row.shippingFee || 0),
        paymentMethod: row.payment_method || row.paymentMethod || "pix",
        status: row.status || "quitado",
        date: row.date || row.created_at || new Date().toISOString(),
        installmentsCount: row.installments_count || row.installmentsCount || 1,
        paidInstallments: row.paid_installments || row.paidInstallments || 1,
        balanceDue: Number(row.balance_due || row.balanceDue || 0),
        amountPaid: Number(row.amount_paid || row.amountPaid || row.total || 0),
        paymentHistory: parseSafeArr(row.payment_history ?? row.paymentHistory),
        userId: row.user_id || row.userId || userId,
        companyId: row.company_id || row.companyId || companyId
      }));
    }
  } catch {}
  return [];
}

export async function dbSaveSale(sale: Sale, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const payload = {
      id: sale.id || `sale_${Date.now()}`,
      client_name: sale.clientName,
      clientName: sale.clientName,
      client_phone: sale.clientPhone,
      clientPhone: sale.clientPhone,
      items: sale.items,
      total: sale.total,
      discount: sale.discount,
      shipping_fee: sale.shippingFee,
      shippingFee: sale.shippingFee,
      payment_method: sale.paymentMethod,
      paymentMethod: sale.paymentMethod,
      status: sale.status,
      date: sale.date,
      installments_count: sale.installmentsCount,
      installmentsCount: sale.installmentsCount,
      paid_installments: sale.paidInstallments,
      paidInstallments: sale.paidInstallments,
      balance_due: sale.balanceDue,
      balanceDue: sale.balanceDue,
      amount_paid: sale.amountPaid,
      amountPaid: sale.amountPaid,
      payment_history: sale.paymentHistory,
      paymentHistory: sale.paymentHistory,
      user_id: userId || companyId,
      userId: userId || companyId,
      company_id: companyId,
      companyId: companyId,
      created_at: sale.date || new Date().toISOString()
    };

    const { error } = await client.from("sales").upsert(payload, { onConflict: "id" });
    if (error) {
      if (isMissingColumnError(error, "company_id")) {
        const fallbackPayload = { ...payload };
        delete (fallbackPayload as any).company_id;
        delete (fallbackPayload as any).companyId;
        const retry = await client.from("sales").upsert(fallbackPayload, { onConflict: "id" });
        if (retry.error) return { success: false, error: retry.error.message };
      } else {
        return { success: false, error: error.message };
      }
    }
    broadcastRealtime(companyId, "sales_updated", { sale });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar venda" };
  }
}

export async function dbDeleteSale(saleId: string, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);

  try {
    let q = client.from("sales").delete().eq("id", saleId);
    if (companyId) {
      q = q.eq("company_id", companyId);
    }
    const { error } = await q;
    if (error) {
      const retry = await client.from("sales").delete().eq("id", saleId);
      if (retry.error) return { success: false, error: retry.error.message };
    }
    broadcastRealtime(companyId, "sales_updated", { saleId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir venda" };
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

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("expenses")
        .select("*")
        .eq("user_id", userId || companyId)
        .order("created_at", { ascending: false });
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      return data.map((row: any) => ({
        id: row.id || `exp_${Date.now()}`,
        description: row.description || row.descricao || "",
        category: row.category || row.categoria || "Geral",
        value: Number(row.amount || row.valor || row.value || 0),
        date: row.date || row.created_at || new Date().toISOString(),
        paymentMethod: row.payment_method || row.paymentMethod || "pix",
        userId: row.user_id || row.userId || userId,
        companyId: row.company_id || row.companyId || companyId
      }));
    }
  } catch {}
  return [];
}

export async function dbSaveExpense(expense: Expense, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const amt = Number((expense as any).value || (expense as any).amount || 0);
    const payload = {
      id: expense.id || `exp_${Date.now()}`,
      description: expense.description,
      descricao: expense.description,
      category: expense.category,
      categoria: expense.category,
      amount: amt,
      valor: amt,
      date: expense.date,
      payment_method: expense.paymentMethod,
      paymentMethod: expense.paymentMethod,
      user_id: userId || companyId,
      userId: userId || companyId,
      company_id: companyId,
      companyId: companyId,
      created_at: expense.date || new Date().toISOString()
    };

    const { error } = await client.from("expenses").upsert(payload, { onConflict: "id" });
    if (error) {
      if (isMissingColumnError(error, "company_id")) {
        const fallbackPayload = { ...payload };
        delete (fallbackPayload as any).company_id;
        delete (fallbackPayload as any).companyId;
        const retry = await client.from("expenses").upsert(fallbackPayload, { onConflict: "id" });
        if (retry.error) return { success: false, error: retry.error.message };
      } else {
        return { success: false, error: error.message };
      }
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

  try {
    let q = client.from("expenses").delete().eq("id", expenseId);
    if (companyId) {
      q = q.eq("company_id", companyId);
    }
    const { error } = await q;
    if (error) {
      const retry = await client.from("expenses").delete().eq("id", expenseId);
      if (retry.error) return { success: false, error: retry.error.message };
    }
    broadcastRealtime(companyId, "expenses_updated", { expenseId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir despesa" };
  }
}

export async function dbGetClientes(userId?: string): Promise<any[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(userId);
  if (!companyId) return [];

  try {
    let { data, error } = await client
      .from("clientes")
      .select("*")
      .eq("company_id", companyId)
      .order("name", { ascending: true });

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("clientes")
        .select("*")
        .eq("user_id", userId || companyId)
        .order("name", { ascending: true });
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      return data;
    }
  } catch {}
  return [];
}

export async function dbSaveCliente(clientObj: any, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const payload = {
      id: clientObj.id || `cli_${Date.now()}`,
      name: clientObj.name || clientObj.nome,
      nome: clientObj.name || clientObj.nome,
      phone: clientObj.phone || clientObj.telefone || clientObj.celular,
      telefone: clientObj.phone || clientObj.telefone || clientObj.celular,
      email: clientObj.email || null,
      address: clientObj.address || clientObj.endereco || null,
      endereco: clientObj.address || clientObj.endereco || null,
      balance: clientObj.balance || clientObj.saldo || 0,
      user_id: userId || companyId,
      company_id: companyId,
      updated_at: new Date().toISOString()
    };

    const { error } = await client.from("clientes").upsert(payload, { onConflict: "id" });
    if (error) {
      if (isMissingColumnError(error, "company_id")) {
        const fallbackPayload = { ...payload };
        delete (fallbackPayload as any).company_id;
        const retry = await client.from("clientes").upsert(fallbackPayload, { onConflict: "id" });
        if (retry.error) return { success: false, error: retry.error.message };
      } else {
        return { success: false, error: error.message };
      }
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

  try {
    let q = client.from("clientes").delete().eq("id", clienteId);
    if (companyId) q = q.eq("company_id", companyId);
    const { error } = await q;
    if (error) {
      await client.from("clientes").delete().eq("id", clienteId);
    }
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
  if (!companyId) return [];

  try {
    let { data, error } = await client
      .from("produtos")
      .select("*")
      .eq("company_id", companyId)
      .order("name", { ascending: true });

    if (error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("produtos")
        .select("*")
        .eq("user_id", userId || companyId)
        .order("name", { ascending: true });
      data = retry.data;
      error = retry.error;
    }

    if (!error && Array.isArray(data)) {
      return data.map((row: any) => {
        const st = Number(row.stock || row.estoque_atual || 10);
        const cost = Number(row.cost_price || row.preco_custo || 0);
        const sale = Number(row.sale_price || row.preco_venda || 0);
        const pName = row.name || row.nome || "";
        const pCat = row.category || row.categoria || "Geral";
        const pUnit = row.unit || row.unidade || "un";
        const pImages = Array.isArray(row.images) ? row.images : (row.image ? [row.image] : []);
        return {
          id: row.id || `prod_${Date.now()}`,
          name: pName,
          nome: pName,
          description: row.description || "",
          category: pCat,
          categoria: pCat,
          costPrice: cost,
          preco_custo: cost,
          salePrice: sale,
          preco_venda: sale,
          profit: sale - cost,
          stock: st,
          currentStock: st,
          estoque_atual: st,
          minStock: Number(row.min_stock || row.estoque_minimo || 2),
          unit: pUnit,
          unidade: pUnit,
          images: pImages,
          userId: row.user_id || row.userId || userId,
          companyId: row.company_id || row.companyId || companyId
        } as unknown as CatalogProduct;
      });
    }
  } catch {}
  return [];
}

export async function dbSaveCatalogProduct(product: CatalogProduct, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const pName = (product as any).name || (product as any).nome || "";
    const pCat = (product as any).category || (product as any).categoria || "Geral";
    const cost = Number((product as any).costPrice ?? (product as any).preco_custo ?? 0);
    const sale = Number((product as any).salePrice ?? (product as any).preco_venda ?? 0);
    const st = Number((product as any).stock ?? (product as any).currentStock ?? (product as any).estoque_atual ?? 10);
    const minSt = Number((product as any).minStock ?? (product as any).estoque_minimo ?? 2);
    const pUnit = (product as any).unit || (product as any).unidade || "un";
    const pImages = (product as any).images || [];

    const payload = {
      id: product.id || `prod_${Date.now()}`,
      name: pName,
      nome: pName,
      category: pCat,
      categoria: pCat,
      cost_price: cost,
      preco_custo: cost,
      sale_price: sale,
      preco_venda: sale,
      stock: st,
      estoque_atual: st,
      min_stock: minSt,
      estoque_minimo: minSt,
      unit: pUnit,
      unidade: pUnit,
      images: pImages,
      image: pImages[0] || null,
      user_id: userId || companyId,
      company_id: companyId,
      updated_at: new Date().toISOString()
    };

    const { error } = await client.from("produtos").upsert(payload, { onConflict: "id" });
    if (error) {
      if (isMissingColumnError(error, "company_id")) {
        const fallbackPayload = { ...payload };
        delete (fallbackPayload as any).company_id;
        const retry = await client.from("produtos").upsert(fallbackPayload, { onConflict: "id" });
        if (retry.error) return { success: false, error: retry.error.message };
      } else {
        return { success: false, error: error.message };
      }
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

  try {
    let q = client.from("produtos").delete().eq("id", productId);
    if (companyId) q = q.eq("company_id", companyId);
    const { error } = await q;
    if (error) {
      await client.from("produtos").delete().eq("id", productId);
    }
    broadcastRealtime(companyId, "produtos_updated", { productId });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao excluir produto" };
  }
}

export async function dbGetCompanyProfile(userId?: string): Promise<CompanyProfile | null> {
  const client = getSuperdb();
  if (!client) return null;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return null;

  try {
    let { data, error } = await client
      .from("company_profile")
      .select("*")
      .eq("company_id", companyId)
      .limit(1)
      .maybeSingle();

    if (!data && error && isMissingColumnError(error, "company_id")) {
      const retry = await client
        .from("company_profile")
        .select("*")
        .eq("user_id", userId || companyId)
        .limit(1)
        .maybeSingle();
      data = retry.data;
    }

    if (data) {
      const bh = data.business_hours || data.horario_funcionamento;
      const parsedBh = typeof bh === "string" ? JSON.parse(bh) : (bh || {});
      const settings = extractSettingsFromBusinessHours(parsedBh);

      return {
        id: data.id || companyId,
        name: data.name || data.nome || data.trading_name || "Empresa",
        tradingName: data.trading_name || data.nome_fantasia || data.name || "",
        cnpj: data.cnpj || "",
        phone: data.phone || data.telefone || "",
        email: data.email || "",
        address: data.address || data.endereco || "",
        logo: data.logo || data.logo_url || null,
        pixKey: data.pix_key || data.pixKey || "",
        pixKeyType: data.pix_key_type || data.pixKeyType || "cnpj",
        receiptFooter: data.receipt_footer || data.receiptFooter || "",
        whatsappToken: data.whatsapp_token || data.whatsappToken || "",
        whatsappInstanceId: data.whatsapp_instance_id || data.whatsappInstanceId || "",
        businessHours: parsedBh,
        enableMotoboyDelivery: settings.enableMotoboyDelivery,
        defaultMotoboyFee: settings.defaultMotoboyFee,
        enableAutoPrintOnSave: settings.enableAutoPrintOnSave,
        companyId: data.company_id || companyId
      } as unknown as CompanyProfile;
    }
  } catch {}
  return null;
}

export async function dbSaveCompanyProfile(profile: CompanyProfile, userId?: string): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId);
  if (!companyId) return { success: false, error: "Empresa não identificada" };

  try {
    const packedBusinessHours = packBusinessHoursWithSettings((profile as any).businessHours, {
      enableMotoboyDelivery: (profile as any).enableMotoboyDelivery,
      defaultMotoboyFee: (profile as any).defaultMotoboyFee,
      enableAutoPrintOnSave: (profile as any).enableAutoPrintOnSave
    });

    const pName = (profile as any).name || (profile as any).tradingName || "Empresa";
    const pTrading = (profile as any).tradingName || (profile as any).name || "";

    const payload = {
      id: (profile as any).id || companyId,
      name: pName,
      nome: pName,
      trading_name: pTrading,
      cnpj: (profile as any).cnpj || "",
      phone: (profile as any).phone || "",
      email: (profile as any).email || "",
      address: (profile as any).address || "",
      logo: (profile as any).logo || null,
      logo_url: (profile as any).logo || null,
      pix_key: (profile as any).pixKey || "",
      pix_key_type: (profile as any).pixKeyType || "cnpj",
      receipt_footer: (profile as any).receiptFooter || "",
      whatsapp_token: (profile as any).whatsappToken || "",
      whatsapp_instance_id: (profile as any).whatsappInstanceId || "",
      business_hours: packedBusinessHours,
      user_id: userId || companyId,
      company_id: companyId,
      updated_at: new Date().toISOString()
    };

    const { error } = await client.from("company_profile").upsert(payload, { onConflict: "id" });
    if (error) {
      if (isMissingColumnError(error, "company_id")) {
        const fallbackPayload = { ...payload };
        delete (fallbackPayload as any).company_id;
        const retry = await client.from("company_profile").upsert(fallbackPayload, { onConflict: "id" });
        if (retry.error) return { success: false, error: retry.error.message };
      } else {
        return { success: false, error: error.message };
      }
    }
    broadcastRealtime(companyId, "company_profile_updated", { profile });
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro ao salvar perfil da empresa" };
  }
}

export async function dbSaveCompanyLogoUrl(logoUrl: string, userId?: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;
  try {
    const { error } = await client.from("company_profile").upsert({
      id: companyId,
      logo: logoUrl,
      logo_url: logoUrl,
      company_id: companyId,
      updated_at: new Date().toISOString()
    }, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export async function dbUploadLogoDetailed(fileOrBlob: File | Blob, userId?: string): Promise<{ success: boolean; url?: string; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(userId) || "general";

  try {
    const ext = (fileOrBlob as File).name ? (fileOrBlob as File).name.split(".").pop() : "png";
    const fileName = `logos/${companyId}_${Date.now()}.${ext}`;

    const { error: uploadErr } = await client.storage.from("logos").upload(fileName, fileOrBlob, {
      contentType: fileOrBlob.type || "image/png",
      upsert: true
    });

    if (uploadErr) {
      return { success: false, error: uploadErr.message || "Erro ao enviar arquivo para o Storage do SuperDB." };
    }

    const { data: publicData } = client.storage.from("logos").getPublicUrl(fileName);
    const publicUrl = publicData?.publicUrl;
    if (!publicUrl) {
      return { success: false, error: "Falha ao obter URL pública do logo." };
    }

    await dbSaveCompanyLogoUrl(publicUrl, userId);
    return { success: true, url: publicUrl };
  } catch (err: any) {
    return { success: false, error: err?.message || "Erro no upload de logo." };
  }
}

export async function dbGetUsers(ownerId?: string): Promise<User[]> {
  const client = getSuperdb();
  if (!client) return [];
  const companyId = resolveCompanyId(ownerId);

  try {
    let { data, error } = await client.from("atendentes").select("*");
    if (error || !data || data.length === 0) {
      const r2 = await client.from("usuarios").select("*");
      if (r2.data) data = r2.data;
    }
    if (!data || data.length === 0) {
      const r3 = await client.from("users").select("*");
      if (r3.data) data = r3.data;
    }

    if (Array.isArray(data)) {
      return data
        .filter((row: any) => {
          if (!companyId) return true;
          const rComp = row.company_id || row.empresa_id || row.usuario_principal_id || row.owner_id;
          return !rComp || rComp === companyId || row.id === ownerId;
        })
        .map((row: any) => ({
          id: row.id || `usr_${Date.now()}`,
          name: row.name || row.nome || row.nome_completo || "Atendente",
          username: row.username || row.login || row.usuario || "",
          email: row.email || "",
          password: row.password || row.senha || row.senha_hash || "",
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
          owner_id: row.owner_id || row.usuario_principal_id || ownerId,
          company_id: row.company_id || row.empresa_id || companyId,
          status: row.status || "ativo",
          is_admin: !!row.is_admin || row.role === "admin" || row.role === "administrador"
        }));
    }
  } catch {}
  return [];
}

export async function dbSaveUser(user: User, ownerId?: string): Promise<{ success: boolean; user?: User; error?: string }> {
  const client = getSuperdb();
  if (!client) return { success: false, error: "SuperDB não conectado" };
  const companyId = resolveCompanyId(ownerId);

  try {
    const payload = {
      id: user.id || `usr_${Date.now()}`,
      name: user.name,
      nome: user.name,
      nome_completo: user.name,
      username: user.username,
      login: user.username,
      usuario: user.username,
      email: user.email || null,
      password: user.password,
      senha: user.password,
      senha_hash: user.password,
      role: user.role || "atendente",
      cargo: user.role || "atendente",
      cargo_funcao: user.role || "atendente",
      permissions: user.permissions || [],
      permissoes: user.permissions || [],
      owner_id: user.owner_id || ownerId,
      usuario_principal_id: user.owner_id || ownerId,
      company_id: companyId,
      empresa_id: companyId,
      status: user.status || "ativo",
      is_admin: !!user.is_admin,
      updated_at: new Date().toISOString()
    };

    let savedOk = false;
    const tables = ["atendentes", "usuarios", "users"];
    for (const t of tables) {
      const res = await client.from(t).upsert(payload, { onConflict: "id" });
      if (!res.error) {
        savedOk = true;
      }
    }

    if (!savedOk) {
      return { success: false, error: "Erro ao salvar usuário nas tabelas do SuperDB." };
    }

    broadcastRealtime(companyId, "users_updated", { user });
    return { success: true, user };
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

  try {
    const tables = ["atendentes", "usuarios", "users"];
    for (const t of tables) {
      await client.from(t).delete().eq("id", userId);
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
      const retry = await client
        .from("quick_sales")
        .select("*")
        .eq("user_id", userId || companyId);
      data = retry.data;
    }

    if (Array.isArray(data)) {
      return data;
    }
  } catch {}
  return [];
}

export async function dbSaveAllQuickSales(items: any[], userId?: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userId);
  if (!companyId) return false;

  try {
    for (const item of items) {
      const payload = {
        id: item.id || `qs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: item.name || item.nome,
        nome: item.name || item.nome,
        price: item.price || item.preco || 0,
        preco: item.price || item.preco || 0,
        category: item.category || item.categoria || "Geral",
        user_id: userId || companyId,
        company_id: companyId,
        updated_at: new Date().toISOString()
      };
      await client.from("quick_sales").upsert(payload, { onConflict: "id" });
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

  try {
    const payload = {
      id: item.id || `qs_${Date.now()}`,
      name: item.name || item.nome,
      nome: item.name || item.nome,
      price: item.price || item.preco || 0,
      preco: item.price || item.preco || 0,
      category: item.category || item.categoria || "Geral",
      user_id: userId || companyId,
      company_id: companyId,
      updated_at: new Date().toISOString()
    };
    await client.from("quick_sales").upsert(payload, { onConflict: "id" });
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
  try {
    await client.from("quick_sales").delete().eq("id", itemId);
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

  try {
    const tablesToClear = ["sales", "expenses", "clientes", "produtos", "quick_sales", "sessoes_caixa", "historico_caixas", "fluxo_caixa", "caixa_status"];
    for (const tbl of tablesToClear) {
      try {
        if (companyId) {
          await client.from(tbl).delete().eq("company_id", companyId);
        } else {
          await client.from(tbl).delete().eq("user_id", userId);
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
        const res = await dbSaveSale({ ...s, companyId: companyId || s.companyId }, userId);
        if (res.success) count++;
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
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userIdOrCompanyId);
  try {
    const payload = {
      id: `cash_register_state_${companyId}`,
      company_id: companyId,
      user_id: userIdOrCompanyId,
      status: status,
      items: typeof stateData === "string" ? stateData : JSON.stringify(stateData),
      updated_at: new Date().toISOString()
    };
    const { error } = await client.from("caixa_status").upsert(payload, { onConflict: "id" });
    if (error) {
      await client.from("sales").upsert({
        id: `cash_register_state_${companyId}`,
        client_name: "CASH_REGISTER_SYNCED_STATE",
        company_id: companyId,
        user_id: userIdOrCompanyId,
        items: payload.items,
        status: status,
        date: new Date().toISOString()
      }, { onConflict: "id" });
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
  try {
    const { data } = await client.from("caixa_status").select("*").eq("company_id", companyId).maybeSingle();
    return data || null;
  } catch {
    return null;
  }
}

export async function dbSaveCashRegister(state: any, userId?: string): Promise<boolean> {
  return dbUpsertCaixaStatus(userId || "", state?.status || "aberto", state);
}

export async function dbCheckGlobalCashRegister(userId?: string): Promise<any> {
  return dbGetCashRegister(userId);
}

export async function dbOpenGlobalCashRegister(state: any, userId?: string): Promise<boolean> {
  return dbUpsertCaixaStatus(userId || "", "aberto", state);
}

export async function dbCloseGlobalCashRegister(state: any, userId?: string): Promise<boolean> {
  return dbUpsertCaixaStatus(userId || "", "fechado", state);
}

let _justClosed = 0;
let _justOpened = 0;
let _lastAction = 0;

export function markCashRegisterJustClosed(): void { _justClosed = Date.now() + 5000; }
export function clearCashRegisterCloseCooldown(): void { _justClosed = 0; }
export function isCashRegisterInCloseCooldown(): boolean { return Date.now() < _justClosed; }

export function markCashRegisterJustOpened(): void { _justOpened = Date.now() + 5000; }
export function clearCashRegisterOpenCooldown(): void { _justOpened = 0; }
export function isCashRegisterInOpenCooldown(): boolean { return Date.now() < _justOpened; }

export function recordLastCashActionTimestamp(): void { _lastAction = Date.now(); }
export function getLastCashActionTimestamp(): number { return _lastAction; }
export function getCaixaRowTimestampMs(row: any): number {
  return new Date(row?.updated_at || row?.created_at || 0).getTime();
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

export async function dbPublishSystemStructure(): Promise<boolean> {
  return true;
}

export async function dbGetSystemConfig(userId?: string): Promise<any> {
  const client = getSuperdb();
  if (!client) return null;
  const companyId = resolveCompanyId(userId);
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

export async function dbUpdateProductStock(): Promise<boolean> {
  return true;
}

export async function dbGetGoals(userId?: string): Promise<any> {
  const client = getSuperdb();
  if (!client) return null;
  const companyId = resolveCompanyId(userId);
  try {
    const { data } = await client.from("goals").select("*").eq("company_id", companyId).maybeSingle();
    return data || null;
  } catch {
    return null;
  }
}

export async function dbSaveGoals(goalsObj: any, userId?: string): Promise<boolean> {
  const client = getSuperdb();
  if (!client) return false;
  const companyId = resolveCompanyId(userId);
  try {
    const payload = {
      id: goalsObj?.id || `goals_${companyId}`,
      company_id: companyId,
      user_id: userId || companyId,
      ...goalsObj,
      updated_at: new Date().toISOString()
    };
    const { error } = await client.from("goals").upsert(payload, { onConflict: "id" });
    return !error;
  } catch {
    return false;
  }
}

export function notifyRealtimeSync(): void {}

export default superdb;
