/* 拍照的後製排隊（原生相機）。這個檔案只有流程，不碰原生、不碰畫面（接線在 utils/cameraShots），所以電腦上就測得到。
 *
 * 以前：按快門 → 拍 → 沖洗 → 套濾鏡 → 印日期 → 存檔，全部做完快門才放開（約 2～3 秒），這段時間再按都沒反應；
 * 剛拍完就離開相機頁、切到別的 App，那張照片還會不見。
 * 現在（頂尖相機 App 的做法）：照片檔一落地就先保管在手機裡（原生的「待沖洗」資料夾，App 被關掉也還在），快門馬上可以再按；
 * 沖洗、套濾鏡在這裡一張一張排隊做（同時只做一張，記憶體尖峰跟以前一樣），做好才收進相機相簿、存進手機相簿，最後刪掉待沖洗的檔案。
 *   ‧ 每一步的參數、順序跟以前一模一樣，成品不變
 *   ‧ App 在背景時圖形處理器不能用：停下來，回到前景把那一張重做
 *   ‧ 做到一半 App 被關掉：下次進相機接著做。同一張三次都沒做完，就直接收原本那張（不沖、不套濾鏡）：
 *     照片一定在，也不會變成「一進相機就當掉」
 *   ‧ 手機空間不夠：照片留著，下次再做 */
import type { PendingShot, RawLook } from './nativeCamera';

/** 這一張要怎麼沖：按快門當下的設定，跟照片檔一起存在手機上（App 被關掉，下次照樣沖得一樣） */
export interface ShotPlan {
  /** 濾鏡、比例、特效、小框倍率、日期 */
  look: RawLook;
  kelvin?: number;
  /** 底片模式（RAW）：拍的時候少曝光了幾格，成品沖回這麼多格 */
  develop?: number;
  protectEV: number;
  /** 小框構圖：請鏡頭直接變焦到這個倍率去拍 */
  optical?: number;
  /** 保留原始圖片：原始那張也存進手機相簿 */
  keepOriginal: boolean;
  /** 濾鏡名稱（大圖右上的標籤） */
  label?: string;
}
/** 做好的一張（檔案都已經在相機相簿資料夾裡） */
export interface FinishedShot {
  id: string;
  path: string;
  /** 有日期時：沒印日期的同一張（編輯用這張，存檔時再印） */
  clean?: { path: string; date: string };
  raw?: { path: string; protectEV: number; look: RawLook };
  /** 要另外存進手機相簿的原始那張 */
  original?: string;
  /** 存完手機相簿就可以刪的中途檔 */
  temp?: string[];
  thumb?: string;
  label?: string;
}
export interface ShotTools {
  develop(o: { path: string; rawPath?: string }): Promise<{ path: string }>;
  render(o: Record<string, unknown>): Promise<{ path: string; previewPath?: string }>;
  persist(o: { path: string }): Promise<{ path: string }>;
  remove(o: { path: string }): Promise<void>;
  /** 相機相簿資料夾裡的這個檔還在不在 */
  exists(path: string): Promise<boolean>;
  pendingShots(): Promise<{ shots: PendingShot[] }>;
  shotDone(o: { id: string }): Promise<void>;
}

/** 一張照片的後製。plain＝不沖、不套，直接收原本那張（試了好幾次都沒做完時的退路） */
export async function developShot(s: PendingShot, plan: ShotPlan, t: ShotTools, thumbEdge: number, plain = false): Promise<FinishedShot> {
  /* 中途失敗要收掉的檔案（待沖洗的原始檔不在裡面，那個一定留著） */
  const made: string[] = [];
  const keep = async (path: string) => { const p = (await t.persist({ path })).path; made.push(p); return p; };
  const { look, protectEV } = plan;
  const raw = s.keepRaw ? s.rawPath : undefined;
  /* 小框：鏡頭已經真的變焦過去拍（清楚），裁切只補變不到的部分 */
  const zoom = plan.optical && s.zoomApplied ? Math.max(1, plan.optical / s.zoomApplied) : look.zoom;
  try {
    if (plain) {
      const path = await keep(s.path);
      return { id: s.id, path, ...(raw ? { raw: { path: await keep(raw), protectEV, look: { ...look, zoom } } } : {}) };
    }
    const base = (await t.develop({ path: s.path, rawPath: s.rawPath })).path;
    if (base !== s.path) made.push(base);
    const how = { gps: s.location || undefined, format: 'jpeg', quality: 0.95, foregroundOnly: true };
    let out = await t.render({
      path: base, lut: look.lut || undefined, amount: look.amount, aspect: look.aspect, zoom, fx: look.fx, kelvin: plan.kelvin,
      develop: plan.develop || undefined, ...how, preview: look.date ? 0 : thumbEdge,
    });
    made.push(out.path);
    /* 日期：先留一張沒印的（之後編輯都改這張，日期不會被調色、濾鏡影響），再從它印出成品 */
    let clean: string | undefined;
    if (look.date) {
      clean = out.path;
      out = await t.render({ path: clean, date: look.date, ...how, preview: thumbEdge });
      made.push(out.path);
    }
    const thumb = out.previewPath;
    if (thumb) made.push(thumb);
    /* 拍了 RAW：還沒套濾鏡的那張也留著，編輯 RAW 時讓預設成像對齊它（進編輯不會變樣） */
    const match = raw ? await keep(base) : undefined;
    const path = await keep(out.path);
    const cleanPath = clean ? await keep(clean) : undefined;
    const rawPath = raw ? await keep(raw) : undefined;
    const original = plan.keepOriginal ? rawPath ?? base : undefined;
    return {
      id: s.id, path, thumb, label: plan.label, original,
      ...(cleanPath && look.date ? { clean: { path: cleanPath, date: look.date } } : {}),
      ...(rawPath ? { raw: { path: rawPath, protectEV, look: { ...look, zoom, match } } } : {}),
      ...(!raw && base !== s.path ? { temp: [base] } : {}),
    };
  } catch (e) {
    for (const p of new Set(made)) t.remove({ path: p }).catch(() => {});
    throw e;
  }
}

