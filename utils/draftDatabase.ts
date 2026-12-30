type StoredPhoto = Blob | string | { bytes: ArrayBuffer; type: string };

export function decodePhoto(value: unknown): Blob | string | null | undefined {
  if (value === undefined || value === null) return value as null | undefined;
  if (value instanceof Blob || typeof value === 'string') return value;
  if (typeof value === 'object' && 'bytes' in value && value.bytes instanceof ArrayBuffer &&
      'type' in value && typeof value.type === 'string') return new Blob([value.bytes], { type: value.type });
  return null;
}

/** 只快取可用的連線。WebKit 回收連線、別的分頁升級或開啟失敗後，下次操作重開。 */
export function draftDatabase(name: string, stores: string[]) {
  let pending: Promise<IDBDatabase | null> | undefined;
  function open(version?: number): Promise<IDBDatabase | null> {
    return new Promise(resolve => {
      let blocked = false;
      const request = indexedDB.open(name, version);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of stores) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store);
      };
      request.onerror = () => resolve(null);
      request.onblocked = () => { blocked = true; resolve(null); };
      request.onsuccess = () => {
        if (blocked) { request.result.close(); return; }
        resolve(request.result);
      };
    });
  }
  async function connect() {
    const complete = (db: IDBDatabase) => stores.every(s => db.objectStoreNames.contains(s));
    let db = await open();
    // 舊版暖機可能建了空資料庫。保留原版本與資料，只補缺少的 store。
    if (db && !complete(db)) {
      const next = db.version + 1;
      db.close();
      db = await open(next);
    }
    if (db && !complete(db)) { db.close(); return null; }
    return db;
  }
  function connection() {
    if (!pending) {
      const current = connect().catch(() => null);
      pending = current;
      void current.then(db => {
        const reset = () => { if (pending === current) pending = undefined; };
        if (!db) return reset();
        db.onclose = reset;
        db.onversionchange = () => { db.close(); reset(); };
      });
    }
    return pending;
  }
  // 只在 complete 後讀結果。後一個 put 同步拋錯時必須撤銷前一個已排入的 put。
  async function transaction<T>(scope: string | string[], mode: IDBTransactionMode,
    start: (t: IDBTransaction) => () => T): Promise<T | null> {
    const db = await connection();
    if (!db) return null;
    return new Promise(resolve => {
      let t: IDBTransaction;
      try { t = db.transaction(scope, mode); }
      catch { db.close(); pending = undefined; resolve(null); return; }
      t.onabort = () => resolve(null);
      try {
        const result = start(t);
        t.oncomplete = () => resolve(result());
      } catch {
        try { t.abort(); } catch { /* 已停止 */ }
        resolve(null);
      }
    });
  }
  function request<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
    return transaction(store, mode, t => {
      const req = run(t.objectStore(store));
      return () => req.result;
    });
  }
  // iPhone Safari 有時連 1 byte 的 Blob 都無法存入 IndexedDB。只在這種錯誤下
  // 以原始位元組重試整筆交易，保留 MIME。配額不足與其他寫入錯誤照常回報。
  let requiresBytes = false;
  async function writeAsset(store: string, key: string, value: Blob | string | undefined,
    writeMeta?: (s: IDBObjectStore) => void): Promise<boolean> {
    let blobRejected = false;
    const commit = (data: StoredPhoto | undefined) => transaction(store, 'readwrite', t => {
      const s = t.objectStore(store);
      if (data !== undefined) {
        const put = s.put(data, key);
        if (data instanceof Blob) put.onerror = () => {
          blobRejected = put.error?.name === 'UnknownError' && /Blob\/File/.test(put.error.message);
        };
      }
      writeMeta?.(s);
      return () => true;
    });
    if (!(value instanceof Blob)) return !!await commit(value);
    if (!requiresBytes) {
      if (await commit(value)) return true;
      if (!blobRejected) return false;
    }
    const ok = await commit({ bytes: await value.arrayBuffer(), type: value.type });
    if (ok) requiresBytes = true;
    return !!ok;
  }
  async function readAsset(store: string, key: string) {
    return decodePhoto(await request<StoredPhoto>(store, 'readonly', s => s.get(key)));
  }
  return { transaction, request, writeAsset, readAsset };
}
