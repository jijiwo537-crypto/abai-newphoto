/* 換成原生玻璃的按鈕（構圖的角度／翻轉／梯形、仿色的方案、液化的模式）：位置、大小、置中、按得到、選中同步、離開後不殘留。
   還有仿色快速來回切方案時，滑桿和數字每一格都要是「那個方案自己的強度」 */
import { nativePlugin } from './nativeBridge';
import { overStat } from './nativeOver';

type Say = (good: boolean, t: string) => void;
const frame = () => new Promise<number>(r => requestAnimationFrame(r));
const glass = () => nativePlugin<any>('NativeGlass').catch(() => null);
const live = (sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<HTMLElement>(sel)).filter(e => e.getClientRects().length);
const wait = async (ok: () => unknown, ms = 4000) => { const t = performance.now(); while (performance.now() - t < ms) { if (ok()) return true; await frame(); } return !!ok(); };

/** 把畫面上一小塊存成圖（只有合成測試照片），之後拿來看樣子 */
export async function keepShot(name: string, r: { left: number; top: number; width: number; height: number }) {
  try {
    const qa: any = await nativePlugin<any>('ABAIQA'); if (!qa?.screenGrab) return;
    const o = await qa.screenGrab({ key: 'shot-' + name, x: r.left, y: r.top, w: r.width, h: r.height, pixels: true, hd: true }), s = atob(o.px), c = document.createElement('canvas'); c.width = o.w; c.height = o.h;
    const g = c.getContext('2d')!, im = g.createImageData(o.w, o.h); for (let i = 0; i < s.length; i++) im.data[i] = i % 4 === 3 ? 255 : s.charCodeAt(i); g.putImageData(im, 0, 0);
    const blob = await new Promise<Blob>(k => c.toBlob(b => k(b!), 'image/png')); c.width = c.height = 0; await qa.keepFile({ path: await (await import('./nativeImage')).blobToNativeFile(blob, 'png'), name: `qa-${name}.png` });
  } catch { /* 存不了圖不影響判定 */ }
}

