/* 網頁按鈕換成原生玻璃（ios/App/App/ABAIOverButtons.swift、ABAIGlassStrip.swift）：
   網頁那幾顆照常排版、照常接得到點擊，只是變透明；原生的貼在同一個位置、同樣大小。
   按下原生的＝替你按網頁那一顆（同一套處理、同一套震動），所以行為不可能跟以前不一樣。
   網頁那幾顆只要被別的東西蓋住（相簿、對話框、成品頁）、藏起來或不在了，原生的同一格收掉，不會殘留在別頁。
   原生做不出來（舊系統、量不出大小）就自動用回網頁按鈕。
   每一顆在網頁上寫：data-over-id、data-over-title（圖示直接拿那顆按鈕裡的）、data-over-on（'1'＝選中） */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { nativePlugin } from './nativeBridge';
import { isNative } from './isNative';

interface OverApi {
  over(o: { group: string; strip: boolean; hold?: boolean; center?: boolean; items?: unknown[]; box?: number[]; font?: number; select?: string; icons?: Record<string, unknown> }): Promise<{ ok: boolean; why?: string }>;
  hide(o: { group: string; animate?: boolean }): Promise<void>;
  addListener(ev: 'tap', cb: (d: { group: string; id: string }) => void): Promise<{ remove: () => void }>;
}
/** 網頁按鈕上的圖示（字型圖示）照原樣畫成圖交給原生：跟最初的圖示同一個字型、同樣粗細、同樣大小。
    只留看得見的筆畫，原生才能放在按鈕的正中間 */
