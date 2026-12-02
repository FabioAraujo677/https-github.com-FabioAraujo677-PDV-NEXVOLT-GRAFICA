import crypto from "crypto";
import {
  applySameHostCors,
  ensureInitialCompanyProfileWithFetch,
  extractExactErrorDetails,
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
    const fullName = String(body.fullName || body.name || "").trim();
    const username = String(body.username || "").trim().toLowerCase();
    const cleanUser = username.startsWith("@") ? username.substring(1) : username;
    const emailOptional = String(body.email || "").trim();
    const password = String(body.password || "");

    if (!fullName || !cleanUser || !password) {
      return sendJson(res, 400, {
        success: false,
        error: "Preencha nome completo, usuário e senha.",
        message: "Preencha nome completo, usuário e senha."
      });
    }

    const finalEmail = emailOptional || `${cleanUser}@empresa.local`;
    const generatedCompanyId = crypto.randomUUID();
    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);
    const authEndpoint = `${getSuperdbUrl()}/auth/v1/signup`;

    const authRes = await fetch(authEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        ...(project ? { "X-SuperDB-Project": project } : {})
      },
      body: JSON.stringify({
        email: finalEmail,
        password,
        data: {
          name: fullName,
          username: cleanUser,
          role: "admin",
          owner_id: null,
          company_id: generatedCompanyId
        },
        user_metadata: {
          name: fullName,
          username: cleanUser,
          role: "admin",
          owner_id: null,
          company_id: generatedCompanyId
        }
      })
    });

    const authRawText = await authRes.text();
    let authPayload = null;
    try {
      authPayload = authRawText ? JSON.parse(authRawText) : null;
    } catch {
      authPayload = null;
    }

    if (!authRes.ok) {
      const extracted = extractExactErrorDetails(authPayload ?? authRawText, authRes.status, authRawText);
      console.error(`[Vercel /api/auth/register] SuperDB Auth HTTP ${authRes.status}:`, extracted.message);
      return sendJson(res, authRes.status, {
        success: false,
        error: extracted.message,
        message: extracted.message,
        code: extracted.code,
        details: extracted.details,
        hint: extracted.hint
      });
    }

    const createdAuthUser = authPayload?.user;
    if (!createdAuthUser?.id) {
      const extracted = extractExactErrorDetails(
        authPayload ?? authRawText,
        500,
        authRawText || "SuperDB Auth não retornou os dados do usuário cadastrado."
      );
      return sendJson(res, 500, {
        success: false,
        error: extracted.message,
        message: extracted.message,
        code: extracted.code,
        details: extracted.details,
        hint: extracted.hint
      });
    }

    const expiresIn = typeof authPayload?.expires_in === "number" ? authPayload.expires_in : 3600;
    const session = authPayload?.access_token
      ? {
          access_token: authPayload.access_token,
          refresh_token: authPayload.refresh_token,
          data_plane_token: authPayload.data_plane_token ?? null,
          expires_in: expiresIn,
          expires_at: Date.now() + expiresIn * 1000,
          token_type: "bearer",
          user: createdAuthUser
        }
      : null;

    const trialEndIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const nowIso = new Date().toISOString();
    const resolvedCompanyId =
      createdAuthUser?.user_metadata?.company_id ||
      createdAuthUser?.app_metadata?.company_id ||
      generatedCompanyId;

    const registeredUser = {
      id: createdAuthUser.id,
      user_id: createdAuthUser.id,
      name: fullName,
      nome: fullName,
      username: cleanUser,
      usuario: cleanUser,
      email: finalEmail,
      password: "",
      owner_id: null,
      company_id: resolvedCompanyId,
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
      authPayload?.data_plane_token || null
    );

    if (!syncResult.ok) {
      console.error("[Vercel /api/auth/register] Erro ao gravar usuário na tabela 'users':", syncResult.error);
      const dbStatus = syncResult.status && syncResult.status >= 400 ? syncResult.status : 500;
      return sendJson(res, dbStatus, {
        success: false,
        error: syncResult.error || "Erro ao gravar registro na tabela 'users' do SuperDB.",
        message: syncResult.error || "Erro ao gravar registro na tabela 'users' do SuperDB.",
        code: syncResult.code,
        details: syncResult.details,
        hint: syncResult.hint,
        table: "users"
      });
    }

    await ensureInitialCompanyProfileWithFetch({
      userId: createdAuthUser.id,
      companyId: resolvedCompanyId,
      companyName: fullName,
      dataPlaneToken: authPayload?.data_plane_token || null
    }).catch(() => null);

    return sendJson(res, 200, {
      success: true,
      user: registeredUser,
      session
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/register Exception]:", extracted.message, err);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message,
      code: extracted.code,
      details: extracted.details
    });
  }
}
