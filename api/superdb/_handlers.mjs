import crypto from "crypto";
import {
  applySameHostCors,
  extractExactErrorDetails,
  parseBodySafe,
  sendJson,
  superdbRestRequest
} from "../_lib/superdb.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const INVALID_TENANT_TOKENS = new Set(["global", "default", "general", "null", "undefined", "none", "nan"]);

const isValidTenantIdentifier = (val) => {
  if (val === null || val === undefined) return false;
  const s = String(val).trim();
  if (!s) return false;
  return !INVALID_TENANT_TOKENS.has(s.toLowerCase());
};

const doesRowBelongToScope = (row, allowedIds) => {
  if (!row || typeof row !== "object") return false;
  const allowed =
    allowedIds instanceof Set
      ? allowedIds
      : new Set((Array.isArray(allowedIds) ? allowedIds : []).map((v) => String(v || "").trim()).filter(isValidTenantIdentifier));
  if (allowed.size === 0) return false;

  const companyRefs = [row.company_id, row.companyId, row.empresa_id, row.tenant_id, row.tenantId]
    .map((v) => String(v || "").trim())
    .filter((v) => v && !v.startsWith("{"));

  if (companyRefs.length > 0) {
    if (companyRefs.some((v) => !isValidTenantIdentifier(v) || !allowed.has(v))) {
      return false;
    }
    return true;
  }

  const userRefs = [row.owner_id, row.ownerId, row.usuario_principal_id, row.user_id, row.usuario_id]
    .map((v) => String(v || "").trim())
    .filter((v) => v && !v.startsWith("{"));

  if (userRefs.length === 0) return false;
  if (userRefs.some((v) => !isValidTenantIdentifier(v))) return false;
  return userRefs.some((v) => allowed.has(v));
};

const isMissingColErrObj = (errObj, colName) => {
  const msg = String(errObj?.message || "").toLowerCase();
  const code = String(errObj?.code || "");
  if (colName) {
    const c = colName.toLowerCase();
    return (
      (msg.includes(c) && (msg.includes("does not exist") || msg.includes("could not find") || msg.includes("schema cache"))) ||
      code === "PGRST204" ||
      code === "42703"
    );
  }
  return code === "PGRST204" || code === "42703" || msg.includes("does not exist") || msg.includes("could not find the");
};

const extractMissingColName = (errObj, tableName) => {
  const errMsg = String(errObj?.message || "");
  const code = String(errObj?.code || "");
  const colMatch =
    errMsg.match(new RegExp(`Could not find the '([^']+)' column of '${tableName}' in the schema cache`, "i")) ||
    errMsg.match(new RegExp(`column "([^"]+)" of relation "${tableName}" does not exist`, "i")) ||
    errMsg.match(new RegExp(`column ([^\\s]+) of relation "${tableName}" does not exist`, "i")) ||
    errMsg.match(/Could not find the '([^']+)' column/i);
  if (colMatch && colMatch[1]) {
    return colMatch[1].replace(/^["']|["']$/g, "");
  }
  if (code === "PGRST204" || code === "42703") {
    const generic = errMsg.match(/'([^']+)'/) || errMsg.match(/"([^"]+)"/);
    if (generic && generic[1] && generic[1] !== tableName) {
      return generic[1];
    }
  }
  return null;
};

const PROTECTED_WRITE_COLS = new Set(["id", "user_id", "usuario_id"]);

const tryRestWrite = async ({ table, method, query, body, prefer }) => {
  const payload = { ...body };
  let lastRes = null;

  for (let i = 0; i < 20; i++) {
    const res = await superdbRestRequest({
      table,
      method,
      query,
      body: payload,
      prefer: prefer || "return=representation"
    });
    if (!res.error) return { ok: true, data: res.data };
    lastRes = res;

    const missingCol = extractMissingColName(res.error, table);
    if (missingCol && !PROTECTED_WRITE_COLS.has(missingCol) && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
      delete payload[missingCol];
      continue;
    }

    // Also handle common optional column names if generic error mentions them
    const errLower = String(res.error?.message || "").toLowerCase();
    if ((res.error?.code === "PGRST204" || res.error?.code === "42703") && errLower.includes("company_id") && Object.prototype.hasOwnProperty.call(payload, "company_id")) {
      delete payload.company_id;
      continue;
    }

    const extracted = extractExactErrorDetails(res.error, res.status || 500);
    return { ok: false, error: extracted.message, status: res.status || 500 };
  }

  const extracted = extractExactErrorDetails(lastRes?.error, lastRes?.status || 500);
  return { ok: false, error: extracted.message, status: lastRes?.status || 500 };
};