const icons = new Map<string, { data: string; w: number; h: number }>();
export function iconOf(e: HTMLElement): { key: string; make: () => { data: string; w: number; h: number } | null } | null {
  const i = e.querySelector<HTMLElement>('.material-symbols-outlined'); if (!i) return null;
  const cs = getComputedStyle(i), size = parseFloat(cs.fontSize) || 20, name = (i.textContent || '').trim(), turn = i.classList.contains('rotate-90') ? 1 : 0, key = `${name}|${size}|${turn}`;
  return { key, make: () => {
    const got = icons.get(key); if (got) return got; const k = 6, n = Math.ceil(size * 1.5) * k, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true })!;
    g.translate(n / 2, n / 2); if (turn) g.rotate(Math.PI / 2); g.scale(k * size / 24, k * size / 24); g.font = `300 24px ${cs.fontFamily}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(name, 0, 0);
    const d = g.getImageData(0, 0, n, n).data; let l = n, r = -1, t = n, b = -1; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 100) { l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
    /* 字型還沒載入時會變成一長串字：先不要，等它好 */
    if (r < l || l === 0 || r === n - 1) { c.width = c.height = 0; return null; }
    const o = document.createElement('canvas'), pad = k; o.width = r - l + 1 + pad * 2; o.height = b - t + 1 + pad * 2; o.getContext('2d')!.drawImage(c, pad - l, pad - t); const out = { data: o.toDataURL('image/png').split(',')[1], w: o.width / k, h: o.height / k }; c.width = c.height = o.width = o.height = 0; icons.set(key, out); return out;
  } };
}
/** 相機的圖示會跟著手機轉正（styles.css 的 .cam-rot）：告訴原生要轉到幾度、花多久，由原生自己轉 */
const turnOf = (e: HTMLElement) => { const i = e.querySelector<HTMLElement>('.cam-rot'); if (!i) return {}; const cs = getComputedStyle(i); return { turn: parseFloat(cs.getPropertyValue('--cam-rot')) || 0, turnMs: parseFloat(cs.getPropertyValue('--cam-rot-ms')) || 460 }; };
const failed = new Set<string>();
export const overStat: Record<string, { shown: boolean; sends: number; taps: number; why: string; sel: string; /** 從掛上去算起（毫秒）：api＝外掛好了、made＝背後備好了、at＝叫它露出來 */ t?: Record<string, number> }> = {};

/** early：頁面還在進場、按鈕還被蓋著時就先在背後把玻璃條備好（看不見、按不到），輪到它出現時直接淡入，不用現做。
    root()：放按鈕的那一塊。strip＝整排是一條可以拖的玻璃（跟主頁底部同一個系統元件）；不是的話每顆各自一片玻璃 */
export function useNativeOver(group: string, strip: boolean, active: boolean, root: () => HTMLElement | null, early = false): boolean {
  const [bad, setBad] = useState(() => failed.has(group));
  const native = isNative() && !bad;
  const rootRef = useRef(root); rootRef.current = root;
  /* 每次網頁換畫面、還沒顯示出來之前先看一眼：按鈕已經不在這一頁了就馬上收，不等下一格（不然下一頁上面會殘留一兩格） */
  const gone = useRef<() => void>(() => {});
  useLayoutEffect(() => { gone.current(); });
  useLayoutEffect(() => {
    if (!native || !active) return;
    let dead = false, raf = 0, api: OverApi | null = null, sub: { remove: () => void } | null = null;
    let sent = '', prev = '', ids = '', shown = false, held = false, sel = '', off = 0, turn = 0, noArt = 0; const t0 = performance.now();
    const st: (typeof overStat)[string] = overStat[group] = { shown: false, sends: 0, taps: 0, why: '', sel: '', t: {} }; const mark = (k: string) => { st.t![k] ??= Math.round(performance.now() - t0); };
    const buttons = () => Array.from(rootRef.current()?.querySelectorAll<HTMLElement>('[data-over-id]') ?? []);
    const give = (why: string) => { st.why = why; st.shown = false; failed.add(group); void api?.hide({ group, animate: false }).catch(() => {}); if (!dead) setBad(true); };
    const seen = (e: HTMLElement) => { const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4) return false; const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!h && (e === h || e.contains(h)); };
    const hide = () => { if (!shown && !held) return; shown = held = false; st.shown = false; sent = prev = ''; turn++; void api!.hide({ group, animate: false }).catch(() => {}); };
    gone.current = () => { if ((shown || held) && !buttons().length) hide(); };
    const q = (v: number) => Math.round(v * 100) / 100;
    const tick = () => {
      if (dead) return; raf = requestAnimationFrame(tick); if (!api || document.visibilityState === 'hidden') return;
      const all = buttons(); if (!all.length) { hide(); return; }
      const see = all.every(seen), hold = !see; if (!see) { if (!early || !strip || shown) { hide(); return; } if (held || !all.every(e => e.offsetWidth > 3 && e.offsetHeight > 3)) return; }
      const items = all.map(e => { const r = e.getBoundingClientRect(), d = e.dataset, a = getComputedStyle(e).color.match(/[\d.]+/g)?.map(Number);
        return { id: d.overId!, x: q(r.left), y: q(r.top), w: q(r.width), h: q(r.height), icon: strip ? undefined : iconOf(e)?.key, ...(strip ? {} : turnOf(e)), title: d.overTitle, label: e.getAttribute('aria-label') ?? d.overTitle, ink: d.overOn === '1' ? 1 : a?.[3] ?? 1, ...(strip ? {} : { on: d.overOn === '1' }) }; });
      const now = strip ? all.find(e => e.dataset.overOn === '1')?.dataset.overId ?? '' : '';
      const key = JSON.stringify(items), first = !shown;
      if (first && key !== prev) { prev = key; return; }   // 進場動畫中：停穩了才放上去
      prev = key;
      /* 選到哪一顆：原生自己已經換好的不用再告訴它（連點時才不會彈回去）；網頁那邊換了（復原、還原草稿、這次按不動）才通知 */
      let tell: string | undefined; if (strip) { if (first) tell = now; else if (now !== sel) { if (!off) off = performance.now(); else if (performance.now() - off > 260) tell = now; } else off = 0; }
      if (key === sent && tell === undefined) return;
      const art: Record<string, unknown> = {}; if (!strip) for (const e of all) { const i = iconOf(e); if (!i) continue; const m = i.make(); if (!m) { if (++noArt > 180) give('圖示字型沒載入'); return; } art[i.key] = m; }   // 圖示字型還沒好：這一格先不放
      const nowIds = items.map(i => i.id).join(); ids = nowIds;
      sent = hold ? '' : key; if (tell !== undefined) { sel = tell; off = 0; } if (hold) held = true; else { shown = true; held = false; st.shown = true; mark('at'); } st.sends++; st.sel = sel; const mine = turn;
      const l = Math.min(...items.map(i => i.x)), t = Math.min(...items.map(i => i.y)), r = Math.max(...items.map(i => i.x + i.w)), b = Math.max(...items.map(i => i.y + i.h));
      void api.over({ group, strip, hold, center: !!rootRef.current()?.hasAttribute('data-over-center'), items, icons: art, box: [l, t, r - l, b - t], font: parseFloat(getComputedStyle(all[0]).fontSize) || 11, ...(tell !== undefined ? { select: tell } : {}) })
        .then(o => { mark('made'); if (!o?.ok && mine === turn && !dead) give(o?.why ?? '沒有原生'); }).catch(e => { if (mine === turn && !dead) give(String(e?.message ?? e).slice(0, 80)); });
    };
    void nativePlugin<OverApi>('NativeGlass').then(async p => {
      if (dead) return; if (!p) { give('沒有外掛'); return; }
      sub = await p.addListener('tap', d => { if (d.group !== group || dead) return; st.taps++; if (strip) { sel = st.sel = d.id; off = 0; } buttons().find(e => e.dataset.overId === d.id)?.click(); });
      if (dead) { sub.remove(); return; } api = p; mark('api'); raf = requestAnimationFrame(tick);
    }).catch(() => { if (!dead) give('沒有外掛'); });
    return () => { dead = true; gone.current = () => {}; cancelAnimationFrame(raf); sub?.remove(); st.shown = false; if (api && (shown || held)) void api.hide({ group, animate: false }).catch(() => {}); };
  }, [native, active, group, strip, early]);
  return native;
}
