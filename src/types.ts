export interface DailyBusinessHours {
  isOpen: boolean;
  openTime: string;
  closeTime: string;
}

export interface BusinessHours {
  monday: DailyBusinessHours;
  tuesday: DailyBusinessHours;
  wednesday: DailyBusinessHours;
  thursday: DailyBusinessHours;
  friday: DailyBusinessHours;
  saturday: DailyBusinessHours;
  sunday: DailyBusinessHours;
}

export type DailyAutoBackupMode = "auto_save_and_download" | "local_only" | "notify_only";

export interface DailyAutoBackupMeta {
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO string
  fileName: string;
  sizeBytes: number;
  mode: DailyAutoBackupMode | "manual";
  salesCount: number;
  clientsCount: number;
  productsCount: number;
  expensesCount: number;
  downloaded: boolean;
}

export interface DailyLocalBackupSnapshot extends DailyAutoBackupMeta {
  id: string;
  jsonContent: string;
}

export interface CompanyProfile {
  company_id?: string;
  tradingName: string;
  phone: string;
  cep: string;
  address: string;
  number: string;
  neighborhood: string;
  city: string;
  state: string;
  cnpjCpf: string;
  logo: string | null;
  pixKey?: string;
  goalsReminderEnabled?: boolean;
  goalsReminderTime?: string;
  openingTime?: string; // HH:MM format
  closingTime?: string; // HH:MM format
  autoCloseRegisterEnabled?: boolean;
  autoBackupDownloadEnabled?: boolean;
  dailyAutoBackupEnabled?: boolean;
  dailyAutoBackupMode?: DailyAutoBackupMode;
  dailyAutoBackupTime?: string; // HH:MM format
  dailyAutoBackupUseClosingTime?: boolean;
  businessHours?: BusinessHours;
  cashClosingReminderEnabled?: boolean;
  cashClosingReminderTime?: string; // HH:MM format
  cashClosingReminderMessage?: string;
  overduePickupAlertEnabled?: boolean;
  overduePickupAlertMessage?: string;
  todayDeliveryAlertEnabled?: boolean;
  todayDeliveryAlertMessage?: string;
  overdueBillsAlertEnabled?: boolean;
  overdueBillsAlertMessage?: string;
  subscriptionStatus?: "trial" | "active" | "expired" | "blocked" | "past_due" | "lifetime" | "vitalicio" | string | null;
  subscription_status?: string | null;
  trialEndsAt?: string | null;
  trial_ends_at?: string | null;
  paidUntil?: string | null;
  paid_until?: string | null;
  lastPaymentId?: string | null;
  last_payment_id?: string | null;
  autoRenew?: boolean;
  auto_renew?: boolean;
  mpPreapprovalId?: string | null;
  mp_preapproval_id?: string | null;
  isLifetime?: boolean;
  is_lifetime?: boolean;
  printerFormat?: PrinterFormat;
  enableGrafica?: boolean;
  enable_grafica?: boolean;
  enablePapelaria?: boolean;
  enable_papelaria?: boolean;
  enableCelular?: boolean;
  enable_celular?: boolean;
  customPdvColors?: CustomPdvGradient[];
  celularQuickShortcuts?: CelularQuickShortcut[];
}

export interface CelularQuickShortcut {
  id: string;
  label: string;
  desc: string;
  unitCost: number;
  unitValue: number;
  productId?: string;
}

export interface CustomPdvGradient {
  id: string;
  name?: string;
  color1: string;
  color2: string;
  value: string;
}

export type PrinterFormat = "a4" | "thermal_80mm" | "thermal_58mm";

export interface ProductSaleItem {
  id: string;
  productId?: string;
  description: string;
  quantity: number;
  unitValue: number;
  totalValue: number;
  unitCost?: number;
}

export interface CostItem {
  id: string;
  description: string;
  value: number;
}

export interface SalePayment {
  id: string;
  amount: number;
  date: string; // ISO string
  method: 'dinheiro' | 'débito' | 'crédito' | 'cartão' | 'pix';
  recordedBy?: string; // nome do operador que recebeu
  recordedRole?: 'atendente' | 'administrador';
}

