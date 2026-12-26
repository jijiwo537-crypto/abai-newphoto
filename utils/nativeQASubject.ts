/* 專業測試：藝術效果 ASCII 的範圍「主題」（iOS 原生主體辨識）。
   照片是畫出來的：木桌上一顆有明暗的紅蘋果，位置固定，所以知道哪裡該有字、哪裡不該有 */
export const APPLE = { cx: .5, cy: .55, r: .24 };
export async function applePhoto(w = 3000, h = 4000): Promise<File> {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  const wall = g.createLinearGradient(0, 0, 0, h * .6); wall.addColorStop(0, '#cfd6d8'); wall.addColorStop(1, '#aeb7ba'); g.fillStyle = wall; g.fillRect(0, 0, w, h);
  const desk = g.createLinearGradient(0, h * .6, 0, h); desk.addColorStop(0, '#a98a66'); desk.addColorStop(1, '#7d6143'); g.fillStyle = desk; g.fillRect(0, h * .6, w, h * .4);
  g.strokeStyle = 'rgba(70,45,25,.25)'; g.lineWidth = w / 400; for (let i = 0; i < 14; i++) { const y = h * (.62 + i * .028); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * .3, y + h * .01, w * .6, y - h * .01, w, y); g.stroke(); }
  const x = w * APPLE.cx, y = h * APPLE.cy, r = w * APPLE.r;
  g.save(); g.filter = `blur(${w / 60}px)`; g.fillStyle = 'rgba(30,15,5,.6)'; g.beginPath(); g.ellipse(x + r * .1, y + r * .95, r * .95, r * .2, 0, 0, 7); g.fill(); g.restore();
  const skin = g.createRadialGradient(x - r * .35, y - r * .4, r * .05, x, y, r * 1.1); skin.addColorStop(0, '#ff8d76'); skin.addColorStop(.35, '#d92a25'); skin.addColorStop(.8, '#8e0f14'); skin.addColorStop(1, '#4c060b');
  g.fillStyle = skin; g.beginPath(); g.moveTo(x, y - r * .78); g.bezierCurveTo(x + r * .5, y - r * 1.15, x + r * 1.15, y - r * .7, x + r, y); g.bezierCurveTo(x + r * .9, y + r * .75, x + r * .45, y + r * 1.05, x, y + r * .92);
  g.bezierCurveTo(x - r * .45, y + r * 1.05, x - r * .9, y + r * .75, x - r, y); g.bezierCurveTo(x - r * 1.15, y - r * .7, x - r * .5, y - r * 1.15, x, y - r * .78); g.fill();
  g.strokeStyle = '#4a2f1a'; g.lineWidth = r * .08; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y - r * .72); g.quadraticCurveTo(x + r * .04, y - r * 1.05, x + r * .16, y - r * 1.25); g.stroke();
  g.fillStyle = '#4e8a35'; g.beginPath(); g.ellipse(x + r * .42, y - r * 1.12, r * .3, r * .12, -.35, 0, 7); g.fill();
  const b = await new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', .94)); c.width = c.height = 0;
  return new File([b!], 'qa-apple.jpg', { type: 'image/jpeg' });
}
/** 主體裡面、外面各有多少比例的格子有變化。d＝同樣大小的兩張圖 */
export function subjectSplit(changed: (x: number, y: number) => boolean, w: number, h: number) {
  let inHit = 0, inAll = 0, outHit = 0, outAll = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - w * APPLE.cx, y - h * APPLE.cy) / (w * APPLE.r), hit = changed(x, y);
    if (d < .8) { inAll++; if (hit) inHit++; } else if (d > 1.7) { outAll++; if (hit) outHit++; }
  }
  return { inside: inHit / Math.max(1, inAll), outside: outHit / Math.max(1, outAll) };
}
