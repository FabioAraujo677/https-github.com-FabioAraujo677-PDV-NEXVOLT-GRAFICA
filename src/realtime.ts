/**
 * Real-Time Client Synchronization Engine
 * Operates purely client-side via local storage & window events.
 * WebSocket / .channel calls to wss://*-rt.superdb.com.br are completely disabled
 * to eliminate SSL certificate errors and ensure rock-solid stability.
 */

export type RealtimeListener = (event: string, data: any) => void;

const INVALID_REALTIME_IDS = new Set([
  "",
  "global",
  "default",
  "general",
  "null",
  "undefined",
  "none",
  "nan",
]);

function isValidRealtimeCompanyId(id: unknown): id is string {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  return trimmed.length > 0 && !INVALID_REALTIME_IDS.has(trimmed.toLowerCase());
}

class RealtimeSyncManager {
  private listeners: Set<RealtimeListener> = new Set();
  private companyId = "";
  private lastProcessedTimestamp = 0;
  private lastProcessedPayload = "";

  constructor() {
    if (typeof window !== "undefined") {
      // Cross-tab synchronization using storage events
      window.addEventListener("storage", (e: StorageEvent) => {
        if (e.key === "NUCLEO_REALTIME_EVENT" && e.newValue) {
          try {
            const parsed = JSON.parse(e.newValue);
            this.handleIncomingMessage(parsed);
          } catch {}
        }
      });

      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") {
          window.dispatchEvent(new CustomEvent("app_remote_sync", { detail: { event: "visibility_refresh" } }));
        }
      });

      window.addEventListener("online", () => {
        window.dispatchEvent(new CustomEvent("app_remote_sync", { detail: { event: "network_online" } }));
      });
    }
  }

  public setCompanyId(id: string) {
    const trimmed = typeof id === "string" ? id.trim() : "";
    if (!isValidRealtimeCompanyId(trimmed)) {
      this.companyId = "";
      this.lastProcessedPayload = "";
      this.lastProcessedTimestamp = 0;
      return;
    }
    if (trimmed !== this.companyId) {
      this.companyId = trimmed;
      this.lastProcessedPayload = "";
      this.lastProcessedTimestamp = 0;
    }
  }

  public resetCompanyId() {
    this.companyId = "";
    this.lastProcessedPayload = "";
    this.lastProcessedTimestamp = 0;
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem("NUCLEO_REALTIME_EVENT");
      }
    } catch {}
  }

  public handleIncomingMessage(parsed: any) {
    if (!parsed || typeof parsed !== "object") return;
    if (!isValidRealtimeCompanyId(this.companyId)) return;

    const msgCompanyId = typeof parsed.companyId === "string" ? parsed.companyId.trim() : "";
    if (!isValidRealtimeCompanyId(msgCompanyId) || msgCompanyId !== this.companyId) {
      return;
    }

    const evType = parsed.event || parsed.type || "sync";
    const data = parsed.data || {};
    const timestamp = parsed.timestamp || Date.now();

    // Deduplicate identical events received within 250ms
    const payloadSignature = `${this.companyId}_${evType}_${JSON.stringify(data)}`;
    if (this.lastProcessedPayload === payloadSignature && (Date.now() - this.lastProcessedTimestamp) < 250) {
      return;
    }
    this.lastProcessedPayload = payloadSignature;
    this.lastProcessedTimestamp = timestamp;

    // 1. Notify internal subscribers
    this.listeners.forEach((listener) => {
      try {
        listener(evType, data);
      } catch (e) {
        console.error("[Realtime Listener Error]:", e);
      }
    });

    // 2. Dispatch specific window custom events for components
    try {
      window.dispatchEvent(new CustomEvent("app_remote_sync", { detail: { event: evType, data, ...parsed } }));

      if (evType.includes("sale") || evType.includes("venda")) {
        window.dispatchEvent(new CustomEvent("sales_remote_sync", { detail: data }));
      }
      if (evType.includes("expense") || evType.includes("despesa")) {
        window.dispatchEvent(new CustomEvent("expenses_remote_sync", { detail: data }));
      }
      if (evType.includes("product") || evType.includes("produto")) {
        window.dispatchEvent(new CustomEvent("products_remote_sync", { detail: data }));
      }
      if (evType.includes("cash_register") || evType.includes("caixa")) {
        window.dispatchEvent(new CustomEvent("cash_register_remote_sync", { detail: data }));
      }
      if (evType.includes("gastos_mensais") || evType.includes("bill")) {
        window.dispatchEvent(new CustomEvent("bills_remote_sync", { detail: data }));
      }
      if (evType.includes("client") || evType.includes("cliente")) {
        window.dispatchEvent(new CustomEvent("clients_remote_sync", { detail: data }));
      }
      if (evType.includes("goal") || evType.includes("meta")) {
        window.dispatchEvent(new CustomEvent("goals_remote_sync", { detail: data }));
      }
      if (evType.includes("quick_sale")) {
        window.dispatchEvent(new CustomEvent("quick_sales_remote_sync", { detail: data }));
      }
      if (evType.includes("company") || evType.includes("profile")) {
        window.dispatchEvent(new CustomEvent("company_remote_sync", { detail: data }));
      }
      if (evType.includes("backup")) {
        window.dispatchEvent(new CustomEvent("cloud_backups_updated", { detail: data }));
        window.dispatchEvent(new CustomEvent("backup_restored_sync", { detail: data }));
      }
    } catch (e) {}
  }

  public subscribe(listener: RealtimeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public broadcast(event: string, data: any = {}, targetCompanyId?: string) {
    const resolvedId = (typeof targetCompanyId === "string" ? targetCompanyId.trim() : "") || this.companyId;
    if (!isValidRealtimeCompanyId(resolvedId)) {
      return;
    }

    const payload = {
      companyId: resolvedId,
      event,
      data,
      timestamp: Date.now()
    };

    // Cross-tab broadcast via localStorage
    try {
      if (typeof window !== "undefined") {
        localStorage.setItem("NUCLEO_REALTIME_EVENT", JSON.stringify(payload));
      }
    } catch {}

    // Local dispatch only if it matches active companyId
    if (resolvedId === this.companyId) {
      this.handleIncomingMessage(payload);
    }
  }

  public isConnected(): boolean {
    return isValidRealtimeCompanyId(this.companyId);
  }
}

export const realtimeManager = new RealtimeSyncManager();

export function broadcastRealtime(arg1: string, arg2?: any, arg3?: any) {
  let event = "sync";
  let data = {};
  let companyId = "";

  if (typeof arg2 === "string") {
    companyId = arg1;
    event = arg2;
    data = arg3 || {};
  } else {
    event = arg1;
    data = arg2 || {};
    companyId = typeof arg3 === "string" ? arg3 : "";
  }

  realtimeManager.broadcast(event, data, companyId);
}

export function subscribeRealtime(listener: RealtimeListener): () => void {
  return realtimeManager.subscribe(listener);
}
