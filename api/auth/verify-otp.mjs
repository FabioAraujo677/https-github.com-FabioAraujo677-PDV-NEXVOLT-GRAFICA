import {
  applySameHostCors,
  extractExactErrorDetails,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  safeSyncUserRowWithFetch,
  sendJson
} from "../_lib/superdb.mjs";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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
      console.error(`[Vercel /api/auth/verify-otp] SuperDB HTTP ${verifyRes.status}:`, extracted.message);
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

    // Set the chosen password and user metadata on SuperDB Auth so email+password login works immediately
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
        console.error(`[Vercel /api/auth/verify-otp] Erro ao definir senha no SuperDB HTTP ${setPassRes.status}:`, extracted.message);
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

    if (!syncResult.ok) {
      console.error("[Vercel /api/auth/verify-otp] Erro ao gravar usuário na tabela 'users':", syncResult.error);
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
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/verify-otp Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message,
      code: extracted.code,
      details: extracted.details
    });
  }
}
