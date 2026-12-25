import { draftDatabase } from './draftDatabase';

type Cover = { id: string; at: number; thumbnail?: (signal?: AbortSignal) => Promise<string | null> };
type Entry = {
  key: string; cover: Cover; url: string | null; work?: Promise<void>; finish?: () => void;
  priority: number; failures: number; retryAt: number; controller?: AbortController;
};
const keyOf = (cover: Cover) => JSON.stringify([cover.id, cover.at, Boolean(cover.thumbnail)]);
const release = (url: string | null) => { if (url?.startsWith('blob:')) URL.revokeObjectURL(url); };
const disk = draftDatabase('abai-project-covers-v2', ['covers']);
const diskLimit = 400;   // 一張封面小圖約二十幾 KB；專案沒有上限後放寬，重開 App 不用再從大照片縮一次
const retryDelays = [350, 1200, 3000];

function persist(key: string, blob: Blob) {
  // Store only derived covers, never an original asset or a failed entry.
  if (!blob.size || blob.size > 768 * 1024) return;
  void disk.transaction('covers', 'readwrite', t => {
    const store = t.objectStore('covers');
    store.put({ blob, at: Date.now() }, key);
    const count = store.count();
    count.onsuccess = () => {
      if (count.result <= diskLimit) return;   // 沒超過就不用整份翻一遍
      const index = store.openCursor();
      const keys: { key: IDBValidKey; at: number }[] = [];
      index.onsuccess = () => {
        const cursor = index.result;
        if (cursor) { keys.push({ key: cursor.key, at: cursor.value.at }); cursor.continue(); }
        else for (const old of keys.sort((a,b) => b.at-a.at).slice(diskLimit)) store.delete(old.key);
      };
    };
    return () => true;
  }).catch(() => {});
}

function canDisplay(url: string, signal: AbortSignal) {
  return new Promise<boolean>(resolve => {
    if (signal.aborted) { resolve(false); return; }
    const img = new Image();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.onload = img.onerror = null;
      signal.removeEventListener('abort', cancel);
      if (!ok) img.removeAttribute('src');
      resolve(ok);
    };
    const cancel = () => finish(false);
    const timer = window.setTimeout(() => finish(img.complete && img.naturalWidth > 0), 1800);
    signal.addEventListener('abort', cancel, { once: true });
    img.onload = () => finish(img.naturalWidth > 0);
    img.onerror = cancel;
    img.src = url;
    // Some WKWebView versions reject decode() although the load event succeeds.
    if (img.decode) void img.decode().then(() => finish(img.naturalWidth > 0), () => {});
  });
}

export function makeProjectCoverCache() {
  const items = new Map<string, Entry>();
  const queue = new Set<Entry>();
  let active = 0, scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    window.setTimeout(() => {
      scheduled = false;
      while (active < 2 && queue.size) {
        const entry = [...queue].sort((a,b) => b.priority-a.priority)[0];
        queue.delete(entry);
        ++active;
        void run(entry).finally(() => { --active; schedule(); });
      }
    }, 0);
  }
  async function run(entry: Entry) {
    const controller = new AbortController();
    entry.controller = controller;
    const signal = controller.signal;
    const timeout = window.setTimeout(() => controller.abort(), 5500);
    let url: string | null = null;
    try {
      const fetchCover = async () => {
        const saved = await disk.request<{ blob: Blob; at: number }>('covers', 'readonly', s => s.get(entry.key));
        if (signal.aborted) return;
        if (saved?.blob instanceof Blob && saved.blob.size) {
          const candidate = URL.createObjectURL(saved.blob);
          if (await canDisplay(candidate, signal) && !signal.aborted) { url = candidate; return; }
          release(candidate);
          void disk.request('covers', 'readwrite', s => s.delete(entry.key));
        }
        if (signal.aborted) return;
        const candidate = await entry.cover.thumbnail?.(signal);
        if (!candidate) return;
        if (signal.aborted || !await canDisplay(candidate, signal) || signal.aborted) { release(candidate); return; }
        url = candidate;
        if (candidate.startsWith('blob:')) {
          void fetch(candidate, { signal }).then(r => r.blob()).then(blob => {
            if (items.get(entry.key) === entry && entry.url === candidate) persist(entry.key, blob);
          }).catch(() => {});
        }
      };
      let onAbort: () => void = () => {};
      try {
        await Promise.race([fetchCover(), new Promise<void>(resolve => {
          onAbort = () => resolve();
          signal.addEventListener('abort', onAbort, { once: true });
        })]);
      } finally { signal.removeEventListener('abort', onAbort); }
      if (items.get(entry.key) === entry && !signal.aborted && url) {
        entry.url = url;
        url = null; // Ownership transferred to the cache.
        entry.failures = 0;
      }
    } catch { /* Let visible cards retry without blocking other covers. */ }
    finally {
      clearTimeout(timeout);
      release(url);
      if (!entry.url) entry.retryAt = Date.now() + (retryDelays[entry.failures++] ?? Infinity);
      entry.finish?.();
      entry.finish = undefined;
      entry.work = undefined;
      entry.controller = undefined;
    }
  }
  function dropDisplayedUrl(entry: Entry) {
    const url = entry.url;
    entry.url = null;
    // A just-copied project may still use the source card's decoded blob URL.
    if (url && ![...items.values()].some(other => other.url === url)) release(url);
  }
  function remove(entry: Entry) {
    items.delete(entry.key);
    queue.delete(entry);
    entry.controller?.abort();
    entry.finish?.();
    dropDisplayedUrl(entry);
  }
  function load(cover: Cover, priority = 0): Promise<void> | undefined {
    if (!cover.thumbnail) return;
    const key = keyOf(cover);
    let entry = items.get(key);
    if (!entry) {
      entry = { key, cover, priority, url: null, failures: 0, retryAt: 0 };
      items.set(key, entry);
    }
    entry.cover = cover;
    entry.priority = Math.max(entry.priority, priority);
    if (entry.url || entry.retryAt > Date.now()) return;
    if (entry.work) return entry.work;
    const work = entry.work = new Promise<void>(resolve => { entry!.finish = resolve; });
    queue.add(entry);
    schedule();
    return work;
  }
  return {
    load, keyOf,
    shareDecodedCover(source: Cover, copy: Pick<Cover, 'id' | 'at'>) {
      const url = items.get(keyOf(source))?.url;
      if (!url || !source.thumbnail) return;
      const cover = { ...source, ...copy };
      const key = keyOf(cover);
      if (!items.has(key)) items.set(key, { key, cover, url, priority: 10, failures: 0, retryAt: 0 });
    },
    url(cover: Cover) { return items.get(keyOf(cover))?.url ?? null; },
    retryDelay(cover: Cover) {
      const retryAt = items.get(keyOf(cover))?.retryAt ?? 0;
      return Number.isFinite(retryAt) ? Math.max(0, retryAt-Date.now()) : Infinity;
    },
    invalidate(cover: Cover, url: string) {
      const key = keyOf(cover), entry = items.get(key);
      if (entry?.url !== url) return;
      dropDisplayedUrl(entry);
      entry.retryAt = Date.now() + (retryDelays[entry.failures++] ?? Infinity);
      void disk.request('covers', 'readwrite', s => s.delete(key));
    },
    prune(covers: readonly Cover[]) {
      const keep = new Set(covers.map(keyOf));
      for (const entry of items.values()) if (!keep.has(entry.key)) remove(entry);
    },
    clear() { for (const entry of items.values()) remove(entry); },
  };
}
export type ProjectCoverCache = ReturnType<typeof makeProjectCoverCache>;
