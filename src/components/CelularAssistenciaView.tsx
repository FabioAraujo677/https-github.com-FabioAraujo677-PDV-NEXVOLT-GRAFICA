import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  Eraser,
  FileDown,
  FileText,
  Grid3x3,
  KeyRound,
  Lock,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  User as UserIcon,
  Wrench,
  X,
} from "lucide-react";
import {
  CatalogProduct,
  CelularOsData,
  CelularQuickShortcut,
  CompanyProfile,
  PrinterFormat,
  ProductSaleItem,
  Sale,
  User,
} from "../types";
import { emitGlobalToast } from "../utils/globalFeedback";
import {
  getSavedPrinterFormat,
  isThermalPrinterFormat,
} from "../utils/thermalPrint";
import {
  generateCelularOsPdf,
  printThermalCelularOsReceipt,
} from "../utils/celularOsPdfHelper";
import {
  dbGetQuickSales,
  dbSaveAllQuickSales,
  dbSaveCatalogProduct,
  dbSaveCompanyProfile,
  isSuperDbConfigured,
  notifyRealtimeSync,
  resolveCompanyId,
} from "../superdb";
import {
  loadProductMetaMap,
  resolveProductSegment,
  saveProductMetaMap,
} from "../utils/productCategories";
import { setProductSegmentInCache } from "../utils/segmentStorage";

interface CelularAssistenciaViewProps {
  catalogProducts: CatalogProduct[];
  setCatalogProducts: React.Dispatch<React.SetStateAction<CatalogProduct[]>>;
  company: CompanyProfile | null;
  onCompanyUpdate?: (updated: Partial<CompanyProfile>) => void;
  currentUser: User | null;
  existingSales: Sale[];
  isGlobalRegisterOpen: boolean;
  onRequestOpenRegister: () => void;
  onSaleSaved: (sale: Sale) => Promise<boolean>;
  onBudgetSaved?: (budget: Sale) => Promise<boolean>;
  onBackToSales: () => void;
  addToast: (
    message: string,
    type?: "success" | "info" | "warning" | "error" | "goal" | "sale"
  ) => void;
}

interface OsServiceLine {
  id: string;
  productId?: string;
  description: string;
  quantity: number;
  unitCost: number;
  unitValue: number;
}

const PHYSICAL_CHECKLIST_OPTIONS = [
  "Arranhado",
  "Trincado",
  "Desligado",
  "Sem Bateria",
  "Sem Chip",
  "Sem Cartão",
] as const;

const QUICK_DEFECT_CHIPS = [
  "Tela Quebrada",
  "Não Liga",
  "Não Carrega",
  "Bateria Viciada",
  "Molhou / Oxidação",
  "Sem Sinal / Chip",
  "Alto-Falante / Mic",
  "Software / Conta",
];

const DEFAULT_CELULAR_QUICK_SHORTCUTS: CelularQuickShortcut[] = [
  { id: "cel-default-1", label: "+ Película 3D", desc: "Película 3D (Aplicada)", unitValue: 35, unitCost: 6 },
  { id: "cel-default-2", label: "+ Capinha", desc: "Capinha Protetora", unitValue: 45, unitCost: 12 },
  { id: "cel-default-3", label: "+ Cabo/Carregador", desc: "Cabo / Carregador Turbo", unitValue: 65, unitCost: 22 },
  { id: "cel-default-4", label: "+ Fone de Ouvido", desc: "Fone de Ouvido", unitValue: 55, unitCost: 18 },
  { id: "cel-default-5", label: "+ Conector Carga", desc: "Troca Conector de Carga", unitValue: 140, unitCost: 30 },
  { id: "cel-default-6", label: "+ Bateria", desc: "Troca de Bateria", unitValue: 160, unitCost: 55 },
  { id: "cel-default-7", label: "+ Troca de Tela", desc: "Troca de Tela / Display", unitValue: 280, unitCost: 110 },
];

const WARRANTY_OPTIONS = ["90 dias", "30 dias", "7 dias", "Sem garantia"] as const;

const parseMoney = (raw: string): number => {
  const cleaned = String(raw || "")
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const parsed = parseFloat(normalized);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
};

