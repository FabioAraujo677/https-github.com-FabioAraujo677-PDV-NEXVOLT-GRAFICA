import React, { useState, useEffect, useMemo } from "react";
import {
  FileText,
  X,
  Trash2,
  Edit3,
  CheckCircle2,
  Download,
  MessageCircle,
  Search,
  Clock,
  AlertCircle,
  Loader2,
  Phone,
  Calendar,
  Layers,
  Sparkles,
  ShoppingBag,
  Smartphone,
  QrCode,
  Banknote,
  CreditCard,
  Wallet
} from "lucide-react";
import {
  SavedOrcamento,
  convertSaleToSavedOrcamento,
  convertSavedOrcamentoToSale,
  safeExtractItemsArray
} from "../utils/orcamentoHelpers";
import { Sale, inferSaleSegment, isCelularOsSale, normalizeBusinessSegment } from "../types";
import { dbGetOrcamentos, dbDeleteOrcamento, dbDeleteSaleDetailed, isSuperDbConfigured, getSuperdb } from "../superdb";
import { loadOfflineMirror, isBrowserOnline } from "../utils/offlineSyncQueue";
import {
  drawSingleCopyBudgetPdf,
  savePdfDocument,
  convertSketchToWhiteBackgroundPng,
} from "../utils/receiptPdfHelper";
import { jsPDF } from "jspdf";

export type BudgetAuthorizationPaymentMode = "full" | "partial" | "pickup";
export type BudgetAuthorizationPaymentMethod = "pix" | "dinheiro" | "crédito" | "débito";

export interface BudgetAuthorizationPayload {
  entry: UnifiedBudgetEntry;
  paymentMode: BudgetAuthorizationPaymentMode;
  paidNow: number;
  balanceDue: number;
  paymentMethod: BudgetAuthorizationPaymentMethod;
}

export interface UnifiedBudgetEntry {
  id: string;
  clientName: string;
  clientPhone?: string;
  notes?: string;
  origin: "Orçamentos e Medidas" | "Nova Venda" | "CELULAR" | "PAPELARIA";
  createdAt: string;
  itemsCount: number;
  itemsSummary: string;
  totalAmount: number;
  downPayment?: number;
  rawType: "orcamento" | "sale";
  rawOrcamento?: SavedOrcamento;
  rawSale?: Sale;
}

interface SavedOrcamentosModalProps {
  isOpen: boolean;
  onClose: () => void;
  company?: any;
  currentUser?: any;
  userId?: string;
  addToast: (msg: string, type?: "success" | "error" | "info") => void;
  budgets?: Sale[];
  sales?: Sale[];
  initialDbOrcamentos?: SavedOrcamento[];
  onDbOrcamentosChange?: (list: SavedOrcamento[]) => void;
  onOrcamentosCountChange?: (count: number) => void;
  onEditOrcamento: (saved: SavedOrcamento) => void;
  onEditSaleBudget?: (sale: Sale) => void;
  onSendToSale: (saved: SavedOrcamento | Sale) => void;
  onAuthorizeBudget?: (payload: BudgetAuthorizationPayload) => Promise<boolean> | boolean;
  onDeleteBudget?: (id: string) => void;
}

