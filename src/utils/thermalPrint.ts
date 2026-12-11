import {
  CompanyProfile,
  PrinterFormat,
  Sale,
  getSaleSequenceNumber,
} from "../types";

export const PRINTER_FORMAT_STORAGE_KEY = "NUCLEO_PRINTER_FORMAT";

export interface ThermalReceiptItem {
  name: string;
  measures?: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface ThermalReceiptData {
  companyName?: string;
  companyCnpjCpf?: string;
  companyPhone?: string;
  companyAddress?: string;
  companyPixKey?: string;
  documentTitle?: string;
  orderNumberLabel?: string;
  dateTimeLabel?: string;
  isDelivery?: boolean;
  deliveryAddress?: string;
  deliveryDateLabel?: string;
  clientName?: string;
  clientPhone?: string;
  items: ThermalReceiptItem[];
  subtotalItems?: number;
  deliveryFee?: number;
  discount?: number;
  totalAmount: number;
  downPayment?: number;
  balanceDue?: number;
  amountReceived?: number;
  changeAmount?: number;
  paymentMethod?: string;
  cardTotal?: number;
  cardInstallments?: number;
  notes?: string;
  footerMessage?: string;
  isTestCoupon?: boolean;
}

export function isValidPrinterFormat(val: unknown): val is PrinterFormat {
  return val === "a4" || val === "thermal_80mm" || val === "thermal_58mm";
}

export function isThermalPrinterFormat(
  format: PrinterFormat
): format is "thermal_80mm" | "thermal_58mm" {
  return format === "thermal_80mm" || format === "thermal_58mm";
}

export function savePrinterFormatLocal(format: PrinterFormat): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(PRINTER_FORMAT_STORAGE_KEY, format);
  } catch {
    // ignore storage errors
  }
}

export function getSavedPrinterFormat(
  company?: Partial<CompanyProfile> | null
): PrinterFormat {
  if (company?.printerFormat && isValidPrinterFormat(company.printerFormat)) {
    return company.printerFormat;
  }
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem(PRINTER_FORMAT_STORAGE_KEY);
      if (isValidPrinterFormat(saved)) return saved;
    } catch {
      // ignore storage errors
    }
  }
  return "a4";
}