/** 量一塊畫面裡「看得見的筆畫」離正中間多少點（亮度比底色高很多的才算筆畫；邊緣的亮邊不算） */
async function ink(r: DOMRect, on = 110): Promise<[number, number] | null> {
  const qa: any = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return null;
  const inset = 5, o = await qa.screenGrab({ key: 'ink', x: r.left + inset, y: r.top + inset, w: r.width - inset * 2, h: r.height - inset * 2, pixels: true, hd: true }), s = atob(o.px); let a = o.w, b = -1, c = o.h, d = -1;
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (s.charCodeAt((y * o.w + x) * 4) > on) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); }
  return b < 0 ? null : [((a + b + 1) / 2 - o.w / 2) / devicePixelRatio, ((c + d + 1) / 2 - o.h / 2) / devicePixelRatio];
}
/** 藝術效果：每一顆按鈕的字，從畫面量離按鈕正中間多少（黑底白字、白底黑字都算） */
export async function artCentre(say: Say, sleep: (ms: number) => Promise<unknown>) {
  const qa: any = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) { say(true, '電腦上沒有原生，略過'); return; }
  const mid = async (e: HTMLElement) => { const r = e.getBoundingClientRect(), n = 3, o = await qa.screenGrab({ key: 'art', x: r.left + n, y: r.top + n, w: r.width - n * 2, h: r.height - n * 2, pixels: true, hd: true }), s = atob(o.px), at = (x: number, y: number) => s.charCodeAt((y * o.w + x) * 4), base = at(2, Math.floor(o.h / 2)); let a = o.w, b = -1, c = o.h, d = -1; for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) if (Math.abs(at(x, y) - base) > 60) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, y); d = Math.max(d, y); } return b < 0 ? null : [((a + b + 1) / 2 - o.w / 2) / devicePixelRatio, ((c + d + 1) / 2 - o.h / 2) / devicePixelRatio]; };
  const nav = live('.art-panel nav button'); await keepShot('art-panel', live('.art-panel')[0].getBoundingClientRect());
  { const bar = nav[0].parentElement!.getBoundingClientRect(), c = [] as string[]; let far = 0; for (const e of nav) { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(), d = r.top + r.height / 2 - (bar.top + bar.height / 2); far = Math.max(far, Math.abs(d)); c.push(d.toFixed(1)); } say(far < 1, `中間那排分頁：字離那一欄的正中間 ${c.join('、')} 點`); }
  for (const t of nav) { t.click(); await sleep(700); const row: string[] = []; let far = 0; for (const e of live('.art-panel nav button, .art-panel .art-presets button, .art-panel .art-subtabs button')) { const r = e.getBoundingClientRect(); if (r.left < 0 || r.right > innerWidth || r.bottom > innerHeight) continue; const m = await mid(e); if (!m) continue; if (!e.closest('nav') && !e.closest('.art-subtabs') && !e.closest('.art-character-presets')) far = Math.max(far, Math.abs(m[0]), Math.abs(m[1])); row.push(`${e.textContent}(${r.width.toFixed(0)}×${r.height.toFixed(0)}) ${m.map(v => v.toFixed(1)).join('/')}`); } await keepShot(`art-${t.textContent}`, live('.art-panel')[0].getBoundingClientRect()); say(far < 1, `藝術「${t.textContent}」：字離按鈕正中間最多 ${far.toFixed(1)} 點（${row.join('、')}）`); }
}
/** 構圖已經打開：三個小分頁的原生按鈕都量一次、按一次 */
export async function composeChips(say: Say, sleep: (ms: number) => Promise<unknown>, where: string, shot = false) {
  const api = await glass(), G = 'compose-over'; if (!api?.overReport) { say(true, `${where}：電腦上沒有原生，略過`); return; }
  const tabs = live('[data-tool-tab]'); if (tabs.length < 3) { say(false, `${where}：構圖沒打開`); return; }
  const go = async (i: number) => { live('[data-tool-tab]')[i].click(); await wait(() => live('[data-over-id]').length); await sleep(900); };
  const check = async (name: string) => {
    const web = live('[data-over-id]'), r = await api.overReport({ group: G }), list = (r.chips ?? []) as any[]; let off = 0, mid = 0, op = 0;
    for (const e of web) { const b = e.getBoundingClientRect(), c = list.find(x => x.id === e.dataset.overId); if (!c) { off = 99; continue; } off = Math.max(off, Math.abs(c.x - b.left), Math.abs(c.y - b.top), Math.abs(c.w - b.width), Math.abs(c.h - b.height)); mid = Math.max(mid, Math.abs(c.offX), Math.abs(c.offY)); op = Math.max(op, +getComputedStyle(e).opacity); }
    const b0 = web[0].getBoundingClientRect(), hit = await api.overReport({ group: G, at: [b0.left + b0.width / 2, b0.top + b0.height / 2] });
    say(r.shown && web.length === list.length && off < .6 && mid < .6 && op < .01 && hit.mine && list.every(x => x.liquid), `${where}・${name}：${list.length} 顆原生玻璃，跟原本的位置大小最多差 ${off.toFixed(2)} 點、圖示／字離正中間 ${mid.toFixed(2)} 點、手指按得到${hit.mine ? '' : `（沒有：${hit.hit}）`}`);
    { const all = [] as string[]; let far = 0; for (const e of web) { const c = await ink(e.getBoundingClientRect()); if (!c) { far = 99; continue; } far = Math.max(far, Math.abs(c[0]), Math.abs(c[1])); all.push(c.map(v => v.toFixed(2)).join('/')); } say(far < .75, `${where}・${name}：從畫面量看得見的圖示和字，離按鈕正中間 ${all.join('、')} 點`); }
    if (shot) { const p = web[0].closest('[data-compose-controls]')!.getBoundingClientRect(); await keepShot(`compose-${name}`, p); }
  };
  const key = () => live('canvas[data-compose-canvas]')[0]; const size = () => { const c = key() as HTMLCanvasElement; return c ? `${c.width}x${c.height}` : ''; };
  await go(1); await check('角度'); { const was = size(); await api.overReport({ group: G, tap: 'right' }); const ok = await wait(() => size() !== was || !was.includes('x'), 1500); await sleep(300); await api.overReport({ group: G, tap: 'left' }); await sleep(500); say(ok || was.split('x')[0] === was.split('x')[1], `${where}・角度：按原生的旋轉 90 度，照片真的轉了`); }
  await go(2); await check('翻轉'); { const on = () => live('[data-over-id="flipH"]')[0]?.dataset.overOn, was = on(); await api.overReport({ group: G, tap: 'flipH' }); await sleep(500); const r = await api.overReport({ group: G }), ring = (r.chips ?? []).find((c: any) => c.id === 'flipH')?.on; say(on() !== was && ring === (on() === '1'), `${where}・翻轉：按原生的會翻、沒有白框`); if (shot) await keepShot('compose-翻轉選中', live('[data-compose-controls]')[0].getBoundingClientRect()); await api.overReport({ group: G, tap: 'flipH' }); await sleep(300); }
  if (live('[data-tool-tab]').length > 3) { await go(3); await check('梯形'); await api.overReport({ group: G, tap: 'key-v' }); await sleep(900); say(!!live('[data-over-id="key-back"]').length, `${where}・梯形：按原生的「垂直」進到刻度尺`); await check('梯形刻度尺的返回'); await api.overReport({ group: G, tap: 'key-back' }); await sleep(600); }
  live('[data-tool-tab]')[0].click(); await sleep(250); { const r = await api.overReport({ group: G }); say(!r.shown, `${where}：回到「裁切」後原生按鈕收乾淨`); }
}

