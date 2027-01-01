import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Scale, ShieldCheck, X } from 'lucide-react';
import {
  MAIA3_JS_SOURCE_URL,
  MAIA3_ONNX_SOURCE_URL,
  MAIA3_SOURCE_URL,
  ORT_WEB_SOURCE_URL,
  REPO_SOURCE_URL,
  STOCKFISH_JS_SOURCE_URL,
} from '../core/parlorData';

export interface LicensesModalProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

type LicenseTab = 'summary' | 'gpl3' | 'libraries';

interface LibraryNotice {
  readonly name: string;
  readonly license: string;
  readonly scope: string;
  readonly copyright: string;
  readonly source: string;
  readonly licenseUrl?: string;
}

const LIBRARY_NOTICES: ReadonlyArray<LibraryNotice> = [
  {
    name: 'Maia-3 (CSSLab/maia3)',
    license: 'AGPL-3.0',
    scope: 'Human-style chess opponent model',
    copyright: 'Monroe et al. / CSSLab (University of Toronto)',
    source: MAIA3_SOURCE_URL,
  },
  {
    name: 'maia3-onnx',
    license: 'AGPL-3.0',
    scope: 'Human-style chess opponent model',
    copyright: 'bqrio & CSSLab',
    source: MAIA3_ONNX_SOURCE_URL,
  },
  {
    name: 'maia3-js',
    license: 'MIT',
    scope: 'Maia-3 opponent helper library',
    copyright: 'Copyright (c) 2026 Cem Unuvar',
    source: MAIA3_JS_SOURCE_URL,
  },
  {
    name: 'onnxruntime-web',
    license: 'MIT',
    scope: 'Model execution library',
    copyright: 'Microsoft Corporation',
    source: ORT_WEB_SOURCE_URL,
  },
  {
    name: 'Stockfish 19',
    license: 'GPL-3.0',
    scope: 'Chess engine',
    copyright: 'Stockfish Developers & Chess.com (nmrugg/stockfish.js)',
    source: STOCKFISH_JS_SOURCE_URL,
  },
  {
    name: 'Stockfish',
    license: 'GPL-3.0',
    scope: 'Upstream chess engine source',
    copyright: 'The Stockfish developers',
    source: 'https://github.com/official-stockfish/Stockfish/tree/sf_19',
  },
  {
    name: 'React & React DOM (19.x)',
    license: 'MIT',
    scope: 'User interface library',
    copyright: 'Meta Platforms, Inc. and affiliates',
    source: 'https://github.com/facebook/react',
  },
  {
    name: 'chess.js',
    license: 'BSD-2-Clause',
    scope: 'Chess rules and move validation',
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
  {
    name: 'Classic chess pieces (Crescent-Finial Staunton)',
    license: 'GPL-2.0-or-later / CC-BY-SA-4.0',
    scope: 'Default inline SVG piece set derived from cburnett with symmetrical crescent-finial Kings',
    copyright: 'Colin M.L. Burnett & Lichess contributors',
    source: 'https://github.com/lichess-org/lila/tree/master/public/piece/cburnett',
  },
  {
    name: 'Royal chess pieces',
    license: 'AGPL-3.0-or-later',
    scope: 'Original inline SVG parlor piece set with crescent-finial Kings',
    copyright: "Levi's Castle contributors",
    source: REPO_SOURCE_URL,
  },
  {
    name: 'Chessnut chess pieces',
    license: 'Apache-2.0',
    scope: 'Chess piece artwork (adapted with crescent-finial Kings, diagonal Bishop mitres, theme colors & shading)',
    copyright: 'Alexis Luengas (commit 2b8eaf1)',
    source: 'https://github.com/LexLuengas/chessnut-pieces',
    licenseUrl: '/pieces/chessnut/LICENSE.txt',
  },
  {
    name: 'Kosal chess pieces',
    license: 'CC-BY-4.0',
    scope: 'Chess piece artwork (adapted with crescent-finial Kings, theme colors & shading)',
    copyright: 'Kosal Sen / Philatype (commit fea676a)',
    source: 'https://github.com/philatype/kosal',
    licenseUrl: '/pieces/kosal/LICENSE.txt',
  },
  {
    name: 'Fantasy chess pieces',
    license: 'MIT',
    scope: 'Chess piece artwork (adapted with crescent-finial Kings, diagonal Bishop mitres, theme colors & shading)',
    copyright: 'Maurizio Monge',
    source: 'https://github.com/maurimo/chess-art',
    licenseUrl: '/pieces/fantasy/LICENSE',
  },
  {
    name: 'Spatial chess pieces',
    license: 'MIT',
    scope: 'Chess piece artwork (adapted with crescent-finial Kings, diagonal Bishop mitres, theme colors & shading)',
    copyright: 'Maurizio Monge',
    source: 'https://github.com/maurimo/chess-art',
    licenseUrl: '/pieces/spatial/LICENSE',
  },
  {
    name: 'Lichess Puzzle Database',
    license: 'CC0-1.0',
    scope: '1,000 bundled rated chess puzzles sharded by rating band under /puzzles/ (pre-converted JSON workflow inspired by statico/chess-puzzles)',
    copyright: 'Lichess.org contributors (Public Domain Dedication)',
    source: 'https://database.lichess.org/#puzzles',
    licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
];

export function LicensesModal({ open, onClose }: LicensesModalProps) {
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
        console.error('[LicensesModal] Failed to load GPL-3.0 text:', cause);
        setGplError('Could not load the license text right now.');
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
      aria-label="About & Notices"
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
              About &amp; Notices
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about and notices"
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
              { id: 'summary', label: 'Overview' },
              { id: 'gpl3', label: 'GPL-3.0' },
              { id: 'libraries', label: 'Third-party' },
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
                  Levi&apos;s Castle is a chess application licensed under GNU AGPL-3.0-or-later.
                  Games, ratings, and preferences stay saved on your device.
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
                    Stockfish 19 (GPL-3.0)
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
                  Powered by unmodified Stockfish 19 for chess gameplay, hints, evaluation, and
                  game reviews.
                </p>
                <div className="mt-2.5 flex flex-wrap gap-3 text-[11px]">
                  <a
                    href={STOCKFISH_JS_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Web build source <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href="https://github.com/official-stockfish/Stockfish/tree/sf_19"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Official Stockfish source <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </section>

              <section className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ivory)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--color-emerald-accent)]" aria-hidden="true" />
                  Maia-3 (AGPL-3.0)
                </h3>
                <p className="mt-1">
                  Human-style chess opponent model developed by Monroe et al. / CSSLab (University
                  of Toronto), licensed under AGPL-3.0.
                </p>
                <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                  <a
                    href={MAIA3_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Maia-3 source <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={MAIA3_ONNX_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Model source <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={MAIA3_JS_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Helper library <ExternalLink className="h-3 w-3" />
                  </a>
                  <a
                    href={ORT_WEB_SOURCE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[var(--color-brass-text)] underline underline-offset-2"
                  >
                    Execution library <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </section>
            </>
          )}

          {tab === 'gpl3' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-[var(--color-ivory-subtle)]">
                  GNU General Public License Version 3 applies to Stockfish 19
                </p>
                <a
                  href="/licenses/GPL-3.0.txt"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--color-brass-text)] underline"
                >
                  Open full license text <ExternalLink className="h-3 w-3" />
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
                  <div className="mt-1 flex flex-wrap gap-3">
                    <a
                      href={lib.source}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[var(--color-brass-text)] underline underline-offset-2"
                    >
                      View source <ExternalLink className="h-3 w-3" />
                    </a>
                    {lib.licenseUrl && (
                      <a
                        href={lib.licenseUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[var(--color-brass-text)] underline underline-offset-2"
                      >
                        View license <FileText className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