export interface SaleAuditEntry {
  action: 'criacao' | 'edicao' | 'venda_rapida' | 'venda_balcao' | 'pagamento' | 'entrega_material' | 'exclusao' | 'autorizacao_orcamento';
  timestamp: string;
  userId?: string;
  userName?: string;
  userRole?: 'atendente' | 'administrador';
  details?: string;
}

export interface DeletionAuditRecord {
  id: string;
  deletedAt: string; // ISO string
  itemType: "venda" | "orcamento" | "despesa" | "cliente" | "produto";
  itemId: string;
  itemTitle: string;
  clientName?: string;
  clientPhone?: string;
  totalValue?: number;
  paidValue?: number;
  paymentMethod?: string;
  productsSummary?: string;
  details?: string;
  deletedByUserId: string;
  deletedByName: string;
  deletedByUsername: string;
  deletedByRole: "administrador" | "atendente";
  reason?: string;
}

export interface Sale {
  id: string;
  clientName: string;
  clientPhone: string;
  items: ProductSaleItem[];
  useMotoboy: boolean;
  motoboyCost: number;
  deliveryAddress?: string;
  discount: number;
  downPayment: number; // "sinal"
  operationCost: number; // "gasto dessa venda"
  extraCost?: number; // custo extra / gasto adicional interno (não altera valor cobrado do cliente)
  extraCostReason?: string; // motivo opcional do custo extra
  costItems?: CostItem[]; // detalhamento de gastos mais preciso
  totalValue: number; // final total calculated automatically
  balanceDue: number; // remaining value to be paid (totalValue - downPayment)
  netProfit: number; // totalValue - operationCost
  clientImage: string | null; // base64 representation of pasted/uploaded image
  date: string;
  isBudget?: boolean;
  paymentMethod?: 'dinheiro' | 'débito' | 'crédito' | 'cartão' | 'pix';
  orderDate?: string; // data do pedido
  deliveryDate?: string; // data de entrega
  deliveryReason?: string; // motivo de reagendamento / observação da entrega
  payments?: SalePayment[]; // precise payment history logs for cash flow
  materialEntregue?: boolean; // indica se o material já foi entregue/retirado pelo cliente
  sellerId?: string; // ID de quem efetuou o lançamento
  sellerName?: string; // Nome do operador (atendente ou admin)
  sellerRole?: 'atendente' | 'administrador'; // Papel de quem vendeu
  deliveredBy?: string; // Nome de quem entregou o material
  deliveredAt?: string; // Data/hora da entrega
  deliveredRole?: 'atendente' | 'administrador'; // Papel de quem entregou
  auditLog?: SaleAuditEntry[]; // Histórico detalhado de ações e alterações
  orderNumber?: number; // Número sequencial universal formatado (ex: 1, 2, ..., 668)
  amountReceived?: number; // Valor recebido em dinheiro/balcão para cálculo de troco
  changeAmount?: number; // Valor do troco devolvido ao cliente
  celularOsData?: CelularOsData; // Metadados técnicos exclusivos de Ordem de Serviço (Assistência Celular)
  segmento?: BusinessSegment;
  segment?: BusinessSegment;
}

export interface CelularOsData {
  isCelularOs: true;
  deviceModel: string;
  deviceImei?: string;
  hasInvoice: "Sim" | "Não";
  underWarranty: "Sim" | "Não";
  serviceWarranty?: string;
  numericPassword?: string;
  patternPoints?: number[]; // Pontos 1..9 do padrão de desbloqueio
  physicalChecklist?: string[]; // Ex: Arranhado, Trincado, Desligado, Sem Bateria, Sem Chip, Sem Cartão
  physicalOther?: string;
  reportedDefect?: string;
}

export function isCelularOsSale(sale?: Sale | null): boolean {
  if (!sale) return false;
  return Boolean(
    sale.celularOsData?.isCelularOs ||
      String(sale.id || "").toLowerCase().startsWith("cel-")
  );
}

/**
 * Retorna o número sequencial numérico de uma venda ou orçamento.
 * Se a venda já tiver orderNumber definido, utiliza-o.
 * Caso contrário, calcula pela ordem cronológica de criação.
 */
