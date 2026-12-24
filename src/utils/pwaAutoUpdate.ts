/**
 * Automatic Service Worker (PWA) update lifecycle.
 *
 * Ensures tablets, phones, and desktops never stay stuck on an old cached deploy:
 *  - Checks for SW updates (`registration.update()`) on app open, tab focus,
 *    visibilitychange (returning to the app), and reconnect (`online`).
 *  - Asks newly installed workers to activate immediately (`SKIP_WAITING`).
 *  - Cleanly reloads once when a new SW takes control (`controllerchange`),
 *    protected against infinite reload loops via `sessionStorage`.
 */

const RELOAD_TS_KEY = "NUCLEO_SW_LAST_RELOAD_AT";
const RELOAD_COUNT_KEY = "NUCLEO_SW_RELOAD_COUNT";
const RELOAD_COOLDOWN_MS = 15_000;
const PERIODIC_CHECK_INTERVAL_MS = 5 * 60 * 1000;

let isInitialized = false;
let isReloading = false;

function shouldAllowAutoReload(): boolean {
  try {
    const now = Date.now();
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_TS_KEY) || "0");
    const count = Number(window.sessionStorage.getItem(RELOAD_COUNT_KEY) || "0");

    if (now - lastReload < RELOAD_COOLDOWN_MS) {
      if (count >= 1) {
        return false;
      }
      window.sessionStorage.setItem(RELOAD_COUNT_KEY, String(count + 1));
    } else {
      window.sessionStorage.setItem(RELOAD_COUNT_KEY, "1");
    }

    window.sessionStorage.setItem(RELOAD_TS_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}

function isLocalDevSandbox(): boolean {
  const host = window.location.hostname;
  const port = window.location.port;
  return (host === "localhost" || host === "127.0.0.1") && port === "3000";
}

function requestWorkerSkipWaiting(worker: ServiceWorker | null | undefined) {
  if (!worker) return;
  try {
    worker.postMessage({ type: "SKIP_WAITING" });
  } catch {
    // Ignore messaging errors if worker already retired
  }
}

export function initPwaAutoUpdate(): () => void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return () => {};
  }
  if (isInitialized) {
    return () => {};
  }
  isInitialized = true;

  const hadControllerInitially = Boolean(navigator.serviceWorker.controller);

  const performUpdateCheck = async () => {
    if (!navigator.onLine) return;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return;

      // If a newer worker is already waiting, activate it right away
      if (registration.waiting && navigator.serviceWorker.controller) {
        requestWorkerSkipWaiting(registration.waiting);
        return;
      }

      await registration.update();
    } catch {
      // Network hiccup or sandbox restriction — silently ignore
    }
  };

  const attachRegistrationListeners = (registration: ServiceWorkerRegistration) => {
    if (registration.waiting && navigator.serviceWorker.controller) {
      requestWorkerSkipWaiting(registration.waiting);
    }

    registration.addEventListener("updatefound", () => {
      const installingWorker = registration.installing;
      if (!installingWorker) return;

      installingWorker.addEventListener("statechange", () => {
        if (
          installingWorker.state === "installed" &&
          navigator.serviceWorker.controller
        ) {
          requestWorkerSkipWaiting(installingWorker);
        }
      });
    });
  };

  const handleControllerChange = () => {
    // Do not reload on very first SW installation or local dev server
    if (!hadControllerInitially || isLocalDevSandbox() || isReloading) {
      return;
    }

    if (!shouldAllowAutoReload()) {
      return;
    }

    isReloading = true;
    window.location.reload();
  };

  const handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      void performUpdateCheck();
    }
  };

  const handleWindowFocus = () => {
    void performUpdateCheck();
  };

  const handleOnline = () => {
    void performUpdateCheck();
  };

  navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("focus", handleWindowFocus);
  window.addEventListener("online", handleOnline);

  // Inspect existing registration or register /sw.js with updateViaCache: 'none' in production
  const setupRegistration = async () => {
    try {
      let registration = await navigator.serviceWorker.getRegistration();

      if (!registration && !isLocalDevSandbox()) {
        registration = await navigator.serviceWorker.register("/sw.js", {
          scope: "/",
          updateViaCache: "none",
        });
      }

      if (registration) {
        attachRegistrationListeners(registration);
        if (navigator.onLine) {
          await registration.update();
        }
      }
    } catch {
      // Registration failed (e.g. restricted iframe or non-HTTPS dev context)
    }
  };

  void setupRegistration();

  const periodicTimer = window.setInterval(() => {
    void performUpdateCheck();
  }, PERIODIC_CHECK_INTERVAL_MS);

  return () => {
    window.clearInterval(periodicTimer);
    navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    document.removeEventListener("visibilitychange", handleVisibilityChange);
    window.removeEventListener("focus", handleWindowFocus);
    window.removeEventListener("online", handleOnline);
    isInitialized = false;
  };
}
