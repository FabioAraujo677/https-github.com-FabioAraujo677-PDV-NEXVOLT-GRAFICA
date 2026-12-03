import React, { useState, useRef, useEffect } from "react";
import { Ruler, Plus, Trash2, RotateCcw, Copy, Printer, Check, X, Calculator, Sparkles, Layers, Send, ShoppingCart, CheckCircle2 } from "lucide-react";

interface MaterialItem {
  id: string;
  name: string;
  pricePerM2: number;
}

interface BudgetItem {
  id: string;
  materialName: string;
  width: number;
  height: number;
  area: number;
  pricePerM2: number;
  ilhoses: "Sim" | "Não";
  estrutura: "Sim" | "Não";
  structureCost: number;
  itemTotal: number;
  dataUrl?: string;
}

const DEFAULT_MATERIALS: MaterialItem[] = [
  { id: "banner", name: "Banner", pricePerM2: 80.00 },
  { id: "adesivo", name: "Adesivo", pricePerM2: 60.00 },
  { id: "lona", name: "Lona", pricePerM2: 90.00 },
];

interface OrcamentoViewProps {
  addToast: (msg: string, type?: "success" | "error" | "info") => void;
  onSendToSale: (totalAmount: number, description: string) => void;
}

export function OrcamentoView({ addToast, onSendToSale }: OrcamentoViewProps) {
  // Custom materials from localStorage
  const [materials, setMaterials] = useState<MaterialItem[]>(() => {
    try {
      const saved = localStorage.getItem("NUCLEO_CUSTOM_MATERIALS");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return [...DEFAULT_MATERIALS, ...parsed.filter((p: any) => !DEFAULT_MATERIALS.some(d => d.id === p.id))];
        }
      }
    } catch (e) {}
    return DEFAULT_MATERIALS;
  });

  const [selectedMaterial, setSelectedMaterial] = useState<MaterialItem>(materials[0]);
  
  // Dimensions & Price
  const [width, setWidth] = useState<string>("1.00");
  const [height, setHeight] = useState<string>("1.00");
  const [customPricePerM2, setCustomPricePerM2] = useState<string>(materials[0].pricePerM2.toString());

  // Options
  const [ilhoses, setIlhoses] = useState<"Sim" | "Não">("Sim");
  const [estrutura, setEstrutura] = useState<"Sim" | "Não">("Não");
  const [structureCost, setStructureCost] = useState<string>("50.00");

  // Budget Items List (Lista Lateral)
  const [budgetItems, setBudgetItems] = useState<BudgetItem[]>([]);

  // New Material Modal
  const [isNewMaterialOpen, setIsNewMaterialOpen] = useState(false);
  const [newMatName, setNewMatName] = useState("");
  const [newMatPrice, setNewMatPrice] = useState("");

  // Canvas Drawing state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);

  useEffect(() => {
    setCustomPricePerM2(selectedMaterial.pricePerM2.toString());
  }, [selectedMaterial]);

  // Handle Canvas Setup & clear
  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#090d16";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 1;
    const gridSize = 25;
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
    setHasDrawing(false);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvas.parentElement?.clientWidth || 500;
    canvas.height = 340;
    clearCanvas();
  }, []);

  const getCoordinates = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const clientX = "touches" in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
    const clientY = "touches" in e ? e.touches[0].clientY : (e as React.MouseEvent).clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  };

  const startDrawing = (e: React.MouseEvent<HTMLCanvasElement> | React.TouchEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = "#06b6d4";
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
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  // Calculations
  const wNum = parseFloat(width) || 0;
  const hNum = parseFloat(height) || 0;
  const priceM2Num = parseFloat(customPricePerM2) || 0;
  const area = wNum * hNum;
  const itemSubtotal = area * priceM2Num;
  const structNum = estrutura === "Sim" ? (parseFloat(structureCost) || 0) : 0;
  const totalItemPrice = itemSubtotal + structNum;

  // Adicionar ao Orçamento
  const handleAddBudgetItem = () => {
    if (wNum <= 0 || hNum <= 0) {
      addToast("Informe largura e altura válidas.", "error");
      return;
    }
    const canvas = canvasRef.current;
    const dataUrl = canvas && hasDrawing ? canvas.toDataURL("image/png") : undefined;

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
      itemTotal: totalItemPrice,
      dataUrl,
    };

    setBudgetItems(prev => [...prev, newItem]);
    addToast(`Item (${newItem.materialName}) adicionado ao orçamento!`, "success");

    // Limpar campos e canvas para o próximo item
    clearCanvas();
    setWidth("1.00");
    setHeight("1.00");
    setEstrutura("Não");
  };

  const handleRemoveBudgetItem = (id: string) => {
    setBudgetItems(prev => prev.filter(item => item.id !== id));
    addToast("Item removido do orçamento.", "info");
  };

  // Soma Total de todos os itens da lista
  const grandTotal = budgetItems.reduce((acc, curr) => acc + curr.itemTotal, 0);

  // Enviar para Venda
  const handleSendToSale = () => {
    if (budgetItems.length === 0) {
      addToast("Adicione pelo menos um item ao orçamento antes de enviar para a venda.", "error");
      return;
    }

    const descriptionLines = budgetItems.map((item, idx) => {
      return `${idx + 1}. ${item.materialName} - ${item.width.toFixed(2)}m x ${item.height.toFixed(2)}m (${item.area.toFixed(2)} m²) | Ilhós: ${item.ilhoses} | Estrutura: ${item.estrutura} ${item.estrutura === "Sim" ? `(R$ ${item.structureCost.toFixed(2)})` : ""} - R$ ${item.itemTotal.toFixed(2)}`;
    });

    const fullDescription = `ORÇAMENTO CONSOLIDADO:\n` + descriptionLines.join("\n");

    onSendToSale(grandTotal, fullDescription);
  };

  // Save new material
  const handleSaveNewMaterial = (e: React.FormEvent) => {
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
    const newItem: MaterialItem = {
      id: `mat-${Date.now()}`,
      name: newMatName.trim(),
      pricePerM2: price,
    };
    const updatedCustom = materials.filter(m => !DEFAULT_MATERIALS.some(d => d.id === m.id));
    const newCustomList = [...updatedCustom, newItem];
    const allMaterials = [...DEFAULT_MATERIALS, ...newCustomList];
    try {
      localStorage.setItem("NUCLEO_CUSTOM_MATERIALS", JSON.stringify(newCustomList));
    } catch (err) {}

    setMaterials(allMaterials);
    setSelectedMaterial(newItem);
    setNewMatName("");
    setNewMatPrice("");
    setIsNewMaterialOpen(false);
    addToast(`Material "${newItem.name}" cadastrado com sucesso!`, "success");
  };

  const handleDeleteCustomMaterial = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updatedCustom = materials.filter(m => m.id !== id && !DEFAULT_MATERIALS.some(d => d.id === m.id));
    const allMaterials = [...DEFAULT_MATERIALS, ...updatedCustom];
    try {
      localStorage.setItem("NUCLEO_CUSTOM_MATERIALS", JSON.stringify(updatedCustom));
    } catch (err) {}
    setMaterials(allMaterials);
    if (selectedMaterial.id === id) {
      setSelectedMaterial(allMaterials[0]);
    }
    addToast("Material removido do catálogo.", "info");
  };

  const generateQuoteText = () => {
    const lines = budgetItems.length > 0 ? budgetItems.map((item, i) => `${i+1}. ${item.materialName} (${item.width}x${item.height}m) - R$ ${item.itemTotal.toFixed(2)}`).join("\n") : `1. ${selectedMaterial.name} (${wNum}x{hNum}m) - R$ ${totalItemPrice.toFixed(2)}`;
    return `📋 *ORÇAMENTO DE COMUNICAÇÃO VISUAL*\n` +
           lines +
           `\n----------------------------------------\n` +
           `💰 *VALOR TOTAL: R$ ${ (budgetItems.length > 0 ? grandTotal : totalItemPrice).toLocaleString("pt-BR", { minimumFractionDigits: 2 }) }*\n` +
           `_Gerado por Sistema Gráfica Núcleo_`;
  };

  const copyQuoteToClipboard = () => {
    const text = generateQuoteText();
    navigator.clipboard.writeText(text);
    addToast("Orçamento copiado para a área de transferência! Cole no WhatsApp.", "success");
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Header Banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-slate-900 via-slate-950 to-brand-dark-navy p-6 rounded-2xl border border-amber-500/30 shadow-xl">
        <div className="absolute -right-10 -bottom-10 h-40 w-40 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[10px] uppercase font-black border border-amber-500/40">
                MÓDULO DE CÁLCULO & ORÇAMENTO MULTI-ITENS
              </span>
            </div>
            <h2 className="text-xl md:text-2xl font-black text-white flex items-center gap-2.5">
              <Ruler className="h-6 w-6 text-amber-400" />
              <span>Calculadora de Orçamentos e Medidas</span>
            </h2>
            <p className="text-xs md:text-sm text-slate-400 mt-1">
              Desenhe esboços, defina medidas e acabamentos, adicione itens à lista e envie para a venda em um clique.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={copyQuoteToClipboard}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs flex items-center gap-2 border border-slate-700 cursor-pointer transition active:scale-95"
            >
              <Copy className="h-4 w-4 text-cyan-400" />
              <span>Copiar Texto</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl font-bold text-xs flex items-center gap-2 border border-slate-700 cursor-pointer transition active:scale-95"
            >
              <Printer className="h-4 w-4 text-amber-400" />
              <span>Imprimir</span>
            </button>
          </div>
        </div>
      </div>

      {/* 1. CARDS DE MATERIAIS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-black text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Layers className="h-4 w-4 text-amber-400" />
            <span>1. Selecione o Material</span>
          </h3>
          <button
            type="button"
            onClick={() => setIsNewMaterialOpen(true)}
            className="px-3 py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-xl font-bold text-xs border border-amber-500/40 flex items-center gap-1.5 cursor-pointer transition active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>+ Novo Material</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {materials.map((mat) => {
            const isSelected = selectedMaterial.id === mat.id;
            const isCustom = !DEFAULT_MATERIALS.some(d => d.id === mat.id);
            return (
              <div
                key={mat.id}
                onClick={() => setSelectedMaterial(mat)}
                className={`relative group p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? "bg-gradient-to-br from-amber-500/20 via-slate-900 to-slate-950 border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.2)]"
                    : "bg-slate-900/70 hover:bg-slate-900 border-slate-800 hover:border-slate-700 text-slate-300"
                }`}
              >
                {isSelected && (
                  <div className="absolute top-2 right-2 h-5 w-5 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center font-black text-[10px] shadow">
                    ✓
                  </div>
                )}
                <div>
                  <span className="text-[10px] font-mono font-bold text-amber-400 uppercase block tracking-wider">
                    {isCustom ? "Personalizado" : "Padrão"}
                  </span>
                  <h4 className="text-sm font-black text-white mt-1 truncate">{mat.name}</h4>
                </div>
                <div className="mt-4 pt-2 border-t border-slate-800 flex items-center justify-between">
                  <span className="text-[10px] text-slate-400 font-mono">Valor m²:</span>
                  <span className="text-xs font-mono font-black text-amber-300">
                    R$ {mat.pricePerM2.toFixed(2)}
                  </span>
                </div>
                {isCustom && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteCustomMaterial(mat.id, e)}
                    className="absolute bottom-2 right-2 p-1 rounded-lg text-rose-400 hover:bg-rose-500/20 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Remover material"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. DUAS COLUNAS: ESQUERDA (CANVAS) E DIREITA (CÁLCULOS E OPÇÕES) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COLUNA ESQUERDA: Canvas de Desenho Livre */}
        <div className="lg:col-span-6 bg-slate-900/80 p-5 rounded-2xl border border-slate-800 flex flex-col justify-between shadow-xl">
          <div>
            <div className="flex items-center justify-between mb-3">
              <h4 className="text-sm font-black text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-cyan-400" />
                <span>Área de Desenho Livre (Esboço)</span>
              </h4>
              <button
                type="button"
                onClick={clearCanvas}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-bold flex items-center gap-1.5 border border-slate-700 cursor-pointer transition"
                title="Limpar desenho"
              >
                <RotateCcw className="h-3.5 w-3.5 text-cyan-400" />
                <span>Limpar</span>
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mb-3">
              Rabisque medidas, flechas ou orientações à mão com o mouse ou dedo.
            </p>
          </div>

          <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#090d16] shadow-inner cursor-crosshair">
            <canvas
              ref={canvasRef}
              onMouseDown={startDrawing}
              onMouseMove={draw}
              onMouseUp={stopDrawing}
              onMouseLeave={stopDrawing}
              onTouchStart={startDrawing}
              onTouchMove={draw}
              onTouchEnd={stopDrawing}
              className="w-full h-[340px] touch-none block"
            />
            {!hasDrawing && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-600 text-xs font-mono font-bold select-none">
                [ Desenhe aqui o rascunho ou medidas ]
              </div>
            )}
          </div>

          <div className="mt-3 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
            <span>Status do rascunho: {hasDrawing ? "✏️ Desenho ativo" : "Vazio"}</span>
            <span className="font-mono text-cyan-400">Canvas Interativo 2D</span>
          </div>
        </div>

        {/* COLUNA DIREITA: Campos de Largura, Altura, m² e Acabamentos */}
        <div className="lg:col-span-6 bg-slate-900/80 p-5 rounded-2xl border border-slate-800 flex flex-col justify-between shadow-xl space-y-4">
          <div>
            <h4 className="text-sm font-black text-slate-200 uppercase tracking-wider flex items-center gap-2 mb-4">
              <Calculator className="h-4 w-4 text-emerald-400" />
              <span>2. Medidas & Acabamentos ({selectedMaterial.name})</span>
            </h4>

            {/* Inputs de Largura, Altura e Preço do m² */}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">Largura (m)</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={width}
                    onChange={(e) => setWidth(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white outline-none"
                    placeholder="Ex: 2.50"
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-mono">m</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">Altura (m)</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={height}
                    onChange={(e) => setHeight(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm font-mono font-bold text-white outline-none"
                    placeholder="Ex: 1.50"
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-mono">m</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold text-slate-300 block">Valor do m² (R$)</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={customPricePerM2}
                    onChange={(e) => setCustomPricePerM2(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm font-mono font-bold text-amber-300 outline-none"
                    placeholder="80.00"
                  />
                  <span className="absolute right-3 top-2.5 text-xs text-slate-500 font-mono">R$</span>
                </div>
              </div>
            </div>

            {/* Opções: Ilhós e Estrutura */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-800">
              {/* Ilhós */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">Precisa de Ilhós?</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIlhoses("Sim")}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      ilhoses === "Sim"
                        ? "bg-amber-500 text-slate-950 border-amber-400 font-black shadow-md shadow-amber-900/30"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850"
                    }`}
                  >
                    <span>Sim</span>
                    {ilhoses === "Sim" && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIlhoses("Não")}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      ilhoses === "Não"
                        ? "bg-slate-800 text-white border-slate-700 font-black"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850"
                    }`}
                  >
                    <span>Não</span>
                    {ilhoses === "Não" && <Check className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              {/* Estrutura */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-300 block">Precisa de Estrutura?</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEstrutura("Sim")}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      estrutura === "Sim"
                        ? "bg-amber-500 text-slate-950 border-amber-400 font-black shadow-md shadow-amber-900/30"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850"
                    }`}
                  >
                    <span>Sim</span>
                    {estrutura === "Sim" && <Check className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEstrutura("Não")}
                    className={`py-2 px-3 rounded-xl font-bold text-xs border transition cursor-pointer flex items-center justify-center gap-1.5 ${
                      estrutura === "Não"
                        ? "bg-slate-800 text-white border-slate-700 font-black"
                        : "bg-slate-950 text-slate-400 border-slate-800 hover:bg-slate-850"
                    }`}
                  >
                    <span>Não</span>
                    {estrutura === "Não" && <Check className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Campo valor da estrutura se Sim */}
            {estrutura === "Sim" && (
              <div className="mt-3 p-3 bg-amber-950/20 border border-amber-500/30 rounded-xl space-y-1.5 animate-fadeIn">
                <label className="text-[11px] font-bold text-amber-300 block">Valor da Estrutura (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={structureCost}
                  onChange={(e) => setStructureCost(e.target.value)}
                  className="w-full bg-slate-950 border border-amber-500/40 focus:border-amber-400 rounded-xl px-3 py-2 text-sm font-mono font-bold text-amber-200 outline-none"
                  placeholder="Ex: 50.00"
                />
              </div>
            )}
          </div>

          {/* Resumo de Cálculo Atual em Display Digital Maior + Botão Adicionar ao Orçamento */}
          <div className="mt-4 p-5 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 rounded-2xl border-2 border-amber-500/50 shadow-[0_0_25px_rgba(245,158,11,0.15)] space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                Área Calculada: {wNum.toFixed(2)}m × {hNum.toFixed(2)}m
              </span>
              <div className="px-3 py-1 bg-cyan-950/80 border border-cyan-500/50 rounded-xl shadow-[0_0_10px_rgba(6,182,212,0.2)]">
                <span className="font-mono font-black text-cyan-300 text-lg md:text-xl tracking-tight drop-shadow-[0_0_8px_rgba(6,182,212,0.8)]">
                  {area.toFixed(2)} m²
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center py-3 bg-slate-950/90 rounded-xl border border-amber-500/30 shadow-inner px-4">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-amber-400/80 mb-1">
                PREVISÃO DE VALOR DO ITEM
              </span>
              <div className="font-mono font-black text-2xl sm:text-3xl md:text-4xl text-amber-300 tracking-tight drop-shadow-[0_0_15px_rgba(245,158,11,0.85)] animate-pulse">
                R$ {totalItemPrice.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </div>
              {estrutura === "Sim" && (
                <span className="text-[10px] text-slate-400 font-mono mt-1">
                  (Inclui R$ {structNum.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} da estrutura)
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleAddBudgetItem}
              className="w-full py-3 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black rounded-xl text-xs md:text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-900/40 cursor-pointer transition active:scale-95 uppercase tracking-wider"
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              <span>Adicionar ao Orçamento</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. LISTA LATERAL / INFERIOR DE ITENS DO ORÇAMENTO E SOMA TOTAL */}
      <div className="bg-slate-900/90 p-5 rounded-2xl border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-amber-400" />
              <span>Itens no Orçamento Atual</span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-xs font-black">
                {budgetItems.length}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Acumule vários produtos (ex: lona + adesivo + banner) e envie o total para a venda.
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <span className="text-[10px] uppercase font-mono text-slate-400 block">Soma Total</span>
              <span className="text-lg font-mono font-black text-amber-300">
                R$ {grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <button
              type="button"
              onClick={handleSendToSale}
              disabled={budgetItems.length === 0}
              className="px-5 py-3 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-emerald-950/40 cursor-pointer transition active:scale-95 uppercase tracking-wider"
            >
              <Send className="h-4 w-4" />
              <span>Enviar para Venda</span>
            </button>
          </div>
        </div>

        {budgetItems.length === 0 ? (
          <div className="py-8 text-center text-slate-500 text-xs font-mono">
            Nenhum item adicionado ao orçamento ainda. Preencha os campos acima e clique em "Adicionar ao Orçamento".
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {budgetItems.map((item, idx) => (
              <div
                key={item.id}
                className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex items-start justify-between gap-3 relative group shadow-sm hover:border-amber-500/40 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {item.dataUrl ? (
                    <img
                      src={item.dataUrl}
                      alt="Miniatura"
                      className="w-14 h-14 object-cover rounded-lg border border-slate-800 shrink-0 bg-slate-900"
                    />
                  ) : (
                    <div className="w-14 h-14 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-600 text-[10px] font-mono shrink-0">
                      Sem Desenho
                    </div>
                  )}
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono font-bold text-amber-400">#{idx + 1}</span>
                      <h5 className="text-xs font-black text-white truncate">{item.materialName}</h5>
                    </div>
                    <p className="text-[11px] text-slate-300 font-mono">
                      {item.width.toFixed(2)}m × {item.height.toFixed(2)}m ({item.area.toFixed(2)} m²)
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Ilhós: {item.ilhoses} | Estrutura: {item.estrutura} {item.estrutura === "Sim" ? `(R$ ${item.structureCost.toFixed(2)})` : ""}
                    </p>
                    <p className="text-xs font-mono font-bold text-emerald-400 pt-1">
                      R$ {item.itemTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveBudgetItem(item.id)}
                  className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/20 transition-colors shrink-0"
                  title="Remover item"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Cadastrar Novo Material */}
      {isNewMaterialOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Plus className="h-5 w-5 text-amber-400" />
                <span>Cadastrar Novo Material</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsNewMaterialOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveNewMaterial} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">Nome do Material</label>
                <input
                  type="text"
                  value={newMatName}
                  onChange={(e) => setNewMatName(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm text-white font-medium outline-none"
                  placeholder="Ex: Tecido Canvas, Adesivo Perfurado..."
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">Valor do m² (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={newMatPrice}
                  onChange={(e) => setNewMatPrice(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm text-white font-mono font-bold outline-none"
                  placeholder="Ex: 120.00"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsNewMaterialOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black rounded-xl text-xs transition cursor-pointer shadow-lg shadow-amber-900/30"
                >
                  Salvar Material
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
