import { jsPDF } from "jspdf";
import { resolveCompanyModules, type CompanyProfile } from "../types";
import { emitGlobalToast } from "./globalFeedback";

// Official NEXVOLT ORA Dark Neon Palette
type RGB = [number, number, number];

const C = {
  bg: [9, 13, 22] as RGB,           // #090D16 deep dark blue
  bgDeep: [6, 9, 16] as RGB,        // #060910 deeper inner wells
  card: [19, 28, 46] as RGB,        // #131C2E dark graphite card
  cardAlt: [14, 21, 37] as RGB,     // #0E1525 inner panel
  borderMuted: [42, 56, 84] as RGB, // #2A3854 subtle border
  grid: [18, 28, 48] as RGB,        // subtle background grid
  cyan: [6, 182, 212] as RGB,       // #06B6D4
  cyanDark: [11, 56, 74] as RGB,
  purple: [168, 85, 247] as RGB,    // #A855F7
  purpleDark: [52, 26, 82] as RGB,
  magenta: [236, 72, 153] as RGB,   // #EC4899
  magentaDark: [74, 20, 52] as RGB,
  emerald: [16, 185, 129] as RGB,   // #10B981
  emeraldDark: [12, 62, 48] as RGB,
  amber: [245, 158, 11] as RGB,     // #F59E0B
  amberDark: [72, 46, 12] as RGB,
  rose: [244, 63, 94] as RGB,       // #F43F5E
  roseDark: [74, 20, 32] as RGB,
  teal: [20, 184, 166] as RGB,      // #14B8A6
  tealDark: [12, 58, 56] as RGB,
  sky: [56, 189, 248] as RGB,       // #38BDF8
  white: [255, 255, 255] as RGB,    // #FFFFFF
  text: [203, 213, 225] as RGB,     // #CBD5E1
  muted: [148, 163, 184] as RGB,    // #94A3B8
};

const PAGE_W = 210;
const PAGE_H = 297;
const M = 14; // margin
const CW = PAGE_W - M * 2; // 182mm content width

function setFill(doc: jsPDF, rgb: RGB) {
  doc.setFillColor(rgb[0], rgb[1], rgb[2]);
}

function setStroke(doc: jsPDF, rgb: RGB) {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
}

function setText(doc: jsPDF, rgb: RGB) {
  doc.setTextColor(rgb[0], rgb[1], rgb[2]);
}

