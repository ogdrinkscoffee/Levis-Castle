declare global {
  interface Window {
    __LEVIS_CASTLE_BACK__?: () => boolean;
  }
}

export function registerBackNavigationBridge(onBack: () => boolean): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  let latestHandler = onBack;

  const invoke = (): boolean => {
    try {
      return latestHandler();
    } catch (err) {
      console.error('[navigationBridge] Back navigation handler threw:', err);
      return false;
    }
  };

  window.__LEVIS_CASTLE_BACK__ = invoke;

  const handleCustomBack = (event: Event) => {
    const consumed = invoke();
    if (consumed && event.cancelable) {
      event.preventDefault();
    }
  };

  const handlePopState = () => {
    const consumed = invoke();
    if (consumed) {
      try {
        window.history.pushState({ levisCastleSentinel: true }, '', window.location.href);
      } catch (err) {
        console.warn('[navigationBridge] History pushState restricted on popstate:', err);
      }
    }
  };

  try {
    const currentState = window.history.state as { levisCastleSentinel?: boolean } | null;
    if (!currentState?.levisCastleSentinel) {
      window.history.pushState({ levisCastleSentinel: true }, '', window.location.href);
    }
  } catch (err) {
    console.warn('[navigationBridge] History API unavailable:', err);
  }

  window.addEventListener('levis-castle:hardware-back', handleCustomBack);
  window.addEventListener('popstate', handlePopState);

  return () => {
    latestHandler = () => false;
    if (window.__LEVIS_CASTLE_BACK__ === invoke) {
      delete window.__LEVIS_CASTLE_BACK__;
    }
    window.removeEventListener('levis-castle:hardware-back', handleCustomBack);
    window.removeEventListener('popstate', handlePopState);
  };
}
