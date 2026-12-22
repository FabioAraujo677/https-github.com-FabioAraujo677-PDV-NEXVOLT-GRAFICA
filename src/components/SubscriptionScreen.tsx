import React, { useState, useEffect, useRef, useCallback } from "react";
import confetti from "canvas-confetti";
import { motion } from "motion/react";
import {
  CheckCircle2,
  CreditCard,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Lock,
  LogOut,
  X,
  Clock,
  Copy,
  Check,
  ExternalLink,
  AlertTriangle,
  Zap,
  Loader2,
} from "lucide-react";
import { CompanyProfile, User } from "../types";
import {
  CompanySubscriptionSnapshot,
  dbActivateCompanySubscription,
  getSuperdb,
  resolveCompanyId,
} from "../superdb";
import {
  MONTHLY_PLAN_PRICE_LABEL,
  SubscriptionAccessInfo,
  formatSubscriptionDateBr,
} from "../utils/subscriptionAccess";
import { playGoalCelebrationMelody } from "../utils/pwaNotifications";

type PaymentMethod = "pix" | "card";

interface PixChargeData {
  paymentId: string;
  status: string;
  amount: number;
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string | null;
  expiresAt: string;
}

interface PreapprovalChargeData {
  preapprovalId: string;
  checkoutUrl: string;
  status: string;
  methodChoice: PaymentMethod;
}

interface SubscriptionScreenProps {
  mode: "lock" | "modal";
  currentUser: User | null;
  company: CompanyProfile;
  accessInfo: SubscriptionAccessInfo;
  initialMethod?: "pix" | "card" | null;
  onSubscriptionVerified: (snapshot: CompanySubscriptionSnapshot) => void;
  onClose?: () => void;
  onLogout?: () => void;
}

const PLAN_BENEFITS = [
  "Frente de Caixa (PDV) completo com Vendas Rápidas",
  "Orçamentos profissionais com cálculo por m² e área de esboço",
  "Controle de Retiradas, saldos pendentes e Fila de Artes",
  "Relatórios financeiros, despesas e acompanhamento de metas",
  "Sincronização em nuvem (SuperDB) para PC, tablet e celular",
  "Central de notificações PWA, lembretes e backup seguro",
];

const SAFE_BASE64_RE = /^[A-Za-z0-9+/=\s]+$/;

function isSafeHttpsUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function getSuperdbBearerToken(): Promise<string | null> {
  try {
    const raw = localStorage.getItem("superdb.auth.session");
    if (raw) {
      const parsed = JSON.parse(raw);
      const token =
        parsed?.access_token ||
        parsed?.data_plane_token ||
        parsed?.session?.access_token ||
        null;
      if (typeof token === "string" && token.length > 10) return token;
    }
  } catch {
    // ignore
  }
  try {
    const client = getSuperdb();
    if (client?.auth) {
      const { data } = await client.auth.getSession();
      const token = data?.session?.access_token;
      if (typeof token === "string" && token.length > 10) return token;
    }
  } catch {
    // ignore
  }
  return null;
}

