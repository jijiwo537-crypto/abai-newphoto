/* 平常很難遇到的提示與畫面：在手機上真的切到那個狀態、整個螢幕拍下來給使用者挑（只用合成照片）。
   另外 autoHint：找不到主體／人物時，介面不准閃、要出現提示、不准多一步「上一步」 */
import { nativePlugin } from './nativeBridge';
import { keepShot } from './nativeQAOver';

type Out = { ok: boolean; detail: string };
type Kit = { sleep(ms: number): Promise<unknown>; settle(): Promise<unknown>; photos(n: number, opt?: { w?: number; h?: number }): Promise<File[]>; enter(tool: string): void; backHome(): Promise<unknown> };
const frame = () => new Promise<number>(r => requestAnimationFrame(r));
const seen = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter(e => e.getClientRects().length);
const wait = async (ok: () => unknown, ms: number) => { const t = performance.now(); while (performance.now() - t < ms) { if (ok()) return true; await frame(); } return !!ok(); };
const full = (name: string) => keepShot('rare-' + name, { left: 0, top: 0, width: innerWidth, height: innerHeight });

/** 完全沒有主體的照片：平滑的單色漸層 */
async function blank(): Promise<File> {
  const c = document.createElement('canvas'); c.width = 1500; c.height = 2000; const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 2000); l.addColorStop(0, '#7f9a74'); l.addColorStop(1, '#6b8a8c'); g.fillStyle = l; g.fillRect(0, 0, 1500, 2000);
  const b = await new Promise<Blob>(r => c.toBlob(x => r(x!), 'image/jpeg', .95)); c.width = 0; return new File([b], 'blank.jpg', { type: 'image/jpeg' });
}

