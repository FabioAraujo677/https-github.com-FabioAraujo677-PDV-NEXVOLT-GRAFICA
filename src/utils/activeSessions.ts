import { User } from "../types";
import { getSuperdb, isSuperDbConfigured } from "../services/superdb";
import { isSoundEffectsEnabled } from "./globalFeedback";

export type DeviceType = "desktop" | "tablet" | "mobile";

export interface ActiveSessionRecord {
  id: string;
  user_id: string;
  email: string;
  user_name: string;
  device_id: string;
  device_name: string;
  device_type: DeviceType;
  location: string;
  logged_in_at: string;
  last_seen_at: string;
  is_active: boolean;
  revoked_at?: string | null;
}

export interface FetchSessionsResult {
  sessions: ActiveSessionRecord[];
  currentRevoked: boolean;
  tableMissing: boolean;
}

const DEVICE_ID_STORAGE_KEY = "NUCLEO_DEVICE_UNIQUE_ID";
const LOGIN_TIME_SESSION_KEY = "NUCLEO_CURRENT_SESSION_LOGGED_IN_AT";
const LOCATION_CACHE_KEY = "NUCLEO_APPROX_LOCATION_CACHE";

export const ONLINE_WINDOW_MS = 2 * 60 * 1000; // 2 minutos
export const HEARTBEAT_INTERVAL_MS = 45 * 1000; // 45 segundos
export const POLL_INTERVAL_MS = 12 * 1000; // 12 segundos

const TABLE_NAME = "sessoes_ativas";

let cachedLocationPromise: Promise<string> | null = null;
let lastKnownTableMissing = false;

