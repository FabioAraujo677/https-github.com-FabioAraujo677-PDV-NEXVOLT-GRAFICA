import React, { useState, useRef, useEffect } from "react";
import {
  Save,
  Search,
  Package,
  Edit,
  Trash2,
  Boxes,
  Layers,
  Sparkles,
  Check,
  X,
  TrendingUp,
  AlertTriangle,
  Camera,
  Loader2,
  Plus,
  Minus,
  FolderPlus,
  Image as ImageIcon,
  Tag,
  LayoutGrid,
  Printer,
  Pencil,
  Smartphone
} from "lucide-react";
import { BusinessSegment, CatalogProduct, CompanyProfile, DeletionAuditRecord, User, inferProductSegment, resolveCompanyModules } from "../types";
import { getSuperdb, isSuperDbConfigured, notifyRealtimeSync, dbGetCatalogProducts, dbSaveCatalogProduct as apiSaveCatalogProduct, dbDeleteCatalogProduct, parsePriceInput, resolveCompanyId } from "../superdb";
import { saveLocalDeletionAuditRecord } from "../utils/deletionAudit";
import { dedupeById } from "../utils/dedupe";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { emitGlobalToast } from "../utils/globalFeedback";
import { setProductSegmentInCache } from "../utils/segmentStorage";
import {
  PapelariaProductMeta,
  buildAvailableCategories,
  deleteCategoryAndReassignProducts,
  loadCustomCategories,
  loadProductMetaMap,
  normalizeCategoryKey,
  resolveProductCategory,
  resolveProductSegment,
  saveCustomCategories,
  saveProductMetaMap,
} from "../utils/productCategories";
import {
  ExtractedReceiptItem,
  analyzeReceiptImageFile,
} from "../utils/receiptPhotoReader";
import {
  BatchConfirmedProduct,
  ReceiptBatchImportModal,
} from "./ReceiptBatchImportModal";

const getSegmentBadgeLabel = (seg: BusinessSegment): string =>
  seg === "Gráfica" ? "GRÁFICO" : seg === "Papelaria" ? "PAPELARIA" : "CELULAR";

