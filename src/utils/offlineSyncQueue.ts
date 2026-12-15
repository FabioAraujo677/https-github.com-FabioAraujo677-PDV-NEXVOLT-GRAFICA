// Lightweight offline continuity engine:
// 1. Silent background localStorage mirrors for read-only fallback if Wi-Fi drops.
// 2. offline_sync_queue used STRICTLY when !navigator.onLine or a network error occurs.
// 3. Silent automatic flush when the browser fires the 'online' event.

export type OfflineMirrorEntity =
  | "vendas"
  | "clientes"
  | "produtos"
  | "despesas"
  | "orcamentos";

export type OfflineQueueKind = "sale" | "budget" | "orcamento" | "cliente";

export interface OfflineSyncQueueItem {
  id: string;
  kind: OfflineQueueKind;
  recordId: string;
  companyId: string;
  payload: any;
  queuedAt: string;
  retries: number;
}

export const OFFLINE_QUEUE_KEY = "offline_sync_queue";
const QUEUE_EVENT_NAME = "nexvolt:offline-queue-changed";

let flushInFlight = false;

export function isBrowserOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

/**
 * Returns true if the browser is offline or the error looks like a network drop
 * (never treats validation/permission/SQL constraint errors as offline).
 */
export function isLikelyNetworkError(errOrMsg?: unknown): boolean {
  if (!isBrowserOnline()) return true;
  if (!errOrMsg) return false;
  const text = (
    typeof errOrMsg === "string"
      ? errOrMsg
      : (errOrMsg as any)?.message || String(errOrMsg)
  ).toLowerCase();

  return (
    text.includes("failed to fetch") ||
    text.includes("networkerror") ||
    text.includes("network request failed") ||
    text.includes("load failed") ||
    text.includes("err_internet_disconnected") ||
    text.includes("err_network") ||
    text.includes("err_name_not_resolved") ||
    text.includes("err_connection") ||
    text.includes("fetch failed") ||
    text.includes("timeout") ||
    text.includes("timed out") ||
    text.includes("aborterror") ||
    text.includes("offline") ||
    text.includes("sem conexão") ||
    text.includes("falha de conexão") ||
    text.includes("verifique sua conexão")
  );
}

// =========================================================================
// SILENT BACKGROUND MIRROR (non-blocking localStorage backup copy)
// =========================================================================

const INVALID_SCOPE_TOKENS = new Set([
  "",
  "default",
  "global",
  "general",
  "null",
  "undefined",
  "none",
  "nan",
]);

function isValidScopeId(companyId?: string | null): companyId is string {
  if (typeof companyId !== "string") return false;
  const trimmed = companyId.trim();
  return trimmed.length > 0 && !INVALID_SCOPE_TOKENS.has(trimmed.toLowerCase());
}

function getMirrorKey(entity: OfflineMirrorEntity, companyId?: string): string | null {
  if (!isValidScopeId(companyId)) return null;
  return `offline_mirror_${entity}_${companyId.trim()}`;
}

export function saveOfflineMirror<T>(
  entity: OfflineMirrorEntity,
  companyId: string | undefined,
  data: T[]
): void {
  if (typeof window === "undefined" || !Array.isArray(data)) return;
  const key = getMirrorKey(entity, companyId);
  if (!key) return;

  const write = () => {
    try {
      // Keep mirror compact & fast by capping extremely huge binary data URIs if needed
      const serialized = JSON.stringify(data);
      // Skip writing single mirror over ~2.5MB to never hit quota slowdown
      if (serialized.length > 2_600_000) return;
      localStorage.setItem(key, serialized);
    } catch {
      // Silently ignore quota errors so UI is never interrupted
    }
  };

  if (typeof (window as any).requestIdleCallback === "function") {
    (window as any).requestIdleCallback(write, { timeout: 2000 });
  } else {
    window.setTimeout(write, 0);
  }
}

