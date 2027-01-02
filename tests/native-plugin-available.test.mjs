import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const read = dir => readdirSync(root + dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? read(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [readFileSync(`${root}${dir}/${e.name}`, 'utf8')] : []);

test('網頁端用 nativePlugin 拿的每個原生外掛都要有 available，不然手機上會一直當成沒有', () => {
  const used = new Set([...read('utils'), ...read('components')].flatMap(s => [...s.matchAll(/nativePlugin(?:<[^(]*>)?\('(\w+)'/g)].map(m => m[1])));
  const swift = readdirSync(`${root}ios/App/App`).filter(f => f.endsWith('.swift')).map(f => readFileSync(`${root}ios/App/App/${f}`, 'utf8'));
  assert.ok(used.size > 8);
  for (const name of used) {
    const src = swift.find(s => s.includes(`jsName = "${name}"`));
    assert.ok(src, `${name} 沒有原生實作`);
    assert.match(src, /name: "available"/, `${name} 沒登記 available`);
    assert.match(src, /@objc func available\(/, `${name} 沒寫 available`);
  }
});
