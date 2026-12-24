import { User } from "../types";
import { getSuperdb, isSuperDbConfigured } from "../services/superdb";
import { isSoundEffectsEnabled } from "./globalFeedback";

export type DeviceType = "desktop" | "tablet" | "mobile";

export interface ActiveSessionRecord {
  id?: string;
  user_id: string;
  email: string;
  device_id: string;
  device_name: string;
  location: string;
  logged_in_at: string;
  last_seen_at: string;
  force_logout: boolean;
}

export interface FetchSessionsResult {
  sessions: ActiveSessionRecord[];
  currentRevoked: boolean;
}

const DEVICE_ID_STORAGE_KEY = "NUCLEO_DEVICE_UNIQUE_ID";
const LOGIN_TIME_SESSION_KEY = "NUCLEO_CURRENT_SESSION_LOGGED_IN_AT";
const FRESH_LOGIN_TS_KEY = "NUCLEO_FRESH_LOGIN_TS";
const LOCATION_CACHE_KEY = "NUCLEO_APPROX_LOCATION_CACHE";
export const ACTIVE_SESSIONS_PING_KEY = "NUCLEO_ACTIVE_SESSIONS_PING";

export const REMOTE_LOGOUT_NOTICE =
  "Sua sessão foi encerrada remotamente pelo administrador.";

export const ONLINE_WINDOW_MS = 5 * 60 * 1000; // 5 minutos
export const HEARTBEAT_INTERVAL_MS = 30 * 1000; // 30 segundos
export const POLL_INTERVAL_MS = 15 * 1000; // 15 segundos

const TABLE_NAME = "sessoes_ativas";

let cachedLocationPromise: Promise<string> | null = null;

function generateUuidFallback(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateDeviceId(): string {
  if (typeof window === "undefined") return "server-device";
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const created = generateUuidFallback();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return generateUuidFallback();
  }
}

export function markFreshLoginStarted(userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(FRESH_LOGIN_TS_KEY, String(Date.now()));
    if (userId) {
      window.sessionStorage.setItem(
        `${LOGIN_TIME_SESSION_KEY}_${String(userId).trim()}`,
        new Date().toISOString()
      );
    }
  } catch {}
}

function isWithinFreshLoginWindow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(FRESH_LOGIN_TS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts) || Date.now() - ts > 15 * 1000) {
      window.sessionStorage.removeItem(FRESH_LOGIN_TS_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function clearFreshLoginFlag(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(FRESH_LOGIN_TS_KEY);
  } catch {}
}

export function notifyActiveSessionsPing(userId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ACTIVE_SESSIONS_PING_KEY,
      JSON.stringify({ userId: userId || "", ts: Date.now() })
    );
  } catch {}
}

function getOrCreateLoggedInAt(userId: string): string {
  const fallback = new Date().toISOString();
  if (typeof window === "undefined") return fallback;
  try {
    const key = `${LOGIN_TIME_SESSION_KEY}_${userId}`;
    const existing = window.sessionStorage.getItem(key);
    if (existing && !Number.isNaN(Date.parse(existing))) {
      return existing;
    }
    window.sessionStorage.setItem(key, fallback);
    return fallback;
  } catch {
    return fallback;
  }
}

export function isPrimaryOrMasterAdmin(user?: User | null): boolean {
  if (!user) return false;
  const email = String(user.email || "").trim().toLowerCase();
  if (email === "vendas.impactodigital2@gmail.com") return true;

  const role = String(user.role || user.cargo || "").trim().toLowerCase();
  if (
    role === "atendente" ||
    role === "seller" ||
    role === "operador" ||
    role === "sub_usuario"
  ) {
    return false;
  }
  if (role === "master") return true;

  const userId = String(user.id || "").trim();
  const ownerId = String(user.owner_id || "").trim();
  if (ownerId && ownerId !== userId && role !== "administrador" && user.is_admin !== true) {
    return false;
  }

  return (
    role === "admin" ||
    role === "administrador" ||
    user.is_admin === true ||
    !ownerId ||
    ownerId === userId
  );
}