/** 每一張的記事（存在手機上）：開始做過幾次、做好了哪些檔、哪些已經存進手機相簿 */
export interface ShotNote { tries: number; done?: FinishedShot; saved?: string[] }
export interface ShotLineDeps {
  tools(): Promise<ShotTools | null>;
  notes: { read(): Record<string, ShotNote>; write(n: Record<string, ShotNote>): void };
  /** 等到可以用圖形處理器（App 在前景、記憶體夠） */
  ready(): Promise<void>;
  /** 收進相機相簿（同步存好），回傳照片的網址。已經在裡面就不會再加一張 */
  add(f: FinishedShot): string;
  /** 小縮圖先解碼好，換上去才不會空一格 */
  preload(path: string): Promise<void>;
  /** 存進手機相簿 */
  album(path: string, id: string): Promise<void>;
  /** plain＝沒套到濾鏡、full＝手機空間不夠、album＝沒存進手機相簿 */
  tell(what: 'plain' | 'full' | 'album'): void;
  log(line: string): void;
  thumbEdge: number;
}
/** 還沒收進相機相簿的一張。quick＝按快門那一刻觀景窗的樣子：左下角先放這張小圖，不用等沖洗；shot＝照片檔落地了 */
export interface ShotItem { id: string; quick?: string; shot?: PendingShot }
export interface ShotLineState {
  /** 正在拍的＋排隊的，舊的在前 */
  items: readonly ShotItem[];
  /** 排太多了：先不要再拍 */
  full: boolean;
  /** 最近做好的那張（id＝哪一張、url＝照片的網址） */
  last: { id: string; url: string };
}
const MAX_TRIES = 3;
/** 最多排幾張：RAW 一張約 30MB，再多就是在拿手機空間和溫度冒險 */
export const MAX_WAITING = 10;

