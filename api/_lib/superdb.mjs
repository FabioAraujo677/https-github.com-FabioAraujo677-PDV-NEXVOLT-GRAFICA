import crypto from "crypto";

export const DEFAULT_SUPERDB_URL = "https://auth.superdb.com.br";
const FALLBACK_ANON_KEY =
  "eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA";

export const DEFAULT_ATTENDANT_PERMISSIONS = [
  "ver_vendas",
  "registrar_caixa",
  "cadastrar_produtos",
  "ver_relatorios"
];

export const hashPasswordWithScrypt = (plainPassword) => {
  const pwd = String(plainPassword ?? "");
  if (!pwd) return "";
  if (pwd.startsWith("scrypt$")) return pwd;
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(pwd, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
};

export const verifyStoredPassword = (storedPassword, suppliedPassword) => {
  const stored = String(storedPassword ?? "");
  const supplied = String(suppliedPassword ?? "");
  if (!stored || !supplied) return false;
  if (stored.startsWith("scrypt$")) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, hashHex] = parts;
    if (!salt || !hashHex) return false;
    try {
      const computed = crypto.scryptSync(supplied, salt, 64);
      const expected = Buffer.from(hashHex, "hex");
      return computed.length === expected.length && crypto.timingSafeEqual(computed, expected);
    } catch {
      return false;
    }
  }
  const [firstPart] = stored.split("::");
  return firstPart === supplied || stored === supplied;
};

export const sendJson = (res, status, data) => {
  const code = Number(status) || 200;
  if (typeof res.status === "function" && typeof res.json === "function") {
    return res.status(code).json(data);
  }
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  return res.end(JSON.stringify(data));
};

export const sendEmpty = (res, status = 204) => {
  const code = Number(status) || 204;
  if (typeof res.status === "function") {
    return res.status(code).end();
  }
  res.statusCode = code;
  return res.end();
};

export const sendBuffer = (res, status, buf) => {
  const code = Number(status) || 200;
  if (typeof res.status === "function" && typeof res.send === "function") {
    return res.status(code).send(buf);
  }
  res.statusCode = code;
  return res.end(buf);
};

export const cleanEnvValue = (val) => {
  if (!val) return "";
  let s = String(val).trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
};

export const extractProjectFromJwt = (token) => {
  if (!token) return "";
  try {
    const parts = String(token).split(".");
    if (parts.length >= 2) {
      let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const payload = JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));
      if (payload.project_schema) return String(payload.project_schema).replace(/^proj_/, "");
      if (payload.project_id) return String(payload.project_id);
    }
  } catch {}
  return "";
};

export const isValidSuperdbJwt = (token, expectedRole) => {
  const clean = cleanEnvValue(token);
  if (!clean || clean.includes("your_")) return false;
  const parts = clean.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return false;
  try {
    let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const payload = JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));
    const iss = String(payload?.iss || "").toLowerCase();
    const aud = String(payload?.aud || "").toLowerCase();
    const schema = String(payload?.project_schema || "").toLowerCase();
    const isSuperdb = iss.includes("superdb") || aud.includes("superdb") || schema.startsWith("proj_");
    if (!isSuperdb) return false;
    if (expectedRole && payload?.role !== expectedRole) return false;
    return true;
  } catch {
    return false;
  }
};

export const isLegacySupabaseJwt = (token) => {
  const clean = cleanEnvValue(token);
  const parts = clean.split(".");
  if (parts.length !== 3) return false;
  try {
    let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const payload = JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));
    const iss = String(payload?.iss || "").toLowerCase();
    const ref = String(payload?.ref || "").toLowerCase();
    return iss.includes("supabase.co") || (!!ref && !iss.includes("superdb"));
  } catch {
    return false;
  }
};

export const normalizeSuperdbAuthUrl = (raw) => {
  const cleaned = cleanEnvValue(raw).replace(/\/+$/, "");
  if (!cleaned || cleaned.includes("your_") || cleaned.includes("supabase.co")) {
    return DEFAULT_SUPERDB_URL;
  }
  try {
    const parsed = new URL(cleaned.startsWith("http") ? cleaned : `https://${cleaned}`);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "superdb.com.br" ||
      host === "www.superdb.com.br" ||
      host === "api.superdb.com.br" ||
      host === "auth.superdb.com.br"
    ) {
      return DEFAULT_SUPERDB_URL;
    }
    return parsed.origin;
  } catch {
    if (cleaned.includes("superdb.com.br")) return DEFAULT_SUPERDB_URL;
    return cleaned;
  }
};

