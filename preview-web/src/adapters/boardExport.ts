import { Chess, type Color, type PieceSymbol } from 'chess.js';
import type { BoardPalette } from '../core/storage';
import { getThemeTriad, type ThemeMode } from '../core/themeTriads';

export type { BoardPalette };

export const BOARD_THEMES: ReadonlyArray<{
  id: BoardPalette;
  label: string;
  light: string;
  dark: string;
  frame: string;
  lightCoord: string;
  darkCoord: string;
}> = [
  { id: 'walnut', label: 'Walnut', light: '#E7D5B7', dark: '#8C6239', frame: '#3B2B1E', lightCoord: '#624327', darkCoord: '#F1E2CA' },
  { id: 'slate', label: 'Slate', light: '#D7DDE4', dark: '#566A7E', frame: '#26303A', lightCoord: '#374757', darkCoord: '#E9EEF4' },
  { id: 'tournament', label: 'Tournament', light: '#ECE6CD', dark: '#5E7F4E', frame: '#2C3826', lightCoord: '#3B5430', darkCoord: '#F4EFE0' },
  { id: 'orange', label: 'Orange', light: '#F6E0CC', dark: '#C25E1E', frame: '#4A210A', lightCoord: '#6B2F0C', darkCoord: '#FFF3E8' },
  { id: 'emerald', label: 'Emerald', light: '#E3EFE9', dark: '#2F6F5E', frame: '#19362E', lightCoord: '#1F5144', darkCoord: '#ECF7F1' },
  { id: 'ocean', label: 'Ocean', light: '#DDEBF2', dark: '#3D6E8F', frame: '#1A3142', lightCoord: '#254C67', darkCoord: '#EBF4FA' },
  { id: 'midnight', label: 'Midnight', light: '#C5C8D4', dark: '#3B3F52', frame: '#181A24', lightCoord: '#2B2E3E', darkCoord: '#E5E7F0' },
  { id: 'crimson', label: 'Crimson', light: '#EED9DA', dark: '#7F3C46', frame: '#38181D', lightCoord: '#5D242D', darkCoord: '#F6E5E7' },
  { id: 'amber', label: 'Amber', light: '#F1DFC0', dark: '#A16B2D', frame: '#3F2910', lightCoord: '#6B4218', darkCoord: '#FAF0DC' },
  { id: 'lavender', label: 'Lavender', light: '#E4DFEE', dark: '#6E5E96', frame: '#28213B', lightCoord: '#433663', darkCoord: '#F2EFF9' },
];

export function extractBoardMatrix(
  fen: string
): Array<Array<{ piece: { color: Color; type: PieceSymbol } | null }>> {
  const rows: Array<Array<{ piece: { color: Color; type: PieceSymbol } | null }>> = [];
  const placement = (fen.split(' ')[0] ?? '').split('/');
  if (placement.length === 8) {
    for (let r = 0; r < 8; r += 1) {
      const row: Array<{ piece: { color: Color; type: PieceSymbol } | null }> = [];
      for (const ch of placement[r] ?? '') {
        if (ch >= '1' && ch <= '8') {
          const n = Number(ch);
          for (let k = 0; k < n; k += 1) row.push({ piece: null });
        } else if ('prnbqkPRNBQK'.includes(ch)) {
          const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
          const type = ch.toLowerCase() as PieceSymbol;
          row.push({ piece: { color, type } });
        }
      }
      while (row.length < 8) row.push({ piece: null });
      rows.push(row.slice(0, 8));
    }
    return rows;
  }

  const fallback = new Chess();
  return fallback.board().map((r) =>
    r.map((cell) => ({ piece: cell ? { color: cell.color, type: cell.type } : null }))
  );
}

const PIECE_UNICODE: Record<string, string> = {
  wk: '\u2654',
  wq: '\u2655',
  wr: '\u2656',
  wb: '\u2657',
  wn: '\u2658',
  wp: '\u2659',
  bk: '\u265A',
  bq: '\u265B',
  br: '\u265C',
  bb: '\u265D',
  bn: '\u265E',
  bp: '\u265F',
};

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 150);
}