export function SubscriptionScreen({
  mode,
  currentUser,
  company,
  accessInfo,
  initialMethod = null,
  onSubscriptionVerified,
  onClose,
  onLogout,
}: SubscriptionScreenProps) {
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(initialMethod);
  const initialMethodHandledRef = useRef(false);

  // Renovação Automática Mensal (/preapproval)
  const [autoRenew, setAutoRenew] = useState<boolean>(true);
  const [loadingPreapproval, setLoadingPreapproval] = useState(false);
  const [preapprovalData, setPreapprovalData] = useState<PreapprovalChargeData | null>(null);
  const [preapprovalError, setPreapprovalError] = useState<string | null>(null);
  const [isPollingPreapproval, setIsPollingPreapproval] = useState(false);

  // PIX avulso state
  const [loadingPix, setLoadingPix] = useState(false);
  const [pixData, setPixData] = useState<PixChargeData | null>(null);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copiedPix, setCopiedPix] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [isPollingPix, setIsPollingPix] = useState(false);

  // Card Checkout Pro avulso state
  const [loadingCard, setLoadingCard] = useState(false);
  const [cardCheckoutUrl, setCardCheckoutUrl] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);

  // Manual verification & unlock state
  const [checking, setChecking] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState<{
    type: "success" | "pending" | "error";
    text: string;
  } | null>(null);
  const [unlockedSuccess, setUnlockedSuccess] = useState(false);
  const [unlockedSnapshot, setUnlockedSnapshot] =
    useState<CompanySubscriptionSnapshot | null>(null);

  const pollInFlightRef = useRef(false);
  const unlockedRef = useRef(false);
  const autoEnterTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const enteredSystemRef = useRef(false);

  const companyId = currentUser ? resolveCompanyId(currentUser) : "";

  const clearAutoEnterTimer = useCallback(() => {
    if (autoEnterTimerRef.current) {
      clearTimeout(autoEnterTimerRef.current);
      autoEnterTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearAutoEnterTimer();
    };
  }, [clearAutoEnterTimer]);

  const enterSystemNow = useCallback(
    (snapshotOverride?: CompanySubscriptionSnapshot | null) => {
      clearAutoEnterTimer();
      const targetSnapshot: CompanySubscriptionSnapshot = snapshotOverride ||
        unlockedSnapshot || {
          subscriptionStatus: "active",
          trialEndsAt: accessInfo.trialEndsAt,
          paidUntil:
            accessInfo.paidUntil ||
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          lastPaymentId: accessInfo.lastPaymentId || "",
          found: true,
        };
      if (!enteredSystemRef.current) {
        enteredSystemRef.current = true;
      }
      onSubscriptionVerified(targetSnapshot);
      if (onClose) onClose();
    },
    [
      clearAutoEnterTimer,
      unlockedSnapshot,
      accessInfo.trialEndsAt,
      accessInfo.paidUntil,
      accessInfo.lastPaymentId,
      onSubscriptionVerified,
      onClose,
    ]
  );

  const handleSafeLogout = useCallback(() => {
    clearAutoEnterTimer();
    setIsPollingPix(false);
    if (onLogout) {
      onLogout();
      return;
    }
    try {
      localStorage.removeItem("NUCLEO_CURRENT_USER");
      localStorage.removeItem("superdb.auth.session");
      sessionStorage.clear();
    } catch {
      // ignore
    }
    window.location.replace("/");
  }, [clearAutoEnterTimer, onLogout]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (unlockedSuccess) {
        enterSystemNow();
      } else if (mode === "modal" && onClose) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onClose, unlockedSuccess, enterSystemNow]);

  const completeUnlock = useCallback(
    async (
      snapshot: CompanySubscriptionSnapshot,
      options?: { needsClientDbPersist?: boolean }
    ) => {
      if (unlockedRef.current) return;
      unlockedRef.current = true;

      if (
        options?.needsClientDbPersist &&
        snapshot.paidUntil &&
        snapshot.lastPaymentId
      ) {
        const res = await dbActivateCompanySubscription(currentUser, {
          paidUntil: snapshot.paidUntil,
          lastPaymentId: snapshot.lastPaymentId,
          ...(typeof snapshot.autoRenew === "boolean" ? { autoRenew: snapshot.autoRenew } : {}),
          ...(snapshot.mpPreapprovalId ? { mpPreapprovalId: snapshot.mpPreapprovalId } : {}),
        });
        if (!res.success) {
          unlockedRef.current = false;
          setCheckFeedback({
            type: "error",
            text:
              res.error ||
              "Pagamento aprovado no Mercado Pago, mas houve erro ao salvar no SuperDB. Clique em 'Já paguei / Verificar Liberação'.",
          });
          return;
        }
      }

      const normalizedSnapshot: CompanySubscriptionSnapshot = {
        ...snapshot,
        subscriptionStatus: snapshot.subscriptionStatus || "active",
        paidUntil:
          snapshot.paidUntil ||
          new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        found: true,
      };

      setUnlockedSnapshot(normalizedSnapshot);
      setUnlockedSuccess(true);
      setIsPollingPix(false);
      setIsPollingPreapproval(false);
      const paidLabel = formatSubscriptionDateBr(normalizedSnapshot.paidUntil);
      setCheckFeedback({
        type: "success",
        text: paidLabel
          ? `Pagamento aprovado! Assinatura ativa até ${paidLabel}. Entrando no sistema...`
          : "Pagamento aprovado! Assinatura ativa. Entrando no sistema...",
      });

      playGoalCelebrationMelody();
      try {
        confetti({
          particleCount: 75,
          spread: 85,
          origin: { y: 0.55 },
          zIndex: 1000010,
          disableForReducedMotion: true,
        });
      } catch {
        // ignore
      }

      clearAutoEnterTimer();
      autoEnterTimerRef.current = setTimeout(() => {
        enterSystemNow(normalizedSnapshot);
      }, 1500);
    },
    [currentUser, clearAutoEnterTimer, enterSystemNow]
  );

  // Gerar Assinatura Recorrente Mensal (/api/mercadopago/preapproval) para Cartão ou Pix Automático
  const handleStartPreapproval = useCallback(
    async (methodChoice: PaymentMethod, forceRegenerate = false) => {
      setSelectedMethod(methodChoice);
      setCheckFeedback(null);
      if (preapprovalData && !forceRegenerate) {
        setPreapprovalData((prev) => (prev ? { ...prev, methodChoice } : prev));
        return;
      }
      if (!companyId) {
        setPreapprovalError("Empresa não identificada. Faça login novamente.");
        return;
      }

      setLoadingPreapproval(true);
      setPreapprovalError(null);
      if (forceRegenerate) setPreapprovalData(null);

      try {
        const res = await fetch("/api/mercadopago/preapproval", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId,
            userId: currentUser?.id || "",
            companyName: company.tradingName || currentUser?.name || "Gráfica",
            email: currentUser?.email || "",
            methodChoice,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.preapprovalId || !isSafeHttpsUrl(data?.checkoutUrl)) {
          setPreapprovalError(
            data?.error ||
              "Não foi possível iniciar a assinatura recorrente no Mercado Pago."
          );
          return;
        }
        setPreapprovalData({
          preapprovalId: String(data.preapprovalId),
          checkoutUrl: data.checkoutUrl,
          status: String(data.status || "pending"),
          methodChoice,
        });
      } catch {
        setPreapprovalError("Falha de conexão ao preparar a cobrança automática mensal.");
      } finally {
        setLoadingPreapproval(false);
      }
    },
    [companyId, company.tradingName, currentUser?.email, currentUser?.id, currentUser?.name, preapprovalData]
  );

  // Gerar PIX Instantâneo avulso via API do servidor (/api/mercadopago/pix)
  const handleGeneratePix = useCallback(
    async (forceRegenerate = false) => {
      if (autoRenew) {
        await handleStartPreapproval("pix", forceRegenerate);
        return;
      }
      setSelectedMethod("pix");
      setCheckFeedback(null);
      if (pixData && !forceRegenerate && (secondsLeft === null || secondsLeft > 0)) {
        return;
      }
      if (!companyId) {
        setPixError("Empresa não identificada. Faça login novamente.");
        return;
      }

      setLoadingPix(true);
      setPixError(null);
      if (forceRegenerate) setPixData(null);

      try {
        const res = await fetch("/api/mercadopago/pix", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId,
            userId: currentUser?.id || "",
            companyName: company.tradingName || currentUser?.name || "Gráfica",
            userName: currentUser?.name || company.tradingName || "Cliente",
            email: currentUser?.email || "",
            cpf: company.cnpjCpf || "",
          }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data?.paymentId) {
          setPixError(
            data?.error ||
              "Não foi possível gerar o QR Code PIX no Mercado Pago. Verifique a variável MERCADOPAGO_ACCESS_TOKEN."
          );
          return;
        }

        const safeBase64 =
          typeof data.qrCodeBase64 === "string" &&
          SAFE_BASE64_RE.test(data.qrCodeBase64.trim())
            ? data.qrCodeBase64.replace(/\s+/g, "")
            : "";

        setPixData({
          paymentId: String(data.paymentId),
          status: String(data.status || "pending"),
          amount: Number(data.amount || 24.99),
          qrCode: String(data.qrCode || ""),
          qrCodeBase64: safeBase64,
          ticketUrl: isSafeHttpsUrl(data.ticketUrl) ? data.ticketUrl : null,
          expiresAt: String(
            data.expiresAt || new Date(Date.now() + 30 * 60 * 1000).toISOString()
          ),
        });
      } catch {
        setPixError("Falha de conexão com o servidor ao gerar o PIX.");
      } finally {
        setLoadingPix(false);
      }
    },
    [autoRenew, handleStartPreapproval, companyId, company.tradingName, company.cnpjCpf, currentUser?.email, currentUser?.id, currentUser?.name, pixData, secondsLeft]
  );

  // Gerar checkout de Cartão de Crédito avulso (Mercado Pago Checkout Pro)
  const handleSelectCard = useCallback(
    async (forceRegenerate = false) => {
      if (autoRenew) {
        await handleStartPreapproval("card", forceRegenerate);
        return;
      }
      setSelectedMethod("card");
      setCheckFeedback(null);
      if (cardCheckoutUrl && !forceRegenerate) return;
      if (!companyId) {
        setCardError("Empresa não identificada. Faça login novamente.");
        return;
      }

      setLoadingCard(true);
      setCardError(null);
      try {
        const res = await fetch("/api/mercadopago/card-preference", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId,
            userId: currentUser?.id || "",
            companyName: company.tradingName || currentUser?.name || "Gráfica",
            email: currentUser?.email || "",
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !isSafeHttpsUrl(data?.checkoutUrl)) {
          setCardError(
            data?.error ||
              "Não foi possível gerar o checkout de cartão no Mercado Pago. Verifique a variável MERCADOPAGO_ACCESS_TOKEN."
          );
          return;
        }
        setCardCheckoutUrl(data.checkoutUrl);
      } catch {
        setCardError("Falha de conexão ao preparar o checkout com cartão.");
      } finally {
        setLoadingCard(false);
      }
    },
    [autoRenew, handleStartPreapproval, cardCheckoutUrl, companyId, company.tradingName, currentUser?.email, currentUser?.id, currentUser?.name]
  );

  useEffect(() => {
    if (initialMethodHandledRef.current || !initialMethod) return;
    initialMethodHandledRef.current = true;
    if (initialMethod === "pix") {
      void handleGeneratePix(false);
    } else if (initialMethod === "card") {
      void handleSelectCard(false);
    }
  }, [initialMethod, handleGeneratePix, handleSelectCard]);

  // Contagem regressiva de validade do PIX
  useEffect(() => {
    if (!pixData?.expiresAt || unlockedSuccess) {
      setSecondsLeft(null);
      return;
    }
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(pixData.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [pixData?.expiresAt, unlockedSuccess]);

  // Verificação automática a cada 5 segundos após gerar o PIX
  useEffect(() => {
    if (!pixData?.paymentId || unlockedSuccess || !companyId) {
      setIsPollingPix(false);
      return;
    }

    setIsPollingPix(true);

    const pollStatus = async () => {
      if (pollInFlightRef.current || unlockedRef.current) return;
      pollInFlightRef.current = true;
      try {
        const bearer = await getSuperdbBearerToken();
        const qs = new URLSearchParams({
          companyId,
          ...(currentUser?.id ? { userId: currentUser.id } : {}),
        });
        const res = await fetch(
          `/api/mercadopago/payment/${encodeURIComponent(pixData.paymentId)}?${qs.toString()}`,
          {
            method: "GET",
            headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.approved === true && data?.status === "approved") {
          const paidUntil =
            data.paidUntil ||
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          await completeUnlock(
            {
              subscriptionStatus: "active",
              trialEndsAt: accessInfo.trialEndsAt,
              paidUntil,
              lastPaymentId: String(data.lastPaymentId || pixData.paymentId),
              found: true,
            },
            { needsClientDbPersist: !data.dbUpdatedOnServer }
          );
        }
      } catch {
        // segue tentando no próximo ciclo de 5s
      } finally {
        pollInFlightRef.current = false;
      }
    };

    const interval = setInterval(() => {
      void pollStatus();
    }, 5000);

    return () => {
      clearInterval(interval);
      setIsPollingPix(false);
    };
  }, [
    pixData?.paymentId,
    unlockedSuccess,
    companyId,
    currentUser?.id,
    accessInfo.trialEndsAt,
    completeUnlock,
  ]);

  // Verificação automática a cada 5 segundos após iniciar assinatura recorrente (/preapproval)
  useEffect(() => {
    if (!autoRenew || !preapprovalData?.preapprovalId || unlockedSuccess || !companyId) {
      setIsPollingPreapproval(false);
      return;
    }

    setIsPollingPreapproval(true);
    const pollPreapprovalStatus = async () => {
      if (pollInFlightRef.current || unlockedRef.current) return;
      pollInFlightRef.current = true;
      try {
        const bearer = await getSuperdbBearerToken();
        const qs = new URLSearchParams({
          companyId,
          ...(currentUser?.id ? { userId: currentUser.id } : {}),
        });
        const res = await fetch(
          `/api/mercadopago/preapproval/${encodeURIComponent(preapprovalData.preapprovalId)}?${qs.toString()}`,
          {
            method: "GET",
            headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.approved === true && data?.status === "authorized") {
          const paidUntil =
            data.paidUntil ||
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          await completeUnlock(
            {
              subscriptionStatus: "active",
              trialEndsAt: accessInfo.trialEndsAt,
              paidUntil,
              lastPaymentId: String(data.lastPaymentId || preapprovalData.preapprovalId),
              autoRenew: true,
              mpPreapprovalId: String(data.mpPreapprovalId || preapprovalData.preapprovalId),
              found: true,
            },
            { needsClientDbPersist: !data.dbUpdatedOnServer }
          );
        }
      } catch {
        // segue tentando no próximo ciclo
      } finally {
        pollInFlightRef.current = false;
      }
    };

    const interval = setInterval(() => {
      void pollPreapprovalStatus();
    }, 5000);

    return () => {
      clearInterval(interval);
      setIsPollingPreapproval(false);
    };
  }, [
    autoRenew,
    preapprovalData?.preapprovalId,
    unlockedSuccess,
    companyId,
    currentUser?.id,
    accessInfo.trialEndsAt,
    completeUnlock,
  ]);

  const handleCopyPixCode = async () => {
    if (!pixData?.qrCode) return;
    try {
      await navigator.clipboard.writeText(pixData.qrCode);
      setCopiedPix(true);
      setTimeout(() => setCopiedPix(false), 2500);
    } catch {
      // ignore
    }
  };

  // Botão manual: "Já paguei / Verificar Liberação"
  // REGRA DE SEGURANÇA: Nunca libera por estado local ou datas antigas; exige status === 'approved' ou 'authorized' novo direto da API do Mercado Pago.
  const handleVerifyPayment = async () => {
    if (!currentUser || checking || unlockedSuccess) return;
    setChecking(true);
    setCheckFeedback(null);

    const notFoundMessage =
      "Nenhum pagamento aprovado encontrado ainda. Conclua o Pix ou Cartão acima e aguarde alguns segundos antes de verificar novamente.";

    try {
      const bearer = await getSuperdbBearerToken();
      const authHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
      };

      // 1A. Se há assinatura recorrente (/preapproval) iniciada nesta tela, consulta direto no Mercado Pago via servidor
      if (preapprovalData?.preapprovalId && companyId) {
        const qs = new URLSearchParams({
          companyId,
          ...(currentUser.id ? { userId: currentUser.id } : {}),
        });
        const preRes = await fetch(
          `/api/mercadopago/preapproval/${encodeURIComponent(preapprovalData.preapprovalId)}?${qs.toString()}`,
          {
            method: "GET",
            headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
          }
        );
        const preData = await preRes.json().catch(() => ({}));
        if (preRes.ok && preData?.approved === true && preData?.status === "authorized") {
          const paidUntil =
            preData.paidUntil ||
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          await completeUnlock(
            {
              subscriptionStatus: "active",
              trialEndsAt: accessInfo.trialEndsAt,
              paidUntil,
              lastPaymentId: String(preData.lastPaymentId || preapprovalData.preapprovalId),
              autoRenew: true,
              mpPreapprovalId: String(preData.mpPreapprovalId || preapprovalData.preapprovalId),
              found: true,
            },
            { needsClientDbPersist: !preData.dbUpdatedOnServer }
          );
          return;
        }
      }

      // 1B. Se há um PIX avulso gerado nesta tela, consulta direto na API do Mercado Pago via servidor
      if (pixData?.paymentId && companyId) {
        const qs = new URLSearchParams({
          companyId,
          ...(currentUser.id ? { userId: currentUser.id } : {}),
        });
        const mpRes = await fetch(
          `/api/mercadopago/payment/${encodeURIComponent(pixData.paymentId)}?${qs.toString()}`,
          {
            method: "GET",
            headers: bearer ? { Authorization: `Bearer ${bearer}` } : undefined,
          }
        );
        const mpData = await mpRes.json().catch(() => ({}));
        if (mpRes.ok && mpData?.approved === true && mpData?.status === "approved") {
          const paidUntil =
            mpData.paidUntil ||
            new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
          await completeUnlock(
            {
              subscriptionStatus: "active",
              trialEndsAt: accessInfo.trialEndsAt,
              paidUntil,
              lastPaymentId: String(mpData.lastPaymentId || pixData.paymentId),
              autoRenew: Boolean(mpData.autoRenew),
              mpPreapprovalId: mpData.mpPreapprovalId || null,
              found: true,
            },
            { needsClientDbPersist: !mpData.dbUpdatedOnServer }
          );
          return;
        }
      }

      // 2. Consulta último pagamento aprovado ou assinatura recorrente autorizada e ainda não utilizada no Mercado Pago
      if (companyId) {
        const latestRes = await fetch("/api/mercadopago/check-latest", {
          method: "POST",
          headers: authHeaders,
          body: JSON.stringify({
            companyId,
            userId: currentUser.id,
            email: currentUser.email || "",
            ...(preapprovalData?.preapprovalId ? { preapprovalId: preapprovalData.preapprovalId } : {}),
          }),
        });
        const latestData = await latestRes.json().catch(() => ({}));
        if (
          latestRes.ok &&
          latestData?.approved === true &&
          (latestData?.status === "approved" || latestData?.status === "authorized") &&
          latestData?.paidUntil
        ) {
          await completeUnlock(
            {
              subscriptionStatus: "active",
              trialEndsAt: accessInfo.trialEndsAt,
              paidUntil: latestData.paidUntil,
              lastPaymentId: String(latestData.lastPaymentId || latestData.paymentId || latestData.preapprovalId || ""),
              autoRenew: Boolean(latestData.autoRenew || latestData.status === "authorized"),
              mpPreapprovalId: latestData.mpPreapprovalId || latestData.preapprovalId || null,
              found: true,
            },
            { needsClientDbPersist: !latestData.dbUpdatedOnServer }
          );
          return;
        }
      }

      // 3. Sem pagamento approved/authorized confirmado no Mercado Pago -> mantém conta estritamente BLOQUEADA
      setCheckFeedback({
        type: "pending",
        text: notFoundMessage,
      });
    } catch {
      setCheckFeedback({
        type: "pending",
        text: notFoundMessage,
      });
    } finally {
      setChecking(false);
    }
  };

  const formatCountdown = (secs: number): string => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const isLockMode = mode === "lock";
  const expiredDateLabel =
    accessInfo.expiredReason === "subscription"
      ? formatSubscriptionDateBr(accessInfo.paidUntil)
      : formatSubscriptionDateBr(accessInfo.trialEndsAt);
  const trialEndLabel = formatSubscriptionDateBr(accessInfo.trialEndsAt);

  const titleText = isLockMode
    ? accessInfo.expiredReason === "blocked"
      ? "Acesso Temporariamente Bloqueado"
      : accessInfo.expiredReason === "subscription"
      ? "Assinatura Vencida"
      : "Período de Teste Encerrado"
    : "Ative sua Assinatura Mensal";

  const subtitleText = isLockMode
    ? accessInfo.expiredReason === "blocked"
      ? "Seu acesso foi bloqueado ou aguarda regularização. Conclua o pagamento da assinatura mensal abaixo para liberar imediatamente por 30 dias."
      : accessInfo.expiredReason === "subscription"
      ? `Sua mensalidade venceu${expiredDateLabel ? ` em ${expiredDateLabel}` : ""}. Renove agora para continuar usando o PDV com todos os seus dados preservados.`
      : `Seus 15 dias grátis encerraram${expiredDateLabel ? ` em ${expiredDateLabel}` : ""}. Assine o plano mensal para liberar o acesso imediato e manter todo o histórico da sua gráfica.`
    : `Você está no período de teste grátis${
        accessInfo.daysRemaining
          ? ` (${accessInfo.daysRemaining} ${
              accessInfo.daysRemaining === 1 ? "dia restante" : "dias restantes"
            }${trialEndLabel ? ` • até ${trialEndLabel}` : ""})`
          : ""
      }. Assine agora para garantir acesso contínuo sem interrupções.`;

  return (
    <div
      className={
        isLockMode
          ? "fixed inset-0 z-[99999] bg-[#070b14] text-slate-100 overflow-y-auto flex items-center justify-center p-3 sm:p-6"
          : "fixed inset-0 z-[99999] bg-slate-950/85 backdrop-blur-md text-slate-100 overflow-y-auto flex items-center justify-center p-3 sm:p-6"
      }
      onClick={
        !isLockMode && onClose
          ? (e) => {
              if (e.target === e.currentTarget) onClose();
            }
          : undefined
      }
    >
      {/* Brilhos sutis de fundo */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-24 left-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-[130px]" />
        <div className="absolute -bottom-24 right-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-[130px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="relative w-full max-w-4xl bg-slate-900/95 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto"
      >
        {/* Barra superior de destaque */}
        <div
          className={`h-1.5 w-full ${
            isLockMode
              ? "bg-gradient-to-r from-amber-500 via-rose-500 to-amber-500"
              : "bg-gradient-to-r from-cyan-400 via-emerald-400 to-sky-500"
          }`}
        />

        {/* Botão Fechar / Sair (X) sempre visível no canto superior direito */}
        <button
          type="button"
          onClick={() => {
            if (unlockedSuccess) {
              enterSystemNow();
            } else if (!isLockMode && onClose) {
              onClose();
            } else {
              handleSafeLogout();
            }
          }}
          aria-label={
            unlockedSuccess
              ? "Entrar no sistema"
              : isLockMode
              ? "Sair e voltar para o login"
              : "Fechar janela de assinatura"
          }
          title={
            unlockedSuccess
              ? "Fechar e entrar no sistema"
              : isLockMode
              ? "Fechar e voltar à tela de login"
              : "Fechar janela de assinatura"
          }
          className="absolute top-4 right-4 z-20 p-2 rounded-xl bg-slate-800/90 hover:bg-rose-500/20 text-slate-300 hover:text-white border border-slate-700 hover:border-rose-400/50 cursor-pointer transition-all active:scale-95 shadow-lg"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="p-5 sm:p-8 space-y-6">
          {/* Cabeçalho */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pr-0 sm:pr-10">
            <div className="flex items-start gap-3.5">
              <div
                className={`p-3 rounded-2xl border shrink-0 ${
                  isLockMode
                    ? "bg-amber-500/10 border-amber-500/35 text-amber-400"
                    : "bg-cyan-500/10 border-cyan-500/35 text-cyan-400"
                }`}
              >
                {isLockMode ? (
                  <Lock className="h-6 w-6" />
                ) : (
                  <Sparkles className="h-6 w-6" />
                )}
              </div>
              <div className="space-y-1">
                <span
                  className={`inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-0.5 rounded-md border ${
                    isLockMode
                      ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                      : "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                  }`}
                >
                  {isLockMode ? (
                    <>
                      <AlertTriangle className="h-3 w-3" />
                      Período de Teste Encerrado / Assinatura Vencida
                    </>
                  ) : (
                    <>
                      <Clock className="h-3 w-3" />
                      Plano Profissional • 15 Dias Grátis
                    </>
                  )}
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {titleText}
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-2xl">
                  {subtitleText}
                </p>
              </div>
            </div>
          </div>

          {/* Grid principal: Benefícios & Preço | Pagamento Mercado Pago */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Coluna Esquerda: Valor fixo + Benefícios */}
            <div className="lg:col-span-5 bg-slate-950/90 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-5">
              <div className="space-y-4">
                <div className="pb-4 border-b border-slate-800/80">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                    Plano Único Completo
                  </p>
                  <div className="flex items-baseline gap-1.5 mt-1.5">
                    <span className="text-4xl font-black text-white tracking-tight font-mono">
                      {MONTHLY_PLAN_PRICE_LABEL}
                    </span>
                    <span className="text-sm font-semibold text-slate-400">
                      /mês
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-400 font-semibold mt-1.5 flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    Liberação imediata por 30 dias via Mercado Pago
                  </p>
                </div>

                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    Tudo incluído na assinatura:
                  </p>
                  <ul className="space-y-2">
                    {PLAN_BENEFITS.map((benefit) => (
                      <li
                        key={benefit}
                        className="flex items-start gap-2 text-xs text-slate-300 leading-snug"
                      >
                        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800/80 text-[11px] text-slate-400 space-y-1">
                <p className="truncate">
                  Empresa:{" "}
                  <strong className="text-slate-200">
                    {company.tradingName || currentUser?.name || "Sua Gráfica"}
                  </strong>
                </p>
                {currentUser?.email && (
                  <p className="truncate font-mono text-[10px] text-slate-500">
                    {currentUser.email}
                  </p>
                )}
              </div>
            </div>

            {/* Coluna Direita: PIX QR Code em tempo real + Cartão Mercado Pago */}
            <div className="lg:col-span-7 bg-slate-950/70 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-4">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-white">
                    Escolha a forma de pagamento
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Valor fixo de {MONTHLY_PLAN_PRICE_LABEL}/mês processado com segurança pelo Mercado Pago.
                  </p>
                </div>

                {/* Seletor de Renovação Automática Mensal */}
                <label
                  className={`flex items-start gap-3 p-3.5 rounded-2xl border cursor-pointer transition-all select-none ${
                    autoRenew
                      ? "bg-emerald-500/10 border-emerald-400/50 shadow-[0_0_20px_rgba(16,185,129,0.08)]"
                      : "bg-slate-900/70 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div className="pt-0.5 shrink-0">
                    <input
                      type="checkbox"
                      checked={autoRenew}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setAutoRenew(checked);
                        setCheckFeedback(null);
                        setSelectedMethod(null);
                      }}
                      className="sr-only"
                    />
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                        autoRenew
                          ? "bg-emerald-500 border-emerald-400 text-slate-950"
                          : "bg-slate-950 border-slate-600 text-transparent"
                      }`}
                    >
                      <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </span>
                  </div>
                  <div className="space-y-1 min-w-0">
                    <p className="text-xs sm:text-[13px] font-extrabold text-white leading-snug">
                      Ativar cobrança automática todo mês ({MONTHLY_PLAN_PRICE_LABEL}/mês)
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Evite bloqueios: o sistema renova automaticamente a cada 30 dias no seu Cartão de Crédito ou Pix Automático. Você pode cancelar quando quiser.
                    </p>
                  </div>
                </label>

                {/* Botões PIX e Cartão */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => void handleGeneratePix(false)}
                    disabled={loadingPix || loadingPreapproval || unlockedSuccess}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 disabled:opacity-60 ${
                      selectedMethod === "pix"
                        ? "bg-emerald-500/15 border-emerald-400 shadow-lg shadow-emerald-500/10"
                        : "bg-slate-900/90 border-slate-800 hover:border-emerald-500/50 hover:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                        {(autoRenew ? loadingPreapproval && selectedMethod === "pix" : loadingPix) ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <QrCode className="h-5 w-5" />
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold uppercase">
                        <Zap className="h-2.5 w-2.5" />
                        {autoRenew ? "Pix Automático" : "Na hora"}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-white">
                        Pagar com PIX Instantâneo
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {autoRenew
                          ? `Assinatura recorrente • ${MONTHLY_PLAN_PRICE_LABEL}/mês`
                          : `QR Code e Copia e Cola • ${MONTHLY_PLAN_PRICE_LABEL}`}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleSelectCard(false)}
                    disabled={loadingCard || loadingPreapproval || unlockedSuccess}
                    className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col gap-2 disabled:opacity-60 ${
                      selectedMethod === "card"
                        ? "bg-sky-500/15 border-sky-400 shadow-lg shadow-sky-500/10"
                        : "bg-slate-900/90 border-slate-800 hover:border-sky-500/50 hover:bg-slate-900"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="p-2 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-400">
                        {(autoRenew ? loadingPreapproval && selectedMethod === "card" : loadingCard) ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <CreditCard className="h-5 w-5" />
                        )}
                      </div>
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9px] font-extrabold uppercase">
                        {autoRenew ? "Recorrente MP" : "Mercado Pago"}
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-extrabold text-white">
                        Cartão de Crédito
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {autoRenew
                          ? `Cobrança mensal automática • ${MONTHLY_PLAN_PRICE_LABEL}/mês`
                          : `Checkout seguro • ${MONTHLY_PLAN_PRICE_LABEL}/mês`}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Painel Assinatura Recorrente (/preapproval — Cartão de Crédito ou Pix Automático) */}
                {autoRenew && selectedMethod !== null && (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/30 via-slate-950 to-sky-950/25 border border-emerald-500/35 space-y-3">
                    {loadingPreapproval ? (
                      <div className="py-6 flex flex-col items-center justify-center gap-2 text-emerald-300 text-xs font-semibold">
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <span>Preparando assinatura com renovação automática no Mercado Pago...</span>
                      </div>
                    ) : preapprovalError ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2 text-xs text-rose-300 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{preapprovalError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleStartPreapproval(selectedMethod, true)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          Tentar gerar assinatura novamente
                        </button>
                      </div>
                    ) : preapprovalData?.checkoutUrl ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                            <RefreshCw className="h-3.5 w-3.5" />
                            Renovação Automática Mensal ({MONTHLY_PLAN_PRICE_LABEL}/mês)
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            #{preapprovalData.preapprovalId.slice(0, 12)}
                          </span>
                        </div>

                        <p className="text-xs text-slate-200 leading-relaxed">
                          Clique no botão abaixo para autorizar sua assinatura mensal via{" "}
                          <strong className="text-white">
                            {preapprovalData.methodChoice === "pix"
                              ? "Pix Automático ou Cartão de Crédito"
                              : "Cartão de Crédito ou Pix Automático"}
                          </strong>{" "}
                          no ambiente seguro do <strong className="text-emerald-300">Mercado Pago</strong>. Após concluir, esta tela será liberada automaticamente (ou clique em <strong className="text-white">Já paguei / Verificar Liberação</strong>).
                        </p>

                        <div className="flex flex-wrap items-center gap-2">
                          <a
                            href={preapprovalData.checkoutUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 min-w-[220px] py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/15 transition-colors"
                          >
                            {preapprovalData.methodChoice === "pix" ? (
                              <QrCode className="h-4 w-4" />
                            ) : (
                              <CreditCard className="h-4 w-4" />
                            )}
                            <span>Ativar Assinatura Automática — {MONTHLY_PLAN_PRICE_LABEL}/mês</span>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>

                          <button
                            type="button"
                            onClick={() => void handleStartPreapproval(selectedMethod, true)}
                            className="py-3 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                          >
                            Novo Link
                          </button>
                        </div>

                        {isPollingPreapproval && !unlockedSuccess && (
                          <div className="flex items-center gap-2 text-[11px] text-emerald-300/90 font-medium pt-0.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                            <span>
                              Aguardando autorização da assinatura automática no Mercado Pago (verificação a cada 5s)...
                            </span>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Painel PIX avulso ao vivo */}
                {!autoRenew && selectedMethod === "pix" && (
                  <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/30 space-y-3">
                    {loadingPix ? (
                      <div className="py-8 flex flex-col items-center justify-center gap-2.5 text-emerald-300 text-xs font-semibold">
                        <Loader2 className="h-7 w-7 animate-spin" />
                        <span>Gerando QR Code PIX de {MONTHLY_PLAN_PRICE_LABEL} no Mercado Pago...</span>
                      </div>
                    ) : pixError ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2 text-xs text-rose-300 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{pixError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleGeneratePix(true)}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          Tentar gerar PIX novamente
                        </button>
                      </div>
                    ) : pixData ? (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                            <QrCode className="h-4 w-4" />
                            Escaneie o QR Code ou copie o código PIX
                          </span>
                          {secondsLeft !== null && (
                            <span
                              className={`font-mono font-bold px-2 py-0.5 rounded border ${
                                secondsLeft > 0
                                  ? "bg-slate-950 border-slate-800 text-slate-300"
                                  : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                              }`}
                            >
                              {secondsLeft > 0
                                ? `Expira em ${formatCountdown(secondsLeft)}`
                                : "PIX expirado"}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          {pixData.qrCodeBase64 && (
                            <div className="p-2.5 bg-white rounded-2xl shadow-lg shrink-0">
                              <img
                                src={`data:image/png;base64,${pixData.qrCodeBase64}`}
                                alt="QR Code PIX Mercado Pago R$ 24,99"
                                className="w-40 h-40 object-contain block"
                              />
                            </div>
                          )}

                          <div className="w-full min-w-0 space-y-2.5">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                                PIX Copia e Cola ({MONTHLY_PLAN_PRICE_LABEL})
                              </label>
                              <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[10px] font-mono text-slate-200 break-all max-h-20 overflow-y-auto select-all">
                                {pixData.qrCode}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleCopyPixCode()}
                                className="flex-1 min-w-[150px] py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                              >
                                {copiedPix ? (
                                  <>
                                    <Check className="h-4 w-4" />
                                    <span>Código Copiado!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-4 w-4" />
                                    <span>Copiar Código PIX</span>
                                  </>
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => void handleGeneratePix(true)}
                                title="Gerar novo QR Code PIX"
                                className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                              >
                                Novo PIX
                              </button>
                            </div>

                            {isPollingPix && !unlockedSuccess && (
                              <div className="flex items-center gap-2 text-[11px] text-emerald-300/90 font-medium pt-0.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
                                <span>
                                  Verificando aprovação automaticamente a cada 5s...
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        {pixData.ticketUrl && (
                          <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400">
                            <span className="font-mono">
                              ID Pagamento: #{pixData.paymentId}
                            </span>
                            <a
                              href={pixData.ticketUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 font-semibold"
                            >
                              <span>Abrir comprovante PIX</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Painel Cartão de Crédito avulso (Mercado Pago Checkout Pro) */}
                {!autoRenew && selectedMethod === "card" && (
                  <div className="p-4 rounded-2xl bg-sky-950/25 border border-sky-500/30 space-y-3">
                    {loadingCard ? (
                      <div className="py-6 flex flex-col items-center justify-center gap-2 text-sky-300 text-xs font-semibold">
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <span>Preparando checkout seguro no Mercado Pago...</span>
                      </div>
                    ) : cardError ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2 text-xs text-rose-300 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                          <span>{cardError}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSelectCard(true)}
                          className="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 text-xs font-bold cursor-pointer transition-colors"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    ) : cardCheckoutUrl ? (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-200 leading-relaxed">
                          Seu link de pagamento no <strong className="text-white">Mercado Pago</strong> de{" "}
                          <strong className="text-sky-300">{MONTHLY_PLAN_PRICE_LABEL}</strong> está pronto. Após concluir o pagamento no cartão, volte para esta tela e clique em{" "}
                          <strong className="text-white">Já paguei / Verificar Liberação</strong>.
                        </p>
                        <a
                          href={cardCheckoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-3 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-extrabold uppercase tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-sky-500/15 transition-colors"
                        >
                          <CreditCard className="h-4 w-4" />
                          <span>Pagar com Cartão — {MONTHLY_PLAN_PRICE_LABEL}</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Feedback da verificação */}
                {checkFeedback && (
                  <div
                    className={`p-3 rounded-xl border text-xs font-semibold flex items-start gap-2.5 ${
                      checkFeedback.type === "success"
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                        : checkFeedback.type === "error"
                        ? "bg-rose-500/15 border-rose-500/40 text-rose-300"
                        : "bg-amber-500/10 border-amber-500/35 text-amber-200"
                    }`}
                  >
                    {checkFeedback.type === "success" ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <span>{checkFeedback.text}</span>
                  </div>
                )}
              </div>

              {/* Ação principal: Já paguei / Verificar Liberação | Entrar no Sistema */}
              <div className="space-y-2.5 pt-3 border-t border-slate-800/80">
                <button
                  type="button"
                  onClick={() => {
                    if (unlockedSuccess) {
                      enterSystemNow();
                    } else {
                      void handleVerifyPayment();
                    }
                  }}
                  disabled={unlockedSuccess ? false : checking}
                  className={`w-full py-3.5 px-5 rounded-2xl font-black text-xs sm:text-sm uppercase tracking-wide flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.99] disabled:opacity-65 ${
                    unlockedSuccess
                      ? "bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-slate-950 shadow-[0_0_28px_rgba(16,185,129,0.5)] ring-2 ring-emerald-300/60"
                      : "bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 shadow-xl shadow-cyan-500/15"
                  }`}
                >
                  {checking ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Verificando pagamento...</span>
                    </>
                  ) : unlockedSuccess ? (
                    <>
                      <CheckCircle2 className="h-5 w-5" />
                      <span>ASSINATURA LIBERADA! (ENTRAR NO SISTEMA)</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4" />
                      <span>Já paguei / Verificar Liberação</span>
                    </>
                  )}
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {unlockedSuccess
                      ? "Redirecionando automaticamente... ou clique no botão verde acima."
                      : "Libera 30 dias automaticamente após aprovação."}
                  </span>

                  <div className="flex items-center gap-3">
                    {!isLockMode && onClose && !unlockedSuccess && (
                      <button
                        type="button"
                        onClick={onClose}
                        className="inline-flex items-center gap-1 text-slate-400 hover:text-white font-semibold cursor-pointer transition-colors"
                      >
                        Continuar no teste grátis
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        handleSafeLogout();
                      }}
                      className="inline-flex items-center gap-1.5 text-slate-400 hover:text-rose-300 font-semibold cursor-pointer transition-colors"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      <span>Sair da conta</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
