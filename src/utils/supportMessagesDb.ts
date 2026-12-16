import {
  ensureMasterAuthenticatedSession,
  getSuperdb,
  isMissingColumnError,
  sanitizeApiErrorMessage,
  dbUploadSupportAudio,
  dbUploadSupportImage,
} from "../superdb";
import { sanitizeRecordForDb } from "./sanitize";

export type SupportMessageFormat = "text" | "audio" | "image";
export type SupportMessageStatus = "pending" | "answered";

export interface SupportMessageRecord {
  id: string;
  company_id: string | null;
  user_id: string | null;
  company_name: string;
  user_name: string;
  user_email: string;
  subject: string;
  message: string;
  format: SupportMessageFormat;
  audio_url: string | null;
  image_url: string | null;
  media_url: string | null;
  status: SupportMessageStatus;
  admin_reply: string | null;
  replied_at: string | null;
  created_at: string;
}

const TABLE_NAME = "support_messages";

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const msg = `${error.message || ""} ${error.details || ""}`.toLowerCase();
  return (
    error.code === "42P01" ||
    error.status === 404 ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    (msg.includes("relation") && msg.includes("not exist"))
  );
}

/**
 * Permite apenas URLs http(s) ou data URLs seguras de imagem raster / áudio.
 */
export function isSafeSupportMediaUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = String(url).trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("data:image/png;") ||
    lower.startsWith("data:image/jpeg;") ||
    lower.startsWith("data:image/jpg;") ||
    lower.startsWith("data:image/webp;") ||
    lower.startsWith("data:image/gif;") ||
    lower.startsWith("data:audio/")
  ) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function normalizeStatus(row: any): SupportMessageStatus {
  const reply = String(
    row.admin_reply ?? row.admin_response ?? row.resposta_admin ?? row.reply ?? ""
  ).trim();
  const raw = String(row.status || "")
    .trim()
    .toLowerCase();
  if (
    reply.length > 0 ||
    raw === "answered" ||
    raw === "respondido" ||
    raw === "resolved" ||
    raw === "resolvido" ||
    raw === "closed" ||
    raw === "concluido" ||
    raw === "concluído"
  ) {
    return "answered";
  }
  return "pending";
}

function normalizeRow(row: any): SupportMessageRecord {
  const rawAudio = row.audio_url || null;
  const rawImage = row.image_url || null;
  const rawMedia = row.media_url || row.attachment_url || null;

  const rawFormat = String(row.format || row.message_type || row.tipo || "")
    .trim()
    .toLowerCase();

  let format: SupportMessageFormat = "text";
  if (rawFormat === "audio" || rawAudio) {
    format = "audio";
  } else if (rawFormat === "image" || rawFormat === "imagem" || rawImage) {
    format = "image";
  } else if (rawMedia && String(rawMedia).toLowerCase().includes("audio")) {
    format = "audio";
  } else if (rawMedia && isSafeSupportMediaUrl(rawMedia)) {
    format = "image";
  }

  const audioUrl =
    rawAudio || (format === "audio" ? rawMedia : null) || null;
  const imageUrl =
    rawImage || (format === "image" ? rawMedia : null) || null;

  const reply =
    row.admin_reply ?? row.admin_response ?? row.resposta_admin ?? row.reply ?? null;

  return {
    id: String(row.id || `sup_${Date.now()}`),
    company_id: row.company_id ? String(row.company_id) : null,
    user_id: row.user_id ? String(row.user_id) : null,
    company_name: String(
      row.company_name || row.empresa_nome || row.user_name || "Gráfica"
    ).trim(),
    user_name: String(
      row.user_name || row.sender_name || row.company_name || "Cliente"
    ).trim(),
    user_email: String(
      row.user_email || row.email || row.sender_email || ""
    )
      .trim()
      .toLowerCase(),
    subject: String(row.subject || row.assunto || "Solicitação de Suporte").trim(),
    message: String(row.message || row.mensagem || row.content || "").trim(),
    format,
    audio_url: audioUrl && isSafeSupportMediaUrl(audioUrl) ? String(audioUrl) : null,
    image_url: imageUrl && isSafeSupportMediaUrl(imageUrl) ? String(imageUrl) : null,
    media_url: rawMedia && isSafeSupportMediaUrl(rawMedia) ? String(rawMedia) : null,
    status: normalizeStatus(row),
    admin_reply: reply ? String(reply).trim() : null,
    replied_at: row.replied_at || row.answered_at || row.updated_at || null,
    created_at: row.created_at || new Date().toISOString(),
  };
}

