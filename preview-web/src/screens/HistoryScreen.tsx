import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Play, Upload } from 'lucide-react';
import { exportPgnSevenTagRoster, parsePgnStrict } from '../core/chessEngine';
import { TIME_CONTROL_PRESETS } from '../core/parlorData';
import type { CompletedGameRecord } from '../core/storage';
import { VariantBadge } from '../components/VariantBadge';
import { formatVariantPgnTags, parseVariantPgn } from '../variants/engine';
import { parseVariantIdFromPgnTag, type VariantId } from '../variants/registry';

const PAGE_SIZE = 50;

export interface HistoryScreenProps {
  games: CompletedGameRecord[];
  onImportGame: (record: CompletedGameRecord) => void;
  onOpenReview: (gameId: string) => void;
  onPlayFromFen: (
    target:
      | string
      | { fen: string; variantId?: VariantId; chess960Index?: number }
  ) => void;
  onNotify: (msg: string) => void;
}

export function HistoryScreen({
  games,
  onImportGame,
  onOpenReview,
  onPlayFromFen,
  onNotify,
}: HistoryScreenProps) {
  const [pgnInput, setPgnInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [filterResult, setFilterResult] = useState<'all' | '1-0' | '0-1' | '1/2-1/2'>('all');

  const filteredGames = useMemo(() => {
    if (filterResult === 'all') return games;
    return games.filter((g) => g.resultToken === filterResult);
  }, [games, filterResult]);

  const pageItems = filteredGames.slice(0, visibleCount);

  const importRawPgnText = (raw: string) => {
    setImportError(null);
    const variantTagMatch = /^\s*\[Variant\s+"([^"]*)"\]\s*$/im.exec(raw);
    const detectedVariantId = variantTagMatch
      ? parseVariantIdFromPgnTag(variantTagMatch[1])
      : 'standard';

    if (detectedVariantId !== 'standard') {
      const res = parseVariantPgn(raw);
      if (!res.ok) {
        setImportError(`${res.error.message} ${res.error.fixHint}`);
        return;
      }
      const parsed = res.value;
      const resultToken =
        parsed.result === '1-0' || parsed.result === '0-1' || parsed.result === '1/2-1/2'
          ? parsed.result
          : '*';
      const record: CompletedGameRecord = {
        id: `pgn_${Date.now()}`,
        mode: 'pass_and_play',
        playerColor: 'w',
        opponentLabel: `${parsed.tags.White || 'White'} vs ${parsed.tags.Black || 'Black'}`,
        engine: 'local_2p',
        strength: { kind: 'elo', elo: 1500 },
        timeControl: TIME_CONTROL_PRESETS[0],
        whiteMs: 0,
        blackMs: 0,
        initialFen: parsed.initialFen,
        currentFen: parsed.finalState.fen,
        moves: parsed.moves,
        outcome:
          resultToken === '1-0'
            ? { status: 'variant_win', winner: 'w', reason: 'PGN imported' }
            : resultToken === '0-1'
            ? { status: 'variant_win', winner: 'b', reason: 'PGN imported' }
            : { status: 'draw', reason: 'pgn_imported' },
        resultToken,
        startedAtIso: new Date().toISOString(),
        updatedAtIso: new Date().toISOString(),
        variantId: parsed.variantId,
        initialVariantState: parsed.initialState,
        variantState: parsed.finalState,
      };
      onImportGame(record);
      setPgnInput('');
      onNotify('PGN game imported');
      return;
    }

    const res = parsePgnStrict(raw);
    if (!res.ok) {
      setImportError(`${res.error.message} ${res.error.fixHint}`);
      return;
    }

    const parsed = res.value;
    const id = `pgn_${Date.now()}`;
    const lastFen =
      parsed.moves.length > 0
        ? parsed.moves[parsed.moves.length - 1].afterFen
        : parsed.initialFen;
    const resultToken =
      parsed.result === '1-0' || parsed.result === '0-1' || parsed.result === '1/2-1/2'
        ? parsed.result
        : '*';

    const record: CompletedGameRecord = {
      id,
      mode: 'pass_and_play',
      playerColor: 'w',
      opponentLabel: `${parsed.tags.White || 'White'} vs ${parsed.tags.Black || 'Black'}`,
      engine: 'local_2p',
      strength: { kind: 'elo', elo: 1500 },
      timeControl: TIME_CONTROL_PRESETS[0],
      whiteMs: 0,
      blackMs: 0,
      initialFen: parsed.initialFen,
      currentFen: lastFen,
      moves: parsed.moves,
      outcome:
        resultToken === '1-0'
          ? { status: 'checkmate', winner: 'w' }
          : resultToken === '0-1'
          ? { status: 'checkmate', winner: 'b' }
          : { status: 'draw', reason: 'pgn_imported' },
      resultToken,
      startedAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    };

    onImportGame(record);
    setPgnInput('');
    onNotify('PGN game imported');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImportError('This file is too large (max 5 MB).');
      return;
    }
    try {
      const text = await file.text();
      importRawPgnText(text);
    } catch (err) {
      console.warn('[HistoryScreen] Failed to read uploaded PGN file:', err);
      setImportError('Could not read that PGN file. Check file permissions and try again.');
    }
  };

  const handleDownloadGamePgn = (g: CompletedGameRecord) => {
    const whiteName =
      g.mode === 'pass_and_play'
        ? 'White'
        : g.playerColor === 'w'
        ? 'Player'
        : g.opponentLabel;
    const blackName =
      g.mode === 'pass_and_play'
        ? 'Black'
        : g.playerColor === 'b'
        ? 'Player'
        : g.opponentLabel;

    let pgn: string;
    if (g.variantId && g.variantId !== 'standard') {
      const headers = formatVariantPgnTags({
        variantId: g.variantId,
        initialFen: g.initialFen,
        whiteName,
        blackName,
        resultToken: g.resultToken,
        dateIso: g.startedAtIso,
        chess960Index: g.initialVariantState?.chess960Index,
      });
      const pairs: string[] = [];
      for (let i = 0; i < g.moves.length; i += 2) {
        const num = Math.floor(i / 2) + 1;
        const w = g.moves[i]?.san ?? '';
        const b = g.moves[i + 1]?.san ?? '';
        pairs.push(b ? `${num}. ${w} ${b}` : `${num}. ${w}`);
      }
      pgn = `${headers.join('\n')}\n\n${pairs.join(' ')} ${g.resultToken}\n`.trim() + '\n';
    } else {
      pgn = exportPgnSevenTagRoster({
        white: whiteName,
        black: blackName,
        result: g.resultToken,
        initialFen: g.initialFen,
        moves: g.moves,
      });
    }
    const blob = new Blob([pgn], { type: 'application/x-chess-pgn;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `levis-castle-${g.id}.pgn`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('PGN exported');
  };

  return (
    <div className="flex flex-col gap-5" data-testid="history-screen">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--color-ivory)]">
          Game Archive
        </h1>
        <p className="text-sm text-[var(--color-ivory-muted)]">
          Browse your saved games, import PGNs, and export matches.
        </p>
      </div>

      {/* PGN Importer Card */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--color-ivory)]">Import PGN game</h2>
          <label className="lr-keycap-secondary inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold">
            <Upload className="h-3.5 w-3.5 text-[var(--color-brass-text)]" />
            Upload .pgn file
            <input
              type="file"
              accept=".pgn,text/plain"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        <textarea
          rows={3}
          value={pgnInput}
          onChange={(e) => setPgnInput(e.target.value)}
          placeholder='[Event "Match"] [White "Player"] [Black "Bot"] 1. e4 e5 2. Nf3 Nc6 *'
          aria-label="Paste PGN text"
          className="font-mono-tabular w-full rounded-lg border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] p-3 text-xs leading-relaxed text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
        />

        {importError && (
          <p role="alert" className="text-xs text-[var(--color-crimson-accent)]">
            {importError}
          </p>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!pgnInput.trim()}
            onClick={() => importRawPgnText(pgnInput)}
            className="lr-keycap-primary-calm min-h-[40px] rounded-lg px-4 text-xs font-bold disabled:opacity-40"
          >
            Import PGN
          </button>
        </div>
      </section>

      {/* Saved Games List */}
      <section className="lr-bevel-card flex flex-col gap-3 rounded-xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--color-ivory)]">
            Saved games ({filteredGames.length})
          </h2>
          <div className="flex items-center gap-1">
            {(['all', '1-0', '1/2-1/2', '0-1'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setFilterResult(r)}
                data-active={filterResult === r ? 'true' : 'false'}
                className="lr-keycap-chip font-mono-tabular min-h-[34px] rounded-lg px-2.5 text-xs font-semibold"
              >
                {r === 'all' ? 'All' : r}
              </button>
            ))}
          </div>
        </div>

        {pageItems.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--color-ivory-subtle)]">
            No completed or imported games match this filter yet.
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {pageItems.map((g) => (
              <div
                key={g.id}
                className="lr-bevel-card lr-spotlight-card flex flex-wrap items-center justify-between gap-3 rounded-lg p-3.5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular rounded bg-[var(--color-parlor-bg)] px-2 py-0.5 text-xs font-bold text-[var(--color-brass-text)] border border-[var(--color-parlor-border)]">
                      {g.resultToken}
                    </span>
                    <span className="truncate text-xs font-semibold text-[var(--color-ivory)]">
                      {g.opponentLabel}
                    </span>
                    {g.variantId && g.variantId !== 'standard' && (
                      <VariantBadge
                        variantId={g.variantId}
                        chess960Index={g.initialVariantState?.chess960Index}
                        compact
                      />
                    )}
                  </div>
                  <p className="font-mono-tabular mt-1 text-[11px] text-[var(--color-ivory-subtle)]">
                    {g.moves.length} moves · {g.timeControl.label} · {new Date(g.updatedAtIso).toLocaleDateString()}
                    {g.review ? ` · Accuracy W ${g.review.whiteAccuracy}% / B ${g.review.blackAccuracy}%` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenReview(g.id)}
                    className="lr-press inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    <BarChart3 className="h-3.5 w-3.5" />
                    Review
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onPlayFromFen(
                        g.variantId && g.variantId !== 'standard'
                          ? {
                              fen: g.currentFen,
                              variantId: g.variantId,
                              chess960Index: g.initialVariantState?.chess960Index,
                            }
                          : g.currentFen
                      )
                    }
                    className="lr-press inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-2.5 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Continue
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadGamePgn(g)}
                    className="lr-press inline-flex min-h-[34px] items-center gap-1 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs font-medium text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    PGN
                  </button>
                </div>
              </div>
            ))}

            {filteredGames.length > visibleCount && (
              <button
                type="button"
                onClick={() => setVisibleCount((c) => Math.min(200, c + PAGE_SIZE))}
                className="lr-press mt-1 min-h-[40px] rounded-lg border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
              >
                Load more ({filteredGames.length - visibleCount} remaining)
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
