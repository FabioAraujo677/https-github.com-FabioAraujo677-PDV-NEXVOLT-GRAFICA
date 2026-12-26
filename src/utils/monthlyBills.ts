import { getTodayBrasiliaYMD, User } from "../types";
import {
  getSuperdb,
  resolveCompanyId,
  getAuthenticatedOwnerUserId,
  isMissingColumnError,
  doesClientRowBelongToTenant,
} from "../superdb";
import { dedupeById } from "./dedupe";
import { sanitizeTextInput } from "./sanitize";

export interface MonthlyBill {
  id: string;
  name: string;
  value: number;
  category: string;
  dueDate: string; // YYYY-MM-DD or DD/MM
  observation?: string;
  alertEnabled?: boolean; // default true
  paidMonth?: string; // YYYY-MM of paid cycle
  paidAt?: string; // YYYY-MM-DD
  paidAmount?: number;
  paidExpenseId?: string;
}

export type MonthlyBillStatusCode =
  | "paid"
  | "due_today"
  | "due_tomorrow"
  | "overdue"
  | "on_time";

export interface MonthlyBillStatusInfo {
  status: MonthlyBillStatusCode;
  label: string;
  dueDay: number | null;
  effectiveDueDateBR: string;
  isPaidThisMonth: boolean;
}

const META_MARKER = "::";

export function parseBillObservationAndMeta(rawObs: unknown): {
  observation: string;
  meta: {
    alertEnabled?: boolean;
    paidMonth?: string | null;
    paidAt?: string | null;
    paidAmount?: number | null;
    paidExpenseId?: string | null;
  } | null;
} {
  const str = String(rawObs ?? "").trim();
  const markerIdx = str.indexOf(`${META_MARKER}{"__billMeta"`);
  if (markerIdx === -1) {
    return { observation: str, meta: null };
  }
  const cleanObs = str.slice(0, markerIdx).trim();
  const jsonPart = str.slice(markerIdx + META_MARKER.length).trim();
  try {
    const parsed = JSON.parse(jsonPart);
    if (parsed && typeof parsed === "object") {
      return { observation: cleanObs, meta: parsed };
    }
  } catch {
    // ignore malformed meta
  }
  return { observation: cleanObs, meta: null };
}

export function packBillObservationWithMeta(bill: MonthlyBill): string {
  const cleanObs = sanitizeTextInput(bill.observation || "").trim();
  const metaPayload: Record<string, any> = {
    __billMeta: 1,
    alertEnabled: bill.alertEnabled !== false,
  };
  if (bill.paidMonth) metaPayload.paidMonth = bill.paidMonth;
  if (bill.paidAt) metaPayload.paidAt = bill.paidAt;
  if (typeof bill.paidAmount === "number" && !isNaN(bill.paidAmount)) {
    metaPayload.paidAmount = bill.paidAmount;
  }
  if (bill.paidExpenseId) metaPayload.paidExpenseId = bill.paidExpenseId;

  const metaJson = JSON.stringify(metaPayload);
  return cleanObs ? `${cleanObs} ${META_MARKER}${metaJson}` : `${META_MARKER}${metaJson}`;
}

export function mapDbRowToMonthlyBill(d: any): MonthlyBill {
  const rawObs = d?.observation ?? d?.observacao ?? "";
  const { observation, meta } = parseBillObservationAndMeta(rawObs);

  const rawAlert =
    d?.alert_enabled !== undefined && d?.alert_enabled !== null
      ? Boolean(d.alert_enabled)
      : meta?.alertEnabled !== undefined && meta?.alertEnabled !== null
        ? Boolean(meta.alertEnabled)
        : true;

  const paidMonth =
    (typeof d?.paid_month === "string" && d.paid_month.trim()) ||
    (typeof meta?.paidMonth === "string" && meta.paidMonth.trim()) ||
    undefined;

  const paidAt =
    (typeof d?.paid_at === "string" && d.paid_at.trim()) ||
    (typeof meta?.paidAt === "string" && meta.paidAt.trim()) ||
    undefined;

  const rawPaidAmount =
    d?.paid_amount !== undefined && d?.paid_amount !== null
      ? Number(d.paid_amount)
      : meta?.paidAmount !== undefined && meta?.paidAmount !== null
        ? Number(meta.paidAmount)
        : undefined;

  const paidExpenseId =
    (typeof d?.paid_expense_id === "string" && d.paid_expense_id.trim()) ||
    (typeof meta?.paidExpenseId === "string" && meta.paidExpenseId.trim()) ||
    undefined;

  return {
    id: String(d?.id || ""),
    name: String(d?.name || d?.description || d?.titulo || d?.nome || ""),
    value: Number(d?.value ?? d?.valor ?? 0) || 0,
    category: String(d?.category || d?.categoria || "Outros"),
    dueDate: String(d?.due_date || d?.dueDate || d?.vencimento || ""),
    observation,
    alertEnabled: rawAlert,
    paidMonth,
    paidAt,
    paidAmount:
      rawPaidAmount !== undefined && !isNaN(rawPaidAmount) ? rawPaidAmount : undefined,
    paidExpenseId,
  };
}

