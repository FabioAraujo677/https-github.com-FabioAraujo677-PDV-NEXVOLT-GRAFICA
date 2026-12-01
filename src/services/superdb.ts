import { createClient } from "@superdb/client";

export const DEFAULT_SUPERDB_URL = "https://auth.superdb.com.br";
export const DEFAULT_SUPERDB_ANON_KEY =
  "eyJhbGciOiJFUzI1NiIsImtpZCI6ImRwa18yNjA2XzY1NzMwNTM2IiwidHlwIjoiSldUIn0.eyJyb2xlIjoiYW5vbiIsInByb2plY3RfaWQiOiIzZjhlMWRkNi0xMDY2LTRlOTYtOGQ2ZC1jNjRjZTc0OGNhZTciLCJwcm9qZWN0X3NjaGVtYSI6InByb2pfcF9hNTNjNjlmNGQzIiwia3YiOjEsInN1YiI6ImFwaWtleTphbm9uIiwiaWF0IjoxNzk1NDU0NjczLCJpc3MiOiJodHRwczovL2F1dGguc3VwZXJkYi5jb20uYnIiLCJhdWQiOiJodHRwczovL2FwaS5zdXBlcmRiLmNvbS5iciJ9.mBCgsKX8WSQnI0JTP_4r1KL-xcOmmweJvQSwWKhZzg--x6TpfKzmLxjVaDPOa0aJMMCYZVJ1X6f4tncAcmfZJA";
export const DEFAULT_SUPERDB_PROJECT = "p_a53c69f4d3";

export const cleanClientEnv = (val?: string | null): string => {
  let s = String(val || "").trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return s;
};

export const extractProjectFromJwt = (token?: string): string => {
  if (!token) return "";
  try {
    const parts = token.split(".");
    if (parts.length >= 2) {
      let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      while (b64.length % 4) b64 += "=";
      const jsonStr =
        typeof atob !== "undefined"
          ? atob(b64)
          : typeof Buffer !== "undefined"
            ? Buffer.from(b64, "base64").toString("utf-8")
            : "";
      if (jsonStr) {
        const payload = JSON.parse(jsonStr);
        if (payload.project_schema) return String(payload.project_schema).replace(/^proj_/, "");
        if (payload.project_id) return String(payload.project_id);
      }
    }
  } catch {}
  return "";
};

export const isValidSuperdbJwt = (token?: string): boolean => {
  const clean = cleanClientEnv(token);
  if (!clean || clean.includes("your_")) return false;
  const parts = clean.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return false;
  try {
    let b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    const jsonStr =
      typeof atob !== "undefined"
        ? atob(b64)
        : typeof Buffer !== "undefined"
          ? Buffer.from(b64, "base64").toString("utf-8")
          : "";
    if (!jsonStr) return false;
    const payload = JSON.parse(jsonStr);
    const iss = String(payload?.iss || "").toLowerCase();
    const aud = String(payload?.aud || "").toLowerCase();
    const schema = String(payload?.project_schema || "").toLowerCase();
    return iss.includes("superdb") || aud.includes("superdb") || schema.startsWith("proj_");
  } catch {
    return false;
  }
};

export const normalizeSuperdbAuthUrl = (raw?: string): string => {
  const cleaned = cleanClientEnv(raw).replace(/\/+$/, "");
  if (!cleaned || cleaned.includes("your_") || cleaned.includes("superdb.co")) {
    return DEFAULT_SUPERDB_URL;
  }
  try {
    const parsed = new URL(cleaned.startsWith("http") ? cleaned : `https://${cleaned}`);
    const host = parsed.hostname.toLowerCase();
    if (
      host === "superdb.com.br" ||
      host === "www.superdb.com.br" ||
      host === "api.superdb.com.br" ||
      host === "auth.superdb.com.br"
    ) {
      return DEFAULT_SUPERDB_URL;
    }
    return parsed.origin;
  } catch {
    if (cleaned.includes("superdb.com.br")) return DEFAULT_SUPERDB_URL;
    return cleaned;
  }
};

const readViteEnv = (key: string): string => {
  try {
    // @ts-ignore
    if (typeof import.meta !== "undefined" && import.meta.env && import.meta.env[key]) {
      // @ts-ignore
      return cleanClientEnv(String(import.meta.env[key]));
    }
  } catch {}
  try {
    if (typeof window !== "undefined" && (window as any).__ENV__ && (window as any).__ENV__[key]) {
      return cleanClientEnv(String((window as any).__ENV__[key]));
    }
  } catch {}
  try {
    if (typeof process !== "undefined" && process.env && process.env[key]) {
      return cleanClientEnv(String(process.env[key]));
    }
  } catch {}
  return "";
};

