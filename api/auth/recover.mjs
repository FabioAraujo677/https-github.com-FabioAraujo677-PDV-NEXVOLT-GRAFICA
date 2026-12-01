import {
  applySameHostCors,
  extractExactErrorDetails,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  sendJson
} from "../_lib/superdb.mjs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const resolveSafeRedirectTo = (req, candidate) => {
  const reqHost =
    typeof req.headers?.["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"].trim().toLowerCase()
      : typeof req.headers?.host === "string"
        ? req.headers.host.trim().toLowerCase()
        : "";
  const protoHeader = typeof req.headers?.["x-forwarded-proto"] === "string" ? req.headers["x-forwarded-proto"].split(",")[0].trim() : "https";
  const defaultOrigin = reqHost ? `${protoHeader}://${reqHost}` : "";

  if (typeof candidate === "string" && candidate.trim()) {
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        if (!reqHost || parsed.host.toLowerCase() === reqHost) {
          return parsed.origin;
        }
      }
    } catch {}
  }
  return defaultOrigin || undefined;
};

export default async function handler(req, res) {
  if (applySameHostCors(req, res)) return;

  if ((req.method || "").toUpperCase() !== "POST") {
    return sendJson(res, 405, {
      success: false,
      error: "Método não permitido.",
      message: "Método não permitido."
    });
  }

  try {
    const body = await parseBodySafe(req);
    const email = String(body.email || "").trim().toLowerCase();

    if (!email || !EMAIL_REGEX.test(email)) {
      return sendJson(res, 400, {
        success: false,
        error: "Informe um e-mail válido para recuperação de senha.",
        message: "Informe um e-mail válido para recuperação de senha."
      });
    }

    const safeRedirectTo = resolveSafeRedirectTo(req, body.redirect_to || body.redirectTo);
    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);
    const recoverEndpoint = `${getSuperdbUrl()}/auth/v1/recover`;

    const upstreamRes = await fetch(recoverEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        ...(project ? { "X-SuperDB-Project": project } : {})
      },
      body: JSON.stringify({
        email,
        ...(safeRedirectTo ? { redirect_to: safeRedirectTo } : {})
      })
    });

    const rawText = await upstreamRes.text();
    let payload = null;
    try {
      payload = rawText ? JSON.parse(rawText) : null;
    } catch {
      payload = null;
    }

    if (!upstreamRes.ok) {
      const extracted = extractExactErrorDetails(payload ?? rawText, upstreamRes.status, rawText);
      console.error(`[Vercel /api/auth/recover] SuperDB HTTP ${upstreamRes.status}:`, extracted.message);
      return sendJson(res, upstreamRes.status, {
        success: false,
        error: extracted.message,
        message: extracted.message,
        code: extracted.code,
        details: extracted.details
      });
    }

    return sendJson(res, 200, {
      success: true,
      message: "Se o e-mail estiver cadastrado, enviamos as instruções para redefinir sua senha."
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/recover Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message
    });
  }
}
