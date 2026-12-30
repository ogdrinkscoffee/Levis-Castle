import {extractBoardMatrix, formatEvalLabel, type GameReviewReport} from '../../packages/core/src/index.ts';
import type {ExtendedBoardTheme} from './localExtras.ts';

const THEME_EXPORT_COLORS: Record<ExtendedBoardTheme, {light: string; dark: string; frame: string}> = {
  walnut: {light: '#E7D5B7', dark: '#8C6239', frame: '#3B2B1E'},
  slate: {light: '#D7DDE4', dark: '#566A7E', frame: '#26303A'},
  tournament: {light: '#ECE6CD', dark: '#5E7F4E', frame: '#2C3826'},
  emerald: {light: '#E3EFE9', dark: '#2F6F5E', frame: '#19362E'},
  ocean: {light: '#DDEBF2', dark: '#3D6E8F', frame: '#1A3142'},
  midnight: {light: '#C5C8D4', dark: '#3B3F52', frame: '#181A24'},
};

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

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke object URL on the next tick to guarantee deterministic cleanup (RULE-06)
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 150);
}

/**
 * Renders the current board position onto an offscreen HTML5 Canvas and triggers
 * a crisp 960x1040 Position PNG download.
 */
export async function exportPositionPng(params: {
  readonly fen: string;
  readonly orientation: 'white' | 'black';
  readonly theme: ExtendedBoardTheme;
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

  const colors = THEME_EXPORT_COLORS[params.theme];

  // Background parlor card
  ctx.fillStyle = '#171412';
  ctx.fillRect(0, 0, width, height);

  // Header
  ctx.fillStyle = '#F4EDE1';
  ctx.font = '600 32px Georgia, serif';
  ctx.fillText(params.title ?? "Levi's Rook", ox, 54);
  if (params.subtitle) {
    ctx.fillStyle = '#B8AA97';
    ctx.font = '500 18px system-ui, sans-serif';
    ctx.fillText(params.subtitle, ox, 86);
  }

  // Board frame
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
        ctx.fillStyle = 'rgba(200, 155, 75, 0.36)';
        ctx.fillRect(x, y, sq, sq);
      }

      if (c === 0) {
        ctx.fillStyle = isLight ? '#5E4229' : '#EFE1C7';
        ctx.font = '600 14px ui-monospace, monospace';
        ctx.fillText(rank, x + 6, y + 18);
      }
      if (r === 7) {
        ctx.fillStyle = isLight ? '#5E4229' : '#EFE1C7';
        ctx.font = '600 14px ui-monospace, monospace';
        ctx.fillText(file, x + sq - 15, y + sq - 7);
      }

      const piece = matrix[boardRow]?.[boardCol]?.piece;
      if (piece) {
        const glyph = PIECE_UNICODE[`${piece.color}${piece.type}`];
        ctx.font = `${Math.round(sq * 0.72)}px "Segoe UI Symbol", "Apple Symbols", serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = piece.color === 'w' ? '#FAF6EE' : '#1E1916';
        if (piece.color === 'w') {
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#2B221B';
          ctx.strokeText(glyph, x + sq / 2, y + sq / 2 + 4);
        }
        ctx.fillText(glyph, x + sq / 2, y + sq / 2 + 4);
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      }
    }
  }

  // Footer FEN
  ctx.fillStyle = '#968977';
  ctx.font = '400 14px ui-monospace, monospace';
  const shortFen = params.fen.length > 74 ? `${params.fen.slice(0, 71)}...` : params.fen;
  ctx.fillText(`FEN: ${shortFen}`, ox, oy + boardSize + 44);
  ctx.fillStyle = '#C89B4B';
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText('levis-rook · offline analysis snapshot', ox, oy + boardSize + 72);

  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      triggerBlobDownload(blob, `levis-rook-position-${Date.now()}.png`);
      resolve(true);
    }, 'image/png');
  });
}

/**
 * Generates a crisp 1080x760 Game Review Scorecard PNG showing accuracy, ACPL,
 * phase bars, quality counts, and the evaluation advantage graph.
 */
export async function exportReviewScorecardPng(params: {
  readonly report: GameReviewReport;
  readonly whiteLabel?: string;
  readonly blackLabel?: string;
  readonly resultLabel?: string;
}): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const width = 1080;
  const height = 760;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  const {report} = params;

  ctx.fillStyle = '#171412';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = 'rgba(244,232,211,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 24, width - 48, height - 48);

  // Header
  ctx.fillStyle = '#F4EDE1';
  ctx.font = '600 34px Georgia, serif';
  ctx.fillText("Levi's Rook — Review Scorecard", 60, 82);
  ctx.fillStyle = '#B8AA97';
  ctx.font = '400 16px system-ui, sans-serif';
  ctx.fillText(report.engineLabel, 60, 112);

  if (params.resultLabel) {
    ctx.fillStyle = '#C89B4B';
    ctx.font = '600 20px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(params.resultLabel, width - 60, 82);
    ctx.textAlign = 'start';
  }

  // Side Accuracy Cards
  const drawSideCard = (
    x: number,
    y: number,
    w: number,
    label: string,
    summary: GameReviewReport['white'],
  ) => {
    ctx.fillStyle = '#211D1A';
    ctx.fillRect(x, y, w, 178);
    ctx.strokeStyle = 'rgba(244,232,211,0.14)';
    ctx.strokeRect(x, y, w, 178);

    ctx.fillStyle = '#968977';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText(label.toUpperCase(), x + 24, y + 34);

    ctx.fillStyle = '#F4EDE1';
    ctx.font = '600 52px ui-monospace, monospace';
    ctx.fillText(`${summary.accuracyPct.toFixed(1)}%`, x + 24, y + 92);

    ctx.fillStyle = '#B8AA97';
    ctx.font = '400 16px ui-monospace, monospace';
    const estPerf = summary.estimatedPerfRating ? ` · Est. ${summary.estimatedPerfRating} (not FIDE)` : '';
    ctx.fillText(`Avg loss ${summary.avgCpLoss} cp${estPerf}`, x + 24, y + 122);

    ctx.font = '600 15px ui-monospace, monospace';
    ctx.fillStyle = '#38B882';
    ctx.fillText(`Best ${summary.counts.Best}`, x + 24, y + 154);
    ctx.fillStyle = '#EB8A52';
    ctx.fillText(`Mistake ${summary.counts.Mistake}`, x + 132, y + 154);
    ctx.fillStyle = '#DF5B4F';
    ctx.fillText(`Blunder ${summary.counts.Blunder}`, x + 266, y + 154);
  };

  drawSideCard(60, 148, 464, params.whiteLabel ?? 'White', report.white);
  drawSideCard(556, 148, 464, params.blackLabel ?? 'Black', report.black);

  // Phase Accuracy Bars
  if (report.phases && report.phases.length > 0) {
    ctx.fillStyle = '#968977';
    ctx.font = '600 14px system-ui, sans-serif';
    ctx.fillText('PHASE ACCURACY', 60, 368);

    const cardW = 304;
    report.phases.forEach((ph, idx) => {
      const px = 60 + idx * (cardW + 24);
      const py = 382;
      ctx.fillStyle = '#211D1A';
      ctx.fillRect(px, py, cardW, 102);
      ctx.strokeStyle = 'rgba(244,232,211,0.12)';
      ctx.strokeRect(px, py, cardW, 102);

      ctx.fillStyle = '#F4EDE1';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.fillText(ph.phase.charAt(0).toUpperCase() + ph.phase.slice(1), px + 18, py + 28);

      const drawBar = (by: number, label: string, val: number | null, fill: string) => {
        ctx.fillStyle = '#968977';
        ctx.font = '500 13px ui-monospace, monospace';
        ctx.fillText(label, px + 18, by + 11);
        ctx.fillStyle = '#171412';
        ctx.fillRect(px + 42, by, 182, 12);
        if (val !== null) {
          ctx.fillStyle = fill;
          ctx.fillRect(px + 42, by, Math.max(2, (val / 100) * 182), 12);
        }
        ctx.fillStyle = '#F4EDE1';
        ctx.textAlign = 'right';
        ctx.fillText(val !== null ? `${val.toFixed(0)}%` : '—', px + cardW - 18, by + 11);
        ctx.textAlign = 'start';
      };
      drawBar(py + 46, 'W', ph.whiteAccuracyPct, '#F4EDE1');
      drawBar(py + 70, 'B', ph.blackAccuracyPct, '#C89B4B');
    });
  }

  // Eval Graph
  const gx = 60;
  const gy = 526;
  const gw = width - 120;
  const gh = 160;
  ctx.fillStyle = '#1A1613';
  ctx.fillRect(gx, gy, gw, gh);
  ctx.strokeStyle = 'rgba(244,232,211,0.14)';
  ctx.strokeRect(gx, gy, gw, gh);

  ctx.strokeStyle = 'rgba(244,232,211,0.2)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(gx, gy + gh / 2);
  ctx.lineTo(gx + gw, gy + gh / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (report.evalSeriesCp.length >= 2) {
    const maxCp = 700;
    ctx.beginPath();
    ctx.moveTo(gx, gy + gh / 2);
    report.evalSeriesCp.forEach((cp, idx) => {
      const px = gx + (idx / Math.max(1, report.evalSeriesCp.length - 1)) * gw;
      const clamped = Math.max(-maxCp, Math.min(maxCp, cp));
      const py = gy + gh / 2 - (clamped / maxCp) * (gh / 2 - 10);
      ctx.lineTo(px, py);
    });
    ctx.lineTo(gx + gw, gy + gh / 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(200,155,75,0.18)';
    ctx.fill();

    ctx.beginPath();
    report.evalSeriesCp.forEach((cp, idx) => {
      const px = gx + (idx / Math.max(1, report.evalSeriesCp.length - 1)) * gw;
      const clamped = Math.max(-maxCp, Math.min(maxCp, cp));
      const py = gy + gh / 2 - (clamped / maxCp) * (gh / 2 - 10);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.strokeStyle = '#C89B4B';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.fillStyle = '#968977';
  ctx.font = '400 13px ui-monospace, monospace';
  const lastEval = report.evalSeriesCp[report.evalSeriesCp.length - 1] ?? 0;
  ctx.fillText(`Analyzed ${report.analyzedPlies} plies · Final eval ${formatEvalLabel(lastEval)}`, gx, gy + gh + 28);

  return new Promise<boolean>((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve(false);
        return;
      }
      triggerBlobDownload(blob, `levis-rook-scorecard-${Date.now()}.png`);
      resolve(true);
    }, 'image/png');
  });
}