export function createShotLine(d: ShotLineDeps) {
  let state: ShotLineState = { items: [], full: false, last: { id: '', url: '' } };
  const listeners = new Set<() => void>();
  const finished = new Set<string>();
  let running = false, held = false, stuck = false;
  /** 正在做的那張：App 切到背景時這次不算（系統把 App 收掉不是照片的問題） */
  let doing: { id: string; tries: number; counted: boolean } | null = null;
  const change = (next: Partial<ShotLineState>) => {
    const s = { ...state, ...next };
    state = { ...s, full: s.items.length >= MAX_WAITING };
    listeners.forEach(cb => cb());
  };
  const out = (id: string) => state.items.filter(i => i.id !== id);
  const edit = (id: string, patch: Partial<ShotItem>) => {
    if (state.items.some(i => i.id === id)) change({ items: state.items.map(i => (i.id === id ? { ...i, ...patch } : i)) });
  };
  const note = (id: string, patch: Partial<ShotNote> | null) => {
    const all = { ...d.notes.read() };
    if (patch) all[id] = { ...(all[id] ?? { tries: 0 }), ...patch }; else delete all[id];
    d.notes.write(all);
  };
  const count = (on: boolean) => { if (doing && doing.counted !== on) { doing.counted = on; note(doing.id, { tries: doing.tries + (on ? 1 : 0) }); } };

  /** 做一張。回傳 false＝先停下來（空間不夠），照片留著 */
  const one = async (s: PendingShot, t: ShotTools): Promise<boolean> => {
    let done = d.notes.read()[s.id]?.done;
    if (done) {
      /* 上次檔案都做好了，還沒存進手機相簿 App 就被關掉：接著存就好，不重做。
         照片不在了＝使用者已經把它刪掉，那就什麼都不用做 */
      const there = await t.exists(done.path).catch(() => true);
      if (there) d.add(done);
      change({ items: out(s.id) });
      if (!there) done = { ...done, path: '', original: undefined };
    }
    while (!done) {
      const tries = d.notes.read()[s.id]?.tries ?? 0, plain = tries >= MAX_TRIES;
      if (!plain) await d.ready();
      doing = { id: s.id, tries, counted: false }; count(true);
      const t0 = Date.now();
      try {
        let plan: ShotPlan | null = null;
        try { plan = JSON.parse(s.plan || 'null'); } catch { /* 讀不出來就當作沒有設定 */ }
        const f = await developShot(s, plan ?? { look: { lut: '', amount: 1, aspect: 0, zoom: 1 }, protectEV: 0, keepOriginal: false }, t, d.thumbEdge, plain || !plan);
        if (f.thumb) await d.preload(f.thumb);
        note(s.id, { done: f });
        done = f;   // 檔案都收好了：下面就算出錯也不重做（重做會變成兩張）
        let url = '';
        try { url = d.add(f); } catch (e: any) { d.log(`拍照後製：放進相機相簿出錯（${String(e?.message ?? e).slice(0, 80)}）`); }
        change({ items: out(s.id), last: { id: s.id, url } });
        d.log(`拍照後製：${Date.now() - t0}ms${plain ? '（沒沖洗，直接收原本那張）' : ''}，還有 ${state.items.length} 張`);
        if (plain) d.tell('plain');
      } catch (e: any) {
        const code = String(e?.code ?? '');
        if (code === 'background') { count(false); continue; }   // 回到前景再做，不算一次
        if (code === 'gone') { note(s.id, null); change({ items: out(s.id) }); finished.add(s.id); return true; }
        if (code === 'disk_full' || plain) { count(false); d.log(`拍照後製：先停下來（${String(e?.message ?? e).slice(0, 80)}）`); d.tell('full'); return false; }
        d.log(`拍照後製：第 ${tries + 1} 次沒做完（${String(e?.message ?? e).slice(0, 80)}）`);
      } finally { doing = null; }
    }
    /* 存進手機相簿：原始的先、成品後。存不進去也不會一直重試（照片在相機相簿裡，隨時可以再存） */
    const saved = [...(d.notes.read()[s.id]?.saved ?? [])];
    let missed = false;
    for (const [what, path] of [['original', done.original], ['main', done.path]] as const) {
      if (!path || saved.includes(what)) continue;
      let ok = false;
      for (let i = 0; i < 2 && !ok; i++) { try { await d.album(path, s.id); ok = true; } catch { /* 再試一次 */ } }
      if (!ok) missed = true;
      saved.push(what); note(s.id, { saved });
    }
    if (missed) d.tell('album');
    for (const p of done.temp ?? []) t.remove({ path: p }).catch(() => {});
    await t.shotDone({ id: s.id }).catch(() => {});
    finished.add(s.id);
    note(s.id, null);
    return true;
  };

  let current = '';
  const work = async () => {
    if (running) return;
    running = true;
    try {
      while (!held && !stuck) {
        const next = state.items[0]?.shot;   // 嚴格照拍的順序：前一張還在曝光就等它
        const t = next && await d.tools();
        if (!next || !t) break;
        current = next.id;
        if (!await one(next, t)) stuck = true;
      }
    } finally { current = ''; running = false; }
  };

  return {
    subscribe: (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    state: () => state,
    /** 按下快門：先佔一個位子 */
    expect(id: string) { change({ items: [...state.items, { id }] }); },
    quick(id: string, url: string) { edit(id, { quick: url }); },
    /** 照片檔落地了：排進去做 */
    landed(id: string, shot: PendingShot) {
      if (state.items.some(i => i.id === id)) edit(id, { shot }); else change({ items: [...state.items, { id, shot }] });
      void work();
    },
    /** 這一張沒拍成 */
    lost(id: string) { change({ items: out(id) }); void work(); },
    /** 還沒做完的接著做（進相機、回到前景時叫） */
    async resume() {
      stuck = false;
      const t = await d.tools();
      if (!t) return;
      const { shots } = await t.pendingShots();
      const known = new Set([...state.items.map(i => i.id), current, ...finished]);
      const more = shots.filter(s => !known.has(s.id));
      /* 檔案已經刪了、記事還留著的（做完那一刻 App 剛好被關掉）：清掉 */
      const alive = new Set([...shots.map(s => s.id), ...known]);
      const notes = d.notes.read(), old = Object.keys(notes).filter(id => !alive.has(id));
      if (old.length) d.notes.write(Object.fromEntries(Object.entries(notes).filter(([id]) => !old.includes(id))));
      if (more.length) change({ items: [...more.map(shot => ({ id: shot.id, shot })), ...state.items] });   // 上次的一定比這次拍的舊
      void work();
    },
    /** 編輯照片的時候先不做（兩邊同時吃記憶體，容易被系統關掉）；做到一半的那張會做完 */
    hold(on: boolean) { held = on; if (!on) void work(); },
    /** App 進背景、回前景 */
    background(on: boolean) { count(!on); },
    busy: () => running,
  };
}
