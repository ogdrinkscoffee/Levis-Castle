import {useEffect, useState} from 'react';
import {ExternalLink, FileText, Scale, ShieldCheck, X} from 'lucide-react';

export interface LicensesModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type LicenseTab = 'summary' | 'gpl3' | 'libraries';

const LIBRARY_NOTICES = [
  {
    name: 'Stockfish 19 Lite (stockfish@19.0.2 / sf_19)',
    license: 'GPL-3.0',
    scope: 'Isolated classic UCI Web Worker (auto-activated offline pack)',
    copyright: 'Stockfish Developers & Chess.com (nmrugg/stockfish.js)',
    source: 'https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2',
  },
  {
    name: 'Stockfish Upstream Engine Source (sf_19)',
    license: 'GPL-3.0',
    scope: 'Corresponding C++ engine source repository',
    copyright: 'The Stockfish developers (see AUTHORS file in upstream repo)',
    source: 'https://github.com/official-stockfish/Stockfish/tree/sf_19',
  },
  {
    name: 'onnxruntime-web (1.31.1)',
    license: 'MIT',
    scope: 'Single-threaded Web Worker for lazy/imported Maia-2 .onnx models',
    copyright: 'Copyright (c) Microsoft Corporation',
    source: 'https://github.com/microsoft/onnxruntime',
  },
  {
    name: 'Maia-2 Neural Model Policy',
    license: 'MIT Only (Maia-3 AGPL-3.0 prohibited)',
    scope: 'Lazy default/CDN .onnx load or user-supplied MIT .onnx weights',
    copyright: 'CSSLab / Maia Chess Contributors',
    source: 'https://github.com/CSSLab/maia2',
  },
  {
    name: 'react / react-dom (19.3.1)',
    license: 'MIT',
    scope: 'UI runtime',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    source: 'https://github.com/facebook/react',
  },
  {
    name: 'chess.js (1.4.0)',
    license: 'BSD-2-Clause',
    scope: 'Chess move generation & PGN/FEN rules',
    copyright: 'Copyright (c) 2025, Jeff Hlywa',
    source: 'https://github.com/jhlywa/chess.js',
  },
  {
    name: 'zod (4.6.7)',
    license: 'MIT',
    scope: 'Strict schema validation',
    copyright: 'Copyright (c) 2020 Colin McDonnell',
    source: 'https://github.com/colinhacks/zod',
  },
  {
    name: 'lucide-react (0.546.0)',
    license: 'ISC',
    scope: 'UI icon set',
    copyright: 'Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 and Lucide Contributors',
    source: 'https://github.com/lucide-icons/lucide',
  },
  {
    name: 'firebase (13.5.1)',
    license: 'Apache-2.0',
    scope: 'Optional Google Sign-In & Cloud Firestore sync (lazy loaded)',
    copyright: 'Copyright (c) Google LLC',
    source: 'https://github.com/firebase/firebase-js-sdk',
  },
] as const;

