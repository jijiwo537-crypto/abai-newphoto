/* 「專業」仿色改由手機顯示卡算（ABAIColorMatch.swift）：權重從 fwd.onnx 的目錄讀，往回也用同一份。
   換了模型檔、名稱或形狀不合，手機就會退回要三十幾秒的網頁版 → 這裡照 ONNX 的格式真的走一遍，逐一核對 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = name => {
  const file = fs.readFileSync(`public/models/cap/${name}.onnx`);
  const varint = at => { let v = 0, s = 1; for (;;) { const b = file[at++]; v += (b & 127) * s; s *= 128; if (b < 128) return [v, at]; } };
  const fields = (at, end) => { const out = []; while (at < end) { let k; [k, at] = varint(at); const f = k >>> 3, t = k & 7;
    if (t === 2) { let n; [n, at] = varint(at); out.push([f, at, at + n]); at += n; } else if (t === 0) { let v; [v, at] = varint(at); out.push([f, -1, v]); } else if (t === 5) { out.push([f, at, at + 4]); at += 4; } else if (t === 1) { out.push([f, at, at + 8]); at += 8; } else throw new Error('格式不對'); } return out; };
  const graph = fields(0, file.length).find(([f]) => f === 7), out = new Map();
  for (const [f, a, b] of fields(graph[1], graph[2])) { if (f !== 5) continue; const t = fields(a, b), dims = t.filter(x => x[0] === 1).flatMap(x => { if (x[1] < 0) return [x[2]]; const o = []; let p = x[1]; while (p < x[2]) { let v; [v, p] = varint(p); o.push(v); } return o; });
    const nm = t.find(x => x[0] === 8), raw = t.find(x => x[0] === 9), kind = t.find(x => x[0] === 2)[2]; out.set(file.toString('utf8', nm[1], nm[2]).replace(/_fp16$/, ''), { dims, kind, raw: raw && file.subarray(raw[1], raw[2]) }); }
  return out;
};
const fwd = read('fwd'), inv = read('inv'), width = i => i < 10 ? [16, 4, 16] : i === 10 ? [16, 16, 64] : i < 20 ? [64, 16, 64] : i === 20 ? [64, 64, 256] : [256, 64, 256];
test('每一塊的三層卷積：名稱、形狀、大小都跟顯示卡版要的一樣', () => {
  const blocks = [...Array.from({ length: 30 }, (_, i) => [`m.stack.${i}`, ...width(i)]), ...[0, 1].map(i => [`m.channel_reduction.block_list.${i}`, 256, 64, 256])];
  let n = 0;
  for (const [name, i, m, o] of blocks) for (const [layer, a, b] of [['conv.1', i, m], ['conv.4', m, m], ['conv.7', m, o]]) {
    const W = fwd.get(`${name}.${layer}.weight`), B = fwd.get(`${name}.${layer}.bias`);
    assert.deepEqual(W?.dims, [b, a, 3, 3], `${name}.${layer}`); assert.deepEqual(B?.dims, [b], `${name}.${layer}`);
    for (const t of [W, B]) { assert.ok(t.kind === 1 || t.kind === 10); assert.equal(t.raw.length, t.dims.reduce((x, y) => x * y, 1) * (t.kind === 10 ? 2 : 4)); n++; }
  }
  assert.equal(n, fwd.size);
});
test('往回用的權重跟往前是同一份（顯示卡版只讀 fwd.onnx）', () => { assert.equal(inv.size, fwd.size); for (const [k, v] of fwd) assert.ok(inv.get(k)?.raw.equals(v.raw), k); });
test('顯示卡版的寬度表、通道數跟這裡一致', () => {
  const swift = fs.readFileSync('ios/App/App/ABAIColorMatch.swift', 'utf8');
  assert.match(swift, /i < 10 \? \(16, 4, 16\) : i == 10 \? \(16, 16, 64\) : i < 20 \? \(64, 16, 64\) : i == 20 \? \(64, 64, 256\) : \(256, 64, 256\)/);
  assert.match(fs.readFileSync('utils/nativeColorMatch.ts', 'utf8'), /p\.w % 4 \|\| p\.h % 4/);
});