export function loadOfflineMirror<T>(
  entity: OfflineMirrorEntity,
  companyId: string | undefined
): T[] {
  if (typeof window === "undefined") return [];
  const key = getMirrorKey(entity, companyId);
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

// =========================================================================
// OFFLINE SYNC QUEUE (offline_sync_queue) — ONLY USED ON NETWORK DROP
// =========================================================================

function readAllOfflineSyncQueue(): OfflineSyncQueueItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function getOfflineSyncQueue(companyId?: string): OfflineSyncQueueItem[] {
  if (typeof window === "undefined") return [];
  if (!isValidScopeId(companyId)) return [];
  const targetScope = companyId.trim();
  return readAllOfflineSyncQueue().filter(
    (it) => isValidScopeId(it?.companyId) && it.companyId.trim() === targetScope
  );
}

function persistOfflineSyncQueue(items: OfflineSyncQueueItem[]): void {
  if (typeof window === "undefined") return;
  try {
    if (items.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
    }
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent<{ count: number }>(QUEUE_EVENT_NAME, {
      detail: { count: items.length },
    })
  );
}

export function getOfflineSyncCount(companyId?: string): number {
  return getOfflineSyncQueue(companyId).length;
}

export function enqueueOfflineSync(params: {
  kind: OfflineQueueKind;
  recordId: string;
  companyId: string;
  payload: any;
}): OfflineSyncQueueItem {
  const safeCompanyId = isValidScopeId(params.companyId) ? params.companyId.trim() : "";
  const entry: OfflineSyncQueueItem = {
    id: `off_${params.kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: params.kind,
    recordId: params.recordId,
    companyId: safeCompanyId,
    payload: params.payload,
    queuedAt: new Date().toISOString(),
    retries: 0,
  };
  if (!safeCompanyId) {
    return entry;
  }

  const existing = readAllOfflineSyncQueue().filter((it) => isValidScopeId(it?.companyId));
  const deduped = existing.filter(
    (it) =>
      !(
        it.kind === params.kind &&
        it.recordId === params.recordId &&
        it.companyId.trim() === safeCompanyId
      )
  );

  persistOfflineSyncQueue([...deduped, entry]);
  return entry;
}

export function subscribeOfflineQueue(
  callback: (count: number) => void,
  companyId?: string
): () => void {
  if (typeof window === "undefined") return () => {};
  const notify = () => callback(getOfflineSyncCount(companyId));
  const onStorage = (e: StorageEvent) => {
    if (e.key === OFFLINE_QUEUE_KEY) notify();
  };
  window.addEventListener(QUEUE_EVENT_NAME, notify);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(QUEUE_EVENT_NAME, notify);
    window.removeEventListener("storage", onStorage);
  };
}

export interface OfflineFlushHandlers {
  saveSale: (companyId: string, sale: any) => Promise<boolean>;
  saveOrcamento: (
    record: any,
    companyId: string
  ) => Promise<{ success: boolean; error?: string }>;
  saveCliente: (
    payload: any,
    companyId: string
  ) => Promise<boolean | { success: boolean; error?: string }>;
}

export async function flushOfflineSyncQueue(
  companyId: string,
  handlers: OfflineFlushHandlers
): Promise<{ synced: number; failed: number; remaining: number }> {
  if (!isValidScopeId(companyId) || !isBrowserOnline() || flushInFlight) {
    return {
      synced: 0,
      failed: 0,
      remaining: getOfflineSyncCount(companyId),
    };
  }

  const targetScope = companyId.trim();
  const allItems = readAllOfflineSyncQueue();
  const targetItems = allItems.filter(
    (it) => isValidScopeId(it?.companyId) && it.companyId.trim() === targetScope
  );

  if (targetItems.length === 0) {
    return { synced: 0, failed: 0, remaining: 0 };
  }

  flushInFlight = true;
  let synced = 0;
  let failed = 0;
  const succeededIds = new Set<string>();
  const retriedMap = new Map<string, number>();

  try {
    for (const item of targetItems) {
      if (!isBrowserOnline()) break;
      const scope = item.companyId.trim();
      try {
        let ok = false;
        if (item.kind === "sale" || item.kind === "budget") {
          ok = await handlers.saveSale(scope, item.payload);
        } else if (item.kind === "orcamento") {
          const res = await handlers.saveOrcamento(item.payload, scope);
          ok = Boolean(res?.success);
        } else if (item.kind === "cliente") {
          const res = await handlers.saveCliente(item.payload, scope);
          ok =
            typeof res === "object" && res !== null
              ? Boolean(res.success)
              : Boolean(res);
        }

        if (ok) {
          succeededIds.add(item.id);
          synced++;
        } else {
          retriedMap.set(item.id, (item.retries || 0) + 1);
          failed++;
        }
      } catch {
        retriedMap.set(item.id, (item.retries || 0) + 1);
        failed++;
      }
    }

    // Re-read queue in case new items were enqueued during flush
    const latest = readAllOfflineSyncQueue();
    const remainingList = latest
      .filter((it) => isValidScopeId(it?.companyId) && !succeededIds.has(it.id))
      .map((it) =>
        retriedMap.has(it.id)
          ? { ...it, retries: retriedMap.get(it.id)! }
          : it
      );

    persistOfflineSyncQueue(remainingList);

    return {
      synced,
      failed,
      remaining: remainingList.filter(
        (it) => isValidScopeId(it?.companyId) && it.companyId.trim() === targetScope
      ).length,
    };
  } finally {
    flushInFlight = false;
  }
}