/** 一整條可以拖的玻璃（跟主頁底部同一個系統元件） */
export async function stripLook(say: Say, sleep: (ms: number) => Promise<unknown>, group: string, name: string, shot = false) {
  const api = await glass(); if (!api?.overReport) { say(true, `${name}：電腦上沒有原生，略過`); return false; }
  const root = () => live('[data-native-over]').find(e => live('[data-over-id][data-over-on]', e).length > 1 && !e.hasAttribute('data-compose-controls') && !!e.querySelector('[data-cm-method]') === group.startsWith('match')); await wait(() => overStat[group]?.shown); await sleep(900);
  const box = root(), web = box ? live('[data-over-id]', box) : [], r = await api.overReport({ group }), st = r.report; if (!box || !st) { say(false, `${name}：原生那條沒出現（${overStat[group]?.why || '沒有原因'}）`); return false; }
  const rs = web.map(e => e.getBoundingClientRect()), l = Math.min(...rs.map(b => b.left)), t = Math.min(...rs.map(b => b.top)), rr = Math.max(...rs.map(b => b.right)), bb = Math.max(...rs.map(b => b.bottom)), at = rs[rs.length - 1], hit = await api.overReport({ group, at: [at.left + at.width / 2, at.top + at.height / 2] });
  const off = Math.max(Math.abs(r.strip[0] + 3 - l), Math.abs(r.strip[1] + 3 - t), Math.abs(r.strip[2] - 6 - rr + l), Math.abs(r.strip[3] - 6 - bb + t)), fit = Math.max(...['dx', 'dy', 'dw', 'dh'].map(k => Math.abs(st[k])));
  say(r.shown && st.alpha === 1 && off < .6 && fit < 1 && hit.mine, `${name}：原生玻璃條 ${r.strip[2].toFixed(0)}×${r.strip[3].toFixed(0)}（按鈕原本整排 ${(rr - l).toFixed(0)}×${(bb - t).toFixed(0)}，四周各多 3 點），位置差 ${off.toFixed(2)}、玻璃對外框差 ${fit.toFixed(2)} 點、實際玻璃 ${st.gw?.toFixed(1)}×${st.gh?.toFixed(1)}${st.probe?.length ? `（${st.probe.join('、')}）` : ''}、縮放 ${st.scale.toFixed(2)}、手指按得到${hit.mine ? '' : `（沒有：${hit.hit}）`}`);
  if (shot) { say(true, `（${name}的系統結構：${(st.tree as string[]).slice(0, 6).join('｜')}）`); await keepShot(`strip-${group}`, { left: Math.max(0, l - 14), top: t - 14, width: rr - l + 28, height: bb - t + 28 }); }
  const on = () => live('[data-over-on="1"]', box)[0]?.dataset.overId; let bad = 0; for (const e of web) { await api.overReport({ group, tap: e.dataset.overId }); await sleep(420); const s = (await api.overReport({ group })).report.selected; if (on() !== e.dataset.overId || s !== e.dataset.overId) bad++; }
  /* 連點：原生不能被網頁拉回去 */
  let back = 0; for (let i = 0; i < 24; i++) { const id = web[i % web.length].dataset.overId!; await api.overReport({ group, tap: id }); for (let k = 0; k < 2; k++) await frame(); const s = (await api.overReport({ group })).report.selected; if (s !== id) back++; } await sleep(600); const last = web[23 % web.length].dataset.overId, s = (await api.overReport({ group })).report.selected;
  say(!bad && !back && on() === last && s === last, `${name}：每一顆都選得到（錯 ${bad} 次）、連點 24 下沒有彈回去（${back} 次）、最後停在同一顆`); return true;
}

