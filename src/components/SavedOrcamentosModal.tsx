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
  ShoppingBag
} from "lucide-react";
import {
  SavedOrcamento,
  convertSaleToSavedOrcamento,
  convertSavedOrcamentoToSale,
  safeExtractItemsArray
} from "../utils/orcamentoHelpers";
import { Sale } from "../types";
import { dbGetOrcamentos, dbDeleteOrcamento, dbDeleteSaleDetailed, isSuperDbConfigured, getSuperdb } from "../superdb";
import { loadOfflineMirror, isBrowserOnline } from "../utils/offlineSyncQueue";
import { drawFullReceiptPdf } from "../utils/receiptPdfHelper";
import { jsPDF } from "jspdf";

export interface UnifiedBudgetEntry {
  id: string;
  clientName: string;
  clientPhone?: string;
  notes?: string;
  origin: "Orçamentos e Medidas" | "Nova Venda";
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
  onOrcamentosCountChange?: (count: number) => void;
  onEditOrcamento: (saved: SavedOrcamento) => void;
  onEditSaleBudget?: (sale: Sale) => void;
  onSendToSale: (saved: SavedOrcamento | Sale) => void;
  onAuthorizeBudget?: (entry: UnifiedBudgetEntry) => Promise<boolean> | boolean;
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
  onOrcamentosCountChange,
  onEditOrcamento,
  onEditSaleBudget,
  onSendToSale,
  onAuthorizeBudget,
  onDeleteBudget,
}: SavedOrcamentosModalProps) {
  const [dbOrcamentos, setDbOrcamentos] = useState<SavedOrcamento[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [authorizingId, setAuthorizingId] = useState<string | null>(null);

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
      } else {
        const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
        setDbOrcamentos(cached);
      }
    } catch {
      const cached = loadOfflineMirror<SavedOrcamento>("orcamentos", companyOwnerId);
      setDbOrcamentos(cached);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void fetchDbOrcamentos();
    }
  }, [isOpen]);

  // Combine and deduplicate budgets from both sources
  const unifiedList = useMemo<UnifiedBudgetEntry[]>(() => {
    const list: UnifiedBudgetEntry[] = [];
    const seenIds = new Set<string>();

    // 1. Add budgets from Nova Venda (sales table with is_budget = true)
    if (Array.isArray(budgets)) {
      for (const sale of budgets) {
        if (!sale || !sale.id) continue;
        seenIds.add(sale.id);

        const items = safeExtractItemsArray(sale);
        const itemsSummary = items.length > 0
          ? items
              .map((i: any) => `${i?.quantity || 1}x ${i?.description || i?.materialName || i?.nome || i?.name || "Item"}`)
              .join(" • ")
          : (sale?.serviceDescription || sale?.notes || "Orçamento sem itens detalhados");

        list.push({
          id: String(sale.id),
          clientName: String(sale.clientName || (sale as any).client_name || "Cliente"),
          clientPhone: sale.clientPhone || (sale as any).client_phone || "",
          notes: sale.deliveryReason || sale.notes || "",
          origin: "Nova Venda",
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
        if (!orc || !orc.id || seenIds.has(orc.id)) continue;
        seenIds.add(orc.id);

        const items = safeExtractItemsArray(orc);
        const itemsSummary = items.length > 0
          ? items
              .map((i: any) => `${i?.quantity || 1}x ${i?.materialName || i?.description || (i?.isCustomText ? "Item Avulso" : "Produto")}`)
              .join(" • ")
          : (orc.notes || "Orçamento sem itens detalhados");

        list.push({
          id: String(orc.id),
          clientName: String(orc.clientName || (orc as any).client_name || "Cliente"),
          clientPhone: orc.clientPhone || (orc as any).client_phone || "",
          notes: orc.notes || "",
          origin: "Orçamentos e Medidas",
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
  }, [budgets, dbOrcamentos]);

  // Update total count
  useEffect(() => {
    onOrcamentosCountChange?.(unifiedList.length);
  }, [unifiedList.length, onOrcamentosCountChange]);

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
          setDbOrcamentos((prev) => prev.filter((o) => o.id !== entry.id));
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

      // 2. Preload client images safely (drawings/attachments)
      const preloadedBase64s: string[] = [];
      const clientImg =
        entry.rawSale?.clientImage ||
        (entry.rawOrcamento?.items &&
          entry.rawOrcamento.items.find((i: any) => Boolean(i?.dataUrl))?.dataUrl);
      if (clientImg && typeof clientImg === "string" && clientImg.startsWith("data:image/")) {
        preloadedBase64s.push(clientImg);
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

      const safeDownPayment = Math.max(
        0,
        Number(
          entry.downPayment ??
            (entry.rawSale as any)?.downPayment ??
            (entry.rawOrcamento as any)?.downPayment ??
            0
        ) || 0
      );
      const safeBalanceDue = Math.max(0, safeTotalAmount - safeDownPayment);
      const safeClientName = String(entry.clientName || "Cliente").trim() || "Cliente";
      const safeClientPhone = entry.clientPhone ? String(entry.clientPhone).trim() : "";
      const isDelivery = Boolean(
        entry.rawSale?.useMotoboy ||
          (entry.rawSale?.motoboyCost && entry.rawSale.motoboyCost > 0) ||
          (entry.rawSale?.deliveryAddress && entry.rawSale.deliveryAddress.trim().length > 0)
      );

      drawFullReceiptPdf({
        doc,
        company: company || null,
        companyLogoBase64: logoBase64,
        docTitle: "ORÇAMENTO",
        formattedDate: cleanDate,
        formattedDocId,
        isDelivery,
        clientName: safeClientName,
        clientPhone: safeClientPhone,
        deliveryAddress: entry.rawSale?.deliveryAddress || "",
        orderDate:
          entry.rawSale?.orderDate ||
          (entry.createdAt ? String(entry.createdAt).split("T")[0] : undefined),
        deliveryDate: entry.rawSale?.deliveryDate,
        items: pdfItems,
        subtotal: safeTotalAmount,
        useMotoboy: Boolean(entry.rawSale?.useMotoboy),
        motoboyCost: Number(entry.rawSale?.motoboyCost) || 0,
        finalTotalValue: safeTotalAmount,
        downPayment: safeDownPayment,
        balanceDue: safeBalanceDue,
        discount: Number(entry.rawSale?.discount) || 0,
        paymentMethod: entry.rawSale?.paymentMethod || (entry.rawOrcamento as any)?.paymentMethod || "orçamento",
        preloadedBase64s,
      });

      const cleanName = safeClientName.replace(/\s+/g, "_");
      const fileName = `Orcamento_${cleanName}_#${formattedDocId}.pdf`;
      doc.save(fileName);
      addToast(`PDF do orçamento #${formattedDocId} gerado em 2 vias A4! 📄`, "success");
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

  const handleAuthorizeOrSend = async (entry: UnifiedBudgetEntry) => {
    if (authorizingId) return;
    if (onAuthorizeBudget) {
      setAuthorizingId(entry.id);
      try {
        const ok = await onAuthorizeBudget(entry);
        if (ok && entry.rawType === "orcamento") {
          setDbOrcamentos((prev) => prev.filter((o) => o.id !== entry.id));
        }
      } finally {
        setAuthorizingId(null);
      }
      return;
    }
    if (entry.rawType === "orcamento" && entry.rawOrcamento) {
      onSendToSale(entry.rawOrcamento);
    } else if (entry.rawSale) {
      onSendToSale(entry.rawSale);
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
                          entry.origin === "Orçamentos e Medidas"
                            ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/35"
                            : "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/35"
                        }`}
                      >
                        {entry.origin === "Orçamentos e Medidas" ? (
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
                      onClick={() => void handleAuthorizeOrSend(entry)}
                      disabled={authorizingId === entry.id || deletingId === entry.id}
                      className="px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-green-600 hover:from-emerald-500 hover:to-green-500 disabled:opacity-60 disabled:cursor-not-allowed text-white font-black text-xs shadow-lg shadow-emerald-500/20 active:scale-95 transition-all cursor-pointer flex items-center gap-1.5 border border-emerald-400/40"
                      title="Autorizar e Converter Diretamente em Venda Aprovada"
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
    </div>
  );
}
