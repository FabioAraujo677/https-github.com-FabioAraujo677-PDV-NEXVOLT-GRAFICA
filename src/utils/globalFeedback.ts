// Global centralized Toast Notification + Web Audio API Sound Effects engine
// 100% client-side, zero external audio assets required.

export type RawToastType =
  | "success"
  | "info"
  | "warning"
  | "error"
  | "goal"
  | "reminder"
  | "sale"
  | "quote"
  | "register"
  | "status"
  | "deleted";

export type ToastVariant =
  | "sale"
  | "quote"
  | "register"
  | "status"
  | "deleted"
  | "warning"
  | "error"
  | "goal"
  | "reminder"
  | "info";

export interface GlobalToastOptions {
  title?: string;
  amountLabel?: string;
  duration?: number;
  silent?: boolean;
}

export interface GlobalToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
  title?: string;
  amountLabel?: string;
  duration: number;
  createdAt: number;
}

const SOUND_STORAGE_KEY = "NUCLEO_SOUND_ENABLED";
const TOAST_EVENT_NAME = "nexvolt:global-toast";
const SOUND_EVENT_NAME = "nexvolt:sound-pref-changed";

let sharedAudioCtx: AudioContext | null = null;
let lastSoundAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  try {
    if (!sharedAudioCtx) {
      sharedAudioCtx = new Ctx();
    }
    if (sharedAudioCtx.state === "suspended") {
      void sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockWebAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.01);
  } catch {
    // ignore autoplay unlock errors
  }
}

export function isSoundEffectsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setSoundEffectsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, String(enabled));
  } catch {
    // ignore storage quota errors
  }
  window.dispatchEvent(
    new CustomEvent<boolean>(SOUND_EVENT_NAME, { detail: enabled })
  );
}

