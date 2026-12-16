import {
  applySameHostCors,
  extractExactErrorDetails,
  getAdminOrAnonKey,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbRestUrl,
  getSuperdbStorageUrl,
  getSuperdbUrl,
  getValidServiceRoleKey,
  readRawBody,
  sendBuffer,
  sendEmpty,
  sendJson
} from "../_lib/superdb.mjs";
import { handleCaixaStatusRoute, handleCompanyProfileRoute } from "./_handlers.mjs";

const buildSubUrl = (req) => {
  const rawUrl = typeof req.url === "string" ? req.url : "/";
  const qIdx = rawUrl.indexOf("?");
  const rawPath = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const rawQuery = qIdx >= 0 ? rawUrl.slice(qIdx) : "";

  const subpathParam = req.query?.subpath ?? req.query?.path ?? req.query?.["...path"];
  if (subpathParam !== undefined && subpathParam !== null && String(subpathParam).trim() !== "") {
    const cleanSub = Array.isArray(subpathParam)
      ? subpathParam.map(String).join("/")
      : String(subpathParam).replace(/^\/+/, "");
    const params = new URLSearchParams(rawQuery.startsWith("?") ? rawQuery.slice(1) : rawQuery);
    params.delete("subpath");
    params.delete("path");
    params.delete("...path");
    const cleanQs = params.toString();
    return `/${cleanSub}${cleanQs ? `?${cleanQs}` : ""}`;
  }

  if (rawPath.startsWith("/api/superdb")) {
    const rest = rawPath.slice("/api/superdb".length) || "/";
    return `${rest}${rawQuery}`;
  }

  return `${rawPath}${rawQuery}`;
};

const AUTH_LOOKUP_TABLES = new Set(["users", "usuarios", "atendentes", "sub_usuarios", "profiles"]);

const stripSensitiveAuthPayload = (value) => {
  if (Array.isArray(value)) {
    return value.map(stripSensitiveAuthPayload);
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const lower = k.toLowerCase();
      if (lower === "password" || lower === "senha" || lower === "senha_hash" || lower === "password_hash") {
        continue;
      }
      out[k] = v;
    }
    return out;
  }
  return value;
};

