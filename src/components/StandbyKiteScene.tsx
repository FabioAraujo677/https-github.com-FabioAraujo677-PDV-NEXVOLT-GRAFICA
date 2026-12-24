import React, { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { isPerfLiteDevice } from "../utils/perfMode";

interface StandbyKiteSceneProps {
  /** Referência ao elemento visual do logotipo central para garantir que pipas e linhas nunca cruzem o rosto ou texto */
  logoRef: React.RefObject<HTMLElement | null>;
}

interface NeonPalette {
  primaryColor: string;
  glowColor: string;
  accentColor: string;
}

const NEON_PALETTES: NeonPalette[] = [
  {
    primaryColor: "#22d3ee", // Neon ciano
    glowColor: "rgba(34, 211, 238, 0.34)",
    accentColor: "#a5f3fc",
  },
  {
    primaryColor: "#fb923c", // Neon laranja
    glowColor: "rgba(249, 115, 22, 0.35)",
    accentColor: "#fed7aa",
  },
  {
    primaryColor: "#fde047", // Neon amarelo
    glowColor: "rgba(250, 204, 21, 0.32)",
    accentColor: "#fef08a",
  },
];

interface KiteConfig {
  id: number;
  side: "left" | "right";
  /** Fração dentro do corredor lateral (0 = perto do logo, 1 = perto da borda externa) */
  corridorXRatio: number;
  /** Fração vertical do topo até a base do canvas */
  altitudeRatio: number;
  paletteIndex: number;
  sizeFactor: number;
  phase: number;
  floatSpeed: number;
  tailLengthFactor: number;
  isChallenger?: boolean;
}

type KiteFlightMode = "cruise" | "cut_reeling" | "relaunch";

interface KiteRuntime {
  cfg: KiteConfig;
  palette: NeonPalette;
  mode: KiteFlightMode;
  /** Posição atual suavizada na tela */
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  tilt: number;
  initialized: boolean;
  /** Temporizador e progresso de "desbicar" (mergulho e subida ágil) */
  diveCooldown: number;
  diveProgress: number; // -1 = inativo, 0..1 = executando desbicada
  diveDir: 1 | -1;
  /** Estado de recolhimento da linha vazia e lançamento de nova pipa */
  reelProgress: number; // 0..1
  relaunchProgress: number; // 0..1
  cutPointX: number;
  cutPointY: number;
}

interface CutDriftingKite {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: number;
  spinSpeed: number;
  size: number;
  palette: NeonPalette;
  side: "left" | "right";
  phase: number;
  tailLengthFactor: number;
  age: number;
  maxAge: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

interface RunnerState {
  id: string;
  side: "left" | "right" | "bottom";
  /** Posição normalizada dentro da zona permitida [0..1] */
  t: number;
  dir: 1 | -1;
  speed: number;
  stridePhase: number;
  scale: number;
  accentColor: string;
  kiteIndex: number | null;
  isChallenger?: boolean;
  /** Fase de puxão rápido de braço ao desbicar / tirar relo */
  tugIntensity: number;
  tugPhase: number;
  reeling: boolean;
}

type ReloPhase = "cooldown" | "approach" | "clash" | "aftermath";

interface ReloDuelState {
  phase: ReloPhase;
  timer: number;
  side: "left" | "right";
  winnerIdx: number;
  loserIdx: number;
  sparkX: number;
  sparkY: number;
  hasCrossed: boolean;
  sparkCooldown: number;
}

interface ExclusionZone {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  bottom: number;
  left: number;
  right: number;
}

const INITIAL_KITES: KiteConfig[] = [
  {
    id: 0,
    side: "left",
    corridorXRatio: 0.42,
    altitudeRatio: 0.22,
    paletteIndex: 0, // Neon ciano
    sizeFactor: 1.0,
    phase: 0.2,
    floatSpeed: 1.15,
    tailLengthFactor: 1.0,
  },
  {
    id: 1,
    side: "left",
    corridorXRatio: 0.78,
    altitudeRatio: 0.39,
    paletteIndex: 2, // Neon amarelo
    sizeFactor: 0.84,
    phase: 2.1,
    floatSpeed: 1.32,
    tailLengthFactor: 0.88,
    isChallenger: true,
  },
  {
    id: 2,
    side: "right",
    corridorXRatio: 0.42,
    altitudeRatio: 0.21,
    paletteIndex: 1, // Neon laranja
    sizeFactor: 1.02,
    phase: 1.35,
    floatSpeed: 1.08,
    tailLengthFactor: 1.05,
  },
  {
    id: 3,
    side: "right",
    corridorXRatio: 0.79,
    altitudeRatio: 0.38,
    paletteIndex: 2, // Neon amarelo
    sizeFactor: 0.84,
    phase: 3.4,
    floatSpeed: 1.26,
    tailLengthFactor: 0.88,
    isChallenger: true,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Calcula interseção exata entre dois segmentos 2D (p1->p2 e p3->p4) */
function segmentIntersection(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number
): { x: number; y: number } | null {
  const denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  if (Math.abs(denom) < 1e-4) return null;

  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / denom;
  const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / denom;

  if (t >= 0.05 && t <= 0.95 && u >= 0.05 && u <= 0.95) {
    return {
      x: x1 + t * (x2 - x1),
      y: y1 + t * (y2 - y1),
    };
  }
  return null;
}

/** Avalia ponto na curva quadrática de Bézier para encontrar interseção precisa com a curva da linha */
function evalQuad(
  p0x: number,
  p0y: number,
  cx: number,
  cy: number,
  p1x: number,
  p1y: number,
  t: number
): { x: number; y: number } {
  const mt = 1 - t;
  return {
    x: mt * mt * p0x + 2 * mt * t * cx + t * t * p1x,
    y: mt * mt * p0y + 2 * mt * t * cy + t * t * p1y,
  };
}

function findCurveIntersection(
  a: { x1: number; y1: number; cx: number; cy: number; x2: number; y2: number },
  b: { x1: number; y1: number; cx: number; cy: number; x2: number; y2: number }
): { x: number; y: number } | null {
  const steps = 6;
  for (let i = 0; i < steps; i++) {
    const a0 = evalQuad(a.x1, a.y1, a.cx, a.cy, a.x2, a.y2, i / steps);
    const a1 = evalQuad(a.x1, a.y1, a.cx, a.cy, a.x2, a.y2, (i + 1) / steps);
    for (let j = 0; j < steps; j++) {
      const b0 = evalQuad(b.x1, b.y1, b.cx, b.cy, b.x2, b.y2, j / steps);
      const b1 = evalQuad(b.x1, b.y1, b.cx, b.cy, b.x2, b.y2, (j + 1) / steps);
      const hit = segmentIntersection(a0.x, a0.y, a1.x, a1.y, b0.x, b0.y, b1.x, b1.y);
      if (hit) return hit;
    }
  }
  return null;
}

function drawNeonLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
  x2: number,
  y2: number,
  color: string,
  glowColor: string,
  width: number,
  alpha = 0.82
) {
  ctx.save();
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.strokeStyle = glowColor;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width * 3.1;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.stroke();

  ctx.restore();
}

function drawKite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tilt: number,
  time: number,
  palette: NeonPalette,
  side: "left" | "right",
  phase: number,
  tailLengthFactor: number,
  vx = 0,
  vy = 0,
  opacity = 1
) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.rotate(tilt);

  const topH = size * 0.82;
  const bottomH = size * 1.18;
  const halfW = size * 0.76;

  // Halo suave em volta da pipa
  ctx.beginPath();
  ctx.moveTo(0, -topH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, bottomH);
  ctx.lineTo(-halfW, 0);
  ctx.closePath();
  ctx.fillStyle = palette.glowColor;
  ctx.fill();

  // Corpo translúcido estilizado da pipa (losango clássico)
  const grad = ctx.createLinearGradient(-halfW, -topH, halfW, bottomH);
  grad.addColorStop(0, palette.accentColor);
  grad.addColorStop(0.45, palette.primaryColor);
  grad.addColorStop(1, "rgba(15, 23, 42, 0.55)");

  ctx.beginPath();
  ctx.moveTo(0, -topH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, bottomH);
  ctx.lineTo(-halfW, 0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.globalAlpha = 0.92 * opacity;
  ctx.fill();

  // Contorno neon
  ctx.globalAlpha = opacity;
  ctx.lineWidth = Math.max(1.2, size * 0.09);
  ctx.strokeStyle = palette.accentColor;
  ctx.stroke();

  // Varetas internas da pipa (cruz)
  ctx.beginPath();
  ctx.moveTo(0, -topH);
  ctx.lineTo(0, bottomH);
  ctx.moveTo(-halfW, 0);
  ctx.lineTo(halfW, 0);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = Math.max(0.8, size * 0.055);
  ctx.stroke();

  // Fitinhas laterais tremulando nas pontas
  const speedAmp = 1 + clamp(Math.hypot(vx, vy) / 160, 0, 1.4);
  const flutterL = Math.sin(time * 5.6 * speedAmp + phase) * size * 0.16;
  const flutterR = Math.cos(time * 5.2 * speedAmp + phase) * size * 0.16;
  ctx.beginPath();
  ctx.moveTo(-halfW, 0);
  ctx.quadraticCurveTo(
    -halfW - size * 0.18,
    size * 0.18 + flutterL,
    -halfW - size * 0.34,
    size * 0.34 - flutterL
  );
  ctx.moveTo(halfW, 0);
  ctx.quadraticCurveTo(
    halfW + size * 0.18,
    size * 0.18 + flutterR,
    halfW + size * 0.34,
    size * 0.34 - flutterR
  );
  ctx.strokeStyle = palette.primaryColor;
  ctx.globalAlpha = 0.78 * opacity;
  ctx.lineWidth = Math.max(1, size * 0.06);
  ctx.stroke();

  ctx.restore();

  // Rabiola dinâmica que acompanha tanto o vento quanto o mergulho ("desbicar") e rodopio
  const tailStartX = x - Math.sin(tilt) * bottomH;
  const tailStartY = y + Math.cos(tilt) * bottomH;
  const windDir = side === "left" ? -1 : 1;
  const segCount = 7;
  const totalTailLen = size * 3.1 * tailLengthFactor;
  const segLen = totalTailLen / segCount;

  // Vetor de arrasto oposto à velocidade da pipa (faz a rabiola chicotear no mergulho!)
  const dragX = clamp(-vx * 0.055, -size * 1.4, size * 1.4);
  const dragY = clamp(-vy * 0.055, -size * 1.25, size * 0.9);

  const pts: Array<{ x: number; y: number }> = [{ x: tailStartX, y: tailStartY }];
  for (let i = 1; i <= segCount; i++) {
    const progress = i / segCount;
    const wave =
      Math.sin(time * (4.0 + speedAmp * 1.1) + phase - i * 0.85) *
      (size * 0.24 * (0.4 + progress));
    const swayX =
      windDir * progress * size * 0.55 +
      dragX * progress * 1.15 +
      Math.cos(time * 2.8 + phase - i * 0.7) * (size * 0.14 * progress);
    const tailY =
      tailStartY +
      i * segLen * 0.84 +
      dragY * progress * 1.15;

    pts.push({
      x: tailStartX + swayX + wave * 0.65,
      y: tailY,
    });
  }

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const mx = (prev.x + curr.x) * 0.5;
    const my = (prev.y + curr.y) * 0.5;
    ctx.quadraticCurveTo(prev.x, prev.y, mx, my);
  }
  const lastPt = pts[pts.length - 1];
  ctx.lineTo(lastPt.x, lastPt.y);
  ctx.strokeStyle = palette.glowColor;
  ctx.lineWidth = Math.max(2.2, size * 0.14);
  ctx.lineCap = "round";
  ctx.stroke();

  ctx.strokeStyle = palette.accentColor;
  ctx.globalAlpha = 0.85 * opacity;
  ctx.lineWidth = Math.max(1, size * 0.055);
  ctx.stroke();

  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[i - 1];
    const angle = Math.atan2(p.y - prev.y, p.x - prev.x) + Math.sin(time * 4.5 + i) * 0.25;
    const bowW = Math.max(2.5, size * 0.22 * (1 - i * 0.05));
    const bowH = Math.max(1.3, size * 0.09);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(angle);
    ctx.fillStyle = i % 2 === 0 ? palette.primaryColor : palette.accentColor;
    ctx.globalAlpha = (0.92 - i * 0.05) * opacity;
    ctx.beginPath();
    ctx.moveTo(-bowW, -bowH);
    ctx.lineTo(0, 0);
    ctx.lineTo(-bowW, bowH);
    ctx.lineTo(bowW, -bowH);
    ctx.lineTo(0, 0);
    ctx.lineTo(bowW, bowH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawRunner(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  dir: 1 | -1,
  stridePhase: number,
  height: number,
  accentColor: string,
  holdingKite: boolean,
  tugIntensity = 0,
  tugPhase = 0,
  reeling = false
): { handX: number; handY: number } {
  const s = height / 30;
  const bob = Math.abs(Math.sin(stridePhase)) * 1.5 * s;
  const swing = Math.sin(stridePhase);
  const hipY = groundY - 12.5 * s - bob;
  const shoulderY = hipY - 9.5 * s;
  const headY = shoulderY - 4.8 * s;

  ctx.save();
  // Sombra neon sutil bem rente ao topo do botão verde
  ctx.beginPath();
  ctx.ellipse(x, groundY - 0.5, 8.5 * s, 1.8 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(52, 211, 153, 0.32)";
  ctx.fill();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const leg1Angle = swing * 0.52;
  const leg2Angle = -swing * 0.52;
  const kneeOffset = (a: number) => ({
    kx: Math.sin(a) * 5.6 * s * dir,
    ky: Math.cos(a) * 6.0 * s,
    fx: Math.sin(a * 0.9) * 9.2 * s * dir - (a < 0 ? 1.8 * s * dir : 0),
    fy: Math.min(groundY - hipY, Math.cos(a * 0.7) * 12.3 * s + (a < 0 ? -1.4 * s : 0)),
  });

  const l1 = kneeOffset(leg1Angle);
  const l2 = kneeOffset(leg2Angle);

  // Perna de trás
  ctx.beginPath();
  ctx.moveTo(x, hipY);
  ctx.lineTo(x + l2.kx, hipY + l2.ky);
  ctx.lineTo(x + l2.fx, hipY + l2.fy);
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = 3.2 * s;
  ctx.stroke();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
  ctx.lineWidth = 1.4 * s;
  ctx.stroke();

  // Perna da frente
  ctx.beginPath();
  ctx.moveTo(x, hipY);
  ctx.lineTo(x + l1.kx, hipY + l1.ky);
  ctx.lineTo(x + l1.fx, hipY + l1.fy);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 3.4 * s;
  ctx.stroke();
  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 1.5 * s;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Tronco inclina levemente para trás nos puxões rápidos de "desbicar"
  const tugPull = tugIntensity > 0 ? Math.sin(tugPhase) * tugIntensity : 0;
  const leanX = (1.8 - tugPull * 1.4) * s * dir;

  ctx.beginPath();
  ctx.moveTo(x, hipY);
  ctx.lineTo(x + leanX, shoulderY);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 4.4 * s;
  ctx.stroke();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.9 * s;
  ctx.stroke();

  // Cabeça
  ctx.beginPath();
  ctx.arc(x + leanX * 1.15, headY, 3.2 * s, 0, Math.PI * 2);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.lineWidth = 1.5 * s;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  // Braços: recolhendo linha (movimento circular rápido) OU puxando para desbicar/relar
  let backArmX: number;
  let backArmY: number;
  let handX: number;
  let handY: number;

  if (reeling) {
    // Movimento alternado de recolher a linha vazia com as duas mãos
    backArmX = x + leanX + (3.2 + Math.cos(tugPhase + Math.PI) * 2.8) * s * dir;
    backArmY = shoulderY + (1.2 + Math.sin(tugPhase + Math.PI) * 2.6) * s;
    handX = x + leanX + (4.2 + Math.cos(tugPhase) * 3.0) * s * dir;
    handY = shoulderY + (0.6 + Math.sin(tugPhase) * 2.8) * s;
  } else if (holdingKite) {
    // Braço de trás ajuda nos puxões rápidos de desbicada
    backArmX = x + leanX + (tugIntensity > 0.1 ? (2.8 - tugPull * 2.8) * s * dir : -swing * 4.2 * s * dir);
    backArmY = shoulderY + (tugIntensity > 0.1 ? (2.2 + tugPull * 2.4) * s : 6.0 * s);

    // Mão principal puxa rapidamente para trás/baixo durante a desbicada
    handX = x + leanX + (5.2 - tugPull * 3.8) * s * dir;
    handY = shoulderY + (-3.6 + tugPull * 4.6) * s;
  } else {
    backArmX = x + leanX - swing * 4.5 * s * dir;
    backArmY = shoulderY + 6.2 * s;
    handX = x + leanX + swing * 4.8 * s * dir;
    handY = shoulderY + 5.8 * s;
  }

  ctx.beginPath();
  ctx.moveTo(x + leanX, shoulderY + 0.6 * s);
  ctx.lineTo(backArmX, backArmY);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.78)";
  ctx.lineWidth = 1.9 * s;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x + leanX, shoulderY + 0.5 * s);
  ctx.lineTo(handX, handY);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.0 * s;
  ctx.stroke();

  if (holdingKite || reeling) {
    ctx.beginPath();
    ctx.arc(handX, handY, 1.45 * s, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  ctx.restore();
  return { handX, handY };
}

function drawReloSpark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  time: number,
  intensity: number
) {
  ctx.save();
  ctx.translate(x, y);

  const pulse = 0.75 + Math.sin(time * 38) * 0.25;
  const r = (6.5 + pulse * 4) * intensity;

  // Halo elétrico
  const grad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r * 2.1);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  grad.addColorStop(0.32, "rgba(253, 224, 71, 0.85)");
  grad.addColorStop(0.65, "rgba(34, 211, 238, 0.35)");
  grad.addColorStop(1, "rgba(34, 211, 238, 0)");

  ctx.beginPath();
  ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Raios finos cruzados na faísca
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.3;
  ctx.lineCap = "round";
  const rays = 6;
  for (let i = 0; i < rays; i++) {
    const ang = (i * Math.PI * 2) / rays + time * 5.5;
    const len = r * (0.75 + ((i % 2) * 0.45));
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang) * 1.5, Math.sin(ang) * 1.5);
    ctx.lineTo(Math.cos(ang) * len, Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.restore();
}

export const StandbyKiteScene: React.FC<StandbyKiteSceneProps> = ({ logoRef }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = reducedMotionQuery.matches || isPerfLiteDevice();

    const kites: KiteRuntime[] = INITIAL_KITES.map((cfg, i) => ({
      cfg,
      palette: NEON_PALETTES[cfg.paletteIndex],
      mode: "cruise",
      x: 0,
      y: 0,
      prevX: 0,
      prevY: 0,
      vx: 0,
      vy: 0,
      tilt: cfg.side === "left" ? -0.18 : 0.18,
      initialized: false,
      diveCooldown: 2.0 + i * 1.3,
      diveProgress: -1,
      diveDir: i % 2 === 0 ? 1 : -1,
      reelProgress: 0,
      relaunchProgress: 1,
      cutPointX: 0,
      cutPointY: 0,
    }));

    const runners: RunnerState[] = [
      {
        id: "left-flyer-main",
        side: "left",
        t: 0.34,
        dir: 1,
        speed: 0.08,
        stridePhase: 0,
        scale: 1,
        accentColor: "#22d3ee",
        kiteIndex: 0,
        tugIntensity: 0,
        tugPhase: 0,
        reeling: false,
      },
      {
        id: "left-flyer-challenger",
        side: "left",
        t: 0.78,
        dir: -1,
        speed: 0.072,
        stridePhase: 2.2,
        scale: 0.94,
        accentColor: "#fde047",
        kiteIndex: 1,
        isChallenger: true,
        tugIntensity: 0,
        tugPhase: 1.4,
        reeling: false,
      },
      {
        id: "right-flyer-main",
        side: "right",
        t: 0.66,
        dir: -1,
        speed: 0.076,
        stridePhase: 1.7,
        scale: 1,
        accentColor: "#fb923c",
        kiteIndex: 2,
        tugIntensity: 0,
        tugPhase: 0.6,
        reeling: false,
      },
      {
        id: "right-flyer-challenger",
        side: "right",
        t: 0.22,
        dir: 1,
        speed: 0.07,
        stridePhase: 4.1,
        scale: 0.94,
        accentColor: "#fde047",
        kiteIndex: 3,
        isChallenger: true,
        tugIntensity: 0,
        tugPhase: 2.3,
        reeling: false,
      },
      {
        id: "center-walker",
        side: "bottom",
        t: 0.3,
        dir: 1,
        speed: 0.05,
        stridePhase: 3.1,
        scale: 0.88,
        accentColor: "#34d399",
        kiteIndex: null,
        tugIntensity: 0,
        tugPhase: 0,
        reeling: false,
      },
    ];

    const relo: ReloDuelState = {
      phase: "cooldown",
      timer: 4.8, // Primeiro relo acontece logo após abrir, depois a cada 8 a 12s
      side: "right",
      winnerIdx: 2,
      loserIdx: 3,
      sparkX: 0,
      sparkY: 0,
      hasCrossed: false,
      sparkCooldown: 0,
    };

    const cutKites: CutDriftingKite[] = [];
    const sparks: SparkParticle[] = [];

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    const spawnSparkBurst = (x: number, y: number, count: number) => {
      const colors = ["#ffffff", "#fde047", "#22d3ee", "#fb923c"];
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 28 + Math.random() * 82;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 12,
          life: 0,
          maxLife: 0.28 + Math.random() * 0.32,
          color: colors[i % colors.length],
          size: 1.2 + Math.random() * 1.6,
        });
      }
      if (sparks.length > 48) {
        sparks.splice(0, sparks.length - 48);
      }
    };

    const measureExclusion = (): ExclusionZone => {
      const containerRect = container.getBoundingClientRect();
      const logoEl = logoRef.current;

      if (logoEl) {
        const lr = logoEl.getBoundingClientRect();
        if (lr.width > 20 && lr.height > 20) {
          const padX = width < 640 ? 10 : 20;
          const padY = width < 640 ? 8 : 14;
          const cx = lr.left - containerRect.left + lr.width * 0.5;
          const cy = lr.top - containerRect.top + lr.height * 0.5;
          const rx = lr.width * 0.5 + padX;
          const ry = lr.height * 0.5 + padY;
          return {
            cx,
            cy,
            rx,
            ry,
            left: cx - rx,
            right: cx + rx,
            bottom: lr.bottom - containerRect.top,
          };
        }
      }

      const fallbackR = Math.min(width * 0.28, height * 0.44);
      const cx = width * 0.5;
      const cy = height * 0.46;
      return {
        cx,
        cy,
        rx: fallbackR,
        ry: fallbackR,
        left: cx - fallbackR,
        right: cx + fallbackR,
        bottom: cy + fallbackR,
      };
    };

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(0, rect.width);
      height = Math.max(0, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    const renderFrame = (dt: number) => {
      if (width < 40 || height < 40) return;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const zone = measureExclusion();
      const outerMargin = width < 640 ? 8 : 18;
      const groundY = height - 2;
      const isCompact = width < 640;
      const baseCharH = isCompact ? 22 : clamp(height * 0.105, 26, 34);

      const leftCorridorMin = outerMargin;
      const leftCorridorMax = Math.max(leftCorridorMin, zone.left - (isCompact ? 6 : 12));
      const leftCorridorWidth = leftCorridorMax - leftCorridorMin;

      const rightCorridorMin = Math.min(width - outerMargin, zone.right + (isCompact ? 6 : 12));
      const rightCorridorMax = width - outerMargin;
      const rightCorridorWidth = rightCorridorMax - rightCorridorMin;

      const clearanceBelowLogo = groundY - zone.bottom;
      const canCrossUnderLogo = clearanceBelowLogo >= baseCharH + 4;

      // Atualiza máquina de estados do Relo (combate periódico a cada 8-12s)
      if (!reduceMotion) {
        relo.timer -= dt;

        if (relo.phase === "cooldown" && relo.timer <= 0) {
          // Escolhe lado com espaço livre suficiente (preferindo alternar esquerda/direita)
          const preferredSide = relo.side === "left" ? "right" : "left";
          const prefW = preferredSide === "left" ? leftCorridorWidth : rightCorridorWidth;
          const altSide = preferredSide === "left" ? "right" : "left";
          const altW = altSide === "left" ? leftCorridorWidth : rightCorridorWidth;

          let chosenSide: "left" | "right" | null = null;
          if (prefW >= 34) chosenSide = preferredSide;
          else if (altW >= 34) chosenSide = altSide;

          if (chosenSide) {
            relo.side = chosenSide;
            const pair = chosenSide === "left" ? [0, 1] : [2, 3];
            // Só inicia se ambas as pipas desse lado estiverem em voo normal
            if (kites[pair[0]].mode === "cruise" && kites[pair[1]].mode === "cruise") {
              const flipWinner = Math.random() > 0.5;
              relo.winnerIdx = flipWinner ? pair[0] : pair[1];
              relo.loserIdx = flipWinner ? pair[1] : pair[0];
              relo.phase = "approach";
              relo.timer = 1.65;
              relo.hasCrossed = false;
              relo.sparkCooldown = 0;
            } else {
              relo.timer = 2.0;
            }
          } else {
            relo.timer = 4.0;
          }
        } else if (relo.phase === "approach") {
          relo.sparkCooldown -= dt;
          if (relo.timer <= 0) {
            relo.phase = "clash";
            relo.timer = 1.05;
          }
        } else if (relo.phase === "clash") {
          relo.sparkCooldown -= dt;
          if (relo.timer <= 0) {
            // Corta a pipa perdedora!
            const loser = kites[relo.loserIdx];
            const cw = loser.cfg.side === "left" ? leftCorridorWidth : rightCorridorWidth;
            const kSize =
              clamp(Math.min(cw * 0.23, height * 0.085), 9.5, 22) * loser.cfg.sizeFactor;

            const outDir = loser.cfg.side === "left" ? -1 : 1;
            cutKites.push({
              x: loser.x,
              y: loser.y,
              vx: outDir * (38 + Math.random() * 24),
              vy: -14,
              tilt: loser.tilt,
              spinSpeed: outDir * (1.8 + Math.random() * 1.4),
              size: kSize,
              palette: loser.palette,
              side: loser.cfg.side,
              phase: loser.cfg.phase,
              tailLengthFactor: loser.cfg.tailLengthFactor,
              age: 0,
              maxAge: 4.5,
            });

            // Faísca final do corte
            if (relo.sparkX > 0 && relo.sparkY > 0) {
              spawnSparkBurst(relo.sparkX, relo.sparkY, 14);
            }

            loser.mode = "cut_reeling";
            loser.reelProgress = 0;
            loser.cutPointX = relo.sparkX || loser.x;
            loser.cutPointY = relo.sparkY || loser.y;

            relo.phase = "aftermath";
            relo.timer = 2.6;
          }
        } else if (relo.phase === "aftermath" && relo.timer <= 0) {
          relo.phase = "cooldown";
          // Intervalo de 8 a 12 segundos até o próximo relo
          relo.timer = 8.0 + Math.random() * 4.0;
        }
      }

      // Atualiza temporizadores individuais de "desbicar" e transições de recolher/relançar
      if (!reduceMotion) {
        for (const k of kites) {
          if (k.mode === "cruise") {
            const inActiveRelo =
              (relo.phase === "approach" || relo.phase === "clash") &&
              (k.cfg.id === relo.winnerIdx || k.cfg.id === relo.loserIdx);

            if (!inActiveRelo) {
              if (k.diveProgress >= 0) {
                k.diveProgress += dt * 0.72; // ~1.38s por desbicada completa
                if (k.diveProgress >= 1) {
                  k.diveProgress = -1;
                  k.diveCooldown = 2.6 + Math.random() * 3.2;
                }
              } else {
                k.diveCooldown -= dt;
                if (k.diveCooldown <= 0) {
                  k.diveProgress = 0;
                  k.diveDir = Math.random() > 0.5 ? 1 : -1;
                }
              }
            } else {
              k.diveProgress = -1;
            }
          } else if (k.mode === "cut_reeling") {
            k.reelProgress += dt * 0.56; // ~1.8s recolhendo a linha vazia
            if (k.reelProgress >= 1) {
              k.mode = "relaunch";
              k.relaunchProgress = 0;
              // Escolhe uma nova cor neon para a nova pipa
              const nextPalIdx = (k.cfg.paletteIndex + 1 + Math.floor(Math.random() * 2)) % NEON_PALETTES.length;
              k.cfg.paletteIndex = nextPalIdx;
              k.palette = NEON_PALETTES[nextPalIdx];
            }
          } else if (k.mode === "relaunch") {
            k.relaunchProgress += dt * 0.68; // ~1.45s subindo a nova pipa ao ar
            if (k.relaunchProgress >= 1) {
              k.mode = "cruise";
              k.relaunchProgress = 1;
              k.diveCooldown = 2.2 + Math.random() * 2.5;
            }
          }
        }
      }

      // Linha luminosa sutil de solo rente ao topo do botão verde
      const floorGrad = ctx.createLinearGradient(0, groundY, width, groundY);
      floorGrad.addColorStop(0, "rgba(34, 211, 238, 0)");
      floorGrad.addColorStop(0.2, "rgba(34, 211, 238, 0.22)");
      floorGrad.addColorStop(0.5, "rgba(52, 211, 153, 0.35)");
      floorGrad.addColorStop(0.8, "rgba(251, 146, 60, 0.22)");
      floorGrad.addColorStop(1, "rgba(251, 146, 60, 0)");
      ctx.beginPath();
      ctx.moveTo(outerMargin, groundY - 0.5);
      ctx.lineTo(width - outerMargin, groundY - 0.5);
      ctx.strokeStyle = floorGrad;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Calcula posição e desenho de cada personagem
      const handPositions: Record<number, { handX: number; handY: number; rx: number }> = {};

      for (const r of runners) {
        const cw =
          r.side === "left"
            ? leftCorridorWidth
            : r.side === "right"
              ? rightCorridorWidth
              : width;

        // Em telas estreitas, o desafiante aparece principalmente quando o relo/recolhimento ocorre naquele lado
        const challengerActiveInRelo =
          r.isChallenger &&
          r.kiteIndex !== null &&
          (kites[r.kiteIndex].mode !== "cruise" ||
            ((relo.phase === "approach" || relo.phase === "clash") && relo.side === r.side));

        const canShowChallenger = cw >= 105 || (cw >= 34 && challengerActiveInRelo);

        if (r.isChallenger && !canShowChallenger) {
          continue;
        }

        let rx = 0;
        let canDrawRunner = true;
        const linkedKite = r.kiteIndex !== null ? kites[r.kiteIndex] : null;

        // Define se este bonequinho está em ação de puxar ("desbicar" / "relo") ou recolhendo linha
        let targetTug = 0;
        let isReeling = false;
        if (linkedKite) {
          if (linkedKite.mode === "cut_reeling") {
            isReeling = true;
            targetTug = 1;
          } else if (linkedKite.diveProgress >= 0) {
            targetTug = 0.95;
          } else if (
            (relo.phase === "approach" || relo.phase === "clash") &&
            (linkedKite.cfg.id === relo.winnerIdx || linkedKite.cfg.id === relo.loserIdx)
          ) {
            targetTug = relo.phase === "clash" ? 1.0 : 0.78;
          }
        }

        if (!reduceMotion) {
          r.tugIntensity = lerp(r.tugIntensity, targetTug, clamp(dt * 9, 0, 1));
          if (r.tugIntensity > 0.05 || isReeling) {
            r.tugPhase += dt * (isReeling ? 16.5 : 14.5);
          }
        }
        r.reeling = isReeling;

        // Atualiza posição horizontal dos personagens (com posicionamento estratégico durante o relo)
        if (r.side === "left" || r.side === "right") {
          const cMin = r.side === "left" ? leftCorridorMin : rightCorridorMin;
          const cMax = r.side === "left" ? leftCorridorMax : rightCorridorMax;
          if (cw < 18) {
            canDrawRunner = false;
          } else {
            const pad = Math.min(12, cw * 0.14);
            if (!reduceMotion) {
              // Durante o relo, os dois bonequinhos se separam levemente nos extremos do corredor para cruzar bem as linhas
              const isReloActor =
                linkedKite &&
                (relo.phase === "approach" || relo.phase === "clash") &&
                (linkedKite.cfg.id === relo.winnerIdx || linkedKite.cfg.id === relo.loserIdx);

              if (isReloActor) {
                const desiredT = r.isChallenger ? 0.85 : 0.18;
                const diff = desiredT - r.t;
                r.t += diff * clamp(dt * 2.2, 0, 1);
                r.dir = diff >= 0 ? 1 : -1;
                r.stridePhase += dt * 7.8;
              } else {
                r.t += r.dir * r.speed * dt;
                if (r.t >= 0.96) {
                  r.t = 0.96;
                  r.dir = -1;
                } else if (r.t <= 0.04) {
                  r.t = 0.04;
                  r.dir = 1;
                }
                r.stridePhase += dt * 6.8;
              }
            }
            rx = cMin + pad + r.t * Math.max(0, cw - pad * 2);
          }
        } else {
          // Terceiro bonequinho passeando na faixa inferior acima do botão verde
          if (!reduceMotion) {
            r.t += r.dir * r.speed * dt;
            if (r.t >= 1) {
              r.t = 1;
              r.dir = -1;
            } else if (r.t <= 0) {
              r.t = 0;
              r.dir = 1;
            }
            r.stridePhase += dt * 6.0;
          }
          if (canCrossUnderLogo) {
            const spanMin = outerMargin + 22;
            const spanMax = width - outerMargin - 22;
            if (spanMax > spanMin + 40) {
              rx = spanMin + r.t * (spanMax - spanMin);
            } else {
              canDrawRunner = false;
            }
          } else if (leftCorridorWidth >= 46) {
            rx = leftCorridorMin + 10 + r.t * Math.max(0, leftCorridorWidth - 20);
          } else {
            canDrawRunner = false;
          }
        }

        if (!canDrawRunner) continue;

        const charHeight = baseCharH * r.scale;
        const holdingKite = linkedKite !== null && linkedKite.mode !== "cut_reeling";
        const runnerAccent = linkedKite ? linkedKite.palette.primaryColor : r.accentColor;

        const { handX, handY } = drawRunner(
          ctx,
          rx,
          groundY,
          r.dir,
          r.stridePhase,
          charHeight,
          runnerAccent,
          holdingKite,
          r.tugIntensity,
          r.tugPhase,
          r.reeling
        );

        if (r.kiteIndex !== null) {
          handPositions[r.kiteIndex] = { handX, handY, rx };
        }
      }

      // Armazena as curvas das linhas ativas do duelo para calcular cruzamento exato (relo)
      const reloLines: Record<
        number,
        { x1: number; y1: number; cx: number; cy: number; x2: number; y2: number }
      > = {};

      // Atualiza e desenha cada pipa com sua linha e rabiola
      for (const k of kites) {
        const hand = handPositions[k.cfg.id];
        if (!hand) continue;

        const cw = k.cfg.side === "left" ? leftCorridorWidth : rightCorridorWidth;
        const cMin = k.cfg.side === "left" ? leftCorridorMin : rightCorridorMin;
        const cMax = k.cfg.side === "left" ? leftCorridorMax : rightCorridorMax;
        if (cw < 24) continue;

        const kiteSize =
          clamp(Math.min(cw * 0.22, height * 0.085), 9.5, 22) * k.cfg.sizeFactor;
        const safeMinX = cMin + kiteSize * 1.1;
        const safeMaxX = cMax - kiteSize * 1.25;
        const spanX = Math.max(4, safeMaxX - safeMinX);

        // Posição base de cruzeiro dentro da área livre lateral
        const baseTargetX =
          k.cfg.side === "left"
            ? cMax - cw * k.cfg.corridorXRatio
            : cMin + cw * k.cfg.corridorXRatio;

        const swayX =
          Math.sin(elapsed * k.cfg.floatSpeed + k.cfg.phase) * clamp(cw * 0.06, 2.5, 13);
        const swayY =
          Math.cos(elapsed * (k.cfg.floatSpeed * 1.15) + k.cfg.phase) *
          clamp(height * 0.03, 2.5, 9);

        let targetX = clamp(baseTargetX + swayX, safeMinX, safeMaxX);
        let targetY = clamp(
          height * k.cfg.altitudeRatio + swayY,
          kiteSize * 1.35 + 6,
          Math.max(kiteSize * 1.6 + 10, hand.handY - 58)
        );
        let targetTilt =
          (k.cfg.side === "left" ? -0.18 : 0.18) +
          Math.sin(elapsed * k.cfg.floatSpeed * 1.3 + k.cfg.phase) * 0.12;

        // 1) Animação de DESBICAR (mergulhar de bico para baixo e subir com agilidade)
        if (k.mode === "cruise" && k.diveProgress >= 0) {
          const u = k.diveProgress;
          if (u < 0.42) {
            // Mergulho rápido de bico para baixo
            const p = easeInOutCubic(u / 0.42);
            const diveDepth = clamp(height * 0.24, 34, 88);
            const diveShift = k.diveDir * clamp(spanX * 0.28, 12, 52);
            targetX = clamp(targetX + diveShift * p, safeMinX, safeMaxX);
            targetY = clamp(
              targetY + diveDepth * p,
              kiteSize * 1.35 + 6,
              Math.max(kiteSize * 1.8 + 12, hand.handY - 34)
            );
            // Bico apontando para baixo na direção do mergulho!
            targetTilt = k.diveDir * (1.28 * Math.sin(p * Math.PI * 0.72));
          } else {
            // Subida ágil após o puxão do bonequinho
            const p = easeInOutCubic((u - 0.42) / 0.58);
            const diveDepth = clamp(height * 0.24, 34, 88) * (1 - p);
            const diveShift = k.diveDir * clamp(spanX * 0.28, 12, 52) * (1 - p);
            targetX = clamp(targetX + diveShift, safeMinX, safeMaxX);
            targetY = clamp(
              targetY + diveDepth,
              kiteSize * 1.35 + 6,
              Math.max(kiteSize * 1.8 + 12, hand.handY - 34)
            );
            targetTilt = lerp(k.diveDir * 0.95, targetTilt, p);
          }
        }

        // 2) Coreografia de RELO (cruzar as linhas dentro da área lateral sem invadir o logo!)
        const isReloWinner =
          (relo.phase === "approach" || relo.phase === "clash") &&
          k.cfg.id === relo.winnerIdx;
        const isReloLoser =
          (relo.phase === "approach" || relo.phase === "clash") &&
          k.cfg.id === relo.loserIdx;

        if (isReloWinner || isReloLoser) {
          const winnerHand = handPositions[relo.winnerIdx];
          const loserHand = handPositions[relo.loserIdx];
          const duelProgress =
            relo.phase === "approach"
              ? easeInOutCubic(1 - clamp(relo.timer / 1.65, 0, 1))
              : 1;

          // Determina qual pipa cruza para o lado oposto em relação à mão dos bonequinhos
          const myHandX = hand.handX;
          const otherHandX = isReloWinner
            ? (loserHand?.handX ?? myHandX)
            : (winnerHand?.handX ?? myHandX);
          const crossSign = myHandX <= otherHandX ? 1 : -1;

          const crossOffset = crossSign * clamp(spanX * 0.48, 18, 120) * duelProgress;
          const midCorridorX = (safeMinX + safeMaxX) * 0.5;
          const clashOsc =
            relo.phase === "clash" ? Math.sin(elapsed * 18) * clamp(spanX * 0.08, 4, 14) : 0;

          targetX = clamp(midCorridorX + crossOffset + clashOsc, safeMinX, safeMaxX);

          const duelBaseY = clamp(height * 0.28, kiteSize * 2, hand.handY - 62);
          const verticalStagger = isReloWinner ? -12 : 16;
          const swoopY =
            relo.phase === "approach"
              ? Math.sin(duelProgress * Math.PI) * 20
              : Math.cos(elapsed * 15) * 6;

          targetY = clamp(
            duelBaseY + verticalStagger + swoopY,
            kiteSize * 1.4 + 6,
            Math.max(kiteSize * 1.8 + 12, hand.handY - 40)
          );
          targetTilt =
            crossSign * 0.72 +
            (relo.phase === "clash" ? Math.sin(elapsed * 20) * 0.35 : 0);
        }

        // 3) Modo RELAUNCH (colocando nova pipa neon no ar após recolher linha)
        if (k.mode === "relaunch") {
          const p = easeInOutCubic(clamp(k.relaunchProgress, 0, 1));
          const launchStartX = clamp(hand.handX + (k.cfg.side === "left" ? -8 : 8), safeMinX, safeMaxX);
          const launchStartY = hand.handY - 14;
          targetX = lerp(launchStartX, targetX, p);
          targetY = lerp(launchStartY, targetY, p);
          targetTilt = lerp(k.cfg.side === "left" ? -0.45 : 0.45, targetTilt, p);
        }

        // Suaviza posição e calcula velocidade instantânea para a rabiola responder ao vento/mergulho
        if (!k.initialized) {
          k.x = targetX;
          k.y = targetY;
          k.prevX = targetX;
          k.prevY = targetY;
          k.tilt = targetTilt;
          k.initialized = true;
        } else if (!reduceMotion) {
          const followRate = clamp(dt * 7.5, 0, 1);
          k.prevX = k.x;
          k.prevY = k.y;
          k.x = clamp(lerp(k.x, targetX, followRate), safeMinX, safeMaxX);
          k.y = lerp(k.y, targetY, followRate);
          k.tilt = lerp(k.tilt, targetTilt, clamp(dt * 8.5, 0, 1));

          const instVx = (k.x - k.prevX) / Math.max(dt, 0.008);
          const instVy = (k.y - k.prevY) / Math.max(dt, 0.008);
          k.vx = lerp(k.vx, instVx, clamp(dt * 9, 0, 1));
          k.vy = lerp(k.vy, instVy, clamp(dt * 9, 0, 1));
        }

        // Se a pipa foi cortada, o bonequinho recolhe apenas a linha vazia!
        if (k.mode === "cut_reeling") {
          const p = easeInOutCubic(clamp(k.reelProgress, 0, 1));
          const tipX = lerp(k.cutPointX, hand.handX, p);
          const tipY = lerp(k.cutPointY, hand.handY - 4, p);
          const slackSag = Math.sin(p * Math.PI) * 14 + Math.sin(elapsed * 14) * 4 * (1 - p);
          const midX = (hand.handX + tipX) * 0.5 + (k.cfg.side === "left" ? -6 : 6);
          const midY = (hand.handY + tipY) * 0.5 + slackSag;

          drawNeonLine(
            ctx,
            hand.handX,
            hand.handY,
            midX,
            midY,
            tipX,
            tipY,
            k.palette.primaryColor,
            k.palette.glowColor,
            isCompact ? 0.95 : 1.15,
            0.72 * (1 - p * 0.35)
          );
          continue;
        }

        // Linha presa à pipa em voo (ou subindo no relançamento)
        const attachX = k.x;
        const attachY = k.y + kiteSize * 0.25;
        const bowFactor = k.diveProgress >= 0 ? 4 : 12;
        const midX =
          (hand.handX + attachX) * 0.5 +
          (k.cfg.side === "left" ? -bowFactor * 0.6 : bowFactor * 0.6);
        const midY = (hand.handY + attachY) * 0.5 + bowFactor;

        if (isReloWinner || isReloLoser) {
          reloLines[k.cfg.id] = {
            x1: hand.handX,
            y1: hand.handY,
            cx: midX,
            cy: midY,
            x2: attachX,
            y2: attachY,
          };
        }

        drawNeonLine(
          ctx,
          hand.handX,
          hand.handY,
          midX,
          midY,
          attachX,
          attachY,
          k.palette.primaryColor,
          k.palette.glowColor,
          isCompact ? 1.0 : 1.25
        );

        drawKite(
          ctx,
          k.x,
          k.y,
          kiteSize,
          k.tilt,
          elapsed,
          k.palette,
          k.cfg.side,
          k.cfg.phase,
          k.cfg.tailLengthFactor,
          k.vx,
          k.vy,
          k.mode === "relaunch" ? clamp(0.4 + k.relaunchProgress * 0.6, 0, 1) : 1
        );
      }

      // Detecta o ponto exato de cruzamento das linhas durante o relo e renderiza faíscas neon
      if (relo.phase === "approach" || relo.phase === "clash") {
        const lineA = reloLines[relo.winnerIdx];
        const lineB = reloLines[relo.loserIdx];
        if (lineA && lineB) {
          const hit = findCurveIntersection(lineA, lineB);
          if (hit) {
            relo.sparkX = hit.x;
            relo.sparkY = hit.y;
            relo.hasCrossed = true;

            drawReloSpark(
              ctx,
              hit.x,
              hit.y,
              elapsed,
              relo.phase === "clash" ? 1.15 : 0.72
            );

            if (!reduceMotion && relo.sparkCooldown <= 0) {
              spawnSparkBurst(hit.x, hit.y, relo.phase === "clash" ? 5 : 2);
              relo.sparkCooldown = relo.phase === "clash" ? 0.14 : 0.28;
            }
          } else if (relo.phase === "clash" && relo.hasCrossed) {
            // Mantém leve brilho residual se as linhas oscilarem rapidamente
            drawReloSpark(ctx, relo.sparkX, relo.sparkY, elapsed, 0.8);
          }
        }
      }

      // Atualiza e desenha pipas cortadas ("avoando" lentamente para fora da tela)
      for (let i = cutKites.length - 1; i >= 0; i--) {
        const ck = cutKites[i];
        if (!reduceMotion) {
          ck.age += dt;
          const outDir = ck.side === "left" ? -1 : 1;
          // Flutua e rodopia devagar na direção da borda externa (nunca para cima do logo)
          ck.vx = lerp(ck.vx, outDir * 58, clamp(dt * 0.8, 0, 1));
          ck.vy = lerp(ck.vy, 28 + Math.sin(elapsed * 2.5 + ck.phase) * 14, clamp(dt * 1.1, 0, 1));
          ck.x += ck.vx * dt;
          ck.y += ck.vy * dt;
          ck.tilt += ck.spinSpeed * dt;
        }

        const fadeOut = clamp(1 - Math.max(0, ck.age - 2.6) / 1.8, 0, 1);
        const offScreen =
          ck.x < -50 || ck.x > width + 50 || ck.y > height + 60 || ck.age >= ck.maxAge;

        if (offScreen || fadeOut <= 0.02) {
          cutKites.splice(i, 1);
          continue;
        }

        drawKite(
          ctx,
          ck.x,
          ck.y,
          ck.size,
          ck.tilt,
          elapsed,
          ck.palette,
          ck.side,
          ck.phase,
          ck.tailLengthFactor,
          ck.vx,
          ck.vy,
          fadeOut
        );
      }

      // Atualiza e desenha partículas de faísca neon do relo
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        if (!reduceMotion) {
          sp.life += dt;
          sp.x += sp.vx * dt;
          sp.y += sp.vy * dt;
          sp.vy += 65 * dt;
        }
        const alpha = clamp(1 - sp.life / sp.maxLife, 0, 1);
        if (alpha <= 0.02) {
          sparks.splice(i, 1);
          continue;
        }

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = sp.color;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.size * alpha + 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;
      renderFrame(dt);
      if (!reduceMotion) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const handleMotionPrefChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
      cancelAnimationFrame(rafId);
      if (reduceMotion) {
        renderFrame(0);
      } else {
        lastTs = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduceMotion) renderFrame(0);
    });
    ro.observe(container);
    if (logoRef.current) ro.observe(logoRef.current);

    reducedMotionQuery.addEventListener("change", handleMotionPrefChange);

    if (reduceMotion) {
      renderFrame(0);
    } else {
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      reducedMotionQuery.removeEventListener("change", handleMotionPrefChange);
    };
  }, [logoRef]);

  return (
    <motion.div
      ref={containerRef}
      aria-hidden="true"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 1.2, ease: "easeOut" }}
      className="pointer-events-none absolute inset-x-0 top-0 -bottom-2.5 z-[5] overflow-hidden select-none"
    >
      <canvas ref={canvasRef} className="block w-full h-full pointer-events-none" />
    </motion.div>
  );
};