function generateSupportId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // fallback
  }
  return `sup_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

async function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") resolve(reader.result);
        else resolve(null);
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

async function compressImageToDataUrl(file: File): Promise<string | null> {
  try {
    const rawUrl = await blobToDataUrl(file);
    if (!rawUrl) return null;
    if (rawUrl.length <= 450_000) return rawUrl;

    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1024;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.78));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = rawUrl;
    });
  } catch {
    return null;
  }
}

/**
 * Insere em support_messages removendo automaticamente colunas que não existam no schema atual.
 */
async function insertWithColumnFallback(
  client: any,
  rawPayload: Record<string, any>
): Promise<{ row: any | null; error?: string }> {
  const payload: Record<string, any> = sanitizeRecordForDb({ ...rawPayload });
  for (let attempt = 0; attempt < 20; attempt++) {
    if (Object.keys(payload).length === 0) {
      return { row: null, error: "Nenhuma coluna compatível encontrada em support_messages." };
    }
    const { data, error } = await client
      .from(TABLE_NAME)
      .insert(payload)
      .select("*")
      .maybeSingle();

    if (!error) {
      return { row: data || payload };
    }

    if (isMissingTableError(error)) {
      return {
        row: null,
        error:
          "Tabela support_messages não encontrada no SuperDB. Crie a tabela support_messages para salvar chamados.",
      };
    }

    const msg = `${error.message || ""} ${error.details || ""}`;
    // Se 'id' der erro de UUID inválido ou default do banco, remove id para deixar o banco gerar
    if (
      payload.id !== undefined &&
      /invalid input syntax for type uuid/i.test(msg)
    ) {
      delete payload.id;
      continue;
    }

    const missingKey = Object.keys(payload).find((k) =>
      isMissingColumnError(error, k)
    );
    if (missingKey) {
      delete payload[missingKey];
      continue;
    }

    return {
      row: null,
      error: sanitizeApiErrorMessage(
        error.message || error.details,
        error.status,
        "Erro ao salvar mensagem na tabela support_messages."
      ),
    };
  }
  return { row: null, error: "Não foi possível inserir na tabela support_messages." };
}

/**
 * Atualiza em support_messages removendo automaticamente colunas que não existam no schema atual.
 */
async function updateWithColumnFallback(
  client: any,
  id: string,
  rawPayload: Record<string, any>
): Promise<{ updated: boolean; error?: string }> {
  const payload: Record<string, any> = sanitizeRecordForDb({ ...rawPayload });
  for (let attempt = 0; attempt < 15; attempt++) {
    if (Object.keys(payload).length === 0) {
      return { updated: false, error: "Nenhuma coluna de resposta encontrada em support_messages." };
    }
    const { data, error } = await client
      .from(TABLE_NAME)
      .update(payload)
      .eq("id", id)
      .select("id");

    if (!error) {
      return { updated: Array.isArray(data) ? data.length > 0 : true };
    }

    if (isMissingTableError(error)) {
      return {
        updated: false,
        error: "Tabela support_messages não encontrada no SuperDB.",
      };
    }

    const missingKey = Object.keys(payload).find((k) =>
      isMissingColumnError(error, k)
    );
    if (missingKey) {
      delete payload[missingKey];
      continue;
    }

    return {
      updated: false,
      error: sanitizeApiErrorMessage(
        error.message || error.details,
        error.status,
        "Erro ao responder chamado em support_messages."
      ),
    };
  }
  return { updated: false, error: "Falha ao atualizar chamado em support_messages." };
}

/**
 * Lista apenas as mensagens enviadas pela gráfica logada (isolamento por company_id / user_id).
 */
export async function fetchClientSupportMessages(params: {
  companyId?: string | null;
  userId?: string | null;
}): Promise<{ messages: SupportMessageRecord[]; error?: string }> {
  const client = getSuperdb();
  if (!client) {
    return { messages: [], error: "SuperDB não está conectado." };
  }

  const companyId = String(params.companyId || "").trim();
  const userId = String(params.userId || "").trim();
  if (!companyId && !userId) {
    return { messages: [] };
  }

  try {
    let queryRes: any = null;
    if (companyId) {
      queryRes = await client
        .from(TABLE_NAME)
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });

      if (queryRes.error && isMissingColumnError(queryRes.error, "company_id") && userId) {
        queryRes = await client
          .from(TABLE_NAME)
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false });
      }
    } else if (userId) {
      queryRes = await client
        .from(TABLE_NAME)
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
    }

    if (queryRes?.error) {
      if (isMissingTableError(queryRes.error)) {
        return {
          messages: [],
          error: "Tabela support_messages não encontrada no SuperDB.",
        };
      }
      return {
        messages: [],
        error: sanitizeApiErrorMessage(
          queryRes.error.message || queryRes.error.details,
          queryRes.error.status,
          "Erro ao carregar histórico de suporte."
        ),
      };
    }

    const rows = Array.isArray(queryRes?.data) ? queryRes.data : [];
    // Se filtrou por company_id e veio vazio mas userId é diferente, tenta complementar por user_id
    if (rows.length === 0 && companyId && userId && companyId !== userId) {
      const byUser = await client
        .from(TABLE_NAME)
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (!byUser.error && Array.isArray(byUser.data)) {
        return { messages: byUser.data.map(normalizeRow) };
      }
    }

    return { messages: rows.map(normalizeRow) };
  } catch (err: any) {
    return {
      messages: [],
      error: err?.message || "Erro inesperado ao carregar mensagens de suporte.",
    };
  }
}

/**
 * Lista TODAS as mensagens de TODAS as gráficas (uso exclusivo da Central Master).
 */
export async function fetchAllSupportMessagesForMaster(): Promise<{
  messages: SupportMessageRecord[];
  pendingCount: number;
  error?: string;
}> {
  const client = getSuperdb();
  if (!client) {
    return { messages: [], pendingCount: 0, error: "SuperDB não está conectado." };
  }

  try {
    const { data, error } = await client
      .from(TABLE_NAME)
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      if (isMissingTableError(error)) {
        return {
          messages: [],
          pendingCount: 0,
          error: "Tabela support_messages não encontrada no SuperDB.",
        };
      }
      return {
        messages: [],
        pendingCount: 0,
        error: sanitizeApiErrorMessage(
          error.message || error.details,
          error.status,
          "Erro ao carregar chamados de support_messages."
        ),
      };
    }

    const messages = (Array.isArray(data) ? data : []).map(normalizeRow);
    const pendingCount = messages.filter((m) => m.status === "pending").length;
    return { messages, pendingCount };
  } catch (err: any) {
    return {
      messages: [],
      pendingCount: 0,
      error: err?.message || "Erro ao consultar chamados de suporte.",
    };
  }
}

export interface CreateSupportMessageInput {
  companyId: string;
  userId: string;
  companyName: string;
  userName: string;
  userEmail: string;
  subject: string;
  message: string;
  format: SupportMessageFormat;
  audioBlob?: Blob | null;
  imageFile?: File | null;
}

/**
 * Envia uma nova mensagem diretamente para a tabela support_messages com status = 'pending'.
 */
export async function createSupportMessage(
  input: CreateSupportMessageInput
): Promise<{ success: boolean; record?: SupportMessageRecord; error?: string }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "SuperDB não está conectado." };
  }

  const cleanSubject = input.subject.trim();
  const cleanMessage = input.message.trim();
  if (!cleanSubject) {
    return { success: false, error: "Informe o assunto da mensagem." };
  }
  if (input.format === "text" && !cleanMessage) {
    return { success: false, error: "Digite a mensagem de texto antes de enviar." };
  }
  if (input.format === "audio" && !input.audioBlob) {
    return { success: false, error: "Grave um áudio antes de enviar." };
  }
  if (input.format === "image" && !input.imageFile) {
    return { success: false, error: "Selecione uma imagem antes de enviar." };
  }

  let audioUrl: string | null = null;
  let imageUrl: string | null = null;

  if (input.format === "audio" && input.audioBlob) {
    if (input.audioBlob.size > 6 * 1024 * 1024) {
      return { success: false, error: "O áudio ultrapassa o limite de 6 MB." };
    }
    audioUrl = await dbUploadSupportAudio(input.audioBlob, input.userId);
    if (!audioUrl) {
      // Fallback seguro em base64 caso o bucket de storage não esteja criado
      audioUrl = await blobToDataUrl(input.audioBlob);
    }
    if (!audioUrl) {
      return { success: false, error: "Não foi possível processar o áudio gravado." };
    }
  }

  if (input.format === "image" && input.imageFile) {
    if (!input.imageFile.type.startsWith("image/")) {
      return { success: false, error: "Selecione um arquivo de imagem válido (PNG, JPG ou WEBP)." };
    }
    if (input.imageFile.size > 10 * 1024 * 1024) {
      return { success: false, error: "A imagem ultrapassa o limite de 10 MB." };
    }
    imageUrl = await dbUploadSupportImage(input.imageFile, input.userId);
    if (!imageUrl) {
      // Fallback comprimido em JPEG base64 caso o bucket de storage não esteja criado
      imageUrl = await compressImageToDataUrl(input.imageFile);
    }
    if (!imageUrl) {
      return { success: false, error: "Não foi possível processar a imagem selecionada." };
    }
  }

  const nowIso = new Date().toISOString();
  const finalMessage =
    cleanMessage ||
    (input.format === "audio"
      ? "Mensagem de áudio enviada em anexo."
      : "Imagem enviada em anexo.");

  const mediaUrl = audioUrl || imageUrl || null;

  const payload: Record<string, any> = {
    id: generateSupportId(),
    company_id: input.companyId || input.userId,
    user_id: input.userId,
    company_name: input.companyName.trim() || input.userName.trim() || "Minha Gráfica",
    user_name: input.userName.trim() || input.companyName.trim() || "Cliente",
    user_email: input.userEmail.trim().toLowerCase(),
    email: input.userEmail.trim().toLowerCase(),
    subject: cleanSubject,
    message: finalMessage,
    format: input.format,
    message_type: input.format,
    audio_url: audioUrl,
    image_url: imageUrl,
    media_url: mediaUrl,
    status: "pending",
    admin_reply: null,
    admin_response: null,
    created_at: nowIso,
    updated_at: nowIso,
  };

  const res = await insertWithColumnFallback(client, payload);
  if (res.error || !res.row) {
    return {
      success: false,
      error: res.error || "Erro ao registrar mensagem em support_messages.",
    };
  }

  return {
    success: true,
    record: normalizeRow(res.row),
  };
}

/**
 * Master responde e conclui o chamado diretamente na tabela support_messages.
 */
export async function replySupportMessage(
  messageId: string,
  replyText: string
): Promise<{ success: boolean; error?: string }> {
  const client = getSuperdb();
  if (!client) {
    return { success: false, error: "SuperDB não está conectado." };
  }

  const authCheck = await ensureMasterAuthenticatedSession();
  if (!authCheck.authenticated) {
    return {
      success: false,
      error:
        authCheck.error ||
        "Sessão Master não autenticada no SuperDB Auth para responder chamados.",
    };
  }

  const cleanReply = replyText.trim();
  if (!messageId || !cleanReply) {
    return { success: false, error: "Digite uma resposta antes de enviar." };
  }

  const nowIso = new Date().toISOString();
  const res = await updateWithColumnFallback(client, messageId, {
    admin_reply: cleanReply,
    admin_response: cleanReply,
    resposta_admin: cleanReply,
    status: "answered",
    replied_at: nowIso,
    updated_at: nowIso,
  });

  if (res.error) {
    return { success: false, error: res.error };
  }
  if (!res.updated) {
    return {
      success: false,
      error:
        "Nenhum registro foi atualizado em support_messages. Verifique as permissões UPDATE (RLS).",
    };
  }
  return { success: true };
}
