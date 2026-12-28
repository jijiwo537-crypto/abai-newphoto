/* 選中的物件自己一個圖層（見 object-lift.sh）：這一頁的每個物件各比三次 ——
   ① 三層疊起來＝整張（逐點比）；② 放大、③ 縮小再轉角度後，圖層變形出來的樣子＝重新畫的樣子。
   ②③ 容許邊緣落在相鄰 1 個像素（重新取樣一定會有的抗鋸齒差別）：這一點的顏色在對方附近 3×3 的範圍內就算一樣 */
const q = window.__abaiCreativeProbe, L = q.lift, S = q.state(), W = q.canvas().width, H = q.canvas().height, scale = q.previewScale(), all = S.objects.slice(), out = [];
const page = q.offsets(), u = W / page.cw;
const pix = c => copy(c).getContext('2d', { colorSpace: 'display-p3' }).getImageData(0, 0, W, H).data;
const copy = c => { const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; t.getContext('2d', { colorSpace: 'display-p3' }).drawImage(c, 0, 0); return t; };
const diff = (a, b, near) => { let m = 0, n = 0, at = ''; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = (y * W + x) * 4; let d = 0; for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a[i + k] - b[i + k])); if (d <= 24) { if (d > m) m = d; continue; }
  if (near) { d = 0; for (let k = 0; k < 3; k++) { let lo = 255, hi = 0; for (let v = -1; v <= 1; v++) for (let h = -1; h <= 1; h++) { const z = b[i + k + (v * W + h) * 4]; if (z < lo) lo = z; if (z > hi) hi = z; } d = Math.max(d, lo - a[i + k], a[i + k] - hi); } }
  if (d > m) { m = d; at = x + ',' + y; } if (d > 24) n++; } return [m, n, at]; };
const put = (below, part, above, o, now) => { const t = copy(below), g = t.getContext('2d', { colorSpace: 'display-p3' }); g.imageSmoothingQuality = 'high'; const cx = (o.x + o.w / 2) * u, cy = (o.y + o.h / 2) * u, k = now ? now.k : 1, r = now ? (now.rot - (o.rot || 0)) * Math.PI / 180 : 0;
  g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.translate(cx, cy); g.rotate(r); g.scale(k, k); g.translate(-cx, -cy); g.drawImage(part.c, part.at[0] * W, part.at[1] * H, part.at[2] * W, part.at[3] * H); g.restore(); if (above) g.drawImage(above.c, 0, 0); return t; };
for (const o of all) {
  const row = { id: o.kind || (o.text ? `文字${o.id}` : o.type), why: L.block(o.id) }; out.push(row); if (row.why) continue;
  try {
    L.put(all); const base = L.below(o.id); if (!base) { row.why = '底下那層留不下來'; continue; }
    const below = copy(base), t0 = performance.now(), one = L.paint(o.id, 'object', scale), above = all.findIndex(z => z.id === o.id) < all.length - 1 ? L.paint(o.id, 'above', scale) : null; row.ms = Math.round(performance.now() - t0);
    if (!one) { row.why = '物件畫不出來'; continue; }
    q.paint(); row.flat = diff(pix(q.canvas()), pix(put(below, one, above, o)), false);
    const vary = L.varies(o.id), more = Math.min(4, 2048 / Math.max(one.c.width, one.c.height)), big = !vary && more > 1.15 ? L.paint(o.id, 'object', scale * more) : null; row.big = big ? `${big.c.width}x${big.c.height}` : '';
    row.area = o.w * o.h * u * u;
    for (const [name, k, rot] of [['up', 1.6, o.rot || 0], ['turn', .6, (o.rot || 0) + 25]]) {
      const next = { ...o, ...L.pinch(o.id, k, rot) }; L.put(all.map(z => z.id === o.id ? next : z)); q.paint(); const want = pix(q.canvas()); L.put(all);
      const live = vary ? L.paint(o.id, 'object', scale, k, rot) : null;   // 縮放途中重畫的那張
      row[name] = diff(want, pix(put(below, live || big || one, above, o, live ? undefined : { k, rot })), true); if (live) live.c.width = live.c.height = 0;
    }
    for (const c of [below, one.c, above?.c, big?.c]) if (c) c.width = c.height = 0;
  } catch (e) { row.why = '出錯 ' + e.message; }
}
L.put(all); q.paint(); return JSON.stringify({ pages: window.__abaiPages, size: `${W}x${H}`, rows: out });
