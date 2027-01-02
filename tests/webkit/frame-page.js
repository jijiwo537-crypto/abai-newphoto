/* frame-page.swift 的步驟：真的選照片／圖形、真的縮放，把選取框變成實線、其他東西變透明（圖層照樣在），回報每個框的位置 */
const wait = ms => new Promise(r => setTimeout(r, ms)), $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const ptr = (t, type, x, y, id = 1) => t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
const touch = (t, type, pts) => { const e = new Event(type, { bubbles: true, cancelable: true, composed: true }), l = pts.map(([x, y], i) => ({ identifier: i, clientX: x, clientY: y, pageX: x, pageY: y, target: t })); Object.assign(e, { touches: type === 'touchend' ? [] : l, targetTouches: type === 'touchend' ? [] : l, changedTouches: l }); t.dispatchEvent(e); };
const at = (x, y) => document.elementFromPoint(x, y) || document.body;
const tap = async (x, y) => { const t = at(x, y); ptr(t, 'pointerdown', x, y); touch(t, 'touchstart', [[x, y]]); await wait(40); ptr(t, 'pointerup', x, y); touch(t, 'touchend', [[x, y]]); for (const k of ['mousedown', 'mouseup', 'click']) t.dispatchEvent(new MouseEvent(k, { bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(260); };
const still = document.createElement('style'); still.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}'; document.head.append(still);   // 視窗藏著時 WebKit 不跑過場，淡入會停在全透明
const css = document.createElement('style'); css.textContent = 'html,body{background:#000!important}*{background-color:transparent!important;background-image:none!important;box-shadow:none!important;color:transparent!important;text-shadow:none!important}*:not([data-classic-selection-frame]):not([data-frame-line]){border-color:transparent!important;outline-color:transparent!important}[data-classic-selection-frame],[data-frame-line]{border-color:#fff!important;outline-color:#fff!important}canvas,img,image,video{opacity:.004!important}svg *:not([data-frame-snap]):not(mask):not(mask *){stroke:transparent!important;fill:transparent!important}';
const seen = e => { if (getComputedStyle(e).visibility === 'hidden') return false; for (let p = e; p; p = p.parentElement) if (+getComputedStyle(p).opacity < .5) return false; return true; };
const shown = (name, clip) => { document.head.append(css); $$('rect[data-frame-snap]').forEach(r => { r.dataset.wasDash = r.getAttribute('stroke-dasharray') || ''; r.removeAttribute('stroke-dasharray'); });
  return { name, clip, frames: $$('rect[data-frame-snap="on"],div[data-classic-selection-frame],[data-frame-line]').filter(seen).map(r => { const b = r.getBoundingClientRect(); return { name: (r.closest('svg') || r).getAttributeNames().find(a => a.startsWith('data-')) || '物件', x: b.left, y: b.top, w: b.width, h: b.height, ...(window.__frameWhy ? { why: window.__frameWhy(r) } : {}) }; }).filter(r => r.w > 4 && r.h > 4) }; };
window.__frameClean = () => { css.remove(); $$('rect[data-frame-snap]').forEach(r => { if (r.dataset.wasDash) r.setAttribute('stroke-dasharray', r.dataset.wasDash); }); };
const boxOf = e => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
if ($('[data-creative-stage]')) {   // 創意拼圖、簡易拼圖
  const st = $('[data-creative-stage]'), b = boxOf(st), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  const wheel = async (k, dx, dy) => { for (let i = 0; i < 60 && Math.abs(window.__abaiViewT().k - k) > 1e-3; i++) { const v = window.__abaiViewT().k, d = -Math.log(k / v) / .002; st.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: cx + dx, clientY: cy + dy, deltaY: d, deltaMode: 0 })); await wait(12); } await wait(420); };
  const zooms = [[1, 0, 0], [1.37, 33, -21], [2.4, -41, 17], [3.13, 12.3, 40.7], [1.81, 5, 5]];
  const spots = i => { const r = $(`[data-photo-cell="${i}"]`).getBoundingClientRect(); return [[.3, .3], [.5, .5], [.2, .7], [.75, .25], [.1, .1], [.9, .9]].map(([x, y]) => [r.left + r.width * x, r.top + r.height * y]); };
  window.__frameStep = async i => {
    if (i === 0) for (const p of spots(0)) { await tap(...p); if (!$('[data-region-selection-frame]')) await tap(...p); if ($('[data-region-selection-frame]')) break; }
    if (i >= zooms.length) return null; await wheel(...zooms[i]);
    return shown(`放大 ${window.__abaiViewT().k.toFixed(2)} 倍`, b);
  };
} else {   // 跨頁拼圖
  const col = () => $$('div').find(e => e.style.getPropertyValue('--preview-scale')), kOf = () => +(col()?.style.getPropertyValue('--preview-scale') || 1), pane = $('[data-grid-preview-viewport]');
  const pb = pane.getBoundingClientRect(), clip = { x: pb.left, y: pb.top, w: pb.width, h: pb.height }, page = () => $('[data-page-id]').getBoundingClientRect();
  const fingers = d => { const b = page(), x = b.left + b.width / 2 + .3, y = b.top + b.height / 2; return [[x - d, y], [x + d, y]]; };
  let at0 = 60;
  const hold = async k => { const k0 = kOf(); touch(pane, 'touchstart', [fingers(at0)[0]]); touch(pane, 'touchstart', fingers(at0)); await wait(30); for (let s = 1; s <= 12; s++) { touch(pane, 'touchmove', fingers(at0 * (1 + (k / k0 - 1) * s / 12))); await wait(20); } await wait(60); };
  const drop = async () => { touch(pane, 'touchend', fingers(at0)); await wait(800); };
  const press = async sel => { let hit = null; for (const el of $$(sel)) { const r = el.getBoundingClientRect(); for (let fy = .1; fy < 1 && !hit; fy += .1) for (let fx = .1; fx < 1 && !hit; fx += .1) { const x = r.left + r.width * fx, y = r.top + r.height * fy; if (y > pb.top + 8 && y < pb.bottom - 8 && x > 8 && x < 422 && at(x, y).closest(sel)) hit = [x, y]; } if (hit) break; } if (!hit) return; const [x, y] = hit, t = at(x, y); ptr(t, 'pointerdown', x, y); touch(t, 'touchstart', [[x, y]]); await wait(40); ptr(t, 'pointerup', x, y); touch(t, 'touchend', [[x, y]]); t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(400); };
  const group = () => $('[data-layout-chrome-motion]'), cellFrame = () => $('[data-cell-selection-frame]');
  const anyFrame = () => $$('div[data-classic-selection-frame],svg[data-classic-selection-frame],[data-layout-selection-frame],[data-cell-selection-frame]').some(seen);
  const tapAt = async (x, y) => { const t = at(x, y); ptr(t, 'pointerdown', x, y); touch(t, 'touchstart', [[x, y]]); await wait(40); ptr(t, 'pointerup', x, y); touch(t, 'touchend', [[x, y]]); t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(300); };
  // 取消選取：點空白；放很大沒有空白時點別的東西（第一下只會取消選取）
  const blank = async () => { for (let n = 0; n < 6 && anyFrame(); n++) { let done = false; for (let y = pb.top + 6; y < pb.bottom && !done; y += 40) for (let x = 6; x < 426 && !done; x += 40) if (!at(x, y).closest('[data-cell-id],[data-floating-id],button')) { await tapAt(x, y); done = true; } if (!done || anyFrame()) await press(n % 2 ? '[data-floating-id="f1"]' : '[data-cell-id]'); } };
  const until = async (sel, ok) => { for (let n = 0; n < 4 && !ok(); n++) await press(sel); };
  const photo = () => { const e = $('div[data-classic-selection-frame="f1"]'); return e && seen(e); };
  const picks = { 照片: () => until('[data-floating-id="f1"]', photo), 整組佈局: () => until('[data-cell-id]', () => group() && !cellFrame()), 格子: () => until('[data-cell-id]', cellFrame) };
  // 有東西被選中時兩指是在縮放那個東西 → 先縮放畫面再選。只有「格子」例外：手指放在別頁時是縮放畫面，框要跟著一直清楚
  const rest = ks => ks.flatMap(k => Object.keys(picks).map((p, i) => [p, k, i === 0]));
  const plan = [...rest([1, 1.31, 1.9, .77]), ...[.93, 1.17, 1.43, 1.06].map(k => ['格子', k, 'live']), ['格子', 0, 'drop'], ...rest([2.6])];
  window.__frameStep = async i => {
    if (i >= plan.length) return null; const [p, k, how] = plan[i];
    if (how === 'drop') { await drop(); return shown(`${p}（剛放手），${kOf().toFixed(2)} 倍`, clip); }
    if (how === 'live') { await until('[data-cell-id]', cellFrame); if (i > 0 && plan[i - 1][2] === 'live') await drop(); await hold(k); return shown(`${p}（手指還按著），${kOf().toFixed(2)} 倍`, clip); }
    await blank(); if (how && k !== 1) { await hold(k); await drop(); } await picks[p]();
    return shown(`${p}，${kOf().toFixed(2)} 倍`, clip);
  };
}