export async function exportPositionPng(params: {
  readonly fen: string;
  readonly orientation: 'white' | 'black';
  readonly theme: BoardPalette;
  readonly appTheme?: ThemeMode;
  readonly title?: string;
  readonly subtitle?: string;
  readonly lastMoveUci?: string | null;
}): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const width = 960;
  const height = 1060;
  const boardSize = 840;
  const sq = boardSize / 8;
  const ox = (width - boardSize) / 2;
  const oy = 112;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const baseColors = BOARD_THEMES.find((t) => t.id === params.theme) ?? BOARD_THEMES[0];
  const triad = getThemeTriad(params.appTheme ?? 'dark');
  const rootStyle = typeof window !== 'undefined' ? window.getComputedStyle(document.documentElement) : null;
  const readVar = (name: string, fallback: string) => {
    const val = rootStyle?.getPropertyValue(name).trim();
    return val && val.length > 0 ? val : fallback;
  };
  const colors = {
    light: readVar('--board-light-custom', baseColors.light),
    dark: readVar('--board-dark-custom', baseColors.dark),
    frame: readVar('--board-frame-custom', baseColors.frame),
    lightCoord: readVar('--board-light-coord-custom', baseColors.lightCoord),
    darkCoord: readVar('--board-dark-coord-custom', baseColors.darkCoord),
  };
  const exportBg = readVar('--color-parlor-bg', triad.exportCanvas.bg);
  const exportTitle = readVar('--color-ivory', triad.exportCanvas.title);
  const exportAccent = readVar('--color-brass', triad.exportCanvas.accent);
  const whitePieceFill = readVar('--piece-w-fill', triad.pieces.white.fill);
  const whitePieceStroke = readVar('--piece-w-stroke', triad.pieces.white.stroke);
  const blackPieceFill = readVar('--piece-b-fill', triad.pieces.black.fill);

  ctx.fillStyle = exportBg;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = exportTitle;
  ctx.font = '600 32px Georgia, serif';
  ctx.fillText(params.title ?? "Levi's Castle", ox, 54);
  if (params.subtitle) {
    ctx.fillStyle = triad.exportCanvas.subtitle;
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText(params.subtitle, ox, 86);
  }

  ctx.fillStyle = colors.frame;
  ctx.fillRect(ox - 10, oy - 10, boardSize + 20, boardSize + 20);

  const matrix = extractBoardMatrix(params.fen);
  const lastFrom = params.lastMoveUci ? params.lastMoveUci.slice(0, 2) : null;
  const lastTo = params.lastMoveUci ? params.lastMoveUci.slice(2, 4) : null;

  for (let r = 0; r < 8; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const boardRow = params.orientation === 'white' ? r : 7 - r;
      const boardCol = params.orientation === 'white' ? c : 7 - c;
      const file = String.fromCharCode(97 + boardCol);
      const rank = String(8 - boardRow);
      const sqName = `${file}${rank}`;
      const isLight = (boardRow + boardCol) % 2 === 0;
      const x = ox + c * sq;
      const y = oy + r * sq;

      ctx.fillStyle = isLight ? colors.light : colors.dark;
      ctx.fillRect(x, y, sq, sq);

      if (sqName === lastFrom || sqName === lastTo) {
        ctx.fillStyle = triad.exportCanvas.lastMoveOverlay;
        ctx.fillRect(x, y, sq, sq);
      }

      if (c === 0) {
        ctx.fillStyle = isLight ? colors.lightCoord : colors.darkCoord;
        ctx.font = '600 14px ui-monospace, monospace';
        ctx.fillText(rank, x + 6, y + 18);
      }
      if (r === 7) {
        ctx.fillStyle = isLight ? colors.lightCoord : colors.darkCoord;
        ctx.font = '600 14px ui-monospace, monospace';
        ctx.fillText(file, x + sq - 15, y + sq - 7);
      }

      const piece = matrix[boardRow]?.[boardCol]?.piece;
      if (piece) {
        const glyph = PIECE_UNICODE[`${piece.color}${piece.type}`];
        ctx.font = `${Math.round(sq * 0.72)}px "Segoe UI Symbol", "Apple Symbols", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = piece.color === 'w' ? whitePieceFill : blackPieceFill;
        if (piece.color === 'w') {
          ctx.lineWidth = 3;
          ctx.strokeStyle = whitePieceStroke;
          ctx.strokeText(glyph, x + sq / 2, y + sq / 2 + 4);
        }
        ctx.fillText(glyph, x + sq / 2, y + sq / 2 + 4);
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      }
    }
  }

  ctx.fillStyle = triad.exportCanvas.meta;
  ctx.font = '400 14px ui-monospace, monospace';
  const shortFen = params.fen.length > 74 ? `${params.fen.slice(0, 71)}...` : params.fen;
  ctx.fillText(`FEN: ${shortFen}`, ox, oy + boardSize + 44);
  ctx.fillStyle = exportAccent;
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText("Levi's Castle", ox, oy + boardSize + 72);

  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      triggerBlobDownload(blob, `levis-castle-position-${Date.now()}.png`);
      resolve(true);
    }, 'image/png');
  });
}
