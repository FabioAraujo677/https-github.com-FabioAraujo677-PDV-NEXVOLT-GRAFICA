import {
  applySameHostCors,
  extractExactErrorDetails,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  safeSyncUserRowWithFetch,
  sendJson,
  superdbRestRequest
} from "../_lib/superdb.mjs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const resolveSafeRedirectTo = (req, candidate) => {
  const reqHost =
    typeof req.headers?.["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"].trim().toLowerCase()
      : typeof req.headers?.host === "string"
        ? req.headers.host.trim().toLowerCase()
        : "";
  const protoHeader =
    typeof req.headers?.["x-forwarded-proto"] === "string"
      ? req.headers["x-forwarded-proto"].split(",")[0].trim()
      : "https";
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
    const action = String(body.action || "").trim().toLowerCase();

    if (action === "send-otp") {
      const fullName = String(body.fullName || body.name || "").trim();
      const rawUsername = String(body.username || "").trim().toLowerCase();
      const cleanUser = rawUsername.startsWith("@") ? rawUsername.substring(1) : rawUsername;
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");

      if (!email || !EMAIL_REGEX.test(email)) {
        return sendJson(res, 400, {
          success: false,
          error: "Informe um e-mail válido para continuar o cadastro.",
          message: "Informe um e-mail válido para continuar o cadastro."
        });
      }

      if (!fullName || !cleanUser) {
        return sendJson(res, 400, {
          success: false,
          error: "Preencha nome completo e usuário de login.",
          message: "Preencha nome completo e usuário de login."
        });
      }

      if (!password || password.length < 6) {
        return sendJson(res, 400, {
          success: false,
          error: "A senha deve ter no mínimo 6 caracteres.",
          message: "A senha deve ter no mínimo 6 caracteres."
        });
      }

      const key = getResolvedSuperdbKey();
      const project = getSuperdbProject(key);
      const upstreamRes = await fetch(`${getSuperdbUrl()}/auth/v1/otp`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          ...(project ? { "X-SuperDB-Project": project } : {})
        },
        body: JSON.stringify({
          email,
          create_user: true,
          data: {
            name: fullName,
            username: cleanUser,
            role: "admin",
            owner_id: null
          }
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
        console.error(`[Vercel /api/auth/email send-otp] SuperDB HTTP ${upstreamRes.status}:`, extracted.message);
        return sendJson(res, upstreamRes.status, {
          success: false,
          error: extracted.message,
          message: extracted.message,
          code: extracted.code,
          details: extracted.details,
          hint: extracted.hint
        });
      }

      return sendJson(res, 200, {
        success: true,
        message: "Código de 6 dígitos enviado para o seu e-mail."
      });
    }

    if (action === "verify-otp") {
      const email = String(body.email || "").trim().toLowerCase();
      const token = String(body.token || body.code || body.otp || "").replace(/\s+/g, "").trim();
      const fullName = String(body.fullName || body.name || "").trim();
      const rawUsername = String(body.username || "").trim().toLowerCase();
      const cleanUser = rawUsername.startsWith("@") ? rawUsername.substring(1) : rawUsername;
      const password = String(body.password || "");

      if (!email || !EMAIL_REGEX.test(email)) {
        return sendJson(res, 400, {
          success: false,
          error: "E-mail inválido.",
          message: "E-mail inválido."
        });
      }

      if (!token || token.length < 6) {
        return sendJson(res, 400, {
          success: false,
          error: "Informe o código de verificação de 6 dígitos enviado ao seu e-mail.",
          message: "Informe o código de verificação de 6 dígitos enviado ao seu e-mail."
        });
      }

      if (!fullName || !cleanUser) {
        return sendJson(res, 400, {
          success: false,
          error: "Preencha nome completo e usuário de login.",
          message: "Preencha nome completo e usuário de login."
        });
      }

      if (!password || password.length < 6) {
        return sendJson(res, 400, {
          success: false,
          error: "A senha deve ter no mínimo 6 caracteres.",
          message: "A senha deve ter no mínimo 6 caracteres."
        });
      }

      const key = getResolvedSuperdbKey();
      const project = getSuperdbProject(key);
      const baseUrl = getSuperdbUrl();

      const verifyRes = await fetch(`${baseUrl}/auth/v1/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: key,
          ...(project ? { "X-SuperDB-Project": project } : {})
        },
        body: JSON.stringify({
          email,
          token,
          type: "email"
        })
      });

      const verifyRawText = await verifyRes.text();
      let verifyPayload = null;
      try {
        verifyPayload = verifyRawText ? JSON.parse(verifyRawText) : null;
      } catch {
        verifyPayload = null;
      }

      if (!verifyRes.ok) {
        const extracted = extractExactErrorDetails(verifyPayload ?? verifyRawText, verifyRes.status, verifyRawText);
        console.error(`[Vercel /api/auth/email verify-otp] SuperDB HTTP ${verifyRes.status}:`, extracted.message);
        return sendJson(res, verifyRes.status, {
          success: false,
          error: extracted.message || "Código de verificação inválido ou expirado.",
          message: extracted.message || "Código de verificação inválido ou expirado.",
          code: extracted.code,
          details: extracted.details,
          hint: extracted.hint
        });
      }

      const createdAuthUser = verifyPayload?.user;
      if (!createdAuthUser?.id) {
        return sendJson(res, 500, {
          success: false,
          error: "SuperDB Auth não retornou os dados do usuário após validar o código.",
          message: "SuperDB Auth não retornou os dados do usuário após validar o código."
        });
      }

      if (verifyPayload?.access_token) {
        const userUpdateBody = JSON.stringify({
          password,
          data: {
            name: fullName,
            username: cleanUser,
            role: "admin",
            owner_id: null
          },
          user_metadata: {
            name: fullName,
            username: cleanUser,
            role: "admin",
            owner_id: null
          }
        });

        const userHeaders = {
          "Content-Type": "application/json",
          Authorization: `Bearer ${verifyPayload.access_token}`,
          apikey: key,
          ...(project ? { "X-SuperDB-Project": project } : {})
        };

        let setPassRes = await fetch(`${baseUrl}/auth/v1/user`, {
          method: "PUT",
          headers: userHeaders,
          body: userUpdateBody
        });

        if (setPassRes.status === 405) {
          setPassRes = await fetch(`${baseUrl}/auth/v1/user`, {
            method: "POST",
            headers: userHeaders,
            body: userUpdateBody
          });
        }

        if (!setPassRes.ok) {
          const setPassRaw = await setPassRes.text().catch(() => "");
          let setPassJson = null;
          try {
            setPassJson = setPassRaw ? JSON.parse(setPassRaw) : null;
          } catch {}
          const extracted = extractExactErrorDetails(setPassJson ?? setPassRaw, setPassRes.status, setPassRaw);
          console.error(`[Vercel /api/auth/email verify-otp] Erro ao definir senha HTTP ${setPassRes.status}:`, extracted.message);
          return sendJson(res, setPassRes.status, {
            success: false,
            error: extracted.message || "Não foi possível definir a senha da conta.",
            message: extracted.message || "Não foi possível definir a senha da conta."
          });
        }
      }

      const expiresIn = typeof verifyPayload?.expires_in === "number" ? verifyPayload.expires_in : 3600;
      const session = verifyPayload?.access_token
        ? {
            access_token: verifyPayload.access_token,
            refresh_token: verifyPayload.refresh_token,
            data_plane_token: verifyPayload.data_plane_token ?? null,
            expires_in: expiresIn,
            expires_at: Date.now() + expiresIn * 1000,
            token_type: "bearer",
            user: createdAuthUser
          }
        : null;

      const trialEndIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const nowIso = new Date().toISOString();
      const registeredUser = {
        id: createdAuthUser.id,
        user_id: createdAuthUser.id,
        name: fullName,
        nome: fullName,
        username: cleanUser,
        usuario: cleanUser,
        email,
        password: "",
        owner_id: null,
        company_id: createdAuthUser.id,
        role: "admin",
        cargo: "admin",
        tipo: "admin",
        is_admin: true,
        permissions: [],
        status: "trial",
        status_assinatura: "trial",
        status_sistema: "ativo",
        plano: "trial",
        trial_end: trialEndIso,
        data_expiracao: trialEndIso,
        created_at: nowIso,
        updated_at: nowIso
      };

      const syncResult = await safeSyncUserRowWithFetch(
        registeredUser,
        verifyPayload?.data_plane_token || null
      );

      try {
        await superdbRestRequest({
          table: "usuarios",
          method: "POST",
          query: "on_conflict=id",
          headers: {
            Prefer: "resolution=merge-duplicates,return=minimal"
          },
          body: {
            id: createdAuthUser.id,
            company_id: createdAuthUser.id,
            owner_id: null,
            user_id: createdAuthUser.id,
            nome_completo: fullName,
            nome: fullName,
            name: fullName,
            login: cleanUser,
            username: cleanUser,
            usuario: cleanUser,
            email,
            senha_hash: "",
            role: "admin",
            cargo: "admin",
            status: "trial",
            created_at: nowIso,
            updated_at: nowIso
          }
        });
      } catch {}

      if (!syncResult.ok) {
        console.error("[Vercel /api/auth/email verify-otp] Erro ao gravar usuário na tabela 'users':", syncResult.error);
        const dbStatus = syncResult.status && syncResult.status >= 400 ? syncResult.status : 500;
        return sendJson(res, dbStatus, {
          success: false,
          error: syncResult.error || "Erro ao gravar registro na tabela de usuários do SuperDB.",
          message: syncResult.error || "Erro ao gravar registro na tabela de usuários do SuperDB.",
          code: syncResult.code,
          details: syncResult.details,
          hint: syncResult.hint,
          table: "users"
        });
      }

      return sendJson(res, 200, {
        success: true,
        user: registeredUser,
        session
      });
    }

    if (action === "recover") {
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
      const upstreamRes = await fetch(`${getSuperdbUrl()}/auth/v1/recover`, {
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
        console.error(`[Vercel /api/auth/email recover] SuperDB HTTP ${upstreamRes.status}:`, extracted.message);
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
    }

    if (action === "reset-password") {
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
        console.error(`[Vercel /api/auth/email reset-password] SuperDB HTTP ${upstreamRes.status}:`, extracted.message);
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
    }

    return sendJson(res, 400, {
      success: false,
      error: "Ação inválida para /api/auth/email.",
      message: "Ação inválida para /api/auth/email."
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/email Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message,
      code: extracted.code,
      details: extracted.details
    });
  }
}
