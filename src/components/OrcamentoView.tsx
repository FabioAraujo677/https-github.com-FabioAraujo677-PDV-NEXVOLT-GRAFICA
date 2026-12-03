import React, { useState, useRef, useEffect } from "react";
import { Ruler, Plus, Trash2, RotateCcw, Copy, Printer, Check, X, Calculator, Sparkles, Layers, Send, ShoppingCart, FileText, Download, CheckCircle2, Pencil } from "lucide-react";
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
  onClose?: () => void;
}

export function OrcamentoView({ addToast, onSendToSale, onClose }: OrcamentoViewProps) {
  // ESC key listener to exit full screen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && onClose) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  // Storage key for all materials
  const MATERIALS_STORAGE_KEY = "NUCLEO_ORCAMENTO_ALL_MATERIALS_V2";

  // All materials from localStorage (Banner, Adesivo, Lona + custom materials)
  const [materials, setMaterials] = useState<MaterialItem[]>(() => {
    try {
      const saved = localStorage.getItem(MATERIALS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
      const legacyCustom = localStorage.getItem("NUCLEO_CUSTOM_MATERIALS");
      if (legacyCustom) {
        const parsedLegacy = JSON.parse(legacyCustom);
        if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
          return [...DEFAULT_MATERIALS, ...parsedLegacy.filter((p: any) => !DEFAULT_MATERIALS.some(d => d.id === p.id))];
        }
      }
    } catch (e) {}
    return DEFAULT_MATERIALS;
  });

  const [selectedMaterial, setSelectedMaterial] = useState<MaterialItem>(() => materials[0] || DEFAULT_MATERIALS[0]);
  
  // Dimensions & Price (m²)
  const [width, setWidth] = useState<string>("1.00");
  const [height, setHeight] = useState<string>("1.00");
  const [customPricePerM2, setCustomPricePerM2] = useState<string>(() => (materials[0]?.pricePerM2 || 80).toString());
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

  // Budget Items List
  const [budgetItems, setBudgetItems] = useState<BudgetItem[]>([]);

  // New Material Modal
  const [isNewMaterialOpen, setIsNewMaterialOpen] = useState(false);
  const [newMatName, setNewMatName] = useState("");
  const [newMatPrice, setNewMatPrice] = useState("");

  // Edit Material Modal
  const [editingMaterial, setEditingMaterial] = useState<MaterialItem | null>(null);
  const [editMatName, setEditMatName] = useState("");
  const [editMatPrice, setEditMatPrice] = useState("");

  // Canvas Drawing & Responsive state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const drawingHistory = useRef<string | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasDrawing, setHasDrawing] = useState(false);

  useEffect(() => {
    setCustomPricePerM2(selectedMaterial.pricePerM2.toString());
  }, [selectedMaterial]);

  // Redraw canvas background pattern and restore previous drawing
  const redrawCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Draw dark blueprint grid
    ctx.fillStyle = "#070a12";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#172033";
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
    redrawCanvas();
  };

  // Responsive Canvas resizing observer
  useEffect(() => {
    const updateSize = () => {
      const container = canvasContainerRef.current;
      const canvas = canvasRef.current;
      if (!container || !canvas) return;

      const newWidth = container.clientWidth;
      const newHeight = container.clientHeight || 240;

      if (newWidth > 0 && newHeight > 0 && (canvas.width !== newWidth || canvas.height !== newHeight)) {
        if (hasDrawing && canvas.width > 0) {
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

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && canvasContainerRef.current) {
      observer = new ResizeObserver(() => {
        updateSize();
      });
      observer.observe(canvasContainerRef.current);
    }

    window.addEventListener("resize", updateSize);
    return () => {
      window.removeEventListener("resize", updateSize);
      if (observer) observer.disconnect();
    };
  }, [hasDrawing]);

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
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { x, y } = getCoordinates(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.strokeStyle = "#06b6d4"; // Neon cyan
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
    if (isDrawing) {
      setIsDrawing(false);
      const canvas = canvasRef.current;
      if (canvas) {
        try {
          drawingHistory.current = canvas.toDataURL("image/png");
        } catch (e) {}
      }
    }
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

  // Soma Total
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
    
    // Fundo branco
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, pageWidth, doc.internal.pageSize.getHeight(), "F");

    // Cabeçalho GRAFICA TOP PRINT
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.setTextColor(15, 23, 42);
    doc.text("GRAFICA TOP PRINT", pageWidth / 2, 20, { align: "center" });

    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);
    doc.text("ORÇAMENTO DE COMUNICAÇÃO VISUAL", pageWidth / 2, 27, { align: "center" });

    // Data
    doc.setFontSize(9);
    doc.text(`Data: ${new Date().toLocaleDateString("pt-BR")} - ${new Date().toLocaleTimeString("pt-BR")}`, 14, 37);

    // Divisória
    doc.setDrawColor(203, 213, 225);
    doc.line(14, 41, pageWidth - 14, 41);

    let y = 48;

    budgetItems.forEach((item, index) => {
      if (y > 255) {
        doc.addPage();
        y = 20;
      }

      // Caixa do item
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(14, y, pageWidth - 28, 25, 2, 2, "F");

      // Número e Nome
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${index + 1}. ${item.materialName}`, 18, y + 7);

      // Detalhes
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      const details = item.isCustomText 
        ? `Qtd: ${item.quantity} un. | Valor Unit.: R$ ${item.unitPrice?.toFixed(2)}`
        : `Medidas: ${item.width?.toFixed(2)}m x ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)} m²) | Qtd: ${item.quantity} | Ilhós: ${item.ilhoses} | Estrutura: ${item.estrutura}`;
      doc.text(details, 18, y + 14);

      // Preço
      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(16, 185, 129);
      doc.text(`R$ ${item.itemTotal.toFixed(2)}`, pageWidth - 48, y + 15, { align: "right" });

      // Miniatura do desenho
      if (item.dataUrl) {
        try {
          doc.addImage(item.dataUrl, "PNG", pageWidth - 42, y + 2, 21, 21);
        } catch (e) {}
      }

      y += 29;
    });

    // Total Box
    y += 4;
    if (y > 260) {
      doc.addPage();
      y = 20;
    }

    doc.setFillColor(15, 23, 42);
    doc.roundedRect(14, y, pageWidth - 28, 15, 2, 2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(255, 255, 255);
    doc.text("VALOR TOTAL DO ORÇAMENTO:", 20, y + 10);
    doc.text(`R$ ${grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, pageWidth - 20, y + 10, { align: "right" });

    doc.save("orcamento_grafica_top_print.pdf");
    addToast("PDF do orçamento baixado com sucesso! 📄", "success");
  };

  // Helper to persist materials to storage
  const persistMaterials = (newMaterials: MaterialItem[]) => {
    setMaterials(newMaterials);
    try {
      localStorage.setItem(MATERIALS_STORAGE_KEY, JSON.stringify(newMaterials));
      localStorage.setItem("NUCLEO_CUSTOM_MATERIALS", JSON.stringify(newMaterials));
    } catch (e) {}
  };

  // Cadastrar novo material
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
    const updated = [...materials, newItem];
    persistMaterials(updated);
    setSelectedMaterial(newItem);
    setCustomPricePerM2(price.toString());
    setNewMatName("");
    setNewMatPrice("");
    setIsNewMaterialOpen(false);
    addToast(`Material "${newItem.name}" cadastrado com sucesso!`, "success");
  };

  // Abrir modal de edição de material existente
  const handleOpenEditMaterial = (mat: MaterialItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingMaterial(mat);
    setEditMatName(mat.name);
    setEditMatPrice(mat.pricePerM2.toString());
  };

  // Salvar alterações do material editado
  const handleSaveEditMaterial = (e: React.FormEvent) => {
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

    const updated = materials.map(m => {
      if (m.id === editingMaterial.id) {
        return {
          ...m,
          name: editMatName.trim(),
          pricePerM2: price,
        };
      }
      return m;
    });

    persistMaterials(updated);

    if (selectedMaterial.id === editingMaterial.id) {
      setSelectedMaterial({
        ...selectedMaterial,
        name: editMatName.trim(),
        pricePerM2: price,
      });
      setCustomPricePerM2(price.toString());
    }

    addToast(`Material "${editMatName.trim()}" atualizado!`, "success");
    setEditingMaterial(null);
  };

  // Excluir qualquer material existente
  const handleDeleteMaterial = (matId: string, matName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (materials.length <= 1) {
      addToast("Você precisa manter pelo menos 1 material cadastrado.", "error");
      return;
    }
    if (!window.confirm(`Deseja realmente excluir o material "${matName}"?`)) {
      return;
    }

    const updated = materials.filter(m => m.id !== matId);
    persistMaterials(updated);

    if (selectedMaterial.id === matId) {
      const nextMat = updated[0];
      setSelectedMaterial(nextMat);
      setCustomPricePerM2(nextMat.pricePerM2.toString());
    }

    if (editingMaterial?.id === matId) {
      setEditingMaterial(null);
    }

    addToast(`Material "${matName}" excluído.`, "info");
  };

  // Restaurar materiais padrões
  const handleRestoreDefaultMaterials = () => {
    if (window.confirm("Deseja restaurar a lista inicial com Banner, Adesivo e Lona?")) {
      persistMaterials(DEFAULT_MATERIALS);
      setSelectedMaterial(DEFAULT_MATERIALS[0]);
      setCustomPricePerM2(DEFAULT_MATERIALS[0].pricePerM2.toString());
      addToast("Materiais originais restaurados com sucesso!", "success");
    }
  };

  const generateQuoteText = () => {
    const lines = budgetItems.length > 0 ? budgetItems.map((item, i) => `${i+1}. ${item.materialName} - R$ ${item.itemTotal.toFixed(2)}`).join("\n") : `1. ${selectedMaterial.name} - R$ ${totalItemPrice.toFixed(2)}`;
    return `📋 *ORÇAMENTO DE COMUNICAÇÃO VISUAL - TOP PRINT*\n` +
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
    <div className="fixed inset-0 z-[100] w-screen h-screen bg-[#070a12] text-slate-100 flex flex-col overflow-y-auto lg:overflow-hidden select-none animate-fadeIn">
      {/* ========================================================================= */}
      {/* 1. BARRA SUPERIOR FIXA: TÍTULO, MODOS, AÇÕES RÁPIDAS E BOTÃO FECHAR       */}
      {/* ========================================================================= */}
      <header className="h-14 md:h-16 shrink-0 border-b border-slate-800/80 px-3 md:px-5 bg-slate-950/95 flex items-center justify-between gap-3 backdrop-blur-md z-20">
        {/* Esquerda: Identificação e Alternador de Modo */}
        <div className="flex items-center gap-2.5 md:gap-4 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="h-8 w-8 md:h-9 md:w-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0 shadow-[0_0_12px_rgba(245,158,11,0.2)]">
              <Ruler className="h-4 w-4 md:h-5 md:w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-xs md:text-sm font-black text-white tracking-tight flex items-center gap-1.5 truncate">
                <span>ORÇAMENTOS E MEDIDAS</span>
                <span className="hidden sm:inline-flex px-1.5 py-0.5 rounded text-[8px] font-mono font-black uppercase bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  TELA CHEIA
                </span>
              </h1>
              <p className="text-[10px] text-slate-400 font-medium truncate hidden md:block">
                Cálculo em m², itens avulsos e croqui com desenho livre
              </p>
            </div>
          </div>

          <div className="h-6 w-px bg-slate-800 hidden sm:block" />

          {/* Seletor de Modo (m² vs Avulso) */}
          <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setCalcMode("m2")}
              className={`px-2.5 md:px-3 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                calcMode === "m2"
                  ? "bg-amber-500 text-slate-950 shadow-sm shadow-amber-900/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              <span>Por m²</span>
            </button>
            <button
              type="button"
              onClick={() => setCalcMode("avulso")}
              className={`px-2.5 md:px-3 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                calcMode === "avulso"
                  ? "bg-amber-500 text-slate-950 shadow-sm shadow-amber-900/40"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Item Avulso</span>
            </button>
          </div>
        </div>

        {/* Direita: Ações Rápidas e Botão Fechar / Voltar ao Sistema */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={copyQuoteToClipboard}
            className="hidden sm:flex px-2.5 py-1.5 bg-slate-900 hover:bg-slate-850 text-slate-300 hover:text-white rounded-xl text-xs font-bold items-center gap-1.5 border border-slate-800 transition active:scale-95 cursor-pointer"
            title="Copiar texto do orçamento"
          >
            <Copy className="h-3.5 w-3.5 text-cyan-400" />
            <span className="hidden xl:inline">Copiar</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="hidden sm:flex px-2.5 py-1.5 bg-slate-900 hover:bg-slate-850 text-slate-300 hover:text-white rounded-xl text-xs font-bold items-center gap-1.5 border border-slate-800 transition active:scale-95 cursor-pointer"
            title="Imprimir tela"
          >
            <Printer className="h-3.5 w-3.5 text-amber-400" />
            <span className="hidden xl:inline">Imprimir</span>
          </button>

          {/* Botão Claro de Fechar / Voltar ao Sistema */}
          <button
            type="button"
            onClick={onClose}
            className="px-3 md:px-4 py-1.5 md:py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/40 hover:border-rose-400 rounded-xl text-xs font-black flex items-center gap-1.5 transition active:scale-95 shadow-sm shadow-rose-950/40 cursor-pointer"
            title="Fechar calculadora e voltar ao sistema (ESC)"
          >
            <X className="h-4 w-4 text-rose-400 stroke-[2.5]" />
            <span className="whitespace-nowrap">Fechar / Voltar</span>
            <span className="hidden xl:inline text-[9px] font-mono bg-rose-950/70 px-1 py-0.5 rounded border border-rose-800/50 text-rose-300">
              ESC
            </span>
          </button>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* 2. CONTEÚDO PRINCIPAL: GRADE INTELIGENTE QUE CABE 100% NA TELA            */}
      {/* ========================================================================= */}
      <main className="flex-1 min-h-0 w-full p-2.5 md:p-3 overflow-y-auto lg:overflow-hidden flex flex-col lg:flex-row gap-2.5 md:gap-3">
        {/* ----------------------------------------------------------------------- */}
        {/* COLUNA 1 (ESQUERDA): MATERIAIS & ÁREA DE DESENHO LIVRE (CANVAS)         */}
        {/* ----------------------------------------------------------------------- */}
        <section className="w-full lg:w-[41%] xl:w-[40%] flex flex-col gap-2.5 h-auto lg:h-full overflow-visible lg:overflow-hidden shrink-0">
          {calcMode === "m2" ? (
            /* Seleção de Materiais em Linha Compacta */
            <div className="bg-slate-900/90 p-2.5 rounded-2xl border border-slate-800 shadow-md shrink-0">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5" />
                  <span>1. Escolha o Material</span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleRestoreDefaultMaterials}
                    className="px-2 py-1 bg-slate-800/80 hover:bg-slate-750 text-slate-400 hover:text-slate-200 rounded-lg font-bold text-[10px] border border-slate-700/60 flex items-center gap-1 transition cursor-pointer"
                    title="Restaurar materiais originais (Banner, Adesivo, Lona)"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    <span className="hidden sm:inline">Padrões</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsNewMaterialOpen(true)}
                    className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-lg font-bold text-[10px] border border-amber-500/40 flex items-center gap-1 cursor-pointer transition active:scale-95 shadow-sm"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Novo Material</span>
                  </button>
                </div>
              </div>

              {/* Lista horizontal deslizante de materiais com opções de Editar e Excluir */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1.5 custom-scrollbar">
                {materials.map((mat) => {
                  const isSelected = selectedMaterial.id === mat.id;
                  return (
                    <div
                      key={mat.id}
                      onClick={() => setSelectedMaterial(mat)}
                      className={`group px-3 py-1.5 rounded-xl border transition-all cursor-pointer flex items-center gap-2 shrink-0 ${
                        isSelected
                          ? "bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 border-amber-400 font-black shadow-md shadow-amber-950/40"
                          : "bg-slate-950/80 hover:bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-700"
                      }`}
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
          ) : (
            /* Banner informativo modo avulso */
            <div className="bg-slate-900/90 p-2.5 rounded-2xl border border-slate-800 shadow-md shrink-0 flex items-center justify-between">
              <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                <span>Modo Item Avulso Ativo</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                Desenhe no canvas se desejar anexar um esboço
              </span>
            </div>
          )}

          {/* Área do Canvas de Desenho Livre com Altura Responsiva */}
          <div className="flex-1 min-h-[220px] lg:min-h-0 flex flex-col bg-slate-900/90 rounded-2xl border border-slate-800 p-2.5 shadow-md overflow-hidden justify-between">
            <div className="flex items-center justify-between mb-1.5 shrink-0">
              <span className="text-[10px] font-black text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-cyan-400" />
                <span>Área de Desenho Livre (Esboço)</span>
              </span>
              <button
                type="button"
                onClick={clearCanvas}
                className="px-2 py-0.5 bg-slate-800 hover:bg-slate-750 text-slate-300 rounded-lg text-[10px] font-bold flex items-center gap-1 border border-slate-700 cursor-pointer transition active:scale-95"
                title="Limpar quadro de desenho"
              >
                <RotateCcw className="h-3 w-3 text-cyan-400" />
                <span>Limpar</span>
              </button>
            </div>

            {/* Container Responsivo do Canvas com ref */}
            <div
              ref={canvasContainerRef}
              className="flex-1 min-h-[160px] lg:min-h-0 relative rounded-xl overflow-hidden bg-[#070a12] border border-slate-800 shadow-inner cursor-crosshair touch-none"
            >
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
              {!hasDrawing && (
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none text-slate-600 text-xs font-mono font-bold select-none p-4 text-center">
                  [ Rabisque medidas ou flechas com mouse ou dedo ]
                </div>
              )}
            </div>

            <div className="mt-1.5 pt-1.5 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 shrink-0">
              <span>{hasDrawing ? "✏️ Esboço pronto" : "Quadro vazio"}</span>
              <span className="text-cyan-400 font-mono">Touch & Mouse 100% Preciso</span>
            </div>
          </div>
        </section>

        {/* ----------------------------------------------------------------------- */}
        {/* COLUNA 2 (CENTRO): MEDIDAS, ACABAMENTOS & DISPLAY DIGITAL               */}
        {/* ----------------------------------------------------------------------- */}
        <section className="w-full lg:w-[29%] xl:w-[29%] flex flex-col justify-between gap-2.5 h-auto lg:h-full bg-slate-900/90 rounded-2xl border border-slate-800 p-3 shadow-md shrink-0 overflow-visible lg:overflow-hidden">
          {calcMode === "m2" ? (
            /* Formulário do Modo por m² */
            <div className="space-y-3 overflow-y-auto pr-0.5 custom-scrollbar">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-[11px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Calculator className="h-3.5 w-3.5 text-emerald-400" />
                  <span>2. Medidas & Acabamentos</span>
                </span>
                <span className="text-xs font-mono font-black text-white px-2 py-0.5 rounded bg-slate-950 border border-slate-800 truncate max-w-[120px]">
                  {selectedMaterial.name}
                </span>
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
            </div>
          ) : (
            /* Formulário do Modo Avulso */
            <form onSubmit={handleAddAvulsoItem} className="space-y-3 overflow-y-auto pr-0.5 custom-scrollbar">
              <div className="border-b border-slate-800 pb-2">
                <span className="text-[11px] font-black text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5" />
                  <span>Cadastrar Item Avulso</span>
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-300 block">Descrição do Produto/Serviço</label>
                <input
                  type="text"
                  value={avulsoDesc}
                  onChange={(e) => setAvulsoDesc(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-2 text-xs text-white font-medium outline-none"
                  placeholder="Ex: Instalação / Arte Final"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Quantidade</label>
                  <input
                    type="number"
                    min="1"
                    value={avulsoQty}
                    onChange={(e) => setAvulsoQty(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-xl px-2.5 py-1.5 text-xs text-white font-mono font-bold outline-none text-center"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-300 block">Valor Unit. (R$)</label>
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
                </div>
              </div>
            </form>
          )}

          {/* Display Digital do Item Atual & Botão Adicionar ao Orçamento */}
          <div className="p-3 bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 rounded-2xl border-2 border-amber-500/40 shadow-inner space-y-2.5 shrink-0">
            {calcMode === "m2" ? (
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>Área: {wNum.toFixed(2)}m × {hNum.toFixed(2)}m</span>
                <span className="font-bold text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-500/30">
                  {(area * qtyNum).toFixed(2)} m²
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                <span>Item Avulso: {avulsoQty || 1} un.</span>
                <span className="font-bold text-cyan-300">R$ {parseFloat(avulsoUnitPrice || "0").toFixed(2)}/un</span>
              </div>
            )}

            <div className="text-center py-2 bg-slate-950 rounded-xl border border-amber-500/30">
              <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-amber-400/80 block">
                PREVISÃO DE VALOR DO ITEM
              </span>
              <span className="font-mono font-black text-2xl md:text-3xl text-amber-300 tracking-tight drop-shadow-[0_0_12px_rgba(245,158,11,0.8)]">
                R$ {(calcMode === "m2" ? totalItemPrice : (parseFloat(avulsoUnitPrice || "0") * parseInt(avulsoQty || "1"))).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <button
              type="button"
              onClick={calcMode === "m2" ? handleAddBudgetItem : handleAddAvulsoItem}
              className="w-full py-2.5 bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-amber-900/40 cursor-pointer transition active:scale-95 uppercase tracking-wider"
            >
              <Plus className="h-4 w-4 stroke-[3]" />
              <span>Adicionar ao Orçamento</span>
            </button>
          </div>
        </section>

        {/* ----------------------------------------------------------------------- */}
        {/* COLUNA 3 (DIREITA): LISTA DETALHADA, SOMA TOTAL & BOTÕES PRINCIPAIS     */}
        {/* ----------------------------------------------------------------------- */}
        <section className="w-full lg:flex-1 lg:min-w-0 flex flex-col justify-between h-auto lg:h-full bg-slate-900/90 rounded-2xl border border-slate-800 p-3 shadow-md overflow-hidden">
          {/* Cabeçalho da Lista */}
          <div className="flex items-center justify-between pb-2 border-b border-slate-800 shrink-0">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-black text-white uppercase tracking-wider">Itens no Orçamento</h3>
              <span className="px-2 py-0.2 rounded-full bg-amber-500/20 text-amber-300 font-mono text-[11px] font-black">
                {budgetItems.length}
              </span>
            </div>
            {budgetItems.length > 0 && (
              <button
                type="button"
                onClick={() => setBudgetItems([])}
                className="text-[10px] text-rose-400 hover:underline cursor-pointer"
              >
                Limpar Todos
              </button>
            )}
          </div>

          {/* Lista de Itens com Rolagem Interna Limpa */}
          <div className="flex-1 min-h-[160px] lg:min-h-0 overflow-y-auto space-y-2 py-2 pr-1 custom-scrollbar">
            {budgetItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs font-mono p-4 text-center">
                <span>Nenhum item adicionado ainda.</span>
                <span className="text-[10px] text-slate-600 mt-1">
                  Calcule produtos ou digite itens avulsos ao lado.
                </span>
              </div>
            ) : (
              budgetItems.map((item, idx) => (
                <div
                  key={item.id}
                  className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 flex items-center justify-between gap-2.5 shadow-sm hover:border-amber-500/30 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 rounded bg-amber-500/15 text-amber-400 font-mono font-black text-[10px] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>

                    {item.dataUrl ? (
                      <img
                        src={item.dataUrl}
                        alt="Miniatura"
                        className="w-10 h-10 object-cover rounded-lg border border-slate-800 shrink-0 bg-slate-900"
                        title="Esboço"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-600 text-[8px] font-mono shrink-0">
                        Sem Foto
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <h4 className="text-xs font-black text-white truncate max-w-[170px] sm:max-w-[220px]">
                        {item.materialName}
                      </h4>
                      <p className="text-[10px] text-slate-400 font-mono truncate">
                        {item.isCustomText ? (
                          <>Qtd: {item.quantity} un. × R$ {item.unitPrice?.toFixed(2)}</>
                        ) : (
                          <>{item.width?.toFixed(2)}m × {item.height?.toFixed(2)}m ({item.area?.toFixed(2)}m²) | Qtd: {item.quantity} | Ilhós: {item.ilhoses} | Est.: {item.estrutura}</>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-xs font-mono font-black text-emerald-400">
                      R$ {item.itemTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveBudgetItem(item.id)}
                      className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="Remover item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Seção Inferior Fixa: Soma Total e Botões de Ação */}
          <div className="pt-2.5 border-t border-slate-800 space-y-2 shrink-0">
            {/* Display de Soma Total */}
            <div className="flex items-center justify-between px-3 py-2 bg-slate-950 rounded-xl border border-amber-500/40 shadow-inner">
              <span className="text-xs font-mono font-bold text-slate-400 uppercase">Soma Total do Orçamento</span>
              <span className="text-lg md:text-xl font-mono font-black text-amber-300 drop-shadow-[0_0_8px_rgba(245,158,11,0.6)]">
                R$ {grandTotal.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
              </span>
            </div>

            {/* Botões Lado a Lado: Baixar PDF e Enviar para Venda */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={budgetItems.length === 0}
                className="py-2.5 bg-slate-800 hover:bg-slate-750 disabled:opacity-40 disabled:cursor-not-allowed text-cyan-300 font-extrabold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-slate-700 shadow-md cursor-pointer transition active:scale-95 uppercase tracking-wide"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Baixar PDF</span>
              </button>

              <button
                type="button"
                onClick={handleSendToSale}
                disabled={budgetItems.length === 0}
                className="py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/50 cursor-pointer transition active:scale-95 uppercase tracking-wide"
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
    </div>
  );
}
