/* 相機頁從頭按到尾（真的網頁程式＋假的原生相機）：進相機、快門、連拍順序、左下角縮圖、倒數、對焦鎖定、
   變焦、翻轉、被打斷再恢復、實體快門、拍完馬上離開、App 被關掉再打開、刪除、沒有權限。
   拍照畫質、鏡頭、速度要在手機上量（utils/nativeQA 的 camera…），這裡看的是「按了之後該發生的事有沒有發生」。
   用法：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/camera/flow.cjs */
const pw = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:4321/';

/* 在網頁程式載入之前先放好：假裝在 App 裡，原生相機、照片處理、相簿都是假的，記下每一次呼叫 */
const fakeNative = () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const err = (code, m) => Object.assign(new Error(m || code), { code });
  const store = { get: k => JSON.parse(sessionStorage.getItem('fake-' + k) || 'null'), set: (k, v) => sessionStorage.setItem('fake-' + k, JSON.stringify(v)) };
  const F = window.__fake = { calls: [], subs: {}, cap: { ms: 120 }, work: 60, startMs: 80, startFail: null, deny: false, seq: 0, album: store.get('album') || [], removed: [],
    of: m => F.calls.filter(c => c.m === m), emit: (e, d) => (F.subs[e] || []).slice().forEach(s => s.cb(d)) };
  let pending = store.get('pending') || [], shots = store.get('shots') || 0;
  const save = () => { store.set('pending', pending); store.set('shots', shots); store.set('album', F.album); };
  const nameOf = p => p.split('/').pop().replace(/^(dev|out|thumb|raw|quick)-/, '').replace(/-(photo|raw)?\.\w+$/, '').replace(/\.\w+$/, '');
  const cam = {
    available: async () => ({ available: true, proRAW: false }),
    start: async o => { await wait(F.startMs); if (F.startFail) throw err(F.startFail); setTimeout(() => F.emit('ready', { ready: true }), 5);
      return { flash: true, turns: 0, minZoom: 0.5, maxZoom: 15, raw: o.position !== 'front', proRAW: o.position !== 'front' }; },
    capture: async o => { const n = ++shots, c = { ...F.cap }; if (Array.isArray(F.plan)) Object.assign(c, F.plan.shift() || {}); save();
      await wait(c.ms); if (c.fail) throw err(c.fail);
      const s = { id: o.id, path: `/pending/${o.id}/s${n}-photo.heic`, rawPath: `/pending/${o.id}/s${n}-raw.dng`, keepRaw: true, plan: o.plan, width: 4032, height: 3024, ...(o.opticalZoom ? { zoomApplied: o.opticalZoom } : {}) };
      pending.push(s); save(); return s; },
    snapshot: async () => { const n = shots; await wait(20); return { path: `/tmp/quick-s${n}.jpg` }; },
    develop: async o => { await wait(F.work); if (F.freeze) await new Promise(() => {}); return { path: `/tmp/dev-${nameOf(o.path)}.heic`, unsharpened: true }; },
    pendingShots: async () => ({ shots: pending.slice() }),
    shotDone: async o => { pending = pending.filter(s => s.id !== o.id); save(); },
    setZoom: async o => ({ factor: o.uiZoom }),
    setLocation: async () => ({}),
  };
  for (const m of ['stop', 'setRect', 'setRawMode', 'setDate', 'setPreviewHidden', 'setSessionPaused', 'setLevel', 'showMenu', 'focus', 'setExposureBias', 'setWhiteBalance', 'setFx', 'setLut', 'rehearse', 'stats']) cam[m] ||= async () => ({});
  const image = {
    available: async () => ({ available: true }), memory: async () => ({ available: 2e9, footprint: 1e8 }),
    keepDir: async () => ({ path: '/app/abai-camera-roll', missing: [] }),
    render: async o => { await wait(F.work); const n = nameOf(o.path); return { path: `/tmp/out-${n}.jpg`, ...(o.preview ? { previewPath: `/tmp/thumb-${n}.jpg` } : {}) }; },
    persist: async o => ({ path: `/app/abai-camera-roll/${++F.seq}-${o.path.split('/').pop()}` }),
    remove: async o => { F.removed.push(o.path); }, downsample: async o => ({ path: `/tmp/thumb-${nameOf(o.path)}.jpg`, width: 480, height: 720 }),
  };
  const photos = { available: async () => ({ available: true }), save: async o => { if (F.deny) throw err('denied'); F.album.push(o.path); save(); return { saved: true }; }, authorize: async () => ({ status: F.deny ? 'denied' : 'authorized' }) };
  const library = { available: async () => ({ available: true }), status: async () => ({ status: 'authorized' }), openSettings: async () => ({}) };
  const plugins = { NativeCamera: cam, NativeImage: image, NativePhotos: photos, PhotoLibrary: library };
  window.webkit = { messageHandlers: { bridge: { postMessage() {} } } };
  let cbId = 0;
  window.Capacitor = {
    PluginHeaders: Object.entries(plugins).map(([name, p]) => ({ name, methods: [...Object.keys(p).map(m => ({ name: m, rtype: 'promise' })), { name: 'addListener', rtype: 'callback' }, { name: 'removeListener', rtype: 'promise' }] })),
    nativePromise: async (plugin, method, o) => {
      if (method === 'removeListener') { for (const k in F.subs) F.subs[k] = F.subs[k].filter(s => s.id !== o.callbackId); return; }
      F.calls.push({ p: plugin, m: method, o: JSON.parse(JSON.stringify(o ?? {})), t: performance.now() });
      return plugins[plugin][method](o || {});
    },
    nativeCallback: async (plugin, method, o, cb) => { const id = String(++cbId); (F.subs[o.eventName] ||= []).push({ id, cb }); return id; },
    convertFileSrc: p => p.startsWith('blob:') || p.startsWith('data:') ? p : location.origin + '/_capacitor_file_' + p.replace(/^file:\/\//, ''),
  };
};

