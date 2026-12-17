import React, { useState, useEffect, useCallback, useRef } from "react";
import { motion } from "motion/react";
import {
  Building2,
  ShoppingCart,
  Power,
  Calendar,
  UserCheck,
  Wallet,
  Clock,
  Truck,
  ClipboardList,
  Maximize,
  Minimize,
  RefreshCw,
  Sun,
  Moon,
  Cloud,
  CloudSun,
  CloudRain,
  CloudLightning,
  CloudFog,
  Snowflake,
  Target,
  CheckCircle2,
  ChevronsRight,
  Home,
  Users,
  Palette,
  BarChart3,
  Settings,
  ImagePlus,
  RotateCcw,
  Layers,
  Pencil,
  Printer,
  Smartphone,
} from "lucide-react";
import { CompanyProfile, User, resolveCompanyModules } from "../types";
import { dbGetOrcamentos, getSuperdb } from "../superdb";
import standbyPrintshopBg from "../assets/images/standby_printshop_bg_1796673076636.jpg";
import { StandbyKiteScene } from "./StandbyKiteScene";

export type StandbyDockTarget =
  | "inicio"
  | "sale"
  | "orcamento"
  | "clientes"
  | "artQueue"
  | "entregas"
  | "relatorios"
  | "company";

interface StandbyScreenProps {
  companyProfile: CompanyProfile;
  currentUser: User | null;
  onStartNewSale: () => void;
  onStartPapelariaSale?: () => void;
  onStartCelularSale?: () => void;
  onOpenOrcamentos?: () => void;
  onOpenPendingSales?: () => void;
  onOpenDeliveries?: () => void;
  onOpenGoalsModal?: () => void;
  onNavigateDock?: (target: StandbyDockTarget) => void;
  onLogout?: () => void;
  isCashRegisterOpen?: boolean;
  onOpenCashRegister?: () => void;
  pendingSalesCount?: number;
  todaysDeliveriesCount?: number;
  artQueueCount?: number;
  dailyGoalValue?: number;
  todaySalesTotal?: number;
  todayNetProfit?: number;
  hideMetaValues?: boolean;
  enableGrafica?: boolean;
  enablePapelaria?: boolean;
  enableCelular?: boolean;
}

interface WeatherData {
  temperature: number;
  cityLabel: string;
  condition: string;
  code: number;
  isDay: boolean;
  updatedAt: number;
}

const WEATHER_CACHE_PREFIX = "NUCLEO_STANDBY_WEATHER_";
const CUSTOM_BG_PREFIX = "NUCLEO_STANDBY_CUSTOM_BG_";

function mapWmoCodeToLabel(code: number): string {
  if (code === 0) return "Céu limpo";
  if (code === 1) return "Predominantemente limpo";
  if (code === 2) return "Parcialmente nublado";
  if (code === 3) return "Nublado";
  if (code === 45 || code === 48) return "Neblina";
  if (code >= 51 && code <= 55) return "Garoa leve";
  if (code === 56 || code === 57) return "Garoa congelante";
  if (code === 61 || code === 80) return "Chuva leve";
  if (code === 63 || code === 81) return "Chuva moderada";
  if (code === 65 || code === 82) return "Chuva forte";
  if (code === 66 || code === 67) return "Chuva congelante";
  if (code >= 71 && code <= 77) return "Neve";
  if (code === 85 || code === 86) return "Neve forte";
  if (code >= 95) return "Tempestade";
  return "Tempo estável";
}

function renderWeatherIcon(code: number, isDay: boolean) {
  const baseClass = "h-10 w-10 md:h-11 md:w-11 shrink-0 drop-shadow-[0_4px_14px_rgba(56,189,248,0.45)]";
  if (code === 0 || code === 1) {
    return isDay ? (
      <Sun className={`${baseClass} text-amber-300`} />
    ) : (
      <Moon className={`${baseClass} text-cyan-200`} />
    );
  }
  if (code === 2) {
    return <CloudSun className={`${baseClass} text-sky-200`} />;
  }
  if (code === 3) {
    return <Cloud className={`${baseClass} text-slate-200`} />;
  }
  if (code === 45 || code === 48) {
    return <CloudFog className={`${baseClass} text-slate-300`} />;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return <CloudRain className={`${baseClass} text-cyan-300`} />;
  }
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86)) {
    return <Snowflake className={`${baseClass} text-sky-200`} />;
  }
  if (code >= 95) {
    return <CloudLightning className={`${baseClass} text-amber-300`} />;
  }
  return <Cloud className={`${baseClass} text-slate-200`} />;
}

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDatePortuguese(date: Date): string {
  const weekday = date.toLocaleDateString("pt-BR", { weekday: "long" });
  const day = date.toLocaleDateString("pt-BR", { day: "2-digit" });
  const month = date.toLocaleDateString("pt-BR", { month: "long" });
  const year = date.getFullYear();

  const capWeekday = weekday
    .split("-")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join("-");
  const capMonth = month ? month[0].toUpperCase() + month.slice(1) : month;
  return `${capWeekday}, ${day} de ${capMonth} de ${year}`;
}

