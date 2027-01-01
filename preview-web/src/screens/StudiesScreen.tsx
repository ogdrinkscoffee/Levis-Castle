import { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  BookMarked,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FolderPlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { parseFenStrict } from '../core/chessEngine';
import { ChessBoard } from '../components/ChessBoard';
import {
  addStudyChapter,
  buildSampleRepertoireStudies,
  createStudyCollection,
  deleteStudyChapter,
  duplicateStudyCollection,
  exportAllStudiesToPgn,
  exportStudyToPgn,
  importPgnIntoChapters,
  renameStudyCollection,
  updateStudyChapter,
  type StudyCollection,
} from '../core/studies';
import type { BoardPalette } from '../core/storage';
import { VariantBadge } from '../components/VariantBadge';
import {
  applyVariantMove,
  createInitialVariantState,
  getLegalVariantMoves,
  getVariantKingInCheckSquare,
  isValidVariantFen,
} from '../variants/engine';
import {
  HILL_SQUARES,
  getVariantConfig,
  isStandardVariant,
  type VariantId,
  type VariantRuntimeState,
} from '../variants/registry';

export interface StudiesScreenProps {
  studies: StudyCollection[];
  boardPalette?: BoardPalette;
  onUpdateStudies: (next: StudyCollection[]) => void;
  onOpenInReview: (
    target:
      | string
      | {
          fen: string;
          variantId?: VariantId;
          variantState?: VariantRuntimeState;
          title?: string;
        }
  ) => void;
  onPlayFromFen: (
    target:
      | string
      | { fen: string; variantId?: VariantId; chess960Index?: number }
  ) => void;
  onNotify: (msg: string) => void;
}

function downloadTextFile(filename: string, content: string, mime = 'application/x-chess-pgn'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseChapterMoveFens(
  startFen: string,
  pgnText: string,
  variantId?: VariantId,
  variantState?: VariantRuntimeState
): Array<{
  fen: string;
  san: string;
  uci: string | null;
  state?: VariantRuntimeState;
}> {
  const base: Array<{
    fen: string;
    san: string;
    uci: string | null;
    state?: VariantRuntimeState;
  }> = [{ fen: startFen, san: 'Start', uci: null, state: variantState }];
  const stripped = pgnText
    .replace(/^\s*\[[^\]]*\]\s*$/gm, '')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/(\*|\b1-0\b|\b0-1\b|\b1\/2-1\/2\b)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!stripped) return base;

  const tokens = stripped
    .split(' ')
    .map((t) => t.replace(/^\d+\.(\.\.)?/, '').trim())
    .filter((t) => t && !/^\d+\.?$/.test(t) && t !== '...');

  if (variantId && !isStandardVariant(variantId)) {
    let cur =
      variantState && variantState.fen === startFen
        ? variantState
        : createInitialVariantState(variantId, {
            fen: startFen,
            chess960Index: variantState?.chess960Index,
          });
    base[0] = { fen: cur.fen, san: 'Start', uci: null, state: cur };
    for (const tok of tokens) {
      const cleanTok = tok.replace(/[+#!?]+$/g, '').trim();
      const legal = getLegalVariantMoves(cur);
      let mv = legal.find((m) => m.san.replace(/[+#!?]+$/g, '') === cleanTok);
      if (!mv) {
        mv = legal.find((m) => m.uci === cleanTok);
      }
      if (!mv && cleanTok.includes('@')) {
        const [p, sq] = cleanTok.split('@');
        const dp = p.toLowerCase();
        if (dp === 'p' || dp === 'n' || dp === 'b' || dp === 'r' || dp === 'q') {
          mv = legal.find((m) => m.dropPiece === dp && m.to === sq);
        }
      }
      if (!mv) break;
      const applied = applyVariantMove(cur, {
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
        dropPiece: mv.dropPiece,
      });
      if (!applied) break;
      cur = applied.nextState;
      base.push({
        fen: cur.fen,
        san: applied.move.san,
        uci: `${applied.move.from}${applied.move.to}`,
        state: cur,
      });
    }
    return base;
  }

  try {
    const chess = new Chess(startFen);
    for (const tok of tokens) {
      const mv = chess.move(tok);
      base.push({ fen: chess.fen(), san: mv.san, uci: `${mv.from}${mv.to}` });
    }
  } catch {
    return base;
  }
  return base;
}

export function StudiesScreen({
  studies,
  boardPalette = 'walnut',
  onUpdateStudies,
  onOpenInReview,
  onPlayFromFen,
  onNotify,
}: StudiesScreenProps) {
  const [selectedStudyId, setSelectedStudyId] = useState<string | null>(studies[0]?.id ?? null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(
    studies[0]?.chapters[0]?.id ?? null
  );
  const [newStudyTitle, setNewStudyTitle] = useState('');
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [newChapterFen, setNewChapterFen] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Study rename state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Chapter editor drafts
  const [titleDraft, setTitleDraft] = useState('');
  const [fenDraft, setFenDraft] = useState('');
  const [pgnDraft, setPgnDraft] = useState('');
  const [tagsDraft, setTagsDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [previewPly, setPreviewPly] = useState(0);

  // PGN import drawer state
  const [importOpen, setImportOpen] = useState(false);
  const [pgnPaste, setPgnPaste] = useState('');
  const [importTargetMode, setImportTargetMode] = useState<'new' | 'current'>('new');
  const [importStudyName, setImportStudyName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeStudy = useMemo(
    () => studies.find((s) => s.id === selectedStudyId) ?? studies[0] ?? null,
    [studies, selectedStudyId]
  );

  const activeChapter = useMemo(
    () =>
      activeStudy?.chapters.find((c) => c.id === selectedChapterId) ??
      activeStudy?.chapters[0] ??
      null,
    [activeStudy, selectedChapterId]
  );

  useEffect(() => {
    if (activeStudy && activeStudy.id !== selectedStudyId) {
      setSelectedStudyId(activeStudy.id);
    }
  }, [activeStudy, selectedStudyId]);

  useEffect(() => {
    if (activeChapter && activeChapter.id !== selectedChapterId) {
      setSelectedChapterId(activeChapter.id);
    }
    setTitleDraft(activeChapter?.title ?? '');
    setFenDraft(activeChapter?.fen ?? DEFAULT_POSITION);
    setPgnDraft(activeChapter?.pgn ?? '');
    setTagsDraft((activeChapter?.tags ?? []).join(', '));
    setNotesDraft(activeChapter?.notes ?? '');
    if (activeChapter?.linkedGameId && activeChapter.pgn.trim()) {
      const frames = parseChapterMoveFens(
        activeChapter.fen,
        activeChapter.pgn,
        activeChapter.variantId,
        activeChapter.variantState
      );
      setPreviewPly(Math.max(0, frames.length - 1));
    } else {
      setPreviewPly(0);
    }
  }, [activeChapter?.id]);

  const moveFrames = useMemo(
    () =>
      parseChapterMoveFens(
        activeChapter?.fen ?? DEFAULT_POSITION,
        activeChapter?.pgn ?? '',
        activeChapter?.variantId,
        activeChapter?.variantState
      ),
    [activeChapter?.fen, activeChapter?.pgn, activeChapter?.variantId, activeChapter?.variantState]
  );

  const clampedPly = Math.min(previewPly, Math.max(0, moveFrames.length - 1));
  const currentFrame = moveFrames[clampedPly] ?? moveFrames[0];

  const handleCreateStudy = () => {
    setFormError(null);
    const title = newStudyTitle.trim();
    if (!title) {
      setFormError('Enter a study name before creating it.');
      return;
    }
    const created = createStudyCollection(title);
    onUpdateStudies([created, ...studies]);
    setSelectedStudyId(created.id);
    setSelectedChapterId(null);
    setNewStudyTitle('');
    onNotify(`Created study "${created.name}"`);
  };

  const handleLoadSampleRepertoire = () => {
    setFormError(null);
    const samples = buildSampleRepertoireStudies();
    const existingNames = new Set(studies.map((s) => s.name.toLowerCase()));
    const fresh = samples.filter((s) => !existingNames.has(s.name.toLowerCase()));
    if (fresh.length === 0) {
      onNotify('Sample repertoire is already loaded');
      return;
    }
    const next = [...fresh, ...studies];
    onUpdateStudies(next);
    setSelectedStudyId(fresh[0].id);
    setSelectedChapterId(fresh[0].chapters[0]?.id ?? null);
    onNotify(`Loaded ${fresh.length} sample studies`);
  };

  const handleStartRename = (study: StudyCollection) => {
    setRenamingId(study.id);
    setRenameDraft(study.name);
  };

  const handleCommitRename = () => {
    if (!renamingId) return;
    const target = studies.find((s) => s.id === renamingId);
    if (!target) {
      setRenamingId(null);
      return;
    }
    const updated = renameStudyCollection(target, renameDraft);
    onUpdateStudies(studies.map((s) => (s.id === renamingId ? updated : s)));
    setRenamingId(null);
    onNotify(`Renamed to "${updated.name}"`);
  };

  const handleDuplicateStudy = (study: StudyCollection) => {
    const copy = duplicateStudyCollection(study);
    onUpdateStudies([copy, ...studies]);
    setSelectedStudyId(copy.id);
    setSelectedChapterId(copy.chapters[0]?.id ?? null);
    onNotify(`Duplicated "${study.name}"`);
  };

  const handleDeleteStudy = (studyId: string) => {
    const next = studies.filter((s) => s.id !== studyId);
    onUpdateStudies(next);
    if (selectedStudyId === studyId) {
      setSelectedStudyId(next[0]?.id ?? null);
      setSelectedChapterId(next[0]?.chapters[0]?.id ?? null);
    }
    if (renamingId === studyId) setRenamingId(null);
    onNotify('Study deleted');
  };

  const handleAddChapter = () => {
    setFormError(null);
    if (!activeStudy) return;
    const rawFen = newChapterFen.trim() || DEFAULT_POSITION;
    const fenCheck = parseFenStrict(rawFen);
    if (!fenCheck.ok) {
      setFormError(`${fenCheck.error.message} ${fenCheck.error.fixHint}`);
      return;
    }
    const updatedStudy = addStudyChapter(activeStudy, {
      title: newChapterTitle.trim() || `Chapter ${activeStudy.chapters.length + 1}`,
      fen: fenCheck.value.fen(),
    });
    const added = updatedStudy.chapters[updatedStudy.chapters.length - 1];
    onUpdateStudies(studies.map((s) => (s.id === activeStudy.id ? updatedStudy : s)));
    setSelectedChapterId(added.id);
    setNewChapterTitle('');
    setNewChapterFen('');
    onNotify('Chapter added');
  };

  const handleSaveChapter = () => {
    setFormError(null);
    if (!activeStudy || !activeChapter) return;
    const rawDraftFen = fenDraft.trim() || DEFAULT_POSITION;
    let validFen = rawDraftFen;
    if (activeChapter.variantId && !isStandardVariant(activeChapter.variantId)) {
      if (!isValidVariantFen(rawDraftFen)) {
        setFormError('Invalid variant FEN string. Check piece placement and active turn.');
        return;
      }
    } else {
      const fenCheck = parseFenStrict(rawDraftFen);
      if (!fenCheck.ok) {
        setFormError(`${fenCheck.error.message} ${fenCheck.error.fixHint}`);
        return;
      }
      validFen = fenCheck.value.fen();
    }
    const tags = tagsDraft
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const updated = updateStudyChapter(activeStudy, activeChapter.id, {
      title: titleDraft.trim() || activeChapter.title,
      fen: validFen,
      pgn: pgnDraft.trim(),
      notes: notesDraft,
      tags,
    });
    onUpdateStudies(studies.map((s) => (s.id === activeStudy.id ? updated : s)));
    setPreviewPly(0);
    onNotify('Chapter saved');
  };

  const handleDeleteChapter = (chapterId: string) => {
    if (!activeStudy) return;
    const updated = deleteStudyChapter(activeStudy, chapterId);
    onUpdateStudies(studies.map((s) => (s.id === activeStudy.id ? updated : s)));
    if (selectedChapterId === chapterId) {
      setSelectedChapterId(updated.chapters[0]?.id ?? null);
    }
    onNotify('Chapter removed');
  };

  const handleImportPgnText = (rawText: string, sourceLabel: string) => {
    setFormError(null);
    const res = importPgnIntoChapters(rawText);
    if (res.error) {
      setFormError(res.error);
      return;
    }

    if (importTargetMode === 'current' && activeStudy) {
      let updated = activeStudy;
      for (const ch of res.chapters) {
        updated = addStudyChapter(updated, ch);
      }
      onUpdateStudies(studies.map((s) => (s.id === activeStudy.id ? updated : s)));
      const firstNew = updated.chapters[activeStudy.chapters.length];
      if (firstNew) setSelectedChapterId(firstNew.id);
    } else {
      const cleanName =
        importStudyName.trim() ||
        sourceLabel.replace(/\.pgn$/i, '').replace(/[_-]+/g, ' ').trim() ||
        'Imported PGN Study';
      let created = createStudyCollection(cleanName, `Imported from ${sourceLabel}`);
      for (const ch of res.chapters) {
        created = addStudyChapter(created, ch);
      }
      onUpdateStudies([created, ...studies]);
      setSelectedStudyId(created.id);
      setSelectedChapterId(created.chapters[0]?.id ?? null);
    }

    setPgnPaste('');
    setImportStudyName('');
    setImportOpen(false);
    onNotify(
      res.rejectedCount > 0
        ? `Imported ${res.chapters.length} chapters (${res.rejectedCount} skipped)`
        : `Imported ${res.chapters.length} chapter${res.chapters.length === 1 ? '' : 's'} from PGN`
    );
  };

  const handlePgnFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setFormError('PGN file is too large (max 10 MB).');
      return;
    }
    try {
      const text = await file.text();
      handleImportPgnText(text, file.name);
    } catch (err) {
      console.warn('[StudiesScreen] Failed reading PGN file:', err);
      setFormError('Could not read that PGN file.');
    }
  };

  const handleExportStudy = () => {
    if (!activeStudy || activeStudy.chapters.length === 0) return;
    const pgn = exportStudyToPgn(activeStudy);
    const slug =
      activeStudy.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'study';
    downloadTextFile(`${slug}.pgn`, `${pgn}\n`);
    onNotify('Study exported as PGN');
  };

  const handleExportAll = () => {
    const pgn = exportAllStudiesToPgn(studies);
    if (!pgn) return;
    downloadTextFile('levis-castle-studies.pgn', `${pgn}\n`);
    onNotify('All studies exported as PGN');
  };

  return (
    <div className="flex flex-col gap-5" data-testid="studies-screen">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
            Studies and Bookmarks
          </h1>
          <p className="text-sm text-[var(--color-ivory-muted)]">
            Save key positions, annotate lines, and import or export clean PGN collections.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {activeStudy && activeStudy.chapters.length > 0 && (
            <button
              type="button"
              onClick={handleExportStudy}
              className="lr-keycap-secondary inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
              Export study PGN
            </button>
          )}
          {studies.length > 1 && studies.some((s) => s.chapters.length > 0) && (
            <button
              type="button"
              onClick={handleExportAll}
              className="lr-keycap-secondary lr-keycap-muted inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              Export all
            </button>
          )}
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="lr-bevel-card rounded-lg border border-[var(--color-crimson-accent)]/60 p-3 text-xs text-[var(--color-crimson-accent)]"
        >
          {formError}
        </div>
      )}

      {/* Study creation & PGN import bar */}
      <div className="lr-bevel-card flex flex-wrap items-center gap-2 rounded-xl p-3">
        <input
          type="text"
          value={newStudyTitle}
          onChange={(e) => setNewStudyTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleCreateStudy();
          }}
          placeholder="New study name (e.g., Carlsbad pawn structure)"
          aria-label="New study name"
          className="min-h-[40px] min-w-[220px] flex-1 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
        />
        <button
          type="button"
          onClick={handleCreateStudy}
          className="lr-keycap-primary-calm inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-xs font-bold"
        >
          <FolderPlus className="h-4 w-4" />
          Create study
        </button>
        <button
          type="button"
          onClick={() => setImportOpen((v) => !v)}
          className="lr-keycap-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
        >
          <Upload className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
          Import PGN
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".pgn,text/plain,application/x-chess-pgn"
          onChange={(e) => void handlePgnFileSelected(e)}
          className="sr-only"
        />
      </div>

      {/* Collapsible Multi-Game PGN Importer */}
      {importOpen && (
        <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--color-ivory)]">
                Import PGN
              </h2>
              <p className="text-xs text-[var(--color-ivory-muted)]">
                Multi-game PGNs split automatically into chapters, preserving headers, FENs, and comment notes.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="lr-keycap-primary-calm inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-bold"
            >
              <Upload className="h-3.5 w-3.5" />
              Choose .pgn file
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--color-ivory-muted)]">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="radio"
                checked={importTargetMode === 'new'}
                onChange={() => setImportTargetMode('new')}
                className="accent-[var(--color-brass)]"
              />
              Create new study
            </label>
            {activeStudy && (
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  checked={importTargetMode === 'current'}
                  onChange={() => setImportTargetMode('current')}
                  className="accent-[var(--color-brass)]"
                />
                Append to “{activeStudy.name}”
              </label>
            )}
          </div>

          {importTargetMode === 'new' && (
            <input
              type="text"
              value={importStudyName}
              onChange={(e) => setImportStudyName(e.target.value)}
              placeholder="Study name (optional)"
              className="min-h-[36px] max-w-sm rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
            />
          )}

          <textarea
            rows={4}
            value={pgnPaste}
            onChange={(e) => setPgnPaste(e.target.value)}
            placeholder='[Event "My Opening"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 {Key knight development} *'
            className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!pgnPaste.trim()}
              onClick={() => handleImportPgnText(pgnPaste, 'pasted.pgn')}
              className="lr-keycap-secondary rounded-lg px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              Import pasted PGN
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="rounded-lg px-3 py-2 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
            >
              Cancel
            </button>
          </div>
        </section>
      )}

      {studies.length === 0 ? (
        <section className="lr-bevel-card flex flex-col items-start gap-4 rounded-xl p-6">
          <BookMarked className="h-6 w-6 text-[var(--color-brass-text)]" />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
              No studies saved yet
            </h2>
            <p className="max-w-lg text-xs leading-relaxed text-[var(--color-ivory-muted)]">
              Create your first study above, import a PGN collection, or load an annotated sample repertoire (openings, pawn structures, rook endgames, and classic tactics).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleLoadSampleRepertoire}
              className="lr-keycap-primary inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-xs font-bold"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Load sample repertoire
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="lr-keycap-secondary inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-xs font-semibold"
            >
              <Upload className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
              Import PGN
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Study & Chapter Selector Column */}
          <aside className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Collections ({studies.length})
                </h2>
                <button
                  type="button"
                  onClick={handleLoadSampleRepertoire}
                  className="text-[11px] font-medium text-[var(--color-brass-text)] hover:underline"
                >
                  + Sample studies
                </button>
              </div>
              <div className="lr-scroll flex max-h-[240px] flex-col gap-1 overflow-y-auto">
                {studies.map((study) => {
                  const selected = study.id === activeStudy?.id;
                  const isRenaming = renamingId === study.id;
                  return (
                    <div
                      key={study.id}
                      className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs ${
                        selected
                          ? 'bg-[var(--color-brass)] font-semibold text-[var(--color-brass-ink)]'
                          : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                      }`}
                    >
                      {isRenaming ? (
                        <div className="flex flex-1 items-center gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleCommitRename();
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            aria-label="Rename study"
                            className="min-w-0 flex-1 rounded bg-[var(--color-parlor-bg)] px-2 py-0.5 text-xs font-normal text-[var(--color-ivory)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleCommitRename}
                            aria-label="Confirm rename"
                            className="rounded p-1 hover:bg-black/15"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingId(null)}
                            aria-label="Cancel rename"
                            className="rounded p-1 hover:bg-black/15"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStudyId(study.id);
                              setSelectedChapterId(study.chapters[0]?.id ?? null);
                            }}
                            className="min-w-0 flex-1 truncate text-left"
                          >
                            {study.name}
                            <span
                              className={`ml-1.5 font-mono-tabular text-[11px] ${
                                selected
                                  ? 'text-[var(--color-brass-ink)]/80'
                                  : 'text-[var(--color-ivory-subtle)]'
                              }`}
                            >
                              {study.chapters.length}
                            </span>
                            {study.isSample && (
                              <span
                                className={`ml-1.5 rounded px-1 py-0.5 text-[10px] font-medium ${
                                  selected
                                    ? 'bg-black/15 text-[var(--color-brass-ink)]'
                                    : 'bg-[var(--color-parlor-bg)] text-[var(--color-brass-text)]'
                                }`}
                              >
                                sample
                              </span>
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Rename study ${study.name}`}
                            title="Rename study"
                            onClick={() => handleStartRename(study)}
                            className="rounded p-1 hover:bg-black/15"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Duplicate study ${study.name}`}
                            title="Duplicate study"
                            onClick={() => handleDuplicateStudy(study)}
                            className="rounded p-1 hover:bg-black/15"
                          >
                            <Copy className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete study ${study.name}`}
                            title="Delete study"
                            onClick={() => handleDeleteStudy(study.id)}
                            className={`rounded p-1 hover:bg-black/15 ${
                              selected
                                ? 'text-[var(--color-brass-ink)]'
                                : 'text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {activeStudy && (
              <div className="lr-bevel-card flex flex-col gap-3 rounded-xl p-3.5">
                <h2 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Chapters in {activeStudy.name}
                </h2>
                {activeStudy.chapters.length === 0 ? (
                  <p className="text-xs text-[var(--color-ivory-subtle)]">
                    Add a starting or critical position below, or import a PGN file into this study.
                  </p>
                ) : (
                  <div className="lr-scroll flex max-h-[220px] flex-col gap-1 overflow-y-auto">
                    {activeStudy.chapters.map((chap, idx) => {
                      const selected = chap.id === activeChapter?.id;
                      return (
                        <div
                          key={chap.id}
                          className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs ${
                            selected
                              ? 'border border-[var(--color-brass)] bg-[var(--color-parlor-elevated)] font-semibold text-[var(--color-ivory)]'
                              : 'border border-transparent text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedChapterId(chap.id)}
                            className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-left"
                          >
                            <span className="font-mono-tabular shrink-0 text-[var(--color-brass-text)]">
                              {idx + 1}.
                            </span>
                            <span className="truncate">{chap.title}</span>
                            {chap.variantId && chap.variantId !== 'standard' && (
                              <VariantBadge
                                variantId={chap.variantId}
                                chess960Index={chap.variantState?.chess960Index}
                                compact
                              />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove chapter ${chap.title}`}
                            onClick={() => handleDeleteChapter(chap.id)}
                            className="rounded p-1 text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex flex-col gap-2 border-t border-[var(--color-parlor-border)] pt-3">
                  <input
                    type="text"
                    value={newChapterTitle}
                    onChange={(e) => setNewChapterTitle(e.target.value)}
                    placeholder="Chapter title"
                    aria-label="Chapter title"
                    className="min-h-[36px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newChapterFen}
                    onChange={(e) => setNewChapterFen(e.target.value)}
                    placeholder="Optional FEN (blank = start position)"
                    aria-label="Chapter FEN"
                    className="font-mono-tabular min-h-[36px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddChapter}
                    className="lr-press inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add chapter
                  </button>
                </div>
              </div>
            )}
          </aside>

          {/* Active Chapter Preview & Full Editor */}
          <section className="flex min-w-0 flex-col gap-4 lg:col-span-8">
            {activeChapter ? (
              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
                <div className="mx-auto flex w-full max-w-[440px] flex-col gap-2.5 md:col-span-6">
                  {activeChapter.variantId && activeChapter.variantId !== 'standard' && (
                    <div className="flex items-center gap-2">
                      <VariantBadge
                        variantId={activeChapter.variantId}
                        chess960Index={activeChapter.variantState?.chess960Index}
                      />
                    </div>
                  )}
                  <ChessBoard
                    fen={currentFrame.fen}
                    orientation={activeChapter.fen.trim().split(/\s+/)[1] === 'b' ? 'black' : 'white'}
                    theme={boardPalette}
                    interactive={false}
                    variantMode={Boolean(activeChapter.variantId && activeChapter.variantId !== 'standard')}
                    allowsKingPromotion={
                      activeChapter.variantId ? getVariantConfig(activeChapter.variantId).allowsKingPromotion : false
                    }
                    checkSquareOverride={
                      currentFrame.state && activeChapter.variantId && activeChapter.variantId !== 'standard'
                        ? getVariantKingInCheckSquare(currentFrame.state)
                        : undefined
                    }
                    hillSquares={activeChapter.variantId === 'koth' ? HILL_SQUARES : undefined}
                    lastMoveUci={currentFrame.uci}
                    label={`Study position: ${activeChapter.title}`}
                  />

                  {moveFrames.length > 1 && (
                    <div className="lr-bevel-card flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs">
                      <button
                        type="button"
                        disabled={clampedPly === 0}
                        onClick={() => setPreviewPly((p) => Math.max(0, p - 1))}
                        aria-label="Previous move"
                        className="rounded p-1 text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)] disabled:opacity-35"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="font-mono-tabular text-[var(--color-ivory-muted)]">
                        {clampedPly === 0
                          ? 'Starting position'
                          : `Move ${Math.ceil(clampedPly / 2)}: ${currentFrame.san}`}{' '}
                        ({clampedPly}/{moveFrames.length - 1})
                      </span>
                      <button
                        type="button"
                        disabled={clampedPly >= moveFrames.length - 1}
                        onClick={() => setPreviewPly((p) => Math.min(moveFrames.length - 1, p + 1))}
                        aria-label="Next move"
                        className="rounded p-1 text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)] disabled:opacity-35"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="lr-bevel-card flex min-w-0 flex-col gap-3 rounded-xl p-4 md:col-span-6">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
                    Chapter title
                    <input
                      type="text"
                      value={titleDraft}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      className="min-h-[36px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
                    Starting FEN
                    <input
                      type="text"
                      value={fenDraft}
                      onChange={(e) => setFenDraft(e.target.value)}
                      className="font-mono-tabular min-h-[36px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
                    PGN / Moves
                    <textarea
                      rows={2}
                      value={pgnDraft}
                      onChange={(e) => setPgnDraft(e.target.value)}
                      placeholder="1. e4 e5 2. Nf3 Nc6 3. Bc4"
                      className="font-mono-tabular rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-2.5 text-xs font-normal text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
                    Tags (comma-separated)
                    <input
                      type="text"
                      value={tagsDraft}
                      onChange={(e) => setTagsDraft(e.target.value)}
                      placeholder="opening, endgame, tactic"
                      className="min-h-[36px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
                    Chapter notes
                    <textarea
                      rows={4}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Write tactical plans, candidate moves, or reminders for this position."
                      className="rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-2.5 text-xs font-normal leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </label>

                  {activeChapter.pieceStyle && (
                    <p className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                      Saved with piece set: {activeChapter.pieceStyle}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveChapter}
                      className="lr-press min-h-[38px] rounded-lg bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
                    >
                      Save chapter
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInReview(
                          activeChapter.variantId && !isStandardVariant(activeChapter.variantId)
                            ? {
                                fen: currentFrame.fen,
                                variantId: activeChapter.variantId,
                                variantState: currentFrame.state ?? activeChapter.variantState,
                                title: activeChapter.title,
                              }
                            : currentFrame.fen
                        )
                      }
                      className="lr-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Review
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onPlayFromFen(
                          activeChapter.variantId && !isStandardVariant(activeChapter.variantId)
                            ? {
                                fen: currentFrame.fen,
                                variantId: activeChapter.variantId,
                                chess960Index: activeChapter.variantState?.chess960Index,
                              }
                            : currentFrame.fen
                        )
                      }
                      className="lr-press min-h-[38px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      Play from here
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="lr-bevel-card rounded-xl p-6 text-xs text-[var(--color-ivory-muted)]">
                Add a chapter on the left (or import a PGN) to edit positions, move lists, tags, and notes.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
