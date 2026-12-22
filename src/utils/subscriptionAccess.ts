import { CompanyProfile } from "../types";

export const TRIAL_DURATION_DAYS = 15;
export const MONTHLY_PLAN_PRICE = 24.99;
export const MONTHLY_PLAN_PRICE_LABEL = "R$ 24,99";

const DAY_MS = 24 * 60 * 60 * 1000;

export type SubscriptionAccessState =
  | "master"
  | "active"
  | "trial"
  | "trial_expired"
  | "subscription_expired"
  | "blocked"
  | "unconfigured";

export interface SubscriptionAccessInfo {
  state: SubscriptionAccessState;
  isAllowed: boolean;
  isLocked: boolean;
  showTrialBadge: boolean;
  daysRemaining: number | null;
  statusRaw: string;
  trialEndsAt: string | null;
  paidUntil: string | null;
  lastPaymentId: string | null;
  expiredReason: "trial" | "subscription" | "blocked" | null;
}

function parseTimestampMs(val?: string | null): number | null {
  if (!val) return null;
  const trimmed = String(val).trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

export function buildInitialTrialEndsAtIso(fromMs: number = Date.now()): string {
  return new Date(fromMs + TRIAL_DURATION_DAYS * DAY_MS).toISOString();
}

/**
 * Avalia o controle de acesso a partir das colunas da tabela company_profile:
 * - subscription_status
 * - trial_ends_at
 * - paid_until
 * - last_payment_id
 */
export function evaluateCompanySubscriptionAccess(
  company: Pick<
    CompanyProfile,
    | "subscriptionStatus"
    | "subscription_status"
    | "trialEndsAt"
    | "trial_ends_at"
    | "paidUntil"
    | "paid_until"
    | "lastPaymentId"
    | "isLifetime"
    | "is_lifetime"
  > | null | undefined,
  options?: {
    isMasterUser?: boolean;
    nowMs?: number;
  }
): SubscriptionAccessInfo {
  const now = options?.nowMs ?? Date.now();
  const statusRaw = String(
    company?.subscriptionStatus ?? company?.subscription_status ?? ""
  )
    .trim()
    .toLowerCase();
  const trialEndsAt = company?.trialEndsAt ?? company?.trial_ends_at ?? null;
  const paidUntil = company?.paidUntil ?? company?.paid_until ?? null;
  const lastPaymentId = company?.lastPaymentId || null;

  if (options?.isMasterUser) {
    return {
      state: "master",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: false,
      daysRemaining: null,
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  const paidUntilMs = parseTimestampMs(paidUntil);
  const trialEndsAtMs = parseTimestampMs(trialEndsAt);
  const isLifetimeFlag =
    company?.isLifetime === true ||
    company?.is_lifetime === true ||
    statusRaw === "lifetime" ||
    statusRaw === "vitalicio" ||
    (paidUntilMs !== null && new Date(paidUntilMs).getUTCFullYear() >= 2090);

  // Bloqueio administrativo explícito (nunca sobrepõe vitalício)
  if (!isLifetimeFlag && (statusRaw === "blocked" || statusRaw === "bloqueado")) {
    return {
      state: "blocked",
      isAllowed: false,
      isLocked: true,
      showTrialBadge: false,
      daysRemaining: 0,
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: "blocked",
    };
  }

  // Plano vitalício explícito -> 100% liberado sempre
  if (isLifetimeFlag) {
    return {
      state: "active",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: false,
      daysRemaining: null,
      statusRaw: statusRaw || "lifetime",
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  // Regra 1: subscription_status === 'active' / 'ativo' -> verifica se paid_until não venceu
  if (statusRaw === "active" || statusRaw === "ativo") {
    if (paidUntilMs !== null && paidUntilMs <= now) {
      return {
        state: "subscription_expired",
        isAllowed: false,
        isLocked: true,
        showTrialBadge: false,
        daysRemaining: 0,
        statusRaw,
        trialEndsAt,
        paidUntil,
        lastPaymentId,
        expiredReason: "subscription",
      };
    }

    return {
      state: "active",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: false,
      daysRemaining:
        paidUntilMs !== null && paidUntilMs > now
          ? Math.max(1, Math.round((paidUntilMs - now) / DAY_MS))
          : null,
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  // Regra 2: subscription_status === 'trial' e trial_ends_at > agora -> liberado com etiqueta discreta
  if (
    statusRaw === "trial" &&
    trialEndsAtMs !== null &&
    trialEndsAtMs > now
  ) {
    const remaining = Math.max(1, Math.round((trialEndsAtMs - now) / DAY_MS));
    return {
      state: "trial",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: true,
      daysRemaining: remaining,
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  // Caso extra: registro sem nenhuma coluna de assinatura preenchida ou dados parciais -> não bloqueia
  const hasAnySubscriptionData =
    Boolean(statusRaw) || trialEndsAtMs !== null || paidUntilMs !== null;
  if (!hasAnySubscriptionData) {
    return {
      state: "unconfigured",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: false,
      daysRemaining: null,
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  // Regra 3: Verifica se há alguma data ainda válida (paid_until > agora ou trial_ends_at > agora)
  const isTrialValid = trialEndsAtMs !== null && trialEndsAtMs > now;
  const isPaidValid = paidUntilMs !== null && paidUntilMs > now;

  if (isPaidValid) {
    return {
      state: "active",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: false,
      daysRemaining: Math.max(1, Math.round((paidUntilMs! - now) / DAY_MS)),
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  if (isTrialValid) {
    return {
      state: "trial",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: true,
      daysRemaining: Math.max(1, Math.round((trialEndsAtMs! - now) / DAY_MS)),
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  // Só bloqueia se is_lifetime !== true, subscription_status !== 'active' e a data de vencimento existir e for < agora
  // (ou se o status vier explicitamente marcado como vencido/expired)
  const hasExpiredDate =
    (paidUntilMs !== null && paidUntilMs < now) ||
    (trialEndsAtMs !== null && trialEndsAtMs < now);
  const isExplicitlyExpiredStatus =
    statusRaw === "expired" || statusRaw === "vencido" || statusRaw === "past_due";

  if (!hasExpiredDate && !isExplicitlyExpiredStatus) {
    return {
      state: "unconfigured",
      isAllowed: true,
      isLocked: false,
      showTrialBadge: false,
      daysRemaining: null,
      statusRaw,
      trialEndsAt,
      paidUntil,
      lastPaymentId,
      expiredReason: null,
    };
  }

  const wasPaidBefore = paidUntilMs !== null || statusRaw === "past_due";
  return {
    state: wasPaidBefore ? "subscription_expired" : "trial_expired",
    isAllowed: false,
    isLocked: true,
    showTrialBadge: false,
    daysRemaining: 0,
    statusRaw,
    trialEndsAt,
    paidUntil,
    lastPaymentId,
    expiredReason: wasPaidBefore ? "subscription" : "trial",
  };
}

export function formatSubscriptionDateBr(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}
