export interface ExtractedReceiptItem {
  nome: string;
  quantidade: number;
  valor_unitario_custo: number;
}

const MAX_RECEIPT_BYTES = 290 * 1024;

const formatTechnicalReaderError = (
  statusCode: number | undefined,
  rawMessage?: string
): string => {
  const codeLabel = statusCode ? String(statusCode) : "rede/cliente";
  const msg = String(rawMessage || "").trim() || "Erro desconhecido ao processar comprovante.";
  if (msg.includes("Detalhe técnico:")) {
    return msg;
  }
  if (statusCode === 413) {
    return `Imagem excedeu o limite de tamanho. Detalhe técnico: 413 - ${msg}`;
  }
  return `Falha ao analisar notinha. Detalhe técnico: ${codeLabel} - ${msg}`;
};

export const compressImageFileToBase64 = (
  file: File,
  maxWidth = 800,
  maxHeight = 800
): Promise<{ base64: string; mimeType: string }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const resultStr = String(event.target?.result || "");
      const img = new Image();
      img.onload = () => {
        const maxDim = Math.min(maxWidth, maxHeight);
        let width = img.width || 800;
        let height = img.height || 600;

        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          const parts = resultStr.split(",");
          resolve({
            base64: parts[1] || resultStr,
            mimeType: file.type || "image/jpeg",
          });
          return;
        }

        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const qualities = [0.65, 0.55, 0.45, 0.35];
        let bestBase64 = "";
        for (const q of qualities) {
          const dataUrl = canvas.toDataURL("image/jpeg", q);
          const b64 = dataUrl.includes(",") ? dataUrl.split(",")[1] : dataUrl;
          bestBase64 = b64;
          if (Math.ceil((b64.length * 3) / 4) <= MAX_RECEIPT_BYTES) {
            resolve({ base64: b64, mimeType: "image/jpeg" });
            return;
          }
        }

        const smallCanvas = document.createElement("canvas");
        smallCanvas.width = Math.max(1, Math.round(width * 0.75));
        smallCanvas.height = Math.max(1, Math.round(height * 0.75));
        const smallCtx = smallCanvas.getContext("2d");
        if (smallCtx) {
          smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
          const url = smallCanvas.toDataURL("image/jpeg", 0.55);
          const b64 = url.includes(",") ? url.split(",")[1] : url;
          resolve({ base64: b64, mimeType: "image/jpeg" });
          return;
        }

        resolve({
          base64: bestBase64 || resultStr.split(",")[1] || "",
          mimeType: "image/jpeg",
        });
      };
      img.onerror = () => {
        const parts = resultStr.split(",");
        resolve({
          base64: parts[1] || "",
          mimeType: file.type || "image/jpeg",
        });
      };
      img.src = resultStr;
    };
    reader.onerror = () =>
      reject(reader.error || new Error("Falha ao ler a foto da notinha."));
  });
};

export async function analyzeReceiptImageFile(
  file: File
): Promise<ExtractedReceiptItem[]> {
  const { base64, mimeType } = await compressImageFileToBase64(file);
  const pureBase64 = base64
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "");
  if (!pureBase64) {
    throw new Error("Não foi possível preparar a imagem para análise.");
  }

  const res = await fetch("/api/analyze-receipt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64: pureBase64,
      mimeType,
    }),
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(
      formatTechnicalReaderError(
        res.status,
        `Resposta não-JSON do servidor: ${text.slice(0, 200)}`
      )
    );
  }

  if (!res.ok) {
    const rawErr =
      data?.technicalMessage ||
      data?.error ||
      data?.message ||
      text.slice(0, 250) ||
      res.statusText;
    throw new Error(formatTechnicalReaderError(res.status, rawErr));
  }

  const rawItems = Array.isArray(data?.items)
    ? data.items
    : data?.nome || data?.description
    ? [data]
    : [];

  if (rawItems.length === 0) {
    throw new Error(
      "Nenhum produto foi identificado na imagem. Tente uma foto mais nítida e bem iluminada."
    );
  }

  return rawItems
    .map((item: any) => ({
      nome: String(item.nome || item.description || "").trim(),
      quantidade: Math.max(
        1,
        Math.round(Number(item.quantidade ?? item.estoque_atual ?? 1) || 1)
      ),
      valor_unitario_custo: Math.max(
        0,
        Number(
          Number(
            item.valor_unitario_custo ?? item.preco_custo ?? item.costPrice ?? 0
          ).toFixed(2)
        )
      ),
    }))
    .filter((item: ExtractedReceiptItem) => item.nome.length > 0);
}
