import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Lock, Scale, ShieldCheck, X } from 'lucide-react';
import {
  MAIA3_JS_SOURCE_URL,
  MAIA3_ONNX_SOURCE_URL,
  MAIA3_SOURCE_URL,
  ORT_WEB_SOURCE_URL,
  REPO_SOURCE_URL,
  STOCKFISH_JS_SOURCE_URL,
  getMaia3PackStatus,
} from '../core/parlorData';

export interface LicensesModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type LicenseTab = 'summary' | 'gpl3' | 'libraries';

const LIBRARY_NOTICES = [
  {
    name: 'Maia-3 (CSSLab/maia3 — Chessformer, ICLR 2026)',
    license: 'AGPL-3.0',
    scope: 'Human-like chess policy and WDL neural network model weights (5M variant)',
    copyright: 'Monroe et al. / CSSLab (University of Toronto)',
    source: MAIA3_SOURCE_URL,
  },
  {
    name: 'cemoss17/maia3-onnx (maia3_5m.onnx, commit 2a82954)',
    license: 'AGPL-3.0',
    scope: 'Dynamic-batch ONNX Runtime export (22,550,022 bytes)',
    copyright: 'cemoss17 & CSSLab',
    source: MAIA3_ONNX_SOURCE_URL,
  },
  {
    name: 'maia3-js (0.2.0)',
    license: 'MIT',
    scope: 'Browser & Node Maia-3 inference driver and board history tokenizer',
    copyright: 'Copyright (c) 2026 Cem Unuvar',
    source: MAIA3_JS_SOURCE_URL,
  },
  {
    name: 'onnxruntime-web (1.31.1)',
    license: 'MIT',
    scope: 'Single-threaded WebAssembly neural inference runtime',
    copyright: 'Microsoft Corporation',
    source: ORT_WEB_SOURCE_URL,
  },
  {
    name: 'Stockfish 19 Lite (stockfish@19.0.2 / sf_19)',
    license: 'GPL-3.0',
    scope: 'Isolated single-threaded WASM UCI Web Worker',
    copyright: 'Stockfish Developers & Chess.com (nmrugg/stockfish.js)',
    source: STOCKFISH_JS_SOURCE_URL,
  },
  {
    name: 'Stockfish Upstream Engine Source (sf_19)',
    license: 'GPL-3.0',
    scope: 'Official C++ chess engine source code',
    copyright: 'The Stockfish developers',
    source: 'https://github.com/official-stockfish/Stockfish/tree/sf_19',
  },
  {
    name: 'React & React DOM (19.x)',
    license: 'MIT',
    scope: 'Browser preview UI runtime',
    copyright: 'Meta Platforms, Inc. and affiliates',
    source: 'https://github.com/facebook/react',
  },
  {
    name: 'chess.js (1.4.0)',
    license: 'BSD-2-Clause',
    scope: 'Legal move generation, FEN validation, and PGN utilities',
    copyright: 'Jeff Hlywa',
    source: 'https://github.com/jhlywa/chess.js',
  },
  {
    name: 'lucide-react',
    license: 'ISC',
    scope: 'Interface vector icon set',
    copyright: 'Cole Bemis & Lucide Contributors',
    source: 'https://github.com/lucide-icons/lucide',
  },
] as const;