export function getCurrentMonthKey(todayYMD = getTodayBrasiliaYMD()): string {
  return todayYMD.slice(0, 7); // YYYY-MM
}

function parseDueDateParts(dueDate: string): {
  year: number | null;
  month: number | null;
  day: number | null;
} {
  const clean = String(dueDate || "").trim();
  if (!clean) return { year: null, month: null, day: null };

  // YYYY-MM-DD
  const isoMatch = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return {
      year: parseInt(isoMatch[1], 10),
      month: parseInt(isoMatch[2], 10),
      day: parseInt(isoMatch[3], 10),
    };
  }

  // DD/MM/YYYY or DD/MM
  const brMatch = clean.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (brMatch) {
    const rawYear = brMatch[3] ? parseInt(brMatch[3], 10) : null;
    const year = rawYear !== null ? (rawYear < 100 ? 2000 + rawYear : rawYear) : null;
    return {
      year,
      month: parseInt(brMatch[2], 10),
      day: parseInt(brMatch[1], 10),
    };
  }

  // Plain day number
  const dayOnly = clean.match(/^(\d{1,2})$/);
  if (dayOnly) {
    return { year: null, month: null, day: parseInt(dayOnly[1], 10) };
  }

  return { year: null, month: null, day: null };
}

export function formatDueDateBR(dueDate: string): string {
  const clean = String(dueDate || "").trim();
  if (!clean) return "Sem data";
  const parts = clean.split("-");
  if (parts.length === 3) {
    return `${parts[2].slice(0, 2)}/${parts[1]}/${parts[0]}`;
  }
  return clean;
}