export const resolveTenantScopeViaRest = async (rawUserId, explicitCompanyId) => {
  const rawU = String(rawUserId || "").trim();
  const rawC = String(explicitCompanyId || "").trim();
  const userId = isValidTenantIdentifier(rawU) ? rawU : "";
  const reqComp = isValidTenantIdentifier(rawC) ? rawC : "";

  if (!userId && !reqComp) {
    throw new Error("Identificador de usuário ou empresa inválido ou ausente.");
  }

  let canonicalOwnerId = userId || reqComp;
  let companyId = reqComp || userId;
  const candidateIds = new Set([userId, reqComp].filter(isValidTenantIdentifier));

  if (userId) {
    for (const tbl of ["users", "usuarios", "atendentes", "sub_usuarios"]) {
      try {
        const res = await superdbRestRequest({
          table: tbl,
          method: "GET",
          query: `id=eq.${encodeURIComponent(userId)}&select=*&limit=1`
        });
        const row = Array.isArray(res.data) ? res.data[0] : null;
        if (row) {
          const ownerRef = row.owner_id || row.usuario_principal_id || null;
          const isAttendant =
            tbl === "atendentes" ||
            tbl === "sub_usuarios" ||
            row.role === "atendente" ||
            row.role === "seller" ||
            (!!ownerRef && ownerRef !== row.id);
          const ownerCandidate = isAttendant && isValidTenantIdentifier(ownerRef) ? String(ownerRef).trim() : String(row.id || userId).trim();
          canonicalOwnerId = isValidTenantIdentifier(ownerCandidate) ? ownerCandidate : userId;

          let resolvedComp = isValidTenantIdentifier(row.company_id)
            ? String(row.company_id).trim()
            : isValidTenantIdentifier(row.empresa_id)
            ? String(row.empresa_id).trim()
            : null;

          if (!resolvedComp && isAttendant && isValidTenantIdentifier(ownerRef)) {
            for (const pTbl of ["users", "usuarios"]) {
              try {
                const pRes = await superdbRestRequest({
                  table: pTbl,
                  method: "GET",
                  query: `id=eq.${encodeURIComponent(String(ownerRef).trim())}&select=id,company_id&limit=1`
                });
                if (Array.isArray(pRes.data) && isValidTenantIdentifier(pRes.data[0]?.company_id)) {
                  resolvedComp = String(pRes.data[0].company_id).trim();
                  break;
                }
              } catch {}
            }
          }

          const resolvedCompanyCandidate =
            resolvedComp ||
            reqComp ||
            (isAttendant && isValidTenantIdentifier(ownerRef) ? String(ownerRef).trim() : String(row.id || userId).trim());
          companyId = isValidTenantIdentifier(resolvedCompanyCandidate) ? resolvedCompanyCandidate : (reqComp || canonicalOwnerId);

          if (isValidTenantIdentifier(canonicalOwnerId)) candidateIds.add(canonicalOwnerId);
          if (isValidTenantIdentifier(companyId)) candidateIds.add(companyId);
          if (isValidTenantIdentifier(row.id)) candidateIds.add(String(row.id).trim());
          break;
        }
      } catch {}
    }
  }

  return {
    canonicalOwnerId: canonicalOwnerId || companyId,
    companyId: companyId || canonicalOwnerId,
    candidateIds: Array.from(candidateIds).filter(isValidTenantIdentifier)
  };
};

const buildInFilter = (values) => {
  const safe = values.map((v) => String(v).trim()).filter(isValidTenantIdentifier);
  if (safe.length === 0) return "";
  return `(${safe.map((v) => `"${v.replace(/"/g, "")}"`).join(",")})`;
};

const getCaixaRowTsMs = (row) => {
  const raw = row?.updated_at || row?.closed_at || row?.opened_at || row?.data_abertura || row?.created_at || 0;
  const ts = new Date(raw).getTime();
  return Number.isFinite(ts) ? ts : 0;
};

const pickNewestCaixaRow = (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  return rows.reduce((best, curr) => (getCaixaRowTsMs(curr) >= getCaixaRowTsMs(best) ? curr : best), rows[0]);
};

const parseQueryParams = (req) => {
  const rawUrl = typeof req.url === "string" ? req.url : "";
  const qIdx = rawUrl.indexOf("?");
  const params = new URLSearchParams(qIdx >= 0 ? rawUrl.slice(qIdx + 1) : "");
  return {
    userId: String(req.query?.userId || params.get("userId") || "").trim(),
    companyId: String(req.query?.companyId || params.get("companyId") || "").trim()
  };
};