export function LicensesModal({ open, onClose }: LicensesModalProps) {
  const [tab, setTab] = useState<LicenseTab>('summary');
  const [gplText, setGplText] = useState<string | null>(null);
  const [gplLoading, setGplLoading] = useState(false);
  const [gplError, setGplError] = useState<string | null>(null);

  const maia3 = getMaia3PackStatus();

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

  useEffect(() => {
    if (!open || tab !== 'gpl3' || gplText !== null) return;
    const controller = new AbortController();
    setGplLoading(true);
    setGplError(null);

    void fetch('/licenses/GPL-3.0.txt', { signal: controller.signal, credentials: 'same-origin' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.text();
      })
      .then((text) => {
        setGplText(text);
        setGplLoading(false);
      })
      .catch((cause) => {
        if (controller.signal.aborted) return;
        setGplError(
          cause instanceof Error
            ? `Could not load bundled GPL-3.0 text (${cause.message}). Open /licenses/GPL-3.0.txt directly.`
            : 'Could not load GPL-3.0 license text.'
        );
        setGplLoading(false);
      });

    return () => controller.abort();
  }, [open, tab, gplText]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Licenses and Third-Party Notices"
      data-testid="licenses-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lr-pb-safe flex max-h-[85dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-parlor-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[var(--color-ivory)]">
              Licenses and third-party notices
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close licenses modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className="grid grid-cols-3 gap-1 border-b border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)] px-5 py-2"
          role="tablist"
          aria-label="License sections"
        >
          {(
            [
              { id: 'summary', label: 'Architecture & Sources' },
              { id: 'gpl3', label: 'GPL-3.0 (Stockfish 19)' },
              { id: 'libraries', label: 'MIT & BSD Packages' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-[36px] rounded px-2 text-xs font-medium transition-colors ${
                tab === item.id
                  ? 'bg-[var(--color-brass)] font-semibold text-[var(--color-brass-ink)]'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="lr-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
          {tab === 'summary' && (
            <>
              <section className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5">
                <h3 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Levi&apos;s Castle (AGPL-3.0-or-later)
                </h3>
                <p className="mt-1">
                  Levi&apos;s Castle is an offline-first chess desktop and Android application licensed
                  under GNU AGPL-3.0-or-later. This browser preview stores games, ratings, and
                  preferences locally inside your browser&apos;s IndexedDB and localStorage without
                  any external cloud database.
                </p>
                <a
                  href={REPO_SOURCE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] text-[var(--color-brass-text)] underline underline-offset-2"
                >
                  Source repository <ExternalLink className="h-3 w-3" />
                </a>
              </section>

              <section className="rounded border border-[var(--color-brass)]/40 bg-[var(--color-parlor-bg)] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ivory)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--color-emerald-accent)]" aria-hidden="true" />
                    Stockfish 19 Lite (GPL-3.0)
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('gpl3')}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2 text-[11px] font-medium text-[var(--color-brass-text)] hover:border-[var(--color-brass)]"
                  >
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    Read full GPL-3.0
                  </button>
                </div>
                <p className="mt-1.5">
                  Unmodified{' '}
                  <code className="font-mono-tabular text-[var(--color-ivory)]">stockfish@19.0.2</code>{' '}
                  runs inside an isolated classic Web Worker via UCI protocol for real gameplay, hints,
                  board evaluation, and multi-PV game reviews.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-3 text-[11px]">
                  <a
                    href={STOCKFISH_JS_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    stockfish.js source <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://github.com/official-stockfish/Stockfish/tree/sf_19"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Official Stockfish sf_19 <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </section>

              <section className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ivory)]">
                  {maia3.enabled ? (
                    <ShieldCheck className="h-4 w-4 text-[var(--color-emerald-accent)]" aria-hidden="true" />
                  ) : (
                    <Lock className="h-4 w-4 text-[var(--color-brass-text)]" aria-hidden="true" />
                  )}
                  Maia-3 (5M) Neural Pack ({maia3.upstreamLicense ?? 'AGPL-3.0'})
                </h3>
                <p className="mt-1">
                  Bundled file: <code className="font-mono-tabular">{maia3.filename}</code> (
                  {maia3.expectedBytes.toLocaleString()} bytes). Status:{' '}
                  <strong className="text-[var(--color-ivory)]">
                    {maia3.enabled ? 'Verified & fail-closed ready' : 'Awaiting verified SHA-256 and license'}
                  </strong>
                  . Checksum is verified via SHA-256 before ONNX Runtime Web initializes a session.
                </p>
                {maia3.sha256 && (
                  <p className="mt-1 break-all font-mono-tabular text-[10.5px] text-[var(--color-ivory-subtle)]">
                    SHA-256: {maia3.sha256}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                  <a
                    href={MAIA3_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    CSSLab/maia3 <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={MAIA3_ONNX_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    cemoss17/maia3-onnx <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={MAIA3_JS_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    maia3-js (MIT) <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={ORT_WEB_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    onnxruntime-web (MIT) <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </section>
            </>
          )}

          {tab === 'gpl3' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--color-ivory-subtle)]">
                  GNU General Public License Version 3 applies to Stockfish 19 Lite
                </p>
                <a
                  href="/licenses/GPL-3.0.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--color-brass-text)] underline"
                >
                  Open /licenses/GPL-3.0.txt <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              {gplLoading && <p className="py-6 text-center">Loading GPL-3.0 license text…</p>}
              {gplError && (
                <p role="alert" className="text-[var(--color-crimson-accent)]">
                  {gplError}
                </p>
              )}
              {gplText && (
                <pre className="lr-scroll max-h-[52svh] overflow-auto whitespace-pre-wrap rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 font-mono text-[11px] leading-relaxed text-[var(--color-ivory-muted)]">
                  {gplText}
                </pre>
              )}
            </div>
          )}

          {tab === 'libraries' && (
            <div className="space-y-2.5">
              {LIBRARY_NOTICES.map((lib) => (
                <div
                  key={lib.name}
                  className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-[var(--color-ivory)]">{lib.name}</span>
                    <span className="font-mono-tabular text-[11px] font-medium text-[var(--color-brass-text)]">
                      {lib.license}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--color-ivory-subtle)]">{lib.scope}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ivory-muted)]">{lib.copyright}</p>
                  <a
                    href={lib.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    {lib.source} <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
