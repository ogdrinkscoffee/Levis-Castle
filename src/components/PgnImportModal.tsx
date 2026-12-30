import {useState} from 'react';
import {Upload, X} from 'lucide-react';
import type {GameMode} from '../../packages/contracts/src/index.ts';
import {parseAndValidatePgnImport, type ImportedPgnGame} from '../../packages/core/src/index.ts';

export interface PgnImportModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onImport: (imported: ImportedPgnGame, mode: GameMode) => void;
}

export function PgnImportModal({open, onClose, onImport}: PgnImportModalProps) {
  const [rawPgn, setRawPgn] = useState('');
  const [targetMode, setTargetMode] = useState<GameMode>('pass_and_play');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  function handleSubmit() {
    const parsed = parseAndValidatePgnImport(rawPgn);
    if (!parsed.ok) {
      setErrorMessage(parsed.error.message);
      return;
    }
    setErrorMessage(null);
    setRawPgn('');
    onImport(parsed.value, targetMode);
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Import PGN game"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="lr-pb-safe flex max-h-[calc(var(--vvh,100svh)-24px)] w-full max-w-[480px] flex-col overflow-hidden rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-parlor-border)] px-5 py-3.5">
          <h2 className="font-display flex items-center gap-2 text-xl font-semibold text-[var(--color-ivory)]">
            <Upload className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
            Import PGN
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close PGN import modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lr-scroll space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <label
              htmlFor="pgn-import-textarea"
              className="mb-1.5 block text-xs font-medium text-[var(--color-ivory-muted)]"
            >
              Paste PGN notation (max 128 KB, validated locally)
            </label>
            <textarea
              id="pgn-import-textarea"
              rows={6}
              value={rawPgn}
              onChange={(e) => {
                setRawPgn(e.target.value);
                if (errorMessage) {
                  setErrorMessage(null);
                }
              }}
              placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6"
              className="font-mono-tabular w-full rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--color-ivory-muted)]">Open imported game in</span>
            <div className="flex gap-1.5" role="group" aria-label="Import target mode">
              <button
                type="button"
                onClick={() => setTargetMode('pass_and_play')}
                aria-pressed={targetMode === 'pass_and_play'}
                className={`min-h-[38px] rounded border px-3 text-xs font-medium ${
                  targetMode === 'pass_and_play'
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                    : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                }`}
              >
                Pass &amp; Play
              </button>
              <button
                type="button"
                onClick={() => setTargetMode('vs_bot')}
                aria-pressed={targetMode === 'vs_bot'}
                className={`min-h-[38px] rounded border px-3 text-xs font-medium ${
                  targetMode === 'vs_bot'
                    ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                    : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                }`}
              >
                vs Bot
              </button>
            </div>
          </div>

          {errorMessage && (
            <p className="text-xs text-[var(--color-crimson-accent)]" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded border border-[var(--color-parlor-border)] px-4 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="min-h-[42px] rounded bg-[var(--color-brass)] px-4 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
            >
              Import Game
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
