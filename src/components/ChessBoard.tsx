import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {Color, PieceSymbol, Square} from 'chess.js';
import type {PlayerColor} from '../../packages/contracts/src/index.ts';
import {
  extractBoardMatrix,
  getAttackedSquaresForColor,
  getKingInCheckSquare,
  getLegalTargetSquares,
  isPromotionMove,
} from '../../packages/core/src/index.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {ChessPiece} from './ChessPiece.tsx';

export interface HintMoveOverlay {
  readonly from: Square;
  readonly to: Square;
}

export interface ChessBoardProps {
  readonly fen: string;
  readonly orientation: PlayerColor;
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly interactive: boolean;
  readonly allowedColor?: PlayerColor | 'both';
  readonly lastMoveUci?: string | null;
  readonly hintSquare?: Square | null;
  readonly hintMove?: HintMoveOverlay | null;
  readonly autoPromoteQueen?: boolean;
  readonly confirmMove?: boolean;
  readonly showThreats?: boolean;
  readonly editorOnSquareClick?: (square: Square) => void;
  readonly clearAnnotationsKey?: string | number;
  readonly onMove: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  readonly label?: string;
}

interface AnnotationArrow {
  readonly from: Square;
  readonly to: Square;
}

interface DragState {
  readonly pointerId: number;
  readonly from: Square;
  readonly piece: {readonly type: PieceSymbol; readonly color: Color};
  readonly startX: number;
  readonly startY: number;
  readonly x: number;
  readonly y: number;
  readonly moved: boolean;
  readonly hoverSquare: Square | null;
}

interface RightDragState {
  readonly pointerId: number;
  readonly from: Square;
  readonly to: Square;
}

const THEME_COLORS: Record<
  ExtendedBoardTheme,
  {light: string; dark: string; lightCoord: string; darkCoord: string; frame: string}
