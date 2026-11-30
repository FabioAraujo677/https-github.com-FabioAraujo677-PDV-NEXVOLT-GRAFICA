import {
  applySameHostCors,
  extractExactErrorDetails,
  isMasterEmailAddress,
  parseBodySafe,
  sendJson,
  superdbRestRequest
} from "../_lib/superdb.mjs";

export default async function handler(req, res) {
  if (applySameHostCors(req, res)) return;

  try {
    const body = await parseBodySafe(req);
    const userId = String(req.query?.userId || body.userId || "").trim();
    if (!userId) {
      return sendJson(res, 400, { success: false, user: null, error: "userId obrigatório." });
    }

    if (userId === "master-admin-impacto") {
      return sendJson(res, 200, {
        success: true,
        user: {
          id: "master-admin-impacto",
          name: "Administrador Master",
          username: "master",
          email: "vendas.impactodigital2@gmail.com",
          owner_id: "master-admin-impacto",
          company_id: "master-admin-impacto",
          role: "master",
          cargo: "master",
          status: "ativo",
          status_assinatura: "ativo",
          status_sistema: "ativo",
          is_admin: true
        }
      });
    }

    const result = await superdbRestRequest({
      table: "users",
      method: "GET",
      query: `id=eq.${encodeURIComponent(userId)}&select=*&limit=1`
    });

    const data = Array.isArray(result.data) ? result.data[0] : null;
    if (!result.error && data) {
      const emailLower = String(data.email || "").toLowerCase().trim();
      const isMasterEmail = emailLower === "vendas.impactodigital2@gmail.com";
      const isAdmin =
        isMasterEmail ||
        !!data.is_admin ||
        data.role === "admin" ||
        data.role === "administrador" ||
        data.cargo === "administrador" ||
        !data.owner_id ||
        data.owner_id === data.id ||
        isMasterEmailAddress(emailLower);
      const statusVal = isMasterEmail ? "ativo" : String(data.status || data.status_assinatura || "trial").trim();
      const statusSistemaVal = isMasterEmail ? "ativo" : String(data.status_sistema || data.status || statusVal).trim();
      const resolvedOwner = isMasterEmail ? data.id : data.owner_id || data.id;
      const resolvedCompanyId = isMasterEmail ? data.id : data.company_id || resolvedOwner || data.id;

      return sendJson(res, 200, {
        success: true,
        user: {
          id: data.id,
          name: data.name || data.nome || "",
          username: data.username || data.usuario || "",
          email: data.email || "",
          password: data.password || data.senha || "",
          owner_id: resolvedOwner,
          company_id: resolvedCompanyId,
          created_at: data.created_at || null,
          status_assinatura: isMasterEmail ? "ativo" : data.status_assinatura || statusVal,
          status: isMasterEmail ? "ativo" : statusVal,
          status_sistema: statusSistemaVal,
          is_admin: isAdmin,
          role: isMasterEmail ? "master" : data.role || data.cargo || data.tipo || "",
          cargo: isMasterEmail ? "master" : data.cargo || data.role || ""
        }
      });
    }

    return sendJson(res, 200, { success: false, user: null });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/verify-user Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      user: null,
      error: extracted.message,
      message: extracted.message
    });
  }
}
