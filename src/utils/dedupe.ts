export function dedupeById<T extends { id?: string | null }>(
  items: readonly T[] | null | undefined,
  options?: { keepLast?: boolean }
): T[] {
  if (!Array.isArray(items) || items.length === 0) return [];
  const keepLast = Boolean(options?.keepLast);

  if (keepLast) {
    const map = new Map<string, T>();
    const noIdItems: { idx: number; item: T }[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || typeof item !== "object") continue;
      const key = typeof item.id === "string" ? item.id.trim() : item.id != null ? String(item.id).trim() : "";
      if (!key) {
        noIdItems.push({ idx: i, item });
      } else {
        map.delete(key);
        map.set(key, item);
      }
    }
    if (noIdItems.length === 0) {
      return Array.from(map.values());
    }
    const seen = new Set<string>();
    const result: T[] = [];
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (!item || typeof item !== "object") continue;
      const key = typeof item.id === "string" ? item.id.trim() : item.id != null ? String(item.id).trim() : "";
      if (!key) {
        result.push(item);
      } else if (!seen.has(key)) {
        seen.add(key);
        result.push(item);
      }
    }
    return result.reverse();
  }

  const seen = new Set<string>();
  const result: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== "object") continue;
    const key = typeof item.id === "string" ? item.id.trim() : item.id != null ? String(item.id).trim() : "";
    if (!key) {
      result.push(item);
      continue;
    }
    if (!seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}