> = {
  walnut: {
    light: '#E7D5B7',
    dark: '#8C6239',
    lightCoord: '#6F4A27',
    darkCoord: '#EFE1C7',
    frame: '#3B2B1E',
  },
  slate: {
    light: '#D7DDE4',
    dark: '#566A7E',
    lightCoord: '#3B4C5D',
    darkCoord: '#E3E9EF',
    frame: '#26303A',
  },
  tournament: {
    light: '#ECE6CD',
    dark: '#5E7F4E',
    lightCoord: '#3E5A31',
    darkCoord: '#F2EEDB',
    frame: '#2C3826',
  },
  emerald: {
    light: '#E3EFE9',
    dark: '#2F6F5E',
    lightCoord: '#1E5245',
    darkCoord: '#E3EFE9',
    frame: '#19362E',
  },
  ocean: {
    light: '#DDEBF2',
    dark: '#3D6E8F',
    lightCoord: '#254D69',
    darkCoord: '#E5F2F8',
    frame: '#1A3142',
  },
  midnight: {
    light: '#C5C8D4',
    dark: '#3B3F52',
    lightCoord: '#2A2D3D',
    darkCoord: '#D5D8E3',
    frame: '#181A24',
  },
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const PROMOTION_OPTIONS: readonly {piece: Exclude<PieceSymbol, 'p' | 'k'>; label: string}[] = [
  {piece: 'q', label: 'Queen'},
  {piece: 'r', label: 'Rook'},
  {piece: 'b', label: 'Bishop'},
  {piece: 'n', label: 'Knight'},
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

function squareToGridCoords(
  square: Square,
  orientation: PlayerColor,
): {col: number; row: number} {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = Number(square[1]) - 1;
  if (orientation === 'white') {
    return {col: fileIdx, row: 7 - rankIdx};
  }
  return {col: 7 - fileIdx, row: rankIdx};
}

function gridCoordsToSquare(
  col: number,
  row: number,
  orientation: PlayerColor,
): Square {
  const clampedCol = Math.max(0, Math.min(7, col));
  const clampedRow = Math.max(0, Math.min(7, row));
  const fileIdx = orientation === 'white' ? clampedCol : 7 - clampedCol;
  const rankNum = orientation === 'white' ? 8 - clampedRow : clampedRow + 1;
  return `${FILES[fileIdx]}${rankNum}` as Square;
}

function squareCenterPct(
  square: Square,
  orientation: PlayerColor,
): {cx: number; cy: number} {
  const {col, row} = squareToGridCoords(square, orientation);
  return {cx: col * 12.5 + 6.25, cy: row * 12.5 + 6.25};
}

function arrowKey(arrow: AnnotationArrow): string {
  return `${arrow.from}-${arrow.to}`;
}

function computeArrowLineGeometry(
  from: Square,
  to: Square,
  orientation: PlayerColor,
): {x1: number; y1: number; x2: number; y2: number} {
  const start = squareCenterPct(from, orientation);
  const end = squareCenterPct(to, orientation);
  const dx = end.cx - start.cx;
  const dy = end.cy - start.cy;
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    return {x1: start.cx, y1: start.cy, x2: end.cx, y2: end.cy};
  }
  const ux = dx / len;
  const uy = dy / len;
  // Slightly trim start & end so arrowhead lands cleanly inside target square.
  return {
    x1: start.cx + ux * 1.6,
    y1: start.cy + uy * 1.6,
    x2: end.cx - ux * 2.4,
    y2: end.cy - uy * 2.4,
  };
}

export function ChessBoard({
  fen,
  orientation,
  theme,
  showCoordinates,
  showLegalMoves,
  interactive,
  allowedColor = 'both',
  lastMoveUci = null,
  hintSquare = null,
  hintMove = null,
  autoPromoteQueen = false,
  confirmMove = false,
  showThreats = false,
  editorOnSquareClick,
  clearAnnotationsKey,
  onMove,
  label = 'Chessboard',
}: ChessBoardProps) {
  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [focusedSquare, setFocusedSquare] = useState<Square>('e2');
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: Color;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    from: Square;
    to: Square;
    promotion?: PieceSymbol;
  } | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [rightDrag, setRightDrag] = useState<RightDragState | null>(null);
  const [highlightedSquares, setHighlightedSquares] = useState<readonly Square[]>([]);
  const [arrows, setArrows] = useState<readonly AnnotationArrow[]>([]);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const squareRefs = useRef<Map<Square, HTMLButtonElement | null>>(new Map());
  const suppressNextClickRef = useRef(false);

  const palette = THEME_COLORS[theme];

  const matrix = useMemo(() => extractBoardMatrix(fen), [fen]);
  const checkSquare = useMemo(() => getKingInCheckSquare(fen), [fen]);

  const turnColor: PlayerColor = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const opponentColor: PlayerColor = turnColor === 'white' ? 'black' : 'white';
  const canInteractTurn =
    !editorOnSquareClick &&
    interactive &&
    (allowedColor === 'both' || allowedColor === turnColor);

  const threatenedSquares = useMemo(() => {
    if (!showThreats || editorOnSquareClick) {
      return new Set<Square>();
    }
    return getAttackedSquaresForColor(fen, opponentColor);
  }, [fen, showThreats, opponentColor, editorOnSquareClick]);

  const activeSourceSquare = dragState?.moved ? dragState.from : selectedSquare;
  const legalTargets = useMemo(() => {
    if (!activeSourceSquare || !canInteractTurn) {
      return new Set<Square>();
    }
    return new Set(getLegalTargetSquares(fen, activeSourceSquare));
  }, [fen, activeSourceSquare, canInteractTurn]);

  const lastFrom =
    lastMoveUci && lastMoveUci.length >= 4 ? (lastMoveUci.slice(0, 2) as Square) : null;
  const lastTo =
    lastMoveUci && lastMoveUci.length >= 4 ? (lastMoveUci.slice(2, 4) as Square) : null;

  const displayRows = useMemo(() => {
    const orderedRows = orientation === 'white' ? matrix : [...matrix].reverse();
    return orderedRows.map((row) => (orientation === 'white' ? row : [...row].reverse()));
  }, [matrix, orientation]);

  const clearAnnotations = useCallback(() => {
    setHighlightedSquares([]);
    setArrows([]);
    setRightDrag(null);
  }, []);

  // Clear annotations when requested (e.g., new game or reset).
  useEffect(() => {
    clearAnnotations();
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPendingConfirm(null);
    setDragState(null);
  }, [clearAnnotationsKey, clearAnnotations]);

  // Cancel selection/drag if turn becomes non-interactive.
  useEffect(() => {
    if (!canInteractTurn) {
      setDragState(null);
      setSelectedSquare(null);
    }
  }, [canInteractTurn]);

  // Global Escape handler while dragging or annotating.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (dragState || pendingPromotion || selectedSquare || arrows.length > 0 || highlightedSquares.length > 0) {
          setDragState(null);
          setRightDrag(null);
          setPendingPromotion(null);
          setSelectedSquare(null);
          clearAnnotations();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dragState, pendingPromotion, selectedSquare, arrows.length, highlightedSquares.length, clearAnnotations]);

  function getSquareFromClientPoint(clientX: number, clientY: number): Square | null {
    const grid = gridRef.current;
    if (!grid) {
      return null;
    }
    const rect = grid.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    return gridCoordsToSquare(col, row, orientation);
  }

  function isOwnPiece(piece: {type: PieceSymbol; color: Color} | null): boolean {
    if (!piece) {
      return false;
    }
    return (piece.color === 'w' && turnColor === 'white') || (piece.color === 'b' && turnColor === 'black');
  }

  function finalizeMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (confirmMove) {
      setPendingConfirm({from, to, promotion});
      return;
    }
    clearAnnotations();
    onMove(from, to, promotion);
    setSelectedSquare(null);
  }

  function attemptMove(from: Square, to: Square): boolean {
    const targets = new Set(getLegalTargetSquares(fen, from));
    if (!targets.has(to)) {
      return false;
    }
    if (isPromotionMove(fen, from, to)) {
      if (autoPromoteQueen) {
        finalizeMove(from, to, 'q');
        return true;
      }
      setPendingPromotion({
        from,
        to,
        color: turnColor === 'white' ? 'w' : 'b',
      });
      return true;
    }
    finalizeMove(from, to);
    return true;
  }

  function handleSquareClick(square: Square, piece: {type: PieceSymbol; color: Color} | null) {
    if (editorOnSquareClick) {
      editorOnSquareClick(square);
      return;
    }
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (!canInteractTurn || pendingPromotion) {
      return;
    }
    if (pendingConfirm) {
      if (pendingConfirm.to === square) {
        const chosen = pendingConfirm;
        setPendingConfirm(null);
        clearAnnotations();
        onMove(chosen.from, chosen.to, chosen.promotion);
        setSelectedSquare(null);
        return;
      }
      setPendingConfirm(null);
    }

    if (selectedSquare) {
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }
      if (attemptMove(selectedSquare, square)) {
        return;
      }
    }

    if (isOwnPiece(piece)) {
      setSelectedSquare(square);
    } else {
      setSelectedSquare(null);
    }
  }

  function handleSquarePointerDown(
    e: ReactPointerEvent<HTMLButtonElement>,
    square: Square,
    piece: {type: PieceSymbol; color: Color} | null,
  ) {
    setFocusedSquare(square);

    // Right-click starts square highlight / arrow annotation (works even when inspecting history).
    if (e.button === 2) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setRightDrag({pointerId: e.pointerId, from: square, to: square});
      return;
    }

    if (e.button !== 0 || !canInteractTurn || pendingPromotion) {
      return;
    }

    if (piece && isOwnPiece(piece)) {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDragState({
        pointerId: e.pointerId,
        from: square,
        piece,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        moved: false,
        hoverSquare: square,
      });
    }
  }

  function handleGridPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (rightDrag && e.pointerId === rightDrag.pointerId) {
      const sq = getSquareFromClientPoint(e.clientX, e.clientY);
      if (sq && sq !== rightDrag.to) {
        setRightDrag({...rightDrag, to: sq});
      }
      return;
    }

    if (!dragState || e.pointerId !== dragState.pointerId) {
      return;
    }
    const dist = Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY);
    const moved = dragState.moved || dist >= 6;
    const hoverSquare = getSquareFromClientPoint(e.clientX, e.clientY);
    setDragState({
      ...dragState,
      x: e.clientX,
      y: e.clientY,
      moved,
      hoverSquare,
    });
  }

  function handleGridPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (rightDrag && e.pointerId === rightDrag.pointerId) {
      const dropSquare = getSquareFromClientPoint(e.clientX, e.clientY) ?? rightDrag.to;
      if (dropSquare === rightDrag.from) {
        setHighlightedSquares((prev) =>
          prev.includes(dropSquare)
            ? prev.filter((sq) => sq !== dropSquare)
            : [...prev, dropSquare],
        );
      } else {
        const nextArrow: AnnotationArrow = {from: rightDrag.from, to: dropSquare};
        const key = arrowKey(nextArrow);
        setArrows((prev) =>
          prev.some((a) => arrowKey(a) === key)
            ? prev.filter((a) => arrowKey(a) !== key)
            : [...prev, nextArrow],
        );
      }
      setRightDrag(null);
      return;
    }

    if (!dragState || e.pointerId !== dragState.pointerId) {
      return;
    }

    const finishedDrag = dragState;
    setDragState(null);

    if (!finishedDrag.moved) {
      // Allow normal onClick to handle click-to-move.
      return;
    }

    suppressNextClickRef.current = true;
    const dropSquare = getSquareFromClientPoint(e.clientX, e.clientY);
    if (dropSquare && dropSquare !== finishedDrag.from) {
      const moved = attemptMove(finishedDrag.from, dropSquare);
      if (!moved) {
        // Keep piece selected briefly or clear cleanly on invalid drop.
        setSelectedSquare(null);
      }
    }
  }

  function handleGridPointerCancel(e: ReactPointerEvent<HTMLDivElement>) {
    if (rightDrag && e.pointerId === rightDrag.pointerId) {
      setRightDrag(null);
    }
    if (dragState && e.pointerId === dragState.pointerId) {
      setDragState(null);
    }
  }

  function handleSquareKeyDown(
    e: ReactKeyboardEvent<HTMLButtonElement>,
    square: Square,
  ) {
    const {col, row} = squareToGridCoords(square, orientation);
    let nextCol = col;
    let nextRow = row;

    if (e.key === 'ArrowUp') {
      nextRow = Math.max(0, row - 1);
    } else if (e.key === 'ArrowDown') {
      nextRow = Math.min(7, row + 1);
    } else if (e.key === 'ArrowLeft') {
      nextCol = Math.max(0, col - 1);
    } else if (e.key === 'ArrowRight') {
      nextCol = Math.min(7, col + 1);
    } else if (e.key === 'Home') {
      nextCol = 0;
    } else if (e.key === 'End') {
      nextCol = 7;
    } else {
      return;
    }

    e.preventDefault();
    const targetSquare = gridCoordsToSquare(nextCol, nextRow, orientation);
    setFocusedSquare(targetSquare);
    squareRefs.current.get(targetSquare)?.focus();
  }

  function handlePromotionPick(piece: Exclude<PieceSymbol, 'p' | 'k'>) {
    if (!pendingPromotion) {
      return;
    }
    const req = pendingPromotion;
    setPendingPromotion(null);
    finalizeMove(req.from, req.to, piece);
  }

  const gridRect = dragState?.moved ? gridRef.current?.getBoundingClientRect() ?? null : null;
  const gridZoomX =
    gridRect && gridRef.current && gridRef.current.offsetWidth > 0
      ? gridRect.width / gridRef.current.offsetWidth
      : 1;
  const gridZoomY =
    gridRect && gridRef.current && gridRef.current.offsetHeight > 0
      ? gridRect.height / gridRef.current.offsetHeight
      : 1;
  const highlightedSet = useMemo(() => new Set(highlightedSquares), [highlightedSquares]);

  const previewArrow: AnnotationArrow | null =
    rightDrag && rightDrag.from !== rightDrag.to
      ? {from: rightDrag.from, to: rightDrag.to}
      : null;

  return (
    <div
      className="lr-board-frame relative w-full select-none"
      style={{backgroundColor: palette.frame}}
    >
      <div
        ref={gridRef}
        role="grid"
        aria-label={label}
        onContextMenu={(e) => e.preventDefault()}
        onPointerMove={handleGridPointerMove}
        onPointerUp={handleGridPointerUp}
        onPointerCancel={handleGridPointerCancel}
        className="lr-board-vignette relative grid aspect-square w-full grid-cols-8 overflow-hidden rounded-[4px] ring-1 ring-black/45"
      >
        {displayRows.map((row, rowIdx) =>
          row.map((cell, colIdx) => {
            const fileChar = cell.square[0];
            const rankChar = cell.square[1];
            const fileIndex = fileChar.charCodeAt(0) - 97;
            const rankNum = Number(rankChar);
            const isLight = (fileIndex + rankNum) % 2 === 1;

            const isSelected = selectedSquare === cell.square;
            const isLast = lastFrom === cell.square || lastTo === cell.square;
            const isTarget = showLegalMoves && legalTargets.has(cell.square);
            const isDragOrigin = Boolean(dragState?.moved && dragState.from === cell.square);
            const isDragHover = Boolean(
              dragState?.moved &&
                dragState.hoverSquare === cell.square &&
                legalTargets.has(cell.square),
            );
            const isCheck = checkSquare === cell.square;
            const isHintSquare =
              hintSquare === cell.square ||
              hintMove?.from === cell.square ||
              hintMove?.to === cell.square;
            const isAnnotated = highlightedSet.has(cell.square);
            const isConfirmSquare =
              pendingConfirm?.from === cell.square || pendingConfirm?.to === cell.square;
            const isThreatened = Boolean(
              showThreats &&
                cell.piece &&
                isOwnPiece(cell.piece) &&
                threatenedSquares.has(cell.square),
            );

            const bg = isLight ? palette.light : palette.dark;
            const coordColor = isLight ? palette.lightCoord : palette.darkCoord;

            const pieceLabel = cell.piece
              ? `${cell.piece.color === 'w' ? 'White' : 'Black'} ${PIECE_NAMES[cell.piece.type]}`
              : 'empty';

            return (
              <button
                key={cell.square}
                ref={(el) => {
                  squareRefs.current.set(cell.square, el);
                }}
                type="button"
                role="gridcell"
                tabIndex={focusedSquare === cell.square ? 0 : -1}
                data-square={cell.square}
                aria-label={`${cell.square}, ${pieceLabel}`}
                aria-pressed={isSelected}
                onClick={() => handleSquareClick(cell.square, cell.piece)}
                onPointerDown={(e) => handleSquarePointerDown(e, cell.square, cell.piece)}
                onKeyDown={(e) => handleSquareKeyDown(e, cell.square)}
                onFocus={() => setFocusedSquare(cell.square)}
                className={`relative flex aspect-square items-center justify-center p-0 transition-[filter] duration-100 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#C89B4B] ${
                  canInteractTurn && isOwnPiece(cell.piece) ? 'touch-none' : ''
                }`}
                style={{backgroundColor: bg}}
              >
                {/* Last move highlight */}
                {isLast && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: isLight
                        ? 'rgba(200, 155, 75, 0.42)'
                        : 'rgba(200, 155, 75, 0.36)',
                    }}
                  />
                )}

                {/* User right-click square highlight */}
                {isAnnotated && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{backgroundColor: 'rgba(223, 91, 79, 0.48)'}}
                  />
                )}

                {/* Selected square highlight */}
                {isSelected && (
                  <span
                    className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[#C89B4B]"
                    style={{backgroundColor: 'rgba(200, 155, 75, 0.46)'}}
                  />
                )}

                {/* Drag hover target ring */}
                {isDragHover && (
                  <span className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[#F4EDE1]/90" />
                )}

                {/* Hint square highlight */}
                {isHintSquare && !isSelected && (
                  <span
                    className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[#38B882]"
                    style={{backgroundColor: 'rgba(56, 184, 130, 0.30)'}}
                  />
                )}

                {/* King in check glow */}
                {isCheck && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle at center, rgba(223,91,79,0.85) 0%, rgba(223,91,79,0.38) 58%, transparent 80%)',
                    }}
                  />
                )}

                {/* Confirm-move pending highlight */}
                {isConfirmSquare && (
                  <span
                    className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[#38B882]"
                    style={{backgroundColor: 'rgba(56, 184, 130, 0.34)'}}
                  />
                )}

                {/* Subtle opponent threat indicator on friendly pieces */}
                {isThreatened && !isCheck && (
                  <span
                    className="pointer-events-none absolute left-1 top-1 z-10 h-2 w-2 rounded-full bg-[var(--color-crimson-accent)] shadow"
                    aria-hidden="true"
                  />
                )}

                {/* Rank coordinate (left edge) */}
                {showCoordinates && colIdx === 0 && (
                  <span
                    className="pointer-events-none absolute left-1 top-0.5 text-[10px] font-semibold leading-none sm:text-[11px]"
                    style={{color: coordColor}}
                  >
                    {rankChar}
                  </span>
                )}

                {/* File coordinate (bottom edge) */}
                {showCoordinates && rowIdx === 7 && (
                  <span
                    className="pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-semibold leading-none sm:text-[11px]"
                    style={{color: coordColor}}
                  >
                    {fileChar}
                  </span>
                )}

                {/* Chess Piece */}
                {cell.piece && (
                  <span
                    key={`${cell.square}-${cell.piece.color}-${cell.piece.type}-${lastTo === cell.square ? lastMoveUci : 's'}`}
                    className={`pointer-events-none relative z-10 flex h-full w-full items-center justify-center ${
                      isDragOrigin ? 'opacity-25' : ''
                    } ${lastTo === cell.square ? 'lr-piece-animate' : ''}`}
                  >
                    <ChessPiece type={cell.piece.type} color={cell.piece.color} />
                  </span>
                )}

                {/* Legal move dot / capture ring */}
                {isTarget && !cell.piece && (
                  <span className="pointer-events-none relative z-10 h-[28%] w-[28%] rounded-full bg-black/26" />
                )}
                {isTarget && cell.piece && (
                  <span className="pointer-events-none absolute inset-[6%] z-10 rounded-full border-[3.5px] border-black/32 sm:border-[4.5px]" />
                )}
              </button>
            );
          }),
        )}

        {/* SVG Annotation & Engine-Hint Arrow Overlay */}
        {(arrows.length > 0 || previewArrow || hintMove) && (
          <svg
            viewBox="0 0 100 100"
            className="pointer-events-none absolute inset-0 z-20 h-full w-full"
            aria-hidden="true"
          >
            <defs>
              <marker
                id="lr-arrow-user"
                markerWidth="3.2"
                markerHeight="3.2"
                refX="2.1"
                refY="1.6"
                orient="auto"
              >
                <path d="M 0 0 L 3.2 1.6 L 0 3.2 z" fill="rgba(229, 165, 65, 0.90)" />
              </marker>
              <marker
                id="lr-arrow-hint"
                markerWidth="3.2"
                markerHeight="3.2"
                refX="2.1"
                refY="1.6"
                orient="auto"
              >
                <path d="M 0 0 L 3.2 1.6 L 0 3.2 z" fill="rgba(56, 184, 130, 0.92)" />
              </marker>
            </defs>

            {hintMove &&
              (() => {
                const line = computeArrowLineGeometry(
                  hintMove.from,
                  hintMove.to,
                  orientation,
                );
                return (
                  <line
                    x1={line.x1}
                    y1={line.y1}
                    x2={line.x2}
                    y2={line.y2}
                    stroke="rgba(56, 184, 130, 0.85)"
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    markerEnd="url(#lr-arrow-hint)"
                  />
                );
              })()}

            {[...arrows, ...(previewArrow ? [previewArrow] : [])].map((arrow, idx) => {
              const line = computeArrowLineGeometry(arrow.from, arrow.to, orientation);
              return (
                <line
                  key={`${arrowKey(arrow)}-${idx}`}
                  data-arrow={`${arrow.from}-${arrow.to}`}
                  x1={line.x1}
                  y1={line.y1}
                  x2={line.x2}
                  y2={line.y2}
                  stroke="rgba(229, 165, 65, 0.86)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  markerEnd="url(#lr-arrow-user)"
                />
              );
            })}
          </svg>
        )}

        {/* Dragged Piece Ghost (GPU transform-only, zero layout shift) */}
        {dragState?.moved && gridRect && (
          <div
            className="pointer-events-none absolute left-0 top-0 z-30 flex items-center justify-center"
            style={{
              width: '12.5%',
              height: '12.5%',
              transform: `translate3d(${(dragState.x - gridRect.left - gridRect.width / 16) / gridZoomX}px, ${
                (dragState.y - gridRect.top - gridRect.height / 16) / gridZoomY
              }px, 0) scale(1.12)`,
            }}
            aria-hidden="true"
          >
            <ChessPiece type={dragState.piece.type} color={dragState.piece.color} />
          </div>
        )}
      </div>

      {/* Inline Pawn Promotion Picker */}
      {pendingPromotion && (
        <div
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Choose promotion piece"
        >
          <div className="w-full max-w-[290px] rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] p-4 shadow-2xl">
            <p className="mb-3 text-center text-sm font-medium text-[var(--color-ivory)]">
              Promote pawn to
            </p>
            <div className="grid grid-cols-4 gap-2">
              {PROMOTION_OPTIONS.map((opt) => (
                <button
                  key={opt.piece}
                  type="button"
                  onClick={() => handlePromotionPick(opt.piece)}
                  aria-label={`Promote to ${opt.label}`}
                  className="flex flex-col items-center gap-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-elevated)] p-2 hover:border-[var(--color-brass)]"
                >
                  <ChessPiece
                    type={opt.piece}
                    color={pendingPromotion.color}
                    className="h-10 w-10"
                  />
                  <span className="text-[11px] text-[var(--color-ivory-muted)]">{opt.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="mt-3 w-full rounded py-1.5 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      {/* Confirm Move Safeguard Bar */}
      {pendingConfirm && (
        <div
          className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded border border-[var(--color-emerald-accent)]/60 bg-[var(--color-parlor-surface)] px-3 py-1.5 shadow-xl"
          role="dialog"
          aria-label="Confirm move"
        >
          <span className="font-mono-tabular text-xs font-medium text-[var(--color-ivory)]">
            {pendingConfirm.from}→{pendingConfirm.to}
            {pendingConfirm.promotion ? `=${pendingConfirm.promotion.toUpperCase()}` : ''}
          </span>
          <button
            type="button"
            onClick={() => {
              const chosen = pendingConfirm;
              setPendingConfirm(null);
              clearAnnotations();
              onMove(chosen.from, chosen.to, chosen.promotion);
              setSelectedSquare(null);
            }}
            className="rounded bg-[var(--color-emerald-accent)] px-2.5 py-0.5 text-xs font-semibold text-[#102018]"
          >
            Confirm
          </button>
          <button
            type="button"
            onClick={() => setPendingConfirm(null)}
            className="rounded px-1.5 py-0.5 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
