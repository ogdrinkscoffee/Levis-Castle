import { createContext, useContext } from 'react';
import type { Color, PieceSymbol } from 'chess.js';
import type { PieceStyle } from '../core/storage';
import type { PiecePaletteColors } from '../core/themeTriads';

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
 * Handcrafted crisp inline SVG chess pieces supporting both Classic (Staunton-inspired)
 * and Royal piece styles. Both styles share the exact same dynamic theme palette and
 * CSS custom properties, and both feature crescent-finial Kings (zero cross finials).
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

    return (
      <svg
        viewBox="0 0 100 100"
        className={`${className} select-none drop-shadow-[0_1.5px_1.5px_rgba(0,0,0,0.42)]`}
        aria-hidden="true"
      >
        <g transform={pieceTransform}>
          {type === 'p' && (
            <>
              <g fill={fill} stroke="none">
                <path d="M 42.6 47.3 C 42.2 57.2 39.6 67.5 35.2 76.5 L 64.8 76.5 C 60.4 67.5 57.8 57.2 57.4 47.3 Z" />
                <path d="M 35.2 76.5 C 29.2 77.4 26.6 80.2 26.6 85.0 L 73.4 85.0 C 73.4 80.2 70.8 77.4 64.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 42.6 40.6 C 37.2 41.6 34.8 44.3 34.8 47.3 L 65.2 47.3 C 65.2 44.3 62.8 41.6 57.4 40.6 Z" />
              </g>
              <line
                x1="29.2"
                y1="89.0"
                x2="70.8"
                y2="89.0"
                fill="none"
                stroke={highlight}
                strokeWidth={thinDetailWidth}
                strokeLinecap="round"
                opacity={isWhite ? 0.5 : 0.4}
              />
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 42.6 47.3 C 42.2 57.2 39.6 67.5 35.2 76.5 L 64.8 76.5 C 60.4 67.5 57.8 57.2 57.4 47.3 Z" />
                <path d="M 35.2 76.5 C 29.2 77.4 26.6 80.2 26.6 85.0 L 73.4 85.0 C 73.4 80.2 70.8 77.4 64.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 42.6 40.6 C 37.2 41.6 34.8 44.3 34.8 47.3 L 65.2 47.3 C 65.2 44.3 62.8 41.6 57.4 40.6 Z" />
              </g>
              <circle
                cx="50.0"
                cy="29.4"
                r="11.4"
                fill={fill}
                stroke={stroke}
                strokeWidth={outerStrokeWidth}
                strokeLinejoin="round"
              />
            </>
          )}

          {type === 'r' && (
            <>
              <path
                d="M 27.0 14.2 L 36.8 14.2 L 36.8 21.6 L 44.2 21.6 L 44.2 14.2 L 55.8 14.2 L 55.8 21.6 L 63.2 21.6 L 63.2 14.2 L 73.0 14.2 L 73.0 30.0 L 66.4 37.2 L 68.9 74.6 C 73.3 76.2 75.3 79.8 75.3 85.0 L 76.5 85.0 C 77.0 85.0 77.4 85.4 77.4 85.9 L 77.4 92.1 C 77.4 92.6 77.0 93.0 76.5 93.0 L 23.5 93.0 C 23.0 93.0 22.6 92.6 22.6 92.1 L 22.6 85.9 C 22.6 85.4 23.0 85.0 23.5 85.0 L 24.7 85.0 C 24.7 79.8 26.7 76.2 31.1 74.6 L 33.6 37.2 L 27.0 30.0 Z"
                fill={fill}
                stroke="none"
              />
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
              <g fill={fill} stroke="none">
                <path d="M 32.2 76.2 C 31.2 69.5 32.8 63.5 38.0 57.5 C 41.7 53.2 45.2 50.0 47.6 47.2 C 43.2 47.0 38.8 47.6 35.8 49.0 C 33.0 52.4 28.8 53.8 25.0 52.0 C 22.2 50.6 21.2 48.0 21.2 44.8 C 21.2 42.0 23.2 38.8 26.2 35.2 C 29.6 31.0 33.0 26.4 35.9 22.2 L 34.1 14.8 L 41.6 18.2 L 43.0 12.6 L 49.6 17.4 L 56.0 15.8 L 57.1 20.1 L 63.0 18.7 L 63.4 23.4 L 68.8 22.4 L 68.2 27.1 L 73.2 26.9 L 71.9 31.4 L 76.3 32.2 L 74.3 36.3 L 78.3 38.1 L 75.5 41.7 L 79.3 44.1 L 76.1 47.5 L 79.5 50.3 L 75.9 53.5 L 78.8 56.5 L 75.1 59.5 L 77.5 62.5 L 73.8 65.5 L 75.6 68.4 L 71.4 76.2 Z" />
                <path d="M 32.2 76.2 C 29.0 77.4 28.2 80.4 28.2 85.0 L 75.6 85.0 C 75.6 80.4 74.6 77.4 71.4 76.2 Z" />
                <path d="M 26.4 85.0 L 77.4 85.0 C 77.9 85.0 78.3 85.4 78.3 85.9 L 78.3 92.1 C 78.3 92.6 77.9 93.0 77.4 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.6 25.5 92.1 L 25.5 85.9 C 25.5 85.4 25.9 85.0 26.4 85.0 Z" />
              </g>
              <path
                d="M 50.8 20.6 C 61.2 25.2 68.0 35.8 69.0 50.0 C 69.4 58.0 67.2 64.4 64.2 69.8 L 61.8 68.4 C 64.4 63.4 66.2 57.6 65.8 50.2 C 64.8 37.6 58.8 28.0 49.4 23.0 Z"
                fill={highlight}
                stroke="none"
                opacity={isWhite ? 0.45 : 0.25}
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
              <g fill={fill} stroke="none">
                <path d="M 41.6 54.6 C 41.0 62.5 38.2 70.0 33.2 76.5 L 66.8 76.5 C 61.8 70.0 59.0 62.5 58.4 54.6 Z" />
                <path d="M 33.2 76.5 C 28.4 77.6 26.6 80.5 26.6 85.0 L 73.4 85.0 C 73.4 80.5 71.6 77.6 66.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 41.6 48.2 C 36.8 49.0 34.2 51.5 34.2 54.6 L 65.8 54.6 C 65.8 51.5 63.2 49.0 58.4 48.2 Z" />
                <path d="M 50.0 16.5 C 42.4 22.0 35.8 29.6 35.8 37.2 C 35.8 42.8 38.6 46.5 41.6 48.2 L 58.4 48.2 C 61.4 46.5 64.2 42.8 64.2 37.2 C 64.2 33.4 63.2 30.0 61.2 26.8 L 51.4 36.6 C 50.0 38.0 48.0 36.0 49.4 34.4 L 57.4 22.8 C 55.0 20.2 52.6 18.2 50.0 16.5 Z" />
              </g>
              <g fill="none" stroke={stroke} strokeWidth={outerStrokeWidth} strokeLinejoin="round" strokeLinecap="round">
                <path d="M 41.6 54.6 C 41.0 62.5 38.2 70.0 33.2 76.5 L 66.8 76.5 C 61.8 70.0 59.0 62.5 58.4 54.6 Z" />
                <path d="M 33.2 76.5 C 28.4 77.6 26.6 80.5 26.6 85.0 L 73.4 85.0 C 73.4 80.5 71.6 77.6 66.8 76.5 Z" />
                <path d="M 24.8 85.0 L 75.2 85.0 C 75.7 85.0 76.1 85.4 76.1 85.9 L 76.1 92.1 C 76.1 92.6 75.7 93.0 75.2 93.0 L 24.8 93.0 C 24.3 93.0 23.9 92.6 23.9 92.1 L 23.9 85.9 C 23.9 85.4 24.3 85.0 24.8 85.0 Z" />
                <path d="M 41.6 48.2 C 36.8 49.0 34.2 51.5 34.2 54.6 L 65.8 54.6 C 65.8 51.5 63.2 49.0 58.4 48.2 Z" />
                <path d="M 50.0 16.5 C 42.4 22.0 35.8 29.6 35.8 37.2 C 35.8 42.8 38.6 46.5 41.6 48.2 L 58.4 48.2 C 61.4 46.5 64.2 42.8 64.2 37.2 C 64.2 33.4 63.2 30.0 61.2 26.8 L 51.4 36.6 C 50.0 38.0 48.0 36.0 49.4 34.4 L 57.4 22.8 C 55.0 20.2 52.6 18.2 50.0 16.5 Z" />
              </g>
              <circle
                cx="50.0"
                cy="12.7"
                r="3.4"
                fill={fill}
                stroke={stroke}
                strokeWidth={smallOrbStrokeWidth}
                strokeLinejoin="round"
              />
            </>
          )}

          {type === 'q' && (
            <>
              <g fill={fill} stroke="none">
                <path d="M 25.6 65.5 L 14.0 31.4 L 16.0 30.4 L 31.2 53.6 L 29.6 22.2 L 31.5 22.0 L 43.4 51.8 L 48.9 18.2 L 51.1 18.2 L 56.6 51.8 L 68.5 22.0 L 70.4 22.2 L 68.8 53.6 L 84.0 30.4 L 86.0 31.4 L 74.4 65.5 L 72.2 77.2 L 27.8 77.2 Z" />
                <path d="M 27.8 77.2 C 25.0 78.2 24.2 81.0 24.2 85.0 L 75.8 85.0 C 75.8 81.0 75.0 78.2 72.2 77.2 Z" />
                <path d="M 22.4 85.0 L 77.6 85.0 C 78.1 85.0 78.5 85.4 78.5 85.9 L 78.5 92.1 C 78.5 92.6 78.1 93.0 77.6 93.0 L 22.4 93.0 C 21.9 93.0 21.5 92.6 21.5 92.1 L 21.5 85.9 C 21.5 85.4 21.9 85.0 22.4 85.0 Z" />
              </g>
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
              <g fill={fill} stroke={stroke} strokeWidth={smallOrbStrokeWidth} strokeLinejoin="round">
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
              <g fill={fill} stroke="none">
                <path d="M 28.6 70.0 C 22.0 64.4 18.8 58.6 18.8 52.2 C 18.8 45.4 24.0 41.8 31.6 41.8 C 39.6 41.8 46.6 46.2 50.0 54.0 C 53.4 46.2 60.4 41.8 68.4 41.8 C 76.0 41.8 81.2 45.4 81.2 52.2 C 81.2 58.6 78.0 64.4 71.4 70.0 L 69.2 78.0 L 30.8 78.0 Z" />
                <path d="M 30.8 78.0 C 28.2 79.2 27.8 81.6 27.8 85.4 L 72.2 85.4 C 72.2 81.6 71.8 79.2 69.2 78.0 Z" />
                <path d="M 26.4 85.4 L 73.6 85.4 C 74.1 85.4 74.5 85.8 74.5 86.3 L 74.5 92.2 C 74.5 92.7 74.1 93.0 73.6 93.0 L 26.4 93.0 C 25.9 93.0 25.5 92.7 25.5 92.2 L 25.5 86.3 C 25.5 85.8 25.9 85.4 26.4 85.4 Z" />
                <path d="M 50.0 37.0 C 54.0 37.0 55.8 39.4 55.6 43.2 C 55.4 47.0 52.4 50.4 50.0 54.0 C 47.6 50.4 44.6 47.0 44.4 43.2 C 44.2 39.4 46.0 37.0 50.0 37.0 Z" />
              </g>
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

  return (
    <svg
      viewBox="0 0 45 45"
      className={`${className} select-none drop-shadow-[0_1.5px_1.5px_rgba(0,0,0,0.42)]`}
      aria-hidden="true"
    >
      <g
        fill={fill}
        stroke={stroke}
        strokeWidth={isWhite ? 1.5 : 1.35}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {type === 'p' && (
          <>
            <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" />
            <path
              d="M14.5 36.5h16"
              fill="none"
              stroke={highlight}
              strokeWidth="1"
              opacity={isWhite ? 0.5 : 0.4}
            />
          </>
        )}

        {type === 'r' && (
          <>
            <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5" />
            <path d="M34 14l-3 3H14l-3-3" />
            <path d="M31 17v12.5H14V17" />
            <path d="M31 29.5l1.5 2.5h-20l1.5-2.5" />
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
            <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21" />
            <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3" />
            <circle cx="9.5" cy="25.5" r="0.65" fill={detail} stroke={detail} strokeWidth="0.6" />
            <path
              d="M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z"
              fill={detail}
              stroke={detail}
              strokeWidth="0.6"
            />
            <path
              d="M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z"
              fill={highlight}
              stroke="none"
              opacity={isWhite ? 0.45 : 0.25}
            />
          </>
        )}

        {type === 'b' && (
          <>
            <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z" />
            <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z" />
            <circle cx="22.5" cy="8" r="2.5" />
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
            <circle cx="6" cy="12" r="2" />
            <circle cx="14" cy="9" r="2" />
            <circle cx="22.5" cy="8" r="2" />
            <circle cx="31" cy="9" r="2" />
            <circle cx="39" cy="12" r="2" />
            <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z" />
            <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z" />
            <path
              d="M11 38.5a35 35 1 0 0 23 0M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0"
              fill="none"
              stroke={detail}
              strokeWidth="1.15"
            />
          </>
        )}

        {type === 'k' && (
          <>
            <path d="M22.5 12.2V10.1" fill="none" stroke={stroke} strokeWidth="1.65" />
            <path
              d="M17.2 5.6 A5.35 5.35 0 0 0 27.8 5.6 A8.02 8.02 0 0 1 17.2 5.6 Z"
              fill={fill}
              stroke={stroke}
              strokeWidth="1.25"
            />
            <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" />
            <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" />
            <path
              d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0"
              fill="none"
              stroke={detail}
              strokeWidth="1.2"
            />
          </>
        )}
      </g>
    </svg>
  );
}
