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

    let data = null;
    for (const tbl of ["users", "usuarios", "atendentes"]) {
      const result = await superdbRestRequest({
        table: tbl,
        method: "GET",
        query: `id=eq.${encodeURIComponent(userId)}&select=*&limit=1`
      });
      if (!result.error && Array.isArray(result.data) && result.data[0]) {
        data = result.data[0];
        break;
      }
    }

    if (data) {
      const emailLower = String(data.email || "").toLowerCase().trim();
      const isMasterEmail = emailLower === "vendas.impactodigital2@gmail.com" || isMasterEmailAddress(emailLower);
      const rawOwner = data.owner_id || data.usuario_principal_id || null;
      const rawRole = String(data.role || data.cargo || data.cargo_funcao || data.tipo || "").toLowerCase().trim();
      const isAttendant =
        !isMasterEmail &&
        (rawRole === "atendente" || rawRole === "seller" || rawRole === "vendedor" || (!!rawOwner && rawOwner !== data.id));
      const isAdmin = !isAttendant;
      const statusVal = isMasterEmail ? "ativo" : String(data.status || data.status_assinatura || "trial").trim();
      const statusSistemaVal = isMasterEmail ? "ativo" : String(data.status_sistema || data.status || statusVal).trim();
      const resolvedOwner = isMasterEmail ? data.id : isAttendant ? (rawOwner || null) : null;
      const resolvedCompanyId = isMasterEmail
        ? data.id
        : isAttendant
          ? (rawOwner || data.company_id || data.id)
          : (data.company_id || data.id);

      return sendJson(res, 200, {
        success: true,
        user: {
          id: data.id,
          name: data.name || data.nome || data.nome_completo || "",
          username: data.username || data.usuario || data.login || "",
          email: data.email || "",
          password: data.password || data.senha || data.senha_hash || "",
          owner_id: resolvedOwner,
          company_id: resolvedCompanyId,
          created_at: data.created_at || null,
          status_assinatura: isMasterEmail ? "ativo" : data.status_assinatura || statusVal,
          status: isMasterEmail ? "ativo" : statusVal,
          status_sistema: statusSistemaVal,
          is_admin: isAdmin,
          role: isMasterEmail ? "master" : isAttendant ? "atendente" : "admin",
          cargo: isMasterEmail ? "master" : isAttendant ? (data.cargo || "atendente") : "admin"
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
