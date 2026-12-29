import React, { useState, useMemo, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "motion/react";
import { emitGlobalToast } from "../utils/globalFeedback";
import {
  TrendingDown,
  Plus,
  Trash2,
  Calendar,
  Filter,
  BarChart3,
  Receipt,
  Download,
  AlertCircle,
  TrendingUp,
  Briefcase,
  Layers,
  X,
  Calculator,
  Camera,
  Upload,
  Loader2,
  AlertTriangle,
  Eye,
  RefreshCw,
  FileImage,
  CheckCircle2,
  Edit,
  Phone
} from "lucide-react";
import { BusinessSegment, CompanyProfile, Expense, ExpenseItemDetail, ExpenseSegment, Sale, getSaleOperationCost, getSaleTotalCost, CashRegisterState, User, inferExpenseSegment, inferSaleSegment, resolveCompanyModules, getTodayBrasiliaYMD, parseLocalDateStr } from "../types";
import { dbSaveExpense, isSuperDbConfigured, resolveCompanyId } from "../superdb";
import { loadExpenseSegmentMap, setExpenseSegmentInCache } from "../utils/segmentStorage";
import {
  computeConsolidatedFinancials,
  computeGoalBreakdown,
  createPeriodRangeMatcher,
  createSegmentMatcherForExpense,
  createSegmentMatcherForSale,
} from "../utils/financialMetrics";
import { MonthlyBill } from "./MonthlyExpensesMeta";
import { dedupeById } from "../utils/dedupe";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie
} from "recharts";

interface ExpensesManagerProps {
  expenses: Expense[];
  onAddExpense: (expense: Expense) => void | Promise<boolean | void>;
  onDeleteExpense: (id: string) => void;
  sales: Sale[];
  bills?: MonthlyBill[];
  daysWorked?: number;
  cashRegister?: CashRegisterState;
  onRequestOpenRegister?: () => void;
  currentUser?: User | null;
  adminUnlocked?: boolean;
  globalFilterPeriod?: "all" | "today" | "yesterday" | "week" | "month" | "custom";
  globalStartDate?: string;
  globalEndDate?: string;
  onSelectGlobalPeriod?: (period: "all" | "today" | "yesterday" | "week" | "month" | "custom") => void;
  onGlobalDateRangeChange?: (start: string, end: string) => void;
  company?: CompanyProfile;
  selectedSegmentFilter?: "all" | BusinessSegment;
}

const CATEGORY_COLORS: { [key: string]: string } = {
  "Materiais/Insumos": "#f43f5e", // Rose
  "Ferramentas": "#f59e0b", // Amber
  "Combustível/Viagem": "#06b6d4", // Cyan
  "Luz/Água/Aluguel": "#8b5cf6", // Purple
  "Alimentação": "#ec4899", // Pink
  "Comissões/Mão de Obra": "#10b981", // Emerald
  "Manutenção": "#ea580c", // Orange
  "Outros": "#64748b", // Slate
};

const formatDisplayDate = (dateStr: string) => {
  if (!dateStr) return "S/D";
  try {
    let cleanDate = dateStr;
    if (dateStr.includes("T")) {
      cleanDate = dateStr.split("T")[0];
    }
    const parts = cleanDate.split("-");
    if (parts.length === 3) {
      const year = parts[0];
      const month = parts[1];
      const day = parts[2];
      if (year.length === 4 && month.length === 2 && day.length === 2) {
        return `${day}/${month}/${year}`;
      }
    }
    const parsed = new Date(dateStr);
    if (!isNaN(parsed.getTime())) {
      return parsed.toLocaleDateString("pt-BR");
    }
  } catch (e) {
    console.error("formatDisplayDate error:", e);
  }
  return dateStr;
};

const CATEGORIES = [
  "Materiais/Insumos",
  "Ferramentas",
  "Combustível/Viagem",
  "Luz/Água/Aluguel",
  "Alimentação",
  "Comissões/Mão de Obra",
  "Manutenção",
  "Outros"
];

const getLocalDateFromISO = (isoStr: string): string => parseLocalDateStr(isoStr);

const parseExpenseDescription = (desc: string) => {
  if (!desc) return { cleanDesc: "", method: "dinheiro" };
  const trimmed = desc.trim();
  if (trimmed.startsWith("[Dinheiro]")) {
    return { cleanDesc: trimmed.replace("[Dinheiro]", "").trim(), method: "dinheiro" };
  }
  if (trimmed.startsWith("[Pix]")) {
    return { cleanDesc: trimmed.replace("[Pix]", "").trim(), method: "pix" };
  }
  if (trimmed.startsWith("[Cartão]") || trimmed.startsWith("[Cartao]")) {
    return { cleanDesc: trimmed.replace(/\[Cartã?o\]/, "").trim(), method: "cartão" };
  }
  
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("[dinheiro]")) {
    return { cleanDesc: trimmed.substring(10).trim(), method: "dinheiro" };
  }
  if (lower.startsWith("[pix]")) {
    return { cleanDesc: trimmed.substring(5).trim(), method: "pix" };
  }
  if (lower.startsWith("[cartão]") || lower.startsWith("[cartao]")) {
    return { cleanDesc: trimmed.replace(/\[cartã?o\]/i, "").trim(), method: "cartão" };
  }

  // Word matches:
  if (lower.includes("dinheiro")) return { cleanDesc: trimmed, method: "dinheiro" };
  if (lower.includes("pix")) return { cleanDesc: trimmed, method: "pix" };
  if (lower.includes("cartão") || lower.includes("cartao")) return { cleanDesc: trimmed, method: "cartão" };

  return { cleanDesc: trimmed, method: "dinheiro" };
};

const getSaleOrderDate = (sale: Sale): string => {
  if (sale.orderDate) return sale.orderDate;
  if (sale.payments && sale.payments.length > 0) {
    return sale.payments[0].date;
  }
  return sale.date;
};

interface ReceiptPhotoPart {
  id: string;
  dataUrl: string;
  base64: string;
  mimeType: string;
  fileName: string;
}