export function StandbyScreen({
  companyProfile,
  currentUser,
  onStartNewSale,
  onStartPapelariaSale,
  onStartCelularSale,
  onOpenOrcamentos,
  onOpenPendingSales,
  onOpenDeliveries,
  onOpenGoalsModal,
  onNavigateDock,
  onLogout,
  isCashRegisterOpen = true,
  onOpenCashRegister,
  pendingSalesCount = 0,
  todaysDeliveriesCount = 0,
  artQueueCount = 0,
  dailyGoalValue = 0,
  todaySalesTotal = 0,
  todayNetProfit,
  hideMetaValues = false,
  enableGrafica,
  enablePapelaria,
  enableCelular,
}: StandbyScreenProps) {
  const [time, setTime] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== "undefined" && !!document.fullscreenElement
  );
  const [isExiting, setIsExiting] = useState(false);
  const [orcamentosCount, setOrcamentosCount] = useState<number>(0);
  const [bgError, setBgError] = useState(false);
  const [showKiteScene, setShowKiteScene] = useState(false);

  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const logoVisualRef = useRef<HTMLDivElement | null>(null);

  // Exibe a animação decorativa de pipas apenas após 2 minutos ininterruptos no Standby
  useEffect(() => {
    setShowKiteScene(false);
    const delayTimer = window.setTimeout(() => {
      setShowKiteScene(true);
    }, 120_000);
    return () => {
      window.clearTimeout(delayTimer);
      setShowKiteScene(false);
    };
  }, []);
  const tenantId =
    companyProfile?.company_id ||
    currentUser?.company_id ||
    currentUser?.owner_id ||
    currentUser?.id ||
    "";
  const tenantKey = `${currentUser?.id || ""}|${currentUser?.company_id || ""}|${currentUser?.owner_id || ""}`;

  // Custom configurable background image (per company in localStorage)
  const [customBgUrl, setCustomBgUrl] = useState<string | null>(() => {
    if (!tenantId) return null;
    try {
      return localStorage.getItem(`${CUSTOM_BG_PREFIX}${tenantId}`);
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!tenantId) {
      setCustomBgUrl(null);
      setBgError(false);
      return;
    }
    try {
      setCustomBgUrl(localStorage.getItem(`${CUSTOM_BG_PREFIX}${tenantId}`));
      setBgError(false);
    } catch {
      setCustomBgUrl(null);
    }
  }, [tenantId]);

  const handleSelectCustomBg = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !tenantId) return;
    if (!file.type.startsWith("image/")) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxW = 1600;
          const scale = img.width > maxW ? maxW / img.width : 1;
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL("image/jpeg", 0.82);
          localStorage.setItem(`${CUSTOM_BG_PREFIX}${tenantId}`, compressed);
          setCustomBgUrl(compressed);
          setBgError(false);
        } catch {
          // Ignore storage quota errors
        }
      };
      if (typeof reader.result === "string") {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleResetCustomBg = () => {
    if (tenantId) {
      try {
        localStorage.removeItem(`${CUSTOM_BG_PREFIX}${tenantId}`);
      } catch {}
    }
    setCustomBgUrl(null);
    setBgError(false);
  };

  // Real-time Weather Widget state (Open-Meteo keyless API)
  const rawCity = (companyProfile?.city || "").trim();
  const rawState = (companyProfile?.state || "").trim().toUpperCase();
  const displayCityFallback = rawCity
    ? rawState
      ? `${rawCity} - ${rawState}`
      : rawCity
    : "São Paulo - SP";
  const weatherCacheKey = `${WEATHER_CACHE_PREFIX}${displayCityFallback.toLowerCase()}`;

  const [weather, setWeather] = useState<WeatherData | null>(() => {
    try {
      const cached = localStorage.getItem(weatherCacheKey);
      if (cached) {
        const parsed = JSON.parse(cached) as WeatherData;
        if (typeof parsed?.temperature === "number") return parsed;
      }
    } catch {}
    return null;
  });
  const [isWeatherLoading, setIsWeatherLoading] = useState(false);

  const fetchWeather = useCallback(async () => {
    setIsWeatherLoading(true);
    try {
      let lat = -23.5505;
      let lon = -46.6333;
      let label = displayCityFallback;
      let resolvedCoords = false;

      // 1. Prefer coordinates from the company's configured city/state
      if (rawCity) {
        const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          rawCity
        )}&count=5&language=pt&format=json`;
        const geoRes = await fetch(geoUrl, { cache: "no-store" });
        if (geoRes.ok) {
          const geoJson = await geoRes.json();
          const results: any[] = Array.isArray(geoJson?.results) ? geoJson.results : [];
          const matchBR =
            results.find(
              (r) =>
                r.country_code === "BR" &&
                rawState &&
                String(r.admin1 || "")
                  .toLowerCase()
                  .includes(rawState.toLowerCase())
            ) ||
            results.find((r) => r.country_code === "BR") ||
            results[0];

          if (
            matchBR &&
            typeof matchBR.latitude === "number" &&
            typeof matchBR.longitude === "number"
          ) {
            lat = matchBR.latitude;
            lon = matchBR.longitude;
            resolvedCoords = true;
          }
        }
      }

      // 2. If no city is configured (or geocoding failed), try browser geolocation
      if (!resolvedCoords && typeof navigator !== "undefined" && "geolocation" in navigator) {
        const coords = await new Promise<{ latitude: number; longitude: number } | null>(
          (resolve) => {
            navigator.geolocation.getCurrentPosition(
              (pos) =>
                resolve({
                  latitude: pos.coords.latitude,
                  longitude: pos.coords.longitude,
                }),
              () => resolve(null),
              { enableHighAccuracy: false, timeout: 4500, maximumAge: 10 * 60 * 1000 }
            );
          }
        );

        if (coords) {
          lat = coords.latitude;
          lon = coords.longitude;
          resolvedCoords = true;
          try {
            const revRes = await fetch(
              `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=pt`,
              { cache: "no-store" }
            );
            if (revRes.ok) {
              const revJson = await revRes.json();
              const city = revJson?.city || revJson?.locality || "";
              const subCode = String(revJson?.principalSubdivisionCode || "");
              const uf = subCode.includes("-") ? subCode.split("-")[1] : "";
              if (city) {
                label = uf ? `${city} - ${uf}` : city;
              }
            }
          } catch {
            // Keep default label if reverse geocoding is unreachable
          }
        }
      }

      // 3. Fallback remains São Paulo - SP (-23.5505, -46.6333)
      const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=auto`;
      const forecastRes = await fetch(forecastUrl, { cache: "no-store" });
      if (!forecastRes.ok) throw new Error("Weather request failed");
      const forecastJson = await forecastRes.json();
      const current = forecastJson?.current;
      if (current && typeof current.temperature_2m === "number") {
        const weatherCode = Number(current.weather_code ?? 0);
        const nextWeather: WeatherData = {
          temperature: Math.round(current.temperature_2m),
          cityLabel: label,
          condition: mapWmoCodeToLabel(weatherCode),
          code: weatherCode,
          isDay: current.is_day !== 0,
          updatedAt: Date.now(),
        };
        setWeather(nextWeather);
        try {
          localStorage.setItem(weatherCacheKey, JSON.stringify(nextWeather));
        } catch {}
      }
    } catch {
      // Keep cached value if offline
    } finally {
      setIsWeatherLoading(false);
    }
  }, [rawCity, rawState, displayCityFallback, weatherCacheKey]);

  useEffect(() => {
    fetchWeather();
    const weatherTimer = window.setInterval(fetchWeather, 15 * 60 * 1000);
    return () => window.clearInterval(weatherTimer);
  }, [fetchWeather]);

  // Real-time Orçamentos count from SuperDB
  useEffect(() => {
    if (!currentUser) {
      setOrcamentosCount(0);
      return;
    }

    let isMounted = true;

    const fetchOrcamentosCount = async () => {
      try {
        const { data, error } = await dbGetOrcamentos(currentUser);
        if (!error && isMounted) {
          setOrcamentosCount(Array.isArray(data) ? data.length : 0);
        }
      } catch {
        // Ignore transient network errors on standby polling
      }
    };

    fetchOrcamentosCount();

    const intervalId = window.setInterval(fetchOrcamentosCount, 15000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchOrcamentosCount();
      }
    };
    window.addEventListener("focus", fetchOrcamentosCount);
    document.addEventListener("visibilitychange", handleVisibility);

    let realtimeChannel: any = null;
    try {
      const client = getSuperdb();
      if (client && typeof client.channel === "function") {
        realtimeChannel = client
          .channel(`standby-orcamentos-${currentUser.id || "tenant"}`)
          .on(
            "postgres_changes",
            { event: "*", schema: "public", table: "orcamentos" },
            () => {
              fetchOrcamentosCount();
            }
          )
          .subscribe();
      }
    } catch {
      // Fallback gracefully to polling
    }

    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", fetchOrcamentosCount);
      document.removeEventListener("visibilitychange", handleVisibility);
      try {
        const client = getSuperdb();
        if (realtimeChannel && client && typeof client.removeChannel === "function") {
          client.removeChannel(realtimeChannel);
        } else if (realtimeChannel && typeof realtimeChannel.unsubscribe === "function") {
          realtimeChannel.unsubscribe();
        }
      } catch {}
    };
  }, [tenantKey]);

  const resolvedModules = resolveCompanyModules({
    ...(companyProfile || {}),
    ...(enableGrafica !== undefined ? { enableGrafica, enable_grafica: enableGrafica } : {}),
    ...(enablePapelaria !== undefined ? { enablePapelaria, enable_papelaria: enablePapelaria } : {}),
    ...(enableCelular !== undefined ? { enableCelular, enable_celular: enableCelular } : {}),
  } as CompanyProfile);
  const isGraficaEnabled = resolvedModules.grafica;
  const isPapelariaEnabled = resolvedModules.papelaria;
  const isCelularEnabled = resolvedModules.celular;
  const activeModulesCount = resolvedModules.activeCount;

  const handleExitStandby = useCallback(
    (e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (isExiting) return;
      setIsExiting(true);
      if (resolvedModules.defaultSaleTab === "papelaria" && onStartPapelariaSale) {
        onStartPapelariaSale();
      } else if (resolvedModules.defaultSaleTab === "celular" && onStartCelularSale) {
        onStartCelularSale();
      } else {
        onStartNewSale();
      }

      setTimeout(() => {
        setIsExiting(false);
      }, 600);
    },
    [isExiting, onStartNewSale, onStartPapelariaSale, onStartCelularSale, resolvedModules.defaultSaleTab]
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTime(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  // Keyboard shortcut: Enter or Space to start new sale or open register
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (isCashRegisterOpen) {
          handleExitStandby();
        } else if (onOpenCashRegister) {
          onOpenCashRegister();
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleExitStandby, isCashRegisterOpen, onOpenCashRegister]);

  const hours = time.getHours().toString().padStart(2, "0");
  const minutes = time.getMinutes().toString().padStart(2, "0");
  const seconds = time.getSeconds().toString().padStart(2, "0");
  const formattedDate = formatDatePortuguese(time);

  const companyName = (companyProfile?.tradingName || "Sua Gráfica").trim();
  const nameParts = companyName.split(/\s+/);
  const firstWord = nameParts[0] || companyName;
  const restWords = nameParts.slice(1).join(" ");
  const logoUrl = (companyProfile as any)?.logo_url || companyProfile?.logo || null;

  // Daily Goal progress math (real SuperDB metrics)
  const safeGoal = Number((Math.max(0, Number(dailyGoalValue) || 0)).toFixed(2));
  const safeSold = Number((Math.max(0, Number(todaySalesTotal) || 0)).toFixed(2));
  const currentProfitForGoal = Number((todayNetProfit !== undefined ? (Number(todayNetProfit) || 0) : safeSold).toFixed(2));
  const rawPercent = safeGoal > 0 ? Math.max(0, Math.round((Math.max(0, currentProfitForGoal) / safeGoal) * 100)) : 0;
  const isGoalReached = safeGoal > 0 && currentProfitForGoal >= safeGoal;
  const exceededAmount = isGoalReached ? Number((currentProfitForGoal - safeGoal).toFixed(2)) : 0;
  const ringPercent = Math.min(100, Math.max(0, rawPercent));
  const ringRadius = 29;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - ringPercent / 100);

  const activeBgSrc = customBgUrl || standbyPrintshopBg;

  const dockItems: Array<{
    id: StandbyDockTarget;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: "inicio", label: "Início", icon: Home },
    { id: "sale", label: "Vendas", icon: ShoppingCart },
    { id: "orcamento", label: "Orçamentos", icon: ClipboardList, badge: orcamentosCount > 0 ? orcamentosCount : undefined },
    { id: "clientes", label: "Clientes", icon: Users },
    { id: "artQueue", label: "Fila de Artes", icon: Palette, badge: artQueueCount > 0 ? artQueueCount : undefined },
    { id: "entregas", label: "Entregas", icon: Truck, badge: todaysDeliveriesCount > 0 ? todaysDeliveriesCount : undefined },
    { id: "relatorios", label: "Relatórios", icon: BarChart3 },
    { id: "company", label: "Empresa", icon: Settings },
  ];

  const handleDockClick = (target: StandbyDockTarget) => {
    if (target === "inicio") return;
    if (onNavigateDock) {
      onNavigateDock(target);
      return;
    }
    if (target === "sale") handleExitStandby();
    if (target === "orcamento") onOpenOrcamentos?.();
    if (target === "entregas") onOpenDeliveries?.();
  };

  return (
    <div className="relative min-h-[100dvh] lg:min-h-[100dvh] w-full max-w-[100vw] bg-[#040814] text-slate-100 flex flex-col justify-between font-sans overflow-y-auto overflow-x-hidden select-none">
      {/* Hidden input for configurable custom background */}
      <input
        ref={bgInputRef}
        type="file"
        accept="image/*"
        onChange={handleSelectCustomBg}
        className="hidden"
        aria-label="Selecionar imagem de fundo personalizada"
      />

      {/* IMMERSIVE NEON PRINT-SHOP BACKGROUND */}
      <div className="fixed lg:absolute inset-0 pointer-events-none z-0">
        {!bgError ? (
          <img
            src={activeBgSrc}
            alt="Ambiente de gráfica moderno com iluminação neon"
            onError={() => setBgError(true)}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-center scale-[1.01]"
          />
        ) : (
          <div className="w-full h-full bg-[radial-gradient(ellipse_at_center,#0f1f42_0%,#050914_68%,#02040a_100%)]" />
        )}
        {/* Balanced atmospheric scrim for legibility while keeping side equipment & glowing pedestal vibrant */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#030712]/80 via-[#040917]/28 to-[#020611]/88" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_48%,rgba(6,182,212,0.12)_0%,transparent_70%)]" />
      </div>

      {/* TOP HEADER BAR */}
      <header className="relative z-20 w-full px-3 sm:px-5 lg:px-7 py-2.5 flex items-center justify-between gap-3 border-b border-cyan-400/30 bg-[#050b18]/75 backdrop-blur-xl shadow-[0_4px_24px_rgba(6,182,212,0.12)] shrink-0">
        {/* Top glowing hairline accent */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-cyan-400/60 via-fuchsia-500/45 to-cyan-400/60" />

        {/* Brand Identity */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-gradient-to-br from-cyan-500/20 via-slate-900/90 to-fuchsia-500/20 border border-cyan-400/35 flex items-center justify-center overflow-hidden shadow-[0_0_14px_rgba(34,211,238,0.28)] shrink-0">
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={companyName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <Layers className="h-5 w-5 text-cyan-300" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-sm sm:text-base md:text-lg font-black uppercase tracking-wide leading-tight truncate">
              <span className="text-white">{firstWord}</span>
              {restWords ? (
                <span className="text-cyan-300 drop-shadow-[0_0_10px_rgba(34,211,238,0.55)]">
                  {" "}
                  {restWords}
                </span>
              ) : null}
            </div>
            <span className="text-[10px] sm:text-[11px] text-slate-300/90 tracking-wide block leading-tight truncate">
              Painel do Atendimento • Standby
            </span>
          </div>
        </div>

        {/* Right Controls: Operator, Custom BG, Fullscreen, Logout */}
        <div className="flex items-center gap-2 shrink-0">
          {currentUser && (
            <div className="hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[#071326]/80 border border-cyan-400/40 shadow-[0_0_16px_rgba(6,182,212,0.18)] backdrop-blur-md">
              <div className="relative p-1.5 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                <UserCheck className="h-3.5 w-3.5" />
                <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-emerald-400 ring-2 ring-[#071326]" />
              </div>
              <div className="text-left leading-tight max-w-[170px]">
                <span className="text-[9px] text-slate-400 block font-medium">
                  Atendente
                </span>
                <span className="text-xs font-extrabold text-white uppercase tracking-tight block truncate">
                  {currentUser.name || currentUser.username}
                </span>
              </div>
            </div>
          )}

          {/* Configurable Background Image Button */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              bgInputRef.current?.click();
            }}
            className="p-2 md:p-2.5 rounded-xl bg-[#071326]/80 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200 border border-cyan-400/30 hover:border-cyan-300/60 transition-all cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            title="Personalizar imagem de fundo do Standby"
          >
            <ImagePlus className="h-4 w-4" />
          </button>

          {customBgUrl && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleResetCustomBg();
              }}
              className="p-2 md:p-2.5 rounded-xl bg-[#071326]/80 hover:bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/40 transition-all cursor-pointer shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
              title="Restaurar fundo padrão de gráfica"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            id="standby-fullscreen-button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFullscreen();
            }}
            className={`p-2 md:p-2.5 rounded-xl transition-all cursor-pointer border shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              isFullscreen
                ? "bg-cyan-500/25 text-cyan-200 border-cyan-300/60 shadow-[0_0_14px_rgba(34,211,238,0.35)]"
                : "bg-[#071326]/80 hover:bg-cyan-500/20 text-slate-300 hover:text-cyan-200 border-cyan-400/30 hover:border-cyan-300/60"
            }`}
            title={isFullscreen ? "Sair da Tela Cheia (Esc)" : "Ativar Tela Cheia"}
          >
            {isFullscreen ? (
              <Minimize className="h-4 w-4" />
            ) : (
              <Maximize className="h-4 w-4" />
            )}
          </button>

          {onLogout && (
            <button
              type="button"
              id="standby-logout-button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onLogout();
              }}
              className="p-2 md:p-2.5 rounded-xl bg-[#071326]/80 hover:bg-rose-500/25 text-cyan-300 hover:text-rose-300 border border-cyan-400/40 hover:border-rose-400/60 transition-all cursor-pointer shadow-[0_0_14px_rgba(6,182,212,0.2)] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
              title="Sair da Conta / Trocar Usuário"
            >
              <Power className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* MAIN STAGE: TOP WIDGETS + FLOATING LOGO + CTA + 4 STATUS CARDS */}
      <main className="relative z-10 flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3 md:pt-4 pb-2.5 md:pb-3 flex flex-col justify-between gap-2.5 min-h-0">
        {/* ROW 1: 3 TOP GLASSMORPHIC WIDGETS */}
        <section
          aria-label="Indicadores em tempo real"
          className="grid grid-cols-1 md:grid-cols-12 items-stretch md:items-center gap-2.5 lg:gap-4 w-full shrink-0"
        >
          {/* LEFT WIDGET: REAL-TIME WEATHER */}
          <motion.div
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35 }}
            className="md:col-span-4 lg:col-span-3 order-2 md:order-1 relative rounded-2xl p-[1.5px] bg-gradient-to-r from-fuchsia-500/70 via-cyan-400/80 to-sky-400/75 shadow-[0_0_24px_rgba(56,189,248,0.22)]"
          >
            <div className="relative h-full rounded-[15px] bg-[#060f22]/78 backdrop-blur-xl px-4 py-2.5 md:py-3 flex items-center gap-3.5">
              {renderWeatherIcon(weather?.code ?? 3, weather?.isDay ?? true)}

              <div className="min-w-0 flex-1 text-left">
                <div className="text-2xl md:text-3xl font-black text-white leading-none tabular-nums tracking-tight">
                  {weather ? `${weather.temperature}°C` : "--°C"}
                </div>
                <div className="text-[11px] md:text-xs font-semibold text-slate-200 truncate mt-1">
                  {weather?.cityLabel || displayCityFallback}
                </div>
                <div className="text-[10px] md:text-[11px] text-cyan-200/85 truncate">
                  {weather?.condition || (isWeatherLoading ? "Atualizando..." : "Sem conexão")}
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fetchWeather();
                }}
                disabled={isWeatherLoading}
                className="self-start p-1.5 rounded-lg text-slate-300 hover:text-cyan-300 hover:bg-cyan-500/15 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title="Atualizar clima agora"
                aria-label="Atualizar clima"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isWeatherLoading ? "animate-spin text-cyan-300" : ""}`}
                />
              </button>
            </div>
          </motion.div>

          {/* CENTER WIDGET: DIGITAL NEON CLOCK (HEX-INSPIRED) */}
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.05 }}
            className="md:col-span-4 lg:col-span-6 order-1 md:order-2 flex justify-center"
          >
            <div className="relative w-full max-w-[440px]">
              {/* Outer ambient neon aura */}
              <div className="pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-r from-cyan-400/50 via-blue-500/40 to-cyan-400/50 blur-md opacity-75" />
              <div className="relative rounded-2xl p-[1.5px] bg-gradient-to-r from-cyan-300 via-sky-400 to-cyan-300 shadow-[0_0_28px_rgba(34,211,238,0.38)]">
                <div className="relative rounded-[15px] bg-[#040c1d]/86 backdrop-blur-xl px-5 sm:px-7 py-2.5 md:py-3 flex flex-col items-center justify-center text-center">
                  {/* Side chamfer accent brackets */}
                  <span
                    aria-hidden="true"
                    className="hidden sm:block pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 w-1.5 h-8 rounded-full bg-cyan-400/70 shadow-[0_0_10px_rgba(34,211,238,0.9)]"
                  />
                  <span
                    aria-hidden="true"
                    className="hidden sm:block pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 w-1.5 h-8 rounded-full bg-cyan-400/70 shadow-[0_0_10px_rgba(34,211,238,0.9)]"
                  />

                  <div className="flex items-baseline justify-center gap-1.5 sm:gap-2.5 font-mono font-black tabular-nums leading-none tracking-tight">
                    <span className="text-3xl sm:text-4xl lg:text-[42px] text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.45)]">
                      {hours}
                    </span>
                    <span className="text-2xl sm:text-3xl lg:text-4xl text-cyan-300/90">
                      :
                    </span>
                    <span className="text-3xl sm:text-4xl lg:text-[42px] text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.45)]">
                      {minutes}
                    </span>
                    <span className="text-2xl sm:text-3xl lg:text-4xl text-cyan-300/90">
                      :
                    </span>
                    <span className="text-3xl sm:text-4xl lg:text-[42px] text-cyan-300 drop-shadow-[0_0_16px_rgba(34,211,238,0.85)]">
                      {seconds}
                    </span>
                  </div>

                  <div className="mt-2 pt-1.5 border-t border-cyan-400/20 w-full flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold text-slate-200">
                    <Calendar className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
                    <span className="truncate">{formattedDate}</span>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>

          {/* RIGHT WIDGET: META DO DIA (REAL SUPERDB DATA) */}
          <motion.div
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.35, delay: 0.08 }}
            className={`md:col-span-4 lg:col-span-3 order-3 relative rounded-2xl p-[1.5px] bg-gradient-to-r ${
              isGoalReached
                ? "from-emerald-400/85 via-lime-300/80 to-amber-300/85 shadow-[0_0_26px_rgba(52,211,153,0.35)]"
                : "from-fuchsia-500/75 via-purple-400/75 to-cyan-400/75 shadow-[0_0_24px_rgba(192,38,211,0.24)]"
            }`}
          >
            <button
              type="button"
              onClick={() => onOpenGoalsModal?.()}
              className={`relative w-full h-full rounded-[15px] bg-[#060f22]/78 backdrop-blur-xl px-3.5 py-2.5 md:py-3 flex items-center justify-between gap-2.5 text-left transition-colors ${
                onOpenGoalsModal
                  ? "cursor-pointer hover:bg-[#0a1834]/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
                  : ""
              }`}
              title="Ver acompanhamento de metas"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <Target className={`h-4 w-4 shrink-0 ${
                    isGoalReached
                      ? "text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                      : "text-fuchsia-400 drop-shadow-[0_0_8px_rgba(232,121,249,0.75)]"
                  }`} />
                  <span className={`text-[11px] font-bold truncate ${isGoalReached ? "text-emerald-300" : "text-slate-200"}`}>
                    Meta do Dia
                  </span>
                </div>
                <div className="text-lg lg:text-xl font-black text-white tabular-nums tracking-tight leading-tight mt-0.5 truncate">
                  {hideMetaValues
                    ? "R$ •••••"
                    : safeGoal > 0
                    ? formatBRL(safeGoal)
                    : "Não definida"}
                </div>
                {isGoalReached && !hideMetaValues && (
                  <div className="mt-0.5 text-[10px] lg:text-[11px] font-extrabold text-emerald-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.6)] truncate tabular-nums">
                    🔥 +{formatBRL(exceededAmount)} além da meta!
                  </div>
                )}
                <div className={`flex items-center gap-1 mt-1 text-[10px] lg:text-[11px] font-bold truncate ${
                  todayNetProfit !== undefined && currentProfitForGoal < 0 ? "text-rose-400" : "text-emerald-400"
                }`}>
                  <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${
                    todayNetProfit !== undefined && currentProfitForGoal < 0 ? "text-rose-400" : "text-emerald-400"
                  }`} />
                  <span className="tabular-nums truncate">
                    {hideMetaValues
                      ? "•••• hoje"
                      : todayNetProfit !== undefined
                      ? `${formatBRL(currentProfitForGoal)} lucro hoje`
                      : `${formatBRL(safeSold)} em vendas`}
                  </span>
                </div>
              </div>

              {/* Circular Progress Ring */}
              <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
                <svg className="w-16 h-16 -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(15, 23, 42, 0.9)"
                    strokeWidth="6.5"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke="rgba(16, 185, 129, 0.22)"
                    strokeWidth="6.5"
                  />
                  <circle
                    cx="36"
                    cy="36"
                    r={ringRadius}
                    fill="none"
                    stroke={isGoalReached ? "url(#standbyGoalReachedGradient)" : "url(#standbyGoalGradient)"}
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={hideMetaValues ? ringCircumference : ringOffset}
                    className="transition-all duration-700 ease-out"
                  />
                  <defs>
                    <linearGradient id="standbyGoalGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="100%" stopColor="#22d3ee" />
                    </linearGradient>
                    <linearGradient id="standbyGoalReachedGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#34d399" />
                      <stop offset="50%" stopColor="#bef264" />
                      <stop offset="100%" stopColor="#fbbf24" />
                    </linearGradient>
                  </defs>
                </svg>
                <span className={`absolute inset-0 flex items-center justify-center text-xs font-black tabular-nums ${
                  isGoalReached
                    ? "text-amber-300 drop-shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                    : "text-white drop-shadow-[0_0_8px_rgba(52,211,153,0.5)]"
                }`}>
                  {hideMetaValues ? "••%" : `${rawPercent}%`}
                </span>
              </div>
            </button>
          </motion.div>
        </section>

        {/* ROW 2: FLOATING COMPANY LOGO OVER THE LUMINOUS PEDESTAL (NO DARK BOX) */}
        <section className="relative flex-1 min-h-[240px] flex flex-col items-center justify-center py-1">
          {showKiteScene && <StandbyKiteScene logoRef={logoVisualRef} />}
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1 }}
            className="relative z-10 flex flex-col items-center justify-center text-center"
          >
            {/* Subtle luminous halo behind logo to guarantee pop without a dark box */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[340px] sm:w-[480px] h-[220px] sm:h-[300px] rounded-full bg-cyan-400/20 blur-[64px]"
            />

            <div
              ref={logoVisualRef}
              className="relative z-10 inline-flex flex-col items-center justify-center"
            >
              {logoUrl ? (
                <motion.img
                  src={logoUrl}
                  alt={companyName}
                  referrerPolicy="no-referrer"
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 4.6, repeat: Infinity, ease: "easeInOut" }}
                  className="relative z-10 h-64 md:h-72 lg:h-80 w-auto max-w-[min(92vw,520px)] object-contain drop-shadow-[0_18px_42px_rgba(0,0,0,0.88)]"
                />
              ) : (
                <motion.div
                  animate={{ y: [0, -6, 0] }}
                  transition={{ duration: 4.6, repeat: Infinity, ease: "easeInOut" }}
                  className="relative z-10 flex flex-col items-center gap-3.5"
                >
                  <div className="w-32 h-32 sm:w-40 sm:h-40 rounded-3xl bg-gradient-to-br from-cyan-500/25 via-slate-900/50 to-fuchsia-500/25 border border-cyan-300/45 backdrop-blur-md flex items-center justify-center shadow-[0_0_40px_rgba(34,211,238,0.4)]">
                    <Building2 className="h-16 w-16 sm:h-20 sm:w-20 text-cyan-200" />
                  </div>
                  <h1 className="text-3xl sm:text-5xl md:text-6xl font-black uppercase tracking-tight drop-shadow-[0_6px_24px_rgba(0,0,0,0.85)]">
                    <span className="text-white">{firstWord}</span>
                    {restWords ? (
                      <span className="text-cyan-300 drop-shadow-[0_0_20px_rgba(34,211,238,0.65)]">
                        {" "}
                        {restWords}
                      </span>
                    ) : null}
                  </h1>
                </motion.div>
              )}
            </div>

            {/* Luminous horizontal reflection ring anchoring logo above the pedestal */}
            <div
              aria-hidden="true"
              className="pointer-events-none -mt-1 w-72 sm:w-96 md:w-[460px] h-3 rounded-full bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent blur-[6px]"
            />
          </motion.div>
        </section>

        {/* ROW 3: SIDE-BY-SIDE PRIMARY CTAs ALIGNED TO THE 4 STATUS CARDS */}
        <section className={`relative z-10 w-full mx-auto flex flex-col items-stretch gap-3 shrink-0 pb-1 ${
          activeModulesCount >= 3 ? "max-w-[1060px]" : "max-w-[920px]"
        }`}>
          {/* Primary CTA Buttons Row */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.14 }}
            className={
              activeModulesCount >= 3
                ? "grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 w-full"
                : activeModulesCount === 2
                  ? "grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5 w-full"
                  : "w-full max-w-[540px] mx-auto"
            }
          >
            {/* CTA 1: GRÁFICA / INICIAR NOVA VENDA */}
            {isGraficaEnabled && (
              <button
                type="button"
                id="exit-standby-button"
                data-testid="exit-standby-button"
                disabled={isExiting}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (isExiting) return;
                  setIsExiting(true);
                  onStartNewSale();
                  setTimeout(() => setIsExiting(false), 600);
                }}
                aria-label="Sair do Standby e Iniciar Nova Venda Gráfica"
                className="group relative w-full rounded-full p-[2px] bg-gradient-to-r from-emerald-300 via-lime-200 to-emerald-400 shadow-[0_0_32px_rgba(16,185,129,0.7),0_8px_24px_rgba(0,0,0,0.55)] hover:shadow-[0_0_44px_rgba(52,211,153,0.92),0_10px_28px_rgba(0,0,0,0.6)] hover:scale-[1.015] active:scale-[0.985] transition-all cursor-pointer disabled:opacity-75 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <div className={`w-full h-full rounded-full bg-gradient-to-b from-emerald-400 via-emerald-500 to-green-600 group-hover:from-emerald-300 group-hover:via-emerald-400 group-hover:to-green-500 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 transition-all ${
                  activeModulesCount > 1 ? "px-4 sm:px-5" : "px-6 sm:px-8 gap-4"
                }`}>
                  {activeModulesCount > 1 ? (
                    <Printer className="h-5 w-5 sm:h-6 sm:w-6 text-white shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] group-hover:scale-110 transition-transform" />
                  ) : (
                    <ShoppingCart className="h-6 w-6 sm:h-7 sm:w-7 text-white shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] group-hover:scale-110 transition-transform" />
                  )}
                  <div className="text-center flex-1 min-w-0">
                    <span className={`font-black uppercase tracking-wider text-white block leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] truncate ${
                      activeModulesCount >= 3
                        ? "text-xs sm:text-sm lg:text-base"
                        : activeModulesCount === 2
                          ? "text-sm sm:text-base lg:text-lg"
                          : "text-base sm:text-xl"
                    }`}>
                      {activeModulesCount > 1 ? "VENDA GRÁFICA" : "INICIAR NOVA VENDA"}
                    </span>
                    <span className={`font-bold uppercase tracking-widest text-emerald-50/95 block mt-1 truncate ${
                      activeModulesCount > 1 ? "text-[9px] sm:text-[10px]" : "text-[10px] sm:text-[11px]"
                    }`}>
                      {activeModulesCount > 1 ? "MEDIDAS M² & PRODUÇÃO" : "CLIQUE AQUI OU PRESSIONE ENTER"}
                    </span>
                  </div>
                  <ChevronsRight className="h-5 w-5 sm:h-6 sm:w-6 text-white/95 shrink-0 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            )}

            {/* CTA 2: VENDA PAPELARIA */}
            {isPapelariaEnabled && (
              <button
                type="button"
                id="standby-papelaria-button"
                data-testid="standby-papelaria-button"
                disabled={isExiting}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onStartPapelariaSale) {
                    onStartPapelariaSale();
                  } else {
                    handleExitStandby(e);
                  }
                }}
                aria-label="Abrir Venda Papelaria (PDV Rápido)"
                className="group relative w-full rounded-full p-[2px] bg-gradient-to-r from-cyan-300 via-sky-300 to-blue-400 shadow-[0_0_32px_rgba(34,211,238,0.58),0_8px_24px_rgba(0,0,0,0.55)] hover:shadow-[0_0_44px_rgba(34,211,238,0.88),0_10px_28px_rgba(0,0,0,0.6)] hover:scale-[1.015] active:scale-[0.985] transition-all cursor-pointer disabled:opacity-75 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
              >
                <div className={`w-full h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-600 to-indigo-600 group-hover:from-cyan-400 group-hover:via-sky-500 group-hover:to-indigo-500 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 transition-all ${
                  activeModulesCount > 1 ? "px-4 sm:px-5" : "px-6 sm:px-8 gap-4"
                }`}>
                  <Pencil className="h-5 w-5 sm:h-6 sm:w-6 text-white shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] group-hover:scale-110 transition-transform" />
                  <div className="text-center flex-1 min-w-0">
                    <span className={`font-black uppercase tracking-wider text-white block leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] truncate ${
                      activeModulesCount >= 3
                        ? "text-xs sm:text-sm lg:text-base"
                        : activeModulesCount === 2
                          ? "text-sm sm:text-base lg:text-lg"
                          : "text-base sm:text-xl"
                    }`}>
                      VENDA PAPELARIA
                    </span>
                    <span className={`font-bold uppercase tracking-widest text-cyan-50/95 block mt-1 truncate ${
                      activeModulesCount > 1 ? "text-[9px] sm:text-[10px]" : "text-[10px] sm:text-[11px]"
                    }`}>
                      {activeModulesCount > 1 ? "PDV RÁPIDO • BALCÃO & TROCO" : "CLIQUE OU ENTER P/ PDV BALCÃO"}
                    </span>
                  </div>
                  <ChevronsRight className="h-5 w-5 sm:h-6 sm:w-6 text-white/95 shrink-0 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            )}

            {/* CTA 3: ASSISTÊNCIA CELULAR */}
            {isCelularEnabled && (
              <button
                type="button"
                id="standby-celular-button"
                data-testid="standby-celular-button"
                disabled={isExiting}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onStartCelularSale) {
                    onStartCelularSale();
                  } else {
                    handleExitStandby(e);
                  }
                }}
                aria-label="Abrir Assistência Técnica & Celular (Ordem de Serviço)"
                className="group relative w-full rounded-full p-[2px] bg-gradient-to-r from-violet-300 via-fuchsia-400 to-pink-400 shadow-[0_0_32px_rgba(139,92,246,0.58),0_8px_24px_rgba(0,0,0,0.55)] hover:shadow-[0_0_44px_rgba(168,85,247,0.88),0_10px_28px_rgba(0,0,0,0.6)] hover:scale-[1.015] active:scale-[0.985] transition-all cursor-pointer disabled:opacity-75 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
              >
                <div className={`w-full h-full rounded-full bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-600 group-hover:from-violet-500 group-hover:via-purple-500 group-hover:to-fuchsia-500 py-3 sm:py-3.5 flex items-center justify-between gap-2.5 transition-all ${
                  activeModulesCount > 1 ? "px-4 sm:px-5" : "px-6 sm:px-8 gap-4"
                }`}>
                  <Smartphone className="h-5 w-5 sm:h-6 sm:w-6 text-white shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] group-hover:scale-110 transition-transform" />
                  <div className="text-center flex-1 min-w-0">
                    <span className={`font-black uppercase tracking-wider text-white block leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] truncate ${
                      activeModulesCount >= 3
                        ? "text-xs sm:text-sm lg:text-base"
                        : activeModulesCount === 2
                          ? "text-sm sm:text-base lg:text-lg"
                          : "text-base sm:text-xl"
                    }`}>
                      ASSISTÊNCIA CELULAR
                    </span>
                    <span className={`font-bold uppercase tracking-widest text-violet-50/95 block mt-1 truncate ${
                      activeModulesCount > 1 ? "text-[9px] sm:text-[10px]" : "text-[10px] sm:text-[11px]"
                    }`}>
                      {activeModulesCount > 1 ? "ORDEM DE SERVIÇO & PEÇAS" : "CLIQUE OU ENTER P/ ABRIR O.S."}
                    </span>
                  </div>
                  <ChevronsRight className="h-5 w-5 sm:h-6 sm:w-6 text-white/95 shrink-0 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            )}
          </motion.div>

          {/* 4 Neon Status Cards */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.18 }}
            className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 w-full"
          >
            {/* 1. CAIXA */}
            <button
              type="button"
              onClick={() => {
                if (!isCashRegisterOpen) {
                  onOpenCashRegister?.();
                } else {
                  onOpenCashRegister?.();
                }
              }}
              className={`group rounded-2xl p-[1.5px] transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 ${
                isCashRegisterOpen
                  ? "bg-gradient-to-r from-cyan-400/80 via-sky-400/70 to-emerald-400/80 shadow-[0_0_20px_rgba(34,211,238,0.24)] hover:shadow-[0_0_26px_rgba(52,211,153,0.4)] focus-visible:ring-emerald-400"
                  : "bg-gradient-to-r from-rose-500/90 via-pink-500/80 to-rose-400/90 shadow-[0_0_22px_rgba(244,63,94,0.35)] focus-visible:ring-rose-400"
              }`}
              title={isCashRegisterOpen ? "Caixa Aberto — Clique para gerenciar" : "Caixa Fechado — Clique para abrir"}
            >
              <div className="h-full rounded-[15px] bg-[#060f23]/84 group-hover:bg-[#0a1834]/90 backdrop-blur-xl px-3.5 sm:px-4 py-2.5 flex items-center gap-3 transition-colors">
                <div
                  className={`p-2 rounded-xl border shrink-0 ${
                    isCashRegisterOpen
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/35"
                      : "bg-rose-500/20 text-rose-300 border-rose-400/45"
                  }`}
                >
                  <Wallet className="h-5 w-5" />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block leading-none">
                    CAIXA
                  </span>
                  <span
                    className={`text-sm sm:text-base font-black uppercase tracking-tight block truncate mt-1 ${
                      isCashRegisterOpen ? "text-emerald-400" : "text-rose-400"
                    }`}
                  >
                    {isCashRegisterOpen ? "ABERTO" : "FECHADO"}
                  </span>
                </div>
              </div>
            </button>

            {/* 2. PENDENTES */}
            <button
              type="button"
              onClick={() => onOpenPendingSales?.()}
              className="group rounded-2xl p-[1.5px] bg-gradient-to-r from-sky-400/80 via-cyan-400/80 to-blue-500/80 shadow-[0_0_20px_rgba(56,189,248,0.24)] hover:shadow-[0_0_26px_rgba(56,189,248,0.45)] transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              title="Ver pedidos pendentes de retirada / baixa"
            >
              <div className="h-full rounded-[15px] bg-[#060f23]/84 group-hover:bg-[#0a1834]/90 backdrop-blur-xl px-3.5 sm:px-4 py-2.5 flex items-center gap-3 transition-colors">
                <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-300 border border-cyan-400/35 shrink-0">
                  <Clock className="h-5 w-5" />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block leading-none">
                    PENDENTES
                  </span>
                  <span className="text-base sm:text-lg font-black text-white tabular-nums block leading-tight mt-0.5">
                    {pendingSalesCount}
                  </span>
                </div>
              </div>
            </button>

            {/* 3. ENTREGAS */}
            <button
              type="button"
              onClick={() => onOpenDeliveries?.()}
              className="group rounded-2xl p-[1.5px] bg-gradient-to-r from-fuchsia-500/80 via-purple-400/80 to-cyan-400/80 shadow-[0_0_20px_rgba(217,70,239,0.24)] hover:shadow-[0_0_26px_rgba(217,70,239,0.45)] transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400"
              title="Ver entregas agendadas para hoje"
            >
              <div className="h-full rounded-[15px] bg-[#060f23]/84 group-hover:bg-[#0a1834]/90 backdrop-blur-xl px-3.5 sm:px-4 py-2.5 flex items-center gap-3 transition-colors">
                <div className="p-2 rounded-xl bg-fuchsia-500/15 text-fuchsia-300 border border-fuchsia-400/35 shrink-0">
                  <Truck className="h-5 w-5" />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block leading-none">
                    ENTREGAS
                  </span>
                  <span className="text-base sm:text-lg font-black text-white tabular-nums block leading-tight mt-0.5">
                    {todaysDeliveriesCount}
                  </span>
                </div>
              </div>
            </button>

            {/* 4. ORÇAMENTOS */}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onOpenOrcamentos?.();
              }}
              className="group rounded-2xl p-[1.5px] bg-gradient-to-r from-amber-400/85 via-orange-400/75 to-cyan-400/80 shadow-[0_0_20px_rgba(251,191,36,0.26)] hover:shadow-[0_0_26px_rgba(251,191,36,0.48)] transition-all cursor-pointer active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
              title="Abrir Orçamentos Guardados"
            >
              <div className="h-full rounded-[15px] bg-[#060f23]/84 group-hover:bg-[#0a1834]/90 backdrop-blur-xl px-3.5 sm:px-4 py-2.5 flex items-center gap-3 transition-colors">
                <div className="p-2 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-400/40 shrink-0">
                  <ClipboardList className="h-5 w-5" />
                </div>
                <div className="text-left min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300 block leading-none truncate">
                    ORÇAMENTOS
                  </span>
                  <span className="text-base sm:text-lg font-black text-amber-300 tabular-nums block leading-tight mt-0.5">
                    {orcamentosCount}
                  </span>
                </div>
              </div>
            </button>
          </motion.div>
        </section>
      </main>

      {/* BOTTOM NAVIGATION DOCK */}
      <nav
        aria-label="Atalhos rápidos do sistema"
        className="relative z-20 w-full px-2 sm:px-4 lg:px-6 pb-2 pt-1 shrink-0"
      >
        <div className="relative max-w-[1440px] mx-auto rounded-2xl border border-cyan-400/40 bg-[#040a18]/82 backdrop-blur-xl shadow-[0_-6px_30px_rgba(6,182,212,0.18)] px-2 py-1.5">
          {/* Top edge glow */}
          <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-cyan-300/80 to-transparent" />

          <div className="grid grid-cols-4 md:grid-cols-8 gap-1 sm:gap-1.5">
            {dockItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === "inicio";
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleDockClick(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-1 py-2 px-1.5 rounded-xl text-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    isActive
                      ? "bg-gradient-to-b from-cyan-400/25 via-sky-500/20 to-cyan-500/35 text-white border border-cyan-300/80 shadow-[0_0_20px_rgba(34,211,238,0.45),inset_0_0_12px_rgba(34,211,238,0.22)]"
                      : "text-slate-300 hover:text-white border border-transparent hover:border-cyan-400/35 hover:bg-cyan-500/12 active:scale-95"
                  }`}
                >
                  <div className="relative">
                    <Icon
                      className={`h-5 w-5 transition-transform ${
                        isActive ? "text-cyan-100 drop-shadow-[0_0_8px_rgba(34,211,238,0.85)]" : "text-slate-200"
                      }`}
                    />
                    {typeof item.badge === "number" && item.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-cyan-400 text-[#03101f] text-[9px] font-black tabular-nums flex items-center justify-center shadow-[0_0_8px_rgba(34,211,238,0.8)]">
                        {item.badge > 99 ? "99+" : item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] sm:text-[11px] font-bold leading-none whitespace-nowrap truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>
    </div>
  );
}
