import {useEffect, type ReactNode} from 'react';
import {X} from 'lucide-react';

export interface MobileBottomSheetProps {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

export function MobileBottomSheet({
  open,
  title,
  onClose,
  children,
}: MobileBottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/62"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="mobile-bottom-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="lr-pb-safe flex max-h-[82svh] w-full max-w-[640px] flex-col rounded-t-xl border-x border-t border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle indicator + header */}
        <div className="flex flex-col items-center border-b border-[var(--color-parlor-border)] px-4 pb-2.5 pt-2">
          <span
            className="mb-2 h-1 w-10 rounded-full bg-[var(--color-parlor-border-strong)]"
            aria-hidden="true"
          />
          <div className="flex w-full items-center justify-between gap-2">
            <h2 className="font-display text-lg font-semibold text-[var(--color-ivory)]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="lr-scroll overflow-y-auto px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