export function getSaleSequenceNumber(sale: Sale, allSales?: Sale[]): number {
  if (sale.orderNumber && typeof sale.orderNumber === "number" && sale.orderNumber > 0) {
    return sale.orderNumber;
  }
  const anySale = sale as any;
  if (anySale.order_number) {
    const parsed = parseInt(String(anySale.order_number), 10);
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }

  // Tenta extrair número num ID curto caso seja numérico
  const rawId = String(sale.id || "");
  const numMatches = rawId.match(/^V?-?(\d{1,6})$/i);
  if (numMatches && numMatches[1]) {
    const extracted = parseInt(numMatches[1], 10);
    if (!isNaN(extracted) && extracted > 0) return extracted;
  }

  if (!allSales || allSales.length === 0) {
    return 1;
  }

  // Ordena cronologicamente por data de criação / data da venda
  const sorted = [...allSales].sort((a, b) => {
    const timeA = new Date(a.date || a.orderDate || (a as any).created_at || 0).getTime() || 0;
    const timeB = new Date(b.date || b.orderDate || (b as any).created_at || 0).getTime() || 0;
    if (timeA !== timeB) return timeA - timeB;
    return String(a.id).localeCompare(String(b.id));
  });

  const idx = sorted.findIndex(s => s.id === sale.id);
  return idx >= 0 ? idx + 1 : 1;
}

/**
 * Retorna o número da nota formatado com 5 dígitos (ex: #00001, #00034, #00668)
 */
export function formatSaleReceiptNumber(sale: Sale, allSales?: Sale[]): string {
  const num = getSaleSequenceNumber(sale, allSales);
  return `#${String(num).padStart(5, "0")}`;
}

/**
 * Verifica se um termo de busca bate com o número sequencial da venda (ex: "34", "00034", "#00034")
 */
export function matchSaleReceiptNumber(sale: Sale, searchTerm: string, allSales?: Sale[]): boolean {
  if (!searchTerm || !searchTerm.trim()) return false;
  const cleanTerm = searchTerm.trim().replace(/^#/, "");
  if (!cleanTerm) return false;

  const seqNum = getSaleSequenceNumber(sale, allSales);
  const formatted5 = String(seqNum).padStart(5, "0"); // "00034"
  const formattedWithHash = `#${formatted5}`; // "#00034"
  const rawStr = String(seqNum); // "34"

  if (formattedWithHash.toLowerCase() === searchTerm.trim().toLowerCase()) return true;
  if (formatted5 === cleanTerm) return true;
  if (rawStr === cleanTerm) return true;
  if (formatted5.includes(cleanTerm)) return true;

  return false;
}

export interface DashboardStats {
  totalSalesValue: number;
  totalRevenuePaid: number;
  totalPending: number;
  totalDiscount: number;
  totalMotoboy: number;
  totalOperationCost: number;
  totalNetProfit: number;
}

export interface ExpenseItemDetail {
  produto: string;
  qtd: number;
  valor: number;
}

export interface Expense {
  id: string;
  description: string;
  value: number;
  date: string; // ISO string or YYYY-MM-DD
  category: string;
  paymentMethod?: 'dinheiro' | 'cartão' | 'pix';
  comprovanteUrl?: string;
  receiptImage?: string;
  tipo_gasto?: 'operacional_comprovante' | 'custo_venda' | string;
  itens_detalhados?: ExpenseItemDetail[];
  segmento?: ExpenseSegment;
  segment?: ExpenseSegment;
}

export interface User {
  id: string;
  name: string;
  username: string;
  email?: string;
  password?: string;
  owner_id?: string;
  company_id?: string;
  role?: "motoboy" | "atendente" | "administrador" | "master" | string;
  cargo?: string;
  created_at?: string;
  data_expiracao?: string;
  status_assinatura?: string;
  status?: string;
  status_sistema?: string;
  auto_renew?: boolean;
  mp_preapproval_id?: string | null;
  is_admin?: boolean;
  permissions?: string[];
}

export interface CatalogProduct {
  id: string;
  description: string;
  costPrice: number;
  salePrice: number;
  profit: number; // salePrice - costPrice
  minStock: number;
  currentStock: number;
  status?: string;
  is_draft?: boolean;
  category?: string;
  categoria?: string;
  barcode?: string;
  codigo_barras?: string;
  unit?: string;
  unidade?: string;
  pdvColor?: string;
  segmento?: BusinessSegment;
  segment?: BusinessSegment;
}

export type BusinessSegment = "Gráfica" | "Papelaria" | "Celular";
export type ExpenseSegment = BusinessSegment | "Geral";

export function normalizeBusinessSegment(val: unknown): BusinessSegment | null {
  const clean = String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!clean) return null;
  if (clean === "grafica" || clean === "grafico" || clean.includes("grafica") || clean.includes("grafico")) return "Gráfica";
  if (clean === "papelaria" || clean.includes("papelaria") || clean.includes("balcao")) return "Papelaria";
  if (clean === "celular" || clean.includes("celular") || clean.includes("assistencia") || clean === "os") return "Celular";
  return null;
}