export const getSuperdbUrl = () => {
  const raw = cleanEnvValue(
    process.env.VITE_SUPERDB_URL ||
      process.env.NEXT_PUBLIC_SUPERDB_URL ||
      process.env.SUPERDB_URL
  );
  return normalizeSuperdbAuthUrl(raw);
};

export const getSuperdbRestUrl = () => {
  const explicit = cleanEnvValue(
    process.env.VITE_SUPERDB_REST_URL ||
      process.env.NEXT_PUBLIC_SUPERDB_REST_URL ||
      process.env.SUPERDB_REST_URL
  ).replace(/\/+$/, "");
  if (explicit) return explicit;
  const authUrl = getSuperdbUrl();
  return authUrl.includes("://auth.") ? authUrl.replace("://auth.", "://api.") : "https://api.superdb.com.br";
};

export const getSuperdbStorageUrl = () => {
  const explicit = cleanEnvValue(
    process.env.VITE_SUPERDB_STORAGE_URL ||
      process.env.NEXT_PUBLIC_SUPERDB_STORAGE_URL ||
      process.env.SUPERDB_STORAGE_URL
  ).replace(/\/+$/, "");
  if (explicit) return explicit;
  const authUrl = getSuperdbUrl();
  return authUrl.includes("://auth.") ? authUrl.replace("://auth.", "://storage.") : "https://storage.superdb.com.br";
};

export const getResolvedSuperdbKey = () => {
  const candidates = [
    process.env.VITE_SUPERDB_ANON_KEY,
    process.env.NEXT_PUBLIC_SUPERDB_ANON_KEY,
    process.env.SUPERDB_ANON_KEY
  ];
  for (const c of candidates) {
    const cleaned = cleanEnvValue(c);
    if (isValidSuperdbJwt(cleaned)) return cleaned;
  }
  return FALLBACK_ANON_KEY;
};

export const getValidServiceRoleKey = () => {
  const superdbService = cleanEnvValue(process.env.SUPERDB_SERVICE_ROLE_KEY);
  if (superdbService && !superdbService.includes("your_") && !isLegacySupabaseJwt(superdbService)) {
    return superdbService;
  }
  const legacyService = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (legacyService && isValidSuperdbJwt(legacyService, "service_role")) {
    return legacyService;
  }
  return "";
};

export const getAdminOrAnonKey = () => {
  return getValidServiceRoleKey() || getResolvedSuperdbKey();
};

export const getSuperdbProject = (key) => {
  return (
    cleanEnvValue(
      process.env.NEXT_PUBLIC_SUPERDB_PROJECT ||
        process.env.VITE_SUPERDB_PROJECT ||
        process.env.SUPERDB_PROJECT
    ) ||
    extractProjectFromJwt(key) ||
    "p_a53c69f4d3"
  );
};

export const getSuperdbSchema = (project) => {
  const proj = project || getSuperdbProject(getResolvedSuperdbKey());
  return proj.startsWith("proj_") ? proj : `proj_${proj}`;
};

export const applySameHostCors = (req, res) => {
  const origin = typeof req.headers?.origin === "string" ? req.headers.origin.trim() : "";
  const reqHost =
    typeof req.headers?.["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"].trim().toLowerCase()
      : typeof req.headers?.host === "string"
        ? req.headers.host.trim().toLowerCase()
        : "";

  if (origin && reqHost) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host.toLowerCase() === reqHost) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Credentials", "true");
      }
    } catch {}
  }

  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH, HEAD");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Origin, X-Requested-With, Content-Type, Accept, Authorization, apikey, X-SuperDB-Project, Accept-Profile, Content-Profile, Prefer, X-Client-Info, x-upsert, Range"
  );

  if ((req.method || "").toUpperCase() === "OPTIONS") {
    sendEmpty(res, 204);
    return true;
  }
  return false;
};

export const readRawBody = async (req) => {
  if (Buffer.isBuffer(req.rawBody)) return req.rawBody;
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === "string") return Buffer.from(req.body, "utf-8");
    if (typeof req.body === "object") {
      return Buffer.from(JSON.stringify(req.body), "utf-8");
    }
  }
  if (!req.readable) return undefined;
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
};

