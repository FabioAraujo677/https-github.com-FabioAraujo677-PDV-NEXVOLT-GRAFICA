import { normalizeBusinessSegment, type BusinessSegment, type Sale, type ProductSaleItem } from "../types";
import { sanitizeTextInput } from "./sanitize";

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

/**
 * Safely extracts an array of items from any object, whether stored under
 * items, itens, produtos, or products, handling JSON stringified values cleanly.
 */
export function safeExtractItemsArray(source: any): any[] {
  if (!source) return [];
  let rawList = source.items ?? source.itens ?? source.produtos ?? source.products ?? source;
  if (typeof rawList === "string") {
    const trimmed = rawList.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        const parsed = JSON.parse(trimmed);
        rawList = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        rawList = [];
      }
    } else {
      rawList = [];
    }
  }
  if (!Array.isArray(rawList)) {
    return [];
  }
  return rawList.filter(Boolean);
}

export function buildOrcamentoSaleTransfer(
  items: BudgetItem[],
  client: { name?: string; phone?: string },
  downPayment = 0
) {
  const safeItems = Array.isArray(items) ? items : safeExtractItemsArray(items);
  const total = safeItems.reduce((acc, curr) => acc + (Number(curr?.itemTotal) || 0), 0);
  const deposit = Math.max(0, Number(downPayment) || 0);

  const structuredItems = safeItems.map(item => ({
    description: item.materialName || (item.isCustomText ? "Item Avulso" : "Produto"),
    quantity: String(item.quantity || 1),
    unitValue: String(item.isCustomText ? (item.unitPrice || 0) : (Number(item.itemTotal || 0) / Math.max(1, Number(item.quantity) || 1))),
    totalValue: Number(item.itemTotal) || 0,
    unitCost: String(item.structureCost || 0)
  }));

  const images = safeItems
    .filter(item => Boolean(item.dataUrl))
    .map((item, idx) => ({
      id: `croqui_${idx}_${Date.now()}`,
      url: item.dataUrl as string
    }));

  const fullDescription = safeItems.length > 0
    ? safeItems
        .map(i => `${i.quantity || 1}x ${i.materialName || "Item"} (${i.width || 0}m x ${i.height || 0}m)`)
        .join(" • ")
    : "Orçamento de Serviços / Produtos";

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

export function convertSavedOrcamentoToSale(saved: SavedOrcamento | any): Sale {
  const rawList = safeExtractItemsArray(saved);
  const totalAmount = Number(saved?.totalAmount ?? saved?.total_amount ?? saved?.totalValue ?? 0) || 0;
  const downPayment = Math.max(0, Number(saved?.downPayment ?? saved?.down_payment ?? saved?.sinal ?? 0) || 0);

  const items: ProductSaleItem[] = rawList.length > 0
    ? rawList.map((it: any, idx: number) => {
        const qty = Math.max(1, Number(it?.quantity ?? it?.qtd ?? it?.quantidade) || 1);
        const total = Number(it?.itemTotal ?? it?.totalValue ?? it?.total ?? it?.valorTotal) || 0;
        const unitVal = it?.isCustomText
          ? (Number(it?.unitPrice ?? it?.unitValue ?? it?.valorUnitario) || 0)
          : (qty > 0 && total > 0 ? total / qty : total);
        const unitCost = Number(it?.structureCost ?? it?.unitCost ?? it?.cost ?? 0) || 0;
        const descParts = [
          it?.materialName || it?.description || it?.nome || it?.name || it?.servico || it?.produto || (it?.isCustomText ? "Item Avulso" : `Item #${idx + 1}`),
          it?.width && it?.height ? `(${it.width}m x ${it.height}m)` : "",
          it?.ilhoses ? `Ilhós: ${it.ilhoses}` : "",
          it?.estrutura ? `Estrutura: ${it.estrutura}` : ""
        ].filter(Boolean);

        return {
          id: it?.id || `orc_item_${idx}_${Date.now()}`,
          description: descParts.join(" • ") || "Produto / Serviço",
          quantity: qty,
          unitValue: Number(unitVal.toFixed(2)),
          totalValue: Number((total || (qty * unitVal)).toFixed(2)),
          unitCost: Number(unitCost.toFixed(2))
        };
      })
    : [{
        id: `orc_item_default_${Date.now()}`,
        description: saved?.notes || saved?.description || "Orçamento de Serviços / Produtos",
        quantity: 1,
        unitValue: totalAmount,
        totalValue: totalAmount,
        unitCost: 0
      }];

  const totalValue = totalAmount || items.reduce((acc, i) => acc + (i.totalValue || 0), 0);
  const operationCost = items.reduce((acc, i) => acc + ((i.unitCost || 0) * i.quantity), 0);
  const clampedDownPayment = Math.min(totalValue, downPayment);
  const balanceDue = Math.max(0, Number((totalValue - clampedDownPayment).toFixed(2)));
  const clientImage = (rawList.find((i: any) => Boolean(i?.dataUrl))?.dataUrl) || saved?.clientImage || null;
  const resolvedSegment: BusinessSegment =
    normalizeBusinessSegment(saved?.segmento ?? saved?.segment ?? saved?.origin) || "Gráfica";
  const nowIso = new Date().toISOString();

  return {
    id: String(saved?.id || `orc_${Date.now()}`),
    segmento: resolvedSegment,
    segment: resolvedSegment,
    clientName: sanitizeTextInput(String(saved?.clientName || saved?.client_name || "Cliente")),
    clientPhone: sanitizeTextInput(String(saved?.clientPhone || saved?.client_phone || "")),
    items: items.map((it) => ({
      ...it,
      description: sanitizeTextInput(it.description),
    })),
    useMotoboy: false,
    motoboyCost: 0,
    deliveryAddress: "",
    discount: 0,
    downPayment: clampedDownPayment,
    operationCost,
    totalValue,
    balanceDue,
    netProfit: totalValue - operationCost,
    clientImage,
    date: nowIso,
    isBudget: false,
    paymentMethod: "pix",
    orderDate: nowIso.split("T")[0],
    deliveryReason: sanitizeTextInput(String(saved?.notes || saved?.origin || "Orçamento Convertido")),
    payments:
      clampedDownPayment > 0
        ? [
            {
              id: `pay-${Date.now()}`,
              amount: clampedDownPayment,
              date: nowIso,
              method: "pix",
            },
          ]
        : [],
  };
}

export function convertSaleToSavedOrcamento(sale: Sale | any): SavedOrcamento {
  const rawList = safeExtractItemsArray(sale);
  const totalVal = Number(sale?.totalValue ?? sale?.total_amount ?? sale?.totalAmount ?? sale?.total ?? 0) || 0;
  const downPay = Number(sale?.downPayment ?? sale?.down_payment ?? sale?.sinal ?? 0) || 0;

  const items: BudgetItem[] = rawList.length > 0
    ? rawList.map((it: any, idx: number) => {
        const desc = it?.description || it?.materialName || it?.nome || it?.name || it?.servico || it?.produto || `Item #${idx + 1}`;
        const qty = Math.max(1, Number(it?.quantity ?? it?.qtd ?? it?.quantidade) || 1);
        const unitVal = Number(it?.unitValue ?? it?.unitPrice ?? it?.precoUnitario ?? it?.valorUnitario) || (totalVal > 0 ? totalVal / qty : 0);
        const tot = Number(it?.totalValue ?? it?.total ?? it?.itemTotal ?? it?.valorTotal) || (qty * unitVal);
        const unitCost = Number(it?.unitCost ?? it?.structureCost ?? it?.cost ?? 0) || 0;

        return {
          id: it?.id || `item_${idx}_${Date.now()}`,
          materialId: it?.materialId || `mat_${idx}`,
          materialName: String(desc),
          width: Number(it?.width) || 0,
          height: Number(it?.height) || 0,
          area: Number(it?.area) || 0,
          ilhoses: it?.ilhoses || "",
          estrutura: it?.estrutura || "",
          structureCost: unitCost,
          quantity: qty,
          unitPrice: unitVal,
          itemTotal: tot,
          dataUrl: it?.dataUrl || sale?.clientImage || undefined
        };
      })
    : [{
        id: `default_${Date.now()}`,
        materialId: "mat_default",
        materialName: sale?.serviceDescription || sale?.description || sale?.notes || "Serviço / Produto Gráfico",
        width: 0,
        height: 0,
        area: 0,
        ilhoses: "",
        estrutura: "",
        structureCost: 0,
        quantity: 1,
        unitPrice: totalVal,
        itemTotal: totalVal,
        dataUrl: sale?.clientImage || undefined
      }];

  return {
    id: String(sale?.id || `orc_${Date.now()}`),
    clientName: String(sale?.clientName || sale?.client_name || "Cliente"),
    clientPhone: sale?.clientPhone || sale?.client_phone || "",
    notes: sale?.deliveryReason || sale?.notes || "",
    origin: (sale as any)?.origin || "Nova Venda",
    createdAt: sale?.date || sale?.created_at || sale?.createdAt || new Date().toISOString(),
    items,
    totalAmount: totalVal,
    downPayment: downPay
  };
}
