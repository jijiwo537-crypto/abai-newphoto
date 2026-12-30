/* 離開拼圖要把毛玻璃、馬賽克用的大張貼圖還回去（12/24 實機：回主頁後還佔 45～137MB），而且還完再畫要跟原本一模一樣。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/scene/mask-release.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';
(async () => {
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}), p = await b.newPage();
  await p.goto(`${BASE}creative-scene-parity.html?case=multi-photo`);
  const out = await p.evaluate(async () => {
    const T = await import('/utils/qaGpuTrace.ts'); T.installGpuTrace();
    const M = await import('/utils/backdropMasks.ts'), S = 1600, lines = [];
    const kinds = ['mask-frost', 'mask-mosaic', 'mask-bricks', 'mask-negative', 'mask-monochrome', 'mask-thermal'];
    const base = () => { const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); const q = g.createLinearGradient(0, 0, S, S); q.addColorStop(0, '#f60'); q.addColorStop(1, '#06f'); g.fillStyle = q; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 37 % 360} 80% 50%)`; g.fillRect(i * 131 % S, i * 197 % S, 30, 18); } return c; };
    const read = c => c.getContext('2d').getImageData(0, 0, S, S).data;
    const one = kind => { const c = base(), g = c.getContext('2d'); g.translate(S / 2, S / 2); M.drawBackdropMask(g, kind, 1100, 900, {}); return read(c); };
    const many = () => { const c = base(), g = c.getContext('2d'); M.drawBackdropMaskBatch(g, kinds.slice(0, 3).map((kind, i) => ({ kind, w: 900, h: 700, settings: {}, matrix: new DOMMatrix([1, 0, 0, 1, 600 + i * 200, 600 + i * 200]), opacity: 1 }))); return read(c); };
    const all = () => [...kinds.map(one), many()], diff = (a, z) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - z[i])); return m; };
    const plain = read(base()), first = all(), held = T.gpuTraceMB();
    M.trimBackdropMasks(); const after = T.gpuTraceMB(), again = all();
    M.trimBackdropMasks(); M.trimBackdropMasks(); const third = all();
    return { held, after, drawn: first.map(x => diff(x, plain)), d2: first.map((x, i) => diff(x, again[i])), d3: first.map((x, i) => diff(x, third[i])), err: M.backdropMaskDiagnostics.lastError, gpu: M.backdropMaskDiagnostics.gpuFrames, cpu: M.backdropMaskDiagnostics.cpuFrames };
  });
  await b.close();
  const ok = [[out.gpu > 0 && out.cpu === 0 && !out.err, `真的由顯示卡畫（${out.gpu} 次、備援 ${out.cpu} 次${out.err ? '，' + out.err : ''}）`], [out.drawn.every(v => v > 20), `六種遮罩＋三個疊在一起都有畫出來（${out.drawn.join('/')}）`],
    [out.held > 15 && out.after <= 1, `貼圖 ${out.held}MB → 離開後 ${out.after}MB（要 ≤1）`], [[...out.d2, ...out.d3].every(v => v === 0), `還完再畫跟原本一樣（最大差 ${Math.max(...out.d2, ...out.d3)}）`]];
  ok.forEach(([g, t]) => console.log(`${g ? '✓' : '✗'} ${t}`)); console.log(ok.every(x => x[0]) ? '毛玻璃釋放：都過' : '毛玻璃釋放：有沒過'); process.exit(ok.every(x => x[0]) ? 0 : 1);
})();
