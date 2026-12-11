export interface ExtractedReceiptItem {
  nome: string;
  quantidade: number;
  valor_unitario_custo: number;
}

export const compressImageFileToBase64 = (
  file: File,
  maxWidth = 1600,
  maxHeight = 1600
): Promise<{ base64: string; mimeType: string }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const resultStr = String(event.target?.result || "");
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
        } else {
          if (height > maxHeight) {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);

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
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        const parts = dataUrl.split(",");
        resolve({
          base64: parts[1] || resultStr.split(",")[1] || "",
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
  if (!base64) {
    throw new Error("Não foi possível preparar a imagem para análise.");
  }

  const res = await fetch("/api/analyze-receipt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      imageBase64: base64,
      mimeType,
    }),
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      `Não foi possível interpretar a resposta do servidor (Status ${res.status}).`
    );
  }

  if (!res.ok) {
    throw new Error(
      data?.error || `Erro ao analisar notinha (Status ${res.status}).`
    );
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
