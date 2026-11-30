import {
  applySameHostCors,
  enrichAuthUserFromDbWithFetch,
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

  try {
    const body = await parseBodySafe(req);
    const authHeader =
      typeof req.headers?.authorization === "string" && req.headers.authorization
        ? req.headers.authorization
        : body.access_token
          ? `Bearer ${body.access_token}`
          : "";

    if (!authHeader) {
      return sendJson(res, 401, { success: false, user: null, error: "Sessão não informada." });
    }

    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);
    const upstreamRes = await fetch(`${getSuperdbUrl()}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: authHeader,
        apikey: key,
        ...(project ? { "X-SuperDB-Project": project } : {})
      }
    });

    const rawText = await upstreamRes.text();
    let payload = null;
    try {
      payload = rawText ? JSON.parse(rawText) : null;
    } catch {
      payload = null;
    }

    if (!upstreamRes.ok || !payload?.user) {
      const extracted = extractExactErrorDetails(payload ?? rawText, upstreamRes.status || 401, rawText);
      return sendJson(res, upstreamRes.status || 401, {
        success: false,
        user: null,
        error: extracted.message,
        message: extracted.message
      });
    }

    const dataPlaneToken = typeof body.data_plane_token === "string" ? body.data_plane_token : null;
    const enriched = await enrichAuthUserFromDbWithFetch(payload.user, dataPlaneToken);
    if (!enriched.dbUser) {
      await safeSyncUserRowWithFetch(enriched.user, dataPlaneToken).catch(() => null);
    }

    return sendJson(res, 200, {
      success: true,
      authUser: payload.user,
      user: enriched.user
    });
  } catch (err) {
    const extracted = extractExactErrorDetails(err, 500, err?.message);
    console.error("[Vercel /api/auth/user Exception]:", extracted.message);
    return sendJson(res, 500, {
      success: false,
      user: null,
      error: extracted.message,
      message: extracted.message
    });
  }
}
