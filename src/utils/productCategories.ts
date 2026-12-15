import type React from "react";
import { BusinessSegment, CatalogProduct, inferProductSegment } from "../types";
import { loadProductSegmentMap } from "./segmentStorage";
import {
  dbSaveCatalogProduct,
  isSuperDbConfigured,
  notifyRealtimeSync,
} from "../superdb";

export interface PapelariaProductMeta {
  barcode?: string;
  category?: string;
  pdvColor?: string;
  segmento?: BusinessSegment;
}

export const normalizeCategoryKey = (val: string): string =>
  String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const INVALID_CATEGORY_SCOPE = new Set([
  "",
  "global",
  "default",
  "general",
  "null",
  "undefined",
  "none",
  "nan",
]);

function isValidCategoryScope(companyScopeId?: string | null): boolean {
  if (typeof companyScopeId !== "string") return false;
  const trimmed = companyScopeId.trim();
  return trimmed.length > 0 && !INVALID_CATEGORY_SCOPE.has(trimmed.toLowerCase());
}

export const getCategoryStorageKey = (companyScopeId: string): string =>
  isValidCategoryScope(companyScopeId) ? `NUCLEO_PAPELARIA_CATEGORIES_${companyScopeId.trim()}` : "";

export const getMetaStorageKey = (companyScopeId: string): string =>
  isValidCategoryScope(companyScopeId) ? `NUCLEO_PAPELARIA_META_${companyScopeId.trim()}` : "";

export const loadCustomCategories = (companyScopeId: string): string[] => {
  const key = getCategoryStorageKey(companyScopeId);
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.map((c) => String(c || "").trim()).filter(Boolean)
      : [];
  } catch {
    return [];
  }
};

export const saveCustomCategories = (
  companyScopeId: string,
  categories: string[]
): string[] => {
  const seen = new Map<string, string>();
  categories.forEach((raw) => {
    const clean = String(raw || "").trim();
    if (!clean) return;
    const key = normalizeCategoryKey(clean);
    if (key === "todas" || key === "todos" || key === "geral") return;
    if (!seen.has(key)) seen.set(key, clean);
  });
  const deduped = Array.from(seen.values());
  const storageKey = getCategoryStorageKey(companyScopeId);
  if (storageKey) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(deduped));
    } catch {}
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("categories_updated"));
  }
  return deduped;
};

export const loadProductMetaMap = (
  companyScopeId: string
): Record<string, PapelariaProductMeta> => {
  const key = getMetaStorageKey(companyScopeId);
  if (!key) return {};
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

export const saveProductMetaMap = (
  companyScopeId: string,
  metaMap: Record<string, PapelariaProductMeta>
): void => {
  const key = getMetaStorageKey(companyScopeId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(metaMap));
  } catch {}
};

export const resolveProductCategory = (
  product: CatalogProduct,
  metaMap?: Record<string, PapelariaProductMeta>
): string => {
  const meta = metaMap ? metaMap[String(product.id)] : undefined;
  const raw = String(
    meta?.category || product.categoria || product.category || "Geral"
  ).trim();
  return raw || "Geral";
};

export const resolveProductSegment = (
  product: CatalogProduct,
  metaMap?: Record<string, PapelariaProductMeta>,
  companyScopeId?: string
): BusinessSegment => {
  const meta = metaMap ? metaMap[String(product.id)] : undefined;
  const segCache = companyScopeId ? loadProductSegmentMap(companyScopeId)[String(product.id)] : undefined;
  return inferProductSegment(product, meta?.segmento ?? segCache);
};

export const buildAvailableCategories = (
  products: CatalogProduct[],
  customCategories: string[],
  metaMap?: Record<string, PapelariaProductMeta>
): string[] => {
  const seen = new Map<string, string>();
  seen.set("geral", "Geral");

  const addCat = (raw?: string) => {
    const clean = String(raw || "").trim();
    if (!clean) return;
    const key = normalizeCategoryKey(clean);
    if (key === "todas" || key === "todos" || key === "geral") return;
    if (!seen.has(key)) seen.set(key, clean);
  };

  (Array.isArray(products) ? products : []).forEach((p) => {
    const meta = metaMap ? metaMap[String(p.id)] : undefined;
    addCat(meta?.category || p.categoria || p.category);
  });
  (Array.isArray(customCategories) ? customCategories : []).forEach((c) =>
    addCat(c)
  );

  const others = Array.from(seen.entries())
    .filter(([key]) => key !== "geral")
    .map(([, label]) => label)
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  return ["Todas", "Geral", ...others];
};

