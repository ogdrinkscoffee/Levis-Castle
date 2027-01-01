import { createContext, useContext, useId } from 'react';
import type { Color, PieceSymbol } from 'chess.js';
import type { PieceStyle } from '../core/storage';
import type { PiecePaletteColors } from '../core/themeTriads';
import {
  EXTERNAL_PIECE_SETS,
  type ExternalPieceKey,
  type ExternalPieceStyleId,
  type PieceColorRole,
  type PieceShadeKind,
} from './externalPieceSets';

export const PieceStyleContext = createContext<PieceStyle>('classic');

export function usePieceStyle(): PieceStyle {
  return useContext(PieceStyleContext);
}

export interface ChessPieceProps {
  readonly type: PieceSymbol;
  readonly color: Color;
  readonly className?: string;
  readonly palette?: PiecePaletteColors;
  readonly pieceStyle?: PieceStyle;
}

/**
 * Crisp inline SVG chess pieces supporting Classic, Royal, Chessnut, Kosal,
 * Fantasy, and Spatial styles. All styles share the exact same dynamic
 * 4-color theme palette, shared 3D lighting rig, and crescent-finial Kings.
 */
export function ChessPiece({
  type,
  color,
  className = 'h-[82%] w-[82%]',
  palette,
  pieceStyle,
}: ChessPieceProps) {
  const contextStyle = usePieceStyle();
  const activeStyle: PieceStyle = pieceStyle ?? contextStyle;
  const isWhite = color === 'w';
  const fill = palette
    ? isWhite
      ? palette.white.fill
      : palette.black.fill
    : isWhite
      ? 'var(--piece-w-fill, #F6F0E6)'
      : 'var(--piece-b-fill, #24201E)';
  // Strict 4-color mapping: white main -> dark border, black main -> light border.
  // Every border and interior line shares the exact same border color per side.
  const stroke = palette
    ? isWhite
      ? palette.white.stroke
      : palette.black.stroke
    : isWhite
      ? 'var(--piece-w-stroke, #2C231D)'
      : 'var(--piece-b-stroke, #D5C7B2)';
  const detail = stroke;
  const highlight = palette
    ? isWhite
      ? palette.white.highlight
      : palette.black.highlight
    : isWhite
      ? 'var(--piece-w-hi, #FFFFFF)'
      : 'var(--piece-b-hi, #4E443C)';

  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  // Theme-safe IDs so multiple pieces on the board never collide in <defs>.
  const bodyShadeId = `${uid}-rb`;
  const baseShadeId = `${uid}-rbase`;
  const lipShadeId = `${uid}-rlip`;
  const orbShadeId = `${uid}-rorb`;
  const crownShadeId = `${uid}-rcrown`;
  const groundShadowId = `${uid}-rgnd`;
  const occShadeId = `${uid}-rocc`;

  // Subtle directional lighting tuned for both ivory and ebony palettes.
  const specHi = isWhite ? 0.34 : 0.24;
  const midShade = isWhite ? 0.13 : 0.20;
  const coreShade = isWhite ? 0.26 : 0.38;
  const rimBounce = isWhite ? 0.16 : 0.24;
  const orbHi = isWhite ? 0.48 : 0.34;
  const lipDark = isWhite ? 0.30 : 0.44;
  const aoStrength = isWhite ? 0.20 : 0.32;
  const groundOpacity = isWhite ? 0.34 : 0.42;

  const renderShadeDefs = () => (
    <defs>
      {/* Cylindrical upper-left lit lathe gradient overlaid on theme fill */}
      <linearGradient id={bodyShadeId} x1="12%" y1="12%" x2="90%" y2="75%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity={specHi} />
        <stop offset="22%" stopColor="#FFFFFF" stopOpacity={specHi * 0.35} />
        <stop offset="44%" stopColor="#000000" stopOpacity="0" />
        <stop offset="72%" stopColor="#000000" stopOpacity={midShade} />
        <stop offset="90%" stopColor="#000000" stopOpacity={coreShade} />
        <stop offset="100%" stopColor="#000000" stopOpacity={rimBounce} />
      </linearGradient>

      {/* Slightly stronger horizontal bevel for the plinth base */}
      <linearGradient id={baseShadeId} x1="0%" y1="0%" x2="100%" y2="12%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity={specHi * 0.72} />
        <stop offset="26%" stopColor="#FFFFFF" stopOpacity={specHi * 0.18} />
        <stop offset="50%" stopColor="#000000" stopOpacity="0" />
        <stop offset="78%" stopColor="#000000" stopOpacity={midShade * 1.15} />
        <stop offset="100%" stopColor="#000000" stopOpacity={coreShade * 1.05} />
      </linearGradient>

      {/* Extruded 3D underside rim gradient */}
      <linearGradient id={lipShadeId} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#000000" stopOpacity={lipDark * 0.52} />
        <stop offset="65%" stopColor="#000000" stopOpacity={lipDark} />
        <stop offset="100%" stopColor="#000000" stopOpacity={lipDark * 1.18} />
      </linearGradient>

      {/* Spherical specular highlight + rim shadow for pawn head & orbs */}
      <radialGradient id={orbShadeId} cx="35%" cy="30%" r="68%" fx="32%" fy="26%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity={orbHi} />
        <stop offset="32%" stopColor="#FFFFFF" stopOpacity={orbHi * 0.24} />
        <stop offset="58%" stopColor="#000000" stopOpacity="0" />
        <stop offset="86%" stopColor="#000000" stopOpacity={coreShade * 0.92} />
        <stop offset="100%" stopColor="#000000" stopOpacity={coreShade * 1.15} />
      </radialGradient>

      {/* Vertical-diagonal shading for wide crowns & sculpted knights */}
      <linearGradient id={crownShadeId} x1="16%" y1="8%" x2="86%" y2="92%">
        <stop offset="0%" stopColor="#FFFFFF" stopOpacity={specHi * 0.92} />
        <stop offset="30%" stopColor="#FFFFFF" stopOpacity={specHi * 0.22} />
        <stop offset="50%" stopColor="#000000" stopOpacity="0" />
        <stop offset="78%" stopColor="#000000" stopOpacity={midShade * 1.1} />
        <stop offset="100%" stopColor="#000000" stopOpacity={coreShade * 1.08} />
      </linearGradient>

      {/* Under-collar ambient occlusion fade */}
      <linearGradient id={occShadeId} x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stopColor="#000000" stopOpacity={aoStrength} />
        <stop offset="100%" stopColor="#000000" stopOpacity="0" />
      </linearGradient>

      {/* Soft directional contact shadow beneath piece base */}
      <radialGradient id={groundShadowId} cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#000000" stopOpacity={groundOpacity} />
        <stop offset="55%" stopColor="#000000" stopOpacity={groundOpacity * 0.52} />
        <stop offset="100%" stopColor="#000000" stopOpacity="0" />
      </radialGradient>
    </defs>
  );

  if (
    activeStyle === 'chessnut' ||
    activeStyle === 'kosal' ||
    activeStyle === 'fantasy' ||
    activeStyle === 'spatial'
  ) {
    const extId: ExternalPieceStyleId = activeStyle;
    const spec = EXTERNAL_PIECE_SETS[extId];
    const pieceKey = `${color}${type.toUpperCase()}` as ExternalPieceKey;
    const shapes = spec.pieces[pieceKey];

    const resolveRole = (role: PieceColorRole | undefined): string => {
      if (!role || role === 'none') return 'none';
      return role === 'fill' ? fill : stroke;
    };

    const resolveShadeUrl = (kind: PieceShadeKind): string => {
      switch (kind) {
        case 'base':
          return `url(#${baseShadeId})`;
        case 'crown':
          return `url(#${crownShadeId})`;
        case 'orb':
          return `url(#${orbShadeId})`;
        default:
          return `url(#${bodyShadeId})`;
      }
    };

    return (
      <svg
        viewBox={spec.viewBox}
        className={`${className} select-none pointer-events-none drop-shadow-[1px_2.8px_2.4px_rgba(0,0,0,0.4)]`}
        aria-hidden="true"
        data-piece={`${color}${type}`}
        data-piece-style={extId}
      >
        {renderShadeDefs()}
        <ellipse
          cx={spec.groundCx}
          cy={spec.groundY}
          rx={spec.groundRx[type]}
          ry={spec.groundRy}
          fill={`url(#${groundShadowId})`}
        />
        {shapes.map((sh, i) => {
          const resolvedFill = resolveRole(sh.fill);
          const resolvedStroke = resolveRole(sh.stroke);
          const hasStroke = resolvedStroke !== 'none';
          const commonStroke = hasStroke
            ? {
                stroke: resolvedStroke,
                strokeWidth: sh.strokeWidth,
                strokeLinecap: sh.strokeLinecap,
                strokeLinejoin: sh.strokeLinejoin,
                strokeMiterlimit: sh.strokeMiterlimit,
              }
            : {};

          if (sh.kind === 'path' && sh.d) {
            if (sh.shade && resolvedFill !== 'none') {
              return (
                <g key={i}>
                  <path
                    d={sh.d}
                    fill={resolvedFill}
                    fillRule={sh.fillRule}
                    stroke="none"
                  />
                  <path
                    d={sh.d}
                    fill={resolveShadeUrl(sh.shade)}
                    fillRule={sh.fillRule}
                    stroke="none"
                  />
                  {hasStroke && (
                    <path
                      d={sh.d}
                      fill="none"
                      fillRule={sh.fillRule}
                      {...commonStroke}
                    />
                  )}
                </g>
              );
            }
            return (
              <path
                key={i}
                d={sh.d}
                fill={resolvedFill}
                fillRule={sh.fillRule}
                {...commonStroke}
              />
            );
          }

          if (sh.kind === 'circle' && sh.cx !== undefined && sh.cy !== undefined && sh.r !== undefined) {
            if (sh.shade && resolvedFill !== 'none') {
              return (
                <g key={i}>
                  <circle cx={sh.cx} cy={sh.cy} r={sh.r} fill={resolvedFill} stroke="none" />
                  <circle
                    cx={sh.cx}
                    cy={sh.cy}
                    r={sh.r}
                    fill={resolveShadeUrl(sh.shade)}
                    stroke="none"
                  />
                  {hasStroke && (
                    <circle cx={sh.cx} cy={sh.cy} r={sh.r} fill="none" {...commonStroke} />
                  )}
                </g>
              );
            }
            return (
              <circle
                key={i}
                cx={sh.cx}
                cy={sh.cy}
                r={sh.r}
                fill={resolvedFill}
                {...commonStroke}
              />
            );
          }

          if (
            sh.kind === 'ellipse' &&
            sh.cx !== undefined &&
            sh.cy !== undefined &&
            sh.rx !== undefined &&
            sh.ry !== undefined
          ) {
            if (sh.shade && resolvedFill !== 'none') {
              return (
                <g key={i}>
                  <ellipse
                    cx={sh.cx}
                    cy={sh.cy}
                    rx={sh.rx}
                    ry={sh.ry}
                    fill={resolvedFill}
                    stroke="none"
                  />
                  <ellipse
                    cx={sh.cx}
                    cy={sh.cy}
                    rx={sh.rx}
                    ry={sh.ry}
                    fill={resolveShadeUrl(sh.shade)}
                    stroke="none"
                  />
                  {hasStroke && (
                    <ellipse
                      cx={sh.cx}
                      cy={sh.cy}
                      rx={sh.rx}
                      ry={sh.ry}
                      fill="none"
                      {...commonStroke}
                    />
                  )}
                </g>
              );
            }
            return (
              <ellipse
                key={i}
                cx={sh.cx}
                cy={sh.cy}
                rx={sh.rx}
                ry={sh.ry}
                fill={resolvedFill}
                {...commonStroke}
              />
            );
          }

          return null;
        })}
      </svg>
    );
  }

  if (activeStyle === 'royal') {
    // Fit Royal pieces generously to the square in both width and height so their
    // visual presence matches Classic while keeping a strict P < R < N < B < Q < K hierarchy.
    const scaleMap: Record<PieceSymbol, readonly [sx: number, sy: number]> = {
      p: [1.02, 0.94],
      r: [1.12, 0.96],
      n: [1.14, 0.97],
      b: [1.14, 0.95],
      q: [1.07, 0.99],
      k: [1.18, 1.12],
    };
    const [sx, sy] = scaleMap[type];
    const s = Math.sqrt(sx * sy);
    // Convert Classic stroke widths (viewBox 45x45) directly into Royal's 100x100 space
    // and compensate for per-piece optical scaling so rendered borderlines match Classic.
    const toRoyal = (classicWidth: number) => (classicWidth * (100 / 45)) / s;
    const outerStrokeWidth = toRoyal(isWhite ? 1.5 : 1.35);
    const smallOrbStrokeWidth = toRoyal(isWhite ? 1.25 : 1.12);
    const detailStrokeWidth = toRoyal(1.2);
    const thinDetailWidth = toRoyal(1.0);
    const anchorX = type === 'n' ? -51.2 : -50;
    const pieceTransform = `translate(50 90.5) scale(${sx} ${sy}) translate(${anchorX} -93)`;

    // Ground contact shadow geometry anchored just below each piece's base.
    const groundShadowSpec: Record<PieceSymbol, { cx: number; rx: number; ry: number }> = {
      p: { cx: 51.4, rx: 30.0, ry: 4.3 },
      r: { cx: 51.4, rx: 31.2, ry: 4.4 },
      n: { cx: 53.0, rx: 30.5, ry: 4.4 },
      b: { cx: 51.4, rx: 30.0, ry: 4.3 },
      q: { cx: 51.4, rx: 32.0, ry: 4.5 },
      k: { cx: 51.4, rx: 28.8, ry: 4.2 },
    };
    const gs = groundShadowSpec[type];

    // Subtle 3D bottom lip path matching each piece's base width and rounded corners.
    const renderBaseLip = (left: number, right: number) => {
      const yTop = 91.6;
      const yBot = 95.3;
      const inset = 1.1;
      const lipPath = `M ${left} ${yTop} L ${right} ${yTop} L ${right - inset} ${yBot - 1.3} Q ${right - inset - 0.3} ${yBot} ${right - inset - 2.0} ${yBot} L ${left + inset + 2.0} ${yBot} Q ${left + inset + 0.3} ${yBot} ${left + inset} ${yBot - 1.3} Z`;
      return (
        <>
          <path d={lipPath} fill={fill} stroke="none" />
          <path d={lipPath} fill={`url(#${lipShadeId})`} stroke="none" />
          <path
            d={lipPath}
            fill="none"
            stroke={stroke}
            strokeWidth={outerStrokeWidth * 0.88}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </>
      );
    };

    const renderBaseBevel = (left: number, right: number) => (
      <>
        <line
          x1={left + 3.2}
          y1="86.6"
          x2={right - 3.6}
          y2="86.6"
          fill="none"
          stroke={highlight}
          strokeWidth={thinDetailWidth * 1.15}
          strokeLinecap="round"
          opacity={isWhite ? 0.62 : 0.42}
        />
        <line
          x1={left + 2.6}
          y1="91.2"
          x2={right - 2.6}
          y2="91.2"
          fill="none"
          stroke="#000000"
          strokeWidth={thinDetailWidth * 0.95}
          strokeLinecap="round"
          opacity={isWhite ? 0.14 : 0.28}
        />
      </>
    );

    return (
      <svg
        viewBox="0 0 100 100"
        className={`${className} select-none drop-shadow-[1px_2.8px_2.4px_rgba(0,0,0,0.4)]`}
        aria-hidden="true"
      >
        {renderShadeDefs()}

        <g transform={pieceTransform}>
          {/* Grounded board-plane contact shadow */}
          <ellipse
            cx={gs.cx}
            cy="95.4"
            rx={gs.rx}
            ry={gs.ry}
            fill={`url(#${groundShadowId})`}
          />

          {type === 'p' && (
            <>
              {renderBaseLip(24.1, 75.9)}
              <g fill={fill} stroke="none">
                <path d="M 42.6 47.3 C 42.2 57.2 39.6 67.5 35.2 76.5 L 64.8 76.5 C 60.4 67.5 57.8 57.2 57.4 47.3 Z" />
                <path d="M 35.2 76.5 C 29.2 77.4 26.6 80.2 26.6 85.0 L 73.4 85.0 C 73.4 80.2 70.8 77.4 64.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 42.6 40.6 C 37.2 41.6 34.8 44.3 34.8 47.3 L 65.2 47.3 C 65.2 44.3 62.8 41.6 57.4 40.6 Z" />
              </g>
              {/* 3D lathe shading overlays */}
              <g stroke="none">
                <path
                  d="M 42.6 47.3 C 42.2 57.2 39.6 67.5 35.2 76.5 L 64.8 76.5 C 60.4 67.5 57.8 57.2 57.4 47.3 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 42.5 47.3 L 57.5 47.3 C 57.6 50.0 58.0 52.8 58.4 55.2 L 41.6 55.2 C 42.0 52.8 42.4 50.0 42.5 47.3 Z"
                  fill={`url(#${occShadeId})`}
                />
                <path
                  d="M 35.2 76.5 C 29.2 77.4 26.6 80.2 26.6 85.0 L 73.4 85.0 C 73.4 80.2 70.8 77.4 64.8 76.5 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z"
                  fill={`url(#${baseShadeId})`}
                />
                <path
                  d="M 42.6 40.6 C 37.2 41.6 34.8 44.3 34.8 47.3 L 65.2 47.3 C 65.2 44.3 62.8 41.6 57.4 40.6 Z"
                  fill={`url(#${bodyShadeId})`}
                />
              </g>
              {renderBaseBevel(24.8, 75.2)}
              <line
                x1="29.2"
                y1="89.0"
                x2="70.8"
                y2="89.0"
                fill="none"
                stroke={highlight}
                strokeWidth={thinDetailWidth}
                strokeLinecap="round"
                opacity={isWhite ? 0.48 : 0.36}
              />
              <path
                d="M 44.6 49.4 C 44.1 58.2 42.2 66.8 38.7 74.2"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.1}
                strokeLinecap="round"
                opacity={isWhite ? 0.46 : 0.24}
              />
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 42.6 47.3 C 42.2 57.2 39.6 67.5 35.2 76.5 L 64.8 76.5 C 60.4 67.5 57.8 57.2 57.4 47.3 Z" />
                <path d="M 35.2 76.5 C 29.2 77.4 26.6 80.2 26.6 85.0 L 73.4 85.0 C 73.4 80.2 70.8 77.4 64.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 42.6 40.6 C 37.2 41.6 34.8 44.3 34.8 47.3 L 65.2 47.3 C 65.2 44.3 62.8 41.6 57.4 40.6 Z" />
              </g>
              <circle cx="50.0" cy="29.4" r="11.4" fill={fill} stroke="none" />
              <circle cx="50.0" cy="29.4" r="11.4" fill={`url(#${orbShadeId})`} stroke="none" />
              <ellipse
                cx="45.6"
                cy="25.0"
                rx="3.0"
                ry="1.8"
                transform="rotate(-32 45.6 25.0)"
                fill="#FFFFFF"
                opacity={isWhite ? 0.55 : 0.34}
              />
              <circle
                cx="50.0"
                cy="29.4"
                r="11.4"
                fill="none"
                stroke={stroke}
                strokeWidth={outerStrokeWidth}
                strokeLinejoin="round"
              />
            </>
          )}

          {type === 'r' && (
            <>
              {renderBaseLip(22.8, 77.2)}
              <path
                d="M 27.0 14.2 L 36.8 14.2 L 36.8 21.6 L 44.2 21.6 L 44.2 14.2 L 55.8 14.2 L 55.8 21.6 L 63.2 21.6 L 63.2 14.2 L 73.0 14.2 L 73.0 30.0 L 66.4 37.2 L 68.9 74.6 C 73.3 76.2 75.3 79.8 75.3 85.0 L 76.5 85.0 C 77.0 85.0 77.4 85.4 77.4 85.9 L 77.4 92.1 C 77.4 92.6 77.0 93.0 76.5 93.0 L 23.5 93.0 C 23.0 93.0 22.6 92.6 22.6 92.1 L 22.6 85.9 C 22.6 85.4 23.0 85.0 23.5 85.0 L 24.7 85.0 C 24.7 79.8 26.7 76.2 31.1 74.6 L 33.6 37.2 L 27.0 30.0 Z"
                fill={fill}
                stroke="none"
              />
              {/* 3D tower shading overlay */}
              <path
                d="M 27.0 14.2 L 36.8 14.2 L 36.8 21.6 L 44.2 21.6 L 44.2 14.2 L 55.8 14.2 L 55.8 21.6 L 63.2 21.6 L 63.2 14.2 L 73.0 14.2 L 73.0 30.0 L 66.4 37.2 L 68.9 74.6 C 73.3 76.2 75.3 79.8 75.3 85.0 L 76.5 85.0 C 77.0 85.0 77.4 85.4 77.4 85.9 L 77.4 92.1 C 77.4 92.6 77.0 93.0 76.5 93.0 L 23.5 93.0 C 23.0 93.0 22.6 92.6 22.6 92.1 L 22.6 85.9 C 22.6 85.4 23.0 85.0 23.5 85.0 L 24.7 85.0 C 24.7 79.8 26.7 76.2 31.1 74.6 L 33.6 37.2 L 27.0 30.0 Z"
                fill={`url(#${bodyShadeId})`}
                stroke="none"
              />
              {/* Recessed shadows under battlements & collar */}
              <path
                d="M 27.0 30.0 L 73.0 30.0 L 66.4 37.2 L 33.6 37.2 Z"
                fill="#000000"
                opacity={isWhite ? 0.14 : 0.24}
              />
              <path
                d="M 33.6 37.2 L 66.4 37.2 L 66.9 44.6 L 33.1 44.6 Z"
                fill={`url(#${occShadeId})`}
              />
              <path
                d="M 31.1 74.6 L 68.9 74.6 C 70.6 75.2 71.8 76.2 72.7 77.4 L 27.3 77.4 C 28.2 76.2 29.4 75.2 31.1 74.6 Z"
                fill="#FFFFFF"
                opacity={isWhite ? 0.22 : 0.14}
              />
              {/* Soft vertical light edge on left column */}
              <line
                x1="36.2"
                y1="40.0"
                x2="34.2"
                y2="71.6"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.4}
                strokeLinecap="round"
                opacity={isWhite ? 0.44 : 0.22}
              />
              {renderBaseBevel(23.5, 76.5)}
              <g fill="none" stroke={detail} strokeLinecap="round">
                <line x1="27.8" y1="30.0" x2="72.2" y2="30.0" strokeWidth={detailStrokeWidth} />
                <line x1="34.0" y1="37.2" x2="66.0" y2="37.2" strokeWidth={thinDetailWidth} />
                <line x1="31.6" y1="74.6" x2="68.4" y2="74.6" strokeWidth={thinDetailWidth} />
                <line x1="25.6" y1="85.0" x2="74.4" y2="85.0" strokeWidth={thinDetailWidth} />
                <g strokeWidth={thinDetailWidth * 0.65}>
                  <line x1="34.2" y1="49.6" x2="65.8" y2="49.6" />
                  <line x1="33.4" y1="62.2" x2="66.6" y2="62.2" />
                  <line x1="42.5" y1="39.2" x2="42.5" y2="47.6" />
                  <line x1="50.0" y1="51.6" x2="50.0" y2="60.2" />
                  <line x1="57.5" y1="64.2" x2="57.5" y2="72.6" />
                </g>
              </g>
              <path
                d="M 27.0 14.2 L 36.8 14.2 L 36.8 21.6 L 44.2 21.6 L 44.2 14.2 L 55.8 14.2 L 55.8 21.6 L 63.2 21.6 L 63.2 14.2 L 73.0 14.2 L 73.0 30.0 L 66.4 37.2 L 68.9 74.6 C 73.3 76.2 75.3 79.8 75.3 85.0 L 76.5 85.0 C 77.0 85.0 77.4 85.4 77.4 85.9 L 77.4 92.1 C 77.4 92.6 77.0 93.0 76.5 93.0 L 23.5 93.0 C 23.0 93.0 22.6 92.6 22.6 92.1 L 22.6 85.9 C 22.6 85.4 23.0 85.0 23.5 85.0 L 24.7 85.0 C 24.7 79.8 26.7 76.2 31.1 74.6 L 33.6 37.2 L 27.0 30.0 Z"
                fill="none"
                stroke={stroke}
                strokeWidth={outerStrokeWidth}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {type === 'n' && (
            <>
              {renderBaseLip(25.7, 78.1)}
              <g fill={fill} stroke="none">
                <path d="M 32.2 76.2 C 31.2 69.5 32.8 63.5 38.0 57.5 C 41.7 53.2 45.2 50.0 47.6 47.2 C 43.2 47.0 38.8 47.6 35.8 49.0 C 33.0 52.4 28.8 53.8 25.0 52.0 C 22.2 50.6 21.2 48.0 21.2 44.8 C 21.2 42.0 23.2 38.8 26.2 35.2 C 29.6 31.0 33.0 26.4 35.9 22.2 L 34.1 14.8 L 41.6 18.2 L 43.0 12.6 L 49.6 17.4 L 56.0 15.8 L 57.1 20.1 L 63.0 18.7 L 63.4 23.4 L 68.8 22.4 L 68.2 27.1 L 73.2 26.9 L 71.9 31.4 L 76.3 32.2 L 74.3 36.3 L 78.3 38.1 L 75.5 41.7 L 79.3 44.1 L 76.1 47.5 L 79.5 50.3 L 75.9 53.5 L 78.8 56.5 L 75.1 59.5 L 77.5 62.5 L 73.8 65.5 L 75.6 68.4 L 71.4 76.2 Z" />
                <path d="M 32.2 76.2 C 29.0 77.4 28.2 80.4 28.2 85.0 L 75.6 85.0 C 75.6 80.4 74.6 77.4 71.4 76.2 Z" />
                <path d="M 26.4 85.0 L 77.4 85.0 C 77.9 85.0 78.3 85.4 78.3 85.9 L 78.3 92.1 C 78.3 92.6 77.9 93.0 77.4 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.6 25.5 92.1 L 25.5 85.9 C 25.5 85.4 25.9 85.0 26.4 85.0 Z" />
              </g>
              {/* 3D sculpted head/neck shading overlay */}
              <g stroke="none">
                <path
                  d="M 32.2 76.2 C 31.2 69.5 32.8 63.5 38.0 57.5 C 41.7 53.2 45.2 50.0 47.6 47.2 C 43.2 47.0 38.8 47.6 35.8 49.0 C 33.0 52.4 28.8 53.8 25.0 52.0 C 22.2 50.6 21.2 48.0 21.2 44.8 C 21.2 42.0 23.2 38.8 26.2 35.2 C 29.6 31.0 33.0 26.4 35.9 22.2 L 34.1 14.8 L 41.6 18.2 L 43.0 12.6 L 49.6 17.4 L 56.0 15.8 L 57.1 20.1 L 63.0 18.7 L 63.4 23.4 L 68.8 22.4 L 68.2 27.1 L 73.2 26.9 L 71.9 31.4 L 76.3 32.2 L 74.3 36.3 L 78.3 38.1 L 75.5 41.7 L 79.3 44.1 L 76.1 47.5 L 79.5 50.3 L 75.9 53.5 L 78.8 56.5 L 75.1 59.5 L 77.5 62.5 L 73.8 65.5 L 75.6 68.4 L 71.4 76.2 Z"
                  fill={`url(#${crownShadeId})`}
                />
                {/* Soft recess shadow in mane ridge for carved depth */}
                <path
                  d="M 48.6 19.2 C 60.0 23.8 67.8 34.8 68.8 50.0 C 69.2 57.8 67.0 64.2 64.1 69.6 C 63.4 71.4 64.6 73.8 65.9 75.8 L 71.4 76.2 L 75.6 68.4 L 73.8 65.5 L 77.5 62.5 L 75.1 59.5 L 78.8 56.5 L 75.9 53.5 L 79.5 50.3 L 76.1 47.5 L 79.3 44.1 L 75.5 41.7 L 78.3 38.1 L 74.3 36.3 L 76.3 32.2 L 71.9 31.4 L 73.2 26.9 L 68.2 27.1 L 68.8 22.4 L 63.4 23.4 L 63.0 18.7 L 57.1 20.1 L 56.0 15.8 L 49.6 17.4 Z"
                  fill="#000000"
                  opacity={isWhite ? 0.14 : 0.24}
                />
                {/* Jaw/chin under-shadow */}
                <path
                  d="M 35.8 49.0 C 39.2 46.8 45.2 46.6 50.0 46.6 L 46.2 52.8 C 42.2 53.2 38.4 53.6 34.6 51.8 Z"
                  fill="#000000"
                  opacity={isWhite ? 0.12 : 0.20}
                />
                <path
                  d="M 32.2 76.2 C 29.0 77.4 28.2 80.4 28.2 85.0 L 75.6 85.0 C 75.6 80.4 74.6 77.4 71.4 76.2 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 26.4 85.0 L 77.4 85.0 C 77.9 85.0 78.3 85.4 78.3 85.9 L 78.3 92.1 C 78.3 92.6 77.9 93.0 77.4 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.6 25.5 92.1 L 25.5 85.9 C 25.5 85.4 25.9 85.0 26.4 85.0 Z"
                  fill={`url(#${baseShadeId})`}
                />
              </g>
              <path
                d="M 50.8 20.6 C 61.2 25.2 68.0 35.8 69.0 50.0 C 69.4 58.0 67.2 64.4 64.2 69.8 L 61.8 68.4 C 64.4 63.4 66.2 57.6 65.8 50.2 C 64.8 37.6 58.8 28.0 49.4 23.0 Z"
                fill={highlight}
                stroke="none"
                opacity={isWhite ? 0.45 : 0.28}
              />
              {renderBaseBevel(26.4, 77.4)}
              <path
                d="M 27.6 38.4 C 24.4 42.0 23.8 45.2 24.2 47.4"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.1}
                strokeLinecap="round"
                opacity={isWhite ? 0.42 : 0.24}
              />
              <g
                fill="none"
                stroke={detail}
                strokeWidth={thinDetailWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M 36.2 22.2 L 41.6 18.2 L 44.0 21.3" />
                <path d="M 48.6 19.2 C 60.0 23.8 67.8 34.8 68.8 50.0 C 69.2 57.8 67.0 64.2 64.1 69.6 C 63.4 71.4 64.6 73.8 65.9 75.8" />
                <path d="M 52.4 35.2 C 54.4 40.6 52.0 45.0 47.6 47.2" />
                <path d="M 54.0 48.2 C 47.2 55.0 42.4 63.0 42.4 75.6" />
                <path d="M 24.0 49.4 Q 26.8 50.4 29.6 48.8" strokeWidth={thinDetailWidth * 0.9} />
                <path d="M 35.2 29.0 Q 38.6 27.6 41.8 29.4" strokeWidth={thinDetailWidth * 0.9} />
              </g>
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 32.2 76.2 C 31.2 69.5 32.8 63.5 38.0 57.5 C 41.7 53.2 45.2 50.0 47.6 47.2 C 43.2 47.0 38.8 47.6 35.8 49.0 C 33.0 52.4 28.8 53.8 25.0 52.0 C 22.2 50.6 21.2 48.0 21.2 44.8 C 21.2 42.0 23.2 38.8 26.2 35.2 C 29.6 31.0 33.0 26.4 35.9 22.2 L 34.1 14.8 L 41.6 18.2 L 43.0 12.6 L 49.6 17.4 L 56.0 15.8 L 57.1 20.1 L 63.0 18.7 L 63.4 23.4 L 68.8 22.4 L 68.2 27.1 L 73.2 26.9 L 71.9 31.4 L 76.3 32.2 L 74.3 36.3 L 78.3 38.1 L 75.5 41.7 L 79.3 44.1 L 76.1 47.5 L 79.5 50.3 L 75.9 53.5 L 78.8 56.5 L 75.1 59.5 L 77.5 62.5 L 73.8 65.5 L 75.6 68.4 L 71.4 76.2 Z" />
                <path d="M 32.2 76.2 C 29.0 77.4 28.2 80.4 28.2 85.0 L 75.6 85.0 C 75.6 80.4 74.6 77.4 71.4 76.2 Z" />
                <path d="M 26.4 85.0 L 77.4 85.0 C 77.9 85.0 78.3 85.4 78.3 85.9 L 78.3 92.1 C 78.3 92.6 77.9 93.0 77.4 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.6 25.5 92.1 L 25.5 85.9 C 25.5 85.4 25.9 85.0 26.4 85.0 Z" />
              </g>
              <g stroke="none">
                <ellipse
                  cx="38.8"
                  cy="31.3"
                  rx="2.65"
                  ry="1.75"
                  transform="rotate(-14 38.8 31.3)"
                  fill={detail}
                />
                <circle cx="39.5" cy="30.75" r="0.82" fill={fill} />
                <path d="M 23.7 45.2 Q 25.0 42.8 26.4 43.9 Q 25.3 46.2 23.7 45.2 Z" fill={detail} />
              </g>
            </>
          )}

          {type === 'b' && (
            <>
              {renderBaseLip(24.1, 75.9)}
              <g fill={fill} stroke="none">
                <path d="M 41.6 54.6 C 41.0 62.5 38.2 70.0 33.2 76.5 L 66.8 76.5 C 61.8 70.0 59.0 62.5 58.4 54.6 Z" />
                <path d="M 33.2 76.5 C 28.4 77.6 26.6 80.5 26.6 85.0 L 73.4 85.0 C 73.4 80.5 71.6 77.6 66.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 41.6 48.2 C 36.8 49.0 34.2 51.5 34.2 54.6 L 65.8 54.6 C 65.8 51.5 63.2 49.0 58.4 48.2 Z" />
                <path d="M 50.0 16.5 C 42.4 22.0 35.8 29.6 35.8 37.2 C 35.8 42.8 38.6 46.5 41.6 48.2 L 58.4 48.2 C 61.4 46.5 64.2 42.8 64.2 37.2 C 64.2 33.4 63.2 30.0 61.2 26.8 L 51.4 36.6 C 50.0 38.0 48.0 36.0 49.4 34.4 L 57.4 22.8 C 55.0 20.2 52.6 18.2 50.0 16.5 Z" />
              </g>
              {/* 3D lathe shading overlays */}
              <g stroke="none">
                <path
                  d="M 41.6 54.6 C 41.0 62.5 38.2 70.0 33.2 76.5 L 66.8 76.5 C 61.8 70.0 59.0 62.5 58.4 54.6 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 41.6 54.6 L 58.4 54.6 C 58.6 57.4 59.2 60.0 60.0 62.4 L 40.0 62.4 C 40.8 60.0 41.4 57.4 41.6 54.6 Z"
                  fill={`url(#${occShadeId})`}
                />
                <path
                  d="M 33.2 76.5 C 28.4 77.6 26.6 80.5 26.6 85.0 L 73.4 85.0 C 73.4 80.5 71.6 77.6 66.8 76.5 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z"
                  fill={`url(#${baseShadeId})`}
                />
                <path
                  d="M 41.6 48.2 C 36.8 49.0 34.2 51.5 34.2 54.6 L 65.8 54.6 C 65.8 51.5 63.2 49.0 58.4 48.2 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 50.0 16.5 C 42.4 22.0 35.8 29.6 35.8 37.2 C 35.8 42.8 38.6 46.5 41.6 48.2 L 58.4 48.2 C 61.4 46.5 64.2 42.8 64.2 37.2 C 64.2 33.4 63.2 30.0 61.2 26.8 L 51.4 36.6 C 50.0 38.0 48.0 36.0 49.4 34.4 L 57.4 22.8 C 55.0 20.2 52.6 18.2 50.0 16.5 Z"
                  fill={`url(#${bodyShadeId})`}
                />
              </g>
              {renderBaseBevel(24.8, 75.2)}
              <path
                d="M 44.4 23.4 C 40.4 28.0 38.4 33.0 38.8 38.0"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.25}
                strokeLinecap="round"
                opacity={isWhite ? 0.5 : 0.28}
              />
              <path
                d="M 43.2 56.8 C 42.4 63.2 40.2 69.2 36.6 74.2"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.05}
                strokeLinecap="round"
                opacity={isWhite ? 0.42 : 0.22}
              />
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 41.6 54.6 C 41.0 62.5 38.2 70.0 33.2 76.5 L 66.8 76.5 C 61.8 70.0 59.0 62.5 58.4 54.6 Z" />
                <path d="M 33.2 76.5 C 28.4 77.6 26.6 80.5 26.6 85.0 L 73.4 85.0 C 73.4 80.5 71.6 77.6 66.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 41.6 48.2 C 36.8 49.0 34.2 51.5 34.2 54.6 L 65.8 54.6 C 65.8 51.5 63.2 49.0 58.4 48.2 Z" />
                <path d="M 50.0 16.5 C 42.4 22.0 35.8 29.6 35.8 37.2 C 35.8 42.8 38.6 46.5 41.6 48.2 L 58.4 48.2 C 61.4 46.5 64.2 42.8 64.2 37.2 C 64.2 33.4 63.2 30.0 61.2 26.8 L 51.4 36.6 C 50.0 38.0 48.0 36.0 49.4 34.4 L 57.4 22.8 C 55.0 20.2 52.6 18.2 50.0 16.5 Z" />
              </g>
              <circle cx="50.0" cy="12.7" r="3.4" fill={fill} stroke="none" />
              <circle cx="50.0" cy="12.7" r="3.4" fill={`url(#${orbShadeId})`} stroke="none" />
              <circle
                cx="50.0"
                cy="12.7"
                r="3.4"
                fill="none"
                stroke={stroke}
                strokeWidth={smallOrbStrokeWidth}
                strokeLinejoin="round"
              />
            </>
          )}

          {type === 'q' && (
            <>
              {renderBaseLip(21.7, 78.3)}
              <g fill={fill} stroke="none">
                <path d="M 25.6 65.5 L 14.0 31.4 L 16.0 30.4 L 31.2 53.6 L 29.6 22.2 L 31.5 22.0 L 43.4 51.8 L 48.9 18.2 L 51.1 18.2 L 56.6 51.8 L 68.5 22.0 L 70.4 22.2 L 68.8 53.6 L 84.0 30.4 L 86.0 31.4 L 74.4 65.5 L 72.2 77.2 L 27.8 77.2 Z" />
                <path d="M 27.8 77.2 C 25.0 78.2 24.2 81.0 24.2 85.0 L 75.8 85.0 C 75.8 81.0 75.0 78.2 72.2 77.2 Z" />
                <path d="M 22.4 85.0 L 77.6 85.0 C 78.1 85.0 78.5 85.4 78.5 85.9 L 78.5 92.1 C 78.5 92.6 78.1 93.0 77.6 93.0 L 22.4 93.0 C 21.9 93.0 21.5 92.6 21.5 92.1 L 21.5 85.9 C 21.5 85.4 21.9 85.0 22.4 85.0 Z" />
              </g>
              {/* 3D crown & waist shading overlays */}
              <g stroke="none">
                <path
                  d="M 25.6 65.5 L 14.0 31.4 L 16.0 30.4 L 31.2 53.6 L 29.6 22.2 L 31.5 22.0 L 43.4 51.8 L 48.9 18.2 L 51.1 18.2 L 56.6 51.8 L 68.5 22.0 L 70.4 22.2 L 68.8 53.6 L 84.0 30.4 L 86.0 31.4 L 74.4 65.5 L 72.2 77.2 L 27.8 77.2 Z"
                  fill={`url(#${crownShadeId})`}
                />
                <path
                  d="M 26.8 65.2 Q 50.0 55.2 73.2 65.2 L 72.4 71.0 Q 50.0 61.4 27.6 71.0 Z"
                  fill="#000000"
                  opacity={isWhite ? 0.08 : 0.16}
                />
                <path
                  d="M 27.8 77.2 C 25.0 78.2 24.2 81.0 24.2 85.0 L 75.8 85.0 C 75.8 81.0 75.0 78.2 72.2 77.2 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 27.8 77.2 L 72.2 77.2 C 73.8 77.8 74.6 79.2 75.2 81.0 L 24.8 81.0 C 25.4 79.2 26.2 77.8 27.8 77.2 Z"
                  fill={`url(#${occShadeId})`}
                />
                <path
                  d="M 22.4 85.0 L 77.6 85.0 C 78.1 85.0 78.5 85.4 78.5 85.9 L 78.5 92.1 C 78.5 92.6 78.1 93.0 77.6 93.0 L 22.4 93.0 C 21.9 93.0 21.5 92.6 21.5 92.1 L 21.5 85.9 C 21.5 85.4 21.9 85.0 22.4 85.0 Z"
                  fill={`url(#${baseShadeId})`}
                />
              </g>
              {renderBaseBevel(22.4, 77.6)}
              <path
                d="M 29.0 64.2 Q 50.0 54.4 71.0 64.2"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 0.9}
                strokeLinecap="round"
                opacity={isWhite ? 0.36 : 0.22}
              />
              <g
                fill="none"
                stroke={detail}
                strokeWidth={toRoyal(1.15)}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M 26.8 65.2 Q 50.0 55.2 73.2 65.2" />
                <path d="M 27.6 71.0 Q 50.0 61.4 72.4 71.0" />
              </g>
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 25.6 65.5 L 14.0 31.4 L 16.0 30.4 L 31.2 53.6 L 29.6 22.2 L 31.5 22.0 L 43.4 51.8 L 48.9 18.2 L 51.1 18.2 L 56.6 51.8 L 68.5 22.0 L 70.4 22.2 L 68.8 53.6 L 84.0 30.4 L 86.0 31.4 L 74.4 65.5 L 72.2 77.2 L 27.8 77.2 Z" />
                <path d="M 27.8 77.2 C 25.0 78.2 24.2 81.0 24.2 85.0 L 75.8 85.0 C 75.8 81.0 75.0 78.2 72.2 77.2 Z" />
                <path d="M 22.4 85.0 L 77.6 85.0 C 78.1 85.0 78.5 85.4 78.5 85.9 L 78.5 92.1 C 78.5 92.6 78.1 93.0 77.6 93.0 L 22.4 93.0 C 21.9 93.0 21.5 92.6 21.5 92.1 L 21.5 85.9 C 21.5 85.4 21.9 85.0 22.4 85.0 Z" />
              </g>
              <g fill={fill} stroke="none">
                <circle cx="13.6" cy="28.2" r="3.15" />
                <circle cx="30.1" cy="18.7" r="3.15" />
                <circle cx="50.0" cy="14.3" r="3.25" />
                <circle cx="69.9" cy="18.7" r="3.15" />
                <circle cx="86.4" cy="28.2" r="3.15" />
              </g>
              <g fill={`url(#${orbShadeId})`} stroke="none">
                <circle cx="13.6" cy="28.2" r="3.15" />
                <circle cx="30.1" cy="18.7" r="3.15" />
                <circle cx="50.0" cy="14.3" r="3.25" />
                <circle cx="69.9" cy="18.7" r="3.15" />
                <circle cx="86.4" cy="28.2" r="3.15" />
              </g>
              <g fill="none" stroke={stroke} strokeWidth={smallOrbStrokeWidth} strokeLinejoin="round">
                <circle cx="13.6" cy="28.2" r="3.15" />
                <circle cx="30.1" cy="18.7" r="3.15" />
                <circle cx="50.0" cy="14.3" r="3.25" />
                <circle cx="69.9" cy="18.7" r="3.15" />
                <circle cx="86.4" cy="28.2" r="3.15" />
              </g>
            </>
          )}

          {type === 'k' && (
            <>
              {renderBaseLip(25.7, 74.3)}
              <g fill={fill} stroke="none">
                <path d="M 28.6 70.0 C 22.0 64.4 18.8 58.6 18.8 52.2 C 18.8 45.4 24.0 41.8 31.6 41.8 C 39.6 41.8 46.6 46.2 50.0 54.0 C 53.4 46.2 60.4 41.8 68.4 41.8 C 76.0 41.8 81.2 45.4 81.2 52.2 C 81.2 58.6 78.0 64.4 71.4 70.0 L 69.2 78.0 L 30.8 78.0 Z" />
                <path d="M 30.8 78.0 C 28.2 79.2 27.8 81.6 27.8 85.4 L 72.2 85.4 C 72.2 81.6 71.8 79.2 69.2 78.0 Z" />
                <path d="M 26.4 85.4 L 73.6 85.4 C 74.1 85.4 74.5 85.8 74.5 86.3 L 74.5 92.2 C 74.5 92.7 74.1 93.0 73.6 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.7 25.5 92.2 L 25.5 86.3 C 25.5 85.8 25.9 85.4 26.4 85.4 Z" />
                <path d="M 50.0 37.0 C 54.0 37.0 55.8 39.4 55.6 43.2 C 55.4 47.0 52.4 50.4 50.0 54.0 C 47.6 50.4 44.6 47.0 44.4 43.2 C 44.2 39.4 46.0 37.0 50.0 37.0 Z" />
              </g>
              {/* 3D crown lobes & pedestal shading overlays */}
              <g stroke="none">
                <path
                  d="M 28.6 70.0 C 22.0 64.4 18.8 58.6 18.8 52.2 C 18.8 45.4 24.0 41.8 31.6 41.8 C 39.6 41.8 46.6 46.2 50.0 54.0 C 53.4 46.2 60.4 41.8 68.4 41.8 C 76.0 41.8 81.2 45.4 81.2 52.2 C 81.2 58.6 78.0 64.4 71.4 70.0 L 69.2 78.0 L 30.8 78.0 Z"
                  fill={`url(#${crownShadeId})`}
                />
                <path
                  d="M 28.6 70.0 Q 50.0 63.0 71.4 70.0 L 69.2 78.0 Q 50.0 74.8 30.8 78.0 Z"
                  fill="#000000"
                  opacity={isWhite ? 0.11 : 0.20}
                />
                <path
                  d="M 30.8 78.0 C 28.2 79.2 27.8 81.6 27.8 85.4 L 72.2 85.4 C 72.2 81.6 71.8 79.2 69.2 78.0 Z"
                  fill={`url(#${bodyShadeId})`}
                />
                <path
                  d="M 26.4 85.4 L 73.6 85.4 C 74.1 85.4 74.5 85.8 74.5 86.3 L 74.5 92.2 C 74.5 92.7 74.1 93.0 73.6 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.7 25.5 92.2 L 25.5 86.3 C 25.5 85.8 25.9 85.4 26.4 85.4 Z"
                  fill={`url(#${baseShadeId})`}
                />
                <path
                  d="M 50.0 37.0 C 54.0 37.0 55.8 39.4 55.6 43.2 C 55.4 47.0 52.4 50.4 50.0 54.0 C 47.6 50.4 44.6 47.0 44.4 43.2 C 44.2 39.4 46.0 37.0 50.0 37.0 Z"
                  fill={`url(#${orbShadeId})`}
                />
              </g>
              {/* Crisp curved specular glints on crown lobes */}
              <path
                d="M 23.6 56.2 C 21.8 50.4 24.4 45.2 31.2 44.6"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.25}
                strokeLinecap="round"
                opacity={isWhite ? 0.48 : 0.28}
              />
              <path
                d="M 55.2 49.4 C 58.6 45.4 63.2 44.2 67.6 44.6"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth={thinDetailWidth * 1.0}
                strokeLinecap="round"
                opacity={isWhite ? 0.34 : 0.18}
              />
              {renderBaseBevel(26.4, 73.6)}
              <g
                fill="none"
                stroke={detail}
                strokeWidth={detailStrokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <line x1="50.0" y1="54.8" x2="50.0" y2="65.6" />
                <path d="M 29.6 70.0 Q 50.0 63.0 70.4 70.0" />
                <path d="M 31.8 78.0 Q 50.0 74.8 68.2 78.0" />
              </g>
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 28.6 70.0 C 22.0 64.4 18.8 58.6 18.8 52.2 C 18.8 45.4 24.0 41.8 31.6 41.8 C 39.6 41.8 46.6 46.2 50.0 54.0 C 53.4 46.2 60.4 41.8 68.4 41.8 C 76.0 41.8 81.2 45.4 81.2 52.2 C 81.2 58.6 78.0 64.4 71.4 70.0 L 69.2 78.0 L 30.8 78.0 Z" />
                <path d="M 30.8 78.0 C 28.2 79.2 27.8 81.6 27.8 85.4 L 72.2 85.4 C 72.2 81.6 71.8 79.2 69.2 78.0 Z" />
                <path d="M 26.4 85.4 L 73.6 85.4 C 74.1 85.4 74.5 85.8 74.5 86.3 L 74.5 92.2 C 74.5 92.7 74.1 93.0 73.6 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.7 25.5 92.2 L 25.5 86.3 C 25.5 85.8 25.9 85.4 26.4 85.4 Z" />
                <path d="M 50.0 37.0 C 54.0 37.0 55.8 39.4 55.6 43.2 C 55.4 47.0 52.4 50.4 50.0 54.0 C 47.6 50.4 44.6 47.0 44.4 43.2 C 44.2 39.4 46.0 37.0 50.0 37.0 Z" />
              </g>
              <path
                d="M 59.8 19.6 A 10.9 10.9 0 1 1 40.2 19.6 A 8.9 8.9 0 1 0 59.8 19.6 Z"
                fill={fill}
                stroke="none"
              />
              <path
                d="M 59.8 19.6 A 10.9 10.9 0 1 1 40.2 19.6 A 8.9 8.9 0 1 0 59.8 19.6 Z"
                fill={`url(#${orbShadeId})`}
                stroke="none"
              />
              <path
                d="M 59.8 19.6 A 10.9 10.9 0 1 1 40.2 19.6 A 8.9 8.9 0 1 0 59.8 19.6 Z"
                fill="none"
                stroke={stroke}
                strokeWidth={smallOrbStrokeWidth}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}
        </g>
      </svg>
    );
  }

  const classicOuterStroke = isWhite ? 1.5 : 1.35;

  const classicGroundSpec: Record<PieceSymbol, { cx: number; cy: number; rx: number; ry: number }> = {
    p: { cx: 23.1, cy: 41.2, rx: 13.5, ry: 1.9 },
    r: { cx: 23.2, cy: 40.9, rx: 15.0, ry: 1.9 },
    n: { cx: 26.6, cy: 40.9, rx: 13.6, ry: 1.9 },
    b: { cx: 23.1, cy: 40.6, rx: 15.8, ry: 2.0 },
    q: { cx: 23.1, cy: 41.9, rx: 14.0, ry: 1.9 },
    k: { cx: 23.0, cy: 41.3, rx: 13.6, ry: 1.9 },
  };
  const cgs = classicGroundSpec[type];

  const renderClassicFlatLip = (left: number, right: number, yTop: number, yBot: number) => {
    const inset = 0.55;
    const lipPath = `M ${left} ${yTop} L ${right} ${yTop} L ${right - inset} ${yBot - 0.6} Q ${right - inset - 0.15} ${yBot} ${right - inset - 0.9} ${yBot} L ${left + inset + 0.9} ${yBot} Q ${left + inset + 0.15} ${yBot} ${left + inset} ${yBot - 0.6} Z`;
    return (
      <>
        <path d={lipPath} fill={fill} stroke="none" />
        <path d={lipPath} fill={`url(#${lipShadeId})`} stroke="none" />
        <path
          d={lipPath}
          fill="none"
          stroke={stroke}
          strokeWidth={classicOuterStroke * 0.88}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </>
    );
  };

  return (
    <svg
      viewBox="0 0 45 45"
      className={`${className} select-none drop-shadow-[1px_2.8px_2.4px_rgba(0,0,0,0.4)]`}
      aria-hidden="true"
    >
      {renderShadeDefs()}
      {/* Grounded board-plane contact shadow */}
      <ellipse
        cx={cgs.cx}
        cy={cgs.cy}
        rx={cgs.rx}
        ry={cgs.ry}
        fill={`url(#${groundShadowId})`}
      />
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={classicOuterStroke}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {type === 'p' && (
          <>
            {renderClassicFlatLip(11.1, 33.9, 38.9, 41.1)}
            <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" />
            {/* 3D lathe shading overlay */}
            <path
              d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
              fill={`url(#${bodyShadeId})`}
              stroke="none"
            />
            {/* Spherical pawn head highlight & under-collar occlusion */}
            <circle cx="22.5" cy="13" r="3.9" fill={`url(#${orbShadeId})`} stroke="none" />
            <ellipse
              cx="21.0"
              cy="11.6"
              rx="1.1"
              ry="0.65"
              transform="rotate(-32 21.0 11.6)"
              fill="#FFFFFF"
              stroke="none"
              opacity={isWhite ? 0.56 : 0.34}
            />
            <path
              d="M18.4 26.0 L26.6 26.0 L28.2 29.0 L16.8 29.0 Z"
              fill={`url(#${occShadeId})`}
              stroke="none"
            />
            {/* Left body specular glint & base bevel */}
            <path
              d="M18.2 28.0 C15.2 30.8 13.8 34.0 13.4 37.2"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.65"
              opacity={isWhite ? 0.44 : 0.24}
            />
            <path
              d="M14.5 36.5h16"
              fill="none"
              stroke={highlight}
              strokeWidth="0.9"
              opacity={isWhite ? 0.5 : 0.38}
            />
            <path
              d="M12.6 38.6h19.8"
              fill="none"
              stroke="#000000"
              strokeWidth="0.5"
              opacity={isWhite ? 0.14 : 0.28}
            />
            {/* Crisp outer outline restored on top of shading */}
            <path
              d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z"
              fill="none"
            />
          </>
        )}

        {type === 'r' && (
          <>
            {renderClassicFlatLip(9.2, 35.8, 38.6, 40.9)}
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
            {/* 3D tower shading overlays */}
            <g stroke="none">
              <path d="M11 14V9h4v2h5V9h5v2h5V9h4v5Z" fill={`url(#${bodyShadeId})`} />
              <path d="M34 14l-3 3H14l-3-3Z" fill="#000000" opacity={isWhite ? 0.14 : 0.24} />
              <path d="M31 17v12.5H14V17Z" fill={`url(#${bodyShadeId})`} />
              <path d="M14 17H31V20.5H14Z" fill={`url(#${occShadeId})`} />
              <path d="M31 29.5l1.5 2.5h-20l1.5-2.5Z" fill={`url(#${bodyShadeId})`} />
              <path d="M12 36v-4h21v4H12Z" fill={`url(#${baseShadeId})`} />
              <path d="M9 39h27v-3H9v3Z" fill={`url(#${baseShadeId})`} />
            </g>
            {/* Subtle specular edge & base bevel */}
            <line
              x1="15.8"
              y1="18.6"
              x2="15.8"
              y2="28.0"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.7"
              opacity={isWhite ? 0.44 : 0.24}
            />
            <line
              x1="10.8"
              y1="36.9"
              x2="34.2"
              y2="36.9"
              fill="none"
              stroke={highlight}
              strokeWidth="0.55"
              opacity={isWhite ? 0.56 : 0.36}
            />
            {/* Crisp strokes & masonry bands on top */}
            <g fill="none">
              <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
              <path d="M34 14l-3 3H14l-3-3" />
              <path d="M31 17v12.5H14V17" />
              <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
            </g>
            <path d="M11 14h23" fill="none" stroke={detail} strokeWidth="1.2" />
            <path
              d="M14 29.5h17M12 36h21"
              fill="none"
              stroke={detail}
              strokeWidth="1"
            />
          </>
        )}

        {type === 'n' && (
          <>
            {renderClassicFlatLip(15.2, 37.8, 38.6, 40.9)}
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            {/* 3D sculpted shading overlays */}
            <g stroke="none">
              <path
                d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21Z"
                fill={`url(#${crownShadeId})`}
              />
              <path
                d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3Z"
                fill={`url(#${crownShadeId})`}
              />
              {/* Soft shadow tucked along outer mane ridge & underside of jaw */}
              <path
                d="M24.6 12.2c3.1 1.0 5.6 2.5 7.8 6.7s3.3 9.9 2.9 19.2H38c.5-21-5.5-28-16-29Z"
                fill="#000000"
                opacity={isWhite ? 0.13 : 0.24}
              />
              <path
                d="M11 28c1.2 1.2 3.0 1.4 5.2 0.2l3.8-2.6c-1.8 2.0-4.4 4.2-6.6 5.2-1.2 0.4-2.0 0.2-2.4-0.8Z"
                fill="#000000"
                opacity={isWhite ? 0.11 : 0.2}
              />
            </g>
            {/* Soft nose bridge specular highlight */}
            <path
              d="M11.6 15.8 C9.2 19.2 7.8 22.8 7.8 25.0"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.65"
              opacity={isWhite ? 0.44 : 0.24}
            />
            {/* Crisp outer strokes restored on top */}
            <g fill="none">
              <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
              <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            </g>
            <circle cx="9.5" cy="25.5" r="0.65" fill={detail} stroke={detail} strokeWidth="0.6" />
            <path
              d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z"
              fill={detail}
              stroke={detail}
              strokeWidth="0.6"
            />
            <path
              d="M24.6 12.2c3.1 1.0 5.6 2.5 7.8 6.7s3.3 9.9 2.9 19.2"
              fill="none"
              stroke={detail}
              strokeWidth={isWhite ? 1.15 : 1.05}
              strokeLinecap="round"
            />
          </>
        )}

        {type === 'b' && (
          <>
            {/* Organic curved 3D ribbon lip matching the Bishop's flared base */}
            <g transform="translate(0 1.45)">
              <path
                d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"
                fill={fill}
                stroke="none"
              />
              <path
                d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"
                fill={`url(#${lipShadeId})`}
                stroke="none"
              />
              <path
                d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"
                fill="none"
                strokeWidth={classicOuterStroke * 0.88}
              />
            </g>
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            {/* 3D shading overlays */}
            <g stroke="none">
              <path
                d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z"
                fill={`url(#${baseShadeId})`}
              />
              <path
                d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"
                fill={`url(#${bodyShadeId})`}
              />
              <path
                d="M17.5 26h10l1.6 3.0H15.9Z"
                fill={`url(#${occShadeId})`}
              />
            </g>
            {/* Left mitre specular curve */}
            <path
              d="M19.8 14.0 C17.2 16.4 16.0 19.2 16.4 21.8"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.68"
              opacity={isWhite ? 0.5 : 0.28}
            />
            {/* Crisp strokes & diagonal mitre cut restored on top */}
            <g fill="none">
              <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
              <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            </g>
            <circle cx="22.5" cy="8" r="2.5" fill={fill} stroke="none" />
            <circle cx="22.5" cy="8" r="2.5" fill={`url(#${orbShadeId})`} stroke="none" />
            <circle cx="22.5" cy="8" r="2.5" fill="none" />
            <path d="M17.5 26h10M15 30h15" fill="none" stroke={detail} strokeWidth="1.25" />
            <path
              d="M28.1 13.8 Q20.6 16.6 13.8 21.4 L14.5 23.7 Q22.6 19.2 30.0 16.1 Z"
              fill={detail}
              stroke={stroke}
              strokeWidth="0.5"
              strokeLinejoin="round"
            />
          </>
        )}

        {type === 'q' && (
          <>
            {/* Curved 3D plinth lip matching Queen's base arc */}
            <g transform="translate(0 1.45)">
              <path
                d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"
                fill={fill}
                stroke="none"
              />
              <path
                d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"
                fill={`url(#${lipShadeId})`}
                stroke="none"
              />
              <path
                d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"
                fill="none"
                strokeWidth={classicOuterStroke * 0.88}
              />
            </g>
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
            {/* 3D crown & base shading overlays */}
            <g stroke="none">
              <path
                d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"
                fill={`url(#${crownShadeId})`}
              />
              <path
                d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"
                fill={`url(#${bodyShadeId})`}
              />
              <path
                d="M11.5 30c3.5-1 18.5-1 22 0l-0.5 3.5c-6-1-15-1-21 0Z"
                fill="#000000"
                opacity={isWhite ? 0.09 : 0.18}
              />
            </g>
            {/* Subtle specular rim on crown band */}
            <path
              d="M12.2 29.2c3.5-0.9 17.0-0.9 20.6 0"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.55"
              opacity={isWhite ? 0.38 : 0.22}
            />
            {/* Crisp strokes & inner crown bands on top */}
            <g fill="none">
              <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
              <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
            </g>
            <path
              d="M11 38.5a35 35 1 0 0 23 0M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"
              fill="none"
              stroke={detail}
              strokeWidth="1.15"
            />
            {/* Spheric-shaded crown orbs */}
            <g fill={fill} stroke="none">
              <circle cx="6" cy="12" r="2" />
              <circle cx="14" cy="9" r="2" />
              <circle cx="22.5" cy="8" r="2" />
              <circle cx="31" cy="9" r="2" />
              <circle cx="39" cy="12" r="2" />
            </g>
            <g fill={`url(#${orbShadeId})`} stroke="none">
              <circle cx="6" cy="12" r="2" />
              <circle cx="14" cy="9" r="2" />
              <circle cx="22.5" cy="8" r="2" />
              <circle cx="31" cy="9" r="2" />
              <circle cx="39" cy="12" r="2" />
            </g>
            <g fill="none">
              <circle cx="6" cy="12" r="2" />
              <circle cx="14" cy="9" r="2" />
              <circle cx="22.5" cy="8" r="2" />
              <circle cx="31" cy="9" r="2" />
              <circle cx="39" cy="12" r="2" />
            </g>
          </>
        )}

        {type === 'k' && (
          <>
            {/* Curved 3D plinth lip matching King's base arc */}
            <g transform="translate(0 1.45)">
              <path
                d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
                fill={fill}
                stroke="none"
              />
              <path
                d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
                fill={`url(#${lipShadeId})`}
                stroke="none"
              />
              <path
                d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
                fill="none"
                strokeWidth={classicOuterStroke * 0.88}
              />
            </g>
            <path d="M22.5 12.2V10.6" fill="none" stroke={stroke} strokeWidth="1.65" />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            {/* 3D crown lobes & pedestal shading overlays */}
            <g stroke="none">
              <path
                d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"
                fill={`url(#${orbShadeId})`}
              />
              <path
                d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"
                fill={`url(#${crownShadeId})`}
              />
              <path
                d="M11.5 30c5.5-3 15.5-3 21 0v3.5c-5.5-3-15.5-3-21 0Z"
                fill="#000000"
                opacity={isWhite ? 0.1 : 0.2}
              />
            </g>
            {/* Crisp curved specular glints on crown lobes */}
            <path
              d="M9.6 26.2 C7.8 22.8 9.0 19.2 13.0 18.6"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.68"
              opacity={isWhite ? 0.48 : 0.28}
            />
            <path
              d="M25.4 22.2 C27.8 19.4 30.8 18.6 33.4 18.8"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="0.55"
              opacity={isWhite ? 0.34 : 0.18}
            />
            {/* Crisp outer strokes & inner crown bands restored on top */}
            <g fill="none">
              <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
              <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            </g>
            <path
              d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"
              fill="none"
              stroke={detail}
              strokeWidth="1.2"
            />
            {/* Curvy crescent finial with spherical shading */}
            <path
              d="M27.4 3.0 A5.45 5.45 0 1 1 17.6 3.0 A4.9 4.9 0 1 0 27.4 3.0 Z"
              fill={fill}
              stroke="none"
            />
            <path
              d="M27.4 3.0 A5.45 5.45 0 1 1 17.6 3.0 A4.9 4.9 0 1 0 27.4 3.0 Z"
              fill={`url(#${orbShadeId})`}
              stroke="none"
            />
            <path
              d="M27.4 3.0 A5.45 5.45 0 1 1 17.6 3.0 A4.9 4.9 0 1 0 27.4 3.0 Z"
              fill="none"
              stroke={stroke}
              strokeWidth="1.25"
            />
          </>
        )}
      </g>
    </svg>
  );
}