export function SavedOrcamentosModal({
  isOpen,
  onClose,
  company,
  currentUser,
  userId,
  addToast,
  budgets = [],
  sales = [],
  initialDbOrcamentos,
  onDbOrcamentosChange,
  onOrcamentosCountChange,
  onEditOrcamento,
  onEditSaleBudget,
  onSendToSale,
  onAuthorizeBudget,
  onDeleteBudget,
}: SavedOrcamentosModalProps) {
  const [dbOrcamentos, setDbOrcamentos] = useState<SavedOrcamento[]>(() =>
    Array.isArray(initialDbOrcamentos) ? initialDbOrcamentos : []
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [authorizingId, setAuthorizingId] = useState<string | null>(null);
  const [pendingAuthEntry, setPendingAuthEntry] = useState<UnifiedBudgetEntry | null>(null);
  const [authPaymentMode, setAuthPaymentMode] = useState<BudgetAuthorizationPaymentMode>("full");
  const [authPartialInput, setAuthPartialInput] = useState<string>("");
  const [authPaymentMethod, setAuthPaymentMethod] = useState<BudgetAuthorizationPaymentMethod>("pix");
  const [authError, setAuthError] = useState<string>("");

  const tenantRef = currentUser || userId;
  const companyOwnerId = (typeof userId === "string" && userId.trim()) ? userId.trim() : (currentUser?.owner_id || currentUser?.id || "");

  const fetchDbOrcamentos = async () => {
    if (!companyOwnerId) {
      setDbOrcamentos([]);
      return;
    }
    setIsLoading(true);
    try {
      if (!isSuperDbConfigured() || !isBrowserOnline()) {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
        setDbOrcamentos(cached);
        return;
      }
      const res = await dbGetOrcamentos(tenantRef);
      if (!res.error && Array.isArray(res.data)) {
        setDbOrcamentos(res.data);
        onDbOrcamentosChange?.(res.data);
      } else {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
        setDbOrcamentos(cached);
        onDbOrcamentosChange?.(cached);
      }
    } catch {
      const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
      setDbOrcamentos(cached);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (Array.isArray(initialDbOrcamentos)) {
      setDbOrcamentos(initialDbOrcamentos);
    }
  }, [initialDbOrcamentos]);

  useEffect(() => {
    if (isOpen) {
      void fetchDbOrcamentos();
    } else {
      setPendingAuthEntry(null);
      setAuthError("");
    }
  }, [isOpen]);

  // Combine and deduplicate budgets from both sources
  const unifiedList = useMemo<UnifiedBudgetEntry[]>(() => {
    const list: UnifiedBudgetEntry[] = [];
    const seenIds = new Set<string>();
    const convertedSaleIds = new Set<string>(
      (Array.isArray(sales) ? sales : [])
        .filter((s) => s && !s.isBudget && s.id)
        .map((s) => String(s.id))
    );

    // 1. Add budgets from Nova Venda (sales table with is_budget = true)
    if (Array.isArray(budgets)) {
      for (const sale of budgets) {
        if (!sale || !sale.id || sale.isBudget === false || convertedSaleIds.has(String(sale.id)) || seenIds.has(String(sale.id))) continue;
        seenIds.add(String(sale.id));

        const items = safeExtractItemsArray(sale);
        const itemsSummary = items.length > 0
          ? items
              .map((i: any) => `${i?.quantity || 1}x ${i?.description || i?.materialName || i?.nome || i?.name || "Item"}`)
              .join(" • ")
          : (sale?.serviceDescription || sale?.notes || "Orçamento sem itens detalhados");

        const resolvedSeg = isCelularOsSale(sale) ? "Celular" : inferSaleSegment(sale);
        const resolvedOrigin: UnifiedBudgetEntry["origin"] =
          resolvedSeg === "Celular"
            ? "CELULAR"
            : resolvedSeg === "Papelaria"
            ? "PAPELARIA"
            : "Nova Venda";

        list.push({
          id: String(sale.id),
          clientName: String(sale.clientName || (sale as any).client_name || "Cliente"),
          clientPhone: sale.clientPhone || (sale as any).client_phone || "",
          notes: sale.deliveryReason || sale.notes || "",
          origin: resolvedOrigin,
          createdAt: sale.date || (sale as any).created_at || (sale as any).createdAt || new Date().toISOString(),
          itemsCount: Math.max(1, items.length),
          itemsSummary,
          totalAmount: Number(sale.totalValue ?? (sale as any).total_amount ?? (sale as any).totalAmount ?? 0) || 0,
          downPayment: Number(sale.downPayment ?? (sale as any).down_payment ?? 0) || 0,
          rawType: "sale",
          rawSale: sale,
          rawOrcamento: convertSaleToSavedOrcamento(sale),
        });
      }
    }

    // 2. Add budgets from Orçamentos e Medidas (orcamentos table)
    if (Array.isArray(dbOrcamentos)) {
      for (const orc of dbOrcamentos) {
        if (!orc || !orc.id || convertedSaleIds.has(String(orc.id)) || seenIds.has(String(orc.id))) continue;
        seenIds.add(String(orc.id));

        const items = safeExtractItemsArray(orc);
        const itemsSummary = items.length > 0
          ? items
              .map((i: any) => `${i?.quantity || 1}x ${i?.materialName || i?.description || (i?.isCustomText ? "Item Avulso" : "Produto")}`)
              .join(" • ")
          : (orc.notes || "Orçamento sem itens detalhados");

        const orcSeg = normalizeBusinessSegment((orc as any)?.segmento ?? (orc as any)?.segment ?? orc.origin);
        const orcOrigin: UnifiedBudgetEntry["origin"] =
          orcSeg === "Celular"
            ? "CELULAR"
            : orcSeg === "Papelaria"
            ? "PAPELARIA"
            : "Orçamentos e Medidas";

        list.push({
          id: String(orc.id),
          clientName: String(orc.clientName || (orc as any).client_name || "Cliente"),
          clientPhone: orc.clientPhone || (orc as any).client_phone || "",
          notes: orc.notes || "",
          origin: orcOrigin,
          createdAt: orc.createdAt || (orc as any).created_at || new Date().toISOString(),
          itemsCount: Math.max(1, items.length),
          itemsSummary,
          totalAmount: Number(orc.totalAmount ?? (orc as any).total_amount ?? 0) || 0,
          downPayment: Number(orc.downPayment ?? (orc as any).down_payment ?? 0) || 0,
          rawType: "orcamento",
          rawOrcamento: orc,
          rawSale: convertSavedOrcamentoToSale(orc),
        });
      }
    }

    // Sort by newest first
    return list.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime() || 0;
      const timeB = new Date(b.createdAt).getTime() || 0;
      return timeB - timeA;
    });
  }, [budgets, sales, dbOrcamentos]);

  // Update total count only when modal is open & loaded (never clobber with partial closed state)
  useEffect(() => {
    if (isOpen && !isLoading) {
      onOrcamentosCountChange?.(unifiedList.length);
    }
  }, [isOpen, isLoading, unifiedList.length, onOrcamentosCountChange]);

  const handleDelete = async (entry: UnifiedBudgetEntry) => {
    if (!window.confirm(`Tem certeza que deseja excluir o orçamento de "${entry.clientName}"?`)) {
      return;
    }
    setDeletingId(entry.id);
    try {
      if (entry.rawType === "orcamento") {
        const res = await dbDeleteOrcamento(entry.id, tenantRef);
        if (res.error) {
          addToast(`Erro ao excluir orçamento: ${res.error}`, "error");
        } else {
          const nextDbOrcamentos = dbOrcamentos.filter((o) => o.id !== entry.id);
          setDbOrcamentos(nextDbOrcamentos);
          onDbOrcamentosChange?.(nextDbOrcamentos);
          addToast(`Orçamento de "${entry.clientName}" excluído com sucesso! 🗑️`, "info");
        }
      } else {
        // From sales table
        if (onDeleteBudget) {
          onDeleteBudget(entry.id);
        } else if (isSuperDbConfigured()) {
          const res = await dbDeleteSaleDetailed(entry.id, companyOwnerId);
          if (!res.success) {
            addToast(`Erro ao excluir orçamento no SuperDB: ${res.error}`, "error");
          } else {
            addToast(`Orçamento de "${entry.clientName}" excluído com sucesso! 🗑️`, "info");
          }
        }
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("orcamentos_updated", { detail: { id: entry.id } }));
      }
    } catch (e: any) {
      addToast(`Erro ao excluir: ${e?.message || "Erro desconhecido"}`, "error");
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownloadPdf = async (entry: UnifiedBudgetEntry) => {
    try {
      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

      // 1. Preload company logo safely
      let logoBase64: string | null = null;
      if (company?.logo) {
        try {
          logoBase64 = await new Promise<string>((resolve) => {
            const url = company.logo;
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
              } catch {
                resolve("");
              }
            };
            img.onerror = () => resolve("");
            img.src = url;
          });
        } catch {
          logoBase64 = null;
        }
      }

      // 2. Preload client images safely (convert dark canvas sketches to crisp white background)
      const rawSketches: string[] = [];
      if (entry.rawSale?.clientImage && typeof entry.rawSale.clientImage === "string" && entry.rawSale.clientImage.startsWith("data:image/")) {
        rawSketches.push(entry.rawSale.clientImage);
      }
      if (Array.isArray(entry.rawOrcamento?.items)) {
        for (const it of entry.rawOrcamento.items) {
          const url = (it as any)?.dataUrl;
          if (typeof url === "string" && url.trim().startsWith("data:image/")) {
            rawSketches.push(url.trim());
          }
        }
      }
      const preloadedBase64s: string[] = [];
      for (const sketch of rawSketches.slice(0, 4)) {
        const converted = await convertSketchToWhiteBackgroundPng(sketch);
        if (converted) preloadedBase64s.push(converted);
      }

      // 3. Normalizar o array de itens com total tolerância a qualquer formato
      const targetSource = entry.rawSale || entry.rawOrcamento || entry;
      const rawItemsList = safeExtractItemsArray(targetSource);

      const safeTotalAmount =
        Number(
          entry.totalAmount ??
            (entry.rawSale as any)?.totalValue ??
            (entry.rawOrcamento as any)?.totalAmount ??
            0
        ) || 0;

      let pdfItems: Array<{ description: string; quantity: number; unitValue: number; totalValue: number }> = [];

      if (rawItemsList.length > 0) {
        pdfItems = rawItemsList.map((it: any, idx: number) => {
          const descParts = [
            it.description ||
              it.materialName ||
              it.nome ||
              it.name ||
              it.servico ||
              it.produto ||
              (it.isCustomText ? "Item Avulso" : `Item #${idx + 1}`),
            it.width && it.height ? `(${it.width}m x ${it.height}m)` : "",
            it.ilhoses ? `Ilhós: ${it.ilhoses}` : "",
            it.estrutura ? `Estrutura: ${it.estrutura}` : "",
          ].filter(Boolean);

          const desc = descParts.join(" • ") || "Produto / Serviço";
          const qty = Math.max(1, Number(it.quantity ?? it.qtd ?? it.quantidade) || 1);
          const tot = Number(it.totalValue ?? it.total ?? it.itemTotal ?? it.valorTotal) || 0;
          const uVal =
            Number(it.unitValue ?? it.unitPrice ?? it.precoUnitario ?? it.valorUnitario) ||
            (tot > 0 ? tot / qty : (safeTotalAmount > 0 ? safeTotalAmount / qty : 0));

          return {
            description: desc,
            quantity: qty,
            unitValue: Number(uVal.toFixed(2)),
            totalValue: Number((tot > 0 ? tot : qty * uVal).toFixed(2)),
          };
        });
      }

      // Se o array estiver vazio, cria item padrão com a descrição/título e o valor total
      if (pdfItems.length === 0) {
        pdfItems = [
          {
            description:
              entry.itemsSummary && entry.itemsSummary !== "Sem itens detalhados"
                ? entry.itemsSummary
                : entry.notes || "Serviço / Produto Gráfico",
            quantity: 1,
            unitValue: safeTotalAmount,
            totalValue: safeTotalAmount,
          },
        ];
      }

      // 4. Padronizar todos os campos enviados ao gerador de 2 vias A4
      const formattedDocId =
        String(entry.id || "").replace(/\D/g, "").slice(-5) ||
        String(entry.id || "").slice(-5) ||
        "00001";

      const cleanDate = (() => {
        try {
          const d = entry.createdAt ? new Date(entry.createdAt) : new Date();
          return isNaN(d.getTime()) ? new Date().toLocaleDateString("pt-BR") : d.toLocaleDateString("pt-BR");
        } catch {
          return new Date().toLocaleDateString("pt-BR");
        }
      })();

      const safeClientName = String(entry.clientName || "Cliente").trim() || "Cliente";
      const safeClientPhone = entry.clientPhone ? String(entry.clientPhone).trim() : "";
      const isDelivery = Boolean(
        entry.rawSale?.useMotoboy ||
          (entry.rawSale?.motoboyCost && entry.rawSale.motoboyCost > 0) ||
          (entry.rawSale?.deliveryAddress && entry.rawSale.deliveryAddress.trim().length > 0)
      );

      drawSingleCopyBudgetPdf({
        doc,
        company: company || null,
        companyLogoBase64: logoBase64,
        formattedDate: cleanDate,
        formattedDocId,
        isDelivery,
        clientName: safeClientName,
        clientPhone: safeClientPhone,
        deliveryAddress: entry.rawSale?.deliveryAddress || "",
        orderDate:
          entry.rawSale?.orderDate ||
          (entry.createdAt ? String(entry.createdAt).split("T")[0] : undefined),
        items: pdfItems,
        subtotal: safeTotalAmount,
        useMotoboy: Boolean(entry.rawSale?.useMotoboy),
        motoboyCost: Number(entry.rawSale?.motoboyCost) || 0,
        finalTotalValue: safeTotalAmount,
        discount: Number(entry.rawSale?.discount) || 0,
        paymentMethod: entry.rawSale?.paymentMethod || (entry.rawOrcamento as any)?.paymentMethod || "orçamento",
        validityDays: 10,
        notes: entry.notes || undefined,
        preloadedBase64s,
      });

      const cleanName = safeClientName.replace(/[^a-zA-Z0-9_-]+/g, "_");
      const fileName = `Orcamento_${cleanName}_#${formattedDocId}.pdf`;
      const ok = savePdfDocument(doc, fileName);
      if (ok) {
        addToast(`PDF do orçamento #${formattedDocId} gerado em via única A4! 📄`, "success");
      } else {
        addToast("Não foi possível baixar o PDF do orçamento. Tente novamente.", "error");
      }
    } catch (e: any) {
      console.error("PDF generation error:", e);
      addToast(`Erro ao gerar PDF do orçamento: ${e?.message || "falha ao processar"}`, "error");
    }
  };

  const handleWhatsApp = (entry: UnifiedBudgetEntry) => {
    const phoneDigits = (entry.clientPhone || "").replace(/\D/g, "");
    const text = encodeURIComponent(
      `Olá ${entry.clientName}! Segue o resumo do seu orçamento no valor de R$ ${entry.totalAmount.toFixed(
        2
      )}. Proposta gerada por ${company?.tradingName || company?.name || "Gráfica"}.`
    );
    if (phoneDigits) {
      window.open(`https://wa.me/55${phoneDigits}?text=${text}`, "_blank");
    } else {
      window.open(`https://wa.me/?text=${text}`, "_blank");
    }
  };

  const handleEdit = (entry: UnifiedBudgetEntry) => {
    if (entry.rawType === "orcamento" && entry.rawOrcamento) {
      onEditOrcamento(entry.rawOrcamento);
    } else if (entry.rawSale) {
      if (onEditSaleBudget) {
        onEditSaleBudget(entry.rawSale);
      } else {
        onSendToSale(entry.rawSale);
      }
    }
  };

  const parseMoneyInput = (raw: string): number => {
    const cleaned = String(raw || "")
      .replace(/R\$/gi, "")
      .replace(/\s+/g, "")
      .trim();
    if (!cleaned) return 0;
    const normalized = cleaned.includes(",")
      ? cleaned.replace(/\./g, "").replace(",", ".")
      : cleaned;
    const val = parseFloat(normalized);
    return Number.isFinite(val) && val >= 0 ? val : 0;
  };

  const formatMoneyPtBr = (val: number): string =>
    (Number.isFinite(val) ? val : 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const handleAuthorizeOrSend = (entry: UnifiedBudgetEntry) => {
    if (authorizingId) return;
    if (onAuthorizeBudget) {
      const existingDown = Math.max(0, Number(entry.downPayment) || 0);
      const total = Math.max(0, Number(entry.totalAmount) || 0);
      setAuthError("");
      if (existingDown > 0 && existingDown < total) {
        setAuthPaymentMode("partial");
        setAuthPartialInput(existingDown.toFixed(2).replace(".", ","));
      } else {
        setAuthPaymentMode("full");
        setAuthPartialInput("");
      }

      const rawMethod = String(entry.rawSale?.paymentMethod || "").toLowerCase();
      if (rawMethod === "dinheiro") {
        setAuthPaymentMethod("dinheiro");
      } else if (rawMethod === "débito" || rawMethod === "debito") {
        setAuthPaymentMethod("débito");
      } else if (rawMethod === "crédito" || rawMethod === "credito" || rawMethod === "cartão" || rawMethod === "cartao") {
        setAuthPaymentMethod("crédito");
      } else {
        setAuthPaymentMethod("pix");
      }

      setPendingAuthEntry(entry);
      return;
    }
    if (entry.rawType === "orcamento" && entry.rawOrcamento) {
      onSendToSale(entry.rawOrcamento);
    } else if (entry.rawSale) {
      onSendToSale(entry.rawSale);
    }
  };

  const pendingAuthCalculation = useMemo(() => {
    if (!pendingAuthEntry) {
      return { total: 0, paidNow: 0, balanceDue: 0 };
    }
    const total = Math.max(0, Number(pendingAuthEntry.totalAmount) || 0);
    if (authPaymentMode === "full") {
      return { total, paidNow: Number(total.toFixed(2)), balanceDue: 0 };
    }
    if (authPaymentMode === "pickup") {
      return { total, paidNow: 0, balanceDue: Number(total.toFixed(2)) };
    }
    const rawPartial = parseMoneyInput(authPartialInput);
    const clampedPaid = Math.min(total, Math.max(0, Number(rawPartial.toFixed(2))));
    const remaining = Math.max(0, Number((total - clampedPaid).toFixed(2)));
    return { total, paidNow: clampedPaid, balanceDue: remaining };
  }, [pendingAuthEntry, authPaymentMode, authPartialInput]);

  const handleConfirmBudgetAuthorization = async () => {
    if (!pendingAuthEntry || !onAuthorizeBudget || authorizingId) return;

    if (authPaymentMode === "partial" && pendingAuthCalculation.paidNow <= 0) {
      setAuthError("Informe um valor de entrada maior que R$ 0,00 ou selecione 'Pagar na Retirada'.");
      return;
    }

    setAuthError("");
    setAuthorizingId(pendingAuthEntry.id);
    try {
      const ok = await onAuthorizeBudget({
        entry: pendingAuthEntry,
        paymentMode: authPaymentMode,
        paidNow: pendingAuthCalculation.paidNow,
        balanceDue: pendingAuthCalculation.balanceDue,
        paymentMethod: authPaymentMethod,
      });
      if (ok) {
        if (pendingAuthEntry.rawType === "orcamento") {
          setDbOrcamentos((prev) => prev.filter((o) => o.id !== pendingAuthEntry.id));
        }
        setPendingAuthEntry(null);
      }
    } finally {
      setAuthorizingId(null);
    }
  };

  const filteredList = unifiedList.filter((s) => {
    const q = searchTerm.toLowerCase();
    const phoneDigits = (s.clientPhone || "").replace(/\D/g, "");
    const searchDigits = searchTerm.replace(/\D/g, "");
    return (
      s.clientName.toLowerCase().includes(q) ||
      (searchDigits.length > 0 && phoneDigits.includes(searchDigits)) ||
      s.itemsSummary.toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q)
    );
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/85 backdrop-blur-md animate-fade-in text-slate-100">
      <div className="relative w-[95vw] max-w-6xl max-h-[90dvh] bg-slate-900 border border-cyan-500/40 rounded-2xl shadow-[0_0_35px_rgba(6,182,212,0.18)] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="p-3.5 sm:p-4 md:p-5 border-b border-slate-800 bg-slate-950 flex justify-between items-center shrink-0 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 sm:p-2.5 bg-gradient-to-tr from-cyan-500 to-blue-600 rounded-xl text-slate-950 shadow-lg shadow-cyan-500/20 shrink-0">
              <FileText className="h-5 w-5 font-black" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base md:text-xl font-black text-white flex items-center gap-2 truncate">
                <span>Orçamentos Guardados</span>
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-mono text-xs border border-cyan-500/30">
                  {unifiedList.length}
                </span>
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Lista unificada de propostas (Nova Venda e Orçamentos & Medidas).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 active:scale-95 transition-all cursor-pointer border border-slate-700/60 shrink-0"
            title="Fechar (Permanecer na tela atual)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Search Bar & Quick Refresh */}
        <div className="p-3 sm:p-3.5 bg-slate-900/60 border-b border-slate-800 flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por cliente, telefone, produto ou #ID..."
              className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2 text-xs md:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400 transition-colors"
            />
          </div>
          <button
            type="button"
            onClick={fetchDbOrcamentos}
            disabled={isLoading}
            className="px-3 sm:px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 font-extrabold text-xs transition-all border border-slate-700 cursor-pointer flex items-center gap-1.5 shrink-0"
            title="Atualizar lista com o banco de dados"
          >
            <Clock className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Atualizar</span>
          </button>
        </div>

        {/* Body List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 md:p-6 space-y-3">
          {isLoading && unifiedList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400 space-y-3">
              <Clock className="h-8 w-8 animate-spin text-cyan-400" />
              <p className="text-xs font-mono uppercase tracking-widest">Carregando orçamentos unificados...</p>
            </div>
          ) : filteredList.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 bg-slate-950/40 rounded-2xl border border-slate-800/80 p-6">
              <div className="h-12 w-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
                <AlertCircle className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-bold text-white">Nenhum orçamento guardado encontrado</h3>
              <p className="text-xs text-slate-400 max-w-md">
                {searchTerm
                  ? `Nenhum resultado corresponde à busca "${searchTerm}".`
                  : "Guarde orçamentos pela tela de Nova Venda ou pela calculadora de Orçamentos e Medidas."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredList.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-slate-950/70 border border-slate-800/90 hover:border-cyan-500/40 rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 transition-all shadow-sm break-words"
                >
                  {/* Left Column: Client, Origin, Summary */}
                  <div className="space-y-2 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-mono font-black text-cyan-300">
                        #{entry.id.slice(-6).toUpperCase()}
                      </span>

                      {/* Origin Badge */}
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wide border flex items-center gap-1 ${
                          entry.origin === "CELULAR"
                            ? "bg-violet-500/20 text-violet-300 border-violet-400/45"
                            : entry.origin === "PAPELARIA"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                            : entry.origin === "Orçamentos e Medidas"
                            ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/35"
                            : "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35"
                        }`}
                      >
                        {entry.origin === "CELULAR" ? (
                          <Smartphone className="h-3 w-3" />
                        ) : entry.origin === "Orçamentos e Medidas" ? (
                          <Layers className="h-3 w-3" />
                        ) : (
                          <ShoppingBag className="h-3 w-3" />
                        )}
                        <span>{entry.origin}</span>
                      </span>

                      <h4 className="text-sm sm:text-base font-black text-white uppercase tracking-wide truncate max-w-[280px] sm:max-w-md">
                        {entry.clientName}
                      </h4>

                      {entry.clientPhone && (
                        <span className="text-xs font-mono text-slate-400 flex items-center gap-1">
                          <Phone className="h-3 w-3 text-slate-500" />
                          {entry.clientPhone}
                        </span>
                      )}

                      <span className="text-[11px] text-slate-500 font-mono ml-auto flex items-center gap-1">
                        <Calendar className="h-3 w-3" />
                        {new Date(entry.createdAt).toLocaleString("pt-BR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </span>
                    </div>

                    {/* Items preview snippet */}
                    <p className="text-xs text-slate-400 line-clamp-2 break-words">
                      <strong className="text-slate-300">Itens ({entry.itemsCount}):</strong> {entry.itemsSummary}
                    </p>

                    {/* Financial summary */}
                    <div className="text-xs text-slate-300 flex items-center gap-4 flex-wrap pt-0.5">
                      <span>
                        Total:{" "}
                        <strong className="text-emerald-400 font-mono text-sm sm:text-base">
                          R$ {entry.totalAmount.toFixed(2)}
                        </strong>
                      </span>
                      {(entry.downPayment || 0) > 0 && (
                        <span className="text-amber-300 font-mono">
                          Sinal: <strong>R$ {(entry.downPayment || 0).toFixed(2)}</strong>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Column: 5 Integrated Action Buttons */}
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-800">
                    {/* 1. Autorizar / Venda */}
                    <button
                      type="button"
                      onClick={() => handleAuthorizeOrSend(entry)}
                      disabled={authorizingId === entry.id || deletingId === entry.id}
                      className="px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-black text-xs shadow-lg shadow-emerald-500/20 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5 border border-emerald-400/40"
                      title="Autorizar Orçamento e Confirmar Pagamento"
                    >
                      {authorizingId === entry.id ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      )}
                      <span className="whitespace-nowrap">
                        {authorizingId === entry.id ? "Convertendo..." : "Autorizar / Venda"}
                      </span>
                    </button>

                    {/* 2. PDF */}
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(entry)}
                      className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 hover:text-white transition-all border border-slate-700 cursor-pointer active:scale-95 flex items-center gap-1"
                      title="Baixar PDF do Orçamento (2 Vias A4)"
                    >
                      <Download className="h-4 w-4 shrink-0" />
                      <span className="text-[11px] font-bold hidden sm:inline">PDF</span>
                    </button>

                    {/* 3. WhatsApp */}
                    <button
                      type="button"
                      onClick={() => handleWhatsApp(entry)}
                      className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-green-400 hover:text-green-300 transition-all border border-slate-700 cursor-pointer active:scale-95 flex items-center gap-1"
                      title="Enviar via WhatsApp"
                    >
                      <MessageCircle className="h-4 w-4 shrink-0" />
                      <span className="text-[11px] font-bold hidden sm:inline">Whats</span>
                    </button>

                    {/* 4. Editar */}
                    <button
                      type="button"
                      onClick={() => handleEdit(entry)}
                      className="p-2 sm:px-2.5 sm:py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 transition-all border border-slate-700 cursor-pointer active:scale-95 flex items-center gap-1"
                      title="Carregar para Edição"
                    >
                      <Edit3 className="h-4 w-4 shrink-0" />
                      <span className="text-[11px] font-bold hidden sm:inline">Editar</span>
                    </button>

                    {/* 5. Excluir */}
                    <button
                      type="button"
                      onClick={() => handleDelete(entry)}
                      disabled={deletingId === entry.id}
                      className="p-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 transition-all border border-red-500/30 cursor-pointer active:scale-95"
                      title="Excluir Orçamento Definitivamente"
                    >
                      <Trash2 className={`h-4 w-4 ${deletingId === entry.id ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-3.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 shrink-0 gap-3">
          <span className="truncate">
            Total de <strong>{filteredList.length}</strong> orçamento(s) listados.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold transition-all cursor-pointer border border-slate-700 shrink-0 active:scale-95"
          >
            Fechar (Voltar)
          </button>
        </div>

      </div>

      {/* Modal de Confirmação Financeira ao Autorizar / Converter Orçamento em Venda */}
      {pendingAuthEntry && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in">
          <div className="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-slate-900 border border-emerald-500/45 rounded-2xl shadow-[0_0_40px_rgba(16,185,129,0.22)] flex flex-col text-slate-100">
            <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-500 shrink-0" />

            {/* Sub-modal Header */}
            <div className="p-4 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-400 shrink-0">
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm sm:text-base font-black text-white leading-tight">
                      Confirmar Pagamento da Venda
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase border ${
                        pendingAuthEntry.origin === "CELULAR"
                          ? "bg-violet-500/20 text-violet-300 border-violet-400/45"
                          : pendingAuthEntry.origin === "PAPELARIA"
                          ? "bg-amber-500/15 text-amber-300 border-amber-500/35"
                          : pendingAuthEntry.origin === "Orçamentos e Medidas"
                          ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/35"
                          : "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35"
                      }`}
                    >
                      {pendingAuthEntry.origin}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Escolha como o valor deste orçamento será lançado no caixa
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!authorizingId) setPendingAuthEntry(null);
                }}
                disabled={Boolean(authorizingId)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 border border-slate-700/70 cursor-pointer transition shrink-0"
                title="Fechar confirmação"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Sub-modal Body */}
            <div className="p-4 space-y-4">
              {/* Resumo Cliente & Total */}
              <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">
                    Cliente
                  </span>
                  <strong className="text-sm sm:text-base font-black text-white uppercase truncate block">
                    {pendingAuthEntry.clientName}
                  </strong>
                  {pendingAuthEntry.clientPhone && (
                    <span className="text-[11px] font-mono text-slate-400">
                      {pendingAuthEntry.clientPhone}
                    </span>
                  )}
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400 block">
                    Valor Total do Orçamento
                  </span>
                  <strong className="text-lg sm:text-xl font-black font-mono text-emerald-400">
                    R$ {formatMoneyPtBr(pendingAuthCalculation.total)}
                  </strong>
                </div>
              </div>

              {/* Opções Claras de Pagamento */}
              <div className="space-y-2">
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-300 block">
                  Condição de Pagamento na Aprovação
                </label>

                {/* Opção 1: Pagar Valor Total Agora */}
                <button
                  type="button"
                  onClick={() => {
                    setAuthPaymentMode("full");
                    setAuthError("");
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                    authPaymentMode === "full"
                      ? "bg-emerald-500/15 border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.2)]"
                      : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div
                    className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      authPaymentMode === "full" ? "border-emerald-400" : "border-slate-600"
                    }`}
                  >
                    {authPaymentMode === "full" && (
                      <div className="h-2 w-2 rounded-full bg-emerald-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-black text-white">
                        Pagar Valor Total Agora
                      </span>
                      <span className="text-xs font-mono font-black text-emerald-400">
                        R$ {formatMoneyPtBr(pendingAuthCalculation.total)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Marca 100% como pago e lança o valor total nas entradas do caixa de hoje.
                    </p>
                  </div>
                </button>

                {/* Opção 2: Registrar Sinal / Entrada Parcial */}
                <div
                  className={`w-full rounded-xl border transition-all ${
                    authPaymentMode === "partial"
                      ? "bg-cyan-500/10 border-cyan-400 shadow-[0_0_18px_rgba(6,182,212,0.18)]"
                      : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setAuthPaymentMode("partial");
                      setAuthError("");
                    }}
                    className="w-full text-left p-3 flex items-start gap-3 cursor-pointer"
                  >
                    <div
                      className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        authPaymentMode === "partial" ? "border-cyan-400" : "border-slate-600"
                      }`}
                    >
                      {authPaymentMode === "partial" && (
                        <div className="h-2 w-2 rounded-full bg-cyan-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-xs sm:text-sm font-black text-white block">
                        Registrar Sinal / Entrada Parcial
                      </span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Digite o valor pago agora; o restante fica como saldo pendente a receber.
                      </p>
                    </div>
                  </button>

                  {authPaymentMode === "partial" && (
                    <div className="px-3 pb-3 pt-1 border-t border-cyan-500/20 space-y-2.5">
                      <div>
                        <label className="text-[11px] font-bold text-cyan-300 block mb-1">
                          Valor do Sinal / Entrada Paga Agora (R$)
                        </label>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={authPartialInput}
                          onChange={(e) => {
                            setAuthPartialInput(e.target.value);
                            setAuthError("");
                          }}
                          placeholder="Ex: 500,00"
                          autoFocus
                          className="w-full bg-slate-950 border border-cyan-500/50 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white placeholder-slate-500 focus:outline-none focus:border-cyan-300"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/90 p-2.5 rounded-xl border border-slate-800">
                        <div>
                          <span className="text-[10px] uppercase text-slate-400 block">
                            Pago Agora (Caixa)
                          </span>
                          <strong className="font-mono text-emerald-400">
                            R$ {formatMoneyPtBr(pendingAuthCalculation.paidNow)}
                          </strong>
                        </div>
                        <div className="text-right">
                          <span className="text-[10px] uppercase text-slate-400 block">
                            Saldo Pendente a Receber
                          </span>
                          <strong className="font-mono text-amber-400">
                            R$ {formatMoneyPtBr(pendingAuthCalculation.balanceDue)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Opção 3: Pagar na Retirada */}
                <button
                  type="button"
                  onClick={() => {
                    setAuthPaymentMode("pickup");
                    setAuthError("");
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${
                    authPaymentMode === "pickup"
                      ? "bg-amber-500/15 border-amber-400 shadow-[0_0_18px_rgba(245,158,11,0.18)]"
                      : "bg-slate-950/70 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div
                    className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      authPaymentMode === "pickup" ? "border-amber-400" : "border-slate-600"
                    }`}
                  >
                    {authPaymentMode === "pickup" && (
                      <div className="h-2 w-2 rounded-full bg-amber-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-black text-white">
                        Pagar na Retirada (R$ 0,00 agora)
                      </span>
                      <span className="text-xs font-mono font-black text-amber-400">
                        Pendente: R$ {formatMoneyPtBr(pendingAuthCalculation.total)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Aprova a venda mantendo o valor total como saldo pendente a receber.
                    </p>
                  </div>
                </button>
              </div>

              {/* Seletor de Forma de Pagamento (quando houver pagamento na hora) */}
              {authPaymentMode !== "pickup" && pendingAuthCalculation.paidNow > 0 && (
                <div className="space-y-2">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-300 block">
                    Forma de Pagamento Recebida Agora
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { id: "pix" as const, label: "Pix", icon: QrCode },
                      { id: "dinheiro" as const, label: "Dinheiro", icon: Banknote },
                      { id: "crédito" as const, label: "Cartão de Crédito", icon: CreditCard },
                      { id: "débito" as const, label: "Cartão de Débito", icon: CreditCard },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = authPaymentMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAuthPaymentMethod(opt.id)}
                          className={`px-3 py-2.5 rounded-xl border text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
                            active
                              ? "bg-emerald-500/20 border-emerald-400 text-white shadow-[0_0_14px_rgba(16,185,129,0.25)]"
                              : "bg-slate-950/80 border-slate-800 text-slate-300 hover:border-slate-600"
                          }`}
                        >
                          <Icon className={`h-4 w-4 shrink-0 ${active ? "text-emerald-400" : "text-slate-400"}`} />
                          <span className="truncate">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {authError && (
                <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold">
                  {authError}
                </div>
              )}
            </div>

            {/* Sub-modal Footer */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/90 flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPendingAuthEntry(null)}
                disabled={Boolean(authorizingId)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 cursor-pointer transition disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmBudgetAuthorization()}
                disabled={Boolean(authorizingId)}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white font-black text-xs shadow-lg shadow-emerald-500/25 border border-emerald-400/45 flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 disabled:opacity-60"
              >
                {authorizingId ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                <span>
                  {authorizingId ? "Finalizando Venda..." : "Confirmar e Finalizar Venda"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