(async () => {
  let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${t}`); };
  const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  const errs = [];
  const open = async (setup) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), p = await ctx.newPage();
    p.on('pageerror', e => { if (!/not implemented|裝置測試/.test(e.message)) errs.push((e.stack || e.message).split('\n').slice(0, 3).join(' | ')); });
    p.on('dialog', d => d.accept());
    await p.route('**/_capacitor_file_/**', r => { const u = r.request().url(), h = [...u].reduce((s, c) => (s * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
      return r.fulfill({ contentType: 'image/svg+xml', body: `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="720"><rect width="480" height="720" fill="hsl(${h} 70% 50%)"/></svg>` }); });
    await p.addInitScript(fakeNative);
    if (setup) await p.addInitScript(setup);
    await p.goto(BASE);
    const cdp = await ctx.newCDPSession(p);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1, radiusX: 5, radiusY: 5 })) });
    const F = (fn, a) => p.evaluate(fn, a);
    const t = {
      ctx, p, touch, F, close: () => ctx.close(), sleep: ms => p.waitForTimeout(ms),
      enter: async () => { await p.waitForSelector('[data-home-tile="camera"]', { timeout: 60000 }); await p.waitForFunction(() => !document.getElementById('boot'), null, { timeout: 60000 }); await p.click('[data-home-tile="camera"]'); await p.waitForSelector('[data-camera-root]', { timeout: 20000 }); await p.waitForFunction(() => __fake.of('start').length > 0, null, { timeout: 20000 }); await p.waitForTimeout(900); },
      calls: m => F(m => __fake.of(m).map(c => c.o), m), count: m => F(m => __fake.of(m).length, m), clear: () => F(() => { __fake.calls.length = 0; }),
      /* 在網頁裡按：量「按下去到呼叫原生」要多久，不算測試工具自己的時間 */
      shoot: () => F(async () => { const n = __fake.of('capture').length, t0 = performance.now(); document.querySelector('button[aria-label="拍照"]').click(); window.__sync = performance.now() - t0;
        for (let i = 0; i < 60 && __fake.of('capture').length === n; i++) await new Promise(r => setTimeout(r, 0)); const c = __fake.of('capture')[n]; return c ? c.t - t0 : null; }),
      dim: () => F(() => document.querySelector('button[aria-label="拍照"]').className.includes('opacity-50')),
      thumb: () => F(() => { const im = document.querySelector('[data-camera-root] .cam-rot.w-\\[58px\\] img'); if (!im) return null; window.__nid ||= 0; im.__n ||= ++window.__nid; return { src: im.src.split('/').pop(), node: im.__n }; }),
      notice: () => F(() => document.querySelector('[data-camera-root] > [role="status"]')?.textContent ?? ''),
      roll: () => F(() => JSON.parse(localStorage.getItem('abai-camera-roll-v1') || '[]').map(e => e.path.split('/').pop())),
      idle: async n => { await p.waitForFunction(n => JSON.parse(localStorage.getItem('abai-camera-roll-v1') || '[]').length >= n && JSON.parse(sessionStorage.getItem('fake-pending') || '[]').length === 0, n, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(120); },
      emit: (e, d) => F(([e, d]) => __fake.emit(e, d), [e, d]),
      finder: () => F(() => { const s = __fake.of('start').slice(-1)[0]?.o; return s && { x: s.x, y: s.y, w: s.w, h: s.h }; }),
      home: async () => { await p.click('button[aria-label="返回主頁"]'); await p.waitForSelector('[data-home-tile="camera"]', { timeout: 15000 }); await p.waitForTimeout(700); },
    };
    return t;
  };

  { /* ── 進相機、快門、連拍 ── */
    const t = await open(); await t.enter();
    const starts = await t.calls('start');
    say(starts.length === 1 && starts[0].position === 'back' && starts[0].rawMode === true && starts[0].uiZoom === 1 && starts[0].w > 200, `進相機：只開一次鏡頭，直接用拍 RAW 的設定、1 倍（開了 ${starts.length} 次）`);
    say(await t.count('setRawMode') === 0, '開好之後不再改 RAW 設定（觀景窗不會頓一下）');
    say(!(await t.dim()) && !(await t.notice()), '快門亮著、沒有提示');

    await t.F(() => { __fake.cap.ms = 700; __fake.work = 250; });
    const d1 = await t.shoot();
    await t.sleep(200); const q1 = await t.thumb();
    say(d1 !== null && d1 < 16, `按下快門到叫原生拍照 ${d1?.toFixed(1)} 毫秒（不到一格畫面）`);
    say(!!q1 && /^quick-/.test(q1.src), `0.2 秒內左下角就看到剛拍的（${q1?.src}）`);
    /* 第一張還在曝光就按第二張；第二張比第一張先落地 */
    await t.F(() => { __fake.plan = [{ ms: 100 }]; });
    const d2 = await t.shoot(); await t.sleep(150); const q2 = await t.thumb();
    say(d2 !== null && d2 < 16, `第一張還沒好就能拍第二張（${d2?.toFixed(1)} 毫秒）`);
    say(q2?.node !== q1?.node, '第二張換上新的縮圖');
    await t.idle(2);
    const roll = await t.roll(), f2 = await t.thumb();
    say(roll.length === 2 && /s2/.test(roll[0]) && /s1/.test(roll[1]), `連拍順序沒有亂：${roll.join('、')}`);
    say(f2 && /^thumb-s2/.test(f2.src) && f2.node === q2.node, `沖好後同一張縮圖直接換成成品，不重播進場（${q2?.src} → ${f2?.src}）`);
    const album = await t.F(() => __fake.album.map(p => p.split('/').pop()));
    say(album.length === 2 && /s1/.test(album[0]) && /s2/.test(album[1]), '手機相簿也照拍的順序各存一張');
    await t.sleep(2200);
    say(await t.F(() => __fake.removed.filter(p => /quick-/.test(p)).length) === 2, '用完的小圖有刪掉');
    say(await t.F(() => localStorage.getItem('abai-camera-shots-v1')) === null, '做完不留記事');

    /* ── 相機還沒空、還沒準備好、空間不夠 ── */
    await t.emit('ready', { ready: false }); await t.sleep(60);
    say(await t.dim(), '相機還沒空時快門變淡');
    await t.F(() => { __fake.plan = [{ ms: 10, fail: 'camera_busy' }]; }); await t.shoot(); await t.sleep(120);
    say(!(await t.notice()), '這時按了不跳錯誤');
    await t.emit('ready', { ready: true }); await t.sleep(60); say(!(await t.dim()), '有空就恢復');
    for (const [code, text] of [['camera_not_ready', '準備中'], ['disk_full', '空間不足'], ['capture_failed', '再拍一次']]) {
      await t.F(c => { __fake.plan = [{ ms: 10, fail: c }]; }, code); await t.shoot(); await t.sleep(150);
      say((await t.notice()).includes(text), `${code} → 「${await t.notice()}」`);
    }
    await t.F(() => { __fake.cap.ms = 80; __fake.work = 40; }); await t.shoot(); await t.idle(3);
    say((await t.roll()).length === 3, '失敗的那幾下不會卡住後面的照片');

    /* ── 倒數 ── */
    await t.clear(); await t.emit('menu', { id: 'timer', value: '3' }); await t.sleep(100);
    const press = () => t.F(() => document.querySelector('button[aria-label="拍照"]').click());
    await press(); await t.sleep(500); await press(); await t.sleep(3300);
    say(await t.count('capture') === 0, '倒數中再按一下＝取消，不會拍');
    await press(); await t.sleep(2500); const mid = await t.count('capture'); await t.sleep(900);
    say(mid === 0 && await t.count('capture') === 1, '倒數 3 秒後只拍一張');
    await press(); await t.sleep(300); await t.F(() => document.querySelector('[data-camera-root] .cam-rot.w-\\[58px\\]').click()); await t.sleep(3500);
    say(await t.count('capture') === 1, '倒數中打開相簿：不會在相簿後面偷拍');
    say(await t.F(() => !!document.querySelector('[data-camera-gallery]')), '相簿有打開');

    /* ── 相簿蓋著時的實體快門、刪除 ── */
    await t.emit('menu', { id: 'timer', value: '0' }); await t.emit('shutter', {}); await t.sleep(200);
    say(await t.count('capture') === 1, '相簿蓋著時按音量鍵不拍');
    await t.p.keyboard.press('Escape').catch(() => {});
    await t.F(() => { const g = document.querySelector('[data-camera-gallery]'); const c = [...g.querySelectorAll('button')].find(b => /返回|關閉|相機/.test(b.getAttribute('aria-label') || '')); c?.click(); });
    await t.p.waitForFunction(() => !document.querySelector('[data-camera-gallery]'), null, { timeout: 5000 }).catch(() => {});
    say(await t.F(() => !document.querySelector('[data-camera-gallery]')), '相簿關得掉');
    await t.sleep(400); await t.emit('shutter', {}); await t.sleep(250);
    say(await t.count('capture') === 2, '回到相機後音量鍵可以拍');
    await t.idle(5);

    /* ── 拍完馬上離開相機 ── */
    await t.F(() => { __fake.cap.ms = 500; __fake.work = 300; }); await t.shoot(); await t.home(); await t.idle(6);
    say((await t.roll()).length === 6, '拍完馬上回主頁：照片照樣沖好、收進相簿');
    await t.p.click('[data-home-tile="camera"]'); await t.p.waitForSelector('[data-camera-root]'); await t.sleep(900);
    say(/^thumb-s\d+/.test((await t.thumb())?.src || ''), '再進相機看得到那一張');
    await t.close();
  }

  { /* ── 對焦、鎖定、變焦、翻轉、被打斷 ── */
    const t = await open(); await t.enter(); await t.clear().catch(() => {});
    const r = await t.F(() => { const c = document.querySelector('.rounded-camera canvas').parentElement.getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height }; });
    const at = (u, v) => [r.x + r.w * u, r.y + r.h * v];
    await t.touch('touchStart', [at(0.3, 0.4)]); await t.sleep(60); await t.touch('touchEnd', []); await t.sleep(300);
    let f = await t.calls('focus');
    say(f.length === 1 && Math.abs(f[0].x - 0.3) < 0.02 && Math.abs(f[0].y - 0.4) < 0.02 && !f[0].lock, `點一下：對焦一次、位置對（${JSON.stringify(f)}）`);
    const locked = () => t.F(() => /AE\/AF/.test(document.querySelector('.rounded-camera').textContent));
    await t.sleep(300); await t.touch('touchStart', [at(0.6, 0.5)]); await t.sleep(700); const during = await locked(); await t.touch('touchEnd', []); await t.sleep(300);
    f = await t.calls('focus');
    say(during && await locked() && f.length === 2 && f[1].lock === true && Math.abs(f[1].x - 0.6) < 0.02, '長按：鎖住對焦曝光，放開還鎖著');
    await t.touch('touchStart', [at(0.4, 0.6)]); await t.sleep(60); await t.touch('touchEnd', []); await t.sleep(300);
    f = await t.calls('focus');
    say(!(await locked()) && f.length === 3 && !f[2].lock, '再點一下：解除，對焦到新的位置');
    await t.sleep(1600); await t.touch('touchStart', [at(0.5, 0.3)]); for (let i = 1; i <= 8; i++) { await t.touch('touchMove', [[at(0.5, 0.3)[0] + i * 4, at(0.5, 0.3)[1]]]); await t.sleep(20); } await t.sleep(600); await t.touch('touchEnd', []); await t.sleep(200);
    say(!(await locked()), '手指滑開：不會誤判成長按鎖定');

    const lens = await t.F(() => [...document.querySelectorAll('[data-camera-root] button')].map(b => b.textContent.trim()).filter(s => /^(\d(\.\d)?|\.5)x?$/.test(s)));
    const pick = lens.find(s => /^2/.test(s));
    await t.clear(); if (pick) await t.F(s => [...document.querySelectorAll('[data-camera-root] button')].find(b => b.textContent.trim() === s).click(), pick); await t.sleep(200);
    let z = await t.calls('setZoom');
    say(!!pick && z.length === 1 && z[0].uiZoom === 2 && z[0].glide === true, `按倍率鈕：平順推到 2 倍（${JSON.stringify(z)}；鈕 ${lens.join(' ')}）`);
    await t.F(() => document.querySelector('button[aria-label="切換鏡頭"]').click()); await t.sleep(700);
    let s = await t.calls('start');
    say(s.length === 1 && s[0].position === 'front' && s[0].uiZoom === 1, `翻轉：前鏡頭從 1 倍開始（${JSON.stringify(s.map(x => [x.position, x.uiZoom]))}）`);
    await t.F(() => document.querySelector('button[aria-label="切換鏡頭"]').click()); await t.sleep(700);

    await t.clear();
    await t.emit('state', { state: 'interrupted', reason: 'in-use' }); await t.sleep(4200);
    say((await t.notice()).includes('其他 App 正在使用相機'), '相機被別的 App 用走：提示一直在');
    await t.emit('state', { state: 'running' }); await t.sleep(100);
    say(!(await t.notice()), '恢復後提示自己收掉');
    await t.emit('state', { state: 'interrupted', reason: 'hot' }); await t.sleep(80); say((await t.notice()).includes('太燙'), '太燙有說明'); await t.emit('state', { state: 'running' });
    await t.emit('state', { state: 'stopped' }); await t.sleep(700);
    say(await t.count('start') === 1 && !(await t.notice()), '相機自己停掉：自動重新開一次，不打擾');
    await t.emit('state', { state: 'stopped' }); await t.sleep(500);
    say(await t.count('start') === 1 && (await t.notice()).includes('暫時無法使用'), '十秒內又停：不再一直重開，改成告訴使用者');
    await t.close();
  }

  { /* ── 後製做到一半 App 被關掉 ── */
    const t = await open(); await t.enter();
    await t.F(() => { __fake.freeze = true; __fake.cap.ms = 60; }); await t.shoot(); await t.sleep(400);
    say(await t.F(() => JSON.parse(sessionStorage.getItem('fake-pending')).length) === 1 && (await t.roll()).length === 0, '沖到一半：照片在待沖洗');
    await t.p.reload(); await t.p.waitForSelector('[data-home-tile="camera"]', { timeout: 60000 }); await t.idle(1);
    say((await t.roll()).length === 1 && await t.F(() => __fake.of('start').length) === 0, '重新打開 App：在首頁就自己沖好，不用再進相機');
    say(await t.F(() => __fake.album.length) === 1, '也存進手機相簿，只有一張');
    /* 後製沒有相簿權限 */
    await t.F(() => { __fake.deny = true; }); await t.p.click('[data-home-tile="camera"]'); await t.p.waitForSelector('[data-camera-root]'); await t.sleep(1000);
    await t.F(() => { __fake.cap.ms = 40; __fake.work = 20; }); await t.shoot(); await t.idle(2); await t.sleep(200);
    const n = await t.notice();
    say(n.includes('允許 ABAI 加入照片') && n.includes('打開設定'), `沒有相簿權限：「${n}」`);
    await t.F(() => [...document.querySelectorAll('[role="status"] button')].find(b => /打開設定/.test(b.textContent)).click()); await t.sleep(100);
    say(await t.count('openSettings') === 1, '按「打開設定」有反應');
    await t.close();
  }

  { /* ── 沒有相機權限 ── */
    const t = await open(() => { window.__fake.startFail = 'camera_permission'; }); await t.enter(); await t.sleep(4000);
    const n = await t.notice();
    say(n.includes('允許 ABAI 使用相機') && n.includes('打開設定'), `沒有相機權限：「${n}」一直留著`);
    await t.close();
  }
  say(!errs.length, `沒有程式錯誤${errs.length ? '：' + errs.slice(0, 3).join(' ／ ') : ''}`);
  await b.close(); console.log(bad ? `✗ 相機頁：${bad} 項沒過` : '相機頁：都過'); process.exit(bad ? 1 : 0);
})();
