import {
  BusinessSegment,
  ExpenseSegment,
  normalizeBusinessSegment,
  normalizeExpenseSegment,
} from "../types";

export const getProductSegmentStorageKey = (companyScopeId: string): string =>
  `NUCLEO_PRODUCT_SEGMENTS_${companyScopeId || "global"}`;

export const getExpenseSegmentStorageKey = (companyScopeId: string): string =>
  `NUCLEO_EXPENSE_SEGMENTS_${companyScopeId || "global"}`;

export const loadProductSegmentMap = (
  companyScopeId: string
): Record<string, BusinessSegment> => {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(getProductSegmentStorageKey(companyScopeId));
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
  try {
    localStorage.setItem(
      getProductSegmentStorageKey(companyScopeId),
      JSON.stringify(map)
    );
  } catch {}
};

export const setProductSegmentInCache = (
  companyScopeId: string,
  productId: string,
  segmento?: BusinessSegment | null
): void => {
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
  try {
    const raw = localStorage.getItem(getExpenseSegmentStorageKey(companyScopeId));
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
  try {
    localStorage.setItem(
      getExpenseSegmentStorageKey(companyScopeId),
      JSON.stringify(map)
    );
  } catch {}
};

export const setExpenseSegmentInCache = (
  companyScopeId: string,
  expenseId: string,
  segmento?: ExpenseSegment | null
): void => {
  const norm = normalizeExpenseSegment(segmento);
  if (!expenseId || !norm) return;
  const current = loadExpenseSegmentMap(companyScopeId);
  if (current[expenseId] === norm) return;
  current[expenseId] = norm;
  saveExpenseSegmentMap(companyScopeId, current);
};
