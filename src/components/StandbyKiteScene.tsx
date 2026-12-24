import React, { useEffect, useRef, useState, useCallback } from "react";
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
  {
    primaryColor: "#34d399", // Neon esmeralda
    glowColor: "rgba(52, 211, 153, 0.34)",
    accentColor: "#a7f3d0",
  },
];

interface KiteConfig {
  id: number;
  side: "left" | "right";
  corridorXRatio: number;
  altitudeRatio: number;
  paletteIndex: number;
  sizeFactor: number;
  phase: number;
  floatSpeed: number;
  tailLengthFactor: number;
  isChallenger?: boolean;
  stashedByDefault?: boolean;
}

type KiteFlightMode = "stashed" | "cruise" | "cut_reeling" | "relaunch";

interface KiteRuntime {
  cfg: KiteConfig;
  palette: NeonPalette;
  mode: KiteFlightMode;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  tilt: number;
  initialized: boolean;
  diveCooldown: number;
  diveProgress: number; // -1 = inativo, 0..1 = executando desbicada
  diveDir: 1 | -1;
  reelProgress: number; // 0..1
  relaunchProgress: number; // 0..1
  cutPointX: number;
  cutPointY: number;
  playerTargetX: number;
  playerTargetY: number;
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

interface TearParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

type PlayerControl = null | "p1" | "p2";

interface RunnerState {
  id: string;
  side: "left" | "right" | "bottom";
  t: number;
  dir: 1 | -1;
  speed: number;
  stridePhase: number;
  scale: number;
  accentColor: string;
  kiteIndex: number;
  isChallenger?: boolean;
  tugIntensity: number;
  tugPhase: number;
  reeling: boolean;
  // Interactive mini-game fields
  tentativas: number;
  control: PlayerControl;
  screenX: number;
  drawn: boolean;
  charHeight: number;
  jumpOffset: number;
  jumpVel: number;
  escapeTimer: number;
  escapeDir: 1 | -1;
  surrenderTimer: number;
  bubbleText: string | null;
  bubbleTimer: number;
  bubbleColor: string;
  tugTimer: number;
  tugCutCooldown: number;
  cryTimer: number;
  cryPhase: number;
  tearCooldown: number;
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
    paletteIndex: 0,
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
    paletteIndex: 2,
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
    paletteIndex: 1,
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
    paletteIndex: 2,
    sizeFactor: 0.84,
    phase: 3.4,
    floatSpeed: 1.26,
    tailLengthFactor: 0.88,
    isChallenger: true,
  },
  {
    id: 4,
    side: "left",
    corridorXRatio: 0.55,
    altitudeRatio: 0.28,
    paletteIndex: 3,
    sizeFactor: 0.96,
    phase: 1.9,
    floatSpeed: 1.18,
    tailLengthFactor: 0.96,
    stashedByDefault: true,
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
  opacity = 1,
  control: PlayerControl = null
) {
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);

  // Anel indicador discreto quando controlada por P1 ou P2
  if (control) {
    const ringColor = control === "p1" ? "rgba(34, 211, 238, 0.72)" : "rgba(250, 204, 21, 0.78)";
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, size * 1.45, 0, Math.PI * 2);
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();
  }

  ctx.rotate(tilt);

  const topH = size * 0.82;
  const bottomH = size * 1.18;
  const halfW = size * 0.76;

  ctx.beginPath();
  ctx.moveTo(0, -topH);
  ctx.lineTo(halfW, 0);
  ctx.lineTo(0, bottomH);
  ctx.lineTo(-halfW, 0);
  ctx.closePath();
  ctx.fillStyle = palette.glowColor;
  ctx.fill();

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

  ctx.globalAlpha = opacity;
  ctx.lineWidth = Math.max(1.2, size * 0.09);
  ctx.strokeStyle = control === "p1" ? "#67e8f9" : control === "p2" ? "#fde047" : palette.accentColor;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -topH);
  ctx.lineTo(0, bottomH);
  ctx.moveTo(-halfW, 0);
  ctx.lineTo(halfW, 0);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = Math.max(0.8, size * 0.055);
  ctx.stroke();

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

  const tailStartX = x - Math.sin(tilt) * bottomH;
  const tailStartY = y + Math.cos(tilt) * bottomH;
  const windDir = side === "left" ? -1 : 1;
  const segCount = 7;
  const totalTailLen = size * 3.1 * tailLengthFactor;
  const segLen = totalTailLen / segCount;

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
    const tailY = tailStartY + i * segLen * 0.84 + dragY * progress * 1.15;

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

function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  borderColor: string,
  canvasWidth: number
) {
  ctx.save();
  ctx.font = "900 10.5px ui-sans-serif, system-ui, sans-serif";
  const metrics = ctx.measureText(text);
  const padX = 8;
  const boxW = metrics.width + padX * 2;
  const boxH = 20;
  const clampedX = clamp(x, boxW * 0.5 + 6, canvasWidth - boxW * 0.5 - 6);
  const bx = clampedX - boxW * 0.5;
  const by = Math.max(4, y - boxH);

  ctx.fillStyle = "rgba(4, 12, 29, 0.94)";
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(bx, by, boxW, boxH, 8);
  ctx.fill();
  ctx.stroke();

  // Pontinha do balão
  const tipX = clamp(x, bx + 6, bx + boxW - 6);
  ctx.beginPath();
  ctx.moveTo(tipX - 3.5, by + boxH - 0.5);
  ctx.lineTo(tipX, by + boxH + 4.5);
  ctx.lineTo(tipX + 3.5, by + boxH - 0.5);
  ctx.fillStyle = "rgba(4, 12, 29, 0.94)";
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, clampedX, by + boxH * 0.5 + 0.5);
  ctx.restore();
}

function drawPlayerTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  control: "p1" | "p2",
  canvasWidth: number
) {
  const label = control === "p1" ? "P1 (MOUSE)" : "P2 (TECLADO)";
  const accent = control === "p1" ? "#22d3ee" : "#facc15";
  const textColor = control === "p1" ? "#cffafe" : "#fef08a";
  const bg = control === "p1" ? "rgba(8, 51, 68, 0.9)" : "rgba(66, 32, 6, 0.9)";

  ctx.save();
  ctx.font = "900 9.5px ui-sans-serif, system-ui, sans-serif";
  const w = ctx.measureText(label).width + 12;
  const h = 16;
  const cx = clamp(x, w * 0.5 + 6, canvasWidth - w * 0.5 - 6);
  const rx = cx - w * 0.5;
  const ry = Math.max(4, y - h);

  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.fillStyle = bg;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 999);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = textColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, cx, ry + h * 0.5 + 0.5);
  ctx.restore();
}

