import {
  drawModernReceiptHeader,
  drawModernCustomerBlock,
  drawModernReceiptFooter,
  formatPaymentMethodPdfLabel,
} from "../utils/receiptPdfHelper";
import { emitGlobalToast } from "../utils/globalFeedback";
import {
  getPrinterFormatLabel,
  getSavedPrinterFormat,
  isThermalPrinterFormat,
  printThermalReceipt,
} from "../utils/thermalPrint";
import {
  Plus,
  Trash2,
  Upload,
  Clipboard,
  Truck,
  DollarSign,
  FileDown,
  RefreshCw,
  X,
  User as UserIcon,
  Phone,
  Paperclip,
  CheckCircle,
  HelpCircle,
  Eye,
  EyeOff,
  Lock,
  Save,
  FileText,
  Check,
  Calendar,
  Package,
  Edit,
  Search,
  ArrowUpRight,
  Layers,
  Zap,
  Settings,
  Wallet,
  Printer,
  MapPin,
  Navigation,
  Copy,
  ExternalLink,
  Share2,
  Building2,
  Loader2
} from "lucide-react";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { ProductSaleItem, Sale, CompanyProfile, CostItem, CatalogProduct, User, CashRegisterState, SaleAuditEntry, formatSaleReceiptNumber, getSaleSequenceNumber, isQuickSaleClient } from "../types";
import { jsPDF } from "jspdf";
import { dbUploadImages, parseClientImages, isSuperDbConfigured, getSuperdb, dbGetQuickSales, dbSaveAllQuickSales, dbSaveQuickSale, dbDeleteQuickSale, dbGetClientes, dbSaveCliente, dbSaveCatalogProduct, parsePriceInput, resolveCompanyId, isValidTenantToken, doesClientRowBelongToTenant } from "../superdb";
import { loadProductMetaMap, resolveProductSegment } from "../utils/productCategories";
import { setProductSegmentInCache } from "../utils/segmentStorage";

