import {
  applySameHostCors,
  extractExactErrorDetails,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  sendJson,
  superdbRestRequest
} from "../_lib/superdb.mjs";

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
    const headerAuth = typeof req.headers?.authorization === "string" ? req.headers.authorization.trim() : "";
    const rawBodyToken = String(body.access_token || body.accessToken || "").trim();
    const accessToken = rawBodyToken
      ? rawBodyToken.replace(/^Bearer\s+/i, "").trim()
      : headerAuth.replace(/^Bearer\s+/i, "").trim();
    const newPassword = String(body.newPassword ?? body.password ?? "");

    if (!accessToken) {
      return sendJson(res, 401, {
        success: false,
        error: "Token de recuperação ausente ou inválido. Solicite um novo link.",
        message: "Token de recuperação ausente ou inválido. Solicite um novo link."
      });
    }

    if (!newPassword || newPassword.length < 6) {
      return sendJson(res, 400, {
        success: false,
        error: "A nova senha deve ter no mínimo 6 caracteres.",
        message: "A nova senha deve ter no mínimo 6 caracteres."
      });
    }

    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);
    const baseUrl = getSuperdbUrl();
    const authHeaders = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      apikey: key,
      ...(project ? { "X-SuperDB-Project": project } : {})
    };

    let upstreamRes = await fetch(`${baseUrl}/auth/v1/user`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ password: newPassword })
    });

    if (upstreamRes.status === 405) {
      upstreamRes = await fetch(`${baseUrl}/auth/v1/user`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ password: newPassword })
      });
    }

    const rawText = await upstreamRes.text();
    let payload = null;
    try {
      payload = rawText ? JSON.parse(rawText) : null;
    } catch {
      payload = null;
    }

    if (!upstreamRes.ok) {
      const extracted = extractExactErrorDetails(payload ?? rawText, upstreamRes.status, rawText);
      console.error(`[Vercel /api/auth/reset-password] SuperDB HTTP ${upstreamRes.status}:`, extracted.message);
      return sendJson(res, upstreamRes.status || 401, {
        success: false,
        error: extracted.message || "Link de recuperação inválido ou expirado.",
        message: extracted.message || "Link de recuperação inválido ou expirado."
      });
    }

    let authUser = payload?.user || (payload?.id ? payload : null);
    if (!authUser?.id) {
      try {
        const userRes = await fetch(`${baseUrl}/auth/v1/user`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            apikey: key,
            ...(project ? { "X-SuperDB-Project": project } : {})
          }
        });
        const userJson = await userRes.json().catch(() => null);
        if (userRes.ok && (userJson?.user || userJson?.id)) {
          authUser = userJson.user || userJson;
        }
      } catch {}
    }

    if (authUser?.id || authUser?.email) {
      const nowIso = new Date().toISOString();
      const targets = [
        { table: "users", patch: { password: "", updated_at: nowIso } },
        { table: "usuarios", patch: { senha_hash: "", updated_at: nowIso } }
      ];

      for (const target of targets) {
        try {
          if (authUser.id) {
            await superdbRestRequest({
              table: target.table,
              method: "PATCH",
              query: `id=eq.${encodeURIComponent(authUser.id)}`,
              body: target.patch
            });
          }
          if (authUser.email) {
            await superdbRestRequest({
              table: target.table,
              method: "PATCH",
              query: `email=eq.${encodeURIComponent(String(authUser.email).toLowerCase())}`,
              body: target.patch
            });
          }
        } catch {}
      }
    }

    return sendJson(res, 200, {
      success: true,
      message: "Nova senha salva com sucesso! Faça login para continuar."
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/reset-password Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message
    });
  }
}
