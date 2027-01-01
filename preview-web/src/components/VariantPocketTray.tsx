import type { Color } from 'chess.js';
import { ChessPiece } from './ChessPiece';
import {
  DROPPABLE_PIECES,
  type DroppablePiece,
  type VariantPocket,
} from '../variants/registry';

export interface VariantPocketTrayProps {
  readonly color: Color;
  readonly pocket: VariantPocket;
  readonly selectedPiece: DroppablePiece | null;
  readonly interactive: boolean;
  readonly onSelectPiece: (piece: DroppablePiece | null) => void;
  readonly label?: string;
}

const PIECE_LABELS: Record<DroppablePiece, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

/**
 * Strictly 2D recessed pocket tray for Crazyhouse captured pieces.
 * Reuses the active inline theme-colored ChessPiece SVG style.
 */
export function VariantPocketTray({
  color,
  pocket,
  selectedPiece,
  interactive,
  onSelectPiece,
  label,
}: VariantPocketTrayProps) {
  const sideLabel = label ?? (color === 'w' ? 'White pocket' : 'Black pocket');

  return (
    <div
      data-testid={`pocket-tray-${color}`}
      role="group"
      aria-label={sideLabel}
      className="lr-recessed-well flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5"
    >
      <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[var(--color-ivory-subtle)]">
        {color === 'w' ? 'White' : 'Black'} pocket
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {DROPPABLE_PIECES.map((piece) => {
          const count = pocket[piece];
          const isSelected = interactive && selectedPiece === piece && count > 0;
          const disabled = !interactive || count <= 0;
          return (
            <button
              key={piece}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={`Drop ${color === 'w' ? 'White' : 'Black'} ${PIECE_LABELS[piece]} (${count})`}
              data-active={isSelected ? 'true' : 'false'}
              data-testid={`pocket-${color}-${piece}`}
              onClick={() => onSelectPiece(isSelected ? null : piece)}
              className="lr-keycap-chip relative flex h-9 w-9 items-center justify-center rounded-lg p-1 disabled:cursor-default disabled:opacity-30"
            >
              <ChessPiece type={piece} color={color} className="h-6 w-6" />
              <span
                className="font-mono-tabular absolute -bottom-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-1 text-[9px] font-bold text-[var(--color-ivory)]"
                aria-hidden="true"
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