export default async function handler(req, res) {
  if (applySameHostCors(req, res)) return;

  try {
    const subUrl = buildSubUrl(req);
    if (subUrl === "/caixa-status" || subUrl.startsWith("/caixa-status?") || subUrl.startsWith("/caixa-status/")) {
      return await handleCaixaStatusRoute(req, res);
    }
    if (subUrl === "/company-profile" || subUrl.startsWith("/company-profile?") || subUrl.startsWith("/company-profile/")) {
      return await handleCompanyProfileRoute(req, res);
    }

    let upstreamBase = "";
    let upstreamPath = subUrl;

    if (subUrl === "/auth" || subUrl.startsWith("/auth/") || subUrl.startsWith("/auth?")) {
      upstreamBase = getSuperdbUrl();
      upstreamPath = subUrl.slice("/auth".length) || "/";
    } else if (subUrl === "/rest" || subUrl.startsWith("/rest/") || subUrl.startsWith("/rest?")) {
      upstreamBase = getSuperdbRestUrl();
      upstreamPath = subUrl.slice("/rest".length) || "/";
    } else if (subUrl === "/storage" || subUrl.startsWith("/storage/") || subUrl.startsWith("/storage?")) {
      upstreamBase = getSuperdbStorageUrl();
      upstreamPath = subUrl.slice("/storage".length) || "/";
    } else {
      return sendJson(res, 404, {
        error: "SuperDB proxy target not found.",
        message: "SuperDB proxy target not found."
      });
    }

    const targetUrl = `${upstreamBase}${upstreamPath.startsWith("/") ? upstreamPath : `/${upstreamPath}`}`;
    const method = (req.method || "GET").toUpperCase();
    const anonKey = getResolvedSuperdbKey();
    const serviceKey = getValidServiceRoleKey();
    const adminOrAnonKey = getAdminOrAnonKey();
    const project = getSuperdbProject(anonKey);

    const forwardHeaders = {};
    const allowedHeaders = [
      "authorization",
      "apikey",
      "x-superdb-project",
      "accept-profile",
      "content-profile",
      "prefer",
      "accept",
      "content-type",
      "x-client-info",
      "x-upsert",
      "range"
    ];

    for (const hName of allowedHeaders) {
      const val = req.headers?.[hName];
      if (typeof val === "string" && val.trim() !== "") {
        forwardHeaders[hName] = val;
      }
    }

    const isRestRequest = upstreamBase === getSuperdbRestUrl();
    const schema = project ? `proj_${project}`.replace(/^proj_proj_/, "proj_") : "";

    if (!upstreamBase || !anonKey) {
      return sendJson(res, 503, { error: "Configuração do SuperDB ausente no servidor." });
    }

    if (isRestRequest && schema) {
      forwardHeaders["accept-profile"] = schema;
      forwardHeaders["content-profile"] = schema;
    }

    const rawAccept = String(forwardHeaders["accept"] || req.headers?.["accept"] || "").trim();
    const isSingleObjectRequest = rawAccept.toLowerCase().includes("application/vnd.pgrst.object+json");
    if (isRestRequest) {
      forwardHeaders["accept"] = isSingleObjectRequest ? rawAccept : "application/json";
    }

    const restTable = isRestRequest
      ? upstreamPath.split("?")[0].replace(/^\/+/, "").split("/")[0].toLowerCase()
      : "";
    const clientAuthToken = String(forwardHeaders["authorization"] || "").replace(/^Bearer\s+/i, "").trim();
    const hasUserSessionToken = !!clientAuthToken && clientAuthToken !== anonKey;

    if (serviceKey && restTable && AUTH_LOOKUP_TABLES.has(restTable) && !hasUserSessionToken) {
      forwardHeaders["apikey"] = serviceKey;
      forwardHeaders["authorization"] = `Bearer ${serviceKey}`;
    } else if (!forwardHeaders["apikey"] && adminOrAnonKey) {
      forwardHeaders["apikey"] = adminOrAnonKey;
    }
    if (upstreamBase === getSuperdbUrl() && !forwardHeaders["x-superdb-project"] && project) {
      forwardHeaders["x-superdb-project"] = project;
    }

    let bodyToSend;
    if (method !== "GET" && method !== "HEAD") {
      bodyToSend = await readRawBody(req);
    }

    const upstreamRes = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: bodyToSend ? new Uint8Array(bodyToSend) : undefined
    });

    const contentType = upstreamRes.headers.get("content-type");
    const contentRange = upstreamRes.headers.get("content-range");
    if (contentType) res.setHeader("Content-Type", contentType);
    if (contentRange) res.setHeader("Content-Range", contentRange);

    if (upstreamRes.status === 204 || upstreamRes.status === 304 || method === "HEAD") {
      return sendEmpty(res, upstreamRes.status);
    }

    const buf = Buffer.from(await upstreamRes.arrayBuffer());

    if (isRestRequest && upstreamRes.status === 406) {
      const rawText = buf.toString("utf-8").toLowerCase();
      const isMultipleRowsError =
        rawText.includes("multiple") && !rawText.includes("0 rows") && !rawText.includes("contains 0");
      if (!isMultipleRowsError) {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        return sendJson(res, 200, isSingleObjectRequest ? null : []);
      }
    }

    if (upstreamRes.status >= 400) {
      const rawText = buf.toString("utf-8");
      let parsed = null;
      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      const extracted = extractExactErrorDetails(parsed ?? rawText, upstreamRes.status, rawText);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const isAuthObjError = parsed.error && typeof parsed.error === "object";
        return sendJson(res, upstreamRes.status, {
          ...parsed,
          message: parsed.message || extracted.message,
          details: parsed.details ?? extracted.details,
          hint: parsed.hint ?? extracted.hint,
          code: parsed.code ?? extracted.code,
          status: upstreamRes.status,
          error: isAuthObjError
            ? { ...parsed.error, message: parsed.error.message || extracted.message }
            : extracted.message,
          error_message: extracted.message
        });
      }

      return sendJson(res, upstreamRes.status, {
        error: extracted.message,
        message: extracted.message,
        code: extracted.code,
        details: extracted.details,
        hint: extracted.hint,
        status: upstreamRes.status,
        raw: rawText ? rawText.slice(0, 500) : undefined
      });
    }

    if (isRestRequest && restTable && AUTH_LOOKUP_TABLES.has(restTable)) {
      const rawText = buf.toString("utf-8");
      if (rawText.trim()) {
        try {
          const parsed = JSON.parse(rawText);
          return sendJson(res, upstreamRes.status, stripSensitiveAuthPayload(parsed));
        } catch {}
      }
    }

    return sendBuffer(res, upstreamRes.status, buf);
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 502, err?.message);
    console.error("[Vercel /api/superdb Proxy Error]:", extracted.message);
    return sendJson(res, 502, {
      error: extracted.message,
      message: extracted.message,
      code: extracted.code,
      details: extracted.details
    });
  }
}
