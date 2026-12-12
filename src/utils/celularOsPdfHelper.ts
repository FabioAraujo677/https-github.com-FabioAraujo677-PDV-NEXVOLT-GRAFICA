import { jsPDF } from "jspdf";
import {
  CelularOsData,
  CompanyProfile,
  ProductSaleItem,
  Sale,
  getSaleSequenceNumber,
} from "../types";

export interface CelularOsPdfOptions {
  mode?: "download" | "print";
}

type OsViaLabel =
  | "VIA DO CLIENTE"
  | "VIA DA BANCADA / TÉCNICO"
  | "VIA DE CONTROLE / APARELHO";

const PHYSICAL_CHECKLIST_ITEMS = [
  "Arranhado",
  "Trincado",
  "Desligado",
  "Sem Bateria",
  "Sem Chip",
  "Sem Cartão",
] as const;

const formatBRL = (val: number): string => {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

const formatBrDate = (raw?: string): string => {
  if (!raw) return "A combinar";
  const clean = String(raw).split("T")[0];
  const parts = clean.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return clean;
};

const sanitizePhone = (raw?: string): string => {
  if (!raw) return "";
  return String(raw).split("::")[0].trim();
};

const escapeHtml = (raw: unknown): string =>
  String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function resolveOsData(sale: Sale): CelularOsData {
  if (sale.celularOsData) {
    return sale.celularOsData;
  }
  return {
    isCelularOs: true,
    deviceModel: "Aparelho não informado",
    deviceImei: "",
    hasInvoice: "Não",
    underWarranty: "Não",
    serviceWarranty: "90 dias",
    numericPassword: "",
    patternPoints: [],
    physicalChecklist: [],
    physicalOther: "",
    reportedDefect: sale.deliveryReason || "Não especificado",
  };
}

function getImageFormat(dataUrl: string): "JPEG" | "PNG" | "WEBP" {
  if (dataUrl.includes("image/png")) return "PNG";
  if (dataUrl.includes("image/webp")) return "WEBP";
  return "JPEG";
}

async function loadLogoBase64(logoUrl?: string | null): Promise<string> {
  if (!logoUrl) return "";
  if (logoUrl.startsWith("data:image/")) return logoUrl;
  try {
    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL("image/png"));
          } else {
            resolve("");
          }
        } catch {
          resolve("");
        }
      };
      img.onerror = () => resolve("");
      img.src = logoUrl;
    });
  } catch {
    return "";
  }
}

// Tiny vector icons (matching Gráfica PDF style; jsPDF helvetica does not render Unicode emojis)
function drawDocIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(6, 182, 212);
  doc.roundedRect(x, y - 1.9, 2.3, 2.3, 0.4, 0.4, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.24);
  doc.line(x + 0.5, y - 1.1, x + 1.8, y - 1.1);
  doc.line(x + 0.5, y - 0.5, x + 1.45, y - 0.5);
}

function drawPhoneIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(16, 185, 129);
  doc.circle(x + 1.15, y - 0.75, 1.15, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.3);
  doc.line(x + 0.75, y - 1.2, x + 1.0, y - 1.2);
  doc.line(x + 0.8, y - 1.15, x + 1.3, y - 0.35);
  doc.line(x + 1.25, y - 0.35, x + 1.6, y - 0.5);
}

function drawPinIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(236, 72, 153);
  doc.circle(x + 1.15, y - 1.1, 0.95, "F");
  doc.triangle(x + 0.4, y - 0.65, x + 1.9, y - 0.65, x + 1.15, y + 0.45, "F");
  doc.setFillColor(255, 255, 255);
  doc.circle(x + 1.15, y - 1.1, 0.35, "F");
}

function drawClockIcon(doc: jsPDF, x: number, y: number) {
  doc.setFillColor(245, 158, 11);
  doc.circle(x + 1.15, y - 0.75, 1.12, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.28);
  doc.line(x + 1.15, y - 0.75, x + 1.15, y - 1.4);
  doc.line(x + 1.15, y - 0.75, x + 1.7, y - 0.55);
}

function drawScissorsVectorIcon(doc: jsPDF, cx: number, cy: number) {
  doc.setDrawColor(71, 85, 105);
  doc.setLineWidth(0.3);
  doc.circle(cx, cy - 0.68, 0.56, "D");
  doc.circle(cx, cy + 0.68, 0.56, "D");
  doc.line(cx + 0.45, cy - 0.4, cx + 2.8, cy + 0.72);
  doc.line(cx + 0.45, cy + 0.4, cx + 2.8, cy - 0.72);
  doc.setFillColor(71, 85, 105);
  doc.circle(cx + 1.4, cy, 0.22, "F");
}

function drawCutDivider(doc: jsPDF, cutY: number): void {
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.32);
  for (let x = 8; x < 202; x += 4.2) {
    doc.line(x, cutY, Math.min(202, x + 2.3), cutY);
  }

  const pillW = 28;
  const pillH = 4.0;
  const pillX = 105 - pillW / 2;
  const pillY = cutY - pillH / 2;

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(pillX, pillY, pillW, pillH, 1.3, 1.3, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.22);
  doc.roundedRect(pillX, pillY, pillW, pillH, 1.3, 1.3, "D");

  drawScissorsVectorIcon(doc, pillX + 3.5, cutY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  doc.setTextColor(71, 85, 105);
  doc.text("Corte aqui", pillX + 8.6, cutY + 0.75);
}

interface CopyDensityPreset {
  headerH: number;
  clientH: number;
  techBoxH: number;
  tableHeaderH: number;
  rowPadTop: number;
  lineH: number;
  minRowH: number;
  fontSize: number;
  cardH: number;
  cardGap: number;
  topBoxH: number;
  cardGapTop: number;
  summaryFont: number;
  cardFont: number;
  gapAfterHeader: number;
  gapAfterClient: number;
  gapAfterTech: number;
  gapAfterTable: number;
  forceTwoCol: boolean;
}

