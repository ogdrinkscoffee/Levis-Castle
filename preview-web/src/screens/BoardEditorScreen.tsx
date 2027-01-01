import { useMemo, useState } from 'react';
import { DEFAULT_POSITION, type Color, type PieceSymbol, type Square } from 'chess.js';
import { BarChart3, BookMarked, CheckCircle2, Copy, Eraser, Play, RotateCcw, ShieldAlert } from 'lucide-react';
import type { BookmarkDraft } from '../components/BookmarkStudyModal';
import { ChessBoard } from '../components/ChessBoard';
import { ChessPiece } from '../components/ChessPiece';
import { parseFenStrict } from '../core/chessEngine';
import type { BoardPalette, ThemeMode } from '../core/storage';
import { getThemeTriad } from '../core/themeTriads';

type BrushTool =
  | { kind: 'erase' }
  | { kind: 'piece'; color: Color; type: PieceSymbol };

type Grid8 = Array<Array<{ color: Color; type: PieceSymbol } | null>>;

function fenToGrid(fen: string): {
  grid: Grid8;
  turn: Color;
  castling: string;
  ep: string;
} {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] || DEFAULT_POSITION.split(' ')[0];
  const turn: Color = parts[1] === 'b' ? 'b' : 'w';
  const castling = parts[2] || '-';
  const ep = parts[3] || '-';

  const grid: Grid8 = Array.from({ length: 8 }, () => Array(8).fill(null));
  const ranks = placement.split('/');
  for (let r = 0; r < 8 && r < ranks.length; r += 1) {
    let f = 0;
    for (const ch of ranks[r]) {
      if (ch >= '1' && ch <= '8') {
        f += Number(ch);
      } else if ('prnbqkPRNBQK'.includes(ch) && f < 8) {
        const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
        const type = ch.toLowerCase() as PieceSymbol;
        grid[r][f] = { color, type };
        f += 1;
      }
    }
  }
  return { grid, turn, castling, ep };
}

function gridToFen(grid: Grid8, turn: Color, castling: string, ep: string): string {
  const placement = grid
    .map((row) => {
      let out = '';
      let empties = 0;
      for (const cell of row) {
        if (!cell) {
          empties += 1;
        } else {
          if (empties > 0) {
            out += String(empties);
            empties = 0;
          }
          const ch = cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
          out += ch;
        }
      }
      if (empties > 0) out += String(empties);
      return out;
    })
    .join('/');
  const cleanCastling = castling || '-';
  const cleanEp = ep.trim() || '-';
  return `${placement} ${turn} ${cleanCastling} ${cleanEp} 0 1`;
}

const PIECE_TYPES: PieceSymbol[] = ['k', 'q', 'r', 'b', 'n', 'p'];

export interface BoardEditorScreenProps {
  boardPalette?: BoardPalette;
  appTheme?: ThemeMode;
  onPlayFromFen: (fen: string) => void;
  onAnalyzeFen: (fen: string) => void;
  onSaveToStudy?: (draft: BookmarkDraft) => void;
  onNotify: (msg: string) => void;
}

