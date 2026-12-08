import { jsPDF } from "jspdf";
import type { CompanyProfile } from "../types";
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
  white: [255, 255, 255] as RGB,    // #FFFFFF
  text: [203, 213, 225] as RGB,     // #CBD5E1
  muted: [148, 163, 184] as RGB,    // #94A3B8
};

const PAGE_W = 210;
const PAGE_H = 297;
const M = 14; // margin
const CW = PAGE_W - M * 2; // 182mm content width
const TOTAL_PAGES = 9;

function setFill(doc: jsPDF, rgb: RGB) {
  doc.setFillColor(rgb[0], rgb[1], rgb[2]);
}

function setStroke(doc: jsPDF, rgb: RGB) {
  doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
}

function setText(doc: jsPDF, rgb: RGB) {
  doc.setTextColor(rgb[0], rgb[1], rgb[2]);
}

/** Paints full #090D16 dark-mode background + subtle neon accents + footer */
function paintDarkPageBase(
  doc: jsPDF,
  pageNum: number,
  companyName: string,
  chapterLabel?: string,
  accent: RGB = C.cyan
) {
  // Full dark canvas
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
    // Running header
    setFill(doc, C.cardAlt);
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

  // Footer
  setStroke(doc, C.borderMuted);
  doc.setLineWidth(0.25);
  doc.line(M, PAGE_H - 13, PAGE_W - M, PAGE_H - 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  setText(doc, C.muted);
  const safeName = (companyName || "NEXVOLT ORA").toUpperCase().slice(0, 48);
  doc.text(`NEXVOLT ORA — ${safeName}`, M, PAGE_H - 8);

  // Page pill
  setFill(doc, C.card);
  setStroke(doc, accent);
  doc.setLineWidth(0.3);
  doc.roundedRect(PAGE_W - M - 24, PAGE_H - 11.2, 24, 5.2, 1.8, 1.8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  setText(doc, C.white);
  doc.text(
    `PÁG. ${String(pageNum).padStart(2, "0")} / ${String(TOTAL_PAGES).padStart(2, "0")}`,
    PAGE_W - M - 12,
    PAGE_H - 7.7,
    { align: "center" }
  );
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
  // Outer soft halo line
  setStroke(doc, [
    Math.round(borderRgb[0] * 0.3),
    Math.round(borderRgb[1] * 0.3),
    Math.round(borderRgb[2] * 0.3),
  ]);
  doc.setLineWidth(lineWidth + 0.7);
  doc.roundedRect(x - 0.2, y - 0.2, w + 0.4, h + 0.4, radius + 0.2, radius + 0.2, "S");

  // Main card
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
  doc.circle(cx, cy, 2.7, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  setText(doc, C.bg);
  doc.text(String(num), cx, cy + 0.9, { align: "center" });
}

/** Draws a chapter hero banner at top of each chapter page */
function drawChapterHeader(
  doc: jsPDF,
  chapterNum: string,
  title: string,
  subtitle: string,
  accent: RGB,
  accentDark: RGB
): number {
  const y = 18;
  drawNeonCard(doc, M, y, CW, 24, accent, C.card, 3.5, 0.55);

  // Left vertical accent bar
  setFill(doc, accent);
  doc.roundedRect(M + 2.2, y + 3.2, 2.2, 17.6, 1, 1, "F");

  // Chapter badge pill
  setFill(doc, accentDark);
  setStroke(doc, accent);
  doc.setLineWidth(0.35);
  doc.roundedRect(M + 8, y + 3.5, 29, 5.4, 1.8, 1.8, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  setText(doc, accent);
  doc.text(`CAPÍTULO ${chapterNum}`, M + 22.5, y + 7.1, { align: "center" });

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14.5);
  setText(doc, C.white);
  doc.text(title, M + 8, y + 15.2);

  // Subtitle
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  setText(doc, C.text);
  doc.text(subtitle, M + 8, y + 20.6);

  return y + 29;
}

/** Draws a step-by-step instruction list with colored numbered badges */
function drawStepsList(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  steps: Array<{ num: string | number; title: string; body: string; color?: RGB }>,
  defaultColor: RGB = C.cyan
): number {
  let curY = y;
  for (const step of steps) {
    const col = step.color || defaultColor;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    const wrapped = doc.splitTextToSize(step.body, w - 16);
    const cardH = Math.max(15.5, 9.5 + wrapped.length * 3.85);

    drawNeonCard(doc, x, curY, w, cardH, C.borderMuted, C.card, 2.6, 0.3);

    // Subtle colored left tab
    setFill(doc, col);
    doc.roundedRect(x + 0.8, curY + 2.4, 1.5, cardH - 4.8, 0.7, 0.7, "F");

    // Step number badge
    setFill(doc, col);
    doc.circle(x + 7.8, curY + 6.5, 3.1, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    setText(doc, C.bg);
    doc.text(String(step.num), x + 7.8, curY + 7.5, { align: "center" });

    // Step title
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.9);
    setText(doc, C.white);
    doc.text(step.title, x + 13.2, curY + 6.9);

    // Step body
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.0);
    setText(doc, C.text);
    doc.text(wrapped, x + 13.2, curY + 11.4, { lineHeightFactor: 1.32 });

    curY += cardH + 2.8;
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
  doc.setFontSize(7.9);
  const lines = doc.splitTextToSize(text, w - 12);
  const h = Math.max(15, 8.8 + lines.length * 3.7);

  drawNeonCard(doc, x, y, w, h, accent, accentDark, 2.6, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.4);
  setText(doc, accent);
  doc.text(`*  ${label.toUpperCase()}`, x + 5, y + 5.6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.9);
  setText(doc, C.white);
  doc.text(lines, x + 5, y + 10.1, { lineHeightFactor: 1.3 });

  return y + h;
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
  // Top bar of mockup
  setFill(doc, C.card);
  doc.roundedRect(x + 0.4, y + 0.4, w - 0.8, 6.2, 2.5, 2.5, "F");
  doc.rect(x + 0.4, y + 4, w - 0.8, 2.6, "F");
  setStroke(doc, C.borderMuted);
  doc.setLineWidth(0.2);
  doc.line(x + 0.4, y + 6.6, x + w - 0.4, y + 6.6);

  // Window traffic dots
  setFill(doc, C.rose);
  doc.circle(x + 4.2, y + 3.5, 1.0, "F");
  setFill(doc, C.amber);
  doc.circle(x + 7.2, y + 3.5, 1.0, "F");
  setFill(doc, C.emerald);
  doc.circle(x + 10.2, y + 3.5, 1.0, "F");

  // Window title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  setText(doc, C.muted);
  doc.text(windowTitle.toUpperCase(), x + w / 2, y + 4.2, { align: "center" });

  // Mini badge on right
  setText(doc, borderRgb);
  doc.text("DIAGRAMA DA TELA", x + w - 4, y + 4.2, { align: "right" });
}

/** Try loading a remote/data-URL company logo safely into a dataURL for jsPDF */
async function loadLogoSafe(logo?: string | null): Promise<string | null> {
  if (!logo || typeof logo !== "string") return null;
  if (logo.startsWith("data:image/")) return logo;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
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
      img.src = logo;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || 160;
    canvas.height = img.naturalHeight || 160;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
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

  const companyName = company?.tradingName?.trim() || "Sua Gráfica";
  const todayFormatted = new Date().toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const logoData = await loadLogoSafe(company?.logo);

  // =========================================================================
  // PÁGINA 1 — CAPA FUTURISTA NEXVOLT ORA + SUMÁRIO
  // =========================================================================
  paintDarkPageBase(doc, 1, companyName, undefined, C.cyan);

  // Subtle geometric dark neon grid behind hero
  setStroke(doc, [15, 24, 42]);
  doc.setLineWidth(0.2);
  for (let gx = 10; gx < PAGE_W; gx += 14) {
    doc.line(gx, 4, gx, 130);
  }
  for (let gy = 10; gy <= 130; gy += 14) {
    doc.line(0, gy, PAGE_W, gy);
  }

  // Concentric neon rings on left/right
  setStroke(doc, [12, 68, 88]);
  doc.setLineWidth(0.5);
  doc.circle(18, 62, 46, "S");
  setStroke(doc, [60, 26, 94]);
  doc.circle(PAGE_W - 16, 78, 52, "S");

  // Top brand pill
  drawNeonCard(doc, PAGE_W / 2 - 42, 18, 84, 10, C.cyan, C.card, 5, 0.5);
  setFill(doc, C.emerald);
  doc.circle(PAGE_W / 2 - 35.5, 23, 1.5, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  setText(doc, C.cyan);
  doc.text("NEXVOLT ORA  •  EDIÇÃO MODO ESCURO", PAGE_W / 2 + 1.5, 24.1, { align: "center" });

  // Vector NEXVOLT Logo Emblem
  const cx = PAGE_W / 2;
  drawNeonCard(doc, cx - 14, 34, 28, 28, C.purple, C.card, 6, 0.7);
  setStroke(doc, C.cyan);
  doc.setLineWidth(1.2);
  doc.roundedRect(cx - 10, 38, 20, 20, 4, 4, "S");
  // Lightning bolt vector inside logo
  setFill(doc, C.cyan);
  doc.triangle(cx + 1, 41.2, cx - 5, 48.6, cx + 0.5, 48.6, "F");
  setFill(doc, C.magenta);
  doc.triangle(cx - 1, 54.8, cx + 5, 47.4, cx - 0.5, 47.4, "F");

  // Brand Name
  doc.setFont("helvetica", "bold");
  doc.setFontSize(22);
  setText(doc, C.white);
  doc.text("NEXVOLT", cx - 9, 73, { align: "center" });
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.setLineWidth(0.45);
  doc.roundedRect(cx + 12, 65.5, 19, 9, 2.2, 2.2, "FD");
  doc.setFontSize(11);
  setText(doc, C.cyan);
  doc.text("ORA", cx + 21.5, 71.7, { align: "center" });

  // Main Hero Title Box
  drawNeonCard(doc, M, 81, CW, 42, C.cyan, C.card, 4.2, 0.65);
  setFill(doc, C.purple);
  doc.rect(M + 20, 81, CW - 40, 1.1, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18.5);
  setText(doc, C.white);
  doc.text("MANUAL OFICIAL DE OPERAÇÃO", cx, 95.5, { align: "center" });

  doc.setFontSize(11.8);
  setText(doc, C.cyan);
  doc.text("SISTEMA PDV & GESTÃO PARA GRÁFICAS", cx, 104.5, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  setText(doc, C.text);
  doc.text(
    "Guia ilustrado passo a passo com diagramas das telas, fluxos de atendimento,",
    cx,
    112.5,
    { align: "center" }
  );
  doc.text(
    "orçamentos em m², controle de lucro real (70/20/10), alertas sonoros e backup.",
    cx,
    117.2,
    { align: "center" }
  );

  // Company Identity Card
  drawNeonCard(doc, M, 130, CW, 30, C.emerald, C.cardAlt, 3.5, 0.5);
  let textStartX = M + 7;
  if (logoData) {
    try {
      drawNeonCard(doc, M + 5, 134, 22, 22, C.borderMuted, C.bg, 3, 0.35);
      doc.addImage(logoData, "PNG", M + 6.5, 135.5, 19, 19, undefined, "FAST");
      textStartX = M + 32;
    } catch {
      textStartX = M + 7;
    }
  } else {
    drawNeonCard(doc, M + 5, 135, 20, 20, C.emerald, C.emeraldDark, 3.5, 0.4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    setText(doc, C.emerald);
    doc.text(companyName.slice(0, 2).toUpperCase(), M + 15, 147, { align: "center" });
    textStartX = M + 30;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.8);
  setText(doc, C.emerald);
  doc.text("LICENCIADO & CONFIGURADO PARA", textStartX, 136.5);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12.5);
  setText(doc, C.white);
  doc.text(companyName.toUpperCase().slice(0, 42), textStartX, 143.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  setText(doc, C.text);
  const metaBits: string[] = [];
  if (company?.cnpjCpf) metaBits.push(`CNPJ/CPF: ${company.cnpjCpf}`);
  if (company?.phone) metaBits.push(`Tel/WhatsApp: ${company.phone}`);
  if (company?.openingTime || company?.closingTime) {
    metaBits.push(`Expediente: ${company.openingTime || "08:00"} às ${company.closingTime || "18:00"}`);
  }
  doc.text(
    metaBits.length > 0 ? metaBits.join("   •   ") : "Configure CNPJ, telefone e endereço na aba Empresa.",
    textStartX,
    149.2
  );
  const addrLine = buildAddressLine(company);
  if (addrLine) {
    setText(doc, C.muted);
    doc.setFontSize(7.3);
    doc.text(addrLine.slice(0, 88), textStartX, 154.2);
  }
  setText(doc, C.muted);
  doc.setFontSize(7);
  doc.text(`Emitido em ${todayFormatted}`, PAGE_W - M - 5, 136.5, { align: "right" });

  // Table of Contents (Sumário)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  setText(doc, C.white);
  doc.text("SUMÁRIO DOS CAPÍTULOS", M, 170.5);
  setFill(doc, C.purple);
  doc.rect(M, 172.3, 42, 0.9, "F");

  const tocItems: Array<{ num: string; title: string; desc: string; page: string; col: RGB }> = [
    { num: "01", title: "Tela de Standby & Painel Superior", desc: "Atalho Enter, clima, meta do dia e mini-cards financeiros do topo.", page: "02", col: C.cyan },
    { num: "02", title: "Abertura e Fechamento de Caixa", desc: "Troco inicial, sincronização em tempo real, turno e conferência.", page: "03", col: C.emerald },
    { num: "03", title: "Nova Venda & Vendas Rápidas", desc: "Lançamento por m²/unidade, sinal 50%, motoboy e atalhos rápidos.", page: "04", col: C.magenta },
    { num: "04", title: "Orçamentos, Medidas e Lousa de Desenho", desc: "Modo foco no tablet, acabamentos, cartão x PIX e PDF direto.", page: "05", col: C.amber },
    { num: "05", title: "Fila de Artes & Retiradas / Entregas", desc: "Etapas de produção, baixa de saldos pendentes e recibo CMYK.", page: "06", col: C.purple },
    { num: "06", title: "Clientes, Produtos e Despesas", desc: "Cadastro completo, custo operacional, lucro real e gastos.", page: "07", col: C.teal },
    { num: "07", title: "Relatórios, Consultor 70/20/10 & Backup", desc: "Detector de riscos, notificações push/som e restauração.", page: "08", col: C.cyan },
    { num: "08", title: "Atalhos, Pop-ups Sonoros & Rotina Diária", desc: "Teclas rápidas, legenda de toasts neon e checklist da gráfica.", page: "09", col: C.emerald },
  ];

  let tocY = 176.5;
  for (const item of tocItems) {
    drawNeonCard(doc, M, tocY, CW, 11.2, C.borderMuted, C.card, 2.2, 0.3);
    setFill(doc, item.col);
    doc.roundedRect(M + 2.2, tocY + 2.1, 10, 7, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    setText(doc, C.bg);
    doc.text(item.num, M + 7.2, tocY + 6.6, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    setText(doc, C.white);
    doc.text(item.title, M + 15.5, tocY + 5.2);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.0);
    setText(doc, C.muted);
    doc.text(item.desc, M + 15.5, tocY + 9.2);

    setFill(doc, C.bgDeep);
    setStroke(doc, item.col);
    doc.setLineWidth(0.3);
    doc.roundedRect(M + CW - 18, tocY + 2.5, 15, 6.2, 1.6, 1.6, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    setText(doc, item.col);
    doc.text(`Pág. ${item.page}`, M + CW - 10.5, tocY + 6.5, { align: "center" });

    tocY += 12.8;
  }

  // =========================================================================
  // PÁGINA 2 — CAPÍTULO 1: STANDBY & PAINEL SUPERIOR
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 2, companyName, "Cap. 01 • Standby & Painel", C.cyan);
  let y = drawChapterHeader(
    doc,
    "01",
    "Tela de Standby & Painel Superior",
    "Inicie vendas com 1 tecla (Enter) e acompanhe clima, meta do dia e os indicadores financeiros ao vivo.",
    C.cyan,
    C.cyanDark
  );

  // Diagram 1: Standby Screen
  drawMockWindow(doc, M, y, CW, 62, "Tela de Descanso (Standby) — NEXVOLT ORA", C.cyan);
  // Top row inside mockup: Logo + Clock + Weather
  drawNeonCard(doc, M + 5, y + 10, 46, 16, C.purple, C.card, 2.2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  setText(doc, C.white);
  doc.text("LOGO DA GRÁFICA", M + 28, y + 16.5, { align: "center" });
  setText(doc, C.purple);
  doc.setFontSize(5.5);
  doc.text("Dinâmico • Aba Empresa", M + 28, y + 21.5, { align: "center" });

  drawNeonCard(doc, M + 56, y + 10, 68, 16, C.cyan, C.card, 2.2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  setText(doc, C.cyan);
  doc.text("09:42:18", M + 90, y + 18.2, { align: "center" });
  doc.setFontSize(5.4);
  setText(doc, C.muted);
  doc.text("TERÇA • 08 DE DEZEMBRO", M + 90, y + 22.8, { align: "center" });

  drawNeonCard(doc, M + 129, y + 10, 48, 16, C.amber, C.card, 2.2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  setText(doc, C.amber);
  doc.text("27°C  SOL", M + 153, y + 17.5, { align: "center" });
  doc.setFontSize(5.3);
  setText(doc, C.muted);
  doc.text("Clima em tempo real", M + 153, y + 22.2, { align: "center" });
  drawPin(doc, M + 175, y + 11, 2, C.amber);

  // 4 Quick Cards inside Standby
  const sbCards: Array<{ t: string; v: string; c: RGB }> = [
    { t: "CAIXA", v: "ABERTO", c: C.emerald },
    { t: "PENDENTES", v: "4 PEDIDOS", c: C.amber },
    { t: "ENTREGAS HOJE", v: "6 ITENS", c: C.cyan },
    { t: "ORÇAMENTOS", v: "3 SALVOS", c: C.purple },
  ];
  sbCards.forEach((sc, idx) => {
    const bx = M + 5 + idx * 44;
    drawNeonCard(doc, bx, y + 30, 40, 14, sc.c, C.card, 2, 0.35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.3);
    setText(doc, sc.c);
    doc.text(sc.t, bx + 20, y + 35.5, { align: "center" });
    doc.setFontSize(7.2);
    setText(doc, C.white);
    doc.text(sc.v, bx + 20, y + 40.8, { align: "center" });
  });
  drawPin(doc, M + 137, y + 30, 3, C.purple);

  // Meta bar + ENTER CTA
  drawNeonCard(doc, M + 5, y + 47.5, 96, 10, C.emerald, C.card, 2, 0.3);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  setText(doc, C.emerald);
  doc.text("META DO DIA: R$ 800,00  (78%)", M + 9, y + 51.6);
  setFill(doc, C.bg);
  doc.roundedRect(M + 9, y + 53.4, 88, 2.3, 1, 1, "F");
  setFill(doc, C.emerald);
  doc.roundedRect(M + 9, y + 53.4, 68, 2.3, 1, 1, "F");
  drawPin(doc, M + 99, y + 48, 4, C.emerald);

  setFill(doc, C.magenta);
  doc.roundedRect(M + 107, y + 47.5, 70, 10, 2.4, 2.4, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.9);
  setText(doc, C.white);
  doc.text("[ ENTER ]  INICIAR VENDAS", M + 142, y + 53.6, { align: "center" });
  drawPin(doc, M + 175, y + 48, 1, C.magenta);

  y += 67;

  // Diagram 2: Top Header Financial Bar
  drawMockWindow(doc, M, y, CW, 31, "Barra Superior — Indicadores Financeiros do Dia", C.purple);
  const hdrCards: Array<{ t: string; v: string; c: RGB }> = [
    { t: "RECEITAS HOJE", v: "R$ 1.240,00", c: C.emerald },
    { t: "DESPESAS HOJE", v: "R$ 210,00", c: C.rose },
    { t: "LUCRO HOJE", v: "R$ 1.030,00", c: C.cyan },
    { t: "META DO DIA", v: "100% BATIDA", c: C.purple },
  ];
  hdrCards.forEach((hc, idx) => {
    const bx = M + 5 + idx * 36.5;
    drawNeonCard(doc, bx, y + 10, 34, 15.5, hc.c, C.card, 2, 0.35);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.9);
    setText(doc, hc.c);
    doc.text(hc.t, bx + 3, y + 15.2);
    doc.setFontSize(6.9);
    setText(doc, C.white);
    doc.text(hc.v, bx + 3, y + 21.5);
  });
  // Utility icons (Sound / Fullscreen / Theme)
  drawNeonCard(doc, M + 151.5, y + 10, 25.5, 15.5, C.emerald, C.emeraldDark, 2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.emerald);
  doc.text("SOM ON/OFF", M + 164.2, y + 16.2, { align: "center" });
  setText(doc, C.white);
  doc.setFontSize(5.0);
  doc.text("TELA  •  TEMA", M + 164.2, y + 21.8, { align: "center" });
  drawPin(doc, M + 175, y + 10.5, 5, C.emerald);

  y += 37;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Acesso Instantâneo às Vendas (Tecla ENTER)",
        body: "Na tela de Standby, pressione a tecla ENTER ou clique em 'Iniciar Vendas' para entrar direto no PDV. A qualquer momento você pode voltar clicando no botão verde 'Tela de Descanso' no menu superior.",
        color: C.magenta,
      },
      {
        num: 2,
        title: "Relógio Digital & Clima em Tempo Real",
        body: "O cabeçalho da tela inicial exibe o logotipo cadastrado da sua gráfica, relógio digital sincronizado e previsão do tempo automática da sua cidade.",
        color: C.amber,
      },
      {
        num: 3,
        title: "4 Cards Rápidos: Caixa, Pendentes, Entregas e Orçamentos",
        body: "Clique em qualquer um dos 4 cartões para abrir diretamente a área desejada: verificar se o caixa está aberto, dar baixa em retiradas pendentes, ver entregas agendadas para hoje ou abrir os Orçamentos em m².",
        color: C.purple,
      },
      {
        num: 4,
        title: "Meta de Lucro Líquido do Dia",
        body: "A barra acompanha em tempo real quanto falta para bater a meta diária. Ao atingir 100%, o sistema dispara automaticamente o Modal Épico de Comemoração com troféu dourado, confetes e fanfarra.",
        color: C.emerald,
      },
      {
        num: 5,
        title: "Indicadores do Topo & Botão Rápido de Som",
        body: "Receitas, Despesas, Lucro e Meta do Dia atualizam a cada venda ou gasto lançado. No canto superior direito, clique no ícone de alto-falante para ativar ou silenciar os efeitos sonoros neste aparelho.",
        color: C.cyan,
      },
    ],
    C.cyan
  );

  drawTipBox(
    doc,
    M,
    y + 2,
    CW,
    "Dica de Segurança para Atendentes",
    "Se desejar ocultar os valores financeiros no balcão enquanto atende clientes, utilize o modo de permissões de Atendente na aba Usuários/Atendentes — áreas sensíveis ficam protegidas por senha do Administrador.",
    C.cyan,
    C.cyanDark
  );

  // =========================================================================
  // PÁGINA 3 — CAPÍTULO 2: ABERTURA E FECHAMENTO DE CAIXA
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 3, companyName, "Cap. 02 • Caixa", C.emerald);
  y = drawChapterHeader(
    doc,
    "02",
    "Abertura e Fechamento de Caixa",
    "Controle diário obrigatório para proteger movimentações, conferir formas de pagamento e fechar o turno.",
    C.emerald,
    C.emeraldDark
  );

  // Diagram: Cash Register Modal
  drawMockWindow(doc, M, y, CW, 76, "Gerenciamento de Caixa — Abertura, Turno & Fechamento", C.emerald);

  // Left side: Opening Box
  drawNeonCard(doc, M + 6, y + 11, 78, 59, C.emerald, C.card, 2.6, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  setText(doc, C.emerald);
  doc.text("ABERTURA DO DIA", M + 11, y + 18);
  setText(doc, C.muted);
  doc.setFontSize(5.5);
  doc.text("VALOR INICIAL / TROCO EM GAVETA", M + 11, y + 25);
  drawNeonCard(doc, M + 11, y + 27, 68, 10, C.cyan, C.bgDeep, 1.8, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  setText(doc, C.white);
  doc.text("R$ 150,00", M + 15, y + 33.8);
  drawPin(doc, M + 79, y + 27.5, 1, C.cyan);

  setText(doc, C.muted);
  doc.setFontSize(5.4);
  doc.text("OPERADOR: Administrador", M + 11, y + 43.5);
  doc.text("SINCRONIZAÇÃO: SuperDB (Todos os PCs)", M + 11, y + 48);

  setFill(doc, C.emerald);
  doc.roundedRect(M + 11, y + 53, 68, 11, 2.2, 2.2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  setText(doc, C.bg);
  doc.text("ABRIR CAIXA AGORA", M + 45, y + 59.8, { align: "center" });
  drawPin(doc, M + 79, y + 54, 2, C.emerald);

  // Right side: Closing & Summary
  drawNeonCard(doc, M + 90, y + 11, 86, 59, C.purple, C.card, 2.6, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  setText(doc, C.purple);
  doc.text("RESUMO DO TURNO & FECHAMENTO", M + 95, y + 18);

  const payRows: Array<{ l: string; v: string; c: RGB }> = [
    { l: "PIX Recebido", v: "R$ 680,00", c: C.emerald },
    { l: "Cartão (Créd / Déb)", v: "R$ 420,00", c: C.cyan },
    { l: "Dinheiro + Troco", v: "R$ 290,00", c: C.amber },
    { l: "Despesas / Saídas", v: "- R$ 110,00", c: C.rose },
  ];
  payRows.forEach((pr, i) => {
    const ry = y + 22 + i * 7.8;
    setFill(doc, C.bgDeep);
    doc.roundedRect(M + 95, ry, 76, 6.2, 1.4, 1.4, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.9);
    setText(doc, C.text);
    doc.text(pr.l, M + 98, ry + 4.1);
    doc.setFont("helvetica", "bold");
    setText(doc, pr.c);
    doc.text(pr.v, M + 168, ry + 4.1, { align: "right" });
  });
  drawPin(doc, M + 171, y + 23, 3, C.purple);

  setFill(doc, C.rose);
  doc.roundedRect(M + 95, y + 55.5, 48, 9.5, 2, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.3);
  setText(doc, C.white);
  doc.text("ENCERRAR / FECHAR CAIXA", M + 119, y + 61.3, { align: "center" });
  drawPin(doc, M + 143, y + 56, 4, C.rose);

  setFill(doc, C.cardAlt);
  setStroke(doc, C.cyan);
  doc.setLineWidth(0.3);
  doc.roundedRect(M + 146, y + 55.5, 25, 9.5, 2, 2, "FD");
  setText(doc, C.cyan);
  doc.setFontSize(5.6);
  doc.text("HISTÓRICO", M + 158.5, y + 61.2, { align: "center" });

  y += 84;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Informe o Valor Inicial (Troco da Gaveta)",
        body: "No início do expediente, clique no botão 'Caixa Fechado' no topo (ou na tela de bloqueio). Digite o valor físico em dinheiro disponível na gaveta para troco (pode ser R$ 0,00 se não houver).",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Clique em 'Abrir Caixa Agora' (Sincronização Multi-Terminal)",
        body: "Assim que você abre o caixa em um computador ou celular, todos os outros aparelhos da sua gráfica são liberados automaticamente em tempo real via SuperDB para registrar vendas e despesas.",
        color: C.emerald,
      },
      {
        num: 3,
        title: "Acompanhe as Entradas por Forma de Pagamento",
        body: "Durante o dia, clique em 'Caixa Aberto' para conferir o total exato recebido em PIX, Cartão e Dinheiro, além de eventuais sinais recebidos em retiradas e despesas lançadas no turno.",
        color: C.purple,
      },
      {
        num: 4,
        title: "Feche o Turno ao Final do Expediente",
        body: "Conte o dinheiro físico da gaveta, compare com o resumo na tela e clique em 'Encerrar / Fechar Caixa'. O relatório consolidado fica gravado no histórico de turnos para auditoria futura.",
        color: C.rose,
      },
    ],
    C.emerald
  );

  y += 4;
  drawTipBox(
    doc,
    M,
    y,
    CW,
    "Lembrete Automático de Fechamento & Backup",
    "Na aba Empresa você pode configurar o horário de encerramento da gráfica para receber um aviso sonoro automático lembrando de fechar o caixa e baixar o backup diário em arquivo .json.",
    C.emerald,
    C.emeraldDark
  );

  // =========================================================================
  // PÁGINA 4 — CAPÍTULO 3: NOVA VENDA & VENDAS RÁPIDAS
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 4, companyName, "Cap. 03 • Nova Venda", C.magenta);
  y = drawChapterHeader(
    doc,
    "03",
    "Nova Venda & Vendas Rápidas",
    "Lance serviços por m² ou unidade, use atalhos de balcão, registre sinal/entrada e entrega por motoboy.",
    C.magenta,
    C.magentaDark
  );

  // Diagram: SaleForm
  drawMockWindow(doc, M, y, CW, 82, "Tela Nova Venda (PDV) & Botões de Venda Rápida", C.magenta);

  // Quick Sales Strip
  drawNeonCard(doc, M + 5, y + 9.5, CW - 10, 15.5, C.amber, C.card, 2.2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.3);
  setText(doc, C.amber);
  doc.text("VENDAS RÁPIDAS (1 CLIQUE)", M + 9, y + 14);
  const qsBtns = ["XEROX P&B R$ 1,00", "IMP. COR R$ 2,50", "PLASTIF. R$ 5,00", "FOTO 3x4 R$ 15,00", "+ NOVO ATALHO"];
  qsBtns.forEach((lbl, i) => {
    const qx = M + 9 + i * 33;
    setFill(doc, i === 4 ? C.purpleDark : C.bgDeep);
    setStroke(doc, i === 4 ? C.purple : C.amber);
    doc.setLineWidth(0.28);
    doc.roundedRect(qx, y + 15.8, 30.8, 6.8, 1.4, 1.4, "FD");
    doc.setFontSize(4.7);
    setText(doc, C.white);
    doc.text(lbl, qx + 15.4, y + 20.1, { align: "center" });
  });
  drawPin(doc, M + 174, y + 10.5, 1, C.amber);

  // Main 2 columns inside SaleForm
  // Left: Client + Items
  drawNeonCard(doc, M + 5, y + 28, 108, 49, C.cyan, C.card, 2.4, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  setText(doc, C.cyan);
  doc.text("DADOS DO CLIENTE & ENTREGA", M + 9, y + 33.5);
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 9, y + 35.5, 58, 6.5, 1.2, 1.2, "F");
  doc.roundedRect(M + 69, y + 35.5, 40, 6.5, 1.2, 1.2, "F");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.2);
  setText(doc, C.muted);
  doc.text("Nome: Maria Silva (Buscar/Novo)", M + 11, y + 39.7);
  doc.text("WhatsApp: (11) 99999-0000", M + 71, y + 39.7);

  // Motoboy toggle pill
  setFill(doc, C.purpleDark);
  setStroke(doc, C.purple);
  doc.roundedRect(M + 9, y + 44, 48, 6, 1.4, 1.4, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.9);
  setText(doc, C.white);
  doc.text("[X] ENTREGA MOTOBOY  R$ 15,00", M + 33, y + 47.8, { align: "center" });
  setFill(doc, C.bgDeep);
  doc.roundedRect(M + 59, y + 44, 50, 6, 1.4, 1.4, "F");
  doc.setFont("helvetica", "normal");
  setText(doc, C.muted);
  doc.text("End.: Rua das Flores, 120 - Centro", M + 61, y + 47.8);
  drawPin(doc, M + 57, y + 44, 4, C.purple);

  // Items mini table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  setText(doc, C.white);
  doc.text("ITENS DO PEDIDO (DESCRIÇÃO / QTD / CUSTO / VENDA)", M + 9, y + 55);
  const sItems = [
    "Banner Lona 440g 1,50x1,00m (Ilhós)   |  Qtd 2  |  R$ 240,00",
    "Cartão de Visita 1000un Couchê 300g   |  Qtd 1  |  R$ 120,00",
  ];
  sItems.forEach((line, i) => {
    setFill(doc, C.bgDeep);
    doc.roundedRect(M + 9, y + 57.5 + i * 8, 100, 6.6, 1.2, 1.2, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.1);
    setText(doc, C.text);
    doc.text(line, M + 11.5, y + 61.7 + i * 8);
  });
  drawPin(doc, M + 109, y + 58, 2, C.cyan);

  // Right: Payment summary
  drawNeonCard(doc, M + 117, y + 28, 60, 49, C.emerald, C.card, 2.4, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.8);
  setText(doc, C.emerald);
  doc.text("RESUMO & PAGAMENTO", M + 121, y + 33.5);
  doc.setFontSize(10.5);
  setText(doc, C.white);
  doc.text("R$ 375,00", M + 121, y + 42);
  setText(doc, C.muted);
  doc.setFontSize(4.9);
  doc.text("Total c/ Motoboy • Lucro est. R$ 285,00", M + 121, y + 46);

  // Sinal + 50% button
  setFill(doc, C.amberDark);
  setStroke(doc, C.amber);
  doc.roundedRect(M + 121, y + 49, 36, 7, 1.4, 1.4, "FD");
  setText(doc, C.white);
  doc.setFontSize(5.1);
  doc.text("Sinal: R$ 187,50", M + 123.5, y + 53.5);
  setFill(doc, C.amber);
  doc.roundedRect(M + 159, y + 49, 14, 7, 1.4, 1.4, "F");
  doc.setFont("helvetica", "bold");
  setText(doc, C.bg);
  doc.text("50%", M + 166, y + 53.5, { align: "center" });
  drawPin(doc, M + 172, y + 49, 3, C.amber);

  // Save + PDF buttons
  setFill(doc, C.emerald);
  doc.roundedRect(M + 121, y + 59, 52, 7.2, 1.6, 1.6, "F");
  setText(doc, C.bg);
  doc.setFontSize(5.7);
  doc.text("FINALIZAR & SALVAR VENDA", M + 147, y + 63.6, { align: "center" });

  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 121, y + 68, 25, 6.2, 1.4, 1.4, "FD");
  setText(doc, C.cyan);
  doc.setFontSize(4.9);
  doc.text("RECIBO PDF", M + 133.5, y + 72, { align: "center" });

  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 148, y + 68, 25, 6.2, 1.4, 1.4, "FD");
  setText(doc, C.emerald);
  doc.text("WHATSAPP", M + 160.5, y + 72, { align: "center" });
  drawPin(doc, M + 173, y + 61, 5, C.emerald);

  y += 89;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Use os Botões de Venda Rápida para Serviços de Balcão",
        body: "Clique nos atalhos (xerox, impressão, plastificação, foto 3x4) para lançar itens instantaneamente sem digitar. O Administrador pode criar, editar ou excluir atalhos clicando em '+ Novo Atalho'.",
        color: C.amber,
      },
      {
        num: 2,
        title: "Adicione Itens Personalizados ou do Catálogo",
        body: "Selecione um produto cadastrado ou digite a descrição do serviço (ex: Banner 1,50x1,00m), quantidade, valor unitário e custo operacional para que o sistema calcule seu lucro líquido real automaticamente.",
        color: C.cyan,
      },
      {
        num: 3,
        title: "Registre Sinal / Entrada (com Botão Rápido 50%)",
        body: "Quando o cliente pagar parte do pedido na encomenda, digite o valor no campo 'Sinal / Entrada' ou clique em '50%'. O saldo restante vai automaticamente para a fila de Retiradas Pendentes.",
        color: C.amber,
      },
      {
        num: 4,
        title: "Configure Retirada na Loja ou Entrega com Motoboy",
        body: "Ative a opção 'Motoboy' para informar taxa de entrega e endereço (com busca automática por CEP). O PDF do recibo exibe automaticamente o selo colorido de ENTREGA e o bloco com o endereço completo.",
        color: C.purple,
      },
      {
        num: 5,
        title: "Finalize, Baixe o Recibo CMYK ou Envie no WhatsApp",
        body: "Ao salvar, um pop-up verde esmeralda exibe o valor da venda com som de caixa registradora. Gere o PDF em 2 vias (Via do Cliente + Via da Empresa) ou envie o resumo pelo WhatsApp com 1 clique.",
        color: C.emerald,
      },
    ],
    C.magenta
  );

  drawTipBox(
    doc,
    M,
    y + 1,
    CW,
    "Atalho de Calculadora Flutuante",
    "Precisa fazer uma conta rápida durante a venda? Pressione F2 ou Alt+C (ou clique no ícone flutuante da calculadora) em qualquer tela para abrir e arrastar a calculadora sem perder o que digitou.",
    C.magenta,
    C.magentaDark
  );

  // =========================================================================
  // PÁGINA 5 — CAPÍTULO 4: ORÇAMENTOS, MEDIDAS E LOUSA DE DESENHO
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 5, companyName, "Cap. 04 • Orçamentos & m²", C.amber);
  y = drawChapterHeader(
    doc,
    "04",
    "Orçamentos, Medidas e Lousa de Desenho",
    "Calcule m² com acabamentos, rabisque croquis em tela cheia no tablet e gere PDFs profissionais.",
    C.amber,
    C.amberDark
  );

  // Diagram: 3-column OrcamentoView
  drawMockWindow(doc, M, y, CW, 80, "Orçamentos & Medidas — 3 Divisórias com Modo Foco Individual", C.amber);

  // Col 1: Canvas / Lousa
  drawNeonCard(doc, M + 4.5, y + 10, 56, 65, C.cyan, C.card, 2.2, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.2);
  setText(doc, C.cyan);
  doc.text("1. LOUSA DE DESENHO", M + 7.5, y + 15);
  // Expand icon button
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 45.5, y + 11.8, 12.5, 4.5, 1, 1, "FD");
  doc.setFontSize(4.1);
  setText(doc, C.white);
  doc.text("[ ] EXP.", M + 51.7, y + 14.8, { align: "center" });
  drawPin(doc, M + 58, y + 12, 1, C.cyan);

  // Materials pills
  setFill(doc, C.amber);
  doc.roundedRect(M + 7.5, y + 18, 16, 5, 1.1, 1.1, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.2);
  doc.text("Banner", M + 15.5, y + 21.3, { align: "center" });
  setFill(doc, C.bgDeep);
  setStroke(doc, C.borderMuted);
  doc.roundedRect(M + 25, y + 18, 16, 5, 1.1, 1.1, "FD");
  setText(doc, C.text);
  doc.text("Adesivo", M + 33, y + 21.3, { align: "center" });
  doc.roundedRect(M + 42.5, y + 18, 15, 5, 1.1, 1.1, "FD");
  doc.text("Lona", M + 50, y + 21.3, { align: "center" });

  // Drawing canvas grid inside col 1
  setFill(doc, C.bgDeep);
  setStroke(doc, C.purple);
  doc.setLineWidth(0.35);
  doc.roundedRect(M + 7.5, y + 25.5, 50, 41, 1.6, 1.6, "FD");
  setStroke(doc, [22, 34, 58]);
  doc.setLineWidth(0.15);
  for (let gx = M + 12.5; gx < M + 57; gx += 6) doc.line(gx, y + 26, gx, y + 66);
  for (let gy = y + 30.5; gy < y + 66; gy += 6) doc.line(M + 8, gy, M + 57, gy);
  // Sample vector sketch of a sign/banner
  setStroke(doc, C.amber);
  doc.setLineWidth(0.6);
  doc.rect(M + 16, y + 36, 33, 18, "S");
  doc.setFontSize(4.6);
  setText(doc, C.cyan);
  doc.text("2,50 m", M + 32.5, y + 34.5, { align: "center" });
  doc.text("1,20 m", M + 50.5, y + 46);
  setText(doc, C.white);
  doc.text("FACHADA LOJA", M + 32.5, y + 46, { align: "center" });
  doc.setFontSize(4.2);
  setText(doc, C.muted);
  doc.text("Touch & Mouse • Texto 'T'", M + 32.5, y + 71.2, { align: "center" });

  // Col 2: Medidas & Acabamentos
  drawNeonCard(doc, M + 63, y + 10, 56, 65, C.purple, C.card, 2.2, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.2);
  setText(doc, C.purple);
  doc.text("2. MEDIDAS & ACAB.", M + 66, y + 15);
  const flds = [
    { l: "Largura", v: "2,50 m", x: M + 66, yy: y + 19 },
    { l: "Altura", v: "1,20 m", x: M + 92, yy: y + 19 },
    { l: "Valor m²", v: "R$ 80,00", x: M + 66, yy: y + 30 },
    { l: "Qtd", v: "1 un", x: M + 92, yy: y + 30 },
  ];
  flds.forEach((f) => {
    doc.setFontSize(4.2);
    setText(doc, C.muted);
    doc.text(f.l, f.x, f.yy);
    setFill(doc, C.bgDeep);
    setStroke(doc, C.borderMuted);
    doc.roundedRect(f.x, f.yy + 1.2, 23.5, 6.2, 1.1, 1.1, "FD");
    doc.setFontSize(5.4);
    setText(doc, C.white);
    doc.text(f.v, f.x + 2, f.yy + 5.2);
  });
  // Ilhós / Estrutura toggles
  setFill(doc, C.amber);
  doc.roundedRect(M + 66, y + 40.5, 23.5, 5.2, 1.1, 1.1, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.4);
  doc.text("Ilhós: SIM", M + 77.7, y + 44, { align: "center" });
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 92, y + 40.5, 23.5, 5.2, 1.1, 1.1, "FD");
  setText(doc, C.cyan);
  doc.text("Estrutura: NÃO", M + 103.7, y + 44, { align: "center" });

  // Preview price
  drawNeonCard(doc, M + 66, y + 48.5, 49.5, 13, C.purple, C.purpleDark, 1.8, 0.35);
  doc.setFontSize(4.3);
  setText(doc, C.text);
  doc.text("ÁREA: 3,00 m² • PREVISÃO", M + 90.7, y + 53, { align: "center" });
  doc.setFontSize(9.2);
  setText(doc, C.amber);
  doc.text("R$ 240,00", M + 90.7, y + 59.5, { align: "center" });

  setFill(doc, C.amber);
  doc.roundedRect(M + 66, y + 64, 49.5, 7.5, 1.6, 1.6, "F");
  doc.setFontSize(5.1);
  setText(doc, C.bg);
  doc.text("+ ADICIONAR AO ORÇAMENTO", M + 90.7, y + 68.7, { align: "center" });
  drawPin(doc, M + 115.5, y + 64.5, 2, C.amber);

  // Col 3: Itens & Pagamento
  drawNeonCard(doc, M + 121.5, y + 10, 56, 65, C.emerald, C.card, 2.2, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.2);
  setText(doc, C.emerald);
  doc.text("3. ITENS & RESUMO", M + 124.5, y + 15);

  setFill(doc, C.purpleDark);
  setStroke(doc, C.magenta);
  doc.roundedRect(M + 124.5, y + 18.5, 50, 8.5, 1.5, 1.5, "FD");
  doc.setFontSize(4.2);
  setText(doc, C.text);
  doc.text("TOTAL DO ORÇAMENTO", M + 127, y + 22);
  doc.setFontSize(6.8);
  setText(doc, C.white);
  doc.text("R$ 449,60", M + 172, y + 24.8, { align: "right" });

  // 1st: Cartão
  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(M + 124.5, y + 29.5, 50, 9.5, 1.4, 1.4, "FD");
  doc.setFontSize(4.2);
  setText(doc, C.cyan);
  doc.text("1º CARTÃO (PARCELADO)", M + 127, y + 33.2);
  setText(doc, C.white);
  doc.setFontSize(5.0);
  doc.text("3x R$ 166,67 (Tot. 500,00)", M + 127, y + 37.2);
  drawPin(doc, M + 174, y + 30.5, 3, C.cyan);

  // Sinal box
  setFill(doc, C.amberDark);
  setStroke(doc, C.amber);
  doc.roundedRect(M + 124.5, y + 41, 50, 7.5, 1.4, 1.4, "FD");
  doc.setFontSize(4.3);
  setText(doc, C.amber);
  doc.text("Sinal: R$ 160,00 • Resta: 289,60", M + 127, y + 45.8);

  // 2nd: PIX full total
  setFill(doc, C.emeraldDark);
  setStroke(doc, C.emerald);
  doc.roundedRect(M + 124.5, y + 50.5, 50, 8.2, 1.4, 1.4, "FD");
  doc.setFontSize(4.0);
  setText(doc, C.emerald);
  doc.text("2º COM DESCONTO NO PIX:", M + 127, y + 54);
  doc.setFontSize(6.2);
  setText(doc, C.white);
  doc.text("R$ 449,60 (Valor Cheio)", M + 127, y + 57.5);
  drawPin(doc, M + 174, y + 51.5, 4, C.emerald);

  // Bottom action buttons
  setFill(doc, C.amber);
  doc.roundedRect(M + 124.5, y + 61.5, 15.5, 9, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.0);
  doc.text("GUARDAR", M + 132.2, y + 67, { align: "center" });

  setFill(doc, C.purple);
  doc.roundedRect(M + 141.8, y + 61.5, 15.5, 9, 1.4, 1.4, "F");
  setText(doc, C.white);
  doc.text("BAIXAR PDF", M + 149.5, y + 67, { align: "center" });

  setFill(doc, C.emerald);
  doc.roundedRect(M + 159, y + 61.5, 15.5, 9, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.text("P/ VENDA", M + 166.7, y + 67, { align: "center" });
  drawPin(doc, M + 150, y + 71, 5, C.purple);

  y += 87;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Modo Foco / Tela Cheia no Tablet (Botão Expandir)",
        body: "Cada uma das 3 divisórias possui um botão 'Expandir' no canto superior direito. No tablet, expanda a Lousa para desenhar em 100% da tela com o dedo ou caneta sem perder seu rascunho. Pressione ESC ou 'Restaurar' para voltar às 3 colunas.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Cálculo Automático de m² & Acabamentos",
        body: "Escolha o material (ou cadastre novos materiais na nuvem), preencha Largura × Altura, marque Ilhós ou Estrutura e clique em '+ Adicionar ao Orçamento'. Você também pode incluir itens avulsos.",
        color: C.amber,
      },
      {
        num: 3,
        title: "Valor no Cartão Independente (Sem Subtrair o Sinal)",
        body: "O campo 'VALOR P/ CARTÃO (R$)' divide exatamente o valor digitado de 1x a 12x, sem subtrair o sinal. Se ficar vazio ou R$ 0,00, a linha de cartão é ocultada automaticamente na tela e no PDF.",
        color: C.cyan,
      },
      {
        num: 4,
        title: "Desconto no PIX Sempre com o Valor Total",
        body: "A ordem comercial destaca primeiro o parcelamento no cartão e logo abaixo a linha verde 'Com Desconto no PIX ou Dinheiro' exibindo sempre o valor cheio do orçamento (sinal e saldo restante ficam no quadro amarelo separado).",
        color: C.emerald,
      },
      {
        num: 5,
        title: "Guardar, Baixar PDF Real ou Enviar para Venda",
        body: "Clique em 'Guardar Orçamento' para salvar na nuvem com nome e telefone do cliente, 'Baixar PDF' para download imediato do arquivo .pdf no celular/PC, ou 'Enviar para Venda' quando o cliente aprovar.",
        color: C.purple,
      },
    ],
    C.amber
  );

  // =========================================================================
  // PÁGINA 6 — CAPÍTULO 5: FILA DE ARTES & RETIRADAS / ENTREGAS
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 6, companyName, "Cap. 05 • Artes & Retiradas", C.purple);
  y = drawChapterHeader(
    doc,
    "05",
    "Fila de Artes & Retiradas / Entregas",
    "Acompanhe cada arte da criação até a aprovação, dê baixa em saldos pendentes e emita recibos.",
    C.purple,
    C.purpleDark
  );

  // Left Diagram: Fila de Artes
  drawMockWindow(doc, M, y, 88, 74, "Fila de Artes & Produção", C.rose);
  const stages: Array<{ s: string; cli: string; col: RGB }> = [
    { s: "PENDENTE", cli: "João • Banner Promoção", col: C.rose },
    { s: "ARTE ENVIADA", cli: "Padaria Sol • Cardápio", col: C.amber },
    { s: "APROVADA", cli: "Clínica Vida • Adesivo", col: C.cyan },
    { s: "FINALIZADA", cli: "Studio K • Cartões", col: C.emerald },
  ];
  stages.forEach((st, i) => {
    const sy = y + 11 + i * 14.5;
    drawNeonCard(doc, M + 4.5, sy, 79, 11.8, st.col, C.card, 1.8, 0.35);
    setFill(doc, st.col);
    doc.roundedRect(M + 6.8, sy + 2.8, 22, 6, 1.2, 1.2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.4);
    setText(doc, C.bg);
    doc.text(st.s, M + 17.8, sy + 6.7, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.5);
    setText(doc, C.white);
    doc.text(st.cli, M + 31.5, sy + 5.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(4.4);
    setText(doc, C.muted);
    doc.text("Avançar etapa  •  Enviar ao PDV", M + 31.5, sy + 9.6);
  });
  drawPin(doc, M + 83, y + 12, 1, C.rose);
  drawPin(doc, M + 83, y + 41, 2, C.cyan);

  // Right Diagram: Retiradas & Pendências
  const rx = M + 94;
  drawMockWindow(doc, rx, y, 88, 74, "Retiradas & Saldos a Receber", C.amber);
  drawNeonCard(doc, rx + 4.5, y + 11, 79, 32, C.amber, C.card, 2, 0.4);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  setText(doc, C.white);
  doc.text("PEDIDO #00984 — MARIA SILVA", rx + 8, y + 17);
  setText(doc, C.muted);
  doc.setFontSize(4.9);
  doc.text("Total: R$ 360,00  |  Sinal Pago: R$ 180,00", rx + 8, y + 22);
  setText(doc, C.amber);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("SALDO PENDENTE: R$ 180,00", rx + 8, y + 28.5);

  setFill(doc, C.emerald);
  doc.roundedRect(rx + 8, y + 32.5, 42, 7.2, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.9);
  doc.text("DAR BAIXA & ENTREGAR", rx + 29, y + 37, { align: "center" });

  setFill(doc, C.cyanDark);
  setStroke(doc, C.cyan);
  doc.roundedRect(rx + 52, y + 32.5, 28, 7.2, 1.4, 1.4, "FD");
  setText(doc, C.cyan);
  doc.text("RECIBO PDF", rx + 66, y + 37, { align: "center" });
  drawPin(doc, rx + 48, y + 33, 3, C.emerald);
  drawPin(doc, rx + 79, y + 33, 4, C.cyan);

  // Second card: CMYK Receipt mini preview
  drawNeonCard(doc, rx + 4.5, y + 46, 79, 23, C.cyan, C.cardAlt, 2, 0.35);
  // CMYK top bar inside mini receipt
  const cs = 75 / 4;
  setFill(doc, C.cyan); doc.rect(rx + 6.5, y + 48, cs, 2, "F");
  setFill(doc, C.magenta); doc.rect(rx + 6.5 + cs, y + 48, cs, 2, "F");
  setFill(doc, C.amber); doc.rect(rx + 6.5 + cs * 2, y + 48, cs, 2, "F");
  setFill(doc, C.purple); doc.rect(rx + 6.5 + cs * 3, y + 48, cs, 2, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  setText(doc, C.white);
  doc.text("RECIBO CMYK EM 2 VIAS (A4)", rx + 8, y + 55.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.7);
  setText(doc, C.text);
  doc.text("• Selo RETIRADA NA LOJA ou ENTREGA", rx + 8, y + 60);
  doc.text("• Via do Cliente + Via da Empresa atualizadas", rx + 8, y + 64.5);

  y += 82;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Cadastre Artes e Programe Horário de Aviso",
        body: "Abra o botão 'Fila de Artes' na barra inferior do topo. Informe cliente, serviço, observação e horário de alarme. O contador vermelho pulsante mostra quantas artes aguardam ação.",
        color: C.rose,
      },
      {
        num: 2,
        title: "Avance Etapas e Envie Direto ao PDV",
        body: "Clique para alterar o status entre Pendente, Arte Enviada, Aprovada e Finalizada (cada troca toca um acorde agradável e exibe um pop-up violeta). Quando aprovada, clique em 'Enviar ao PDV' para abrir a venda preenchida.",
        color: C.cyan,
      },
      {
        num: 3,
        title: "Dê Baixa Parcial ou Total em 'Retiradas'",
        body: "No botão 'Retiradas', digite o valor pago na hora (ou mantenha o saldo completo), escolha a forma de pagamento (PIX, Cartão ou Dinheiro) e confirme. A baixa entra automaticamente no caixa de hoje!",
        color: C.emerald,
      },
      {
        num: 4,
        title: "Emita o Recibo Atualizado ou Reagende Entregas",
        body: "Após a baixa, baixe o Recibo de Venda atualizado em PDF (padrão CMYK moderno com 2 vias e endereço de entrega) ou compartilhe a confirmação pelo WhatsApp do cliente.",
        color: C.amber,
      },
    ],
    C.purple
  );

  drawTipBox(
    doc,
    M,
    y + 2,
    CW,
    "Materiais de Hoje",
    "Use o botão 'Materiais de Hoje' no cabeçalho para visualizar todos os pedidos com entrega agendada para a data atual, evitando atrasos na produção e nas rotas de motoboy.",
    C.purple,
    C.purpleDark
  );

  // =========================================================================
  // PÁGINA 7 — CAPÍTULO 6: CLIENTES, PRODUTOS E DESPESAS
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 7, companyName, "Cap. 06 • Cadastros & Gastos", C.teal);
  y = drawChapterHeader(
    doc,
    "06",
    "Clientes, Produtos e Despesas",
    "Mantenha a base organizada, defina custos para lucro real exato e registre todas as saídas.",
    C.teal,
    C.tealDark
  );

  // Triple miniature cards
  const colW = (CW - 8) / 3;

  // Card A: Clientes
  drawMockWindow(doc, M, y, colW, 66, "Clientes", C.cyan);
  drawNeonCard(doc, M + 4, y + 10.5, colW - 8, 9, C.borderMuted, C.card, 1.4, 0.25);
  doc.setFontSize(4.7);
  setText(doc, C.muted);
  doc.text("Buscar nome, telefone ou CPF...", M + 7, y + 16);
  ["Maria Silva • 12 pedidos", "Gráfica Parceira • 8 ped.", "Carlos Auto • 5 pedidos"].forEach((c, i) => {
    drawNeonCard(doc, M + 4, y + 22 + i * 11, colW - 8, 9, C.cyan, C.cardAlt, 1.4, 0.25);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.8);
    setText(doc, C.white);
    doc.text(c, M + 7, y + 27.5 + i * 11);
  });
  setFill(doc, C.cyan);
  doc.roundedRect(M + 4, y + 56, colW - 8, 6.5, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.7);
  doc.text("+ NOVO CLIENTE", M + colW / 2, y + 60.2, { align: "center" });
  drawPin(doc, M + colW - 4, y + 11, 1, C.cyan);

  // Card B: Produtos
  const bx2 = M + colW + 4;
  drawMockWindow(doc, bx2, y, colW, 66, "Catálogo Produtos", C.emerald);
  const pDemo = [
    { n: "Banner 440g m²", c: "Custo R$ 22", v: "Venda R$ 80", l: "+R$ 58" },
    { n: "Cartão 1000un", c: "Custo R$ 38", v: "Venda R$ 120", l: "+R$ 82" },
    { n: "Adesivo Vinil m²", c: "Custo R$ 18", v: "Venda R$ 65", l: "+R$ 47" },
  ];
  pDemo.forEach((p, i) => {
    const py = y + 11 + i * 14;
    drawNeonCard(doc, bx2 + 4, py, colW - 8, 12, C.emerald, C.cardAlt, 1.5, 0.3);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.0);
    setText(doc, C.white);
    doc.text(p.n, bx2 + 6.5, py + 4.8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(4.2);
    setText(doc, C.muted);
    doc.text(`${p.c}  •  ${p.v}`, bx2 + 6.5, py + 9.4);
    doc.setFont("helvetica", "bold");
    setText(doc, C.emerald);
    doc.text(p.l, bx2 + colW - 6.5, py + 5.5, { align: "right" });
  });
  setFill(doc, C.emerald);
  doc.roundedRect(bx2 + 4, y + 55.5, colW - 8, 6.8, 1.4, 1.4, "F");
  setText(doc, C.bg);
  doc.setFontSize(4.5);
  doc.text("IMPORTAR NOTA POR FOTO", bx2 + colW / 2, y + 60, { align: "center" });
  drawPin(doc, bx2 + colW - 4, y + 11, 2, C.emerald);

  // Card C: Despesas
  const bx3 = M + (colW + 4) * 2;
  drawMockWindow(doc, bx3, y, colW, 66, "Despesas & Saídas", C.rose);
  const eDemo = [
    { n: "Bobina Lona 440g", v: "- R$ 320,00" },
    { n: "Tinta Eco-Solvente", v: "- R$ 185,00" },
    { n: "Energia / Internet", v: "- R$ 240,00" },
  ];
  eDemo.forEach((e, i) => {
    const ey = y + 11 + i * 12;
    drawNeonCard(doc, bx3 + 4, ey, colW - 8, 9.8, C.rose, C.cardAlt, 1.5, 0.3);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(4.5);
    setText(doc, C.text);
    doc.text(e.n, bx3 + 6.5, ey + 6);
    doc.setFont("helvetica", "bold");
    setText(doc, C.rose);
    doc.text(e.v, bx3 + colW - 6.5, ey + 6, { align: "right" });
  });
  drawNeonCard(doc, bx3 + 4, y + 48, colW - 8, 14, C.amber, C.amberDark, 1.5, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(4.5);
  setText(doc, C.amber);
  doc.text("SOMA COM CUSTO DOS PEDIDOS", bx3 + colW / 2, y + 53.5, { align: "center" });
  setText(doc, C.white);
  doc.setFontSize(4.3);
  doc.text("= Gasto Total Real do Mês", bx3 + colW / 2, y + 58.2, { align: "center" });
  drawPin(doc, bx3 + colW - 4, y + 11, 3, C.rose);

  y += 74;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Cadastro e Histórico de Clientes",
        body: "Na aba Clientes, cadastre nome, WhatsApp, CPF/CNPJ e endereço completo. Clique em qualquer cliente para ver todo o histórico de compras, baixar 2ª via de recibos, dar baixa em saldos ou iniciar um novo pedido já preenchido.",
        color: C.cyan,
      },
      {
        num: 2,
        title: "Produtos com Custo Operacional & Margem Real",
        body: "Na aba Produtos, informe o Preço de Custo (insumo/terceirização) e o Preço de Venda. O sistema calcula a margem automaticamente, controla estoque mínimo e ainda permite importar itens a partir da foto de uma nota/cupom.",
        color: C.emerald,
      },
      {
        num: 3,
        title: "Lançamento de Despesas & Contas Fixas",
        body: "Na aba Despesas, registre gastos avulsos (tintas, bobinas, manutenção, combustível). Na aba 'Gastos & Meta', planeje contas fixas mensais (aluguel, energia, salários) para acompanhar a meta ideal de lucratividade.",
        color: C.rose,
      },
      {
        num: 4,
        title: "Fórmula do Lucro Líquido Real no Sistema",
        body: "Lucro Líquido = Entradas Recebidas - (Custo Operacional dos Pedidos + Despesas Avulsas). Manter custos e despesas sempre preenchidos garante relatórios 100% confiáveis no Consultor Financeiro.",
        color: C.amber,
      },
    ],
    C.teal
  );

  drawTipBox(
    doc,
    M,
    y + 3,
    CW,
    "Busca Rápida de Cliente em Qualquer Tela",
    "Use o botão azul 'Buscar Cliente & Pedidos' no topo do sistema para localizar rapidamente uma notinha pelo nome ou telefone do cliente, conferir saldos pendentes e dar baixa sem sair da tela atual.",
    C.teal,
    C.tealDark
  );

  // =========================================================================
  // PÁGINA 8 — CAPÍTULO 7: RELATÓRIOS, CONSULTOR 70/20/10, NOTIFICAÇÕES & BACKUP
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 8, companyName, "Cap. 07 • Consultor & Backup", C.cyan);
  y = drawChapterHeader(
    doc,
    "07",
    "Relatórios, Consultor 70/20/10 & Backup",
    "Detecte riscos financeiros automaticamente, ative alertas no celular e proteja seus dados.",
    C.cyan,
    C.cyanDark
  );

  // Diagram: Financial Consultant 70/20/10
  drawMockWindow(doc, M, y, CW, 76, "Consultor Financeiro & Detector de Riscos (Aba Relatórios)", C.purple);

  // Period filter pills
  const periods = ["Este Mês", "Mês Passado", "Últimos 3 Meses", "Ano Todo", "ANALISAR SAÚDE"];
  periods.forEach((p, i) => {
    const px = M + 6 + i * 34;
    setFill(doc, i === 4 ? C.purple : i === 0 ? C.cyanDark : C.card);
    setStroke(doc, i === 4 ? C.magenta : C.cyan);
    doc.setLineWidth(0.28);
    doc.roundedRect(px, y + 10, 31.5, 6.2, 1.4, 1.4, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.7);
    setText(doc, C.white);
    doc.text(p, px + 15.7, y + 14.1, { align: "center" });
  });
  drawPin(doc, M + 173, y + 10.5, 1, C.magenta);

  // 70 / 20 / 10 bar
  drawNeonCard(doc, M + 6, y + 19.5, CW - 12, 22, C.cyan, C.card, 2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.7);
  setText(doc, C.white);
  doc.text("DIVISÃO IDEAL DA GRÁFICA (REGRA 70% / 20% / 10%)", M + 10, y + 25);

  const barW = CW - 20;
  setFill(doc, C.emerald);
  doc.roundedRect(M + 10, y + 28, barW * 0.7, 7, 1.2, 1.2, "F");
  setFill(doc, C.rose);
  doc.rect(M + 10 + barW * 0.7, y + 28, barW * 0.2, 7, "F");
  setFill(doc, C.amber);
  doc.roundedRect(M + 10 + barW * 0.9, y + 28, barW * 0.1, 7, 1.2, 1.2, "F");

  doc.setFontSize(5.0);
  setText(doc, C.bg);
  doc.text("70% LUCRO LÍQUIDO", M + 10 + barW * 0.35, y + 32.6, { align: "center" });
  setText(doc, C.white);
  doc.text("20% GASTOS", M + 10 + barW * 0.8, y + 32.6, { align: "center" });
  setText(doc, C.bg);
  doc.text("10%", M + 10 + barW * 0.95, y + 32.6, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.5);
  setText(doc, C.muted);
  doc.text("Lucro Real  •  Custo + Despesas (teto 20%)  •  Margem de Segurança / Reserva (10%)", M + 10, y + 39);
  drawPin(doc, M + 170, y + 21, 2, C.emerald);

  // Two lower mini boxes: Risks + Backup/Notifications
  drawNeonCard(doc, M + 6, y + 44.5, 82, 26, C.rose, C.roseDark, 2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.rose);
  doc.text("!  DETECTOR DE RISCOS AUTOMÁTICO", M + 10, y + 50);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.7);
  setText(doc, C.white);
  doc.text("• Estouro de gastos acima de 20% do faturamento", M + 10, y + 55.2);
  doc.text("• Queda de lucro comparada ao mês anterior", M + 10, y + 59.8);
  doc.text("• Dinheiro parado em retiradas pendentes", M + 10, y + 64.4);
  drawPin(doc, M + 86, y + 46, 3, C.rose);

  drawNeonCard(doc, M + 93, y + 44.5, 83, 26, C.emerald, C.cardAlt, 2, 0.35);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.4);
  setText(doc, C.emerald);
  doc.text("NOTIFICAÇÕES & BACKUP (ABA EMPRESA)", M + 97, y + 50);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.7);
  setText(doc, C.text);
  doc.text("• Push no celular / PC + Lembretes na nuvem", M + 97, y + 55.2);
  doc.text("• Backup completo .JSON com 1 clique", M + 97, y + 59.8);
  doc.text("• Cópia diária automática + Restauração segura", M + 97, y + 64.4);
  drawPin(doc, M + 174, y + 46, 4, C.emerald);

  y += 83;

  y = drawStepsList(
    doc,
    M,
    y,
    CW,
    [
      {
        num: 1,
        title: "Escolha o Período e Execute a Varredura Inteligente",
        body: "Na aba Relatórios, abra o Consultor Financeiro & Detector de Riscos. Selecione datas personalizadas ou use os atalhos ('Este Mês', 'Mês Passado', '3 Meses', 'Ano Todo') e clique em 'Analisar Saúde Financeira'.",
        color: C.magenta,
      },
      {
        num: 2,
        title: "Compare sua Gráfica com a Meta 70% / 20% / 10%",
        body: "As barras animadas mostram se o seu lucro está acima de 70%, se os gastos (operacionais + despesas avulsas) estão controlados até 20% e qual é o comparativo percentual frente ao período anterior.",
        color: C.emerald,
      },
      {
        num: 3,
        title: "Alertas Sonoros & Recomendações de Risco",
        body: "Sempre que os gastos ultrapassarem 20% ou houver queda brusca de vendas, o detector toca um alerta sonoro distinto e lista ações práticas para corrigir margem, cobrar saldos pendentes ou reduzir custos.",
        color: C.rose,
      },
      {
        num: 4,
        title: "Notificações Push, Lembretes & Backup Seguro",
        body: "Na aba Empresa, ative as notificações do aparelho para receber lembretes e avisos mesmo com a tela minimizada. Faça backups periódicos em .json (local ou na nuvem SuperDB) e restaure quando precisar.",
        color: C.cyan,
      },
    ],
    C.cyan
  );

  drawTipBox(
    doc,
    M,
    y + 2,
    CW,
    "Boas Práticas de Backup",
    "Ative o 'Backup Diário Automático' na aba Empresa e guarde uma cópia mensal do arquivo .json no Google Drive ou pen drive. A restauração recupera vendas, clientes, produtos, despesas e dados da empresa.",
    C.amber,
    C.amberDark
  );

  // =========================================================================
  // PÁGINA 9 — GUIA RÁPIDO: ATALHOS, POP-UPS SONOROS & ROTINA DIÁRIA
  // =========================================================================
  doc.addPage();
  paintDarkPageBase(doc, 9, companyName, "Guia Rápido & Atalhos", C.emerald);
  y = drawChapterHeader(
    doc,
    "08",
    "Atalhos, Pop-ups Sonoros & Rotina Diária",
    "Referência rápida para operar a gráfica com velocidade máxima no dia a dia.",
    C.emerald,
    C.emeraldDark
  );

  // Shortcuts Table
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  setText(doc, C.white);
  doc.text("ATALHOS DE TECLADO & CONTROLES RÁPIDOS", M, y + 3);
  y += 6;

  const shortcuts: Array<{ key: string; desc: string; col: RGB }> = [
    { key: "ENTER", desc: "Na tela de Standby, entra imediatamente na tela de Nova Venda.", col: C.magenta },
    { key: "F2  ou  ALT + C", desc: "Abre ou fecha a Calculadora Flutuante arrastável em qualquer tela.", col: C.cyan },
    { key: "ESC", desc: "Sai do Modo Foco / Tela Cheia da lousa ou fecha janelas abertas.", col: C.amber },
    { key: "ÍCONE DE SOM", desc: "No canto superior direito, ativa ou silencia os efeitos sonoros do aparelho.", col: C.emerald },
    { key: "BOTÃO 50%", desc: "Calcula e preenche automaticamente metade do valor como Sinal / Entrada.", col: C.purple },
  ];
  shortcuts.forEach((sc) => {
    drawNeonCard(doc, M, y, CW, 10.5, C.borderMuted, C.card, 2, 0.28);
    setFill(doc, C.bgDeep);
    setStroke(doc, sc.col);
    doc.setLineWidth(0.35);
    doc.roundedRect(M + 3, y + 2, 36, 6.5, 1.4, 1.4, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    setText(doc, sc.col);
    doc.text(sc.key, M + 21, y + 6.3, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.0);
    setText(doc, C.text);
    doc.text(sc.desc, M + 44, y + 6.4);
    y += 12.2;
  });

  // Toast & Sound Legend
  y += 4;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  setText(doc, C.white);
  doc.text("LEGENDA DOS POP-UPS ANIMADOS & EFEITOS SONOROS", M, y + 2);
  y += 5.5;

  const toastLegend: Array<{ title: string; sound: string; when: string; col: RGB }> = [
    { title: "VERDE ESMERALDA", sound: "Caixa registradora / moeda", when: "Venda salva ou baixa recebida (com destaque de R$).", col: C.emerald },
    { title: "AZUL CIANO", sound: "Duplo bipe suave", when: "Orçamento salvo/copiado ou PDF gerado e baixado.", col: C.cyan },
    { title: "VERDE-ÁGUA (TEAL)", sound: "Tom limpo positivo", when: "Cliente, produto, material, lembrete ou empresa salvo.", col: C.teal },
    { title: "ROXO / VIOLETA", sound: "Acorde curto agradável", when: "Status atualizado na Fila de Artes, entrega ou lembrete.", col: C.purple },
    { title: "ÂMBAR / LARANJA", sound: "Som curto de remoção", when: "Registro excluído com segurança do banco de dados.", col: C.amber },
    { title: "VERMELHO (SHAKE)", sound: "Som grave de atenção", when: "Campo obrigatório faltando, caixa fechado ou alerta.", col: C.rose },
  ];

  const halfW = (CW - 5) / 2;
  toastLegend.forEach((tl, idx) => {
    const colIdx = idx % 2;
    const rowIdx = Math.floor(idx / 2);
    const tx = M + colIdx * (halfW + 5);
    const ty = y + rowIdx * 20;
    drawNeonCard(doc, tx, ty, halfW, 17.5, tl.col, C.card, 2.2, 0.4);
    setFill(doc, tl.col);
    doc.roundedRect(tx + 2.5, ty + 3, 1.8, 11.5, 0.8, 0.8, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.9);
    setText(doc, tl.col);
    doc.text(tl.title, tx + 7, ty + 6.2);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.1);
    setText(doc, C.white);
    doc.text(`Som: ${tl.sound}`, tx + 7, ty + 10.4);
    setText(doc, C.muted);
    doc.text(tl.when, tx + 7, ty + 14.3);
  });

  y += 66;

  // Daily Routine Checklist
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  setText(doc, C.white);
  doc.text("CHECKLIST DE ROTINA DIÁRIA RECOMENDADA", M, y + 2);
  y += 5.5;

  const routine: Array<{ phase: string; items: string[]; col: RGB }> = [
    {
      phase: "MANHÃ (INÍCIO)",
      items: ["[ ] Abrir o Caixa com o troco", "[ ] Conferir Materiais de Hoje", "[ ] Revisar Fila de Artes"],
      col: C.cyan,
    },
    {
      phase: "DURANTE O DIA",
      items: ["[ ] Lançar vendas e custos", "[ ] Registrar sinais e baixas", "[ ] Anotar despesas na hora"],
      col: C.purple,
    },
    {
      phase: "FIM DO EXPEDIENTE",
      items: ["[ ] Conferir PIX/Cartão/Dinheiro", "[ ] Fechar o Caixa do turno", "[ ] Garantir backup do dia"],
      col: C.emerald,
    },
  ];
  routine.forEach((r, i) => {
    const rxCard = M + i * (colW + 4);
    drawNeonCard(doc, rxCard, y, colW, 31, r.col, C.cardAlt, 2.4, 0.4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.8);
    setText(doc, r.col);
    doc.text(r.phase, rxCard + 5, y + 7);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    setText(doc, C.text);
    r.items.forEach((it, j) => {
      doc.text(it, rxCard + 5, y + 13.8 + j * 5.6);
    });
  });

  y += 37;
  drawTipBox(
    doc,
    M,
    y,
    CW,
    "Precisa de Ajuda? Fale com o Suporte Técnico",
    "Acesse a aba 'Suporte' no menu principal para enviar dúvidas, sugestões ou solicitações por texto, áudio gravado ou imagem diretamente para nossa equipe. Você acompanha todas as respostas no mesmo painel!",
    C.cyan,
    C.cyanDark
  );

  const safeFileSlug = companyName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 28);
  const fileName = `Manual_NEXVOLT_ORA_${safeFileSlug || "Sistema"}.pdf`;

  triggerPdfDownload(doc, fileName);

  emitGlobalToast(`Manual do Sistema baixado: ${fileName}`, "quote", {
    title: "Manual PDF Gerado",
    duration: 5000,
  });

  return fileName;
}
