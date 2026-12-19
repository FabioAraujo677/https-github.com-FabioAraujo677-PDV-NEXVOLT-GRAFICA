import type jsPDF from "jspdf";
import type { CompanyProfile } from "../types";

export type ReceiptViaLabel =
  | "VIA DO CLIENTE"
  | "VIA DA GRÁFICA / PRODUÇÃO"
  | "VIA DA EMPRESA";

export interface ReceiptHeaderParams {
  doc: jsPDF;
  yOffset: number;
  company?: CompanyProfile | null;
  companyLogoBase64?: string | null;
  docTitle: string; // "RECIBO DE VENDA" | "ORÇAMENTO"
  formattedDate: string;
  formattedDocId: string;
  viaLabel: ReceiptViaLabel;
  isDelivery: boolean;
  badgeOverrideText?: string;
  badgeColorOverride?: [number, number, number];
  viaPillOverrideText?: string;
  showPixInHeader?: boolean;
}

export interface ReceiptCustomerBlockParams {
  doc: jsPDF;
  startY: number;
  clientName: string;
  clientPhone?: string;
  isDelivery: boolean;
  deliveryAddress?: string;
  orderDate?: string;
  deliveryDate?: string;
  validityText?: string;
  compact?: boolean;
}

export interface ReceiptFooterParams {
  doc: jsPDF;
  startY: number;
  companyPhone?: string;
  viaLabel: ReceiptViaLabel;
  compact?: boolean;
  fullWidth?: boolean;
  boxHeight?: number;
}

// Helper to resolve image format for jsPDF
function getImageFormat(dataUrl: string): "JPEG" | "PNG" | "WEBP" {
  if (dataUrl.includes("image/png")) return "PNG";
  if (dataUrl.includes("image/webp")) return "WEBP";
  return "JPEG";
}

// Format YYYY-MM-DD -> DD/MM/YYYY safely
function formatBrDate(dStr?: string): string {
  if (!dStr) return "Não informada";
  const clean = dStr.split("T")[0];
  const parts = clean.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dStr;
}

// Tiny vector icons (jsPDF helvetica does not render Unicode emojis)
function drawDocIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(6, 182, 212);
  doc.roundedRect(x, y - 2.2, 2.7, 2.7, 0.5, 0.5, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.28);
  doc.line(x + 0.6, y - 1.25, x + 2.1, y - 1.25);
  doc.line(x + 0.6, y - 0.55, x + 1.7, y - 0.55);
}

function drawPhoneIcon(doc: jsPDF, x: number, y: number, bg: [number, number, number] = [16, 185, 129]) {
  doc.setFillColor(bg[0], bg[1], bg[2]);
  doc.circle(x + 1.35, y - 0.85, 1.4, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.35);
  doc.line(x + 0.85, y - 1.4, x + 1.15, y - 1.4);
  doc.line(x + 0.9, y - 1.35, x + 1.5, y - 0.4);
  doc.line(x + 1.45, y - 0.4, x + 1.85, y - 0.55);
}

function drawPinIcon(doc: jsPDF, x: number, y: number, color: [number, number, number] = [236, 72, 153]) {
  doc.setFillColor(color[0], color[1], color[2]);
  doc.circle(x + 1.35, y - 1.25, 1.15, "F");
  doc.triangle(x + 0.45, y - 0.75, x + 2.25, y - 0.75, x + 1.35, y + 0.55, "F");
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 1.35, y - 1.25, 0.42, "F");
}

function drawClockIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(245, 158, 11);
  doc.circle(x + 1.35, y - 0.85, 1.35, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.32);
  doc.line(x + 1.35, y - 0.85, x + 1.35, y - 1.65);
  doc.line(x + 1.35, y - 0.85, x + 2.0, y - 0.65);
}

function drawTruckIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x, y - 2.1, 2.7, 1.75, 0.25, 0.25, "F");
  doc.roundedRect(x + 2.75, y - 1.55, 1.25, 1.2, 0.2, 0.2, "F");
  doc.setFillColor(234, 88, 12);
  doc.rect(x + 3.05, y - 1.32, 0.65, 0.5, "F");
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 0.8, y - 0.12, 0.42, "F");
  doc.circle(x + 3.25, y - 0.12, 0.42, "F");
}

function drawStoreIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(255, 255, 255);
  doc.rect(x + 0.1, y - 2.1, 3.0, 0.75, "F");
  doc.rect(x + 0.35, y - 1.2, 2.5, 1.2, "F");
  doc.setFillColor(2, 132, 199);
  doc.rect(x + 1.25, y - 0.75, 0.7, 0.75, "F");
}

function drawSparkIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(6, 182, 212);
  doc.circle(x + 0.9, y - 1.35, 0.72, "F");
  doc.setFillColor(236, 72, 153);
  doc.circle(x + 2.25, y - 1.35, 0.72, "F");
  doc.setFillColor(250, 204, 21);
  doc.circle(x + 1.58, y - 0.35, 0.72, "F");
}

function drawWhatsAppIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(22, 163, 74);
  doc.circle(x + 1.65, y - 0.9, 1.65, "F");
  doc.triangle(x + 0.15, y + 0.65, x + 0.55, y - 0.35, x + 1.35, y + 0.35, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.38);
  doc.line(x + 1.1, y - 1.55, x + 1.45, y - 1.55);
  doc.line(x + 1.15, y - 1.5, x + 1.85, y - 0.4);
  doc.line(x + 1.8, y - 0.4, x + 2.25, y - 0.58);
}

function drawScissorsVectorIcon(doc: jsPDF, cx: number, cy: number) {
  // Vector scissors (handles on left, open blades pointing right)
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.32);
  doc.circle(cx, cy - 0.75, 0.62, "D");
  doc.circle(cx, cy + 0.75, 0.62, "D");
  doc.line(cx + 0.5, cy - 0.45, cx + 3.1, cy + 0.8);
  doc.line(cx + 0.5, cy + 0.45, cx + 3.1, cy - 0.8);
  doc.setFillColor(71, 85, 105);
  doc.circle(cx + 1.55, cy, 0.24, "F");
}

/**
 * Draws a clean horizontal dashed cut line at the exact vertical midpoint of A4 (y = 148.5mm)
 * with a centered vector scissors icon + "Corte aqui" label.
 */
export function drawCutDivider(doc: jsPDF, cutY = 148.5): void {
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  for (let x = 8; x < 202; x += 4.2) {
    doc.line(x, cutY, Math.min(202, x + 2.3), cutY);
  }

  // Crisp centered pill mask
  const pillW = 30;
  const pillH = 4.6;
  const pillX = 105 - pillW / 2;
  const pillY = cutY - pillH / 2;

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pillX, pillY, pillW, pillH, 1.5, 1.5, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.24);
  doc.roundedRect(pillX, pillY, pillW, pillH, 1.5, 1.5, "D");

  drawScissorsVectorIcon(doc, pillX + 3.8, cutY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.setTextColor(71, 85, 105);
  doc.text("Corte aqui", pillX + 9.4, cutY + 0.8);
}

/**
 * Draws the vibrant modern CMYK print-shop header.
 * Returns the bottom Y coordinate of the header (yOffset + 34).
 */