export const getSuperDbUrl = (): string => {
  const raw =
    readViteEnv("VITE_SUPERDB_URL") ||
    readViteEnv("NEXT_PUBLIC_SUPERDB_URL") ||
    readViteEnv("SUPERDB_URL") ||
    DEFAULT_SUPERDB_URL;
  return normalizeSuperdbAuthUrl(raw);
};

export const getSuperDbAnonKey = (): string => {
  const candidates = [
    readViteEnv("VITE_SUPERDB_ANON_KEY"),
    readViteEnv("NEXT_PUBLIC_SUPERDB_ANON_KEY"),
    readViteEnv("SUPERDB_ANON_KEY")
  ];
  for (const val of candidates) {
    if (isValidSuperdbJwt(val)) return val;
  }
  return DEFAULT_SUPERDB_ANON_KEY;
};

export const getSuperDbProject = (anonKey?: string): string => {
  const explicit =
    readViteEnv("VITE_SUPERDB_PROJECT") ||
    readViteEnv("NEXT_PUBLIC_SUPERDB_PROJECT") ||
    readViteEnv("SUPERDB_PROJECT");
  if (explicit && !explicit.includes("your_")) {
    return explicit;
  }
  return extractProjectFromJwt(anonKey || getSuperDbAnonKey()) || DEFAULT_SUPERDB_PROJECT;
};

export function isSuperDbConfigured(): boolean {
  const url = getSuperDbUrl();
  const key = getSuperDbAnonKey();
  return !!url && !!key && !url.includes("your_") && !key.includes("your_");
}

export function isHtmlPayload(raw?: unknown): boolean {
  if (typeof raw !== "string") return false;
  const s = raw.trim();
  if (!s) return false;
  return (
    /<(!doctype|html|head|body|style|script|title|meta|link|div|h1|h2|p|span|section)\b/i.test(s) ||
    /unexpected token\s*['"]?/i.test(s) ||
    /not valid json/i.test(s) ||
    (s.includes("{") && s.includes("}") && /(font-family|background-color|margin:|padding:|@media)/i.test(s))
  );
}

export function sanitizeApiErrorMessage(rawOrErr: unknown, status?: number, fallbackMessage?: string): string {
  const rawStr =
    typeof rawOrErr === "string"
      ? rawOrErr
      : rawOrErr && typeof rawOrErr === "object"
        ? String((rawOrErr as any).error || (rawOrErr as any).message || "")
        : "";

  if (isHtmlPayload(rawStr)) {
    if (status === 404) {
      return "Rota ou serviço de autenticação não encontrado no servidor (Erro 404). Tente novamente em instantes.";
    }
    if (status === 502 || status === 503 || status === 504) {
      return "O servidor está temporariamente indisponível para responder. Aguarde alguns segundos e tente novamente.";
    }
    if (status === 500) {
      return "O servidor encontrou um erro interno inesperado ao processar sua solicitação. Tente novamente em instantes.";
    }
    return "O servidor retornou uma resposta inválida (página HTML em vez de dados JSON). Verifique sua conexão ou tente novamente.";
  }

  const trimmed = rawStr.trim();
  if (trimmed) return trimmed;
  if (fallbackMessage) return fallbackMessage;
  if (status && status >= 400) {
    return `Não foi possível concluir a solicitação (Erro HTTP ${status}).`;
  }
  return "Não foi possível comunicar com o servidor. Verifique sua conexão e tente novamente.";
}

export async function parseJsonResponseSafe(
  res: Response,
  fallbackContext = "Erro ao comunicar com o servidor."
): Promise<{ data: any; rawText: string; isHtml: boolean; friendlyError: string | null }> {
  const contentType = String(res.headers.get("content-type") || "").toLowerCase();
  const rawText = await res.text().catch(() => "");
  const looksLikeHtml = contentType.includes("text/html") || isHtmlPayload(rawText);

  if (looksLikeHtml) {
    return {
      data: null,
      rawText,
      isHtml: true,
      friendlyError: sanitizeApiErrorMessage(rawText, res.status, fallbackContext)
    };
  }

  let data: any = null;
  if (rawText && rawText.trim()) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = null;
    }
  }

  return {
    data,
    rawText,
    isHtml: false,
    friendlyError: res.ok ? null : sanitizeApiErrorMessage(data ?? rawText, res.status, fallbackContext)
  };
}

export const SUPERDB_URL = getSuperDbUrl();
export const SUPERDB_ANON_KEY = getSuperDbAnonKey();
export const SUPERDB_PROJECT = getSuperDbProject(SUPERDB_ANON_KEY);

const isBrowserEnv = typeof window !== "undefined";