const formatBRL = (val: number): string => {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export function CelularAssistenciaView({
  catalogProducts,
  setCatalogProducts,
  company,
  onCompanyUpdate,
  currentUser,
  existingSales,
  isGlobalRegisterOpen,
  onRequestOpenRegister,
  onSaleSaved,
  onBudgetSaved,
  onBackToSales,
  addToast,
}: CelularAssistenciaViewProps) {
  const [osMode, setOsMode] = useState<"venda_os" | "orcamento_os">("venda_os");
  // Cliente
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");

  // Ficha de Entrada do Aparelho (OS)
  const [deviceModel, setDeviceModel] = useState("");
  const [deviceImei, setDeviceImei] = useState("");
  const [hasInvoice, setHasInvoice] = useState<"Sim" | "Não">("Não");
  const [underWarranty, setUnderWarranty] = useState<"Sim" | "Não">("Não");
  const [serviceWarranty, setServiceWarranty] =
    useState<(typeof WARRANTY_OPTIONS)[number]>("90 dias");
  const [numericPassword, setNumericPassword] = useState("");
  const [patternPoints, setPatternPoints] = useState<number[]>([]);
  const [physicalChecklist, setPhysicalChecklist] = useState<string[]>([]);
  const [physicalOther, setPhysicalOther] = useState("");
  const [reportedDefect, setReportedDefect] = useState("");

  const [deliveryDate, setDeliveryDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [deliveredNow, setDeliveredNow] = useState(false);

  // Peças, Serviços & Acessórios
  const [partSearch, setPartSearch] = useState("");
  const [lines, setLines] = useState<OsServiceLine[]>([
    {
      id: `os-init-${Date.now()}`,
      description: "",
      quantity: 1,
      unitCost: 0,
      unitValue: 0,
    },
  ]);

  // Pagamento
  const [discountInput, setDiscountInput] = useState("");
  const [paidAmountInput, setPaidAmountInput] = useState("");
  const [payFullTotal, setPayFullTotal] = useState(true);
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "dinheiro" | "cartão">("pix");
  const [amountReceivedInput, setAmountReceivedInput] = useState("");

  const [selectedPrintFormat, setSelectedPrintFormat] = useState<PrinterFormat>(() =>
    getSavedPrinterFormat(company)
  );
  const [isSaving, setIsSaving] = useState(false);
  const [lastSavedSale, setLastSavedSale] = useState<Sale | null>(null);
  const [completedSaleModal, setCompletedSaleModal] = useState<Sale | null>(null);

  const clientInputRef = useRef<HTMLInputElement | null>(null);
  const patternCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Draw connecting lines on the 9-point pattern canvas whenever patternPoints changes
  useEffect(() => {
    const canvas = patternCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (patternPoints.length < 2) return;

    const getCenter = (pt: number) => {
      const idx = pt - 1;
      const row = Math.floor(idx / 3);
      const col = idx % 3;
      const padding = 28;
      const step = (w - padding * 2) / 2;
      return {
        x: padding + col * step,
        y: padding + row * step,
      };
    };

    ctx.save();
    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.shadowColor = "rgba(168, 85, 247, 0.75)";
    ctx.shadowBlur = 10;

    ctx.beginPath();
    patternPoints.forEach((pt, i) => {
      const pos = getCenter(pt);
      if (i === 0) ctx.moveTo(pos.x, pos.y);
      else ctx.lineTo(pos.x, pos.y);
    });
    ctx.stroke();
    ctx.restore();
  }, [patternPoints]);

  const handlePatternDotClick = (pt: number) => {
    setPatternPoints((prev) => {
      if (prev.includes(pt)) {
        // Clicking the last point undoes the last step; otherwise ignore duplicate
        if (prev[prev.length - 1] === pt) {
          return prev.slice(0, -1);
        }
        return prev;
      }
      return [...prev, pt];
    });
  };

  const companyScopeId = useMemo(
    () => resolveCompanyId(currentUser || company?.company_id || ""),
    [currentUser, company?.company_id]
  );

  const shortcutStorageKey = useMemo(
    () => (companyScopeId ? `NUCLEO_CELULAR_QUICK_SHORTCUTS_${companyScopeId}` : ""),
    [companyScopeId]
  );

  const [quickShortcuts, setQuickShortcuts] = useState<CelularQuickShortcut[]>(() => {
    if (Array.isArray(company?.celularQuickShortcuts)) {
      return company.celularQuickShortcuts;
    }
    const initScope = resolveCompanyId(currentUser || company?.company_id || "");
    if (!initScope) return DEFAULT_CELULAR_QUICK_SHORTCUTS;
    try {
      const saved = localStorage.getItem(`NUCLEO_CELULAR_QUICK_SHORTCUTS_${initScope}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return DEFAULT_CELULAR_QUICK_SHORTCUTS;
  });

  useEffect(() => {
    if (Array.isArray(company?.celularQuickShortcuts)) {
      setQuickShortcuts(company.celularQuickShortcuts);
      if (shortcutStorageKey) {
        try {
          localStorage.setItem(
            shortcutStorageKey,
            JSON.stringify(company.celularQuickShortcuts)
          );
        } catch {}
      }
    }
  }, [company?.celularQuickShortcuts, shortcutStorageKey]);

  useEffect(() => {
    if (!isSuperDbConfigured() || !companyScopeId || companyScopeId === "global") return;
    let cancelled = false;
    const loadFromQuickSales = async () => {
      try {
        const dbRows = await dbGetQuickSales(companyScopeId, "Celular");
        if (cancelled || !Array.isArray(dbRows) || dbRows.length === 0) return;
        const mapped: CelularQuickShortcut[] = dbRows.map((row: any) => {
          const desc = String(row.description || row.name || "").replace(/^\+\s*/, "").trim();
          const rawLabel = String(row.name || "").trim();
          return {
            id: String(row.id),
            label: rawLabel.startsWith("+") ? rawLabel : `+ ${desc}`,
            desc,
            unitValue: Number(row.price || 0),
            unitCost: Number(row.cost || 0),
          };
        });
        if (!Array.isArray(company?.celularQuickShortcuts) || company.celularQuickShortcuts.length === 0) {
          setQuickShortcuts(mapped);
          if (shortcutStorageKey) {
            try {
              localStorage.setItem(shortcutStorageKey, JSON.stringify(mapped));
            } catch {}
          }
        }
      } catch {}
    };
    void loadFromQuickSales();
    return () => {
      cancelled = true;
    };
  }, [companyScopeId, company?.celularQuickShortcuts, shortcutStorageKey]);

  const [isEditingShortcuts, setIsEditingShortcuts] = useState(false);
  const [shortcutModalOpen, setShortcutModalOpen] = useState(false);
  const [editingShortcutId, setEditingShortcutId] = useState<string | null>(null);
  const [shortcutNameInput, setShortcutNameInput] = useState("");
  const [shortcutCostInput, setShortcutCostInput] = useState("");
  const [shortcutPriceInput, setShortcutPriceInput] = useState("");
  const [savingShortcut, setSavingShortcut] = useState(false);

  // Autocomplete por linha (filtrado para segmento: 'Celular')
  const [activeAutocompleteLineId, setActiveAutocompleteLineId] = useState<string | null>(null);
  const [autocompleteRect, setAutocompleteRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const lineDescInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const updateAutocompletePosition = (lineId: string) => {
    const el = lineDescInputRefs.current[lineId];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setAutocompleteRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 280),
    });
  };

  useEffect(() => {
    if (!activeAutocompleteLineId) return;
    const syncPos = () => updateAutocompletePosition(activeAutocompleteLineId);
    window.addEventListener("scroll", syncPos, true);
    window.addEventListener("resize", syncPos);
    return () => {
      window.removeEventListener("scroll", syncPos, true);
      window.removeEventListener("resize", syncPos);
    };
  }, [activeAutocompleteLineId]);

  const persistQuickShortcuts = async (nextShortcuts: CelularQuickShortcut[]) => {
    setQuickShortcuts(nextShortcuts);
    if (shortcutStorageKey) {
      try {
        localStorage.setItem(shortcutStorageKey, JSON.stringify(nextShortcuts));
      } catch {}
    }
    onCompanyUpdate?.({ celularQuickShortcuts: nextShortcuts });
    if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
      if (company) {
        await dbSaveCompanyProfile(companyScopeId, {
          ...company,
          celularQuickShortcuts: nextShortcuts,
        }).catch((err) => {
          console.warn("Erro ao salvar atalhos da O.S. no SuperDB:", err);
        });
      }
      const quickSalesPayload = nextShortcuts.map((sc) => ({
        id: sc.id,
        description: sc.desc || sc.label.replace(/^\+\s*/, "").trim(),
        name: sc.label,
        price: Number(sc.unitValue || 0),
        cost: Number(sc.unitCost || 0),
        category: "Celular",
        segmento: "Celular" as const,
        segment: "Celular" as const,
      }));
      await dbSaveAllQuickSales(quickSalesPayload, companyScopeId, "Celular").catch((err) => {
        console.warn("Erro ao sincronizar atalhos de Celular em quick_sales:", err);
      });
    }
  };

  const openNewShortcutModal = () => {
    setEditingShortcutId(null);
    setShortcutNameInput("");
    setShortcutCostInput("");
    setShortcutPriceInput("");
    setShortcutModalOpen(true);
  };

  const openEditShortcutModal = (shortcut: CelularQuickShortcut) => {
    setEditingShortcutId(shortcut.id);
    setShortcutNameInput(shortcut.desc || shortcut.label.replace(/^\+\s*/, ""));
    setShortcutCostInput(String(shortcut.unitCost ?? 0));
    setShortcutPriceInput(String(shortcut.unitValue ?? 0));
    setShortcutModalOpen(true);
  };

  const handleDeleteQuickShortcut = async (shortcut: CelularQuickShortcut) => {
    const nextList = quickShortcuts.filter((s) => s.id !== shortcut.id);
    await persistQuickShortcuts(nextList);
    addToast(`Atalho "${shortcut.desc || shortcut.label}" removido.`, "info");
  };

  const handleSaveShortcutModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingShortcut) return;
    const cleanDesc = shortcutNameInput.trim().replace(/^\+\s*/, "").trim();
    if (!cleanDesc) {
      addToast("Informe o nome do atalho.", "error");
      return;
    }
    const costVal = parseMoney(shortcutCostInput);
    const saleVal = parseMoney(shortcutPriceInput);
    const cleanLabel = `+ ${cleanDesc}`;

    setSavingShortcut(true);
    try {
      const existingShortcut = editingShortcutId
        ? quickShortcuts.find((s) => s.id === editingShortcutId)
        : undefined;

      // Salva/atualiza também na aba Produtos com segmento 'Celular'
      const descLower = cleanDesc.toLowerCase();
      const metaMap = loadProductMetaMap(companyScopeId);
      const existingCatalogMatch = (Array.isArray(catalogProducts) ? catalogProducts : []).find(
        (p) =>
          (existingShortcut?.productId && String(p.id) === String(existingShortcut.productId)) ||
          (resolveProductSegment(p, metaMap, companyScopeId) === "Celular" &&
            String(p.description || "").trim().toLowerCase() === descLower)
      );

      let linkedProductId = existingCatalogMatch?.id || existingShortcut?.productId;

      if (!existingShortcut || !existingCatalogMatch) {
        const prodId =
          linkedProductId ||
          `CEL${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
        const newProduct: CatalogProduct = {
          id: prodId,
          description: cleanDesc,
          costPrice: costVal,
          salePrice: saleVal,
          profit: Number((saleVal - costVal).toFixed(2)),
          minStock: existingCatalogMatch?.minStock ?? 0,
          currentStock: existingCatalogMatch?.currentStock ?? 0,
          category: existingCatalogMatch?.category || "Assistência / Celular",
          categoria: existingCatalogMatch?.categoria || "Assistência / Celular",
          segmento: "Celular",
          segment: "Celular",
          status: "ativo",
          is_draft: false,
        };

        setProductSegmentInCache(companyScopeId, prodId, "Celular");
        saveProductMetaMap(companyScopeId, {
          ...metaMap,
          [prodId]: {
            ...(metaMap[prodId] || {}),
            category: newProduct.category,
            segmento: "Celular",
          },
        });

        if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
          await dbSaveCatalogProduct(newProduct, companyScopeId).catch((err) => {
            console.warn("Erro ao salvar produto do atalho no SuperDB:", err);
          });
          notifyRealtimeSync(companyScopeId, "products_updated", { id: prodId });
        }

        setCatalogProducts((prev) => {
          const list = Array.isArray(prev) ? prev : [];
          const hasId = list.some((p) => String(p.id) === prodId);
          const updated = hasId
            ? list.map((p) => (String(p.id) === prodId ? newProduct : p))
            : [newProduct, ...list];
          if (companyScopeId) {
            try {
              localStorage.setItem(`NUCLEO_PRODUCTS_${companyScopeId}`, JSON.stringify(updated));
              localStorage.removeItem("NUCLEO_PRODUCTS");
            } catch {}
          }
          return updated;
        });
        window.dispatchEvent(new CustomEvent("products_updated"));
        linkedProductId = prodId;
      } else if (existingCatalogMatch) {
        const updatedProduct: CatalogProduct = {
          ...existingCatalogMatch,
          description: cleanDesc,
          costPrice: costVal,
          salePrice: saleVal,
          profit: Number((saleVal - costVal).toFixed(2)),
          segmento: "Celular",
          segment: "Celular",
        };
        setProductSegmentInCache(companyScopeId, existingCatalogMatch.id, "Celular");
        if (isSuperDbConfigured() && companyScopeId && companyScopeId !== "global") {
          await dbSaveCatalogProduct(updatedProduct, companyScopeId).catch(() => {});
          notifyRealtimeSync(companyScopeId, "products_updated", { id: existingCatalogMatch.id });
        }
        setCatalogProducts((prev) => {
          const updated = (Array.isArray(prev) ? prev : []).map((p) =>
            String(p.id) === String(existingCatalogMatch.id) ? updatedProduct : p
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
      }

      const shortcutPayload: CelularQuickShortcut = {
        id: existingShortcut?.id || `cel-sc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: cleanLabel,
        desc: cleanDesc,
        unitCost: costVal,
        unitValue: saleVal,
        ...(linkedProductId ? { productId: linkedProductId } : {}),
      };

      const nextList = existingShortcut
        ? quickShortcuts.map((s) => (s.id === existingShortcut.id ? shortcutPayload : s))
        : [...quickShortcuts, shortcutPayload];

      await persistQuickShortcuts(nextList);
      setShortcutModalOpen(false);
      addToast(
        existingShortcut
          ? `Atalho "${cleanDesc}" atualizado e salvo!`
          : `Atalho "${cleanDesc}" criado e salvo em Produtos (Celular)!`,
        "success"
      );
    } finally {
      setSavingShortcut(false);
    }
  };

  const celularCatalogProducts = useMemo(() => {
    const list = Array.isArray(catalogProducts) ? catalogProducts : [];
    const metaMap = loadProductMetaMap(companyScopeId);
    return list.filter(
      (p) =>
        !p.is_draft &&
        p.status !== "rascunho" &&
        resolveProductSegment(p, metaMap, companyScopeId) === "Celular"
    );
  }, [catalogProducts, companyScopeId]);

  const activeAutocompleteLine = useMemo(
    () => lines.find((l) => l.id === activeAutocompleteLineId) || null,
    [lines, activeAutocompleteLineId]
  );

  const lineAutocompleteSuggestions = useMemo(() => {
    if (!activeAutocompleteLine) return [];
    const q = activeAutocompleteLine.description.trim().toLowerCase();
    if (q.length < 2) return [];
    return celularCatalogProducts
      .filter((p) => (p.description || "").toLowerCase().includes(q))
      .slice(0, 10);
  }, [activeAutocompleteLine, celularCatalogProducts]);

  const handleSelectLineSuggestion = (lineId: string, prod: CatalogProduct) => {
    setLines((prev) =>
      prev.map((item) =>
        item.id === lineId
          ? {
              ...item,
              productId: String(prod.id),
              description: prod.description || "",
              unitCost: Number(prod.costPrice || 0),
              unitValue: Number(prod.salePrice || 0),
            }
          : item
      )
    );
    setActiveAutocompleteLineId(null);
  };

  const filteredCatalog = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    if (!q) return [];
    return celularCatalogProducts
      .filter(
        (p) =>
          (p.description || "").toLowerCase().includes(q) ||
          (p.barcode || p.codigo_barras || "").toLowerCase().includes(q) ||
          (p.category || p.categoria || "").toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [celularCatalogProducts, partSearch]);

  const validLines = useMemo(
    () =>
      lines.filter(
        (l) => l.description.trim().length > 0 || l.unitValue > 0 || l.unitCost > 0
      ),
    [lines]
  );

  const subtotal = useMemo(
    () => validLines.reduce((sum, l) => sum + l.unitValue * l.quantity, 0),
    [validLines]
  );
  const totalCost = useMemo(
    () => validLines.reduce((sum, l) => sum + l.unitCost * l.quantity, 0),
    [validLines]
  );
  const discountValue = useMemo(
    () => Math.min(subtotal, Math.max(0, parseMoney(discountInput))),
    [discountInput, subtotal]
  );
  const finalTotal = useMemo(
    () => Math.max(0, Number((subtotal - discountValue).toFixed(2))),
    [subtotal, discountValue]
  );
  const effectiveDownPayment = useMemo(() => {
    if (payFullTotal) return finalTotal;
    return Math.min(finalTotal, Math.max(0, parseMoney(paidAmountInput)));
  }, [payFullTotal, finalTotal, paidAmountInput]);

  const balanceDue = useMemo(
    () => Math.max(0, Number((finalTotal - effectiveDownPayment).toFixed(2))),
    [finalTotal, effectiveDownPayment]
  );
  const expectedNetProfit = useMemo(
    () => Number((finalTotal - totalCost).toFixed(2)),
    [finalTotal, totalCost]
  );
  const parsedReceived = useMemo(() => parseMoney(amountReceivedInput), [amountReceivedInput]);
  const changeAmount = useMemo(() => {
    if (paymentMethod !== "dinheiro" || parsedReceived <= 0) return 0;
    return Math.max(0, Number((parsedReceived - effectiveDownPayment).toFixed(2)));
  }, [paymentMethod, parsedReceived, effectiveDownPayment]);

  const togglePhysicalCheck = (label: string) => {
    setPhysicalChecklist((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const appendDefectChip = (chip: string) => {
    setReportedDefect((prev) => {
      const current = prev.trim();
      if (!current) return chip;
      if (current.toLowerCase().includes(chip.toLowerCase())) return current;
      return `${current}, ${chip}`;
    });
  };

  const addQuickItem = (desc: string, unitValue: number, unitCost: number, productId?: string) => {
    setLines((prev) => {
      // Replace single untouched blank line if present
      const hasOnlyBlank =
        prev.length === 1 &&
        !prev[0].description.trim() &&
        prev[0].unitValue === 0 &&
        prev[0].unitCost === 0;
      const newItem: OsServiceLine = {
        id: `os-line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId,
        description: desc,
        quantity: 1,
        unitCost,
        unitValue,
      };
      return hasOnlyBlank ? [newItem] : [...prev, newItem];
    });
    addToast(`${desc} adicionado à O.S.!`, "success");
  };

  const handleAddBlankRow = () => {
    setLines((prev) => [
      ...prev,
      {
        id: `os-row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        description: "",
        quantity: 1,
        unitCost: 0,
        unitValue: 0,
      },
    ]);
  };

  const updateLineField = (
    id: string,
    field: "description" | "quantity" | "unitCost" | "unitValue",
    raw: string
  ) => {
    setLines((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (field === "description") {
          return { ...item, description: raw };
        }
        if (field === "quantity") {
          return { ...item, quantity: Math.max(1, parseInt(raw || "1", 10) || 1) };
        }
        return { ...item, [field]: parseMoney(raw) };
      })
    );
  };

  const removeLine = (id: string) => {
    setLines((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      return remaining.length > 0
        ? remaining
        : [
            {
              id: `os-empty-${Date.now()}`,
              description: "",
              quantity: 1,
              unitCost: 0,
              unitValue: 0,
            },
          ];
    });
  };

  const buildCurrentOsRecord = (forBudget: boolean): Sale => {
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

    const itemsToInclude = validLines.filter((l) => l.description.trim().length > 0);
    const effectiveItems =
      itemsToInclude.length > 0
        ? itemsToInclude
        : [
            {
              id: "preview-1",
              description: deviceModel.trim()
                ? `Avaliação / Serviço — ${deviceModel.trim()}`
                : "Serviço de Assistência Técnica",
              quantity: 1,
              unitCost: 0,
              unitValue: finalTotal,
            },
          ];

    const celularOsData: CelularOsData = {
      isCelularOs: true,
      deviceModel: deviceModel.trim() || "Aparelho não informado",
      deviceImei: deviceImei.trim() || undefined,
      hasInvoice,
      underWarranty,
      serviceWarranty,
      numericPassword: numericPassword.trim() || undefined,
      patternPoints: patternPoints.length > 0 ? [...patternPoints] : undefined,
      physicalChecklist:
        physicalChecklist.length > 0 ? [...physicalChecklist] : undefined,
      physicalOther: physicalOther.trim() || undefined,
      reportedDefect: reportedDefect.trim() || undefined,
    };

    const summaryParts = [
      `Aparelho: ${celularOsData.deviceModel}`,
      celularOsData.deviceImei ? `IMEI: ${celularOsData.deviceImei}` : "",
      `NF: ${hasInvoice}`,
      `Garantia Fábrica: ${underWarranty}`,
      celularOsData.reportedDefect
        ? `Defeito: ${celularOsData.reportedDefect}`
        : "",
      `Garantia Serviço: ${serviceWarranty}`,
    ].filter(Boolean);

    const saleItems: ProductSaleItem[] = effectiveItems.map((line, idx) => ({
      id: `${Date.now()}-${idx}`,
      productId: line.productId,
      description: line.description.trim(),
      quantity: line.quantity,
      unitValue: Number(line.unitValue.toFixed(2)),
      totalValue: Number((line.unitValue * line.quantity).toFixed(2)),
      unitCost: Number(line.unitCost.toFixed(2)),
    }));

    const nextSeq =
      existingSales.reduce((max, s) => {
        const n = Number(s.orderNumber || 0);
        return n > max ? n : max;
      }, existingSales.length) + 1;

    const saleId = `${forBudget ? "cel-orc" : "cel"}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    const paidNow = forBudget ? 0 : Number(effectiveDownPayment.toFixed(2));
    const bal = forBudget ? Number(finalTotal.toFixed(2)) : Number(balanceDue.toFixed(2));
    const receivedVal =
      !forBudget && paymentMethod === "dinheiro" && parsedReceived > 0
        ? parsedReceived
        : paidNow;

    return {
      id: saleId,
      orderNumber: nextSeq,
      segmento: "Celular",
      segment: "Celular",
      clientName: clientName.trim() || "Balcão Assistência",
      clientPhone: clientPhone.trim(),
      items: saleItems,
      useMotoboy: false,
      motoboyCost: 0,
      deliveryAddress: "",
      deliveryDate: deliveryDate || todayLocal,
      deliveryReason: summaryParts.join(" | "),
      discount: Number(discountValue.toFixed(2)),
      downPayment: paidNow,
      operationCost: Number(totalCost.toFixed(2)),
      totalValue: Number(finalTotal.toFixed(2)),
      balanceDue: bal,
      netProfit: Number(expectedNetProfit.toFixed(2)),
      clientImage: null,
      date: nowIso,
      orderDate: todayLocal,
      isBudget: forBudget,
      paymentMethod,
      materialEntregue: !forBudget && deliveredNow && bal <= 0.001,
      deliveredBy:
        !forBudget && deliveredNow && bal <= 0.001 ? operatorName : undefined,
      deliveredAt:
        !forBudget && deliveredNow && bal <= 0.001 ? nowIso : undefined,
      deliveredRole:
        !forBudget && deliveredNow && bal <= 0.001 ? operatorRole : undefined,
      sellerId: operatorId,
      sellerName: operatorName,
      sellerRole: operatorRole,
      amountReceived: Number(receivedVal.toFixed(2)),
      changeAmount: forBudget ? 0 : changeAmount,
      celularOsData,
      payments:
        !forBudget && paidNow > 0
          ? [
              {
                id: `pay-${Date.now()}`,
                amount: paidNow,
                date: nowIso,
                method: paymentMethod,
                recordedBy: operatorName,
                recordedRole: operatorRole,
              },
            ]
          : [],
      auditLog: [
        {
          action: "criacao",
          timestamp: nowIso,
          userId: operatorId,
          userName: operatorName,
          userRole: operatorRole,
          details: `${forBudget ? "Orçamento O.S." : "O.S. Assistência Celular"} (${celularOsData.deviceModel} — Total R$ ${formatBRL(
            finalTotal
          )}, Custo Peças R$ ${formatBRL(totalCost)}, Pago R$ ${formatBRL(paidNow)})`,
        },
      ],
    };
  };

  const resolveActiveSaleForPrint = (): Sale | null => {
    const hasFormContent =
      validLines.some((l) => l.description.trim().length > 0) ||
      deviceModel.trim().length > 0 ||
      reportedDefect.trim().length > 0;
    if (hasFormContent) {
      return buildCurrentOsRecord(osMode === "orcamento_os");
    }
    if (lastSavedSale) {
      return {
        ...lastSavedSale,
        isBudget: osMode === "orcamento_os" ? true : lastSavedSale.isBudget,
      };
    }
    return null;
  };

  const handlePrintOsReceipt = async (
    sale: Sale,
    format: PrinterFormat,
    pdfMode: "download" | "print" = "download"
  ) => {
    if (isThermalPrinterFormat(format)) {
      printThermalCelularOsReceipt(sale, company || undefined, format, existingSales);
      addToast("Enviando Cupom da O.S. para impressora térmica...", "info");
      return;
    }
    try {
      await generateCelularOsPdf(sale, company, existingSales, { mode: pdfMode });
      addToast(
        pdfMode === "print"
          ? "Abrindo janela de impressão das 3 vias da O.S.!"
          : "PDF da O.S. (3 vias na folha A4) baixado!",
        "success"
      );
    } catch (err) {
      console.error("Erro ao gerar PDF da O.S. de Celular:", err);
      addToast("Erro ao gerar PDF da Ordem de Serviço.", "error");
    }
  };

  const resetFormForNewOs = () => {
    setClientName("");
    setClientPhone("");
    setDeviceModel("");
    setDeviceImei("");
    setHasInvoice("Não");
    setUnderWarranty("Não");
    setServiceWarranty("90 dias");
    setNumericPassword("");
    setPatternPoints([]);
    setPhysicalChecklist([]);
    setPhysicalOther("");
    setReportedDefect("");
    setLines([
      {
        id: `os-new-${Date.now()}`,
        description: "",
        quantity: 1,
        unitCost: 0,
        unitValue: 0,
      },
    ]);
    setDiscountInput("");
    setPaidAmountInput("");
    setAmountReceivedInput("");
    setPayFullTotal(true);
    setDeliveredNow(false);
    setTimeout(() => clientInputRef.current?.focus(), 60);
  };

  const handleSaveOs = async () => {
    if (isSaving) return;

    if (!isGlobalRegisterOpen) {
      addToast("Abra o caixa do dia antes de registrar uma O.S./Venda.", "warning");
      onRequestOpenRegister();
      return;
    }

    const itemsToSave = validLines.filter((l) => l.description.trim().length > 0);
    if (itemsToSave.length === 0) {
      addToast(
        "Preencha pelo menos 1 item/serviço ou clique em um dos botões rápidos!",
        "error"
      );
      return;
    }

    setIsSaving(true);
    try {
      const isBudgetSave = osMode === "orcamento_os";
      const newSale = buildCurrentOsRecord(isBudgetSave);

      const savedOk =
        isBudgetSave && onBudgetSaved
          ? await onBudgetSaved(newSale)
          : await onSaleSaved(newSale);
      if (!savedOk) return;

      setLastSavedSale(newSale);
      setCompletedSaleModal(newSale);
      resetFormForNewOs();
      emitGlobalToast(
        isBudgetSave
          ? "Orçamento O.S. de Assistência salvo com sucesso!"
          : "Ordem de Serviço de Assistência salva com sucesso!",
        "success"
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4 animate-fade-in max-w-full overflow-x-hidden">
      {!isGlobalRegisterOpen && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/40 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-amber-200">
          <div className="flex items-center gap-2.5">
            <Lock className="h-5 w-5 text-amber-400 shrink-0" />
            <div>
              <h3 className="text-xs font-black uppercase tracking-wide">
                Caixa do Dia Fechado
              </h3>
              <p className="text-[11px] text-amber-300/80">
                Você pode preencher a O.S., mas abra o caixa antes de finalizar.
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

      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl bg-[#071126]/90 border border-violet-500/35 shadow-[0_4px_24px_rgba(139,92,246,0.14)]">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={onBackToSales}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-violet-200 hover:text-white border border-violet-500/40 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition active:scale-95 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-violet-400" />
            <span>Voltar</span>
          </button>

          <div className="h-5 w-px bg-slate-700 hidden sm:block" />

          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-violet-500/30 via-fuchsia-500/25 to-cyan-500/25 border border-violet-400/50 flex items-center justify-center shrink-0">
              <Smartphone className="h-4 w-4 text-violet-300" />
            </div>
            <div>
              <h2 className="text-sm font-black text-white leading-tight">
                Assistência Técnica &amp; Celular (Ordem de Serviço)
              </h2>
              <p className="text-[11px] text-slate-400 leading-tight">
                Ficha técnica do aparelho, padrão de desbloqueio, peças e recibo O.S. exclusivo
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Chave rápida: VENDA / O.S. vs ORÇAMENTO */}
          <div className="inline-flex items-center p-1 rounded-xl bg-slate-950/90 border border-slate-700/80">
            <button
              type="button"
              onClick={() => setOsMode("venda_os")}
              className={`px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-wide cursor-pointer transition ${
                osMode === "venda_os"
                  ? "bg-gradient-to-r from-violet-600 to-cyan-600 text-white shadow-[0_0_12px_rgba(139,92,246,0.45)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              VENDA / O.S.
            </button>
            <button
              type="button"
              onClick={() => setOsMode("orcamento_os")}
              className={`px-3 py-1 rounded-lg text-[11px] font-black uppercase tracking-wide cursor-pointer transition ${
                osMode === "orcamento_os"
                  ? "bg-amber-500 text-slate-950 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              ORÇAMENTO
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-slate-950/90 border border-slate-800 rounded-xl px-2.5 py-1">
            <Printer className="h-3.5 w-3.5 text-violet-400 shrink-0" />
            <select
              value={selectedPrintFormat}
              onChange={(e) => setSelectedPrintFormat(e.target.value as PrinterFormat)}
              className="bg-transparent text-xs font-bold text-slate-200 outline-none cursor-pointer"
            >
              <option value="a4" className="bg-slate-900">
                3 Vias A4 (PDF)
              </option>
              <option value="thermal_80mm" className="bg-slate-900">
                Cupom Térmico 80mm
              </option>
              <option value="thermal_58mm" className="bg-slate-900">
                Cupom Térmico 58mm
              </option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => {
              const target = resolveActiveSaleForPrint();
              if (!target) {
                addToast("Preencha ao menos 1 item/serviço ou salve a O.S. para imprimir.", "warning");
                return;
              }
              void handlePrintOsReceipt(target, selectedPrintFormat, "print");
            }}
            className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/50 text-xs font-black flex items-center gap-1.5 cursor-pointer transition active:scale-95"
            title="Imprimir agora no formato selecionado"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const target = resolveActiveSaleForPrint();
              if (!target) {
                addToast("Preencha ao menos 1 item/serviço ou salve a O.S. para baixar o PDF.", "warning");
                return;
              }
              void handlePrintOsReceipt(target, "a4", "download");
            }}
            className="px-3 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/50 text-xs font-black flex items-center gap-1.5 cursor-pointer transition active:scale-95"
            title="Baixar PDF A4 com 3 vias completas"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>Baixar PDF</span>
          </button>
        </div>
      </div>

      {/* 1. BLOCO CLIENTE + PREVISÃO */}
      <div className="bg-[#0b1329]/90 border border-slate-800 rounded-2xl p-4 shadow-lg">
        <div className="flex items-center gap-2 mb-3">
          <UserIcon className="h-4 w-4 text-cyan-400" />
          <h3 className="text-xs font-black uppercase tracking-wider text-white">
            1. Dados do Cliente
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              Nome do Cliente
            </label>
            <input
              ref={clientInputRef}
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ex: Maria Souza (ou vazio p/ Balcão)"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-violet-500 text-xs text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              WhatsApp / Telefone
            </label>
            <input
              type="text"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              placeholder="(11) 99999-9999"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-violet-500 text-xs text-white outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1 flex items-center gap-1">
              <Calendar className="h-3 w-3 text-cyan-400" />
              <span>Previsão de Entrega</span>
            </label>
            <input
              type="date"
              value={deliveryDate}
              onChange={(e) => setDeliveryDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-violet-500 text-xs text-white outline-none"
            />
          </div>
        </div>
      </div>

      {/* 2. BLOCO CENTRAL — FICHA DE ENTRADA DO APARELHO (OS) */}
      <div className="bg-[#0b1329]/90 border border-violet-500/35 rounded-2xl p-4 space-y-4 shadow-[0_6px_28px_rgba(139,92,246,0.12)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-violet-400" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              2. Ficha de Entrada do Aparelho (Ordem de Serviço)
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-[11px] font-bold text-slate-400">
              Garantia do Serviço:
            </span>
            <select
              value={serviceWarranty}
              onChange={(e) => setServiceWarranty(e.target.value as any)}
              className="bg-slate-950 border border-emerald-500/40 rounded-lg px-2.5 py-1 text-[11px] font-bold text-emerald-300 outline-none"
            >
              {WARRANTY_OPTIONS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Coluna Esquerda (8 cols): Modelo, IMEI, NF, Garantia, Senha Numérica, Checklist Físico e Defeito */}
          <div className="lg:col-span-8 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Modelo do Aparelho
                </label>
                <input
                  type="text"
                  value={deviceModel}
                  onChange={(e) => setDeviceModel(e.target.value)}
                  placeholder="Ex: iPhone 13 Pro / Samsung Galaxy A54"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-violet-500 text-xs text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  IMEI / Serial
                </label>
                <input
                  type="text"
                  value={deviceImei}
                  onChange={(e) => setDeviceImei(e.target.value)}
                  placeholder="Digite o IMEI ou nº de série"
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-violet-500 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Tem Nota Fiscal? */}
              <div className="p-2.5 rounded-xl bg-slate-950/75 border border-slate-800">
                <span className="block text-[11px] font-bold text-slate-400 mb-1.5 flex items-center gap-1">
                  <FileText className="h-3 w-3 text-cyan-400" />
                  <span>Tem Nota Fiscal?</span>
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["Sim", "Não"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setHasInvoice(opt)}
                      className={`py-1.5 rounded-lg text-xs font-black border cursor-pointer transition ${
                        hasInvoice === opt
                          ? opt === "Sim"
                            ? "bg-emerald-500/20 border-emerald-400 text-emerald-300"
                            : "bg-slate-800 border-slate-600 text-white"
                          : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Na Garantia? */}
              <div className="p-2.5 rounded-xl bg-slate-950/75 border border-slate-800">
                <span className="block text-[11px] font-bold text-slate-400 mb-1.5 flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-amber-400" />
                  <span>Na Garantia?</span>
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(["Sim", "Não"] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setUnderWarranty(opt)}
                      className={`py-1.5 rounded-lg text-xs font-black border cursor-pointer transition ${
                        underWarranty === opt
                          ? opt === "Sim"
                            ? "bg-amber-500/20 border-amber-400 text-amber-300"
                            : "bg-slate-800 border-slate-600 text-white"
                          : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-white"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Senha Numérica */}
              <div className="p-2.5 rounded-xl bg-slate-950/75 border border-slate-800">
                <label className="block text-[11px] font-bold text-slate-400 mb-1.5 flex items-center gap-1">
                  <KeyRound className="h-3 w-3 text-violet-400" />
                  <span>Senha Numérica / PIN</span>
                </label>
                <input
                  type="text"
                  value={numericPassword}
                  onChange={(e) => setNumericPassword(e.target.value)}
                  placeholder="Ex: 123456 ou Sem senha"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-violet-500 text-xs text-white font-mono outline-none"
                />
              </div>
            </div>

            {/* Checklist de Estado Físico */}
            <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <ClipboardCheck className="h-3.5 w-3.5 text-amber-400" />
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-200">
                  Checklist de Estado Físico na Entrada
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {PHYSICAL_CHECKLIST_OPTIONS.map((item) => {
                  const active = physicalChecklist.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => togglePhysicalCheck(item)}
                      className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                        active
                          ? "bg-amber-500/20 border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.2)]"
                          : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700"
                      }`}
                    >
                      <span
                        className={`w-3.5 h-3.5 rounded flex items-center justify-center border text-[9px] shrink-0 ${
                          active
                            ? "bg-amber-400 border-amber-300 text-slate-950 font-black"
                            : "border-slate-600"
                        }`}
                      >
                        {active ? "✓" : ""}
                      </span>
                      <span className="truncate">{item}</span>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={physicalOther}
                onChange={(e) => setPhysicalOther(e.target.value)}
                placeholder="Outros detalhes do estado físico (ex: Tampa traseira solta, película trincada, gaveta torta...)"
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-800 focus:border-amber-400 text-xs text-white outline-none"
              />
            </div>

            {/* Defeito Relatado pelo Cliente */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                  Defeito Relatado pelo Cliente
                </label>
                <div className="flex flex-wrap gap-1">
                  {QUICK_DEFECT_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => appendDefectChip(chip)}
                      className="px-2 py-0.5 rounded-md bg-slate-900 hover:bg-violet-950/60 border border-slate-800 hover:border-violet-400/50 text-[10px] font-bold text-slate-300 cursor-pointer transition"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={2}
                value={reportedDefect}
                onChange={(e) => setReportedDefect(e.target.value)}
                placeholder="Descreva o problema relatado pelo cliente ao deixar o aparelho..."
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-violet-500 text-xs text-white outline-none resize-none"
              />
            </div>
          </div>

          {/* Coluna Direita (4 cols): Grade Interativa Clicável dos 9 Pontos */}
          <div className="lg:col-span-4">
            <div className="h-full p-3.5 rounded-2xl bg-slate-950/90 border border-violet-500/35 flex flex-col items-center justify-between gap-3">
              <div className="w-full flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Grid3x3 className="h-4 w-4 text-violet-400" />
                  <span className="text-xs font-black text-white uppercase tracking-wide">
                    Padrão 9 Pontos
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setPatternPoints([])}
                  className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/50 text-[10px] font-bold text-slate-300 hover:text-rose-200 flex items-center gap-1 cursor-pointer transition"
                >
                  <Eraser className="h-3 w-3" />
                  <span>Limpar</span>
                </button>
              </div>

              <p className="text-[10px] text-slate-400 text-center leading-snug">
                Clique nos pontos na ordem exata do desenho de desbloqueio:
              </p>

              {/* 3x3 Canvas + Interactive Dots */}
              <div className="relative w-[168px] h-[168px] rounded-2xl bg-[#070d1d] border border-slate-800 shadow-inner select-none">
                <canvas
                  ref={patternCanvasRef}
                  width={168}
                  height={168}
                  className="absolute inset-0 pointer-events-none"
                />
                <div className="relative z-10 grid grid-cols-3 grid-rows-3 w-full h-full p-3.5 place-items-center">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((pt) => {
                    const orderIdx = patternPoints.indexOf(pt);
                    const isSelected = orderIdx >= 0;
                    return (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => handlePatternDotClick(pt)}
                        aria-label={`Ponto ${pt} do padrão`}
                        className={`w-9 h-9 rounded-full border-2 flex items-center justify-center text-xs font-black transition-all cursor-pointer active:scale-90 ${
                          isSelected
                            ? "bg-violet-600 border-cyan-300 text-white shadow-[0_0_14px_rgba(139,92,246,0.8)] scale-105"
                            : "bg-slate-900/90 border-slate-600 text-slate-400 hover:border-violet-400 hover:text-white"
                        }`}
                      >
                        {isSelected ? orderIdx + 1 : pt}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="w-full px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-800 text-center">
                <span className="block text-[9px] uppercase font-bold text-slate-500">
                  Sequência Registrada
                </span>
                <span className="text-xs font-black font-mono text-violet-300">
                  {patternPoints.length > 0
                    ? patternPoints.join(" → ")
                    : "Nenhum ponto marcado"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3. PEÇAS, SERVIÇOS & ACESSÓRIOS + BOTÕES RÁPIDOS + PAGAMENTO */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Tabela de Peças, Serviços e Acessórios (8 cols) */}
        <div className="xl:col-span-8 bg-[#0b1329]/90 border border-slate-800 rounded-2xl p-4 space-y-3.5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-cyan-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                3. Peças, Serviços &amp; Acessórios
              </h3>
            </div>

            <button
              type="button"
              onClick={handleAddBlankRow}
              className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs flex items-center gap-1.5 cursor-pointer transition active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>+ Adicionar Nova Linha</span>
            </button>
          </div>

          {/* Botões Clicáveis Rápidos de Acessórios e Peças (Gerenciáveis e salvos no banco) */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                Atalhos Rápidos de Peças &amp; Serviços
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsEditingShortcuts((prev) => !prev)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border cursor-pointer transition flex items-center gap-1 ${
                    isEditingShortcuts
                      ? "bg-amber-500/20 border-amber-400 text-amber-200"
                      : "bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300"
                  }`}
                >
                  <Pencil className="h-3 w-3" />
                  <span>{isEditingShortcuts ? "Concluir" : "Editar Atalhos"}</span>
                </button>
                <button
                  type="button"
                  onClick={openNewShortcutModal}
                  className="px-2.5 py-1 rounded-lg bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/50 text-[10px] font-black uppercase tracking-wider text-violet-200 cursor-pointer transition flex items-center gap-1"
                >
                  <Plus className="h-3 w-3" />
                  <span>+ Novo Atalho</span>
                </button>
              </div>
            </div>

            {quickShortcuts.length === 0 ? (
              <div className="px-3 py-2 rounded-xl bg-slate-950/60 border border-dashed border-slate-800 text-[11px] text-slate-500">
                Nenhum atalho cadastrado. Clique em &quot;+ Novo Atalho&quot; para adicionar peças ou serviços rápidos.
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {quickShortcuts.map((btn) => (
                  <div key={btn.id} className="relative group inline-flex items-center">
                    <button
                      type="button"
                      onClick={() =>
                        isEditingShortcuts
                          ? openEditShortcutModal(btn)
                          : addQuickItem(btn.desc, btn.unitValue, btn.unitCost, btn.productId)
                      }
                      className={`px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-violet-950/70 border text-[11px] font-bold text-slate-200 cursor-pointer transition flex items-center gap-1.5 active:scale-95 ${
                        isEditingShortcuts
                          ? "border-amber-500/50 pr-12"
                          : "border-slate-700 hover:border-violet-400/60 pr-6 sm:pr-2.5 sm:group-hover:pr-6"
                      }`}
                      title={
                        isEditingShortcuts
                          ? "Clique para editar este atalho"
                          : `Adicionar ${btn.desc} (Custo: R$ ${formatBRL(btn.unitCost)})`
                      }
                    >
                      <Sparkles className="h-3 w-3 text-violet-400 shrink-0" />
                      <span>{btn.label}</span>
                      <span className="text-emerald-400 font-mono">
                        R$ {formatBRL(btn.unitValue)}
                      </span>
                    </button>
                    {isEditingShortcuts && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditShortcutModal(btn);
                        }}
                        className="absolute right-6 top-1/2 -translate-y-1/2 p-1 rounded text-amber-300 hover:text-amber-200 hover:bg-amber-500/20 cursor-pointer transition"
                        title="Editar atalho"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteQuickShortcut(btn);
                      }}
                      className={`absolute right-1 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-rose-400 hover:text-white hover:bg-rose-600 cursor-pointer transition ${
                        isEditingShortcuts
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-100"
                      }`}
                      title={`Excluir atalho "${btn.desc}"`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Busca rápida no Estoque Unificado */}
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={partSearch}
              onChange={(e) => setPartSearch(e.target.value)}
              placeholder="Buscar peça, tela, bateria ou acessório cadastrado no estoque..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 focus:border-cyan-500 text-xs text-white outline-none"
            />
            {filteredCatalog.length > 0 && (
              <div className="mt-1.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2 rounded-xl bg-slate-950 border border-cyan-500/40">
                {filteredCatalog.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      addQuickItem(
                        prod.description || "Peça do Estoque",
                        Number(prod.salePrice || 0),
                        Number(prod.costPrice || 0),
                        String(prod.id)
                      );
                      setPartSearch("");
                    }}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-cyan-950/40 border border-slate-800 hover:border-cyan-400/50 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {prod.description}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Estoque: {prod.currentStock ?? 0} · Custo: R${" "}
                        {formatBRL(prod.costPrice || 0)}
                      </p>
                    </div>
                    <span className="text-xs font-black text-cyan-300 font-mono shrink-0">
                      + R$ {formatBRL(prod.salePrice || 0)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tabela Editável: Qtd | Descrição | Custo Peça | Valor Unitário | Total */}
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="bg-slate-900/90 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 px-2.5 w-16 text-center">Qtd</th>
                  <th className="py-2.5 px-2.5">Descrição</th>
                  <th className="py-2.5 px-2.5 w-28">Custo Peça (R$)</th>
                  <th className="py-2.5 px-2.5 w-28">Valor Unit. (R$)</th>
                  <th className="py-2.5 px-2.5 w-28 text-right">Total</th>
                  <th className="py-2.5 px-2 w-10 text-center"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {lines.map((line) => {
                  const rowTotal = line.quantity * line.unitValue;
                  return (
                    <tr key={line.id} className="hover:bg-slate-900/40">
                      <td className="p-2">
                        <input
                          type="number"
                          min={1}
                          value={line.quantity}
                          onChange={(e) =>
                            updateLineField(line.id, "quantity", e.target.value)
                          }
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white text-center font-bold outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          ref={(el) => {
                            lineDescInputRefs.current[line.id] = el;
                          }}
                          type="text"
                          value={line.description}
                          onFocus={() => {
                            setActiveAutocompleteLineId(line.id);
                            updateAutocompletePosition(line.id);
                          }}
                          onBlur={() => {
                            setTimeout(() => {
                              setActiveAutocompleteLineId((prev) =>
                                prev === line.id ? null : prev
                              );
                            }, 160);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              setActiveAutocompleteLineId(null);
                            }
                          }}
                          onChange={(e) => {
                            updateLineField(line.id, "description", e.target.value);
                            setActiveAutocompleteLineId(line.id);
                            updateAutocompletePosition(line.id);
                          }}
                          placeholder="Descreva a peça, serviço ou acessório..."
                          className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-violet-500 text-xs text-white outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.unitCost}
                          onChange={(e) =>
                            updateLineField(line.id, "unitCost", e.target.value)
                          }
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-amber-400 text-xs text-amber-300 font-mono outline-none"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          value={line.unitValue}
                          onChange={(e) =>
                            updateLineField(line.id, "unitValue", e.target.value)
                          }
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 focus:border-emerald-400 text-xs text-emerald-300 font-mono outline-none"
                        />
                      </td>
                      <td className="p-2 text-right font-mono text-xs font-black text-white">
                        R$ {formatBRL(rowTotal)}
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          className="p-1 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/30 cursor-pointer"
                          title="Remover linha"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Resumo Automático de Custo Total de Peças & Lucro Real */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800">
              <span className="block text-[10px] uppercase font-bold text-slate-500">
                Subtotal Itens
              </span>
              <span className="text-sm font-black text-slate-200 font-mono">
                R$ {formatBRL(subtotal)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-amber-950/25 border border-amber-500/35">
              <span className="block text-[10px] uppercase font-bold text-amber-400">
                Custo Total de Peças
              </span>
              <span className="text-sm font-black text-amber-300 font-mono">
                R$ {formatBRL(totalCost)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-950/25 border border-emerald-500/35">
              <span className="block text-[10px] uppercase font-bold text-emerald-400">
                Lucro Real Previsto
              </span>
              <span className="text-sm font-black text-emerald-300 font-mono">
                R$ {formatBRL(expectedNetProfit)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-violet-950/30 border border-violet-500/40">
              <span className="block text-[10px] uppercase font-bold text-violet-300">
                Total da O.S.
              </span>
              <span className="text-sm font-black text-white font-mono">
                R$ {formatBRL(finalTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* Painel de Pagamento & Finalização (4 cols) */}
        <div className="xl:col-span-4 bg-[#0b1329]/95 border border-violet-500/35 rounded-2xl p-4 space-y-3.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              4. Pagamento &amp; Fechamento da O.S.
            </h3>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-400 mb-1">
              Desconto (R$)
            </label>
            <input
              type="text"
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0,00"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white font-mono outline-none"
            />
          </div>

          {/* Pago Integral vs Sinal / Retirada */}
          <div className="p-3 rounded-xl bg-slate-950/75 border border-slate-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-300">
                Recebimento Hoje
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPayFullTotal(true)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer border transition ${
                    payFullTotal
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/60"
                      : "bg-slate-900 text-slate-400 border-slate-800"
                  }`}
                >
                  Pago Integral
                </button>
                <button
                  type="button"
                  onClick={() => setPayFullTotal(false)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase cursor-pointer border transition ${
                    !payFullTotal
                      ? "bg-amber-500/20 text-amber-300 border-amber-400/60"
                      : "bg-slate-900 text-slate-400 border-slate-800"
                  }`}
                >
                  Sinal / Retirada
                </button>
              </div>
            </div>

            {!payFullTotal && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Sinal Pago (R$)
                  </label>
                  <input
                    type="text"
                    value={paidAmountInput}
                    onChange={(e) => setPaidAmountInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-amber-500/40 text-xs text-amber-200 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Restante (Retirada)
                  </label>
                  <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-xs font-black text-rose-300 font-mono">
                    R$ {formatBRL(balanceDue)}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: "pix" as const, label: "PIX", icon: QrCode },
                { id: "dinheiro" as const, label: "Dinheiro", icon: Banknote },
                { id: "cartão" as const, label: "Cartão", icon: CreditCard },
              ].map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`py-2 px-2 rounded-xl border text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer transition ${
                      active
                        ? "bg-violet-600/30 border-violet-400 text-white shadow-[0_0_12px_rgba(139,92,246,0.3)]"
                        : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            {paymentMethod === "dinheiro" && effectiveDownPayment > 0 && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Valor Recebido (R$)
                  </label>
                  <input
                    type="text"
                    value={amountReceivedInput}
                    onChange={(e) => setAmountReceivedInput(e.target.value)}
                    placeholder={formatBRL(effectiveDownPayment)}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-1">
                    Troco
                  </label>
                  <div className="px-2.5 py-1.5 rounded-lg bg-emerald-950/40 border border-emerald-500/30 text-xs font-black text-emerald-300 font-mono">
                    R$ {formatBRL(changeAmount)}
                  </div>
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deliveredNow}
                onChange={(e) => setDeliveredNow(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-violet-500"
              />
              <span className="text-[11px] font-bold text-slate-300">
                Aparelho entregue na hora (não enviar p/ Retiradas)
              </span>
            </label>
          </div>

          <button
            type="button"
            disabled={isSaving || validLines.length === 0}
            onClick={handleSaveOs}
            className={`w-full py-3.5 px-5 rounded-xl hover:brightness-110 disabled:opacity-50 font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.99] ${
              osMode === "orcamento_os"
                ? "bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-[0_0_24px_rgba(245,158,11,0.45)]"
                : "bg-gradient-to-r from-violet-600 via-fuchsia-600 to-cyan-600 text-white shadow-[0_0_24px_rgba(139,92,246,0.45)]"
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>
              {isSaving
                ? osMode === "orcamento_os"
                  ? "Salvando Orçamento O.S..."
                  : "Salvando Ordem de Serviço..."
                : osMode === "orcamento_os"
                ? `Salvar Orçamento O.S. — R$ ${formatBRL(finalTotal)}`
                : `Salvar O.S. — R$ ${formatBRL(finalTotal)}`}
            </span>
          </button>
        </div>
      </div>

      {/* Modal pós-salvamento com impressão isolada exclusiva de OS de Celular */}
      {completedSaleModal && (
        <div className="fixed inset-0 z-[180] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0b1329] border border-violet-400/50 rounded-2xl p-5 space-y-4 shadow-[0_0_40px_rgba(139,92,246,0.35)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300">
                  <Check className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">
                    {completedSaleModal.isBudget
                      ? "Orçamento O.S. Registrado!"
                      : "Ordem de Serviço Registrada!"}
                  </h4>
                  <p className="text-xs text-slate-400">
                    {completedSaleModal.clientName} ·{" "}
                    {completedSaleModal.celularOsData?.deviceModel || "Aparelho"} · Total R${" "}
                    {formatBRL(completedSaleModal.totalValue)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCompletedSaleModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {completedSaleModal.balanceDue > 0 && !completedSaleModal.isBudget && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/40 flex items-center gap-2 text-xs text-amber-200">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                <span>
                  Saldo pendente na retirada:{" "}
                  <strong className="font-mono">
                    R$ {formatBRL(completedSaleModal.balanceDue)}
                  </strong>
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  handlePrintOsReceipt(completedSaleModal, selectedPrintFormat, "print")
                }
                className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Printer className="h-4 w-4" />
                <span>Imprimir</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintOsReceipt(completedSaleModal, "a4", "download")}
                className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-200 border border-cyan-500/40 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <FileDown className="h-4 w-4" />
                <span>Baixar PDF O.S. (3 Vias)</span>
              </button>
            </div>

            {!isThermalPrinterFormat(selectedPrintFormat) && (
              <button
                type="button"
                onClick={() => handlePrintOsReceipt(completedSaleModal, "thermal_80mm")}
                className="w-full py-2 px-3 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 text-violet-200 border border-violet-400/40 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Imprimir Cupom Térmico 80mm</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setCompletedSaleModal(null)}
              className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 font-bold text-xs border border-slate-700 cursor-pointer transition"
            >
              Nova Ordem de Serviço
            </button>
          </div>
        </div>
      )}

      {/* Autocomplete Dropdown Filtrado para Segmento: 'Celular' */}
      {activeAutocompleteLineId &&
        autocompleteRect &&
        lineAutocompleteSuggestions.length > 0 && (
          <div
            style={{
              position: "fixed",
              top: autocompleteRect.top,
              left: autocompleteRect.left,
              width: autocompleteRect.width,
              zIndex: 9990,
            }}
            className="bg-slate-950 border border-violet-500/60 rounded-xl shadow-[0_12px_36px_rgba(0,0,0,0.75)] overflow-hidden max-h-60 overflow-y-auto"
          >
            <div className="px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 text-[10px] font-black uppercase tracking-wider text-violet-300 flex items-center justify-between">
              <span>Sugestões — Celular</span>
              <span className="text-slate-500 font-normal">Clique para preencher</span>
            </div>
            {lineAutocompleteSuggestions.map((prod) => (
              <button
                key={prod.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelectLineSuggestion(activeAutocompleteLineId, prod);
                }}
                className="w-full px-3 py-2 text-left hover:bg-violet-950/60 border-b border-slate-800/60 last:border-b-0 flex items-center justify-between gap-3 cursor-pointer transition"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {prod.description}
                  </p>
                  <p className="text-[10px] text-slate-400 font-mono">
                    Custo: R$ {formatBRL(prod.costPrice || 0)} · Estoque: {prod.currentStock ?? 0}
                  </p>
                </div>
                <span className="text-xs font-black text-emerald-400 font-mono shrink-0">
                  R$ {formatBRL(prod.salePrice || 0)}
                </span>
              </button>
            ))}
          </div>
        )}

      {/* Modal Criar / Editar Atalho Rápido da O.S. (salva também em Produtos com segmento 'Celular') */}
      {shortcutModalOpen && (
        <div className="fixed inset-0 z-[190] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveShortcutModal}
            className="w-full max-w-md bg-[#0b1329] border border-violet-500/50 rounded-2xl p-5 space-y-4 shadow-[0_0_40px_rgba(139,92,246,0.35)]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-violet-500/20 border border-violet-400/40 text-violet-300">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-sm font-black text-white">
                    {editingShortcutId ? "Editar Atalho da O.S." : "Novo Atalho Rápido (Celular)"}
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Salvo no banco e vinculado à aba Produtos (segmento Celular)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShortcutModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Nome da Peça / Serviço / Acessório
                </label>
                <input
                  type="text"
                  required
                  value={shortcutNameInput}
                  onChange={(e) => setShortcutNameInput(e.target.value)}
                  placeholder="Ex: Película Privacidade / Troca de Tela"
                  autoFocus
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-violet-500 text-xs text-white outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-amber-300 mb-1">
                    Preço de Custo (R$)
                  </label>
                  <input
                    type="text"
                    value={shortcutCostInput}
                    onChange={(e) => setShortcutCostInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-amber-400 text-xs text-amber-200 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-emerald-300 mb-1">
                    Valor de Venda (R$)
                  </label>
                  <input
                    type="text"
                    required
                    value={shortcutPriceInput}
                    onChange={(e) => setShortcutPriceInput(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-400 text-xs text-emerald-200 font-mono outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShortcutModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-slate-300 border border-slate-700 cursor-pointer transition"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingShortcut}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 hover:from-violet-500 hover:to-cyan-500 text-xs font-black text-white cursor-pointer transition disabled:opacity-60"
              >
                {savingShortcut
                  ? "Salvando..."
                  : editingShortcutId
                  ? "Salvar Alterações"
                  : "Salvar Atalho"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