export function BoardEditorScreen({
  boardPalette = 'walnut',
  appTheme = 'dark',
  onPlayFromFen,
  onAnalyzeFen,
  onSaveToStudy,
  onNotify,
}: BoardEditorScreenProps) {
  const [fenText, setFenText] = useState(DEFAULT_POSITION);
  const [brush, setBrush] = useState<BrushTool>({ kind: 'piece', color: 'w', type: 'q' });
  const wells = getThemeTriad(appTheme).editorWells;

  const parsedParts = useMemo(() => fenToGrid(fenText), [fenText]);
  const validation = useMemo(() => parseFenStrict(fenText), [fenText]);

  const handleSquareClick = (sq: Square) => {
    const fileIdx = sq.charCodeAt(0) - 'a'.charCodeAt(0);
    const rankIdx = 8 - Number(sq[1]);
    if (rankIdx < 0 || rankIdx > 7 || fileIdx < 0 || fileIdx > 7) return;

    const nextGrid = parsedParts.grid.map((row) => [...row]);
    if (brush.kind === 'erase') {
      nextGrid[rankIdx][fileIdx] = null;
    } else {
      nextGrid[rankIdx][fileIdx] = { color: brush.color, type: brush.type };
    }
    setFenText(gridToFen(nextGrid, parsedParts.turn, parsedParts.castling, parsedParts.ep));
  };

  const toggleCastling = (flag: 'K' | 'Q' | 'k' | 'q') => {
    const set = new Set(parsedParts.castling === '-' ? [] : parsedParts.castling.split(''));
    if (set.has(flag)) set.delete(flag);
    else set.add(flag);
    const ordered = (['K', 'Q', 'k', 'q'] as const).filter((f) => set.has(f)).join('') || '-';
    setFenText(gridToFen(parsedParts.grid, parsedParts.turn, ordered, parsedParts.ep));
  };

  return (
    <div className="flex flex-col gap-5" data-testid="board-editor-screen">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
          Board Editor
        </h1>
        <p className="text-sm text-[var(--color-ivory-muted)]">
          Select a piece brush and click squares to customize the position. Legal positions can be played or analyzed immediately.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
          <div className="mx-auto w-full max-w-[560px]">
            <ChessBoard
              fen={fenText}
              orientation="white"
              theme={boardPalette}
              interactive={true}
              editorOnSquareClick={handleSquareClick}
              showCoordinates={true}
              label="Board Editor 2D Setup Grid"
            />
          </div>

          {/* FEN String & Strict Legal Status Banner */}
          <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="editor-fen-input" className="text-xs font-semibold text-[var(--color-ivory)]">
                FEN string
              </label>
              <button
                type="button"
                onClick={async () => {
                  if (!navigator.clipboard?.writeText) {
                    onNotify('Clipboard unavailable — copy the FEN field manually.');
                    return;
                  }
                  try {
                    await navigator.clipboard.writeText(fenText);
                    onNotify('FEN copied');
                  } catch (err) {
                    console.warn('[BoardEditor] Clipboard write failed:', err);
                    onNotify('Clipboard permission denied — copy the FEN field manually.');
                  }
                }}
                className="lr-press inline-flex min-h-[32px] items-center gap-1 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-[11px] font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                <Copy className="h-3 w-3" />
                Copy FEN
              </button>
            </div>
            <input
              id="editor-fen-input"
              type="text"
              value={fenText}
              onChange={(e) => setFenText(e.target.value)}
              className="font-mono-tabular min-h-[42px] w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
            />

            {validation.ok ? (
              <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-emerald-accent)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Valid legal chess position ready for play or analysis.
              </p>
            ) : (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-[var(--color-crimson-accent)]/50 bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-crimson-accent)]"
              >
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">{validation.error.message}</p>
                  <p className="mt-0.5 text-[var(--color-ivory-muted)]">{validation.error.fixHint}</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Brush Palette & Controls */}
        <aside className="lr-bevel-card flex min-w-0 flex-col gap-4 rounded-xl p-4 lg:col-span-5">
          {/* Piece Palette with High-Contrast Wells */}
          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold text-[var(--color-ivory)]">Piece brushes</p>

            {/* White pieces well: contrasted well tailored to active theme */}
            <div
              className="flex flex-col gap-1.5 rounded-lg border border-white/10 p-2.5 shadow-inner"
              style={{ backgroundColor: wells.whiteWellBg }}
            >
              <span className="text-[10px] font-semibold" style={{ color: wells.whiteWellLabel }}>
                White pieces
              </span>
              <div className="grid grid-cols-6 gap-1.5">
                {PIECE_TYPES.map((type) => {
                  const active = brush.kind === 'piece' && brush.color === 'w' && brush.type === type;
                  return (
                    <button
                      key={`w-${type}`}
                      type="button"
                      aria-label={`Select White ${type}`}
                      onClick={() => setBrush({ kind: 'piece', color: 'w', type })}
                      className={`lr-press flex h-11 items-center justify-center rounded border p-1 transition-all ${
                        active
                          ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] ring-2 ring-[var(--color-brass)]'
                          : 'border-white/15 hover:border-[var(--color-brass)]'
                      }`}
                      style={active ? undefined : { backgroundColor: wells.whiteTileBg }}
                    >
                      <ChessPiece color="w" type={type} className="h-8 w-8" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Black pieces well: light contrasted well tailored to active theme */}
            <div
              className="flex flex-col gap-1.5 rounded-lg border border-black/15 p-2.5 shadow-inner"
              style={{ backgroundColor: wells.blackWellBg }}
            >
              <span className="text-[10px] font-semibold" style={{ color: wells.blackWellLabel }}>
                Black pieces
              </span>
              <div className="grid grid-cols-6 gap-1.5">
                {PIECE_TYPES.map((type) => {
                  const active = brush.kind === 'piece' && brush.color === 'b' && brush.type === type;
                  return (
                    <button
                      key={`b-${type}`}
                      type="button"
                      aria-label={`Select Black ${type}`}
                      onClick={() => setBrush({ kind: 'piece', color: 'b', type })}
                      className="lr-press flex h-11 items-center justify-center rounded border p-1 transition-all"
                      style={{
                        backgroundColor: wells.blackTileBg,
                        borderColor: active ? wells.blackActiveBorder : 'rgba(0,0,0,0.16)',
                        boxShadow: active ? `0 0 0 2px ${wells.blackActiveBorder}` : undefined,
                      }}
                    >
                      <ChessPiece color="b" type={type} className="h-8 w-8" />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setBrush({ kind: 'erase' })}
                className={`lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-3 text-xs font-semibold ${
                  brush.kind === 'erase'
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                    : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory)] hover:border-[var(--color-brass)]'
                }`}
              >
                <Eraser className="h-3.5 w-3.5" />
                Eraser
              </button>
              <button
                type="button"
                onClick={() => setFenText(DEFAULT_POSITION)}
                className="lr-press inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Starting board
              </button>
              <button
                type="button"
                onClick={() => setFenText('4k3/8/8/8/8/8/8/4K3 w - - 0 1')}
                className="lr-press inline-flex min-h-[36px] items-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
              >
                Kings only
              </button>
              <button
                type="button"
                onClick={() => setFenText('8/8/8/8/8/8/8/8 w - - 0 1')}
                className="lr-press inline-flex min-h-[36px] items-center rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
              >
                Clear all
              </button>
            </div>
          </div>

          {/* Turn & Castling Rights */}
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--color-parlor-border)] pt-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ivory-muted)]">Side to move</span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['w', 'b'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() =>
                      setFenText(gridToFen(parsedParts.grid, t, parsedParts.castling, parsedParts.ep))
                    }
                    className={`lr-press min-h-[38px] rounded-md border text-xs font-semibold ${
                      parsedParts.turn === t
                        ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {t === 'w' ? 'White' : 'Black'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-[var(--color-ivory-muted)]">Castling rights</span>
              <div className="grid grid-cols-4 gap-1">
                {(['K', 'Q', 'k', 'q'] as const).map((flag) => {
                  const active = parsedParts.castling.includes(flag);
                  return (
                    <button
                      key={flag}
                      type="button"
                      onClick={() => toggleCastling(flag)}
                      className={`lr-press font-mono-tabular min-h-[38px] rounded-md border text-xs font-bold ${
                        active
                          ? 'border-[var(--color-brass)] bg-[var(--color-brass)] text-[var(--color-brass-ink)]'
                          : 'border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      {flag}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Launch Buttons */}
          <div className="flex flex-col gap-2 border-t border-[var(--color-parlor-border)] pt-3">
            <button
              type="button"
              disabled={!validation.ok}
              onClick={() => {
                if (validation.ok) onPlayFromFen(validation.value.fen());
              }}
              className="lr-press inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)] disabled:opacity-40"
            >
              <Play className="h-4 w-4" />
              Play from this position
            </button>
            <button
              type="button"
              disabled={!validation.ok}
              onClick={() => {
                if (validation.ok) onAnalyzeFen(validation.value.fen());
              }}
              className="lr-press inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-4 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-40"
            >
              <BarChart3 className="h-4 w-4" />
              Analyze in Review
            </button>
            {onSaveToStudy && (
              <button
                type="button"
                disabled={!validation.ok}
                onClick={() => {
                  if (validation.ok) {
                    onSaveToStudy({
                      title: 'Board Editor position',
                      fen: validation.value.fen(),
                      notes: '',
                      tags: ['editor'],
                    });
                  }
                }}
                className="lr-press inline-flex min-h-[42px] items-center justify-center gap-2 rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-4 text-xs font-medium text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] disabled:opacity-40"
              >
                <BookMarked className="h-4 w-4" />
                Bookmark to Study
              </button>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