export function getMonthlyBillStatus(
  bill: MonthlyBill,
  todayYMD = getTodayBrasiliaYMD()
): MonthlyBillStatusInfo {
  const currentMonthKey = getCurrentMonthKey(todayYMD);
  const [tYear, tMonth, tDay] = todayYMD.split("-").map((n) => parseInt(n, 10));

  const tomorrowDate = new Date(tYear, tMonth - 1, tDay + 1);
  const tomorrowYear = tomorrowDate.getFullYear();
  const tomorrowMonth = tomorrowDate.getMonth() + 1;
  const tomorrowDay = tomorrowDate.getDate();
  const tomorrowMonthKey = `${tomorrowYear}-${String(tomorrowMonth).padStart(2, "0")}`;
  const tomorrowYMD = `${tomorrowMonthKey}-${String(tomorrowDay).padStart(2, "0")}`;

  const { year: pYear, month: pMonth, day: pDay } = parseDueDateParts(bill.dueDate);
  const daysInThisMonth = new Date(tYear, tMonth, 0).getDate();
  const effectiveDay =
    pDay && !isNaN(pDay) ? Math.min(Math.max(1, pDay), daysInThisMonth) : null;

  const effectiveDueDateBR = effectiveDay
    ? `${String(effectiveDay).padStart(2, "0")}/${String(tMonth).padStart(2, "0")}/${tYear}`
    : formatDueDateBR(bill.dueDate);

  const isPaidThisMonth = Boolean(bill.paidMonth && bill.paidMonth === currentMonthKey);
  if (isPaidThisMonth) {
    return {
      status: "paid",
      label: "✓ PAGO",
      dueDay: effectiveDay,
      effectiveDueDateBR,
      isPaidThisMonth: true,
    };
  }

  if (effectiveDay === null) {
    return {
      status: "on_time",
      label: "EM DIA",
      dueDay: null,
      effectiveDueDateBR,
      isPaidThisMonth: false,
    };
  }

  // If the user explicitly scheduled a future month (e.g. next month/year)
  if (pYear !== null && pMonth !== null && pDay !== null) {
    const explicitMonthKey = `${pYear}-${String(pMonth).padStart(2, "0")}`;
    if (explicitMonthKey > currentMonthKey) {
      const explicitYMD = `${explicitMonthKey}-${String(pDay).padStart(2, "0")}`;
      if (explicitYMD === tomorrowYMD) {
        return {
          status: "due_tomorrow",
          label: "⏰ VENCE AMANHÃ",
          dueDay: pDay,
          effectiveDueDateBR: formatDueDateBR(bill.dueDate),
          isPaidThisMonth: false,
        };
      }
      return {
        status: "on_time",
        label: "EM DIA",
        dueDay: pDay,
        effectiveDueDateBR: formatDueDateBR(bill.dueDate),
        isPaidThisMonth: false,
      };
    }
  }

  if (effectiveDay === tDay) {
    return {
      status: "due_today",
      label: "! VENCE HOJE",
      dueDay: effectiveDay,
      effectiveDueDateBR,
      isPaidThisMonth: false,
    };
  }

  const daysInTomorrowMonth = new Date(tomorrowYear, tomorrowMonth, 0).getDate();
  const effectiveTomorrowDay = Math.min(Math.max(1, pDay!), daysInTomorrowMonth);
  const isTomorrowSameMonth =
    tomorrowMonthKey === currentMonthKey && effectiveDay === tDay + 1;
  const isTomorrowNextMonth =
    tomorrowMonthKey !== currentMonthKey && effectiveTomorrowDay === tomorrowDay;

  if (isTomorrowSameMonth || isTomorrowNextMonth) {
    return {
      status: "due_tomorrow",
      label: "⏰ VENCE AMANHÃ",
      dueDay: effectiveDay,
      effectiveDueDateBR,
      isPaidThisMonth: false,
    };
  }

  if (effectiveDay < tDay) {
    return {
      status: "overdue",
      label: "ATRASADO",
      dueDay: effectiveDay,
      effectiveDueDateBR,
      isPaidThisMonth: false,
    };
  }

  return {
    status: "on_time",
    label: "EM DIA",
    dueDay: effectiveDay,
    effectiveDueDateBR,
    isPaidThisMonth: false,
  };
}

export function getActiveAlertBills(
  bills: MonthlyBill[],
  todayYMD = getTodayBrasiliaYMD()
): Array<{ bill: MonthlyBill; info: MonthlyBillStatusInfo }> {
  const list: Array<{ bill: MonthlyBill; info: MonthlyBillStatusInfo }> = [];
  for (const bill of Array.isArray(bills) ? bills : []) {
    if (bill.alertEnabled === false) continue;
    const info = getMonthlyBillStatus(bill, todayYMD);
    if (
      info.status === "due_today" ||
      info.status === "overdue" ||
      info.status === "due_tomorrow"
    ) {
      list.push({ bill, info });
    }
  }

  const priority: Record<string, number> = {
    due_today: 0,
    overdue: 1,
    due_tomorrow: 2,
  };

  return list.sort(
    (a, b) => (priority[a.info.status] ?? 9) - (priority[b.info.status] ?? 9)
  );
}

export function getBillAlertsMinimizedStorageKey(tenantOrUserId?: string | null): string {
  const scope = String(tenantOrUserId || "default").trim() || "default";
  return `NUCLEO_BILL_ALERTS_MINIMIZED_${scope}`;
}

export function getDismissedBillAlertIdsStorageKey(tenantOrUserId?: string | null): string {
  const scope = String(tenantOrUserId || "default").trim() || "default";
  return `NUCLEO_BILL_ALERTS_DISMISSED_IDS_${scope}`;
}