export function getPrinterFormatLabel(format: PrinterFormat): string {
  switch (format) {
    case "thermal_80mm":
      return "Cupom Térmico 80mm";
    case "thermal_58mm":
      return "Cupom Térmico 58mm";
    default:
      return "Papel Normal (A4)";
  }
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBRL(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatQty(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return Number.isInteger(safe)
    ? String(safe)
    : safe.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function formatOrderCode(rawNumber?: number | string | null): string {
  if (typeof rawNumber === "number" && Number.isFinite(rawNumber) && rawNumber > 0) {
    return `#${String(Math.floor(rawNumber)).padStart(5, "0")}`;
  }
  const str = String(rawNumber ?? "").trim();
  if (!str) return "#NOVO";
  if (/^\d+$/.test(str)) {
    return `#${str.padStart(5, "0")}`;
  }
  return str.startsWith("#") ? str.toUpperCase() : `#${str.slice(0, 8).toUpperCase()}`;
}

function formatCompanyAddress(company?: Partial<CompanyProfile> | null): string {
  if (!company) return "";
  const cityState = [company.city, company.state].filter(Boolean).join("/");
  return [
    company.address,
    company.number,
    company.neighborhood,
    cityState,
  ]
    .map((p) => String(p || "").trim())
    .filter(Boolean)
    .join(", ");
}

function sanitizePhone(rawPhone?: string): string {
  if (!rawPhone) return "";
  let str = String(rawPhone).trim();
  if (str.includes("::")) str = str.split("::")[0].trim();
  if (str.startsWith("{")) {
    try {
      const parsed = JSON.parse(str);
      if (parsed && typeof parsed === "object") {
        return String(
          parsed.clientPhone || parsed.phone || parsed.telefone || parsed.celular || ""
        ).trim();
      }
    } catch {
      return "";
    }
  }
  return str;
}

function buildThermalHtml(
  data: ThermalReceiptData,
  format: "thermal_80mm" | "thermal_58mm"
): string {
  const is58 = format === "thermal_58mm";
  const pageWidthMm = is58 ? 58 : 80;
  const contentWidthMm = is58 ? 52 : 74;
  const baseFontPx = is58 ? 9.5 : 11;
  const smallFontPx = is58 ? 8.5 : 9.5;
  const titleFontPx = is58 ? 12 : 14.5;
  const totalFontPx = is58 ? 12 : 14;
  const badgeFontPx = is58 ? 10 : 11.5;
  const rulerChars = is58 ? "1234567890".repeat(3) + "12" : "1234567890".repeat(4) + "12";

  const companyName = escapeHtml(data.companyName || "GRÁFICA");
  const companyCnpj = data.companyCnpjCpf ? escapeHtml(data.companyCnpjCpf) : "";
  const companyPhone = data.companyPhone ? escapeHtml(data.companyPhone) : "";
  const companyAddr = data.companyAddress ? escapeHtml(data.companyAddress) : "";
  const companyPixKey = data.companyPixKey ? escapeHtml(data.companyPixKey) : "";
  const docTitle = escapeHtml(data.documentTitle || "COMPROVANTE NÃO FISCAL");
  const orderLabel = escapeHtml(data.orderNumberLabel || "#NOVO");
  const nowStr =
    data.dateTimeLabel ||
    `${new Date().toLocaleDateString("pt-BR")} ${new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    })}`;

  const clientName = escapeHtml(data.clientName || "Consumidor");
  const clientPhone = data.clientPhone ? escapeHtml(data.clientPhone) : "";
  const deliveryAddr = data.deliveryAddress ? escapeHtml(data.deliveryAddress) : "";
  const isDelivery = Boolean(data.isDelivery || deliveryAddr);
  const paymentMethod = data.paymentMethod
    ? escapeHtml(String(data.paymentMethod).toUpperCase())
    : "";

  const deliveryFee = Math.max(0, Number(data.deliveryFee || 0));
  const discount = Math.max(0, Number(data.discount || 0));
  const totalAmount = Math.max(0, Number(data.totalAmount || 0));
  const downPayment = Math.max(0, Number(data.downPayment || 0));
  const amountReceived = Math.max(0, Number(data.amountReceived || 0));
  const changeAmount = Math.max(0, Number(data.changeAmount || 0));
  const balanceDue =
    typeof data.balanceDue === "number"
      ? Math.max(0, data.balanceDue)
      : Math.max(0, totalAmount - downPayment);
  const subtotalItems =
    typeof data.subtotalItems === "number"
      ? data.subtotalItems
      : data.items.reduce((acc, it) => acc + Number(it.subtotal || 0), 0);

  const showSubtotalBreakdown = deliveryFee > 0 || discount > 0;
  const cardTotal = Number(data.cardTotal || 0);
  const cardInstallments = Math.max(1, Number(data.cardInstallments || 1));

  const itemsHtml = data.items
    .map((item) => {
      const name = escapeHtml(item.name || "Item");
      const measures = item.measures ? escapeHtml(item.measures) : "";
      const qtyStr = formatQty(item.quantity || 1);
      const unitStr = formatBRL(item.unitPrice || 0);
      const subStr = formatBRL(item.subtotal || 0);
      return `
        <div class="item-row">
          <div class="item-name">${name}</div>
          ${measures ? `<div class="item-measures">Medidas: ${measures}</div>` : ""}
          <div class="item-calc">
            <span>${qtyStr} x ${unitStr}</span>
            <span class="bold">${subStr}</span>
          </div>
        </div>
      `;
    })
    .join("");

  const deliveryBlockHtml = isDelivery
    ? `
      <div class="mode-box">
        <div class="mode-title">ENTREGA</div>
        ${deliveryAddr ? `<div class="mode-address">${deliveryAddr}</div>` : ""}
        ${
          data.deliveryDateLabel
            ? `<div class="mode-sub">Previsão: ${escapeHtml(data.deliveryDateLabel)}</div>`
            : ""
        }
      </div>
    `
    : `
      <div class="mode-box">
        <div class="mode-title">RETIRADA NO BALCÃO</div>
        ${
          data.deliveryDateLabel
            ? `<div class="mode-sub">Previsão: ${escapeHtml(data.deliveryDateLabel)}</div>`
            : ""
        }
      </div>
    `;

  const testRulerHtml = data.isTestCoupon
    ? `
      <div class="sep-solid"></div>
      <div class="center small bold">TESTE DE ALINHAMENTO (${pageWidthMm}mm)</div>
      <div class="ruler">${rulerChars}</div>
      <div class="row small"><span>|&lt; ESQ</span><span>CENTRO</span><span>DIR &gt;|</span></div>
    `
    : "";

  const cardBlockHtml =
    cardTotal > 0
      ? `
      <div class="sep-dash"></div>
      <div class="row small bold">
        <span>CARTÃO (${cardInstallments}x):</span>
        <span>${cardInstallments}x ${formatBRL(cardTotal / cardInstallments)}</span>
      </div>
      <div class="row small">
        <span>Total no Cartão:</span>
        <span>${formatBRL(cardTotal)}</span>
      </div>
      <div class="row small bold">
        <span>PIX / DINHEIRO:</span>
        <span>${formatBRL(totalAmount)}</span>
      </div>
    `
      : "";

  const notesHtml = data.notes
    ? `
      <div class="sep-dash"></div>
      <div class="small"><span class="bold">Obs:</span> ${escapeHtml(data.notes)}</div>
    `
    : "";

  const footerMsg = escapeHtml(
    data.footerMessage || "Obrigado pela preferência! Volte sempre."
  );

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>${docTitle} ${orderLabel}</title>
  <style>
    @page {
      size: ${pageWidthMm}mm auto;
      margin: 2mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      width: ${contentWidthMm}mm;
      max-width: ${contentWidthMm}mm;
      margin: 0 auto;
      background: #ffffff !important;
      color: #000000 !important;
      font-family: "Courier New", Courier, monospace;
      font-size: ${baseFontPx}px;
      line-height: 1.28;
      font-weight: 600;
    }
    .receipt {
      width: 100%;
      background: #ffffff;
      color: #000000;
      padding: 1mm 0 4mm 0;
    }
    .center { text-align: center; }
    .bold { font-weight: 900; }
    .upper { text-transform: uppercase; }
    .small { font-size: ${smallFontPx}px; }
    .company-name {
      font-size: ${titleFontPx}px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      line-height: 1.15;
      margin-bottom: 1.5px;
      word-break: break-word;
    }
    .doc-title {
      font-size: ${baseFontPx}px;
      font-weight: 900;
      text-transform: uppercase;
      margin-top: 2px;
    }
    .order-meta {
      font-size: ${smallFontPx}px;
      margin-top: 1.5px;
    }
    .order-num {
      font-size: ${baseFontPx + 1.5}px;
      font-weight: 900;
    }
    .sep-dash {
      border-top: 1px dashed #000000;
      margin: 5px 0;
    }
    .sep-solid {
      border-top: 1.5px solid #000000;
      margin: 5px 0;
    }
    .mode-box {
      border: 1.5px solid #000000;
      padding: 3px 4px;
      margin: 5px 0;
      text-align: center;
    }
    .mode-title {
      font-size: ${badgeFontPx}px;
      font-weight: 900;
      letter-spacing: 0.6px;
      text-transform: uppercase;
    }
    .mode-address {
      font-size: ${smallFontPx}px;
      font-weight: 700;
      margin-top: 2px;
      text-align: left;
      word-break: break-word;
      border-top: 1px dashed #000000;
      padding-top: 2px;
    }
    .mode-sub {
      font-size: ${smallFontPx}px;
      margin-top: 1.5px;
    }
    .client-block {
      font-size: ${baseFontPx}px;
      word-break: break-word;
    }
    .section-head {
      display: flex;
      justify-content: space-between;
      font-size: ${smallFontPx}px;
      font-weight: 900;
      text-transform: uppercase;
      border-bottom: 1px solid #000000;
      padding-bottom: 2px;
      margin-bottom: 3px;
    }
    .item-row {
      padding: 2.5px 0;
      border-bottom: 1px dotted #000000;
      page-break-inside: avoid;
    }
    .item-row:last-child {
      border-bottom: none;
    }
    .item-name {
      font-weight: 900;
      word-break: break-word;
    }
    .item-measures {
      font-size: ${smallFontPx}px;
      margin-top: 0.5px;
    }
    .item-calc {
      display: flex;
      justify-content: space-between;
      font-size: ${smallFontPx}px;
      margin-top: 1px;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 4px;
      margin: 1.5px 0;
    }
    .total-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: ${totalFontPx}px;
      font-weight: 900;
      border-top: 1.5px solid #000000;
      border-bottom: 1.5px solid #000000;
      padding: 3px 0;
      margin: 4px 0;
    }
    .balance-row {
      display: flex;
      justify-content: space-between;
      font-size: ${baseFontPx + 1}px;
      font-weight: 900;
      margin-top: 2px;
    }
    .ruler {
      font-size: ${smallFontPx - 0.5}px;
      text-align: center;
      letter-spacing: 0;
      overflow: hidden;
      white-space: nowrap;
      border-left: 1px solid #000000;
      border-right: 1px solid #000000;
      margin: 2px 0;
    }
    .footer {
      text-align: center;
      font-size: ${smallFontPx}px;
      margin-top: 6px;
      line-height: 1.3;
    }
    @media print {
      html, body {
        width: ${contentWidthMm}mm;
        margin: 0;
        padding: 0;
        background: #ffffff !important;
        color: #000000 !important;
      }
    }
  </style>
</head>
<body>
  <div class="receipt">
    <div class="center">
      <div class="company-name">${companyName}</div>
      ${companyCnpj ? `<div class="small">CNPJ/CPF: ${companyCnpj}</div>` : ""}
      ${companyPhone ? `<div class="small">Tel/Whats: ${companyPhone}</div>` : ""}
      ${companyAddr ? `<div class="small">${companyAddr}</div>` : ""}
      ${companyPixKey ? `<div class="small bold" style="margin-top:2px;">PIX: ${companyPixKey}</div>` : ""}
    </div>

    <div class="sep-dash"></div>

    <div class="center">
      <div class="doc-title">${docTitle}</div>
      <div class="order-num">PEDIDO ${orderLabel}</div>
      <div class="order-meta">${escapeHtml(nowStr)}</div>
    </div>

    ${deliveryBlockHtml}

    <div class="client-block">
      <div><span class="bold">CLIENTE:</span> ${clientName}</div>
      ${clientPhone ? `<div class="small"><span class="bold">FONE:</span> ${clientPhone}</div>` : ""}
    </div>

    <div class="sep-dash"></div>

    <div class="section-head">
      <span>Item / Qtd x Unit</span>
      <span>Subtotal</span>
    </div>
    ${itemsHtml}

    <div class="sep-dash"></div>

    ${
      showSubtotalBreakdown
        ? `<div class="row small"><span>Subtotal Itens:</span><span>${formatBRL(subtotalItems)}</span></div>`
        : ""
    }
    ${
      deliveryFee > 0
        ? `<div class="row small"><span>Taxa de Entrega:</span><span>${formatBRL(deliveryFee)}</span></div>`
        : ""
    }
    ${
      discount > 0
        ? `<div class="row small"><span>Desconto:</span><span>- ${formatBRL(discount)}</span></div>`
        : ""
    }

    <div class="total-row">
      <span>TOTAL</span>
      <span>${formatBRL(totalAmount)}</span>
    </div>

    ${
      amountReceived > 0
        ? `<div class="row"><span>Valor Recebido:</span><span class="bold">${formatBRL(amountReceived)}</span></div>`
        : ""
    }
    ${
      amountReceived > 0 && (changeAmount > 0 || amountReceived >= totalAmount)
        ? `<div class="balance-row"><span>TROCO:</span><span>${formatBRL(changeAmount)}</span></div>`
        : ""
    }
    ${
      downPayment > 0 && amountReceived <= 0
        ? `<div class="row"><span>Sinal Pago:</span><span class="bold">${formatBRL(downPayment)}</span></div>`
        : ""
    }
    ${
      balanceDue > 0
        ? `<div class="balance-row"><span>RESTANTE A PAGAR:</span><span>${formatBRL(balanceDue)}</span></div>`
        : `<div class="row bold"><span>SITUAÇÃO:</span><span>PAGO / QUITADO</span></div>`
    }

    ${cardBlockHtml}

    ${
      paymentMethod
        ? `<div class="sep-dash"></div><div class="row small"><span class="bold">PAGAMENTO:</span><span class="bold">${paymentMethod}</span></div>`
        : ""
    }

    ${notesHtml}
    ${testRulerHtml}

    <div class="sep-dash"></div>
    <div class="footer">
      <div class="bold">${footerMsg}</div>
      <div style="margin-top: 2px;">Documento sem valor fiscal</div>
    </div>
  </div>
</body>
</html>`;
}

function buildA4TestHtml(company?: Partial<CompanyProfile> | null): string {
  const companyName = escapeHtml(company?.tradingName || "GRÁFICA");
  const companyCnpj = company?.cnpjCpf ? escapeHtml(company.cnpjCpf) : "—";
  const companyPhone = company?.phone ? escapeHtml(company.phone) : "—";
  const nowStr = escapeHtml(
    `${new Date().toLocaleDateString("pt-BR")} ${new Date().toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    })}`
  );
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Teste de Impressão A4</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Helvetica, sans-serif;
      background: #ffffff;
      color: #000000;
      font-size: 13px;
      line-height: 1.5;
    }
    .sheet {
      border: 2px solid #000000;
      padding: 20px;
      max-width: 180mm;
      margin: 0 auto;
    }
    h1 { font-size: 20px; margin-bottom: 4px; text-transform: uppercase; }
    .meta { font-size: 12px; margin-bottom: 14px; border-bottom: 1px solid #000; padding-bottom: 10px; }
    .badge {
      display: inline-block;
      border: 1.5px solid #000;
      padding: 4px 10px;
      font-weight: bold;
      font-size: 12px;
      margin-bottom: 14px;
    }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th, td { border: 1px solid #000; padding: 7px 10px; text-align: left; }
    th.right, td.right { text-align: right; }
    .totals { margin-top: 12px; text-align: right; font-size: 14px; }
    .footer { margin-top: 22px; font-size: 11px; text-align: center; border-top: 1px dashed #000; padding-top: 10px; }
  </style>
</head>
<body>
  <div class="sheet">
    <h1>${companyName}</h1>
    <div class="meta">
      CNPJ/CPF: ${companyCnpj} &nbsp;|&nbsp; Tel: ${companyPhone} &nbsp;|&nbsp; Emitido em: ${nowStr}
    </div>
    <div class="badge">TESTE DE IMPRESSÃO — PAPEL NORMAL (A4 / MEIA FOLHA)</div>
    <p><strong>Pedido Exemplo:</strong> #00980 &nbsp;|&nbsp; <strong>Cliente:</strong> Cliente Teste de Alinhamento</p>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="right">Qtd</th>
          <th class="right">Valor Unit.</th>
          <th class="right">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>Banner em Lona c/ Ilhós (1,20m x 0,80m)</td>
          <td class="right">2</td>
          <td class="right">R$ 75,00</td>
          <td class="right">R$ 150,00</td>
        </tr>
        <tr>
          <td>Cartão de Visita Couchê 300g (1000 un)</td>
          <td class="right">1</td>
          <td class="right">R$ 95,00</td>
          <td class="right">R$ 95,00</td>
        </tr>
      </tbody>
    </table>
    <div class="totals">
      <div><strong>Total: R$ 245,00</strong></div>
      <div>Sinal Pago: R$ 100,00 &nbsp;|&nbsp; Restante: <strong>R$ 145,00</strong></div>
      <div>Forma de Pagamento: PIX</div>
    </div>
    <div class="footer">
      Se as bordas e textos acima estiverem nítidos e centralizados, sua impressora A4 está configurada corretamente.
    </div>
  </div>
</body>
</html>`;
}