export function rareSteps(q: Kit): { id: string; name: string; run: () => Promise<Out> }[] {
  const bag = () => { const lines: string[] = []; let ok = true; return { lines, say: (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); }, out: (): Out => ({ ok, detail: lines.join('；') }) }; };
  const artTap = (t: string) => { const b = seen('.art-panel button').find(x => x.textContent?.trim() === t); if (!b) throw Error(`找不到「${t}」`); b.click(); return b; };

  const autoHint = async (): Promise<Out> => {
    const { say, out } = bag();
    try {
      const f = [await blank()]; (window as any).__abaiQAFiles = () => f; q.enter('edit'); await q.settle(); await q.sleep(2500);
      document.querySelector<HTMLElement>('[data-edit-tab="mask"]')!.click(); await wait(() => seen('[data-mask-type="subject"]').length, 4000); await q.sleep(600);
      const undo = () => seen('button[aria-label="撤回"], button[aria-label="上一步"], button[aria-label="復原"]')[0] as HTMLButtonElement | undefined, tip = () => seen('[data-mask-tip]')[0]?.textContent?.trim() ?? '';
      for (const [kind, want] of [['subject', '偵測不到主體'], ['person', '偵測不到人物']] as const) {
        const before = undo()?.disabled; let gone = 0, slider = 0, n = 0, showed = 0, busy = false; const t0 = performance.now(); document.querySelector<HTMLElement>(`[data-mask-type="${kind}"]`)!.click();
        while (performance.now() - t0 < 6000) { await frame(); n++; if (!seen('[data-mask-types]').length) gone++; if (seen('[data-mask-tools] input[type=range], [data-tool-slider]').length) slider++; const t = tip(); if (t.includes('正在選取')) busy = true; if (t.includes(want)) { showed = performance.now() - t0; break; } }
        if (showed) await q.sleep(300); if (showed) await full(kind === 'subject' ? '01-遮色片找不到主體' : '02-遮色片找不到人物');
        say(showed > 0, `${kind === 'subject' ? '主體' : '人物'}：找不到有提示（按下後 ${showed.toFixed(0)}ms${busy ? '，途中有「正在選取」' : ''}）`); say(gone === 0 && slider === 0, `介面沒有閃（${n} 格裡離開選單 ${gone} 格）`);
        await wait(() => tip() === '選一種遮色片', 5000); say(tip() === '選一種遮色片', '提示自己消失、回到原本的說明'); say(undo()?.disabled === before, '沒有多一步「上一步」');
      }
      await q.backHome();
      q.enter('art'); await wait(() => seen('.art-panel').length, 30000); await q.sleep(3000); artTap('範圍'); await q.sleep(400); const on = () => seen('.art-controls .art-presets button').find(x => x.getAttribute('aria-pressed') === 'true')?.textContent?.trim(), was = on(); artTap('主體');
      const pill = () => document.querySelector<HTMLElement>('[data-hint="art"][data-on="1"]'); let moved = 0; const t1 = performance.now(); while (performance.now() - t1 < 6000 && !pill()?.textContent?.includes('偵測不到')) { await frame(); if (on() !== was) moved++; }
      say(!!pill()?.textContent?.includes('偵測不到主體'), `藝術效果：找不到主體有提示（${pill()?.textContent ?? '沒有'}）`); await q.sleep(260);
      const p = pill()?.getBoundingClientRect(), s = document.querySelector('.art-surface')!.getBoundingClientRect(); if (p) say(Math.abs(p.top - s.top - 16) < 1.5 && Math.abs((p.left + p.right) / 2 - (s.left + s.right) / 2) < 1 && p.height < 34, `藝術效果：膠囊在照片上緣往下 ${(p.top - s.top).toFixed(1)} 點、置中、高 ${p.height.toFixed(0)}`);
      await full('03-藝術效果找不到主體'); say(moved === 0 && on() === was, `藝術效果：選中的按鈕沒有跳來跳去（${moved} 格）`); say(await wait(() => !pill(), 5000), '藝術效果：提示自己消失');
      await q.backHome();
      const { applePhoto } = await import('./nativeQASubject'); const g = [await applePhoto()]; (window as any).__abaiQAFiles = () => g; q.enter('edit'); await q.settle(); await q.sleep(2500); document.querySelector<HTMLElement>('[data-edit-tab="mask"]')!.click(); await wait(() => seen('[data-mask-type="subject"]').length, 4000); await q.sleep(500);
      const t2 = performance.now(); document.querySelector<HTMLElement>('[data-mask-type="subject"]')!.click(); const made = await wait(() => !seen('[data-mask-types]').length, 8000); say(made, `有主體的照片：照樣選到並切到調整（${(performance.now() - t2).toFixed(0)}ms）`); await q.sleep(500); await full('04-遮色片選到主體');
    } catch (e: any) { say(false, `出錯：${String(e?.message ?? e)}`); } finally { await q.backHome(); }
    return out();
  };

  const rareShots = async (): Promise<Out> => {
    const { say, out } = bag(), w = window as any, x: Record<string, any> = w.__abaiQAExpose = {}, qa: any = await nativePlugin<any>('ABAIQA').catch(() => null);
    const part = async (name: string, run: () => Promise<void>) => { try { await run(); say(true, name); } catch (e: any) { say(false, `${name}：${String(e?.message ?? e).slice(0, 120)}`); } finally { await q.backHome(); await q.sleep(500); } };
    const shot = async (name: string, ms = 700) => { await q.sleep(ms); await full(name); };
    const { closeSystemAlert } = await import('./nativeGlass');
    /** 系統提示框真的跳出來了（而且只有它，網頁沒有另外一份）→ 拍下來 → 當成按了 pick 那一顆 → 要收乾淨 */
    const boxed = async (name: string, words: string[], pick: string) => {
      let up = ''; for (let i = 0; i < 40 && up !== 'UIAlertController'; i++) { await q.sleep(100); up = String((await qa.presented({}))?.name ?? ''); }
      await shot(name, 700); const body = document.body.innerText, twice = words.filter(t => body.includes(t));
      say(up === 'UIAlertController' && !twice.length, `${name}：系統玻璃框${up ? '有' : '沒有'}跳出來、網頁上沒有重複的字${twice.length ? `（多了 ${twice.join()}）` : ''}`);
      await closeSystemAlert(pick); await q.sleep(700); say(!(await qa.presented({}))?.name, `${name}：按「${pick}」後收乾淨`);
    };
    /** 相簿清成 0 張（重新載入會把張數改回來，所以一直歸零到連續 1 秒都沒有任何一格照片）；沒清乾淨就不拍 */
    const emptied = async () => { let still = 0; for (let i = 0; i < 120 && still < 10; i++) { const has = seen('[data-abai-gallery] .abg-cell').length; still = has ? 0 : still + 1; if (has) x.galleryTotal(0); await q.sleep(100); } return still >= 10; };
    /** 一塊東西的正中間在螢幕高度的哪裡（看得到的最上面到最下面） */
    const centre = (sel: string) => { const k = Array.from(document.querySelector(sel)?.children ?? []).map(e => e.getBoundingClientRect()).filter(r => r.height); return k.length ? { y: (Math.min(...k.map(r => r.top)) + Math.max(...k.map(r => r.bottom))) / 2 / innerHeight, x: Math.max(...k.map(r => Math.abs((r.left + r.right) / 2 - innerWidth / 2))) } : { y: 0, x: 99 }; };
    try {
      await part('參考圖庫', async () => { const count = () => new Promise<number>((r, j) => { const o = indexedDB.open('abai-match-refs', 1); o.onupgradeneeded = () => { o.result.createObjectStore('refs', { keyPath: 'id' }); }; o.onerror = () => j(o.error); o.onsuccess = () => { const c = o.result.transaction('refs').objectStore('refs').count(); c.onsuccess = () => { o.result.close(); r(c.result); }; }; }), a = await count(), { addMatchRefs } = await import('./matchRefs'); await addMatchRefs(await q.photos(1, { w: 300, h: 400 })); const b = await count(); if (a !== b) throw Error(`測試把參考圖存進使用者的圖庫（${a} → ${b}）`); });
      await part('系統提示框', async () => { if (!qa?.sampleAlert) throw Error('沒有原生');
        const yes = await qa.realPanel({ yes: true }), no = await qa.realPanel({ yes: false }), gone = await qa.realPanel({ drop: true }), one = await qa.realPanel({ confirm: false });
        say(yes.words.join() === '取消,好' && yes.answer === 'true' && no.answer === 'false' && gone.answer === 'false' && one.words.join() === '好' && one.answer === '完', `網頁自己跳的框：按鈕「${yes.words.join('／')}」「${one.words.join()}」，按好＝${yes.answer}、按取消＝${no.answer}、框被收掉＝${gone.answer}（不會閃退）`); for (const [n, text, confirm] of [['10-系統框一句話', '影片讀取失敗', false], ['11-系統框多行', '有2張無法處理，已略過\n其餘6張照常加入：\nIMG_0001.HEIC\nIMG_0002.HEIC', false], ['12-系統框要確認', '刪除這 3 張照片？', true]] as const) { await qa.sampleAlert({ text, confirm }); await shot(n, 500); await qa.sampleAlert({}); await q.sleep(200); } });
      await part('相機提示', async () => {
        const b = document.querySelector<HTMLElement>('[data-home-tile="camera"]'); if (!b) throw Error('找不到相機'); b.click(); await wait(() => document.querySelector('button[aria-label="拍照"]'), 15000); await q.sleep(2000); if (!x.cameraState || !x.cameraAsk) throw Error('沒有接到');
        const glass: any = await nativePlugin<any>('NativeGlass'), tip = async () => (await glass.tip({ read: true })) as any, box = () => document.querySelector('[data-camera-root] .rounded-camera')!.getBoundingClientRect();
        const news = async (n: string, go: () => void, want: string) => { go(); await q.sleep(450); const t = await tip(), b = box(); await full(n);
          say(t.text === want && t.fits && t.h === 34 && !t.touch && Math.abs(t.y - b.top - 12) < .6 && Math.abs(t.x + t.w / 2 - b.left - b.width / 2) < .6, `${n}：「${t.text}」一行放得下、在觀景窗上緣置中（往下 ${(t.y - b.top).toFixed(1)}、寬 ${Number(t.w).toFixed(0)}）、不擋手指`);
          await q.sleep(2400); say(!(await tip()).text, `${n}：自己消失`); };
        const state = (d: any) => () => x.cameraState(d);
        await news('30-被別的App用走', state({ state: 'interrupted', reason: 'in-use' }), '其他 App 正在用相機'); await news('31-太燙', state({ state: 'interrupted', reason: 'hot' }), '手機太燙，休息一下'); state({ state: 'running' })();
        await news('33-空間不足', () => x.cameraNews('full'), '手機空間不足'); await news('34-沒存進相簿', () => x.cameraNews('album'), '儲存失敗'); await news('35-沒拍成', () => x.cameraTip('沒拍到，再拍一次'), '沒拍到，再拍一次'); await news('36-打不開', () => x.cameraTip('相機無法使用'), '相機無法使用');
        x.cameraNews('plain'); await q.sleep(300); say(!(await tip()).text, '沒套到濾鏡：照原本不顯示'); x.cameraTip('手機空間不足'); await q.sleep(100); x.cameraTip('儲存失敗'); await q.sleep(400); say((await tip()).text === '儲存失敗', '連續兩個提示：直接換成新的，不疊在一起');
        void x.cameraAsk('未開啟相機權限'); await boxed('32-相機沒有權限', ['未開啟相機權限', '開啟設定'], 'cancel');
        document.querySelector<HTMLElement>('button[aria-label="返回主頁"]')?.click(); await q.sleep(1500);
      });
      await part('主頁', async () => {
        await q.backHome(); await q.sleep(800);
        for (const [n, on, off] of [['20-登入錯誤', () => { x.homeLogin?.(true); x.homeLoginErr?.('驗證碼不正確或已過期'); }, () => { x.homeLoginErr?.(''); x.homeLogin?.(false); }], ['21-登入等待', () => { x.homeLogin?.(true); x.homeLoginStep?.('busy'); }, () => { x.homeLoginStep?.('id'); x.homeLogin?.(false); }]] as [string, () => void, () => void][]) { on(); await shot(n, 1800); off(); await q.sleep(700); }
        x.homeDelete?.(true); await boxed('22-刪除帳號', ['確認刪除帳號', '刪除後會員資料無法復原'], 'cancel'); x.homeLogout?.(true); await boxed('23-登出確認', ['確認登出帳號'], 'cancel');
      });
      await part('專案空白頁', async () => { x.homeNav?.('projects'); for (const [k, n] of [['draft', '25-沒有草稿'], ['saved', '26-沒有已儲存的專案']] as const) { x.homeFilter?.(k); await q.sleep(900); if (seen('[data-project-empty-icon]').length) await full(n); } x.homeFilter?.('all'); x.homeNav?.('home'); });
      await part('相簿', async () => {
        const { openGallery } = await import('./nativeGallery'); void openGallery({ limit: 1, filter: 'images' } as any).catch(() => null); await wait(() => x.galleryStatus, 5000); await q.sleep(1500);
        x.galleryStatus('denied'); await shot('50-相簿沒有權限'); { const c = centre('[data-gallery-center]'), t = document.querySelector('[data-gallery-center]')?.textContent ?? ''; say(c.y > .45 && c.y < .49 && c.x < 1 && !document.querySelector('[data-gallery-center] svg') && !t.includes('系統的照片選擇器') && t.startsWith('目前沒辦法讀取相簿'), `50：整塊中心在螢幕高度 ${(c.y * 100).toFixed(1)}%、左右差 ${c.x.toFixed(1)}、沒有圖標和系統相簿按鈕`); } x.galleryStatus('restricted'); await shot('51-相簿被限制'); x.galleryStatus('error'); await shot('52-相簿權限確認失敗'); x.galleryStatus('authorized'); /* 「讀取失敗」不拍：後面會露出使用者自己的照片 */ if (!(await emptied())) throw Error('54 沒有清空，不拍（會拍到使用者的照片）'); await shot('54-相簿沒有照片', 300); { const a = seen('[data-abai-gallery] .abg-scroll').at(-1)?.innerText.trim() ?? ''; say(!a.replace(/\s/g, ''), `54：什麼都不顯示${a ? `（還有「${a.slice(0, 20)}」）` : ''}`); } x.galleryStatus('limited'); if (!(await emptied()) || !document.querySelector('[data-gallery-center]')) throw Error('55 沒有切過去'); await shot('55-相簿只開放部分且沒有照片', 300); { const c = centre('[data-gallery-center]'); say(c.y > .45 && c.y < .49 && c.x < 1 && seen('[data-abai-gallery] button').filter(b => b.textContent === '選更多照片').length === 1, `55：整塊中心在螢幕高度 ${(c.y * 100).toFixed(1)}%、「選更多照片」只有一顆`); }
        x.galleryStatus('denied'); await q.sleep(300); const bye = seen('[data-abai-gallery] button[aria-label="返回"]')[0]; bye?.click(); await q.sleep(900);
      });
      await part('仿色錯誤', async () => { const f = await q.photos(1); w.__abaiQAFiles = () => f; q.enter('match'); await q.settle(); await q.sleep(2500); if (!x.matchSaveFailed) throw Error('沒有接到'); x.matchSaveFailed(); await boxed('40-仿色錯誤', ['儲存失敗，請再試一次'], 'ok'); });
      await part('點陣文字錯誤', async () => { const f = await q.photos(1); w.__abaiQAFiles = () => f; q.enter('dot'); await q.sleep(9000); x.dotStatus?.('error'); await boxed('42-點陣文字失敗', ['無法處理這張照片'], 'ok'); });
      await part('匯出影片進度', async () => { const f = await q.photos(2); w.__abaiQAFiles = () => f; q.enter('collage'); await q.settle(); await q.sleep(3000); if (!x.collageVideoProg) throw Error('沒有接到'); x.collageVideoProg(.42); await shot('43-匯出影片進度', 600); x.collageVideoProg(null); await q.sleep(400); });
    } finally { delete w.__abaiQAExpose; await q.backHome(); }
    return out();
  };
  /** 圓形按鈕置中：編輯、創意拼圖（跨頁拼圖在 crossPlusGlue） */
  const roundCells = async (): Promise<Out> => {
    const { say, out } = bag(), { toolCells } = await import('./nativeQAOver'), tap = async (sel: string, ms = 900) => { const e = seen(sel)[0]; if (!e) throw Error(`找不到 ${sel}`); e.click(); await q.sleep(ms); };
    try {
      const f = await q.photos(2); (window as any).__abaiQAFiles = () => f.slice(0, 1); q.enter('edit'); await q.settle(); await q.sleep(2500);
      await tap('[data-edit-tab="adjust"]'); await toolCells(say, '編輯・調節', 'cell-adjust'); await tap('[data-edit-tab="mask"]'); await toolCells(say, '編輯・遮色片種類'); await tap('[data-mask-type="radial"], [data-mask-type]', 1500); await toolCells(say, '編輯・遮色片調節', 'cell-mask'); if (seen('[data-mask-mode]').length) { await tap('[data-mask-mode]'); await toolCells(say, '編輯・遮色片參數'); }
      await tap('[data-edit-tab="effects"]', 1500); let n = 0; for (const c of seen('[data-fx-tool]').map(e => e.dataset.fxTool!)) { if (c === 'fxNone') continue; seen(`[data-fx-tool="${c}"]`)[0]?.click(); await q.sleep(500); const pen = seen(`[data-fx-tool="${c}"] [aria-label="調整細項"]`)[0]; if (!pen) continue; pen.click(); await q.sleep(500); await toolCells(say, `編輯・特效「${c}」細項`, n ? '' : 'cell-fx'); n++; seen('.tool-cell')[0].parentElement!.querySelector<HTMLElement>('button:not(.tool-cell)')!.click(); await q.sleep(400); }
      say(n >= 4, `編輯・特效細項：看了 ${n} 種`); await tap('[data-edit-tab="beauty"]', 3000); await toolCells(say, '編輯・人像', 'cell-beauty');
      await q.backHome(); await q.sleep(600); (window as any).__abaiQAFiles = () => f; q.enter('collage'); await q.settle(); await q.sleep(2500); await tap('[data-creative-tab="objedit"]', 1200); if (!seen('[data-edit-tab="tune"]').length) { const st = seen('[data-creative-stage]')[0], r = st.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height * .3, at = document.elementFromPoint(x, y)!; for (const t of ['pointerdown', 'pointerup']) at.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 31, isPrimary: true })); (at as HTMLElement).click?.(); await q.sleep(900); }
      if (!seen('[data-edit-tab="tune"]').length) throw Error('創意拼圖沒有調節：' + seen('[data-edit-tab]').map(e => e.dataset.editTab).join()); await tap('[data-edit-tab="tune"]'); await toolCells(say, '創意拼圖・調節', 'cell-collage');
      await tap('[data-edit-tab="effect"]', 1200); let pen: HTMLElement | undefined; for (const e of seen('[data-fx-card]')) { e.click(); await q.sleep(300); pen = seen('[data-fx-card] [aria-label="調整細項"]')[0]; if (pen) break; } if (!pen) throw Error('創意拼圖沒有特效細項'); pen.click(); await q.sleep(500); await toolCells(say, '創意拼圖・特效細項');
    } catch (e: any) { say(false, `出錯：${String(e?.message ?? e)}`); } finally { delete (window as any).__abaiQAFiles; await q.backHome(); }
    return out();
  };
  return [{ id: 'roundCells', name: '編輯、創意拼圖：圓形按鈕和名稱在那一排正中間', run: roundCells }, { id: 'autoHint', name: '遮色片、藝術效果：找不到主體／人物時有提示、介面不閃', run: autoHint }, { id: 'rareShots', name: '把少見的提示和畫面都拍下來（給使用者挑）', run: rareShots }];
}