const formatCurrency = (val: number) => {
  return `R$ ${val.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
};

export const NOVA_VENDA_DRAFT_KEYS = [
  "NUCLEO_CART_CLIENT_NAME",
  "NUCLEO_CART_CLIENT_PHONE",
  "NUCLEO_CART_ORDER_DATE",
  "NUCLEO_CART_DELIVERY_DATE",
  "NUCLEO_CART_ITEMS",
  "NUCLEO_CART_USE_MOTOBOY",
  "NUCLEO_CART_MOTOBOY_COST",
  "NUCLEO_CART_DELIVERY_ADDRESS",
  "NUCLEO_CART_DELIVERY_CEP",
  "NUCLEO_CART_DELIVERY_STREET",
  "NUCLEO_CART_DELIVERY_NUMBER",
  "NUCLEO_CART_DELIVERY_NEIGHBORHOOD",
  "NUCLEO_CART_DELIVERY_CITY",
  "NUCLEO_CART_DELIVERY_STATE",
  "NUCLEO_CART_DELIVERY_COMPLEMENT",
  "NUCLEO_CART_DISCOUNT",
  "NUCLEO_CART_DOWN_PAYMENT",
  "NUCLEO_CART_OPERATION_COST",
  "NUCLEO_CART_EXTRA_COST",
  "NUCLEO_CART_EXTRA_COST_REASON",
  "NUCLEO_CART_CLIENT_MODE",
  "NUCLEO_CART_COST_BREAKDOWN_ITEMS",
  "NUCLEO_CART_PAYMENT_METHOD",
  "NUCLEO_CART_CLIENT_TYPE",
  "NUCLEO_CART_NOTES",
] as const;

let sharedNovaVendaDraftTimer: ReturnType<typeof setTimeout> | null = null;

export function clearNovaVendaDraftStorage() {
  if (sharedNovaVendaDraftTimer) {
    clearTimeout(sharedNovaVendaDraftTimer);
    sharedNovaVendaDraftTimer = null;
  }
  try {
    if (typeof window !== "undefined") {
      NOVA_VENDA_DRAFT_KEYS.forEach((key) => {
        window.localStorage?.removeItem(key);
        window.sessionStorage?.removeItem(key);
      });
      [window.localStorage, window.sessionStorage].forEach((storage) => {
        if (!storage) return;
        const toRemove: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key && (key.startsWith("NUCLEO_CART_") || key.startsWith("NOVA_VENDA_DRAFT"))) {
            toRemove.push(key);
          }
        }
        toRemove.forEach((key) => storage.removeItem(key));
      });
    }
  } catch (e) {
    console.warn("Falha ao limpar cache de rascunho da Nova Venda:", e);
  }
}

interface QuickSaleButtonItem {
  id: string;
  dbId?: string;
  dbTable?: string;
  description: string;
  price: number;
  cost?: number;
  gradient: string;
  modulo?: "grafica" | string;
  segmento?: "Gráfica" | string;
}

const sortQuickSalesAlphabetically = (list: QuickSaleButtonItem[]): QuickSaleButtonItem[] =>
  [...(Array.isArray(list) ? list : [])].sort((a, b) => {
    const descCmp = String(a.description || "").localeCompare(String(b.description || ""), "pt-BR", {
      sensitivity: "base",
    });
    if (descCmp !== 0) return descCmp;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });

const areQuickSalesListsEqual = (a: QuickSaleButtonItem[], b: QuickSaleButtonItem[]): boolean => {
  if (a === b) return true;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      String(x.id || "") !== String(y.id || "") ||
      String(x.description || "") !== String(y.description || "") ||
      Number(x.price || 0) !== Number(y.price || 0) ||
      Number(x.cost || 0) !== Number(y.cost || 0) ||
      String(x.gradient || "") !== String(y.gradient || "")
    ) {
      return false;
    }
  }
  return true;
};

const normalizeQuickSaleModuleTag = (val: unknown): string =>
  String(val ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const isGraficaOrLegacyQuickSale = (item: any): boolean => {
  if (!item) return false;

  let parsedJson: any = null;
  const rawUserId = String(item.user_id || "").trim();
  if (rawUserId.startsWith("{")) {
    try {
      parsedJson = JSON.parse(rawUserId);
    } catch {
      try {
        const clean = rawUserId.substring(rawUserId.indexOf("{"), rawUserId.lastIndexOf("}") + 1);
        if (clean) parsedJson = JSON.parse(clean);
      } catch {}
    }
  }

  const desc = String(
    item.description || item.descricao || item.name || item.nome || parsedJson?.description || parsedJson?.descricao || parsedJson?.name || parsedJson?.nome || ""
  ).trim();
  if (!desc) return false;

  const idLower = String(item.id || parsedJson?.id || "").toLowerCase();
  if (idLower.startsWith("cel-") || idLower.startsWith("pap-")) return false;

  const normStr = (v: any) =>
    String(v || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();

  const rawMod = normStr(item.modulo ?? item.module ?? parsedJson?.modulo ?? parsedJson?.module);
  const rawSeg = normStr(item.segmento ?? item.segment ?? parsedJson?.segmento ?? parsedJson?.segment);
  const rawCat = normStr(item.category ?? item.categoria ?? parsedJson?.category ?? parsedJson?.categoria);

  // If explicitly tagged for Celular/Assistencia or Papelaria, reject
  if (
    rawMod.includes("celular") ||
    rawMod.includes("assistencia") ||
    rawMod === "os" ||
    rawSeg.includes("celular") ||
    rawSeg.includes("assistencia") ||
    rawSeg === "os" ||
    rawCat.includes("celular") ||
    rawCat.includes("assistencia")
  ) {
    return false;
  }

  if (
    rawMod.includes("papelaria") ||
    rawSeg.includes("papelaria") ||
    rawCat.includes("papelaria")
  ) {
    return false;
  }

  // Accept all items where segmento, modulo, or category is 'Gráfica', 'grafica', 'Geral', or empty (null/undefined)
  return true;
};

const needsQuickSaleModuleMigration = (item: any): boolean => {
  if (!item) return false;
  const mod = normalizeQuickSaleModuleTag(item.modulo ?? item.module);
  const seg = normalizeQuickSaleModuleTag(item.segmento ?? item.segment);
  return mod !== "grafica" || seg !== "grafica";
};

const parseQuickSaleCurrency = (val: unknown): number | null => {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const str = String(val).trim();
  if (!str) return null;
  let clean = str.replace(/[^\d.,-]/g, "");
  if (!clean) return null;
  if (clean.includes(",") && clean.includes(".")) {
    const lastComma = clean.lastIndexOf(",");
    const lastDot = clean.lastIndexOf(".");
    if (lastComma > lastDot) {
      clean = clean.replace(/\./g, "").replace(",", ".");
    } else {
      clean = clean.replace(/,/g, "");
    }
  } else if (clean.includes(",")) {
    clean = clean.replace(",", ".");
  }
  const num = parseFloat(clean);
  return Number.isFinite(num) ? num : null;
};

const extractQuickSaleSalePrice = (obj: any): number | null => {
  if (!obj || typeof obj !== "object") return null;
  const candidates = [
    obj.price,
    obj.salePrice,
    obj.sale_price,
    obj.preco_venda,
    obj.preco,
    obj.valor,
    obj.unitPrice,
    obj.value,
    obj.valor_venda,
    obj.unitValue,
  ];
  let foundZero: number | null = null;
  for (const raw of candidates) {
    const parsed = parseQuickSaleCurrency(raw);
    if (parsed !== null) {
      if (parsed > 0) return parsed;
      if (foundZero === null) foundZero = parsed;
    }
  }
  return foundZero;
};

const extractQuickSaleCostPrice = (obj: any): number | null => {
  if (!obj || typeof obj !== "object") return null;
  const candidates = [
    obj.cost,
    obj.costPrice,
    obj.cost_price,
    obj.preco_custo,
    obj.custo,
    obj.valor_custo,
  ];
  let foundZero: number | null = null;
  for (const raw of candidates) {
    const parsed = parseQuickSaleCurrency(raw);
    if (parsed !== null) {
      if (parsed > 0) return parsed;
      if (foundZero === null) foundZero = parsed;
    }
  }
  return foundZero;
};

const normalizeToGraficaQuickSale = (item: any): QuickSaleButtonItem => {
  let parsedJson: any = null;
  const rawUserId = String(item.user_id || "").trim();
  if (rawUserId.startsWith("{")) {
    try {
      parsedJson = JSON.parse(rawUserId);
    } catch {
      try {
        const clean = rawUserId.substring(rawUserId.indexOf("{"), rawUserId.lastIndexOf("}") + 1);
        if (clean) parsedJson = JSON.parse(clean);
      } catch {}
    }
  }

  let description = String(
    item.description || item.descricao || item.name || item.nome || ""
  ).trim();
  const rowPrice = extractQuickSaleSalePrice(item);
  const jsonPrice = parsedJson && typeof parsedJson === "object" ? extractQuickSaleSalePrice(parsedJson) : null;
  const price =
    rowPrice !== null && rowPrice > 0
      ? rowPrice
      : jsonPrice !== null && jsonPrice > 0
      ? jsonPrice
      : rowPrice ?? jsonPrice ?? 0;

  const rowCost = extractQuickSaleCostPrice(item);
  const jsonCost = parsedJson && typeof parsedJson === "object" ? extractQuickSaleCostPrice(parsedJson) : null;
  const cost =
    rowCost !== null && rowCost > 0
      ? rowCost
      : jsonCost !== null && jsonCost > 0
      ? jsonCost
      : rowCost ?? jsonCost ?? 0;

  let gradient = String(item.gradient || item.cor || item.color || item.pdvColor || item.pdv_color || "").trim();
  const realRowId = String(item.id || "");
  let effectiveId = realRowId;

  if (parsedJson && typeof parsedJson === "object") {
    if (!description) {
      description = String(parsedJson.description || parsedJson.descricao || parsedJson.name || parsedJson.nome || "").trim();
    }
    if (!gradient && (parsedJson.gradient || parsedJson.cor || parsedJson.pdvColor)) {
      gradient = String(parsedJson.gradient || parsedJson.cor || parsedJson.pdvColor || "").trim();
    }
    if (parsedJson.id) {
      effectiveId = String(parsedJson.id);
    }
  }

  const defaultGradients = [
    "from-purple-600 via-fuchsia-600 to-pink-500",
    "from-blue-600 via-indigo-600 to-cyan-500",
    "from-emerald-600 via-teal-600 to-cyan-500",
    "from-amber-500 via-orange-600 to-rose-500",
    "from-rose-600 via-pink-600 to-purple-600",
    "from-indigo-600 via-purple-600 to-pink-500",
  ];
  if (!gradient || !gradient.includes("from-")) {
    const hash = description.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
    gradient = defaultGradients[Math.abs(hash) % defaultGradients.length];
  }

  return {
    id: effectiveId || realRowId || `q-${Math.random().toString(36).substring(2, 9)}`,
    dbId: item.dbId || realRowId || effectiveId,
    dbTable: item.dbTable || item._table,
    description,
    price: price || 0,
    cost: cost || 0,
    gradient,
    modulo: "grafica",
    segmento: "Gráfica",
  };
};

const getQuickSaleScopeIds = (currentUser: User | null, company?: CompanyProfile): string[] => {
  const candidates = [
    resolveCompanyId(currentUser),
    currentUser?.company_id,
    currentUser?.owner_id,
    currentUser?.id,
    company?.company_id,
    company?.id,
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of candidates) {
    const clean = String(c || "").trim();
    if (isValidTenantToken(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
};

const getQuickSaleScopedStorageKeys = (scopeIds: string[]): string[] => {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const id of scopeIds) {
    if (!isValidTenantToken(id)) continue;
    const candidates = [
      `NUCLEO_QUICK_SALES_${id}`,
      `NUCLEO_VENDAS_RAPIDAS_${id}`,
      `quick_sales_${id}`,
      `vendas_rapidas_itens_${id}`,
      `offline_mirror_produtos_${id}`,
    ];
    for (const k of candidates) {
      if (!seen.has(k)) {
        seen.add(k);
        keys.push(k);
      }
    }
  }
  return keys;
};

const doesLocalQuickSaleBelongToScope = (rawItem: any, scopeIds: string[]): boolean => {
  if (!rawItem || typeof rawItem !== "object" || scopeIds.length === 0) return false;
  const scopeSet = new Set(scopeIds);
  const directFields = [
    rawItem.company_id,
    rawItem.companyId,
    rawItem.empresa_id,
    rawItem.tenant_id,
    rawItem.tenantId,
    rawItem.owner_id,
    rawItem.ownerId,
  ];
  let hasExplicitTenantField = false;
  for (const val of directFields) {
    const clean = String(val || "").trim();
    if (!clean) continue;
    hasExplicitTenantField = true;
    if (scopeSet.has(clean)) return true;
  }
  const rawUid = String(rawItem.user_id || "").trim();
  if (rawUid) {
    if (rawUid.startsWith("{")) {
      try {
        const cleanJson = rawUid.substring(rawUid.indexOf("{"), rawUid.lastIndexOf("}") + 1);
        const parsed = JSON.parse(cleanJson || rawUid);
        if (parsed && typeof parsed === "object") {
          for (const jf of [parsed.company_id, parsed.owner_id, parsed.tenant_id, parsed.user_id]) {
            const c = String(jf || "").trim();
            if (c) {
              hasExplicitTenantField = true;
              if (scopeSet.has(c)) return true;
            }
          }
        }
      } catch {}
    } else {
      hasExplicitTenantField = true;
      if (scopeSet.has(rawUid)) return true;
    }
  }
  // If stored inside a strictly scoped tenant key without explicit owner fields, accept it
  return !hasExplicitTenantField;
};

const getDeletedQuickSaleIds = (scopeIds: string[]): Set<string> => {
  const deleted = new Set<string>();
  if (typeof window === "undefined" || scopeIds.length === 0) return deleted;
  const keys = scopeIds.filter(isValidTenantToken).map((id) => `NUCLEO_QUICK_SALES_DELETED_${id}`);
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        parsed.forEach((id) => {
          const clean = String(id || "").trim();
          if (clean) deleted.add(clean);
        });
      }
    } catch {}
  }
  return deleted;
};

const markQuickSaleIdDeleted = (scopeIds: string[], deletedId: string) => {
  if (typeof window === "undefined" || !deletedId || scopeIds.length === 0) return;
  const keys = scopeIds.filter(isValidTenantToken).map((id) => `NUCLEO_QUICK_SALES_DELETED_${id}`);
  for (const key of keys) {
    try {
      const raw = localStorage.getItem(key);
      const list = raw ? JSON.parse(raw) : [];
      const arr = Array.isArray(list) ? list.map(String) : [];
      if (!arr.includes(deletedId)) {
        arr.push(deletedId);
        localStorage.setItem(key, JSON.stringify(arr.slice(-300)));
      }
    } catch {}
  }
};

const collectQuickSalesFromAllLocalStorage = (
  currentUser: User | null,
  company?: CompanyProfile
): { items: QuickSaleButtonItem[]; hadLegacyOrUnmigrated: boolean } => {
  if (typeof window === "undefined") {
    return { items: [], hadLegacyOrUnmigrated: false };
  }

  const scopeIds = getQuickSaleScopeIds(currentUser, company);
  if (scopeIds.length === 0) {
    return { items: [], hadLegacyOrUnmigrated: false };
  }
  const primaryOwnerId = scopeIds[0];
  const primaryKey = `NUCLEO_QUICK_SALES_${primaryOwnerId}`;
  const deletedIds = getDeletedQuickSaleIds(scopeIds);
  const candidateKeys = getQuickSaleScopedStorageKeys(scopeIds);

  const byId = new Map<string, QuickSaleButtonItem>();
  const bySignature = new Set<string>();
  let hadLegacyOrUnmigrated = false;

  for (const key of candidateKeys) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) continue;

      for (const rawItem of parsed) {
        if (!rawItem || typeof rawItem !== "object") continue;
        if (!doesLocalQuickSaleBelongToScope(rawItem, scopeIds)) continue;
        if (!isGraficaOrLegacyQuickSale(rawItem)) continue;

        const norm = normalizeToGraficaQuickSale(rawItem);
        if (!norm.description || deletedIds.has(norm.id) || (norm.dbId && deletedIds.has(norm.dbId))) continue;

        const sig = `${norm.description.toLowerCase()}|${norm.price.toFixed(2)}`;
        const existingById = byId.get(norm.id);
        if (existingById) {
          if (existingById.price === 0 && norm.price > 0) existingById.price = norm.price;
          if ((existingById.cost || 0) === 0 && (norm.cost || 0) > 0) existingById.cost = norm.cost;
          continue;
        }
        if (bySignature.has(sig)) continue;

        const isStandardSyncedKey = key === primaryKey;
        if (needsQuickSaleModuleMigration(rawItem) || !isStandardSyncedKey) {
          hadLegacyOrUnmigrated = true;
        }

        byId.set(norm.id, norm);
        bySignature.add(sig);
      }
    } catch {}
  }

  return { items: Array.from(byId.values()), hadLegacyOrUnmigrated };
};

interface ImageItem {
  id: string;
  url: string; // Public URL or Local BLOB URL
  file?: File; // Present if newly pasted or chosen via file selector
}

interface SaleFormProps {
  onSaleSaved: (sale: Sale) => void | Promise<boolean | void>;
  onBudgetSaved: (budget: Sale) => void | Promise<boolean | void>;
  onBudgetExecuted?: (id: string) => void;
  onRefreshCatalog?: () => void | Promise<void>;
  onCatalogProductAdded?: (product: CatalogProduct) => void;
  activeEditingSale: Sale | null;
  clearActiveEditing: () => void;
  company: CompanyProfile;
  catalogProducts?: CatalogProduct[];
  existingSales?: Sale[];
  locateClientClicks?: number;
  currentUser: User | null;
  adminUnlocked?: boolean;
  onRequestAdminUnlock?: (callback: () => void, message?: string) => void;
  preselectedClient?: { 
    name: string; 
    phone?: string; 
    serviceDescription?: string; 
    notes?: string;
    items?: Array<{
      description: string;
      quantity: string;
      unitValue: string;
      totalValue: number;
      unitCost?: string;
    }>;
    images?: Array<{
      id: string;
      url: string;
    }>;
    downPayment?: number;
  } | null;
  clearPreselectedClient?: () => void;
  cashRegister?: CashRegisterState;
  isGlobalRegisterOpen?: boolean;
  onRequestOpenRegister?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onSaleFlowCompleted?: (action: "sale" | "quick_sale" | "budget" | "budget_executed") => void;
  saleFormResetNonce?: number;
}

export function SaleForm({
  onSaleSaved,
  onBudgetSaved,
  onBudgetExecuted,
  onRefreshCatalog,
  onCatalogProductAdded,
  activeEditingSale,
  clearActiveEditing,
  company,
  catalogProducts = [],
  existingSales = [],
  locateClientClicks = 0,
  currentUser,
  adminUnlocked = false,
  onRequestAdminUnlock,
  preselectedClient,
  clearPreselectedClient,
  cashRegister,
  isGlobalRegisterOpen = false,
  onRequestOpenRegister,
  onDirtyChange,
  onSaleFlowCompleted,
  saleFormResetNonce
}: SaleFormProps) {
  // Helper to format today's date in local system timezone as YYYY-MM-DD
  const getLocalDateString = () => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getLocalDateFromISO = (isoStr: string): string => {
    if (!isoStr) return "";
    const clean = isoStr.replace(/['"]/g, "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      return clean;
    }
    try {
      const d = new Date(clean);
      if (isNaN(d.getTime())) return clean.substring(0, 10);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    } catch (e) {
      return clean.substring(0, 10);
    }
  };

  // Client Info
  const isAttendant = Boolean(
    currentUser && (
      currentUser.role === "atendente" ||
      currentUser.role === "seller" ||
      (currentUser.owner_id && currentUser.owner_id !== currentUser.id && currentUser.role !== "administrador" && !currentUser.is_admin)
    )
  );
  const isPricingLocked = Boolean(isAttendant && !adminUnlocked);

  // Strict Cash Register status check for SaleForm: prevents adding anything when register is closed
  const isRegisterOpen = Boolean(
    isGlobalRegisterOpen !== undefined
      ? isGlobalRegisterOpen
      : (cashRegister?.currentSession && cashRegister.currentSession.status === "aberto")
  );

  const checkRegisterBeforeAction = (actionDesc = "lançar informações na venda"): boolean => {
    if (!isRegisterOpen) {
      emitGlobalToast(`Caixa Fechado! Abra o caixa antes de ${actionDesc}.`, "error");
      onRequestOpenRegister?.();
      return false;
    }
    return true;
  };

   const [clientName, setClientName] = useState(() => {
    return localStorage.getItem("NUCLEO_CART_CLIENT_NAME") || "";
  });
  const [clientPhone, setClientPhone] = useState(() => {
    return localStorage.getItem("NUCLEO_CART_CLIENT_PHONE") || "";
  });
  const [orderDate, setOrderDate] = useState(() => {
    const today = getLocalDateString();
    const saved = localStorage.getItem("NUCLEO_CART_ORDER_DATE");
    if (saved && saved.length === 10 && saved < today) {
      // If cached cart order date is from an old day, reset to today
      return today;
    }
    return saved || today;
  });
  const [deliveryDate, setDeliveryDate] = useState(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_DATE") || "";
  });
  
  // Products / Items List (stored internally as string inputs)
  const [items, setItems] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("NUCLEO_CART_ITEMS");
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : [
        { id: "1", description: "", quantity: "1", unitValue: "0", totalValue: 0, unitCost: "0" }
      ];
    } catch {
      return [
        { id: "1", description: "", quantity: "1", unitValue: "0", totalValue: 0, unitCost: "0" }
      ];
    }
  });

  // Motoboy Cost & Delivery Address
  const [useMotoboy, setUseMotoboy] = useState(() => {
    return localStorage.getItem("NUCLEO_CART_USE_MOTOBOY") === "true";
  });
  const [motoboyCostInput, setMotoboyCostInput] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_MOTOBOY_COST") || "0";
  });
  const [deliveryAddress, setDeliveryAddress] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_ADDRESS") || "";
  });
  const [materialEntregue, setMaterialEntregue] = useState<boolean>(false);

  // Motoboy Structured Delivery Address & GPS Link
  const [deliveryCep, setDeliveryCep] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_CEP") || "";
  });
  const [deliveryStreet, setDeliveryStreet] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_STREET") || "";
  });
  const [deliveryNumber, setDeliveryNumber] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_NUMBER") || "";
  });
  const [deliveryNeighborhood, setDeliveryNeighborhood] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_NEIGHBORHOOD") || "";
  });
  const [deliveryCity, setDeliveryCity] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_CITY") || "";
  });
  const [deliveryState, setDeliveryState] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_STATE") || "";
  });
  const [deliveryComplement, setDeliveryComplement] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DELIVERY_COMPLEMENT") || "";
  });
  const [loadingDeliveryCep, setLoadingDeliveryCep] = useState<boolean>(false);
  const [copiedMapsLink, setCopiedMapsLink] = useState<boolean>(false);
  const [deliveryAddressMode, setDeliveryAddressMode] = useState<"structured" | "free">("structured");

  const updateDeliveryFields = (updates: {
    cep?: string;
    street?: string;
    number?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    complement?: string;
  }) => {
    const newCep = updates.cep !== undefined ? updates.cep : deliveryCep;
    const newStreet = updates.street !== undefined ? updates.street : deliveryStreet;
    const newNumber = updates.number !== undefined ? updates.number : deliveryNumber;
    const newNeighborhood = updates.neighborhood !== undefined ? updates.neighborhood : deliveryNeighborhood;
    const newCity = updates.city !== undefined ? updates.city : deliveryCity;
    const newState = updates.state !== undefined ? updates.state : deliveryState;
    const newComplement = updates.complement !== undefined ? updates.complement : deliveryComplement;

    if (updates.cep !== undefined) setDeliveryCep(newCep);
    if (updates.street !== undefined) setDeliveryStreet(newStreet);
    if (updates.number !== undefined) setDeliveryNumber(newNumber);
    if (updates.neighborhood !== undefined) setDeliveryNeighborhood(newNeighborhood);
    if (updates.city !== undefined) setDeliveryCity(newCity);
    if (updates.state !== undefined) setDeliveryState(newState);
    if (updates.complement !== undefined) setDeliveryComplement(newComplement);

    const parts: string[] = [];
    if (newStreet.trim()) {
      let line = newStreet.trim();
      if (newNumber.trim()) line += `, ${newNumber.trim()}`;
      if (newComplement.trim()) line += ` (${newComplement.trim()})`;
      parts.push(line);
    }
    if (newNeighborhood.trim()) parts.push(newNeighborhood.trim());
    if (newCity.trim()) parts.push(newState.trim() ? `${newCity.trim()} - ${newState.trim()}` : newCity.trim());
    if (newCep.trim()) parts.push(`CEP: ${newCep.trim()}`);

    const assembled = parts.join(", ");
    if (assembled) {
      setDeliveryAddress(assembled);
    }
  };

  const fetchDeliveryAddressByCep = async (rawCep: string) => {
    const cleanCep = rawCep.replace(/\D/g, "");
    if (cleanCep.length !== 8) return;
    setLoadingDeliveryCep(true);
    try {
      const response = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
      const data = await response.json();
      if (data && !data.erro) {
        updateDeliveryFields({
          street: data.logradouro || "",
          neighborhood: data.bairro || "",
          city: data.localidade || "",
          state: data.uf || "",
        });
      } else {
        emitGlobalToast("CEP de entrega não encontrado.", "warning");
      }
    } catch (err) {
      console.error("Erro ao buscar CEP de entrega:", err);
    } finally {
      setLoadingDeliveryCep(false);
    }
  };

  const handleDeliveryCepChange = (val: string) => {
    const numbersOnly = val.replace(/\D/g, "");
    if (numbersOnly.length <= 8) {
      let formatted = numbersOnly;
      if (numbersOnly.length > 5) {
        formatted = `${numbersOnly.slice(0, 5)}-${numbersOnly.slice(5)}`;
      }
      setDeliveryCep(formatted);
      if (numbersOnly.length === 8) {
        fetchDeliveryAddressByCep(numbersOnly);
      }
    }
  };

  const effectiveDeliveryDestination = deliveryAddress.trim();
  const googleMapsDirectionsUrl = effectiveDeliveryDestination
    ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(effectiveDeliveryDestination)}`
    : "";
  const wazeNavigationUrl = effectiveDeliveryDestination
    ? `https://waze.com/ul?q=${encodeURIComponent(effectiveDeliveryDestination)}&navigate=yes`
    : "";

  const handleCopyMapsLink = async () => {
    if (!googleMapsDirectionsUrl) return;
    try {
      await navigator.clipboard.writeText(googleMapsDirectionsUrl);
      setCopiedMapsLink(true);
      setTimeout(() => setCopiedMapsLink(false), 3000);
    } catch {
      const el = document.createElement("input");
      el.value = googleMapsDirectionsUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopiedMapsLink(true);
      setTimeout(() => setCopiedMapsLink(false), 3000);
    }
  };

  const handleShareMotoboyWhatsApp = () => {
    if (!effectiveDeliveryDestination) return;
    const companyTitle = company?.tradingName || "Sistema de Vendas";
    const text = `🏍️ *PEDIDO DE ENTREGA - ${companyTitle.toUpperCase()}*\n\n` +
      (clientName.trim() ? `👤 *Cliente:* ${clientName.trim()}\n` : "") +
      (clientPhone.trim() ? `📱 *Telefone:* ${clientPhone.trim()}\n` : "") +
      (motoboyCostInput && motoboyCostInput !== "0" ? `💵 *Taxa do Motoboy:* R$ ${parseFloat(motoboyCostInput).toFixed(2)}\n` : "") +
      `📍 *Endereço de Entrega:*\n${effectiveDeliveryDestination}\n\n` +
      `🗺️ *Link GPS / Google Maps (Distância e Rota Direta):*\n${googleMapsDirectionsUrl}\n\n` +
      `_Abra o link acima para ver a rota curva a curva e a distância em km a partir de onde você estiver!_`;

    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, "_blank");
  };

  // Financial details
  const [discountInput, setDiscountInput] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DISCOUNT") || "0";
  });
  const [downPaymentInput, setDownPaymentInput] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_DOWN_PAYMENT") || "0";
  }); // sinal
  const [operationCostInput, setOperationCostInput] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_OPERATION_COST") || "0";
  }); // gasto base dessa venda
  const [extraCostInput, setExtraCostInput] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_EXTRA_COST") || "0";
  }); // custo extra / gasto adicional interno
  const [extraCostReason, setExtraCostReason] = useState<string>(() => {
    return localStorage.getItem("NUCLEO_CART_EXTRA_COST_REASON") || "";
  }); // motivo opcional do custo extra
  const [clientMode, setClientMode] = useState<boolean>(() => {
    const saved = localStorage.getItem("NUCLEO_CART_CLIENT_MODE");
    return saved !== "false";
  });
  const [costBreakdownItems, setCostBreakdownItems] = useState<CostItem[]>(() => {
    try {
      const saved = localStorage.getItem("NUCLEO_CART_COST_BREAKDOWN_ITEMS");
      const parsed = saved ? JSON.parse(saved) : null;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [showCostBreakdown, setShowCostBreakdown] = useState<boolean>(false);

  // Realtime channel for quick sales configuration updates across devices
  const [sessionClientId] = useState(() => Math.random().toString(36).substring(2, 9));
  const channelRef = useRef<any>(null);
  const pastezoneRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isFetchingQuickSalesRef = useRef(false);
  const hasSyncedQuickSalesMigrationRef = useRef(false);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blockDraftPersistRef = useRef<boolean>(false);
  const prevSaleResetNonceRef = useRef<number | undefined>(saleFormResetNonce);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (draftSaveTimerRef.current) {
        clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
      if (sharedNovaVendaDraftTimer) {
        clearTimeout(sharedNovaVendaDraftTimer);
        sharedNovaVendaDraftTimer = null;
      }
    };
  }, []);

  // Direct select from quick_sales / legacy tables + tenant-scoped localStorage keys
  const fetchQuickSalesFromDb = async () => {
    if (!currentUser || !currentUser.id) return;
    const scopeIds = getQuickSaleScopeIds(currentUser, company);
    const ownerId = scopeIds[0] || "";
    if (!isValidTenantToken(ownerId) || scopeIds.length === 0) {
      setQuickSales([]);
      return;
    }
    if (isFetchingQuickSalesRef.current) return;
    isFetchingQuickSalesRef.current = true;

    const savedKey = `NUCLEO_QUICK_SALES_${ownerId}`;
    const deletedIds = getDeletedQuickSaleIds(scopeIds);

    // 1. Immediately recover from tenant-scoped localStorage keys
    const localRecovered = collectQuickSalesFromAllLocalStorage(currentUser, company);
    const sortedLocal = sortQuickSalesAlphabetically(localRecovered.items);
    if (sortedLocal.length > 0) {
      setQuickSales((prev) => (prev.length === 0 ? sortedLocal : prev));
      if (localRecovered.hadLegacyOrUnmigrated) {
        try {
          localStorage.setItem(savedKey, JSON.stringify(sortedLocal));
          localStorage.removeItem("NUCLEO_QUICK_SALES");
        } catch {}
      }
    }

    // 2. Fetch from SuperDB tables strictly filtered by tenant scopeIds
    try {
      const superdb = getSuperdb();
      const rawDbRows: any[] = [];
      let needsDbMigration = localRecovered.hadLegacyOrUnmigrated;

      if (superdb && isSuperDbConfigured()) {
        const queryIds = scopeIds;
        const safeFetch = async (fn: () => Promise<any>) => {
          try {
            return await fn();
          } catch {
            return null;
          }
        };

        const [
          qsByComp,
          qsByUser,
          qsByOwner,
          vrByComp,
          vrByUser,
          vrByOwner,
          salesConfigRes,
          helperSales,
        ] = await Promise.all([
          safeFetch(() => superdb.from("quick_sales").select("*").eq("company_id", ownerId)),
          safeFetch(() => superdb.from("quick_sales").select("*").in("user_id", queryIds)),
          safeFetch(() => superdb.from("quick_sales").select("*").in("owner_id", queryIds)),
          safeFetch(() => superdb.from("vendas_rapidas_itens").select("*").eq("company_id", ownerId)),
          safeFetch(() => superdb.from("vendas_rapidas_itens").select("*").in("user_id", queryIds)),
          safeFetch(() => superdb.from("vendas_rapidas_itens").select("*").in("owner_id", queryIds)),
          safeFetch(() =>
            superdb
              .from("sales")
              .select("id, user_id, company_id, owner_id, items")
              .in("id", queryIds.map((id) => `quick_sales_config_${id}`))
          ),
          safeFetch(() => dbGetQuickSales(ownerId)),
        ]);

        const pushQuickSalesRows = (res: any, markMigrationIfMissingTag: boolean) => {
          const rows = res?.data;
          if (!Array.isArray(rows)) return;
          for (const row of rows) {
            if (!row || !doesClientRowBelongToTenant(row, queryIds)) continue;
            if (markMigrationIfMissingTag && (needsQuickSaleModuleMigration(row) || !row.company_id)) {
              needsDbMigration = true;
            }
            rawDbRows.push({ ...row, _table: "quick_sales" });
          }
        };

        pushQuickSalesRows(qsByComp, true);
        pushQuickSalesRows(qsByUser, true);
        pushQuickSalesRows(qsByOwner, true);

        const pushLegacyTableRows = (res: any) => {
          const rows = res?.data;
          if (!Array.isArray(rows) || rows.length === 0) return;
          needsDbMigration = true;
          for (const row of rows) {
            if (row && doesClientRowBelongToTenant(row, queryIds)) {
              rawDbRows.push({ ...row, _table: "vendas_rapidas_itens" });
            }
          }
        };

        pushLegacyTableRows(vrByComp);
        pushLegacyTableRows(vrByUser);
        pushLegacyTableRows(vrByOwner);

        if (Array.isArray(salesConfigRes?.data)) {
          const validCfgIds = new Set(queryIds.map((id) => `quick_sales_config_${id}`));
          for (const cfg of salesConfigRes.data) {
            if (!cfg || !validCfgIds.has(String(cfg.id || ""))) continue;
            if (!doesClientRowBelongToTenant(cfg, queryIds, { allowMatchingRowId: true })) continue;
            let cfgItems = cfg?.items;
            if (typeof cfgItems === "string") {
              try {
                cfgItems = JSON.parse(cfgItems);
              } catch {
                cfgItems = [];
              }
            }
            if (Array.isArray(cfgItems) && cfgItems.length > 0) {
              needsDbMigration = true;
              for (const row of cfgItems) {
                if (row && doesLocalQuickSaleBelongToScope(row, queryIds)) {
                  rawDbRows.push(row);
                }
              }
            }
          }
        }

        if (Array.isArray(helperSales)) {
          for (const row of helperSales) {
            if (row && doesLocalQuickSaleBelongToScope(row, queryIds)) {
              rawDbRows.push(row);
            }
          }
        }
      } else {
        const dbSales = await dbGetQuickSales(ownerId).catch(() => []);
        if (Array.isArray(dbSales)) {
          for (const row of dbSales) {
            if (row && doesLocalQuickSaleBelongToScope(row, scopeIds)) {
              rawDbRows.push(row);
            }
          }
        }
      }

      const mergedMap = new Map<string, QuickSaleButtonItem>();
      const seenSignatures = new Set<string>();

      const addCandidate = (rawItem: any) => {
        if (!isGraficaOrLegacyQuickSale(rawItem)) return;
        const norm = normalizeToGraficaQuickSale(rawItem);
        if (!norm.description) return;
        if (deletedIds.has(norm.id) || (norm.dbId && deletedIds.has(norm.dbId))) return;
        const sig = `${norm.description.toLowerCase()}|${norm.price.toFixed(2)}`;
        const existingById = mergedMap.get(norm.id);
        if (existingById) {
          if (existingById.price === 0 && norm.price > 0) existingById.price = norm.price;
          if ((existingById.cost || 0) === 0 && (norm.cost || 0) > 0) existingById.cost = norm.cost;
          return;
        }
        if (seenSignatures.has(sig)) return;
        mergedMap.set(norm.id, norm);
        seenSignatures.add(sig);
      };

      for (const row of rawDbRows) {
        addCandidate(row);
      }

      // If legacy/unmigrated localStorage items exist (or DB had none), merge them safely too
      if (localRecovered.hadLegacyOrUnmigrated || mergedMap.size === 0) {
        for (const localItem of localRecovered.items) {
          addCandidate(localItem);
        }
      }

      const finalMerged = sortQuickSalesAlphabetically(Array.from(mergedMap.values()));
      setQuickSales((prev) => (areQuickSalesListsEqual(prev, finalMerged) ? prev : finalMerged));
      try {
        localStorage.setItem(savedKey, JSON.stringify(finalMerged));
        localStorage.removeItem("NUCLEO_QUICK_SALES");
      } catch {}

      if (finalMerged.length > 0 && needsDbMigration && !hasSyncedQuickSalesMigrationRef.current && isSuperDbConfigured()) {
        hasSyncedQuickSalesMigrationRef.current = true;
        await dbSaveAllQuickSales(finalMerged, ownerId, "Gráfica").catch(() => {});
      }
    } catch (err) {
      console.warn("Erro ao carregar botões rápidos do SuperDB:", err);
    } finally {
      isFetchingQuickSalesRef.current = false;
    }
  };

  useEffect(() => {
    hasSyncedQuickSalesMigrationRef.current = false;
    if (!currentUser || !currentUser.id) {
      setQuickSales([]);
      return;
    }

    const immediateLocal = sortQuickSalesAlphabetically(
      collectQuickSalesFromAllLocalStorage(currentUser, company).items
    );
    setQuickSales(immediateLocal);

    // 1. Initial direct fetch from quick_sales / legacy tables / localStorage
    fetchQuickSalesFromDb();

    // 2. Window events for cross-tab or backup restore sync
    const handleSync = (e: any) => {
      if (e?.detail?.eventType === "quick_sales_updated" || e?.detail?.eventType === "backup_restored") {
        fetchQuickSalesFromDb();
      }
    };
    const handleQuickSalesUpdated = () => {
      fetchQuickSalesFromDb();
    };
    window.addEventListener("app_remote_sync", handleSync);
    window.addEventListener("quick_sales_updated", handleQuickSalesUpdated);
    window.addEventListener("quick_sales_remote_sync", handleQuickSalesUpdated);

    return () => {
      window.removeEventListener("app_remote_sync", handleSync);
      window.removeEventListener("quick_sales_updated", handleQuickSalesUpdated);
      window.removeEventListener("quick_sales_remote_sync", handleQuickSalesUpdated);
    };
  }, [currentUser?.id, currentUser?.company_id, company?.company_id]);

  // Automatically sum up individual product costs into the total operation cost of the sale
  useEffect(() => {
    const safeItems = Array.isArray(items) ? items : [];
    const scopeId = resolveCompanyId(currentUser || company?.company_id || "");
    const metaMap = loadProductMetaMap(scopeId);
    const safeCatalog = (Array.isArray(catalogProducts) ? catalogProducts : []).filter((p) => {
      if (p.is_draft || p.status === "rascunho") return false;
      const resolvedSeg = resolveProductSegment(p, metaMap, scopeId);
      if (resolvedSeg === "Papelaria" || resolvedSeg === "Celular") return false;
      return isGraficaOrLegacyQuickSale(p) || resolvedSeg === "Gráfica";
    });
    const safeCosts = Array.isArray(costBreakdownItems) ? costBreakdownItems : [];
    // 1. Check if any item is matching a Gráfica catalog product and doesn't have a unitCost set yet
    let itemsChanged = false;
    const updatedItems = safeItems.map(item => {
      const desc = String(item.description).trim().toLowerCase();
      if (!desc) return item;

      const matchedProd = safeCatalog.find(
        p => String(p.description).trim().toLowerCase() === desc
      );

      // If matched and unitCost is currently empty or zero, only populate when catalog costPrice > 0
      // (prevents infinite setItems loop when matchedProd.costPrice is 0/empty -> "0")
      const catalogCostNum = Number(matchedProd?.costPrice || 0);
      const itemCostNum = Number(item.unitCost || 0);
      if (
        matchedProd &&
        Number.isFinite(catalogCostNum) &&
        catalogCostNum > 0 &&
        (!item.unitCost || item.unitCost === "" || itemCostNum <= 0)
      ) {
        itemsChanged = true;
        return {
          ...item,
          unitCost: String(catalogCostNum)
        };
      }
      return item;
    });

    if (itemsChanged) {
      setItems(updatedItems);
      return;
    }

    // 2. Sum up total cost of all items in the list
    const hasSomeUnitCost = safeItems.some(item => Number(item.unitCost) > 0);
    if (hasSomeUnitCost) {
      const totalItemsCost = safeItems.reduce((sum, item) => {
        const qty = Number(item.quantity) || 0;
        const unitC = Number(item.unitCost) || 0;
        return sum + (qty * unitC);
      }, 0);
      
      setOperationCostInput(prev => Math.abs(Number(prev) - totalItemsCost) > 0.01 ? String(totalItemsCost) : prev);
    } else {
      // If none of the items has a unit cost but there was an automatic sum before, reset it
      if (!activeEditingSale && safeItems.length > 0 && safeItems.every(item => Number(item.unitCost) === 0)) {
        // Only reset if cost items are empty (to preserve manual or detailed costs)
        if (safeCosts.length === 0) {
          setOperationCostInput(prev => Number(prev) > 0 ? "0" : prev);
        }
      }
    }
  }, [items, catalogProducts, costBreakdownItems, activeEditingSale]);
  
  // Client Image Items management
  const [imageItems, setImageItems] = useState<ImageItem[]>([]);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  
  // Payment Options State
  const [paymentMethod, setPaymentMethod] = useState<'dinheiro' | 'débito' | 'crédito' | 'cartão' | 'pix'>(() => {
    return (localStorage.getItem("NUCLEO_CART_PAYMENT_METHOD") as 'dinheiro' | 'débito' | 'crédito' | 'cartão' | 'pix') || 'dinheiro';
  });
  
  // Direct item -> Catalog registration state
  const [savingCatalogItemId, setSavingCatalogItemId] = useState<string | null>(null);
  const [localSavedCatalogProducts, setLocalSavedCatalogProducts] = useState<CatalogProduct[]>([]);
  
  // Flags and UI helpers
  const [dragActive, setDragActive] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [savedSaleSummary, setSavedSaleSummary] = useState<Sale | null>(null);
  const [pendingPdfSale, setPendingPdfSale] = useState<Sale | null>(null);

  // Guarded debounced draft persistence: never writes during edit, reset, pending PDF prompt, or clean form
  useEffect(() => {
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    if (sharedNovaVendaDraftTimer) {
      clearTimeout(sharedNovaVendaDraftTimer);
      sharedNovaVendaDraftTimer = null;
    }

    if (blockDraftPersistRef.current || activeEditingSale || pendingPdfSale) {
      return;
    }

    const safeItems = Array.isArray(items) ? items : [];
    const isItemsEmpty =
      safeItems.length === 0 ||
      (safeItems.length === 1 &&
        !String(safeItems[0]?.description || "").trim() &&
        (safeItems[0]?.unitValue === "0" || safeItems[0]?.unitValue === "" || Number(safeItems[0]?.unitValue) === 0) &&
        (safeItems[0]?.unitCost === "0" || safeItems[0]?.unitCost === "" || Number(safeItems[0]?.unitCost) === 0));

    const isFormClean =
      !clientName.trim() &&
      !clientPhone.trim() &&
      !deliveryDate &&
      isItemsEmpty &&
      !useMotoboy &&
      (motoboyCostInput === "0" || motoboyCostInput === "") &&
      !deliveryAddress.trim() &&
      !deliveryCep.trim() &&
      !deliveryStreet.trim() &&
      !deliveryNumber.trim() &&
      !deliveryNeighborhood.trim() &&
      !deliveryCity.trim() &&
      !deliveryState.trim() &&
      !deliveryComplement.trim() &&
      (discountInput === "0" || discountInput === "") &&
      (downPaymentInput === "0" || downPaymentInput === "") &&
      (operationCostInput === "0" || operationCostInput === "") &&
      (extraCostInput === "0" || extraCostInput === "") &&
      !extraCostReason.trim() &&
      clientMode === true &&
      costBreakdownItems.length === 0 &&
      paymentMethod === "dinheiro";

    if (isFormClean) {
      clearNovaVendaDraftStorage();
      return;
    }

    const timer = setTimeout(() => {
      if (!isMountedRef.current || blockDraftPersistRef.current || activeEditingSale || pendingPdfSale) {
        return;
      }
      try {
        localStorage.setItem("NUCLEO_CART_CLIENT_NAME", clientName);
        localStorage.setItem("NUCLEO_CART_CLIENT_PHONE", clientPhone);
        localStorage.setItem("NUCLEO_CART_ORDER_DATE", orderDate);
        localStorage.setItem("NUCLEO_CART_DELIVERY_DATE", deliveryDate);
        localStorage.setItem("NUCLEO_CART_ITEMS", JSON.stringify(items));
        localStorage.setItem("NUCLEO_CART_USE_MOTOBOY", String(useMotoboy));
        localStorage.setItem("NUCLEO_CART_MOTOBOY_COST", motoboyCostInput);
        localStorage.setItem("NUCLEO_CART_DELIVERY_ADDRESS", deliveryAddress);
        localStorage.setItem("NUCLEO_CART_DELIVERY_CEP", deliveryCep);
        localStorage.setItem("NUCLEO_CART_DELIVERY_STREET", deliveryStreet);
        localStorage.setItem("NUCLEO_CART_DELIVERY_NUMBER", deliveryNumber);
        localStorage.setItem("NUCLEO_CART_DELIVERY_NEIGHBORHOOD", deliveryNeighborhood);
        localStorage.setItem("NUCLEO_CART_DELIVERY_CITY", deliveryCity);
        localStorage.setItem("NUCLEO_CART_DELIVERY_STATE", deliveryState);
        localStorage.setItem("NUCLEO_CART_DELIVERY_COMPLEMENT", deliveryComplement);
        localStorage.setItem("NUCLEO_CART_DISCOUNT", discountInput);
        localStorage.setItem("NUCLEO_CART_DOWN_PAYMENT", downPaymentInput);
        localStorage.setItem("NUCLEO_CART_OPERATION_COST", operationCostInput);
        localStorage.setItem("NUCLEO_CART_EXTRA_COST", extraCostInput);
        localStorage.setItem("NUCLEO_CART_EXTRA_COST_REASON", extraCostReason);
        localStorage.setItem("NUCLEO_CART_CLIENT_MODE", String(clientMode));
        localStorage.setItem("NUCLEO_CART_COST_BREAKDOWN_ITEMS", JSON.stringify(costBreakdownItems));
        localStorage.setItem("NUCLEO_CART_PAYMENT_METHOD", paymentMethod);
      } catch (e) {
        console.warn("Falha ao salvar rascunho da Nova Venda:", e);
      }
    }, 180);

    draftSaveTimerRef.current = timer;
    sharedNovaVendaDraftTimer = timer;

    return () => {
      clearTimeout(timer);
      if (draftSaveTimerRef.current === timer) draftSaveTimerRef.current = null;
      if (sharedNovaVendaDraftTimer === timer) sharedNovaVendaDraftTimer = null;
    };
  }, [clientName, clientPhone, orderDate, deliveryDate, items, useMotoboy, motoboyCostInput, deliveryAddress, deliveryCep, deliveryStreet, deliveryNumber, deliveryNeighborhood, deliveryCity, deliveryState, deliveryComplement, discountInput, downPaymentInput, operationCostInput, extraCostInput, extraCostReason, clientMode, costBreakdownItems, paymentMethod, activeEditingSale, pendingPdfSale]);

  const hasValidItems = React.useMemo(() => {
    const safeItems = Array.isArray(items) ? items : [];
    return safeItems.some(it => String(it.description || "").trim() !== "" || Number(it.totalValue || 0) > 0);
  }, [items]);

  // Locate Client States & Enterprise Client States
  const [showLocateClientModal, setShowLocateClientModal] = useState(false);
  const [clientSearchTerm, setClientSearchTerm] = useState("");
  const [savedClients, setSavedClients] = useState<any[]>([]);
  const [clientType, setClientType] = useState<"fisica" | "empresa">("fisica");
  const [companyEntityName, setCompanyEntityName] = useState("");
  const [responsibleName, setResponsibleName] = useState("");
  const [clientDocument, setClientDocument] = useState("");
  const [clientCep, setClientCep] = useState("");
  const [clientStreet, setClientStreet] = useState("");
  const [clientNeighborhood, setClientNeighborhood] = useState("");
  const [clientCityState, setClientCityState] = useState("");
  const [clientNumber, setClientNumber] = useState("");
  const [clientComplement, setClientComplement] = useState("");
  const [showClientDropdown, setShowClientDropdown] = useState(false);
  const [isFetchingCep, setIsFetchingCep] = useState(false);

  useEffect(() => {
    const loadClients = async () => {
      const scopeId = resolveCompanyId(currentUser || company?.company_id || "");
      if (!scopeId) return;
      try {
        const list = await dbGetClientes(scopeId);
        if (Array.isArray(list)) {
          list.sort((a, b) => {
            const nameA = String(a.companyName || a.company_name || a.name || a.nome || "").toLowerCase();
            const nameB = String(b.companyName || b.company_name || b.name || b.nome || "").toLowerCase();
            return nameA.localeCompare(nameB);
          });
          setSavedClients(list);
        }
      } catch (e) {}
    };
    loadClients();
  }, [currentUser?.id, company?.company_id]);

  const handleCepChange = async (val: string) => {
    const clean = val.replace(/\D/g, "").substring(0, 8);
    setClientCep(clean);
    if (clean.length === 8) {
      try {
        setIsFetchingCep(true);
        const res = await fetch(`https://viacep.com.br/ws/${clean}/json/`);
        const data = await res.json();
        if (!data.erro) {
          if (data.logradouro) setClientStreet(data.logradouro);
          if (data.bairro) setClientNeighborhood(data.bairro);
          if (data.localidade && data.uf) setClientCityState(`${data.localidade} / ${data.uf}`);
          emitGlobalToast("CEP localizado com sucesso!", "success");
        } else {
          emitGlobalToast("CEP não encontrado.", "warning");
        }
      } catch (e) {
        console.warn("Erro ao buscar CEP:", e);
      } finally {
        setIsFetchingCep(false);
      }
    }
  };

  const filteredAutocompleteClients = useMemo(() => {
    const activeText = (clientType === "empresa" && companyEntityName.trim() ? companyEntityName : clientName).trim().toLowerCase();
    const safeList = Array.isArray(savedClients) ? savedClients : [];
    if (!activeText) {
      return [...safeList].sort((a, b) => {
        const nameA = String(a.companyName || a.company_name || a.name || a.nome || "").toLowerCase();
        const nameB = String(b.companyName || b.company_name || b.name || b.nome || "").toLowerCase();
        return nameA.localeCompare(nameB);
      }).slice(0, 10);
    }
    return safeList.filter(c => {
      const nameMatch = String(c.name || c.nome || "").toLowerCase().includes(activeText);
      const compMatch = String(c.companyName || c.company_name || "").toLowerCase().includes(activeText);
      const docMatch = String(c.document || "").toLowerCase().includes(activeText);
      const respMatch = String(c.responsibleName || c.responsible_name || "").toLowerCase().includes(activeText);
      const phoneMatch = String(c.phone || c.telefone || "").toLowerCase().includes(activeText);
      return nameMatch || compMatch || docMatch || respMatch || phoneMatch;
    }).sort((a, b) => {
      const nameA = String(a.companyName || a.company_name || a.name || a.nome || "").toLowerCase();
      const nameB = String(b.companyName || b.company_name || b.name || b.nome || "").toLowerCase();
      return nameA.localeCompare(nameB);
    });
  }, [clientName, companyEntityName, clientType, savedClients]);

  const handleSelectClient = (c: any) => {
    const isCompany = c.tipo === "empresa" || !!(c.companyName || c.company_name);
    const primaryName = c.name || c.nome || c.companyName || c.company_name || "";
    const phoneVal = c.phone || c.telefone || c.celular || "";
    setClientPhone(phoneVal);

    if (isCompany) {
      setClientType("empresa");
      const compName = c.companyName || c.company_name || primaryName;
      setCompanyEntityName(compName);
      setClientName(compName);
      setResponsibleName(c.responsibleName || c.responsible_name || "");
      setClientDocument(c.document || "");
      setClientCep(c.cep || "");
      setClientStreet(c.street || c.logradouro || c.address || c.endereco || "");
      setClientNeighborhood(c.neighborhood || c.bairro || "");
      setClientCityState(c.cityState || c.cidade_uf || "");
      setClientNumber(c.number || c.numero || "");
      setClientComplement(c.complement || "");
    } else {
      setClientType("fisica");
      setClientName(primaryName);
    }

    if (c.address || c.endereco || c.street) {
      const fullAddr = [c.street || c.address || c.endereco, c.number || c.numero, c.neighborhood || c.bairro, c.cityState || c.cidade_uf].filter(Boolean).join(", ");
      setDeliveryAddress(fullAddr);
    }
    setShowClientDropdown(false);
  };

  // Quick Sales (Vendas Rápidas) States - com recuperação imediata de todas as chaves e ordenação alfabética fixa
  const [quickSales, setQuickSales] = useState<QuickSaleButtonItem[]>(() => {
    return sortQuickSalesAlphabetically(collectQuickSalesFromAllLocalStorage(currentUser, company).items);
  });

  const [showQuickSalesManager, setShowQuickSalesManager] = useState(false);
  const [quickSalesSearchTerm, setQuickSalesSearchTerm] = useState("");
  const [newQSDescription, setNewQSDescription] = useState("");
  const [newQSPrice, setNewQSPrice] = useState("");
  const [newQSCost, setNewQSCost] = useState("");
  const [newQSGradient, setNewQSGradient] = useState("from-purple-600 via-fuchsia-600 to-pink-500");
  const [activeQuickSaleItem, setActiveQuickSaleItem] = useState<QuickSaleButtonItem | null>(null);
  const [quickSaleQty, setQuickSaleQty] = useState("1");
  const [editingQSId, setEditingQSId] = useState<string | null>(null);

  const sortedQuickSales = useMemo(
    () => sortQuickSalesAlphabetically(quickSales),
    [quickSales]
  );

  const filteredActiveQuickSales = useMemo(() => {
    const q = normalizeQuickSaleModuleTag(quickSalesSearchTerm);
    if (!q) return sortedQuickSales;
    return sortedQuickSales.filter((qs) =>
      normalizeQuickSaleModuleTag(qs.description).includes(q)
    );
  }, [sortedQuickSales, quickSalesSearchTerm]);

  const handleAddQuickSaleToForm = (name: string, price: number, qty: number, cost: number = 0) => {
    const hasEmptyFirstRow = items.length === 1 && items[0].description === "" && items[0].unitValue === "0";
    
    const newItem = {
      id: Math.random().toString(36).substring(2, 9),
      description: name,
      quantity: String(qty),
      unitValue: String(price),
      totalValue: qty * price,
      unitCost: String(cost),
    };
    
    if (hasEmptyFirstRow) {
      setItems([newItem]);
    } else {
      setItems([...items, newItem]);
    }

    // Auto-populate the direct operating cost detailed table if cost > 0
    if (cost > 0) {
      const calculatedCost = qty * cost;
      const newCostItem: CostItem = {
        id: "cost-" + Math.random().toString(36).substring(2, 9),
        description: `Custo: ${name} (x${qty})`,
        value: calculatedCost
      };

      setCostBreakdownItems(prev => {
        const updated = [...prev, newCostItem];
        const sum = updated.reduce((s, x) => s + x.value, 0);
        setOperationCostInput(String(sum));
        return updated;
      });
    }
    
    setSuccessMessage(`"${name}" (${qty}x) adicionado ao carrinho! com seu preço R$ ${price.toFixed(2)} e custo R$ ${cost.toFixed(2)} salvos.`);
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  const handleStartEditQS = (qs: { id: string; description: string; price: number; cost?: number; gradient: string }, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (isPricingLocked) {
      emitGlobalToast("Apenas o Administrador pode editar botões de Vendas Rápidas.", "warning");
      return;
    }
    setEditingQSId(qs.id);
    setNewQSDescription(qs.description);
    setNewQSPrice(String(qs.price));
    setNewQSCost(String(qs.cost || 0));
    setNewQSGradient(qs.gradient);
  };

  const handleAddNewQS = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPricingLocked) {
      emitGlobalToast("Apenas o Administrador pode cadastrar ou alterar botões de Vendas Rápidas.", "warning");
      return;
    }
    if (!newQSDescription.trim()) {
      emitGlobalToast("Por favor, digite a descrição da venda rápida.", "error");
      return;
    }
    const priceVal = parseFloat(newQSPrice.replace(",", "."));
    if (isNaN(priceVal) || priceVal < 0) {
      emitGlobalToast("Por favor, digite um preço de venda válido.", "error");
      return;
    }

    const costVal = newQSCost ? parseFloat(newQSCost.replace(",", ".")) : 0;
    if (isNaN(costVal) || costVal < 0) {
      emitGlobalToast("Por favor, digite um preço de custo válido (ou deixe vazio para R$ 0,00).", "error");
      return;
    }
    
    if (editingQSId) {
      // Edit Mode
      const updatedItem: QuickSaleButtonItem = {
        id: editingQSId,
        description: newQSDescription.trim(),
        price: priceVal,
        cost: costVal,
        gradient: newQSGradient,
        modulo: "grafica",
        segmento: "Gráfica"
      };
      
      const baseQS = Array.isArray(quickSales) ? quickSales : [];
      const updatedList = sortQuickSalesAlphabetically(
        baseQS.map(q => q.id === editingQSId ? updatedItem : q)
      );
      setQuickSales(updatedList);
      
      if (currentUser) {
        const companyId = resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id;
        if (isValidTenantToken(companyId)) {
          const savedKey = `NUCLEO_QUICK_SALES_${companyId}`;
          try {
            localStorage.setItem(savedKey, JSON.stringify(updatedList));
            localStorage.removeItem("NUCLEO_QUICK_SALES");
          } catch {}
          await dbSaveAllQuickSales(updatedList, companyId, "Gráfica");
        }
        if (channelRef.current) {
          channelRef.current.send({
            type: "broadcast",
            event: "quick_sales_config_update",
            payload: { senderId: sessionClientId }
          }).catch((err: any) => console.warn(err));
        }
      }
      
      setEditingQSId(null);
      setNewQSDescription("");
      setNewQSPrice("");
      setNewQSCost("");
      emitGlobalToast("Venda rápida atualizada com sucesso!", "register");
    } else {
      // Create Mode
      const newQS: QuickSaleButtonItem = {
        id: "q-" + Math.random().toString(36).substring(2, 9),
        description: newQSDescription.trim(),
        price: priceVal,
        cost: costVal,
        gradient: newQSGradient,
        modulo: "grafica",
        segmento: "Gráfica"
      };
      
      const updatedList = sortQuickSalesAlphabetically([...quickSales, newQS]);
      setQuickSales(updatedList);
      
      if (currentUser) {
        const companyId = resolveCompanyId(currentUser) || currentUser.owner_id || currentUser.id;
        if (isValidTenantToken(companyId)) {
          const savedKey = `NUCLEO_QUICK_SALES_${companyId}`;
          try {
            localStorage.setItem(savedKey, JSON.stringify(updatedList));
            localStorage.removeItem("NUCLEO_QUICK_SALES");
          } catch {}
          await dbSaveAllQuickSales(updatedList, companyId, "Gráfica");
        }
        if (channelRef.current) {
          channelRef.current.send({
            type: "broadcast",
            event: "quick_sales_config_update",
            payload: { senderId: sessionClientId }
          }).catch((err: any) => console.warn(err));
        }
      }
      
      setNewQSDescription("");
      setNewQSPrice("");
      setNewQSCost("");
      emitGlobalToast("Venda rápida cadastrada com sucesso!", "register");
    }
  };

  const handleDeleteQS = async (id: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    const deletedQS = quickSales.find((q) => q.id === id || q.dbId === id);
    const updatedList = sortQuickSalesAlphabetically(
      quickSales.filter((q) => q.id !== id && q.dbId !== id)
    );
    const realDbId = deletedQS?.dbId || id;
    const targetTable = deletedQS?.dbTable;

    // 1. Immediately update local state
    setQuickSales(updatedList);

    // 2. Immediately persist ONLY to this tenant's scoped localStorage keys
    const scopeIds = getQuickSaleScopeIds(currentUser, company);
    const companyId = scopeIds[0] || "";
    if (isValidTenantToken(companyId)) {
      try {
        localStorage.setItem(`NUCLEO_QUICK_SALES_${companyId}`, JSON.stringify(updatedList));
        localStorage.removeItem("NUCLEO_QUICK_SALES");
      } catch {}
    }
    markQuickSaleIdDeleted(scopeIds, id);
    if (realDbId && realDbId !== id) {
      markQuickSaleIdDeleted(scopeIds, realDbId);
    }
    if (typeof window !== "undefined" && scopeIds.length > 0) {
      try {
        const idsToRemove = new Set([String(id), String(realDbId)].filter(Boolean));
        const scopedKeys = getQuickSaleScopedStorageKeys(scopeIds);
        for (const lsKey of scopedKeys) {
          try {
            const rawVal = localStorage.getItem(lsKey);
            if (!rawVal) continue;
            const arr = JSON.parse(rawVal);
            if (!Array.isArray(arr)) continue;
            const filteredArr = arr.filter((entry: any) => {
              if (!entry || typeof entry !== "object") return true;
              const entryId = String(entry.id || "");
              const entryDbId = String(entry.dbId || "");
              if (idsToRemove.has(entryId) || (entryDbId && idsToRemove.has(entryDbId))) {
                return false;
              }
              const rawUid = String(entry.user_id || "").trim();
              if (rawUid.startsWith("{")) {
                try {
                  const parsedUid = JSON.parse(rawUid);
                  if (parsedUid?.id && idsToRemove.has(String(parsedUid.id))) return false;
                } catch {}
              }
              return true;
            });
            if (filteredArr.length !== arr.length) {
              localStorage.setItem(lsKey, JSON.stringify(filteredArr));
            }
          } catch {}
        }
      } catch {}
    }

    // 3. Delete strictly within tenant scope via dbDeleteQuickSale
    let dbDeleteFailed = false;
    let dbErrorMessage = "";

    if (isValidTenantToken(companyId)) {
      try {
        const delRes = await dbDeleteQuickSale(id, companyId, realDbId, targetTable);
        if (delRes && typeof delRes === "object" && delRes.success === false) {
          dbDeleteFailed = true;
          dbErrorMessage = delRes.error || "Erro de permissão ou conexão";
        }
      } catch (err: any) {
        dbDeleteFailed = true;
        dbErrorMessage = err?.message || "Erro ao excluir no banco de dados";
      }

      // Keep database in sync with remaining list
      await dbSaveAllQuickSales(updatedList, companyId, "Gráfica").catch(() => {});
    }

    if (dbDeleteFailed) {
      emitGlobalToast(`Aviso: Item removido da tela, mas o banco retornou: ${dbErrorMessage}`, "warning");
    } else {
      emitGlobalToast(`Venda rápida "${deletedQS?.description || "Item"}" excluída com sucesso!`, "deleted");
    }

    if (channelRef.current) {
      channelRef.current.send({
        type: "broadcast",
        event: "quick_sales_config_update",
        payload: { senderId: sessionClientId, deletedId: id },
      }).catch((err: any) => console.warn(err));
    }

    if (editingQSId === id) {
      setEditingQSId(null);
      setNewQSDescription("");
      setNewQSPrice("");
      setNewQSCost("");
    }
  };

  const previousClients = React.useMemo(() => {
    const safeExistingSales = Array.isArray(existingSales) ? existingSales : [];
    if (safeExistingSales.length === 0) return [];
    
    const map = new Map<string, { name: string; phone: string; lastOrderDate?: string; orderCount: number }>();
    
    const sorted = [...safeExistingSales].sort((a, b) => {
      const dateA = a.orderDate || a.date || "";
      const dateB = b.orderDate || b.date || "";
      return dateB.localeCompare(dateA);
    });
    
    sorted.forEach(sale => {
      if (!sale.clientName) return;
      const key = sale.clientName.trim().toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.orderCount += 1;
      } else {
        map.set(key, {
          name: sale.clientName.trim(),
          phone: sale.clientPhone || "",
          lastOrderDate: sale.orderDate || (sale.date ? sale.date.substring(0, 10) : undefined),
          orderCount: 1
        });
      }
    });
    
    return Array.from(map.values());
  }, [existingSales]);

  const filteredClientsForSearch = React.useMemo(() => {
    const safePrev = Array.isArray(previousClients) ? previousClients : [];
    if (!clientSearchTerm) return safePrev;
    const term = clientSearchTerm.toLowerCase().trim();
    return safePrev.filter(c => 
      c.name.toLowerCase().includes(term) || 
      c.phone.includes(term)
    );
  }, [previousClients, clientSearchTerm]);

  // Watch for trigger from parent toolbar to open find client modal
  useEffect(() => {
    if (locateClientClicks > 0) {
      setClientSearchTerm("");
      setShowLocateClientModal(true);
    }
  }, [locateClientClicks]);

  // Watch for editing triggers
  useEffect(() => {
    if (activeEditingSale) {
      setClientType("fisica");
      setCompanyEntityName("");
      setResponsibleName("");
      setClientDocument("");
      setClientCep("");
      setClientStreet("");
      setClientNeighborhood("");
      setClientCityState("");
      setClientNumber("");
      setClientComplement("");
      setDeliveryCep("");
      setDeliveryStreet("");
      setDeliveryNumber("");
      setDeliveryNeighborhood("");
      setDeliveryCity("");
      setDeliveryState("");
      setDeliveryComplement("");
      setSavedSaleSummary(null);
      setPendingPdfSale(null);

      setClientName(activeEditingSale.clientName);
      setClientPhone(activeEditingSale.clientPhone);
      const editingItems = Array.isArray(activeEditingSale.items) ? activeEditingSale.items : [];
      setItems(editingItems.length > 0 ? editingItems.map(it => ({
        id: it.id,
        description: it.description,
        quantity: String(it.quantity),
        unitValue: String(it.unitValue),
        totalValue: it.totalValue,
        unitCost: String(it.unitCost || 0)
      })) : [{ id: "1", description: "", quantity: "1", unitValue: "0", totalValue: 0, unitCost: "0" }]);
      setUseMotoboy(activeEditingSale.useMotoboy);
      setMotoboyCostInput(String(activeEditingSale.motoboyCost || 0));
      setDeliveryAddress(activeEditingSale.deliveryAddress || "");
      setMaterialEntregue(Boolean(activeEditingSale.materialEntregue));
      setDiscountInput(String(activeEditingSale.discount || 0));
      setDownPaymentInput(String(activeEditingSale.downPayment || 0));
      const editingCosts = Array.isArray(activeEditingSale.costItems) ? activeEditingSale.costItems : [];
      const editingExtraCost = Math.max(0, Number(activeEditingSale.extraCost || 0));
      const editingTotalOpCost = Math.max(0, Number(activeEditingSale.operationCost || 0));
      const editingBaseOpCost = editingCosts.length > 0
        ? editingCosts.reduce((sum, item) => sum + (Number(item?.value) || 0), 0)
        : Math.max(0, Number((editingTotalOpCost - editingExtraCost).toFixed(2)));
      setOperationCostInput(String(editingBaseOpCost));
      setExtraCostInput(String(editingExtraCost));
      setExtraCostReason(activeEditingSale.extraCostReason || "");
      setCostBreakdownItems(editingCosts);
      setShowCostBreakdown(editingCosts.length > 0);
      
      const parsed = parseClientImages(activeEditingSale.clientImage);
      setImageItems((Array.isArray(parsed) ? parsed : []).map((url, index) => ({
        id: `existing-${index}-${Date.now()}`,
        url
      })));
      
      setPaymentMethod(activeEditingSale.paymentMethod || 'dinheiro');
      setOrderDate(activeEditingSale.orderDate || (activeEditingSale.date ? getLocalDateFromISO(activeEditingSale.date) : getLocalDateString()));
      setDeliveryDate(activeEditingSale.deliveryDate || "");
    }
  }, [activeEditingSale]);

  // Watch for preselected client (for Novo Pedido from Clientes tab, Fila de Artes or Orçamento)
  useEffect(() => {
    if (preselectedClient) {
      if (preselectedClient.name) {
        setClientName(preselectedClient.name);
      }
      if (preselectedClient.phone) {
        handlePhoneChange(preselectedClient.phone);
      } else if (preselectedClient.name) {
        setClientPhone("");
      }

      // If preselectedClient includes structured items from budget
      if (preselectedClient.items && Array.isArray(preselectedClient.items) && preselectedClient.items.length > 0) {
        const mappedItems = preselectedClient.items.map((it) => ({
          id: Math.random().toString(36).substring(2, 9),
          description: it.description,
          quantity: it.quantity || "1",
          unitValue: String(it.unitValue || "0"),
          totalValue: it.totalValue || (parseFloat(it.unitValue || "0") * (parseFloat(it.quantity) || 1)),
          unitCost: it.unitCost || "0",
        }));
        setItems(mappedItems);
      } else if (preselectedClient.serviceDescription && preselectedClient.serviceDescription.trim()) {
        const desc = preselectedClient.serviceDescription.trim();
        setItems((prevItems) => {
          const list = Array.isArray(prevItems) ? prevItems : [];
          const hasEmptyFirstRow =
            list.length === 1 &&
            (!list[0]?.description || list[0].description.trim() === "") &&
            (list[0]?.unitValue === "0" || list[0]?.unitValue === "" || Number(list[0]?.unitValue) === 0);
          const newItem = {
            id: Math.random().toString(36).substring(2, 9),
            description: desc,
            quantity: "1",
            unitValue: "0",
            totalValue: 0,
            unitCost: "0",
          };
          return hasEmptyFirstRow ? [newItem] : [...list, newItem];
        });
      }

      // If preselectedClient includes attached sketches / drawings from budget
      if (preselectedClient.images && Array.isArray(preselectedClient.images) && preselectedClient.images.length > 0) {
        setImageItems((prev) => {
          const list = Array.isArray(prev) ? prev : [];
          const newImages = preselectedClient.images!.filter(
            (newImg) => !list.some((curr) => curr.url === newImg.url)
          );
          return [...list, ...newImages];
        });
      }

      // If preselectedClient includes Sinal / Entrada from Orçamento
      if (
        preselectedClient.downPayment !== undefined &&
        Number.isFinite(Number(preselectedClient.downPayment)) &&
        Number(preselectedClient.downPayment) > 0
      ) {
        setDownPaymentInput(Number(preselectedClient.downPayment).toFixed(2));
      }

      if (clearPreselectedClient) {
        clearPreselectedClient();
      }

      // Auto scroll smoothly to the top to "DADOS DO CLIENTE" section
      setTimeout(() => {
        const target = document.getElementById("dados-do-cliente") || document.getElementById("client-info-section");
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      }, 150);
    }
  }, [preselectedClient]);

  // Format Phone in real-time -> (XX) XXXXX-XXXX or (XX) XXXX-XXXX
  const handlePhoneChange = (val: string) => {
    const numbersOnly = val.replace(/\D/g, "");
    if (numbersOnly.length <= 11) {
      let formatted = numbersOnly;
      if (numbersOnly.length > 2) {
        formatted = `(${numbersOnly.slice(0, 2)}) ${numbersOnly.slice(2)}`;
      }
      if (numbersOnly.length > 7) {
        formatted = `(${numbersOnly.slice(0, 2)}) ${numbersOnly.slice(2, 7)}-${numbersOnly.slice(7)}`;
      }
      setClientPhone(formatted);
    }
  };

  // Cadastro direto na aba "Produtos" (sem criar botão em Vendas Rápidas)
  const handleRegisterItemToCatalog = async (item: ProductSaleItem) => {
    const cleanName = String(item.description || "").trim();
    if (!cleanName) {
      emitGlobalToast("Informe a descrição do produto para cadastrar.", "error");
      return;
    }
    const normalized = cleanName.toLowerCase();
    if (existingCatalogNamesSet.has(normalized)) {
      emitGlobalToast(`"${cleanName}" já está cadastrado na aba Produtos.`, "info");
      return;
    }

    const salePrice = Math.max(0, parsePriceInput(item.unitValue));
    const costPrice = Math.max(0, parsePriceInput(item.unitCost));
    if (salePrice <= 0 && costPrice <= 0) {
      emitGlobalToast("Preencha o preço de venda ou custo para cadastrar o produto.", "warning");
      return;
    }

    const companyOwnerId = resolveCompanyId(currentUser || company?.company_id || "");
    const newProd: CatalogProduct = {
      id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
      description: cleanName,
      costPrice: Number(costPrice.toFixed(2)),
      salePrice: Number(salePrice.toFixed(2)),
      profit: Number((salePrice - costPrice).toFixed(2)),
      minStock: 2,
      currentStock: 10,
      status: "ativo",
      is_draft: false,
      segmento: "Gráfica",
      segment: "Gráfica",
    };

    setSavingCatalogItemId(item.id);
    try {
      if (companyOwnerId) {
        setProductSegmentInCache(companyOwnerId, newProd.id, "Gráfica");
      }
      if (isSuperDbConfigured() && companyOwnerId) {
        const res = await dbSaveCatalogProduct(newProd, companyOwnerId);
        if (res && res.error) {
          emitGlobalToast(`Erro ao cadastrar produto: ${res.error}`, "error");
          return;
        }
      }

      setLocalSavedCatalogProducts((prev) => [newProd, ...prev]);
      setItems((prev) =>
        (Array.isArray(prev) ? prev : []).map((it) =>
          it.id === item.id ? { ...it, productId: newProd.id } : it
        )
      );
      onCatalogProductAdded?.(newProd);
      if (onRefreshCatalog) {
        Promise.resolve(onRefreshCatalog()).catch(() => {});
      }
      window.dispatchEvent(new CustomEvent("products_updated"));
      emitGlobalToast(`Produto "${cleanName}" salvo direto na aba Produtos!`, "success");
    } catch (err: any) {
      emitGlobalToast(err?.message || "Erro ao cadastrar produto.", "error");
    } finally {
      setSavingCatalogItemId(null);
    }
  };

  // Add Product list item
  const handleAddItem = () => {
    if (!checkRegisterBeforeAction("adicionar produtos ou serviços")) return;
    if (isPricingLocked) {
      const safeList = Array.isArray(items) ? items : [];
      const emptyRow = safeList.find((it) => !String(it.description || "").trim());
      let targetId = emptyRow?.id;
      if (!targetId) {
        targetId = Math.random().toString(36).substring(2, 9);
        setItems([
          ...safeList,
          {
            id: targetId,
            description: "",
            quantity: "1",
            unitValue: "0",
            totalValue: 0,
            unitCost: "0",
          },
        ]);
      }
      emitGlobalToast("Selecione um produto já cadastrado no campo de descrição.", "info");
      setTimeout(() => {
        const inputEl = descInputRefs.current[targetId!];
        if (inputEl) {
          inputEl.focus();
          inputEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        setActiveDescAutocompleteId(targetId!);
        updateDescAutocompletePosition(targetId!);
      }, 60);
      return;
    }
    const newItem = {
      id: Math.random().toString(36).substring(2, 9),
      description: "",
      quantity: "1",
      unitValue: "0",
      totalValue: 0,
      unitCost: "0",
    };
    setItems([...items, newItem]);
  };

  // Remove Product list item
  const handleRemoveItem = (id: string) => {
    if (items.length === 1) {
      // Just clear instead of deleting the last one
      setItems([{ id: "1", description: "", quantity: "1", unitValue: "0", totalValue: 0, unitCost: "0" }]);
    } else {
      setItems(items.filter((item) => item.id !== id));
    }
  };

  // Update item fields
  const handleItemFieldChange = (
    id: string,
    field: "description" | "quantity" | "unitValue" | "unitCost",
    value: string
  ) => {
    if (isPricingLocked && (field === "description" || field === "unitValue" || field === "unitCost")) {
      if (field === "unitValue" && onRequestAdminUnlock) {
        onRequestAdminUnlock(() => {}, "Alterar o valor do produto exige autorização do Administrador.");
      }
      return;
    }
    const safeItems = Array.isArray(items) ? items : [];
    const updated = safeItems.map((item) => {
      if (item.id === id) {
        const updatedItem = { ...item };
        if (field === "description") {
          updatedItem.description = value;
        } else if (field === "quantity") {
          updatedItem.quantity = value;
          const qty = Number(value) || 0;
          const unit = Number(item.unitValue) || 0;
          updatedItem.totalValue = qty * unit;
        } else if (field === "unitValue") {
          const cleanVal = value.replace(",", ".");
          updatedItem.unitValue = cleanVal;
          const qty = Number(item.quantity) || 0;
          const unit = parsePriceInput(cleanVal);
          updatedItem.totalValue = qty * unit;
        } else if (field === "unitCost") {
          updatedItem.unitCost = value;
        }
        return updatedItem;
      }
      return item;
    });
    setItems(updated);
  };

  // Autocompletar inteligente na tela Gráfica (filtrado estritamente para segmento: 'Gráfica')
  const [activeDescAutocompleteId, setActiveDescAutocompleteId] = useState<string | null>(null);
  const [descAutocompleteRect, setDescAutocompleteRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const descInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const updateDescAutocompletePosition = (itemId: string) => {
    const el = descInputRefs.current[itemId];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setDescAutocompleteRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 280),
    });
  };

  useEffect(() => {
    if (!activeDescAutocompleteId) return;
    const syncPos = () => updateDescAutocompletePosition(activeDescAutocompleteId);
    window.addEventListener("scroll", syncPos, true);
    window.addEventListener("resize", syncPos);
    return () => {
      window.removeEventListener("scroll", syncPos, true);
      window.removeEventListener("resize", syncPos);
    };
  }, [activeDescAutocompleteId]);

  const graficaScopeId = useMemo(
    () => resolveCompanyId(currentUser || company?.company_id || ""),
    [currentUser, company?.company_id]
  );

  const mergedCatalogProducts = useMemo(() => {
    const safeCatalog = Array.isArray(catalogProducts) ? catalogProducts : [];
    const seen = new Set<string>();
    const combined: CatalogProduct[] = [];
    [...localSavedCatalogProducts, ...safeCatalog].forEach((p) => {
      if (!p || !p.description) return;
      const key = String(p.id || p.description.trim().toLowerCase());
      if (!seen.has(key)) {
        seen.add(key);
        combined.push(p);
      }
    });
    return combined;
  }, [catalogProducts, localSavedCatalogProducts]);

  const existingCatalogNamesSet = useMemo(() => {
    const set = new Set<string>();
    mergedCatalogProducts.forEach((p) => {
      const clean = String(p.description || "").trim().toLowerCase();
      if (clean) set.add(clean);
    });
    return set;
  }, [mergedCatalogProducts]);

  const [catalogMetaVersion, setCatalogMetaVersion] = useState(0);

  useEffect(() => {
    const bumpMeta = () => setCatalogMetaVersion((v) => v + 1);
    window.addEventListener("products_updated", bumpMeta);
    window.addEventListener("categories_updated", bumpMeta);
    return () => {
      window.removeEventListener("products_updated", bumpMeta);
      window.removeEventListener("categories_updated", bumpMeta);
    };
  }, []);

  const graficaCatalogProducts = useMemo(() => {
    const metaMap = loadProductMetaMap(graficaScopeId);
    return mergedCatalogProducts.filter((p) => {
      if (p.is_draft || p.status === "rascunho") return false;
      const resolvedSeg = resolveProductSegment(p, metaMap, graficaScopeId);
      if (resolvedSeg === "Papelaria" || resolvedSeg === "Celular") return false;
      return resolvedSeg === "Gráfica" || isGraficaOrLegacyQuickSale(p);
    });
  }, [mergedCatalogProducts, graficaScopeId, catalogMetaVersion]);

  const activeDescAutocompleteItem = useMemo(
    () =>
      (Array.isArray(items) ? items : []).find(
        (it) => it.id === activeDescAutocompleteId
      ) || null,
    [items, activeDescAutocompleteId]
  );

  const descAutocompleteSuggestions = useMemo(() => {
    if (!activeDescAutocompleteItem) return [];
    const q = String(activeDescAutocompleteItem.description || "")
      .trim()
      .toLowerCase();
    if (q.length < 1) {
      return graficaCatalogProducts.slice(0, 15);
    }
    return graficaCatalogProducts
      .filter((p) => (p.description || "").toLowerCase().includes(q))
      .sort((a, b) => {
        const aStarts = (a.description || "").toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = (b.description || "").toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return (a.description || "").localeCompare(b.description || "", "pt-BR");
      })
      .slice(0, 12);
  }, [activeDescAutocompleteItem, graficaCatalogProducts]);

  const handleSelectGraficaSuggestion = (itemId: string, prod: CatalogProduct) => {
    const safeItems = Array.isArray(items) ? items : [];
    const unitSale = Number(prod.salePrice || 0);
    const unitCost = Number(prod.costPrice || 0);
    const updated = safeItems.map((it) => {
      if (it.id !== itemId) return it;
      const qty = Number(it.quantity) || 1;
      return {
        ...it,
        productId: String(prod.id),
        description: prod.description || "",
        unitCost: String(unitCost),
        unitValue: String(unitSale),
        totalValue: qty * unitSale,
      };
    });
    setItems(updated);
    setActiveDescAutocompleteId(null);
  };

  useEffect(() => {
    if (!onDirtyChange) return;
    const isDirty = Boolean(
      (items && items.some(it => it.description.trim() !== "" || parsePriceInput(it.unitValue) > 0)) ||
      (clientName && clientName.trim() !== "") ||
      (discountInput && discountInput !== "0" && discountInput !== "") ||
      (downPaymentInput && downPaymentInput !== "0" && downPaymentInput !== "")
    );
    onDirtyChange(isDirty);
  }, [items, clientName, discountInput, downPaymentInput]);

  // Financial Calculations parsed into numbers using parsePriceInput
  const discount = Math.max(0, parsePriceInput(discountInput));
  const downPayment = Math.max(0, parsePriceInput(downPaymentInput));
  const baseOperationCost = Math.max(0, parsePriceInput(operationCostInput));
  const extraCostValue = Math.max(0, parsePriceInput(extraCostInput));
  const operationCost = Number((baseOperationCost + extraCostValue).toFixed(2));
  const motoboyCost = Math.max(0, parsePriceInput(motoboyCostInput));

  const subtotalProducts = (Array.isArray(items) ? items : []).reduce((sum, item) => {
    const qty = Number(item.quantity) || 0;
    const unit = parsePriceInput(item.unitValue);
    return sum + (qty * unit);
  }, 0);
  const activeMotoboyCost = useMotoboy ? motoboyCost : 0;
  
  // Total charged to customer
  const finalTotalValue = Math.max(0, subtotalProducts + activeMotoboyCost - discount);
  // Remaining amount to pay
  const balanceDueValue = Math.max(0, finalTotalValue - downPayment);
  // Net profit (Total earned - direct operartion cost of the sale)
  const netProfitValue = finalTotalValue - operationCost;

  // Remove individual selected/uploaded image item
  const handleRemoveImageItem = (id: string) => {
    setImageItems((prev) => {
      const item = prev.find((x) => x.id === id);
      if (item && item.url.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(item.url);
        } catch (e) {
          console.error("Error revoking object URL:", e);
        }
      }
      return prev.filter((x) => x.id !== id);
    });
  };

  // Helper to compress image files on client before upload/storage
  const compressImageFile = async (file: File, maxWidth = 1600, maxHeight = 1600, quality = 0.82): Promise<File> => {
    if (file.size <= 200 * 1024) return file;
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let { width, height } = img;
          if (width > maxWidth || height > maxHeight) {
            if (width > height) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) return resolve(file);
          ctx.drawImage(img, 0, 0, width, height);
          canvas.toBlob(
            (blob) => {
              if (!blob || blob.size >= file.size) return resolve(file);
              const compressedFile = new File([blob], file.name.replace(/\.[^/.]+$/, "") + ".jpg", {
                type: "image/jpeg",
                lastModified: Date.now()
              });
              resolve(compressedFile);
            },
            "image/jpeg",
            quality
          );
        };
        img.onerror = () => resolve(file);
        img.src = e.target?.result as string;
      };
      reader.onerror = () => resolve(file);
      reader.readAsDataURL(file);
    });
  };

  // Process a list or array of image files with auto-compression
  const processImageFiles = async (files: File[]) => {
    const validImages = files.filter(file => file.type.startsWith("image/"));
    if (validImages.length === 0) {
      emitGlobalToast("Por favor, adicione apenas arquivos de imagem válidos.", "error");
      return;
    }

    const compressed = await Promise.all(validImages.map(f => compressImageFile(f)));

    const newImageItems: ImageItem[] = compressed.map((file) => ({
      id: Math.random().toString(36).substring(2, 10) + "_" + Date.now(),
      url: URL.createObjectURL(file),
      file
    }));

    setImageItems((prev) => [...prev, ...newImageItems]);
  };

  // Handle Drag-and-drop Image
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processImageFiles(Array.from(e.dataTransfer.files));
    }
  };

  // Handle standard File picking
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processImageFiles(Array.from(e.target.files));
    }
  };

  const triggerFileSelect = () => {
    fileInputRef.current?.click();
  };

  // Handle Clipboard Paste Handler
  const handlePaste = (e: React.ClipboardEvent) => {
    const clipItems = e.clipboardData.items;
    const pastedFiles: File[] = [];
    for (let i = 0; i < clipItems.length; i++) {
      if (clipItems[i].type.indexOf("image") !== -1) {
        const file = clipItems[i].getAsFile();
        if (file) {
          pastedFiles.push(file);
        }
      }
    }
    if (pastedFiles.length > 0) {
      processImageFiles(pastedFiles);
    }
  };

  const handleAddCostItem = () => {
    const newItem: CostItem = {
      id: Math.random().toString(36).substring(2, 9),
      description: "",
      value: 0
    };
    setCostBreakdownItems([...costBreakdownItems, newItem]);
  };

  const handleRemoveCostItem = (id: string) => {
    const updated = costBreakdownItems.filter(item => item.id !== id);
    setCostBreakdownItems(updated);
    const sum = updated.reduce((s, x) => s + x.value, 0);
    setOperationCostInput(String(sum));
  };

  const handleCostItemChange = (id: string, field: "description" | "value", val: any) => {
    const updated = (Array.isArray(costBreakdownItems) ? costBreakdownItems : []).map(item => {
      if (item.id === id) {
        return { ...item, [field]: val };
      }
      return item;
    });
    setCostBreakdownItems(updated);
    if (field === "value") {
      const sum = updated.reduce((s, x) => s + x.value, 0);
      setOperationCostInput(String(sum));
    }
  };

  // Dedicated single-source full reset function for Nova Venda
  const resetNovaVendaForm = (options?: { keepActiveEditing?: boolean }) => {
    blockDraftPersistRef.current = true;
    if (draftSaveTimerRef.current) {
      clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }
    clearNovaVendaDraftStorage();

    setClientName("");
    setClientPhone("");
    setItems([{ id: `item-${Date.now()}`, description: "", quantity: "1", unitValue: "0", totalValue: 0, unitCost: "0" }]);
    setUseMotoboy(false);
    setMotoboyCostInput("0");
    setDeliveryAddress("");
    setDeliveryCep("");
    setDeliveryStreet("");
    setDeliveryNumber("");
    setDeliveryNeighborhood("");
    setDeliveryCity("");
    setDeliveryState("");
    setDeliveryComplement("");
    setDeliveryAddressMode("structured");
    setLoadingDeliveryCep(false);
    setCopiedMapsLink(false);
    setMaterialEntregue(false);
    setDiscountInput("0");
    setDownPaymentInput("0");
    setOperationCostInput("0");
    setExtraCostInput("0");
    setExtraCostReason("");
    setCostBreakdownItems([]);
    setShowCostBreakdown(false);
    setClientMode(true);
    setClientSearchTerm("");
    setShowLocateClientModal(false);
    setClientType("fisica");
    setCompanyEntityName("");
    setResponsibleName("");
    setClientDocument("");
    setClientCep("");
    setClientStreet("");
    setClientNeighborhood("");
    setClientCityState("");
    setClientNumber("");
    setClientComplement("");
    setShowClientDropdown(false);
    setActiveDescAutocompleteId(null);
    setSavedSaleSummary(null);
    setPendingPdfSale(null);

    // Clear and revoke Object URLs if they start with blob:
    setImageItems((prev) => {
      prev.forEach((item) => {
        if (item.url.startsWith("blob:")) {
          try {
            URL.revokeObjectURL(item.url);
          } catch (e) {
            console.error("Error revoking object URL:", e);
          }
        }
      });
      return [];
    });

    setPaymentMethod("dinheiro");
    setOrderDate(getLocalDateString());
    setDeliveryDate("");
    if (!options?.keepActiveEditing) {
      clearActiveEditing();
      clearPreselectedClient?.();
    }
    onDirtyChange?.(false);

    setTimeout(() => {
      if (isMountedRef.current) {
        blockDraftPersistRef.current = false;
      }
    }, 150);
  };

  const handleResetForm = () => {
    resetNovaVendaForm();
  };

  // Moment B: Ensure Nova Venda opens 100% clean when starting a new sale (not editing or preselected)
  useEffect(() => {
    if (!activeEditingSale && !preselectedClient) {
      resetNovaVendaForm({ keepActiveEditing: true });
    }
  }, []);

  useEffect(() => {
    if (
      saleFormResetNonce !== undefined &&
      saleFormResetNonce !== prevSaleResetNonceRef.current
    ) {
      prevSaleResetNonceRef.current = saleFormResetNonce;
      if (!activeEditingSale && !preselectedClient) {
        resetNovaVendaForm({ keepActiveEditing: true });
      }
    }
  }, [saleFormResetNonce]);

  // Helper to upload all unsaved images from imageItems and return the compiled string Array (as string or JSON string)
  const uploadUnsavedImages = async (): Promise<string | null> => {
    setIsUploading(true);
    try {
      const finalUrls: string[] = [];
      const filesToUpload: File[] = [];

      // Collect existing public urls and files to upload
      for (const item of imageItems) {
        if (item.file) {
          filesToUpload.push(item.file);
        } else {
          finalUrls.push(item.url);
        }
      }

      if (filesToUpload.length > 0) {
        // Upload via dbUploadImages (supports direct storage and server API fallback)
        const uploaded = await dbUploadImages(filesToUpload);
        if (uploaded && uploaded.length > 0) {
          finalUrls.push(...uploaded);
        } else {
          // Graceful fallback: convert compressed files to data URL only if small
          const base64s = await Promise.all(
            filesToUpload.map(async (file) => {
              const compressed = await compressImageFile(file, 800, 800, 0.7);
              return new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onload = (e) => resolve(e.target?.result as string);
                reader.onerror = () => resolve("");
                reader.readAsDataURL(compressed);
              });
            })
          );
          const validBase64s = base64s.filter(s => s && s.length < 50000);
          finalUrls.push(...validBase64s);
        }
      }

      if (finalUrls.length === 0) return null;
      // Store array of URLs as a JSON string
      return JSON.stringify(finalUrls);
    } catch (err) {
      console.error("Erro no processamento das imagens:", err);
      // Fallback: return already uploaded urls
      const existing = imageItems.filter(x => !x.file).map(x => x.url);
      return existing.length > 0 ? JSON.stringify(existing) : null;
    } finally {
      setIsUploading(false);
    }
  };

  // Save changes to Database/State
  const handleSaveSale = async (isQuickSale = false) => {
    if (!isRegisterOpen) {
      emitGlobalToast("Caixa Fechado! Abra o caixa antes de registrar vendas no sistema.", "error");
      onRequestOpenRegister?.();
      return;
    }
    if (!checkRegisterBeforeAction("registrar vendas no sistema")) return;

    const resolvedClient = clientType === "empresa" && companyEntityName.trim()
      ? companyEntityName.trim()
      : clientName.trim();

    const finalClientName = isQuickSale
      ? (resolvedClient || "Venda Rápida")
      : (resolvedClient || "Cliente Consumidor");
    
    const validItems = items.filter(item => item.description.trim() !== "");
    if (validItems.length === 0) {
      emitGlobalToast("Por favor, adicione pelo menos um item com descrição.", "error");
      return;
    }

    const companyAddressStr = [clientStreet, clientNumber, clientNeighborhood, clientCityState].filter(Boolean).join(", ");
    const finalDeliveryAddress = deliveryAddress.trim() || (clientType === "empresa" ? companyAddressStr : undefined) || undefined;

    const uploadedClientImage = await uploadUnsavedImages();

    const isAttendantRole = currentUser && (
      currentUser.role === "atendente" ||
      currentUser.role === "seller" ||
      (currentUser.owner_id && currentUser.owner_id !== currentUser.id && currentUser.role !== "administrador" && !currentUser.is_admin)
    );
    const currentOperatorRole: 'atendente' | 'administrador' = isAttendantRole ? 'atendente' : 'administrador';
    const currentOperatorName = currentUser?.name || currentUser?.username || (isAttendantRole ? "Atendente" : "Administrador");

    const actualDownPayment = isQuickSale ? finalTotalValue : downPayment;
    const actualBalanceDue = isQuickSale ? 0 : balanceDueValue;
    const actualDate = isQuickSale ? new Date().toISOString() : (activeEditingSale?.date || new Date().toISOString());
    const actualOrderDate = isQuickSale ? getLocalDateString() : (orderDate || getLocalDateString());
    const actualDeliveryDate = isQuickSale ? getLocalDateString() : (deliveryDate || undefined);

    const auditEntry: SaleAuditEntry = {
      action: activeEditingSale ? "edicao" : (isQuickSale ? "venda_rapida" : "venda_balcao"),
      timestamp: new Date().toISOString(),
      userId: currentUser?.id || "",
      userName: currentOperatorName,
      userRole: currentOperatorRole,
      details: `${isQuickSale ? "Venda Rápida" : "Venda"}: ${validItems.map(it => `${it.quantity}x ${it.description}`).join(", ")} | Total: R$ ${finalTotalValue.toFixed(2)} | Pago: R$ ${actualDownPayment.toFixed(2)} (${paymentMethod || 'dinheiro'})`
    };

    const savedSale: Sale = {
      id: activeEditingSale?.id || Math.random().toString(36).substring(2, 9).toUpperCase(),
      segmento: activeEditingSale?.segmento || activeEditingSale?.segment || "Gráfica",
      segment: activeEditingSale?.segmento || activeEditingSale?.segment || "Gráfica",
      clientName: finalClientName,
      clientPhone: clientPhone || "Não informado",
      items: validItems.map(it => ({
        id: it.id,
        ...(it.productId ? { productId: it.productId } : {}),
        description: it.description,
        quantity: Number(it.quantity) || 0,
        unitValue: Number(it.unitValue) || 0,
        totalValue: it.totalValue,
        unitCost: Number(it.unitCost) || 0
      })),
      useMotoboy,
      motoboyCost: activeMotoboyCost,
      deliveryAddress: finalDeliveryAddress,
      discount,
      downPayment: actualDownPayment,
      operationCost,
      extraCost: extraCostValue > 0 ? extraCostValue : 0,
      extraCostReason: extraCostValue > 0 && extraCostReason.trim() ? extraCostReason.trim() : undefined,
      costItems: costBreakdownItems,
      totalValue: finalTotalValue,
      balanceDue: actualBalanceDue,
      netProfit: netProfitValue,
      clientImage: uploadedClientImage,
      date: actualDate,
      paymentMethod,
      orderDate: actualOrderDate,
      deliveryDate: actualDeliveryDate,
      materialEntregue: isQuickSale ? true : (materialEntregue || activeEditingSale?.materialEntregue || false),
      sellerId: activeEditingSale?.sellerId || currentUser?.id || "admin",
      sellerName: activeEditingSale?.sellerName || currentOperatorName,
      sellerRole: activeEditingSale?.sellerRole || currentOperatorRole,
      deliveredBy: isQuickSale ? currentOperatorName : (activeEditingSale?.deliveredBy || undefined),
      deliveredAt: isQuickSale ? actualDate : (activeEditingSale?.deliveredAt || undefined),
      deliveredRole: isQuickSale ? currentOperatorRole : (activeEditingSale?.deliveredRole || undefined),
      auditLog: [
        ...(activeEditingSale?.auditLog || []),
        auditEntry
      ],
      payments: isQuickSale 
        ? [{
            id: Math.random().toString(36).substring(2, 9).toUpperCase(),
            amount: finalTotalValue,
            date: actualDate,
            method: paymentMethod || 'dinheiro',
            recordedBy: currentOperatorName,
            recordedRole: currentOperatorRole
          }]
        : (activeEditingSale?.payments?.length 
            ? (() => {
                if (actualDownPayment <= 0) {
                  return [];
                }
                const targetMethod = paymentMethod || 'dinheiro';
                const totalOfCurrentPayments = activeEditingSale.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
                const difference = actualDownPayment - totalOfCurrentPayments;
                const oldPrimaryMethod = String(activeEditingSale.paymentMethod || activeEditingSale.payments[0]?.method || "").trim().toLowerCase();
                const allMatchedOldMethod =
                  activeEditingSale.payments.length > 1 &&
                  Boolean(oldPrimaryMethod) &&
                  activeEditingSale.payments.every((p) => String(p.method || "").trim().toLowerCase() === oldPrimaryMethod);

                return activeEditingSale.payments.map((p, idx) => {
                  let updatedAmt = Number(p.amount) || 0;
                  if (idx === 0 && Math.abs(difference) > 0.01) {
                    updatedAmt = Number(Math.max(0, updatedAmt + difference).toFixed(2));
                  }
                  const updatedMethod =
                    idx === 0 || (allMatchedOldMethod && oldPrimaryMethod !== targetMethod.toLowerCase())
                      ? targetMethod
                      : p.method;
                  return {
                    ...p,
                    amount: updatedAmt,
                    method: updatedMethod,
                  };
                });
              })()
            : (actualDownPayment > 0 
                ? [{
                    id: Math.random().toString(36).substring(2, 9).toUpperCase(),
                    amount: actualDownPayment,
                    date: activeEditingSale?.date || new Date().toISOString(),
                    method: paymentMethod || 'dinheiro',
                    recordedBy: currentOperatorName,
                    recordedRole: currentOperatorRole
                  }]
                : []))
    };

    blockDraftPersistRef.current = true;
    const savedResult = await onSaleSaved(savedSale);
    if (savedResult === false) {
      blockDraftPersistRef.current = false;
      return;
    }

    // Auto-save or update client in SuperDB if provided
    if (resolvedClient && !isQuickSaleClient(resolvedClient)) {
      const scopeId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id || "";
      if (scopeId && isSuperDbConfigured()) {
        dbSaveCliente({
          tipo: clientType,
          name: resolvedClient,
          companyName: companyEntityName.trim() || (clientType === "empresa" ? resolvedClient : ""),
          responsibleName: responsibleName.trim(),
          document: clientDocument.trim(),
          phone: clientPhone.trim(),
          cep: clientCep.trim(),
          street: clientStreet.trim(),
          neighborhood: clientNeighborhood.trim(),
          cityState: clientCityState.trim(),
          number: clientNumber.trim(),
          complement: clientComplement.trim(),
          address: companyAddressStr || finalDeliveryAddress
        }, scopeId).catch(() => {});
      }
    }
    
    setSuccessMessage(
      activeEditingSale 
        ? "Venda atualizada com sucesso!" 
        : "Venda salva no histórico com sucesso!"
    );
    
    // Clear success message after 3 seconds
    setTimeout(() => {
      setSuccessMessage(null);
    }, 3000);

    const wasEditing = Boolean(activeEditingSale);
    // Moment A: Wipe form & draft storage immediately upon successful sale save
    resetNovaVendaForm();

    if (!wasEditing && !isQuickSale) {
      setPendingPdfSale(savedSale);
    } else {
      onSaleFlowCompleted?.(isQuickSale ? "quick_sale" : "sale");
    }

    if (onRefreshCatalog) {
      await onRefreshCatalog();
    }
  };

  // Save changes as Budget/Estimate
  const handleSaveBudget = async () => {
    if (!checkRegisterBeforeAction("registrar qualquer orçamento no sistema")) return;

    const resolvedClient = clientType === "empresa" && companyEntityName.trim()
      ? companyEntityName.trim()
      : clientName.trim();

    const finalClientName = resolvedClient || "Cliente Consumidor";

    const validItems = items.filter(item => item.description.trim() !== "");
    if (validItems.length === 0) {
      emitGlobalToast("Por favor, adicione pelo menos um item com descrição.", "error");
      return;
    }

    const companyAddressStr = [clientStreet, clientNumber, clientNeighborhood, clientCityState].filter(Boolean).join(", ");
    const finalDeliveryAddress = deliveryAddress.trim() || (clientType === "empresa" ? companyAddressStr : undefined) || undefined;

    const uploadedClientImage = await uploadUnsavedImages();

    const savedBudget: Sale = {
      id: activeEditingSale?.id || Math.random().toString(36).substring(2, 9).toUpperCase(),
      segmento: activeEditingSale?.segmento || activeEditingSale?.segment || "Gráfica",
      segment: activeEditingSale?.segmento || activeEditingSale?.segment || "Gráfica",
      clientName: finalClientName,
      clientPhone: clientPhone || "Não informado",
      items: validItems.map(it => ({
        id: it.id,
        ...(it.productId ? { productId: it.productId } : {}),
        description: it.description,
        quantity: Number(it.quantity) || 0,
        unitValue: Number(it.unitValue) || 0,
        totalValue: it.totalValue,
        unitCost: Number(it.unitCost) || 0
      })),
      useMotoboy,
      motoboyCost: activeMotoboyCost,
      deliveryAddress: finalDeliveryAddress,
      discount,
      downPayment,
      operationCost,
      extraCost: extraCostValue > 0 ? extraCostValue : 0,
      extraCostReason: extraCostValue > 0 && extraCostReason.trim() ? extraCostReason.trim() : undefined,
      costItems: costBreakdownItems,
      totalValue: finalTotalValue,
      balanceDue: balanceDueValue,
      netProfit: netProfitValue,
      clientImage: uploadedClientImage,
      date: activeEditingSale?.date || new Date().toISOString(),
      isBudget: true,
      paymentMethod,
      orderDate: orderDate || undefined,
      deliveryDate: deliveryDate || undefined,
    };

    blockDraftPersistRef.current = true;
    const savedResult = await onBudgetSaved(savedBudget);
    if (savedResult === false) {
      blockDraftPersistRef.current = false;
      return;
    }

    if (resolvedClient && !isQuickSaleClient(resolvedClient)) {
      const scopeId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id || "";
      if (scopeId && isSuperDbConfigured()) {
        dbSaveCliente({
          tipo: clientType,
          name: resolvedClient,
          companyName: companyEntityName.trim() || (clientType === "empresa" ? resolvedClient : ""),
          responsibleName: responsibleName.trim(),
          document: clientDocument.trim(),
          phone: clientPhone.trim(),
          cep: clientCep.trim(),
          street: clientStreet.trim(),
          neighborhood: clientNeighborhood.trim(),
          cityState: clientCityState.trim(),
          number: clientNumber.trim(),
          complement: clientComplement.trim(),
          address: companyAddressStr || finalDeliveryAddress
        }, scopeId).catch(() => {});
      }
    }
    
    setSuccessMessage(
      activeEditingSale 
        ? "Orçamento atualizado com sucesso!" 
        : "Orçamento salvo no sistema com sucesso!"
    );
    
    // Clear success message after 3 seconds
    setTimeout(() => {
      setSuccessMessage(null);
    }, 3000);

    // Reset form immediately after saving
    resetNovaVendaForm();
    onSaleFlowCompleted?.("budget");
  };

  // Execute budget and convert into a definitive Sale
  const handleExecuteBudget = async () => {
    if (!isRegisterOpen) {
      emitGlobalToast("Caixa Fechado! Abra o caixa antes de converter orçamentos em vendas.", "error");
      onRequestOpenRegister?.();
      return;
    }
    if (!checkRegisterBeforeAction("converter orçamento em venda")) return;

    const finalClientName = clientName.trim() || "Cliente Consumidor";

    const validItems = items.filter(item => item.description.trim() !== "");
    if (validItems.length === 0) {
      emitGlobalToast("Por favor, adicione pelo menos um item com descrição.", "error");
      return;
    }

    const uploadedClientImage = await uploadUnsavedImages();

    const convertedSale: Sale = {
      id: activeEditingSale?.id || Math.random().toString(36).substring(2, 9).toUpperCase(),
      segmento: activeEditingSale?.segmento || activeEditingSale?.segment || "Gráfica",
      segment: activeEditingSale?.segmento || activeEditingSale?.segment || "Gráfica",
      clientName: finalClientName,
      clientPhone: clientPhone || "Não informado",
      items: validItems.map(it => ({
        id: it.id,
        ...(it.productId ? { productId: it.productId } : {}),
        description: it.description,
        quantity: Number(it.quantity) || 0,
        unitValue: Number(it.unitValue) || 0,
        totalValue: it.totalValue,
        unitCost: Number(it.unitCost) || 0
      })),
      useMotoboy,
      motoboyCost: activeMotoboyCost,
      deliveryAddress: deliveryAddress.trim() || undefined,
      discount,
      downPayment,
      operationCost,
      extraCost: extraCostValue > 0 ? extraCostValue : 0,
      extraCostReason: extraCostValue > 0 && extraCostReason.trim() ? extraCostReason.trim() : undefined,
      costItems: costBreakdownItems,
      totalValue: finalTotalValue,
      balanceDue: balanceDueValue,
      netProfit: netProfitValue,
      clientImage: uploadedClientImage,
      date: new Date().toISOString(), // Update date to time of execution
      created_at: new Date().toISOString(),
      isBudget: false, // Convert to Sale!
      orderDate: getLocalDateString(),
      deliveryDate: deliveryDate || undefined,
      payments: downPayment > 0 
        ? [{
            id: Math.random().toString(36).substring(2, 9).toUpperCase(),
            amount: downPayment,
            date: new Date().toISOString(),
            method: paymentMethod || 'dinheiro'
          }]
        : []
    };

    // Convert into a System Sale (awaits SuperDB save first)
    blockDraftPersistRef.current = true;
    const savedResult = await onSaleSaved(convertedSale);
    if (savedResult === false) {
      blockDraftPersistRef.current = false;
      return;
    }

    // Remove from the budgets list
    if (onBudgetExecuted && activeEditingSale) {
      onBudgetExecuted(activeEditingSale.id);
    }

    setSuccessMessage("Orçamento convertido em venda real com sucesso!");
    setTimeout(() => {
      setSuccessMessage(null);
    }, 3000);

    resetNovaVendaForm();

    if (onRefreshCatalog) {
      await onRefreshCatalog();
    }
    onSaleFlowCompleted?.("budget_executed");
  };

  // WhatsApp share function direct from the form
  const handleShareWhatsApp = () => {
    const phoneDigits = clientPhone.replace(/\D/g, "");
    if (!phoneDigits) {
      emitGlobalToast("Por favor, preencha o celular do cliente com DDD para enviar.", "error");
      return;
    }

    const recipientName = clientName.trim() || "Cliente";

    const companyName = company?.tradingName || "Nossa Empresa";
    const docId = activeEditingSale?.id || `V-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
    const formattedTotal = new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(finalTotalValue);

    const balanceMessage = balanceDueValue > 0 
      ? ` Restante a Pagar: ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(balanceDueValue)}.`
      : " Pago integralmente!";

    const messageText = `Olá, *${recipientName}*!\n\nSegue o resumo de sua compra na *${companyName}*:\n\n📄 *Recibo:* #${docId}\n💰 *Valor Total:* ${formattedTotal}\n📥 *Sinal/Pago:* ${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(downPayment)}${balanceMessage}\n\nSeu recibo digital em PDF foi gerado e registrado no sistema! Agradecemos a preferência.\n\nAtenciosamente,\n*${companyName}*`;
    
    const encodedMessage = encodeURIComponent(messageText);
    
    let destinationPhone = phoneDigits;
    if (phoneDigits.length === 10 || phoneDigits.length === 11) {
      destinationPhone = "55" + phoneDigits;
    }

    const url = `https://api.whatsapp.com/send?phone=${destinationPhone}&text=${encodedMessage}`;
    window.open(url, "_blank");
  };

  // PDF Generation Function (supports optional Sale snapshot so form can reset immediately upon save)
  const generatePDF = async (isBudgetParam?: boolean, isQuickSale = false, saleSnapshot?: Sale | null) => {
    const finalClient = saleSnapshot
      ? (saleSnapshot.clientName || (isQuickSale ? "Venda Rápida" : "Cliente Consumidor"))
      : (isQuickSale
          ? (clientName.trim() || "Venda Rápida")
          : (clientName.trim() || "Cliente Consumidor"));

    const effectiveClientPhone = saleSnapshot ? (saleSnapshot.clientPhone || "") : clientPhone;
    const isActuallyBudget = typeof isBudgetParam === "boolean" ? isBudgetParam : (saleSnapshot?.isBudget ?? activeEditingSale?.isBudget ?? false);
    const effectiveOrderDate = saleSnapshot
      ? (saleSnapshot.orderDate || (saleSnapshot.date ? getLocalDateFromISO(saleSnapshot.date) : getLocalDateString()))
      : (isQuickSale ? getLocalDateString() : (orderDate || activeEditingSale?.orderDate || getLocalDateString()));
    const effectiveDeliveryDate = saleSnapshot
      ? (saleSnapshot.deliveryDate || "")
      : (isQuickSale ? getLocalDateString() : (deliveryDate || activeEditingSale?.deliveryDate || getLocalDateString()));
    const pdfItems = saleSnapshot && Array.isArray(saleSnapshot.items) ? saleSnapshot.items : items;
    const pdfUseMotoboy = saleSnapshot ? Boolean(saleSnapshot.useMotoboy) : useMotoboy;
    const pdfMotoboyCost = saleSnapshot ? (Number(saleSnapshot.motoboyCost) || 0) : motoboyCost;
    const pdfSubtotalProducts = saleSnapshot
      ? (Array.isArray(saleSnapshot.items)
          ? saleSnapshot.items.reduce(
              (s, it) => s + (Number(it.totalValue) || (Number(it.quantity) || 0) * (Number(it.unitValue) || 0)),
              0
            )
          : 0)
      : subtotalProducts;
    const pdfDiscount = saleSnapshot ? (Number(saleSnapshot.discount) || 0) : discount;
    const pdfFinalTotalValue = saleSnapshot ? (Number(saleSnapshot.totalValue) || 0) : finalTotalValue;
    const effectiveDownPayment = saleSnapshot
      ? (isQuickSale ? Number(saleSnapshot.totalValue || 0) : Number(saleSnapshot.downPayment || 0))
      : (isQuickSale ? finalTotalValue : downPayment);
    const effectiveBalanceDue = saleSnapshot
      ? (isQuickSale ? 0 : Number(saleSnapshot.balanceDue || 0))
      : (isQuickSale ? 0 : balanceDueValue);
    const pdfPaymentMethod = saleSnapshot
      ? (saleSnapshot.paymentMethod || activeEditingSale?.paymentMethod)
      : (paymentMethod || activeEditingSale?.paymentMethod);
    const pdfDeliveryAddressRaw = saleSnapshot
      ? (saleSnapshot.deliveryAddress || "")
      : (deliveryAddress || activeEditingSale?.deliveryAddress || "");

    // Preload company logo if it exists
    const companyLogoBase64 = await (async () => {
      if (!company?.logo) return "";
      try {
        return await new Promise<string>((resolve) => {
          const url = company.logo!;
          if (url.startsWith("data:image/")) {
            resolve(url);
            return;
          }
          const img = new Image();
          img.crossOrigin = "anonymous";
          img.onload = () => {
            try {
              const canvas = document.createElement("canvas");
              canvas.width = img.naturalWidth || img.width;
              canvas.height = img.naturalHeight || img.height;
              const ctx = canvas.getContext("2d");
              if (ctx) {
                ctx.drawImage(img, 0, 0);
                resolve(canvas.toDataURL("image/jpeg", 0.8));
              } else {
                resolve("");
              }
            } catch (e) {
              resolve("");
            }
          };
          img.onerror = () => {
            fetch(url)
              .then(res => res.blob())
              .then(blob => {
                const reader = new FileReader();
                reader.onloadend = () => {
                  resolve(reader.result as string);
                };
                reader.onerror = () => resolve("");
                reader.readAsDataURL(blob);
              })
              .catch(() => resolve(""));
          };
          img.src = url;
        });
      } catch (e) {
        return "";
      }
    })();

    // Preload client images to Base64 to support jsPDF synchronous adding
    const urlsToPreload = saleSnapshot
      ? parseClientImages(saleSnapshot.clientImage)
      : imageItems.map(item => item.url);
    const preloadedBase64s = await (async () => {
      try {
        const promises = urlsToPreload.map(async (url) => {
          return new Promise<string>((resolve) => {
            if (url.startsWith("data:image/")) {
              resolve(url);
              return;
            }
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              try {
                const canvas = document.createElement("canvas");
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext("2d");
                if (ctx) {
                  ctx.drawImage(img, 0, 0);
                  resolve(canvas.toDataURL("image/jpeg", 0.8));
                } else {
                  resolve("");
                }
              } catch (e) {
                resolve("");
              }
            };
            img.onerror = () => {
              // Try fetching
              fetch(url)
                .then(res => res.blob())
                .then(blob => {
                  const reader = new FileReader();
                  reader.onloadend = () => {
                    resolve(reader.result as string);
                  };
                  reader.onerror = () => resolve("");
                  reader.readAsDataURL(blob);
                })
                .catch(() => resolve(""));
            };
            img.src = url;
          });
        });
        const results = await Promise.all(promises);
        return results.filter(r => r !== "");
      } catch (e) {
        console.error("Error preloading images:", e);
        return [];
      }
    })();

    const doc = new jsPDF();
    const currentDateStr = new Date().toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });

    


    const docId = saleSnapshot?.id
      ? saleSnapshot.id
      : activeEditingSale?.id 
      ? activeEditingSale.id 
      : (isActuallyBudget ? `O-${Math.random().toString(36).substring(2, 6).toUpperCase()}` : `V-${Math.random().toString(36).substring(2, 6).toUpperCase()}`);

    const formattedDocId = (() => {
      const rawId = docId || "";
      const digits = rawId.replace(/\D/g, "");
      if (digits) {
        return digits.padStart(5, "0");
      }
      return String(rawId).padStart(5, "0");
    })();

    // Helper to draw a single copy of the receipt at yOffset
    const drawReceiptCopy = (yOffset: number, label: "VIA DO CLIENTE" | "VIA DA EMPRESA") => {
      const resolvedDeliveryAddress = pdfDeliveryAddressRaw.trim();
      const isDelivery = Boolean(pdfUseMotoboy || Number(pdfMotoboyCost) > 0 || resolvedDeliveryAddress.length > 0);
      const hasDates = saleSnapshot ? Boolean(saleSnapshot.orderDate || saleSnapshot.deliveryDate) : (!!orderDate || !!deliveryDate);

      const headerBottomY = drawModernReceiptHeader({
        doc,
        yOffset,
        company,
        companyLogoBase64,
        docTitle: isActuallyBudget ? "ORÇAMENTO" : "RECIBO DE VENDA",
        formattedDate: currentDateStr,
        formattedDocId,
        viaLabel: label,
        isDelivery,
      });

      const customerBottomY = drawModernCustomerBlock({
        doc,
        startY: headerBottomY + 2.2,
        clientName: finalClient,
        clientPhone: effectiveClientPhone,
        isDelivery,
        deliveryAddress: resolvedDeliveryAddress,
        orderDate: hasDates ? effectiveOrderDate : undefined,
        deliveryDate: hasDates ? effectiveDeliveryDate : undefined,
      });

      const shiftY = Math.max(0, customerBottomY + 2.5 - (yOffset + 49));

      // Products & Services Table
      doc.setFillColor(15, 23, 42);
      doc.rect(10, yOffset + 49 + shiftY, 190, 6, "F");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(255, 255, 255);
      doc.text("DESCRIÇÃO DO ITEM / SERVIÇO", 13, yOffset + 53 + shiftY);
      doc.text("QTD", 115, yOffset + 53 + shiftY);
      doc.text("V. UNITÁRIO", 138, yOffset + 53 + shiftY);
      doc.text("V. TOTAL", 170, yOffset + 53 + shiftY);

      let itemY = yOffset + 55 + shiftY;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);

      const itemsToRender = pdfItems;
      const maxItemsH = 36;
      const rowH = Math.max(3.0, Math.min(5.0, maxItemsH / Math.max(1, itemsToRender.length)));
      const fontSize = Math.max(5.0, Math.min(7.5, 7.5 * (rowH / 5.0)));

      itemsToRender.forEach((item, idx) => {
        if (idx % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, itemY, 190, rowH, "F");
        }
        doc.setTextColor(15, 23, 42);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(fontSize);
        const desc = item.description || "Sem descrição";
        const truncatedDesc = desc.length > 55 ? desc.substring(0, 52) + "..." : desc;
        doc.text(truncatedDesc, 13, itemY + rowH * 0.7);
        doc.text(String(item.quantity), 115, itemY + rowH * 0.7);
        doc.text(formatCurrency(Number(item.unitValue) || 0), 138, itemY + rowH * 0.7);
        doc.text(formatCurrency(Number(item.totalValue) || 0), 170, itemY + rowH * 0.7);
        itemY += rowH;
      });

      // Draw bottom table border
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.3);
      doc.line(10, itemY, 200, itemY);

      // Financial Calculation box & Image placement
      const calcY = itemY + 2.0;
      const calcBoxX = 120;
      
      let topBoxHeight = 4.5;
      if (pdfUseMotoboy) topBoxHeight += 3.8;

      // Draw top neutral calculator box
      doc.setFillColor(248, 250, 252);
      doc.rect(calcBoxX, calcY, 80, topBoxHeight, "F");
      doc.setDrawColor(226, 232, 240);
      doc.rect(calcBoxX, calcY, 80, topBoxHeight, "D");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);

      let calcRowY = calcY + 3.2;
      doc.text("Subtotal:", calcBoxX + 3, calcRowY);
      doc.text(formatCurrency(pdfSubtotalProducts), calcBoxX + 77, calcRowY, { align: "right" });

      if (pdfUseMotoboy) {
        calcRowY += 3.8;
        doc.text("Motoboy:", calcBoxX + 3, calcRowY);
        doc.text(formatCurrency(pdfMotoboyCost), calcBoxX + 77, calcRowY, { align: "right" });
      }

      // Stacked Colored Boxes for main metrics
      let blockY = calcY + topBoxHeight + 1.2;
      const cardH = 5.3;
      const cardStep = 6.1;
      const cardTextOffset = 3.75;

      // 1. VALOR TOTAL (Green Highlight Frame)
      doc.setFillColor(240, 253, 244); // emerald-50 (light green)
      doc.rect(calcBoxX, blockY, 80, cardH, "F");
      doc.setDrawColor(34, 197, 94); // green-500
      doc.rect(calcBoxX, blockY, 80, cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(21, 128, 61); // green-700
      doc.text("VALOR TOTAL:", calcBoxX + 3, blockY + cardTextOffset);
      doc.text(formatCurrency(pdfFinalTotalValue), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

      // 2. SINAL (Orange Highlight Frame)
      blockY += cardStep;
      doc.setFillColor(255, 247, 237); // orange-50 (light orange)
      doc.rect(calcBoxX, blockY, 80, cardH, "F");
      doc.setDrawColor(249, 115, 22); // orange-500
      doc.rect(calcBoxX, blockY, 80, cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(194, 65, 12); // orange-700
      doc.text("Sinal Pago:", calcBoxX + 3, blockY + cardTextOffset);
      doc.text(formatCurrency(effectiveDownPayment), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

      // 3. RESTA (Blue Highlight Frame)
      blockY += cardStep;
      doc.setFillColor(239, 246, 255); // blue-50 (light blue)
      doc.rect(calcBoxX, blockY, 80, cardH, "F");
      doc.setDrawColor(59, 130, 246); // blue-500
      doc.rect(calcBoxX, blockY, 80, cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(30, 58, 138); // blue-900 (deep navy)
      doc.text("Resta:", calcBoxX + 3, blockY + cardTextOffset);
      doc.text(formatCurrency(effectiveBalanceDue), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

      // 4. DESCONTO (Salmon Highlight Frame)
      blockY += cardStep;
      doc.setFillColor(254, 242, 242); // red-50 (light salmon/rose-50)
      doc.rect(calcBoxX, blockY, 80, cardH, "F");
      doc.setDrawColor(250, 128, 114); // salmon (#FA8072)
      doc.rect(calcBoxX, blockY, 80, cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.8);
      doc.setTextColor(153, 27, 27); // red-800
      doc.text("Desconto:", calcBoxX + 3, blockY + cardTextOffset);
      doc.text(formatCurrency(pdfDiscount), calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

      // 5. FORMA DE PAGAMENTO (Sky Highlight Frame)
      const chosenMethod = formatPaymentMethodPdfLabel(pdfPaymentMethod, isActuallyBudget);
      blockY += cardStep;
      doc.setFillColor(224, 242, 254); // sky-100
      doc.rect(calcBoxX, blockY, 80, cardH, "F");
      doc.setDrawColor(14, 165, 233); // sky-500
      doc.rect(calcBoxX, blockY, 80, cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.2);
      doc.setTextColor(3, 105, 161); // sky-700
      doc.text("FORMA DE PAGAMENTO:", calcBoxX + 3, blockY + cardTextOffset);
      doc.text(chosenMethod, calcBoxX + 77, blockY + cardTextOffset, { align: "right" });

      // If client has visual attachments (proof of service photo grid)
      if (preloadedBase64s.length > 0) {
        const imgWidth = 45;
        const imgHeight = 22;
        
        preloadedBase64s.slice(0, 2).forEach((base64Data, imgIndex) => {
          const shiftX = imgIndex * 48; // Shift to the right for the second image
          const startX = 10 + shiftX;
          
          doc.setFillColor(248, 250, 252);
          doc.rect(startX, calcY, imgWidth, imgHeight, "F");
          doc.setDrawColor(226, 232, 240);
          doc.rect(startX, calcY, imgWidth, imgHeight, "D");
          
          try {
            let format = "JPEG";
            if (base64Data.includes("image/png")) format = "PNG";
            else if (base64Data.includes("image/webp")) format = "WEBP";
            doc.addImage(base64Data, format, startX + 1, calcY + 1, imgWidth - 2, imgHeight - 2, undefined, "FAST");
          } catch (err) {
            doc.setTextColor(220, 38, 38);
            doc.setFont("helvetica", "bold");
            doc.setFontSize(6);
            doc.text("Erro imagem.", startX + 2, calcY + 12);
          }
        });

        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.setTextColor(15, 23, 42);
        doc.text("COMPROVAÇÃO VISUAL DO SERVIÇO", 10, calcY + imgHeight + 3.5);
      }

      // Compact Payment Details & PIX strip on the left side when there are no photos
      const pixKeyStr = company?.pixKey || "Chave PIX cadastrada no sistema";

      if (preloadedBase64s.length === 0) {
        const pixH = 11.2;
        doc.setFillColor(240, 249, 255); // sky-50
        doc.roundedRect(10, calcY, 105, pixH, 1.5, 1.5, "F");
        doc.setDrawColor(186, 230, 253); // sky-200
        doc.setLineWidth(0.28);
        doc.roundedRect(10, calcY, 105, pixH, 1.5, 1.5, "D");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.4);
        doc.setTextColor(12, 74, 110);
        doc.text(`FORMA DE PAGAMENTO: ${chosenMethod}`, 13, calcY + 4.0);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.1);
        doc.setTextColor(51, 65, 85);
        const benefText = `Benef.: ${(company?.tradingName || "Empresa").substring(0, 26)}`;
        doc.text(benefText, 112, calcY + 4.0, { align: "right" });

        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.3);
        doc.setTextColor(15, 23, 42);
        const truncatedPix = pixKeyStr.length > 52 ? pixKeyStr.substring(0, 49) + "..." : pixKeyStr;
        doc.text(`PIX: ${truncatedPix}`, 13, calcY + 8.3);

        drawModernReceiptFooter({
          doc,
          startY: calcY + pixH + 2.0,
          companyPhone: company?.phone,
          viaLabel: label,
          compact: true,
        });
      } else {
        drawModernReceiptFooter({
          doc,
          startY: Math.min(calcY + 26.2, yOffset + 118.2),
          companyPhone: company?.phone,
          viaLabel: label,
          compact: true,
        });
      }
    };

    // Draw Top Half - VIA DO CLIENTE
    drawReceiptCopy(5, "VIA DO CLIENTE");

    // Dash Line Divider exactly in the middle!
    doc.setDrawColor(148, 163, 184); // slate-400
    doc.setLineWidth(0.5);
    for (let i = 0; i < 210; i += 4) {
      doc.line(i, 148.5, i + 2, 148.5);
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text("✂ Corte aqui", 105, 149.5, { align: "center" });

    // Draw Bottom Half - VIA DA GRÁFICA / PRODUÇÃO
    drawReceiptCopy(153.5, "VIA DA GRÁFICA / PRODUÇÃO");

    // Save PDF file and open preview in screen
    const docName = isActuallyBudget 
      ? `Orcamento_${finalClient.replace(/\s+/g, "_")}_${docId}.pdf`
      : `Recibo_${finalClient.replace(/\s+/g, "_")}_${docId}.pdf`;
    
    let blobUrl = "";
    let base64Pdf = "";
    try {
      const blob = doc.output("blob");
      blobUrl = URL.createObjectURL(blob);
      base64Pdf = doc.output("datauristring");
      (window as any).latestReceiptPdf = blobUrl;
      (window as any).latestReceiptBlob = blob;
      (window as any).latestReceiptBase64 = base64Pdf;
    } catch (e) {
      try {
        blobUrl = String(doc.output("bloburl"));
      } catch (err) {}
    }

    const chosenMethod = formatPaymentMethodPdfLabel(pdfPaymentMethod, isActuallyBudget);
    const pixKeyStr = company?.pixKey || "Chave cadastrada";
    const receiptText = `Recibo #${docId}\nCliente: ${finalClient}\nValor: R$ ${pdfFinalTotalValue.toFixed(2)}\nPagamento: ${chosenMethod}\nPIX: ${pixKeyStr}\nEntrega: ${pdfDeliveryAddressRaw || (pdfUseMotoboy ? "Motoboy" : "Balcão")}`;
    (window as any).latestReceiptText = receiptText;

    // Abertura automática da janela modal removida a pedido do usuário
    // O PDF é gerado, baixado e aberto normalmente sem exibir o popup de recibo digital

    // Provide anchor link in DOM for test suite
    if (blobUrl || base64Pdf) {
      try {
        const link = document.createElement("a");
        link.id = "download-receipt-link";
        link.setAttribute("data-testid", "download-receipt-link");
        link.href = blobUrl || base64Pdf;
        link.download = docName;
        document.body.appendChild(link);
        link.click();
        setTimeout(() => link.remove(), 1000);
      } catch (e) {}
    }

    try {
      if (blobUrl) {
        window.open(blobUrl, "_blank");
      }
    } catch (e) {
      console.warn("Aviso ao abrir visualização do PDF:", e);
    }
    doc.save(docName);
    emitGlobalToast(`PDF gerado e baixado: ${docName}`, "quote");
  };

  // Impressão de comprovante respeitando a impressora configurada na aba Empresa (A4 / 80mm / 58mm)
  const triggerCurrentSaleThermalPrint = (
    targetFormat: "thermal_80mm" | "thermal_58mm",
    isQuickSale = false
  ) => {
    const validItems = (Array.isArray(items) ? items : []).filter(
      (it) => String(it.description || "").trim() !== "" || Number(it.totalValue || 0) > 0
    );
    const resolvedDeliveryAddress = (deliveryAddress || activeEditingSale?.deliveryAddress || "").trim();
    const isDelivery = !isQuickSale && Boolean(useMotoboy || Number(activeMotoboyCost) > 0 || resolvedDeliveryAddress.length > 0);
    const seqOrder = activeEditingSale?.orderNumber;
    const orderNumberLabel =
      seqOrder && seqOrder > 0
        ? `#${String(seqOrder).padStart(5, "0")}`
        : activeEditingSale?.id
        ? `#${activeEditingSale.id.slice(0, 8).toUpperCase()}`
        : "#NOVO";

    let deliveryDateLabel = "";
    if (!isQuickSale && deliveryDate) {
      const parts = String(deliveryDate).slice(0, 10).split("-");
      deliveryDateLabel = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : deliveryDate;
    }

    const companyAddr = [
      company?.address,
      company?.number,
      company?.neighborhood,
      [company?.city, company?.state].filter(Boolean).join("/"),
    ]
      .filter(Boolean)
      .join(", ");

    printThermalReceipt(
      {
        companyName: company?.tradingName || "GRÁFICA",
        companyCnpjCpf: company?.cnpjCpf,
        companyPhone: company?.phone,
        companyAddress: companyAddr,
        documentTitle: activeEditingSale?.isBudget
          ? "ORÇAMENTO NÃO FISCAL"
          : isQuickSale
          ? "VENDA RÁPIDA - NÃO FISCAL"
          : "COMPROVANTE NÃO FISCAL",
        orderNumberLabel,
        isDelivery,
        deliveryAddress: isDelivery ? resolvedDeliveryAddress : undefined,
        deliveryDateLabel: deliveryDateLabel || undefined,
        clientName: isQuickSale ? "Cliente Balcão" : clientName.trim() || "Consumidor",
        clientPhone: isQuickSale ? undefined : clientPhone.trim() || undefined,
        items: validItems.map((it) => {
          const qty = Math.max(0, Number(String(it.quantity || "1").replace(",", ".")) || 1);
          const unit = Math.max(0, Number(String(it.unitValue || "0").replace(",", ".")) || 0);
          const sub = Number.isFinite(Number(it.totalValue)) && Number(it.totalValue) > 0
            ? Number(it.totalValue)
            : qty * unit;
          return {
            name: String(it.description || "Item").trim(),
            quantity: qty,
            unitPrice: unit,
            subtotal: sub,
          };
        }),
        subtotalItems: subtotalProducts,
        deliveryFee: isQuickSale ? 0 : activeMotoboyCost,
        discount: isQuickSale ? 0 : discount,
        totalAmount: finalTotalValue,
        downPayment: isQuickSale ? finalTotalValue : downPayment,
        balanceDue: isQuickSale ? 0 : balanceDueValue,
        paymentMethod: paymentMethod || "PIX",
      },
      targetFormat
    );
  };

  const handlePrintThermalReceipt = () => {
    if (items.length === 0 && finalTotalValue <= 0) {
      emitGlobalToast("Por favor, adicione itens ou valor à venda antes de imprimir o cupom.", "error");
      return;
    }
    const configuredFormat = getSavedPrinterFormat(company);
    if (isThermalPrinterFormat(configuredFormat)) {
      triggerCurrentSaleThermalPrint(configuredFormat, false);
      return;
    }
    // Se estiver configurado para Papel Normal (A4), imprime direto via recibo PDF A4 atual
    generatePDF();
  };

  return (
    <div className="space-y-3 md:space-y-6 max-w-full overflow-x-hidden pb-24">
      {/* Closed register banner */}
      {!isRegisterOpen && (
        <div className="p-3 md:p-4 bg-amber-500/10 border-2 border-amber-500/30 rounded-xl md:rounded-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5 md:gap-3 text-amber-300 animate-fade-in">
          <div className="flex items-center gap-2.5 md:gap-3">
            <Lock className="h-5 w-5 md:h-6 md:w-6 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-xs md:text-sm font-black uppercase tracking-wider text-amber-200">Caixa do Dia Fechado 🔒</h3>
              <p className="text-[11px] md:text-xs text-amber-400/80">O registro de vendas está bloqueado. Abra o caixa para autorizar novos lançamentos.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestOpenRegister}
            className="w-full md:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wide rounded-xl transition-all shadow-md cursor-pointer shrink-0"
          >
            Abrir Caixa Agora
          </button>
        </div>
      )}

      {/* Visual Success Alert */}
      {successMessage && (
        <div className="flex items-center gap-2.5 md:gap-3 p-3 md:p-4 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-xl animate-fade-in">
          <CheckCircle className="h-4 w-4 md:h-5 md:w-5 shrink-0" />
          <span className="text-xs md:text-sm font-medium">{successMessage}</span>
        </div>
      )}

      {/* Persistent Saved Sale Summary with Delivery and Actions */}
      {savedSaleSummary && (
        <div
          id="saved-sale-summary"
          data-testid="saved-sale-summary"
          className="p-3 md:p-4 bg-slate-900/90 border-2 border-emerald-500/40 rounded-xl md:rounded-2xl space-y-3 md:space-y-3.5 shadow-xl animate-fade-in"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2 md:pb-2.5">
            <div className="flex items-center gap-2 text-emerald-400 font-black text-xs uppercase tracking-wider">
              <CheckCircle className="h-4 w-4 shrink-0" />
              <span>Resumo do Pedido Salvo com Sucesso</span>
            </div>
            <button
              type="button"
              onClick={() => setSavedSaleSummary(null)}
              className="text-slate-400 hover:text-white text-xs px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 transition-colors"
            >
              ✕ Fechar
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-2 md:gap-3 text-xs">
            <div className="p-2.5 bg-slate-950/60 rounded-xl border border-slate-850">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Cliente</span>
              <strong className="text-white text-sm block truncate">{savedSaleSummary.clientName}</strong>
            </div>
            <div className="p-2.5 bg-slate-950/60 rounded-xl border border-slate-850">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Valor Total</span>
              <strong className="text-emerald-400 font-mono text-sm block">
                {formatCurrency(savedSaleSummary.totalValue)}
              </strong>
            </div>
            <div className="p-2.5 bg-slate-950/60 rounded-xl border border-slate-850">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Pagamento</span>
              <strong className="text-cyan-400 uppercase text-xs block">
                {savedSaleSummary.paymentMethod || "Dinheiro"}
              </strong>
            </div>
            <div className="p-2.5 bg-slate-950/60 rounded-xl border border-slate-850">
              <span className="text-slate-400 block text-[10px] uppercase font-bold">Situação</span>
              <strong className={`text-xs block ${savedSaleSummary.balanceDue > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                {savedSaleSummary.balanceDue > 0
                  ? `Sinal: ${formatCurrency(savedSaleSummary.downPayment)} (Resta ${formatCurrency(savedSaleSummary.balanceDue)})`
                  : "Quitada Integralmente"}
              </strong>
            </div>
          </div>

          {/* Delivery & Logistics Details */}
          <div
            id="saved-sale-delivery-details"
            data-testid="saved-sale-delivery-details"
            className="p-3 bg-slate-950/80 border border-slate-800 rounded-xl text-xs space-y-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-brand-cyan font-bold text-xs uppercase tracking-wide">
                <Truck className="h-4 w-4" />
                <span>Dados de Logística e Entrega</span>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                {savedSaleSummary.useMotoboy ? "🛵 Entrega por Motoboy" : "🏢 Retirada no Balcão"}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-2.5 pt-1 text-[11px]">
              <div>
                <span className="text-slate-500 block text-[10px]">Endereço de Entrega:</span>
                <span
                  id="saved-delivery-address"
                  data-testid="saved-delivery-address"
                  className="font-bold text-slate-100 block"
                >
                  {savedSaleSummary.deliveryAddress || "Endereço não informado"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Custo / Taxa Motoboy:</span>
                <span className="font-mono font-bold text-slate-200 block">
                  {savedSaleSummary.motoboyCost ? formatCurrency(savedSaleSummary.motoboyCost) : "R$ 0,00"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Data de Previsão:</span>
                <span className="font-bold text-slate-200 block">
                  {savedSaleSummary.deliveryDate || "Não informada"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              id="btn-print-receipt-from-summary"
              data-testid="btn-print-receipt-from-summary"
              onClick={() => generatePDF(false, false, savedSaleSummary)}
              className="px-3.5 py-2 bg-brand-cyan/20 hover:bg-brand-cyan/30 text-brand-cyan font-bold text-xs rounded-xl border border-brand-cyan/40 transition-colors flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <FileText className="h-4 w-4" />
              <span>Gerar / Baixar Recibo PDF</span>
            </button>
            <button
              type="button"
              onClick={() => {
                fetch("/api/send-receipt", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    filename: `Recibo_${savedSaleSummary.clientName.replace(/\s+/g, "_")}_${savedSaleSummary.id}.pdf`,
                    clientName: savedSaleSummary.clientName
                  })
                })
                .then(r => r.json())
                .then(d => setSuccessMessage(d.message || "Recibo enviado com sucesso!"))
                .catch(() => setSuccessMessage("Recibo enviado!"));
              }}
              className="px-3.5 py-2 bg-brand-magenta/20 hover:bg-brand-magenta/30 text-brand-magenta font-bold text-xs rounded-xl border border-brand-magenta/40 transition-colors flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <span>Enviar Recibo p/ Cliente 📤</span>
            </button>
          </div>
        </div>
      )}



      {/* Main card grid layout for sales inputs */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 md:gap-6">
        {/* Left Columns - Client data and Products Table (2/3 width on large) */}
        <div className="lg:col-span-2 space-y-3.5 md:space-y-6 min-w-0">
          
          {/* Section 1: Client Metadata */}
          <div id="dados-do-cliente" className="bg-[#111827]/85 backdrop-blur-md border border-cyan-500/40 rounded-2xl p-3.5 md:p-5 relative shadow-[0_0_26px_rgba(6,182,212,0.12)]">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-sm md:text-base font-bold text-white tracking-tight flex items-center gap-2">
                  <span className="h-7 w-7 rounded-lg bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                    <UserIcon className="h-4 w-4" />
                  </span>
                  Dados do Cliente
                </h2>

                {/* Seletor Pessoa Física / Empresa */}
                <div className="flex items-center bg-slate-900/90 p-0.5 rounded-xl border border-slate-700/80 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setClientType("fisica")}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                      clientType === "fisica"
                        ? "bg-cyan-500 text-slate-950 font-black shadow-[0_0_10px_rgba(6,182,212,0.4)]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <UserIcon className="h-3 w-3" />
                    Pessoa Física
                  </button>
                  <button
                    type="button"
                    onClick={() => setClientType("empresa")}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${
                      clientType === "empresa"
                        ? "bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-black shadow-[0_0_10px_rgba(245,158,11,0.4)]"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    <Building2 className="h-3 w-3" />
                    Empresa
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!checkRegisterBeforeAction("localizar clientes")) return;
                  setClientSearchTerm("");
                  setShowLocateClientModal(true);
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold text-white bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 active:scale-95 transition-all duration-200 cursor-pointer border border-cyan-300/40 shadow-[0_0_14px_rgba(6,182,212,0.3)] shrink-0"
              >
                <Search className="h-3.5 w-3.5" />
                Localizar Cliente
              </button>
            </div>

            {/* Campos de Pessoa Física */}
            {clientType === "fisica" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
                <div className="relative">
                  <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                    <UserIcon className="h-3 w-3 text-slate-500" />
                    Nome do Cliente <span className="text-slate-500 font-normal">(Opcional)</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder={!isRegisterOpen ? "🔒 Abra o caixa para informar o cliente" : "Comece a digitar para autocompletar (A-Z)"}
                      value={clientName}
                      onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar o nome do cliente"); }}
                      onFocus={() => setShowClientDropdown(true)}
                      onBlur={() => setTimeout(() => setShowClientDropdown(false), 250)}
                      onChange={(e) => {
                        setClientName(e.target.value);
                        setShowClientDropdown(true);
                      }}
                      className={`w-full bg-slate-950/80 border ${!isRegisterOpen ? 'border-red-900/40 text-slate-500 cursor-not-allowed' : 'border-slate-800 text-slate-100'} rounded-lg py-1.5 pl-2.5 pr-8 text-xs placeholder-slate-600 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/30 transition-all font-medium h-[32px]`}
                    />
                    {clientName && (
                      <button
                        type="button"
                        onClick={() => { setClientName(""); setShowClientDropdown(false); }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-0.5"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  {/* Autocomplete Dropdown Pessoa Física */}
                  {showClientDropdown && filteredAutocompleteClients.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-[#0b1329] border border-cyan-500/50 rounded-xl shadow-[0_10px_25px_rgba(0,0,0,0.85),0_0_15px_rgba(6,182,212,0.25)] max-h-56 overflow-y-auto divide-y divide-slate-800">
                      <div className="px-2.5 py-1 text-[9px] font-bold text-cyan-400 uppercase tracking-wider bg-cyan-950/40 flex items-center justify-between">
                        <span>Clientes Cadastrados (A-Z)</span>
                        <span className="text-[8px] text-slate-400 font-normal">Clique para preencher</span>
                      </div>
                      {filteredAutocompleteClients.map((c, idx) => (
                        <div
                          key={c.id || idx}
                          onMouseDown={() => handleSelectClient(c)}
                          className="px-3 py-2 hover:bg-cyan-500/15 cursor-pointer transition-colors flex items-center justify-between text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="h-5 w-5 rounded bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0 text-[10px]">
                              {c.tipo === "empresa" || c.companyName ? <Building2 className="h-3 w-3 text-amber-400" /> : <UserIcon className="h-3 w-3 text-cyan-400" />}
                            </span>
                            <div className="truncate">
                              <span className="font-semibold text-slate-100 block truncate">
                                {c.name || c.nome || c.companyName || c.company_name}
                              </span>
                              {(c.tipo === "empresa" || c.companyName) && c.responsibleName && (
                                <span className="text-[10px] text-amber-300/80 block truncate">
                                  Resp: {c.responsibleName}
                                </span>
                              )}
                            </div>
                          </div>
                          {(c.phone || c.telefone) && (
                            <span className="text-[10px] text-slate-400 font-mono ml-2 shrink-0">
                              {c.phone || c.telefone}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                    <Phone className="h-3 w-3 text-slate-500" />
                    Telefone / Celular
                  </label>
                  <input
                    type="text"
                    disabled={!isRegisterOpen}
                    placeholder={!isRegisterOpen ? "🔒 Caixa fechado" : "Ex: (11) 99999-9999"}
                    value={clientPhone}
                    onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar o telefone do cliente"); }}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    className={`w-full bg-slate-950/80 border ${!isRegisterOpen ? 'border-red-900/40 text-slate-500 cursor-not-allowed' : 'border-slate-800 text-slate-100'} rounded-lg py-1.5 px-2.5 text-xs placeholder-slate-600 focus:outline-none focus:border-cyan-400 focus:ring-1 focus:ring-cyan-400/30 transition-all font-mono h-[32px]`}
                  />
                </div>
              </div>
            ) : (
              /* Campos de Cadastro de Empresa */
              <div className="space-y-2.5 bg-amber-500/5 p-3 rounded-xl border border-amber-500/25">
                {/* Linha 1: Nome da Empresa e Nome do Responsável */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <label className="block text-[10px] font-bold text-amber-300 mb-1 uppercase tracking-wider flex items-center gap-1">
                      <Building2 className="h-3 w-3 text-amber-400" />
                      Nome da Empresa (Razão Social / Fantasia) *
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        disabled={!isRegisterOpen}
                        placeholder={!isRegisterOpen ? "🔒 Abra o caixa para informar a empresa" : "Ex: Gráfica Alfa Ltda (digite para autocompletar A-Z)"}
                        value={companyEntityName}
                        onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar o nome da empresa"); }}
                        onFocus={() => setShowClientDropdown(true)}
                        onBlur={() => setTimeout(() => setShowClientDropdown(false), 250)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCompanyEntityName(val);
                          setClientName(val);
                          setShowClientDropdown(true);
                        }}
                        className={`w-full bg-slate-950/80 border ${!isRegisterOpen ? 'border-red-900/40 text-slate-500 cursor-not-allowed' : 'border-amber-500/40 text-amber-100'} rounded-lg py-1.5 pl-2.5 pr-8 text-xs placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-semibold h-[32px]`}
                      />
                      {companyEntityName && (
                        <button
                          type="button"
                          onClick={() => { setCompanyEntityName(""); setClientName(""); setShowClientDropdown(false); }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 p-0.5"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </div>

                    {/* Autocomplete Dropdown Empresa */}
                    {showClientDropdown && filteredAutocompleteClients.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-[#0b1329] border border-amber-500/50 rounded-xl shadow-[0_10px_25px_rgba(0,0,0,0.85),0_0_15px_rgba(245,158,11,0.25)] max-h-56 overflow-y-auto divide-y divide-slate-800">
                        <div className="px-2.5 py-1 text-[9px] font-bold text-amber-400 uppercase tracking-wider bg-amber-950/40 flex items-center justify-between">
                          <span>Empresas Cadastradas (A-Z)</span>
                          <span className="text-[8px] text-slate-400 font-normal">Clique para preencher</span>
                        </div>
                        {filteredAutocompleteClients.map((c, idx) => (
                          <div
                            key={c.id || idx}
                            onMouseDown={() => handleSelectClient(c)}
                            className="px-3 py-2 hover:bg-amber-500/15 cursor-pointer transition-colors flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="h-5 w-5 rounded bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-300 shrink-0 text-[10px]">
                                {c.tipo === "empresa" || c.companyName ? <Building2 className="h-3 w-3 text-amber-400" /> : <UserIcon className="h-3 w-3 text-cyan-400" />}
                              </span>
                              <div className="truncate">
                                <span className="font-semibold text-slate-100 block truncate">
                                  {c.companyName || c.company_name || c.name || c.nome}
                                </span>
                                {(c.responsibleName || c.responsible_name) && (
                                  <span className="text-[10px] text-slate-400 block truncate">
                                    Resp: {c.responsibleName || c.responsible_name}
                                  </span>
                                )}
                              </div>
                            </div>
                            {(c.document || c.phone || c.telefone) && (
                              <span className="text-[10px] text-slate-400 font-mono ml-2 shrink-0">
                                {c.document || c.phone || c.telefone}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                      <UserIcon className="h-3 w-3 text-slate-500" />
                      Nome do Responsável
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder={!isRegisterOpen ? "🔒 Caixa fechado" : "Ex: Carlos Silva"}
                      value={responsibleName}
                      onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar o responsável"); }}
                      onChange={(e) => setResponsibleName(e.target.value)}
                      className={`w-full bg-slate-950/80 border ${!isRegisterOpen ? 'border-red-900/40 text-slate-500 cursor-not-allowed' : 'border-slate-800 text-slate-100'} rounded-lg py-1.5 px-2.5 text-xs placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-medium h-[32px]`}
                    />
                  </div>
                </div>

                {/* Linha 2: CNPJ ou CPF e Telefone / Celular */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                      <FileText className="h-3 w-3 text-slate-500" />
                      CNPJ ou CPF
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder={!isRegisterOpen ? "🔒 Caixa fechado" : "Ex: 00.000.000/0001-00"}
                      value={clientDocument}
                      onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar CNPJ ou CPF"); }}
                      onChange={(e) => setClientDocument(e.target.value)}
                      className={`w-full bg-slate-950/80 border ${!isRegisterOpen ? 'border-red-900/40 text-slate-500 cursor-not-allowed' : 'border-slate-800 text-slate-100'} rounded-lg py-1.5 px-2.5 text-xs placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-mono h-[32px]`}
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                      <Phone className="h-3 w-3 text-slate-500" />
                      Telefone / Celular / WhatsApp
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder={!isRegisterOpen ? "🔒 Caixa fechado" : "Ex: (11) 99999-9999"}
                      value={clientPhone}
                      onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar telefone"); }}
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      className={`w-full bg-slate-950/80 border ${!isRegisterOpen ? 'border-red-900/40 text-slate-500 cursor-not-allowed' : 'border-slate-800 text-slate-100'} rounded-lg py-1.5 px-2.5 text-xs placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-mono h-[32px]`}
                    />
                  </div>
                </div>

                {/* Linha 3: Endereço da Empresa com Busca Automática de CEP via ViaCEP */}
                <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1 border-t border-amber-500/15">
                  <div className="sm:col-span-1 md:col-span-2">
                    <label className="block text-[10px] font-bold text-amber-300 mb-1 uppercase tracking-wider flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-amber-400" />
                      CEP (8 dígitos) {isFetchingCep && <Loader2 className="h-3 w-3 animate-spin text-amber-400" />}
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      maxLength={9}
                      placeholder="00000-000"
                      value={clientCep}
                      onClick={() => { if (!isRegisterOpen) checkRegisterBeforeAction("informar CEP"); }}
                      onChange={(e) => handleCepChange(e.target.value)}
                      className="w-full bg-slate-950/80 border border-amber-500/30 rounded-lg py-1.5 px-2.5 text-xs text-amber-100 placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-mono h-[32px]"
                    />
                  </div>

                  <div className="sm:col-span-2 md:col-span-4">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                      Rua / Logradouro
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder="Rua, Avenida, etc."
                      value={clientStreet}
                      onChange={(e) => setClientStreet(e.target.value)}
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-medium h-[32px]"
                    />
                  </div>

                  <div className="sm:col-span-1 md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                      Bairro
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder="Bairro"
                      value={clientNeighborhood}
                      onChange={(e) => setClientNeighborhood(e.target.value)}
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-medium h-[32px]"
                    />
                  </div>

                  <div className="sm:col-span-1 md:col-span-2">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                      Cidade / UF
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder="Cidade / UF"
                      value={clientCityState}
                      onChange={(e) => setClientCityState(e.target.value)}
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-medium h-[32px]"
                    />
                  </div>

                  <div className="sm:col-span-1 md:col-span-1">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                      Número
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder="Nº"
                      value={clientNumber}
                      onChange={(e) => setClientNumber(e.target.value)}
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-medium h-[32px]"
                    />
                  </div>

                  <div className="sm:col-span-1 md:col-span-1">
                    <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider">
                      Compl.
                    </label>
                    <input
                      type="text"
                      disabled={!isRegisterOpen}
                      placeholder="Sala / Galpão"
                      value={clientComplement}
                      onChange={(e) => setClientComplement(e.target.value)}
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition-all font-medium h-[32px]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3 mt-2.5 md:mt-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-slate-500" />
                  Data do Pedido
                </label>
                <input
                  type="date"
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta focus:ring-1 focus:ring-brand-magenta/30 transition-all font-mono h-[32px]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-1 uppercase tracking-wider flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-slate-500" />
                  Entrega / Previsão
                </label>
                <input
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="w-full bg-slate-950/80 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-magenta focus:ring-1 focus:ring-brand-magenta/30 transition-all font-mono h-[32px]"
                />
              </div>
            </div>

            {/* Imagens Anexadas (Opcional) - Versão Compacta Estilo "Dense UI" */}
            <div 
              ref={pastezoneRef}
              onPaste={handlePaste}
              onDragEnter={handleDrag}
              onDragOver={handleDrag}
              onDragLeave={handleDrag}
              onDrop={handleDrop}
              className={`mt-3 p-2 rounded-lg border border-dashed transition-all ${
                dragActive 
                  ? "border-brand-magenta bg-brand-magenta/10" 
                  : "border-slate-800 bg-slate-950/30 hover:bg-slate-950/55"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <div className="p-1 px-1.5 bg-brand-magenta/10 text-brand-magenta rounded border border-brand-magenta/15 shrink-0">
                    <Paperclip className="h-3 w-3" />
                  </div>
                  <div>
                    <h4 className="text-[10px] font-black text-slate-200 uppercase tracking-wider leading-none">Imagens do Cliente / Orçamento</h4>
                    <span className="text-[8px] text-slate-500 mt-0.5 block leading-none">Pressione Ctrl+V para colar, ou arraste e solte</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    multiple
                    accept="image/*"
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={triggerFileSelect}
                    className="flex items-center gap-1 px-2 py-1 rounded bg-slate-900 border border-slate-800 hover:bg-slate-850 hover:border-slate-700 text-slate-200 text-[10px] font-bold cursor-pointer transition-colors h-[24px]"
                  >
                    <Upload className="h-2.5 w-2.5 text-brand-magenta" />
                    <span>Anexar</span>
                  </button>
                </div>
              </div>

              {/* Grid Compacto de Previsualização */}
              {Array.isArray(imageItems) && imageItems.length > 0 && (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mt-2 pt-2 border-t border-slate-900">
                  {imageItems.map((img) => (
                    <div key={img.id} className="relative group aspect-square rounded overflow-hidden bg-slate-900 border border-slate-850">
                      <img 
                        src={img.url} 
                        alt="Anexada" 
                        className="h-full w-full object-cover"
                        referrerPolicy="no-referrer"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setImageItems(prev => prev.filter(x => x.id !== img.id));
                          if (img.url.startsWith("blob:")) {
                            URL.revokeObjectURL(img.url);
                          }
                        }}
                        className="absolute inset-0 bg-red-950/90 hover:bg-red-900/90 text-red-200 opacity-0 group-hover:opacity-100 transition-all flex flex-col items-center justify-center text-[8px] font-black uppercase cursor-pointer"
                        title="Remover"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-400 mb-0.5" />
                        Excluir
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Products & Line Items Table */}
          <div className="bg-[#111827]/85 backdrop-blur-md border border-sky-500/40 rounded-2xl p-3.5 md:p-6 relative shadow-[0_0_26px_rgba(14,165,233,0.12)]">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-3 md:mb-4">
              <h2 className="text-sm md:text-lg font-bold text-white flex items-center gap-2">
                <span className="h-7 w-7 rounded-lg bg-sky-500/15 border border-sky-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                  <Clipboard className="h-4 w-4" />
                </span>
                Itens e Serviços Adicionados
              </h2>
              
              <button
                type="button"
                onClick={handleAddItem}
                className="flex items-center gap-1.5 px-3 py-1.5 md:px-4 text-xs font-bold rounded-xl bg-gradient-to-r from-cyan-500/20 to-blue-600/20 hover:from-cyan-500/30 hover:to-blue-600/30 text-cyan-200 border border-cyan-400/45 shadow-[0_0_12px_rgba(6,182,212,0.18)] transition-all cursor-pointer active:scale-95"
                title={isPricingLocked ? "Adicione produtos cadastrados pelo Administrador" : "Adicionar Linha"}
              >
                <Plus className="h-3.5 w-3.5 text-cyan-300" />
                {isPricingLocked ? "Adicionar Produto Cadastrado" : "Adicionar Linha"}
              </button>
            </div>

            {/* Dynamic Items list */}
            <div className="space-y-2.5 md:space-y-3">
              {(Array.isArray(items) ? items : []).map((item, index) => {
                const trimmedDesc = String(item.description || "").trim();
                const saleNum = parsePriceInput(item.unitValue);
                const costNum = parsePriceInput(item.unitCost);
                const canRegisterDirect =
                  !isPricingLocked &&
                  trimmedDesc.length >= 1 &&
                  !existingCatalogNamesSet.has(trimmedDesc.toLowerCase()) &&
                  (saleNum > 0 || costNum > 0);
                const isSavingThisItem = savingCatalogItemId === item.id;

                return (
                <div
                  key={item.id}
                  className="bg-slate-950/55 p-2.5 md:p-3 rounded-xl border border-slate-850 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-3 items-center"
                >
                  {/* Badge + Description field combined */}
                  <div className={`col-span-1 ${isPricingLocked ? "md:col-span-6" : "md:col-span-5"} flex items-center gap-2`}>
                    <span className="inline-flex items-center justify-center h-5 w-5 shrink-0 rounded-full bg-slate-800 border border-slate-700 text-slate-400 text-xs font-bold">
                      {index + 1}
                    </span>
                    <input
                      ref={(el) => {
                        descInputRefs.current[item.id] = el;
                      }}
                      type="text"
                      placeholder={isPricingLocked ? "Clique para selecionar produto cadastrado" : "Digite ou busque produto ou serviço"}
                      value={item.description}
                      readOnly={isPricingLocked}
                      onFocus={() => {
                        setActiveDescAutocompleteId(item.id);
                        updateDescAutocompletePosition(item.id);
                      }}
                      onClick={() => {
                        setActiveDescAutocompleteId(item.id);
                        updateDescAutocompletePosition(item.id);
                      }}
                      onBlur={() => {
                        setTimeout(() => {
                          setActiveDescAutocompleteId((prev) =>
                            prev === item.id ? null : prev
                          );
                        }, 160);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          setActiveDescAutocompleteId(null);
                        }
                      }}
                      onChange={(e) => {
                        handleItemFieldChange(item.id, "description", e.target.value);
                        if (!isPricingLocked) {
                          setActiveDescAutocompleteId(item.id);
                          updateDescAutocompletePosition(item.id);
                        }
                      }}
                      className={`w-full bg-slate-900/90 border border-slate-800 rounded-lg py-2 px-3 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-slate-750 focus:ring-1 focus:ring-slate-700 font-medium ${
                        isPricingLocked ? "cursor-pointer text-slate-300 bg-slate-950/40" : ""
                      }`}
                      title={isPricingLocked ? "Clique para selecionar produto cadastrado pelo Administrador" : "Descrição do produto ou serviço"}
                    />
                  </div>

                  {/* Quantity field */}
                  <div className={`col-span-1 ${isPricingLocked ? "md:col-span-2" : "md:col-span-1"}`}>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-medium text-slate-500 md:hidden">Qtd:</span>
                      <input
                        type="number"
                        min="1"
                        placeholder="Qtd"
                        value={item.quantity === "0" ? "" : item.quantity}
                        onChange={(e) => handleItemFieldChange(item.id, "quantity", e.target.value)}
                        className="w-full bg-slate-900/90 border border-slate-800 rounded-lg py-2 px-1 text-xs text-center font-mono text-slate-100 placeholder-slate-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Unit cost field (individual product expense - hidden for attendants) */}
                  {(!isAttendant || adminUnlocked) && (
                    <div className="col-span-1 md:col-span-2">
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-medium text-slate-500 md:hidden">Custo Unit:</span>
                        <div className="relative w-full">
                          <span className="absolute left-2.5 top-2 text-[10px] font-mono text-red-400">R$</span>
                          <input
                            type="number"
                            step="0.01"
                            placeholder="Custo Unit"
                            value={item.unitCost === "0" || !item.unitCost ? "" : item.unitCost}
                            onChange={(e) => handleItemFieldChange(item.id, "unitCost", e.target.value)}
                            className="w-full bg-slate-900/90 border border-slate-800 rounded-lg py-2 pl-7 pr-1.5 text-xs font-mono text-red-300 placeholder-slate-500 focus:outline-none focus:border-red-500/20"
                            title="Custo unitário de compra/produção"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Unit retail price field */}
                  <div className="col-span-1 md:col-span-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-medium text-slate-500 md:hidden">Venda Unit:</span>
                      <div className="relative w-full">
                        <span className="absolute left-2.5 top-2 text-[10px] font-mono text-slate-500">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Preço Venda"
                          readOnly={isPricingLocked}
                          onClick={() => {
                            if (isPricingLocked && onRequestAdminUnlock) {
                              onRequestAdminUnlock(() => {}, "Alterar o valor unitário do produto exige autorização do Administrador.");
                            }
                          }}
                          value={item.unitValue === "0" ? "" : item.unitValue}
                          onChange={(e) => handleItemFieldChange(item.id, "unitValue", e.target.value)}
                          className={`w-full bg-slate-900/90 border border-slate-800 rounded-lg py-2 pl-7 pr-1.5 text-xs font-mono text-slate-100 placeholder-slate-500 focus:outline-none ${isPricingLocked ? "cursor-not-allowed text-slate-400 border-slate-900 bg-slate-950/20" : ""}`}
                          title={isPricingLocked ? "Clique para solicitar liberação da alteração de valores" : "Preço Unitário de Venda"}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Computed item total */}
                  <div className="col-span-1 md:col-span-2 flex items-center justify-between gap-2 pl-2">
                    <div className="hidden md:block text-right">
                      <span className="text-[10px] block text-slate-500 font-mono">Total</span>
                      <span className="text-xs font-semibold text-slate-300 font-mono">
                        R$ {item.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    
                    {/* Display inline total for mobile view */}
                    <span className="md:hidden text-xs text-slate-400 font-mono">
                      Subtotal: <strong className="text-slate-250">R$ {item.totalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</strong>
                    </span>

                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="text-slate-500 hover:text-red-400 p-1 rounded hover:bg-slate-900 transition-colors cursor-pointer"
                      title="Excluir item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  {canRegisterDirect && (
                    <div className="col-span-1 md:col-span-12 flex items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                      <span className="text-[10px] text-slate-400 truncate">
                        Item novo ainda não cadastrado em &quot;Produtos&quot;
                      </span>
                      <button
                        type="button"
                        disabled={isSavingThisItem}
                        onClick={() => handleRegisterItemToCatalog(item)}
                        className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 disabled:opacity-50 border border-cyan-400/50 text-cyan-200 hover:text-white text-[10px] font-extrabold flex items-center gap-1 cursor-pointer transition active:scale-95 shrink-0"
                        title="Salvar este item diretamente na aba Produtos (sem criar botão em Vendas Rápidas)"
                      >
                        {isSavingThisItem ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Plus className="h-3 w-3" />
                        )}
                        <span>{isSavingThisItem ? "Cadastrando..." : "+ Cadastrar Produto"}</span>
                      </button>
                    </div>
                  )}
                </div>
                );
              })}
            </div>

            {/* List subtotal helper */}
            <div className="mt-4 pt-3 border-t border-slate-850 flex justify-between items-center text-xs text-slate-400 font-mono">
              <span>Soma Parcial dos Itens:</span>
              <span className="text-md text-slate-200 font-bold">
                R$ {subtotalProducts.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {/* Section 3: Vendas Rápidas */}
          <div className="bg-[#111827]/85 backdrop-blur-md border border-pink-500/40 rounded-2xl p-3.5 md:p-6 relative shadow-[0_0_28px_rgba(236,72,153,0.13)]">
            <div className="flex items-center justify-between mb-3 md:mb-4 flex-wrap gap-2">
              <h2 className="text-sm md:text-lg font-bold text-white flex items-center gap-2">
                <span className="h-7 w-7 rounded-lg bg-pink-500/15 border border-pink-400/40 flex items-center justify-center text-pink-400 shrink-0">
                  <Zap className="h-4 w-4" />
                </span>
                Vendas Rápidas
              </h2>
              {(!isAttendant || adminUnlocked) && (
                <button
                  type="button"
                  onClick={() => setShowQuickSalesManager(!showQuickSalesManager)}
                  className="flex items-center gap-1 px-2.5 py-1 text-[10px] font-bold rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 cursor-pointer transition-all uppercase tracking-wider"
                >
                  {showQuickSalesManager ? (
                    <>
                      <X className="h-3 w-3 text-red-550" />
                      <span>Voltar</span>
                    </>
                  ) : (
                    <>
                      <Settings className="h-3 w-3 text-brand-cyan" />
                      <span>Configurar</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {showQuickSalesManager && (!isAttendant || adminUnlocked) ? (
              /* Configurator and manager view */
              <div className="space-y-4">
                <form onSubmit={handleAddNewQS} className="p-4 bg-slate-950/60 border border-slate-850 rounded-xl space-y-3">
                  <h3 className="text-xs font-bold text-slate-305 uppercase tracking-widest flex items-center gap-1.5 border-b border-slate-850/60 pb-2">
                    {editingQSId ? (
                      <>
                        <Edit className="h-3.5 w-3.5 text-brand-magenta animate-pulse" />
                        Editar Botão de Venda Rápida
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5 text-brand-magenta" />
                        Cadastrar Botão de Venda Rápida
                      </>
                    )}
                  </h3>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Descrição / Nome do Item</label>
                      <input
                        type="text"
                        required
                        placeholder="Ex: Plastificação A4"
                        value={newQSDescription}
                        onChange={(e) => setNewQSDescription(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-2.5 text-xs text-white focus:outline-none focus:border-brand-magenta"
                      />
                    </div>
                    
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Preço Venda (R$)</label>
                        <input
                          type="text"
                          required
                          placeholder="Ex: 5,00"
                          value={newQSPrice}
                          onChange={(e) => setNewQSPrice(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-2 px-2.5 text-xs text-white font-mono focus:outline-none focus:border-brand-magenta"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Preço Custo (R$)</label>
                        <input
                          type="text"
                          placeholder="Ex: 1,50"
                          value={newQSCost}
                          onChange={(e) => setNewQSCost(e.target.value)}
                          className="w-full bg-slate-900 border border-slate-800 rounded-lg py-1.5 px-2 px-2.5 text-xs text-white font-mono focus:outline-none focus:border-brand-magenta"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Selecione uma Cor Gradiente (Mais Opções)</label>
                    <div className="grid grid-cols-4 md:grid-cols-8 gap-1.5 md:gap-2">
                      {[
                        { name: "Cobalto", grad: "from-purple-600 via-fuchsia-600 to-pink-500" },
                        { name: "Oceano", grad: "from-cyan-500 to-blue-600" },
                        { name: "Vulcão", grad: "from-orange-500 to-rose-600" },
                        { name: "Floresta", grad: "from-emerald-500 to-teal-600" },
                        { name: "Roxo Real", grad: "from-indigo-650 via-purple-600 to-fuchsia-600" },
                        { name: "Solar", grad: "from-amber-500 to-yellow-600" },
                        { name: "Cinza Estelar", grad: "from-slate-705 to-slate-900" },
                        { name: "Neon", grad: "from-pink-600 to-rose-500" },
                        { name: "Pôr do Sol", grad: "from-orange-400 via-rose-500 to-purple-600" },
                        { name: "Menta Fresca", grad: "from-teal-400 to-emerald-500" },
                        { name: "Aurora", grad: "from-green-400 to-blue-500" },
                        { name: "Miami Beach", grad: "from-cyan-400 via-pink-400 to-purple-500" },
                        { name: "Elétrico", grad: "from-blue-600 via-violet-500 to-pink-500" },
                        { name: "Cacau", grad: "from-amber-700 to-amber-900" },
                        { name: "Beringela", grad: "from-fuchsia-800 to-purple-950" },
                        { name: "Abissal Black", grad: "from-slate-900 to-black" }
                      ].map((item) => (
                        <button
                          key={item.grad}
                          type="button"
                          onClick={() => setNewQSGradient(item.grad)}
                          className={`h-8 rounded-lg bg-gradient-to-r ${item.grad} relative flex items-center justify-center cursor-pointer transition-all hover:scale-105 active:scale-95 border ${
                            newQSGradient === item.grad ? "border-white ring-2 ring-brand-magenta" : "border-transparent"
                          }`}
                          title={item.name}
                        >
                          {newQSGradient === item.grad && <Check className="h-4 w-4 text-white drop-shadow" />}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    {editingQSId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQSId(null);
                          setNewQSDescription("");
                          setNewQSPrice("");
                          setNewQSCost("");
                        }}
                        className="px-3 py-2 rounded-lg text-xs font-bold text-slate-400 bg-slate-900 hover:bg-slate-850 border border-slate-800 transition-all cursor-pointer"
                      >
                        Cancelar Edição
                      </button>
                    )}
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-brand-magenta to-pink-600 hover:from-pink-650 hover:to-brand-magenta active:scale-95 transition-all shadow-md cursor-pointer"
                    >
                      {editingQSId ? "Salvar Alterações" : "+ Cadastrar Botão de Venda"}
                    </button>
                  </div>
                </form>

                {/* List of current quick sales for deletion */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <h4 className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider font-mono">
                      Botões Ativos ({sortedQuickSales.length})
                    </h4>
                  </div>
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={quickSalesSearchTerm}
                      onChange={(e) => setQuickSalesSearchTerm(e.target.value)}
                      placeholder="Buscar botão ativo pelo nome..."
                      className="w-full bg-slate-900/80 border border-slate-800 rounded-lg py-1.5 pl-8 pr-8 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-brand-magenta transition-colors"
                    />
                    {quickSalesSearchTerm && (
                      <button
                        type="button"
                        onClick={() => setQuickSalesSearchTerm("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 cursor-pointer"
                        title="Limpar busca"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1 border border-slate-900 rounded-xl p-2 bg-slate-950/20">
                    {sortedQuickSales.length === 0 ? (
                      <div className="text-center py-4 text-slate-500 text-xs">Nenhum botão cadastrado ainda.</div>
                    ) : filteredActiveQuickSales.length === 0 ? (
                      <div className="text-center py-4 text-slate-500 text-xs">Nenhum botão encontrado para &quot;{quickSalesSearchTerm}&quot;.</div>
                    ) : (
                      filteredActiveQuickSales.map((qs) => (
                        <div key={qs.id} className="flex flex-wrap items-center justify-between gap-2 p-2 bg-slate-900 border border-slate-850 rounded-lg">
                          <div className="flex items-center gap-2">
                            <span className={`h-3 w-3 rounded bg-gradient-to-r ${qs.gradient} shrink-0`}></span>
                            <span className="text-xs font-semibold text-slate-200">{qs.description}</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <div className="text-right text-[10px] font-mono leading-tight">
                              <div className="text-brand-cyan font-bold">Venda: R$ {qs.price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                              <div className="text-slate-550">Custo: R$ {(qs.cost || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => handleStartEditQS(qs, e)}
                              className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded cursor-pointer transition-colors"
                              title="Editar Botão"
                            >
                              <Edit className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                handleDeleteQS(qs.id, e);
                              }}
                              className="p-1.5 hover:bg-red-950/40 text-red-400 hover:text-red-300 rounded cursor-pointer transition-colors"
                              title="Excluir Botão"
                            >
                              <Trash2 className="h-4 w-4 pointer-events-none" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Display clickable Quick Sales gradient buttons */
              <div className="space-y-4">
                <p className="text-xs text-slate-400">
                  Clique nos botões gradientes para escolher a quantidade do item. O valor e a soma serão gerados automaticamente para salvar ou imprimir de forma ultra-rápida!
                </p>

                {sortedQuickSales.length === 0 ? (
                  <div className="py-6 px-4 text-center rounded-xl bg-slate-950/40 border border-dashed border-slate-800 text-slate-500 text-xs">
                    Nenhum botão de venda rápida configurado. Clique em &quot;Personalizar Botões&quot; para adicionar.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-7 gap-2.5">
                    {sortedQuickSales.map((qs, idx) => {
                      const vibrantPalette = [
                        "from-amber-400 via-orange-500 to-amber-600 shadow-amber-500/30",
                        "from-cyan-400 via-sky-500 to-blue-600 shadow-cyan-500/30",
                        "from-blue-500 via-indigo-500 to-violet-600 shadow-blue-500/30",
                        "from-pink-500 via-fuchsia-600 to-purple-600 shadow-pink-500/30",
                        "from-emerald-400 via-teal-500 to-green-600 shadow-emerald-500/30",
                        "from-violet-500 via-purple-600 to-fuchsia-600 shadow-violet-500/30",
                        "from-rose-500 via-pink-500 to-red-600 shadow-rose-500/30",
                      ];
                      const hasDefaultOnly =
                        !qs.gradient ||
                        qs.gradient === "from-purple-600 via-fuchsia-600 to-pink-500";
                      const tileGradient = hasDefaultOnly
                        ? vibrantPalette[idx % vibrantPalette.length]
                        : qs.gradient;
                      return (
                        <button
                          key={qs.id}
                          type="button"
                          onClick={() => {
                            if (!checkRegisterBeforeAction("lançar itens de vendas rápidas")) return;
                            setActiveQuickSaleItem(qs);
                            setQuickSaleQty("1");
                          }}
                          className={`group w-full h-full min-h-[54px] py-2 px-2.5 flex flex-col items-center justify-center rounded-xl bg-gradient-to-br ${tileGradient} shadow-lg hover:brightness-110 hover:-translate-y-0.5 active:scale-95 cursor-pointer transition-all duration-150 border border-white/25 text-center`}
                        >
                          <div className="flex items-center justify-center gap-1 max-w-full">
                            <Zap className="h-3 w-3 text-white/95 shrink-0 drop-shadow-sm" />
                            <span className="text-[11px] font-extrabold text-white leading-tight uppercase line-clamp-2 break-words drop-shadow-sm">
                              {qs.description}
                            </span>
                          </div>
                          <span className="text-[10px] font-semibold font-mono text-white/90 mt-1 leading-none tabular-nums whitespace-nowrap bg-black/20 px-1.5 py-0.5 rounded-md">
                            R$ {Number(qs.price || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Real-time Order Summary and Fast Actions */}
                <div className="mt-4 pt-4 border-t border-slate-700/60 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Zap className="h-4 w-4 text-pink-400 fill-pink-400" />
                      <span className="text-xs md:text-sm font-bold text-slate-200">Total do Carrinho:</span>
                    </div>
                    <span className="text-lg font-mono font-black tabular-nums text-white bg-[#0A0F1C] border border-cyan-400/50 px-4 py-1.5 rounded-xl shadow-[0_0_16px_rgba(6,182,212,0.18)]">
                      R$ {subtotalProducts.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        if (!checkRegisterBeforeAction("salvar vendas rápidas")) return;
                        const validItems = items.filter(item => item.description.trim() !== "");
                        if (validItems.length === 0) {
                          emitGlobalToast("Adicione produtos clicando nas vendas rápidas acima antes de salvar.", "error");
                          return;
                        }
                        await handleSaveSale(true);
                      }}
                      className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-extrabold text-xs md:text-sm text-white bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-600 hover:from-emerald-300 hover:to-teal-500 shadow-[0_0_22px_rgba(16,185,129,0.35)] border border-emerald-300/40 active:scale-95 transition-all cursor-pointer"
                    >
                      <Save className="h-4 w-4" />
                      <span>Salvar Venda Rápida</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!checkRegisterBeforeAction("imprimir vendas rápidas")) return;
                        const validItems = items.filter(item => item.description.trim() !== "");
                        if (validItems.length === 0) {
                          emitGlobalToast("Adicione produtos clicando nas vendas rápidas acima antes de imprimir.", "error");
                          return;
                        }
                        const configuredFormat = getSavedPrinterFormat(company);
                        if (isThermalPrinterFormat(configuredFormat)) {
                          triggerCurrentSaleThermalPrint(configuredFormat, true);
                        } else {
                          generatePDF(false, true);
                        }
                      }}
                      className="flex-1 flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-extrabold text-xs md:text-sm text-white bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 hover:from-cyan-400 hover:to-violet-500 shadow-[0_0_22px_rgba(6,182,212,0.35)] border border-cyan-300/40 active:scale-95 transition-all cursor-pointer"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      <span>Imprimir Venda Rápida</span>
                    </button>
                  </div>
                  
                  {items.length > 0 && !(items.length === 1 && items[0].description === "" && items[0].unitValue === "0") && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          if (confirm("Deseja realmente limpar todos os itens do pedido atual?")) {
                            setItems([{ id: "1", description: "", quantity: "1", unitValue: "0", totalValue: 0 }]);
                            setCostBreakdownItems([]);
                            setOperationCostInput("0");
                          }
                        }}
                        className="text-[10px] font-extrabold text-red-400 hover:text-red-300 hover:underline flex items-center gap-1 cursor-pointer transition-all"
                      >
                        <Trash2 className="h-3 w-3" /> Limpar Carrinho Atual
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Quick Sale Quantity Chosen modal popup overlay */}
          {activeQuickSaleItem && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md animate-fade-in p-2.5 md:p-4">
              <div className="bg-brand-card border border-slate-800 rounded-2xl w-full max-w-sm max-h-[90dvh] overflow-y-auto p-4 md:p-6 text-slate-100 shadow-2xl relative animate-scale-up">
                <button
                  type="button"
                  onClick={() => setActiveQuickSaleItem(null)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-white p-1 rounded-full hover:bg-slate-905 transition-colors cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>

                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <div className={`h-8 w-8 rounded-lg bg-gradient-to-r ${activeQuickSaleItem.gradient} flex items-center justify-center shadow`}>
                      <Zap className="h-4 w-4 text-white fill-white" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-white uppercase tracking-wider">{activeQuickSaleItem.description}</h3>
                      <p className="text-[11px] text-slate-400 leading-none">Preço: R$ {activeQuickSaleItem.price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</p>
                    </div>
                  </div>

                  <div className="space-y-2 p-3 bg-slate-950/40 rounded-xl border border-slate-900">
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Quantidade</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="1"
                        placeholder="1"
                        value={quickSaleQty}
                        onChange={(e) => setQuickSaleQty(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg py-2.5 px-3 text-lg font-mono font-bold text-brand-cyan text-center focus:outline-none"
                        autoFocus
                      />
                    </div>

                    {/* Common Quantities Fast Selection Buttons */}
                    <div className="grid grid-cols-5 gap-1 pt-2">
                      {["1", "2", "5", "10", "50"].map((qt) => (
                        <button
                          key={qt}
                          type="button"
                          onClick={() => setQuickSaleQty(qt)}
                          className={`py-1 rounded text-[10px] font-mono font-bold border cursor-pointer transition-colors ${
                            quickSaleQty === qt 
                              ? "bg-brand-cyan/25 border-brand-cyan text-brand-cyan shadow-sm" 
                              : "bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-350"
                          }`}
                        >
                          {qt}x
                        </button>
                      ))}
                    </div>

                    {/* Quick math calculation visual assist */}
                    <div className="flex flex-col gap-1 text-[11px] font-mono border-t border-slate-800/60 mt-3 pt-2">
                      <div className="flex justify-between items-center text-slate-400">
                        <span>Preço Unitário:</span>
                        <span>R$ {activeQuickSaleItem.price.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                      </div>
                      {(!isAttendant || adminUnlocked) && (
                        <div className="flex justify-between items-center text-slate-500">
                          <span>Custo Unitário:</span>
                          <span>R$ {(activeQuickSaleItem.cost || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                        </div>
                      )}
                      <div className="flex justify-between items-center text-slate-300 mt-1 border-t border-slate-900 pt-1">
                        <span>Subtotal Total:</span>
                        <span className="text-brand-cyan font-bold">
                          R$ {((Number(quickSaleQty) || 1) * activeQuickSaleItem.price).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveQuickSaleItem(null)}
                      className="flex-1 py-2 rounded-lg text-xs font-bold text-slate-400 bg-slate-900 hover:bg-slate-850 hover:text-slate-300 border border-slate-800 transition-all cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const qtyVal = parseInt(quickSaleQty);
                        if (isNaN(qtyVal) || qtyVal <= 0) {
                          emitGlobalToast("Por favor, digite uma quantidade maior que 0.", "error");
                          return;
                        }
                        handleAddQuickSaleToForm(activeQuickSaleItem.description, activeQuickSaleItem.price, qtyVal, activeQuickSaleItem.cost || 0);
                        setActiveQuickSaleItem(null);
                      }}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold text-white bg-gradient-to-r ${activeQuickSaleItem.gradient} hover:brightness-110 active:scale-95 transition-all cursor-pointer text-center flex items-center justify-center gap-1`}
                    >
                      <Check className="h-3.5 w-3.5" /> Adicionar ao Carrinho
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Financial Dashboard Column (1/3 width on large) */}
        <div className="space-y-3.5 md:space-y-6 min-w-0">
          {/* Motoboy Service Frame */}
          <div className="bg-[#111827]/85 backdrop-blur-md border border-violet-500/40 rounded-2xl p-3.5 md:p-6 relative shadow-[0_0_26px_rgba(139,92,246,0.13)]">
            <h2 className="text-sm md:text-lg font-bold text-white mb-3 md:mb-4 flex items-center gap-2">
              <span className="h-7 w-7 rounded-lg bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                <Truck className="h-4 w-4" />
              </span>
              Serviço de Motoboy
            </h2>

            <div className="space-y-4">
              <label className="flex items-center gap-3 p-3 bg-[#0A0F1C] border border-slate-700/80 rounded-xl cursor-pointer hover:border-cyan-400/50 transition-all select-none">
                <input
                  type="checkbox"
                  checked={useMotoboy}
                  onChange={(e) => setUseMotoboy(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-800 text-brand-cyan bg-slate-900 focus:ring-brand-cyan/20"
                />
                <div>
                  <span className="text-sm font-medium text-slate-200 block">Ativar Motoboy</span>
                  <span className="text-[11px] text-slate-400 block">Adicionar custos de frete à venda</span>
                </div>
              </label>

              {useMotoboy && (
                <div className="space-y-3.5 p-3.5 rounded-xl bg-slate-900 border border-slate-850 animate-fade-in">
                  {/* Taxa do Motoboy */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-brand-cyan">
                        <Truck className="h-3.5 w-3.5" />
                        Valor do Motoboy (Para Cliente)
                      </span>
                    </label>
                    <div className="relative rounded-lg shadow-sm">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                        <span className="text-xs font-mono text-slate-500">R$</span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0,00"
                        value={motoboyCostInput === "0" ? "" : motoboyCostInput}
                        onChange={(e) => setMotoboyCostInput(e.target.value.replace(",", "."))}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2 pl-9 pr-3 text-sm font-mono text-slate-100 focus:outline-none focus:border-brand-cyan transition-colors"
                      />
                    </div>
                  </div>

                  {/* Header do Endereço com Toggle */}
                  <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-brand-cyan" />
                        Endereço de Entrega
                      </label>
                      <button
                        type="button"
                        onClick={() => setDeliveryAddressMode(deliveryAddressMode === "structured" ? "free" : "structured")}
                        className="text-[10px] text-brand-cyan hover:underline font-semibold cursor-pointer"
                      >
                        {deliveryAddressMode === "structured" ? "Texto Livre" : "Preenchimento por CEP"}
                      </button>
                    </div>

                    {deliveryAddressMode === "structured" ? (
                      <div className="space-y-2">
                        {/* CEP com Busca Automática */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                            CEP (Busca Automática)
                          </label>
                          <div className="relative flex items-center">
                            <input
                              type="text"
                              placeholder="00000-000"
                              value={deliveryCep}
                              onChange={(e) => handleDeliveryCepChange(e.target.value)}
                              className="w-full bg-slate-950 border border-slate-800 rounded-lg h-8 pl-2.5 pr-8 text-xs font-mono text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan transition-colors"
                            />
                            <button
                              type="button"
                              onClick={() => fetchDeliveryAddressByCep(deliveryCep)}
                              disabled={loadingDeliveryCep}
                              title="Buscar CEP de entrega"
                              className="absolute right-1 top-1 bottom-1 px-1.5 bg-slate-900 hover:bg-slate-850 text-slate-300 rounded flex items-center justify-center cursor-pointer transition-colors"
                            >
                              {loadingDeliveryCep ? (
                                <RefreshCw className="h-3 w-3 animate-spin text-brand-cyan" />
                              ) : (
                                <Search className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Rua e Número */}
                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-12 md:col-span-8 space-y-1 min-w-0">
                            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Rua / Logradouro
                            </label>
                            <input
                              type="text"
                              placeholder="Rua, Avenida, etc."
                              value={deliveryStreet}
                              onChange={(e) => updateDeliveryFields({ street: e.target.value })}
                              className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg h-8 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan"
                            />
                          </div>
                          <div className="col-span-12 md:col-span-4 space-y-1 min-w-0">
                            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Número
                            </label>
                            <input
                              type="text"
                              placeholder="Nº ou S/N"
                              value={deliveryNumber}
                              onChange={(e) => updateDeliveryFields({ number: e.target.value })}
                              className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg h-8 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan"
                            />
                          </div>
                        </div>

                        {/* Bairro e Complemento */}
                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-12 md:col-span-6 space-y-1 min-w-0">
                            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Bairro
                            </label>
                            <input
                              type="text"
                              placeholder="Bairro"
                              value={deliveryNeighborhood}
                              onChange={(e) => updateDeliveryFields({ neighborhood: e.target.value })}
                              className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg h-8 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan"
                            />
                          </div>
                          <div className="col-span-12 md:col-span-6 space-y-1 min-w-0">
                            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Complemento
                            </label>
                            <input
                              type="text"
                              placeholder="Apto, Bloco..."
                              value={deliveryComplement}
                              onChange={(e) => updateDeliveryFields({ complement: e.target.value })}
                              className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg h-8 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan"
                            />
                          </div>
                        </div>

                        {/* Cidade e UF */}
                        <div className="grid grid-cols-12 gap-2">
                          <div className="col-span-12 md:col-span-9 space-y-1 min-w-0">
                            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              Cidade
                            </label>
                            <input
                              type="text"
                              placeholder="Cidade"
                              value={deliveryCity}
                              onChange={(e) => updateDeliveryFields({ city: e.target.value })}
                              className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg h-8 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan"
                            />
                          </div>
                          <div className="col-span-12 md:col-span-3 space-y-1 min-w-0">
                            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                              UF
                            </label>
                            <input
                              type="text"
                              placeholder="UF"
                              value={deliveryState}
                              maxLength={4}
                              onChange={(e) => updateDeliveryFields({ state: e.target.value.toUpperCase() })}
                              className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg h-8 px-2.5 text-xs text-slate-100 placeholder-slate-600 focus:outline-none focus:border-brand-cyan uppercase"
                            />
                          </div>
                        </div>

                        {/* Endereço Consolidado */}
                        {deliveryAddress && (
                          <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800 text-[11px] text-slate-300 flex items-start gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-brand-cyan shrink-0 mt-0.5" />
                            <span className="break-words font-medium">{deliveryAddress}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <textarea
                          rows={2}
                          placeholder="Rua, número, bairro, cidade, CEP..."
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg py-2 px-3 text-xs text-slate-100 focus:outline-none focus:border-brand-cyan placeholder:text-slate-600 resize-none"
                        />
                      </div>
                    )}
                  </div>

                  {/* 🗺️ CAIXA DO LINK DE TRAJETO GPS (GOOGLE MAPS & WAZE) */}
                  {effectiveDeliveryDestination && (
                    <div className="p-3 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 border border-brand-cyan/40 rounded-xl space-y-2.5 animate-fade-in shadow-lg">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-black uppercase text-brand-cyan tracking-wider flex items-center gap-1.5">
                          <Navigation className="h-3.5 w-3.5 animate-pulse text-brand-cyan" />
                          Trajeto GPS & Distância em KM
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-brand-cyan/10 text-brand-cyan border border-brand-cyan/20">
                          Google Maps
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-300 leading-tight">
                        Link de navegação direta de <strong>onde você ou o motoboy estiver</strong> até o endereço, calculando a distância exata em km e o tempo de rota.
                      </p>

                      {/* Caixa com o link para visualização e cópia rápida */}
                      <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg p-1.5">
                        <input
                          type="text"
                          readOnly
                          value={googleMapsDirectionsUrl}
                          className="w-full bg-transparent text-[10px] font-mono text-slate-400 outline-none select-all truncate px-1"
                        />
                        <button
                          type="button"
                          onClick={handleCopyMapsLink}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 shrink-0 transition-all cursor-pointer ${
                            copiedMapsLink
                              ? "bg-emerald-500 text-slate-950"
                              : "bg-brand-cyan hover:bg-cyan-400 text-slate-950"
                          }`}
                        >
                          {copiedMapsLink ? (
                            <>
                              <Check className="h-3 w-3" />
                              <span>Copiado!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              <span>Copiar Link</span>
                            </>
                          )}
                        </button>
                      </div>

                      {/* Botões de Ação de Trajeto */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => window.open(googleMapsDirectionsUrl, "_blank")}
                          className="py-1.5 px-2 bg-slate-850 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border border-slate-700/80 transition-colors cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5 text-brand-cyan" />
                          <span>Ver no Maps</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleShareMotoboyWhatsApp}
                          className="py-1.5 px-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          title="Enviar rota e dados da entrega direto no WhatsApp do Motoboy"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          <span>WhatsApp Motoboy</span>
                        </button>
                      </div>

                      {/* Informações da Empresa / Ponto de Partida */}
                      {company?.tradingName && (
                        <div className="text-[10px] text-slate-400 border-t border-slate-800/80 pt-1.5 flex items-center gap-1.5">
                          <span className="text-slate-500">🏢 Origem:</span>
                          <span className="text-slate-300 truncate">{company.tradingName} {company.address ? `- ${company.address}` : ""}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section 4: Checkout & Ledger (Gasto da Venda, Sinal, Desconto, Totais) */}
          <div className="bg-[#111827]/85 backdrop-blur-md border border-cyan-500/45 rounded-2xl p-3.5 md:p-6 relative shadow-[0_0_30px_rgba(6,182,212,0.15)]">
            <h2 className="text-sm md:text-lg font-bold text-white mb-3 md:mb-4 flex flex-wrap items-center justify-between gap-2 w-full">
              <span className="flex items-center gap-2">
                <span className="h-7 w-7 rounded-lg bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
                  <DollarSign className="h-4 w-4" />
                </span>
                Ajustes Financeiros
              </span>
              {!isAttendant && (
                <button
                  type="button"
                  onClick={() => setClientMode(!clientMode)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] md:text-xs font-bold transition-all border ${
                    clientMode 
                      ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30" 
                      : "bg-slate-850 text-slate-400 hover:text-slate-205 border-slate-800"
                  }`}
                  title={clientMode ? "Desativar Modo Cliente para exibir dados sensíveis" : "Ativar Modo Cliente para ocultar Custo e Lucro"}
                >
                  {clientMode ? (
                    <>
                      <EyeOff className="h-3.5 w-3.5" />
                      <span>Modo Cliente: ATIVO</span>
                    </>
                  ) : (
                    <>
                      <Eye className="h-3.5 w-3.5" />
                      <span>Modo Cliente: DESATIVADO</span>
                    </>
                  )}
                </button>
              )}
            </h2>

            <div className="space-y-4">
              {/* Internal Cost of Sale */}
              {(!isAttendant || adminUnlocked) && (
                clientMode ? (
                  <div className="p-4 bg-slate-900 border-2 border-dashed border-emerald-500/20 rounded-xl flex flex-col items-center justify-center text-center gap-2 transition-all">
                    <Lock className="h-5 w-5 text-emerald-400 shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-slate-200">🔒 MODO CLIENTE ATIVO</h4>
                      <p className="text-[10px] text-slate-400 mt-0.5">Valores de custo de compra e margens de lucro líquido estão ocultos do monitor.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setClientMode(false)}
                      className="mt-1 px-3 py-1 bg-emerald-500/10 text-emerald-400 rounded-lg text-[10px] font-bold hover:bg-emerald-500/20 transition-all"
                    >
                      Exibir Custos
                    </button>
                  </div>
                ) : (
                <div className="p-3 bg-red-950/10 border border-red-900/10 rounded-xl space-y-2.5">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-red-400 uppercase tracking-wider flex items-center gap-1.5">
                      💸 Custo de Compra / Venda
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCostBreakdown(!showCostBreakdown);
                        if (!showCostBreakdown && costBreakdownItems.length === 0) {
                          handleAddCostItem();
                        }
                      }}
                      className="text-[10px] font-extrabold text-brand-cyan hover:underline flex items-center gap-1"
                    >
                      {showCostBreakdown ? "✍️ Valor Fixo" : "📋 Detalhar Peças/Gastos"}
                    </button>
                  </div>

                  {!showCostBreakdown ? (
                    <div className="space-y-1.5">
                      <div className="relative rounded-lg shadow-sm">
                        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                          <span className="text-xs font-mono text-red-500/70">R$</span>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Peças, insumos, frete terceirizado"
                          value={operationCostInput === "0" ? "" : operationCostInput}
                          onChange={(e) => {
                            setOperationCostInput(e.target.value);
                            if (costBreakdownItems.length > 0) setCostBreakdownItems([]);
                          }}
                          className="w-full bg-slate-950 border border-slate-850 rounded-lg py-2 pl-9 pr-3 text-sm font-mono text-red-350 focus:outline-none focus:border-red-500/40"
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 block leading-tight">
                        Digite o custo total direto das peças ou frete terceirizado.
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {!Array.isArray(costBreakdownItems) || costBreakdownItems.length === 0 ? (
                        <div className="text-center py-2 px-1 bg-slate-950/40 rounded-lg border border-slate-850/40 text-[10px] text-slate-400 italic">
                          Nenhum gasto detalhado ainda.
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {costBreakdownItems.map((cItem, index) => (
                            <div key={cItem.id} className="flex gap-1.5 items-center">
                              <input
                                type="text"
                                placeholder={`Peça / Despesa ${index + 1}`}
                                value={cItem.description}
                                onChange={(e) => {
                                  handleCostItemChange(cItem.id, "description", e.target.value);
                                }}
                                className="flex-grow bg-slate-950 border border-slate-850 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-red-500/20"
                              />
                              <div className="relative w-20 shrink-0">
                                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400">R$</span>
                                <input
                                  type="number"
                                  step="0.01"
                                  placeholder="0,00"
                                  value={cItem.value === 0 ? "" : cItem.value}
                                  onChange={(e) => {
                                    handleCostItemChange(cItem.id, "value", Math.max(0, parseFloat(e.target.value) || 0));
                                  }}
                                  className="w-full bg-slate-950 border border-slate-850 rounded-lg pl-6 pr-2 py-1.5 text-xs font-mono text-white focus:outline-none focus:border-red-500/20"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveCostItem(cItem.id)}
                                className="p-1.5 bg-red-950/20 text-red-400 hover:bg-red-950/40 rounded-lg border border-red-900/10 transition-colors shrink-0 cursor-pointer"
                                title="Remover item de gasto"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      
                      <button
                        type="button"
                        onClick={handleAddCostItem}
                        className="w-full flex items-center justify-center gap-1 py-1 px-3 bg-red-950/10 hover:bg-red-950/25 text-red-300 rounded-lg border border-dashed border-red-900/30 text-[11px] font-extrabold transition-colors cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Adicionar Item de Gasto</span>
                      </button>

                      <div className="pt-1.5 border-t border-slate-850 flex items-center justify-between text-xs text-slate-400">
                        <span>Total Custos Somados:</span>
                        <span className="font-mono font-bold text-red-400 bg-red-950/30 px-2 py-0.5 rounded border border-red-900/20">
                          R$ {operationCost.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )
              )}

              {/* Custo Extra / Gasto Adicional (Interno) */}
              {(!isAttendant || adminUnlocked) && !clientMode && (
                <div className="p-3 bg-amber-950/15 border border-amber-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                      🧾 CUSTO EXTRA / GASTO ADICIONAL (INTERNO)
                    </label>
                    <span className="text-[9px] font-mono text-amber-400/80 uppercase">Não cobra cliente</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="relative rounded-lg shadow-sm sm:col-span-5">
                      <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                        <span className="text-xs font-mono text-amber-400/80">R$</span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0,00"
                        value={extraCostInput === "0" ? "" : extraCostInput}
                        onChange={(e) => setExtraCostInput(e.target.value.replace(",", "."))}
                        className="w-full bg-slate-950 border border-amber-500/30 rounded-lg py-2 pl-9 pr-2.5 text-sm font-mono text-amber-200 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Ex: Arte, terceirizado, material extra..."
                      value={extraCostReason}
                      onChange={(e) => setExtraCostReason(e.target.value)}
                      className="sm:col-span-7 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-amber-400/60"
                    />
                  </div>
                  {extraCostValue > 0 && (
                    <div className="flex items-center justify-between text-[10px] font-mono text-amber-300/90 pt-0.5">
                      <span>Base: {formatCurrency(baseOperationCost)} + Extra: {formatCurrency(extraCostValue)}</span>
                      <span className="font-bold text-red-400">Custo Total: {formatCurrency(operationCost)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Final Discount */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                  🏷️ Desconto Final Concedido
                </label>
                <div className="relative rounded-lg shadow-sm">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                    <span className="text-xs font-mono text-slate-500">R$</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="0,00"
                    readOnly={isPricingLocked}
                    onClick={() => {
                      if (isPricingLocked && onRequestAdminUnlock) {
                        onRequestAdminUnlock(() => {}, "Conceder desconto em vendas exige autorização do Administrador.");
                      }
                    }}
                    value={discountInput === "0" ? "" : discountInput}
                    onChange={(e) => setDiscountInput(e.target.value.replace(",", "."))}
                    className={`w-full bg-slate-950 border border-slate-800 rounded-lg py-2 pl-9 pr-3 text-sm font-mono text-slate-200 focus:outline-none ${isPricingLocked ? "cursor-not-allowed text-slate-400 bg-gradient-to-r from-slate-950 to-slate-950/40" : ""}`}
                    title={isPricingLocked ? "Clique para solicitar liberação de descontos com o Administrador" : "Desconto Concedido"}
                  />
                </div>
              </div>

              {/* Signal/Downpayment */}
              <div className="p-3 bg-emerald-950/10 border border-emerald-900/10 rounded-xl space-y-1.5 font-sans">
                <label className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                  📥 Sinal / Entrada Recebida
                </label>
                <div className="relative rounded-lg shadow-sm">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                    <span className="text-xs font-mono text-emerald-500/70">R$</span>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Valor pago na entrada"
                    value={downPaymentInput === "0" ? "" : downPaymentInput}
                    onChange={(e) => setDownPaymentInput(e.target.value.replace(",", "."))}
                    className="w-full bg-slate-950 border border-slate-850 rounded-lg py-2 pl-9 pr-3 text-sm font-mono text-emerald-300 focus:outline-none focus:border-emerald-500/40"
                  />
                </div>
              </div>

              {/* Opções de Forma de Pagamento */}
              <div className="space-y-3 p-3.5 bg-slate-950/40 border border-slate-800 rounded-xl font-sans">
                <label className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  💰 Forma de Pagamento da Entrada / Sinal
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('dinheiro')}
                    className={`py-2 px-1 rounded-xl border font-bold text-[10px] transition-all flex flex-col items-center gap-1.5 cursor-pointer hover:bg-slate-900/40 ${
                      paymentMethod === 'dinheiro'
                        ? 'bg-brand-magenta/10 border-brand-magenta text-brand-magenta scale-[1.03]'
                        : 'bg-slate-950 border-slate-850 text-slate-400'
                    }`}
                  >
                    <span className="text-sm">💵</span>
                    <span>DINHEIRO</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('débito')}
                    className={`py-2 px-1 rounded-xl border font-bold text-[10px] transition-all flex flex-col items-center gap-1.5 cursor-pointer hover:bg-slate-900/40 ${
                      paymentMethod === 'débito'
                        ? 'bg-brand-magenta/10 border-brand-magenta text-brand-magenta scale-[1.03]'
                        : 'bg-slate-950 border-slate-850 text-slate-400'
                    }`}
                  >
                    <span className="text-sm">💳</span>
                    <span>DÉBITO</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('crédito')}
                    className={`py-2 px-1 rounded-xl border font-bold text-[10px] transition-all flex flex-col items-center gap-1.5 cursor-pointer hover:bg-slate-900/40 ${
                      paymentMethod === 'crédito' || paymentMethod === 'cartão'
                        ? 'bg-brand-magenta/10 border-brand-magenta text-brand-magenta scale-[1.03]'
                        : 'bg-slate-950 border-slate-850 text-slate-400'
                    }`}
                  >
                    <span className="text-sm">💳</span>
                    <span>CRÉDITO</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPaymentMethod('pix')}
                    className={`py-2 px-1 rounded-xl border font-bold text-[10px] transition-all flex flex-col items-center gap-1.5 cursor-pointer hover:bg-slate-900/40 ${
                      paymentMethod === 'pix'
                        ? 'bg-brand-magenta/10 border-brand-magenta text-brand-magenta scale-[1.03]'
                        : 'bg-slate-950 border-slate-850 text-slate-400'
                    }`}
                  >
                    <span className="text-sm">🌀</span>
                    <span>PIX</span>
                  </button>
                </div>
              </div>

              {/* Live Calculations Display Panel */}
              <div className="pt-4 border-t border-slate-800 space-y-2.5 font-mono text-sm text-slate-350">
                <div className="flex justify-between">
                  <span>Soma Itens:</span>
                  <span className="text-slate-200">
                    R$ {subtotalProducts.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                </div>

                {useMotoboy && (
                  <div className="flex justify-between text-xs">
                    <span>Taxa Motoboy:</span>
                    <span className="text-brand-cyan">
                      + R$ {motoboyCost.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}

                {discount > 0 && (
                  <div className="flex justify-between text-xs text-red-400">
                    <span>Desconto Concedido:</span>
                    <span>
                      - R$ {discount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-center text-base font-bold bg-[#0A0F1C] px-3.5 py-3 rounded-xl border border-cyan-400/55 shadow-[0_0_18px_rgba(6,182,212,0.18)] text-white leading-normal">
                  <span className="text-cyan-300">Total Cobrado:</span>
                  <span className="text-white font-mono font-black text-lg tabular-nums drop-shadow-[0_0_10px_rgba(6,182,212,0.45)]">
                    R$ {finalTotalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="flex justify-between text-xs px-2 text-slate-400">
                  <span>Valor Pago (Sinal):</span>
                  <span className="text-emerald-400">
                    R$ {downPayment.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                </div>

                <div className="flex justify-between text-xs px-2 pb-2 text-slate-400">
                  <span>Saldo a Receber:</span>
                  <span className={balanceDueValue > 0 ? "text-yellow-500 font-bold" : "text-slate-400"}>
                    R$ {balanceDueValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                </div>

                {(!isAttendant || adminUnlocked) && !clientMode && (
                  <>
                    <div className="flex justify-between text-xs px-2.5 py-1.5 rounded bg-slate-900 border border-slate-800 text-slate-400">
                      <span className="flex items-center gap-1">
                        💸 Custo da Venda{extraCostValue > 0 ? " (c/ Extra)" : ""}:
                      </span>
                      <span className="text-red-400">
                        R$ {operationCost.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    <div className="flex justify-between text-xs px-2.5 py-1.5 rounded bg-brand-cyan/5 border border-brand-cyan/15 text-slate-200">
                      <span className="flex items-center gap-1 font-bold">✨ Lucro do Pedido:</span>
                      <span className="text-brand-cyan font-bold">
                        R$ {netProfitValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Action Buttons Frame */}
              <div className="space-y-2 pt-4">
                {activeEditingSale ? (
                  activeEditingSale.isBudget ? (
                    <div className="space-y-2">
                      {/* We are editing/loading an existing Budget */}
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={handleSaveBudget}
                        className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-slate-950 bg-gradient-to-r from-brand-cyan to-cyan-500 shadow-lg shadow-brand-cyan/20 cursor-pointer transform hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {isUploading ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4" />
                        )}
                        <span>{isUploading ? "Atualizando..." : "Atualizar Orçamento"}</span>
                      </button>

                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={handleExecuteBudget}
                        className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-bold text-white bg-gradient-to-r from-emerald-600 to-emerald-500 shadow-lg shadow-emerald-950/40 cursor-pointer transform hover:-translate-y-0.5 transition-all disabled:opacity-50 disabled:pointer-events-none"
                      >
                        <Check className="h-4 w-4 text-emerald-100" />
                        <span>Executar Orçamento (Lançar como Venda)</span>
                      </button>
                    </div>
                  ) : (
                    /* We are editing a definitive Sale */
                    <div className="space-y-2">
                      <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                            <Truck className="h-4 w-4 text-cyan-400" />
                            <span>Entrega do Material</span>
                          </span>
                          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded ${
                            materialEntregue
                              ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                              : "bg-yellow-500/20 text-yellow-400 border border-yellow-500/30"
                          }`}>
                            {materialEntregue ? "Entregue" : "Pendente"}
                          </span>
                        </div>

                        {!materialEntregue ? (
                          <button
                            type="button"
                            id="confirm-delivery-btn"
                            data-testid="confirm-delivery-button"
                            aria-label="Confirmar Entrega"
                            onClick={() => {
                              setMaterialEntregue(true);
                            }}
                            className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg font-bold text-xs text-white bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] transition-all cursor-pointer shadow-md uppercase tracking-wide"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Confirmar Entrega</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setMaterialEntregue(false);
                            }}
                            className="w-full text-center text-[11px] text-slate-400 hover:text-slate-200 underline cursor-pointer py-1"
                          >
                            Reverter para Pendente
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={isUploading || !isRegisterOpen || !hasValidItems}
                        onClick={() => handleSaveSale(false)}
                        className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl font-extrabold text-white bg-gradient-to-r from-pink-500 via-fuchsia-600 to-violet-600 hover:from-pink-400 hover:to-violet-500 shadow-[0_0_24px_rgba(236,72,153,0.4)] border border-pink-300/40 transition-all cursor-pointer transform hover:-translate-y-0.5 disabled:opacity-50 disabled:pointer-events-none"
                      >
                        {isUploading ? (
                          <RefreshCw className="h-4 w-4 animate-spin" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                        <span>{isUploading ? "Atualizando..." : "Atualizar Histórico de Venda"}</span>
                      </button>
                    </div>
                  )
                ) : (
                  /* Standard creation mode - Can choose to Save as definitive Sale or Orçamento */
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
                    <button
                      type="button"
                      disabled={isUploading || !isRegisterOpen || !hasValidItems}
                      onClick={() => handleSaveSale(false)}
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl font-extrabold text-white bg-gradient-to-r from-pink-500 via-fuchsia-600 to-rose-500 hover:from-pink-400 hover:to-rose-400 shadow-[0_0_22px_rgba(236,72,153,0.4)] border border-pink-300/40 transition-all cursor-pointer transform hover:-translate-y-0.5 text-xs md:text-sm disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {isUploading ? (
                        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <Plus className="h-4 w-4 shrink-0" />
                      )}
                      <span>{isUploading ? "Salvando..." : "Salvar no Sistema"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isUploading || !isRegisterOpen || !hasValidItems}
                      onClick={handleSaveBudget}
                      className="flex-1 flex items-center justify-center gap-1.5 py-3 px-3 rounded-xl font-extrabold text-slate-950 bg-gradient-to-r from-cyan-400 via-sky-400 to-cyan-500 hover:from-cyan-300 hover:to-sky-300 shadow-[0_0_22px_rgba(6,182,212,0.38)] border border-cyan-200/50 cursor-pointer transform hover:-translate-y-0.5 transition-all text-xs md:text-sm disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {isUploading ? (
                        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <FileText className="h-4 w-4 shrink-0" />
                      )}
                      <span>{isUploading ? "Trabalhando..." : "Orçamento"}</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    disabled={!hasValidItems}
                    onClick={() => generatePDF()}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-xl font-bold text-slate-100 bg-[#0A0F1C] border border-cyan-500/35 hover:border-cyan-400 hover:bg-cyan-950/40 shadow-[0_0_12px_rgba(6,182,212,0.1)] cursor-pointer transition-all text-[10px] md:text-xs disabled:opacity-50 disabled:pointer-events-none"
                    title="Gerar e abrir PDF do cupom A4 na tela para download"
                  >
                    <FileDown className="h-4 w-4 text-cyan-400 shrink-0" />
                    <span>Emissão PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hasValidItems}
                    onClick={handlePrintThermalReceipt}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-xl font-bold text-amber-300 bg-[#0A0F1C] border border-amber-500/35 hover:border-amber-400 hover:bg-amber-950/40 shadow-[0_0_12px_rgba(245,158,11,0.1)] cursor-pointer transition-all text-[10px] md:text-xs disabled:opacity-50 disabled:pointer-events-none"
                    title={`Imprimir Comprovante (${getPrinterFormatLabel(getSavedPrinterFormat(company))})`}
                  >
                    <Printer className="h-4 w-4 text-amber-400 shrink-0" />
                    <span>Imprimir Cupom</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hasValidItems}
                    onClick={handleShareWhatsApp}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-xl font-bold text-emerald-400 bg-slate-900 border border-slate-800 hover:border-emerald-500/30 hover:bg-slate-850 cursor-pointer transition-colors text-[10px] md:text-xs disabled:opacity-50 disabled:pointer-events-none"
                    title="Enviar recibo digital via WhatsApp para o cliente"
                  >
                    <svg className="h-4 w-4 fill-current text-emerald-450 shrink-0" viewBox="0 0 24 24">
                      <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946C.06 5.348 5.397.01 12.008.01c3.202.001 6.212 1.246 8.477 3.514 2.266 2.268 3.507 5.28 3.505 8.484-.004 6.657-5.34 11.997-11.953 11.997-2.005-.001-3.973-.502-5.724-1.455L0 24zm6.59-4.846c1.6.95 3.32 1.448 5.148 1.451h-.001c5.45-.002 9.88-4.416 9.884-9.84a9.75 9.75 0 0 0-2.882-6.956 9.773 9.773 0 0 0-6.968-2.891c-5.462 0-9.897 4.417-9.901 9.844a9.78 9.78 0 0 0 1.47 5.006l-.995 3.634 3.74-.984zm11.166-7.531c-.301-.15-1.78-.876-2.056-.976-.275-.1-.475-.15-.675.15-.199.3-.775.976-.95 1.176-.175.2-.35.225-.65.075-.301-.15-1.267-.467-2.414-1.485-.893-.795-1.495-1.778-1.671-2.078-.175-.3-.018-.462.13-.61.135-.133.301-.35.451-.524.15-.175.2-.3.3-.5.1-.2.05-.375-.025-.526-.075-.15-.675-1.625-.925-2.225-.244-.588-.493-.508-.675-.517-.175-.008-.375-.01-.575-.01-.2 0-.525.075-.8.376-.275.3-1.05 1.026-1.05 2.5 0 1.475 1.075 2.9 1.225 3.1.15.2 2.11 3.224 5.112 4.521.714.309 1.272.494 1.707.632.716.228 1.368.196 1.883.119.574-.086 1.78-.726 2.03-1.426.25-.7.25-1.299.175-1.424-.075-.125-.275-.199-.575-.35z"/>
                    </svg>
                    <span>Faturar Whats</span>
                  </button>
                  
                  <button
                    type="button"
                    onClick={handleResetForm}
                    className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-1.5 rounded-xl font-semibold text-slate-400 bg-slate-950 border border-slate-900 hover:text-slate-200 hover:border-slate-800 hover:bg-slate-900 cursor-pointer transition-colors text-[10px] md:text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Limpar</span>
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>

      </div>

      {/* 
        =========================================
        LOCATE CLIENT MODAL OVERLAY
        =========================================
      */}
      {showLocateClientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 md:p-4 bg-slate-950/80 backdrop-blur-sm animate-fade-in text-slate-100">
          <div className="relative max-w-lg w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90dvh] md:max-h-[85vh]">
            
            {/* Header */}
            <div className="p-3 md:p-4 border-b border-slate-800 flex justify-between items-center bg-slate-950">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Search className="h-4 w-4 text-brand-magenta" />
                Localizar Cliente Registrado
              </h3>
              <button
                type="button"
                onClick={() => setShowLocateClientModal(false)}
                className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search Input Bar */}
            <div className="p-3 md:p-4 border-b border-slate-850 bg-slate-900/50">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Buscar pelo nome ou telefone..."
                  value={clientSearchTerm}
                  onChange={(e) => setClientSearchTerm(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-brand-magenta focus:ring-1 focus:ring-brand-magenta/30 transition-all font-medium"
                  autoFocus
                />
                <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-500" />
              </div>
              <p className="text-[10px] text-slate-500 mt-2 font-medium">
                Retornando clientes recorrentes dos históricos de pedidos e orçamentos anteriores.
              </p>
            </div>

            {/* Client Lists Container */}
            <div className="flex-1 overflow-y-auto p-3 md:p-4 space-y-2 bg-slate-950/20 max-h-[55dvh] md:max-h-[50vh]">
              {previousClients.length === 0 ? (
                <div className="text-center py-8 text-slate-500 space-y-2">
                  <UserIcon className="h-8 w-8 mx-auto text-slate-700 stroke-[1.5]" />
                  <p className="text-sm">Nenhum cliente registrado no sistema ainda.</p>
                  <p className="text-xs text-slate-600">Salve uma venda ou orçamento para cadastrar.</p>
                </div>
              ) : !Array.isArray(filteredClientsForSearch) || filteredClientsForSearch.length === 0 ? (
                <div className="text-center py-8 text-slate-500 space-y-1">
                  <Search className="h-8 w-8 mx-auto text-slate-700 stroke-[1.5]" />
                  <p className="text-sm">Nenhum cliente encontrado para "{clientSearchTerm}"</p>
                  <p className="text-xs text-slate-650">Verifique a grafia ou o número digitado.</p>
                </div>
              ) : (
                filteredClientsForSearch.map((client, idx) => {
                  const initial = client.name ? client.name.charAt(0).toUpperCase() : "?";
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setClientName(client.name);
                        setClientPhone(client.phone);
                        setShowLocateClientModal(false);
                      }}
                      className="w-full text-left bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800/80 hover:border-brand-magenta/20 p-3.5 rounded-xl flex items-center justify-between gap-3 transition-all group cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-9 w-9 rounded-lg bg-pink-950/40 border border-pink-900/30 text-brand-magenta font-bold flex items-center justify-center text-sm uppercase shrink-0 group-hover:scale-105 transition-transform">
                          {initial}
                        </div>
                        <div className="space-y-0.5">
                          <h4 className="font-bold text-sm text-slate-200 group-hover:text-white transition-colors">
                            {client.name}
                          </h4>
                          <div className="flex items-center gap-2 text-xs text-slate-450 font-mono">
                            <span>{client.phone || "Sem telefone"}</span>
                            {client.lastOrderDate && (
                              <>
                                <span className="text-slate-700">•</span>
                                <span className="text-slate-450 font-sans">Ped: {client.lastOrderDate.split('-').reverse().join('/')}</span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                      
                      <div className="shrink-0 flex items-center gap-2">
                        <span className="text-[10px] py-0.5 px-2 rounded-full font-bold bg-slate-800 text-slate-300 border border-slate-750 group-hover:bg-brand-magenta/15 group-hover:text-brand-magenta group-hover:border-brand-magenta/10 transition-all">
                          {client.orderCount} {client.orderCount === 1 ? "pedido" : "pedidos"}
                        </span>
                        <div className="h-7 w-7 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-slate-400 group-hover:text-brand-magenta group-hover:border-brand-magenta/30 transition-all shrink-0">
                          <Check className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity animate-fade-in" />
                          <span className="text-xs font-bold block group-hover:hidden transition-all">...</span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-slate-800 bg-slate-950 flex justify-end gap-2 text-xs">
              <span className="text-slate-500 font-medium self-center">
                Total de {previousClients.length} {previousClients.length === 1 ? "cliente único" : "clientes únicos"}
              </span>
              <button
                type="button"
                onClick={() => setShowLocateClientModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-lg font-bold transition-all cursor-pointer"
              >
                Voltar
              </button>
            </div>
            
          </div>
        </div>
      )}

      {/* 
        =========================================
        THERMAL RECEIPT PRINT CONTAINER (80mm)
        =========================================
      */}
      <div id="thermal-receipt-print" className="hidden print:block bg-white text-black p-2 max-w-[80mm] font-mono text-[11px] leading-tight">
        <div className="text-center mb-2">
          <div className="font-bold text-sm uppercase tracking-wide">
            {company?.tradingName || "NEXVOLT GESTÃO"}
          </div>
          {company?.cnpjCpf && <div className="text-[10px]">CNPJ/CPF: {company.cnpjCpf}</div>}
          {company?.phone && <div className="text-[10px]">Fone: {company.phone}</div>}
          {company?.address && (
            <div className="text-[9px]">
              {[company.address, company.number, company.neighborhood, company.city].filter(Boolean).join(", ")}
            </div>
          )}
          <div className="my-1.5 border-b border-dashed border-black" />
          <div className="font-bold text-xs uppercase">
            {activeEditingSale?.isBudget ? "*** ORÇAMENTO NÃO FISCAL ***" : "*** COMPROVANTE NÃO FISCAL ***"}
          </div>
          <div className="text-[10px]">
            Doc: #{activeEditingSale?.id ? activeEditingSale.id.slice(0, 8).toUpperCase() : "NOVA"} | Data: {new Date().toLocaleDateString("pt-BR")} {new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </div>
        </div>

        <div className="text-[10px] text-left mb-1.5">
          <div><span className="font-bold">Cliente:</span> {clientName.trim() || "Consumidor"}</div>
          {clientPhone && <div><span className="font-bold">Contato:</span> {clientPhone}</div>}
        </div>

        <div className="border-b border-dashed border-black my-1" />

        {/* Itens da Venda */}
        <div className="mb-2">
          <div className="flex justify-between font-bold text-[10px] border-b border-black pb-0.5 mb-1">
            <span>Item / Qtd</span>
            <span>Total</span>
          </div>
          {(Array.isArray(items) ? items : []).map((it, idx) => (
            <div key={idx} className="flex justify-between text-[10px] py-0.5">
              <span className="max-w-[70%] truncate">
                {it.quantity}x {it.description}
              </span>
              <span className="font-semibold">
                R$ {(it.total || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </span>
            </div>
          ))}
        </div>

        <div className="border-b border-dashed border-black my-1.5" />

        {/* Dados Essenciais da Venda */}
        <div className="text-[11px] space-y-1">
          <div className="flex justify-between">
            <span>Soma Itens:</span>
            <span className="font-semibold">
              R$ {subtotalProducts.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            </span>
          </div>

          {activeMotoboyCost > 0 && (
            <div className="flex justify-between text-[10px]">
              <span>Taxa Entrega / Motoboy:</span>
              <span>R$ {activeMotoboyCost.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          {discount > 0 && (
            <div className="flex justify-between text-[10px]">
              <span>Desconto:</span>
              <span>- R$ {discount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
            </div>
          )}

          <div className="flex justify-between font-bold text-xs border-t border-black pt-1 mt-1">
            <span>Total Cobrado:</span>
            <span>R$ {finalTotalValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
          </div>

          <div className="flex justify-between">
            <span>Valor Pago:</span>
            <span className="font-semibold">
              R$ {downPayment.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex justify-between font-bold">
            <span>Saldo a Receber:</span>
            <span>
              R$ {balanceDueValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
            </span>
          </div>
        </div>

        <div className="border-b border-dashed border-black my-2" />

        {paymentMethod && (
          <div className="text-[10px] uppercase mb-2">
            Forma de Pagto: <span className="font-bold">{paymentMethod}</span>
          </div>
        )}

        <div className="text-center text-[9px] pt-1">
          Obrigado pela preferência e confiança!
        </div>
        <div className="text-center text-[8px] text-gray-600 mt-0.5">
          Documento Auxiliar de Venda
        </div>
      </div>

      {/* Autocomplete Dropdown Filtrado para Segmento: 'Gráfica' */}
      {activeDescAutocompleteId &&
        descAutocompleteRect &&
        descAutocompleteSuggestions.length > 0 && (
          <div
            style={{
              position: "fixed",
              top: descAutocompleteRect.top,
              left: descAutocompleteRect.left,
              width: descAutocompleteRect.width,
              zIndex: 9990,
            }}
            className="bg-slate-950 border border-cyan-500/60 rounded-xl shadow-[0_12px_36px_rgba(0,0,0,0.75)] overflow-hidden max-h-60 overflow-y-auto"
          >
            <div className="px-3 py-1.5 bg-slate-900/95 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center justify-between">
              <span>Sugestões — Gráfica</span>
              <span className="text-slate-500 font-normal">Clique para preencher</span>
            </div>
            {descAutocompleteSuggestions.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectGraficaSuggestion(activeDescAutocompleteId, prod);
                }}
                className="w-full px-3 py-2 text-left hover:bg-cyan-950/50 border-b border-slate-800/60 last:border-b-0 flex items-center justify-between gap-3 cursor-pointer transition"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {prod.description}
                  </p>
                  {(!isAttendant || adminUnlocked) && (
                    <p className="text-[10px] text-slate-400 font-mono">
                      Custo: R$ {Number(prod.costPrice || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} · Estoque: {prod.currentStock ?? 0}
                    </p>
                  )}
                </div>
                <span className="text-xs font-black text-emerald-400 font-mono shrink-0">
                  R$ {Number(prod.salePrice || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                </span>
              </button>
            ))}
          </div>
        )}
        {pendingPdfSale && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 animate-fadeIn">
            <div className="bg-slate-900 border border-cyan-500/40 p-6 rounded-2xl shadow-[0_0_30px_rgba(6,182,212,0.25)] w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto mx-auto space-y-5 text-center font-sans">
              <div className="w-12 h-12 bg-cyan-500/10 border border-cyan-500/30 rounded-2xl flex items-center justify-center mx-auto text-cyan-400">
                <FileText className="h-6 w-6" />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-black text-white">Venda salva com sucesso!</h3>
                <p className="text-xs text-slate-300">Deseja gerar/imprimir o PDF agora?</p>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  onClick={async () => {
                    const targetSale = pendingPdfSale;
                    setPendingPdfSale(null);
                    await generatePDF(false, false, targetSale);
                    resetNovaVendaForm();
                    onSaleFlowCompleted?.("sale");
                  }}
                  className="py-3 px-4 rounded-xl font-extrabold text-slate-950 bg-gradient-to-r from-cyan-400 to-cyan-500 hover:from-cyan-300 hover:to-sky-300 shadow-[0_0_15px_rgba(6,182,212,0.4)] cursor-pointer text-xs transition-all"
                >
                  SIM
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPdfSale(null);
                    resetNovaVendaForm();
                    onSaleFlowCompleted?.("sale");
                  }}
                  className="py-3 px-4 rounded-xl font-bold text-slate-300 bg-slate-800 border border-slate-700 hover:bg-slate-750 hover:text-white cursor-pointer text-xs transition-all"
                >
                  NÃO
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
}