const DENSITY_PRESETS: CopyDensityPreset[] = [
  {
    headerH: 22.8,
    clientH: 4.8,
    techBoxH: 23.6,
    tableHeaderH: 3.9,
    rowPadTop: 2.7,
    lineH: 2.5,
    minRowH: 3.7,
    fontSize: 6.4,
    cardH: 3.05,
    cardGap: 0.38,
    topBoxH: 2.9,
    cardGapTop: 0.35,
    summaryFont: 6.0,
    cardFont: 6.5,
    gapAfterHeader: 0.7,
    gapAfterClient: 0.7,
    gapAfterTech: 0.7,
    gapAfterTable: 0.8,
    forceTwoCol: false,
  },
  {
    headerH: 21.5,
    clientH: 4.4,
    techBoxH: 22.0,
    tableHeaderH: 3.5,
    rowPadTop: 2.35,
    lineH: 2.2,
    minRowH: 3.15,
    fontSize: 5.9,
    cardH: 2.85,
    cardGap: 0.32,
    topBoxH: 2.65,
    cardGapTop: 0.3,
    summaryFont: 5.6,
    cardFont: 6.1,
    gapAfterHeader: 0.55,
    gapAfterClient: 0.55,
    gapAfterTech: 0.55,
    gapAfterTable: 0.65,
    forceTwoCol: false,
  },
  {
    headerH: 20.8,
    clientH: 4.2,
    techBoxH: 21.2,
    tableHeaderH: 3.4,
    rowPadTop: 2.2,
    lineH: 2.1,
    minRowH: 2.95,
    fontSize: 5.6,
    cardH: 2.75,
    cardGap: 0.3,
    topBoxH: 2.5,
    cardGapTop: 0.25,
    summaryFont: 5.4,
    cardFont: 5.9,
    gapAfterHeader: 0.5,
    gapAfterClient: 0.5,
    gapAfterTech: 0.5,
    gapAfterTable: 0.55,
    forceTwoCol: true,
  },
  {
    headerH: 19.6,
    clientH: 4.0,
    techBoxH: 19.8,
    tableHeaderH: 3.2,
    rowPadTop: 2.0,
    lineH: 1.9,
    minRowH: 2.6,
    fontSize: 5.1,
    cardH: 2.55,
    cardGap: 0.25,
    topBoxH: 2.35,
    cardGapTop: 0.22,
    summaryFont: 5.1,
    cardFont: 5.5,
    gapAfterHeader: 0.45,
    gapAfterClient: 0.45,
    gapAfterTech: 0.45,
    gapAfterTable: 0.5,
    forceTwoCol: true,
  },
];

interface PlannedRow {
  item: ProductSaleItem;
  lines: string[];
  rowH: number;
}

interface CopyLayoutPlan {
  preset: CopyDensityPreset;
  mode: "1col" | "2col";
  rows: PlannedRow[];
  totalTableH: number;
  bottomH: number;
}

function buildCopyLayoutPlan(
  doc: jsPDF,
  items: ProductSaleItem[],
  budgetH: number
): CopyLayoutPlan {
  for (const preset of DENSITY_PRESETS) {
    const bottomH =
      preset.topBoxH + preset.cardGapTop + preset.cardH * 4 + preset.cardGap * 3;
    const fixedH =
      preset.headerH +
      preset.gapAfterHeader +
      preset.clientH +
      preset.gapAfterClient +
      preset.techBoxH +
      preset.gapAfterTech +
      preset.tableHeaderH +
      preset.gapAfterTable +
      bottomH;
    const availableForRows = Math.max(4, budgetH - fixedH);

    const tryModes: Array<"1col" | "2col"> = preset.forceTwoCol
      ? ["2col"]
      : items.length > 5
      ? ["1col", "2col"]
      : ["1col"];

    for (const mode of tryModes) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(preset.fontSize);
      const maxDescW = mode === "1col" ? 96 : 51;
      const rows: PlannedRow[] = items.map((it) => {
        const desc = String(it.description || "Serviço / Peça");
        const wrapped = (doc.splitTextToSize(desc, maxDescW) as string[]).slice(
          0,
          mode === "2col" ? 1 : 2
        );
        if (wrapped.length === 0) wrapped.push("Serviço / Peça");
        const rowH = Math.max(
          preset.minRowH,
          preset.rowPadTop + (wrapped.length - 1) * preset.lineH + 1.05
        );
        return { item: it, lines: wrapped, rowH };
      });

      let totalRowsH = 0;
      if (mode === "1col") {
        totalRowsH = rows.reduce((s, r) => s + r.rowH, 0);
      } else {
        const half = Math.ceil(rows.length / 2);
        for (let i = 0; i < half; i++) {
          const leftH = rows[i]?.rowH || 0;
          const rightH = rows[i + half]?.rowH || 0;
          totalRowsH += Math.max(leftH, rightH);
        }
      }

      if (totalRowsH <= availableForRows) {
        return {
          preset,
          mode,
          rows,
          totalTableH: totalRowsH,
          bottomH,
        };
      }
    }
  }

  // Fallback: ultra-compact 2-col clipped strictly within budget
  const last = DENSITY_PRESETS[DENSITY_PRESETS.length - 1];
  const bottomH = last.topBoxH + last.cardGapTop + last.cardH * 4 + last.cardGap * 3;
  const fixedH =
    last.headerH +
    last.gapAfterHeader +
    last.clientH +
    last.gapAfterClient +
    last.techBoxH +
    last.gapAfterTech +
    last.tableHeaderH +
    last.gapAfterTable +
    bottomH;
  const availableForRows = Math.max(6, budgetH - fixedH);
  const maxPairs = Math.max(1, Math.floor(availableForRows / last.minRowH));
  const capped = items.slice(0, maxPairs * 2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(last.fontSize);
  const rows: PlannedRow[] = capped.map((it) => {
    const desc = String(it.description || "Serviço / Peça");
    const wrapped = (doc.splitTextToSize(desc, 50) as string[]).slice(0, 1);
    return { item: it, lines: wrapped, rowH: last.minRowH };
  });

  const half = Math.ceil(rows.length / 2);
  let totalRowsH = 0;
  for (let i = 0; i < half; i++) {
    totalRowsH += Math.max(rows[i]?.rowH || 0, rows[i + half]?.rowH || 0);
  }

  return {
    preset: last,
    mode: "2col",
    rows,
    totalTableH: totalRowsH,
    bottomH,
  };
}

