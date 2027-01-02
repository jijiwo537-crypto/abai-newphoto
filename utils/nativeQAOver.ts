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
export async function keepShot(name: string, r: { left: number; top: number; width: number; height: number }, real = false) {
  try {
    const qa: any = await nativePlugin<any>('ABAIQA'); if (!qa?.screenGrab) return;
    const o = await qa.screenGrab({ key: 'shot-' + name, x: r.left, y: r.top, w: r.width, h: r.height, pixels: true, hd: true, real }), s = atob(o.px), c = document.createElement('canvas'); c.width = o.w; c.height = o.h;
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
  const root = () => live('[data-native-over]').find(e => live('[data-over-id][data-over-on]', e).length > 1 && !e.hasAttribute('data-compose-controls') && (group === 'dot-kinds' ? e.hasAttribute('data-dot-kinds') : !!e.querySelector('[data-cm-method]') === group.startsWith('match'))); await wait(() => overStat[group]?.shown); await sleep(900);
  const box = root(), web = box ? live('[data-over-id]', box) : [], r = await api.overReport({ group }), st = r.report; if (!box || !st) { say(false, `${name}：原生那條沒出現（${overStat[group]?.why || '沒有原因'}）`); return false; }
  const rs = web.map(e => e.getBoundingClientRect()), l = Math.min(...rs.map(b => b.left)), t = Math.min(...rs.map(b => b.top)), rr = Math.max(...rs.map(b => b.right)), bb = Math.max(...rs.map(b => b.bottom)), at = rs[rs.length - 1], hit = await api.overReport({ group, at: [at.left + at.width / 2, at.top + at.height / 2] });
  const off = Math.max(Math.abs(r.strip[0] + 3 - l), Math.abs(r.strip[1] + 3 - t), Math.abs(r.strip[2] - 6 - rr + l), Math.abs(r.strip[3] - 6 - bb + t)), fit = Math.max(...['dx', 'dy', 'dw', 'dh'].map(k => Math.abs(st[k])));
  say(r.shown && st.alpha === 1 && off < .6 && fit < 1 && hit.mine, `${name}：原生玻璃條 ${r.strip[2].toFixed(0)}×${r.strip[3].toFixed(0)}（按鈕原本整排 ${(rr - l).toFixed(0)}×${(bb - t).toFixed(0)}，四周各多 3 點），${group.startsWith('match') ? `離螢幕正中 ${Math.abs(r.strip[0] + r.strip[2] / 2 - innerWidth / 2).toFixed(2)}、` : ''}位置差 ${off.toFixed(2)}、玻璃對外框差 ${fit.toFixed(2)} 點、實際玻璃 ${st.gw?.toFixed(1)}×${st.gh?.toFixed(1)}${st.probe?.length ? `（${st.probe.join('、')}）` : ''}、縮放 ${st.scale.toFixed(2)}、手指按得到${hit.mine ? '' : `（沒有：${hit.hit}）`}`);
  if (group.startsWith('match')) {
    /* 使用者 1/1：方案按鈕在正中間；參考圖（含新增）的弧線跟濾鏡卡片一樣 */
    say(Math.abs(r.strip[0] + r.strip[2] / 2 - innerWidth / 2) < .6, `${name}：在螢幕正中間`);
    const probe = document.createElement('div'); probe.className = 'look-card'; document.body.append(probe); const curve = getComputedStyle(probe).clipPath; probe.remove(); const cards = live('[data-cm-ref]'), add = live('[data-cm-pickref] svg path')[0];
    say(cards.length > 0 && cards.every(e => getComputedStyle(e).clipPath === curve && Math.abs(e.getBoundingClientRect().width - 64) < .1 && Math.abs(e.getBoundingClientRect().height - 76) < .1) && !!add, `${name}：${cards.length} 張參考圖的圓角跟濾鏡卡片同一條弧線`);
    const row = cards[0]?.closest('[data-cm-refs]')?.getBoundingClientRect(), top = r.strip[1] - 12; if (row) await keepShot(`methods-${group}`, { left: 0, top, width: innerWidth, height: row.bottom - top });
  }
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
  const c = live('[data-compose-chip]').filter(e => !e.hasAttribute('data-compose-pair')), look = (k: string) => c.filter(e => e.dataset.composeChip === k).map(e => { const q = e.querySelector<SVGElement>('[data-chip-shape]')!, ring = getComputedStyle(q.querySelector('[data-chip-ring]')!), r = q.getBoundingClientRect(), d = devicePixelRatio, off = (v: number) => Math.abs(v * d - Math.round(v * d)); return { fill: getComputedStyle(q.querySelector('path')!).fill, stroke: ring.stroke, seen: Number(ring.opacity), wide: parseFloat(ring.strokeWidth) * d, edge: Math.max(off(r.top), off(r.bottom), off(r.width)) }; }), on = look('on'), off = look('off');
  say(on.length === 1 && off.length > 3 && on[0].fill === off[0].fill && on[0].stroke === 'rgb(255, 255, 255)' && on[0].seen === 1 && off.every(s => s.seen === 0), `${name}的比例按鈕：選中只有白邊框、沒選中沒有邊框（底色 ${on[0]?.fill}）`);
  say(!!on[0] && on[0].edge < .06 && Math.abs(on[0].wide - Math.round(on[0].wide)) < .01, `${name}的比例按鈕：白框上下左右都對到整數像素、一樣粗（差 ${on[0]?.edge.toFixed(2)} 像素、線寬 ${on[0]?.wide.toFixed(2)} 像素）`);
}
/** 創意拼圖一次選到全部照片：沒有構圖這一顆，剩下的平均分 */
export function multiTabs(say: Say, wantCompose: boolean, name: string) {
  const t = live('[data-edit-tab]'), ids = t.map(e => e.dataset.editTab), w = t.map(e => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }), gap = w.slice(1).map((x, i) => x - w[i]);
  say(ids.includes('compose') === wantCompose && t.length > 1 && Math.max(...gap) - Math.min(...gap) < 1, `${name}：分類 ${ids.join('、')}，間距差 ${(Math.max(...gap) - Math.min(...gap)).toFixed(1)}pt`);
}