export const parseBodySafe = async (req) => {
  const b = req.body;
  if (b && typeof b === "object" && !Buffer.isBuffer(b)) {
    return b;
  }
  const raw = await readRawBody(req);
  if (!raw || raw.length === 0) return {};
  const str = raw.toString("utf-8").trim();
  if (!str) return {};
  try {
    const parsed = JSON.parse(str);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

export const formatRawMessage = (raw) => {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr) && arr.length > 0 && arr[0]?.message) {
        return arr
          .map((item) => {
            const pathStr = Array.isArray(item?.path) && item.path.length > 0 ? `${item.path.join(".")}: ` : "";
            return `${pathStr}${item?.message || JSON.stringify(item)}`;
          })
          .join("; ");
      }
    } catch {}
  }
  return trimmed;
};

export const extractExactErrorDetails = (payloadOrErr, status, rawTextFallback) => {
  let parsed = payloadOrErr;
  if (typeof payloadOrErr === "string") {
    try {
      parsed = JSON.parse(payloadOrErr);
    } catch {
      parsed = { message: payloadOrErr };
    }
  }

  const code = parsed?.code || parsed?.error?.code || parsed?.cause?.code || undefined;
  const details =
    parsed?.details ||
    parsed?.detail ||
    parsed?.error?.details ||
    parsed?.error?.detail ||
    (parsed?.cause?.message ? String(parsed.cause.message) : undefined);
  const hint = parsed?.hint || parsed?.error?.hint || undefined;

  const rawCandidates = [
    typeof parsed?.error === "string" ? parsed.error : undefined,
    parsed?.error?.message,
    parsed?.error_description,
    parsed?.message,
    parsed?.msg,
    parsed?.detail,
    rawTextFallback
  ];

  let baseMessage = "";
  for (const candidate of rawCandidates) {
    if (typeof candidate === "string" && candidate.trim()) {
      const cleaned =
        candidate.includes("<html") || candidate.includes("<!DOCTYPE")
          ? candidate.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 350)
          : formatRawMessage(candidate);
      if (cleaned) {
        baseMessage = cleaned;
        break;
      }
    }
  }

  if (!baseMessage) {
    baseMessage = status ? `Erro HTTP ${status} no servidor SuperDB.` : "Erro desconhecido no banco de dados SuperDB.";
  }

  const parts = [];
  parts.push(code && !baseMessage.includes(String(code)) ? `[${code}] ${baseMessage}` : baseMessage);
  if (details && typeof details === "string" && !baseMessage.includes(details)) {
    parts.push(`Detalhes: ${details}`);
  }
  if (hint && typeof hint === "string" && !baseMessage.includes(hint)) {
    parts.push(`Dica: ${hint}`);
  }

  return {
    message: parts.join(" — "),
    code: code ? String(code) : undefined,
    details: details ? String(details) : undefined,
    hint: hint ? String(hint) : undefined
  };
};

export const superdbRestRequest = async (opts) => {
  const restUrl = getSuperdbRestUrl();
  const anonKey = getResolvedSuperdbKey();
  const serviceKey = getValidServiceRoleKey();
  const project = getSuperdbProject(anonKey);
  const schema = getSuperdbSchema(project);
  const method = opts.method || "GET";
  const isRead = method === "GET";

  const headers = {
    Accept: opts.acceptSingle ? "application/vnd.pgrst.object+json" : "application/json",
    [isRead ? "Accept-Profile" : "Content-Profile"]: schema,
    apikey: serviceKey || anonKey
  };

  const authToken = serviceKey || opts.token;
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }
  if (!isRead && opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (opts.prefer) {
    headers["Prefer"] = opts.prefer;
  }

  const qs = opts.query ? (opts.query.startsWith("?") ? opts.query : `?${opts.query}`) : "";
  const url = `${restUrl}/${opts.table}${qs}`;

  try {
    const resp = await fetch(url, {
      method,
      headers,
      body: !isRead && opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });

    const text = await resp.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!resp.ok) {
      const errObj = parsed && typeof parsed === "object" ? parsed : { message: text || `HTTP ${resp.status}` };
      return {
        data: null,
        error: {
          message: errObj.message || `HTTP ${resp.status}`,
          code: errObj.code,
          details: errObj.details,
          hint: errObj.hint
        },
        status: resp.status
      };
    }

    return {
      data: parsed,
      error: null,
      status: resp.status
    };
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 502, err?.message);
    return {
      data: null,
      error: { message: extracted.message, code: extracted.code, details: extracted.details },
      status: 502
    };
  }
};

