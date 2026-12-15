import {
  BusinessSegment,
  ExpenseSegment,
  normalizeBusinessSegment,
  normalizeExpenseSegment,
} from "../types";

const INVALID_SEGMENT_SCOPE = new Set([
  "",
  "global",
  "default",
  "general",
  "null",
  "undefined",
  "none",
  "nan",
]);

function isValidSegmentScope(companyScopeId?: string | null): boolean {
  if (typeof companyScopeId !== "string") return false;
  const trimmed = companyScopeId.trim();
  return trimmed.length > 0 && !INVALID_SEGMENT_SCOPE.has(trimmed.toLowerCase());
}

export const getProductSegmentStorageKey = (companyScopeId: string): string =>
  isValidSegmentScope(companyScopeId) ? `NUCLEO_PRODUCT_SEGMENTS_${companyScopeId.trim()}` : "";

export const getExpenseSegmentStorageKey = (companyScopeId: string): string =>
  isValidSegmentScope(companyScopeId) ? `NUCLEO_EXPENSE_SEGMENTS_${companyScopeId.trim()}` : "";

export const loadProductSegmentMap = (
  companyScopeId: string
): Record<string, BusinessSegment> => {
  if (typeof window === "undefined") return {};
  const key = getProductSegmentStorageKey(companyScopeId);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, BusinessSegment> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const norm = normalizeBusinessSegment(v);
      if (norm) out[k] = norm;
    }
    return out;
  } catch {
    return {};
  }
};

export const saveProductSegmentMap = (
  companyScopeId: string,
  map: Record<string, BusinessSegment>
): void => {
  if (typeof window === "undefined") return;
  const key = getProductSegmentStorageKey(companyScopeId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
};

export const setProductSegmentInCache = (
  companyScopeId: string,
  productId: string,
  segmento?: BusinessSegment | null
): void => {
  if (!isValidSegmentScope(companyScopeId)) return;
  const norm = normalizeBusinessSegment(segmento);
  if (!productId || !norm) return;
  const current = loadProductSegmentMap(companyScopeId);
  if (current[productId] === norm) return;
  current[productId] = norm;
  saveProductSegmentMap(companyScopeId, current);
};

export const loadExpenseSegmentMap = (
  companyScopeId: string
): Record<string, ExpenseSegment> => {
  if (typeof window === "undefined") return {};
  const key = getExpenseSegmentStorageKey(companyScopeId);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, ExpenseSegment> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const norm = normalizeExpenseSegment(v);
      if (norm) out[k] = norm;
    }
    return out;
  } catch {
    return {};
  }
};

export const saveExpenseSegmentMap = (
  companyScopeId: string,
  map: Record<string, ExpenseSegment>
): void => {
  if (typeof window === "undefined") return;
  const key = getExpenseSegmentStorageKey(companyScopeId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
};

export const setExpenseSegmentInCache = (
  companyScopeId: string,
  expenseId: string,
  segmento?: ExpenseSegment | null
): void => {
  if (!isValidSegmentScope(companyScopeId)) return;
  const norm = normalizeExpenseSegment(segmento);
  if (!expenseId || !norm) return;
  const current = loadExpenseSegmentMap(companyScopeId);
  if (current[expenseId] === norm) return;
  current[expenseId] = norm;
  saveExpenseSegmentMap(companyScopeId, current);
};
