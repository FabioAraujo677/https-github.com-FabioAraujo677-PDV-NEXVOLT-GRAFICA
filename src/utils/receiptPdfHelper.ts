import type jsPDF from "jspdf";
import type { CompanyProfile } from "../types";

export interface ReceiptHeaderParams {
  doc: jsPDF;
  yOffset: number;
  company?: CompanyProfile | null;
  companyLogoBase64?: string | null;
  docTitle: string; // "RECIBO DE VENDA" | "ORÇAMENTO"
  formattedDate: string;
  formattedDocId: string;
  viaLabel: "VIA DO CLIENTE" | "VIA DA EMPRESA";
  isDelivery: boolean;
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
}

export interface ReceiptFooterParams {
  doc: jsPDF;
  startY: number;
  companyPhone?: string;
  viaLabel: "VIA DO CLIENTE" | "VIA DA EMPRESA";
  compact?: boolean;
  fullWidth?: boolean;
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
  // Cyan badge icon
  doc.setFillColor(6, 182, 212); // cyan-500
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
  doc.triangle(
    x + 0.45,
    y - 0.75,
    x + 2.25,
    y - 0.75,
    x + 1.35,
    y + 0.55,
    "F"
  );
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 1.35, y - 1.25, 0.42, "F");
}

function drawClockIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(245, 158, 11); // amber-500
  doc.circle(x + 1.35, y - 0.85, 1.35, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.32);
  doc.line(x + 1.35, y - 0.85, x + 1.35, y - 1.65);
  doc.line(x + 1.35, y - 0.85, x + 2.0, y - 0.65);
}

function drawTruckIcon(doc: jsPDF, x: number, y: number) {
  // Mini white delivery truck inside colored badge
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(x, y - 2.1, 2.7, 1.75, 0.25, 0.25, "F");
  doc.roundedRect(x + 2.75, y - 1.55, 1.25, 1.2, 0.2, 0.2, "F");
  doc.setFillColor(234, 88, 12); // cutout window tint
  doc.rect(x + 3.05, y - 1.32, 0.65, 0.5, "F");
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 0.8, y - 0.12, 0.42, "F");
  doc.circle(x + 3.25, y - 0.12, 0.42, "F");
}

function drawStoreIcon(doc: jsPDF, x: number, y: number) {
  // Mini white counter/store icon inside colored badge
  doc.setFillColor(255, 255, 255);
  doc.rect(x + 0.1, y - 2.1, 3.0, 0.75, "F");
  doc.rect(x + 0.35, y - 1.2, 2.5, 1.2, "F");
  doc.setFillColor(2, 132, 199);
  doc.rect(x + 1.25, y - 0.75, 0.7, 0.75, "F");
}

function drawSparkIcon(doc: jsPDF, x: number, y: number) {
  // 4-color CMYK micro cluster for joyful print-shop touch
  doc.setFillColor(6, 182, 212); // C
  doc.circle(x + 0.9, y - 1.35, 0.72, "F");
  doc.setFillColor(236, 72, 153); // M
  doc.circle(x + 2.25, y - 1.35, 0.72, "F");
  doc.setFillColor(250, 204, 21); // Y
  doc.circle(x + 1.58, y - 0.35, 0.72, "F");
}

function drawWhatsAppIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(22, 163, 74); // green-600
  doc.circle(x + 1.65, y - 0.9, 1.65, "F");
  doc.triangle(x + 0.15, y + 0.65, x + 0.55, y - 0.35, x + 1.35, y + 0.35, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.38);
  doc.line(x + 1.1, y - 1.55, x + 1.45, y - 1.55);
  doc.line(x + 1.15, y - 1.5, x + 1.85, y - 0.4);
  doc.line(x + 1.8, y - 0.4, x + 2.25, y - 0.58);
}

