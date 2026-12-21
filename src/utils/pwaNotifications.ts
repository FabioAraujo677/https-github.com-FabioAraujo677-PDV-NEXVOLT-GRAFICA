// Utilitário central de notificações PWA (Service Worker), vibração e sons festivos

export type DeviceNotificationStatus = "granted" | "default" | "denied" | "unsupported";

const DEVICE_MASTER_NOTIF_KEY = "NUCLEO_DEVICE_MASTER_NOTIFS_ENABLED";
const DEVICE_MASTER_NOTIF_EVENT = "nexvolt:device-master-notifs-changed";

export function isDeviceNotificationsMasterEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(DEVICE_MASTER_NOTIF_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setDeviceNotificationsMasterEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(DEVICE_MASTER_NOTIF_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
  window.dispatchEvent(
    new CustomEvent<boolean>(DEVICE_MASTER_NOTIF_EVENT, { detail: enabled })
  );
}

export function subscribeDeviceNotificationsMaster(
  callback: (enabled: boolean) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const onCustom = (e: Event) => {
    const detail = (e as CustomEvent<boolean>).detail;
    callback(typeof detail === "boolean" ? detail : isDeviceNotificationsMasterEnabled());
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === DEVICE_MASTER_NOTIF_KEY) {
      callback(e.newValue !== "false");
    }
  };
  window.addEventListener(DEVICE_MASTER_NOTIF_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(DEVICE_MASTER_NOTIF_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

export function unlockDeviceAudioSync(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.01);
    setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 150);
  } catch {
    // ignore audio unlock errors
  }
}

export function isNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    nav.standalone === true
  );
}

export function getDeviceNotificationStatus(): DeviceNotificationStatus {
  if (!isNotificationSupported()) return "unsupported";
  try {
    const perm = Notification.permission;
    if (perm === "granted" || perm === "denied" || perm === "default") {
      return perm;
    }
    return "default";
  } catch {
    return "unsupported";
  }
}

export async function requestDeviceNotificationPermission(): Promise<{
  status: DeviceNotificationStatus;
  message: string;
}> {
  if (!isNotificationSupported()) {
    if (isIosDevice() && !isStandalonePwa()) {
      return {
        status: "unsupported",
        message:
          "No iPhone/iPad, adicione o app à Tela de Início (Compartilhar → Adicionar à Tela de Início) para ativar notificações nativas.",
      };
    }
    return {
      status: "unsupported",
      message: "Este navegador não suporta notificações nativas. Os alertas visuais e sonoros na tela continuarão funcionando.",
    };
  }

  try {
    if (Notification.permission === "granted") {
      return { status: "granted", message: "Notificações já estão ativadas neste aparelho!" };
    }
    if (Notification.permission === "denied") {
      return {
        status: "denied",
        message:
          "As notificações foram bloqueadas no navegador. Clique no cadeado ao lado do endereço do site para permitir.",
      };
    }

    const result = await Notification.requestPermission();
    if (result === "granted") {
      return { status: "granted", message: "Notificações ativadas com sucesso neste aparelho!" };
    }
    if (result === "denied") {
      return {
        status: "denied",
        message:
          "Permissão negada. Para ativar depois, libere as notificações nas configurações do navegador.",
      };
    }
    return {
      status: "default",
      message: "Permissão não concluída. Clique novamente quando quiser ativar.",
    };
  } catch {
    return {
      status: getDeviceNotificationStatus(),
      message: "Não foi possível solicitar permissão de notificação neste aparelho.",
    };
  }
}

export interface PwaNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  badge?: string;
  vibrate?: number[];
  requireInteraction?: boolean;
  data?: Record<string, any>;
}

/**
 * Dispara notificação nativa via Service Worker (navigator.serviceWorker.ready -> registration.showNotification)
 * compatível com PC, Tablet, Android e iPhone (PWA instalado), com fallback seguro para new Notification().
 */
export async function sendPwaNotification(
  payload: PwaNotificationPayload
): Promise<{ sent: boolean; via: "sw" | "window" | "none" }> {
  if (!isDeviceNotificationsMasterEnabled()) {
    return { sent: false, via: "none" };
  }

  const icon = payload.icon || "/icon-512.png";
  const badge = payload.badge || "/icon-512.png";
  const vibrate = payload.vibrate || [220, 100, 220];

  // Vibração física imediata (Android / dispositivos compatíveis)
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(vibrate);
    }
  } catch {
    // ignore
  }

  if (getDeviceNotificationStatus() !== "granted") {
    return { sent: false, via: "none" };
  }

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: payload.body,
    icon,
    badge,
    tag: payload.tag || `nucleo-notif-${Date.now()}`,
    renotify: true,
    vibrate,
    requireInteraction: Boolean(payload.requireInteraction),
    silent: false,
    data: {
      url: "/",
      ...(payload.data || {}),
    },
  };

  // Preferência: Service Worker (obrigatório em Android Chrome e iOS PWA)
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const swReady = await Promise.race<ServiceWorkerRegistration | null>([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1800)),
      ]);

      if (swReady && typeof swReady.showNotification === "function") {
        await swReady.showNotification(payload.title, options);
        return { sent: true, via: "sw" };
      }
    } catch {
      // Fallback para Notification API direta
    }
  }

  try {
    const notif = new Notification(payload.title, {
      body: payload.body,
      icon,
      badge,
      tag: options.tag,
      silent: false,
    });
    notif.onclick = () => {
      try {
        window.focus();
        notif.close();
      } catch {
        // ignore
      }
    };
    return { sent: true, via: "window" };
  } catch {
    return { sent: false, via: "none" };
  }
}

/**
 * Toque agradável e nítido para lembretes personalizados (Web Audio API).
 */
export function playReminderNotificationSound(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    // Acorde agradável ascendente: C5 -> E5 -> G5 -> C6
    const notes = [
      { freq: 523.25, start: 0, dur: 0.22, gain: 0.14 },
      { freq: 659.25, start: 0.14, dur: 0.22, gain: 0.14 },
      { freq: 783.99, start: 0.28, dur: 0.26, gain: 0.16 },
      { freq: 1046.5, start: 0.44, dur: 0.48, gain: 0.18 },
    ];

    notes.forEach(({ freq, start, dur, gain }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + start);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.exponentialRampToValueAtTime(gain, now + start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });

    setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 1400);
  } catch {
    // ignore
  }
}

/**
 * Música festiva curta para Meta Diária Batida (Web Audio API).
 */
export function playGoalCelebrationMelody(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const notes = [
      { freq: 523.25, start: 0.0, dur: 0.16, gain: 0.15 }, // C5
      { freq: 659.25, start: 0.12, dur: 0.16, gain: 0.15 }, // E5
      { freq: 783.99, start: 0.24, dur: 0.16, gain: 0.16 }, // G5
      { freq: 1046.5, start: 0.36, dur: 0.24, gain: 0.19 }, // C6
      { freq: 783.99, start: 0.54, dur: 0.14, gain: 0.14 }, // G5
      { freq: 1046.5, start: 0.68, dur: 0.62, gain: 0.2 }, // C6 final
      { freq: 1318.51, start: 0.68, dur: 0.62, gain: 0.12 }, // E6 harmonia
    ];

    notes.forEach(({ freq, start, dur, gain }) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + start);
      g.gain.setValueAtTime(0.0001, now + start);
      g.gain.exponentialRampToValueAtTime(gain, now + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.03);
    });

    setTimeout(() => {
      try {
        void ctx.close();
      } catch {
        // ignore
      }
    }, 1700);
  } catch {
    // ignore
  }
}
