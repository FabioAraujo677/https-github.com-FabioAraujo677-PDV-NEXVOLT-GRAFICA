import React, { useState, useRef, useEffect, useMemo } from "react";
import { Ruler, Plus, Minus, Trash2, RotateCcw, Copy, Printer, Check, X, Calculator, Sparkles, Layers, Send, ShoppingCart, FileText, Download, CheckCircle2, Pencil, FolderOpen, BookmarkPlus, Save, Search, Eye, Calendar, User, Phone, CheckSquare, Edit3, CreditCard, Settings, Type, Move, Maximize2, Minimize2, LayoutGrid, Palette, Package, Square, Circle } from "lucide-react";
import { jsPDF } from "jspdf";
import {
  dbGetOrcamentos,
  dbSaveOrcamento,
  dbDeleteOrcamento,
  dbGetOrcamentoMateriais,
  dbSaveOrcamentoMaterial,
  dbDeleteOrcamentoMaterial,
  dbReplaceOrcamentoMateriais,
  dbMigrateLegacyOrcamentosFromBrowser,
  dbGetCatalogProducts,
  dbSaveCatalogProduct,
  isSuperDbConfigured,
  resolveCompanyId,
} from "../superdb";
import { CatalogProduct, CompanyProfile, User as AppUser } from "../types";
import { loadProductMetaMap, resolveProductSegment } from "../utils/productCategories";
import { setProductSegmentInCache } from "../utils/segmentStorage";
import {
  enqueueOfflineSync,
  isBrowserOnline,
  isLikelyNetworkError,
  loadOfflineMirror,
  saveOfflineMirror,
} from "../utils/offlineSyncQueue";
import {
  getPrinterFormatLabel,
  getSavedPrinterFormat,
  isThermalPrinterFormat,
  printThermalReceipt,
} from "../utils/thermalPrint";
import {
  convertSketchToWhiteBackgroundPng,
  drawSingleCopyBudgetPdf,
  savePdfDocument,
} from "../utils/receiptPdfHelper";

interface MaterialItem {
  id: string;
  name: string;
  pricePerM2: number;
}

interface CanvasTextItem {
  id: string;
  x: number; // normalized 0..1 center X
  y: number; // normalized 0..1 center Y
  text: string;
  color: string;
  fontSize: number; // CSS px (12..72)
}

const SKETCH_COLORS = [
  { hex: "#F59E0B", label: "Laranja / Dourado" },
  { hex: "#38BDF8", label: "Azul Ciano" },
] as const;

const parseShapeInputToMeters = (valStr: string, unit: "cm" | "m"): number => {
  const clean = String(valStr || "").trim();
  if (!clean) return 1.0;
  const hasCommaOrDot = clean.includes(",") || clean.includes(".");
  const num = parseFloat(clean.replace(",", "."));
  if (isNaN(num)) return 1.0;
  if (!hasCommaOrDot && num >= 10) {
    return num / 100;
  }
  if (unit === "cm") {
    return num / 100;
  }
  return num;
};

const snapTo5cm = (valMeters: number): number => {
  const raw = Math.max(0.05, valMeters);
  const snapped = Math.round(raw / 0.05) * 0.05;
  return Math.round(snapped * 100) / 100;
};

const formatLiveDragBadge = (wM: number, hM: number, type: "rect" | "circle"): string => {
  const w = snapTo5cm(wM);
  const h = snapTo5cm(hM);
  const wCm = Math.round(w * 100);
  const hCm = Math.round(h * 100);

  if (type === "circle") {
    if (w < 1.0) {
      return `Ø ${wCm} cm`;
    }
    const wStr = w.toFixed(2).replace(".", ",");
    return `Ø ${wStr}m (${wCm} cm)`;
  }

  // Rectangle: below 1m show whole cm (e.g. 80 cm × 50 cm), from 1m show both (e.g. 1,50m × 1,00m (150 × 100 cm))
  if (w < 1.0 && h < 1.0) {
    return `${wCm} cm × ${hCm} cm`;
  }

  const wStr = w.toFixed(2).replace(".", ",");
  const hStr = h.toFixed(2).replace(".", ",");
  return `${wStr}m × ${hStr}m (${wCm} × ${hCm} cm)`;
};

const formatShapeDimensionText = (meters: number): string => {
  const m = snapTo5cm(meters);
  const cm = Math.round(m * 100);
  if (m < 1.0) {
    return `${cm} cm`;
  }
  const mStr = m.toFixed(2).replace(".", ",");
  return `${mStr}m (${cm} cm)`;
};

interface BudgetItem {
  id: string;
  materialName: string;
  width?: number;
  height?: number;
  area?: number;
  pricePerM2?: number;
  ilhoses?: "Sim" | "Não";
  estrutura?: "Sim" | "Não";
  structureCost?: number;
  quantity: number;
  unitPrice?: number;
  unitCost?: number;
  itemTotal: number;
  isCustomText?: boolean;
  isInlineProduct?: boolean;
  fromCatalog?: boolean;
  dataUrl?: string;
}

interface InlineServiceLine {
  id: string;
  description: string;
  quantity: string;
  unitCost: string;
  unitPrice: string;
  fromCatalog?: boolean;
}

export interface SavedOrcamento {
  id: string;
  clientName: string;
  clientPhone?: string;
  notes?: string;
  createdAt: string;
  items: BudgetItem[];
  totalAmount: number;
  cardTotal?: number;
  installments?: number;
  downPayment?: number;
}

const DEFAULT_MATERIALS: MaterialItem[] = [
  { id: "banner", name: "Banner", pricePerM2: 80.00 },
  { id: "adesivo", name: "Adesivo", pricePerM2: 60.00 },
  { id: "lona", name: "Lona", pricePerM2: 90.00 },
];

interface OrcamentoViewProps {
  addToast: (msg: string, type?: "success" | "error" | "info") => void;
  onSendToSale: (
    totalAmount: number, 
    description: string,
    structuredData?: {
      clientName?: string;
      clientPhone?: string;
      items: Array<{
        description: string;
        quantity: string;
        unitValue: string;
        totalValue: number;
        unitCost?: string;
      }>;
      images: Array<{
        id: string;
        url: string;
      }>;
      downPayment?: number;
      remainingAmount?: number;
    }
  ) => void;
  onClose?: () => void;
  company?: CompanyProfile;
  catalogProducts?: CatalogProduct[];
  onCatalogProductAdded?: (product: CatalogProduct) => void;
  currentUser?: AppUser | null;
  adminUnlocked?: boolean;
  onRequestAdminUnlock?: (callback: () => void, message?: string) => void;
  userId?: string;
  initialOpenSavedList?: boolean;
  initialEditOrcamento?: SavedOrcamento | null;
  onInitialEditConsumed?: () => void;
  onOrcamentosCountChange?: (count: number) => void;
}