/**
 * Draws the vibrant modern CMYK print-shop header.
 * Returns the bottom Y coordinate of the header (typically yOffset + 34).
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
      // #E0F7FE (224,247,254) -> #FFFFFF (255,255,255)
      r = Math.round(224 + (255 - 224) * k);
      g = Math.round(247 + (255 - 247) * k);
      b = Math.round(254 + (255 - 254) * k);
    } else {
      const k = (t - 0.5) * 2;
      // #FFFFFF (255,255,255) -> #FCE7F3 (252,231,243)
      r = Math.round(255 + (252 - 255) * k);
      g = Math.round(255 + (231 - 255) * k);
      b = Math.round(255 + (243 - 255) * k);
    }
    doc.setFillColor(r, g, b);
    doc.rect(i * stepW, yOffset, stepW + 0.15, headerH, "F");
  }

  // Subtle decorative CMYK graphic shapes (clipped softly inside header visual feel)
  doc.setFillColor(207, 250, 254); // cyan-100
  doc.circle(6, yOffset + headerH - 4, 8, "F");
  doc.setFillColor(254, 249, 195); // yellow-100
  doc.circle(136, yOffset + 6, 7.5, "F");
  doc.setFillColor(251, 207, 232); // pink-200 subtle glow on far right
  doc.circle(204, yOffset + 28, 6.5, "F");

  // Top vibrant CMYK graphic stripe (2.2mm)
  doc.setFillColor(6, 182, 212); // Cyan
  doc.rect(0, yOffset, 56, 2.2, "F");
  doc.setFillColor(236, 72, 153); // Magenta
  doc.rect(56, yOffset, 56, 2.2, "F");
  doc.setFillColor(250, 204, 21); // Yellow
  doc.rect(112, yOffset, 56, 2.2, "F");
  doc.setFillColor(30, 41, 59); // Key (Deep Slate)
  doc.rect(168, yOffset, 42, 2.2, "F");

  // 2. Company Logo inside high-contrast crisp white rounded badge
  let startTextX = 11;
  const logoSource = companyLogoBase64 || null;
  if (logoSource) {
    try {
      const boxX = 10;
      const boxY = yOffset + 4.8;
      const boxSize = 24.4;
      // Subtle shadow frame
      doc.setFillColor(203, 213, 225);
      doc.roundedRect(boxX + 0.4, boxY + 0.4, boxSize, boxSize, 2.6, 2.6, "F");
      // Crisp white backing for high contrast
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(boxX, boxY, boxSize, boxSize, 2.6, 2.6, "F");
      doc.setDrawColor(14, 165, 233); // sky-500 border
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

  // 3. Company Details with colored vector icons (no address truncation!)
  const sealX = 140;
  const maxTextWidth = sealX - startTextX - 4.5;

  const tradingName = (company?.tradingName || "SISTEMA NÚCLEO").toUpperCase();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(tradingName.length > 26 ? 9.5 : 11);
  doc.setTextColor(15, 23, 42); // slate-900 high contrast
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

  // CNPJ/CPF + Phone on separate clean rows (or compact if address wraps to 2 lines and CNPJ exists)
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
  doc.text("Horário:", startTextX + 3.8, lineY);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);
  doc.text(`${openingTime} às ${closingTime}`, startTextX + 13.8, lineY);

  // 4. Right-Side Modern Seal Card
  const sealW = 60;
  const sealY = yOffset + 3.9;
  const sealH = 26.8;

  // Soft shadow
  doc.setFillColor(203, 213, 225);
  doc.roundedRect(sealX + 0.45, sealY + 0.45, sealW, sealH, 2.4, 2.4, "F");

  // White card body
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(sealX, sealY, sealW, sealH, 2.4, 2.4, "F");
  doc.setDrawColor(6, 182, 212); // cyan border
  doc.setLineWidth(0.45);
  doc.roundedRect(sealX, sealY, sealW, sealH, 2.4, 2.4, "D");

  // Vibrant top banner inside seal
  const isBudgetTitle = docTitle.toUpperCase().includes("ORÇAMENTO");
  if (isBudgetTitle) {
    doc.setFillColor(245, 158, 11); // vibrant amber
  } else {
    doc.setFillColor(14, 165, 233); // vibrant sky/cyan
  }
  doc.roundedRect(sealX, sealY, sealW, 6.4, 2.2, 2.2, "F");
  doc.rect(sealX, sealY + 4.2, sealW, 2.2, "F"); // flatten bottom corners of banner

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(255, 255, 255);
  doc.text(docTitle.toUpperCase(), sealX + sealW / 2, sealY + 4.5, { align: "center" });

  // Document Number & Date inside seal
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  doc.text("DATA:", sealX + 3, sealY + 10.6);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(formattedDate, sealX + 12.2, sealY + 10.6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(219, 39, 119); // pink-600 highlight for doc number
  doc.text(`#${formattedDocId}`, sealX + sealW - 3, sealY + 10.6, { align: "right" });

  // Thin divider line inside seal
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.22);
  doc.line(sealX + 2.8, sealY + 12.4, sealX + sealW - 2.8, sealY + 12.4);

  // Colored badge: ENTREGA vs RETIRADA NO BALCÃO
  const badgeX = sealX + 3;
  const badgeW = sealW - 6;
  const badgeY = sealY + 13.7;
  const badgeH = 5.5;

  if (isDelivery) {
    doc.setFillColor(234, 88, 12); // vibrant orange-600
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, "F");
    drawTruckIcon(doc, badgeX + 15.2, badgeY + 3.85);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    doc.setTextColor(255, 255, 255);
    doc.text("ENTREGA", badgeX + 21.0, badgeY + 3.85);
  } else {
    doc.setFillColor(2, 132, 199); // vibrant sky-600
    doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.4, 1.4, "F");
    drawStoreIcon(doc, badgeX + 6.8, badgeY + 3.85);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.9);
    doc.setTextColor(255, 255, 255);
    doc.text("RETIRADA NO BALCÃO", badgeX + 11.4, badgeY + 3.85);
  }

  // VIA DO CLIENTE / VIA DA EMPRESA sleek magenta pill at bottom of seal
  const viaY = sealY + 20.6;
  const viaH = 4.4;
  if (viaLabel === "VIA DO CLIENTE") {
    doc.setFillColor(236, 72, 153); // magenta-500
  } else {
    doc.setFillColor(99, 102, 241); // indigo-500
  }
  doc.roundedRect(badgeX, viaY, badgeW, viaH, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.4);
  doc.setTextColor(255, 255, 255);
  doc.text(viaLabel, sealX + sealW / 2, viaY + 3.1, { align: "center" });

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
 * Draws the clean customer info block with automatic highlighted delivery address row
 * whenever the order is marked as delivery or has a delivery address.
 * Returns the bottom Y coordinate of the customer block.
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
}: ReceiptCustomerBlockParams): number {
  const cleanAddr = (deliveryAddress || "").trim();
  const showDeliveryRow = isDelivery || cleanAddr.length > 0;
  const hasDates = !!orderDate || !!deliveryDate;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.1);
  const displayAddrText = cleanAddr || "Endereço não informado (Entrega por Motoboy)";
  const addrLines = showDeliveryRow
    ? (doc.splitTextToSize(displayAddrText, 140) as string[]).slice(0, 2)
    : [];

  const mainRowH = 8.4;
  const datesRowH = hasDates ? 4.8 : 0;
  const addrRowH = showDeliveryRow ? (addrLines.length > 1 ? 8.6 : 5.7) : 0;
  const totalH = mainRowH + datesRowH + addrRowH;

  // Outer soft rounded box
  doc.setFillColor(248, 250, 252); // slate-50
  doc.roundedRect(10, startY, 190, totalH, 1.6, 1.6, "F");
  doc.setDrawColor(203, 213, 225); // slate-300
  doc.setLineWidth(0.32);
  doc.roundedRect(10, startY, 190, totalH, 1.6, 1.6, "D");

  // Left vibrant cyan accent stripe
  doc.setFillColor(6, 182, 212);
  doc.roundedRect(10, startY, 1.6, totalH, 0.8, 0.8, "F");

  // Row 1: CLIENTE + CONTATO
  const r1Y = startY + 5.4;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(14, 116, 144); // cyan-700 label
  doc.text("CLIENTE:", 14, r1Y);
  doc.setTextColor(15, 23, 42);
  const safeClient = (clientName || "CONSUMIDOR FINAL").toUpperCase();
  const truncatedClient = safeClient.length > 46 ? safeClient.substring(0, 43) + "..." : safeClient;
  doc.text(truncatedClient, 28.5, r1Y);

  drawPhoneIcon(doc, 121, r1Y, [14, 165, 233]);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.4);
  doc.setTextColor(14, 116, 144);
  doc.text("CONTATO:", 125.2, r1Y);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);
  doc.text(clientPhone || "Não Informado", 141.5, r1Y);

  let cursorY = startY + mainRowH;

  // Optional Row 2: Order / Delivery Dates
  if (hasDates) {
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(12, cursorY, 198, cursorY);

    const r2Y = cursorY + 3.45;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text("DATA PEDIDO:", 14, r2Y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(formatBrDate(orderDate), 34.5, r2Y);

    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.text("PREVISÃO ENTREGA:", 121, r2Y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(formatBrDate(deliveryDate), 151.5, r2Y);

    cursorY += datesRowH;
  }

  // Automatic Highlighted Delivery Address Row
  if (showDeliveryRow) {
    doc.setFillColor(255, 247, 237); // warm orange-50 highlight
    doc.rect(11.6, cursorY, 188.2, addrRowH - 0.15, "F");
    // Left magenta/orange highlight bar for address row
    doc.setFillColor(234, 88, 12); // orange-600
    doc.rect(10, cursorY, 1.8, addrRowH, "F");

    doc.setDrawColor(253, 186, 116); // orange-300 top divider
    doc.setLineWidth(0.25);
    doc.line(11.6, cursorY, 199.8, cursorY);

    const addrTextY = cursorY + 3.75;
    drawPinIcon(doc, 13.8, addrTextY, [234, 88, 12]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(154, 52, 18); // orange-900
    doc.text("ENDEREÇO DE ENTREGA:", 17.8, addrTextY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.05);
    doc.setTextColor(30, 41, 59);
    addrLines.forEach((line, idx) => {
      doc.text(line, 51.2, addrTextY + idx * 3.15);
    });
  }

  return startY + totalH;
}

/**
 * Draws the warm, intuitive bottom-left footer beside the untouched financial calculation box
 * (or full-width in ClientesManager).
 */