export function inferDeviceTypeFromName(deviceName?: string | null): DeviceType {
  const lower = String(deviceName || "").toLowerCase();
  if (lower.includes("ipad") || lower.includes("tablet")) return "tablet";
  if (lower.includes("celular") || lower.includes("iphone") || lower.includes("ipod")) {
    return "mobile";
  }
  if (lower.includes("android") && !lower.includes("tablet")) return "mobile";
  return "desktop";
}

export function detectDeviceInfo(): { deviceName: string; deviceType: DeviceType } {
  if (typeof navigator === "undefined") {
    return { deviceName: "Computador PC • Navegador", deviceType: "desktop" };
  }

  const ua = navigator.userAgent || "";
  const lower = ua.toLowerCase();
  const maxTouch = Number(navigator.maxTouchPoints || 0);
  const width = typeof window !== "undefined" ? window.innerWidth : 1280;
  const minScreen =
    typeof window !== "undefined" && window.screen
      ? Math.min(window.screen.width || width, window.screen.height || width)
      : width;

  let deviceLabel = "Computador PC";
  let deviceType: DeviceType = "desktop";

  if (/ipad/.test(lower) || (/macintosh/.test(lower) && maxTouch > 1)) {
    deviceLabel = "iPad";
    deviceType = "tablet";
  } else if (/iphone|ipod/.test(lower)) {
    deviceLabel = "Celular (iPhone)";
    deviceType = "mobile";
  } else if (/android/.test(lower)) {
    const isPhone = /mobile/.test(lower) && minScreen < 600 && width < 768;
    if (isPhone) {
      deviceLabel = "Celular (Android)";
      deviceType = "mobile";
    } else {
      deviceLabel = "Tablet Android";
      deviceType = "tablet";
    }
  } else if (/linux/.test(lower) && maxTouch > 1) {
    // Android tablets in Chrome "Desktop site" mode report Linux + maxTouchPoints > 1
    deviceLabel = "Tablet Android";
    deviceType = "tablet";
  } else if (/windows/.test(lower)) {
    deviceLabel = "Computador PC (Windows)";
    deviceType = "desktop";
  } else if (/mac os x|macintosh/.test(lower)) {
    deviceLabel = "Computador PC (Mac)";
    deviceType = "desktop";
  } else if (/cros/.test(lower)) {
    deviceLabel = "Computador PC (Chromebook)";
    deviceType = "desktop";
  } else if (/linux/.test(lower)) {
    deviceLabel = "Computador PC (Linux)";
    deviceType = "desktop";
  }

  let browser = "Navegador";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/safari/i.test(ua)) browser = "Safari";

  return { deviceName: `${deviceLabel} • ${browser}`, deviceType };
}

export async function getApproximateLocation(): Promise<string> {
  if (typeof window === "undefined") return "Localização não identificada";

  try {
    const cached = window.sessionStorage.getItem(LOCATION_CACHE_KEY);
    if (cached && cached.trim()) return cached.trim();
  } catch {}

  if (cachedLocationPromise) return cachedLocationPromise;

  cachedLocationPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch("https://get.geojs.io/v1/ip/geo.json", {
        method: "GET",
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) return "Brasil • Região não identificada";
      const data = await res.json();
      const city = typeof data?.city === "string" ? data.city.trim() : "";
      const region = typeof data?.region === "string" ? data.region.trim() : "";
      const country = typeof data?.country === "string" ? data.country.trim() : "";
      const label = [city, region || country].filter(Boolean).join(", ");
      const safeLabel = label || "Brasil • Região não identificada";
      try {
        window.sessionStorage.setItem(LOCATION_CACHE_KEY, safeLabel);
      } catch {}
      return safeLabel;
    } catch {
      return "Localização não identificada";
    } finally {
      window.clearTimeout(timeoutId);
    }
  })();

  return cachedLocationPromise;
}

