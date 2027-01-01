import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { BOARD_THEMES, type BoardPalette } from '../adapters/boardExport';
import { ChessPiece } from './ChessPiece';

export interface HintMoveOverlay {
  readonly from: Square;
  readonly to: Square;
}

export interface ChessBoardProps {
  readonly fen: string;
  readonly orientation: 'white' | 'black';
  readonly theme?: BoardPalette;
  readonly showCoordinates?: boolean;
  readonly showLegalMoves?: boolean;
  readonly interactive?: boolean;
  readonly allowedColor?: 'white' | 'black' | 'both';
  readonly lastMoveUci?: string | null;
  readonly hintSquare?: Square | null;
  readonly hintMove?: HintMoveOverlay | null;
  readonly premoveSquares?: { from: Square; to: Square } | null;
  readonly autoPromoteQueen?: boolean;
  readonly confirmMove?: boolean;
  readonly showThreats?: boolean;
  readonly editorOnSquareClick?: (square: Square) => void;
  readonly clearAnnotationsKey?: string | number;
  readonly onMove?: (from: Square, to: Square, promotion?: PieceSymbol) => void;
  readonly label?: string;
  // Optional strictly-2D variant overlay & rule-adapter hooks
  readonly variantMode?: boolean;
  readonly legalTargetsBySquare?: ReadonlyMap<Square, readonly Square[]>;
  readonly promotionMovesSet?: ReadonlySet<string>;
  readonly allowsKingPromotion?: boolean;
  readonly checkSquareOverride?: Square | null;
  readonly hillSquares?: readonly Square[];
  readonly blastSquares?: readonly Square[];
  readonly fogVisibleSquares?: ReadonlySet<Square> | null;
  readonly dropTargetSquares?: readonly Square[];
  readonly onDropSquareClick?: (square: Square) => void;
}

interface BoardCell {
  square: Square;
  piece: { type: PieceSymbol; color: Color } | null;
}

interface AnnotationArrow {
  readonly from: Square;
  readonly to: Square;
}

interface DragState {
  readonly pointerId: number;
  readonly from: Square;
  readonly piece: { readonly type: PieceSymbol; readonly color: Color };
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

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const PROMOTION_OPTIONS: readonly { piece: Exclude<PieceSymbol, 'p' | 'k'>; label: string }[] = [
  { piece: 'q', label: 'Queen' },
  { piece: 'r', label: 'Rook' },
  { piece: 'b', label: 'Bishop' },
  { piece: 'n', label: 'Knight' },
];

const PROMOTION_OPTIONS_WITH_KING: readonly { piece: Exclude<PieceSymbol, 'p'>; label: string }[] = [
  { piece: 'q', label: 'Queen' },
  { piece: 'r', label: 'Rook' },
  { piece: 'b', label: 'Bishop' },
  { piece: 'n', label: 'Knight' },
  { piece: 'k', label: 'King' },
];

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

/**
 * Parses piece placement from ANY FEN (including incomplete Board Editor FENs with 0 or 2 kings)
 * without throwing inside `new Chess(fen)`.
 */
function extractSafeBoardMatrix(fen: string): BoardCell[][] {
  const placement = (fen.split(' ')[0] ?? '').split('/');
  if (placement.length === 8) {
    const rows: BoardCell[][] = [];
    let validPlacement = true;
    for (let r = 0; r < 8; r += 1) {
      const rankNum = 8 - r;
      const row: BoardCell[] = [];
      let fileIdx = 0;
      for (const ch of placement[r] ?? '') {
        if (ch >= '1' && ch <= '8') {
          const empties = Number(ch);
          for (let k = 0; k < empties && fileIdx < 8; k += 1) {
            row.push({ square: `${FILES[fileIdx]}${rankNum}` as Square, piece: null });
            fileIdx += 1;
          }
        } else if ('prnbqkPRNBQK'.includes(ch) && fileIdx < 8) {
          const color: Color = ch === ch.toUpperCase() ? 'w' : 'b';
          const type = ch.toLowerCase() as PieceSymbol;
          row.push({ square: `${FILES[fileIdx]}${rankNum}` as Square, piece: { color, type } });
          fileIdx += 1;
        } else {
          validPlacement = false;
          break;
        }
      }
      if (!validPlacement || row.length !== 8) {
        validPlacement = false;
        break;
      }
      rows.push(row);
    }
    if (validPlacement && rows.length === 8) {
      return rows;
    }
  }

  const fallback = new Chess();
  return fallback.board().map((r, rowIdx) =>
    r.map((cell, colIdx) => ({
      square: `${FILES[colIdx]}${8 - rowIdx}` as Square,
      piece: cell ? { color: cell.color, type: cell.type } : null,
    }))
  );
}

function getSafeChess(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

function getKingInCheckSquareSafe(chess: Chess | null): Square | null {
  if (!chess || !chess.inCheck()) return null;
  const turn = chess.turn();
  const board = chess.board();
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const cell = board[r][f];
      if (cell && cell.type === 'k' && cell.color === turn) {
        return cell.square;
      }
    }
  }
  return null;
}