const lookOf = (e: HTMLElement) => { const c = getComputedStyle(e); return { bg: c.backgroundColor, ink: c.color, edge: c.borderTopColor, w: e.getBoundingClientRect().width, h: e.getBoundingClientRect().height }; };
const hidden = (s: string) => s === 'transparent' || /, ?0\)$/.test(s);
/** 選中只亮字和框、底色不變。沒選中的也不能因為少了框而變小 */
export function litOnly(say: Say, all: HTMLElement[], name: string, bare: boolean) {
  const on = all.filter(e => lookOf(e).edge === 'rgb(255, 255, 255)' && lookOf(e).ink === 'rgb(255, 255, 255)'), off = all.filter(e => !on.includes(e)), a = on[0] && lookOf(on[0]);
  say(on.length > 0 && off.length > 0 && off.every(e => lookOf(e).bg === a.bg && lookOf(e).ink !== a.ink && (!bare || hidden(lookOf(e).edge)) && Math.abs(lookOf(e).h - a.h) < .1), `${name}：${all.length} 顆，選中 ${on.length} 顆只亮字和框，按鈕底色跟沒選中的一樣（${a?.bg}）`);
}
/** 創意拼圖的動畫頁 */
export async function motionLook(say: Say, sleep: (ms: number) => Promise<unknown>) {
  live('[data-creative-tab="motion"]')[0]?.click(); await sleep(1800);
  const cells = live('.grid button.h-9'), groups = new Map<Element, HTMLElement[]>(); for (const e of cells) { const p = e.parentElement!; groups.set(p, [...groups.get(p) ?? [], e]); }
  say(cells.length > 2, `動畫頁打開了（${cells.length} 顆按鈕）`); let n = 0; for (const g of groups.values()) if (g.length > 1 && g.some(e => lookOf(e).edge === 'rgb(255, 255, 255)') && g.some(e => lookOf(e).edge !== 'rgb(255, 255, 255)')) litOnly(say, g, `動畫頁第 ${++n} 組`, false); say(n > 0, `動畫頁量到 ${n} 組`);
  const p = cells[0]?.closest('.max-w-md')?.getBoundingClientRect(); if (p) await keepShot('motion', { left: 0, top: p.top, width: innerWidth, height: Math.min(p.height, innerHeight - p.top) });
}
/** 點陣文字：線稿／陰影、反轉、左下的照片在同一條水平中線，玻璃在正中間 */
export async function dotRow(say: Say, sleep: (ms: number) => Promise<unknown>) {
  const mid = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, api = await glass(), r = api?.overReport ? await api.overReport({ group: 'dot-kinds' }) : null;
  const row = live('[data-dot-kinds]')[0], inv = live('[aria-label="反轉"]')[0], pic = live('[aria-label="換一張照片"]')[0]; if (!row || !inv || !pic) { say(false, '點陣文字：下排找不到'); return; }
  say(!pic.querySelector('svg,span') && !!pic.querySelector('img') && getComputedStyle(pic).borderRadius === '8px', `點陣文字左下的照片：只有圖片、圓角 ${getComputedStyle(pic).borderRadius}（跟仿色左下一樣）`);
  const y = r?.strip ? r.strip[1] + r.strip[3] / 2 : mid(row)[1], x = r?.strip ? r.strip[0] + r.strip[2] / 2 : mid(row)[0], icon = mid(inv.querySelector('svg') ?? inv), d = Math.abs(icon[1] - y), d2 = Math.abs(mid(pic)[1] - y), c = Math.abs(x - innerWidth / 2);
  say(d < .6 && d2 < .6 && c < .6, `點陣文字下排：反轉離玻璃中線 ${d.toFixed(2)}、照片 ${d2.toFixed(2)}、玻璃離螢幕正中 ${c.toFixed(2)} 點`); await sleep(100);
  const b = row.getBoundingClientRect(); await keepShot('dot-row', { left: 0, top: b.top - 10, width: innerWidth, height: b.height + 20 });
}
/** 主頁美顏：液化、修容的欄位照舊；其他五個一樣高、上下空間相同；換工具時照片不動（原大小和放大都量） */
export async function beautyPanel(say: Say, sleep: (ms: number) => Promise<unknown>) {
  const stage = live('[data-zoom-content]')[0].parentElement!, cv = () => stage.querySelector('canvas.beauty-paint')!.getBoundingClientRect(), panel = () => live('[data-beauty-controls]')[0], pick = async (t: string) => { live('[data-beauty-toolbar] button').find(e => (e.textContent || '').includes(t))?.click(); await sleep(350); };
  const names = live('[data-beauty-toolbar] button').map(e => (e.lastElementChild?.textContent || '').trim());
  for (const zoom of [false, true]) {
    if (zoom) { const r = stage.getBoundingClientRect(); for (let i = 0; i < 7; i++) stage.dispatchEvent(new WheelEvent('wheel', { bubbles: true, clientX: r.left + r.width * .45, clientY: r.top + r.height * .45, deltaY: -10 })); await sleep(500); }
    const h: Record<string, number> = {}, gap: string[] = []; let move = 0, uneven = 0; const base = cv();
    for (const n of names) { await pick(n); const p = panel().getBoundingClientRect(), a = cv(); h[n] = p.height; move = Math.max(move, Math.abs(a.left - base.left), Math.abs(a.top - base.top), Math.abs(a.width - base.width));
      if (!/液化|修容/.test(n)) { const s = live('.slider-wrap', panel()).map(e => e.parentElement!.getBoundingClientRect()), t = Math.min(...s.map(b => b.top)) - p.top - 1, b = p.bottom - Math.max(...s.map(x => x.bottom)); uneven = Math.max(uneven, Math.abs(t - b)); gap.push(`${n} ${t.toFixed(1)}/${b.toFixed(1)}`); } }
    const low = names.filter(n => !/液化|修容/.test(n)).map(n => h[n]), high = names.filter(n => /液化|修容/.test(n)).map(n => h[n]);
    if (!zoom) say(low.length === 5 && Math.max(...low) - Math.min(...low) < .1 && Math.abs(low[0] - 112) < .6 && high.every(v => Math.abs(v - 144) < .6) && uneven < 1, `美顏滑桿欄位：五個都是 ${low[0]}、液化和修容 ${high.join('／')}；上下空間 ${gap.join('、')}`);
    say(move < 1, `美顏換工具時照片不動（${zoom ? '放大' : '原大小'}）：最多差 ${move.toFixed(2)} 點`);
  }
  await pick(names.find(n => /液化/.test(n))!); litOnlyFilled(say); await keepShot('beauty-liquify', panel().getBoundingClientRect()); await pick(names[0]); await keepShot('beauty-low', panel().getBoundingClientRect());
}
function litOnlyFilled(say: Say) { const b = live('[data-beauty-controls] button').filter(e => e.className.includes('rounded-full')).map(lookOf), off = b.filter(s => s.bg !== 'rgb(255, 255, 255)'); say(b.length === 5 && off.length === 4 && off.every(s => hidden(s.edge) && Math.abs(s.h - b.find(x => !off.includes(x))!.h) < .1), `美顏液化：沒選中的 ${off.length} 顆沒有框、高度跟選中的一樣（${off[0]?.h.toFixed(1)}）`); }