export async function deleteCategoryAndReassignProducts(params: {
  categoryToDelete: string;
  companyScopeId: string;
  catalogProducts: CatalogProduct[];
  customCategories: string[];
  metaMap: Record<string, PapelariaProductMeta>;
  setCatalogProducts: React.Dispatch<React.SetStateAction<CatalogProduct[]>>;
  onCategoriesChange: (next: string[]) => void;
  onMetaMapChange: (next: Record<string, PapelariaProductMeta>) => void;
}): Promise<{ success: boolean; movedCount: number; error?: string }> {
  const {
    categoryToDelete,
    companyScopeId,
    catalogProducts,
    customCategories,
    metaMap,
    setCatalogProducts,
    onCategoriesChange,
    onMetaMapChange,
  } = params;

  const targetKey = normalizeCategoryKey(categoryToDelete);
  if (!targetKey || targetKey === "todas" || targetKey === "geral") {
    return {
      success: false,
      movedCount: 0,
      error: "A categoria padrão 'Geral' não pode ser excluída.",
    };
  }

  const affectedProducts = (Array.isArray(catalogProducts) ? catalogProducts : []).filter(
    (p) => normalizeCategoryKey(resolveProductCategory(p, metaMap)) === targetKey
  );

  // Persist reassignment to SuperDB first when connected
  if (
    affectedProducts.length > 0 &&
    isSuperDbConfigured() &&
    companyScopeId &&
    companyScopeId !== "global"
  ) {
    for (const prod of affectedProducts) {
      const updatedProd: CatalogProduct = {
        ...prod,
        category: "Geral",
        categoria: "Geral",
      };
      const res = await dbSaveCatalogProduct(updatedProd, companyScopeId);
      if (!res.success) {
        return {
          success: false,
          movedCount: 0,
          error:
            res.error ||
            `Erro ao mover produto "${prod.description}" para Geral no SuperDB.`,
        };
      }
    }
    notifyRealtimeSync(companyScopeId, "products_updated", {
      reassignedCategory: categoryToDelete,
    });
  }

  // Update local metaMap
  const nextMeta = { ...metaMap };
  affectedProducts.forEach((p) => {
    const id = String(p.id);
    nextMeta[id] = {
      ...(nextMeta[id] || {}),
      category: "Geral",
    };
  });
  Object.keys(nextMeta).forEach((id) => {
    if (normalizeCategoryKey(nextMeta[id]?.category || "") === targetKey) {
      nextMeta[id] = { ...nextMeta[id], category: "Geral" };
    }
  });
  saveProductMetaMap(companyScopeId, nextMeta);
  onMetaMapChange(nextMeta);

  // Update customCategories
  const nextCustom = saveCustomCategories(
    companyScopeId,
    customCategories.filter((c) => normalizeCategoryKey(c) !== targetKey)
  );
  onCategoriesChange(nextCustom);

  // Update React catalogProducts & localStorage cache
  if (affectedProducts.length > 0) {
    setCatalogProducts((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const updated = list.map((p) =>
        normalizeCategoryKey(resolveProductCategory(p, metaMap)) === targetKey
          ? { ...p, category: "Geral", categoria: "Geral" }
          : p
      );
      try {
        if (isValidCategoryScope(companyScopeId)) {
          localStorage.setItem(`NUCLEO_PRODUCTS_${companyScopeId.trim()}`, JSON.stringify(updated));
        }
        localStorage.removeItem("NUCLEO_PRODUCTS");
      } catch {}
      return updated;
    });
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("products_updated"));
    }
  }

  return { success: true, movedCount: affectedProducts.length };
}
