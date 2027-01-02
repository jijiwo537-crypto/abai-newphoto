import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { packTemplate, readTemplate, EMPTY_CELL } from '../utils/layoutShare.ts';
const photo = { id: 'p', src: 'blob:secret-1', origSrc: 'capacitor://localhost/_capacitor_file_/var/secret-2.heic', x: 10, y: 20, width: 120, height: 90, scale: 1.3, rotation: 15, imgRadius: 20, imgStrokeWidth: 3, fx: { lut: 'F1', contrast: 12 }, geo: { zoom: 2 }, mo: { kind: 'jelly' } };
const draft = () => ({ coordinateVersion: 2, pageWidth: 375, selectedRatio: '3:4', isLandscape: false, brushStrokes: [{ id: 'b', points: [{ x: 1, y: 2 }] }],
  pages: [{ id: 'page-1', bgColor: '#abcdef', pattern: { kind: 'dot' }, layouts: [{ id: 'l', templateIndex: 1, t: { x: 0, y: 0, scale: 1 }, z: 0, gap: 4, radius: 8, images: [{ id: 'c', url: 'idb:secret-3', file: new File(['secret-4'], 'secret-5.jpg'), zoom: 2, offsetX: 9, offsetY: 9, rotation: 90, imgRadius: 30, naturalWidth: 4032 }] }] }],
  floatingImages: [photo, { ...photo, id: 'v', isVideo: true, src: 'file:///secret-6.mov', poster: 'data:image/png;base64,secret7' }, { id: 't', src: '', text: 'https://我的網址', x: 1, y: 1, width: 50, height: 20, scale: 1, rotation: 0 },
    { id: 'pola', src: '', shape: 'frame-polaroid', x: 1, y: 1, width: 50, height: 60, scale: 1, rotation: 0, shapeFrameOpts: { fmt: 'mini', imageSrc: 'blob:secret-8', cells: [{ imageSrc: 'layout-file:a/secret-9', other: 'blob:secret-10' }] } }] });
test('範本裡沒有任何照片、影片、檔名或路徑', () => { const t = packTemplate(draft()); assert.doesNotMatch(t, /secret|blob:|idb:|data:|file:|_capacitor_file_/); assert.ok(t.length < 4000); });
test('照片、影片的地方：一樣的位置、大小、角度、圓角、外框、動畫', () => {
  const d = readTemplate(packTemplate(draft()));
  for (const i of [0, 1]) { const s = d.floatingImages[i]; for (const k of ['x', 'y', 'width', 'height', 'scale', 'rotation', 'imgRadius', 'imgStrokeWidth']) assert.equal(s[k], photo[k]); assert.equal(s.slot, true); assert.deepEqual(s.slotFx, photo.fx); assert.deepEqual(s.mo, photo.mo); assert.equal(s.fx, undefined); assert.equal(s.isVideo, undefined); assert.equal(s.geo, undefined); }
  const c = d.pages[0].layouts[0].images[0]; assert.deepEqual(c, { id: 'c', url: '', zoom: 1, offsetX: 0, offsetY: 0, rotation: 0, imgRadius: 30 });
});
test('文字、拍立得、底色、紋理、筆刷、比例都留著', () => {
  const d = readTemplate(packTemplate(draft()));
  assert.equal(d.floatingImages[2].text, 'https://我的網址'); assert.equal(d.floatingImages[2].slot, undefined); assert.equal(d.floatingImages[3].shapeFrameOpts.fmt, 'mini');
  assert.equal(d.pages[0].bgColor, '#abcdef'); assert.deepEqual(d.pages[0].pattern, { kind: 'dot' }); assert.equal(d.brushStrokes.length, 1); assert.equal(d.selectedRatio, '3:4'); assert.equal(d.pageWidth, 375);
});
test('不改到原本的作品；範本再做成範本結果一樣', () => { const a = draft(), b = JSON.stringify(a); const t = packTemplate(a); assert.equal(JSON.stringify(a), b); assert.equal(packTemplate(readTemplate(t)), t); });
test('壞掉、被改過的檔案：拒絕或清乾淨', () => {
  const ok = JSON.parse(packTemplate(draft())), bad = f => { const c = structuredClone(ok); f(c); return () => readTemplate(JSON.stringify(c)); };
  assert.throws(() => readTemplate('不是 JSON')); assert.throws(bad(c => { c.version = 2; }), /newer/); assert.throws(bad(c => { c.kind = 'x'; })); assert.throws(bad(c => { c.layout.pages = []; }));
  assert.throws(bad(c => { c.layout.floatingImages[0].width = -1; })); assert.throws(bad(c => { c.layout.floatingImages[0].x = null; })); assert.throws(bad(c => { c.layout.pages[0].layouts[0].t = null; })); assert.throws(bad(c => { c.layout.selectedRatio = '__proto__'; }));
  assert.throws(bad(c => { c.layout.floatingImages = Array(2001).fill(c.layout.floatingImages[0]); }), /too-big/);
  const d = bad(c => { c.layout.floatingImages[0].src = 'https://evil.example/track.png'; c.layout.pages[0].bgImage = 'https://evil.example/x'; })(); assert.doesNotMatch(JSON.stringify(d), /evil/);
});
test('空格子跟空的佈局格同一個顏色', () => { assert.ok(fs.readFileSync('components/LayoutPhotoSurface.tsx', 'utf8').includes(`if(!source){g.fillStyle='${EMPTY_CELL}'`)); });
test('每一頁的背景色、底紋，每一種東西的動畫設定：打開範本後一字不差', () => {
  const mo = { in: 'pop', dur: .8, delay: .3, idle: 'float', amp: 61, speed: 47, loop: 8 }, a = draft();
  a.pages[0].layouts[0].mo = { ...mo, idle: 'breathe' }; a.pages.push({ id: 'page-2', bgColor: '#2a6f5b', pattern: { type: 'grid', color: '#112233', size: 12 }, layouts: [] }); a.floatingImages.forEach((f, i) => { f.mo = { ...mo, amp: 10 + i }; });
  const d = readTemplate(packTemplate(a));
  assert.deepEqual(d.pages.map(p => [p.bgColor, p.pattern]), a.pages.map(p => [p.bgColor, p.pattern])); assert.deepEqual(d.pages[0].layouts[0].mo, a.pages[0].layouts[0].mo); assert.deepEqual(d.floatingImages.map(f => f.mo), a.floatingImages.map(f => f.mo)); assert.deepEqual(d.floatingImages.map(f => f.id), a.floatingImages.map(f => f.id));
});
test('App 完全關著時點範本：場景入口要把檔案和連結都交出去；網頁重來不會重開同一份', () => {
  const scene = fs.readFileSync('ios/App/App/SceneDelegate.swift', 'utf8'), app = fs.readFileSync('App.tsx', 'utf8');
  assert.match(scene, /willConnectTo[\s\S]*connectionOptions\.urlContexts[\s\S]*connectionOptions\.userActivities/); assert.match(app, /if \(first !== taken\) void fromFile\(first\)/);
});