/** 相機：柔光、朦朧、右下角的相機按鈕是原生玻璃 —— 位置大小跟原本一樣、置中、按得到、選中同步、離開收乾淨 */
export async function camGlass(say: Say, sleep: (ms: number) => Promise<unknown>) {
  const api = await glass(); if (!api?.overReport) { say(true, '電腦上沒有原生，略過'); return; }
  const check = async (group: string, name: string, size: string) => {
    await wait(() => overStat[group]?.shown); await sleep(500); const r = await api.overReport({ group }), chips = (r.chips ?? []) as any[]; if (!r.shown || !chips.length) { say(false, `${name}：原生沒出現（${overStat[group]?.why || '沒有原因'}）`); return; }
    let off = 0, mid = 0; const wh: string[] = []; for (const c of chips) { const b = live(`[data-over-id="${c.id}"]`)[0].getBoundingClientRect(); off = Math.max(off, Math.abs(c.x - b.left), Math.abs(c.y - b.top), Math.abs(c.w - b.width), Math.abs(c.h - b.height)); mid = Math.max(mid, Math.abs(c.offX), Math.abs(c.offY)); wh.push(`${c.w.toFixed(0)}×${c.h.toFixed(0)}`); }
    const b = live(`[data-over-id="${chips[0].id}"]`)[0].getBoundingClientRect(), hit = await api.overReport({ group, at: [b.left + b.width / 2, b.top + b.height / 2] });
    say(off < .6 && mid < .6 && chips.every(c => c.liquid) && wh.every(x => x.endsWith(size)), `${name}：液態玻璃，位置大小跟原本一樣（${wh.join('、')}，差 ${off.toFixed(2)}）、內容置中（差 ${mid.toFixed(2)}）`); say(!!hit.mine, `${name}：手指按下去是原生的接到`);
  };
  await check('cam-looks', '右下角相機按鈕', '48×48');
  live('[aria-label="開啟特效"]')[0]?.click(); await check('cam-fx', '柔光、朦朧', '×40');
  { const row = live('[data-camera-effects-row]')[0]?.getBoundingClientRect(); const on = () => live('[data-over-id="soft"]')[0]?.dataset.overOn; const was = on(); await api.overReport({ group: 'cam-fx', tap: 'soft' }); await sleep(500); const now = on(), r = await api.overReport({ group: 'cam-fx' }), c = (r.chips ?? []).find((x: any) => x.id === 'soft'); if (row) await keepShot('cam-fx', row);
    say(now !== was && c?.on === (now === '1'), `按原生的柔光：有切換、選中同步（${was}→${now}）`); await api.overReport({ group: 'cam-fx', tap: 'soft' }); await sleep(400); say(on() === was, '再按一下：換回原本的'); }
  live('[data-camera-effects-back]')[0]?.click(); await overGone(say, sleep, 'cam-fx', '特效收起來');
  await api.overReport({ group: 'cam-looks', tap: 'looks' }); await sleep(600); say(!!live('[data-camera-filter-row]').length, '按原生的相機按鈕：濾鏡列打開'); { const b = live('[data-over-id="looks"]')[0].getBoundingClientRect(); await keepShot('cam-looks', { left: b.left - 20, top: b.top - 15, width: b.width + 40, height: b.height + 30 }); }
  await api.overReport({ group: 'cam-looks', tap: 'looks' }); await sleep(500); say(!live('[data-camera-filter-row]').length, '再按一下：濾鏡列收起來');
  { const root = live('[data-camera-root]')[0], old = root.style.getPropertyValue('--cam-rot'); root.style.setProperty('--cam-rot', '90deg'); await sleep(900); const a = (await api.overReport({ group: 'cam-looks' })).chips[0], h = Math.abs(a.offX) + Math.abs(a.offY); root.style.setProperty('--cam-rot', old || '0deg'); await sleep(900); const z = (await api.overReport({ group: 'cam-looks' })).chips[0]; say(a.turn === 90 && h < 1 && z.turn === (parseFloat(old) || 0), `手機橫拿：圖示跟著轉（${a.turn} 度、離正中 ${h.toFixed(2)}），轉回來也對`); }
}

