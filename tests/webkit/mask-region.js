/* 毛玻璃／馬賽克／玻璃磚…「只搬遮罩那一塊」跟「整張搬」要一樣：全部種類 × 形狀 × 角度 × 位置，單一、連續多個、直接用照片三種畫法。
   也順便量兩種做法各花多久。用法見 mask-region.sh */
const { drawBackdropMask, drawBackdropMaskBatch, backdropMaskDiagnostics: D } = await import('/utils/backdropMasks.ts');
const { get2dWide } = await import('/utils/colorSpace.ts');
const S = 1200, make = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/* 底圖：漸層＋細線＋文字＋硬邊色塊 */
const base = make(), bg = get2dWide(base); { const g = bg.createLinearGradient(0, 0, S, S); g.addColorStop(0, '#1b6ef3'); g.addColorStop(.5, '#ffe08a'); g.addColorStop(1, '#c2185b'); bg.fillStyle = g; bg.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { bg.fillStyle = `hsl(${rnd() * 360} 80% ${20 + rnd() * 60}%)`; bg.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 26, 2 + rnd() * 26); }
  bg.fillStyle = '#fff'; bg.font = 'bold 64px sans-serif'; for (let y = 80; y < S; y += 140) bg.fillText('ABAI 文字細節 0123', 40, y); }
const run = (whole, paint) => { D.whole = whole; const c = make(), g = get2dWide(c); g.drawImage(base, 0, 0); const n = D.regions; paint(g); const px = g.getImageData(0, 0, S, S).data; D.whole = false; return [px, D.regions - n]; };
const diff = (a, b, W = S, H = S) => { let m = 0, n = 0; for (let y = 0; y < H; y++) for (let i = y * S * 4, e = i + W * 4; i < e; i++) { const d = Math.abs(a[i] - b[i]); if (d > m) m = d; if (d > 1) n++; } return [m, n]; };
const at = (g, x, y, r) => { g.setTransform(1, 0, 0, 1, 0, 0); g.translate(x, y); g.rotate(r * Math.PI / 180); return g.getTransform(); };
const out = { cases: 0, used: 0, worst: [0, 0, ''], bad: [] };
const check = (name, paint, other = paint, W = S, H = S) => { const [a] = run(true, paint), [b, used] = run(false, other), [m, n] = diff(a, b, W, H); out.cases++; out.used += used ? 1 : 0; if (m > out.worst[0]) out.worst = [m, n, name]; if (n > 12) out.bad.push([name, m, n]); };   // 馬賽克格線剛好壓在像素正中間時，那一點歸哪一格看小數點最後一位 → 容許 12 點
const kinds = ['mask-frost', 'mask-mosaic', 'mask-bricks', 'mask-negative', 'mask-negative-mono', 'mask-monochrome', 'mask-thermal'], places = [[330, 410, 0], [600, 600, 17], [90, 1130, -33], [1150, 200, 61], [903, 877, 8]];
for (const kind of kinds) for (const shape of ['square', 'circle', 'star']) for (const [x, y, r] of places) {
  const w = 180 + Math.round(rnd() * 260), h = 150 + Math.round(rnd() * 260), set = { maskShape: shape, maskAmount: kind.includes('frost') ? 20 + rnd() * 80 : 60 + rnd() * 40, maskCells: 6 + Math.round(rnd() * 30), maskRefract: 100 };
  check(`單一 ${kind} ${shape} ${w}x${h} @${x},${y},${r}°`, g => { at(g, x, y, r); drawBackdropMask(g, kind, w, h, set); g.setTransform(1, 0, 0, 1, 0, 0); });
}
check('單一 mask-frost-feather', g => { at(g, 500, 640, 12); drawBackdropMask(g, 'mask-frost-feather', 360, 300, { maskFeather: 40, maskAmount: 60 }); g.setTransform(1, 0, 0, 1, 0, 0); });
for (let k = 0; k < 14; k++) {
  const cx = 150 + rnd() * 700, cy = 150 + rnd() * 700, layers = Array.from({ length: 2 + k % 3 }, () => { const kind = kinds[Math.floor(rnd() * kinds.length)]; return { kind, w: 120 + rnd() * 240, h: 120 + rnd() * 240, x: cx + rnd() * 260, y: cy + rnd() * 260, r: rnd() * 90 - 45, opacity: k % 2 ? 1 : .6, settings: { maskShape: ['square', 'circle', 'star'][Math.floor(rnd() * 3)], maskAmount: 30 + rnd() * 60, maskCells: 5 + Math.round(rnd() * 25), maskRefract: 100 } }; });
  const mats = g => layers.map(l => ({ kind: l.kind, w: l.w, h: l.h, settings: l.settings, opacity: l.opacity, matrix: at(g, l.x, l.y, l.r) }));
  check(`連續 ${layers.map(l => l.kind.slice(5)).join('＋')}`, g => { const m = mats(g); g.setTransform(1, 0, 0, 1, 0, 0); drawBackdropMaskBatch(g, m); });
  /* 捏合時畫布有預留空間：只有左上那塊有畫面、其他是透明。答案＝整張算，只比有畫面的那塊 */
  const spare = lim => g => { const m = mats(g); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(1000, 0, 200, S); g.clearRect(0, 900, S, 300); drawBackdropMaskBatch(g, m, undefined, lim); };
  check(`連續（只用左上 1000×900）${layers.length} 個`, spare(undefined), spare({ w: 1000, h: 900 }), 1000, 900);
  check(`連續（直接用照片）${layers.length} 個`, g => { const m = mats(g); g.setTransform(1, 0, 0, 1, 0, 0); drawBackdropMaskBatch(g, m, [{ source: base, key: 'b', rect: [-60.5, -40.25, S * 1.1, S * 1.1], uv: [0, 0, 1, 1], clip: [0, 0, S, S] }]); });
}
const time = whole => { D.whole = whole; const c = make(), g = get2dWide(c), t = []; for (let i = 0; i < 24; i++) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(base, i % 3, 0); const a = performance.now(); const m = [at(g, 420, 420, 8), at(g, 560, 640, -6)]; g.setTransform(1, 0, 0, 1, 0, 0); g.getImageData(0, 0, 1, 1); const b = performance.now(); drawBackdropMaskBatch(g, [{ kind: 'mask-frost', w: 360, h: 300, settings: {}, matrix: m[0], opacity: 1 }, { kind: 'mask-negative', w: 240, h: 200, settings: {}, matrix: m[1], opacity: 1 }]); g.getImageData(0, 0, 1, 1); t.push(performance.now() - b); void a; } D.whole = false; t.sort((x, y) => x - y); return +t[12].toFixed(1); };
out.ms = { 整張: time(true), 只搬一塊: time(false) }; out.err = D.lastError; out.cpu = D.cpuFrames;
return JSON.stringify(out);
