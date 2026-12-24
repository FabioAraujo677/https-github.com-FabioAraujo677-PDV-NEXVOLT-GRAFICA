import React, { useMemo, useState } from "react";
import { isPerfLiteDevice } from "../utils/perfMode";

export interface Donut3DSlice {
  id: "entrou" | "gastou" | "sobra";
  label: string;
  value: number;
  topColorStart: string;
  topColorEnd: string;
  sideColorDark: string;
  sideColorLight: string;
  glowColor: string;
  rimColor: string;
  displayValue?: number;
}

interface Donut3DChartProps {
  slices: Donut3DSlice[];
  formatBRL: (val: number) => string;
  centerLabel?: string;
  centerValue?: string;
  centerValueColor?: string;
}

interface ComputedArc {
  slice: Donut3DSlice;
  startAngle: number;
  endAngle: number;
  percentage: number;
  isFullCircle: boolean;
}

function polarPoint(cx: number, cy: number, rx: number, ry: number, angle: number) {
  return {
    x: cx + rx * Math.cos(angle),
    y: cy + ry * Math.sin(angle),
  };
}

function buildTopRingPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  irx: number,
  iry: number,
  start: number,
  end: number
): string {
  const delta = end - start;
  const largeArc = delta > Math.PI ? 1 : 0;
  const p1 = polarPoint(cx, cy, rx, ry, start);
  const p2 = polarPoint(cx, cy, rx, ry, end);
  const p3 = polarPoint(cx, cy, irx, iry, end);
  const p4 = polarPoint(cx, cy, irx, iry, start);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rx} ${ry} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${irx} ${iry} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    "Z",
  ].join(" ");
}

function buildExtrudedWallPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  depth: number,
  start: number,
  end: number
): string {
  const delta = end - start;
  const largeArc = delta > Math.PI ? 1 : 0;
  const p1 = polarPoint(cx, cy, rx, ry, start);
  const p2 = polarPoint(cx, cy, rx, ry, end);

  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rx} ${ry} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p2.x.toFixed(2)} ${(p2.y + depth).toFixed(2)}`,
    `A ${rx} ${ry} 0 ${largeArc} 0 ${p1.x.toFixed(2)} ${(p1.y + depth).toFixed(2)}`,
    "Z",
  ].join(" ");
}

function buildEndCapPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  irx: number,
  iry: number,
  depth: number,
  angle: number
): string {
  const outer = polarPoint(cx, cy, rx, ry, angle);
  const inner = polarPoint(cx, cy, irx, iry, angle);
  return [
    `M ${outer.x.toFixed(2)} ${outer.y.toFixed(2)}`,
    `L ${inner.x.toFixed(2)} ${inner.y.toFixed(2)}`,
    `L ${inner.x.toFixed(2)} ${(inner.y + depth).toFixed(2)}`,
    `L ${outer.x.toFixed(2)} ${(outer.y + depth).toFixed(2)}`,
    "Z",
  ].join(" ");
}

function intersectRange(
  start: number,
  end: number,
  min: number,
  max: number
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let k = -2; k <= 2; k++) {
    const shift = k * Math.PI * 2;
    const s = Math.max(start, min + shift);
    const e = Math.min(end, max + shift);
    if (e - s > 0.002) {
      out.push([s, e]);
    }
  }
  return out;
}

export const Donut3DChart: React.FC<Donut3DChartProps> = ({
  slices,
  formatBRL,
  centerLabel,
  centerValue,
  centerValueColor = "#fde047",
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const isLite = useMemo(() => isPerfLiteDevice(), []);

  const cx = 180;
  const cy = 100;
  const rx = 128;
  const ry = 72;
  const irx = 68;
  const iry = 38;
  const depth = 26;

  const positiveSlices = useMemo(
    () => slices.filter((s) => Number(s.value) > 0),
    [slices]
  );

  const totalValue = useMemo(
    () => positiveSlices.reduce((sum, s) => sum + Number(s.value), 0),
    [positiveSlices]
  );

  const arcs = useMemo<ComputedArc[]>(() => {
    if (totalValue <= 0 || positiveSlices.length === 0) return [];

    // Order slices so the visual layout puts Green on top/left, Red on bottom, Gold on right (matching reference)
    const gap = positiveSlices.length > 1 ? 0.065 : 0;
    const available = Math.PI * 2 - gap * positiveSlices.length;
    let currentAngle = -Math.PI * 0.92;

    return positiveSlices.map((slice) => {
      const ratio = Number(slice.value) / totalValue;
      const sweep = ratio * available;
      const startAngle = currentAngle;
      const endAngle = currentAngle + sweep;
      currentAngle = endAngle + gap;
      return {
        slice,
        startAngle,
        endAngle,
        percentage: ratio * 100,
        isFullCircle: positiveSlices.length === 1,
      };
    });
  }, [positiveSlices, totalValue]);

  const hoveredArc = arcs.find((a) => a.slice.id === hoveredId) || null;

  if (totalValue <= 0 || arcs.length === 0) {
    return (
      <div className="h-56 md:h-64 w-full flex flex-col items-center justify-center text-slate-400 font-mono text-xs border border-dashed border-slate-800 rounded-xl bg-slate-950/40 px-4 text-center">
        <span>Sem entradas ou gastos registrados neste período para exibir o gráfico 3D.</span>
      </div>
    );
  }

  return (
    <div className="relative w-full h-56 md:h-64 flex items-center justify-center select-none">
      <svg
        viewBox="0 0 360 222"
        className="w-full h-full max-w-[380px] overflow-visible"
        role="img"
        aria-label="Gráfico Rosca 3D: Dinheiro que entrou, gastos e sobra real"
      >
        <defs>
          {arcs.map(({ slice }) => (
            <React.Fragment key={`defs-${slice.id}`}>
              <linearGradient
                id={`d3d-top-${slice.id}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor={slice.topColorStart} />
                <stop offset="100%" stopColor={slice.topColorEnd} />
              </linearGradient>
              <linearGradient
                id={`d3d-side-${slice.id}`}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="0%"
              >
                <stop offset="0%" stopColor={slice.sideColorDark} />
                <stop offset="45%" stopColor={slice.sideColorLight} />
                <stop offset="100%" stopColor={slice.sideColorDark} />
              </linearGradient>
              <linearGradient
                id={`d3d-inner-${slice.id}`}
                x1="0%"
                y1="0%"
                x2="0%"
                y2="100%"
              >
                <stop offset="0%" stopColor={slice.sideColorDark} />
                <stop offset="100%" stopColor="#020617" stopOpacity="0.95" />
              </linearGradient>
            </React.Fragment>
          ))}

          {!isLite && (
            <>
              <radialGradient id="d3d-floor-shadow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="rgba(0,0,0,0.65)" />
                <stop offset="70%" stopColor="rgba(0,0,0,0.28)" />
                <stop offset="100%" stopColor="rgba(0,0,0,0)" />
              </radialGradient>
              <filter id="d3d-glow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </>
          )}
        </defs>

        {/* Soft ambient floor shadow beneath 3D ring */}
        <ellipse
          cx={cx}
          cy={cy + depth + 16}
          rx={rx * 1.02}
          ry={ry * 0.85}
          fill={isLite ? "rgba(0,0,0,0.32)" : "url(#d3d-floor-shadow)"}
        />

        {/* Layer 1: Inner visible walls (back half where sin < 0, i.e., [PI, 2*PI]) */}
        <g>
          {arcs.map((arc) => {
            const isHovered = hoveredId === arc.slice.id;
            const lift = isHovered ? -5 : 0;
            if (arc.isFullCircle) {
              return (
                <path
                  key={`inner-full-${arc.slice.id}`}
                  d={buildExtrudedWallPath(cx, cy + lift, irx, iry, depth, Math.PI, Math.PI * 2)}
                  fill={`url(#d3d-inner-${arc.slice.id})`}
                />
              );
            }
            const segs = intersectRange(arc.startAngle, arc.endAngle, Math.PI, Math.PI * 2);
            return segs.map(([s, e], i) => (
              <path
                key={`inner-${arc.slice.id}-${i}`}
                d={buildExtrudedWallPath(cx, cy + lift, irx, iry, depth, s, e)}
                fill={`url(#d3d-inner-${arc.slice.id})`}
                style={{ transition: "transform 180ms ease" }}
              />
            ));
          })}
        </g>

        {/* Layer 2: Radial end-cap thickness walls (gives solid sliced 3D block feel) */}
        <g>
          {!arcs[0]?.isFullCircle &&
            arcs.map((arc) => {
              const isHovered = hoveredId === arc.slice.id;
              const lift = isHovered ? -5 : 0;
              return (
                <React.Fragment key={`caps-${arc.slice.id}`}>
                  <path
                    d={buildEndCapPath(cx, cy + lift, rx, ry, irx, iry, depth, arc.startAngle)}
                    fill={arc.slice.sideColorDark}
                    opacity={0.92}
                  />
                  <path
                    d={buildEndCapPath(cx, cy + lift, rx, ry, irx, iry, depth, arc.endAngle)}
                    fill={arc.slice.sideColorLight}
                    opacity={0.85}
                  />
                </React.Fragment>
              );
            })}
        </g>

        {/* Layer 3: Outer front walls (front half where sin >= 0, i.e., [0, PI]) */}
        <g>
          {arcs.map((arc) => {
            const isHovered = hoveredId === arc.slice.id;
            const lift = isHovered ? -5 : 0;
            if (arc.isFullCircle) {
              return (
                <path
                  key={`outer-full-${arc.slice.id}`}
                  d={buildExtrudedWallPath(cx, cy + lift, rx, ry, depth, 0, Math.PI)}
                  fill={`url(#d3d-side-${arc.slice.id})`}
                  stroke={arc.slice.sideColorDark}
                  strokeWidth={0.8}
                />
              );
            }
            const segs = intersectRange(arc.startAngle, arc.endAngle, 0, Math.PI);
            return segs.map(([s, e], i) => (
              <path
                key={`outer-${arc.slice.id}-${i}`}
                d={buildExtrudedWallPath(cx, cy + lift, rx, ry, depth, s, e)}
                fill={`url(#d3d-side-${arc.slice.id})`}
                stroke={arc.slice.sideColorDark}
                strokeWidth={0.8}
                onMouseEnter={() => setHoveredId(arc.slice.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => setHoveredId((prev) => (prev === arc.slice.id ? null : arc.slice.id))}
                style={{ cursor: "pointer", transition: "opacity 180ms ease" }}
                opacity={hoveredId && !isHovered ? 0.65 : 1}
              />
            ));
          })}
        </g>

        {/* Layer 4: Glossy Top Faces */}
        <g filter={!isLite ? "url(#d3d-glow)" : undefined}>
          {arcs.map((arc) => {
            const isHovered = hoveredId === arc.slice.id;
            const lift = isHovered ? -5 : 0;

            if (arc.isFullCircle) {
              return (
                <g
                  key={`top-full-${arc.slice.id}`}
                  onMouseEnter={() => setHoveredId(arc.slice.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => setHoveredId((prev) => (prev === arc.slice.id ? null : arc.slice.id))}
                  style={{ cursor: "pointer" }}
                >
                  <path
                    d={[
                      `M ${cx - rx} ${cy + lift}`,
                      `A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy + lift}`,
                      `A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy + lift}`,
                      `M ${cx - irx} ${cy + lift}`,
                      `A ${irx} ${iry} 0 1 1 ${cx + irx} ${cy + lift}`,
                      `A ${irx} ${iry} 0 1 1 ${cx - irx} ${cy + lift}`,
                      "Z",
                    ].join(" ")}
                    fill={`url(#d3d-top-${arc.slice.id})`}
                    fillRule="evenodd"
                    stroke={arc.slice.rimColor}
                    strokeWidth={1.6}
                  />
                </g>
              );
            }

            return (
              <path
                key={`top-${arc.slice.id}`}
                d={buildTopRingPath(cx, cy + lift, rx, ry, irx, iry, arc.startAngle, arc.endAngle)}
                fill={`url(#d3d-top-${arc.slice.id})`}
                stroke={arc.slice.rimColor}
                strokeWidth={isHovered ? 2.4 : 1.5}
                strokeLinejoin="round"
                onMouseEnter={() => setHoveredId(arc.slice.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => setHoveredId((prev) => (prev === arc.slice.id ? null : arc.slice.id))}
                style={{
                  cursor: "pointer",
                  opacity: hoveredId && !isHovered ? 0.65 : 1,
                  transition: "opacity 180ms ease, stroke-width 180ms ease",
                }}
              />
            );
          })}
        </g>

        {/* Center hollow summary text */}
        {hoveredArc ? (
          <g pointerEvents="none">
            <text
              x={cx}
              y={cy + 3}
              textAnchor="middle"
              fill={hoveredArc.slice.rimColor}
              fontSize="10"
              fontWeight="800"
              letterSpacing="0.06em"
              className="uppercase"
            >
              {hoveredArc.slice.label.toUpperCase()}
            </text>
            <text
              x={cx}
              y={cy + 20}
              textAnchor="middle"
              fill="#ffffff"
              fontSize="13.5"
              fontWeight="900"
              fontFamily="monospace"
            >
              {formatBRL(hoveredArc.slice.displayValue ?? hoveredArc.slice.value)}
            </text>
            <text
              x={cx}
              y={cy + 33}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="monospace"
            >
              {hoveredArc.percentage.toFixed(1)}% do gráfico
            </text>
          </g>
        ) : centerLabel && centerValue ? (
          <g pointerEvents="none">
            <text
              x={cx}
              y={cy + 6}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="9.5"
              fontWeight="800"
              letterSpacing="0.08em"
              className="uppercase"
            >
              {centerLabel}
            </text>
            <text
              x={cx}
              y={cy + 24}
              textAnchor="middle"
              fill={centerValueColor}
              fontSize="14.5"
              fontWeight="900"
              fontFamily="monospace"
            >
              {centerValue}
            </text>
          </g>
        ) : null}
      </svg>
    </div>
  );
};

interface Bar3DShapeProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: any;
  colorScheme: "green" | "red" | "gold";
}

