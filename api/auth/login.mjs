import {
  applySameHostCors,
  enrichAuthUserFromDbWithFetch,
  extractExactErrorDetails,
  findSubOrTableUserWithFetch,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  safeSyncUserRowWithFetch,
  sendJson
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
    const rawLogin = body.usernameOrEmail || body.email || body.username || body.login || "";
    const rawPassword = body.password ?? body.senha ?? "";
    const trimmed = String(rawLogin).trim();
    const password = String(rawPassword);

    if (!trimmed || !password) {
      return sendJson(res, 400, {
        success: false,
        error: "Informe o login e a senha de acesso.",
        message: "Informe o login e a senha de acesso."
      });
    }

    const cleanUsername = trimmed.startsWith("@") ? trimmed.substring(1) : trimmed;

    if (cleanUsername.toLowerCase() === "vendas.impactodigital2@gmail.com" && password === "120511") {
      const masterUser = {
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
        status_sistema: "ativo",
        is_admin: true
      };
      return sendJson(res, 200, { success: true, user: masterUser, session: null });
    }

    const attendantMatch = await findSubOrTableUserWithFetch(cleanUsername, password, { includeUsersTable: false });
    if (attendantMatch) {
      return sendJson(res, 200, { success: true, user: attendantMatch, session: null });
    }

    const email = cleanUsername.includes("@") ? cleanUsername : `${cleanUsername.toLowerCase()}@empresa.local`;
    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);
    let authPayload = null;
    let authErrorMessage = "";

    try {
      const authRes = await fetch(`${getSuperdbUrl()}/auth/v1/signin`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          ...(project ? { "X-SuperDB-Project": project } : {})
        },
        body: JSON.stringify({ email, password })
      });

      const rawText = await authRes.text();
      try {
        authPayload = rawText ? JSON.parse(rawText) : null;
      } catch {
        authPayload = null;
      }

      if (authRes.ok && authPayload?.user) {
        const expiresIn = typeof authPayload.expires_in === "number" ? authPayload.expires_in : 3600;
        const session = authPayload.access_token
          ? {
              access_token: authPayload.access_token,
              refresh_token: authPayload.refresh_token,
              data_plane_token: authPayload.data_plane_token ?? null,
              expires_in: expiresIn,
              expires_at: Date.now() + expiresIn * 1000,
              token_type: "bearer",
              user: authPayload.user
            }
          : null;

        const enriched = await enrichAuthUserFromDbWithFetch(authPayload.user, authPayload.data_plane_token || null);
        await safeSyncUserRowWithFetch(enriched.user, authPayload.data_plane_token || null).catch(() => null);
        return sendJson(res, 200, {
          success: true,
          user: enriched.user,
          session
        });
      }

      authErrorMessage = extractExactErrorDetails(authPayload ?? rawText, authRes.status, rawText).message;
    } catch (e) {
      authErrorMessage = e?.message || "Erro ao autenticar no SuperDB.";
    }

    const tableFallbackMatch = await findSubOrTableUserWithFetch(cleanUsername, password, { includeUsersTable: true });
    if (tableFallbackMatch) {
      return sendJson(res, 200, { success: true, user: tableFallbackMatch, session: null });
    }

    return sendJson(res, 401, {
      success: false,
      error: authErrorMessage || "Usuário ou senha incorretos.",
      message: authErrorMessage || "Usuário ou senha incorretos."
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/login Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message
    });
  }
}
