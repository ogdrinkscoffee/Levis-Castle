import {useState} from 'react';
import {BatteryCharging, Cloud, CloudOff, Cpu, LogOut, RefreshCw, Scale, Trash2, X} from 'lucide-react';
import type {AuthUser, BoardTheme, UserPreferences} from '../../packages/contracts/src/index.ts';

export interface AccountModalProps {
  readonly open: boolean;
  readonly firebaseConfigured: boolean;
  readonly user: AuthUser | null;
  readonly pendingSyncCount: number;
  readonly isSyncing: boolean;
  readonly isDeletingAccount: boolean;
  readonly syncError: string | null;
  readonly preferences: UserPreferences;
  readonly lowBatteryMode: boolean;
  readonly onToggleLowBatteryMode: () => void;
  readonly onOpenPacks?: () => void;
  readonly onOpenLicenses?: () => void;
  readonly onClose: () => void;
  readonly onSignIn: () => void;
  readonly onSignOut: () => void;
  readonly onSyncNow: () => void;
  readonly onDeleteAccount: () => void;
  readonly onClearLocalData: () => void;
  readonly onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
}

export function AccountModal({
  open,
  firebaseConfigured,
  user,
  pendingSyncCount,
  isSyncing,
  isDeletingAccount,
  syncError,
  preferences,
  lowBatteryMode,
  onToggleLowBatteryMode,
  onOpenPacks,
  onOpenLicenses,
  onClose,
  onSignIn,
  onSignOut,
  onSyncNow,
  onDeleteAccount,
  onClearLocalData,
  onUpdatePreferences,
}: AccountModalProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Account, sync, and preferences"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="lr-pb-safe flex max-h-[calc(var(--vvh,100svh)-24px)] w-full max-w-[460px] flex-col overflow-hidden rounded-md border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-modal)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-parlor-border)] px-5 py-3.5">
          <h2 className="font-display text-xl font-semibold text-[var(--color-ivory)]">
            Account &amp; Preferences
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded text-[var(--color-ivory-muted)] hover:bg-[var(--color-parlor-elevated)] hover:text-[var(--color-ivory)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="lr-scroll space-y-5 overflow-y-auto px-5 py-4">
          {/* Account & Sync Section */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--color-ivory-subtle)]">
              {firebaseConfigured && user ? (
                <Cloud className="h-3.5 w-3.5 text-[var(--color-emerald-accent)]" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-[var(--color-brass)]" />
              )}
              Cloud Sync &amp; Identity
            </div>

            {!firebaseConfigured ? (
              <div className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5 text-xs leading-relaxed text-[var(--color-ivory-muted)]">
                <p className="font-semibold text-[var(--color-ivory)]">
                  Guest Mode (Local Storage)
                </p>
                <p className="mt-1">
                  Cloud sync is not configured in this build. Your games, puzzle rating, and
                  preferences are stored locally on this device. Add public{' '}
                  <code className="font-mono-tabular text-[var(--color-brass)]">
                    VITE_FIREBASE_*
                  </code>{' '}
                  settings to enable Google Sign-In with Cloud Firestore sync.
                </p>
              </div>
            ) : user ? (
              <div className="space-y-3 rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--color-ivory)]">
                      {user.displayName ?? 'Signed-in Player'}
                    </p>
                    <p className="truncate text-xs text-[var(--color-ivory-subtle)]">
                      {user.email ?? user.uid}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded border border-[var(--color-parlor-border)] px-3 text-xs text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
                  </button>
                </div>

                <div className="flex items-center justify-between border-t border-[var(--color-parlor-border)] pt-2.5 text-xs">
                  <span className="font-mono-tabular text-[var(--color-ivory-muted)]">
                    Pending sync items: {pendingSyncCount}
                  </span>
                  <button
                    type="button"
                    onClick={onSyncNow}
                    disabled={isSyncing}
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)] disabled:opacity-50"
                  >
                    <RefreshCw className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`} />
                    {isSyncing ? 'Syncing…' : 'Sync Now'}
                  </button>
                </div>

                {!confirmDeleteAccount ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="inline-flex min-h-[36px] items-center gap-1.5 text-xs text-[var(--color-crimson-accent)] hover:underline"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete account &amp; cloud data
                  </button>
                ) : (
                  <div className="rounded border border-[var(--color-crimson-accent)]/50 bg-[var(--color-crimson-accent)]/12 p-2.5 text-xs">
                    <p className="text-[var(--color-ivory)]">
                      We will ask you to re-authenticate with Google first, then permanently delete
                      your account, saved games, and puzzle history.
                    </p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={isDeletingAccount}
                        onClick={onDeleteAccount}
                        className="min-h-[38px] rounded bg-[var(--color-crimson-accent)] px-3 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        {isDeletingAccount ? 'Verifying & deleting…' : 'Confirm Delete'}
                      </button>
                      <button
                        type="button"
                        disabled={isDeletingAccount}
                        onClick={() => setConfirmDeleteAccount(false)}
                        className="min-h-[38px] rounded border border-[var(--color-parlor-border)] px-3 text-xs text-[var(--color-ivory-muted)] disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded border border-[var(--color-parlor-border)] bg-[var(--color-parlor-bg)] p-3.5 text-xs">
                <p className="text-[var(--color-ivory-muted)]">
                  Sign in with Google to sync saved games, puzzle rating, and streaks across
                  devices. Guest play always stays available offline.
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="mt-3 min-h-[44px] w-full rounded bg-[var(--color-brass)] text-xs font-semibold text-[#171412] hover:bg-[var(--color-brass-hover)]"
                >
                  Continue with Google
                </button>
              </div>
            )}

            {syncError && (
              <p className="text-xs text-[var(--color-crimson-accent)]" role="alert">
                {syncError}
              </p>
            )}
          </section>

          {/* Preferences */}
          <section className="space-y-3 border-t border-[var(--color-parlor-border)] pt-4">
            <h3 className="text-xs font-semibold text-[var(--color-ivory-subtle)]">
              Board &amp; Accessibility Preferences
            </h3>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="text-[var(--color-ivory)]">Board Theme</span>
              <div className="flex gap-1">
                {(['walnut', 'slate', 'tournament'] as BoardTheme[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onUpdatePreferences({boardTheme: t})}
                    aria-pressed={preferences.boardTheme === t}
                    className={`min-h-[36px] rounded px-2.5 text-xs ${
                      preferences.boardTheme === t
                        ? 'bg-[var(--color-brass-dim)] text-[var(--color-brass)] ring-1 ring-[var(--color-brass)]'
                        : 'text-[var(--color-ivory-muted)] hover:text-[var(--color-ivory)]'
                    }`}
                  >
                    {t === 'tournament' ? 'Felt' : t === 'walnut' ? 'Walnut' : 'Slate'}
                  </button>
                ))}
              </div>
            </div>

            {(
              [
                {key: 'soundEnabled', label: 'Move & check sound cues'},
                {key: 'showCoordinates', label: 'Show board coordinates'},
                {key: 'showLegalMoves', label: 'Highlight legal moves'},
                {key: 'autoFlipPassAndPlay', label: 'Auto-flip board in Pass & Play'},
              ] as const
            ).map((pref) => (
              <label
                key={pref.key}
                className="flex min-h-[36px] cursor-pointer items-center justify-between gap-3 py-0.5 text-sm text-[var(--color-ivory)]"
              >
                <span>{pref.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(preferences[pref.key])}
                  onChange={(e) => onUpdatePreferences({[pref.key]: e.target.checked})}
                  className="h-5 w-5 accent-[#C89B4B]"
                />
              </label>
            ))}

            <label className="flex min-h-[36px] cursor-pointer items-center justify-between gap-3 py-0.5 text-sm text-[var(--color-ivory)]">
              <span className="flex items-center gap-2">
                <BatteryCharging className="h-4 w-4 text-[var(--color-brass)]" aria-hidden="true" />
                <span>Low Battery Mode (pause animations)</span>
              </span>
              <input
                type="checkbox"
                checked={lowBatteryMode}
                onChange={onToggleLowBatteryMode}
                aria-label="Low Battery Mode"
                className="h-5 w-5 accent-[#C89B4B]"
              />
            </label>
          </section>

          {/* Engine Packs & Legal Notices */}
          {(onOpenPacks || onOpenLicenses) && (
            <section className="grid grid-cols-2 gap-2 border-t border-[var(--color-parlor-border)] pt-4">
              {onOpenPacks && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenPacks();
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  <Cpu className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
                  Offline Packs
                </button>
              )}
              {onOpenLicenses && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenLicenses();
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded border border-[var(--color-parlor-border-strong)] bg-[var(--color-parlor-bg)] px-3 text-xs font-medium text-[var(--color-ivory)] hover:border-[var(--color-brass)]"
                >
                  <Scale className="h-3.5 w-3.5 text-[var(--color-brass)]" aria-hidden="true" />
                  Licenses &amp; Notices
                </button>
              )}
            </section>
          )}

          {/* Local Data Management */}
          <section className="border-t border-[var(--color-parlor-border)] pt-4">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="min-h-[38px] text-xs text-[var(--color-ivory-subtle)] underline underline-offset-4 hover:text-[var(--color-crimson-accent)]"
              >
                Reset local saved games &amp; puzzle stats
              </button>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded border border-[var(--color-crimson-accent)]/45 bg-[var(--color-crimson-accent)]/10 px-3 py-2.5 text-xs">
                <span className="text-[var(--color-ivory)]">Clear all local guest data?</span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearLocalData();
                      setConfirmClear(false);
                    }}
                    className="min-h-[36px] rounded bg-[var(--color-crimson-accent)] px-3 font-semibold text-white"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="min-h-[36px] rounded border border-[var(--color-parlor-border)] px-3 text-[var(--color-ivory-muted)]"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
