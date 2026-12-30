import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Chess, type PieceSymbol, type Square} from 'chess.js';
import {
  ArrowUpRight,
  BookMarked,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  FlipVertical2,
  ImageDown,
  Lightbulb,
  Play,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {MultiPvLine, PlayerColor, SavedGame} from '../../packages/contracts/src/index.ts';
import {
  INITIAL_FEN,
  NAG_TO_GLYPH,
  addMoveToTree,
  createMoveTree,
  deleteFromNode,
  explainMoveDeterministically,
  exportAnnotatedPgn,
  formatEvalLabel,
  getMainLineNodes,
  getNextNodeId,
  getPathToNode,
  getPrevNodeId,
  parseAnnotatedPgn,
  promoteVariation,
  queryPersonalExplorer,
  savedGameToExplorerSource,
  setNodeComment,
  storedGameToExplorerSource,
  toggleNodeNag,
  type MoveNode,
  type MoveTree,
  type NagCode,
  type StoredGameRecord,
} from '../../packages/core/src/index.ts';
import {exportPositionPng} from '../adapters/boardExport.ts';
import type {BotWorkerClient} from '../adapters/botWorkerClient.ts';
import type {EngineRegistry} from '../adapters/engines/engineRegistry.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {ChessBoard, type HintMoveOverlay} from './ChessBoard.tsx';
import {EvalBar} from './EvalBar.tsx';

export interface AnalyzeViewProps {
  readonly initialTitle?: string;
  readonly initialTree?: MoveTree | null;
  readonly initialPgn?: string | null;
  readonly savedStudyTarget?: {readonly studyId: string; readonly chapterId: string} | null;
  readonly workerClient: BotWorkerClient | null;
  readonly engineRegistry: EngineRegistry | null;
  readonly stockfishInstalled: boolean;
  readonly savedGames: readonly SavedGame[];
  readonly dbGames: readonly StoredGameRecord[];
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly onOpenPacks: () => void;
  readonly onSaveToStudy: (title: string, tree: MoveTree, target?: {studyId: string; chapterId: string} | null) => void;
  readonly onOpenGameFromExplorer?: (gameId: string) => void;
}

type DockTab = 'moves' | 'engine' | 'review' | 'opening' | 'notes';
type AnalysisEngineKind = 'pure-ts' | 'stockfish-19';

const NAG_OPTIONS: readonly {code: NagCode; label: string; title: string}[] = [
  {code: 3, label: '!!', title: 'Brilliant'},
  {code: 1, label: '!', title: 'Good'},
  {code: 5, label: '!?', title: 'Interesting'},
  {code: 6, label: '?!', title: 'Dubious'},
  {code: 2, label: '?', title: 'Mistake'},
  {code: 4, label: '??', title: 'Blunder'},
];

function computeNullMoveFen(fen: string): string | null {
  try {
    const chess = new Chess(fen);
    if (chess.isCheck() || chess.isGameOver()) {
      return null;
    }
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) return null;
    parts[1] = parts[1] === 'w' ? 'b' : 'w';
    parts[3] = '-';
    const probe = new Chess(parts.join(' '));
    return probe.fen();
  } catch {
    return null;
  }
}

