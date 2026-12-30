import { useEffect, useId, useRef, useState } from 'react';
import { Info, X } from 'lucide-react';

export interface InfoPopoverProps {
  readonly label: string;
  readonly title: string;
  readonly body: string;
  readonly align?: 'left' | 'right';
}

export function InfoPopover({ label, title, body, align = 'left' }: InfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const popoverId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-brass)]"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label={title}
          className={`absolute top-full z-40 mt-1.5 w-64 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] p-3 text-left shadow-xl ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--color-ivory)]">{title}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close info"
              className="rounded p-0.5 text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">{body}</p>
        </div>
      )}
    </span>
  );
}
