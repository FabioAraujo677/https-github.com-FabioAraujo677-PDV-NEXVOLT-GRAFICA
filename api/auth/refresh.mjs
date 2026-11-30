import {
  applySameHostCors,
  extractExactErrorDetails,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  sendJson
} from "../_lib/superdb.mjs";

export default async function handler(req, res) {
  if (applySameHostCors(req, res)) return;

  if ((req.method || "").toUpperCase() !== "POST") {
    return sendJson(res, 405, { success: false, error: "Método não permitido." });
  }

  try {
    const body = await parseBodySafe(req);
    const refreshToken = String(body.refresh_token || "").trim();
    if (!refreshToken) {
      return sendJson(res, 400, { success: false, error: "refresh_token obrigatório." });
    }

    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);
    const upstreamRes = await fetch(`${getSuperdbUrl()}/auth/v1/token/refresh`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        ...(project ? { "X-SuperDB-Project": project } : {})
      },
      body: JSON.stringify({ refresh_token: refreshToken })
    });

    const rawText = await upstreamRes.text();
    let data = {};
    try {
      data = rawText ? JSON.parse(rawText) : {};
    } catch {
      data = { error: rawText };
    }

    if (!upstreamRes.ok) {
      const extracted = extractExactErrorDetails(data, upstreamRes.status, rawText);
      return sendJson(res, upstreamRes.status, {
        ...data,
        success: false,
        error: extracted.message,
        message: extracted.message
      });
    }

    return sendJson(res, upstreamRes.status, data);
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message
    });
  }
}