/** Paints full #090D16 dark-mode background + subtle neon accents + header/footer line */
function paintDarkPageBase(
  doc: jsPDF,
  pageNum: number,
  companyName: string,
  chapterLabel?: string,
  accent: RGB = C.cyan
) {
  setFill(doc, C.bg);
  doc.rect(0, 0, PAGE_W, PAGE_H, "F");

  // Top multi-neon stripe (Cyan -> Purple -> Magenta -> Emerald)
  const seg = PAGE_W / 4;
  setFill(doc, C.cyan);
  doc.rect(0, 0, seg, 2.2, "F");
  setFill(doc, C.purple);
  doc.rect(seg, 0, seg, 2.2, "F");
  setFill(doc, C.magenta);
  doc.rect(seg * 2, 0, seg, 2.2, "F");
  setFill(doc, C.emerald);
  doc.rect(seg * 3, 0, seg, 2.2, "F");

  // Subtle decorative corner arc top-right
  setStroke(doc, C.grid);
  doc.setLineWidth(0.35);
  doc.circle(PAGE_W + 10, -8, 48, "S");
  doc.circle(PAGE_W + 10, -8, 62, "S");

  if (pageNum > 1) {
    setStroke(doc, C.borderMuted);
    doc.setLineWidth(0.25);
    doc.line(M, 13.5, PAGE_W - M, 13.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    setText(doc, C.cyan);
    doc.text("NEXVOLT ORA", M, 10.5);
    setText(doc, C.muted);
    doc.setFont("helvetica", "normal");
    doc.text("  |  MANUAL OFICIAL DE OPERAÇÃO", M + 21, 10.5);

    if (chapterLabel) {
      doc.setFont("helvetica", "bold");
      setText(doc, accent);
      doc.text(chapterLabel.toUpperCase(), PAGE_W - M, 10.5, { align: "right" });
    }
  }

  // Footer separator + company label (page badge is stamped dynamically at the end)
  setStroke(doc, C.borderMuted);
  doc.setLineWidth(0.25);
  doc.line(M, PAGE_H - 13, PAGE_W - M, PAGE_H - 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  setText(doc, C.muted);
  const safeName = (companyName || "NEXVOLT ORA").toUpperCase().slice(0, 48);
  doc.text(`NEXVOLT ORA — ${safeName}`, M, PAGE_H - 8);
}

/** Stamps dynamic PÁG. XX / YY pills across every generated page */
function stampFooterPageNumbers(doc: jsPDF, pageAccents: RGB[]) {
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    const accent = pageAccents[i - 1] || C.cyan;
    setFill(doc, C.card);
    setStroke(doc, accent);
    doc.setLineWidth(0.3);
    doc.roundedRect(PAGE_W - M - 26, PAGE_H - 11.2, 26, 5.2, 1.8, 1.8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    setText(doc, C.white);
    doc.text(
      `PÁG. ${String(i).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
      PAGE_W - M - 13,
      PAGE_H - 7.7,
      { align: "center" }
    );
  }
}

/** Draws a glowing dark graphite card */
function drawNeonCard(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  borderRgb: RGB = C.cyan,
  fillRgb: RGB = C.card,
  radius = 3.2,
  lineWidth = 0.45
) {
  setStroke(doc, [
    Math.round(borderRgb[0] * 0.3),
    Math.round(borderRgb[1] * 0.3),
    Math.round(borderRgb[2] * 0.3),
  ]);
  doc.setLineWidth(lineWidth + 0.65);
  doc.roundedRect(x - 0.2, y - 0.2, w + 0.4, h + 0.4, radius + 0.2, radius + 0.2, "S");

  setFill(doc, fillRgb);
  setStroke(doc, borderRgb);
  doc.setLineWidth(lineWidth);
  doc.roundedRect(x, y, w, h, radius, radius, "FD");
}

/** Draws a numbered callout circle pin inside miniature diagrams */
function drawPin(doc: jsPDF, cx: number, cy: number, num: string | number, rgb: RGB) {
  setFill(doc, rgb);
  setStroke(doc, C.bg);
  doc.setLineWidth(0.45);
  doc.circle(cx, cy, 2.6, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.0);
  setText(doc, C.bg);
  doc.text(String(num), cx, cy + 0.85, { align: "center" });
}

/** Draws a chapter hero banner at top of each page */
function drawChapterHeader(
  doc: jsPDF,
  badgeText: string,
  title: string,
  subtitle: string,
  accent: RGB,
  accentDark: RGB
): number {
  const y = 17.5;
  drawNeonCard(doc, M, y, CW, 23, accent, C.card, 3.5, 0.55);

  setFill(doc, accent);
  doc.roundedRect(M + 2.2, y + 3.0, 2.2, 17.0, 1, 1, "F");

  setFill(doc, accentDark);
  setStroke(doc, accent);
  doc.setLineWidth(0.35);
  const badgeW = Math.max(29, badgeText.length * 1.9 + 8);
  doc.roundedRect(M + 8, y + 3.2, badgeW, 5.2, 1.7, 1.7, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.6);
  setText(doc, accent);
  doc.text(badgeText, M + 8 + badgeW / 2, y + 6.7, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.8);
  setText(doc, C.white);
  doc.text(title, M + 8, y + 14.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.0);
  setText(doc, C.text);
  doc.text(subtitle, M + 8, y + 19.7);

  return y + 27.5;
}

/** Draws miniature browser/app window frame for screen diagrams */
function drawMockWindow(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  windowTitle: string,
  borderRgb: RGB
) {
  drawNeonCard(doc, x, y, w, h, borderRgb, C.bgDeep, 3.0, 0.5);
  setFill(doc, C.card);
  doc.roundedRect(x + 0.4, y + 0.4, w - 0.8, 6.0, 2.5, 2.5, "F");
  doc.rect(x + 0.4, y + 3.8, w - 0.8, 2.6, "F");
  setStroke(doc, C.borderMuted);
  doc.setLineWidth(0.2);
  doc.line(x + 0.4, y + 6.4, x + w - 0.4, y + 6.4);

  setFill(doc, C.rose);
  doc.circle(x + 4.0, y + 3.4, 0.95, "F");
  setFill(doc, C.amber);
  doc.circle(x + 6.9, y + 3.4, 0.95, "F");
  setFill(doc, C.emerald);
  doc.circle(x + 9.8, y + 3.4, 0.95, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.0);
  setText(doc, C.muted);
  doc.text(windowTitle.toUpperCase(), x + w / 2, y + 4.1, { align: "center" });

  setText(doc, borderRgb);
  doc.text("DIAGRAMA REAL", x + w - 4, y + 4.1, { align: "right" });
}

interface StepItem {
  num: string | number;
  title: string;
  body: string;
  color?: RGB;
}

/** Draws a single-column numbered explanation list */
function drawStepsList(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  steps: StepItem[],
  defaultColor: RGB = C.cyan,
  compact = false
): number {
  let curY = y;
  const bodyFont = compact ? 7.35 : 7.8;
  const lineH = compact ? 3.25 : 3.55;
  const titleFont = compact ? 8.1 : 8.6;
  const gap = compact ? 2.0 : 2.5;

  for (const step of steps) {
    const col = step.color || defaultColor;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(bodyFont);
    const wrapped = doc.splitTextToSize(step.body, w - 15.5);
    const cardH = Math.max(compact ? 12.6 : 14.5, (compact ? 7.6 : 8.6) + wrapped.length * lineH);

    drawNeonCard(doc, x, curY, w, cardH, C.borderMuted, C.card, 2.4, 0.3);

    setFill(doc, col);
    doc.roundedRect(x + 0.8, curY + 2.0, 1.4, cardH - 4.0, 0.7, 0.7, "F");

    setFill(doc, col);
    doc.circle(x + 7.2, curY + (compact ? 5.2 : 5.8), compact ? 2.7 : 2.9, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(compact ? 6.6 : 7.0);
    setText(doc, C.bg);
    doc.text(String(step.num), x + 7.2, curY + (compact ? 6.1 : 6.7), { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(titleFont);
    setText(doc, C.white);
    doc.text(step.title, x + 12.2, curY + (compact ? 5.6 : 6.2));

    doc.setFont("helvetica", "normal");
    doc.setFontSize(bodyFont);
    setText(doc, C.text);
    doc.text(wrapped, x + 12.2, curY + (compact ? 9.5 : 10.4), { lineHeightFactor: 1.24 });

    curY += cardH + gap;
  }
  return curY;
}

/** Draws a 2-column grid of compact numbered cards (ideal for Header 12 items or dense screens) */
function drawStepsGrid2Col(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  steps: StepItem[],
  defaultColor: RGB = C.cyan,
  gapX = 3.5,
  gapY = 2.0
): number {
  const colW = (w - gapX) / 2;
  let curY = y;

  for (let i = 0; i < steps.length; i += 2) {
    const left = steps[i];
    const right = steps[i + 1];

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.9);
    const leftLines = doc.splitTextToSize(left.body, colW - 13);
    const rightLines = right ? doc.splitTextToSize(right.body, colW - 13) : [];
    const maxLines = Math.max(leftLines.length, rightLines.length, 2);
    const rowH = Math.max(15.2, 7.6 + maxLines * 3.05);

    [left, right].forEach((item, colIdx) => {
      if (!item) return;
      const lines = colIdx === 0 ? leftLines : rightLines;
      const cx = x + colIdx * (colW + gapX);
      const col = item.color || defaultColor;

      drawNeonCard(doc, cx, curY, colW, rowH, C.borderMuted, C.card, 2.2, 0.28);
      setFill(doc, col);
      doc.roundedRect(cx + 0.7, curY + 1.8, 1.3, rowH - 3.6, 0.6, 0.6, "F");

      setFill(doc, col);
      doc.circle(cx + 6.3, curY + 4.7, 2.45, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.1);
      setText(doc, C.bg);
      doc.text(String(item.num), cx + 6.3, curY + 5.55, { align: "center" });

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.4);
      setText(doc, C.white);
      doc.text(item.title, cx + 10.6, curY + 5.1);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.9);
      setText(doc, C.text);
      doc.text(lines, cx + 10.6, curY + 8.6, { lineHeightFactor: 1.2 });
    });

    curY += rowH + gapY;
  }

  return curY;
}

/** Draws a highlighted Pro Tip / Dica Prática box */
function drawTipBox(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  label: string,
  text: string,
  accent: RGB = C.emerald,
  accentDark: RGB = C.emeraldDark
): number {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  const lines = doc.splitTextToSize(text, w - 10);
  const h = Math.max(13.5, 8.0 + lines.length * 3.4);

  drawNeonCard(doc, x, y, w, h, accent, accentDark, 2.4, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.1);
  setText(doc, accent);
  doc.text(`*  ${label.toUpperCase()}`, x + 4.5, y + 5.1);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  setText(doc, C.white);
  doc.text(lines, x + 4.5, y + 9.2, { lineHeightFactor: 1.26 });

  return y + h;
}

interface LoadedLogoInfo {
  dataUrl: string;
  width: number;
  height: number;
}

/** Try loading a remote/data-URL company logo safely into a dataURL with dimensions */
async function loadLogoSafe(logo?: string | null): Promise<LoadedLogoInfo | null> {
  if (!logo || typeof logo !== "string") return null;
  const trimmed = logo.trim();
  if (!trimmed) return null;

  try {
    const img = new Image();
    if (!trimmed.startsWith("data:image/")) {
      img.crossOrigin = "anonymous";
    }
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 2500);
      img.onload = () => {
        clearTimeout(timer);
        resolve();
      };
      img.onerror = () => {
        clearTimeout(timer);
        reject(new Error("error"));
      };
      img.src = trimmed;
    });

    const w = img.naturalWidth || 160;
    const h = img.naturalHeight || 160;
    if (trimmed.startsWith("data:image/png") || trimmed.startsWith("data:image/jpeg")) {
      return { dataUrl: trimmed, width: w, height: h };
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return trimmed.startsWith("data:image/") ? { dataUrl: trimmed, width: w, height: h } : null;
    ctx.drawImage(img, 0, 0);
    return { dataUrl: canvas.toDataURL("image/png"), width: w, height: h };
  } catch {
    if (trimmed.startsWith("data:image/")) {
      return { dataUrl: trimmed, width: 160, height: 160 };
    }
    return null;
  }
}

function drawLogoFitted(
  doc: jsPDF,
  logoInfo: LoadedLogoInfo,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number
) {
  const ratio = Math.min(boxW / Math.max(1, logoInfo.width), boxH / Math.max(1, logoInfo.height));
  const drawW = logoInfo.width * ratio;
  const drawH = logoInfo.height * ratio;
  const dx = boxX + (boxW - drawW) / 2;
  const dy = boxY + (boxH - drawH) / 2;
  const format = logoInfo.dataUrl.startsWith("data:image/jpeg") ? "JPEG" : "PNG";
  doc.addImage(logoInfo.dataUrl, format, dx, dy, drawW, drawH, undefined, "FAST");
}

function buildAddressLine(company?: CompanyProfile | null): string {
  if (!company) return "";
  const parts: string[] = [];
  if (company.address) {
    parts.push(company.number ? `${company.address}, ${company.number}` : company.address);
  }
  if (company.neighborhood) parts.push(company.neighborhood);
  if (company.city) {
    parts.push(company.state ? `${company.city} - ${company.state}` : company.city);
  }
  if (company.cep) parts.push(`CEP ${company.cep}`);
  return parts.join(" • ");
}

function triggerPdfDownload(doc: jsPDF, fileName: string) {
  try {
    doc.save(fileName);
  } catch {
    const blob = doc.output("blob");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 1500);
  }
}

export async function generateSystemManualPdf(
  company?: CompanyProfile | null
): Promise<string> {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
    compress: true,
  });

  const companyName = company?.tradingName?.trim() || "Sua Empresa";
  const modules = resolveCompanyModules(company);
  const rawLogo = (company as any)?.logo_url || company?.logo || null;
  const logoInfo = await loadLogoSafe(rawLogo);

  const todayFormatted = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });

  const pageAccents: RGB[] = [];

  // =========================================================================
  // PÁGINA 01 — CAPA DINÂMICA
  // =========================================================================
  pageAccents.push(C.cyan);
  paintDarkPageBase(doc, 1, companyName, undefined, C.cyan);

  // Subtle geometric dark neon grid behind hero
  setStroke(doc, [15, 24, 42]);
  doc.setLineWidth(0.2);
  for (let gx = 10; gx < PAGE_W; gx += 14) {
    doc.line(gx, 4, gx, 138);
  }
  for (let gy = 10; gy <= 138; gy += 14) {
    doc.line(0, gy, PAGE_W, gy);
  }

  setStroke(doc, [12, 68, 88]);
  doc.setLineWidth(0.5);
  doc.circle(18, 60, 44, "S");
  setStroke(doc, [60, 26, 94]);
  doc.circle(PAGE_W - 16, 78, 50, "S");

  const cx = PAGE_W / 2;

  // Top brand pill
  drawNeonCard(doc, cx - 48, 17, 96, 10, C.cyan, C.card, 5, 0.5);
  setFill(doc, C.emerald);
  doc.circle(cx - 41, 22, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.0);
  setText(doc, C.cyan);
  doc.text("NEXVOLT ORA  •  EDIÇÃO COMPLETA NEON", cx + 2, 23.1, { align: "center" });

  // Vector NEXVOLT Logo Emblem
  drawNeonCard(doc, cx - 13, 32, 26, 26, C.purple, C.card, 5.5, 0.65);
  setStroke(doc, C.cyan);
  doc.setLineWidth(1.1);
  doc.roundedRect(cx - 9.2, 35.8, 18.4, 18.4, 3.6, 3.6, "S");
  setFill(doc, C.cyan);
  doc.triangle(cx + 1, 38.8, cx - 4.6, 45.6, cx + 0.5, 45.6, "F");
  setFill(doc, C.magenta);
  doc.triangle(cx - 1, 51.4, cx + 4.6, 44.6, cx - 0.5, 44.6, "F");

  // Brand Name
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  setText(doc, C.white);
  doc.text("NEXVOLT", cx - 9, 70, { align: "center" });
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.setLineWidth(0.45);
  doc.roundedRect(cx + 12, 62.5, 19, 9, 2.2, 2.2, "FD");
  doc.setFontSize(11);
  setText(doc, C.cyan);
  doc.text("ORA", cx + 21.5, 68.7, { align: "center" });

  // Main Hero Title Box
  drawNeonCard(doc, M, 78, CW, 46, C.cyan, C.card, 4.2, 0.65);
  setFill(doc, C.purple);
  doc.rect(M + 20, 78, CW - 40, 1.2, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(19.5);
  setText(doc, C.white);
  doc.text("MANUAL OFICIAL DE OPERAÇÃO", cx, 93, { align: "center" });

  doc.setFontSize(11.4);
  setText(doc, C.cyan);
  doc.text("GUIA PRÁTICO TELA A TELA — BLOCOS NUMERADOS & CAMPOS", cx, 102, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  setText(doc, C.text);
  doc.text(
    "Documentação detalhada de todos os módulos ativos do sistema: Standby, Atalhos,",
    cx,
    110.5,
    { align: "center" }
  );
  doc.text(
    "Vendas Gráfica, PDV Papelaria, O.S. Assistência Celular, Orçamentos, Caixa e Gestão.",
    cx,
    115.2,
    { align: "center" }
  );

  // Company Identity Card (Dynamic Logo, Name, CNPJ, Phone, Address)
  drawNeonCard(doc, M, 132, CW, 52, C.emerald, C.cardAlt, 4.0, 0.55);

  // Logo frame on the left
  const logoFrameX = M + 6;
  const logoFrameY = 138;
  const logoFrameSize = 38;
  drawNeonCard(doc, logoFrameX, logoFrameY, logoFrameSize, logoFrameSize, C.borderMuted, C.bg, 3.5, 0.4);
  if (logoInfo) {
    try {
      drawLogoFitted(
        doc,
        logoInfo,
        logoFrameX + 2.5,
        logoFrameY + 2.5,
        logoFrameSize - 5,
        logoFrameSize - 5
      );
    } catch {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      setText(doc, C.emerald);
      doc.text(companyName.slice(0, 2).toUpperCase(), logoFrameX + logoFrameSize / 2, logoFrameY + 21, {
        align: "center",
      });
    }
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    setText(doc, C.emerald);
    doc.text(companyName.slice(0, 2).toUpperCase(), logoFrameX + logoFrameSize / 2, logoFrameY + 21, {
      align: "center",
    });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    setText(doc, C.muted);
    doc.text("SEM LOGO", logoFrameX + logoFrameSize / 2, logoFrameY + 28, { align: "center" });
  }

  const infoX = M + 50;
  const infoMaxW = CW - 56;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.0);
  setText(doc, C.emerald);
  doc.text("LICENCIADO E CONFIGURADO PARA", infoX, 140.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.0);
  setText(doc, C.muted);
  doc.text(`Emitido em ${todayFormatted}`, PAGE_W - M - 6, 140.5, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14.0);
  setText(doc, C.white);
  const nameLines = doc.splitTextToSize(companyName.toUpperCase(), infoMaxW);
  doc.text(nameLines.slice(0, 2), infoX, 148);

  const afterNameY = nameLines.length > 1 ? 159.5 : 155;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  setText(doc, C.text);
  const cnpjText = company?.cnpjCpf?.trim()
    ? `CNPJ / CPF: ${company.cnpjCpf.trim()}`
    : "CNPJ / CPF: Não cadastrado (configure na aba Empresa)";
  doc.text(cnpjText, infoX, afterNameY);

  const contactBits: string[] = [];
  if (company?.phone?.trim()) contactBits.push(`Tel/WhatsApp: ${company.phone.trim()}`);
  if (company?.openingTime || company?.closingTime) {
    contactBits.push(`Expediente: ${company.openingTime || "08:00"} às ${company.closingTime || "18:00"}`);
  }
  doc.setFontSize(7.8);
  setText(doc, C.cyan);
  doc.text(
    contactBits.length > 0 ? contactBits.join("   •   ") : "Telefone e horário configuráveis na aba Empresa",
    infoX,
    afterNameY + 5.5
  );

  const addrLine = buildAddressLine(company);
  doc.setFontSize(7.5);
  setText(doc, C.muted);
  const addrWrapped = doc.splitTextToSize(
    addrLine || "Endereço completo ainda não preenchido na aba Empresa.",
    infoMaxW
  );
  doc.text(addrWrapped.slice(0, 2), infoX, afterNameY + 11);

  // Active Modules Card (Gráfica, Papelaria, Assistência Celular)
  drawNeonCard(doc, M, 192, CW, 52, C.purple, C.card, 3.8, 0.55);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  setText(doc, C.white);
  doc.text("MÓDULOS OPERACIONAIS ATIVOS NESTA EMPRESA", M + 6, 200);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  setText(doc, C.muted);
  doc.text(
    `${modules.activeCount} módulo(s) habilitado(s) no perfil atual — telas de Standby e catálogos adaptam-se automaticamente.`,
    M + 6,
    205.2
  );

  const modCards: Array<{
    title: string;
    desc: string;
    active: boolean;
    col: RGB;
    dark: RGB;
  }> = [
    {
      title: "GRÁFICA",
      desc: "Medidas m², Lona/Banner, Fila de Artes, Motoboy e Recibo 2 Vias.",
      active: modules.grafica,
      col: C.magenta,
      dark: C.magentaDark,
    },
    {
      title: "PAPELARIA (PDV)",
      desc: "Código de Barras, Grade Rápida, Troco Automático e Cupom.",
      active: modules.papelaria,
      col: C.cyan,
      dark: C.cyanDark,
    },
    {
      title: "ASSISTÊNCIA CELULAR",
      desc: "Ordem de Serviço, IMEI, Padrão 9 Pontos, Checklist e Garantia.",
      active: modules.celular,
      col: C.purple,
      dark: C.purpleDark,
    },
  ];

  const modW = (CW - 18) / 3;
  modCards.forEach((mc, idx) => {
    const mx = M + 6 + idx * (modW + 3);
    const my = 209.5;
    const border = mc.active ? mc.col : C.borderMuted;
    const fill = mc.active ? mc.dark : C.bgDeep;
    drawNeonCard(doc, mx, my, modW, 29, border, fill, 2.6, mc.active ? 0.5 : 0.25);

    // Status pill
    setFill(doc, mc.active ? C.emerald : C.card);
    setStroke(doc, mc.active ? C.emerald : C.borderMuted);
    doc.setLineWidth(0.25);
    doc.roundedRect(mx + 3.5, my + 3.2, 16, 4.6, 1.4, 1.4, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.6);
    setText(doc, mc.active ? C.bg : C.muted);
    doc.text(mc.active ? "ATIVO" : "INATIVO", mx + 11.5, my + 6.4, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    setText(doc, mc.active ? C.white : C.muted);
    doc.text(mc.title, mx + 3.5, my + 13.0);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.6);
    setText(doc, mc.active ? C.text : C.muted);
    const mLines = doc.splitTextToSize(mc.desc, modW - 7);
    doc.text(mLines, mx + 3.5, my + 17.5, { lineHeightFactor: 1.24 });
  });

  // Cover Bottom Info Card
  drawTipBox(
    doc,
    M,
    252,
    CW,
    "Estrutura em Páginas Detalhadas (1 Tela por Página)",
    "Cada capítulo traz o diagrama real da tela com blocos numerados (1, 2, 3, 4...) e a explicação prática de cada campo, inclusive o que o sistema faz quando algum campo é deixado em branco.",
    C.cyan,
    C.cyanDark
  );

  // =========================================================================
  // PÁGINA 02 — SUMÁRIO COMPLETO (PÁGS. 03 A 17 — TODOS OS 15 CAPÍTULOS)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.purple);
  paintDarkPageBase(doc, 2, companyName, "Sumário Completo • Págs. 03 a 17", C.purple);
  let y = drawChapterHeader(
    doc,
    "SUMÁRIO",
    "Sumário Completo (Págs. 03 a 17)",
    "Índice oficial de todos os 15 capítulos do sistema NEXVOLT ORA — 1 tela detalhada por página.",
    C.purple,
    C.purpleDark
  );

  const tocItems: Array<{
    num: string;
    title: string;
    desc: string;
    page: string;
    col: RGB;
    stage1: boolean;
  }> = [
    {
      num: "01",
      title: "Tela de Standby (Dinâmica conforme Módulos Ativos)",
      desc: "Clima, relógio/data, meta do dia, logo central, botões de entrada, 4 cards e dock.",
      page: "03",
      col: C.cyan,
      stage1: true,
    },
    {
      num: "02",
      title: "Cabeçalho Global & Barra de Atalhos",
      desc: "Receitas, Despesas, Lucro Hoje, Meta e os 8 botões rápidos do topo.",
      page: "04",
      col: C.purple,
      stage1: true,
    },
    {
      num: "03",
      title: "Nova Venda Gráfica — Parte 1 (Cadastro, Itens & Ajustes)",
      desc: "Dados do cliente ('Cliente Consumidor'), motoboy, itens/custos, Modo Cliente e Calc m².",
      page: "05",
      col: C.magenta,
      stage1: true,
    },
    {
      num: "04",
      title: "Nova Venda Gráfica — Parte 2 (Pagamento, Sinal, PDF & WhatsApp)",
      desc: "Formas de pagamento, sinal p/ Retiradas, finalização, notinha 2 vias e WhatsApp.",
      page: "06",
      col: C.emerald,
      stage1: true,
    },
    {
      num: "05",
      title: "Modo Venda Papelaria (PDV Rápido)",
      desc: "Busca por código de barras/nome, grade balcão, troco automático e cupom rápido.",
      page: "07",
      col: C.sky,
      stage1: true,
    },
    {
      num: "06",
      title: "Modo Assistência Celular (Ordem de Serviço)",
      desc: "Aparelho, IMEI, senha/padrão 9 pontos, checklist, defeito, peças e O.S./garantia.",
      page: "08",
      col: C.purple,
      stage1: true,
    },
    {
      num: "07",
      title: "Tela Orçamento (Lousa de Desenho, Medidas m² e Resumo)",
      desc: "3 colunas: Lousa (Expandir no tablet), Medidas/Ilhós/Estrutura, Cartão x PIX e PDF.",
      page: "09",
      col: C.amber,
      stage1: true,
    },
    {
      num: "08",
      title: "Aba Painel & Controle de Caixa",
      desc: "Abertura com troco inicial, sincronização em tempo real, conferência e fechamento.",
      page: "10",
      col: C.emerald,
      stage1: true,
    },
    {
      num: "09",
      title: "Fila de Artes & Materiais de Hoje",
      desc: "Cadastro com alarme, troca de etapas, envio ao PDV e entregas do dia.",
      page: "11",
      col: C.magenta,
      stage1: true,
    },
    {
      num: "10",
      title: "Retiradas & Buscar Cliente / Pedidos",
      desc: "Localizar pedidos antigos ou pendentes, baixa parcial/total e 2ª via da notinha.",
      page: "12",
      col: C.amber,
      stage1: true,
    },
    {
      num: "11",
      title: "Abas Despesas & Gastos e Meta",
      desc: "Gastos avulsos diários em Despesas vs contas fixas e metas em Gastos & Meta.",
      page: "13",
      col: C.rose,
      stage1: true,
    },
    {
      num: "12",
      title: "Abas Produtos & Clientes",
      desc: "Catálogo custo x venda, importação por foto da notinha e histórico do cliente.",
      page: "14",
      col: C.teal,
      stage1: true,
    },
    {
      num: "13",
      title: "Aba Relatórios & Consultor Financeiro (70/20/10)",
      desc: "Filtros (Tudo, Hoje, 7 dias, Por Data), lucro líquido real e alertas de risco.",
      page: "15",
      col: C.purple,
      stage1: true,
    },
    {
      num: "14",
      title: "Abas Empresa, Atendentes & Usuários",
      desc: "Módulos Gráfica/Papelaria/Celular, logo/CNPJ, backup .json e permissões restritas.",
      page: "16",
      col: C.emerald,
      stage1: true,
    },
    {
      num: "15",
      title: "Aba Suporte / Pagamento & Guia de Atalhos",
      desc: "Chamados (texto, áudio ou imagem), renovação PIX/Cartão e teclas rápidas.",
      page: "17",
      col: C.cyan,
      stage1: true,
    },
  ];

  let tocY = y;
  for (const item of tocItems) {
    const rowH = 12.0;
    drawNeonCard(
      doc,
      M,
      tocY,
      CW,
      rowH,
      item.stage1 ? item.col : C.borderMuted,
      item.stage1 ? C.card : C.cardAlt,
      2.2,
      item.stage1 ? 0.35 : 0.25
    );

    // Chapter badge
    setFill(doc, item.stage1 ? item.col : C.bgDeep);
    if (!item.stage1) {
      setStroke(doc, item.col);
      doc.setLineWidth(0.25);
    }
    doc.roundedRect(M + 2.2, tocY + 2.2, 10.5, 7.6, 1.5, 1.5, item.stage1 ? "F" : "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    setText(doc, item.stage1 ? C.bg : item.col);
    doc.text(item.num, M + 7.45, tocY + 7.0, { align: "center" });

    // Title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    setText(doc, item.stage1 ? C.white : C.text);
    doc.text(item.title, M + 15.5, tocY + 5.2);

    // Description
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    setText(doc, C.muted);
    doc.text(item.desc, M + 15.5, tocY + 9.4);

    // Page pill
    setFill(doc, C.bgDeep);
    setStroke(doc, item.col);
    doc.setLineWidth(0.3);
    doc.roundedRect(M + CW - 20.5, tocY + 2.6, 17.5, 6.8, 1.6, 1.6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.9);
    setText(doc, item.col);
    doc.text(`Pág. ${item.page}`, M + CW - 11.75, tocY + 6.9, { align: "center" });

    tocY += rowH + 1.85;
  }

  drawTipBox(
    doc,
    M,
    tocY + 1.5,
    CW,
    "Manual Completo Ilustrado — 17 Páginas (15 Capítulos)",
    "Todas as 17 páginas deste manual estão completas: da Capa Dinâmica ao Guia de Atalhos do Teclado, cobrindo vendas (Gráfica, Papelaria e Celular), Orçamentos em m², Caixa, Fila de Artes, Retiradas, Despesas, Produtos, Relatórios 70/20/10, Empresa e Suporte.",
    C.purple,
    C.purpleDark
  );

  // =========================================================================
  // PÁGINA 03 — CAPÍTULO 01: TELA DE STANDBY (DINÂMICA CONFORME MÓDULOS ATIVOS)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.cyan);
  paintDarkPageBase(doc, 3, companyName, "Cap. 01 • Tela de Standby", C.cyan);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 01",
    "Tela de Standby (Dinâmica conforme Módulos Ativos)",
    "Tela de descanso interativa do balcão: clima ao vivo, relógio, meta do dia, atalhos e entrada rápida.",
    C.cyan,
    C.cyanDark
  );

  // Diagram: Standby Screen (h = 84mm)
  const sbH = 84;
  drawMockWindow(
    doc,
    M,
    y,
    CW,
    sbH,
    `Standby NEXVOLT ORA — ${
      modules.activeCount > 1
        ? `${modules.activeCount} Módulos Ativos`
        : modules.grafica
          ? "Modo Gráfica"
          : modules.papelaria
            ? "Modo Papelaria"
            : "Modo Assistência Celular"
    }`,
    C.cyan
  );

  // Thin top bar inside Standby mockup
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 4, y + 7.5, CW - 8, 5.8, 1.4, 1.4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.white);
  doc.text(companyName.toUpperCase().slice(0, 26), M + 7, y + 11.2);
  setText(doc, C.cyan);
  doc.text("Atendente: Operador  |  Fundo  |  Tela Cheia  |  Sair", M + CW - 7, y + 11.2, {
    align: "right",
  });

  // Row 1 inside Standby: (1) Clima | (2) Relógio/Data | (3) Meta do Dia
  const row1Y = y + 15.2;
  drawNeonCard(doc, M + 4, row1Y, 46, 15.5, C.sky, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  setText(doc, C.white);
  doc.text("27°C", M + 8, row1Y + 7.2);
  doc.setFontSize(4.8);
  setText(doc, C.sky);
  doc.text(company?.city ? `${company.city}` : "Cidade - UF", M + 22, row1Y + 6.4);
  setText(doc, C.muted);
  doc.text("Céu limpo", M + 22, row1Y + 10.6);
  drawPin(doc, M + 48, row1Y + 2, 1, C.sky);

  drawNeonCard(doc, M + 53, row1Y, 74, 15.5, C.cyan, C.card, 2.0, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  setText(doc, C.white);
  doc.text("09:42:18", M + 90, row1Y + 7.8, { align: "center" });
  doc.setFontSize(4.8);
  setText(doc, C.cyan);
  doc.text("Quarta-feira, 14 de Dezembro", M + 90, row1Y + 12.6, { align: "center" });
  drawPin(doc, M + 125, row1Y + 2, 2, C.cyan);

  drawNeonCard(doc, M + 130, row1Y, 48, 15.5, C.magenta, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.0);
  setText(doc, C.magenta);
  doc.text("META DO DIA", M + 134, row1Y + 5.2);
  setText(doc, C.white);
  doc.setFontSize(6.6);
  doc.text("R$ 800,00", M + 134, row1Y + 9.8);
  setText(doc, C.emerald);
  doc.setFontSize(4.7);
  doc.text("78% atingida", M + 134, row1Y + 13.6);
  setStroke(doc, C.emerald);
  doc.setLineWidth(0.9);
  doc.circle(M + 170.5, row1Y + 8.5, 4.2, "S");
  drawPin(doc, M + 176, row1Y + 2, 3, C.magenta);

  // Row 2 inside Standby: (4) Logo Central
  const row2Y = y + 32.8;
  drawNeonCard(doc, M + 52, row2Y, 78, 14.5, C.cyan, C.bg, 2.6, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.0);
  setText(doc, C.white);
  doc.text(
    logoInfo ? "[ LOGO CENTRAL DA EMPRESA ]" : companyName.toUpperCase().slice(0, 22),
    M + 91,
    row2Y + 7.6,
    { align: "center" }
  );
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.6);
  setText(doc, C.cyan);
  doc.text("Pedestal luminoso com halo neon", M + 91, row2Y + 12.0, { align: "center" });
  drawPin(doc, M + 128, row2Y + 2, 4, C.amber);

  // Row 3 inside Standby: (5) Dynamic Primary CTA Buttons
  const ctaY = y + 49.5;
  if (modules.activeCount === 1) {
    const singleLabel = modules.grafica
      ? "INICIAR NOVA VENDA"
      : modules.papelaria
        ? "VENDA PAPELARIA"
        : "ASSISTÊNCIA CELULAR";
    const singleSub = modules.grafica
      ? "CLIQUE AQUI OU PRESSIONE ENTER"
      : modules.papelaria
        ? "CLIQUE OU ENTER P/ PDV BALCÃO"
        : "CLIQUE OU ENTER P/ ABRIR O.S.";
    const singleCol = modules.grafica ? C.emerald : modules.papelaria ? C.cyan : C.purple;
    setFill(doc, singleCol);
    doc.roundedRect(M + 36, ctaY, 110, 9.5, 4.5, 4.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    setText(doc, C.bg);
    doc.text(singleLabel, M + 91, ctaY + 4.5, { align: "center" });
    doc.setFontSize(4.4);
    doc.text(singleSub, M + 91, ctaY + 7.8, { align: "center" });
  } else {
    const activeBtns: Array<{ t: string; sub: string; col: RGB }> = [];
    if (modules.grafica) activeBtns.push({ t: "VENDA GRÁFICA", sub: "MEDIDAS M² & PRODUÇÃO", col: C.emerald });
    if (modules.papelaria) activeBtns.push({ t: "VENDA PAPELARIA", sub: "PDV RÁPIDO • BALCÃO", col: C.cyan });
    if (modules.celular) activeBtns.push({ t: "ASSISTÊNCIA CELULAR", sub: "ORDEM DE SERVIÇO", col: C.purple });
    const bw = (CW - 12 - (activeBtns.length - 1) * 3) / activeBtns.length;
    activeBtns.forEach((b, idx) => {
      const bx = M + 6 + idx * (bw + 3);
      setFill(doc, b.col);
      doc.roundedRect(bx, ctaY, bw, 9.5, 4.2, 4.2, "F");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(5.7);
      setText(doc, C.bg);
      doc.text(b.t, bx + bw / 2, ctaY + 4.4, { align: "center" });
      doc.setFontSize(4.1);
      doc.text(b.sub, bx + bw / 2, ctaY + 7.7, { align: "center" });
    });
  }
  drawPin(doc, M + 174, ctaY + 1.5, 5, C.emerald);

  // Row 4: (6) 4 Cards Inferiores
  const cardsY = y + 61.2;
  const sbCards: Array<{ t: string; v: string; c: RGB }> = [
    { t: "CAIXA", v: "ABERTO", c: C.emerald },
    { t: "PENDENTES", v: "4", c: C.cyan },
    { t: "ENTREGAS", v: "6", c: C.magenta },
    { t: "ORÇAMENTOS", v: "3", c: C.amber },
  ];
  sbCards.forEach((sc, idx) => {
    const bx = M + 4 + idx * 44;
    drawNeonCard(doc, bx, cardsY, 41, 10.5, sc.c, C.card, 1.8, 0.35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.6);
    setText(doc, C.muted);
    doc.text(sc.t, bx + 4, cardsY + 4.3);
    doc.setFontSize(6.2);
    setText(doc, sc.c);
    doc.text(sc.v, bx + 4, cardsY + 8.6);
  });
  drawPin(doc, M + 178, cardsY + 2, 6, C.amber);

  // Row 5: (7) Barra Inferior do Atendente (Dock)
  const dockY = y + 73.6;
  drawNeonCard(doc, M + 4, dockY, CW - 8, 8.2, C.cyan, C.cardAlt, 1.6, 0.3);
  const dockLabels = ["Início", "Vendas", "Orçam.", "Clientes", "Fila Artes", "Entregas", "Relatórios", "Empresa"];
  dockLabels.forEach((dl, idx) => {
    const dx = M + 6 + idx * 21.3;
    if (idx === 0) {
      setFill(doc, C.cyanDark);
      doc.roundedRect(dx - 1, dockY + 1.2, 19.5, 5.8, 1.1, 1.1, "F");
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.6);
    setText(doc, idx === 0 ? C.white : C.text);
    doc.text(dl, dx + 8.7, dockY + 5.2, { align: "center" });
  });
  drawPin(doc, M + 176, dockY + 2, 7, C.purple);

  y += sbH + 4;

  // 7 Practical Steps on Page 03 (2-column grid for crisp readability + tip box)
  y = drawStepsGrid2Col(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Clima em Tempo Real",
        body: "Exibe temperatura e previsão da cidade cadastrada na aba Empresa. Se o endereço estiver em branco, usa a localização do navegador ou padrão São Paulo - SP.",
        color: C.sky,
      },
      {
        num: 2,
        title: "Relógio Digital & Data",
        body: "Mostra hora oficial com segundos ao vivo e data completa por extenso para conferência rápida do operador no balcão.",
        color: C.cyan,
      },
      {
        num: 3,
        title: "Meta do Dia (Lucro Líquido)",
        body: "Acompanha o % atingido com anel circular e valor de lucro hoje. Se nenhuma meta diária foi definida em Gastos & Meta, exibe 'Não definida'.",
        color: C.magenta,
      },
      {
        num: 4,
        title: "Logo Central Flutuante",
        body: "Exibe a logo real da empresa (aba Empresa). Se não houver logo enviada, gera emblema automático com o nome; use o ícone no topo para trocar o fundo.",
        color: C.amber,
      },
      {
        num: 5,
        title: "Botões Centrais Dinâmicos",
        body: "Com 1 módulo ativo exibe o botão único 'INICIAR NOVA VENDA' (atalho ENTER). Com 2 ou 3 ativos mostra 'VENDA GRÁFICA', 'VENDA PAPELARIA' e 'ASSISTÊNCIA CELULAR'.",
        color: C.emerald,
      },
      {
        num: 6,
        title: "4 Cards Inferiores Rápidos",
        body: "CAIXA (abre/fecha gaveta), PENDENTES (baixa em Retiradas), ENTREGAS (agendadas p/ hoje) e ORÇAMENTOS (orçamentos guardados no banco).",
        color: C.amber,
      },
      {
        num: 7,
        title: "Barra Inferior do Atendente (Dock)",
        body: "8 atalhos diretos no rodapé para pular sem rodeios para Vendas, Orçamentos, Clientes, Fila de Artes, Entregas, Relatórios ou Empresa.",
        color: C.purple,
      },
    ],
    C.cyan,
    3.5,
    2.2
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Atalho de Entrada Instantânea & Segurança de Caixa",
    "Pressione ENTER ou ESPAÇO na tela de Standby para iniciar o atendimento imediatamente. Se o Caixa do Dia ainda estiver fechado, o sistema abre direto a janela de Abertura de Caixa para liberar as vendas.",
    C.cyan,
    C.cyanDark
  );

  // =========================================================================
  // PÁGINA 04 — CAPÍTULO 02: CABEÇALHO GLOBAL & BARRA DE ATALHOS
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.purple);
  paintDarkPageBase(doc, 4, companyName, "Cap. 02 • Cabeçalho & Atalhos", C.purple);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 02",
    "Cabeçalho Global & Barra de Atalhos",
    "Indicadores financeiros em Regime de Caixa Real no topo e os 8 botões de acesso rápido do sistema.",
    C.purple,
    C.purpleDark
  );

  // Diagram: Global Header (h = 64mm)
  const hdrH = 64;
  drawMockWindow(doc, M, y, CW, hdrH, "Cabeçalho Fixo Global — Indicadores & Barra de Atalhos", C.purple);

  // Row 1 inside Header mockup: Brand + 4 KPI Cards (1..4)
  drawNeonCard(doc, M + 4, y + 8.5, 42, 16, C.borderMuted, C.card, 1.8, 0.3);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.white);
  doc.text(companyName.toUpperCase().slice(0, 16), M + 7, y + 14.5);
  doc.setFontSize(4.4);
  setText(doc, C.cyan);
  doc.text("09:42:18  •  QUA 14 DEZ", M + 7, y + 20.5);

  const kpiTop: Array<{ num: number; t: string; v: string; c: RGB }> = [
    { num: 1, t: "RECEITAS HOJE", v: "R$ 1.240,00", c: C.emerald },
    { num: 2, t: "DESPESAS HOJE", v: "R$ 210,00", c: C.magenta },
    { num: 3, t: "LUCRO HOJE", v: "R$ 785,00", c: C.cyan },
    { num: 4, t: "META DO DIA", v: "98%  R$ 800", c: C.purple },
  ];
  kpiTop.forEach((k, idx) => {
    const kx = M + 48 + idx * 32.5;
    drawNeonCard(doc, kx, y + 8.5, 30.8, 16, k.c, C.card, 1.8, 0.35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.2);
    setText(doc, k.c);
    doc.text(k.t, kx + 2.5, y + 13.5);
    doc.setFontSize(5.6);
    setText(doc, C.white);
    doc.text(k.v, kx + 2.5, y + 19.8);
    drawPin(doc, kx + 28.5, y + 9.5, k.num, k.c);
  });

  // Middle menu strip (tabs preview)
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 4, y + 26.5, CW - 8, 9.5, 1.6, 1.6, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.6);
  setText(doc, C.muted);
  doc.text(
    "ABAS:  Tela de Descanso  |  Nova Venda  |  Orçamento  |  Painel  |  Despesas  |  Produtos  |  Clientes  |  Suporte / Pagamento  |  Relatórios  |  Empresa",
    M + 7,
    y + 30.8
  );
  setText(doc, C.emerald);
  doc.setFontSize(4.3);
  doc.text(
    "Cartão do Usuário (Direita):  Nuvem SuperDB  •  Som ON/OFF  •  Tela Cheia  •  Tema Claro/Escuro  •  Sair",
    M + 7,
    y + 34.4
  );

  // Row 3: 8 Quick Action Buttons (5..12) in 2 rows of 4 for clean legibility inside diagram
  const quickHdrBtns: Array<{ num: number; label: string; col: RGB }> = [
    { num: 5, label: "MATERIAIS DE HOJE", col: C.cyan },
    { num: 6, label: "BUSCAR CLIENTE & PEDIDOS", col: C.sky },
    { num: 7, label: "RETIRADAS: 4", col: C.amber },
    { num: 8, label: "ORÇAMENTOS: 3", col: C.cyan },
    { num: 9, label: "FILA DE ARTES: 2", col: C.magenta },
    { num: 10, label: "METAS DA SEMANA", col: C.emerald },
    { num: 11, label: "CAIXA ABERTO", col: C.emerald },
    { num: 12, label: "CALCULADORA", col: C.purple },
  ];
  quickHdrBtns.forEach((qb, idx) => {
    const colIdx = idx % 4;
    const rowIdx = Math.floor(idx / 4);
    const bx = M + 4 + colIdx * 43.8;
    const by = y + 38.5 + rowIdx * 11.5;
    drawNeonCard(doc, bx, by, 41.6, 9.2, qb.col, C.card, 1.8, 0.35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.3);
    setText(doc, C.white);
    doc.text(qb.label, bx + 19.5, by + 5.7, { align: "center" });
    drawPin(doc, bx + 39.2, by + 2.2, qb.num, qb.col);
  });

  y += hdrH + 3.5;

  // 2-Column Grid for all 12 items (1..4 Indicators + 5..12 Shortcut Buttons)
  y = drawStepsGrid2Col(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Receitas Hoje",
        body: "Soma tudo que entrou em dinheiro/PIX/cartão hoje (vendas pagas, sinais recebidos e baixas de Retiradas).",
        color: C.emerald,
      },
      {
        num: 2,
        title: "Despesas Hoje",
        body: "Soma as despesas avulsas registradas com a data de hoje na aba Despesas (tintas, frete, insumos).",
        color: C.magenta,
      },
      {
        num: 3,
        title: "Lucro Hoje (Regime de Caixa)",
        body: "Receitas Hoje - 100% do Custo das vendas de hoje - Despesas Hoje. Pode ficar negativo em vermelho se houve prejuízo.",
        color: C.cyan,
      },
      {
        num: 4,
        title: "Meta do Dia",
        body: "Percentual alcançado do alvo diário de lucro líquido. Ao bater 100%, exibe o excedente e toca fanfarra.",
        color: C.purple,
      },
      {
        num: 5,
        title: "MATERIAIS DE HOJE",
        body: "Lista pedidos e produções com data de entrega agendada para hoje. Mostra 0 se nenhum prazo cair hoje.",
        color: C.cyan,
      },
      {
        num: 6,
        title: "BUSCAR CLIENTE & PEDIDOS",
        body: "Pesquisa instantânea por nome ou telefone em todo o histórico, permitindo baixar recibo ou quitar saldo.",
        color: C.sky,
      },
      {
        num: 7,
        title: "RETIRADAS",
        body: "Abre a fila de pedidos pendentes de entrega ou com saldo a receber (sinais). Clique para dar baixa.",
        color: C.amber,
      },
      {
        num: 8,
        title: "ORÇAMENTOS",
        body: "Acesso direto aos orçamentos guardados (Nova Venda e Orçamentos & Medidas) para editar ou faturar.",
        color: C.cyan,
      },
      {
        num: 9,
        title: "FILA DE ARTES",
        body: "Painel visual das artes em criação/aprovação, com prioridade, prazo e lembretes para a equipe.",
        color: C.magenta,
      },
      {
        num: 10,
        title: "METAS DA SEMANA",
        body: "Mostra o gráfico semanal de lucro líquido dia a dia comparado à meta configurada na aba Gastos & Meta.",
        color: C.emerald,
      },
      {
        num: 11,
        title: "CAIXA ABERTO / FECHADO",
        body: "Abre o gerenciamento da gaveta para iniciar o dia, conferir PIX/Cartão/Dinheiro ou fechar o turno.",
        color: C.emerald,
      },
      {
        num: 12,
        title: "CALCULADORA",
        body: "Abre a calculadora flutuante arrastável sem sair da tela atual (também via F2 ou Alt+C no teclado).",
        color: C.purple,
      },
    ],
    C.purple,
    3.5,
    1.8
  );

  // =========================================================================
  // PÁGINA 05 — CAPÍTULO 03: NOVA VENDA GRÁFICA (PARTE 1)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.magenta);
  paintDarkPageBase(doc, 5, companyName, "Cap. 03 • Venda Gráfica (Parte 1)", C.magenta);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 03",
    "Nova Venda Gráfica — Parte 1 (Blocos & Ajustes)",
    "Preenchimento do cliente, entrega por motoboy, lançamento de itens/custos, Modo Cliente e Calc m².",
    C.magenta,
    C.magentaDark
  );

  // Diagram: SaleForm Parte 1 (h = 78mm)
  const sf1H = 78;
  drawMockWindow(doc, M, y, CW, sf1H, "Nova Venda Gráfica — Estrutura Principal dos 4 Blocos", C.magenta);

  // Left Column (108mm): (1) Dados do Cliente + (3) Itens e Serviços Adicionados
  drawNeonCard(doc, M + 4, y + 8.5, 108, 30, C.cyan, C.card, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.cyan);
  doc.text("DADOS DO CLIENTE", M + 7, y + 13.2);
  setFill(doc, C.cyan);
  doc.roundedRect(M + 77, y + 10.2, 27, 4.5, 1.1, 1.1, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.2);
  doc.text("Localizar Cliente", M + 90.5, y + 13.3, { align: "center" });

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 15.8, 52, 5.6, 1.1, 1.1, "F");
  doc.roundedRect(M + 61, y + 15.8, 46, 5.6, 1.1, 1.1, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.5);
  setText(doc, C.text);
  doc.text("Nome (Opcional -> Cliente Consumidor)", M + 8.5, y + 19.5);
  doc.text("Telefone / WhatsApp", M + 63, y + 19.5);

  doc.roundedRect(M + 7, y + 22.8, 48, 5.0, 1.1, 1.1, "F");
  doc.roundedRect(M + 57, y + 22.8, 50, 5.0, 1.1, 1.1, "F");
  setText(doc, C.muted);
  doc.text("Data Pedido | Previsão Entrega", M + 8.5, y + 26.2);
  doc.text("Imagens do Cliente / Orçamento", M + 59, y + 26.2);

  doc.setFontSize(4.3);
  setText(doc, C.magenta);
  doc.text("Ctrl+V ou Anexar imagens/artes de referência (opcional)", M + 7, y + 34.5);
  drawPin(doc, M + 109.5, y + 10, 1, C.cyan);

  // (3) Itens e Serviços Adicionados
  drawNeonCard(doc, M + 4, y + 40.5, 108, 34, C.sky, C.card, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.white);
  doc.text("ITENS E SERVIÇOS ADICIONADOS", M + 7, y + 45.2);
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 76, y + 42.2, 31, 4.6, 1.1, 1.1, "FD");
  setText(doc, C.cyan);
  doc.setFontSize(4.3);
  doc.text("+ Adicionar Linha", M + 91.5, y + 45.4, { align: "center" });

  // Item row header + line
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 48.5, 100, 7.2, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  setText(doc, C.text);
  doc.text("1  Banner Lona 440g", M + 9, y + 53.0);
  setText(doc, C.muted);
  doc.text("Qtd: 2", M + 44, y + 53.0);
  setText(doc, C.rose);
  doc.text("Custo Unit", M + 58, y + 53.0);
  setText(doc, C.emerald);
  doc.text("Preço Venda", M + 78, y + 53.0);
  setText(doc, C.white);
  doc.text("Total", M + 104, y + 53.0, { align: "right" });

  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 7, y + 57.5, 100, 5.5, 1.0, 1.0, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.3);
  setText(doc, C.cyan);
  doc.text("Catálogo Gráfica + Autocomplete (digite 2+ letras na descrição)", M + 9, y + 61.1);

  // Vendas Rápidas strip inside box 3
  setFill(doc, C.magentaDark);
  doc.roundedRect(M + 7, y + 65, 100, 6.8, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.3);
  setText(doc, C.magenta);
  doc.text("VENDAS RÁPIDAS:  [Xerox]  [Impr. Cor]  [Plastif.]  [Foto 3x4]  (+Configurar)", M + 9, y + 69.3);
  drawPin(doc, M + 109.5, y + 42, 3, C.sky);

  // Right Column (64mm): (2) Serviço de Motoboy + (4) Ajustes Financeiros
  drawNeonCard(doc, M + 115, y + 8.5, 63, 25, C.purple, C.card, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.3);
  setText(doc, C.white);
  doc.text("SERVIÇO DE MOTOBOY", M + 118, y + 13.2);
  setFill(doc, C.bgDeep);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 118, y + 15.5, 57, 6.0, 1.1, 1.1, "FD");
  setText(doc, C.cyan);
  doc.setFontSize(4.6);
  doc.text("[X] Ativar Motoboy  |  Frete R$ 15,00", M + 120.5, y + 19.4);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.3);
  setText(doc, C.muted);
  doc.text("CEP automático + Endereço + Rota GPS", M + 118, y + 26.2);
  doc.text("Botão enviar trajeto no WhatsApp", M + 118, y + 30.2);
  drawPin(doc, M + 175.5, y + 10, 2, C.purple);

  drawNeonCard(doc, M + 115, y + 35.5, 63, 39, C.emerald, C.card, 2.2, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.3);
  setText(doc, C.white);
  doc.text("AJUSTES FINANCEIROS", M + 118, y + 40.2);

  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 118, y + 42.5, 57, 5.8, 1.2, 1.2, "FD");
  setText(doc, C.emerald);
  doc.setFontSize(4.5);
  doc.text("Modo Cliente: ATIVO (Esconde Custos)", M + 146.5, y + 46.3, { align: "center" });

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 118, y + 50, 57, 5.5, 1.1, 1.1, "F");
  setText(doc, C.rose);
  doc.text("Custo de Compra / Venda (Oculto)", M + 120.5, y + 53.6);

  doc.roundedRect(M + 118, y + 57, 57, 5.5, 1.1, 1.1, "F");
  setText(doc, C.text);
  doc.text("Desconto Final Concedido (R$)", M + 120.5, y + 60.6);

  setFill(doc, C.cyan);
  doc.roundedRect(M + 118, y + 64.5, 57, 6.8, 1.6, 1.6, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.8);
  doc.text("Calc m² (F4)  •  Largura x Altura", M + 146.5, y + 69.0, { align: "center" });
  drawPin(doc, M + 175.5, y + 37, 4, C.emerald);

  y += sf1H + 4;

  // Detailed explanations of the 4 blocks + blank field behavior
  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Dados do Cliente, Localizar Cliente & Imagens do Orçamento",
        body: "Preenche os dados que vão sair na notinha PDF. Se deixar o Nome em branco, o sistema salva automaticamente como 'Cliente Consumidor' e gera o recibo normalmente. Telefone em branco apenas não preenche o destinatário do WhatsApp; Previsão de Entrega em branco não inclui o pedido em 'Materiais de Hoje'. Use 'Localizar Cliente' para puxar cadastros antigos e 'Imagens do Cliente / Orçamento' (Anexar ou Ctrl+V) para salvar artes/croquis junto ao pedido.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Serviço de Motoboy (Ativar Motoboy)",
        body: "Marque 'Ativar Motoboy' para somar a taxa de frete ao total do pedido e habilitar o endereço de entrega (com busca automática por CEP ou texto livre), gerando link de trajeto no Google Maps e botão 'WhatsApp Motoboy'. Se deixar desmarcado, o pedido é tratado como retirada no balcão (frete R$ 0,00).",
        color: C.purple,
      },
      {
        num: 3,
        title: "Itens e Serviços Adicionados (Custo Unit, Preço Venda, + Adicionar Linha)",
        body: "Digite a descrição (a partir de 2 letras abre sugestões do catálogo Gráfica), Qtd, Custo Unit e Preço Venda, ou clique em '+ Adicionar Linha' para mais itens (ou use os botões coloridos de Vendas Rápidas). Se deixar 'Custo Unit' em branco, o sistema considera custo R$ 0,00 — atenção para não inflar o lucro. É obrigatório ter ao menos 1 item com descrição para salvar.",
        color: C.sky,
      },
      {
        num: 4,
        title: "Ajustes Financeiros (Modo Cliente: ATIVO, Desconto Final e Calc m² F4)",
        body: "Ative 'Modo Cliente: ATIVO' quando houver cliente olhando o monitor do balcão: ele esconde imediatamente Custo de Compra, Custo da Venda e Lucro do Pedido. 'Desconto Final' em branco assume R$ 0,00. Pressione F4 (ou clique no botão flutuante 'Calc m² (F4)') para calcular Largura x Altura x Valor do m² e lançar o preço direto na venda.",
        color: C.emerald,
      },
    ],
    C.magenta,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Permissão de Atendente no Formulário de Venda",
    "Quando o usuário logado é Atendente (sem desbloqueio do Administrador), os campos de Custo Unitário e Lucro ficam ocultos por padrão e os preços de catálogo ficam travados contra alteração acidental.",
    C.magenta,
    C.magentaDark
  );

  // =========================================================================
  // PÁGINA 06 — CAPÍTULO 04: NOVA VENDA GRÁFICA (PARTE 2)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.emerald);
  paintDarkPageBase(doc, 6, companyName, "Cap. 04 • Venda Gráfica (Parte 2)", C.emerald);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 04",
    "Nova Venda Gráfica — Parte 2 (Pagamento, PDF & WhatsApp)",
    "Formas de pagamento, lançamento de Sinal/Entrada para Retiradas, notinha PDF em 2 vias e WhatsApp.",
    C.emerald,
    C.emeraldDark
  );

  // Diagram: Checkout + Receipt 2-Vias + WhatsApp (h = 78mm)
  const sf2H = 78;
  drawMockWindow(doc, M, y, CW, sf2H, "Finalização da Venda Gráfica — Checkout, Notinha 2 Vias & WhatsApp", C.emerald);

  // Left: Payment & Save controls (90mm)
  drawNeonCard(doc, M + 4, y + 8.5, 90, 65.5, C.cyan, C.card, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.0);
  setText(doc, C.text);
  doc.text("FORMA DE PAGAMENTO DA ENTRADA / SINAL", M + 7, y + 13.5);

  ["DINHEIRO", "CARTÃO", "PIX"].forEach((pm, idx) => {
    const px = M + 7 + idx * 28.5;
    setFill(doc, idx === 2 ? C.magentaDark : C.bgDeep);
    setStroke(doc, idx === 2 ? C.magenta : C.borderMuted);
    doc.roundedRect(px, y + 15.5, 26.5, 7.5, 1.4, 1.4, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.7);
    setText(doc, idx === 2 ? C.magenta : C.text);
    doc.text(pm, px + 13.25, y + 20.3, { align: "center" });
  });
  drawPin(doc, M + 91.5, y + 15, 1, C.magenta);

  // Sinal / Entrada Recebida
  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 7, y + 25.5, 84, 9.5, 1.4, 1.4, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.6);
  setText(doc, C.emerald);
  doc.text("SINAL / ENTRADA RECEBIDA (R$)", M + 9.5, y + 29.4);
  setText(doc, C.white);
  doc.setFontSize(5.8);
  doc.text("R$ 150,00  (Saldo p/ Retiradas: R$ 150,00)", M + 9.5, y + 33.4);
  drawPin(doc, M + 91.5, y + 26.5, 2, C.emerald);

  // Totais live box
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 37, 84, 12.5, 1.4, 1.4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.cyan);
  doc.text("Total Cobrado: R$ 300,00", M + 10, y + 42.0);
  doc.setFontSize(4.6);
  setText(doc, C.emerald);
  doc.text("Pago (Sinal): R$ 150,00", M + 10, y + 46.8);
  setText(doc, C.amber);
  doc.text("Saldo a Receber: R$ 150,00", M + 88, y + 46.8, { align: "right" });

  // Main save buttons
  setFill(doc, C.magenta);
  doc.roundedRect(M + 7, y + 51.8, 41, 7.5, 1.5, 1.5, "F");
  setText(doc, C.white);
  doc.setFontSize(4.9);
  doc.text("Salvar no Sistema", M + 27.5, y + 56.5, { align: "center" });

  setFill(doc, C.cyan);
  doc.roundedRect(M + 50, y + 51.8, 41, 7.5, 1.5, 1.5, "F");
  setText(doc, C.bg);
  doc.text("Orçamento", M + 70.5, y + 56.5, { align: "center" });
  drawPin(doc, M + 91.5, y + 53, 3, C.cyan);

  // Bottom 4 output buttons
  const outBtns: Array<{ t: string; c: RGB }> = [
    { t: "Emissão PDF", c: C.cyan },
    { t: "Imprimir Cupom", c: C.amber },
    { t: "Faturar Whats", c: C.emerald },
    { t: "Limpar", c: C.muted },
  ];
  outBtns.forEach((ob, idx) => {
    const ox = M + 7 + idx * 21.2;
    setFill(doc, C.bgDeep);
    setStroke(doc, ob.c);
    doc.roundedRect(ox, y + 61.5, 20.0, 9.0, 1.2, 1.2, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.0);
    setText(doc, ob.c);
    doc.text(ob.t, ox + 10, y + 66.8, { align: "center" });
  });

  // Right: (4) Notinha PDF 2 Vias + (5) WhatsApp Preview (81mm)
  drawNeonCard(doc, M + 97, y + 8.5, 81, 37, C.amber, C.cardAlt, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.1);
  setText(doc, C.amber);
  doc.text("NOTINHA PDF EM 2 VIAS (FOLHA A4)", M + 100, y + 13.5);

  // Mini 2-copy sheet inside card
  setFill(doc, C.white);
  doc.roundedRect(M + 101, y + 16, 73, 12, 1.0, 1.0, "F");
  setFill(doc, C.cyan);
  doc.rect(M + 101, y + 16, 73, 1.5, "F");
  doc.setFontSize(4.2);
  setText(doc, C.bg);
  doc.text("1ª VIA DO CLIENTE  •  Logo + Itens + Chave PIX + Sinal/Saldo", M + 103.5, y + 22.8);

  setStroke(doc, C.muted);
  doc.setLineDashPattern([1.2, 1.2], 0);
  doc.line(M + 101, y + 29.8, M + 174, y + 29.8);
  doc.setLineDashPattern([], 0);

  setFill(doc, C.white);
  doc.roundedRect(M + 101, y + 31.5, 73, 11.5, 1.0, 1.0, "F");
  setFill(doc, C.magenta);
  doc.rect(M + 101, y + 31.5, 73, 1.5, "F");
  setText(doc, C.bg);
  doc.text("2ª VIA DA EMPRESA  •  Mesmos dados p/ conferência/produção", M + 103.5, y + 38.2);
  drawPin(doc, M + 175.5, y + 10, 4, C.amber);

  drawNeonCard(doc, M + 97, y + 48, 81, 26, C.emerald, C.emeraldDark, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.1);
  setText(doc, C.emerald);
  doc.text("ENVIO DIRETO NO WHATSAPP", M + 100, y + 53.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.4);
  setText(doc, C.white);
  doc.text("* Resumo do pedido + quantidade e itens", M + 100, y + 58.2);
  doc.text("* Total, Sinal pago, Saldo restante e Chave PIX", M + 100, y + 62.6);
  doc.text("* Link direto para o número cadastrado do cliente", M + 100, y + 67.0);
  drawPin(doc, M + 175.5, y + 49.5, 5, C.emerald);

  y += sf2H + 4;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Formas de Pagamento (Dinheiro, Cartão ou PIX)",
        body: "Escolha como o cliente está pagando a entrada ou o valor total. Essa informação separa as entradas no Fechamento de Caixa. Se não clicar em outra opção, o padrão selecionado é 'Dinheiro'.",
        color: C.magenta,
      },
      {
        num: 2,
        title: "Sinal / Entrada Recebida (Envia o Restante para Retiradas)",
        body: "Digite o valor recebido hoje. Se for menor que o Total Cobrado, a diferença vai para 'Saldo a Receber' e o pedido entra automaticamente na fila de 'Retiradas' para cobrança futura — e o Lucro Hoje considera apenas o que efetivamente entrou agora (Regime de Caixa). Se deixar em branco (R$ 0,00), o pedido inteiro fica pendente em Retiradas.",
        color: C.emerald,
      },
      {
        num: 3,
        title: "Finalização: 'Salvar no Sistema' vs 'Orçamento'",
        body: "'Salvar no Sistema' grava a venda definitiva no caixa, histórico, Retiradas e relatórios (com som de caixa registradora). Já 'Orçamento' salva apenas uma proposta que pode ser editada ou convertida em venda depois sem afetar o caixa.",
        color: C.cyan,
      },
      {
        num: 4,
        title: "Emissão da Notinha PDF em 2 Vias & Cupom Térmico",
        body: "Clique em 'Emissão PDF' para gerar a folha A4 em 2 vias (Via do Cliente + Via da Empresa separadas por linha de corte) com logo, chave PIX, endereço de entrega e saldo. Se preferir bobina 58mm/80mm, clique em 'Imprimir Cupom'.",
        color: C.amber,
      },
      {
        num: 5,
        title: "Envio Rápido pelo WhatsApp ('Faturar Whats')",
        body: "Gera automaticamente a mensagem formatada com todos os itens, valor total, sinal pago, saldo pendente e chave PIX. Se o telefone do cliente foi deixado em branco, o WhatsApp abre pedindo para escolher o contato manualmente.",
        color: C.emerald,
      },
    ],
    C.emerald,
    true
  );

  // =========================================================================
  // PÁGINA 07 — CAPÍTULO 05: MODO VENDA PAPELARIA (PDV RÁPIDO)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.sky);
  paintDarkPageBase(doc, 7, companyName, "Cap. 05 • PDV Papelaria", C.sky);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 05",
    "Modo Venda Papelaria (PDV Rápido)",
    "Busca ágil por nome ou código de barras, lançamento em 1 clique no balcão, troco automático e cupom.",
    C.sky,
    C.cyanDark
  );

  // Diagram: PapelariaPdvView (h = 80mm)
  const papH = 80;
  drawMockWindow(doc, M, y, CW, papH, "Venda Papelaria (PDV Rápido) — Busca, Grade Colorida & Troco", C.sky);

  // Top bar inside PDV
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 4, y + 7.5, CW - 8, 6.2, 1.4, 1.4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.6);
  setText(doc, C.cyan);
  doc.text("<- Voltar p/ Vendas e Caixa", M + 7, y + 11.4);
  setText(doc, C.white);
  doc.text("PDV PAPELARIA  •  F2 Buscar  •  F10 Finalizar", M + 88, y + 11.4, { align: "center" });
  setText(doc, C.amber);
  doc.text("80mm / 58mm / A4", M + CW - 7, y + 11.4, { align: "right" });

  // Left Column (106mm): (1) Search + Categories + (2) Product Tiles
  drawNeonCard(doc, M + 4, y + 15.5, 106, 60.5, C.cyan, C.card, 2.2, 0.38);
  setFill(doc, C.bgDeep);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 7, y + 18, 100, 7.2, 1.4, 1.4, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.6);
  setText(doc, C.white);
  doc.text("Digite o nome do produto ou bipe o código de barras... (Leitor / Enter)", M + 10, y + 22.6);
  drawPin(doc, M + 105, y + 18.5, 1, C.cyan);

  // Category pills + "+ Novo Produto"
  const papCats = ["Todas", "Escolar", "Escritório", "+ Categoria"];
  papCats.forEach((cat, idx) => {
    const cxP = M + 7 + idx * 17.5;
    setFill(doc, idx === 0 ? C.cyan : C.bgDeep);
    doc.roundedRect(cxP, y + 27.2, 16, 4.8, 1.1, 1.1, "F");
    doc.setFontSize(4.1);
    setText(doc, idx === 0 ? C.bg : C.text);
    doc.text(cat, cxP + 8, y + 30.4, { align: "center" });
  });
  setFill(doc, C.emerald);
  doc.roundedRect(M + 79, y + 27.2, 28, 4.8, 1.1, 1.1, "F");
  setText(doc, C.bg);
  doc.text("+ Novo Produto", M + 93, y + 30.4, { align: "center" });

  // 2 rows x 4 cols of colorful product tiles
  const tiles: Array<{ name: string; price: string; est: string; c: RGB }> = [
    { name: "Caderno 10 Mat.", price: "R$ 24,90", est: "Est: 18", c: C.cyan },
    { name: "Caneta Azul BIC", price: "R$ 2,50", est: "Est: 84", c: C.purple },
    { name: "Resma A4 500fl", price: "R$ 32,00", est: "Est: 12", c: C.amber },
    { name: "Borracha Branca", price: "R$ 2,00", est: "Est: 40", c: C.emerald },
    { name: "Lápis Preto HB", price: "R$ 1,80", est: "Est: 60", c: C.magenta },
    { name: "Cola Bastão", price: "R$ 6,50", est: "Est: 15", c: C.sky },
    { name: "Pasta Catálogo", price: "R$ 19,00", est: "Est: 9", c: C.purple },
    { name: "Marca Texto", price: "R$ 4,50", est: "Est: 22", c: C.amber },
  ];
  tiles.forEach((tl, idx) => {
    const colIdx = idx % 4;
    const rowIdx = Math.floor(idx / 4);
    const tx = M + 7 + colIdx * 25.2;
    const ty = y + 34.5 + rowIdx * 19.5;
    drawNeonCard(doc, tx, ty, 23.6, 17.5, tl.c, C.bgDeep, 1.6, 0.35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.2);
    setText(doc, C.white);
    doc.text(tl.name, tx + 2, ty + 5.5);
    setText(doc, tl.c);
    doc.setFontSize(4.7);
    doc.text(tl.price, tx + 2, ty + 11.2);
    setText(doc, C.muted);
    doc.setFontSize(3.9);
    doc.text(tl.est, tx + 2, ty + 15.2);
  });
  drawPin(doc, M + 105, y + 35, 2, C.amber);

  // Right Column (65mm): (3) Carrinho Balcão + Troco + (4) Finalizar F10
  drawNeonCard(doc, M + 113, y + 15.5, 65, 60.5, C.magenta, C.card, 2.2, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.2);
  setText(doc, C.amber);
  doc.text("CARRINHO BALCÃO (3)", M + 116, y + 20.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 116, y + 22.5, 59, 5.2, 1.0, 1.0, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.2);
  setText(doc, C.muted);
  doc.text("Cliente (vazio -> 'Venda Balcão')", M + 118, y + 25.9);

  doc.roundedRect(M + 116, y + 29, 59, 10.5, 1.0, 1.0, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  setText(doc, C.white);
  doc.text("2x  Caneta Azul BIC       R$ 5,00", M + 118, y + 33.2);
  doc.text("1x  Caderno 10 Mat.      R$ 24,90", M + 118, y + 37.5);

  // Payment + Amount Received + Change
  doc.setFontSize(4.6);
  setText(doc, C.amber);
  doc.text("TOTAL: R$ 29,90  (PIX | Dinheiro | Cartão)", M + 116, y + 43.8);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 116, y + 45.8, 59, 5.5, 1.0, 1.0, "F");
  setText(doc, C.white);
  doc.setFontSize(4.4);
  doc.text("Valor Recebido: R$ 50,00  [Exato][20][50]", M + 118, y + 49.4);

  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 116, y + 52.8, 59, 6.2, 1.2, 1.2, "FD");
  setText(doc, C.emerald);
  doc.setFontSize(5.0);
  doc.text("TROCO AUTOMÁTICO:  R$ 20,10", M + 145.5, y + 57.0, { align: "center" });
  drawPin(doc, M + 175.5, y + 46, 3, C.emerald);

  setFill(doc, C.emerald);
  doc.roundedRect(M + 116, y + 61.2, 59, 6.8, 1.6, 1.6, "F");
  setText(doc, C.bg);
  doc.setFontSize(5.0);
  doc.text("FINALIZAR VENDA (F10)", M + 145.5, y + 65.7, { align: "center" });

  doc.setFontSize(4.0);
  setText(doc, C.cyan);
  doc.text("Cupom imediato: [Térmico 80mm] [58mm] [Cupom A4]", M + 145.5, y + 72.2, { align: "center" });
  drawPin(doc, M + 175.5, y + 62, 4, C.sky);

  y += papH + 4;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Busca Ágil de Itens Unitários & Leitor de Código de Barras (F2)",
        body: "O cursor já inicia pronto na barra de busca (ou aperte F2 a qualquer momento). Digite o nome/categoria ou bipe o código de barras: ao pressionar ENTER, o sistema soma +1 unidade direto no carrinho. Mostra apenas produtos do segmento Papelaria; se não achar, oferece botão para cadastrar na hora.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Lançamento no Balcão & Controle Automático de Estoque",
        body: "Clique nos cartões coloridos da grade para lançar itens com 1 toque ou ajuste quantidades com os botões '-' e '+' no carrinho. Ao finalizar, o estoque é baixado no SuperDB e um alerta sonoro avisa caso algum item zere ou atinja o estoque mínimo.",
        color: C.amber,
      },
      {
        num: 3,
        title: "Cliente Opcional, Desconto & Cálculo Automático de Troco",
        body: "Se deixar o campo 'Cliente' em branco, a venda é salva automaticamente como 'Venda Balcão'. Desconto em branco = R$ 0,00. Escolha PIX, Dinheiro ou Cartão. No campo 'Valor Recebido', clique nos atalhos (Exato, R$ 10, 20, 50, 100, 200) ou digite o valor: o Troco aparece em verde na hora. Se deixar 'Valor Recebido' em branco, assume pagamento exato.",
        color: C.emerald,
      },
      {
        num: 4,
        title: "Finalização (F10) & Emissão Rápida de Comprovante",
        body: "Clique em 'FINALIZAR VENDA (F10)' ou pressione F10 no teclado para registrar como venda entregue na hora. Na janela de confirmação, imprima o cupom em Térmico 80mm, Térmico 58mm ou baixe a Folha A4 (PDF) com chave PIX e troco; ou use 'Reimprimir Último' no topo.",
        color: C.sky,
      },
    ],
    C.sky,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Importação em Lote por Foto da Notinha no PDV Papelaria",
    "Ao clicar em '+ Novo Produto' dentro da tela de Papelaria, você também pode fotografar ou enviar a foto da nota de compra para cadastrar dezenas de itens de papelaria automaticamente.",
    C.sky,
    C.cyanDark
  );

  // =========================================================================
  // PÁGINA 08 — CAPÍTULO 06: MODO ASSISTÊNCIA CELULAR (ORDEM DE SERVIÇO)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.purple);
  paintDarkPageBase(doc, 8, companyName, "Cap. 06 • Assistência Celular (O.S.)", C.purple);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 06",
    "Modo Assistência Celular (Ordem de Serviço)",
    "Ficha completa do aparelho (modelo, IMEI, senha/padrão 9 pontos), checklist físico, defeito, peças e O.S./garantia.",
    C.purple,
    C.purpleDark
  );

  // Diagram: CelularAssistenciaView (h = 78mm)
  const celH = 78;
  drawMockWindow(doc, M, y, CW, celH, "Assistência Técnica & Celular — Ordem de Serviço (O.S.)", C.purple);

  // Top mode bar: O.S. Oficial vs Orçamento O.S. + Garantia
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 4, y + 7.5, CW - 8, 5.8, 1.4, 1.4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.5);
  setText(doc, C.purple);
  doc.text("[ O.S. Oficial ]   [ Orçamento O.S. ]", M + 7, y + 11.3);
  setText(doc, C.emerald);
  doc.text("Garantia do Serviço: 90 dias  |  80mm / 58mm / A4", M + CW - 7, y + 11.3, { align: "right" });

  // (1) Dados do Cliente + Aparelho (Modelo, IMEI, NF, Garantia)
  drawNeonCard(doc, M + 4, y + 15.2, 114, 21.5, C.cyan, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.cyan);
  doc.text("1. CLIENTE & FICHA DO APARELHO", M + 7, y + 19.5);
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 21.2, 52, 5.2, 1.0, 1.0, "F");
  doc.roundedRect(M + 61, y + 21.2, 54, 5.2, 1.0, 1.0, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.3);
  setText(doc, C.white);
  doc.text("Cliente / WhatsApp / Previsão", M + 9, y + 24.7);
  doc.text("Modelo (ex: iPhone 13) + IMEI / Serial", M + 63, y + 24.7);

  doc.roundedRect(M + 7, y + 28, 108, 5.6, 1.0, 1.0, "F");
  setText(doc, C.text);
  doc.text("Tem Nota Fiscal? [Sim/Não]  |  Na Garantia? [Sim/Não]  |  Senha Numérica / PIN", M + 9, y + 31.8);
  drawPin(doc, M + 116, y + 16.5, 1, C.cyan);

  // (2) Padrão 9 Pontos on top right (60mm)
  drawNeonCard(doc, M + 121, y + 15.2, 57, 37, C.purple, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.purple);
  doc.text("PADRÃO 9 PONTOS", M + 124, y + 19.5);
  // 3x3 interactive dots
  for (let r = 0; r < 3; r++) {
    for (let cIdx = 0; cIdx < 3; cIdx++) {
      const px = M + 138 + cIdx * 11;
      const py = y + 25.5 + r * 7.2;
      const activeDot = (r === 0 && cIdx === 0) || (r === 0 && cIdx === 1) || (r === 1 && cIdx === 1) || (r === 2 && cIdx === 1);
      setFill(doc, activeDot ? C.purple : C.bgDeep);
      setStroke(doc, activeDot ? C.cyan : C.borderMuted);
      doc.setLineWidth(0.35);
      doc.circle(px, py, 2.3, "FD");
    }
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.2);
  setText(doc, C.text);
  doc.text("Sequência: 1 -> 2 -> 5 -> 8", M + 149.5, y + 48.2, { align: "center" });
  drawPin(doc, M + 175.5, y + 16.5, 2, C.purple);

  // (3) Checklist Físico & Defeito Relatado
  drawNeonCard(doc, M + 4, y + 38.5, 114, 14.5, C.amber, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.amber);
  doc.text("CHECKLIST DE ENTRADA & DEFEITO RELATADO", M + 7, y + 42.8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.2);
  setText(doc, C.white);
  doc.text("[v] Tela Trincada  [v] Sem Chip  [ ] Molhado  [ ] Não Liga  |  + Bateria  + Conector", M + 7, y + 47.2);
  setText(doc, C.muted);
  doc.text("Obs. física + Defeito relatado pelo cliente antes de abrir o aparelho", M + 7, y + 51.0);
  drawPin(doc, M + 116, y + 40, 3, C.amber);

  // (4) Peças, Serviços & Atalhos + (5) Fechamento / O.S.
  drawNeonCard(doc, M + 4, y + 54.8, 114, 19.8, C.sky, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.sky);
  doc.text("3. PEÇAS, SERVIÇOS & ACESSÓRIOS  (+ Novo Atalho / Editar)", M + 7, y + 59.0);
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 60.8, 108, 5.2, 1.0, 1.0, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.2);
  setText(doc, C.text);
  doc.text("Atalhos + Busca Estoque Celular + Autocomplete (2+ letras)", M + 9, y + 64.3);
  doc.setFont("helvetica", "bold");
  setText(doc, C.white);
  doc.text("Qtd | Descrição | Custo Peça (R$) | Valor Unit. | Total  ->  Lucro Previsto", M + 7, y + 71.0);
  drawPin(doc, M + 116, y + 56, 4, C.sky);

  drawNeonCard(doc, M + 121, y + 54.8, 57, 19.8, C.emerald, C.emeraldDark, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.emerald);
  doc.text("4. FECHAMENTO & O.S.", M + 124, y + 59.0);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.1);
  setText(doc, C.white);
  doc.text("Pago Integral ou Sinal/Retirada", M + 124, y + 63.6);
  doc.text("Salvar O.S. -> Imprimir Cupom", M + 124, y + 67.6);
  doc.text("ou Baixar PDF O.S. (3 Vias)", M + 124, y + 71.4);
  drawPin(doc, M + 175.5, y + 56, 5, C.emerald);

  y += celH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Dados do Cliente, Modelo do Aparelho, IMEI & Garantia",
        body: "Informe Cliente/WhatsApp (se deixar em branco, salva como 'Cliente Balcão'), Modelo do Aparelho (se vazio, preenche 'Aparelho não informado'), IMEI/Serial, se tem Nota Fiscal, se está na garantia de fábrica e o prazo de Garantia do Serviço (padrão: 90 dias).",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Senha Numérica / PIN & Padrão 9 Pontos",
        body: "Digite a senha numérica ou clique na sequência dos 9 pontos para registrar o desenho exato de desbloqueio (a sequência aparece numerada para conferência). Se o aparelho não tiver senha, deixe os dois campos em branco.",
        color: C.purple,
      },
      {
        num: 3,
        title: "Checklist de Estado Físico & Defeito Relatado",
        body: "Marque as condições na entrada ('Sem Chip', 'Tela Trincada', 'Não Liga', 'Molhado', etc.) e use os botões rápidos ('+ Tela Quebrada', '+ Bateria Viciada', '+ Conector') para registrar o defeito. Esses registros protegem a loja na devolução.",
        color: C.amber,
      },
      {
        num: 4,
        title: "Peças, Serviços, Atalhos Rápidos & Custo da Peça",
        body: "Use os atalhos gerenciáveis ('+ Novo Atalho' / 'Editar Atalhos'), busque no estoque do segmento 'Celular' ou digite na tabela (autocomplete a partir de 2 letras). Preencha 'Custo Peça' para o sistema calcular o lucro real líquido da O.S.; se em branco, assume custo R$ 0,00.",
        color: C.sky,
      },
      {
        num: 5,
        title: "Pagamento, Sinal & Impressão da O.S. / Termo de Garantia",
        body: "Escolha 'Pago Integral' ou 'Sinal / Retirada' (o saldo restante vai para Retiradas) e defina se o aparelho já foi entregue na hora. Ao salvar, imprima em Térmico 80mm/58mm ou baixe o PDF da O.S. em 3 Vias com senha, checklist e termo de garantia.",
        color: C.emerald,
      },
    ],
    C.purple,
    true
  );

  // =========================================================================
  // PÁGINA 09 — CAPÍTULO 07: TELA ORÇAMENTO (LOUSA, MEDIDAS m² E RESUMO)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.amber);
  paintDarkPageBase(doc, 9, companyName, "Cap. 07 • Tela Orçamento (m²)", C.amber);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 07",
    "Tela Orçamento (Lousa, Medidas m² e Resumo)",
    "As 3 colunas lado a lado: Lousa de Desenho para tablet/mouse, Medidas & Acabamentos e Resumo PIX/Cartão.",
    C.amber,
    C.amberDark
  );

  const orcH = 82;
  drawMockWindow(doc, M, y, CW, orcH, "Orçamento Inteligente — Visão das 3 Colunas (ESC alterna Tela Cheia)", C.amber);

  // Top mode switcher pills
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 4, y + 7.5, CW - 8, 5.8, 1.3, 1.3, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  setText(doc, C.amber);
  doc.text("[ 3 Colunas ]  [ Expandir Lousa ]  [ Expandir Medidas ]  [ Expandir Itens ]", M + 7, y + 11.2);
  setText(doc, C.muted);
  doc.text("ESC volta às 3 colunas", M + CW - 7, y + 11.2, { align: "right" });

  // Coluna 1 (57mm): (1) Lousa de Desenho
  drawNeonCard(doc, M + 4, y + 15.2, 57, 63, C.cyan, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.cyan);
  doc.text("1. LOUSA DE DESENHO", M + 6.5, y + 19.6);
  setFill(doc, C.cyan);
  doc.roundedRect(M + 41, y + 16.6, 17, 4.4, 1.0, 1.0, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.0);
  doc.text("Expandir", M + 49.5, y + 19.6, { align: "center" });

  // Mini tablet drawing canvas inside Lousa
  setFill(doc, C.bgDeep);
  setStroke(doc, C.borderMuted);
  doc.roundedRect(M + 6.5, y + 22.2, 52, 41, 1.4, 1.4, "FD");
  setStroke(doc, C.cyan);
  doc.setLineWidth(0.5);
  doc.rect(M + 14, y + 29, 36, 20, "S");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.white);
  doc.text("FACHADA 3,00m x 1,20m", M + 32, y + 40, { align: "center" });
  setText(doc, C.amber);
  doc.setFontSize(4.1);
  doc.text("Lona + Metalon + Ilhós", M + 32, y + 45.5, { align: "center" });
  // Palette dots
  [C.white, C.cyan, C.magenta, C.amber, C.emerald].forEach((dc, idx) => {
    setFill(doc, dc);
    doc.circle(M + 10 + idx * 5.2, y + 66.5, 1.35, "F");
  });
  setText(doc, C.muted);
  doc.setFontSize(4.0);
  doc.text("Caneta | Borracha | Limpar", M + 6.5, y + 73.5);
  drawPin(doc, M + 58.5, y + 16.5, 1, C.cyan);

  // Coluna 2 (57mm): (2) Medidas & Acabamentos
  drawNeonCard(doc, M + 63, y + 15.2, 57, 63, C.amber, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.amber);
  doc.text("2. MEDIDAS & ACABAMENTOS", M + 65.5, y + 19.6);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 65.5, y + 22, 52, 5.2, 1.0, 1.0, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.2);
  setText(doc, C.white);
  doc.text("Material: Lona 440g (R$ 85/m²)", M + 67.5, y + 25.4);

  doc.roundedRect(M + 65.5, y + 28.6, 25, 5.2, 1.0, 1.0, "F");
  doc.roundedRect(M + 92.5, y + 28.6, 25, 5.2, 1.0, 1.0, "F");
  setText(doc, C.cyan);
  doc.text("Largura: 3.00m", M + 67, y + 32.0);
  doc.text("Altura: 1.20m", M + 94, y + 32.0);

  // Ilhós & Estrutura pills
  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 65.5, y + 35.5, 25, 5.5, 1.0, 1.0, "FD");
  setText(doc, C.emerald);
  doc.setFont("helvetica", "bold");
  doc.text("Ilhós? [Sim]", M + 78, y + 39.0, { align: "center" });

  setFill(doc, C.amberDark);
  setStroke(doc, C.amber);
  doc.roundedRect(M + 92.5, y + 35.5, 25, 5.5, 1.0, 1.0, "FD");
  setText(doc, C.amber);
  doc.text("Estrutura? [Sim]", M + 105, y + 39.0, { align: "center" });

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 65.5, y + 42.5, 52, 5.2, 1.0, 1.0, "F");
  setText(doc, C.text);
  doc.setFont("helvetica", "normal");
  doc.text("Valor Estrutura (R$ 120) | Qtd: 1", M + 67.5, y + 46.0);

  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 65.5, y + 49.5, 52, 5.2, 1.0, 1.0, "F");
  setText(doc, C.purple);
  doc.setFont("helvetica", "bold");
  doc.text("+ Adicionar Item Avulso (sem m²)", M + 91.5, y + 53.0, { align: "center" });

  setFill(doc, C.amber);
  doc.roundedRect(M + 65.5, y + 66.5, 52, 7.5, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.6);
  doc.text("+ ADICIONAR AO ORÇAMENTO", M + 91.5, y + 71.3, { align: "center" });
  drawPin(doc, M + 117.5, y + 16.5, 2, C.amber);

  // Coluna 3 (56mm): (3)(4)(5)(6) Itens & Resumo
  drawNeonCard(doc, M + 122, y + 15.2, 56, 63, C.emerald, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.emerald);
  doc.text("3. ITENS & RESUMO", M + 124.5, y + 19.6);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 124.5, y + 21.8, 51, 10.5, 1.0, 1.0, "F");
  doc.setFontSize(4.1);
  setText(doc, C.white);
  doc.text("1. Lona 440g 3.00x1.20 (3,60m²)", M + 126.5, y + 25.8);
  setText(doc, C.muted);
  doc.text("Ilhós: Sim | Estrut.: +R$ 120", M + 126.5, y + 29.8);

  // Cartão Parcelado vs Desconto PIX
  setFill(doc, C.purpleDark);
  setStroke(doc, C.purple);
  doc.roundedRect(M + 124.5, y + 34, 51, 7.6, 1.1, 1.1, "FD");
  setText(doc, C.white);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.2);
  doc.text("Cartão 1x a 12x: R$ 450,00", M + 126.5, y + 38.8);

  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 124.5, y + 43, 51, 8.2, 1.1, 1.1, "FD");
  setText(doc, C.emerald);
  doc.text("Desconto no PIX: R$ 410,00", M + 126.5, y + 48.1);
  drawPin(doc, M + 175.5, y + 35, 3, C.purple);

  // Action buttons: Guardar | Baixar PDF | Enviar p/ Venda
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 124.5, y + 53.5, 24.5, 6.2, 1.1, 1.1, "FD");
  setText(doc, C.cyan);
  doc.setFontSize(4.0);
  doc.text("Guardar", M + 136.75, y + 57.5, { align: "center" });
  drawPin(doc, M + 125.5, y + 53.5, 4, C.sky);

  setFill(doc, C.amberDark);
  setStroke(doc, C.amber);
  doc.roundedRect(M + 151, y + 53.5, 24.5, 6.2, 1.1, 1.1, "FD");
  setText(doc, C.amber);
  doc.text("Baixar PDF", M + 163.25, y + 57.5, { align: "center" });
  drawPin(doc, M + 175.5, y + 53.5, 5, C.amber);

  setFill(doc, C.emerald);
  doc.roundedRect(M + 124.5, y + 61.8, 51, 8.5, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.6);
  doc.text("ENVIAR PARA VENDA", M + 150, y + 67.0, { align: "center" });
  drawPin(doc, M + 175.5, y + 62.5, 6, C.emerald);

  y += orcH + 4;

  y = drawStepsGrid2Col(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Coluna 1: Lousa de Desenho & Botão Expandir (Tablet)",
        body: "Desenhe esboços da arte ou fachada com dedo, caneta ou mouse. No tablet, clique em 'Expandir' para abrir a lousa em tela cheia e ter mais precisão (ESC volta às 3 colunas). Se não desenhar, o orçamento salva sem croqui.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Coluna 2: Medidas (Largura x Altura), Ilhós & Estrutura",
        body: "Selecione o material, informe Largura x Altura em metros e marque Ilhós (Sim/Não) e Estrutura (Sim habilita o Valor da Estrutura; se vazio, soma R$ 0,00). Use 'Item Avulso' para serviços cobrados por unidade.",
        color: C.amber,
      },
      {
        num: 3,
        title: "Coluna 3: Cartão Parcelado (1x–12x) vs Desconto PIX",
        body: "Compara automaticamente o valor cheio parcelado no cartão (1x a 12x) contra o valor com desconto especial à vista no PIX/Dinheiro, facilitando o fechamento imediato no balcão.",
        color: C.purple,
      },
      {
        num: 4,
        title: "Botão 'Guardar Orçamento'",
        body: "Salva a cotação e os desenhos da lousa no banco (botão 'ORÇAMENTOS' no cabeçalho) para consultar, editar ou reabrir dias depois sem ocupar a fila do caixa.",
        color: C.sky,
      },
      {
        num: 5,
        title: "Botão 'Baixar PDF'",
        body: "Gera proposta comercial em PDF moderno com logo da empresa, tabela detalhada de medidas/acabamentos, imagens da lousa e os valores de Cartão vs PIX.",
        color: C.amber,
      },
      {
        num: 6,
        title: "Botão 'Enviar para Venda'",
        body: "Converte o orçamento aprovado em venda real na hora: transfere itens, custos, medidas e croquis direto para a tela 'Nova Venda Gráfica' sem redigitar nada.",
        color: C.emerald,
      },
    ],
    C.amber,
    3.5,
    2.2
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Atalho de Tela Cheia para Tablets & Monitores Menores",
    "Em qualquer uma das 3 colunas, clique no ícone de expandir no canto superior do painel para trabalhar em tela cheia; pressione ESC no teclado ou toque em '3 Colunas' no topo para restaurar a visualização completa.",
    C.amber,
    C.amberDark
  );

  // =========================================================================
  // PÁGINA 10 — CAPÍTULO 08: ABA PAINEL & CONTROLE DE CAIXA
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.emerald);
  paintDarkPageBase(doc, 10, companyName, "Cap. 08 • Painel & Controle de Caixa", C.emerald);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 08",
    "Aba Painel & Controle de Caixa",
    "Resumo gerencial no Painel, abertura com troco inicial, sincronização em tempo real e fechamento de turno.",
    C.emerald,
    C.emeraldDark
  );

  const cshH = 74;
  drawMockWindow(doc, M, y, CW, cshH, "Aba Painel & Modal de Controle da Gaveta (Caixa)", C.emerald);

  // Left (85mm): (1) Aba Painel + Período Global + Gráficos
  drawNeonCard(doc, M + 4, y + 8.5, 85, 61.5, C.cyan, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.cyan);
  doc.text("ABA PAINEL (RESUMO & GRÁFICOS)", M + 7, y + 13.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 15.5, 79, 5.8, 1.1, 1.1, "F");
  doc.setFontSize(4.2);
  setText(doc, C.white);
  doc.text("Período:  [Tudo]  [Hoje]  [7 dias]  [Por Data]", M + 9.5, y + 19.3);

  // Mini KPI boxes inside Painel
  drawNeonCard(doc, M + 7, y + 23.2, 38, 13.5, C.emerald, C.bgDeep, 1.4, 0.3);
  doc.setFontSize(4.1);
  setText(doc, C.muted);
  doc.text("VENDAS NO PERÍODO", M + 9.5, y + 27.6);
  setText(doc, C.emerald);
  doc.setFontSize(5.4);
  doc.text("R$ 4.820,00", M + 9.5, y + 33.4);

  drawNeonCard(doc, M + 48, y + 23.2, 38, 13.5, C.purple, C.bgDeep, 1.4, 0.3);
  doc.setFontSize(4.1);
  setText(doc, C.muted);
  doc.text("LUCRO REAL", M + 50.5, y + 27.6);
  setText(doc, C.purple);
  doc.setFontSize(5.4);
  doc.text("R$ 2.910,00", M + 50.5, y + 33.4);

  // Mini bars chart + sales table preview
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 39, 79, 28, 1.4, 1.4, "F");
  [14, 21, 17, 24, 19, 25].forEach((bh, idx) => {
    setFill(doc, idx % 2 === 0 ? C.cyan : C.magenta);
    doc.roundedRect(M + 12 + idx * 11.8, y + 63 - bh * 0.7, 7.5, bh * 0.7, 0.8, 0.8, "F");
  });
  doc.setFontSize(4.1);
  setText(doc, C.text);
  doc.text("Gráficos por Modalidade + Lista Recente", M + 9.5, y + 43.2);
  drawPin(doc, M + 86.5, y + 10, 1, C.cyan);

  // Right (86mm): (2) Abertura, (3) Sincronização Tempo Real, (4) Conferência & Fechamento
  drawNeonCard(doc, M + 92, y + 8.5, 86, 61.5, C.emerald, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.emerald);
  doc.text("CONTROLE DE CAIXA (GAVETA & TURNOS)", M + 95, y + 13.5);

  // Abertura box
  setFill(doc, C.bgDeep);
  setStroke(doc, C.amber);
  doc.roundedRect(M + 95, y + 15.8, 80, 11.5, 1.2, 1.2, "FD");
  setText(doc, C.amber);
  doc.setFontSize(4.4);
  doc.text("ABERTURA: Troco Inicial na Gaveta: R$ 100,00", M + 97.5, y + 20.4);
  setText(doc, C.white);
  doc.setFontSize(4.1);
  doc.text("Status: CAIXA ABERTO  •  Operador: João  •  [Abrir Caixa]", M + 97.5, y + 24.8);
  drawPin(doc, M + 175.5, y + 17, 2, C.amber);

  // Sync pill
  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 95, y + 29, 80, 7.0, 1.2, 1.2, "FD");
  setText(doc, C.emerald);
  doc.setFontSize(4.3);
  doc.text("SINCRONIZADO EM TEMPO REAL ENTRE PC / TABLET / CELULAR", M + 135, y + 33.5, { align: "center" });
  drawPin(doc, M + 175.5, y + 29.5, 3, C.sky);

  // Conferência por modalidade
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 95, y + 37.8, 80, 18.2, 1.2, 1.2, "F");
  doc.setFontSize(4.3);
  setText(doc, C.white);
  doc.text("CONFERÊNCIA DO TURNO POR PAGAMENTO:", M + 97.5, y + 42.2);
  setText(doc, C.emerald);
  doc.text("* Dinheiro (c/ Troco): R$ 420,00   * PIX: R$ 580,00", M + 97.5, y + 47.0);
  setText(doc, C.cyan);
  doc.text("* Cartão: R$ 340,00   * Saídas/Despesas: R$ 65,00", M + 97.5, y + 51.8);
  drawPin(doc, M + 175.5, y + 39, 4, C.purple);

  // Fechamento button
  setFill(doc, C.rose);
  doc.roundedRect(M + 95, y + 58.2, 80, 8.8, 1.5, 1.5, "F");
  setText(doc, C.white);
  doc.setFontSize(4.8);
  doc.text("FECHAR CAIXA DO TURNO  |  HISTÓRICO", M + 135, y + 63.7, { align: "center" });
  drawPin(doc, M + 175.5, y + 59, 5, C.rose);

  y += cshH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Aba Painel & Seletor de Período (Tudo, Hoje, 7 dias, Por Data)",
        body: "Mostra o painel visual com faturamento, lucro líquido, gráficos e últimas movimentações. Se selecionar 'Por Data' e deixar as datas em branco, o sistema aguarda preencher De/Até; os botões 'Tudo', 'Hoje' e '7 dias' aplicam na hora.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Abertura de Caixa com Troco Inicial",
        body: "Antes de iniciar as vendas do dia, informe o dinheiro físico presente na gaveta no campo 'Troco Inicial' e clique em 'Abrir Caixa'. Se deixar em branco, o sistema abre com R$ 0,00 de fundo de troco.",
        color: C.amber,
      },
      {
        num: 3,
        title: "Sincronização em Tempo Real entre Aparelhos",
        body: "Quando o caixa é aberto ou fechado no computador principal, tablets e celulares logados na mesma empresa recebem a atualização automaticamente via nuvem SuperDB, evitando vendas fora de turno.",
        color: C.sky,
      },
      {
        num: 4,
        title: "Conferência por Forma de Pagamento",
        body: "Separa em tempo real o total recebido em Dinheiro (somado ao Troco Inicial e descontando saídas), PIX e Cartão, facilitando a contagem física das notas na gaveta antes de encerrar.",
        color: C.purple,
      },
      {
        num: 5,
        title: "Fechamento de Turno ('Fechar Caixa') & Histórico",
        body: "Salva o relatório definitivo do turno com operador, data/hora e valores por pagamento no Histórico de Caixa, liberando a troca de turno ou usando 'Fechar Caixa e Sair' ao final do expediente.",
        color: C.rose,
      },
    ],
    C.emerald,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Bloqueio Automático de Segurança com Caixa Fechado",
    "Enquanto o caixa estiver FECHADO, os formulários de venda exibem uma tela protetora impedindo lançamentos perdidos. Basta clicar em 'Abrir Caixa Agora' para liberar o atendimento em segundos.",
    C.emerald,
    C.emeraldDark
  );

  // =========================================================================
  // PÁGINA 11 — CAPÍTULO 09: FILA DE ARTES & MATERIAIS DE HOJE
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.magenta);
  paintDarkPageBase(doc, 11, companyName, "Cap. 09 • Fila de Artes & Materiais de Hoje", C.magenta);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 09",
    "Fila de Artes & Materiais de Hoje",
    "Controle visual das artes com alarme, troca de etapas, envio ao PDV e entregas agendadas para hoje.",
    C.magenta,
    C.magentaDark
  );

  const artH = 74;
  drawMockWindow(doc, M, y, CW, artH, "Fila de Artes & Lembretes  |  Materiais de Hoje (Entregas)", C.magenta);

  // Left (106mm): Fila de Artes
  drawNeonCard(doc, M + 4, y + 8.5, 106, 61.5, C.magenta, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.magenta);
  doc.text("FILA DE ARTES & LEMBRETES", M + 7, y + 13.5);
  setFill(doc, C.emerald);
  doc.roundedRect(M + 75, y + 10.2, 32, 4.8, 1.0, 1.0, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.1);
  doc.text("+ Nova Arte / Alarme", M + 91, y + 13.5, { align: "center" });

  // Form bar
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 16.2, 100, 7.2, 1.1, 1.1, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.1);
  setText(doc, C.text);
  doc.text("Cliente  |  Serviço / Arte  |  Data & Hora Alarme (Opcional)", M + 9, y + 20.6);
  drawPin(doc, M + 107.5, y + 16, 1, C.cyan);

  // Stage badges bar
  const stages: Array<{ t: string; c: RGB }> = [
    { t: "Pendente", c: C.amber },
    { t: "Arte Enviada", c: C.sky },
    { t: "Aprovada", c: C.emerald },
    { t: "Finalizada", c: C.purple },
  ];
  stages.forEach((st, idx) => {
    const sx = M + 7 + idx * 25.2;
    setFill(doc, C.bgDeep);
    setStroke(doc, st.c);
    doc.roundedRect(sx, y + 25.2, 23.6, 5.2, 1.0, 1.0, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(3.9);
    setText(doc, st.c);
    doc.text(st.t, sx + 11.8, y + 28.6, { align: "center" });
  });
  drawPin(doc, M + 107.5, y + 26, 2, C.magenta);

  // Sample art card
  drawNeonCard(doc, M + 7, y + 32.5, 100, 17, C.amber, C.bgDeep, 1.4, 0.32);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.5);
  setText(doc, C.white);
  doc.text("Padaria Estrela  •  Cartão de Visita 1.000un", M + 9.5, y + 37.5);
  setText(doc, C.amber);
  doc.setFontSize(4.0);
  doc.text("Alarme: Hoje 14:30  |  Etapa atual: Arte Enviada", M + 9.5, y + 42.0);
  setFill(doc, C.cyan);
  doc.roundedRect(M + 68, y + 43.2, 36, 4.6, 1.0, 1.0, "F");
  setText(doc, C.bg);
  doc.text("Enviar p/ Venda (PDV)", M + 86, y + 46.3, { align: "center" });
  drawPin(doc, M + 107.5, y + 44, 3, C.emerald);

  // Second compact card
  drawNeonCard(doc, M + 7, y + 51.5, 100, 15.5, C.emerald, C.bgDeep, 1.4, 0.32);
  doc.setFontSize(4.4);
  setText(doc, C.white);
  doc.text("Clínica Vida  •  Adesivo Vitrine 2,5m x 1,0m", M + 9.5, y + 56.8);
  setText(doc, C.emerald);
  doc.setFontSize(4.0);
  doc.text("Status: Já Foi / Aprovada  ->  Pronta p/ Impressão", M + 9.5, y + 61.5);

  // Right (65mm): (4)(5) Materiais de Hoje
  drawNeonCard(doc, M + 113, y + 8.5, 65, 61.5, C.cyan, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.cyan);
  doc.text("MATERIAIS DE HOJE (ENTREGAS)", M + 116, y + 13.5);
  setText(doc, C.muted);
  doc.setFontSize(4.1);
  doc.text("Pedidos c/ entrega prevista p/ hoje", M + 116, y + 17.8);

  const matList = [
    { cli: "Loja Center", item: "Banner 1,5x1,0m", st: "Pendente", col: C.amber },
    { cli: "Auto Peças", item: "100 Panfletos A5", st: "Pronto", col: C.emerald },
    { cli: "Maria Silva", item: "Troca Tela A32", st: "Hoje 17h", col: C.purple },
  ];
  matList.forEach((mt, idx) => {
    const my = y + 21 + idx * 14.5;
    drawNeonCard(doc, M + 116, my, 59, 12.2, mt.col, C.bgDeep, 1.2, 0.28);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.3);
    setText(doc, C.white);
    doc.text(`${mt.cli} — ${mt.item}`, M + 118.5, my + 5.0);
    setText(doc, mt.col);
    doc.setFontSize(4.0);
    doc.text(`Status: ${mt.st}  •  [Entregar] [Whats]`, M + 118.5, my + 9.5);
  });
  drawPin(doc, M + 175.5, y + 10, 4, C.amber);

  y += artH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Cadastro de Artes & Lembretes com Alarme",
        body: "Na Fila de Artes, registre o cliente, descrição do arquivo e agende Data/Hora do Alarme. Quando chega a hora marcada, o sistema toca um aviso sonoro e destaca o card; se deixar a hora em branco, salva como tarefa sem alarme.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Troca de Etapas (Pendente -> Arte Enviada -> Aprovada -> Finalizada)",
        body: "Acompanhe visualmente cada arte clicando nos botões de etapa dentro do cartão. Assim toda a equipe do balcão e da produção sabe exatamente se a arte já foi enviada para o cliente aprovar ou se já foi finalizada.",
        color: C.magenta,
      },
      {
        num: 3,
        title: "Envio Direto ao PDV ('Enviar para Venda')",
        body: "Com a arte aprovada pelo cliente, clique no botão de envio para abrir a tela 'Nova Venda Gráfica' já preenchida com o nome do cliente e a descrição do serviço.",
        color: C.emerald,
      },
      {
        num: 4,
        title: "Botão 'MATERIAIS DE HOJE' (Entregas do Dia)",
        body: "No cabeçalho superior, mostra quantos pedidos têm 'Previsão de Entrega' marcada para a data de hoje. Clique para ver a lista separada do dia, avisar o cliente no WhatsApp ou marcar como entregue.",
        color: C.amber,
      },
      {
        num: 5,
        title: "Contadores Dinâmicos & Sincronização em Equipe",
        body: "Qualquer mudança feita em um computador ou tablet (arte aprovada ou entrega concluída) atualiza na hora o contador no topo da tela dos demais atendentes.",
        color: C.purple,
      },
    ],
    C.magenta,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Evite Atrasos: Preencha Sempre a Previsão de Entrega",
    "Pedidos gravados sem preencher a 'Previsão de Entrega' continuam no histórico e em Retiradas, mas não entram nos alertas automáticos de 'Materiais de Hoje'.",
    C.magenta,
    C.magentaDark
  );

  // =========================================================================
  // PÁGINA 12 — CAPÍTULO 10: RETIRADAS & BUSCAR CLIENTE / PEDIDOS
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.amber);
  paintDarkPageBase(doc, 12, companyName, "Cap. 10 • Retiradas & Buscar Cliente", C.amber);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 10",
    "Retiradas & Buscar Cliente / Pedidos",
    "Localize pedidos antigos ou com saldo pendente, faça baixa parcial ou total na retirada e reemita a 2ª via.",
    C.amber,
    C.amberDark
  );

  const retH = 74;
  drawMockWindow(doc, M, y, CW, retH, "Fila de Retiradas (Saldos)  &  Busca Rápida de Clientes/Pedidos", C.amber);

  // Left (85mm): (1) Buscar Cliente & Pedidos
  drawNeonCard(doc, M + 4, y + 8.5, 85, 61.5, C.sky, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.sky);
  doc.text("BUSCAR CLIENTE & PEDIDOS", M + 7, y + 13.5);

  setFill(doc, C.bgDeep);
  setStroke(doc, C.sky);
  doc.roundedRect(M + 7, y + 15.8, 79, 5.8, 1.1, 1.1, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.2);
  setText(doc, C.white);
  doc.text("Pesquisar nome, WhatsApp ou #Notinha...", M + 9.5, y + 19.6);
  drawPin(doc, M + 86.5, y + 16, 1, C.sky);

  // Result card
  drawNeonCard(doc, M + 7, y + 23.5, 79, 25, C.cyan, C.bgDeep, 1.4, 0.32);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.5);
  setText(doc, C.white);
  doc.text("Carlos Eduardo  •  (11) 99999-0000", M + 9.5, y + 28.2);
  setText(doc, C.amber);
  doc.setFontSize(4.1);
  doc.text("Notinha #408  |  Total: R$ 200  |  Pendente: R$ 100", M + 9.5, y + 32.8);
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 9.5, y + 35.5, 36, 5.2, 1.0, 1.0, "FD");
  setText(doc, C.cyan);
  doc.text("2ª Via PDF / Cupom", M + 27.5, y + 39.0, { align: "center" });
  setFill(doc, C.emerald);
  doc.roundedRect(M + 47.5, y + 35.5, 35.5, 5.2, 1.0, 1.0, "F");
  setText(doc, C.bg);
  doc.text("Dar Baixa Aqui", M + 65.25, y + 39.0, { align: "center" });
  drawPin(doc, M + 86.5, y + 36, 5, C.cyan);

  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 7, y + 51, 79, 16, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.1);
  setText(doc, C.muted);
  doc.text("* Mostra todas as compras antigas, pagas ou em aberto", M + 9.5, y + 56.2);
  doc.text("* Filtros: [Todos os Pedidos]  [Apenas Pendentes]", M + 9.5, y + 61.2);

  // Right (86mm): (2)(3)(4) Modal Retiradas
  drawNeonCard(doc, M + 92, y + 8.5, 86, 61.5, C.amber, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.amber);
  doc.text("RETIRADAS & RECEBIMENTO DE SALDOS", M + 95, y + 13.5);
  setText(doc, C.muted);
  doc.setFontSize(4.1);
  doc.text("Total Pendente na Rua: R$ 640,00 (4 clientes)", M + 95, y + 17.8);
  drawPin(doc, M + 175.5, y + 10, 2, C.amber);

  drawNeonCard(doc, M + 95, y + 20.5, 80, 35.5, C.emerald, C.bgDeep, 1.4, 0.34);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  setText(doc, C.white);
  doc.text("Notinha #408  —  Carlos Eduardo", M + 98, y + 25.2);
  setText(doc, C.text);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.0);
  doc.text("Total: R$ 200,00  |  Sinal Pago: R$ 100,00", M + 98, y + 29.6);
  setText(doc, C.amber);
  doc.setFont("helvetica", "bold");
  doc.text("Saldo Faltante: R$ 100,00", M + 98, y + 34.0);

  // Baixa input & payment
  setFill(doc, C.card);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 98, y + 36.2, 46, 5.8, 1.0, 1.0, "FD");
  setText(doc, C.white);
  doc.text("Valor Baixa: R$ 100,00", M + 100, y + 40.0);
  setFill(doc, C.cyanDark);
  doc.roundedRect(M + 146, y + 36.2, 26, 5.8, 1.0, 1.0, "F");
  setText(doc, C.cyan);
  doc.text("PIX / Din.", M + 159, y + 40.0, { align: "center" });

  setFill(doc, C.emerald);
  doc.roundedRect(M + 98, y + 44, 74, 8.2, 1.2, 1.2, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.5);
  doc.text("CONFIRMAR BAIXA & MARCAR RETIRADO", M + 135, y + 49.2, { align: "center" });
  drawPin(doc, M + 175.5, y + 38, 3, C.emerald);

  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 95, y + 58.2, 80, 8.5, 1.2, 1.2, "F");
  setText(doc, C.purple);
  doc.setFontSize(4.1);
  doc.text("Se já pago: botão 'Marcar Entregue' sem cobrar de novo", M + 135, y + 63.4, { align: "center" });
  drawPin(doc, M + 175.5, y + 59, 4, C.purple);

  y += retH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Localizar Pedidos Antigos ou Pendentes ('BUSCAR CLIENTE & PEDIDOS')",
        body: "Digite nome, telefone ou número da notinha para acessar todo o histórico do cliente, inclusive vendas já quitadas de meses atrás. Se deixar a busca vazia, exibe os clientes mais recentes.",
        color: C.sky,
      },
      {
        num: 2,
        title: "Botão 'RETIRADAS' (Fila de Saldos & Pendentes)",
        body: "Mostra somente quem ainda deve parte do pagamento (vendas com sinal) ou quem ainda não retirou o material/aparelho pronto, exibindo o montante total pendente a receber.",
        color: C.amber,
      },
      {
        num: 3,
        title: "Dar Baixa Parcial ou Total na Retirada",
        body: "Informe o valor que o cliente está pagando agora (pode ser parcial, ex: R$ 50 de R$ 100, ou o total restante), escolha Dinheiro/PIX/Cartão e confirme. O valor entra no 'LUCRO HOJE' exatamente no dia da baixa (Regime de Caixa).",
        color: C.emerald,
      },
      {
        num: 4,
        title: "Marcar Material / O.S. como Entregue",
        body: "Para pedidos pagos integralmente que ficaram aguardando retirada do cliente, clique em confirmar entrega/retirada para arquivar a pendência sem lançar receita duplicada.",
        color: C.purple,
      },
      {
        num: 5,
        title: "Reemitir 2ª Via da Notinha (PDF, Cupom ou WhatsApp)",
        body: "Tanto em 'Buscar Cliente' quanto em 'Retiradas', gere novamente a notinha A4 em 2 vias ou cupom térmico atualizado com o novo saldo pago e envie o comprovante por WhatsApp.",
        color: C.cyan,
      },
    ],
    C.amber,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Baixa em Dia Posterior Atualiza o Caixa de Hoje",
    "Quando o cliente deu um sinal ontem e volta hoje para quitar o restante em 'Retiradas', a diferença paga entra automaticamente nas Receitas Hoje e no Lucro Hoje da data atual da baixa.",
    C.amber,
    C.amberDark
  );

  // =========================================================================
  // PÁGINA 13 — CAPÍTULO 11: ABAS DESPESAS & GASTOS E META
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.rose);
  paintDarkPageBase(doc, 13, companyName, "Cap. 11 • Despesas & Gastos e Meta", C.rose);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 11",
    "Abas Despesas & Gastos e Meta",
    "Diferença prática entre lançamentos avulsos diários (Despesas) e contas fixas mensais + meta diária (Gastos & Meta).",
    C.rose,
    C.roseDark
  );

  const expH = 74;
  drawMockWindow(doc, M, y, CW, expH, "Aba Despesas (Avulsas Diárias)  &  Gastos Fixos / Meta Diária", C.rose);

  // Left (85mm): (1)(2) Despesas Avulsas
  drawNeonCard(doc, M + 4, y + 8.5, 85, 61.5, C.rose, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.rose);
  doc.text("1. DESPESAS AVULSAS DO DIA", M + 7, y + 13.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 15.8, 79, 5.5, 1.0, 1.0, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.1);
  setText(doc, C.white);
  doc.text("Descrição: Compra Tinta Cyan  |  R$ 85,00", M + 9, y + 19.4);

  doc.roundedRect(M + 7, y + 22.8, 79, 5.5, 1.0, 1.0, "F");
  setText(doc, C.cyan);
  doc.text("Segmento: [Geral] [Gráfica] [Papelaria] [Celular]", M + 9, y + 26.4);

  setFill(doc, C.rose);
  doc.roundedRect(M + 7, y + 30.2, 79, 6.2, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  setText(doc, C.white);
  doc.text("+ REGISTRAR DESPESA AVULSA", M + 46.5, y + 34.2, { align: "center" });
  drawPin(doc, M + 86.5, y + 16, 1, C.rose);
  drawPin(doc, M + 86.5, y + 25, 2, C.cyan);

  // Lista despesas + filtro
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 38.5, 79, 28, 1.2, 1.2, "F");
  doc.setFontSize(4.2);
  setText(doc, C.amber);
  doc.text("Histórico: [Hoje] [7 dias] [Por Data]", M + 9.5, y + 43.2);
  setText(doc, C.text);
  doc.setFont("helvetica", "normal");
  doc.text("14/12  Tinta Cyan (Gráfica)        - R$ 85,00", M + 9.5, y + 49.0);
  doc.text("14/12  Motoboy Extra (Geral)       - R$ 25,00", M + 9.5, y + 54.0);
  doc.setFont("helvetica", "bold");
  setText(doc, C.rose);
  doc.text("Abate direto do LUCRO HOJE no topo", M + 9.5, y + 61.5);

  // Right (86mm): (3)(4)(5) Gastos Fixos & Meta Diária
  drawNeonCard(doc, M + 92, y + 8.5, 86, 61.5, C.purple, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.purple);
  doc.text("GASTOS FIXOS & META DIÁRIA", M + 95, y + 13.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 95, y + 15.8, 80, 21.5, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.1);
  setText(doc, C.white);
  doc.text("* Aluguel Loja: R$ 1.800,00 / mês", M + 98, y + 20.4);
  doc.text("* Energia + Internet: R$ 420,00 / mês", M + 98, y + 25.0);
  doc.text("* Pró-labore / Equipe: R$ 3.500,00 / mês", M + 98, y + 29.6);
  doc.setFont("helvetica", "bold");
  setText(doc, C.amber);
  doc.text("Total Fixo Mensal: R$ 5.720,00  (/ 22 dias)", M + 98, y + 34.4);
  drawPin(doc, M + 175.5, y + 17, 3, C.amber);

  // Meta Diária Progress Box
  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 95, y + 39.5, 80, 17, 1.2, 1.2, "FD");
  setText(doc, C.emerald);
  doc.setFontSize(4.5);
  doc.text("META DIÁRIA CALCULADA: R$ 260,00 / dia", M + 98, y + 44.5);
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 98, y + 46.8, 74, 3.8, 1.0, 1.0, "F");
  setFill(doc, C.emerald);
  doc.roundedRect(M + 98, y + 46.8, 58, 3.8, 1.0, 1.0, "F");
  setText(doc, C.white);
  doc.setFontSize(4.0);
  doc.text("Progresso Hoje: 78% da Meta Diária", M + 98, y + 54.0);
  drawPin(doc, M + 175.5, y + 41, 4, C.emerald);

  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 95, y + 58.2, 80, 8.5, 1.2, 1.2, "F");
  setText(doc, C.purple);
  doc.setFontSize(4.1);
  doc.text("METAS DA SEMANA: Gráfico Seg a Sáb + Fanfarra 100%", M + 135, y + 63.4, { align: "center" });
  drawPin(doc, M + 175.5, y + 59, 5, C.purple);

  y += expH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Lançamento de Gastos Avulsos Diários (Aba 'Despesas')",
        body: "Use para saídas pontuais do dia a dia (tinta, papel, entrega avulsa, manutenção, lanche). Toda despesa salva com a data de hoje é abatida automaticamente de 'LUCRO HOJE' no cabeçalho. Data em branco assume hoje.",
        color: C.rose,
      },
      {
        num: 2,
        title: "Vínculo por Segmento & Comprovante",
        body: "Escolha se a despesa pertence a 'Geral', 'Gráfica', 'Papelaria' ou 'Celular' (e anexe foto do recibo se desejar). Se não escolher segmento, salva como 'Geral' para rateio nos relatórios.",
        color: C.cyan,
      },
      {
        num: 3,
        title: "Contas Fixas Mensais ('Gastos & Meta')",
        body: "Cadastre aluguel, luz, água, internet e salários em um único lugar. Eles formam o seu custo fixo mensal e não precisam ser relançados todos os dias na aba Despesas.",
        color: C.amber,
      },
      {
        num: 4,
        title: "Meta Diária Automática vs Meta Manual",
        body: "O sistema divide suas contas fixas pelos dias trabalhados para sugerir quanto de lucro líquido você precisa fazer por dia para pagar as contas. Você também pode digitar uma meta diária personalizada.",
        color: C.emerald,
      },
      {
        num: 5,
        title: "Metas da Semana & Fanfarra de Meta Batida",
        body: "Clique em 'METAS DA SEMANA' no topo para acompanhar o lucro dia a dia. Ao bater 100% da meta diária pelo Regime de Caixa, o sistema dispara celebração visual na tela.",
        color: C.purple,
      },
    ],
    C.rose,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Regra de Ouro: Não Duplique Contas Fixas em Despesas Avulsas",
    "Contas fixas cadastradas em 'Gastos & Meta' já compõem a sua Meta Diária. Lance na aba 'Despesas' apenas compras e gastos variáveis reais conforme o dinheiro sai do caixa.",
    C.rose,
    C.roseDark
  );

  // =========================================================================
  // PÁGINA 14 — CAPÍTULO 12: ABAS PRODUTOS & CLIENTES
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.teal);
  paintDarkPageBase(doc, 14, companyName, "Cap. 12 • Produtos & Clientes", C.teal);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 12",
    "Abas Produtos & Clientes",
    "Catálogo completo com custo x venda, filtro por segmento, importação por foto da notinha e histórico de clientes.",
    C.teal,
    C.tealDark
  );

  const prdH = 74;
  drawMockWindow(doc, M, y, CW, prdH, "Catálogo de Produtos (Segmentos & Foto)  &  Gestão de Clientes", C.teal);

  // Left (96mm): (1)(2)(3) Aba Produtos
  drawNeonCard(doc, M + 4, y + 8.5, 96, 61.5, C.teal, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.teal);
  doc.text("ABA PRODUTOS (CATÁLOGO)", M + 7, y + 13.5);

  // Segment filter pills
  const segBtns: Array<{ t: string; c: RGB }> = [
    { t: "Todas", c: C.cyan },
    { t: "Gráfica", c: C.magenta },
    { t: "Papelaria", c: C.amber },
    { t: "Assist. Técnica", c: C.purple },
  ];
  segBtns.forEach((sb, idx) => {
    const sx = M + 7 + idx * 22.8;
    setFill(doc, idx === 0 ? sb.c : C.bgDeep);
    setStroke(doc, sb.c);
    doc.roundedRect(sx, y + 15.6, 21.5, 4.8, 2.2, 2.2, "FD");
    doc.setFontSize(3.8);
    setText(doc, idx === 0 ? C.bg : sb.c);
    doc.text(sb.t, sx + 10.75, y + 18.8, { align: "center" });
  });
  drawPin(doc, M + 97.5, y + 16, 2, C.magenta);

  // Import by photo button
  setFill(doc, C.purpleDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 7, y + 22.4, 90, 6.2, 1.3, 1.3, "FD");
  setText(doc, C.white);
  doc.setFontSize(4.3);
  doc.text("Importar Produtos por Foto da Notinha (Pré-Cadastro em Lote)", M + 52, y + 26.5, { align: "center" });
  drawPin(doc, M + 97.5, y + 23.5, 3, C.purple);

  // Product form preview
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 30.5, 90, 15.5, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.0);
  setText(doc, C.white);
  doc.text("Nome  |  Segmento (Gráfica / Papelaria / Celular)  |  Cód. Barras", M + 9, y + 35.0);
  setText(doc, C.emerald);
  doc.text("Custo (R$): 12,00   |   Venda (R$): 35,00   |   Estoque / Mínimo", M + 9, y + 40.0);
  setText(doc, C.cyan);
  doc.text("Margem calculada automática  •  [+ Salvar Produto]", M + 9, y + 44.2);
  drawPin(doc, M + 97.5, y + 33, 1, C.teal);

  // Catalog table rows
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 7, y + 48, 90, 19, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.0);
  setText(doc, C.magenta);
  doc.text("[Gráfica]  Banner Lona 440g   Custo R$ 22  |  Venda R$ 85", M + 9, y + 53.2);
  setText(doc, C.amber);
  doc.text("[Papelaria] Caderno 10 Mat.   Custo R$ 11  |  Venda R$ 25 (Est: 18)", M + 9, y + 58.2);
  setText(doc, C.purple);
  doc.text("[Celular]   Tela iPhone 11    Custo R$ 95  |  Venda R$ 280 (Est: 4)", M + 9, y + 63.2);

  // Right (75mm): (4)(5) Aba Clientes
  drawNeonCard(doc, M + 103, y + 8.5, 75, 61.5, C.cyan, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.cyan);
  doc.text("ABA CLIENTES (FICHA & HISTÓRICO)", M + 106, y + 13.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 106, y + 16, 69, 16, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  setText(doc, C.white);
  doc.text("Gráfica Express LTDA", M + 108.5, y + 21.0);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.0);
  setText(doc, C.text);
  doc.text("WhatsApp: (11) 98888-7777  •  CNPJ/CPF", M + 108.5, y + 25.4);
  doc.text("Endereço completo p/ Motoboy e Recibo", M + 108.5, y + 29.6);
  drawPin(doc, M + 175.5, y + 17, 4, C.cyan);

  // Client complete history
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 106, y + 34, 69, 33, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.2);
  setText(doc, C.emerald);
  doc.text("HISTÓRICO COMPLETO DO CLIENTE:", M + 108.5, y + 38.8);
  setText(doc, C.white);
  doc.setFont("helvetica", "normal");
  doc.text("Total Comprado: R$ 1.840,00 (7 pedidos)", M + 108.5, y + 43.8);
  setText(doc, C.amber);
  doc.text("Saldo Pendente: R$ 150,00 (Notinha #412)", M + 108.5, y + 48.5);
  setText(doc, C.cyan);
  doc.text("Últimos Itens + O.S. Celular + Orçamentos", M + 108.5, y + 53.5);
  doc.text("[Reimprimir 2ª Via]  [Cobrar no WhatsApp]", M + 108.5, y + 61.5);
  drawPin(doc, M + 175.5, y + 36, 5, C.emerald);

  y += prdH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Cadastro de Produtos com Custo x Venda & Estoque",
        body: "Informe Nome, Segmento, Preço de Custo e Preço de Venda para o sistema calcular sua margem automaticamente. Se deixar Custo em branco, assume R$ 0,00; se deixar Estoque em branco, salva como 0 (ideal para serviços sob demanda).",
        color: C.teal,
      },
      {
        num: 2,
        title: "Filtros por Segmento (Todas, Gráfica, Papelaria, Assist. Técnica)",
        body: "Filtra a visualização do catálogo geral sem perder nada. Cada tela de venda (Gráfica, PDV Papelaria e Assistência Celular) exibe automaticamente no autocompletar apenas os produtos do seu segmento.",
        color: C.magenta,
      },
      {
        num: 3,
        title: "Importar Produtos por Foto da Notinha",
        body: "Fotografe ou envie a imagem da nota de compra do fornecedor: o leitor inteligente identifica os produtos, quantidades e custos unitários para você revisar e salvar dezenas de itens de uma vez.",
        color: C.purple,
      },
      {
        num: 4,
        title: "Aba Clientes: Cadastro Completo & Busca Rápida",
        body: "Guarde WhatsApp, CPF/CNPJ e endereço dos clientes frequentes para preencher vendas e entregas de motoboy em 1 clique via botão 'Localizar Cliente'. Telefone em branco apenas impede disparo direto no WhatsApp.",
        color: C.cyan,
      },
      {
        num: 5,
        title: "Histórico Completo na Aba Clientes",
        body: "Ao abrir um cliente, confira todas as compras feitas, ordens de serviço de celular, valores já pagos, saldo pendente em aberto e botões para reemitir PDF/cupom ou iniciar cobrança.",
        color: C.emerald,
      },
    ],
    C.teal,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Auto-Cadastro Inteligente nas Telas de Venda",
    "Ao digitar um serviço novo na Venda Gráfica ou criar um atalho na O.S. de Celular, o sistema já cadastra o item automaticamente na aba Produtos dentro do segmento correto.",
    C.teal,
    C.tealDark
  );

  // =========================================================================
  // PÁGINA 15 — CAPÍTULO 13: ABA RELATÓRIOS & CONSULTOR FINANCEIRO (70/20/10)
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.purple);
  paintDarkPageBase(doc, 15, companyName, "Cap. 13 • Relatórios & Consultor 70/20/10", C.purple);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 13",
    "Aba Relatórios & Consultor Financeiro (70/20/10)",
    "Filtros de período e segmento, lucro líquido real no Regime de Caixa, regra 70/20/10 e alertas de risco.",
    C.purple,
    C.purpleDark
  );

  const repH = 74;
  drawMockWindow(doc, M, y, CW, repH, "Relatórios Gerenciais  &  Consultor Financeiro Inteligente 70/20/10", C.purple);

  // Top filter bar inside Relatórios
  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 4, y + 7.5, CW - 8, 12.2, 1.3, 1.3, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.2);
  setText(doc, C.cyan);
  doc.text("Segmento: [Tudo Junto] [Gráfica] [Papelaria] [Celular]    |    Modo: [Relatório Geral] [Só Entradas] [Só Gastos]", M + 7, y + 11.8);
  setText(doc, C.amber);
  doc.text("Período: [Tudo] [Hoje / Do Dia] [7 dias / Da Semana] [Do Mês] [Por Data: De -> Até]    [Gerar PDF] [Imprimir]", M + 7, y + 16.8);
  drawPin(doc, M + 175.5, y + 9.5, 1, C.cyan);

  // Left (85mm): (2)(3) Indicadores & Lucro Líquido Real
  drawNeonCard(doc, M + 4, y + 21.8, 85, 48.2, C.emerald, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.emerald);
  doc.text("INDICADORES & LUCRO LÍQUIDO REAL", M + 7, y + 26.6);

  drawNeonCard(doc, M + 7, y + 28.8, 79, 11.5, C.cyan, C.bgDeep, 1.2, 0.3);
  doc.setFontSize(4.2);
  setText(doc, C.text);
  doc.text("Entradas Efetivamente Recebidas:  R$ 8.450,00", M + 9.5, y + 33.4);
  setText(doc, C.rose);
  doc.text("(-) Custos Op. + Despesas Segmento: R$ 3.620,00", M + 9.5, y + 38.0);

  drawNeonCard(doc, M + 7, y + 42.2, 79, 12.5, C.emerald, C.emeraldDark, 1.2, 0.35);
  setText(doc, C.emerald);
  doc.setFontSize(4.6);
  doc.text("LUCRO LÍQUIDO REAL:  R$ 4.830,00", M + 9.5, y + 47.4);
  setText(doc, C.white);
  doc.setFontSize(4.0);
  doc.text("Margem Líquida: 57,1%  •  Pendente Rua: R$ 490", M + 9.5, y + 52.2);
  drawPin(doc, M + 86.5, y + 43, 2, C.emerald);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 56.5, 79, 11, 1.2, 1.2, "F");
  setText(doc, C.purple);
  doc.setFontSize(4.1);
  doc.text("Ranking Mais Vendidos + Auditoria Anti-Fraude PDF", M + 9.5, y + 63.0);
  drawPin(doc, M + 86.5, y + 58, 3, C.sky);

  // Right (86mm): (4)(5) Consultor Financeiro 70/20/10 & Alertas
  drawNeonCard(doc, M + 92, y + 21.8, 86, 48.2, C.purple, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.purple);
  doc.text("CONSULTOR FINANCEIRO (REGRA 70/20/10)", M + 95, y + 26.6);

  // 70/20/10 bars
  const bars702010: Array<{ label: string; pct: number; col: RGB }> = [
    { label: "70% Custos & Operação (Ideal <= 70%)", pct: 58, col: C.cyan },
    { label: "20% Reserva & Reinvestimento", pct: 20, col: C.emerald },
    { label: "10% Lucro Livre / Retirada", pct: 22, col: C.purple },
  ];
  bars702010.forEach((br, idx) => {
    const by = y + 29 + idx * 7.2;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(3.9);
    setText(doc, C.white);
    doc.text(br.label, M + 95, by + 2.5);
    setFill(doc, C.bgDeep);
    doc.roundedRect(M + 95, by + 3.4, 80, 2.5, 0.8, 0.8, "F");
    setFill(doc, br.col);
    doc.roundedRect(M + 95, by + 3.4, Math.min(80, br.pct * 0.9), 2.5, 0.8, 0.8, "F");
  });
  drawPin(doc, M + 175.5, y + 29, 4, C.purple);

  // Alertas de risco
  drawNeonCard(doc, M + 95, y + 51.8, 80, 15.5, C.rose, C.roseDark, 1.2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.2);
  setText(doc, C.rose);
  doc.text("ALERTAS DE RISCO DETECTADOS:", M + 98, y + 56.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(3.9);
  setText(doc, C.white);
  doc.text("* Dinheiro Preso na Rua: R$ 490,00 em Retiradas", M + 98, y + 60.5);
  doc.text("* Alerta se Gastos > 70% ou Item com Margem Baixa", M + 98, y + 64.5);
  drawPin(doc, M + 175.5, y + 53, 5, C.rose);

  y += repH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Filtros de Período (Tudo, Hoje, 7 dias, Por Data) & Segmento",
        body: "Filtre pelo seletor global ('Tudo', 'Hoje', '7 dias', 'Por Data') ou nos atalhos internos ('Do Dia', 'Da Semana', 'Do Mês', 'De/Até') combinados com o segmento ('Tudo Junto', 'Gráfica', 'Papelaria' ou 'Celular').",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Lucro Líquido Real (Regime de Caixa)",
        body: "Calcula o lucro real somando o que efetivamente entrou (sinais, vendas quitadas e baixas de Retiradas) e descontando 100% dos custos de compra/peças e as despesas administrativas do período.",
        color: C.emerald,
      },
      {
        num: 3,
        title: "Modos de Visualização, PDF Gerencial & Auditoria",
        body: "Alterne entre 'Relatório Geral', 'Só Entradas' e 'Só Gastos', consulte os produtos mais vendidos e gere PDF completo ou relatório de auditoria anti-fraude por atendente.",
        color: C.sky,
      },
      {
        num: 4,
        title: "Consultor Financeiro (Método 70/20/10)",
        body: "Analisa se custos e despesas estão dentro de 70% da receita e orienta automaticamente a separação de 20% para reserva/equipamentos e 10%+ de lucro saudável da empresa.",
        color: C.purple,
      },
      {
        num: 5,
        title: "Alertas de Risco Automáticos",
        body: "Avisa em destaque vermelho quando o gasto supera a faixa de segurança, aponta quanto há de dinheiro parado na rua em 'Retiradas' e identifica produtos vendidos abaixo da margem ideal.",
        color: C.rose,
      },
    ],
    C.purple,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Análise Isolada ou Tudo Junto em 1 Clique",
    "Quer saber se a Papelaria ou a Assistência Celular está dando mais lucro que a Gráfica? Basta clicar no filtro de segmento no topo da aba Relatórios para isolar custos, vendas e lucro líquido daquela área.",
    C.purple,
    C.purpleDark
  );

  // =========================================================================
  // PÁGINA 16 — CAPÍTULO 14: ABAS EMPRESA, ATENDENTES & USUÁRIOS
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.emerald);
  paintDarkPageBase(doc, 16, companyName, "Cap. 14 • Empresa, Atendentes & Usuários", C.emerald);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 14",
    "Abas Empresa, Atendentes & Usuários",
    "Ativação dos módulos Gráfica/Papelaria/Celular, logo/CNPJ, backup .json e permissões restritas para atendentes.",
    C.emerald,
    C.emeraldDark
  );

  const empH = 74;
  drawMockWindow(doc, M, y, CW, empH, "Configurações da Empresa  |  Backup .JSON  |  Atendentes & Usuários", C.emerald);

  // Left (92mm): (1)(2) Dados Empresa + Módulos
  drawNeonCard(doc, M + 4, y + 8.5, 92, 61.5, C.cyan, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.8);
  setText(doc, C.cyan);
  doc.text("ABA EMPRESA: IDENTIDADE & MÓDULOS", M + 7, y + 13.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 15.8, 86, 20.5, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.0);
  setText(doc, C.white);
  doc.text("Logo da Empresa (PNG/JPG)  |  Nome Fantasia  |  CNPJ/CPF", M + 9.5, y + 20.4);
  doc.text("WhatsApp  |  Endereço + CEP  |  Horário de Expediente", M + 9.5, y + 25.2);
  setText(doc, C.emerald);
  doc.text("Chave PIX da Empresa (exibida nos PDFs e Cupons)", M + 9.5, y + 30.0);
  setText(doc, C.muted);
  doc.text("Formato Padrão Impressora: A4 2 Vias / 80mm / 58mm", M + 9.5, y + 34.4);
  drawPin(doc, M + 93.5, y + 17, 2, C.cyan);

  // Módulos toggles box
  drawNeonCard(doc, M + 7, y + 38.2, 86, 29, C.purple, C.bgDeep, 1.3, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.4);
  setText(doc, C.purple);
  doc.text("ATIVAR / DESATIVAR MÓDULOS DO NEGÓCIO:", M + 9.5, y + 43.0);
  const modToggles: Array<{ t: string; on: boolean; c: RGB }> = [
    { t: "Gráfica", on: true, c: C.magenta },
    { t: "Papelaria", on: true, c: C.cyan },
    { t: "Celular", on: true, c: C.purple },
  ];
  modToggles.forEach((mt, idx) => {
    const mx = M + 9.5 + idx * 27.5;
    setFill(doc, mt.on ? mt.c : C.card);
    doc.roundedRect(mx, y + 45.8, 25.5, 7.2, 1.1, 1.1, "F");
    setText(doc, mt.on ? C.bg : C.muted);
    doc.setFontSize(4.2);
    doc.text(`${mt.t}: ON`, mx + 12.75, y + 50.4, { align: "center" });
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(3.9);
  setText(doc, C.text);
  doc.text("Adapta Standby, Vendas, Produtos e Relatórios na hora.", M + 9.5, y + 59.5);
  doc.text("[Salvar Configurações da Empresa]", M + 9.5, y + 64.2);
  drawPin(doc, M + 93.5, y + 39, 1, C.purple);

  // Right (79mm): (3) Backup .JSON + (4)(5) Atendentes & Usuários
  drawNeonCard(doc, M + 99, y + 8.5, 79, 26, C.amber, C.card, 2.0, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.amber);
  doc.text("BACKUP COMPLETO (.JSON) & NUVEM", M + 102, y + 13.5);
  setFill(doc, C.emerald);
  doc.roundedRect(M + 102, y + 16, 36, 5.8, 1.0, 1.0, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.0);
  doc.text("Exportar .json", M + 120, y + 19.8, { align: "center" });
  setFill(doc, C.bgDeep);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 140, y + 16, 35, 5.8, 1.0, 1.0, "FD");
  setText(doc, C.cyan);
  doc.text("Restaurar .json", M + 157.5, y + 19.8, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(3.9);
  setText(doc, C.text);
  doc.text("Backup Diário Automático no fim do expediente + 7 dias locais", M + 102, y + 27.0);
  doc.text("Salva vendas, clientes, produtos, despesas, caixa e logo", M + 102, y + 31.2);
  drawPin(doc, M + 175.5, y + 10, 3, C.amber);

  drawNeonCard(doc, M + 99, y + 36.5, 79, 33.5, C.emerald, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.emerald);
  doc.text("ATENDENTES & USUÁRIOS (PERMISSÕES)", M + 102, y + 41.5);
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 102, y + 43.8, 73, 12.5, 1.1, 1.1, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.0);
  setText(doc, C.white);
  doc.text("+ Cadastrar Novo Atendente (Nome, E-mail e Senha)", M + 104, y + 48.2);
  setText(doc, C.amber);
  doc.text("Log completo: vendas, baixas e horário de cada operador", M + 104, y + 53.0);
  drawPin(doc, M + 175.5, y + 38, 4, C.emerald);

  setFill(doc, C.roseDark);
  setStroke(doc, C.rose);
  doc.roundedRect(M + 102, y + 58, 73, 9.5, 1.1, 1.1, "FD");
  setText(doc, C.rose);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.0);
  doc.text("MODO RESTRITO ATENDENTE: Oculta Custos, Lucros,", M + 104, y + 62.0);
  doc.text("Relatórios, Despesas e Configurações da Empresa.", M + 104, y + 65.8);
  drawPin(doc, M + 175.5, y + 59, 5, C.rose);

  y += empH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Ativar / Desativar Modos (Gráfica, Papelaria e Assistência Celular)",
        body: "Na aba 'Empresa', ligue apenas os módulos que a loja opera (mínimo de 1 ativo). Ao salvar, a tela de Standby, o catálogo e os relatórios adaptam-se na hora sem apagar dados antigos.",
        color: C.purple,
      },
      {
        num: 2,
        title: "Cadastrar Logo, CNPJ, Endereço & Chave PIX",
        body: "Os dados preenchidos aparecem no cabeçalho de todos os PDFs, cupons térmicos e neste Manual. Se deixar Chave PIX ou CNPJ em branco, esses campos são simplesmente omitidos nos comprovantes.",
        color: C.cyan,
      },
      {
        num: 3,
        title: "Backup Único .JSON, Restauração & Backup Diário",
        body: "Clique em 'Exportar Backup (.json)' para baixar toda a base de dados em um arquivo único seguro, ou selecione um .json salvo para restaurar clientes, vendas, produtos e logo instantaneamente.",
        color: C.amber,
      },
      {
        num: 4,
        title: "Aba Atendentes & Usuários (Login Individual)",
        body: "Crie usuários separados para sua equipe com e-mail e senha próprios, permitindo auditar exatamente quem abriu o caixa, quem emitiu cada pedido e quais baixas realizou.",
        color: C.emerald,
      },
      {
        num: 5,
        title: "Permissões Restritas para Atendentes (Segurança)",
        body: "Contas com perfil Atendente operam normalmente Standby, Vendas, Orçamentos, Fila de Artes, Retiradas e Caixa, mas têm custos unitários, lucros, Relatórios, Despesas e Empresa bloqueados.",
        color: C.rose,
      },
    ],
    C.emerald,
    true
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Desbloqueio Temporário pelo Administrador",
    "Caso precise liberar momentaneamente a visualização de um custo ou edição de preço no computador de um atendente, clique no cadeado de desbloqueio e informe a senha do Administrador.",
    C.emerald,
    C.emeraldDark
  );

  // =========================================================================
  // PÁGINA 17 — CAPÍTULO 15: ABA SUPORTE / PAGAMENTO & GUIA DE ATALHOS
  // =========================================================================
  doc.addPage();
  pageAccents.push(C.cyan);
  paintDarkPageBase(doc, 17, companyName, "Cap. 15 • Suporte, Pagamento & Atalhos", C.cyan);
  y = drawChapterHeader(
    doc,
    "CAPÍTULO 15",
    "Aba Suporte / Pagamento & Guia de Atalhos",
    "Envio de chamados por texto, áudio ou imagem, renovação da assinatura (PIX/Cartão) e tabela de teclas rápidas.",
    C.cyan,
    C.cyanDark
  );

  const supH = 66;
  drawMockWindow(doc, M, y, CW, supH, "Suporte Técnico (Texto / Áudio / Imagem)  &  Renovação de Assinatura", C.cyan);

  // Left (85mm): (1) Assinatura PIX/Cartão + Manual PDF
  drawNeonCard(doc, M + 4, y + 8.5, 85, 53.5, C.emerald, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.emerald);
  doc.text("ASSINATURA & RENOVAÇÃO DO SISTEMA", M + 7, y + 13.5);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 7, y + 15.8, 79, 14, 1.2, 1.2, "F");
  doc.setFontSize(4.3);
  setText(doc, C.white);
  doc.text("Plano Mensal NEXVOLT ORA  •  R$ 24,99 / mês", M + 9.5, y + 20.6);
  setText(doc, C.emerald);
  doc.setFontSize(4.0);
  doc.text("Status: ATIVO  •  Liberação automática após pagamento", M + 9.5, y + 25.5);

  setFill(doc, C.cyan);
  doc.roundedRect(M + 7, y + 32, 38, 7.5, 1.2, 1.2, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.4);
  doc.text("Pagar com PIX", M + 26, y + 36.8, { align: "center" });

  setFill(doc, C.purple);
  doc.roundedRect(M + 48, y + 32, 38, 7.5, 1.2, 1.2, "F");
  setText(doc, C.white);
  doc.text("Pagar com Cartão", M + 67, y + 36.8, { align: "center" });
  drawPin(doc, M + 86.5, y + 33, 2, C.emerald);

  setFill(doc, C.cardAlt);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 7, y + 42, 79, 17, 1.2, 1.2, "FD");
  setText(doc, C.cyan);
  doc.setFontSize(4.3);
  doc.text("Botão 'Baixar Manual do Sistema (PDF)'", M + 46.5, y + 48.0, { align: "center" });
  doc.setFont("helvetica", "normal");
  setText(doc, C.text);
  doc.setFontSize(3.9);
  doc.text("Gera este guia completo de 17 páginas com a logo", M + 46.5, y + 52.8, { align: "center" });
  doc.text("e os módulos reais da sua empresa.", M + 46.5, y + 56.5, { align: "center" });

  // Right (86mm): (2) Chamados Texto / Áudio / Imagem
  drawNeonCard(doc, M + 92, y + 8.5, 86, 53.5, C.cyan, C.card, 2.0, 0.38);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.7);
  setText(doc, C.cyan);
  doc.text("CHAMADOS DE SUPORTE (3 FORMATOS)", M + 95, y + 13.5);

  const supModes: Array<{ t: string; c: RGB }> = [
    { t: "Texto", c: C.cyan },
    { t: "Gravar Áudio", c: C.magenta },
    { t: "Anexar Imagem", c: C.amber },
  ];
  supModes.forEach((sm, idx) => {
    const sx = M + 95 + idx * 27.2;
    setFill(doc, idx === 0 ? sm.c : C.bgDeep);
    setStroke(doc, sm.c);
    doc.roundedRect(sx, y + 16, 25.5, 5.5, 1.0, 1.0, "FD");
    doc.setFontSize(3.9);
    setText(doc, idx === 0 ? C.bg : sm.c);
    doc.text(sm.t, sx + 12.75, y + 19.7, { align: "center" });
  });
  drawPin(doc, M + 175.5, y + 17, 1, C.cyan);

  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 95, y + 23.5, 80, 14.5, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.0);
  setText(doc, C.text);
  doc.text("Descreva sua dúvida, grave áudio pelo microfone ou", M + 97.5, y + 28.5);
  doc.text("anexe print da tela (observação opcional em áudio/foto).", M + 97.5, y + 33.2);

  setFill(doc, C.cyan);
  doc.roundedRect(M + 95, y + 40, 80, 6.2, 1.2, 1.2, "F");
  doc.setFont("helvetica", "bold");
  setText(doc, C.bg);
  doc.setFontSize(4.3);
  doc.text("ENVIAR CHAMADO AO SUPORTE", M + 135, y + 44.1, { align: "center" });

  setFill(doc, C.cardAlt);
  doc.roundedRect(M + 95, y + 48, 80, 11.5, 1.2, 1.2, "F");
  setText(doc, C.emerald);
  doc.setFontSize(4.0);
  doc.text("Histórico de Chamados: Pendente -> Em Análise -> Respondido", M + 97.5, y + 54.5);

  y += supH + 3.5;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Envio de Chamados de Suporte (Texto, Áudio ou Imagem)",
        body: "Escolha o formato ideal: digite sua dúvida em 'Texto', grave uma explicação rápida em 'Áudio' (libere o microfone no navegador) ou envie um print em 'Imagem'. Em Áudio/Imagem, a mensagem escrita é opcional.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Renovação da Assinatura (PIX Instantâneo ou Cartão)",
        body: "Acompanhe o vencimento no card verde e clique em 'Pagar com PIX' (QR Code com liberação imediata em segundos) ou 'Pagar com Cartão'. Aqui também fica o botão para baixar este Manual PDF sempre atualizado.",
        color: C.emerald,
      },
    ],
    C.cyan,
    true
  );

  // Dedicated Keyboard Shortcuts Reference Table
  y += 1.5;
  drawNeonCard(doc, M, y, CW, 8.2, C.purple, C.purpleDark, 2.0, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.8);
  setText(doc, C.white);
  doc.text("3. GUIA OFICIAL DE TECLAS RÁPIDAS DO SISTEMA (ATALHOS DE TECLADO)", M + 5, y + 5.5);
  y += 10.2;

  const shortcutsList: Array<{ key: string; where: string; action: string; col: RGB }> = [
    {
      key: "ENTER / ESPAÇO",
      where: "Standby & PDV Papelaria",
      action: "Na tela de Standby inicia uma Nova Venda imediatamente; na busca por código de barras do PDV Papelaria soma +1 unidade direto no carrinho.",
      col: C.emerald,
    },
    {
      key: "F2  (ou Alt + C)",
      where: "Todo o Sistema & Papelaria",
      action: "Abre ou fecha a Calculadora Flutuante arrastável de qualquer tela; dentro do PDV Papelaria posiciona o cursor no campo de busca / leitor de código de barras.",
      col: C.cyan,
    },
    {
      key: "F4",
      where: "Atalho Global (Qualquer Tela)",
      action: "Abre a Calculadora Rápida de Metro Quadrado (Calc m²): informe Largura x Altura x Valor do m² para calcular e lançar direto na venda.",
      col: C.amber,
    },
    {
      key: "F10",
      where: "PDV Papelaria",
      action: "Finaliza a venda de balcão instantaneamente, calcula o troco, atualiza o estoque e abre as opções de impressão (80mm / 58mm / A4).",
      col: C.sky,
    },
    {
      key: "ESC",
      where: "Orçamento, Calculadora & Modais",
      action: "Sai do modo Tela Cheia na Lousa/Medidas do Orçamento (volta às 3 colunas), fecha a calculadora flutuante ou fecha janelas abertas.",
      col: C.magenta,
    },
  ];

  for (const sc of shortcutsList) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.1);
    const wrapped = doc.splitTextToSize(sc.action, CW - 44);
    const rowH = Math.max(12.2, 6.2 + wrapped.length * 3.15);

    drawNeonCard(doc, M, y, CW, rowH, C.borderMuted, C.card, 2.0, 0.28);

    // Key cap badge
    setFill(doc, C.bgDeep);
    setStroke(doc, sc.col);
    doc.setLineWidth(0.38);
    doc.roundedRect(M + 2.5, y + 2.3, 35, rowH - 4.6, 1.5, 1.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    setText(doc, sc.col);
    doc.text(sc.key, M + 20, y + (rowH / 2) - 0.6, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.4);
    setText(doc, C.muted);
    doc.text(sc.where, M + 20, y + (rowH / 2) + 3.0, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.1);
    setText(doc, C.text);
    doc.text(wrapped, M + 40.5, y + 5.1, { lineHeightFactor: 1.22 });

    y += rowH + 1.8;
  }

  drawTipBox(
    doc,
    M,
    y + 0.5,
    CW,
    "Manual NEXVOLT ORA Finalizado — Bom Trabalho no Balcão!",
    "Guarde este PDF nos favoritos da loja ou imprima para treinar novos atendentes em poucos minutos. Em caso de dúvida, envie um chamado em Texto, Áudio ou Imagem pela aba Suporte / Pagamento.",
    C.cyan,
    C.cyanDark
  );

  // Stamp dynamic page counter across all 17 generated pages
  stampFooterPageNumbers(doc, pageAccents);

  const safeFileSlug = companyName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 28);
  const fileName = `Manual_NEXVOLT_ORA_${safeFileSlug || "Sistema"}.pdf`;

  triggerPdfDownload(doc, fileName);

  emitGlobalToast(`Manual Completo (17 páginas) baixado: ${fileName}`, "quote", {
    title: "Manual Oficial PDF Gerado",
    duration: 5000,
  });

  return fileName;
}