/** 仿色：快速來回切兩種方案，滑桿、數字每一格都對 */
export async function matchToggle(say: Say, sleep: (ms: number) => Promise<unknown>, group: string, where: string) {
  const api = await glass(), btn = (id: string) => live(`[data-cm-method="${id}"]`)[0], input = () => live('input[type=range]').map(e => e as HTMLInputElement).find(e => e.max === '150'); if (!btn('cap') || !input()) { say(false, `${where}：找不到方案或上限 150 的滑桿`); return; }
  const native = !!api?.overReport && !!overStat[group]?.shown, pick = async (id: string) => { if (native) await api.overReport({ group, tap: id }); else btn(id).click(); };
  const set = async (v: number) => { const e = input()!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, String(v)); for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); await sleep(500); };
  const max = [] as string[]; await pick('cap'); await sleep(900); max.push(input()!.max); await set(140); await pick('mkl'); await sleep(900); max.push(input()!.max); await set(150); await set(60);
  const want: Record<string, string> = { cap: '140', mkl: '60' }; let run = true, n = 0, wrong = 0; const seen = new Set<string>();
  void (async () => { while (run) { await frame(); const id = live('[data-cm-method][aria-pressed="true"]')[0]?.dataset.cmMethod, e = input(); if (!id || !e) continue; n++; const text = e.closest('div')?.parentElement?.textContent ?? ''; if (e.value !== want[id]) { wrong++; seen.add(`${id} 時滑桿在 ${e.value}`); } if (!new RegExp(`(^|\\D)${want[id]}(\\D|$)`).test(text)) { wrong++; seen.add(`${id} 時數字是 ${text.slice(-6)}`); } } })();
  for (let i = 0; i < 40; i++) { await pick(i % 2 ? 'mkl' : 'cap'); await sleep([30, 60, 15, 110][i % 4]); } await sleep(700); run = false;
  say(max.every(m => m === '150') && n > 60 && wrong === 0, `${where}：專業停在 140、快速停在 60，快速來回切 40 次看了 ${n} 格，滑桿或數字跳錯 ${wrong} 次${seen.size ? `（${[...seen].slice(0, 4).join('、')}）` : ''}；兩種的上限都是 ${max.join('、')}`);
  say(btn('mkl').textContent?.trim() === '快速' || !!document.documentElement.lang && !/zh-Hant|zh-TW/.test(document.documentElement.lang), `${where}：方案名稱是「${btn('cap').textContent?.trim()}」「${btn('mkl').textContent?.trim()}」`);
}
/** 離開之後不能有東西留在別的頁面 */
export async function overGone(say: Say, sleep: (ms: number) => Promise<unknown>, group: string, name: string) { const api = await glass(); if (!api?.overReport) return; await sleep(220); const r = await api.overReport({ group }); say(!r.shown, `${name}：離開後原生按鈕收乾淨`); }
/** 離開構圖的每一格：網頁的構圖一不在，原生按鈕也不能還在 */
export async function overResidue(say: Say, name: string, leave: () => void) {
  const api = await glass(); if (!api?.overReport) return; let bad = 0, n = 0, late = 0; live('[data-tool-tab]')[1]?.click(); await wait(() => overStat['compose-over']?.shown); await new Promise(r => setTimeout(r, 500));
  const qa: any = await nativePlugin<any>('ABAIQA').catch(() => null); void qa; leave(); const t0 = performance.now(); let gone = 0;
  while (performance.now() - t0 < 2500 && (!gone || performance.now() - gone < 500)) { await frame(); if (live('canvas[data-compose-canvas]').length) continue; if (!gone) gone = performance.now(); const r = await api.overReport({ group: 'compose-over' }); n++; if (r.shown) { bad++; late = performance.now() - gone; } }
  say(gone > 0 && bad === 0, `${name}：離開構圖時原生按鈕沒有殘留（看了 ${n} 格，殘留 ${bad} 格${bad ? `，最晚 ${late.toFixed(0)}ms` : ''}）`);
}
/** 濾鏡、特效卡片：外形、底下兩角沒有漏出照片 */
export async function cardCorner(say: Say, sel: string, name: string) {
  const qa: any = await nativePlugin<any>('ABAIQA').catch(() => null); if (!qa?.screenGrab) return; const card = live(sel).map(e => e.querySelector<HTMLElement>('.look-card')!).filter(Boolean).find(e => { const r = e.getBoundingClientRect(); return r.left > 4 && r.right < innerWidth - 4 && !e.querySelector('[data-sel-ring]') && !!e.querySelector('canvas,img'); }); if (!card) { say(false, `${name}：找不到卡片`); return; }
  const r = card.getBoundingClientRect(), o = await qa.screenGrab({ key: 'corner', x: r.left, y: r.bottom - 14, w: r.width, h: 14, pixels: true, hd: true }), s = atob(o.px); let peak = 0; for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) { if (x > o.w * .14 && x < o.w * .86) continue; peak = Math.max(peak, s.charCodeAt((y * o.w + x) * 4), s.charCodeAt((y * o.w + x) * 4 + 1), s.charCodeAt((y * o.w + x) * 4 + 2)); }
  await keepShot(`card-${name}`, { left: r.left - 6, top: r.top - 6, width: r.width * 2 + 24, height: r.height + 12 }); say(peak < 48 && getComputedStyle(card).clipPath.startsWith('path'), `${name}：卡片下面兩個角最亮 ${peak}（黑色字條本身約 11～36，照片漏出來會超過 48）`);
}
/** 編輯裡的仿色：復原、重做一直都在，一步一步退得回去 */
export async function matchHistory(say: Say, sleep: (ms: number) => Promise<unknown>) {
  const box = () => live('[data-match-hist]')[0], b = (n: number) => box()?.querySelectorAll('button')[n] as HTMLButtonElement, on = () => live('[data-cm-method][aria-pressed="true"]')[0]?.dataset.cmMethod, val = () => live('input[type=range]').map(e => e as HTMLInputElement).find(e => e.max === '150')?.value;
  if (!box()) { say(false, '編輯裡的仿色：上方沒有復原／重做'); return; } const a = on(), v0 = val(); live(`[data-cm-method="${a === 'cap' ? 'mkl' : 'cap'}"]`)[0].click(); await sleep(900); const e = live('input[type=range]').map(x => x as HTMLInputElement).find(x => x.max === '150')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(e, '77'); for (const t of ['input', 'change']) e.dispatchEvent(new Event(t, { bubbles: true })); await sleep(700);
  const c = on(); b(0).click(); await sleep(500); const back1 = val() !== '77' && on() === c; b(0).click(); await sleep(500); const back2 = on() === a && val() === v0; b(1).click(); await sleep(400); b(1).click(); await sleep(500); const fwd = on() === c && val() === '77';
  say(back1 && back2 && fwd, `編輯裡的仿色：復原、重做一直都在；退強度${back1 ? '對' : '錯'}、退方案${back2 ? '對' : '錯'}、重做兩步${fwd ? '對' : '錯'}`);
}
/** 特效頁有「合併特效」時切到人像、仿色：那一格就要不見，字也不能變成「合併濾鏡」 */
export async function mergeGone(say: Say, sleep: (ms: number) => Promise<unknown>) {
  const tab = (n: string) => live('button').find(b => (b.textContent || '').trim() === n)?.click(), btn = () => live('button[aria-label="合併特效"]')[0];
  for (const to of ['人像', '仿色']) { tab('特效'); await sleep(900); if (!btn()?.textContent?.includes('合併特效')) { live('button[data-fx-tool]')[2]?.click(); await sleep(1200); } const had = !!btn(); tab(to); let n = 0, bad = 0, wrong = 0; const t0 = performance.now(); while (performance.now() - t0 < 1500) { await frame(); n++; const b = btn(); if (b) { if (n > 1) bad++; if (b.textContent?.includes('合併濾鏡')) wrong++; } } say(had && !bad && !wrong, `特效 → ${to}：左下「合併特效」準時不見（原本${had ? '有' : '沒有'}；看了 ${n} 格，多留 ${bad} 格、變成合併濾鏡 ${wrong} 格）`); await sleep(1500); }
}
/** 構圖的比例按鈕：選中只有白邊框，沒選中的沒有邊框 */
export function ratioLook(say: Say, name: string) {
  const c = live('[data-compose-chip]').filter(e => !e.hasAttribute('data-compose-pair')), clear = (s: string) => s === 'transparent' || /, ?0\)$/.test(s), on = c.filter(e => e.dataset.composeChip === 'on').map(e => getComputedStyle(e)), off = c.filter(e => e.dataset.composeChip === 'off').map(e => getComputedStyle(e));
  say(on.length === 1 && off.length > 3 && on[0].backgroundColor === off[0].backgroundColor && on[0].borderTopColor === 'rgb(255, 255, 255)' && off.every(s => clear(s.borderTopColor)), `${name}的比例按鈕：選中只有白邊框、沒選中沒有邊框（底色 ${on[0]?.backgroundColor}）`);
}
/** 創意拼圖一次選到全部照片：沒有構圖這一顆，剩下的平均分 */
export function multiTabs(say: Say, wantCompose: boolean, name: string) {
  const t = live('[data-edit-tab]'), ids = t.map(e => e.dataset.editTab), w = t.map(e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }), gap = w.slice(1).map((x, i) => x - w[i]);
  say(ids.includes('compose') === wantCompose && t.length > 1 && Math.max(...gap) - Math.min(...gap) < 1, `${name}：分類 ${ids.join('、')}，間距差 ${(Math.max(...gap) - Math.min(...gap)).toFixed(1)}pt`);
}
