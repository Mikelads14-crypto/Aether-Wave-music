/**
 * Browser-local IndexedDB media store.
 * Persists user-dropped audio files, cover art, artist avatars,
 * release/artist gallery images, and short Wave videos across page reloads.
 */

const DB_NAME = 'aetherwave_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

const objectUrlCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;

function openMediaDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open media DB'));
  });
  return dbPromise;
}

export function createMediaId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function saveMediaBlob(id: string, blob: Blob): Promise<string> {
  const existing = objectUrlCache.get(id);
  const url = existing || URL.createObjectURL(blob);
  objectUrlCache.set(id, url);

  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Keep in-memory object URL for active session if IndexedDB is blocked
  }

  return url;
}

export async function getMediaBlobUrl(id?: string): Promise<string> {
  if (!id) return '';
  const cached = objectUrlCache.get(id);
  if (cached) return cached;

  try {
    const db = await openMediaDb();
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as Blob | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!blob) return '';
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(id, url);
    return url;
  } catch {
    return '';
  }
}

export async function deleteMediaBlob(id?: string): Promise<void> {
  if (!id) return;
  const cached = objectUrlCache.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(id);
  }
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup error
  }
}
