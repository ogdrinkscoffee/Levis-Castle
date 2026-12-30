import {useMemo, useRef, useState, type ChangeEvent} from 'react';
import {
  BookMarked,
  FileUp,
  FolderPlus,
  Microscope,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_DB_GAMES_TOTAL,
  MAX_DB_IMPORT_BYTES,
  MAX_GAMES_PER_IMPORT,
  filterAndSortDatabaseGames,
  importMultiGamePgn,
  type DatabaseFilter,
  type DatabaseFolder,
  type StoredGameRecord,
} from '../../packages/core/src/index.ts';
import {MAX_FOLDERS, createStudyId} from '../adapters/libraryStore.ts';

export interface DatabaseViewProps {
  readonly folders: readonly DatabaseFolder[];
  readonly games: readonly StoredGameRecord[];
  readonly onAddFolders: (folders: readonly DatabaseFolder[]) => void;
  readonly onDeleteFolder: (folderId: string) => void;
  readonly onImportGames: (games: readonly StoredGameRecord[]) => void;
  readonly onToggleFavorite: (gameId: string) => void;
  readonly onDeleteGame: (gameId: string) => void;
  readonly onOpenInAnalyze: (pgn: string, title: string) => void;
  readonly onReviewGame: (record: StoredGameRecord) => void;
  readonly onAddToStudy: (record: StoredGameRecord) => void;
}

