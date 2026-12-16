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
  return { transaction, request };
}
