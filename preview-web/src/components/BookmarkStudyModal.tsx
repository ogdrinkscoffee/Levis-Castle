import { useEffect, useState } from 'react';
import { BookMarked, FolderPlus, X } from 'lucide-react';
import type { StudyCollection } from '../core/studies';
import { getVariantConfig, type VariantId, type VariantRuntimeState } from '../variants/registry';
import { VariantBadge } from './VariantBadge';

export interface BookmarkDraft {
  title: string;
  fen: string;
  pgn?: string;
  notes: string;
  tags?: string[];
  linkedGameId?: string;
  variantId?: VariantId;
  variantState?: VariantRuntimeState;
}

export interface BookmarkStudyModalProps {
  open: boolean;
  draft: BookmarkDraft | null;
  studies: StudyCollection[];
  activePieceStyle: string;
  onClose: () => void;
  onSave: (target: {
    studyId: string | null;
    newStudyName?: string;
    title: string;
    fen: string;
    pgn: string;
    notes: string;
    tags: string[];
    pieceStyle: string;
    linkedGameId?: string;
    variantId?: VariantId;
    variantState?: VariantRuntimeState;
  }) => void;
}

export function BookmarkStudyModal({
  open,
  draft,
  studies,
  activePieceStyle,
  onClose,
  onSave,
}: BookmarkStudyModalProps) {
  const [selectedStudyId, setSelectedStudyId] = useState<string>(studies[0]?.id ?? '__new__');
  const [newStudyName, setNewStudyName] = useState('Saved Positions');
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !draft) return;
    setSelectedStudyId(studies[0]?.id ?? '__new__');
    setNewStudyName('Saved Positions');
    setTitle(draft.title);
    setNotes(draft.notes);
    setTagsText((draft.tags ?? []).join(', '));
    setError(null);
  }, [open, draft, studies]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !draft) return null;

  const isCreatingNew = selectedStudyId === '__new__' || studies.length === 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (isCreatingNew && !newStudyName.trim()) {
      setError('Enter a name for the new study.');
      return;
    }
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

    onSave({
      studyId: isCreatingNew ? null : selectedStudyId,
      newStudyName: isCreatingNew ? newStudyName.trim() : undefined,
      title: title.trim() || 'Bookmarked position',
      fen: draft.fen,
      pgn: (draft.pgn ?? '').trim(),
      notes: notes.trim(),
      tags,
      pieceStyle: activePieceStyle,
      linkedGameId: draft.linkedGameId,
      ...(draft.variantId && draft.variantId !== 'standard'
        ? { variantId: draft.variantId }
        : {}),
      ...(draft.variantState ? { variantState: draft.variantState } : {}),
    });
    onClose();
  };

  return (
    <div
      data-variant={draft.variantId ? getVariantConfig(draft.variantId).id : 'standard'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bookmark-study-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="lr-bevel-card flex w-full max-w-md flex-col gap-3.5 rounded-2xl border border-[var(--color-parlor-border-strong)] p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <BookMarked className="h-5 w-5 text-[var(--color-brass-text)]" />
            <h2
              id="bookmark-study-title"
              className="font-display text-lg font-bold text-[var(--color-ivory)]"
            >
              Bookmark to Study
            </h2>
            {draft.variantId && draft.variantId !== 'standard' && (
              <VariantBadge
                variantId={draft.variantId}
                chess960Index={draft.variantState?.chess960Index}
                compact
              />
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bookmark dialog"
            className="rounded-lg p-1 text-[var(--color-ivory-subtle)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[var(--color-crimson-accent)]/50 px-3 py-2 text-xs text-[var(--color-crimson-accent)]">
            {error}
          </p>
        )}

        <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
          Destination study
          <select
            value={isCreatingNew ? '__new__' : selectedStudyId}
            onChange={(e) => setSelectedStudyId(e.target.value)}
            className="min-h-[38px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
          >
            {studies.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.chapters.length} chapters)
              </option>
            ))}
            <option value="__new__">+ Create a new study…</option>
          </select>
        </label>

        {isCreatingNew && (
          <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
            New study name
            <input
              type="text"
              value={newStudyName}
              onChange={(e) => setNewStudyName(e.target.value)}
              placeholder="e.g., Endgame Mistakes"
              className="min-h-[38px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
            />
          </label>
        )}

        <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
          Chapter title
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Critical moment"
            className="min-h-[38px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] focus:border-[var(--color-brass)] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
          Tags (comma-separated)
          <input
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="tactic, blunder, endgame"
            className="min-h-[36px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-normal text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs font-semibold text-[var(--color-ivory)]">
          Notes & evaluation
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Add candidate moves, plans, or reminders."
            className="rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-2.5 text-xs font-normal leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
          />
        </label>

        <p className="font-mono-tabular truncate text-[11px] text-[var(--color-ivory-subtle)]">
          Piece set: {activePieceStyle}
          {draft.pgn ? ` · Includes move list` : ''}
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="lr-press min-h-[38px] rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="lr-press inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[var(--color-brass)] px-4 text-xs font-semibold text-[var(--color-brass-ink)] hover:bg-[var(--color-brass-hover)]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Save bookmark
          </button>
        </div>
      </form>
    </div>
  );
}