function drawCryingRunner(
  ctx: CanvasRenderingContext2D,
  x: number,
  groundY: number,
  height: number,
  cryPhase: number,
  accentColor: string
): { headX: number; headY: number } {
  const s = height / 30;
  const rock = Math.sin(cryPhase * 15);
  const hipX = x;
  const hipY = groundY - 3.6 * s;
  const shoulderX = x - 6.5 * s + rock * 1.4 * s;
  const shoulderY = hipY - 5.2 * s + Math.abs(rock) * 0.8 * s;
  const headX = shoulderX - 2.6 * s;
  const headY = shoulderY - 3.4 * s;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Sombra no chão
  ctx.beginPath();
  ctx.ellipse(x, groundY - 0.5, 13 * s, 2.1 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
  ctx.fill();

  // Pernas esperneando no ar
  const kick1 = Math.sin(cryPhase * 22);
  const kick2 = Math.cos(cryPhase * 24);

  const leg1KneeX = hipX + 6.2 * s;
  const leg1KneeY = hipY - (2.8 + kick1 * 2.6) * s;
  const leg1FootX = leg1KneeX + 4.8 * s;
  const leg1FootY = clamp(hipY - (4.2 + kick1 * 4.0) * s, groundY - 14 * s, groundY - 0.8 * s);

  const leg2KneeX = hipX + 5.2 * s;
  const leg2KneeY = hipY - (2.2 + kick2 * 2.6) * s;
  const leg2FootX = leg2KneeX + 4.2 * s;
  const leg2FootY = clamp(hipY - (3.8 + kick2 * 3.8) * s, groundY - 14 * s, groundY - 0.8 * s);

  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(leg2KneeX, leg2KneeY);
  ctx.lineTo(leg2FootX, leg2FootY);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.8)";
  ctx.lineWidth = 2.4 * s;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(leg1KneeX, leg1KneeY);
  ctx.lineTo(leg1FootX, leg1FootY);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.6 * s;
  ctx.stroke();

  // Tronco inclinado para trás sentado/deitado no chão
  ctx.beginPath();
  ctx.moveTo(hipX, hipY);
  ctx.lineTo(shoulderX, shoulderY);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 4.2 * s;
  ctx.stroke();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 1.9 * s;
  ctx.stroke();

  // Cabeça
  ctx.beginPath();
  ctx.arc(headX, headY, 3.2 * s, 0, Math.PI * 2);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.lineWidth = 1.5 * s;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  // Braços esperneando para cima
  const armWave1 = Math.sin(cryPhase * 23);
  const armWave2 = Math.cos(cryPhase * 20);

  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(shoulderX - 3.6 * s, shoulderY - (3.6 + armWave2 * 2.5) * s);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.85)";
  ctx.lineWidth = 1.9 * s;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(shoulderX, shoulderY);
  ctx.lineTo(shoulderX + 3.4 * s, shoulderY - (4.0 + armWave1 * 2.8) * s);
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.0 * s;
  ctx.stroke();

  ctx.restore();
  return { headX, headY };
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
  reeling = false,
  jumpOffset = 0,
  surrenderRaisedArms = false,
  control: PlayerControl = null
): { handX: number; handY: number; headY: number } {
  const s = height / 30;
  const bob = Math.abs(Math.sin(stridePhase)) * 1.5 * s;
  const swing = Math.sin(stridePhase);
  const baseGroundY = groundY + jumpOffset;
  const hipY = baseGroundY - 12.5 * s - bob;
  const shoulderY = hipY - 9.5 * s;
  const headY = shoulderY - 4.8 * s;

  ctx.save();

  // Brilho especial para P1 (Ciano Neon) ou P2 (Dourado Neon)
  if (control) {
    const glow = control === "p1" ? "rgba(34, 211, 238, 0.65)" : "rgba(250, 204, 21, 0.68)";
    ctx.shadowColor = glow;
    ctx.shadowBlur = 14;
  }

  // Sombra rente ao chão
  ctx.beginPath();
  ctx.ellipse(x, groundY - 0.5, 8.5 * s, 1.8 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle =
    control === "p1"
      ? "rgba(34, 211, 238, 0.48)"
      : control === "p2"
        ? "rgba(250, 204, 21, 0.48)"
        : "rgba(52, 211, 153, 0.32)";
  ctx.fill();

  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const leg1Angle = swing * 0.52;
  const leg2Angle = -swing * 0.52;
  const kneeOffset = (a: number) => ({
    kx: Math.sin(a) * 5.6 * s * dir,
    ky: Math.cos(a) * 6.0 * s,
    fx: Math.sin(a * 0.9) * 9.2 * s * dir - (a < 0 ? 1.8 * s * dir : 0),
    fy: Math.min(baseGroundY - hipY, Math.cos(a * 0.7) * 12.3 * s + (a < 0 ? -1.4 * s : 0)),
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
  ctx.strokeStyle = control ? accentColor : "rgba(148, 163, 184, 0.65)";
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
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 1.6 * s;
  ctx.stroke();
  ctx.globalAlpha = 1;

  const tugPull = tugIntensity > 0 ? Math.sin(tugPhase) * tugIntensity : 0;
  const leanX = (1.8 - tugPull * 1.4) * s * dir;

  ctx.beginPath();
  ctx.moveTo(x, hipY);
  ctx.lineTo(x + leanX, shoulderY);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 4.4 * s;
  ctx.stroke();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 2.0 * s;
  ctx.stroke();

  // Cabeça
  ctx.beginPath();
  ctx.arc(x + leanX * 1.15, headY, 3.2 * s, 0, Math.PI * 2);
  ctx.fillStyle = "#0f172a";
  ctx.fill();
  ctx.lineWidth = 1.6 * s;
  ctx.strokeStyle = accentColor;
  ctx.stroke();

  let backArmX: number;
  let backArmY: number;
  let handX: number;
  let handY: number;

  if (surrenderRaisedArms) {
    // Braços levantados ao cansar e obedecer no 3º clique!
    backArmX = x + leanX - 5.2 * s;
    backArmY = shoulderY - 7.6 * s;
    handX = x + leanX + 5.2 * s;
    handY = shoulderY - 7.6 * s;
  } else if (reeling) {
    backArmX = x + leanX + (3.2 + Math.cos(tugPhase + Math.PI) * 2.8) * s * dir;
    backArmY = shoulderY + (1.2 + Math.sin(tugPhase + Math.PI) * 2.6) * s;
    handX = x + leanX + (4.2 + Math.cos(tugPhase) * 3.0) * s * dir;
    handY = shoulderY + (0.6 + Math.sin(tugPhase) * 2.8) * s;
  } else if (holdingKite) {
    backArmX = x + leanX + (tugIntensity > 0.1 ? (2.8 - tugPull * 2.8) * s * dir : -swing * 4.2 * s * dir);
    backArmY = shoulderY + (tugIntensity > 0.1 ? (2.2 + tugPull * 2.4) * s : 6.0 * s);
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
  ctx.strokeStyle = control ? accentColor : "rgba(148, 163, 184, 0.78)";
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
  return { handX, handY, headY };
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

  const grad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, r * 2.1);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.95)");
  grad.addColorStop(0.32, "rgba(253, 224, 71, 0.85)");
  grad.addColorStop(0.65, "rgba(34, 211, 238, 0.35)");
  grad.addColorStop(1, "rgba(34, 211, 238, 0)");

  ctx.beginPath();
  ctx.arc(0, 0, r * 2.1, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.3;
  ctx.lineCap = "round";
  const rays = 6;
  for (let i = 0; i < rays; i++) {
    const ang = (i * Math.PI * 2) / rays + time * 5.5;
    const len = r * (0.75 + (i % 2) * 0.45);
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

  const [hudState, setHudState] = useState<{
    p1Active: boolean;
    p2Active: boolean;
    p1Score: number;
    p2Score: number;
  }>({
    p1Active: false,
    p2Active: false,
    p1Score: 0,
    p2Score: 0,
  });

  const [cursorMode, setCursorMode] = useState<"default" | "pointer" | "crosshair">("default");
  const releaseFnRef = useRef<() => void>(() => {});

  const handleReleaseClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    releaseFnRef.current();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = reducedMotionQuery.matches;
    const perfLite = isPerfLiteDevice();

    const kites: KiteRuntime[] = INITIAL_KITES.map((cfg, i) => ({
      cfg,
      palette: NEON_PALETTES[cfg.paletteIndex],
      mode: cfg.stashedByDefault ? "stashed" : "cruise",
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
      playerTargetX: 0,
      playerTargetY: 0,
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
        tentativas: 0,
        control: null,
        screenX: 0,
        drawn: false,
        charHeight: 28,
        jumpOffset: 0,
        jumpVel: 0,
        escapeTimer: 0,
        escapeDir: 1,
        surrenderTimer: 0,
        bubbleText: null,
        bubbleTimer: 0,
        bubbleColor: "#fde047",
        tugTimer: 0,
        tugCutCooldown: 0,
        cryTimer: 0,
        cryPhase: 0,
        tearCooldown: 0,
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
        tentativas: 0,
        control: null,
        screenX: 0,
        drawn: false,
        charHeight: 26,
        jumpOffset: 0,
        jumpVel: 0,
        escapeTimer: 0,
        escapeDir: -1,
        surrenderTimer: 0,
        bubbleText: null,
        bubbleTimer: 0,
        bubbleColor: "#fde047",
        tugTimer: 0,
        tugCutCooldown: 0,
        cryTimer: 0,
        cryPhase: 0,
        tearCooldown: 0,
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
        tentativas: 0,
        control: null,
        screenX: 0,
        drawn: false,
        charHeight: 28,
        jumpOffset: 0,
        jumpVel: 0,
        escapeTimer: 0,
        escapeDir: -1,
        surrenderTimer: 0,
        bubbleText: null,
        bubbleTimer: 0,
        bubbleColor: "#fde047",
        tugTimer: 0,
        tugCutCooldown: 0,
        cryTimer: 0,
        cryPhase: 0,
        tearCooldown: 0,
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
        tentativas: 0,
        control: null,
        screenX: 0,
        drawn: false,
        charHeight: 26,
        jumpOffset: 0,
        jumpVel: 0,
        escapeTimer: 0,
        escapeDir: 1,
        surrenderTimer: 0,
        bubbleText: null,
        bubbleTimer: 0,
        bubbleColor: "#fde047",
        tugTimer: 0,
        tugCutCooldown: 0,
        cryTimer: 0,
        cryPhase: 0,
        tearCooldown: 0,
      },
      {
        id: "center-walker",
        side: "bottom",
        t: 0.3,
        dir: 1,
        speed: 0.05,
        stridePhase: 3.1,
        scale: 0.9,
        accentColor: "#34d399",
        kiteIndex: 4,
        tugIntensity: 0,
        tugPhase: 0,
        reeling: false,
        tentativas: 0,
        control: null,
        screenX: 0,
        drawn: false,
        charHeight: 25,
        jumpOffset: 0,
        jumpVel: 0,
        escapeTimer: 0,
        escapeDir: 1,
        surrenderTimer: 0,
        bubbleText: null,
        bubbleTimer: 0,
        bubbleColor: "#fde047",
        tugTimer: 0,
        tugCutCooldown: 0,
        cryTimer: 0,
        cryPhase: 0,
        tearCooldown: 0,
      },
    ];

    const relo: ReloDuelState = {
      phase: "cooldown",
      timer: 4.8,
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
    const tears: TearParticle[] = [];
    const callouts: FloatingCallout[] = [];

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;

    // Game control state
    let p1RunnerId: string | null = null;
    let p2RunnerId: string | null = null;
    let p1Score = 0;
    let p2Score = 0;
    let mouseX = 0;
    let mouseY = 0;
    let hasMouseMoved = false;
    let p1TargetKiteY = 80;
    let lastCursorUi: "default" | "pointer" | "crosshair" = "default";
    const keysDown = new Set<string>();

    const syncHud = () => {
      setHudState({
        p1Active: p1RunnerId !== null,
        p2Active: p2RunnerId !== null,
        p1Score,
        p2Score,
      });
    };

    const updateCursorUi = (next: "default" | "pointer" | "crosshair") => {
      if (lastCursorUi !== next) {
        lastCursorUi = next;
        setCursorMode(next);
      }
    };

    const spawnSparkBurst = (x: number, y: number, count: number) => {
      const colors = ["#ffffff", "#fde047", "#22d3ee", "#fb923c"];
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 34 + Math.random() * 94;
        sparks.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 14,
          life: 0,
          maxLife: 0.3 + Math.random() * 0.34,
          color: colors[i % colors.length],
          size: 1.3 + Math.random() * 1.7,
        });
      }
      if (sparks.length > 56) {
        sparks.splice(0, sparks.length - 56);
      }
    };

    const spawnCallout = (x: number, y: number, text: string, color: string) => {
      callouts.push({
        x: clamp(x, 54, Math.max(54, width - 54)),
        y: clamp(y, 28, Math.max(28, height - 34)),
        text,
        color,
        life: 0,
        maxLife: 1.35,
      });
      if (callouts.length > 10) {
        callouts.shift();
      }
    };

    const triggerReloCut = (winnerIdx: number, loserIdx: number, sparkX: number, sparkY: number) => {
      const loser = kites[loserIdx];
      const loserRunner = runners.find((r) => r.kiteIndex === loserIdx);
      const winnerRunner = runners.find((r) => r.kiteIndex === winnerIdx);
      if (!loser || loser.mode === "cut_reeling" || loser.mode === "stashed") return;

      const kSize = clamp(Math.min(width * 0.08, height * 0.085), 11, 22) * loser.cfg.sizeFactor;
      const outDir = loser.x < width * 0.5 ? -1 : 1;

      cutKites.push({
        x: loser.x,
        y: loser.y,
        vx: outDir * (34 + Math.random() * 24),
        vy: -16,
        tilt: loser.tilt,
        spinSpeed: outDir * (1.7 + Math.random() * 1.3),
        size: kSize,
        palette: loser.palette,
        side: outDir < 0 ? "left" : "right",
        phase: loser.cfg.phase,
        tailLengthFactor: loser.cfg.tailLengthFactor,
        age: 0,
        maxAge: 7.5,
      });

      spawnSparkBurst(sparkX, sparkY, 18);

      // Pontuação e callout de Relo
      if (winnerRunner?.control === "p1") {
        p1Score += 1;
        syncHud();
        spawnCallout(sparkX, sparkY - 10, "RELO! +1", "#22d3ee");
      } else if (winnerRunner?.control === "p2") {
        p2Score += 1;
        syncHud();
        spawnCallout(sparkX, sparkY - 10, "RELO! +1", "#facc15");
      } else {
        spawnCallout(sparkX, sparkY - 10, "RELO!", "#fde047");
      }

      loser.mode = "cut_reeling";
      loser.reelProgress = 0;
      loser.cutPointX = sparkX;
      loser.cutPointY = sparkY;

      // Bonequinho perdedor cai sentado/deitado chorando e esperneando por 3 segundos!
      if (loserRunner) {
        loserRunner.cryTimer = 3.0;
        loserRunner.cryPhase = 0;
        loserRunner.tearCooldown = 0;
        loserRunner.tugTimer = 0;
        loserRunner.escapeTimer = 0;
        loserRunner.bubbleText = "BUÁÁ!";
        loserRunner.bubbleTimer = 3.0;
        loserRunner.bubbleColor = "#38bdf8";
      }
    };

    const releaseAllPlayers = () => {
      for (const r of runners) {
        if (r.control !== null) {
          r.control = null;
          r.tentativas = 0;
          r.tugTimer = 0;
          r.surrenderTimer = 0;
          if (r.id === "center-walker" && kites[r.kiteIndex]) {
            kites[r.kiteIndex].mode = "stashed";
          }
          if (r.cryTimer <= 0) {
            r.bubbleText = "LIVRE!";
            r.bubbleTimer = 0.9;
            r.bubbleColor = "#34d399";
          }
        } else {
          r.tentativas = 0;
        }
      }
      p1RunnerId = null;
      p2RunnerId = null;
      p1Score = 0;
      p2Score = 0;
      updateCursorUi("default");
      syncHud();
    };

    releaseFnRef.current = releaseAllPlayers;

    const findHitRunner = (px: number, py: number): RunnerState | null => {
      const groundY = height - 4;
      let best: RunnerState | null = null;
      let bestDist = Infinity;

      for (const r of runners) {
        if (!r.drawn || r.control !== null || r.cryTimer > 0) continue;
        const dx = Math.abs(px - r.screenX);
        const topY = groundY - r.charHeight + r.jumpOffset - 26;
        const bottomY = groundY + 14;
        if (dx <= 34 && py >= topY && py <= bottomY) {
          const dist = dx + Math.abs(py - (groundY - r.charHeight * 0.5)) * 0.35;
          if (dist < bestDist) {
            bestDist = dist;
            best = r;
          }
        }
      }
      return best;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseX = e.clientX - rect.left;
      mouseY = e.clientY - rect.top;
      hasMouseMoved = true;

      if (p1RunnerId !== null) {
        p1TargetKiteY = mouseY;
        updateCursorUi("crosshair");
      } else {
        const hit = findHitRunner(mouseX, mouseY);
        updateCursorUi(hit ? "pointer" : "default");
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      mouseX = px;
      mouseY = py;
      hasMouseMoved = true;

      // Se Jogador 1 já está controlando um bonequinho -> Clique dá puxão rápido de linha ("relo")
      if (p1RunnerId !== null) {
        const p1Runner = runners.find((r) => r.id === p1RunnerId);
        if (p1Runner && p1Runner.cryTimer <= 0) {
          p1Runner.tugTimer = 0.48;
          p1Runner.tugPhase = 0;
          p1TargetKiteY = py;
        }
        return;
      }

      // Tentativa de capturar um bonequinho livre (2 escapadas antes do 3º clique!)
      const hit = findHitRunner(px, py);
      if (!hit) return;

      if (hit.tentativas === 0) {
        // 1º clique: assusta, dá pulinho com "OPA!" e foge rápido para o lado
        hit.tentativas = 1;
        hit.jumpVel = -185;
        hit.bubbleText = "OPA!";
        hit.bubbleTimer = 1.35;
        hit.bubbleColor = "#fde047";
        let awayDir: 1 | -1 = hit.screenX >= px ? 1 : -1;
        if (hit.screenX < 65) awayDir = 1;
        if (hit.screenX > width - 65) awayDir = -1;
        hit.escapeDir = awayDir;
        hit.dir = awayDir;
        hit.escapeTimer = 0.9;
      } else if (hit.tentativas === 1) {
        // 2º clique: dribla e corre rápido para o outro lado com "QUASE!"
        hit.tentativas = 2;
        hit.jumpVel = -150;
        hit.bubbleText = "QUASE!";
        hit.bubbleTimer = 1.35;
        hit.bubbleColor = "#fb923c";
        let dribbleDir: 1 | -1 = hit.escapeDir === 1 ? -1 : 1;
        if (hit.screenX < 65) dribbleDir = 1;
        if (hit.screenX > width - 65) dribbleDir = -1;
        hit.escapeDir = dribbleDir;
        hit.dir = dribbleDir;
        hit.escapeTimer = 0.95;
      } else {
        // 3º clique: cansa, levanta os braços, brilho ciano neon + "P1 (MOUSE)"
        hit.tentativas = 3;
        hit.control = "p1";
        hit.escapeTimer = 0;
        hit.surrenderTimer = 0.85;
        hit.bubbleText = null;
        hit.bubbleTimer = 0;
        p1RunnerId = hit.id;

        const linkedKite = kites[hit.kiteIndex];
        if (linkedKite) {
          if (linkedKite.mode === "stashed") {
            linkedKite.mode = "relaunch";
            linkedKite.relaunchProgress = 0;
            linkedKite.x = hit.screenX;
            linkedKite.y = Math.max(40, height * 0.65);
            linkedKite.initialized = true;
          }
          linkedKite.playerTargetX = px;
          linkedKite.playerTargetY = Math.min(linkedKite.y || height * 0.25, height * 0.45);
          p1TargetKiteY = linkedKite.playerTargetY;
        } else {
          p1TargetKiteY = Math.max(45, height * 0.26);
        }

        updateCursorUi("crosshair");
        syncHud();
      }
    };

    const claimP2Runner = (): RunnerState | null => {
      const p1Runner = p1RunnerId ? runners.find((r) => r.id === p1RunnerId) : null;
      const freeRunners = runners.filter(
        (r) => r.drawn && r.control === null && r.cryTimer <= 0
      );
      if (freeRunners.length === 0) return null;

      // Prefere um bonequinho livre que já esteja com pipa no lado oposto ao P1
      let chosen = freeRunners.find(
        (r) =>
          kites[r.kiteIndex]?.mode === "cruise" &&
          (!p1Runner || r.side !== p1Runner.side)
      );
      if (!chosen) {
        chosen = freeRunners.find((r) => kites[r.kiteIndex]?.mode !== "stashed") || freeRunners[0];
      }

      chosen.control = "p2";
      chosen.escapeTimer = 0;
      chosen.surrenderTimer = 0.7;
      chosen.bubbleText = null;
      chosen.bubbleTimer = 0;
      p2RunnerId = chosen.id;

      const linkedKite = kites[chosen.kiteIndex];
      if (linkedKite) {
        if (linkedKite.mode === "stashed") {
          linkedKite.mode = "relaunch";
          linkedKite.relaunchProgress = 0;
          linkedKite.x = chosen.screenX;
          linkedKite.y = Math.max(40, height * 0.65);
          linkedKite.initialized = true;
        }
        linkedKite.playerTargetX = linkedKite.x || chosen.screenX;
        linkedKite.playerTargetY = linkedKite.y || height * 0.28;
      }

      syncHud();
      return chosen;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      // NUNCA interceptar Enter (Enter deve continuar abrindo "INICIAR NOVA VENDA")
      if (e.key === "Enter") return;

      const k = e.key.toLowerCase();
      const isMoveKey =
        k === "arrowleft" ||
        k === "arrowright" ||
        k === "arrowup" ||
        k === "arrowdown" ||
        k === "w" ||
        k === "a" ||
        k === "s" ||
        k === "d";
      const isTugKey = e.key === " " || e.code === "Space" || e.key === "Shift";

      if (!isMoveKey && !isTugKey) return;

      if (k.startsWith("arrow") || e.key === " " || e.code === "Space") {
        e.preventDefault();
      }

      keysDown.add(k === " " ? "space" : k);

      let p2Runner = p2RunnerId ? runners.find((r) => r.id === p2RunnerId) || null : null;
      if (isMoveKey && !p2Runner) {
        p2Runner = claimP2Runner();
      }

      if (isTugKey && p2Runner && p2Runner.cryTimer <= 0 && !e.repeat) {
        p2Runner.tugTimer = 0.48;
        p2Runner.tugPhase = 0;
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysDown.delete(k === " " ? "space" : k);
    };

    const handleWindowBlur = () => {
      keysDown.clear();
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
      dpr = perfLite ? 1 : Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    const renderFrame = (dt: number) => {
      if (width < 40 || height < 40) return;

      const animateScene = !reduceMotion || p1RunnerId !== null || p2RunnerId !== null;
      const effDt = animateScene ? dt : 0;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const zone = measureExclusion();
      const outerMargin = width < 640 ? 8 : 18;
      const groundY = height - 4;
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

      // Atualiza máquina de estados do Relo automático entre pipas livres da IA
      if (animateScene) {
        relo.timer -= effDt;

        if (relo.phase === "cooldown" && relo.timer <= 0) {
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
            const r0 = runners.find((r) => r.kiteIndex === pair[0]);
            const r1 = runners.find((r) => r.kiteIndex === pair[1]);
            const bothFreeAndFlying =
              kites[pair[0]].mode === "cruise" &&
              kites[pair[1]].mode === "cruise" &&
              r0?.control === null &&
              r1?.control === null &&
              (r0?.cryTimer ?? 0) <= 0 &&
              (r1?.cryTimer ?? 0) <= 0;

            if (bothFreeAndFlying) {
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
          relo.sparkCooldown -= effDt;
          const rW = runners.find((r) => r.kiteIndex === relo.winnerIdx);
          const rL = runners.find((r) => r.kiteIndex === relo.loserIdx);
          if (rW?.control !== null || rL?.control !== null) {
            relo.phase = "cooldown";
            relo.timer = 6.0;
          } else if (relo.timer <= 0) {
            relo.phase = "clash";
            relo.timer = 1.05;
          }
        } else if (relo.phase === "clash") {
          relo.sparkCooldown -= effDt;
          const rW = runners.find((r) => r.kiteIndex === relo.winnerIdx);
          const rL = runners.find((r) => r.kiteIndex === relo.loserIdx);
          if (rW?.control !== null || rL?.control !== null) {
            relo.phase = "cooldown";
            relo.timer = 6.0;
          } else if (relo.timer <= 0) {
            triggerReloCut(
              relo.winnerIdx,
              relo.loserIdx,
              relo.sparkX || kites[relo.loserIdx].x,
              relo.sparkY || kites[relo.loserIdx].y
            );
            relo.phase = "aftermath";
            relo.timer = 2.6;
          }
        } else if (relo.phase === "aftermath" && relo.timer <= 0) {
          relo.phase = "cooldown";
          relo.timer = 8.0 + Math.random() * 4.0;
        }
      }

      // Atualiza temporizadores individuais de pipas (desbicar / recolher / relançar)
      if (animateScene) {
        for (const k of kites) {
          if (k.mode === "stashed") continue;
          const ownerRunner = runners.find((r) => r.kiteIndex === k.cfg.id);
          const isPlayerControlled = ownerRunner?.control !== null;

          if (k.mode === "cruise") {
            if (isPlayerControlled) {
              k.diveProgress = -1;
              continue;
            }
            const inActiveRelo =
              (relo.phase === "approach" || relo.phase === "clash") &&
              (k.cfg.id === relo.winnerIdx || k.cfg.id === relo.loserIdx);

            if (!inActiveRelo) {
              if (k.diveProgress >= 0) {
                k.diveProgress += effDt * 0.72;
                if (k.diveProgress >= 1) {
                  k.diveProgress = -1;
                  k.diveCooldown = 2.6 + Math.random() * 3.2;
                }
              } else {
                k.diveCooldown -= effDt;
                if (k.diveCooldown <= 0) {
                  k.diveProgress = 0;
                  k.diveDir = Math.random() > 0.5 ? 1 : -1;
                }
              }
            } else {
              k.diveProgress = -1;
            }
          } else if (k.mode === "cut_reeling") {
            // Aguarda enquanto o bonequinho estiver chorando no chão (3s) antes de subir nova pipa
            if (ownerRunner && ownerRunner.cryTimer > 0) {
              k.reelProgress = clamp(k.reelProgress + effDt * 0.55, 0, 1);
            } else {
              k.mode = "relaunch";
              k.relaunchProgress = 0;
              const nextPalIdx =
                (k.cfg.paletteIndex + 1 + Math.floor(Math.random() * 3)) % NEON_PALETTES.length;
              k.cfg.paletteIndex = nextPalIdx;
              k.palette = NEON_PALETTES[nextPalIdx];
            }
          } else if (k.mode === "relaunch") {
            k.relaunchProgress += effDt * 0.78;
            if (k.relaunchProgress >= 1) {
              k.mode = "cruise";
              k.relaunchProgress = 1;
              k.diveCooldown = 2.2 + Math.random() * 2.5;
            }
          }
        }
      }

      // Linha luminosa sutil de solo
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

      // Atualiza e desenha os bonequinhos
      const handPositions: Record<number, { handX: number; handY: number; rx: number }> = {};
      const runnerBubbleQueue: Array<{ x: number; y: number; text: string; color: string }> = [];
      const runnerTagQueue: Array<{ x: number; y: number; control: "p1" | "p2" }> = [];

      for (const r of runners) {
        const cw =
          r.side === "left"
            ? leftCorridorWidth
            : r.side === "right"
              ? rightCorridorWidth
              : width;

        const linkedKite = kites[r.kiteIndex];
        const isPlayer = r.control !== null;

        const challengerActiveInRelo =
          r.isChallenger &&
          linkedKite &&
          (linkedKite.mode !== "cruise" ||
            ((relo.phase === "approach" || relo.phase === "clash") && relo.side === r.side));

        const canShowChallenger = isPlayer || cw >= 105 || (cw >= 34 && challengerActiveInRelo);
        if (r.isChallenger && !canShowChallenger) {
          r.drawn = false;
          continue;
        }

        // Atualiza timers de jogo do bonequinho
        if (animateScene) {
          if (r.bubbleTimer > 0) {
            r.bubbleTimer = Math.max(0, r.bubbleTimer - effDt);
            if (r.bubbleTimer === 0) r.bubbleText = null;
          }
          if (r.surrenderTimer > 0) {
            r.surrenderTimer = Math.max(0, r.surrenderTimer - effDt);
          }
          if (r.tugTimer > 0) {
            r.tugTimer = Math.max(0, r.tugTimer - effDt);
          }
          if (r.tugCutCooldown > 0) {
            r.tugCutCooldown = Math.max(0, r.tugCutCooldown - effDt);
          }

          // Pulo físico (no 1º e 2º clique!)
          if (r.jumpOffset < 0 || r.jumpVel < 0) {
            r.jumpOffset += r.jumpVel * effDt;
            r.jumpVel += 640 * effDt;
            if (r.jumpOffset >= 0) {
              r.jumpOffset = 0;
              r.jumpVel = 0;
            }
          }

          // Choro e esperneio por 3 segundos
          if (r.cryTimer > 0) {
            r.cryTimer = Math.max(0, r.cryTimer - effDt);
            r.cryPhase += effDt;
            r.tearCooldown -= effDt;
            if (r.tearCooldown <= 0) {
              r.tearCooldown = 0.085;
              const charH = baseCharH * r.scale;
              const s = charH / 30;
              const eyeBaseX = r.screenX - 8.5 * s;
              const eyeBaseY = groundY - 12 * s;
              for (const sideSign of [-1, 1]) {
                tears.push({
                  x: eyeBaseX + sideSign * 2 * s,
                  y: eyeBaseY,
                  vx: sideSign * (24 + Math.random() * 34) - 10,
                  vy: -(48 + Math.random() * 44),
                  life: 0,
                  maxLife: 0.72,
                  size: 1.9 + Math.random() * 1.4,
                });
              }
            }
          }
        }

        // Posicionamento horizontal
        let rx = r.screenX;
        let canDrawRunner = true;

        if (r.cryTimer > 0) {
          // Fica caído no mesmo lugar chorando e esperneando
          rx = clamp(r.screenX || width * 0.5, outerMargin + 16, width - outerMargin - 16);
        } else if (r.control === "p1") {
          const minX = outerMargin + 16;
          const maxX = width - outerMargin - 16;
          const targetX = hasMouseMoved ? clamp(mouseX, minX, maxX) : clamp(r.screenX || width * 0.35, minX, maxX);
          const diff = targetX - (r.screenX || targetX);
          if (animateScene) {
            const step = clamp(diff, -340 * effDt, 340 * effDt);
            rx = clamp((r.screenX || targetX) + step, minX, maxX);
            if (Math.abs(diff) > 3) {
              r.dir = diff >= 0 ? 1 : -1;
              r.stridePhase += effDt * 11;
            }
          } else {
            rx = targetX;
          }
        } else if (r.control === "p2") {
          const minX = outerMargin + 16;
          const maxX = width - outerMargin - 16;
          const moveLeft = keysDown.has("arrowleft") || keysDown.has("a");
          const moveRight = keysDown.has("arrowright") || keysDown.has("d");
          const moveUp = keysDown.has("arrowup") || keysDown.has("w");
          const moveDown = keysDown.has("arrowdown") || keysDown.has("s");
          const hAxis = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);
          const vAxis = (moveDown ? 1 : 0) - (moveUp ? 1 : 0);

          rx = clamp(r.screenX || width * 0.65, minX, maxX);
          if (animateScene) {
            if (hAxis !== 0) {
              rx = clamp(rx + hAxis * 280 * effDt, minX, maxX);
              r.dir = hAxis > 0 ? 1 : -1;
              r.stridePhase += effDt * 11;
              if (linkedKite) {
                linkedKite.playerTargetX = clamp(
                  linkedKite.playerTargetX + hAxis * 320 * effDt,
                  outerMargin + 16,
                  width - outerMargin - 16
                );
              }
            }
            if (vAxis !== 0 && linkedKite) {
              linkedKite.playerTargetY = clamp(
                linkedKite.playerTargetY + vAxis * 255 * effDt,
                22,
                Math.max(40, groundY - 62)
              );
            }
          }
        } else if (r.escapeTimer > 0) {
          // Fuga rápida das 2 tentativas iniciais!
          const minX = outerMargin + 18;
          const maxX = width - outerMargin - 18;
          if (animateScene) {
            r.escapeTimer = Math.max(0, r.escapeTimer - effDt);
            rx = (r.screenX || width * 0.5) + r.escapeDir * 245 * effDt;
            if (rx >= maxX) {
              rx = maxX;
              r.escapeDir = -1;
              r.dir = -1;
            } else if (rx <= minX) {
              rx = minX;
              r.escapeDir = 1;
              r.dir = 1;
            }
            r.stridePhase += effDt * 16;
          }
        } else if (r.side === "left" || r.side === "right") {
          const cMin = r.side === "left" ? leftCorridorMin : rightCorridorMin;
          if (cw < 18) {
            canDrawRunner = false;
          } else {
            const pad = Math.min(12, cw * 0.14);
            if (animateScene) {
              const isReloActor =
                linkedKite &&
                (relo.phase === "approach" || relo.phase === "clash") &&
                (linkedKite.cfg.id === relo.winnerIdx || linkedKite.cfg.id === relo.loserIdx);

              if (isReloActor) {
                const desiredT = r.isChallenger ? 0.85 : 0.18;
                const diff = desiredT - r.t;
                r.t += diff * clamp(effDt * 2.2, 0, 1);
                r.dir = diff >= 0 ? 1 : -1;
                r.stridePhase += effDt * 7.8;
              } else {
                r.t += r.dir * r.speed * effDt;
                if (r.t >= 0.96) {
                  r.t = 0.96;
                  r.dir = -1;
                } else if (r.t <= 0.04) {
                  r.t = 0.04;
                  r.dir = 1;
                }
                r.stridePhase += effDt * 6.8;
              }
            }
            rx = cMin + pad + r.t * Math.max(0, cw - pad * 2);
          }
        } else {
          if (animateScene) {
            r.t += r.dir * r.speed * effDt;
            if (r.t >= 1) {
              r.t = 1;
              r.dir = -1;
            } else if (r.t <= 0) {
              r.t = 0;
              r.dir = 1;
            }
            r.stridePhase += effDt * 6.0;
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

        if (!canDrawRunner) {
          r.drawn = false;
          continue;
        }

        r.screenX = rx;
        r.drawn = true;
        const charHeight = baseCharH * r.scale;
        r.charHeight = charHeight;

        const runnerAccent =
          r.control === "p1"
            ? "#22d3ee"
            : r.control === "p2"
              ? "#facc15"
              : linkedKite && linkedKite.mode !== "stashed"
                ? linkedKite.palette.primaryColor
                : r.accentColor;

        if (r.cryTimer > 0) {
          const { headX, headY } = drawCryingRunner(
            ctx,
            rx,
            groundY,
            charHeight,
            r.cryPhase,
            runnerAccent
          );
          if (r.bubbleText) {
            runnerBubbleQueue.push({
              x: headX,
              y: headY - 12,
              text: r.bubbleText,
              color: r.bubbleColor,
            });
          }
          if (r.control) {
            runnerTagQueue.push({
              x: rx,
              y: headY - (r.bubbleText ? 36 : 12),
              control: r.control,
            });
          }
          continue;
        }

        // Define se este bonequinho está em ação de puxar ("desbicar" / "relo") ou recolhendo linha
        let targetTug = 0;
        let isReeling = false;
        if (r.tugTimer > 0) {
          targetTug = 1.1;
        } else if (linkedKite && linkedKite.mode !== "stashed") {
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

        if (animateScene) {
          r.tugIntensity = lerp(r.tugIntensity, targetTug, clamp(effDt * 10, 0, 1));
          if (r.tugIntensity > 0.05 || isReeling) {
            r.tugPhase += effDt * (isReeling ? 16.5 : 16.0);
          }
        }
        r.reeling = isReeling;

        const holdingKite =
          linkedKite !== null &&
          linkedKite.mode !== "stashed" &&
          linkedKite.mode !== "cut_reeling";

        const { handX, handY, headY } = drawRunner(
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
          r.reeling,
          r.jumpOffset,
          r.surrenderTimer > 0,
          r.control
        );

        if (r.bubbleText) {
          runnerBubbleQueue.push({
            x: rx,
            y: headY - 12,
            text: r.bubbleText,
            color: r.bubbleColor,
          });
        }
        if (r.control) {
          runnerTagQueue.push({
            x: rx,
            y: headY - (r.bubbleText ? 34 : 11),
            control: r.control,
          });
        }

        if (linkedKite) {
          handPositions[r.kiteIndex] = { handX, handY, rx };
        }
      }

      // Armazena as curvas de todas as linhas ativas em voo para detectar Relo
      const activeFlightLines: Record<
        number,
        { x1: number; y1: number; cx: number; cy: number; x2: number; y2: number; kiteSize: number }
      > = {};

      // Atualiza e desenha cada pipa
      for (const k of kites) {
        if (k.mode === "stashed") continue;
        const ownerRunner = runners.find((r) => r.kiteIndex === k.cfg.id);
        if (!ownerRunner || ownerRunner.cryTimer > 0) continue;

        const hand = handPositions[k.cfg.id];
        if (!hand) continue;

        const isPlayerControlled = ownerRunner.control !== null;
        const cw = k.cfg.side === "left" ? leftCorridorWidth : rightCorridorWidth;
        if (!isPlayerControlled && cw < 24) continue;

        const refW = isPlayerControlled ? Math.min(width * 0.35, 300) : cw;
        const kiteSize =
          clamp(Math.min(refW * 0.22, height * 0.085), 10.5, 22) * k.cfg.sizeFactor;

        const safeMinX = isPlayerControlled
          ? outerMargin + kiteSize * 1.15
          : (k.cfg.side === "left" ? leftCorridorMin : rightCorridorMin) + kiteSize * 1.1;
        const safeMaxX = isPlayerControlled
          ? width - outerMargin - kiteSize * 1.15
          : (k.cfg.side === "left" ? leftCorridorMax : rightCorridorMax) - kiteSize * 1.25;
        const spanX = Math.max(4, safeMaxX - safeMinX);

        let targetX = 0;
        let targetY = 0;
        let targetTilt = 0;

        if (ownerRunner.control === "p1") {
          const desiredX = hasMouseMoved ? mouseX : hand.handX;
          const desiredY = hasMouseMoved ? p1TargetKiteY : height * 0.25;
          const swayX = Math.sin(elapsed * 2.1 + k.cfg.phase) * 5;
          const swayY = Math.cos(elapsed * 2.4 + k.cfg.phase) * 4;
          targetX = clamp(desiredX + swayX, safeMinX, safeMaxX);
          targetY = clamp(
            desiredY + swayY,
            kiteSize * 1.35 + 6,
            Math.max(kiteSize * 1.8 + 10, hand.handY - 38)
          );
          const whipBoost = ownerRunner.tugTimer > 0 ? Math.sin(elapsed * 26) * 0.55 : 0;
          targetTilt = clamp((targetX - k.x) * 0.015, -0.85, 0.85) + whipBoost;
        } else if (ownerRunner.control === "p2") {
          const swayX = Math.sin(elapsed * 2.1 + k.cfg.phase) * 5;
          const swayY = Math.cos(elapsed * 2.4 + k.cfg.phase) * 4;
          targetX = clamp(k.playerTargetX + swayX, safeMinX, safeMaxX);
          targetY = clamp(
            k.playerTargetY + swayY,
            kiteSize * 1.35 + 6,
            Math.max(kiteSize * 1.8 + 10, hand.handY - 38)
          );
          const whipBoost = ownerRunner.tugTimer > 0 ? Math.sin(elapsed * 26) * 0.55 : 0;
          targetTilt = clamp((targetX - k.x) * 0.015, -0.85, 0.85) + whipBoost;
        } else {
          const cMin = k.cfg.side === "left" ? leftCorridorMin : rightCorridorMin;
          const cMax = k.cfg.side === "left" ? leftCorridorMax : rightCorridorMax;
          const baseTargetX =
            k.cfg.side === "left"
              ? cMax - cw * k.cfg.corridorXRatio
              : cMin + cw * k.cfg.corridorXRatio;

          const swayX =
            Math.sin(elapsed * k.cfg.floatSpeed + k.cfg.phase) * clamp(cw * 0.06, 2.5, 13);
          const swayY =
            Math.cos(elapsed * (k.cfg.floatSpeed * 1.15) + k.cfg.phase) *
            clamp(height * 0.03, 2.5, 9);

          targetX = clamp(baseTargetX + swayX, safeMinX, safeMaxX);
          targetY = clamp(
            height * k.cfg.altitudeRatio + swayY,
            kiteSize * 1.35 + 6,
            Math.max(kiteSize * 1.6 + 10, hand.handY - 58)
          );
          targetTilt =
            (k.cfg.side === "left" ? -0.18 : 0.18) +
            Math.sin(elapsed * k.cfg.floatSpeed * 1.3 + k.cfg.phase) * 0.12;

          if (k.mode === "cruise" && k.diveProgress >= 0) {
            const u = k.diveProgress;
            if (u < 0.42) {
              const p = easeInOutCubic(u / 0.42);
              const diveDepth = clamp(height * 0.24, 34, 88);
              const diveShift = k.diveDir * clamp(spanX * 0.28, 12, 52);
              targetX = clamp(targetX + diveShift * p, safeMinX, safeMaxX);
              targetY = clamp(
                targetY + diveDepth * p,
                kiteSize * 1.35 + 6,
                Math.max(kiteSize * 1.8 + 12, hand.handY - 34)
              );
              targetTilt = k.diveDir * (1.28 * Math.sin(p * Math.PI * 0.72));
            } else {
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
        }

        // Durante puxão rápido do jogador, dá um tranco ágil na pipa ("desbicada de relo")
        if (ownerRunner.tugTimer > 0) {
          targetY = Math.max(kiteSize * 1.4 + 6, targetY - 18);
        }

        if (k.mode === "relaunch") {
          const p = easeInOutCubic(clamp(k.relaunchProgress, 0, 1));
          const launchStartX = clamp(hand.handX + (k.cfg.side === "left" ? -8 : 8), safeMinX, safeMaxX);
          const launchStartY = hand.handY - 14;
          targetX = lerp(launchStartX, targetX, p);
          targetY = lerp(launchStartY, targetY, p);
          targetTilt = lerp(k.cfg.side === "left" ? -0.45 : 0.45, targetTilt, p);
        }

        if (!k.initialized) {
          k.x = targetX;
          k.y = targetY;
          k.prevX = targetX;
          k.prevY = targetY;
          k.tilt = targetTilt;
          k.initialized = true;
        } else if (animateScene) {
          const followRate = clamp(effDt * (isPlayerControlled ? 12.5 : 7.5), 0, 1);
          k.prevX = k.x;
          k.prevY = k.y;
          k.x = clamp(lerp(k.x, targetX, followRate), safeMinX, safeMaxX);
          k.y = lerp(k.y, targetY, followRate);
          k.tilt = lerp(k.tilt, targetTilt, clamp(effDt * 9.5, 0, 1));

          const instVx = (k.x - k.prevX) / Math.max(effDt, 0.008);
          const instVy = (k.y - k.prevY) / Math.max(effDt, 0.008);
          k.vx = lerp(k.vx, instVx, clamp(effDt * 9, 0, 1));
          k.vy = lerp(k.vy, instVy, clamp(effDt * 9, 0, 1));
        }

        if (k.mode === "cut_reeling") {
          continue;
        }

        const attachX = k.x;
        const attachY = k.y + kiteSize * 0.25;
        const isTugging = ownerRunner.tugTimer > 0 || k.diveProgress >= 0;
        const bowFactor = isTugging ? 3 : 11;
        const midX =
          (hand.handX + attachX) * 0.5 +
          (attachX < hand.handX ? -bowFactor * 0.55 : bowFactor * 0.55);
        const midY = (hand.handY + attachY) * 0.5 + bowFactor;

        activeFlightLines[k.cfg.id] = {
          x1: hand.handX,
          y1: hand.handY,
          cx: midX,
          cy: midY,
          x2: attachX,
          y2: attachY,
          kiteSize,
        };

        const lineColor =
          ownerRunner.control === "p1"
            ? "#22d3ee"
            : ownerRunner.control === "p2"
              ? "#facc15"
              : k.palette.primaryColor;
        const lineGlow =
          ownerRunner.control === "p1"
            ? "rgba(34, 211, 238, 0.45)"
            : ownerRunner.control === "p2"
              ? "rgba(250, 204, 21, 0.45)"
              : k.palette.glowColor;

        drawNeonLine(
          ctx,
          hand.handX,
          hand.handY,
          midX,
          midY,
          attachX,
          attachY,
          lineColor,
          lineGlow,
          ownerRunner.tugTimer > 0 ? 1.85 : isCompact ? 1.0 : 1.25,
          ownerRunner.tugTimer > 0 ? 0.98 : 0.84
        );

        drawKite(
          ctx,
          k.x,
          k.y,
          kiteSize,
          k.tilt,
          elapsed,
          k.palette,
          k.x < width * 0.5 ? "left" : "right",
          k.cfg.phase,
          k.cfg.tailLengthFactor,
          k.vx,
          k.vy,
          k.mode === "relaunch" ? clamp(0.4 + k.relaunchProgress * 0.6, 0, 1) : 1,
          ownerRunner.control
        );
      }

      // 1) Verifica RELO acionado pelo puxão dos jogadores (Mouse clique = P1, Espaço/Shift = P2)
      if (animateScene) {
        for (const playerRunner of runners) {
          if (
            !playerRunner.control ||
            playerRunner.tugTimer <= 0 ||
            playerRunner.tugCutCooldown > 0 ||
            playerRunner.cryTimer > 0
          ) {
            continue;
          }
          const myLine = activeFlightLines[playerRunner.kiteIndex];
          if (!myLine) continue;

          for (const [otherIdStr, otherLine] of Object.entries(activeFlightLines)) {
            const otherIdx = Number(otherIdStr);
            if (otherIdx === playerRunner.kiteIndex) continue;

            const otherRunner = runners.find((r) => r.kiteIndex === otherIdx);
            if (!otherRunner || otherRunner.cryTimer > 0) continue;

            const hit = findCurveIntersection(myLine, otherLine);
            if (hit) {
              // Se o outro jogador também estiver puxando exatamente ao mesmo tempo, resolve por maior tempo restante de puxão
              if (otherRunner.tugTimer > playerRunner.tugTimer + 0.03) {
                triggerReloCut(otherIdx, playerRunner.kiteIndex, hit.x, hit.y);
                otherRunner.tugCutCooldown = 0.55;
              } else {
                triggerReloCut(playerRunner.kiteIndex, otherIdx, hit.x, hit.y);
                playerRunner.tugCutCooldown = 0.55;
              }
              break;
            }
          }
        }
      }

      // 2) Faíscas do relo automático entre pipas da IA
      if (relo.phase === "approach" || relo.phase === "clash") {
        const lineA = activeFlightLines[relo.winnerIdx];
        const lineB = activeFlightLines[relo.loserIdx];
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

            if (animateScene && relo.sparkCooldown <= 0) {
              spawnSparkBurst(hit.x, hit.y, relo.phase === "clash" ? 5 : 2);
              relo.sparkCooldown = relo.phase === "clash" ? 0.14 : 0.28;
            }
          } else if (relo.phase === "clash" && relo.hasCrossed) {
            drawReloSpark(ctx, relo.sparkX, relo.sparkY, elapsed, 0.8);
          }
        }
      }

      // 3) Pipas cortadas voando soltas + captura no ar ("LAÇOU! +2")
      for (let i = cutKites.length - 1; i >= 0; i--) {
        const ck = cutKites[i];
        if (animateScene) {
          ck.age += effDt;
          const driftTargetVx = Math.sin(elapsed * 0.9 + ck.phase) * 38;
          ck.vx = lerp(ck.vx, driftTargetVx, clamp(effDt * 0.65, 0, 1));
          ck.vy = lerp(ck.vy, 16 + Math.sin(elapsed * 2.2 + ck.phase) * 14, clamp(effDt * 1.1, 0, 1));
          ck.x += ck.vx * effDt;
          ck.y += ck.vy * effDt;
          ck.tilt += ck.spinSpeed * effDt;
        }

        // Verifica se alguma pipa de P1 ou P2 encostou nesta pipa solta no ar!
        let wasCaught = false;
        if (animateScene && ck.age >= 0.25) {
          for (const pr of runners) {
            if (!pr.control || pr.cryTimer > 0) continue;
            const pk = kites[pr.kiteIndex];
            const pkLine = activeFlightLines[pr.kiteIndex];
            if (!pk || !pkLine || (pk.mode !== "cruise" && pk.mode !== "relaunch")) continue;

            const dist = Math.hypot(pk.x - ck.x, pk.y - ck.y);
            if (dist <= pkLine.kiteSize + ck.size + 12) {
              wasCaught = true;
              spawnSparkBurst(ck.x, ck.y, 16);
              if (pr.control === "p1") {
                p1Score += 2;
                spawnCallout(ck.x, ck.y - 8, "LAÇOU! +2", "#22d3ee");
              } else {
                p2Score += 2;
                spawnCallout(ck.x, ck.y - 8, "LAÇOU! +2", "#facc15");
              }
              syncHud();
              break;
            }
          }
        }

        if (wasCaught) {
          cutKites.splice(i, 1);
          continue;
        }

        const fadeOut = clamp(1 - Math.max(0, ck.age - (ck.maxAge - 1.8)) / 1.8, 0, 1);
        const offScreen =
          ck.x < -60 || ck.x > width + 60 || ck.y > height + 60 || ck.age >= ck.maxAge;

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

      // 4) Gotinhas azuis de lágrima do bonequinho chorando
      for (let i = tears.length - 1; i >= 0; i--) {
        const tp = tears[i];
        if (animateScene) {
          tp.life += effDt;
          tp.x += tp.vx * effDt;
          tp.y += tp.vy * effDt;
          tp.vy += 220 * effDt;
        }
        const alpha = clamp(1 - tp.life / tp.maxLife, 0, 1);
        if (alpha <= 0.04 || tp.y > groundY + 4) {
          tears.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#38bdf8";
        ctx.strokeStyle = "#bae6fd";
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, tp.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      // 5) Faíscas do relo
      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        if (animateScene) {
          sp.life += effDt;
          sp.x += sp.vx * effDt;
          sp.y += sp.vy * effDt;
          sp.vy += 65 * effDt;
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

      // 6) Etiquetas P1/P2 e balões de fala ("OPA!", "QUASE!", "BUÁÁ!") acima de tudo
      for (const tag of runnerTagQueue) {
        drawPlayerTag(ctx, tag.x, tag.y, tag.control, width);
      }
      for (const b of runnerBubbleQueue) {
        drawSpeechBubble(ctx, b.x, b.y, b.text, b.color, width);
      }

      // 7) Callouts flutuantes ("RELO! +1", "LAÇOU! +2")
      for (let i = callouts.length - 1; i >= 0; i--) {
        const c = callouts[i];
        if (animateScene) {
          c.life += effDt;
          c.y -= 26 * effDt;
        }
        const alpha = clamp(1 - c.life / c.maxLife, 0, 1);
        if (alpha <= 0.02) {
          callouts.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = "900 13px ui-sans-serif, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.shadowColor = c.color;
        ctx.shadowBlur = 12;
        ctx.fillStyle = "#040c1d";
        ctx.fillText(c.text, c.x + 1, c.y + 1);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, c.x, c.y);
        ctx.restore();
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      elapsed += dt;
      renderFrame(dt);
      rafId = requestAnimationFrame(tick);
    };

    const handleMotionPrefChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
    });
    ro.observe(container);
    if (logoRef.current) ro.observe(logoRef.current);

    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleWindowBlur);
    reducedMotionQuery.addEventListener("change", handleMotionPrefChange);

    lastTs = performance.now();
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener("pointermove", handlePointerMove);
      canvas.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleWindowBlur);
      reducedMotionQuery.removeEventListener("change", handleMotionPrefChange);
    };
  }, [logoRef]);

  const hasActivePlayer = hudState.p1Active || hudState.p2Active;

  return (
    <motion.div
      ref={containerRef}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.9, ease: "easeOut" }}
      className="pointer-events-auto absolute inset-x-0 top-0 -bottom-2.5 z-[15] overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        aria-label="Mini-jogo interativo de Pega-Pega e Relo de Pipa"
        className={`block w-full h-full pointer-events-auto ${
          cursorMode === "crosshair"
            ? "cursor-crosshair"
            : cursorMode === "pointer"
              ? "cursor-pointer"
              : "cursor-default"
        }`}
      />

      {hasActivePlayer && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-1.5 right-2 sm:right-3 z-30 flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[#040c1d]/88 border border-cyan-400/45 backdrop-blur-md shadow-[0_6px_20px_rgba(0,0,0,0.55),0_0_14px_rgba(34,211,238,0.2)] text-xs font-black tracking-tight"
        >
          <div className="flex items-center gap-2 tabular-nums">
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.9)]" />
              P1: {hudState.p1Score}
            </span>
            <span className="text-slate-500">|</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_6px_rgba(250,204,21,0.9)]" />
              P2: {hudState.p2Score}
            </span>
          </div>

          <button
            type="button"
            onClick={handleReleaseClick}
            className="ml-1 px-2.5 py-1 rounded-full bg-slate-800/90 hover:bg-rose-500/25 text-slate-200 hover:text-rose-200 border border-slate-600/70 hover:border-rose-400/60 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer active:scale-95"
          >
            Liberar Bonequinho
          </button>
        </div>
      )}
    </motion.div>
  );
};