export function isSessionOnline(
  session: ActiveSessionRecord,
  nowMs = Date.now()
): boolean {
  if (!session || session.force_logout === true) {
    return false;
  }
  const seenMs = Date.parse(session.last_seen_at || "");
  if (Number.isNaN(seenMs)) return false;
  return nowMs - seenMs <= ONLINE_WINDOW_MS;
}

export function buildLocalCurrentSession(
  user: User,
  location = "Identificando região..."
): ActiveSessionRecord {
  const userId = String(user.id || "").trim();
  const deviceId = getOrCreateDeviceId();
  const { deviceName } = detectDeviceInfo();
  const nowIso = new Date().toISOString();
  return {
    id: `${userId}_${deviceId}`,
    user_id: userId,
    email: String(user.email || user.username || "").trim(),
    device_id: deviceId,
    device_name: deviceName,
    location,
    logged_in_at: getOrCreateLoggedInAt(userId),
    last_seen_at: nowIso,
    force_logout: false,
  };
}

async function resolveRlsSafeUserId(client: any, user: User): Promise<string> {
  const fallbackId = String(user?.id || "").trim();
  try {
    if (client?.auth && typeof client.auth.getSession === "function") {
      const { data } = await client.auth.getSession();
      const authUid = String(data?.session?.user?.id || "").trim();
      if (authUid) {
        return authUid;
      }
    }
  } catch {}
  return fallbackId;
}

/**
 * Registers or refreshes the current browser/device heartbeat in `sessoes_ativas`
 * strictly under `String(user.id)` (aligned with `auth.uid()` under RLS),
 * using `onConflict: 'user_id,device_id'`.
 * Logs any SuperDB error with `console.error` and falls back to `select` + `insert`/`update`.
 */