export async function fetchMonthlyBillsFromSuperDb(
  currentUser: User | null
): Promise<MonthlyBill[] | null> {
  const superdb = getSuperdb();
  const targetCompanyId =
    resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id || "";
  const companyOwnerId = getAuthenticatedOwnerUserId(currentUser) || targetCompanyId;
  if (!superdb || (!targetCompanyId && !companyOwnerId)) return null;

  let { data, error } = await superdb
    .from("gastos_mensais")
    .select("*")
    .eq("company_id", targetCompanyId)
    .order("created_at", { ascending: true });

  if (error && isMissingColumnError(error, "company_id")) {
    const retry = await superdb
      .from("gastos_mensais")
      .select("*")
      .eq("user_id", companyOwnerId)
      .order("created_at", { ascending: true });
    data = retry.data;
    error = retry.error;
  }

  if (error || !Array.isArray(data)) return null;

  const allowedIds = [targetCompanyId, companyOwnerId].filter(Boolean);
  return dedupeById(
    data
      .filter((d: any) => doesClientRowBelongToTenant(d, allowedIds))
      .map(mapDbRowToMonthlyBill)
  );
}

async function upsertWithMissingColumnStripping(
  superdb: any,
  initialPayload: Record<string, any>
) {
  const payload = { ...initialPayload };
  const protectedKeys = new Set(["id", "user_id"]);
  for (let i = 0; i < 10; i++) {
    const res = await superdb.from("gastos_mensais").upsert(payload);
    if (!res.error) return res;

    const msg = String(res.error?.message || res.error?.details || "");
    const singleQuoteMatch = msg.match(/'([a-zA-Z0-9_]+)' column/);
    const doubleQuoteMatch = msg.match(/column "([a-zA-Z0-9_]+)"/i);
    const missingCol = singleQuoteMatch?.[1] || doubleQuoteMatch?.[1] || "";

    if (
      missingCol &&
      !protectedKeys.has(missingCol) &&
      Object.prototype.hasOwnProperty.call(payload, missingCol)
    ) {
      delete payload[missingCol];
      continue;
    }

    if (
      isMissingColumnError(res.error, "company_id") &&
      Object.prototype.hasOwnProperty.call(payload, "company_id")
    ) {
      delete payload.company_id;
      continue;
    }

    return res;
  }
  return await superdb.from("gastos_mensais").upsert(payload);
}

export async function saveMonthlyBillToSuperDb(
  bill: MonthlyBill,
  currentUser: User | null
): Promise<boolean> {
  const superdb = getSuperdb();
  if (!superdb) return false;

  const targetCompanyId =
    resolveCompanyId(currentUser) || currentUser?.owner_id || currentUser?.id || "";
  const ownerUserId =
    getAuthenticatedOwnerUserId(currentUser) || currentUser?.id || targetCompanyId;
  if (!ownerUserId) return false;

  const safeName = sanitizeTextInput(bill.name);
  const safeCategory = sanitizeTextInput(bill.category) || "Outros";
  const packedObs = packBillObservationWithMeta(bill);

  // A. EN-snake payload (with optional tracking columns + packed fallback in observation)
  const enPayload: Record<string, any> = {
    id: bill.id,
    user_id: ownerUserId,
    company_id: targetCompanyId || ownerUserId,
    name: safeName,
    description: safeName,
    value: Number(bill.value) || 0,
    category: safeCategory,
    due_date: bill.dueDate,
    observation: packedObs,
    alert_enabled: bill.alertEnabled !== false,
    paid_month: bill.paidMonth || null,
    paid_at: bill.paidAt || null,
    paid_amount: bill.paidAmount ?? null,
    paid_expense_id: bill.paidExpenseId || null,
  };

  try {
    const res = await upsertWithMissingColumnStripping(superdb, enPayload);
    if (!res.error) return true;
  } catch {
    // fallback to PT schema below
  }

  // B. PT-snake payload
  const ptPayload: Record<string, any> = {
    id: bill.id,
    user_id: ownerUserId,
    company_id: targetCompanyId || ownerUserId,
    nome: safeName,
    valor: Number(bill.value) || 0,
    categoria: safeCategory,
    vencimento: bill.dueDate,
    observacao: packedObs,
    alert_enabled: bill.alertEnabled !== false,
    paid_month: bill.paidMonth || null,
    paid_at: bill.paidAt || null,
    paid_amount: bill.paidAmount ?? null,
    paid_expense_id: bill.paidExpenseId || null,
  };

  try {
    const res = await upsertWithMissingColumnStripping(superdb, ptPayload);
    if (!res.error) return true;
    console.error("Falha ao salvar gasto mensal no SuperDB:", res.error?.message);
  } catch (err) {
    console.error("Exceção ao salvar gasto mensal no SuperDB:", err);
  }

  return false;
}