function getAttackedSquaresSafe(chess: Chess | null, attacker: 'white' | 'black'): Set<Square> {
  const result = new Set<Square>();
  if (!chess) return result;
  const color: Color = attacker === 'white' ? 'w' : 'b';
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let r = 1; r <= 8; r += 1) {
    for (const f of files) {
      const sq = `${f}${r}` as Square;
      if (chess.isAttacked(sq, color)) {
        result.add(sq);
      }
    }
  }
  return result;
}

function getLegalTargetSquaresSafe(chess: Chess | null, from: Square): Square[] {
  if (!chess) return [];
  const moves = chess.moves({ square: from, verbose: true });
  return Array.from(new Set(moves.map((m) => m.to)));
}

function isPromotionMoveSafe(chess: Chess | null, from: Square, to: Square): boolean {
  if (!chess) return false;
  const moves = chess.moves({ square: from, verbose: true });
  return moves.some((m) => m.to === to && Boolean(m.promotion));
}

function squareToGridCoords(
  square: Square,
  orientation: 'white' | 'black'
): { col: number; row: number } {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = Number(square[1]) - 1;
  if (orientation === 'white') {
    return { col: fileIdx, row: 7 - rankIdx };
  }
  return { col: 7 - fileIdx, row: rankIdx };
}

function gridCoordsToSquare(
  col: number,
  row: number,
  orientation: 'white' | 'black'
): Square {
  const clampedCol = Math.max(0, Math.min(7, col));
  const clampedRow = Math.max(0, Math.min(7, row));
  const fileIdx = orientation === 'white' ? clampedCol : 7 - clampedCol;
  const rankNum = orientation === 'white' ? 8 - clampedRow : clampedRow + 1;
  return `${FILES[fileIdx]}${rankNum}` as Square;
}

function squareCenterPct(
  square: Square,
  orientation: 'white' | 'black'
): { cx: number; cy: number } {
  const { col, row } = squareToGridCoords(square, orientation);
  return { cx: col * 12.5 + 6.25, cy: row * 12.5 + 6.25 };
}

function arrowKey(arrow: AnnotationArrow): string {
  return `${arrow.from}-${arrow.to}`;
}