export function DatabaseView({
  folders,
  games,
  onAddFolders,
  onDeleteFolder,
  onImportGames,
  onToggleFavorite,
  onDeleteGame,
  onOpenInAnalyze,
  onReviewGame,
  onAddToStudy,
}: DatabaseViewProps) {
  const [query, setQuery] = useState('');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [eco, setEco] = useState('');
  const [resultFilter, setResultFilter] = useState<DatabaseFilter['result']>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sortBy, setSortBy] = useState<DatabaseFilter['sortBy']>('date_desc');

  const [importOpen, setImportOpen] = useState(false);
  const [rawPgn, setRawPgn] = useState('');
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [statusMsg, setStatusMsg] = useState<{kind: 'ok' | 'err'; text: string} | null>(null);

  const [newFolderName, setNewFolderName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredGames = useMemo(
    () =>
      filterAndSortDatabaseGames(games, {
        query,
        folderId,
        eco,
        result: resultFilter,
        favoritesOnly,
        sortBy,
      }),
    [games, query, folderId, eco, resultFilter, favoritesOnly, sortBy],
  );

  const capacityRemaining = Math.max(0, MAX_DB_GAMES_TOTAL - games.length);

  function handleCreateFolder() {
    const name = newFolderName.trim().slice(0, 60);
    if (!name) return;
    if (folders.length >= MAX_FOLDERS) {
      setStatusMsg({kind: 'err', text: `Folder limit reached (${MAX_FOLDERS}).`});
      return;
    }
    onAddFolders([...folders, {id: createStudyId('fld'), name, createdAtMs: Date.now()}]);
    setNewFolderName('');
    setStatusMsg({kind: 'ok', text: `Created folder "${name}".`});
  }

  function processPgnImport(text: string) {
    if (capacityRemaining <= 0) {
      setStatusMsg({
        kind: 'err',
        text: `Local database is full (${MAX_DB_GAMES_TOTAL} games max). Remove older games first.`,
      });
      return;
    }
    const maxBatch = Math.min(MAX_GAMES_PER_IMPORT, capacityRemaining);
    const res = importMultiGamePgn(text, {
      folderId: targetFolderId || null,
      maxGames: maxBatch,
    });
    if (!res.ok) {
      setStatusMsg({kind: 'err', text: res.error.message});
      return;
    }
    onImportGames(res.value.games);
    const parts = [`Imported ${res.value.games.length} game${res.value.games.length === 1 ? '' : 's'}`];
    if (res.value.skippedCount > 0) parts.push(`${res.value.skippedCount} skipped`);
    if (res.value.truncatedCount > 0) parts.push(`${res.value.truncatedCount} beyond cap`);
    setStatusMsg({kind: 'ok', text: `${parts.join(' · ')}.`});
    setRawPgn('');
    setImportOpen(false);
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_DB_IMPORT_BYTES) {
      setStatusMsg({
        kind: 'err',
        text: `File exceeds ${Math.round(MAX_DB_IMPORT_BYTES / 1024 / 1024)} MB import limit.`,
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        processPgnImport(reader.result);
      }
    };
    reader.onerror = () => {
      setStatusMsg({kind: 'err', text: 'Could not read the selected PGN file.'});
    };
    reader.readAsText(file);
  }

  return (
    <main className="mx-auto w-full max-w-[1440px] px-3 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-[var(--color-parlor-border)] pb-4">
        <div>
          <h1 className="lr-heading-page font-semibold text-[var(--color-ivory)]">
            Game Database
          </h1>
          <p className="mt-1 text-xs text-[var(--color-ivory-muted)]">
            Local PGN collections · <span className="font-mono-tabular">{games.length}</span> /{' '}
            <span className="font-mono-tabular">{MAX_DB_GAMES_TOTAL}</span> games stored on this device
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pgn,text/plain"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] lg:min-h-[36px]"
          >
            <FileUp className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
            Import .pgn
          </button>
          <button
            type="button"
            data-testid="db-paste-import-btn"
            onClick={() => setImportOpen((o) => !o)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded bg-[var(--color-brass)] px-3.5 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] lg:min-h-[36px]"
          >
            Paste PGN
          </button>
        </div>
      </div>

      {statusMsg && (
        <div
          role={statusMsg.kind === 'err' ? 'alert' : 'status'}
          className={`mb-4 flex items-center justify-between rounded border px-3.5 py-2.5 text-xs ${
            statusMsg.kind === 'err'
              ? 'border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 text-[var(--color-ivory)]'
              : 'border-[var(--color-emerald-accent)]/40 bg-[var(--color-emerald-accent)]/10 text-[var(--color-ivory)]'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss notice"
            className="ml-3 text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {importOpen && (
        <section className="mb-5 rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-surface)] p-4">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-brass)]">
              Multi-Game PGN Import (up to {MAX_GAMES_PER_IMPORT} games · 2 MB)
            </h2>
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="text-xs text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]"
            >
              Close
            </button>
          </div>
          <textarea
            value={rawPgn}
            onChange={(e) => setRawPgn(e.target.value)}
            rows={6}
            placeholder={'[Event "Casual"]\n[White "Player A"]\n[Black "Player B"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 1-0'}
            aria-label="Paste multi-game PGN"
            data-testid="db-import-textarea"
            className="font-mono-tabular w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <select
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              aria-label="Target folder"
              className="min-h-[40px] rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs text-[var(--color-ivory)] lg:min-h-[34px]"
            >
              <option value="">No folder (All Games)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="db-import-submit"
              disabled={!rawPgn.trim()}
              onClick={() => processPgnImport(rawPgn)}
              className="min-h-[42px] rounded bg-[var(--color-brass)] px-4 text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)] disabled:opacity-40 lg:min-h-[34px]"
            >
              Import Games
            </button>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Folders Sidebar */}
        <aside className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-3 lg:col-span-3">
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
            Folders
          </h2>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setFolderId(null)}
              className={`flex min-h-[40px] w-full items-center justify-between rounded px-2.5 text-left text-xs lg:min-h-[34px] ${
                folderId === null
                  ? 'bg-[var(--color-brass-dim)] font-semibold text-[var(--color-ivory)]'
                  : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
              }`}
            >
              <span>All Games</span>
              <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                {games.length}
              </span>
            </button>

            {folders.map((f) => {
              const count = games.filter((g) => g.folderId === f.id).length;
              return (
                <div key={f.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setFolderId(f.id)}
                    className={`flex min-h-[40px] flex-1 items-center justify-between rounded px-2.5 text-left text-xs lg:min-h-[34px] ${
                      folderId === f.id
                        ? 'bg-[var(--color-brass-dim)] font-semibold text-[var(--color-ivory)]'
                        : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    <span className="truncate">{f.name}</span>
                    <span className="font-mono-tabular text-[11px] text-[var(--color-ivory-subtle)]">
                      {count}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (folderId === f.id) setFolderId(null);
                      onDeleteFolder(f.id);
                    }}
                    aria-label={`Delete folder ${f.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-[var(--color-ivory-subtle)] hover:text-[var(--color-crimson-accent)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex gap-1.5 border-t border-[var(--color-parlor-border)] pt-3">
            <input
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCreateFolder();
              }}
              placeholder="New folder…"
              aria-label="New folder name"
              className="min-h-[36px] min-w-0 flex-1 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCreateFolder}
              aria-label="Create folder"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded border border-[var(--color-parlor-border-strong)] text-[var(--color-brass)] hover:border-[var(--color-brass)]"
            >
              <FolderPlus className="h-4 w-4" />
            </button>
          </div>
        </aside>

        {/* Search, Filters & Table */}
        <section className="space-y-3 lg:col-span-9">
          <div className="grid grid-cols-1 gap-2 rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] p-3 sm:grid-cols-12">
            <div className="relative sm:col-span-5">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-ivory-subtle)]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search player, opening, event…"
                aria-label="Search database games"
                className="min-h-[40px] w-full rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] pl-8 pr-2.5 text-xs text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] focus:border-[var(--color-brass)] focus:outline-none lg:min-h-[34px]"
              />
            </div>

            <input
              type="text"
              value={eco}
              onChange={(e) => setEco(e.target.value.slice(0, 6))}
              placeholder="ECO"
              aria-label="Filter by ECO code"
              className="font-mono-tabular min-h-[40px] rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2.5 text-xs uppercase text-[var(--color-ivory)] placeholder:text-[var(--color-ivory-subtle)] sm:col-span-2 lg:min-h-[34px]"
            />

            <select
              value={resultFilter}
              onChange={(e) => setResultFilter(e.target.value as DatabaseFilter['result'])}
              aria-label="Filter by result"
              className="min-h-[40px] rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)] sm:col-span-2 lg:min-h-[34px]"
            >
              <option value="all">All results</option>
              <option value="1-0">1-0 White</option>
              <option value="0-1">0-1 Black</option>
              <option value="1/2-1/2">1/2-1/2 Draw</option>
              <option value="*">* Ongoing</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as DatabaseFilter['sortBy'])}
              aria-label="Sort games"
              className="min-h-[40px] rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] px-2 text-xs text-[var(--color-ivory)] sm:col-span-2 lg:min-h-[34px]"
            >
              <option value="date_desc">Newest</option>
              <option value="date_asc">Oldest</option>
              <option value="moves_desc">Longest</option>
              <option value="white_asc">White A–Z</option>
            </select>

            <button
              type="button"
              onClick={() => setFavoritesOnly((f) => !f)}
              aria-pressed={favoritesOnly}
              aria-label="Favorites only"
              className={`flex min-h-[40px] items-center justify-center rounded border px-2 text-xs sm:col-span-1 lg:min-h-[34px] ${
                favoritesOnly
                  ? 'border-[var(--color-brass)] bg-[var(--color-brass-dim)] text-[var(--color-brass)]'
                  : 'border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)]'
              }`}
            >
              <Star className="h-3.5 w-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
            </button>
          </div>

          {filteredGames.length === 0 ? (
            <div className="rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)] px-6 py-12 text-center">
              <p className="font-display text-xl font-semibold text-[var(--color-ivory)]">
                {games.length === 0 ? '0 games in your local database' : 'No matching games'}
              </p>
              <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                {games.length === 0
                  ? 'Import a .pgn file or paste one or more games to search by opening, feed your Personal Opening Explorer, and study positions offline.'
                  : 'Clear or adjust your search, ECO, or folder filters to view more games.'}
              </p>
            </div>
          ) : (
            <div className="overflow-hidden rounded-md border border-[var(--color-parlor-border)] bg-[var(--color-parlor-surface)]">
              <div className="lr-scroll overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-[var(--color-parlor-border)] text-[10px] uppercase tracking-[0.12em] text-[var(--color-ivory-subtle)]">
                    <tr>
                      <th className="px-3 py-2.5">Players</th>
                      <th className="px-3 py-2.5">Opening</th>
                      <th className="px-3 py-2.5">Result</th>
                      <th className="px-3 py-2.5">Date</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-parlor-border)]/60">
                    {filteredGames.map((g) => (
                      <tr key={g.id} className="hover:bg-[var(--color-parlor-elevated)]/60">
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => onToggleFavorite(g.id)}
                              aria-label={g.favorite ? 'Remove favorite' : 'Mark favorite'}
                              className={
                                g.favorite
                                  ? 'text-[var(--color-brass)]'
                                  : 'text-[var(--color-ivory-subtle)] hover:text-[var(--color-ivory)]'
                              }
                            >
                              <Star className="h-3.5 w-3.5" fill={g.favorite ? 'currentColor' : 'none'} />
                            </button>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[var(--color-ivory)]">
                                {g.white} <span className="text-[var(--color-ivory-subtle)]">vs</span> {g.black}
                              </p>
                              <p className="truncate text-[11px] text-[var(--color-ivory-subtle)]">
                                {g.event} · <span className="font-mono-tabular">{g.moveCount} moves</span>
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[var(--color-ivory-muted)]">
                          {g.eco ? (
                            <span className="font-mono-tabular mr-1.5 text-[var(--color-brass)]">
                              {g.eco}
                            </span>
                          ) : null}
                          <span className="truncate">{g.openingName}</span>
                        </td>
                        <td className="font-mono-tabular px-3 py-2.5 font-medium text-[var(--color-ivory)]">
                          {g.result}
                        </td>
                        <td className="font-mono-tabular px-3 py-2.5 text-[var(--color-ivory-subtle)]">
                          {g.date}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => onOpenInAnalyze(g.pgn, `${g.white} vs ${g.black}`)}
                              className="inline-flex min-h-[34px] items-center gap-1 rounded border border-[var(--color-parlor-border-strong)] px-2 text-[11px] text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                            >
                              <Microscope className="h-3 w-3 text-[var(--color-brass)]" />
                              Analyze
                            </button>
                            <button
                              type="button"
                              onClick={() => onReviewGame(g)}
                              className="min-h-[34px] rounded border border-[var(--color-parlor-border)] px-2 text-[11px] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-ivory)]"
                            >
                              Review
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddToStudy(g)}
                              aria-label="Add to study"
                              className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-muted)] hover:border-[var(--color-brass)] hover:text-[var(--color-brass)]"
                            >
                              <BookMarked className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteGame(g.id)}
                              aria-label="Delete game"
                              className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded border border-[var(--color-parlor-border)] text-[var(--color-ivory-subtle)] hover:border-[var(--color-crimson-accent)] hover:text-[var(--color-crimson-accent)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
