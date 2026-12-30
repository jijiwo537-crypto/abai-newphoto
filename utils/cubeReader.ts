/* 邊讀邊算的 .cube 讀取器：檔案一段一段丟進來，不必整個放進記憶體。
   ‧ 2～64 階：照原樣收下（跟以前逐位元一樣）
   ‧ 65～256 階：直接換算成 App 用的 64 階。每讀到一個點就把它依距離分給用得到它的格子（三線性），
     所以不管檔案多大，記憶體都只用 64 階那一份。129 階實測：跟原檔平均差 0.018／255、99.9% 的顏色差 0.4 以內 */
export const LUT_GRID = 64, CUBE_MAX = 256;
const MANY = '請選擇 2～256 階的完整 3D .cube 濾鏡';

export class CubeReader {
  private tail = '';
  private decoder = new TextDecoder();
  private size = 0;
  private min = [0, 0, 0];
  private max = [1, 1, 1];
  private count = 0;
  private exact: Float64Array | null = null;   // 64 階以下
  private sum: Float64Array | null = null;     // 超過 64 階：64 階的累加
  private share: { to: number[]; by: number[] }[][] = [];

  push(bytes: Uint8Array) { this.text(this.decoder.decode(bytes, { stream: true })); }
  text(part: string) {
    const all = this.tail + part;
    let from = 0;
    for (;;) {
      const end = all.indexOf('\n', from);
      if (end < 0) break;
      this.line(all.slice(from, end)); from = end + 1;
    }
    this.tail = all.slice(from);
    if (this.tail.length > 4096) throw new Error('濾鏡資料格式不完整');
  }