export async function upsertCurrentSessionHeartbeat(
  user: User,
  options?: { isFreshLogin?: boolean; location?: string }
): Promise<{ ok: boolean; forcedLogout: boolean; record: ActiveSessionRecord }> {
  const fallbackUserId = String(user?.id || "").trim();
  const isFresh = Boolean(options?.isFreshLogin) || isWithinFreshLoginWindow();
  const localRecord = buildLocalCurrentSession(
    user,
    options?.location || "Identificando região..."
  );

  if (!fallbackUserId || !isSuperDbConfigured()) {
    return { ok: false, forcedLogout: false, record: localRecord };
  }

  const client = getSuperdb();
  if (!client) {
    return { ok: false, forcedLogout: false, record: localRecord };
  }

  try {
    const userId = await resolveRlsSafeUserId(client, user);
    if (!userId) {
      return { ok: false, forcedLogout: false, record: localRecord };
    }

    // On periodic heartbeats (not during a fresh login window),
    // verify first that this device was NOT flagged for force_logout.
    if (!isFresh) {
      const { data: existingRows } = await client
        .from(TABLE_NAME)
        .select("id, user_id, device_id, force_logout")
        .eq("user_id", userId)
        .eq("device_id", localRecord.device_id)
        .limit(1);

      const existingCheck = Array.isArray(existingRows) ? existingRows[0] : null;
      if (existingCheck && existingCheck.force_logout === true) {
        return {
          ok: false,
          forcedLogout: true,
          record: {
            ...localRecord,
            user_id: userId,
            id: existingCheck.id || localRecord.id,
            force_logout: true,
          },
        };
      }
    }

    const nowIso = new Date().toISOString();
    const payload = {
      user_id: userId,
      email: localRecord.email,
      device_id: localRecord.device_id,
      device_name: localRecord.device_name,
      location:
        options?.location && options.location !== "Identificando região..."
          ? options.location
          : localRecord.location,
      logged_in_at: localRecord.logged_in_at,
      last_seen_at: nowIso,
      force_logout: false,
    };

    const { error: upsertError } = await client
      .from(TABLE_NAME)
      .upsert(payload, { onConflict: "user_id,device_id" });

    if (!upsertError) {
      if (isFresh) clearFreshLoginFlag();
      notifyActiveSessionsPing(userId);
      return {
        ok: true,
        forcedLogout: false,
        record: { ...localRecord, ...payload },
      };
    }

    console.error("[ActiveSessions] Erro no upsert em sessoes_ativas:", upsertError);

    // Fallback: explicit select + update / insert
    const { data: existingRows, error: selectErr } = await client
      .from(TABLE_NAME)
      .select("id, device_id")
      .eq("user_id", userId)
      .eq("device_id", localRecord.device_id)
      .limit(1);

    if (selectErr) {
      console.error("[ActiveSessions] Erro no fallback SELECT sessoes_ativas:", selectErr);
      return { ok: false, forcedLogout: false, record: localRecord };
    }

    const existing = Array.isArray(existingRows) ? existingRows[0] : null;
    if (existing?.id) {
      const { error: updateErr } = await client
        .from(TABLE_NAME)
        .update({
          email: payload.email,
          device_name: payload.device_name,
          location: payload.location,
          logged_in_at: payload.logged_in_at,
          last_seen_at: nowIso,
          force_logout: false,
        })
        .eq("user_id", userId)
        .eq("device_id", localRecord.device_id);

      if (updateErr) {
        console.error("[ActiveSessions] Erro no fallback UPDATE sessoes_ativas:", updateErr);
        return { ok: false, forcedLogout: false, record: localRecord };
      }
      if (isFresh) clearFreshLoginFlag();
      notifyActiveSessionsPing(userId);
      return {
        ok: true,
        forcedLogout: false,
        record: { ...localRecord, ...payload, id: existing.id },
      };
    }

    // Try insert letting PostgreSQL generate `id` (supports TEXT/UUID/BIGSERIAL defaults)
    const { error: insertErr } = await client.from(TABLE_NAME).insert(payload);

    if (insertErr) {
      const generatedId = generateUuidFallback();
      const { error: retryInsertErr } = await client
        .from(TABLE_NAME)
        .insert({ id: generatedId, ...payload });
      if (retryInsertErr) {
        console.error("[ActiveSessions] Erro no fallback INSERT sessoes_ativas:", retryInsertErr);
        return { ok: false, forcedLogout: false, record: localRecord };
      }
      if (isFresh) clearFreshLoginFlag();
      notifyActiveSessionsPing(userId);
      return {
        ok: true,
        forcedLogout: false,
        record: { ...localRecord, ...payload, id: generatedId },
      };
    }

    if (isFresh) clearFreshLoginFlag();
    notifyActiveSessionsPing(userId);
    return {
      ok: true,
      forcedLogout: false,
      record: { ...localRecord, ...payload },
    };
  } catch (err) {
    console.error("[ActiveSessions] Exceção ao registrar sessão ativa:", err);
    return { ok: false, forcedLogout: false, record: localRecord };
  }
}

/**
 * Fetches all active sessions strictly matching `user_id` and `force_logout = false`
 * filtered to devices seen within the last 5 minutes, while simultaneously checking
 * whether the current device received `force_logout = true`.
 */