function drawColorfulGraficaStyleOsHeader(params: {
  doc: jsPDF;
  yOffset: number;
  headerH: number;
  company?: CompanyProfile | null;
  logoBase64: string;
  docTitle: string;
  formattedDate: string;
  osNumber: string;
  viaLabel: OsViaLabel;
  deliveryDateLabel: string;
}): number {
  const {
    doc,
    yOffset,
    headerH,
    company,
    logoBase64,
    docTitle,
    formattedDate,
    osNumber,
    viaLabel,
    deliveryDateLabel,
  } = params;

  // 1. Soft horizontal joyful gradient background (Cyan tint -> White -> Soft Magenta tint)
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

  // Subtle decorative CMYK graphic circles
  doc.setFillColor(207, 250, 254);
  doc.circle(6, yOffset + headerH - 3, 5.5, "F");
  doc.setFillColor(254, 249, 195);
  doc.circle(135, yOffset + 5, 5.2, "F");
  doc.setFillColor(251, 207, 232);
  doc.circle(204, yOffset + headerH - 3.5, 4.8, "F");

  // Top vibrant CMYK graphic stripe (1.6mm)
  doc.setFillColor(6, 182, 212);
  doc.rect(0, yOffset, 56, 1.6, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(56, yOffset, 56, 1.6, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(112, yOffset, 56, 1.6, "F");
  doc.setFillColor(30, 41, 59);
  doc.rect(168, yOffset, 42, 1.6, "F");

  // 2. Company Logo inside white rounded badge
  let startTextX = 11;
  if (logoBase64) {
    try {
      const boxSize = Math.min(17.5, headerH - 4.8);
      const boxX = 10;
      const boxY = yOffset + (headerH - boxSize) / 2 + 0.2;
      doc.setFillColor(203, 213, 225);
      doc.roundedRect(boxX + 0.35, boxY + 0.35, boxSize, boxSize, 2.0, 2.0, "F");
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(boxX, boxY, boxSize, boxSize, 2.0, 2.0, "F");
      doc.setDrawColor(14, 165, 233);
      doc.setLineWidth(0.35);
      doc.roundedRect(boxX, boxY, boxSize, boxSize, 2.0, 2.0, "D");

      doc.addImage(
        logoBase64,
        getImageFormat(logoBase64),
        boxX + 1.0,
        boxY + 1.0,
        boxSize - 2.0,
        boxSize - 2.0,
        undefined,
        "FAST"
      );
      startTextX = boxX + boxSize + 3.0;
    } catch {
      startTextX = 11;
    }
  }

  // 3. Company Details with colored vector icons
  const sealX = 140;
  const maxTextWidth = sealX - startTextX - 4.0;
  const tradingName = (company?.tradingName || "ASSISTÊNCIA TÉCNICA").toUpperCase();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(tradingName.length > 26 ? 8.4 : 9.4);
  doc.setTextColor(15, 23, 42);
  const nameLines = doc.splitTextToSize(tradingName, maxTextWidth) as string[];
  doc.text(nameLines[0] || tradingName, startTextX, yOffset + 5.6);

  // Decorative CMYK underline
  doc.setFillColor(6, 182, 212);
  doc.rect(startTextX, yOffset + 6.5, 11, 0.55, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(startTextX + 11.4, yOffset + 6.5, 8, 0.55, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(startTextX + 19.8, yOffset + 6.5, 6, 0.55, "F");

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
  doc.setFontSize(5.7);
  const addressLines = formattedAddress
    ? (doc.splitTextToSize(formattedAddress, maxTextWidth - 4.2) as string[]).slice(0, 2)
    : [];

  const rowStep = addressLines.length > 1 ? 2.75 : 3.15;
  let lineY = yOffset + 9.4;

  if (company?.cnpjCpf) {
    drawDocIcon(doc, startTextX, lineY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text("CNPJ/CPF:", startTextX + 3.2, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(company.cnpjCpf, startTextX + 14.2, lineY);
    lineY += rowStep;
  }

  drawPhoneIcon(doc, startTextX, lineY);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 41, 59);
  doc.text("Contato:", startTextX + 3.2, lineY);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);
  doc.text(company?.phone || "Não informado", startTextX + 12.2, lineY);
  lineY += rowStep;

  if (addressLines.length > 0) {
    drawPinIcon(doc, startTextX, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    addressLines.forEach((addrLine, idx) => {
      doc.text(addrLine, startTextX + 3.2, lineY + idx * 2.45);
    });
    lineY += (addressLines.length - 1) * 2.45 + rowStep;
  }

  const openingTime = company?.openingTime || "08:00";
  const closingTime = company?.closingTime || "18:00";
  if (lineY <= yOffset + headerH - 1.5) {
    drawClockIcon(doc, startTextX, lineY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text("Horário:", startTextX + 3.2, lineY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(`${openingTime} às ${closingTime}`, startTextX + 12.0, lineY);
  }

  // 4. Right-Side Modern Seal Card (Identical to Gráfica)
  const sealW = 60;
  const sealY = yOffset + 2.4;
  const sealH = headerH - 4.3;

  doc.setFillColor(203, 213, 225);
  doc.roundedRect(sealX + 0.4, sealY + 0.4, sealW, sealH, 2.0, 2.0, "F");

  doc.setFillColor(255, 255, 255);
  doc.roundedRect(sealX, sealY, sealW, sealH, 2.0, 2.0, "F");
  doc.setDrawColor(6, 182, 212);
  doc.setLineWidth(0.4);
  doc.roundedRect(sealX, sealY, sealW, sealH, 2.0, 2.0, "D");

  const isBudgetTitle = docTitle.toUpperCase().includes("ORÇAMENTO");
  if (isBudgetTitle) {
    doc.setFillColor(245, 158, 11);
  } else {
    doc.setFillColor(14, 165, 233);
  }
  const topStripH = 4.8;
  doc.roundedRect(sealX, sealY, sealW, topStripH, 1.8, 1.8, "F");
  doc.rect(sealX, sealY + 2.8, sealW, 2.0, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.4);
  doc.setTextColor(255, 255, 255);
  doc.text(docTitle.toUpperCase(), sealX + sealW / 2, sealY + 3.4, { align: "center" });

  const dateRowY = sealY + 8.0;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.0);
  doc.setTextColor(71, 85, 105);
  doc.text("DATA:", sealX + 2.5, dateRowY);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(formattedDate, sealX + 10.2, dateRowY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  doc.setTextColor(219, 39, 119);
  doc.text(osNumber, sealX + sealW - 2.5, dateRowY, { align: "right" });

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.2);
  doc.line(sealX + 2.5, sealY + 9.2, sealX + sealW - 2.5, sealY + 9.2);

  // Delivery / status micro pill
  const badgeX = sealX + 2.5;
  const badgeW = sealW - 5;
  const infoPillY = sealY + 10.0;
  const infoPillH = 3.6;
  doc.setFillColor(2, 132, 199);
  doc.roundedRect(badgeX, infoPillY, badgeW, infoPillH, 1.0, 1.0, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  doc.setTextColor(255, 255, 255);
  doc.text(`PREVISÃO: ${deliveryDateLabel}`, sealX + sealW / 2, infoPillY + 2.55, {
    align: "center",
  });

  // Etiqueta Roxa da Via (VIA DO CLIENTE / VIA DA BANCADA / TÉCNICO / VIA DE CONTROLE / APARELHO)
  const viaY = sealY + 14.2;
  const viaH = Math.max(3.6, sealH - 14.9);
  if (viaLabel === "VIA DO CLIENTE") {
    doc.setFillColor(147, 51, 234);
  } else if (viaLabel === "VIA DA BANCADA / TÉCNICO") {
    doc.setFillColor(126, 34, 206);
  } else {
    doc.setFillColor(109, 40, 217);
  }
  doc.roundedRect(badgeX, viaY, badgeW, viaH, 1.0, 1.0, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(viaLabel.length > 22 ? 5.1 : 5.6);
  doc.setTextColor(255, 255, 255);
  doc.text(viaLabel, sealX + sealW / 2, viaY + viaH * 0.72, { align: "center" });

  // Bottom crisp CMYK accent border (0.9mm)
  const barY = yOffset + headerH - 0.9;
  doc.setFillColor(6, 182, 212);
  doc.rect(0, barY, 56, 0.9, "F");
  doc.setFillColor(236, 72, 153);
  doc.rect(56, barY, 56, 0.9, "F");
  doc.setFillColor(250, 204, 21);
  doc.rect(112, barY, 56, 0.9, "F");
  doc.setFillColor(30, 41, 59);
  doc.rect(168, barY, 42, 0.9, "F");

  return yOffset + headerH;
}

function triggerHiddenIframePrint(doc: jsPDF): void {
  if (typeof document === "undefined") return;
  try {
    doc.autoPrint();
  } catch {
    // autoPrint optional
  }
  const blob = doc.output("blob");
  const blobUrl = URL.createObjectURL(blob);

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.focus();
        setTimeout(() => {
          win.print();
        }, 160);
      }
    } finally {
      window.setTimeout(() => {
        iframe.remove();
        URL.revokeObjectURL(blobUrl);
      }, 60_000);
    }
  };

  iframe.src = blobUrl;
  document.body.appendChild(iframe);
}

/**
 * Gera PDF exclusivo da Assistência Técnica & Celular em 1 ÚNICA FOLHA A4
 * contendo 3 vias completas (Via do Cliente, Via da Bancada / Técnico, Via de Controle / Aparelho),
 * com cabeçalho colorido e quadros de valores idênticos ao padrão visual da Gráfica.
 * Totalmente isolado do gerador da Gráfica (`receiptPdfHelper.ts`).
 */
export async function generateCelularOsPdf(
  sale: Sale,
  company?: CompanyProfile | null,
  allSales?: Sale[],
  options?: CelularOsPdfOptions
): Promise<void> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const os = resolveOsData(sale);
  const logoBase64 = await loadLogoBase64(company?.logo);
  const seq = getSaleSequenceNumber(sale, allSales);
  const osNumber = `#OS-${String(seq).padStart(5, "0")}`;
  const isBudget = Boolean(sale.isBudget);
  const docTitle = isBudget ? "ORÇAMENTO O.S." : "ORDEM DE SERVIÇO";

  const dObj = sale.date ? new Date(sale.date) : new Date();
  const formattedDate = isNaN(dObj.getTime())
    ? new Date().toLocaleDateString("pt-BR")
    : dObj.toLocaleDateString("pt-BR");

  const deliveryDateLabel = formatBrDate(sale.deliveryDate).toUpperCase();
  const cleanPhone = sanitizePhone(sale.clientPhone);

  const items: ProductSaleItem[] =
    Array.isArray(sale.items) && sale.items.length > 0
      ? sale.items
      : [
          {
            id: "1",
            description: "Serviço de Assistência Técnica",
            quantity: 1,
            unitValue: Number(sale.totalValue || 0),
            totalValue: Number(sale.totalValue || 0),
          },
        ];

  const COPY_BUDGET_H = 94.5;
  const plan = buildCopyLayoutPlan(doc, items, COPY_BUDGET_H);
  const p = plan.preset;

  const subtotal = items.reduce((s, it) => s + (Number(it.totalValue) || 0), 0);
  const discount = Number(sale.discount || 0);
  const totalVal = Number(sale.totalValue || 0);
  const downPay = Number(sale.downPayment || 0);
  const balDue = Number(sale.balanceDue || 0);
  const amountReceived = Number(sale.amountReceived || 0);
  const hasReceivedBreakdown =
    amountReceived > 0 && (sale.paymentMethod || "").toLowerCase() === "dinheiro";
  const changeVal = Math.max(
    0,
    Number(sale.changeAmount ?? amountReceived - downPay)
  );

  const checkedSet = new Set(os.physicalChecklist || []);
  const checkedSummary = [
    ...PHYSICAL_CHECKLIST_ITEMS.filter((lbl) => checkedSet.has(lbl)).map((lbl) => `[X] ${lbl}`),
    os.physicalOther?.trim() ? `Outros: ${os.physicalOther.trim()}` : "",
  ]
    .filter(Boolean)
    .join("  ");

  const points = Array.isArray(os.patternPoints) ? os.patternPoints : [];

  const drawSingleCopy = (yOffset: number, viaLabel: OsViaLabel) => {
    // 1. HEADER COLORIDO IGUAL AO DA GRÁFICA
    const headerBottomY = drawColorfulGraficaStyleOsHeader({
      doc,
      yOffset,
      headerH: p.headerH,
      company,
      logoBase64,
      docTitle,
      formattedDate,
      osNumber,
      viaLabel,
      deliveryDateLabel,
    });

    // 2. BARRA DO CLIENTE
    let curY = headerBottomY + p.gapAfterHeader;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.22);
    doc.roundedRect(10, curY, 190, p.clientH, 1.2, 1.2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.setTextColor(15, 23, 42);
    const clientBaseY = curY + p.clientH * 0.68;
    doc.text(
      `CLIENTE: ${(sale.clientName || "Balcão Assistência").slice(0, 42)}`,
      12.5,
      clientBaseY
    );
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(`Tel/WhatsApp: ${cleanPhone || "Não informado"}`, 98, clientBaseY);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(14, 116, 144);
    doc.text(`Previsão: ${formatBrDate(sale.deliveryDate)}`, 197.5, clientBaseY, {
      align: "right",
    });

    // 3. FICHA TÉCNICA DO APARELHO + DESENHO DOS 9 PONTOS
    curY += p.clientH + p.gapAfterClient;
    const techY = curY;
    const leftTechW = 148;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(139, 92, 246);
    doc.setLineWidth(0.28);
    doc.roundedRect(10, techY, leftTechW, p.techBoxH, 1.2, 1.2, "FD");

    // Top mini-bar
    doc.setFillColor(243, 232, 255);
    doc.rect(10, techY, leftTechW, 3.6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.7);
    doc.setTextColor(88, 28, 135);
    doc.text("FICHA TÉCNICA DO APARELHO", 12.2, techY + 2.6);
    doc.setTextColor(15, 23, 42);
    doc.text(`Garantia Serviço: ${os.serviceWarranty || "90 dias"}`, 155.5, techY + 2.6, {
      align: "right",
    });

    const tLineStep = p.techBoxH >= 22.5 ? 3.25 : 2.95;
    let ty = techY + 6.4;
    doc.setFontSize(5.9);

    // Line 1: Modelo & IMEI
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text("Modelo:", 12.2, ty);
    doc.setFont("helvetica", "normal");
    doc.text(String(os.deviceModel || "Não informado").slice(0, 34), 23.5, ty);
    doc.setFont("helvetica", "bold");
    doc.text("IMEI:", 84, ty);
    doc.setFont("helvetica", "normal");
    doc.text(String(os.deviceImei || "Não informado").slice(0, 26), 92, ty);

    // Line 2: NF, Garantia Fábrica, Senha
    ty += tLineStep;
    doc.setFont("helvetica", "bold");
    doc.text("NF:", 12.2, ty);
    doc.setFont("helvetica", "normal");
    doc.text(`[${os.hasInvoice === "Sim" ? "X" : " "}]Sim [${os.hasInvoice === "Não" ? "X" : " "}]Não`, 18, ty);
    doc.setFont("helvetica", "bold");
    doc.text("Garantia Fábrica:", 45, ty);
    doc.setFont("helvetica", "normal");
    doc.text(`[${os.underWarranty === "Sim" ? "X" : " "}]Sim [${os.underWarranty === "Não" ? "X" : " "}]Não`, 67.5, ty);
    doc.setFont("helvetica", "bold");
    doc.text("Senha:", 98, ty);
    doc.setFont("helvetica", "normal");
    doc.text(String(os.numericPassword || "Não inf.").slice(0, 18), 108, ty);

    // Line 3: Estado Físico
    ty += tLineStep;
    doc.setFont("helvetica", "bold");
    doc.text("Estado Físico:", 12.2, ty);
    doc.setFont("helvetica", "normal");
    const physText = checkedSummary || "Sem avarias registradas na entrada";
    const physWrapped = (doc.splitTextToSize(physText, 121) as string[]).slice(0, 1);
    doc.text(physWrapped[0] || physText, 30.5, ty);

    // Line 4+: Defeito Relatado
    ty += tLineStep;
    doc.setFont("helvetica", "bold");
    doc.text("Defeito Relatado:", 12.2, ty);
    doc.setFont("helvetica", "normal");
    const defectWrapped = (
      doc.splitTextToSize(os.reportedDefect?.trim() || "Não especificado", 115) as string[]
    ).slice(0, 2);
    doc.text(defectWrapped[0] || "", 34.5, ty);
    if (defectWrapped[1] && ty + tLineStep * 0.9 < techY + p.techBoxH - 0.8) {
      doc.text(defectWrapped[1], 12.2, ty + tLineStep * 0.88);
    }

    // Right Box: Desenho dos 9 Pontos
    const gridX = 160;
    const gridW = 40;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.25);
    doc.roundedRect(gridX, techY, gridW, p.techBoxH, 1.2, 1.2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.3);
    doc.setTextColor(88, 28, 135);
    doc.text("PADRÃO 9 PONTOS", gridX + gridW / 2, techY + 3.0, { align: "center" });

    const stepX = 8.8;
    const stepY = (p.techBoxH - 8.2) / 2.2;
    const startDotX = gridX + (gridW - stepX * 2) / 2;
    const startDotY = techY + 5.7;

    const dotCoord = (pt: number) => {
      const idx = pt - 1;
      return {
        x: startDotX + (idx % 3) * stepX,
        y: startDotY + Math.floor(idx / 3) * stepY,
      };
    };

    if (points.length >= 2) {
      doc.setDrawColor(109, 40, 217);
      doc.setLineWidth(0.65);
      for (let i = 0; i < points.length - 1; i++) {
        const p1 = dotCoord(points[i]);
        const p2 = dotCoord(points[i + 1]);
        doc.line(p1.x, p1.y, p2.x, p2.y);
      }
    }

    for (let pt = 1; pt <= 9; pt++) {
      const c = dotCoord(pt);
      const seqIdx = points.indexOf(pt);
      if (seqIdx >= 0) {
        doc.setFillColor(109, 40, 217);
        doc.setDrawColor(88, 28, 135);
        doc.circle(c.x, c.y, 1.65, "FD");
        doc.setTextColor(255, 255, 255);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(4.4);
        doc.text(String(seqIdx + 1), c.x, c.y + 0.9, { align: "center" });
      } else {
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(148, 163, 184);
        doc.circle(c.x, c.y, 1.2, "FD");
      }
    }

    doc.setFont("helvetica", "normal");
    doc.setFontSize(4.8);
    doc.setTextColor(71, 85, 105);
    doc.text(
      points.length > 0 ? `Seq: ${points.join("-")}` : "Sem padrão",
      gridX + gridW / 2,
      techY + p.techBoxH - 1.2,
      { align: "center" }
    );

    // 4. TABELA DE PEÇAS, SERVIÇOS & ACESSÓRIOS
    const tableY = techY + p.techBoxH + p.gapAfterTech;
    if (plan.mode === "1col") {
      doc.setFillColor(15, 23, 42);
      doc.rect(10, tableY, 190, p.tableHeaderH, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.7);
      const thTextY = tableY + p.tableHeaderH * 0.68;
      doc.text("QTD", 13, thTextY);
      doc.text("PEÇA / SERVIÇO / ACESSÓRIO", 25, thTextY);
      doc.text("V. UNIT.", 152, thTextY, { align: "right" });
      doc.text("TOTAL", 197.5, thTextY, { align: "right" });
    } else {
      doc.setFillColor(15, 23, 42);
      doc.rect(10, tableY, 93.5, p.tableHeaderH, "F");
      doc.rect(106.5, tableY, 93.5, p.tableHeaderH, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.2);
      const thTextY = tableY + p.tableHeaderH * 0.68;
      doc.text("QTD", 11.5, thTextY);
      doc.text("PEÇA / SERVIÇO", 20, thTextY);
      doc.text("TOTAL", 102, thTextY, { align: "right" });
      doc.text("QTD", 108, thTextY);
      doc.text("PEÇA / SERVIÇO", 116.5, thTextY);
      doc.text("TOTAL", 198.5, thTextY, { align: "right" });
    }

    let itemY = tableY + p.tableHeaderH;
    if (plan.mode === "1col") {
      plan.rows.forEach(({ item, lines, rowH }, idx) => {
        if (idx % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, itemY, 190, rowH, "F");
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.15);
        doc.line(10, itemY + rowH, 200, itemY + rowH);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(p.fontSize);
        doc.setTextColor(15, 23, 42);
        doc.text(String(item.quantity || 1), 14.5, itemY + p.rowPadTop);

        doc.setFont("helvetica", "normal");
        lines.forEach((ln, lIdx) => {
          doc.text(ln, 25, itemY + p.rowPadTop + lIdx * p.lineH);
        });
        doc.text(formatBRL(Number(item.unitValue || 0)), 152, itemY + p.rowPadTop, {
          align: "right",
        });
        doc.setFont("helvetica", "bold");
        doc.text(formatBRL(Number(item.totalValue || 0)), 197.5, itemY + p.rowPadTop, {
          align: "right",
        });
        itemY += rowH;
      });
    } else {
      const half = Math.ceil(plan.rows.length / 2);
      for (let i = 0; i < half; i++) {
        const left = plan.rows[i];
        const right = plan.rows[i + half];
        const rowH = Math.max(left?.rowH || 0, right?.rowH || 0);
        if (i % 2 === 0) {
          doc.setFillColor(248, 250, 252);
          doc.rect(10, itemY, 93.5, rowH, "F");
          if (right) doc.rect(106.5, itemY, 93.5, rowH, "F");
        }
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.15);
        doc.line(10, itemY + rowH, 103.5, itemY + rowH);
        if (right) doc.line(106.5, itemY + rowH, 200, itemY + rowH);

        doc.setFontSize(p.fontSize);
        doc.setTextColor(15, 23, 42);
        if (left) {
          doc.setFont("helvetica", "bold");
          doc.text(String(left.item.quantity || 1), 12.5, itemY + p.rowPadTop);
          doc.setFont("helvetica", "normal");
          left.lines.forEach((ln, lIdx) => {
            doc.text(ln, 20, itemY + p.rowPadTop + lIdx * p.lineH);
          });
          doc.setFont("helvetica", "bold");
          doc.text(formatBRL(Number(left.item.totalValue || 0)), 102, itemY + p.rowPadTop, {
            align: "right",
          });
        }
        if (right) {
          doc.setFont("helvetica", "bold");
          doc.text(String(right.item.quantity || 1), 109, itemY + p.rowPadTop);
          doc.setFont("helvetica", "normal");
          right.lines.forEach((ln, lIdx) => {
            doc.text(ln, 116.5, itemY + p.rowPadTop + lIdx * p.lineH);
          });
          doc.setFont("helvetica", "bold");
          doc.text(formatBRL(Number(right.item.totalValue || 0)), 198.5, itemY + p.rowPadTop, {
            align: "right",
          });
        }
        itemY += rowH;
      }
    }

    // 5. RODAPÉ & QUADROS DE VALORES COLORIDOS IDÊNTICOS AOS DA GRÁFICA
    const maxBottomY = yOffset + COPY_BUDGET_H - plan.bottomH;
    const calcY = Math.min(Math.max(itemY + p.gapAfterTable, tableY + p.tableHeaderH + 4), maxBottomY);

    // Right Side: Stacked Colored Financial Value Boxes (matching Gráfica)
    const calcBoxX = 122;
    const calcBoxW = 78;
    doc.setFillColor(248, 250, 252);
    doc.rect(calcBoxX, calcY, calcBoxW, p.topBoxH, "F");
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.rect(calcBoxX, calcY, calcBoxW, p.topBoxH, "D");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(p.summaryFont);
    doc.setTextColor(71, 85, 105);
    doc.text("Subtotal:", calcBoxX + 2.5, calcY + p.topBoxH * 0.72);
    doc.text(formatBRL(subtotal), calcBoxX + calcBoxW - 2.5, calcY + p.topBoxH * 0.72, {
      align: "right",
    });

    let blockY = calcY + p.topBoxH + p.cardGapTop;
    const textOffset = p.cardH * 0.7;

    const cards: Array<{
      bg: [number, number, number];
      border: [number, number, number];
      text: [number, number, number];
      label: string;
      val: number;
    }> = [
      {
        bg: [240, 253, 244],
        border: [34, 197, 94],
        text: [21, 128, 61],
        label: "VALOR TOTAL:",
        val: totalVal,
      },
      hasReceivedBreakdown
        ? {
            bg: [239, 246, 255],
            border: [59, 130, 246],
            text: [30, 58, 138],
            label: "Valor Recebido:",
            val: amountReceived,
          }
        : {
            bg: [255, 247, 237],
            border: [249, 115, 22],
            text: [194, 65, 12],
            label: "Sinal Pago:",
            val: downPay,
          },
      hasReceivedBreakdown
        ? {
            bg: [236, 253, 245],
            border: [16, 185, 129],
            text: [4, 120, 87],
            label: "Troco:",
            val: changeVal,
          }
        : {
            bg: [239, 246, 255],
            border: [59, 130, 246],
            text: [30, 58, 138],
            label: "Resta:",
            val: balDue,
          },
      {
        bg: [254, 242, 242],
        border: [250, 128, 114],
        text: [153, 27, 27],
        label: "Desconto:",
        val: discount,
      },
    ];

    cards.forEach((c, cIdx) => {
      doc.setFillColor(c.bg[0], c.bg[1], c.bg[2]);
      doc.rect(calcBoxX, blockY, calcBoxW, p.cardH, "F");
      doc.setDrawColor(c.border[0], c.border[1], c.border[2]);
      doc.rect(calcBoxX, blockY, calcBoxW, p.cardH, "D");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(p.cardFont);
      doc.setTextColor(c.text[0], c.text[1], c.text[2]);
      doc.text(c.label, calcBoxX + 2.5, blockY + textOffset);
      doc.text(formatBRL(c.val), calcBoxX + calcBoxW - 2.5, blockY + textOffset, {
        align: "right",
      });
      if (cIdx < cards.length - 1) {
        blockY += p.cardH + p.cardGap;
      }
    });

    // Left Side: Payment/PIX Box + Compact Warranty & Signature Strip (aligned to exact bottomH)
    const leftW = 109;
    const pixH = Math.max(5.8, plan.bottomH * 0.44);
    const gapPixFooter = 0.6;
    const footerH = Math.max(6.2, plan.bottomH - pixH - gapPixFooter);

    doc.setFillColor(240, 249, 255);
    doc.roundedRect(10, calcY, leftW, pixH, 1.2, 1.2, "F");
    doc.setDrawColor(186, 230, 253);
    doc.setLineWidth(0.24);
    doc.roundedRect(10, calcY, leftW, pixH, 1.2, 1.2, "D");

    const chosenMethod = (sale.paymentMethod || "PIX").toUpperCase();
    const pixKeyStr = company?.pixKey || "Chave PIX cadastrada no sistema";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.5);
    doc.setTextColor(12, 74, 110);
    doc.text(
      `PAGAMENTO: ${chosenMethod} (${balDue <= 0.001 ? "QUITADO" : "COM SALDO"})`,
      12.2,
      calcY + pixH * 0.4
    );

    if (sale.sellerName) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(5.1);
      doc.setTextColor(51, 65, 85);
      doc.text(`Téc/Atend.: ${sale.sellerName.slice(0, 20)}`, 10 + leftW - 2.2, calcY + pixH * 0.4, {
        align: "right",
      });
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.4);
    doc.setTextColor(15, 23, 42);
    const truncPix = pixKeyStr.length > 56 ? `${pixKeyStr.slice(0, 53)}...` : pixKeyStr;
    doc.text(`PIX: ${truncPix}`, 12.2, calcY + pixH * 0.8);

    // Compact Warranty & Client Signature
    const footY = calcY + pixH + gapPixFooter;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(10, footY, leftW, footerH, 1.2, 1.2, "F");
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(10, footY, leftW, footerH, 1.2, 1.2, "D");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.9);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `GARANTIA (${os.serviceWarranty || "90 dias"}): Cobre apenas peça/serviço descritos. Não cobre mau uso, queda ou líquido.`,
      12.0,
      footY + 2.4
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(4.7);
    doc.setTextColor(71, 85, 105);
    doc.text(
      "Aparelhos não retirados em 90 dias ficam sujeitos a custeio/descarte (Art. 1.275 CC).",
      12.0,
      footY + 4.4
    );
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.2);
    doc.line(12.0, footY + footerH - 1.5, 68, footY + footerH - 1.5);
    doc.line(73, footY + footerH - 1.5, 10 + leftW - 2.2, footY + footerH - 1.5);
    doc.setFontSize(4.4);
    doc.text("Ass. Cliente", 40, footY + footerH - 0.35, { align: "center" });
    doc.text("Resp. Técnico", 90, footY + footerH - 0.35, { align: "center" });
  };

  // Render 3 complete copies on 1 single A4 portrait sheet (210mm x 297mm)
  drawSingleCopy(2.0, "VIA DO CLIENTE");
  drawCutDivider(doc, 99.0);
  drawSingleCopy(101.0, "VIA DA BANCADA / TÉCNICO");
  drawCutDivider(doc, 198.0);
  drawSingleCopy(200.0, "VIA DE CONTROLE / APARELHO");

  if (options?.mode === "print") {
    triggerHiddenIframePrint(doc);
    return;
  }

  const safeName = (sale.clientName || "Cliente").replace(/[^a-zA-Z0-9_-]/g, "_");
  const prefix = isBudget ? "Orcamento_OS_Celular" : "OS_Celular";
  doc.save(`${prefix}_${safeName}_${osNumber.replace("#", "")}.pdf`);
}