const BAR_PALETTES = {
  green: {
    topCap: "#86efac",
    leftHighlight: "#4ade80",
    mid: "#10b981",
    rightDark: "#047857",
    border: "#6ee7b7",
  },
  red: {
    topCap: "#fda4af",
    leftHighlight: "#fb7185",
    mid: "#ef4444",
    rightDark: "#9f1239",
    border: "#fda4af",
  },
  gold: {
    topCap: "#fef08a",
    leftHighlight: "#fde047",
    mid: "#f59e0b",
    rightDark: "#b45309",
    border: "#fde68a",
  },
};

export const Bar3DShape: React.FC<Bar3DShapeProps> = ({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  colorScheme,
}) => {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || Math.abs(height) < 1) {
    return null;
  }

  const isNegative = height < 0;
  const barH = Math.abs(height);
  const effectiveH = Math.max(barH, 3);
  const topY = isNegative ? y + height : y;
  const effectiveY = isNegative ? topY : topY - (effectiveH - barH);

  // Use red palette if a gold "sobra" bar is actually negative!
  const palette = colorScheme === "gold" && isNegative ? BAR_PALETTES.red : BAR_PALETTES[colorScheme];
  const r = Math.min(6, width / 3, effectiveH / 2);
  const depthX = Math.min(6, width * 0.22);
  const depthY = Math.min(5, Math.max(2.5, effectiveH * 0.14));

  const frontW = Math.max(width - depthX, 4);
  const gradId = `bar3d-${colorScheme}-${isNegative ? "neg" : "pos"}`;

  // Front face path (rounded top if positive, rounded bottom if negative)
  const frontPath = isNegative
    ? `M ${x} ${effectiveY} L ${x + frontW} ${effectiveY} L ${x + frontW} ${effectiveY + effectiveH - r} Q ${x + frontW} ${effectiveY + effectiveH} ${x + frontW - r} ${effectiveY + effectiveH} L ${x + r} ${effectiveY + effectiveH} Q ${x} ${effectiveY + effectiveH} ${x} ${effectiveY + effectiveH - r} Z`
    : `M ${x} ${effectiveY + effectiveH} L ${x} ${effectiveY + r} Q ${x} ${effectiveY} ${x + r} ${effectiveY} L ${x + frontW - r} ${effectiveY} Q ${x + frontW} ${effectiveY} ${x + frontW} ${effectiveY + r} L ${x + frontW} ${effectiveY + effectiveH} Z`;

  // 3D right side bevel
  const sidePath = `M ${x + frontW} ${effectiveY + (isNegative ? 0 : r)} L ${x + frontW + depthX} ${effectiveY - depthY + (isNegative ? 0 : r)} L ${x + frontW + depthX} ${effectiveY + effectiveH - depthY} L ${x + frontW} ${effectiveY + effectiveH} Z`;

  // 3D top cap bevel
  const topCapPath = `M ${x + (isNegative ? 0 : r * 0.4)} ${effectiveY} L ${x + depthX} ${effectiveY - depthY} L ${x + frontW + depthX} ${effectiveY - depthY} L ${x + frontW - (isNegative ? 0 : r * 0.2)} ${effectiveY} Z`;

  return (
    <g>
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor={palette.leftHighlight} />
          <stop offset="55%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.rightDark} />
        </linearGradient>
      </defs>

      {/* Right 3D shaded wall */}
      {effectiveH > 4 && (
        <path
          d={sidePath}
          fill={palette.rightDark}
          opacity={0.95}
        />
      )}

      {/* Top 3D bright glossy cap */}
      <path
        d={topCapPath}
        fill={palette.topCap}
        opacity={0.95}
      />

      {/* Main glossy front face */}
      <path
        d={frontPath}
        fill={`url(#${gradId})`}
        stroke={palette.border}
        strokeWidth={0.8}
        strokeOpacity={0.75}
      />

      {/* Vertical glossy highlight reflection strip on left */}
      {frontW > 8 && effectiveH > 8 && (
        <rect
          x={x + 2}
          y={effectiveY + (isNegative ? 2 : r + 1)}
          width={Math.max(2, frontW * 0.22)}
          height={Math.max(2, effectiveH - r - 4)}
          rx={1.5}
          fill="#ffffff"
          opacity={0.28}
        />
      )}
    </g>
  );
};
