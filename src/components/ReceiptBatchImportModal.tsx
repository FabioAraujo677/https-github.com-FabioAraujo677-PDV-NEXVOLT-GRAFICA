import React, { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckSquare,
  FolderPlus,
  Loader2,
  Percent,
  Receipt,
  Save,
  Square,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { BusinessSegment } from "../types";
import { ExtractedReceiptItem } from "../utils/receiptPhotoReader";
import { normalizeCategoryKey } from "../utils/productCategories";

export interface BatchImportDraftRow {
  id: string;
  selected: boolean;
  description: string;
  quantity: string;
  costPrice: string;
  salePrice: string;
  category: string;
  segmento: BusinessSegment;
}

export interface BatchConfirmedProduct {
  id: string;
  description: string;
  quantity: number;
  costPrice: number;
  salePrice: number;
  category: string;
  segmento: BusinessSegment;
}

interface ReceiptBatchImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  extractedItems: ExtractedReceiptItem[];
  availableCategories: string[];
  defaultCategory?: string;
  defaultSegment?: BusinessSegment;
  availableSegments?: BusinessSegment[];
  onSegmentChange?: (segment: BusinessSegment) => void;
  onCreateCategory: (name: string) => void;
  onSaveSelected: (items: BatchConfirmedProduct[]) => Promise<boolean>;
  addToast: (
    message: string,
    type?: "success" | "info" | "warning" | "error" | "goal" | "sale"
  ) => void;
}

const parseCurrency = (raw: string): number => {
  const cleaned = String(raw || "")
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!cleaned) return 0;
  const normalized = cleaned.includes(",")
    ? cleaned.replace(/\./g, "").replace(",", ".")
    : cleaned;
  const num = parseFloat(normalized);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

const formatInputPrice = (val: number): string =>
  val > 0 ? val.toFixed(2).replace(".", ",") : "";

