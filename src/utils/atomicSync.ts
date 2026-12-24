/**
 * Atomic multi-device synchronization helpers.
 *
 * Prevents stale background polling reads from overwriting in-flight writes
 * or clobbering newer edits between PC, tablet, and mobile:
 *  - Tracks `pendingWrites` globally across SuperDB mutation calls.
 *  - Merges local and remote arrays by `id`, always keeping the version with
 *    the newest timestamp (`updated_at` -> `created_at` -> `date`).
 *  - Supports paginated initial loads (e.g., 150 most recent sales) by
 *    preserving older cached records until full history is explicitly fetched.
 */

let pendingWritesCounter = 0;

export function beginPendingWrite(): void {
  pendingWritesCounter += 1;
}

export function endPendingWrite(): void {
  pendingWritesCounter = Math.max(0, pendingWritesCounter - 1);
}

export function getPendingWritesCount(): number {
  return pendingWritesCounter;
}

export function hasPendingWrites(): boolean {
  return pendingWritesCounter > 0;
}

export function getRecordTimestampMs(record: any): number {
  if (!record || typeof record !== "object") return 0;
  const raw =
    record.updated_at ||
    record.updatedAt ||
    record.created_at ||
    record.createdAt ||
    record.date ||
    0;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : 0;
  const parsed = new Date(raw).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function mergeRecordsByIdLatest<T extends { id: string }>(
  localItems: T[],
  remoteItems: T[],
  options?: { keepLocalOnly?: boolean }
): T[] {
  const keepLocalOnly = options?.keepLocalOnly !== false;
  const mergedMap = new Map<string, T>();

  const safeRemote = Array.isArray(remoteItems) ? remoteItems : [];
  const safeLocal = Array.isArray(localItems) ? localItems : [];

  for (const r of safeRemote) {
    if (!r || !r.id) continue;
    mergedMap.set(String(r.id), r);
  }

  for (const l of safeLocal) {
    if (!l || !l.id) continue;
    const id = String(l.id);
    const existingRemote = mergedMap.get(id);

    if (!existingRemote) {
      if (keepLocalOnly) {
        mergedMap.set(id, l);
      }
      continue;
    }

    const localTs = getRecordTimestampMs(l);
    const remoteTs = getRecordTimestampMs(existingRemote);

    // Always keep whichever copy carries the newer timestamp (strictly newer local wins)
    if (localTs > remoteTs) {
      mergedMap.set(id, l);
    }
  }

  const result = Array.from(mergedMap.values());
  result.sort((a, b) => getRecordTimestampMs(b) - getRecordTimestampMs(a));
  return result;
}