/** 圓形按鈕＋名稱：圖示和名稱這一組要在那一排的正中間（12/31 使用者：以前嚴重偏上）。
    名稱照字真正的下緣算，不照行高。順便找同一個畫面裡有沒有漏掉的同款按鈕 */
export async function toolCells(say: Say, where: string, shot = '') {
  const cells = live('.tool-cell'); if (!cells.length) { say(false, `${where}：沒有找到圓形按鈕`); return; }
  const pen = document.createElement('canvas').getContext('2d')!; let worst = -1, gaps = '', spill = 0, hit = 0; const row = cells[0].parentElement!.closest<HTMLElement>('.overflow-x-auto')!, box = row.getBoundingClientRect(), line = parseFloat(getComputedStyle(row).borderTopWidth) || 0;
  for (const c of cells) {
    const disc = c.children[0].getBoundingClientRect(), name = c.children[1] as HTMLElement, n = name.getBoundingClientRect(), dot = c.children[2].getBoundingClientRect(), s = getComputedStyle(name); pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const m = pen.measureText('高國'), base = n.top + (n.height - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
    const up = disc.top + disc.height / 2 - 20 - box.top - line, down = box.bottom - base - m.actualBoundingBoxDescent; if (Math.abs(up - down) >= worst) { worst = Math.abs(up - down); gaps = `上 ${up.toFixed(1)}、下 ${down.toFixed(1)}`; }
    const dc = dot.top + dot.height / 2; if (dc + 2 > box.bottom || dc - 2 < base + m.actualBoundingBoxDescent) hit++; if (Math.abs(dot.left + dot.width / 2 - disc.left - disc.width / 2) > .6) hit++;
  }
  if (row.scrollHeight > row.clientHeight + 1) spill++;
  say(worst < .8 && !spill && !hit, `${where}：${cells.length} 顆，圖示＋名稱離上下邊 ${gaps}（最多差 ${worst.toFixed(1)}）${spill ? '、這一排可以上下捲（不對）' : ''}${hit ? `、小白點位置不對 ${hit}` : ''}`);
  const missed = Array.from(document.querySelectorAll<HTMLElement>('button')).filter(b => { const d = b.firstElementChild as HTMLElement | null; if (b.classList.contains('tool-cell') || !d || !b.getClientRects().length || !(b.children[1]?.textContent ?? '').trim()) return false; const r = d.getBoundingClientRect(), k = parseFloat(getComputedStyle(d).borderRadius); return r.width > 30 && r.width < 56 && Math.abs(r.width - r.height) < 1 && k >= r.width / 2 - 2 && b.children[1].getBoundingClientRect().top >= r.bottom; });
  say(!missed.length, `${where}：沒有漏掉的同款按鈕${missed.length ? `（${missed.map(b => b.textContent?.trim()).join('、')}）` : ''}`);
  if (shot) await keepShot(shot, { left: 0, top: Math.max(0, box.top - 90), width: innerWidth, height: innerHeight - Math.max(0, box.top - 90) });
}
