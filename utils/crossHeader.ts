/* 跨頁拼圖頂部那一排：App 裡換成系統導覽列的液態玻璃（ios/App/App/ABAICrossHeader.swift）。
   網頁那幾顆照常排版（電腦測試、iOS 26 以前直接用它們），原生接手時只是變透明、不接手指。 */
import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { nativePlugin } from './nativeBridge';
import { isNative } from './isNative';
import { iconOf } from './nativeOver';

export type HeaderRow = { id?: string; title: string; on?: boolean; enabled?: boolean; children?: HeaderRow[] };
export type HeaderState = { show: boolean; full: boolean; undo: boolean; redo: boolean; save: boolean; menu: HeaderRow[] };
interface HeaderApi {
  available(): Promise<{ available: boolean; liquid: boolean }>;
  header?(o: Record<string, unknown>): Promise<{ ok: boolean }>;
  addListener(ev: 'tap', cb: (d: { group: string; id: string }) => void): Promise<{ remove: () => void }>;
}
/** root：網頁那一排（圖示從 data-head-icon 那幾顆照原樣畫過去）。回傳 true＝原生接手了 */
export function useCrossHeader(root: () => HTMLElement | null, state: HeaderState, words: Record<string, string>, onTap: (id: string) => void): boolean {
  const [native, setNative] = useState(isNative), tap = useRef(onTap), api = useRef<HeaderApi | null>(null), now = useRef(state), first = useRef(true);
  tap.current = onTap; now.current = state;
  const send = useRef<() => void>(() => {});
  send.current = () => {
    const p = api.current, el = root(); if (!p?.header || !el) return;
    const icons: Record<string, unknown> = {};
    for (const e of Array.from(el.querySelectorAll<HTMLElement>('[data-head-icon]'))) { const made = iconOf(e)?.make(); if (!made) { window.setTimeout(() => send.current(), 80); return; } icons[e.dataset.headIcon!] = made; }
    /* 量的是版面位置，不是動畫中的位置 */
    const y = el.getBoundingClientRect().top; if (!now.current.full && first.current && !Object.keys(icons).length) { /* 構圖中重新掛上：先不建 */ return; }
    void p.header({ ...now.current, icons, words, y, animated: !first.current }).then(r => { if (!r.ok) setNative(false); }).catch(() => setNative(false)); first.current = false;
  };
  useEffect(() => {
    if (!isNative()) return; let live = true, sub: { remove: () => void } | null = null;
    void nativePlugin<HeaderApi>('NativeGlass').then(async p => {
      if (!live) return; if (!p?.header || !(await p.available()).liquid) { setNative(false); return; }
      sub = await p.addListener('tap', d => { if (d.group === 'cross-header') tap.current(d.id); }); if (!live) { sub.remove(); return; }
      api.current = p; send.current();
    }).catch(() => { if (live) setNative(false); });
    return () => { live = false; sub?.remove(); void api.current?.header?.({ gone: true }).catch(() => {}); api.current = null; };
  }, []);
  const key = JSON.stringify(state);
  useLayoutEffect(() => { send.current(); }, [key]);
  return native;
}
