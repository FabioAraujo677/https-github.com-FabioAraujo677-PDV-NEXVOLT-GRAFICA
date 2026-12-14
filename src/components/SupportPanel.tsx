import React, { useEffect, useState, useRef, useCallback } from "react";
import {
  Mic,
  Square,
  Send,
  Clock,
  MessageSquare,
  CheckCircle2,
  RefreshCw,
  Image as ImageIcon,
  Trash2,
  UploadCloud,
  X,
  FileText,
  Headphones,
  AlertCircle,
  Volume2,
  Sparkles,
  BookOpen,
  CreditCard,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { generateSystemManualPdf } from "../utils/systemManualPdf";
import { motion, AnimatePresence } from "motion/react";
import { User, CompanyProfile } from "../types";
import { resolveCompanyId } from "../superdb";
import {
  MONTHLY_PLAN_PRICE_LABEL,
  SubscriptionAccessInfo,
  evaluateCompanySubscriptionAccess,
  formatSubscriptionDateBr,
} from "../utils/subscriptionAccess";
import {
  SupportMessageFormat,
  SupportMessageRecord,
  createSupportMessage,
  fetchClientSupportMessages,
  isSafeSupportMediaUrl,
} from "../utils/supportMessagesDb";
import { dedupeById } from "../utils/dedupe";

interface SupportPanelProps {
  currentUser: User;
  company?: CompanyProfile | null;
  subscriptionAccess?: SubscriptionAccessInfo;
  onOpenCheckout?: (method?: "pix" | "card") => void;
  addToast: (
    message: string,
    type: "success" | "error" | "info" | "warning"
  ) => void;
}

export function SupportPanel({
  currentUser,
  company,
  subscriptionAccess,
  onOpenCheckout,
  addToast,
}: SupportPanelProps) {
  const companyId = resolveCompanyId(currentUser) || currentUser.id;
  const companyDisplayName =
    company?.tradingName?.trim() ||
    currentUser.name?.trim() ||
    currentUser.username?.trim() ||
    "Minha Gráfica";

  // Estado do formulário (sempre aberto direto para o cliente)
  const [subject, setSubject] = useState("");
  const [format, setFormat] = useState<SupportMessageFormat>("text");
  const [messageText, setMessageText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [generatingManual, setGeneratingManual] = useState(false);
  const [formBanner, setFormBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Gravação de áudio
  const [isRecording, setIsRecording] = useState(false);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Upload de imagem
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Histórico da gráfica
  const [messages, setMessages] = useState<SupportMessageRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Lightbox para visualizar imagem em tela cheia
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadHistory = useCallback(
    async (silent = false) => {
      if (!silent) setLoadingHistory(true);
      const res = await fetchClientSupportMessages({
        companyId,
        userId: currentUser.id,
      });
      setMessages(dedupeById(res.messages || []));
      setHistoryError(res.error || null);
      if (!silent) setLoadingHistory(false);
    },
    [companyId, currentUser.id]
  );

  useEffect(() => {
    void loadHistory(false);
    // Atualiza o histórico a cada 20s para refletir respostas do Master automaticamente
    const interval = setInterval(() => {
      void loadHistory(true);
    }, 20000);
    return () => clearInterval(interval);
  }, [loadHistory]);

  // Limpeza ao desmontar
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [audioPreviewUrl, imagePreviewUrl]);

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60)
      .toString()
      .padStart(2, "0");
    const s = (secs % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const handleDiscardRecording = () => {
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioBlob(null);
    setAudioPreviewUrl(null);
    setRecordingSeconds(0);
  };

  const handleStartRecording = async () => {
    setFormBanner(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = "Seu navegador não suporta gravação de áudio.";
      setFormBanner({ type: "error", text: msg });
      addToast(msg, "warning");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
        setAudioBlob(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      const msg =
        "Permissão de microfone negada. Libere o microfone no navegador para gravar áudio.";
      setFormBanner({ type: "error", text: msg });
      addToast(msg, "warning");
    }
  };

  const handleStopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
  };

  const handleSelectImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormBanner(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      const msg = "Selecione um arquivo de imagem válido (PNG, JPG ou WEBP).";
      setFormBanner({ type: "error", text: msg });
      addToast(msg, "warning");
      return;
    }
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(URL.createObjectURL(file));
  };

  const handleDiscardImage = () => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(null);
    setImagePreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormBanner(null);

    if (isRecording) {
      handleStopRecording();
      setFormBanner({
        type: "error",
        text: "A gravação foi parada. Revise o áudio e clique em Enviar Mensagem.",
      });
      return;
    }

    const cleanSubject = subject.trim();
    if (!cleanSubject) {
      setFormBanner({ type: "error", text: "Informe o assunto da mensagem." });
      return;
    }
    if (format === "text" && !messageText.trim()) {
      setFormBanner({
        type: "error",
        text: "Digite sua mensagem antes de enviar.",
      });
      return;
    }
    if (format === "audio" && !audioBlob) {
      setFormBanner({
        type: "error",
        text: "Grave um áudio antes de enviar.",
      });
      return;
    }
    if (format === "image" && !imageFile) {
      setFormBanner({
        type: "error",
        text: "Selecione uma imagem antes de enviar.",
      });
      return;
    }

    setSubmitting(true);
    const res = await createSupportMessage({
      companyId,
      userId: currentUser.id,
      companyName: companyDisplayName,
      userName: currentUser.name || currentUser.username || companyDisplayName,
      userEmail: currentUser.email || "",
      subject: cleanSubject,
      message: messageText.trim(),
      format,
      audioBlob: format === "audio" ? audioBlob : null,
      imageFile: format === "image" ? imageFile : null,
    });
    setSubmitting(false);

    if (!res.success) {
      const errMsg =
        res.error || "Não foi possível enviar sua mensagem para o suporte.";
      setFormBanner({ type: "error", text: errMsg });
      addToast(errMsg, "error");
      return;
    }

    setSubject("");
    setMessageText("");
    handleDiscardRecording();
    handleDiscardImage();
    setFormat("text");
    setFormBanner({
      type: "success",
      text: "Mensagem enviada com sucesso! Assim que o suporte responder, a resposta aparecerá no seu histórico ao lado.",
    });
    addToast("Mensagem enviada ao suporte com sucesso!", "success");
    await loadHistory(true);
  };

  const pendingCount = messages.filter((m) => m.status === "pending").length;
  const answeredCount = messages.filter((m) => m.status === "answered").length;

  const resolvedAccess =
    subscriptionAccess || evaluateCompanySubscriptionAccess(company);
  const isLifetimePlan = Boolean(
    company?.isLifetime ||
      company?.is_lifetime ||
      resolvedAccess.statusRaw === "lifetime" ||
      resolvedAccess.statusRaw === "vitalicio"
  );
  const subscriptionStatusBadge = isLifetimePlan
    ? {
        label: "Ativa · Vitalícia",
        detail: "Acesso permanente sem vencimento",
        badgeClass:
          "bg-purple-500/15 text-purple-300 border-purple-500/40",
      }
    : resolvedAccess.state === "active" || resolvedAccess.state === "master"
    ? {
        label: "Ativa",
        detail: resolvedAccess.paidUntil
          ? `Assinatura válida até ${formatSubscriptionDateBr(resolvedAccess.paidUntil) || ""}`
          : "Mensalidade em dia",
        badgeClass:
          "bg-emerald-500/15 text-emerald-300 border-emerald-500/40",
      }
    : resolvedAccess.state === "trial" || resolvedAccess.state === "unconfigured"
    ? {
        label: "Em Teste",
        detail:
          resolvedAccess.daysRemaining !== null
            ? `${resolvedAccess.daysRemaining} ${
                resolvedAccess.daysRemaining === 1
                  ? "dia restante"
                  : "dias restantes"
              }${
                resolvedAccess.trialEndsAt
                  ? ` (até ${formatSubscriptionDateBr(resolvedAccess.trialEndsAt) || ""})`
                  : ""
              }`
            : "Período de avaliação gratuita",
        badgeClass:
          "bg-cyan-500/15 text-cyan-300 border-cyan-500/40",
      }
    : {
        label: "Vencida",
        detail: "Renove agora para manter ou liberar o acesso",
        badgeClass:
          "bg-rose-500/15 text-rose-300 border-rose-500/40",
      };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-2.5 sm:px-4 md:px-6 py-4 md:py-6 space-y-5">
      {/* CABEÇALHO DO SUPORTE / PAGAMENTO */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 border border-violet-500/25 p-5 md:p-6 shadow-2xl">
        <div className="pointer-events-none absolute -top-20 -right-20 w-64 h-64 rounded-full bg-violet-500/15 blur-[90px]" />
        <div className="pointer-events-none absolute -bottom-20 -left-20 w-64 h-64 rounded-full bg-cyan-500/10 blur-[90px]" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-violet-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300 shadow-[0_0_20px_rgba(139,92,246,0.25)] shrink-0">
              <Headphones className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl md:text-2xl font-black text-white uppercase tracking-tight">
                Suporte / Pagamento
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                Envie dúvidas, sugestões ou gerencie sua assinatura de{" "}
                <span className="text-violet-300 font-semibold">{companyDisplayName}</span>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <button
              type="button"
              disabled={generatingManual}
              onClick={async () => {
                if (generatingManual) return;
                setGeneratingManual(true);
                try {
                  await generateSystemManualPdf(company);
                } catch (err: any) {
                  addToast(
                    err?.message || "Erro ao gerar o Manual em PDF.",
                    "error"
                  );
                } finally {
                  setGeneratingManual(false);
                }
              }}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 via-violet-500 to-fuchsia-500 hover:from-cyan-400 hover:via-violet-400 hover:to-fuchsia-400 text-white font-black text-xs shadow-[0_0_20px_rgba(6,182,212,0.35)] border border-cyan-300/40 active:scale-95 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              title="Baixar Manual Oficial Ilustrado em PDF (Modo Escuro Neon)"
            >
              <BookOpen className={`h-4 w-4 shrink-0 ${generatingManual ? "animate-pulse" : ""}`} />
              <span>
                {generatingManual
                  ? "Gerando Manual PDF..."
                  : "📖 Baixar Manual do Sistema (PDF)"}
              </span>
            </button>
            <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300">
              {pendingCount} {pendingCount === 1 ? "pendente" : "pendentes"}
            </span>
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              {answeredCount} {answeredCount === 1 ? "respondida" : "respondidas"}
            </span>
          </div>
        </div>
      </div>

      {/* CARD DE ASSINATURA / PAGAMENTO (PIX & CARTÃO) */}
      <div className="relative overflow-hidden rounded-3xl bg-slate-900/75 backdrop-blur-xl border border-cyan-500/25 p-5 md:p-6 shadow-xl">
        <div className="pointer-events-none absolute -top-16 right-10 w-52 h-52 rounded-full bg-emerald-500/10 blur-[80px]" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.2)] shrink-0">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                  Assinatura / Pagamento
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-black uppercase tracking-wider ${subscriptionStatusBadge.badgeClass}`}
                >
                  {subscriptionStatusBadge.label}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {subscriptionStatusBadge.detail}
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:gap-4 shrink-0">
            <div className="px-4 py-2 rounded-2xl bg-slate-950/90 border border-slate-800 flex items-baseline gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Mensalidade:
              </span>
              <span className="text-lg sm:text-xl font-black text-emerald-400 font-mono">
                {MONTHLY_PLAN_PRICE_LABEL}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">/mês</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenCheckout?.("pix")}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_18px_rgba(16,185,129,0.28)] transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <QrCode className="h-4 w-4 shrink-0" />
                <span>Pagar com PIX</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenCheckout?.("card")}
                className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-[0_0_18px_rgba(6,182,212,0.28)] border border-cyan-300/30 transition-all cursor-pointer active:scale-95 whitespace-nowrap"
              >
                <CreditCard className="h-4 w-4 shrink-0" />
                <span>Pagar com Cartão</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* GRADE PRINCIPAL: FORMULÁRIO À ESQUERDA + HISTÓRICO À DIREITA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* COLUNA ESQUERDA: FORMULÁRIO DE ENVIO */}
        <div className="lg:col-span-5 rounded-3xl bg-slate-900/70 backdrop-blur-xl border border-slate-800 p-5 md:p-6 shadow-xl space-y-5">
          <div className="flex items-center gap-2.5 border-b border-slate-800 pb-3.5">
            <MessageSquare className="h-5 w-5 text-violet-400" />
            <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
              Nova Mensagem
            </h2>
          </div>

          <AnimatePresence>
            {formBanner && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className={`rounded-2xl border p-3.5 text-xs sm:text-sm flex items-start justify-between gap-2.5 ${
                  formBanner.type === "error"
                    ? "bg-rose-950/80 border-rose-500/40 text-rose-200"
                    : "bg-emerald-950/80 border-emerald-500/40 text-emerald-200"
                }`}
              >
                <div className="flex items-start gap-2 leading-relaxed">
                  {formBanner.type === "error" ? (
                    <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <span>{formBanner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setFormBanner(null)}
                  className="p-0.5 rounded hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Assunto */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400">
                Assunto *
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex: Dúvida sobre fechamento de caixa, erro na impressão..."
                className="w-full bg-slate-950 border border-slate-800 focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition-colors"
              />
            </div>

            {/* Formato: Texto / Áudio / Imagem */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400">
                Formato
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "text", label: "Texto", icon: FileText },
                    { id: "audio", label: "Áudio", icon: Mic },
                    { id: "image", label: "Imagem", icon: ImageIcon },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = format === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        if (isRecording) handleStopRecording();
                        setFormat(opt.id);
                        setFormBanner(null);
                      }}
                      className={`py-2.5 px-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        active
                          ? "bg-violet-500/20 text-violet-200 border-violet-400/70 shadow-[0_0_14px_rgba(139,92,246,0.2)]"
                          : "bg-slate-950 text-slate-400 border-slate-800 hover:border-slate-700 hover:text-slate-200"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Conteúdo conforme formato */}
            {format === "audio" && (
              <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-4 space-y-3">
                {!audioPreviewUrl ? (
                  <div className="flex flex-col items-center gap-3 py-2">
                    <div className="text-xs font-mono text-slate-400">
                      {isRecording
                        ? `Gravando áudio... ${formatTimer(recordingSeconds)}`
                        : "Clique abaixo para gravar sua mensagem de voz"}
                    </div>
                    {!isRecording ? (
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-rose-600/25 cursor-pointer"
                      >
                        <Mic className="h-4 w-4" />
                        Iniciar Gravação
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleStopRecording}
                        className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-2 animate-pulse cursor-pointer"
                      >
                        <Square className="h-4 w-4 fill-current" />
                        Parar Gravação
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs text-emerald-300 font-bold">
                      <span className="flex items-center gap-1.5">
                        <Volume2 className="h-4 w-4" />
                        Áudio gravado ({formatTimer(recordingSeconds)})
                      </span>
                      <button
                        type="button"
                        onClick={handleDiscardRecording}
                        className="text-rose-400 hover:text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Descartar
                      </button>
                    </div>
                    <audio src={audioPreviewUrl} controls className="w-full h-9" />
                  </div>
                )}
              </div>
            )}

            {format === "image" && (
              <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-4 space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleSelectImage}
                  className="hidden"
                />
                {!imagePreviewUrl ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-6 border-2 border-dashed border-slate-700 hover:border-violet-500/60 rounded-xl flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-violet-200 transition-colors cursor-pointer"
                  >
                    <UploadCloud className="h-7 w-7 text-violet-400" />
                    <span className="text-xs font-bold">
                      Clique para selecionar um print ou foto
                    </span>
                    <span className="text-[10px] text-slate-500">
                      PNG, JPG ou WEBP (até 10 MB)
                    </span>
                  </button>
                ) : (
                  <div className="space-y-2">
                    <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
                      <img
                        src={imagePreviewUrl}
                        alt="Prévia do anexo"
                        className="w-full max-h-52 object-contain"
                      />
                      <button
                        type="button"
                        onClick={handleDiscardImage}
                        className="absolute top-2 right-2 p-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white shadow cursor-pointer"
                        title="Remover imagem"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate font-mono">
                      {imageFile?.name}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Mensagem (obrigatória em Texto; observação opcional em Áudio/Imagem) */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400">
                {format === "text" ? "Mensagem *" : "Observação (opcional)"}
              </label>
              <textarea
                rows={format === "text" ? 5 : 3}
                required={format === "text"}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={
                  format === "text"
                    ? "Descreva sua dúvida ou solicitação com detalhes..."
                    : "Adicione algum detalhe extra se desejar..."
                }
                className="w-full bg-slate-950 border border-slate-800 focus:border-violet-500 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none transition-colors resize-y"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs sm:text-sm font-black uppercase tracking-wider shadow-lg shadow-violet-600/25 flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <RefreshCw className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              {submitting ? "Enviando..." : "Enviar Mensagem"}
            </button>
          </form>
        </div>

        {/* COLUNA DIREITA: HISTÓRICO DE MENSAGENS DA GRÁFICA */}
        <div className="lg:col-span-7 rounded-3xl bg-slate-900/70 backdrop-blur-xl border border-slate-800 p-5 md:p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <Clock className="h-5 w-5 text-cyan-400" />
              <h2 className="text-sm sm:text-base font-black text-white uppercase tracking-wide">
                Histórico de Mensagens ({messages.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void loadHistory(false)}
              disabled={loadingHistory}
              className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-500/50 text-xs font-bold text-slate-300 hover:text-cyan-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingHistory ? "animate-spin" : ""}`}
              />
              Atualizar
            </button>
          </div>

          {historyError && (
            <div className="rounded-2xl bg-rose-950/70 border border-rose-500/40 p-3.5 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>{historyError}</span>
            </div>
          )}

          {loadingHistory ? (
            <div className="py-16 text-center text-slate-400 text-sm">
              <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-violet-400" />
              Carregando histórico do suporte...
            </div>
          ) : messages.length === 0 ? (
            <div className="py-16 text-center space-y-2 rounded-2xl bg-slate-950/50 border border-dashed border-slate-800">
              <Headphones className="h-8 w-8 text-slate-600 mx-auto" />
              <p className="text-sm font-bold text-slate-400">
                Nenhuma mensagem enviada ainda
              </p>
              <p className="text-xs text-slate-500">
                Use o formulário ao lado para abrir seu primeiro chamado de
                suporte.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5 max-h-[680px] overflow-y-auto pr-1">
              {messages.map((item) => {
                const isAnswered = item.status === "answered";
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                      isAnswered
                        ? "bg-slate-950/75 border-emerald-500/30"
                        : "bg-slate-950/75 border-amber-500/30"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white break-words">
                          {item.subject}
                        </h3>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 font-mono mt-0.5">
                          <span>
                            {new Date(item.created_at).toLocaleString("pt-BR")}
                          </span>
                          <span>·</span>
                          <span className="uppercase text-slate-400">
                            {item.format === "audio"
                              ? "Áudio"
                              : item.format === "image"
                              ? "Imagem"
                              : "Texto"}
                          </span>
                        </div>
                      </div>

                      {isAnswered ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 text-[10px] font-black uppercase tracking-wider shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Respondido
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/40 text-[10px] font-black uppercase tracking-wider shrink-0">
                          <Clock className="h-3.5 w-3.5" />
                          Pendente
                        </span>
                      )}
                    </div>

                    {item.message && (
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed whitespace-pre-wrap bg-slate-900/70 rounded-xl p-3 border border-slate-800/80">
                        {item.message}
                      </p>
                    )}

                    {item.audio_url && isSafeSupportMediaUrl(item.audio_url) && (
                      <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-2.5">
                        <audio
                          src={item.audio_url}
                          controls
                          className="w-full h-8"
                        />
                      </div>
                    )}

                    {item.image_url && isSafeSupportMediaUrl(item.image_url) && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(item.image_url)}
                        className="block rounded-xl overflow-hidden border border-slate-800 hover:border-violet-500/60 transition-colors cursor-pointer"
                        title="Clique para ampliar"
                      >
                        <img
                          src={item.image_url}
                          alt="Anexo enviado"
                          referrerPolicy="no-referrer"
                          className="max-h-48 object-contain bg-slate-900"
                        />
                      </button>
                    )}

                    {isAnswered && item.admin_reply && (
                      <div className="rounded-xl bg-emerald-950/40 border border-emerald-500/35 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                            <Sparkles className="h-3.5 w-3.5" />
                            Resposta do Suporte Master
                          </span>
                          {item.replied_at && (
                            <span className="text-[10px] font-mono text-emerald-400/70">
                              {new Date(item.replied_at).toLocaleString("pt-BR")}
                            </span>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed whitespace-pre-wrap">
                          {item.admin_reply}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* LIGHTBOX PARA IMAGEM */}
      <AnimatePresence>
        {lightboxUrl && (
          <div
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 cursor-pointer"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] cursor-default"
            >
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="absolute -top-3 -right-3 p-2 rounded-full bg-slate-900 border border-slate-700 text-white hover:bg-slate-800 shadow-xl cursor-pointer"
                aria-label="Fechar imagem"
              >
                <X className="h-4 w-4" />
              </button>
              <img
                src={lightboxUrl}
                alt="Imagem ampliada"
                referrerPolicy="no-referrer"
                className="max-h-[85vh] max-w-full rounded-2xl border border-slate-700 shadow-2xl object-contain"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
