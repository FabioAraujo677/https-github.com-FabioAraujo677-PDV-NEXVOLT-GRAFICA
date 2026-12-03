import React, { useState, useRef, useEffect } from "react";
import { Ruler, Plus, Trash2, RotateCcw, Copy, Printer, Check, X, Calculator, Sparkles, Layers, Send, ShoppingCart, FileText, Download } from "lucide-react";
import { jsPDF } from "jspdf";

interface MaterialItem {
  id: string;
  name: string;
  pricePerM2: number;
}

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
  itemTotal: number;
  isCustomText?: boolean;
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
  const [itemQuantity, setItemQuantity] = useState<string>("1");

  // Options
  const [ilhoses, setIlhoses] = useState<"Sim" | "Não">("Sim");
  const [estrutura, setEstrutura] = useState<"Sim" | "Não">("Não");
  const [structureCost, setStructureCost] = useState<string>("50.00");

  // Tab mode: "m2" or "avulso"
  const [calcMode, setCalcMode] = useState<"m2" | "avulso">("m2");

  // Avulso form state
  const [avulsoDesc, setAvulsoDesc] = useState<string>("");
  const [avulsoQty, setAvulsoQty] = useState<string>("1");
  const [avulsoUnitPrice, setAvulsoUnitPrice] = useState<string>("");

  // Budget Items List (Lista Detalhada)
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
    canvas.height = 320;
    clearCanvas();
  }, [calcMode]);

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

  // Calculations for m² mode
  const wNum = parseFloat(width) || 0;
  const hNum = parseFloat(height) || 0;
  const priceM2Num = parseFloat(customPricePerM2) || 0;
  const qtyNum = parseInt(itemQuantity) || 1;
  const area = wNum * hNum;
  const itemSubtotal = area * priceM2Num;
  const structNum = estrutura === "Sim" ? (parseFloat(structureCost) || 0) : 0;
  const totalItemPrice = (itemSubtotal + structNum) * Math.max(1, qtyNum);

  // Adicionar ao Orçamento (m²)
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
      quantity: Math.max(1, qtyNum),
      itemTotal: totalItemPrice,
      isCustomText: false,
      dataUrl,
    };

    setBudgetItems(prev => [...prev, newItem]);
    addToast(`Item (${newItem.materialName}) adicionado ao orçamento!`, "success");

    // Limpar campos e canvas para o próximo item
    clearCanvas();
    setWidth("1.00");
    setHeight("1.00");
    setItemQuantity("1");
    setEstrutura("Não");
  };

  // Adicionar Item Avulso
  const handleAddAvulsoItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!avulsoDesc.trim() || !avulsoUnitPrice.trim()) {
      addToast("Preencha a descrição e o valor unitário do item avulso.", "error");
      return;
    }
    const unitPrice = parseFloat(avulsoUnitPrice) || 0;
    const qty = parseInt(avulsoQty) || 1;
    if (unitPrice <= 0) {
      addToast("Informe um valor unitário válido.", "error");
      return;
    }

    const canvas = canvasRef.current;
    const dataUrl = canvas && hasDrawing ? canvas.toDataURL("image/png") : undefined;

    const newItem: BudgetItem = {
      id: `avulso-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      materialName: avulsoDesc.trim(),
      quantity: Math.max(1, qty),
      unitPrice,
      itemTotal: unitPrice * Math.max(1, qty),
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
      if (item.isCustomText) {
        return `${idx + 1}. ${item.materialName} - Qtd: ${item.quantity} un. x R$ ${item.unitPrice?.toFixed(2)} = R$ ${item.itemTotal.toFixed(2)}`;
      }
      return `${idx + 1}. ${item.materialName} - ${item.width?.toFixed(2)}m x ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)} m²) | Qtd: ${item.quantity} | Ilhós: ${item.ilhoses} | Estrutura: ${item.estrutura} ${item.estrutura === "Sim" ? `(R$ ${item.structureCost?.toFixed(2)})` : ""} - R$ ${item.itemTotal.toFixed(2)}`;
    });

    const fullDescription = `ORÇAMENTO CONSOLIDADO:\n` + descriptionLines.join("\n");

    onSendToSale(grandTotal, fullDescription);
  };

  // Baixar PDF do Orçamento
  const handleDownloadPdf = () => {
    if (budgetItems.length === 0) {
      addToast("Adicione pelo menos um item ao orçamento para baixar o PDF.", "error");
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    
    // White background
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, doc.internal.pageSize.getHeight(), "F");

    // Header Title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42); // Slate-900
    doc.text("GRAFICA TOP PRINT", pageWidth / 2, 20, { align: "center" });

    doc.setFontSize(12);
    doc.setTextColor(100, 116, 139); // Slate-500
    doc.text("ORCAMENTO DE COMUNICACO VISUAL", pageWidth / 2, 27, { align: "center" });

    // Date
    doc.setFontSize(10);
    doc.text(`Data: ${new Date().toLocaleDateString("pt-BR")} - ${new Date().toLocaleTimeString("pt-BR")}`, 14, 38);

    // Divider line
    doc.setDrawColor(203, 213, 225);
    doc.line(14, 42, pageWidth - 14, 42);

    let y = 50;

    budgetItems.forEach((item, index) => {
      if (y > 255) {
        doc.addPage();
        y = 20;
      }

      // Item box
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(14, y, pageWidth - 28, 26, 2, 2, "F");

      // Item number & Name
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);
      doc.text(`${index + 1}. ${item.materialName}`, 18, y + 7);

      // Details
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      const details = item.isCustomText 
        ? `Qtd: ${item.quantity} un. | Valor Unit.: R$ ${item.unitPrice?.toFixed(2)}`
        : `Medidas: ${item.width?.toFixed(2)}m x ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)} m²) | Qtd: ${item.quantity} | Ilhós: ${item.ilhoses} | Estrutura: ${item.estrutura}`;
      doc.text(details, 18, y + 15);

      // Total price right-aligned
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(16, 185, 129); // Emerald
      doc.text(`R$ ${item.itemTotal.toFixed(2)}`, pageWidth - 48, y + 15, { align: "right" });

      // Thumbnail if present
      if (item.dataUrl) {
        try {
          doc.addImage(item.dataUrl, "PNG", pageWidth - 42, y + 2, 22, 22);
        } catch (e) {}
      }

      y += 30;
    });

    // Grand Total Box
    y += 4;
    if (y > 260) {
      doc.addPage();
      y = 20;
    }

    doc.setFillColor(15, 23, 42);
    doc.roundedRect(14, y, pageWidth - 28, 16, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text("VALOR TOTAL DO ORCAMENTO:", 20, y + 11);
    doc.text(`R$ ${grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, pageWidth - 20, y + 11, { align: "right" });

    doc.save("orcamento_grafica.pdf");
    addToast("PDF do orçamento baixado com sucesso! 📄", "success");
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
    const lines = budgetItems.length > 0 ? budgetItems.map((item, i) => `${i+1}. ${item.materialName} - R$ ${item.itemTotal.toFixed(2)}`).join("\n") : `1. ${selectedMaterial.name} - R$ ${totalItemPrice.toFixed(2)}`;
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
              Calcule por m², adicione itens avulsos, faça esboços e gere seu orçamento profissional em PDF.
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

      {/* SELETOR DE MODO: Cálculo por m² ou Item Avulso */}
      <div className="flex items-center gap-2 bg-slate-900/90 p-1.5 rounded-2xl border border-slate-800 w-fit">
        <button
          type="button"
          onClick={() => setCalcMode("m2")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
            calcMode === "m2"
              ? "bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-900/30"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
          }`}
        >
          <Ruler className="h-4 w-4" />
          <span>Cálculo por m² (Banner, Adesivo, Lona)</span>
        </button>
        <button
          type="button"
          onClick={() => setCalcMode("avulso")}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
            calcMode === "avulso"
              ? "bg-amber-500 text-slate-950 font-black shadow-md shadow-amber-900/30"
              : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
          }`}
        >
          <FileText className="h-4 w-4" />
          <span>+ Item Avulso / Escrever</span>
        </button>
      </div>

      {calcMode === "m2" ? (
        <>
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
                  className="w-full h-[320px] touch-none block"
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

                {/* Inputs de Largura, Altura, Preço do m² e Quantidade */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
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
                    <label className="text-[11px] font-bold text-slate-300 block">Valor do m²</label>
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

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-300 block">Qtd (Pçs)</label>
                    <input
                      type="number"
                      min="1"
                      value={itemQuantity}
                      onChange={(e) => setItemQuantity(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-3 py-2 text-sm font-mono font-bold text-cyan-300 outline-none text-center"
                      placeholder="1"
                    />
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

              {/* Resumo de Cálculo Digital + Botão Adicionar ao Orçamento */}
              <div className="mt-4 p-5 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 rounded-2xl border-2 border-amber-500/50 shadow-[0_0_25px_rgba(245,158,11,0.15)] space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400">
                    Área: {wNum.toFixed(2)}m × {hNum.toFixed(2)}m ({qtyNum} un.)
                  </span>
                  <div className="px-3 py-1 bg-cyan-950/80 border border-cyan-500/50 rounded-xl shadow-[0_0_10px_rgba(6,182,212,0.2)]">
                    <span className="font-mono font-black text-cyan-300 text-lg md:text-xl tracking-tight drop-shadow-[0_0_8px_rgba(6,182,212,0.8)]">
                      {(area * qtyNum).toFixed(2)} m²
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
        </>
      ) : (
        /* MODO AVULSO / ESCREVER */
        <div className="bg-slate-900/80 p-6 rounded-2xl border border-slate-800 shadow-xl max-w-2xl mx-auto space-y-5 animate-fadeIn">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <FileText className="h-5 w-5 text-amber-400" />
              <span>Adicionar Item Avulso (Sem cálculo por m²)</span>
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Digite manualmente serviços, acabamentos ou produtos avulsos (ex: Instalação, Arte Final, Lâmpada LED).
            </p>
          </div>

          <form onSubmit={handleAddAvulsoItem} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300 block">Descrição do Item ou Serviço</label>
              <input
                type="text"
                value={avulsoDesc}
                onChange={(e) => setAvulsoDesc(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-white font-medium outline-none"
                placeholder="Ex: Serviço de Instalação no Local"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">Quantidade</label>
                <input
                  type="number"
                  min="1"
                  value={avulsoQty}
                  onChange={(e) => setAvulsoQty(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-white font-mono font-bold outline-none"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 block">Valor Unitário (R$)</label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={avulsoUnitPrice}
                    onChange={(e) => setAvulsoUnitPrice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-4 py-3 text-sm text-amber-300 font-mono font-bold outline-none"
                    placeholder="150.00"
                    required
                  />
                  <span className="absolute right-4 top-3.5 text-xs text-slate-500 font-mono">R$</span>
                </div>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-black rounded-xl text-xs md:text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-900/40 cursor-pointer transition active:scale-95 uppercase tracking-wider"
              >
                <Plus className="h-4 w-4 stroke-[3]" />
                <span>Adicionar Item Avulso à Lista</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. ITENS EM LISTA DETALHADA E SOMA TOTAL (Estilo Itens e Serviços Adicionados) */}
      <div className="bg-slate-900/90 p-5 rounded-2xl border border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-amber-400" />
              <span>Itens no Orçamento Atual</span>
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono text-xs font-black">
                {budgetItems.length}
              </span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Lista consolidada de todos os produtos e serviços calculados para o cliente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right px-3 py-1.5 bg-slate-950 rounded-xl border border-slate-800">
              <span className="text-[10px] uppercase font-mono text-slate-400 block">SOMA TOTAL</span>
              <span className="text-base md:text-lg font-mono font-black text-amber-300">
                R$ {grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={budgetItems.length === 0}
                className="px-4 py-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-cyan-300 font-black rounded-xl text-xs flex items-center gap-2 border border-slate-700 shadow-md cursor-pointer transition active:scale-95 uppercase tracking-wider"
              >
                <Download className="h-4 w-4" />
                <span>Baixar PDF</span>
              </button>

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
        </div>

        {budgetItems.length === 0 ? (
          <div className="py-12 text-center text-slate-500 text-xs font-mono">
            Nenhum item adicionado ao orçamento ainda. Utilize o cálculo por m² ou adicione um item avulso acima.
          </div>
        ) : (
          <div className="space-y-2.5">
            {budgetItems.map((item, idx) => (
              <div
                key={item.id}
                className="bg-slate-950 p-3.5 rounded-xl border border-slate-800/80 flex items-center justify-between gap-4 shadow-sm hover:border-amber-500/30 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-6 h-6 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center justify-center font-mono font-black text-xs shrink-0">
                    {idx + 1}
                  </div>

                  {item.dataUrl ? (
                    <img
                      src={item.dataUrl}
                      alt="Esboço"
                      className="w-12 h-12 object-cover rounded-lg border border-slate-800 shrink-0 bg-slate-900"
                      title="Miniatura do desenho"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-slate-900/60 border border-slate-800 flex items-center justify-center text-slate-600 text-[9px] font-mono shrink-0">
                      Sem Desenho
                    </div>
                  )}

                  <div className="min-w-0 space-y-0.5">
                    <h5 className="text-xs md:text-sm font-black text-white truncate">{item.materialName}</h5>
                    <p className="text-[11px] text-slate-400 font-mono truncate">
                      {item.isCustomText ? (
                        <>Qtd: {item.quantity} un. × R$ {item.unitPrice?.toFixed(2)}</>
                      ) : (
                        <>Medidas: {item.width?.toFixed(2)}m × {item.height?.toFixed(2)}m ({item.area?.toFixed(2)} m²) | Qtd: {item.quantity} | Ilhós: {item.ilhoses} | Estrutura: {item.estrutura} {item.estrutura === "Sim" ? `(R$ ${item.structureCost?.toFixed(2)})` : ""}</>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <span className="text-xs md:text-sm font-mono font-black text-emerald-400">
                    R$ {item.itemTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveBudgetItem(item.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title="Remover item da lista"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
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
