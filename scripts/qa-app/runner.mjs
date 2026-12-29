/* 固定入口的執行部分。對外只有 main(argv)；run、fs、時間都可以在單元測試裡換成假的 */
import { join } from 'node:path';
import { QA_ID, parse, deviceArgs, scenarioFor, pickDevice, checkApp, readRun, verdict, limitMs, Refused, ITEMS } from './rules.mjs';

/** io：{ repo, root, exec(cmd, args, {cwd, env, timeout}) → {code, out}, fs, now(), sleep(ms), pid, alive(pid), say(text) }；testDevice 只給單元測試的假手機用，cli.mjs 不傳 */
export async function main(argv, io) {
  const { repo, root, exec, fs, say } = io, at = (...p) => join(root, ...p);
  const must = async (cmd, args, o = {}) => { const r = await exec(cmd, args, { timeout: 60_000, ...o }); if (r.code !== 0) throw Error(`${cmd} ${args[0]} 失敗（${r.code}）：${r.out.slice(-600)}`); return r.out; };
  /* 所有手機動作只從這裡出去 */
  const phone = async (kind, values = [], o = {}) => {
    const args = deviceArgs(kind, ...values), json = at(`last-${kind}.json`);
    if (kind === 'log' || kind === 'pictures') { await must('xcrun', ['devicectl', ...args], o); return null; }
    fs.rmSync(json, { force: true }); await must('xcrun', ['devicectl', '--json-output', json, ...args], o); return JSON.parse(fs.readFileSync(json, 'utf8'));
  };
  const ready = async () => { const u = pickDevice(await phone('list'), io.testDevice); const l = await phone('lock', [u]); if (l?.result?.passcodeRequired !== false) throw new Refused('手機是鎖著的，請先解鎖'); return u; };
  /* 只編譯、只跑已經提交的內容 */
  const head = async () => {
    const dirty = (await must('git', ['status', '--porcelain'], { cwd: repo })).trim(); if (dirty) throw new Refused('有還沒提交的改動，先提交再跑');
    const sha = (await must('git', ['rev-parse', 'HEAD'], { cwd: repo })).trim(); if (!/^[0-9a-f]{40}$/.test(sha)) throw new Refused('讀不到版本編號'); return sha;
  };
  const inspect = async (app, commit, signed) => {
    const info = JSON.parse(await must('plutil', ['-convert', 'json', '-o', '-', join(app, 'Info.plist')]));
    let ent = null;
    if (signed) { await must('codesign', ['--verify', '--strict', app]); fs.writeFileSync(at('entitlements.plist'), await must('codesign', ['-d', '--entitlements', '-', '--xml', app], { stdoutOnly: true })); ent = JSON.parse(await must('plutil', ['-convert', 'json', '-o', '-', at('entitlements.plist')])); }
    checkApp(info, ent, commit, signed);
  };
  const appAt = kind => at(kind, 'Build', 'Products', 'Debug-iphoneos', 'App.app');

  const compile = async signed => {
    const commit = await head(), src = at('src'), kind = signed ? 'signed' : 'unsigned';
    let team = [];
    if (signed) {
      const t = fs.existsSync(at('team.txt')) ? fs.readFileSync(at('team.txt'), 'utf8').trim() : '';
      if (!/^[A-Z0-9]{10}$/.test(t)) throw new Refused(`還沒設定簽章團隊：${at('team.txt')} 要有 10 碼團隊編號`);
      team = [`DEVELOPMENT_TEAM=${t}`];
    }
    say(`準備 ${commit.slice(0, 8)} 的程式`);
    fs.rmSync(src, { recursive: true, force: true }); fs.mkdirSync(src, { recursive: true }); fs.rmSync(appAt(kind), { recursive: true, force: true });
    await must('git', ['archive', '--format=tar', '-o', at('src.tar'), commit], { cwd: repo }); await must('tar', ['-xf', at('src.tar'), '-C', src]);
    await must('cp', ['-Rc', join(repo, 'node_modules'), join(src, 'node_modules')], { timeout: 300_000 });
    const env = { VITE_ABAI_APP: 'qa' };
    say('打包畫面'); await must('npm', ['run', 'build'], { cwd: src, env, timeout: 300_000 }); await must('npx', ['cap', 'sync', 'ios'], { cwd: src, env, timeout: 180_000 });
    say('編譯 App');
    await must('xcodebuild', ['-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug', '-destination', 'generic/platform=iOS', '-derivedDataPath', at(kind),
      `ABAI_BUNDLE_ID=${QA_ID}`, 'ABAI_INFOPLIST=App/Info-QA.plist', `ABAI_BUILD_COMMIT=${commit}`, ...(signed ? team : ['CODE_SIGNING_ALLOWED=NO']), '-quiet', 'build'], { cwd: src, timeout: 1_500_000 });
    await inspect(appAt(kind), commit, signed);
    if (signed) fs.writeFileSync(at('built.json'), JSON.stringify({ commit }));
    say(`編好了，核對通過：${QA_ID} ${commit.slice(0, 8)}${signed ? '' : '（沒有簽章，不能安裝）'}`);
  };
  const install = async () => {
    const commit = await head(), built = fs.existsSync(at('built.json')) ? JSON.parse(fs.readFileSync(at('built.json'), 'utf8')).commit : '';
    if (built !== commit) throw new Refused('編好的 App 不是現在這一版，先執行 build');
    await inspect(appAt('signed'), commit, true);   // 安裝前再核對一次實際檔案
    const u = await ready(); fs.rmSync(at('installed.json'), { force: true });
    await phone('install', [u, appAt('signed')], { timeout: 300_000 }); fs.writeFileSync(at('installed.json'), JSON.stringify({ commit })); say(`已安裝 ${QA_ID} ${commit.slice(0, 8)}；原本的 ABAI 沒有動`);
  };
  const run = async items => {
    const commit = await head(), have = fs.existsSync(at('installed.json')) ? JSON.parse(fs.readFileSync(at('installed.json'), 'utf8')).commit : '';
    if (have !== commit) throw new Refused('手機上的測試 App 不是現在這一版，先執行 build、install');
    const u = await ready(), stamp = String(io.now()), scenario = scenarioFor(stamp, items), dir = at('results', stamp), log = join(dir, 'abaiqa.log'), end = io.now() + limitMs(items);
    fs.mkdirSync(dir, { recursive: true });
    if (items.some(i => ITEMS[i].tap)) say('這一輪要錄真螢幕：請在手機上按「錄製螢幕」');
    let pid = 0, seen = { started: false, summary: null }, launches = 0;
    const start = async () => { launches++; pid = (await phone('start', [u, scenario, commit]))?.result?.process?.processIdentifier ?? 0; };
    try {
      await start();
      while (!seen.summary && io.now() < end) {
        await io.sleep(10_000);
        try { await phone('log', [u, log]); seen = readRun(fs.readFileSync(log, 'utf8'), scenario, commit); } catch (e) { if (e instanceof Refused) throw e; }   // 剛啟動時紀錄還沒有
        if (seen.summary) break;
        const list = await phone('processes', [u]).catch(() => null), all = list?.result?.runningProcesses;
        /* App 不見了：用同一個名稱再打開，App 會把那一項記成閃退、接著做下一項 */
        if (Array.isArray(all) && pid && !all.some(p => p.processIdentifier === pid)) { if (launches > items.length + 2) throw Error('App 一直被關掉，停止這一輪'); say('App 不見了，重新打開接著做'); await start(); }
      }
    } finally { await phone('normal', [u]).catch(e => say(`回到正常模式失敗：${e.message}`)); }
    if (!seen.summary) throw Error(seen.started ? '超過時間還沒跑完' : 'App 沒有開始測試');
    const v = verdict(seen.summary, items); fs.writeFileSync(join(dir, 'summary.json'), JSON.stringify({ commit, bundle: QA_ID, items, verdict: v, summary: seen.summary }, null, 1));
    say(`${v.ok ? '全部通過' : '沒有全部通過'}：${JSON.stringify(v)}\n結果：${join(dir, 'summary.json')}`); 
    if (v.ok) return 0; await phone('pictures', [u, join(dir, 'pictures')]).catch(() => say('沒有對照圖')); return 1;
  };
  const results = () => {
    const d = fs.existsSync(at('results')) ? fs.readdirSync(at('results')).filter(x => /^\d+$/.test(x)).sort().at(-1) : null;
    if (!d) return say('還沒有結果'), 0; const f = at('results', d, 'summary.json'); say(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : `${d}：還在跑或沒有跑完`); return 0;
  };

  let locked = false;
  try {
    const { action, items } = parse(argv);   // 先看要求合不合規則，不合就什麼都不做
    if (action === 'results') return results();
    fs.mkdirSync(root, { recursive: true });
    const take = () => fs.writeFileSync(at('lock'), String(io.pid), { flag: 'wx' });
    try { take(); } catch (e) {
      if (e.code !== 'EEXIST') throw e; const other = Number(fs.readFileSync(at('lock'), 'utf8')); if (!other || io.alive(other)) throw new Refused(`已經有一個在跑（${other || '不明'}）`);
      fs.rmSync(at('lock')); take();   // 上一個已經不在了
    }
    locked = true;
    if (action === 'check') { await ready(); say(`手機可以用（線接著、沒鎖）。編譯過的版本：${fs.existsSync(at('built.json')) ? fs.readFileSync(at('built.json'), 'utf8') : '無'}`); return 0; }
    if (action === 'compile' || action === 'build') { await compile(action === 'build'); return 0; }
    if (action === 'install') { await install(); return 0; }
    return await run(items);
  } catch (e) { say(`${e instanceof Refused ? '拒絕' : '失敗'}：${e.message}`); return e instanceof Refused ? 2 : 1; } finally { if (locked) fs.rmSync(at('lock'), { force: true }); }
}
