import {
  err,
  makeAppError,
  ok,
  type AuthPort,
  type FirebasePublicConfig,
  type SyncPort,
} from '../../packages/contracts/src/index.ts';

function readFirebasePublicConfig(): FirebasePublicConfig | null {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim() ?? '';
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ?? '';
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() ?? '';
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ?? '';
  const messagingSenderId = import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? '';
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim() ?? '';

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
  };
}

export interface FirebaseBundle {
  readonly configured: boolean;
  readonly auth: AuthPort;
  readonly sync: SyncPort;
}

const unconfiguredError = () =>
  err(
    makeAppError(
      'AUTH_UNCONFIGURED',
      'Cloud sync is not configured in this build. Set VITE_FIREBASE_* variables to enable Google Sign-In.',
      false,
    ),
  );

function createUnconfiguredBundle(): FirebaseBundle {
  return {
    configured: false,
    auth: {
      configured: false,
      currentUser: null,
      onAuthStateChanged(listener) {
        listener(null);
        return () => undefined;
      },
      async signInWithGoogle() {
        return unconfiguredError();
      },
      async reauthenticateWithGoogle() {
        return unconfiguredError();
      },
      async signOut() {
        return ok(undefined);
      },
      async deleteCurrentAccount() {
        return unconfiguredError();
      },
    },
    sync: {
      configured: false,
      async pushItem() {
        return unconfiguredError();
      },
      async pullWorkspace() {
        return unconfiguredError();
      },
      async deleteUserCloudData() {
        return unconfiguredError();
      },
    },
  };
}

let cachedPublicConfig: FirebasePublicConfig | null | undefined;
let cachedBundlePromise: Promise<FirebaseBundle> | null = null;
let cachedSyncBundle: FirebaseBundle | null = null;

export function isFirebaseConfigured(): boolean {
  if (cachedPublicConfig === undefined) {
    cachedPublicConfig = readFirebasePublicConfig();
  }
  return cachedPublicConfig !== null;
}

export function getUnconfiguredFirebaseBundle(): FirebaseBundle {
  return createUnconfiguredBundle();
}

/**
 * Lazily loads the Firebase Auth & Firestore SDK chunk only when VITE_FIREBASE_*
 * env vars are present or when the user opens Account / initiates sync.
 */
export async function loadFirebaseBundle(): Promise<FirebaseBundle> {
  if (cachedSyncBundle) {
    return cachedSyncBundle;
  }
  if (!isFirebaseConfigured() || !cachedPublicConfig) {
    cachedSyncBundle = createUnconfiguredBundle();
    return cachedSyncBundle;
  }
  if (!cachedBundlePromise) {
    const config = cachedPublicConfig;
    cachedBundlePromise = import('./firebaseRuntime.ts').then((mod) => {
      const runtime = mod.createFirebaseRuntimeBundle(config);
      cachedSyncBundle = runtime;
      return runtime;
    });
  }
  return cachedBundlePromise;
}
