import defaultPrintshopBg from "../assets/images/default_printshop_bg_1797696265089.jpg";

export const OFFICIAL_DEFAULT_BACKGROUND = defaultPrintshopBg;

const USER_CUSTOM_BG_PREFIX = "NUCLEO_USER_CUSTOM_BG_";
export const USER_CUSTOM_BG_UPDATED_EVENT = "user_custom_background_updated";

export function getUserCustomBackgroundStorageKey(userId: string): string {
  return `${USER_CUSTOM_BG_PREFIX}${userId}`;
}

export function getUserCustomBackground(userId?: string | null): string | null {
  if (!userId || typeof window === "undefined") return null;
  try {
    const val = window.localStorage.getItem(getUserCustomBackgroundStorageKey(userId));
    return val && val.trim() ? val : null;
  } catch {
    return null;
  }
}

export function resolveUserBackgroundUrl(userId?: string | null): string {
  return getUserCustomBackground(userId) || OFFICIAL_DEFAULT_BACKGROUND;
}

export function saveUserCustomBackground(userId: string, dataUrl: string): boolean {
  if (!userId || !dataUrl || typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(getUserCustomBackgroundStorageKey(userId), dataUrl);
    window.dispatchEvent(
      new CustomEvent(USER_CUSTOM_BG_UPDATED_EVENT, {
        detail: { userId, bgUrl: dataUrl },
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function clearUserCustomBackground(userId?: string | null): void {
  if (typeof window === "undefined") return;
  if (userId) {
    try {
      window.localStorage.removeItem(getUserCustomBackgroundStorageKey(userId));
    } catch {
      // Ignore storage removal errors
    }
    window.dispatchEvent(
      new CustomEvent(USER_CUSTOM_BG_UPDATED_EVENT, {
        detail: { userId, bgUrl: null },
      })
    );
  }
}

export function compressBackgroundImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Selecione um arquivo de imagem válido (JPG, PNG ou WebP)."));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo de imagem."));
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Formato de imagem inválido."));
        return;
      }

      const img = new Image();
      img.onerror = () => reject(new Error("Falha ao processar a imagem selecionada."));
      img.onload = () => {
        try {
          const maxW = 1920;
          const maxH = 1080;
          const scale = Math.min(1, maxW / img.width, maxH / img.height);
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Contexto gráfico indisponível."));
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL("image/jpeg", 0.85);
          resolve(compressed);
        } catch (err) {
          reject(err instanceof Error ? err : new Error("Erro ao otimizar a imagem."));
        }
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