export async function fetchOnlineSessionsForUser(
  user: User
): Promise<FetchSessionsResult> {
  const fallbackUserId = String(user?.id || "").trim();
  const deviceId = getOrCreateDeviceId();

  if (!fallbackUserId || !isSuperDbConfigured()) {
    return {
      sessions: fallbackUserId ? [buildLocalCurrentSession(user)] : [],
      currentRevoked: false,
    };
  }

  const client = getSuperdb();
  if (!client) {
    return {
      sessions: [buildLocalCurrentSession(user)],
      currentRevoked: false,
    };
  }

  try {
    const userId = await resolveRlsSafeUserId(client, user);
    if (!userId) {
      return {
        sessions: [buildLocalCurrentSession(user)],
        currentRevoked: false,
      };
    }

    const activeRes = await client
      .from(TABLE_NAME)
      .select("*")
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false });

    if (activeRes.error) {
      console.error("[ActiveSessions] Erro ao buscar sessoes_ativas:", activeRes.error);
      return {
        sessions: [buildLocalCurrentSession(user)],
        currentRevoked: false,
      };
    }

    const rows: ActiveSessionRecord[] = (
      Array.isArray(activeRes.data) ? activeRes.data : []
    ).filter((row: any) => String(row?.user_id || "").trim() === userId);

    const ownRow = rows.find((r) => r.device_id === deviceId);
    const currentRevoked =
      !isWithinFreshLoginWindow() &&
      Boolean(ownRow && ownRow.force_logout === true);

    const nowMs = Date.now();
    const onlineMap = new Map<string, ActiveSessionRecord>();
    for (const row of rows) {
      if (!row.device_id) continue;
      if (row.force_logout === true) continue;
      if (!isSessionOnline(row, nowMs)) continue;
      const existing = onlineMap.get(row.device_id);
      if (
        !existing ||
        Date.parse(row.last_seen_at || "") > Date.parse(existing.last_seen_at || "")
      ) {
        onlineMap.set(row.device_id, {
          ...row,
          force_logout: false,
        });
      }
    }

    if (!currentRevoked && !onlineMap.has(deviceId)) {
      onlineMap.set(deviceId, buildLocalCurrentSession({ ...user, id: userId }));
    }

    const onlineSessions = Array.from(onlineMap.values());
    onlineSessions.sort((a, b) => {
      if (a.device_id === deviceId && b.device_id !== deviceId) return -1;
      if (b.device_id === deviceId && a.device_id !== deviceId) return 1;
      return Date.parse(b.last_seen_at || "") - Date.parse(a.last_seen_at || "");
    });

    return {
      sessions: onlineSessions,
      currentRevoked,
    };
  } catch (err) {
    console.error("[ActiveSessions] Exceção ao listar sessoes_ativas:", err);
    return {
      sessions: [buildLocalCurrentSession(user)],
      currentRevoked: false,
    };
  }
}

/**
 * Subscribes to SuperDB Realtime changes on `sessoes_ativas` filtered by `user_id`,
 * triggering immediate forced logout when `force_logout = true` targets this device
 * and triggering list refresh for new connections/disconnects.
 */
