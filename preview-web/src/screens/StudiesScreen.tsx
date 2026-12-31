import { useEffect, useMemo, useState } from 'react';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import {
  BookMarked,
  Download,
  ExternalLink,
  FolderPlus,
  Plus,
  Trash2,
} from 'lucide-react';
import { ChessBoard } from '../components/ChessBoard';
import {
  addStudyChapter,
  createStudyCollection,
  deleteStudyChapter,
  exportStudyToPgn,
  updateChapterNotes,
  type StudyCollection,
} from '../core/studies';
import type { BoardPalette } from '../core/storage';

export interface StudiesScreenProps {
  studies: StudyCollection[];
  boardPalette?: BoardPalette;
  onUpdateStudies: (next: StudyCollection[]) => void;
  onOpenInReview: (fen: string) => void;
  onPlayFromFen: (fen: string) => void;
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
  const [notesDraft, setNotesDraft] = useState('');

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
    setNotesDraft(activeChapter?.notes ?? '');
  }, [activeChapter, selectedChapterId]);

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
    onNotify(`Created study "${created.title}"`);
  };

  const handleDeleteStudy = (studyId: string) => {
    const next = studies.filter((s) => s.id !== studyId);
    onUpdateStudies(next);
    if (selectedStudyId === studyId) {
      setSelectedStudyId(next[0]?.id ?? null);
      setSelectedChapterId(next[0]?.chapters[0]?.id ?? null);
    }
    onNotify('Study deleted');
  };

  const handleAddChapter = () => {
    setFormError(null);
    if (!activeStudy) return;
    const rawFen = newChapterFen.trim() || DEFAULT_POSITION;
    try {
      new Chess(rawFen);
    } catch {
      setFormError('That FEN position is not valid. Check piece ranks and side to move.');
      return;
    }
    const updatedStudy = addStudyChapter(activeStudy, {
      title: newChapterTitle.trim() || `Chapter ${activeStudy.chapters.length + 1}`,
      fen: rawFen,
    });
    const added = updatedStudy.chapters[updatedStudy.chapters.length - 1];
    onUpdateStudies(studies.map((s) => (s.id === activeStudy.id ? updatedStudy : s)));
    setSelectedChapterId(added.id);
    setNewChapterTitle('');
    setNewChapterFen('');
    onNotify('Chapter added');
  };

  const handleSaveNotes = () => {
    if (!activeStudy || !activeChapter) return;
    const updated = updateChapterNotes(activeStudy, activeChapter.id, notesDraft);
    onUpdateStudies(studies.map((s) => (s.id === activeStudy.id ? updated : s)));
    onNotify('Notes saved');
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

  const handleExportStudy = () => {
    if (!activeStudy || activeStudy.chapters.length === 0) return;
    const pgn = exportStudyToPgn(activeStudy);
    const slug = activeStudy.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'study';
    downloadTextFile(`${slug}.pgn`, `${pgn}\n`);
    onNotify('Study exported as PGN');
  };

  return (
    <div className="flex flex-col gap-5" data-testid="studies-screen">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
            Studies and Bookmarks
          </h1>
          <p className="text-sm text-[var(--color-ivory-muted)]">
            Save key positions, write notes, and export clean PGN collections.
          </p>
        </div>

        {activeStudy && activeStudy.chapters.length > 0 && (
          <button
            type="button"
            onClick={handleExportStudy}
            className="lr-press inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3.5 text-xs font-semibold text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export study PGN
          </button>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="lr-bevel-card rounded-lg border border-[var(--color-crimson-accent)]/60 p-3 text-xs text-[var(--color-crimson-accent)]"
        >
          {formError}
        </div>
      )}

      {/* Study creation bar */}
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
          className="lr-press inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
        >
          <FolderPlus className="h-4 w-4" />
          Create study
        </button>
      </div>

      {studies.length === 0 ? (
        <section className="lr-bevel-card flex flex-col items-start gap-3 rounded-xl p-6">
          <BookMarked className="h-6 w-6 text-[var(--color-brass-text)]" />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
              No studies saved yet
            </h2>
            <p className="max-w-lg text-xs leading-relaxed text-[var(--color-ivory-muted)]">
              Create your first study above, or bookmark any position directly from Game Review to keep tactical ideas and endgame notes organized.
            </p>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Study & Chapter Selector Column */}
          <aside className="flex min-w-0 flex-col gap-4 lg:col-span-4">
            <div className="lr-bevel-card flex flex-col gap-2 rounded-xl p-3.5">
              <h2 className="text-xs font-semibold text-[var(--color-ivory)]">Collections</h2>
              <div className="lr-scroll flex max-h-[210px] flex-col gap-1 overflow-y-auto">
                {studies.map((study) => {
                  const selected = study.id === activeStudy?.id;
                  return (
                    <div
                      key={study.id}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs ${
                        selected
                          ? 'bg-[var(--color-brass)] font-semibold text-[var(--color-brass-ink)]'
                          : 'text-[var(--color-ivory)] hover:bg-[var(--color-parlor-elevated)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStudyId(study.id);
                          setSelectedChapterId(study.chapters[0]?.id ?? null);
                        }}
                        className="min-w-0 flex-1 truncate text-left"
                      >
                        {study.title}
                        <span
                          className={`ml-1.5 font-mono-tabular text-[11px] ${
                            selected ? 'text-[var(--color-brass-ink)]/80' : 'text-[var(--color-ivory-subtle)]'
                          }`}
                        >
                          {study.chapters.length}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete study ${study.title}`}
                        onClick={() => handleDeleteStudy(study.id)}
                        className={`rounded p-1 hover:bg-black/15 ${
                          selected ? 'text-[var(--color-brass-ink)]' : 'text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]'
                        }`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {activeStudy && (
              <div className="lr-bevel-card flex flex-col gap-3 rounded-xl p-3.5">
                <h2 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Chapters in {activeStudy.title}
                </h2>
                {activeStudy.chapters.length === 0 ? (
                  <p className="text-xs text-[var(--color-ivory-subtle)]">
                    Add a starting or critical position below.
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
                            className="min-w-0 flex-1 truncate text-left"
                          >
                            <span className="font-mono-tabular mr-1.5 text-[var(--color-brass-text)]">
                              {idx + 1}.
                            </span>
                            {chap.title}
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

          {/* Active Chapter Preview & Notes */}
          <section className="flex min-w-0 flex-col gap-4 lg:col-span-8">
            {activeChapter ? (
              <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-12">
                <div className="mx-auto w-full max-w-[440px] md:col-span-7">
                  <ChessBoard
                    fen={activeChapter.fen}
                    orientation="white"
                    theme={boardPalette}
                    interactive={false}
                    label={`Study position: ${activeChapter.title}`}
                  />
                </div>
                <div className="lr-bevel-card flex min-w-0 flex-col gap-3 rounded-xl p-4 md:col-span-5">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--color-ivory)]">
                      {activeChapter.title}
                    </h2>
                    <p className="font-mono-tabular mt-1 break-all text-[11px] text-[var(--color-ivory-subtle)]">
                      {activeChapter.fen}
                    </p>
                  </div>

                  <label className="flex flex-col gap-1.5 text-xs font-semibold text-[var(--color-ivory)]">
                    Chapter notes
                    <textarea
                      rows={6}
                      value={notesDraft}
                      onChange={(e) => setNotesDraft(e.target.value)}
                      placeholder="Write tactical plans, candidate moves, or reminders for this position."
                      className="rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-2.5 text-xs font-normal leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleSaveNotes}
                      className="lr-press min-h-[38px] rounded-lg bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
                    >
                      Save notes
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInReview(activeChapter.fen)}
                      className="lr-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open in Review
                    </button>
                    <button
                      type="button"
                      onClick={() => onPlayFromFen(activeChapter.fen)}
                      className="lr-press min-h-[38px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                    >
                      Play from here
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="lr-bevel-card rounded-xl p-6 text-xs text-[var(--color-ivory-muted)]">
                Select or add a chapter on the left to view the position and edit your notes.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
