import {
  applySameHostCors,
  extractExactErrorDetails,
  findSubOrTableUserWithFetch,
  parseBodySafe,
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
    const rawLogin = body.usernameOrEmail || body.username || body.email || body.login || "";
    const rawPassword = body.password ?? body.senha ?? "";
    const usernameOrEmail = String(rawLogin).trim();
    const password = String(rawPassword);

    if (!usernameOrEmail || !password) {
      return sendJson(res, 400, {
        success: false,
        error: "Informe o login e a senha de acesso.",
        message: "Informe o login e a senha de acesso."
      });
    }

    const cleanInput = usernameOrEmail.replace(/^@/, "");
    const tableMatch = await findSubOrTableUserWithFetch(cleanInput, password, { includeUsersTable: true });
    if (tableMatch) {
      return sendJson(res, 200, { success: true, user: tableMatch });
    }

    return sendJson(res, 401, {
      success: false,
      error: "Usuário ou senha incorretos.",
      message: "Usuário ou senha incorretos."
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/sub-user-login Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      error: extracted.message,
      message: extracted.message
    });
  }
}
