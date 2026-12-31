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
      for (const [kind, want] of [['subject', '這張照片裡沒有找到明顯的主體'], ['person', '這張照片裡沒有找到人物']] as const) {
        const before = undo()?.disabled; let gone = 0, slider = 0, n = 0, showed = 0, busy = false; const t0 = performance.now(); document.querySelector<HTMLElement>(`[data-mask-type="${kind}"]`)!.click();
        while (performance.now() - t0 < 6000) { await frame(); n++; if (!seen('[data-mask-types]').length) gone++; if (seen('[data-mask-tools] input[type=range], [data-tool-slider]').length) slider++; const t = tip(); if (t.includes('正在選取')) busy = true; if (t.includes(want)) { showed = performance.now() - t0; break; } }
        if (showed) await q.sleep(300); if (showed) await full(kind === 'subject' ? '01-遮色片找不到主體' : '02-遮色片找不到人物');
        say(showed > 0, `${kind === 'subject' ? '主體' : '人物'}：找不到有提示（按下後 ${showed.toFixed(0)}ms${busy ? '，途中有「正在選取」' : ''}）`); say(gone === 0 && slider === 0, `介面沒有閃（${n} 格裡離開選單 ${gone} 格）`);
        await wait(() => tip() === '選一種遮色片', 5000); say(tip() === '選一種遮色片', '提示自己消失、回到原本的說明'); say(undo()?.disabled === before, '沒有多一步「上一步」');
      }
      await q.backHome();
      q.enter('art'); await wait(() => seen('.art-panel').length, 30000); await q.sleep(3000); artTap('範圍'); await q.sleep(400); const on = () => seen('.art-controls .art-presets button').find(x => x.getAttribute('aria-pressed') === 'true')?.textContent?.trim(), was = on(); artTap('主體');
      const pill = () => document.querySelector<HTMLElement>('[data-hint="art"][data-on="1"]'); let moved = 0; const t1 = performance.now(); while (performance.now() - t1 < 6000 && !pill()?.textContent?.includes('沒有找到')) { await frame(); if (on() !== was) moved++; }
      say(!!pill()?.textContent?.includes('沒有找到明顯的主體'), `藝術效果：找不到主體有提示（${pill()?.textContent ?? '沒有'}）`); await q.sleep(260);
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
    try {
      await part('系統提示框', async () => { if (!qa?.sampleAlert) throw Error('沒有原生'); for (const [n, text, confirm] of [['10-系統框一句話', '這段影片讀不進來，換一個格式試試（MP4 最穩）', false], ['11-系統框多行', '有 2 張無法處理，已略過，其餘 6 張照常加入：\nIMG_0001.HEIC\nIMG_0002.HEIC', false], ['12-系統框要確認', '刪除這 3 張照片？', true]] as const) { await qa.sampleAlert({ text, confirm }); await shot(n, 500); await qa.sampleAlert({}); await q.sleep(200); } });
      await part('相機提示', async () => {
        const b = document.querySelector<HTMLElement>('[data-home-tile="camera"]'); if (!b) throw Error('找不到相機'); b.click(); await wait(() => document.querySelector('button[aria-label="拍照"]'), 15000); await q.sleep(2000); const n = x.cameraNotice; if (!n) throw Error('沒有接到');
        n('未能拍攝，請再拍一次'); await shot('30-相機短提示', 400); n('手機太燙，相機先休息一下，涼下來會自動恢復', { stay: true }); await shot('31-相機長提示', 400); n('未開啟相機權限。請到 iPhone 設定允許 ABAI 使用相機。', { stay: true, settings: true }); await shot('32-相機沒有權限', 400); n('');
        document.querySelector<HTMLElement>('button[aria-label="返回主頁"]')?.click(); await q.sleep(1500);
      });
      await part('主頁', async () => {
        await q.backHome(); await q.sleep(800);
        for (const [n, on, off] of [['20-登入錯誤', () => { x.homeLogin?.(true); x.homeLoginErr?.('驗證碼不正確或已過期'); }, () => { x.homeLoginErr?.(''); x.homeLogin?.(false); }], ['21-登入等待', () => { x.homeLogin?.(true); x.homeLoginStep?.('busy'); }, () => { x.homeLoginStep?.('id'); x.homeLogin?.(false); }], ['22-刪除帳號', () => x.homeDelete?.(true), () => x.homeDelete?.(false)], ['23-登出確認', () => x.homeLogout?.(true), () => x.homeLogout?.(false)], ['24-會員頁儲存失敗', () => { x.homePlan?.(true); setTimeout(() => x.planError?.(true), 900); }, () => { x.planError?.(false); x.homePlan?.(false); }]] as [string, () => void, () => void][]) { on(); await shot(n, 1800); off(); await q.sleep(700); }
      });
      await part('專案空白頁', async () => { x.homeNav?.('projects'); for (const [k, n] of [['draft', '25-沒有草稿'], ['saved', '26-沒有已儲存的專案']] as const) { x.homeFilter?.(k); await q.sleep(900); if (seen('[data-project-empty-icon]').length) await full(n); } x.homeFilter?.('all'); x.homeNav?.('home'); });
      await part('相簿', async () => {
        const { openGallery } = await import('./nativeGallery'); void openGallery({ limit: 1, filter: 'images' } as any).catch(() => null); await wait(() => x.galleryStatus, 5000); await q.sleep(1500);
        x.galleryStatus('denied'); await shot('50-相簿沒有權限'); x.galleryStatus('restricted'); await shot('51-相簿被限制'); x.galleryStatus('error'); await shot('52-相簿權限確認失敗'); x.galleryStatus('authorized'); /* 「讀取失敗」不拍：後面會露出使用者自己的照片 */ x.galleryTotal(0); await shot('54-相簿沒有照片'); x.galleryStatus('limited'); await shot('55-相簿只開放部分且沒有照片');
        x.galleryStatus('denied'); await q.sleep(300); const bye = seen('[data-abai-gallery] button[aria-label="返回"]')[0]; bye?.click(); await q.sleep(900);
      });
      await part('仿色錯誤', async () => { const f = await q.photos(1); w.__abaiQAFiles = () => f; q.enter('match'); await q.settle(); await q.sleep(2500); x.matchAiError?.('儲存失敗，請再試一次'); await shot('40-仿色錯誤', 400); x.matchAiError?.(''); });
      await part('點陣文字錯誤', async () => { const f = await q.photos(1); w.__abaiQAFiles = () => f; q.enter('dot'); await shot('41-點陣文字處理中', 1200); await q.sleep(8000); x.dotStatus?.('error'); await shot('42-點陣文字失敗', 500); });
      await part('匯出影片進度', async () => { const f = await q.photos(2); w.__abaiQAFiles = () => f; q.enter('collage'); await q.settle(); await q.sleep(3000); if (!x.collageVideoProg) throw Error('沒有接到'); x.collageVideoProg(.42); await shot('43-匯出影片進度', 600); x.collageVideoProg(null); await q.sleep(400); });
    } finally { delete w.__abaiQAExpose; await q.backHome(); }
    return out();
  };
  return [{ id: 'autoHint', name: '遮色片、藝術效果：找不到主體／人物時有提示、介面不閃', run: autoHint }, { id: 'rareShots', name: '把少見的提示和畫面都拍下來（給使用者挑）', run: rareShots }];
}