export function AnalyzeView({
  initialTitle = 'Analysis Board',
  initialTree = null,
  initialPgn = null,
  savedStudyTarget = null,
  workerClient,
  engineRegistry,
  stockfishInstalled,
  savedGames,
  dbGames,
  theme,
  showCoordinates,
  showLegalMoves,
  onOpenPacks,
  onSaveToStudy,
  onOpenGameFromExplorer,
}: AnalyzeViewProps) {
  const [title, setTitle] = useState(initialTitle);
  const [tree, setTree] = useState<MoveTree>(() => {
    if (initialTree) return initialTree;
    if (initialPgn && initialPgn.trim()) {
      const parsed = parseAnnotatedPgn(initialPgn);
      if (parsed.ok) return parsed.value.tree;
    }
    return createMoveTree(INITIAL_FEN);
  });
  const [cursorId, setCursorId] = useState<string>(() => tree.rootId);
  const [orientation, setOrientation] = useState<PlayerColor>('white');
  const [dockTab, setDockTab] = useState<DockTab>('moves');

  // Engine controls (CONFIRMED: TS built-in default with SF19 opt-in!)
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [engineKind, setEngineKind] = useState<AnalysisEngineKind>('pure-ts');
  const [multiPv, setMultiPv] = useState<number>(3);
  const [targetDepth, setTargetDepth] = useState<number>(12);
  const [showThreatArrow, setShowThreatArrow] = useState(false);

  const [evalScoreCp, setEvalScoreCp] = useState(0);
  const [evalDepth, setEvalDepth] = useState<number | null>(null);
  const [evalNodes, setEvalNodes] = useState<number | null>(null);
  const [evalNps, setEvalNps] = useState<number | null>(null);
  const [engineLines, setEngineLines] = useState<readonly MultiPvLine[]>([]);
  const [isEvalRunning, setIsEvalRunning] = useState(false);
  const [threatMove, setThreatMove] = useState<HintMoveOverlay | null>(null);

  // PV preview stepper state
  const [previewState, setPreviewState] = useState<{
    readonly lineRank: number;
    readonly baseFen: string;
    readonly movesSan: readonly string[];
    readonly step: number;
  } | null>(null);

  // UI feedback states
  const [copiedField, setCopiedField] = useState<'fen' | 'pgn' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pgnPasteOpen, setPgnPasteOpen] = useState(false);
  const [pgnPasteValue, setPgnPasteValue] = useState('');
  const evalAbortRef = useRef<AbortController | null>(null);

  // Sync incoming seed tree/PGN when user clicks "Open in Analyze" from another view
  useEffect(() => {
    setTitle(initialTitle);
    if (initialTree) {
      setTree(initialTree);
      setCursorId(initialTree.rootId);
      setPreviewState(null);
    } else if (initialPgn && initialPgn.trim()) {
      const parsed = parseAnnotatedPgn(initialPgn);
      if (parsed.ok) {
        setTree(parsed.value.tree);
        const main = getMainLineNodes(parsed.value.tree);
        setCursorId(main.length > 0 ? main[main.length - 1].id : parsed.value.tree.rootId);
        setPreviewState(null);
      }
    }
  }, [initialTitle, initialTree, initialPgn]);

  const activeNode = useMemo<MoveNode>(() => {
    return tree.nodes[cursorId] ?? tree.nodes[tree.rootId];
  }, [tree, cursorId]);

  const pathNodes = useMemo(() => getPathToNode(tree, activeNode.id), [tree, activeNode.id]);
  const mainLineNodes = useMemo(() => getMainLineNodes(tree), [tree]);

  // Displayed board FEN (handles PV preview stepping)
  const displayedFen = useMemo(() => {
    if (!previewState) return activeNode.fen;
    try {
      const c = new Chess(previewState.baseFen);
      for (let i = 0; i < previewState.step; i += 1) {
        c.move(previewState.movesSan[i]);
      }
      return c.fen();
    } catch {
      return activeNode.fen;
    }
  }, [activeNode.fen, previewState]);

  const effectiveEngineKind: AnalysisEngineKind =
    engineKind === 'stockfish-19' && engineRegistry
      ? 'stockfish-19'
      : 'pure-ts';

  const engineLabel =
    effectiveEngineKind === 'stockfish-19'
      ? `Stockfish 19 Lite (Multi-PV ${multiPv})${stockfishInstalled ? '' : ' · activating'}`
      : 'Built-in pure-TS engine';

  // Live off-thread analysis loop with strict abort cleanup (RULE-06)
  useEffect(() => {
    evalAbortRef.current?.abort();
    evalAbortRef.current = null;

    if (!engineEnabled) {
      setIsEvalRunning(false);
      setThreatMove(null);
      return;
    }

    const targetFen = activeNode.fen;
    const controller = new AbortController();
    evalAbortRef.current = controller;
    setIsEvalRunning(true);
    setThreatMove(null);

    if (effectiveEngineKind === 'stockfish-19' && engineRegistry) {
      const reqMultiPv = Math.max(1, Math.min(5, multiPv));
      void engineRegistry.stockfish
        .evaluatePosition(
          {
            fen: targetFen,
            multiPv: reqMultiPv,
            depth: targetDepth,
            movetimeMs: Math.min(1800, 260 + targetDepth * 70),
            timeoutMs: 6_000,
          },
          controller.signal,
        )
        .then((res) => {
          if (controller.signal.aborted) return;
          setIsEvalRunning(false);
          if (!res.ok) {
            setStatusMsg(res.error.message);
            return;
          }
          setEvalScoreCp(res.value.scoreCp);
          setEvalDepth(res.value.depth);
          setEvalNodes(res.value.nodes ?? null);
          setEvalNps(res.value.nps ?? null);
          setEngineLines(res.value.lines);
        });

      if (showThreatArrow) {
        const nullFen = computeNullMoveFen(targetFen);
        if (nullFen) {
          void engineRegistry.stockfish
            .evaluatePosition(
              {fen: nullFen, multiPv: 1, depth: 8, movetimeMs: 220, timeoutMs: 4_000},
              controller.signal,
            )
            .then((res) => {
              if (controller.signal.aborted || !res.ok || !res.value.bestMoveUci) return;
              const u = res.value.bestMoveUci;
              setThreatMove({from: u.slice(0, 2) as Square, to: u.slice(2, 4) as Square});
            });
        }
      }
      return () => {
        controller.abort();
      };
    }

    // Built-in pure-TS engine path (default)
    if (!workerClient) {
      setIsEvalRunning(false);
      return;
    }
    void workerClient.requestPositionEval(targetFen).then((res) => {
      if (controller.signal.aborted) return;
      setIsEvalRunning(false);
      if (!res.ok || !res.value) return;
      const ev = res.value;
      setEvalScoreCp(ev.scoreCp);
      setEvalDepth(ev.completedDepth ?? null);
      setEvalNodes(ev.nodesVisited ?? null);
      setEvalNps(null);
      if (ev.bestMove) {
        setEngineLines([
          {
            rank: 1,
            scoreCp: ev.scoreCp,
            mate: ev.mateIn ?? null,
            depth: ev.completedDepth,
            nodes: ev.nodesVisited,
            uci: ev.bestMove.uci,
            san: ev.bestMove.san,
            pvUci: [ev.bestMove.uci],
            pvSan: [ev.bestMove.san],
          },
        ]);
      } else {
        setEngineLines([]);
      }
    });

    if (showThreatArrow) {
      const nullFen = computeNullMoveFen(targetFen);
      if (nullFen) {
        void workerClient.requestHintMove(nullFen).then((res) => {
          if (controller.signal.aborted || !res.ok || !res.value) return;
          setThreatMove({
            from: res.value.from as Square,
            to: res.value.to as Square,
          });
        });
      }
    }

    return () => {
      controller.abort();
    };
  }, [
    engineEnabled,
    effectiveEngineKind,
    activeNode.fen,
    multiPv,
    targetDepth,
    showThreatArrow,
    engineRegistry,
    workerClient,
  ]);

  const navigatePrev = useCallback(() => {
    setPreviewState(null);
    const prev = getPrevNodeId(tree, activeNode.id);
    if (prev) setCursorId(prev);
  }, [tree, activeNode.id]);

  const navigateNext = useCallback(() => {
    setPreviewState(null);
    const next = getNextNodeId(tree, activeNode.id);
    if (next) setCursorId(next);
  }, [tree, activeNode.id]);

  const navigateStart = useCallback(() => {
    setPreviewState(null);
    setCursorId(tree.rootId);
  }, [tree.rootId]);

  const navigateEnd = useCallback(() => {
    setPreviewState(null);
    let cur = activeNode.id;
    while (true) {
      const n = getNextNodeId(tree, cur);
      if (!n) break;
      cur = n;
    }
    setCursorId(cur);
  }, [tree, activeNode.id]);

  // Lichess-style analysis keyboard shortcuts (disabled inside inputs/textareas/selects).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigatePrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateNext();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        navigateStart();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        navigateEnd();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      } else if (e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setEngineEnabled((v) => !v);
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        setShowThreatArrow((v) => !v);
      } else if (e.key === 'Escape' && previewState) {
        e.preventDefault();
        setPreviewState(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigatePrev, navigateNext, navigateStart, navigateEnd, previewState]);

  function handleBoardMove(from: Square, to: Square, promotion?: PieceSymbol) {
    setPreviewState(null);
    const added = addMoveToTree(tree, activeNode.id, {
      from,
      to,
      ...(promotion ? {promotion: promotion as 'q' | 'r' | 'b' | 'n'} : {}),
    });
    if (!added) return;
    setTree(added.tree);
    setCursorId(added.nodeId);
  }

  function handlePlayBestMove() {
    const top = engineLines[0]?.pvUci[0];
    if (!top || top.length < 4) return;
    setPreviewState(null);
    const promo = top.length === 5 ? (top[4] as 'q' | 'r' | 'b' | 'n') : undefined;
    const added = addMoveToTree(tree, activeNode.id, {
      from: top.slice(0, 2),
      to: top.slice(2, 4),
      ...(promo ? {promotion: promo} : {}),
    });
    if (added) {
      setTree(added.tree);
      setCursorId(added.nodeId);
    }
  }

  const annotatedPgn = useMemo(
    () =>
      exportAnnotatedPgn(tree, {
        Event: title,
        White: 'White',
        Black: 'Black',
      }),
    [tree, title],
  );

  // Personal Opening Explorer computed strictly from user's saved + DB games (RULE-03).
  const explorerResult = useMemo(() => {
    const sources = [
      ...savedGames.map(savedGameToExplorerSource),
      ...dbGames.map(storedGameToExplorerSource),
    ];
    const currentSans = pathNodes.slice(1).map((n) => n.san ?? '').filter(Boolean);
    return queryPersonalExplorer(sources, activeNode.fen, currentSans);
  }, [savedGames, dbGames, pathNodes, activeNode.fen]);

  // Deterministic "Why?" coach explanation on the active move (zero LLM).
  const coachNote = useMemo(() => {
    if (!activeNode.parentId || !activeNode.uci || !activeNode.san) return null;
    const parent = tree.nodes[activeNode.parentId];
    if (!parent) return null;
    const moverColor: PlayerColor = activeNode.ply % 2 === 1 ? 'white' : 'black';
    const bestMoveSan = engineLines[0]?.pvSan[0] ?? null;
    if (activeNode.evalCp === undefined || activeNode.evalCp === null) {
      return null;
    }
    if (parent.evalCp === undefined || parent.evalCp === null) {
      return null;
    }
    const sign = moverColor === 'white' ? 1 : -1;
    const loss = Math.max(0, Math.round(sign * (parent.evalCp - activeNode.evalCp)));
    if (loss < 80) return null;
    return explainMoveDeterministically({
      fenBefore: parent.fen,
      fenAfter: activeNode.fen,
      playedUci: activeNode.uci,
      playedSan: activeNode.san,
      color: moverColor,
      evalBeforeCp: parent.evalCp,
      evalAfterCp: activeNode.evalCp,
      bestMoveSan,
      centipawnLoss: loss,
    });
  }, [activeNode, tree.nodes, engineLines]);

  function handleCopy(field: 'fen' | 'pgn', value: string) {
    void navigator.clipboard
      ?.writeText(value)
      .then(() => {
        setCopiedField(field);
        window.setTimeout(() => setCopiedField(null), 1400);
      })
      .catch(() => undefined);
  }

  function handleDownloadPgn() {
    const blob = new Blob([annotatedPgn], {type: 'application/x-chess-pgn;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-rook-analysis-${Date.now()}.pgn`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 150);
    setStatusMsg('Exported annotated PGN.');
  }

  function handleImportPgnPaste() {
    const res = parseAnnotatedPgn(pgnPasteValue);
    if (!res.ok) {
      setStatusMsg(res.error.message);
      return;
    }
    setTree(res.value.tree);
    setCursorId(res.value.tree.rootId);
    setPreviewState(null);
    setPgnPasteOpen(false);
    setPgnPasteValue('');
    setStatusMsg('Imported annotated PGN with variations.');
  }

  async function handleExportPng() {
    const ok = await exportPositionPng({
      fen: displayedFen,
      orientation,
      theme,
      title,
      subtitle: `${formatEvalLabel(evalScoreCp)} · ${engineLabel}`,
      lastMoveUci: previewState ? null : activeNode.uci,
    });
    if (ok) {
      setStatusMsg('Saved Position PNG.');
    }
  }

  const bestHintMove: HintMoveOverlay | null = useMemo(() => {
    if (previewState) return null;
    if (showThreatArrow && threatMove) return threatMove;
    const u = engineLines[0]?.pvUci[0];
    if (!engineEnabled || !u || u.length < 4) return null;
    return {from: u.slice(0, 2) as Square, to: u.slice(2, 4) as Square};
  }, [previewState, showThreatArrow, threatMove, engineLines, engineEnabled]);

  // Recursive variation renderer
  function renderTreeBranch(startId: string, depth: number): React.ReactNode {
    const items: React.ReactNode[] = [];
    let curId: string | undefined = startId;

    while (curId) {
      const node: MoveNode | undefined = tree.nodes[curId];
      if (!node || !node.san) break;
      const moveNum = Math.ceil(node.ply / 2);
      const isWhite = node.ply % 2 === 1;
      const isActive = node.id === activeNode.id && !previewState;
      const glyph = node.nags?.map((n) => NAG_TO_GLYPH[n]).join('') ?? '';

      items.push(
        <span key={node.id} className="inline-flex items-baseline gap-0.5">
          <button
            type="button"
            onClick={() => {
              setPreviewState(null);
              setCursorId(node.id);
            }}
            className={`font-mono-tabular rounded px-1.5 py-0.5 text-xs transition-colors ${
              isActive
                ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                : depth === 0
                  ? 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                  : 'text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]'
            }`}
          >
            {isWhite ? `${moveNum}.` : items.length === 0 ? `${moveNum}...` : ''}
            {node.san}
            {glyph && (
              <span className={isActive ? 'ml-0.5 text-[#171412]' : 'ml-0.5 text-[var(--color-brass)]'}>
                {glyph}
              </span>
            )}
          </button>
          {node.comment && (
            <span className="max-w-[180px] truncate text-[11px] italic text-[var(--color-ivory-subtle)]">
              {node.comment}
            </span>
          )}
        </span>,
      );

      // Render sibling sub-variations branched from the parent node
      const parent: MoveNode | null = node.parentId ? tree.nodes[node.parentId] ?? null : null;
      if (parent && parent.children[0] === node.id && parent.children.length > 1) {
        for (let v = 1; v < parent.children.length; v += 1) {
          const varId = parent.children[v];
          items.push(
            <span
              key={`var-${varId}`}
              className="ml-1 inline-flex flex-wrap items-baseline gap-0.5 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-1.5 py-0.5 text-[11px]"
            >
              <span className="text-[var(--color-ivory-subtle)]">(</span>
              {renderTreeBranch(varId, depth + 1)}
              <span className="text-[var(--color-ivory-subtle)]">)</span>
            </span>,
          );
        }
      }

      curId = node.children[0];
    }

    return items;
  }

  const root = tree.nodes[tree.rootId];
  const canPromoteOrDelete = activeNode.id !== tree.rootId;

  const TAB_LIST: readonly {readonly id: DockTab; readonly label: string; readonly mobileLabel?: string}[] = [
    {id: 'moves', label: 'Moves'},
    {id: 'engine', label: 'Engine'},
    {id: 'review', label: 'Review'},
    {id: 'opening', label: 'Opening'},
    {id: 'notes', label: 'Notes'},
  ];

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-6 lg:px-8">
      {/* Slim Header Bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--color-parlor-border)] pb-2.5">
        <div className="min-w-0">
          <h1 className="font-display truncate text-xl font-semibold text-[var(--color-ivory)] sm:text-2xl">
            {title}
          </h1>
          <p className="text-[11px] text-[var(--color-ivory-subtle)]">
            {engineEnabled ? engineLabel : 'Engine paused'}
            {evalDepth !== null ? ` · Depth ${evalDepth}` : ''}
            {evalNodes !== null ? ` · ${(evalNodes / 1000).toFixed(1)}k nodes` : ''}
            {evalNps !== null ? ` · ${Math.round(evalNps / 1000)}k nps` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="analyze-save-study-btn"
            onClick={() => onSaveToStudy(title, tree, savedStudyTarget)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] lg:min-h-[34px]"
          >
            <BookMarked className="h-3.5 w-3.5" />
            Save Study
          </button>
          <button
            type="button"
            onClick={() => void handleExportPng()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            <ImageDown className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            type="button"
            onClick={handleDownloadPgn}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            <Download className="h-3.5 w-3.5" />
            PGN
          </button>
          <button
            type="button"
            onClick={() => setPgnPasteOpen((o) => !o)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            <Upload className="h-3.5 w-3.5" />
            Import
          </button>
        </div>
      </div>

      {statusMsg && (
        <div role="status" className="mb-3 flex items-center justify-between rounded border border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)] px-3 py-1.5 text-xs text-[var(--color-ivory)]">
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="ml-2 text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
          >
            Dismiss
          </button>
        </div>
      )}

      {pgnPasteOpen && (
        <div className="mb-3 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] p-3">
          <textarea
            rows={4}
            value={pgnPasteValue}
            onChange={(e) => setPgnPasteValue(e.target.value)}
            placeholder="Paste annotated PGN (supports variations, comments, NAGs, [%eval], [%cal], [%csl])…"
            className="font-mono-tabular w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2 text-xs text-[var(--color-ivory)]"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPgnPasteOpen(false)}
              className="rounded border border-[var(--color-parlor-border)] px-3 py-1.5 text-xs text-[var(--color-ivory-muted)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportPgnPaste}
              className="rounded bg-[var(--color-brass)] px-3 py-1.5 text-xs font-semibold text-[#171412]"
            >
              Load PGN
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-start lg:gap-5">
        {/* Board Stage */}
        <section className="flex flex-col items-center lg:col-span-7">
          {previewState && (
            <div
              data-testid="pv-preview-banner"
              className="mb-2 flex w-full max-w-[610px] items-center justify-between rounded border border-dashed border-[var(--color-brass)] bg-[var(--color-brass-dim)] px-3 py-1.5 text-xs"
            >
              <span className="font-medium text-[var(--color-ivory)]">
                Previewing line #{previewState.lineRank} (ply {previewState.step}/{previewState.movesSan.length})
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={previewState.step <= 0}
                  onClick={() =>
                    setPreviewState((p) => (p ? {...p, step: Math.max(0, p.step - 1)} : null))
                  }
                  className="rounded border border-[var(--color-parlor-border-strong)] px-2 py-0.5 text-[11px] disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={previewState.step >= previewState.movesSan.length}
                  onClick={() =>
                    setPreviewState((p) =>
                      p ? {...p, step: Math.min(p.movesSan.length, p.step + 1)} : null,
                    )
                  }
                  className="rounded border border-[var(--color-parlor-border-strong)] px-2 py-0.5 text-[11px] disabled:opacity-40"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  className="inline-flex items-center gap-1 rounded bg-[var(--color-brass)] px-2 py-0.5 text-[11px] font-semibold text-[#171412]"
                >
                  <RotateCcw className="h-3 w-3" />
                  Return
                </button>
              </div>
            </div>
          )}

          <div
            className={`lr-board-stage mx-auto flex items-stretch gap-2 ${
              previewState ? 'rounded-md p-0.5 ring-2 ring-dashed ring-[var(--color-brass)]' : ''
            }`}
          >
            <EvalBar
              scoreCp={evalScoreCp}
              orientation={orientation}
              loading={isEvalRunning}
              engineLabel={engineLabel}
            />
            <div className="min-w-0 flex-1">
              <ChessBoard
                fen={displayedFen}
                orientation={orientation}
                theme={theme}
                showCoordinates={showCoordinates}
                showLegalMoves={showLegalMoves}
                interactive={!previewState}
                allowedColor="both"
                lastMoveUci={previewState ? null : activeNode.uci}
                hintMove={bestHintMove}
                onMove={handleBoardMove}
                label="Interactive analysis chessboard"
              />
            </div>
          </div>

          {/* Mobile Inline Annotated Move Ribbon (Chessis-style) */}
          <div
            data-testid="mobile-move-ribbon"
            className="lr-scroll mt-2 flex w-full max-w-[610px] items-center gap-1 overflow-x-auto rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)] px-2 py-1.5 lg:hidden"
          >
            {mainLineNodes.length === 0 ? (
              <span className="text-[11px] text-[var(--color-ivory-subtle)]">
                Play a move or import PGN…
              </span>
            ) : (
              mainLineNodes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setPreviewState(null);
                    setCursorId(n.id);
                  }}
                  className={`font-mono-tabular shrink-0 rounded px-2 py-1 text-xs ${
                    activeNode.id === n.id
                      ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                      : 'text-[var(--color-ivory-muted)]'
                  }`}
                >
                  {n.ply % 2 === 1 ? `${Math.ceil(n.ply / 2)}.` : ''}
                  {n.san}
                </button>
              ))
            )}
          </div>

          {/* Scrubber & Flip Strip */}
          <div className="mt-2 flex w-full max-w-[610px] items-center justify-between gap-2">
            <div className="flex gap-1">
              <button
                type="button"
                onClick={navigateStart}
                aria-label="Go to start"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] lg:min-h-[34px] lg:min-w-[36px]"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={navigatePrev}
                aria-label="Previous move"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] lg:min-h-[34px] lg:min-w-[36px]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={navigateNext}
                aria-label="Next move"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] lg:min-h-[34px] lg:min-w-[36px]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={navigateEnd}
                aria-label="Go to end"
                className="flex min-h-[42px] min-w-[42px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] lg:min-h-[34px] lg:min-w-[36px]"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
                aria-label="Flip board"
                className="inline-flex min-h-[42px] items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2.5 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                Flip
              </button>
            </div>
          </div>

          {/* Bottom FEN / PGN Copy Strip (Lichess-style) */}
          <div className="mt-2.5 hidden w-full max-w-[610px] space-y-1.5 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-2.5 sm:block">
            <div className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                FEN
              </span>
              <input
                type="text"
                readOnly
                value={displayedFen}
                aria-label="Current position FEN"
                className="font-mono-tabular min-w-0 flex-1 rounded bg-[var(--color-parlor-bg)] px-2 py-1 text-[11px] text-[var(--color-ivory-muted)]"
              />
              <button
                type="button"
                onClick={() => handleCopy('fen', displayedFen)}
                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2 text-[10px] text-[var(--color-ivory)]"
              >
                {copiedField === 'fen' ? <Check className="h-3 w-3 text-[var(--color-emerald-accent)]" /> : <Copy className="h-3 w-3" />}
                {copiedField === 'fen' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-8 shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                PGN
              </span>
              <input
                type="text"
                readOnly
                value={annotatedPgn.replace(/\n+/g, ' ').slice(0, 260)}
                aria-label="Current annotated PGN preview"
                className="font-mono-tabular min-w-0 flex-1 rounded bg-[var(--color-parlor-bg)] px-2 py-1 text-[11px] text-[var(--color-ivory-muted)]"
              />
              <button
                type="button"
                onClick={() => handleCopy('pgn', annotatedPgn)}
                className="inline-flex h-7 items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2 text-[10px] text-[var(--color-ivory)]"
              >
                {copiedField === 'pgn' ? <Check className="h-3 w-3 text-[var(--color-emerald-accent)]" /> : <Copy className="h-3 w-3" />}
                {copiedField === 'pgn' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        </section>

        {/* Right Dock (Desktop 5 tabs) / Mobile 4-Tab Drawer under board */}
        <aside className="flex flex-col rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] lg:col-span-5">
          <div
            role="tablist"
            aria-label="Analysis panels"
            data-testid="analyze-dock-tabs"
            className="grid grid-cols-4 border-b border-[var(--color-parlor-border)] lg:grid-cols-5"
          >
            {TAB_LIST.map((t) => {
              const active = dockTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDockTab(t.id)}
                  className={`min-h-[44px] border-b-2 text-[11px] font-semibold uppercase tracking-[0.08em] transition-colors lg:min-h-[40px] ${
                    t.id === 'notes' ? 'hidden lg:block' : ''
                  } ${
                    active
                      ? 'border-[var(--color-brass)] text-[var(--color-ivory)]'
                      : 'border-transparent text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-3 p-3.5">
            {/* MOVES / VARIATION TREE TAB */}
            {dockTab === 'moves' && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                    Variation Tree
                  </span>
                  {canPromoteOrDelete && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setTree((prev) => promoteVariation(prev, activeNode.id))}
                        className="rounded border border-[var(--color-parlor-border-strong)] px-2 py-1 text-[10px] font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                      >
                        Promote
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const removed = deleteFromNode(tree, activeNode.id);
                          setTree(removed.tree);
                          setCursorId(removed.fallbackNodeId);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[var(--color-parlor-border)] px-2 py-1 text-[10px] text-[var(--color-crimson-accent)] hover:border-[var(--color-crimson-accent)]"
                      >
                        <Trash2 className="h-3 w-3" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>

                <div
                  data-testid="variation-tree-box"
                  className="lr-scroll min-h-[160px] max-h-[290px] flex flex-wrap content-start gap-1 overflow-y-auto rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2.5 leading-relaxed"
                >
                  {root && root.children.length > 0 ? (
                    renderTreeBranch(root.children[0], 0)
                  ) : (
                    <p className="text-xs text-[var(--color-ivory-subtle)]">
                      Make any legal move on the board to build variations.
                    </p>
                  )}
                </div>

                {/* Quick NAG & Comment editor on active node */}
                {canPromoteOrDelete && (
                  <div className="space-y-2 border-t border-[var(--color-parlor-border)] pt-2.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {NAG_OPTIONS.map((nag) => {
                        const selected = activeNode.nags?.includes(nag.code) ?? false;
                        return (
                          <button
                            key={nag.code}
                            type="button"
                            title={nag.title}
                            aria-pressed={selected}
                            onClick={() =>
                              setTree((prev) => toggleNodeNag(prev, activeNode.id, nag.code))
                            }
                            className={`font-mono-tabular min-h-[34px] min-w-[34px] rounded border text-xs font-semibold lg:min-h-[28px] lg:min-w-[30px] ${
                              selected
                                ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-brass)]'
                                : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)]'
                            }`}
                          >
                            {nag.label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={activeNode.comment ?? ''}
                      onChange={(e) =>
                        setTree((prev) => setNodeComment(prev, activeNode.id, e.target.value))
                      }
                      placeholder={`Add comment for ${activeNode.san}…`}
                      aria-label="Move comment"
                      className="min-h-[36px] w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </div>
                )}

                {coachNote && (
                  <div className="rounded border border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)] p-2.5 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-[var(--color-brass)]">
                      <Lightbulb className="h-3.5 w-3.5" />
                      Why? ({coachNote.motif.replace(/_/g, ' ')})
                    </p>
                    <p className="mt-1 text-[var(--color-ivory)]">{coachNote.summary}</p>
                  </div>
                )}
              </>
            )}

            {/* ENGINE TAB */}
            {dockTab === 'engine' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    className="inline-flex rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-0.5 text-[11px]"
                    role="group"
                    aria-label="Analysis engine"
                  >
                    <button
                      type="button"
                      aria-pressed={effectiveEngineKind === 'pure-ts'}
                      onClick={() => setEngineKind('pure-ts')}
                      className={`min-h-[32px] rounded-[3px] px-2.5 font-medium ${
                        effectiveEngineKind === 'pure-ts'
                          ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                          : 'text-[var(--color-ivory-muted)]'
                      }`}
                    >
                      Pure-TS
                    </button>
                    <button
                      type="button"
                      data-testid="analyze-engine-sf19"
                      aria-pressed={effectiveEngineKind === 'stockfish-19'}
                      onClick={() => setEngineKind('stockfish-19')}
                      className={`inline-flex min-h-[32px] items-center gap-1 rounded-[3px] px-2.5 font-medium ${
                        effectiveEngineKind === 'stockfish-19'
                          ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                          : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      <Cpu className="h-3 w-3" />
                      SF19
                    </button>
                  </div>

                  <button
                    type="button"
                    aria-pressed={engineEnabled}
                    onClick={() => setEngineEnabled((v) => !v)}
                    className={`min-h-[32px] rounded border px-2.5 text-[11px] font-semibold ${
                      engineEnabled
                        ? 'border-[var(--color-emerald-accent)]/60 text-[var(--color-emerald-accent)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-subtle)]'
                    }`}
                  >
                    {engineEnabled ? (isEvalRunning ? 'Analyzing…' : 'Live On') : 'Paused'}
                  </button>
                </div>

                {/* Multi-PV & Depth Controls */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <label className="flex items-center justify-between gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 py-1.5" title={effectiveEngineKind === 'stockfish-19' ? 'Stockfish 19 Multi-PV lines (1–5)' : 'Select SF19 for Multi-PV 2–5'}>
                    <span className="text-[var(--color-ivory-subtle)]">Lines</span>
                    <select
                      value={multiPv}
                      aria-label="Multi-PV lines"
                      onChange={(e) => setMultiPv(Number(e.target.value))}
                      className="font-mono-tabular bg-transparent font-semibold text-[var(--color-ivory)] focus:outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((n) => (
                        <option key={n} value={n} disabled={effectiveEngineKind === 'pure-ts' && n > 1} className="bg-[#211d1a]">
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 py-1.5">
                    <span className="text-[var(--color-ivory-subtle)]">Depth</span>
                    <select
                      value={targetDepth}
                      aria-label="Target depth"
                      onChange={(e) => setTargetDepth(Number(e.target.value))}
                      className="font-mono-tabular bg-transparent font-semibold text-[var(--color-ivory)] focus:outline-none"
                    >
                      {[8, 10, 12, 14, 16].map((d) => (
                        <option key={d} value={d} className="bg-[#211d1a]">
                          {d}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Threat Toggle & Play Best */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={showThreatArrow}
                    onClick={() => setShowThreatArrow((v) => !v)}
                    className={`min-h-[36px] flex-1 rounded border px-2.5 text-xs font-medium ${
                      showThreatArrow
                        ? 'border-[var(--color-crimson-accent)] bg-[var(--color-crimson-accent)]/15 text-[var(--color-ivory)]'
                        : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
                    }`}
                  >
                    {showThreatArrow ? 'Threat Arrow On' : 'Show Threat'}
                  </button>
                  <button
                    type="button"
                    disabled={engineLines.length === 0}
                    onClick={handlePlayBestMove}
                    className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1 rounded bg-[var(--color-brass)] px-2.5 text-xs font-semibold text-[#171412] disabled:opacity-40"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Play Best
                  </button>
                </div>

                {/* Live Lines */}
                <div className="space-y-1.5">
                  {engineLines.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[var(--color-ivory-subtle)]">
                      {isEvalRunning ? 'Searching position…' : 'Enable engine to see candidate lines.'}
                    </p>
                  ) : (
                    engineLines.map((line) => (
                      <button
                        key={line.rank}
                        type="button"
                        onClick={() =>
                          setPreviewState({
                            lineRank: line.rank,
                            baseFen: activeNode.fen,
                            movesSan: line.pvSan,
                            step: Math.min(2, line.pvSan.length),
                          })
                        }
                        className="flex w-full items-baseline justify-between gap-2 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 py-2 text-left hover:border-[var(--color-brass)]"
                      >
                        <span className="font-mono-tabular truncate text-xs text-[var(--color-ivory)]">
                          <span className="mr-1.5 text-[var(--color-ivory-subtle)]">#{line.rank}</span>
                          {line.pvSan.join(' ')}
                        </span>
                        <span className="font-mono-tabular shrink-0 text-xs font-semibold text-[var(--color-brass)]">
                          {formatEvalLabel(line.scoreCp)}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* QUICK REVIEW / COACH TAB */}
            {dockTab === 'review' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between border-b border-[var(--color-parlor-border)] pb-2">
                  <span className="text-[var(--color-ivory-subtle)]">Current Eval</span>
                  <span className="font-mono-tabular text-sm font-semibold text-[var(--color-brass)]">
                    {formatEvalLabel(evalScoreCp)}
                  </span>
                </div>
                {coachNote ? (
                  <div className="rounded border border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)] p-3">
                    <p className="font-semibold text-[var(--color-brass)]">
                      Tactical note · {coachNote.motif.replace(/_/g, ' ')}
                    </p>
                    <p className="mt-1 leading-relaxed text-[var(--color-ivory)]">
                      {coachNote.summary}
                    </p>
                  </div>
                ) : (
                  <p className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 text-[var(--color-ivory-muted)]">
                    Step through your game to inspect centipawn swings, or run full Game Review from Match History or Database for phase accuracy &amp; retry drills.
                  </p>
                )}
              </div>
            )}

            {/* PERSONAL OPENING EXPLORER TAB */}
            {dockTab === 'opening' && (
              <div className="space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                      {explorerResult.openingName ?? 'Starting / Unclassified'}
                    </p>
                    <p className="text-[11px] text-[var(--color-ivory-subtle)]">
                      {explorerResult.eco ? `${explorerResult.eco} · ` : ''}
                      <span className="font-mono-tabular">{explorerResult.totalGames}</span> local game
                      {explorerResult.totalGames === 1 ? '' : 's'}
                    </p>
                  </div>
                </div>

                {explorerResult.totalGames === 0 ? (
                  <p className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory-muted)]">
                    No saved or imported games have reached this exact position yet. Explorer shows real statistics strictly from your device.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {explorerResult.moves.map((m) => (
                      <button
                        key={m.san}
                        type="button"
                        onClick={() => {
                          const added = addMoveToTree(tree, activeNode.id, m.san);
                          if (added) {
                            setTree(added.tree);
                            setCursorId(added.nodeId);
                          }
                        }}
                        className="w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 py-2 text-left hover:border-[var(--color-brass)]"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-mono-tabular font-semibold text-[var(--color-ivory)]">
                            {m.san}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                            {m.games} game{m.games === 1 ? '' : 's'}
                          </span>
                        </div>
                        <div className="mt-1.5 flex h-2 w-full overflow-hidden rounded-full bg-[#2a2420]">
                          <span style={{width: `${m.whitePct}%`}} className="bg-[#EFE6D7]" />
                          <span style={{width: `${m.drawPct}%`}} className="bg-[#8C8070]" />
                          <span style={{width: `${m.blackPct}%`}} className="bg-[#3C332C]" />
                        </div>
                      </button>
                    ))}
                    {onOpenGameFromExplorer && explorerResult.matchingGameIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onOpenGameFromExplorer(explorerResult.matchingGameIds[0])}
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--color-brass)] hover:underline"
                      >
                        Open matching game <ArrowUpRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* NOTES TAB (Desktop) */}
            {dockTab === 'notes' && (
              <div className="space-y-2">
                <label className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                  Position Annotation ({activeNode.san ?? 'Start'})
                </label>
                <textarea
                  rows={8}
                  value={activeNode.comment ?? ''}
                  onChange={(e) =>
                    setTree((prev) => setNodeComment(prev, activeNode.id, e.target.value))
                  }
                  placeholder="Write plans, variations, or evaluation notes for this position…"
                  className="w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2.5 text-xs leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                />
              </div>
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}