const formatBRL = (val: number): string =>
  (Number.isFinite(val) ? val : 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const generateRowId = (): string => {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `batch_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
};

export function ReceiptBatchImportModal({
  isOpen,
  onClose,
  extractedItems,
  availableCategories,
  defaultCategory = "Geral",
  defaultSegment = "Gráfica",
  availableSegments = ["Gráfica", "Papelaria", "Celular"],
  onSegmentChange,
  onCreateCategory,
  onSaveSelected,
  addToast,
}: ReceiptBatchImportModalProps) {
  const [rows, setRows] = useState<BatchImportDraftRow[]>([]);
  const [bulkCategory, setBulkCategory] = useState<string>(defaultCategory);
  const [bulkSegment, setBulkSegment] = useState<BusinessSegment>(defaultSegment);
  const [showNewBulkCat, setShowNewBulkCat] = useState(false);
  const [newBulkCatName, setNewBulkCatName] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const segmentChoices = useMemo<BusinessSegment[]>(() => {
    const base =
      Array.isArray(availableSegments) && availableSegments.length > 0
        ? availableSegments
        : (["Gráfica", "Papelaria", "Celular"] as BusinessSegment[]);
    return base.includes(defaultSegment) ? base : [defaultSegment, ...base];
  }, [availableSegments, defaultSegment]);

  const categoryChoices = useMemo(() => {
    const clean = availableCategories.filter(
      (c) => normalizeCategoryKey(c) !== "todas"
    );
    return clean.length > 0 ? clean : ["Geral"];
  }, [availableCategories]);

  useEffect(() => {
    if (!isOpen) return;
    const initCat =
      defaultCategory && normalizeCategoryKey(defaultCategory) !== "todas"
        ? defaultCategory
        : "Geral";
    const initSeg: BusinessSegment = defaultSegment || "Gráfica";
    setBulkCategory(initCat);
    setBulkSegment(initSeg);
    setRows(
      (Array.isArray(extractedItems) ? extractedItems : []).map((it) => ({
        id: generateRowId(),
        selected: true,
        description: it.nome || "",
        quantity: String(Math.max(1, Math.round(it.quantidade || 1))),
        costPrice: it.valor_unitario_custo
          ? it.valor_unitario_custo.toFixed(2).replace(".", ",")
          : "0,00",
        salePrice: "",
        category: initCat,
        segmento: initSeg,
      }))
    );
  }, [isOpen, extractedItems, defaultCategory, defaultSegment]);

  const selectedRows = useMemo(() => rows.filter((r) => r.selected), [rows]);
  const allSelected = rows.length > 0 && selectedRows.length === rows.length;

  const missingPriceCount = useMemo(
    () =>
      selectedRows.filter(
        (r) => !r.description.trim() || parseCurrency(r.salePrice) <= 0
      ).length,
    [selectedRows]
  );

  const summary = useMemo(() => {
    let totalCost = 0;
    let totalSale = 0;
    let totalUnits = 0;
    selectedRows.forEach((r) => {
      const qty = Math.max(1, parseInt(r.quantity || "1", 10) || 1);
      const cost = parseCurrency(r.costPrice);
      const sale = parseCurrency(r.salePrice);
      totalUnits += qty;
      totalCost += cost * qty;
      totalSale += sale * qty;
    });
    return { totalCost, totalSale, totalUnits };
  }, [selectedRows]);

  if (!isOpen) return null;

  const toggleAll = () => {
    const nextState = !allSelected;
    setRows((prev) => prev.map((r) => ({ ...r, selected: nextState })));
  };

  const applyBulkSegment = (seg: BusinessSegment) => {
    setBulkSegment(seg);
    onSegmentChange?.(seg);
    setRows((prev) =>
      prev.map((r) => (r.selected ? { ...r, segmento: seg } : r))
    );
  };

  const applyBulkCategory = (targetCat?: string) => {
    const chosen = (targetCat || bulkCategory || "Geral").trim() || "Geral";
    setRows((prev) =>
      prev.map((r) => (r.selected ? { ...r, category: chosen } : r))
    );
    addToast(
      `Categoria "${chosen}" aplicada em ${selectedRows.length} item(ns) selecionado(s).`,
      "info"
    );
  };

  const applyBulkMargin = (percent: number) => {
    let updatedCount = 0;
    setRows((prev) =>
      prev.map((r) => {
        if (!r.selected) return r;
        const cost = parseCurrency(r.costPrice);
        if (cost <= 0) return r;
        updatedCount += 1;
        const suggested = Number((cost * (1 + percent / 100)).toFixed(2));
        return { ...r, salePrice: formatInputPrice(suggested) };
      })
    );
    if (updatedCount > 0) {
      addToast(
        `Margem +${percent}% aplicada sobre o custo em ${updatedCount} item(ns)!`,
        "success"
      );
    } else {
      addToast(
        "Nenhum item selecionado possui preço de custo maior que zero para calcular margem.",
        "warning"
      );
    }
  };

  const handleCreateCategoryInline = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newBulkCatName.trim();
    if (!clean) return;
    onCreateCategory(clean);
    setBulkCategory(clean);
    applyBulkCategory(clean);
    setNewBulkCatName("");
    setShowNewBulkCat(false);
  };

  const handleConfirmBatchSave = async () => {
    if (isSaving) return;
    if (selectedRows.length === 0) {
      addToast("Selecione pelo menos 1 item para cadastrar.", "warning");
      return;
    }

    const firstInvalid = selectedRows.find(
      (r) => !r.description.trim() || parseCurrency(r.salePrice) <= 0
    );
    if (firstInvalid) {
      addToast(
        `Defina o nome e o Preço de Venda (> R$ 0,00) para "${
          firstInvalid.description || "o item selecionado"
        }" ou use os botões +50% / +100%.`,
        "warning"
      );
      return;
    }

    const payload: BatchConfirmedProduct[] = selectedRows.map((r) => ({
      id: r.id,
      description: r.description.trim(),
      quantity: Math.max(1, parseInt(r.quantity || "1", 10) || 1),
      costPrice: Number(parseCurrency(r.costPrice).toFixed(2)),
      salePrice: Number(parseCurrency(r.salePrice).toFixed(2)),
      category: r.category.trim() || "Geral",
      segmento: r.segmento || bulkSegment || defaultSegment || "Gráfica",
    }));

    setIsSaving(true);
    try {
      const ok = await onSaveSelected(payload);
      if (ok) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[160] bg-slate-950/90 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4">
      <div className="bg-[#081227] border border-cyan-400/50 rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-[0_0_50px_rgba(34,211,238,0.2)] overflow-hidden">
        {/* Modal Header */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-cyan-950/80 via-slate-900 to-purple-950/80 border-b border-cyan-500/30 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-cyan-500 to-purple-600 flex items-center justify-center text-white shrink-0 shadow-[0_0_16px_rgba(34,211,238,0.45)]">
              <Receipt className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black text-white truncate">
                Pré-Cadastro em Lote da Notinha ({rows.length} itens encontrados)
              </h3>
              <p className="text-[11px] text-cyan-200/80 truncate">
                Revise quantidades, escolha as categorias e defina o preço de venda antes de salvar no SuperDB.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="p-1.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 cursor-pointer shrink-0"
            title="Fechar revisão"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Bulk Controls Toolbar */}
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={toggleAll}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              {allSelected ? (
                <CheckSquare className="h-3.5 w-3.5 text-cyan-400" />
              ) : (
                <Square className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span>
                {allSelected ? "Desmarcar Todos" : "Selecionar Todos"} (
                {selectedRows.length}/{rows.length})
              </span>
            </button>

            <div className="h-4 w-px bg-slate-800 hidden sm:block" />

            {/* Bulk Margin Shortcuts */}
            <div className="flex items-center gap-1 flex-wrap">
              <span className="text-[11px] font-bold text-slate-400 flex items-center gap-1 mr-0.5">
                <Percent className="h-3 w-3 text-emerald-400" />
                Margem rápida:
              </span>
              {[50, 80, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => applyBulkMargin(pct)}
                  className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-300 font-mono font-black text-[11px] cursor-pointer transition active:scale-95"
                  title={`Aplicar +${pct}% de margem sobre o custo em todos os selecionados`}
                >
                  +{pct}%
                </button>
              ))}
            </div>
              <div className="h-4 w-px bg-slate-800 hidden sm:block" />

              {/* Segmento Destino Selector */}
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[11px] font-bold text-slate-400 mr-0.5">
                  Segmento:
                </span>
                {segmentChoices.map((seg) => {
                  const isActive = bulkSegment === seg;
                  const segLabel =
                    seg === "Gráfica"
                      ? "GRÁFICO"
                      : seg === "Papelaria"
                      ? "PAPELARIA"
                      : "CELULAR";
                  const activeCls =
                    seg === "Gráfica"
                      ? "bg-fuchsia-500/25 border-fuchsia-400 text-fuchsia-200 shadow-[0_0_10px_rgba(217,70,239,0.28)]"
                      : seg === "Papelaria"
                      ? "bg-emerald-500/25 border-emerald-400 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.25)]"
                      : "bg-sky-500/25 border-sky-400 text-sky-200 shadow-[0_0_10px_rgba(56,189,248,0.25)]";
                  return (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => applyBulkSegment(seg)}
                      className={`px-2 py-1 rounded-lg border text-[10px] font-black uppercase tracking-wider cursor-pointer transition ${
                        isActive
                          ? activeCls
                          : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
                      }`}
                    >
                      {segLabel}
                    </button>
                  );
                })}
              </div>
          </div>

          {/* Bulk Category Assignment */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <Tag className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
            <select
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
              className="bg-slate-900 border border-cyan-500/40 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white outline-none cursor-pointer"
              title="Categoria em lote"
            >
              {categoryChoices.map((cat) => (
                <option key={cat} value={cat} className="bg-slate-950">
                  {cat}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => applyBulkCategory()}
              className="px-2.5 py-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-extrabold cursor-pointer"
            >
              Aplicar em Todos
            </button>

            {showNewBulkCat ? (
              <form
                onSubmit={handleCreateCategoryInline}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={newBulkCatName}
                  onChange={(e) => setNewBulkCatName(e.target.value)}
                  placeholder="Nova categoria..."
                  className="w-28 bg-slate-900 border border-cyan-400 rounded-lg px-2 py-1 text-xs text-white outline-none"
                  autoFocus
                />
                <button
                  type="submit"
                  className="p-1.5 rounded-lg bg-emerald-500 text-slate-950 cursor-pointer"
                  title="Criar e aplicar"
                >
                  <Check className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewBulkCat(false)}
                  className="p-1.5 rounded-lg bg-slate-800 text-slate-300 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewBulkCat(true)}
                className="px-2.5 py-1.5 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-purple-200 text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Criar nova categoria"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                <span>+ Nova</span>
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Editable Table */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 custom-scrollbar">
          {rows.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs">
              Todos os itens foram removidos da lista.
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[740px]">
                <thead>
                  <tr className="text-[10px] uppercase font-mono font-bold text-slate-400 border-b border-slate-800">
                    <th className="py-2 px-2 w-9 text-center">Sel.</th>
                    <th className="py-2 px-2">Nome / Descrição do Produto</th>
                    <th className="py-2 px-2 w-24 text-center">Qtd (Est.)</th>
                    <th className="py-2 px-2 w-28">Custo Unit. (R$)</th>
                    <th className="py-2 px-2 w-40 text-cyan-300">Categoria *</th>
                    <th className="py-2 px-2 w-44 text-amber-300">
                      Preço Venda (R$) *
                    </th>
                    <th className="py-2 px-2 w-10 text-right">Rem.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 text-xs">
                  {rows.map((row) => {
                    const costNum = parseCurrency(row.costPrice);
                    const saleNum = parseCurrency(row.salePrice);
                    const needsSalePrice = row.selected && saleNum <= 0;
                    const rowCatOptions = categoryChoices.some(
                      (c) =>
                        normalizeCategoryKey(c) ===
                        normalizeCategoryKey(row.category)
                    )
                      ? categoryChoices
                      : [...categoryChoices, row.category];

                    return (
                      <tr
                        key={row.id}
                        className={`transition-colors ${
                          row.selected
                            ? "bg-slate-900/50 hover:bg-slate-900/90"
                            : "opacity-45 bg-slate-950/40"
                        }`}
                      >
                        <td className="py-2 px-2 text-center align-middle">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, selected: checked } : r
                                )
                              );
                            }}
                            className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-cyan-400 cursor-pointer accent-cyan-400"
                          />
                        </td>

                        <td className="py-2 px-2 align-middle">
                          <input
                            type="text"
                            value={row.description}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, description: v } : r
                                )
                              );
                            }}
                            className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-white outline-none"
                            placeholder="Nome do produto"
                          />
                        </td>

                        <td className="py-2 px-2 align-middle">
                          <input
                            type="number"
                            min="1"
                            value={row.quantity}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, quantity: v } : r
                                )
                              );
                            }}
                            className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-lg px-2 py-1.5 text-center font-mono font-bold text-xs text-cyan-300 outline-none"
                          />
                        </td>

                        <td className="py-2 px-2 align-middle">
                          <input
                            type="text"
                            inputMode="decimal"
                            value={row.costPrice}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, costPrice: v } : r
                                )
                              );
                            }}
                            className="w-full bg-slate-950 border border-slate-700 focus:border-rose-400 rounded-lg px-2.5 py-1.5 font-mono font-bold text-xs text-rose-300 outline-none"
                            placeholder="0,00"
                          />
                        </td>

                        <td className="py-2 px-2 align-middle">
                          <select
                            value={row.category}
                            onChange={(e) => {
                              const v = e.target.value;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, category: v } : r
                                )
                              );
                            }}
                            className="w-full bg-slate-950 border border-cyan-500/45 focus:border-cyan-300 rounded-lg px-2 py-1.5 text-xs font-bold text-cyan-200 outline-none cursor-pointer"
                          >
                            {rowCatOptions.map((cat) => (
                              <option
                                key={cat}
                                value={cat}
                                className="bg-slate-950 text-white"
                              >
                                {cat}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-2 px-2 align-middle">
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={row.salePrice}
                              onChange={(e) => {
                                const v = e.target.value;
                                setRows((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, salePrice: v } : r
                                  )
                                );
                              }}
                              placeholder="Ex: 15,00"
                              className={`w-full border rounded-lg px-2.5 py-1.5 font-mono font-black text-xs outline-none transition ${
                                needsSalePrice
                                  ? "bg-amber-950/50 border-amber-400/80 text-amber-200 placeholder:text-amber-500/70 shadow-[0_0_12px_rgba(251,191,36,0.2)]"
                                  : "bg-slate-950 border-emerald-500/50 text-emerald-300 focus:border-emerald-300"
                              }`}
                            />
                            {costNum > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const suggested = Number(
                                    (costNum * 2).toFixed(2)
                                  );
                                  setRows((prev) =>
                                    prev.map((r) =>
                                      r.id === row.id
                                        ? {
                                            ...r,
                                            salePrice:
                                              formatInputPrice(suggested),
                                          }
                                        : r
                                    )
                                  );
                                }}
                                className="px-1.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 font-mono font-bold text-[10px] shrink-0 cursor-pointer"
                                title="Aplicar +100% sobre o custo"
                              >
                                +100%
                              </button>
                            )}
                          </div>
                        </td>

                        <td className="py-2 px-2 text-right align-middle">
                          <button
                            type="button"
                            onClick={() =>
                              setRows((prev) =>
                                prev.filter((r) => r.id !== row.id)
                              )
                            }
                            className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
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
          )}
        </div>

        {/* Footer Totals & Submit */}
        <div className="px-4 py-3 bg-slate-950/90 border-t border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
              Selecionados:{" "}
              <strong className="text-white font-mono">
                {selectedRows.length} item(ns) ({summary.totalUnits} un)
              </strong>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
              Custo Total:{" "}
              <strong className="text-rose-300 font-mono">
                R$ {formatBRL(summary.totalCost)}
              </strong>
            </div>
            <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300">
              Venda Prevista:{" "}
              <strong className="text-emerald-300 font-mono">
                R$ {formatBRL(summary.totalSale)}
              </strong>
            </div>
            {missingPriceCount > 0 && (
              <span className="text-[11px] font-bold text-amber-300">
                Falta definir preço de venda em {missingPriceCount} item(ns)
              </span>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={handleConfirmBatchSave}
              disabled={isSaving || selectedRows.length === 0}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.35)] cursor-pointer transition active:scale-95"
            >
              {isSaving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>
                {isSaving
                  ? "Salvando no SuperDB..."
                  : "Cadastrar Todos os Itens Selecionados"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
