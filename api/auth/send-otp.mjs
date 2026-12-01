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
    const otpEndpoint = `${getSuperdbUrl()}/auth/v1/otp`;

    const upstreamRes = await fetch(otpEndpoint, {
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
      console.error(`[Vercel /api/auth/send-otp] SuperDB HTTP ${upstreamRes.status}:`, extracted.message);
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
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/send-otp Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message,
      code: extracted.code,
      details: extracted.details
    });
  }
}