export function subscribeToActiveSessionsRealtime(
  userId: string,
  currentDeviceId: string,
  handlers: {
    onForceLogoutSelf: () => void;
    onSessionsChanged: () => void;
  }
): () => void {
  const safeUserId = String(userId || "").trim();
  if (!safeUserId || !isSuperDbConfigured()) return () => {};

  const client = getSuperdb();
  if (!client || typeof client.channel !== "function") return () => {};

  try {
    const channel = client
      .channel(`sessoes_ativas_${safeUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: TABLE_NAME,
          filter: `user_id=eq.${safeUserId}`,
        },
        (payload: any) => {
          const row = payload?.new || payload?.record;
          if (
            row &&
            String(row.user_id || "").trim() === safeUserId &&
            row.device_id === currentDeviceId &&
            row.force_logout === true
          ) {
            handlers.onForceLogoutSelf();
            return;
          }
          handlers.onSessionsChanged();
        }
      )
      .subscribe();

    return () => {
      try {
        if (typeof client.removeChannel === "function") {
          void client.removeChannel(channel);
        } else if (typeof channel?.unsubscribe === "function") {
          void channel.unsubscribe();
        }
      } catch {}
    };
  } catch {
    return () => {};
  }
}

/**
 * Remotely disconnects a single other device strictly belonging to the same `user_id`
 * by setting `force_logout = true`.
 */
export async function disconnectRemoteDeviceSession(
  userId: string,
  targetSession: ActiveSessionRecord
): Promise<{ success: boolean; error?: string }> {
  const safeUserId = String(userId || "").trim();
  if (!safeUserId || targetSession.user_id !== safeUserId) {
    return { success: false, error: "Acesso negado: sessão pertence a outra conta." };
  }
  if (!isSuperDbConfigured()) {
    return { success: false, error: "Banco SuperDB não configurado." };
  }

  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "Conexão SuperDB indisponível." };
  }

  try {
    const { error } = await client
      .from(TABLE_NAME)
      .update({ force_logout: true })
      .eq("user_id", safeUserId)
      .eq("device_id", targetSession.device_id);

    if (error) {
      console.error("[ActiveSessions] Erro ao desconectar aparelho:", error);
      return { success: false, error: "Não foi possível desconectar o aparelho." };
    }

    return { success: true };
  } catch {
    return { success: false, error: "Erro de rede ao desconectar aparelho." };
  }
}

/**
 * Remotely disconnects ALL other devices strictly belonging to the same `user_id`
 * by setting `force_logout = true` where `device_id != currentDeviceId`.
 */
export async function disconnectAllOtherDeviceSessions(
  userId: string,
  currentDeviceId: string
): Promise<{ success: boolean; error?: string }> {
  const safeUserId = String(userId || "").trim();
  const safeDeviceId = String(currentDeviceId || "").trim();
  if (!safeUserId || !safeDeviceId) {
    return { success: false, error: "Sessão atual não identificada." };
  }
  if (!isSuperDbConfigured()) {
    return { success: false, error: "Banco SuperDB não configurado." };
  }

  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "Conexão SuperDB indisponível." };
  }

  try {
    const { error } = await client
      .from(TABLE_NAME)
      .update({ force_logout: true })
      .eq("user_id", safeUserId)
      .neq("device_id", safeDeviceId);

    if (error) {
      console.error("[ActiveSessions] Erro ao desconectar todos os aparelhos:", error);
      return {
        success: false,
        error: "Não foi possível desconectar os outros aparelhos.",
      };
    }

    return { success: true };
  } catch {
    return {
      success: false,
      error: "Erro de rede ao desconectar os outros aparelhos.",
    };
  }
}

/**
 * Marks the current device session with `force_logout = true` on clean sign-out
 * so it disappears from online lists immediately.
 */
export async function markCurrentSessionLoggedOut(
  userId?: string | null
): Promise<void> {
  const safeUserId = String(userId || "").trim();
  if (!safeUserId || !isSuperDbConfigured()) return;

  const client = getSuperdb();
  if (!client) return;

  try {
    const resolvedUid =
      (await resolveRlsSafeUserId(client, { id: safeUserId } as User)) || safeUserId;
    const deviceId = getOrCreateDeviceId();
    await client
      .from(TABLE_NAME)
      .update({ force_logout: true })
      .eq("user_id", resolvedUid)
      .eq("device_id", deviceId);
    notifyActiveSessionsPing(resolvedUid);
    try {
      window.sessionStorage.removeItem(`${LOGIN_TIME_SESSION_KEY}_${safeUserId}`);
      window.sessionStorage.removeItem(FRESH_LOGIN_TS_KEY);
    } catch {}
  } catch {}
}

/**
 * Plays a short, crisp security alert chime when a new device logs into the same account.
 */
export function playNewLoginSecurityChime(): void {
  if (!isSoundEffectsEnabled() || typeof window === "undefined") return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const playNote = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const start = ctx.currentTime + startOffset;
      const end = start + duration;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    };

    playNote(880, 0, 0.11);
    playNote(1174.66, 0.11, 0.18);
    playNote(1567.98, 0.22, 0.24);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {}
}
