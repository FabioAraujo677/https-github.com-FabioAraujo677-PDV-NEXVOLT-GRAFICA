// Utilitário centralizado de sanitização contra XSS, injeção de scripts e payloads inválidos

const DANGEROUS_HTML_TAG_REGEX =
  /<\s*(script|iframe|object|embed|applet|meta|link|style|base|form|svg|math)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>|<\s*(script|iframe|object|embed|applet|meta|link|style|base|form|svg|math)\b[^>]*\/?>/gi;
const ANY_HTML_TAG_REGEX = /<\/?[a-z][a-z0-9:-]*(\s+[^>]*)?>/gi;
const EVENT_HANDLER_REGEX = /\bon[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const DANGEROUS_URI_REGEX = /(?:javascript|vbscript|data\s*:\s*text\/html|data\s*:\s*image\/svg\+xml)\s*:/gi;
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * Escapa caracteres HTML especiais para renderização segura em templates HTML / janelas de impressão.
 */
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sanitiza texto de entrada do usuário antes de salvar no SuperDB.
 * Remove scripts, tags HTML perigosas, handlers inline (onload/onerror/onclick) e URIs executáveis,
 * preservando acentuação, pontuação comercial e quebras de linha normais.
 */
export function sanitizeTextInput(
  value: unknown,
  options?: { maxLength?: number; preserveNewlines?: boolean }
): string {
  if (value === null || value === undefined) return "";
  let s = String(value);

  // Remove caracteres de controle invisíveis (mantendo \n e \t quando permitido)
  s = s.replace(CONTROL_CHARS_REGEX, "");

  // Remove blocos <script>, <iframe>, <svg>, etc. e seus conteúdos
  s = s.replace(DANGEROUS_HTML_TAG_REGEX, "");

  // Remove handlers de evento HTML e URIs javascript:/vbscript:/data:text/html
  s = s.replace(EVENT_HANDLER_REGEX, "");
  s = s.replace(DANGEROUS_URI_REGEX, "");

  // Remove quaisquer outras tags HTML restantes (<img ...>, <a ...>, etc.)
  s = s.replace(ANY_HTML_TAG_REGEX, "");

  if (options?.preserveNewlines === false) {
    s = s.replace(/[\r\n\t]+/g, " ");
  }

  s = s.trim();

  if (options?.maxLength && options.maxLength > 0 && s.length > options.maxLength) {
    s = s.slice(0, options.maxLength).trim();
  }

  return s;
}

/**
 * Sanitiza URLs ou imagens Base64 antes de salvar/renderizar.
 * Permite apenas https://, http://, caminhos relativos /..., blob: ou data:image/(png|jpeg|jpg|webp|gif).
 * Bloqueia javascript:, data:text/html e data:image/svg+xml.
 */
export function sanitizeImageOrUrl(value: unknown): string {
  if (value === null || value === undefined) return "";
  const trimmed = String(value).replace(CONTROL_CHARS_REGEX, "").trim();
  if (!trimmed) return "";

  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:text/") ||
    lower.startsWith("data:application/") ||
    lower.startsWith("data:image/svg")
  ) {
    return "";
  }

  if (
    lower.startsWith("https://") ||
    lower.startsWith("http://") ||
    lower.startsWith("/") ||
    lower.startsWith("blob:")
  ) {
    return trimmed;
  }

  if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[a-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  return "";
}

const SKIP_TEXT_SANITIZE_KEYS = new Set([
  "id",
  "user_id",
  "company_id",
  "owner_id",
  "empresa_id",
  "tenant_id",
  "atendente_id",
  "created_at",
  "updated_at",
  "deleted_at",
  "data_criacao",
  "data_hora",
  "timestamp",
  "date",
  "due_date",
  "paid_until",
  "trial_ends_at",
  "last_payment_id",
  "mp_preapproval_id",
  "password",
  "senha",
  "senha_hash",
]);

const URL_OR_IMAGE_KEYS = new Set([
  "logo",
  "logo_url",
  "image",
  "image_url",
  "audio_url",
  "url",
  "avatar_url",
]);

/**
 * Sanitiza recursivamente todas as strings de um objeto/array antes do envio ao SuperDB,
 * respeitando campos de imagem/URL e chaves técnicas/datas.
 */
export function sanitizeRecordForDb<T>(input: T, depth = 0): T {
  if (depth > 8 || input === null || input === undefined) return input;

  if (typeof input === "string") {
    return sanitizeTextInput(input) as unknown as T;
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeRecordForDb(item, depth + 1)) as unknown as T;
  }

  if (typeof input === "object" && Object.prototype.toString.call(input) === "[object Object]") {
    const out: Record<string, any> = {};
    for (const [key, val] of Object.entries(input as Record<string, any>)) {
      const lowerKey = key.toLowerCase();
      if (SKIP_TEXT_SANITIZE_KEYS.has(lowerKey)) {
        out[key] = val;
      } else if (URL_OR_IMAGE_KEYS.has(lowerKey) && typeof val === "string") {
        out[key] = sanitizeImageOrUrl(val);
      } else if (typeof val === "string" && /^data:image\//i.test(val.trim())) {
        out[key] = sanitizeImageOrUrl(val);
      } else {
        out[key] = sanitizeRecordForDb(val, depth + 1);
      }
    }
    return out as T;
  }

  return input;
}
