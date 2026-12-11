import React, { useState, useEffect, useMemo, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Calculator,
  Copy,
  ShoppingCart,
  X,
  Check,
  Maximize2,
  Tag,
  Layers,
  Sparkles,
} from "lucide-react";
import { CatalogProduct } from "../types";

interface QuickAreaCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  catalogProducts: CatalogProduct[];
  onSendToSale: (item: {
    description: string;
    quantity: number;
    unitPrice: number;
    unitCost: number;
    totalValue: number;
  }) => void;
  addToast: (msg: string, type?: "success" | "info" | "warning" | "error") => void;
}

const parseBRLFloat = (val: string): number => {
  const clean = String(val || "")
    .replace(/R\$/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!clean) return 0;
  const normalized = clean.includes(",")
    ? clean.replace(/\./g, "").replace(",", ".")
    : clean;
  const num = parseFloat(normalized);
  return Number.isFinite(num) && num >= 0 ? num : 0;
};

const formatBRL = (val: number): string => {
  const safe = Number.isFinite(val) ? val : 0;
  return `R$ ${safe.toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export function QuickAreaCalculatorModal({
  isOpen,
  onClose,
  catalogProducts,
  onSendToSale,
  addToast,
}: QuickAreaCalculatorModalProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>("manual");
  const [materialName, setMaterialName] = useState<string>("Adesivo Vinil Brilho");
  const [widthInput, setWidthInput] = useState<string>("5");
  const [heightInput, setHeightInput] = useState<string>("5");
  const [unitMode, setUnitMode] = useState<"cm" | "m">("cm");
  const [quantityInput, setQuantityInput] = useState<string>("10");
  const [costPerSqMInput, setCostPerSqMInput] = useState<string>("32,00");
  const [extrasInput, setExtrasInput] = useState<string>("30,00");
  const [salePerSqMInput, setSalePerSqMInput] = useState<string>("95,00");
  const [copiedSuccess, setCopiedSuccess] = useState<boolean>(false);

  // When catalog products load or modal opens, if manual is selected, keep default or select first product if available
  useEffect(() => {
    if (isOpen && catalogProducts.length > 0 && selectedProductId === "manual") {
      const first = catalogProducts[0];
      if (first && first.salePrice && first.salePrice > 0) {
        setSelectedProductId(String(first.id));
        setMaterialName(first.description || "Material");
        setSalePerSqMInput(String(first.salePrice).replace(".", ","));
        if (first.costPrice && first.costPrice > 0) {
          setCostPerSqMInput(String(first.costPrice).replace(".", ","));
        }
      }
    }
  }, [isOpen, catalogProducts]);

  const handleProductSelect = (id: string) => {
    setSelectedProductId(id);
    if (id === "manual") {
      setMaterialName("Personalizado / Digitar Manualmente");
      return;
    }
    const found = catalogProducts.find((p) => String(p.id) === id);
    if (found) {
      setMaterialName(found.description || "Material");
      if (found.salePrice !== undefined && found.salePrice !== null) {
        setSalePerSqMInput(String(found.salePrice).replace(".", ","));
      }
      if (found.costPrice !== undefined && found.costPrice !== null) {
        setCostPerSqMInput(String(found.costPrice).replace(".", ","));
      }
    }
  };

  // Calculations
  const rawW = parseBRLFloat(widthInput);
  const rawH = parseBRLFloat(heightInput);
  const qty = Math.max(1, parseInt(quantityInput || "1", 10) || 1);
  const costSqM = parseBRLFloat(costPerSqMInput);
  const extras = parseBRLFloat(extrasInput);
  const saleSqM = parseBRLFloat(salePerSqMInput);

  // Convert to meters
  const widthM = unitMode === "cm" ? rawW / 100 : rawW;
  const heightM = unitMode === "cm" ? rawH / 100 : rawH;

  const unitArea = widthM * heightM; // m² per unit
  const totalArea = unitArea * qty; // total m²

  const totalToCharge = totalArea * saleSqM + extras;
  const unitPrice = qty > 0 ? totalToCharge / qty : totalToCharge;
  const totalCost = totalArea * costSqM + extras;
  const estimatedProfit = totalToCharge - totalCost;
  const unitCost = qty > 0 ? totalCost / qty : totalCost;

  const handleCopyWhatsApp = () => {
    const dimText = `${rawW}x${rawH}${unitMode}`;
    const msg =
      `*Orçamento Rápido* 📐\n` +
      `• *Material:* ${materialName}\n` +
      `• *Medidas:* ${dimText} | *Qtd:* ${qty} un\n` +
      `• *Área Total:* ${totalArea.toFixed(4)} m²\n` +
      `• *Valor Unitário:* ${formatBRL(unitPrice)} / un\n` +
      `• *TOTAL A COBRAR:* *${formatBRL(totalToCharge)}*`;

    navigator.clipboard.writeText(msg).then(() => {
      setCopiedSuccess(true);
      addToast("Orçamento copiado para a área de transferência! Cole no WhatsApp.", "success");
      setTimeout(() => setCopiedSuccess(false), 2500);
    });
  };

  const handleSendToSaleAction = () => {
    const dimText = `${rawW}x${rawH}${unitMode}`;
    const desc = `${materialName} (${dimText}) [${qty} un]`;
    onSendToSale({
      description: desc,
      quantity: qty,
      unitPrice: Number(unitPrice.toFixed(2)),
      unitCost: Number(unitCost.toFixed(2)),
      totalValue: Number(totalToCharge.toFixed(2)),
    });
    addToast(`Item "${materialName}" enviado para Nova Venda com sucesso!`, "success");
    onClose();
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[1000000] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto select-none">
        <motion.div
          initial={{ scale: 0.9, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.9, opacity: 0, y: 10 }}
          transition={{ type: "spring", stiffness: 260, damping: 22 }}
          className="relative w-full max-w-lg rounded-3xl bg-[#071124] border border-cyan-400/45 shadow-[0_0_50px_rgba(34,211,238,0.22),0_0_50px_rgba(168,85,247,0.18)] p-5 sm:p-6 text-slate-100 space-y-4 my-auto overflow-hidden"
        >
          {/* Subtle top ambient glow */}
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-64 h-32 bg-cyan-500/15 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 right-0 w-64 h-32 bg-purple-500/15 blur-3xl pointer-events-none" />

          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10 relative z-10">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500/20 to-purple-600/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shadow-[0_0_15px_rgba(34,211,238,0.3)]">
                <Calculator className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black tracking-tight text-white">
                    Calculadora Rápida de m²
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-extrabold text-cyan-300">
                    Atalho F4
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Cálculo instantâneo de área, preço por unidade e margem de lucro
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-400 hover:text-white border border-white/10 cursor-pointer transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Form Body */}
          <div className="space-y-3.5 relative z-10 text-xs">
            {/* Material / Serviço */}
            <div className="space-y-1">
              <label className="font-bold text-slate-300 block">
                Material / Serviço
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => handleProductSelect(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-semibold outline-none cursor-pointer"
              >
                <option value="manual" className="bg-slate-950">
                  ✏️ Personalizado / Digitar Manualmente
                </option>
                {catalogProducts.map((p) => (
                  <option key={p.id} value={p.id} className="bg-slate-950">
                    {p.description} {p.salePrice ? `(R$ ${p.salePrice.toFixed(2)}/m²)` : ""}
                  </option>
                ))}
              </select>
              {selectedProductId === "manual" && (
                <input
                  type="text"
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  placeholder="Nome do material..."
                  className="mt-1.5 w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white outline-none font-semibold"
                />
              )}
            </div>

            {/* Largura, Altura, Unidade & Quantidade */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="font-bold text-slate-300 block">Largura</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={widthInput}
                  onChange={(e) => setWidthInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold outline-none"
                  placeholder="0"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-slate-300 block">Altura</label>
                  <div className="flex items-center gap-1 text-[10px] text-slate-400">
                    <span>cm</span>
                    <button
                      type="button"
                      onClick={() => setUnitMode((m) => (m === "cm" ? "m" : "cm"))}
                      className="w-7 h-4 rounded-full bg-cyan-950 border border-cyan-400/60 p-0.5 relative cursor-pointer"
                      title="Alternar unidade (cm / m)"
                    >
                      <div
                        className={`w-3 h-3 rounded-full bg-cyan-400 transition-transform ${
                          unitMode === "m" ? "translate-x-3" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <span>m</span>
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={heightInput}
                  onChange={(e) => setHeightInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold outline-none"
                  placeholder="0"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-300 block">Quantidade</label>
                <input
                  type="number"
                  min="1"
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-cyan-400 rounded-xl px-3 py-2 text-xs text-white font-mono font-bold outline-none"
                />
              </div>
            </div>

            {/* Valores: Custo m², Extras, Preço Venda m² */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <label className="font-bold text-slate-300 block">
                  Custo m² (Fornecedor)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={costPerSqMInput}
                  onChange={(e) => setCostPerSqMInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-rose-400 rounded-xl px-3 py-2 text-xs text-rose-300 font-mono font-bold outline-none"
                  placeholder="0,00"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-300 block">
                  Extras / Frete / Arte
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={extrasInput}
                  onChange={(e) => setExtrasInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-purple-400 rounded-xl px-3 py-2 text-xs text-purple-300 font-mono font-bold outline-none"
                  placeholder="0,00"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-slate-300 block">
                  Meu Preço Venda m²
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={salePerSqMInput}
                  onChange={(e) => setSalePerSqMInput(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-emerald-300 font-mono font-bold outline-none"
                  placeholder="0,00"
                />
              </div>
            </div>

            {/* LIVE REAL-TIME CALCULATION HIGHLIGHT BOX */}
            <div className="rounded-2xl bg-gradient-to-b from-[#051126] to-[#040b19] border border-cyan-400/50 p-4 space-y-2.5 shadow-[inset_0_0_20px_rgba(34,211,238,0.08)]">
              <div className="flex items-center justify-between text-slate-300 text-[11px] font-mono border-b border-white/10 pb-2">
                <span>
                  Área Unitária: <strong className="text-white">{unitArea.toFixed(4)} m²</strong>
                </span>
                <span>
                  Área Total: <strong className="text-cyan-300">{totalArea.toFixed(4)} m²</strong>
                </span>
              </div>

              <div className="flex items-center gap-1.5 text-cyan-300 text-xs font-bold">
                <Tag className="h-3.5 w-3.5 shrink-0" />
                <span>Valor por Unidade: {formatBRL(unitPrice)} / un</span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-200">
                  TOTAL A COBRAR DO CLIENTE:
                </span>
                <span className="text-xl sm:text-2xl font-black text-emerald-400 font-mono drop-shadow-[0_0_14px_rgba(52,211,153,0.5)]">
                  {formatBRL(totalToCharge)}
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1 border-t border-white/10">
                <span>Custo Total: {formatBRL(totalCost)}</span>
                <span className="text-emerald-300 font-bold flex items-center gap-1">
                  <span>📈 Lucro Líquido Estimado:</span>
                  <strong className="text-emerald-400">{formatBRL(estimatedProfit)}</strong>
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons at Base */}
          <div className="grid grid-cols-2 gap-2.5 pt-1 relative z-10">
            <button
              type="button"
              onClick={handleCopyWhatsApp}
              className="py-3 px-3 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:brightness-110 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(147,51,234,0.35)] border border-purple-300/40 cursor-pointer transition active:scale-95"
            >
              {copiedSuccess ? (
                <>
                  <Check className="h-4 w-4 text-emerald-300" />
                  <span>Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copiar p/ WhatsApp</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleSendToSaleAction}
              className="py-3 px-3 rounded-2xl bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500 hover:brightness-110 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(16,185,129,0.45)] border border-emerald-200/60 cursor-pointer transition active:scale-95"
            >
              <ShoppingCart className="h-4 w-4 stroke-[2.5]" />
              <span>Enviar para Venda</span>
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
