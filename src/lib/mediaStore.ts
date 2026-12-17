/**
 * Browser-local media persistence helper.
 * - Images (covers, avatars, banners, galleries) are resized and saved as
 *   compact `data:image/...` URLs (in both memory cache and IndexedDB, and
 *   safe to cache in localStorage with automatic fallback) so they never break
 *   as ephemeral `blob:` URLs inside sandboxed iframes or across reloads.
 * - Audio and video files are stored in IndexedDB as raw `ArrayBuffer` + MIME
 *   type (avoiding drag-and-drop `File` clone/read errors) and served via
 *   session object URLs.
 */

const DB_NAME = 'aetherwave_media_db';
const DB_VERSION = 1;
const STORE_NAME = 'blobs';

type StoredMediaEntry =
  | Blob
  | { kind: 'dataUrl'; data: string }
  | { kind: 'binary'; buffer: ArrayBuffer; type: string };

const memoryCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase> | null = null;
let webpSupported: boolean | null = null;

function supportsWebP(): boolean {
  if (webpSupported !== null) return webpSupported;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    webpSupported = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    webpSupported = false;
  }
  return webpSupported;
}

function inferImageMime(file: Blob): string {
  if (file.type && file.type.startsWith('image/')) return file.type;
  const name = 'name' in file && typeof (file as File).name === 'string' ? (file as File).name : '';
  const ext = name.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'gif':
      return 'image/gif';
    case 'avif':
      return 'image/avif';
    case 'svg':
      return 'image/svg+xml';
    case 'bmp':
      return 'image/bmp';
    default:
      return 'image/jpeg';
  }
}

function readBlobAsDataUrl(blob: Blob, forcedMime?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to read file as data URL'));
        return;
      }
      if (forcedMime && !reader.result.startsWith(`data:${forcedMime}`)) {
        const commaIdx = reader.result.indexOf(',');
        if (commaIdx !== -1) {
          resolve(`data:${forcedMime};base64${reader.result.slice(commaIdx)}`);
          return;
        }
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'));
    reader.readAsDataURL(blob);
  });
}

const IDB_TIMEOUT_MS = 4000;

function raceTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);
    promise.then(
      (val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      }
    );
  });
}

function openMediaDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        dbPromise = null;
        reject(new Error('IndexedDB open timed out'));
      }
    }, IDB_TIMEOUT_MS);

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve(request.result);
      }
    };
    request.onblocked = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        dbPromise = null;
        reject(new Error('IndexedDB open blocked'));
      }
    };
    request.onerror = () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        dbPromise = null;
        reject(request.error || new Error('Failed to open media DB'));
      }
    };
  });
  return dbPromise;
}

async function putEntry(id: string, entry: StoredMediaEntry): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => done(), IDB_TIMEOUT_MS);
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry, id);
      tx.oncomplete = () => done();
      tx.onabort = () => done(tx.error || new Error('IndexedDB transaction aborted'));
      tx.onerror = () => done(tx.error || new Error('IndexedDB write failed'));
    });
  } catch {
    // Keep active-session cache (and localStorage fallback for images) if IDB is blocked or full
  }
}

export function createMediaId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Converts an image File/Blob into a resized, persistent `data:image/...` URL.
 * Preserves GIF animations and SVG vectors without rasterizing.
 */
export async function fileToImageDataUrl(
  file: Blob,
  maxDimension = 900,
  quality = 0.84
): Promise<string> {
  const mime = inferImageMime(file);
  const rawDataUrl = await readBlobAsDataUrl(file, mime);

  if (mime === 'image/gif' || mime === 'image/svg+xml') {
    return rawDataUrl;
  }

  return new Promise<string>((resolve) => {
    let settled = false;
    const finish = (val: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(rawDataUrl), 8000);
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          finish(rawDataUrl);
          return;
        }

        const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(rawDataUrl);
          return;
        }

        const outputMime = supportsWebP()
          ? 'image/webp'
          : mime === 'image/png'
          ? 'image/png'
          : 'image/jpeg';

        if (outputMime === 'image/jpeg') {
          ctx.fillStyle = '#0a0a0a';
          ctx.fillRect(0, 0, targetW, targetH);
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressed = canvas.toDataURL(outputMime, quality);
        if (compressed && compressed.startsWith('data:image/')) {
          finish(compressed);
        } else {
          finish(rawDataUrl);
        }
      } catch {
        finish(rawDataUrl);
      }
    };
    img.onerror = () => finish(rawDataUrl);
    img.src = rawDataUrl;
  });
}

