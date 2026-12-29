/* 用法（在專案根目錄，先開好 vite）：BASE_URL=http://127.0.0.1:4321/ CHANNEL=chrome node tests/native-parity/mix/run.cjs [工作資料夾] */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), pw = require('playwright');
const root = path.join(__dirname, '../../..'), out = process.argv[2] || fs.mkdtempSync(path.join(require('os').tmpdir(), 'abai-mix-'));
(async () => {
  fs.mkdirSync(out, { recursive: true }); const b = await pw.chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}), p = await b.newPage(); p.on('pageerror', e => console.log('網頁錯誤', e.message));
  await p.goto(`${process.env.BASE_URL || 'http://127.0.0.1:4321/'}tests/native-parity/mix/mix-qa.html`); await p.waitForFunction(() => window.__mix, null, { timeout: 60000 });
  fs.writeFileSync(path.join(out, 'mix.json'), JSON.stringify(await p.evaluate(() => window.__mix())));
  for (const f of fs.readdirSync(out)) if (/^scene-/.test(f)) fs.unlinkSync(path.join(out, f)); const base = `${process.env.BASE_URL || 'http://127.0.0.1:4321/'}tests/native-parity/mix/stage-qa.html?case=`; let names = null, lost = 0;
  for (let i = 0; !names || i < names.length; i++) {
    const q = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true }); q.on('pageerror', e => console.log('網頁錯誤', e.message));
    await q.goto(base + (names ? encodeURIComponent(names[i]) : '')); await q.waitForFunction(() => window.__ready?.(), null, { timeout: 60000 }); names ||= await q.evaluate(() => window.__names); await q.waitForTimeout(1800);
    const [x, y] = await q.evaluate(() => window.__spot()); await q.touchscreen.tap(x, y); await q.waitForTimeout(700); await q.evaluate(() => window.__cell()); await q.waitForTimeout(500);
    const why = await q.evaluate(() => window.__why()); if (why) { lost++; console.log(`✗ ${names[i]}：${why}`); if (process.env.DUMP) await q.screenshot({ path: path.join(out, `lost-${i}.png`) }); } else { const n = await q.evaluate(async () => (window.__out = await window.__run()).length); for (let k = 0; k < n; k++) fs.writeFileSync(path.join(out, `scene-${String(i).padStart(2, '0')}-${k}.json`), JSON.stringify(await q.evaluate(k => window.__out[k], k))); }
    await q.close();
  }
  await b.close();
  /* 材質公式直接從 App 的檔案拿，不另外抄一份 */
  const host = fs.readFileSync(path.join(root, 'ios/App/App/ABAIGLHost.swift'), 'utf8'), from = host.indexOf('final class BackdropMetal'), m = /static let shaders = """[\s\S]*?\n    """/.exec(host.slice(from)); if (from < 0 || !m) throw Error('找不到材質公式');
  fs.writeFileSync(path.join(out, 'Shaders.swift'), `enum BackdropMetal {\n    ${m[0]}\n}\n`);
  execFileSync('xcrun', ['swiftc', '-O', path.join(root, 'ios/App/App/ABAIMixStage.swift'), path.join(out, 'Shaders.swift'), path.join(__dirname, 'main.swift'), '-o', path.join(out, 'mix')], { stdio: 'inherit' });
  try { execFileSync(path.join(out, 'mix'), [out, ...(process.env.DUMP ? ['dump'] : [])], { stdio: 'inherit' }); } catch { process.exit(1); } if (lost) process.exit(1);
})();