export const normalizePermissionsField = (raw) => {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return [...DEFAULT_ATTENDANT_PERMISSIONS];
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {}
    return s.split(",").map((p) => p.trim()).filter(Boolean);
  }
  return [...DEFAULT_ATTENDANT_PERMISSIONS];
};

export const normalizeLoginToken = (val) =>
  String(val ?? "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^@/, "");

export const isMasterEmailAddress = (email) => {
  const clean = String(email || "").trim().toLowerCase();
  return (
    clean === "vendas.impactodigital2@gmail.com" ||
    clean === "sistemavendaadm@gmail.com" ||
    clean === "sistemadevendaadm@gmail.com"
  );
};

export const safeSyncUserRowWithFetch = async (user, dataPlaneToken) => {
  if (!user?.id) {
    return { ok: false, error: "ID do usuário ausente para gravação no SuperDB.", status: 400 };
  }

  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const cleanId = uuidRegex.test(String(user.id)) ? String(user.id) : crypto.randomUUID();
  const isAttendantUser = user.role === "atendente" || user.role === "seller" || (!!user.owner_id && user.owner_id !== cleanId);
  const finalRole = isAttendantUser ? "atendente" : "admin";
  const finalOwnerId = isAttendantUser ? (user.owner_id || null) : null;
  const finalCompanyId = user.company_id || (isAttendantUser ? (user.owner_id || cleanId) : cleanId);
  const finalIsAdmin = !isAttendantUser;
  const finalStatus = user.status_assinatura || user.status || "trial";
  const nowIso = new Date().toISOString();
  const finalCreatedAt = user.created_at || nowIso;
  const defaultTrialEnd = user.trial_end || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const finalCargo = user.cargo || finalRole;
  const finalName = user.name || (finalIsAdmin ? "Administrador" : "Atendente");
  const finalUsername = user.username || null;

  const isMissingColumnOnly = (errObj, tableName) => {
    const errMsg = String(errObj?.message || "");
    const code = String(errObj?.code || "");
    const colMatch =
      errMsg.match(new RegExp(`Could not find the '([^']+)' column of '${tableName}' in the schema cache`, "i")) ||
      errMsg.match(new RegExp(`column "([^"]+)" of relation "${tableName}" does not exist`, "i")) ||
      errMsg.match(new RegExp(`column ([^\\s]+) of relation "${tableName}" does not exist`, "i"));
    if (colMatch && colMatch[1]) return colMatch[1].replace(/^["']|["']$/g, "");
    if (code === "PGRST204" || code === "42703") {
      const genericMatch = errMsg.match(/'([^']+)'/) || errMsg.match(/"([^"]+)"/);
      if (genericMatch && genericMatch[1] && genericMatch[1] !== tableName) {
        return genericMatch[1];
      }
    }
    return null;
  };

  const tryTableUpsert = async (tableName, initialPayload) => {
    const payload = { ...initialPayload };
    let lastRes = null;

    for (let retry = 0; retry < 12; retry++) {
      const res = await superdbRestRequest({
        table: tableName,
        method: "POST",
        query: "on_conflict=id",
        body: payload,
        token: dataPlaneToken || null,
        prefer: "resolution=merge-duplicates,return=minimal"
      });

      if (!res.error) {
        return { ok: true };
      }

      lastRes = res;
      const missingCol = isMissingColumnOnly(res.error, tableName);
      if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
        delete payload[missingCol];
        continue;
      }

      const extracted = extractExactErrorDetails(res.error, res.status || 500);
      return {
        ok: false,
        error: extracted.message,
        code: extracted.code,
        details: extracted.details,
        hint: extracted.hint,
        status: res.status >= 400 ? res.status : 500
      };
    }

    const fallbackErr = extractExactErrorDetails(lastRes?.error, lastRes?.status || 500);
    return {
      ok: false,
      error: fallbackErr.message,
      code: fallbackErr.code,
      details: fallbackErr.details,
      hint: fallbackErr.hint,
      status: lastRes?.status && lastRes.status >= 400 ? lastRes.status : 500
    };
  };

  const usersRes = await tryTableUpsert("users", {
    id: cleanId,
    company_id: finalCompanyId,
    owner_id: finalOwnerId,
    user_id: cleanId,
    name: finalName,
    nome: finalName,
    username: finalUsername,
    usuario: finalUsername,
    email: user.email || null,
    password: typeof user.password === "string" ? user.password : "",
    role: finalRole,
    cargo: finalCargo,
    tipo: finalIsAdmin ? "admin" : "atendente",
    is_admin: finalIsAdmin,
    permissions: Array.isArray(user.permissions) && user.permissions.length > 0 ? user.permissions : (isAttendantUser ? ["ver_vendas", "registrar_caixa", "cadastrar_produtos", "ver_clientes"] : []),
    status: user.status || "trial",
    status_sistema: user.status_sistema || "ativo",
    status_assinatura: finalStatus,
    plano: user.plano || "trial",
    trial_end: user.trial_end || defaultTrialEnd,
    data_expiracao: user.data_expiracao || defaultTrialEnd,
    created_at: finalCreatedAt,
    updated_at: nowIso
  });

  const isMissingTableError =
    !usersRes.ok &&
    (usersRes.code === "PGRST205" ||
      usersRes.code === "42P01" ||
      String(usersRes.error || "").toLowerCase().includes("does not exist") ||
      String(usersRes.error || "").toLowerCase().includes("could not find the table"));

  let usuariosRes = { ok: false, error: undefined, code: undefined, details: undefined, hint: undefined, status: 500 };
  try {
    usuariosRes = await tryTableUpsert("usuarios", {
      id: cleanId,
      company_id: finalCompanyId,
      usuario_principal_id: finalOwnerId,
      empresa_id: finalCompanyId,
      owner_id: finalOwnerId,
      user_id: cleanId,
      nome_completo: finalName,
      nome: finalName,
      name: finalName,
      login: finalUsername,
      username: finalUsername,
      usuario: finalUsername,
      email: user.email || null,
      senha_hash: typeof user.password === "string" ? user.password : "",
      role: finalRole,
      cargo_funcao: finalCargo,
      cargo: finalCargo,
      permissoes: Array.isArray(user.permissions) ? user.permissions : [],
      status: user.status || "trial",
      created_at: finalCreatedAt,
      updated_at: nowIso
    });
  } catch {}

  if (!usersRes.ok) {
    if (isMissingTableError && usuariosRes.ok) {
      // Table 'users' absent, 'usuarios' succeeded cleanly
    } else {
      return usersRes;
    }
  }

  try {
    await tryTableUpsert("profiles", {
      id: cleanId,
      company_id: finalCompanyId,
      user_id: cleanId,
      owner_id: finalOwnerId,
      name: finalName,
      nome: finalName,
      email: user.email || null,
      password: "",
      role: finalRole,
      status: user.status || "trial",
      status_sistema: user.status_sistema || "ativo",
      status_assinatura: finalStatus,
      plano: user.plano || "trial",
      trial_end: user.trial_end || defaultTrialEnd,
      data_expiracao: user.data_expiracao || defaultTrialEnd,
      created_at: finalCreatedAt,
      updated_at: nowIso
    });
  } catch {}

  return { ok: true };
};

export const ensureInitialCompanyProfileWithFetch = async ({ userId, companyId, companyName, dataPlaneToken }) => {
  if (!userId || !companyId) return { ok: false };
  const nowIso = new Date().toISOString();
  const displayName = String(companyName || "Minha Gráfica").trim() || "Minha Gráfica";

  const tryUpsert = async (tableName, initialPayload, conflictCol) => {
    const payload = { ...initialPayload };
    for (let retry = 0; retry < 10; retry++) {
      const res = await superdbRestRequest({
        table: tableName,
        method: "POST",
        query: `on_conflict=${conflictCol}`,
        body: payload,
        token: dataPlaneToken || null,
        prefer: "resolution=merge-duplicates,return=minimal"
      });
      if (!res.error) return { ok: true };
      const errMsg = String(res.error?.message || "");
      const code = String(res.error?.code || "");
      const colMatch =
        errMsg.match(new RegExp(`Could not find the '([^']+)' column of '${tableName}' in the schema cache`, "i")) ||
        errMsg.match(new RegExp(`column "([^"]+)" of relation "${tableName}" does not exist`, "i")) ||
        errMsg.match(/Could not find the '([^']+)' column/i);
      const missingCol = colMatch?.[1]?.replace(/^["']|["']$/g, "");
      if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
        delete payload[missingCol];
        continue;
      }
      if ((code === "PGRST204" || code === "42703") && errMsg) {
        const generic = errMsg.match(/'([^']+)'/) || errMsg.match(/"([^"]+)"/);
        const col = generic?.[1];
        if (col && col !== tableName && Object.prototype.hasOwnProperty.call(payload, col)) {
          delete payload[col];
          continue;
        }
      }
      return { ok: false, error: errMsg };
    }
    return { ok: false };
  };

  try {
    const existing = await superdbRestRequest({
      table: "company_profile",
      method: "GET",
      query: `company_id=eq.${encodeURIComponent(companyId)}&select=id,company_id&limit=1`,
      token: dataPlaneToken || null
    });
    if (!Array.isArray(existing.data) || existing.data.length === 0) {
      await tryUpsert(
        "company_profile",
        {
          id: companyId,
          company_id: companyId,
          user_id: userId,
          name: displayName,
          nome: displayName,
          trading_name: displayName,
          nome_fantasia: displayName,
          updated_at: nowIso,
          created_at: nowIso
        },
        "id"
      );
    }
  } catch {}

  try {
    await tryUpsert(
      "empresa_config",
      {
        user_id: userId,
        company_id: companyId,
        nome: displayName,
        trading_name: displayName,
        updated_at: nowIso
      },
      "user_id"
    );
  } catch {}

  return { ok: true };
};