export function LicensesModal({open, onClose}: LicensesModalProps) {
  const [tab, setTab] = useState<LicenseTab>('summary');
  const [gplText, setGplText] = useState<string | null>(null);
  const [gplLoading, setGplLoading] = useState(false);
  const [gplError, setGplError] = useState<string | null>(null);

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
    const base =
      typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.BASE_URL === 'string'
        ? import.meta.env.BASE_URL
        : '/';
    const url = `${base.endsWith('/') ? base.slice(0, -1) : base}/licenses/GPL-3.0.txt`;

    void fetch(url, {signal: controller.signal, credentials: 'same-origin'})
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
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
            ? `Could not load bundled GPL-3.0 text (${cause.message}). See THIRD_PARTY_NOTICES.md.`
            : 'Could not load GPL-3.0 license text.',
        );
        setGplLoading(false);
      });

    return () => controller.abort();
  }, [open, tab, gplText]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Third-Party Licenses and Legal Notices"
      data-testid="licenses-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="lr-pb-safe flex max-h-[calc(var(--vvh,100svh)-24px)] w-full max-w-[680px] flex-col overflow-hidden rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-parlor-border)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
            <h2 className="font-display text-xl font-semibold text-[var(--color-ivory)]">
              Licenses &amp; Third-Party Notices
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

        {/* Tabs */}
        <div
          className="grid grid-cols-3 gap-1 border-b border-[var(--color-parlor-border)] bg-[var(--color-parlor-shell)] px-5 py-2"
          role="tablist"
          aria-label="License sections"
        >
          {(
            [
              {id: 'summary', label: 'Architecture & Sources'},
              {id: 'gpl3', label: 'GPL-3.0 (Stockfish 19)'},
              {id: 'libraries', label: 'MIT / BSD / Apache'},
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
                  ? 'bg-[var(--color-brass)] font-semibold text-[#171412]'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="lr-scroll space-y-4 overflow-y-auto px-5 py-4 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
          {tab === 'summary' && (
            <>
              <section className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5">
                <h3 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Levi&apos;s Rook — Proprietary Software
                </h3>
                <p className="mt-1">
                  All rights reserved. Levi&apos;s Rook application code, UI design, and built-in
                  pure-TypeScript bot personalities are proprietary. Third-party notices apply solely
                  to their respective isolated packages and assets.
                </p>
              </section>

              <section className="rounded border border-[var(--color-brass)]/40 bg-[var(--color-parlor-bg)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ivory)]">
                    <ShieldCheck className="h-4 w-4 text-[var(--color-emerald-accent)]" aria-hidden="true" />
                    Stockfish 19 Lite (GPL-3.0) — Isolated UCI Worker
                  </h3>
                  <button
                    type="button"
                    onClick={() => setTab('gpl3')}
                    className="inline-flex min-h-[30px] items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2 text-[11px] font-medium text-[var(--color-brass)] hover:border-[var(--color-brass)]"
                  >
                    <FileText className="h-3 w-3" aria-hidden="true" />
                    Read Full GPL-3.0
                  </button>
                </div>
                <p className="mt-1.5">
                  Unmodified <code className="font-mono-tabular text-[var(--color-ivory)]">stockfish@19.0.2</code>{' '}
                  (<code className="font-mono-tabular">stockfish-19-lite-single.js</code> +{' '}
                  <code className="font-mono-tabular">.wasm</code>) runs strictly in a standalone external
                  classic Web Worker via standard UCI text protocol, auto-activated and verified with
                  SHA-256 digests:
                </p>
                <ul className="font-mono-tabular mt-2 space-y-1 text-[11px] text-[var(--color-ivory-subtle)]">
                  <li>
                    JS (28,360 B): 2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c
                  </li>
                  <li>
                    WASM (1,845,971 B): ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de
                  </li>
                </ul>
                <div className="mt-2.5 flex flex-wrap gap-3 text-[11px]">
                  <a
                    href="https://github.com/nmrugg/stockfish.js/releases/tag/v19.0.2"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass)] underline underline-offset-2"
                  >
                    stockfish.js v19.0.2 Source <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://github.com/official-stockfish/Stockfish/tree/sf_19"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass)] underline underline-offset-2"
                  >
                    Official Stockfish sf_19 Source <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </section>

              <section className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5">
                <h3 className="text-xs font-semibold text-[var(--color-ivory)]">
                  Maia-2 Neural Support (MIT Only)
                </h3>
                <p className="mt-1">
                  Optional neural inference uses{' '}
                  <code className="font-mono-tabular text-[var(--color-ivory)]">onnxruntime-web@1.31.1</code>{' '}
                  (MIT) inside a single-threaded Web Worker when loading{' '}
                  <code className="font-mono-tabular">/engines/maia-2/model.onnx</code> (or{' '}
                  <code className="font-mono-tabular">VITE_MAIA2_MODEL_URL</code>) or a local MIT{' '}
                  <code className="font-mono-tabular">.onnx</code> file.{' '}
                  <strong className="text-[var(--color-ivory)]">
                    Maia-3 weights (AGPL-3.0) are strictly prohibited and unsupported.
                  </strong>
                </p>
              </section>
            </>
          )}

          {tab === 'gpl3' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--color-ivory-subtle)]">
                  GNU General Public License Version 3 — applies to Stockfish 19 Lite
                </p>
                <a
                  href="/licenses/GPL-3.0.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--color-brass)] underline"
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
                    <span className="font-mono-tabular text-[11px] font-medium text-[var(--color-brass)]">
                      {lib.license}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--color-ivory-subtle)]">{lib.scope}</p>
                  <p className="mt-0.5 text-[11px] text-[var(--color-ivory-muted)]">{lib.copyright}</p>
                  <a
                    href={lib.source}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--color-brass)] underline underline-offset-2"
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