function generateUuidFallback(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "dev-xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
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

export function getSessionRowId(userId: string, deviceId: string): string {
  return `${userId.trim()}__${deviceId.trim()}`;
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

export function detectDeviceInfo(): { deviceName: string; deviceType: DeviceType } {
  if (typeof navigator === "undefined") {
    return { deviceName: "Computador • Navegador", deviceType: "desktop" };
  }

  const ua = navigator.userAgent || "";
  const lower = ua.toLowerCase();
  const maxTouch = Number(navigator.maxTouchPoints || 0);
  const width = typeof window !== "undefined" ? window.innerWidth : 1280;

  let os = "Dispositivo";
  let deviceType: DeviceType = "desktop";

  if (/ipad/.test(lower) || (/macintosh/.test(lower) && maxTouch > 1)) {
    os = "iPad";
    deviceType = "tablet";
  } else if (/iphone|ipod/.test(lower)) {
    os = "iPhone";
    deviceType = "mobile";
  } else if (/android/.test(lower)) {
    if (/mobile/.test(lower) && width < 768) {
      os = "Android";
      deviceType = "mobile";
    } else {
      os = "Android Tablet";
      deviceType = "tablet";
    }
  } else if (/windows/.test(lower)) {
    os = "Windows";
    deviceType = "desktop";
  } else if (/mac os x|macintosh/.test(lower)) {
    os = "Mac";
    deviceType = "desktop";
  } else if (/cros/.test(lower)) {
    os = "Chromebook";
    deviceType = "desktop";
  } else if (/linux/.test(lower)) {
    os = "Linux";
    deviceType = "desktop";
  }

  let browser = "Navegador";
  if (/edg\//i.test(ua)) browser = "Edge";
  else if (/opr\//i.test(ua) || /opera/i.test(ua)) browser = "Opera";
  else if (/samsungbrowser/i.test(ua)) browser = "Samsung Internet";
  else if (/chrome|crios/i.test(ua)) browser = "Chrome";
  else if (/firefox|fxios/i.test(ua)) browser = "Firefox";
  else if (/safari/i.test(ua)) browser = "Safari";

  return { deviceName: `${os} • ${browser}`, deviceType };
}

export async function getApproximateLocation(): Promise<string> {
  if (typeof window === "undefined") return "Localização não identificada";

  try {
    const cached = window.sessionStorage.getItem(LOCATION_CACHE_KEY);
    if (cached && cached.trim()) return cached.trim();
  } catch {
    // ignore storage errors
  }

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

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || "").toUpperCase();
  const msg = String(error.message || error.details || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("relation \"sessoes_ativas\"") ||
    msg.includes("404")
  );
}

export function isSessionOnline(
  session: ActiveSessionRecord,
  nowMs = Date.now()
): boolean {
  if (!session || session.is_active === false || session.revoked_at) {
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
  const { deviceName, deviceType } = detectDeviceInfo();
  const nowIso = new Date().toISOString();
  return {
    id: getSessionRowId(userId, deviceId),
    user_id: userId,
    email: String(user.email || user.username || "").trim(),
    user_name: String(user.name || user.username || "Usuário").trim(),
    device_id: deviceId,
    device_name: deviceName,
    device_type: deviceType,
    location,
    logged_in_at: getOrCreateLoggedInAt(userId),
    last_seen_at: nowIso,
    is_active: true,
    revoked_at: null,
  };
}

/**
 * Registers or refreshes the current browser/device heartbeat strictly under `user.id`.
 * Never blocks UI rendering and silently handles missing table until SQL is applied.
 */
export async function upsertCurrentSessionHeartbeat(
  user: User,
  options?: { isFreshLogin?: boolean; location?: string }
): Promise<{ ok: boolean; tableMissing: boolean; record: ActiveSessionRecord }> {
  const userId = String(user?.id || "").trim();
  const localRecord = buildLocalCurrentSession(
    user,
    options?.location || "Identificando região..."
  );

  if (!userId || !isSuperDbConfigured()) {
    return { ok: false, tableMissing: false, record: localRecord };
  }

  const client = getSuperdb();
  if (!client) {
    return { ok: false, tableMissing: false, record: localRecord };
  }

  try {
    const nowIso = new Date().toISOString();
    const payload: Record<string, any> = {
      id: localRecord.id,
      user_id: userId,
      email: localRecord.email,
      user_name: localRecord.user_name,
      device_id: localRecord.device_id,
      device_name: localRecord.device_name,
      device_type: localRecord.device_type,
      location:
        options?.location && options.location !== "Identificando região..."
          ? options.location
          : localRecord.location,
      logged_in_at: localRecord.logged_in_at,
      last_seen_at: nowIso,
      is_active: true,
      revoked_at: null,
      updated_at: nowIso,
    };

    // On normal heartbeat (not fresh login), verify this device was NOT revoked first
    if (!options?.isFreshLogin && !lastKnownTableMissing) {
      const { data: existing, error: selErr } = await client
        .from(TABLE_NAME)
        .select("id, user_id, is_active, revoked_at")
        .eq("user_id", userId)
        .eq("id", localRecord.id)
        .maybeSingle();

      if (selErr && isMissingTableError(selErr)) {
        lastKnownTableMissing = true;
        return { ok: false, tableMissing: true, record: localRecord };
      }

      if (existing && (existing.is_active === false || existing.revoked_at)) {
        return {
          ok: false,
          tableMissing: false,
          record: {
            ...localRecord,
            is_active: false,
            revoked_at: existing.revoked_at || nowIso,
          },
        };
      }
    }

    const { error } = await client
      .from(TABLE_NAME)
      .upsert(payload, { onConflict: "id" });

    if (error) {
      if (isMissingTableError(error)) {
        lastKnownTableMissing = true;
        return { ok: false, tableMissing: true, record: localRecord };
      }
      return { ok: false, tableMissing: false, record: localRecord };
    }

    lastKnownTableMissing = false;
    return { ok: true, tableMissing: false, record: { ...localRecord, ...payload } };
  } catch {
    return { ok: false, tableMissing: lastKnownTableMissing, record: localRecord };
  }
}

/**
 * Fetches ONLY active/recent sessions strictly matching `user.id`.
 * Also checks whether the current device itself was remotely disconnected.
 */
export async function fetchOnlineSessionsForUser(
  user: User
): Promise<FetchSessionsResult> {
  const userId = String(user?.id || "").trim();
  const deviceId = getOrCreateDeviceId();
  const currentRowId = getSessionRowId(userId, deviceId);

  if (!userId || !isSuperDbConfigured()) {
    return {
      sessions: userId ? [buildLocalCurrentSession(user)] : [],
      currentRevoked: false,
      tableMissing: false,
    };
  }

  const client = getSuperdb();
  if (!client) {
    return {
      sessions: [buildLocalCurrentSession(user)],
      currentRevoked: false,
      tableMissing: false,
    };
  }

  try {
    const { data, error } = await client
      .from(TABLE_NAME)
      .select(
        "id, user_id, email, user_name, device_id, device_name, device_type, location, logged_in_at, last_seen_at, is_active, revoked_at"
      )
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false });

    if (error) {
      if (isMissingTableError(error)) {
        lastKnownTableMissing = true;
        return {
          sessions: [buildLocalCurrentSession(user)],
          currentRevoked: false,
          tableMissing: true,
        };
      }
      return {
        sessions: [buildLocalCurrentSession(user)],
        currentRevoked: false,
        tableMissing: lastKnownTableMissing,
      };
    }

    lastKnownTableMissing = false;
    const rows: ActiveSessionRecord[] = (Array.isArray(data) ? data : []).filter(
      (row: any) => String(row?.user_id || "").trim() === userId
    );

    const ownRow = rows.find(
      (row) => row.id === currentRowId || row.device_id === deviceId
    );
    const currentRevoked = Boolean(
      ownRow && (ownRow.is_active === false || ownRow.revoked_at)
    );

    const nowMs = Date.now();
    const onlineSessions = rows.filter((row) => isSessionOnline(row, nowMs));

    // Ensure current device stays visible right after login while heartbeat commits
    if (
      !currentRevoked &&
      !onlineSessions.some((row) => row.device_id === deviceId)
    ) {
      onlineSessions.unshift(buildLocalCurrentSession(user));
    }

    // Sort: current device first, then most recently seen
    onlineSessions.sort((a, b) => {
      if (a.device_id === deviceId && b.device_id !== deviceId) return -1;
      if (b.device_id === deviceId && a.device_id !== deviceId) return 1;
      return Date.parse(b.last_seen_at || "") - Date.parse(a.last_seen_at || "");
    });

    return {
      sessions: onlineSessions,
      currentRevoked,
      tableMissing: false,
    };
  } catch {
    return {
      sessions: [buildLocalCurrentSession(user)],
      currentRevoked: false,
      tableMissing: lastKnownTableMissing,
    };
  }
}

/**
 * Remotely disconnects another device strictly belonging to the same `user_id`.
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
    const nowIso = new Date().toISOString();
    const { error } = await client
      .from(TABLE_NAME)
      .update({
        is_active: false,
        revoked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("user_id", safeUserId)
      .eq("id", targetSession.id);

    if (error) {
      if (isMissingTableError(error)) {
        return {
          success: false,
          error: "Tabela sessoes_ativas ainda não foi criada no SuperDB.",
        };
      }
      return { success: false, error: "Não foi possível desconectar o aparelho." };
    }

    return { success: true };
  } catch {
    return { success: false, error: "Erro de rede ao desconectar aparelho." };
  }
}

/**
 * Marks the current device session as inactive when the user signs out.
 */
export async function markCurrentSessionLoggedOut(userId?: string | null): Promise<void> {
  const safeUserId = String(userId || "").trim();
  if (!safeUserId || !isSuperDbConfigured()) return;

  const client = getSuperdb();
  if (!client) return;

  try {
    const deviceId = getOrCreateDeviceId();
    const rowId = getSessionRowId(safeUserId, deviceId);
    const nowIso = new Date().toISOString();
    await client
      .from(TABLE_NAME)
      .update({
        is_active: false,
        revoked_at: nowIso,
        updated_at: nowIso,
      })
      .eq("user_id", safeUserId)
      .eq("id", rowId);
    try {
      window.sessionStorage.removeItem(`${LOGIN_TIME_SESSION_KEY}_${safeUserId}`);
    } catch {}
  } catch {
    // Non-blocking best-effort cleanup
  }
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

    playNote(880, 0, 0.11); // A5
    playNote(1174.66, 0.11, 0.18); // D6
    playNote(1567.98, 0.22, 0.24); // G6

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay restrictions safely
  }
}
