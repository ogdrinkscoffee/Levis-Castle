import {useEffect, useMemo, useRef, useState} from 'react';
import {Search} from 'lucide-react';

export interface CommandPaletteAction {
  readonly id: string;
  readonly group: string;
  readonly label: string;
  readonly shortcut?: string;
  readonly onSelect: () => void;
}

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly actions: readonly CommandPaletteAction[];
  readonly onClose: () => void;
}

export function CommandPalette({open, actions, onClose}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    } else if (openerRef.current) {
      openerRef.current.focus();
      openerRef.current = null;
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) => a.label.toLowerCase().includes(q) || a.group.toLowerCase().includes(q),
    );
  }, [actions, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length === 0 ? 0 : (prev + 1) % filtered.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length,
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        const target = filtered[activeIndex];
        onClose();
        target.onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/68 px-3 pt-6 sm:px-4 sm:pt-[10vh]"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex max-h-[calc(var(--vvh,100svh)-36px)] w-full max-w-[540px] flex-col overflow-hidden rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--color-parlor-border)] px-3.5 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--color-ivory-subtle)]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to mode, bot, board theme, or action…"
            aria-label="Search commands"
            className="w-full bg-transparent text-sm text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="font-mono-tabular shrink-0 rounded border border-[var(--color-parlor-border)] px-2 py-1 text-[10px] text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]"
          >
            Esc
          </button>
        </div>

        <ul
          className="lr-scroll min-h-0 flex-1 overflow-y-auto py-1.5"
          role="listbox"
          aria-label="Available commands"
        >
          {filtered.length === 0 ? (
            <li className="px-4 py-6 text-center text-xs text-[var(--color-ivory-subtle)]">
              No commands match &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filtered.map((action, idx) => {
              const active = idx === activeIndex;
              return (
                <li key={action.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onClose();
                      action.onSelect();
                    }}
                    className={`flex min-h-[42px] w-full items-center justify-between px-4 py-2 text-left text-xs transition-colors lg:min-h-[36px] ${
                      active
                        ? 'bg-[var(--color-brass-dim)] text-[var(--color-ivory)]'
                        : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="w-16 shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                        {action.group}
                      </span>
                      <span className="font-medium">{action.label}</span>
                    </span>
                    {action.shortcut && (
                      <kbd className="font-mono-tabular rounded border border-[var(--color-parlor-border)] px-1.5 py-0.5 text-[10px] text-[var(--color-ivory-subtle)]">
                        {action.shortcut}
                      </kbd>
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
