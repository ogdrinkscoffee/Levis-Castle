import {useMemo, useRef, useState, type ChangeEvent} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Microscope,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  exportAnnotatedPgn,
  getMainLineNodes,
  getNextNodeId,
  getPrevNodeId,
  type MoveTree,
} from '../../packages/core/src/index.ts';
import type {ExtendedBoardTheme} from '../adapters/localExtras.ts';
import {
  MAX_CHAPTERS_PER_STUDY,
  MAX_STUDIES,
  createEmptyChapter,
  createEmptyStudy,
  validateImportedStudyJson,
  type Study,
  type StudyChapter,
} from '../adapters/libraryStore.ts';
import {ChessBoard} from './ChessBoard.tsx';

export interface StudyViewProps {
  readonly studies: readonly Study[];
  readonly theme: ExtendedBoardTheme;
  readonly showCoordinates: boolean;
  readonly showLegalMoves: boolean;
  readonly onUpdateStudies: (studies: readonly Study[]) => void;
  readonly onOpenTreeInAnalyze: (params: {
    readonly studyId: string;
    readonly chapterId: string;
    readonly title: string;
    readonly tree: MoveTree;
  }) => void;
}

function downloadTextFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 150);
}

export function StudyView({
  studies,
  theme,
  showCoordinates,
  showLegalMoves,
  onUpdateStudies,
  onOpenTreeInAnalyze,
}: StudyViewProps) {
  const [selectedStudyId, setSelectedStudyId] = useState<string | null>(
    () => studies[0]?.id ?? null,
  );
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(
    () => studies[0]?.chapters[0]?.id ?? null,
  );
  const [cursorNodeId, setCursorNodeId] = useState<string>('n0');
  const [newStudyTitle, setNewStudyTitle] = useState('');
  const [newChapterTitle, setNewChapterTitle] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activeStudy = useMemo(
    () => studies.find((s) => s.id === selectedStudyId) ?? studies[0] ?? null,
    [studies, selectedStudyId],
  );

  const activeChapter = useMemo<StudyChapter | null>(() => {
    if (!activeStudy) return null;
    return (
      activeStudy.chapters.find((c) => c.id === selectedChapterId) ??
      activeStudy.chapters[0] ??
      null
    );
  }, [activeStudy, selectedChapterId]);

  const activeNode = useMemo(() => {
    if (!activeChapter) return null;
    return (
      activeChapter.tree.nodes[cursorNodeId] ??
      activeChapter.tree.nodes[activeChapter.tree.rootId] ??
      null
    );
  }, [activeChapter, cursorNodeId]);

  const mainLine = useMemo(
    () => (activeChapter ? getMainLineNodes(activeChapter.tree) : []),
    [activeChapter],
  );

  function handleCreateStudy() {
    if (studies.length >= MAX_STUDIES) {
      setStatusMsg(`Maximum ${MAX_STUDIES} studies reached.`);
      return;
    }
    const created = createEmptyStudy(newStudyTitle || `Study ${studies.length + 1}`);
    onUpdateStudies([created, ...studies]);
    setSelectedStudyId(created.id);
    setSelectedChapterId(created.chapters[0].id);
    setCursorNodeId(created.chapters[0].tree.rootId);
    setNewStudyTitle('');
    setStatusMsg(`Created study "${created.title}".`);
  }

  function handleDeleteStudy(id: string) {
    const next = studies.filter((s) => s.id !== id);
    onUpdateStudies(next);
    if (selectedStudyId === id) {
      setSelectedStudyId(next[0]?.id ?? null);
      setSelectedChapterId(next[0]?.chapters[0]?.id ?? null);
      setCursorNodeId('n0');
    }
  }

  function handleAddChapter() {
    if (!activeStudy) return;
    if (activeStudy.chapters.length >= MAX_CHAPTERS_PER_STUDY) {
      setStatusMsg(`Chapter limit (${MAX_CHAPTERS_PER_STUDY}) reached.`);
      return;
    }
    const ch = createEmptyChapter(
      newChapterTitle || `Chapter ${activeStudy.chapters.length + 1}`,
    );
    const nextStudies = studies.map((s) =>
      s.id === activeStudy.id
        ? {...s, chapters: [...s.chapters, ch], updatedAtMs: Date.now()}
        : s,
    );
    onUpdateStudies(nextStudies);
    setSelectedChapterId(ch.id);
    setCursorNodeId(ch.tree.rootId);
    setNewChapterTitle('');
  }

  function handleRenameChapter(chapterId: string, title: string) {
    if (!activeStudy) return;
    const nextStudies = studies.map((s) =>
      s.id === activeStudy.id
        ? {
            ...s,
            updatedAtMs: Date.now(),
            chapters: s.chapters.map((c) =>
              c.id === chapterId ? {...c, title: title.slice(0, 100), updatedAtMs: Date.now()} : c,
            ),
          }
        : s,
    );
    onUpdateStudies(nextStudies);
  }

  function handleUpdateNotes(notes: string) {
    if (!activeStudy || !activeChapter) return;
    const nextStudies = studies.map((s) =>
      s.id === activeStudy.id
        ? {
            ...s,
            updatedAtMs: Date.now(),
            chapters: s.chapters.map((c) =>
              c.id === activeChapter.id
                ? {...c, notes: notes.slice(0, 8000), updatedAtMs: Date.now()}
                : c,
            ),
          }
        : s,
    );
    onUpdateStudies(nextStudies);
  }

  function handleDeleteChapter(chapterId: string) {
    if (!activeStudy || activeStudy.chapters.length <= 1) return;
    const remaining = activeStudy.chapters.filter((c) => c.id !== chapterId);
    const nextStudies = studies.map((s) =>
      s.id === activeStudy.id ? {...s, chapters: remaining, updatedAtMs: Date.now()} : s,
    );
    onUpdateStudies(nextStudies);
    setSelectedChapterId(remaining[0].id);
    setCursorNodeId(remaining[0].tree.rootId);
  }

  function handleExportPgn() {
    if (!activeStudy || !activeChapter) return;
    const pgn = exportAnnotatedPgn(activeChapter.tree, {
      Event: activeStudy.title,
      White: activeChapter.title,
      Black: 'Study Line',
    });
    downloadTextFile(
      pgn,
      `levis-rook-study-${activeChapter.id}.pgn`,
      'application/x-chess-pgn;charset=utf-8',
    );
    setStatusMsg('Exported annotated PGN.');
  }

  function handleExportJson() {
    if (!activeStudy) return;
    downloadTextFile(
      JSON.stringify(activeStudy, null, 2),
      `levis-rook-study-${activeStudy.id}.json`,
      'application/json;charset=utf-8',
    );
    setStatusMsg('Exported study JSON.');
  }

  function handleImportJsonFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const imported = validateImportedStudyJson(reader.result);
      if (!imported) {
        setStatusMsg('Invalid study JSON file.');
        return;
      }
      onUpdateStudies([imported, ...studies].slice(0, MAX_STUDIES));
      setSelectedStudyId(imported.id);
      setSelectedChapterId(imported.chapters[0]?.id ?? null);
      setCursorNodeId(imported.chapters[0]?.tree.rootId ?? 'n0');
      setStatusMsg(`Imported study "${imported.title}".`);
    };
    reader.readAsText(file);
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-parlor-border)] pb-4">
        <div>
          <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">
            Study Notebooks
          </h1>
          <p className="mt-1 text-xs text-[var(--color-ivory-muted)]">
            Multi-chapter variation trees · saved locally in annotated PGN &amp; JSON formats
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJsonFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-3 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
          >
            <FileUp className="h-3.5 w-3.5 text-[var(--color-brass)]" />
            Import JSON
          </button>
          {activeStudy && (
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-3 text-xs text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)] lg:min-h-[34px]"
            >
              <Download className="h-3.5 w-3.5 text-[var(--color-brass)]" />
              Export JSON
            </button>
          )}
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="mb-4 rounded border border-[var(--color-brass)]/40 bg-[var(--color-brass-dim)] px-3 py-2 text-xs text-[var(--color-ivory)]">
          {statusMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Study & Chapter Selector */}
        <aside className="space-y-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-3 lg:col-span-3">
          <div>
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
              Notebooks ({studies.length})
            </h2>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newStudyTitle}
                onChange={(e) => setNewStudyTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateStudy();
                }}
                placeholder="New study…"
                aria-label="New study title"
                className="min-h-[36px] min-w-0 flex-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleCreateStudy}
                aria-label="Create study"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded bg-[var(--color-brass)] text-[#171412]"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 space-y-1">
              {studies.map((s) => (
                <div key={s.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedStudyId(s.id);
                      setSelectedChapterId(s.chapters[0]?.id ?? null);
                      setCursorNodeId(s.chapters[0]?.tree.rootId ?? 'n0');
                    }}
                    className={`min-h-[38px] flex-1 truncate rounded px-2.5 text-left text-xs lg:min-h-[34px] ${
                      activeStudy?.id === s.id
                        ? 'bg-[var(--color-brass-dim)] font-semibold text-[var(--color-ivory)]'
                        : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {s.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteStudy(s.id)}
                    aria-label={`Delete study ${s.title}`}
                    className="flex h-8 w-8 items-center justify-center rounded text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {activeStudy && (
            <div className="border-t border-[var(--color-parlor-border)] pt-3">
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                Chapters ({activeStudy.chapters.length})
              </h3>
              <div className="space-y-1">
                {activeStudy.chapters.map((c) => (
                  <div key={c.id} className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedChapterId(c.id);
                        setCursorNodeId(c.tree.rootId);
                      }}
                      className={`min-h-[36px] flex-1 truncate rounded px-2.5 text-left text-xs ${
                        activeChapter?.id === c.id
                          ? 'bg-[var(--color-parlor-elevated)] font-semibold text-[var(--color-brass)]'
                          : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                      }`}
                    >
                      {c.title}
                    </button>
                    {activeStudy.chapters.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteChapter(c.id)}
                        aria-label={`Delete chapter ${c.title}`}
                        className="flex h-7 w-7 items-center justify-center text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-1.5">
                <input
                  type="text"
                  value={newChapterTitle}
                  onChange={(e) => setNewChapterTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleAddChapter();
                  }}
                  placeholder="Add chapter…"
                  aria-label="New chapter title"
                  className="min-h-[34px] min-w-0 flex-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)]"
                />
                <button
                  type="button"
                  onClick={handleAddChapter}
                  aria-label="Add chapter"
                  className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded border border-[var(--color-parlor-border-strong)] text-[var(--color-brass)]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Preview Board & Chapter Notes */}
        <section className="lg:col-span-9">
          {!activeStudy || !activeChapter || !activeNode ? (
            <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-6 py-12 text-center">
              <p className="font-display text-xl font-semibold text-[var(--color-ivory)]">
                No studies created yet
              </p>
              <p className="mt-1.5 text-xs text-[var(--color-ivory-muted)]">
                Create a study notebook above, or save any analyzed position directly from Analyze or Game Review.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="flex flex-col items-center xl:col-span-7">
                <div className="lr-board-stage mx-auto">
                  <ChessBoard
                    fen={activeNode.fen}
                    orientation="white"
                    theme={theme}
                    showCoordinates={showCoordinates}
                    showLegalMoves={showLegalMoves}
                    interactive={false}
                    lastMoveUci={activeNode.uci}
                    onMove={() => undefined}
                    label={`Study board: ${activeChapter.title}`}
                  />
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          const prev = getPrevNodeId(activeChapter.tree, activeNode.id);
                          if (prev) setCursorNodeId(prev);
                        }}
                        aria-label="Previous move"
                        className="flex h-9 w-10 items-center justify-center rounded border border-[var(--color-parlor-border-strong)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = getNextNodeId(activeChapter.tree, activeNode.id);
                          if (next) setCursorNodeId(next);
                        }}
                        aria-label="Next move"
                        className="flex h-9 w-10 items-center justify-center rounded border border-[var(--color-parlor-border-strong)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onOpenTreeInAnalyze({
                          studyId: activeStudy.id,
                          chapterId: activeChapter.id,
                          title: `${activeStudy.title} · ${activeChapter.title}`,
                          tree: activeChapter.tree,
                        })
                      }
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
                    >
                      <Microscope className="h-3.5 w-3.5" />
                      Edit in Analyze
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-4 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-4 xl:col-span-5">
                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                    Chapter Title
                  </label>
                  <input
                    type="text"
                    value={activeChapter.title}
                    onChange={(e) => handleRenameChapter(activeChapter.id, e.target.value)}
                    className="mt-1 min-h-[36px] w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-medium text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                      Main Line ({mainLine.length} plies)
                    </span>
                    <button
                      type="button"
                      onClick={handleExportPgn}
                      className="text-[11px] font-medium text-[var(--color-brass)] hover:underline"
                    >
                      Export PGN
                    </button>
                  </div>
                  <div className="lr-scroll flex max-h-[160px] flex-wrap gap-1 overflow-y-auto rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2">
                    {mainLine.length === 0 ? (
                      <span className="text-xs text-[var(--color-ivory-subtle)]">
                        Empty chapter — open in Analyze to add moves &amp; variations.
                      </span>
                    ) : (
                      mainLine.map((node) => (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => setCursorNodeId(node.id)}
                          className={`font-mono-tabular rounded px-1.5 py-0.5 text-xs ${
                            activeNode.id === node.id
                              ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                              : 'text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-surface)] hover:text-[var(--color-ivory)]'
                          }`}
                        >
                          {node.ply % 2 === 1 ? `${Math.ceil(node.ply / 2)}. ` : ''}
                          {node.san}
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                    Chapter Notes
                  </label>
                  <textarea
                    rows={6}
                    value={activeChapter.notes}
                    onChange={(e) => handleUpdateNotes(e.target.value)}
                    placeholder="Record key plans, typical tactics, or opening ideas…"
                    className="mt-1 w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-2.5 text-xs leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