export const enrichAuthUserFromDbWithFetch = async (authUser, dataPlaneToken) => {
  const emailStr = String(authUser?.email || "");
  const name = authUser?.user_metadata?.name || authUser?.user_metadata?.fullName || emailStr.split("@")[0] || "Usuário";
  const username = authUser?.user_metadata?.username || emailStr.split("@")[0] || "usuario";

  let realOwnerId = null;
  let realCompanyId = authUser?.user_metadata?.company_id || authUser.id;
  let existingRole = authUser?.user_metadata?.role || "admin";
  let existingCargo = existingRole;
  let existingStatus = "trial";
  let existingStatusSistema = "ativo";
  let existingCreatedAt = authUser.created_at || new Date().toISOString();
  let existingIsAdmin = true;
  let dbUser = null;

  try {
    const tablesToCheck = ["users", "usuarios", "atendentes", "sub_usuarios"];
    for (const tbl of tablesToCheck) {
      const byId = await superdbRestRequest({
        table: tbl,
        method: "GET",
        query: `id=eq.${encodeURIComponent(authUser.id)}&select=*&limit=1`,
        token: dataPlaneToken || null
      });

      if (Array.isArray(byId.data) && byId.data[0]) {
        dbUser = byId.data[0];
        break;
      }

      if (emailStr) {
        const byEmail = await superdbRestRequest({
          table: tbl,
          method: "GET",
          query: `email=eq.${encodeURIComponent(emailStr.toLowerCase())}&select=*&limit=1`,
          token: dataPlaneToken || null
        });
        if (Array.isArray(byEmail.data) && byEmail.data[0]) {
          dbUser = byEmail.data[0];
          if (tbl === "users" || tbl === "usuarios") {
            await superdbRestRequest({
              table: tbl,
              method: "PATCH",
              query: `email=eq.${encodeURIComponent(emailStr.toLowerCase())}`,
              body: { id: authUser.id },
              token: dataPlaneToken || null
            }).catch(() => null);
          }
          break;
        }
      }
    }

    if (dbUser) {
      const dbOwner = dbUser.owner_id || dbUser.usuario_principal_id || null;
      const dbRole = String(dbUser.role || dbUser.cargo || dbUser.cargo_funcao || dbUser.tipo || existingRole || "").toLowerCase().trim();
      const isAttendantUser =
        dbRole === "atendente" ||
        dbRole === "seller" ||
        dbRole === "vendedor" ||
        (!!dbOwner && dbOwner !== authUser.id);

      if (isAttendantUser) {
        realOwnerId = dbOwner;
        let resolvedAttendantCompany = dbUser.company_id || dbUser.empresa_id || authUser?.user_metadata?.company_id || null;
        if (!resolvedAttendantCompany && dbOwner) {
          for (const pTbl of ["users", "usuarios"]) {
            try {
              const pRes = await superdbRestRequest({
                table: pTbl,
                method: "GET",
                query: `id=eq.${encodeURIComponent(dbOwner)}&select=id,company_id&limit=1`,
                token: dataPlaneToken || null
              });
              if (Array.isArray(pRes.data) && pRes.data[0]?.company_id) {
                resolvedAttendantCompany = pRes.data[0].company_id;
                break;
              }
            } catch {}
          }
        }
        realCompanyId = resolvedAttendantCompany || dbOwner || authUser.id;
        existingRole = "atendente";
        existingCargo = dbUser.cargo || dbUser.cargo_funcao || "atendente";
        existingIsAdmin = false;
      } else {
        realOwnerId = null;
        realCompanyId = dbUser.company_id || authUser?.user_metadata?.company_id || authUser.id;
        existingRole = "admin";
        existingCargo = dbUser.cargo || "admin";
        existingIsAdmin = true;
      }

      existingStatus = (dbUser.status || dbUser.status_assinatura || "trial").toString().trim();
      existingStatusSistema = (dbUser.status_sistema || dbUser.status || existingStatus || "ativo").toString().trim();
      if (dbUser.created_at) existingCreatedAt = dbUser.created_at;
    }
  } catch (err) {
    console.warn("[API Auth] Warning querying users metadata:", err);
  }

  const isExactMaster = emailStr.toLowerCase().trim() === "vendas.impactodigital2@gmail.com";
  const resolvedPermissions = !isExactMaster && !existingIsAdmin
    ? normalizePermissionsField(dbUser?.permissions ?? dbUser?.permissoes ?? authUser?.user_metadata?.permissions)
    : [];

  return {
    dbUser,
    user: {
      id: authUser.id,
      name: dbUser?.name || dbUser?.nome || dbUser?.nome_completo || name,
      username: dbUser?.username || dbUser?.usuario || dbUser?.login || username,
      email: emailStr,
      password: "",
      owner_id: isExactMaster ? authUser.id : realOwnerId,
      company_id: isExactMaster ? authUser.id : realCompanyId,
      role: isExactMaster ? "master" : existingRole,
      cargo: isExactMaster ? "master" : existingCargo,
      permissions: resolvedPermissions,
      status: isExactMaster ? "ativo" : existingStatus,
      status_assinatura: isExactMaster ? "ativo" : dbUser?.status_assinatura || existingStatus,
      status_sistema: isExactMaster ? "ativo" : existingStatusSistema,
      created_at: existingCreatedAt,
      is_admin: isExactMaster ? true : existingIsAdmin || isMasterEmailAddress(emailStr)
    }
  };
};

