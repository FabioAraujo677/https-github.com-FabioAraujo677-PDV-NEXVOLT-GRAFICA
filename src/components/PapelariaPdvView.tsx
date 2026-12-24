import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Barcode,
  BellRing,
  Camera,
  Check,
  CheckCircle2,
  CreditCard,
  FileDown,
  FolderPlus,
  Image as ImageIcon,
  Loader2,
  Lock,
  Minus,
  PackageCheck,
  PackagePlus,
  Palette,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  ShoppingCart,
  Tag,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import { jsPDF } from "jspdf";
import {
  BusinessSegment,
  CatalogProduct,
  CompanyProfile,
  CustomPdvGradient,
  PrinterFormat,
  ProductSaleItem,
  Sale,
  User,
  getSaleSequenceNumber,
} from "../types";
import {
  dbDeleteCatalogProduct,
  dbGetCatalogProducts,
  dbSaveCatalogProduct,
  dbSaveCompanyProfile,
  isSuperDbConfigured,
  notifyRealtimeSync,
  resolveCompanyId,
} from "../superdb";
import { emitGlobalToast, isSoundEffectsEnabled } from "../utils/globalFeedback";
import {
  getPrinterFormatLabel,
  getSavedPrinterFormat,
  isThermalPrinterFormat,
  printThermalSaleReceipt,
} from "../utils/thermalPrint";
import { drawFullReceiptPdf } from "../utils/receiptPdfHelper";
import {
  PapelariaProductMeta,
  buildAvailableCategories,
  deleteCategoryAndReassignProducts,
  loadCustomCategories,
  loadProductMetaMap,
  normalizeCategoryKey,
  resolveProductSegment,
  saveCustomCategories,
  saveProductMetaMap,
} from "../utils/productCategories";
import { setProductSegmentInCache } from "../utils/segmentStorage";
import {
  ExtractedReceiptItem,
  analyzeReceiptImageFile,
} from "../utils/receiptPhotoReader";
import {
  BatchConfirmedProduct,
  ReceiptBatchImportModal,
} from "./ReceiptBatchImportModal";

interface PapelariaPdvViewProps {
  catalogProducts: CatalogProduct[];
  setCatalogProducts: React.Dispatch<React.SetStateAction<CatalogProduct[]>>;
  company: CompanyProfile | null;
  onCompanyUpdate?: (updated: CompanyProfile) => void;
  currentUser: User | null;
  existingSales: Sale[];
  isGlobalRegisterOpen: boolean;
  onRequestOpenRegister: () => void;
  onSaleSaved: (sale: Sale) => Promise<boolean>;
  onBackToSales: () => void;
  onSaleFlowCompleted?: () => void;
  addToast: (
    message: string,
    type?: "success" | "info" | "warning" | "error" | "goal" | "sale"
  ) => void;
}

interface CartItem {
  productId: string;
  description: string;
  unitPrice: number;
  unitCost: number;
  quantity: number;
  stockAvailable: number;
  barcode?: string;
  category?: string;
}

const PDV_TILE_GRADIENTS = [
  { name: "Ciano Oceano", grad: "from-cyan-500 via-sky-600 to-blue-700" },
  { name: "Esmeralda", grad: "from-emerald-500 via-teal-600 to-green-700" },
  { name: "Âmbar Solar", grad: "from-amber-400 via-orange-500 to-amber-600" },
  { name: "Rosa Neon", grad: "from-pink-500 via-fuchsia-600 to-purple-700" },
  { name: "Índigo Elétrico", grad: "from-blue-500 via-indigo-600 to-violet-700" },
  { name: "Rubi Vibrante", grad: "from-rose-500 via-pink-600 to-red-700" },
  { name: "Dourado / Ouro", grad: "from-yellow-400 via-amber-500 to-yellow-600" },
  { name: "Turquesa / Menta", grad: "from-teal-400 via-emerald-500 to-cyan-600" },
  { name: "Azul Royal / Índigo", grad: "from-blue-600 via-indigo-700 to-blue-900" },
  { name: "Coral / Salmão", grad: "from-orange-400 via-rose-500 to-pink-600" },
  { name: "Roxo Profundo / Rosa", grad: "from-purple-700 via-fuchsia-600 to-pink-500" },
  { name: "Cinza Grafite / Prata", grad: "from-slate-500 via-zinc-600 to-slate-800" },
];

const parseCustomGradientValue = (
  raw?: string
): { color1: string; color2: string } | null => {
  if (!raw || !raw.startsWith("custom:")) return null;
  const parts = raw.split(":");
  if (parts.length < 3) return null;
  const c1 = parts[1]?.trim();
  const c2 = parts[2]?.trim();
  if (!/^#[0-9a-fA-F]{3,8}$/.test(c1) || !/^#[0-9a-fA-F]{3,8}$/.test(c2)) {
    return null;
  }
  return { color1: c1, color2: c2 };
};

const getTileGradientVisual = (
  colorValue?: string,
  fallbackIdx = 0
): { className: string; style?: React.CSSProperties } => {
  const custom = parseCustomGradientValue(colorValue);
  if (custom) {
    return {
      className: "",
      style: {
        backgroundImage: `linear-gradient(135deg, ${custom.color1}, ${custom.color2})`,
      },
    };
  }
  const gradClass =
    colorValue && colorValue.trim()
      ? colorValue.trim()
      : PDV_TILE_GRADIENTS[fallbackIdx % PDV_TILE_GRADIENTS.length].grad;
  return {
    className: `bg-gradient-to-br ${gradClass}`,
  };
};

const CUSTOM_PDV_COLORS_STORAGE_PREFIX = "NUCLEO_PDV_CUSTOM_COLORS_";

const mergeCustomPdvColors = (
  localList: CustomPdvGradient[],
  remoteList: CustomPdvGradient[]
): CustomPdvGradient[] => {
  const seen = new Set<string>();
  const merged: CustomPdvGradient[] = [];
  for (const item of [...remoteList, ...localList]) {
    if (
      item &&
      typeof item.value === "string" &&
      typeof item.color1 === "string" &&
      typeof item.color2 === "string" &&
      !seen.has(item.value.toLowerCase())
    ) {
      seen.add(item.value.toLowerCase());
      merged.push(item);
    }
  }
  return merged;
};

