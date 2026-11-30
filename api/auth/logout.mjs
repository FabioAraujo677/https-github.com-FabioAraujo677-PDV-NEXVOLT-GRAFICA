import {
  applySameHostCors,
  getResolvedSuperdbKey,
  getSuperdbProject,
  getSuperdbUrl,
  parseBodySafe,
  sendJson
} from "../_lib/superdb.mjs";

export default async function handler(req, res) {
  if (applySameHostCors(req, res)) return;

  try {
    const body = await parseBodySafe(req);
    const authHeader = typeof req.headers?.authorization === "string" ? req.headers.authorization : "";
    const key = getResolvedSuperdbKey();
    const project = getSuperdbProject(key);

    if (authHeader) {
      await fetch(`${getSuperdbUrl()}/auth/v1/signout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authHeader,
          apikey: key,
          ...(project ? { "X-SuperDB-Project": project } : {})
        },
        body: JSON.stringify({
          refresh_token: body.refresh_token || undefined,
          scope: body.scope || "local"
        })
      }).catch(() => null);
    }

    return sendJson(res, 200, { success: true });
  } catch {
    return sendJson(res, 200, { success: true });
  }
}