export const findSubOrTableUserWithFetch = async (rawInput, password, options = {}) => {
  const cleanInput = normalizeLoginToken(rawInput);
  if (!cleanInput || !password) return null;

  let matchedAtendente = null;
  let matchedUsuario = null;
  let matchedSubUser = null;
  let matchedMainUser = null;

  try {
    const res = await superdbRestRequest({ table: "atendentes", query: "select=*" });
    const rows = Array.isArray(res.data) ? res.data : [];
    matchedAtendente = rows.find((a) => {
      if (!a || typeof a !== "object") return false;
      const aLogin = normalizeLoginToken(a.login || a.username || "");
      const aEmail = normalizeLoginToken(a.email || "");
      if (aLogin !== cleanInput && aEmail !== cleanInput) return false;
      const storedPass = String(a.senha_hash || a.senha || a.password || "");
      return verifyStoredPassword(storedPass, password);
    });
  } catch {}

  if (!matchedAtendente) {
    try {
      const res = await superdbRestRequest({ table: "usuarios", query: "select=*" });
      const rows = Array.isArray(res.data) ? res.data : [];
      matchedUsuario = rows.find((u) => {
        if (!u || typeof u !== "object") return false;
        const uLogin = normalizeLoginToken(u.login || u.username || u.usuario || "");
        const uEmail = normalizeLoginToken(u.email || "");
        if (uLogin !== cleanInput && uEmail !== cleanInput) return false;
        const storedPass = String(u.senha_hash || u.senha || u.password || "");
        return verifyStoredPassword(storedPass, password);
      });
    } catch {}
  }

  if (!matchedAtendente && !matchedUsuario) {
    try {
      const res = await superdbRestRequest({ table: "sub_usuarios", query: "select=*" });
      const rows = Array.isArray(res.data) ? res.data : [];
      matchedSubUser = rows.find((s) => {
        if (!s || typeof s !== "object") return false;
        const sLogin = normalizeLoginToken(s.login || s.username || "");
        const sEmail = normalizeLoginToken(s.email || "");
        if (sLogin !== cleanInput && sEmail !== cleanInput) return false;
        const storedPass = String(s.senha_hash || s.senha || s.password || "");
        return verifyStoredPassword(storedPass, password);
      });
    } catch {}
  }

  if (options.includeUsersTable && !matchedAtendente && !matchedUsuario && !matchedSubUser) {
    try {
      const res = await superdbRestRequest({ table: "users", query: "select=*" });
      const rows = Array.isArray(res.data) ? res.data : [];
      matchedMainUser = rows.find((u) => {
        if (!u || typeof u !== "object") return false;
        const uUser = normalizeLoginToken(u.username || u.usuario || "");
        const uEmail = normalizeLoginToken(u.email || "");
        if (uUser !== cleanInput && uEmail !== cleanInput) return false;
        const storedPass = String(u.password || u.senha || "");
        return verifyStoredPassword(storedPass, password);
      });
    } catch {}
  }

  const match = matchedAtendente || matchedUsuario || matchedSubUser || matchedMainUser;
  if (!match) return null;

  const rawRoleCandidate = String(
    matchedAtendente?.cargo_funcao ||
      matchedAtendente?.cargo ||
      matchedAtendente?.role ||
      matchedUsuario?.cargo_funcao ||
      matchedUsuario?.cargo ||
      matchedUsuario?.role ||
      matchedSubUser?.cargo_funcao ||
      matchedMainUser?.role ||
      matchedMainUser?.cargo ||
      ""
  )
    .toLowerCase()
    .trim();

  const candidateOwner =
    matchedAtendente?.owner_id ||
    matchedAtendente?.usuario_principal_id ||
    matchedUsuario?.owner_id ||
    matchedUsuario?.usuario_principal_id ||
    matchedSubUser?.owner_id ||
    matchedSubUser?.usuario_principal_id ||
    matchedMainUser?.owner_id ||
    null;

  const isAttendantRecord =
    !!matchedAtendente ||
    !!matchedSubUser ||
    rawRoleCandidate === "atendente" ||
    rawRoleCandidate === "seller" ||
    rawRoleCandidate === "vendedor" ||
    (!!candidateOwner && candidateOwner !== match.id);

  const resolvedOwnerId = isAttendantRecord ? candidateOwner : null;

  let resolvedCompanyId =
    match.company_id ||
    match.empresa_id ||
    (isAttendantRecord ? null : match.id);

  if (!resolvedCompanyId && resolvedOwnerId) {
    for (const pTbl of ["users", "usuarios"]) {
      try {
        const parentRes = await superdbRestRequest({
          table: pTbl,
          query: `id=eq.${encodeURIComponent(resolvedOwnerId)}&select=id,company_id&limit=1`
        });
        if (Array.isArray(parentRes.data) && parentRes.data[0]?.company_id) {
          resolvedCompanyId = parentRes.data[0].company_id;
          break;
        }
      } catch {}
    }
  }

  resolvedCompanyId = resolvedCompanyId || (isAttendantRecord ? (resolvedOwnerId || match.id) : match.id);

  const resolvedRole = isAttendantRecord ? "atendente" : "admin";

  const resolvedName =
    matchedAtendente?.nome_completo ||
    matchedAtendente?.nome ||
    matchedAtendente?.name ||
    matchedUsuario?.nome_completo ||
    matchedUsuario?.nome ||
    matchedUsuario?.name ||
    matchedSubUser?.nome_completo ||
    matchedMainUser?.name ||
    matchedMainUser?.nome ||
    rawInput;

  const resolvedUsername = String(
    matchedAtendente?.login ||
      matchedAtendente?.username ||
      matchedUsuario?.login ||
      matchedUsuario?.username ||
      matchedSubUser?.login ||
      matchedMainUser?.username ||
      matchedMainUser?.usuario ||
      cleanInput
  ).replace(/^@/, "");

  const resolvedEmail =
    matchedAtendente?.email ||
    matchedUsuario?.email ||
    matchedSubUser?.email ||
    matchedMainUser?.email ||
    `${resolvedUsername}@sistema.local`;

  const resolvedPermissions = normalizePermissionsField(
    matchedAtendente?.permissoes ??
      matchedAtendente?.permissions ??
      matchedUsuario?.permissoes ??
      matchedUsuario?.permissions ??
      matchedSubUser?.permissoes ??
      matchedMainUser?.permissions
  );

  return {
    id: match.id || `usr_${Date.now()}`,
    name: resolvedName,
    username: resolvedUsername,
    email: resolvedEmail,
    password: "",
    owner_id: resolvedOwnerId,
    company_id: resolvedCompanyId,
    role: resolvedRole,
    cargo: resolvedRole,
    permissions: isAttendantRecord ? resolvedPermissions : [],
    status: match.status || "ativo",
    status_assinatura: match.status_assinatura || match.status || "ativo",
    status_sistema: match.status_sistema || "ativo",
    is_admin: !isAttendantRecord
  };
};