const loadStoredCustomPdvColors = (scopeId: string): CustomPdvGradient[] => {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(`${CUSTOM_PDV_COLORS_STORAGE_PREFIX}${scopeId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(
          (c) =>
            c &&
            typeof c.value === "string" &&
            typeof c.color1 === "string" &&
            typeof c.color2 === "string"
        )
      : [];
  } catch {
    return [];
  }
};

const saveStoredCustomPdvColors = (
  scopeId: string,
  colors: CustomPdvGradient[]
): void => {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      `${CUSTOM_PDV_COLORS_STORAGE_PREFIX}${scopeId}`,
      JSON.stringify(colors)
    );
  } catch {}
};

const normalizeSearchText = (val: string): string =>
  String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const parseCurrencyInput = (raw: string): number => {
  const cleaned = String(raw || "")
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return 0;
  // Handle Brazilian formatting (e.g. 1.250,50 -> 1250.50 or 150,00 -> 150.00)
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const num = parseFloat(normalized);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

const formatBRL = (val: number): string => {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const generateProductUUID = (): string => {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

// Short attentive Web Audio API tone when a product hits minStock or zero after a sale
const playLowStockAttentionSound = (): void => {
  if (typeof window === "undefined" || !isSoundEffectsEnabled()) return;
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

    const playNote = (freq: number, startOffset: number, duration: number, gainPeak: number) => {
      const start = ctx.currentTime + startOffset;
      const end = start + duration;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(gainPeak, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    };

    // Crisp 3-pulse attention chime (distinct from sale register sound)
    playNote(880, 0, 0.11, 0.14); // A5
    playNote(659.25, 0.12, 0.12, 0.13); // E5
    playNote(987.77, 0.25, 0.2, 0.15); // B5

    setTimeout(() => {
      try {
        void ctx.close();
      } catch {}
    }, 900);
  } catch {
    // Ignore Web Audio restrictions safely
  }
};

export function PapelariaPdvView({
  catalogProducts,
  setCatalogProducts,
  company,
  onCompanyUpdate,
  currentUser,
  existingSales,
  isGlobalRegisterOpen,
  onRequestOpenRegister,
  onSaleSaved,
  onBackToSales,
  onSaleFlowCompleted,
  addToast,
}: PapelariaPdvViewProps) {
  const companyScopeId =
    resolveCompanyId(currentUser) ||
    currentUser?.owner_id ||
    currentUser?.id ||
    "";

  // Local mirror for barcode / category / quick button color so they persist even if remote SQL omits optional columns
  const [productMetaMap, setProductMetaMap] = useState<
    Record<string, PapelariaProductMeta>
  >(() => loadProductMetaMap(companyScopeId));

  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    loadCustomCategories(companyScopeId)
  );

  const saveMetaMap = (next: Record<string, PapelariaProductMeta>) => {
    setProductMetaMap(next);
    saveProductMetaMap(companyScopeId, next);
  };

  const saveCustomCategoriesList = (next: string[]) => {
    const deduped = saveCustomCategories(companyScopeId, next);
    setCustomCategories(deduped);
  };

  // Sync categories & meta when updated from Produtos tab
  useEffect(() => {
    const syncCategoriesAndMeta = () => {
      setCustomCategories(loadCustomCategories(companyScopeId));
      setProductMetaMap(loadProductMetaMap(companyScopeId));
    };
    window.addEventListener("categories_updated", syncCategoriesAndMeta);
    window.addEventListener("products_updated", syncCategoriesAndMeta);
    return () => {
      window.removeEventListener("categories_updated", syncCategoriesAndMeta);
      window.removeEventListener("products_updated", syncCategoriesAndMeta);
    };
  }, [companyScopeId]);

  // Merge catalog products with local meta fallback — strictly filtered to segmento === 'Papelaria'
  const enrichedProducts = useMemo(() => {
    const list = Array.isArray(catalogProducts) ? catalogProducts : [];
    return list
      .filter((p) => {
        if (p.is_draft || p.status === "rascunho") return false;
        return resolveProductSegment(p, productMetaMap, companyScopeId) === "Papelaria";
      })
      .map((p) => {
        const meta = productMetaMap[String(p.id)] || {};
        const resolvedCat =
          String(meta.category || p.categoria || p.category || "Geral").trim() ||
          "Geral";
        const resolvedBarcode = String(
          p.codigo_barras || p.barcode || meta.barcode || ""
        ).trim();
        const resolvedColor = p.pdvColor || meta.pdvColor || undefined;
        return {
          ...p,
          category: resolvedCat,
          categoria: resolvedCat,
          barcode: resolvedBarcode,
          codigo_barras: resolvedBarcode,
          pdvColor: resolvedColor,
          segmento: "Papelaria" as BusinessSegment,
          segment: "Papelaria" as BusinessSegment,
        };
      });
  }, [catalogProducts, productMetaMap, companyScopeId]);

  // Dynamic categories extracted from products + user-created categories
  const availableCategories = useMemo(
    () => buildAvailableCategories(enrichedProducts, customCategories, productMetaMap),
    [enrichedProducts, customCategories, productMetaMap]
  );

  // Search, Barcode, and Category Filter State
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [selectedCategory, setSelectedCategory] = useState<string>("Todas");
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");

  // Cart & Checkout State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [clientNameInput, setClientNameInput] = useState("");
  const [discountInput, setDiscountInput] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "dinheiro" | "cartão">("dinheiro");
  const [amountReceivedInput, setAmountReceivedInput] = useState("");
  const [isFinalizing, setIsFinalizing] = useState(false);

  // Printer format preference & Post-Sale Receipt Modal
  const [selectedPrintFormat, setSelectedPrintFormat] = useState<PrinterFormat>(() =>
    getSavedPrinterFormat(company)
  );
  const [completedSaleModal, setCompletedSaleModal] = useState<Sale | null>(null);
  const [lastSavedSale, setLastSavedSale] = useState<Sale | null>(null);

  // New / Edit Product Modal State
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodDesc, setProdDesc] = useState("");
  const [prodBarcode, setProdBarcode] = useState("");
  const [prodCategory, setProdCategory] = useState("Geral");
  const [prodCost, setProdCost] = useState("");
  const [prodSalePrice, setProdSalePrice] = useState("");
  const [prodStock, setProdStock] = useState("10");
  const [prodMinStock, setProdMinStock] = useState("2");
  const [prodColor, setProdColor] = useState(PDV_TILE_GRADIENTS[0].grad);
  const [addToCartAfterSave, setAddToCartAfterSave] = useState(true);
  const [isSavingProduct, setIsSavingProduct] = useState(false);
  const [deleteConfirmProduct, setDeleteConfirmProduct] = useState<{
    id: string;
    description: string;
  } | null>(null);
  const [isDeletingProduct, setIsDeletingProduct] = useState(false);

  // Category creation inside modal + Category deletion confirmation
  const [showModalNewCategory, setShowModalNewCategory] = useState(false);
  const [modalNewCategoryName, setModalNewCategoryName] = useState("");
  const [deleteConfirmCategory, setDeleteConfirmCategory] = useState<string | null>(
    null
  );
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);

  // Saved Custom PDV Gradient Colors (localStorage + company_profile in SuperDB)
  const [customPdvColors, setCustomPdvColors] = useState<CustomPdvGradient[]>(() =>
    mergeCustomPdvColors(
      loadStoredCustomPdvColors(companyScopeId),
      Array.isArray(company?.customPdvColors) ? company.customPdvColors : []
    )
  );
  const [showCustomColorCreator, setShowCustomColorCreator] = useState(false);
  const [customColor1, setCustomColor1] = useState("#06b6d4");
  const [customColor2, setCustomColor2] = useState("#8b5cf6");
  const [isSavingCustomColor, setIsSavingCustomColor] = useState(false);

  useEffect(() => {
    const merged = mergeCustomPdvColors(
      loadStoredCustomPdvColors(companyScopeId),
      Array.isArray(company?.customPdvColors) ? company.customPdvColors : []
    );
    const mergedJson = JSON.stringify(merged);
    setCustomPdvColors((prev) =>
      JSON.stringify(prev) === mergedJson ? prev : merged
    );
    saveStoredCustomPdvColors(companyScopeId, merged);
  }, [companyScopeId, company?.customPdvColors]);

  // Receipt Photo Batch Importer states
  const receiptGalleryInputRef = useRef<HTMLInputElement>(null);
  const receiptCameraInputRef = useRef<HTMLInputElement>(null);
  const [isAnalyzingReceipt, setIsAnalyzingReceipt] = useState(false);
  const [batchExtractedItems, setBatchExtractedItems] = useState<
    ExtractedReceiptItem[]
  >([]);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);

  // Low / Zero Stock Alert & Quick Replenishment states
  const [isStockAlertModalOpen, setIsStockAlertModalOpen] = useState(false);
  const [restockQtyInputs, setRestockQtyInputs] = useState<Record<string, string>>({});
  const [savingRestockId, setSavingRestockId] = useState<string | null>(null);
  const [saleLowStockPopup, setSaleLowStockPopup] = useState<
    Array<{ id: string; description: string; remaining: number; isZero: boolean }>
  >([]);

  // Monitor all SuperDB products across every category for zero or low stock
  const criticalStockSummary = useMemo(() => {
    const zeroed: typeof enrichedProducts = [];
    const low: typeof enrichedProducts = [];

    enrichedProducts.forEach((p) => {
      const cur = Number(p.currentStock ?? 0);
      const min = Number(p.minStock ?? 0);
      if (cur <= 0) {
        zeroed.push(p);
      } else if (cur <= min) {
        low.push(p);
      }
    });

    return {
      zeroed,
      low,
      totalCount: zeroed.length + low.length,
    };
  }, [enrichedProducts]);

  // Sync latest products when opening the PDV
  useEffect(() => {
    if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
      dbGetCatalogProducts(companyScopeId)
        .then((fresh) => {
          if (Array.isArray(fresh) && fresh.length > 0) {
            setCatalogProducts(fresh);
          }
        })
        .catch(() => {});
    }
    setTimeout(() => searchInputRef.current?.focus(), 80);
  }, [companyScopeId]);

  // Smart search matches (all variations matching name, category, or barcode)
  const searchMatches = useMemo(() => {
    const q = normalizeSearchText(searchTerm);
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    return enrichedProducts
      .filter((p) => {
        const desc = normalizeSearchText(p.description);
        const cat = normalizeSearchText(p.category || p.categoria || "");
        const bar = normalizeSearchText(p.barcode || p.codigo_barras || "");
        const idStr = normalizeSearchText(String(p.id || ""));
        const combined = `${desc} ${cat} ${bar} ${idStr}`;
        return tokens.every((tok) => combined.includes(tok));
      })
      .sort((a, b) => {
        const barA = normalizeSearchText(a.barcode || "");
        const barB = normalizeSearchText(b.barcode || "");
        if (barA === q && barB !== q) return -1;
        if (barB === q && barA !== q) return 1;
        const startsA = normalizeSearchText(a.description).startsWith(q) ? 0 : 1;
        const startsB = normalizeSearchText(b.description).startsWith(q) ? 0 : 1;
        if (startsA !== startsB) return startsA - startsB;
        return a.description.localeCompare(b.description, "pt-BR");
      });
  }, [enrichedProducts, searchTerm]);

  // Grid products filtered by selectedCategory (and search term when typing)
  const gridProducts = useMemo(() => {
    const catNorm = normalizeSearchText(selectedCategory);
    const q = normalizeSearchText(searchTerm);
    return enrichedProducts.filter((p) => {
      if (catNorm !== "todas") {
        const pCat = normalizeSearchText(p.category || p.categoria || "Geral");
        if (pCat !== catNorm) return false;
      }
      if (q) {
        const combined = normalizeSearchText(
          `${p.description} ${p.category || ""} ${p.barcode || ""} ${p.id}`
        );
        return q.split(/\s+/).every((tok) => combined.includes(tok));
      }
      return true;
    });
  }, [enrichedProducts, selectedCategory, searchTerm]);

  // Cart calculations
  const subtotal = useMemo(
    () =>
      Number(
        cart
          .reduce((acc, item) => acc + item.unitPrice * item.quantity, 0)
          .toFixed(2)
      ),
    [cart]
  );
  const discountValue = useMemo(
    () => Math.min(subtotal, parseCurrencyInput(discountInput)),
    [discountInput, subtotal]
  );
  const finalTotal = useMemo(
    () => Math.max(0, Number((subtotal - discountValue).toFixed(2))),
    [subtotal, discountValue]
  );
  const totalCost = useMemo(
    () =>
      Number(
        cart
          .reduce((acc, item) => acc + item.unitCost * item.quantity, 0)
          .toFixed(2)
      ),
    [cart]
  );
  const totalItemsCount = useMemo(
    () => cart.reduce((acc, item) => acc + item.quantity, 0),
    [cart]
  );

  // Automatic change calculation (Valor Recebido - Total)
  const hasTypedReceived = amountReceivedInput.trim().length > 0;
  const parsedReceived = useMemo(
    () => parseCurrencyInput(amountReceivedInput),
    [amountReceivedInput]
  );
  const changeValue = useMemo(() => {
    if (!hasTypedReceived || finalTotal <= 0) return 0;
    return Math.max(0, Number((parsedReceived - finalTotal).toFixed(2)));
  }, [hasTypedReceived, parsedReceived, finalTotal]);
  const missingValue = useMemo(() => {
    if (!hasTypedReceived || finalTotal <= 0) return 0;
    return Math.max(0, Number((finalTotal - parsedReceived).toFixed(2)));
  }, [hasTypedReceived, parsedReceived, finalTotal]);

  const handleAddProductToCart = (
    prod: (typeof enrichedProducts)[number],
    fromBarcode = false
  ) => {
    const unitPrice = Number(prod.salePrice || 0);
    const unitCost = Number(prod.costPrice || 0);
    const prodId = String(prod.id);

    setCart((prev) => {
      const idx = prev.findIndex((c) => c.productId === prodId);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          quantity: updated[idx].quantity + 1,
          stockAvailable: Number(prod.currentStock || 0),
        };
        return updated;
      }
      return [
        ...prev,
        {
          productId: prodId,
          description: prod.description,
          unitPrice,
          unitCost,
          quantity: 1,
          stockAvailable: Number(prod.currentStock || 0),
          barcode: prod.barcode,
          category: prod.category,
        },
      ];
    });

    if (fromBarcode) {
      addToast(`Bipado: ${prod.description} (+1)`, "success");
    }
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (searchMatches.length > 0) {
        setIsDropdownOpen(true);
        setHighlightedIdx((prev) => (prev + 1) % searchMatches.length);
      }
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (searchMatches.length > 0) {
        setIsDropdownOpen(true);
        setHighlightedIdx(
          (prev) => (prev - 1 + searchMatches.length) % searchMatches.length
        );
      }
      return;
    }
    if (e.key === "Escape") {
      setIsDropdownOpen(false);
      setSearchTerm("");
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const rawQuery = searchTerm.trim();
      if (!rawQuery) return;
      const normQuery = normalizeSearchText(rawQuery);

      // 1. Exact barcode or exact ID match (ideal for USB/Bluetooth barcode scanners)
      const exactBarcodeMatch = enrichedProducts.find((p) => {
        const b = normalizeSearchText(p.barcode || p.codigo_barras || "");
        const idNorm = normalizeSearchText(String(p.id || ""));
        return (b && b === normQuery) || idNorm === normQuery;
      });

      if (exactBarcodeMatch) {
        handleAddProductToCart(exactBarcodeMatch, true);
        setSearchTerm("");
        setIsDropdownOpen(false);
        setHighlightedIdx(0);
        return;
      }

      // 2. Otherwise add highlighted dropdown item (or single match)
      const picked =
        searchMatches[highlightedIdx] ||
        (searchMatches.length > 0 ? searchMatches[0] : null);
      if (picked) {
        handleAddProductToCart(picked, false);
        setSearchTerm("");
        setIsDropdownOpen(false);
        setHighlightedIdx(0);
        addToast(`${picked.description} adicionado (+1)`, "success");
      } else {
        addToast(
          `Nenhum produto encontrado para "${rawQuery}". Clique em "+ Novo Produto" para cadastrar.`,
          "warning"
        );
      }
    }
  };

  const ensureCategoryExists = (rawName: string): string => {
    const clean = rawName.trim();
    if (!clean) return "Geral";
    const exists = availableCategories.some(
      (c) => normalizeCategoryKey(c) === normalizeCategoryKey(clean)
    );
    if (!exists) {
      saveCustomCategoriesList([...customCategories, clean]);
    }
    return clean;
  };

  const handleCreateCustomCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCategoryName.trim();
    if (!clean) return;
    ensureCategoryExists(clean);
    setSelectedCategory(clean);
    setNewCategoryName("");
    setShowNewCategoryInput(false);
    addToast(`Categoria "${clean}" pronta para uso!`, "success");
  };

  const handleCreateModalCategory = () => {
    const clean = modalNewCategoryName.trim();
    if (!clean) return;
    ensureCategoryExists(clean);
    setProdCategory(clean);
    setModalNewCategoryName("");
    setShowModalNewCategory(false);
    addToast(`Categoria "${clean}" criada e selecionada!`, "success");
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deleteConfirmCategory || isDeletingCategory) return;
    setIsDeletingCategory(true);
    try {
      const catTarget = deleteConfirmCategory;
      const res = await deleteCategoryAndReassignProducts({
        categoryToDelete: catTarget,
        companyScopeId,
        catalogProducts,
        customCategories,
        metaMap: productMetaMap,
        setCatalogProducts,
        onCategoriesChange: setCustomCategories,
        onMetaMapChange: setProductMetaMap,
      });

      if (!res.success) {
        addToast(res.error || "Erro ao excluir categoria.", "error");
        return;
      }

      if (normalizeCategoryKey(selectedCategory) === normalizeCategoryKey(catTarget)) {
        setSelectedCategory("Todas");
      }
      if (normalizeCategoryKey(prodCategory) === normalizeCategoryKey(catTarget)) {
        setProdCategory("Geral");
      }

      setDeleteConfirmCategory(null);
      emitGlobalToast(
        res.movedCount > 0
          ? `Categoria "${catTarget}" excluída! ${res.movedCount} produto(s) movido(s) para Geral.`
          : `Categoria "${catTarget}" excluída com sucesso!`,
        "deleted"
      );
    } finally {
      setIsDeletingCategory(false);
    }
  };

  const handleReceiptPhotoChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzingReceipt(true);
    addToast(
      "Lendo itens da foto da notinha com Inteligência Artificial...",
      "info"
    );

    try {
      const items = await analyzeReceiptImageFile(file);
      setBatchExtractedItems(items);
      setProductModalOpen(false);
      setIsBatchModalOpen(true);
      addToast(
        `${items.length} item(ns) extraído(s) da notinha! Revise categorias e preços de venda.`,
        "success"
      );
    } catch (err: any) {
      addToast(
        err?.message || "Erro ao ler a foto da notinha. Tente outra imagem.",
        "error"
      );
    } finally {
      setIsAnalyzingReceipt(false);
      if (receiptGalleryInputRef.current) receiptGalleryInputRef.current.value = "";
      if (receiptCameraInputRef.current) receiptCameraInputRef.current.value = "";
    }
  };

  const handleSaveBatchImportedProducts = async (
    itemsToSave: BatchConfirmedProduct[]
  ): Promise<boolean> => {
    const createdProducts: CatalogProduct[] = [];
    const nextMeta: Record<string, PapelariaProductMeta> = {
      ...productMetaMap,
    };
    const nextCustomCats = [...customCategories];

    for (let i = 0; i < itemsToSave.length; i++) {
      const it = itemsToSave[i];
      const newId = generateProductUUID();
      const cat = ensureCategoryExists(it.category || "Geral");
      if (
        cat &&
        normalizeCategoryKey(cat) !== "geral" &&
        !nextCustomCats.some(
          (c) => normalizeCategoryKey(c) === normalizeCategoryKey(cat)
        )
      ) {
        nextCustomCats.push(cat);
      }

      const pdvColor =
        PDV_TILE_GRADIENTS[
          (enrichedProducts.length + i) % PDV_TILE_GRADIENTS.length
        ].grad;

      const productPayload: CatalogProduct = {
        id: newId,
        description: it.description,
        costPrice: Number(it.costPrice.toFixed(2)),
        salePrice: Number(it.salePrice.toFixed(2)),
        profit: Number((it.salePrice - it.costPrice).toFixed(2)),
        minStock: 2,
        currentStock: it.quantity,
        category: cat,
        categoria: cat,
        segmento: "Papelaria",
        segment: "Papelaria",
        pdvColor,
        status: "ativo",
        is_draft: false,
      };

      setProductSegmentInCache(companyScopeId, newId, "Papelaria");

      if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
        const res = await dbSaveCatalogProduct(productPayload, companyScopeId);
        if (!res.success) {
          addToast(
            `Erro ao salvar "${it.description}" no SuperDB: ${
              res.error || "tente novamente"
            }`,
            "error"
          );
          return false;
        }
      }

      nextMeta[newId] = {
        category: cat,
        pdvColor,
        segmento: "Papelaria",
      };
      createdProducts.push(productPayload);
    }

    if (
      createdProducts.length > 0 &&
      isSuperDbConfigured() &&
      companyScopeId &&
      companyScopeId !== "global"
    ) {
      notifyRealtimeSync(companyScopeId, "products_updated", {
        count: createdProducts.length,
      });
    }

    saveMetaMap(nextMeta);
    saveCustomCategoriesList(nextCustomCats);

    setCatalogProducts((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const updated = [...createdProducts, ...list];
      if (companyScopeId) {
        try {
          localStorage.setItem(`NUCLEO_PRODUCTS_${companyScopeId}`, JSON.stringify(updated));
          localStorage.removeItem("NUCLEO_PRODUCTS");
        } catch {}
      }
      return updated;
    });
    window.dispatchEvent(new CustomEvent("products_updated"));

    emitGlobalToast(
      `${createdProducts.length} produto(s) cadastrado(s) em lote no SuperDB!`,
      "success"
    );
    return true;
  };

  const openNewProductModal = () => {
    setEditingProductId(null);
    setProdDesc(searchTerm.trim());
    setProdBarcode("");
    setProdCategory(selectedCategory !== "Todas" ? selectedCategory : "Geral");
    setShowModalNewCategory(false);
    setModalNewCategoryName("");
    setProdCost("");
    setProdSalePrice("");
    setProdStock("10");
    setProdMinStock("2");
    setProdColor(
      PDV_TILE_GRADIENTS[enrichedProducts.length % PDV_TILE_GRADIENTS.length].grad
    );
    setShowCustomColorCreator(false);
    setAddToCartAfterSave(true);
    setProductModalOpen(true);
  };

  const openEditProductModal = (
    prod: (typeof enrichedProducts)[number],
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    setEditingProductId(String(prod.id));
    setProdDesc(prod.description || "");
    setProdBarcode(prod.barcode || prod.codigo_barras || "");
    setProdCategory(prod.category || prod.categoria || "Geral");
    setShowModalNewCategory(false);
    setModalNewCategoryName("");
    setProdCost(String(prod.costPrice || 0));
    setProdSalePrice(String(prod.salePrice || 0));
    setProdStock(String(prod.currentStock ?? 0));
    setProdMinStock(String(prod.minStock ?? 2));
    setProdColor(prod.pdvColor || PDV_TILE_GRADIENTS[0].grad);
    setShowCustomColorCreator(false);
    setAddToCartAfterSave(false);
    setProductModalOpen(true);
  };

  const persistCustomPdvColorsList = async (nextColors: CustomPdvGradient[]) => {
    setCustomPdvColors(nextColors);
    saveStoredCustomPdvColors(companyScopeId, nextColors);

    if (company) {
      const updatedProfile: CompanyProfile = {
        ...company,
        customPdvColors: nextColors,
      };
      onCompanyUpdate?.(updatedProfile);
      try {
        localStorage.setItem("NUCLEO_COMPANY_PROFILE", JSON.stringify(updatedProfile));
      } catch {}

      if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
        await dbSaveCompanyProfile(companyScopeId, updatedProfile);
      }
    }
  };

  const handleRegisterCustomColor = async () => {
    if (isSavingCustomColor) return;
    const c1 = customColor1.toLowerCase();
    const c2 = customColor2.toLowerCase();
    const gradValue = `custom:${c1}:${c2}`;

    const existing = customPdvColors.find(
      (c) => c.value.toLowerCase() === gradValue
    );
    if (existing) {
      setProdColor(existing.value);
      setShowCustomColorCreator(false);
      addToast("Essa combinação de gradiente já está na paleta e foi selecionada!", "info");
      return;
    }

    setIsSavingCustomColor(true);
    try {
      const newColor: CustomPdvGradient = {
        id: generateProductUUID(),
        name: `Personalizada (${c1.toUpperCase()} → ${c2.toUpperCase()})`,
        color1: c1,
        color2: c2,
        value: gradValue,
      };
      const nextColors = [...customPdvColors, newColor];
      await persistCustomPdvColorsList(nextColors);
      setProdColor(newColor.value);
      setShowCustomColorCreator(false);
      addToast("Cor personalizada salva na paleta permanente!", "success");
    } finally {
      setIsSavingCustomColor(false);
    }
  };

  const handleRemoveCustomColor = async (
    colorValue: string,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const nextColors = customPdvColors.filter(
      (c) => c.value.toLowerCase() !== colorValue.toLowerCase()
    );
    await persistCustomPdvColorsList(nextColors);
    if (prodColor.toLowerCase() === colorValue.toLowerCase()) {
      setProdColor(PDV_TILE_GRADIENTS[0].grad);
    }
    addToast("Cor personalizada removida da paleta.", "info");
  };

  const handleSaveProductModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingProduct) return;

    const cleanName = prodDesc.trim();
    const saleVal = parseCurrencyInput(prodSalePrice);
    const costVal = parseCurrencyInput(prodCost);
    const stockVal = Math.max(0, parseInt(prodStock || "0", 10) || 0);
    const minStockVal = Math.max(0, parseInt(prodMinStock || "2", 10) || 0);
    const cleanCat = prodCategory.trim() || "Geral";
    const cleanBarcode = prodBarcode.trim();

    if (!cleanName) {
      addToast("Informe o nome/descrição do produto.", "error");
      return;
    }
    if (saleVal <= 0) {
      addToast("Informe um preço de venda maior que zero.", "error");
      return;
    }

    setIsSavingProduct(true);
    try {
      const targetId = editingProductId || generateProductUUID();
      const existingProd = editingProductId
        ? catalogProducts.find((p) => String(p.id) === targetId)
        : undefined;
      const resolvedSegment: BusinessSegment = editingProductId
        ? (existingProd?.segmento ||
           existingProd?.segment ||
           productMetaMap[targetId]?.segmento ||
           "Papelaria")
        : "Papelaria";
      const productPayload: CatalogProduct = {
        id: targetId,
        description: cleanName,
        costPrice: Number(costVal.toFixed(2)),
        salePrice: Number(saleVal.toFixed(2)),
        profit: Number((saleVal - costVal).toFixed(2)),
        minStock: minStockVal,
        currentStock: stockVal,
        category: cleanCat,
        categoria: cleanCat,
        segmento: resolvedSegment,
        segment: resolvedSegment,
        barcode: cleanBarcode || undefined,
        codigo_barras: cleanBarcode || undefined,
        pdvColor: prodColor,
        status: "ativo",
        is_draft: false,
      };

      setProductSegmentInCache(companyScopeId, targetId, resolvedSegment);

      if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
        const res = await dbSaveCatalogProduct(productPayload, companyScopeId);
        if (!res.success) {
          addToast(
            `Erro ao salvar produto no SuperDB: ${res.error || "tente novamente"}`,
            "error"
          );
          return;
        }
        notifyRealtimeSync(companyScopeId, "products_updated", { id: targetId });
      }

      // Persist local barcode / category / color / segment mirror
      const nextMeta = {
        ...productMetaMap,
        [targetId]: {
          barcode: cleanBarcode || undefined,
          category: cleanCat,
          pdvColor: prodColor,
          segmento: resolvedSegment,
        },
      };
      saveMetaMap(nextMeta);

      if (
        cleanCat &&
        !availableCategories.some(
          (c) => normalizeSearchText(c) === normalizeSearchText(cleanCat)
        )
      ) {
        saveCustomCategoriesList([...customCategories, cleanCat]);
      }

      setCatalogProducts((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const exists = list.some((p) => String(p.id) === targetId);
        const updated = exists
          ? list.map((p) => (String(p.id) === targetId ? productPayload : p))
          : [productPayload, ...list];
        if (companyScopeId) {
          try {
            localStorage.setItem(`NUCLEO_PRODUCTS_${companyScopeId}`, JSON.stringify(updated));
            localStorage.removeItem("NUCLEO_PRODUCTS");
          } catch {}
        }
        return updated;
      });
      window.dispatchEvent(new CustomEvent("products_updated"));

      if (addToCartAfterSave && !editingProductId) {
        handleAddProductToCart(productPayload, false);
        setSearchTerm("");
        setIsDropdownOpen(false);
      }

      setProductModalOpen(false);
      addToast(
        editingProductId
          ? `Produto "${cleanName}" atualizado!`
          : `Produto "${cleanName}" cadastrado e pronto para venda!`,
        "success"
      );
      setTimeout(() => searchInputRef.current?.focus(), 60);
    } finally {
      setIsSavingProduct(false);
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deleteConfirmProduct || isDeletingProduct) return;
    const { id: targetId, description: targetName } = deleteConfirmProduct;
    setIsDeletingProduct(true);
    try {
      if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
        const res = await dbDeleteCatalogProduct(targetId, companyScopeId);
        if (!res.success) {
          addToast(
            `Erro ao excluir produto no SuperDB: ${res.error || "tente novamente"}`,
            "error"
          );
          return;
        }
        notifyRealtimeSync(companyScopeId, "products_updated", { deletedId: targetId });
      }

      setCatalogProducts((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const updated = list.filter((p) => String(p.id) !== targetId);
        if (companyScopeId) {
          try {
            localStorage.setItem(`NUCLEO_PRODUCTS_${companyScopeId}`, JSON.stringify(updated));
            localStorage.removeItem("NUCLEO_PRODUCTS");
          } catch {}
        }
        return updated;
      });

      if (productMetaMap[targetId]) {
        const nextMeta = { ...productMetaMap };
        delete nextMeta[targetId];
        saveMetaMap(nextMeta);
      }

      setCart((prev) => prev.filter((c) => c.productId !== targetId));
      window.dispatchEvent(new CustomEvent("products_updated"));

      setDeleteConfirmProduct(null);
      if (editingProductId === targetId) {
        setProductModalOpen(false);
        setEditingProductId(null);
      }

      emitGlobalToast(`Produto "${targetName}" excluído do sistema!`, "deleted");
      setTimeout(() => searchInputRef.current?.focus(), 60);
    } finally {
      setIsDeletingProduct(false);
    }
  };

  const handleQuickRestock = async (
    prod: (typeof enrichedProducts)[number],
    explicitAdd?: number
  ) => {
    const prodId = String(prod.id);
    if (savingRestockId) return;

    const rawVal = restockQtyInputs[prodId] ?? "";
    const qtyToAdd =
      typeof explicitAdd === "number"
        ? explicitAdd
        : Math.max(0, parseInt(rawVal || "0", 10) || 0);

    if (qtyToAdd <= 0) {
      addToast("Informe uma quantidade válida (+ Repor) maior que zero.", "warning");
      return;
    }

    const currentQty = Math.max(0, Number(prod.currentStock ?? 0));
    const nextStock = currentQty + qtyToAdd;

    setSavingRestockId(prodId);
    try {
      const updatedProd: CatalogProduct = {
        ...prod,
        currentStock: nextStock,
        estoque_atual: nextStock,
        stock: nextStock,
      };

      if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
        const res = await dbSaveCatalogProduct(updatedProd, companyScopeId);
        if (!res.success) {
          addToast(
            `Erro ao salvar reposição no SuperDB: ${res.error || "tente novamente"}`,
            "error"
          );
          return;
        }
        notifyRealtimeSync(companyScopeId, "products_updated", { id: prodId });
      }

      setCatalogProducts((prev) => {
        const list = Array.isArray(prev) ? prev : [];
        const updated = list.map((p) =>
          String(p.id) === prodId ? { ...p, currentStock: nextStock } : p
        );
        if (companyScopeId) {
          try {
            localStorage.setItem(`NUCLEO_PRODUCTS_${companyScopeId}`, JSON.stringify(updated));
            localStorage.removeItem("NUCLEO_PRODUCTS");
          } catch {}
        }
        return updated;
      });
      window.dispatchEvent(new CustomEvent("products_updated"));

      setRestockQtyInputs((prev) => {
        const next = { ...prev };
        delete next[prodId];
        return next;
      });

      emitGlobalToast(
        `Reposição salva: "${prod.description}" (+${qtyToAdd} un → Estoque: ${nextStock})`,
        "success"
      );
    } finally {
      setSavingRestockId(null);
    }
  };

  // Print Helper (80mm / 58mm Thermal OR A4 2-Copy PDF with Store Header, WhatsApp, PIX Key, Received & Change)
  const handlePrintSaleReceipt = (sale: Sale, format: PrinterFormat) => {
    if (isThermalPrinterFormat(format)) {
      printThermalSaleReceipt(sale, company || undefined, format, existingSales);
      addToast(`Enviando cupom (${getPrinterFormatLabel(format)}) para impressão...`, "info");
      return;
    }

    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });
      const seqNum = getSaleSequenceNumber(sale, existingSales);
      const docCode = String(seqNum).padStart(5, "0");
      const nowFormatted = new Date(sale.date || Date.now()).toLocaleDateString("pt-BR");
      const subtotalItems = (sale.items || []).reduce(
        (acc, it) => acc + Number(it.totalValue || 0),
        0
      );

      drawFullReceiptPdf({
        doc,
        company,
        companyLogoBase64: company?.logo || null,
        docTitle: "RECIBO PAPELARIA / BALCÃO",
        formattedDate: nowFormatted,
        formattedDocId: docCode,
        isDelivery: false,
        clientName: sale.clientName || "Venda Balcão",
        clientPhone: sale.clientPhone || "",
        orderDate: sale.orderDate,
        items: (sale.items || []).map((it) => ({
          description: it.description,
          quantity: it.quantity,
          unitValue: it.unitValue,
          totalValue: it.totalValue,
        })),
        subtotal: subtotalItems,
        useMotoboy: false,
        motoboyCost: 0,
        finalTotalValue: sale.totalValue,
        downPayment: sale.totalValue,
        balanceDue: 0,
        discount: sale.discount || 0,
        paymentMethod: sale.paymentMethod || "dinheiro",
        amountReceived: sale.amountReceived,
        changeAmount: sale.changeAmount,
        showPixInHeader: true,
      });

      const safeName = (sale.clientName || "Balcao").replace(/[^a-zA-Z0-9_-]/g, "_");
      doc.save(`Cupom_Papelaria_${safeName}_${docCode}.pdf`);
      addToast("Cupom A4 (PDF) gerado com sucesso!", "success");
    } catch (err) {
      console.error("Erro ao gerar PDF da papelaria:", err);
      addToast("Erro ao gerar o cupom A4 em PDF.", "error");
    }
  };

  const handleFinalizeSale = async () => {
    if (isFinalizing) return;

    if (!isGlobalRegisterOpen) {
      addToast("Abra o caixa do dia antes de finalizar a venda.", "warning");
      onRequestOpenRegister();
      return;
    }

    if (cart.length === 0) {
      addToast("Adicione pelo menos 1 produto ao carrinho antes de finalizar.", "error");
      searchInputRef.current?.focus();
      return;
    }

    if (hasTypedReceived && parsedReceived > 0 && parsedReceived < finalTotal) {
      addToast(
        `Valor recebido (R$ ${formatBRL(parsedReceived)}) é menor que o total (R$ ${formatBRL(finalTotal)}).`,
        "error"
      );
      return;
    }

    setIsFinalizing(true);
    try {
      const nowIso = new Date().toISOString();
      const todayLocal = `${new Date().getFullYear()}-${String(
        new Date().getMonth() + 1
      ).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;

      const operatorRole: "atendente" | "administrador" =
        currentUser?.role === "atendente" || currentUser?.role === "seller"
          ? "atendente"
          : "administrador";
      const operatorName =
        currentUser?.name || currentUser?.username || "Administrador";
      const operatorId = currentUser?.id || "admin";

      const receivedForReceipt =
        hasTypedReceived && parsedReceived > 0 ? parsedReceived : finalTotal;
      const changeForReceipt = Math.max(
        0,
        Number((receivedForReceipt - finalTotal).toFixed(2))
      );

      const saleItems: ProductSaleItem[] = cart.map((c, idx) => ({
        id: `${Date.now()}-${idx}`,
        productId: c.productId,
        description: c.description,
        quantity: c.quantity,
        unitValue: Number(c.unitPrice.toFixed(2)),
        totalValue: Number((c.unitPrice * c.quantity).toFixed(2)),
        unitCost: Number(c.unitCost.toFixed(2)),
      }));

      const nextSeq =
        existingSales.reduce((max, s) => {
          const n = Number(s.orderNumber || 0);
          return n > max ? n : max;
        }, existingSales.length) + 1;

      const saleId = `pap-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 6)
        .toUpperCase()}`;

      const newSale: Sale = {
        id: saleId,
        orderNumber: nextSeq,
        segmento: "Papelaria",
        segment: "Papelaria",
        clientName: clientNameInput.trim() || "Venda Balcão",
        clientPhone: "",
        items: saleItems,
        useMotoboy: false,
        motoboyCost: 0,
        deliveryAddress: "",
        discount: Number(discountValue.toFixed(2)),
        downPayment: Number(finalTotal.toFixed(2)),
        operationCost: Number(totalCost.toFixed(2)),
        totalValue: Number(finalTotal.toFixed(2)),
        balanceDue: 0,
        netProfit: Number((finalTotal - totalCost).toFixed(2)),
        clientImage: null,
        date: nowIso,
        orderDate: todayLocal,
        isBudget: false,
        paymentMethod,
        materialEntregue: true,
        deliveredBy: operatorName,
        deliveredAt: nowIso,
        deliveredRole: operatorRole,
        sellerId: operatorId,
        sellerName: operatorName,
        sellerRole: operatorRole,
        amountReceived: Number(receivedForReceipt.toFixed(2)),
        changeAmount: changeForReceipt,
        payments: [
          {
            id: `pay-${Date.now()}`,
            amount: Number(finalTotal.toFixed(2)),
            date: nowIso,
            method: paymentMethod,
            recordedBy: operatorName,
            recordedRole: operatorRole,
          },
        ],
        auditLog: [
          {
            action: "venda_balcao",
            timestamp: nowIso,
            userId: operatorId,
            userName: operatorName,
            userRole: operatorRole,
            details: `PDV Venda Papelaria (${saleItems.length} item(ns), Pago: R$ ${formatBRL(
              receivedForReceipt
            )}, Troco: R$ ${formatBRL(changeForReceipt)})`,
          },
        ],
      };

      // Pre-compute any sold items whose post-sale stock reaches minStock or zero
      const newlyTriggeredAlerts: Array<{
        id: string;
        description: string;
        remaining: number;
        isZero: boolean;
      }> = [];

      cart.forEach((cartItem) => {
        const matched = enrichedProducts.find(
          (p) => String(p.id) === String(cartItem.productId)
        );
        if (!matched) return;
        const preStock = Number(matched.currentStock ?? 0);
        const minSt = Number(matched.minStock ?? 0);
        const remaining = Math.max(0, preStock - cartItem.quantity);
        if (remaining <= 0 || remaining <= minSt) {
          newlyTriggeredAlerts.push({
            id: String(matched.id),
            description: matched.description,
            remaining,
            isZero: remaining <= 0,
          });
        }
      });

      const savedOk = await onSaleSaved(newSale);
      if (!savedOk) return;

      setLastSavedSale(newSale);
      setCompletedSaleModal(newSale);
      setCart([]);
      setClientNameInput("");
      setDiscountInput("");
      setAmountReceivedInput("");

      if (newlyTriggeredAlerts.length > 0) {
        setSaleLowStockPopup(newlyTriggeredAlerts);
        setTimeout(() => {
          playLowStockAttentionSound();
        }, 260);
        const firstAlert = newlyTriggeredAlerts[0];
        const summaryMsg =
          newlyTriggeredAlerts.length === 1
            ? `⚠️ Atenção: ${firstAlert.description} atingiu ${
                firstAlert.isZero
                  ? "estoque ZERADO!"
                  : `estoque baixo (${firstAlert.remaining} un)!`
              }`
            : `⚠️ Atenção: ${firstAlert.description} e mais ${
                newlyTriggeredAlerts.length - 1
              } produto(s) atingiram estoque baixo!`;
        emitGlobalToast(summaryMsg, "warning", {
          title: "Alerta de Estoque Baixo",
          duration: 6500,
          silent: true,
        });
      }
    } finally {
      setIsFinalizing(false);
    }
  };

  // Keyboard shortcuts inside PDV Papelaria: F2 (focus search), F10 (finalize), ESC (close modals)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F2") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === "F10") {
        if (
          !productModalOpen &&
          !completedSaleModal &&
          !deleteConfirmProduct &&
          !isStockAlertModalOpen
        ) {
          e.preventDefault();
          handleFinalizeSale();
        }
      } else if (e.key === "Escape") {
        if (isStockAlertModalOpen) {
          setIsStockAlertModalOpen(false);
        } else if (deleteConfirmProduct) {
          setDeleteConfirmProduct(null);
        } else if (completedSaleModal) {
          e.preventDefault();
          setCompletedSaleModal(null);
          if (onSaleFlowCompleted) {
            onSaleFlowCompleted();
          } else {
            setTimeout(() => searchInputRef.current?.focus(), 60);
          }
        } else if (productModalOpen) {
          setProductModalOpen(false);
        } else if (isDropdownOpen) {
          setIsDropdownOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="space-y-3.5 animate-fade-in max-w-full overflow-x-hidden">
      {/* Closed cash register warning */}
      {!isGlobalRegisterOpen && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-amber-200">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-xs font-black uppercase tracking-wide">
                Caixa do Dia Fechado
              </h3>
              <p className="text-[11px] text-amber-300/80">
                Você pode montar o carrinho, mas abra o caixa para finalizar a venda.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRequestOpenRegister}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl cursor-pointer transition active:scale-95 shrink-0"
          >
            Abrir Caixa Agora
          </button>
        </div>
      )}

      {/* Top PDV Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#071126]/90 border border-cyan-500/30 shadow-[0_4px_24px_rgba(6,182,212,0.12)]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBackToSales}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-cyan-200 hover:text-white border border-cyan-500/40 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition active:scale-95 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-cyan-400" />
            <span>Voltar p/ Vendas e Caixa</span>
          </button>

          <div className="h-5 w-px bg-slate-700 hidden sm:block" />

          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-amber-500/25 via-pink-500/25 to-cyan-500/25 border border-cyan-400/50 flex items-center justify-center shrink-0">
              <Pencil className="h-4 w-4 text-cyan-300" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white leading-tight flex items-center gap-2">
                <span>Venda Papelaria (PDV Rápido)</span>
              </h2>
              <p className="text-[11px] text-slate-400 leading-tight">
                {enrichedProducts.length} produto(s) no catálogo · Atalhos: F2 Buscar · F10 Finalizar
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {lastSavedSale && (
            <button
              type="button"
              onClick={() => handlePrintSaleReceipt(lastSavedSale, selectedPrintFormat)}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-400/40 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
              title="Reimprimir último cupom desta sessão"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Reimprimir Último</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1">
            <Printer className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <select
              value={selectedPrintFormat}
              onChange={(e) => setSelectedPrintFormat(e.target.value as PrinterFormat)}
              className="bg-transparent text-xs font-bold text-slate-200 outline-none cursor-pointer"
              title="Formato padrão do cupom ao imprimir"
            >
              <option value="thermal_80mm" className="bg-slate-900">
                Cupom Térmico 80mm
              </option>
              <option value="thermal_58mm" className="bg-slate-900">
                Cupom Térmico 58mm
              </option>
              <option value="a4" className="bg-slate-900">
                Folha A4 (PDF)
              </option>
            </select>
          </div>

          {criticalStockSummary.totalCount > 0 && (
            <button
              type="button"
              onClick={() => setIsStockAlertModalOpen(true)}
              className="animate-pulse px-3 py-1.5 rounded-xl bg-gradient-to-r from-rose-600 via-red-500 to-amber-500 hover:brightness-110 text-white border border-amber-300/80 text-xs font-black flex items-center gap-1.5 shadow-[0_0_20px_rgba(245,158,11,0.5)] cursor-pointer transition active:scale-95 whitespace-nowrap"
              title="Ver produtos zerados ou com estoque baixo e fazer reposição rápida"
            >
              <BellRing className="h-3.5 w-3.5 shrink-0" />
              <span>⚠️ Estoque Baixo ({criticalStockSummary.totalCount})</span>
            </button>
          )}
        </div>
      </div>

      {/* Post-Sale Low Stock Floating Alert Pop-up */}
      {saleLowStockPopup.length > 0 && (
        <div className="fixed bottom-4 right-4 z-[170] w-[calc(100vw-2rem)] max-w-sm bg-[#160b14]/95 border-2 border-amber-400/80 rounded-2xl p-3.5 shadow-[0_0_32px_rgba(245,158,11,0.4)] backdrop-blur-md space-y-2.5 animate-fade-in">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/60 text-amber-300 shrink-0 animate-pulse">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-black text-amber-200 uppercase tracking-wide">
                  Alerta de Estoque após Venda
                </h4>
                <div className="mt-1 space-y-1 max-h-28 overflow-y-auto pr-1 custom-scrollbar">
                  {saleLowStockPopup.map((al) => (
                    <p key={al.id} className="text-xs text-white leading-snug">
                      ⚠️ Atenção: <strong className="text-amber-300">{al.description}</strong>{" "}
                      {al.isZero
                        ? "zerou o estoque!"
                        : `atingiu estoque baixo (${al.remaining} un)!`}
                    </p>
                  ))}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSaleLowStockPopup([])}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
              title="Fechar alerta"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1 border-t border-amber-500/25">
            <button
              type="button"
              onClick={() => {
                setSaleLowStockPopup([]);
                setIsStockAlertModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1 cursor-pointer transition active:scale-95"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              <span>Repor Estoque Agora</span>
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column PDV Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* LEFT COLUMN: Busca Inteligente + Categorias + Grade Colorida */}
        <div className="lg:col-span-7 xl:col-span-8 flex flex-col gap-3.5 bg-[#060f22]/90 border border-cyan-500/25 rounded-2xl p-3.5 md:p-4 shadow-xl">
          {/* Smart Search & Barcode Input with Dropdown */}
          <div className="relative">
            <div className="flex items-center gap-2 bg-slate-950 border-2 border-cyan-500/50 focus-within:border-cyan-300 rounded-2xl px-3.5 py-2.5 shadow-[0_0_20px_rgba(34,211,238,0.14)] transition-colors">
              <Search className="h-5 w-5 text-cyan-400 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setIsDropdownOpen(e.target.value.trim().length > 0);
                  setHighlightedIdx(0);
                }}
                onFocus={() => {
                  if (searchTerm.trim().length > 0) setIsDropdownOpen(true);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Digite o nome do produto ou bipe o código de barras..."
                className="flex-1 min-w-0 bg-transparent text-sm md:text-base font-semibold text-white placeholder:text-slate-500 outline-none"
                autoComplete="off"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setIsDropdownOpen(false);
                    searchInputRef.current?.focus();
                  }}
                  className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  title="Limpar busca"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <div className="hidden sm:flex items-center gap-1 pl-2 border-l border-slate-800 text-[11px] font-mono text-cyan-300/80 shrink-0">
                <Barcode className="h-4 w-4 text-cyan-400" />
                <span>Leitor / Enter</span>
              </div>
            </div>

            {/* Smart Search Variations Dropdown */}
            {isDropdownOpen && searchTerm.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-[#09152e] border border-cyan-400/55 rounded-2xl shadow-[0_14px_38px_rgba(0,0,0,0.75)] max-h-72 overflow-y-auto custom-scrollbar divide-y divide-slate-800/80">
                {searchMatches.length === 0 ? (
                  <div className="p-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-300">
                    <span>
                      Nenhum produto encontrado para <strong>&quot;{searchTerm}&quot;</strong>.
                    </span>
                    <button
                      type="button"
                      onClick={openNewProductModal}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Cadastrar &quot;{searchTerm}&quot;</span>
                    </button>
                  </div>
                ) : (
                  searchMatches.map((prod, idx) => {
                    const isActive = idx === highlightedIdx;
                    const stock = Number(prod.currentStock || 0);
                    const lowStock = stock <= Number(prod.minStock || 0);
                    return (
                      <button
                        key={prod.id}
                        type="button"
                        onClick={() => {
                          handleAddProductToCart(prod, false);
                          setSearchTerm("");
                          setIsDropdownOpen(false);
                          setHighlightedIdx(0);
                          searchInputRef.current?.focus();
                        }}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isActive
                            ? "bg-cyan-500/20 text-white"
                            : "hover:bg-slate-800/70 text-slate-200"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm text-white truncate">
                            {prod.description}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5 flex-wrap">
                            <span>{prod.category || "Geral"}</span>
                            {prod.barcode && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-cyan-300">
                                  Cód: {prod.barcode}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-mono font-bold ${
                                stock <= 0
                                  ? "text-rose-400"
                                  : lowStock
                                  ? "text-amber-300"
                                  : "text-emerald-300"
                              }`}
                            >
                              Estoque: {stock} un
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2.5 shrink-0">
                          <span className="font-mono font-black text-sm text-amber-300 tabular-nums">
                            R$ {formatBRL(Number(prod.salePrice || 0))}
                          </span>
                          <span className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 text-[11px] font-black">
                            +1
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Dynamic Categories Bar + Delete Category + "+ Novo Produto" */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
              {availableCategories.map((cat) => {
                const active =
                  normalizeSearchText(selectedCategory) === normalizeSearchText(cat);
                const isRemovable =
                  normalizeCategoryKey(cat) !== "todas" &&
                  normalizeCategoryKey(cat) !== "geral";
                return (
                  <div key={cat} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3 py-1.5 text-xs font-extrabold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                        isRemovable ? "rounded-l-xl" : "rounded-xl"
                      } ${
                        active
                          ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_14px_rgba(34,211,238,0.4)] border border-cyan-300/60"
                          : "bg-slate-900/90 hover:bg-slate-800 text-slate-300 border border-slate-800"
                      }`}
                    >
                      <Tag className="h-3 w-3 shrink-0" />
                      <span>{cat}</span>
                    </button>
                    {isRemovable && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmCategory(cat);
                        }}
                        className={`px-1.5 py-1.5 rounded-r-xl border-y border-r text-xs transition cursor-pointer ${
                          active
                            ? "bg-blue-700/90 hover:bg-rose-600 text-white border-cyan-300/60"
                            : "bg-slate-900/90 hover:bg-rose-600/80 text-slate-400 hover:text-white border-slate-800"
                        }`}
                        title={`Excluir categoria "${cat}"`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}

              {normalizeCategoryKey(selectedCategory) !== "todas" &&
                normalizeCategoryKey(selectedCategory) !== "geral" && (
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmCategory(selectedCategory)}
                    className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/35 text-xs font-bold flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                    title={`Excluir categoria ativa "${selectedCategory}" e mover produtos para Geral`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Excluir Categoria</span>
                  </button>
                )}

              {showNewCategoryInput ? (
                <form
                  onSubmit={handleCreateCustomCategory}
                  className="flex items-center gap-1"
                >
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Nome da categoria..."
                    className="w-36 bg-slate-950 border border-cyan-400/60 rounded-lg px-2 py-1 text-xs text-white outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="p-1.5 rounded-lg bg-emerald-500 text-slate-950 font-black cursor-pointer"
                    title="Salvar categoria"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowNewCategoryInput(false)}
                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                    title="Cancelar"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNewCategoryInput(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900/70 hover:bg-slate-800 text-cyan-300 border border-dashed border-cyan-500/40 text-xs font-bold flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                  title="Criar nova categoria dinâmica"
                >
                  <FolderPlus className="h-3.5 w-3.5" />
                  <span>+ Categoria</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={openNewProductModal}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-[0_0_16px_rgba(16,185,129,0.35)] border border-emerald-200/60 cursor-pointer transition active:scale-95 whitespace-nowrap shrink-0"
            >
              <PackagePlus className="h-4 w-4" />
              <span>+ Novo Produto</span>
            </button>
          </div>

          {/* Colorful Quick Product Buttons Grid */}
          <div className="flex-1 min-h-[280px] max-h-[540px] overflow-y-auto pr-1 custom-scrollbar">
            {gridProducts.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center p-6 rounded-2xl border border-dashed border-slate-800 bg-slate-950/50 gap-3">
                <ShoppingCart className="h-10 w-10 text-cyan-400/70" />
                <div>
                  <p className="text-sm font-bold text-slate-200">
                    Nenhum produto encontrado nesta seleção
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Cadastre itens de papelaria ou troque a categoria acima.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewProductModal}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Cadastrar Produto Agora</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2">
                {gridProducts.map((prod, idx) => {
                  const visual = getTileGradientVisual(prod.pdvColor, idx);
                  const stock = Number(prod.currentStock || 0);
                  const inCartQty =
                    cart.find((c) => c.productId === String(prod.id))?.quantity || 0;

                  return (
                    <div
                      key={prod.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleAddProductToCart(prod, false)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleAddProductToCart(prod, false);
                        }
                      }}
                      style={visual.style}
                      className={`group relative rounded-xl ${visual.className} p-2 text-left shadow-md hover:brightness-110 hover:-translate-y-0.5 active:scale-95 transition-all duration-150 border border-white/25 cursor-pointer flex flex-col justify-between min-h-[76px] select-none`}
                    >
                      {/* Category + In-Cart Counter + Edit / Delete Icons */}
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9px] font-bold text-white/85 truncate max-w-[60%]">
                          {prod.category || "Geral"}
                        </span>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {inCartQty > 0 && (
                            <span className="px-1 py-0.5 rounded-full bg-slate-950/90 text-emerald-300 font-mono font-black text-[9px] border border-emerald-300/60 tabular-nums leading-none">
                              {inCartQty}x
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => openEditProductModal(prod, e)}
                            className="p-1 rounded-md bg-black/25 hover:bg-black/50 text-white/90 opacity-85 group-hover:opacity-100 cursor-pointer transition"
                            title="Editar produto / código de barras / categoria"
                          >
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirmProduct({
                                id: String(prod.id),
                                description: prod.description || "Produto",
                              });
                            }}
                            className="p-1 rounded-md bg-black/25 hover:bg-rose-600/85 text-white/90 hover:text-white opacity-85 group-hover:opacity-100 cursor-pointer transition"
                            title="Excluir produto do sistema"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>

                      <div className="my-0.5">
                        <h4 className="text-[11px] font-black text-white leading-tight line-clamp-2 break-words drop-shadow-sm">
                          {prod.description}
                        </h4>
                      </div>

                      <div className="flex items-center justify-between gap-1 pt-1 border-t border-white/20">
                        <span className="text-[11px] font-mono font-black text-white bg-black/25 px-1.5 py-0.5 rounded-md tabular-nums leading-none">
                          R$ {formatBRL(Number(prod.salePrice || 0))}
                        </span>
                        <span
                          className={`text-[9px] font-mono font-bold tabular-nums leading-none ${
                            stock <= 0 ? "text-rose-200 underline" : "text-white/90"
                          }`}
                        >
                          Est: {stock}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Carrinho Lateral + Pagamento + Troco + Finalizar F10 */}
        <div className="lg:col-span-5 xl:col-span-4 flex flex-col justify-between gap-3 bg-[#060f22]/95 border border-fuchsia-500/35 rounded-2xl p-3.5 md:p-4 shadow-[0_0_28px_rgba(192,38,211,0.14)]">
          {/* Cart Header & Quick Client Input */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-black text-white uppercase tracking-wide">
                  Carrinho Balcão
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 font-mono text-xs font-black tabular-nums">
                  {totalItemsCount}
                </span>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCart([]);
                    setDiscountInput("");
                    setAmountReceivedInput("");
                  }}
                  className="text-xs font-bold text-rose-400 hover:text-rose-300 hover:underline cursor-pointer"
                >
                  Limpar
                </button>
              )}
            </div>

            <div className="relative">
              <UserIcon className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={clientNameInput}
                onChange={(e) => setClientNameInput(e.target.value)}
                placeholder="Cliente (opcional — padrão: Venda Balcão)"
                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-500 outline-none"
              />
            </div>
          </div>

          {/* Cart Items Scrollable Area */}
          <div className="flex-1 min-h-[180px] max-h-[280px] overflow-y-auto space-y-2 pr-1 custom-scrollbar">
            {cart.length === 0 ? (
              <div className="h-full min-h-[160px] flex flex-col items-center justify-center text-center p-4 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 text-slate-400 gap-2">
                <ShoppingCart className="h-8 w-8 text-slate-600" />
                <p className="text-xs font-semibold text-slate-300">
                  Carrinho vazio
                </p>
                <p className="text-[11px] text-slate-500">
                  Clique nos produtos ao lado ou bipe o código de barras para adicionar +1.
                </p>
              </div>
            ) : (
              cart.map((item) => {
                const lineTotal = item.unitPrice * item.quantity;
                const exceedsStock =
                  item.stockAvailable >= 0 && item.quantity > item.stockAvailable;
                return (
                  <div
                    key={item.productId}
                    className="bg-slate-950 border border-slate-800 hover:border-cyan-500/40 rounded-xl p-2.5 flex items-center justify-between gap-2 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-black text-white truncate">
                        {item.description}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2 mt-0.5">
                        <span>R$ {formatBRL(item.unitPrice)} /un</span>
                        {exceedsStock && (
                          <span className="text-amber-400 font-bold">
                            (Est: {item.stockAvailable})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateCartQty(item.productId, -1)}
                        className="h-7 w-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white flex items-center justify-center cursor-pointer active:scale-95"
                        title="Diminuir quantidade"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center font-mono font-black text-xs text-cyan-300 tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateCartQty(item.productId, 1)}
                        className="h-7 w-7 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white flex items-center justify-center cursor-pointer active:scale-95"
                        title="Somar +1"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono font-black text-xs text-emerald-400 min-w-[68px] text-right tabular-nums">
                        R$ {formatBRL(lineTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveCartItem(item.productId)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title="Remover item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Totals + Payment Method + Change Calculator + Finalize Button */}
          <div className="pt-2.5 border-t border-slate-800 space-y-3">
            {/* Subtotal / Discount / TOTAL */}
            <div className="space-y-2 bg-slate-950/90 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>Subtotal ({totalItemsCount} un)</span>
                <span className="font-mono font-bold tabular-nums">
                  R$ {formatBRL(subtotal)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs text-slate-300">
                <label htmlFor="pdv-discount-input" className="shrink-0">
                  Desconto (R$)
                </label>
                <input
                  id="pdv-discount-input"
                  type="text"
                  inputMode="decimal"
                  value={discountInput}
                  onChange={(e) => setDiscountInput(e.target.value)}
                  placeholder="0,00"
                  className="w-28 bg-slate-900 border border-slate-700 focus:border-amber-400 rounded-lg px-2.5 py-1 text-right font-mono font-bold text-amber-300 text-xs outline-none"
                />
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-slate-200">
                  TOTAL
                </span>
                <span className="text-2xl font-mono font-black text-amber-300 tabular-nums drop-shadow-[0_0_12px_rgba(251,191,36,0.4)]">
                  R$ {formatBRL(finalTotal)}
                </span>
              </div>
            </div>

            {/* Payment Method Buttons */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-slate-300 block">
                Forma de Pagamento
              </span>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "pix" as const, label: "PIX", icon: QrCode },
                  { id: "dinheiro" as const, label: "Dinheiro", icon: Banknote },
                  { id: "cartão" as const, label: "Cartão", icon: CreditCard },
                ].map((pm) => {
                  const Icon = pm.icon;
                  const active = paymentMethod === pm.id;
                  return (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPaymentMethod(pm.id)}
                      className={`py-2 px-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 border transition cursor-pointer active:scale-95 ${
                        active
                          ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-cyan-300 shadow-[0_0_14px_rgba(34,211,238,0.4)]"
                          : "bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{pm.label}</span>
                    </button>
                  );
                })}
              </div>

              {paymentMethod === "pix" && company?.pixKey && (
                <div className="px-2.5 py-1.5 rounded-lg bg-cyan-950/50 border border-cyan-500/40 text-[11px] text-cyan-200 flex items-center justify-between gap-2">
                  <span className="font-bold shrink-0">Chave PIX:</span>
                  <span className="font-mono truncate">{company.pixKey}</span>
                </div>
              )}
            </div>

            {/* Valor Recebido & Automatic Change Calculator */}
            <div className="space-y-2 bg-slate-950/90 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="pdv-amount-received"
                  className="text-xs font-bold text-slate-200 shrink-0"
                >
                  Valor Recebido (R$)
                </label>
                <input
                  id="pdv-amount-received"
                  type="text"
                  inputMode="decimal"
                  value={amountReceivedInput}
                  onChange={(e) => setAmountReceivedInput(e.target.value)}
                  placeholder={finalTotal > 0 ? formatBRL(finalTotal) : "0,00"}
                  className="w-36 bg-slate-900 border border-cyan-500/50 focus:border-emerald-400 rounded-xl px-3 py-1.5 text-right font-mono font-black text-base text-white outline-none tabular-nums"
                />
              </div>

              {/* Quick Cash Shortcuts */}
              {finalTotal > 0 && (
                <div className="flex items-center gap-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setAmountReceivedInput(formatBRL(finalTotal))}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-bold text-cyan-300 cursor-pointer"
                  >
                    Exato
                  </button>
                  {[10, 20, 50, 100, 200].map((note) => (
                    <button
                      key={note}
                      type="button"
                      onClick={() => setAmountReceivedInput(formatBRL(note))}
                      className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[10px] font-mono font-bold text-slate-300 cursor-pointer"
                    >
                      R$ {note}
                    </button>
                  ))}
                </div>
              )}

              {/* Bright Green Change Box */}
              {hasTypedReceived && finalTotal > 0 && parsedReceived >= finalTotal && (
                <div className="px-3 py-2.5 rounded-xl bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-between shadow-[0_0_20px_rgba(16,185,129,0.28)]">
                  <span className="text-xs font-black uppercase tracking-wide text-emerald-200">
                    Troco:
                  </span>
                  <span className="text-xl font-mono font-black text-emerald-300 tabular-nums">
                    R$ {formatBRL(changeValue)}
                  </span>
                </div>
              )}

              {hasTypedReceived && parsedReceived > 0 && missingValue > 0 && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/60 flex items-center justify-between text-xs text-amber-300 font-bold">
                  <span>Falta receber:</span>
                  <span className="font-mono tabular-nums">
                    R$ {formatBRL(missingValue)}
                  </span>
                </div>
              )}
            </div>

            {/* Finalize Button */}
            <button
              type="button"
              onClick={handleFinalizeSale}
              disabled={cart.length === 0 || isFinalizing}
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 hover:brightness-110 disabled:opacity-45 disabled:cursor-not-allowed text-slate-950 font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(16,185,129,0.45)] border border-emerald-200/70 cursor-pointer transition active:scale-95"
            >
              <Check className="h-5 w-5 stroke-[3]" />
              <span>
                {isFinalizing ? "Registrando Venda..." : "FINALIZAR VENDA (F10)"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Modal: Cadastrar / Editar Produto direto no PDV */}
      {productModalOpen && (
        <div className="fixed inset-0 z-[130] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#09142b] border border-cyan-400/50 rounded-2xl p-5 w-full max-w-lg shadow-2xl space-y-3.5 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <PackagePlus className="h-4 w-4 text-emerald-400" />
                <span>
                  {editingProductId ? "Editar Produto do PDV" : "Cadastrar Novo Produto"}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingProductId && (
              <div className="space-y-1.5">
                <div className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    disabled={isAnalyzingReceipt}
                    onClick={() => receiptGalleryInputRef.current?.click()}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-cyan-500 via-sky-500 to-purple-600 hover:brightness-110 text-white font-black text-xs flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(34,211,238,0.3)] border border-cyan-300/50 cursor-pointer transition active:scale-95 disabled:opacity-60 disabled:cursor-wait"
                  >
                    {isAnalyzingReceipt ? (
                      <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    ) : (
                      <ImageIcon className="h-4 w-4 shrink-0" />
                    )}
                    <span>
                      {isAnalyzingReceipt
                        ? "Lendo notinha com IA..."
                        : "Importar Produtos por Foto da Notinha"}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={isAnalyzingReceipt}
                    onClick={() => receiptCameraInputRef.current?.click()}
                    className="px-3 py-2.5 rounded-xl bg-purple-600/80 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1 border border-purple-300/40 cursor-pointer transition active:scale-95 disabled:opacity-60 shrink-0"
                    title="Abrir câmera do celular para fotografar a notinha"
                  >
                    <Camera className="h-4 w-4" />
                    <span className="hidden sm:inline">Câmera</span>
                  </button>
                </div>
                <input
                  ref={receiptGalleryInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleReceiptPhotoChange}
                  className="hidden"
                />
                <input
                  ref={receiptCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleReceiptPhotoChange}
                  className="hidden"
                />
              </div>
            )}

            <form onSubmit={handleSaveProductModal} className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-300 block">
                  Nome / Variação do Produto *
                </label>
                <input
                  type="text"
                  value={prodDesc}
                  onChange={(e) => setProdDesc(e.target.value)}
                  placeholder="Ex: Caderno 10 Matérias Capa Dura"
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-semibold outline-none"
                  autoFocus
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    Código de Barras
                  </label>
                  <input
                    type="text"
                    value={prodBarcode}
                    onChange={(e) => setProdBarcode(e.target.value)}
                    placeholder="Bipe ou digite..."
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-cyan-300 font-mono outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    Categoria
                  </label>
                  <div className="flex items-center gap-1">
                    <select
                      value={prodCategory}
                      onChange={(e) => setProdCategory(e.target.value)}
                      className="flex-1 min-w-0 bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-2.5 py-2 text-xs text-white font-semibold outline-none cursor-pointer"
                    >
                      {availableCategories
                        .filter((c) => normalizeCategoryKey(c) !== "todas")
                        .map((c) => (
                          <option key={c} value={c} className="bg-slate-950">
                            {c}
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowModalNewCategory((v) => !v)}
                      className="px-2.5 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 text-[11px] font-extrabold shrink-0 cursor-pointer"
                      title="Criar nova categoria"
                    >
                      + Nova
                    </button>
                  </div>
                  {showModalNewCategory && (
                    <div className="flex items-center gap-1 pt-1">
                      <input
                        type="text"
                        value={modalNewCategoryName}
                        onChange={(e) => setModalNewCategoryName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleCreateModalCategory();
                          }
                        }}
                        placeholder="Nome da nova categoria..."
                        className="flex-1 min-w-0 bg-slate-950 border border-cyan-400 rounded-lg px-2 py-1 text-xs text-white outline-none"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={handleCreateModalCategory}
                        className="p-1.5 rounded-lg bg-emerald-500 text-slate-950 cursor-pointer"
                        title="Confirmar categoria"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    Preço de Custo (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={prodCost}
                    onChange={(e) => setProdCost(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-rose-400 rounded-xl px-3 py-2 text-xs text-rose-300 font-mono font-bold outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    Preço de Venda (R$) *
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={prodSalePrice}
                    onChange={(e) => setProdSalePrice(e.target.value)}
                    placeholder="25,00"
                    className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-emerald-300 font-mono font-bold outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    Estoque Atual
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={prodStock}
                    onChange={(e) => setProdStock(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-300 block">
                    Estoque Mínimo
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={prodMinStock}
                    onChange={(e) => setProdMinStock(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Palette className="h-3.5 w-3.5 text-cyan-400" />
                    <span>Cor do Botão Rápido</span>
                  </label>
                  {customPdvColors.length > 0 && (
                    <span className="text-[10px] font-bold text-cyan-300/80">
                      12 padrões + {customPdvColors.length} personalizada(s)
                    </span>
                  )}
                </div>

                {/* 12 Ready Neon Gradients + Saved Custom Gradients */}
                <div className="grid grid-cols-6 gap-2">
                  {PDV_TILE_GRADIENTS.map((c) => (
                    <button
                      key={c.grad}
                      type="button"
                      onClick={() => setProdColor(c.grad)}
                      className={`h-8 rounded-lg bg-gradient-to-br ${c.grad} flex items-center justify-center cursor-pointer border transition hover:brightness-110 ${
                        prodColor === c.grad
                          ? "border-white ring-2 ring-cyan-300 scale-[1.03]"
                          : "border-white/15"
                      }`}
                      title={c.name}
                    >
                      {prodColor === c.grad && (
                        <Check className="h-4 w-4 text-white drop-shadow" />
                      )}
                    </button>
                  ))}

                  {customPdvColors.map((custom) => {
                    const isSelected =
                      prodColor.toLowerCase() === custom.value.toLowerCase();
                    return (
                      <div key={custom.id || custom.value} className="relative group">
                        <button
                          type="button"
                          onClick={() => setProdColor(custom.value)}
                          style={{
                            backgroundImage: `linear-gradient(135deg, ${custom.color1}, ${custom.color2})`,
                          }}
                          className={`w-full h-8 rounded-lg flex items-center justify-center cursor-pointer border transition hover:brightness-110 ${
                            isSelected
                              ? "border-white ring-2 ring-cyan-300 scale-[1.03]"
                              : "border-white/20"
                          }`}
                          title={
                            custom.name ||
                            `Personalizada (${custom.color1} → ${custom.color2})`
                          }
                        >
                          {isSelected && (
                            <Check className="h-4 w-4 text-white drop-shadow" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleRemoveCustomColor(custom.value, e)}
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-slate-950 border border-rose-400/70 text-rose-300 hover:bg-rose-600 hover:text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition cursor-pointer shadow"
                          title="Remover cor personalizada"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>

                {/* Custom Gradient Creator Toggle & Panel */}
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowCustomColorCreator((v) => !v)}
                    className="w-full py-1.5 px-3 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-dashed border-cyan-400/45 text-cyan-300 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Palette className="h-3.5 w-3.5" />
                    <span>
                      {showCustomColorCreator
                        ? "Fechar Criador de Cor"
                        : "+ Criar Cor (Gradiente Personalizado)"}
                    </span>
                  </button>

                  {showCustomColorCreator && (
                    <div className="mt-2 p-3 rounded-xl bg-slate-950/90 border border-cyan-500/35 space-y-2.5 shadow-inner">
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-700 rounded-xl px-2.5 py-1.5 cursor-pointer">
                          <div>
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Cor 1
                            </span>
                            <span className="text-[11px] font-mono font-bold text-slate-200 uppercase">
                              {customColor1}
                            </span>
                          </div>
                          <input
                            type="color"
                            value={customColor1}
                            onChange={(e) => setCustomColor1(e.target.value)}
                            className="w-8 h-7 rounded-md bg-transparent border-0 cursor-pointer p-0"
                            aria-label="Cor 1 do gradiente"
                          />
                        </label>

                        <label className="flex items-center justify-between gap-2 bg-slate-900/90 border border-slate-700 rounded-xl px-2.5 py-1.5 cursor-pointer">
                          <div>
                            <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Cor 2
                            </span>
                            <span className="text-[11px] font-mono font-bold text-slate-200 uppercase">
                              {customColor2}
                            </span>
                          </div>
                          <input
                            type="color"
                            value={customColor2}
                            onChange={(e) => setCustomColor2(e.target.value)}
                            className="w-8 h-7 rounded-md bg-transparent border-0 cursor-pointer p-0"
                            aria-label="Cor 2 do gradiente"
                          />
                        </label>
                      </div>

                      {/* Live Gradient Preview */}
                      <div
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${customColor1}, ${customColor2})`,
                        }}
                        className="h-10 rounded-xl border border-white/25 shadow-md flex items-center justify-between px-3"
                      >
                        <span className="text-[11px] font-black text-white drop-shadow">
                          Preview ao Vivo do Degradê
                        </span>
                        <span className="text-[10px] font-mono font-bold text-white/95 bg-black/25 px-2 py-0.5 rounded-md">
                          {customColor1.toUpperCase()} → {customColor2.toUpperCase()}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={isSavingCustomColor}
                        onClick={handleRegisterCustomColor}
                        className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-cyan-500 to-purple-600 hover:brightness-110 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-[0_0_16px_rgba(34,211,238,0.3)] border border-cyan-300/40 cursor-pointer transition disabled:opacity-60"
                      >
                        {isSavingCustomColor ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        <span>+ Registrar Cor na Paleta</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {!editingProductId && (
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={addToCartAfterSave}
                    onChange={(e) => setAddToCartAfterSave(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                  />
                  <span>Adicionar +1 no carrinho após salvar</span>
                </label>
              )}

              <div
                className={`flex items-center gap-2 pt-2 border-t border-slate-800 ${
                  editingProductId ? "justify-between" : "justify-end"
                }`}
              >
                {editingProductId && (
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirmProduct({
                        id: editingProductId,
                        description: prodDesc.trim() || "Produto",
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/30 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Excluir Produto</span>
                  </button>
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setProductModalOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingProduct}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-slate-950 font-black text-xs cursor-pointer disabled:opacity-50"
                  >
                    {isSavingProduct
                      ? "Salvando..."
                      : editingProductId
                      ? "Salvar Alterações"
                      : "Cadastrar no SuperDB"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão Definitiva no SuperDB */}
      {deleteConfirmProduct && (
        <div className="fixed inset-0 z-[150] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#09142b] border border-rose-500/50 rounded-2xl p-5 w-[95vw] max-w-sm max-h-[90dvh] overflow-y-auto mx-auto shadow-[0_0_32px_rgba(244,63,94,0.22)] space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white">
                  Excluir Produto?
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  Deseja excluir definitivamente{" "}
                  <strong className="text-white break-words">
                    {deleteConfirmProduct.description}
                  </strong>{" "}
                  do banco de dados? Esta ação não pode ser desfeita.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isDeletingProduct}
                onClick={() => setDeleteConfirmProduct(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingProduct}
                onClick={handleConfirmDeleteProduct}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isDeletingProduct ? "Excluindo..." : "Sim, Excluir"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirmação de Exclusão de Categoria (Move Produtos para Geral) */}
      {deleteConfirmCategory && (
        <div className="fixed inset-0 z-[155] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#09142b] border border-rose-500/50 rounded-2xl p-5 w-[95vw] max-w-sm max-h-[90dvh] overflow-y-auto mx-auto shadow-[0_0_32px_rgba(244,63,94,0.22)] space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-black text-white">
                  Excluir Categoria?
                </h3>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  Deseja remover a categoria{" "}
                  <strong className="text-white break-words">
                    {deleteConfirmCategory}
                  </strong>
                  ? Todos os produtos dela serão movidos automaticamente para{" "}
                  <strong className="text-cyan-300">Geral</strong>.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={isDeletingCategory}
                onClick={() => setDeleteConfirmCategory(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeletingCategory}
                onClick={handleConfirmDeleteCategory}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {isDeletingCategory ? "Excluindo..." : "Sim, Excluir Categoria"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Pré-Cadastro em Lote por Foto da Notinha */}
      <ReceiptBatchImportModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        extractedItems={batchExtractedItems}
        availableCategories={availableCategories}
        defaultCategory={selectedCategory !== "Todas" ? selectedCategory : "Geral"}
        defaultSegment="Papelaria"
        availableSegments={["Papelaria"]}
        onCreateCategory={(newCat) => {
          ensureCategoryExists(newCat);
        }}
        onSaveSelected={handleSaveBatchImportedProducts}
        addToast={addToast}
      />

      {/* Modal: Venda Registrada + Impressão de Cupom (80mm / 58mm / A4) */}
      {completedSaleModal && (
        <div className="fixed inset-0 z-[140] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#09142b] border-2 border-emerald-400/60 rounded-2xl p-5 w-[95vw] max-w-md max-h-[90dvh] overflow-y-auto mx-auto shadow-[0_0_40px_rgba(16,185,129,0.25)] space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-black text-white">
                    Venda Registrada com Sucesso!
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Caixa, estoque, Lucro Hoje e Meta atualizados.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompletedSaleModal(null);
                  if (onSaleFlowCompleted) {
                    onSaleFlowCompleted();
                  } else {
                    setTimeout(() => searchInputRef.current?.focus(), 60);
                  }
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-950/80 p-3 rounded-xl border border-slate-800">
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Total da Venda
                </span>
                <strong className="text-white font-mono text-base tabular-nums">
                  R$ {formatBRL(completedSaleModal.totalValue)}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Pagamento
                </span>
                <strong className="text-cyan-300 uppercase text-sm">
                  {completedSaleModal.paymentMethod || "Dinheiro"}
                </strong>
              </div>
              <div>
                <span className="text-slate-400 block text-[10px] uppercase font-bold">
                  Valor Recebido
                </span>
                <strong className="text-slate-200 font-mono text-sm tabular-nums">
                  R$ {formatBRL(completedSaleModal.amountReceived || completedSaleModal.totalValue)}
                </strong>
              </div>
              <div>
                <span className="text-emerald-300 block text-[10px] uppercase font-bold">
                  Troco
                </span>
                <strong className="text-emerald-400 font-mono text-base tabular-nums">
                  R$ {formatBRL(completedSaleModal.changeAmount || 0)}
                </strong>
              </div>
            </div>

            {company?.pixKey && (
              <div className="px-3 py-2 rounded-xl bg-cyan-950/40 border border-cyan-500/40 text-xs text-cyan-200 flex items-center justify-between gap-2">
                <span className="font-bold">Chave PIX no cupom:</span>
                <span className="font-mono truncate">{company.pixKey}</span>
              </div>
            )}

            <div className="space-y-2">
              <span className="text-xs font-bold text-slate-300 block">
                Escolha o formato para imprimir o cupom:
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handlePrintSaleReceipt(completedSaleModal, "thermal_80mm")}
                  className="py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-200 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-95"
                >
                  <Printer className="h-4 w-4 shrink-0" />
                  <span>Térmico 80mm</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintSaleReceipt(completedSaleModal, "thermal_58mm")}
                  className="py-2.5 px-3 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/60 text-sky-200 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-95"
                >
                  <Printer className="h-4 w-4 shrink-0" />
                  <span>Térmico 58mm</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintSaleReceipt(completedSaleModal, "a4")}
                  className="py-2.5 px-3 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/60 text-fuchsia-200 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition active:scale-95"
                >
                  <FileDown className="h-4 w-4 shrink-0" />
                  <span>Cupom A4</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCompletedSaleModal(null);
                if (onSaleFlowCompleted) {
                  onSaleFlowCompleted();
                } else {
                  setTimeout(() => searchInputRef.current?.focus(), 60);
                }
              }}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer transition"
            >
              {onSaleFlowCompleted ? "Concluir e Voltar ao Início" : "Nova Venda (Continuar no PDV)"}
            </button>
          </div>
        </div>
      )}

      {/* Modal: Painel de Alerta e Reposição Rápida de Estoque */}
      {isStockAlertModalOpen && (
        <div className="fixed inset-0 z-[165] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#081227] border-2 border-amber-400/60 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col shadow-[0_0_45px_rgba(245,158,11,0.22)] overflow-hidden">
            {/* Modal Header */}
            <div className="px-4 py-3.5 bg-gradient-to-r from-rose-950/80 via-slate-900 to-amber-950/75 border-b border-amber-500/35 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-rose-500 to-amber-500 flex items-center justify-center text-white shrink-0 shadow-[0_0_16px_rgba(245,158,11,0.45)]">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-black text-white truncate">
                    Alerta de Estoque Baixo e Zerado ({criticalStockSummary.totalCount})
                  </h3>
                  <p className="text-[11px] text-amber-200/85 truncate">
                    Monitorando todo o catálogo do SuperDB · Digite a quantidade que chegou e clique em + Repor Estoque.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsStockAlertModalOpen(false)}
                className="p-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Summary Badges */}
            <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center gap-2 text-xs shrink-0">
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 font-extrabold">
                Zerados: {criticalStockSummary.zeroed.length}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-400/40 text-amber-300 font-extrabold">
                Estoque Baixo: {criticalStockSummary.low.length}
              </span>
              <span className="text-[11px] text-slate-400 ml-auto">
                Todas as categorias exibidas
              </span>
            </div>

            {/* Critical Items List */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-4 custom-scrollbar">
              {criticalStockSummary.totalCount === 0 ? (
                <div className="py-12 text-center space-y-2.5">
                  <PackageCheck className="h-12 w-12 text-emerald-400 mx-auto" />
                  <p className="text-sm font-black text-emerald-300">
                    Todo o estoque está abastecido!
                  </p>
                  <p className="text-xs text-slate-400">
                    Nenhum produto está zerado ou abaixo do estoque mínimo.
                  </p>
                </div>
              ) : (
                <>
                  {/* Section 1: Zerados (Vermelho) */}
                  {criticalStockSummary.zeroed.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping" />
                        <span>Produtos Zerados ({criticalStockSummary.zeroed.length})</span>
                      </h4>
                      <div className="space-y-2">
                        {criticalStockSummary.zeroed.map((prod) => {
                          const pId = String(prod.id);
                          const isSavingThis = savingRestockId === pId;
                          return (
                            <div
                              key={pId}
                              className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs sm:text-sm font-black text-white break-words">
                                    {prod.description}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-[10px] font-bold text-cyan-300">
                                    {prod.category || "Geral"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 mt-1 text-[11px] font-mono">
                                  <span className="text-rose-300 font-black">
                                    Estoque Atual: {Number(prod.currentStock ?? 0)} un (ZERADO)
                                  </span>
                                  <span className="text-slate-400">
                                    Mínimo: {Number(prod.minStock ?? 0)} un
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={Boolean(savingRestockId)}
                                  onClick={() => handleQuickRestock(prod, 10)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono font-bold text-emerald-300 cursor-pointer disabled:opacity-50"
                                  title="Somar +10 rápido"
                                >
                                  +10
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={restockQtyInputs[pId] ?? ""}
                                  onChange={(e) =>
                                    setRestockQtyInputs((prev) => ({
                                      ...prev,
                                      [pId]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleQuickRestock(prod);
                                    }
                                  }}
                                  placeholder="Qtd..."
                                  className="w-20 bg-slate-950 border border-rose-400/60 focus:border-emerald-400 rounded-lg px-2 py-1.5 text-center font-mono font-bold text-xs text-white outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={Boolean(savingRestockId)}
                                  onClick={() => handleQuickRestock(prod)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-50"
                                >
                                  {isSavingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Plus className="h-3.5 w-3.5" />
                                  )}
                                  <span>Repor Estoque</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Section 2: Estoque Baixo (Amarelo) */}
                  {criticalStockSummary.low.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-amber-400" />
                        <span>Estoque Baixo ({criticalStockSummary.low.length})</span>
                      </h4>
                      <div className="space-y-2">
                        {criticalStockSummary.low.map((prod) => {
                          const pId = String(prod.id);
                          const isSavingThis = savingRestockId === pId;
                          return (
                            <div
                              key={pId}
                              className="p-3 rounded-xl bg-amber-950/25 border border-amber-400/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs sm:text-sm font-black text-white break-words">
                                    {prod.description}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-[10px] font-bold text-cyan-300">
                                    {prod.category || "Geral"}
                                  </span>
                                </div>
                                <div className="flex items-center gap-3 mt-1 text-[11px] font-mono">
                                  <span className="text-amber-300 font-black">
                                    Estoque Atual: {Number(prod.currentStock ?? 0)} un
                                  </span>
                                  <span className="text-slate-400">
                                    Mínimo: {Number(prod.minStock ?? 0)} un
                                  </span>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={Boolean(savingRestockId)}
                                  onClick={() => handleQuickRestock(prod, 10)}
                                  className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-mono font-bold text-emerald-300 cursor-pointer disabled:opacity-50"
                                  title="Somar +10 rápido"
                                >
                                  +10
                                </button>
                                <input
                                  type="number"
                                  min="1"
                                  value={restockQtyInputs[pId] ?? ""}
                                  onChange={(e) =>
                                    setRestockQtyInputs((prev) => ({
                                      ...prev,
                                      [pId]: e.target.value,
                                    }))
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleQuickRestock(prod);
                                    }
                                  }}
                                  placeholder="Qtd..."
                                  className="w-20 bg-slate-950 border border-amber-400/60 focus:border-emerald-400 rounded-lg px-2 py-1.5 text-center font-mono font-bold text-xs text-white outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={Boolean(savingRestockId)}
                                  onClick={() => handleQuickRestock(prod)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-50"
                                >
                                  {isSavingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Plus className="h-3.5 w-3.5" />
                                  )}
                                  <span>Repor Estoque</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-3 bg-slate-950/90 border-t border-slate-800 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setIsStockAlertModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer"
              >
                Fechar Painel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