/**
 * Imprime Cupom Térmico (80mm / 58mm) exclusivo para Ordem de Serviço / Orçamento de Celular.
 * Totalmente isolado de printThermalSaleReceipt.
 */
export function printThermalCelularOsReceipt(
  sale: Sale,
  company: Partial<CompanyProfile> | undefined,
  format: "thermal_80mm" | "thermal_58mm",
  allSales?: Sale[]
): void {
  if (typeof document === "undefined") return;
  const os = resolveOsData(sale);
  const seq = getSaleSequenceNumber(sale, allSales);
  const osNumber = `#OS-${String(seq).padStart(5, "0")}`;
  const isBudget = Boolean(sale.isBudget);
  const is58 = format === "thermal_58mm";
  const pageWidthMm = is58 ? 58 : 80;
  const contentWidthMm = is58 ? 53 : 74;
  const baseFontPx = is58 ? 10 : 11.5;

  const dObj = sale.date ? new Date(sale.date) : new Date();
  const dateLabel = isNaN(dObj.getTime())
    ? new Date().toLocaleDateString("pt-BR")
    : `${dObj.toLocaleDateString("pt-BR")} ${dObj.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}`;

  const checkedSet = new Set(os.physicalChecklist || []);
  const physicalSummary = [
    ...PHYSICAL_CHECKLIST_ITEMS.filter((it) => checkedSet.has(it)),
    os.physicalOther?.trim() ? `Outros: ${os.physicalOther.trim()}` : "",
  ]
    .filter(Boolean)
    .join(", ");

  const itemsHtml = (Array.isArray(sale.items) ? sale.items : [])
    .map(
      (it) => `
      <div class="item-row">
        <div class="item-name">${escapeHtml(it.description || "Serviço / Peça")}</div>
        <div class="row small">
          <span>${escapeHtml(it.quantity)} x ${escapeHtml(formatBRL(it.unitValue || 0))}</span>
          <span class="bold">${escapeHtml(formatBRL(it.totalValue || 0))}</span>
        </div>
      </div>`
    )
    .join("");

  const patternText =
    Array.isArray(os.patternPoints) && os.patternPoints.length > 0
      ? os.patternPoints.join(" → ")
      : "Não informado";

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Cupom OS ${escapeHtml(osNumber)}</title>
  <style>
    @page { size: ${pageWidthMm}mm auto; margin: 0; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: ${pageWidthMm}mm;
      background: #ffffff;
      color: #000000;
      font-family: "Courier New", Consolas, monospace;
      font-size: ${baseFontPx}px;
      line-height: 1.3;
    }
    .receipt { width: ${contentWidthMm}mm; margin: 0 auto; padding: 2.5mm 1mm 6mm; }
    .center { text-align: center; }
    .bold { font-weight: 700; }
    .small { font-size: ${Math.max(8.5, baseFontPx - 1.5)}px; }
    .sep { border-top: 1px dashed #000; margin: 4px 0; }
    .sep-solid { border-top: 1.5px solid #000; margin: 5px 0; }
    .title { font-size: ${baseFontPx + 2.5}px; font-weight: 900; text-transform: uppercase; }
    .badge { border: 1.5px solid #000; padding: 3px 4px; margin: 4px 0; text-align: center; font-weight: 900; }
    .box { border: 1px solid #000; padding: 3px 4px; margin: 4px 0; }
    .row { display: flex; justify-content: space-between; gap: 4px; }
    .item-row { margin: 3px 0; }
    .item-name { font-weight: 700; word-break: break-word; }
    .total-row { display: flex; justify-content: space-between; font-weight: 900; font-size: ${baseFontPx + 2}px; margin-top: 3px; }
    .sig { margin-top: 18px; border-top: 1px solid #000; text-align: center; padding-top: 2px; font-size: ${Math.max(8, baseFontPx - 2)}px; }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="title">${escapeHtml(company?.tradingName || "ASSISTÊNCIA TÉCNICA")}</div>
      ${company?.cnpjCpf ? `<div class="small">CNPJ/CPF: ${escapeHtml(company.cnpjCpf)}</div>` : ""}
      ${company?.phone ? `<div class="small">Tel: ${escapeHtml(company.phone)}</div>` : ""}
    </div>

    <div class="badge">
      ${isBudget ? "ORÇAMENTO O.S." : "ORDEM DE SERVIÇO"} ${escapeHtml(osNumber)}
      <div class="small">${escapeHtml(dateLabel)}</div>
    </div>

    <div><span class="bold">CLIENTE:</span> ${escapeHtml(sale.clientName || "Balcão Assistência")}</div>
    ${sanitizePhone(sale.clientPhone) ? `<div class="small"><span class="bold">FONE:</span> ${escapeHtml(sanitizePhone(sale.clientPhone))}</div>` : ""}
    <div class="small"><span class="bold">PREVISÃO:</span> ${escapeHtml(formatBrDate(sale.deliveryDate))}</div>

    <div class="box">
      <div class="bold center small">DADOS TÉCNICOS DO APARELHO</div>
      <div class="small"><span class="bold">Modelo:</span> ${escapeHtml(os.deviceModel || "Não informado")}</div>
      ${os.deviceImei ? `<div class="small"><span class="bold">IMEI/Série:</span> ${escapeHtml(os.deviceImei)}</div>` : ""}
      <div class="small"><span class="bold">Nota Fiscal:</span> ${escapeHtml(os.hasInvoice)} | <span class="bold">Na Garantia:</span> ${escapeHtml(os.underWarranty)}</div>
      <div class="small"><span class="bold">Senha:</span> ${escapeHtml(os.numericPassword || "Sem senha")}</div>
      <div class="small"><span class="bold">Padrão 9pts:</span> ${escapeHtml(patternText)}</div>
      <div class="small"><span class="bold">Estado:</span> ${escapeHtml(physicalSummary || "Sem avarias marcadas")}</div>
      <div class="small"><span class="bold">Defeito:</span> ${escapeHtml(os.reportedDefect || "Não especificado")}</div>
    </div>

    <div class="sep"></div>
    <div class="row small bold"><span>PEÇAS / SERVIÇOS</span><span>TOTAL</span></div>
    ${itemsHtml}
    <div class="sep"></div>

    ${Number(sale.discount || 0) > 0 ? `<div class="row small"><span>Desconto:</span><span>- ${escapeHtml(formatBRL(sale.discount))}</span></div>` : ""}
    <div class="total-row"><span>TOTAL:</span><span>${escapeHtml(formatBRL(sale.totalValue))}</span></div>
    <div class="row small"><span>Pago / Sinal:</span><span>${escapeHtml(formatBRL(sale.downPayment || 0))}</span></div>
    ${
      Number(sale.balanceDue || 0) > 0
        ? `<div class="row bold"><span>RESTANTE A PAGAR:</span><span>${escapeHtml(formatBRL(sale.balanceDue))}</span></div>`
        : `<div class="row bold"><span>SITUAÇÃO:</span><span>${isBudget ? "ORÇAMENTO" : "PAGO / QUITADO"}</span></div>`
    }
    <div class="row small"><span>Pagamento:</span><span class="bold">${escapeHtml((sale.paymentMethod || "PIX").toUpperCase())}</span></div>

    <div class="sep-solid"></div>
    <div class="small">
      <span class="bold">GARANTIA (${escapeHtml(os.serviceWarranty || "90 dias")}):</span> Cobre apenas a peça e mão de obra descritas, sem cobertura para mau uso, quedas ou líquido. Aparelhos não retirados em 90 dias ficam sujeitos a guarda/descarte legal.
    </div>

    <div class="sig">Assinatura do Cliente</div>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";

  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        win.focus();
        setTimeout(() => {
          win.print();
        }, 120);
      }
    } finally {
      window.setTimeout(() => {
        iframe.remove();
      }, 60_000);
    }
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}