  private line(raw: string) {
    const hash = raw.indexOf('#'), line = (hash < 0 ? raw : raw.slice(0, hash)).trim();
    if (!line) return;
    const parts = line.split(/\s+/), first = line.charCodeAt(0);
    if (!(first >= 48 && first <= 57) && first !== 45 && first !== 43 && first !== 46) {
      const tag = parts[0].toUpperCase(), nums = parts.slice(1).map(Number);
      if (tag === 'LUT_3D_SIZE') { if (this.count) throw new Error(MANY); this.size = nums[0]; this.exact = this.sum = null; }
      else if (tag === 'LUT_1D_SIZE') throw new Error('目前只支援 3D .cube 濾鏡');
      else if (tag === 'DOMAIN_MIN' && nums.length === 3) this.min = nums;
      else if (tag === 'DOMAIN_MAX' && nums.length === 3) this.max = nums;
      else if (tag === 'LUT_3D_INPUT_RANGE' && nums.length === 2) { this.min = [nums[0], nums[0], nums[0]]; this.max = [nums[1], nums[1], nums[1]]; }
      return;
    }
    if (parts.length < 3) throw new Error('濾鏡資料格式不完整');
    const r = Number(parts[0]), g = Number(parts[1]), b = Number(parts[2]);
    if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) throw new Error('濾鏡包含無效色彩數值');
    this.point(r, g, b);
  }

  private begin() {
    const n = this.size;
    if (!Number.isInteger(n) || n < 2 || n > CUBE_MAX) throw new Error(MANY);
    if (this.min.some((v, i) => !Number.isFinite(v) || !Number.isFinite(this.max[i]) || this.max[i] <= v)) throw new Error('濾鏡的輸入範圍無效');
    if (n <= LUT_GRID) { this.exact = new Float64Array(n ** 3 * 3); return; }
    this.sum = new Float64Array(LUT_GRID ** 3 * 3);
    // 每個軸：原檔第 i 格要分給 64 階的哪幾格、各分多少
    this.share = [0, 1, 2].map(c => {
      const list = Array.from({ length: n }, () => ({ to: [] as number[], by: [] as number[] }));
      for (let t = 0; t < LUT_GRID; t++) {
        const at = Math.max(0, Math.min(n - 1, (t / (LUT_GRID - 1) - this.min[c]) / (this.max[c] - this.min[c]) * (n - 1))), lo = Math.min(n - 2, Math.floor(at)), w = at - lo;
        if (w < 1) { list[lo].to.push(t); list[lo].by.push(1 - w); }
        if (w > 0) { list[lo + 1].to.push(t); list[lo + 1].by.push(w); }
      }
      return list;
    });
  }

  private point(r: number, g: number, b: number) {
    if (!this.exact && !this.sum) this.begin();
    const n = this.size, i = this.count++;
    if (i >= n * n * n) throw new Error(MANY);
    if (this.exact) { const p = i * 3; this.exact[p] = r; this.exact[p + 1] = g; this.exact[p + 2] = b; return; }
    const R = this.share[0][i % n], G = this.share[1][Math.floor(i / n) % n], B = this.share[2][Math.floor(i / (n * n))], out = this.sum!;
    r = r < 0 ? 0 : r > 1 ? 1 : r; g = g < 0 ? 0 : g > 1 ? 1 : g; b = b < 0 ? 0 : b > 1 ? 1 : b;
    for (let z = 0; z < B.to.length; z++) for (let y = 0; y < G.to.length; y++) {
      const row = (B.to[z] * LUT_GRID + G.to[y]) * LUT_GRID, wy = B.by[z] * G.by[y];
      for (let x = 0; x < R.to.length; x++) { const p = (row + R.to[x]) * 3, w = wy * R.by[x]; out[p] += r * w; out[p + 1] += g * w; out[p + 2] += b * w; }
    }
  }

  finish(): { data: Uint8ClampedArray; size: number } {
    this.text(this.decoder.decode());
    if (this.tail) { const last = this.tail; this.tail = ''; this.line(last); }
    const n = this.size;
    if (!this.count || this.count !== n ** 3) throw new Error(MANY);
    const to8 = (v: Float64Array) => { const o = new Uint8ClampedArray(v.length); for (let i = 0; i < v.length; i++) o[i] = Math.round(Math.max(0, Math.min(1, v[i])) * 255); return o; };
    if (this.sum) return { data: to8(this.sum), size: LUT_GRID };
    const source = to8(this.exact!), { min, max } = this;
    if (min.every(v => v === 0) && max.every(v => v === 1)) return { data: source, size: n };
    // 將非標準輸入範圍重新取樣成編輯器使用的 0～1 網格。
    const data = new Uint8ClampedArray(source.length);
    const at = (r: number, g: number, b: number, c: number) => source[((b * n + g) * n + r) * 3 + c];
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
      const xyz = [r, g, b].map((v, c) => Math.max(0, Math.min(n - 1, ((v / (n - 1) - min[c]) / (max[c] - min[c])) * (n - 1))));
      const lo = xyz.map(Math.floor), hi = xyz.map(v => Math.min(n - 1, Math.ceil(v))), t = xyz.map((v, c) => v - lo[c]);
      for (let c = 0; c < 3; c++) {
        let total = 0;
        for (let dz = 0; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++)
          total += at(dx ? hi[0] : lo[0], dy ? hi[1] : lo[1], dz ? hi[2] : lo[2], c)
            * (dx ? t[0] : 1 - t[0]) * (dy ? t[1] : 1 - t[1]) * (dz ? t[2] : 1 - t[2]);
        data[((b * n + g) * n + r) * 3 + c] = Math.round(total);
      }
    }
    return { data, size: n };
  }
}

const STEP = 4 * 1024 * 1024;
/** 一次 4MB：網頁選的檔案切段讀；手機選的檔案請原生只給那一段 */
export async function readCube(from: Blob | string): Promise<{ data: Uint8ClampedArray; size: number }> {
  const reader = new CubeReader();
  if (typeof from !== 'string') {
    for (let at = 0; at < from.size; at += STEP) reader.push(new Uint8Array(await from.slice(at, at + STEP).arrayBuffer()));
    return reader.finish();
  }
  for (let at = 0, total = Infinity; at < total;) {
    const end = Math.min(at + STEP, total) - 1, res = await fetch(from, { headers: { Range: `bytes=${at}-${end}` } });
    if (!res.ok) throw new Error('無法讀取濾鏡檔');
    const bytes = new Uint8Array(await res.arrayBuffer()), known = Number(res.headers.get('Content-Range')?.split('/')[1]);
    reader.push(bytes);
    if (!(known > 0)) { if (at === 0) break; throw new Error('無法讀取濾鏡檔'); }   // 沒有分段：第一次就是整份
    total = known; if (!bytes.length) throw new Error('無法讀取濾鏡檔'); at += bytes.length;
  }
  return reader.finish();
}