function computeArrowLineGeometry(
  from: Square,
  to: Square,
  orientation: 'white' | 'black'
): { x1: number; y1: number; x2: number; y2: number } {
  const start = squareCenterPct(from, orientation);
  const end = squareCenterPct(to, orientation);
  const dx = end.cx - start.cx;
  const dy = end.cy - start.cy;
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    return { x1: start.cx, y1: start.cy, x2: end.cx, y2: end.cy };
  }
  const ux = dx / len;
  const uy = dy / len;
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
  theme = 'walnut',
  showCoordinates = true,
  showLegalMoves = true,
  interactive = true,
  allowedColor = 'both',
  lastMoveUci = null,
  hintSquare = null,
  hintMove = null,
  premoveSquares = null,
  autoPromoteQueen = false,
  confirmMove = false,
  showThreats = false,
  editorOnSquareClick,
  clearAnnotationsKey,
  onMove,
  label = 'Chessboard',
  variantMode = false,
  legalTargetsBySquare,
  promotionMovesSet,
  allowsKingPromotion = false,
  checkSquareOverride = null,
  hillSquares,
  blastSquares,
  fogVisibleSquares = null,
  dropTargetSquares,
  onDropSquareClick,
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

  const palette = useMemo(
    () => BOARD_THEMES.find((t) => t.id === theme) ?? BOARD_THEMES[0],
    [theme]
  );

  const matrix = useMemo(() => extractSafeBoardMatrix(fen), [fen]);
  const safeChess = useMemo(
    () => (editorOnSquareClick || variantMode ? null : getSafeChess(fen)),
    [fen, editorOnSquareClick, variantMode]
  );
  const checkSquare = useMemo(
    () => (variantMode ? checkSquareOverride : getKingInCheckSquareSafe(safeChess)),
    [variantMode, checkSquareOverride, safeChess]
  );

  const turnColor: 'white' | 'black' = fen.split(' ')[1] === 'b' ? 'black' : 'white';
  const opponentColor: 'white' | 'black' = turnColor === 'white' ? 'black' : 'white';
  const canInteractTurn =
    !editorOnSquareClick &&
    interactive &&
    Boolean(onMove) &&
    (allowedColor === 'both' || allowedColor === turnColor);

  const threatenedSquares = useMemo(() => {
    if (!showThreats || editorOnSquareClick || variantMode) {
      return new Set<Square>();
    }
    return getAttackedSquaresSafe(safeChess, opponentColor);
  }, [safeChess, showThreats, opponentColor, editorOnSquareClick, variantMode]);

  const activeSourceSquare = dragState?.moved ? dragState.from : selectedSquare;
  const legalTargets = useMemo(() => {
    if (!activeSourceSquare || !canInteractTurn) {
      return new Set<Square>();
    }
    if (variantMode && legalTargetsBySquare) {
      return new Set(legalTargetsBySquare.get(activeSourceSquare) ?? []);
    }
    return new Set(getLegalTargetSquaresSafe(safeChess, activeSourceSquare));
  }, [safeChess, activeSourceSquare, canInteractTurn, variantMode, legalTargetsBySquare]);

  const dropTargetSet = useMemo(
    () => (dropTargetSquares && dropTargetSquares.length > 0 ? new Set(dropTargetSquares) : null),
    [dropTargetSquares]
  );
  const hillSet = useMemo(
    () => (hillSquares && hillSquares.length > 0 ? new Set(hillSquares) : null),
    [hillSquares]
  );
  const blastSet = useMemo(
    () => (blastSquares && blastSquares.length > 0 ? new Set(blastSquares) : null),
    [blastSquares]
  );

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

  useEffect(() => {
    clearAnnotations();
    setSelectedSquare(null);
    setPendingPromotion(null);
    setPendingConfirm(null);
    setDragState(null);
  }, [clearAnnotationsKey, clearAnnotations]);

  useEffect(() => {
    if (!canInteractTurn) {
      setDragState(null);
      setSelectedSquare(null);
    }
  }, [canInteractTurn]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (
          dragState ||
          pendingPromotion ||
          selectedSquare ||
          arrows.length > 0 ||
          highlightedSquares.length > 0
        ) {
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
    if (!grid) return null;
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

  function isOwnPiece(piece: { type: PieceSymbol; color: Color } | null): boolean {
    if (!piece) return false;
    return (
      (piece.color === 'w' && turnColor === 'white') ||
      (piece.color === 'b' && turnColor === 'black')
    );
  }

  function finalizeMove(from: Square, to: Square, promotion?: PieceSymbol) {
    if (!onMove) return;
    if (confirmMove) {
      setPendingConfirm({ from, to, promotion });
      return;
    }
    clearAnnotations();
    onMove(from, to, promotion);
    setSelectedSquare(null);
  }

  function attemptMove(from: Square, to: Square): boolean {
    const targets =
      variantMode && legalTargetsBySquare
        ? new Set(legalTargetsBySquare.get(from) ?? [])
        : new Set(getLegalTargetSquaresSafe(safeChess, from));
    if (!targets.has(to)) {
      return false;
    }
    const isPromo = variantMode
      ? Boolean(
          promotionMovesSet?.has(`${from}-${to}`) ||
            promotionMovesSet?.has(`${from}${to}`)
        )
      : isPromotionMoveSafe(safeChess, from, to);
    if (isPromo) {
      if (autoPromoteQueen && !allowsKingPromotion) {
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

  function handleSquareClick(square: Square, piece: { type: PieceSymbol; color: Color } | null) {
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
    if (dropTargetSet && dropTargetSet.has(square) && onDropSquareClick) {
      clearAnnotations();
      setSelectedSquare(null);
      onDropSquareClick(square);
      return;
    }
    if (pendingConfirm) {
      if (pendingConfirm.to === square && onMove) {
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
    piece: { type: PieceSymbol; color: Color } | null
  ) {
    setFocusedSquare(square);

    if (e.button === 2) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setRightDrag({ pointerId: e.pointerId, from: square, to: square });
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
        setRightDrag({ ...rightDrag, to: sq });
      }
      return;
    }

    if (!dragState || e.pointerId !== dragState.pointerId) return;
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
            : [...prev, dropSquare]
        );
      } else {
        const nextArrow: AnnotationArrow = { from: rightDrag.from, to: dropSquare };
        const key = arrowKey(nextArrow);
        setArrows((prev) =>
          prev.some((a) => arrowKey(a) === key)
            ? prev.filter((a) => arrowKey(a) !== key)
            : [...prev, nextArrow]
        );
      }
      setRightDrag(null);
      return;
    }

    if (!dragState || e.pointerId !== dragState.pointerId) return;

    const finishedDrag = dragState;
    setDragState(null);

    if (!finishedDrag.moved) return;

    suppressNextClickRef.current = true;
    const dropSquare = getSquareFromClientPoint(e.clientX, e.clientY);
    if (dropSquare && dropSquare !== finishedDrag.from) {
      const moved = attemptMove(finishedDrag.from, dropSquare);
      if (!moved) {
        setSelectedSquare(null);
      }
    }
  }

  function handleGridPointerCancel(e: ReactPointerEvent<HTMLDivElement>) {
    if (rightDrag && e.pointerId === rightDrag.pointerId) setRightDrag(null);
    if (dragState && e.pointerId === dragState.pointerId) setDragState(null);
  }

  function handleSquareKeyDown(
    e: ReactKeyboardEvent<HTMLButtonElement>,
    square: Square
  ) {
    const { col, row } = squareToGridCoords(square, orientation);
    let nextCol = col;
    let nextRow = row;

    if (e.key === 'ArrowUp') nextRow = Math.max(0, row - 1);
    else if (e.key === 'ArrowDown') nextRow = Math.min(7, row + 1);
    else if (e.key === 'ArrowLeft') nextCol = Math.max(0, col - 1);
    else if (e.key === 'ArrowRight') nextCol = Math.min(7, col + 1);
    else if (e.key === 'Home') nextCol = 0;
    else if (e.key === 'End') nextCol = 7;
    else return;

    e.preventDefault();
    const targetSquare = gridCoordsToSquare(nextCol, nextRow, orientation);
    setFocusedSquare(targetSquare);
    squareRefs.current.get(targetSquare)?.focus();
  }

  function handlePromotionPick(piece: Exclude<PieceSymbol, 'p'>) {
    if (!pendingPromotion) return;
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
      ? { from: rightDrag.from, to: rightDrag.to }
      : null;

  return (
    <div
      className="lr-board-frame relative w-full select-none"
      style={{ backgroundColor: `var(--board-frame-custom, ${palette.frame})` }}
      data-testid="chess-board-2d"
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
                legalTargets.has(cell.square)
            );
            const isCheck = checkSquare === cell.square;
            const isPremove =
              premoveSquares?.from === cell.square || premoveSquares?.to === cell.square;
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
                threatenedSquares.has(cell.square)
            );

            const bg = isLight
              ? `var(--board-light-custom, ${palette.light})`
              : `var(--board-dark-custom, ${palette.dark})`;
            const coordColor = isLight
              ? `var(--board-light-coord-custom, ${palette.lightCoord})`
              : `var(--board-dark-coord-custom, ${palette.darkCoord})`;

            const isFogged = Boolean(fogVisibleSquares && !fogVisibleSquares.has(cell.square));
            const isHill = Boolean(hillSet?.has(cell.square));
            const isBlast = Boolean(blastSet?.has(cell.square));
            const isDropTarget = Boolean(dropTargetSet?.has(cell.square));

            const pieceLabel = isFogged
              ? 'hidden by fog'
              : cell.piece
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
                data-fogged={isFogged ? 'true' : undefined}
                data-hill={isHill ? 'true' : undefined}
                aria-label={`${cell.square}, ${pieceLabel}`}
                aria-pressed={isSelected}
                onClick={() => handleSquareClick(cell.square, cell.piece)}
                onPointerDown={(e) => handleSquarePointerDown(e, cell.square, cell.piece)}
                onKeyDown={(e) => handleSquareKeyDown(e, cell.square)}
                onFocus={() => setFocusedSquare(cell.square)}
                className={`relative flex aspect-square items-center justify-center p-0 transition-[filter] duration-100 focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-brass)] ${
                  canInteractTurn && isOwnPiece(cell.piece) ? 'touch-none' : ''
                }`}
                style={{ backgroundColor: bg }}
              >
                {isLast && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: isLight
                        ? 'var(--lr-board-last-light, rgba(200, 155, 75, 0.42))'
                        : 'var(--lr-board-last-dark, rgba(200, 155, 75, 0.36))',
                    }}
                  />
                )}

                {isPremove && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: 'rgba(92, 156, 230, 0.44)' }}
                  />
                )}

                {isAnnotated && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{ backgroundColor: 'rgba(223, 91, 79, 0.48)' }}
                  />
                )}

                {isSelected && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundColor: 'var(--lr-board-sel, rgba(200, 155, 75, 0.46))',
                      boxShadow: 'inset 0 0 0 2px var(--lr-board-sel-ring, #C89B4B)',
                    }}
                  />
                )}

                {isDragHover && (
                  <span className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[var(--color-ivory)]/80" />
                )}

                {isHintSquare && !isSelected && (
                  <span
                    className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[var(--color-emerald-accent)]"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--color-emerald-accent) 30%, transparent)' }}
                  />
                )}

                {isCheck && (
                  <span
                    className="pointer-events-none absolute inset-0"
                    style={{
                      background:
                        'radial-gradient(circle at center, rgba(223,91,79,0.85) 0%, rgba(223,91,79,0.38) 58%, transparent 80%)',
                    }}
                  />
                )}

                {isConfirmSquare && (
                  <span
                    className="pointer-events-none absolute inset-0 ring-2 ring-inset ring-[var(--color-emerald-accent)]"
                    style={{ backgroundColor: 'color-mix(in srgb, var(--color-emerald-accent) 34%, transparent)' }}
                  />
                )}

                {isThreatened && !isCheck && (
                  <span
                    className="pointer-events-none absolute left-1 top-1 z-10 h-2 w-2 rounded-full bg-[var(--color-crimson-accent)] shadow"
                    aria-hidden="true"
                  />
                )}

                {showCoordinates && colIdx === 0 && (
                  <span
                    className="pointer-events-none absolute left-1 top-0.5 text-[10px] font-semibold leading-none sm:text-[11px]"
                    style={{ color: coordColor }}
                  >
                    {rankChar}
                  </span>
                )}

                {showCoordinates && rowIdx === 7 && (
                  <span
                    className="pointer-events-none absolute bottom-0.5 right-1 text-[10px] font-semibold leading-none sm:text-[11px]"
                    style={{ color: coordColor }}
                  >
                    {fileChar}
                  </span>
                )}

                {isHill && (
                  <span
                    className="lr-hill-square pointer-events-none absolute inset-[3px] z-[2] rounded-[2px]"
                    aria-hidden="true"
                  />
                )}

                {isBlast && (
                  <span
                    className="lr-atomic-blast pointer-events-none absolute inset-0 z-[5]"
                    aria-hidden="true"
                  />
                )}

                {isFogged && (
                  <span
                    className="lr-fog-veil pointer-events-none absolute inset-0 z-[15]"
                    aria-hidden="true"
                  />
                )}

                {cell.piece && !isFogged && (
                  <span
                    key={`${cell.square}-${cell.piece.color}-${cell.piece.type}-${
                      lastTo === cell.square ? lastMoveUci : 's'
                    }`}
                    className={`pointer-events-none relative z-10 flex h-full w-full items-center justify-center ${
                      isDragOrigin ? 'opacity-25' : ''
                    } ${lastTo === cell.square ? 'lr-piece-animate' : ''}`}
                  >
                    <ChessPiece type={cell.piece.type} color={cell.piece.color} />
                  </span>
                )}

                {(isTarget || isDropTarget) && (!cell.piece || isFogged) && (
                  <span
                    className="pointer-events-none relative z-[18] h-[28%] w-[28%] rounded-full"
                    style={{
                      backgroundColor: isDropTarget
                        ? 'var(--color-brass)'
                        : isLight
                        ? 'var(--lr-board-dot-light, rgba(28, 22, 17, 0.30))'
                        : 'var(--lr-board-dot-dark, rgba(246, 240, 230, 0.36))',
                    }}
                  />
                )}
                {isTarget && cell.piece && !isFogged && (
                  <span
                    className="pointer-events-none absolute inset-[6%] z-[18] rounded-full border-[3.5px] sm:border-[4.5px]"
                    style={{
                      borderColor: isLight
                        ? 'var(--lr-board-ring-light, rgba(28, 22, 17, 0.36))'
                        : 'var(--lr-board-ring-dark, rgba(246, 240, 230, 0.42))',
                    }}
                  />
                )}
              </button>
            );
          })
        )}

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
                  orientation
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
            <div className={`grid gap-2 ${allowsKingPromotion ? 'grid-cols-5' : 'grid-cols-4'}`}>
              {(allowsKingPromotion ? PROMOTION_OPTIONS_WITH_KING : PROMOTION_OPTIONS).map((opt) => (
                <button
                  key={opt.piece}
                  type="button"
                  onClick={() => handlePromotionPick(opt.piece)}
                  aria-label={`Promote to ${opt.label}`}
                  className="lr-card-btn-3d flex flex-col items-center gap-1 rounded-lg p-2"
                >
                  <ChessPiece
                    type={opt.piece}
                    color={pendingPromotion.color}
                    className="h-9 w-9"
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

      {pendingConfirm && onMove && (
        <div
          className="absolute bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded border border-[var(--color-brass)]/60 bg-[var(--color-parlor-surface)] px-3 py-1.5 shadow-xl"
          role="dialog"
          aria-label="Confirm move"
        >
          <span className="font-mono-tabular text-xs font-medium text-[var(--color-ivory)]">
            {pendingConfirm.from} to {pendingConfirm.to}
            {pendingConfirm.promotion ? ` (${pendingConfirm.promotion.toUpperCase()})` : ''}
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
            className="rounded bg-[var(--color-brass)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-brass-ink)]"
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
