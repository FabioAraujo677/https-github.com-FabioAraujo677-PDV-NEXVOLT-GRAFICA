import type { CompanyProfile } from "../types";

export const DEFAULT_OVERDUE_PICKUP_MESSAGE =
  "Olá {cliente}! Passando para lembrar que seu pedido ({itens}) está disponível para retirada há {dias_atraso} dia(s). Saldo pendente: {valor_restante}. Aguardamos você!";

export const DEFAULT_TODAY_DELIVERY_MESSAGE =
  "Olá {cliente}! Seu pedido ({itens}) está agendado para entrega/retirada hoje. Saldo pendente: {valor_restante}. Estamos à disposição!";

export const DEFAULT_OVERDUE_BILLS_MESSAGE =
  "Olá {cliente}! Passando de forma amigável para lembrar que há um pagamento pendente há {dias_atraso} dia(s) no valor de {valor_restante}. Qualquer dúvida estamos à disposição!";

export const DEFAULT_CASH_CLOSING_MESSAGE =
  "Excelente dia de trabalho! O horário de encerramento do expediente foi atingido. Deseja realizar o fechamento do caixa e salvar seus relatórios antes de fechar o programa?";

export interface NotificationTemplateVars {
  cliente?: string;
  dias_atraso?: number | string;
  itens?: string;
  valor_restante?: number | string;
}

export function formatCurrencyBRL(value: number | string | undefined | null): string {
  if (typeof value === "string" && value.trim().startsWith("R$")) {
    return value.trim();
  }
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? Math.max(0, num) : 0;
  return safe.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatNotificationTemplate(
  template: string,
  vars: NotificationTemplateVars
): string {
  const safeTemplate = String(template || "").trim();
  if (!safeTemplate) return "";

  const cliente = String(vars.cliente || "Cliente").trim();
  const diasAtraso = String(vars.dias_atraso ?? "0").trim();
  const itens = String(vars.itens || "seu pedido").trim();
  const valorRestante =
    typeof vars.valor_restante === "string" && vars.valor_restante.trim().startsWith("R$")
      ? vars.valor_restante.trim()
      : formatCurrencyBRL(vars.valor_restante);

  return safeTemplate
    .replace(/\{cliente\}/gi, cliente)
    .replace(/\{dias_atraso\}/gi, diasAtraso)
    .replace(/\{itens\}/gi, itens)
    .replace(/\{valor_restante\}/gi, valorRestante);
}

export function resolveCompanyNotificationSettings(company?: Partial<CompanyProfile> | null) {
  return {
    overduePickupAlertEnabled: company?.overduePickupAlertEnabled ?? true,
    overduePickupAlertMessage:
      company?.overduePickupAlertMessage?.trim() || DEFAULT_OVERDUE_PICKUP_MESSAGE,
    todayDeliveryAlertEnabled: company?.todayDeliveryAlertEnabled ?? true,
    todayDeliveryAlertMessage:
      company?.todayDeliveryAlertMessage?.trim() || DEFAULT_TODAY_DELIVERY_MESSAGE,
    overdueBillsAlertEnabled: company?.overdueBillsAlertEnabled ?? true,
    overdueBillsAlertMessage:
      company?.overdueBillsAlertMessage?.trim() || DEFAULT_OVERDUE_BILLS_MESSAGE,
    cashClosingReminderEnabled: company?.cashClosingReminderEnabled ?? false,
    cashClosingReminderTime: company?.cashClosingReminderTime || company?.closingTime || "18:00",
    cashClosingReminderMessage:
      company?.cashClosingReminderMessage?.trim() || DEFAULT_CASH_CLOSING_MESSAGE,
  };
}

export function calculateDaysLate(isoDateStr?: string | null): number {
  if (!isoDateStr) return 0;
  let clean = String(isoDateStr).trim();
  if (clean.includes("T")) clean = clean.split("T")[0];
  if (clean.includes(" ")) clean = clean.split(" ")[0];
  if (clean.includes("/")) {
    const parts = clean.split("/");
    if (parts.length === 3 && parts[2].length === 4) {
      clean = `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
  }
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 0;
  const target = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffMs = today.getTime() - target.getTime();
  if (diffMs <= 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

export function normalizeDateToYmd(raw?: string | null): string {
  if (!raw) return "";
  let clean = String(raw).trim();
  if (clean.includes("T")) clean = clean.split("T")[0];
  if (clean.includes(" ")) clean = clean.split(" ")[0];
  if (clean.includes("/")) {
    const parts = clean.split("/");
    if (parts.length === 3 && parts[2].length === 4) {
      return `${parts[2]}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
    if (parts.length === 2) {
      const year = new Date().getFullYear();
      return `${year}-${parts[1].padStart(2, "0")}-${parts[0].padStart(2, "0")}`;
    }
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(clean) ? clean : "";
}
