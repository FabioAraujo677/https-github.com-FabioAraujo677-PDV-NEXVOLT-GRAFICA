import { jsPDF } from "jspdf";
import { CompanyProfile } from "../types";
import {
  drawCutDivider,
  drawModernCustomerBlock,
  drawModernReceiptFooter,
  drawModernReceiptHeader,
  measureModernCustomerBlockHeight,
  ReceiptViaLabel,
} from "./receiptPdfHelper";

export interface BudgetItem {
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
  unitCost?: number;
  itemTotal: number;
  isCustomText?: boolean;
  dataUrl?: string;
}

export interface SavedOrcamento {
  id: string;
  clientName: string;
  clientPhone?: string;
  notes?: string;
  origin?: "Nova Venda" | "Orçamentos e Medidas" | string;
  createdAt: string;
  items: BudgetItem[];
  totalAmount: number;
  cardTotal?: number;
  installments?: number;
  downPayment?: number;
}

export interface PdfHeaderConfig {
  companyName: string;
  phone: string;
  whatsapp: string;
  address: string;
  cnpj: string;
  validity: string;
}

export const ORCAMENTO_PDF_CONFIG_KEY = "NUCLEO_ORCAMENTO_PDF_HEADER_CONFIG";

export function formatBRLValue(val: number): string {
  return (Number.isFinite(val) ? val : 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function getOrcamentoPdfConfig(company?: CompanyProfile): PdfHeaderConfig {
  try {
    const saved = localStorage.getItem(ORCAMENTO_PDF_CONFIG_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object") return parsed as PdfHeaderConfig;
    }
  } catch {}

  const fullAddr = company
    ? [
        company.address,
        company.number,
        company.neighborhood,
        company.city && company.state ? `${company.city}/${company.state}` : company.city,
      ]
        .filter(Boolean)
        .join(", ")
    : "Av. Principal, 1000 - Centro";

  return {
    companyName: company?.tradingName || "GRÁFICA TOP PRINT",
    phone: company?.phone || "(11) 3333-4444",
    whatsapp: company?.phone || "(11) 99999-8888",
    address: fullAddr || "São Paulo - SP",
    cnpj: company?.cnpjCpf || "12.345.678/0001-90",
    validity: "15 dias",
  };
}

export function buildOrcamentoSaleTransfer(
  itemsToSend: BudgetItem[],
  clientInfo?: { name?: string; phone?: string },
  downPaymentValue = 0
) {
  const total = itemsToSend.reduce((acc, curr) => acc + curr.itemTotal, 0);
  const deposit = Math.max(0, Number(downPaymentValue) || 0);
  const remaining = Math.max(0, total - deposit);

  const descriptionLines = itemsToSend.map((item, idx) => {
    if (item.isCustomText) {
      return `${idx + 1}. ${item.materialName} - Qtd: ${item.quantity} un. x R$ ${item.unitPrice?.toFixed(2)} = R$ ${item.itemTotal.toFixed(2)}`;
    }
    return `${idx + 1}. ${item.materialName} - ${item.width?.toFixed(2)}m x ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)} m²) | Qtd: ${item.quantity} | Ilhós: ${item.ilhoses} | Estrutura: ${item.estrutura} ${item.estrutura === "Sim" ? `(R$ ${item.structureCost?.toFixed(2)})` : ""} - R$ ${item.itemTotal.toFixed(2)}`;
  });

  const depositNote =
    deposit > 0
      ? `\n\nSinal / Entrada: R$ ${deposit.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} | Restante a Pagar: R$ ${remaining.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
      : "";

  const fullDescription = `ORÇAMENTO CONSOLIDADO:\n` + descriptionLines.join("\n") + depositNote;

  const saleItems = itemsToSend.map((item) => {
    let desc = "";
    let unitVal = "0";

    if (item.isCustomText) {
      desc = item.materialName;
      unitVal = String(item.unitPrice || item.itemTotal / Math.max(1, item.quantity));
    } else {
      const dims = `${item.width?.toFixed(2)}m × ${item.height?.toFixed(2)}m (${item.area?.toFixed(2)}m²)`;
      const finishes: string[] = [];
      if (item.ilhoses === "Sim") finishes.push("C/ Ilhós");
      if (item.estrutura === "Sim") {
        finishes.push(`C/ Estrutura (+R$ ${item.structureCost?.toFixed(2)})`);
      }
      const finishStr = finishes.length > 0 ? ` [${finishes.join(" • ")}]` : "";
      desc = `${item.materialName} ${dims}${finishStr}`;
      unitVal = (item.itemTotal / Math.max(1, item.quantity)).toFixed(2);
    }

    return {
      description: desc,
      quantity: String(item.quantity || 1),
      unitValue: unitVal,
      totalValue: item.itemTotal,
      unitCost:
        item.unitCost !== undefined && Number.isFinite(Number(item.unitCost))
          ? String(item.unitCost)
          : "0",
    };
  });

  const saleImages: Array<{ id: string; url: string }> = [];
  itemsToSend.forEach((item, idx) => {
    if (item.dataUrl && item.dataUrl.trim().length > 0) {
      saleImages.push({
        id: `sketch-${item.id || idx}-${Date.now()}`,
        url: item.dataUrl,
      });
    }
  });

  return {
    total,
    deposit,
    remaining,
    fullDescription,
    structuredData: {
      clientName: clientInfo?.name || "",
      clientPhone: clientInfo?.phone || "",
      items: saleItems,
      images: saleImages,
      ...(deposit > 0 ? { downPayment: deposit, remainingAmount: remaining } : {}),
    },
  };
}

interface OrcamentoPreset {
  gapAfterHeader: number;
  gapAfterCustomer: number;
  tableHeaderH: number;
  gapAfterTable: number;
  customerCompact: boolean;
  payHeaderH: number;
  payRowH: number;
  payGap: number;
  footerH: number;
}

const ORCAMENTO_PRESETS: OrcamentoPreset[] = [
  {
    gapAfterHeader: 1.8,
    gapAfterCustomer: 2.0,
    tableHeaderH: 5.5,
    gapAfterTable: 2.2,
    customerCompact: false,
    payHeaderH: 3.6,
    payRowH: 5.2,
    payGap: 0.7,
    footerH: 20.5,
  },
  {
    gapAfterHeader: 1.3,
    gapAfterCustomer: 1.4,
    tableHeaderH: 4.8,
    gapAfterTable: 1.6,
    customerCompact: false,
    payHeaderH: 3.1,
    payRowH: 4.4,
    payGap: 0.55,
    footerH: 17.5,
  },
  {
    gapAfterHeader: 1.0,
    gapAfterCustomer: 1.1,
    tableHeaderH: 4.3,
    gapAfterTable: 1.2,
    customerCompact: true,
    payHeaderH: 2.8,
    payRowH: 3.8,
    payGap: 0.45,
    footerH: 15.2,
  },
];

export function downloadOrcamentoPdf(params: {
  items: BudgetItem[];
  clientName?: string;
  clientPhone?: string;
  cardTotal?: number;
  installments?: number;
  downPayment?: number;
  totalAmount?: number;
  company?: CompanyProfile;
  pdfConfig?: PdfHeaderConfig;
  addToast?: (msg: string, type?: "success" | "error" | "info") => void;
}) {
  const {
    items,
    clientName,
    clientPhone,
    cardTotal,
    installments = 1,
    downPayment = 0,
    totalAmount,
    company,
    pdfConfig: providedConfig,
    addToast,
  } = params;

  if (!items || items.length === 0) {
    addToast?.("Adicione pelo menos um item ao orçamento para baixar o PDF.", "error");
    return;
  }

  const pdfConfig = providedConfig || getOrcamentoPdfConfig(company);

  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const computedItemsTotal = items.reduce((acc, curr) => acc + curr.itemTotal, 0);
  const totalCash =
    totalAmount !== undefined && Number.isFinite(Number(totalAmount))
      ? Number(totalAmount)
      : computedItemsTotal;
  const deposit = Math.max(0, Number(downPayment) || 0);
  const remCash = Math.max(0, totalCash - deposit);

  const rawTypedCard = cardTotal !== undefined && cardTotal > 0 ? cardTotal : 0;
  const numInstallments = Math.max(1, installments || 1);
  const installmentVal = rawTypedCard > 0 ? rawTypedCard / numInstallments : 0;
  const hasCardSection = rawTypedCard > 0;
  const clientTitle = clientName || "Cliente Consumidor";
  const clientPhoneDisplay = clientPhone || "";

  // Merge pdfConfig with company profile so the CMYK header shows the latest configured company info
  const resolvedCompany: CompanyProfile = {
    ...(company || ({} as CompanyProfile)),
    tradingName: company?.tradingName || pdfConfig.companyName || "GRÁFICA TOP PRINT",
    phone: company?.phone || pdfConfig.whatsapp || pdfConfig.phone || "",
    cnpjCpf: company?.cnpjCpf || pdfConfig.cnpj || "",
    address: company?.address || pdfConfig.address || "",
  };

  const formattedDate = new Date().toLocaleDateString("pt-BR");
  const formattedDocId = Date.now().toString().slice(-6);
  const validityBadge = `VALIDADE: ${pdfConfig.validity || "15 dias"}`;

  const HALF_BUDGET_H = 142.0; // Top half: 3.5..145.5, Bottom half: 152.0..294.0
  const HEADER_H = 34.0;
  const hasAnyThumb = items.some((it) => Boolean(it.dataUrl));

  const computeBottomHeight = (p: OrcamentoPreset) => {
    const payRowsCount = 1 + (hasCardSection ? 1 : 0) + (deposit > 0 ? 1 : 0);
    const payBoxH = p.payHeaderH + payRowsCount * (p.payRowH + p.payGap) + 1.1;
    return payBoxH + 1.5 + p.footerH;
  };

  interface MeasuredOrcRow {
    item: BudgetItem;
    index: number;
    nameLines: string[];
    detailText: string;
    detailLine2?: string;
    rowH: number;
  }

  interface OrcLayoutPlan {
    preset: OrcamentoPreset;
    presetIdx: number;
    mode: "1col" | "2col";
    fontName: number;
    fontDetail: number;
    nameLineH: number;
    detailLineH: number;
    thumbW: number;
    thumbH: number;
    rows: MeasuredOrcRow[];
    totalTableH: number;
    bottomH: number;
  }

  const buildDetailStrings = (item: BudgetItem, compactMode: boolean): { line1: string; line2?: string } => {
    if (item.isCustomText) {
      return { line1: "Produto / Serviço do Pedido" };
    }
    const dims = `${(item.width || 0).toFixed(2)}m x ${(item.height || 0).toFixed(2)}m (${(item.area || 0).toFixed(2)} m²)`;
    const finishes: string[] = [];
    if (item.ilhoses === "Sim") finishes.push("C/ Ilhós");
    if (item.estrutura === "Sim") finishes.push(`C/ Estrut. (+R$ ${(item.structureCost || 0).toFixed(2)})`);
    const finishStr = finishes.length > 0 ? finishes.join(" • ") : "Sem acabamento adicional";

    if (compactMode) {
      return { line1: `${dims} | ${finishStr}` };
    }
    return {
      line1: `Dimensões: ${dims}`,
      line2: finishes.length > 0 ? `Acabamentos: ${finishes.join(" • ")}` : "Sem acabamento adicional",
    };
  };

  const measureSingleCol = (cfg: {
    fontName: number;
    fontDetail: number;
    nameLineH: number;
    detailLineH: number;
    thumbW: number;
    thumbH: number;
    minRowH: number;
    compactDetails: boolean;
  }): { rows: MeasuredOrcRow[]; totalH: number } => {
    const descColW = hasAnyThumb ? 82 : 102;
    let totalH = 0;

    const rows = items.map((item, index) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(cfg.fontName);
      const rawNameLines = (doc.splitTextToSize(String(item.materialName || "Item"), descColW) as string[]).filter(
        Boolean
      );
      const nameLines = (rawNameLines.length > 0 ? rawNameLines : ["Item"]).slice(0, 2);
      const { line1, line2 } = buildDetailStrings(item, cfg.compactDetails);

      const textBlockH =
        nameLines.length * cfg.nameLineH +
        cfg.detailLineH +
        (line2 ? cfg.detailLineH : 0) +
        2.2;
      const thumbNeed = item.dataUrl ? cfg.thumbH + 1.8 : 0;
      const rowH = Math.max(cfg.minRowH, textBlockH, thumbNeed);
      totalH += rowH;
      return {
        item,
        index,
        nameLines,
        detailText: line1,
        detailLine2: line2,
        rowH,
      };
    });

    return { rows, totalH };
  };

  const measureTwoCol = (cfg: {
    fontName: number;
    fontDetail: number;
    nameLineH: number;
    detailLineH: number;
    minRowH: number;
  }): { rows: MeasuredOrcRow[]; totalH: number } => {
    const colW = 52;
    const rows = items.map((item, index) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(cfg.fontName);
      const rawNameLines = (doc.splitTextToSize(String(item.materialName || "Item"), colW) as string[]).filter(
        Boolean
      );
      const nameLines = (rawNameLines.length > 0 ? rawNameLines : ["Item"]).slice(0, 1);
      const { line1 } = buildDetailStrings(item, true);
      const rowH = Math.max(cfg.minRowH, cfg.nameLineH + cfg.detailLineH + 1.3);
      return {
        item,
        index,
        nameLines,
        detailText: line1,
        rowH,
      };
    });

    const halfCount = Math.ceil(rows.length / 2);
    let totalH = 0;
    for (let i = 0; i < halfCount; i++) {
      totalH += Math.max(rows[i]?.rowH || 0, rows[i + halfCount]?.rowH || 0);
    }
    return { rows, totalH };
  };

  let chosenPlan: OrcLayoutPlan | null = null;

  const candidates = [
    {
      presetIdx: 0,
      fontName: 7.8,
      fontDetail: 6.7,
      nameLineH: 3.3,
      detailLineH: 2.9,
      thumbW: 15.0,
      thumbH: 11.0,
      minRowH: hasAnyThumb ? 12.8 : 9.6,
      compactDetails: false,
    },
    {
      presetIdx: 0,
      fontName: 7.1,
      fontDetail: 6.1,
      nameLineH: 3.0,
      detailLineH: 2.6,
      thumbW: 12.2,
      thumbH: 9.0,
      minRowH: hasAnyThumb ? 10.6 : 8.2,
      compactDetails: false,
    },
    {
      presetIdx: 1,
      fontName: 6.6,
      fontDetail: 5.7,
      nameLineH: 2.75,
      detailLineH: 2.4,
      thumbW: 10.0,
      thumbH: 7.4,
      minRowH: hasAnyThumb ? 8.8 : 6.8,
      compactDetails: true,
    },
    {
      presetIdx: 1,
      fontName: 6.0,
      fontDetail: 5.2,
      nameLineH: 2.5,
      detailLineH: 2.15,
      thumbW: 8.2,
      thumbH: 6.0,
      minRowH: hasAnyThumb ? 7.2 : 5.6,
      compactDetails: true,
    },
    {
      presetIdx: 2,
      fontName: 5.5,
      fontDetail: 4.8,
      nameLineH: 2.3,
      detailLineH: 1.95,
      thumbW: 6.4,
      thumbH: 4.8,
      minRowH: hasAnyThumb ? 5.8 : 4.8,
      compactDetails: true,
    },
    {
      presetIdx: 2,
      fontName: 4.9,
      fontDetail: 4.3,
      nameLineH: 2.05,
      detailLineH: 1.75,
      thumbW: 5.2,
      thumbH: 3.9,
      minRowH: 4.4,
      compactDetails: true,
    },
  ];

  for (const cfg of candidates) {
    const preset = ORCAMENTO_PRESETS[cfg.presetIdx];
    const cust = measureModernCustomerBlockHeight(doc, {
      isDelivery: false,
      compact: preset.customerCompact,
    });
    const bottomH = computeBottomHeight(preset);
    const fixedH =
      HEADER_H +
      preset.gapAfterHeader +
      cust.totalH +
      preset.gapAfterCustomer +
      preset.tableHeaderH +
      preset.gapAfterTable +
      bottomH;
    const availTableH = HALF_BUDGET_H - fixedH;

    const measured = measureSingleCol(cfg);
    if (measured.totalH <= availTableH) {
      chosenPlan = {
        preset,
        presetIdx: cfg.presetIdx,
        mode: "1col",
        fontName: cfg.fontName,
        fontDetail: cfg.fontDetail,
        nameLineH: cfg.nameLineH,
        detailLineH: cfg.detailLineH,
        thumbW: cfg.thumbW,
        thumbH: cfg.thumbH,
        rows: measured.rows,
        totalTableH: measured.totalH,
        bottomH,
      };
      break;
    }
  }

  // Fallback for huge quotes (15-40+ items): 2-column compact grid fitting cleanly inside 1 A4 page
  if (!chosenPlan) {
    const preset = ORCAMENTO_PRESETS[2];
    const cust = measureModernCustomerBlockHeight(doc, {
      isDelivery: false,
      compact: true,
    });
    const bottomH = computeBottomHeight(preset);
    const fixedH =
      HEADER_H +
      preset.gapAfterHeader +
      cust.totalH +
      preset.gapAfterCustomer +
      preset.tableHeaderH +
      preset.gapAfterTable +
      bottomH;
    const availTableH = Math.max(20, HALF_BUDGET_H - fixedH);

    const twoColSizes = [
      { fontName: 5.3, fontDetail: 4.5, nameLineH: 2.2, detailLineH: 1.8, minRowH: 4.9 },
      { fontName: 4.7, fontDetail: 4.0, nameLineH: 1.95, detailLineH: 1.6, minRowH: 4.2 },
      { fontName: 4.1, fontDetail: 3.6, nameLineH: 1.75, detailLineH: 1.45, minRowH: 3.7 },
    ];

    for (const cfg of twoColSizes) {
      const measured = measureTwoCol(cfg);
      if (measured.totalH <= availTableH || cfg === twoColSizes[twoColSizes.length - 1]) {
        chosenPlan = {
          preset,
          presetIdx: 2,
          mode: "2col",
          fontName: cfg.fontName,
          fontDetail: cfg.fontDetail,
          nameLineH: cfg.nameLineH,
          detailLineH: cfg.detailLineH,
          thumbW: 0,
          thumbH: 0,
          rows: measured.rows,
          totalTableH: Math.min(measured.totalH, availTableH),
          bottomH,
        };
        break;
      }
    }
  }

  const plan = chosenPlan!;

  const drawTableHeaderBar = (barY: number) => {
    const h = plan.preset.tableHeaderH;
    const textY = barY + h * 0.68;
    doc.setFillColor(15, 23, 42);

    if (plan.mode === "1col") {
      doc.rect(10, barY, 190, h, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(plan.presetIdx === 0 ? 7.0 : 6.2);
      doc.setTextColor(255, 255, 255);
      doc.text("#", 12.5, textY);
      if (hasAnyThumb) {
        doc.text("CROQUI", 19, textY);
        doc.text("DESCRIÇÃO DO PRODUTO / SERVIÇO", 37, textY);
      } else {
        doc.text("DESCRIÇÃO DO PRODUTO / SERVIÇO", 19, textY);
      }
      doc.text("QTD", 136, textY, { align: "center" });
      doc.text("UNITÁRIO", 165, textY, { align: "right" });
      doc.text("TOTAL (R$)", 197, textY, { align: "right" });
    } else {
      doc.rect(10, barY, 93.5, h, "F");
      doc.rect(106.5, barY, 93.5, h, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.7);
      doc.setTextColor(255, 255, 255);
      doc.text("#  ITEM / MEDIDAS", 12, textY);
      doc.text("QTD", 74, textY, { align: "center" });
      doc.text("TOTAL", 101.5, textY, { align: "right" });

      doc.text("#  ITEM / MEDIDAS", 108.5, textY);
      doc.text("QTD", 170.5, textY, { align: "center" });
      doc.text("TOTAL", 198, textY, { align: "right" });
    }
  };

  const drawSummaryAndFooter = (startY: number, label: ReceiptViaLabel) => {
    const p = plan.preset;
    const payRowsCount = 1 + (hasCardSection ? 1 : 0) + (deposit > 0 ? 1 : 0);
    const payBoxH = p.payHeaderH + payRowsCount * (p.payRowH + p.payGap) + 1.1;
    const totalLeftH = payBoxH + 1.5 + p.footerH;

    // Left top: FORMAS E CONDIÇÕES DE PAGAMENTO
    const leftW = 105;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.28);
    doc.roundedRect(10, startY, leftW, payBoxH, 1.4, 1.4, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(p.payHeaderH >= 3.4 ? 6.5 : 5.8);
    doc.setTextColor(15, 23, 42);
    doc.text("FORMAS E CONDIÇÕES DE PAGAMENTO", 13, startY + p.payHeaderH * 0.78);

    let payRowY = startY + p.payHeaderH + 0.3;
    const innerW = leftW - 6;
    const rowTextYOff = p.payRowH * 0.67;

    if (deposit > 0) {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(253, 230, 138);
      doc.roundedRect(13, payRowY, innerW, p.payRowH, 1.0, 1.0, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(p.payRowH >= 4.8 ? 6.1 : 5.5);
      doc.setTextColor(180, 83, 9);
      doc.text("SINAL / ENTRADA PAGO:", 15.5, payRowY + rowTextYOff);
      doc.setFontSize(p.payRowH >= 4.8 ? 6.8 : 6.0);
      doc.text(`R$ ${formatBRLValue(deposit)}`, 10 + leftW - 5.5, payRowY + rowTextYOff, { align: "right" });
      payRowY += p.payRowH + p.payGap;
    }

    if (hasCardSection) {
      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(125, 211, 252);
      doc.roundedRect(13, payRowY, innerW, p.payRowH, 1.0, 1.0, "FD");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(p.payRowH >= 4.8 ? 6.0 : 5.4);
      doc.setTextColor(3, 105, 161);
      doc.text(`CARTÃO (${numInstallments}x):`, 15.5, payRowY + rowTextYOff);
      doc.setFontSize(p.payRowH >= 4.8 ? 6.7 : 5.9);
      doc.setTextColor(12, 74, 110);
      doc.text(
        `${numInstallments}x R$ ${formatBRLValue(installmentVal)} (Tot. R$ ${formatBRLValue(rawTypedCard)})`,
        10 + leftW - 5.5,
        payRowY + rowTextYOff,
        { align: "right" }
      );
      payRowY += p.payRowH + p.payGap;
    }

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(52, 211, 153);
    doc.roundedRect(13, payRowY, innerW, p.payRowH, 1.0, 1.0, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(p.payRowH >= 4.8 ? 6.0 : 5.4);
    doc.setTextColor(4, 120, 87);
    doc.text("COM DESCONTO NO PIX / DINHEIRO:", 15.5, payRowY + rowTextYOff);
    doc.setFontSize(p.payRowH >= 4.8 ? 7.0 : 6.1);
    doc.setTextColor(6, 95, 70);
    doc.text(`R$ ${formatBRLValue(totalCash)}`, 10 + leftW - 5.5, payRowY + rowTextYOff, { align: "right" });

    // Left bottom: CMYK Receipt Footer
    drawModernReceiptFooter({
      doc,
      startY: startY + payBoxH + 1.5,
      companyPhone: resolvedCompany.phone,
      viaLabel: label,
      compact: true,
      boxHeight: p.footerH,
    });

    // Right column: Dark Slate Financial Summary Card matching totalLeftH
    const rightBoxX = 119;
    const rightBoxW = 81;
    const rightBoxH = totalLeftH;

    doc.setFillColor(15, 23, 42);
    doc.roundedRect(rightBoxX, startY, rightBoxW, rightBoxH, 1.6, 1.6, "F");

    if (deposit > 0) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.5);
      doc.setTextColor(148, 163, 184);
      doc.text("VALOR TOTAL:", rightBoxX + 4.5, startY + rightBoxH * 0.2);
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(7.8);
      doc.text(`R$ ${formatBRLValue(totalCash)}`, rightBoxX + rightBoxW - 4.5, startY + rightBoxH * 0.2, {
        align: "right",
      });

      doc.setFontSize(6.5);
      doc.setTextColor(251, 191, 36);
      doc.text("SINAL PAGO:", rightBoxX + 4.5, startY + rightBoxH * 0.37);
      doc.setFontSize(7.8);
      doc.text(`- R$ ${formatBRLValue(deposit)}`, rightBoxX + rightBoxW - 4.5, startY + rightBoxH * 0.37, {
        align: "right",
      });

      doc.setDrawColor(51, 65, 85);
      doc.line(rightBoxX + 4.5, startY + rightBoxH * 0.47, rightBoxX + rightBoxW - 4.5, startY + rightBoxH * 0.47);

      doc.setFontSize(6.2);
      doc.setTextColor(110, 231, 183);
      doc.text("SALDO RESTANTE (PIX / DINHEIRO):", rightBoxX + rightBoxW / 2, startY + rightBoxH * 0.61, {
        align: "center",
      });

      doc.setFontSize(rightBoxH >= 32 ? 12.0 : 10.5);
      doc.setTextColor(52, 211, 153);
      doc.text(`R$ ${formatBRLValue(remCash)}`, rightBoxX + rightBoxW / 2, startY + rightBoxH * 0.79, {
        align: "center",
      });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(5.8);
      doc.setTextColor(148, 163, 184);
      doc.text(`Validade da proposta: ${pdfConfig.validity || "15 dias"}`, rightBoxX + rightBoxW / 2, startY + rightBoxH * 0.92, {
        align: "center",
      });
    } else {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.setTextColor(125, 211, 252);
      doc.text(
        hasCardSection
          ? `CARTÃO: ${numInstallments}x DE R$ ${formatBRLValue(installmentVal)}`
          : "ORÇAMENTO À VISTA / PIX",
        rightBoxX + rightBoxW / 2,
        startY + rightBoxH * 0.24,
        { align: "center" }
      );

      doc.setDrawColor(51, 65, 85);
      doc.line(rightBoxX + 5.5, startY + rightBoxH * 0.34, rightBoxX + rightBoxW - 5.5, startY + rightBoxH * 0.34);

      doc.setFontSize(6.3);
      doc.setTextColor(110, 231, 183);
      doc.text("COM DESCONTO NO PIX / DINHEIRO", rightBoxX + rightBoxW / 2, startY + rightBoxH * 0.48, {
        align: "center",
      });

      doc.setFontSize(rightBoxH >= 30 ? 12.8 : 11.2);
      doc.setTextColor(52, 211, 153);
      doc.text(`R$ ${formatBRLValue(totalCash)}`, rightBoxX + rightBoxW / 2, startY + rightBoxH * 0.72, {
        align: "center",
      });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(5.9);
      doc.setTextColor(148, 163, 184);
      doc.text(`Validade da proposta: ${pdfConfig.validity || "15 dias"}`, rightBoxX + rightBoxW / 2, startY + rightBoxH * 0.90, {
        align: "center",
      });
    }
  };

  const drawCopy = (yOffset: number, label: ReceiptViaLabel) => {
    const p = plan.preset;

    const headerBottomY = drawModernReceiptHeader({
      doc,
      yOffset,
      company: resolvedCompany,
      companyLogoBase64: company?.logo || null,
      docTitle: "ORÇAMENTO",
      formattedDate,
      formattedDocId,
      viaLabel: label,
      isDelivery: false,
      badgeOverrideText: validityBadge,
    });

    const customerBottomY = drawModernCustomerBlock({
      doc,
      startY: headerBottomY + p.gapAfterHeader,
      clientName: clientTitle,
      clientPhone: clientPhoneDisplay,
      isDelivery: false,
      compact: p.customerCompact,
    });

    const tableHeaderY = customerBottomY + p.gapAfterCustomer;
    drawTableHeaderBar(tableHeaderY);

    let y = tableHeaderY + p.tableHeaderH;

    if (plan.mode === "1col") {
      const descX = hasAnyThumb ? 37 : 19;

      plan.rows.forEach(({ item, index, nameLines, detailText, detailLine2, rowH }) => {
        if (index % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, y, 190, rowH, "F");
        }

        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.2);
        doc.line(10, y + rowH, 200, y + rowH);

        const midY = y + Math.min(rowH * 0.56, 4.5);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(plan.fontName * 0.92);
        doc.setTextColor(15, 23, 42);
        doc.text(`${index + 1}`, 12.5, midY);

        if (hasAnyThumb) {
          if (item.dataUrl) {
            try {
              const thumbY = y + (rowH - plan.thumbH) / 2;
              doc.addImage(item.dataUrl, "PNG", 19, thumbY, plan.thumbW, plan.thumbH);
              doc.setDrawColor(203, 213, 225);
              doc.rect(19, thumbY, plan.thumbW, plan.thumbH, "S");
            } catch {
              doc.setFont("helvetica", "normal");
              doc.setFontSize(5.5);
              doc.setTextColor(148, 163, 184);
              doc.text("(Croqui)", 19, midY);
            }
          } else {
            doc.setFont("helvetica", "normal");
            doc.setFontSize(5.5);
            doc.setTextColor(148, 163, 184);
            doc.text("—", 25, midY);
          }
        }

        const textTopY = y + plan.nameLineH + 0.6;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(plan.fontName);
        doc.setTextColor(15, 23, 42);
        nameLines.forEach((line, lIdx) => {
          doc.text(line, descX, textTopY + lIdx * plan.nameLineH);
        });

        const detailY = textTopY + nameLines.length * plan.nameLineH + 0.15;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(plan.fontDetail);
        doc.setTextColor(71, 85, 105);
        doc.text(detailText, descX, detailY);
        if (detailLine2) {
          doc.text(detailLine2, descX, detailY + plan.detailLineH);
        }

        doc.setFont("helvetica", "bold");
        doc.setFontSize(plan.fontName);
        doc.setTextColor(15, 23, 42);
        doc.text(`${item.quantity}`, 136, midY, { align: "center" });

        const unitPriceStr = item.isCustomText
          ? (item.unitPrice || 0).toFixed(2)
          : (item.itemTotal / Math.max(1, item.quantity)).toFixed(2);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(plan.fontName * 0.94);
        doc.setTextColor(71, 85, 105);
        doc.text(`R$ ${unitPriceStr}`, 165, midY, { align: "right" });

        doc.setFont("helvetica", "bold");
        doc.setFontSize(plan.fontName);
        doc.setTextColor(16, 185, 129);
        doc.text(`R$ ${item.itemTotal.toFixed(2)}`, 197, midY, { align: "right" });

        y += rowH;
      });
    } else {
      const halfCount = Math.ceil(plan.rows.length / 2);
      for (let i = 0; i < halfCount; i++) {
        const left = plan.rows[i];
        const right = plan.rows[i + halfCount];
        const rowH = Math.max(left?.rowH || 0, right?.rowH || 0);

        if (i % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, y, 93.5, rowH, "F");
          if (right) {
            doc.rect(106.5, y, 93.5, rowH, "F");
          }
        }

        const drawCell = (row: MeasuredOrcRow, baseX: number, qtyX: number, totX: number) => {
          const topY = y + plan.nameLineH + 0.4;
          doc.setFont("helvetica", "bold");
          doc.setFontSize(plan.fontName);
          doc.setTextColor(15, 23, 42);
          doc.text(`${row.index + 1}. ${row.nameLines[0] || "Item"}`, baseX, topY);

          doc.setFont("helvetica", "normal");
          doc.setFontSize(plan.fontDetail);
          doc.setTextColor(71, 85, 105);
          doc.text(row.detailText.substring(0, 42), baseX, topY + plan.detailLineH);

          doc.setFont("helvetica", "bold");
          doc.setFontSize(plan.fontName);
          doc.setTextColor(15, 23, 42);
          doc.text(`${row.item.quantity}`, qtyX, topY + 0.5, { align: "center" });

          doc.setTextColor(16, 185, 129);
          doc.text(`R$ ${row.item.itemTotal.toFixed(2)}`, totX, topY + 0.5, { align: "right" });
        };

        if (left) drawCell(left, 12, 74, 101.5);
        if (right) drawCell(right, 108.5, 170.5, 198);

        y += rowH;
      }

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.25);
      doc.line(10, y, 103.5, y);
      doc.line(106.5, y, 200, y);
    }

    const maxBottomAllowedY = yOffset + HALF_BUDGET_H - plan.bottomH;
    const isClassicComfortable =
      plan.presetIdx === 0 &&
      plan.mode === "1col" &&
      items.length <= 2 &&
      plan.totalTableH <= 28;

    const preferredBottomY = isClassicComfortable
      ? Math.max(y + p.gapAfterTable, tableHeaderY + 34)
      : y + p.gapAfterTable;

    drawSummaryAndFooter(Math.min(preferredBottomY, maxBottomAllowedY), label);
  };

  // Single A4 Portrait Page with 2 Complete Copies
  drawCopy(3.5, "VIA DO CLIENTE");
  drawCutDivider(doc, 148.5);
  drawCopy(152.0, "VIA DA GRÁFICA / PRODUÇÃO");

  const rawSlug = clientTitle
    ? clientTitle
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "")
    : "";
  const fileName =
    rawSlug && rawSlug !== "cliente_consumidor"
      ? `Orcamento_Grafica_${rawSlug}.pdf`
      : "Orcamento_Grafica.pdf";

  let downloaded = false;
  try {
    const pdfBlob = doc.output("blob");
    const blobUrl = URL.createObjectURL(pdfBlob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = fileName;
    link.rel = "noopener noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      try {
        document.body.removeChild(link);
      } catch {}
      URL.revokeObjectURL(blobUrl);
    }, 2000);
    downloaded = true;
  } catch (blobErr) {
    console.warn("Download via Blob falhou, tentando doc.save:", blobErr);
  }

  if (!downloaded) {
    try {
      doc.save(fileName);
      downloaded = true;
    } catch (saveErr) {
      console.error("Erro ao baixar PDF:", saveErr);
      addToast?.("Não foi possível baixar o arquivo PDF. Tente novamente.", "error");
      return;
    }
  }

  addToast?.(`Download iniciado: ${fileName}`, "success");
}