export function ExpensesManager({
  expenses,
  onAddExpense,
  onDeleteExpense,
  sales,
  bills = [],
  daysWorked = 1,
  cashRegister,
  onRequestOpenRegister,
  currentUser,
  adminUnlocked,
  globalFilterPeriod,
  globalStartDate,
  globalEndDate,
  onSelectGlobalPeriod,
  onGlobalDateRangeChange,
  company,
  selectedSegmentFilter = "all",
}: ExpensesManagerProps) {
  const isAttendant = currentUser && (
    currentUser.role === "atendente" ||
    currentUser.role === "seller" ||
    (currentUser.owner_id && currentUser.owner_id !== currentUser.id && currentUser.role !== "administrador" && !currentUser.is_admin)
  ) && !adminUnlocked;
  const companyScopeId = resolveCompanyId(currentUser);
  const [expenseSegMap, setExpenseSegMap] = useState<Record<string, ExpenseSegment>>(() =>
    loadExpenseSegmentMap(companyScopeId)
  );
  // Expense registration form state
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [description, setDescription] = useState("");
  const [value, setValue] = useState("");
  const [category, setCategory] = useState("Materiais/Insumos");
  const [segmento, setSegmento] = useState<ExpenseSegment>("Geral");
  const [paymentMethod, setPaymentMethod] = useState<"dinheiro" | "pix" | "cartão">("dinheiro");
  const [date, setDate] = useState(() => getTodayBrasiliaYMD());

  const getExpenseSeg = (exp: Expense): ExpenseSegment => {
    const cached = expenseSegMap[exp.id];
    if (exp.segmento || exp.segment) return inferExpenseSegment(exp);
    if (cached) return cached;
    return inferExpenseSegment(exp);
  };

  // Success message state
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  
  // AI Scanned expense/receipt states
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isPreRegistered, setIsPreRegistered] = useState(false);
  const [scannedFileName, setScannedFileName] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [receiptParts, setReceiptParts] = useState<ReceiptPhotoPart[]>([]);
  const [extractedItems, setExtractedItems] = useState<ExpenseItemDetail[]>([]);
  const [receiptPhone, setReceiptPhone] = useState("");
  const [showAiConfirmModal, setShowAiConfirmModal] = useState(false);
  const [isConfirmSaving, setIsConfirmSaving] = useState(false);

  // Live Camera Viewfinder Modal states
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [cameraJustCapturedPartId, setCameraJustCapturedPartId] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [availableCameras, setAvailableCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);
  const imageCleanupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  // View full size receipt modal
  const [activeViewingReceipt, setActiveViewingReceipt] = useState<string | null>(null);

  const clearTemporaryImage = () => {
    if (imageCleanupTimerRef.current) {
      clearTimeout(imageCleanupTimerRef.current);
      imageCleanupTimerRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    setImage(null);
    setReceiptParts([]);
    setCameraJustCapturedPartId(null);
    setActiveViewingReceipt((prev) =>
      prev && (prev.startsWith("blob:") || prev.startsWith("data:image/")) ? null : prev
    );
    setScannedFileName("");
  };

  useEffect(() => {
    return () => {
      if (imageCleanupTimerRef.current) {
        clearTimeout(imageCleanupTimerRef.current);
        imageCleanupTimerRef.current = null;
      }
      if (activeObjectUrlRef.current) {
        URL.revokeObjectURL(activeObjectUrlRef.current);
        activeObjectUrlRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!isCameraActive || cameraJustCapturedPartId) return;
    const attachStream = () => {
      if (videoRef.current && streamRef.current && videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
    };
    attachStream();
    const timer = setTimeout(attachStream, 80);
    return () => clearTimeout(timer);
  }, [isCameraActive, cameraJustCapturedPartId]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
    setCameraJustCapturedPartId(null);
    setCameraError(null);
  };

  const startCamera = async (deviceId?: string) => {
    setCameraError(null);
    try {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }

      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error("Câmera ao vivo não suportada neste navegador. Use o envio de arquivo.");
      }

      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? {
              deviceId: { exact: deviceId },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            }
          : {
              facingMode: { ideal: "environment" },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
        audio: false,
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current = stream;

      const primaryTrack = stream.getVideoTracks()[0];
      if (primaryTrack) {
        try {
          const capabilities = primaryTrack.getCapabilities?.() as any;
          if (capabilities?.focusMode?.includes?.("continuous")) {
            await primaryTrack.applyConstraints({
              advanced: [{ focusMode: "continuous" } as any],
            });
          }
        } catch {
          // ignore unsupported continuous focus constraint
        }
      }

      setIsCameraActive(true);

      // Enumerate cameras for user selection if multiple cameras exist
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = devices.filter((d) => d.kind === "videoinput");
        setAvailableCameras(videoDevices);
        const activeDeviceId = primaryTrack?.getSettings?.()?.deviceId;
        if (deviceId) {
          setSelectedCameraId(deviceId);
        } else if (activeDeviceId) {
          setSelectedCameraId(activeDeviceId);
        } else if (videoDevices.length > 0) {
          setSelectedCameraId(videoDevices[0].deviceId);
        }
      } catch (e) {}

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 150);
    } catch (err: any) {
      console.warn("Live camera start failed, fallback to native picker:", err);
      setCameraError(err.message || "Não foi possível acessar a câmera do dispositivo.");
      // If mobile or permission issue, trigger mobile camera directly
      if (mobileCameraInputRef.current) {
        mobileCameraInputRef.current.click();
      }
    }
  };

  const formatTechnicalScanError = (
    statusCode: number | undefined,
    rawMessage?: string
  ): string => {
    const codeLabel = statusCode ? String(statusCode) : "rede/cliente";
    const msg = String(rawMessage || "").trim() || "Erro desconhecido ao processar comprovante.";
    if (msg.includes("Detalhe técnico:")) {
      return msg;
    }
    if (statusCode === 413) {
      return `A imagem excedeu o limite de tamanho do servidor. Detalhe técnico: 413 - ${msg}`;
    }
    if (statusCode === 503) {
      return `Servidor de leitura ocupado no momento. Detalhe técnico: 503 - ${msg}`;
    }
    return `Não foi possível ler o comprovante automaticamente. Detalhe técnico: ${codeLabel} - ${msg}`;
  };

  const MAX_RECEIPT_BYTES = 290 * 1024; // Garante envio abaixo de 300KB (limite Vercel)

  const encodeImageSourceUnder300KB = (
    source: CanvasImageSource,
    srcWidth: number,
    srcHeight: number,
    maxDimension = 800,
    initialQuality = 0.65
  ): { dataUrl: string; pureBase64: string } => {
    let targetW = Math.max(1, srcWidth);
    let targetH = Math.max(1, srcHeight);
    if (targetW > maxDimension || targetH > maxDimension) {
      const ratio = Math.min(maxDimension / targetW, maxDimension / targetH);
      targetW = Math.max(1, Math.round(targetW * ratio));
      targetH = Math.max(1, Math.round(targetH * ratio));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { dataUrl: "", pureBase64: "" };
    }
    ctx.drawImage(source, 0, 0, targetW, targetH);

    const qualities = [initialQuality, 0.55, 0.45, 0.35];
    let bestDataUrl = "";
    let bestBase64 = "";

    for (const q of qualities) {
      const url = canvas.toDataURL("image/jpeg", q);
      const b64 = url.includes(",") ? url.split(",")[1] : url;
      bestDataUrl = url;
      bestBase64 = b64;
      const estimatedBytes = Math.ceil((b64.length * 3) / 4);
      if (estimatedBytes <= MAX_RECEIPT_BYTES) {
        return { dataUrl: bestDataUrl, pureBase64: bestBase64 };
      }
    }

    // Fallback: reduz dimensões extras se imagem muito densa ainda passar de 290KB
    const smallCanvas = document.createElement("canvas");
    smallCanvas.width = Math.max(1, Math.round(targetW * 0.75));
    smallCanvas.height = Math.max(1, Math.round(targetH * 0.75));
    const smallCtx = smallCanvas.getContext("2d");
    if (smallCtx) {
      smallCtx.drawImage(canvas, 0, 0, smallCanvas.width, smallCanvas.height);
      const url = smallCanvas.toDataURL("image/jpeg", 0.55);
      const b64 = url.includes(",") ? url.split(",")[1] : url;
      return { dataUrl: url, pureBase64: b64 };
    }

    return { dataUrl: bestDataUrl, pureBase64: bestBase64 };
  };

  const schedulePartsAutoCleanup = () => {
    if (imageCleanupTimerRef.current) {
      clearTimeout(imageCleanupTimerRef.current);
    }
    imageCleanupTimerRef.current = setTimeout(() => {
      clearTemporaryImage();
      imageCleanupTimerRef.current = null;
    }, 5 * 60 * 1000);
  };

  const captureCameraPhoto = () => {
    if (!videoRef.current) return;
    try {
      const video = videoRef.current;
      const rawWidth = video.videoWidth > 0 ? video.videoWidth : 1280;
      const rawHeight = video.videoHeight > 0 ? video.videoHeight : 720;
      const { dataUrl, pureBase64 } = encodeImageSourceUnder300KB(
        video,
        rawWidth,
        rawHeight,
        800,
        0.65
      );

      if (!pureBase64) {
        stopCamera();
        setScanError(
          formatTechnicalScanError(undefined, "Falha ao codificar imagem capturada via canvas.")
        );
        return;
      }

      const partId = `part_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const newPart: ReceiptPhotoPart = {
        id: partId,
        dataUrl: dataUrl || `data:image/jpeg;base64,${pureBase64}`,
        base64: pureBase64,
        mimeType: "image/jpeg",
        fileName: `parte_${receiptParts.length + 1}.jpg`,
      };

      setReceiptParts((prev) => [...prev, newPart]);
      setImage(newPart.dataUrl);
      setScannedFileName(`${receiptParts.length + 1} parte(s) da nota`);
      schedulePartsAutoCleanup();
      setCameraJustCapturedPartId(partId);
    } catch (err: any) {
      console.error("Capture photo error:", err);
      stopCamera();
      setScanError(formatTechnicalScanError(undefined, err?.message || "Erro ao capturar foto."));
    }
  };

  const compressAndResizeImage = (
    file: File,
    maxWidth = 800,
    maxHeight = 800
  ): Promise<{ base64: string; type: string; dataUrl: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const resultStr = event.target?.result as string;
        if (!resultStr) {
          resolve({ base64: "", type: file.type || "image/jpeg", dataUrl: "" });
          return;
        }

        if (!file.type.startsWith("image/")) {
          const parts = resultStr.split(",");
          resolve({
            base64: parts[1] || "",
            type: file.type || "application/octet-stream",
            dataUrl: resultStr,
          });
          return;
        }

        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = Math.min(maxWidth, maxHeight);
            const { dataUrl, pureBase64 } = encodeImageSourceUnder300KB(
              img,
              img.width || 800,
              img.height || 600,
              maxDim,
              0.65
            );
            if (pureBase64) {
              resolve({ base64: pureBase64, type: "image/jpeg", dataUrl });
            } else {
              const fallbackParts = resultStr.split(",");
              resolve({
                base64: fallbackParts[1] || "",
                type: file.type || "image/jpeg",
                dataUrl: resultStr,
              });
            }
          } catch {
            const parts = resultStr.split(",");
            resolve({
              base64: parts[1] || "",
              type: file.type || "image/jpeg",
              dataUrl: resultStr,
            });
          }
        };
        img.onerror = () => {
          const parts = resultStr.split(",");
          resolve({
            base64: parts[1] || "",
            type: file.type || "image/jpeg",
            dataUrl: resultStr,
          });
        };
        img.src = resultStr;
      };
      reader.onerror = () => reject(reader.error || new Error("Falha ao ler o arquivo de imagem."));
    });
  };

  const normalizeScannedDate = (rawDate: unknown): string => {
    const str = typeof rawDate === "string" ? rawDate.trim() : "";
    if (!str) return "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
    const brMatch = str.match(/(\d{2})[\/\-](\d{2})[\/\-](\d{4})/);
    if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
    const isoMatch = str.match(/(\d{4})[\/\-](\d{2})[\/\-](\d{2})/);
    if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    return "";
  };

  const processReceiptImages = async (partsToAnalyze: ReceiptPhotoPart[]) => {
    if (!Array.isArray(partsToAnalyze) || partsToAnalyze.length === 0) {
      setScanError("Adicione ou fotografe ao menos uma foto do comprovante antes de analisar.");
      return;
    }

    setIsScanning(true);
    setScanError(null);
    setScannedFileName(
      partsToAnalyze.length === 1
        ? partsToAnalyze[0].fileName
        : `${partsToAnalyze.length} partes do comprovante`
    );
    setIsPreRegistered(true);

    try {
      const cleanedImages = partsToAnalyze.map((part) => ({
        imageBase64: part.base64
          .replace(/^data:[^;]+;base64,/i, "")
          .replace(/\s+/g, ""),
        mimeType: part.mimeType || "image/jpeg",
      }));

      const response = await fetch("/api/analyze-expense", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          images: cleanedImages,
          imageBase64: cleanedImages[0].imageBase64,
          mimeType: cleanedImages[0].mimeType,
        }),
      });

      const rawResponseText = await response.text();
      let data: any = null;
      try {
        data = rawResponseText ? JSON.parse(rawResponseText) : {};
      } catch {
        data = null;
      }

      if (!response.ok) {
        const realMessage =
          data?.technicalMessage ||
          data?.error ||
          data?.message ||
          (rawResponseText ? rawResponseText.slice(0, 280) : "") ||
          response.statusText ||
          "Erro HTTP sem corpo de resposta";
        setScanError(formatTechnicalScanError(response.status, realMessage));
        return;
      }

      if (!data || typeof data !== "object") {
        setScanError(
          formatTechnicalScanError(
            response.status,
            `Resposta inválida (não-JSON): ${rawResponseText.slice(0, 200)}`
          )
        );
        return;
      }

      const estabelecimento =
        typeof data.estabelecimento === "string" ? data.estabelecimento.trim() : "";
      const fallbackDescricao =
        typeof data.descricao === "string" ? data.descricao.trim() : "";
      const extractedPhone =
        typeof data.telefone === "string" ? data.telefone.trim() : "";

      if (estabelecimento) {
        setDescription(estabelecimento);
      } else if (fallbackDescricao) {
        setDescription(fallbackDescricao);
      }
      setReceiptPhone(extractedPhone);

      const rawTotal = data.valor_total ?? data.valor;
      const parsedTotal = typeof rawTotal === "number"
        ? rawTotal
        : Number(String(rawTotal || "0").replace(/R\$/gi, "").replace(/\s+/g, "").replace(",", "."));

      if (Number.isFinite(parsedTotal) && parsedTotal > 0) {
        setValue(parsedTotal.toFixed(2));
      }

      const normalizedDate = normalizeScannedDate(data.data);
      if (normalizedDate) {
        setDate(normalizedDate);
      } else {
        const localDate = new Date();
        const year = localDate.getFullYear();
        const month = String(localDate.getMonth() + 1).padStart(2, "0");
        const day = String(localDate.getDate()).padStart(2, "0");
        setDate(`${year}-${month}-${day}`);
      }

      if (data.categoria && CATEGORIES.includes(data.categoria)) {
        setCategory(data.categoria);
      }

      if (Array.isArray(data.itens)) {
        const structuredItems: ExpenseItemDetail[] = data.itens
          .map((item: any): ExpenseItemDetail | null => {
            if (typeof item === "string" && item.trim()) {
              return { produto: item.trim(), qtd: 1, valor: 0 };
            }
            if (item && typeof item === "object") {
              const produto = String(item.produto || item.nome || item.descricao || "").trim();
              if (!produto) return null;
              const qtdNum = Number(item.qtd ?? item.quantidade ?? 1);
              const valorRaw = item.valor ?? item.preco ?? item.total ?? 0;
              const valorNum = typeof valorRaw === "number"
                ? valorRaw
                : Number(String(valorRaw).replace(/R\$/gi, "").replace(",", "."));
              return {
                produto,
                qtd: Number.isFinite(qtdNum) && qtdNum > 0 ? qtdNum : 1,
                valor: Number.isFinite(valorNum) && valorNum >= 0 ? Number(valorNum.toFixed(2)) : 0,
              };
            }
            return null;
          })
          .filter((item: ExpenseItemDetail | null): item is ExpenseItemDetail => Boolean(item));
        setExtractedItems(structuredItems);
      } else {
        setExtractedItems([]);
      }

      setSuccessMsg("Cupom lido com sucesso! Confirme ou revise os campos extraídos.");
      setTimeout(() => setSuccessMsg(null), 5000);
      setShowAiConfirmModal(true);
    } catch (err: any) {
      console.warn("Aviso na análise com IA:", err);
      setScanError(formatTechnicalScanError(undefined, err?.message || String(err)));
    } finally {
      setIsScanning(false);
    }
  };

  const appendReceiptFilesToQueue = async (files: File[]) => {
    if (!files || files.length === 0) return;
    setScanError(null);
    const newParts: ReceiptPhotoPart[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const { base64, type, dataUrl } = await compressAndResizeImage(file);
      if (base64) {
        newParts.push({
          id: `file_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`,
          dataUrl: dataUrl || `data:${type || "image/jpeg"};base64,${base64}`,
          base64,
          mimeType: type || "image/jpeg",
          fileName: file.name || `parte_${receiptParts.length + i + 1}.jpg`,
        });
      }
    }
    if (newParts.length > 0) {
      setReceiptParts((prev) => {
        const updated = [...prev, ...newParts];
        setImage(updated[0].dataUrl);
        setScannedFileName(
          updated.length === 1 ? updated[0].fileName : `${updated.length} partes da nota`
        );
        return updated;
      });
      schedulePartsAutoCleanup();
    }
  };

  const removeReceiptPart = (partId: string) => {
    setReceiptParts((prev) => {
      const next = prev.filter((p) => p.id !== partId);
      if (next.length === 0) {
        setImage(null);
        setScannedFileName("");
      } else {
        setImage(next[0].dataUrl);
        setScannedFileName(
          next.length === 1 ? next[0].fileName : `${next.length} partes da nota`
        );
      }
      return next;
    });
  };

  const handleScanReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || []);
    if (fileList.length === 0) return;

    try {
      await appendReceiptFilesToQueue(fileList);
    } catch (err: any) {
      console.error(err);
      setScanError(formatTechnicalScanError(undefined, err?.message || "Falha ao processar arquivo de imagem."));
    } finally {
      e.target.value = "";
    }
  };

  const handleDiscardPreRegister = () => {
    setDescription("");
    setReceiptPhone("");
    setValue("");
    setCategory("Materiais/Insumos");
    setPaymentMethod("dinheiro");
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    setDate(`${year}-${month}-${day}`);
    setIsPreRegistered(false);
    setShowAiConfirmModal(false);
    setExtractedItems([]);
    clearTemporaryImage();
    setScanError(null);
  };
  
  // Custom delete & detail modal states for iframe safety
  const [expenseToDelete, setExpenseToDelete] = useState<(Expense & { isSaleCost?: boolean }) | null>(null);
  const [selectedExpenseForDetails, setSelectedExpenseForDetails] = useState<(Expense & { isSaleCost?: boolean; isMonthlyBill?: boolean }) | null>(null);

  // Report Period selection State: "day" | "month" | "custom"
  const [reportPeriod, setReportPeriod] = useState<"day" | "month" | "custom">("day");
  
  // Custom date selection for reports
  const [reportDate, setReportDate] = useState(() => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    const day = String(localDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  const [reportMonth, setReportMonth] = useState(() => {
    const localDate = new Date();
    const year = localDate.getFullYear();
    const month = String(localDate.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
  });

  const [reportStart, setReportStart] = useState(() => {
    const todayYMD = getTodayBrasiliaYMD();
    return `${todayYMD.slice(0, 7)}-01`;
  });

  const [reportEnd, setReportEnd] = useState(() => getTodayBrasiliaYMD());

  // Expenses filter options for main list
  const [listPeriod, setListPeriod] = useState<"all" | "today" | "yesterday" | "week" | "month" | "custom">(() =>
    globalFilterPeriod || "today"
  );

  // Keep ExpensesManager synchronized with global top period filter
  useEffect(() => {
    if (!globalFilterPeriod) return;
    setListPeriod(globalFilterPeriod);
    const todayYMD = getTodayBrasiliaYMD();
    const shiftYmdExp = (ymd: string, delta: number) => {
      const [y, m, d] = ymd.split("-").map(Number);
      if (!y || !m || !d) return ymd;
      const dt = new Date(Date.UTC(y, m - 1, d + delta));
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
    };
    if (globalFilterPeriod === "today") {
      setReportPeriod("day");
      setReportDate(todayYMD);
      setReportStart(todayYMD);
      setReportEnd(todayYMD);
    } else if (globalFilterPeriod === "yesterday") {
      const yYmd = shiftYmdExp(todayYMD, -1);
      setReportPeriod("day");
      setReportDate(yYmd);
      setReportStart(yYmd);
      setReportEnd(yYmd);
    } else if (globalFilterPeriod === "week") {
      setReportPeriod("custom");
      setReportStart(shiftYmdExp(todayYMD, -6));
      setReportEnd(todayYMD);
    } else if (globalFilterPeriod === "month") {
      setReportPeriod("month");
      setReportMonth(todayYMD.slice(0, 7));
      setReportStart(`${todayYMD.slice(0, 7)}-01`);
      setReportEnd(todayYMD);
    } else if (globalFilterPeriod === "custom") {
      setReportPeriod("custom");
      if (globalStartDate !== undefined) setReportStart(globalStartDate);
      if (globalEndDate !== undefined) setReportEnd(globalEndDate);
    }
  }, [globalFilterPeriod, globalStartDate, globalEndDate]);

  // Selection of active dashboard card filter (defaults to operational/receipt expenses so sale costs don't pollute the list)
  const [activeCardFilter, setActiveCardFilter] = useState<"standalone" | "sales" | "consolidated" | "bills">("standalone");

  // Show report modal or inline report section
  const [showLargeReport, setShowLargeReport] = useState(false);

  const saveExpenseEntry = async (): Promise<boolean> => {
    if (!cashRegister?.currentSession) {
      emitGlobalToast("Caixa Fechado! Abra o caixa antes de registrar qualquer despesa.", "error");
      onRequestOpenRegister?.();
      return false;
    }
    const numValue = parseFloat(value);
    if (!description.trim() || isNaN(numValue) || numValue <= 0) {
      emitGlobalToast("Por favor, preencha a descrição e um valor de gasto válido.", "error");
      return false;
    }

    const generateExpenseUUID = (): string => {
      if (typeof window !== "undefined" && window.crypto && typeof window.crypto.randomUUID === "function") {
        return window.crypto.randomUUID();
      }
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    };

    const baseDesc = description.trim();
    const cleanPhone = receiptPhone.trim();
    const descWithPhone =
      cleanPhone && !baseDesc.includes(cleanPhone)
        ? `${baseDesc} • Tel: ${cleanPhone}`
        : baseDesc;

    const prefix = paymentMethod === "dinheiro" ? "[Dinheiro] " : paymentMethod === "pix" ? "[Pix] " : "[Cartão] ";
    const targetId = editingExpenseId || generateExpenseUUID();
    const newExpense: Expense = {
      id: targetId,
      description: prefix + descWithPhone,
      value: numValue,
      date,
      category,
      segmento,
      segment: segmento,
      paymentMethod,
      tipo_gasto: "operacional_comprovante",
      itens_detalhados: extractedItems,
    };

    setExpenseSegmentInCache(companyScopeId, targetId, segmento);
    setExpenseSegMap((prev) => ({ ...prev, [targetId]: segmento }));

    const saveOk = await onAddExpense(newExpense);
    if (saveOk === false) {
      setScanError("⚠️ Falha ao sincronizar a despesa com o SuperDB. Verifique sua conexão.");
      emitGlobalToast("Falha ao sincronizar a despesa com o SuperDB.", "error");
      return false;
    }

    const feedbackText = editingExpenseId
      ? "Despesa atualizada e sincronizada com sucesso!"
      : "Despesa cadastrada e sincronizada com sucesso!";
    setSuccessMsg(feedbackText);
    emitGlobalToast(feedbackText, "success");
    setTimeout(() => setSuccessMsg(null), 3500);

    // Reset form
    setEditingExpenseId(null);
    setDescription("");
    setReceiptPhone("");
    setValue("");
    setSegmento("Geral");
    setPaymentMethod("dinheiro");
    setIsPreRegistered(false);
    setShowAiConfirmModal(false);
    setExtractedItems([]);
    clearTemporaryImage();
    return true;
  };

  // Form submit registering
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveExpenseEntry();
  };

  const handleConfirmAiExpense = async () => {
    if (isConfirmSaving) return;
    setIsConfirmSaving(true);
    try {
      const ok = await saveExpenseEntry();
      if (!ok && !cashRegister?.currentSession) {
        setShowAiConfirmModal(false);
      }
    } finally {
      setIsConfirmSaving(false);
    }
  };

  const handleEditExpense = (expense: Expense) => {
    const { cleanDesc, method } = parseExpenseDescription(expense.description);
    setEditingExpenseId(expense.id);
    setDescription(cleanDesc);
    setReceiptPhone("");
    setValue(String(expense.value || ""));
    setCategory(expense.category || "Materiais/Insumos");
    setSegmento(getExpenseSeg(expense));
    setPaymentMethod((method as "dinheiro" | "pix" | "cartão") || "dinheiro");
    setDate(getLocalDateFromISO(expense.date) || date);
    setExtractedItems(Array.isArray(expense.itens_detalhados) ? expense.itens_detalhados : []);
    setIsPreRegistered(false);
    setShowAiConfirmModal(false);
    setScanError(null);
  };

  const handleCancelEdit = () => {
    setEditingExpenseId(null);
    setDescription("");
    setReceiptPhone("");
    setValue("");
    setSegmento("Geral");
    setPaymentMethod("dinheiro");
    setExtractedItems([]);
    setIsPreRegistered(false);
    setShowAiConfirmModal(false);
    setScanError(null);
  };

  const formatBRL = (val: number) => {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(val);
  };

  // Matcher único de período (alinhado ao Header, Painel e Relatórios em America/Sao_Paulo)
  const isDateInListPeriod = useMemo(
    () =>
      createPeriodRangeMatcher(
        listPeriod,
        globalStartDate || reportStart,
        globalEndDate || reportEnd,
        globalStartDate || reportStart
      ),
    [listPeriod, globalStartDate, globalEndDate, reportStart, reportEnd]
  );

  const mods = resolveCompanyModules(company);
  const activeSegCount = [mods.grafica, mods.papelaria, mods.celular].filter(Boolean).length;
  const matchesSaleSegment = useMemo(
    () => createSegmentMatcherForSale(selectedSegmentFilter, activeSegCount),
    [selectedSegmentFilter, activeSegCount]
  );
  const matchesExpenseSegment = useMemo(
    () => createSegmentMatcherForExpense(selectedSegmentFilter, activeSegCount),
    [selectedSegmentFilter, activeSegCount]
  );

  // Fonte única de verdade financeira (100% idêntica ao Cabeçalho, Painel e Relatórios)
  const consolidatedFinancials = useMemo(
    () =>
      computeConsolidatedFinancials({
        sales: Array.isArray(sales) ? sales : [],
        expenses: Array.isArray(expenses) ? expenses : [],
        isWithinRange: isDateInListPeriod,
        matchesSaleSegment,
        matchesExpenseSegment,
      }),
    [sales, expenses, isDateInListPeriod, matchesSaleSegment, matchesExpenseSegment]
  );

  // Filtered standalone expenses for the selected listPeriod (inclui TODAS despesas avulsas/manuais/comprovantes)
  const filteredExpensesByPeriod = consolidatedFinancials.filteredExpenses;

  // Filtered sales for the selected listPeriod
  const filteredSalesByPeriod = consolidatedFinancials.filteredSales;

  // Combined expenses mapping for list display based on period & activeCardFilter
  const displayedExpenses = useMemo(() => {
    const safeFilteredExpenses = Array.isArray(filteredExpensesByPeriod) ? filteredExpensesByPeriod : [];
    const safeFilteredSales = Array.isArray(filteredSalesByPeriod) ? filteredSalesByPeriod : [];
    const safeExpenses = Array.isArray(expenses) ? expenses : [];

    // 0. Registered Monthly Bills / Goals
    if (activeCardFilter === "bills") {
      const bList = Array.isArray(bills) ? bills : [];
      return bList.map((b) => ({
        id: b.id,
        description: `${b.name} (Gasto de Meta Fixa)`,
        value: b.value,
        date: b.dueDate || "",
        category: b.category || "Outros",
        isSaleCost: false,
        isMonthlyBill: true,
        itens_detalhados: [] as ExpenseItemDetail[],
      })).sort((a, b) => b.description.localeCompare(a.description));
    }

    // 1. Operational / Receipt expenses (tipo_gasto === 'operacional_comprovante')
    if (activeCardFilter === "standalone") {
      return safeFilteredExpenses.map((e) => ({
        id: e.id,
        description: e.description,
        value: e.value,
        date: e.date,
        category: e.category,
        segmento: getExpenseSeg(e),
        segment: getExpenseSeg(e),
        paymentMethod: e.paymentMethod,
        tipo_gasto: e.tipo_gasto || "operacional_comprovante",
        itens_detalhados: Array.isArray(e.itens_detalhados) ? e.itens_detalhados : [],
        created_at: (e as any).created_at || e.date,
        isSaleCost: false,
      })).sort((a: any, b: any) => (new Date(b.created_at || b.date || 0).getTime() || 0) - (new Date(a.created_at || a.date || 0).getTime() || 0));
    }

    // 2. Direct operational cost from sales (includes 'custo_venda' rows if any)
    if (activeCardFilter === "sales") {
      const list: Array<Expense & { isSaleCost: boolean }> = [];
      safeExpenses
        .filter((e) => e.tipo_gasto === "custo_venda")
        .forEach((e) => {
          list.push({
            id: e.id,
            description: e.description,
            value: e.value,
            date: e.date,
            category: e.category,
            segmento: getExpenseSeg(e),
            segment: getExpenseSeg(e),
            paymentMethod: e.paymentMethod,
            tipo_gasto: e.tipo_gasto,
            itens_detalhados: Array.isArray(e.itens_detalhados) ? e.itens_detalhados : [],
            isSaleCost: true,
          });
        });
      safeFilteredSales.forEach((sale) => {
        const orderDate = getSaleOrderDate(sale);
        const saleSeg = inferSaleSegment(sale);
        const opCostTotal = getSaleOperationCost(sale);
        const extraVal = Math.min(opCostTotal, Math.max(0, Number(sale.extraCost) || 0));
        const extraLabel = sale.extraCostReason ? `Custo Extra: ${sale.extraCostReason}` : "Custo Extra / Adicional";
        if (opCostTotal > 0) {
          if (Array.isArray(sale.costItems) && sale.costItems.length > 0) {
            sale.costItems.forEach((bItem, idx) => {
              list.push({
                id: `${sale.id}-cost-${idx}`,
                description: `${bItem.description} (Venda p/ ${sale.clientName})`,
                value: bItem.value,
                date: orderDate,
                category: "Materiais/Insumos",
                segmento: saleSeg,
                segment: saleSeg,
                tipo_gasto: "custo_venda",
                itens_detalhados: [],
                isSaleCost: true,
              });
            });
            const costItemsSum = sale.costItems.reduce((s, x) => s + (Number(x.value) || 0), 0);
            const remainder = Number((opCostTotal - costItemsSum).toFixed(2));
            if (remainder > 0.01) {
              list.push({
                id: `${sale.id}-extra-cost`,
                description: `${extraVal > 0 ? extraLabel : "Custo Adicional"} (Venda p/ ${sale.clientName})`,
                value: remainder,
                date: orderDate,
                category: "Materiais/Insumos",
                segmento: saleSeg,
                segment: saleSeg,
                tipo_gasto: "custo_venda",
                itens_detalhados: [],
                isSaleCost: true,
              });
            }
          } else {
            const baseVal = Number((opCostTotal - extraVal).toFixed(2));
            if (baseVal > 0) {
              list.push({
                id: `${sale.id}-direct-cost`,
                description: `Custo Operacional (Venda p/ ${sale.clientName})`,
                value: baseVal,
                date: orderDate,
                category: "Materiais/Insumos",
                segmento: saleSeg,
                segment: saleSeg,
                tipo_gasto: "custo_venda",
                itens_detalhados: [],
                isSaleCost: true,
              });
            }
            if (extraVal > 0) {
              list.push({
                id: `${sale.id}-extra-cost`,
                description: `${extraLabel} (Venda p/ ${sale.clientName})`,
                value: extraVal,
                date: orderDate,
                category: "Materiais/Insumos",
                segmento: saleSeg,
                segment: saleSeg,
                tipo_gasto: "custo_venda",
                itens_detalhados: [],
                isSaleCost: true,
              });
            }
          }
        }
        const motoboyVal = sale.useMotoboy ? (Number(sale.motoboyCost ?? (sale as any).motoboy_cost) || 0) : 0;
        if (motoboyVal > 0) {
          list.push({
            id: `${sale.id}-motoboy`,
            description: `Frete Motoboy (Venda p/ ${sale.clientName})`,
            value: motoboyVal,
            date: orderDate,
            category: "Combustível/Viagem",
            segmento: saleSeg,
            segment: saleSeg,
            tipo_gasto: "custo_venda",
            itens_detalhados: [],
            isSaleCost: true,
          });
        }
      });
      return list.sort((a: any, b: any) => (new Date(b.created_at || b.date || 0).getTime() || 0) - (new Date(a.created_at || a.date || 0).getTime() || 0));
    }

    // 3. Consolidated - Both combined
    const list: Array<Expense & { isSaleCost: boolean }> = [];
    safeFilteredExpenses.forEach((e) => {
      list.push({
        id: e.id,
        description: e.description,
        value: e.value,
        date: e.date,
        category: e.category,
        segmento: getExpenseSeg(e),
        segment: getExpenseSeg(e),
        paymentMethod: e.paymentMethod,
        tipo_gasto: e.tipo_gasto || "operacional_comprovante",
        itens_detalhados: Array.isArray(e.itens_detalhados) ? e.itens_detalhados : [],
        created_at: (e as any).created_at || e.date,
        isSaleCost: false,
      });
    });

    safeFilteredSales.forEach((sale) => {
      const orderDate = getSaleOrderDate(sale);
      const saleSeg = inferSaleSegment(sale);
      const opCostTotal = getSaleOperationCost(sale);
      const extraVal = Math.min(opCostTotal, Math.max(0, Number(sale.extraCost) || 0));
      const extraLabel = sale.extraCostReason ? `Custo Extra: ${sale.extraCostReason}` : "Custo Extra / Adicional";
      if (opCostTotal > 0) {
        if (Array.isArray(sale.costItems) && sale.costItems.length > 0) {
          sale.costItems.forEach((bItem, idx) => {
            list.push({
              id: `${sale.id}-cost-${idx}`,
              description: `${bItem.description} (Venda p/ ${sale.clientName})`,
              value: bItem.value,
              date: orderDate,
              category: "Materiais/Insumos",
              segmento: saleSeg,
              segment: saleSeg,
              tipo_gasto: "custo_venda",
              itens_detalhados: [],
              isSaleCost: true,
            });
          });
          const costItemsSum = sale.costItems.reduce((s, x) => s + (Number(x.value) || 0), 0);
          const remainder = Number((opCostTotal - costItemsSum).toFixed(2));
          if (remainder > 0.01) {
            list.push({
              id: `${sale.id}-extra-cost`,
              description: `${extraVal > 0 ? extraLabel : "Custo Adicional"} (Venda p/ ${sale.clientName})`,
              value: remainder,
              date: orderDate,
              category: "Materiais/Insumos",
              segmento: saleSeg,
              segment: saleSeg,
              tipo_gasto: "custo_venda",
              itens_detalhados: [],
              isSaleCost: true,
            });
          }
        } else {
          const baseVal = Number((opCostTotal - extraVal).toFixed(2));
          if (baseVal > 0) {
            list.push({
              id: `${sale.id}-direct-cost`,
              description: `Custo Operacional (Venda p/ ${sale.clientName})`,
              value: baseVal,
              date: orderDate,
              category: "Materiais/Insumos",
              segmento: saleSeg,
              segment: saleSeg,
              tipo_gasto: "custo_venda",
              itens_detalhados: [],
              isSaleCost: true,
            });
          }
          if (extraVal > 0) {
            list.push({
              id: `${sale.id}-extra-cost`,
              description: `${extraLabel} (Venda p/ ${sale.clientName})`,
              value: extraVal,
              date: orderDate,
              category: "Materiais/Insumos",
              segmento: saleSeg,
              segment: saleSeg,
              tipo_gasto: "custo_venda",
              itens_detalhados: [],
              isSaleCost: true,
            });
          }
        }
      }
      const motoboyVal = sale.useMotoboy ? (Number(sale.motoboyCost ?? (sale as any).motoboy_cost) || 0) : 0;
      if (motoboyVal > 0) {
        list.push({
          id: `${sale.id}-motoboy`,
          description: `Frete Motoboy (Venda p/ ${sale.clientName})`,
          value: motoboyVal,
          date: orderDate,
          category: "Combustível/Viagem",
          segmento: saleSeg,
          segment: saleSeg,
          tipo_gasto: "custo_venda",
          itens_detalhados: [],
          isSaleCost: true,
        });
      }
    });

    return dedupeById(
      list.sort((a: any, b: any) => (new Date(b.created_at || b.date || 0).getTime() || 0) - (new Date(a.created_at || a.date || 0).getTime() || 0))
    );
  }, [filteredExpensesByPeriod, filteredSalesByPeriod, activeCardFilter, bills, expenses]);

  // Combine both standalone expenses AND sale-specific costs for absolute accuracy
  const combinedAnalyticsExpenses = useMemo(() => {
    const list: Array<{ id: string; description: string; value: number; date: string; category: string }> = [];
    const safeExpenses = Array.isArray(expenses) ? expenses : [];
    const safeSales = Array.isArray(sales) ? sales : [];
    
    // 1. Standalone registered expenses (sem duplicar custo_venda nem sangrias/retiradas)
    dedupeById(safeExpenses).forEach((e) => {
      if (e.tipo_gasto === "custo_venda") return;
      if (e.description && /retirada|sangria/i.test(e.description)) return;
      list.push({
        id: e.id,
        description: e.description,
        value: Number(e.value) || 0,
        date: e.date,
        category: e.category,
      });
    });

    // 2. Direct operational costs inside completed sales
    safeSales.forEach((sale) => {
      if (sale.isBudget) return;
      const orderDate = getSaleOrderDate(sale);
      const opCostTotal = getSaleOperationCost(sale);
      const extraVal = Math.min(opCostTotal, Math.max(0, Number(sale.extraCost) || 0));
      const extraLabel = sale.extraCostReason ? `Custo Extra: ${sale.extraCostReason}` : "Custo Extra / Adicional";
      if (opCostTotal > 0) {
        if (Array.isArray(sale.costItems) && sale.costItems.length > 0) {
          sale.costItems.forEach((bItem, idx) => {
            list.push({
              id: `${sale.id}-cost-${idx}`,
              description: `${bItem.description} (Venda p/ ${sale.clientName})`,
              value: Number(bItem.value) || 0,
              date: orderDate,
              category: "Materiais/Insumos",
            });
          });
          const costItemsSum = sale.costItems.reduce((s, x) => s + (Number(x.value) || 0), 0);
          const remainder = Number((opCostTotal - costItemsSum).toFixed(2));
          if (remainder > 0.01) {
            list.push({
              id: `${sale.id}-extra-cost`,
              description: `${extraVal > 0 ? extraLabel : "Custo Adicional"} (Venda p/ ${sale.clientName})`,
              value: remainder,
              date: orderDate,
              category: "Materiais/Insumos",
            });
          }
        } else {
          const baseVal = Number((opCostTotal - extraVal).toFixed(2));
          if (baseVal > 0) {
            list.push({
              id: `${sale.id}-direct-cost`,
              description: `Custo Operacional (Venda p/ ${sale.clientName})`,
              value: baseVal,
              date: orderDate,
              category: "Materiais/Insumos",
            });
          }
          if (extraVal > 0) {
            list.push({
              id: `${sale.id}-extra-cost`,
              description: `${extraLabel} (Venda p/ ${sale.clientName})`,
              value: extraVal,
              date: orderDate,
              category: "Materiais/Insumos",
            });
          }
        }
      }
      const motoboyVal = sale.useMotoboy ? (Number(sale.motoboyCost ?? (sale as any).motoboy_cost) || 0) : 0;
      if (motoboyVal > 0) {
        list.push({
          id: `${sale.id}-motoboy`,
          description: `Frete Motoboy (Venda p/ ${sale.clientName})`,
          value: motoboyVal,
          date: orderDate,
          category: "Combustível/Viagem",
        });
      }
    });

    return dedupeById(list);
  }, [expenses, sales]);

  // Filter analytics data based on selected period (timezone-safe America/Sao_Paulo)
  const filteredAnalyticsData = useMemo(() => {
    const safeCombined = Array.isArray(combinedAnalyticsExpenses) ? combinedAnalyticsExpenses : [];
    return safeCombined.filter((item) => {
      const itemDate = getLocalDateFromISO(item.date);
      if (!itemDate) return false;

      if (reportPeriod === "day") {
        return itemDate === reportDate;
      }
      if (reportPeriod === "month") {
        return itemDate.slice(0, 7) === reportMonth;
      }
      if (reportPeriod === "custom") {
        return itemDate >= reportStart && itemDate <= reportEnd;
      }
      return true;
    });
  }, [combinedAnalyticsExpenses, reportPeriod, reportDate, reportMonth, reportStart, reportEnd]);

  // Calculations for analytics summary cards
  const totalPeriodValue = useMemo(() => {
    return filteredAnalyticsData.reduce((sum, item) => sum + item.value, 0);
  }, [filteredAnalyticsData]);

  // Build: What category was most spent (ranking totals)
  const categoryChartData = useMemo(() => {
    const totals: { [category: string]: number } = {};
    
    // Initialize keys to ensure they appear
    filteredAnalyticsData.forEach((item) => {
      const cat = item.category || "Outros";
      totals[cat] = (totals[cat] || 0) + item.value;
    });

    return Object.entries(totals)
      .map(([name, value]) => ({
        name,
        value: Number(value.toFixed(2)),
        color: CATEGORY_COLORS[name] || "#64748b",
      }))
      .sort((a, b) => b.value - a.value);
  }, [filteredAnalyticsData]);

  // Build: WHAT ITEM WAS MOST SPENT (ranking individual items in a bar chart!)
  const itemsChartData = useMemo(() => {
    const totals: { [description: string]: number } = {};
    
    filteredAnalyticsData.forEach((item) => {
      const desc = item.description;
      totals[desc] = (totals[desc] || 0) + item.value;
    });

    return Object.entries(totals)
      .map(([name, value]) => ({
        name,
        value: Number(value.toFixed(2)),
      }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 7); // top 7 items
  }, [filteredAnalyticsData]);

  // Card-specific metric selectors linked with the unified consolidated calculation
  const standaloneTotal = consolidatedFinancials.totalDespesasGerais;

  const standaloneCount = useMemo(() => {
    return filteredExpensesByPeriod.length;
  }, [filteredExpensesByPeriod]);

  const salesCostsTotal = consolidatedFinancials.totalCustosOp;

  const periodSalesNetProfit = consolidatedFinancials.lucroLiquidoReal;

  const salesCostsCount = useMemo(() => {
    return filteredSalesByPeriod.filter((s) => getSaleTotalCost(s) > 0).length;
  }, [filteredSalesByPeriod]);

  const consolidatedTotal = consolidatedFinancials.totalSaidasGeral;

  const consolidatedCount = useMemo(() => {
    return standaloneCount + salesCostsCount;
  }, [standaloneCount, salesCostsCount]);

  const totalMonthlyBills = useMemo(() => {
    return (Array.isArray(bills) ? bills : []).reduce((sum, b) => sum + b.value, 0);
  }, [bills]);

  const dailyMetaGoalValue = useMemo(() => {
    const worked = daysWorked || 1;
    return totalMonthlyBills / worked;
  }, [totalMonthlyBills, daysWorked]);

  const metaExpenseValue = useMemo(() => {
    if (listPeriod === "today" || listPeriod === "yesterday") return dailyMetaGoalValue;
    if (listPeriod === "week") return dailyMetaGoalValue * 7;
    return totalMonthlyBills; // monthly or all
  }, [listPeriod, dailyMetaGoalValue, totalMonthlyBills]);

  const expenseGoalBreakdown = useMemo(
    () => computeGoalBreakdown(periodSalesNetProfit, metaExpenseValue),
    [periodSalesNetProfit, metaExpenseValue]
  );

  // Helper labels for selected report period
  const reportPeriodLabel = useMemo(() => {
    if (reportPeriod === "day") {
      const [y, m, d] = reportDate.split("-");
      return `${d}/${m}/${y}`;
    }
    if (reportPeriod === "month") {
      const [y, m] = reportMonth.split("-");
      const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
      return `${months[parseInt(m, 10) - 1]} de ${y}`;
    }
    const [, sm, sd] = reportStart.split("-");
    const [, em, ed] = reportEnd.split("-");
    return `Período de ${sd}/${sm} à ${ed}/${em}`;
  }, [reportPeriod, reportDate, reportMonth, reportStart, reportEnd]);

  return (
    <div className="space-y-3.5 md:space-y-6 w-full max-w-full overflow-visible p-2 sm:p-3 box-border">
      
      {/* 1. Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
        <div>
          <h2 className="text-lg md:text-xl font-bold text-white flex items-center gap-2">
            <TrendingDown className="h-5 w-5 text-red-500 shrink-0" />
            <span>{isAttendant ? "Lançamento de Despesas e Sangrias" : "Gestão de Gastos e Despesas"}</span>
          </h2>
          <p className="text-[11px] md:text-xs text-slate-400">
            {isAttendant 
              ? "Cadastre compras de materiais do balcão ou retiradas (sangrias) do dinheiro do caixa de forma simplificada."
              : "Cadastre os gastos fixos ou variáveis da sua empresa para ter um cálculo real de lucros."
            }
          </p>
        </div>

        {!isAttendant && (
          <button
            type="button"
            onClick={() => setShowLargeReport(true)}
            className="w-full md:w-auto flex items-center justify-center gap-2 px-3.5 py-2 md:px-4 md:py-2.5 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white rounded-xl text-xs font-bold transition-all duration-200 cursor-pointer shadow-lg shadow-red-950/40 transform hover:scale-[1.02]"
          >
            <BarChart3 className="h-4 w-4 shrink-0" />
            <span>RELATÓRIO DE GASTOS COM GRÁFICO</span>
          </button>
        )}
      </div>

      {/* 2. Top-level inline stats overview config (Owner/Admin only) */}
      {!isAttendant && (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4 p-2 overflow-visible box-border w-full">
        {/* Total cadastrado (Standalone/Manuais) */}
        <div 
          onClick={() => setActiveCardFilter("standalone")}
          className={`box-border w-full min-w-0 bg-slate-900 p-4 rounded-2xl flex items-center justify-between gap-2 transition-all duration-300 cursor-pointer select-none border group ${
            activeCardFilter === "standalone"
              ? "border-brand-magenta ring-1 ring-brand-magenta/30 shadow-xl shadow-brand-magenta/10 scale-[1.01]"
              : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/60"
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Despesas Standalone</span>
              {activeCardFilter === "standalone" ? (
                <span className="text-[8px] bg-brand-magenta/10 text-brand-magenta border border-brand-magenta/20 px-1 py-0.5 rounded uppercase font-mono font-bold tracking-wider">
                  Filtro Ativo
                </span>
              ) : (
                <span className="text-[8px] text-slate-500 uppercase font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">
                  Ver
                </span>
              )}
            </div>
            <div className="text-lg font-bold font-mono text-white mt-1">
              {formatBRL(standaloneTotal)}
            </div>
            <p className="text-[9.5px] text-slate-400 mt-1 font-mono">{standaloneCount} itens manuais</p>
          </div>
          <div className={`p-2.5 rounded-xl border transition-all ${
            activeCardFilter === "standalone"
              ? "bg-brand-magenta/10 border-brand-magenta/30 text-brand-magenta"
              : "bg-slate-850 border-slate-800 text-slate-300 group-hover:bg-slate-800"
          }`}>
            <Receipt className="h-4 w-4" />
          </div>
        </div>

        {/* Total de Gastos de Vendas */}
        <div 
          onClick={() => setActiveCardFilter("sales")}
          className={`box-border w-full min-w-0 bg-slate-900 p-4 rounded-2xl flex items-center justify-between gap-2 transition-all duration-300 cursor-pointer select-none border group ${
            activeCardFilter === "sales"
              ? "border-amber-500 ring-1 ring-amber-500/30 shadow-xl shadow-amber-500/10 scale-[1.01]"
              : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/60"
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Custos de Vendas</span>
              {activeCardFilter === "sales" ? (
                <span className="text-[8px] bg-amber-500/10 text-amber-500 border border-amber-500/20 px-1 py-0.5 rounded uppercase font-mono font-bold tracking-wider">
                  Filtro Ativo
                </span>
              ) : (
                <span className="text-[8px] text-slate-500 uppercase font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">
                  Ver
                </span>
              )}
            </div>
            <div className="text-lg font-bold font-mono text-amber-500 mt-1">
              {formatBRL(salesCostsTotal)}
            </div>
            <p className="text-[9.5px] text-slate-400 mt-1 font-mono">{salesCostsCount} custos de vendas</p>
          </div>
          <div className={`p-2.5 rounded-xl border transition-all ${
            activeCardFilter === "sales"
              ? "bg-amber-500/15 border-amber-500/30 text-amber-500"
              : "bg-slate-850 border-slate-800 text-slate-300 group-hover:bg-slate-800"
          }`}>
            <Briefcase className="h-4 w-4" />
          </div>
        </div>

        {/* CLICKABLE SPOT: Despesas da Meta Diária / Fixa */}
        <div 
          onClick={() => setActiveCardFilter("bills")}
          className={`box-border w-full min-w-0 bg-slate-900 p-4 rounded-2xl flex items-center justify-between gap-2 transition-all duration-300 cursor-pointer select-none border group ${
            activeCardFilter === "bills"
              ? "border-sky-500 ring-1 ring-sky-500/30 shadow-xl shadow-sky-500/10 scale-[1.01]"
              : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/60"
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">
                {listPeriod === "today" ? "Meta Diária Fixa" : listPeriod === "week" ? "Meta Semanal Fixa" : "Gasto Fixo Mensal"}
              </span>
              {activeCardFilter === "bills" ? (
                <span className="text-[8px] bg-sky-500/10 text-sky-400 border border-sky-500/20 px-1 py-0.5 rounded uppercase font-mono font-bold tracking-wider">
                  Filtro A.
                </span>
              ) : (
                <span className="text-[8px] text-slate-500 uppercase font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">
                  Ver
                </span>
              )}
            </div>
            <div className="text-lg font-bold font-mono text-sky-400 mt-1">
              {formatBRL(metaExpenseValue)}
            </div>
            <p className="text-[9.5px] text-slate-400 mt-1 font-mono">
              {listPeriod === "today" 
                ? `Meta de ${formatBRL(totalMonthlyBills)}/mês`
                : `${(bills || []).length} despesas cadastradas`
              }
            </p>
          </div>
          <div className={`p-2.5 rounded-xl border transition-all ${
            activeCardFilter === "bills"
              ? "bg-sky-500/10 border-sky-500/30 text-sky-400"
              : "bg-slate-850 border-slate-800 text-slate-300 group-hover:bg-slate-800"
          }`}>
            <Calculator className="h-4 w-4" />
          </div>
        </div>

        {/* Despesa Geral Consolidada */}
        <div 
          onClick={() => setActiveCardFilter("consolidated")}
          className={`box-border w-full min-w-0 bg-slate-900 p-4 rounded-2xl flex items-center justify-between gap-2 transition-all duration-300 cursor-pointer select-none border group ${
            activeCardFilter === "consolidated"
              ? "border-red-500 ring-1 ring-red-500/30 shadow-xl shadow-red-500/10 scale-[1.01]"
              : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/60"
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Despesa Consolidada</span>
              {activeCardFilter === "consolidated" ? (
                <span className="text-[8px] bg-red-500/10 text-red-500 border border-red-500/20 px-1 py-0.5 rounded uppercase font-mono font-bold tracking-wider">
                  Filtro Ativo
                </span>
              ) : (
                <span className="text-[8px] text-slate-500 uppercase font-mono tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">
                  Ver
                </span>
              )}
            </div>
            <div className="text-lg font-bold font-mono text-red-400 mt-1">
              {formatBRL(consolidatedTotal)}
            </div>
            <p className="text-[9.5px] text-slate-400 mt-1 font-mono">{consolidatedCount} saídas consolidadas</p>
          </div>
          <div className={`p-2.5 rounded-xl border transition-all ${
            activeCardFilter === "consolidated"
              ? "bg-red-500/15 border-red-500/30 text-red-400"
              : "bg-slate-850 border-slate-800 text-slate-300 group-hover:bg-slate-800"
          }`}>
            <TrendingDown className="h-4 w-4" />
          </div>
        </div>

        {/* Gasto Geral + Metas (Total) */}
        <div 
          onClick={() => setActiveCardFilter("bills")}
          className={`box-border w-full min-w-0 bg-slate-900 p-4 rounded-2xl flex flex-col justify-between transition-all duration-300 cursor-pointer select-none border group ${
            activeCardFilter === "bills"
              ? "border-emerald-500 ring-1 ring-emerald-500/30 shadow-xl shadow-emerald-950/10 scale-[1.01]"
              : "border-slate-800 hover:border-slate-700 hover:bg-slate-900/60"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] uppercase font-black text-slate-300 tracking-wider">GASTO TOTAL DO DIA</span>
              <span className="text-[8.5px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-1 py-0.5 rounded uppercase font-mono font-bold tracking-wider">
                Total Geral
              </span>
            </div>
            <div className="p-1 px-1.5 rounded-lg border border-emerald-505/20 bg-emerald-950/20 text-emerald-400 text-[10px] font-mono leading-none">
              SUM
            </div>
          </div>
          <div className="mt-1">
            <div className="text-lg font-black font-mono text-emerald-400 leading-none">
              {formatBRL(consolidatedTotal + metaExpenseValue)}
            </div>
            <p className="text-[9px] text-slate-400 mt-1 font-mono leading-tight">
              {listPeriod === "today" 
                ? `Meta Diária ${formatBRL(metaExpenseValue)} + Despesas do Dia ${formatBRL(consolidatedTotal)}`
                : `Meta F. ${formatBRL(metaExpenseValue)} + Despesas ${formatBRL(consolidatedTotal)}`
              }
            </p>

            {/* Sales Profit Coverage calculation details (Regime de Caixa Real unificado) */}
            <div className="mt-2.5 pt-2 border-t border-slate-800/80 space-y-1">
              <div className="flex items-center justify-between text-[9px] text-slate-400">
                <span>Sobra Real do Caixa:</span>
                <span className={`font-bold ${periodSalesNetProfit < 0 ? "text-rose-400" : "text-slate-100"}`}>{formatBRL(periodSalesNetProfit)}</span>
              </div>
              <div className="flex items-center justify-between text-[9px]">
                {expenseGoalBreakdown.isGoalReached ? (
                  <>
                    <span className="text-emerald-450 font-bold uppercase tracking-wider">Meta Coberta! 🎉</span>
                    <span className="font-black text-emerald-400">+{formatBRL(expenseGoalBreakdown.lucroLivreExcedente)}</span>
                  </>
                ) : (
                  <>
                    <span className="text-amber-455 font-bold uppercase tracking-wider">Falta para Meta:</span>
                    <span className="font-black text-amber-500">{formatBRL(expenseGoalBreakdown.faltaParaMeta)}</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* 3. Panel splits: Form registration on left, fast list on right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 md:gap-6">
        
        {/* Form panel */}
        <div className={`bg-brand-card border rounded-xl md:rounded-2xl p-3.5 md:p-5 space-y-3 md:space-y-4 transition-all duration-300 ${
          editingExpenseId
            ? "border-brand-cyan/60 ring-1 ring-brand-cyan/25 shadow-lg shadow-cyan-950/20"
            : isPreRegistered 
            ? "border-amber-500/50 shadow-lg shadow-amber-950/15 bg-gradient-to-b from-brand-card to-amber-950/5" 
            : "border-slate-800"
        }`}>
          <div className="border-b border-slate-850 pb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className={`p-1 px-2 rounded text-[10px] font-bold border ${
                editingExpenseId
                  ? "bg-brand-cyan/10 border-brand-cyan/30 text-brand-cyan"
                  : "bg-red-500/10 border-red-500/25 text-red-500"
              }`}>
                {editingExpenseId ? "EDIÇÃO" : "REGISTRO"}
              </div>
              <h3 className="text-sm font-bold text-white">
                {editingExpenseId ? "Editar Gasto" : "Lançar Novo Gasto"}
              </h3>
            </div>
            
            {editingExpenseId ? (
              <button
                type="button"
                onClick={handleCancelEdit}
                className="text-[10px] px-2 py-0.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
              >
                Cancelar Edição
              </button>
            ) : isPreRegistered ? (
              <span className="text-[9px] bg-amber-500/15 text-amber-400 border border-amber-500/30 px-1.5 py-0.5 rounded-full uppercase font-mono font-bold animate-pulse">
                Preenchido por IA
              </span>
            ) : null}
          </div>

          {/* AI Receipt Scanner section */}
          <div 
            onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onDrop={async (e) => {
              e.preventDefault();
              e.stopPropagation();
              const droppedFiles = Array.from(e.dataTransfer.files || []);
              if (droppedFiles.length > 0) {
                try {
                  await appendReceiptFilesToQueue(droppedFiles);
                } catch (err: any) {
                  setScanError(formatTechnicalScanError(undefined, err?.message || "Falha ao processar imagens arrastadas."));
                }
              }
            }}
            className="bg-slate-950/80 border border-slate-800 p-3.5 rounded-xl space-y-2.5 transition-all shadow-inner"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-rose-400 uppercase tracking-wider flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5 text-rose-500" />
                Leitura de Comprovante via IA
              </span>
              <span className="text-[9px] bg-rose-500/10 border border-rose-500/20 text-rose-400 px-2 py-0.5 rounded-full font-bold">
                Auto-Preenchimento
              </span>
            </div>
            <p className="text-[10.5px] text-slate-400 leading-relaxed">
              Arraste, faça upload ou tire fotos em partes da notinha (Parte 1, Parte 2...) para ler estabelecimento, telefone, data, itens sem duplicar e total com IA.
            </p>

            {/* Hidden file inputs */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,application/pdf"
              onChange={handleScanReceipt}
              disabled={isScanning}
              className="hidden"
            />
            <input
              ref={mobileCameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleScanReceipt}
              disabled={isScanning}
              className="hidden"
            />
            
            <div className="flex gap-2 pt-0.5">
              {/* Upload Button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isScanning}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 bg-slate-900 hover:bg-slate-850 active:scale-98 border border-slate-800 hover:border-slate-700 text-xs text-slate-200 font-bold uppercase rounded-lg transition-all cursor-pointer disabled:opacity-50"
              >
                <Upload className="h-4 w-4 text-rose-500" />
                <span>Upload</span>
              </button>

              {/* Camera Button (Live Webcam on desktop or fullscreen mobile camera) */}
              <button
                type="button"
                onClick={() => {
                  if (navigator?.mediaDevices?.getUserMedia) {
                    setCameraJustCapturedPartId(null);
                    startCamera();
                  } else if (mobileCameraInputRef.current) {
                    mobileCameraInputRef.current.click();
                  }
                }}
                disabled={isScanning}
                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2.5 bg-slate-900 hover:bg-slate-850 active:scale-98 border border-slate-800 hover:border-slate-700 text-xs text-slate-200 font-bold uppercase rounded-lg transition-all cursor-pointer disabled:opacity-50"
              >
                <Camera className="h-4 w-4 text-sky-400" />
                <span>Tirar Foto</span>
              </button>
            </div>

            {/* Numbered Thumbnails for Multi-Part Receipt Queue */}
            {receiptParts.length > 0 && (
              <div className="p-2.5 bg-slate-900/90 border border-slate-700/70 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-sky-400">
                    Fotos do Comprovante ({receiptParts.length}{" "}
                    {receiptParts.length === 1 ? "parte" : "partes"})
                  </span>
                  <button
                    type="button"
                    onClick={() => clearTemporaryImage()}
                    disabled={isScanning}
                    className="text-[10px] text-rose-400 hover:text-rose-300 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Limpar fotos
                  </button>
                </div>

                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {receiptParts.map((part, idx) => (
                    <div
                      key={part.id}
                      className="relative group rounded-lg overflow-hidden border border-slate-700 bg-black aspect-[3/4]"
                    >
                      <img
                        src={part.dataUrl}
                        alt={`Parte ${idx + 1}`}
                        onClick={() => setActiveViewingReceipt(part.dataUrl)}
                        className="w-full h-full object-cover cursor-pointer hover:opacity-85 transition-opacity"
                        title="Clique para ampliar"
                      />
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-bold text-white border border-white/15">
                        Parte {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeReceiptPart(part.id)}
                        disabled={isScanning}
                        aria-label={`Remover Parte ${idx + 1}`}
                        title={`Remover Parte ${idx + 1}`}
                        className="absolute top-1 right-1 p-1 rounded-full bg-rose-600/90 hover:bg-rose-500 text-white shadow cursor-pointer disabled:opacity-50"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isScanning}
                    className="flex-1 py-2 px-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Plus className="h-3.5 w-3.5 text-sky-400" />
                    <span>+ Adicionar mais foto</span>
                  </button>
                  {typeof navigator !== "undefined" && Boolean(navigator?.mediaDevices?.getUserMedia) && (
                    <button
                      type="button"
                      onClick={() => {
                        setCameraJustCapturedPartId(null);
                        startCamera();
                      }}
                      disabled={isScanning}
                      className="flex-1 py-2 px-2.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-[11px] font-bold text-sky-300 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>+ Tirar Próxima Parte</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => processReceiptImages(receiptParts)}
                  disabled={isScanning}
                  className="w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-amber-500 hover:from-fuchsia-500 hover:via-purple-500 hover:to-amber-400 text-white font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 shadow-lg shadow-purple-950/50 cursor-pointer disabled:opacity-60"
                >
                  {isScanning ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Analisando {receiptParts.length} {receiptParts.length === 1 ? "foto" : "fotos"}...</span>
                    </>
                  ) : (
                    <>
                      <Receipt className="h-4 w-4" />
                      <span>
                        Analisar Comprovante ({receiptParts.length}{" "}
                        {receiptParts.length === 1 ? "foto" : "fotos"})
                      </span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Scanning status */}
            {isScanning && (
              <div className="flex items-center gap-2.5 p-2.5 bg-rose-500/10 border border-rose-500/30 rounded-lg text-rose-300 text-xs">
                <Loader2 className="h-4 w-4 animate-spin text-rose-400 shrink-0" />
                <span className="font-semibold animate-pulse">
                  Analisando comprovante com IA do Google...
                </span>
              </div>
            )}

            {/* Scan Error */}
            {scanError && (
              <div className="flex items-start gap-2 p-2.5 bg-red-950/50 border border-red-850 rounded-lg text-red-300 text-[11px] leading-snug">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                <span className="break-words whitespace-pre-wrap min-w-0 flex-1">{scanError}</span>
              </div>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            
            {isPreRegistered && (
              <div className="flex items-start justify-between bg-amber-500/10 border border-amber-500/20 p-2.5 rounded-xl gap-2.5">
                <div className="flex gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500 animate-pulse shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider block">CONFERÊNCIA REQUERIDA</span>
                    <p className="text-[9px] text-slate-400 leading-snug">
                      Os dados abaixo foram extraídos do recibo. Modifique se necessário e clique em confirmar para oficializar o gasto.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDiscardPreRegister}
                  className="px-2 py-1 bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[9px] font-bold uppercase rounded border border-red-500/20 transition-all cursor-pointer whitespace-nowrap"
                >
                  Descartar
                </button>
              </div>
            )}

            {/* Description */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                Descrição do Gasto / Estabelecimento *
              </label>
              <input
                type="text"
                required
                placeholder="Ex: Fita isolante, Gás R410, Almoço da equipe"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={`w-full bg-slate-950 border rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 transition-all placeholder:text-slate-600 ${
                  isPreRegistered ? "border-amber-500/40 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/10 font-medium" : "border-slate-850"
                }`}
              />
            </div>

            {(isPreRegistered || receiptPhone) && (
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                  Telefone do Estabelecimento (Cupom)
                </label>
                <div className="relative">
                  <Phone className="h-3.5 w-3.5 text-fuchsia-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Ex: (11) 3333-4444"
                    value={receiptPhone}
                    onChange={(e) => setReceiptPhone(e.target.value)}
                    className="w-full bg-slate-950 border border-amber-500/40 focus:border-amber-500 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none transition-all placeholder:text-slate-600"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3">
              {/* Value */}
              <div className="space-y-1 min-w-0">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-mono">
                  Valor (R$) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-orange-400 font-bold text-xs">R$</span>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min="0.01"
                    placeholder="25.00"
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    className={`w-full min-w-0 bg-slate-950 border rounded-xl pl-8 pr-2 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-500 transition-all placeholder:text-slate-600 ${
                      isPreRegistered ? "border-amber-500/40 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/10" : "border-slate-850"
                    }`}
                  />
                </div>
              </div>

              {/* Date */}
              <div className="space-y-1 min-w-0">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                  Data de Lançamento
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`w-full min-w-0 bg-slate-950 border rounded-xl px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-red-500 transition-all font-mono ${
                    isPreRegistered ? "border-amber-500/40 focus:border-amber-500 focus:ring-1 focus:ring-amber-500/10" : "border-slate-850"
                  }`}
                />
              </div>
            </div>

            {/* Category and Payment Method dropdowns */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3 font-sans">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                  Categoria / Classificação
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={`w-full bg-slate-950 border rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-red-500 transition-all cursor-pointer ${
                    isPreRegistered ? "border-amber-500/40 focus:border-amber-500" : "border-slate-850"
                  }`}
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                  Meio de Pagamento *
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  className={`w-full bg-slate-950 border rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-red-500 transition-all cursor-pointer ${
                    isPreRegistered ? "border-amber-500/40 focus:border-amber-500" : "border-slate-850"
                  }`}
                >
                  <option value="dinheiro">💵 Dinheiro</option>
                  <option value="pix">📱 Pix</option>
                  <option value="cartão">💳 Cartão</option>
                </select>
              </div>
            </div>

            {/* Segmento da Despesa */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block">
                Segmento do Gasto
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(["Geral", "Gráfica", "Papelaria", "Celular"] as ExpenseSegment[]).map((seg) => {
                  const isActive = segmento === seg;
                  const activeCls =
                    seg === "Geral"
                      ? "bg-slate-700/80 border-slate-400 text-white"
                      : seg === "Gráfica"
                      ? "bg-brand-magenta/20 border-brand-magenta text-pink-200"
                      : seg === "Papelaria"
                      ? "bg-emerald-500/20 border-emerald-400 text-emerald-200"
                      : "bg-sky-500/20 border-sky-400 text-sky-200";
                  return (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => setSegmento(seg)}
                      className={`py-2 px-2 rounded-xl border text-[10.5px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        isActive
                          ? activeCls
                          : "bg-slate-950 border-slate-850 text-slate-400 hover:text-white hover:border-slate-700"
                      }`}
                    >
                      {seg === "Geral"
                        ? "🏪 Geral"
                        : seg === "Gráfica"
                        ? "🖨️ Gráfica"
                        : seg === "Papelaria"
                        ? "✏️ Papelaria"
                        : "📱 Celular"}
                    </button>
                  );
                })}
              </div>
              <p className="text-[9.5px] text-slate-500">
                Use <strong>Geral</strong> para contas fixas da loja (Luz, Água, Aluguel) ou vincule a uma área específica.
              </p>
            </div>

            {extractedItems.length > 0 && (
              <div className="bg-slate-950/90 border border-amber-500/30 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider">
                    Discriminação dos Itens Extraídos ({extractedItems.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setExtractedItems([])}
                    className="text-[9px] text-slate-400 hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    Limpar lista
                  </button>
                </div>
                <ul className="space-y-1 max-h-40 overflow-y-auto pr-1 text-[11px] text-slate-300">
                  {(Array.isArray(extractedItems) ? extractedItems : []).map((itemObj, idx) => (
                    <li
                      key={`${idx}-${itemObj.produto.slice(0, 16)}`}
                      className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800/80 rounded-lg px-2.5 py-1.5"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-mono text-amber-400 font-bold mr-1.5">{itemObj.qtd}x</span>
                        <span className="leading-snug text-slate-200 font-medium">{itemObj.produto}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-emerald-400 font-bold">
                          {formatBRL(itemObj.valor)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExtractedItems((prev) => prev.filter((_, itemIndex) => itemIndex !== idx))
                          }
                          className="text-slate-500 hover:text-rose-400 transition-colors shrink-0 cursor-pointer"
                          title="Remover item da discriminação"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {successMsg && (
              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 font-mono text-[10px] text-center animate-pulse">
                {successMsg}
              </div>
            )}

            {/* Save Button */}
            {editingExpenseId ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-black/40"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>SALVAR ALTERAÇÕES</span>
                </button>
              </div>
            ) : isPreRegistered ? (
              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-orange-950/40"
              >
                <Plus className="h-4 w-4 stroke-[3px]" />
                <span>CONFIRMAR E REGISTRAR DESPESA</span>
              </button>
            ) : (
              <button
                type="submit"
                className="w-full py-2 bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-md shadow-black/40"
              >
                <Plus className="h-4 w-4" />
                <span>REGISTRAR DESPESA</span>
              </button>
            )}
          </form>
        </div>

        {/* Expenses list panel */}
        <div className="bg-brand-card border border-slate-800 rounded-xl md:rounded-2xl p-3.5 md:p-5 lg:col-span-2 space-y-3 md:space-y-4 min-w-0">
          
          {/* List Headers and Filter Periods */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-3 border-b border-slate-850 pb-3">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="p-1 px-2 rounded bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-bold font-mono">
                {activeCardFilter === "standalone" ? "COMPROVANTES / MANUAIS" : activeCardFilter === "sales" ? "CUSTOS DE VENDAS" : activeCardFilter === "bills" ? "GASTOS DA META DIÁRIA" : "CONSOLIDADO"}
              </div>
              <h3 className="text-xs md:text-sm font-bold text-white uppercase tracking-tight">
                {activeCardFilter === "standalone" ? "Despesas Operacionais e Comprovantes" : activeCardFilter === "sales" ? "Custos de Vendas" : activeCardFilter === "bills" ? "Gastos Cadastrados de Meta Diária" : "Exibindo Todo o Consolidado"}
              </h3>
            </div>
            
            {/* Extended list period pills including week */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-950/80 p-0.5 rounded-lg border border-slate-850 text-[10.5px] w-full md:w-auto max-w-full">
              <button
                type="button"
                onClick={() => {
                  setListPeriod("today");
                  onSelectGlobalPeriod?.("today");
                }}
                className={`px-2 py-1 rounded cursor-pointer transition-all ${listPeriod === "today" ? "bg-slate-900 border border-slate-800 text-white font-bold" : "text-slate-450 hover:text-slate-250"}`}
              >
                Hoje
              </button>
              <button
                type="button"
                onClick={() => {
                  setListPeriod("yesterday");
                  onSelectGlobalPeriod?.("yesterday");
                }}
                className={`px-2 py-1 rounded cursor-pointer transition-all ${listPeriod === "yesterday" ? "bg-slate-900 border border-slate-800 text-white font-bold" : "text-slate-450 hover:text-slate-250"}`}
              >
                Ontem
              </button>
              <button
                type="button"
                onClick={() => {
                  setListPeriod("week");
                  onSelectGlobalPeriod?.("week");
                }}
                className={`px-2 py-1 rounded cursor-pointer transition-all ${listPeriod === "week" ? "bg-slate-900 border border-slate-800 text-white font-bold" : "text-slate-450 hover:text-slate-250"}`}
              >
                7 dias
              </button>
              <button
                type="button"
                onClick={() => {
                  setListPeriod("month");
                  onSelectGlobalPeriod?.("month");
                }}
                className={`px-2 py-1 rounded cursor-pointer transition-all ${listPeriod === "month" ? "bg-slate-900 border border-slate-800 text-white font-bold" : "text-slate-450 hover:text-slate-250"}`}
              >
                Mês
              </button>
              <button
                type="button"
                onClick={() => {
                  setListPeriod("all");
                  onSelectGlobalPeriod?.("all");
                }}
                className={`px-2 py-1 rounded cursor-pointer transition-all ${listPeriod === "all" ? "bg-slate-900 border border-slate-800 text-white font-bold" : "text-slate-450 hover:text-slate-250"}`}
              >
                Todas
              </button>
            </div>
          </div>

          {/* List Body */}
          {displayedExpenses.length === 0 ? (
            <div className="py-12 text-center text-slate-500 space-y-2 select-none">
              <div className="mx-auto h-10 w-10 text-slate-650 flex items-center justify-center rounded-full bg-slate-950 border border-slate-900">
                <Receipt className="h-5 w-5 text-slate-600" />
              </div>
              <p className="text-xs">Nenhum gasto ou comprovante atende a este filtro no período selecionado.</p>
              <p className="text-[10px] text-slate-650">Escolha outro filtro nos cards acima ou mude o período.</p>
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead>
                  <tr className="border-b border-slate-850/60 text-[10px] uppercase font-bold tracking-wider text-slate-500 bg-slate-950/20">
                    <th className="p-2.5">Descrição / Estabelecimento</th>
                    <th className="p-2.5">Categoria</th>
                    <th className="p-2.5">Data</th>
                    <th className="p-2.5 text-right">Valor</th>
                    <th className="p-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850/40">
                  {(Array.isArray(displayedExpenses) ? displayedExpenses : []).map((expense) => {
                    const { cleanDesc, method } = parseExpenseDescription(expense.description);
                    const detailedItems = Array.isArray((expense as any).itens_detalhados)
                      ? (expense as any).itens_detalhados
                      : [];
                    return (
                      <tr
                        key={expense.id}
                        onClick={() => setSelectedExpenseForDetails(expense as any)}
                        title="Clique para ver detalhes e discriminação dos itens"
                        className="hover:bg-slate-900/60 transition-colors group cursor-pointer"
                      >
                        <td className="p-2.5 font-medium text-slate-200">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 flex-wrap">
                            <span className="group-hover:text-white transition-colors">{cleanDesc}</span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border uppercase max-w-fit flex items-center gap-1 ${
                              method === "dinheiro" 
                                ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/15" 
                                : method === "pix"
                                  ? "bg-sky-500/10 text-sky-400 border-sky-500/15"
                                  : "bg-purple-500/10 text-purple-400 border-purple-500/15"
                            }`}>
                              {method === "dinheiro" ? "💵 Dinheiro" : method === "pix" ? "📱 Pix" : "💳 Cartão"}
                            </span>
                            {detailedItems.length > 0 && (
                              <span className="text-[9px] font-mono uppercase bg-amber-500/10 text-amber-400 px-1.5 py-0.5 rounded border border-amber-500/20 font-bold max-w-fit flex items-center gap-1">
                                <Receipt className="h-2.5 w-2.5" />
                                {detailedItems.length} {detailedItems.length === 1 ? "item" : "itens"}
                              </span>
                            )}
                            {expense.isSaleCost && (
                              <span 
                                title="Origem: Mapeamento Automático de Pedido / Venda"
                                className="text-[9px] font-mono uppercase bg-amber-500/10 text-amber-500 px-1.5 py-0.5 rounded border border-amber-500/10 font-bold max-w-fit"
                              >
                                AUTOMÁTICO DEVENDAS
                              </span>
                            )}
                            {(expense as any).isMonthlyBill && (
                              <span 
                                title="Origem: Planejamento / Gastos de Meta cadastrados na guia Metas"
                                className="text-[9px] font-mono uppercase bg-sky-500/10 text-sky-400 px-1.5 py-0.5 rounded border border-sky-500/15 font-bold max-w-fit"
                              >
                                GASTO DE META
                              </span>
                            )}
                            {((expense as any).comprovanteUrl || (expense as any).receiptImage) && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveViewingReceipt((expense as any).comprovanteUrl || (expense as any).receiptImage);
                                }}
                                className="text-[9px] font-mono uppercase bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 px-1.5 py-0.5 rounded border border-rose-500/20 font-bold max-w-fit flex items-center gap-1 cursor-pointer transition-colors"
                                title="Visualizar comprovante em anexo"
                              >
                                <Eye className="h-2.5 w-2.5" />
                                <span>VER COMPROVANTE</span>
                              </button>
                            )}
                          </div>
                        </td>
                      <td className="p-2.5">
                        <div className="flex flex-col items-start gap-1">
                          <span 
                            style={{ color: CATEGORY_COLORS[expense.category] || "#64748b" }}
                            className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-850/40 text-[10px] font-mono font-medium"
                          >
                            {expense.category}
                          </span>
                          {(() => {
                            const seg = getExpenseSeg(expense);
                            const segCls =
                              seg === "Gráfica"
                                ? "bg-brand-magenta/10 text-pink-300 border-brand-magenta/30"
                                : seg === "Papelaria"
                                ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                                : seg === "Celular"
                                ? "bg-sky-500/10 text-sky-300 border-sky-500/30"
                                : "bg-slate-800/80 text-slate-300 border-slate-700";
                            return (
                              <span className={`px-1.5 py-0.5 rounded-md border text-[9px] font-bold uppercase ${segCls}`}>
                                {seg}
                              </span>
                            );
                          })()}
                        </div>
                      </td>
                      <td className="p-2.5 font-mono text-[10px] text-slate-450">
                        {formatDisplayDate(expense.date)}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-red-400">
                        {formatBRL(expense.value)}
                      </td>
                      <td className="p-2.5 text-right">
                        {(expense as any).isMonthlyBill ? (
                          <span className="text-[10px] text-slate-500 italic block font-sans">Aba Gastos & Meta</span>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            {!expense.isSaleCost && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditExpense(expense);
                                }}
                                className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-brand-cyan transition-all cursor-pointer opacity-80 group-hover:opacity-100"
                                title="Editar despesa e segmento"
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedExpenseForDetails(expense as any);
                              }}
                              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white transition-all cursor-pointer opacity-80 group-hover:opacity-100"
                              title="Ver detalhes e itens"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpenseToDelete(expense as any);
                              }}
                              className={`p-1 rounded transition-all cursor-pointer opacity-80 group-hover:opacity-100 ${
                                expense.isSaleCost
                                  ? "hover:bg-amber-950/20 text-slate-500 hover:text-amber-500"
                                  : "hover:bg-red-950/20 text-slate-500 hover:text-red-400"
                              }`}
                              title={expense.isSaleCost ? "Excluir custo automático vinculado a esta venda" : "Excluir Despesa"}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 4. ANALYTICAL REPORT MODAL - FULL COCKPIT SCREEN FOR DETAILED GRAPHS */}
      {showLargeReport && (
        <div className="fixed inset-0 z-55 flex items-center justify-center p-2.5 md:p-4 bg-slate-950/90 backdrop-blur-md overflow-y-auto animate-fade-in">
          <div className="relative max-w-4xl w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl my-2 md:my-8 max-h-[94dvh] md:max-h-none flex flex-col">
            
            {/* Modal Header */}
            <div className="p-3.5 md:p-5 border-b border-slate-850 flex justify-between items-center gap-2 bg-slate-950">
              <div className="flex items-center gap-2.5 md:gap-3 min-w-0">
                <div className="p-2 md:p-2.5 rounded-xl bg-red-650/10 border border-red-500/20 text-red-500 shrink-0">
                  <BarChart3 className="h-4 w-4 md:h-5 md:w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm md:text-base font-bold text-white truncate">Relatório Analítico de Gastos</h3>
                  <p className="text-[11px] md:text-xs text-slate-400">Visão consolidada por categorias e itens do que mais foi gasto</p>
                </div>
              </div>
              
              <button
                onClick={() => setShowLargeReport(false)}
                className="p-1.5 hover:bg-slate-850 text-slate-400 hover:text-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Content Dashboard */}
            <div className="p-3.5 md:p-6 space-y-4 md:space-y-6 max-h-[80dvh] md:max-h-[80vh] overflow-y-auto select-none">
              
              {/* Report Controls: Dia, Mês, Custom Date */}
              <div className="bg-slate-950/80 p-3 md:p-4 rounded-xl border border-slate-850 flex flex-col md:flex-row md:items-center justify-between gap-3 md:gap-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                    <Filter className="h-3.5 w-3.5 text-red-400" />
                    <span>Filtrar Período do Relatório</span>
                  </h4>
                  <p className="text-[11px] text-slate-500">Selecione o filtro de escala temporal que deseja analisar</p>
                </div>

                {/* Period Pills */}
                <div className="flex items-center gap-1.5 w-full md:w-auto overflow-x-auto self-start md:self-auto bg-slate-900 p-1 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setReportPeriod("day")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      reportPeriod === "day"
                        ? "bg-red-600 text-white shadow-md shadow-red-950/30"
                        : "text-slate-400 hover:text-slate-250"
                    }`}
                  >
                    Hoje (Dia)
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportPeriod("month")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      reportPeriod === "month"
                        ? "bg-red-600 text-white shadow-md shadow-red-950/30"
                        : "text-slate-400 hover:text-slate-250"
                    }`}
                  >
                    Este Mês (Mês)
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportPeriod("custom")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      reportPeriod === "custom"
                        ? "bg-red-600 text-white shadow-md shadow-red-950/30"
                        : "text-slate-400 hover:text-slate-250"
                    }`}
                  >
                    Por Data (Período)
                  </button>
                </div>
              </div>

              {/* Dynamic Inputs corresponding to Selected Period */}
              <div className="bg-slate-900 border border-slate-850 p-4 rounded-xl flex flex-col md:flex-row items-center gap-4 animate-fade-in">
                
                {reportPeriod === "day" && (
                  <div className="space-y-1.5 flex-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-mono">Selecionar Dia para Análise</label>
                    <input
                      type="date"
                      value={reportDate}
                      onChange={(e) => setReportDate(e.target.value)}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 font-mono"
                    />
                  </div>
                )}

                {reportPeriod === "month" && (
                  <div className="space-y-1.5 flex-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-mono">Selecionar Mês para Análise</label>
                    <input
                      type="month"
                      value={reportMonth}
                      onChange={(e) => setReportMonth(e.target.value)}
                      className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 font-mono"
                    />
                  </div>
                )}

                {reportPeriod === "custom" && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 md:gap-3 w-full">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-mono">Data de Início</label>
                      <input
                        type="date"
                        value={reportStart}
                        onChange={(e) => setReportStart(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 font-mono"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest block font-mono">Data de Término</label>
                      <input
                        type="date"
                        value={reportEnd}
                        onChange={(e) => setReportEnd(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-500 font-mono"
                      />
                    </div>
                  </div>
                )}

                {/* Quick Stats overview of filtered list */}
                <div className="md:w-64 w-full bg-slate-950 border border-slate-850 rounded-xl p-3 text-right">
                  <span className="text-[9px] uppercase font-bold text-slate-500 tracking-wider block">Gasto Total no Período</span>
                  <span className="text-xl font-extrabold font-mono text-rose-500 block">
                    {formatBRL(totalPeriodValue)}
                  </span>
                  <p className="text-[10px] text-slate-500 mt-0.5 mt-1 font-mono italic">{reportPeriodLabel}</p>
                </div>
              </div>

              {/* EMPTY STATE */}
              {filteredAnalyticsData.length === 0 ? (
                <div className="py-20 text-center bg-slate-950 border border-slate-850 rounded-2xl space-y-3">
                  <AlertCircle className="mx-auto h-10 w-10 text-yellow-500/80" />
                  <div className="space-y-1">
                    <h5 className="font-bold text-white text-sm">Sem gastos neste período</h5>
                    <p className="text-xs text-slate-500">Não há despesas lançadas ou custos de vendas registrados no período selecionado.</p>
                  </div>
                </div>
              ) : (
                /* INTERACTIVE CHARTS WRAPPER */
                <div className="space-y-8 animate-fade-in">
                  
                  {/* Category Donut & Items Bar Chart Row */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    
                    {/* Category Donut Chart Card */}
                    <div className="bg-slate-950 border border-slate-850 p-5 rounded-2xl flex flex-col justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                          <Layers className="h-4 w-4 text-emerald-400" />
                          <span>Distribuição por Categorias</span>
                        </h4>
                        <p className="text-[10px] text-slate-500 mt-1">Como suas despesas estão distribuídas categoricamente</p>
                      </div>

                      {/* Donut Chart visual */}
                      <div className="h-48 my-3">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={categoryChartData}
                              cx="50%"
                              cy="50%"
                              innerRadius={50}
                              outerRadius={75}
                              paddingAngle={3}
                              dataKey="value"
                            >
                              {(Array.isArray(categoryChartData) ? categoryChartData : []).map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip
                              contentStyle={{ backgroundColor: "#020617", border: "1px solid #1e293b", borderRadius: "10px" }}
                              itemStyle={{ color: "#fff", fontFamily: "monospace", fontSize: "11px" }}
                              formatter={(v: number) => formatBRL(v)}
                            />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>

                      {/* Category list rank custom legend */}
                      <div className="space-y-1 bg-slate-900/60 p-2.5 rounded-xl border border-slate-850 max-h-32 overflow-y-auto">
                        {(Array.isArray(categoryChartData) ? categoryChartData : []).map((item) => (
                          <div key={item.name} className="flex items-center justify-between text-[11px] font-mono">
                            <div className="flex items-center gap-1.5">
                              <span style={{ backgroundColor: item.color }} className="h-2 w-2 rounded-full shrink-0"></span>
                              <span className="text-slate-300 font-semibold">{item.name}</span>
                            </div>
                            <span className="font-bold text-slate-100">{formatBRL(item.value)}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Ranking: What was spent most Bar Chart */}
                    <div className="bg-slate-950 border border-slate-850 p-5 rounded-2xl flex flex-col justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                          <BarChart3 className="h-4 w-4 text-red-500" />
                          <span>O Que Mais Foi Gasto (Top 7 Itens)</span>
                        </h4>
                        <p className="text-[10px] text-slate-500 mt-1">Classificação descritiva dos maiores ralos de dinheiro</p>
                      </div>

                      {/* Bar chart visualizer */}
                      <div className="h-52 my-3">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={itemsChartData} layout="vertical" margin={{ left: -15, right: 10, top: 5, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" horizontal={false} />
                            <XAxis type="number" stroke="#64748b" style={{ fontSize: "9px" }} />
                            <YAxis dataKey="name" type="category" stroke="#334155" width={75} style={{ fontSize: "8.5px", fontWeight: "semibold" }} tickFormatter={(val) => val.length > 10 ? `${val.slice(0, 9)}...` : val} />
                            <Tooltip
                              contentStyle={{ backgroundColor: "#020617", border: "1px solid #1e293b", borderRadius: "10px" }}
                              itemStyle={{ color: "#fff", fontFamily: "monospace", fontSize: "11px" }}
                              formatter={(v: number) => formatBRL(v)}
                            />
                            <Bar dataKey="value" fill="#ef4444" radius={[0, 4, 4, 0]}>
                              {(Array.isArray(itemsChartData) ? itemsChartData : []).map((entry, index) => (
                                <Cell key={`cell-${index}`} fill={index === 0 ? "#ef4444" : index < 3 ? "#f43f5e" : "#fb7185"} />
                              ))}
                            </Bar>
                          </BarChart>
                        </ResponsiveContainer>
                      </div>

                      {/* Fast statistics summary */}
                      <div className="p-3 bg-red-650/5 border border-red-500/10 rounded-xl text-slate-400 text-[10.5px]">
                        💡 O item com maior impacto no caixa do período foi <span className="text-white font-bold font-mono">"{itemsChartData[0]?.name}"</span> acumulando o montante de <span className="text-red-400 font-bold font-mono">{formatBRL(itemsChartData[0]?.value || 0)}</span>.
                      </div>
                    </div>

                  </div>

                  {/* Complete Historic Listing for Selected Report Period */}
                  <div className="bg-slate-950 border border-slate-850 p-5 rounded-2xl space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-white uppercase tracking-wider">Detalhamento dos Lançamentos no Período</h4>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] font-bold text-slate-400 font-mono">
                        {filteredAnalyticsData.length} registros
                      </span>
                    </div>

                    <div className="w-full overflow-x-auto max-h-56 overflow-y-auto border border-slate-850/60 rounded-xl">
                      <table className="w-full text-left text-xs text-slate-300">
                        <thead>
                          <tr className="border-b border-slate-850 text-[10px] uppercase font-bold tracking-wider text-slate-400 bg-slate-900 font-mono">
                            <th className="p-2.5">Descrição do Gasto</th>
                            <th className="p-2.5">Data</th>
                            <th className="p-2.5">Categoria</th>
                            <th className="p-2.5 text-right">Valor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-850/30">
                          {(Array.isArray(filteredAnalyticsData) ? filteredAnalyticsData : []).map((item) => (
                            <tr key={item.id} className="hover:bg-slate-900/60 transition-colors">
                              <td className="p-2.5 font-sans font-medium text-slate-100 flex items-center gap-1.5">
                                {item.id.includes("-cost") || item.id.includes("-direct") ? (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[9px] font-mono">Venda</span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded bg-red-500/10 text-red-500 border border-red-500/20 text-[9px] font-mono">Geral</span>
                                )}
                                <span>{item.description}</span>
                              </td>
                              <td className="p-2.5 font-mono text-[10.5px] text-slate-450">
                                {formatDisplayDate(item.date)}
                              </td>
                              <td className="p-2.5">
                                <span 
                                  style={{ color: CATEGORY_COLORS[item.category] || "#64748b" }}
                                  className="text-[10px] font-semibold"
                                >
                                  {item.category}
                                </span>
                              </td>
                              <td className="p-2.5 text-right font-mono font-extrabold text-red-400">
                                {formatBRL(item.value)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                </div>
              )}

            </div>

            {/* Modal Footer Controls */}
            <div className="p-4 border-t border-slate-850 bg-slate-950 flex justify-between items-center">
              <p className="text-[10px] text-slate-500 italic">Estadísticas compiladas com base no banco de dados local.</p>
              <button
                onClick={() => setShowLargeReport(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-xl text-xs font-bold text-slate-300 hover:text-white transition-all cursor-pointer"
              >
                Voltar e Fechar
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Modal confirmation for deleting an expense */}
      <AnimatePresence>
        {expenseToDelete && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center z-[110] p-2.5 md:p-4 font-sans">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-brand-card border border-slate-800 p-4 md:p-6 rounded-2xl space-y-4 md:space-y-6 shadow-2xl text-left"
            >
              <div className="flex items-start gap-3.5">
                <div className="p-3 bg-red-950/60 text-red-400 rounded-xl border border-red-900/30">
                  <Trash2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Confirmar Exclusão de Despesa</h3>
                  <p className="text-xs text-slate-400 mt-1">Essa operação excluirá permanente o gasto registrado e reajustará os balancetes.</p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-950 border border-slate-850 rounded-xl space-y-1.5 text-xs">
                <div>
                  <span className="text-slate-500 font-mono text-[10px] block uppercase">DESCRIÇÃO DA DESPESA / GASTO:</span>
                  <span className="text-slate-200 font-bold text-sm">{expenseToDelete.description}</span>
                </div>
                <div className="flex justify-between items-center pt-1.5 border-t border-slate-900">
                  <div>
                    <span className="text-slate-500 font-mono text-[10px] block uppercase">CATEGORIA:</span>
                    <span className="text-slate-300 font-bold">{expenseToDelete.category}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 font-mono text-[10px] block uppercase">VALOR:</span>
                    <span className="text-red-400 font-mono font-bold text-sm">{formatBRL(expenseToDelete.value)}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setExpenseToDelete(null)}
                  className="flex-grow py-2.5 border border-slate-800 text-slate-300 hover:bg-slate-900 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteExpense(expenseToDelete.id);
                    setExpenseToDelete(null);
                  }}
                  className="flex-grow py-2.5 bg-gradient-to-r from-red-500 to-red-650 hover:from-red-600 text-white font-bold rounded-xl text-xs transition-all shadow-lg shadow-red-500/10 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Excluir Despesa</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* LIVE CAMERA CAPTURE MODAL (FULLSCREEN MOBILE VIEWFINDER WITH SEQUENTIAL MULTI-PART CAPTURE) */}
      {isCameraActive &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 w-screen h-[100dvh] z-[200] bg-black overflow-hidden md:flex md:items-center md:justify-center md:bg-slate-950/95 md:backdrop-blur-md md:p-6">
            <div className="relative w-full h-full bg-black overflow-hidden md:max-w-3xl md:h-[85dvh] md:rounded-2xl md:border md:border-slate-800 md:shadow-2xl">
              {(() => {
                const justCapturedPart = cameraJustCapturedPartId
                  ? receiptParts.find((p) => p.id === cameraJustCapturedPartId) || null
                  : null;
                const photoCountLabel =
                  receiptParts.length === 1
                    ? "1 foto capturada"
                    : `${receiptParts.length} fotos capturadas`;

                return (
                  <>
                    {/* Fullscreen video feed OR just-captured snapshot preview */}
                    {justCapturedPart ? (
                      <img
                        src={justCapturedPart.dataUrl}
                        alt="Foto capturada"
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                    )}

                    {/* Subtle framing guide while aiming live camera */}
                    {!justCapturedPart && (
                      <div className="absolute inset-x-4 top-20 bottom-36 md:inset-x-10 md:top-20 md:bottom-36 border-2 border-dashed border-sky-400/45 rounded-2xl pointer-events-none flex items-start justify-center pt-3">
                        <span className="text-[11px] font-medium text-white/85 bg-black/55 px-3 py-1 rounded-full backdrop-blur-sm border border-white/10">
                          {receiptParts.length === 0
                            ? "Enquadre a Parte 1 do comprovante"
                            : `Enquadre a Parte ${receiptParts.length + 1} (continuação)`}
                        </span>
                      </div>
                    )}

                    {/* Floating top HUD bar */}
                    <div className="absolute top-0 inset-x-0 z-20 flex items-center justify-between gap-2 px-4 pt-[calc(0.85rem+env(safe-area-inset-top))] pb-6 bg-gradient-to-b from-black/85 via-black/45 to-transparent">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="p-2 rounded-full bg-black/50 border border-white/15 text-sky-400 backdrop-blur-md shrink-0">
                          <Camera className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold text-white truncate drop-shadow">
                            {justCapturedPart ? "Foto Capturada!" : "Tirar Foto do Comprovante"}
                          </h4>
                          {receiptParts.length > 0 && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black text-emerald-300 bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 rounded-full mt-0.5">
                              <CheckCircle2 className="h-3 w-3" />
                              {photoCountLabel}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!justCapturedPart && availableCameras.length > 1 && (
                          <select
                            value={selectedCameraId}
                            onChange={(e) => startCamera(e.target.value)}
                            aria-label="Selecionar câmera"
                            className="max-w-[140px] sm:max-w-[190px] bg-black/60 backdrop-blur-md border border-white/20 rounded-full px-3 py-1.5 text-[11px] text-white outline-none"
                          >
                            {(Array.isArray(availableCameras) ? availableCameras : []).map((cam, idx) => (
                              <option key={cam.deviceId || idx} value={cam.deviceId} className="bg-slate-900 text-white">
                                {cam.label || `Câmera ${idx + 1}`}
                              </option>
                            ))}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={stopCamera}
                          aria-label="Fechar câmera"
                          className="p-2.5 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/20 backdrop-blur-md transition-colors cursor-pointer"
                        >
                          <X className="h-5 w-5" />
                        </button>
                      </div>
                    </div>

                    {/* Error banner if camera fails */}
                    {cameraError && (
                      <div className="absolute inset-x-4 top-1/2 -translate-y-1/2 z-30 space-y-2.5 bg-slate-950/90 border border-red-500/40 p-4 rounded-2xl backdrop-blur-md max-w-md mx-auto">
                        <div className="text-red-300 text-xs text-center">{cameraError}</div>
                        <button
                          type="button"
                          onClick={() => {
                            stopCamera();
                            mobileCameraInputRef.current?.click();
                          }}
                          className="w-full py-2.5 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer shadow"
                        >
                          <Camera className="h-4 w-4" />
                          <span>Abrir Câmera do Dispositivo / Galeria</span>
                        </button>
                      </div>
                    )}

                    {/* Floating bottom controls: Post-Capture Multi-Part Options OR Live Shutter */}
                    {justCapturedPart ? (
                      <div className="absolute bottom-0 inset-x-0 z-20 px-4 pt-12 pb-[calc(1.5rem+env(safe-area-inset-bottom))] bg-gradient-to-t from-black/95 via-black/80 to-transparent space-y-3">
                        {/* Mini strip of captured parts */}
                        <div className="flex items-center justify-center gap-2 overflow-x-auto pb-1">
                          {receiptParts.map((part, idx) => (
                            <div
                              key={part.id}
                              className={`relative h-12 w-10 rounded-md overflow-hidden border shrink-0 ${
                                part.id === justCapturedPart.id
                                  ? "border-sky-400 ring-2 ring-sky-400/50"
                                  : "border-white/30 opacity-80"
                              }`}
                            >
                              <img src={part.dataUrl} alt={`Parte ${idx + 1}`} className="w-full h-full object-cover" />
                              <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[8px] font-bold text-white text-center">
                                P{idx + 1}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2.5 max-w-lg mx-auto">
                          <button
                            type="button"
                            onClick={() => setCameraJustCapturedPartId(null)}
                            className="flex-1 py-3 px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border-2 border-sky-400/60 text-sky-200 font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all cursor-pointer"
                          >
                            <Plus className="h-4 w-4 text-sky-400" />
                            <span>+ TIRAR PRÓXIMA PARTE</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const allCaptured = [...receiptParts];
                              stopCamera();
                              processReceiptImages(allCaptured);
                            }}
                            className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-amber-500 hover:from-fuchsia-500 hover:via-purple-500 hover:to-amber-400 text-white font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(192,38,211,0.5)] active:scale-95 transition-all cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            <span>CONCLUIR E LER COMPROVANTE ({receiptParts.length})</span>
                          </button>
                        </div>

                        <div className="flex items-center justify-center gap-6 pt-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              removeReceiptPart(justCapturedPart.id);
                              setCameraJustCapturedPartId(null);
                            }}
                            className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline cursor-pointer"
                          >
                            Refazer esta foto
                          </button>
                          <button
                            type="button"
                            onClick={stopCamera}
                            className="text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                          >
                            Voltar ao formulário
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="absolute bottom-0 inset-x-0 z-20 px-5 pt-12 pb-[calc(1.75rem+env(safe-area-inset-bottom))] bg-gradient-to-t from-black/90 via-black/55 to-transparent flex items-center justify-between gap-3">
                        <div className="flex-1 flex justify-start">
                          <button
                            type="button"
                            onClick={stopCamera}
                            className="px-4 py-2.5 rounded-full bg-black/60 hover:bg-black/80 border border-white/25 backdrop-blur-md text-xs font-bold text-white flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                          >
                            <X className="h-4 w-4" />
                            <span>Cancelar</span>
                          </button>
                        </div>

                        <div className="shrink-0 flex flex-col items-center gap-1.5">
                          <button
                            type="button"
                            onClick={captureCameraPhoto}
                            aria-label="Capturar Foto"
                            title="Capturar Foto"
                            className="h-20 w-20 rounded-full border-4 border-white bg-white/20 p-1.5 shadow-2xl shadow-black/70 active:scale-90 transition-transform flex items-center justify-center cursor-pointer"
                          >
                            <span className="w-full h-full rounded-full bg-white hover:bg-sky-50 flex items-center justify-center text-slate-950 shadow-inner transition-colors">
                              <Camera className="h-7 w-7" />
                            </span>
                          </button>
                          <span className="text-[11px] font-bold text-white tracking-wide drop-shadow">
                            {receiptParts.length === 0
                              ? "Capturar Parte 1"
                              : `Capturar Parte ${receiptParts.length + 1}`}
                          </span>
                        </div>

                        <div className="flex-1 flex justify-end items-center gap-2">
                          {receiptParts.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const allCaptured = [...receiptParts];
                                stopCamera();
                                processReceiptImages(allCaptured);
                              }}
                              className="px-3 py-2 rounded-full bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white text-[11px] font-black shadow-lg active:scale-95 transition-all cursor-pointer"
                            >
                              Ler ({receiptParts.length})
                            </button>
                          )}
                          {availableCameras.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const currentIndex = availableCameras.findIndex(
                                  (cam) => cam.deviceId === selectedCameraId
                                );
                                const nextCam =
                                  availableCameras[(currentIndex + 1) % availableCameras.length];
                                if (nextCam?.deviceId) {
                                  startCamera(nextCam.deviceId);
                                }
                              }}
                              aria-label="Alternar câmera"
                              title="Alternar câmera"
                              className="p-3 rounded-full bg-black/60 hover:bg-black/80 border border-white/25 backdrop-blur-md text-white active:scale-95 transition-all cursor-pointer"
                            >
                              <RefreshCw className="h-5 w-5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>,
          document.body
        )}

      {/* AI RECEIPT READING CONFIRMATION MODAL */}
      {showAiConfirmModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[210] flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md">
            <div className="w-full max-w-lg rounded-2xl p-[1.5px] bg-gradient-to-br from-fuchsia-500 via-purple-500 to-amber-500 shadow-[0_0_45px_rgba(168,85,247,0.38)]">
              <div className="w-full max-h-[90dvh] overflow-y-auto rounded-[15px] bg-[#0a0c16]/95 backdrop-blur-xl p-4 sm:p-5 space-y-4">
                {/* Modal Header */}
                <div className="flex items-start justify-between gap-3 border-b border-purple-500/20 pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="p-2.5 rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/35 text-fuchsia-300 shrink-0 shadow-[0_0_16px_rgba(217,70,239,0.25)]">
                      <Receipt className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase tracking-widest text-fuchsia-400 block">
                        Leitura de Comprovante via IA
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-white truncate">
                        Conferência do Cupom Lido
                      </h4>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAiConfirmModal(false)}
                    disabled={isConfirmSaving}
                    aria-label="Fechar confirmação"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Extracted Store, Phone & Total */}
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="bg-slate-950/90 border border-purple-500/25 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                        Estabelecimento
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-white mt-0.5 block break-words">
                        {description.trim() || "Não identificado"}
                      </span>
                    </div>
                    <div className="bg-slate-950/90 border border-purple-500/25 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                        Telefone
                      </span>
                      <span className="text-xs sm:text-sm font-semibold text-fuchsia-300 mt-0.5 flex items-center gap-1.5 break-words">
                        <Phone className="h-3.5 w-3.5 text-fuchsia-400 shrink-0" />
                        <span>{receiptPhone.trim() || "Não informado no cupom"}</span>
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-950/90 border border-amber-500/35 rounded-xl p-3 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 block">
                        Valor Total Identificado
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Categoria: <strong className="text-slate-200">{category}</strong> • Data:{" "}
                        <strong className="text-slate-200 font-mono">{formatDisplayDate(date)}</strong>
                      </span>
                    </div>
                    <span className="text-lg sm:text-xl font-mono font-black text-amber-400 shrink-0">
                      {formatBRL(parseFloat(value) || 0)}
                    </span>
                  </div>
                </div>

                {/* Extracted Items List */}
                <div className="bg-slate-950/85 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                      Itens Extraídos ({extractedItems.length})
                    </span>
                  </div>
                  {extractedItems.length > 0 ? (
                    <ul className="space-y-1.5 max-h-40 overflow-y-auto pr-1 text-[11px]">
                      {extractedItems.map((itemObj, idx) => (
                        <li
                          key={`${idx}-${itemObj.produto.slice(0, 16)}`}
                          className="flex items-center justify-between gap-2 bg-slate-900/80 border border-slate-800/80 rounded-lg px-2.5 py-1.5"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-mono text-amber-400 font-bold mr-1.5">
                              {itemObj.qtd}x
                            </span>
                            <span className="text-slate-200 font-medium break-words">
                              {itemObj.produto}
                            </span>
                          </div>
                          <span className="font-mono text-emerald-400 font-bold shrink-0">
                            {formatBRL(itemObj.valor)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[11px] text-slate-500 italic">
                      Nenhum item discriminado separadamente (apenas o valor total do cupom).
                    </p>
                  )}
                </div>

                {/* Direct Confirmation Prompt */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-purple-950/60 via-fuchsia-950/40 to-amber-950/40 border border-purple-400/35 text-center">
                  <p className="text-xs sm:text-sm font-bold text-white leading-relaxed">
                    Leitura concluída! Deseja cadastrar este gasto de{" "}
                    <span className="text-amber-300 font-black">
                      {formatBRL(parseFloat(value) || 0)}
                    </span>{" "}
                    no sistema agora?
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAiConfirmModal(false)}
                    disabled={isConfirmSaving}
                    className="sm:w-auto flex-1 py-2.5 px-4 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-purple-500/35 text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                  >
                    <Edit className="h-4 w-4 text-purple-400" />
                    <span>NÃO (Revisar / Editar)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleConfirmAiExpense}
                    disabled={isConfirmSaving}
                    className="flex-[1.3] py-2.5 px-4 rounded-xl bg-gradient-to-r from-fuchsia-600 via-purple-600 to-amber-500 hover:from-fuchsia-500 hover:via-purple-500 hover:to-amber-400 text-white font-black text-xs flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(192,38,211,0.45)] active:scale-98 transition-all cursor-pointer disabled:opacity-60"
                  >
                    {isConfirmSaving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span>CADASTRANDO...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>SIM, CADASTRAR GASTO</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* VIEW RECEIPT HIGH-RES MODAL */}
      {activeViewingReceipt && (
        <div className="fixed inset-0 z-55 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md animate-fade-in">
          <div className="relative max-w-2xl w-full bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
              <div className="flex items-center gap-2">
                <FileImage className="h-4 w-4 text-rose-400" />
                <h4 className="text-sm font-bold text-white">Comprovante de Despesa</h4>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={activeViewingReceipt}
                  download="comprovante.jpg"
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                  title="Baixar imagem"
                >
                  <Download className="h-4 w-4" />
                </a>
                <button
                  type="button"
                  onClick={() => setActiveViewingReceipt(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-black/40 min-h-[300px]">
              <img
                src={activeViewingReceipt}
                alt="Comprovante"
                className="max-w-full max-h-[70vh] object-contain rounded-lg border border-slate-800 shadow-lg"
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DETALHES DA DESPESA E DISCRIMINAÇÃO DE ITENS */}
      <AnimatePresence>
        {selectedExpenseForDetails && (() => {
          const { cleanDesc, method } = parseExpenseDescription(selectedExpenseForDetails.description);
          const detailedItems: ExpenseItemDetail[] = Array.isArray(selectedExpenseForDetails.itens_detalhados)
            ? selectedExpenseForDetails.itens_detalhados
            : [];
          return (
            <div
              onClick={() => setSelectedExpenseForDetails(null)}
              className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center z-[105] p-2.5 md:p-4 font-sans"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-brand-card border border-slate-800 rounded-2xl shadow-2xl flex flex-col"
              >
                <div className="p-3.5 md:p-5 border-b border-slate-850 bg-slate-950 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="p-2 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 shrink-0">
                      <Receipt className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block">
                        Detalhes da Despesa / Cupom
                      </span>
                      <h3 className="text-sm md:text-base font-bold text-white break-words">
                        {cleanDesc || "Despesa sem descrição"}
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedExpenseForDetails(null)}
                    className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-850 transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="p-3.5 md:p-5 space-y-4">
                  {/* Resumo: Data, Valor, Categoria, Meio de Pagamento */}
                  <div className="grid grid-cols-2 gap-2.5 md:gap-3">
                    <div className="bg-slate-950 border border-slate-850 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Data do Cupom</span>
                      <span className="text-xs md:text-sm font-mono font-bold text-slate-200 mt-0.5 block">
                        {formatDisplayDate(selectedExpenseForDetails.date)}
                      </span>
                    </div>
                    <div className="bg-slate-950 border border-slate-850 rounded-xl p-3 text-right">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Valor Total</span>
                      <span className="text-sm md:text-base font-mono font-black text-red-400 mt-0.5 block">
                        {formatBRL(selectedExpenseForDetails.value)}
                      </span>
                    </div>
                    <div className="bg-slate-950 border border-slate-850 rounded-xl p-3">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Categoria / Segmento</span>
                      <span
                        style={{ color: CATEGORY_COLORS[selectedExpenseForDetails.category] || "#cbd5e1" }}
                        className="text-xs font-bold mt-0.5 block"
                      >
                        {selectedExpenseForDetails.category} · <span className="text-cyan-300 uppercase">{getExpenseSeg(selectedExpenseForDetails)}</span>
                      </span>
                    </div>
                    <div className="bg-slate-950 border border-slate-850 rounded-xl p-3 text-right">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block">Pagamento</span>
                      <span className="text-xs font-bold text-slate-200 uppercase mt-0.5 block">
                        {method === "dinheiro" ? "💵 Dinheiro" : method === "pix" ? "📱 Pix" : "💳 Cartão"}
                      </span>
                    </div>
                  </div>

                  {/* Discriminação dos Produtos */}
                  <div className="bg-slate-950 border border-slate-850 rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-900 pb-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                        Discriminação dos Produtos / Itens
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        {detailedItems.length} {detailedItems.length === 1 ? "item" : "itens"}
                      </span>
                    </div>

                    {detailedItems.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3 text-center">
                        Despesa lançada manualmente sem discriminação detalhada de itens.
                      </p>
                    ) : (
                      <div className="w-full overflow-x-auto">
                        <table className="w-full text-left text-xs text-slate-300">
                          <thead>
                            <tr className="border-b border-slate-850 text-[10px] uppercase font-bold text-slate-500">
                              <th className="py-1.5 pr-2">Qtd</th>
                              <th className="py-1.5 px-2">Produto / Item</th>
                              <th className="py-1.5 pl-2 text-right">Valor</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-900">
                            {(Array.isArray(detailedItems) ? detailedItems : []).map((it, idx) => (
                              <tr key={`${idx}-${it.produto}`}>
                                <td className="py-2 pr-2 font-mono font-bold text-amber-400 whitespace-nowrap">
                                  {it.qtd}x
                                </td>
                                <td className="py-2 px-2 text-slate-200 font-medium">
                                  {it.produto}
                                </td>
                                <td className="py-2 pl-2 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                                  {formatBRL(Number(it.valor) || 0)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>

                <div className="p-3.5 md:p-4 border-t border-slate-850 bg-slate-950 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setSelectedExpenseForDetails(null)}
                    className="w-full md:w-auto px-5 py-2 bg-slate-900 hover:bg-slate-850 border border-slate-800 rounded-xl text-xs font-bold text-slate-200 transition-colors cursor-pointer"
                  >
                    Fechar Detalhes
                  </button>
                </div>
              </motion.div>
            </div>
          );
        })()}
      </AnimatePresence>

    </div>
  );
}