/**
 * Resizes and saves an image as a persistent `data:image/...` URL.
 * Always returns a `data:image/...` string (never a `blob:` URL).
 */
export async function saveImageMedia(
  id: string,
  file: Blob,
  maxDimension = 900,
  quality = 0.84
): Promise<string> {
  const dataUrl = await fileToImageDataUrl(file, maxDimension, quality);
  memoryCache.set(id, dataUrl);
  await putEntry(id, { kind: 'dataUrl', data: dataUrl });
  return dataUrl;
}

/**
 * Saves an audio or video Blob in IndexedDB as an ArrayBuffer + MIME type
 * and returns a cached session object URL.
 */
export async function saveMediaBlob(id: string, blob: Blob): Promise<string> {
  const existing = memoryCache.get(id);
  const url = existing || URL.createObjectURL(blob);
  memoryCache.set(id, url);

  // Persist to IndexedDB with a bounded wait so large files never block cloud publishing
  const persistPromise = (async () => {
    try {
      const buffer = await blob.arrayBuffer();
      await putEntry(id, { kind: 'binary', buffer, type: blob.type || '' });
    } catch {
      await putEntry(id, blob);
    }
  })();

  await raceTimeout(persistPromise, 2500, undefined);
  return url;
}

/**
 * Retrieves a persisted media URL by ID.
 * Supports new `{ kind: 'dataUrl' }` / `{ kind: 'binary' }` records and legacy raw `Blob` entries.
 */
export async function getMediaBlobUrl(id?: string): Promise<string> {
  if (!id) return '';
  const cached = memoryCache.get(id);
  if (cached) return cached;

  try {
    const db = await openMediaDb();
    const entry = await raceTimeout(
      new Promise<StoredMediaEntry | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result as StoredMediaEntry | undefined);
        tx.onabort = () => reject(tx.error || new Error('IndexedDB read aborted'));
        req.onerror = () => reject(req.error);
      }),
      IDB_TIMEOUT_MS,
      undefined
    );
    if (!entry) return '';

    if (typeof entry === 'object' && 'kind' in entry) {
      if (entry.kind === 'dataUrl' && typeof entry.data === 'string') {
        memoryCache.set(id, entry.data);
        return entry.data;
      }
      if (entry.kind === 'binary' && entry.buffer) {
        const reconstructed = new Blob([entry.buffer], { type: entry.type || '' });
        if (reconstructed.type.startsWith('image/')) {
          const dataUrl = await readBlobAsDataUrl(reconstructed, reconstructed.type);
          memoryCache.set(id, dataUrl);
          return dataUrl;
        }
        const url = URL.createObjectURL(reconstructed);
        memoryCache.set(id, url);
        return url;
      }
      return '';
    }

    // Legacy raw Blob entry
    if (entry instanceof Blob) {
      if (entry.type.startsWith('image/')) {
        const dataUrl = await readBlobAsDataUrl(entry, entry.type);
        memoryCache.set(id, dataUrl);
        return dataUrl;
      }
      const url = URL.createObjectURL(entry);
      memoryCache.set(id, url);
      return url;
    }

    return '';
  } catch {
    return '';
  }
}

export const getMediaUrl = getMediaBlobUrl;

export async function deleteMediaBlob(id?: string): Promise<void> {
  if (!id) return;
  const cached = memoryCache.get(id);
  if (cached) {
    if (cached.startsWith('blob:')) {
      URL.revokeObjectURL(cached);
    }
    memoryCache.delete(id);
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
