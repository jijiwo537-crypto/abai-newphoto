/* 影片縮小清不清楚（1/2 使用者：影片縮很小會糊、有鋸齒）：看條紋影片縮小之後的樣子。
   細條紋那一半理想是均勻的灰，起伏＝鋸齒；粗條紋那一半要看得清楚，對比＝細節有沒有留下來 */
export type Stripes = { jag: number; keep: number; w: number; h: number };
/** a：一塊影片的 RGBA。四周和最上面會動的那一條不看 */
export function readStripes(a: ArrayLike<number>, w: number, h: number): Stripes {
  const y0 = Math.ceil(h * .12) + 1, y1 = Math.floor(h * .94), at = (x: number, y: number) => { const i = (y * w + x) * 4; return a[i] * .2126 + a[i + 1] * .7152 + a[i + 2] * .0722; };
  const dev = (l: number, r: number) => { let s = 0, q = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = Math.ceil(l); x < Math.floor(r); x++) { const v = at(x, y); s += v; q += v * v; n++; } return n ? Math.sqrt(Math.max(0, q / n - (s / n) ** 2)) : 0; };
  return { jag: dev(w * .05, w * .46), keep: dev(w * .54, w * .95), w, h };
}
export const tellStripes = (s: Stripes) => `鋸齒起伏 ${s.jag.toFixed(1)}、細節對比 ${s.keep.toFixed(0)}（${s.w}×${s.h} 像素）`;
/** 做得好：細條紋幾乎是均勻的灰、粗條紋的對比還在 */
export const goodStripes = (s: Stripes) => s.jag < 9 && s.keep > 38;
export const stripeClip = async (qa: any, seconds = 3): Promise<File> => { const { nativeVideoFile } = await import('./nativeBridge') as any; return nativeVideoFile({ path: (await qa.hdrClip({ stripes: true, seconds })).path, name: 'stripes.mp4', type: 'video/mp4' }); };
/** 螢幕上真的看到的那一塊（CSS 座標） */
export const grabStripes = async (qa: any, r: { left: number; top: number; width: number; height: number }) => { const g = await qa.screenGrab({ key: 'stripes', x: r.left, y: r.top, w: r.width, h: r.height, hd: true, pixels: true, real: true }); return readStripes(Uint8Array.from(atob(g.px), c => c.charCodeAt(0)), g.w, g.h); };
/** 成品影片裡的那一塊（0–1 的比例） */
export async function fileStripes(file: Blob | HTMLVideoElement, box: number[], sleep: (ms: number) => Promise<unknown>) {
  const mine = !(file instanceof HTMLVideoElement), v = mine ? document.createElement('video') : file, u = mine ? URL.createObjectURL(file as Blob) : '';
  if (mine) { v.muted = true; v.playsInline = true; v.src = u; await new Promise(ok => { v.onloadeddata = ok; v.onerror = ok; setTimeout(ok, 8000); }); }
  try {
    v.muted = true; await v.play().catch(() => {}); await sleep(600); v.pause(); await sleep(250);
    const W = v.videoWidth, H = v.videoHeight, x = Math.round(box[0] * W), y = Math.round(box[1] * H), w = Math.round(box[2] * W), h = Math.round(box[3] * H), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingEnabled = false;
    for (let i = 0; i < 6; i++) { g.drawImage(v, x, y, w, h, 0, 0, w, h); const s = readStripes(g.getImageData(0, 0, w, h).data, w, h); if (s.keep > 3 || i === 5) return s; await v.play().catch(() => {}); await sleep(300); v.pause(); await sleep(150); }
    return null;
  } finally { if (mine) { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); } }
}
