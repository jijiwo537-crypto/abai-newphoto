/* 線稿模型改由手機顯示卡算（ABAILineArt.swift）：權重直接讀 line-art.onnx 裡固定的位置。
   換了模型檔、位置沒跟著改就會算出亂七八糟的線 → 這裡照 ONNX 的格式真的走一遍檔案，逐一核對名稱、形狀、起點 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const file = fs.readFileSync('public/models/line-art.onnx'), swift = fs.readFileSync('ios/App/App/ABAILineArt.swift', 'utf8');
const varint = at => { let v = 0, s = 1; for (;;) { const b = file[at++]; v += (b & 127) * s; s *= 128; if (b < 128) return [v, at]; } };
/** 走一層 protobuf：回傳 [欄位號碼, 內容起點, 內容終點或數值] */
const fields = (at, end) => { const out = []; while (at < end) { let k; [k, at] = varint(at); const f = k >>> 3, t = k & 7;
  if (t === 2) { let n; [n, at] = varint(at); out.push([f, at, at + n]); at += n; } else if (t === 0) { let v; [v, at] = varint(at); out.push([f, -1, v]); } else if (t === 5) { out.push([f, at, at + 4]); at += 4; } else if (t === 1) { out.push([f, at, at + 8]); at += 8; } else throw new Error('格式不對'); } return out; };
const graph = fields(0, file.length).find(([f]) => f === 7), weights = new Map();
for (const [f, a, b] of fields(graph[1], graph[2])) { if (f !== 5) continue; const t = fields(a, b), dims = t.filter(x => x[0] === 1).flatMap(x => { if (x[1] < 0) return [x[2]]; const o = []; let p = x[1]; while (p < x[2]) { let v; [v, p] = varint(p); o.push(v); } return o; });
  const name = t.find(x => x[0] === 8), raw = t.find(x => x[0] === 9); weights.set(file.toString('utf8', name[1], name[2]), { dims, at: raw?.[1], bytes: raw ? raw[2] - raw[1] : 0 }); }
test('權重表的每一層都跟模型檔對得上', () => {
  assert.equal(Number(swift.match(/fileSize = ([\d_]+)/)[1].replaceAll('_', '')), file.length);
  const table = [...swift.matchAll(/"(model[\w.]+)": \[(\d+), (\d+), (\d+), (\d+), (\d+)\]/g)]; assert.equal(table.length, 12);
  for (const [, name, o, i, k, w, b] of table) {
    const W = weights.get(`${name}.weight`), B = weights.get(`${name}.bias`);
    assert.deepEqual(W.dims, [+o, +i, +k, +k], name); assert.equal(W.at, +w, name); assert.equal(W.bytes, o * i * k * k * 4, name); assert.equal(B.at, +b, name);
  }
});
