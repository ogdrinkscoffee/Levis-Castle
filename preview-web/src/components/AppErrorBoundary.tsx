import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { wipeWorkspaceStorage } from '../core/storage';

export interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  error: Error | null;
  resetting: boolean;
  resetError: string | null;
}

export class AppErrorBoundary extends Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    error: null,
    resetting: false,
    resetError: null,
  };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[AppErrorBoundary] Uncaught application error:', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetAndReload = async () => {
    this.setState({ resetting: true, resetError: null });
    try {
      await wipeWorkspaceStorage();
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not clear saved local data.';
      console.error('[AppErrorBoundary] Failed resetting workspace storage:', err);
      this.setState({ resetting: false, resetError: msg });
    }
  };

  render(): ReactNode {
    const { error, resetting, resetError } = this.state;
    if (!error) {
      return this.props.children;
    }

    const detail = error.message?.trim() || 'An unexpected rendering error occurred.';

    return (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          backgroundColor: 'var(--color-parlor-bg, #171412)',
          color: 'var(--color-ivory, #f5eee2)',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '480px',
            borderRadius: '14px',
            padding: '24px',
            backgroundColor: 'var(--color-parlor-surface, #241f1b)',
            border: '1px solid var(--color-parlor-border-strong, rgba(244, 232, 211, 0.26))',
            boxShadow: '0 18px 42px rgba(0, 0, 0, 0.45)',
          }}
        >
          <h1
            style={{
              margin: 0,
              fontSize: '20px',
              fontWeight: 700,
              fontFamily: 'Georgia, "Times New Roman", serif',
              color: 'var(--color-ivory, #f5eee2)',
            }}
          >
            Display interrupted
          </h1>
          <p
            style={{
              marginTop: '10px',
              marginBottom: '12px',
              fontSize: '14px',
              lineHeight: 1.5,
              color: 'var(--color-ivory-muted, #cfc2ae)',
            }}
          >
            Levi&apos;s Castle ran into a problem while rendering this screen. Reload the page, or reset saved local data if the issue persists.
          </p>
          <p
            style={{
              marginTop: 0,
              marginBottom: '18px',
              padding: '10px 12px',
              borderRadius: '8px',
              fontSize: '12px',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              backgroundColor: 'var(--color-parlor-bg, #171412)',
              color: 'var(--color-ivory-subtle, #b8aa96)',
              border: '1px solid var(--color-parlor-border, rgba(244, 232, 211, 0.14))',
              wordBreak: 'break-word',
            }}
          >
            {detail}
          </p>

          {resetError && (
            <p
              style={{
                marginTop: 0,
                marginBottom: '14px',
                fontSize: '12px',
                color: 'var(--color-crimson-accent, #df5b4f)',
              }}
            >
              {resetError}
            </p>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <button
              type="button"
              onClick={this.handleReload}
              disabled={resetting}
              style={{
                minHeight: '40px',
                padding: '0 16px',
                borderRadius: '8px',
                border: 'none',
                cursor: resetting ? 'not-allowed' : 'pointer',
                backgroundColor: 'var(--color-brass, #c89b4b)',
                color: 'var(--color-brass-ink, #14100d)',
                fontSize: '13px',
                fontWeight: 700,
              }}
            >
              Reload page
            </button>
            <button
              type="button"
              onClick={() => void this.handleResetAndReload()}
              disabled={resetting}
              style={{
                minHeight: '40px',
                padding: '0 16px',
                borderRadius: '8px',
                cursor: resetting ? 'not-allowed' : 'pointer',
                backgroundColor: 'transparent',
                color: 'var(--color-ivory, #f5eee2)',
                border: '1px solid var(--color-parlor-border-strong, rgba(244, 232, 211, 0.26))',
                fontSize: '13px',
                fontWeight: 600,
              }}
            >
              {resetting ? 'Resetting saved data...' : 'Reset saved local data'}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