const createBrowserSuperDbFetch = (): typeof fetch => {
  const nativeFetch = window.fetch.bind(window);
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const origin = window.location.origin;
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    let rewrittenUrl = rawUrl;
    try {
      if (rawUrl && !rawUrl.startsWith(`${origin}/api/superdb`) && !rawUrl.startsWith("/api/superdb")) {
        const parsed = new URL(rawUrl, origin);
        const host = parsed.hostname.toLowerCase();
        const suffix = `${parsed.pathname}${parsed.search}`;

        let superdbOrigin = "";
        try {
          superdbOrigin = new URL(SUPERDB_URL).origin;
        } catch {}

        if (host === "auth.superdb.com.br" || (superdbOrigin && parsed.origin === superdbOrigin)) {
          rewrittenUrl = `${origin}/api/superdb/auth${suffix}`;
        } else if (host === "api.superdb.com.br" || host.endsWith(".api.superdb.com.br")) {
          rewrittenUrl = `${origin}/api/superdb/rest${suffix}`;
        } else if (host === "storage.superdb.com.br" || host.endsWith(".storage.superdb.com.br")) {
          rewrittenUrl = `${origin}/api/superdb/storage${suffix}`;
        } else if (host === "superdb.com.br" || host.endsWith(".superdb.com.br")) {
          rewrittenUrl = `${origin}/api/superdb/auth${suffix}`;
        }
      }
    } catch {}

    const response =
      rewrittenUrl !== rawUrl && typeof Request !== "undefined" && input instanceof Request
        ? await nativeFetch(new Request(rewrittenUrl, input), init)
        : await nativeFetch(rewrittenUrl, init);

    const isRestCall = rewrittenUrl.includes("/api/superdb/rest");
    if (isRestCall && response.status === 406) {
      const cloned406 = response.clone();
      const text406 = (await cloned406.text().catch(() => "")).toLowerCase();
      const isMultipleRows =
        text406.includes("multiple") && !text406.includes("0 rows") && !text406.includes("contains 0");
      if (!isMultipleRows) {
        let acceptHeader = "";
        if (init?.headers instanceof Headers) {
          acceptHeader = init.headers.get("accept") || "";
        } else if (init?.headers && typeof init.headers === "object") {
          const hObj = init.headers as Record<string, string>;
          acceptHeader = hObj["accept"] || hObj["Accept"] || "";
        } else if (typeof Request !== "undefined" && input instanceof Request) {
          acceptHeader = input.headers.get("accept") || "";
        }
        const isSingleObj = acceptHeader.toLowerCase().includes("application/vnd.pgrst.object+json");
        return new Response(JSON.stringify(isSingleObj ? null : []), {
          status: 200,
          headers: { "Content-Type": "application/json; charset=utf-8" }
        });
      }
    }

    const contentType = String(response.headers.get("content-type") || "").toLowerCase();
    if (contentType.includes("text/html") || response.status >= 400) {
      const cloned = response.clone();
      const text = await cloned.text().catch(() => "");
      if (contentType.includes("text/html") || isHtmlPayload(text)) {
        const friendly = sanitizeApiErrorMessage(text, response.status);
        return new Response(
          JSON.stringify({
            error: friendly,
            message: friendly,
            status: response.status || 500
          }),
          {
            status: response.status >= 400 ? response.status : 502,
            headers: { "Content-Type": "application/json; charset=utf-8" }
          }
        );
      }
    }

    return response;
  };
};

const clientAuthEndpoint = isBrowserEnv ? `${window.location.origin}/api/superdb/auth` : SUPERDB_URL;
const clientRestEndpoint = isBrowserEnv ? `${window.location.origin}/api/superdb/rest` : undefined;

export const superdb: any = createClient(clientAuthEndpoint, SUPERDB_ANON_KEY, {
  project: SUPERDB_PROJECT,
  ...(clientRestEndpoint ? { restUrl: clientRestEndpoint } : {}),
  ...(isBrowserEnv ? { fetch: createBrowserSuperDbFetch() } : {}),
  auth: {
    autoRefreshToken: true,
    storage: isBrowserEnv ? window.localStorage : undefined
  }
});

// Safe channel mock to disable WebSocket realtime and avoid SSL certificate errors
export const createDisabledChannel = (name?: string) => ({
  name: name || "disabled-realtime",
  on: function() { return this; },
  subscribe: function(callback?: (status: string) => void) {
    if (typeof callback === "function") {
      setTimeout(() => callback("SUBSCRIBED"), 0);
    }
    return this;
  },
  unsubscribe: function() { return Promise.resolve(); },
  send: function() { return Promise.resolve(); }
});

if (superdb) {
  superdb.channel = createDisabledChannel;
  superdb.removeChannel = () => Promise.resolve();
  superdb.getChannels = () => [];
  superdb.removeAllChannels = () => Promise.resolve();
}

export const getSuperdb = () => {
  if (!isSuperDbConfigured()) return null;
  return superdb;
};

export type SuperDBClient = any;