export function drawModernReceiptFooter({
  doc,
  startY,
  companyPhone,
  viaLabel,
  compact = false,
  fullWidth = false,
}: ReceiptFooterParams): void {
  const boxX = 10;
  const boxW = fullWidth ? 190 : 105;
  const boxH = compact ? 22.5 : 30.5;

  // Soft warm rounded container
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(boxX, startY, boxW, boxH, 2, 2, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(boxX, startY, boxW, boxH, 2, 2, "D");

  // Top subtle CMYK micro bar inside card
  const thirdW = (boxW - 4) / 3;
  doc.setFillColor(6, 182, 212);
  doc.rect(boxX + 2, startY + 0.15, thirdW, 0.85, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(boxX + 2 + thirdW, startY + 0.15, thirdW, 0.85, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(boxX + 2 + thirdW * 2, startY + 0.15, thirdW, 0.85, "F");

  // Friendly thank-you message & quick notice
  const thanksY = startY + (compact ? 4.4 : 5.4);
  drawSparkIcon(doc, boxX + 3, thanksY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 6.6 : 7.2);
  doc.setTextColor(15, 23, 42);
  doc.text("Obrigado pela preferência!", boxX + 7.2, thanksY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 5.9 : 6.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    "Confira seu material no ato da entrega/retirada.",
    boxX + 7.2,
    thanksY + (compact ? 2.8 : 3.4)
  );

  // WhatsApp / Support pill with green icon
  const waPillY = startY + (compact ? 8.7 : 10.6);
  const waPillH = compact ? 4.6 : 5.3;
  const waPillW = fullWidth ? 95 : boxW - 6;

  doc.setFillColor(240, 253, 244); // emerald-50
  doc.roundedRect(boxX + 3, waPillY, waPillW, waPillH, 1.3, 1.3, "F");
  doc.setDrawColor(134, 239, 172); // green-300
  doc.setLineWidth(0.25);
  doc.roundedRect(boxX + 3, waPillY, waPillW, waPillH, 1.3, 1.3, "D");

  drawWhatsAppIcon(doc, boxX + 4.8, waPillY + waPillH / 2 + 0.9);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 6.1 : 6.6);
  doc.setTextColor(21, 128, 61); // green-700
  doc.text("WhatsApp / Suporte:", boxX + 9.4, waPillY + waPillH / 2 + 1.1);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(20, 83, 45); // green-900
  doc.text(companyPhone || "Não informado", boxX + (compact ? 33.5 : 35.5), waPillY + waPillH / 2 + 1.1);

  // Clean signature field + Receipt Date
  const sigLineY = startY + boxH - (compact ? 3.9 : 5.0);
  const mainSigLabel =
    viaLabel === "VIA DO CLIENTE"
      ? "Assinatura do Cliente / Recebedor"
      : "Assinatura da Empresa / Responsável";

  if (fullWidth) {
    // Two balanced signature lines + date on right
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.32);
    doc.line(boxX + 4, sigLineY, boxX + 74, sigLineY);
    doc.line(boxX + 82, sigLineY, boxX + 150, sigLineY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.setTextColor(71, 85, 105);
    doc.text("Assinatura do Emissor", boxX + 4, sigLineY + 3.0);
    doc.text("Assinatura do Cliente / Recebedor", boxX + 82, sigLineY + 3.0);

    doc.text("Data: ____/____/______", boxX + 156, sigLineY);
    doc.setFontSize(5.7);
    doc.text("Recebimento", boxX + 166, sigLineY + 3.0);
  } else {
    const sigEndX = boxX + boxW - 31;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.32);
    doc.line(boxX + 3, sigLineY, sigEndX, sigLineY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 5.7 : 6.1);
    doc.setTextColor(71, 85, 105);
    doc.text(mainSigLabel, boxX + 3, sigLineY + (compact ? 2.7 : 3.1));

    // Date field aligned to the right of the signature line
    const dateX = sigEndX + 3.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(compact ? 5.7 : 6.0);
    doc.setTextColor(51, 65, 85);
    doc.text("____/____/____", dateX, sigLineY - 0.15);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 5.3 : 5.7);
    doc.setTextColor(100, 116, 139);
    doc.text("Data recebimento", dateX, sigLineY + (compact ? 2.7 : 3.1));
  }
}