export function OrcamentoView({
  addToast,
  onSendToSale,
  onClose,
  company,
  catalogProducts = [],
  onCatalogProductAdded,
  currentUser,
  userId,
  initialOpenSavedList = false,
  initialEditOrcamento = null,
  onInitialEditConsumed,
  onOrcamentosCountChange,
}: OrcamentoViewProps) {
  const tenantRef = currentUser || userId;
  const companyScopeId =
    resolveCompanyId(currentUser) ||
    (typeof userId === "string" && userId.trim() ? userId.trim() : "") ||
    "";
  const tenantKey = `${currentUser?.id || ""}|${currentUser?.company_id || ""}|${currentUser?.owner_id || ""}|${userId || ""}`;
  // Individual panel expand / focus mode (ideal for tablet & mobile)
  const [expandedPanel, setExpandedPanel] = useState<null | "drawing" | "measures" | "items">(null);

  const handleSetExpandedPanel = (next: null | "drawing" | "measures" | "items") => {
    const canvas = canvasRef.current;
    if (hasDrawing && canvas && canvas.width > 0 && canvas.height > 0) {
      try {
        drawingHistory.current = canvas.toDataURL("image/png");
      } catch {}
    }
    setExpandedPanel(next);
  };

  // ESC key listener: first exits single-panel focus mode, then closes full screen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (expandedPanel !== null) {
          handleSetExpandedPanel(null);
        } else if (onClose) {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, expandedPanel]);

  // All materials loaded from SuperDB (fallback inicial: Banner, Adesivo, Lona)
  const [materials, setMaterials] = useState<MaterialItem[]>(DEFAULT_MATERIALS);
  const [materialsFromDb, setMaterialsFromDb] = useState(false);

  const [selectedMaterial, setSelectedMaterial] = useState<MaterialItem>(() => DEFAULT_MATERIALS[0]);
  
  // Dimensions & Price (m²)
  const [width, setWidth] = useState<string>("1.00");
  const [height, setHeight] = useState<string>("1.00");
  const [customPricePerM2, setCustomPricePerM2] = useState<string>(() => DEFAULT_MATERIALS[0].pricePerM2.toString());
  const [itemQuantity, setItemQuantity] = useState<string>("1");

  // Options
  const [ilhoses, setIlhoses] = useState<"Sim" | "Não">("Sim");
  const [estrutura, setEstrutura] = useState<"Sim" | "Não">("Não");
  const [structureCost, setStructureCost] = useState<string>("50.00");

  // Mode: "m2" or "avulso"
  const [calcMode, setCalcMode] = useState<"m2" | "avulso">("m2");

  // Avulso form state
  const [avulsoDesc, setAvulsoDesc] = useState<string>("");
  const [avulsoQty, setAvulsoQty] = useState<string>("1");
  const [avulsoUnitPrice, setAvulsoUnitPrice] = useState<string>("");
  const avulsoDescInputRef = useRef<HTMLInputElement | null>(null);

  // Budget Items List
  const [budgetItems, setBudgetItems] = useState<BudgetItem[]>([]);
  const [editingBudgetItemId, setEditingBudgetItemId] = useState<string | null>(null);
  const skipNextMaterialPriceResetRef = useRef(false);

  // Inline compact "Itens e Serviços Adicionados" inside Column 2
  const createEmptyInlineLine = (): InlineServiceLine => ({
    id: `inline-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    description: "",
    quantity: "1",
    unitCost: "",
    unitPrice: "",
  });

  const [inlineLines, setInlineLines] = useState<InlineServiceLine[]>([
    {
      id: "inline-initial-1",
      description: "",
      quantity: "1",
      unitCost: "",
      unitPrice: "",
    },
  ]);

  // Catalog Products synced from App / SuperDB table "produtos"
  const [dbCatalogProducts, setDbCatalogProducts] = useState<CatalogProduct[]>(() =>
    Array.isArray(catalogProducts) ? catalogProducts : []
  );

  useEffect(() => {
    if (Array.isArray(catalogProducts) && catalogProducts.length > 0) {
      setDbCatalogProducts((prev) => {
        const mergedMap = new Map<string, CatalogProduct>();
        [...catalogProducts, ...prev].forEach((p) => {
          if (p && p.description) {
            const key = String(p.id || p.description.trim().toLowerCase());
            if (!mergedMap.has(key)) mergedMap.set(key, p);
          }
        });
        const next = Array.from(mergedMap.values());
        if (
          next.length === prev.length &&
          next.every((item, idx) => {
            const p = prev[idx];
            return (
              p &&
              String(p.id || "") === String(item.id || "") &&
              p.description === item.description &&
              p.salePrice === item.salePrice &&
              p.costPrice === item.costPrice
            );
          })
        ) {
          return prev;
        }
        return next;
      });
    }
  }, [catalogProducts]);

  const loadCatalogProductsFromDb = async () => {
    if (!isSuperDbConfigured()) return;
    try {
      const targetId = companyScopeId || (currentUser?.id as string) || "";
      if (!targetId) return;
      const list = await dbGetCatalogProducts(targetId);
      if (Array.isArray(list)) {
        setDbCatalogProducts(list);
      }
    } catch {}
  };

  // Filtro Exclusivo da Gráfica: catálogo exclusivo do módulo Gráfica (sem Papelaria e sem Celular)
  const graficaCatalogProducts = useMemo(() => {
    const safeCatalog = Array.isArray(dbCatalogProducts) ? dbCatalogProducts : [];
    const metaMap = loadProductMetaMap(companyScopeId);
    return safeCatalog.filter(
      (p) =>
        !p.is_draft &&
        p.status !== "rascunho" &&
        resolveProductSegment(p, metaMap, companyScopeId) === "Gráfica"
    );
  }, [dbCatalogProducts, companyScopeId]);

  // Autocomplete para o campo "Descrição do produto/serviço..." das linhas de itens avulsos
  const [activeInlineDescId, setActiveInlineDescId] = useState<string | null>(null);
  const [inlineDescRect, setInlineDescRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const inlineDescInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const inlineDescDropdownRef = useRef<HTMLDivElement | null>(null);

  const updateInlineDescPosition = (id: string) => {
    const el = inlineDescInputRefs.current[id];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setInlineDescRect({
      top: rect.bottom + 4,
      left: Math.max(8, rect.left),
      width: Math.max(rect.width, 320),
    });
  };

  const activeInlineRow = useMemo(
    () => inlineLines.find((r) => r.id === activeInlineDescId) || null,
    [inlineLines, activeInlineDescId]
  );

  const inlineDescSuggestions = useMemo(() => {
    if (!activeInlineRow) return [];
    const q = (activeInlineRow.description || "").trim().toLowerCase();
    if (q.length < 1) return [];
    return graficaCatalogProducts
      .filter((p) => (p.description || "").toLowerCase().includes(q))
      .slice(0, 10);
  }, [activeInlineRow, graficaCatalogProducts]);

  const handleSelectInlineSuggestion = (lineId: string, prod: CatalogProduct) => {
    const unitSale = Number(prod.salePrice || 0);
    const unitCost = Number(prod.costPrice || 0);
    setInlineLines((prev) =>
      prev.map((row) =>
        row.id === lineId
          ? {
              ...row,
              description: prod.description || "",
              unitCost: String(unitCost),
              unitPrice: String(unitSale),
              fromCatalog: true,
            }
          : row
      )
    );
    setActiveInlineDescId(null);
    setInlineDescRect(null);
    addToast(
      `"${prod.description}" selecionado! Venda: R$ ${formatBRL(unitSale)} · Custo: R$ ${formatBRL(unitCost)}`,
      "success"
    );
  };

  // Autocomplete e busca ao digitar no seletor "+ Adicionar Produto Já Cadastrado"
  const [catalogSearchQuery, setCatalogSearchQuery] = useState("");
  const [isCatalogSearchOpen, setIsCatalogSearchOpen] = useState(false);
  const [catalogSearchRect, setCatalogSearchRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const catalogSearchInputRef = useRef<HTMLInputElement | null>(null);
  const catalogSearchDropdownRef = useRef<HTMLDivElement | null>(null);

  const updateCatalogSearchPosition = () => {
    const el = catalogSearchInputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setCatalogSearchRect({
      top: rect.bottom + 4,
      left: Math.max(8, rect.left),
      width: Math.max(rect.width, 320),
    });
  };

  const catalogSearchSuggestions = useMemo(() => {
    const q = catalogSearchQuery.trim().toLowerCase();
    if (!q) {
      return graficaCatalogProducts.slice(0, 15);
    }
    return graficaCatalogProducts
      .filter((p) => (p.description || "").toLowerCase().includes(q))
      .slice(0, 20);
  }, [catalogSearchQuery, graficaCatalogProducts]);

  const handleSelectCatalogSearchProduct = (prod: CatalogProduct) => {
    handleSelectCatalogProductForInline(prod.id);
    setCatalogSearchQuery("");
    setIsCatalogSearchOpen(false);
    setCatalogSearchRect(null);
  };

  // Autocomplete opcional para formulário Avulso puro (avulsoDesc)
  const [isAvulsoDescOpen, setIsAvulsoDescOpen] = useState(false);
  const [avulsoDescRect, setAvulsoDescRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const avulsoDropdownRef = useRef<HTMLDivElement | null>(null);

  const updateAvulsoDescPosition = () => {
    const el = avulsoDescInputRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setAvulsoDescRect({
      top: rect.bottom + 4,
      left: Math.max(8, rect.left),
      width: Math.max(rect.width, 300),
    });
  };

  const avulsoDescSuggestions = useMemo(() => {
    const q = avulsoDesc.trim().toLowerCase();
    if (q.length < 1) return [];
    return graficaCatalogProducts
      .filter((p) => (p.description || "").toLowerCase().includes(q))
      .slice(0, 10);
  }, [avulsoDesc, graficaCatalogProducts]);

  // Listener para fechar dropdowns ao clicar fora ou rolar
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      const target = e.target as Node;

      if (
        inlineDescDropdownRef.current &&
        !inlineDescDropdownRef.current.contains(target)
      ) {
        const currentInput = activeInlineDescId ? inlineDescInputRefs.current[activeInlineDescId] : null;
        if (!currentInput || !currentInput.contains(target)) {
          setActiveInlineDescId(null);
          setInlineDescRect(null);
        }
      }

      if (
        catalogSearchDropdownRef.current &&
        !catalogSearchDropdownRef.current.contains(target) &&
        catalogSearchInputRef.current &&
        !catalogSearchInputRef.current.contains(target)
      ) {
        setIsCatalogSearchOpen(false);
        setCatalogSearchRect(null);
      }

      if (
        avulsoDropdownRef.current &&
        !avulsoDropdownRef.current.contains(target) &&
        avulsoDescInputRef.current &&
        !avulsoDescInputRef.current.contains(target)
      ) {
        setIsAvulsoDescOpen(false);
        setAvulsoDescRect(null);
      }
    };

    const handleScrollOrResize = () => {
      if (activeInlineDescId) updateInlineDescPosition(activeInlineDescId);
      if (isCatalogSearchOpen) updateCatalogSearchPosition();
      if (isAvulsoDescOpen) updateAvulsoDescPosition();
    };

    document.addEventListener("mousedown", handleDocumentClick);
    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);

    return () => {
      document.removeEventListener("mousedown", handleDocumentClick);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
    };
  }, [activeInlineDescId, isCatalogSearchOpen, isAvulsoDescOpen]);

  // Saved Budgets synced directly with SuperDB SQL
  const [savedOrcamentos, setSavedOrcamentos] = useState<SavedOrcamento[]>([]);
  const [isLoadingOrcamentos, setIsLoadingOrcamentos] = useState(false);
  const [isSavingOrcamento, setIsSavingOrcamento] = useState(false);

  const loadOrcamentosFromDb = async (silent = true) => {
    setIsLoadingOrcamentos(true);
    try {
      if (!isBrowserOnline()) {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyScopeId);
        if (cached.length > 0) setSavedOrcamentos(cached);
        return;
      }
      const { data, error } = await dbGetOrcamentos(tenantRef);
      if (error) {
        if (isLikelyNetworkError(error)) {
          const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyScopeId);
          if (cached.length > 0) {
            setSavedOrcamentos(cached);
            return;
          }
        }
        if (!silent) addToast(`Erro ao carregar orçamentos do banco: ${error}`, "error");
        return;
      }
      const list = data as SavedOrcamento[];
      setSavedOrcamentos(list);
      saveOfflineMirror("orcamentos", companyScopeId, list);
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyScopeId);
        if (cached.length > 0) setSavedOrcamentos(cached);
      } else if (!silent) {
        addToast("Erro ao carregar orçamentos do banco.", "error");
      }
    } finally {
      setIsLoadingOrcamentos(false);
    }
  };

  const loadMaterialsFromDb = async (silent = true) => {
    const { data, error } = await dbGetOrcamentoMateriais(tenantRef);
    if (error) {
      if (!silent) addToast(`Erro ao carregar materiais do banco: ${error}`, "error");
      return;
    }
    if (data.length > 0) {
      setMaterials(data);
      setMaterialsFromDb(true);
      setSelectedMaterial((curr) => {
        const match = data.find((m) => m.id === curr.id || m.name === curr.name);
        const next = match || data[0];
        if (
          next &&
          curr &&
          next.id === curr.id &&
          next.name === curr.name &&
          next.pricePerM2 === curr.pricePerM2
        ) {
          return curr;
        }
        return next;
      });
    } else {
      setMaterials(DEFAULT_MATERIALS);
      setMaterialsFromDb(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const syncFromCloud = async () => {
      try {
        const { migratedOrcamentos, migratedMateriais } = await dbMigrateLegacyOrcamentosFromBrowser(tenantRef);
        if (!cancelled && (migratedOrcamentos > 0 || migratedMateriais > 0)) {
          addToast(
            `${migratedOrcamentos} orçamento(s) e ${migratedMateriais} material(is) antigos enviados para a nuvem.`,
            "success"
          );
        }
      } catch {}
      if (!cancelled) {
        await Promise.all([
          loadOrcamentosFromDb(true),
          loadMaterialsFromDb(true),
          loadCatalogProductsFromDb(),
        ]);
      }
    };
    syncFromCloud();

    const handleRemoteSync = () => {
      loadOrcamentosFromDb(true);
      loadMaterialsFromDb(true);
      loadCatalogProductsFromDb();
    };
    window.addEventListener("app_remote_sync", handleRemoteSync);
    window.addEventListener("products_updated", loadCatalogProductsFromDb);
    return () => {
      cancelled = true;
      window.removeEventListener("app_remote_sync", handleRemoteSync);
      window.removeEventListener("products_updated", loadCatalogProductsFromDb);
    };
  }, [tenantKey]);

  useEffect(() => {
    onOrcamentosCountChange?.(savedOrcamentos.length);
  }, [savedOrcamentos.length]);

  // Currently active/loaded budget client metadata
  const [activeBudgetClient, setActiveBudgetClient] = useState<{ id?: string; name: string; phone?: string } | null>(null);

  // Modal: Guardar Orçamento
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [saveClientName, setSaveClientName] = useState("");
  const [saveClientPhone, setSaveClientPhone] = useState("");
  const [saveNotes, setSaveNotes] = useState("");

  // Modal: Orçamentos Guardados
  const [isSavedListOpen, setIsSavedListOpen] = useState(Boolean(initialOpenSavedList));
  const [savedSearchTerm, setSavedSearchTerm] = useState("");
  const [viewingSavedOrcamento, setViewingSavedOrcamento] = useState<SavedOrcamento | null>(null);

  useEffect(() => {
    if (initialOpenSavedList) {
      setIsSavedListOpen(true);
      loadOrcamentosFromDb(true);
    }
  }, [initialOpenSavedList]);

  // Payment Options & Installment calculation
  const [customCardTotal, setCustomCardTotal] = useState<string>("");
  const [installments, setInstallments] = useState<number>(3);
  const [downPaymentInput, setDownPaymentInput] = useState<string>("");

  // PDF Header Configuration (Editable company info for PDF generation)
  interface PdfHeaderConfig {
    companyName: string;
    phone: string;
    whatsapp: string;
    address: string;
    cnpj: string;
    validity: string;
  }

  const PDF_CONFIG_KEY = "NUCLEO_ORCAMENTO_PDF_HEADER_CONFIG";

  const [pdfConfig, setPdfConfig] = useState<PdfHeaderConfig>(() => {
    try {
      const saved = localStorage.getItem(PDF_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object") return parsed;
      }
    } catch (e) {}

    const fullAddr = company
      ? [company.address, company.number, company.neighborhood, company.city && company.state ? `${company.city}/${company.state}` : company.city]
          .filter(Boolean)
          .join(", ")
      : "Av. Principal, 1000 - Centro";

    return {
      companyName: company?.tradingName || "GRÁFICA TOP PRINT",
      phone: company?.phone || "(11) 3333-4444",
      whatsapp: company?.phone || "(11) 99999-8888",
      address: fullAddr || "São Paulo - SP",
      cnpj: company?.cnpjCpf || "12.345.678/0001-90",
      validity: "15 dias",
    };
  });

  const [isPdfConfigOpen, setIsPdfConfigOpen] = useState(false);
  const [editPdfConfig, setEditPdfConfig] = useState<PdfHeaderConfig>(pdfConfig);

  const savePdfConfig = (newConfig: PdfHeaderConfig) => {
    setPdfConfig(newConfig);
    try {
      localStorage.setItem(PDF_CONFIG_KEY, JSON.stringify(newConfig));
    } catch (e) {}
    addToast("Configurações do cabeçalho do PDF salvas!", "success");
    setIsPdfConfigOpen(false);
  };

  // New Material Modal
  const [isNewMaterialOpen, setIsNewMaterialOpen] = useState(false);
  const [newMatName, setNewMatName] = useState("");
  const [newMatPrice, setNewMatPrice] = useState("");

  // Edit Material Modal
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);
  const [editMatName, setEditMatName] = useState("");
  const [editMatPrice, setEditMatPrice] = useState("");

  // Canvas Drawing, Colors, Text Tool & Responsive state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const drawingHistory = useRef<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [sketchTool, setSketchTool] = useState<"draw" | "text" | "rect" | "circle">("draw");
  const [shapeDrag, setShapeDrag] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    type: "rect" | "circle";
  } | null>(null);
  const [shapeConfirmModal, setShapeConfirmModal] = useState<{
    type: "rect" | "circle";
    widthVal: string;
    heightVal: string;
    unit: "cm" | "m";
    startX: number;
    startY: number;
    endX: number;
    endY: number;
  } | null>(null);
  const [strokeColor, setStrokeColor] = useState<string>(SKETCH_COLORS[0].hex);
  const [textItems, setTextItems] = useState<CanvasTextItem[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const textInteractionRef = useRef<
    | {
        mode: "drag";
        id: string;
        startClientX: number;
        startClientY: number;
        startX: number;
        startY: number;
        moved: boolean;
      }
    | {
        mode: "resize";
        id: string;
        corner: "nw" | "ne" | "sw" | "se";
        startClientX: number;
        startClientY: number;
        startFontSize: number;
      }
    | null
  >(null);

  const hasSketchContent = hasDrawing || textItems.some((t) => t.text.trim().length > 0);

  const commitAndDeselectText = () => {
    setTextItems((prev) => prev.filter((item) => item.text.trim().length > 0));
    setSelectedTextId(null);
    setEditingTextId(null);
  };

  const handleSelectSketchColor = (hex: string) => {
    setStrokeColor(hex);
    if (selectedTextId) {
      setTextItems((prev) =>
        prev.map((item) => (item.id === selectedTextId ? { ...item, color: hex } : item))
      );
    }
  };

  const handleCreateTextItem = (normX?: number, normY?: number) => {
    const offset = (textItems.length % 4) * 0.04;
    const x = normX !== undefined ? Math.min(0.92, Math.max(0.08, normX)) : Math.min(0.8, 0.5 + offset);
    const y = normY !== undefined ? Math.min(0.9, Math.max(0.12, normY)) : Math.min(0.8, 0.5 + offset);
    const newId = `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: CanvasTextItem = {
      id: newId,
      x,
      y,
      text: "",
      color: strokeColor,
      fontSize: 20,
    };
    setTextItems((prev) => [...prev.filter((item) => item.text.trim().length > 0), newItem]);
    setSelectedTextId(newId);
    setEditingTextId(newId);
    setSketchTool("text");
  };

  const handleAdjustTextSize = (id: string, delta: number) => {
    setTextItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, fontSize: Math.max(12, Math.min(72, Math.round(item.fontSize + delta))) }
          : item
      )
    );
  };

  const handleDeleteTextItem = (id: string) => {
    setTextItems((prev) => prev.filter((item) => item.id !== id));
    if (selectedTextId === id) setSelectedTextId(null);
    if (editingTextId === id) setEditingTextId(null);
  };

  const handleTextPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    item: CanvasTextItem,
    mode: "drag" | "resize",
    corner: "nw" | "ne" | "sw" | "se" = "se"
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedTextId(item.id);
    setStrokeColor(item.color);
    if (mode === "drag") {
      textInteractionRef.current = {
        mode: "drag",
        id: item.id,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startX: item.x,
        startY: item.y,
        moved: false,
      };
    } else {
      textInteractionRef.current = {
        mode: "resize",
        id: item.id,
        corner,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startFontSize: item.fontSize,
      };
    }
  };

  const handleTextPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const state = textInteractionRef.current;
    const container = canvasContainerRef.current;
    if (!state || !container) return;
    e.stopPropagation();

    const rect = container.getBoundingClientRect();
    const dx = e.clientX - state.startClientX;
    const dy = e.clientY - state.startClientY;

    if (state.mode === "drag") {
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        state.moved = true;
      }
      const nextX = Math.min(0.95, Math.max(0.05, state.startX + dx / (rect.width || 1)));
      const nextY = Math.min(0.94, Math.max(0.08, state.startY + dy / (rect.height || 1)));
      setTextItems((prev) =>
        prev.map((item) => (item.id === state.id ? { ...item, x: nextX, y: nextY } : item))
      );
    } else {
      const signX = state.corner === "ne" || state.corner === "se" ? 1 : -1;
      const signY = state.corner === "sw" || state.corner === "se" ? 1 : -1;
      const delta = (dx * signX + dy * signY) * 0.22;
      const nextSize = Math.max(12, Math.min(72, Math.round(state.startFontSize + delta)));
      setTextItems((prev) =>
        prev.map((item) => (item.id === state.id ? { ...item, fontSize: nextSize } : item))
      );
    }
  };

  const handleTextPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const state = textInteractionRef.current;
    if (!state) return;
    e.stopPropagation();
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}
    textInteractionRef.current = null;
  };

  // Exporta canvas com traços + textos renderizados juntos em uma única imagem PNG
  const exportCompositeSketch = (): string | undefined => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const validTexts = textItems.filter((t) => t.text.trim().length > 0);
    if (!hasDrawing && validTexts.length === 0) return undefined;

    if (validTexts.length === 0) {
      return canvas.toDataURL("image/png");
    }

    const offscreen = document.createElement("canvas");
    offscreen.width = canvas.width;
    offscreen.height = canvas.height;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return canvas.toDataURL("image/png");

    ctx.drawImage(canvas, 0, 0);

    const container = canvasContainerRef.current;
    const scaleX = canvas.width / (container?.clientWidth || canvas.width || 1);
    const scaleY = canvas.height / (container?.clientHeight || canvas.height || 1);
    const fontScale = (scaleX + scaleY) / 2;

    validTexts.forEach((item) => {
      const scaledFont = Math.max(10, Math.round(item.fontSize * fontScale));
      const lines = item.text.split("\n");
      const lineHeight = scaledFont * 1.2;
      const centerX = item.x * canvas.width;
      const centerY = item.y * canvas.height;
      const startY = centerY - ((lines.length - 1) * lineHeight) / 2;

      ctx.save();
      ctx.font = `700 ${scaledFont}px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      ctx.fillStyle = item.color;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1;

      lines.forEach((line, idx) => {
        ctx.fillText(line, centerX, startY + idx * lineHeight);
      });
      ctx.restore();
    });

    return offscreen.toDataURL("image/png");
  };

  useEffect(() => {
    if (skipNextMaterialPriceResetRef.current) {
      skipNextMaterialPriceResetRef.current = false;
      return;
    }
    setCustomPricePerM2(selectedMaterial.pricePerM2.toString());
  }, [selectedMaterial]);

  // Redraw canvas background pattern and restore previous drawing
  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Draw dark neon blueprint grid
    ctx.fillStyle = "#060d1f";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#122344";
    ctx.lineWidth = 1;
    const gridSize = 22;
    for (let x = 0; x < canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }
    for (let y = 0; y < canvas.height; y += gridSize) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      ctx.stroke();
    }

    // Restore drawing image if present
    if (drawingHistory.current) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = drawingHistory.current;
    }
  };

  const clearCanvas = () => {
    drawingHistory.current = null;
    setHasDrawing(false);
    setTextItems([]);
    setSelectedTextId(null);
    setEditingTextId(null);
    redrawCanvas();
  };

  // Responsive Canvas resizing observer (preserves sketch when expanding/restoring panels)
  useEffect(() => {
    const updateSize = () => {
      const container = canvasContainerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const newWidth = container.clientWidth;
      const newHeight = container.clientHeight;

      if (newWidth > 0 && newHeight > 0 && (canvas.width !== newWidth || canvas.height !== newHeight)) {
        if (hasDrawing && canvas.width > 0 && canvas.height > 0) {
          try {
            drawingHistory.current = canvas.toDataURL("image/png");
          } catch (e) {}
        }
        canvas.width = newWidth;
        canvas.height = newHeight;
        redrawCanvas();
      }
    };

    updateSize();
    const rafId = window.requestAnimationFrame(updateSize);
    const settleTimer = window.setTimeout(updateSize, 90);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && canvasContainerRef.current) {
      observer = new ResizeObserver(() => {
        updateSize();
      });
      observer.observe(canvasContainerRef.current);
    }

    window.addEventListener("resize", updateSize);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      window.removeEventListener("resize", updateSize);
      if (observer) observer.disconnect();
    };
  }, [hasDrawing, expandedPanel]);

  // Scaled coordinates for 100% precision with finger or mouse
  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / (rect.width || 1);
    const scaleY = canvas.height / (rect.height || 1);
    const clientX = "touches" in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (selectedTextId || editingTextId) {
      commitAndDeselectText();
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (sketchTool === "text") {
      const rect = canvas.getBoundingClientRect();
      const clientX = "touches" in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
      const clientY = "touches" in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
      const normX = (clientX - rect.left) / (rect.width || 1);
      const normY = (clientY - rect.top) / (rect.height || 1);
      handleCreateTextItem(normX, normY);
      return;
    }
    const { x, y } = getCoordinates(e);
    if (sketchTool === "rect" || sketchTool === "circle") {
      setIsDrawing(true);
      setHasDrawing(true);
      setShapeDrag({ startX: x, startY: y, currentX: x, currentY: y, type: sketchTool });
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    setIsDrawing(true);
    setHasDrawing(true);
  };

  const draw = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoordinates(e);

    if (shapeDrag) {
      setShapeDrag({ ...shapeDrag, currentX: x, currentY: y });
      redrawCanvas();
      ctx.save();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([4, 4]);
      const sX = shapeDrag.startX;
      const sY = shapeDrag.startY;
      const wPx = x - sX;
      const hPx = y - sY;
      const absWPx = Math.abs(wPx);
      const absHPx = Math.abs(hPx);

      const rawW = Math.max(0.05, absWPx / 100);
      const rawH = Math.max(0.05, absHPx / 100);
      const snappedW = snapTo5cm(rawW);
      const snappedH = shapeDrag.type === "circle" ? snappedW : snapTo5cm(rawH);

      if (shapeDrag.type === "rect") {
        ctx.strokeRect(sX, sY, wPx, hPx);
      } else {
        const radiusX = absWPx / 2;
        const radiusY = absHPx / 2;
        const centerX = sX + wPx / 2;
        const centerY = sY + hPx / 2;
        ctx.beginPath();
        ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
        ctx.stroke();
      }

      // Etiqueta de medida em tempo real durante o arraste (renderizada diretamente no Canvas)
      const badgeText = formatLiveDragBadge(snappedW, snappedH, shapeDrag.type);
      ctx.setLineDash([]);
      ctx.font = "bold 11px monospace, sans-serif";
      const textMetrics = ctx.measureText(badgeText);
      const badgeW = textMetrics.width + 18;
      const badgeH = 24;
      const badgeX = Math.max(8, Math.min(x - badgeW / 2, canvas.width - badgeW - 8));
      const badgeY = Math.max(26, y - 14);

      ctx.fillStyle = "rgba(6, 13, 31, 0.95)";
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(badgeX, badgeY - badgeH + 6, badgeW, badgeH, 12);
      } else {
        ctx.rect(badgeX, badgeY - badgeH + 6, badgeW, badgeH);
      }
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = strokeColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badgeText, badgeX + badgeW / 2, badgeY - badgeH / 2 + 6);

      ctx.restore();
      return;
    }

    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    if (isDrawing) {
      if (shapeDrag) {
        const sX = shapeDrag.startX;
        const sY = shapeDrag.startY;
        const eX = shapeDrag.currentX;
        const eY = shapeDrag.currentY;
        const wPx = Math.abs(eX - sX);
        const hPx = Math.abs(eY - sY);
        redrawCanvas();
        setIsDrawing(false);
        setShapeDrag(null);

        if (wPx > 8 && hPx > 8) {
          const rawW = Math.max(0.05, wPx / 100);
          const rawH = Math.max(0.05, hPx / 100);
          const snappedW = snapTo5cm(rawW);
          const snappedH = shapeDrag.type === "circle" ? snappedW : snapTo5cm(rawH);

          const isUnder1m = snappedW < 1.0 && snappedH < 1.0;

          setShapeConfirmModal({
            type: shapeDrag.type,
            widthVal: isUnder1m ? String(Math.round(snappedW * 100)) : snappedW.toFixed(2),
            heightVal: isUnder1m
              ? String(Math.round(snappedH * 100))
              : (shapeDrag.type === "circle" ? snappedW.toFixed(2) : snappedH.toFixed(2)),
            unit: isUnder1m ? "cm" : "m",
            startX: Math.min(sX, eX),
            startY: Math.min(sY, eY),
            endX: Math.max(sX, eX),
            endY: Math.max(sY, eY),
          });
        }
        return;
      }

      setIsDrawing(false);
      const canvas = canvasRef.current;
      if (canvas) {
        try {
          drawingHistory.current = canvas.toDataURL("image/png");
        } catch (e) {}
      }
    }
  };

  const handleConfirmShape = () => {
    if (!shapeConfirmModal) return;
    const modal = shapeConfirmModal;
    const wM = parseShapeInputToMeters(modal.widthVal, modal.unit);
    const hM = modal.type === "circle" ? wM : parseShapeInputToMeters(modal.heightVal, modal.unit);

    setWidth(wM.toFixed(2));
    setHeight(hM.toFixed(2));

    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.save();
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 3;
        ctx.fillStyle = strokeColor;
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";

        const xMin = modal.startX;
        const yMin = modal.startY;
        const wPx = modal.endX - modal.startX;
        const hPx = modal.endY - modal.startY;

        if (modal.type === "rect") {
          ctx.strokeRect(xMin, yMin, wPx, hPx);
          const wText = formatShapeDimensionText(wM);
          const hText = formatShapeDimensionText(hM);
          ctx.fillText(`Largura: ${wText}`, xMin + wPx / 2, yMin - 8);
          ctx.save();
          ctx.translate(xMin - 14, yMin + hPx / 2);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(`Altura: ${hText}`, 0, 0);
          ctx.restore();
        } else {
          const radiusX = Math.abs(wPx) / 2;
          const radiusY = Math.abs(hPx) / 2;
          const centerX = xMin + wPx / 2;
          const centerY = yMin + hPx / 2;
          ctx.beginPath();
          ctx.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, 2 * Math.PI);
          ctx.stroke();
          const dText = formatShapeDimensionText(wM);
          ctx.fillText(`Ø ${dText}`, centerX, centerY + 4);
        }
        ctx.restore();

        try {
          drawingHistory.current = canvas.toDataURL("image/png");
        } catch (e) {}
      }
    }

    setShapeConfirmModal(null);
  };

  // Calculations for m² mode
  const wNum = parseFloat(width) || 0;
  const hNum = parseFloat(height) || 0;
  const priceM2Num = parseFloat(customPricePerM2) || 0;
  const qtyNum = parseInt(itemQuantity) || 1;
  const area = wNum * hNum;
  const itemSubtotal = area * priceM2Num;
  const structNum = estrutura === "Sim" ? (parseFloat(structureCost) || 0) : 0;
  const totalItemPrice = (itemSubtotal + structNum) * Math.max(1, qtyNum);

  // Compute pending valid items from the compact inline block ("Itens e Serviços Adicionados")
  const pendingInlineBudgetItems: BudgetItem[] = inlineLines
    .map((row) => {
      const desc = (row.description || "").trim();
      const qty = Math.max(1, parseInt(row.quantity) || 1);
      const uPrice = Math.max(0, parseFloat(String(row.unitPrice || "").replace(",", ".")) || 0);
      const uCost = Math.max(0, parseFloat(String(row.unitCost || "").replace(",", ".")) || 0);
      if (!desc || uPrice <= 0) return null;
      return {
        id: `inline-${row.id}`,
        materialName: desc,
        quantity: qty,
        unitPrice: uPrice,
        unitCost: uCost,
        itemTotal: Number((qty * uPrice).toFixed(2)),
        isCustomText: true,
        isInlineProduct: true,
        fromCatalog: Boolean(row.fromCatalog),
      } as BudgetItem;
    })
    .filter((item): item is BudgetItem => Boolean(item));

  const inlineSubtotal = Number(
    pendingInlineBudgetItems.reduce((sum, item) => sum + item.itemTotal, 0).toFixed(2)
  );

  // Unified items list combining already added items + active valid inline lines
  const effectiveBudgetItems: BudgetItem[] = [...budgetItems, ...pendingInlineBudgetItems];

  const handleAddInlineLine = () => {
    setInlineLines((prev) => [...prev, createEmptyInlineLine()]);
  };

  const handleUpdateInlineLine = (
    id: string,
    field: "description" | "quantity" | "unitCost" | "unitPrice",
    value: string
  ) => {
    setInlineLines((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              [field]: value,
              ...(field === "description" ? { fromCatalog: false } : {}),
            }
          : row
      )
    );
  };

  const handleRemoveInlineLine = (id: string) => {
    setInlineLines((prev) => {
      const filtered = prev.filter((row) => row.id !== id);
      return filtered.length > 0 ? filtered : [createEmptyInlineLine()];
    });
  };

  const handleSelectCatalogProductForInline = (productId: string) => {
    if (!productId) return;
    const prod =
      graficaCatalogProducts.find((p) => String(p.id) === String(productId)) ||
      dbCatalogProducts.find((p) => String(p.id) === String(productId));
    if (!prod) return;

    const newRow: InlineServiceLine = {
      id: `inline-cat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      description: prod.description || "",
      quantity: "1",
      unitCost: String(Number(prod.costPrice || 0)),
      unitPrice: String(Number(prod.salePrice || 0)),
      fromCatalog: true,
    };

    setInlineLines((prev) => {
      const emptyIdx = prev.findIndex(
        (r) => !r.description.trim() && (!r.unitPrice || parseFloat(r.unitPrice) === 0)
      );
      if (emptyIdx >= 0) {
        const next = [...prev];
        next[emptyIdx] = newRow;
        return next;
      }
      return [...prev, newRow];
    });
    addToast(`Produto "${prod.description}" adicionado nas linhas!`, "success");
  };

  const handlePushInlineLinesOnly = () => {
    if (pendingInlineBudgetItems.length === 0) {
      addToast("Preencha ao menos 1 linha com Descrição e Preço de Venda válido.", "info");
      return;
    }
    const dataUrl = hasSketchContent ? exportCompositeSketch() : undefined;
    const stamped = pendingInlineBudgetItems.map((it, idx) => ({
      ...it,
      id: `inline-added-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
      ...(idx === 0 && dataUrl ? { dataUrl } : {}),
    }));
    setBudgetItems((prev) => [...prev, ...stamped]);
    setInlineLines([createEmptyInlineLine()]);
    if (dataUrl) clearCanvas();
    addToast(`${stamped.length} item(ns) lançado(s) no orçamento!`, "success");
  };

  // Auto-register any new inline/custom items into SuperDB table "produtos" with initial stock 10
  const autoRegisterNewInlineProducts = async (itemsList: BudgetItem[]) => {
    if (!Array.isArray(itemsList) || itemsList.length === 0) return;

    const existingNames = new Set(
      dbCatalogProducts
        .map((p) => String(p.description || "").trim().toLowerCase())
        .filter(Boolean)
    );

    const newProductsCreated: CatalogProduct[] = [];
    const targetCompanyScope =
      companyScopeId || (currentUser?.id as string) || "";

    for (const item of itemsList) {
      if (!(item.isInlineProduct || item.isCustomText)) continue;
      const rawName = String(item.materialName || "").trim();
      if (!rawName) continue;
      const normalized = rawName.toLowerCase();
      if (existingNames.has(normalized)) continue;
      existingNames.add(normalized);

      const unitSale = Number(
        (item.unitPrice ?? (item.itemTotal / Math.max(1, Number(item.quantity) || 1))) || 0
      );
      const unitCost = Number(item.unitCost || 0);

      const newProd: CatalogProduct = {
        id: `prod-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`,
        description: rawName,
        costPrice: Number(unitCost.toFixed(2)),
        salePrice: Number(unitSale.toFixed(2)),
        profit: Number((unitSale - unitCost).toFixed(2)),
        minStock: 2,
        currentStock: 10,
        status: "ativo",
        is_draft: false,
        segmento: "Gráfica",
        segment: "Gráfica",
      };

      if (isSuperDbConfigured() && targetCompanyScope) {
        try {
          setProductSegmentInCache(targetCompanyScope, newProd.id, "Gráfica");
          await dbSaveCatalogProduct(newProd, targetCompanyScope);
        } catch (err) {
          console.error(`Erro ao auto-cadastrar "${rawName}" em produtos:`, err);
        }
      }
      newProductsCreated.push(newProd);
      onCatalogProductAdded?.(newProd);
    }

    if (newProductsCreated.length > 0) {
      setDbCatalogProducts((prev) => {
        const next = [...newProductsCreated, ...prev];
        if (targetCompanyScope) {
          try {
            localStorage.setItem(`NUCLEO_PRODUCTS_${targetCompanyScope}`, JSON.stringify(next));
            localStorage.removeItem("NUCLEO_PRODUCTS");
          } catch {}
        }
        return next;
      });
      window.dispatchEvent(new CustomEvent("products_updated"));
      addToast(
        `${newProductsCreated.length} novo(s) produto(s) salvo(s) automaticamente em "Produtos" (estoque inicial: 10)!`,
        "success"
      );
    }
  };

  // Adicionar ou atualizar item ao Orçamento (m² + linhas inline caso preenchidas)
  const handleAddBudgetItem = () => {
    if (wNum <= 0 || hNum <= 0) {
      addToast("Informe largura e altura válidas.", "error");
      return;
    }
    const dataUrl = exportCompositeSketch();

    // Edição de item existente
    if (editingBudgetItemId) {
      const targetId = editingBudgetItemId;
      const isInBudget = budgetItems.some((it) => it.id === targetId);
      if (isInBudget) {
        setBudgetItems((prev) =>
          prev.map((it) =>
            it.id === targetId
              ? {
                  ...it,
                  materialName: selectedMaterial.name,
                  width: wNum,
                  height: hNum,
                  area,
                  pricePerM2: priceM2Num,
                  ilhoses,
                  estrutura,
                  structureCost: structNum,
                  quantity: Math.max(1, qtyNum),
                  itemTotal: totalItemPrice,
                  isCustomText: false,
                  unitPrice: undefined,
                  dataUrl,
                }
              : it
          )
        );
      } else if (targetId.startsWith("inline-")) {
        const rawInlineId = targetId.replace(/^inline-/, "");
        const origInline = inlineLines.find((r) => r.id === rawInlineId);
        const origCost = origInline ? parseFloat(String(origInline.unitCost || "").replace(",", ".")) || 0 : 0;
        const updatedItem: BudgetItem = {
          id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          materialName: selectedMaterial.name,
          width: wNum,
          height: hNum,
          area,
          pricePerM2: priceM2Num,
          ilhoses,
          estrutura,
          structureCost: structNum,
          quantity: Math.max(1, qtyNum),
          unitCost: origCost,
          itemTotal: totalItemPrice,
          isCustomText: false,
          dataUrl,
        };
        setBudgetItems((prev) => [...prev, updatedItem]);
        handleRemoveInlineLine(rawInlineId);
      }

      setEditingBudgetItemId(null);
      addToast("Item atualizado com sucesso!", "success");
      clearCanvas();
      setWidth("1.00");
      setHeight("1.00");
      setItemQuantity("1");
      setEstrutura("Não");
      return;
    }

    const newItem: BudgetItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      materialName: selectedMaterial.name,
      width: wNum,
      height: hNum,
      area,
      pricePerM2: priceM2Num,
      ilhoses,
      estrutura,
      structureCost: structNum,
      quantity: Math.max(1, qtyNum),
      unitCost: 0,
      itemTotal: totalItemPrice,
      isCustomText: false,
      dataUrl,
    };

    const stampedInline = pendingInlineBudgetItems.map((it, idx) => ({
      ...it,
      id: `inline-added-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
    }));

    setBudgetItems((prev) => [...prev, newItem, ...stampedInline]);
    if (stampedInline.length > 0) {
      setInlineLines([createEmptyInlineLine()]);
      addToast(
        `Item (${newItem.materialName}) + ${stampedInline.length} item(ns) adicionado(s) ao orçamento!`,
        "success"
      );
    } else {
      addToast(`Item (${newItem.materialName}) adicionado ao orçamento!`, "success");
    }

    // Limpar campos e canvas para o próximo item
    clearCanvas();
    setWidth("1.00");
    setHeight("1.00");
    setItemQuantity("1");
    setEstrutura("Não");
  };

  // Adicionar ou atualizar Item Avulso
  const handleAddAvulsoItem = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!avulsoDesc.trim() || !avulsoUnitPrice.trim()) {
      addToast("Preencha a descrição e o valor unitário do item avulso.", "error");
      return;
    }
    const unitPrice = parseFloat(String(avulsoUnitPrice).replace(",", ".")) || 0;
    const qty = Math.max(1, parseInt(avulsoQty) || 1);
    if (unitPrice <= 0) {
      addToast("Informe um valor unitário válido.", "error");
      return;
    }

    const dataUrl = exportCompositeSketch();

    // Edição de item existente
    if (editingBudgetItemId) {
      const targetId = editingBudgetItemId;
      const isInBudget = budgetItems.some((it) => it.id === targetId);
      if (isInBudget) {
        setBudgetItems((prev) =>
          prev.map((it) =>
            it.id === targetId
              ? {
                  ...it,
                  materialName: avulsoDesc.trim(),
                  quantity: qty,
                  unitPrice,
                  itemTotal: Number((unitPrice * qty).toFixed(2)),
                  isCustomText: true,
                  width: undefined,
                  height: undefined,
                  area: undefined,
                  pricePerM2: undefined,
                  ilhoses: undefined,
                  estrutura: undefined,
                  structureCost: undefined,
                  dataUrl,
                }
              : it
          )
        );
      } else if (targetId.startsWith("inline-")) {
        const rawInlineId = targetId.replace(/^inline-/, "");
        if (dataUrl) {
          const origInline = inlineLines.find((r) => r.id === rawInlineId);
          const origCost = origInline ? parseFloat(String(origInline.unitCost || "").replace(",", ".")) || 0 : 0;
          const promoted: BudgetItem = {
            id: `avulso-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
            materialName: avulsoDesc.trim(),
            quantity: qty,
            unitPrice,
            unitCost: origCost,
            itemTotal: Number((unitPrice * qty).toFixed(2)),
            isCustomText: true,
            dataUrl,
          };
          setBudgetItems((prev) => [...prev, promoted]);
          handleRemoveInlineLine(rawInlineId);
        } else {
          setInlineLines((prev) =>
            prev.map((row) =>
              row.id === rawInlineId
                ? {
                    ...row,
                    description: avulsoDesc.trim(),
                    quantity: String(qty),
                    unitPrice: unitPrice.toString(),
                  }
                : row
            )
          );
        }
      }

      setEditingBudgetItemId(null);
      addToast("Item atualizado com sucesso!", "success");
      setAvulsoDesc("");
      setAvulsoQty("1");
      setAvulsoUnitPrice("");
      clearCanvas();
      return;
    }

    const newItem: BudgetItem = {
      id: `avulso-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      materialName: avulsoDesc.trim(),
      quantity: qty,
      unitPrice,
      itemTotal: unitPrice * qty,
      isCustomText: true,
      dataUrl,
    };

    setBudgetItems(prev => [...prev, newItem]);
    addToast(`Item avulso "${newItem.materialName}" adicionado!`, "success");

    setAvulsoDesc("");
    setAvulsoQty("1");
    setAvulsoUnitPrice("");
    clearCanvas();
  };

  // Carrega os dados de um item da lista de volta nos campos de cálculo e canvas para edição
  const handleEditBudgetItem = (item: BudgetItem) => {
    setEditingBudgetItemId(item.id);
    if (expandedPanel === "items") {
      setExpandedPanel(null);
    }

    if (item.isCustomText) {
      setCalcMode("avulso");
      setAvulsoDesc(item.materialName || "");
      setAvulsoQty(String(Math.max(1, Number(item.quantity) || 1)));
      const fallbackUnit =
        item.unitPrice !== undefined && Number(item.unitPrice) > 0
          ? Number(item.unitPrice)
          : Number(item.itemTotal || 0) / Math.max(1, Number(item.quantity) || 1);
      setAvulsoUnitPrice(fallbackUnit > 0 ? fallbackUnit.toFixed(2) : "");
    } else {
      setCalcMode("m2");
      const matchedMat = materials.find(
        (m) => m.name.trim().toLowerCase() === (item.materialName || "").trim().toLowerCase()
      );
      const nextPricePerM2 =
        item.pricePerM2 !== undefined && Number(item.pricePerM2) >= 0
          ? Number(item.pricePerM2)
          : matchedMat?.pricePerM2 ?? 0;

      if (matchedMat) {
        if (matchedMat.id !== selectedMaterial.id) {
          skipNextMaterialPriceResetRef.current = true;
          setSelectedMaterial(matchedMat);
        }
      } else {
        skipNextMaterialPriceResetRef.current = true;
        setSelectedMaterial({
          id: `edit-${item.id}`,
          name: item.materialName || "Material",
          pricePerM2: nextPricePerM2,
        });
      }

      setCustomPricePerM2(String(nextPricePerM2));
      setWidth((Number(item.width) || 1).toFixed(2));
      setHeight((Number(item.height) || 1).toFixed(2));
      setItemQuantity(String(Math.max(1, Number(item.quantity) || 1)));
      setIlhoses(item.ilhoses === "Não" ? "Não" : "Sim");
      setEstrutura(item.estrutura === "Sim" ? "Sim" : "Não");
      setStructureCost((Number(item.structureCost) || 50).toFixed(2));
    }

    // Restaura esboço salvo (se houver) no canvas
    setTextItems([]);
    setSelectedTextId(null);
    setEditingTextId(null);
    if (item.dataUrl && item.dataUrl.trim().startsWith("data:image/")) {
      drawingHistory.current = item.dataUrl.trim();
      setHasDrawing(true);
      redrawCanvas();
    } else {
      drawingHistory.current = null;
      setHasDrawing(false);
      redrawCanvas();
    }

    addToast(`Editando "${item.materialName}". Altere os dados e clique em "Salvar Alterações".`, "info");
  };

  const handleCancelEditBudgetItem = () => {
    setEditingBudgetItemId(null);
    clearCanvas();
    setWidth("1.00");
    setHeight("1.00");
    setItemQuantity("1");
    setEstrutura("Não");
    setAvulsoDesc("");
    setAvulsoQty("1");
    setAvulsoUnitPrice("");
  };

  const handleRemoveBudgetItem = (id: string) => {
    if (editingBudgetItemId === id) {
      setEditingBudgetItemId(null);
    }
    if (id.startsWith("inline-") && !id.startsWith("inline-added-")) {
      handleRemoveInlineLine(id.replace(/^inline-/, ""));
      addToast("Item removido do orçamento.", "info");
      return;
    }
    setBudgetItems(prev => prev.filter(item => item.id !== id));
    addToast("Item removido do orçamento.", "info");
  };

  const formatBRL = (val: number) =>
    (Number.isFinite(val) ? val : 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  // Soma Total
  const grandTotal = effectiveBudgetItems.reduce((acc, curr) => acc + curr.itemTotal, 0);
  const parsedDownPaymentRaw = parseFloat(String(downPaymentInput || "").replace(",", "."));
  const downPaymentValue =
    Number.isFinite(parsedDownPaymentRaw) && parsedDownPaymentRaw > 0
      ? parsedDownPaymentRaw
      : 0;
  const remainingCash = Math.max(0, grandTotal - downPaymentValue);
  
  // VALOR P/ CARTÃO: Independente do sinal, divide exatamente o valor digitado (ou 0 se vazio)
  const hasUserEnteredCard = parseFloat(customCardTotal) > 0;
  const typedCardTotal = hasUserEnteredCard ? parseFloat(customCardTotal) : 0;
  const effectiveCardBase = typedCardTotal;
  const installmentValue = effectiveCardBase / Math.max(1, installments);

  // Enviar para Venda com Itens Estruturados (incluindo Custo Unit) e Desenhos Anexados
  const handleSendToSale = async (
    targetItems?: BudgetItem[],
    clientInfo?: { name: string; phone?: string },
    downPaymentParam?: number
  ) => {
    const itemsToSend = targetItems || effectiveBudgetItems;
    if (itemsToSend.length === 0) {
      addToast("Adicione pelo menos um item ao orçamento antes de enviar para a venda.", "error");
      return;
    }

    await autoRegisterNewInlineProducts(itemsToSend);

    const total = itemsToSend.reduce((acc, curr) => acc + curr.itemTotal, 0);
    const deposit =
      downPaymentParam !== undefined
        ? Math.max(0, Number(downPaymentParam) || 0)
        : downPaymentValue;
    const remaining = Math.max(0, total - deposit);

    const descriptionLines = itemsToSend.map((item, idx) => {
      if (item.isCustomText) {
        return `${idx + 1}. ${item.materialName} - Qtd: ${item.quantity} un. x R$ ${(item.unitPrice || 0).toFixed(2)} = R$ ${item.itemTotal.toFixed(2)}`;
      }
      return `${idx + 1}. ${item.materialName} - ${item.width?.toFixed(2)}m x ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)} m²) | Qtd: ${item.quantity} | Ilhós: ${item.ilhoses} | Estrutura: ${item.estrutura} ${item.estrutura === "Sim" ? `(R$ ${item.structureCost?.toFixed(2)})` : ""} - R$ ${item.itemTotal.toFixed(2)}`;
    });

    const depositNote =
      deposit > 0
        ? `\n\nSinal / Entrada: R$ ${deposit.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} | Restante a Pagar: R$ ${remaining.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
        : "";
    const fullDescription = `ORÇAMENTO CONSOLIDADO:\n` + descriptionLines.join("\n") + depositNote;

    // Mapeia cada item do orçamento em uma linha separada para "Itens e Serviços Adicionados"
    const saleItems = itemsToSend.map((item) => {
      let desc = "";
      let unitVal = "0";

      if (item.isCustomText) {
        desc = item.materialName;
        unitVal = String(item.unitPrice || (item.itemTotal / Math.max(1, item.quantity)));
      } else {
        const dims = `${item.width?.toFixed(2)}m × ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)}m²)`;
        const finishes: string[] = [];
        if (item.ilhoses === "Sim") finishes.push("C/ Ilhós");
        if (item.estrutura === "Sim") {
          finishes.push(`C/ Estrutura (+R$ ${item.structureCost?.toFixed(2)})`);
        }
        const finishStr = finishes.length > 0 ? ` [${finishes.join(" • ")}]` : "";
        desc = `${item.materialName} ${dims}${finishStr}`;
        unitVal = (item.itemTotal / Math.max(1, item.quantity)).toFixed(2);
      }

      const unitCostVal = Number(item.unitCost || 0);

      return {
        description: desc,
        quantity: String(item.quantity || 1),
        unitValue: unitVal,
        totalValue: item.itemTotal,
        unitCost: unitCostVal > 0 ? unitCostVal.toFixed(2) : "0",
      };
    });

    // Anexa todos os croquis/desenhos feitos à mão para o quadro "IMAGENS DO CLIENTE / ORÇAMENTO"
    const saleImages: Array<{ id: string; url: string }> = [];
    itemsToSend.forEach((item, idx) => {
      if (item.dataUrl && item.dataUrl.trim().length > 0) {
        saleImages.push({
          id: `sketch-${item.id || idx}-${Date.now()}`,
          url: item.dataUrl,
        });
      }
    });

    const clientName = clientInfo?.name || activeBudgetClient?.name || "";
    const clientPhone = clientInfo?.phone || activeBudgetClient?.phone || "";

    onSendToSale(total, fullDescription, {
      clientName,
      clientPhone,
      items: saleItems,
      images: saleImages,
      ...(deposit > 0 ? { downPayment: deposit, remainingAmount: remaining } : {}),
    });

    if (onClose) {
      onClose();
    }
  };

  // Abrir modal de Guardar Orçamento
  const handleOpenSaveModal = () => {
    if (effectiveBudgetItems.length === 0) {
      addToast("Adicione pelo menos um item ao orçamento antes de guardar.", "error");
      return;
    }
    if (activeBudgetClient?.name && !saveClientName) {
      setSaveClientName(activeBudgetClient.name);
    }
    if (activeBudgetClient?.phone && !saveClientPhone) {
      setSaveClientPhone(activeBudgetClient.phone);
    }
    setIsSaveModalOpen(true);
  };

  // Confirmar salvamento do orçamento no SuperDB SQL
  const handleConfirmSaveOrcamento = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingOrcamento) return;
    const clientNameStr = (saveClientName || "").trim();
    if (!clientNameStr) {
      addToast("Por favor, informe o nome do cliente ou identificação.", "error");
      return;
    }

    const itemsToPersist = [...effectiveBudgetItems];

    const newRecord: SavedOrcamento = {
      id: activeBudgetClient?.id || `orc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clientName: clientNameStr,
      clientPhone: (saveClientPhone || "").trim() || undefined,
      notes: (saveNotes || "").trim() || undefined,
      createdAt: new Date().toISOString(),
      items: itemsToPersist,
      totalAmount: grandTotal,
      cardTotal: parseFloat(customCardTotal) > 0 ? parseFloat(customCardTotal) : grandTotal,
      installments: installments || 1,
      downPayment: downPaymentValue > 0 ? downPaymentValue : undefined,
    };

    setIsSavingOrcamento(true);
    try {
      await autoRegisterNewInlineProducts(itemsToPersist);

      let savedSuccessfully = false;
      let savedOffline = false;
      let errorMsg = "";

      if (!isBrowserOnline()) {
        errorMsg = "offline";
        savedOffline = true;
      } else {
        try {
          const res = await dbSaveOrcamento(newRecord, tenantRef);
          if (res && res.success) {
            savedSuccessfully = true;
          } else {
            errorMsg = res?.error || "Erro ao salvar no banco";
            if (isLikelyNetworkError(errorMsg)) {
              savedOffline = true;
            }
          }
        } catch (dbErr: any) {
          errorMsg = dbErr?.message || "Exceção ao salvar no SuperDB";
          if (isLikelyNetworkError(dbErr)) {
            savedOffline = true;
          }
        }
      }

      // Fallback robusto para garantir que o usuário nunca fique travado
      if (!savedSuccessfully) {
        if (savedOffline) {
          enqueueOfflineSync({
            kind: "orcamento",
            recordId: newRecord.id,
            companyId: companyScopeId,
            payload: newRecord,
          });
        } else {
          console.warn("Aviso: Falha na nuvem, aplicando salvamento local de segurança:", errorMsg);
        }
        try {
          const rawLocal = localStorage.getItem("NUCLEO_SAVED_ORCAMENTOS_FALLBACK");
          const parsedLocal = rawLocal ? JSON.parse(rawLocal) : [];
          const combined = [newRecord, ...(Array.isArray(parsedLocal) ? parsedLocal.filter((o: any) => o.id !== newRecord.id) : [])];
          localStorage.setItem("NUCLEO_SAVED_ORCAMENTOS_FALLBACK", JSON.stringify(combined));
          savedSuccessfully = true;
        } catch (localErr) {
          console.error("Falha no fallback local:", localErr);
          if (savedOffline) savedSuccessfully = true;
        }
      }

      if (!savedSuccessfully) {
        addToast(`Não foi possível salvar o orçamento: ${errorMsg}`, "error");
        return;
      }

      const existingIndex = savedOrcamentos.findIndex(o => o.id === newRecord.id);
      let updated: SavedOrcamento[];
      if (existingIndex >= 0) {
        updated = [...savedOrcamentos];
        updated[existingIndex] = newRecord;
      } else {
        updated = [newRecord, ...savedOrcamentos];
      }

      setSavedOrcamentos(updated);
      saveOfflineMirror("orcamentos", companyScopeId, updated);
      setActiveBudgetClient({ id: newRecord.id, name: newRecord.clientName, phone: newRecord.clientPhone });
      setIsSaveModalOpen(false);
      addToast(
        savedOffline
          ? `Orçamento de "${newRecord.clientName}" salvo offline — será sincronizado ao voltar a internet.`
          : `Orçamento de "${newRecord.clientName}" guardado com sucesso! 📄`,
        savedOffline ? "info" : "success"
      );
    } catch (e: any) {
      addToast(`Erro inesperado ao guardar orçamento: ${e?.message || "Tente novamente"}`, "error");
    } finally {
      setIsSavingOrcamento(false);
    }
  };

  // Carregar orçamento guardado na tela para visualização e edição
  const handleLoadSavedOrcamento = (saved: SavedOrcamento) => {
    setBudgetItems(saved.items || []);
    setActiveBudgetClient({ id: saved.id, name: saved.clientName, phone: saved.clientPhone });
    setSaveClientName(saved.clientName);
    if (saved.clientPhone) setSaveClientPhone(saved.clientPhone);
    if (saved.notes) setSaveNotes(saved.notes);
    if (saved.cardTotal !== undefined && saved.cardTotal > 0) {
      setCustomCardTotal(String(saved.cardTotal));
    } else {
      setCustomCardTotal("");
    }
    if (saved.installments !== undefined) {
      setInstallments(saved.installments);
    }
    if (saved.downPayment !== undefined && saved.downPayment > 0) {
      setDownPaymentInput(Number(saved.downPayment).toFixed(2));
    } else {
      setDownPaymentInput("");
    }
    setInlineLines([createEmptyInlineLine()]);
    setIsSavedListOpen(false);
    setViewingSavedOrcamento(null);
    clearCanvas();
    addToast(`Orçamento de "${saved.clientName}" carregado na tela!`, "success");
  };

  useEffect(() => {
    if (initialEditOrcamento) {
      handleLoadSavedOrcamento(initialEditOrcamento);
      onInitialEditConsumed?.();
    }
  }, [initialEditOrcamento]);

  // Excluir orçamento guardado do SuperDB SQL
  const handleDeleteSavedOrcamento = async (id: string, clientName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (window.confirm(`Deseja realmente excluir o orçamento guardado de "${clientName}"?`)) {
      const res = await dbDeleteOrcamento(id, tenantRef);
      if (!res.success) {
        addToast(`Erro ao excluir orçamento no banco: ${res.error || "tente novamente"}`, "error");
        return;
      }
      setSavedOrcamentos((prev) => prev.filter(o => o.id !== id));
      if (viewingSavedOrcamento?.id === id) {
        setViewingSavedOrcamento(null);
      }
      if (activeBudgetClient?.id === id) {
        setActiveBudgetClient(null);
      }
      addToast(`Orçamento de "${clientName}" excluído do banco.`, "info");
    }
  };

  // Baixar PDF do Orçamento (mesmo visual moderno do Recibo de Venda, Via Única A4 Vertical, Validade 10 dias)
  const handleDownloadPdf = async (
    targetItems?: BudgetItem[],
    clientNameParam?: string,
    cardTotalParam?: number,
    installmentsParam?: number,
    _downPaymentParam?: number
  ) => {
    const items = targetItems || effectiveBudgetItems;
    if (items.length === 0) {
      addToast("Adicione pelo menos um item ao orçamento para baixar o PDF.", "error");
      return;
    }

    const doc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });

    const totalCash = items.reduce((acc, curr) => acc + (Number(curr.itemTotal) || 0), 0);
    const hasCardParam = cardTotalParam !== undefined && cardTotalParam > 0;
    const rawTypedCard = hasCardParam
      ? cardTotalParam
      : parseFloat(customCardTotal) > 0
        ? parseFloat(customCardTotal)
        : 0;
    const numInstallments =
      installmentsParam !== undefined ? installmentsParam : installments || 1;
    const installmentVal = rawTypedCard > 0 ? rawTypedCard / Math.max(1, numInstallments) : 0;
    const clientTitle = clientNameParam || activeBudgetClient?.name || "Cliente Consumidor";

    const budgetPaymentLabel =
      rawTypedCard > 0
        ? `CRÉDITO ${numInstallments}X DE R$ ${installmentVal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} | À VISTA PIX / DINHEIRO / DÉBITO`
        : "PIX / DINHEIRO / DÉBITO / CRÉDITO";

    // Descrição completa dos itens preservando medidas, área (m²) e acabamentos
    const formattedItems = items.map((item) => {
      let fullDesc = "";
      if (item.isCustomText) {
        fullDesc = item.materialName || "Item Avulso";
      } else {
        const baseName = item.materialName || "Produto / Serviço";
        const dims =
          item.width && item.height
            ? ` — ${Number(item.width).toFixed(2)}m x ${Number(item.height).toFixed(2)}m${
                item.area ? ` (${Number(item.area).toFixed(2)}m²)` : ""
              }`
            : "";
        const extras: string[] = [];
        if (item.ilhoses === "Sim") extras.push("C/ Ilhós");
        if (item.estrutura === "Sim") {
          extras.push(
            item.structureCost && Number(item.structureCost) > 0
              ? `C/ Estrutura (+R$ ${Number(item.structureCost).toFixed(2)})`
              : "C/ Estrutura"
          );
        }
        const extraStr = extras.length > 0 ? ` [${extras.join(" • ")}]` : "";
        fullDesc = `${baseName}${dims}${extraStr}`;
      }

      const qty = Math.max(1, Number(item.quantity) || 1);
      const tot = Number(item.itemTotal) || 0;
      const uPrice = item.isCustomText
        ? Number(item.unitPrice) || tot / qty
        : tot / qty;

      return {
        description: fullDesc,
        quantity: qty,
        unitValue: Number(uPrice.toFixed(2)),
        totalValue: Number(tot.toFixed(2)),
      };
    });

    const effectiveCompany: CompanyProfile = {
      ...(company || ({} as CompanyProfile)),
      tradingName: pdfConfig.companyName || company?.tradingName || "GRÁFICA TOP PRINT",
      phone: pdfConfig.whatsapp || pdfConfig.phone || company?.phone || "",
      cnpjCpf: pdfConfig.cnpj || company?.cnpjCpf || "",
      address: pdfConfig.address || company?.address || "",
    };

    const companyLogoBase64 = await (async (): Promise<string | null> => {
      const url = company?.logo;
      if (!url || typeof url !== "string") return null;
      if (url.startsWith("data:image/")) return url;
      return new Promise<string | null>((resolve) => {
        let settled = false;
        const finish = (val: string | null) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timer);
            resolve(val);
          }
        };
        const timer = window.setTimeout(() => finish(null), 2000);
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth || img.width || 1;
            canvas.height = img.naturalHeight || img.height || 1;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(img, 0, 0);
              finish(canvas.toDataURL("image/png"));
            } else {
              finish(null);
            }
          } catch {
            finish(null);
          }
        };
        img.onerror = () => finish(null);
        img.src = url;
      });
    })();

    const formattedDocId = Date.now().toString().slice(-5);
    const todayIso = new Date().toISOString().split("T")[0];

    // Converte apenas esboços realmente desenhados para fundo branco (impressão A4 limpa)
    const sketchCandidates = items
      .map((it) => (typeof it.dataUrl === "string" ? it.dataUrl.trim() : ""))
      .filter((url) => url.startsWith("data:image/"))
      .slice(0, 4);
    const convertedSketches = await Promise.all(
      sketchCandidates.map((url) => convertSketchToWhiteBackgroundPng(url))
    );
    const preloadedBase64s = convertedSketches.filter(
      (img): img is string => Boolean(img && img.startsWith("data:image/"))
    );

    drawSingleCopyBudgetPdf({
      doc,
      company: effectiveCompany,
      companyLogoBase64,
      formattedDate: new Date().toLocaleDateString("pt-BR"),
      formattedDocId,
      isDelivery: false,
      clientName: clientTitle,
      clientPhone: activeBudgetClient?.phone || "",
      orderDate: todayIso,
      items: formattedItems,
      subtotal: totalCash,
      useMotoboy: false,
      motoboyCost: 0,
      finalTotalValue: totalCash,
      discount: 0,
      paymentMethod: "orçamento",
      paymentConditionsText: budgetPaymentLabel,
      validityDays: 10,
      notes: saveNotes || undefined,
      preloadedBase64s,
    });

    const rawSlug = clientTitle
      ? clientTitle
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
      : "";
    const fileName =
      rawSlug && rawSlug !== "cliente_consumidor"
        ? `Orcamento_Grafica_${rawSlug}.pdf`
        : "Orcamento_Grafica.pdf";

    const ok = savePdfDocument(doc, fileName);
    if (!ok) {
      addToast("Não foi possível baixar o arquivo PDF. Tente novamente.", "error");
      return;
    }

    addToast(`Download iniciado: ${fileName}`, "success");
  };

  // Garante que materiais padrões iniciais sejam gravados no banco na primeira edição/criação
  const ensureDefaultMaterialsSeeded = async (currentList: MaterialItem[]): Promise<MaterialItem[] | null> => {
    if (materialsFromDb) return currentList;
    const companyId = resolveCompanyId(tenantRef);
    if (!companyId) {
      addToast("Usuário/empresa não autenticado para sincronizar materiais.", "error");
      return null;
    }
    const seeded: MaterialItem[] = [];
    for (const mat of currentList) {
      const scopedId = mat.id.startsWith(`${companyId}_`) ? mat.id : `${companyId}_${mat.id}`;
      const res = await dbSaveOrcamentoMaterial({ id: scopedId, name: mat.name, pricePerM2: mat.pricePerM2 }, tenantRef);
      if (!res.success) {
        addToast(`Erro ao sincronizar materiais no banco: ${res.error || "verifique a tabela SQL"}`, "error");
        return null;
      }
      seeded.push({ id: scopedId, name: mat.name, pricePerM2: mat.pricePerM2 });
    }
    setMaterialsFromDb(true);
    return seeded;
  };

  // Cadastrar novo material no SuperDB SQL
  const handleSaveNewMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMatName.trim() || !newMatPrice.trim()) {
      addToast("Preencha o nome e o valor do m² do novo material.", "error");
      return;
    }
    const price = parseFloat(newMatPrice);
    if (isNaN(price) || price <= 0) {
      addToast("Informe um valor por m² válido.", "error");
      return;
    }

    const baseList = await ensureDefaultMaterialsSeeded(materials);
    if (!baseList) return;

    const companyId = resolveCompanyId(tenantRef);
    if (!companyId) return;
    const newItem: MaterialItem = {
      id: `mat-${companyId.slice(0, 8)}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: newMatName.trim(),
      pricePerM2: price,
    };

    const res = await dbSaveOrcamentoMaterial(newItem, tenantRef);
    if (!res.success) {
      addToast(`Erro ao cadastrar material no banco: ${res.error || "verifique a tabela SQL"}`, "error");
      return;
    }

    const updated = [...baseList, newItem];
    setMaterials(updated);
    setSelectedMaterial(newItem);
    setCustomPricePerM2(price.toString());
    setNewMatName("");
    setNewMatPrice("");
    setIsNewMaterialOpen(false);
    addToast(`Material "${newItem.name}" salvo na nuvem com sucesso!`, "success");
  };

  // Abrir modal de edição de material existente
  const handleOpenEditMaterial = (mat: MaterialItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingMaterial(mat);
    setEditMatName(mat.name);
    setEditMatPrice(mat.pricePerM2.toString());
  };

  // Salvar alterações do material editado no SuperDB SQL
  const handleSaveEditMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMaterial) return;
    if (!editMatName.trim() || !editMatPrice.trim()) {
      addToast("Preencha o nome e o valor do m².", "error");
      return;
    }
    const price = parseFloat(editMatPrice);
    if (isNaN(price) || price <= 0) {
      addToast("Informe um valor por m² válido.", "error");
      return;
    }

    const baseList = await ensureDefaultMaterialsSeeded(materials);
    if (!baseList) return;

    const companyId = resolveCompanyId(tenantRef);
    if (!companyId) return;
    const targetId = materialsFromDb
      ? editingMaterial.id
      : editingMaterial.id.startsWith(`${companyId}_`)
        ? editingMaterial.id
        : `${companyId}_${editingMaterial.id}`;

    const editedItem: MaterialItem = {
      id: targetId,
      name: editMatName.trim(),
      pricePerM2: price,
    };

    const res = await dbSaveOrcamentoMaterial(editedItem, tenantRef);
    if (!res.success) {
      addToast(`Erro ao atualizar material no banco: ${res.error || "verifique a tabela SQL"}`, "error");
      return;
    }

    const updated = baseList.map((m) => (m.id === targetId ? editedItem : m));
    setMaterials(updated);

    if (selectedMaterial.id === editingMaterial.id || selectedMaterial.id === targetId) {
      setSelectedMaterial(editedItem);
      setCustomPricePerM2(price.toString());
    }

    addToast(`Material "${editedItem.name}" atualizado na nuvem!`, "success");
    setEditingMaterial(null);
  };

  // Excluir qualquer material existente no SuperDB SQL
  const handleDeleteMaterial = async (matId: string, matName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (materials.length <= 1) {
      addToast("Você precisa manter pelo menos 1 material cadastrado.", "error");
      return;
    }
    if (!window.confirm(`Deseja realmente excluir o material "${matName}"?`)) {
      return;
    }

    const baseList = await ensureDefaultMaterialsSeeded(materials);
    if (!baseList) return;

    const companyId = resolveCompanyId(tenantRef);
    if (!companyId) return;
    const targetId = materialsFromDb
      ? matId
      : matId.startsWith(`${companyId}_`)
        ? matId
        : `${companyId}_${matId}`;

    const res = await dbDeleteOrcamentoMaterial(targetId, tenantRef);
    if (!res.success) {
      addToast(`Erro ao excluir material no banco: ${res.error || "tente novamente"}`, "error");
      return;
    }

    const updated = baseList.filter((m) => m.id !== targetId);
    setMaterials(updated);

    if (selectedMaterial.id === matId || selectedMaterial.id === targetId) {
      const nextMat = updated[0];
      setSelectedMaterial(nextMat);
      setCustomPricePerM2(nextMat.pricePerM2.toString());
    }

    if (editingMaterial?.id === matId || editingMaterial?.id === targetId) {
      setEditingMaterial(null);
    }

    addToast(`Material "${matName}" excluído do banco.`, "info");
  };

  // Restaurar materiais padrões no SuperDB SQL
  const handleRestoreDefaultMaterials = async () => {
    if (window.confirm("Deseja restaurar a lista inicial com Banner, Adesivo e Lona?")) {
      const res = await dbReplaceOrcamentoMateriais(DEFAULT_MATERIALS, tenantRef);
      if (!res.success || !res.data) {
        addToast(`Erro ao restaurar materiais no banco: ${res.error || "verifique a tabela SQL"}`, "error");
        return;
      }
      setMaterials(res.data);
      setMaterialsFromDb(true);
      setSelectedMaterial(res.data[0]);
      setCustomPricePerM2(res.data[0].pricePerM2.toString());
      addToast("Materiais originais restaurados na nuvem com sucesso!", "success");
    }
  };

  const generateQuoteText = () => {
    const lines = effectiveBudgetItems.length > 0 ? effectiveBudgetItems.map((item, i) => `${i+1}. ${item.materialName} - R$ ${item.itemTotal.toFixed(2)}`).join("\n") : `1. ${selectedMaterial.name} - R$ ${totalItemPrice.toFixed(2)}`;
    const totalVal = effectiveBudgetItems.length > 0 ? grandTotal : totalItemPrice;
    const remVal = Math.max(0, totalVal - downPaymentValue);
    const companyTitle = (pdfConfig.companyName || company?.tradingName || "ORÇAMENTO").toUpperCase();
    const totalsBlock =
      downPaymentValue > 0
        ? `💰 *Valor Total: R$ ${totalVal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}*\n` +
          `💵 *Sinal / Entrada: R$ ${downPaymentValue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}*\n` +
          `✅ *Restante a Pagar: R$ ${remVal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}*\n`
        : `💰 *Valor Total: R$ ${totalVal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}*\n`;
    return `📋 *ORÇAMENTO DE COMUNICAÇÃO VISUAL - ${companyTitle}*\n` +
           lines +
           `\n----------------------------------------\n` +
           totalsBlock +
           `_Gerado por Sistema Gráfica Núcleo_`;
  };

  const copyQuoteToClipboard = () => {
    const text = generateQuoteText();
    navigator.clipboard.writeText(text);
    addToast("Orçamento copiado para a área de transferência! Cole no WhatsApp.", "success");
  };

  return (
    <div className="fixed inset-0 z-[100] w-screen h-[100dvh] bg-[#040814] text-slate-100 flex flex-col overflow-hidden select-none animate-fadeIn">
      {/* Ambient neon aurora background accents */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -top-24 left-1/3 w-[520px] h-[220px] rounded-full bg-cyan-500/14 blur-[110px]" />
        <div className="absolute -top-20 right-1/4 w-[460px] h-[210px] rounded-full bg-fuchsia-600/16 blur-[110px]" />
        <div className="absolute bottom-0 left-1/4 w-[440px] h-[220px] rounded-full bg-purple-700/14 blur-[120px]" />
        <div className="absolute bottom-0 right-1/4 w-[440px] h-[220px] rounded-full bg-cyan-500/12 blur-[120px]" />
      </div>

      {/* ========================================================================= */}
      {/* 1. BARRA SUPERIOR FIXA: TÍTULO, MODOS, ATALHOS DE TELA E BOTÃO FECHAR     */}
      {/* ========================================================================= */}
      <header className="relative shrink-0 border-b border-cyan-400/35 px-2.5 md:px-4 py-2 bg-[#050b1a]/92 backdrop-blur-xl z-20 shadow-[0_4px_24px_rgba(6,182,212,0.16)] flex flex-col gap-1.5">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-cyan-400/70 via-fuchsia-500/65 to-cyan-400/70" />

        <div className="flex items-center justify-between gap-2 min-w-0">
          {/* Esquerda: Identificação + Alternador de Modo + Pílulas de Foco (Desktop/Tablet) */}
          <div className="flex items-center gap-2 md:gap-3 min-w-0 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <div className="h-8 w-8 md:h-9 md:w-9 rounded-xl bg-gradient-to-br from-fuchsia-500/35 via-purple-600/30 to-cyan-500/30 border border-fuchsia-400/70 flex items-center justify-center text-white shrink-0 shadow-[0_0_16px_rgba(192,38,211,0.45)]">
                <Ruler className="h-4 w-4 md:h-5 md:w-5 text-cyan-200" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xs md:text-sm font-black text-white tracking-tight flex items-center gap-1.5 whitespace-nowrap">
                  <span>ORÇAMENTOS E MEDIDAS</span>
                  <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded text-[8px] font-mono font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-400/55 shadow-[0_0_10px_rgba(245,158,11,0.28)]">
                    TELA CHEIA
                  </span>
                </h1>
                <p className="text-[10px] text-slate-300/80 font-medium truncate hidden lg:block">
                  Cálculo em m², itens avulsos e croqui com desenho livre
                </p>
              </div>
            </div>

            <div className="h-6 w-px bg-cyan-400/25 hidden sm:block shrink-0" />

            {/* Seletor de Modo (m² vs Avulso) */}
            <div className="flex items-center gap-1 bg-[#081329]/90 p-0.5 rounded-full border border-cyan-400/40 shrink-0 shadow-[0_0_14px_rgba(34,211,238,0.16)]">
              <button
                type="button"
                onClick={() => setCalcMode("m2")}
                className={`px-2.5 md:px-3 py-1 rounded-full text-[11px] font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  calcMode === "m2"
                    ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.55)]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Por m²</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalcMode("avulso");
                  setTimeout(() => avulsoDescInputRef.current?.focus(), 50);
                }}
                className={`px-2.5 md:px-3 py-1 rounded-full text-[11px] font-extrabold transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                  calcMode === "avulso"
                    ? "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-[0_0_14px_rgba(245,158,11,0.55)]"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Item Avulso</span>
              </button>
            </div>

            {/* 4 Pílulas Rápidas de Foco (Desktop/Tablet grande) */}
            <div className="hidden xl:flex items-center gap-1 bg-[#071126]/85 p-0.5 rounded-full border border-fuchsia-400/35 shrink-0">
              {[
                { id: null as null | "drawing" | "measures" | "items", label: "3 Telas", icon: LayoutGrid },
                { id: "drawing" as const, label: "Desenho", icon: Palette },
                { id: "measures" as const, label: "Medidas", icon: Ruler },
                { id: "items" as const, label: "Itens", icon: ShoppingCart },
              ].map((pill) => {
                const Icon = pill.icon;
                const active = expandedPanel === pill.id;
                return (
                  <button
                    key={pill.label}
                    type="button"
                    onClick={() => handleSetExpandedPanel(pill.id)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold transition cursor-pointer flex items-center gap-1 whitespace-nowrap ${
                      active
                        ? "bg-gradient-to-r from-cyan-400/90 to-fuchsia-500/90 text-white shadow-[0_0_12px_rgba(34,211,238,0.45)]"
                        : "text-slate-300 hover:text-white hover:bg-white/5"
                    }`}
                    title={pill.id === null ? "Mostrar as 3 colunas lado a lado" : `Expandir ${pill.label} em tela cheia`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{pill.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direita: Ações Rápidas e Botão Fechar / Voltar ao Sistema */}
          <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
            {/* Botão Orçamentos Guardados */}
            <button
              type="button"
              onClick={() => {
                setIsSavedListOpen(true);
                loadOrcamentosFromDb(false);
              }}
              className="flex px-2.5 sm:px-3 py-1.5 bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 text-amber-200 rounded-xl text-[11px] md:text-xs font-black items-center gap-1.5 border border-amber-400/60 shadow-[0_0_14px_rgba(245,158,11,0.22)] transition active:scale-95 cursor-pointer"
              title="Listar, visualizar, editar ou enviar para venda orçamentos salvos"
            >
              <FolderOpen className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="whitespace-nowrap hidden sm:inline">Orçamentos Guardados</span>
              <span className="whitespace-nowrap sm:hidden">Salvos</span>
              {savedOrcamentos.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-black bg-amber-400 text-slate-950">
                  {savedOrcamentos.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={copyQuoteToClipboard}
              className="hidden sm:flex px-2.5 py-1.5 bg-[#08152b]/90 hover:bg-cyan-500/20 text-cyan-200 hover:text-white rounded-xl text-xs font-bold items-center gap-1.5 border border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.18)] transition active:scale-95 cursor-pointer"
              title="Copiar texto do orçamento"
            >
              <Copy className="h-3.5 w-3.5 text-cyan-300" />
              <span className="hidden 2xl:inline">Copiar</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const fmt = getSavedPrinterFormat(company);
                if (!isThermalPrinterFormat(fmt)) {
                  window.print();
                  return;
                }
                if (effectiveBudgetItems.length === 0) {
                  addToast("Adicione ao menos um item ao orçamento antes de imprimir.", "error");
                  return;
                }
                const parsedCard = parseFloat(String(customCardTotal || "").replace(",", "."));
                const cardVal = Number.isFinite(parsedCard) && parsedCard > 0 ? parsedCard : 0;
                const remainingVal = Math.max(0, grandTotal - downPaymentValue);
                printThermalReceipt(
                  {
                    companyName: pdfConfig.companyName || company?.tradingName || "GRÁFICA",
                    companyCnpjCpf: pdfConfig.cnpj || company?.cnpjCpf,
                    companyPhone: pdfConfig.whatsapp || pdfConfig.phone || company?.phone,
                    companyAddress: pdfConfig.address,
                    documentTitle: "ORÇAMENTO NÃO FISCAL",
                    orderNumberLabel: activeBudgetClient?.id
                      ? `#${activeBudgetClient.id.replace(/^orc-/i, "").slice(0, 6).toUpperCase()}`
                      : "#ORCAM",
                    isDelivery: false,
                    clientName: activeBudgetClient?.name || saveClientName.trim() || "Cliente",
                    clientPhone: activeBudgetClient?.phone || saveClientPhone.trim() || undefined,
                    items: effectiveBudgetItems.map((it) => {
                      const measuresParts: string[] = [];
                      if (it.width && it.height) {
                        measuresParts.push(
                          `${Number(it.width).toFixed(2).replace(".", ",")}m x ${Number(it.height).toFixed(2).replace(".", ",")}m`
                        );
                      }
                      if (it.area && it.area > 0) {
                        measuresParts.push(`${Number(it.area).toFixed(2).replace(".", ",")}m²`);
                      }
                      if (it.ilhoses === "Sim") measuresParts.push("c/ Ilhós");
                      if (it.estrutura === "Sim") measuresParts.push("c/ Estrutura");
                      const qty = Math.max(1, Number(it.quantity || 1));
                      const sub = Number(it.itemTotal || 0);
                      const unit = qty > 0 ? sub / qty : sub;
                      return {
                        name: it.materialName || "Item",
                        measures: measuresParts.length > 0 ? measuresParts.join(" • ") : undefined,
                        quantity: qty,
                        unitPrice: unit,
                        subtotal: sub,
                      };
                    }),
                    totalAmount: grandTotal,
                    downPayment: downPaymentValue > 0 ? downPaymentValue : 0,
                    balanceDue: downPaymentValue > 0 ? remainingVal : grandTotal,
                    cardTotal: cardVal > 0 ? cardVal : undefined,
                    cardInstallments: cardVal > 0 ? installments || 1 : undefined,
                    notes: saveNotes.trim() || (pdfConfig.validity ? `Validade: ${pdfConfig.validity}` : undefined),
                    footerMessage: "Orçamento sujeito a confirmação. Obrigado!",
                  },
                  fmt
                );
              }}
              className="hidden sm:flex px-2.5 py-1.5 bg-[#08152b]/90 hover:bg-sky-500/20 text-sky-200 hover:text-white rounded-xl text-xs font-bold items-center gap-1.5 border border-sky-400/50 shadow-[0_0_12px_rgba(56,189,248,0.18)] transition active:scale-95 cursor-pointer"
              title={`Imprimir orçamento (${getPrinterFormatLabel(getSavedPrinterFormat(company))})`}
            >
              <Printer className="h-3.5 w-3.5 text-sky-300" />
              <span className="hidden 2xl:inline">Imprimir</span>
            </button>

            {/* Botão Claro de Fechar / Voltar ao Sistema */}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 md:px-3.5 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/65 hover:border-rose-300 rounded-xl text-[11px] md:text-xs font-black flex items-center gap-1.5 transition active:scale-95 shadow-[0_0_14px_rgba(244,63,94,0.25)] cursor-pointer"
              title="Fechar calculadora e voltar ao sistema (ESC)"
            >
              <X className="h-4 w-4 text-rose-300 stroke-[2.5]" />
              <span className="whitespace-nowrap hidden sm:inline">Fechar / Voltar</span>
              <span className="whitespace-nowrap sm:hidden">Sair</span>
              <span className="hidden 2xl:inline text-[9px] font-mono bg-rose-950/80 px-1 py-0.5 rounded border border-rose-400/40 text-rose-200">
                ESC
              </span>
            </button>
          </div>
        </div>

        {/* Barra Rápida de 4 Pílulas para Mobile / Tablet (< xl) */}
        <div className="flex xl:hidden items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {[
            { id: null as null | "drawing" | "measures" | "items", label: "3 Telas", icon: LayoutGrid },
            { id: "drawing" as const, label: "Desenho", icon: Palette },
            { id: "measures" as const, label: "Medidas", icon: Ruler },
            { id: "items" as const, label: `Itens (${effectiveBudgetItems.length})`, icon: ShoppingCart },
          ].map((pill) => {
            const Icon = pill.icon;
            const active = expandedPanel === pill.id;
            return (
              <button
                key={pill.label}
                type="button"
                onClick={() => handleSetExpandedPanel(pill.id)}
                className={`flex-1 min-w-fit px-3 py-1 rounded-full text-[11px] font-extrabold transition cursor-pointer flex items-center justify-center gap-1.5 border whitespace-nowrap ${
                  active
                    ? "bg-gradient-to-r from-cyan-500/90 to-fuchsia-500/90 text-white border-cyan-200/70 shadow-[0_0_14px_rgba(34,211,238,0.45)]"
                    : "bg-[#081329]/80 text-slate-300 hover:text-white border-cyan-400/25 hover:border-cyan-400/50"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{pill.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Banner de Orçamento Carregado */}
      {activeBudgetClient && (
        <div className="bg-amber-500/15 border-b border-amber-500/30 px-3 md:px-5 py-1.5 flex items-center justify-between text-xs text-amber-300 shrink-0">
          <div className="flex items-center gap-2 truncate">
            <User className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span className="truncate">
              Orçamento em edição: <strong>{activeBudgetClient.name}</strong> {activeBudgetClient.phone ? `(${activeBudgetClient.phone})` : ""}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Deseja iniciar um novo orçamento em branco?")) {
                setBudgetItems([]);
                setActiveBudgetClient(null);
                setSaveClientName("");
                setSaveClientPhone("");
                clearCanvas();
                addToast("Novo orçamento em branco iniciado.", "info");
              }
            }}
            className="text-[11px] font-black text-amber-300 hover:text-white underline cursor-pointer shrink-0 ml-2"
          >
            + Novo em Branco
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. CONTEÚDO PRINCIPAL: GRADE INTELIGENTE QUE CABE 100% NA TELA            */}
      {/* ========================================================================= */}
      <main
        className={`relative z-10 flex-1 min-h-0 w-full p-2 md:p-3 flex flex-col lg:flex-row gap-2.5 md:gap-3 ${
          expandedPanel !== null ? "overflow-hidden" : "overflow-y-auto lg:overflow-hidden"
        }`}
      >
        {/* ----------------------------------------------------------------------- */}
        {/* COLUNA 1 (ESQUERDA): MATERIAIS & ÁREA DE DESENHO LIVRE (CANVAS)         */}
        {/* ----------------------------------------------------------------------- */}
        <section
          className={`${
            expandedPanel === "measures" || expandedPanel === "items"
              ? "hidden"
              : expandedPanel === "drawing"
              ? "w-full flex-1 h-full min-h-0 flex flex-col gap-2 overflow-hidden"
              : "w-full lg:w-[41%] xl:w-[40%] flex flex-col gap-2.5 h-auto lg:h-full overflow-visible lg:overflow-hidden shrink-0"
          }`}
        >
          {/* Seleção de Materiais em Linha Compacta (oculta em modo foco do desenho para liberar 100% do canvas) */}
          <div
            className={`${
              expandedPanel === "drawing" ? "hidden" : "block"
            } bg-[#060f22]/90 backdrop-blur-xl p-2.5 rounded-2xl border border-cyan-400/45 shadow-[0_0_24px_rgba(34,211,238,0.14)] shrink-0`}
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-[10px] font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-amber-400" />
                <span>1. Escolha o Material</span>
                {calcMode === "avulso" && (
                  <span className="text-[9px] bg-amber-500/20 text-amber-300 px-1.5 py-0.5 rounded font-bold border border-amber-400/40">
                    Modo Avulso
                  </span>
                )}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRestoreDefaultMaterials}
                  className="px-2.5 py-1 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 rounded-full font-bold text-[10px] border border-cyan-400/55 shadow-[0_0_10px_rgba(34,211,238,0.2)] flex items-center gap-1 transition cursor-pointer"
                  title="Restaurar materiais originais (Banner, Adesivo, Lona)"
                >
                  <RotateCcw className="h-2.5 w-2.5 text-cyan-300" />
                  <span className="hidden sm:inline">Padrões</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsNewMaterialOpen(true)}
                  className="px-2.5 py-1 bg-gradient-to-r from-fuchsia-600 to-purple-600 hover:from-fuchsia-500 hover:to-purple-500 text-white rounded-full font-bold text-[10px] border border-fuchsia-300/65 flex items-center gap-1 cursor-pointer transition active:scale-95 shadow-[0_0_14px_rgba(192,38,211,0.45)]"
                >
                  <Plus className="h-3 w-3" />
                  <span>Novo Material</span>
                </button>
              </div>
            </div>

            {/* Lista horizontal deslizante de materiais com opções de Editar e Excluir */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5 custom-scrollbar">
              {materials.map((mat) => {
                const isSelected = calcMode === "m2" && selectedMaterial.id === mat.id;
                return (
                  <div
                    key={mat.id}
                    onClick={() => {
                      setSelectedMaterial(mat);
                      setCalcMode("m2");
                    }}
                    className={`group px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                      isSelected
                        ? "bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 border-amber-400 font-black shadow-md shadow-amber-950/40"
                        : "bg-slate-950/80 hover:bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700"
                    }`}
                    title={`Clique para calcular ${mat.name} por m²`}
                  >
                    <span className="text-xs font-black whitespace-nowrap">{mat.name}</span>
                    <span
                      className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${
                        isSelected
                          ? "bg-slate-950/25 text-slate-950 font-black border border-slate-950/20"
                          : "bg-amber-950/40 text-amber-400 font-bold border border-amber-800/40"
                      }`}
                    >
                      R$ {mat.pricePerM2.toFixed(2)}
                    </span>

                    {/* Botões rápidos: Editar e Excluir */}
                    <div className="flex items-center gap-0.5 ml-0.5">
                      <button
                        type="button"
                        onClick={(e) => handleOpenEditMaterial(mat, e)}
                        className={`p-1 rounded-md transition cursor-pointer ${
                          isSelected
                            ? "hover:bg-slate-950/25 text-slate-950 hover:text-slate-900"
                            : "text-slate-400 hover:text-amber-300 hover:bg-slate-800"
                        }`}
                        title={`Editar nome e preço de "${mat.name}"`}
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteMaterial(mat.id, mat.name, e)}
                        className={`p-1 rounded-md transition cursor-pointer ${
                          isSelected
                            ? "hover:bg-rose-950/30 text-rose-950 hover:text-rose-900"
                            : "text-slate-500 hover:text-rose-400 hover:bg-rose-950/30"
                        }`}
                        title={`Excluir material "${mat.name}"`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Área do Canvas de Desenho Livre com Altura Responsiva */}
          <div
            className={`flex-1 flex flex-col bg-[#060f22]/92 backdrop-blur-xl rounded-2xl border border-cyan-400/50 p-2.5 shadow-[0_0_28px_rgba(34,211,238,0.16),0_0_20px_rgba(168,85,247,0.12)] overflow-hidden justify-between ${
              expandedPanel === "drawing" ? "h-full min-h-0" : "min-h-[260px] lg:min-h-0"
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5 shrink-0">
              <span className="text-[10px] sm:text-[11px] font-black text-white uppercase tracking-wider flex items-center gap-1.5 truncate">
                <Pencil className="h-3.5 w-3.5 text-cyan-300 shrink-0 drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
                <span className="truncate">Área de Desenho Livre (Esboço)</span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="px-2.5 py-1 bg-gradient-to-r from-fuchsia-600/80 to-purple-600/80 hover:from-fuchsia-500 hover:to-purple-500 text-white rounded-full text-[10px] font-bold flex items-center gap-1 border border-fuchsia-300/60 shadow-[0_0_12px_rgba(192,38,211,0.4)] cursor-pointer transition active:scale-95"
                  title="Limpar quadro de desenho"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Limpar</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSetExpandedPanel(expandedPanel === "drawing" ? null : "drawing")}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold flex items-center gap-1 border backdrop-blur-md cursor-pointer transition active:scale-95 whitespace-nowrap ${
                    expandedPanel === "drawing"
                      ? "bg-gradient-to-r from-cyan-500/90 to-sky-500/90 text-slate-950 border-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.65)]"
                      : "bg-cyan-500/12 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                  }`}
                  title={expandedPanel === "drawing" ? "Voltar às 3 Colunas (ESC)" : "Expandir Área de Desenho em Tela Cheia"}
                >
                  {expandedPanel === "drawing" ? (
                    <>
                      <Minimize2 className="h-3 w-3 shrink-0" />
                      <span>Voltar às 3 Colunas</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="h-3 w-3 shrink-0" />
                      <span className="hidden sm:inline">Tela Cheia</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Container Responsivo do Canvas com barra flutuante e textos livres */}
            <div
              ref={canvasContainerRef}
              className={`flex-1 min-h-[180px] lg:min-h-0 relative rounded-xl overflow-hidden bg-[#060d1f] border-2 border-purple-400/60 shadow-[0_0_24px_rgba(168,85,247,0.24),inset_0_0_22px_rgba(34,211,238,0.12)] touch-none ${
                sketchTool === "text" ? "cursor-text" : "cursor-crosshair"
              }`}
            >
              {/* Barra de Ferramentas Flutuante (Canto superior direito, abaixo de Limpar) */}
              <div
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="absolute top-2 right-2 z-20 flex items-center gap-1.5 sm:gap-2 px-2 py-1.5 rounded-xl bg-slate-900/90 backdrop-blur-md border border-slate-700/80 shadow-xl"
              >
                {/* Seletor de 2 cores do lápis / texto */}
                {SKETCH_COLORS.map((c) => {
                  const active = strokeColor === c.hex;
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      onClick={() => handleSelectSketchColor(c.hex)}
                      title={`Cor: ${c.label}`}
                      aria-label={`Selecionar cor ${c.label}`}
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full transition-all cursor-pointer shrink-0 ${
                        c.hex === "#F59E0B" ? "bg-amber-500" : "bg-sky-400"
                      } ${
                        active
                          ? "ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110 shadow-md"
                          : "opacity-80 hover:opacity-100 hover:scale-105"
                      }`}
                    />
                  );
                })}

                <div className="w-px h-5 bg-slate-700/80 mx-0.5" />

                {/* Ferramenta Lápis (Desenho livre) */}
                <button
                  type="button"
                  onClick={() => {
                    commitAndDeselectText();
                    setSketchTool("draw");
                  }}
                  title="Desenho livre (lápis)"
                  aria-label="Ferramenta de desenho livre"
                  className={`p-1.5 rounded-lg transition cursor-pointer flex items-center justify-center ${
                    sketchTool === "draw"
                      ? "bg-slate-800 text-white border border-slate-500/80 shadow-inner"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <Pencil className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>

                {/* Ferramenta Retângulo (▭) */}
                <button
                  type="button"
                  onClick={() => {
                    commitAndDeselectText();
                    setSketchTool("rect");
                  }}
                  title="Desenhar Retângulo"
                  aria-label="Ferramenta de Retângulo"
                  className={`p-1.5 rounded-lg transition cursor-pointer flex items-center justify-center ${
                    sketchTool === "rect"
                      ? "bg-slate-800 text-white border border-slate-500/80 shadow-inner"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <Square className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>

                {/* Ferramenta Círculo (○) */}
                <button
                  type="button"
                  onClick={() => {
                    commitAndDeselectText();
                    setSketchTool("circle");
                  }}
                  title="Desenhar Círculo"
                  aria-label="Ferramenta de Círculo"
                  className={`p-1.5 rounded-lg transition cursor-pointer flex items-center justify-center ${
                    sketchTool === "circle"
                      ? "bg-slate-800 text-white border border-slate-500/80 shadow-inner"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <Circle className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>

                {/* Ferramenta Texto Livre ("T") */}
                <button
                  type="button"
                  onClick={() => handleCreateTextItem()}
                  title="Inserir caixa de texto livre"
                  aria-label="Inserir texto no esboço"
                  className={`p-1.5 rounded-lg transition cursor-pointer flex items-center justify-center ${
                    sketchTool === "text"
                      ? "bg-slate-800 text-white border border-slate-500/80 shadow-inner"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/70 border border-transparent"
                  }`}
                >
                  <Type className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                </button>
              </div>

              <canvas
                ref={canvasRef}
                onMouseDown={startDrawing}
                onMouseMove={draw}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={startDrawing}
                onTouchMove={draw}
                onTouchEnd={stopDrawing}
                className="w-full h-full block touch-none"
              />

              {/* Etiqueta / Badge Flutuante em Tempo Real Durante o Arraste */}
              {shapeDrag && (
                <div
                  style={{
                    left: Math.min(
                      Math.max(10, shapeDrag.currentX - 60),
                      (canvasContainerRef.current?.clientWidth || 300) - 210
                    ),
                    top: Math.max(10, shapeDrag.currentY - 38),
                  }}
                  className="absolute pointer-events-none z-30 flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/95 border border-cyan-400 text-cyan-200 font-mono font-bold text-xs shadow-[0_0_20px_rgba(34,211,238,0.6)] backdrop-blur-md select-none transition-transform"
                >
                  <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
                  <span>
                    {formatLiveDragBadge(
                      snapTo5cm(Math.max(0.05, Math.abs(shapeDrag.currentX - shapeDrag.startX) / 100)),
                      shapeDrag.type === "circle"
                        ? snapTo5cm(Math.max(0.05, Math.abs(shapeDrag.currentX - shapeDrag.startX) / 100))
                        : snapTo5cm(Math.max(0.05, Math.abs(shapeDrag.currentY - shapeDrag.startY) / 100)),
                      shapeDrag.type
                    )}
                  </span>
                </div>
              )}

              {/* Modal / Caixa Flutuante Rápida: Confirmar medidas? */}
              {shapeConfirmModal && (
                <div className="absolute inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
                  <div className="bg-[#0b172e] border border-cyan-400/60 rounded-2xl p-4 shadow-2xl max-w-xs w-full space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-white/10">
                      <h4 className="text-sm font-black text-white">Confirmar medidas?</h4>
                      <button
                        type="button"
                        onClick={() => setShapeConfirmModal(null)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-300 font-semibold">Unidade:</span>
                        <div className="flex bg-slate-900 rounded-lg p-0.5 border border-slate-700">
                          <button
                            type="button"
                            onClick={() => {
                              if (shapeConfirmModal.unit !== "cm") {
                                const wNum = parseShapeInputToMeters(shapeConfirmModal.widthVal, "m");
                                const hNum = parseShapeInputToMeters(shapeConfirmModal.heightVal, "m");
                                setShapeConfirmModal({
                                  ...shapeConfirmModal,
                                  unit: "cm",
                                  widthVal: String(Math.round(wNum * 100)),
                                  heightVal: String(Math.round(hNum * 100)),
                                });
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                              shapeConfirmModal.unit === "cm" ? "bg-cyan-500 text-slate-950" : "text-slate-400"
                            }`}
                          >
                            cm
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (shapeConfirmModal.unit !== "m") {
                                const wNum = parseShapeInputToMeters(shapeConfirmModal.widthVal, "cm");
                                const hNum = parseShapeInputToMeters(shapeConfirmModal.heightVal, "cm");
                                setShapeConfirmModal({
                                  ...shapeConfirmModal,
                                  unit: "m",
                                  widthVal: wNum.toFixed(2),
                                  heightVal: hNum.toFixed(2),
                                });
                              }
                            }}
                            className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                              shapeConfirmModal.unit === "m" ? "bg-cyan-500 text-slate-950" : "text-slate-400"
                            }`}
                          >
                            m
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-300 block">
                          {shapeConfirmModal.type === "circle" ? "Diâmetro:" : "Largura:"}
                        </label>
                        <input
                          type="text"
                          value={shapeConfirmModal.widthVal}
                          onChange={(e) =>
                            setShapeConfirmModal({
                              ...shapeConfirmModal,
                              widthVal: e.target.value,
                              heightVal: shapeConfirmModal.type === "circle" ? e.target.value : shapeConfirmModal.heightVal,
                            })
                          }
                          className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-lg px-3 py-1.5 text-white font-mono font-bold outline-none"
                        />
                      </div>

                      {shapeConfirmModal.type === "rect" && (
                        <div className="space-y-1">
                          <span className="text-[11px] font-bold text-slate-300 block">Altura:</span>
                          <input
                            type="text"
                            value={shapeConfirmModal.heightVal}
                            onChange={(e) =>
                              setShapeConfirmModal({ ...shapeConfirmModal, heightVal: e.target.value })
                            }
                            className="w-full bg-slate-900 border border-slate-700 focus:border-cyan-400 rounded-lg px-3 py-1.5 text-white font-mono font-bold outline-none"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShapeConfirmModal(null)}
                        className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 font-bold text-xs border border-slate-700 cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmShape}
                        className="flex-1 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-emerald-500 hover:brightness-110 text-slate-950 font-black text-xs cursor-pointer shadow-md"
                      >
                        Confirmar
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Camada de Textos Livres (arrastáveis, redimensionáveis e editáveis) */}
              {textItems.map((item) => {
                const isSelected = selectedTextId === item.id;
                const isEditing = editingTextId === item.id;

                return (
                  <div
                    key={item.id}
                    style={{
                      left: `${item.x * 100}%`,
                      top: `${item.y * 100}%`,
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 select-none ${
                      isSelected ? "z-10" : "z-[5]"
                    }`}
                  >
                    {isSelected && (
                      /* Alça superior de arraste (ícone de mover) */
                      <div
                        onPointerDown={(e) => handleTextPointerDown(e, item, "drag")}
                        onPointerMove={handleTextPointerMove}
                        onPointerUp={handleTextPointerUp}
                        title="Arraste para mover o texto"
                        className="absolute -top-6 left-1/2 -translate-x-1/2 p-1 rounded-md bg-slate-900/90 border border-slate-600/80 text-white cursor-grab active:cursor-grabbing touch-none shadow-md"
                      >
                        <Move className="h-3 w-3" />
                      </div>
                    )}

                    <div
                      onPointerDown={(e) => {
                        if (!isEditing) {
                          handleTextPointerDown(e, item, "drag");
                        }
                      }}
                      onPointerMove={handleTextPointerMove}
                      onPointerUp={handleTextPointerUp}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedTextId(item.id);
                        setStrokeColor(item.color);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setSelectedTextId(item.id);
                        setEditingTextId(item.id);
                      }}
                      className={`relative px-2.5 py-1 rounded-sm transition-colors touch-none ${
                        isSelected
                          ? "border border-white/90 bg-slate-950/65 shadow-lg"
                          : "border border-transparent hover:border-slate-500/60 cursor-pointer"
                      }`}
                    >
                      {isEditing ? (
                        <input
                          type="text"
                          autoFocus
                          value={item.text}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTextItems((prev) =>
                              prev.map((t) => (t.id === item.id ? { ...t, text: val } : t))
                            );
                          }}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === "Enter" || e.key === "Escape") {
                              commitAndDeselectText();
                            }
                          }}
                          placeholder="DIGITE SEU TEXTO..."
                          style={{
                            color: item.color,
                            fontSize: `${item.fontSize}px`,
                            width: `${Math.max(14, (item.text || "DIGITE SEU TEXTO...").length + 1)}ch`,
                          }}
                          className="bg-transparent outline-none font-bold text-center max-w-[260px] sm:max-w-[360px] placeholder:opacity-60 leading-tight"
                        />
                      ) : (
                        <span
                          style={{
                            color: item.color,
                            fontSize: `${item.fontSize}px`,
                          }}
                          className="font-bold whitespace-pre block text-center leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
                        >
                          {item.text || "DIGITE SEU TEXTO..."}
                        </span>
                      )}

                      {/* 4 Alças de redimensionamento nos cantos */}
                      {isSelected && (
                        <>
                          {(["nw", "ne", "sw", "se"] as const).map((corner) => {
                            const posClass =
                              corner === "nw"
                                ? "-top-1.5 -left-1.5 cursor-nwse-resize"
                                : corner === "ne"
                                  ? "-top-1.5 -right-1.5 cursor-nesw-resize"
                                  : corner === "sw"
                                    ? "-bottom-1.5 -left-1.5 cursor-nesw-resize"
                                    : "-bottom-1.5 -right-1.5 cursor-nwse-resize";
                            return (
                              <span
                                key={corner}
                                onPointerDown={(e) => handleTextPointerDown(e, item, "resize", corner)}
                                onPointerMove={handleTextPointerMove}
                                onPointerUp={handleTextPointerUp}
                                title="Arraste para redimensionar a fonte"
                                className={`absolute w-3 h-3 bg-slate-950 border border-white rounded-[2px] touch-none ${posClass}`}
                              />
                            );
                          })}
                        </>
                      )}
                    </div>

                    {/* Controles rápidos (+/- tamanho, editar e excluir) */}
                    {isSelected && (
                      <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-0.5 rounded-lg bg-slate-900/95 border border-slate-700 shadow-lg whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAdjustTextSize(item.id, -3);
                          }}
                          className="p-0.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
                          title="Diminuir fonte"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="text-[10px] font-mono font-bold text-slate-300 px-0.5">
                          {item.fontSize}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAdjustTextSize(item.id, 3);
                          }}
                          className="p-0.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
                          title="Aumentar fonte"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingTextId(item.id);
                            }}
                            className="p-0.5 text-sky-300 hover:text-sky-200 hover:bg-slate-800 rounded cursor-pointer ml-0.5"
                            title="Editar texto"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteTextItem(item.id);
                          }}
                          className="p-0.5 text-rose-400 hover:text-rose-300 hover:bg-rose-950/60 rounded cursor-pointer ml-0.5"
                          title="Remover texto"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {!hasSketchContent && textItems.length === 0 && (
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none p-4 text-center gap-2">
                  <div className="p-2.5 rounded-2xl bg-gradient-to-br from-cyan-500/15 to-fuchsia-500/20 border border-cyan-300/35 shadow-[0_0_24px_rgba(34,211,238,0.28)]">
                    <Pencil className="h-7 w-7 text-cyan-300 drop-shadow-[0_0_12px_rgba(232,121,249,0.75)]" />
                  </div>
                  <div className="relative px-5 py-2">
                    <span aria-hidden="true" className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-slate-300/60" />
                    <span aria-hidden="true" className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-slate-300/60" />
                    <span aria-hidden="true" className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-slate-300/60" />
                    <span aria-hidden="true" className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-slate-300/60" />
                    <p className="text-sm sm:text-base font-extrabold italic text-white/95 drop-shadow-[0_2px_10px_rgba(34,211,238,0.35)]">
                      Desenhe aqui o seu projeto
                    </p>
                    <p className="text-[10px] sm:text-xs text-slate-300/80 mt-0.5">
                      Rabisque medidas ou clique em &quot;T&quot; para inserir texto.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-1.5 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
              <span>{hasSketchContent ? "✏️ Esboço pronto" : "Quadro vazio"}</span>
              <span className="text-cyan-400 font-mono">
                {sketchTool === "text" ? "Modo Texto (clique no quadro)" : "Touch & Mouse 100% Preciso"}
              </span>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------------- */}
        {/* COLUNA 2 (CENTRO): MEDIDAS, ACABAMENTOS & DISPLAY DIGITAL               */}
        {/* ----------------------------------------------------------------------- */}
        <section
          className={`${
            expandedPanel === "drawing" || expandedPanel === "items"
              ? "hidden"
              : expandedPanel === "measures"
              ? "w-full flex-1 h-full min-h-0 flex flex-col justify-between gap-2.5 overflow-y-auto"
              : "w-full lg:w-[29%] xl:w-[29%] flex flex-col justify-between gap-2.5 h-auto lg:h-full shrink-0 overflow-visible lg:overflow-hidden"
          } bg-[#060f22]/92 backdrop-blur-xl rounded-2xl border border-cyan-400/50 p-3 shadow-[0_0_26px_rgba(34,211,238,0.16)]`}
        >
          {calcMode === "m2" ? (
            /* Formulário do Modo por m² */
            <div className={`flex-1 min-h-0 space-y-2.5 overflow-y-auto pr-0.5 custom-scrollbar ${expandedPanel === "measures" ? "max-w-3xl w-full mx-auto" : ""}`}>
              <div className="flex items-center justify-between gap-2 border-b border-cyan-400/25 pb-2">
                <span className="text-[11px] font-black text-white uppercase tracking-wider flex items-center gap-1.5 truncate">
                  <Ruler className="h-3.5 w-3.5 text-cyan-300 shrink-0 drop-shadow-[0_0_8px_rgba(34,211,238,0.75)]" />
                  <span className="truncate">2. Medidas & Acabamentos</span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] font-mono font-black text-cyan-200 px-2 py-0.5 rounded-full bg-cyan-950/70 border border-cyan-400/45 truncate max-w-[105px]">
                    {selectedMaterial.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSetExpandedPanel(expandedPanel === "measures" ? null : "measures")}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 border backdrop-blur-md cursor-pointer transition active:scale-95 whitespace-nowrap ${
                      expandedPanel === "measures"
                        ? "bg-gradient-to-r from-cyan-500/90 to-sky-500/90 text-slate-950 border-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.65)]"
                        : "bg-cyan-500/12 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                    }`}
                    title={expandedPanel === "measures" ? "Voltar às 3 Colunas (ESC)" : "Expandir Medidas em Tela Cheia"}
                  >
                    {expandedPanel === "measures" ? (
                      <>
                        <Minimize2 className="h-3 w-3 shrink-0" />
                        <span>Voltar às 3 Colunas</span>
                      </>
                    ) : (
                      <Maximize2 className="h-3 w-3 shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              {/* Grade de 4 inputs compactos */}
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Largura (m)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={width}
                      onChange={(e) => setWidth(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-white outline-none"
                      placeholder="2.50"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] text-slate-500 font-mono">m</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Altura (m)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={height}
                      onChange={(e) => setHeight(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-white outline-none"
                      placeholder="1.50"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] text-slate-500 font-mono">m</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Valor m² (R$)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={customPricePerM2}
                      onChange={(e) => setCustomPricePerM2(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-amber-300 outline-none"
                      placeholder="80.00"
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] text-slate-500 font-mono">R$</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    value={itemQuantity}
                    onChange={(e) => setItemQuantity(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs font-mono font-bold text-cyan-300 outline-none text-center"
                    placeholder="1"
                  />
                </div>
              </div>

              {/* Acabamentos: Ilhós e Estrutura */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800">
                {/* Ilhós */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Ilhós?</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setIlhoses("Sim")}
                      className={`py-1 rounded-lg font-bold text-[10px] border transition cursor-pointer flex items-center justify-center gap-1 ${
                        ilhoses === "Sim"
                          ? "bg-amber-500 text-slate-950 border-amber-400 font-black shadow-sm"
                          : "bg-slate-950 text-slate-400 border-slate-800"
                      }`}
                    >
                      <span>Sim</span>
                      {ilhoses === "Sim" && <Check className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIlhoses("Não")}
                      className={`py-1 rounded-lg font-bold text-[10px] border transition cursor-pointer flex items-center justify-center gap-1 ${
                        ilhoses === "Não"
                          ? "bg-slate-800 text-white border-slate-700 font-black"
                          : "bg-slate-950 text-slate-400 border-slate-800"
                      }`}
                    >
                      <span>Não</span>
                      {ilhoses === "Não" && <Check className="h-3 w-3" />}
                    </button>
                  </div>
                </div>

                {/* Estrutura */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Estrutura?</label>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => setEstrutura("Sim")}
                      className={`py-1 rounded-lg font-bold text-[10px] border transition cursor-pointer flex items-center justify-center gap-1 ${
                        estrutura === "Sim"
                          ? "bg-amber-500 text-slate-950 border-amber-400 font-black shadow-sm"
                          : "bg-slate-950 text-slate-400 border-slate-800"
                      }`}
                    >
                      <span>Sim</span>
                      {estrutura === "Sim" && <Check className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEstrutura("Não")}
                      className={`py-1 rounded-lg font-bold text-[10px] border transition cursor-pointer flex items-center justify-center gap-1 ${
                        estrutura === "Não"
                          ? "bg-slate-800 text-white border-slate-700 font-black"
                          : "bg-slate-950 text-slate-400 border-slate-800"
                      }`}
                    >
                      <span>Não</span>
                      {estrutura === "Não" && <Check className="h-3 w-3" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Campo de valor da estrutura se Sim */}
              {estrutura === "Sim" && (
                <div className="p-2 bg-amber-950/20 border border-amber-500/30 rounded-xl space-y-1">
                  <label className="text-[10px] font-bold text-amber-300 block">Valor da Estrutura (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={structureCost}
                    onChange={(e) => setStructureCost(e.target.value)}
                    className="w-full bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-amber-200 outline-none"
                    placeholder="50.00"
                  />
                </div>
              )}

              {/* Botão Item Avulso posicionado abaixo de Estrutura */}
              <div className="pt-2 border-t border-cyan-400/20 space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setCalcMode("avulso");
                    setTimeout(() => avulsoDescInputRef.current?.focus(), 60);
                  }}
                  className="w-full py-2 px-3 bg-gradient-to-r from-purple-900/80 via-fuchsia-800/70 to-purple-900/80 hover:from-purple-700 hover:via-fuchsia-600 hover:to-purple-700 text-white font-extrabold rounded-full text-xs flex items-center justify-center gap-2 border border-fuchsia-400/70 shadow-[0_0_18px_rgba(192,38,211,0.32)] cursor-pointer transition active:scale-95 group"
                  title="Cadastrar produto ou serviço sem medidas por m² (digitar descrição, valor e quantidade)"
                >
                  <FileText className="h-4 w-4 text-fuchsia-200 group-hover:scale-110 transition shrink-0" />
                  <span className="font-extrabold tracking-wide">Item Avulso (Descrição, Valor e Qtd)</span>
                </button>

                {/* Bloco Compacto: Itens e Serviços Adicionados */}
                <div className="bg-slate-950/85 border border-cyan-400/35 rounded-xl p-2 space-y-1.5 shadow-[0_0_16px_rgba(34,211,238,0.12)]">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[10px] font-black text-cyan-200 flex items-center gap-1 truncate">
                      <Package className="h-3 w-3 text-cyan-400 shrink-0" />
                      <span className="truncate">Itens e Serviços Adicionados</span>
                    </span>
                    <button
                      type="button"
                      onClick={handleAddInlineLine}
                      className="px-2 py-0.5 rounded-full bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/50 text-[10px] font-extrabold flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
                      title="Adicionar nova linha de produto ou serviço"
                    >
                      <Plus className="h-2.5 w-2.5" />
                      <span>Adicionar Linha</span>
                    </button>
                  </div>

                  {/* Lista compacta com rolagem interna suave */}
                  <div className="max-h-36 overflow-y-auto space-y-1.5 pr-0.5 custom-scrollbar">
                    {inlineLines.map((row) => {
                      const rowQty = Math.max(1, parseInt(row.quantity) || 1);
                      const rowPrice = Math.max(0, parseFloat(String(row.unitPrice || "").replace(",", ".")) || 0);
                      const rowTotal = rowQty * rowPrice;
                      return (
                        <div
                          key={row.id}
                          className="bg-[#071126]/95 border border-slate-800 hover:border-cyan-500/40 rounded-lg p-1.5 space-y-1 transition-colors"
                        >
                          <div className="flex items-center gap-1">
                            <input
                              ref={(el) => {
                                inlineDescInputRefs.current[row.id] = el;
                              }}
                              type="text"
                              value={row.description}
                              onFocus={() => {
                                setActiveInlineDescId(row.id);
                                updateInlineDescPosition(row.id);
                              }}
                              onChange={(e) => {
                                handleUpdateInlineLine(row.id, "description", e.target.value);
                                setActiveInlineDescId(row.id);
                                updateInlineDescPosition(row.id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") {
                                  setActiveInlineDescId(null);
                                  setInlineDescRect(null);
                                }
                              }}
                              className="flex-1 min-w-0 bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-md px-2 py-1 text-[10px] text-white font-medium outline-none"
                              placeholder="Descrição do produto/serviço..."
                            />
                            <span
                              className="px-1.5 py-1 rounded-md bg-emerald-950/50 border border-emerald-500/35 text-[10px] font-mono font-black text-emerald-300 shrink-0 tabular-nums"
                              title="Total da linha"
                            >
                              R$ {formatBRL(rowTotal)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleRemoveInlineLine(row.id)}
                              className="p-1 rounded-md text-slate-400 hover:text-rose-400 hover:bg-rose-500/15 shrink-0 cursor-pointer transition"
                              title="Remover linha"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            <div className="relative">
                              <input
                                type="number"
                                min="1"
                                value={row.quantity}
                                onChange={(e) => handleUpdateInlineLine(row.id, "quantity", e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 focus:border-cyan-400 rounded-md pl-7 pr-1.5 py-0.5 text-[10px] font-mono font-bold text-cyan-300 outline-none text-right"
                                placeholder="1"
                                title="Quantidade"
                              />
                              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[8px] font-mono text-slate-500 uppercase pointer-events-none">
                                Qtd
                              </span>
                            </div>

                            <div className="relative">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.unitCost}
                                onChange={(e) => handleUpdateInlineLine(row.id, "unitCost", e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 focus:border-rose-400 rounded-md pl-8 pr-1.5 py-0.5 text-[10px] font-mono font-bold text-rose-300 outline-none text-right"
                                placeholder="0.00"
                                title="Custo Unitário (R$)"
                              />
                              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[8px] font-mono text-slate-500 uppercase pointer-events-none">
                                Custo
                              </span>
                            </div>

                            <div className="relative">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.unitPrice}
                                onChange={(e) => handleUpdateInlineLine(row.id, "unitPrice", e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 focus:border-amber-400 rounded-md pl-8 pr-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-300 outline-none text-right"
                                placeholder="0.00"
                                title="Preço de Venda Unitário (R$)"
                              />
                              <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[8px] font-mono text-slate-500 uppercase pointer-events-none">
                                Venda
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Seletor de Produto Já Cadastrado no SuperDB (com Busca e Autocomplete Exclusivo da Gráfica) */}
                  <div className="pt-1 border-t border-slate-800/80 space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-[9px] font-black uppercase tracking-wider text-cyan-300/90 flex items-center gap-1">
                        <Plus className="h-2.5 w-2.5 text-cyan-400" />
                        <span>Adicionar Produto Já Cadastrado:</span>
                      </label>
                      <span className="text-[8px] font-bold text-cyan-400/80 uppercase tracking-wider bg-cyan-950/60 px-1.5 py-0.5 rounded border border-cyan-800/50">
                        Gráfica
                      </span>
                    </div>
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-cyan-400 pointer-events-none" />
                      <input
                        ref={catalogSearchInputRef}
                        type="text"
                        value={catalogSearchQuery}
                        onFocus={() => {
                          setIsCatalogSearchOpen(true);
                          updateCatalogSearchPosition();
                        }}
                        onClick={() => {
                          setIsCatalogSearchOpen(true);
                          updateCatalogSearchPosition();
                        }}
                        onChange={(e) => {
                          setCatalogSearchQuery(e.target.value);
                          setIsCatalogSearchOpen(true);
                          updateCatalogSearchPosition();
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setIsCatalogSearchOpen(false);
                            setCatalogSearchRect(null);
                          }
                        }}
                        placeholder="Buscar produto da gráfica (ex: adesivo, cartão, banner)..."
                        className="w-full bg-[#060d1f] border border-cyan-500/40 focus:border-cyan-300 rounded-lg pl-7 pr-7 py-1 text-[10px] text-slate-200 placeholder-slate-500 font-medium outline-none transition cursor-text"
                      />
                      {catalogSearchQuery ? (
                        <button
                          type="button"
                          onClick={() => {
                            setCatalogSearchQuery("");
                            catalogSearchInputRef.current?.focus();
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-white rounded cursor-pointer"
                          title="Limpar busca"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setIsCatalogSearchOpen((prev) => !prev);
                            updateCatalogSearchPosition();
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-cyan-400 hover:text-cyan-200 rounded cursor-pointer"
                          title="Ver produtos da gráfica"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Soma Parcial dos Itens + Atalho opcional para lançar só os itens */}
                  <div className="pt-1 border-t border-slate-800/80 flex items-center justify-between gap-2 text-[10px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-slate-400 font-bold truncate">Soma Parcial dos Itens:</span>
                      {pendingInlineBudgetItems.length > 0 && (
                        <button
                          type="button"
                          onClick={handlePushInlineLinesOnly}
                          className="px-1.5 py-0.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 font-extrabold text-[9px] cursor-pointer transition shrink-0"
                          title="Inserir apenas os itens digitados na lista sem adicionar a medida em m²"
                        >
                          + Inserir só itens
                        </button>
                      )}
                    </div>
                    <span className="font-mono font-black text-emerald-300 shrink-0 tabular-nums">
                      R$ {formatBRL(inlineSubtotal)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Formulário do Modo Avulso */
            <form onSubmit={handleAddAvulsoItem} className={`space-y-3 overflow-y-auto pr-0.5 custom-scrollbar ${expandedPanel === "measures" ? "max-w-3xl w-full mx-auto" : ""}`}>
              <div className="flex items-center justify-between gap-2 border-b border-cyan-400/25 pb-2">
                <span className="text-[11px] font-black text-white uppercase tracking-wider flex items-center gap-1.5 truncate">
                  <FileText className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">2. Item Avulso (Sem m²)</span>
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCalcMode("m2")}
                    className="px-2 py-0.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 hover:text-white rounded-full text-[10px] font-bold border border-cyan-400/45 flex items-center gap-1 cursor-pointer transition active:scale-95"
                    title="Voltar para cálculo por medidas m²"
                  >
                    <Ruler className="h-3 w-3 text-cyan-300" />
                    <span className="hidden sm:inline">Medidas (m²)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetExpandedPanel(expandedPanel === "measures" ? null : "measures")}
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 border backdrop-blur-md cursor-pointer transition active:scale-95 whitespace-nowrap ${
                      expandedPanel === "measures"
                        ? "bg-gradient-to-r from-cyan-500/90 to-sky-500/90 text-slate-950 border-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.65)]"
                        : "bg-cyan-500/12 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                    }`}
                    title={expandedPanel === "measures" ? "Voltar às 3 Colunas (ESC)" : "Expandir em Tela Cheia"}
                  >
                    {expandedPanel === "measures" ? (
                      <>
                        <Minimize2 className="h-3 w-3 shrink-0" />
                        <span>Voltar às 3 Colunas</span>
                      </>
                    ) : (
                      <Maximize2 className="h-3 w-3 shrink-0" />
                    )}
                  </button>
                </div>
              </div>

              <div className="space-y-1 relative">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-300 block">Descrição do Produto/Serviço</label>
                  <span className="text-[8px] font-bold text-amber-400/80 uppercase tracking-wider bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-800/50">
                    Gráfica
                  </span>
                </div>
                <input
                  ref={avulsoDescInputRef}
                  type="text"
                  value={avulsoDesc}
                  onFocus={() => {
                    setIsAvulsoDescOpen(true);
                    updateAvulsoDescPosition();
                  }}
                  onChange={(e) => {
                    setAvulsoDesc(e.target.value);
                    setIsAvulsoDescOpen(true);
                    updateAvulsoDescPosition();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setIsAvulsoDescOpen(false);
                      setAvulsoDescRect(null);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Ex: Instalação / Arte Final / Placa PVC"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Valor Unit. (R$)</label>
                  <div className="relative">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={avulsoUnitPrice}
                      onChange={(e) => setAvulsoUnitPrice(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs text-amber-300 font-mono font-bold outline-none"
                      placeholder="100.00"
                      required
                    />
                    <span className="absolute right-2.5 top-2 text-[10px] text-slate-500 font-mono">R$</span>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    value={avulsoQty}
                    onChange={(e) => setAvulsoQty(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs text-cyan-300 font-mono font-bold outline-none text-center"
                    placeholder="1"
                    required
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                <span className="text-[10px] text-slate-500">
                  ✏️ Pode rabiscar medidas no canvas
                </span>
                <button
                  type="button"
                  onClick={() => setCalcMode("m2")}
                  className="text-[10px] text-slate-400 hover:text-amber-400 underline cursor-pointer"
                >
                  ← Cancelar e voltar p/ m²
                </button>
              </div>
            </form>
          )}

          {/* Display Digital do Item Atual & Botão Adicionar ao Orçamento */}
          <div
            className={`p-3 bg-gradient-to-br from-[#071328] via-[#130c2e] to-[#081226] rounded-2xl border border-fuchsia-400/55 shadow-[0_0_24px_rgba(192,38,211,0.22)] space-y-2.5 shrink-0 ${
              expandedPanel === "measures" ? "max-w-3xl w-full mx-auto" : ""
            }`}
          >
            {calcMode === "m2" ? (
              <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono">
                <span>Área: {wNum.toFixed(2)}m × {hNum.toFixed(2)}m</span>
                <span className="font-bold text-cyan-200 bg-cyan-950/75 px-2.5 py-0.5 rounded-full border border-cyan-400/55 shadow-[0_0_10px_rgba(34,211,238,0.25)]">
                  {(area * qtyNum).toFixed(2)} m²
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono">
                <span>Item Avulso: {avulsoQty || 1} un.</span>
                <span className="font-bold text-cyan-300">R$ {parseFloat(avulsoUnitPrice || "0").toFixed(2)}/un</span>
              </div>
            )}

            <div className="text-center py-2.5 bg-gradient-to-r from-[#1a0b38]/90 via-[#2a0c4a]/80 to-[#140e34]/90 rounded-xl border border-fuchsia-400/60 shadow-[inset_0_0_24px_rgba(217,70,239,0.25)]">
              <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-slate-200/90 block">
                PREVISÃO DE VALOR DO ITEM
              </span>
              <span className="font-mono font-black text-2xl md:text-3xl text-amber-300 tracking-tight drop-shadow-[0_0_16px_rgba(251,191,36,0.85)] tabular-nums">
                R$ {(calcMode === "m2" ? totalItemPrice + inlineSubtotal : (parseFloat(avulsoUnitPrice || "0") * parseInt(avulsoQty || "1"))).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              {calcMode === "m2" && inlineSubtotal > 0 && (
                <span className="block text-[9px] font-mono font-bold text-cyan-300 mt-0.5">
                  m²: R$ {formatBRL(totalItemPrice)} + Itens: R$ {formatBRL(inlineSubtotal)}
                </span>
              )}
            </div>

            {editingBudgetItemId ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={calcMode === "m2" ? handleAddBudgetItem : handleAddAvulsoItem}
                  className="flex-1 py-2.5 bg-gradient-to-r from-emerald-400 via-cyan-400 to-emerald-500 hover:brightness-110 text-slate-950 font-black rounded-full text-xs flex items-center justify-center gap-1.5 border border-emerald-200/80 shadow-[0_0_24px_rgba(16,185,129,0.5)] cursor-pointer transition active:scale-95 uppercase tracking-wider"
                >
                  <Check className="h-4 w-4 stroke-[3]" />
                  <span>Salvar Alterações</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelEditBudgetItem}
                  className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-full text-xs border border-slate-600/80 cursor-pointer transition active:scale-95 uppercase tracking-wider"
                  title="Cancelar edição"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={calcMode === "m2" ? handleAddBudgetItem : handleAddAvulsoItem}
                className="w-full py-2.5 bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 hover:brightness-110 text-slate-950 font-black rounded-full text-xs flex items-center justify-center gap-1.5 border border-amber-200/80 shadow-[0_0_24px_rgba(245,158,11,0.55)] cursor-pointer transition active:scale-95 uppercase tracking-wider"
              >
                <Plus className="h-4 w-4 stroke-[3]" />
                <span>Adicionar ao Orçamento</span>
              </button>
            )}
          </div>
        </section>

        {/* ----------------------------------------------------------------------- */}
        {/* COLUNA 3 (DIREITA): LISTA DETALHADA, SOMA TOTAL & BOTÕES PRINCIPAIS     */}
        {/* ----------------------------------------------------------------------- */}
        <section
          className={`${
            expandedPanel === "drawing" || expandedPanel === "measures"
              ? "hidden"
              : expandedPanel === "items"
              ? "w-full flex-1 h-full min-h-0 flex flex-col justify-between"
              : "w-full lg:flex-1 lg:min-w-0 flex flex-col justify-between h-auto lg:h-full"
          } bg-[#060f22]/92 backdrop-blur-xl rounded-2xl border border-cyan-400/50 p-3 shadow-[0_0_28px_rgba(168,85,247,0.16),0_0_20px_rgba(34,211,238,0.12)] overflow-hidden`}
        >
          {/* Cabeçalho da Lista */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-cyan-400/25 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <ShoppingCart className="h-4 w-4 text-amber-400 shrink-0" />
              <h3 className="text-xs font-black text-white uppercase tracking-wider truncate">Itens no Orçamento</h3>
              <span className="px-2 py-0.2 rounded-full bg-amber-400/90 text-slate-950 font-mono text-[11px] font-black shadow-[0_0_10px_rgba(245,158,11,0.5)]">
                {effectiveBudgetItems.length}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {effectiveBudgetItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBudgetItems([]);
                    setInlineLines([createEmptyInlineLine()]);
                    setEditingBudgetItemId(null);
                  }}
                  className="text-[10px] font-bold text-rose-400 hover:underline cursor-pointer"
                >
                  Limpar Todos
                </button>
              )}
              <button
                type="button"
                onClick={() => handleSetExpandedPanel(expandedPanel === "items" ? null : "items")}
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 border backdrop-blur-md cursor-pointer transition active:scale-95 whitespace-nowrap ${
                  expandedPanel === "items"
                    ? "bg-gradient-to-r from-cyan-500/90 to-sky-500/90 text-slate-950 border-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.65)]"
                    : "bg-cyan-500/12 hover:bg-cyan-500/25 text-cyan-200 border-cyan-400/50 shadow-[0_0_12px_rgba(34,211,238,0.2)]"
                }`}
                title={expandedPanel === "items" ? "Voltar às 3 Colunas (ESC)" : "Expandir Itens do Orçamento em Tela Cheia"}
              >
                {expandedPanel === "items" ? (
                  <>
                    <Minimize2 className="h-3 w-3 shrink-0" />
                    <span>Voltar às 3 Colunas</span>
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3 w-3 shrink-0" />
                    <span className="hidden sm:inline">Tela Cheia</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Lista de Itens com Rolagem Interna Limpa */}
          <div className="flex-1 min-h-[140px] lg:min-h-0 overflow-y-auto space-y-2 py-2 pr-1 custom-scrollbar">
            {effectiveBudgetItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-300 text-xs p-4 text-center gap-1.5">
                <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500/15 to-fuchsia-500/20 border border-fuchsia-400/35 shadow-[0_0_24px_rgba(192,38,211,0.28)] mb-1">
                  <ShoppingCart className="h-7 w-7 text-cyan-300 drop-shadow-[0_0_12px_rgba(232,121,249,0.75)]" />
                </div>
                <span className="font-bold text-white/95">Nenhum item adicionado ainda.</span>
                <span className="text-[11px] text-slate-400">
                  Adicione produtos ou digite itens avulsos ao lado.
                </span>
              </div>
            ) : (
              effectiveBudgetItems.map((item, idx) => (
                <div
                  key={item.id}
                  className={`p-2.5 rounded-xl border flex items-center justify-between gap-2.5 shadow-sm transition-colors ${
                    editingBudgetItemId === item.id
                      ? "bg-cyan-950/35 border-cyan-400 ring-1 ring-cyan-400/50"
                      : item.id.startsWith("inline-")
                      ? "bg-slate-950 border-cyan-500/40 hover:border-cyan-400/70"
                      : "bg-slate-950 border-slate-800 hover:border-amber-500/30"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 rounded bg-amber-500/15 text-amber-400 font-mono font-black text-[10px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>

                    {item.dataUrl && item.dataUrl.trim().length > 0 && (
                      <img
                        src={item.dataUrl}
                        alt="Miniatura"
                        className="w-10 h-10 object-cover rounded-lg border border-slate-800 shrink-0 bg-slate-900"
                        title="Esboço"
                      />
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <h4 className="text-xs font-black text-white truncate max-w-[170px] sm:max-w-[220px]">
                        {item.materialName}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        {item.isCustomText ? (
                          <>
                            Qtd: {item.quantity} un. × R$ {item.unitPrice?.toFixed(2)}
                            {Number(item.unitCost || 0) > 0 && (
                              <span className="text-rose-300/90"> | Custo: R$ {Number(item.unitCost).toFixed(2)}</span>
                            )}
                          </>
                        ) : (
                          <>{item.width?.toFixed(2)}m × {item.height?.toFixed(2)}m ({item.area?.toFixed(2)}m²) | Qtd: {item.quantity} | Ilhós: {item.ilhoses} | Est.: {item.estrutura}</>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-xs font-mono font-black text-emerald-400 mr-1">
                      R$ {item.itemTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEditBudgetItem(item)}
                      className={`p-1 rounded cursor-pointer transition-colors ${
                        editingBudgetItemId === item.id
                          ? "text-cyan-300 bg-cyan-500/20"
                          : "text-slate-400 hover:text-cyan-300 hover:bg-cyan-500/10"
                      }`}
                      title="Editar item"
                      aria-label="Editar item"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveBudgetItem(item.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="Remover item"
                      aria-label="Remover item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Seção Inferior Fixa: Soma Total e Botões de Ação */}
          <div className="pt-2.5 border-t border-cyan-400/25 space-y-2 shrink-0">
            {/* Display de Soma Total (Visual Neon Roxo/Magenta) */}
            <div className="flex items-center justify-between px-3.5 py-2.5 bg-gradient-to-r from-[#160b34]/95 via-[#300b4d]/85 to-[#1b0b3c]/95 rounded-xl border border-fuchsia-400/75 shadow-[0_0_22px_rgba(192,38,211,0.34)]">
              <span className="text-xs font-extrabold text-white uppercase tracking-wider">Soma Total do Orçamento</span>
              <span className="text-lg md:text-xl font-mono font-black text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,0.75)] tabular-nums">
                R$ {grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>

            {/* 1. OPÇÕES DE PAGAMENTO NO ORÇAMENTO */}
            <div className="bg-slate-950/95 rounded-xl p-2.5 border border-slate-800 space-y-2 shadow-sm">
              {/* Campo de Sinal / Entrada (R$) + Botão rápido 50% */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-amber-300 uppercase tracking-wider flex items-center justify-between">
                  <span>Valor de Sinal / Entrada (R$)</span>
                  {downPaymentValue > 0 && (
                    <button
                      type="button"
                      onClick={() => setDownPaymentInput("")}
                      className="text-[10px] text-slate-400 hover:text-rose-400 font-semibold cursor-pointer normal-case"
                    >
                      Limpar sinal
                    </button>
                  )}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={downPaymentInput}
                    onChange={(e) => setDownPaymentInput(e.target.value)}
                    placeholder="0,00"
                    className="flex-1 bg-slate-900 border border-amber-500/35 focus:border-amber-400 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono font-bold outline-none"
                    title="Informe o valor de sinal / entrada pago antecipadamente"
                  />
                  <button
                    type="button"
                    disabled={grandTotal <= 0}
                    onClick={() => setDownPaymentInput((grandTotal / 2).toFixed(2))}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 disabled:opacity-40 disabled:cursor-not-allowed text-amber-300 border border-amber-500/45 text-[11px] font-black font-mono cursor-pointer transition active:scale-95 shrink-0"
                    title="Preencher automaticamente 50% da Soma Total"
                  >
                    50%
                  </button>
                </div>
              </div>

              {/* Destaque do Restante na Entrega / Retirada quando houver sinal > 0 */}
              {downPaymentValue > 0 && (
                <div className="px-2.5 py-1.5 bg-amber-500/12 border border-amber-400/50 rounded-lg space-y-0.5 text-xs font-mono">
                  <div className="flex items-center justify-between text-[10px] text-slate-300">
                    <span>Total: R$ {formatBRL(grandTotal)}</span>
                    <span className="text-amber-300 font-bold">Sinal Pago: - R$ {formatBRL(downPaymentValue)}</span>
                  </div>
                  <div className="flex items-center justify-between text-amber-200 font-black pt-0.5 border-t border-amber-400/25">
                    <span>Saldo Restante:</span>
                    <span className="text-sm text-amber-300">
                      R$ {formatBRL(remainingCash)}
                    </span>
                  </div>
                </div>
              )}

              {/* 1º - Opções de Cartão / Parcelamento (1x até 12x) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                <div className="space-y-0.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                    <CreditCard className="h-3 w-3 text-cyan-400" />
                    <span>Valor p/ Cartão (R$)</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={customCardTotal}
                    onChange={(e) => setCustomCardTotal(e.target.value)}
                    placeholder="0,00"
                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono font-bold outline-none"
                    title="Digite o valor exato a ser parcelado no cartão (independente do sinal)"
                  />
                </div>

                <div className="space-y-0.5">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                    Parcelamento (1x a 12x)
                  </label>
                  <select
                    value={installments}
                    onChange={(e) => setInstallments(parseInt(e.target.value) || 1)}
                    className="w-full bg-slate-900 border border-slate-800 focus:border-cyan-500 rounded-lg px-2 py-1.5 text-xs text-white font-bold outline-none cursor-pointer"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((num) => (
                      <option key={num} value={num} className="bg-slate-900 text-white">
                        {num}x de R$ {formatBRL(effectiveCardBase / num)}{num === 1 ? " (Crédito)" : ""}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 1º Destaque: Valor no Cartão de Crédito (Apenas se customCardTotal > 0) */}
              {hasUserEnteredCard && (
                <div className="flex items-center justify-between px-2.5 py-1.5 bg-cyan-950/35 border border-cyan-500/45 rounded-lg text-xs font-mono gap-2">
                  <span className="text-cyan-200 font-bold flex items-center gap-1.5 min-w-0">
                    <span className="text-[9px] bg-cyan-500/25 text-cyan-300 px-1.5 py-0.5 rounded font-black shrink-0">CARTÃO</span>
                    <span className="truncate">
                      Cartão de Crédito: <strong className="text-white">{installments}x de R$ {formatBRL(installmentValue)}</strong>
                    </span>
                  </span>
                  <span className="text-cyan-300/80 text-[10px] text-right shrink-0">
                    Total: R$ {formatBRL(typedCardTotal)}
                  </span>
                </div>
              )}

              {/* 2º Destaque: Valor com Desconto Especial no PIX / Dinheiro (Exibe sempre o Valor Total Cheio) */}
              <div className="px-2.5 py-2 bg-emerald-950/50 border border-emerald-500/55 rounded-lg text-emerald-200 text-xs font-mono shadow-[0_0_12px_rgba(16,185,129,0.18)]">
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="flex items-center gap-1.5 min-w-0">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span className="text-[11px] leading-tight">
                      Com Desconto no PIX ou Dinheiro:
                    </span>
                  </span>
                  <span className="text-sm text-emerald-300 font-black shrink-0">
                    R$ {formatBRL(grandTotal)}
                  </span>
                </div>
              </div>
            </div>

            {/* Botões de Ação: Guardar Orçamento, Baixar PDF (c/ Config) e Enviar para Venda */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleOpenSaveModal}
                disabled={effectiveBudgetItems.length === 0}
                className="py-2.5 bg-gradient-to-r from-amber-500/30 to-yellow-600/30 hover:from-amber-500/45 hover:to-yellow-500/45 disabled:opacity-40 disabled:cursor-not-allowed text-amber-200 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-amber-400/70 shadow-[0_0_16px_rgba(245,158,11,0.28)] cursor-pointer transition active:scale-95 uppercase tracking-wide"
                title="Salvar este orçamento completo para recuperar mais tarde"
              >
                <BookmarkPlus className="h-3.5 w-3.5 text-amber-300" />
                <span>Guardar Orçamento</span>
              </button>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleDownloadPdf()}
                  disabled={effectiveBudgetItems.length === 0}
                  className="flex-1 py-2.5 bg-gradient-to-r from-purple-700/80 via-fuchsia-600/75 to-indigo-600/80 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-white font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-fuchsia-300/65 shadow-[0_0_16px_rgba(192,38,211,0.34)] cursor-pointer transition active:scale-95 uppercase tracking-wide"
                  title="Baixar PDF comercial moderno com croquis e condições de pagamento"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Baixar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditPdfConfig(pdfConfig);
                    setIsPdfConfigOpen(true);
                  }}
                  className="px-2.5 py-2.5 bg-[#08152b]/90 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200 rounded-xl border border-cyan-400/40 shadow-md cursor-pointer transition active:scale-95 shrink-0"
                  title="Configurar dados da empresa e validade no cabeçalho do PDF"
                >
                  <Settings className="h-3.5 w-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleSendToSale()}
                disabled={effectiveBudgetItems.length === 0}
                className="py-2.5 bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black rounded-xl text-xs flex items-center justify-center gap-1.5 border border-emerald-200/70 shadow-[0_0_20px_rgba(16,185,129,0.5)] cursor-pointer transition active:scale-95 uppercase tracking-wide"
                title="Transferir todos os itens e croquis para a tela de Nova Venda"
              >
                <Send className="h-3.5 w-3.5" />
                <span>Enviar para Venda</span>
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Modal Cadastrar Novo Material */}
      {isNewMaterialOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Plus className="h-4 w-4 text-amber-400" />
                <span>Cadastrar Novo Material</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsNewMaterialOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewMaterial} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 block">Nome do Material</label>
                <input
                  type="text"
                  value={newMatName}
                  onChange={(e) => setNewMatName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Ex: Lona 440g, Adesivo Vinil..."
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 block">Valor do m² (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={newMatPrice}
                  onChange={(e) => setNewMatPrice(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold outline-none"
                  placeholder="Ex: 85.00"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewMaterialOpen(false)}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-xl font-bold text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer shadow-lg shadow-amber-900/30"
                >
                  Salvar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Material Existente */}
      {editingMaterial && (
        <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 w-full max-w-sm shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Pencil className="h-4 w-4 text-amber-400" />
                <span>Editar Material</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingMaterial(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditMaterial} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 block">Nome do Material</label>
                <input
                  type="text"
                  value={editMatName}
                  onChange={(e) => setEditMatName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Ex: Banner, Adesivo, Lona..."
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 block">Valor do m² (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={editMatPrice}
                  onChange={(e) => setEditMatPrice(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold outline-none"
                  placeholder="Ex: 80.00"
                  required
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handleDeleteMaterial(editingMaterial.id, editingMaterial.name)}
                  className="px-2.5 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 border border-rose-500/30 rounded-xl font-bold text-xs transition cursor-pointer flex items-center gap-1"
                  title="Excluir este material"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Excluir</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingMaterial(null)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-xl font-bold text-xs transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer shadow-lg shadow-amber-900/30"
                  >
                    Salvar
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Guardar Orçamento */}
      {isSaveModalOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 w-full max-w-md shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <BookmarkPlus className="h-4 w-4 text-amber-400" />
                <span>Guardar Orçamento Atual</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsSaveModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-3 bg-slate-950/80 rounded-xl border border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-400 font-mono">Itens: <strong className="text-white">{effectiveBudgetItems.length}</strong></span>
              <span className="text-xs text-amber-300 font-mono font-bold">Total: R$ {grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
            </div>

            <form onSubmit={handleConfirmSaveOrcamento} className="space-y-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                  <User className="h-3 w-3 text-amber-400" />
                  <span>Nome do Cliente / Identificação *</span>
                </label>
                <input
                  type="text"
                  value={saveClientName}
                  onChange={(e) => setSaveClientName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Ex: Padaria Central, João Silva, Evento Julho..."
                  autoFocus
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1">
                  <Phone className="h-3 w-3 text-cyan-400" />
                  <span>Telefone / WhatsApp (Opcional)</span>
                </label>
                <input
                  type="text"
                  value={saveClientPhone}
                  onChange={(e) => setSaveClientPhone(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Ex: (11) 98765-4321"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-slate-300 block">Observações / Detalhes (Opcional)</label>
                <textarea
                  value={saveNotes}
                  onChange={(e) => setSaveNotes(e.target.value)}
                  rows={2}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none resize-none"
                  placeholder="Ex: Cliente vai confirmar na sexta-feira..."
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSaveModalOpen(false)}
                  className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-xl font-bold text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingOrcamento}
                  className="px-4 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 disabled:opacity-50 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer shadow-lg shadow-amber-900/30 flex items-center gap-1.5"
                >
                  <Save className={`h-3.5 w-3.5 ${isSavingOrcamento ? "animate-spin" : ""}`} />
                  <span>{isSavingOrcamento ? "Salvando..." : "Salvar Orçamento"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Orçamentos Guardados */}
      {isSavedListOpen && (
        <div className="fixed inset-0 z-[120] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-scaleUp">
            {/* Cabeçalho do Modal */}
            <div className="p-4 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-300">
                  <FolderOpen className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <span>Orçamentos Guardados</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      {savedOrcamentos.length} {savedOrcamentos.length === 1 ? "salvo" : "salvos"}
                    </span>
                  </h3>
                  <p className="text-[10px] text-slate-400">Recupere, edite, baixe PDF ou envie qualquer orçamento direto para a venda</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => loadOrcamentosFromDb(false)}
                  disabled={isLoadingOrcamentos}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-amber-300 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  title="Atualizar lista do banco"
                >
                  <RotateCcw className={`h-4 w-4 ${isLoadingOrcamentos ? "animate-spin" : ""}`} />
                </button>
                <button
                  type="button"
                  onClick={() => setIsSavedListOpen(false)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Barra de Busca */}
            <div className="p-3 border-b border-slate-800/80 bg-slate-950/50 shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={savedSearchTerm}
                  onChange={(e) => setSavedSearchTerm(e.target.value)}
                  placeholder="Buscar por nome do cliente, telefone ou material..."
                  className="w-full bg-slate-900 border border-slate-800 focus:border-amber-500 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white outline-none"
                />
              </div>
            </div>

            {/* Lista com Rolagem */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3 custom-scrollbar">
              {(() => {
                const term = savedSearchTerm.toLowerCase().trim();
                const filtered = savedOrcamentos.filter((orc) => {
                  if (!term) return true;
                  const matchClient = orc.clientName.toLowerCase().includes(term);
                  const matchPhone = orc.clientPhone ? orc.clientPhone.toLowerCase().includes(term) : false;
                  const matchItems = orc.items.some(i => i.materialName.toLowerCase().includes(term));
                  return matchClient || matchPhone || matchItems;
                });

                if (savedOrcamentos.length === 0) {
                  return (
                    <div className="py-12 flex flex-col items-center justify-center text-center text-slate-500 space-y-2">
                      <FolderOpen className="h-12 w-12 text-slate-700" />
                      <p className="text-sm font-bold text-slate-400">Nenhum orçamento guardado ainda</p>
                      <p className="text-xs text-slate-500 max-w-xs">
                        Adicione itens no orçamento e clique em <strong>"Guardar Orçamento"</strong> para consultar ou reabrir quando o cliente voltar.
                      </p>
                    </div>
                  );
                }

                if (filtered.length === 0) {
                  return (
                    <div className="py-8 text-center text-slate-500 text-xs font-mono">
                      Nenhum orçamento encontrado para "{savedSearchTerm}".
                    </div>
                  );
                }

                return filtered.map((saved) => (
                  <div
                    key={saved.id}
                    className="bg-slate-950/90 border border-slate-800 hover:border-amber-500/40 rounded-xl p-3.5 space-y-3 transition-colors shadow-sm"
                  >
                    {/* Linha 1: Cliente, Telefone, Data e Total */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-xs">
                          {saved.clientName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="text-xs font-black text-white">{saved.clientName}</h4>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400 font-mono">
                            {saved.clientPhone && (
                              <span className="flex items-center gap-1 text-cyan-300">
                                <Phone className="h-2.5 w-2.5" />
                                <span>{saved.clientPhone}</span>
                              </span>
                            )}
                            <span className="flex items-center gap-1 text-slate-500">
                              <Calendar className="h-2.5 w-2.5" />
                              <span>{new Date(saved.createdAt).toLocaleDateString("pt-BR")} às {new Date(saved.createdAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right space-y-0.5">
                        <span className="text-[10px] text-slate-500 block uppercase font-mono">Valor Total</span>
                        <span className="text-sm font-mono font-black text-emerald-400 block">
                          R$ {saved.totalAmount.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                        </span>
                        {saved.downPayment !== undefined && saved.downPayment > 0 && (
                          <div className="text-[10px] font-mono space-y-0.5 pt-0.5">
                            <div className="text-amber-300 font-bold">
                              Sinal / Entrada: R$ {saved.downPayment.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                            </div>
                            <div className="text-cyan-300 font-bold">
                              Restante a Pagar: R$ {Math.max(0, saved.totalAmount - saved.downPayment).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Linha 2: Resumo dos Itens e Miniaturas dos Croquis */}
                    <div className="bg-slate-900/80 rounded-lg p-2 border border-slate-800/80 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                        <span>{saved.items.length} {saved.items.length === 1 ? "item cadastrado" : "itens cadastrados"}:</span>
                        {saved.notes && (
                          <span className="text-amber-400/80 italic truncate max-w-[200px]">Obs: {saved.notes}</span>
                        )}
                      </div>
                      <div className="space-y-1">
                        {saved.items.map((it, i) => (
                          <div key={it.id || i} className="flex items-center justify-between text-[11px] text-slate-300 font-mono gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 truncate">
                              {it.dataUrl && (
                                <img src={it.dataUrl} alt="Croqui" className="w-5 h-5 rounded border border-slate-800 object-cover shrink-0 bg-slate-950" />
                              )}
                              <span className="truncate">
                                {i + 1}. {it.materialName} ({it.isCustomText ? `${it.quantity} un.` : `${it.width?.toFixed(2)}m × ${it.height?.toFixed(2)}m`})
                              </span>
                            </div>
                            <span className="font-bold text-slate-200 shrink-0">R$ {it.itemTotal.toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Linha 3: Ações Rápidas */}
                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1 border-t border-slate-900">
                      <button
                        type="button"
                        onClick={() => handleDeleteSavedOrcamento(saved.id, saved.clientName)}
                        className="px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 rounded-lg text-[11px] font-bold border border-rose-500/25 transition flex items-center gap-1 cursor-pointer mr-auto"
                        title="Excluir este orçamento guardado"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Excluir</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(saved.items, saved.clientName, saved.cardTotal, saved.installments, saved.downPayment)}
                        className="px-2.5 py-1 bg-slate-800 hover:bg-slate-750 text-cyan-300 rounded-lg text-[11px] font-bold border border-slate-700 transition flex items-center gap-1 cursor-pointer"
                        title="Baixar PDF deste cliente"
                      >
                        <Download className="h-3 w-3" />
                        <span>PDF</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleLoadSavedOrcamento(saved)}
                        className="px-3 py-1 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 rounded-lg text-[11px] font-black border border-amber-500/40 transition flex items-center gap-1 cursor-pointer"
                        title="Carregar para visualização e edição nesta tela"
                      >
                        <Edit3 className="h-3 w-3" />
                        <span>Carregar / Editar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setIsSavedListOpen(false);
                          handleSendToSale(saved.items, { name: saved.clientName, phone: saved.clientPhone }, saved.downPayment);
                        }}
                        className="px-3.5 py-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-lg text-[11px] font-black shadow-md shadow-emerald-950/40 transition flex items-center gap-1 cursor-pointer"
                        title="Enviar este orçamento guardado direto para a tela de Venda"
                      >
                        <Send className="h-3 w-3" />
                        <span>Enviar p/ Venda</span>
                      </button>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </div>
      )}
      {/* Modal Configurar Cabeçalho do PDF */}
      {isPdfConfigOpen && (
        <div className="fixed inset-0 z-[130] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-5 w-full max-w-md shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white flex items-center gap-2">
                <Settings className="h-4 w-4 text-amber-400" />
                <span>Dados da Empresa no Cabeçalho do PDF</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsPdfConfigOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-[11px] text-slate-400">
              Personalize o nome da gráfica, contatos, CNPJ, endereço e validade que serão impressos no cabeçalho do PDF.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                savePdfConfig(editPdfConfig);
              }}
              className="space-y-3"
            >
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-300 block">Nome da Gráfica / Razão</label>
                <input
                  type="text"
                  value={editPdfConfig.companyName}
                  onChange={(e) => setEditPdfConfig({ ...editPdfConfig, companyName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                  placeholder="GRÁFICA TOP PRINT"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">WhatsApp Comercial</label>
                  <input
                    type="text"
                    value={editPdfConfig.whatsapp}
                    onChange={(e) => setEditPdfConfig({ ...editPdfConfig, whatsapp: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                    placeholder="(11) 99999-8888"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Telefone Fixo</label>
                  <input
                    type="text"
                    value={editPdfConfig.phone}
                    onChange={(e) => setEditPdfConfig({ ...editPdfConfig, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                    placeholder="(11) 3333-4444"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">CNPJ / CPF</label>
                  <input
                    type="text"
                    value={editPdfConfig.cnpj}
                    onChange={(e) => setEditPdfConfig({ ...editPdfConfig, cnpj: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                    placeholder="12.345.678/0001-90"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Validade do Orçamento</label>
                  <input
                    type="text"
                    value={editPdfConfig.validity}
                    onChange={(e) => setEditPdfConfig({ ...editPdfConfig, validity: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                    placeholder="15 dias"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-300 block">Endereço Completo</label>
                <input
                  type="text"
                  value={editPdfConfig.address}
                  onChange={(e) => setEditPdfConfig({ ...editPdfConfig, address: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Rua / Av., Número - Bairro - Cidade/UF"
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const fullAddr = company
                      ? [company.address, company.number, company.neighborhood, company.city && company.state ? `${company.city}/${company.state}` : company.city]
                          .filter(Boolean)
                          .join(", ")
                      : "Av. Principal, 1000 - Centro";
                    setEditPdfConfig({
                      companyName: company?.tradingName || "GRÁFICA TOP PRINT",
                      phone: company?.phone || "(11) 3333-4444",
                      whatsapp: company?.phone || "(11) 99999-8888",
                      address: fullAddr || "São Paulo - SP",
                      cnpj: company?.cnpjCpf || "12.345.678/0001-90",
                      validity: "15 dias",
                    });
                  }}
                  className="text-[10px] text-slate-400 hover:text-amber-300 underline cursor-pointer"
                >
                  Restaurar Padrão
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPdfConfigOpen(false)}
                    className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-xl font-bold text-xs transition cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer shadow-lg shadow-amber-900/30 flex items-center gap-1.5"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Salvar Dados</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dropdown Autocomplete de Sugestões para Descrição do Item Avulso */}
      {activeInlineDescId && inlineDescRect && inlineDescSuggestions.length > 0 && (
        <div
          ref={inlineDescDropdownRef}
          style={{
            position: "fixed",
            top: inlineDescRect.top,
            left: inlineDescRect.left,
            width: Math.min(inlineDescRect.width, window.innerWidth - inlineDescRect.left - 16),
            maxWidth: "420px",
            zIndex: 9999,
          }}
          className="bg-slate-950/98 backdrop-blur-md border border-cyan-500/70 rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_20px_rgba(34,211,238,0.2)] overflow-hidden max-h-60 overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-3 py-1.5 bg-slate-900/95 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-cyan-400" />
              <span>Produtos da Gráfica</span>
            </span>
            <span className="text-slate-400 font-normal text-[9px]">Clique para preencher Custo e Venda</span>
          </div>
          {inlineDescSuggestions.map((prod) => (
            <button
              key={prod.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                handleSelectInlineSuggestion(activeInlineDescId, prod);
              }}
              className="w-full px-3 py-2 text-left hover:bg-cyan-950/60 border-b border-slate-800/60 last:border-b-0 flex items-center justify-between gap-3 cursor-pointer transition group"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white group-hover:text-cyan-200 truncate">
                  {prod.description}
                </p>
                <p className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5">
                  <span className="text-rose-400/90 font-semibold">Custo: R$ {formatBRL(Number(prod.costPrice || 0))}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">Estoque: {prod.currentStock ?? 0}</span>
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xs font-mono font-black text-emerald-400">
                  R$ {formatBRL(Number(prod.salePrice || 0))}
                </span>
                <span className="block text-[8px] font-mono text-slate-500 uppercase">Venda</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Dropdown Autocomplete do Seletor + Adicionar Produto Já Cadastrado */}
      {isCatalogSearchOpen && catalogSearchRect && (
        <div
          ref={catalogSearchDropdownRef}
          style={{
            position: "fixed",
            top: catalogSearchRect.top,
            left: catalogSearchRect.left,
            width: Math.min(catalogSearchRect.width, window.innerWidth - catalogSearchRect.left - 16),
            maxWidth: "440px",
            zIndex: 9999,
          }}
          className="bg-slate-950/98 backdrop-blur-md border border-cyan-500/70 rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_20px_rgba(34,211,238,0.2)] overflow-hidden max-h-60 overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-3 py-1.5 bg-slate-900/95 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-cyan-300 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Package className="h-3 w-3 text-cyan-400" />
              <span>Produtos da Gráfica ({catalogSearchSuggestions.length})</span>
            </span>
            <span className="text-slate-400 font-normal text-[9px]">Clique para adicionar na linha</span>
          </div>

          {catalogSearchSuggestions.length === 0 ? (
            <div className="px-3 py-3 text-center text-[10px] text-slate-400">
              Nenhum produto da gráfica encontrado com &quot;{catalogSearchQuery}&quot;
            </div>
          ) : (
            catalogSearchSuggestions.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectCatalogSearchProduct(prod);
                }}
                className="w-full px-3 py-2 text-left hover:bg-cyan-950/60 border-b border-slate-800/60 last:border-b-0 flex items-center justify-between gap-3 cursor-pointer transition group"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white group-hover:text-cyan-200 truncate">
                    {prod.description}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5">
                    <span className="text-rose-400/90 font-semibold">Custo: R$ {formatBRL(Number(prod.costPrice || 0))}</span>
                    <span className="text-slate-600">·</span>
                    <span className="text-slate-400">Estoque: {prod.currentStock ?? 0}</span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-xs font-mono font-black text-emerald-400">
                    R$ {formatBRL(Number(prod.salePrice || 0))}
                  </span>
                  <span className="block text-[8px] font-mono text-slate-500 uppercase">Venda</span>
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Dropdown Autocomplete de Sugestões para Descrição no Modo Avulso */}
      {isAvulsoDescOpen && avulsoDescRect && avulsoDescSuggestions.length > 0 && (
        <div
          ref={avulsoDropdownRef}
          style={{
            position: "fixed",
            top: avulsoDescRect.top,
            left: avulsoDescRect.left,
            width: Math.min(avulsoDescRect.width, window.innerWidth - avulsoDescRect.left - 16),
            maxWidth: "420px",
            zIndex: 9999,
          }}
          className="bg-slate-950/98 backdrop-blur-md border border-amber-500/70 rounded-xl shadow-[0_16px_40px_rgba(0,0,0,0.85),0_0_20px_rgba(245,158,11,0.2)] overflow-hidden max-h-60 overflow-y-auto animate-in fade-in zoom-in-95 duration-100"
        >
          <div className="px-3 py-1.5 bg-slate-900/95 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3 w-3 text-amber-400" />
              <span>Produtos da Gráfica</span>
            </span>
            <span className="text-slate-400 font-normal text-[9px]">Clique para preencher</span>
          </div>
          {avulsoDescSuggestions.map((prod) => (
            <button
              key={prod.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                setAvulsoDesc(prod.description);
                setAvulsoUnitPrice(String(Number(prod.salePrice || 0)));
                setIsAvulsoDescOpen(false);
                setAvulsoDescRect(null);
                addToast(
                  `"${prod.description}" selecionado! Venda: R$ ${formatBRL(Number(prod.salePrice || 0))} · Custo: R$ ${formatBRL(Number(prod.costPrice || 0))}`,
                  "success"
                );
              }}
              className="w-full px-3 py-2 text-left hover:bg-amber-950/40 border-b border-slate-800/60 last:border-b-0 flex items-center justify-between gap-3 cursor-pointer transition group"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-white group-hover:text-amber-200 truncate">
                  {prod.description}
                </p>
                <p className="text-[10px] text-slate-400 font-mono flex items-center gap-2 mt-0.5">
                  <span className="text-rose-400/90 font-semibold">Custo: R$ {formatBRL(Number(prod.costPrice || 0))}</span>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-400">Estoque: {prod.currentStock ?? 0}</span>
                </p>
              </div>
              <div className="text-right shrink-0">
                <span className="text-xs font-mono font-black text-amber-300">
                  R$ {formatBRL(Number(prod.salePrice || 0))}
                </span>
                <span className="block text-[8px] font-mono text-slate-500 uppercase">Venda</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