export const handleCaixaStatusRoute = async (req, res) => {
  if (applySameHostCors(req, res)) return;
  const method = (req.method || "GET").toUpperCase();

  try {
    if (method === "GET") {
      const q = parseQueryParams(req);
      const validUser = isValidTenantIdentifier(q.userId) ? q.userId : "";
      const validComp = isValidTenantIdentifier(q.companyId) ? q.companyId : "";
      if (!validUser && !validComp) {
        return sendJson(res, 400, { success: false, error: "userId ou companyId válido é obrigatório" });
      }

      const { canonicalOwnerId, companyId, candidateIds } = await resolveTenantScopeViaRest(validUser || validComp, validComp);
      const userIn = buildInFilter(candidateIds);
      const allowedSet = new Set(candidateIds);

      let statusRows = [];
      let statusQuery = await superdbRestRequest({
        table: "caixa_status",
        method: "GET",
        query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&order=created_at.desc&limit=15`
      });

      if (statusQuery.error && isMissingColErrObj(statusQuery.error, "company_id") && userIn) {
        statusQuery = await superdbRestRequest({
          table: "caixa_status",
          method: "GET",
          query: `user_id=in.${encodeURIComponent(userIn)}&select=*&order=created_at.desc&limit=15`
        });
      }

      if (!statusQuery.error && Array.isArray(statusQuery.data)) {
        statusRows = statusQuery.data.filter((r) => doesRowBelongToScope(r, allowedSet));
      }

      if (statusRows.length === 0 && userIn) {
        const byUserFallback = await superdbRestRequest({
          table: "caixa_status",
          method: "GET",
          query: `user_id=in.${encodeURIComponent(userIn)}&select=*&order=created_at.desc&limit=15`
        });
        if (!byUserFallback.error && Array.isArray(byUserFallback.data)) {
          statusRows = byUserFallback.data.filter((r) => doesRowBelongToScope(r, allowedSet));
        }
      }

      // Fetch history strictly from historico_caixas (never sales)
      let history = [];
      try {
        let hRes = await superdbRestRequest({
          table: "historico_caixas",
          method: "GET",
          query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&order=data_fechamento.desc&limit=50`
        });
        if (hRes.error && isMissingColErrObj(hRes.error, "company_id") && userIn) {
          hRes = await superdbRestRequest({
            table: "historico_caixas",
            method: "GET",
            query: `usuario_id=in.${encodeURIComponent(userIn)}&select=*&order=data_fechamento.desc&limit=50`
          });
        }
        if (!hRes.error && Array.isArray(hRes.data)) {
          const scopedHist = hRes.data.filter((h) => doesRowBelongToScope(h, allowedSet));
          history = scopedHist.map((h) => {
            if (h.dados_completos_json && typeof h.dados_completos_json === "object") {
              return { id: h.id || h.dados_completos_json.id, ...h.dados_completos_json };
            }
            return {
              id: h.id,
              status: "fechado",
              valorAbertura: 0,
              dataAbertura: h.data_fechamento,
              operador: "Operador",
              dataFechamento: h.data_fechamento,
              valorFechamentoReal: Number(h.saldo_final) || 0,
              valorFechamentoEsperado: Number(h.saldo_final) || 0,
              observacoes: ""
            };
          });
        }
      } catch {}

      const newestRow = pickNewestCaixaRow(statusRows);
      if (!newestRow) {
        return sendJson(res, 200, {
          success: true,
          hasRecord: false,
          isOpen: false,
          isExplicitlyClosed: false,
          statusRow: null,
          state: null,
          history
        });
      }

      const st = String(newestRow.status || "").toLowerCase().trim();
      const isExplicitlyClosed = st === "fechado" || st === "closed" || newestRow.aberto === false;
      const isOpen = !isExplicitlyClosed && (st === "aberto" || st === "open" || st === "ativo" || newestRow.aberto === true);

      let parsedSession = null;
      let parsedHistory = history;

      if (newestRow.items) {
        try {
          const parsedItems = typeof newestRow.items === "string" ? JSON.parse(newestRow.items) : newestRow.items;
          if (parsedItems && typeof parsedItems === "object") {
            if (parsedItems.currentSession && typeof parsedItems.currentSession === "object") {
              parsedSession = parsedItems.currentSession;
            }
            if (Array.isArray(parsedItems.history) && parsedItems.history.length > 0 && parsedHistory.length === 0) {
              parsedHistory = parsedItems.history;
            }
          }
        } catch {}
      }

      if (isOpen && !parsedSession) {
        parsedSession = {
          id: newestRow.id || `session_${Date.now()}`,
          status: "aberto",
          valorAbertura: Number(newestRow.valor_abertura) || 0,
          dataAbertura: newestRow.opened_at || newestRow.data_abertura || newestRow.created_at || new Date().toISOString(),
          operador: newestRow.operador || "Operador"
        };
      }

      return sendJson(res, 200, {
        success: true,
        hasRecord: true,
        isOpen,
        isExplicitlyClosed,
        updatedAt: newestRow.updated_at || newestRow.closed_at || newestRow.opened_at || newestRow.created_at || null,
        statusRow: newestRow,
        state: {
          currentSession: isOpen ? { ...parsedSession, status: "aberto" } : null,
          history: parsedHistory
        },
        history: parsedHistory
      });
    }

    if (method === "POST" || method === "PUT" || method === "PATCH") {
      const body = await parseBodySafe(req);
      const rawU = String(body.userId || body.companyId || "").trim();
      const rawC = String(body.companyId || "").trim();
      const rawUserId = isValidTenantIdentifier(rawU) ? rawU : "";
      const explicitCompanyId = isValidTenantIdentifier(rawC) ? rawC : "";
      if (!rawUserId && !explicitCompanyId) {
        return sendJson(res, 400, { success: false, error: "userId ou companyId válido é obrigatório" });
      }

      const { canonicalOwnerId, companyId, candidateIds } = await resolveTenantScopeViaRest(rawUserId || explicitCompanyId, explicitCompanyId);
      const userIn = buildInFilter(candidateIds);
      const allowedSet = new Set(candidateIds);
      const nowISO = new Date().toISOString();
      const todayStr = nowISO.substring(0, 10);

      const action = String(body.action || "").toLowerCase().trim();
      const incomingState = body.state && typeof body.state === "object" ? body.state : null;
      const incomingSession = body.session && typeof body.session === "object" ? body.session : incomingState?.currentSession || null;
      const closingData = body.closingData && typeof body.closingData === "object" ? body.closingData : null;

      const rawStatusStr = String(body.status || (action === "close" ? "FECHADO" : action === "open" ? "ABERTO" : incomingSession ? "ABERTO" : "FECHADO")).toUpperCase().trim();
      const isClosing = action === "close" || rawStatusStr === "FECHADO" || rawStatusStr === "CLOSED";
      const normalizedStatus = isClosing ? "FECHADO" : "ABERTO";

      // Check existing row in caixa_status for this company
      let existingRow = null;
      let existingRes = await superdbRestRequest({
        table: "caixa_status",
        method: "GET",
        query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&order=created_at.desc&limit=5`
      });
      if (existingRes.error && isMissingColErrObj(existingRes.error, "company_id") && userIn) {
        existingRes = await superdbRestRequest({
          table: "caixa_status",
          method: "GET",
          query: `user_id=in.${encodeURIComponent(userIn)}&select=*&order=created_at.desc&limit=5`
        });
      }
      if (!existingRes.error && Array.isArray(existingRes.data) && existingRes.data.length > 0) {
        const scopedRows = existingRes.data.filter((r) => doesRowBelongToScope(r, allowedSet));
        existingRow = pickNewestCaixaRow(scopedRows);
      }

      const sessionIdCandidate = incomingSession?.id || closingData?.id || existingRow?.id;
      const validRowId = UUID_RE.test(String(sessionIdCandidate || ""))
        ? String(sessionIdCandidate)
        : existingRow?.id && UUID_RE.test(String(existingRow.id))
          ? String(existingRow.id)
          : crypto.randomUUID();

      const serializedItems = incomingState ? JSON.stringify(incomingState) : undefined;

      if (isClosing) {
        const closingDate = closingData?.dataFechamento || nowISO;
        const observedClose = closingData?.valorFechamentoReal ?? closingData?.saldo_final ?? body.valorFechamento ?? null;

        // Close all open caixa_status rows for this company
        if (existingRow?.id && doesRowBelongToScope(existingRow, allowedSet)) {
          await tryRestWrite({
            table: "caixa_status",
            method: "PATCH",
            query: `id=eq.${encodeURIComponent(existingRow.id)}`,
            body: {
              user_id: canonicalOwnerId,
              company_id: companyId,
              tenant_id: companyId,
              owner_id: canonicalOwnerId,
              status: "FECHADO",
              aberto: false,
              closed_at: closingDate,
              valor_fechamento: observedClose !== null && observedClose !== undefined ? Number(observedClose) || 0 : null,
              updated_at: nowISO,
              ...(serializedItems ? { items: serializedItems } : {})
            }
          });
        } else {
          await tryRestWrite({
            table: "caixa_status",
            method: "POST",
            query: "on_conflict=id",
            prefer: "resolution=merge-duplicates,return=representation",
            body: {
              id: validRowId,
              user_id: canonicalOwnerId,
              company_id: companyId,
              tenant_id: companyId,
              owner_id: canonicalOwnerId,
              date: todayStr,
              status: "FECHADO",
              aberto: false,
              opened_at: closingData?.dataAbertura || closingDate,
              closed_at: closingDate,
              valor_abertura: Number(closingData?.valorAbertura) || 0,
              valor_fechamento: observedClose !== null && observedClose !== undefined ? Number(observedClose) || 0 : null,
              updated_at: nowISO,
              ...(serializedItems ? { items: serializedItems } : {})
            }
          });
        }

        // Also update sessoes_caixa & historico_caixas (never sales)
        try {
          await tryRestWrite({
            table: "sessoes_caixa",
            method: "PATCH",
            query: `company_id=eq.${encodeURIComponent(companyId)}&status=eq.aberto`,
            body: { status: "fechado", data_fechamento: closingDate }
          });
        } catch {}

        if (closingData) {
          const histId = UUID_RE.test(String(closingData.id || "")) ? String(closingData.id) : crypto.randomUUID();
          await tryRestWrite({
            table: "historico_caixas",
            method: "POST",
            query: "on_conflict=id",
            prefer: "resolution=merge-duplicates,return=minimal",
            body: {
              id: histId,
              usuario_id: canonicalOwnerId,
              company_id: companyId,
              tenant_id: companyId,
              owner_id: canonicalOwnerId,
              data_fechamento: closingDate,
              total_vendas: Number(closingData.totalVendas || 0) || 0,
              total_despesas: Number(closingData.totalDespesas || 0) || 0,
              saldo_final: Number(observedClose ?? 0) || 0,
              dados_completos_json: { ...closingData, closed_at: closingDate }
            }
          }).catch(() => null);
        }

        return sendJson(res, 200, { success: true, status: "FECHADO", isOpen: false, updatedAt: nowISO });
      }

      // Opening / saving active caixa_status
      const openVal = Number(incomingSession?.valorAbertura ?? body.valorAbertura ?? 0) || 0;
      const openDate = incomingSession?.dataAbertura || body.dataAbertura || nowISO;
      const operatorName = incomingSession?.operador || body.operador || "Operador";

      const writePayload = {
        id: validRowId,
        user_id: canonicalOwnerId,
        company_id: companyId,
        tenant_id: companyId,
        owner_id: canonicalOwnerId,
        date: openDate.substring(0, 10) || todayStr,
        status: normalizedStatus,
        aberto: true,
        opened_at: openDate,
        data_abertura: openDate,
        closed_at: null,
        valor_abertura: openVal,
        valor_fechamento: null,
        operador: operatorName,
        updated_at: nowISO,
        ...(serializedItems ? { items: serializedItems } : {})
      };

      let writeRes;
      if (existingRow?.id && doesRowBelongToScope(existingRow, allowedSet)) {
        const patchBody = { ...writePayload };
        delete patchBody.id;
        writeRes = await tryRestWrite({
          table: "caixa_status",
          method: "PATCH",
          query: `id=eq.${encodeURIComponent(existingRow.id)}`,
          body: patchBody
        });
      } else {
        writeRes = await tryRestWrite({
          table: "caixa_status",
          method: "POST",
          query: "on_conflict=id",
          prefer: "resolution=merge-duplicates,return=representation",
          body: writePayload
        });
      }

      if (!writeRes.ok) {
        return sendJson(res, writeRes.status || 500, { success: false, error: writeRes.error });
      }

      // Also sync sessoes_caixa cleanly
      if (incomingSession && UUID_RE.test(String(incomingSession.id || ""))) {
        await tryRestWrite({
          table: "sessoes_caixa",
          method: "POST",
          query: "on_conflict=id",
          prefer: "resolution=merge-duplicates,return=minimal",
          body: {
            id: incomingSession.id,
            empresa_id: companyId,
            user_id: canonicalOwnerId,
            company_id: companyId,
            tenant_id: companyId,
            owner_id: canonicalOwnerId,
            operador: operatorName,
            status: "aberto",
            valor_abertura: openVal,
            data_abertura: openDate
          }
        }).catch(() => null);
      }

      return sendJson(res, 200, {
        success: true,
        status: "ABERTO",
        isOpen: true,
        updatedAt: nowISO,
        data: Array.isArray(writeRes.data) ? writeRes.data[0] : writeRes.data
      });
    }

    return sendJson(res, 405, { success: false, error: "Método não permitido" });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    return sendJson(res, 500, { success: false, error: extracted.message });
  }
};

const normalizeCompanyProfileRow = (data, companyId) => {
  if (!data || typeof data !== "object") return null;
  let rawBH = data.business_hours || data.businessHours || data.horario_funcionamento;
  if (typeof rawBH === "string") {
    try { rawBH = JSON.parse(rawBH); } catch { rawBH = {}; }
  }
  const sys = (rawBH && typeof rawBH === "object" ? rawBH._systemSettings : null) || {};
  let cleanBusinessHours;
  if (rawBH && typeof rawBH === "object") {
    const dayKeys = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
    if (dayKeys.some((k) => rawBH[k] !== undefined)) {
      cleanBusinessHours = {};
      for (const k of dayKeys) {
        if (rawBH[k]) cleanBusinessHours[k] = rawBH[k];
      }
    }
  }
  const resolvedLogo =
    (data.logo_url && String(data.logo_url).startsWith("http") ? data.logo_url : null) ||
    (data.logo && String(data.logo).startsWith("http") ? data.logo : null) ||
    data.logo_url ||
    data.logo ||
    null;

  const resolvedEnablePapelaria =
    data.enable_papelaria !== undefined && data.enable_papelaria !== null
      ? Boolean(data.enable_papelaria)
      : data.enablePapelaria !== undefined && data.enablePapelaria !== null
        ? Boolean(data.enablePapelaria)
        : Boolean(sys.enablePapelaria ?? false);

  const resolvedEnableCelular =
    data.enable_celular !== undefined && data.enable_celular !== null
      ? Boolean(data.enable_celular)
      : data.enableCelular !== undefined && data.enableCelular !== null
        ? Boolean(data.enableCelular)
        : Boolean(sys.enableCelular ?? false);

  let resolvedEnableGrafica =
    data.enable_grafica !== undefined && data.enable_grafica !== null
      ? Boolean(data.enable_grafica)
      : data.enableGrafica !== undefined && data.enableGrafica !== null
        ? Boolean(data.enableGrafica)
        : sys.enableGrafica !== undefined && sys.enableGrafica !== null
          ? Boolean(sys.enableGrafica)
          : true;

  if (!resolvedEnableGrafica && !resolvedEnablePapelaria && !resolvedEnableCelular) {
    resolvedEnableGrafica = true;
  }

  const rawSubStatus = data.subscription_status ?? data.subscriptionStatus ?? null;
  const isLifetimeFlag = Boolean(
    (data.is_lifetime ?? data.isLifetime) ||
      String(rawSubStatus || "").toLowerCase() === "lifetime" ||
      String(rawSubStatus || "").toLowerCase() === "vitalicio"
  );

  const isPartialConfigOnly =
    data.cnpj_cpf === undefined &&
    data.cnpj === undefined &&
    data.phone === undefined &&
    data.telefone === undefined &&
    data.cep === undefined &&
    data.address === undefined &&
    data.logradouro === undefined &&
    data.pix_key === undefined &&
    data.business_hours === undefined;

  return {
    id: data.id || companyId,
    company_id: data.company_id || companyId,
    companyId: data.company_id || companyId,
    tradingName: data.trading_name || data.nome_fantasia || data.name || data.nome || "",
    name: data.name || data.nome || data.trading_name || "",
    phone: data.phone || data.telefone || "",
    cep: data.cep || "",
    address: data.address || data.logradouro || data.endereco || "",
    number: data.number || data.numero || "",
    neighborhood: data.neighborhood || data.bairro || "",
    city: data.city || data.cidade || "",
    state: data.state || data.uf || data.estado || "",
    cnpjCpf: data.cnpj_cpf || data.cnpj || "",
    logo: resolvedLogo,
    pixKey: data.pix_key || data.pixKey || "",
    openingTime: sys.openingTime || undefined,
    closingTime: sys.closingTime || undefined,
    autoCloseRegisterEnabled: sys.autoCloseRegisterEnabled,
    goalsReminderEnabled: sys.goalsReminderEnabled,
    goalsReminderTime: sys.goalsReminderTime || undefined,
    autoBackupDownloadEnabled: sys.autoBackupDownloadEnabled,
    dailyAutoBackupEnabled: sys.dailyAutoBackupEnabled,
    dailyAutoBackupMode: sys.dailyAutoBackupMode || undefined,
    dailyAutoBackupTime: sys.dailyAutoBackupTime || undefined,
    dailyAutoBackupUseClosingTime: sys.dailyAutoBackupUseClosingTime,
    cashClosingReminderEnabled:
      data.cash_closing_reminder_enabled ??
      data.cashClosingReminderEnabled ??
      sys.cashClosingReminderEnabled,
    cashClosingReminderTime:
      data.cash_closing_reminder_time ||
      data.cashClosingReminderTime ||
      sys.cashClosingReminderTime ||
      undefined,
    cashClosingReminderMessage:
      data.cash_closing_reminder_message ||
      data.cashClosingReminderMessage ||
      sys.cashClosingReminderMessage ||
      undefined,
    overduePickupAlertEnabled:
      data.overdue_pickup_alert_enabled ??
      data.overduePickupAlertEnabled ??
      sys.overduePickupAlertEnabled,
    overduePickupAlertMessage:
      data.overdue_pickup_alert_message ||
      data.overduePickupAlertMessage ||
      sys.overduePickupAlertMessage ||
      undefined,
    todayDeliveryAlertEnabled:
      data.today_delivery_alert_enabled ??
      data.todayDeliveryAlertEnabled ??
      sys.todayDeliveryAlertEnabled,
    todayDeliveryAlertMessage:
      data.today_delivery_alert_message ||
      data.todayDeliveryAlertMessage ||
      sys.todayDeliveryAlertMessage ||
      undefined,
    overdueBillsAlertEnabled:
      data.overdue_bills_alert_enabled ??
      data.overdueBillsAlertEnabled ??
      sys.overdueBillsAlertEnabled,
    overdueBillsAlertMessage:
      data.overdue_bills_alert_message ||
      data.overdueBillsAlertMessage ||
      sys.overdueBillsAlertMessage ||
      undefined,
    printerFormat: sys.printerFormat || undefined,
    enableMotoboyDelivery: sys.enableMotoboyDelivery,
    defaultMotoboyFee: sys.defaultMotoboyFee,
    enableAutoPrintOnSave: sys.enableAutoPrintOnSave,
    enableGrafica: resolvedEnableGrafica,
    enable_grafica: resolvedEnableGrafica,
    enablePapelaria: resolvedEnablePapelaria,
    enable_papelaria: resolvedEnablePapelaria,
    enableCelular: resolvedEnableCelular,
    enable_celular: resolvedEnableCelular,
    customPdvColors: Array.isArray(sys.customPdvColors) ? sys.customPdvColors : undefined,
    celularQuickShortcuts: Array.isArray(sys.celularQuickShortcuts) ? sys.celularQuickShortcuts : undefined,
    businessHours: cleanBusinessHours,
    subscriptionStatus: rawSubStatus,
    subscription_status: rawSubStatus,
    trialEndsAt: data.trial_ends_at ?? data.trialEndsAt ?? null,
    trial_ends_at: data.trial_ends_at ?? data.trialEndsAt ?? null,
    paidUntil: data.paid_until ?? data.paidUntil ?? null,
    paid_until: data.paid_until ?? data.paidUntil ?? null,
    lastPaymentId: data.last_payment_id ?? data.lastPaymentId ?? null,
    last_payment_id: data.last_payment_id ?? data.lastPaymentId ?? null,
    autoRenew: Boolean(data.auto_renew ?? data.autoRenew ?? sys.autoRenew ?? false),
    auto_renew: Boolean(data.auto_renew ?? data.autoRenew ?? sys.autoRenew ?? false),
    mpPreapprovalId: data.mp_preapproval_id ?? data.mpPreapprovalId ?? sys.mpPreapprovalId ?? null,
    mp_preapproval_id: data.mp_preapproval_id ?? data.mpPreapprovalId ?? sys.mpPreapprovalId ?? null,
    isLifetime: isLifetimeFlag,
    is_lifetime: isLifetimeFlag,
    ...(isPartialConfigOnly ? { _isPartialFallback: true } : {})
  };
};

export const handleCompanyProfileRoute = async (req, res) => {
  if (applySameHostCors(req, res)) return;
  const method = (req.method || "GET").toUpperCase();

  try {
    if (method === "GET") {
      const q = parseQueryParams(req);
      const validUser = isValidTenantIdentifier(q.userId) ? q.userId : "";
      const validComp = isValidTenantIdentifier(q.companyId) ? q.companyId : "";
      if (!validUser && !validComp) {
        return sendJson(res, 400, { success: false, error: "userId ou companyId válido é obrigatório" });
      }

      const { canonicalOwnerId, companyId, candidateIds } = await resolveTenantScopeViaRest(validUser || validComp, validComp);
      const userIn = buildInFilter(candidateIds);
      const allowedSet = new Set(candidateIds);

      let data = null;
      let cpRes = await superdbRestRequest({
        table: "company_profile",
        method: "GET",
        query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&order=updated_at.desc,created_at.desc&limit=1`
      });
      if (cpRes.error && isMissingColErrObj(cpRes.error, "updated_at")) {
        cpRes = await superdbRestRequest({
          table: "company_profile",
          method: "GET",
          query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&limit=1`
        });
      }
      if (!cpRes.error && Array.isArray(cpRes.data) && cpRes.data[0] && doesRowBelongToScope(cpRes.data[0], allowedSet)) {
        data = cpRes.data[0];
      }

      if (!data && userIn) {
        cpRes = await superdbRestRequest({
          table: "company_profile",
          method: "GET",
          query: `user_id=in.${encodeURIComponent(userIn)}&select=*&limit=1`
        });
        if (!cpRes.error && Array.isArray(cpRes.data) && cpRes.data[0] && doesRowBelongToScope(cpRes.data[0], allowedSet)) {
          data = cpRes.data[0];
        }
      }

      if (!data && isValidTenantIdentifier(companyId)) {
        cpRes = await superdbRestRequest({
          table: "company_profile",
          method: "GET",
          query: `id=eq.${encodeURIComponent(companyId)}&select=*&limit=1`
        });
        if (!cpRes.error && Array.isArray(cpRes.data) && cpRes.data[0] && (doesRowBelongToScope(cpRes.data[0], allowedSet) || (!cpRes.data[0].company_id && !cpRes.data[0].user_id))) {
          data = cpRes.data[0];
        }
      }

      if (!data) {
        let cfgRes = await superdbRestRequest({
          table: "empresa_config",
          method: "GET",
          query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&limit=1`
        });
        if ((cfgRes.error || !Array.isArray(cfgRes.data) || cfgRes.data.length === 0) && userIn) {
          cfgRes = await superdbRestRequest({
            table: "empresa_config",
            method: "GET",
            query: `user_id=in.${encodeURIComponent(userIn)}&select=*&limit=1`
          });
        }
        if (!cfgRes.error && Array.isArray(cfgRes.data) && cfgRes.data[0] && doesRowBelongToScope(cfgRes.data[0], allowedSet)) {
          data = cfgRes.data[0];
        }
      }

      const normalized = normalizeCompanyProfileRow(data, companyId);
      return sendJson(res, 200, { success: true, data: normalized });
    }

    if (method === "POST" || method === "PUT" || method === "PATCH") {
      const body = await parseBodySafe(req);
      const rawU = String(body.userId || body.companyId || "").trim();
      const rawC = String(body.companyId || body.profile?.company_id || body.profile?.companyId || "").trim();
      const rawUserId = isValidTenantIdentifier(rawU) ? rawU : "";
      const explicitCompanyId = isValidTenantIdentifier(rawC) ? rawC : "";
      const profile = body.profile && typeof body.profile === "object" ? body.profile : null;
      const logoOnlyUrl = typeof body.logoUrl === "string" ? body.logoUrl : undefined;

      if (!rawUserId && !explicitCompanyId) {
        return sendJson(res, 400, { success: false, error: "userId ou companyId válido é obrigatório" });
      }
      if (!profile && logoOnlyUrl === undefined) {
        return sendJson(res, 400, { success: false, error: "Dados da empresa são obrigatórios" });
      }

      const { canonicalOwnerId, companyId, candidateIds } = await resolveTenantScopeViaRest(rawUserId || explicitCompanyId, explicitCompanyId);
      const userIn = buildInFilter(candidateIds);
      const allowedSet = new Set(candidateIds);
      const nowISO = new Date().toISOString();

      // Check existing company_profile row so we update instead of conflicting
      let existingRow = null;
      let exRes = await superdbRestRequest({
        table: "company_profile",
        method: "GET",
        query: `company_id=eq.${encodeURIComponent(companyId)}&select=*&limit=1`
      });
      if (!exRes.error && Array.isArray(exRes.data) && exRes.data[0] && doesRowBelongToScope(exRes.data[0], allowedSet)) {
        existingRow = exRes.data[0];
      }
      if (!existingRow && userIn) {
        exRes = await superdbRestRequest({
          table: "company_profile",
          method: "GET",
          query: `user_id=in.${encodeURIComponent(userIn)}&select=*&limit=1`
        });
        if (!exRes.error && Array.isArray(exRes.data) && exRes.data[0] && doesRowBelongToScope(exRes.data[0], allowedSet)) {
          existingRow = exRes.data[0];
        }
      }
      if (!existingRow && isValidTenantIdentifier(companyId)) {
        exRes = await superdbRestRequest({
          table: "company_profile",
          method: "GET",
          query: `id=eq.${encodeURIComponent(companyId)}&select=*&limit=1`
        });
        if (!exRes.error && Array.isArray(exRes.data) && exRes.data[0] && doesRowBelongToScope(exRes.data[0], allowedSet)) {
          existingRow = exRes.data[0];
        }
      }

      let payload;
      if (!profile && logoOnlyUrl !== undefined) {
        payload = {
          ...(existingRow ? {} : { id: UUID_RE.test(companyId) ? companyId : crypto.randomUUID() }),
          user_id: canonicalOwnerId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: canonicalOwnerId,
          logo: logoOnlyUrl,
          logo_url: logoOnlyUrl,
          updated_at: nowISO
        };
      } else {
        let existingBH = existingRow?.business_hours;
        if (typeof existingBH === "string") {
          try { existingBH = JSON.parse(existingBH); } catch { existingBH = {}; }
        }
        const existingSys = (existingBH && typeof existingBH === "object" ? existingBH._systemSettings : null) || {};
        const dayKeys = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
        const incomingBH = profile.businessHours && typeof profile.businessHours === "object" ? profile.businessHours : null;
        const mergedDays = {};
        for (const k of dayKeys) {
          if (incomingBH && incomingBH[k] !== undefined) {
            mergedDays[k] = incomingBH[k];
          } else if (existingBH && typeof existingBH === "object" && existingBH[k] !== undefined) {
            mergedDays[k] = existingBH[k];
          }
        }

        const resolvedGrafica =
          (profile.enableGrafica ?? profile.enable_grafica) !== undefined
            ? Boolean(profile.enableGrafica ?? profile.enable_grafica)
            : existingRow?.enable_grafica !== undefined && existingRow?.enable_grafica !== null
              ? Boolean(existingRow.enable_grafica)
              : existingSys.enableGrafica !== undefined
                ? Boolean(existingSys.enableGrafica)
                : true;
        const resolvedPapelaria =
          (profile.enablePapelaria ?? profile.enable_papelaria) !== undefined
            ? Boolean(profile.enablePapelaria ?? profile.enable_papelaria)
            : existingRow?.enable_papelaria !== undefined && existingRow?.enable_papelaria !== null
              ? Boolean(existingRow.enable_papelaria)
              : Boolean(existingSys.enablePapelaria ?? false);
        const resolvedCelular =
          (profile.enableCelular ?? profile.enable_celular) !== undefined
            ? Boolean(profile.enableCelular ?? profile.enable_celular)
            : existingRow?.enable_celular !== undefined && existingRow?.enable_celular !== null
              ? Boolean(existingRow.enable_celular)
              : Boolean(existingSys.enableCelular ?? false);

        const packedBusinessHours = {
          ...mergedDays,
          _systemSettings: {
            ...existingSys,
            dailyAutoBackupEnabled:
              profile.dailyAutoBackupEnabled !== undefined
                ? Boolean(profile.dailyAutoBackupEnabled)
                : Boolean(existingSys.dailyAutoBackupEnabled),
            dailyAutoBackupMode:
              profile.dailyAutoBackupMode || existingSys.dailyAutoBackupMode || "auto_save_and_download",
            dailyAutoBackupTime:
              profile.dailyAutoBackupTime || existingSys.dailyAutoBackupTime || "18:00",
            dailyAutoBackupUseClosingTime:
              profile.dailyAutoBackupUseClosingTime ?? existingSys.dailyAutoBackupUseClosingTime ?? true,
            autoBackupDownloadEnabled:
              profile.autoBackupDownloadEnabled ?? existingSys.autoBackupDownloadEnabled ?? true,
            autoCloseRegisterEnabled:
              profile.autoCloseRegisterEnabled !== undefined
                ? Boolean(profile.autoCloseRegisterEnabled)
                : Boolean(existingSys.autoCloseRegisterEnabled),
            cashClosingReminderEnabled:
              profile.cashClosingReminderEnabled !== undefined
                ? Boolean(profile.cashClosingReminderEnabled)
                : Boolean(existingSys.cashClosingReminderEnabled),
            cashClosingReminderTime:
              profile.cashClosingReminderTime !== undefined
                ? (profile.cashClosingReminderTime || "")
                : (existingSys.cashClosingReminderTime || ""),
            cashClosingReminderMessage:
              profile.cashClosingReminderMessage !== undefined
                ? (profile.cashClosingReminderMessage || "")
                : (existingSys.cashClosingReminderMessage || ""),
            overduePickupAlertEnabled:
              profile.overduePickupAlertEnabled ?? existingSys.overduePickupAlertEnabled ?? true,
            overduePickupAlertMessage:
              profile.overduePickupAlertMessage !== undefined
                ? (profile.overduePickupAlertMessage || "")
                : (existingSys.overduePickupAlertMessage || ""),
            todayDeliveryAlertEnabled:
              profile.todayDeliveryAlertEnabled ?? existingSys.todayDeliveryAlertEnabled ?? true,
            todayDeliveryAlertMessage:
              profile.todayDeliveryAlertMessage !== undefined
                ? (profile.todayDeliveryAlertMessage || "")
                : (existingSys.todayDeliveryAlertMessage || ""),
            overdueBillsAlertEnabled:
              profile.overdueBillsAlertEnabled ?? existingSys.overdueBillsAlertEnabled ?? true,
            overdueBillsAlertMessage:
              profile.overdueBillsAlertMessage !== undefined
                ? (profile.overdueBillsAlertMessage || "")
                : (existingSys.overdueBillsAlertMessage || ""),
            goalsReminderEnabled:
              profile.goalsReminderEnabled !== undefined
                ? Boolean(profile.goalsReminderEnabled)
                : Boolean(existingSys.goalsReminderEnabled),
            goalsReminderTime:
              profile.goalsReminderTime || existingSys.goalsReminderTime || "09:00",
            openingTime: profile.openingTime || existingSys.openingTime || "08:00",
            closingTime: profile.closingTime || existingSys.closingTime || "18:00",
            printerFormat: profile.printerFormat || existingSys.printerFormat || "a4",
            enableGrafica: !resolvedGrafica && !resolvedPapelaria && !resolvedCelular ? true : resolvedGrafica,
            enablePapelaria: resolvedPapelaria,
            enableCelular: resolvedCelular,
            customPdvColors: Array.isArray(profile.customPdvColors)
              ? profile.customPdvColors
              : Array.isArray(existingSys.customPdvColors)
                ? existingSys.customPdvColors
                : [],
            ...(Array.isArray(profile.celularQuickShortcuts)
              ? { celularQuickShortcuts: profile.celularQuickShortcuts }
              : Array.isArray(existingSys.celularQuickShortcuts)
                ? { celularQuickShortcuts: existingSys.celularQuickShortcuts }
                : {}),
            enableMotoboyDelivery:
              profile.enableMotoboyDelivery !== undefined
                ? Boolean(profile.enableMotoboyDelivery)
                : Boolean(existingSys.enableMotoboyDelivery),
            defaultMotoboyFee:
              profile.defaultMotoboyFee !== undefined
                ? (Number(profile.defaultMotoboyFee) || 0)
                : (Number(existingSys.defaultMotoboyFee) || 0),
            enableAutoPrintOnSave:
              profile.enableAutoPrintOnSave !== undefined
                ? Boolean(profile.enableAutoPrintOnSave)
                : Boolean(existingSys.enableAutoPrintOnSave)
          }
        };

        const tradingName = String(
          profile.tradingName ??
            profile.nome_fantasia ??
            profile.name ??
            existingRow?.trading_name ??
            existingRow?.nome_fantasia ??
            ""
        ).trim();
        const cnpjVal = String(
          profile.cnpjCpf ?? profile.cnpj ?? existingRow?.cnpj_cpf ?? existingRow?.cnpj ?? ""
        ).trim();
        const phoneVal = String(
          profile.phone ?? profile.telefone ?? existingRow?.phone ?? existingRow?.telefone ?? ""
        ).trim();
        const cepVal = String(profile.cep ?? existingRow?.cep ?? "").trim();
        const addressVal = String(
          profile.address ?? profile.logradouro ?? existingRow?.address ?? existingRow?.logradouro ?? ""
        ).trim();
        const numberVal = String(
          profile.number ?? profile.numero ?? existingRow?.number ?? existingRow?.numero ?? ""
        ).trim();
        const neighborhoodVal = String(
          profile.neighborhood ?? profile.bairro ?? existingRow?.neighborhood ?? existingRow?.bairro ?? ""
        ).trim();
        const cityVal = String(
          profile.city ?? profile.cidade ?? existingRow?.city ?? existingRow?.cidade ?? ""
        ).trim();
        const stateVal = String(
          profile.state ?? profile.uf ?? existingRow?.state ?? existingRow?.uf ?? ""
        ).trim();
        const pixVal =
          profile.pixKey !== undefined || profile.pix_key !== undefined
            ? (String(profile.pixKey ?? profile.pix_key ?? "").trim() || null)
            : (existingRow?.pix_key ?? null);
        const logoVal =
          profile.logo !== undefined
            ? profile.logo
            : (existingRow?.logo_url || existingRow?.logo || null);

        payload = {
          ...(existingRow ? {} : { id: UUID_RE.test(companyId) ? companyId : crypto.randomUUID() }),
          user_id: canonicalOwnerId,
          company_id: companyId,
          tenant_id: companyId,
          owner_id: canonicalOwnerId,
          name: tradingName || existingRow?.name || "Empresa",
          nome: tradingName || existingRow?.nome || "Empresa",
          nome_fantasia: tradingName,
          trading_name: tradingName,
          cnpj_cpf: cnpjVal,
          cnpj: cnpjVal,
          phone: phoneVal,
          telefone: phoneVal,
          cep: cepVal,
          address: addressVal,
          logradouro: addressVal,
          number: numberVal,
          numero: numberVal,
          neighborhood: neighborhoodVal,
          bairro: neighborhoodVal,
          city: cityVal,
          cidade: cityVal,
          state: stateVal,
          uf: stateVal,
          pix_key: pixVal,
          logo: logoVal,
          logo_url: logoVal,
          business_hours: packedBusinessHours,
          cash_closing_reminder_enabled: packedBusinessHours._systemSettings.cashClosingReminderEnabled,
          cash_closing_reminder_time: packedBusinessHours._systemSettings.cashClosingReminderTime || null,
          cash_closing_reminder_message: packedBusinessHours._systemSettings.cashClosingReminderMessage || null,
          overdue_pickup_alert_enabled: packedBusinessHours._systemSettings.overduePickupAlertEnabled,
          overdue_pickup_alert_message: packedBusinessHours._systemSettings.overduePickupAlertMessage || null,
          today_delivery_alert_enabled: packedBusinessHours._systemSettings.todayDeliveryAlertEnabled,
          today_delivery_alert_message: packedBusinessHours._systemSettings.todayDeliveryAlertMessage || null,
          overdue_bills_alert_enabled: packedBusinessHours._systemSettings.overdueBillsAlertEnabled,
          overdue_bills_alert_message: packedBusinessHours._systemSettings.overdueBillsAlertMessage || null,
          enable_grafica: packedBusinessHours._systemSettings.enableGrafica,
          enable_papelaria: packedBusinessHours._systemSettings.enablePapelaria,
          enable_celular: packedBusinessHours._systemSettings.enableCelular,
          updated_at: nowISO
        };
      }

      // Ensure parent user row exists when FK references users(id)
      let writeRes;
      if (existingRow?.id && doesRowBelongToScope(existingRow, allowedSet)) {
        writeRes = await tryRestWrite({
          table: "company_profile",
          method: "PATCH",
          query: `id=eq.${encodeURIComponent(existingRow.id)}`,
          body: payload
        });
      } else {
        writeRes = await tryRestWrite({
          table: "company_profile",
          method: "POST",
          query: "on_conflict=id",
          prefer: "resolution=merge-duplicates,return=representation",
          body: payload
        });
      }

      if (!writeRes.ok) {
        return sendJson(res, writeRes.status || 500, { success: false, error: writeRes.error });
      }

      // Also sync empresa_config best-effort
      if (profile || logoOnlyUrl !== undefined) {
        await tryRestWrite({
          table: "empresa_config",
          method: "POST",
          query: "on_conflict=user_id",
          prefer: "resolution=merge-duplicates,return=minimal",
          body: {
            user_id: canonicalOwnerId,
            company_id: companyId,
            tenant_id: companyId,
            owner_id: canonicalOwnerId,
            nome: payload.trading_name || existingRow?.trading_name || "",
            trading_name: payload.trading_name || existingRow?.trading_name || "",
            logo: payload.logo ?? null,
            updated_at: nowISO
          }
        }).catch(() => null);
      }

      const savedRow = Array.isArray(writeRes.data) ? writeRes.data[0] : writeRes.data;
      return sendJson(res, 200, {
        success: true,
        data: normalizeCompanyProfileRow(savedRow || { ...existingRow, ...payload }, companyId)
      });
    }

    return sendJson(res, 405, { success: false, error: "Método não permitido" });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    return sendJson(res, 500, { success: false, error: extracted.message });
  }
};