export function subscribeSoundPreference(
  callback: (enabled: boolean) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<boolean>).detail;
    callback(typeof detail === "boolean" ? detail : isSoundEffectsEnabled());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === SOUND_STORAGE_KEY) {
      callback(e.newValue !== "false");
    }
  };
  window.addEventListener(SOUND_EVENT_NAME, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(SOUND_EVENT_NAME, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

function playTone(
  ctx: AudioContext,
  opts: {
    freq: number;
    endFreq?: number;
    startOffset: number;
    duration: number;
    gain: number;
    type?: OscillatorType;
    filterFreq?: number;
  }
) {
  const start = ctx.currentTime + opts.startOffset;
  const end = start + opts.duration;

  const osc = ctx.createOscillator();
  const amp = ctx.createGain();

  osc.type = opts.type || "sine";
  osc.frequency.setValueAtTime(opts.freq, start);
  if (opts.endFreq && opts.endFreq !== opts.freq) {
    osc.frequency.exponentialRampToValueAtTime(opts.endFreq, end);
  }

  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.linearRampToValueAtTime(opts.gain, start + Math.min(0.014, opts.duration * 0.25));
  amp.gain.exponentialRampToValueAtTime(0.0001, end);

  if (opts.filterFreq) {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(opts.filterFreq, start);
    osc.connect(filter);
    filter.connect(amp);
  } else {
    osc.connect(amp);
  }

  amp.connect(ctx.destination);
  osc.start(start);
  osc.stop(end + 0.02);
}

export function playFeedbackSound(
  variant: ToastVariant | "toggle_on",
  force = false
): void {
  if (!force && !isSoundEffectsEnabled()) return;

  // Throttle overlapping sounds within 70ms to avoid audio clipping
  const now = Date.now();
  if (!force && now - lastSoundAt < 70) return;
  lastSoundAt = now;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (variant) {
      case "sale": {
        // Joyful cash register / coin "cha-ching!"
        playTone(ctx, { freq: 987.77, startOffset: 0, duration: 0.09, gain: 0.14, type: "triangle" }); // B5
        playTone(ctx, { freq: 1318.51, startOffset: 0.075, duration: 0.22, gain: 0.16, type: "sine" }); // E6
        playTone(ctx, { freq: 1975.53, startOffset: 0.08, duration: 0.34, gain: 0.09, type: "sine" }); // B6 shimmer
        playTone(ctx, { freq: 2637.02, startOffset: 0.12, duration: 0.36, gain: 0.06, type: "triangle" }); // E7 metallic bell
        break;
      }
      case "quote": {
        // Gentle double confirmation beep (Orçamento / PDF)
        playTone(ctx, { freq: 880, startOffset: 0, duration: 0.09, gain: 0.1, type: "sine" }); // A5
        playTone(ctx, { freq: 1108.73, startOffset: 0.11, duration: 0.14, gain: 0.12, type: "sine" }); // C#6
        break;
      }
      case "register": {
        // Clean positive check chime (Cadastro salvo)
        playTone(ctx, { freq: 659.25, startOffset: 0, duration: 0.1, gain: 0.1, type: "sine" }); // E5
        playTone(ctx, { freq: 987.77, startOffset: 0.08, duration: 0.18, gain: 0.12, type: "triangle" }); // B5
        break;
      }
      case "status": {
        // Short pleasant major triad chord (Status atualizado)
        playTone(ctx, { freq: 523.25, startOffset: 0, duration: 0.18, gain: 0.085, type: "triangle" }); // C5
        playTone(ctx, { freq: 659.25, startOffset: 0.055, duration: 0.2, gain: 0.085, type: "sine" }); // E5
        playTone(ctx, { freq: 783.99, startOffset: 0.11, duration: 0.25, gain: 0.095, type: "sine" }); // G5
        break;
      }
      case "deleted": {
        // Short crisp downward removal tone (Item excluído)
        playTone(ctx, { freq: 440, endFreq: 261.63, startOffset: 0, duration: 0.11, gain: 0.1, type: "triangle", filterFreq: 1400 });
        playTone(ctx, { freq: 293.66, endFreq: 196, startOffset: 0.08, duration: 0.14, gain: 0.08, type: "sine" });
        break;
      }
      case "error":
      case "warning": {
        // Low attentive double alert tone (Alerta / Campo obrigatório)
        playTone(ctx, { freq: 210, endFreq: 185, startOffset: 0, duration: 0.12, gain: 0.14, type: "sawtooth", filterFreq: 520 });
        playTone(ctx, { freq: 180, endFreq: 148, startOffset: 0.14, duration: 0.18, gain: 0.14, type: "sawtooth", filterFreq: 480 });
        break;
      }
      case "goal": {
        // Celebratory ascending arpeggio
        playTone(ctx, { freq: 523.25, startOffset: 0, duration: 0.14, gain: 0.1, type: "triangle" });
        playTone(ctx, { freq: 659.25, startOffset: 0.08, duration: 0.14, gain: 0.1, type: "triangle" });
        playTone(ctx, { freq: 783.99, startOffset: 0.16, duration: 0.16, gain: 0.11, type: "sine" });
        playTone(ctx, { freq: 1046.5, startOffset: 0.24, duration: 0.36, gain: 0.13, type: "sine" });
        break;
      }
      case "reminder": {
        // Soft reminder bell
        playTone(ctx, { freq: 1174.66, startOffset: 0, duration: 0.18, gain: 0.1, type: "sine" });
        playTone(ctx, { freq: 1567.98, startOffset: 0.12, duration: 0.28, gain: 0.09, type: "sine" });
        break;
      }
      case "toggle_on": {
        playTone(ctx, { freq: 740, startOffset: 0, duration: 0.07, gain: 0.09, type: "sine" });
        playTone(ctx, { freq: 1108.73, startOffset: 0.065, duration: 0.12, gain: 0.1, type: "sine" });
        break;
      }
      case "info":
      default: {
        // Subtle gentle notification blip
        playTone(ctx, { freq: 587.33, startOffset: 0, duration: 0.09, gain: 0.07, type: "sine" });
        playTone(ctx, { freq: 783.99, startOffset: 0.06, duration: 0.11, gain: 0.07, type: "sine" });
        break;
      }
    }
  } catch {
    // Gracefully ignore audio errors (e.g. autoplay policy before first click)
  }
}

export function extractCurrencyHighlight(message: string): string | undefined {
  const match = message.match(/R\$\s?[\d.]+,\d{2}/);
  return match ? match[0] : undefined;
}

export function resolveToastVariant(
  message: string,
  rawType: RawToastType = "success"
): ToastVariant {
  // Explicit semantic variants pass right through
  if (
    rawType === "sale" ||
    rawType === "quote" ||
    rawType === "register" ||
    rawType === "status" ||
    rawType === "deleted" ||
    rawType === "goal" ||
    rawType === "reminder" ||
    rawType === "error" ||
    rawType === "warning"
  ) {
    return rawType;
  }

  const lower = message.toLowerCase();

  // Deletion / removal
  if (
    /\b(exclu[ií]d[oa]|removid[oa]|apagad[oa]|zerado|deletad[oa])\b/.test(lower)
  ) {
    return "deleted";
  }

  // Sale saved / Payment received (baixa)
  if (
    rawType === "success" &&
    /\b(nova venda|venda atualizada|venda criada|venda registrada|venda salva|venda faturada|orçamento faturado|baixa|saldo recebido|pagamento registrad|recebimento|caixa aberto)\b/.test(
      lower
    )
  ) {
    return "sale";
  }

  // Quote saved / PDF generated / downloaded
  if (
    /\b(pdf|download iniciado|orçamento.*(guardado|salvo|registrado|atualizado|carregado|copiado)|recibo gerado|cupom)\b/.test(
      lower
    )
  ) {
    return "quote";
  }

  // Status updated (Art Queue / Delivery / Retirada / Production)
  if (
    /\b(status|fila de arte|adicionada à fila|arte de |entregue|entrega.*atualizada|retirada|em produção|pronto para|reagendad|etapa|adiado|adiada)\b/.test(
      lower
    )
  ) {
    return "status";
  }

  // Register saved (Cliente, Produto, Material, Lembrete, Empresa, Despesa, Usuário, Atendente)
  if (rawType === "success") {
    return "register";
  }

  return "info";
}

export function getDefaultToastDuration(variant: ToastVariant): number {
  switch (variant) {
    case "sale":
    case "goal":
      return 5200;
    case "error":
    case "warning":
      return 5500;
    case "reminder":
      return 6500;
    case "deleted":
      return 4200;
    default:
      return 4400;
  }
}

export function emitGlobalToast(
  message: string,
  type: RawToastType = "success",
  options?: GlobalToastOptions
): void {
  if (typeof window === "undefined") return;
  const cleanMsg = String(message || "").trim();
  if (!cleanMsg) return;

  const variant = resolveToastVariant(cleanMsg, type);
  const duration = options?.duration ?? getDefaultToastDuration(variant);
  const amountLabel =
    options?.amountLabel ??
    (variant === "sale" || variant === "goal"
      ? extractCurrencyHighlight(cleanMsg)
      : undefined);

  if (!options?.silent) {
    playFeedbackSound(variant);
  }

  const item: GlobalToastItem = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    message: cleanMsg,
    variant,
    title: options?.title,
    amountLabel,
    duration,
    createdAt: Date.now(),
  };

  window.dispatchEvent(
    new CustomEvent<GlobalToastItem>(TOAST_EVENT_NAME, { detail: item })
  );
}

export function subscribeGlobalToast(
  listener: (toast: GlobalToastItem) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent<GlobalToastItem>).detail;
    if (detail) listener(detail);
  };
  window.addEventListener(TOAST_EVENT_NAME, handler);
  return () => window.removeEventListener(TOAST_EVENT_NAME, handler);
}