export function normalizeExpenseSegment(val: unknown): ExpenseSegment | null {
  const clean = String(val || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (!clean) return null;
  if (clean === "geral" || clean === "fixa" || clean === "loja") return "Geral";
  return normalizeBusinessSegment(val);
}

export function inferSaleSegment(sale?: Sale | null): BusinessSegment {
  if (!sale) return "Gráfica";
  const anySale = sale as any;
  const explicit = normalizeBusinessSegment(
    sale.segmento ?? sale.segment ?? anySale.modulo ?? anySale.module
  );
  if (explicit) return explicit;
  if (isCelularOsSale(sale)) return "Celular";
  const idLower = String(sale.id || "").toLowerCase();
  if (idLower.startsWith("pap-")) return "Papelaria";
  if (
    Array.isArray(sale.auditLog) &&
    sale.auditLog.some((a) => String(a?.details || "").toLowerCase().includes("papelaria"))
  ) {
    return "Papelaria";
  }
  return "Gráfica";
}

export function inferProductSegment(product?: CatalogProduct | null, metaSegment?: unknown): BusinessSegment {
  if (!product) return "Gráfica";
  const anyProd = product as any;
  const explicit = normalizeBusinessSegment(
    product.segmento ?? product.segment ?? anyProd.modulo ?? metaSegment
  );
  if (explicit) return explicit;
  if (product.pdvColor || anyProd.pdv_color || product.barcode || product.codigo_barras) {
    return "Papelaria";
  }
  return "Gráfica";
}

export function inferExpenseSegment(expense?: Expense | null, cachedSegment?: unknown): ExpenseSegment {
  if (!expense) return "Geral";
  const anyExp = expense as any;
  const explicit = normalizeExpenseSegment(
    expense.segmento ?? expense.segment ?? anyExp.modulo ?? cachedSegment
  );
  if (explicit) return explicit;
  return "Geral";
}

export type BusinessModuleId = "grafica" | "papelaria" | "celular";
export type SaleTabId = "sale" | "papelaria" | "celular";

export function resolveCompanyModules(profile?: CompanyProfile | null): {
  grafica: boolean;
  papelaria: boolean;
  celular: boolean;
  activeCount: number;
  activeModules: BusinessModuleId[];
  defaultSaleTab: SaleTabId;
} {
  const rawGrafica = profile?.enableGrafica ?? profile?.enable_grafica;
  let grafica = rawGrafica !== undefined && rawGrafica !== null ? Boolean(rawGrafica) : true;
  const papelaria = Boolean(profile?.enablePapelaria ?? profile?.enable_papelaria ?? false);
  const celular = Boolean(profile?.enableCelular ?? profile?.enable_celular ?? false);

  // Guard: at least 1 module must always remain active
  if (!grafica && !papelaria && !celular) {
    grafica = true;
  }

  const activeModules: BusinessModuleId[] = [];
  if (grafica) activeModules.push("grafica");
  if (papelaria) activeModules.push("papelaria");
  if (celular) activeModules.push("celular");

  const defaultSaleTab: SaleTabId = grafica
    ? "sale"
    : papelaria
      ? "papelaria"
      : "celular";

  return {
    grafica,
    papelaria,
    celular,
    activeCount: activeModules.length,
    activeModules,
    defaultSaleTab,
  };
}

export const getSaleOrderDate = (sale: Sale): string => {
  if (!sale) return "";
  const anySale = sale as any;
  if (sale.date) return sale.date;
  if (sale.orderDate) return sale.orderDate;
  if (anySale.data_quitacao) return String(anySale.data_quitacao);
  if (anySale.data_pagamento) return String(anySale.data_pagamento);
  if (anySale.created_at) return String(anySale.created_at);
  if (sale.payments && sale.payments.length > 0) {
    return sale.payments[0].date;
  }
  return sale.deliveryDate || "";
};

export const getSaleEffectiveDateCandidates = (sale: Sale): string[] => {
  if (!sale) return [];
  const anySale = sale as any;
  const paymentDates = Array.isArray(sale.payments)
    ? sale.payments
        .map((p) => p?.date)
        .filter((d): d is string => typeof d === "string" && d.trim().length > 0)
    : [];
  const candidates: Array<string | undefined | null> = [
    sale.date,
    sale.orderDate,
    anySale.order_date,
    anySale.data_quitacao,
    anySale.data_pagamento,
    anySale.settled_at,
    anySale.created_at,
    sale.materialEntregue ? anySale.data_entrega : undefined,
    sale.materialEntregue ? (sale.deliveredAt || sale.deliveryDate) : undefined,
    ...paymentDates,
    !sale.date && !sale.orderDate && sale.materialEntregue ? sale.deliveryDate : undefined,
  ];
  return candidates
    .map((c) => (typeof c === "string" ? c.trim() : ""))
    .filter((c) => c.length > 0);
};

export const getSaleCostDate = (sale: Sale): string => {
  if (!sale) return "";
  const anySale = sale as any;
  if (sale.orderDate && String(sale.orderDate).trim()) return String(sale.orderDate).trim();
  if (anySale.order_date && String(anySale.order_date).trim()) return String(anySale.order_date).trim();
  if (sale.date && String(sale.date).trim()) return String(sale.date).trim();
  if (anySale.created_at && String(anySale.created_at).trim()) return String(anySale.created_at).trim();
  if (Array.isArray(sale.payments) && sale.payments.length > 0 && sale.payments[0]?.date) {
    return String(sale.payments[0].date).trim();
  }
  return sale.deliveryDate ? String(sale.deliveryDate).trim() : "";
};

export const doesSaleCostMatchPeriod = (
  sale: Sale,
  isDateInPeriod: (dateStr: string) => boolean
): boolean => {
  if (!sale || sale.isBudget) return false;
  const costDate = getSaleCostDate(sale);
  if (costDate && isDateInPeriod(costDate)) return true;
  if (!costDate) {
    return doesSaleMatchPeriod(sale, isDateInPeriod);
  }
  return false;
};

export const doesSaleMatchPeriod = (
  sale: Sale,
  isDateInPeriod: (dateStr: string) => boolean
): boolean => {
  if (!sale) return false;
  const candidates = getSaleEffectiveDateCandidates(sale);
  return candidates.some((dateStr) => isDateInPeriod(dateStr));
};

export const getSaleOperationCost = (sale: Sale): number => {
  if (!sale || sale.isBudget) return 0;
  const anySale = sale as any;
  const costItemsTotal = Array.isArray(sale.costItems) && sale.costItems.length > 0
    ? sale.costItems.reduce((sum, item: any) => sum + (Number(item?.value ?? item?.valor) || 0), 0)
    : 0;
  const directOperationCost = Number(
    sale.operationCost ??
    anySale.operation_cost ??
    anySale.gasto_operacional ??
    anySale.custo_operacional ??
    anySale.cost_total ??
    anySale.custo_total ??
    anySale.gastoOperacional ??
    anySale.custoOperacional ??
    0
  ) || 0;
  const itemsCostTotal = Array.isArray(sale.items) && sale.items.length > 0
    ? sale.items.reduce((sum, it: any) => {
        const unitC = Number(it?.unitCost ?? it?.unit_cost ?? it?.custo ?? it?.costPrice ?? it?.cost_price) || 0;
        const qty = Number(it?.quantity ?? it?.quantidade ?? it?.qty) || 1;
        return sum + unitC * qty;
      }, 0)
    : 0;
  const extraCostVal = Math.max(
    0,
    Number(
      sale.extraCost ??
      anySale.extra_cost ??
      anySale.custo_extra ??
      anySale.custoExtra ??
      0
    ) || 0
  );
  return Number(Math.max(costItemsTotal + extraCostVal, directOperationCost, itemsCostTotal + extraCostVal).toFixed(2));
};

export const getSaleBaseOperationCost = (sale: Sale): number => {
  if (!sale || sale.isBudget) return 0;
  const totalOp = getSaleOperationCost(sale);
  const anySale = sale as any;
  const extraCostVal = Math.max(
    0,
    Number(
      sale.extraCost ??
      anySale.extra_cost ??
      anySale.custo_extra ??
      anySale.custoExtra ??
      0
    ) || 0
  );
  return Number(Math.max(0, totalOp - extraCostVal).toFixed(2));
};

export const getSaleTotalCost = (sale: Sale): number => {
  if (!sale || sale.isBudget) return 0;
  const baseCost = getSaleOperationCost(sale);
  const anySale = sale as any;
  const motoboyCost = sale.useMotoboy ? (Number(sale.motoboyCost ?? anySale.motoboy_cost) || 0) : 0;
  return Number((baseCost + motoboyCost).toFixed(2));
};

export const getTodayBrasiliaYMD = (): string => {
  try {
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // fallback below
  }
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const parseLocalDateStr = (isoStr: string): string => {
  if (!isoStr) return "";
  const clean = String(isoStr).replace(/['"]/g, "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  if (
    clean.includes("T00:00:00") ||
    clean.includes(" 00:00:00") ||
    clean.includes("T03:00:00")
  ) {
    return clean.substring(0, 10);
  }
  const isUtcMidnight =
    (clean.endsWith("Z") || clean.includes("+00")) &&
    (clean.includes("T00:00:00") || clean.includes(" 00:00:00"));
  if (isUtcMidnight) {
    return clean.substring(0, 10);
  }
  const brMatch = clean.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (brMatch) {
    return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
  }
  try {
    const d = new Date(clean);
    if (isNaN(d.getTime())) return clean.substring(0, 10);
    const formatted = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  } catch {
    return clean.substring(0, 10);
  }
};

export const getSaleRevenueOnDate = (sale: Sale, targetDateStr: string): number => {
  if (!sale || sale.isBudget) return 0;
  let received = 0;
  const hasPaymentsArray = Array.isArray(sale.payments) && sale.payments.length > 0;
  if (hasPaymentsArray) {
    sale.payments!.forEach(payment => {
      if (payment && payment.date && parseLocalDateStr(payment.date) === targetDateStr) {
        received += (Number(payment.amount) || 0);
      }
    });
  } else if ((Number(sale.downPayment) || 0) > 0) {
    const costDate = getSaleCostDate(sale);
    const isCreatedOnDate = costDate
      ? parseLocalDateStr(costDate) === targetDateStr
      : getSaleEffectiveDateCandidates(sale).some((d) => parseLocalDateStr(d) === targetDateStr);
    if (isCreatedOnDate) {
      received = Number(sale.downPayment) || 0;
    }
  }
  return Number(received.toFixed(2));
};

export const calculateSaleRealProfitOnDate = (sale: Sale, targetDateStr: string): {
  receivedToday: number;
  proportionalCost: number;
  realProfitToday: number;
  totalSaleCost: number;
} => {
  if (!sale || sale.isBudget) {
    return { receivedToday: 0, proportionalCost: 0, realProfitToday: 0, totalSaleCost: 0 };
  }

  const receivedToday = getSaleRevenueOnDate(sale, targetDateStr);
  const totalSaleCost = getSaleTotalCost(sale);
  const costDateRaw = getSaleCostDate(sale);
  const costDateStr = costDateRaw ? parseLocalDateStr(costDateRaw) : "";
  const isCostOnTargetDate = costDateStr
    ? costDateStr === targetDateStr
    : receivedToday > 0;

  // Regime de Caixa Real: 100% do Custo Operacional é abatido integralmente no dia do fechamento/lançamento da venda,
  // sem ratear proporcionalmente pelo sinal. Recebimentos em dias posteriores entram como lucro sem re-cobrar o custo.
  const costToday = isCostOnTargetDate ? totalSaleCost : 0;

  if (receivedToday <= 0 && costToday <= 0) {
    return { receivedToday: 0, proportionalCost: 0, realProfitToday: 0, totalSaleCost };
  }

  const realProfitToday = Number((receivedToday - costToday).toFixed(2));
  return {
    receivedToday,
    proportionalCost: costToday,
    realProfitToday,
    totalSaleCost
  };
};

export interface CustomReminder {
  id: string;
  title: string;
  type: "date" | "weekly";
  date?: string; // YYYY-MM-DD
  dayOfWeek?: number; // 0-6
  time: string; // HH:MM
  isAllDay?: boolean;
  completed?: boolean;
  notified?: boolean;
}

export interface CashRegisterSession {
  id: string;
  status: "aberto" | "fechado";
  valorAbertura: number;
  valorFechamentoEsperado?: number;
  valorFechamentoReal?: number;
  dataAbertura: string;
  dataFechamento?: string;
  operador: string;
  observacoes?: string;
  historicoVendas?: any[];
}

export interface CashRegisterState {
  currentSession: CashRegisterSession | null;
  history: CashRegisterSession[];
}

export interface SupportFeedback {
  id: string;
  user_id: string;
  user_name: string;
  audio_url: string;
  message?: string;
  resposta_admin?: string;
  respondido_em?: string;
  created_at: string;
}

export interface SupportConfig {
  id: string;
  horario_inicio: string;
  horario_fim: string;
  mensagem_fechado: string;
  admin_avatar?: string;
  admin_name?: string;
  welcome_message?: string;
}

export function isQuickSaleClient(clientName?: string): boolean {
  if (!clientName) return true;
  const name = clientName.trim().toLowerCase();
  return (
    name === "" ||
    name === "venda rápida" ||
    name === "venda rapida" ||
    name === "balcão" ||
    name === "balcao" ||
    name === "venda balcão" ||
    name === "venda balcao" ||
    name === "venda papelaria" ||
    name === "balcão papelaria" ||
    name === "balcao papelaria" ||
    name === "consumidor" ||
    name === "cliente não identificado" ||
    name === "cliente nao identificado"
  );
}

export function isPendingRetiradaOrBaixa(sale: Sale): boolean {
  if (!sale || sale.isBudget) return false;
  const cname = String(sale.clientName || "").trim().toUpperCase();
  const sid = String(sale.id || "").trim().toLowerCase();
  if (cname === "CASH_REGISTER_SYNCED_STATE" || cname.startsWith("CASH_REGISTER") || sid.startsWith("cash_register_state")) {
    return false;
  }
  if (isQuickSaleClient(sale.clientName)) return false;

  const balanceDue = Number(sale.balanceDue) || 0;

  // 1. If balance is due (> 0), it MUST be in Retiradas to receive payment ("dar baixa")
  if (balanceDue > 0.001) {
    return true;
  }

  // 2. If balance is 0 or paid, it remains pending until material is delivered
  return !sale.materialEntregue;
}

export type ArtQueueStatus = "pendente" | "enviada" | "aprovada";

export interface ArtQueueItem {
  id: string;
  company_id: string;
  user_id?: string;
  cliente: string;
  servico: string;
  observacao?: string;
  horario_aviso: string;
  status: ArtQueueStatus;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export type LembreteRepeticao = "unico" | "diario";

export interface DbLembrete {
  id: string;
  company_id?: string;
  user_id?: string;
  owner_id?: string;
  titulo: string;
  data: string; // YYYY-MM-DD
  horario: string; // HH:MM
  repeticao: LembreteRepeticao;
  ativo: boolean;
  ultimo_disparo?: string | null;
  created_at?: string;
  updated_at?: string;
}
