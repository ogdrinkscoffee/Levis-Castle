declare global {
  interface Window {
    __LEVIS_ROOK_BACK__?: () => boolean;
  }
}

/**
 * Registers an APK / WebView / browser hardware-back bridge.
 *
 * The handler returns `true` when it consumed the back press (for example,
 * closing a modal, bottom sheet, command palette, drawer, or returning to Home),
 * or `false` when already at the root Home view (allowing the host runtime to exit).
 *
 * Deterministically cleans up all global listeners and hooks on dispose (RULE-06).
 */
export function registerBackNavigationBridge(onBack: () => boolean): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  let latestHandler = onBack;

  const invoke = (): boolean => {
    try {
      return latestHandler();
    } catch {
      return false;
    }
  };

  window.__LEVIS_ROOK_BACK__ = invoke;

  const handleCustomBack = (event: Event) => {
    const consumed = invoke();
    if (consumed && event.cancelable) {
      event.preventDefault();
    }
  };

  const handlePopState = () => {
    const consumed = invoke();
    if (consumed) {
      // Keep a shallow sentinel entry so subsequent hardware-back presses stay inside the app
      // until the user reaches Home root.
      try {
        window.history.pushState({levisRookSentinel: true}, '', window.location.href);
      } catch {
        // Ignore restricted history state updates in sandboxed contexts.
      }
    }
  };

  // Install a lightweight single history guard if none is present yet, preserving URL params.
  try {
    const currentState = window.history.state as {levisRookSentinel?: boolean} | null;
    if (!currentState?.levisRookSentinel) {
      window.history.pushState({levisRookSentinel: true}, '', window.location.href);
    }
  } catch {
    // Ignore history API restrictions in embedded frames.
  }

  window.addEventListener('levis-rook:hardware-back', handleCustomBack);
  window.addEventListener('popstate', handlePopState);

  return () => {
    latestHandler = () => false;
    if (window.__LEVIS_ROOK_BACK__ === invoke) {
      delete window.__LEVIS_ROOK_BACK__;
    }
    window.removeEventListener('levis-rook:hardware-back', handleCustomBack);
    window.removeEventListener('popstate', handlePopState);
  };
}
