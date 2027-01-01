import { normalizeStudyCollection, type StudyCollection } from '../core/studies';

export const STUDIES_DB_NAME = 'levis-castle-studies';
const STUDIES_DB_VERSION = 1;
const STORE_STUDIES = 'studies';
const LS_STUDIES_FALLBACK_KEY = 'levis-castle-studies-fallback-v1';

function openStudiesDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(STUDIES_DB_NAME, STUDIES_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_STUDIES)) {
        const store = db.createObjectStore(STORE_STUDIES, { keyPath: 'id' });
        store.createIndex('updatedAt', 'updatedAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open studies database'));
  });
}

function readLocalFallback(): StudyCollection[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(LS_STUDIES_FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeStudyCollection)
      .filter((s): s is StudyCollection => s !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    console.warn('[studiesCatalogDb] localStorage fallback read failed:', err);
    return [];
  }
}

function writeLocalFallback(studies: StudyCollection[]): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LS_STUDIES_FALLBACK_KEY, JSON.stringify(studies));
    }
  } catch (err) {
    console.warn('[studiesCatalogDb] localStorage fallback write failed:', err);
  }
}

export async function loadStudiesFromDb(): Promise<StudyCollection[]> {
  try {
    const db = await openStudiesDb();
    const raw = await new Promise<unknown[]>((resolve, reject) => {
      const tx = db.transaction(STORE_STUDIES, 'readonly');
      const req = tx.objectStore(STORE_STUDIES).getAll();
      req.onsuccess = () => resolve((req.result as unknown[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Failed to read studies from IndexedDB'));
      tx.oncomplete = () => db.close();
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('Studies read transaction aborted'));
      };
    });
    return raw
      .map(normalizeStudyCollection)
      .filter((s): s is StudyCollection => s !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    console.warn('[studiesCatalogDb] Falling back to localStorage read:', err);
    return readLocalFallback();
  }
}

export async function replaceAllStudiesInDb(studies: StudyCollection[]): Promise<void> {
  try {
    const db = await openStudiesDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_STUDIES, 'readwrite');
      const store = tx.objectStore(STORE_STUDIES);
      store.clear();
      for (const s of studies) {
        store.put(s);
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error ?? new Error('Failed to save studies to IndexedDB'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('Studies write transaction aborted'));
      };
    });
    // Keep fallback clean if IndexedDB succeeds so localStorage stays lightweight
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LS_STUDIES_FALLBACK_KEY);
      }
    } catch {
      // Ignore cleanup failures in restricted contexts
    }
  } catch (err) {
    console.warn('[studiesCatalogDb] Falling back to localStorage write:', err);
    writeLocalFallback(studies);
  }
}

export async function clearStudiesDb(): Promise<void> {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LS_STUDIES_FALLBACK_KEY);
    }
  } catch {
    // Ignore
  }
  try {
    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(STUDIES_DB_NAME);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    }
  } catch (err) {
    console.warn('[studiesCatalogDb] Failed clearing studies IndexedDB:', err);
  }
}