function printHtmlInHiddenIframe(html: string): void {
  if (typeof document === "undefined") return;

  const existing = document.getElementById("nexvolt-thermal-print-frame");
  if (existing) {
    existing.remove();
  }

  const iframe = document.createElement("iframe");
  iframe.id = "nexvolt-thermal-print-frame";
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    try {
      win.addEventListener("afterprint", cleanup, { once: true });
      win.focus();
      // Slight delay guarantees fonts/layout are computed before print dialog opens
      window.setTimeout(() => {
        try {
          win.print();
        } catch (err) {
          console.error("[thermalPrint] Falha ao chamar print():", err);
          cleanup();
        }
      }, 80);
    } catch (err) {
      console.error("[thermalPrint] Erro ao imprimir iframe:", err);
      cleanup();
    }
    // Failsafe cleanup if afterprint doesn't fire in some browsers
    window.setTimeout(cleanup, 60_000);
  };

  iframe.srcdoc = html;
  document.body.appendChild(iframe);
}

export function printThermalReceipt(
  data: ThermalReceiptData,
  format: "thermal_80mm" | "thermal_58mm"
): void {
  const html = buildThermalHtml(data, format);
  printHtmlInHiddenIframe(html);
}

export function printThermalSaleReceipt(
  sale: Sale,
  company: Partial<CompanyProfile> | undefined,
  format: "thermal_80mm" | "thermal_58mm",
  allSales?: Sale[]
): void {
  const seqNum = getSaleSequenceNumber(sale, allSales);
  const orderNumberLabel =
    seqNum > 0 ? formatOrderCode(seqNum) : formatOrderCode(sale.id);

  const saleDateObj = sale.date ? new Date(sale.date) : new Date();
  const dateTimeLabel = isNaN(saleDateObj.getTime())
    ? `${new Date().toLocaleDateString("pt-BR")} ${new Date().toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : `${saleDateObj.toLocaleDateString("pt-BR")} ${saleDateObj.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}`;

  const deliveryAddress = String(sale.deliveryAddress || "").trim();
  const deliveryFee = sale.useMotoboy ? Math.max(0, Number(sale.motoboyCost || 0)) : 0;
  const isDelivery = Boolean(sale.useMotoboy || deliveryFee > 0 || deliveryAddress.length > 0);

  let deliveryDateLabel = "";
  if (sale.deliveryDate) {
    const clean = String(sale.deliveryDate).slice(0, 10);
    const parts = clean.split("-");
    if (parts.length === 3) {
      deliveryDateLabel = `${parts[2]}/${parts[1]}/${parts[0]}`;
    } else {
      deliveryDateLabel = clean;
    }
  }

  const items: ThermalReceiptItem[] = (Array.isArray(sale.items) ? sale.items : []).map((it) => {
    const qty = Number(it.quantity || 1);
    const unit = Number(it.unitValue || 0);
    const sub = Number(it.totalValue ?? qty * unit);
    return {
      name: String(it.description || "Item"),
      quantity: qty,
      unitPrice: unit,
      subtotal: sub,
    };
  });

  const totalAmount = Math.max(0, Number(sale.totalValue || 0));
  const downPayment = Math.max(0, Number(sale.downPayment || 0));
  const balanceDue = Math.max(
    0,
    sale.balanceDue !== undefined ? Number(sale.balanceDue) : totalAmount - downPayment
  );

  printThermalReceipt(
    {
      companyName: company?.tradingName || "GRÁFICA",
      companyCnpjCpf: company?.cnpjCpf,
      companyPhone: company?.phone,
      companyAddress: formatCompanyAddress(company),
      companyPixKey: company?.pixKey,
      documentTitle: sale.isBudget ? "ORÇAMENTO NÃO FISCAL" : "COMPROVANTE NÃO FISCAL",
      orderNumberLabel,
      dateTimeLabel,
      isDelivery,
      deliveryAddress,
      deliveryDateLabel,
      clientName: sale.clientName || "Consumidor",
      clientPhone: sanitizePhone(sale.clientPhone),
      items,
      deliveryFee,
      discount: Math.max(0, Number(sale.discount || 0)),
      totalAmount,
      downPayment,
      balanceDue,
      amountReceived: Number((sale as any).amountReceived || 0) || undefined,
      changeAmount: Number((sale as any).changeAmount || 0) || undefined,
      paymentMethod: sale.paymentMethod || "PIX",
      notes: sale.deliveryReason || undefined,
      footerMessage: "Obrigado pela preferência! Volte sempre.",
    },
    format
  );
}

export function printTestReceipt(
  company: Partial<CompanyProfile> | undefined,
  format: PrinterFormat
): void {
  if (format === "a4") {
    printHtmlInHiddenIframe(buildA4TestHtml(company));
    return;
  }

  printThermalReceipt(
    {
      companyName: company?.tradingName || "GRÁFICA MODELO",
      companyCnpjCpf: company?.cnpjCpf || "00.000.000/0001-00",
      companyPhone: company?.phone || "(11) 99999-8888",
      companyAddress: formatCompanyAddress(company),
      documentTitle: "CUPOM DE TESTE",
      orderNumberLabel: "#00980",
      isDelivery: true,
      deliveryAddress: "Rua das Impressões, 120 - Centro (Apto 12)",
      clientName: "Cliente Teste de Alinhamento",
      clientPhone: "(11) 98765-4321",
      items: [
        {
          name: "Banner em Lona c/ Ilhós",
          measures: "1,20m x 0,80m (0,96 m²)",
          quantity: 2,
          unitPrice: 75.0,
          subtotal: 150.0,
        },
        {
          name: "Cartão de Visita Couchê 300g",
          measures: "9cm x 5cm — 1000 un",
          quantity: 1,
          unitPrice: 95.0,
          subtotal: 95.0,
        },
      ],
      subtotalItems: 245.0,
      deliveryFee: 15.0,
      discount: 10.0,
      totalAmount: 250.0,
      downPayment: 100.0,
      balanceDue: 150.0,
      paymentMethod: "PIX",
      footerMessage: "Alinhamento concluído! Obrigado pela preferência.",
      isTestCoupon: true,
    },
    format
  );
}
