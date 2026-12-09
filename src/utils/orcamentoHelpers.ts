import type { Sale, ProductSaleItem } from "../types";

export interface BudgetItem {
  id: string;
  materialId: string;
  materialName: string;
  width: number;
  height: number;
  area: number;
  ilhoses: string;
  estrutura: string;
  structureCost: number;
  quantity: number;
  unitPrice?: number;
  itemTotal: number;
  isCustomText?: boolean;
  dataUrl?: string;
  origin?: string;
}

export interface SavedOrcamento {
  id: string;
  clientName: string;
  clientPhone?: string;
  notes?: string;
  origin?: string;
  createdAt: string;
  items: BudgetItem[];
  totalAmount: number;
  cardTotal?: number;
  installments?: number;
  downPayment?: number;
}

export function buildOrcamentoSaleTransfer(
  items: BudgetItem[],
  client: { name?: string; phone?: string },
  downPayment = 0
) {
  const total = items.reduce((acc, curr) => acc + (curr.itemTotal || 0), 0);
  const deposit = Math.max(0, Number(downPayment) || 0);

  const structuredItems = items.map(item => ({
    description: item.materialName || (item.isCustomText ? "Item Avulso" : "Produto"),
    quantity: String(item.quantity || 1),
    unitValue: String(item.isCustomText ? (item.unitPrice || 0) : (item.itemTotal / Math.max(1, item.quantity))),
    totalValue: item.itemTotal,
    unitCost: String(item.structureCost || 0)
  }));

  const images = items
    .filter(item => Boolean(item.dataUrl))
    .map((item, idx) => ({
      id: `croqui_${idx}_${Date.now()}`,
      url: item.dataUrl as string
    }));

  const fullDescription = items
    .map(i => `${i.quantity}x ${i.materialName || "Item"} (${i.width || 0}m x ${i.height || 0}m)`)
    .join(" • ");

  return {
    total,
    deposit,
    fullDescription,
    structuredData: {
      clientName: client.name || "",
      clientPhone: client.phone || "",
      items: structuredItems,
      images,
      downPayment: deposit,
      remainingAmount: Math.max(0, total - deposit)
    }
  };
}

export function convertSavedOrcamentoToSale(saved: SavedOrcamento): Sale {
  const items: ProductSaleItem[] = (saved.items || []).map((it, idx) => {
    const qty = Math.max(1, Number(it.quantity) || 1);
    const total = Number(it.itemTotal) || 0;
    const unitVal = it.isCustomText
      ? (Number(it.unitPrice) || 0)
      : (qty > 0 ? total / qty : total);
    const unitCost = Number(it.structureCost) || 0;
    const descParts = [
      it.materialName || (it.isCustomText ? "Item Avulso" : "Produto"),
      it.width && it.height ? `(${it.width}m x ${it.height}m)` : "",
      it.ilhoses ? `Ilhós: ${it.ilhoses}` : "",
      it.estrutura ? `Estrutura: ${it.estrutura}` : ""
    ].filter(Boolean);

    return {
      id: it.id || `orc_item_${idx}_${Date.now()}`,
      description: descParts.join(" • ") || "Produto / Serviço",
      quantity: qty,
      unitValue: Number(unitVal.toFixed(2)),
      totalValue: Number(total.toFixed(2)),
      unitCost: Number(unitCost.toFixed(2))
    };
  });

  const downPayment = Math.max(0, Number(saved.downPayment) || 0);
  const totalValue = Number(saved.totalAmount) || items.reduce((acc, i) => acc + (i.totalValue || 0), 0);
  const operationCost = items.reduce((acc, i) => acc + ((i.unitCost || 0) * i.quantity), 0);
  const balanceDue = Math.max(0, totalValue - downPayment);
  const clientImage = (saved.items && saved.items.find(i => Boolean(i.dataUrl))?.dataUrl) || null;

  return {
    id: saved.id,
    clientName: saved.clientName || "Cliente",
    clientPhone: saved.clientPhone || "",
    items,
    useMotoboy: false,
    motoboyCost: 0,
    deliveryAddress: "",
    discount: 0,
    downPayment,
    operationCost,
    totalValue,
    balanceDue,
    netProfit: totalValue - operationCost,
    clientImage,
    date: saved.createdAt || new Date().toISOString(),
    isBudget: true,
    paymentMethod: "pix",
    orderDate: saved.createdAt ? saved.createdAt.split("T")[0] : new Date().toISOString().split("T")[0],
    deliveryReason: saved.notes || saved.origin || "Orçamentos e Medidas"
  };
}

export function convertSaleToSavedOrcamento(sale: Sale): SavedOrcamento {
  const items: BudgetItem[] = (sale.items || []).map((it, idx) => ({
    id: it.id || `item_${idx}`,
    materialId: `mat_${idx}`,
    materialName: it.description || "Produto",
    width: 0,
    height: 0,
    area: 0,
    ilhoses: "",
    estrutura: "",
    structureCost: Number(it.unitCost) || 0,
    quantity: Number(it.quantity) || 1,
    unitPrice: Number(it.unitValue) || 0,
    itemTotal: Number(it.totalValue) || (Number(it.quantity || 1) * Number(it.unitValue || 0)),
    dataUrl: sale.clientImage || undefined
  }));

  return {
    id: sale.id,
    clientName: sale.clientName || "Cliente",
    clientPhone: sale.clientPhone || "",
    notes: sale.deliveryReason || "",
    origin: "Nova Venda",
    createdAt: sale.date || new Date().toISOString(),
    items,
    totalAmount: Number(sale.totalValue) || 0,
    downPayment: Number(sale.downPayment) || 0
  };
}