export function drawModernReceiptHeader({
  doc,
  yOffset,
  company,
  companyLogoBase64,
  docTitle,
  formattedDate,
  formattedDocId,
  viaLabel,
  isDelivery,
  badgeOverrideText,
  badgeColorOverride,
  viaPillOverrideText,
  showPixInHeader = false,
}: ReceiptHeaderParams): number {
  const headerH = 34;

  // 1. Soft horizontal joyful gradient background (Cyan tint -> Crisp White -> Soft Magenta/Amber tint)
  const steps = 42;
  const stepW = 210 / steps;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    let r: number, g: number, b: number;
    if (t < 0.5) {
      const k = t * 2;
      r = Math.round(224 + (255 - 224) * k);
      g = Math.round(247 + (255 - 247) * k);
      b = Math.round(254 + (255 - 254) * k);
    } else {
      const k = (t - 0.5) * 2;
      r = Math.round(255 + (252 - 255) * k);
      g = Math.round(255 + (231 - 255) * k);
      b = Math.round(255 + (243 - 255) * k);
    }
    doc.setFillColor(r, g, b);
    doc.rect(i * stepW, yOffset, stepW + 0.15, headerH, "F");
  }

  // Subtle decorative CMYK graphic shapes
  doc.setFillColor(207, 250, 254);
  doc.circle(6, yOffset + headerH - 4, 8, "F");
  doc.setFillColor(254, 249, 195);
  doc.circle(136, yOffset + 6, 7.5, "F");
  doc.setFillColor(251, 207, 232);
  doc.circle(204, yOffset + 28, 6.5, "F");

  // Top vibrant CMYK graphic stripe (2.2mm)
  doc.setFillColor(6, 182, 212);
  doc.rect(0, yOffset, 56, 2.2, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(56, yOffset, 56, 2.2, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(112, yOffset, 56, 2.2, "F");
  doc.setFillColor(30, 41, 59);
  doc.rect(168, yOffset, 42, 2.2, "F");

  // 2. Company Logo inside high-contrast crisp white rounded badge
  let startTextX = 11;
  const logoSource = companyLogoBase64 || null;
  if (logoSource) {
    try {
      const boxX = 10;
      const boxY = yOffset + 4.8;
      const boxSize = 24.4;
      doc.setFillColor(203, 213, 225);
      doc.roundedRect(boxX + 0.4, boxY + 0.4, boxSize, boxSize, 2.6, 2.6, "F");
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(boxX, boxY, boxSize, boxSize, 2.6, 2.6, "F");
      doc.setDrawColor(14, 165, 233);
      doc.setLineWidth(0.4);
      doc.roundedRect(boxX, boxY, boxSize, boxSize, 2.6, 2.6, "D");

      doc.addImage(
        logoSource,
        getImageFormat(logoSource),
        boxX + 1.2,
        boxY + 1.2,
        boxSize - 2.4,
        boxSize - 2.4,
        undefined,
        "FAST"
      );
      startTextX = boxX + boxSize + 3.6;
    } catch (e) {
      console.error("Erro ao incluir logotipo da empresa no PDF:", e);
    }
  }

  // 3. Company Details with colored vector icons
  const sealX = 140;
  const maxTextWidth = sealX - startTextX - 4.5;

  const tradingName = (company?.tradingName || "SISTEMA NÚCLEO").toUpperCase();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(tradingName.length > 26 ? 9.5 : 11);
  doc.setTextColor(15, 23, 42);
  const nameLines = doc.splitTextToSize(tradingName, maxTextWidth) as string[];
  doc.text(nameLines[0] || tradingName, startTextX, yOffset + 8.6);

  // Small decorative CMYK underline beneath company name
  doc.setFillColor(6, 182, 212);
  doc.rect(startTextX, yOffset + 9.8, 12, 0.7, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(startTextX + 12.5, yOffset + 9.8, 9, 0.7, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(startTextX + 22, yOffset + 9.8, 7, 0.7, "F");

  const formattedAddress = [
    company?.address,
    company?.number ? `nº ${company.number}` : "",
    company?.neighborhood || "",
    company?.city ? (company?.state ? `${company.city}/${company.state}` : company.city) : "",
    company?.cep ? `CEP ${company.cep}` : "",
  ]
    .filter(Boolean)
    .join(" - ")
    .trim();

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  const addressLines = formattedAddress
    ? (doc.splitTextToSize(formattedAddress, maxTextWidth - 4.5) as string[]).slice(0, 2)
    : [];

  const isMultiLineAddr = addressLines.length > 1;
  const rowStep = isMultiLineAddr ? 3.55 : 3.95;
  let lineY = yOffset + (isMultiLineAddr ? 13.7 : 14.3);

  if (company?.cnpjCpf) {
    drawDocIcon(doc, startTextX, lineY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text("CNPJ/CPF:", startTextX + 3.8, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(company.cnpjCpf, startTextX + 16.5, lineY);
    lineY += rowStep;
  }

  drawPhoneIcon(doc, startTextX, lineY);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 41, 59);
  doc.text("Contato:", startTextX + 3.8, lineY);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);
  doc.text(company?.phone || "Não informado", startTextX + 14.2, lineY);
  lineY += rowStep;

  if (addressLines.length > 0) {
    drawPinIcon(doc, startTextX, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    addressLines.forEach((addrLine, idx) => {
      doc.text(addrLine, startTextX + 3.8, lineY + idx * 3.05);
    });
    lineY += (addressLines.length - 1) * 3.05 + rowStep;
  }

  const openingTime = company?.openingTime || "08:00";
  const closingTime = company?.closingTime || "18:00";
  drawClockIcon(doc, startTextX, lineY);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 41, 59);
  if (showPixInHeader && company?.pixKey) {
    doc.text("PIX:", startTextX + 3.8, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(14, 116, 144);
    const pixFitted = (doc.splitTextToSize(String(company.pixKey), maxTextWidth - 10) as string[])[0] || String(company.pixKey);
    doc.text(pixFitted, startTextX + 10.5, lineY);
  } else {
    doc.text("Horário:", startTextX + 3.8, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(`${openingTime} às ${closingTime}`, startTextX + 13.8, lineY);
  }

  // 4. Right-Side Modern Seal Card
  const sealW = 60;
  const sealY = yOffset + 3.9;
  const sealH = 26.8;

  doc.setFillColor(203, 213, 225);
  doc.roundedRect(sealX + 0.45, sealY + 0.45, sealW, sealH, 2.4, 2.4, "F");

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(sealX, sealY, sealW, sealH, 2.4, 2.4, "F");
  doc.setDrawColor(6, 182, 212);
  doc.setLineWidth(0.45);
  doc.roundedRect(sealX, sealY, sealW, sealH, 2.4, 2.4, "D");

  const isBudgetTitle = docTitle.toUpperCase().includes("ORÇAMENTO");
  if (isBudgetTitle) {
    doc.setFillColor(245, 158, 11);
  } else {
    doc.setFillColor(14, 165, 233);
  }
  doc.roundedRect(sealX, sealY, sealW, 6.4, 2.2, 2.2, "F");
  doc.rect(sealX, sealY + 4.2, sealW, 2.2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text(docTitle.toUpperCase(), sealX + sealW / 2, sealY + 4.5, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text("DATA:", sealX + 3, sealY + 10.6);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(formattedDate, sealX + 12.2, sealY + 10.6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(219, 39, 119);
  doc.text(`#${formattedDocId}`, sealX + sealW - 3, sealY + 10.6, { align: "right" });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.22);
  doc.line(sealX + 2.8, sealY + 12.4, sealX + sealW - 2.8, sealY + 12.4);

  const badgeX = sealX + 3;
  const badgeW = sealW - 6;
  const badgeY = sealY + 13.7;
  const badgeH = 5.5;

  if (badgeOverrideText) {
    const bc = badgeColorOverride || [2, 132, 199];
    doc.setFillColor(bc[0], bc[1], bc[2]);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(badgeOverrideText.length > 18 ? 6.0 : 6.6);
    doc.setTextColor(255, 255, 255);
    doc.text(badgeOverrideText.toUpperCase(), sealX + sealW / 2, badgeY + 3.85, { align: "center" });
  } else if (isDelivery) {
    doc.setFillColor(234, 88, 12);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, "F");
    drawTruckIcon(doc, badgeX + 15.2, badgeY + 3.85);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    doc.setTextColor(255, 255, 255);
    doc.text("ENTREGA", badgeX + 21.0, badgeY + 3.85);
  } else {
    doc.setFillColor(2, 132, 199);
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, "F");
    drawStoreIcon(doc, badgeX + 6.8, badgeY + 3.85);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.9);
    doc.setTextColor(255, 255, 255);
    doc.text("RETIRADA NO BALCÃO", badgeX + 11.4, badgeY + 3.85);
  }

  // Etiqueta Roxa: VIA DO CLIENTE / VIA DA GRÁFICA / PRODUÇÃO (ou override p/ Orçamento Via Única)
  const resolvedViaLabel = viaPillOverrideText || viaLabel;
  const viaY = sealY + 20.6;
  const viaH = 4.4;
  if (viaPillOverrideText) {
    doc.setFillColor(126, 34, 206); // purple-700
  } else if (viaLabel === "VIA DO CLIENTE") {
    doc.setFillColor(147, 51, 234); // purple-600
  } else {
    doc.setFillColor(126, 34, 206); // purple-700
  }
  doc.roundedRect(badgeX, viaY, badgeW, viaH, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(resolvedViaLabel.length > 18 ? 5.6 : 6.4);
  doc.setTextColor(255, 255, 255);
  doc.text(resolvedViaLabel, sealX + sealW / 2, viaY + 3.1, { align: "center" });

  // Bottom crisp CMYK accent border of the header (1.2mm)
  const barY = yOffset + headerH - 1.2;
  doc.setFillColor(6, 182, 212);
  doc.rect(0, barY, 70, 1.2, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(70, barY, 70, 1.2, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(140, barY, 70, 1.2, "F");

  return yOffset + headerH;
}

/**
 * Computes customer block height cleanly without drawing, used by proportional page-fit engines.
 */
export function measureModernCustomerBlockHeight(
  doc: jsPDF,
  params: {
    isDelivery: boolean;
    deliveryAddress?: string;
    orderDate?: string;
    deliveryDate?: string;
    validityText?: string;
    compact?: boolean;
  }
): { totalH: number; addrLines: string[]; showDeliveryRow: boolean; hasDates: boolean } {
  const cleanAddr = (params.deliveryAddress || "").trim();
  const showDeliveryRow = params.isDelivery || cleanAddr.length > 0;
  const hasDates = !!params.orderDate || !!params.deliveryDate || !!params.validityText;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(params.compact ? 6.6 : 7.1);
  const displayAddrText = cleanAddr || "Endereço não informado (Entrega por Motoboy)";
  const addrLines = showDeliveryRow
    ? (doc.splitTextToSize(displayAddrText, 140) as string[]).slice(0, 2)
    : [];

  const mainRowH = params.compact ? 6.8 : 8.4;
  const datesRowH = hasDates ? (params.compact ? 4.2 : 4.8) : 0;
  const addrRowH = showDeliveryRow
    ? addrLines.length > 1
      ? params.compact
        ? 7.4
        : 8.6
      : params.compact
        ? 4.9
        : 5.7
    : 0;

  return {
    totalH: mainRowH + datesRowH + addrRowH,
    addrLines,
    showDeliveryRow,
    hasDates,
  };
}

/**
 * Draws the clean customer info block with automatic highlighted delivery address row.
 */
export function drawModernCustomerBlock({
  doc,
  startY,
  clientName,
  clientPhone,
  isDelivery,
  deliveryAddress,
  orderDate,
  deliveryDate,
  validityText,
  compact = false,
}: ReceiptCustomerBlockParams): number {
  const { totalH, addrLines, showDeliveryRow, hasDates } = measureModernCustomerBlockHeight(doc, {
    isDelivery,
    deliveryAddress,
    orderDate,
    deliveryDate,
    validityText,
    compact,
  });

  const mainRowH = compact ? 6.8 : 8.4;
  const datesRowH = hasDates ? (compact ? 4.2 : 4.8) : 0;
  const addrRowH = showDeliveryRow
    ? addrLines.length > 1
      ? compact
        ? 7.4
        : 8.6
      : compact
        ? 4.9
        : 5.7
    : 0;

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(10, startY, 190, totalH, 1.6, 1.6, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.32);
  doc.roundedRect(10, startY, 190, totalH, 1.6, 1.6, "D");

  doc.setFillColor(6, 182, 212);
  doc.roundedRect(10, startY, 1.6, totalH, 0.8, 0.8, "F");

  const r1Y = startY + (compact ? 4.4 : 5.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 7.1 : 7.6);
  doc.setTextColor(14, 116, 144);
  doc.text("CLIENTE:", 14, r1Y);
  doc.setTextColor(15, 23, 42);
  const safeClient = (clientName || "CONSUMIDOR FINAL").toUpperCase();
  const truncatedClient = safeClient.length > 46 ? safeClient.substring(0, 43) + "..." : safeClient;
  doc.text(truncatedClient, 28.5, r1Y);

  drawPhoneIcon(doc, 121, r1Y, [14, 165, 233]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 6.9 : 7.4);
  doc.setTextColor(14, 116, 144);
  doc.text("CONTATO:", 125.2, r1Y);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);
  doc.text(clientPhone || "Não Informado", 141.5, r1Y);

  let cursorY = startY + mainRowH;

  if (hasDates) {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(12, cursorY, 198, cursorY);

    const r2Y = cursorY + (compact ? 2.95 : 3.45);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(compact ? 6.5 : 7);
    doc.setTextColor(71, 85, 105);
    doc.text(validityText ? "DATA EMISSÃO:" : "DATA PEDIDO:", 14, r2Y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(formatBrDate(orderDate), validityText ? 36.5 : 34.5, r2Y);

    if (validityText) {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(180, 83, 9); // amber-700
      doc.text("VALIDADE:", 121, r2Y);
      doc.setTextColor(180, 83, 9);
      doc.text(validityText, 138.2, r2Y);
    } else {
      doc.setFont("helvetica", "bold");
      doc.setTextColor(71, 85, 105);
      doc.text("PREVISÃO ENTREGA:", 121, r2Y);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(15, 23, 42);
      doc.text(formatBrDate(deliveryDate), 151.5, r2Y);
    }

    cursorY += datesRowH;
  }

  if (showDeliveryRow) {
    doc.setFillColor(255, 247, 237);
    doc.rect(11.6, cursorY, 188.2, addrRowH - 0.15, "F");
    doc.setFillColor(234, 88, 12);
    doc.rect(10, cursorY, 1.8, addrRowH, "F");

    doc.setDrawColor(253, 186, 116);
    doc.setLineWidth(0.25);
    doc.line(11.6, cursorY, 199.8, cursorY);

    const addrTextY = cursorY + (compact ? 3.2 : 3.75);
    drawPinIcon(doc, 13.8, addrTextY, [234, 88, 12]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(compact ? 6.5 : 7);
    doc.setTextColor(154, 52, 18);
    doc.text("ENDEREÇO DE ENTREGA:", 17.8, addrTextY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 6.55 : 7.05);
    doc.setTextColor(30, 41, 59);
    addrLines.forEach((line, idx) => {
      doc.text(line, 51.2, addrTextY + idx * (compact ? 2.75 : 3.15));
    });
  }

  return startY + totalH;
}

/**
 * Draws the warm, intuitive bottom-left footer beside the financial calculation box.
 */
export function drawModernReceiptFooter({
  doc,
  startY,
  companyPhone,
  viaLabel,
  compact = false,
  fullWidth = false,
  boxHeight,
}: ReceiptFooterParams): void {
  const boxX = 10;
  const boxW = fullWidth ? 190 : 105;
  const boxH = boxHeight ?? (compact ? 22.5 : 30.5);
  const scale = compact ? Math.min(1, boxH / 22.5) : 1;

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(boxX, startY, boxW, boxH, 2, 2, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(boxX, startY, boxW, boxH, 2, 2, "D");

  const thirdW = (boxW - 4) / 3;
  doc.setFillColor(6, 182, 212);
  doc.rect(boxX + 2, startY + 0.15, thirdW, 0.8, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(boxX + 2 + thirdW, startY + 0.15, thirdW, 0.8, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(boxX + 2 + thirdW * 2, startY + 0.15, thirdW, 0.8, "F");

  const thanksY = startY + (compact ? 4.2 * scale : 5.4);
  drawSparkIcon(doc, boxX + 3, thanksY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 6.6 * (0.88 + 0.12 * scale) : 7.2);
  doc.setTextColor(15, 23, 42);
  doc.text("Obrigado pela preferência!", boxX + 7.2, thanksY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 5.8 * (0.88 + 0.12 * scale) : 6.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Confira seu material no ato da entrega/retirada.",
    boxX + 7.2,
    thanksY + (compact ? 2.6 * scale : 3.4)
  );

  const waPillY = startY + (compact ? 8.3 * scale : 10.6);
  const waPillH = compact ? 4.4 * Math.max(0.82, scale) : 5.3;
  const waPillW = fullWidth ? 95 : boxW - 6;

  doc.setFillColor(240, 253, 244);
  doc.roundedRect(boxX + 3, waPillY, waPillW, waPillH, 1.2, 1.2, "F");
  doc.setDrawColor(134, 239, 172);
  doc.setLineWidth(0.24);
  doc.roundedRect(boxX + 3, waPillY, waPillW, waPillH, 1.2, 1.2, "D");

  drawWhatsAppIcon(doc, boxX + 4.8, waPillY + waPillH / 2 + 0.85);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 6.0 * (0.88 + 0.12 * scale) : 6.6);
  doc.setTextColor(21, 128, 61);
  doc.text("WhatsApp / Suporte:", boxX + 9.4, waPillY + waPillH / 2 + 1.0);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(20, 83, 45);
  doc.text(companyPhone || "Não informado", boxX + (compact ? 33.5 : 35.5), waPillY + waPillH / 2 + 1.0);

  const sigLineY = startY + boxH - (compact ? 3.5 * Math.max(0.8, scale) : 5.0);
  const mainSigLabel =
    viaLabel === "VIA DO CLIENTE"
      ? "Assinatura do Cliente / Recebedor"
      : "Assinatura da Empresa / Responsável";

  if (fullWidth) {
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.32);
    doc.line(boxX + 4, sigLineY, boxX + 74, sigLineY);
    doc.line(boxX + 82, sigLineY, boxX + 150, sigLineY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    doc.text("Assinatura do Emissor", boxX + 4, sigLineY + 2.8);
    doc.text("Assinatura do Cliente / Recebedor", boxX + 82, sigLineY + 2.8);

    doc.text("Data: ____/____/______", boxX + 156, sigLineY);
    doc.setFontSize(5.7);
    doc.text("Recebimento", boxX + 166, sigLineY + 2.8);
  } else {
    const sigEndX = boxX + boxW - 31;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.32);
    doc.line(boxX + 3, sigLineY, sigEndX, sigLineY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 5.6 * (0.9 + 0.1 * scale) : 6.1);
    doc.setTextColor(71, 85, 105);
    doc.text(mainSigLabel, boxX + 3, sigLineY + (compact ? 2.4 * scale : 3.1));

    const dateX = sigEndX + 3.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(compact ? 5.6 * (0.9 + 0.1 * scale) : 6.0);
    doc.setTextColor(51, 65, 85);
    doc.text("____/____/____", dateX, sigLineY - 0.15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 5.2 * (0.9 + 0.1 * scale) : 5.7);
    doc.setTextColor(100, 116, 139);
    doc.text("Data recebimento", dateX, sigLineY + (compact ? 2.4 * scale : 3.1));
  }
}

export interface ReceiptPdfItem {
  description: string;
  quantity: number | string;
  unitValue: number;
  totalValue: number;
}

export interface FullReceiptPdfParams {
  doc: jsPDF;
  company?: CompanyProfile | null;
  companyLogoBase64?: string | null;
  docTitle: string;
  formattedDate: string;
  formattedDocId: string;
  isDelivery: boolean;
  clientName: string;
  clientPhone?: string;
  deliveryAddress?: string;
  orderDate?: string;
  deliveryDate?: string;
  items: ReceiptPdfItem[];
  subtotal: number;
  useMotoboy: boolean;
  motoboyCost: number;
  finalTotalValue: number;
  downPayment: number;
  balanceDue: number;
  discount: number;
  paymentMethod?: string;
  preloadedBase64s?: string[];
  amountReceived?: number;
  changeAmount?: number;
  showPixInHeader?: boolean;
}

function formatReceiptCurrency(val: number): string {
  const num = Number.isFinite(Number(val)) ? Number(val) : 0;
  return `R$ ${num.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatPaymentMethodPdfLabel(paymentMethod?: string, isBudget?: boolean): string {
  const raw = String(paymentMethod || "").trim().toLowerCase();
  if (!raw || raw === "orçamento" || raw === "orcamento") {
    return isBudget ? "À COMBINAR" : "DINHEIRO";
  }
  if (raw === "pix") return "PIX";
  if (raw === "dinheiro") return "DINHEIRO";
  if (raw === "débito" || raw === "debito") return "DÉBITO";
  if (raw === "crédito" || raw === "credito") return "CRÉDITO";
  if (raw === "cartão" || raw === "cartao") return "CARTÃO";
  return raw.toUpperCase();
}

interface BottomPreset {
  gapAfterHeader: number;
  gapAfterCustomer: number;
  tableHeaderH: number;
  gapAfterTable: number;
  customerCompact: boolean;
  topBoxBaseH: number;
  motoboyRowH: number;
  cardGapTop: number;
  cardH: number;
  cardGap: number;
  cardFont: number;
  summaryFont: number;
  pixH: number;
  pixGap: number;
  footerH: number;
  imgH: number;
  imgLabelGap: number;
}

const PRESETS: BottomPreset[] = [
  // Tier 0: Classic full comfort (identical to original aesthetic)
  {
    gapAfterHeader: 2.0,
    gapAfterCustomer: 2.2,
    tableHeaderH: 5.8,
    gapAfterTable: 2.5,
    customerCompact: false,
    topBoxBaseH: 4.5,
    motoboyRowH: 3.8,
    cardGapTop: 1.2,
    cardH: 6.0,
    cardGap: 1.0,
    cardFont: 8.0,
    summaryFont: 7.0,
    pixH: 11.2,
    pixGap: 1.8,
    footerH: 22.5,
    imgH: 22.0,
    imgLabelGap: 3.4,
  },
  // Tier 1: Medium compact (smooth reduction for 5-11 items)
  {
    gapAfterHeader: 1.4,
    gapAfterCustomer: 1.5,
    tableHeaderH: 5.0,
    gapAfterTable: 1.8,
    customerCompact: false,
    topBoxBaseH: 3.9,
    motoboyRowH: 3.2,
    cardGapTop: 0.9,
    cardH: 4.9,
    cardGap: 0.7,
    cardFont: 7.2,
    summaryFont: 6.5,
    pixH: 9.2,
    pixGap: 1.3,
    footerH: 18.5,
    imgH: 16.5,
    imgLabelGap: 2.8,
  },
  // Tier 2: High compact (for 12-22+ items)
  {
    gapAfterHeader: 1.0,
    gapAfterCustomer: 1.2,
    tableHeaderH: 4.5,
    gapAfterTable: 1.3,
    customerCompact: true,
    topBoxBaseH: 3.4,
    motoboyRowH: 2.8,
    cardGapTop: 0.7,
    cardH: 4.2,
    cardGap: 0.5,
    cardFont: 6.6,
    summaryFont: 6.0,
    pixH: 8.0,
    pixGap: 1.0,
    footerH: 15.8,
    imgH: 13.5,
    imgLabelGap: 2.4,
  },
];

/**
 * Draws BOTH copies (Top: VIA DO CLIENTE, Center: Dashed vector scissors "Corte aqui" at y=148.5mm,
 * Bottom: VIA DA GRÁFICA / PRODUÇÃO) on ONE SINGLE A4 Portrait sheet (210mm x 297mm),
 * proportionally auto-adjusting font sizes, row heights, and gaps so 100% of items always fit
 * without ever overflowing onto a second page.
 */
export function drawFullReceiptPdf(params: FullReceiptPdfParams): void {
  const {
    doc,
    company,
    companyLogoBase64,
    docTitle,
    formattedDate,
    formattedDocId,
    isDelivery,
    clientName,
    clientPhone,
    deliveryAddress,
    orderDate,
    deliveryDate,
    items,
    subtotal,
    useMotoboy,
    motoboyCost,
    finalTotalValue,
    downPayment,
    balanceDue,
    discount,
    paymentMethod,
    preloadedBase64s,
    amountReceived,
    changeAmount,
    showPixInHeader = false,
  } = params;

  let rawItemsList: any = items;
  if (typeof rawItemsList === "string") {
    try {
      rawItemsList = JSON.parse(rawItemsList);
    } catch {
      rawItemsList = [];
    }
  }
  if (!Array.isArray(rawItemsList)) {
    rawItemsList = [];
  }

  const safeFinalTotal = Number.isFinite(Number(finalTotalValue)) ? Number(finalTotalValue) : 0;
  const safeSubtotal = Number.isFinite(Number(subtotal)) ? Number(subtotal) : safeFinalTotal;

  const safeItems: ReceiptPdfItem[] = rawItemsList.length > 0
    ? rawItemsList.map((it: any, idx: number) => {
        const desc = it?.description || it?.materialName || it?.nome || it?.name || it?.servico || it?.produto || `Item #${idx + 1}`;
        const qty = Math.max(1, Number(it?.quantity ?? it?.qtd ?? it?.quantidade) || 1);
        const tot = Number(it?.totalValue ?? it?.total ?? it?.itemTotal ?? it?.valorTotal) || 0;
        const unit = Number(it?.unitValue ?? it?.unitPrice ?? it?.precoUnitario ?? it?.valorUnitario) || (qty > 0 && tot > 0 ? tot / qty : tot);
        return {
          description: String(desc),
          quantity: qty,
          unitValue: Number(unit.toFixed(2)),
          totalValue: Number((tot > 0 ? tot : (qty * unit)).toFixed(2))
        };
      })
    : [{
        description: docTitle === "ORÇAMENTO" ? "Orçamento de Serviços / Produtos" : "Serviço / Produto",
        quantity: 1,
        unitValue: safeFinalTotal || safeSubtotal || 0,
        totalValue: safeFinalTotal || safeSubtotal || 0
      }];

  const HALF_BUDGET_H = 142.0; // Top: 3.5..145.5, Bottom: 152.0..294.0
  const HEADER_H = 34.0;
  const safePreloadedBase64s = Array.isArray(preloadedBase64s) ? preloadedBase64s.filter(Boolean) : [];
  const hasImages = safePreloadedBase64s.length > 0;

  const computeBottomHeight = (p: BottomPreset) => {
    const rightTopH = p.topBoxBaseH + (useMotoboy ? p.motoboyRowH : 0);
    const rightH = rightTopH + p.cardGapTop + p.cardH * 5 + p.cardGap * 4;
    const leftH = hasImages
      ? Math.max(p.imgH + p.imgLabelGap + 1.6 + p.footerH, p.imgH + p.imgLabelGap + p.footerH)
      : p.pixH + p.pixGap + p.footerH;
    return Math.max(rightH, leftH);
  };

  interface MeasuredRow {
    item: ReceiptPdfItem;
    lines: string[];
    rowH: number;
  }

  interface LayoutPlan {
    preset: BottomPreset;
    presetIdx: number;
    mode: "1col" | "2col";
    fontSize: number;
    lineH: number;
    padTop: number;
    rows: MeasuredRow[];
    totalTableH: number;
    customerH: number;
    bottomH: number;
  }

  const measureSingleCol = (
    fontSize: number,
    lineH: number,
    padY: number,
    minRowH: number,
    colW: number
  ): { rows: MeasuredRow[]; totalH: number } => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    let totalH = 0;
    const rows = safeItems.map((item) => {
      const desc = String(item?.description || "Sem descrição");
      const rawLines = (doc.splitTextToSize(desc, colW) as string[]).filter(Boolean);
      const lines = rawLines.length > 0 ? rawLines : ["Sem descrição"];
      const rowH =
        lines.length === 1
          ? minRowH
          : Math.max(minRowH, lines.length * lineH + padY);
      totalH += rowH;
      return { item, lines, rowH };
    });
    return { rows, totalH };
  };

  const measureTwoCol = (
    fontSize: number,
    lineH: number,
    padY: number,
    minRowH: number
  ): { rows: MeasuredRow[]; totalH: number } => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(fontSize);
    const colW = 54;
    const rows = safeItems.map((item) => {
      const desc = String(item?.description || "Sem descrição");
      const rawLines = (doc.splitTextToSize(desc, colW) as string[]).filter(Boolean);
      const lines = (rawLines.length > 0 ? rawLines : ["Sem descrição"]).slice(0, 2);
      const rowH =
        lines.length === 1
          ? minRowH
          : Math.max(minRowH, lines.length * lineH + padY);
      return { item, lines, rowH };
    });

    const halfCount = Math.ceil(rows.length / 2);
    let totalH = 0;
    for (let i = 0; i < halfCount; i++) {
      const left = rows[i];
      const right = rows[i + halfCount];
      totalH += Math.max(left?.rowH || 0, right?.rowH || 0);
    }
    return { rows, totalH };
  };

  let chosenPlan: LayoutPlan | null = null;

  // Attempt 1-column candidates from spacious (tier 0) down to dense (tier 2)
  const candidateConfigs: Array<{
    presetIdx: number;
    fontSize: number;
    lineH: number;
    padY: number;
    minRowH: number;
    colW: number;
  }> = [
    { presetIdx: 0, fontSize: 7.5, lineH: 3.4, padY: 1.6, minRowH: 5.0, colW: 96 },
    { presetIdx: 0, fontSize: 6.9, lineH: 3.05, padY: 1.3, minRowH: 4.3, colW: 98 },
    { presetIdx: 1, fontSize: 6.8, lineH: 3.0, padY: 1.25, minRowH: 4.2, colW: 98 },
    { presetIdx: 1, fontSize: 6.2, lineH: 2.7, padY: 1.1, minRowH: 3.8, colW: 100 },
    { presetIdx: 1, fontSize: 5.7, lineH: 2.45, padY: 1.0, minRowH: 3.5, colW: 100 },
    { presetIdx: 2, fontSize: 5.4, lineH: 2.32, padY: 0.85, minRowH: 3.25, colW: 102 },
    { presetIdx: 2, fontSize: 4.9, lineH: 2.1, padY: 0.75, minRowH: 2.95, colW: 102 },
    { presetIdx: 2, fontSize: 4.4, lineH: 1.9, padY: 0.65, minRowH: 2.7, colW: 103 },
  ];

  for (const cfg of candidateConfigs) {
    const preset = PRESETS[cfg.presetIdx];
    const cust = measureModernCustomerBlockHeight(doc, {
      isDelivery,
      deliveryAddress,
      orderDate,
      deliveryDate,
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
    const measured = measureSingleCol(cfg.fontSize, cfg.lineH, cfg.padY, cfg.minRowH, cfg.colW);
    if (measured.totalH <= availTableH) {
      chosenPlan = {
        preset,
        presetIdx: cfg.presetIdx,
        mode: "1col",
        fontSize: cfg.fontSize,
        lineH: cfg.lineH,
        padTop: Math.min(3.5, cfg.minRowH * 0.68),
        rows: measured.rows,
        totalTableH: measured.totalH,
        customerH: cust.totalH,
        bottomH,
      };
      break;
    }
  }

  // Fallback for huge lists (25-60+ items): 2-column side-by-side layout on the same single sheet
  if (!chosenPlan) {
    const preset = PRESETS[2];
    const cust = measureModernCustomerBlockHeight(doc, {
      isDelivery,
      deliveryAddress,
      orderDate,
      deliveryDate,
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
      { fontSize: 5.4, lineH: 2.3, padY: 0.85, minRowH: 3.3 },
      { fontSize: 4.8, lineH: 2.05, padY: 0.7, minRowH: 2.9 },
      { fontSize: 4.2, lineH: 1.8, padY: 0.6, minRowH: 2.55 },
      { fontSize: 3.7, lineH: 1.6, padY: 0.45, minRowH: 2.25 },
    ];

    for (const cfg of twoColSizes) {
      const measured = measureTwoCol(cfg.fontSize, cfg.lineH, cfg.padY, cfg.minRowH);
      if (measured.totalH <= availTableH || cfg === twoColSizes[twoColSizes.length - 1]) {
        chosenPlan = {
          preset,
          presetIdx: 2,
          mode: "2col",
          fontSize: cfg.fontSize,
          lineH: cfg.lineH,
          padTop: cfg.minRowH * 0.68,
          rows: measured.rows,
          totalTableH: Math.min(measured.totalH, availTableH),
          customerH: cust.totalH,
          bottomH,
        };
        break;
      }
    }
  }

  const plan = chosenPlan!;

  const drawTableHeaderBar = (barY: number, isTwoCol: boolean) => {
    const h = plan.preset.tableHeaderH;
    const textY = barY + h * 0.68;
    doc.setFillColor(15, 23, 42);

    if (!isTwoCol) {
      doc.rect(10, barY, 190, h, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(plan.presetIdx === 0 ? 7.5 : 6.7);
      doc.setTextColor(255, 255, 255);
      doc.text("DESCRIÇÃO DO ITEM / SERVIÇO", 13, textY);
      doc.text("QTD", 115, textY);
      doc.text("V. UNITÁRIO", 138, textY);
      doc.text("V. TOTAL", 170, textY);
    } else {
      doc.rect(10, barY, 93.5, h, "F");
      doc.rect(106.5, barY, 93.5, h, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.9);
      doc.setTextColor(255, 255, 255);
      doc.text("ITEM / DESCRIÇÃO", 12, textY);
      doc.text("QTD", 72, textY);
      doc.text("TOTAL", 101.5, textY, { align: "right" });

      doc.text("ITEM / DESCRIÇÃO", 108.5, textY);
      doc.text("QTD", 168.5, textY);
      doc.text("TOTAL", 198, textY, { align: "right" });
    }
  };

  const drawSummaryAndFooter = (calcY: number, label: ReceiptViaLabel) => {
    const p = plan.preset;
    const calcBoxX = 120;
    const topBoxHeight = p.topBoxBaseH + (useMotoboy ? p.motoboyRowH : 0);

    doc.setFillColor(248, 250, 252);
    doc.rect(calcBoxX, calcY, 80, topBoxHeight, "F");
    doc.setDrawColor(226, 232, 240);
    doc.rect(calcBoxX, calcY, 80, topBoxHeight, "D");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(p.summaryFont);
    doc.setTextColor(71, 85, 105);

    let calcRowY = calcY + p.topBoxBaseH * 0.7;
    doc.text("Subtotal:", calcBoxX + 3, calcRowY);
    doc.text(formatReceiptCurrency(subtotal), calcBoxX + 77, calcRowY, { align: "right" });

    if (useMotoboy) {
      calcRowY += p.motoboyRowH;
      doc.text("Motoboy:", calcBoxX + 3, calcRowY);
      doc.text(formatReceiptCurrency(motoboyCost), calcBoxX + 77, calcRowY, { align: "right" });
    }

    let blockY = calcY + topBoxHeight + p.cardGapTop;
    const textOffset = p.cardH * 0.69;

    const hasReceivedBreakdown = Number(amountReceived || 0) > 0;
    const safeReceived = Number(amountReceived || 0);
    const safeChange = Math.max(0, Number(changeAmount ?? (safeReceived - finalTotalValue)));

    const isBudgetDoc = String(docTitle || "").toUpperCase().includes("ORÇAMENTO");
    const chosenMethodLabel = formatPaymentMethodPdfLabel(paymentMethod, isBudgetDoc);

    const cards: Array<{
      bg: [number, number, number];
      border: [number, number, number];
      text: [number, number, number];
      label: string;
      val?: number;
      textVal?: string;
    }> = [
      {
        bg: [240, 253, 244],
        border: [34, 197, 94],
        text: [21, 128, 61],
        label: "VALOR TOTAL:",
        val: finalTotalValue,
      },
      hasReceivedBreakdown
        ? {
            bg: [239, 246, 255],
            border: [59, 130, 246],
            text: [30, 58, 138],
            label: "Valor Recebido:",
            val: safeReceived,
          }
        : {
            bg: [255, 247, 237],
            border: [249, 115, 22],
            text: [194, 65, 12],
            label: "Sinal Pago:",
            val: downPayment,
          },
      hasReceivedBreakdown
        ? {
            bg: [236, 253, 245],
            border: [16, 185, 129],
            text: [4, 120, 87],
            label: "Troco:",
            val: safeChange,
          }
        : {
            bg: [239, 246, 255],
            border: [59, 130, 246],
            text: [30, 58, 138],
            label: "Resta:",
            val: balanceDue,
          },
      {
        bg: [254, 242, 242],
        border: [250, 128, 114],
        text: [153, 27, 27],
        label: "Desconto:",
        val: discount,
      },
      {
        bg: [224, 242, 254],
        border: [14, 165, 233],
        text: [3, 105, 161],
        label: "FORMA DE PAGAMENTO:",
        textVal: chosenMethodLabel,
      },
    ];

    cards.forEach((c, cIdx) => {
      doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
      doc.rect(calcBoxX, blockY, 80, p.cardH, "F");
      doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
      doc.rect(calcBoxX, blockY, 80, p.cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(c.textVal ? Math.min(p.cardFont, 7.2) : p.cardFont);
      doc.setTextColor(c.text[0], c.text[1], c.text[2]);
      doc.text(c.label, calcBoxX + 3, blockY + textOffset);
      doc.text(
        c.textVal ? c.textVal : formatReceiptCurrency(c.val ?? 0),
        calcBoxX + 77,
        blockY + textOffset,
        { align: "right" }
      );
      if (cIdx < cards.length - 1) {
        blockY += p.cardH + p.cardGap;
      }
    });

    if (hasImages) {
      const imgWidth = p.imgH >= 20 ? 45 : 36;
      const imgHeight = p.imgH;

      safePreloadedBase64s.slice(0, 2).forEach((base64Data, imgIndex) => {
        const shiftX = imgIndex * (imgWidth + 3);
        const startX = 10 + shiftX;

        doc.setFillColor(248, 250, 252);
        doc.rect(startX, calcY, imgWidth, imgHeight, "F");
        doc.setDrawColor(226, 232, 240);
        doc.rect(startX, calcY, imgWidth, imgHeight, "D");

        try {
          doc.addImage(
            base64Data,
            getImageFormat(base64Data),
            startX + 1,
            calcY + 1,
            imgWidth - 2,
            imgHeight - 2,
            undefined,
            "FAST"
          );
        } catch {
          doc.setTextColor(220, 38, 38);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(6);
          doc.text("Erro imagem.", startX + 2, calcY + imgHeight / 2);
        }
      });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(p.imgH >= 20 ? 6.4 : 5.8);
      doc.setTextColor(15, 23, 42);
      doc.text("COMPROVAÇÃO VISUAL DO SERVIÇO", 10, calcY + imgHeight + p.imgLabelGap);

      drawModernReceiptFooter({
        doc,
        startY: calcY + imgHeight + p.imgLabelGap + 1.4,
        companyPhone: company?.phone,
        viaLabel: label,
        compact: true,
        boxHeight: p.footerH,
      });
    } else {
      const chosenMethod = formatPaymentMethodPdfLabel(paymentMethod, isBudgetDoc);
      const pixKeyStr = company?.pixKey || "Chave PIX cadastrada no sistema";
      const pixH = p.pixH;

      doc.setFillColor(240, 249, 255);
      doc.roundedRect(10, calcY, 105, pixH, 1.5, 1.5, "F");
      doc.setDrawColor(186, 230, 253);
      doc.setLineWidth(0.28);
      doc.roundedRect(10, calcY, 105, pixH, 1.5, 1.5, "D");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(pixH >= 10 ? 6.4 : 5.8);
      doc.setTextColor(12, 74, 110);
      doc.text(`FORMA DE PAGAMENTO: ${chosenMethod}`, 13, calcY + pixH * 0.36);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(pixH >= 10 ? 6.1 : 5.6);
      doc.setTextColor(51, 65, 85);
      const benefText = `Benef.: ${(company?.tradingName || "Empresa").substring(0, 26)}`;
      doc.text(benefText, 112, calcY + pixH * 0.36, { align: "right" });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(pixH >= 10 ? 6.3 : 5.7);
      doc.setTextColor(15, 23, 42);
      const truncatedPix = pixKeyStr.length > 52 ? pixKeyStr.substring(0, 49) + "..." : pixKeyStr;
      doc.text(`PIX: ${truncatedPix}`, 13, calcY + pixH * 0.74);

      drawModernReceiptFooter({
        doc,
        startY: calcY + pixH + p.pixGap,
        companyPhone: company?.phone,
        viaLabel: label,
        compact: true,
        boxHeight: p.footerH,
      });
    }
  };

  const drawCopy = (yOffset: number, label: ReceiptViaLabel) => {
    const p = plan.preset;
    const headerBottomY = drawModernReceiptHeader({
      doc,
      yOffset,
      company,
      companyLogoBase64,
      docTitle,
      formattedDate,
      formattedDocId,
      viaLabel: label,
      isDelivery,
      showPixInHeader,
    });

    const customerBottomY = drawModernCustomerBlock({
      doc,
      startY: headerBottomY + p.gapAfterHeader,
      clientName,
      clientPhone,
      isDelivery,
      deliveryAddress,
      orderDate,
      deliveryDate,
      compact: p.customerCompact,
    });

    const tableHeaderY = customerBottomY + p.gapAfterCustomer;
    drawTableHeaderBar(tableHeaderY, plan.mode === "2col");

    let itemY = tableHeaderY + p.tableHeaderH;

    if (plan.mode === "1col") {
      plan.rows.forEach(({ item, lines, rowH }, idx) => {
        if (idx % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, itemY, 190, rowH, "F");
        }

        doc.setFont("helvetica", "normal");
        doc.setFontSize(plan.fontSize);
        doc.setTextColor(15, 23, 42);
        lines.forEach((line, lineIdx) => {
          doc.text(line, 13, itemY + plan.padTop + lineIdx * plan.lineH);
        });
        doc.text(String(item.quantity), 115, itemY + plan.padTop);
        doc.text(formatReceiptCurrency(item.unitValue), 138, itemY + plan.padTop);
        doc.text(formatReceiptCurrency(item.totalValue), 170, itemY + plan.padTop);

        itemY += rowH;
      });

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.3);
      doc.line(10, itemY, 200, itemY);
    } else {
      const halfCount = Math.ceil(plan.rows.length / 2);
      for (let i = 0; i < halfCount; i++) {
        const left = plan.rows[i];
        const right = plan.rows[i + halfCount];
        const rowH = Math.max(left?.rowH || 0, right?.rowH || 0);

        if (i % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, itemY, 93.5, rowH, "F");
          if (right) {
            doc.rect(106.5, itemY, 93.5, rowH, "F");
          }
        }

        doc.setFont("helvetica", "normal");
        doc.setFontSize(plan.fontSize);
        doc.setTextColor(15, 23, 42);

        if (left) {
          left.lines.forEach((line, lIdx) => {
            doc.text(line, 12, itemY + plan.padTop + lIdx * plan.lineH);
          });
          doc.text(String(left.item.quantity), 72, itemY + plan.padTop);
          doc.text(formatReceiptCurrency(left.item.totalValue), 101.5, itemY + plan.padTop, { align: "right" });
        }

        if (right) {
          right.lines.forEach((line, lIdx) => {
            doc.text(line, 108.5, itemY + plan.padTop + lIdx * plan.lineH);
          });
          doc.text(String(right.item.quantity), 168.5, itemY + plan.padTop);
          doc.text(formatReceiptCurrency(right.item.totalValue), 198, itemY + plan.padTop, { align: "right" });
        }

        itemY += rowH;
      }

      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.3);
      doc.line(10, itemY, 103.5, itemY);
      doc.line(106.5, itemY, 200, itemY);
    }

    const maxBottomAllowedY = yOffset + HALF_BUDGET_H - plan.bottomH;
    const isClassicComfortable =
      plan.presetIdx === 0 &&
      plan.mode === "1col" &&
      safeItems.length <= 4 &&
      plan.totalTableH <= 20;

    const preferredCalcY = isClassicComfortable
      ? Math.max(itemY + p.gapAfterTable, tableHeaderY + 28)
      : itemY + p.gapAfterTable;

    const calcY = Math.min(preferredCalcY, maxBottomAllowedY);
    drawSummaryAndFooter(calcY, label);
  };

  // Single A4 Portrait Page with 2 Complete Copies
  drawCopy(3.5, "VIA DO CLIENTE");
  drawCutDivider(doc, 148.5);
  drawCopy(152.0, "VIA DA GRÁFICA / PRODUÇÃO");
}

export interface SingleCopyBudgetPdfParams {
  doc: jsPDF;
  company?: CompanyProfile | null;
  companyLogoBase64?: string | null;
  formattedDate: string;
  formattedDocId: string;
  isDelivery?: boolean;
  clientName: string;
  clientPhone?: string;
  deliveryAddress?: string;
  orderDate?: string;
  items: ReceiptPdfItem[];
  subtotal?: number;
  useMotoboy?: boolean;
  motoboyCost?: number;
  finalTotalValue: number;
  discount?: number;
  paymentMethod?: string;
  paymentConditionsText?: string;
  validityDays?: number;
  notes?: string;
  preloadedBase64s?: string[];
}

/**
 * Generates a modern single-copy A4 Portrait (210mm x 297mm) Budget ("ORÇAMENTO") PDF
 * matching the exact CMYK visual design of the Sale Receipt, with:
 * - Prominent "ORÇAMENTO" seal title and "VÁLIDO ATÉ 10 DIAS" badge
 * - NO second copy and NO scissors/cut line
 * - NO "Sinal Pago" / "Resta" boxes (only VALOR TOTAL, optional Motoboy/Discount, and payment conditions)
 * - Full item descriptions with measurements (auto-wrapping, never truncated)
 */
export function drawSingleCopyBudgetPdf(params: SingleCopyBudgetPdfParams): void {
  const {
    doc,
    company,
    companyLogoBase64,
    formattedDate,
    formattedDocId,
    isDelivery = false,
    clientName,
    clientPhone,
    deliveryAddress,
    orderDate,
    items,
    subtotal,
    useMotoboy = false,
    motoboyCost = 0,
    finalTotalValue,
    discount = 0,
    paymentMethod,
    paymentConditionsText,
    validityDays = 10,
    notes,
    preloadedBase64s,
  } = params;

  const pageWidth = 210;
  const pageHeight = 297;
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageWidth, pageHeight, "F");

  const safeFinalTotal = Number.isFinite(Number(finalTotalValue)) ? Number(finalTotalValue) : 0;
  const safeSubtotal = Number.isFinite(Number(subtotal)) ? Number(subtotal) : safeFinalTotal;
  const safeMotoboy = Number.isFinite(Number(motoboyCost)) ? Math.max(0, Number(motoboyCost)) : 0;
  const safeDiscount = Number.isFinite(Number(discount)) ? Math.max(0, Number(discount)) : 0;

  let rawItemsList: any = items;
  if (typeof rawItemsList === "string") {
    try {
      rawItemsList = JSON.parse(rawItemsList);
    } catch {
      rawItemsList = [];
    }
  }
  if (!Array.isArray(rawItemsList)) rawItemsList = [];

  const safeItems: ReceiptPdfItem[] = rawItemsList.length > 0
    ? rawItemsList.map((it: any, idx: number) => {
        const desc =
          it?.description ||
          it?.materialName ||
          it?.nome ||
          it?.name ||
          it?.servico ||
          it?.produto ||
          `Item #${idx + 1}`;
        const qty = Math.max(1, Number(it?.quantity ?? it?.qtd ?? it?.quantidade) || 1);
        const tot = Number(it?.totalValue ?? it?.total ?? it?.itemTotal ?? it?.valorTotal) || 0;
        const unit =
          Number(it?.unitValue ?? it?.unitPrice ?? it?.precoUnitario ?? it?.valorUnitario) ||
          (qty > 0 && tot > 0 ? tot / qty : tot);
        return {
          description: String(desc),
          quantity: qty,
          unitValue: Number((Number.isFinite(unit) ? unit : 0).toFixed(2)),
          totalValue: Number((tot > 0 ? tot : qty * unit).toFixed(2)),
        };
      })
    : [
        {
          description: "Orçamento de Serviços / Produtos",
          quantity: 1,
          unitValue: safeFinalTotal || safeSubtotal || 0,
          totalValue: safeFinalTotal || safeSubtotal || 0,
        },
      ];

  const validDays = Math.max(1, Math.round(Number(validityDays) || 10));
  const validityBadge = `VÁLIDO ATÉ ${validDays} DIAS`;

  const resolvedEmissionDate = orderDate || new Date().toISOString().split("T")[0];
  let expiryBr = "";
  try {
    const base = new Date(`${resolvedEmissionDate.split("T")[0]}T12:00:00`);
    if (!isNaN(base.getTime())) {
      base.setDate(base.getDate() + validDays);
      expiryBr = base.toLocaleDateString("pt-BR");
    }
  } catch {
    expiryBr = "";
  }
  const validityLine = expiryBr ? `${validDays} dias (até ${expiryBr})` : `${validDays} dias`;

  // 1. Header — same joyful CMYK design as Recibo de Venda, with "ORÇAMENTO" + "VÁLIDO ATÉ 10 DIAS"
  const yOffset = 4;
  const headerBottomY = drawModernReceiptHeader({
    doc,
    yOffset,
    company,
    companyLogoBase64,
    docTitle: "ORÇAMENTO",
    formattedDate,
    formattedDocId,
    viaLabel: "VIA DO CLIENTE",
    isDelivery,
    badgeOverrideText: validityBadge,
    badgeColorOverride: [217, 119, 6], // amber-600
    viaPillOverrideText: "VIA ÚNICA • A4",
  });

  // 2. Customer Block with prominent Validity info
  const customerBottomY = drawModernCustomerBlock({
    doc,
    startY: headerBottomY + 3.0,
    clientName,
    clientPhone,
    isDelivery,
    deliveryAddress,
    orderDate: resolvedEmissionDate,
    validityText: validityLine,
  });

  // 3. Measure Footer + Summary reserve so table auto-scales cleanly inside 1 A4 Portrait page
  const safeImages = Array.isArray(preloadedBase64s) ? preloadedBase64s.filter(Boolean) : [];
  const cleanNotes = String(notes || "").trim();
  const hasNotes = cleanNotes.length > 0;

  const footerH = 26.5;
  const maxFooterY = pageHeight - 6 - footerH; // 264.5..291.0 (safety limit for many items)
  const showSubtotalRow = (useMotoboy && safeMotoboy > 0) || safeDiscount > 0;
  const rightTopBoxH = showSubtotalRow ? 6.5 + (useMotoboy && safeMotoboy > 0 ? 4.8 : 0) + (safeDiscount > 0 ? 4.8 : 0) : 0;
  const rightTotalCardH = 10.5;
  const rightPayCardH = 8.8;
  const rightSummaryH = (rightTopBoxH > 0 ? rightTopBoxH + 2.0 : 0) + rightTotalCardH + 2.0 + rightPayCardH;

  const leftCondH = 21.5;
  const imgW = 48;
  const imgH = 24;
  const sketchesToDraw = safeImages.slice(0, 4);
  const sketchRows = sketchesToDraw.length > 0 ? Math.ceil(sketchesToDraw.length / 2) : 0;
  const leftImagesH = sketchRows > 0 ? sketchRows * imgH + Math.max(0, sketchRows - 1) * 3.0 + 5.5 : 0;
  const noteLines = hasNotes ? (doc.splitTextToSize(cleanNotes, 102) as string[]).slice(0, 4) : [];
  const leftNotesH = hasNotes ? 6.5 + noteLines.length * 3.6 : 0;
  const leftBlockH =
    leftCondH +
    (leftNotesH > 0 ? leftNotesH + 2.5 : 0) +
    (leftImagesH > 0 ? leftImagesH + 2.5 : 0);

  const summaryBlockH = Math.max(rightSummaryH, leftBlockH, 26);

  const tableHeaderY = customerBottomY + 4.0;
  const tableHeaderH = 7.4;
  const maxTableEndY = maxFooterY - 5.5 - summaryBlockH - 5.0;
  const availableTableH = Math.max(40, maxTableEndY - (tableHeaderY + tableHeaderH));

  // Auto-fit typography for full item descriptions (never truncated!)
  const colDescW = 98;
  const tierCandidates = [
    { fontSize: 8.6, lineH: 3.9, padY: 3.2, minRowH: 8.0 },
    { fontSize: 8.0, lineH: 3.6, padY: 2.6, minRowH: 6.8 },
    { fontSize: 7.4, lineH: 3.3, padY: 2.2, minRowH: 6.0 },
    { fontSize: 6.8, lineH: 3.0, padY: 1.8, minRowH: 5.2 },
    { fontSize: 6.1, lineH: 2.7, padY: 1.4, minRowH: 4.5 },
    { fontSize: 5.4, lineH: 2.4, padY: 1.1, minRowH: 3.9 },
  ];

  let chosenTier = tierCandidates[tierCandidates.length - 1];
  let measuredRows: Array<{ item: ReceiptPdfItem; lines: string[]; rowH: number }> = [];

  for (const tier of tierCandidates) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(tier.fontSize);
    let totalH = 0;
    const rows = safeItems.map((item) => {
      const desc = String(item.description || "Sem descrição");
      const rawLines = (doc.splitTextToSize(desc, colDescW) as string[]).filter(Boolean);
      const lines = rawLines.length > 0 ? rawLines : ["Sem descrição"];
      const rowH = Math.max(tier.minRowH, lines.length * tier.lineH + tier.padY);
      totalH += rowH;
      return { item, lines, rowH };
    });
    chosenTier = tier;
    measuredRows = rows;
    if (totalH <= availableTableH) break;
  }

  // Table header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(10, tableHeaderY, 190, tableHeaderH, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(255, 255, 255);
  const thTextY = tableHeaderY + tableHeaderH * 0.66;
  doc.text("#", 13.5, thTextY);
  doc.text("DESCRIÇÃO DO ITEM / MEDIDAS", 22, thTextY);
  doc.text("QTD", 128, thTextY, { align: "center" });
  doc.text("V. UNITÁRIO", 160, thTextY, { align: "right" });
  doc.text("V. TOTAL", 197, thTextY, { align: "right" });

  // Table rows
  let itemY = tableHeaderY + tableHeaderH;
  measuredRows.forEach(({ item, lines, rowH }, idx) => {
    if (itemY + rowH > maxTableEndY + 2) {
      return; // Safety guard against overflow onto a second page
    }
    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(10, itemY, 190, rowH, "F");
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(10, itemY + rowH, 200, itemY + rowH);

    const textBaseY = itemY + chosenTier.padY * 0.55 + chosenTier.lineH * 0.72;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(chosenTier.fontSize);
    doc.setTextColor(71, 85, 105);
    doc.text(String(idx + 1), 13.5, textBaseY);

    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    lines.forEach((line, lIdx) => {
      doc.text(line, 22, textBaseY + lIdx * chosenTier.lineH);
    });

    doc.setFont("helvetica", "bold");
    doc.text(String(item.quantity), 128, textBaseY, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(formatReceiptCurrency(item.unitValue), 160, textBaseY, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(formatReceiptCurrency(item.totalValue), 197, textBaseY, { align: "right" });

    itemY += rowH;
  });

  // Bottom border of table
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(10, itemY, 200, itemY);

  // Keep summary neatly grouped right beneath the items table (no giant blank gap)
  const summaryY = Math.min(itemY + 6.0, maxFooterY - 5.5 - summaryBlockH);

  // 4. LEFT SIDE: Payment Conditions / PIX / Validity Notice + Optional Notes/Images
  let leftCursorY = summaryY;
  const leftW = 104;
  const resolvedPayMethodText =
    paymentConditionsText ||
    formatPaymentMethodPdfLabel(paymentMethod, true);

  doc.setFillColor(240, 249, 255); // sky-50
  doc.roundedRect(10, leftCursorY, leftW, leftCondH, 2.0, 2.0, "F");
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(0.35);
  doc.roundedRect(10, leftCursorY, leftW, leftCondH, 2.0, 2.0, "D");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(3, 105, 161);
  doc.text("CONDIÇÕES DE PAGAMENTO E VALIDADE", 14, leftCursorY + 5.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.9);
  doc.setTextColor(15, 23, 42);
  const payCondLines = (doc.splitTextToSize(resolvedPayMethodText, leftW - 8) as string[]).slice(0, 2);
  payCondLines.forEach((ln, i) => {
    doc.text(ln, 14, leftCursorY + 9.4 + i * 3.2);
  });

  const pixY = leftCursorY + (payCondLines.length > 1 ? 15.8 : 13.6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.6);
  doc.setTextColor(51, 65, 85);
  const pixKeyStr = company?.pixKey ? `PIX: ${String(company.pixKey).slice(0, 44)}` : "Consulte nossa chave PIX ao aprovar.";
  doc.text(pixKeyStr, 14, pixY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.3);
  doc.setTextColor(180, 83, 9);
  doc.text(`* Proposta válida por ${validDays} dias${expiryBr ? ` (até ${expiryBr})` : ""}.`, 14, leftCursorY + 19.6);

  leftCursorY += leftCondH + 2.5;

  if (hasNotes && noteLines.length > 0) {
    doc.setFillColor(254, 252, 232); // yellow-50
    doc.roundedRect(10, leftCursorY, leftW, leftNotesH, 1.6, 1.6, "F");
    doc.setDrawColor(250, 204, 21);
    doc.setLineWidth(0.3);
    doc.roundedRect(10, leftCursorY, leftW, leftNotesH, 1.6, 1.6, "D");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    doc.setTextColor(133, 77, 14);
    doc.text("OBSERVAÇÕES:", 13.5, leftCursorY + 4.3);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(30, 41, 59);
    noteLines.forEach((ln, i) => {
      doc.text(ln, 13.5, leftCursorY + 7.9 + i * 3.4);
    });
    leftCursorY += leftNotesH + 2.5;
  }

  if (sketchesToDraw.length > 0) {
    sketchesToDraw.forEach((base64Data, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const sx = 10 + col * (imgW + 4);
      const sy = leftCursorY + row * (imgH + 3.0);
      doc.setFillColor(255, 255, 255);
      doc.rect(sx, sy, imgW, imgH, "F");
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      doc.rect(sx, sy, imgW, imgH, "D");
      try {
        doc.addImage(base64Data, getImageFormat(base64Data), sx + 0.8, sy + 0.8, imgW - 1.6, imgH - 1.6, undefined, "FAST");
      } catch {
        doc.setFontSize(6);
        doc.setTextColor(100, 116, 139);
        doc.text("Esboço anexado", sx + 6, sy + 12);
      }
    });
    const gridBottomY = leftCursorY + sketchRows * imgH + Math.max(0, sketchRows - 1) * 3.0;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    doc.text("ESBOÇO / DESENHO DE REFERÊNCIA", 10, gridBottomY + 3.6);
    leftCursorY = gridBottomY + 5.5;
  }

  // 5. RIGHT SIDE: Clean Total Box (NO "Sinal Pago", NO "Resta")
  const rx = 119;
  const rw = 81;
  let ry = summaryY;

  if (showSubtotalRow) {
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(rx, ry, rw, rightTopBoxH, 1.5, 1.5, "F");
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(rx, ry, rw, rightTopBoxH, 1.5, 1.5, "D");

    let rowCursor = ry + 4.4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    doc.text("Subtotal:", rx + 4, rowCursor);
    doc.text(formatReceiptCurrency(safeSubtotal), rx + rw - 4, rowCursor, { align: "right" });

    if (useMotoboy && safeMotoboy > 0) {
      rowCursor += 4.8;
      doc.text("Frete / Motoboy:", rx + 4, rowCursor);
      doc.text(formatReceiptCurrency(safeMotoboy), rx + rw - 4, rowCursor, { align: "right" });
    }
    if (safeDiscount > 0) {
      rowCursor += 4.8;
      doc.setTextColor(153, 27, 27);
      doc.text("Desconto:", rx + 4, rowCursor);
      doc.text(`- ${formatReceiptCurrency(safeDiscount)}`, rx + rw - 4, rowCursor, { align: "right" });
    }
    ry += rightTopBoxH + 2.0;
  }

  // VALOR TOTAL (highlighted emerald card)
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(rx, ry, rw, rightTotalCardH, 1.8, 1.8, "F");
  doc.setDrawColor(34, 197, 94);
  doc.setLineWidth(0.5);
  doc.roundedRect(rx, ry, rw, rightTotalCardH, 1.8, 1.8, "D");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.4);
  doc.setTextColor(21, 128, 61);
  doc.text("VALOR TOTAL:", rx + 4, ry + 6.6);
  doc.setFontSize(10.8);
  doc.text(formatReceiptCurrency(safeFinalTotal), rx + rw - 4, ry + 6.9, { align: "right" });
  ry += rightTotalCardH + 2.0;

  // FORMA DE PAGAMENTO (highlighted sky-blue card)
  doc.setFillColor(224, 242, 254);
  doc.roundedRect(rx, ry, rw, rightPayCardH, 1.6, 1.6, "F");
  doc.setDrawColor(14, 165, 233);
  doc.setLineWidth(0.35);
  doc.roundedRect(rx, ry, rw, rightPayCardH, 1.6, 1.6, "D");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.6);
  doc.setTextColor(3, 105, 161);
  doc.text("FORMA DE PAGAMENTO:", rx + 4, ry + 3.6);
  doc.setFontSize(7.2);
  doc.setTextColor(12, 74, 110);
  const shortPayLabel = String(formatPaymentMethodPdfLabel(paymentMethod, true) || "A COMBINAR");
  const fittedPay = (doc.splitTextToSize(shortPayLabel, rw - 8) as string[])[0] || shortPayLabel;
  doc.text(fittedPay, rx + rw - 4, ry + 6.9, { align: "right" });

  const leftEndY = sketchesToDraw.length > 0 ? leftCursorY : leftCursorY - 2.5;
  const rightEndY = ry + rightPayCardH;
  const actualSummaryBottomY = Math.max(leftEndY, rightEndY);
  const footerY = Math.min(maxFooterY, actualSummaryBottomY + 5.5);

  // 6. Modern full-width footer matching Recibo de Venda
  drawModernReceiptFooter({
    doc,
    startY: footerY,
    companyPhone: company?.phone,
    viaLabel: "VIA DO CLIENTE",
    fullWidth: true,
    boxHeight: footerH,
  });

  // Subtle non-fiscal budget disclaimer directly beneath the footer
  doc.setFont("helvetica", "italic");
  doc.setFontSize(5.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Este documento é um ORÇAMENTO sem valor fiscal • Válido até ${validDays} dias após a emissão.`,
    105,
    Math.min(pageHeight - 2.6, footerY + footerH + 3.4),
    { align: "center" }
  );
}

/**
 * Converts a dark-theme blueprint sketch canvas PNG into a clean pure-white
 * background PNG with high-contrast dark/vivid strokes for A4 printing.
 */
export function convertSketchToWhiteBackgroundPng(dataUrl: string): Promise<string | null> {
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/")) {
    return Promise.resolve(null);
  }

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(val);
      }
    };
    const timer = window.setTimeout(() => finish(dataUrl), 2500);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 1;
        const h = img.naturalHeight || img.height || 1;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(dataUrl);
          return;
        }

        // Start with pure white background for transparent areas
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);

        const imgData = ctx.getImageData(0, 0, w, h);
        const d = imgData.data;

        for (let i = 0; i < d.length; i += 4) {
          const r = d[i];
          const g = d[i + 1];
          const b = d[i + 2];
          const a = d[i + 3];

          if (a < 20) {
            d[i] = 255;
            d[i + 1] = 255;
            d[i + 2] = 255;
            d[i + 3] = 255;
            continue;
          }

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;

          // Detect dark blueprint background (#060d1f) and grid lines (#122344) + subtle anti-alias
          const isDarkCanvasBg = r < 42 && g < 58 && b < 95 && (b >= r - 2);
          const isVeryDarkNeutral = lum < 52 && sat < 0.35;
          if (isDarkCanvasBg || isVeryDarkNeutral) {
            d[i] = 255;
            d[i + 1] = 255;
            d[i + 2] = 255;
            d[i + 3] = 255;
            continue;
          }

          // Pure white / very light neutral text & strokes -> crisp dark slate for print readability
          if (lum > 185 && sat < 0.22) {
            d[i] = 15;
            d[i + 1] = 23;
            d[i + 2] = 42;
            d[i + 3] = 255;
            continue;
          }

          // Colored neon strokes (amber/cyan/pink/etc.) -> deepen slightly so they stand out sharply on white
          if (sat >= 0.22 && lum > 110) {
            d[i] = Math.max(0, Math.round(r * 0.68));
            d[i + 1] = Math.max(0, Math.round(g * 0.62));
            d[i + 2] = Math.max(0, Math.round(b * 0.62));
            d[i + 3] = 255;
          }
        }

        ctx.putImageData(imgData, 0, 0);
        finish(canvas.toDataURL("image/png"));
      } catch {
        finish(dataUrl);
      }
    };
    img.onerror = () => finish(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Reliable PDF download helper (Blob + <a download> with doc.save fallback)
 * that works across desktop, mobile browsers, and iframe previews.
 */
export function savePdfDocument(doc: jsPDF, fileName: string): boolean {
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
      } catch {
        // ignore
      }
      URL.revokeObjectURL(blobUrl);
    }, 2500);
    return true;
  } catch (blobErr) {
    console.warn("Download via Blob falhou, tentando doc.save:", blobErr);
  }
  try {
    doc.save(fileName);
    return true;
  } catch (saveErr) {
    console.error("Erro ao salvar PDF:", saveErr);
    return false;
  }
}