// Helper to generate a valid RFC4122 v4 UUID
const generateProductUUID = (): string => {
  if (typeof window !== "undefined" && window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

interface ProductCatalogManagerProps {
  catalogProducts: CatalogProduct[];
  setCatalogProducts: React.Dispatch<React.SetStateAction<CatalogProduct[]>>;
  addToast: (message: string, type?: "success" | "info" | "warning" | "error" | "goal") => void;
  currentUser: User | null;
  company?: CompanyProfile | null;
}

export function ProductCatalogManager({
  catalogProducts,
  setCatalogProducts,
  addToast,
  currentUser,
  company
}: ProductCatalogManagerProps) {
  const companyOwnerId = resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id || "";
  const categoryScopeId = companyOwnerId;
  const productsCacheKey = companyOwnerId ? `NUCLEO_PRODUCTS_${companyOwnerId}` : "";
  const deletedProductsCacheKey = companyOwnerId ? `NUCLEO_DELETED_PRODUCTS_${companyOwnerId}` : "";

  const companyModules = React.useMemo(() => resolveCompanyModules(company), [company]);
  const activeSegments = React.useMemo<BusinessSegment[]>(() => {
    const list: BusinessSegment[] = [];
    if (companyModules.grafica) list.push("Gráfica");
    if (companyModules.papelaria) list.push("Papelaria");
    if (companyModules.celular) list.push("Celular");
    return list.length > 0 ? list : ["Gráfica"];
  }, [companyModules]);

  // Form Fields State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [productSegment, setProductSegment] = useState<BusinessSegment>(() => activeSegments[0] || "Gráfica");
  const [productCategory, setProductCategory] = useState("Geral");
  const [costPrice, setCostPrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [minStock, setMinStock] = useState("");
  const [currentStock, setCurrentStock] = useState("");

  // Categories & Meta state synced with Papelaria PDV
  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    loadCustomCategories(categoryScopeId)
  );
  const [productMetaMap, setProductMetaMap] = useState<
    Record<string, PapelariaProductMeta>
  >(() => loadProductMetaMap(categoryScopeId));
  const [selectedSegmentFilter, setSelectedSegmentFilter] = useState<"Todos" | BusinessSegment>("Todos");
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("Todas");
  const [showInlineNewCat, setShowInlineNewCat] = useState(false);
  const [inlineNewCatName, setInlineNewCatName] = useState("");
  const [deleteConfirmCategory, setDeleteConfirmCategory] = useState<string | null>(null);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);

  useEffect(() => {
    if (!editingId && !activeSegments.includes(productSegment)) {
      setProductSegment(activeSegments[0] || "Gráfica");
    }
    if (selectedSegmentFilter !== "Todos" && !activeSegments.includes(selectedSegmentFilter)) {
      setSelectedSegmentFilter("Todos");
    }
  }, [activeSegments, editingId, productSegment, selectedSegmentFilter]);

  // Filtering and Success States
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 350);
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out" | "profitable">("all");
  const [visibleProductsCount, setVisibleProductsCount] = useState(30);
  useEffect(() => {
    setVisibleProductsCount(30);
  }, [debouncedSearchTerm, selectedSegmentFilter, selectedCategoryFilter, stockFilter]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Deleted products log local state
  const [deletedProducts, setDeletedProducts] = useState<CatalogProduct[]>(() => {
    if (!deletedProductsCacheKey) return [];
    try {
      const saved = localStorage.getItem(deletedProductsCacheKey);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [showDeletedLog, setShowDeletedLog] = useState(false);

  // Receipt Photo Batch Importer states (gallery + mobile camera capture="environment")
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [batchExtractedItems, setBatchExtractedItems] = useState<ExtractedReceiptItem[]>([]);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);

  // Safe currency visual formatter that never crashes on string/number conversion anomalies
  const formatBRL = (val: any) => {
    const num = typeof val === "number" ? val : parseFloat(val) || 0;
    return num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Helper to save a single product with high reliability across server and multi-terminal sync
  const dbSaveCatalogProduct = async (prod: CatalogProduct, userId: string): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await apiSaveCatalogProduct(prod, userId);
      if (typeof res === "object" && res !== null) {
        return { success: Boolean(res.success), error: res.error };
      }
      return { success: Boolean(res) };
    } catch (err: any) {
      console.warn("dbSaveCatalogProduct notice:", err);
      return { success: false, error: err?.message || "Erro ao salvar produto no SuperDB." };
    }
  };

  const syncLocalCatalogCache = (items: CatalogProduct[]) => {
    if (!productsCacheKey) return;
    try {
      localStorage.setItem(productsCacheKey, JSON.stringify(items));
      localStorage.removeItem("NUCLEO_PRODUCTS");
    } catch {}
  };

  useEffect(() => {
    const syncCatsAndMeta = () => {
      setCustomCategories(loadCustomCategories(categoryScopeId));
      setProductMetaMap(loadProductMetaMap(categoryScopeId));
    };
    syncCatsAndMeta();
    window.addEventListener("categories_updated", syncCatsAndMeta);
    window.addEventListener("products_updated", syncCatsAndMeta);
    return () => {
      window.removeEventListener("categories_updated", syncCatsAndMeta);
      window.removeEventListener("products_updated", syncCatsAndMeta);
    };
  }, [categoryScopeId]);

  const availableCategories = React.useMemo(
    () => buildAvailableCategories(catalogProducts, customCategories, productMetaMap),
    [catalogProducts, customCategories, productMetaMap]
  );

  const ensureCategoryExists = (rawName: string): string => {
    const clean = rawName.trim();
    if (!clean) return "Geral";
    const exists = availableCategories.some(
      (c) => normalizeCategoryKey(c) === normalizeCategoryKey(clean)
    );
    if (!exists) {
      const saved = saveCustomCategories(categoryScopeId, [...customCategories, clean]);
      setCustomCategories(saved);
    }
    return clean;
  };

  const loadProducts = async () => {
    if (!companyOwnerId) return;

    try {
      if (isSuperDbConfigured()) {
        const mappedProducts = await dbGetCatalogProducts(companyOwnerId);
        if (Array.isArray(mappedProducts)) {
          setCatalogProducts(mappedProducts);
          syncLocalCatalogCache(mappedProducts);
        }
        return;
      }
      if (!productsCacheKey) return;
      const localStr = localStorage.getItem(productsCacheKey);
      if (localStr) {
        try {
          const parsedLocal = JSON.parse(localStr);
          setCatalogProducts(Array.isArray(parsedLocal) ? parsedLocal : []);
        } catch (e) {}
      }
    } catch (err) {
      console.error("Erro ao sincronizar produtos:", err);
    }
  };

  // Load products from SuperDB when component mounts
  useEffect(() => {
    if (companyOwnerId) {
      loadProducts();
    }
  }, [companyOwnerId]);

  // Real-time synchronization across all devices and terminals
  useEffect(() => {
    const handleRemoteSync = (e: any) => {
      const detail = e.detail;
      if (!detail || detail.event === "products_updated" || detail.event === "backup_restored" || detail.event === "sync") {
        loadProducts();
      }
    };
    window.addEventListener("products_remote_sync", handleRemoteSync);
    window.addEventListener("backup_restored_sync", handleRemoteSync);
    window.addEventListener("app_remote_sync", handleRemoteSync);

    return () => {
      window.removeEventListener("products_remote_sync", handleRemoteSync);
      window.removeEventListener("backup_restored_sync", handleRemoteSync);
      window.removeEventListener("app_remote_sync", handleRemoteSync);
    };
  }, [companyOwnerId]);

  // Quick adjust stock columns directly from list
  const handleQuickAdjustStock = async (productId: string, amount: number) => {
    const target = catalogProducts.find(p => p.id === productId);
    if (!target) return;

    const newStock = Math.max(0, target.currentStock + amount);
    const updatedProduct: CatalogProduct = { ...target, currentStock: newStock };

    const saveRes = await dbSaveCatalogProduct(updatedProduct, companyOwnerId);
    if (!saveRes.success) {
      const errText = saveRes.error || "Erro ao salvar ajuste de estoque no SuperDB.";
      addToast(errText, "error");
      return;
    }
    if (companyOwnerId) {
      notifyRealtimeSync(companyOwnerId, "products_updated", { id: productId });
    }

    setCatalogProducts(prev => {
      const next = (Array.isArray(prev) ? prev : []).map(p => (p.id === productId ? updatedProduct : p));
      syncLocalCatalogCache(next);
      return next;
    });

    addToast("Estoque ajustado rapidamente! 📦⚡", "success");
  };

  // Process receipt / invoice photo, send to Gemini API, and open full batch review modal
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsAnalyzing(true);
    addToast("Lendo itens da foto da notinha com Inteligência Artificial...", "info");

    try {
      const items = await analyzeReceiptImageFile(file);
      setBatchExtractedItems(items);
      setIsBatchModalOpen(true);
      addToast(
        `${items.length} item(ns) detectado(s) na notinha! Revise categorias e preços de venda.`,
        "success"
      );
    } catch (err: any) {
      console.error("Erro ao analisar imagem da notinha:", err);
      addToast(err?.message || "Erro ao analisar a imagem da notinha.", "error");
    } finally {
      setIsAnalyzing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleSaveBatchImportedProducts = async (
    itemsToSave: BatchConfirmedProduct[]
  ): Promise<boolean> => {
    const newProducts: CatalogProduct[] = [];
    const nextMeta: Record<string, PapelariaProductMeta> = { ...productMetaMap };
    const nextCats = [...customCategories];

    for (const item of itemsToSave) {
      const id = item.id || generateProductUUID();
      const cat = ensureCategoryExists(item.category || "Geral");
      if (
        cat &&
        normalizeCategoryKey(cat) !== "geral" &&
        !nextCats.some((c) => normalizeCategoryKey(c) === normalizeCategoryKey(cat))
      ) {
        nextCats.push(cat);
      }
      const batchSeg: BusinessSegment = item.segmento || productSegment || activeSegments[0] || "Gráfica";
      const prod: CatalogProduct = {
        id,
        description: item.description.trim(),
        costPrice: Number(item.costPrice.toFixed(2)),
        salePrice: Number(item.salePrice.toFixed(2)),
        profit: Number((item.salePrice - item.costPrice).toFixed(2)),
        minStock: 2,
        currentStock: item.quantity,
        category: cat,
        categoria: cat,
        segmento: batchSeg,
        segment: batchSeg,
        status: "ativo",
        is_draft: false,
      };

      setProductSegmentInCache(categoryScopeId, id, batchSeg);

      const saveRes = await dbSaveCatalogProduct(prod, companyOwnerId);
      if (!saveRes.success) {
        const errText =
          saveRes.error || `Falha ao salvar produto "${prod.description}" no SuperDB.`;
        setErrorMessage(errText);
        addToast(errText, "error");
        return false;
      }

      nextMeta[id] = {
        ...(nextMeta[id] || {}),
        category: cat,
        segmento: batchSeg,
      };
      newProducts.push(prod);
    }

    if (newProducts.length > 0 && companyOwnerId) {
      notifyRealtimeSync(companyOwnerId, "products_updated", { count: newProducts.length });
    }

    saveProductMetaMap(categoryScopeId, nextMeta);
    setProductMetaMap(nextMeta);
    const savedCats = saveCustomCategories(categoryScopeId, nextCats);
    setCustomCategories(savedCats);

    setCatalogProducts((prev) => {
      const next = dedupeById([...newProducts, ...(Array.isArray(prev) ? prev : [])]);
      syncLocalCatalogCache(next);
      return next;
    });
    window.dispatchEvent(new CustomEvent("products_updated"));
    emitGlobalToast(`${newProducts.length} produtos importados e cadastrados no SuperDB!`, "success");
    return true;
  };

  const handleCreateInlineCategory = () => {
    const clean = inlineNewCatName.trim();
    if (!clean) return;
    ensureCategoryExists(clean);
    setProductCategory(clean);
    setInlineNewCatName("");
    setShowInlineNewCat(false);
    addToast(`Categoria "${clean}" criada e selecionada!`, "success");
  };

  const handleConfirmDeleteCategory = async () => {
    if (!deleteConfirmCategory || isDeletingCategory) return;
    setIsDeletingCategory(true);
    try {
      const targetCat = deleteConfirmCategory;
      const res = await deleteCategoryAndReassignProducts({
        categoryToDelete: targetCat,
        companyScopeId: categoryScopeId,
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

      if (normalizeCategoryKey(selectedCategoryFilter) === normalizeCategoryKey(targetCat)) {
        setSelectedCategoryFilter("Todas");
      }
      if (normalizeCategoryKey(productCategory) === normalizeCategoryKey(targetCat)) {
        setProductCategory("Geral");
      }
      setDeleteConfirmCategory(null);
      emitGlobalToast(
        res.movedCount > 0
          ? `Categoria "${targetCat}" excluída! ${res.movedCount} produto(s) movido(s) para Geral.`
          : `Categoria "${targetCat}" excluída!`,
        "deleted"
      );
    } finally {
      setIsDeletingCategory(false);
    }
  };

  const resetForm = (preserveActiveSegment = false) => {
    setEditingId(null);
    setDescription("");
    if (!preserveActiveSegment) {
      setProductSegment(
        selectedSegmentFilter !== "Todos" && activeSegments.includes(selectedSegmentFilter)
          ? selectedSegmentFilter
          : activeSegments[0] || "Gráfica"
      );
    }
    setProductCategory("Geral");
    setShowInlineNewCat(false);
    setInlineNewCatName("");
    setCostPrice("");
    setSalePrice("");
    setMinStock("");
    setCurrentStock("");
    setErrorMessage(null);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) {
      const msg = "Por favor, preencha o nome / descrição do produto.";
      setErrorMessage(msg);
      addToast(msg, "error");
      return;
    }

    const cost = parsePriceInput(costPrice);
    const sale = parsePriceInput(salePrice);
    const minS = parseInt(minStock) || 0;
    const curS = parseInt(currentStock) || 0;
    const profit = sale - cost;
    const cleanCat = ensureCategoryExists(productCategory || "Geral");

    if (sale <= 0) {
      const msg = "O preço de venda precisa ser maior que zero.";
      setErrorMessage(msg);
      addToast(msg, "error");
      return;
    }

    const targetId = editingId || generateProductUUID();
    const existingProd = editingId ? catalogProducts.find(p => p.id === editingId) : undefined;
    const updatedProd: CatalogProduct = {
      ...(existingProd || {}),
      id: targetId,
      description: description.trim(),
      costPrice: cost,
      salePrice: sale,
      profit: profit,
      minStock: minS,
      currentStock: curS,
      category: cleanCat,
      categoria: cleanCat,
      segmento: productSegment,
      segment: productSegment,
    };

    setProductSegmentInCache(categoryScopeId, targetId, productSegment);

    // 1. Save to SuperDB FIRST
    const saveRes = await dbSaveCatalogProduct(updatedProd, companyOwnerId);
    if (!saveRes.success) {
      const errText = saveRes.error || "Falha ao salvar produto no SuperDB. Verifique sua conexão.";
      setErrorMessage(errText);
      addToast(errText, "error");
      return;
    }
    if (companyOwnerId) {
      notifyRealtimeSync(companyOwnerId, "products_updated", { id: targetId });
    }

    const nextMeta = {
      ...productMetaMap,
      [targetId]: {
        ...(productMetaMap[targetId] || {}),
        category: cleanCat,
        segmento: productSegment,
      },
    };
    saveProductMetaMap(categoryScopeId, nextMeta);
    setProductMetaMap(nextMeta);

    // 2. Update React state only after remote save succeeds without error
    if (editingId) {
      const wasDeleted = deletedProducts.some(p => p.id === editingId);
      if (wasDeleted) {
        setCatalogProducts(prev => {
          const next = dedupeById([updatedProd, ...(Array.isArray(prev) ? prev : []).filter(p => p.id !== editingId)]);
          syncLocalCatalogCache(next);
          return next;
        });
        setDeletedProducts(prev => {
          const next = prev.filter(p => p.id !== editingId);
          if (deletedProductsCacheKey) {
            try { localStorage.setItem(deletedProductsCacheKey, JSON.stringify(next)); } catch {}
          }
          return next;
        });
        setShowDeletedLog(false);
        addToast("Produto restaurado e atualizado com sucesso! 📦✨", "success");
      } else {
        setCatalogProducts(prev => {
          const next = dedupeById((Array.isArray(prev) ? prev : []).map(p => p.id === editingId ? updatedProd : p));
          syncLocalCatalogCache(next);
          return next;
        });
        addToast("Produto atualizado com sucesso! 📦✨", "success");
      }
    } else {
      setCatalogProducts(prev => {
        const next = dedupeById([updatedProd, ...(Array.isArray(prev) ? prev : []).filter(p => p.id !== updatedProd.id)]);
        syncLocalCatalogCache(next);
        return next;
      });
      addToast("Novo produto registrado no catálogo! 🚀", "success");
    }
    window.dispatchEvent(new CustomEvent("products_updated"));

    resetForm(!editingId);
  };

  const handleRestoreProduct = async (product: CatalogProduct) => {
    const saveRes = await dbSaveCatalogProduct(product, companyOwnerId);
    if (!saveRes.success) {
      const errText = saveRes.error || "Erro ao restaurar produto no SuperDB.";
      addToast(errText, "error");
      return;
    }
    if (companyOwnerId) {
      notifyRealtimeSync(companyOwnerId, "products_updated", { id: product.id });
    }

    setCatalogProducts(prev => {
      const next = [product, ...(Array.isArray(prev) ? prev : []).filter(p => p.id !== product.id)];
      syncLocalCatalogCache(next);
      return next;
    });

    setDeletedProducts(prev => {
      const next = prev.filter(p => p.id !== product.id);
      if (deletedProductsCacheKey) {
        try { localStorage.setItem(deletedProductsCacheKey, JSON.stringify(next)); } catch {}
      }
      return next;
    });

    addToast(`Produto "${product.description}" restaurado com sucesso! 📦`, "success");
  };

  const handleEditProduct = (prod: CatalogProduct) => {
    setEditingId(prod.id);
    setDescription(prod.description);
    setProductSegment(resolveProductSegment(prod, productMetaMap, categoryScopeId) || inferProductSegment(prod));
    setProductCategory(resolveProductCategory(prod, productMetaMap));
    setShowInlineNewCat(false);
    setInlineNewCatName("");
    setCostPrice(String(prod.costPrice));
    setSalePrice(String(prod.salePrice));
    setMinStock(String(prod.minStock));
    setCurrentStock(String(prod.currentStock));
    setErrorMessage(null);
  };

  // Metrics Dashboard Computations (respect active segment filter so user sees stock & costs per area)
  const safeCatalogProducts = dedupeById(Array.isArray(catalogProducts) ? catalogProducts : []);
  const safeDeletedProducts = dedupeById(Array.isArray(deletedProducts) ? deletedProducts : []);

  const getProductSegment = (p: CatalogProduct): BusinessSegment =>
    resolveProductSegment(p, productMetaMap, categoryScopeId);

  const segmentCounts = {
    Todos: safeCatalogProducts.length,
    "Gráfica": safeCatalogProducts.filter((p) => getProductSegment(p) === "Gráfica").length,
    "Papelaria": safeCatalogProducts.filter((p) => getProductSegment(p) === "Papelaria").length,
    "Celular": safeCatalogProducts.filter((p) => getProductSegment(p) === "Celular").length,
  };

  const segmentMatchedProducts =
    selectedSegmentFilter === "Todos"
      ? safeCatalogProducts
      : safeCatalogProducts.filter((p) => getProductSegment(p) === selectedSegmentFilter);

  const totalItems = segmentMatchedProducts.length;
  const totalCostAsset = segmentMatchedProducts.reduce((sum, p) => sum + (Number(p.costPrice) || 0) * (Number(p.currentStock) || 0), 0);
  const totalSalesAsset = segmentMatchedProducts.reduce((sum, p) => sum + (Number(p.salePrice) || 0) * (Number(p.currentStock) || 0), 0);
  const criticalItemsCount = segmentMatchedProducts.filter(p => p.currentStock <= p.minStock).length;

  // Filter Catalog Items
  const filteredProductsBySearch = segmentMatchedProducts.filter(p => {
    const matchesSearch = (p.description || "").toLowerCase().includes(debouncedSearchTerm.toLowerCase());
    if (!matchesSearch) return false;
    if (normalizeCategoryKey(selectedCategoryFilter) !== "todas") {
      const cat = resolveProductCategory(p, productMetaMap);
      return normalizeCategoryKey(cat) === normalizeCategoryKey(selectedCategoryFilter);
    }
    return true;
  });

  const filteredProducts = filteredProductsBySearch.filter(p => {
    if (stockFilter === "low") {
      return p.currentStock <= p.minStock && p.currentStock > 0;
    }
    if (stockFilter === "out") {
      return p.currentStock === 0;
    }
    return true;
  });

  // Handle Sort/Order
  const displayProducts = [...filteredProducts];
  if (stockFilter === "profitable") {
    displayProducts.sort((a, b) => b.profit - a.profit);
  }

  // Filter Deleted Items
  const displayDeletedProducts = safeDeletedProducts.filter(p =>
    (p.description || "").toLowerCase().includes(debouncedSearchTerm.toLowerCase())
  );

  return (
    <div className="space-y-3.5 md:space-y-6 max-w-full overflow-x-hidden">
      {/* Upper Metrics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-4">
        {/* Total Registered Items */}
        <div className="bg-brand-card border border-slate-800 p-3 md:p-4 rounded-2xl flex items-center gap-3 min-w-0">
          <div className="p-2.5 bg-brand-cyan/10 rounded-xl border border-brand-cyan/20 text-brand-cyan shrink-0">
            <Package className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 font-mono block uppercase tracking-wider">
              Itens do Catálogo {selectedSegmentFilter !== "Todos" ? `(${selectedSegmentFilter})` : ""}
            </span>
            <span className="text-base md:text-lg font-bold text-slate-200 mt-0.5 block">{totalItems}</span>
          </div>
        </div>

        {/* Cost Stock Value Asset */}
        <div className="bg-brand-card border border-slate-800 p-3 md:p-4 rounded-2xl flex items-center gap-3 min-w-0">
          <div className="p-2.5 bg-brand-magenta/10 rounded-xl border border-brand-magenta/20 text-brand-magenta shrink-0">
            <Boxes className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 font-mono block uppercase tracking-wider">
              Custo do Estoque {selectedSegmentFilter !== "Todos" ? `(${selectedSegmentFilter})` : ""}
            </span>
            <span className="text-base md:text-lg font-bold text-slate-200 mt-0.5 block font-mono">
              R$ {formatBRL(totalCostAsset)}
            </span>
          </div>
        </div>

        {/* Sales Asset Value */}
        <div className="bg-brand-card border border-slate-800 p-3 md:p-4 rounded-2xl flex items-center gap-3 min-w-0">
          <div className="p-2.5 bg-emerald-500/10 rounded-xl border border-emerald-500/20 text-emerald-450 shrink-0">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 font-mono block uppercase tracking-wider font-bold">
              Retorno Estimado {selectedSegmentFilter !== "Todos" ? `(${selectedSegmentFilter})` : ""}
            </span>
            <span className="text-base md:text-lg font-bold text-slate-200 mt-0.5 block font-mono">
              R$ {formatBRL(totalSalesAsset)}
            </span>
          </div>
        </div>

        {/* Low inventory alert count */}
        <div className="bg-brand-card border border-slate-800 p-3 md:p-4 rounded-2xl flex items-center gap-3 min-w-0">
          <div className={`p-2.5 rounded-xl border flex justify-center items-center h-10 w-10 shrink-0 ${
            criticalItemsCount > 0 
              ? "bg-amber-500/10 border-amber-500/20 text-amber-500 animate-pulse" 
              : "bg-slate-800/40 border-slate-800 text-slate-500"
          }`}>
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-slate-400 font-mono block uppercase tracking-wider">
              Alertas de Estoque {selectedSegmentFilter !== "Todos" ? `(${selectedSegmentFilter})` : ""}
            </span>
            <span className={`text-base md:text-lg font-bold mt-0.5 block ${criticalItemsCount > 0 ? "text-amber-500" : "text-slate-450"}`}>
              {criticalItemsCount} {criticalItemsCount === 1 ? "crítico" : "críticos"}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 md:gap-6">
        {/* Form Column (Left 5/12 width on large screens) */}
        <div className="lg:col-span-5 min-w-0">
          <div className={`bg-brand-card border rounded-2xl p-3.5 md:p-6 relative transition-all duration-300 ${
            editingId 
              ? "border-brand-magenta ring-1 ring-brand-magenta/30 shadow-[0_0_15px_rgba(255,0,127,0.15)]" 
              : "border-slate-800 shadow-lg shadow-black/20"
          }`}>
            <h2 className="text-base md:text-lg font-bold text-white mb-3.5 md:mb-5 flex items-center gap-2">
              <span className={`h-5 w-1.5 rounded transition-all ${editingId ? "bg-brand-magenta animate-pulse" : "bg-brand-magenta"}`}></span>
              {editingId ? "Editar Produto" : "Novo Produto / Serviço"}
            </h2>

            {editingId && (
              <div className="mb-4 bg-brand-magenta/10 border border-brand-magenta/20 p-2.5 text-center text-[10px] text-brand-magenta font-mono uppercase tracking-wider rounded-lg animate-pulse">
                Aviso: Você está editando um produto existente do catálogo.
              </div>
            )}

            {errorMessage && (
              <div className="mb-4 p-3 text-xs bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl flex items-center gap-2">
                <X className="h-4 w-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSaveProduct} className="space-y-4">
              {/* Importar Produtos por Foto da Notinha Button (Cyan/Purple Gradient) */}
              {!editingId && (
                <div className="space-y-1.5">
                  <div className="flex items-stretch gap-1.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isAnalyzing}
                      className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3.5 bg-gradient-to-r from-cyan-500 via-sky-500 to-purple-600 hover:brightness-110 text-xs text-white font-black uppercase tracking-wider rounded-xl border border-cyan-300/50 shadow-[0_0_20px_rgba(34,211,238,0.28)] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
                    >
                      {isAnalyzing ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <ImageIcon className="h-4 w-4 shrink-0" />
                      )}
                      <span>
                        {isAnalyzing
                          ? "Lendo Notinha com IA..."
                          : "Importar Produtos por Foto da Notinha"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isAnalyzing}
                      className="px-3 py-2.5 rounded-xl bg-purple-600/80 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1 border border-purple-300/40 cursor-pointer transition active:scale-95 disabled:opacity-50 shrink-0"
                      title="Abrir câmera para fotografar notinha"
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                    </button>
                  </div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImageUpload}
                    accept="image/*"
                    className="hidden"
                  />
                  <input
                    type="file"
                    ref={cameraInputRef}
                    onChange={handleImageUpload}
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                  />
                </div>
              )}

              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                  Nome / Descrição do Item <span className="text-brand-magenta">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Impressão Banner Lona 440g 1x1m"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-850 rounded-xl py-2 px-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-magenta transition-all"
                />
              </div>

              {/* Segmento Selector (GRÁFICO / PAPELARIA / CELULAR) */}
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                  Segmento <span className="text-brand-magenta">*</span>
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["Gráfica", "Papelaria", "Celular"] as BusinessSegment[])
                    .filter((seg) => activeSegments.includes(seg) || (Boolean(editingId) && productSegment === seg))
                    .map((seg) => {
                    const isActive = productSegment === seg;
                    const activeClass =
                      seg === "Gráfica"
                        ? "bg-brand-magenta/20 border-brand-magenta text-white shadow-[0_0_12px_rgba(255,0,127,0.22)]"
                        : seg === "Papelaria"
                        ? "bg-emerald-500/20 border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                        : "bg-sky-500/20 border-sky-400 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.2)]";
                    return (
                      <button
                        key={seg}
                        type="button"
                        onClick={() => setProductSegment(seg)}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          isActive
                            ? activeClass
                            : "bg-slate-950 border-slate-850 text-slate-400 hover:text-white hover:border-slate-700"
                        }`}
                      >
                        {seg === "Gráfica" ? (
                          <Printer className="h-3.5 w-3.5 shrink-0" />
                        ) : seg === "Papelaria" ? (
                          <Pencil className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Smartphone className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{getSegmentBadgeLabel(seg)}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Categoria Select + "+ Nova" inline creator */}
              <div>
                <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                  Categoria
                </label>
                <div className="flex items-center gap-1.5">
                  <select
                    value={productCategory}
                    onChange={(e) => setProductCategory(e.target.value)}
                    className="flex-1 min-w-0 bg-slate-950 border border-slate-850 rounded-xl py-2 px-3 text-xs font-semibold text-white focus:outline-none focus:border-brand-cyan transition-all cursor-pointer"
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
                    onClick={() => setShowInlineNewCat((v) => !v)}
                    className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-300 text-xs font-extrabold flex items-center gap-1 shrink-0 cursor-pointer"
                    title="Criar nova categoria"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    <span>+ Nova</span>
                  </button>
                </div>
                {showInlineNewCat && (
                  <div className="flex items-center gap-1.5 mt-2">
                    <input
                      type="text"
                      value={inlineNewCatName}
                      onChange={(e) => setInlineNewCatName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleCreateInlineCategory();
                        }
                      }}
                      placeholder="Nome da nova categoria..."
                      className="flex-1 min-w-0 bg-slate-950 border border-cyan-400/60 rounded-xl py-1.5 px-3 text-xs text-white outline-none"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={handleCreateInlineCategory}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer"
                    >
                      Criar
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowInlineNewCat(false)}
                      className="p-1.5 rounded-xl bg-slate-800 text-slate-300 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-4">
                  <div className="min-w-0">
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                      Preço de Custo (R$)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-[10.5px] font-mono text-slate-500">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="0.00"
                        value={costPrice}
                        onChange={(e) => setCostPrice(e.target.value.replace(",", "."))}
                        className="w-full bg-slate-950 border border-slate-850 rounded-xl py-2 pl-8 pr-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-brand-magenta transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                      Preço de Venda (R$) <span className="text-brand-magenta">*</span>
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-2.5 text-[10.5px] font-mono text-slate-500">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        required
                        placeholder="0.00"
                        value={salePrice}
                        onChange={(e) => setSalePrice(e.target.value.replace(",", "."))}
                        className={`w-full border rounded-xl py-2 pl-8 pr-2 text-xs font-mono transition-all outline-none ${
                          (!salePrice || parseFloat(salePrice) === 0) && description.trim() !== ""
                            ? "bg-amber-950/40 border-amber-500/50 text-amber-200 placeholder-amber-700/50 focus:border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.15)]"
                            : "bg-slate-950 border-slate-850 text-white placeholder-slate-500 focus:border-brand-magenta"
                        }`}
                      />
                    </div>
                    {(!salePrice || parseFloat(salePrice) === 0) && description.trim() !== "" && (
                      <span className="text-[9px] font-bold text-amber-500 mt-1 block flex items-center gap-1 animate-pulse">
                        <AlertTriangle className="h-3 w-3 shrink-0" /> Defina o preço de venda!
                      </span>
                    )}
                  </div>
                </div>

                {/* Advanced Margin Calculator Preview Card */}
                {parseFloat(salePrice) > 0 && (
                  <div className="bg-slate-950/50 rounded-xl p-4 border border-slate-850 space-y-2.5 animate-fade-in">
                    <div className="flex justify-between items-center text-xs font-mono">
                      <span className="text-slate-400 flex items-center gap-1.5">
                        <TrendingUp className="h-3.5 w-3.5 text-brand-cyan" /> Lucro Líquido:
                      </span>
                      <span className="font-bold text-emerald-450 font-mono">
                        R$ {formatBRL(parseFloat(salePrice) - (parseFloat(costPrice) || 0))}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs font-mono">
                      <span className="text-slate-400 font-sans">Margem Comercial:</span>
                      <span className={`font-bold ${parseFloat(salePrice) - (parseFloat(costPrice) || 0) > 0 ? "text-emerald-450" : "text-amber-500"}`}>
                        {parseFloat(salePrice) > 0 
                          ? (((parseFloat(salePrice) - (parseFloat(costPrice) || 0)) / parseFloat(salePrice)) * 100).toFixed(1)
                          : "0.0"}%
                      </span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-4">
                  <div className="min-w-0">
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                      Estoque Mínimo
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Ex: 5"
                      value={minStock}
                      onChange={(e) => setMinStock(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-850 rounded-xl py-2 px-3 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-brand-magenta transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase font-bold text-slate-400 mb-1.5 tracking-wider">
                      Estoque Atual
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Ex: 25"
                      value={currentStock}
                      onChange={(e) => setCurrentStock(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-850 rounded-xl py-2 px-3 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-brand-magenta transition-all"
                    />
                  </div>
                </div>

                <div className="flex gap-2.5 pt-3">
                  {editingId && (
                    <button
                      type="button"
                      onClick={resetForm}
                      className="flex-1 bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-slate-300 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer border border-slate-700"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={!salePrice || parseFloat(salePrice) === 0}
                    className={`flex-grow py-2.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-lg select-none ${
                      (!salePrice || parseFloat(salePrice) === 0)
                        ? "bg-slate-800 border border-slate-850 text-slate-400 cursor-not-allowed opacity-60 shadow-none"
                        : "bg-brand-magenta hover:bg-brand-magenta/90 active:scale-[0.98] text-white cursor-pointer shadow-brand-magenta/20"
                    }`}
                    title={(!salePrice || parseFloat(salePrice) === 0) ? "Defina o preço de venda antes de cadastrar" : ""}
                  >
                    <Save className="h-4 w-4" />
                    {editingId ? "Salvar Alterações" : "Cadastrar Produto"}
                  </button>
                </div>
              </form>
          </div>
        </div>

        {/* Directory Column (Right 7/12 width) */}
        <div className="lg:col-span-7 flex flex-col space-y-3 md:space-y-4 min-w-0">
          {/* Controls Bar: Search on left, filter tabs on right */}
          <div className="flex flex-col md:flex-row gap-2.5 md:gap-3 items-stretch md:items-center justify-between">
            {/* Search inputs */}
            <div className="relative flex-grow min-w-0">
              <span className="absolute left-3.5 top-3">
                <Search className="h-4 w-4 text-slate-500" />
              </span>
              <input
                type="text"
                placeholder="Pesquisar catálogo de produtos por descrição..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-slate-900/90 border border-slate-800 rounded-2xl py-2.5 pl-10 pr-4 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-slate-700 font-mono transition-all"
              />
            </div>

            {/* Premium Stock filter tabs */}
            <div className="flex bg-slate-950 p-1.5 rounded-2xl border border-slate-850 shrink-0 self-start md:self-auto w-full md:w-auto overflow-x-auto gap-1">
              <button
                type="button"
                onClick={() => setStockFilter("all")}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
                  stockFilter === "all"
                    ? "bg-slate-900 text-brand-cyan border border-slate-800 shadow"
                    : "text-slate-450 hover:text-slate-200"
                }`}
              >
                Todos
              </button>
              <button
                type="button"
                onClick={() => setStockFilter("low")}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
                  stockFilter === "low"
                    ? "bg-slate-900 text-amber-500 border border-slate-800 shadow"
                    : "text-slate-450 hover:text-slate-200"
                }`}
              >
                Baixo
              </button>
              <button
                type="button"
                onClick={() => setStockFilter("out")}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
                  stockFilter === "out"
                    ? "bg-slate-900 text-red-400 border border-slate-800 shadow"
                    : "text-slate-450 hover:text-slate-200"
                }`}
              >
                Zero
              </button>
              <button
                type="button"
                onClick={() => setStockFilter("profitable")}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-all ${
                  stockFilter === "profitable"
                    ? "bg-slate-900 text-brand-magenta border border-slate-800 shadow animate-pulse hover:animate-none"
                    : "text-slate-450 hover:text-slate-200"
                }`}
                title="Ordenar por maior margem de lucro estimado"
              >
                Lucros
              </button>
            </div>
          </div>

          {/* Active vs Deleted Toggle Bar */}
          <div className="flex items-center justify-between px-1 select-none">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-widest font-mono">
              {showDeletedLog ? "Histórico de Itens Excluídos" : "Diretório do Catálogo Ativo"}
            </span>
            <button
              type="button"
              onClick={() => setShowDeletedLog(!showDeletedLog)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-mono font-bold tracking-wider border transition-all cursor-pointer ${
                showDeletedLog
                  ? "bg-red-500/10 hover:bg-red-500/20 text-red-400 border-red-500/30 shadow-sm"
                  : "bg-slate-900/60 hover:bg-slate-800 border-slate-800 text-slate-450 hover:text-slate-200"
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {showDeletedLog ? "Ver Catálogo Ativo" : `Ver Itens Excluídos (${deletedProducts.length})`}
            </button>
          </div>

          {/* Filtros rápidos por segmento no topo da lista (respeitando módulos ativos na aba Empresa) */}
          {!showDeletedLog && (
            <div className="flex flex-wrap items-center gap-2 px-0.5">
              {(
                [
                  {
                    seg: "Todos" as const,
                    label: "TODOS",
                    visible: true,
                    icon: LayoutGrid,
                    activeClass:
                      "bg-gradient-to-r from-cyan-400 via-sky-500 to-blue-600 text-white border-cyan-300/80 shadow-lg shadow-cyan-500/40",
                    inactiveClass:
                      "bg-cyan-950/35 hover:bg-cyan-950/60 text-cyan-200 border-cyan-500/50 shadow-[0_0_12px_rgba(34,211,238,0.16)]",
                  },
                  {
                    seg: "Gráfica" as const,
                    label: "GRÁFICO",
                    visible: companyModules.grafica,
                    icon: Printer,
                    activeClass:
                      "bg-gradient-to-r from-pink-500 via-fuchsia-500 to-rose-600 text-white border-pink-300/80 shadow-lg shadow-pink-500/40",
                    inactiveClass:
                      "bg-pink-950/35 hover:bg-pink-950/60 text-pink-200 border-pink-500/55 shadow-[0_0_12px_rgba(236,72,153,0.18)]",
                  },
                  {
                    seg: "Papelaria" as const,
                    label: "PAPELARIA",
                    visible: companyModules.papelaria,
                    icon: Pencil,
                    activeClass:
                      "bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 text-white border-emerald-300/80 shadow-lg shadow-emerald-500/40",
                    inactiveClass:
                      "bg-emerald-950/35 hover:bg-emerald-950/60 text-emerald-200 border-emerald-500/55 shadow-[0_0_12px_rgba(16,185,129,0.18)]",
                  },
                  {
                    seg: "Celular" as const,
                    label: "CELULAR",
                    visible: companyModules.celular,
                    icon: Smartphone,
                    activeClass:
                      "bg-gradient-to-r from-sky-500 via-violet-600 to-indigo-600 text-white border-sky-300/80 shadow-lg shadow-sky-500/40",
                    inactiveClass:
                      "bg-sky-950/35 hover:bg-sky-950/60 text-sky-200 border-sky-500/55 shadow-[0_0_12px_rgba(56,189,248,0.18)]",
                  },
                ] as const
              )
                .filter((btn) => btn.visible)
                .map((btn) => {
                  const Icon = btn.icon;
                  const isSelected = selectedSegmentFilter === btn.seg;
                  return (
                    <button
                      key={btn.seg}
                      type="button"
                      onClick={() => {
                        setSelectedSegmentFilter(btn.seg);
                        setSelectedCategoryFilter("Todas");
                        if (btn.seg !== "Todos" && !editingId && !description.trim()) {
                          setProductSegment(btn.seg);
                        }
                      }}
                      title={`${btn.label} (${segmentCounts[btn.seg]} itens)`}
                      className={`px-3.5 py-1.5 rounded-full border text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                        isSelected ? btn.activeClass : btn.inactiveClass
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span>{btn.label}</span>
                      <span className={`px-1.5 py-0.2 rounded-full text-[9px] font-mono ${isSelected ? "bg-black/25 text-white" : "bg-black/30 text-slate-300"}`}>
                        {segmentCounts[btn.seg]}
                      </span>
                    </button>
                  );
                })}
            </div>
          )}

          {/* Directory Listings container */}
          <div className="bg-brand-card border border-slate-800 rounded-2xl overflow-hidden shadow-lg shadow-black/20 w-full">
            <div className="w-full overflow-x-auto">
              {showDeletedLog ? (
                displayDeletedProducts.length === 0 ? (
                  <div className="p-10 text-center select-none">
                    <Trash2 className="h-12 w-12 text-slate-600/55 mx-auto mb-3 opacity-30 animate-pulse" />
                    <p className="text-xs text-slate-400 font-sans font-medium">Nenhum item excluído encontrado.</p>
                    <p className="text-[10px] text-slate-500 font-mono mt-1">Todos os itens excluídos estarão visíveis aqui.</p>
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-900/90 text-[10px] font-mono font-bold text-slate-400 border-b border-slate-800 uppercase tracking-wider">
                        <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 font-sans text-slate-400">PRODUTO / SERVIÇO EXCLUÍDO</th>
                        <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 font-mono">Custo / Venda</th>
                        <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 font-mono">LUCRO ESTIMADO</th>
                        <th className="py-2.5 px-2.5 md:py-3.5 md:px-4">ESTOQUE</th>
                        <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 text-right">AÇÕES</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-850/40 text-xs">
                      {(Array.isArray(displayDeletedProducts) ? displayDeletedProducts : []).map((p) => (
                        <tr key={p.id} className="hover:bg-slate-900/35 transition-colors bg-red-500/[0.005]">
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 text-slate-200 font-medium font-sans">
                            <span className="flex items-center gap-1.5">
                              <span className="h-1.5 w-1.5 rounded-full bg-red-500 shrink-0 shadow shadow-red-500/50" />
                              {p.description}
                            </span>
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 font-mono">
                            <div className="text-[10px] text-slate-500 font-medium">Custo: R$ {formatBRL(p.costPrice)}</div>
                            <div className="text-slate-100 font-semibold mt-0.5">Venda: R$ {formatBRL(p.salePrice)}</div>
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 font-mono">
                            <div className="text-emerald-450 font-bold">R$ {formatBRL(p.profit)}</div>
                            <div className="text-[10.5px] text-slate-450">
                              Margem: {p.salePrice > 0 ? (((Number(p.salePrice) - (Number(p.costPrice) || 0)) / Number(p.salePrice)) * 100).toFixed(1) : "0.0"}%
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 font-mono text-slate-350">
                            <span className="text-sm font-bold">{p.currentStock}</span>
                            <span className="text-[9.5px] text-slate-500 font-normal">/{p.minStock}</span>
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleEditProduct(p)}
                                className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-800 text-[10px] font-mono font-bold tracking-wider text-slate-350 hover:text-brand-cyan hover:border-brand-cyan/30 transition-all cursor-pointer flex items-center gap-1"
                                title="Editar produto e voltar ao sistema"
                              >
                                <Edit className="h-3.5 w-3.5" />
                                Editar
                              </button>
                              
                              <button
                                type="button"
                                onClick={() => handleRestoreProduct(p)}
                                className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-850 border border-slate-800 text-[10px] font-mono font-bold tracking-wider text-slate-350 hover:text-emerald-400 hover:border-emerald-400/30 transition-all cursor-pointer flex items-center gap-1"
                                title="Voltar produto de novo ao sistema"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Restaurar
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : displayProducts.length === 0 ? (
                <div className="p-10 text-center">
                  <Boxes className="h-12 w-12 text-slate-600 mx-auto mb-3 opacity-40 animate-pulse" />
                  <p className="text-xs text-slate-400">Nenhum produto cadastrado que atenda os critérios.</p>
                  <p className="text-[10px] text-slate-500 mt-1">Insira um cadastro novo ou altere as abas de filtro.</p>
                </div>
              ) : (
                <>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-900/90 text-[10px] font-mono font-bold text-slate-400 border-b border-slate-800 selection:bg-slate-800 uppercase tracking-wider selection:text-white">
                      <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 font-sans text-slate-400">PRODUTO / SERVIÇO</th>
                      <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 font-mono">Custo / Venda</th>
                      <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 font-mono">LUCRO ESTIMADO</th>
                      <th className="py-2.5 px-2.5 md:py-3.5 md:px-4">Estoque / Min</th>
                      <th className="py-2.5 px-2.5 md:py-3.5 md:px-4 text-right">AÇÕES</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-850/40 text-xs">
                    {(Array.isArray(displayProducts) ? displayProducts.slice(0, visibleProductsCount) : []).map((p) => {
                      const isLowStock = p.currentStock <= p.minStock;
                      const isOutOfStock = p.currentStock === 0;
                      return (
                        <tr key={p.id} className={`hover:bg-slate-900/35 transition-colors ${
                          isOutOfStock 
                            ? "bg-red-500/[0.015]" 
                            : isLowStock 
                              ? "bg-amber-500/[0.01]" 
                              : ""
                        }`}>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 text-slate-200 font-medium font-sans">
                            <div>{p.description}</div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {(() => {
                                const seg = getProductSegment(p);
                                const segBadgeClass =
                                  seg === "Gráfica"
                                    ? "bg-brand-magenta/10 border-brand-magenta/35 text-pink-300"
                                    : seg === "Papelaria"
                                    ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-300"
                                    : "bg-sky-500/10 border-sky-500/35 text-sky-300";
                                return (
                                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[9.5px] font-bold uppercase ${segBadgeClass}`}>
                                    {getSegmentBadgeLabel(seg)}
                                  </span>
                                );
                              })()}
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-[9.5px] font-mono text-cyan-300/90">
                                <Tag className="h-2.5 w-2.5" />
                                {resolveProductCategory(p, productMetaMap)}
                              </span>
                            </div>
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 font-mono">
                            <div className="text-[10px] text-slate-500 font-medium">Custo: R$ {formatBRL(p.costPrice)}</div>
                            <div className="text-slate-100 font-semibold mt-0.5">Venda: R$ {formatBRL(p.salePrice)}</div>
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 font-mono">
                            <div className="text-emerald-450 font-bold">R$ {formatBRL(p.profit)}</div>
                            <div className="text-[10.5px] text-slate-450">
                              Margem: {p.salePrice > 0 ? (((Number(p.salePrice) - (Number(p.costPrice) || 0)) / Number(p.salePrice)) * 100).toFixed(1) : "0.0"}%
                            </div>
                          </td>
                          {/* Rich Inventory Adjuster column */}
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4">
                            <div className="flex items-center gap-2">
                              {/* Decrease Button */}
                              <button
                                type="button"
                                onClick={() => handleQuickAdjustStock(p.id, -1)}
                                className="h-6 w-6 rounded-lg bg-slate-950 hover:bg-slate-850 border border-slate-850 flex items-center justify-center text-slate-400 hover:text-red-400 active:scale-[0.85] active:border-red-500/20 active:bg-red-500/5 transition-all cursor-pointer font-bold shrink-0 shadow-inner"
                                title="Reduzir 1 item do estoque"
                              >
                                <Minus className="h-3 w-3" />
                              </button>

                              <div className={`flex items-center gap-1 font-mono min-w-[50px] justify-center ${
                                isOutOfStock 
                                  ? "text-red-500 font-extrabold" 
                                  : isLowStock 
                                    ? "text-amber-500 font-bold" 
                                    : "text-slate-350"
                              }`}>
                                <span className="text-sm font-bold">{p.currentStock}</span>
                                <span className="text-[9.5px] text-slate-500 font-normal">/{p.minStock}</span>
                              </div>

                              {/* Increase Button */}
                              <button
                                type="button"
                                onClick={() => handleQuickAdjustStock(p.id, 1)}
                                className="h-6 w-6 rounded-lg bg-slate-950 hover:bg-slate-850 border border-slate-850 flex items-center justify-center text-slate-400 hover:text-emerald-450 active:scale-[0.85] active:border-emerald-500/20 active:bg-emerald-500/5 transition-all cursor-pointer font-bold shrink-0 shadow-inner"
                                title="Adicionar 1 item ao estoque"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            
                            {isLowStock && (
                              <div className="mt-1.5 flex select-none">
                                <span className={`inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${
                                  isOutOfStock 
                                    ? "bg-red-500/10 border-red-500/20 text-red-400 font-bold"
                                    : "bg-amber-500/10 border-amber-500/20 text-amber-500"
                                }`}>
                                  <AlertTriangle className="h-2.5 w-2.5 shrink-0" />
                                  {isOutOfStock ? "Esgotado!" : "Baixo!"}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 md:py-4 md:px-4 text-right">
                            {deleteConfirmId === p.id ? (
                              <div className="flex justify-end items-center gap-1.5 animate-fade-in select-none">
                                <span className="text-[10px] text-red-400 font-bold">Excluir?</span>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const deletedId = p.id;
                                    const deletedProduct = catalogProducts.find(prod => prod.id === deletedId);

                                    // Remove immediately from active catalog list and local cache
                                    setCatalogProducts(prev => {
                                      const next = (Array.isArray(prev) ? prev : []).filter(prod => prod.id !== deletedId);
                                      syncLocalCatalogCache(next);
                                      return next;
                                    });
                                    setDeleteConfirmId(null);

                                    if (companyOwnerId && isSuperDbConfigured()) {
                                      const delRes = await dbDeleteCatalogProduct(deletedId, companyOwnerId);
                                      if (!delRes.success) {
                                        if (deletedProduct) {
                                          setCatalogProducts(prev => {
                                            const restored = [deletedProduct, ...(Array.isArray(prev) ? prev : []).filter(prod => prod.id !== deletedId)];
                                            syncLocalCatalogCache(restored);
                                            return restored;
                                          });
                                        }
                                        addToast(delRes.error || "Erro ao excluir produto do banco de dados.", "error");
                                        return;
                                      }
                                      notifyRealtimeSync(companyOwnerId, "products_updated", { deletedId });
                                    }

                                    if (deletedProduct) {
                                      setDeletedProducts(prev => {
                                        const next = [deletedProduct, ...prev.filter(x => x.id !== deletedId)];
                                        if (deletedProductsCacheKey) {
                                          try { localStorage.setItem(deletedProductsCacheKey, JSON.stringify(next)); } catch {}
                                        }
                                        return next;
                                      });

                                      if (companyOwnerId) {
                                        const auditRecord: DeletionAuditRecord = {
                                          id: `del_prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                                          deletedAt: new Date().toISOString(),
                                          itemType: "produto",
                                          itemId: deletedProduct.id,
                                          itemTitle: deletedProduct.description || "Produto",
                                          totalValue: Number(deletedProduct.salePrice) || 0,
                                          details: `Custo: R$ ${(Number(deletedProduct.costPrice) || 0).toFixed(2)} | Venda: R$ ${(Number(deletedProduct.salePrice) || 0).toFixed(2)} | Estoque: ${deletedProduct.currentStock ?? 0}`,
                                          deletedByUserId: currentUser?.id || "",
                                          deletedByName: currentUser?.name || "Administrador",
                                          deletedByUsername: currentUser?.username || "admin",
                                          deletedByRole: currentUser?.role === "atendente" ? "atendente" : "administrador"
                                        };
                                        saveLocalDeletionAuditRecord(auditRecord, companyOwnerId);
                                      }
                                    }

                                    addToast("Produto excluído e registrado no histórico de exclusões.", "info");
                                    if (editingId === deletedId) {
                                      resetForm();
                                    }
                                  }}
                                  className="bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors shadow shadow-red-900/30"
                                  title="Confirmar exclusão"
                                >
                                  Sim
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="bg-slate-800 hover:bg-slate-700 text-slate-350 px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer transition-colors"
                                >
                                  Não
                                </button>
                              </div>
                            ) : (
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleEditProduct(p)}
                                  className="text-slate-450 hover:text-white p-1.5 rounded-lg hover:bg-slate-850 cursor-pointer transition-colors"
                                  title="Editar item"
                                >
                                  <Edit className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(p.id)}
                                  className="text-slate-500 hover:text-red-400 p-1.5 rounded-lg hover:bg-slate-850 cursor-pointer transition-colors"
                                  title="Excluir item"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {Array.isArray(displayProducts) && displayProducts.length > visibleProductsCount && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-slate-950/70 border-t border-slate-800 text-xs">
                    <span className="text-slate-400 font-mono">
                      Mostrando <strong className="text-slate-200">{Math.min(visibleProductsCount, displayProducts.length)}</strong> de{" "}
                      <strong className="text-slate-200">{displayProducts.length}</strong> produtos
                    </span>
                    <button
                      type="button"
                      onClick={() => setVisibleProductsCount((prev) => prev + 30)}
                      className="px-3 py-1.5 rounded-lg bg-brand-cyan/15 hover:bg-brand-cyan/25 border border-brand-cyan/40 text-brand-cyan font-bold text-xs cursor-pointer transition-colors"
                    >
                      Carregar mais (+30)
                    </button>
                  </div>
                )}
                </>
              )}
            </div>
          </div>
        </div>
      </div>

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
        defaultCategory={
          selectedCategoryFilter !== "Todas" ? selectedCategoryFilter : "Geral"
        }
        defaultSegment={productSegment}
        availableSegments={activeSegments}
        onSegmentChange={(seg) => setProductSegment(seg)}
        onCreateCategory={(newCat) => {
          ensureCategoryExists(newCat);
        }}
        onSaveSelected={handleSaveBatchImportedProducts}
        addToast={addToast}
      />
    </div>
  );
}
