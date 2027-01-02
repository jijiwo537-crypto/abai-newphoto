import { shellSteps } from "./nativeQAShell";
import { zoomSteps } from "./nativeQAZoom";
import { rareSteps } from "./nativeQARare";
import { dotSteps } from "./nativeQADot";
import { QA_BACKUP, isProtect, protectOrder, selectsStep } from "./qaProtect";
import { IS_QA_APP } from "./appVariant";   // 獨立測試 App 裡沒有使用者的作品，留下的草稿都是測試自己的
import { crosspageSteps, snapSpeedCheck, swapLiftCheck } from "./nativeQACrosspage";
/* iOS 模擬器自動測試（對應 ios/App/App/QAPlugin.swift、.github/workflows/ios.yml）。
 *
 * 平常不做任何事：只有 CI 用「-abaiQA 情境」打開 App 時才會跑。
 * 每一步寫一行 ABAIQA 紀錄，CI 同時定時截圖，兩邊對起來就知道每個畫面長怎樣、哪一步卡住。
 *   save          產生一張照片、一段影片，直接存進相簿（順便讓相簿裡有東西可以選）
 *   video         原生編碼、網頁編碼各輸出一段影片，記錄進度和花的時間，再把成品讀回來播放、跳格
 *   gallery       打開自己的相簿畫面、選三張、按完成
 *   tool:<名稱>   從主頁點進工具（art、dot、collage、layout、beauty、match、edit），
 *                 從相簿選第一張照片，進到工具畫面後記錄版面位置
 *   layoutvideo   跨頁拼圖選一段影片、按儲存，盯著輸出進度 */
import { nativePlugin, fileSrc, rememberNativeFile, nativeVideoFile } from './nativeBridge';
import { startFrameProbe, summarizeFrameWork, watchPhotoCanvas } from './nativeQAFrameProbe';
import { previewAudioState } from './videoSource';
import type { InspectTiledOriginal } from './tiledExport';

interface QAApi { scenario(): Promise<{ scenario: string }>; log(o: { msg: string }): Promise<void>; assets?(): Promise<{ items: { name: string; path: string; size: number }[] }> }

let qa: QAApi | null = null;
/* 紀錄同時放進 window.__abaiQALog：原生那邊每秒來收一次（外掛呼叫不通時也拿得到） */
const buf: string[] = ((window as any).__abaiQALog ||= []);
const log = (msg: string) => { if (qa) void qa.log({ msg }).catch(() => buf.push(msg)); else buf.push(msg); };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | null | undefined | false, ms: number, what: string): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`等不到：${what}`);
    await sleep(200);
  }
}

/** 測試程式現在的動作：寫進穩定性心跳，網頁程序被關掉時紀錄看得出停在哪一步 */
import { gpuTraceMB, gpuTraceTop, heapTraceMB, heapTraceSummary, heapGrowthTop, heapImgMB, heapImgTop, glHeavyTake } from './qaGpuTrace';
/* 12/13 逐點診斷：「柔光＋陰影 1」那一項的成品／畫面。放模組層：修圖前半／後半是兩次呼叫，兩項可能分在不同半 */
let probeRef: { nat: Uint8ClampedArray; pv: Uint8ClampedArray; H: number } | null = null;
/** 測試規則版本：改到「某項測試怎麼做、怎麼判定」時加一（聰明略過的指紋會跟著變，所有項目重跑一次）。
    只是加量測、改回報文字就不要動它（見 vite.config.ts 的 qaFingerprints） */
/** 原生開關（12/8 起 App 裡預設打開）：這一輪是原生（'1'）還是網頁畫法對照（'0'）；各項比對完用 natRestore 回到這一輪的設定 */
const NAT_FLAGS = ['abaiNativeCollage', 'abaiNativeCollageGlobal', 'abaiNativeCollageSpatial', 'abaiNativeCollageSeam', 'abaiNativeEdit'];
let NAT_MODE: '0' | '1' = '1';
const natRestore = () => { try { for (const k of NAT_FLAGS) localStorage.setItem(k, NAT_MODE); localStorage.setItem('abaiqa:natSet', String(Date.now())); } catch { /* 無痕 */ } };

export const QA_RULES_VERSION = 22;
/** 這一版只跑這幾項（找閃退原因用）；過了 until 自動恢復整套 */
const QA_FOCUS: { only: string[]; until: string } = { only: [], until: '2026-12-06T00:00:00+08:00' };
let crumbsBetween: (t0: number, t1: number) => string[] = () => [];
void import('./stability').then(m => { crumbsBetween = m.crumbsBetween; }).catch(() => {});
/* 12/21：長測試中途記進度（寫進實機紀錄）：卡住時看得出停在哪一步；單項逾時也報這一步 */
let stepProg = '';
const filmProg = (s: string) => { stepProg = s; log(`　…${s}`); };
const crumb = (s: string) => { void import('./stability').then(m => m.stabilityCrumb(s)).catch(() => {}); return s; };
const visible = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const buttons = () => Array.from(document.querySelectorAll('button')).filter(visible) as HTMLButtonElement[];
/* 12/26：首頁「繼續上次」的專案卡也寫著工具名稱，有舊草稿時會點到卡片、打開舊的那份 → 先找真正的按鈕，都沒有才用卡片 */
const findButton = (re: RegExp) => { const m = buttons().filter(b => re.test(`${b.getAttribute('aria-label') || b.getAttribute('title') || ''} ${(b.textContent || '').trim()}`.trim())); return m.find(b => !b.closest('[data-project-card]')) ?? m[0]; };
const click = (el: HTMLElement) => { el.click(); };

function logButtons(tag: string) {
  const names = buttons().map(b => (b.getAttribute('aria-label') || b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)).filter(Boolean);
  log(`${tag} buttons: ${names.slice(0, 60).join(' | ')}`);
}

function logLayout(tag: string) {
  const vw = innerWidth, vh = innerHeight;
  /* 畫面上最大的幾塊：看工具有沒有整個往下移 */
  const blocks = Array.from(document.querySelectorAll('#root *')).filter(visible)
    .map(el => ({ el, r: (el as HTMLElement).getBoundingClientRect() }))
    .filter(({ r }) => r.width >= vw * 0.9 && r.height >= 40)
    .slice(0, 6)
    .map(({ el, r }) => `${el.tagName.toLowerCase()}.${String((el as HTMLElement).className || '').split(' ').slice(0, 3).join('.')}@${Math.round(r.top)}-${Math.round(r.bottom)}`);
  log(`${tag} viewport ${vw}x${vh} safeTop=${getComputedStyle(document.documentElement).getPropertyValue('--sat') || '?'} blocks: ${blocks.join(' ; ')}`);
}

async function makePhoto(hue = -1): Promise<File> {
  const c = document.createElement('canvas');
  c.width = 1600; c.height = 1200;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 1600, 1200);
  grd.addColorStop(0, hue < 0 ? '#ff7a59' : `hsl(${hue} 80% 60%)`); grd.addColorStop(1, hue < 0 ? '#3b5bff' : `hsl(${hue + 40} 80% 50%)`);
  g.fillStyle = grd; g.fillRect(0, 0, 1600, 1200);
  g.fillStyle = '#fff'; g.font = 'bold 160px sans-serif'; g.fillText('ABAI QA', 360, 650);
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.9));
  return new File([blob!], 'qa.jpg', { type: 'image/jpeg' });
}

function testCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const draw = (i: number) => {
    g.fillStyle = `hsl(${(i * 4) % 360} 70% 45%)`; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(80 + (i * 12) % (w - 160), h / 2, 70, 0, Math.PI * 2); g.fill();
    g.font = 'bold 64px sans-serif'; g.fillText(`frame ${i}`, 40, 90);
  };
  return { c, draw };
}

async function encodeTest(which: 'native' | 'web', frames = 90): Promise<Blob | null> {
  const { encodeCanvasFrames } = await import('./frameExactVideo');
  const { c, draw } = testCanvas(1280, 720);
  const t0 = performance.now();
  let lastLogged = -1;
  try {
    const blob = await encodeCanvasFrames({
      canvas: c, fps: 30, frames, bitrate: 8_000_000, webOnly: which === 'web',
      draw: i => draw(i),
      onProgress: f => {
        const pct = Math.floor(f * 100 / 10) * 10;
        if (pct !== lastLogged) { lastLogged = pct; log(`video ${which} progress ${pct}% at ${Math.round(performance.now() - t0)}ms`); }
      },
    });
    log(`video ${which} done: ${blob ? `${blob.type} ${blob.size} bytes` : 'null（這條路做不到）'} in ${Math.round(performance.now() - t0)}ms`);
    return blob;
  } catch (e: any) {
    log(`video ${which} FAILED after ${Math.round(performance.now() - t0)}ms: ${String(e?.message ?? e)}`);
    return null;
  }
}

/** 手機溫度（0 正常～3 過熱）、有沒有開省電 */
const phoneHealth = async (): Promise<string> => { try { const { registerPlugin } = await import('@capacitor/core'), h = await registerPlugin<any>('ABAIQA').health(); return `手機溫度 ${['正常', '微熱', '偏熱（系統會降速）', '過熱'][h.thermal] ?? h.thermal}${h.lowPower ? '、省電模式' : ''}`; } catch { return '手機溫度沒量到'; } };
/** 什麼都不做時螢幕每格多久：這時候就慢＝系統在忙，不是正在測的那個畫面 */
const nextFrame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
/** 從現在起 App 開過的每一支 <video> 都記下來；回傳的函式叫一次＝結束，回報還掛著檔案的有幾支（沒關就會拖慢下一個有影片的工具） */
const watchVideos = () => { const opened: HTMLVideoElement[] = [], make = document.createElement; (document as any).createElement = function (...a: any[]) { const el = (make as any).apply(document, a); if (el instanceof HTMLVideoElement) opened.push(el); return el; };
  return () => { delete (document as any).createElement; const left = opened.filter(v => v.hasAttribute('src')); return { n: left.length, text: `離開後還開著的影片 ${left.length}／${opened.length} 支${left.length ? `：${left.map(v => `${v.isConnected ? '還在頁面上' : '已拿掉'}${v.paused ? '停著' : '還在播'} ${v.src.slice(-18)}`).join('、')}` : ''}` }; }; };
const idleFrames = async (ms = 1500): Promise<string> => { const g: number[] = []; let p = await nextFrame().then(() => performance.now()); const e = p + ms; while (p < e) { await nextFrame(); const n = performance.now(); g.push(n - p); p = n; } g.sort((x, y) => x - y); return `每格 中位 ${g[g.length >> 1].toFixed(1)}ms、p90 ${g[Math.floor(g.length * .9)].toFixed(1)}ms；${await phoneHealth()}`; };

/** n 支直式 1080×1920、3 秒、第一格就很亮的測試影片。App 裡走原生編碼並加上聲音，跟相簿選進來的一樣只交原生路徑 */
async function soundClips(n: number, fps = 30): Promise<File[]> {
  const { encodeCanvasFrames } = await import('./frameExactVideo'), out: File[] = [];
  /* 電腦空跑：用事先做好的有聲影片 */
  const ready = (window as any).__qaClips as string[] | undefined;
  if (ready) { for (let k = 0; k < n; k++) out.push(new File([await (await fetch(ready[k % ready.length])).blob()], `clip${k}.mp4`, { type: 'video/mp4' })); return out; }
  for (let k = 0; k < n; k++) {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const g = c.getContext('2d')!;
    let audioSources: any[] | undefined;
    if (!(window as any).__qaDry) {
      const rate = 44100, len = rate * 3, buf = new DataView(new ArrayBuffer(44 + len * 2)), str = (o: number, t: string) => [...t].forEach((x, i) => buf.setUint8(o + i, x.charCodeAt(0)));
      str(0, 'RIFF'); buf.setUint32(4, 36 + len * 2, true); str(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true); buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); str(36, 'data'); buf.setUint32(40, len * 2, true);
      for (let i = 0; i < len; i++) buf.setInt16(44 + i * 2, Math.sin(i / rate * 2 * Math.PI * (330 + k * 110)) * 1200, true);   // 很小聲
      const { blobToNativeFile } = await import('./nativeImage'); const wav = await blobToNativeFile(new Blob([buf.buffer]), 'wav'); audioSources = [{ currentSrc: fileSrc(wav), src: fileSrc(wav) }];
    }
    const blob = await encodeCanvasFrames({ canvas: c, fps, frames: fps * 3, bitrate: 12_000_000, audioSources, draw: q0 => { const i = q0 * 30 / fps;
      const a = g.createLinearGradient(0, 0, 1080, 1920); a.addColorStop(0, `hsl(${k * 110 + i} 75% 62%)`); a.addColorStop(1, `hsl(${k * 110 + 60 + i} 75% 45%)`); g.fillStyle = a; g.fillRect(0, 0, 1080, 1920);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(140 + (i * 9) % 800, 960, 120, 0, 7); g.fill(); for (let q = 0; q < 60; q++) { g.fillStyle = `hsla(${q * 23} 60% 60% / .6)`; g.fillRect((q * 197 + i * 3) % 1080, (q * 331) % 1920, 70, 50); } } });
    if (!blob) throw new Error('做不出測試影片');
    if ((window as any).__qaDry) { out.push(new File([blob], `clip${k}.mp4`, { type: 'video/mp4' })); continue; }
    const { blobToNativeFile } = await import('./nativeImage');
    out.push(nativeVideoFile({ path: await blobToNativeFile(blob, 'mp4'), name: `clip${k}.mp4`, type: 'video/mp4' }));
  }
  return out;
}

async function playbackTest(blob: Blob) {
  const { seekVideosTo } = await import('./frameExactVideo');
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.src = URL.createObjectURL(blob);
  try {
    await waitFor(() => v.readyState >= 1, 8000, 'loadedmetadata');
    log(`playback duration=${v.duration.toFixed(2)} size=${v.videoWidth}x${v.videoHeight}`);
    await seekVideosTo([v], 1.5);
    const c = document.createElement('canvas'); c.width = 64; c.height = 36;
    c.getContext('2d')!.drawImage(v, 0, 0, 64, 36);
    const px = c.getContext('2d')!.getImageData(32, 18, 1, 1).data;
    log(`playback seek 1.5s readyState=${v.readyState} centerPixel=${px[0]},${px[1]},${px[2]}`);
  } catch (e: any) { log(`playback FAILED: ${String(e?.message ?? e)}`); }
  finally { URL.revokeObjectURL(v.src); }
}

async function scenarioSave() {
  const { saveToPhotos } = await import('./nativePhotos');
  const photo = await makePhoto();
  log(`save photo: ${JSON.stringify(await saveToPhotos([photo]))}`);
  const vid = await encodeTest('native', 120);
  if (vid) log(`save video: ${JSON.stringify(await saveToPhotos([new File([vid], 'qa.mp4', { type: 'video/mp4' })]))}`);
}

async function scenarioVideo() {
  log(`video support: VideoEncoder=${typeof (window as any).VideoEncoder} MediaRecorder=${typeof (window as any).MediaRecorder} mp4=${typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.('video/mp4')}`);
  const n = await encodeTest('native');
  if (n) await playbackTest(n);
  const w = await encodeTest('web');
  if (w) await playbackTest(w);
}

async function pickInGallery(n: number, wantVideo = false) {
  const cells = await waitFor(() => {
    const all = Array.from(document.querySelectorAll('[data-abai-gallery] .abg-cell')) as HTMLElement[];
    const real = all.filter(c => c.tagName === 'BUTTON');
    return real.length ? real : null;
  }, 15000, '相簿的照片格子');
  await sleep(1500);   // 讓縮圖淡入，截圖看得到
  const pool = cells.filter(c => (c.getAttribute('aria-label') || '').startsWith('影片') === wantVideo);
  log(`gallery shows ${cells.length} cells (${pool.length} ${wantVideo ? 'videos' : 'photos'}) title="${document.querySelector('[data-abai-gallery] .text-\\[16px\\].font-semibold')?.textContent ?? ''}"`);
  const chosen = (pool.length ? pool : cells).slice(0, n);
  for (const c of chosen) { click(c); await sleep(350); }
  const done = Array.from(document.querySelectorAll('[data-abai-gallery] button')).find(b => /^完成/.test(b.textContent || '')) as HTMLButtonElement | undefined;
  if (document.querySelector('[data-abai-gallery]') && done && !done.disabled) { await sleep(800); click(done); }
  await waitFor(() => !document.querySelector('[data-abai-gallery]'), 30000, '相簿收起來');
  log('gallery closed');
}

async function scenarioGallery() {
  const { openGallery } = await import('./nativeGallery');
  const pending = openGallery({ limit: 0, filter: 'any' });
  await pickInGallery(3);
  const files = await pending;
  log(`gallery result: ${files === null ? 'null' : files.map(f => `${f.name}(${f.type},${f.size})`).join(', ')}`);
}

const TOOL_ENTRY: Record<string, RegExp> = {
  art: /開啟藝術效果|Art/i, dot: /開啟點陣文字|Dot/i, collage: /創意拼圖/, layout: /跨頁拼圖/,
  beauty: /美顏/, match: /仿色/, edit: /^\s*編輯\s*$|add_photo_alternate\s*編輯/,
};

/* 模擬器的相簿權限沒辦法自動給「完整取用」（iOS 18 一定會跳系統詢問框），
   所以工具測試直接把測試用的照片／影片交給匯入那一步，不經過相簿畫面 */
let qaVideo: File | null = null;
async function provideFiles(n: number, native = false) {
  const photos: File[] = [];
  for (let i = 0; i < n; i++) {
    const p = await makePhoto(native ? i * 110 : -1);
    if (!native) { photos.push(p); continue; }
    /* 跟 App 自己的相簿一樣：原圖先存成原生檔案，再讀回來變成 File，並記下原生路徑 */
    const { blobToNativeFile } = await import('./nativeImage');
    const { fileSrc, rememberNativeFile } = await import('./nativeBridge');
    const path = await blobToNativeFile(p, 'jpg');
    const f = new File([await (await fetch(fileSrc(path))).blob()], `qa${i}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
    rememberNativeFile(f, path);
    photos.push(f);
  }
  (window as any).__abaiQAFiles = (filter: string) => {
    log(`import intercepted (filter=${filter}) → ${filter === 'videos' || (filter === 'any' && qaVideo) ? 'video' : `${n} photo(s)`}`);
    if (filter === 'videos' || (filter === 'any' && qaVideo)) return qaVideo ? [qaVideo] : photos;
    return photos;
  };
}

async function scenarioTool(name: string) {
  const re = TOOL_ENTRY[name];
  if (!re) { log(`unknown tool ${name}`); return; }
  await provideFiles(name === 'collage' || name === 'layout' ? 2 : 1);
  const btn = await waitFor(() => findButton(re), 15000, `主頁的 ${name} 按鈕`);
  log(`tool ${name}: tap "${(btn.getAttribute('aria-label') || btn.textContent || '').trim().slice(0, 20)}"`);
  click(btn);
  for (const t of [3000, 4000, 6000]) {
    await sleep(t);
    logLayout(`tool ${name} +${t}`);
  }
  logButtons(`tool ${name}`);
}

/* 實機壓力測試（在自己的 iPhone 上跑：桌面的「ABAI壓力測試.command」）。
   反覆用 1200 萬像素的照片做最容易出事的操作，每一步記錄，結果同時寫進「穩定性紀錄」（設定 → 問題反饋 → 複製穩定性紀錄）：
     ① 創意拼圖：5 張照片、開無縫、存檔、回主頁
     ② 編輯：1 張照片、套濾鏡、存檔、回主頁
   跑完寫「壓力測試完成」。中途閃退的話，穩定性紀錄裡會有「網頁程序被 iOS 關掉」或「App 沒有正常結束」，以及當時做到第幾輪。 */
async function makeBigPhoto(i: number): Promise<File> {
  const c = document.createElement('canvas'); c.width = 4032; c.height = 3024;
  const g = c.getContext('2d')!;
  const grd = g.createLinearGradient(0, 0, 4032, 3024); grd.addColorStop(0, `hsl(${i * 70} 70% 45%)`); grd.addColorStop(1, `hsl(${i * 70 + 50} 70% 65%)`);
  g.fillStyle = grd; g.fillRect(0, 0, 4032, 3024);
  for (let k = 0; k < 600; k++) { g.fillStyle = `hsla(${(i * 70 + k * 17) % 360},60%,${30 + k % 50}%,.4)`; g.fillRect((k * 397) % 4032, (k * 613) % 3024, 160, 120); }
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.9)); c.width = c.height = 0;
  return new File([blob!], `stress${i}.jpg`, { type: 'image/jpeg' });
}
async function backHome() {
  for (let k = 0; k < 4; k++) {
    /* 12/10：主頁一直在底下，拼圖蓋在上面時主頁按鈕也找得到 → 以為回到主頁了，其實拼圖還開著（照片沒放、記憶體檢查誤判）。拼圖畫面要真的不見 */
    if (findButton(TOOL_ENTRY.collage) && findButton(/美顏/) && !document.querySelector('[data-creative-stage]')) return true;
    const back = findButton(/^返回$|chevron_left|arrow_back/) || (document.querySelector('header button') as HTMLElement | null);
    if (back) click(back as HTMLElement);
    await sleep(900);
    const discard = findButton(/^(放棄|不儲存|離開)$/); if (discard) { click(discard); await sleep(900); }
  }
  if (document.querySelector('[data-creative-stage]')) logButtons('拼圖畫面關不掉');
  return !!findButton(TOOL_ENTRY.collage) && !document.querySelector('[data-creative-stage]');
}
/** 手機現在還能用多少記憶體（MB）；拿不到回 '?' */
async function memMB() {
  try {
    const p = await nativePlugin<{ beat(o: { where: string }): Promise<{ availableMB: number }> }>('Stability');
    /* 量記憶體也是一次回報：帶上最後動作，不然閃退前最後一次回報常常只剩「壓力測試」，看不出死在哪一步 */
    const { lastStabilityCrumb } = await import('./stability');
    const c = lastStabilityCrumb();
    return p ? (await p.beat({ where: '壓力測試' + (c ? `｜最後動作：${c}` : '') })).availableMB : '?';
  } catch { return '?'; }
}
async function scenarioStress(rounds = 8) {
  const { stabilityLog, stabilityCrumb, glContextStats, glContextSites } = await import("./stability");
  const note = (m: string) => { log(m); stabilityLog('壓力測試：' + m); stabilityCrumb('測試：' + m, true); };
  note(`開始，共 ${rounds} 輪`);
  (window as any).__abaiQAExitAnswer = 'discard';
  const photos: File[] = []; for (let i = 0; i < 5; i++) photos.push(await makeBigPhoto(i));
  for (let r = 1; r <= rounds; r++) {
    // ① 創意拼圖：5 張、無縫、存檔
    (window as any).__abaiQAFiles = () => photos;
    click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖按鈕'));
    await waitFor(() => document.querySelector('[data-creative-stage]'), 60000, '拼圖舞台'); await sleep(5000);
    const setting = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (setting) { click(setting); await sleep(800); }
    const seam = document.querySelector('[data-creative-seamless] input[type=range]') as HTMLInputElement | null;
    if (seam) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      for (const v of [20, 40, 60]) { setter.call(seam, String(v)); seam.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300); }
      seam.dispatchEvent(new Event('change', { bubbles: true })); seam.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await sleep(3000);
    }
    // 套整體特效（存檔最吃記憶體的情況）：選整個照片區 → 特效 → 第一顆可用的特效
    const objTab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null;
    const stage = document.querySelector('[data-creative-stage]') as HTMLElement | null;
    let fxOn = false;
    if (objTab && stage) {
      click(objTab); await sleep(800);
      const rc = stage.getBoundingClientRect();
      const hit = document.elementFromPoint(5, rc.top + 20) as HTMLElement | null;
      if (hit) { for (const t of ['pointerdown', 'pointerup', 'click']) hit.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: 5, clientY: rc.top + 20, pointerId: 1, isPrimary: true })); await sleep(1000); }
      const fxBtn = findButton(/^特效$/); if (fxBtn) { click(fxBtn); await sleep(800); }
      const card = document.querySelector('[data-fx-card="fxExposureSpill"]') as HTMLElement | null;
      if (card) { click(card); fxOn = true; await sleep(5000); }
      const setTab = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (setTab) { click(setTab); await sleep(1500); }
    }
    note(`第 ${r} 輪：整體特效${fxOn ? '已套用' : '沒套到（找不到按鈕，這一輪只測無縫）'}；存檔前可用記憶體 ${await memMB()}MB`);
    const save1 = findButton(/^儲存$/); if (save1) click(save1);
    // 拼圖的「儲存」會先跳出「儲存圖片／儲存影片」選單
    const photoItem = await waitFor(() => findButton(/儲存圖片/), 5000, '儲存圖片').catch(() => null);
    if (photoItem) click(photoItem);
    const ok1 = await waitFor(() => findButton(/拼下一張/), 180000, '拼圖存檔完成').then(() => true, e => { note(`第 ${r} 輪拼圖：${e.message}`); return false; });
    if (ok1) note(`第 ${r} 輪：創意拼圖存檔完成（存檔後可用記憶體 ${await memMB()}MB）`);
    const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(1200); }
    if (!(await backHome())) { note(`第 ${r} 輪：回不到主頁，停止`); return; }
    await sleep(3000);
    // ② 編輯：1 張、套濾鏡、存檔
    (window as any).__abaiQAFiles = () => [photos[r % 5]];
    click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕'));
    await sleep(8000);
    const f3 = buttons().find(b => (b.textContent || '').trim() === 'F3'); if (f3) { click(f3); await sleep(2500); }
    const save2 = findButton(/^儲存$/); if (save2) click(save2);
    const ok2 = await waitFor(() => findButton(/修下一張/), 180000, '編輯存檔完成').then(() => true, e => { note(`第 ${r} 輪編輯：${e.message}`); return false; });
    if (ok2) note(`第 ${r} 輪：編輯存檔完成`);
    const cont2 = findButton(/繼續編輯/); if (cont2) { click(cont2); await sleep(1200); }
    if (!(await backHome())) { note(`第 ${r} 輪：回不到主頁，停止`); return; }
    await sleep(3000);
  }
  note(`壓力測試完成：${rounds} 輪都沒有閃退`);
}

/* 跨頁拼圖選一段影片、按儲存，盯著進度 */
/* ── 全面實機驗證（桌面的「ABAI全面驗證.command」）────────────────────────────
   一輪就把每個工具最容易出事的情況一次做完，每一步記「✅／❌」到穩定性紀錄，最後一行是總結：
     修圖     4800 萬像素＋濾鏡＋特效 → 原尺寸存檔（大圖分條存檔、記憶體）
     批量     直、橫、透明 PNG 三張一起存
     創意拼圖 5 張 1200 萬像素、無縫＋整體特效 → 存檔（最吃記憶體的情況）
     美顏／仿色／藝術效果／跨頁拼圖  各存一次
   每一項都檢查：存得完、成品張數、成品不是全黑／全白；每輪前後記可用記憶體（多輪下來一直掉＝有東西沒放掉）。 */
/* ── 測試前後保護使用者資料（見 qaBackupUserData／qaRestoreUserData）── */
const QA_DATA = [{ db: 'abai-tools', stores: ['draft'] }, { db: 'abai-collage', stores: ['meta', 'blobs'] }];
const QA_BAK = 'abai-qa-backup';
const QA_LS = /draft|project/i;
function idbOpenOnce(name: string, upgrade?: (db: IDBDatabase) => void): Promise<IDBDatabase> {
  return new Promise((res, rej) => { const r = indexedDB.open(name); if (upgrade) r.onupgradeneeded = () => upgrade(r.result);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); r.onblocked = () => rej(Error(name + ' 被占用')); });
}
/* 只是打開資料庫：被中斷（例如 App 剛啟動還在整理資料庫）就等一下再試，最多 3 次；錯誤寫明是哪一個資料庫 */
async function idbOpen(name: string, upgrade?: (db: IDBDatabase) => void): Promise<IDBDatabase> {
  let last: any;
  for (let i = 0; i < 3; i++) { try { return await idbOpenOnce(name, upgrade); } catch (e) { last = e; await sleep(1000 * (i + 1)); } }
  throw Error(`打開 ${name} 失敗（試 3 次）：${last?.name ?? ''} ${last?.message ?? last}`);
}
function idbAll(db: IDBDatabase, store: string): Promise<[IDBValidKey, any][]> {
  return new Promise((res, rej) => { const out: [IDBValidKey, any][] = []; const t = db.transaction(store, 'readonly');
    const c = t.objectStore(store).openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out.push([x.key, x.value]); x.continue(); } };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}
function idbDone(t: IDBTransaction): Promise<void> { return new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? Error('中止')); }); }
async function qaUserData(mode: 'backup' | 'restore'): Promise<{ ok: boolean; detail: string }> {
  const names = new Set(((await (indexedDB as any).databases?.()) || []).map((d: any) => d.name));
  if (mode === 'backup') {
    if (names.has(QA_BAK)) { try { localStorage.setItem('abai:qa-noprune', '1'); } catch { /* */ } return { ok: true, detail: '已有上一輪沒還原的備份：保留那份（那才是使用者原本的資料），不重新備份' }; }
    try { localStorage.setItem('abai:qa-noprune', '1'); } catch { return { ok: false, detail: '無法暫停清檔，不跑測試' }; }
    const rows: { db: string; store: string; key: IDBValidKey; value: any }[] = []; const counts: string[] = [];
    for (const d of QA_DATA) { if (!names.has(d.db)) { counts.push(`${d.db} 沒有資料`); continue; }
      const db = await idbOpen(d.db); try { for (const st of d.stores) { if (!db.objectStoreNames.contains(st)) continue;
        const all = await idbAll(db, st).catch((e: any) => { throw Error(`讀 ${d.db}/${st} 失敗：${e?.name ?? ''} ${e?.message ?? e}`); }); for (const [key, value] of all) rows.push({ db: d.db, store: st, key, value }); counts.push(`${d.db}/${st} ${all.length} 筆`); } } finally { db.close(); } }
    const ls: Record<string, string> = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (QA_LS.test(k)) ls[k] = localStorage.getItem(k)!; }
    const bak = await idbOpen(QA_BAK, db => { db.createObjectStore('rows', { autoIncrement: true }); db.createObjectStore('ls'); });
    /* 一筆一個交易：哪一筆失敗看得出來；任何一筆失敗就整份備份刪掉，回報失敗（不留半份備份） */
    let phase = '';
    try {
      for (let i = 0; i < rows.length; i++) { const r = rows[i]; phase = `第 ${i + 1}/${rows.length} 筆（${r.db}/${r.store}/${String(r.key).slice(0, 40)}，${r.value?.constructor?.name ?? typeof r.value}）`;
        const t = bak.transaction('rows', 'readwrite'); t.objectStore('rows').add(r); await idbDone(t); }
      phase = 'localStorage'; const t = bak.transaction('ls', 'readwrite'); t.objectStore('ls').put(ls, 'ls'); t.objectStore('ls').put(Date.now(), 'at'); await idbDone(t);
    } catch (e: any) {
      bak.close(); await new Promise<void>(res => { const r = indexedDB.deleteDatabase(QA_BAK); r.onsuccess = r.onerror = r.onblocked = () => res(); });
      try { localStorage.removeItem('abai:qa-noprune'); } catch { /* */ }
      return { ok: false, detail: `備份寫入失敗於 ${phase}：${e?.name ?? ''} ${e?.message ?? e}（已刪掉半份備份；不要跑會動草稿的測項）` };
    }
    bak.close();
    return { ok: true, detail: `已備份：${counts.join('、')}；localStorage ${Object.keys(ls).length} 項；測試期間暫停清草稿照片檔` };
  }
  if (!names.has(QA_BAK)) { try { localStorage.removeItem('abai:qa-noprune'); } catch { /* */ } return { ok: false, detail: '找不到備份，沒有還原任何東西（不動現有資料；已恢復正常清檔）' }; }
  const bak = await idbOpen(QA_BAK); let rows: any[] = [], ls: Record<string, string> = {};
  try { rows = (await idbAll(bak, 'rows')).map(x => x[1]); ls = ((await idbAll(bak, 'ls')).find(x => x[0] === 'ls')?.[1]) || {}; } finally { bak.close(); }
  const counts: string[] = [];
  for (const d of QA_DATA) { if (!names.has(d.db) && !rows.some(r => r.db === d.db)) continue;
    const db = await idbOpen(d.db); try { const stores = d.stores.filter(st => db.objectStoreNames.contains(st)); if (!stores.length) continue;
      const t = db.transaction(stores, 'readwrite');
      for (const st of stores) { const os = t.objectStore(st); os.clear(); const mine = rows.filter(r => r.db === d.db && r.store === st);
        for (const r of mine) { if (os.keyPath !== null || os.autoIncrement) os.put(r.value); else os.put(r.value, r.key); } counts.push(`${d.db}/${st} ${mine.length} 筆`); }
      await idbDone(t); } finally { db.close(); } }
  const drop: string[] = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (QA_LS.test(k)) drop.push(k); }
  for (const k of drop) localStorage.removeItem(k); for (const [k, v] of Object.entries(ls)) localStorage.setItem(k, v);
  await new Promise<void>(res => { const r = indexedDB.deleteDatabase(QA_BAK); r.onsuccess = r.onerror = r.onblocked = () => res(); });
  try { localStorage.removeItem('abai:qa-noprune'); } catch { /* */ }
  return { ok: true, detail: `已還原：${counts.join('、')}；localStorage ${Object.keys(ls).length} 項；備份已刪、恢復正常清檔（測試留下的照片檔之後會被自動清掉）` };
}

async function makeSized(w: number, h: number, i: number, png = false, opt: { heic?: boolean; detail?: boolean } = {}): Promise<File> {
  /* 優先在原生做（跟從相簿選的照片一樣是原生檔、記著路徑）：網頁不用開一張幾千萬像素的畫布 */
  try {
    const q = await nativePlugin<{ makePhoto(o: { w: number; h: number; i: number; png: boolean; heic?: boolean; detail?: boolean }): Promise<{ path: string }> }>('ABAIQA');
    if (q?.makePhoto) {
      const { path } = await q.makePhoto({ w, h, i, png, ...opt });
      const { fileSrc, rememberNativeFile } = await import('./nativeBridge');
      const heic = /\.heic$/i.test(path), ext = heic ? 'heic' : png ? 'png' : 'jpg';
      const f = new File([await (await fetch(fileSrc(path))).blob()], `full${i}.${ext}`, { type: heic ? 'image/heic' : png ? 'image/png' : 'image/jpeg', lastModified: Date.now() });
      rememberNativeFile(f, path);
      return f;
    }
  } catch { /* 舊版 App：照下面在網頁做 */ }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  if (png) g.clearRect(0, 0, w, h);
  const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, `hsl(${i * 70} 70% 45%)`); grd.addColorStop(1, `hsl(${i * 70 + 50} 70% 65%)`);
  g.fillStyle = grd;
  if (png) { g.beginPath(); g.arc(w / 2, h / 2, Math.min(w, h) * 0.4, 0, Math.PI * 2); g.fill(); } else g.fillRect(0, 0, w, h);
  for (let k = 0; k < 400; k++) { g.fillStyle = `hsla(${(i * 70 + k * 17) % 360},60%,${30 + k % 50}%,.35)`; g.fillRect((k * 397) % w, (k * 613) % h, w / 25, h / 25); }
  const blob = await new Promise<Blob | null>(r => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.9)); c.width = c.height = 0;
  return new File([blob!], `full${i}.${png ? 'png' : 'jpg'}`, { type: png ? 'image/png' : 'image/jpeg' });
}
/** 成品頁上的成品圖：張數、最大那張的尺寸、每張是不是全黑／全白 */
async function resultImages() {
  /* 成品頁裡的成品圖全部算（批量時一排可以左右滑，畫面外的也要算進張數）；不在成品頁時才退回「畫面上看得到的大圖」 */
  const screen = document.querySelector('[data-export-screen]');
  const ims = (screen ? Array.from(screen.querySelectorAll('img')).filter(i => (i as HTMLImageElement).naturalWidth >= 400)
    : Array.from(document.querySelectorAll('img')).filter(i => visible(i) && (i as HTMLImageElement).naturalWidth >= 400)) as HTMLImageElement[];
  const out: { w: number; h: number; lum: number }[] = [];
  for (const im of ims) {
    await im.decode().catch(() => {});
    const c = document.createElement('canvas'); c.width = 24; c.height = 24; const g = c.getContext('2d')!;
    try { g.drawImage(im, 0, 0, 24, 24); const d = g.getImageData(0, 0, 24, 24).data; let l = 0; for (let i = 0; i < d.length; i += 4) l += d[i] + d[i + 1] + d[i + 2]; out.push({ w: im.naturalWidth, h: im.naturalHeight, lum: Math.round(l / 576 / 3) }); }
    catch { out.push({ w: im.naturalWidth, h: im.naturalHeight, lum: -1 }); }
  }
  return out;
}
async function scenarioFull(rounds = 1) {
  const { stabilityLog } = await import('./stability');
  const results: { name: string; ok: boolean; sec?: number; minMB?: number; detail: string }[] = [];
  const note = (m: string) => { log(m); stabilityLog('全面驗證：' + m); };
  const pass = (name: string, ok: boolean, detail: string, extra: { sec?: number; minMB?: number } = {}) => {
    results.push({ name, ok, detail, ...extra });
    note(`${ok ? '✅' : '❌'} ${name}　${detail}${extra.minMB != null ? `；過程中最低可用記憶體 ${extra.minMB}MB` : ''}`);
  };
  /* 每一項都在背景每秒量一次「手機還能給這個 App 多少記憶體」，記下最低點：
     閃退（被系統收掉）幾乎都發生在這個數字見底的時候，比只看開始／結束準得多 */
  const sampleMem = () => {
    let min = Infinity, alive = true;
    const tick = async () => { while (alive) { const m = await memMB(); if (typeof m === 'number' && m > 0) min = Math.min(min, m); await sleep(1000); } };
    void tick();
    return () => { alive = false; return Number.isFinite(min) ? min : undefined; };
  };
  /* 等工具真的準備好（載入畫面收掉、儲存按鈕可以按），不再固定乾等 9 秒：快的工具馬上往下，慢的最多等 45 秒 */
  const settle = async (maxMs = 45000) => {
    await sleep(1200);
    await waitFor(() => {
      const busy = document.querySelector('[data-editor-initial-loading],[data-import-spinner]');
      const save = findButton(/^儲存$/) as HTMLButtonElement | undefined;
      return !busy && save && !save.disabled ? true : null;
    }, maxMs, '工具準備好').catch(() => null);
    await sleep(800);
  };
  (window as any).__abaiQAExitAnswer = 'discard';
  note(`開始，共 ${rounds} 輪；可用記憶體 ${await memMB()}MB`);
  const big12 = [] as File[]; for (let i = 0; i < 5; i++) big12.push(await makeSized(i % 2 ? 3024 : 4032, i % 2 ? 4032 : 3024, i));
  const big48 = await makeSized(8064, 6048, 7);
  const mixed = [await makeSized(3024, 4032, 1), await makeSized(4032, 3024, 2), await makeSized(3000, 3000, 3)];
  /** 從主頁進工具（交給它 files）、做 prep、按儲存（有選單就選圖片）、等成品頁、檢查成品 */
  const runTool = async (name: string, entry: RegExp, files: File[], done: RegExp, expect: number, prep?: () => Promise<void>, enter?: () => void) => {
    const t0 = Date.now();
    note(`開始：${name}`);
    const stopMem = sampleMem();
    const ex = () => ({ sec: Math.round((Date.now() - t0) / 1000), minMB: stopMem() });
    try {
      (window as any).__abaiQAFiles = () => files;
      if (enter) enter(); else click(await waitFor(() => findButton(entry), 20000, `${name}按鈕`));
      await settle();
      if (prep) await prep();
      const save = await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕'); click(save);
      const item = await waitFor(() => findButton(/^儲存圖片$|儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
      await waitFor(() => findButton(done), 300000, `${name}存檔完成`);
      await sleep(1500);
      const imgs = await resultImages();
      /* 讀不到成品像素（lum = -1）不能當作沒問題：那代表根本沒驗證到成品，一律算失敗 */
      const bad = imgs.filter(x => x.lum < 0 || (name !== '點陣文字' && (x.lum < 8 || x.lum > 250)));
      const ok = imgs.length >= expect && bad.length === 0;
      pass(name, ok, `${Math.round((Date.now() - t0) / 1000)} 秒；成品 ${imgs.map(x => `${x.w}×${x.h}${x.lum < 0 ? '' : `(亮度${x.lum})`}`).join('、') || '沒看到'}${bad.length ? (bad.some(x => x.lum < 0) ? '；有成品讀不到像素' : '；有全黑或全白') : ''}${imgs.length < expect ? `；應該有 ${expect} 張` : ''}`, ex());
    } catch (e: any) { pass(name, false, String(e?.message ?? e), ex()); }
    const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(1200); }
    if (!(await backHome())) { pass(`${name}：回主頁`, false, '回不到主頁'); }
    await sleep(2500);
  };
  const tapText = async (re: RegExp) => { const b = buttons().find(x => re.test((x.textContent || '').trim())); if (b) { click(b); await sleep(2000); return true; } return false; };
  for (let r = 1; r <= rounds; r++) {
    const m0 = await memMB();
    note(`── 第 ${r} 輪開始，可用記憶體 ${m0}MB`);
    await runTool('修圖 4800 萬像素＋濾鏡＋特效', TOOL_ENTRY.edit, [big48], /修下一張/, 1, async () => {
      /* 要驗證的步驟做不到就是失敗，不能只記一句「略過」然後整項照樣通過 */
      if (!(await tapText(/^F3$/))) pass('修圖：套用濾鏡 F3', false, '找不到 F3');
      if (await tapText(/^特效$/)) { const c = document.querySelector('[data-fx-tool]:not([data-fx-tool="fxNone"])') as HTMLElement | null; if (c) { click(c); await sleep(4000); } else pass('修圖：套用特效', false, '找不到特效卡'); }
      else pass('修圖：套用特效', false, '找不到特效分頁');
    });
    await runTool('批量：直＋橫＋方 三張', TOOL_ENTRY.edit, mixed, /修下一張/, 3, async () => { await tapText(/^F5$/); });
    const seamless = async () => {
      const setting = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (setting) { click(setting); await sleep(800); }
      const seam = document.querySelector('[data-creative-seamless] input[type=range]') as HTMLInputElement | null;
      if (seam) { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; for (const v of [20, 40, 60]) { set.call(seam, String(v)); seam.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300); } seam.dispatchEvent(new Event('change', { bubbles: true })); await sleep(3000); return true; }
      pass('創意拼圖：無縫滑桿', false, '找不到無縫滑桿'); return false;
    };
    await runTool('創意拼圖：5 張＋無縫', TOOL_ENTRY.collage, big12, /拼下一張/, 1, async () => { await seamless(); });
    /* 編輯裡的拼圖（相簿上排選「拼圖」）：5 張、無縫＋整體特效 —— 存檔最吃記憶體的情況 */
    {
      const editBtn = await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕').catch(() => null);
      const input = document.querySelector('input[data-pick-modes]') as HTMLInputElement | null;
      if (!input) pass('編輯裡的拼圖：5 張、無縫＋整體特效', false, '找不到匯入入口');
      else {
        void editBtn;
        await runTool('編輯裡的拼圖：5 張、無縫＋整體特效', /^$/, big12, /拼下一張/, 1, async () => {
          await seamless();
          const objTab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null, stage = document.querySelector('[data-creative-stage]') as HTMLElement | null;
          let fxOn = false;
          if (objTab && stage) {
            click(objTab); await sleep(800);
            const rc = stage.getBoundingClientRect(); await tapAt(5, rc.top + 20); await sleep(1000);
            if (await tapText(/^特效$/)) { const c = document.querySelector('[data-fx-card="fxExposureSpill"]') as HTMLElement | null; if (c) { click(c); fxOn = true; await sleep(5000); } }
            const setting = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (setting) { click(setting); await sleep(1500); }
          }
          note(`（整體特效${fxOn ? '已套用' : '沒套到，這項只測無縫'}；存檔前可用記憶體 ${await memMB()}MB）`);
        }, () => { const dt = new DataTransfer(); for (const f of big12) dt.items.add(f); input.files = dt.files; input.dataset.pickMode = 'collage'; input.dispatchEvent(new Event('change', { bubbles: true })); });
      }
    }
    await runTool('美顏', TOOL_ENTRY.beauty, [big12[0]], /修下一張/, 1);
    await runTool('仿色', TOOL_ENTRY.match, [big12[1]], /接著調色/, 1);
    await runTool('藝術效果', TOOL_ENTRY.art, [big12[2]], /修下一張/, 1);
    await runTool('跨頁拼圖：3 張', TOOL_ENTRY.layout, big12.slice(0, 3), /拼下一組/, 1);
    /* 點陣文字：線稿模型第一次要下載、載入（模擬器很慢），等它真的算好（儲存按鈕可以按）再存；成品是去背 PNG，不檢查亮度 */
    await runTool('點陣文字', TOOL_ENTRY.dot, [big12[3]], /繼續編輯/, 1, async () => {
      await waitFor(() => { const b = findButton(/^儲存$/) as HTMLButtonElement | undefined; return b && !b.disabled && getComputedStyle(b).opacity !== '0.4' ? b : null; }, 120000, '點陣文字算好').catch(() => null);
      await sleep(3000);
    });
    // 影片匯出：創意拼圖 2 張 → 儲存影片 → 成品影片要能播、有畫面
    {
      const t0 = Date.now();
      try {
        (window as any).__abaiQAFiles = () => big12.slice(0, 2);
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖按鈕')); await sleep(9000);
        click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕')); await sleep(1200);
        click(await waitFor(() => findButton(/儲存影片/), 5000, '儲存影片'));
        const v = await waitFor(() => document.querySelector('[data-export-media] video') as HTMLVideoElement | null, 300000, '影片成品');
        await waitFor(() => v.readyState >= 2, 20000, '影片可以播');
        const c = document.createElement('canvas'); c.width = 16; c.height = 16; const g = c.getContext('2d')!; g.drawImage(v, 0, 0, 16, 16);
        const d = g.getImageData(0, 0, 16, 16).data; let l = 0; for (let i = 0; i < d.length; i += 4) l += d[i] + d[i + 1] + d[i + 2]; l = Math.round(l / 256 / 3);
        pass('影片匯出（創意拼圖 2 張）', v.duration > 0.5 && l > 8 && l < 250, `${Math.round((Date.now() - t0) / 1000)} 秒；${v.videoWidth}×${v.videoHeight}、${v.duration.toFixed(1)} 秒、亮度 ${l}`);
      } catch (e: any) { pass('影片匯出（創意拼圖 2 張）', false, String(e?.message ?? e)); }
      const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(1200); }
      await backHome(); await sleep(2500);
    }
    note(`── 第 ${r} 輪結束，可用記憶體 ${await memMB()}MB（開始時 ${m0}MB）`);
  }
  const bad = results.filter(x => !x.ok);
  /* 給 Mac 上的測試腳本讀的機器可讀摘要（一行 JSON） */
  log(`ABAIQA-SUMMARY ${JSON.stringify({ rounds, total: results.length, failed: bad.length, results })}`);
  note(bad.length ? `全面驗證結束：❌ ${bad.length} 項沒過（${[...new Set(bad.map(x => x.name))].join('、')}），沒有閃退` : `全面驗證結束：✅ 全部 ${results.length} 項通過，沒有閃退`);
}

/* ── 草稿接回實測（滑掉 App 再進來）───────────────────────────────────────
 * draftprep：批量編輯 3 張，photo0 曝光 30、photo1 曝光 60，等自動存草稿，寫「draftprep ready」。
 *            接著由 Mac 上的測試腳本直接把 App 砍掉（跟使用者往上滑掉一樣）。
 * draftcheck：重開 App → 應該問「要不要繼續」→ 選繼續 → 3 張都在、停在 photo1 曝光 60、
 *            切到 photo0 曝光 30、photo0 按復原回到 0。每一項都是明確的通過／失敗。 */
const qaRange = () => document.querySelector('input[type=range]') as HTMLInputElement | null;
async function qaOpenExposure() {
  const tab = document.querySelector('button[data-edit-tab="adjust"]') as HTMLElement | null; if (tab) { click(tab); await sleep(900); }
  const b = await waitFor(() => findButton(/曝光/), 8000, '曝光按鈕'); click(b); await sleep(900);
}
async function qaSetRange(v: number) {
  const el = await waitFor(qaRange, 5000, '滑桿');
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  for (const x of [Math.round(v / 2), v]) { set.call(el, String(x)); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(120); }
  el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
  await sleep(1500);
}
/** 像手指一樣點一下這個元素（批量縮圖列只認「按下、放開」，單純 click 點不動） */
async function qaTap(el: HTMLElement) {
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = el.getBoundingClientRect();
  await tapAt(r.left + r.width / 2, r.top + r.height / 2);
}
async function qaWaitEditor() {
  /* 批量才有縮圖列；單張只看得到「儲存」，兩種都算準備好（以前只認縮圖列，單張的 A02 永遠等不到） */
  await waitFor(() => !document.querySelector('[data-editor-initial-loading]') && (document.querySelectorAll('[data-batch-thumb]').length > 0 || findButton(/^儲存$/)) ? true : null, 60000, '編輯器準備好');
  await sleep(1500);
}
async function scenarioDraftPrep(manual = false) {
  const files: File[] = []; for (let i = 0; i < 3; i++) files.push(await makeSized(i ? 3024 : 4032, i ? 4032 : 3024, i));
  (window as any).__abaiQAFiles = () => files;
  click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕'));
  await qaWaitEditor();
  await qaOpenExposure(); await qaSetRange(30);
  const t1 = document.querySelector('[data-batch-thumb="1"]') as HTMLElement | null;
  if (!t1) throw new Error('沒有進到批量編輯（找不到第二張縮圖）');
  await qaTap(t1); await sleep(2500); await qaOpenExposure(); await qaSetRange(60);
  await sleep(4000);   // 自動存草稿每秒一次；多等幾秒確定寫進去
  if (manual) {
    const w = window as any;
    const prior = w.__abaiQAExitAnswer;
    w.__abaiQAExitAnswer = 'save';
    try {
      const back = await waitFor(() => document.querySelector<HTMLElement>('button[aria-label="返回"]'), 5000, '修圖返回');
      click(back);
      await waitFor(() => findButton(TOOL_ENTRY.edit), 30000, '手動儲存回到首頁');
      const { hasDraft } = await import('./toolDraft');
      if (!hasDraft()) throw Error('手動儲存後草稿消失');
    } finally { w.__abaiQAExitAnswer = prior; }
  }
  log(`draftprep ready thumbs=${document.querySelectorAll('[data-batch-thumb]').length} exp=${qaRange()?.value}`);
}
async function scenarioDraftCheck() {
  const results: { name: string; ok: boolean; detail: string }[] = [];
  const pass = (name: string, ok: boolean, detail: string) => { results.push({ name, ok, detail }); log(`${ok ? '✅' : '❌'} ${name}　${detail}`); };
  /* 原生詢問框（網頁點不到，用 App 留的測試掛勾回答）；原生框叫不出來時 App 會改用網頁的框，那就直接點它的「繼續編輯」 */
  const go = await waitFor(() => {
    const hook = (window as any).__abaiQAResume as (() => void) | undefined;
    if (hook) return hook;
    const b = findButton(/^繼續編輯$/);
    return b ? () => click(b) : null;
  }, 30000, '「要繼續上次的編輯嗎？」詢問').catch(() => null);
  pass('草稿：重開後有問要不要繼續', !!go, go ? '有出現' : '30 秒內沒有出現');
  if (go) {
    const t0 = Date.now();
    go();
    try {
      await qaWaitEditor();
      const n = document.querySelectorAll('[data-batch-thumb]').length;
      pass('草稿：照片全部接回', n === 3, `接回 ${n} 張（應 3 張），花 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
      await qaOpenExposure();
      const v1 = qaRange()?.value;
      pass('草稿：目前這張的調整還在', v1 === '60', `曝光 ${v1}（應 60）`);
      const t0b = document.querySelector('[data-batch-thumb="0"]') as HTMLElement | null;
      if (t0b) { await qaTap(t0b); await sleep(2500); await qaOpenExposure(); }
      const v0 = qaRange()?.value;
      pass('草稿：另一張的調整還在', v0 === '30', `曝光 ${v0}（應 30）`);
      const undo = findButton(/^undo$/);
      if (undo && !(undo as HTMLButtonElement).disabled) { click(undo); await sleep(1500); }
      const vu = qaRange()?.value;
      pass('草稿：接回後可以復原', vu === '0', `按復原後曝光 ${vu}（應 0）`);
    } catch (e: any) { pass('草稿：接回後的編輯器', false, String(e?.message ?? e)); }
  }
  log(`ABAIQA-SUMMARY ${JSON.stringify({ scenario: 'draft', total: results.length, failed: results.filter(r => !r.ok).length, results })}`);
}

/* ══ 專業測試（pro-輪數-執行編號）══════════════════════════════════════════
 * 每個功能、每種情況各一項，每一項都有明確的通過／失敗、花的時間、過程中最低可用記憶體、成品尺寸。
 * 會跑完全部：iOS 因為記憶體不足把網頁程序收掉（畫面自己重新載入，看起來就是「App 一直被重啟」）時，
 * 進度存在 localStorage，重新載入後把當時那一項記成「💥 閃退」並附上當時的記憶體，接著做下一項。
 * 多輪（例如 pro-3）＝壓力測試：同一套重複做，比較每一輪開始時的記憶體，看有沒有越用越吃記憶體。
 * 最後一行 ABAIQA-SUMMARY 是給 Mac 上 ABAI專業測試.command 讀的完整結果。 */
interface ProResult { round: number; id: string; name: string; ok: boolean; skipped?: boolean; crash?: boolean; sec?: number; minMB?: number; canvasMB?: number; canvasAfterMB?: number; detail: string }
interface ProState { run: string; rounds: number; idx: number; current: { id: string; name: string; round: number; at: number; minMB?: number } | null; results: ProResult[]; roundMem: Record<number, number | string>; startMB?: number | string; projects?: string[] | null; began?: number }
const PRO_KEY = 'abaiqa:pro';
const R29_KEY = 'abaiQA-r29';
/** 手機上現在的專案（kind:id，要時間就加 @時間）。任何一邊讀不到就回 null（不知道就不刪） */
const projectIds = async (withTime = false): Promise<string[] | null> => {
  try {
    const a = await (await import('./toolDraft')).listEditableProjects(), b = await (await import('./collageDraft')).listLayoutProjects();
    return [...a.map(p => ({ k: 'editable:' + p.id, at: p.at })), ...b.map((p: any) => ({ k: 'layout:' + p.id, at: Number(p.at ?? p.savedAt) }))].map(p => withTime ? `${p.k}@${p.at}` : p.k);
  } catch { return null; }
};
const proLoad = (): ProState | null => { try { return JSON.parse(localStorage.getItem(PRO_KEY) || 'null'); } catch { return null; } };
const proSave = (s: ProState) => { try { localStorage.setItem(PRO_KEY, JSON.stringify(s)); } catch { /* 存不了就算了 */ } };

/* ── 網頁裡的畫布到底佔了多少記憶體 ──────────────────────────────────────
 * iOS 收掉的是 WebContent（網頁）那個程序；os_proc_available_memory 量的是 App 自己的原生程序，
 * 兩者是不同的程序、不同的上限 —— 「被收掉時還有 3GB」就是看錯程序。
 * 這裡在測試時記下每一張畫布的寬高（含不在畫面上的），算出目前所有活著的畫布共佔多少 MB：
 * 照片編輯 App 在網頁裡最大的記憶體就是畫布像素，這個數字才是「離被收掉還有多遠」的線索。 */
let canvasTracked = false;
/* 這張畫布是哪段程式第一次設大小的（回主頁還佔著時，才知道要去哪裡放掉） */
function qaSite(): string {
  const lines = (new Error().stack || '').split('\n').map(l => l.trim()).filter(l => l && !/^Error/.test(l));
  /* 第 0 格是 qaSite、第 1 格是 width/height 的攔截，第 2 格才是設大小的那段程式（打包後是 檔名:行:欄，對照 sourcemap） */
  /* 開發伺服器（本機重現）是原始碼檔名 .ts／.tsx：多記上一層呼叫，直接看得出是誰 */
  const at = (l: string) => { const m = l.match(/([\w.-]+\.(?:js|tsx?))(?:\?[^:]*)?:(\d+):(\d+)/); return m ? `${m[1]}:${m[2]}:${m[3]}` : ''; };
  const first = at(lines[2] || '');
  if (!first) return '';
  return '@' + (/\.tsx?:/.test(first) ? [first, at(lines[3] || ''), at(lines[4] || '')].filter(Boolean).join('←') : first);
}
const liveCanvases = new Set<WeakRef<HTMLCanvasElement>>();
function trackCanvases() {
  if (canvasTracked || typeof WeakRef === 'undefined') return;
  canvasTracked = true;
  const proto = HTMLCanvasElement.prototype as any;
  for (const k of ['width', 'height']) {
    const d = Object.getOwnPropertyDescriptor(proto, k); if (!d?.set || !d.get) continue;
    Object.defineProperty(proto, k, { configurable: true, enumerable: d.enumerable, get: d.get, set(this: HTMLCanvasElement, v: number) { d.set!.call(this, v); if (!(this as any).__qaTracked) { (this as any).__qaTracked = true; (this as any).__qaFrom = qaSite(); liveCanvases.add(new WeakRef(this)); } } });
  }
}
/** 除錯用：目前活著、有像素的畫布（大到小） */
(window as any).__qaCanvases = () => { const out: string[] = []; for (const r of liveCanvases) { const c = r.deref(); if (c && c.width * c.height > 4096) out.push(`${c.width}x${c.height} ${(c.width * c.height * 4 / 1048576).toFixed(1)}MB ${c.isConnected ? 'DOM' : 'off'} ${c.className.slice(0, 30)} ${Object.keys(c.dataset).join(',')} ${(c as any).__qaFrom || ''}`); } return out.sort((a, b) => parseFloat(b.split(' ')[1]) - parseFloat(a.split(' ')[1])); };
function canvasMB(): number {
  let px = 0;
  for (const r of liveCanvases) { const c = r.deref(); if (!c) { liveCanvases.delete(r); continue; } px += c.width * c.height; }
  return Math.round(px * 4 / 1048576);
}

/** 基線只留弱參照與尺寸，避免量測本身把離屏畫布留住。 */
function canvasSnapshot() {
  const pixels = new Map<WeakRef<HTMLCanvasElement>, number>();
  for (const ref of liveCanvases) {
    const canvas = ref.deref();
    if (canvas) pixels.set(ref, canvas.width * canvas.height);
  }
  return pixels;
}

function canvasRetention(before: ReturnType<typeof canvasSnapshot>) {
  return () => {
    const current = canvasSnapshot();
    const delta = { created: 0, grown: 0, released: 0 };
    for (const [canvas, pixels] of current) {
      const previous = before.get(canvas);
      if (previous === undefined) delta.created += pixels;
      else if (pixels > previous) delta.grown += pixels - previous;
    }
    for (const [canvas, pixels] of before) delta.released += Math.max(0, pixels - (current.get(canvas) ?? 0));
    const mb = (pixels: number) => (pixels * 4 / 1048576).toFixed(1);
    return `本項新建仍存 ${mb(delta.created)}MB／既有畫布增量 ${mb(delta.grown)}MB／既有畫布釋出 ${mb(delta.released)}MB`;
  };
}

/* ── 聰明略過：只略過「確定沒問題」的項目 ─────────────────────────────
 * 建置時（vite.config.ts 的 qaFingerprints）替每個工具算指紋：工具本身＋它一路 import 到的每一支程式，
 * 再加上共用部分（App 外殼、測試程式、套件鎖定檔、全部原生 Swift）。這裡再加上 iOS 版本與機型。
 * 一個項目要略過，必須同時成立：
 *   1. 指紋跟上次通過時一字不差（相關程式、原生程式、測試本身、系統版本都沒變）；
 *   2. 上次是乾淨通過：沒閃退、流暢度也全過、網頁畫布高峰離危險還很遠（≤ 400MB）；
 *   3. 上次通過不超過 14 天；
 *   4. 只跑一輪（多輪是壓力測試，一律全跑），也沒有指定只跑某幾項。
 * 沒對應到工具的項目（相機、影片、原生比對…）一律照跑。要強制全跑：執行編號後面加 :all。 */
const PASSED_KEY = 'abaiqa:passed';
const PASS_TTL = 14 * 24 * 3600 * 1000;
const PASS_TTL_STABLE = 30 * 24 * 3600 * 1000;
/* 每個項目看哪些程式（網頁工具一路 import 到的全部＋原生分組，見 vite.config.ts 的 NATIVE_GROUPS）。
   12/6：相機、影片、真實 RAW、原生比對也都有對應（以前沒對應的一律照跑）；原生改動只讓用到那一組的項目重跑 */
const C = 'components/', CORE = ['core'];
const QA_TOOL_OF: [RegExp, string[], string[]][] = [
  [/^(deepEditCollage|editCollage|collageFxStrength|tuneEditCollage|nativeCollageLayer|nativePhotoExport|rawSoft3|nativeEditPreview)/, [C + 'ImageEditor.tsx', C + 'CollageTool.tsx'], ['core', 'layer']],
  [/^(deepEdit|deepBatch|edit48|editOpticNative|rawExtrasNative|batch20|editorHotspots|editFluency|realRaw|nativeParity)/, [C + 'ImageEditor.tsx'], CORE],
  [/^(deepBeauty|transferNative)$/, [C + 'BeautyStudio.tsx'], CORE],
  [/^(deepMatch|matchSameAsPreview|capMatch)$/, [C + 'ColorMatchStudio.tsx'], CORE],
  [/^(art|deepArt|artSameAsPreview)$/, [C + 'ArtStudio.tsx'], CORE],
  [/^zoomFeel-edit$/, [C + 'ImageEditor.tsx'], CORE], [/^zoomFeel-beauty$/, [C + 'BeautyStudio.tsx'], CORE], [/^zoomFeel-match$/, [C + 'ColorMatchStudio.tsx'], CORE],
  [/^zoomFeel-art$/, [C + 'ArtStudio.tsx'], CORE], [/^zoomFeel-dot$/, [C + 'DotArtStudio.tsx'], CORE], [/^zoomHero$/, [C + 'ImageEditor.tsx', C + 'BeautyStudio.tsx', C + 'ColorMatchStudio.tsx'], CORE],
  [/^(dot|dotLine|dotSameAsPreview|dotPages)$/, [C + 'DotArtStudio.tsx', 'utils/dotLayout.ts'], CORE],
  [/^(camera|camGlass)/, [C + 'CameraInterface.tsx'], ['core', 'camera']],
  [/^frameCrisp$/, [C + 'CollageTool.tsx', C + 'GridLayoutTool.tsx'], ['core', 'layer']],
  /* 12/22：創意拼圖整張改由原生照片層畫 → 那一組原生程式改了也要重跑 */
  [/^(collage|creative|tuneCollage|fxAfterTuneCollage|deepCollage|rawAndVideoStress-collage|video$|realVideoCollage|nativeComposeAudit|nativeComposeAnim|globalTileAudit)/, [C + 'CollageTool.tsx'], ['core', 'video', 'layer']],
  [/^(layout|deepLayout|rawAndVideoStress-draft|realVideoLayout|videoLeave)/, [C + 'GridLayoutTool.tsx'], ['core', 'video']],
];
let qaPrints: { global: string; tools: Record<string, string>; native?: Record<string, string> } | null | undefined;
async function qaFingerprintOf(id: string): Promise<string | null> {
  if (qaPrints === undefined) {
    try { const r = await fetch('./qa-fingerprints.json', { cache: 'no-store' }); qaPrints = r.ok ? await r.json() : null; } catch { qaPrints = null; }
  }
  const map = QA_TOOL_OF.find(([re]) => re.test(id));
  if (!qaPrints || !map || !qaPrints.native) return null;
  const parts = map[1].map(t => qaPrints!.tools[t]);
  if (parts.some(x => !x)) return null;
  return [qaPrints.global, ...parts, ...map[2].map(g => `${g}:${qaPrints!.native![g] ?? '-'}`), navigator.userAgent].join('|');
}
const passedLoad = (): Record<string, { fp: string; at: number; streak?: number }> => { try { return JSON.parse(localStorage.getItem(PASSED_KEY) || '{}') || {}; } catch { return {}; } };
const passedSave = (m: Record<string, { fp: string; at: number; streak?: number }>) => { try { localStorage.setItem(PASSED_KEY, JSON.stringify(m)); } catch { /* 存不了就下次全跑 */ } };

async function scenarioPro(run: string) {
  trackCanvases();
  const { stabilityLog, stabilityCrumb, glContextStats, glContextSites } = await import("./stability");
  const note = (m: string) => { log(m); stabilityLog('專業測試：' + m); stabilityCrumb('測試：' + m, true); };
  const rounds = Math.max(1, Math.min(10, Number(run.split('-')[1]) || 1));
  (window as any).__abaiQAExitAnswer = 'discard';
  /* 12/20：開場跳出原生的「要繼續上次的編輯嗎？」時網頁點不到，後面每一項都會卡在「等不到編輯器」。
     備份／還原這兩項不碰畫面，不處理；其他項目選「繼續編輯」再以「儲存」退回首頁 —— 什麼都不刪（不選「重新開始」，那會清掉草稿） */
  /* R29：前半故意關掉網頁程序；重新載入後，在任何人碰畫面之前先記下「有沒有自動跳進編輯器、有沒有問要不要接回」 */
  let r29: any = null; try { r29 = JSON.parse(localStorage.getItem(R29_KEY) || 'null'); } catch { /* 沒有就算了 */ }
  if (r29) {
    r29.loads = (r29.loads || 0) + 1;
    for (let k = 0; k < 8 && typeof (window as any).__abaiQAResume !== 'function'; k++) await sleep(500);
    r29.prompt = typeof (window as any).__abaiQAResume === 'function';
    r29.editorOpen = !!document.querySelector('button[aria-label="返回"]') && !findButton(TOOL_ENTRY.edit);
    try { localStorage.setItem(R29_KEY, JSON.stringify(r29)); } catch { /* */ }
  }
  if (!/qa(Backup|Restore)UserData/.test(run)) {
    for (let k = 0; k < 8 && typeof (window as any).__abaiQAResume !== 'function'; k++) await sleep(500);
    /* 12/28 使用者：「之後都不用問我手機上的專案存好了沒，現在都是測試版，你可以隨意覆蓋」→ 名字帶 -over 的這一輪不停下來：
       照下面那段先接回、存成草稿（不刪東西），存不進去（專案滿了）才放棄 */
    if (typeof (window as any).__abaiQAResume === 'function' && !r29 && proLoad()?.run !== run && !run.includes('-over') && !IS_QA_APP) {
      /* 12/24：手機上有一份還沒存的編輯，不是這一輪測試留下的 → 可能是使用者的。以前會「接回再存」，那次專案滿 18 個存不進去、
         測試又照跑，最後用「不儲存」離開，把使用者的草稿清掉了。現在什麼都不按、整輪不跑，留給使用者自己決定 */
      const why = '手機上有一份還沒存的編輯（不是測試留下的）：整輪沒有跑，也沒有動它。請先在 App 裡存好或放棄，再重跑';
      log(`ABAIQA-SUMMARY ${JSON.stringify({ scenario: 'pro', run, rounds, total: 1, failed: 1, crashes: 0, results: [{ round: 1, id: 'unsavedEdit', name: '開跑前檢查：手機上沒有未存的編輯', ok: false, sec: 0, detail: why }] })}`);
      log(`❌ ${why}`); note('專業測試結束：手機上有未存的編輯，沒有跑'); return;
    }
    if (typeof (window as any).__abaiQAResume === 'function') {
      log('⚠ 開場跳出「要繼續上次的編輯嗎？」（這一輪測試自己留下的）：選繼續編輯，再存成草稿退回首頁');
      (window as any).__abaiQAResume(); await sleep(4000);
      (window as any).__abaiQAExitAnswer = 'save'; try { await backHome(); } catch { /* 回不去也照跑，該項會自己報錯 */ }
      (window as any).__abaiQAExitAnswer = 'discard'; await sleep(1000);
    }
  }
  /* 12/7：測試名稱帶「-nat」＝這一輪把原生路線全部打開跑（拼圖照片層、整體濾鏡／特效、無縫、修圖預覽），
     驗「網頁程序被 iOS 關掉」在原生打開後是不是就沒了。跑完（寫出 ABAIQA-SUMMARY）就關回去 */
  const natRun = /-nat\b/.test(run.split(':')[0]);
  /* 12/8 起原生在 App 裡預設打開：沒帶 -nat 的一輪明確設成 '0'（網頁畫法當對照），帶 -nat 設 '1'；跑完都拿掉（回到預設） */
  NAT_MODE = natRun ? '1' : '0'; natRestore(); log(natRun ? '（這一輪原生路線全部打開）' : '（這一輪用網頁畫法）');
  let st = proLoad();
  if (!st || st.run !== run) {
    st = { run, rounds, idx: 0, current: null, results: [], roundMem: {}, startMB: await memMB(), projects: await projectIds(), began: Date.now() };
    note(`開始，共 ${rounds} 輪；可用記憶體 ${st.startMB}MB`);
  } else if (st.current && (st.current.id === 'webKillReload' || st.current.id === 'webKillCrosspage') && r29) {
    /* R29 後半：這次重新載入是測項自己要求的，不算閃退，改成驗收重載後的狀態 */
    const c = st.current; const lines: string[] = []; let ok = true;
    const g1 = r29.loads === 1; if (!g1) ok = false; lines.push(`${g1 ? '✓' : '✗'} 網頁程序被關掉後重新載入 ${r29.loads} 次（要剛好 1 次、不連續重載）`);
    const g2 = !r29.editorOpen; if (!g2) ok = false; lines.push(`${g2 ? '✓' : '✗'} 重載後停在首頁，沒有自動跳進編輯器（自動開同一份草稿可能再閃退）`);
    const g3 = !!r29.prompt; if (!g3) ok = false; lines.push(`${g3 ? '✓' : '✗'} 有問「要繼續上次的編輯嗎？」`);
    try { const qa = await nativePlugin<any>('ABAIQA'); const k = await qa?.killReport?.();
      if (k) { const g5 = k.before > 0 && k.left === 0; if (!g5) ok = false; const back = (k.rows as number[][]).filter(v => v[1] > 0).slice(-1)[0];
        lines.push(`${g5 ? '✓' : '✗'} 關掉前掛著 ${k.before} 塊原生按鈕，網頁一重新開始剩 ${k.left} 塊（要 0）；之後的變化 ${(k.rows as number[][]).map(v => `${v[0]}毫秒:${v[1]}`).join('→')}${back ? '' : '（沒有再出現）'}`); }
    } catch (e: any) { ok = false; lines.push(`✗ 讀原生紀錄出錯：${String(e?.message ?? e)}`); }
    if (!r29.cross) try {
      const T = await import('./toolDraft'); const d: any = T.hasDraft() ? await Promise.race([T.loadDraft(), sleep(20000).then(() => null)]) : null;
      const exp = JSON.stringify(d?.state ?? {}).match(/"exposure":(-?\d+(\.\d+)?)/)?.[1];
      const g4 = exp !== undefined && Math.abs(+exp - r29.exposure) < 0.5; if (!g4) ok = false;
      lines.push(`${g4 ? '✓' : '✗'} 草稿接得回來：曝光 ${exp ?? '找不到'}（要 ${r29.exposure}）`);
      await T.clearDraft().catch(() => {});   // 清掉測試草稿（使用者自己的草稿由備份／還原保護）
    } catch (e: any) { ok = false; lines.push(`✗ 讀草稿出錯：${String(e?.message ?? e)}`); }
    try { const sp = await nativePlugin<{ report(): Promise<{ text: string }> }>('Stability'); const t = sp ? (await sp.report()).text : '';
      const why = t.split('\n').filter(l => /網頁程序/.test(l)).slice(-1)[0]; if (why) lines.push(`（原生紀錄：${why.slice(0, 200)}）`); } catch { /* */ }
    localStorage.removeItem(R29_KEY);
    st.results.push({ round: c.round, id: c.id, name: c.name, ok, sec: Math.round((Date.now() - c.at) / 1000), minMB: c.minMB, detail: lines.join('；') } as any);
    { const m = passedLoad(); delete m[c.id]; passedSave(m); }
    note(`${ok ? '✅' : '❌'} ${c.name}：${lines.join('；')}`);
    st.current = null; st.idx++; proSave(st);
    await sleep(1500);
  } else if (st.current) {
    /* 上一次做到這一項時網頁程序被收掉（或整個 App 被關掉）：記成閃退，跳到下一項 */
    const c = st.current;
    st.results.push({ round: c.round, id: c.id, name: c.name, ok: false, crash: true, sec: Math.round((Date.now() - c.at) / 1000), minMB: c.minMB,
      detail: `💥 閃退：做這一項時網頁程序被 iOS 關掉（記憶體不足最常見），第 ${Math.round((Date.now() - c.at) / 1000)} 秒發生；當時網頁畫布佔 ${(c as any).canvasMB ?? '?'}MB、JS 大塊最高 ${(c as any).heapMB ?? '?'}MB（${(c as any).heapTop ?? ''}）、GPU 貼圖最高 ${(c as any).gpuMB ?? '?'}MB（這個才是被收掉的那個程序的記憶體線索；App 程序可用記憶體 ${c.minMB ?? '?'}MB 是另一個程序）` });
    note(`💥 ${c.name}（第 ${c.round} 輪）：做到一半 App 被 iOS 關掉，最低可用記憶體 ${c.minMB ?? '?'}MB；接著做下一項`);
    /* 原生穩定性紀錄裡「被關掉前最後回報」（最後動作、畫布、GPU 貼圖吃最多的是誰）直接抄進測試紀錄：
       不用另外去 App 裡複製穩定性紀錄（測試程式重裝 App 時那份會被清掉） */
    try {
      const sp = await nativePlugin<{ report(): Promise<{ text: string }> }>('Stability');
      const text = sp ? (await sp.report()).text : '';
      const last = text.split('\n').filter(l => l.includes('被關掉前最後回報')).slice(-1)[0];
      if (last) note(`💥 閃退前最後回報：${last.slice(0, 900)}`);
    } catch { /* 拿不到就算了 */ }
    { const m = passedLoad(); delete m[c.id]; passedSave(m); }
    st.current = null; st.idx++; proSave(st);
    await sleep(3000);
  }
  /* ── 共用的小工具 ── */
  const tapText = async (re: RegExp) => { const b = buttons().find(x => re.test((x.textContent || '').trim())); if (b) { click(b); await sleep(1800); return true; } return false; };
  const settle = async (maxMs = 45000) => {
    await sleep(1200);
    await waitFor(() => { const busy = document.querySelector('[data-editor-initial-loading],[data-import-spinner]'); const save = findButton(/^儲存$/) as HTMLButtonElement | undefined; return !busy && save && !save.disabled ? true : null; }, maxMs, '工具準備好').catch(() => null);
    await sleep(800);
  };
  const photos = async (n: number, opt: { w?: number; h?: number; mixed?: boolean; png?: boolean } = {}) => {
    const out: File[] = [];
    for (let i = 0; i < n; i++) {
      const [w, h] = opt.mixed ? [[3024, 4032], [4032, 3024], [3000, 3000]][i % 3] : [opt.w ?? (i % 2 ? 3024 : 4032), opt.h ?? (i % 2 ? 4032 : 3024)];
      out.push(await makeSized(w, h, i, !!opt.png));
    }
    return out;
  };
  const seamless = async () => {
    const setting = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (setting) { click(setting); await sleep(800); }
    const seam = document.querySelector('[data-creative-seamless] input[type=range]') as HTMLInputElement | null;
    if (!seam) throw new Error('找不到無縫滑桿');
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    for (const v of [20, 40, 60]) { set.call(seam, String(v)); seam.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300); }
    seam.dispatchEvent(new Event('change', { bubbles: true })); await sleep(1500);
  };
  /* 修圖：濾鏡分頁套 F3，再到特效分頁套「柔光」（編輯器的分頁按鈕有 data-edit-tab） */
  const filterAndFx = async () => {
    const ft = document.querySelector('button[data-edit-tab="filter"]') as HTMLElement | null; if (ft) { click(ft); await sleep(900); }
    if (!(await tapText(/^F3$/))) throw new Error('找不到濾鏡 F3');
    const et = document.querySelector('button[data-edit-tab="effects"]') as HTMLElement | null;
    if (!et) throw new Error('找不到特效分頁'); click(et); await sleep(1200);
    const soft = buttons().find(b => /柔光/.test(b.textContent || ''));
    if (!soft) throw new Error('找不到特效「柔光」'); click(soft); await sleep(3500);
  };
  /** 進工具 → 準備 → 儲存 → 等成品頁 → 驗成品（張數、尺寸、不是全黑全白、讀得到像素）→ 回主頁 */
  const tool = (entry: RegExp | null, files: () => Promise<File[]>, done: RegExp, expect: number, prep?: () => Promise<void>, opt: { anyLum?: boolean; enter?: (f: File[]) => void } = {}) =>
    async (): Promise<{ ok: boolean; detail: string }> => {
      const f = await files();
      (window as any).__abaiQAFiles = () => f;
      try {
        if (opt.enter) opt.enter(f); else click(await waitFor(() => findButton(entry!), 20000, '工具入口'));
        await settle();
        crumb('導入完成，開始操作'); if (prep) await prep();
        crumb('按儲存'); click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕'));
        const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
        await waitFor(() => findButton(done), 300000, '存檔完成');
        await sleep(1200);
        const imgs = await resultImages();
        const unread = imgs.filter(x => x.lum < 0), blank = opt.anyLum ? [] : imgs.filter(x => x.lum >= 0 && (x.lum < 8 || x.lum > 250));
        /* 批量的成品頁只把目前這張附近的幾張真的畫出來（省記憶體），張數要數成品格子 */
        const count = Math.max(imgs.length, document.querySelectorAll('[data-export-screen] .snap-center').length);
        const ok = count >= expect && !unread.length && !blank.length;
        return { ok, detail: `成品 ${count} 張（檢查了畫出來的 ${imgs.length} 張）：${imgs.slice(0, 4).map(x => `${x.w}×${x.h}${x.lum < 0 ? '（讀不到像素）' : `（亮度 ${x.lum}）`}`).join('、') || '沒有'}${imgs.length > 4 ? '…' : ''}${count < expect ? `；應該至少 ${expect} 張` : ''}${blank.length ? '；有全黑或全白' : ''}` };
      } finally {
        const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); }
        await backHome(); await sleep(800);
      }
    };
  const editInput = () => document.querySelector('input[data-pick-modes]') as HTMLInputElement | null;
  const pickInto = (mode: string) => (f: File[]) => { const input = editInput(); if (!input) throw new Error('找不到匯入入口'); const dt = new DataTransfer(); for (const x of f) dt.items.add(x); input.files = dt.files; input.dataset.pickMode = mode; input.dispatchEvent(new Event('change', { bubbles: true })); };
  const videoExport = async (): Promise<{ ok: boolean; detail: string }> => {
    const f = await photos(2); (window as any).__abaiQAFiles = () => f;
    try {
      click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); await settle();
      click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕')); await sleep(1200);
      click(await waitFor(() => findButton(/儲存影片/), 5000, '儲存影片'));
      const v = await waitFor(() => document.querySelector('[data-export-media] video') as HTMLVideoElement | null, 300000, '影片成品');
      await waitFor(() => v.readyState >= 2, 20000, '影片可以播');
      const c = document.createElement('canvas'); c.width = 16; c.height = 16; const g = c.getContext('2d')!;
      const lum = () => { g.drawImage(v, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let t = 0; for (let i = 0; i < d.length; i += 4) t += d[i] + d[i + 1] + d[i + 2]; return Math.round(t / 256 / 3); };
      let l = lum();
      /* 剛可播時 iOS 有時還沒把第一格畫上去（讀到全 0）：跳到中間、等畫面真的出來再讀一次 */
      if (l <= 3 && v.duration > 0.5) {
        await new Promise<void>(res => { const done = () => res(); v.addEventListener('seeked', done, { once: true }); setTimeout(done, 3000); v.currentTime = v.duration / 2; });
        await new Promise<void>(res => { const rv = (v as any).requestVideoFrameCallback; if (rv) { rv.call(v, () => res()); setTimeout(res, 1500); } else setTimeout(res, 500); });
        l = lum();
      }
      /* 還是 0：iOS 的 <video> 暫停時有時不把畫面交給畫布。真的播一小段再讀（最多 3 次） */
      for (let k = 0; k < 3 && l <= 3 && v.duration > 0.5; k++) {
        v.muted = true; await v.play().catch(() => {}); await sleep(400); v.pause(); await sleep(150); l = lum();
      }
      return { ok: v.duration > 0.5 && l > 8 && l < 250, detail: `${v.videoWidth}×${v.videoHeight}、${v.duration.toFixed(1)} 秒、亮度 ${l}` };
    } finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(1000); } await backHome(); await sleep(1500); }
  };
  /* ── 流暢度：模擬手指拖 60 格，量每一格真的畫出來要多久 ──
     iPhone 一秒 60 格＝每格 16.7ms。p90（最慢的那 10% 以外）在 20ms 內才算順；第一格（剛開始拖）在 50ms 內才不會「一開始卡一下」 */
  /* slow：慢格（超過 25ms）那幾格裡，App 自己處理輸入花了多少（最慢那格）。很小＝卡在圖形處理器／合成那端，不是程式算太久 */
  type Fluency = { first: number; median: number; p90: number; max: number; slow?: string; handlerMed?: number; handlerMax?: number };
  type StepOut = { ok: boolean; detail: string; skipped?: boolean; extra?: { name: string; ok: boolean; detail: string }[] };
  /* 相機（路線圖第 6 項「先量再決定要不要改」）：直接叫原生相機，不經過介面。
     量：開相機多久、觀景窗每秒幾格／鏡頭丟了幾格／換上畫面的延遲、一般照片快門到拿到檔案多久（連拍 5 張）、RAW 多久、關相機多久。
     拍出來的檔案量完就刪，不進相簿 */
  const cameraProfile = async (): Promise<StepOut> => {
    const { nativeCamera } = await import('./nativeCamera');
    const cam = await nativeCamera() as any;
    if (!cam || typeof cam.stats !== 'function') return { ok: true, skipped: true, detail: '這個版本沒有相機量測（要新的 App）' };
    const av = await cam.available().catch(() => null);
    if (!av?.available) return { ok: true, skipped: true, detail: '沒有可用的相機（模擬器或沒有權限）' };
    const { nativeImage } = await import('./nativeImage');
    const img = await nativeImage();
    const drop = (p?: string) => { if (p) img?.remove({ path: p }).catch(() => {}); };
    const parts: string[] = [];
    let ok = true;
    try {
      let t = performance.now();
      const w = Math.round(innerWidth), h = Math.round(innerWidth * 4 / 3);
      // RAW 支不支援要等相機開了才知道（還沒接上鏡頭前問一定是「不支援」）
      const started = await cam.start({ position: 'back', x: 0, y: Math.round((innerHeight - h) / 2), w, h, lut: '', amount: 0, proRAW: true });
      parts.push(`開相機 ${(performance.now() - t).toFixed(0)}ms`);
      const rawOK = !!(started?.proRAW || started?.raw);
      // 一般照片先量「沒開 RAW」的速度（介面上次可能把 RAW 開著）
      if (typeof cam.setRawMode === 'function') await cam.setRawMode({ on: false });
      await sleep(1500); await cam.stats();
      await sleep(5000);
      const v = await cam.stats();
      parts.push(`觀景窗 ${v.fps.toFixed(1)} 格／秒（鏡頭給 ${v.frames} 格、丟 ${v.dropped} 格），換上畫面延遲 平均 ${v.lagAvgMs.toFixed(1)}ms／最大 ${v.lagMaxMs.toFixed(0)}ms／超過 50ms ${v.lagSlow} 次`);
      /* 12/24：手機太燙時相機會主動降到 15～20 格（保護機制），跟其他相機測試同一個標準，不算卡 */
      const hot = !!(await cam.rehearse?.().catch(() => null))?.cooled;
      if (hot) parts.push('（手機太燙，相機已自動降格數保護）');
      if (v.fps < (hot ? 14 : 24) || v.dropped > 5) ok = false;
      const shots: number[] = []; let dims = '', soft = 0;
      for (let i = 0; i < 5; i++) {
        t = performance.now();
        const r = await cam.capture({ flash: 'off', turns: 0 }) as any;
        shots.push(performance.now() - t); dims = `${r.width}×${r.height}`;
        if (r.unsharpened) soft++;
        if (r.rawPath) parts.push('（沒開 RAW 卻留下 RAW 檔）');
        drop(r.path); drop(r.rawPath);
      }
      const v2 = await cam.stats();
      /* 成品不銳化（12/5）：鏡頭支援 ProRAW 時，成品要全部由 RAW 沖出；多了沖洗，每張上限放寬到 3 秒 */
      parts.push(`一般照片連拍 5 張：每張 ${shots.map(x => x.toFixed(0)).join('／')}ms（${dims}）；不銳化成品 ${soft}／5 張；連拍時觀景窗 ${v2.fps.toFixed(1)} 格／秒、丟 ${v2.dropped} 格、延遲最大 ${v2.lagMaxMs.toFixed(0)}ms`);
      if (Math.max(...shots) > (rawOK ? 3000 : 2000)) ok = false;
      if (rawOK && soft < 5) ok = false;
      if (rawOK && typeof cam.setRawMode === 'function') {
        await cam.setRawMode({ on: true });
        const raws: number[] = [];
        for (let i = 0; i < 2; i++) {
          t = performance.now();
          const r = await cam.capture({ flash: 'off', raw: true, turns: 0 });
          if (!r.rawPath) parts.push('（RAW 這張沒拿到 DNG）');
          raws.push(performance.now() - t); drop(r.path); drop(r.rawPath);
        }
        await cam.setRawMode({ on: false });
        parts.push(`RAW 2 張：每張 ${raws.map(x => x.toFixed(0)).join('／')}ms`);
      } else parts.push('這台沒有 RAW');
      t = performance.now();
      await cam.stop();
      parts.push(`關相機 ${(performance.now() - t).toFixed(0)}ms`);
    } catch (e: any) {
      ok = false; parts.push(`失敗：${String(e?.message ?? e).slice(0, 120)}`);
      try { await cam.stop(); } catch { /* ignore */ }
    }
    return { ok, detail: parts.join('；') };
  };
  /* 12/22：相機重整後的專門測項。真的鏡頭拍到什麼就是什麼（手機蓋著也能跑），只看「檔案、順序、時間、方向、尺寸」；
     拍到的畫面一律不進手機相簿，App 裡新增的也只刪自己這次拍的 */
  const camRect = () => { const w = Math.round(innerWidth), h = Math.round(innerWidth * 1.5); return { x: 0, y: Math.round((innerHeight - h) / 2), w, h }; };
  const picSize = async (path: string) => { const { fileSrc } = await import('./nativeBridge'); const im = new Image(); im.src = fileSrc(path); await im.decode(); const r = { w: im.naturalWidth, h: im.naturalHeight }; im.src = ''; return r; };
  const waitUntil = async (f: () => boolean | Promise<boolean>, ms: number) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (await f()) return performance.now() - t0; await sleep(16); } return -1; };
  /** 上次測到一半被關掉、留在待沖洗資料夾裡的測試照片：先清掉（使用者自己的不碰） */
  const dropOldQAShots = async (cam: any) => { for (const s of ((await cam.pendingShots?.().catch(() => null))?.shots ?? []) as { id: string }[]) if (s.id.startsWith('qa-')) await cam.shotDone({ id: s.id }).catch(() => {}); };
  /** 對焦會不會自己恢復、長按鎖定、相機被打斷多久回來、按倍率鈕平不平順、重開後倍率還在、橫拿的方向 */
  const cameraRecover = async (): Promise<StepOut> => {
    const { nativeCamera } = await import('./nativeCamera');
    const cam = await nativeCamera();
    if (!cam?.rehearse || !(await cam.available().catch(() => null))?.available) return { ok: true, skipped: true, detail: '沒有可用的相機（或不是測試版）' };
    const lines: string[] = []; let ok = true;
    const say = (g: boolean, t: string) => { if (!g) ok = false; lines.push(`${g ? '✓' : '✗'} ${t}`); };
    const states: string[] = [], subs: { remove: () => void }[] = [];
    try {
      subs.push(await cam.addListener('state', d => states.push(`${d?.state}${d?.reason ? '/' + d.reason : ''}`)));
      const t0 = performance.now();
      const info = await cam.start({ position: 'back', ...camRect(), lut: '', amount: 0, proRAW: true, rawMode: true, uiZoom: 1 }) as any;
      const opened = performance.now() - t0;
      await sleep(1500);
      const s0 = await cam.rehearse();
      lines.push(`（開相機 ${opened.toFixed(0)}ms；RAW ${!!(info?.raw ?? info?.proRAW)}、零延遲快門 ${s0.zsl}、可連拍 ${s0.responsive}、快速降質 ${s0.fast}、觀景窗每格寬 ${s0.buffer}、${Number(s0.fps).toFixed(0)} 格／秒）`);
      say(s0.fast !== true, '沒有打開「為了速度降低畫質」的選項');
      await cam.focus({ x: 0.3, y: 0.3 }); await sleep(900);
      const a = await cam.rehearse(), b = await cam.rehearse({ event: 'scene' });
      say(a.watching === true && b.focus === 2 && b.exposure === 2, `點過對焦、畫面換了之後自己恢復自動（點完 對焦 ${a.focus}／測光 ${a.exposure}，恢復後 ${b.focus}／${b.exposure}；2＝連續自動）`);
      await cam.focus({ x: 0.6, y: 0.5, lock: true }); await sleep(900);
      const c = await cam.rehearse({ event: 'scene' });
      say(c.focus !== 2 && c.exposure !== 2, `長按鎖定後畫面換了也不動（${c.focus}／${c.exposure}）`);
      await cam.focus({ x: 0.5, y: 0.5 }); await sleep(600);
      const d = await cam.rehearse({ event: 'scene' });
      say(d.focus === 2 && d.exposure === 2, `再點一下就解除（${d.focus}／${d.exposure}）`);
      /* 倍率鈕：平順推過去，不能倒退、不能一格跳到 */
      const z: number[] = []; void cam.setZoom({ uiZoom: 2, glide: true });
      const zt = performance.now(); let arrive = -1;
      while (performance.now() - zt < 900) { const v = Number((await cam.rehearse()).zoom); z.push(v); if (arrive < 0 && v >= 1.98) arrive = performance.now() - zt; await sleep(12); }
      const mids = new Set(z.filter(v => v > 1.02 && v < 1.98).map(v => v.toFixed(2))).size, back = z.some((v, i) => i > 0 && v < z[i - 1] - 0.005);
      say(arrive > 0 && arrive < 700 && mids >= 3 && !back, `按 2 倍：${arrive.toFixed(0)}ms 推到、途中 ${mids} 個不同倍率${back ? '、有倒退' : ''}`);
      /* 相機突然停住 */
      states.length = 0; const st = performance.now(); await cam.rehearse({ event: 'stall' });
      await waitUntil(async () => !!(await cam.rehearse!()).running, 6000); const came = performance.now() - st;
      const f = await cam.rehearse();
      say(!!f.running && came < 2500, `相機突然停住：${came.toFixed(0)}ms 自己恢復（通知 ${states.join('、') || '無'}）`);
      say(Math.abs(Number(f.zoom) - 2) < 0.02, `恢復後倍率還在 2 倍（${Number(f.zoom).toFixed(2)}）`);
      await (cam as any).stats(); await sleep(2500); const v = await (cam as any).stats();
      const hot1 = !!(await cam.rehearse()).cooled;   // 手機太燙時相機會主動降到 15～20 格（保護機制），不能算成卡
      say(v.fps >= (hot1 ? 13 : 24) && v.dropped <= 5, `恢復後觀景窗 ${v.fps.toFixed(1)} 格／秒、丟 ${v.dropped} 格${hot1 ? '（手機太燙，降速保護中）' : ''}`);
      await cam.stop(); await cam.start({ position: 'back', ...camRect(), lut: '', amount: 0, proRAW: true, rawMode: true, uiZoom: 2 });
      const g = await cam.rehearse();
      say(Math.abs(Number(g.zoom) - 2) < 0.02 && g.raw === true, `重開相機直接就是 2 倍、RAW（${Number(g.zoom).toFixed(2)}、${g.raw}）`);
      const angles = (g.angles ?? []) as { front: boolean; turns: number; ours: number; apple: number }[], wrong = angles.filter(x => Math.abs(x.ours - x.apple) > 0.5);
      if (angles.length) say(!wrong.length, `橫拿、直拿的照片方向跟系統標準一樣（${angles.length} 種${wrong.length ? '；不一樣：' + wrong.map(x => `${x.front ? '前' : '後'}${x.turns}＝${x.ours}，系統 ${x.apple}`).join('、') : ''}）`);
      else lines.push('（這個 iOS 版本沒有標準角度可以對）');
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e).slice(0, 140)}`); }
    finally { subs.forEach(s => s.remove()); await cam.stop().catch(() => {}); }
    return { ok, detail: lines.join('；') };
  };
  /** 連拍 5 張（濾鏡＋日期＋保留原始）：快門多快能再按、順序、每一張的檔案齊不齊、後製時觀景窗順不順、記憶體 */
  const cameraBurst = async (): Promise<StepOut> => {
    const { nativeCamera, lutFileName } = await import('./nativeCamera'), { nativeImage } = await import('./nativeImage');
    const { shotTools } = await import('./cameraShots'), { createShotLine } = await import('./shotLine'), { fileSrc } = await import('./nativeBridge');
    const cam = await nativeCamera() as any, img = await nativeImage(), tools = await shotTools();
    if (!cam || !img || !tools || !(await cam.available().catch(() => null))?.available) return { ok: true, skipped: true, detail: '沒有可用的相機' };
    const lines: string[] = []; let ok = true;
    const say = (g: boolean, t: string) => { if (!g) ok = false; lines.push(`${g ? '✓' : '✗'} ${t}`); };
    type F = import('./shotLine').FinishedShot;
    const roll: { f: F; at: number }[] = [], album: string[] = [], told: string[] = [], temp: string[] = [], subs: { remove: () => void }[] = [];
    let notes: any = {}, ready = true, minFree = 1e12; const N = 5;
    const line = createShotLine({ tools: async () => tools, notes: { read: () => notes, write: n => { notes = n; } }, ready: async () => {}, preload: async () => {},
      add: f => { roll.push({ f, at: performance.now() }); return fileSrc(f.path); }, album: async p => { album.push(p); }, tell: w => { told.push(w); }, log: () => {}, thumbEdge: 720 });
    const watch = setInterval(() => { void img.memory().then(m => { minFree = Math.min(minFree, m.available); }).catch(() => {}); }, 100);
    const ids: string[] = [];
    try {
      subs.push(await cam.addListener('ready', (d: any) => { ready = d?.ready !== false; }));
      const lut = lutFileName('./luts/f3.webp');
      await dropOldQAShots(cam);
      await cam.start({ position: 'back', ...camRect(), lut, amount: 0.7, proRAW: true, rawMode: true, uiZoom: 1 });
      await sleep(1800); await cam.stats(); minFree = 1e12;
      const plan = { look: { lut, amount: 0.7, aspect: 2 / 3, zoom: 1, fx: { soft: 0.4, blur: 0, lowfi: 0 }, date: "'26 12 22" }, kelvin: 5500, develop: 0, protectEV: 0, keepOriginal: true, label: 'QA' };
      const press: number[] = [], land: number[] = [], quick: number[] = [], call: Promise<void>[] = []; let refused = 0;
      const t0 = performance.now();
      for (let i = 0; i < N; i++) {
        if (await waitUntil(() => ready, 5000) < 0) { say(false, `第 ${i + 1} 張等了 5 秒相機還沒空`); break; }
        const id = `qa-${Date.now().toString(36)}${i}`; ids.push(id); press[i] = performance.now();
        const shot = cam.capture({ flash: 'off', raw: true, turns: 0, id, plan: JSON.stringify(plan) }); line.expect(id);
        void cam.snapshot({ max: 320, turns: 0, zoom: 1 }).then((r: any) => { quick[i] = performance.now() - press[i]; temp.push(r.path); });
        call.push(shot.then((s: any) => { land[i] = performance.now(); line.landed(id, s); }, (e: any) => { refused++; line.lost(id); lines.push(`✗ 第 ${i + 1} 張被拒：${e?.code ?? ''} ${String(e?.message ?? e).slice(0, 80)}`); }));
        await sleep(80);   // 手指再快也要抬起來；同時讓「還沒空」的通知先到
      }
      await Promise.all(call);
      const done = await waitUntil(() => !line.busy() && !line.state().items.length, 60000), v = await cam.stats();
      const gaps = press.slice(1).map((x, i) => x - press[i]), avg = gaps.reduce((s, x) => s + x, 0) / Math.max(1, gaps.length);
      say(refused === 0 && roll.length === N, `連拍 ${N} 張、收到 ${roll.length} 張`);
      say(avg <= 1000, `每隔 ${gaps.map(x => x.toFixed(0)).join('／')}ms 就能再拍（平均 ${avg.toFixed(0)}，要 1000 以內；以前要等整張沖完 2000～3000）`);
      say(quick.filter(Boolean).length === N && Math.max(...quick) < 500, `小圖 ${quick.map(x => x?.toFixed(0)).join('／')}ms 出來（要 500 以內）`);
      lines.push(`（按下到檔案落地 ${land.map((x, i) => (x - press[i]).toFixed(0)).join('／')}ms；全部沖好 ${done < 0 ? '超過 60 秒' : ((performance.now() - t0) / 1000).toFixed(1) + ' 秒'}）`);
      say(roll.map(r => r.f.id).join() === ids.join(), '順序跟拍的一樣');
      const sizes = new Set<string>(); let short = 0;
      for (const { f } of roll) { const s = await picSize(f.path); sizes.add(`${s.w}×${s.h}`); if (!f.raw || !f.raw.look.match || !f.clean || !f.thumb) short++; }
      const [w, h] = [...sizes][0]?.split('×').map(Number) ?? [0, 0];
      say(sizes.size === 1 && h >= 4000 && Math.abs(w / h - 2 / 3) < 0.002, `成品 ${[...sizes].join('、')}（2:3、長邊 4000 以上）`);
      say(short === 0, `每一張的 RAW、對齊用底圖、沒印日期的、縮圖都在（缺 ${short} 張）`);
      say(album.length === N * 2 && roll.every((r, i) => album[i * 2] === r.f.raw?.path && album[i * 2 + 1] === r.f.path), `要存進手機相簿的 ${album.length} 個檔案順序對（原始在前、成品在後）`);
      say(!told.length, `沒有出錯的提示${told.length ? '：' + told.join('、') : ''}`);
      const left = ((await cam.pendingShots()).shots as { id: string }[]).filter(s => ids.includes(s.id)).length;
      say(left === 0, `待沖洗的檔案有收乾淨（剩 ${left}）`);
      const hot2 = !!(await cam.rehearse?.())?.cooled;
      say(v.fps >= (hot2 ? 9 : 24) && v.dropped <= Math.max(8, v.frames * 0.05), `${hot2 ? '（手機太燙，降速保護中）' : ''}邊拍邊沖時觀景窗 ${v.fps.toFixed(1)} 格／秒、丟 ${v.dropped}／${v.frames} 格、最久晚 ${v.lagMaxMs.toFixed(0)}ms`);
      { const gp = ((v as any).gaps ?? []) as number[][]; lines.push(`（鏡頭自己中斷 ${gp.length} 次、共 ${gp.reduce((s, x) => s + x[1], 0)}ms：${gp.map(x => `交件後 ${x[0]}ms 斷 ${x[1]}ms`).join('、')}；丟格原因 ${JSON.stringify((v as any).why ?? {})}）`); }
      say(minFree > 300 * 1048576, `最少還剩 ${(minFree / 1048576).toFixed(0)}MB 記憶體可用（要 300 以上）`);
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e).slice(0, 140)}`); }
    finally {
      clearInterval(watch); subs.forEach(s => s.remove()); await cam.stop().catch(() => {});
      for (const id of ids) await cam.shotDone({ id }).catch(() => {});
      for (const p of [...temp, ...roll.flatMap(({ f }) => [f.path, f.clean?.path, f.raw?.path, f.raw?.look.match, f.original, f.thumb])]) if (p) await img.remove({ path: p }).catch(() => {});
    }
    return { ok, detail: lines.join('；') };
  };
  /** 拍完立刻關相機、App 等於被關掉：照片保管在手機上，下次接著沖；小圖的構圖跟成品一樣（含小框、橫拿） */
  const cameraKeep = async (): Promise<StepOut> => {
    const { nativeCamera } = await import('./nativeCamera'), { nativeImage } = await import('./nativeImage');
    const { shotTools } = await import('./cameraShots'), { createShotLine } = await import('./shotLine'), { fileSrc } = await import('./nativeBridge');
    const cam = await nativeCamera() as any, img = await nativeImage(), tools = await shotTools();
    if (!cam || !img || !tools || !(await cam.available().catch(() => null))?.available) return { ok: true, skipped: true, detail: '沒有可用的相機' };
    const lines: string[] = []; let ok = true;
    const say = (g: boolean, t: string) => { if (!g) ok = false; lines.push(`${g ? '✓' : '✗'} ${t}`); };
    const ids: string[] = [], trash: (string | undefined)[] = [];
    /* 只碰自己這次拍的：使用者真的還沒沖完的照片不能動 */
    const mineOnly = { ...tools, pendingShots: async () => ({ shots: (await tools.pendingShots()).shots.filter(s => ids.includes(s.id)) }) };
    const fresh = (notes: any) => { const roll: any[] = [], album: string[] = [], told: string[] = []; let n = notes;
      return { roll, album, told, line: createShotLine({ tools: async () => mineOnly, notes: { read: () => n, write: x => { n = x; } }, ready: async () => {}, preload: async () => {},
        add: f => { roll.push(f); return fileSrc(f.path); }, album: async p => { album.push(p); }, tell: w => { told.push(w); }, log: () => {}, thumbEdge: 720 }) }; };
    const small = async (path: string) => { const im = new Image(); im.src = fileSrc(path); await im.decode(); const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data, r = { w: im.naturalWidth, h: im.naturalHeight, d: [...d].filter((_, i) => i % 4 !== 3) }; c.width = c.height = 0; im.src = ''; return r; };
    /* 兩張 16×16 的明暗像不像（1＝一模一樣；整片一個顏色時不判） */
    const like = (a: number[], b: number[]) => { const m = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length, ma = m(a), mb = m(b); let ab = 0, aa = 0, bb = 0; a.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2; }); return aa / a.length < 9 || bb / b.length < 9 ? null : ab / Math.sqrt(aa * bb); };
    const base = { look: { lut: '', amount: 0, aspect: 2 / 3, zoom: 1, fx: { soft: 0, blur: 0, lowfi: 0 }, date: null }, kelvin: 5500, develop: 0, protectEV: 0, keepOriginal: false };
    try {
      await dropOldQAShots(cam);
      for (const [name, pos, turns, zoom] of [['直拿', 'back', 0, 1], ['橫拿＋小框 2 倍', 'back', 1, 2], ['前鏡頭', 'front', 0, 1]] as const) {
        const info = await cam.start({ position: pos, ...camRect(), lut: '', amount: 0, proRAW: true, rawMode: true, uiZoom: 1 });
        await sleep(1500);
        const id = `qa-${Date.now().toString(36)}`; ids.push(id);
        const plan = { ...base, look: { ...base.look, zoom, aspect: turns ? 1.5 : 2 / 3 }, optical: zoom > 1 ? zoom : undefined };
        const shot = cam.capture({ flash: 'off', raw: !!(info?.raw ?? info?.proRAW), turns, id, opticalZoom: plan.optical, plan: JSON.stringify(plan) });
        const q = await cam.snapshot({ max: 320, turns, zoom }); trash.push(q.path);
        const s = await shot; await cam.stop();   // 一落地就關相機
        const kept = ((await cam.pendingShots()).shots as any[]).find(x => x.id === id);
        say(!!kept?.path && kept.plan === JSON.stringify(plan), `${name}：關掉相機後照片還保管著、怎麼沖也記著`);
        const a = fresh({ [id]: { tries: 1 } }); void a.line.resume(); await waitUntil(() => a.roll.some(f => f.id === id) && !a.line.busy(), 40000);
        const f = a.roll.find(x => x.id === id); for (const g of a.roll) trash.push(g.path, g.clean?.path, g.raw?.path, g.raw?.look?.match, g.original, g.thumb);
        if (!f) { say(false, `${name}：沒有接著沖出來（${a.told.join('、')}）`); continue; }
        const big = await small(f.path), qs = await small(q.path), r = like(big.d, qs.d), four = (d: number[]) => Array.from({ length: 4 }, (_, y) => Array.from({ length: 4 }, (_, x) => { let t = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) t += d[((y * 4 + j) * 16 + x * 4 + i) * 3 + 1]; return Math.round(t / 16); }).join(',')).join('/'), want = turns ? 1.5 : 2 / 3;
        say(a.album.length === 1 && Math.abs(big.w / big.h - want) < 0.003, `${name}：下次打開接著沖好 ${big.w}×${big.h}（原始檔 ${s.width}×${s.height}）`);
        say(Math.abs(qs.w / qs.h - want) < 0.02 && (r === null || r > 0.8), `${name}：小圖 ${qs.w}×${qs.h}，構圖跟成品${r === null ? '（畫面太單調，只比尺寸）' : ` 相似 ${r.toFixed(2)}（要 0.8 以上）`}`);
        say(!((await cam.pendingShots()).shots as any[]).some(x => x.id === id), `${name}：做完有收乾淨`);
        lines.push(`（${name} 亮度 4×4：成品 ${four(big.d)}；小圖 ${four(qs.d)}）`);
      }
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e).slice(0, 140)}`); }
    finally { await cam.stop().catch(() => {}); for (const id of ids) await cam.shotDone({ id }).catch(() => {}); for (const p of trash) if (p) await img.remove({ path: p }).catch(() => {}); }
    return { ok, detail: lines.join('；') };
  };
  /** 真的從主頁進相機、按畫面上的快門：縮圖、連拍、拍完馬上離開、回來還在。只刪自己這次拍的 */
  const cameraUI = async (): Promise<StepOut> => {
    const { nativeCamera } = await import('./nativeCamera'), { shotLine } = await import('./cameraShots'), { camRoll, changeRoll, forgetShot, loadCamRoll } = await import('./cameraRoll');
    const cam = await nativeCamera() as any;
    if (!cam || !(await cam.available().catch(() => null))?.available) return { ok: true, skipped: true, detail: '沒有可用的相機' };
    const lines: string[] = []; let ok = true;
    const say = (g: boolean, t: string) => { if (!g) ok = false; lines.push(`${g ? '✓' : '✗'} ${t}`); };
    const album: string[] = []; (globalThis as any).__abaiQAAlbum = album;
    loadCamRoll(); const before = new Set(camRoll.photos), mine = () => camRoll.photos.filter(u => !before.has(u));
    const shutter = () => document.querySelector('button[aria-label="拍照"]') as HTMLButtonElement | null, thumb = () => (document.querySelector('[data-camera-thumb]') as HTMLImageElement | null)?.src ?? '';
    const lit = () => { const b = shutter(); return !!b && !b.className.includes('opacity-50'); };
    const enter = async () => { click((await waitFor(() => document.querySelector('[data-home-tile="camera"]') as HTMLElement | null, 15000, '主頁的相機按鈕'))!); await waitFor(() => shutter(), 15000, '快門'); };
    try {
      const t0 = performance.now(); await enter();
      const live = await waitUntil(async () => ((await cam.stats()).frames ?? 0) > 0, 8000);
      say(live >= 0, `從主頁按相機到觀景窗有畫面 ${live < 0 ? '等不到' : (performance.now() - t0).toFixed(0) + 'ms'}`);
      await sleep(1500);
      const press: number[] = [], shown: number[] = [];
      for (let i = 0; i < 3; i++) {
        if (await waitUntil(lit, 5000) < 0) { say(false, `第 ${i + 1} 張：快門 5 秒沒恢復`); break; }
        const was = thumb(); press.push(performance.now()); shutter()!.click();
        shown.push(await waitUntil(() => thumb() !== was, 2000)); await sleep(60);
      }
      say(press.length === 3 && shown.every(x => x >= 0 && x < 700), `左下角縮圖 ${shown.map(x => x.toFixed(0)).join('／')}ms 出現（要 700 以內）`);
      lines.push(`（兩張之間 ${press.slice(1).map((x, i) => (x - press[i]).toFixed(0)).join('／')}ms）`);
      await waitUntil(() => !shotLine.state().items.length, 45000);
      say(mine().length === 3, `相機相簿多了 ${mine().length} 張（要 3）`);
      await sleep(500); say(thumb().length > 0 && thumb() === camRoll.thumbs[mine()[0]], '左下角是最後那張的成品');
      if (await waitUntil(lit, 5000) >= 0) shutter()!.click();
      const back = document.querySelector('button[aria-label="返回主頁"]') as HTMLElement | null; if (back) click(back);
      await waitFor(() => (document.querySelector('[data-camera-root]') ? null : document.body), 15000, '回主頁');
      await waitUntil(() => !shotLine.state().items.length, 45000);
      say(mine().length === 4, `拍完馬上回主頁：照片照樣沖好（共 ${mine().length} 張，要 4）`);
      const { nativePathOf } = await import('./nativeBridge');
      const paths = mine().map(u => nativePathOf(u)!).reverse();
      say(album.filter(p => paths.includes(p)).join() === paths.join(), '要存進手機相簿的順序跟拍的一樣');
      await enter(); await sleep(1500); say(thumb().length > 0, '再進相機看得到剛剛拍的');
    } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e).slice(0, 140)}`); }
    finally {
      const back = document.querySelector('button[aria-label="返回主頁"]') as HTMLElement | null; if (back) { click(back); await sleep(1500); }
      await waitUntil(() => !shotLine.state().items.length, 20000);
      const gone = new Set(mine()); changeRoll(() => { gone.forEach(u => forgetShot(u, true)); camRoll.photos = camRoll.photos.filter(u => !gone.has(u)); });
      delete (globalThis as any).__abaiQAAlbum;
    }
    say(camRoll.photos.length === before.size && camRoll.photos.every(u => before.has(u)), '測試拍的都刪掉了，原本的照片一張沒動');
    return { ok, detail: lines.join('；') };
  };
  const fmt = (f: Fluency) => `第一格 ${f.first.toFixed(0)}ms、中位 ${f.median.toFixed(1)}ms、p90 ${f.p90.toFixed(1)}ms、最慢 ${f.max.toFixed(0)}ms（約 ${Math.min(60, Math.round(1000 / Math.max(16.7, f.median)))} 格／秒）`;
  /* 60Hz 一格是 16.7ms：中位 17ms 就是剛好每格都有畫，不是卡。「卡」的定義改成：
     一般那一格超過 18.5ms（等於經常掉格）、或 p90 超過 25ms（每 10 格就有 1 格掉成 2 格以上）、或第一格超過 50ms */
  const smooth = (f: Fluency) => f.median <= 18.5 && f.p90 <= 25 && f.first <= 50;
  const stats = (frames: number[]): Fluency => { const first = frames[0]; const s = [...frames].sort((a, b) => a - b); return { first, median: s[Math.floor(s.length / 2)], p90: s[Math.floor(s.length * 0.9)], max: s[s.length - 1] }; };
  const frameTimestamp = () => new Promise<number>(resolve => requestAnimationFrame(resolve));
  const measureCadence = (frames: number[], first: number, expected: number) => {
    const average = frames.reduce((sum, gap) => sum + gap, 0) / frames.length;
    const drops = frames.filter(gap => gap >= 25).length;
    const consecutive = frames.some((gap, i) => i > 0 && gap >= 25 && frames[i - 1] >= 25);
    const { p90 } = stats(frames);
    const ok = frames.length === expected && average >= 16.2 && average <= 17.2
      && drops / frames.length <= 0.02 && !consecutive && first <= 50;
    return { ok, detail: `${frames.length} 格；按下到首格 ${first.toFixed(1)}ms；平均 ${average.toFixed(3)}ms；p90 ${p90.toFixed(3)}ms；至少 25ms ${drops} 格；連續掉格 ${consecutive ? '有' : '無'}` };
  };

  /* 12/8：量流暢度的那幾秒暫停白屏監看（它在 App 主執行緒截圖，實測把每格拖到 50ms） */
  const quiet = async (on: boolean) => { try { await (await nativePlugin<{ whitePause(o: { on: boolean }): Promise<void> }>('ABAIQA'))?.whitePause({ on }); } catch { /* 舊版沒有 */ } };
  const dragSlider = async (el: HTMLInputElement, n = 60, cadence?: { frames: number[]; first: number }, releaseAudit?: (phase: 'held' | 'release' | 'settled') => void | Promise<void>): Promise<Fluency> => {
    await quiet(true);
    try { return await dragSliderInner(el, n, cadence, releaseAudit); } finally { await quiet(false); }
  };
  const dragSliderInner = async (el: HTMLInputElement, n = 60, cadence?: { frames: number[]; first: number }, releaseAudit?: (phase: 'held' | 'release' | 'settled') => void | Promise<void>): Promise<Fluency> => {
    stabilityCrumb(`測試階段：拖滑桿 ${el.getAttribute('aria-label') || el.name || ''}`, true);
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    const min = +el.min || 0, max = +el.max || 100;
    /* 還在計算、滑桿鎖住（pointer-events: none）時真人拖不動：等它解鎖再拖，不然量到的是計算、不是拖動（12/25 仿色加參考圖） */
    /* 第五十九輪：專業仿色在手機上要算 36 秒以上，以前只等 15 秒就硬拖，量到的是「AI 還在算」那段（r57B、r57C 仿色沒過就是這樣，真人那時根本拖不動）。
       畫面上還寫著「…中」就一直等（最多 90 秒）；等了多久記下來 */
    /* 第六十輪：.slider-wrap 裡的滑桿本身一律是 pointer-events: none（手指由外框接，見 styles.css），看滑桿自己會以為永遠鎖著 ——
       第五十輪起每一支滑桿都白等 15 秒，修圖流暢度那項因此超時、遮色片都沒跑到。要看的是外框（父層鎖住時會繼承 none） */
    const touch = el.closest('.slider-wrap') ?? el, locked = () => getComputedStyle(touch).pointerEvents === 'none', computing = () => [...document.querySelectorAll<HTMLElement>('[role="status"]')].some(s => /中$/.test(s.getAttribute('aria-label') || '') && visible(s));
    const lockT0 = performance.now(); while (el.isConnected && locked() && performance.now() - lockT0 < (computing() ? 90000 : 15000)) await sleep(50);
    const lockedFor = performance.now() - lockT0, stillLocked = locked();
    if (lockedFor > 1000) note(`滑桿「${el.getAttribute('aria-label') || el.name || ''}」等 App 算完才能拖：等了 ${(lockedFor / 1000).toFixed(1)} 秒${stillLocked ? '，還是鎖著（這次的數字不算拖動）' : ''}${(globalThis as any).__aiColorMs ? `；其中 AI 模型 ${((globalThis as any).__aiColorMs / 1000).toFixed(1)} 秒` : ''}`);
    const pressedAt = performance.now();
    /* 真的手指按在 .slider-wrap 上時，sliderTouch 會登記「正按著滑桿」，背景工作因此讓路；這裡比照（沒有 .slider-wrap 的滑桿真實使用也不會登記，就不登記） */
    const releaseHold: (() => void) | undefined = el.closest('.slider-wrap') ? (window as any).__abaiSliderHoldForQA?.() : undefined;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' }));
    let previousRaf = await new Promise<number>(resolve => requestAnimationFrame(resolve));
    const frames: number[] = [], handler: number[] = []; let last = performance.now();
    const qw = window as any, qlen = (a: unknown) => Array.isArray(a) ? a.length : 0; let firstWhy = '';
    const fx0 = qlen(qw.__regionFxStats), ew0 = JSON.stringify(qw.__abaiEagerWhy || {}); const fr0 = qlen(qw.__abaiCollageRender), fd0 = qlen(qw.__sceneColourStats?.layerDraw), fe0 = qlen(qw.__sceneColourStats?.layerEnd), fs0 = qw.__abaiLayerState?.sent ?? 0;
    for (let i = 0; i < n; i++) {
      set.call(el, String(min + (max - min) * (0.2 + 0.6 * Math.abs(Math.sin(i / 10)))));
      const h0 = performance.now();
      el.dispatchEvent(new Event('input', { bubbles: true }));
      handler.push(performance.now() - h0);
      const raf = await new Promise<number>(resolve => requestAnimationFrame(resolve));
      cadence?.frames.push(raf - previousRaf); previousRaf = raf;
      const now = performance.now(); frames.push(now - last); last = now;
      if (cadence && i === 0) cadence.first = now - pressedAt;
      if (i === 0) { const rr = (qw.__abaiCollageRender || []).slice(fr0) as number[], dd = (qw.__sceneColourStats?.layerDraw || []).slice(fd0) as number[];
        firstWhy = `第一格 ${Math.round(frames[0])}ms：按下到第一格 ${Math.round(now - pressedAt)}ms、事件 ${handler[0].toFixed(1)}ms、網頁畫 ${rr.map(v => v.toFixed(1)).join('+') || '0 次'}、原生層畫 ${dd.map(v => v.toFixed(1)).join('+') || '0 次'}（其中送原生那步 ${((qw.__sceneColourStats?.layerEnd || []).slice(fe0) as number[]).map(v => v.toFixed(1)).join('+') || '-'}）、送原生 ${(qw.__abaiLayerState?.sent ?? 0) - fs0} 次；網頁算照片特效 ${((qw.__regionFxStats || []).slice(fx0) as any[]).map(x => `${x.ms.toFixed(0)}ms${x.backend}`).join('+') || '0 次'}（原因 前${ew0}→後${JSON.stringify(qw.__abaiEagerWhy || {})}）；分段 ${Object.entries(qw.__abaiSceneSect || {}).map(([k, v]) => `${k} ${(v as number).toFixed(1)}`).join('、') || '-'}；${crumbsBetween(pressedAt - 5, now).slice(-4).join('／') || '沒有紀錄點'}`; }
    }
    if (releaseAudit) { await sleep(95); await releaseAudit('held'); }
    el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
    releaseHold?.();
    if (releaseAudit) { await nextFrame(); await releaseAudit('release'); }
    await sleep(1200);
    await releaseAudit?.('settled');
    const out: Fluency = stats(frames);
    { const hs = handler.slice().sort((a, b) => a - b); out.handlerMed = hs[hs.length >> 1] ?? 0; out.handlerMax = hs[hs.length - 1] ?? 0; }
    const slowIdx = frames.map((f, i) => f > 25 ? i : -1).filter(i => i >= 0);
    if (slowIdx.length) out.slow = `慢格 ${slowIdx.length} 格（第 ${slowIdx.slice(0, 6).map(i => i + 1).join('、')} 格），這幾格 App 處理輸入最多 ${Math.round(Math.max(...slowIdx.map(i => handler[i] || 0)))}ms、整段最多 ${Math.round(Math.max(0, ...handler))}ms`;
    (out as any).slowWhy = [firstWhy, out.slow].filter(Boolean).join('；');
    (out as any).stillLocked = stillLocked;
    return out;
  };
  /* 版面滑桿透過透明觸控區接手。用與正式手勢一樣的 PointerEvent 路徑，量按下、事件處理、其後到下一格及放手。 */
  const profileLayoutSlider = async (el: HTMLInputElement, n = 20, photo?: Element) => {
    await quiet(true);
    try { return await profileLayoutSliderInner(el, n, photo); } finally { await quiet(false); }
  };
  const profileLayoutSliderInner = async (el: HTMLInputElement, n = 20, photo?: Element) => {
    const pad = el.closest<HTMLElement>('.slider-wrap');
    if (!pad) return null;
    const r = el.getBoundingClientRect();
    const thumb = parseFloat(getComputedStyle(el).getPropertyValue('--thumb-w')) || 14;
    const min = Number(el.min || 0), max = Number(el.max || 100);
    if (r.width <= thumb || max <= min) return null;
    const travel = r.width - thumb;
    const x = (ratio: number) => r.left + thumb / 2 + ratio * travel;
    const y = r.top + r.height / 2;
    const startX = x(Math.max(0, Math.min(1, (Number(el.value) - min) / (max - min))));
    const pointer = (type: string, cx: number) => pad.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 26,
      isPrimary: true, button: 0, buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1, clientX: cx, clientY: y,
    }));
    const render = photo && watchPhotoCanvas(photo);
    let inputs = 0;
    let firstInputAt: number | null = null;
    const work = startFrameProbe(render && (canvas => {
      if (inputs > 0) render.draw(canvas);
    }));
    const frames: number[] = [], handlers: number[] = [], after: number[] = [], rafGaps: number[] = [];
    const drawings: ReturnType<typeof work.end>[] = [];
    let down = true, hidden = document.hidden;
    const watchVisibility = () => { if (document.hidden) hidden = true; };
    const gotInput = () => { firstInputAt ??= performance.now(); inputs++; };
    el.addEventListener('input', gotInput);
    document.addEventListener('visibilitychange', watchVisibility);
    try {
      const press = performance.now();
      pointer('pointerdown', startX);
      const pressMs = performance.now() - press;
      let previousRaf = await frameTimestamp();
      let cx = startX, first = 0;
      for (let i = 0; i < n; i++) {
        cx = x(0.2 + 0.6 * Math.abs(Math.sin(i / 10)));
        work.begin();
        const start = performance.now();
        pointer('pointermove', cx);
        const dispatched = performance.now();
        const raf = await frameTimestamp();
        const end = performance.now();
        rafGaps.push(raf - previousRaf);
        previousRaf = raf;
        if (i === 0) first = end - press;
        handlers.push(dispatched - start);
        after.push(end - dispatched);
        frames.push(end - start);
        drawings.push(work.end());
      }
      const release = performance.now();
      pointer('pointerup', cx); down = false;
      const releaseMs = performance.now() - release;
      await nextFrame();
      if (hidden || inputs < 2 || !el.isConnected) return null;
      const f = stats(frames);
      return { f, press, firstInputAt, photoFrame: render?.result(press), cadence: measureCadence(rafGaps, first, n), detail: `有效輸入 ${inputs}/${n}；按下 ${pressMs.toFixed(1)}ms，事件處理 p90 ${stats(handlers).p90.toFixed(1)}ms，其後至下一格 p90 ${stats(after).p90.toFixed(1)}ms，放手 ${releaseMs.toFixed(1)}ms；${summarizeFrameWork(drawings)}` };
    } finally {
      if (down) pointer('pointercancel', startX);
      work.close();
      render?.close();
      el.removeEventListener('input', gotInput);
      document.removeEventListener('visibilitychange', watchVisibility);
    }
  };
  /** 在 (x,y) 按住、拖一圈、放開，量每一格（跨頁拼圖拖照片） */
  const dragAt = async (x: number, y: number, n = 60): Promise<Fluency> => {
    const el = document.elementFromPoint(x, y) as HTMLElement | null; if (!el) throw new Error('那個位置沒有東西可以拖');
    const ev = (t: string, cx: number, cy: number) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, clientX: cx, clientY: cy, pointerType: 'touch', isPrimary: true, pointerId: 9 }));
    ev('pointerdown', x, y); await nextFrame();
    const frames: number[] = []; let last = performance.now(); const slow: string[] = [];
    const w = window as any, lenOf = (a: unknown) => Array.isArray(a) ? a.length : 0;
    for (let i = 1; i <= n; i++) {
      /* 12/15 re79：拖照片每 6 格（約 100ms）就慢一格到 31ms、紀錄點都是空的 → 記這一格裡網頁畫了幾次、各花多久、送原生幾次 */
      const r0 = lenOf(w.__abaiCollageRender), d0 = lenOf(w.__sceneColourStats?.layerDraw), s0 = (w.__abaiLayerState?.sent ?? 0), h0 = performance.now();
      ev('pointermove', x + 40 * Math.sin(i / 8), y + 30 * Math.cos(i / 8) - 30); const hMs = performance.now() - h0; await nextFrame(); const now = performance.now(); frames.push(now - last);
      /* 12/8 深夜：慢的那一格（>25ms）當時 App 在做什麼（紀錄點）：創意拼圖剛進來第一下拖照片 p90 52ms，要知道是誰 */
      if (now - last > 25 && slow.length < 6) { const rr = (w.__abaiCollageRender || []).slice(r0) as number[], dd = (w.__sceneColourStats?.layerDraw || []).slice(d0) as number[];
        slow.push(`第 ${i} 格 ${Math.round(now - last)}ms：事件 ${hMs.toFixed(1)}ms、網頁畫 ${rr.map(v => v.toFixed(1)).join('+') || '0 次'}、原生層畫 ${dd.map(v => v.toFixed(1)).join('+') || '0 次'}、送原生 ${(w.__abaiLayerState?.sent ?? 0) - s0} 次；${crumbsBetween(last - 5, now).slice(-3).join('／') || '沒有紀錄點'}`); }
      last = now; }
    if (slow.length) note(`拖曳慢格：${slow.join('；')}`);
    ev('pointerup', x, y); await sleep(1200);
    const st = stats(frames) as Fluency & { slowWhy?: string }; if (slow.length) st.slowWhy = slow.join('；'); return st;
  };
  /** 滑桿旁邊寫的名稱（往上找最近一層有字的） */
  const sliderName = (sl: HTMLElement) => { let el: HTMLElement | null = sl; for (let k = 0; k < 4 && el; k++) { el = el.parentElement; const t = (el?.textContent || '').replace(/[0-9%.\-\s]+/g, '').trim(); if (t) return `（${t.slice(0, 8)}）`; } return ''; };
  const visibleSliders = () => Array.from(document.querySelectorAll('input[type=range]')).filter(visible) as HTMLInputElement[];
  const enterTool = (re: RegExp) => () => { const b = findButton(re); if (!b) throw new Error('找不到工具入口'); click(b); };

  /* 只在指定 editorHotspots 時執行。用同一張 12MP 測試照片、同一組手勢比對改動前後。 */
  const editorHotspots = async (): Promise<StepOut> => {
    const files = await photos(1);
    (window as any).__abaiQAFiles = () => files;
    const results: { name: string; timing: Fluency; cadence: string; ok: boolean }[] = [];
    const locate = <T extends Element>(selector: string, description: string) =>
      waitFor(() => document.querySelector<T>(selector), 8000, description);
    const tap = async (selector: string, description: string) => click(await locate<HTMLElement>(selector, description));
    const measure = async (name: string, aria: string) => {
      const slider = await waitFor(() => visibleSliders().find(el => !el.disabled && el.getAttribute('aria-label') === aria),
        8000, `${name}的${aria}滑桿`);
      let backgrounded = document.hidden;
      const watchVisibility = () => { if (document.hidden) backgrounded = true; };
      document.addEventListener('visibilitychange', watchVisibility);
      const sample = { frames: [] as number[], first: 0 };
      const timing = await dragSlider(slider, 60, sample).finally(() => document.removeEventListener('visibilitychange', watchVisibility));
      if (backgrounded) throw new Error(`${name}測試期間離開前景，幀率無效`);
      note(`編輯器定向量測「${name}」${fmt(timing)}`);
      const { ok, detail } = measureCadence(sample.frames, sample.first, 60);
      note(`編輯器動畫影格時間戳「${name}」${detail}`);
      results.push({ name, timing, cadence: detail, ok });
    };
    try {
      enterTool(TOOL_ENTRY.edit)();
      await settle();
      await tap('[data-edit-tab="filter"]', '濾鏡分頁');
      for (const name of ['F7', 'F8']) {
        const button = await waitFor(() => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-filter-card]'))
          .find(b => b.textContent?.trim() === name), 8000, `濾鏡 ${name}`);
        button.scrollIntoView({ block: 'nearest', inline: 'center' });
        await sleep(450);
        click(button);
        await sleep(900);
        await measure(name, '強度');
      }
      // 清掉前面的整體濾鏡，單獨量線性遮色片的調節。
      const unfiltered = await waitFor(() => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-filter-card]'))
        .find(b => /^(原圖|原始|無)$/.test(b.textContent?.trim() || '')), 8000, '原圖濾鏡');
      click(unfiltered);
      await tap('[data-edit-tab="mask"]', '遮色片分頁');
      await tap('[data-mask-type="linear"]', '線性漸層');
      const hit = await locate<SVGRectElement>('#mask-svg-overlay #ui-bg-hit', '遮色片畫布');
      const r = hit.getBoundingClientRect(), y = r.top + r.height / 2;
      const pointer = (type: string, x: number) => hit.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true,
        clientX: r.left + r.width * x, clientY: y,
      }));
      pointer('pointerdown', 0.25);
      pointer('pointermove', 0.75);
      pointer('pointerup', 0.75);
      await locate('[data-mask-axis]', '已建立線性遮色片');
      await tap('[data-mask-tool="maskExposure"]', '遮色片曝光');
      await sleep(450);
      await measure('線性遮色片・曝光', '曝光');
      const detail = results.map(({ name, timing, cadence }) => `${name} ${fmt(timing)}；${cadence}`).join('；');
      return { ok: results.every(result => result.ok), detail };
    } catch (error) {
      return { ok: false, detail: String(error) };
    } finally {
      await backHome();
    }
  };

  /* ── 全面操作探索 ──────────────────────────────────────────────────────
     進工具後把下方面板裡「每一個點得到的東西」都點一遍：分頁、工具、新增文字／圖形／貼圖…，
     每點一個就把畫面上的滑桿拖一下；接著連按復原到底、再連按重做到底；最後存檔並檢查成品。
     全程監聽程式錯誤（js error、未處理的 promise）：出現任何一個就算失敗，並寫出是點了哪一個之後出現的。
     不點的：儲存、返回、刪除、分享、取消這類會離開或破壞流程的按鈕 */
  const SKIP = /儲存|返回|主頁|home|刪除|delete|完成|取消|分享|share|匯出選項|more_horiz|chevron_left|arrow_back|undo|redo|登入|設定|close|關閉|放棄|相簿|匯入|替換|拍照|相機/i;
  /* 12/8 使用者回報：很多工具存檔後按「繼續編輯」，回到編輯頁畫面變得很奇怪。
     每個工具：進去等畫好 → 整個畫面截一張 → 儲存 → 按「繼續編輯」→ 等畫面穩定再截一張，兩張要一樣 */
  const saveContinue = (tool: string, n: number, pass = 0) => async (): Promise<StepOut> => {
    const f = await photos(n); (window as any).__abaiQAFiles = () => f;
    const lines: string[] = []; let revealSlow = false; const reduceMo = matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      enterTool(TOOL_ENTRY[tool])(); await settle(); await sleep(3500);
      const whole = { getBoundingClientRect: () => ({ left: 0, top: 0, width: innerWidth, height: innerHeight }) } as unknown as Element, key = `cont-${tool}-${Date.now() % 100000}`;
      if (!await heldGrab(`${key}-held`, whole, true)) return { ok: false, detail: '截不到畫面' };
      /* 回來時成品頁往右滑走（12/8）：滑到一半時左邊露出來的那一條必須已經是完整的編輯畫面 */
      const leftStrip = { getBoundingClientRect: () => ({ left: 0, top: 0, width: Math.round(innerWidth * 0.4), height: innerHeight }) } as unknown as Element;
      await heldGrab(`${key}-L-held`, leftStrip, false);
      const save = await waitFor(() => findButton(/^\s*儲存\s*$|^儲存$/), 15000, '儲存按鈕').catch(() => null);
      if (!save) return { ok: false, detail: '找不到儲存按鈕' };
      const recQa = await nativePlugin<{ recStart(): Promise<{ ok: boolean }>; recStop(o: { label: string }): Promise<{ n: number; spikes?: any[] }> }>('ABAIQA').catch(() => null);
      let rec = false; try { rec = !!(await Promise.race([(recQa as any)?.recStart({ keepOld: true }), sleep(8000).then(() => null)]))?.ok; } catch { /* 沒開成 */ }
      const tRec0 = performance.now(); let tRec = 0;
      click(save);
      const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
      const cont = await waitFor(() => findButton(/繼續編輯|繼續調整/), 180000, '存檔完成').catch(() => null);   // 仿色的成品頁叫「繼續調整」
      if (!cont) return { ok: false, detail: '存檔沒完成（等不到「繼續編輯」）' };
      await sleep(1500); const shown = [...document.querySelectorAll<HTMLImageElement>('[data-export-screen] [data-export-media] img')]; (window as any).__abaiRevealAt = 0; const tClick = performance.now(); tRec = tClick - tRec0;
      /* 1/2：手機上按到的是原生玻璃按鈕，不是底下的網頁按鈕 → 測試也按原生那顆（收按鈕的時機不同，閃一格只有這樣才驗得到）。奇數遍改走網頁那條，兩條都驗 */
      { const row = [...document.querySelectorAll<HTMLButtonElement>('[data-export-screen] [data-export-actions] button')].filter(b => { const r = b.getBoundingClientRect(); return r.width > 1 && r.height > 1; }), at = row.indexOf(cont as HTMLButtonElement);
        const byNative = pass % 2 === 0 && at >= 0 && !!(await (recQa as any)?.glassPress?.({ group: 'export-actions', id: `b${at}` }).catch(() => null))?.ok;
        if (!byNative) click(cont); lines.push(`按的是${byNative ? '原生' : '網頁'}按鈕`); }
      /* 12/15 使用者：按「繼續編輯」好像延遲一下 → 量按下到成品頁開始滑走（要 ≤150ms；以前固定等 2 格＋300ms） */
      void (async () => { const t1 = performance.now(); while (!(window as any).__abaiRevealAt && performance.now() - t1 < 2000) await new Promise(r => requestAnimationFrame(r));
        const at = (window as any).__abaiRevealAt; const ms = at ? Math.round(at - tClick) : -1; const good = ms >= 0 && ms <= 150;
        /* 12/26 真螢幕抓到：滑走的那頁照片變空白。開始滑的那一刻，上面每張照片都要是已經解好的 */
        const shots = [...document.querySelectorAll<HTMLImageElement>('[data-export-media] img')].filter(x => x.closest('[aria-hidden="true"]') && !x.closest('[data-export-screen]')), blank = shots.filter(x => !x.complete || !x.naturalWidth || !shown.includes(x)).length;   // 不是原本那張＝要重新載入，手機上會空白
        if (at && !reduceMo) { lines.push(`${shots.length && !blank ? '✓' : '✗'} 滑走的成品頁：${shots.length} 張照片、空白或要重新載入 ${blank} 張`); if (!shots.length || blank) revealSlow = true; }
        lines.push(`${good ? '✓' : '✗'} 按「繼續編輯」到開始滑：${ms < 0 ? '量不到' : ms + 'ms'}（要 ≤150）`); if (!good) revealSlow = true; })();
      /* 剛按下去那一瞬間最容易怪（跳位置、先出舊畫面、閃一下）：前 1.5 秒連拍，每張都跟存檔前比（等滑回動畫 450ms 之後才算） */
      let ok = true; await sleep(520);
      if (await heldGrab(`${key}-L-settled`, leftStrip, false) && !await heldDiff('滑回途中左邊露出的編輯畫面', `${key}-L`, lines)) ok = false;
      const T = [1000, 1300, 1800];
      for (const [i, at] of T.entries()) {
        await sleep(at - (i ? T[i - 1] : 520));
        const k2 = `${key}-t${at}`;
        if (await heldGrab(`${k2}-settled`, whole, false) && heldApi?.screenDiff) {
          try {
            const d = await heldApi.screenDiff({ a: `${key}-held`, b: `${k2}-settled`, name: k2, keepA: true } as any);
            const good = d.blockMax <= 8 && d.mean <= 1.5; if (!good) ok = false;
            lines.push(`${good ? '✓' : '✗'} 回來 ${at}ms：平均差 ${d.mean.toFixed(2)}、區塊最大 ${d.blockMax.toFixed(1)}${!good && d.gridA ? `；九宮格 前［${d.gridA}］後［${d.gridB}］` : ''}`);
          } catch { /* 比對失敗就看最後那張 */ }
        }
      }
      await sleep(1700);
      await heldGrab(`${key}-settled`, whole, true);
      if (rec) { const r = await recQa!.recStop({ label: key, keep: recKeep() } as any); const sp = r?.spikes || []; const blk = sp.filter((x: any) => x.black).length;
        if (!r?.n || blk) ok = false; lines.push(`${blk ? '✗' : '✓'} 存檔→成品頁→繼續編輯 真螢幕錄影 ${r?.n ?? 0} 格：閃黑 ${blk} 格、單格卡頓 ${sp.length - blk} 格（只記錄）${sp.length ? `〔${sp.map((x: any) => `${x.black ? '黑' : '卡'} 第 ${x.i} 格 ${x.ms}ms 前 ${x.a} 這格 ${x.c} 後 ${x.b}`).join('、')}，按繼續在 ${Math.round(tRec)}ms、開始滑 ${Math.round(((window as any).__abaiRevealAt || tClick) - tRec0)}ms〕` : ''}`); }
      else { ok = false; lines.push('✗ 真螢幕錄影沒開成，存檔後閃黑沒驗到'); }
      if (!await heldDiff('存檔前 vs 繼續編輯回來 3.5 秒（整個畫面）', key, lines)) ok = false;
      if (revealSlow) ok = false;
      return { ok, detail: lines.join('；') };
    } finally { await backHome(); }
  };
  /* 12/8 使用者：拼圖導入時照片要一次全部出現（不是先進畫面、照片再一張一張載入／變清楚）。
     讀取中畫面一收掉就截一張，2.5 秒後再截一張，要一樣 */
  const importAllAtOnce = (tool: string, n: number, stageSel: string) => async (): Promise<StepOut> => {
    const f = await photos(n, { w: 8064, h: 6048 }); (window as any).__abaiQAFiles = () => f;
    const lines: string[] = [];
    try {
      const t0 = performance.now();
      enterTool(TOOL_ENTRY[tool])();
      /* 12/16 re92 截圖：「讀取完成」那一刻其實還是「匯入中」轉圈 —— 轉圈還沒掛上去前就判定完成。先等讀取中或轉圈其中一個出現 */
      const anyLoading = () => !!document.querySelector('[data-creative-import-loading]') || [...document.querySelectorAll('[role="status"]')].some(e => (e as HTMLElement).getBoundingClientRect().width > 0);
      await waitFor(() => anyLoading() || null, 8000, '讀取中畫面').catch(() => null);
      /* 12/14 實機：「讀取完成」那張截圖其實還是全螢幕「匯入中」轉圈（App 的匯入轉圈 BusySpinner，不是拼圖自己的讀取中）→
         比到「轉圈 vs 照片」平均差 106，誤判成照片一張一張出現。兩種讀取畫面都收掉才算進來 */
      const spinning = () => [...document.querySelectorAll('[role="status"]')].some(e => (e as HTMLElement).getBoundingClientRect().width > 0);
      const done = () => !document.querySelector('[data-creative-import-loading]') && !spinning() && document.querySelector(stageSel);
      /* 轉圈收掉到拼圖自己的讀取中之間可能空一下：要連續 300ms 都沒有任何讀取畫面才算 */
      for (let k = 0; k < 40; k++) { await waitFor(() => done() || null, 60000, '讀取完成'); await sleep(300); if (done()) break; }
      const shown = performance.now() - t0;
      const st = document.querySelector(stageSel)!, key = `imp-${tool}-${Date.now() % 100000}`;
      await heldGrab(`${key}-held`, st, false);
      await sleep(2500);
      await heldGrab(`${key}-settled`, st, false);
      const ok = await heldDiff('讀取中收掉那一刻 vs 2.5 秒後（照片要一次全部好）', key, lines);
      lines.push(`（從點進去到畫面出現 ${(shown / 1000).toFixed(1)} 秒）`);
      return { ok, detail: lines.join('；') };
    } finally { await backHome(); }
  };
  const explore = (enter: (f: File[]) => void, files: () => Promise<File[]>, maxActions = 90, opt: { flowName?: string; stage?: string; layoutProfile?: boolean } = {}) => async (): Promise<StepOut> => {
    const flows: { name: string; f: Fluency }[] = [];
    const f = await files(); (window as any).__abaiQAFiles = () => f;
    const errs: string[] = [];
    let lastAction = '（進入工具）';
    /* ResizeObserver loop…：瀏覽器規格明定的提醒（尺寸變化留到下一格再通知），不是程式錯誤、不影響畫面，不算 */
    const onErr = (e: ErrorEvent) => { if (!/ResizeObserver loop/.test(e.message || '')) errs.push(`${e.message}（在「${lastAction}」之後）`); };
    const onRej = (e: PromiseRejectionEvent) => errs.push(`${String((e.reason && (e.reason.message || e.reason)) || e.reason).slice(0, 120)}（在「${lastAction}」之後）`);
    window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onRej);
    const label = (b: HTMLElement) => ((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).replace(/\s+/g, ' ').trim().slice(0, 24);
    const panelButtons = () => buttons().filter(b => { const r = b.getBoundingClientRect(); return r.top > innerHeight * 0.5 && !b.disabled && !SKIP.test(label(b)); });
    let actions = 0, sliders = 0, undos = 0, redos = 0, layoutProfiles = 0;
    const clicked = new Set<string>();
    /* 同一種按鈕只點一個（12/7 使用者：同種類的按鈕、滑桿不用反覆測）：
       同一層有 6 顆以上外觀一樣的按鈕（濾鏡卡、色票、字型、貼圖、調節項目…）＝同一種，只點第一顆；
       走不同運算的（銳化、雜訊、特效、曲線…）不算同一種，照樣每顆都點、每根都拖 */
    const HEAVY = /銳化|清晰|雜訊|降噪|顆粒|噪點|柔光|光暈|朦朧|漏光|模糊|曲線|局部|HSL|色調分離|暈影|動畫|合併|遮色|構圖|無縫/;
    const kindTaken = new Map<string, number>(); let kindSkipped = 0;
    const kindOf = (b: HTMLElement) => {
      const par = b.parentElement; if (!par) return '';
      const same = Array.from(par.children).filter(c => c.tagName === b.tagName && (c as HTMLElement).className === b.className);
      if (same.length < 6) return '';
      let id = (par as any).__qaKind; if (!id) id = (par as any).__qaKind = 'k' + kindTaken.size + '-' + Math.random().toString(36).slice(2, 6);
      return id;
    };
    try {
      enter(f); await settle(); await sleep(600);
      /* 流暢度：先在畫面上拖一次照片（剛進來的第一下最容易卡，這裡就是量那一下） */
      if (opt.stage) {
        const st = document.querySelector(opt.stage) as HTMLElement | null;
        if (st) { const r = st.getBoundingClientRect(); lastAction = '在畫面上拖照片'; flows.push({ name: '拖照片', f: await dragAt(r.left + r.width * 0.45, r.top + r.height * 0.5, 30) }); }
      }
      /* 一層一層點：每輪抓目前畫面上還沒點過的按鈕，點完再抓（點分頁會冒出新的工具） */
      for (let pass = 0; pass < 6 && actions < maxActions; pass++) {
        const todo = panelButtons().filter(b => !clicked.has(label(b)));
        if (!todo.length) break;
        for (const b of todo) {
          if (actions >= maxActions) break;
          const name = label(b); if (clicked.has(name) || !b.isConnected || !visible(b)) continue;
          clicked.add(name);
          const kind = HEAVY.test(name) ? '' : kindOf(b);
          if (kind) { if (kindTaken.has(kind)) { kindSkipped++; continue; } kindTaken.set(kind, 1); }
          lastAction = crumb(`點「${name}」`); actions++;
          click(b); await sleep(450);
          /* 「合併」：按下去先播 0.68 秒動畫，之後才真正烤圖（主執行緒會停一下）。等它做完才量滑桿
             （以前 450ms 就開始拖，剛好撞上烤圖，量到的 113ms 是撞期不是滑桿慢）；合併本身停多久另外記一筆 */
          if (/合併/.test(name)) {
            const t0 = performance.now(); let last = t0, worst = 0, quietSince = 0;
            while (performance.now() - t0 < 5000) {
              const now = await new Promise<number>(r => requestAnimationFrame(r));
              const gap = now - last; last = now; if (gap > worst) worst = gap;
              if (now - t0 > 900) { if (gap < 40) { if (!quietSince) quietSince = now; else if (now - quietSince > 400) break; } else quietSince = 0; }
            }
            note(`「${name}」合併：主執行緒最長停 ${worst.toFixed(0)}ms，做完共 ${(performance.now() - t0).toFixed(0)}ms`);
          }
          if (document.querySelector('[data-export-screen]')) { const c = findButton(/繼續編輯/); if (c) { click(c); await sleep(700); } }
          /* 拖滑桿同時就是量流暢度（不另外再進一次工具量）：每個滑桿拖 20 格，記第一格與每格耗時 */
          if (opt.layoutProfile && /^(背景|圖片\d*)$/.test(name)) {
            const target = visibleSliders().find(input => !input.disabled && input.closest('.slider-wrap'));
            if (target) {
              const label = target.getAttribute('aria-label') || sliderName(target) || '未命名';
              lastAction = crumb(`拖「${name}」的${label}滑桿`);
              const result = await profileLayoutSlider(target);
              if (result) {
                note(`跨頁拼圖分段量測「${name} → ${label}」${fmt(result.f)}；${result.detail}`);
                flows.push({ name: `${name} → ${label}`, f: result.f });
                sliders++;
                layoutProfiles++;
              } else note(`跨頁拼圖分段量測「${name} → ${label}」無效（未收到拖曳、控制項變更或離開前景）`);
              await sleep(1200);
            } else note(`跨頁拼圖分段量測「${name}」點按後沒有可拖的滑桿`);
            continue;
          }
          const sl = visibleSliders()[0];
          if (sl) {
            lastAction = crumb(`拖「${name}」的滑桿`);
            /* 拼圖的整體效果：記下這次拖動裡「重拼」「套整體效果」各花多少（第一格慢時才知道慢在哪一段） */
            const gs = ((window as any).__globalCompStats ||= { render: [], fx: [] }) as Record<string, number[]>;
            const n0 = Object.fromEntries(Object.entries(gs).map(([k, v]) => [k, v.length]));
            const f = await dragSlider(sl, 20); sliders++; if ((f as any).stillLocked) { note(`「${name}」的滑桿一直鎖著，不算流暢度`); continue; }
            flows.push({ name, f });
            if (!smooth(f)) {
              const seg = Object.entries(gs).map(([k, v]) => { const a = v.slice(n0[k] ?? 0); return a.length ? `${k} ${a.length} 次、第一次 ${Math.round(a[0])}ms、最慢 ${Math.round(Math.max(...a))}ms` : ''; }).filter(Boolean).join('；');
              note(`「${name}」不夠順的細節：${seg || '沒有分段資料'}${f.slow ? `；${f.slow}` : ''}`);
              if (sl.isConnected) { await sleep(2000); const again = await dragSlider(sl, 20); note(`「${name}」隔 2 秒再拖一次：${fmt(again)}（只供比對，判定看第一次）；${await phoneHealth()}`); }
            }
          }
        }
      }
      /* 復原到底、再重做到底 */
      /* 先從子畫面（構圖、遮色片、曲線…）回到主畫面：按「完成」或打勾，最多三次 */
      for (let i = 0; i < 3 && !findButton(/^儲存$/); i++) {
        const done = buttons().find(b => /^(完成|確定|check|done)$/i.test(label(b)) || /^(check|done)\b/i.test((b.textContent || '').trim()));
        if (!done) break; lastAction = crumb(`按「${label(done)}」回主畫面`); click(done); await sleep(900);
      }
      const undoBtn = () => buttons().find(b => /^(undo|復原|撤銷|上一步)$/i.test(label(b)) || /^undo/i.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;
      const redoBtn = () => buttons().find(b => /^(redo|重做|下一步)$/i.test(label(b)) || /^redo/i.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;
      for (let i = 0; i < 60; i++) { const u = undoBtn(); if (!u || u.disabled) break; lastAction = '連按復原'; click(u); undos++; await sleep(250); }
      for (let i = 0; i < 60; i++) { const r = redoBtn(); if (!r || r.disabled) break; lastAction = '連按重做'; click(r); redos++; await sleep(250); }
      /* 存檔、檢查成品 */
      lastAction = '存檔';
      const saveBtn = await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕').catch(() => null);
      if (!saveBtn) throw new Error(`找不到「儲存」（畫面停在：${buttons().slice(0, 12).map(label).join(' | ')}）`);
      click(saveBtn);
      const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
      await waitFor(() => document.querySelector('[data-export-screen]'), 300000, '存檔完成');
      await sleep(1200);
      const imgs = await resultImages();
      /* 點過「動畫」之後成品會是影片：等它能播、看第一格有沒有畫面 */
      let vid = '';
      if (!imgs.length) {
        const v = await waitFor(() => document.querySelector('[data-export-screen] video') as HTMLVideoElement | null, 120000, '影片成品').catch(() => null);
        if (v) {
          const ready = await waitFor(() => v.readyState >= 2, 20000, '影片可以播').then(() => true, () => false);
          vid = ready ? `影片 ${v.videoWidth}×${v.videoHeight}、${v.duration.toFixed(1)} 秒` : '影片放不出來';
        }
      }
      const bad = imgs.filter(x => x.lum < 0 || x.lum < 3 || x.lum > 252);
      const ok = !errs.length && (imgs.length > 0 || vid.startsWith('影片 ')) && !bad.length;
      /* 流暢度另外算一項：每個滑桿／拖動都量過，列出最慢的幾個 */
      const slow = flows.filter(x => !smooth(x.f)).sort((a, b) => b.f.p90 - a.f.p90);
      /* 不夠順的排前面（第一格慢或中位慢的，p90 不一定高，不能只照 p90 排） */
      const worst = [...slow, ...flows.filter(x => smooth(x.f)).sort((a, b) => b.f.p90 - a.f.p90)].slice(0, 3);
      const extra = opt.flowName && flows.length ? [{ name: opt.flowName, ok: !slow.length,
        detail: `量了 ${flows.length} 個滑桿／拖動，${slow.length ? `${slow.length} 個不夠順（一般一格超過 18.5ms、p90 超過 25ms，或第一格超過 50ms）` : '全部順暢（60Hz）'}；最慢：${worst.map(x => `「${x.name}」${fmt(x.f)}${!smooth(x.f) && (x.f as any).slowWhy ? `〔慢格：${(x.f as any).slowWhy}〕` : ''}`).join('；')}${slow.length > 3 ? `；其他不夠順的：${slow.slice(3, 12).map(x => `「${x.name}」p90 ${x.f.p90.toFixed(0)}ms`).join('、')}` : ''}` }] : [];
      if (opt.layoutProfile && !layoutProfiles) extra.push({ name: '跨頁拼圖分段量測', ok: false, detail: '這輪沒有收到有效的背景或圖片滑桿樣本' });
      return { extra, ok, detail: `點了 ${actions} 個東西（同種類略過 ${kindSkipped} 個）、拖了 ${sliders} 個滑桿、復原 ${undos} 次、重做 ${redos} 次；成品 ${imgs.map(x => `${x.w}×${x.h}${x.lum < 0 ? '（讀不到像素）' : `（亮度 ${x.lum}）`}`).join('、') || vid || '沒有'}${errs.length ? `；❗程式錯誤 ${errs.length} 個：${errs.slice(0, 3).join('｜')}` : '；沒有程式錯誤'}` };
    } catch (e: any) {
      return { ok: false, detail: `在「${lastAction}」時失敗：${String(e?.message ?? e)}；已點 ${actions} 個${errs.length ? `；程式錯誤：${errs.slice(0, 3).join('｜')}` : ''}` };
    } finally {
      window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onRej);
      const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); }
      await backHome(); await sleep(800);
    }
  };

  const layoutPhotoSliders = async (optimized?: boolean, useExistingWarmup = false, compareTransition = false,
    acceptance?: { files: File[]; capture: (name: string, slider: HTMLInputElement, photo: Element) => Promise<string> },
  ): Promise<StepOut> => {
    const { setLayoutToneAudit } = await import('./photoFx');
    const audit: NonNullable<Parameters<typeof setLayoutToneAudit>[0]> = {
      forceLegacy: optimized === false, cache: new Map(), samples: [],
    };
    const files = acceptance?.files ?? await photos(4, { mixed: true });
    (window as any).__abaiQAFiles = () => files;
    const results: string[] = [];
    let ok = true;
    try {
      enterTool(TOOL_ENTRY.layout)();
      await settle();
      const target = await waitFor(() => {
        for (const layer of document.querySelectorAll('[data-floating-id]')) {
          const r = layer.getBoundingClientRect();
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          if (layer === document.elementFromPoint(x, y)?.closest('[data-floating-id]')) return { x, y, layer };
        }
        return null;
      }, 10000, '畫布上可點選的照片');
      if (useExistingWarmup && optimized !== undefined) setLayoutToneAudit(audit);
      await tapAt(target.x, target.y);
      const tune = await waitFor(() => document.querySelector<HTMLElement>('[data-cross-context-pill] button[title="圖片調整"]'), 5000, '選中照片後白色膠囊的圖片調整');
      click(tune);
      click(await waitFor(() => buttons().find(b => b.textContent?.trim() === '調節'), 5000, '圖片編輯的調節分頁'));
      const checks = compareTransition
        ? [{ name: '亮度', label: '首次從原圖調整' }, { name: '亮度', label: '已有效果後再次調整' }]
        : ['曝光'].map(name => ({ name, label: name }));
      for (const { name, label } of checks) {
        const tool = await waitFor(() => buttons().find(b => b.textContent?.trim().endsWith(name)), 5000, `照片調節「${name}」`);
        click(tool);
        // 調節共用一根滑桿，名稱顯示在選中的工具按鈕上。
        const slider = await waitFor(() => tool.querySelector('.scale-110')
          ? visibleSliders().find(sl => sl.closest('[data-adjust-slider]')) : null, 5000, `照片調節「${name}」滑桿`);
        const warmedBeforeFirstDrag = useExistingWarmup && results.length === 0 ? audit.samples.length : null;
        audit.samples.length = 0;
        if (compareTransition) audit.cache.clear(); // The second gesture must also build its first LUT.
        const canvasesBefore = target.layer.querySelectorAll('canvas');
        if (optimized !== undefined) setLayoutToneAudit(audit);
        const began = performance.now();
        const result = await profileLayoutSlider(slider, 60, target.layer);
        const rendered = result?.photoFrame;
        if (!result?.cadence.ok || rendered?.nextFrame == null || rendered.nextFrame > 50) ok = false;
        const timing = rendered?.submitted == null || rendered.nextFrame == null
          ? '未觀察到所選照片的畫布提交'
          : `所選照片提交 ${rendered.submitted.toFixed(0)}ms、提交後可呈現 ${rendered.nextFrame.toFixed(0)}ms`;
        const first = audit.samples[0];
        const basicFrames = audit.samples.filter(frame => frame.basic).length;
        if (acceptance && (audit.samples.length < 55 || basicFrames !== (optimized ? audit.samples.length : 0))) ok = false;
        const route = acceptance ? `；原生入口專用色表 ${basicFrames}/${audit.samples.length} 格` : '';
        const warmupDetail = warmedBeforeFirstDrag !== null
          ? `；已有暖機樣本 ${warmedBeforeFirstDrag} 格`
          : '';
        const phases = first ? `；首格等待繪製／來源／色表／提交 ${Math.round(first.started - began)}/${first.source.toFixed(0)}/${first.bake.toFixed(0)}/${first.submit.toFixed(0)}ms；新色表 ${audit.samples.filter(frame => frame.missing).length}/${audit.samples.length} 格，中位 ${stats(audit.samples.map(frame => frame.bake)).median.toFixed(1)}ms` : '';
        const transition = compareTransition && result && first && result.firstInputAt !== null
          ? `；按下到輸入 ${(result.firstInputAt - result.press).toFixed(0)}ms，輸入到進入色彩管線 ${(first.started - result.firstInputAt).toFixed(0)}ms；拖動前畫布 ${canvasesBefore.length} 張，仍在圖層 ${Array.from(canvasesBefore).filter(canvas => target.layer.contains(canvas)).length} 張`
          : '';
        const detail = result ? `影格 ${result.cadence.detail}；${timing}；事件 ${fmt(result.f)}；${result.detail}${phases}${warmupDetail}${transition}${route}` : '無有效拖曳樣本';
        note(`跨頁拼圖照片調節「${label}」${detail}`);
        results.push(`${label}：${detail}`);
        await sleep(900);
        if (acceptance) {
          const result = await acceptance.capture(name, slider, target.layer);
          results.push(result);
          if (result.startsWith('✗')) ok = false;
        }
        if (optimized !== undefined) setLayoutToneAudit();
      }
      return { ok, detail: results.join('｜') };
    } catch (e) {
      return { ok: false, detail: [...results, String(e)].join('｜') };
    } finally {
      setLayoutToneAudit();
      await backHome();
    }
  };

  /* 單張照片拖調節：點畫面上一張照片 → 調節 → 亮度／曝光／對比各拖 60 格。
     同時記：滑桿每一格的時間、拖的過程中畫面「實際換了幾次」（畫面一格一格就是這個數字遠小於 60）、
     背景算色表一次要多久 */
  /* 12/6 總計畫 P1：手勢「按著時」vs「放手後」自動比對（原生截整個視窗＝眼睛看到的，含底下的原生預覽層）。
     門檻：8×8 區塊平均差最大 ≤ 8、全畫面平均差 ≤ 1.5（0～255）。兩張截圖存在 Documents/qa-held 給人看。 */
  type HeldApi = { screenGrab(o: { key: string; x: number; y: number; w: number; h: number; stable?: boolean }): Promise<{ w: number; h: number; waited: number }>;
    screenDiff(o: { a: string; b: string; name: string }): Promise<{ mean: number; p99: number; blockMax: number; pxMax: number; gridA?: string; gridB?: string }> };
  let heldApi: HeldApi | null | undefined;
  /* 第十六輪（使用者：任何縮放、移動、編輯都不能「按著糊、放手才清楚」）：以前截圖縮到長邊 360 才比，糊不糊看不出來。
     每次「按著 vs 放手」都另外截正中間 160×160 點的原尺寸像素，heldDiff 一起比清晰度 */
  /** 暫停／恢復白屏監看（它截圖會佔住主執行緒，量到的每格時間會失真） */
  const watchPause = async (on: boolean) => { try { await (await nativePlugin<{ whitePause(o: { on: boolean }): Promise<void> }>('ABAIQA'))?.whitePause({ on }); } catch { /* 舊版沒有 */ } };
  const hdKeys = new Set<string>();
  /* 12/24：真螢幕模式（測項清單帶 realScreen）：系統錄影整輪開著，截圖從錄到的最新一格裁出來＝手機真正顯示的像素。
     系統快照拍網頁那層會變糊、差 1 個像素，連對齊好的對照線都糊。錄影會拖慢畫面，所以這個模式下跟手只記錄，流暢度另外一輪（不開錄影）判定 */
  const realScreen = () => !!(window as any).__abaiReal;
  /** Mac 接線截真螢幕（測項清單帶 hostRec）：手機不用按任何東西；清晰度、位置由 Mac 看真螢幕判定，App 裡的快照數字只當參考。閃一下抓不到（要錄影） */
  const hostRec = () => !!(window as any).__abaiHostRec;
  let hdReal = true;
  const hdGrab = async (key: string, r: { left: number; top: number; width: number; height: number }) => {
    if (!(heldApi as any)?.screenSharp || !/-(held|settled)$/.test(key)) return;
    const w = Math.min(340, r.width), h = Math.min(340, r.height); if (w < 60 || h < 60) return;
    try { await (heldApi as any).screenGrab({ key: `${key}~hd`, x: r.left + (r.width - w) / 2, y: r.top + (r.height - h) / 2, w, h, hd: true, real: realScreen() }).then((r: any) => { hdReal = !!r?.real; }); hdKeys.add(`${key}~hd`); } catch { /* 截不到就不比 */ }
  };
  const hdJudge = async (label: string, name: string, lines: string[]) => {
    const a = `${name}-held~hd`, b = `${name}-settled~hd`; if (!hdKeys.delete(a) || !hdKeys.delete(b)) return true;
    try {
      const s = await (heldApi as any).screenSharp({ a, b }) as { ratio: number; tiles: number; all: number; dx?: number; dy?: number; gain?: number; why?: string };
      if (s.tiles < 3) { lines.push(`（清晰度 ${label}：這一塊沒有紋理，不能比）`); return true; }
      /* 整張錯開：按著／放手、網頁／原生換手時照片都不能動，1 個像素都不行（使用者：「位置也小幅度的改變了的感覺」） */
      const moved = !!(s.dx || s.dy), at = moved ? `；✗ 整張錯開 (${s.dx},${s.dy}) 像素（挪回去差少 ${Math.round((s.gain ?? 0) * 100)}%）` : '；位置一樣';
      /* 12/22 更正：51c35fe9 的「網頁 vs 原生」116～146% 以前當成對照組誤報放過 —— 錯了。套柔光、遮色片時修圖會從原生換回網頁畫，
         那一刻使用者就會看到照片糊／清楚跳一下。原因是原生放在半個像素上、縮圖方法不同，已修；從此照判。
         網頁跟原生是兩個繪圖引擎，容許 85～120%（Mac 上用真的 WebKit 比，最多 116%）；放大看時網頁是把工作圖放大，兩邊放大的插值不同，清晰度只記錄、位移照判 */
      const web = /網頁 vs 原生/.test(label), big = web && /放大|[\d.]+ 倍|裁得很小/.test(label), lo = web ? 0.85 : 0.9, hi = web ? 1.2 : 1.11;
      /* 12/25：系統快照拍網頁那層會變糊或變利（同一版：真螢幕 89～118% 全過，快照卻量到 121～135%）→ 快照時這個比較只記錄，要真螢幕才判 */
      const snap = web && !hdReal, good = !moved && (big || snap || (s.ratio >= lo && s.ratio <= hi));
      if (hostRec() && !name.includes('-stop')) { lines.push(`（清晰度、位置由 Mac 看真螢幕判定：${name}；系統快照 ${Math.round(s.ratio * 100)}%${at.replace('✗ ', '')}，只供參考）`); return true; }
      lines.push(`${good ? '✓' : '✗'} ${web ? '網頁跟原生' : '按著跟放手'}一樣清楚、位置一樣（${label}）：${web ? '網頁是原生' : '按著是放手'}的 ${Math.round(s.ratio * 100)}%（${big ? '放大看只記錄' : snap ? '系統快照拍不準網頁那層，只記錄' : `要 ${Math.round(lo * 100)}～${Math.round(hi * 100)}%`}，比了 ${s.tiles} 塊，${hdReal ? '真螢幕' : '系統快照'}）${at}${good || !s.why ? '' : `；〔${s.why}〕`}`);
      return good;
    } catch (e: any) { lines.push(`（清晰度 ${label}：比對失敗 ${String(e?.message ?? e)}）`); return true; }
  };
  /** 原生那一層現在在螢幕上真正的框 [左, 上, 寬, 高]（點）。兩指縮放由原生接手，網頁記的倍率放手才更新，量「放手有沒有跳」要看這個 */
  const liveBox = async (): Promise<number[] | null> => { const q = await nativePlugin<any>('ABAIQA').catch(() => null), o = await q?.overlayWhere?.().catch(() => null), m = /^(-?[\d.]+),(-?[\d.]+) ([\d.]+)×([\d.]+)$/.exec(String(o?.live ?? '')); return m ? m.slice(1).map(v => +v / devicePixelRatio) : null; };
  const heldGrab = async (key: string, el: Element, stable = false) => {
    /* 12/8 晚：網頁程序當機時穩定性紀錄只看得到「選第 1 張」，不知道是測試的哪一步。每個截圖階段先記一筆（立刻送給原生） */
    stabilityCrumb(`測試階段：截圖 ${key.replace(/-\d+(?=-)/, '')}`, true);
    if (heldApi === undefined) heldApi = await nativePlugin<HeldApi>('ABAIQA').catch(() => null);
    if (!heldApi?.screenGrab) return false;
    const r = el.getBoundingClientRect();
    try { await (heldApi as any).screenGrab({ key, x: r.left, y: r.top, w: r.width, h: r.height, stable, real: realScreen() }); await hdGrab(key, r); return true; } catch { return false; }
  };
  /* 12/22（使用者：選取框不能因為放大變糊、虛線框四個邊不能看起來不一樣粗）：用真螢幕像素量。
     每一邊截一小條，框顯示、框藏起來各截一次，相減只剩框線：數它有幾個像素寬、有沒有被兩個像素平分（糊邊） */
  const frameCheck = async (label: string, lines: string[], must = true): Promise<boolean> => {
    if (heldApi === undefined) heldApi = await nativePlugin<HeldApi>('ABAIQA').catch(() => null);
    const api: any = heldApi; if (!api?.screenGrab) { lines.push(`（${label}：沒有截圖接口，沒量框線）`); return true; }
    const area = (el: Element) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    const frame = Array.from(document.querySelectorAll<SVGRectElement>('rect[data-frame-snap="on"]')).filter(el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return !el.closest('.vis-off') && r.width > 30 && r.height > 30 && s.visibility !== 'hidden' && s.stroke !== 'none' && +s.opacity > .2; }).sort((a, b) => area(b) - area(a))[0];
    if (!frame) { lines.push(`${must ? '✗ ' : '（'}${label}：畫面上沒有選取框${must ? '' : '）'}`); return !must; }
    const svg = frame.ownerSVGElement!, r = frame.getBoundingClientRect(), home = (frame.closest('[data-creative-stage],[data-grid-preview-viewport]') ?? document.body).getBoundingClientRect();
    /* 白線疊在白底頁面上量不到 → 量的時候暫時換顏色，粗細和位置不變。
       12/25：以前換成洋紅色，但系統錄影的顏色解析度只有一半（4:2:0），連一定對齊像素的對照線都糊成 5～7 像素。
       明暗是原解析度 → 底下暗就用白線、底下亮就用黑線，只看明暗差 */
    const ownStroke = frame.style.stroke, lum = (a: ArrayLike<number>, k: number) => .2126 * a[k] + .7152 * a[k + 1] + .0722 * a[k + 2]; let ink = 255;
    const L = Math.max(home.left, 0), T = Math.max(home.top, 0), R = Math.min(home.right, innerWidth), B = Math.min(home.bottom, innerHeight);
    const strip = (side: string) => { const up = side === '左' || side === '右', at = side === '左' ? r.left : side === '右' ? r.right : side === '上' ? r.top : r.bottom;
      if (up ? at < L + 5 || at > R - 5 : at < T + 5 || at > B - 5) return null;   // 這一邊在畫面外
      const lo = up ? r.top : r.left, len = up ? r.height : r.width, c = Math.floor(at) - 4;
      for (const [p, q] of [[.15, .42], [.58, .85]]) {   // 避開四個角和邊中間的把手
        const a = Math.ceil(Math.max(up ? T : L, lo + len * p)), b = Math.floor(Math.min(up ? B : R, lo + len * q, a + 110));
        if (b - a >= 12) return up ? { x: c, y: a, w: 9, h: b - a } : { x: a, y: c, w: b - a, h: 9 };
      }
      return null; };
    const sides = ['左', '右', '上', '下'].map(s => [s, strip(s)] as const).filter((x): x is readonly [string, { x: number; y: number; w: number; h: number }] => !!x[1]);
    /* 12/25：框線固定用系統快照量（原尺寸）。系統錄影送來的畫面本身縮小過，連一定對齊的對照線都糊掉一半，量不出一個像素的事 */
    const grab = async (tag: string) => { const out: { w: number; h: number; a: Uint8Array }[] = [];
      for (const [s, box] of sides) { const o = await api.screenGrab({ real: false, key: `frame-${tag}-${s}`, ...box, hd: true, pixels: true }), b = atob(o.px), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); out.push({ w: +o.w, h: +o.h, a }); }
      return out; };
    const rest = async () => { for (let i = 0; i < 3; i++) await new Promise(res => requestAnimationFrame(res)); await sleep(90); };
    svg.style.visibility = 'hidden'; let on: Awaited<ReturnType<typeof grab>>, off: typeof on;
    try { await rest(); off = await grab('off'); let t = 0, n = 0; for (const o of off) for (let k = 0; k < o.a.length; k += 4) { t += lum(o.a, k); n++; } ink = t / Math.max(1, n) < 128 ? 255 : 0;
      frame.style.stroke = `rgb(${ink}, ${ink}, ${ink})`; svg.style.visibility = ''; await rest(); on = await grab('on'); } finally { svg.style.visibility = ''; frame.style.stroke = ownStroke; }
    /* 12/23 對照組：在同一個地方放一條一定對齊像素的線（同樣粗、同樣顏色），用同一個方法截。截圖本身會不會糊，看這條就知道 */
    let refOn: typeof on = [];
    { const d = devicePixelRatio, wpx = Math.max(1, Math.round((parseFloat(getComputedStyle(frame).strokeWidth) || 1) * d)), els: HTMLElement[] = [];
      for (const [s, box] of sides) { const up = s === '左' || s === '右', c = s === '左' ? r.left : s === '右' ? r.right : s === '上' ? r.top : r.bottom, at = Math.round(c * d - wpx / 2) / d;
        const e = document.createElement('div'); e.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;background:rgb(${ink},${ink},${ink});${up ? `left:${at}px;width:${wpx / d}px;top:${box.y}px;height:${box.h}px` : `top:${at}px;height:${wpx / d}px;left:${box.x}px;width:${box.w}px`}`; document.body.appendChild(e); els.push(e); }
      svg.style.visibility = 'hidden';
      try { await rest(); refOn = await grab('ref'); } finally { els.forEach(e => e.remove()); svg.style.visibility = ''; } }
    /* 12/25：框線每一邊離像素格多遠（0＝正好對齊、0.5＝被兩個像素平分）。這是手機上真正的位置算出來的，不受截圖影響 */
    const dpr = devicePixelRatio, lineW = Math.max(1, Math.round((parseFloat(getComputedStyle(frame).strokeWidth) || 1) * dpr));
    const gridOff = Math.max(...[r.left, r.right, r.top, r.bottom].map(v => { const e = v * dpr - lineW / 2; return Math.abs(e - Math.round(e)); }));
    let spread = 0;   // 比對照線多散開幾個像素
    const wide: number[] = [], got: string[] = [], shape: string[] = [], refShape: string[] = []; let fuzz = 0, worse = 0;
    const profOf = (i: number, A: typeof on[number]) => { const s = sides[i][0], Z = off[i], up = s === '左' || s === '右', N = up ? A.w : A.h, M = up ? A.h : A.w, prof: number[] = [];
      for (let j = 0; j < N; j++) { const c: number[] = [];
        for (let m = 0; m < M; m++) { const k = (up ? m * A.w + j : j * A.w + m) * 4; const z = lum(Z.a, k), d = ink - z, ab = (lum(A.a, k) - z) * d, bb = d * d;
          if (bb > 3600) c.push(ab / bb); }   // 底下跟線幾乎同色的地方量不到
        c.sort((a, b) => a - b); prof.push(c.length > 8 ? c[Math.floor(c.length * .9)] : 0); }   // 虛線有一半是空的：取九成位，量到的是有線的那幾段
      return prof; };
    const blurOf = (p: number[]) => { const k = Math.max(...p); return k < .3 ? NaN : Math.max(...p.map(v => Math.min(v / k, 1 - v / k))); };
    sides.forEach(([s], i) => { const prof = profOf(i, on[i]), ref = refOn[i] ? profOf(i, refOn[i]) : [];
      const peak = Math.max(...prof); if (peak < .3) return;   // 這一邊被上層的照片蓋住，或底下太白
      const p = prof.map(v => v / peak), n = p.filter(v => v > .5).length; wide.push(n); got.push(`${s} ${n}`); shape.push(`${s}[${prof.filter(v => v > .02).map(v => Math.round(v * 100)).join(',')}]`);
      const own = blurOf(prof), base = ref.length ? blurOf(ref) : NaN; fuzz = Math.max(fuzz, own); worse = Math.max(worse, own - (base >= 0 ? base : 0)); if (base >= 0) spread = Math.max(spread, prof.filter(v => v > .12).length - ref.filter(v => v > .12).length); refShape.push(`${s}[${ref.filter(v => v > .02).map(v => Math.round(v * 100)).join(',')}]`); });
    if (wide.length < 2) { lines.push(`（${label}：看得到的邊不夠，量到 ${got.join('、') || '0 邊'}）`); return true; }
    /* 跟一定對齊的對照線一樣利，就是截圖造成的、不是框糊。框真的沒對齊半個像素時會差 25% 以上；差 10% 以內等於位置差不到 0.1 個像素，看不出來 */
    /* 12/25 更正：r43B 的數字裡，一定對齊的對照線自己也量成「左 3、右 5」，所以從截圖數幾個像素寬不準。
       改成：四邊的位置都正好對齊像素（差 0.12 以內）、又沒有比對照線散得更開（整層被放大才會散開）＝清楚而且四邊一樣粗 */
    const good = (new Set(wide).size === 1 && (fuzz < .2 || worse < .1)) || (gridOff <= .12 && worse < .3 && spread <= 1);
    lines.push(`${good ? '✓' : '✗'} 選取框四邊一樣粗、不糊（${label}）：${got.join('、')} 像素，糊邊 ${(fuzz * 100).toFixed(0)}%（要 20% 以下）、比對照線多 ${(worse * 100).toFixed(0)}%、散開多 ${spread} 像素；位置離像素格最多 ${gridOff.toFixed(2)}（要 0.12 以下）`);
    if (fuzz >= .2) { const d = devicePixelRatio, q = frame.getBoundingClientRect(), v = svg.getBoundingClientRect(), n = (x: number) => (x * d).toFixed(2); lines.push(`（框線每個像素的濃度 ${shape.join(' ')}；對照線 ${refShape.join(' ')}；框在第 ${n(q.left)},${n(q.top)}～${n(q.right)},${n(q.bottom)} 像素、圖層在 ${n(v.left)},${n(v.top)}）`); }
    return good;
  };
  /* 12/9 逐格錄影檢查（使用者實測：放大縮小照片被裁掉、拖滑桿照片閃一下消失、滑桿順但畫面不跟）：
     原生每個螢幕更新截一張小圖（含原生層），手勢結束後判三件事：
     ① 閃一下：某幾塊這一格突然變、下一格又變回來（spike）
     ② 黑掉／被裁：接近全黑的比例突然變高（挖了洞原生沒畫，透出底下的黑）；放大中黑的只能變少不能變多
     ③ 不跟手（只看拖滑桿）：滑桿一直在動，照片卻連續好幾格完全沒變 */
  type FilmOut = { film?: string; n: number; t: number[]; dark: number[]; diff: number[]; spike: number[]; costMed?: number; costMax?: number; natPresents?: number; natChanges?: number; natGap?: number; natOdd?: string; natFirst?: string; natEmpty?: number; natDropped?: number; flat?: boolean[]; firstNat?: number };
  const filmApi = async () => (await nativePlugin<{ filmStart(o: { x: number; y: number; w: number; h: number }): Promise<void>; filmStop(o?: { all?: boolean }): Promise<FilmOut> }>('ABAIQA').catch(() => null));
  /* 12/14 使用者要求「任何時候畫面有問題都要抓得到：閃一下、不合理的抖動、不合理的位移」：
     錄影同時每格記下畫面框（網頁那層）位置大小＋原生照片範圍，結束時判定方向來回（抖）、滑桿中位置有動（位移）、停下時兩層錯開 */
  type Geo = { t: number; l: number; t0: number; w: number; h: number; nl?: number; nt?: number; nw?: number; nh?: number };
  const geoRec = (el: Element) => { const g = window as any; const log: Geo[] = []; g.__abaiGeoLog = log; const s0 = performance.now(); let on = true;
    const tick = () => { if (!on) return; const r = el.getBoundingClientRect(), nb = g.__abaiLayerBox;
      log.push({ t: performance.now() - s0, l: r.left, t0: r.top, w: r.width, h: r.height, ...(nb ? { nl: nb.l, nt: nb.t, nw: nb.r - nb.l, nh: nb.b - nb.t } : {}) });
      if (log.length < 600) requestAnimationFrame(tick); };
    requestAnimationFrame(tick); g.__abaiGeoStop = () => { on = false; }; };
  const geoJudge = (label: string, kind: 'zoomIn' | 'zoomOut' | 'pan' | 'slider' | 'tap', lines: string[], bad: string[]) => {
    const g = window as any; g.__abaiGeoStop?.(); const L = (g.__abaiGeoLog || []) as Geo[]; g.__abaiGeoLog = null;
    if (L.length < 4) return;
    const rev = (v: number[], tol: number) => { let dir = 0, n = 0, worst = 0; for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1]; if (Math.abs(d) < tol) continue; const s = Math.sign(d); if (dir && s !== dir) { n++; worst = Math.max(worst, Math.abs(d)); } dir = s; } return { n, worst }; };
    const W = L.map(x => x.w), CX = L.map(x => x.l + x.w / 2), CY = L.map(x => x.t0 + x.h / 2);
    if (kind === 'zoomIn' || kind === 'zoomOut') { const r = rev(W, 1.5); if (r.n) bad.push(`縮放中大小來回 ${r.n} 次（抖，最大 ${r.worst.toFixed(1)} 點）`); }
    if (kind === 'pan') { const rx = rev(CX, 1.5), ry = rev(CY, 1.5); if (rx.n + ry.n) bad.push(`平移中位置來回 ${rx.n + ry.n} 次（抖，最大 ${Math.max(rx.worst, ry.worst).toFixed(1)} 點）`); }
    if (kind === 'slider') { const mv = Math.max(...L.map(x => Math.max(Math.abs(x.l - L[0].l), Math.abs(x.t0 - L[0].t0), Math.abs(x.w - L[0].w), Math.abs(x.h - L[0].h)))); if (mv > 0.75) bad.push(`拖滑桿時畫面框動了 ${mv.toFixed(1)} 點（不合理位移）`); }
    /* 12/15 re78：畫面框是固定視窗（捏合時寬度不變），拿它當基準會把正常的放大算成錯開。改看原生照片範圍本身：
       縮放中大小來回＝抖、平移中位置來回＝抖、點按／拖滑桿時原生範圍有動＝位移、手停後（最後 3 格起）原生範圍還在動又回去＝彈 */
    const N = L.filter(x => x.nw !== undefined) as Required<Geo>[];
    let rel = 0;
    if (N.length >= 4) { const NW = N.map(x => x.nw), NX = N.map(x => x.nl + x.nw / 2), NY = N.map(x => x.nt + x.nh / 2);
      if (kind === 'zoomIn' || kind === 'zoomOut') { const r = rev(NW, 1.5); if (r.n) bad.push(`原生照片縮放中大小來回 ${r.n} 次（抖，最大 ${r.worst.toFixed(1)} 點）`); }
      if (kind === 'pan') { const rx = rev(NX, 1.5), ry = rev(NY, 1.5); if (rx.n + ry.n) bad.push(`原生照片平移中位置來回 ${rx.n + ry.n} 次（抖，最大 ${Math.max(rx.worst, ry.worst).toFixed(1)} 點）`); }
      if (kind === 'slider' || kind === 'tap') { const mv = Math.max(...N.map(x => Math.max(Math.abs(x.nl - N[0].nl), Math.abs(x.nt - N[0].nt), Math.abs(x.nw - N[0].nw), Math.abs(x.nh - N[0].nh)))); if (mv > 0.75) bad.push(`原生照片範圍動了 ${mv.toFixed(1)} 點（不合理位移）`); }
      rel = N.length; }
    lines.push(`（幾何 ${label}：${L.length} 格、框寬 ${W[0].toFixed(0)}→${W[W.length - 1].toFixed(0)}、原生範圍 ${rel} 格）`);
  };
  /* 12/22 真螢幕錄影的共用工具。系統要使用者在手機上按一次「錄製螢幕」：整輪一開始先問好，之後每一項直接用；沒問到就最多等 15 秒。
     __abaiRecKeep＝後面還有要錄影的項目，系統的錄影先不停（停了再開可能又跳詢問） */
  const REC_ITEMS = /^(collageOverlaySwap|collageGlassSwap|collageMotionLeave|collageSwitch|collageOneLayer|creativePinchFilm|editCollagePinchFilm|crossReal|crossRatioRide|crossMenuFilm)$/;
  const recKeep = () => !!(window as any).__abaiRecKeep || !!(window as any).__abaiReal;
  let recWhy = '';
  let recDenied = false;   // 這一輪開頭問「錄製螢幕」沒有等到允許
  const recBegin = async (qr: any) => { const r = await Promise.race([Promise.resolve(qr?.recStart?.({ keepOld: true })).catch(() => null), sleep(15000).then(() => null)]) as { ok?: boolean; why?: string } | null; recWhy = r?.ok ? '' : r?.why || '等不到允許'; return !!r?.ok; };
  const recEnd = async (qr: any, label: string, more: object = {}) => await Promise.race([Promise.resolve(qr?.recStop?.({ label, keep: recKeep(), ...more })).catch(() => null), sleep(45000).then(() => null)]) as any;
  const recArea = (el: Element) => { const r = el.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top); return { sw: window.innerWidth, x, y, w: Math.min(window.innerWidth, r.right) - x, h: Math.min(window.innerHeight, r.bottom) - y }; };
  /** 真螢幕每一格只能看到一張拼圖（外框是完整長方形）。照片、色塊大小差一格就會變十字形 */
  const recOneBox = (v: any) => { const d = (v?.doubles ?? []) as any[], n = v?.boxed ?? 0; return { ok: n > 20 && !d.length, text: `真螢幕逐格看外框 ${n} 格：疊出兩張、照片超出來 ${d.length} 格${d.slice(0, 6).map(x => `、第 ${x.i} 格 ${x.ms}ms`).join('')}${d.filter((_, i) => i % Math.ceil(d.length / 6) === 0).map(x => `〔${x.i}：空角 ${x.empty}、外框 ${x.box}／${x.size}、底 ${x.bg}、四角 ${x.corners}、橫 ${x.rows}、直 ${x.cols}〕`).join('')}` }; };
  /** 局部一閃：畫面本來沒在動時，一塊都不能閃；過場移動中，網點、條紋剛好移半格也會像一閃，佔到 12% 以上才算（整層不見是 5% 以上的大塊，另外由整張比對抓）。
      guides＝這一項會拖東西：對齊時本來就會短暫出現一條貫穿畫布的虛線（只有一塊寬、很多塊長），不算閃 */
  const recFlashes = (v: any, guides = false) => {
    type F = { i: number; ms: number; len: number; hold?: number; blocks: number; share: number; moving: boolean; cols: number; rows: number; worst: number; x: number; y: number };
    const got = (v?.flashes ?? []) as F[], line = (f: F) => guides && Math.min(f.cols, f.rows) === 1 && Math.max(f.cols, f.rows) >= 8;
    /* 2027/1/2：錄影只在畫面有變時才有一格，「連續 7 格」可能是選取框好好地出現了 1.4 秒才被復原拿掉。停滿一秒以上的是一個狀態、不是一閃；照樣列出來，不藏 */
    const shown = got.filter(f => !line(f)), stay = shown.filter(f => f.len > 1 && !f.moving && (f.hold ?? 0) >= 1000), all = shown.filter(f => !stay.includes(f)), bad = all.filter(f => !f.moving || f.share > .12), rest = all.filter(f => !bad.includes(f)), lines = got.length - shown.length;
    const say = (f: F) => `第 ${f.i} 格 ${f.ms}ms${f.len > 1 ? ` 連續 ${f.len} 格` : ''} ${f.blocks} 塊（${(f.share * 100).toFixed(0)}%，在預覽框的 ${Math.round(f.x * 100)}%、${Math.round(f.y * 100)}%，差 ${f.worst}${f.moving ? '，移動中' : ''}）`;
    return { ok: !!v?.flashes && !bad.length, text: !v?.flashes ? '✗ 局部一閃：沒有判定資料' : `${bad.length ? '✗' : '✓'} 局部一閃（真螢幕，預覽框切小塊逐格比）：${bad.length} 次${bad.length ? '：' + bad.slice(0, 6).map(say).join('、') : ''}${rest.length ? `（移動中的細紋 ${rest.length} 次只供參考：${rest.slice(0, 3).map(say).join('、')}）` : ''}${lines ? `（對齊輔助線出現 ${lines} 次，不算閃）` : ''}${stay.length ? `（停了一秒以上才收掉、不算閃：${stay.slice(0, 4).map(f => `${say(f)}停 ${f.hold}ms`).join('、')}）` : ''}` };
  };
  const filmStart = async (el: Element) => { geoRec(el); const a = await filmApi(); if (!a?.filmStart) return false; const r = el.getBoundingClientRect(); try { await a.filmStart({ x: r.left, y: r.top, w: r.width, h: r.height }); return true; } catch { return false; } };
  const filmStop = async () => { const a = await filmApi(); try { return a?.filmStop ? await a.filmStop((window as any).__abaiFilmAll ? { all: true } : undefined) : null; } catch { return null; } };   // 12/14：__abaiFilmAll＝每一格都存（拉回 Mac 逐格看）
  const moving0 = (f: FilmOut) => f.diff.filter(v => v >= 0.3).length;
  const filmJudge = (label: string, kind: 'zoomIn' | 'zoomOut' | 'pan' | 'slider' | 'tap', f: FilmOut | null, lines: string[]) => {
    const bad: string[] = [];
    geoJudge(label, kind, lines, bad);
    if (!f || f.n < 4) { lines.push(`（逐格 ${label}：沒錄到）`); if (bad.length) lines.push(`✗ 幾何（${label}）：${bad.join('、')}`); return !bad.length; }
    const spikes = f.spike.map((v, i) => v > 0 ? i : -1).filter(i => i >= 0);
    if (spikes.length) bad.push(`閃一下 ${spikes.length} 格（第 ${spikes.slice(0, 6).map(i => Math.round(f.t[i])).join('、')}ms，最多 ${Math.max(...f.spike)} 塊）`);
    let flash = 0; const flashAt: string[] = []; for (let i = 1; i < f.n - 1; i++) if (i > (f.firstNat ?? -1) && f.dark[i] - Math.max(f.dark[i - 1], f.dark[i + 1]) > 0.01) { flash++;   // 比前後兩格都黑才算（縮小時邊框慢慢露出來是正常的）
      /* 12/21：記第幾格、幾毫秒、前後黑的比例（a35f1d09 只知道有 1 格，看不出在放手前還是交回原生那一刻） */
      if (flashAt.length < 4) flashAt.push(`第 ${i} 格 ${Math.round(f.t[i])}ms 黑 ${(f.dark[i - 1] * 100).toFixed(1)}%→${(f.dark[i] * 100).toFixed(1)}%→${(f.dark[i + 1] * 100).toFixed(1)}%`); }
    if (flash) bad.push(`突然黑一塊 ${flash} 格（${flashAt.join('、')}）`);
    const d0 = f.dark[0], dmax = Math.max(...f.dark);
    /* 12/20 R32 實機：跨頁拼圖「佈局放大」時框線擴大、空格的深色底跟著露出來，黑的比例 0.1%→1.6% 被誤判（截圖照片完整、放手 0 位移）。
       照片真的變黑一定是「突然」的（上面的突然黑一塊／閃一下／整片不見／原生沒畫會抓）；逐格穩定慢慢變多（每格增加 ≤0.3%）＝底色露出，只記參考 */
    if (kind === 'zoomIn' && dmax - d0 > 0.015) {
      let maxStep = 0; for (let i = 1; i < f.n; i++) maxStep = Math.max(maxStep, f.dark[i] - f.dark[i - 1]);
      const gradual = maxStep <= 0.003 && !flash && !spikes.length;
      if (gradual) lines.push(`△（參考）放大中黑的部分逐格慢慢變多 ${(d0 * 100).toFixed(1)}%→${(dmax * 100).toFixed(1)}%（每格最多 +${(maxStep * 100).toFixed(2)}%，屬底色隨框擴大露出）`);
      else bad.push(`放大中黑的部分變多 ${(d0 * 100).toFixed(1)}%→${(dmax * 100).toFixed(1)}%（單格最多 +${(maxStep * 100).toFixed(2)}%）`);
    }
    if (kind === 'pan' && dmax - d0 > 0.02) bad.push(`平移中黑的部分變多 ${(d0 * 100).toFixed(1)}%→${(dmax * 100).toFixed(1)}%`);
    /* 12/10：原生上屏的格子一張照片都沒畫 = 使用者看到照片消失（錄影可能抓不到，以原生紀錄為準） */
    /* 12/10：照片整片不見、只剩深灰底色（#0A0A0A 亮度剛好不算「黑」，全黑比例抓不到）：整格亮度幾乎一樣 */
    if (f.flat && !f.flat[0]) { const fl = f.flat.map((v, i) => v && i > (f.firstNat ?? -1)); const nFlat = fl.filter(Boolean).length; if (nFlat) bad.push(`照片整片不見（只剩底色）${nFlat} 格（第 ${fl.map((v, i) => v ? Math.round(f.t[i]) : -1).filter(v => v >= 0).slice(0, 6).join('、')}ms）`); }
    /* 12/10：原生相鄰照片之間隔了 1～2 像素（使用者看到的細縫） */
    { const m = /縫(\d+)/.exec(f.natOdd || '') || /縫(\d+)/.exec(f.natFirst || ''); if (m) bad.push(`照片之間有細縫（原生相鄰兩張隔 1～2 像素，${m[1]} 處）`); }
    if ((f.natEmpty ?? 0) > 0) bad.push(`原生有 ${f.natEmpty} 格一張照片都沒畫（照片會消失）`);
    let stall = 0;
    if (kind === 'slider') { let run0 = -1; for (let i = 1; i < f.n; i++) { if (f.t[i] < 120) continue; if (f.diff[i] < 0.3) { if (run0 < 0) run0 = i - 1; stall = Math.max(stall, f.t[i] - f.t[run0]); } else run0 = -1; }
      /* 12/9 實測：錄影（drawHierarchy）抓不到 Metal 層的每一格（原生上屏紀錄每 50～67ms 換一次色表，錄影卻看到 0.5 秒沒變）。
         原生真的有在畫這張照片（上屏紀錄有換色表）時，以原生上屏紀錄為準；沒有原生參與才看錄影 */
      if ((f.natChanges ?? 0) > 2) stall = f.natGap ?? stall;
      else if (moving0(f) === 0) { bad.push('畫面完全沒變（選中的照片可能不在畫面裡：測試要修，不算功能通過）'); }
      if (stall > 100) bad.push(`照片連續 ${Math.round(stall)}ms 沒跟著滑桿變`); }
    const moving = f.diff.filter(v => v >= 0.3).length;
    if (f.costMax !== undefined) lines.push(`（錄影 ${label}：每格擷取 中位 ${(f.costMed ?? 0).toFixed(1)}／最慢 ${f.costMax.toFixed(0)}ms，錄影本身拖慢的話會算在「沒變」裡）`);
    if (f.natPresents !== undefined) lines.push(`（原生 ${label}：真正上屏 ${f.natPresents} 格、畫好沒上屏 ${f.natDropped ?? 0} 格、色表有換 ${f.natChanges} 次、兩次換色表最久隔 ${Math.round(f.natGap ?? 0)}ms；前幾格 ${f.natFirst || '-'}；有缺的格 ${f.natOdd || '沒有'}）`);
    lines.push(`${bad.length ? '✗' : '✓'} 逐格（${label}${bad.length && f.film ? `，錄影 ${f.film}` : ''}）：${f.n} 格／${Math.round(f.t[f.n - 1])}ms、畫面有變 ${moving} 格${kind === 'slider' ? `、最長沒變 ${Math.round(stall)}ms` : ''}、全黑比例 ${(d0 * 100).toFixed(1)}%～${(dmax * 100).toFixed(1)}%${bad.length ? '：' + bad.join('；') : ''}`);
    return !bad.length;
  };
  /* soft：比之前兩張都先做 1 像素柔化（12/14 修圖預覽網頁 vs 原生：兩邊縮放演算法不同，只有硬邊色塊邊緣那 1 像素混色不同，
     放大 6 倍看兩張一樣；位置、縮放、銳利度都對齊，平均差 ~1。柔化消掉邊緣取樣差，顏色錯、位置錯照樣抓得到） */
  const heldDiff = async (label: string, name: string, lines: string[], soft = false) => {
    if (!heldApi?.screenDiff) return true;
    try {
      const d = await (heldApi.screenDiff as any)({ a: `${name}-held`, b: `${name}-settled`, name, ...(soft ? { blur: 2 } : {}) });   // 2：截圖是螢幕縮小約 3 倍，邊緣取樣差會擴散 1～2 個截圖像素
      let ok = d.blockMax <= 8 && d.mean <= 1.5;
      const sharp = await hdJudge(label, name, lines);
      /* 12/21 第七輪：沒過時多記三件事 —— 邊緣一圈 vs 裡面（螢幕邊／照片邊一條線，還是整張內容）、錯開幾像素最像（位置對不齊）、
         截圖檔名（App 文件夾 qa-held/ 裡，拉回來就能直接看） */
      const extra = !ok && typeof d.edgeMax === 'number'
        ? `；邊緣一圈最大 ${d.edgeMax.toFixed(1)}／裡面最大 ${Number(d.innerMax ?? 0).toFixed(1)}`
          + (d.shiftDx || d.shiftDy ? `；錯開 (${d.shiftDx},${d.shiftDy}) 像素最像（差少 ${Math.round(Number(d.shiftGain ?? 0) * 100)}%）` : '；位置沒有錯開')
          + `；截圖 qa-held/${name}-held.png、${name}-settled.png` : '';
      lines.push(`${ok ? '✓' : '✗'} 按著 vs 放手（${label}）：平均差 ${d.mean.toFixed(2)}、區塊最大 ${d.blockMax.toFixed(1)}、p99 ${d.p99.toFixed(1)}`
        + (!ok && d.gridA ? `；九宮格平均色 前［${d.gridA}］後［${d.gridB}］` : '') + extra);
      ok = ok && sharp; return ok;
    } catch (e: any) { lines.push(`（按著 vs 放手 ${label}：比對失敗 ${String(e?.message ?? e)}）`); return false; }  /* 12/7：比對失敗不能算過 */
  };
  const photoTune = (enter: (f: File[]) => void, withGlobal = false, creative = false, strictCadence = false, replay?: {
    files: File[];
    capture?: (phase: 'held' | 'release' | 'settled', tool: string) => void;
    export?: () => Promise<{ ok: boolean; detail: string }>;
  }, view?: { zoom: number; all?: boolean; effect?: string; ownFx?: Record<string, unknown> }) => async (): Promise<StepOut> => {
    const f = replay?.files ?? await photos(5); (window as any).__abaiQAFiles = () => f;
    const lines: string[] = []; let allOk = true, heldOk = true, heldRuns = 0;
    try {
      enter(f); await settle(); await sleep(800);
      const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); }
      /* 先在「全部照片」套一個濾鏡（實際使用時很常見），再去調單張：這時每一格可能要重拼整張＋重套整體濾鏡 */
      if (withGlobal) { const f1 = buttons().find(b => (b.textContent || '').trim() === 'F1'); if (!f1) return { ok: false, detail: '找不到整體濾鏡 F1' }; click(f1); await sleep(2500); }
      const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
      let r = st.getBoundingClientRect();
      /* 放大後再調（使用者回報：放大後拖滑桿很卡、變糊、小幅位移）：先在「全部照片」套整體特效，再兩指放大整個畫面 */
      /* 12/8 ②：照片先套自己的特效（VHS 等，交給原生），再拖調節 —— 要走「只換色表＋特效參數」快路，網頁不重畫 */
      if (view?.ownFx) {
        try { localStorage.setItem('abaiNativeCollageSpatial', '1'); } catch { /* 無痕 */ }
        await (window as any).__abaiCollageSetPhotoFx?.(view.ownFx, false, null); await sleep(3000);
        lines.push(`（已先套單張特效 ${JSON.stringify(view.ownFx)}）`);
      }
      if (view && view.zoom > 1) {
        if (view.effect) {
          /* 創意拼圖：整體特效要先點一下畫面（整張選中）才出現「特效」 */
          /* 12/16 re105：點正中間有時點到圖案（選中圖案、沒有「特效」）→ 換幾個位置重試 */
          const findCard = () => buttons().find(b => (b.textContent || '').trim() === view.effect)
            ?? (view.effect === '柔光' ? [...document.querySelectorAll('[data-fx-card="softLight"]')].find(c => (c as HTMLElement).getBoundingClientRect().height > 0) as HTMLElement | undefined : undefined);
          let card: HTMLElement | undefined;
          for (const [fx, fy] of [[0.5, 0.5], [0.06, 0.06], [0.94, 0.94], [0.06, 0.94]]) {
            if (creative) { await tapAt(r.left + r.width * fx, r.top + r.height * fy); await sleep(1200); }
            const fxTab = buttons().find(b => (b.textContent || '').trim() === '特效'); if (fxTab) { click(fxTab); await sleep(900); }
            card = findCard(); if (card || !creative) break;
          }
          if (!card) return { ok: false, detail: `找不到整體特效「${view.effect}」` };
          /* 1/2：抓到的可能是卡片裡的圖示（SVG 沒有 click）→ 按它所在的按鈕 */
          const press = card.closest<HTMLElement>('button,[role="button"]') ?? card; if (typeof press.click === 'function') click(press); else press.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          await sleep(2500); lines.push(`（已先套整體特效「${view.effect}」）`);
        }
        const cv = st.querySelector('canvas') as HTMLCanvasElement | null; if (!cv) return { ok: false, detail: '找不到畫布' };
        const w0 = cv.parentElement!.getBoundingClientRect().width;
        const x = r.left + r.width * 0.5, y = r.top + r.height * 0.5, d0 = 30;
        const pe = (type: string, id: number, px: number, py: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: id === 21 }));
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        /* 12/7 使用者回報：放大時 App 最頂端看得到預覽（原生照片層沒裁到預覽框）。放大前後各截一次預覽框上方那一條，要一樣 */
        const topBand = { getBoundingClientRect: () => ({ left: 0, top: 0, width: window.innerWidth, height: Math.max(8, Math.floor(r.top)) }) } as unknown as Element;
        const topKey = `top-${Date.now() % 100000}`, topGrab = await heldGrab(`${topKey}-held`, topBand, true);
        const pq = ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] }); const pwm0 = (window as any).__abaiLayerState?.waitMove ?? 0, _pw = ((window as any).__abaiLayerState && ((window as any).__abaiLayerState.waitWhy = '')), pld0 = (pq.layerDraw || []).length, prd0 = ((window as any).__abaiCollageRender ||= []).length;
        (window as any).__abaiFilmLog = []; const pft0 = performance.now();   // 捏合 16 格裡每次網頁重畫／送原生的時間點（找多出來的那次重畫）
        const pinchNat = await nativePlugin<{ timing(): Promise<{ cpu: number[]; gpu: number[] }> }>('NativeCollageLayer').catch(() => null);
        try { await pinchNat?.timing(); } catch { /* 舊版沒有 */ }
        (window as any).__abaiPinchQA = true; (window as any).__abaiPinchPaint = []; (window as any).__abaiPinchCam = 0; (window as any).__abaiPinchIdle = 0; (window as any).__abaiPinchMinDensity = undefined; (window as any).__abaiPinchSharpenNext = 0;
        await quiet(true);
        pe('pointerdown', 21, x - d0, y); await raf(); pe('pointerdown', 22, x + d0, y); await raf();
        const pf: number[] = []; let pl = await raf();
        for (let i = 1; i <= 16; i++) { const d = d0 * (1 + (view.zoom - 1) * i / 16); pe('pointermove', 21, x - d, y); pe('pointermove', 22, x + d, y); const t = await raf(); pf.push(t - pl); pl = t; }
        { const sorted = pf.slice().sort((a, b) => a - b); const p90 = sorted[Math.floor(sorted.length * .9)] ?? 0;
          const okPinch = p90 <= 25 && Math.max(...pf.slice(1)) <= 50; if (!okPinch) allOk = false;
          lines.push(`${okPinch ? '✓' : '✗'} 兩指放大：每格 中位 ${sorted[sorted.length >> 1].toFixed(0)}ms、p90 ${p90.toFixed(0)}ms、最慢 ${Math.max(...pf).toFixed(0)}ms（第一格 ${pf[0].toFixed(0)}ms）`);
          /* 12/8：捏合每格拆解（網頁畫幾次、每次多久；整個畫面重新整理幾次） */
          const md = (a: number[]) => a.length ? a.slice().sort((p, q) => p - q)[a.length >> 1].toFixed(0) : '-', mx = (a: number[]) => a.length ? Math.max(...a).toFixed(0) : '-';
          const ld = ((pq.layerDraw || []) as number[]).slice(pld0), rd = ((window as any).__abaiCollageRender as number[]).slice(prd0);
          const pp = ((window as any).__abaiPinchPaint || []) as number[]; (window as any).__abaiPinchQA = false;
          let natLine = '';
          try { const t = await pinchNat?.timing() as any; const mg = (t?.mainGaps || []) as number[], dw = (t?.drawableWait || []) as number[];
            if (mg.length) natLine += `；App 主執行緒每格間隔 中位 ${md(mg)}／最慢 ${mx(mg)}ms、超過 25ms ${mg.filter(v => v > 25).length}/${mg.length}；拿畫面緩衝等 最慢 ${mx(dw)}ms`;
            /* 12/8 晚：Core Image 送出改到背景佇列，App 主執行緒不該再被原生卡住（之前實機一格卡 146ms） */
            if (mg.length && NAT_MODE === '1') { const okMain = Math.max(...mg) <= 50; if (!okMain) allOk = false;
              lines.push(`${okMain ? '✓' : '✗'} 原生不卡 App 主執行緒：捏合中最慢一格 ${mx(mg)}ms（要 ≤50）${(t?.mainSlow || []).length ? `〔主執行緒上原生做比較久的：${(t.mainSlow as string[]).slice(0, 8).join('、')}〕` : '〔原生自己在主執行緒上沒有超過 12ms 的工作：卡的是系統／網頁〕'}`); }
            /* 12/12：捏合中倍率在變的格子不能再對整張原圖做 Lanczos（實機一格卡 60～80ms 的來源） */
            if (t?.zoomLanczos != null && NAT_MODE === '1') { const okL = t.zoomLanczos === 0; if (!okL) allOk = false;
              lines.push(`${okL ? '✓' : '✗'} 捏合中原生不整張重縮：${t.zoomLanczos} 次（要 0）`); }
            if (t?.cpuTask?.length) natLine += `；原生 CPU 拆解 金字塔 中位 ${md(t.cpuLevel)}／最慢 ${mx(t.cpuLevel)}ms、Core Image 排程 中位 ${md(t.cpuTask)}／最慢 ${mx(t.cpuTask)}ms`;
            if (t?.cpu.length) natLine += `；原生畫 ${t.cpu.length} 次 CPU 中位 ${md(t.cpu)}／最慢 ${mx(t.cpu)}ms、GPU 中位 ${md(t.gpu)}／最慢 ${mx(t.gpu)}ms${t.levelHits != null ? `；金字塔 用現成 ${t.levelHits}、退回 Lanczos ${t.levelMiss}、新做 ${t.levelMade} 階（方向 ${t.levelFlip ?? '-'}）` : ''}`; } catch { /* 舊版沒有 */ }
          /* 12/8 重新設計：原生照片層開著時捏合只動鏡頭（網頁 CSS 縮放、不重畫），16 格裡網頁正式重畫應該只剩幾次（換倍率基準時） */
          { const cam = (window as any).__abaiPinchCam || 0, owned = !!(window as any).__abaiPinchOwned, natOn = !!(window as any).__abaiLayerState?.ready;
            if (natOn) { const okCam = (owned || cam >= 8) && ld.length <= 8; if (!okCam && NAT_MODE === '1') allOk = false;
              lines.push(`${okCam ? '✓' : NAT_MODE === '1' ? '✗' : '（'} 捏合只動鏡頭：${owned ? '原生自己帶著整張縮放' : `16 格裡 ${cam} 格只動 CSS`}、網頁正式重畫 ${ld.length} 次${okCam || NAT_MODE === '1' ? '' : '）'}`);
              /* 12/8 晚：改成「網頁那層 CSS 放大到每個螢幕像素分不到一個畫布像素、而且重畫會更細」才重畫。
                 要驗兩件事：重畫次數真的降了（≤2）；捏合中網頁那層從沒低於 1 個畫布像素／螢幕像素（不會看得出糊） */
              const dens = (window as any).__abaiPinchMinDensity as number | undefined;
              if (NAT_MODE === '1') { const okD = ld.length <= 2 && (dens == null || dens >= 1); if (!okD) allOk = false;
                lines.push(`${okD ? '✓' : '✗'} 捏合少重畫且不糊：網頁正式重畫 ${ld.length} 次〔${(((window as any).__abaiFilmLog || []) as { t: number; ev: string; sig?: string }[]).map(e => e.ev + '@' + Math.round(e.t - pft0) + ((e.ev === 'full' || e.ev === 'fullDone') && e.sig ? `(${e.sig})` : '')).join(' ').slice(0, 420)}〕（要 ≤2；其中等原生換位置 ${((window as any).__abaiLayerState?.waitMove ?? 0) - pwm0} 張${(window as any).__abaiLayerState?.waitWhy ? '：' + (window as any).__abaiLayerState.waitWhy : ''}）、網頁那層最低清晰度 ${dens == null ? '-' : dens.toFixed(2)}（要 ≥1）${(window as any).__abaiPinchSharpenNext ? `；先動鏡頭下一格變清楚 ${(window as any).__abaiPinchSharpenNext} 格` : ''}`); } } }
          lines.push(`（兩指放大 16 格拆解：網頁畫 ${ld.length} 次 中位 ${md(ld)}／最慢 ${mx(ld)}ms；含改尺寸＋排版 ${pp.length} 次 中位 ${md(pp)}／最慢 ${mx(pp)}ms；整個畫面重新整理 ${rd.length} 次 中位 ${md(rd)}／最慢 ${mx(rd)}ms${natLine}）`); }
        const heldKey = `pinch-${Date.now() % 100000}`;
        await sleep(95); const spHeld = (window as any).__abaiLayerState?.spatialRect || ''; const grabbed = await heldGrab(`${heldKey}-held`, st, true);
        const d = d0 * view.zoom; pe('pointerup', 22, x + d, y); pe('pointerup', 21, x - d, y); await quiet(false); await sleep(2500);
        if (grabbed && await heldGrab(`${heldKey}-settled`, st, true)) { heldRuns++; if (!await heldDiff('兩指放大', heldKey, lines)) { allOk = heldOk = false;
          const spSet = (window as any).__abaiLayerState?.spatialRect || ''; if (spHeld || spSet) lines.push(`（整體特效範圍 按著 ${spHeld}／放手 ${spSet}；手停補畫 ${(window as any).__abaiPinchIdle || 0} 次）`); } }
        if (topGrab && await heldGrab(`${topKey}-settled`, topBand, true) && !await heldDiff('放大後預覽框上方不能露出照片', topKey, lines)) allOk = false;
        const w1 = cv.parentElement!.getBoundingClientRect().width;
        lines.push(`（畫面放大 ${(w1 / Math.max(1, w0)).toFixed(1)} 倍）`);
        { const h = (window as any).__abaiTierHeld?.(); if (h) lines.push(`（網頁手上的照片 ${h.photos} 張共 ${h.mb}MB）`); if (h && NAT_MODE === '1' && h.mb > 400) { lines.push('✗ 原生模式下網頁還持有太多照片像素（>400MB）'); allOk = false; } }
        /* 12/9 單一畫面模式：編輯裡的拼圖（只有照片＋底色、沒有整體特效）原生模式下應該整張由原生畫 */
        { const so = (window as any).__abaiLayerState?.solo ?? 0;
          if (NAT_MODE === '1' && !creative && !view?.effect) { const okS = so > 0; if (!okS) allOk = false; lines.push(`${okS ? '✓' : '✗'} 單一畫面模式（整張原生畫、網頁只剩介面）：畫了 ${so} 次`); }
          else lines.push(`（單一畫面模式畫了 ${so} 次）`); }
        { const why = (window as any).__abaiLayerWhy; if (why) lines.push(NAT_MODE === '1' ? `✗ 原生模式下原生照片層應該接手，卻被擋下：${why}` : `（原生照片層沒接手：${why}）`); }
        if (w1 < w0 * 1.5) { allOk = false; lines.push('✗ 沒有放大成功'); }
        /* P1 平移（12/7）：放大後兩指一起往左上移 60 點（不縮放），按著時截一張、放手後截一張比 */
        {
          const panKey = `pan-${Date.now() % 100000}`, pd = 40;
          pe('pointerdown', 21, x - pd, y); await raf(); pe('pointerdown', 22, x + pd, y); await raf();
          for (let i = 1; i <= 12; i++) { const m = 60 * i / 12; pe('pointermove', 21, x - pd - m, y - m); pe('pointermove', 22, x + pd - m, y - m); await raf(); }
          await sleep(95); const g2 = await heldGrab(`${panKey}-held`, st, true);
          pe('pointerup', 22, x + pd - 60, y - 60); pe('pointerup', 21, x - pd - 60, y - 60); await sleep(2500);
          if (g2 && await heldGrab(`${panKey}-settled`, st, true)) { heldRuns++; if (!await heldDiff('兩指平移', panKey, lines)) allOk = heldOk = false; }
        }
        r = st.getBoundingClientRect();
      }
      const qa = window as any;
      const state = () => qa.__abaiSelState?.();
      const selected = () => view?.all
        ? state()?.sel === null && (!creative || state()?.all)
        : Number.isInteger(state()?.sel);
      const tuneButton = () => buttons().find(b => (b.textContent || '').trim() === '調節');
      const photoPoint = () => {
        const rect = st.getBoundingClientRect();
        for (const fy of [0.5, 0.3, 0.7]) for (const fx of [0.5, 0.3, 0.7, 0.15, 0.85]) {
          const x = rect.left + rect.width * fx, y = rect.top + rect.height * fy;
          const hit = qa.__abaiHitPhoto?.(x, y);
          if (Number.isInteger(hit) && st.contains(document.elementFromPoint(x, y))) return { x, y, hit };
        }
      };
      // Creative collage selects the group first. Do not toggle a valid
      // selection off while the toolbar is still appearing.
      for (let attempt = 0; attempt < 3 && !selected(); attempt++) {
        const point = photoPoint();
        if (!point) return { ok: false, detail: lines.concat('找不到可點選的有圖格子').join('；') };
        await tapAt(point.x, point.y);
        await sleep(1200);
        lines.push(`點格 ${point.hit}，單張 ${state()?.sel}，全部 ${state()?.all}`);
      }
      if (withGlobal) lines.push('（已先套整體濾鏡 F1）');
      if (!selected()) return { ok: false, detail: lines.concat('選取狀態與測項不符').join('；') };
      const tune = await waitFor(tuneButton, 2500, '調節').catch(() => null);
      if (!tune || !selected()) return { ok: false, detail: lines.concat('調節尚未就緒或選取已改變').join('；') };
      click(tune); await sleep(900);
      /* 亮度／曝光／對比走同一條運算（12/7 同種類只測一個）：只拖曝光 */
      for (const name of ['曝光']) {
        const b = buttons().find(x => (x.textContent || '').includes(name)); if (!b) { lines.push(`✗ 找不到「${name}」`); allOk = false; continue; }
        click(b); await sleep(700);
        const sl = visibleSliders()[0]; if (!sl) { lines.push(`✗ 「${name}」沒有滑桿`); allOk = false; continue; }
        const q = ((globalThis as any).__sceneColourStats ||= { frames: 0, bakes: [] as number[] }); const lb0 = (q.layerBake || []).length, ls0 = (q.layerSend || []).length, ld0 = (q.layerDraw || []).length; const f0 = q.frames, b0 = q.bakes.length, m0 = (q.main || []).length, w0 = (q.work || []).length;
        const gs = ((globalThis as any).__globalCompStats ||= { render: [] as number[], fx: [] as number[] }); gs.liveRender ||= []; gs.liveFx ||= [];
        const r0 = gs.render.length, x0 = gs.fx.length, lr0 = gs.liveRender.length, lf0 = gs.liveFx.length;
        const rf = ((globalThis as any).__regionFxStats ||= [] as any[]); const rf0 = rf.length;
        const cadence = { frames: [] as number[], first: 0 };
        const audit = (window as typeof window & { __abaiGlobalTileQA?: { workerTune: boolean; firstDraw: number; firstSubmitted: number; trial: number; phases?: number[][]; residentFirst?: number[]; workerFirst?: number[] } }).__abaiGlobalTileQA;
        if (audit?.workerTune) {
          audit.trial++;
          audit.firstDraw = 0;
          audit.firstSubmitted = 0;
          if (audit.phases) audit.phases.length = 0;
          if (audit.residentFirst) audit.residentFirst.length = 0;
          if (audit.workerFirst) audit.workerFirst.length = 0;
        }
        const natT = await nativePlugin<{ timing(): Promise<{ cpu: number[]; gpu: number[] }> }>('NativeCollageLayer').catch(() => null);
        try { await natT?.timing(); } catch { /* 舊版沒有 */ }
        const lst0 = { ...((window as any).__abaiLayerState || {}) }; (window as any).__abaiHybridWhy = {};
        const rd0 = ((window as any).__abaiCollageRender ||= []).length;
        const la0 = (q.layerBakeAsync || []).length, st0 = (window as any).__abaiLayerState?.stale ?? 0;
        const pressed = performance.now();
        const sliderKey = `slider-${name}-${Date.now() % 100000}`; let sliderGrab = false;
        const fl = await dragSlider(sl, 60, strictCadence ? cadence : undefined,
          /* 12/6：不只放大的項目，每個拖滑桿的流暢度項目都順便比「按著 vs 放手」（正確性，不只順不順） */
          async phase => {
            replay?.capture?.(phase, name);
            if (phase === 'held') sliderGrab = await heldGrab(`${sliderKey}-held`, st, true);
            if (phase === 'settled' && sliderGrab) sliderGrab = await heldGrab(`${sliderKey}-settled`, st, true);
          });
        const ldAfter1 = ((((globalThis as any).__sceneColourStats || {}).layerDraw || []) as number[]).length;   // 只算第一次拖（後面逐格錄影那次另外拖，不混進來）
        if (sliderGrab) { heldRuns++; if (!await heldDiff(`拖${name}`, sliderKey, lines)) allOk = heldOk = false; }
        /* 12/9 逐格錄影：另外再拖一次（不跟上面量流暢度的那次混在一起，錄影本身會吃一點主執行緒），每一格都看 */
        { let film: FilmOut | null = null; const g = window as any; g.__abaiFilmLog = []; const ft0 = performance.now(); const on = await filmStart(st);
          await dragSlider(sl, 60, undefined, async phase => { if (phase === 'held' && on) film = await filmStop(); });
          { const log = (g.__abaiFilmLog || []) as { t: number; sig: string }[]; g.__abaiFilmLog = null;
            /* 12/14：第一次送出前是「錄影開始→手指開始拖」的等待，不算拖動中的間隔（以前每次都 ~380ms） */
            let chg = 0, gap = 0, lastT = ft0, prev = ''; for (const e of log) { if (e.sig !== prev) { chg++; if (chg >= 2) gap = Math.max(gap, e.t - lastT); lastT = e.t; prev = e.sig; } }
            lines.push(`（錄影 拖${name}：網頁送原生 ${log.length} 次、色表有換 ${chg} 次、兩次換色表最久隔 ${Math.round(gap)}ms；最後一次 ${log.length ? log[log.length - 1].sig.slice(0, 80) : '-'}）`); }
          if (on && !filmJudge(`拖${name}`, 'slider', film, lines)) allOk = false; await sleep(800); }
        if (view && view.zoom > 1) {
          const cv2 = st.querySelector('canvas') as HTMLCanvasElement | null, r2 = st.getBoundingClientRect();
          if (cv2) {
            const cx = r2.left + r2.width / 2, cy = r2.top + r2.height / 2, dd = 30;
            const pe2 = (type: string, id: number, px: number, py: number) => cv2.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: id === 21 }));
            const raf2 = () => new Promise<number>(res => requestAnimationFrame(res));
            const gesture = async (label: string, kind: 'zoomIn' | 'zoomOut' | 'pan', from: number, to: number, pan = 0) => {
              const gw = window as any; gw.__abaiFilmLog = []; const gt0 = performance.now();
              /* 12/19 R11：上一輪只存了被標記那幾格，看不到捏合開始前的畫面 → 縮放這幾段每一格都存，
                 並逐格記網頁鏡頭（__abaiViewT），才分得出那一格是網頁先動還是原生晚到 */
              const filmAllWas = gw.__abaiFilmAll; gw.__abaiFilmAll = true;
              const camLog: string[] = []; let camOn = true;
              const camTick = () => { if (!camOn) return; const v = gw.__abaiViewT?.(); camLog.push(`${Math.round(performance.now() - gt0)}:${v ? `${(+v.k || 0).toFixed(2)}@${Math.round(+v.tx || 0)},${Math.round(+v.ty || 0)}` : '-'}`); if (camLog.length < 200) requestAnimationFrame(camTick); };
              requestAnimationFrame(camTick);
              const on = await filmStart(st);
              pe2('pointerdown', 21, cx - from, cy); await raf2(); pe2('pointerdown', 22, cx + from, cy); await raf2();
              for (let i = 1; i <= 24; i++) { const d = from + (to - from) * i / 24, m = pan * i / 24; pe2('pointermove', 21, cx - d - m, cy - m); pe2('pointermove', 22, cx + d - m, cy - m); await raf2(); }
              await sleep(150); pe2('pointerup', 22, cx + to - pan, cy - pan); pe2('pointerup', 21, cx - to - pan, cy - pan);
              await sleep(900); const f = on ? await filmStop() : null; camOn = false; gw.__abaiFilmAll = filmAllWas;
              lines.push(`（${label} 網頁鏡頭逐格 倍率@位移：${camLog.slice(0, 14).join(' ')}）`);
              if (on && !filmJudge(label, kind, f, lines)) allOk = false;
              { const log = (gw.__abaiFilmLog || []) as { t: number; ev?: string }[]; gw.__abaiFilmLog = null;
                /* 同一種事件連續的合成一段：mv×24(100～500ms) */
                const segs: string[] = []; let cur = '', n = 0, a = 0, b = 0;
                const flush = () => { if (n) segs.push(`${cur}${n > 1 ? '×' + n : ''}(${a}${n > 1 ? '～' + b : ''}ms)`); };
                for (const e of log) { const ev = e.ev || '?', t = Math.round(e.t - gt0); if (ev !== cur) { flush(); cur = ev; n = 0; a = t; } n++; b = t; }
                flush(); lines.push(`（${label} 時間軸：${segs.join(' ').slice(0, 300) || '沒有事件'}）`); }
              await sleep(1200);
            };
            await gesture('兩指縮小 3→1 倍', 'zoomOut', dd * 3, dd);
            await gesture('兩指放大 1→3 倍', 'zoomIn', dd, dd * 3);
            await gesture('放大後兩指平移', 'pan', dd, dd, 50);
          }
        }
        if (strictCadence && audit?.workerTune) cadence.first = audit.firstDraw ? audit.firstDraw - pressed : Infinity;
        const shown = q.frames - f0, bakes = (q.bakes as number[]).slice(b0).sort((a, b) => a - b);
        // 套了整體濾鏡時：每一格「重拼整張」跟「套整體濾鏡」各花多久（決定要優化哪一段）
        const med = (a: number[]) => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(0) : '-';
        const rr = (gs.render as number[]).slice(r0), xx = (gs.fx as number[]).slice(x0);
        const lr = (gs.liveRender as number[]).slice(lr0), lf = (gs.liveFx as number[]).slice(lf0);
        // 拼整張時每張照片的調節：花多久、走 GPU 還是 CPU、多大
        const rfs = (rf as any[]).slice(rf0);
        if (rfs.length) { const backs = [...new Set(rfs.map(x => x.backend))].join('/'); lines.push(`（${name}：照片調節 ${rfs.length} 次、中位 ${med(rfs.map(x => x.ms))}ms、走 ${backs}、寬 ${rfs[rfs.length - 1].w}px）`); }
        if (rr.length || xx.length || lr.length || lf.length) lines.push(`（${name}：拖動中每格 重拼 ${lr.length} 次、首格 ${lr[0]?.toFixed(0) ?? '-'}ms、中位 ${med(lr)}ms；套整體濾鏡 ${lf.length} 次、首格 ${lf[0]?.toFixed(0) ?? '-'}ms、中位 ${med(lf)}ms｜放手後 重拼 ${rr.length} 次 ${med(rr)}ms、套濾鏡 ${xx.length} 次 ${med(xx)}ms）`);
        if (audit?.phases?.length) {
          const first = audit.phases[0].map(ms => ms.toFixed(0)).join('/');
          const middle = audit.phases[0].map((_, index) => med(audit.phases!.map(sample => sample[index]))).join('/');
          lines.push(`（${name}：整體濾鏡階段 GPU 初始化／上傳／色表／著色／呈現，首格 ${first}ms、中位 ${middle}ms）`);
        }
        if (strictCadence && audit?.workerFirst?.length) {
          const report = (values?: number[]) => values?.map(ms => ms.toFixed(0)).join('/') || '-';
          lines.push(`（${name}：首格等待色表／提交 ${report(audit.workerFirst)}ms；首個常駐格的 GPU 初始化／來源／色表／著色／照片管線建立／接上圖層／呈現 ${report(audit.residentFirst)}ms）`);
        }
        { const la = ((q.layerBakeAsync || []) as number[]).slice(la0), stale = ((window as any).__abaiLayerState?.stale ?? 0) - st0;
          const ls1 = (window as any).__abaiLayerState || {}, dv = (k: string) => (ls1[k] ?? 0) - (lst0[k] ?? 0);
          if (la.length || stale) lines.push(`（${name}：色表背景烤 ${la.length} 次 中位 ${med(la)}ms；等色表時沿用上一格 ${stale} 次（找到的比現在舊 ${dv('staleBack')}、一張都沒烤好 ${dv('staleNone')}、其中背景兩個都在忙 ${dv('staleBusy')}）；等太久改在主執行緒補烤 ${dv('syncRescue')} 次）`); }
        { const pick = (a: number[] | undefined, n: number) => (a || []).slice(n); const lb = pick(q.layerBake, lb0), ls = pick(q.layerSend, ls0), ld = pick(q.layerDraw, ld0);
          const mxx = (a: number[]) => a.length ? Math.max(...a).toFixed(0) : '-';
          if (ld.length) lines.push(`（${name}：原生層每格 網頁畫 ${ld.length} 次 中位 ${med(ld)}／最慢 ${mxx(ld)}ms（含做色表 ${lb.length} 次 中位 ${med(lb)}／最慢 ${mxx(lb)}ms、送原生 中位 ${med(ls)}／最慢 ${mxx(ls)}ms））`); }
        try { const t = await natT?.timing(); if (t && t.cpu.length) { const md = (a: number[]) => a.length ? a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)].toFixed(1) : '-'; const mxn = (a: number[]) => a.length ? Math.max(...a).toFixed(0) : '-';
          lines.push(`（${name}：原生每格 ${t.cpu.length} 次 CPU 中位 ${md(t.cpu)}／最慢 ${mxn(t.cpu)}ms、GPU 中位 ${md(t.gpu)}／最慢 ${mxn(t.gpu)}ms；原生合成 ${(t as any).composes ?? '-'} 次、跳過 ${(t as any).skips ?? '-'} 次）`);
          /* 12/14 架構改正第 1 項：顏色由原生自己烤。有色表的格子卻沒走原生烤＝退回舊路（網頁烤）；原生烤失敗＝濾鏡檔載不到 */
          { const cb = ((t as any).colourBake || []) as number[], cf = Number((t as any).colourFail || 0), dg = (window as any).__abaiLayerState || {};
            const nc = (dg.nativeColour ?? 0) - (lst0.nativeColour ?? 0), withCube = ((dg.cubeOwn ?? 0) - (lst0.cubeOwn ?? 0)) + ((dg.cubeGlobal ?? 0) - (lst0.cubeGlobal ?? 0));
            lines.push(`（${name}：顏色原生自己算 ${nc} 次、原生烤色表 ${cb.length} 顆 中位 ${md(cb)}／最慢 ${mxn(cb)}ms、烤不出來 ${cf}）`);
            if (Array.isArray((t as any).colourBake) && withCube > 0 && nc === 0) { allOk = false; lines.push(`✗ ${name}：App 能自己算顏色，拖調節卻還是網頁烤色表`); }
            if (cf > 0) { allOk = false; lines.push(`✗ ${name}：原生烤色表失敗 ${cf} 次（濾鏡檔載不到，退回網頁烤）`); } }
          /* 12/8：掉格是不是 App 主執行緒卡住（拿畫面緩衝要等、主執行緒畫面間隔） */
          { const dw = ((t as any).drawableWait || []) as number[], mg = ((t as any).mainGaps || []) as number[];
            if (dw.length || mg.length) lines.push(`（${name}：原生拿畫面緩衝等 中位 ${md(dw)}／最慢 ${mxn(dw)}ms；App 主執行緒每格間隔 中位 ${md(mg)}／最慢 ${mxn(mg)}ms、超過 25ms ${mg.filter(x => x > 25).length}/${mg.length} 格）`); } }
          { const dg = (window as any).__abaiLayerState; if (dg) lines.push(`（${name}：合成模式 ${(dg.hybrid ?? 0) - (lst0.hybrid ?? 0)} 次、整張 ${(dg.plain ?? 0) - (lst0.plain ?? 0)} 次${dg.workWhy ? `（${dg.workWhy}）` : ''}、工作複本送 ${(dg.workSent ?? 0) - (lst0.workSent ?? 0)} 次；鍵變動欄位 ${JSON.stringify((window as any).__abaiHybridWhy || {}).slice(0, 160)}）`); } } catch { /* 舊版沒有 */ }
        /* 12/8 重新設計：原生照片層開著、只改顏色時拖滑桿只換原生色表，網頁不重畫（60 格裡網頁畫應該只剩放手那一兩次） */
        { const dg = (window as any).__abaiLayerState, rc = (dg?.recolour ?? 0) - (lst0.recolour ?? 0), ldn = ldAfter1 - ld0;
          /* 12/10：拖滑桿時原生到底收下幾格、色表從哪來（查「原生畫了但照片沒跟著變」） */
          if (dg) { const dd = (k: string) => ((dg as any)[k] ?? 0) - ((lst0 as any)[k] ?? 0); lines.push(`（${name}：原生收下 ${dd('punched')} 格、色表 自己 ${dd('cubeOwn')}／整體 ${dd('cubeGlobal')}／沿用舊的 ${dd('stale')}／網頁畫 ${dd('cubeNull')}、單一畫面 ${dd('solo')} 次、新照片等原生 ${dd('waitNew')}、送出不同色表 ${dd('cubeDistinct')} 種）`);
            const back = dd('cubeBack'), uns = dd('unsync');
            { const rs = dd('resend'); if (rs > 0) lines.push(`（${name}：原生缺色表、網頁補送 ${rs} 次〔${String((dg as any).missKeys || '').slice(0, 240)}〕）`); }
            { const ws = dd('waitMoveSkip'); if (ws > 0) lines.push(`（${name}：捏合中有整體特效、直接交給原生不讓網頁畫照片 ${ws} 次）`); }
            if (back > 0) { allOk = false; lines.push(`✗ ${name}：照片顏色倒退回舊的（含原圖）${back} 次〔${String((dg as any).cubeBackWhy || '').slice(0, 80)}〕`); }
            if (uns > 0) { allOk = false; lines.push(`✗ ${name}：同一格裡照片新舊不同步 ${uns} 格`); } }
          if (rc > 0) { const okRc = ldn <= 6; if (!okRc) allOk = false; const rcT = (((q as any).recolour || []) as number[]).slice(-rc);
            lines.push(`${okRc ? '✓' : '✗'} ${name}：只換色表 ${rc} 格（網頁不重畫；每格 中位 ${med(rcT)}／最慢 ${rcT.length ? Math.max(...rcT).toFixed(0) : '-'}ms）、網頁還是畫了 ${ldn} 次`); }
          else if (view?.ownFx && dg?.ready) { allOk = false; lines.push(`✗ ${name}：照片有單張特效時沒走「只換色表」快路（網頁畫 ${ldn} 次；原因：${(globalThis as any).__abaiRecolourWhy || '沒記到'}）`); }
          else if (dg?.ready) lines.push(`（${name}：沒走「只換色表」快路，網頁畫 ${ldn} 次${(dg.recolourWeb ?? 0) - (lst0.recolourWeb ?? 0) ? `；改到網頁自己畫的照片 ${(dg.recolourWeb ?? 0) - (lst0.recolourWeb ?? 0)} 次` : ''}）`); }
        /* 12/8：每格時間拆解 —— 輸入事件當下處理多久、整個拼圖畫面重新整理幾次／每次多久（剩下的才是畫和瀏覽器自己） */
        { const rd = ((window as any).__abaiCollageRender as number[]).slice(rd0);
          lines.push(`（${name}：每格拆解 輸入處理 中位 ${(fl.handlerMed ?? 0).toFixed(1)}／最慢 ${(fl.handlerMax ?? 0).toFixed(0)}ms；整個畫面重新整理 ${rd.length} 次 中位 ${med(rd)}／最慢 ${rd.length ? Math.max(...rd).toFixed(0) : '-'}ms）`); }
        const bakeMed = bakes.length ? bakes[Math.floor(bakes.length / 2)].toFixed(0) : '-';
        const missed = cadence.frames.filter(ms => ms >= 25).length;
        const mean = cadence.frames.reduce((sum, ms) => sum + ms, 0) / cadence.frames.length;
        const consecutive = cadence.frames.some((ms, index) => ms >= 25 && cadence.frames[index - 1] >= 25);
        const meetsCadence = cadence.first <= 50 && missed / cadence.frames.length <= .02 &&
          !consecutive && Math.abs(mean - 16.7) <= .5;
        const ok = (strictCadence ? meetsCadence : smooth(fl)) && shown >= 40; if (!ok) allOk = false;
        if (strictCadence) lines.push(`（${name}：觸碰到首格 ${cadence.first.toFixed(0)}ms、平均 ${mean.toFixed(2)}ms、掉格 ${missed}/${cadence.frames.length}${consecutive ? '，有連續掉格' : ''}）`);
        const qm = ((q.main || []) as number[]).slice(m0), qw = ((q.work || []) as number[]).slice(w0);
        const mx = (a: number[]) => a.length ? Math.max(...a).toFixed(0) : '-';
        lines.push(`${ok ? '✓' : '✗'} ${name}：${fmt(fl)}；拖 60 格畫面實際換了 ${shown} 次；背景算色表中位 ${bakeMed}ms（${bakes.length} 次${qw.length ? `；其中 worker 計算 中位 ${med(qw)}／最慢 ${mx(qw)}ms，主執行緒裝表＋畫 中位 ${med(qm)}／最慢 ${mx(qm)}ms` : ''}）`);
      }
      /* 12/6：放大＋整體濾鏡時，蓋在畫面上的整體那層被背景的分塊預備覆寫（畫面整片變成第一張照片）。
         停下來 2 秒（分塊預備會在這時候跑）再比「蓋著那層 vs 底下畫面」：只差整體顏色時約 7，被覆寫時 60 以上 */
      if (view && withGlobal && !view.effect) {
        await sleep(2000);
        const v = (window as any).__abaiOverlayVsMain?.() as number | undefined;
        if (typeof v === 'number' && v >= 0) {
          const good = v < 25;
          if (!good) allOk = heldOk = false;
          lines.push(`${good ? '✓' : '✗'} 放大後蓋著的整體那層跟底下畫面對得上（平均差 ${v}，門檻 25）`);
        } else lines.push('（停下來後沒有蓋著整體那層：不用比）');
      }
      if (replay?.export) {
        const report = await replay.export();
        lines.push(report.detail);
        allOk &&= report.ok;
      }
      if (heldOnly && view) return { ok: heldOk && heldRuns > 0, detail: `（只判按著 vs 放手，比了 ${heldRuns} 次；流暢度僅供參考）${lines.join('；').replace(/✗/g, '·')}` };
      return { ok: allOk, detail: lines.join('；') };
    } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${lines.join('；')}` }; }
    finally {
      const editAgain = findButton(/繼續編輯/);
      if (editAgain) { click(editAgain); await sleep(700); }
      await backHome(); await sleep(800);
    }
  };

  /* 使用者回報：創意拼圖對幾張照片調過濾鏡、調節後，單張按特效（前面幾個）時閃退重啟。
     照同樣的順序做一遍：每張都先點兩下（整張 → 單張）、套 F1、拖亮度；最後在一張上連按前 8 個特效。
     每一步記下可用記憶體；App 中途被系統收掉的話，這一項不會回報、Mac 腳本會記成網頁被重開。 */
  const fxAfterTune = async (rapid = false, saveCont = false): Promise<StepOut> => {
    const f = await photos(4); (window as any).__abaiQAFiles = () => f;
    const lines: string[] = [`開始時 ${glContextStats()}`];
    try {
      if (rapid) pickInto('collage')(f);
      else enterTool(TOOL_ENTRY.collage)();
      await settle(); await sleep(rapid ? 1500 : 800);
      if (rapid) {
        // 固定四格版型，避免隨機模板的遮罩或重疊區讓手勢落在別格。
        const preset = document.querySelector<HTMLElement>('[data-layout-count="4"][data-layout-index="0"]');
        if (preset && preset.getAttribute('aria-pressed') !== 'true') { click(preset); await sleep(800); }
      }
      const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); }
      const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
      const r = st.getBoundingClientRect();
      const named = (n: string) => buttons().find(b => (b.textContent || '').trim() === n);
      /* 照片只排在版面的一部分（其餘是遮罩）：直接點每一格照片的中心，不要用固定比例的位置 */
      const cellAt = (i: number, attempt = 0) => {
        const c = document.querySelector<HTMLElement>('[data-photo-cell="' + i + '"]');
        const b = c && visible(c) ? c.getBoundingClientRect() : null;
        // 選取工具列可能遮住格子中心，重試時在同一格內換個落點。
        if (!b || b.width <= 4 || b.height <= 4) return null;
        const points = [[.5,.5],[.3,.3],[.7,.7],[.7,.3],[.3,.7],[.5,.65]];
        for (let k=0; k<points.length; k++) {
          const [u,v] = points[(attempt+k)%points.length];
          const x=b.left+b.width*u, y=b.top+b.height*v;
          const hit=document.elementFromPoint(x,y);
          if (hit && st.contains(hit) && !hit.closest('button,input')) return [x,y] as const;
        }
        return null;
      };
      const tapCell = async (i: number, fx: number, fy: number, attempt = 0) => {
        const p = cellAt(i, attempt);
        await tapAt(p ? p[0] : r.left + r.width * fx, p ? p[1] : r.top + r.height * fy);
      };
      let prepared = 0;
      const selected = (i: number) => {
        const state = (window as any).__abaiSelState?.();
        return state?.sel === i && !state.all;
      };
      for (const [i, fx, fy] of [[0, 0.25, 0.25], [1, 0.75, 0.25], [2, 0.25, 0.75], [3, 0.75, 0.75]]) {
        /* 點照片是「選／取消」切換，上一張的選取狀態會影響這一下：點到出現 F1 為止（最多 6 下；12/8 深夜實機第 4 張 4 下沒點到） */
        let f1: HTMLElement | undefined;
        for (let k = 0; k < 6 && !f1; k++) {
          crumb(`連按特效：選第 ${i + 1} 張`); await tapCell(i, fx, fy, k); await sleep(900);
          if (rapid) {
            const status = (window as any).__abaiSelState?.();
            lines.push('點格' + (i+1) + '→' + (status?.all ? '全選' : status?.sel == null ? '無' : status.sel+1));
            if (!selected(i)) continue;
          }
          const fl = named('濾鏡'); if (fl) { click(fl); await sleep(700); }
          f1 = named('F1');
        }
        if (rapid && !f1) {
          lines.push('未選中照片或未找到濾鏡，跳過第 ' + (i+1) + ' 張');
          continue;
        }
        crumb(`連按特效：第 ${i + 1} 張套 F1`); if (f1) { click(f1); await sleep(1500); }
        const tune = named('調節'); if (tune) { click(tune); await sleep(700); }
        const br = buttons().find(x => (x.textContent || '').includes('亮度')); if (br) { click(br); await sleep(600); }
        crumb(`連按特效：第 ${i + 1} 張拖亮度`); const sl = visibleSliders()[0]; if (sl) await dragSlider(sl, 30);
        if (f1 && tune && br && sl && selected(i)) prepared++;
        await sleep(800); lines.push(`照片 ${i + 1}${cellAt(i) ? '' : '（找不到格子，用固定位置）'}：濾鏡${f1 ? '✓' : '✗'} 調節${sl ? '✓' : '✗'}，可用 ${await memMB()}MB${f1 ? '' : `（${(() => { const p = cellAt(i); return whatAt(p ? p[0] : r.left + r.width * fx, p ? p[1] : r.top + r.height * fy); })()}）`}`);
      }
      if (!named('特效')) { await tapCell(0, 0.25, 0.25); await sleep(900); }
      if (!named('特效')) { await tapCell(0, 0.25, 0.25); await sleep(900); }
      const ef = named('特效'); if (!ef) return { ok: false, detail: `找不到「特效」；${lines.join('；')}` };
      click(ef); await sleep(1200);
      const cards = [...document.querySelectorAll('[data-fx-card]')].filter(c => (c as HTMLElement).getBoundingClientRect().height > 0).slice(0, 8) as HTMLElement[];
      if (rapid) {
        /* 12/7 實機清單「創意拼圖連按柔光閃退」：使用者是快速連按，不是一個一個等。柔光 ↔ 原始 每 0.15 秒切一次（20 下），
           再前 8 個特效每 0.3 秒換一個（兩輪）；每一段後記可用記憶體，閃退時最後的足跡會停在哪一下 */
        const soft = cards.find(c => c.getAttribute('data-fx-card') === 'softLight'), none = () => document.querySelector('[data-fx-card=""]') as HTMLElement | null;
        /* 12/8 使用者回報：連按柔光時照片四周黑邊閃白（WebView 每切一次不透明會先畫一格白底）。量連按期間切了幾次（舊版沒有這個數字就略過） */
        const flips = async () => { try { const t = await nativePlugin<{ timing(): Promise<any> }>('NativeCollageLayer').then(a => a.timing()); return typeof t?.opaqueFlips === 'number' ? t.opaqueFlips as number : null; } catch { return null; } };
        const flip0 = await flips();
        if (soft) for (let i = 0; i < 20; i++) { crumb(`快速連按：柔光 ↔ 原始 第 ${i + 1} 下`); click(i % 2 ? none() ?? soft : soft); await sleep(150); }
        await sleep(2500); lines.push(`柔光 ↔ 原始 20 下（每 0.15 秒）${soft ? '' : '（找不到柔光，略過）'}：可用 ${await memMB()}MB`);
        for (let round = 0; round < 2; round++) for (const c of cards) { crumb(`快速連按：第 ${round + 1} 輪 ${c.getAttribute('data-fx-card') || '原圖'}`); click(c); await sleep(300); }
        await sleep(3000); lines.push(`前 8 個特效每 0.3 秒換一個（兩輪）：可用 ${await memMB()}MB`);
        const flip1 = await flips(), flipN = flip0 != null && flip1 != null ? flip1 - flip0 : null;
        /* 連按期間原生層可能開關很多次，但 WebView 透明度只在停手 1.5 秒後才切回 */
        const flipOk = flipN == null || flipN <= 4;   // 兩段之間各停 2.5～3 秒，停手時切回再打開算正常（舊版每按一下就切兩次，40 下以上）
        lines.push(flipN == null ? '（WebView 透明切換次數：舊版沒有）' : `${flipOk ? '✓' : '✗'} 連按期間 WebView 透明切換 ${flipN} 次（門檻 4，多了黑邊會閃白）`);
        /* 12/7 連按排隊（GridLayoutTool fxCoolUntil）：中間按的可以略過，但最後停下的那一顆一定要套上 */
        const last = cards[cards.length - 1], lastOn = last?.getAttribute('aria-pressed') === 'true';
        lines.push(`最後一顆（${last?.getAttribute('data-fx-card') || '原圖'}）${lastOn ? '有套上' : '沒套上 ✗'}`);
        lines.push(`${glContextStats()}；開最多環境的：${glContextSites()}`);
        const glOk = !/GL 1[6-9]|GL [2-9]\d/.test(glContextStats()); if (!glOk) lines.push('WebGL 環境頂到上限 ✗');
        lines.push('完成指定照片的濾鏡與調節操作 ' + prepared + '/4');
        return { ok: prepared === 4 && !!soft && !!none && cards.length >= 8 && lastOn && glOk && flipOk, detail: `沒有閃退；${lines.join('；')}` };
      }
      if (saveCont) {
        /* 12/7 使用者回報：存檔成功後按「繼續編輯」畫面局部白屏。存檔前、回來後各截一次拼圖畫面比對（要一樣）。
           第 1 張套柔光、其他套濾鏡＋調節，存檔中特效環境可能被回收（photoFx trimIdlePipes），回來不能變白 */
        const soft = cards.find(c => c.getAttribute('data-fx-card') === 'softLight'); if (soft) { click(soft); await sleep(2500); }
        const tab = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (tab) { click(tab); await sleep(2000); }
        const stage = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!stage) return { ok: false, detail: '找不到畫面' };
        const name = 'saveContinue';
        const g1 = await heldGrab(`${name}-held`, stage, true);
        const save = findButton(/^儲存$/); if (save) click(save);
        const item = await waitFor(() => findButton(/儲存圖片/), 5000, '儲存圖片').catch(() => null); if (item) click(item);
        const saved = await waitFor(() => findButton(/拼下一張/), 180000, '拼圖存檔完成').then(() => true, () => false);
        lines.push(`存檔${saved ? '完成' : '沒完成 ✗'}，${glContextStats()}`);
        await sleep(4000);
        const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(3500); }
        const stage2 = document.querySelector('[data-creative-stage]') as HTMLElement | null;
        const g2 = !!stage2 && await heldGrab(`${name}-settled`, stage2, true);
        const same = g1 && g2 ? await heldDiff('存檔前 vs 繼續編輯後', name, lines) : (lines.push('截圖失敗 ✗'), false);
        return { ok: saved && !!cont && same, detail: `${lines.join('；')}` };
      }
      for (const c of cards) { crumb(`連按特效：按 ${c.getAttribute('data-fx-card') || '原圖'}`); click(c); await sleep(1800); lines.push(`${c.getAttribute('data-fx-card') || '原圖'}：可用 ${await memMB()}MB`); }
      lines.push(`${glContextStats()}；開最多環境的：${glContextSites()}`);
      return { ok: cards.length >= 6, detail: `沒有閃退；${lines.join('；')}` };
    } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${lines.join('；')}` }; }
    finally { await backHome(); await sleep(800); crumb(`離開拼圖後 ${glContextStats()}`); }
  };

  /* ── 真實素材（Mac 測試腳本從「桌面／ABAI測試素材」複製到 App 的 Documents/qa-assets）──
     用 App 平常匯入的方式交給工具：照片／RAW 讀成檔案並記住原生路徑（RAW 引擎、原生存檔都靠它），影片只交路徑（不整段讀進網頁） */
  let assetList: { name: string; path: string; size: number }[] | null = null;
  const assets = async () => { if (!assetList) { try { assetList = (qa?.assets ? (await qa.assets()).items : []) || []; } catch { assetList = []; } } return assetList; };
  const RAW_RE = /\.(dng|cr2|cr3|nef|arw|orf|rw2|raf|srw)$/i, VIDEO_RE = /\.(mov|mp4|m4v)$/i, PHOTO_RE = /\.(jpe?g|heic|heif|png)$/i;
  const asFile = async (a: { name: string; path: string }) => {
    if (VIDEO_RE.test(a.name)) return nativeVideoFile({ path: a.path, name: a.name, type: /\.mov$/i.test(a.name) ? 'video/quicktime' : 'video/mp4' });
    /* RAW 跟 App 相簿導入一樣給空殼（nativeGallery.exportAssets）：不整檔讀進網頁，沖洗照原生路徑 */
    if (RAW_RE.test(a.name)) { const f = new File([], a.name, { type: 'image/x-adobe-dng', lastModified: Date.now() }); rememberNativeFile(f, a.path); return f; }
    const blob = await (await fetch(fileSrc(a.path))).blob();
    const f = new File([blob], a.name, { type: blob.type || (RAW_RE.test(a.name) ? 'image/x-adobe-dng' : 'image/jpeg'), lastModified: Date.now() });
    rememberNativeFile(f, a.path); return f;
  };
  /* BAD-* 是故意放的壞檔，只給 badDngMixed 用；一般的真實素材測試不能挑到 */
  const usable = (re: RegExp) => (a: { name: string }) => re.test(a.name) && !/^BAD-/i.test(a.name);
  const real = async (re: RegExp, n: number) => { const list = (await assets()).filter(usable(re)).slice(0, n); const out: File[] = []; for (const a of list) out.push(await asFile(a)); return out; };
  const needAssets = (re: RegExp, what: string, run: () => Promise<StepOut>) => async (): Promise<StepOut> => {
    const has = (await assets()).some(usable(re));
    if (!has) return { ok: true, skipped: true, detail: `沒有放真實的${what}（桌面「ABAI測試素材」資料夾），這項略過` };
    return run();
  };
  /** 存出來的是影片（或圖片）：等成品頁，影片要能播、有畫面 */
  const saveAndCheckMedia = async (preferVideo: boolean): Promise<{ ok: boolean; detail: string }> => {
    click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕')); await sleep(1000);
    const vb = preferVideo ? await waitFor(() => findButton(/儲存影片/), 4000, '儲存影片').catch(() => null) : null; if (vb) click(vb);
    else { const ib = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (ib) click(ib); }
    await waitFor(() => document.querySelector('[data-export-screen]'), 600000, '存檔完成'); await sleep(1500);
    const v = document.querySelector('[data-export-screen] video') as HTMLVideoElement | null;
    if (v) {
      const ready = await waitFor(() => v.readyState >= 2, 30000, '影片可以播').then(() => true, () => false);
      if (!ready) return { ok: false, detail: '影片成品放不出來' };
      const c = document.createElement('canvas'); c.width = 16; c.height = 16; const g = c.getContext('2d')!; g.drawImage(v, 0, 0, 16, 16);
      const d = g.getImageData(0, 0, 16, 16).data; let l = 0; for (let i = 0; i < d.length; i += 4) l += d[i] + d[i + 1] + d[i + 2]; l = Math.round(l / 256 / 3);
      return { ok: v.duration > 0.5 && l > 3 && l < 252, detail: `影片 ${v.videoWidth}×${v.videoHeight}、${v.duration.toFixed(1)} 秒、亮度 ${l}` };
    }
    const imgs = await resultImages();
    const bad = imgs.filter(x => x.lum < 0 || x.lum < 3 || x.lum > 252);
    return { ok: imgs.length > 0 && !bad.length, detail: `成品 ${imgs.map(x => `${x.w}×${x.h}${x.lum < 0 ? '（讀不到像素）' : `（亮度 ${x.lum}）`}`).join('、') || '沒有'}` };
  };
  const realMedia = (enter: RegExp, files: () => Promise<File[]>, preferVideo: boolean) => async (): Promise<StepOut> => {
    const f = await files(); (window as any).__abaiQAFiles = () => f;
    /* 這段時間 App 開過的每一支 <video> 都記下來：離開後還掛著檔案的＝沒關，會拖慢下一個有影片的工具 */
    const leftVideos = watchVideos();
    const out = await (async (): Promise<StepOut> => { try {
      click(await waitFor(() => findButton(enter), 20000, '工具入口')); await settle(); await sleep(1500);
      const r = await saveAndCheckMedia(preferVideo);
      return { ok: r.ok, detail: `素材：${f.map(x => x.name).join('、')}；${r.detail}` };
    } finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); } await backHome(); await sleep(1500); } })().catch(e => { leftVideos(); throw e; });
    await quiet(true); const left = leftVideos(), idle = await idleFrames(); await quiet(false); note(`${left.text}；離開後主頁${idle}`); return { ok: out.ok && !left.n, detail: `${out.detail}；${left.n ? '✗' : '✓'} ${left.text}；離開後主頁${idle}` };
  };

  /* 修圖單一光學特效（朦朧／漏光／噪點）改走原生分塊存檔：同一張照片先照平常存（原生），
     再強制走網頁存一次，兩張成品縮到同一大小逐點比。噪點是隨機圖樣、逐點不會一樣：
     改比「縮小後的平均顏色」和「顆粒強度」（每點減去周圍 3×3 平均的大小） */
  /* raw：12/12 RAW 也原生做銳化／陰影亮部／顆粒／遮色片 —— 用手機上的真實 RAW、只跑 RAW 那幾項 */
  /* part：12/12 實機連開編輯器十幾次網頁程序會被系統收（記憶體上限），修圖那組拆成兩段（1＝前半、2＝後半）各自一項 */
  const opticNative = async (raw = false, part = 0): Promise<StepOut> => {
    const parts: string[] = []; let ok = true;
    /* 讀成品頁的大圖。直接畫 <img> 在 iPhone 上對原生寫出的檔案可能畫出空白（解碼還沒好），
       所以先用網址重新讀檔、解碼成點陣圖再畫；不行才退回畫 <img>。讀不到時把原因寫進 why */
    let why = '';
    const grab = async (crop = false) => {
      const all = () => [...document.querySelectorAll('[data-export-screen] img')] as HTMLImageElement[];
      const pick = () => all().filter(x => x.complete && x.naturalWidth > 1).sort((a, b) => b.naturalWidth - a.naturalWidth)[0];
      let im = pick();
      for (let k = 0; k < 40 && !im; k++) { await sleep(150); im = pick(); }
      if (!im) { why = `成品頁沒有載入完成的圖（${all().length} 張 img：${all().map(x => `${x.naturalWidth}×${x.naturalHeight}${x.complete ? '' : ' 載入中'} ${(x.currentSrc || x.src).slice(0, 40)}`).join('、')}）`; return null; }
      /* crop：取正中間 640×480 原尺寸（不縮小），看得到銳化這類細節 */
      const W = 640, H = crop ? 480 : Math.round(640 * im.naturalHeight / Math.max(1, im.naturalWidth));
      const read = (src: CanvasImageSource) => {
        const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true })!;
        g.imageSmoothingQuality = 'high';
        if (crop) { const sw = (src as any).width || im.naturalWidth, sh = (src as any).height || im.naturalHeight; g.drawImage(src, Math.floor((sw - W) / 2), Math.floor((sh - H) / 2), W, H, 0, 0, W, H); } else g.drawImage(src, 0, 0, W, H);
        const d = g.getImageData(0, 0, W, H).data; c.width = c.height = 1;
        let lit = 0; for (let i = 0; i < d.length; i += 4 * 97) if (d[i + 3] > 0 && d[i] + d[i + 1] + d[i + 2] > 6) lit++;
        return lit > 4 ? d : null;
      };
      let d: Uint8ClampedArray | null = null, how = '';
      try {
        const blob = await (await fetch(im.currentSrc || im.src)).blob();
        /* 12/12 晚：只要 640 寬就好，解碼時直接縮（以前整張成品再解一份 48MB，剛好壓在存檔後記憶體最高的時候，修圖後半三次都在這裡被系統收掉） */
        const bmp = crop ? await createImageBitmap(blob) : await createImageBitmap(blob, { resizeWidth: W, resizeHeight: H, resizeQuality: 'high' } as ImageBitmapOptions).catch(() => createImageBitmap(blob)); try { d = read(bmp); } finally { bmp.close(); }
        if (!d) how = `重新讀檔畫出來是空白（${blob.type || '不明格式'} ${Math.round(blob.size / 1024)}KB）`;
      } catch (e: any) { how = `重新讀檔失敗：${String(e?.message ?? e).slice(0, 60)}`; }
      if (!d) { await im.decode().catch(() => {}); d = read(im); if (!d) why = `${how}；直接畫 img 也空白（${im.naturalWidth}×${im.naturalHeight} ${(im.currentSrc || im.src).slice(0, 40)}）`; }
      return d ? { d, W, H } : null;
    };
    const memSeq: number[] = [];
    /* 12/13 逐點診斷用：陰影 1 那一項的成品／畫面（640 寬），和某一點 9×9 平均的編碼亮度（0…255） */
    const lumAt = (d: Uint8ClampedArray, H: number, x: number, y: number) => { let s = 0, n = 0;
      for (let yy = Math.max(0, y - 4); yy <= Math.min(H - 1, y + 4); yy++) for (let xx = Math.max(0, x - 4); xx <= Math.min(639, x + 4); xx++) { const i = (yy * 640 + xx) * 4; s += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; n++; }
      return s / Math.max(1, n); };
    const save = async (web: boolean, crop = false) => {
      (window as any).__abaiForceWebSave = web;
      (window as any).__abaiLastSaveRoutes = null; const t0 = performance.now();
      click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕'));
      const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
      await waitFor(() => findButton(/修下一張/), 300000, '存檔完成'); await sleep(1500);
      const sec = (performance.now() - t0) / 1000, routes = ((window as any).__abaiLastSaveRoutes || []) as string[], native = routes.some(x => x === 'native-tiled-effects' || x === 'native-color' || x === 'raw-native');
      /* 12/13：連三次在「存完 → 成品頁 → 讀成品 → 繼續編輯」這幾秒被系統收掉，以前這段沒有任何紀錄。每一步記下當下記憶體（閃退也留得住） */
      const step = (s: string) => void import('./stability').then(m => m.stabilityCrumb(`QA 存檔後：${s}（JS 大塊 ${heapTraceMB()}MB、照片 ${heapImgMB()}MB、畫布 ${canvasMB()}MB、GPU ${gpuTraceMB()}MB）`, true)).catch(() => {});
      step('成品頁出現');
      const r = await grab(crop); step('讀完成品'); const cont = findButton(/繼續編輯/); if (cont) { click(cont); step('按了繼續編輯'); await sleep(1200); step('回到修圖 1.2 秒'); }
      /* 12/12 連存 13 次 12MP 後網頁程序被收掉：每次存完記下 JS 大塊／畫布／GPU（寫進穩定性紀錄，閃退也留得住），看是累積還是某個特效特別吃 */
      void import('./stability').then(m => m.stabilityLog(`存檔後記憶體（${web ? '網頁' : '原生'}）：JS 大塊 ${heapTraceMB()}MB（照片 ${heapImgMB()}MB）、畫布 ${canvasMB()}MB、GPU ${gpuTraceMB()}MB｜變多：${heapGrowthTop() || "無"}`)).catch(() => {});
      memSeq.push(heapTraceMB());
      return { r, sec, native, route: routes.join('+') || '不明' };
    };
    const box = (d: Uint8ClampedArray, W: number, H: number, k: number) => { const w = Math.floor(W / k), h = Math.floor(H / k), o = new Float64Array(w * h * 3);
      for (let y = 0; y < h * k; y++) for (let x = 0; x < w * k; x++) { const i = (y * W + x) * 4, j = (Math.floor(y / k) * w + Math.floor(x / k)) * 3; o[j] += d[i]; o[j + 1] += d[i + 1]; o[j + 2] += d[i + 2]; }
      for (let i = 0; i < o.length; i++) o[i] /= k * k; return o; };
    const grain = (d: Uint8ClampedArray, W: number, H: number) => { let s = 0, n = 0;
      for (let y = 1; y < H - 1; y += 2) for (let x = 1; x < W - 1; x += 2) for (let c = 0; c < 3; c++) { let m = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) m += d[((y + dy) * W + x + dx) * 4 + c]; s += Math.abs(d[(y * W + x) * 4 + c] - m / 9); n++; }
      return s / Math.max(1, n); };
    /* 原生光學存檔平常是關的（實機成品全黑，查清楚前使用者一律走網頁）；這一項強制打開，
       讓每次實機測試都真的跑一次原生、穩定性紀錄留下「原生光學診斷」那幾行 */
    (window as any).__abaiForceNativeOptic = true;
    try {
      /* 12/8 深夜：加柔光、光暈（原生分塊存檔新收的兩種；比對通過才會預設打開） */
      /* 12/11：原生分條存檔不再只收四種特殊特效 → 加掃描切片、螢幕、亮角、珍珠光澤（都能分條），一樣跟網頁成品比 */
      /* 12/12 銳化改原生算（ABAIImageCore.sharpen）：同一張照片銳化 60 原生存一次、強制網頁存一次比（取捨：細節在 P3 編碼值上算、網頁在 sRGB 8 位元，差一點點）。
         平均差 ≤1.5、最大 ≤24 算過；也驗走原生（native-color），沒走就是能力判斷或原生回絕 */
      /* 12/12 使用者：「不一定要拿網頁畫法當標準答案」。標準改成「成品跟編輯畫面看到的一樣」＋專業檢查，
         不再強制做網頁整張存檔（那條連做 5～7 次網頁程序會被系統收掉）。
         比法：編輯畫面（預覽畫布）和原生成品都縮到 640 寬：平均差 ≤3、亮度平均差 ≤2（細紋理類先再縮 8 倍比顏色）；
         專業檢查：成品被截成全黑／全白的比例不能比畫面多 0.5% 以上（不能爆掉、不能死黑）；細紋理類成品的細紋理不能比畫面弱一半以上 */
      /* 眼睛看到的：原生截整個視窗（含柔光等疊在上面的 WebGL 層、原生預覽層），範圍是預覽畫布在螢幕上的框；再放大到 640 寬跟成品比。
         （只讀預覽畫布會漏掉疊在上面那層：12/12 柔光因此看起來差 12 階，其實是讀錯層） */
      const shot = async (): Promise<{ d: Uint8ClampedArray; W: number; H: number } | null> => {
        const c = (window as any).__abaiQaPreview?.() as HTMLCanvasElement | null; if (!c) return null;
        if (heldApi === undefined) heldApi = await nativePlugin<HeldApi>('ABAIQA').catch(() => null);
        const r = c.getBoundingClientRect(); if (!heldApi?.screenGrab || r.width < 8) return null;
        let g: any; try { g = await (heldApi.screenGrab as any)({ key: 'opticPv', x: r.left, y: r.top, w: r.width, h: r.height, stable: true, pixels: true }); } catch { return null; }
        if (!g?.px || !g.w) return null;
        const bin = atob(g.px), raw = new Uint8ClampedArray(bin.length); for (let i = 0; i < bin.length; i++) raw[i] = bin.charCodeAt(i);
        const src = document.createElement('canvas'); src.width = g.w; src.height = g.h; src.getContext('2d')!.putImageData(new ImageData(raw, g.w, g.h), 0, 0);
        const W = 640, H = Math.round(640 * g.h / g.w), o = document.createElement('canvas'); o.width = W; o.height = H;
        const x = o.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data; o.width = o.height = src.width = src.height = 0;
        return { d, W, H };
      };
      const clip = (d: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < d.length; i += 4) { const mx = Math.max(d[i], d[i + 1], d[i + 2]); if (mx >= 254 || mx <= 1) n++; } return n / (d.length / 4); };
      const luma = (d: Uint8ClampedArray) => { let s = 0; for (let i = 0; i < d.length; i += 4) s += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2]; return s / (d.length / 4); };
      type Case = [label: string, set: Record<string, any> | string, texture: boolean, extra?: Record<string, any>];
      const cases: Case[] = [['銳化 60', { sharpen: 60 }, false], ['陰影 +60／亮部 −40', { shadows: 60, highlights: -40 }, false], ['陰影 +60', { shadows: 60 }, false], ['亮部 −40', { highlights: -40 }, false], ['顆粒 60', { grain: 60 }, true],
        ['朦朧', '朦朧', false], ['漏光', '漏光', false], ['噪點', '噪點', true], ['柔光', '柔光(?!ll)', false], ['光暈', '光暈', false],
        ['掃描切片', '^掃描切片$', true], ['螢幕', '^螢幕$', false], ['亮角', '^亮角$', false], ['珍珠光澤', '^珍珠光澤$', false],
        /* 12/12：光學效果疊銳化／陰影亮部／顆粒也走原生 */
        ['柔光＋銳化', '柔光(?!ll)', false, { sharpen: 50 }],   /* 12/12 深夜：柔光＋銳化＋陰影亮部原生暗 8.8 → 退回網頁存，修好再加回 */
        /* 12/13 診斷：柔光＋陰影／亮部強制走原生，分暗／中／亮三段看是哪一段差（查原生暗 8.8） */
        /* 結果（12/13 實機）：陰影 +60 成品−畫面 −5.6（上半 −7.5／下半 −3.5）、亮部 −40 也 −5.6；加光像素方向正確（原圖上/下 103.6/114.0 → 加光後 109.5/130.6）；
           局部改用 sRGB 編碼值判斷後數字完全不變。原因未明，暫時拿掉這兩項（使用者照舊走網頁存，成品正確），要再查時加回：
           12/13 晚：底圖改用原圖（畫面那條的做法）實測更暗 −9.6（成品 107.3），所以不是底圖選錯；已退回。 */
        /* 12/13 診斷：陰影只開 1（局部幾乎不動）→ 原生還暗 8 就是「走局部那條」本身的問題，不是增益 */
        /* 12/14：柔光＋陰影亮部定案照網頁存（成品正確）。以下三項診斷先關掉，要再查時取消註解：
           實機結果：原生倍數≈g²、不套局部時＝1.00；Mac 上單獨跑核心倍數正確 → 多乘的那次在後段 */
        // ['柔光＋陰影 1（診斷）', '柔光(?!ll)', false, { shadows: 1, __abaiQaGlowSH: true }],
        // ['柔光＋陰影 60（逐點）', '柔光(?!ll)', false, { shadows: 60, __abaiQaGlowSH: true, __abaiQaProbe: true }],
        // ['柔光＋陰影 60（原生不套局部）','柔光(?!ll)', false, { shadows: 60, __abaiQaGlowSH: true, __abaiQaProbe: true, __abaiQaLocalOff: true }],
        /* 12/12：網頁柔光／光暈在原圖上先算、再調色；原生以前順序相反，有調色就對不上 → glowFirst */
        ['柔光＋調色', '柔光(?!ll)', false, { contrast: 40, exposure: 20, temp: 30 }], ['光暈＋調色', '光暈', false, { contrast: 40, exposure: 20, temp: 30 }], ['漏光＋顆粒', '漏光', true, { grain: 50 }], ['彩噪 II 60', { colorNoise2: 60 }, true],
        /* 12/12：遮色片（局部調整）原生：放射狀、提亮＋暖 */
        ['遮色片 放射狀', { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }, false],
        /* 12/12：批量裡沒打開的照片，放射狀／線性遮色片也走原生（範圍圖照成品比例畫）：用測試開關把這張當成「別張」存 */
        ['遮色片 放射狀（當批量別張）', { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }, false, { __abaiQaNotCurrent: true }],
        /* 12/12：相機日期＋特效改走原生（原生在特效算完後才把字加到右下角）：要走原生、右下角要真的有字（比畫面亮）、其他地方跟畫面一樣 */
        ['漏光＋日期', '漏光', false, { __abaiQADate: "'26 12 12" }],
        /* 12/12：特效＋遮色片、柔光＋遮色片也走原生（遮色片在特效前、柔光後，跟網頁同順序） */
        ['螢幕＋遮色片', '^螢幕$', false, { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }],
        ['柔光＋遮色片', '柔光(?!ll)', false, { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }],
        /* 12/14 新：朦朧／漏光／噪點＋遮色片走原生（遮色片在光學之後混，masksAfterOptics）。對螢幕畫面比，沒過就退回網頁 */
        ['朦朧＋遮色片', '朦朧', false, { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }],
        ['漏光＋遮色片', '漏光', false, { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }],
        ['噪點＋遮色片', '噪點', true, { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }],
        /* 12/14 新：多種光學效果一起（噪點→模糊→漏光→暗角一層疊一層）原生分塊，開關 abaiNativeMultiOptic 預設關，這裡強制打開比對；過了才預設打開 */
        ['漏光＋噪點（多種）', '漏光', true, { colorNoise: 50, __abaiForceNativeMultiOptic: true }],
        ['朦朧＋暗角（多種）', '朦朧', false, { vignette: 50, __abaiForceNativeMultiOptic: true }],
        ['暗角', { vignette: 60 }, false, { __abaiForceNativeMultiOptic: true }],
        /* 12/12：兩種特效一起、光學＋特效、柔光＋特效也走原生（順序：柔光先算 → 調色 → 光學 → 特效） */
        /* 12/12：發光類特效（網頁在原圖上先算）原生也先算：加調色才看得出順序對不對 */
        ['霓虹＋調色', { fxY2k: 60, contrast: 40, exposure: 20, temp: 30 }, false], ['變形光斑＋調色', { fxAnamorphic: 60, contrast: 40, exposure: 20, temp: 30 }, false],
        ['螢幕＋亮角', '^螢幕$', false, { fxMist: 60 }], ['漏光＋螢幕', '漏光', false, { fxCrt: 60 }], ['柔光＋螢幕', '柔光(?!ll)', false, { fxCrt: 60 }]];
      /* 12/12：RAW＋陰影亮部原生亮 7.9（三次實機都一樣）→ 退回網頁存，這裡先不驗（修好再加回） */
      const rawCases: Case[] = [['RAW＋銳化＋顆粒', { sharpen: 50, grain: 40 }, false],
        ['RAW＋遮色片 放射狀', { maskType: 'radial', maskCx: 0.5, maskCy: 0.5, maskRx: 0.3, maskRy: 0.3, maskFeather: 60, maskCreated: true, maskExposure: 40, maskTemp: 30 }, false],
        /* 12/12：RAW＋單一效果改走原生分塊（沖洗→柔光先算→調色→效果→日期） */
        ['RAW＋漏光＋日期', '漏光', false, { __abaiQADate: "'26 12 12" }],
        /* 12/13 診斷：RAW＋陰影亮部強制原生（局部明暗改用真正的 sRGB 編碼值判斷後，看還亮不亮） */
        /* 12/13 實機：RAW＋陰影／亮部強制原生 → 成品比畫面亮 11.1（暗 +8.7／中 +13.5／亮 +9.4，各段都亮）。原因未明，暫時拿掉：
           ['RAW＋陰影／亮部（診斷）', { shadows: 60, highlights: -40 }, false, { __abaiQaGlowSH: true }] */
      ];   // 12/12 晚：RAW＋柔光＋調色原生暗 13 → 退回網頁存，修好再加回
      const half = Math.ceil(cases.length / 2), list = raw ? rawCases : part === 1 ? cases.slice(0, half) : part === 2 ? cases.slice(half) : cases;
      for (const [label, how, texture, extra] of list) {
        const f = raw ? await real(RAW_RE, 1) : await photos(1); (window as any).__abaiQAFiles = () => f;
        click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '工具入口')); await settle(); await sleep(1500);
        if (typeof how === 'string') {
          const et = document.querySelector('button[data-edit-tab="effects"]') as HTMLElement | null; if (!et) throw new Error('找不到特效分頁'); click(et); await sleep(1200);
          const b = buttons().find(x => new RegExp(how).test(x.textContent || '') && visible(x)); if (!b) throw new Error(`找不到特效「${label}」`); click(b);
        } else { const set = (window as any).__abaiQaSetParam; if (!set) throw new Error('沒有 __abaiQaSetParam'); for (const [k, v] of Object.entries(how)) set(k, v); }
        if (extra) { await sleep(1500); const set = (window as any).__abaiQaSetParam; if (!set) throw new Error('沒有 __abaiQaSetParam'); for (const [k, v] of Object.entries(extra)) { if (k.startsWith('__')) (window as any)[k] = v; else set(k, v); } }
        await sleep(3500);
        const pv = await shot();
        /* 逐點：取點（8×6 格，每格中心 9×9 平均的編碼亮度），存檔前先用網頁公式算那一點的底圖亮度和增益 */
        const isProbe = !!(extra && (extra as any).__abaiQaProbe && probeRef && pv);
        const probePts = isProbe ? (() => { const r = probeRef!, out: { x: number; y: number; Y: number }[] = [];
          for (let gy = 0; gy < 6; gy++) for (let gx = 0; gx < 8; gx++) { const x = Math.round((gx + .5) * 640 / 8), y = Math.round((gy + .5) * r.H / 6); out.push({ x, y, Y: lumAt(r.pv, r.H, x, y) / 255 }); }
          return out; })() : [];
        const probeK = isProbe ? probePts.map(q => (window as any).__abaiQaLocalK?.((q.x + .5) / 640, (q.y + .5) / probeRef!.H, q.Y)) : [];
        why = ''; const a = await save(false); for (const k of Object.keys(extra || {})) if (k.startsWith('__')) delete (window as any)[k];
        if (!pv || !a.r || a.r.W !== pv.W || Math.abs(a.r.H - pv.H) > 1) { ok = false; parts.push(`✗ ${label}：${pv ? '' : '讀不到編輯畫面；'}${a.r ? `成品 ${a.r.W}×${a.r.H}／畫面 ${pv?.W}×${pv?.H}` : `讀不到成品${why ? `（${why}）` : ''}`}；路線 ${a.route}`); await backHome(); await sleep(800); continue; }
        /* 彩噪 II 的雜訊顆粒大（工作圖一格＝原圖 5 像素以上），兩邊隨機圖樣不同，8 倍平均抵銷不掉 → 用 32 倍比整體 */
        const H = Math.min(a.r.H, pv.H), k = typeof how !== 'string' && how.colorNoise2 ? 32 : 8, A = box(a.r.d, 640, H, k), B = box(pv.d, 640, H, k);
        let s2 = 0, m2 = 0; for (let i = 0; i < A.length; i++) { const dd = Math.abs(A[i] - B[i]); s2 += dd; if (dd > m2) m2 = dd; }
        const mean = s2 / A.length, dl = luma(a.r.d) - luma(pv.d), dc = clip(a.r.d) - clip(pv.d);
        const ga = grain(a.r.d, 640, H), gp = grain(pv.d, 640, H), texOk = true;   // 截圖長邊只有 360，細紋理比不了：只記下來
        /* 12/13：亮角本來就把四角濾色到純白（255），截斷比例只看邊界那一兩個像素，兩次實測 0.46%／0.73% 來回跳；
           平均差、亮度都遠在標準內。亮角那兩組截斷標準放到 1% */
        const g = a.native && mean <= 3 && Math.abs(dl) <= 2 && dc <= (/亮角/.test(label) ? .01 : .005) && texOk; if (!g) ok = false;
        parts.push(`${g ? '✓' : '✗'} ${label}：${a.native ? '原生' : `沒走原生（${a.route}）`} ${a.sec.toFixed(1)} 秒；對螢幕畫面（縮小 ${k} 倍）平均差 ${mean.toFixed(2)}、最大 ${m2.toFixed(0)}、亮度 ${dl >= 0 ? '+' : ''}${dl.toFixed(1)}、截斷 ${dc >= 0 ? '+' : ''}${(dc * 100).toFixed(2)}%${texture ? `；細紋理 成品 ${ga.toFixed(2)}／畫面 ${gp.toFixed(2)}` : ''}`);
        /* 診斷（12/12）：陰影亮部時，同一張預覽用 CPU（跟存檔同一支）重算、跟預覽畫布（GPU）、成品三者的平均亮度 */
        const shx = { ...(typeof how !== 'string' ? how : {}), ...(extra || {}) };
        if ('shadows' in shx || 'highlights' in shx) {
          const lumOf = (c: HTMLCanvasElement | null) => { if (!c || !c.width) return NaN; const o = document.createElement('canvas'); o.width = 320; o.height = Math.round(320 * c.height / c.width); const x = o.getContext('2d', { willReadFrequently: true })!; x.drawImage(c, 0, 0, o.width, o.height); const v = luma(x.getImageData(0, 0, o.width, o.height).data); o.width = o.height = 0; return v; };
          { const band = (lo: number, hi: number) => { let sa = 0, sb = 0, n = 0; for (let i = 0; i < pv.d.length && i < a.r!.d.length; i += 4) { const y = .2126 * pv.d[i] + .7152 * pv.d[i + 1] + .0722 * pv.d[i + 2]; if (y < lo || y >= hi) continue; sb += y; sa += .2126 * a.r!.d[i] + .7152 * a.r!.d[i + 1] + .0722 * a.r!.d[i + 2]; n++; } return n ? `${(sa / n - sb / n) >= 0 ? '+' : ''}${(sa / n - sb / n).toFixed(1)}（${Math.round(n * 400 / pv.d.length)}%）` : '無'; };
            { const hd = (top: boolean) => { let s = 0, n = 0; const H2 = Math.min(a.r!.H, pv.H), y0 = top ? 0 : H2 >> 1, y1 = top ? H2 >> 1 : H2; for (let y = y0; y < y1; y++) for (let x = 0; x < 640; x++) { const i = (y * 640 + x) * 4; s += (a.r!.d[i] + a.r!.d[i + 1] + a.r!.d[i + 2] - pv.d[i] - pv.d[i + 1] - pv.d[i + 2]) / 3; n++; } return (s / Math.max(1, n)).toFixed(1); };
              parts[parts.length - 1] += `；成品−畫面 上半 ${hd(true)}／下半 ${hd(false)}`; }
            parts[parts.length - 1] += `；方向：${(window as any).__abaiQaGlowFlip?.() || '-'}`;
            parts[parts.length - 1] += `；分段（成品−畫面）暗 ${band(0, 70)}／中 ${band(70, 170)}／亮 ${band(170, 256)}`; }
          parts[parts.length - 1] += `；亮度 CPU 重算 ${lumOf((window as any).__abaiQaCpuPreview?.()).toFixed(1)}／預覽畫布 ${lumOf((window as any).__abaiQaPreview?.()).toFixed(1)}／螢幕 ${luma(pv.d).toFixed(1)}／成品 ${luma(a.r.d).toFixed(1)}`;
        }
        if (extra && '__abaiQADate' in extra) {   // 右下角（字的位置）：成品要明顯比畫面亮（字是光加上去的）
          const { dateMarks } = await import('./nativeQAVideoGrab'), m = dateMarks(a.r.d, pv.d, 640, H), gd = m.right >= 10 && m.right >= 3 * (m.left + 1); if (!gd) ok = false;
          parts[parts.length - 1] += `；${gd ? '✓' : '✗'} 右下角日期：找到筆畫 ${m.right} 塊（要 ≥10，而且是左下角 ${m.left} 塊的 3 倍以上）`;
        }
        if (label.startsWith('柔光＋陰影 1') && pv && a.r) probeRef = { nat: a.r.d, pv: pv.d, H: Math.min(a.r.H, pv.H) };
        if (isProbe && pv && a.r) {
          const lin = (c: number) => c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4);
          const rows = probePts.map((q, i) => { const r = probeRef!;
            const kn = lin(lumAt(a.r!.d, r.H, q.x, q.y) / 255) / Math.max(1e-4, lin(lumAt(r.nat, r.H, q.x, q.y) / 255));
            const kw = lin(lumAt(pv.d, r.H, q.x, q.y) / 255) / Math.max(1e-4, lin(q.Y));
            const k = probeK[i]; return { Y: q.Y, kn, kw, gs: k?.src?.g ?? NaN, bs: k?.src?.B ?? NaN, go: k?.orig?.g ?? NaN, bo: k?.orig?.B ?? NaN }; }).sort((x, y) => x.Y - y.Y);
          const pick = [0, 6, 12, 18, 24, 30, 36, 42, 47].map(i => rows[Math.min(rows.length - 1, i)]);
          parts[parts.length - 1] += `；逐點（亮度：原生倍數／畫面倍數／公式 原圖＋光底圖 g(B)／公式 原圖底圖 g(B)）${pick.map(r => `${r.Y.toFixed(2)}：${r.kn.toFixed(2)}／${r.kw.toFixed(2)}／${r.gs.toFixed(2)}(${r.bs.toFixed(2)})／${r.go.toFixed(2)}(${r.bo.toFixed(2)})`).join('、')}`;
        }
        void import('./stability').then(m => m.stabilityLog(`專業測試 ${parts[parts.length - 1]}`)).catch(() => {});
        await backHome(); await sleep(800);
      }
      /* 連存不能越存越多：12/12 每存一次多留 12～14MB，第 13 次被系統收掉。平均每次多超過 8MB 就算沒過（開頭幾次是快取暖機，正常連存 4～6MB；以前漏的時候是 13MB） */
      if (memSeq.length >= 4) { const per = (memSeq[memSeq.length - 1] - memSeq[0]) / (memSeq.length - 1); const g = per <= 8; if (!g) ok = false;
        parts.push(`${g ? '✓' : '✗'} 連存 ${memSeq.length} 次記憶體：${memSeq[0]}→${memSeq[memSeq.length - 1]}MB（平均每次 ${per >= 0 ? '+' : ''}${per.toFixed(1)}MB）`); }
      return { ok, detail: parts.join('；') };
    } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${parts.join('；')}` }; }
    finally { (window as any).__abaiForceWebSave = false; (window as any).__abaiForceNativeOptic = false; delete (window as any).__abaiQADate; delete (window as any).__abaiQaNotCurrent; const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); } await backHome(); }
  };

  /* ── 測試清單：每個功能、每種情況 ── */
  /* 存檔照片原生 vs 網頁；only＝只把某一組連存幾次（nativePhotoExport、exportGlowRepeat 共用） */
  const photoExportRun = async (only?: { label: string; times: number }): Promise<StepOut> => {
      const lines: string[] = []; let ok = true;
      const setFlag = (on: boolean) => { try { if (on) localStorage.setItem('abaiNativeCollage', '1'); else localStorage.setItem('abaiNativeCollage', '0'); } catch { /* 無痕 */ } };
      let fine: Uint8ClampedArray | null = null;
      /* 真的有手指碰到螢幕（這一項自己只用程式點，不會產生系統觸控）：照片可能被拖動，沒過時要看得出來 */
      const touched: string[] = []; const seeTouch = (e: PointerEvent) => { if (e.isTrusted && touched.length < 8) touched.push(`${Math.round(e.clientX)},${Math.round(e.clientY)}`); };
      window.addEventListener('pointerdown', seeTouch, true);
      const shot = async (keepAs?: string): Promise<Uint8ClampedArray | null> => {
        const screen = await waitFor(() => document.querySelector('[data-export-screen]'), 300000, '成品頁');
        const im = await waitFor(() => Array.from(screen.querySelectorAll('img')).find(i => (i as HTMLImageElement).naturalWidth >= 400) as HTMLImageElement | undefined, 30000, '成品圖');
        try { await im.decode(); } catch { /* 已經解好 */ }
        /* 12/7：創意拼圖存檔差在一小塊（原生是照片、網頁是別的東西），看不出是什麼：另存 512 像素的成品圖（CI 會把 qa-held 上傳） */
        if (keepAs) try {
          const k = Math.min(1, 512 / Math.max(im.naturalWidth, im.naturalHeight)), big = document.createElement('canvas');
          big.width = Math.round(im.naturalWidth * k); big.height = Math.round(im.naturalHeight * k);
          const bg = big.getContext('2d')!; bg.imageSmoothingQuality = 'high'; bg.drawImage(im, 0, 0, big.width, big.height);
          const { Filesystem, Directory } = await import('@capacitor/filesystem');
          await Filesystem.writeFile({ path: `qa-held/export-${keepAs}.png`, data: big.toDataURL('image/png').split(',')[1], directory: Directory.Documents, recursive: true });
          big.width = big.height = 1;
        } catch { /* 存不了就算了 */ }
        const c = document.createElement('canvas'); c.width = c.height = 24; const g = c.getContext('2d', { willReadFrequently: true })!;
        g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 24, 24);
        /* 12/28：差異偶爾出現一次：留一份 96 格灰階，沒過時才分得出是「整張移了一點」還是「顏色真的不同」 */
        const f = document.createElement('canvas'); f.width = f.height = 96; const fg = f.getContext('2d', { willReadFrequently: true })!;
        fg.imageSmoothingQuality = 'high'; fg.drawImage(im, 0, 0, 96, 96);
        try { fine = fg.getImageData(0, 0, 96, 96).data; return g.getImageData(0, 0, 24, 24).data; } catch { return null; }
      };
      /* 12/7：同一次進工具、兩種存法各存一次（創意拼圖每次進去預設圖案的洞會隨機重排，以前分兩次進去，兩張版面本來就不同 → 平均差 6） */
      const once = async (label: string, enter: (() => void | Promise<void>) | null, nativeOn: boolean, leave: boolean) => {
        setFlag(nativeOn); delete (window as any).__abaiNativePhotoExport; delete (window as any).__abaiNativePhotoExportWhy;
        try {
          if (enter) { await enter(); await settle(); await sleep(2500); } else await sleep(1200);
          const t0 = performance.now();
          click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕'));
          const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
          await waitFor(() => findButton(/拼下一張|拼下一組/), 300000, '存檔完成'); await sleep(1200);
          const px = await shot(label === '創意拼圖' ? (nativeOn ? 'creative-native' : 'creative-web') : undefined);
          return { px, sec: (performance.now() - t0) / 1000, how: ((window as any).__abaiNativePhotoExportWhy as string | undefined) ?? (window as any).__abaiNativePhotoExport as string | undefined };
        } finally {
          const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); }
          if (leave) { await backHome(); await sleep(1000); }
        }
      };
      try {
        const f = await photos(3, { w: 8064, h: 6048 }); (window as any).__abaiQAFiles = () => f;
        /* 12/9 實機：4800 萬像素每組都要網頁對照存一次，網頁那條很重、會被系統關 → 4800 萬像素只留「創意拼圖」「編輯裡的拼圖」兩組，其他組用 1200 萬像素 */
        let f12: File[] | null = null;
        const cases: [string, () => void | Promise<void>][] = [
          ['創意拼圖', () => click(findButton(TOOL_ENTRY.collage)!)],
          ['編輯裡的拼圖', () => pickInto('collage')(f)],
        ];
        /* 有整體設定（濾鏡＋調節）：原生把整體色表接在照片色表後面（只套照片，跟預覽一樣） */
        const withGlobal = async () => { pickInto('collage')(f12 ||= await photos(3, { w: 4032, h: 3024 })); await settle(); await sleep(2500);
          await (window as any).__abaiCollageSetPhotoFx?.(null, true, { exposure: 12, tint: 10 }); await sleep(2500); };
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋整體濾鏡', withGlobal]);
        /* 12/7 B 階段：整體柔光、整體光暈＋濾鏡也交給原生存（開關 abaiNativeCollageSpatial；這兩組結束後關掉） */
        const withSpatial = (fx: Record<string, unknown>, lut = false) => async () => {
          try { localStorage.setItem('abaiNativeCollageSpatial', '1'); } catch { /* 無痕 */ }
          pickInto('collage')(f12 ||= await photos(3, { w: 4032, h: 3024 })); await settle(); await sleep(2500);
          await (window as any).__abaiCollageSetPhotoFx?.(null, lut, fx); await sleep(4000); };
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋整體柔光', withSpatial({ soft: 60, softThreshold: 80, softRadius: 100 })]);
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋整體光暈＋濾鏡', withSpatial({ fringeIntensity: 60, fringeSize: 10, fringeFeather: 100, exposure: 12 }, true)]);
        /* 12/9 ④：整體一般特效（VHS、故障方塊＋調節）存檔交給原生 ABAIFx，套在原生拼好的整張上 → 成品要跟網頁存的一樣 */
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋整體 VHS', withSpatial({ fxVhs: 60 })]);
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋整體故障方塊＋調節', withSpatial({ fxBlocks: 60, exposure: 12 })]);
        /* 構圖過的照片（P4）：原生畫網頁烤好的那張 */
        const withGeo = async () => { pickInto('collage')(f12 ||= await photos(3, { w: 4032, h: 3024 })); await settle(); await sleep(2500);
          await (window as any).__abaiCollageComposePhoto?.(1, { angle: -5, flipV: true, crop: { x: 0.05, y: 0.1, w: 0.9, h: 0.8 } }); await sleep(2000); };
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋構圖', withGeo]);
        /* 無縫（P4，12/7）：原生照網頁無縫公式從原圖合成（測試開關 abaiNativeCollageSeam，這一組比完就關） */
        const withSeam = async () => { try { localStorage.setItem('abaiNativeCollageSeam', '1'); } catch { /* 無痕 */ }
          pickInto('collage')(f12 ||= await photos(3, { w: 4032, h: 3024 })); await settle(); await sleep(2500); await seamless(); await sleep(1500); };
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋無縫', withSeam]);
        /* 12/8 深夜：照片自己的特效也交給原生合成（柔光＝光暈層、漏光＝逐點、VHS＝原生特效引擎） */
        const withOwn = (fx: Record<string, unknown>) => async () => {
          try { localStorage.setItem('abaiNativeCollageSpatial', '1'); } catch { /* 無痕 */ }
          /* 12/8 實機：這幾組的「網頁對照存檔」用 4800 萬像素會把照片補到 6144、網頁程序被關（網頁那條本來就重，不是原生的問題）
             → 對照組改 1200 萬像素（成品裡照片仍可超過 4096，原生分條那段照樣驗得到） */
          f12 ||= await photos(3, { w: 4032, h: 3024 });
          pickInto('collage')(f12); await settle(); await sleep(2500);
          await (window as any).__abaiCollageSetPhotoFx?.(fx, false, null); await sleep(4000); };
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋單張柔光', withOwn({ soft: 60, softThreshold: 80, softRadius: 100 })]);
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋單張漏光', withOwn({ leakOpacity: 60, leakAngle: 45, leakHue: 15 })]);
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋單張 VHS', withOwn({ fxVhs: 60, brightness: 10 })]);
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋單張低保真', withOwn({ fxLowfi: 50 })]);
        /* 12/8 ③：無縫＋單張特效也交給原生存（先套照片特效再加權進無縫） */
        (cases as [string, () => void | Promise<void>][]).push(['編輯裡的拼圖＋單張 VHS＋無縫', async () => {
          await withOwn({ fxVhs: 60 })();
          try { localStorage.setItem('abaiNativeCollageSeam', '1'); } catch { /* 無痕 */ }
          await seamless(); await sleep(2000); }]);
        /* 12/8 實機：4800 萬像素那幾組的網頁對照存檔會留下約 400MB 解碼照片，接著跑 1200 萬像素的單張特效組時網頁程序被關
           → 單張特效那幾組（1200 萬像素）排最前面先跑 */
        { const big = (l: string) => Number(l === '創意拼圖' || l === '編輯裡的拼圖'); cases.sort((x, y) => big(x[0]) - big(y[0])); }   // 4800 萬像素兩組最後跑
        const todo = only ? Array.from({ length: only.times }, () => cases.find(c => c[0] === only.label)!) : cases;
        for (const [label, enter] of todo) {
          touched.length = 0;
          const a = await once(label, enter, true, false), fineA = fine;
          const fxPath = String((window as any).__abaiFxPath || '');
          const b = await once(label, null, false, true), fineB = fine;
          /* 一般特效在成品裡超過 8192 照舊網頁畫（原生記憶體上限），不算錯 */
          if (a.how !== 'ok' && /超過 8192/.test(a.how ?? '')) { lines.push(`（${label}：照片在成品裡超過 8192，照舊網頁存）`); continue; }
          if (a.how !== 'ok') { ok = false; lines.push(`✗ ${label}：原生合成沒有用上（${a.how ?? '沒有走到分塊存檔'}）`); continue; }
          if (!a.px || !b.px) { ok = false; lines.push(`✗ ${label}：讀不到成品像素`); continue; }
          let sum = 0, mx = 0, at = 0, big = 0;
          for (let i = 0; i < a.px.length; i += 4) { const d = (Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2])) / 3; sum += d; if (d > mx) { mx = d; at = i / 4; } if (d > 24) big++; }
          const mean = sum / (a.px.length / 4);
          /* 12/14 實機：故障方塊會把整塊照片挪位，挪多少由浮點算出，原生跟網頁差不到 1 像素；剛好落在照片銳利邊緣的取樣點就會差 30 多
             → 位移類特效只有 1 個點超標、平均差 < 1 時視為邊緣挪不到 1 像素（肉眼看不出），記下來不算錯 */
          const subPx = /故障方塊/.test(label) && big <= 1 && mean < 1 && mx < 60;
          const good = mean < 3 && (mx < 24 || subPx);
          if (subPx && mx >= 24) lines.push(`（${label}：只有 1 個取樣點差 ${mx.toFixed(0)}（位移特效邊緣挪不到 1 像素，已知不判））`);
          /* 沒過時附上 3×3 平均色（原生／網頁），看得出是缺照片、位置錯還是顏色錯 */
          const grid = (px: Uint8ClampedArray) => { const o: string[] = []; for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) { let r = 0, g = 0, b = 0, n = 0; for (let y = gy * 8; y < gy * 8 + 8; y++) for (let x = gx * 8; x < gx * 8 + 8; x++) { const i = (y * 24 + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; } o.push(`${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)}`); } return o.join(' '); };
          if (!good) lines.push(`（${label} 差很多的點 ${big} 個／576，最大在 (${at % 24},${Math.floor(at / 24)})：原生 ${a.px[at * 4]},${a.px[at * 4 + 1]},${a.px[at * 4 + 2]} 網頁 ${b.px[at * 4]},${b.px[at * 4 + 1]},${b.px[at * 4 + 2]}）`);
          if (!good && fxPath) lines.push(`（${label} 整體特效：${fxPath}）`);
          if (!good && fineA && fineB) {
            const at = (dx: number, dy: number) => { let s = 0, n = 0; for (let y = 8; y < 88; y++) for (let x = 8; x < 88; x++) { const i = (y * 96 + x) * 4, j = ((y + dy) * 96 + x + dx) * 4; s += Math.abs(fineA[i] - fineB[j]) + Math.abs(fineA[i + 1] - fineB[j + 1]) + Math.abs(fineA[i + 2] - fineB[j + 2]); n += 3; } return s / n; };
            let best = [at(0, 0), 0, 0]; const zero = best[0];
            for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const v = at(dx, dy); if (v < best[0]) best = [v, dx, dy]; }
            lines.push(`（${label} 原地差 ${zero.toFixed(2)}，移 (${best[1]},${best[2]})／96 後差 ${best[0].toFixed(2)}；真的手指碰到螢幕 ${touched.length} 次 ${touched.join(' ')}）`);
          }
          if (!good) lines.push(`（${label} 九宮格 原生［${grid(a.px)}］網頁［${grid(b.px)}］）`);
          if (!good) ok = false;
          lines.push(`${good ? '✓' : '✗'} ${label}：原生合成 vs 網頁存法 平均差 ${mean.toFixed(2)}、最大 ${mx.toFixed(1)}（門檻 3／24）；存檔 ${a.sec.toFixed(1)} 秒 vs ${b.sec.toFixed(1)} 秒`);
        }
        { const h = (window as any).__abaiTierHeld?.(); if (h) { const good = h.most <= 2; if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} 連續存檔後每張照片留著的版本最多 ${h.most} 份（${h.photos} 張；門檻 2，換下來的舊版本要放掉）`); } }
        return { ok, detail: lines.join('；') };
      } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { window.removeEventListener('pointerdown', seeTouch, true); natRestore(); }
    };
  const steps: { id: string; name: string; run: () => Promise<StepOut>; limitSec?: number }[] = [
    { id: 'editOpticNative', name: '修圖：銳化／陰影亮部／顆粒／彩噪II／遮色片／朦朧／漏光／噪點／柔光／光暈／切片／螢幕／亮角／珍珠原生存檔，和編輯畫面比對', run: () => opticNative(false, 1) },
    { id: 'editOpticNative2', name: '修圖（後半）：日期／遮色片／多特效／發光特效等組合原生存檔，和編輯畫面比對', run: () => opticNative(false, 2) },
    { id: 'rawExtrasNative', name: '真實 RAW：銳化／陰影亮部／顆粒／遮色片原生存檔，和編輯畫面比對', run: needAssets(RAW_RE, ' RAW', () => opticNative(true)) },
    { id: 'edit48', name: '修圖：4800 萬像素＋濾鏡＋特效', run: tool(TOOL_ENTRY.edit, () => photos(1, { w: 8064, h: 6048 }), /修下一張/, 1, filterAndFx) },
    { id: 'batch20', name: '批量修圖：20 張（上限）', run: tool(TOOL_ENTRY.edit, () => photos(20), /修下一張/, 20, async () => { await tapText(/^F5$/); }) },
    { id: 'art', name: '藝術效果：1200 萬像素', run: tool(TOOL_ENTRY.art, () => photos(1), /修下一張/, 1) },
    /* 12/25 藝術字符存檔跟預覽用同一支畫法：每一種外觀各存一次，成品縮回預覽大小逐點比 */
    { id: 'artSameAsPreview', name: '藝術字符：存出來的字跟預覽一樣（白色、發光、原色、低密度放大八倍）', run: async (): Promise<StepOut> => {
      const out: string[] = []; let ok = true; const files = await photos(1); (window as any).__abaiQAFiles = () => files;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`藝術字符 ${good ? '✓' : '✗'} ${text}`); };
      const q = <T extends Element>(s: string) => document.querySelector<T>(s), tap = async (re: RegExp) => { const b = [...document.querySelectorAll<HTMLButtonElement>('.art-panel button')].find(x => re.test((x.textContent || '').trim())); if (!b) throw new Error(`找不到 ${re}`); click(b); await sleep(500); };
      const choose = async (label: string, name: RegExp) => { const box = [...document.querySelectorAll<HTMLElement>('.art-panel .art-color')].find(x => (x.firstElementChild?.textContent || '').includes(label)), b = [...(box?.querySelectorAll('button') ?? [])].find(x => name.test(x.textContent || '')); if (!b) throw new Error(`找不到 ${label}`); click(b); await sleep(500); };
      try {
        enterTool(TOOL_ENTRY.art)(); await settle(); await waitFor(() => { const c = q<HTMLCanvasElement>('.art-surface canvas'); return c && c.width > 400 ? c : null; }, 20000, '字符畫好'); await sleep(900);
        const looks: [string, () => Promise<void>][] = [['白色', async () => {}], ['白色發光', async () => { await tap(/^外觀$/); await choose('發光', /開啟/); }], ['原色發光', async () => { await choose('字符顏色', /原色/); }], ['原色', async () => { await choose('發光', /關閉/); }]];
        for (const [name, set] of looks) {
          crumb(`藝術字符：${name}`); await set(); await sleep(500);
          const surface = q<HTMLElement>('.art-surface')!, view = q<HTMLElement>('.art-preview')!, a = surface.getBoundingClientRect(), b = view.getBoundingClientRect(), k = window.devicePixelRatio || 1;
          const seen = document.createElement('canvas'); seen.width = Math.round(a.width * k); seen.height = Math.round(a.height * k); const g = seen.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high';
          g.drawImage(surface.querySelector('canvas')!, 0, 0, seen.width, seen.height);
          for (const c of document.querySelectorAll<HTMLCanvasElement>('.art-ink')) if (c.width && getComputedStyle(c).display !== 'none') g.drawImage(c, (b.left - a.left) * k, (b.top - a.top) * k);
          const mine = g.getImageData(0, 0, seen.width, seen.height).data, t = performance.now();
          click(await waitFor(() => findButton(/^儲存$/), 10000, '儲存')); const im = await waitFor(() => { const i = q<HTMLImageElement>('[data-export-screen] img'); return i && i.complete && i.naturalWidth > 0 ? i : null; }, 60000, '成品'); const took = performance.now() - t; const file = await createImageBitmap(await (await fetch(im.src)).blob());   // 直接讀要存的那個檔案，不讀畫面上的圖（還沒解開會讀到全黑）
          g.clearRect(0, 0, seen.width, seen.height); g.drawImage(file, 0, 0, seen.width, seen.height); file.close(); const made = g.getImageData(0, 0, seen.width, seen.height).data;
          let d = 0, up = 0; for (let i = 0; i < mine.length; i += 4) for (let c = 0; c < 3; c++) { const e = made[i + c] - mine[i + c]; d += Math.abs(e); up += e; }
          /* 小字直接畫跟大字縮小，邊緣一定差一點點；4×4 平均後還差，才是字偏位、粗細或光暈不同（眼睛看得到） */
          const W = seen.width, H = seen.height; let block = 0, blocks = 0;
          for (let y = 0; y + 4 <= H; y += 4) for (let x = 0; x + 4 <= W; x += 4) { let e = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = ((y + j) * W + x + i) * 4 + 1; e += made[p] - mine[p]; } block += Math.abs(e) / 16; blocks++; }
          /* 左右兩半各估一次偏移（像素）：整排字往旁邊跑、越後面越歪，這裡看得出來 */
          const shift = (x0: number, x1: number) => { let xx = 0, yy = 0, xy = 0, ex = 0, ey = 0; for (let y = 1; y < H - 1; y += 1) for (let x = x0 + 1; x < x1 - 1; x++) { const p = (y * W + x) * 4 + 1, gx = (mine[p + 4] - mine[p - 4] + made[p + 4] - made[p - 4]) / 4, gy = (mine[p + W * 4] - mine[p - W * 4] + made[p + W * 4] - made[p - W * 4]) / 4, e = made[p] - mine[p]; xx += gx * gx; yy += gy * gy; xy += gx * gy; ex -= e * gx; ey -= e * gy; } const k = xx * yy - xy * xy || 1; return [(ex * yy - ey * xy) / k, (ey * xx - ex * xy) / k]; };
          const L = shift(0, W >> 1), R = shift(W >> 1, W), off = Math.max(...[...L, ...R].map(Math.abs));
          const n = mine.length * .75; seen.width = seen.height = 1;
          judge(off < .6 && block / blocks < 4 && Math.abs(up / n) < .8, `${name}：成品 ${im.naturalWidth}×${im.naturalHeight}（${Math.round(took)}ms），字的位置與濃淡差 ${(block / blocks).toFixed(2)}、整體亮度差 ${(up / n).toFixed(2)}、逐點差 ${(d / n).toFixed(2)}、偏移左 ${L.map(v => v.toFixed(2)).join('／')} 右 ${R.map(v => v.toFixed(2)).join('／')} 像素`);
          /* 只按真的成品頁上的那顆：滑走中的複製頁上也有一顆 */ const back = await waitFor(() => [...document.querySelectorAll<HTMLButtonElement>('[data-export-screen] button')].find(x => /繼續編輯/.test(x.textContent || '')), 10000, '繼續編輯'); click(back); await waitFor(() => !q('[data-export-screen]'), 8000, '回到編輯'); await sleep(900);
        }
        /* 字很大的時候（密度 24、放大 8 倍）：以前字形圖要 85MB、每一格重做一張。現在只畫看得到的字：要在、要跟成品同一個位置、每一格不能慢 */
        crumb('藝術字符：密度最低再放大八倍'); await choose('字符顏色', /原色/); await choose('發光', /開啟/); await tap(/^字符$/);
        const dense = q<HTMLInputElement>('.art-panel input[aria-label="密度"]')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(dense, '24'); dense.dispatchEvent(new Event('input', { bubbles: true })); dense.dispatchEvent(new Event('change', { bubbles: true })); await sleep(900);
        click(await waitFor(() => findButton(/^儲存$/), 10000, '儲存')); const big = await waitFor(() => { const i = q<HTMLImageElement>('[data-export-screen] img'); return i && i.complete && i.naturalWidth > 0 ? i : null; }, 60000, '成品'); const saved = await createImageBitmap(await (await fetch(big.src)).blob());
        click([...document.querySelectorAll<HTMLButtonElement>('[data-export-screen] button')].find(x => /繼續編輯/.test(x.textContent || ''))!); await waitFor(() => !q('[data-export-screen]'), 8000, '回到編輯'); await sleep(900);
        const view = q<HTMLElement>('.art-preview')!, surface = q<HTMLElement>('.art-surface')!, base = surface.getBoundingClientRect().width, box = view.getBoundingClientRect(), frames: number[] = []; let last = performance.now();
        for (let i = 0; i < 240 && surface.getBoundingClientRect().width / base < 7.9; i++) {
          surface.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -40, clientX: box.left + box.width / 2, clientY: box.top + box.height * .45 }));
          await new Promise(r => requestAnimationFrame(r)); const now = performance.now(); frames.push(now - last); last = now;
        }
        await sleep(700);
        const zoom = surface.getBoundingClientRect().width / base, a = surface.getBoundingClientRect(), k = window.devicePixelRatio || 1, vis = { l: Math.max(a.left, box.left), t: Math.max(a.top, box.top), r: Math.min(a.right, box.right), b: Math.min(a.bottom, box.bottom) }, W = Math.round((vis.r - vis.l) * k / 2), H = Math.round((vis.b - vis.t) * k / 2);
        const one = document.createElement('canvas'); one.width = W; one.height = H; const g = one.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high';
        const place = (src: CanvasImageSource, r: { left: number; top: number; width: number; height: number }) => g.drawImage(src, (r.left - vis.l) * k / 2, (r.top - vis.t) * k / 2, r.width * k / 2, r.height * k / 2);
        const photo = surface.querySelector('canvas')!; place(photo, a); const plain = g.getImageData(0, 0, W, H).data;
        for (const c of document.querySelectorAll<HTMLCanvasElement>('.art-ink')) if (c.width && getComputedStyle(c).display !== 'none') place(c, box); const seen = g.getImageData(0, 0, W, H).data;
        g.clearRect(0, 0, W, H); place(saved, a); const want = g.getImageData(0, 0, W, H).data; saved.close(); one.width = one.height = 1;
        let block = 0, blocks = 0, ink = 0; for (let y = 0; y + 4 <= H; y += 4) for (let x = 0; x + 4 <= W; x += 4) { let e = 0, i2 = 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const p = ((y + j) * W + x + i) * 4 + 1; e += seen[p] - want[p]; i2 += Math.abs(seen[p] - plain[p]); } block += Math.abs(e) / 16; ink += i2 / 16; blocks++; }
        frames.sort((x, y) => x - y); const mid = frames[frames.length >> 1] ?? 0, slow = frames[Math.floor(frames.length * .95)] ?? 0;
        judge(zoom > 7.5 && ink / blocks > .3 && block / blocks < 4, `密度 24 放大 ${zoom.toFixed(1)} 倍：字有畫（跟底圖差 ${(ink / blocks).toFixed(1)}）、跟成品差 ${(block / blocks).toFixed(2)}、放大途中每格中位 ${mid.toFixed(0)}／p95 ${slow.toFixed(0)}ms`);
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); } finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(500); } await backHome(); await sleep(700); }
      return { ok, detail: out.join('；') };
    } },
    /* 12/25 仿色存檔跟預覽：小區塊平均後比顏色（逐點差只會看到縮放的邊緣），分得出是色表不同還是取樣不同 */
    { id: 'matchSameAsPreview', name: '仿色：存出來的顏色跟預覽一樣', run: async (): Promise<StepOut> => {
      const out: string[] = []; let ok = true; const files = await photos(2); (window as any).__abaiQAFiles = () => files;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`仿色存檔 ${good ? '✓' : '✗'} ${text}`); };
      try {
        enterTool(TOOL_ENTRY.match)(); await settle(); const saveReady = () => { const b = findButton(/^儲存$/) as HTMLButtonElement | undefined; return b && !b.disabled ? b : null; };
        await waitFor(saveReady, 90000, '仿色算好'); await sleep(2500);
        const c = await waitFor(() => { const x = [...document.querySelectorAll('canvas')].filter(visible).sort((p, q2) => q2.width * q2.height - p.width * p.height)[0]; return x && x.width > 300 ? x : null; }, 20000, '預覽');
        const W = Math.round(c.width / 2), H = Math.round(c.height / 2), sheet = document.createElement('canvas'); sheet.width = W; sheet.height = H; const g = sheet.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high';
        const grab = await createImageBitmap(c); g.drawImage(grab, 0, 0, W, H); grab.close(); const mine = g.getImageData(0, 0, W, H).data;
        click(saveReady()!); const item = await waitFor(() => findButton(/儲存圖片/), 1500, '儲存圖片').catch(() => null); if (item) click(item);
        const im = await waitFor(() => { const i = document.querySelector<HTMLImageElement>('[data-export-screen] img'); return i && i.complete && i.naturalWidth > 0 ? i : null; }, 60000, '成品'), file = await createImageBitmap(await (await fetch(im.src)).blob());
        g.clearRect(0, 0, W, H); g.drawImage(file, 0, 0, W, H); const made = g.getImageData(0, 0, W, H).data, size = `${file.width}×${file.height}`; file.close(); sheet.width = sheet.height = 1;
        let d = 0; for (let i = 0; i < mine.length; i++) if (i % 4 < 3) d += Math.abs(made[i] - mine[i]);
        const up = [0, 0, 0]; let block = 0, worst = 0, blocks = 0; for (let y = 0; y + 8 <= H; y += 8) for (let x = 0; x + 8 <= W; x += 8) { let most = 0; for (let ch = 0; ch < 3; ch++) { let e = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = ((y + j) * W + x + i) * 4 + ch; e += made[p] - mine[p]; } e /= 64; up[ch] += e; most = Math.max(most, Math.abs(e)); } block += most; worst = Math.max(worst, most); blocks++; }
        judge(block / blocks < 1 && up.every(v => Math.abs(v / blocks) < .5), `成品 ${size}、預覽 ${c.width}×${c.height}：區塊顏色差 ${(block / blocks).toFixed(2)}（最大 ${worst.toFixed(1)}）、紅綠藍偏 ${up.map(v => (v / blocks).toFixed(2)).join('／')}、逐點差 ${(d / (mine.length * .75)).toFixed(2)}`);
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); } finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(500); } await backHome(); await sleep(700); }
      return { ok, detail: out.join('；') };
    } },
    /* 12/25 點陣存檔跟預覽：點的位置、大小（濃淡）、光暈都要一樣。點很密的時候預覽曾經把點放大，存出來會比較淡 */
    { id: 'dotSameAsPreview', name: '點陣文字：存出來的點跟預覽一樣（一般、最密、發光、間距 1～3、很長的直圖）', run: async (): Promise<StepOut> => {
      const out: string[] = []; let ok = true; const files = await photos(1); (window as any).__abaiQAFiles = () => files;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`點陣存檔 ${good ? '✓' : '✗'} ${text}`); };
      const q = <T extends Element>(s: string) => document.querySelector<T>(s), dots = () => q<HTMLCanvasElement>('canvas[data-dot-art-canvas]'), sum = () => { const t = q('[data-dot-art-text]')?.textContent || ''; return `${t.length}:${t.slice(-400)}`; };
      const stable = async () => { let last = '', same = 0; await waitFor(() => { const now = dots() && dots()!.width > 100 ? sum() + dots()!.width : ''; same = now && now === last ? same + 1 : 0; last = now; return same >= 6; }, 90000, '點陣畫好').catch(e => { const c = dots(); throw new Error(`${e.message}（畫布 ${c?.width}×${c?.height}、字 ${sum().length}、${[...document.querySelectorAll('p')].map(x => x.textContent).filter(x => /無法|處理/.test(x || '')).join()}、按鈕 ${buttons().slice(0, 8).map(b => (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 8)).join('|')}）`); }); };
      const slide = async (label: RegExp, v: number) => { const b = buttons().find(x => label.test((x.textContent || '').trim())); if (!b) throw new Error(`找不到 ${label}`); click(b); await sleep(400); const r = [...document.querySelectorAll<HTMLInputElement>('input[type=range]')].filter(visible).at(-1)!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(r, String(v)); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); await sleep(700); await stable(); };
      const spread = async (x: number, y: number) => { const b = buttons().find(e => /間距$/.test((e.textContent || '').trim()))!; click(b); await sleep(400); for (const [n, v] of [['橫向', x], ['直向', y]] as const) { const r = document.querySelector<HTMLInputElement>(`[data-dot-art-controls] input[aria-label="${n}"]`)!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(r, String(v)); r.dispatchEvent(new Event('input', { bubbles: true })); await sleep(500); } await sleep(500); await stable(); };
      /* 兩張都先找出「點」的外框，再縮到同一個大小比：不用知道存檔留了多少邊 */
      const frame = (d: Uint8ClampedArray, w: number, h: number, only = false) => {   // only＝只有點、沒有光暈：點細到一個像素時最邊緣那排很淡，門檻要低才抓得到
         let l = w, t = h, r = -1, b = -1, top = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > top) top = d[i]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > top * (only ? .2 : top > 250 ? .8 : .3)) { if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; } return { l, t, w: r - l + 1, h: b - t + 1 }; };
      try {
        const reopen = async () => { await backHome(); await sleep(900); const tall = await photos(1, { w: 900, h: 3000 }); (window as any).__abaiQAFiles = () => tall; enterTool(TOOL_ENTRY.dot)(); await settle(); await stable(); await slide(/密度$/, 100); };
        enterTool(TOOL_ENTRY.dot)(); await settle(); await stable();
        const looks: [string, () => Promise<void>][] = [['一般', async () => {}], ['最密', () => slide(/密度$/, 100)], ['最密＋發光', () => slide(/發光$/, 60)], ['間距 2＋發光', async () => { await spread(2, 2); }], ['間距 3＋發光', async () => { await spread(3, 3); }], ['橫 1 直 3', async () => { await slide(/發光$/, 0); await spread(1, 3); }], ['很長的直圖', reopen], ['很長的直圖＋間距 3', async () => { await spread(3, 3); }]];
        for (const [name, set] of looks) {
          crumb(`點陣存檔：${name}`); await set();
          const c = dots()!, glow = q<HTMLCanvasElement>('canvas[data-dot-art-glow]'), pad = Math.round(c.width * .12), W = c.width + pad * 2, H = c.height + pad * 2;
          const sheet = document.createElement('canvas'); sheet.width = W; sheet.height = H; const g = sheet.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high';
          g.drawImage(c, pad, pad); const A = frame(g.getImageData(0, 0, W, H).data, W, H, true); g.clearRect(0, 0, W, H);
          if (glow && glow.width && getComputedStyle(glow).display !== 'none') { const a = c.getBoundingClientRect(), b = glow.getBoundingClientRect(), k = c.width / a.width; g.globalAlpha = Number(getComputedStyle(glow).opacity); g.drawImage(glow, pad + (b.left - a.left) * k, pad + (b.top - a.top) * k, b.width * k, b.height * k); g.globalAlpha = 1; }
          g.drawImage(c, pad, pad); const mine = g.getImageData(0, 0, W, H).data;
          click(await waitFor(() => findButton(/^儲存$/), 10000, '儲存')); const im = await waitFor(() => { const i = q<HTMLImageElement>('[data-export-screen] img'); return i && i.complete && i.naturalWidth > 0 ? i : null; }, 60000, '成品'); const file = await createImageBitmap(await (await fetch(im.src)).blob());
          const full = document.createElement('canvas'); full.width = file.width; full.height = file.height; const f = full.getContext('2d', { willReadFrequently: true })!; f.drawImage(file, 0, 0); const B = frame(f.getImageData(0, 0, file.width, file.height).data, file.width, file.height); full.width = full.height = 1;
          const sx = A.w / B.w, sy = A.h / B.h; g.clearRect(0, 0, W, H); g.drawImage(file, A.l - B.l * sx, A.t - B.t * sy, file.width * sx, file.height * sy); let a1 = 0, a2 = 0, block = 0, blocks = 0;
          const compare = (made: Uint8ClampedArray) => { a1 = a2 = block = blocks = 0; for (let y = A.t; y + 8 <= A.t + A.h; y += 8) for (let x = A.l; x + 8 <= A.l + A.w; x += 8) { let m = 0, e = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const p = ((y + j) * W + x + i) * 4 + 3; m += mine[p]; e += made[p]; } a1 += m; a2 += e; if (m || e) { block += Math.abs(m - e) / 64; blocks++; } } return block / blocks; };
          /* 外框只量得到整數像素；點很疏的時候，對歪半個像素就會被當成不一樣。四個邊各微調最多一個像素，找最吻合的位置再比 */
          const at = { x: A.l - B.l * sx, y: A.t - B.t * sy, w: file.width * sx, h: file.height * sy }, put = (o: typeof at) => { g.clearRect(0, 0, W, H); g.drawImage(file, o.x, o.y, o.w, o.h); return compare(g.getImageData(0, 0, W, H).data); };
          const rough = put(at); let best = rough; for (const step of [.5, .25]) for (const k of ['x', 'y', 'w', 'h'] as const) for (const s of [step, -step]) for (let n = 0; n < 2; n++) { const o = { ...at, [k]: at[k] + s }, v = put(o); if (v >= best) break; best = v; at[k] = o[k]; } put(at);
          /* 理論值：亮點數 × 點的面積，看預覽、存檔哪一邊畫多了、畫少了 */
          const [gw] = (c.dataset.dotArtCanvas || '0').split(',').map(Number), lit = Array.from(q('[data-dot-art-text]')?.textContent || '').reduce((n, ch) => { let v = ch.charCodeAt(0) - 0x2800; if (v < 0 || v > 255) return n; for (; v; v >>= 1) n += v & 1; return n; }, 0), all = (d: Uint8ClampedArray) => { let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i]; return n / 255; };
          let direct = 0;
          if (!name.includes('發光') && gw) { const side = Math.sqrt(all(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data) / lit), t = document.createElement('canvas'); t.width = file.width; t.height = file.height; const tg = t.getContext('2d')!; tg.drawImage(file, 0, 0); const side2 = Math.sqrt(all(tg.getImageData(0, 0, t.width, t.height).data) / lit); t.width = 1; direct = side2 * side2 * sx * sy / (side * side); note(`點陣存檔 ・ ${name}：平均一點的邊長 預覽 ${side.toFixed(3)}（畫布 ${c.width}×${c.height}）、存檔 ${side2.toFixed(3)}（${file.width}×${file.height}）、外框比例 ${sx.toFixed(4)}×${sy.toFixed(4)} → 存檔縮到預覽 ${(side2 * Math.sqrt(sx * sy)).toFixed(3)}`); }
          sheet.width = sheet.height = 1; const ratio = direct || a2 / a1;   // 點比一個像素還小時，系統把成品縮小來比會自己變濃；直接比兩邊點的面積才準
          judge(Math.abs(ratio - 1) < .06 && block / blocks < 8, `${name}：成品 ${file.width}×${file.height}，濃淡是預覽的 ${(ratio * 100).toFixed(0)}%、逐區差 ${(block / blocks).toFixed(2)}（微調對齊前 ${rough.toFixed(2)}）`); file.close();
          click([...document.querySelectorAll<HTMLButtonElement>('[data-export-screen] button')].find(x => /繼續編輯/.test(x.textContent || ''))!); await waitFor(() => !q('[data-export-screen]'), 8000, '回到編輯'); await sleep(900);
        }
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); } finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(500); } await backHome(); await sleep(700); }
      return { ok, detail: out.join('；') };
    } },
    /* 12/25 線稿模型改用手機顯示卡算：同一張照片，跟網頁 CPU 那支逐點比（同一個模型，差要小到看不出來）、時間、記憶體 */
    { id: 'dotLine', name: '點陣線稿：顯示卡算的跟原本一樣、一秒內、算完記憶體有還', run: async (): Promise<StepOut> => {
      const { lineArtEngines, releaseDotArtWorkers } = await import('./dotArt'), out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`點陣線稿 ${good ? '✓' : '✗'} ${text}`); };
      const { nativeImage } = await import('./nativeImage'), memory = async () => Math.round((((await (await nativeImage())?.memory())?.available ?? 0)) / 1048576);
      const picture = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!, a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#5b86d6'); a.addColorStop(1, '#f0c090'); g.fillStyle = a; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 90; i++) { g.fillStyle = `hsl(${i * 47 % 360} ${30 + i % 50}% ${25 + i * 7 % 55}% / .8)`; g.beginPath(); g.ellipse((i * 211) % w, (i * 389) % h, 12 + i % 70, 8 + i * 3 % 90, i, 0, 7); g.fill(); } g.strokeStyle = '#201820'; g.lineWidth = 5; for (let i = 0; i < 24; i++) { g.beginPath(); g.moveTo((i * 97) % w, 0); g.bezierCurveTo(w * .3, h * .4, w * .8, h * .5, (i * 173) % w, h); g.stroke(); } const px = g.getImageData(0, 0, w, h).data; c.width = c.height = 1; return px; };
      try {
        crumb('點陣線稿'); const before = await memory(), px = picture(768, 1024), times: number[] = []; let mine: Uint8Array | Uint8ClampedArray | null = null;
        for (const [w, h] of [[768, 1024], [768, 1024], [768, 576], [576, 768]]) { const t = performance.now(), r = await lineArtEngines.native(w === 768 && h === 1024 ? px : picture(w, h), w, h); times.push(Math.round(performance.now() - t)); if (!r) { if ((window as any).__qaDry) break; judge(false, `${w}×${h} 沒有用顯示卡算`); break; } if (!mine) mine = r.data; }
        await sleep(2200); const after = await memory();   // 閒 0.8 秒會自己放掉
        if (mine) { judge(times[1] < 1000 && times[0] < 2500, `直的照片第一次 ${times[0]}ms、第二次 ${times[1]}ms；橫的 ${times[2]}ms、較小的 ${times[3]}ms`); judge(before - after < 80, `算完之後可用記憶體少了 ${before - after}MB`); }
        const t = performance.now(), ref = (await lineArtEngines.web(px, 768, 1024)), took = Math.round(performance.now() - t); let sum = 0, worst = 0;
        if (mine) { for (let i = 0; i < mine.length; i++) { const d = Math.abs(mine[i] - ref.data[i]); sum += d; if (d > worst) worst = d; } judge(sum / mine.length < .5 && worst <= 8, `跟網頁 CPU 版（${took}ms）逐點比：平均差 ${(sum / mine.length).toFixed(3)}、最多差 ${worst}`); }
        else judge(ref.data.length === 768 * 1024, `電腦上只有網頁 CPU 版：${took}ms`);
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); } finally { releaseDotArtWorkers(); await sleep(500); }
      return { ok, detail: out.join('；') };
    } },
    /* 第六十輪（12/26）專業仿色的模型改用手機顯示卡算（以前 36 秒以上）：小圖上跟網頁 CPU 那支逐點比（同一個模型、同樣 32 位元，要一樣）；
       實際大小量時間、取消停得下來、記憶體有還、顏色對照表那步不卡畫面；最後真的走一遍：進仿色到強度滑桿拖得動 */
    { id: 'capMatch', name: '專業仿色：顯示卡算的跟原本一樣、幾秒內能拖滑桿、能取消、記憶體有還', run: async (): Promise<StepOut> => {
      const { colorMatchEngines, distillLut } = await import('./aiColorMatch'), { cancelNativeColorMatch } = await import('./nativeColorMatch'), { nativeImage } = await import('./nativeImage'), out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`專業仿色 ${good ? '✓' : '✗'} ${text}`); };
      const memory = async () => Math.round((((await (await nativeImage())?.memory())?.available ?? 0)) / 1048576);
      const picture = (w: number, h: number, hue: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!, a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, `hsl(${hue} 60% 62%)`); a.addColorStop(1, `hsl(${hue + 40} 45% 22%)`); g.fillStyle = a; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 80; i++) { g.fillStyle = `hsl(${hue + i * 47 % 140} ${25 + i % 55}% ${18 + i * 7 % 62}% / .75)`; g.beginPath(); g.ellipse((i * 211) % w, (i * 389) % h, w * (.02 + i % 9 / 60), h * (.015 + i % 7 / 60), i, 0, 7); g.fill(); } const px = g.getImageData(0, 0, w, h).data; c.width = c.height = 1; return { px, w, h }; };
      try {
        crumb('專業仿色：顯示卡'); const before = await memory(), c = picture(384, 288, 205), s = picture(288, 384, 12), times: number[] = []; let last: { data: Float32Array; ms: number } | null = null;
        for (let i = 0; i < 2; i++) { const t = performance.now(); last = await colorMatchEngines.native(c, s); times.push(Math.round(performance.now() - t)); if (!last) break; }
        if (last) {
          judge(times[0] < 4000 && times[1] < 3000, `實際大小（384×288＋288×384）第一次 ${times[0]}ms、第二次 ${times[1]}ms（模型 ${last.ms}ms）`);
          let t = performance.now(); const lut = distillLut(c.px, last.data, c.w * c.h), took = Math.round(performance.now() - t); judge(took < 200 && lut.data.every(Number.isFinite), `顏色對照表 ${took}ms（以前每一格問鄰居的寫法約 7 倍）`);
          const stopped = colorMatchEngines.native(c, s); await sleep(60); t = performance.now(); cancelNativeColorMatch(); const left = await stopped, wait = Math.round(performance.now() - t); judge(left === null && wait < 1500, `算到一半取消：${wait}ms 後停下來`);
          const again = await colorMatchEngines.native(c, s); let far = 0; if (again) for (let i = 0; i < again.data.length; i++) far = Math.max(far, Math.abs(again.data[i] - last.data[i])); judge(!!again && far * 255 < .01, `取消之後再算一次：${again ? `跟之前最多差 ${(far * 255).toFixed(3)} 階` : '沒算成'}`);
          await sleep(1800); const after = await memory(); judge(before - after < 80, `算四次之後可用記憶體少了 ${before - after}MB`);
        } else judge(!!(window as any).__qaDry, '手機沒有用顯示卡算（退回網頁 CPU）');
        crumb('專業仿色：跟網頁版逐點比'); const a = picture(128, 96, 205), b = picture(96, 128, 12), mine = await colorMatchEngines.native(a, b), t0 = performance.now(), ref = await colorMatchEngines.web(a, b), took = Math.round(performance.now() - t0); let sum = 0, worst = 0;
        if (mine) { for (let i = 0; i < ref.data.length; i++) { const d = Math.abs(mine.data[i] - ref.data[i]) * 255; sum += d; if (!(d <= worst)) worst = d; } judge(mine.data.length === ref.data.length && sum / ref.data.length < .05 && worst < .5, `跟網頁 CPU 版（小圖 ${took}ms）逐點比：平均差 ${(sum / ref.data.length).toFixed(4)}、最大 ${worst.toFixed(3)} 階（0～255）`); }
        else judge(ref.data.length === 128 * 96 * 3, `電腦上只有網頁 CPU 版：小圖 ${took}ms`);
        /* 真的走一遍：進仿色（照片＋參考圖）→「AI仿色中」→ 消失 → 強度拖得動 */
        crumb('專業仿色：真的進仿色'); const files = await photos(1); (window as any).__abaiQAFiles = () => files; enterTool(TOOL_ENTRY.match)(); await settle();
        const add = await waitFor(() => { const b = document.querySelector<HTMLButtonElement>('[data-cm-pickref]'); return b && visible(b) && !b.disabled ? b : null; }, 30000, '新增參考圖的按鈕'); await sleep(1500); const refs = await photos(1, { w: 1200, h: 1600 }); (window as any).__abaiQAFiles = () => refs; click(add);
        const busy = () => [...document.querySelectorAll<HTMLElement>('[role="status"]')].some(x => /AI仿色中/.test(x.getAttribute('aria-label') || '') && visible(x)), slider = () => [...document.querySelectorAll<HTMLInputElement>('input[type=range]')].filter(visible)[0];
        await waitFor(busy, 60000, 'AI 開始算'); const t3 = performance.now(); await waitFor(() => !busy() && slider() && getComputedStyle(slider().closest('.slider-wrap') ?? slider()).pointerEvents !== 'none', 90000, 'AI 算完'); const waited = performance.now() - t3;
        judge(!mine || waited < 6000, `加了參考圖之後「AI仿色中」顯示 ${(waited / 1000).toFixed(1)} 秒就能拖（其中模型 ${(((globalThis as any).__aiColorMs ?? 0) / 1000).toFixed(1)} 秒）`);
        await sleep(1200); const f = await dragSlider(slider(), 60); judge(f.p90 <= 26, `算完接著拖強度：每格中位 ${f.median.toFixed(0)}、九成 ${f.p90.toFixed(0)}、最慢 ${f.max.toFixed(0)}ms`);
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); } finally { await backHome(); await sleep(700); }
      return { ok, detail: out.join('；') };
    } },
    { id: 'dot', name: '點陣文字', run: tool(TOOL_ENTRY.dot, () => photos(1), /繼續編輯/, 1, async () => {
      await waitFor(() => { const b = findButton(/^儲存$/) as HTMLButtonElement | undefined; return b && !b.disabled && getComputedStyle(b).opacity !== '0.4' ? b : null; }, 120000, '點陣文字算好');
    }, { anyLum: true }) },
    { id: 'collage48', name: '創意拼圖：3 張 4800 萬像素', run: tool(TOOL_ENTRY.collage, () => photos(3, { w: 8064, h: 6048 }), /拼下一張/, 1) },
    /* P5（12/7）：存檔時照片交給原生從原圖合成。同一份作品各存一次（原生合成／網頁原本的存法），成品縮成 24×24 比顏色：
       平均差要小（同一套畫法，只差縮放取樣），而且原生那次真的走原生（不是默默退回網頁）、網頁不用補照片解析度 */
    { id: 'nativePhotoExport', name: '存檔照片交給原生合成：成品跟網頁存的一樣（創意拼圖＋編輯裡的拼圖，3 張 4800 萬像素）', run: () => photoExportRun() },
    /* 12/28：連線的光改成只有光、不含線本體。手機的畫布要真的畫得出來（本體移到畫布外很遠，只留影子），
       中間不能是實心的硬邊，而且「整張畫」跟「平移 137,91 的小塊畫」要一樣（分塊存檔的接縫） */
    { id: 'linkGlow', name: '連線發光：只有光沒有硬邊，分塊畫跟整張畫一樣', run: async () => {
      const { LinkGlowTiles } = await import('./linkGlowTiles'); const lines: string[] = []; let ok = true;
      const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
      for (const dashed of [false, true]) {
        const tiles = new LinkGlowTiles(), W = 420, H = 300, ox = 137, oy = 91;
        const paint = (w: number, h: number, x: number, y: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true })!;
          g.fillStyle = '#802030'; g.fillRect(0, 0, w, h); g.translate(-x, -y); tiles.draw(g, 40.3, 50.7, 380.2, 250.4, 5, '#ffffff', dashed); const d = g.getImageData(0, 0, w, h).data; c.width = c.height = 1; return d; };
        const A = paint(W, H, 0, 0), B = paint(200, 150, ox, oy);
        let worst = 0, peak = 0, step = 0;
        for (let y = 0; y < 150; y++) for (let x = 0; x < 200; x++) for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(B[(y * 200 + x) * 4 + k] - A[((y + oy) * W + x + ox) * 4 + k]));
        for (let y = 1; y < H; y++) { const v = A[(y * W + 210) * 4 + 1], u = A[((y - 1) * W + 210) * 4 + 1]; peak = Math.max(peak, v - 32); step = Math.max(step, Math.abs(v - u)); }
        tiles.dispose(); const n = dashed ? '虛線' : '實線';
        say(peak > 40, `${n}：畫得出光（最亮多 ${peak} 階，要 >40）`);
        say(step < 60, `${n}：光是連續的，相鄰像素最多差 ${step} 階（要 <60；含線本體會是一百多）`);
        say(worst <= 8, `${n}：分塊跟整張最多差 ${worst} 階（要 ≤8）`);
      }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/28 r83D：整體光暈＋濾鏡這組偶發一次平均差 3.35（下一次 0.29）→ 同一組連存 8 次，任何一次不同都要抓到 */
    { id: 'exportGlowRepeat', name: '存檔照片交給原生：整體光暈＋濾鏡連存 8 次，每次都要跟網頁存的一樣', run: () => photoExportRun({ label: '編輯裡的拼圖＋整體光暈＋濾鏡', times: 8 }) },
    /* 12/9 多語言：英／日／韓／簡中各進一次每個工具，找出被切掉的字（內容比框寬、框又不讓它露出來）。
       換語言只換「之後新畫的畫面」，主頁還是中文，所以入口照舊用中文找；每個工具看完先換回繁中再回主頁 */
    { id: 'i18nScreens', name: '多語言：英日韓簡中進每個工具，找被切掉的字', run: async (): Promise<StepOut> => {
      const { qaSetLocale } = await import('./locale');
      (window as any).__abaiQAExitAnswer = 'discard';
      const lines: string[] = []; let bad = 0;
      const tools: [string, number][] = [['edit', 1], ['collage', 2], ['layout', 2], ['beauty', 1], ['match', 2], ['art', 1], ['dot', 1]];
      const clipped = () => [...document.querySelectorAll<HTMLElement>('button,span,div,p,label,h1,h2,h3')].filter(e => {
        if (!e.textContent?.trim() || [...e.children].some(c => c.textContent?.trim())) return false;
        const r = e.getBoundingClientRect(); if (r.width < 4 || r.bottom < 0 || r.top > innerHeight) return false;
        const cs = getComputedStyle(e); if (cs.overflow === 'visible' && cs.textOverflow !== 'ellipsis') return false;
        return e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 4;
      }).map(e => e.textContent!.trim().slice(0, 24));
      try {
        for (const lang of ['en', 'ja', 'ko', 'zh-Hans'] as const) {
          const found: string[] = [], untranslated = new Set<string>();
          for (const [tool, n] of tools) {
            const f = await photos(n); (window as any).__abaiQAFiles = () => f;
            qaSetLocale(lang);
            log(`多語言 ${lang}：${tool}`);
            /* settle() 認的是中文「儲存」鍵，換語言後會白等 45 秒 → 這裡固定等 5 秒 */
            try { enterTool(TOOL_ENTRY[tool])(); await sleep(5000);
              for (const c of clipped()) found.push(`${tool}:${c}`);
              /* 英日韓畫面上還是繁中的字（沒翻到的），列出來給下一輪補翻；只看按鈕、標籤這類短字 */
              if (lang !== 'zh-Hans') for (const e of document.querySelectorAll<HTMLElement>('button,label,[role=tab],span')) {
                const t = (e.children.length ? '' : e.textContent || '').trim(); const r = e.getBoundingClientRect();
                if (t && t.length <= 12 && /[\u4e00-\u9fff]/.test(t) && !(lang === 'ja' && /[\u3040-\u30ff]/.test(t)) && r.width > 0 && r.top < innerHeight && r.bottom > 0) untranslated.add(t);
              }
              /* 每個分頁都點一次再看（分頁文字是最常被擠爆的地方） */
              for (const tab of [...document.querySelectorAll<HTMLElement>('[role=tab],[data-creative-tab]')].slice(0, 8)) { click(tab); await sleep(500); for (const c of clipped()) found.push(`${tool}:${c}`); }
            } catch (e) { found.push(`${tool}:進不去（${(e as Error).message}）`); }
            qaSetLocale('zh-Hant'); await backHome(); await sleep(800);
          }
          const uniq = [...new Set(found)]; bad += uniq.length;
          if (untranslated.size) lines.push(`（${lang} 畫面上沒翻到的 ${untranslated.size} 個：${[...untranslated].slice(0, 60).join('、')}）`); untranslated.clear();
          lines.push(`${uniq.length ? '✗' : '✓'} ${lang}：被切掉 ${uniq.length} 處${uniq.length ? '：' + uniq.slice(0, 20).join('、') : ''}`);
        }
      } finally { qaSetLocale(undefined); }
      await sleep(4000);   // 最後一個工具的照片放掉需要一點時間，再讓外層量「回主頁後」的記憶體
      return { ok: bad === 0, detail: lines.join('；') };
    } },
    { id: 'collagePng', name: '創意拼圖：底圖＋去背 PNG', run: tool(TOOL_ENTRY.collage, async () => [...await photos(1), ...await photos(1, { w: 2000, h: 2000, png: true })], /拼下一張/, 1) },
    { id: 'editCollage', name: '編輯裡的拼圖：5 張＋無縫＋整體特效', run: tool(null, () => photos(5), /拼下一張/, 1, async () => {
      crumb('編輯拼圖壓測：開無縫'); await seamless(); crumb('編輯拼圖壓測：無縫開好');
      const objTab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null, stage = document.querySelector('[data-creative-stage]') as HTMLElement | null;
      if (!objTab || !stage) throw new Error('找不到物件分頁');
      click(objTab); await sleep(800); const rc = stage.getBoundingClientRect(); await tapAt(5, rc.top + 20); await sleep(1000);
      if (!(await tapText(/^特效$/))) throw new Error('找不到特效分頁');
      const c = document.querySelector('[data-fx-card="fxExposureSpill"]') as HTMLElement | null; if (!c) throw new Error('找不到整體特效卡'); crumb('編輯拼圖壓測：套整體特效'); click(c); await sleep(4000); crumb('編輯拼圖壓測：特效套好，接著存檔');
      const setting = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (setting) { click(setting); await sleep(1200); }
    }, { enter: pickInto('collage') }) },
    { id: 'layout20', name: '跨頁拼圖：20 張', run: tool(TOOL_ENTRY.layout, () => photos(20), /拼下一組/, 1) },
    { id: 'video', name: '影片匯出：創意拼圖 2 張', run: videoExport },
    { id: 'camera', name: '相機：觀景窗流暢度、快門延遲、RAW', run: cameraProfile },
    { id: 'cameraRecover', name: '相機：對焦自己恢復、被打斷自己回來、變焦平順、照片方向', run: cameraRecover },
    { id: 'bigLut', name: '匯入 80MB 的 129 階濾鏡檔：讀得進來、顏色對、畫面不卡、記憶體不會衝高；內建濾鏡 F20、F23 原生輸出跟濾鏡檔一樣', run: async () => {
      const lines: string[] = []; let ok = true; const say = (v: boolean, t: string) => { if (!v) ok = false; lines.push(`${v ? '✓' : '✗'} ${t}`); };
      const qa = await nativePlugin<any>('ABAIQA').catch(() => null), { importCustomLut, loadCustomLuts, removeCustomLut } = await import('./customLuts'), { fileSrc } = await import('./nativeBridge');
      let source: any, bytes = 0;
      if (qa?.bigCube) { const f = await qa.bigCube(); bytes = f.bytes; source = { name: 'qa.cube', url: fileSrc(f.path) }; }
      else { const n = 129, v = Array.from({ length: n }, (_, i) => [((i / 128) ** 2).toFixed(10), (1 - i / 128).toFixed(10)]), parts = [`LUT_3D_SIZE ${n}\n`]; for (let b = 0; b < n; b++) { let s = ''; for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) s += `${v[r][0]} ${v[g][1]} ${v[b][0]}\n`; parts.push(s); } source = new File(parts, 'qa.cube'); bytes = source.size; }
      const before = loadCustomLuts(), free0 = await memMB().catch(() => 0); let least = +free0 || 1e9, gap = 0, last = performance.now(), on = true; const watch = (t: number) => { gap = Math.max(gap, t - last); last = t; if (on) requestAnimationFrame(watch); }; requestAnimationFrame(watch);
      const mem = setInterval(() => { void memMB().then(v => { if (+v) least = Math.min(least, +v); }).catch(() => {}); }, 150), t0 = performance.now();
      try { const got = await importCustomLut(source, before), ms = performance.now() - t0; on = false; let worst = 0, i = 0; for (let b = 0; b < 64; b++) for (let g = 0; g < 64; g++) for (let r = 0; r < 64; r++) for (const v of [(r / 63) ** 2, 1 - g / 63, (b / 63) ** 2]) worst = Math.max(worst, Math.abs(got.data[i++] - v * 255));
        say(got.size === 64 && worst < 1, `${(bytes / 1e6).toFixed(0)}MB 的檔案 ${(ms / 1000).toFixed(1)} 秒讀完，跟原本的顏色最多差 ${worst.toFixed(2)}（滿分 255）`); say(gap < 120, `讀的時候畫面最長一格 ${gap.toFixed(0)} 毫秒`); if (+free0) say(+free0 - least < 150, `讀的時候多用 ${(+free0 - least).toFixed(0)}MB`);
        const left = await removeCustomLut(got.entry.id, loadCustomLuts()); say(left.length === before.length, '測試用的濾鏡已刪掉'); } catch (e: any) { say(false, `匯入失敗：${e?.message || e}`); }
      on = false; clearInterval(mem);
      const { loadCameraLut } = await import('./cameraLuts'); const img = await loadCameraLut('./luts/f24.png?v=2').catch(() => null); say(img?.naturalWidth === 512, 'F23 的濾鏡檔讀得到');
      for (const [id, url, name] of [['f24', './luts/f24.png?v=2', 'F23'], ['f25', './luts/f25.png?v=2', 'F24'], ['f21', './luts/f21.webp?v=3', 'F20']]) if (qa?.nativeRender) { try { // 存檔走原生整條輸出：要套得上，而且跟濾鏡檔的顏色一樣
        const img = await loadCameraLut(url);
        const { blobToNativeFile } = await import('./nativeImage'), { loadLut } = await import('./photoFx'); await loadLut(id, url, true);
        const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d', { willReadFrequently: true })!, m = g.createImageData(512, 512); for (let i = 0; i < 512 * 512; i++) { const x = i % 512, y = i >> 9; m.data.set([Math.round((x & 63) / 63 * 255), Math.round((y & 63) / 63 * 255), Math.round(((y >> 6) * 8 + (x >> 6)) / 63 * 255), 255], i * 4); } g.putImageData(m, 0, 0);
        const path = await blobToNativeFile(await new Promise<Blob>((r, j) => c.toBlob(b => b ? r(b) : j(Error('toBlob')), 'image/png')), 'png'), out = await qa.nativeRender({ path, fx: { lut: id, lutAmount: 100 } }), got = new Image(); got.src = fileSrc(out.path); await got.decode();
        g.drawImage(got, 0, 0, 512, 512); const a = g.getImageData(0, 0, 512, 512).data; g.drawImage(img!, 0, 0); const b = g.getImageData(0, 0, 512, 512).data; let sum = 0, worst = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) { const d = Math.abs(a[i] - b[i]); sum += d; worst = Math.max(worst, d); } const mean = sum / (512 * 512 * 3); say(mean < 1, `${name} 原生輸出跟濾鏡檔差：平均 ${mean.toFixed(2)}、最多 ${worst}（滿分 255）`); c.width = 0;
      } catch (e: any) { say(false, `${name} 原生輸出失敗：${e?.message || e}`); } }
      return { ok, detail: lines.join('；') }; } },
    { id: 'cameraBurst', name: '相機：連拍 5 張（濾鏡＋日期＋原始檔）、快門多快能再按、觀景窗不卡', run: cameraBurst },
    { id: 'cameraKeep', name: '相機：拍完立刻關掉也不會丟、小圖跟成品同構圖（橫拿、小框、前鏡頭）', run: cameraKeep },
    { id: 'camGlass', limitSec: 90, name: '相機：柔光、朦朧、右下角按鈕是原生玻璃（大小位置不變、按得到、會跟著轉、不殘留）', run: async (): Promise<StepOut> => {
      const { nativeCamera } = await import('./nativeCamera'); if (!(await (await nativeCamera() as any)?.available?.().catch(() => null))?.available) return { ok: true, skipped: true, detail: '沒有可用的相機' };
      const { camGlass, overGone } = await import('./nativeQAOver'); const lines: string[] = []; let ok = true; const say = (g: boolean, t: string) => { if (!g) ok = false; lines.push(`${g ? '✓' : '✗'} ${t}`); }, back = async () => { const b = document.querySelector('button[aria-label="返回主頁"]') as HTMLElement | null; if (b) { click(b); await sleep(1500); } };
      try { click((await waitFor(() => document.querySelector('[data-home-tile="camera"]') as HTMLElement | null, 15000, '主頁的相機按鈕'))!); await waitFor(() => document.querySelector('button[aria-label="拍照"]'), 15000, '快門'); await sleep(2000); await camGlass(say, sleep); await back(); await overGone(say, sleep, 'cam-looks', '回到主頁'); }
      catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e).slice(0, 160)}`); } finally { await back(); }
      return { ok, detail: lines.join('；') }; } },
    { id: 'cameraUI', name: '相機：從主頁進去真的按快門、拍完馬上離開', run: cameraUI },
    { id: 'realRaw', name: '真實 RAW：單張修圖＋濾鏡＋特效', run: needAssets(RAW_RE, ' RAW', tool(TOOL_ENTRY.edit, () => real(RAW_RE, 1), /修下一張/, 1, filterAndFx)) },
    { id: 'realRawBatch', name: '真實 RAW：批量（最多 10 張）', run: needAssets(RAW_RE, ' RAW', async () => { const n = (await assets()).filter(usable(RAW_RE)).slice(0, 10).length; return tool(TOOL_ENTRY.edit, () => real(RAW_RE, 10), /修下一張/, n, async () => { await tapText(/^F5$/); })(); }) },
    { id: 'realVideoCollage', name: '真實影片：創意拼圖（影片當底＋一張照片）存影片', run: needAssets(VIDEO_RE, '影片', realMedia(TOOL_ENTRY.collage, async () => [...await real(VIDEO_RE, 1), ...await real(PHOTO_RE, 1)], true)) },
    /* 12/25 存完影片離開後再開別的影片工具會慢格：成品頁那支有聲音的影片要真的關掉（電腦上也跑得到） */
    { id: 'videoLeave', name: '跨頁拼圖存影片後離開：影片全部關掉、主頁不慢', run: realMedia(TOOL_ENTRY.layout, async () => [...await soundClips(1), ...await photos(2)], true) },
    { id: 'realVideoLayout', name: '真實影片：跨頁拼圖（影片＋照片）存檔', run: needAssets(VIDEO_RE, '影片', realMedia(TOOL_ENTRY.layout, async () => [...await real(VIDEO_RE, 1), ...await real(PHOTO_RE, 2)], true)) },
    { id: 'tuneEditCollage', name: '流暢度：編輯裡的拼圖，單張照片拖調節', run: photoTune(pickInto('collage')) },
    /* 12/10 使用者回報：拼圖導入照片的第一秒預覽畫面閃一下。畫面一出現就開始逐格錄影 2.5 秒 */
    /* 12/12：原尺寸重建（大圖存檔）要保留原圖透明度；以前 applyStrip 寫死 255、透明檢查放在它後面永遠查不到 */
    { id: 'fullResAlpha', name: '大圖存檔：原尺寸重建保留透明、不透明照片結果不變', run: async (): Promise<StepOut> => {
      const { buildTransfer, applyStrip } = await import('./fullResExport');
      const pw = 64, ph = 64, W = 160, H = 160;
      const D = new Uint8ClampedArray(pw * ph * 4);
      for (let i = 0; i < pw * ph; i++) { D[i * 4] = (i * 7) & 255; D[i * 4 + 1] = (i * 3) & 255; D[i * 4 + 2] = 128; D[i * 4 + 3] = 255; }
      const T = buildTransfer(D.slice(), D, pw, ph);
      const O = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; O[o] = x; O[o + 1] = y; O[o + 2] = 90; O[o + 3] = x < W / 2 ? 0 : x < W * 3 / 4 ? 128 : 255; }
      const src = O.slice();
      applyStrip(T, O, W, H, 0, H);
      let badA = 0, maxD = 0;
      for (let i = 0; i < W * H; i++) { if (O[i * 4 + 3] !== src[i * 4 + 3]) badA++; for (let c = 0; c < 3; c++) maxD = Math.max(maxD, Math.abs(O[i * 4 + c] - src[i * 4 + c])); }
      /* 顏色差只記錄：這張測試圖的工作尺寸不是原圖縮小來的，重建本來就不會還原（真實照片的細節保留另外量） */
      return { ok: badA === 0, detail: `${badA === 0 ? '✓' : '✗'} 透明度跟原圖不同的像素 ${badA} 個（要 0）；（沒套效果時顏色最大差 ${maxD}，只記錄）` };
    } },
    /* 12/12：原尺寸重建要保留細節（eps 16→1）。仿照片的紋理（漸層＋細雜訊＋銳利邊），工作尺寸＝原圖面積平均縮到 0.577 倍、沒套效果 */
    { id: 'fullResDetail', name: '大圖存檔：原尺寸重建保留細節（沒套效果時要跟原圖幾乎一樣）', run: async (): Promise<StepOut> => {
      const { buildTransfer, applyStrip } = await import('./fullResExport');
      const W = 600, H = 600, k = 0.577, pw = Math.round(W * k), ph = Math.round(H * k);
      const O = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4, n = 18 * Math.sin(x / 2.3) * Math.cos(y / 3.1);   // 週期約 15～20 像素的紋理（真實照片細節的尺度）
        O[o] = 60 + x / 5 + n; O[o + 1] = (x > 280 && x < 320 ? 200 : 80) + n / 2; O[o + 2] = 40 + y / 4 + n; O[o + 3] = 255; }
      const D = new Uint8ClampedArray(pw * ph * 4);
      for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const x0 = x / k, x1 = (x + 1) / k, y0 = y / k, y1 = (y + 1) / k;
        for (let c = 0; c < 4; c++) { let s = 0, n = 0; for (let yy = Math.floor(y0); yy < Math.ceil(y1); yy++) for (let xx = Math.floor(x0); xx < Math.ceil(x1); xx++) { s += O[(Math.min(H - 1, yy) * W + Math.min(W - 1, xx)) * 4 + c]; n++; } D[(y * pw + x) * 4 + c] = s / n; } }
      const hp = (A: Uint8ClampedArray) => { let e = 0; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const o = (y * W + x) * 4 + 1; const l = 4 * A[o] - A[o - 4] - A[o + 4] - A[o - W * 4] - A[o + W * 4]; e += l * l; } return e; };
      const out = O.slice(); applyStrip(buildTransfer(D.slice(), D, pw, ph), out, W, H, 0, H);
      let se = 0; for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) { const d = out[i * 4 + c] - O[i * 4 + c]; se += d * d; }
      const psnr = 10 * Math.log10(65025 / Math.max(1e-9, se / (W * H * 3))), keep = Math.sqrt(hp(out) / hp(O)) * 100;
      const ok = keep >= 98.5 && psnr >= 60;   // 舊參數 95.5%／53dB、新參數 99.6%／70dB
      return { ok, detail: `${keep >= 98.5 ? '✓' : '✗'} 細節保留 ${keep.toFixed(1)}%（要 ≥98.5）；${psnr >= 60 ? '✓' : '✗'} 跟原圖 PSNR ${psnr.toFixed(1)}dB（要 ≥60）` };
    } },
    /* 12/12：人像／仿色工作室的大照片存檔（導向上採樣）改原生做（ABAIPipeline.transferFullRes，同一套算法）。
       同一張 2400 萬像素照片、同一組 P／D（工作尺寸 1/2，加了調色和細紋理），原生做一次、強制網頁做一次：
       要真的走原生、縮小比整體顏色平均差 ≤1、中間原尺寸一塊（看細節和殘差）平均差 ≤2、存完記憶體不能留大塊 */
    { id: 'transferNative', name: '人像／仿色大照片存檔：原生導向上採樣 vs 網頁（2400 萬像素）', run: async (): Promise<StepOut> => {
      const { fullResFromProcessed, originalAt } = await import('./fullResExport');
      const W = 6000, H = 4000, pw = 3000, ph = 2000;
      const f = (await photos(1, { w: W, h: H }))[0];
      const url = URL.createObjectURL(f);
      const urls: string[] = [url];
      const read = async (u: string) => {
        const im = new Image(); im.src = u; await im.decode();
        const c = document.createElement('canvas'); c.width = 600; c.height = 400; const g = c.getContext('2d', { willReadFrequently: true })!;
        g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 600, 400); const small = g.getImageData(0, 0, 600, 400).data;
        c.width = 480; c.height = 360; g.drawImage(im, W / 2 - 240, H / 2 - 180, 480, 360, 0, 0, 480, 360); const crop = g.getImageData(0, 0, 480, 360).data;
        c.width = c.height = 0; im.src = ''; return { small, crop };
      };
      const diff = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let s = 0, m = 0, n = 0; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const d = Math.abs(a[i + c] - b[i + c]); s += d; n++; if (d > m) m = d; } return { mean: s / n, max: m }; };
      try {
        const img = new Image(); img.src = url; await img.decode();
        const D = originalAt(img, pw, ph), P = new Uint8ClampedArray(D.length);
        for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const o = (y * pw + x) * 4, t = ((x * 7 + y * 13) % 17) - 8;
          P[o] = D[o] * 1.1 + 12 + t; P[o + 1] = D[o + 1] * 0.95 + t; P[o + 2] = D[o + 2] * 0.85 + 6 + t; P[o + 3] = 255; }
        const t0 = performance.now();
        (globalThis as any).__abaiForceWebTransfer = false;
        const un = await fullResFromProcessed(img, P, D, pw, ph, 'image/jpeg'); const rn = (globalThis as any).__abaiLastTransfer; const tn = (performance.now() - t0) / 1000;
        if (un) urls.push(un);
        const mem0 = heapTraceMB();
        const t1 = performance.now();
        (globalThis as any).__abaiForceWebTransfer = true;
        const uw = await fullResFromProcessed(img, P, D, pw, ph, 'image/jpeg'); const tw = (performance.now() - t1) / 1000;
        (globalThis as any).__abaiForceWebTransfer = false;
        if (uw) urls.push(uw);
        img.src = '';
        if (!un || !uw) return { ok: false, detail: `沒有成品（原生 ${!!un}、網頁 ${!!uw}）` };
        const a = await read(un), b = await read(uw);
        const s = diff(a.small, b.small), c = diff(a.crop, b.crop);
        const ok = rn === 'native' && s.mean <= 1 && c.mean <= 2;
        return { ok, detail: `${rn === 'native' ? '✓ 走原生' : `✗ 沒走原生（${rn}）`} ${tn.toFixed(1)} 秒（網頁 ${tw.toFixed(1)} 秒）；${s.mean <= 1 ? '✓' : '✗'} 整體平均差 ${s.mean.toFixed(2)}、最大 ${s.max}；${c.mean <= 2 ? '✓' : '✗'} 原尺寸中間一塊平均差 ${c.mean.toFixed(2)}、最大 ${c.max}；JS 大塊 ${mem0}MB` };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` }; }
      finally { delete (globalThis as any).__abaiForceWebTransfer; for (const u of urls) URL.revokeObjectURL(u); }
    } },
    { id: 'collageImportFlash', name: '拼圖導入照片：第一秒畫面不閃（逐格錄影）', run: async (): Promise<StepOut> => {
      const f = await photos(5); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true;
      try {
        pickInto('collage')(f);
        let st: HTMLElement | null = null; const t0 = performance.now();
        while (!st && performance.now() - t0 < 20000) { st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) await new Promise(res => requestAnimationFrame(res)); }
        if (!st) return { ok: false, detail: '找不到畫面' };
        /* 12/14 實機：拼圖畫面元素一出現就開錄，但那時全螢幕「匯入中」轉圈（BusySpinner）還蓋著 → 整段 99% 黑、把轉圈當成「照片整片不見」。
           等轉圈收掉（使用者第一眼看到照片的那一刻）才開錄 */
        { const t1 = performance.now(); while (performance.now() - t1 < 30000 && [...document.querySelectorAll('[role="status"]')].some(e => (e as HTMLElement).getBoundingClientRect().width > 0)) await new Promise(res => requestAnimationFrame(res)); }
        (window as any).__abaiFilmLog = []; const on = await filmStart(st);
        await sleep(2500);
        const film = on ? await filmStop() : null;
        /* 12/11：整段錄影每一格都 >95% 是黑的 = 錄影沒拍到畫面（導入時原生層還在建立，錄影抓不到 Metal），不拿來判定；使用者實機確認不閃 */
        if (film && film.n >= 4 && Math.min(...film.dark) > 0.95) lines.push(`（導入照片第一秒：錄影整段 ${(Math.min(...film.dark) * 100).toFixed(0)}% 以上是黑的，沒拍到畫面，不判定）`);
        else if (on && !filmJudge('導入照片第一秒', 'pan', film, lines)) ok = false;
        if (!on) lines.push('（沒有錄影）');
        const ev = (((window as any).__abaiFilmLog || []) as { t: number; ev: string }[]).map(e => `${e.ev}@${Math.round(e.t - t0)}`).slice(0, 30).join(' ');
        lines.push(`（時間軸：${ev}）`); (window as any).__abaiFilmLog = null;
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/12 使用者回報：從動畫頁離開到其他頁時預覽跳一下（第一格還帶著動畫最後一格的狀態）；
       逐格錄影離開的那一段，有閃一下／突然黑一塊就算失敗 */
    /* 12/22：上層物件（遮罩、圖案、文字、貼圖）停著時由原生顯示、一編輯就換回網頁。真螢幕錄影抓到換回網頁那一瞬間有一格整個不見
       → 專門反覆換手：拖一下圖形、放開、停到換回原生，共 12 次，全程錄真正的螢幕，一格都不能少 */
    { id: 'collageOverlaySwap', name: '創意拼圖上層物件反覆換手：一格都不閃（真螢幕錄影）', run: async (): Promise<StepOut> => {
      const f = await photos(1); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any; let qr: any = null, on = false;
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口'));
        const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        if (!(await g.__abaiCollageAddMany?.())) return { ok: false, detail: '上層物件放不上去' }; await sleep(2500);
        const nApi: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null); await nApi?.gestureStat?.().catch(() => null);
        qr = await nativePlugin<any>('ABAIQA').catch(() => null);
        on = await recBegin(qr);
        if (!on) return { ok: false, detail: '真螢幕錄影沒開成，這一項沒有測到' };
        const cv = () => st.querySelector('canvas') as HTMLCanvasElement, hidden = () => parseFloat(cv().style.opacity || '1') < .5, raf = () => new Promise<number>(r => requestAnimationFrame(r));
        const pe = (type: string, x: number, y: number) => cv().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: 41, isPrimary: true }));
        let toWeb = 0, toNative = 0, stuck = 0, dx = 0;
        for (let i = 0; i < 12; i++) {
          const b = cv().getBoundingClientRect(), x = b.left + b.width * .64 + dx, y = b.top + b.height * .57, d = i % 2 ? -14 : 14;
          const was = hidden(); pe('pointerdown', x, y); await raf();
          for (let k = 1; k <= 5; k++) { pe('pointermove', x + d * k / 5, y); await raf(); }
          if (was && !hidden()) toWeb++; pe('pointerup', x + d, y); dx += d;
          const t0 = performance.now(); while (!hidden() && performance.now() - t0 < 2500) await sleep(40);
          if (hidden()) toNative++; else stuck++; await sleep(160);
        }
        const v = await recEnd(qr, 'swap', { area: recArea(st) }), sp = (v?.spikes ?? []) as any[]; on = false;
        const gs: any = await nApi?.gestureStat?.().catch(() => null);
        if (!v?.n || sp.length) ok = false;
        { const f = recFlashes(v, true); if (!f.ok) ok = false; lines.push(f.text); }
        lines.push(!v?.n ? '✗ 真螢幕錄影沒錄到畫面' : `${sp.length ? '✗' : '✓'} 真螢幕錄影：${v.n} 格／${Math.round(v.ms)}ms，單格異常 ${sp.length} 格${sp.length ? '：' + sp.slice(0, 8).map(x => `第 ${x.i} 格 ${x.ms}ms（前 ${x.a}／後 ${x.b}／前後 ${x.c}）`).join('、') : ''}（畫面存成 rec-swap-*）`);
        const enough = toWeb >= 10 && toNative >= 10; if (!enough || stuck) ok = false;
        lines.push(`${enough && !stuck ? '✓' : '✗'} 換手次數：換回網頁 ${toWeb} 次、換成原生 ${toNative} 次（各要 10 次以上）、沒換成 ${stuck} 次；同一格交接 ${gs?.ovTheme ?? 0} 次、保底 ${gs?.ovFallback ?? 0} 次`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      finally { if (on) await recEnd(qr, 'swap'); }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/22：第一次加毛玻璃／馬賽克這類「會取樣底下」的遮罩時，整張照片改由網頁畫。以前原生那層先收掉、網頁還沒上屏，中間黑幾格。
       真螢幕錄影：加上去、復原、再加，共 3 次，任何一格都不能突然黑掉、也不能閃一下 */
    { id: 'collageGlassSwap', name: '創意拼圖加毛玻璃、馬賽克再復原：換人畫照片的那一刻不黑、不閃（真螢幕錄影）', limitSec: 150, run: async (): Promise<StepOut> => {
      const f = await photos(3); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any; let qr: any = null, on = false;
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口'));
        const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        click(await waitFor(() => document.querySelector<HTMLElement>('[data-creative-tab="add"]'), 8000, '新增分頁')); await sleep(700);
        const sub = findButton(/新增貼圖/); if (sub) { click(sub); await sleep(900); }
        qr = await nativePlugin<any>('ABAIQA').catch(() => null); on = await recBegin(qr);
        if (!on) return { ok: false, detail: '真螢幕錄影沒開成，這一項沒有測到' };
        const who = () => g.__abaiLayerWhy ? '網頁' : '原生', seen: string[] = [who()]; let undone = 0;
        for (const name of ['方形毛玻璃', '方形馬賽克', '方形玻璃磚']) {
          click(await waitFor(() => Array.from(document.querySelectorAll<HTMLElement>('button[aria-label]')).find(b => b.getAttribute('aria-label') === name) ?? null, 8000, name)); await sleep(1500); seen.push(who());
          const undo = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(b => /復原|上一步/.test(b.getAttribute('aria-label') || b.title || '') && !b.disabled); if (undo) { click(undo); undone++; } await sleep(1500); seen.push(who());
        }
        const v = await recEnd(qr, 'glassswap', { area: recArea(st) }), sp = (v?.spikes ?? []) as any[]; on = false; if (!v?.n || sp.length) ok = false;
        lines.push(!v?.n ? '✗ 真螢幕錄影沒錄到畫面' : `${sp.length ? '✗' : '✓'} 真螢幕錄影：${v.n} 格／${Math.round(v.ms)}ms，閃黑或單格異常 ${sp.length} 格${sp.length ? '：' + sp.slice(0, 8).map(x => `第 ${x.i} 格 ${x.ms}ms（前 ${x.a}／後 ${x.b}／${x.black ? '這格全黑比例 ' : '前後 '}${x.c}）`).join('、') : ''}（畫面存成 rec-glassswap-*）`);
        { const f = recFlashes(v); if (!f.ok) ok = false; lines.push(f.text); }
        const swapped = seen.filter((w, i) => i && w !== seen[i - 1]).length; if (swapped < 6 || undone < 3) ok = false;
        lines.push(`${swapped < 6 || undone < 3 ? '✗' : '✓'} 照片換人畫 ${swapped} 次（${seen.join('→')}；要 6 次）、復原 ${undone} 次`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      finally { if (on) await recEnd(qr, 'glassswap'); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'collageSwitch', limitSec: 240, name: '創意拼圖切換比例：每樣東西自己走到新位置，畫面上永遠只有一張（不疊影）；切換排版：沒有動畫、不閃，直接換；連按、半路碰畫面、上一步都對', run: async (): Promise<StepOut> => {
      const f = await photos(1); (window as any).__abaiQAFiles = () => f; const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        const g = window as any, api: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null), qr: any = await nativePlugin<any>('ABAIQA').catch(() => null);
        if (!(await g.__abaiCollageAddMany?.())) say(false, '上層物件放不上去'); click(document.querySelector('[data-creative-tab="setting"]')!); await sleep(2500);
        const ratio = (i: number) => document.querySelectorAll<HTMLElement>('[data-photo-ratio-control] button')[i], lay = (n: string) => document.querySelector<HTMLElement>(`[aria-label="${n === 'full' ? '滿版' : `遮罩排版 ${n}`}"]`)!, cv = () => st.querySelector('canvas') as HTMLCanvasElement;
        const frame = () => { const r = cv().getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }, near = (a: number[], b: number[], t = 1.5) => a.every((v, i) => Math.abs(v - b[i]) < t);
        /** 網頁那張有沒有洞（有洞＝照片還在另一層畫 → 會分開、疊影） */
        const sm = document.createElement('canvas'); sm.width = sm.height = 32; const sg = sm.getContext('2d', { willReadFrequently: true })!;
        const holes = () => { sg.globalCompositeOperation = 'copy'; sg.drawImage(cv(), 0, 0, 32, 32); const d = sg.getImageData(0, 0, 32, 32).data; let n = 0; for (let y = 2; y < 30; y++) for (let x = 2; x < 30; x++) if (d[(y * 32 + x) * 4 + 3] < 250) n++; return n; };
        g.__abaiSwitch = []; await api?.morph?.({ do: 'stat', reset: true }); const real = await recBegin(qr), gaps: number[] = [];
        /* ① 比例：按下就動、一格一格走過去；途中沒有蓋任何舊圖，照片、色塊、圖案都在同一張上 */
        const runs: { label: string; from: number; to: number }[] = [];
        /* 原生那條：畫面由系統的圖層一格一格走，網頁只在底下換新版面 → 看原生回報的「整張現在在哪」：一直往前走、不往回、走完剛好停在網頁的新位置 */
        const nativeRuns: number[] = [], rideRatio = async (label: string, b: HTMLElement) => { const pressed = Date.now(), n = g.__abaiSwitch.length, was = frame(), sb = st.getBoundingClientRect(), seen: { at: number; page: number[] }[] = []; click(b); const t0 = performance.now(); let peek = 0;
          while (performance.now() - t0 < 2500 && g.__abaiSwitch.length === n) { const s = await api?.morph?.({ do: 'stat' }); if (s?.riding && s.page?.length === 4) seen.push({ at: s.at, page: s.page }); peek = Math.max(peek, s?.layers ?? 0); await sleep(8); }
          const log = g.__abaiSwitch[n]; await sleep(900); runs.push({ label, from: pressed, to: Date.now() - 300 }); const now = frame(), home = [now[0] - sb.left, now[1] - sb.top, now[2], now[3]], total = Math.max(...now.map((v, k) => Math.abs(v - was[k]))), k = now.map((v, i) => Math.abs(v - was[i])).indexOf(total), dir = Math.sign(now[k] - was[k]);
          let back = 0; for (let i = 1; i < seen.length; i++) if ((seen[i].page[k] - seen[i - 1].page[k]) * dir < -.6) back++; const end = seen.filter(s => s.at >= .9999).pop(), left = await api?.morph?.({ do: 'stat' }); if (log?.start) nativeRuns.push(log.start);
          say(log?.kind === '比例' && log.by === '原生' && log.start < 260 && log.wait < 1600 && seen.length > 8 && !back && !left?.active && (!end || near(end.page, home, .7)), `${label}：${log?.kind ?? '沒有過渡'}${log?.by ? `（${log.by}）` : `（不是原生：${g.__abaiRatioWhy || log?.why || '不明'}）`}、按下 ${log?.start ?? '?'}ms 開始動（原生備圖 ${log?.prep ?? '?'}ms）、${peek} 個圖層、看了 ${seen.length} 次往回 ${back} 次、全程 ${total.toFixed(0)} 點、${end ? `停的位置跟新版面差 ${Math.max(...end.page.map((v, i) => Math.abs(v - home[i]))).toFixed(2)} 點` : '沒看到停的那刻'}、${log?.wait ?? '?'}ms 收完${left?.active ? '、還蓋著' : ''}`);
        };
        const morphRatio = async (label: string, b: HTMLElement, probe = false) => { const pressed = Date.now();
          const was = frame(), n = g.__abaiSwitch.length, seen: number[][] = [], wide = new Set<string>(); let split = 0, covered = 0, checked = 0, last = 0; click(b); const t0 = performance.now(), first = { ms: 0 };
          while (performance.now() - t0 < 1500 && g.__abaiSwitch.length === n) {
            const t = await new Promise<number>(r => requestAnimationFrame(r)); const now = frame(); seen.push(now); if (first.ms && g.__abaiSwitch.length === n) wide.add((cv().parentElement as HTMLElement).style.width); if (!first.ms && !near(now, was, .5)) first.ms = performance.now() - t0; if (last && !probe && first.ms) gaps.push(t - last); last = t;
            if (probe && g.__abaiSwitch.length === n && seen.length > 1) { checked++; if (holes() || parseFloat(cv().style.opacity || '1') < .5) split++; if ((await api?.morph?.({ do: 'stat' }))?.active) covered++; }
          }
          runs.push({ label, from: pressed, to: Date.now() + 60 }); const log = g.__abaiSwitch[n]; const end = frame(); await sleep(900); const now = frame(); let step = 0, back = 0; const total = Math.max(...now.map((v, k) => Math.abs(v - was[k]))), axis = now.map((v, k) => Math.abs(v - was[k])).indexOf(total), dir = Math.sign(now[axis] - was[axis]);
          for (let i = 1; i < seen.length; i++) { step = Math.max(step, ...seen[i].map((v, k) => Math.abs(v - seen[i - 1][k]))); if ((seen[i][axis] - seen[i - 1][axis]) * dir < -.6) back++; }
          say(log?.kind === '比例' && log.frames > (probe ? 5 : 14) && !back && near(end, now, .6) && wide.size === 1 && !split && !covered && (probe || step < Math.max(8, total * .3)), `${label}：${log?.kind ?? '沒有過渡'} ${log?.ms ?? '?'}ms 畫了 ${log?.frames ?? 0} 格、按下 ${first.ms.toFixed(0)}ms 開始動、最大一步 ${step.toFixed(0)}／全程 ${total.toFixed(0)} 點、往回跳 ${back} 次${probe ? `、途中查 ${checked} 次：照片在別層 ${split}、蓋著舊圖 ${covered}` : ''}、每格重畫最久 ${log?.cost ?? '?'}ms${wide.size === 1 ? '' : `、途中重新排版 ${wide.size} 種大小（會抖）`}`);
        };
        /* ② 排版：備好才換，中間沒有任何過渡的樣子 */
        const jump = async (label: string, b: HTMLElement) => {
          const was = frame(), n = g.__abaiSwitch.length, seen: number[][] = []; click(b); const t0 = performance.now(); let after = 0;
          while (performance.now() - t0 < 1800) { await new Promise(r => requestAnimationFrame(r)); seen.push(frame()); if (g.__abaiSwitch.length > n && ++after > 6) break; }
          await sleep(500); const now = frame(), log = g.__abaiSwitch[n], mid = seen.filter(v => !near(v, was) && !near(v, now)).length;
          say(log?.kind === '備好才換' && log.wait < 500 && !mid && !(await api?.morph?.({ do: 'stat' }))?.active, `${label}：${log?.kind ?? '沒紀錄'}${log?.why ? `（${log.why}）` : ''}、按下後 ${log?.wait ?? '?'}ms 換好、中間的樣子 ${mid} 格`);
        };
        await rideRatio('比例 1', ratio(1)); await rideRatio('比例 2', ratio(2)); await jump('排版 左', lay('mask-left')); await rideRatio('排版左＋比例 3', ratio(3)); await jump('排版 下', lay('mask-bottom')); await rideRatio('排版下＋比例 1', ratio(1)); await jump('四周包圍', lay('mask-around')); await rideRatio('四周包圍＋比例 4', ratio(4)); await jump('滿版', lay('full')); await rideRatio('滿版＋比例 1', ratio(1)); await jump('排版 右', lay('mask-right')); await rideRatio('排版右＋比例 2', ratio(2));
        nativeRuns.sort((a, b) => a - b); lines.push(`（原生那條按下到開始動：中間值 ${nativeRuns[nativeRuns.length >> 1] ?? '?'}ms、最久 ${nativeRuns[nativeRuns.length - 1] ?? '?'}ms）`);
        /* 12/30：圖案會發光的也改由原生動（光自己一個圖層，墊在圖案底下）→ 跟其他作品同一個標準 */
        g.__abaiCollageSetGlow?.(50); await sleep(1500); await rideRatio('發光＋比例 1', ratio(1)); await rideRatio('發光＋比例 3', ratio(3)); await rideRatio('發光＋比例 2', ratio(2)); g.__abaiCollageSetGlow?.(0); await sleep(1800);
        /* 12/30：圖案連線、連線又發光也改由原生動 */
        g.__abaiCollageSetLink?.(true); await sleep(1500); await rideRatio('連線＋比例 1', ratio(1)); await rideRatio('連線＋比例 3', ratio(3)); g.__abaiCollageSetGlow?.(50); await sleep(1500); await rideRatio('連線又發光＋比例 2', ratio(2)); await rideRatio('連線又發光＋比例 1', ratio(1)); g.__abaiCollageSetGlow?.(0); g.__abaiCollageSetLink?.(false); await sleep(1800);
        /* 12/30：格紋（有轉角度）、照片遮罩（含連線）也改由原生動 */
        g.__abaiCollageSetPattern?.('gingham', 'g30'); await sleep(1500); await rideRatio('格紋＋比例 2', ratio(2)); await rideRatio('格紋＋比例 3', ratio(3)); g.__abaiCollageSetPattern?.('none');
        { const im = new Image(); im.src = URL.createObjectURL(f[0]); await im.decode(); g.__abaiCollageSetMaskPhoto?.(im); g.__abaiCollageSetLink?.(true); await sleep(2000); await rideRatio('照片遮罩＋連線＋比例 1', ratio(1)); await rideRatio('照片遮罩＋連線＋比例 2', ratio(2)); g.__abaiCollageSetLink?.(false); g.__abaiCollageSetMaskPhoto?.(null); await sleep(1800); const u = im.src; im.removeAttribute('src'); URL.revokeObjectURL(u); }
        /* 12/30：物件壓在圖案底下也改由原生動；還由網頁每格重畫的（全部照片特效…）：照原本的標準 */
        g.__abaiCollageSetBelow?.(true); await sleep(1500); await rideRatio('物件在圖案底下＋比例 2', ratio(2)); await rideRatio('物件在圖案底下＋比例 3', ratio(3)); await rideRatio('物件在圖案底下＋比例 2 再一次', ratio(2)); g.__abaiCollageSetBelow?.(false); await sleep(1800);
        await g.__abaiCollageSetPhotoFx?.(null, false, { grain: 30 }); await sleep(2500); await morphRatio('全部照片特效（網頁畫）＋比例 1', ratio(1)); await morphRatio('全部照片特效（網頁畫）＋比例 3', ratio(3), true); await morphRatio('全部照片特效（網頁畫）＋比例 2', ratio(2)); await g.__abaiCollageSetPhotoFx?.({}, false, null); await sleep(2500);
        if (real) { const v = await recEnd(qr, 'switch', { area: recArea(st), oneBox: true }), sp = (v?.spikes ?? []) as any[]; { const o = recOneBox(v); say(o.ok, o.text); }
          /* 比例動畫正在走的那半秒，每一塊本來就一直變：照「移動中」的規則判（佔 12% 以上才算閃）。原生只看整張平均動多少，畫面素的時候會誤以為沒在動。其他時間一塊都不准閃 */
          for (const f of (v?.flashes ?? []) as any[]) { const at = (v.wall ?? 0) + f.ms, on = v.wall ? runs.find(q => at >= q.from && at <= q.to) : undefined; if (on) f.moving = true; f.when = on ? `${on.label}開始後 ${Math.round(at - on.from)}ms` : '不在動畫中'; }
          const fl = recFlashes(v); say(fl.ok, fl.text.slice(2)); if (v?.flashes?.length) lines.push(`（閃的時間：${(v.flashes as any[]).slice(0, 8).map(f => `第 ${f.i} 格 ${f.when}`).join('、')}）`); say(!!v?.n && !sp.length, `真螢幕錄影 ${v?.n ?? 0} 格：單格異常 ${sp.length} 格${sp.slice(0, 5).map(x => `、第 ${x.i} 格 ${x.ms}ms`).join('')}`); } else lines.push(`（真螢幕錄影沒開成：${recWhy}，閃爍沒有檢查到）`);
        const real2 = await recBegin(qr);
        /* ③ 連續快按：接著現在的樣子走，最後停在最後按的那個 */
        await api?.morph?.({ do: 'stat', reset: true }); let leap = 0, looks = 0, prev: number[] | null = null, prevT = 0, watch = true; const spy = async () => { while (watch) { const s = await api?.morph?.({ do: 'stat' }), t = performance.now(), q = s?.riding && s.page?.length === 4 ? s.page as number[] : null; if (q) looks++; if (q && prev && t - prevT < 40) leap = Math.max(leap, ...q.map((v, k) => Math.abs(v - prev![k]))); if (q || !s?.riding) { prev = q; prevT = t; } await sleep(4); } }; void spy();
        for (const [i, ms] of [[1, 90], [2, 130], [3, 60], [4, 200], [1, 40], [0, 160], [3, 0]] as [number, number][]) { click(ratio(i)); await sleep(ms); } await sleep(1600); watch = false; const chain = await api?.morph?.({ do: 'stat' });
        say((chain?.turns ?? 0) >= 2 && looks > 10 && leap < 90 && !chain?.active && ratio(3).className.includes('bg-white'), `連續快按 7 下比例：原生走了 ${chain?.rides ?? 0} 趟、半路接著走 ${chain?.turns ?? 0} 次、看了 ${looks} 次相鄰最多差 ${leap.toFixed(0)} 點、停在最後按的${chain?.active ? '、還蓋著' : ''}`);
        for (const [b, ms] of [[ratio(1), 120], [lay('mask-top'), 80], [ratio(4), 60], [lay('mask-right'), 200], [ratio(2), 0]] as [HTMLElement, number][]) { click(b); await sleep(ms); } await sleep(1800); let s = await api?.morph?.({ do: 'stat' }); say(!s?.active && ratio(2).className.includes('bg-white'), `比例、排版交錯快按：最後${s?.active ? '還蓋著舊圖' : '收乾淨'}`);
        /* ④ 上一步 */
        const un = document.querySelector<HTMLElement>('[aria-label="上一步"],[aria-label="復原"],[title="復原"]'); if (un) await jump('上一步', un); else lines.push('（找不到上一步的按鈕，跳過）');
        if (real2) { const v = await recEnd(qr, 'switch2', { area: recArea(st), oneBox: true }), sp = (v?.spikes ?? []) as any[]; { const o = recOneBox(v); say(o.ok, `連按：${o.text}`); } say(!!v?.n && !sp.length, `連按時真螢幕錄影 ${v?.n ?? 0} 格：單格異常 ${sp.length} 格${sp.slice(0, 5).map(x => `、第 ${x.i} 格 ${x.ms}ms`).join('')}`); lines.push(`（連按來回切，同一塊本來就會變過去又變回來，區塊只供參考：${recFlashes(v).text.slice(2, 160)}）`); }
        gaps.sort((a, b) => a - b); const p90 = gaps[Math.floor(gaps.length * .9)] ?? 0; say(gaps.length > 25 && p90 <= 25, `網頁畫的比例動畫每格中間值 ${(gaps[gaps.length >> 1] ?? 0).toFixed(1)}ms、p90 ${p90.toFixed(1)}ms、最慢 ${(gaps[gaps.length - 1] ?? 0).toFixed(0)}ms（${gaps.length} 格）`);
        /* ⑤ 半路碰畫面：立刻到定位 */
        click(ratio(1)); await sleep(150); const r = st.getBoundingClientRect(), at = { bubbles: true, pointerId: 77, pointerType: 'touch', clientX: r.left + 8, clientY: r.top + 8 };
        st.dispatchEvent(new PointerEvent('pointerdown', at)); const cut = frame(); await sleep(40); st.dispatchEvent(new PointerEvent('pointerup', at)); await sleep(900); say(near(cut, frame(), .6), '半路碰畫面：那一刻就到定位，之後沒有再動');
        /* ⑥ 停好後交回原生，跟動畫最後一格一樣 */
        await sleep(900); { const gs: any = await api?.gestureStat?.().catch(() => null); /* 比例動畫已經是原生圖層自己走，只有「全部照片特效」那三趟還由網頁畫、才需要蓋：一趟要蓋一次、掀一次 */ say(!gs?.veiled && (gs?.veilOn ?? 0) >= 3 && gs.veilOn === gs.veilOff, `動畫中蓋住底下那張原生照片：蓋上 ${gs?.veilOn ?? 0} 次、掀開 ${gs?.veilOff ?? 0} 次、現在${gs?.veiled ? '還蓋著' : '沒有蓋著'}`); }
        const now = g.__abaiLiftNow?.(); say(now?.side === 'native' && now.seq === now.ack && parseFloat(cv().style.opacity || '1') < .5, `最後停好：上層 ${now?.side}、第 ${now?.seq} 次／手上 ${now?.ack}`);
        const hand = (g.__abaiWmHandoff ?? []).slice(-3) as any[]; say(!!hand.length && hand.every(h => !h.forced), `交回原生：${hand.map(h => `${h.ms}ms${h.forced ? '（等到逾時）' : ''}`).join('、') || '沒有交回'}`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'collageOneLayer', limitSec: 120, name: '創意拼圖拖佔比：照片、遮罩、圖案永遠在同一層（不會分開），放開交回原生不跳', run: async (): Promise<StepOut> => {
      const f = await photos(2); (window as any).__abaiQAFiles = () => f; const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        const g = window as any, qr: any = await nativePlugin<any>('ABAIQA').catch(() => null); if (!(await g.__abaiCollageAddMany?.())) say(false, '上層物件放不上去');
        click(document.querySelector('[data-creative-tab="setting"]')!); await sleep(600); click(document.querySelector('[aria-label="遮罩排版 mask-right"]')!); await sleep(2500);
        const slider = await waitFor(() => document.querySelector<HTMLInputElement>('[data-creative-occupancy] input'), 10000, '佔比'), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        const sm = document.createElement('canvas'); sm.width = sm.height = 40; const sg = sm.getContext('2d', { willReadFrequently: true })!;
        /** 網頁那層有沒有洞（有洞＝照片還是另一層在畫） */
        const holes = () => { sg.globalCompositeOperation = 'copy'; sg.drawImage(st.querySelector('canvas') as HTMLCanvasElement, 0, 0, 40, 40); const d = sg.getImageData(0, 0, 40, 40).data; let n = 0; for (let y = 2; y < 38; y++) for (let x = 2; x < 38; x++) if (d[(y * 40 + x) * 4 + 3] < 250) n++; return n; };
        const before = holes(), real = await recBegin(qr), gaps: number[] = []; let bad = 0, n = 0, last = 0;
        for (const [speed, probe] of [[4, 0], [11, 0], [23, 0], [9, 1]]) {
          slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerType: 'touch' })); await sleep(60); last = 0;
          for (let i = 1; i <= 70; i++) { set.call(slider, String(50 + 45 * Math.sin(i * speed / 60))); slider.dispatchEvent(new Event('input', { bubbles: true })); const t = await new Promise<number>(r => requestAnimationFrame(r)); if (last && !probe) gaps.push(t - last); last = t;
            if (probe && i % 3 === 0) { n++; if (holes() > 0 || parseFloat((st.querySelector('canvas') as HTMLCanvasElement).style.opacity || '1') < .5) bad++; } }
          slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })); await sleep(1300);
        }
        gaps.sort((a, b) => a - b); const p90 = gaps[Math.floor(gaps.length * .9)] ?? 0; say(!bad, `拖動中同一層：查 ${n} 次、有洞或沒顯示 ${bad} 次（停著時交給原生的有 ${before} 塊）`); say(p90 <= 25, `拖動每格 p90 ${p90.toFixed(1)}ms、最慢 ${(gaps[gaps.length - 1] ?? 0).toFixed(0)}ms`);
        const hand = (g.__abaiWmHandoff ?? []).slice(-4) as any[]; say(hand.length === 4 && hand.every(h => !h.forced), `放開後交回原生：${hand.map(h => `${h.ms}ms${h.forced ? '（等到逾時）' : ''}`).join('、') || '沒有交回'}`);
        if (real) { const v = await recEnd(qr, 'occupancy', { area: recArea(st), oneBox: true }), sp = (v?.spikes ?? []) as any[]; { const o = recOneBox(v); say(o.ok, o.text); } say(!!v?.n && !sp.length, `真螢幕錄影 ${v?.n ?? 0} 格：單格異常 ${sp.length} 格${sp.slice(0, 5).map(x => `、第 ${x.i} 格 ${x.ms}ms`).join('')}`); } else lines.push(`（真螢幕錄影沒開成：${recWhy}，閃爍沒有檢查到）`);
        await sleep(600); const now = g.__abaiLiftNow?.(); say(now?.side === 'native' && now.seq === now.ack, `最後停好：上層 ${now?.side}、第 ${now?.seq} 次／手上 ${now?.ack}`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'collageMotionToggle', limitSec: 150, name: '拼圖反覆快速進出動畫頁：不瞬移；隨機按鈕跟播放列距離不變、播放列退場看得到；離開時動畫播完才停', run: async (): Promise<StepOut> => {
      const f = await photos(1); (window as any).__abaiQAFiles = () => f; const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        const g = window as any, api: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null); if (!(await g.__abaiCollageAddMany?.())) say(false, '上層物件放不上去'); await sleep(2500);
        const tab = (n: string) => document.querySelector(`[data-creative-tab="${n}"]`) as HTMLElement, y = (q: string) => document.querySelector(q)?.getBoundingClientRect();
        /* 每一格記：按鈕、播放列的高度（同時存在時的距離、相鄰兩格差多少） */
        let on = true, gapLo = 1e9, gapHi = -1e9, step = 0, last = NaN, lastT = 0, leaving = 0; const seen: number[] = [], loop = () => { if (!on) return; const now = performance.now(), b = y('[data-motion-shuffle]'), r = y('[data-motion-bar]');
          if (b && r) { const d = r.top - b.bottom; gapLo = Math.min(gapLo, d); gapHi = Math.max(gapHi, d); if (leaving) seen.push(r.top); } if (b) { if (Number.isFinite(last) && now - lastT < 25) step = Math.max(step, Math.abs(b.top - last)); last = b.top; lastT = now; } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
        g.__abaiSlides = []; const home = y('[data-motion-shuffle]')?.bottom ?? 0; await api?.gestureStat?.().catch(() => null);
        /* ① 正常進、播到一半離開 */
        click(tab('motion')); await sleep(1500); g.__abaiOutro = null; const t0 = performance.now(); leaving = 1; click(tab('setting')); for (let i = 0; i < 200 && document.querySelector('[data-motion-bar]'); i++) await sleep(20); const gone = performance.now() - t0; leaving = 0;
        const out = (g.__abaiOutro ?? []) as number[]; say(out.length > 8 && out[out.length - 1] === 1 && out.every((v, i) => !i || v - out[i - 1] < .16), `離開時動畫播到結尾才停：畫了 ${out.length} 格、最後進度 ${out[out.length - 1] ?? '沒播'}`);
        const levels = new Set(seen.map(v => Math.round(v))).size; say(levels > 8, `播放列離場看得到：${levels} 個不同高度、切頁後 ${Math.round(gone)}ms 收掉`); await sleep(900);
        /* 進場早就播完、圖案正在呼吸（預設的常駐）時離開：也要慢慢收回，不能退回淡入淡出 */
        g.__abaiOutro = null; click(tab('motion')); await sleep(5200); g.__abaiOutro = null; click(tab('setting')); await sleep(1300);
        { const calm = (g.__abaiOutro ?? []) as number[]; say(calm.length > 8 && calm[calm.length - 1] === 1, `圖案呼吸到一半離開也是慢慢收回：畫了 ${calm.length} 格、最後進度 ${calm[calm.length - 1] ?? '沒播（退回淡入淡出）'}`); }
        /* ② 各種時間點反悔 */
        for (const ms of [90, 160, 240, 330, 430, 560, 700, 120, 60, 380, 200, 500]) { click(tab(g.__abaiInMotion ? 'setting' : 'motion')); g.__abaiInMotion = !g.__abaiInMotion; await sleep(ms); }
        if (g.__abaiInMotion) { click(tab('setting')); g.__abaiInMotion = false; } await sleep(2600); on = false;
        const gs: any = await api?.gestureStat?.().catch(() => null), ran = (g.__abaiSlides ?? []) as string[], bad = ran.filter(s => /：(?!next)/.test(s));
        say(gapHi - gapLo < 1.5, `按鈕跟播放列的距離：${gapLo.toFixed(1)}～${gapHi.toFixed(1)} 點（要一樣）`); say(step < 14, `按鈕相鄰兩格最多差 ${step.toFixed(1)} 點（不瞬移）`);
        if (api) say(!bad.length && (gs?.slideTurn ?? 0) >= 2 && (gs?.slideJump ?? 99) < 2.5, `走到一半反悔 ${gs?.slideTurn ?? 0} 次，螢幕上的位置跟接手的起點最多差 ${(gs?.slideJump ?? -1).toFixed(2)} 點；過場 ${ran.join('、')}`);
        /* ③ 最後停好：沒有播放列、按鈕回到下面、網頁那層跟原生那層只有一層看得到 */
        const now = g.__abaiLiftNow?.(); { const bar = !!document.querySelector('[data-motion-bar]'), low = y('[data-motion-shuffle]')?.bottom ?? 0, floor = home; say(!bar && Math.abs(low - floor) < 1.5, `最後停在編輯頁：播放列${bar ? '還在' : '收掉了'}、按鈕離底 ${(floor - low).toFixed(1)} 點`); } if (api) say(now?.side === 'native' && now.seq === now.ack, `上層圖在原生手上、是最新的（${now?.side}、${now?.seq}／${now?.ack}）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; } finally { (window as any).__abaiInMotion = false; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'collageMotionLeave', name: '拼圖離開動畫頁：預覽不跳（逐格錄影）', run: async (): Promise<StepOut> => {
      const f = await photos(1); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true;
      try {
        /* 動畫頁只在主頁的「創意拼圖」有（編輯裡的拼圖是簡易模式，沒有動畫頁） */
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口'));
        const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        /* 12/22 使用者：進出動畫頁時，預覽畫面每個物件錯位、時機不同。上面放文字、符號、圖形、圖片（加上本來就有的圖案）再進出；
           整張要由原生當一張圖移動（過場四次都到定位、沒有退回舊做法），網頁那層在路上不能露臉（露臉＝又變成兩套各自動） */
        const g = window as any, nApi: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null);
        if (!(await g.__abaiCollageAddMany?.())) { ok = false; lines.push('✗ 上層物件放不上去'); } await sleep(2500);
        /* 真螢幕錄影才是判準：網頁那支逐格錄影是「截網頁＋把原生那張疊上去」拼的，上層物件由網頁顯示時會被它自己蓋掉（假的閃） */
        const qr: any = await nativePlugin<any>('ABAIQA').catch(() => null);
        const real = await recBegin(qr), stills: any[] = []; let area = recArea(st), quiet: ((to: number) => void) | null = null;
        lines.push(`（真螢幕錄影：${real ? '開始' : '沒開成，這次只看網頁逐格'}）`); g.__abaiMotionRec = real;
        g.__abaiSlides = []; g.__abaiLifts = []; await nApi?.gestureStat?.().catch(() => null);
        let restLook: Uint8ClampedArray | null = null;   // 第一次進動畫頁之前的樣子（靜止）
        const onePiece = (label: string, ms: number) => new Promise<void>(done => {
          const cv = st.querySelector('canvas') as HTMLCanvasElement, box = () => { const b = cv.getBoundingClientRect(); return [b.left, b.top, b.width]; };
          const first = box(), seen: { t: number; b: number[] }[] = [], t0 = performance.now();
          /* 12/23 使用者：進出動畫頁，上方的東西會閃一下（單格異常抓不到：是一格換成另一個樣子、之後就一直是那樣）。
             看得到的上層物件每一格跟上一格比：變化要分散在好幾格，不能全擠在一格。由原生顯示的那幾格看到的就是靜止的樣子 */
          const N = 48, sm = document.createElement('canvas'); sm.width = sm.height = N; const sg = sm.getContext('2d', { willReadFrequently: true })!;
          const shot = () => { sg.globalCompositeOperation = 'copy'; sg.drawImage(st.querySelector('canvas') as HTMLCanvasElement, 0, 0, N, N); return sg.getImageData(0, 0, N, N).data; };
          const far = (a: Uint8ClampedArray, c: Uint8ClampedArray) => { let v = 0; for (let i = 0; i < a.length; i += 4) { const p = a[i + 3], q = c[i + 3]; v += Math.max(Math.abs(p - q), Math.abs(a[i] * p - c[i] * q) / 255, Math.abs(a[i + 1] * p - c[i + 1] * q) / 255, Math.abs(a[i + 2] * p - c[i + 2] * q) / 255); } return v / (N * N); };
          const webNow = () => parseFloat((st.querySelector('canvas') as HTMLCanvasElement).style.opacity || '1') > .5; if (!restLook) restLook = shot();
          const look0 = webNow() ? shot() : restLook; let prev = look0, step = 0, stepAt = 0, span = 0, looks = 0;
          const f = () => { const t = performance.now() - t0; if (parseFloat(cv.style.opacity || '1') > .5) seen.push({ t, b: box() });
            { const c = webNow() ? shot() : restLook!, d = far(c, prev); looks++; span = Math.max(span, far(c, look0)); if (d > step) { step = d; stepAt = t; } prev = c; }
            if (t < ms) { requestAnimationFrame(f); return; }
            const last = box(), near = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1.5), mid = seen.filter(s => !near(s.b, first) && !near(s.b, last));
            if (mid.length) { ok = false; lines.push(`✗ ${label}：網頁那層有 ${mid.length} 格在半路上露臉（${mid.slice(0, 3).map(s => `${Math.round(s.t)}ms`).join('、')}）`); } else lines.push(`✓ ${label}：物件跟照片是同一張圖在動`);
            { const good = span > .5 && step < span * .4; if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${label}：上方物件變化最大的一格 ${step.toFixed(2)}（${Math.round(stepAt)}ms）、整段總變化 ${span.toFixed(2)}、${looks} 格（一格不能超過四成）`); }
            done(); };
          requestAnimationFrame(f);
        });
        (window as any).__abaiFilmAll = true;   // 12/14 使用者：進出動畫頁「非常奇怪」→ 每一格都存，逐格看
        for (const to of ['setting', 'shape']) {
          const mo = document.querySelector('[data-creative-tab="motion"]') as HTMLElement | null; if (!mo) return { ok: false, detail: '找不到動畫分頁' };
          /* 12/13 使用者：進、出動畫頁都會閃黑、抖一下（原生底圖慢一格、跟遮罩不同步）→ 進和出都錄 */
          const judge = async (label: string, tap: HTMLElement) => {
            /* 有真螢幕錄影就不開網頁那支逐格錄影：它每格截一次圖，會拖慢畫面、還會在換手那一格誤報 */
            const on = real ? false : await filmStart(st); quiet?.(Date.now() - 80);
            const gm = window as any; gm.__abaiCellMiss = []; const tc = performance.now();
            const piece = onePiece(label, label.startsWith('動畫頁→') ? 2000 : 2600);   // 進入：第一次要先做貼圖，看久一點
            /* 離開：動畫播到結尾（最多 0.64 秒）＋0.42 秒移動＋換手做完之後（1.7 秒起），到下一次切頁為止畫面一格都不能再變（進入的話動畫正在播，本來就一直變） —— 晚一拍才換手、半透明疊影都會在這裡現形 */
            const tapAt = Date.now(); quiet = to => { quiet = null; const r = st.getBoundingClientRect(), a = recArea(st); if (label.startsWith('動畫頁→')) stills.push({ name: `${label}之後`, from: tapAt + 1700, to, sw: window.innerWidth, x: r.left + 6, y: r.top + 6, w: r.width - 12, h: r.height - 12 });
              const top = Math.min(area.y, a.y), bottom = Math.max(area.y + area.h, a.y + a.h); area = { ...area, y: top, h: bottom - top }; };
            click(tap); await sleep(1500);
            const film = on ? await filmStop() : null; await piece;
            { const ms = (gm.__abaiCellMiss || []) as string[]; gm.__abaiCellMiss = null;
              lines.push(`（${label} 原生沒收的照片：${ms.length ? ms.slice(0, 12).map(s => { const [t, w] = s.split(':'); return `${Math.round(+t - tc)}ms ${w}`; }).join('、') : '沒有'}）`); }
            /* 切頁只有 0.4 秒過場會變，不能用「滑桿要一直跟著變」的判定；只看閃一下、突然黑一塊 */
            if (on && film && film.n >= 4) {
              const spikes = film.spike.filter(v => v > 0).length;
              let flash = 0; const fl: string[] = [];
              /* 12/14 逐格親眼看：+1.4～2.4% 的那格跟前後格內容一樣，只是 0.4 秒過場整張拼圖滑動、邊緣露出的深色多一點（正常移動）。
                 真的黑一塊遠大於此 → 過場中「突然黑一塊」改成 >3% 才算 */
              for (let i = 1; i < film.n - 1; i++) { const d = film.dark[i] - Math.max(film.dark[i - 1], film.dark[i + 1]); if (d > 0.03) { flash++; fl.push(`${Math.round(film.t[i])}ms 暗+${(d * 100).toFixed(1)}%（前 ${(film.dark[i - 1] * 100).toFixed(1)}／這格 ${(film.dark[i] * 100).toFixed(1)}／後 ${(film.dark[i + 1] * 100).toFixed(1)}）`); } }
              if (fl.length) lines.push(`（${label} 變暗的格：${fl.slice(0, 4).join('、')}）`);
              if (spikes || flash) { if (!gm.__abaiMotionRec) ok = false; lines.push(`${gm.__abaiMotionRec ? '（參考，以真螢幕錄影為準）' : '✗ '}${label}：閃一下 ${spikes} 格、突然黑一塊 ${flash} 格（閃的時間：${film.spike.map((v, i) => v > 0 ? `${Math.round(film.t[i])}ms×${v}` : '').filter(Boolean).slice(0, 6).join('、')}）`); }
              else lines.push(`✓ ${label}：${film.n} 格沒有閃或跳`);
              if (film.natPresents !== undefined) lines.push(`（原生 ${label}：上屏 ${film.natPresents} 格；前幾格 ${film.natFirst || '-'}；有缺的格 ${film.natOdd || '沒有'}）`);
            } else if (on) lines.push(`（${label}：沒錄到）`);
            if (!on && !real) lines.push('（沒有錄影）');
          };
          await judge(`${to === 'setting' ? '進' : '再進'}動畫頁`, mo); await sleep(1000);
          g.__abaiSendLog = []; g.__abaiWheres = []; g.__abaiTabAt = performance.now();
          for (const ms of [750, 1000, 1300, 1700, 2100]) window.setTimeout(() => { void qr?.overlayWhere?.().then((o: any) => g.__abaiWheres?.push(`${ms}ms ${o?.hidden ? '網頁' : '原生'} ${o?.overlay} 照片 ${o?.shown} 圖 ${o?.image}`)).catch(() => {}); }, ms);
          await judge(`動畫頁→${to}`, document.querySelector(`[data-creative-tab="${to}"]`) as HTMLElement); await sleep(1000);
          { const log = (g.__abaiSendLog ?? []) as string[], T = performance.now(); g.__abaiSendLog = null;
            lines.push(`（到位後送原生：${log.map(x => { const m = /^(\d+)(.*)$/.exec(x); return m ? `${Math.round(+m[1] - (g.__abaiTabAt ?? T))}ms${m[2]}` : x; }).slice(-14).join(' ')}；上層圖 ${(g.__abaiWheres ?? []).join(' | ')}）`); }
        }
        { const lifts = (g.__abaiLifts ?? []) as string[], good = lifts.length === 4 && lifts.every(x => x.endsWith('一起')); if (!good) ok = false;
          lines.push(`${good ? '✓' : '✗'} 右下角按鈕跟照片同一刻開始移動：${lifts.join('、') || '沒有動'}（四次都要是「一起」）`); }
        quiet?.(Date.now() - 80);
        if (real) { const v = await recEnd(qr, 'motion', { area, still: stills }), sp = (v?.spikes ?? []) as any[]; if (!v?.n || sp.length) ok = false;
          { const f = recFlashes(v); if (!f.ok) ok = false; lines.push(f.text); }
          for (const w of (v?.still ?? []) as { name: string; frames: number; changed: number; worst: number; at: number }[]) { const bad = w.changed > 0; if (bad) ok = false;
            lines.push(`${bad ? '✗' : '✓'} ${w.name}畫面就定住（真螢幕）：錄到 ${w.frames} 格、變了 ${w.changed} 格、局部最大差 ${w.worst}${bad ? `（在切頁後第 ${w.at + 1700}ms）` : ''}（要 0 格）`); }
          if (v?.n) lines.push(`（真螢幕錄影平均每秒 ${(v.n / Math.max(.001, v.ms / 1000)).toFixed(0)} 格）`);
          lines.push(!v?.n ? '✗ 真螢幕錄影沒錄到畫面' : `${sp.length ? '✗' : '✓'} 真螢幕錄影：進出四次共 ${v.n} 格／${Math.round(v.ms)}ms，單格異常 ${sp.length} 格${sp.length ? '：' + sp.slice(0, 6).map(x => `第 ${x.i} 格 ${x.ms}ms（前 ${x.a}／後 ${x.b}／前後 ${x.c}${x.black ? '，閃黑' : ''}）`).join('、') : ''}（畫面存成 rec-motion-*）`); }
        const gs: any = await nApi?.gestureStat?.().catch(() => null), ran = (g.__abaiSlides ?? []) as string[], odd = ran.filter(s => s.includes('：'));
        /* 過場由系統的動畫照 120Hz 播（主執行緒忙也不掉格）：四次都要交給系統播、走到一半的位置要對 */
        if (gs) { const good = ran.length === 4 && !odd.length && (gs.slideRuns ?? 0) >= 4 && (gs.slideMid ?? 0) >= 3 && (gs.slideMidOff ?? 99) < 3; if (!good) ok = false;
          lines.push(`${good ? '✓' : '✗'} 過場 ${ran.join('、') || '一次都沒走'}：原生移動 ${gs.slides ?? 0} 次、交給系統播 ${gs.slideRuns ?? 0} 次、走到一半的位置最多差 ${(gs.slideMidOff ?? -1).toFixed(2)} 點（量了 ${gs.slideMid ?? 0} 次）、收尾最晚 ${Math.round(gs.slideLateMs ?? 0)}ms、上層圖同一格交接 ${gs.ovTheme ?? 0} 次、保底 ${gs.ovFallback ?? 0} 次`); }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      finally { (window as any).__abaiFilmAll = false; }
      return { ok, detail: lines.join('；') || '離開動畫頁兩次都沒有跳' };
    } },
    /* 12/10 使用者回報：單張照片套第一個濾鏡後點別的濾鏡沒反應、強度滑桿調不動、拉到 0 時全部照片的濾鏡一起消失 */
    /* 12/13 使用者：創意拼圖（主頁入口、有遮罩圖案）放大縮小時照片被裁切、放手彈一下。
       逐格錄影每一段捏合（裁切＝突然黑一塊／只剩底色、彈＝放手後倍率或照片位置跳） */
    /* 12/21 同一套捏合逐格錄影也跑「編輯裡的拼圖」（阿白看到縮放怪：先錄下來、同樣判準） */
    ...(() => { const pinchFilmRun = (simple: boolean) => async (): Promise<StepOut> => {
      const f = await photos(3); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any;
      try {
        if (simple) { pickInto('collage')(f); await settle(); } else click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口'));
        const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        const cv = st.querySelector('canvas') as HTMLCanvasElement | null; if (!cv) return { ok: false, detail: '找不到畫布' };
        const r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        /* 12/21 第十二輪：簡易拼圖兩指捏合改由原生直接接。自動測試的手指是網頁事件、原生收不到 → 同樣的位置也餵給原生那一套（先原生、再網頁，跟真手指順序一樣） */
        const nApi: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null);   // 創意拼圖第十四輪起也由原生接手勢：模擬手指兩種拼圖都要送進原生（原本只送簡易拼圖，創意拼圖等於沒測到）
        const pe = (type: string, id: number, px: number, py: number) => {
          return ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: id === 31 }));
        };
        const vk = () => +(g.__abaiViewT?.()?.k ?? 1);
        g.__abaiFitAll = [];   // 上一項留下的回報不能算進來
        /* 12/22：上方放文字、符號、圖形、圖片（加上本來就有的圖案）再縮放，任何一個跟照片不同步都會在逐格與按著 vs 放手抓到 */
        if (!simple) { const n = await g.__abaiCollageAddMany?.(); if (!n) { ok = false; lines.push('✗ 上層物件放不上去，沒辦法測同步'); } else { lines.push(`（上層放了 ${n} 種物件）`); await sleep(2500); } }
        lines.push(`（原生：${g.__abaiLayerWhy ? '沒接手：' + g.__abaiLayerWhy : '接手'}）`);
        let recJudge = false;   // 真錄影開成功才為真
        const pinch = async (label: string, from: number, to: number, n = 16) => {
          filmProg(`捏合「${label}」開始`);
          { const tw = performance.now(); while (!g.__abaiNativeFit?.() && performance.now() - tw < 2500) await sleep(50);   // 第十四輪：創意拼圖等原生拿到網頁那層最新的圖
            if (!g.__abaiNativeFit?.()) { ok = false; lines.push(`✗ 原生沒能接手（${label}）：網頁那層的圖沒交到原生 ${JSON.stringify(g.__abaiOv ?? {})}`); } }
          g.__abaiFitLog = [];
          if (nApi?.gestureStat) await nApi.gestureStat().catch(() => null);   // 歸零
          const syncN0 = (g.__abaiPinchSyncs || []).length; const wm0 = +(g.__abaiLayerState?.webMotion ?? 0);   // 12/15：對帳在放手 0.6 秒後就出來，要從捏合前就記起點（re83～85 錯過）
          let wmFrames = 0, wmGap = 0, wmGapMax = 0; const wmGapAt: string[] = []; const ho0 = (g.__abaiWmHandoff || []).length;
          g.__abaiViewLog = [];
          const on = await filmStart(st); g.__abaiSendN = 0; g.__abaiSendLog = []; g.__abaiPaintLog = []; const wmNoImg0 = +(g.__abaiLayerState?.wmNoImg ?? 0); const tl: string[] = [], tz = performance.now(); const fwLog: { t: number; w: number; x: number; y: number; k: number; ev: string }[] = []; let tUp = 0;
          const tick = () => { if (!g.__abaiSendLog) return; tl.push(`${Math.round(performance.now() - tz)}:${Math.round(cv.getBoundingClientRect().width)}${(cv.parentElement?.style.transform || '').replace(/^scale\(([\d.]+)\)$/, (_m, x) => '×' + (+x).toFixed(2))}k${vk().toFixed(2)}`); const fr0 = cv.parentElement?.getBoundingClientRect(), fwl = fr0?.width || 0; const fl = g.__abaiFilmLog as { t: number; sig: string; ev: string }[] | undefined, le = fl && fl.length ? fl[fl.length - 1] : null;
            fwLog.push({ t: Math.round(performance.now() - tz), w: fwl, x: fr0 ? fr0.left + fr0.width / 2 : 0, y: fr0 ? fr0.top + fr0.height / 2 : 0, k: vk(), ev: le ? `${le.ev}${le.sig ? '(' + le.sig.slice(0, 40) + ')' : ''}@${Math.round(le.t - tz)}` : '-' });
            /* 12/21：同一層畫照片時，網頁畫布「真的畫到的範圍」（含鏡頭縮放）有沒有蓋滿畫面上看得到的拼圖。
               沒蓋滿的地方會露出底下慢幾版的原生照片（9f4aaba2 快速縮小 84ms、快速縮回 66ms 那種邊緣露出） */
            { const cn = (st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv, w = (cn as any).__abaiWin as { x: number; y: number; w: number; h: number } | undefined;
              if (g.__abaiWebMotionNow && w && cn.width > 0 && cn.height > 0 && cn.parentElement) { wmFrames++;
                const cr = cn.getBoundingClientRect(), fr = cn.parentElement.getBoundingClientRect(), sr = st.getBoundingClientRect();
                const sx = cr.width / cn.width, sy = cr.height / cn.height;
                const nl = Math.max(fr.left, sr.left), nt = Math.max(fr.top, sr.top), nr = Math.min(fr.right, sr.right), nb = Math.min(fr.bottom, sr.bottom);
                if (nr > nl && nb > nt) { const gap = Math.max(cr.left - nl, cr.top - nt, nr - (cr.left + w.w * sx), nb - (cr.top + w.h * sy));
                  if (gap > 1) { wmGap++; wmGapMax = Math.max(wmGapMax, gap); if (wmGapAt.length < 4) wmGapAt.push(`${Math.round(performance.now() - tz)}ms 缺${gap.toFixed(0)}點`); } } } }
            requestAnimationFrame(tick); }; requestAnimationFrame(tick);
          pe('pointerdown', 31, cx - from, cy); await raf(); pe('pointerdown', 32, cx + from, cy); await raf();
          /* 12/14：捏合中原生可畫範圍要蓋滿拼圖畫面框（以前裁在網頁畫布那塊 → 縮小中四周一圈黑，錄影判定沒抓到） */
          /* 基準：手勢前原生的可畫範圍（外層容器本來就會裁，不能拿整個畫面框比） */
          let short = 0; const s = g.__abaiLayerView ? { ...g.__abaiLayerView } : null;
          for (let i = 1; i <= n; i++) { const d = from + (to - from) * i / n; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf();
            const v = g.__abaiLayerView;
            if (s && v && v.r > v.l) { const fr = cv.parentElement!.getBoundingClientRect();   // 12/14：縮放中原生只畫在拼圖外框（含鏡頭）裡，基準也跟它取交集
              short = Math.max(short, v.l - Math.max(s.l, fr.left), v.t - Math.max(s.t, fr.top), Math.min(s.r, fr.right) - v.r, Math.min(s.b, fr.bottom) - v.b); } }
          /* 縮到 1 倍以下時拼圖本身比畫面框小，可畫範圍跟著變小是對的 → 只判斷全程 ≥1 倍的捏合 */
          if (vk() >= 1.01) { const bad = short > 1.5; if (bad) ok = false; lines.push(`${bad ? '✗' : '✓'} 捏合中照片不被裁小（${label}）：可畫範圍比畫面框最多少 ${short.toFixed(1)} 點`); }
          await raf(); const k0 = vk(), box0 = g.__abaiLayerBox; g.__abaiLayerBoxLog = [];
                    /* 12/15 真錄影 re98/re99：捏合中整個畫面（照片＋網頁那層）有一格往反方向跳、下一格又回來。
             每格量畫框在螢幕上的寬：方向跟手勢相反、超過 2% 就記下那一格最近的重畫事件（放手前的格子才算） */
          { const dir = to > from ? 1 : -1, rev: string[] = [];
            for (let i = 1; i < fwLog.length; i++) { const a0 = fwLog[i - 1], a1 = fwLog[i]; if (a0.w > 0 && (a1.w - a0.w) * dir < -0.02 * a0.w) rev.push(`${a1.t}ms ${Math.round(a0.w)}→${Math.round(a1.w)}（k${a0.k.toFixed(2)}→${a1.k.toFixed(2)}；最近 ${a1.ev}）`); }
            if (rev.length) ok = false;
            lines.push(`${rev.length ? '✗' : '✓'} 捏合中畫面不反向跳（${label}）：${fwLog.length} 格${rev.length ? '，反向 ' + rev.length + ' 格：' + rev.slice(0, 4).join('；') : ''}`); }
          tUp = Math.round(performance.now() - tz); pe('pointerup', 32, cx + to, cy); await raf(); pe('pointerup', 31, cx - to, cy);
          /* 12/21：放手後收到的所有觸控／滾輪事件（isTrusted＝真的有人摸螢幕），配合鏡頭紀錄查「放手後自己放大」 */
          const evAfter: string[] = []; const evRec = (e: Event) => { if (evAfter.length < 30) evAfter.push(`${Math.round(performance.now() - tz)}${e.type}${(e as PointerEvent).pointerId ?? ''}${e.isTrusted ? '真' : ''}`); };
          const evTypes = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'touchstart', 'touchmove', 'touchend', 'wheel', 'gesturestart', 'gesturechange'];
          evTypes.forEach(t => window.addEventListener(t, evRec, true));
          let lo = k0, hi = k0; const t0 = performance.now();
          while (performance.now() - t0 < 900) { await raf(); const v = vk(); lo = Math.min(lo, v); hi = Math.max(hi, v); }
          /* 12/16 真錄影 re101：放手那一格整個畫面（兩層一起）多放大一格又回來。放手前後每格畫框大小／中心：
             單獨一格跟前後兩格都差、前後兩格又彼此相近 → 單格突起 */
          { const sp: string[] = [];
            for (let i = 1; i + 1 < fwLog.length; i++) { const a0 = fwLog[i - 1], a1 = fwLog[i], a2 = fwLog[i + 1];
              const dw = (p: typeof a0, q: typeof a0) => Math.max(Math.abs(p.w - q.w) / Math.max(1, q.w) * 100, Math.hypot(p.x - q.x, p.y - q.y) / Math.max(1, q.w) * 100);
              if (dw(a1, a0) > 1 && dw(a1, a2) > 1 && dw(a0, a2) < Math.min(dw(a1, a0), dw(a1, a2)) * 0.5) sp.push(`${a1.t}ms${a1.t >= tUp ? '（放手後）' : ''} 寬 ${Math.round(a0.w)}→${Math.round(a1.w)}→${Math.round(a2.w)}（最近 ${a1.ev}）`); }
            if (sp.length) ok = false;
            lines.push(`${sp.length ? '✗' : '✓'} 捏合／放手畫面不單格跳（${label}）：${fwLog.length} 格${sp.length ? '，跳 ' + sp.length + ' 格：' + sp.slice(0, 4).join('；') : ''}`); }
          const blog = (g.__abaiLayerBoxLog || []) as { l: number; t: number; r: number; b: number }[]; g.__abaiLayerBoxLog = null;
          let dev = 0; if (box0) for (const b of blog) dev = Math.max(dev, Math.abs(b.l - box0.l), Math.abs(b.t - box0.t), Math.abs(b.r - box0.r), Math.abs(b.b - box0.b));
          const fitMode = !!g.__abaiPinchOwned;   // 第十四輪：一張圖模式由原生接手勢，網頁倍率放手後才一次更新成原生交回的值 → 不算「放手後倍率跳」
          const kj = Math.max(hi - k0, k0 - lo) / Math.max(k0, .01), bad = !fitMode && (kj > 0.02 || dev > 1.5);
          filmProg(`捏合「${label}」放手、收錄影`); if (on) { const fm = await filmStop();
            lines.push(`（原生除錯 ${label}：網頁送 ${g.__abaiSendN ?? 0} 次；原生 ${(fm as any)?.natDbg || '-'}；上屏 ${fm?.natPresents ?? '-'}）`);
            const sl = ((g.__abaiSendLog || []) as string[]).map(s => s.replace(/^(\d+)/, (_m, a) => `${Math.round(+a - tz)}`)); g.__abaiSendLog = null;
            if (n <= 4) lines.push(`（時間線 ${label}：網頁畫布寬 ${tl.slice(0, 24).join(' ')}｜送原生 ${sl.slice(0, 16).join(' ')}）`);
            /* 12/21 第三輪：每次更新走鏡頭還是整張重畫（查單格閃一下）；同一層畫時網頁沒照片改挖洞的次數 */
            { const pl = ((g.__abaiPaintLog || []) as string[]).map(x => x.replace(/^(\d+)/, (_m, a) => `${Math.round(+a - tz)}`)); g.__abaiPaintLog = null;
              const ni = +(g.__abaiLayerState?.wmNoImg ?? 0) - wmNoImg0;
              if (pl.length || ni) lines.push(`（更新方式 ${label}：${pl.slice(0, 20).join(' ') || '-'}${ni ? `；網頁沒照片改挖洞 ${ni} 格` : ''}）`); }
            /* 12/14 定案：3～4 步就縮放 4～8 倍（一格變 40～60%）的極端捏合，原生本來就晚一格 → 只會有「閃一下 1 格」。
               試過讓網頁也晚一格同步：每秒格數減半、放大照樣閃 → 撤回。真人手指一格只變幾 %（16 步那組全過）。
               極端組只剩「閃一下 1 格」時記下來不判失敗；其他問題（黑掉、被裁、閃 2 格以上）照樣算 */
            { const tmp: string[] = []; const good = filmJudge(label, to > from ? 'zoomIn' : 'zoomOut', fm, tmp);
              /* 12/15 使用者：快速捏合對不上「很嚴重」→ 拿掉已知不判，一律算 */
              /* 12/20 改嚴：真錄影抓不到 Metal 層慢一格，阿白肉眼看得到 → 逐格判定一律算，不再降為參考 */
              lines.push(...tmp); if (!good) ok = false; } }
          /* 12/21 第十二輪：原生直接接手勢 —— 有沒有真的接手、公式推算的位置跟網頁量到的差多少、放手後交回有沒有對上（不能逾時硬交、不能跳） */
          let nativeLed = false;
          if (nApi?.gestureStat) {
            const acc: any = {}; const tg = performance.now();
            /* 讀了會歸零：每次讀到的次數累加、誤差取最大；等到原生交回（不在手勢中、沒抓著位置）或 2 秒 */
            while (performance.now() - tg < 2000) { const gs: any = await nApi.gestureStat().catch(() => null); if (!gs) break;
              for (const [k, v] of Object.entries(gs)) { if (typeof v !== 'number') { acc[k] = v; continue; }
                acc[k] = /Err|Diff|minK|camK/.test(k) ? Math.max(acc[k] ?? 0, v) : (acc[k] ?? 0) + v; }
              if (!gs.holding && !gs.active && !gs.spring) break; await sleep(100); }
            nativeLed = (acc.moves ?? 0) > 0;
            const why: string[] = [];
            if (!nativeLed) why.push(`原生沒有接手勢（on ${acc.on}、有基準 ${acc.hasBase}、沒開始 ${acc.notStarted ?? 0}、手指在舞台外 ${acc.outside ?? 0}、開始位置對不上 ${acc.startMismatch ?? 0}）`);
            if ((acc.timeout ?? 0) > 0) why.push('放手後等不到網頁追上、逾時硬交回（會跳）');
            if ((acc.endDiff ?? 0) > 1) why.push(`放手交回時原生跟網頁差 ${(+acc.endDiff).toFixed(1)} 點`);
            if ((acc.modelErr ?? 0) > 1) why.push(`原生推算位置跟網頁量到的差 ${(+acc.modelErr).toFixed(1)} 點`);
            if ((acc.aborts ?? 0) > 0) why.push(`中途放棄 ${acc.aborts} 次`);
            if (fitMode) {
              /* 一張圖模式：要真的由原生接手、放手後一定交回一次鏡頭、網頁最後的倍率等於原生交回的；縮到 1 倍以下要有彈性、彈回 1 倍 */
              why.length = 0; if (!nativeLed) why.push(`原生沒有接手勢（沒開始 ${acc.notStarted ?? 0}、手指在舞台外 ${acc.outside ?? 0}）`);
              if ((acc.notify ?? 0) < 1) why.push('放手後原生沒有交回鏡頭');
              await sleep(300); const kw = vk(), kn = +(acc.camK ?? kw);
              if (Math.abs(kw - kn) > 0.002) why.push(`網頁倍率 ${kw.toFixed(3)} 跟原生交回的 ${kn.toFixed(3)} 不同`);
              const minK = acc.minK ? 10 - acc.minK : 1;
              if (to < from && k0 <= 1.01 && !(minK < 0.999 && (acc.springs ?? 0) > 0 && Math.abs(kw - 1) < 0.002)) why.push(`縮到 1 倍以下要有彈性並彈回 1 倍（最小 ${minK.toFixed(3)}、彈回 ${acc.springs ?? 0} 次、最後 ${kw.toFixed(3)}）`);
              if (why.length) ok = false;
              lines.push(`${why.length ? '✗' : '✓'} 原生一張圖縮放（${label}）：開始 ${acc.starts ?? 0}、跟手 ${acc.moves ?? 0}、彈回 ${acc.springs ?? 0}、交回 ${acc.notify ?? 0}、最小倍率 ${minK.toFixed(3)}、最後 ${kw.toFixed(3)}${why.length ? '：' + why.join('、') : ''}`);
            } else {
            if (why.length) ok = false;
            lines.push(`${why.length ? '✗' : '✓'} 原生直接接捏合（${label}）：開始 ${acc.starts ?? 0} 次、跟手更新 ${acc.moves ?? 0} 次、交回 ${acc.handBack ?? 0} 次、開始誤差 ${(+(acc.startErr ?? 0)).toFixed(2)} 點、推算誤差 ${(+(acc.modelErr ?? 0)).toFixed(2)} 點、交回差 ${(+(acc.endDiff ?? 0)).toFixed(2)} 點${why.length ? '：' + why.join('、') : ''}`);
            }
          }
          /* 12/15 捏合同步對帳：原生每格真正上屏那一刻，照片框跟網頁那層差幾點（原生上屏時間 vs 網頁送出時間） */
          { const n0 = syncN0; const t1 = performance.now();
            while (performance.now() - t1 < 2500 && (g.__abaiPinchSyncs || []).length === n0) await sleep(100);
            const ps = (g.__abaiPinchSyncs || [])[(g.__abaiPinchSyncs || []).length - 1];
            if ((g.__abaiPinchSyncs || []).length === n0 || !ps) lines.push(`（同步對帳 ${label}：沒拿到原生上屏紀錄）`);
            else if (ps.frames < 0) { ok = false; lines.push(`✗ 同步對帳 ${label}：${ps.worst}`); }
            else { const wm = +(g.__abaiLayerState?.webMotion ?? 0) - wm0;
              /* 12/21 第十輪：簡易拼圖（編輯裡的拼圖）手勢中一律原生畫，不能改由網頁同一層畫（使用者：編輯後縮放怪、照片跳） */
              if (simple && wm > 0) { ok = false; lines.push(`✗ 簡易拼圖捏合中改成網頁自己畫照片 ${wm} 格（應該一直原生畫）`); }
              /* 12/20 手勢中網頁同一層畫照片（setWebMotion）：原生在網頁照片底下、看不到，它慢幾版不影響畫面 → 只記參考，畫面以逐格錄影判 */
              /* 12/21 第十二輪：原生直接接手勢時原生跑在網頁前面（照片跟手指走、不等網頁），這個「原生 vs 網頁送的版本」差只當參考 */
              const bad = (ps.maxPt > 2 || ps.frames === 0) && wm === 0 && !nativeLed; if (bad) ok = false;   // 12/20 改嚴：基準實測差到 223 點，一律算
              if (nativeLed) lines.push(`（原生直接接手勢：照片跟手指走、比網頁早，下面的同步差只是參考）`);
              if (wm > 0) lines.push(`（手勢中網頁同一層畫照片 ${wm} 格：原生在底下，下面的同步差只是參考）`);
              lines.push(`${bad ? '✗' : '✓'} 捏合中照片跟網頁那層同步（${label}）：${ps.frames} 格裡差超過 2 點的 ${ps.badFrames} 格、最多差 ${ps.maxPt} 點、落後最多 ${ps.maxLag} 版（要 ≤2 點）；${ps.worst}`); } }
          /* 12/21：手勢中同一層畫照片時網頁畫布要蓋滿；放手後等原生靜下來才交回（不是等到逾時硬交） */
          { const covBad = wmGap > 0; if (covBad) ok = false;
            lines.push(`${covBad ? '✗' : '✓'} 手勢中網頁那層蓋滿畫面（${label}）：同一層畫 ${wmFrames} 格、沒蓋滿 ${wmGap} 格${wmGap ? `（最多缺 ${wmGapMax.toFixed(0)} 點：${wmGapAt.join('、')}）` : ''}（要 0 格）`);
            const t2 = performance.now(); while (performance.now() - t2 < 1800 && (g.__abaiWmHandoff || []).length === ho0) await sleep(50);
            const ho = ((g.__abaiWmHandoff || []) as { ms: number; forced: boolean; drew: boolean }[]).slice(ho0);
            if (!ho.length) { if (wmFrames > 0) { ok = false; lines.push(`✗ 放手後交回原生（${label}）：沒記到交回`); } }
            else { const h = ho[ho.length - 1], hb = h.forced || h.ms > 1000; if (hb) ok = false;
              lines.push(`${hb ? '✗' : '✓'} 放手後等原生靜下來才交回（${label}）：${h.ms}ms（放手約在逐格 ${tUp}ms、交回約在 ${tUp + h.ms}ms）${h.forced ? '（等不到原生靜下來，逾時硬交回）' : ''}（要不逾時、≤1000ms）`); } }
          evTypes.forEach(t => window.removeEventListener(t, evRec, true));
          { const kEnd = vk(); const vl = ((g.__abaiViewLog || []) as string[]); g.__abaiViewLog = null;
            const after = vl.map(x => x.replace(/^(\d+)/, (_m, a) => `${Math.round(+a - tz)}`)).filter(x => +(x.match(/^\d+/)?.[0] ?? 0) >= tUp);
            if (Math.abs(kEnd - k0) > 0.01 || after.length) lines.push(`（放手後鏡頭 ${label}：放手 ${tUp}ms、倍率 ${k0.toFixed(2)}→${kEnd.toFixed(2)}；放手後改鏡頭 ${after.length} 次：${after.slice(0, 12).join(' ') || '-'}；放手後事件：${evAfter.slice(0, 12).join(' ') || '沒有'}）`);
            if (Math.abs(kEnd - k0) > 0.01 && !g.__abaiPinchOwned) { ok = false; lines.push(`✗ 放手後倍率自己變了（${label}）：${k0.toFixed(2)}→${kEnd.toFixed(2)}`); } }   // 一張圖模式：網頁倍率本來就在原生回彈完才一次更新
          const bs = (b?: { l: number; t: number; r: number; b: number }) => b ? `${Math.round(b.l)},${Math.round(b.t)},${Math.round(b.r)},${Math.round(b.b)}` : '-';
          lines.push(`${bad ? '✗' : '✓'} 放手不彈（${label}）：倍率 ${k0.toFixed(2)}→${vk().toFixed(2)}（範圍 ${lo.toFixed(2)}～${hi.toFixed(2)}）、照片位置最多跳 ${dev.toFixed(1)} 點${bad ? `〔放手前 ${bs(box0)}［${(box0 as any)?.why ?? ''}］ → 之後 ${blog.slice(0, 5).map(b => `${bs(b)}［${(b as any).why ?? ''}］`).join(' / ')}；原生可畫範圍 ${bs(g.__abaiLayerView)}〕` : ''}`); if (bad) ok = false;
        };
        /* 12/16 真螢幕錄影：整段捏合錄真正顯示的畫面（第一次會跳「允許錄製螢幕」，要使用者按允許） */
        const qa = await nativePlugin<{ recStart(): Promise<{ ok: boolean; why?: string }>; recStop(o: { label: string }): Promise<{ n: number; ms: number; spikes?: { i: number; ms: number; a: number; b: number; c: number }[] }> }>('ABAIQA').catch(() => null);
        /* 12/21 a9f24e30 實機：兩個捏合測試都卡住 2 分鐘以上、之間一行紀錄都沒有。iOS 第一次錄螢幕會跳「允許錄製」詢問，
           沒人按時系統的開始錄影永遠不回 → 整個測試停住。改成最多等 15 秒，等不到就不錄、照樣用網頁逐格判定，結束時照樣叫停錄影（萬一之後才按允許） */
        let recOn = false, recLate = false; filmProg('等系統開始錄螢幕');
        try { const r = await Promise.race([(qa as any)?.recStart({ keepOld: true }) as Promise<{ ok: boolean; why?: string }>, sleep(15000).then(() => 'late' as const)]);
          if (r === 'late') { recLate = true; lines.push('（真螢幕錄影沒開成：15 秒內沒等到系統允許錄螢幕（可能跳了「允許錄製」沒人按），這次只用網頁逐格判定）'); }
          else { recOn = !!r?.ok; lines.push(`（真螢幕錄影：${recOn ? '開始' : '沒開成 ' + (r?.why || '')}）`); } } catch (e) { lines.push(`（真螢幕錄影沒開成：${String(e)}）`); }
        g.__abaiRecStop = async () => { if (recLate) { recLate = false; await Promise.race([qa?.recStop({ label: 'late', keep: recKeep() } as any).catch(() => null), sleep(4000)]); } if (!recOn) return; recOn = false; try { filmProg('停止錄螢幕、算逐格'); const r = await Promise.race([qa?.recStop({ label: simple ? 'editpinch' : 'pinch', keep: recKeep(), still: g.__abaiStills || [] } as any), sleep(30000).then(() => null)]); if (!r) { lines.push('（真螢幕錄影：停止後 30 秒沒回結果）'); return; } lines.push(`（真螢幕錄影：${r?.n ?? 0} 格／${Math.round(r?.ms ?? 0)}ms，存在逐格畫面 rec-pinch-*）`);
          /* 12/17：真錄影是判準（使用者看到的就是它）：有單格異常就不過，列出第幾格、幾毫秒 */
          for (const w of ((r as any)?.still || []) as { name: string; frames: number; changed: number; worst: number; at: number }[]) { const bad = w.changed > 0; if (bad) ok = false;
            lines.push(`${bad ? '✗' : '✓'} 不閃（真螢幕，${w.name}）：錄到 ${w.frames} 格、變了 ${w.changed} 格、局部最大差 ${w.worst}${bad ? `（在第 ${w.at}ms）` : ''}（要 0 格）`); }
          const sp = r?.spikes || []; if (!r?.n) { ok = false; lines.push('✗ 真螢幕錄影沒錄到畫面'); }
          else { if (sp.length) ok = false; lines.push(`${sp.length ? '✗' : '✓'} 真螢幕錄影逐格：${r.n} 格裡單格異常 ${sp.length} 格${sp.length ? '：' + sp.slice(0, 8).map((x: any) => x.black ? `第 ${x.i} 格 ${x.ms}ms 閃黑（全黑 ${x.a}%→${x.c}%→${x.b}%）` : `第 ${x.i} 格 ${x.ms}ms（前 ${x.a}／後 ${x.b}／前後 ${x.c}${x.map ? `，隔 ${(x.gap || []).join('/')}ms，地圖 ${x.map}` : ''}）`).join('、') : ''}`); } } catch { /* 無 */ } };
        recJudge = recOn;   // 12/17：真錄影開成功 → 估算的同步／逐格只當參考
        g.__abaiFilmAll = true;   // 12/16：合成器跟手改完，每一格都存下來親眼看（判定只是線索）
        /* 第十八輪：兩指放上去停著 → 放手 → 等 1.2 秒，這段畫面照理一格都不能變（圖案、遮罩閃一下就是在這兩個交接點）。
           ReplayKit 沒有變化時不送新格，所以「格數少、變了 0 格」是最好的結果 */
        const stills: any[] = [];
        const stillPinch = async (name: string, from: number, to: number) => {
          await sleep(1300); await waitFor(() => g.__abaiNativeFit?.() || null, 4000, '原生可接手').catch(() => null);
          const sr = st.getBoundingClientRect(), mk = (label: string, a: number, b: number) => stills.push({ name: label, from: a, to: b, sw: window.innerWidth, x: sr.left + 6, y: sr.top + 6, w: sr.width - 12, h: sr.height - 12 });
          const t0 = Date.now() - 250; pe('pointerdown', 31, cx - from, cy); await raf(); pe('pointerdown', 32, cx + from, cy); await sleep(350); mk(`${name}：兩指放上去`, t0, Date.now());
          for (let i = 1; i <= 12; i++) { const d = from + (to - from) * i / 12; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); }
          await sleep(250); const t1 = Date.now(); await sleep(150); pe('pointerup', 32, cx + to, cy); pe('pointerup', 31, cx - to, cy); await sleep(1300); mk(`${name}：放手`, t1, Date.now());
        };
        if (recOn) { const sw0 = +(g.__abaiOvSwaps || 0); g.__abaiCamOnly = 0;
          await stillPinch('放大', 40, 64); await stillPinch('再放大', 40, 60); await stillPinch('縮小', 90, 70);
          const sw = +(g.__abaiOvSwaps || 0) - sw0; if (!simple && sw > 0) { ok = false; }
          if (!simple) lines.push(`${sw > 0 ? '✗' : '✓'} 縮放時上層圖不換手：換了 ${sw} 次（要 0）、只改鏡頭沒重畫 ${g.__abaiCamOnly ?? 0} 次、上層圖 ${JSON.stringify(g.__abaiOv ?? {})}`);
          await pinch('回到 1 倍', 150, 20); await sleep(800); }
        g.__abaiStills = stills;
        await pinch('放大', 30, 90); await pinch('再放大', 40, 120); await pinch('縮小一點', 120, 70);
        await pinch('縮到 1 倍以下', 150, 10); await pinch('放大一點', 50, 62); await pinch('縮回', 120, 20);
        /* 12/14 使用者回報「放大縮小很快的時候很奇怪」：快速捏合（4 格就到），每一格都存下來拉回 Mac 逐格看 */
        g.__abaiFilmAll = true;
        try { await pinch('快速放大', 30, 130, 4); await pinch('快速縮小', 130, 20, 4); await pinch('快速放大2', 20, 110, 3); await pinch('快速縮回', 110, 15, 3); }
        finally { g.__abaiFilmAll = false; await g.__abaiRecStop?.(); }
        /* 12/21 第十輪（使用者：簡易拼圖編輯後縮放怪、拖滑桿每張照片動一下）：簡易拼圖先調一次整體調節（拖滑桿），
           拖的時候逐格記畫布位置／倍率有沒有跳；調完再捏合同一套判準（放手不彈、同步、不改網頁自己畫） */
        if (simple) {
          const tab = buttons().find(b => /^(調節|調整)$/.test((b.textContent || '').trim()));
          if (tab) { click(tab); await sleep(900); }
          const ex = findButton(/曝光|亮度/); if (ex) { click(ex); await sleep(900); }
          const sl = qaRange();
          if (!sl) lines.push('（簡易拼圖找不到調節滑桿，略過編輯後捏合）');
          else {
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
            const box = () => { const c = (st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv, b = c.getBoundingClientRect(); return `${b.left.toFixed(1)},${b.top.toFixed(1)},${b.width.toFixed(1)},${b.height.toFixed(1)}|k${vk().toFixed(3)}`; };
            const b0 = box(); let jumps = 0; const jl: string[] = []; let run = true;
            const watch = (async () => { while (run) { await raf(); const b = box(); if (b !== b0) { jumps++; if (jl.length < 4) jl.push(b); } } })();
            sl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
            for (const v of [10, 20, 30, 40, 30, 20]) { set.call(sl, String(v)); sl.dispatchEvent(new Event('input', { bubbles: true })); await sleep(120); }
            sl.dispatchEvent(new Event('change', { bubbles: true })); sl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
            await sleep(1500); run = false; await watch;
            if (jumps) ok = false;
            lines.push(`${jumps ? '✗' : '✓'} 簡易拼圖拖調節滑桿時照片不動：畫布位置／倍率變了 ${jumps} 格${jumps ? `（原本 ${b0} → ${jl.join(' / ')}）` : ''}（要 0）`);
            await sleep(1500);
            await pinch('編輯後放大', 30, 100); await pinch('編輯後縮回', 100, 20);
          }
        }
        /* 12/21 第三輪：手指還按著（網頁同一層畫）vs 放手交回原生，畫面要一樣（換畫法看不出來：顏色、邊、縫、清楚度）。
           編輯裡的拼圖這輪起捏合中也改網頁同一層畫，特別要看縫隙底色、照片邊緣 */
        /* 第十五輪：每一次兩指原生都要明確回報接到；沒接到（或沒回報）網頁會立刻露出自己縮放，但這是退路，要抓出來 */
        { const all = ((g.__abaiFitAll || []) as string[]); g.__abaiFitAll = []; const bad = all.filter(x => x !== 'ok');
          if (!all.length) { ok = false; lines.push('✗ 每次兩指原生都接到：原生完全沒有回報'); }
          else { if (bad.length) ok = false; lines.push(`${bad.length ? '✗' : '✓'} 每次兩指原生都接到：${all.length - bad.length}/${all.length}${bad.length ? `（沒接到：${bad.slice(0, 4).join('／')}）` : ''}`); } }
        /* 第十六輪（使用者：縮小時拼圖外有黑色色塊跟著動）：縮到 1 倍以下按著不放，抓真螢幕像素：
           縮小後的拼圖外面，要跟平常拼圖外的底色一樣（兩次都在拼圖外的像素要完全沒變） */
        { filmProg('縮小按著：看拼圖外'); await sleep(1200); const qa: any = await nativePlugin<any>('ABAIQA').catch(() => null);
          const sb = st.getBoundingClientRect(), c0 = ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).getBoundingClientRect(), k1 = vk();
          const shot = async (key: string) => { const o = await qa.screenGrab({ key, x: sb.left, y: sb.top, w: sb.width, h: sb.height, stable: true, pixels: true }); const b = atob(o.px), px = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) px[i] = b.charCodeAt(i); return { w: +o.w, h: +o.h, px }; };
          if (!qa?.screenGrab || !nApi?.gestureStat) lines.push('（縮小按著看拼圖外：這台沒有截圖接口）');
          else if (Math.abs(k1 - 1) > 0.002) { ok = false; lines.push(`✗ 縮小按著看拼圖外：開始前不是 1 倍（${k1.toFixed(3)}）`); }
          else { const A = await shot('shrink-rest');
            pe('pointerdown', 31, cx - 130, cy); await raf(); pe('pointerdown', 32, cx + 130, cy); await raf();
            for (let i = 1; i <= 12; i++) { const d = 130 - 90 * i / 12; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); }
            await sleep(400); let B: typeof A | null = null, kh = 1;
            try { B = await shot('shrink-held'); kh = +((await nApi.gestureStat().catch(() => null))?.camK ?? 1); }
            finally { pe('pointerup', 32, cx + 40, cy); pe('pointerup', 31, cx - 40, cy); }
            const s = A.w / sb.width, ox = sb.width / 2, oy = sb.height / 2, m = 3;
            const box = (k: number) => [ox + (c0.left - sb.left - ox) * k, oy + (c0.top - sb.top - oy) * k, ox + (c0.right - sb.left - ox) * k, oy + (c0.bottom - sb.top - oy) * k].map(v => v * s);
            const b0 = box(1), b1 = box(kh), out = (b: number[], x: number, y: number) => x < b[0] - m || y < b[1] - m || x > b[2] + m || y > b[3] + m;
            const bg: number[][] = [[], [], []]; for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) if (out(b0, x, y)) for (let c = 0; c < 3; c++) bg[c].push(A.px[(y * A.w + x) * 4 + c]);
            const base = bg.map(v => v.sort((p, q) => p - q)[v.length >> 1] ?? 0); let ring = 0, badRing = 0, badOut = 0; const at: string[] = [];
            if (B.w === A.w && B.h === A.h) for (let y = 0; y < A.h; y++) for (let x = 0; x < A.w; x++) { if (!out(b1, x, y)) continue; const i = (y * A.w + x) * 4, was = out(b0, x, y);
              if (!was && !(x < b0[0] + m || y < b0[1] + m || x > b0[2] - m || y > b0[3] - m)) ring++; else if (!was) continue;
              const d = Math.max(...[0, 1, 2].map(c => Math.abs(B!.px[i + c] - (was ? A.px[i + c] : base[c]))));
              if (d > 5) { if (was) badOut++; else badRing++; if (at.length < 4) at.push(`${x},${y}:${B.px[i]},${B.px[i + 1]},${B.px[i + 2]}`); } }
            const why: string[] = []; if (!(kh < 0.95)) why.push(`原生沒有縮到 1 倍以下（${kh.toFixed(3)}）`); if (ring < 200) why.push(`量到的範圍太小（${ring}）`); if (bg[0].length < 200) why.push('拼圖外的底色量不到');
            if (badRing + badOut > 12) why.push(`拼圖外有東西（${at.join(' ')}）`); if (why.length) ok = false;
            lines.push(`${why.length ? '✗' : '✓'} 縮小按著時拼圖外乾淨（真螢幕像素）：倍率 ${kh.toFixed(3)}、縮出來的空白 ${ring} 像素裡不對的 ${badRing}、原本就在外面的不對 ${badOut}、底色 ${base.join(',')}${why.length ? '：' + why.join('、') : ''}`);
            await sleep(1500); } }
        /* 12/22 上層物件同步：縮放中三個倍率各停一下抓真螢幕，跟放手後（網頁重新畫）比：物件跟照片的相對位置要一樣 */
        if (!simple) for (const [name, from, to] of [['放大', 40, 70], ['放大再移動', 40, 60]] as const) { await sleep(1500);
          await waitFor(() => g.__abaiNativeFit?.() || null, 4000, '原生可接手').catch(() => null);
          const key = `ov-${name}-${Date.now() % 100000}`, mv = name === '放大' ? 0 : 36;
          pe('pointerdown', 31, cx - from, cy); await raf(); pe('pointerdown', 32, cx + from, cy); await raf();
          for (let i = 1; i <= 12; i++) { const d = from + (to - from) * i / 12, m = mv * i / 12; pe('pointermove', 31, cx - d + m, cy + m); pe('pointermove', 32, cx + d + m, cy + m); await raf(); }
          await sleep(350); const own = !!g.__abaiPinchOwned, a = await heldGrab(`${key}-held`, st, true);
          pe('pointerup', 32, cx + to + mv, cy + mv); pe('pointerup', 31, cx - to + mv, cy + mv); await sleep(1800);
          if (!own) { ok = false; lines.push(`✗ 上層物件同步（${name}）：原生沒接手`); }
          if (a && await heldGrab(`${key}-settled`, st, true)) { if (!await heldDiff(`上層物件跟照片同步：${name}`, key, lines, true)) ok = false; }
          pe('pointerdown', 31, cx - 130, cy); await raf(); pe('pointerdown', 32, cx + 130, cy); await raf();
          for (let i = 1; i <= 10; i++) { const d = 130 - 105 * i / 10; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); }
          pe('pointerup', 32, cx + 25, cy); pe('pointerup', 31, cx - 25, cy); await sleep(1500); }
        /* 第十八輪：選中一張照片時，兩指只縮放那一張，整張拼圖不能跟著動；選取框要在畫布外的向量層、線寬是整數個螢幕像素 */
        { await sleep(1200); const box = () => { const b = ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).getBoundingClientRect(); return [b.left, b.top, b.width, b.height]; };
          const frame = () => st.querySelector('[data-region-selection-frame] rect[stroke]') as SVGRectElement | null;
          /* 12/22 實機誤判更正：創意拼圖第一次點照片＝整塊照片一起選中（一樣有框），再點一次才是那一張。整塊選中時兩指本來就是縮放整張拼圖 →
             要點到框變小（只剩那一張）才開始量；點完還是整塊＝沒選到單張，換下一個位置 */
          const c = box(); let hit = false; const size = () => { const r = frame()?.getBoundingClientRect(); return r ? r.width * r.height : 0; };
          const tapPhoto = async (x: number, y: number) => { pe('pointerdown', 31, x, y); await raf(); pe('pointerup', 31, x, y); await sleep(500); };
          for (const [fx, fy] of [[.2, .2], [.8, .8], [.2, .8], [.8, .2]]) { const x = c[0] + c[2] * fx, y = c[1] + c[3] * fy; await tapPhoto(x, y); const all = size(); if (!all) continue; if (simple) { hit = true; break; }
            await tapPhoto(x, y); const one = size(); if (one > 0 && one < all * .98) { hit = true; break; } }
          if (!hit) lines.push('（選中單張縮放：點不到沒有被物件蓋住的照片，這次沒測到）');
          else { await nApi?.gestureStat?.().catch(() => null); const k0 = vk(), b0 = box();
            pe('pointerdown', 31, cx - 40, cy); await raf(); pe('pointerdown', 32, cx + 40, cy); await raf(); let dev = 0;
            for (let i = 1; i <= 10; i++) { const d = 40 + 4 * i; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); const b = box(); dev = Math.max(dev, ...b.map((v, j) => Math.abs(v - b0[j]))); }
            await sleep(200); const gs: any = await nApi?.gestureStat?.().catch(() => null); pe('pointerup', 32, cx + 80, cy); pe('pointerup', 31, cx - 80, cy); await sleep(900);
            const f = frame(), w = f ? parseFloat(getComputedStyle(f).strokeWidth) * (window.devicePixelRatio || 1) : 0, crisp = f?.style.getPropertyValue('width') ? '已對齊' : '沒對齊';
            const why: string[] = []; if ((gs?.moves ?? 0) > 0) why.push(`原生把整張拼圖也縮放了 ${gs.moves} 次`); if (Math.abs(vk() - k0) > .002 || dev > .6) why.push(`整張拼圖動了（倍率 ${k0.toFixed(3)}→${vk().toFixed(3)}、位置 ${dev.toFixed(1)} 點）`);
            if (!f) why.push('選取框不見了'); else if (Math.abs(w - Math.round(w)) > .02 || crisp !== '已對齊') why.push(`框線不是整數像素（${w.toFixed(2)}、${crisp}）`);
            if (why.length) ok = false; lines.push(`${why.length ? '✗' : '✓'} 選中單張時兩指只調那一張、框線四邊一樣粗：框線 ${w.toFixed(0)} 像素${why.length ? '：' + why.join('、') : ''}`);
            const e = st.closest('main') ?? st; void e; pe('pointerdown', 31, cx, st.getBoundingClientRect().top + 3); await raf(); pe('pointerup', 31, cx, st.getBoundingClientRect().top + 3); await sleep(700); } }
        { filmProg('按著 vs 放手：開始'); await sleep(800); const key = `pinch-held-${Date.now() % 100000}`; g.__abaiPaintLog = []; const thz = performance.now();
          pe('pointerdown', 31, cx - 40, cy); await raf(); pe('pointerdown', 32, cx + 40, cy); await raf();
          for (let i = 1; i <= 10; i++) { const d = 40 + 60 * i / 10; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); }
          await sleep(500);
          /* 12/21：258ae9f4 實機按著 vs 放手區塊最大 9.6（前兩輪 4.5、5.3）：記下按著時網頁最後是哪種畫法（鏡頭縮放的舊畫布 vs 停手後正式重畫）、倍率 */
          { const pl = ((g.__abaiPaintLog || []) as string[]).map(x => x.replace(/^(\d+)/, (_m, a) => `${Math.round(+a - thz)}`)); g.__abaiPaintLog = null;
            lines.push(`（按著那一刻：倍率 ${vk().toFixed(2)}、更新方式 ${pl.slice(-6).join(' ') || '-'}、原生接手回報 ${((g.__abaiFitLog || []) as string[]).slice(-3).join(' ') || '-'}）`); }
          filmProg('按著 vs 放手：截按著'); const wmHeld = !!g.__abaiWebMotionNow, grabbed = await Promise.race([heldGrab(`${key}-held`, st, true), sleep(10000).then(() => false)]);
          pe('pointerup', 32, cx + 100, cy); pe('pointerup', 31, cx - 100, cy);
          filmProg('按著 vs 放手：截放手'); await sleep(1800); const grabbed2 = await Promise.race([heldGrab(`${key}-settled`, st, true), sleep(10000).then(() => false)]);
          filmProg('按著 vs 放手：比對'); if (grabbed && grabbed2 !== false) { if (!await heldDiff(`捏合中按著（${wmHeld ? '網頁同一層畫' : '原生'}）vs 放手（原生）`, key, lines, true)) ok = false; }
          else lines.push('（按著 vs 放手：這台沒有截圖接口）'); }
      } catch (e: any) { await g.__abaiRecStop?.(); return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    };
      return [
        { id: 'creativePinchFilm', name: '創意拼圖捏合：不裁切、放手不彈（逐格錄影）', run: pinchFilmRun(false), limitSec: 300 },
        { id: 'editCollagePinchFilm', name: '編輯裡的拼圖捏合：不裁切、放手不彈（逐格錄影）', run: pinchFilmRun(true), limitSec: 300 },
      ]; })(),
    /* 12/20 阿白實機：創意拼圖拖動上方的照片時，底圖整個變黑（很早就有）。
       一張底圖＋照片區 3 張：找最上面那張照片 → 點選 → 單指拖 → 錄影；再拖一次（往回）；
       再不先點選直接拖。每段都看平移中黑的有沒有變多、閃一下、整片不見、原生沒畫，並記原生層收下／等待次數 */
    { id: 'creativeDragFilm', name: '創意拼圖：拖動上方照片時底圖不變黑（逐格錄影）', run: async (): Promise<StepOut> => {
      const f = await photos(3); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any;
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口'));
        const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await sleep(3000);
        lines.push(`（原生：${g.__abaiLayerWhy ? '沒接手：' + g.__abaiLayerWhy : '接手'}）`);
        const r = st.getBoundingClientRect();
        const pe = (type: string, id: number, px: number, py: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? st).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: true }));
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        /* 由上往下掃，找第一個點得到照片區照片的點（＝最上面那張） */
        let top: { x: number; y: number } | null = null;
        for (let yy = r.top + 8; yy < r.bottom && !top; yy += 12) for (let xx = r.left + r.width * 0.2; xx < r.right - 8; xx += r.width * 0.15) {
          const i = g.__abaiHitPhoto?.(xx, yy); if (i != null && i >= 0) { top = { x: xx + 10, y: yy + 30 }; break; } }
        if (!top) return { ok: false, detail: lines.concat('找不到照片區的照片（測試要修）').join('；') };
        const act = async (label: string, run: () => Promise<void>) => {
          const dg0 = { ...(g.__abaiLayerState || {}) };
          g.__abaiFilmLog = []; const on = await filmStart(st);
          await run(); await sleep(1200);
          const film = on ? await filmStop() : null;
          if (on && !filmJudge(label, 'pan', film, lines)) ok = false;
          if (!on) { ok = false; lines.push(`✗ ${label}：沒有錄影（不能判斷，不算通過）`); }
          const dg = g.__abaiLayerState || {}, d = (k: string) => (dg[k] ?? 0) - (dg0[k] ?? 0);
          lines.push(`（原生 ${label}：收下 ${d('punched')} 格、等新位置 ${d('waitMove')} 格、手勢中照挖 ${d('waitMoveSkip')} 格、等新照片 ${d('waitNew')} 次、網頁自己畫 ${d('cubeNull')} 格、手勢中同一層畫 ${d('webMotion')} 格、原生層收起 ${d('hides')} 次${dg.hideWhy ? '（' + String(dg.hideWhy).slice(-60) + '）' : ''}）`);
          await sleep(500);
        };
        const drag = async (x: number, y: number, dx: number, dy: number) => {
          pe('pointerdown', 41, x, y); await raf();
          for (let i = 1; i <= 24; i++) { pe('pointermove', 41, x + dx * i / 24, y + dy * i / 24); await raf(); }
          await sleep(80); pe('pointerup', 41, x + dx, y + dy);
        };
        const p = top;
        await tapAt(p.x, p.y); await sleep(1200);
        await act('點選後拖上方照片', () => drag(p.x, p.y, 36, 24));
        await act('再拖一次（往回）', () => drag(p.x + 36, p.y + 24, -36, -24));
        await tapAt(r.left + 4, r.top + 4); await sleep(1200);
        await act('沒選取直接拖上方照片', () => drag(p.x, p.y, 30, 30));
        await tapAt(r.left + 4, r.top + 4); await sleep(1200);
        /* 第十六輪：單張照片移動、兩指縮放，按著 vs 放手要一樣清楚（原尺寸像素） */
        { await tapAt(p.x, p.y); await sleep(1500);
          const spot = (x: number, y: number) => ({ getBoundingClientRect: () => ({ left: x - 60, top: y - 60, width: 120, height: 120 }) }) as unknown as Element;
          const hold = async (label: string, tag: string, x: number, y: number, press: () => Promise<void>, release: () => void) => {
            const key = `photo-${tag}-${Date.now() % 100000}`; await press(); await sleep(400);
            const a = await heldGrab(`${key}-held`, spot(x, y), true); release(); await sleep(2000);
            const b = await heldGrab(`${key}-settled`, spot(x, y), true);
            if (a && b) { if (!await heldDiff(label, key, lines, true)) ok = false; } else { ok = false; lines.push(`✗ ${label}：截不到畫面`); }
          };
          await hold('單張照片移動', 'move', p.x + 20, p.y + 40, async () => { pe('pointerdown', 41, p.x, p.y); await raf(); for (let i = 1; i <= 16; i++) { pe('pointermove', 41, p.x + 20 * i / 16, p.y + 14 * i / 16); await raf(); } }, () => pe('pointerup', 41, p.x + 20, p.y + 14));
          await hold('單張照片放大', 'zoom', p.x + 20, p.y + 40, async () => { pe('pointerdown', 41, p.x - 20, p.y); await raf(); pe('pointerdown', 42, p.x + 20, p.y); await raf(); for (let i = 1; i <= 16; i++) { const d = 20 + 16 * i / 16; pe('pointermove', 41, p.x - d, p.y); pe('pointermove', 42, p.x + d, p.y); await raf(); } }, () => { pe('pointerup', 42, p.x + 36, p.y); pe('pointerup', 41, p.x - 36, p.y); });
          await tapAt(r.left + 4, r.top + 4); await sleep(800); }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/20 Codex a54f3c45：記憶體警告清掉原生解好的照片後，以前「已畫齊」記號沒重設 → 重畫跳過缺的照片、只送出底色。
       只用測試照片：照片畫齊後模擬一次記憶體警告（原生 qaPurge，跟系統警告做一樣的事），逐格錄影 1.6 秒。
       分開記：1 秒內畫齊（恢復，記毫秒）與等滿 1 秒仍缺照片就上屏（超時缺圖，記格數）；兩種拼圖各一次 */
    { id: 'collagePurgeRedraw', name: '拼圖記憶體警告後重畫：1 秒內恢復、不出現缺圖（逐格錄影）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const g = window as any;
      const q = g.__abaiQAPurge as { purge(): Promise<{ view: boolean } | null>; stat(end?: boolean): Promise<{ missFrames: number; recoveredMs?: number } | null> } | undefined;
      if (!q) return { ok: false, detail: '這版沒有記憶體警告測試入口' };
      const one = async (label: string, enter: () => Promise<void>) => {
        await enter();
        const st = await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面'); await settle(); await sleep(2500);
        if (g.__abaiLayerWhy) { ok = false; lines.push(`✗ ${label}：原生照片層沒接手（${g.__abaiLayerWhy}），測不到`); await backHome(); return; }
        g.__abaiFilmLog = []; const on = await filmStart(st);
        const r = await q.purge(); if (!r?.view) { ok = false; lines.push(`✗ ${label}：原生層不在畫面上，沒觸發`); }
        await sleep(1600);
        const film = on ? await filmStop() : null; const s = await q.stat(true);
        if (on) { if (!filmJudge(label, 'pan', film, lines)) ok = false; } else { ok = false; lines.push(`✗ ${label}：沒有錄影（不能判斷，不算通過）`); }
        const rec = s?.recoveredMs, miss = s?.missFrames ?? -1;
        const recOk = rec != null && rec <= 1000; if (!recOk) ok = false;
        lines.push(`${recOk ? '✓' : '✗'} ${label}：1 秒內恢復 ${rec != null ? Math.round(rec) + 'ms' : '（1.6 秒內沒畫齊）'}（要 ≤1000ms）`);
        const missOk = miss === 0; if (!missOk) ok = false;
        lines.push(`${missOk ? '✓' : '✗'} ${label}：超時缺圖 ${miss < 0 ? '（沒拿到紀錄）' : miss + ' 格'}（要 0）`);
        await backHome();
      };
      try {
        const f = await photos(3); g.__abaiQAFiles = () => f;
        await one('創意拼圖', async () => { click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); });
        const f2 = await photos(4); g.__abaiQAFiles = () => f2;
        await one('編輯裡的拼圖', async () => { pickInto('collage')(f2); });
      } catch (e: any) { try { await q.stat(true); } catch { /* */ } return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* ── 12/22：第十九～二十二輪每一項改動的專門測試 ── */
    ...(() => {
      const raf = () => new Promise<number>(res => requestAnimationFrame(res));
      const stageOf = () => waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 30000, '拼圖畫面');
      const sender = (st: HTMLElement) => (type: string, id: number, x: number, y: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? st)
        .dispatchEvent(new PointerEvent('pointer' + type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: id, isPrimary: id === 41 }));
      type Send = ReturnType<typeof sender>;
      /** 按下 → 走 n 步（一格一步）→ 停在那裡不放；回傳每格花的時間（由小到大） */
      /* 12/24 用時間分析器查到：白屏監看每 0.1 秒截一次整個畫面、佔住主執行緒約 60ms，跨頁和玻璃的「跟手」因此一直被判沒過（不是 App 慢）→ 量的時候暫停 */
      const press = async (pe: Send, x: number, y: number, dx: number, dy: number, n = 60) => { const t: number[] = []; let last = 0; await watchPause(true); pe('down', 41, x, y); await raf();
        for (let i = 1; i <= n; i++) { pe('move', 41, x + dx * i / n, y + dy * i / n); const now = await raf(); if (last) t.push(now - last); last = now; }
        await watchPause(false); return t.sort((a, b) => a - b); };
      const spread = async (pe: Send, cx: number, cy: number, from: number, to: number, n = 40) => { const t: number[] = []; let last = 0; await watchPause(true); pe('down', 41, cx - from, cy); await raf(); pe('down', 42, cx + from, cy); await raf();
        for (let i = 1; i <= n; i++) { const d = from + (to - from) * i / n; pe('move', 41, cx - d, cy); pe('move', 42, cx + d, cy); const now = await raf(); if (last) t.push(now - last); last = now; }
        await watchPause(false); return t.sort((a, b) => a - b); };
      const lift = (pe: Send, cx: number, cy: number, to: number) => { pe('up', 42, cx + to, cy); pe('up', 41, cx - to, cy); };
      const speed = (label: string, t: number[], lines: string[], p90 = 21, max = 70) => { const p = t[Math.floor(t.length * .9)] ?? 0, m = t[t.length - 1] ?? 0, good = t.length > 8 && p <= p90 && m <= max;
        lines.push(`${good ? '✓' : realScreen() ? '（錄影中會慢，只記錄）' : '✗'} 跟手（${label}）：${t.length} 格，九成在 ${p.toFixed(0)}ms 內（要 ≤${p90}）、最慢一格 ${m.toFixed(0)}ms（要 ≤${max}）`); return good || realScreen(); };
      const spot = (x: number, y: number, s = 90) => ({ getBoundingClientRect: () => ({ left: x - s / 2, top: y - s / 2, width: s, height: s }) }) as unknown as Element;
      /** 比畫面內容時先把選取框、把手、對齊線那些輔助線藏起來：它們按著和放手本來就不一樣，不是照片的差別 */
      const bareGrab = async (key: string, el: Element) => {
        const b = el.getBoundingClientRect(), hits = (q: DOMRect) => q.width > 0 && q.left < b.left + b.width && q.right > b.left && q.top < b.top + b.height && q.bottom > b.top;
        /* 浮動工具列不在畫面框裡面，但會蓋到比對範圍 → 蓋到的都藏（有畫布的外層不藏） */
        const hide = Array.from(document.querySelectorAll<HTMLElement | SVGElement>('body *')).filter(x => x.tagName.toLowerCase() !== 'canvas' && !x.querySelector('canvas') && hits(x.getBoundingClientRect())), was = hide.map(x => x.style.visibility);
        hide.forEach(x => { x.style.visibility = 'hidden'; });
        try { for (let i = 0; i < 3; i++) await raf(); await sleep(60); return await heldGrab(key, el, true); } finally { hide.forEach((x, i) => { x.style.visibility = was[i]; }); }
      };
      const heldSame = async (label: string, tag: string, el: () => Element, release: () => void, lines: string[]) => { const key = `${tag}-${Date.now() % 100000}`;
        /* 12/24：上層（貼圖、文字）整個差 1 像素時要知道是誰擺歪：網頁畫布和原生那張各在第幾像素、多大張、現在誰在顯示 */
        const where = async (t: string) => { const c = document.querySelector('[data-creative-stage] canvas') as HTMLCanvasElement | null, d = devicePixelRatio, q = c?.getBoundingClientRect();
          const n = await (heldApi as any)?.overlayWhere?.().catch(() => null) as Record<string, unknown> | null;
          if (c && q) lines.push(`（${t}：畫布在 ${(q.left * d).toFixed(2)},${(q.top * d).toFixed(2)} ${(q.width * d).toFixed(2)}×${(q.height * d).toFixed(2)}、實際 ${c.width}×${c.height}、${c.style.opacity === '0.001' ? '原生' : '網頁'}顯示、原生 ${n ? JSON.stringify(n).replace(/["{}]/g, '') : '沒有'}）`); };
        await sleep(350); const a = await bareGrab(`${key}-held`, el()); await where('按著'); release(); await sleep(1500);
        const byNative = () => (document.querySelector('[data-creative-stage] canvas') as HTMLElement | null)?.style.opacity === '0.001';
        for (let i = 0; i < 25 && !byNative(); i++) await sleep(100);
        if (!byNative()) lines.push(`（${label}：等了 4 秒還是網頁在顯示，這次沒比到換手）`); else await sleep(300);
        if (!a || !await bareGrab(`${key}-settled`, el())) { lines.push(`（${label}：沒有截圖接口）`); return true; }
        await where('放手');
        return heldDiff(label, key, lines, true); };
      /** 選中的那個物件現在在螢幕哪裡（看它的選取框） */
      const chosen = () => { const el = Array.from(document.querySelectorAll('[data-creative-stage] rect[data-frame-snap]')).filter(x => !x.closest('[data-region-selection-frame]')).map(x => x.getBoundingClientRect()).filter(r => r.width > 12 && r.height > 12)[0]; return el ? { x: el.left + el.width / 2, y: el.top + el.height / 2, w: el.width, h: el.height } : null; };
      const creative = async (n = 3) => { const f = await photos(n); (window as any).__abaiQAFiles = () => f; click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); const st = await stageOf(); await settle(); await sleep(2500); return st; };
      /** 等選中的物件交給原生（三層都送到、而且跟現在畫的是同一份），回傳花多久 */
      const liftReady = async (nat: any) => { const t0 = performance.now(); while (performance.now() - t0 < 4000) { const s = await nat?.liftStat?.().catch(() => null), l = (window as any).__abaiLift; if (!s) return '沒有原生'; if (s.attached && s.shown && s.id === l?.id && !(await sleep(120), false)) { const e = await nat.liftStat(); if (e.gen === s.gen && e.id === s.id) return `${(performance.now() - t0).toFixed(0)} 毫秒內、交出去花 ${l.ms}、其中畫 ${l.drawMs}`; } await sleep(40); } return `4 秒還沒好：${(window as any).__abaiLift?.why ?? '不知道原因'}`; };
      const nothing = async (st: HTMLElement) => { const r = st.getBoundingClientRect(); await tapAt(r.left + 4, r.top + 4); await sleep(900); };
      /** 畫面上點得到照片區照片的一點（由上往下找） */
      const photoSpot = (st: HTMLElement) => { const r = st.getBoundingClientRect(), hit = (window as any).__abaiHitPhoto as ((x: number, y: number) => number | null) | undefined;
        for (let y = r.top + 30; y < r.bottom - 30; y += 12) for (let x = r.left + r.width * .2; x < r.right - 20; x += r.width * .1) if ([[0, 0], [24, 24], [-24, 24]].every(([a, b]) => { const i = hit?.(x + a, y + b); return i != null && i >= 0; })) return { x, y };
        return null; };
      return [
        { id: 'frameCrisp', name: '選取框：放大不糊、四邊一樣粗（三種拼圖，1 倍／按著放大／放手，真螢幕像素）', limitSec: 240, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any;
          const see = async (label: string, must = true) => { if (!await frameCheck(label, lines, must)) ok = false; };
          try {
            { const f = await photos(4); g.__abaiQAFiles = () => f; pickInto('collage')(f); const st = await stageOf(); await settle(); await sleep(2000);
              const r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, pe = sender(st);
              await tapAt(cx - r.width * .18, cy - 40); await sleep(900); await see('編輯裡的拼圖，選一張');
              await spread(pe, cx, cy, 50, 80); await sleep(300); await see('編輯裡的拼圖，按著放大', false); lift(pe, cx, cy, 80); await sleep(1300); await see('編輯裡的拼圖，放大後放手', false);
              await spread(pe, cx, cy, 120, 20); lift(pe, cx, cy, 20); await sleep(1300);
              for (let k = 0; k < 2; k++) { await tapAt(cx + r.width * .18, cy + 40); await sleep(900); if (st.querySelector('rect[data-frame-snap="on"]')) break; } await see('編輯裡的拼圖，換選另一張');/* 點別張：第一下取消、第二下才選 */ await backHome(); await sleep(800); }
            { const st = await creative(), r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, pe = sender(st), p = photoSpot(st);
              if (p) { await tapAt(p.x, p.y); await sleep(1000); await see('創意拼圖，選照片'); }
              await nothing(st); await spread(pe, cx, cy, 50, 66); lift(pe, cx, cy, 66); await sleep(1500);
              const q = photoSpot(st); if (q) { await tapAt(q.x, q.y); await sleep(1000); await see('創意拼圖，放大後選照片', false); }
              await nothing(st); await g.__abaiCollageAddMany?.(); await sleep(1500); await spread(pe, cx, cy, 120, 20); lift(pe, cx, cy, 20); await sleep(1500);
              /* 圖形放在（64%，57%）：從那附近找到點得到它的位置 */
              for (const [fx, fy] of [[.64, .57], [.62, .55], [.66, .59], [.5, .44]]) { const c = st.querySelector('canvas')!.getBoundingClientRect(); await tapAt(c.left + c.width * fx, c.top + c.height * fy); await sleep(700); if (chosen()) break; }
              await see('創意拼圖，選圖形', false); await backHome(); await sleep(800); }
            { const files = await photos(4); g.__abaiQAFiles = () => files; enterTool(TOOL_ENTRY.layout)(); await settle(); await sleep(1500);
              const anyBtn = (re: RegExp) => (Array.from(document.querySelectorAll('button')) as HTMLButtonElement[]).find(b => re.test(`${b.title || ''} ${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)) ?? null;
              
              const nl = await waitFor(() => anyBtn(/新增佈局/), 4000, '新增佈局').catch(() => null); if (nl) { click(nl); await sleep(1500); }
              const tmpl = (Array.from(document.querySelectorAll('[data-layout-panel] button')) as HTMLButtonElement[]).filter(b => /^\d+張:/.test(b.title || '')); if (tmpl[1]) { click(tmpl[1]); await sleep(2000); }
              const host = document.querySelector<HTMLElement>('[data-layout-content-wrapper]'), id = host?.dataset.layoutId;
              if (!host || !id) { ok = false; lines.push('✗ 跨頁拼圖：沒有佈局'); }
              else { await g.__abaiLayoutQA.fillTestLayout(id, files); await settle(); await sleep(1200);
                const framed = () => !!document.querySelector('svg[data-cell-selection-frame] rect[data-frame-snap="on"]');
                /* 用手指點「整格都看得到」的格子（直接 click 不會選中） */
                const pickCell = async () => { for (let k = 0; k < 2 && !framed(); k++) { const c = Array.from(host.querySelectorAll<HTMLElement>('[data-cell-id]')).map(e => e.getBoundingClientRect()).filter(b => b.width > 30 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight)[0]
                    ?? host.querySelector<HTMLElement>('[data-cell-id]')?.getBoundingClientRect(); if (!c) return; await tapAt(c.left + c.width / 2, c.top + c.height / 2); await sleep(900); } };
                await pickCell(); await see('跨頁拼圖，選佈局或格子');
                const page = document.querySelector('[data-page-id]') as HTMLElement, pr = page.getBoundingClientRect(), cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2, target = (document.elementFromPoint(cx, cy) as HTMLElement | null) ?? page;
                const fire = (type: string, d: number, n = 2) => { const pts = [[cx - d, cy], [cx + d, cy]].slice(0, n), all = pts.map(([x, y], i) => new Touch({ identifier: i + 1, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit));
                  target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : all, targetTouches: type === 'touchend' ? [] : all, changedTouches: all })); };
                fire('touchstart', 40, 1); fire('touchstart', 40); await raf(); for (let i = 1; i <= 20; i++) { fire('touchmove', 40 + 2 * i); await raf(); }
                await sleep(300); await see('跨頁拼圖，按著放大', false); fire('touchend', 80); await sleep(1300);
                await pickCell(); await see('跨頁拼圖，放大後選取', false); } }
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageGlass', name: '創意拼圖毛玻璃、馬賽克、玻璃磚：拖動跟手、按著＝放手、縮放按著＝放手', limitSec: 240, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any;
          try {
            const M = await import('./backdropMasks'), D = M.backdropMaskDiagnostics as any;
            const st = await creative(), r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, pe = sender(st);
            g.__abaiCollageAddText?.(); await sleep(1200);
            let last: { x: number; y: number } | null = null;
            for (const [name, dx, dy] of [['方形毛玻璃', -46, -52], ['方形馬賽克', 52, 40], ['方形玻璃磚', -40, 66]] as const) {
              await nothing(st); click(await waitFor(() => document.querySelector<HTMLElement>('[data-creative-tab="add"]'), 8000, '新增分頁')); await sleep(600);
              const sub = findButton(/新增貼圖/); if (sub) { click(sub); await sleep(700); }
              click(await waitFor(() => Array.from(document.querySelectorAll<HTMLElement>('button[aria-label]')).find(b => b.getAttribute('aria-label') === name) ?? null, 8000, name)); await sleep(1400);
              const c = chosen(); if (!c) { ok = false; lines.push(`✗ ${name}：放上去之後沒有選中`); continue; }
              const up0 = D.uploads, cpu0 = D.cpuFrames, reg0 = D.regions; D.lastError = '';
              const t = await press(pe, c.x, c.y, dx, dy); if (!speed(`拖${name}`, t, lines)) ok = false;
              if (!await heldSame(`拖${name}`, `glass-${name}`, () => spot(c.x + dx, c.y + dy, Math.min(90, c.w * .6)), () => pe('up', 41, c.x + dx, c.y + dy), lines)) ok = false;
              const bad = D.cpuFrames > cpu0 || !!D.lastError; if (bad) ok = false;
              lines.push(`${bad ? '✗' : '✓'} ${name}由顯示晶片畫：傳圖 ${D.uploads - up0} 次、只搬一塊 ${D.regions - reg0} 次、改用處理器 ${D.cpuFrames - cpu0} 次${D.lastError ? '、錯誤 ' + D.lastError : ''}`);
              last = { x: c.x + dx, y: c.y + dy };
            }
            await nothing(st);
            /* 「只算玻璃自己那一塊、沿用底下沒變的」要跟「全部丟掉、整張重算」一模一樣 */
            { const key = `glass-fresh-${Date.now() % 100000}`, cv = st.querySelector('canvas') as HTMLCanvasElement; const a = await bareGrab(`${key}-held`, st);
              M.disposeBackdropMasks(cv); D.whole = true; try { g.__abaiCollageRepaint?.(); await sleep(1200); if (a && await bareGrab(`${key}-settled`, st)) { if (!await heldDiff('只算一塊 vs 整張重算', key, lines, true)) ok = false; } } finally { D.whole = false; } }
            { const t = await spread(pe, cx, cy, 45, 90); if (!speed('有玻璃時兩指放大', t, lines)) ok = false;
              if (!await heldSame('有玻璃時縮放', 'glass-zoom', () => st, () => lift(pe, cx, cy, 90), lines)) ok = false;
              await spread(pe, cx, cy, 130, 20); lift(pe, cx, cy, 20); await sleep(1500); }
            lines.push(`（玻璃在 ${last ? `${last.x.toFixed(0)},${last.y.toFixed(0)}` : '-'}；照片由誰畫：${g.__abaiLayerWhy ? '網頁（' + g.__abaiLayerWhy + '）' : '原生'}）`);
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collagePickHaptic', name: '創意拼圖選中物件：手指點選輕震一下，新增、取消、重複點、拖動都不亂震', limitSec: 120, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any;
          const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          const clear = () => { g.__abaiHapticLog = []; }, kinds = () => ((g.__abaiHapticLog || []) as { kind: string }[]).map(x => x.kind), n = () => kinds().filter(v => v === 'select').length, text = () => kinds().join('、') || '沒震';
          try {
            const st = await creative(4), pe = sender(st);
            clear(); g.__abaiCollageAddText?.(); await sleep(1300); say(!n(), `新增文字不算選中：${text()}`); await nothing(st);
            const c = (st.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect(), mx = c.left + c.width / 2, my = c.top + c.height / 2;
            clear(); await tapAt(mx, my); await sleep(700); say(!!chosen() && n() === 1, `點文字：${text()}（要剛好一下）`);
            clear(); const a = chosen(); if (a) { pe('down', 41, a.x, a.y); for (let i = 1; i <= 12; i++) { pe('move', 41, a.x + 2 * i, a.y + 2 * i); await raf(); } pe('up', 41, a.x + 24, a.y + 24); await sleep(600); } say(!!a && !n(), `拖已經選中的文字：${text()}`);
            clear(); await nothing(st); await sleep(400); say(!n(), `點空白取消：${text()}`);
            const p = photoSpot(st); if (p) { clear(); await tapAt(p.x, p.y); await sleep(700); say(n() === 1, `點照片：${text()}（要剛好一下）`); } else say(false, '找不到照片（測試要修）');
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageFastNoSnap', name: '創意拼圖拖動文字：快速移動時不亮對齊線、不吸附；慢下來或停住才吸', limitSec: 90, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          try {
            const st = await creative(4), pe = sender(st); await nothing(st); g.__abaiCollageAddText?.(); await sleep(1300);
            const c = (st.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect(), mx = c.left + c.width / 2, my = c.top + c.height / 2;
            if (!chosen()) { await tapAt(mx, my); await sleep(800); } const a = chosen(); if (!a) return { ok: false, detail: '文字點不到（測試要修）' };
            /* 12/28 起：移動、吸附、對齊線都在原生。位置跟線的數量問原生 */
            const nat = await nativePlugin<any>('NativeCollageLayer').catch(() => null), cw = await liftReady(nat); let live: any = null, on = !!nat?.liftStat, base = 0;
            pe('down', 41, a.x, a.y); await sleep(120); if (on) { live = await nat.liftStat(); say(live.mode === 'drag', `按下去由原生接手（${live.mode}；${g.__abaiLift?.grab ?? '沒問'}；${cw}）`); }
            const watch = (async () => { while (on) { live = await nat.liftStat().catch(() => live); await sleep(0); } })();
            const byNative = !!live, end = await snapSpeedCheck({ say, move: (x, y) => pe('move', 41, x, y), pos: byNative ? () => ({ x: c.left + live.cx / live.cw * c.width, y: c.top + live.cy / live.ch * c.height }) : chosen, guides: byNative ? () => live.guides : () => document.querySelectorAll('[data-creative-alignment-guides] line').length,
              ...(byNative ? { snaps: () => live.snaps - base, clear: () => { base = live.snaps; }, slack: 48 } : {}), home: a, line: mx, frame: raf, sleep });
            on = false; await watch;
            pe('up', 41, end.x, end.y); await sleep(300); say(!document.querySelector('[data-creative-alignment-guides]'), '放手後對齊線收掉'); const f = chosen(); say(!!f && Math.abs(f.x - mx) < 1, `放手後真的停在中線上（差 ${f ? Math.abs(f.x - mx).toFixed(1) : '?'} 點）`);
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageGrabSharp', name: '創意拼圖：四邊長條往外、往裡都按得到，正中間仍是拖動；把字拉高之後邊緣一樣清楚', limitSec: 90, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); stepProg = lines.join('；'); }, st = await creative(2);
          for (const [name, add] of [['文字', () => g.__abaiCollageAddText?.()], ['空心星形', () => g.__abaiCollageAddOutline?.()]] as const) {
            await nothing(st); await add(); await sleep(1200); const c = st.querySelector('canvas')!.getBoundingClientRect(); if (!chosen()) { await tapAt(c.left + c.width / 2, c.top + c.height / 2); await sleep(700); } const a = chosen(); if (!a) { say(false, `${name}：點不到（測試要修）`); continue; }
            const at = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-grab-pad]')?.dataset.grabPad ?? '', pads = [...document.querySelectorAll<HTMLElement>('[data-grab-pad]')].filter(e => e.getBoundingClientRect().width > 0), miss: string[] = [];
            for (const e of pads) { const key = e.dataset.grabPad!, p = e.parentElement!.getBoundingClientRect(), dx = key === 'l' ? -1 : key === 'r' ? 1 : 0, dy = key === 't' ? -1 : key === 'b' ? 1 : 0; for (const d of [key === 'b' ? 6 : 16, -3]) if (at(p.left + p.width / 2 + dx * d, p.top + p.height / 2 + dy * d) !== key) miss.push(`${key}${d > 0 ? '外' : '裡'}`); }
            say(pads.length === 4 && !miss.length && !at(a.x, a.y), `${name}：${pads.length} 個長條往外往裡都按得到${miss.length ? `（沒按到 ${miss.join('、')}）` : ''}、正中間${at(a.x, a.y) ? '被吃掉' : '仍是拖動'}（${pads.map(e => `${e.dataset.grabPad} ${e.getBoundingClientRect().width.toFixed(0)}×${e.getBoundingClientRect().height.toFixed(0)}`).join('、')}）`); }
          return { ok, detail: lines.join('；') }; } },
        { id: 'collageHandleOnly', name: '創意拼圖：拉長條只擠壓，看得見的對面那邊釘住不移動（文字、星形、貼圖的四邊；原生和網頁兩條路；中途多碰一根手指）', limitSec: 200, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); stepProg = lines.join('；'); };
          const nat = await nativePlugin<any>('NativeCollageLayer').catch(() => null); if (!nat?.liftDrive) return { ok: false, detail: '✗ 這一版沒有原生物件圖層' };
          const st = await creative(4), pe = sender(st), real = Element.prototype.setPointerCapture, off = Element.prototype.releasePointerCapture, other: Record<string, string> = { l: 'r', r: 'l', t: 'b', b: 't' };
          const bars = () => { const m: Record<string, { e: HTMLElement; x: number; y: number }> = {}; for (const e of document.querySelectorAll<HTMLElement>('[data-stretch-handle] [data-stretch-bar]')) { const q = e.parentElement!.getBoundingClientRect(); if (q.width) m[e.dataset.stretchBar!] = { e: e.parentElement!, x: q.left + q.width / 2, y: q.top + q.height / 2 }; } return m; };
          try {
            for (const [name, add] of [['文字', () => g.__abaiCollageAddText?.()], ['空心發光星形', () => g.__abaiCollageAddOutline?.()], ['貼圖', async () => { await g.__abaiCollageAddMany?.(); }]] as const) {
              await nothing(st); await add(); await sleep(1300); const c = st.querySelector('canvas')!.getBoundingClientRect();
              if (!chosen()) { await tapAt(name === '貼圖' ? c.left + c.width * .6 : c.left + c.width / 2, name === '貼圖' ? c.top + c.height * .36 : c.top + c.height / 2); await sleep(700); }
              for (const web of [false, true]) for (const which of ['r', 'b', 'l', 't']) { const extra = web && which === 'b'; if (!web) await liftReady(nat); const was = bars(), h = was[which], o = was[other[which]]; if (!h || !o) { say(false, `${name}：找不到把手 ${which}`); continue; }
                const L = Math.hypot(h.x - o.x, h.y - o.y) || 1, far = which === 'r' || which === 'b' ? 26 : -17, dx = (h.x - o.x) / L * far, dy = (h.y - o.y) / L * far, fire = (type: string, x: number, y: number) => h.e.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
                Element.prototype.setPointerCapture = function () {}; Element.prototype.releasePointerCapture = function () {}; g.__abaiNoLift = web; fire('pointerdown', h.x, h.y); let on = web; for (let i = 0; i < 20 && !on; i++) { await sleep(25); on = (await nat.liftStat()).mode === 'side'; }
                if (!on) { say(false, `${name}：原生沒接手（${g.__abaiLift?.grab ?? '沒問'}）`); fire('pointerup', h.x, h.y); await sleep(400); continue; }
                if (web) for (let i = 1; i <= 20; i++) { if (extra && i === 7) pe('down', 42, h.x - 70, h.y + 60); fire('pointermove', h.x + dx * i / 20, h.y + dy * i / 20); if (extra && i > 7) pe('move', 42, h.x - 70 - i * 3, h.y + 60 + i * 2); await raf(); } else await nat.liftDrive({ from: [h.x, h.y], to: [h.x + dx, h.y + dy], ms: 500 });
                await sleep(200); fire('pointerup', h.x + dx, h.y + dy); if (extra) pe('up', 42, h.x - 130, h.y + 100); g.__abaiNoLift = false; Element.prototype.setPointerCapture = real; Element.prototype.releasePointerCapture = off; await sleep(800);
                const now = bars(), a = now[which], b = now[other[which]]; if (!a || !b) { say(false, `${name}：放手後選取不見了`); break; } const still = Math.hypot(b.x - o.x, b.y - o.y), miss = Math.hypot(a.x - h.x - dx, a.y - h.y - dy);
                say(still < 1.2 && miss < 2.5, `${name}${web ? '（網頁）' : '（原生）'}${extra ? '＋第二根手指' : ''} 拉 ${which}：對面動了 ${still.toFixed(2)} 點（要 <1.2）、拉的這邊離手指 ${miss.toFixed(2)} 點`); }
            }
          } finally { g.__abaiNoLift = false; Element.prototype.setPointerCapture = real; Element.prototype.releasePointerCapture = off; }
          return { ok, detail: lines.join('；') }; } },
        { id: 'collageLift120', name: '創意拼圖移動、縮放、旋轉物件：原生圖層每秒 120 格、緊跟手指、按著＝放手、放手不跳', limitSec: 240, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); stepProg = lines.join('；'); };
          const nat = await nativePlugin<any>('NativeCollageLayer').catch(() => null); if (!nat?.liftDrive) return { ok: false, detail: '✗ 這一版沒有原生物件圖層' };
          const fast = (label: string, d: any) => { const rate = d.ticks / Math.max(1, d.ms) * 1000, want = d.lowPower ? 60 : Math.min(120, d.maxHz || 60);
            say(!!d.ok && rate > want * .85 && d.slowest < 1000 / want * 3.2, `${label}：每秒 ${rate.toFixed(0)} 格（螢幕上限 ${want}${d.lowPower ? '、省電模式' : ''}）、最久一格 ${Number(d.slowest).toFixed(0)} 毫秒、畫面真的換了 ${d.steps} 次${d.ok ? '' : `；${d.why}`}`); };
          const drive = (o: any) => Promise.race([nat.liftDrive(o), sleep(o.ms + 2500).then(async () => ({ ok: false, ticks: 0, ms: 1, slowest: 0, off: 99, steps: 0, why: '沒有走完 ' + JSON.stringify(await nat.liftStat()) }))]) as Promise<any>;
          try {
            const st = await creative(4), pe = sender(st), m0 = await memMB();
            for (const [name, add] of [['文字', () => g.__abaiCollageAddText?.()], ['空心發光星形', () => g.__abaiCollageAddOutline?.()], ['貼圖', async () => { await g.__abaiCollageAddMany?.(); }]] as const) {
              await nothing(st); await add(); await sleep(1300); const c = st.querySelector('canvas')!.getBoundingClientRect();
              const aim = name === '貼圖' ? { x: c.left + c.width * .6, y: c.top + c.height * .36 } : { x: c.left + c.width / 2, y: c.top + c.height / 2 };
              if (!chosen()) { await tapAt(aim.x, aim.y); await sleep(700); } const a = chosen(); if (!a) { say(false, `${name}：點不到（測試要修）`); continue; }
              const ready = await liftReady(nat), s0 = await nat.liftStat(); say(s0.attached && s0.shown, `${name}：選中後交給原生（${ready}、物件圖 ${s0.px}）`); if (!s0.attached) continue;
              const grab = async (two = false) => { pe('down', 41, two ? a.x - 60 : a.x, a.y); if (two) { await raf(); pe('down', 42, a.x + 60, a.y); } for (let i = 0; i < 20; i++) { await sleep(25); const s = await nat.liftStat(); if (s.mode === (two ? 'pinch' : 'drag')) return true; } return false; };
              /* 移動 */
              const went = await grab(); say(went, `${name}：手指按下，原生接手（${g.__abaiLift?.grab ?? '沒問'}）`);
              if (went) { /* 只有原生那邊在動的話，網頁會以為手指停著不動、變成長按互換照片（真手指兩邊都收得到）→ 先讓網頁也看到手指動了 */ pe('move', 41, a.x + 12, a.y); await raf(); pe('move', 41, a.x, a.y); await raf();
                await watchPause(true); const d = await drive({ from: [a.x, a.y], to: [a.x + 70, a.y - 84], ms: 900 }); await watchPause(false); fast(`${name}移動`, d); say(d.off < .6, `${name}移動時跟手指最多差 ${Number(d.off).toFixed(2)} 點（要 <0.6）`);
                /* 剛好對齊別的東西時會有白色虛線（放手就消失，本來就該這樣）→ 挪開一點再比畫面 */
                let tx = 70, ty = -84; pe('move', 41, a.x + tx, a.y + ty); await sleep(400); for (let i = 0; i < 10 && (await nat.liftStat()).guides; i++) { tx -= 5; ty -= 4; pe('move', 41, a.x + tx, a.y + ty); await sleep(250); } const s = await nat.liftStat(); lines.push(`（${name}寬：選中時 ${a.w.toFixed(1)} 點、原生記 ${(s.w / s.cw * c.width).toFixed(1)}、圖層 ${s.pic?.map((v: number) => v.toFixed(1))}、放大 ${s.grown}、範圍 ${Number(s.kMin).toFixed(2)}～${Number(s.kMax).toFixed(2)}）`);
                if (!await heldSame(`${name}移動`, `lift-${name === '文字' ? 't' : name === '貼圖' ? 'i' : 's'}`, () => spot(a.x + tx, a.y + ty, Math.max(90, a.w * 1.1)), () => pe('up', 41, a.x + tx, a.y + ty), lines)) ok = false;
                const e = chosen(); lines.push(`（${name}放手後寬 ${e?.w.toFixed(1)}、圖層 ${(await nat.liftStat()).pic?.map((v: number) => v.toFixed(1))}）`); const ex = c.left + s.cx / s.cw * c.width, ey = c.top + s.cy / s.ch * c.height; say(!!e && Math.hypot(e.x - ex, e.y - ey) < .8, `${name}放手後選取框就在物件上（差 ${e ? Math.hypot(e.x - ex, e.y - ey).toFixed(2) : '?'} 點）`);
                pe('down', 41, a.x + tx, a.y + ty); await sleep(150); for (let i = 1; i <= 12; i++) { pe('move', 41, a.x + tx - tx * i / 12, a.y + ty - ty * i / 12); await raf(); } await sleep(200); pe('up', 41, a.x, a.y); await sleep(900); }
              /* 縮放＋旋轉 */
              await liftReady(nat); const b = chosen() ?? a; a.x = b.x; a.y = b.y; const pinched = await grab(true); say(pinched, `${name}：兩指按下，原生接手（${g.__abaiLift?.grab ?? '沒問'}）`); if (!pinched) { pe('up', 42, a.x + 60, a.y); pe('up', 41, a.x - 60, a.y); await sleep(600); }
              if (pinched) { await watchPause(true); const to = [a.x - 72, a.y - 34, a.x + 72, a.y + 34], d = await drive({ from: [a.x - 60, a.y, a.x + 60, a.y], to, ms: 1200 }); await watchPause(false); fast(`${name}縮放旋轉`, d);
                pe('move', 41, to[0], to[1]); pe('move', 42, to[2], to[3]); await sleep(500); const s = await nat.liftStat(), k = Math.hypot(144, 68) / 120, turn = (await import('./pinchTransform')).pinchRotation(0, Math.atan2(68, 144) * 180 / Math.PI).rotation;   // 轉不多時會慢慢跟上（起轉門檻），照同一條規則算
                say(Math.abs(s.grown - k) < .03 && Math.abs(s.rot - s0.rot - turn) < 1, `${name}大小、角度照手指走（放大 ${Number(s.grown).toFixed(2)} 倍、應 ${k.toFixed(2)}；轉 ${(s.rot - s0.rot).toFixed(1)} 度、應 ${turn.toFixed(1)}）`);
                if (name === '空心發光星形') say(s.redraws >= 8 && s.stale < .12, `縮放途中換上重畫的 ${s.redraws} 次、線條粗細最多差 ${(s.stale * 100).toFixed(1)}%（要 <12%）`);
                if (!await heldSame(`${name}縮放旋轉`, `liftz-${name === '文字' ? 't' : name === '貼圖' ? 'i' : 's'}`, () => spot(a.x, a.y, Math.max(90, a.w * 1.3)), () => { pe('up', 42, to[2], to[3]); pe('up', 41, to[0], to[1]); }, lines)) ok = false; }
              /* 拉右邊擠壓：左邊不動，按著＝放手 */
              await liftReady(nat); { const bars = [...document.querySelectorAll<HTMLElement>('[data-stretch-handle]')].filter(e => e.getBoundingClientRect().width > 0), h = bars.map(e => { const q = e.getBoundingClientRect(); return { e, x: q.left + q.width / 2, y: q.top + q.height / 2 }; }).sort((p, q) => q.x - p.x)[0];
                if (h) { const real = Element.prototype.setPointerCapture, off = Element.prototype.releasePointerCapture; Element.prototype.setPointerCapture = function () {}; Element.prototype.releasePointerCapture = function () {}; const fire = (type: string, x: number, y: number) => h.e.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: 'touch', bubbles: true, cancelable: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
                  try { const z0 = await nat.liftStat(); fire('pointerdown', h.x, h.y); let on = false; for (let i = 0; i < 20 && !on; i++) { await sleep(25); on = (await nat.liftStat()).mode === 'side'; } say(on, `${name}：按住右邊把手，原生接手（${g.__abaiLift?.grab ?? '沒問'}）`);
                    if (on) { const R = z0.rot * Math.PI / 180, dx = 34 * Math.cos(R), dy = 34 * Math.sin(R); await watchPause(true); const d = await drive({ from: [h.x, h.y], to: [h.x + dx, h.y + dy], ms: 900 }); await watchPause(false); fast(`${name}擠壓`, d); await sleep(300); const z = await nat.liftStat(); say(z.w > z0.w * 1.05, `${name}擠壓：寬 ${z0.w.toFixed(0)} → ${z.w.toFixed(0)}、途中重畫 ${z.redraws} 次`);   /* 對面有沒有動：看得見的那一邊，由 collageHandleOnly 量 */
                      if (!await heldSame(`${name}擠壓`, `lifts-${name === '文字' ? 't' : name === '貼圖' ? 'i' : 's'}`, () => spot(a.x, a.y, Math.max(90, a.w * 1.3)), () => { fire('pointerup', h.x + dx, h.y + dy); }, lines)) ok = false; }
                    else { fire('pointerup', h.x, h.y); await sleep(400); } } finally { Element.prototype.setPointerCapture = real; Element.prototype.releasePointerCapture = off; } } }
              if (!went || !st.isConnected || (await nat.liftStat()).mode !== 'idle') { pe('up', 42, a.x, a.y); pe('up', 41, a.x, a.y); await sleep(600); }
              if (name === '貼圖' || !ok) lines.push(`（經過：${(g.__abaiLiftTrace || []).slice(-24).join(' | ')}；現在 ${JSON.stringify(g.__abaiLiftNow?.() ?? '')}）`);
            }
            /* 按著貼圖不動＝長按互換：原生要放開，手指再拖時只有縮圖動、貼圖留在原地；放回自己身上＝什麼都沒發生 */
            { await liftReady(nat); const p = chosen(); if (!p) say(false, '長按：沒有選中貼圖（測試要修）'); else { pe('down', 41, p.x, p.y); let on = false; for (let i = 0; i < 10 && !on; i++) { await sleep(20); on = (await nat.liftStat()).mode === 'drag'; } await sleep(500); const m = (await nat.liftStat()).mode; say(on && m === 'idle', `長按貼圖拿起縮圖：原生先接手（${on ? '有' : '沒有'}）、長按成立後放開（${m}）`);
              const z0 = await nat.liftStat(); for (let i = 1; i <= 10; i++) { pe('move', 41, p.x + 4 * i, p.y + 3 * i); await raf(); } const z1 = await nat.liftStat(); say(Math.hypot(z1.cx - z0.cx, z1.cy - z0.cy) < .01, `拖縮圖時貼圖留在原地`); for (let i = 9; i >= 0; i--) { pe('move', 41, p.x + 4 * i, p.y + 3 * i); await raf(); } pe('up', 41, p.x, p.y); await sleep(1200);
              const e = chosen(); say(!!e && Math.hypot(e.x - p.x, e.y - p.y) < .8, `放回自己身上：貼圖沒有移動（差 ${e ? Math.hypot(e.x - p.x, e.y - p.y).toFixed(2) : '?'} 點）`); } }
            /* 很快地連續拖十次、拖到一半多一根手指：不能卡住、不能跑掉 */
            const q = chosen(); if (q) { let bad = 0; for (let i = 0; i < 10; i++) { const p = chosen() ?? q, dx = i % 2 ? -34 : 34; pe('down', 41, p.x, p.y); await sleep(40); for (let j = 1; j <= 8; j++) { pe('move', 41, p.x + dx * j / 8, p.y); await raf(); } pe('up', 41, p.x + dx, p.y); await sleep(260); const e = chosen(); if (!e || Math.abs(e.x - p.x - dx) > 5) bad++; }
              say(!bad, `連續快拖 10 次，每次都停在手指放開的地方（${bad} 次不對）`);
              const p = chosen() ?? q; await liftReady(nat); pe('down', 41, p.x, p.y); await sleep(120); pe('move', 41, p.x + 20, p.y); await raf(); pe('down', 42, p.x + 90, p.y); await sleep(120); pe('move', 42, p.x + 110, p.y); await sleep(120); pe('up', 42, p.x + 110, p.y); await sleep(100); pe('up', 41, p.x + 20, p.y); await sleep(900); const s = await nat.liftStat(); say(s.mode === 'idle' && !!chosen(), `拖到一半加一根手指再放開：正常結束（${s.mode}）`); }
            await nothing(st); const m1 = await memMB(); if (typeof m0 === 'number' && typeof m1 === 'number') say(m0 - m1 < 200, `可用記憶體 ${m0} → ${m1}MB（不能少超過 200）`);
            if (g.__abaiLift?.why) lines.push(`（最後一次沒交出去的原因：${g.__abaiLift.why}）`);
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageSwapLift', name: '創意拼圖長按互換：小圖彈起、跟手、放開都是最高幀率；沒換跟有換動作不同，換好的兩張輕輕動一下', limitSec: 120, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          try {
            const st = await creative(4), pe = sender(st); await nothing(st); const r = st.querySelector('canvas')!.getBoundingClientRect(), hit = (x: number, y: number) => g.__abaiHitPhoto?.(x, y) ?? null;
            const seen = new Map<number, { x: number; y: number; n: number }>(); for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) { const x = r.left + r.width * i / 24, y = r.top + r.height * j / 24, h = hit(x, y); if (typeof h !== 'number') continue; const s = seen.get(h) ?? { x: 0, y: 0, n: 0 }; s.x += x; s.y += y; s.n++; seen.set(h, s); }
            const mids = [...seen.values()].filter(s => s.n > 5).map(s => ({ x: s.x / s.n, y: s.y / s.n })); if (mids.length < 2) return { ok: false, detail: `只找到 ${mids.length} 張照片（測試要修）` };
            const s = st.getBoundingClientRect(); await swapLiftCheck({ say, send: (type, x, y) => pe(type, 41, x, y), a: mids[0], b: mids[1], off: { x: s.left + s.width / 2, y: s.top + 6 }, order: () => (g.__abaiCollageRegionOrder?.() ?? []).join(), box: () => st.querySelector('canvas')!.getBoundingClientRect(), sleep });
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageHoldThrough', name: '創意拼圖：照片上疊著文字也能長按拿起來；選中的文字長按是拖文字', limitSec: 120, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any;
          const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          const thumb = () => g.__abaiSwapLift?.done === null;   // 小圖由原生畫，網頁裡沒有這個元素
          try {
            const st = await creative(4), pe = sender(st), p = photoSpot(st); if (!p) return { ok: false, detail: '找不到照片區的照片（測試要修）' };
            g.__abaiCollageAddText?.(); await sleep(1300);
            const c = (st.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect(), mx = c.left + c.width / 2, my = c.top + c.height / 2;
            await tapAt(mx, my); await sleep(800); const a = chosen(); if (!a) return { ok: false, detail: '文字點不到（測試要修）' };
            await press(pe, a.x, a.y, p.x - a.x, p.y - a.y, 30); pe('up', 41, p.x, p.y); await sleep(700);
            const b = chosen(); say(!!b && Math.hypot(b.x - p.x, b.y - p.y) < 14, `文字拖到照片上面（差 ${b ? Math.hypot(b.x - p.x, b.y - p.y).toFixed(0) : '?'} 點）`);
            /* 已選中：長按再拖＝拖文字，不能變成拿起照片 */
            pe('down', 41, p.x, p.y); await sleep(560); const wrong = thumb(); for (let i = 1; i <= 12; i++) { pe('move', 41, p.x + 2 * i, p.y + 2 * i); await raf(); } pe('up', 41, p.x + 24, p.y + 24); await sleep(700);
            const d = chosen(); say(!wrong && !!d && !!b && Math.hypot(d.x - b.x, d.y - b.y) > 14, `選中的文字長按再拖：文字移動 ${d && b ? Math.hypot(d.x - b.x, d.y - b.y).toFixed(0) : '?'} 點、${wrong ? '卻拿起了照片' : '沒有拿起照片'}`);
            await nothing(st); const at = d ?? p; say((g.__abaiHitPhoto?.(at.x, at.y) ?? null) === null, '這一點最上面是文字、不是照片');
            pe('down', 41, at.x, at.y); await sleep(150); const early = thumb(); await sleep(450); const up = thumb(); pe('up', 41, at.x, at.y); await sleep(700);
            say(!early && up && !thumb(), `長按壓在文字底下的照片：0.15 秒${early ? '太早就' : '還沒'}拿起、0.6 秒${up ? '拿起來了' : '沒反應'}、放手${thumb() ? '沒收掉' : '就收掉'}`);
            /* 12/23 第二十六輪：按下去剛好卡住 0.45 秒（手機忙的時候）、手指已經在拖 → 要當成拖照片，不能變成拿起照片（以前時間一到就算長按） */
            await nothing(st); const q = photoSpot(st) ?? p; pe('down', 41, q.x, q.y); for (const t0 = performance.now(); performance.now() - t0 < 450;); await sleep(0);
            let took = false; for (let i = 1; i <= 12; i++) { pe('move', 41, q.x + 10 + 2 * i, q.y + 10 + 2 * i); await raf(); took = took || thumb(); } await sleep(250); took = took || thumb(); pe('up', 41, q.x + 34, q.y + 34); await sleep(700);
            say(!took, `按下去剛好卡住 0.45 秒、手指在拖：${took ? '卻拿起了照片' : '沒有誤認成長按'}`);
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageManyObjects', name: '創意拼圖放 40 個文字、圖形、貼圖：拖動跟手、按著＝放手', limitSec: 150, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any;
          try {
            const st = await creative(), r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, pe = sender(st);
            let n = 0; for (let i = 0; i < 10; i++) { n += await g.__abaiCollageAddMany?.() ?? 0; await sleep(150); } await sleep(2500);
            const c = (st.querySelector('canvas') as HTMLCanvasElement).getBoundingClientRect(), x = c.left + c.width * .6, y = c.top + c.height * .36;
            await tapAt(x, y); await sleep(900); const a = chosen(); if (!a) return { ok: false, detail: `放了 ${n} 個，點不到貼圖（測試要修）` };
            const t = await press(pe, a.x, a.y, 60, -50); if (!speed(`${n} 個物件，拖其中一個`, t, lines)) ok = false;
            { const q = st.querySelector('canvas')!.getBoundingClientRect(), d = devicePixelRatio; lines.push(`（畫布在第 ${(q.left * d).toFixed(2)},${(q.top * d).toFixed(2)} 像素、${(q.width * d).toFixed(2)}×${(q.height * d).toFixed(2)}）`); }
            if (!await heldSame('很多物件時拖一個', 'many', () => spot(a.x, a.y, 90), () => pe('up', 41, a.x + 60, a.y - 50), lines)) ok = false;
            await nothing(st); const z = await spread(pe, cx, cy, 45, 90); if (!speed(`${n} 個物件，兩指放大`, z, lines)) ok = false;
            if (!await heldSame('很多物件時縮放', 'many-zoom', () => st, () => lift(pe, cx, cy, 90), lines)) ok = false;
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'collageZoomBusy', name: '創意拼圖：36 張照片＋60 個符號，剛改完東西馬上縮放、拖動也要跟空的時候一樣順', limitSec: 240, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          const tell = (v: number[]) => { const q = [...v].sort((x, y) => x - y); return `平均 ${(q.reduce((x, y) => x + y, 0) / Math.max(1, q.length)).toFixed(1)}、九成五 ${(q[Math.floor(q.length * .95)] ?? 0).toFixed(0)}、最久 ${(q[q.length - 1] ?? 0).toFixed(0)} 毫秒`; };
          try {
            const st = await creative(3), r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, pe = sender(st), H = () => g.__abaiCollageHeavy;
            await nothing(st); { const t = await spread(pe, cx, cy, 45, 90); await lift(pe, cx, cy, 90); lines.push(`空的（對照）縮放：${tell(t)}`); await sleep(1200); }
            await H().photos([...await photos(20), ...await photos(16)]); H().spread(); await sleep(2500); for (let i = 0; i < 60; i++) { H().symbol('✦✿❀★♡'[i % 5], i); if (i % 6 === 5) await raf(); } await sleep(3000); say(H().count() === 96, `畫面上 ${H().count()} 個物件`);
            for (const ms of [100, 300, 600, 1000, 2000]) { H().move(3, 2); H().pick(null); await sleep(ms); const t = await spread(pe, cx, cy, 45, 90); await lift(pe, cx, cy, 90); say(t.length > 8 && Math.max(...t) < 34, `改完 ${ms} 毫秒就縮放：${t.length} 格，${tell(t)}${Math.max(...t) > 24 ? `（第 ${t.map((v, i) => v > 24 ? i : -1).filter(i => i >= 0).join('、')} 格）` : ''}`); await sleep(1500); }
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        /* 1/2 使用者：動畫頁縮放也要原生。過場是原生圖層自己滑（slideOnePiece），這裡確認東西很多時也沒有退回網頁、按下去不會等 */
        { id: 'collageFilmSmall', name: '創意拼圖：影片縮很小也清楚、沒有鋸齒（預覽、存檔都看）', run: async (): Promise<StepOut> => {
      const out: string[] = []; let ok = true; const g = window as any, say = (good: boolean, t: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${t}`); note(`小影片 ${good ? '✓' : '✗'} ${t}`); };
      const { nativePlugin } = await import('./nativeBridge'), qa = await nativePlugin<any>('ABAIQA').catch(() => null), F = await import('./nativeQAFilm'); if (!qa) return { ok: true, detail: '電腦上略過' };
      try {
        await creative(1); await g.__abaiCollageHeavy.photos([await F.stripeClip(qa)]); await sleep(2500); g.__abaiCollageHeavy.pick(null);
        for (const k of [.3, .16, .09]) { g.__abaiCollageHeavy.shrink(k); await sleep(1200); const s = await F.grabStripes(qa, g.__abaiCollageHeavy.where()); say(F.goodStripes(s), `預覽，影片寬 ${(k * 100).toFixed(0)}%：${F.tellStripes(s)}`); }
        for (const mode of ['product']) {
          const audit = { mode, used: false }; g.__abaiNativeCompositionQA = audit; const b = g.__abaiCollageHeavy.shrink(.12) as number[]; await sleep(800);
          click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕')); await sleep(1200); click(await waitFor(() => findButton(/儲存影片/), 5000, '儲存影片'));
          const v = await waitFor(() => document.querySelector('[data-export-media] video') as HTMLVideoElement | null, 300000, '影片成品'); await waitFor(() => v.readyState >= 2, 20000, '影片可以播');
          const s = await F.fileStripes(v, b, sleep); say(!!s && F.goodStripes(s), `成品（${audit.used ? '原生一次合成' : '逐格合成'}）${v.videoWidth}×${v.videoHeight}：${s ? F.tellStripes(s) : '讀不到畫面'}`);
          const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(1500); }
        }
      } catch (e: any) { say(false, `出錯：${String(e?.message ?? e)}`); } finally { delete g.__abaiNativeCompositionQA; const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(800); } await backHome(); await sleep(1200); }
      return { ok, detail: out.join('；') };
    } },
    { id: 'collageMotionBusy', name: '創意拼圖：36 張照片＋60 個符號，進出動畫頁的縮放仍由原生每秒 120 格帶、按下就動', limitSec: 240, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          try {
            const st = await creative(3), nat: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null), H = () => g.__abaiCollageHeavy, tab = (n: string) => document.querySelector(`[data-creative-tab="${n}"]`) as HTMLElement;
            if (!nat) return { ok: true, detail: '電腦上沒有原生圖層，略過' };
            let begun = -1, t0 = 0; const ear = await nat.addListener('slideBegin', (d: any) => { if (begun < 0) begun = (d.at ?? Date.now()) - t0; });
            const go = async (to: string) => { await watchPause(true); begun = -1; t0 = Date.now(); click(tab(to)); await sleep(1500); await watchPause(false); return begun; };
            const both = async (label: string) => { await nothing(st); await sleep(600); g.__abaiSlides = []; await nat.gestureStat?.().catch(() => null); const a = await go('motion'); await sleep(1800); const gaps: number[] = []; let last = performance.now(); for (let i = 0; i < 90; i++) { await raf(); const n = performance.now(); gaps.push(n - last); last = n; } gaps.sort((x, y) => x - y); const b = await go('setting'); await sleep(900);
              const gs: any = await nat.gestureStat?.().catch(() => null), ran = (g.__abaiSlides ?? []) as string[]; say(ran.length === 2 && !ran.some(s => /：/.test(s)) && (gs?.slideRuns ?? 0) === 2 && (gs?.slideMidOff ?? 99) < 1.5, `${label}：過場 ${ran.join('、') || '沒有'}；原生自己滑 ${gs?.slideRuns ?? 0}/2 次、走到一半離該在的位置 ${(gs?.slideMidOff ?? -1).toFixed(2)} 點`);
              lines.push(`${label}：按下後 進 ${a.toFixed(0)}／出 ${b.toFixed(0)} 毫秒開始動；動畫播放中網頁平均 ${(gaps.reduce((x, y) => x + y, 0) / gaps.length).toFixed(1)}、九成五 ${gaps[85].toFixed(0)} 毫秒`); return [a, b]; };
            const few = await both('少量'); await H().photos([...await photos(20), ...await photos(16)]); H().spread(); await sleep(2500); for (let i = 0; i < 60; i++) { H().symbol('✦✿❀★♡'[i % 5], i); if (i % 6 === 5) await raf(); } await sleep(3000); say(H().count() === 96, `畫面上 ${H().count()} 個物件`);
            const many = await both('96 個物件'); say(many[0] >= 0 && many[0] < Math.max(120, few[0] + 60), `進動畫頁：96 個物件比少量多等 ${(many[0] - few[0]).toFixed(0)} 毫秒`); ear?.remove?.();
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        /* 1/1 使用者：同一個專案放很多照片、貼圖、符號，從編輯到存檔都要順。這裡不用手勢（電腦上也量得到）：整張重畫、連續新增、移動、復原各花多久，記憶體有沒有疊高 */
        { id: 'collageHeavy', name: '創意拼圖放 36 張照片＋60 個符號：重畫、連續新增、移動、復原都要順，記憶體不疊高', limitSec: 300, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any; const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          const tell = (v: number[]) => { const a = [...v].sort((x, y) => x - y); return `平均 ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1)}、九成五 ${a[Math.floor(a.length * .95)].toFixed(0)}、最久 ${a[a.length - 1].toFixed(0)} 毫秒`; };
          const run = async (n: number, f: (i: number) => void) => { const gaps: number[] = []; await watchPause(true);   /* 測試工具每 0.1 秒截一次整個螢幕，量的時候要停 */ let last = await raf() as unknown as number; last = performance.now(); for (let i = 0; i < n; i++) { f(i); await raf(); const t = performance.now(); gaps.push(t - last); last = t; } await watchPause(false); return gaps; };
          const cost = (n: number) => { const t: number[] = []; for (let i = 0; i < n; i++) { const a = performance.now(); g.__abaiCollageRepaint?.(); const c = document.querySelector('[data-creative-stage] canvas') as HTMLCanvasElement; c.getContext('2d')!.getImageData(0, 0, 1, 1); t.push(performance.now() - a); } return t.sort((a, b) => a - b)[n >> 1]; };
          try {
            await creative(3); const H = () => g.__abaiCollageHeavy, base = cost(5); const fs = [...await photos(20), ...await photos(16)], t0 = performance.now(); await H().photos(fs); H().spread(); await sleep(2500);
            say(H().count() === 36, `36 張照片都放進去了（${H().count()}，${((performance.now() - t0 - 2500) / 1000).toFixed(1)} 秒、物件照片共 ${H().imageMB()}MB）`);
            lines.push(`整張重畫：沒有物件 ${base.toFixed(1)}、36 張照片 ${cost(7).toFixed(1)} 毫秒`); { await run(5, () => H().move(3, 1)); await sleep(3000); const mv = await run(160, () => H().move(3, .2)); say(Math.max(...mv) < 60, `36 張時移動一張（網頁自己動）：${tell(mv)}（不能有一格卡到 60 毫秒；留著的照片 ${H().pinnedMB()}MB）`); }
            { const grab = () => { g.__abaiCollageRepaint?.(); const c = document.querySelector('[data-creative-stage] canvas') as HTMLCanvasElement; return c.getContext('2d')!.getImageData(0, 0, c.width, c.height); };
              const a = grab(); H().pinOff(true); const b = grab(); H().pinOff(false); let sum = 0, big = 0; for (let i = 0; i < a.data.length; i += 4) { const d = Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])); sum += d; if (d > 24) big++; } const n = a.data.length / 4;
              say(sum / n < 1 && big / n < .002, `留著的照片跟原圖畫的看不出差別（平均差 ${(sum / n).toFixed(2)}／255、明顯不同的點 ${(big / n * 100).toFixed(3)}%）`); }
            const add = await run(60, i => H().symbol('✦✿❀★♡'[i % 5], i)); await sleep(400); say(H().count() === 96 && Math.max(...add) < 130, `連續加 60 個符號：${tell(add)}（剛開始 ${(add.slice(5, 15).reduce((a, b) => a + b, 0) / 10).toFixed(1)}、最後 ${(add.slice(-10).reduce((a, b) => a + b, 0) / 10).toFixed(1)}；共 ${H().count()} 個）`);
            await sleep(1200); lines.push(`整張重畫：96 個物件 ${cost(7).toFixed(1)} 毫秒`); lines.push(`96 個時移動一個符號：${tell(await run(40, () => H().move(80, 1)))}`); H().pick(null); await sleep(900);
            const before = H().ids().join(), Q = () => g.__abaiCollageQA; const un = await run(10, () => Q().undo()); await sleep(300); const gone = H().blank(); const less = H().ids().join() !== before || Q().hist().idx < Q().hist().n - 1; const re = await run(10, () => Q().redo()); await sleep(600); await sleep(1500); { const held = g.__abaiTierHeld?.() ?? {}; say(gone === 0 && H().blank() === 0, `復原、重做後沒有照片變空白（復原後 ${gone}、重做後 ${H().blank()}）`); say((held.oldMB ?? 0) < 30, `換下來的舊照片有放掉（還留 ${held.oldMB}MB，要 30 以下；正在用的 ${held.mb}MB）`); }
            say(less && H().ids().join() === before, `復原十次、重做十次回到原樣：復原 ${tell(un)}；重做 ${tell(re)}`);
            /* 草稿：一個都不能少（關掉 App 再接回來靠的就是這份） */
            { const T = await import('./toolDraft'), t1 = performance.now(); let n = 0; for (let i = 0; i < 40 && n !== 96; i++) { await sleep(500); const d: any = await T.loadDraft().catch(() => null); n = d?.state?.objects?.length ?? 0; } say(n === 96, `草稿裡有 ${n} 個物件（要 96，${((performance.now() - t1) / 1000).toFixed(1)} 秒內存好）`); }
            /* 匯出：跟預覽同一張畫面，照片有換成夠清楚的，記憶體不爆 */
            { const small = (im: CanvasImageSource, w: number, h: number) => { const c = document.createElement('canvas'); c.width = 240; c.height = Math.round(240 * h / w); const x = c.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height).data; };
              H().pick(null); await sleep(600); g.__abaiCollageRepaint?.(); const c = document.querySelector('[data-creative-stage] canvas') as HTMLCanvasElement, want = small(c, c.width, c.height), t1 = performance.now();
              click(await waitFor(() => findButton(/^儲存$/), 10000, '儲存')); const item = await waitFor(() => findButton(/儲存圖片/), 2500, '儲存圖片').catch(() => null); if (item) click(item);
              const im = await waitFor(() => [...document.querySelectorAll<HTMLImageElement>('[data-export-screen] [data-export-media] img')].find(x => x.complete && x.naturalWidth > 1) ?? null, 120000, '成品'), sec = (performance.now() - t1) / 1000; await sleep(2500); const pic = new Image(); pic.src = im.currentSrc || im.src; await pic.decode(); const got = small(pic, pic.naturalWidth, pic.naturalHeight); pic.removeAttribute('src');
              let sum = 0, big = 0; const n = Math.min(want.length, got.length) / 4; for (let i = 0; i < n * 4; i += 4) { const d = Math.max(Math.abs(want[i] - got[i]), Math.abs(want[i + 1] - got[i + 1]), Math.abs(want[i + 2] - got[i + 2])); sum += d; if (d > 48) big++; }
              { const v = (a: Uint8ClampedArray) => { let s = [0, 0, 0, 0]; for (let i = 0; i < a.length; i++) s[i % 4] += a[i]; return s.map(x => Math.round(x / a.length * 4)).join(','); }; lines.push(`（平均色 預覽 ${v(want)}｜成品 ${v(got)}；預覽畫布 ${c.width}×${c.height}）`); await (await import('./nativeQAOver')).keepShot('heavy-export', { left: 0, top: 0, width: innerWidth, height: innerHeight }); }
              say(Math.abs(want.length - got.length) < 2000 && sum / n < 6 && big / n < .02 && sec < 60, `96 個物件匯出：${im.naturalWidth}×${im.naturalHeight}、${sec.toFixed(1)} 秒，跟預覽同一張畫面（縮小後平均差 ${(sum / n).toFixed(1)}／255、明顯不同 ${(big / n * 100).toFixed(2)}%）`); }
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          return { ok, detail: lines.join('；') };
        } },
        /* 1/2 手機抓到的真閃退：創意拼圖接回草稿時，36 張物件照片都整張原圖解開，網頁程序被收掉、重開再接回又被收掉，連續 11 次 */
        { id: 'collageResume36', name: '創意拼圖 36 張照片：存成專案、再打開兩次，照片都在、復原不變空白、記憶體不爆', limitSec: 300, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, prior = g.__abaiQAExitAnswer, say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
          const T = await import('./toolDraft'), old = new Set((await T.listEditableProjects()).map(p => p.id)); let made = '';
          const H = () => g.__abaiCollageHeavy, home = () => waitFor(() => document.querySelector('[data-creative-stage]') ? null : findButton(TOOL_ENTRY.collage), 60000, '回到首頁');
          const leave = async (how: string) => { g.__abaiQAExitAnswer = how; click(await waitFor(() => document.querySelector<HTMLElement>('button[aria-label="返回主頁"]'), 8000, '返回')); await home(); await sleep(1500); };
          const ready = () => (H()?.count() === 37 && H().missing() === 0 && H().blank() === 0) || null;
          const look = () => { g.__abaiCollageRepaint?.(); const c = document.querySelector('[data-creative-stage] canvas') as HTMLCanvasElement, s = document.createElement('canvas'); s.width = s.height = 200; const x = s.getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, 200, 200); return x.getImageData(0, 0, 200, 200).data; };
          try {
            await creative(3); const png = await photos(1, { w: 2000, h: 2000, png: true }), fs = [...await photos(18), ...await photos(18), ...png]; await H().photos(fs); H().spread(); await sleep(3500); H().pick(null); await sleep(900);
            const want = look(); await sleep(2500); await leave('save'); made = (await T.listEditableProjects()).find(p => !old.has(p.id))?.id || ''; if (!made) return { ok: false, detail: '沒有存成專案' };
            for (let round = 1; round <= 2; round++) {
              g.__abaiQANav('projects'); const card = await waitFor(() => document.querySelector<HTMLElement>(`[data-project-card$="${made}"] button`), 10000, '專案卡片'); await sleep(800);
              let peak = 0, on = true; const watch = (async () => { while (on) { peak = Math.max(peak, heapTraceMB()); await sleep(40); } })(), t0 = performance.now();
              click(card); await waitFor(ready, 40000, '接回後的照片'); const shown = performance.now() - t0; await sleep(5000); H().pick(null); await sleep(600); on = false; await watch;
              say(!!ready(), `第 ${round} 次打開：37 個物件的照片都在（${(shown / 1000).toFixed(1)} 秒）`); say(shown < 10000, `第 ${round} 次打開：${(shown / 1000).toFixed(1)} 秒內全部出現（要 <10）`);
              say(peak <= 700, `第 ${round} 次打開：照片等大塊記憶體最高 ${peak}MB（要 ≤700；以前約 1900MB 會閃退）`);
              const got = look(); let sum = 0, big = 0; for (let i = 0; i < got.length; i += 4) { const d = Math.max(Math.abs(got[i] - want[i]), Math.abs(got[i + 1] - want[i + 1]), Math.abs(got[i + 2] - want[i + 2])); sum += d; if (d > 48) big++; }
              say(sum / 40000 < 6 && big / 40000 < .02, `第 ${round} 次打開：畫面跟存之前一樣（平均差 ${(sum / 40000).toFixed(2)}、明顯不同 ${(big / 400).toFixed(2)}%）`);
              H().move(3, 5); await sleep(900); g.__abaiCollageQA.undo(); await sleep(700); say(H().missing() === 0 && H().blank() === 0, `第 ${round} 次打開：改一下再復原到最初，沒有照片不見（不見 ${H().missing()}、空白 ${H().blank()}）`);
              await leave(round === 1 ? 'save' : 'discard');
            }
          } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); }
          finally { g.__abaiQAExitAnswer = prior; if (made) await T.removeEditableProject(made); }
          return { ok, detail: lines.join('；') };
        } },
        { id: 'layoutFontFirst', name: '剛加的新字型馬上存檔，跟字型全到之後存的一樣', limitSec: 180, run: async (): Promise<StepOut> => {
          const lines: string[] = []; let ok = true; const g = window as any, urls: string[] = [];
          const read = async (u: string) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d', { willReadFrequently: true })!; x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; c.width = c.height = 0; im.src = ''; return d; };
          const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n; };
          try {
            const F = await import('./fonts'), f = await photos(2); g.__abaiQAFiles = () => f; click(await waitFor(() => findButton(TOOL_ENTRY.layout), 20000, '跨頁拼圖')); await settle(); await sleep(1500);
            const Q = () => g.__abaiLayoutQA, shot = async () => { const r = await Q().exportStill(); if (!r?.urls?.length) throw new Error('靜音匯出沒有拿到頁面'); urls.push(...r.urls); return read(r.urls[0]); };
            const pw: number = Q().previewW, ph: number = Q().previewH, cold = F.FONTS.filter(x => !F.fontCssLoaded(x.name) && x.name !== F.DEFAULT_FONT), cats = [...new Set(cold.map(x => x.category))];
            for (const cat of cats.slice(0, 3)) { const fam = cold.find(x => x.category === cat)!.name, base = await shot();
              Q().addText({ text: 'ABAI 初雪 2026', fontFamily: fam, fontSize: 40, bold: true, color: '#FF00FF', x: pw * .15, y: ph * .4, width: pw * .7, height: ph * .2 });
              await sleep(60); const first = await shot(); await F.waitForFont(fam, 700, false, 'ABAI 初雪 2026'); await sleep(3500); const later = await shot();
              const got = F.fontCssLoaded(fam), ink = apart(base, later), diff = apart(first, later);
              if (!got) { lines.push(`（${fam}：沒抓到字型（沒有網路？），這個沒測到）`); continue; }
              const good = ink > 2000 && diff <= ink * .001; if (!good) ok = false;
              lines.push(`${good ? '✓' : '✗'} ${fam}（${cat}）：剛加就存 vs 字型到齊後再存，不一樣的像素 ${diff}（文字本身 ${ink}，要 ${Math.floor(ink * .001)} 以下）`); }
            if (!cats.length) lines.push('（所有字型都已經載過，這次沒有可以測的冷字型）');
          } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；` + lines.join('；') }; }
          finally { urls.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } }); }
          return { ok, detail: lines.join('；') };
        } },
      ]; })(),
    /* 12/22 第二十四輪：簡易拼圖「全部照片」的特效改由原生直接算在拼好的整張上（VHS、低保真、噪點、漏光…），發光類（柔光）先算光、再調色。
       這次可能弄壞的地方一項一項驗：① 拖強度時（手指還按著）跟放手後一樣清楚、一樣顏色、位置不動 ② 每一格的時間 ③ 第一次套（著色器要編譯）畫面不能黑一下、照片不能不見
       ④ 放大 2 倍再縮回來跟放大前一模一樣（光暈、雜訊要留在照片上）⑤ 存出來跟畫面一樣 ⑥ 一種換一種，可用記憶體不能一直掉 */
    { id: 'editCollageAllFx', name: '拼圖「全部照片」特效：拖動中＝停下來＝存檔、第一次套不閃、放大縮回一模一樣、記憶體不疊高', limitSec: 300, run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const g = window as any; const bad = (t: string) => { ok = false; lines.push(`✗ ${t}`); };
      try {
        const f = await photos(4); g.__abaiQAFiles = () => f; pickInto('collage')(f); await settle(); await sleep(1500);
        const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(900); }
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        const fxTab = buttons().find(b => (b.textContent || '').trim() === '特效'); if (!fxTab) return { ok: false, detail: '找不到「特效」分頁' }; click(fxTab); await sleep(900);
        const state = () => g.__abaiLayerState, nat = await nativePlugin<{ timing(): Promise<{ cpu: number[]; gpu: number[] }> }>('NativeCollageLayer').catch(() => null);
        if (!nat) bad('這裡沒有原生照片層（電腦上空跑）：只看得到網頁畫的');
        /* 原生把最新那一版畫上去了（第一次要編譯著色器，最多等 15 秒），而且沒有退回網頁畫 */
        const drawn = async (what: string) => {
          const t0 = performance.now(); await sleep(300); if (!nat) { await sleep(900); return true; }
          while (performance.now() - t0 < 15000 && !(state()?.ready && state().drawn >= state().gen && !g.__abaiLayerWhy)) await sleep(50);
          const good = state()?.ready && state().drawn >= state().gen && !g.__abaiLayerWhy;
          /* 12/24：沒畫好時把原生自己的狀態印出來（在等照片、等工作複本、還是退回） */
          if (!good) { const api: any = await nativePlugin<any>('NativeCollageLayer').catch(() => null), gs: any = await api?.gestureStat?.().catch(() => null);
            bad(`${what}：原生沒有接手（原生錯誤：${state()?.lastError || '沒有回報'}；${String(g.__abaiLayerWhy || '15 秒內沒畫好').slice(0, 60)}；原生狀態 ${gs?.draw || '沒有'}；補送工作複本 ${state()?.workAsk ?? 0} 次）`); }
          return !!good;
        };
        const card = (id: string) => [...document.querySelectorAll<HTMLElement>(`[data-fx-card="${id}"]`)].find(c => c.getBoundingClientRect().height > 0);
        const pair = async (label: string, key: string, before: () => Promise<unknown>, after: () => Promise<unknown>) => { await before(); const a = await heldGrab(`${key}-held`, st, true); await after(); if (a && await heldGrab(`${key}-settled`, st, true) && !await heldDiff(label, key, lines)) ok = false; };
        const cv = () => (st.querySelector('canvas') as HTMLCanvasElement | null) ?? st, raf = () => new Promise<number>(r => requestAnimationFrame(r));
        const pinch = async (from: number, to: number) => {
          const r = st.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
          const pe = (type: string, id: number, px: number) => cv().dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: y, pointerType: 'touch', pointerId: id, isPrimary: id === 21 }));
          pe('pointerdown', 21, x - from); await raf(); pe('pointerdown', 22, x + from); await raf();
          for (let i = 1; i <= 16; i++) { const d = from + (to - from) * i / 16; pe('pointermove', 21, x - d); pe('pointermove', 22, x + d); await raf(); }
          await sleep(120); pe('pointerup', 22, x + to); pe('pointerup', 21, x - to); await sleep(1500);
        };
        let mem0 = NaN, memN = NaN;
        for (const [id, name] of [['fxVhs', 'VHS'], ['fxLowfi', '低保真'], ['colorNoise', '噪點'], ['lightLeak', '漏光'], ['fxVignette', '暗角'], ['softLight', '柔光']] as const) {
          crumb(`全部照片特效：${name}`);
          const c = card(id); if (!c) { bad(`找不到「${name}」`); continue; }
          c.scrollIntoView({ inline: 'center', block: 'nearest' }); await sleep(300);
          /* ③ 套上去那一下逐格錄影：不能黑、不能閃、照片不能不見 */
          const on = await filmStart(st); click(c); await sleep(1800); const film = on ? await filmStop() : null;
          if (on && !filmJudge(`套上${name}`, 'tap', film, lines)) ok = false;
          if (!await drawn(name)) continue;
          /* ①② 拖強度：按著（最後一下之後 0.1 秒）跟放手後 1.2 秒比；順便看每一格多久、原生每次多久 */
          const sl = visibleSliders()[0]; if (!sl) { bad(`「${name}」沒有強度滑桿`); continue; }
          try { await nat?.timing(); } catch { /* 舊版沒有 */ }
          const key = `allfx-${id}-${Date.now() % 100000}`; let got = false;
          const fl = await dragSlider(sl, 60, undefined, async phase => { if (phase === 'held') got = await heldGrab(`${key}-held`, st, true); if (phase === 'settled' && got) got = await heldGrab(`${key}-settled`, st, true); });
          if (got && !await heldDiff(`全部照片 ${name}：拖強度`, key, lines)) ok = false;
          let native = ''; try { const t = await nat?.timing(); const md = (a: number[]) => a.length ? a.slice().sort((p, q) => p - q)[a.length >> 1].toFixed(1) : '-'; if (t) native = `；原生畫 ${t.cpu.length} 次、CPU 中位 ${md(t.cpu)}ms、GPU 中位 ${md(t.gpu)}ms`; } catch { /* 舊版沒有 */ }
          const good = smooth(fl); if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} 全部照片 ${name}：${fmt(fl)}${native}`);
          if (state()?.lastError) bad(`${name}：原生回報「${state().lastError}」`);
          const m = Number(await memMB()); if (Number.isNaN(mem0)) mem0 = m; memN = m;
          /* ④ 放大 2 倍再縮回來：特效不能留在原地、不能錯開（柔光的光暈以前放大時會跟照片對不上） */
          if (id === 'softLight' || id === 'fxVhs') { await pair(`全部照片 ${name}：放大 2 倍再縮回來`, `allfx-zoom-${id}-${Date.now() % 100000}`, async () => { await sleep(300); }, async () => { await pinch(40, 80); await drawn(`${name}（放大）`); await pinch(80, 38); await sleep(1200); }); }
        }
        if (mem0 > 0 && memN > 0) { const less = mem0 - memN, good = less <= 80; if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} 連換 6 種特效：可用記憶體 ${mem0}→${memN}MB（少 ${less.toFixed(0)}，要 ≤80）`); }
        /* ⑤ 存出來跟畫面一樣：把成品蓋在畫面同一個位置截圖比。特效＋調節一起開，順便驗先後順序（柔光：先算光、再調色） */
        const setFx = g.__abaiCollageSetPhotoFx;
        if (typeof setFx !== 'function') bad('這版沒有套調整的測試入口');
        else for (const [name, own, all] of [['VHS＋調節', null, { fxVhs: 60, exposure: 12 }], ['柔光＋調節', null, { soft: 60, softThreshold: 80, softRadius: 100, exposure: 12, tint: 10 }], ['單張 VHS＋整體調節', { fxVhs: 60 }, { exposure: 12, tint: 10 }]] as const) {
          crumb(`全部照片特效：存檔 ${name}`);
          await setFx(own ?? {}, false, all); await sleep(1500); if (!await drawn(`存檔前 ${name}`)) continue;
          const box = (cv().parentElement ?? st).getBoundingClientRect(), at = { getBoundingClientRect: () => box } as unknown as Element, key = `allfx-save-${Date.now() % 100000}`;
          const a = await heldGrab(`${key}-held`, at, true);
          delete g.__abaiNativePhotoExport; delete g.__abaiNativePhotoExportWhy;
          click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕'));
          const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
          const screen = await waitFor(() => document.querySelector('[data-export-screen]'), 120000, '成品頁');
          const im = await waitFor(() => [...screen.querySelectorAll('img')].find(i => i.naturalWidth >= 400), 30000, '成品圖');
          const show = new Image(); show.src = im.src; Object.assign(show.style, { position: 'fixed', zIndex: '2147483647', left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
          document.body.appendChild(show); try { await show.decode(); } catch { /* 已經解好 */ } await sleep(400);
          const b = a && await heldGrab(`${key}-settled`, at, true); show.remove(); show.src = '';
          const how = g.__abaiNativePhotoExportWhy ?? g.__abaiNativePhotoExport; if (how !== 'ok') bad(`存檔 ${name}：原生合成沒有用上（${how ?? '沒有走到分塊存檔'}）`);
          if (b && !await heldDiff(`存檔 ${name}：成品縮到 1 倍 vs 畫面（網頁 vs 原生）`, key, lines, true)) ok = false;
          const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(900); }
        }
      } catch (e: any) { ok = false; lines.push(`出錯：${String(e?.message ?? e)}`); }
      finally { try { await g.__abaiCollageSetPhotoFx?.({}, false, null); } catch { /* 已經離開 */ } await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/19 v134 隔離副本：一輪收齊「離開存檔耗時＋草稿完整」「全部→單張滑桿」「模板冷啟動」的證據。
       真螢幕錄影（recStart/recStop）同時判閃黑與單格卡頓；沒開成就只報網頁量到的，不算通過 */
    /* 12/19 測試前後保護使用者資料：這一輪第一項備份、最後一項原樣還原。
       備份：草稿／專案兩個資料庫的每一筆原樣複製到 abai-qa-backup，草稿相關的 localStorage 一併記下，並暫停清草稿照片檔。
       已經有備份（上一輪中斷沒還原）就不覆蓋：那份才是使用者真正的資料。 */
    { id: 'qaBackupUserData', name: '保護資料：備份使用者的草稿與專案（測完原樣還原）', run: async (): Promise<StepOut> => {
      try { const r = await qaUserData('backup'); return { ok: r.ok, detail: r.detail }; }
      catch (e: any) { return { ok: false, detail: `備份失敗：${String(e?.message ?? e)}` }; }
    } },
    { id: 'qaRestoreUserData', name: '保護資料：還原使用者的草稿與專案，清掉測試產生的', run: async (): Promise<StepOut> => {
      try { const r = await qaUserData('restore'); return { ok: r.ok, detail: r.detail }; }
      catch (e: any) { return { ok: false, detail: `還原失敗（備份仍保留，可再跑一次這項）：${String(e?.message ?? e)}` }; }
    } },
    /* 12/19：創意拼圖拖「佔比」的第一格（以前量到 60ms，中央照片網頁補畫約 41ms）。舊的 occupancy 情境只用 1 張，
       多張才會走「原生還沒畫好新位置 → 網頁補畫」那條路，所以這裡用 4 張；每段第一格附上網頁分段計時，下一步才知道要改哪裡 */
    { id: 'collageOccupancyFirst', name: '創意拼圖 4 張：拖「佔比」第一格 ≤50ms（附分段計時）', run: async (): Promise<StepOut> => {
      const f = await photos(4); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any;
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); await settle(); await sleep(2500);
        click(await waitFor(() => document.querySelector<HTMLElement>('[data-creative-tab="setting"]'), 30000, '排版'));
        const slider = await waitFor(() => document.querySelector<HTMLInputElement>('[data-creative-occupancy] input'), 10000, '佔比');
        await sleep(2000);
        const frame = () => new Promise<void>(res => requestAnimationFrame(() => res()));
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        const all: number[] = [];
        for (const [k, start] of [[0, 15], [1, 95], [2, 15]] as const) {
          await frame(); const times: number[] = []; let sect = ''; const size = () => { const c = document.querySelector<HTMLCanvasElement>('[data-creative-stage] canvas'); return c ? `${c.width}×${c.height}` : '?'; }, was = size(); let ready = 0;
          /* 12/28：真手指是先碰到滑桿、過幾格才開始移動；碰到的那一下就先備好。碰到→備好的時間另外記，不藏起來 */
          const touch = performance.now(); slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await frame(); await frame(); ready = performance.now() - touch;
          for (let i = 0; i < 24; i++) { g.__abaiSceneSect = null; const t = performance.now();
            set.call(slider, String(start + (start === 15 ? i : -i))); slider.dispatchEvent(new Event('input', { bubbles: true }));
            await frame(); times.push(performance.now() - t);
            if (i === 0) sect = `畫布 ${was} → ${size()} ` + JSON.stringify(g.__abaiSceneSect ?? null, (_k, v) => typeof v === "number" ? Math.round(v * 10) / 10 : v).slice(0, 420); }
          slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await sleep(1500);
          const good = times[0] <= 50 && ready <= 120; if (!good) ok = false; all.push(...times.slice(1));
          lines.push(`${good ? '✓' : '✗'} 第 ${k + 1} 段第一格 ${Math.round(times[0])}ms（要 ≤50）、手指碰到後 ${Math.round(ready)}ms 備好（要 ≤120）〔網頁分段 ${sect}〕`);
        }
        all.sort((a, b) => a - b); const p90 = Math.round(all[Math.floor(all.length * 0.9)] ?? 0);
        if (p90 > 25) ok = false; lines.push(`${p90 > 25 ? '✗' : '✓'} 之後每格 p90 ${p90}ms、最慢 ${Math.round(all[all.length - 1] ?? 0)}ms（p90 要 ≤25）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'fontMenuFirstOpen', name: '字體選單第一次打開：預覽圖 ≤300ms 全部出現、不空白', run: async (): Promise<StepOut> => {
      const f = await photos(2); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = [];
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口')); await settle(); await sleep(2500);
        let add: HTMLElement | null = null;
        for (const t of Array.from(document.querySelectorAll<HTMLElement>('[data-creative-tab]'))) { click(t); await sleep(500); add = findButton(/新增文字/); if (add) break; }
        if (!add) return { ok: false, detail: '找不到「新增文字」' };
        const t0 = performance.now(); click(add);
        let firstSeen = -1, blankFrames = 0, frames = 0;
        const done = await new Promise<number>(res => { const lim = t0 + 5000; const f2 = () => {
          const els = Array.from(document.querySelectorAll<HTMLElement>('[data-font-sprite]')).filter(e => e.getBoundingClientRect().height > 0);
          const now = performance.now();
          if (els.length) { if (firstSeen < 0) firstSeen = now - t0; frames++; const off = els.filter(e => e.dataset.fontSprite !== '1').length; if (off) blankFrames++; else return res(now - t0); }
          if (now > lim) return res(-1); requestAnimationFrame(f2); }; f2(); });
        const good = done >= 0 && done <= 300;
        lines.push(`${good ? '✓' : '✗'} 字卡出現於 ${Math.round(firstSeen)}ms，預覽全部顯示於 ${done < 0 ? '5 秒內沒完成' : Math.round(done) + 'ms'}（要 ≤300）；字卡在但預覽還沒出來的格數 ${blankFrames}/${frames}（只記錄）`);
        lines.push(`（記憶體：可用 ${await memMB()}MB）`);
        return { ok: good, detail: lines.join('；') };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
    } },
    /* 12/26：專案數量上限拿掉了（以前 18 個，怕記憶體）→ 真的塞到 200 多個，量開頁、捲動、存檔、記憶體；複本共用同一個照片檔，只刪這一項自己做出來的 */
    { id: 'manyProjects', name: '專案 200 多個：開專案頁、捲到底、再存一份都順，封面圖只留螢幕附近的', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any; const made: string[] = [];
      const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
      const raf = () => new Promise<number>(r => requestAnimationFrame(r));
      const T = await import('./toolDraft'); const start = (await T.listEditableProjects()).length;
      try {
        const q = await nativePlugin<any>('ABAIQA').catch(() => null); if (!q || !w.__abaiQANav) return { ok: false, detail: '沒有 QA 外掛或首頁分頁開關' };
        const path = await q.makePhoto({ w: 4032, h: 3024, i: 0, png: false, detail: false }).then((r: any) => r.path as string, () => ''), src = path ? fileSrc(path) : URL.createObjectURL((await photos(1))[0]), key = `qa-many-${Date.now()}`;
        const save = async (k: string) => { const t = performance.now(); const r = await T.saveDraft('editor', src, { __histKey: k }, false, true); if (r) made.push(`editor:${k}`); return { r, ms: performance.now() - t }; };
        const first = await save(key); if (!first.r) return { ok: false, detail: '第一份測試專案存不進去' };
        const mem0 = Number(await memMB()), N = 200, t0 = performance.now(); let slow = 0;
        for (let i = 0; i < N; i++) { const t = performance.now(); if (!await T.duplicateEditableProject(made[0], c => { made.push(c.id); })) break; slow = Math.max(slow, performance.now() - t); }
        say(made.length === N + 1, `存到第 ${start + made.length} 個專案（要能超過 200），${N} 份共 ${((performance.now() - t0) / 1000).toFixed(1)} 秒、最慢一份 ${slow.toFixed(0)}ms`);
        const again = await save(`${key}-b`); say(again.r && again.ms < first.ms + 400, `專案很多時再存一份 ${again.ms.toFixed(0)}ms（只有 1 份時 ${first.ms.toFixed(0)}ms，最多慢 400ms）`);
        const tl = performance.now(); const all = await T.listEditableProjects(); say(performance.now() - tl < 100, `讀專案清單 ${(performance.now() - tl).toFixed(0)}ms（${all.length} 個，要 <100）`);
        await sleep(600); const tn = performance.now(); w.__abaiQANav('projects');
        const box = await waitFor(() => document.querySelector<HTMLElement>('[data-project-scroll]'), 8000, '專案頁');
        const cards = () => Array.from(box.querySelectorAll<HTMLElement>('[data-project-card]'));
        await waitFor(() => cards().length >= made.length || null, 8000, '專案卡片'); await raf(); say(performance.now() - tn < 500, `專案頁打開 ${(performance.now() - tn).toFixed(0)}ms（要 <500）、卡片 ${cards().length} 張`);
        const inView = () => { const b = box.getBoundingClientRect(); return cards().filter(c => { const r = c.getBoundingClientRect(); return r.bottom > b.top + 4 && r.top < b.bottom - 4; }); };
        const shown = (c: HTMLElement) => { const im = c.querySelector('img'); return !!im && im.complete && im.naturalWidth > 0; };
        await waitFor(() => inView().every(shown) || null, 12000, '第一頁封面').catch(() => null);
        let most = 0; const down: number[] = [], back: number[] = [];
        const run = async (to: number, gaps: number[]) => { const from = box.scrollTop, n = 180; let last = await raf(); for (let i = 1; i <= n; i++) { box.scrollTop = from + (to - from) * i / n; const t = await raf(); gaps.push(t - last); last = t; if (i % 6 === 0) most = Math.max(most, box.querySelectorAll('img').length); } };
        await run(box.scrollHeight, down); await waitFor(() => inView().every(shown) || null, 12000, '最底封面').catch(() => null);
        say(inView().every(shown), `捲到底後看得到的 ${inView().length} 張都有封面`);
        await run(0, back); await raf(); await raf(); say(inView().every(shown), '捲回最上面，封面馬上都在');
        const p90 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length * .9)];
        say(p90(back) <= 20 && Math.max(...back) <= 50, `捲動（封面都載好）九成在 ${p90(back).toFixed(0)}ms 內（要 ≤20）、最慢 ${Math.max(...back).toFixed(0)}ms（要 ≤50）；第一次往下捲、邊捲邊載：九成 ${p90(down).toFixed(0)}ms、最慢 ${Math.max(...down).toFixed(0)}ms`);
        const page = Math.ceil(box.clientHeight / (cards()[0].offsetHeight + 3)) * 3; say(most > 0 && most <= page * 3 + 12, `同時掛著的封面圖最多 ${most} 張（一頁約 ${page} 張，要 ≤ ${page * 3 + 12}），不跟著專案數變多`);
        const mem1 = Number(await memMB()); if (Number.isFinite(mem0) && Number.isFinite(mem1)) say(mem0 - mem1 <= 80, `可用記憶體 ${mem0} → ${mem1}MB（少最多 80）`);
      } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); }
      finally {
        const t = performance.now(); for (const id of made) await T.removeEditableProject(id).catch(() => false);
        const left = (await T.listEditableProjects()).length; say(left === start, `刪掉這一項做出來的 ${made.length} 份，${((performance.now() - t) / 1000).toFixed(1)} 秒，專案數回到 ${left}（原本 ${start}）`);
        w.__abaiQANav?.('home'); await sleep(800);
      }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/26 手機抓到的真閃退：20 張的跨頁拼圖接回時一次解開全部原圖（2.8GB），網頁程序被收掉、重開再接又被收掉，連續 7 次 */
    { id: 'layoutResume20', name: '跨頁拼圖 20 張：存成專案、從專案打開，照片都在、記憶體不爆', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any, prior = w.__abaiQAExitAnswer;
      const say = (good: boolean, t: string) => { if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} ${t}`); };
      const D = await import('./collageDraft'); const old = new Set((await D.listLayoutProjects()).map(p => p.id)); let made = '';
      const home = () => waitFor(() => document.querySelector('[data-floating-id],[data-grid-preview-viewport]') ? null : findButton(TOOL_ENTRY.layout), 60000, '回到首頁');
      const leave = async (how: string) => { w.__abaiQAExitAnswer = how; click(await waitFor(() => document.querySelector<HTMLElement>('button[aria-label="返回"]') || findButton(/^返回$|chevron_left|arrow_back/) || document.querySelector<HTMLElement>('header button'), 8000, '返回')); await home(); await sleep(1500); };
      /* 一次導入很多張時照片是圖層：看圖層都在、照片都解好了（20 份小副本約 60MB）；畫面跟存檔前一不一樣由 saveContinueLayout 比 */
      const layers = () => new Set([...document.querySelectorAll<HTMLElement>('[data-floating-id]')].map(e => e.dataset.floatingId)).size;
      const ready = () => (layers() >= 20 && heapImgMB() >= 30) || null;
      try {
        const f = await photos(20); w.__abaiQAFiles = () => f; click(await home()); await settle(); await waitFor(ready, 40000, '20 張放進來').catch(e => { throw Error(`${e.message}（圖層 ${layers()}、照片 ${heapImgMB()}MB）`); }); await sleep(2500);
        /* 導入後完全沒動過就離開不會留專案（跟以前一樣）→ 換一次比例才算編輯過 */
        const tab = findButton(/^1:1$/) || (click(await waitFor(() => findButton(/crop|比例/), 5000, '比例分頁')), await sleep(600), findButton(/^1:1$/)); if (tab) click(tab); await sleep(2000);
        await leave('save'); made = (await D.listLayoutProjects()).find(p => !old.has(p.id))?.id || ''; if (!made) return { ok: false, detail: '沒有存成專案' };
        for (let round = 1; round <= 2; round++) {
          w.__abaiQANav('projects'); const card = await waitFor(() => document.querySelector<HTMLElement>(`[data-project-card="layout:${made}"] button`), 10000, '專案卡片'); await sleep(800);
          let peak = 0, on = true; const watch = (async () => { while (on) { peak = Math.max(peak, heapTraceMB()); await sleep(40); } })();
          const t0 = performance.now(); click(card); await waitFor(ready, 40000, '接回後的照片'); const shown = performance.now() - t0; await sleep(5000); on = false; await watch;
          say(!!ready(), `第 ${round} 次打開：${layers()} 張都在、照片都解好（${heapImgMB()}MB）`);
          say(shown <= 8000, `第 ${round} 次打開：${(shown / 1000).toFixed(1)} 秒看到照片（要 ≤8）`);
          say(peak <= 400, `第 ${round} 次打開：照片等大塊記憶體最高 ${peak}MB（要 ≤400；以前 2851MB 會閃退）`);
          await leave(round === 1 ? 'save' : 'discard');
        }
        lines.push(`（可用記憶體 ${await memMB()}MB）`);
      } catch (e: any) { ok = false; lines.push(`✗ 出錯：${String(e?.message ?? e)}`); }
      finally { w.__abaiQAExitAnswer = prior; if (made) await D.deleteLayoutProject(made); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'copyProjectCover', name: '複製專案：新卡片第一格就有封面、其他卡片不閃、全程不閃黑', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any;
      const qa = await nativePlugin<{ recStart(): Promise<{ ok: boolean }>; recStop(o: { label: string }): Promise<{ n: number; spikes?: any[] }> }>('ABAIQA').catch(() => null);
      try {
        if (!w.__abaiQANav) return { ok: false, detail: '找不到首頁分頁開關' };
        w.__abaiQANav('projects'); await sleep(2500);
        const cards = () => Array.from(document.querySelectorAll<HTMLElement>('[data-project-card]'));
        await waitFor(() => cards().length > 0 || null, 10000, '專案卡片').catch(() => null);
        const first = cards().find(c => c.dataset.projectCard !== 'current') ?? cards()[0];
        if (!first || !w.__abaiQACopyProject) return { ok: false, detail: `沒有專案可複製（卡片 ${cards().length} 張、複製流程 ${!!w.__abaiQACopyProject}）` };
        const shown = (c: HTMLElement) => { const im = c.querySelector('img'); return !!im && im.complete && im.naturalWidth > 0; };
        const before = new Set(cards().map(c => c.dataset.projectCard)); const hadImg = new Set(cards().filter(shown).map(c => c.dataset.projectCard));
        let rec = false; try { rec = !!(await Promise.race([qa?.recStart(), sleep(8000).then(() => null)]))?.ok; } catch { /* */ }
        const t0 = performance.now(); void w.__abaiQACopyProject(first.dataset.projectCard);
        let appearAt = -1, coverAt = -1, emptyFrames = 0, lostFrames = 0;
        await new Promise<void>(res => { const lim = t0 + 6000; const f = () => { const now = performance.now(); const cs = cards();
          const nu = cs.find(c => !before.has(c.dataset.projectCard));
          if (nu) { if (appearAt < 0) appearAt = now - t0; if (shown(nu)) { if (coverAt < 0) coverAt = now - t0; } else emptyFrames++; }
          if (cs.some(c => hadImg.has(c.dataset.projectCard) && !shown(c))) lostFrames++;
          if ((coverAt >= 0 && now - t0 > coverAt + 1500) || now > lim) return res(); requestAnimationFrame(f); }; f(); });
        const g1 = appearAt >= 0 && emptyFrames === 0; if (!g1) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 新卡片 ${appearAt < 0 ? '沒出現' : Math.round(appearAt) + 'ms 出現'}、封面 ${coverAt < 0 ? '沒出來' : Math.round(coverAt) + 'ms'}；沒封面的格數 ${emptyFrames}（要 0）`);
        if (lostFrames) ok = false; lines.push(`${lostFrames ? '✗' : '✓'} 原本有封面的卡片中途消失 ${lostFrames} 格（要 0）`);
        if (rec) { const r = await qa!.recStop({ label: 'copyproject' }); const blk = (r?.spikes || []).filter((x: any) => x.black).length;
          if (!r?.n || blk) ok = false; lines.push(`${blk ? '✗' : '✓'} 真螢幕錄影 ${r?.n ?? 0} 格：閃黑 ${blk} 格`); }
        else { ok = false; lines.push('✗ 真螢幕錄影沒開成'); }
        lines.push('（複製出的專案由最後的還原步驟清掉）');
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'layoutLiveFail', name: '跨頁影片 IG 預覽：單次合成失敗會恢復、連敗停下改靜態並提示、滑離後連關兩次只釋放一次（R16）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any; const prevAlert = window.alert; let alerts = 0;
      try {
        const v = await encodeTest('native', 120); if (!v) return { ok: false, detail: '做不出測試影片' };
        qaVideo = new File([v], 'qa.mp4', { type: 'video/mp4' }); await provideFiles(1);
        click(await waitFor(() => findButton(TOOL_ENTRY.layout), 15000, '跨頁拼圖按鈕')); await sleep(6000);
        if (!w.__abaiQAIgPreview) return { ok: false, detail: '找不到 IG 預覽開關' };
        const qa = w.__abaiLiveQA = { calls: 0, failNext: 0, disposed: 0 }; window.alert = () => { alerts++; };
        w.__abaiQAIgPreview(true);
        await waitFor(() => qa.calls > 5 || null, 20000, '預覽開始播放');
        qa.failNext = 1; const c1 = qa.calls; await sleep(1000);
        const g1 = qa.calls - c1 > 20 && alerts === 0; if (!g1) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 單次失敗後 1 秒內又畫了 ${qa.calls - c1} 格、提示 ${alerts} 次（要繼續播、0 次）`);
        qa.failNext = 12; const c2 = qa.calls; await sleep(1500);
        const used = qa.calls - c2, g2 = used === 3 && alerts === 1 && qa.disposed === 1; if (!g2) ok = false;
        lines.push(`${g2 ? '✓' : '✗'} 連續 12 次拒絕：之後共呼叫 ${used} 次（要 3）、提示 ${alerts} 次（要 1）、釋放 ${qa.disposed} 次（要 1）`);
        qa.failNext = 0;   // 沒用完的失敗次數不要帶到下一次
        const still = !!document.querySelector('img[src^="blob:"]'); lines.push(`${still ? '✓' : '✗'} 改顯示靜態畫面`); if (!still) ok = false;
        /* 重開一次正常播放，再滑離（關掉預覽）兩次 */
        w.__abaiQAIgPreview(false); await sleep(800); qa.disposed = 0; qa.calls = 0;
        w.__abaiQAIgPreview(true); await waitFor(() => qa.calls > 5 || null, 20000, '重開預覽播放');
        w.__abaiQAIgPreview(false); w.__abaiQAIgPreview(false); await sleep(800); const after = qa.calls; await sleep(800);
        const g3 = qa.disposed === 1 && qa.calls === after; if (!g3) ok = false;
        lines.push(`${g3 ? '✓' : '✗'} 滑離後連關兩次：釋放 ${qa.disposed} 次（要 1）、關掉後還在畫 ${qa.calls - after} 格（要 0）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { window.alert = prevAlert; delete w.__abaiLiveQA; try { w.__abaiQAIgPreview?.(false); } catch { /* */ } }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'batchDraftMissingMiddle', name: '批量草稿 A/B/C 缺中間 B：接回剩 A、C，C 帶自己的調整，完整草稿仍保留（R15）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any; const prior = w.__abaiQAExitAnswer;
      try {
        const files: File[] = [await makeSized(4032, 3024, 0), await makeSized(3024, 4032, 1), await makeSized(4032, 3024, 2)]; w.__abaiQAFiles = () => files;
        click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor();
        await qaOpenExposure(); await qaSetRange(42); await sleep(1500);
        w.__abaiQAExitAnswer = 'save'; click(await waitFor(() => document.querySelector<HTMLElement>('button[aria-label="返回"]'), 5000, '修圖返回'));
        await waitFor(() => findButton(TOOL_ENTRY.edit) || null, 30000, '回到首頁'); await sleep(1500);
        const T = await import('./toolDraft');
        const load = () => Promise.race([T.loadDraft(), sleep(20000).then(() => { throw Error('讀草稿 20 秒沒回應'); })]) as Promise<any>;
        const full = await load(); const fb = full?.state?.batch;
        if (!fb || fb.list?.length !== 3) return { ok: false, detail: `存下的不是 3 張批量草稿（${fb?.list?.length ?? 0} 張）` };
        /* B 的草稿檔名＝網址最後一段（fileRefUrl 用 草稿資料夾/檔名 組網址） */
        const refOf = (u: string) => decodeURIComponent(String(u).split('/').pop() || '').split('?')[0];
        const bName = refOf(fb.list[1].src);
        const cSolo = JSON.stringify(fb.solo?.[2] ?? null), cHist = JSON.stringify(fb.hist?.[2] ?? null), aTop = JSON.stringify(full.state.params ?? null);
        w.__abaiQAMissingIdx = [1]; void bName;
        let part: any; try { part = await load(); } finally { delete w.__abaiQAMissingIdx; }
        const pb = part?.state?.batch;
        const g1 = !!pb && pb.list.length === 2 && part.lost === 1; if (!g1) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 缺 B 接回：剩 ${pb?.list?.length ?? '?'} 張、回報沒接回 ${part?.lost ?? '?'} 張（要 2、1）`);
        const g2 = !!pb && refOf(pb.list[0].src) === refOf(fb.list[0].src) && refOf(pb.list[1].src) === refOf(fb.list[2].src); if (!g2) ok = false;
        lines.push(`${g2 ? '✓' : '✗'} 順序是 A、C`);
        const g3 = !!pb && JSON.stringify(pb.solo?.[1] ?? null) === cSolo && JSON.stringify(pb.hist?.[1] ?? null) === cHist && JSON.stringify(part.state.params ?? null) === aTop; if (!g3) ok = false;
        lines.push(`${g3 ? '✓' : '✗'} C 的調整與復原紀錄原樣跟著 C、目前這張 A 的參數不變（沒有錯套）`);
        const again = await load(); const g4 = again?.state?.batch?.list?.length === 3; if (!g4) ok = false;
        lines.push(`${g4 ? '✓' : '✗'} 不缺檔時再讀一次仍是完整 3 張（完整草稿保留、可復原）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { w.__abaiQAExitAnswer = prior; delete w.__abaiQAMissingIdx; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'importOverLimit', name: '批量匯入超過上限（21 張）：只收上限張數並跳提示（R17）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const prevAlert = window.alert; const msgs: string[] = [];
      try {
        const f = await photos(21); window.alert = (m?: any) => { msgs.push(String(m)); };
        pickInto('edit')(f); await qaWaitEditor(); await sleep(1500);
        const n = (window as any).__abaiEditQA?.count?.() ?? document.querySelectorAll('[data-batch-thumb]').length;
        const hint = msgs.find(m => /最多/.test(m));
        const g1 = !!hint; if (!g1) ok = false; lines.push(`${g1 ? '✓' : '✗'} 提示：${hint ?? '沒有跳'}`);
        const g2 = n === 20; if (!g2) ok = false; lines.push(`${g2 ? '✓' : '✗'} 實際收進 ${n} 張（選 21 張，要剛好收 20 張）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { window.alert = prevAlert; await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    /* ── 12/20 阿白授權輪：R19／R20／R09／R14＋相簿新增紀錄（只用 qa-assets 合成圖與 CC0 RAW）── */
    /* 相簿新增紀錄：記下開始前「全部」的 ID，結束時逐一比對（成品會保留原拍攝日期，舊日期的成品排在相簿很後面，只看最新幾張會漏） */
    { id: 'photosMark', name: '相簿新增紀錄：開始前記下相簿全部照片的 ID', run: async (): Promise<StepOut> => {
      const { photoLibrary } = await import('./nativeGallery'); const p = await photoLibrary().catch(() => null); if (!p) return { ok: true, skipped: true, detail: '沒有相簿外掛' };
      const ids: string[] = []; let total = 0;
      for (let off = 0; ; off += 500) { const r = await p.assets({ album: 'recents', filter: 'any', offset: off, limit: 500 }); total = r.total; ids.push(...r.items.map(x => x.id)); if (r.items.length < 500 || off > 100000) break; }
      localStorage.setItem('abaiQA-photosMark', JSON.stringify({ total, ids, t: Date.now() }));
      return { ok: ids.length === total, detail: `開始前相簿共 ${total} 項，記下 ${ids.length} 個 ID` };
    } },
    { id: 'photosDiff', name: '相簿新增紀錄：逐一比對，列出本輪確切新增的項目（不刪）', run: async (): Promise<StepOut> => {
      const { photoLibrary } = await import('./nativeGallery'); const p = await photoLibrary().catch(() => null); if (!p) return { ok: true, skipped: true, detail: '沒有相簿外掛' };
      const m = JSON.parse(localStorage.getItem('abaiQA-photosMark') || 'null'); if (!m?.ids) return { ok: false, detail: '找不到開始前的紀錄' };
      const before = new Set<string>(m.ids), added: { id: string; w: number; h: number; video: boolean }[] = []; let total = 0, seen = 0;
      for (let off = 0; ; off += 500) { const r = await p.assets({ album: 'recents', filter: 'any', offset: off, limit: 500 }); total = r.total; seen += r.items.length; for (const x of r.items) if (!before.has(x.id)) added.push(x); if (r.items.length < 500 || off > 100000) break; }
      const gone = m.ids.length + added.length - seen;
      localStorage.removeItem('abaiQA-photosMark');
      return { ok: total - m.total === added.length && gone === 0, detail: `本輪新增 ${added.length} 項（相簿 ${m.total} → ${total}${gone ? `；⚠ 有 ${gone} 項原有照片不見了` : '；原有照片一張都沒少'}）：${added.map(a => `${a.id}（${a.w}×${a.h}${a.video ? ' 影片' : ''}）`).join('、')}` };
    } },
    { id: 'realOrientColor', name: '真實素材 R19：EXIF 方向 3/6/8、P3/sRGB、PNG 透明匯入後存檔，方向／尺寸／顏色正確', run: needAssets(/^QA-/, '合成色塊圖', async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true;
      const list = (await assets()).filter(a => /^QA-/.test(a.name) && PHOTO_RE.test(a.name));
      const thumbs: Record<string, Uint8ClampedArray> = {};
      for (const a of list) {
        const f = await asFile(a); (window as any).__abaiQAFiles = () => [f];
        if (/alpha/.test(a.name)) {
          /* 修圖工具本來就不收去背圖（App 設計）：要跳提示、不能誤開編輯器 */
          const msgs: string[] = []; const prev = window.alert; window.alert = (m?: any) => { msgs.push(String(m)); try { prev.call(window, m); } catch { } };
          try {
            click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await sleep(3000);
            const hint = msgs.some(m => /去背/.test(m)), opened = !!findButton(/^儲存$/);
            const good = hint && !opened; if (!good) ok = false;
            lines.push(`${good ? '✓' : '✗'} ${a.name}：修圖工具${hint ? '有' : '沒有'}跳「去背圖片只能在拼圖使用」提示、${opened ? '卻開了編輯器' : '沒開編輯器'}`);
          } catch (e: any) { ok = false; lines.push(`✗ ${a.name}：${String(e?.message ?? e)}`); }
          finally { window.alert = prev; await backHome(); await sleep(800); }
          continue;
        }
        try {
          click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await settle(); await sleep(1500);
          click(await waitFor(() => findButton(/^儲存$/), 20000, '儲存按鈕'));
          const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
          await waitFor(() => document.querySelector('[data-export-screen]'), 300000, '存檔完成'); await sleep(1500);
          const im = Array.from(document.querySelectorAll('[data-export-screen] img')).filter(x => (x as HTMLImageElement).naturalWidth >= 400)[0] as HTMLImageElement | undefined;
          if (!im) { ok = false; lines.push(`✗ ${a.name}：沒有成品圖`); continue; }
          await im.decode().catch(() => {});
          const W = im.naturalWidth, H = im.naturalHeight, cw = 240, ch = Math.round(240 * H / W);
          const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d')!; g.drawImage(im, 0, 0, cw, ch);
          const px = (nx: number, ny: number) => { const d = g.getImageData(Math.round(nx * cw) - 1, Math.round(ny * ch) - 1, 3, 3).data; let r = 0, gg = 0, b = 0; for (let k = 0; k < d.length; k += 4) { r += d[k]; gg += d[k + 1]; b += d[k + 2]; } return [r / 9, gg / 9, b / 9].map(Math.round); };
          const portrait = /orient[68]/.test(a.name), shapeOk = portrait ? H > W : W > H;
          /* 素材的像素是橫的、只寫方向標記：擺正後箭頭在哪個角由標記決定（已用 Apple ImageIO 擺正結果核對過四種方向） */
          const o = +(a.name.match(/orient(\d)/)?.[1] ?? 1), u = 0.05, v = 0.081;
          const map = (x: number, y: number): [number, number] => o === 3 ? [1 - x, 1 - y] : o === 6 ? [1 - y, x] : o === 8 ? [y, 1 - x] : [x, y];
          const arrowPos = map(u, v);
          const ar = px(...arrowPos), red = ar[0] > 150 && ar[1] < 100 && ar[2] < 100;
          const bg = px(0.5, 0.03), alpha = false, gray = bg.every(c => Math.abs(c - 128) < 30);
          /* 其他三個角不能是紅的（方向轉錯時箭頭會跑去別的角） */
          const others = [map(1 - u, v), map(u, 1 - v), map(1 - u, 1 - v)].map(([x, y]) => px(x, y)).some(v => v[0] > 150 && v[1] < 100 && v[2] < 100);
          const good = shapeOk && red && gray && !others; if (!good) ok = false;
          lines.push(`${good ? '✓' : '✗'} ${a.name}：${W}×${H}（${portrait ? '應直式' : '應橫式'}）、箭頭應在（${arrowPos.map(n => n.toFixed(2))}）rgb(${ar})、背景 rgb(${bg})${alpha ? '（透明圖不看背景）' : ''}${others ? '、別的角也是紅的' : ''}`);
          const t = document.createElement('canvas'); t.width = 32; t.height = 24; t.getContext('2d')!.drawImage(im, 0, 0, 32, 24); thumbs[a.name] = t.getContext('2d')!.getImageData(0, 0, 32, 24).data;
        } catch (e: any) { ok = false; lines.push(`✗ ${a.name}：${String(e?.message ?? e)}`); }
        finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); } await backHome(); await sleep(800); }
      }
      const diff = (x?: Uint8ClampedArray, y?: Uint8ClampedArray) => { if (!x || !y) return -1; let s = 0; for (let k = 0; k < x.length; k += 4) s += Math.abs(x[k] - y[k]) + Math.abs(x[k + 1] - y[k + 1]) + Math.abs(x[k + 2] - y[k + 2]); return +(s / (x.length / 4) / 3).toFixed(1); };
      const hj = diff(thumbs['QA-chart-P3.jpg'], thumbs['QA-chart-P3.heic']);
      if (hj >= 0) { const g = hj < 6; if (!g) ok = false; lines.push(`${g ? '✓' : '✗'} 同一張 P3 圖 JPEG 和 HEIC 存出來平均差 ${hj}（要 <6）`); }
      const sp = diff(thumbs['QA-chart-sRGB.jpg'], thumbs['QA-chart-P3.jpg']); if (sp >= 0) lines.push(`（參考）sRGB 版和 P3 版平均差 ${sp}：P3 圖有 sRGB 外的飽和色，本來就會不同`);
      return { ok: ok && list.length >= 7, detail: `${list.length} 張：${lines.join('；')}` };
    }) },
    { id: 'badDngMixed', name: '真實素材 R20：4 張 CC0 DNG 夾 3 個壞 DNG 一起批量導入，壞的略過並點名、好的 4 張照常存出、不閃退', run: needAssets(/^BAD-.*\.dng$/i, '壞 DNG', async (): Promise<StepOut> => {
      const all = await assets(), good = all.filter(a => /^CC0-.*\.dng$/i.test(a.name)), bad = all.filter(a => /^BAD-.*\.dng$/i.test(a.name));
      const order: typeof all = []; for (let k = 0; k < Math.max(good.length, bad.length); k++) { if (good[k]) order.push(good[k]); if (bad[k]) order.push(bad[k]); }
      const files: File[] = []; for (const a of order) files.push(await asFile(a));
      const msgs: string[] = []; const prev = window.alert; window.alert = (m?: any) => { msgs.push(String(m)); try { prev.call(window, m); } catch { } };
      const tell = () => `提示 ${msgs.length} 則${msgs.length ? '：' + msgs.map(s => s.slice(0, 80)).join('／') : ''}；當下畫面按鈕：${buttons().filter(b => visible(b)).map(b => (b.textContent || b.getAttribute('aria-label') || '').trim().slice(0, 12)).filter(Boolean).slice(0, 15).join('｜')}`;
      try {
        const r = await tool(TOOL_ENTRY.edit, async () => files, /修下一張/, good.length, async () => { await sleep(4000); crumb('R20 畫面：' + tell()); })();
        const named = msgs.some(m => new RegExp(`有 ${bad.length} 張無法處理`).test(m) && bad.every(b => m.includes(b.name)));
        return { ok: r.ok && named, detail: `導入順序 ${order.map(a => a.name).join('、')}；${r.detail}；${named ? '✓' : '✗'} 提示點名 ${bad.length} 個壞檔；${tell()}` };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；導入順序 ${order.map(a => a.name).join('、')}；${tell()}` }; }
      finally { window.alert = prev; }
    }) },
    { id: 'layoutPhotosRoundTrip', name: '真實素材 R09：跨頁拼圖存檔後從「照片」讀回，和成品頁逐格比對', run: needAssets(/^QA-chart/, '合成色塊圖', async (): Promise<StepOut> => {
      const { photoLibrary } = await import('./nativeGallery'); const p = await photoLibrary().catch(() => null); if (!p) return { ok: true, skipped: true, detail: '沒有相簿外掛' };
      const before = await p.assets({ album: 'recents', filter: 'images', offset: 0, limit: 1 });
      const f = await real(/^QA-chart-sRGB|^QA-orient6/, 2); (window as any).__abaiQAFiles = () => f;
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.layout), 20000, '跨頁拼圖')); await settle(); await sleep(2000);
        const r = await saveAndCheckMedia(false); if (!r.ok) return { ok: false, detail: `存檔：${r.detail}` };
        let added: { id: string; w: number; h: number }[] = [];
        for (let k = 0; k < 40 && !added.length; k++) { await sleep(1000); const n = await p.assets({ album: 'recents', filter: 'images', offset: 0, limit: 6 }); const i = n.items.findIndex(x => x.id === before.items[0]?.id); added = i < 0 ? [] : n.items.slice(0, i); }
        if (!added.length) return { ok: false, detail: '存檔後 40 秒內相簿沒有出現新照片' };
        const ims = Array.from(document.querySelectorAll('[data-export-screen] img')).filter(x => (x as HTMLImageElement).naturalWidth >= 400) as HTMLImageElement[];
        const ex = await p.export({ ids: added.map(a => a.id) });
        const lines: string[] = [`相簿新增 ${added.length} 張：${added.map(a => `${a.id}（${a.w}×${a.h}）`).join('、')}；成品頁 ${ims.length} 張`];
        let ok = added.length === ims.length && ims.length > 0;
        /* 分塊比對：先畫成 256 寬，再每 16×16 取平均（16 格寬），比的是每塊的平均顏色，不受縮圖取樣方式影響 */
        const grid = (im: HTMLImageElement) => { const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * im.naturalHeight / im.naturalWidth); const g = c.getContext('2d')!; g.drawImage(im, 0, 0, c.width, c.height); const d = g.getImageData(0, 0, c.width, c.height).data; const bw = 16, bh = Math.floor(c.height / 16), out = new Float64Array(bw * bh * 4);
          for (let y = 0; y < bh * 16; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * 4, j = ((Math.floor(y / 16) * bw) + Math.floor(x / 16)) * 4; out[j] += d[i] / 256; out[j + 1] += d[i + 1] / 256; out[j + 2] += d[i + 2] / 256; out[j + 3] = 1; }
          c.width = c.height = 0; return out; };
        for (const it of ex.items) {
          const back = new Image(); back.src = fileSrc(it.path); await back.decode();
          try {
          const m = ims.find(x => x.naturalWidth === back.naturalWidth && x.naturalHeight === back.naturalHeight);
          if (!m) { ok = false; lines.push(`✗ 讀回 ${back.naturalWidth}×${back.naturalHeight} 找不到同尺寸的成品`); continue; }
          await m.decode().catch(() => {});
          const a = grid(m), b = grid(back); let worst = 0, sum = 0;
          for (let k = 0; k < a.length; k += 4) { const d = (Math.abs(a[k] - b[k]) + Math.abs(a[k + 1] - b[k + 1]) + Math.abs(a[k + 2] - b[k + 2])) / 3; sum += d; worst = Math.max(worst, d); }
          const avg = sum / (a.length / 4), g = avg < 2 && worst < 6; if (!g) ok = false;
          lines.push(`${g ? '✓' : '✗'} ${back.naturalWidth}×${back.naturalHeight}：分塊（16 格寬、每塊平均）平均差 ${avg.toFixed(2)}、最大一塊 ${worst.toFixed(1)}（要平均 <2、最大 <6）`);
          } finally { back.src = ''; }   // 放掉讀回的大圖，免得算進「回主頁記憶體」
        }
        return { ok, detail: lines.join('；') };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` }; }
      finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); } await backHome(); await sleep(800); }
    }) },
    { id: 'draftKillA', name: 'R14（前半）：單張曝光調到 42 後不離開，等測試腳本整個關掉 App', run: async (): Promise<StepOut> => {
      const w = window as any; const f = [await makeSized(4032, 3024, 2)]; w.__abaiQAFiles = () => f;
      click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor(); await sleep(2000);
      await qaOpenExposure(); await qaSetRange(42); await sleep(4000);
      localStorage.setItem('abaiQA-r14', JSON.stringify({ exposure: 42, t: Date.now() }));
      /* 2027/1/2：以前馬上回報完成，接著的「還原使用者資料」會把這份測試草稿收掉，後半永遠找不到 → 停在這裡等 Mac 真的把 App 關掉 */
      note('R14 前半準備好了：現在把 App 完全關掉'); await sleep(60000); localStorage.removeItem('abaiQA-r14');
      return { ok: false, detail: '60 秒內 App 沒有被關掉，後半不能測' };
    } },
    { id: 'draftKillB', name: 'R14（後半）：App 被完全關掉再打開，單張曝光草稿接得回來', run: async (): Promise<StepOut> => {
      const m = JSON.parse(localStorage.getItem('abaiQA-r14') || 'null'); if (!m) return { ok: false, detail: '找不到前半的紀錄（前半沒跑完）' };
      localStorage.removeItem('abaiQA-r14');
      const T = await import('./toolDraft');
      if (!T.hasDraft()) return { ok: false, detail: '重開後沒有草稿' };
      const d: any = await Promise.race([T.loadDraft(), sleep(20000).then(() => null)]);
      const exp = JSON.stringify(d?.state ?? {}).match(/"exposure":(-?\d+(\.\d+)?)/)?.[1];
      const n = (d?.images ?? d?.files ?? d?.photos ?? []).length;
      const ok = exp !== undefined && Math.abs(+exp - 42) < 0.5;
      return { ok, detail: `重開後草稿：曝光 ${exp ?? '找不到'}（要 42）、照片 ${n} 張、距前半 ${Math.round((Date.now() - m.t) / 1000)} 秒` };
    } },
    { id: 'draftNoRewrite', name: '草稿重複存：同一張照片只複製一次、之後只存參數（A12）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any; const prior = w.__abaiQAExitAnswer;
      try {
        const files: File[] = [await makeSized(4032, 3024, 0), await makeSized(3024, 4032, 1)]; w.__abaiQAFiles = () => files;
        w.__abaiQADraftCopies = 0;   // 進編輯器前就歸零：第一次存草稿的複製也要算進去（以前進來後才歸零，量到的永遠是 0）
        click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor(); await sleep(2500);
        const atEntry = w.__abaiQADraftCopies;
        const T = await import('./toolDraft');
        await qaOpenExposure();
        for (const v of [20, 35, 50, 65]) { await qaSetRange(v); await sleep(2200); }   // 每次調整都會自動存草稿
        const afterAuto = w.__abaiQADraftCopies;
        w.__abaiQAExitAnswer = 'save'; click(await waitFor(() => document.querySelector<HTMLElement>('button[aria-label="返回"]'), 5000, '修圖返回'));
        await waitFor(() => findButton(TOOL_ENTRY.edit) || null, 30000, '回到首頁'); await sleep(1500);
        const total = w.__abaiQADraftCopies;
        const g = total <= files.length; if (!g) ok = false;
        const g1 = total >= 1; if (!g1) ok = false;
        lines.push(`${g && g1 ? '✓' : '✗'} 調 4 次＋離開存檔：照片檔共複製 ${total} 次（進編輯器時 ${atEntry} 次、自動存到第 4 次時 ${afterAuto} 次；要 1～${files.length}，也就是每張最多一次；0 次代表計數沒接到）`);
        const d: any = T.hasDraft() ? await Promise.race([T.loadDraft(), sleep(20000).then(() => null)]) : null;
        const exp = JSON.stringify(d?.state ?? {}).match(/"exposure":(-?\d+(\.\d+)?)/)?.[1];
        const g2 = exp !== undefined && Math.abs(+exp - 65) < 0.5; if (!g2) ok = false;
        lines.push(`${g2 ? '✓' : '✗'} 讀回的草稿是最後的參數：曝光 ${exp ?? '找不到'}（要 65）`);
        await T.clearDraft().catch(() => {});   // 清掉測試草稿：不然下一項開 App 會先跳原生的「要繼續上次的編輯嗎？」
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { w.__abaiQAExitAnswer = prior; delete w.__abaiQADraftCopies; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'fullRenderRetry', name: '原尺寸存檔失敗兩次後第三次成功：前兩次不存出壞圖、可以重試（A02）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any; const prevAlert = window.alert; const msgs: string[] = [];
      try {
        const f = [await makeSized(4032, 3024, 0)]; w.__abaiQAFiles = () => f;
        click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor(); await sleep(2000);
        await qaOpenExposure(); await qaSetRange(30); await sleep(1200);
        window.alert = (m?: any) => { msgs.push(String(m)); };
        w.__abaiQAFailFullRender = 2;
        let reached = -1;
        for (let k = 1; k <= 3; k++) {
          const save = await waitFor(() => findButton(/^\s*儲存\s*$|^儲存$/), 15000, '儲存按鈕'); click(save);
          const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
          const done = await waitFor(() => findButton(/繼續編輯/) || null, k < 3 ? 15000 : 120000, '存檔完成').catch(() => null);
          if (done) { reached = k; break; }
          await sleep(1500);
        }
        const g1 = reached === 3; if (!g1) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 第 ${reached < 0 ? '?（三次都沒成功）' : reached} 次才存成功（要第 3 次）；失敗提示 ${msgs.length} 次：${msgs.slice(0, 2).join('／').slice(0, 120) || '無'}`);
        const g2 = msgs.length >= 2; if (!g2) ok = false;
        lines.push(`${g2 ? '✓' : '✗'} 前兩次都有告知失敗（不是默默沒反應）`);
        const left = w.__abaiQAFailFullRender ?? 0; lines.push(`（模擬失敗剩 ${left} 次，要 0）`); if (left) ok = false;
        if (reached === 3) { click(findButton(/繼續編輯/)!); await sleep(1500); }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { window.alert = prevAlert; delete w.__abaiQAFailFullRender; await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'batchFastSwitch', name: '批量快速換張 12 次：不空白、不閃黑、最後停在最後點的那張（A08）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any;
      const qa = await nativePlugin<{ recStart(): Promise<{ ok: boolean; why?: string }>; recStop(o: { label: string }): Promise<{ n: number; spikes?: any[] }> }>('ABAIQA').catch(() => null);
      try {
        const f = await photos(4, { w: 4032, h: 3024 }); w.__abaiQAFiles = () => f;   // 同方向：換張時黑邊比例不變，畫面突然變黑才一定是空白
        click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor(); await sleep(2500);
        const E = w.__abaiEditQA; if (!E) return { ok: false, detail: '找不到編輯器測試開關' };
        let rec = false, why = ''; try { const r = await Promise.race([qa?.recStart(), sleep(8000).then(() => 'timeout' as const)]); if (r === 'timeout') why = '8 秒內沒回應（多半是系統「允許錄螢幕」詢問沒人按；重新安裝後會再問）'; else { rec = !!r?.ok; why = r?.why || (qa ? '' : '沒有原生測試外掛'); } } catch (e) { why = String(e); }
        /* 系統錄影要使用者按「允許錄螢幕」（重新安裝後會再問），自動跑沒人按時改用畫面逐格截圖（不用授權，含原生層） */
        let filmOn = false; if (!rec) { const sg = E.stage?.(); if (sg) filmOn = await filmStart(sg); }
        const order = [1, 2, 3, 0, 2, 1, 3, 2, 0, 1, 3, 2];
        for (const i of order) { w.__abaiEditQA.switchTo(i); await new Promise(r => setTimeout(r, 60)); }
        await sleep(2500);
        const last = order[order.length - 1], now = w.__abaiEditQA.idx();
        const g1 = now === last; if (!g1) ok = false; lines.push(`${g1 ? '✓' : '✗'} 最後停在第 ${now + 1} 張（要第 ${last + 1} 張）`);
        if (rec) { const r = await qa!.recStop({ label: 'fastswitch' }); const blk = (r?.spikes || []).filter((x: any) => x.black).length;
          if (!r?.n || blk) ok = false; lines.push(`${blk ? '✗' : '✓'} 真螢幕錄影 ${r?.n ?? 0} 格：空白／閃黑 ${blk} 格（要 0）`); }
        else if (filmOn) {
          const fm = await filmStop(); (window as any).__abaiGeoStop?.(); (window as any).__abaiGeoLog = null;
          lines.push(`（系統錄影沒開成：${why || '原因不明'}；改用畫面逐格截圖）`);
          if (!fm || fm.n < 10) { ok = false; lines.push(`✗ 畫面逐格截圖只有 ${fm?.n ?? 0} 格（要 ≥10）`); }
          else {
            let flash = 0; for (let i = 1; i < fm.n - 1; i++) if (fm.dark[i] - Math.max(fm.dark[i - 1], fm.dark[i + 1]) > 0.01) flash++;
            const spikes = fm.spike.filter(v => v > 0).length, d0 = fm.dark[0], dmax = Math.max(...fm.dark);
            const fl = (fm as any).flat as boolean[] | undefined, nFlat = fl && !fl[0] ? fl.filter(Boolean).length : 0;
            const bad = flash + spikes + nFlat + ((fm.natEmpty ?? 0) > 0 ? 1 : 0); if (bad) ok = false;
            lines.push(`${bad ? '✗' : '✓'} 畫面逐格 ${fm.n} 格／${Math.round(fm.t[fm.n - 1])}ms：突然變黑 ${flash} 格、閃一下 ${spikes} 格、照片整片不見 ${nFlat} 格（都要 0）；全黑比例 ${(d0 * 100).toFixed(1)}%～${(dmax * 100).toFixed(1)}%${bad && fm.film ? `；畫格存在 qa-film/${fm.film}` : ''}`);
          }
        }
        else { ok = false; lines.push(`✗ 真螢幕錄影沒開成：${why || '原因不明'}；畫面逐格截圖也沒開成`); }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'composeUndoChain', name: '構圖取消不污染、套用算一步、連續復原／重做正確（R22）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any; const J = (x: any) => JSON.stringify(x);
      try {
        const f = [await makeSized(4032, 3024, 0)]; w.__abaiQAFiles = () => f;
        click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor(); await sleep(2000);
        const E = () => w.__abaiEditQA; if (!E()) return { ok: false, detail: '找不到編輯器測試開關' };
        await qaOpenExposure(); await qaSetRange(30); await sleep(1500);
        const geo0 = J(E().geo()), h0 = E().hist();
        const enter = async () => { click(await waitFor(() => findButton(/^構圖$/), 5000, '構圖分頁')); await waitFor(() => E().draftGeo() || null, 5000, '進入構圖'); await sleep(400); };
        const crop = (g: any) => ({ ...g, crop: { ...g.crop, x: 0.1, y: 0.1, w: 0.8, h: 0.8 } });
        await enter(); E().changeDraftGeo(crop(E().draftGeo())); await sleep(500); E().cancelCompose(); await sleep(800);
        const g1 = J(E().geo()) === geo0 && E().hist().n === h0.n; if (!g1) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 改了裁切再取消：構圖不變、歷史 ${h0.n}→${E().hist().n} 步（要不變）`);
        await enter(); E().changeDraftGeo(crop(E().draftGeo())); await sleep(500); E().setCategory('filter'); await sleep(1500);
        const geo1 = J(E().geo()), h1 = E().hist();
        const g2 = geo1 !== geo0 && h1.n === h0.n + 1; if (!g2) ok = false;
        lines.push(`${g2 ? '✓' : '✗'} 改裁切後切到別頁：套用、算 1 步（歷史 ${h0.n}→${h1.n}）`);
        E().undo(); await sleep(1200);
        const g3 = J(E().geo()) === geo0 && Math.abs((E().params().exposure ?? 0) - 30) < 0.5; if (!g3) ok = false;
        lines.push(`${g3 ? '✓' : '✗'} 復原 1 次：裁切回原樣、曝光仍是 30（${E().params().exposure}）`);
        E().undo(); await sleep(1200);
        const g4 = Math.abs(E().params().exposure ?? 0) < 0.5 && J(E().geo()) === geo0; if (!g4) ok = false;
        lines.push(`${g4 ? '✓' : '✗'} 再復原：曝光回 0（${E().params().exposure}）、裁切仍原樣`);
        E().redo(); await sleep(1000); E().redo(); await sleep(1200);
        const g5 = J(E().geo()) === geo1 && Math.abs((E().params().exposure ?? 0) - 30) < 0.5; if (!g5) ok = false;
        lines.push(`${g5 ? '✓' : '✗'} 重做 2 次：曝光 30、裁切回到套用後的樣子`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'exitSaveTiming', name: '離開存檔：按儲存到回首頁不多等（扣掉存檔本身 ≤150ms）、草稿完整、全程不閃黑', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const w = window as any;
      const qa = await nativePlugin<{ recStart(): Promise<{ ok: boolean; why?: string }>; recStop(o: { label: string }): Promise<{ n: number; ms: number; spikes?: any[] }> }>('ABAIQA').catch(() => null);
      const prior = w.__abaiQAExitAnswer;
      try {
        const files: File[] = [await makeSized(4032, 3024, 0), await makeSized(3024, 4032, 1)]; w.__abaiQAFiles = () => files;   // 2 張：編輯器準備好的判斷要看批量縮圖
        log('exitSave: 進編輯'); click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕'));
        await qaWaitEditor(); log('exitSave: 編輯器好了'); await qaOpenExposure(); await qaSetRange(42); await sleep(1500); log('exitSave: 曝光 42');
        w.__abaiQAExitAnswer = 'save'; w.__abaiExitTiming = null;
        let rec = false; try { rec = !!(await Promise.race([qa?.recStart(), sleep(8000).then(() => null)]))?.ok; } catch { /* 沒開成 */ }
        log('exitSave: 錄影 ' + rec); const back = await waitFor(() => document.querySelector<HTMLElement>('button[aria-label="返回"]'), 5000, '修圖返回');
        const t0 = performance.now(); click(back);
        /* 逐格看（不用每 200ms 輪詢）：首頁按鈕出現的那一格就算回到首頁 */
        await new Promise<void>((res, rej) => { const lim = performance.now() + 30000; const f = () => { if (findButton(TOOL_ENTRY.edit)) res(); else if (performance.now() > lim) rej(Error('等不到：回到首頁')); else requestAnimationFrame(f); }; f(); });
        const leaveMs = Math.round(performance.now() - t0); log('exitSave: 回首頁 ' + leaveMs + 'ms'); await sleep(1200);
        const tm = w.__abaiExitTiming as { saveMs: number; ok: boolean } | null;
        const extra = tm ? leaveMs - tm.saveMs : NaN;
        const good = !!tm?.ok && extra <= 150; if (!good) ok = false;
        lines.push(`${good ? '✓' : '✗'} 按儲存→回首頁 ${leaveMs}ms，其中存檔本身 ${tm?.saveMs ?? '?'}ms，額外等待 ${isNaN(extra) ? '?' : extra}ms（要 ≤150）`);
        const { hasDraft, loadDraft } = await import('./toolDraft');
        const d: any = hasDraft() ? await Promise.race([loadDraft(), sleep(20000).then(() => { throw Error('讀草稿 20 秒沒回應'); })]) : null; log('exitSave: 草稿讀回');
        const exp = JSON.stringify(d?.state ?? {}).match(/"exposure":(-?\d+(\.\d+)?)/)?.[1];
        const dOk = !!d && exp !== undefined && Math.abs(+exp - 42) < 0.5; if (!dOk) ok = false;
        lines.push(`${dOk ? '✓' : '✗'} 草稿讀得回來、曝光 = ${exp ?? '找不到'}（要 42）`);
        if (rec) { const r = await qa!.recStop({ label: 'exitsave' }); const sp = r?.spikes || [];
          if (!r?.n || sp.some((x: any) => x.black)) ok = false;
          lines.push(`${sp.some((x: any) => x.black) ? '✗' : '✓'} 真螢幕錄影 ${r?.n ?? 0} 格：閃黑 ${sp.filter((x: any) => x.black).length} 格、單格卡頓 ${sp.filter((x: any) => !x.black).length} 格（只記錄）`); }
        else { ok = false; lines.push('✗ 真螢幕錄影沒開成，閃黑沒驗到'); }
        lines.push(`（記憶體：可用 ${await memMB()}MB）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { w.__abaiQAExitAnswer = prior; }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'collageAllThenSingle', name: '拼圖：先調「全部」再點一張、馬上拖滑桿，只改那一張、整體那層不動', run: async (): Promise<StepOut> => {
      const f = await photos(4); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; const g = window as any;
      try {
        pickInto('collage')(f); await settle(); await sleep(1500);
        { const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); } }
        await g.__abaiCollageSetPhotoFx?.(null, false, { brightness: 20 }); await sleep(1500);
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        const before = g.__abaiSelState?.(); const r = st.getBoundingClientRect();
        /* 找一個真的點得到照片的位置（不落在縫隙上） */
        let pt: number[] | null = null;
        for (let i = 0; i < 25 && !pt; i++) { const x = r.left + r.width * (0.1 + 0.2 * (i % 5)), y = r.top + r.height * (0.1 + 0.2 * Math.floor(i / 5)); if (Number.isInteger(g.__abaiHitPhoto?.(x, y))) pt = [x, y]; }
        if (!pt) return { ok: false, detail: '畫面上找不到點得到的照片' };
        const target = g.__abaiHitPhoto(pt[0], pt[1]);
        if (!Number.isInteger(target) || !before?.fx || before.g === '-' || target < 0 || target >= before.fx.length)
          throw Error('整體調整或命中前置條件不成立');
        const tt = performance.now();
        await tapAt(pt[0], pt[1]);
        await waitFor(() => g.__abaiSelState?.().sel === target, 1800, '命中照片');
        const button = (label: string) => buttons().find(b => b.textContent?.trim().endsWith(label));
        click(await waitFor(() => button('調節'), 2000, '調節'));
        click(await waitFor(() => button('曝光'), 2000, '曝光'));
        const sl = await waitFor(() => visibleSliders().find(x => x.getAttribute('aria-label')?.includes('曝光')), 2500, '曝光滑桿');
        if (!sl) return { ok: false, detail: '點照片後 3 秒內都沒有滑桿' };
        lines.push(`（點完到滑桿出現 ${Math.round(performance.now() - tt)}ms）`);
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!; const from = +sl.value;
        sl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));   // 不等畫面更新：點完立刻拖（使用者回報的情況）
        const isolated = (v: any) => v?.sel === target && v.g === before.g &&
          v.fx.length === before.fx.length && v.fx.every((x: string, i: number) => i === target || x === before.fx[i]);
        const samples: string[] = [];
        let tracked = true;
        try {
          const span = Math.min(30, Number(sl.max) - from);
          if (!(span > 0)) throw Error('曝光滑桿無可用行程');
          for (let i = 1; i <= 8; i++) {
            const start = performance.now();
            set.call(sl, String(from + span * i / 8));
            sl.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
            const v = g.__abaiSelState();
            const value = v.fx[target];
            tracked = tracked && isolated(v) && value !== (samples.at(-1) ?? before.fx[target]);
            samples.push(value);
            lines.push('輸入 ' + i + ' 第一次 rAF ' + (performance.now() - start).toFixed(1) + 'ms 格 ' + target + ' ' + value);
          }
          sl.dispatchEvent(new Event('change', { bubbles: true }));
        } finally { sl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); }
        await sleep(1500);
        const after = g.__abaiSelState?.();
        if (!before || !after) return { ok: false, detail: '這版沒有讀照片調整的測試入口' };
        const changed = after.fx.filter((v: string, i: number) => v !== before.fx[i]).length, gSame = after.g === before.g;
        const ok = tracked && isolated(after) && changed === 1 && gSame && after.fx[target] === samples.at(-1);
        lines.push(`${ok ? '✓' : '✗'} 選中第 ${after.sel} 張；變了的照片 ${changed} 張（要 1）；整體那層${gSame ? '沒動' : '被改了'}（要沒動）`);
        return { ok, detail: lines.join('；') };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` }; }
    } },
    { id: 'templateColdStart', name: '冷啟動：一開 App 就捲到模板，前後對照動畫每格 p90 ≤25ms、不閃黑（要排在這一輪第一項）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true;
      const qa = await nativePlugin<{ recStart(): Promise<{ ok: boolean; why?: string }>; recStop(o: { label: string }): Promise<{ n: number; ms: number; spikes?: any[] }> }>('ABAIQA').catch(() => null);
      try {
        lines.push(`（開 App 到這裡 ${Math.round(performance.now())}ms）`);
        let rec = false; try { rec = !!(await qa?.recStart())?.ok; } catch { /* 沒開成 */ }
        const el = await waitFor(() => document.querySelector<HTMLElement>('[data-template-sample]'), 15000, '模板');
        const gaps: number[] = []; let last = performance.now(), stop = false;
        const tick = (t: number) => { gaps.push(t - last); last = t; if (!stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
        el.scrollIntoView({ block: 'center' }); await sleep(3000); stop = true; await sleep(50);
        const s = gaps.slice(1).sort((a, b) => a - b), p90 = Math.round(s[Math.floor(s.length * 0.9)] ?? 0), mx = Math.round(s[s.length - 1] ?? 0);
        if (p90 > 25) ok = false; lines.push(`${p90 > 25 ? '✗' : '✓'} 模板頭 3 秒：${s.length} 格，p90 ${p90}ms、最慢 ${mx}ms（p90 要 ≤25）`);
        if (rec) { const r = await qa!.recStop({ label: 'template' }); const sp = r?.spikes || []; if (!r?.n || sp.length) ok = false;
          lines.push(`${sp.length ? '✗' : '✓'} 真螢幕錄影 ${r?.n ?? 0} 格：異常 ${sp.length} 格${sp.length ? '：' + sp.slice(0, 6).map((x: any) => `第 ${x.i} 格${x.black ? '閃黑' : ' ' + x.ms + 'ms'}`).join('、') : ''}`); }
        else { ok = false; lines.push('✗ 真螢幕錄影沒開成'); }
        lines.push(`（記憶體：可用 ${await memMB()}MB）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      return { ok, detail: lines.join('；') };
    } },
    /* R13：創意拼圖第一次拖照片換格（真的長按＋拖曳手勢）：只有那兩格互換、其他格不動、算 1 步、可以復原／重做 */
    { id: 'collageSwapFirstDrag', name: '創意拼圖首拖換格：只換兩格、算一步、復原重做順序正確（R13）', run: async (): Promise<StepOut> => {
      const f = await photos(4); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any;
      try {
        pickInto('collage')(f); await settle(); await sleep(2000);
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        const Q = () => g.__abaiCollageQA; if (!Q()) return { ok: false, detail: '找不到拼圖測試開關' };
        const s0: string[] = Q().srcs(); if (s0.length < 3) return { ok: false, detail: `版面只有 ${s0.length} 格照片（要 ≥3 格才能驗「其他格不動」）` };
        /* 找每一格的中心：在畫面上撒 28×28 個點，問 App 那一點是哪一格，取平均 */
        const r = st.getBoundingClientRect(), acc = new Map<number, { x: number; y: number; n: number }>();
        for (let i = 0; i < 28; i++) for (let j = 0; j < 28; j++) { const x = r.left + r.width * (i + 0.5) / 28, y = r.top + r.height * (j + 0.5) / 28, k = Q().hit(x, y);
          if (k >= 0) { const a = acc.get(k) ?? { x: 0, y: 0, n: 0 }; a.x += x; a.y += y; a.n++; acc.set(k, a); } }
        const ctr = (k: number) => { const a = acc.get(k); return a ? { x: a.x / a.n, y: a.y / a.n } : null; };
        const pe = (type: string, px: number, py: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? st).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: 41, isPrimary: true }));
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        const swap = async (a: number, b: number) => { const A = ctr(a), B = ctr(b); if (!A || !B) throw new Error(`找不到第 ${a + 1}／${b + 1} 格的位置`);
          pe('pointerdown', A.x, A.y); await sleep(550);                  // 長按超過 0.3 秒才會拿起照片
          for (let k = 1; k <= 12; k++) { pe('pointermove', A.x + (B.x - A.x) * k / 12, A.y + (B.y - A.y) * k / 12); await raf(); }
          await sleep(150); pe('pointerup', B.x, B.y); await sleep(1500); };
        const same = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i]);
        const expectSwap = (x: string[], a: number, b: number) => x.map((v, i) => i === a ? x[b] : i === b ? x[a] : v);
        const h0 = Q().hist(); g.__abaiHapticLog = [];
        await swap(0, 1);
        /* 12/20：長按拿起要輕震（press）、放下互換要輕脆一下（snap） */
        { const hl = ((g.__abaiHapticLog || []) as { kind: string }[]).map(x => x.kind), up = hl.includes('press'), dn = hl.includes('snap'), gh = up && dn; if (!gh) ok = false;
          lines.push(`${gh ? '✓' : '✗'} 震動：拿起${up ? '✓' : '✗'}、放下互換${dn ? '✓' : '✗'}（送出 ${hl.join('、') || '沒有'}）`); }
        const s1: string[] = Q().srcs(), want1 = expectSwap(s0, 0, 1), h1 = Q().hist();
        const moved = s1.filter((v, i) => v !== s0[i]).length;
        const g1 = same(s1, want1); if (!g1) ok = false; lines.push(`${g1 ? '✓' : '✗'} 第一次拖（第 1 格→第 2 格）：變了 ${moved} 格（要剛好 2 格且是這兩格互換）`);
        const g2 = h1.idx === h0.idx + 1; if (!g2) ok = false; lines.push(`${g2 ? '✓' : '✗'} 算 1 步：歷史 ${h0.idx}→${h1.idx}`);
        await swap(1, 2);
        const s2: string[] = Q().srcs(), g3 = same(s2, expectSwap(s1, 1, 2)); if (!g3) ok = false;
        lines.push(`${g3 ? '✓' : '✗'} 再換一次（第 2 格→第 3 格）：只有這兩格互換`);
        Q().undo(); await sleep(1200); const u1 = same(Q().srcs(), s1); Q().undo(); await sleep(1200); const u2 = same(Q().srcs(), s0);
        const g4 = u1 && u2; if (!g4) ok = false; lines.push(`${g4 ? '✓' : '✗'} 復原 2 次：先回第一次換完的順序${u1 ? '✓' : '✗'}、再回原本順序${u2 ? '✓' : '✗'}`);
        Q().redo(); await sleep(1200); const r1 = same(Q().srcs(), s1); Q().redo(); await sleep(1200); const r2 = same(Q().srcs(), s2);
        const g5 = r1 && r2; if (!g5) ok = false; lines.push(`${g5 ? '✓' : '✗'} 重做 2 次：順序依序回來${r1 ? '✓' : '✗'}${r2 ? '✓' : '✗'}`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'layoutSeamText', name: '跨頁拼圖文字跨頁接縫：匯出後兩頁接縫兩側上下偏移 ≤1px（R27）', run: async (): Promise<StepOut> => {
      const f = await photos(2); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any; const urls: string[] = [];
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.layout), 20000, '跨頁拼圖')); await settle(); await sleep(2000);
        const Q = () => g.__abaiLayoutQA; await waitFor(() => Q() || null, 10000, '拼版測試開關');
        for (let k = 0; k < 3 && Q().pages() < 2; k++) { Q().addPage(); await sleep(1500); }
        if (Q().pages() < 2) return { ok: false, detail: `加頁後只有 ${Q().pages()} 頁（要 ≥2 頁才有接縫）` };
        const pw: number = Q().previewW, ph: number = Q().previewH;
        /* 同一份版面先存一張沒字的當底，再加字存一張；兩張相減只剩文字本身，照片內容不會干擾量測 */
        const shot = async () => { const r = await Q().exportStill(); if (!r?.urls?.length) throw new Error('靜音匯出沒有拿到頁面'); urls.push(...r.urls); return r.urls as string[]; };
        const A = await shot();
        const w = Math.round(pw * 0.6), h = Math.round(ph * 0.22), x = pw - w / 2, y = ph * 0.5 - h / 2;
        Q().addText({ text: '■■■■■', fontSize: 44, bold: true, color: '#FF00FF', x, y, width: w, height: h });
        await sleep(1800);
        const t = (Q().floats() as any[]).find(o => o.text === '■■■■■');
        if (!t) return { ok: false, detail: '加文字後找不到這個文字圖層' };
        /* App 加字後會把框縮成剛好包住字、中心不動（GridLayoutTool 文字量寬），所以比「中心」不比左上角 */
        const cx = t.x + t.width / 2, cy = t.y + t.height / 2;
        const kept = Math.abs(cx - pw) < 0.5 && Math.abs(cy - ph / 2) < 0.5; if (!kept) ok = false;
        lines.push(`${kept ? '✓' : '✗'} 文字中心在頁縫上（中心 x ${cx.toFixed(1)}、y ${cy.toFixed(1)}，要 x ${pw}、y ${(ph / 2).toFixed(1)}；框 ${t.width.toFixed(0)}×${t.height.toFixed(0)}，左上 ${t.x.toFixed(1)}）`);
        const B = await shot();
        /* 只取接縫兩邊各 4 欄：第 1 頁最右邊、第 2 頁最左邊 */
        const strip = async (u: string, right: boolean) => { const im = new Image(); im.src = u; await im.decode();
          const W = im.naturalWidth, H = im.naturalHeight, c = document.createElement('canvas'); c.width = 4; c.height = H;
          const cx = c.getContext('2d', { willReadFrequently: true })!; cx.drawImage(im, right ? W - 4 : 0, 0, 4, H, 0, 0, 4, H);
          const d = cx.getImageData(0, 0, 4, H).data; c.width = c.height = 0; im.src = ''; return { d, W, H }; };
        const mask = (a: { d: Uint8ClampedArray; H: number }, b: { d: Uint8ClampedArray; H: number }) => { const m = new Float32Array(a.H);
          for (let yy = 0; yy < a.H; yy++) { let n = 0; for (let xx = 0; xx < 4; xx++) { const i = (yy * 4 + xx) * 4; if (Math.abs(a.d[i] - b.d[i]) + Math.abs(a.d[i + 1] - b.d[i + 1]) + Math.abs(a.d[i + 2] - b.d[i + 2]) > 60) n++; } m[yy] = n / 4; } return m; };
        const L = mask(await strip(A[0], true), await strip(B[0], true)), Ra = await strip(A[1], false), R = mask(Ra, await strip(B[1], false));
        const sz = (await (async () => { const im = new Image(); im.src = B[0]; await im.decode(); const s = `${im.naturalWidth}×${im.naturalHeight}`; im.src = ''; return s; })());
        const rows = (m: Float32Array) => { let top = -1, bot = -1, n = 0; m.forEach((v, i) => { if (v > 0) { n++; if (top < 0) top = i; bot = i; } }); return { top, bot, n }; };
        const l = rows(L), r = rows(R);
        const crossed = l.n > 20 && r.n > 20; if (!crossed) ok = false;
        lines.push(`${crossed ? '✓' : '✗'} 文字真的跨過接縫：第 1 頁右緣 ${l.n} 列、第 2 頁左緣 ${r.n} 列有字（各要 >20）`);
        if (crossed) {
          let best = 0, bestErr = Infinity;
          for (let s = -8; s <= 8; s++) { let e = 0; for (let yy = 0; yy < L.length; yy++) { const j = yy + s; e += Math.abs(L[yy] - (j >= 0 && j < R.length ? R[j] : 0)); } if (e < bestErr) { bestErr = e; best = s; } }
          const dTop = r.top - l.top, dBot = r.bot - l.bot;
          const g1 = Math.abs(best) <= 1 && Math.abs(dTop) <= 1 && Math.abs(dBot) <= 1; if (!g1) ok = false;
          lines.push(`${g1 ? '✓' : '✗'} 成品 ${sz}：接縫兩側上下最吻合的偏移 ${best}px，字的上緣差 ${dTop}px、下緣差 ${dBot}px（都要 ≤1px）`);
        }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { urls.forEach(u => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } }); await backHome(); await sleep(800); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'fontFailNotReady', name: '字體 CSS 抓不到不能記成已載入、下次會再抓（R30）', run: async (): Promise<StepOut> => {
      const F = await import('./fonts'); const fam = `Abai QA Missing ${Date.now() % 100000}`;   // Google 沒有這個家族 → 一定 400
      const before = document.querySelectorAll('link[href*="Abai+QA+Missing"]').length;
      await Promise.race([F.ensureFont(fam), sleep(15000)]);
      const r1 = F.fontCssLoaded(fam), n1 = document.querySelectorAll('link[href*="Abai+QA+Missing"]').length - before;
      await Promise.race([F.ensureFont(fam), sleep(15000)]);
      const r2 = F.fontCssLoaded(fam);
      const ok = !r1 && !r2 && n1 === 0;
      return { ok, detail: `${ok ? '✓' : '✗'} 抓不到的字體：第一次後已載入＝${r1}、失敗的 CSS 留在頁面 ${n1} 張（要 false、0 張）；再要一次後已載入＝${r2}（要 false，代表有重抓而不是沿用失敗紀錄）` };
    } },
    { id: 'authOfflineText', name: '斷網時登入／寄驗證碼的錯誤說「連不上伺服器」，不是籠統的出錯（R26／R18）', run: async (): Promise<StepOut> => {
      /* 連本機一個沒開的埠：一定失敗、不會連到外面，拿到的就是這台 iPhone 真正的網路錯誤字串 */
      let msg = ''; try { await fetch('https://127.0.0.1:9/abai-qa', { cache: 'no-store' }); msg = '（竟然連上了）'; } catch (e: any) { msg = String(e?.message ?? e); }
      const A = await import('./auth');
      const t = A.authErrText(Object.assign(new Error(msg), { name: 'AuthRetryableFetchError', status: 0 }));
      const t5 = A.authErrText(Object.assign(new Error('HTTP 503'), { name: 'AuthRetryableFetchError', status: 503 }));
      const ok = /連不上伺服器/.test(t) && !/連不上伺服器/.test(t5);
      return { ok, detail: `${ok ? '✓' : '✗'} 這台的網路錯誤原文「${msg}」→ 顯示「${t}」（要說連不上伺服器）；伺服器 503 → 「${t5}」（不能說成斷網）` };
    } },
    { id: 'galleryLoadFail', name: '相簿讀取失敗：說讀不到並可重試，不能顯示成「沒有照片」或「沒權限」（R23）', run: async (): Promise<StepOut> => {
      const g = window as any; const lines: string[] = []; let ok = true;
      const { openGallery } = await import('./nativeGallery');
      g.__abaiQAFailGalleryLoad = 1;   // 模擬第一次讀相簿失敗（例如網路斷掉時 iCloud 相簿讀不到）
      const pending = openGallery({ limit: 0, filter: 'any' });
      const host = () => document.querySelector('[data-abai-gallery]') as HTMLElement | null;
      const txt = () => host()?.innerText || '';
      try {
        await waitFor(() => host(), 15000, '相簿打開');
        await waitFor(() => /無法讀取相簿|這裡沒有照片|到「設定/.test(txt()) || null, 15000, '相簿第一頁結果');
        const t1 = txt();
        const g1 = /無法讀取相簿/.test(t1) && !/這裡沒有照片/.test(t1) && !/到「設定/.test(t1); if (!g1) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 讀取失敗時顯示「無法讀取相簿」＋重試（不是「這裡沒有照片」、也不是叫你去設定開權限）`);
        const retry = Array.from(host()!.querySelectorAll('button')).find(b => /^重試$/.test((b.textContent || '').trim())) as HTMLButtonElement | undefined;
        if (!retry) { ok = false; lines.push('✗ 找不到重試按鈕'); }
        else {
          click(retry);
          const back = await waitFor(() => host()!.querySelector('[data-asset]') ? true : null, 15000, '重試後照片出現').catch(() => false);
          const g2 = !!back && !/無法讀取相簿/.test(txt()); if (!g2) ok = false;
          lines.push(`${g2 ? '✓' : '✗'} 按重試後照片正常出現、錯誤字樣收掉`);
        }
      } catch (e: any) { ok = false; lines.push(`出錯：${String(e?.message ?? e)}`); }
      finally {
        g.__abaiQAFailGalleryLoad = 0;
        const b = host()?.querySelector('button[aria-label="返回"]') as HTMLElement | null; if (b) click(b);
        await Promise.race([pending, sleep(5000)]); await waitFor(() => !host() || null, 10000, '相簿收起來').catch(() => {});
      }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'webKillReload', name: '網頁程序被關掉後只重載一次、不自動開草稿、草稿接得回來（R29）', run: async (): Promise<StepOut> => {
      const w = window as any; const f = [await makeSized(4032, 3024, 3)]; w.__abaiQAFiles = () => f;
      const qa = await nativePlugin<{ killWeb(): Promise<{ ok: boolean; why?: string }> }>('ABAIQA').catch(() => null);
      if (!qa?.killWeb) return { ok: false, detail: '這版 App 沒有關閉網頁程序的測試指令' };
      click(await waitFor(() => findButton(TOOL_ENTRY.edit), 20000, '編輯按鈕')); await qaWaitEditor(); await sleep(2000);
      await qaOpenExposure(); await qaSetRange(37); await sleep(4000);   // 等自動存草稿
      localStorage.setItem(R29_KEY, JSON.stringify({ t: Date.now(), loads: 0, exposure: 37 }));
      const r = await qa.killWeb();
      if (!r?.ok) { localStorage.removeItem(R29_KEY); await backHome(); return { ok: false, detail: `沒辦法關掉網頁程序：${r?.why || '原因不明'}` }; }
      await sleep(30000);   // 正常情況網頁會在這段時間內被關掉、重新載入，由重載後的開場接著驗收
      localStorage.removeItem(R29_KEY); await backHome();
      return { ok: false, detail: '叫了關閉，30 秒內網頁程序沒有被關掉' };
    } },
    { id: 'copyFailAlert', name: '複製失敗要提示，不能顯示「已複製」（R25，點陣文字）', run: async (): Promise<StepOut> => {
      const w = window as any; const f = await photos(1); w.__abaiQAFiles = () => f;
      const clip = navigator.clipboard, oldWrite = clip?.writeText, oldExec = document.execCommand, oldAlert = window.alert;
      const alerts: string[] = []; let ok = true; const lines: string[] = [];
      try {
        click(await waitFor(() => findButton(TOOL_ENTRY.dot), 20000, '點陣文字入口'));
        const btn = await waitFor(() => { const b = document.querySelector('button[aria-label="複製"]') as HTMLButtonElement | null; return b && !b.disabled ? b : null; }, 40000, '複製按鈕可以按');
        /* 模擬兩條複製路都失敗：剪貼簿被拒、退回的選取複製也回 false */
        if (clip) (clip as any).writeText = () => Promise.reject(new Error('qa-denied'));
        document.execCommand = (() => false) as any; window.alert = (m?: any) => { alerts.push(String(m)); };
        click(btn); await sleep(1500);
        const label = (document.querySelector('button[aria-label="已複製"]') ? '已複製' : '複製');
        const g1 = alerts.some(a => /無法複製/.test(a)); if (!g1) ok = false;
        const g2 = label !== '已複製'; if (!g2) ok = false;
        lines.push(`${g1 ? '✓' : '✗'} 跳出提示：${alerts.join('／') || '沒有'}（要「無法複製」）`, `${g2 ? '✓' : '✗'} 按鈕沒有變成「已複製」`);
      } catch (e: any) { ok = false; lines.push(`出錯：${String(e?.message ?? e)}`); }
      finally { if (clip && oldWrite) (clip as any).writeText = oldWrite; document.execCommand = oldExec; window.alert = oldAlert; await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    /* R32 架構拆檔（原文搬到 utils/*Logic、components/*Parts／Panels）：會壞的地方不是畫面而是「載入」——
       模組載入順序、同一個函式被打包成兩份（狀態分家）、搬出去的面板打不開。
       1. 每個大檔轉出的名稱跟新模組裡的必須是同一個物件（=== 同一份）；
       2. 修圖、跨頁拼圖、創意拼圖各開一次，期間不能有未處理的錯誤，畫面要出來；記憶體回首頁後不能比開之前多太多 */
    { id: 'r32ModuleSplit', name: '架構拆檔：搬出去的程式只有一份、三大工具開得起來沒有錯誤（R32）', run: async (): Promise<StepOut> => {
      const lines: string[] = []; let ok = true; const errs: string[] = [];
      const onErr = (e: any) => errs.push(String(e?.message ?? e?.reason?.message ?? e?.reason ?? e));
      window.addEventListener('error', onErr); window.addEventListener('unhandledrejection', onErr);
      try {
        const pairs: [string, any, any][] = [
          ['修圖／editorLogic', await import('../components/ImageEditor'), await import('./editorLogic')],
          ['跨頁／layoutLogic', await import('../components/GridLayoutTool'), await import('./layoutLogic')],
          ['跨頁／layoutParts', await import('../components/GridLayoutTool'), await import('../components/layoutParts')],
          ['跨頁／layoutPanels', await import('../components/GridLayoutTool'), await import('../components/layoutPanels')],
          ['創意／creativeLogic', await import('../components/CollageTool'), await import('./creativeLogic')],
        ];
        for (const [label, big, part] of pairs) {
          const shared = Object.keys(part).filter(k => k in big);
          const diff = shared.filter(k => big[k] !== part[k]);
          const g = shared.length > 0 && !diff.length; if (!g) ok = false;
          lines.push(`${g ? '✓' : '✗'} ${label}：轉出 ${shared.length} 個，不同份 ${diff.length}${diff.length ? '（' + diff.slice(0, 5).join('、') + '）' : ''}`);
        }
        const mem0 = (performance as any).memory?.usedJSHeapSize ?? 0;
        const f = await photos(4); (window as any).__abaiQAFiles = () => f;
        pickInto('edit')([f[0]]); const e1 = await qaWaitEditor().then(() => true, () => false); await sleep(1500); await backHome();
        lines.push(`${e1 ? '✓' : '✗'} 修圖開得起來`); if (!e1) ok = false;
        enterTool(TOOL_ENTRY.layout)(); await settle();
        const e2 = !!(await waitFor(() => document.querySelector('[data-page-id]') as HTMLElement | null, 15000, '跨頁拼圖頁面').catch(() => null)); await sleep(1500); await backHome();
        lines.push(`${e2 ? '✓' : '✗'} 跨頁拼圖開得起來`); if (!e2) ok = false;
        pickInto('collage')(f); await settle();
        const e3 = !!(await waitFor(() => document.querySelector('[data-creative-stage]') as HTMLElement | null, 15000, '創意拼圖畫面').catch(() => null)); await sleep(1500); await backHome();
        lines.push(`${e3 ? '✓' : '✗'} 創意拼圖開得起來`); if (!e3) ok = false;
        const g4 = !errs.length; if (!g4) ok = false;
        lines.push(`${g4 ? '✓' : '✗'} 期間沒有未處理的錯誤${errs.length ? '：' + errs.slice(0, 3).join('／') : ''}`);
        const mem1 = (performance as any).memory?.usedJSHeapSize ?? 0;
        if (mem0 && mem1) lines.push(`（回首頁後網頁記憶體 ${((mem1 - mem0) / 1048576).toFixed(1)} MB 差）`);
      } catch (e: any) { ok = false; lines.push(`出錯：${String(e?.message ?? e)}`); }
      finally { window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr); await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'collageOwnFilter', name: '拼圖單張濾鏡：換濾鏡、調強度、強度 0 只影響這張', run: async (): Promise<StepOut> => {
      const f = await photos(5); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true;
      try {
        pickInto('collage')(f); await settle(); await sleep(1500);
        { const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); } }
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        const r = st.getBoundingClientRect();
        await tapAt(r.left + r.width * 0.3, r.top + r.height * 0.3); await sleep(1200);
        const g = window as any;
        if (g.__abaiLayerState) { g.__abaiLayerState.resend = 0; g.__abaiLayerState.missKeys = ''; }   // 補送次數從這項開始算
        const sig = async (label: string, run: () => Promise<void>, kind: 'slider' | 'tap' = 'slider') => { g.__abaiFilmLog = [];
          /* 12/10 使用者實測：網頁送的對、畫面卻停在第一個濾鏡 → 同時錄原生，看原生實際有沒有拿到色表（缺色表） */
          const on = await filmStart(st); await run(); await sleep(1500);
          const log = ((g.__abaiFilmLog || []) as { sig: string; ev: string }[]).filter(e => /^(mv|st)/.test(e.ev));
          // 原本只記錄逐格警示，導致畫面停住仍可能報整項通過。
          if (on && !filmJudge('單張濾鏡 ' + label, kind, await filmStop(), lines)) ok = false;
          if (!on) lines.push('單張濾鏡 ' + label + ' 無逐格資料，僅檢查色表');
          g.__abaiFilmLog = null;
          lines.push(`（${label}：網頁補送色表累計 ${(g.__abaiLayerState?.resend ?? 0)} 次）`);
          lines.push(`（${label} 照片調整 ${JSON.stringify(g.__abaiRegionFx?.() ?? null).slice(0, 300)}｜色表狀態 ${JSON.stringify(g.__abaiCubeDbg?.() ?? null).slice(0, 400)}）`);
          return { label, last: log.length ? log[log.length - 1].sig : '(沒送原生)', n: log.length }; };
        const tapText = async (t: string) => { const b = buttons().find(x => (x.textContent || '').trim() === t); if (b) click(b); else lines.push(`（找不到「${t}」）`); };
        const setSl = async (v: number) => { const sl = visibleSliders()[0]; if (!sl) { lines.push('（找不到強度滑桿）'); return; }
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
          const from = +sl.value;
          sl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          for (let i = 1; i <= 10; i++) { set.call(sl, String(from + (v - from) * i / 10)); sl.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(res => requestAnimationFrame(res)); }
          sl.dispatchEvent(new Event('change', { bubbles: true })); sl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); };
        const a0 = await sig('選中', async () => {}, 'tap');
        const a1 = await sig('F1', () => tapText('F1'), 'tap');
        const a2 = await sig('F7', () => tapText('F7'), 'tap');   // 12/10：用還沒載入過的濾鏡（使用者實測卡住的情況）
        const a3 = await sig('F8', () => tapText('F8'), 'tap');
        const a4 = await sig('強度 50', () => setSl(50));
        const a5 = await sig('強度 0', () => setSl(0));
        for (const x of [a0, a1, a2, a3, a4, a5]) lines.push(`（${x.label}：送 ${x.n} 次、各格色表 ${x.last.slice(0, 160)}）`);
        const cubesOf = (x: { last: string }) => x.last.split(/,(?=[-o{])/);   // 色表鍵本身是 JSON（含逗號、直線），只在下一格開頭前切
        const chk = (name: string, p: typeof a0, q: typeof a0) => { const A = cubesOf(p), B = cubesOf(q); const d = A.filter((v, i) => v !== B[i]).length;
          const good = d === 1; lines.push(`${good ? '✓' : '✗'} ${name}：變了的照片 ${d} 張（要剛好 1 張）`); if (!good) ok = false; };
        chk('點 F1', a0, a1); chk('換 F7', a1, a2); chk('換 F8', a2, a3); chk('強度 50', a3, a4); chk('強度 0', a4, a5);
        /* 12/15：原生層剛顯示時更新順序亂掉 → 原生缺色表、網頁一直補送（re79 這項補送 10 次、拖強度停 100ms）。改成照順序送後要 ≤2 次 */
        { const rs = g.__abaiLayerState?.resend ?? 0, okR = rs <= 2; lines.push(`${okR ? '✓' : '✗'} 原生沒缺色表：網頁補送 ${rs} 次（要 ≤2；缺的 ${String(g.__abaiLayerState?.missKeys || '').slice(0, 200) || '沒有'}）`); if (!okR) ok = false; }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/10 使用者回報：第一次調無縫畫面閃一下、無縫調到 0 所有照片變原圖。
       先套整體 F1，再拖無縫 0→40→0（逐格錄影），要：全程原生畫、不閃黑、回到 0 後照片仍有色表（不是原圖） */
    { id: 'collageSeam', name: '拼圖無縫：拖無縫不閃、調回 0 不變原圖', run: async (): Promise<StepOut> => {
      const f = await photos(5); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any;
      try {
        pickInto('collage')(f); await settle(); await sleep(1500);
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        { const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); } }
        { const b = buttons().find(x => (x.textContent || '').trim() === 'F1'); if (b) { click(b); await sleep(2000); } else { ok = false; lines.push('✗ 找不到 F1（沒套到濾鏡，後面判定無效）'); } }
        let sl: HTMLInputElement | null = null;
        for (const t of [...document.querySelectorAll('[data-creative-tab]')] as HTMLElement[]) {
          click(t); await sleep(700);
          sl = document.querySelector('[data-creative-seamless] input[type="range"]') as HTMLInputElement | null;
          if (sl && sl.getBoundingClientRect().height > 0) break; sl = null; }
        if (!sl) return { ok: false, detail: '找不到無縫滑桿' + lines.join('；') };
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
        const drag = async (label: string, v: number) => {
          g.__abaiFilmLog = []; const on = await filmStart(st); const from = +sl!.value;
          sl!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          for (let i = 1; i <= 20; i++) { set.call(sl, String(from + (v - from) * i / 20)); sl!.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(res => requestAnimationFrame(res)); }
          sl!.dispatchEvent(new Event('change', { bubbles: true })); sl!.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
          await sleep(1500);
          if (on && !filmJudge(label, 'pan', await filmStop(), lines)) ok = false;
          const log = ((g.__abaiFilmLog || []) as { sig: string; ev: string }[]).filter(e => /^(mv|st)/.test(e.ev)); g.__abaiFilmLog = null;
          const so = !!g.__abaiViewT?.()?.solo; lines.push(`${so ? '✓' : '✗'} ${label}：原生畫整張`); if (!so) ok = false;
          return log.length ? log[log.length - 1].sig : '(沒送原生)'; };
        await drag('無縫 0→40', 40);
        const last = await drag('無縫 40→0', 0);
        /* 整體 F1 在原生單一畫面是另一張共用色表（gcube），不在各格的 cube 裡：看「整體」那一筆還在不在 */
        const dbg = g.__abaiCubeDbg?.(); const gl = ((dbg?.last ?? []) as string[]).find(x => x.includes('\u0001global'));
        const lost = !gl || /=-$/.test(gl);
        lines.push(`${lost ? '✗' : '✓'} 無縫回 0 後整體濾鏡還在（${(gl ?? '沒有整體色表').slice(-50)}｜各格 ${last.slice(0, 60)}）`); if (lost) ok = false;
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/11 使用者回報：①長按照片時其他照片變樣子 ②縮放有時放手照片突然變成另一個大小。
       ①套整體 F1 後長按一張（逐格錄影），其他照片送原生的色表／位置不能變、仍原生畫整張
       ②連續五種捏合（放大、縮小、到上限、到 1 倍、手停一下再放），放手前後倍率與照片範圍都不能跳 */
    { id: 'collageHoldPinch', name: '拼圖長按不影響其他照片、各種捏合放手不跳', run: async (): Promise<StepOut> => {
      const f = await photos(5); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true; const g = window as any;
      try {
        pickInto('collage')(f); await settle(); await sleep(1500);
        { const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); } }
        { const b = buttons().find(x => (x.textContent || '').trim() === 'F1'); if (b) { click(b); await sleep(2000); } }
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        const cv = st.querySelector('canvas') as HTMLCanvasElement | null; if (!cv) return { ok: false, detail: '找不到畫布' };
        const r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        const pe = (type: string, id: number, px: number, py: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: id === 31 }));
        /* ① 長按 */
        { g.__abaiFilmLog = []; const on = await filmStart(st);
          const hx = r.left + r.width * 0.3, hy = r.top + r.height * 0.3;
          await raf(); await raf(); const before = ((g.__abaiFilmLog || []) as any[]).length;
          const sig0 = g.__abaiLayerBox ? JSON.stringify(g.__abaiLayerBox) : '';
          pe('pointerdown', 31, hx, hy); await sleep(900);
          const soloHold = !!g.__abaiViewT?.()?.solo;
          pe('pointerup', 31, hx, hy); await sleep(1200);
          const log = ((g.__abaiFilmLog || []) as { sig: string; ev: string }[]).filter(e => /^(mv|st)/.test(e.ev)); g.__abaiFilmLog = null;
          if (on && !filmJudge('長按照片', 'pan', await filmStop(), lines)) ok = false;
          const sigs = [...new Set(log.map(e => e.sig))];
          const changed = sigs.length > 1 ? sigs[0].split(/,(?=[-o{])/).map((v, i) => sigs.some(s => s.split(/,(?=[-o{])/)[i] !== v) ? 1 : 0).reduce<number>((a, b) => a + b, 0) : 0;
          lines.push(`${soloHold ? '✓' : '✗'} 長按時仍由原生畫整張`); if (!soloHold) ok = false;
          lines.push(`${changed <= 1 ? '✓' : '✗'} 長按時色表變了的照片 ${changed} 張（要 ≤1；送原生 ${log.length} 次、${before}｜${sig0.slice(0, 40)}）`); if (changed > 1) ok = false;
          lines.push(`（長按：為什麼不是原生 ${g.__abaiLayerWhy || '無'}）`); }
        /* ② 各種捏合 */
        const vk = () => +(g.__abaiViewT?.()?.k ?? 1);
        /* 12/24：兩指縮放現在由原生接手，網頁記的倍率放手才更新 → 改量「原生畫面真正的框」（像素），按著和放手後逐次比。
           spring：捏過頭（小於 1 倍、大於上限）放手本來就會彈回，只看最後停在哪、中間有沒有來回抖 */
        const nat = await nativePlugin<any>('NativeCollageLayer').catch(() => null);
        const box = liveBox;
        const home = await box(); if (!home) return { ok: false, detail: '讀不到原生畫面的位置' };
        const pinchCase = async (label: string, from: number, to: number, hold = 0, spring = false) => {
          pe('pointerdown', 31, cx - from, cy); await raf(); pe('pointerdown', 32, cx + from, cy); await raf();
          for (let i = 1; i <= 16; i++) { const d = from + (to - from) * i / 16; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); }
          if (hold) await sleep(hold);
          await raf(); await raf(); const b0 = await box(); if (!b0) { ok = false; lines.push(`✗ ${label}：讀不到原生畫面的位置`); return; }
          pe('pointerup', 32, cx + to, cy); await raf(); pe('pointerup', 31, cx - to, cy);
          let dev = 0, back = 0, prev = b0[2], dir = 0; const t0 = performance.now();
          while (performance.now() - t0 < 900) { await raf(); const v = await box(); if (!v) continue;
            dev = Math.max(dev, Math.abs(v[0] - b0[0]), Math.abs(v[1] - b0[1]), Math.abs(v[0] + v[2] - b0[0] - b0[2]), Math.abs(v[1] + v[3] - b0[1] - b0[3]));
            const d = v[2] - prev; if (Math.abs(d) > home[2] * .01) { if (dir && Math.sign(d) !== dir) back++; dir = Math.sign(d); prev = v[2]; } }
          const end = await box(), k0 = b0[2] / home[2], k1 = (end?.[2] ?? 0) / home[2], web = vk();
          const bad = Math.abs(k1 - web) > .02 * web || (spring ? back > 0 || k1 < .99 : dev > 1.5);
          lines.push(`${bad ? '✗' : '✓'} ${spring ? '捏過頭放手彈回' : '放手不跳'}（${label}）：原生倍率 ${k0.toFixed(2)}→${k1.toFixed(2)}、網頁 ${web.toFixed(2)}、照片位置最多動 ${dev.toFixed(1)} 點${spring ? `、來回 ${back} 次` : ''}`); if (bad) ok = false; };
        await pinchCase('放大', 30, 80);
        await pinchCase('手停一下再放', 60, 90, 300);
        await pinchCase('放到上限', 20, 170, 0, true);
        await pinchCase('縮小一點', 120, 80);
        await pinchCase('縮到 1 倍以下', 150, 10, 0, true);
        /* 12/11 使用者偵錯紀錄：放大一點（1.2 倍）再一路捏到 1 倍以下才放手 → 放手照片突然變大 */
        await pinchCase('放大一點', 50, 62); await pinchCase('從 1.2 倍捏到 1 倍以下再放', 62, 20, 0, true);
        /* 12/11 使用者：沒選圖、雙指一起放開（多半縮小）時大小突然變。模擬放手事件被別層攔下（畫布收不到），
           另一根手指抬起前還動了一下：倍率不能跟著跳 */
        { await pinchCase('先放大', 30, 90);
          pe('pointerdown', 31, cx - 90, cy); await raf(); pe('pointerdown', 32, cx + 90, cy); await raf();
          for (let i = 1; i <= 8; i++) { const d = 90 - i * 5; pe('pointermove', 31, cx - d, cy); pe('pointermove', 32, cx + d, cy); await raf(); }
          await raf(); const k0 = ((await box())?.[2] ?? 0) / home[2];
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: cx + 50, clientY: cy, pointerType: 'touch', pointerId: 32 }));
          await nat?.qaTouch?.({ type: 'up', id: 32, x: cx + 50, y: cy }).catch(() => {});   // 真的手指抬起時，系統一定會告訴原生（網頁被別層攔下也一樣）
          pe('pointermove', 31, cx - 50 + 60, cy); await raf(); pe('pointerup', 31, cx + 10, cy);
          await sleep(900); const k1 = ((await box())?.[2] ?? 0) / home[2]; const bad = Math.abs(k1 - k0) / Math.max(.01, k0) > 0.02 || Math.abs(vk() - k1) > .02 * k1;
          lines.push(`${bad ? '✗' : '✓'} 一根先抬起（事件被攔）另一根再動：倍率 ${k0.toFixed(2)}→${k1.toFixed(2)}`); if (bad) ok = false;
          await pinchCase('回 1 倍', 150, 10, 0, true); }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/10 使用者回報（原生單一畫面開著）：點濾鏡／特效時照片突然消失閃黑、縮小時照片被異常裁切、縮不到想要的大小。
       照使用者的操作連著做，每一步都逐格錄影（照片消失、閃黑、只剩底色、原生整格沒照片都算錯），縮放後量畫面倍率 */
    { id: 'collageTour', name: '拼圖實際操作：點濾鏡、點特效、放大、平移、縮小（逐格錄影）', run: async (): Promise<StepOut> => {
      /* 12/11：一般使用者沒有測試開關 —— 拿掉整體／單張特效、無縫的開關，用 App 預設值跑（之前預設關，只有測試手機是開的） */
      try { for (const k of ['abaiNativeCollageSpatial', 'abaiNativeCollageSeam', 'abaiNativeCollageGlobal']) localStorage.removeItem(k); } catch { /* 無痕 */ }
      const f = await photos(5); (window as any).__abaiQAFiles = () => f;
      const lines: string[] = []; let ok = true;
      try {
        pickInto('collage')(f); await settle(); await sleep(1500);
        { const tab = document.querySelector('[data-creative-tab="objedit"]') as HTMLElement | null; if (tab) { click(tab); await sleep(1000); } }
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        const act =async (label: string, kind: 'zoomIn' | 'zoomOut' | 'pan', run: () => Promise<void>) => {
          (window as any).__abaiFilmLog = []; const on = await filmStart(st);
          await run(); await sleep(1200);
          const film = on ? await filmStop() : null;
          if (on && !filmJudge(label, kind, film, lines)) ok = false;
          if (!on) lines.push(`（${label}：沒有錄影）`);
          await sleep(500);
        };
        const tapText = async (t: string) => { const b = buttons().find(x => (x.textContent || '').trim() === t); if (b) click(b); else lines.push(`（找不到「${t}」）`); };
        await act('點濾鏡 F1', 'pan', async () => { await tapText('F1'); });
        await act('點特效分頁＋柔光', 'pan', async () => { await tapText('特效'); await sleep(600);
          const card = buttons().find(b => (b.textContent || '').trim() === '柔光') ?? [...document.querySelectorAll('[data-fx-card="softLight"]')].find(c => (c as HTMLElement).getBoundingClientRect().height > 0) as HTMLElement | undefined;
          if (card) click(card); else lines.push('（找不到柔光）'); });
        /* 12/10：套整體特效後也要維持原生畫整張（之前退回網頁畫 → 縫隙、縮放卡、縮小被裁切） */
        { await sleep(600); const so = !!(window as any).__abaiViewT?.()?.solo;
          lines.push(`${so ? '✓' : '✗'} 套柔光後仍由原生畫整張`); if (!so) ok = false; }
        const cv = st.querySelector('canvas') as HTMLCanvasElement | null; if (!cv) return { ok: false, detail: '找不到畫布' };
        const r = st.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        /* 12/14 實機：放大後網頁畫布會換成另一個元素（只畫看得到的那塊），一直對一開始那個舊畫布發手勢 → 舊的已不在畫面上，
           「用力放大」完全沒反應（3.00→3.00，12/12 還到 6 倍）。每次都找目前畫面上的畫布（真人手指本來就是點到畫面上的那個） */
        const pe = (type: string, id: number, px: number, py: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: id === 21 }));
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        const pinch = async (from: number, to: number, pan = 0) => {
          pe('pointerdown', 21, cx - from, cy); await raf(); pe('pointerdown', 22, cx + from, cy); await raf();
          for (let i = 1; i <= 20; i++) { const d = from + (to - from) * i / 20, m = pan * i / 20; pe('pointermove', 21, cx - d - m, cy - m); pe('pointermove', 22, cx + d - m, cy - m); await raf(); }
          await sleep(100); pe('pointerup', 22, cx + to - pan, cy - pan); pe('pointerup', 21, cx - to - pan, cy - pan);
        };
        const k = () => { const e = st.querySelector('canvas') as HTMLElement | null; const m = e ? new DOMMatrixReadOnly(getComputedStyle(e).transform === 'none' ? undefined : getComputedStyle(e).transform) : null; return m ? m.a : 1; };
        /* 12/10 使用者回報：選一張照片、第一次在格子裡移動／放大它時會閃黑 */
        { const px = r.left + r.width * 0.3, py = r.top + r.height * 0.3;
          await tapAt(px, py); await sleep(1200);
          const dg0 = { ...((window as any).__abaiLayerState || {}) };
          await act('選中照片後第一次拖動照片', 'pan', async () => {
            pe('pointerdown', 21, px, py); await raf();
            for (let i = 1; i <= 20; i++) { pe('pointermove', 21, px + i * 2, py + i); await raf(); }
            pe('pointerup', 21, px + 40, py + 20); });
          await act('選中照片後兩指放大照片', 'pan', async () => {
            pe('pointerdown', 21, px - 20, py); await raf(); pe('pointerdown', 22, px + 20, py); await raf();
            for (let i = 1; i <= 20; i++) { const d = 20 + i * 2; pe('pointermove', 21, px - d, py); pe('pointermove', 22, px + d, py); await raf(); }
            pe('pointerup', 22, px + 60, py); pe('pointerup', 21, px - 60, py); });
          const dg = (window as any).__abaiLayerState || {};
          lines.push(`（移動／放大單張照片：新照片等原生 ${(dg.waitNew ?? 0) - (dg0.waitNew ?? 0)} 次、網頁自己畫 ${(dg.cubeNull ?? 0) - (dg0.cubeNull ?? 0)} 格、原生收下 ${(dg.punched ?? 0) - (dg0.punched ?? 0)} 格、單一畫面 ${(dg.solo ?? 0) - (dg0.solo ?? 0)} 次）`);
          /* 12/10 使用者回報：單張編輯完退出（取消選取）的瞬間整張閃黑 */
          await act('單張編輯完退出', 'pan', async () => { await tapAt(r.left + 4, r.top + 4); }); }
        await act('快速放大 1→2.5 倍', 'zoomIn', async () => { await pinch(40, 100); });
        /* 12/10：平移 60 點會移到拼圖外面（拼圖比畫面矮，外面本來就是深色底），被當成「黑的變多」。只平移 20 點，看平移中照片有沒有被裁 */
        await act('放大後平移', 'pan', async () => { await pinch(60, 60, 20); });
        await act('縮小回原尺寸以下', 'zoomOut', async () => { await pinch(120, 30); });
        /* 12/10 使用者回報：縮放放手時會彈一下。放手前最後一格倍率 vs 放手後 1 秒的倍率 */
        { const home = await liveBox();   // 剛縮回 1 倍
          pe('pointerdown', 21, cx - 40, cy); await raf(); pe('pointerdown', 22, cx + 40, cy); await raf();
          for (let i = 1; i <= 20; i++) { const d = 40 + i * 3; pe('pointermove', 21, cx - d, cy); pe('pointermove', 22, cx + d, cy); await raf(); }
          await raf(); await raf(); const b0 = await liveBox(); pe('pointerup', 22, cx + 100, cy); pe('pointerup', 21, cx - 100, cy);
          let dev = 0, n = 0; const t0 = performance.now();
          while (performance.now() - t0 < 1000) { await raf(); const v = await liveBox(); if (!v || !b0) continue; n++;
            dev = Math.max(dev, Math.abs(v[0] - b0[0]), Math.abs(v[1] - b0[1]), Math.abs(v[0] + v[2] - b0[0] - b0[2]), Math.abs(v[1] + v[3] - b0[1] - b0[3])); }
          const end = await liveBox(), web = +((window as any).__abaiViewT?.()?.k ?? k()), nk = home && end ? end[2] / home[2] : 0, good = n > 10 && dev <= 1.5 && Math.abs(nk - web) <= .02 * web;
          lines.push(`${good ? '✓' : '✗'} 放手不彈、不抖：放手前後原生畫面最多動 ${dev.toFixed(1)} 點（看了 ${n} 次，要 ≤1.5）、原生 ${nk.toFixed(2)} 倍、網頁 ${web.toFixed(2)} 倍（要一樣）`); if (!good) ok = false; }
        /* 12/10 使用者回報「無法縮放到想要的大小」：原生模式要能放大到 4 倍以上 */
        { const v0 = (window as any).__abaiViewT?.() || {};
          await pinch(20, 150); await sleep(800); const v1 = (window as any).__abaiViewT?.() || {}, kk = +(v1.k ?? 0);
          lines.push(`${kk >= 4 ? '✓' : '✗'} 能放大到想要的大小：用力放大後 ${kk.toFixed(2)} 倍（要 ≥4；開始 ${(+(v0.k ?? 0)).toFixed(2)}、單一畫面 ${v0.solo}→${v1.solo}、網頁上限 ${v0.cap}→${v1.cap}）`); if (kk < 4) ok = false;
          /* 12/10 使用者回報「從放很大縮小時畫面被裁切」：縮小途中（還沒放手）原生可畫範圍要蓋滿拼圖畫面框 */
          { pe('pointerdown', 21, cx - 150, cy); await raf(); pe('pointerdown', 22, cx + 150, cy); await raf();
            let worst = 0;
            for (let i = 1; i <= 20; i++) { const d = 150 - i * 4.5; pe('pointermove', 21, cx - d, cy); pe('pointermove', 22, cx + d, cy); await raf(); await raf();
              const v = (window as any).__abaiLayerView, sr = st.getBoundingClientRect();
              if (v) { const L = Math.max(sr.left, 0), T = Math.max(sr.top, 0), R = Math.min(sr.right, innerWidth), B = Math.min(sr.bottom, innerHeight);
                worst = Math.max(worst, v.l - L, v.t - T, R - v.r, B - v.b); } }
            pe('pointerup', 22, cx + 60, cy); pe('pointerup', 21, cx - 60, cy); await sleep(600);
            lines.push(`${worst > 2 ? '✗' : '✓'} 從很大縮小途中原生沒被裁：可畫範圍最多少了 ${worst.toFixed(1)} 點（要 ≤2）`); if (worst > 2) ok = false; }
          await pinch(150, 10); await sleep(800); }
        const vk = (window as any).__abaiViewK ?? null;
        lines.push(`（縮放後畫面倍率：CSS ${k().toFixed(2)}${vk !== null ? `、拼圖 ${(+vk).toFixed(2)}` : ''}）`);
        const dg = (window as any).__abaiLayerState; if (dg) lines.push(`（原生：單一畫面 ${dg.solo} 次、網頁自己畫 ${dg.cubeNull} 格、新照片等原生 ${dg.waitNew} 次）`);
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/7 精簡：「1 倍＋整體濾鏡」「放大＋全部照片＋整體濾鏡」跟下面「放大＋單張＋整體濾鏡」走同一條路，刪掉 */
    /* 12/5 使用者回報：放大後拖滑桿很卡、變糊、小幅位移。放大 3 倍後四種情況各拖一次 */
    { id: 'tuneEditCollageZoomAllFx', name: '流暢度：編輯裡的拼圖，放大後拖「全部照片」調節（整體特效柔光）', run: photoTune(pickInto('collage'), false, false, false, undefined, { zoom: 3, all: true, effect: '柔光' }) },
    /* 12/25 使用者回報：單張編輯時滑桿拖到 1 就是 100 的效果，回到 0 才正常（原生把算好的特效圖丟掉，一直沿用拖動前那張）。
       每個特效都量三件事：停在 1 不能像拉滿；從 0 慢慢往上拖，中途一格都不能跳到很強；從 100 往下拖，畫面要一路跟著變弱。單張、全部照片各一次 */
    { id: 'collageFxStrength', name: '拼圖特效強度：滑桿 1 就是 1，拖動中一路跟著變（單張、全部照片，每個特效）', limitSec: 900, run: async (): Promise<StepOut> => {
      const f = await photos(4); (window as any).__abaiQAFiles = () => f;
      const bad: string[] = [], slow: string[] = [], miss: string[] = [], seen: string[] = []; let n = 0, timed = 0;
      const api: any = await nativePlugin<any>('ABAIQA').catch(() => null), nat = await nativePlugin<{ timing(): Promise<{ gpu: number[]; cpu: number[] }> }>('NativeCollageLayer').catch(() => null);
      if (!api?.screenGrab) return { ok: false, detail: '沒有截圖接口' };
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      const put = (el: HTMLInputElement, v: number) => { set.call(el, String(v)); el.dispatchEvent(new Event('input', { bubbles: true })); };
      const press = (el: HTMLInputElement, on: boolean) => { if (!on) el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', { bubbles: true, pointerType: 'touch' })); };
      const stage = () => document.querySelector<HTMLElement>('[data-creative-stage]');
      let part = 1;   // 單張只看第一張那一格
      const shot = async (): Promise<Uint8Array> => { const r = stage()!.getBoundingClientRect(), k = part, o = await api.screenGrab({ real: realScreen(), key: 'fxs', x: r.left + 6, y: r.top + 6, w: r.width * k - 12, h: r.height * k - 12, pixels: true }), b = atob(o.px), a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
      const gap = (a: Uint8Array, b: Uint8Array) => { let t = 0, m = 0; for (let i = 0; i < Math.min(a.length, b.length); i += 4) { t += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]); m += 3; } return t / Math.max(1, m); };
      const stop = async (el: HTMLInputElement, v: number) => { press(el, true); put(el, v); await nextFrame(); press(el, false); await sleep(600); return shot(); };
      try {
        pickInto('collage')(f); await settle(); await sleep(1500);
        for (const scope of ['單張', '全部照片'] as const) {
          const tab = document.querySelector<HTMLElement>('[data-creative-tab="objedit"]'); if (tab) { click(tab); await sleep(900); }
          if (scope === '單張') { const r = stage()!.getBoundingClientRect(); await tapAt(r.left + r.width * .25, r.top + r.height * .25); await sleep(1200); }
          else { const r = stage()!.getBoundingClientRect(); await tapAt(r.left + r.width * .25, r.top + r.height * .25); await sleep(1200); }   // 再點一次同一張＝放掉，回到全部照片
          part = scope === '單張' ? .5 : 1;
          const fxTab = buttons().find(b => (b.textContent || '').trim().endsWith('特效')); if (!fxTab) { miss.push(`${scope}：特效分頁`); continue; } click(fxTab); await sleep(900);
          const ids = [...document.querySelectorAll<HTMLElement>('[data-fx-card]')].filter(visible).map(e => e.dataset.fxCard!).filter(x => x && !/none/i.test(x));
          const only = (window as any).__efOnly as string | undefined;
          for (const id of ids) {
            if (only && !new RegExp(only).test(`${scope} ${id}`)) continue;
            const card = [...document.querySelectorAll<HTMLElement>(`[data-fx-card="${CSS.escape(id)}"]`)].find(visible); if (!card) { miss.push(`${scope} ${id}`); continue; }
            card.scrollIntoView({ block: 'nearest', inline: 'center' }); click(card); await sleep(1000);
            const el = visibleSliders().find(x => !x.disabled && +x.min === 0 && +x.max === 100); if (!el) { miss.push(`${scope} ${id}`); continue; }
            const name = `${scope}「${(card.textContent || id).trim().slice(-8)}」`; crumb(`特效強度：${name}`);
            const full = await stop(el, 100), none = await stop(el, 0), one = await stop(el, 1), F = gap(full, none);
            if (F < 1) { seen.push(`${name} 拉滿只差 ${F.toFixed(1)}`); continue; }   // 這張測試照片上本來就看不太出來
            await stop(el, 0); await sleep(250);
            /* 往上：0 → 12，每格加 1；拖動中截三張 */
            const ups: Promise<Uint8Array>[] = []; press(el, true); for (let i = 1; i <= 12; i++) { put(el, i); await nextFrame(); if (i % 4 === 0) ups.push(shot()); } const up = await Promise.all(ups); press(el, false); await sleep(500);
            /* 往下：100 → 4，拖動中截四張，要一張比一張弱 */
            await stop(el, 100); try { await nat?.timing(); } catch { /* 電腦乾跑沒有 */ }
            const downs: Promise<Uint8Array>[] = []; press(el, true); const t0 = performance.now(); for (let i = 1; i <= 48; i++) { put(el, 100 - i * 2); await nextFrame(); if (i % 12 === 0) downs.push(shot()); } const took = performance.now() - t0;
            let draws = '', gpu = 0; try { const t = await nat?.timing(); if (t) { const g = t.gpu.slice().sort((a, b) => a - b); gpu = g[g.length >> 1] ?? 0; draws = `原生畫 ${t.cpu.length} 次／${Math.round(took)}ms、GPU 中位 ${gpu.toFixed(1)}ms`; } } catch { /* 同上 */ }
            const down = await Promise.all(downs); press(el, false); await sleep(400);
            const L = gap(one, none) / F, U = Math.max(...up.map(x => gap(x, none) / F)), D = down.map(x => gap(x, none) / F); n++;
            if (U >= .6) { const k = up.map(x => gap(x, none) / F), i = k.indexOf(U), mean = (a: Uint8Array) => { let t = 0; for (let q = 0; q < a.length; q += 4) t += a[q] + a[q + 1] + a[q + 2]; return t / Math.max(1, a.length / 4) / 3; };
              note(`特效強度 ${name} 往上拖跳了一下：第 ${(i + 1) * 4} 步，那一格平均亮度 ${mean(up[i]).toFixed(1)}（沒特效 ${mean(none).toFixed(1)}、拉滿 ${mean(full).toFixed(1)}），離拉滿 ${(gap(up[i], full) / F * 100).toFixed(0)}%，三格 ${k.map(v => Math.round(v * 100)).join('→')}%`); }
            const okL = L < .25, okU = U < .6, okD = D[3] < .7 && D[3] <= D[0] + .05;
            if (!(okL && okU && okD)) bad.push(`${name}：停在 1 是拉滿的 ${Math.round(L * 100)}%、往上拖到 12 途中最強 ${Math.round(U * 100)}%、往下拖途中 ${D.map(v => Math.round(v * 100)).join('→')}%`);
            if (gpu > 0) timed++;
            if (gpu > 16.7) slow.push(`${name} ${draws}`);
            note(`特效強度 ${name}：停在 1＝${Math.round(L * 100)}%、往上 ${Math.round(U * 100)}%、往下 ${D.map(v => Math.round(v * 100)).join('→')}%；${draws}`);
          }
          const none = [...document.querySelectorAll<HTMLElement>('[data-fx-card]')].filter(visible).find(e => /none/i.test(e.dataset.fxCard || '')); if (none) { click(none); await sleep(700); }
        }
        const ok = !bad.length && n >= 20;
        return { ok, detail: [`量了 ${n} 組`, `${bad.length ? '✗' : '✓'} 強度跟著滑桿：${bad.length ? bad.join('｜') : '全部對'}`, !timed ? '（沒有原生層，沒量顯示卡時間）' : slow.length ? `（顯示卡一格超過 16.7ms：${slow.join('、')}）` : `（顯示卡 ${timed} 組都在 16.7ms 以內）`, seen.length ? `（測試照片上看不太出來：${seen.join('、')}）` : '', miss.length ? `（沒有 0～100 強度滑桿：${miss.join('、')}）` : ''].filter(Boolean).join('；') };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}（已量 ${n} 組）` }; }
      finally { await backHome(); }
    } },
    { id: 'tuneEditCollageZoom', name: '流暢度：編輯裡的拼圖，放大後拖單張調節（整體濾鏡）', run: photoTune(pickInto('collage'), true, false, false, undefined, { zoom: 3 }) },
    { id: 'tuneEditCollageZoomFx', name: '流暢度：編輯裡的拼圖，放大後拖單張調節（整體特效柔光）', run: photoTune(pickInto('collage'), false, false, false, undefined, { zoom: 3, effect: '柔光' }) },
    { id: 'tuneEditCollageOwnFx', name: '流暢度：編輯裡的拼圖，照片套 VHS 後拖單張調節（只換色表、網頁不重畫）', run: photoTune(pickInto('collage'), false, false, false, undefined, { zoom: 1, ownFx: { fxVhs: 60 } }) },
    { id: 'tuneEditCollageZoomPlain', name: '流暢度：編輯裡的拼圖，放大後拖單張調節（沒有整體設定）', run: photoTune(pickInto('collage'), false, false, false, undefined, { zoom: 3 }) },
    /* 12/6 總計畫 P3 第一段：拼圖的原生照片層（預設關閉）。同一個畫面「網頁畫」vs「原生畫」截圖比對（一般大小、放大 3 倍各一次），
       再在原生層開著時做一次捏合的按著 vs 放手。門檻同按著 vs 放手（區塊最大 ≤8、平均 ≤1.5） */
    /* 12/7 第三步第一批：修圖預覽改原生（開關 abaiNativeEdit）。同一個畫面網頁畫 vs 原生畫：原圖、濾鏡、濾鏡＋曝光／對比／色溫、曲線類（對比＋飽和）。
       另外驗：開始拖滑桿時立刻換回網頁（按著 vs 放手）、原生上屏前網頁不會先藏起來（不會露出空白） */
    { id: 'nativeEditPreview', name: '修圖預覽原生：網頁畫 vs 原生畫（原圖／濾鏡／濾鏡＋調節／放大 3 倍）', run: async () => {
      const lines: string[] = []; let ok = true;
      const setFlag = (on: boolean) => { try { if (on) localStorage.setItem('abaiNativeEdit', '1'); else localStorage.setItem('abaiNativeEdit', '0'); } catch { /* 無痕 */ } window.dispatchEvent(new Event('abai-native-edit-flag')); };
      const state = () => (window as any).__abaiEditNativeState as { seq: number; drawn: number; shown: boolean; bakes: number; bakeMs: number; errors: number; lastError: string; live?: number; liveBakeMax?: number } | undefined;
      try {
        const f = await photos(1); (window as any).__abaiQAFiles = () => f;
        enterTool(TOOL_ENTRY.edit)(); await settle(); await sleep(2500);
        const view = () => (document.querySelector('[data-edit-tab]') ? (document.querySelector('canvas') as HTMLCanvasElement | null)?.parentElement : null) ?? document.body;
        const compare = async (label: string, retry = true): Promise<void> => {
          /* 12/21 第十輪：b4c1368e 實機「濾鏡＋曝光…」網頁那張整張全黑（切回網頁後 1.5 秒網頁還沒畫好，原生那張正常）。
             不一致時等 4 秒讓網頁畫好、整組重拍一次（兩次都不一致才算沒過；第一次的結果留著當參考） */
          if (retry) { const mark = lines.length, okBefore = ok; await compare(label, false);
            if (ok || !okBefore) return;
            const first = lines.splice(mark).map(x => x.replace(/^✗/, '△')); ok = okBefore; lines.push(`（${label} 第一次不一致，等網頁畫好重拍：${first.slice(0, 3).join(' / ').slice(0, 300)}）`);
            await sleep(4000); await compare(label, false); return; }
          setFlag(false); await sleep(1500);
          const key = `edit-${label}-${Date.now() % 100000}`, el = view();
          /* 12/21：連照片四周的預覽區一起比（原生接手時網頁底色變透明，以前會露出純黑、網頁是 #080808；照片圓角也要一樣） */
          const box = document.querySelector('[data-editor-preview-box]') as HTMLElement | null, bkey = `${key}-box`;
          const boxOk = !!box && await heldGrab(`${bkey}-held`, box, true);
          if (!await heldGrab(`${key}-held`, el, true)) { lines.push(`（${label}：截不到圖）`); return; }
          const s0 = state()?.seq ?? 0;
          setFlag(true);
          let w = 0; for (; w < 100; w++) { const st = state(); if (st && st.shown && st.seq > s0 && st.drawn >= st.seq) break; await sleep(100); }
          const st = state();
          if (w >= 100) { ok = false; lines.push(`✗ ${label}：等了 10 秒原生沒接手（${JSON.stringify(st)}）`); return; }
          await sleep(400);
          if (!await heldGrab(`${key}-settled`, el, true)) { lines.push(`（${label}：截不到圖）`); return; }
          if (!await heldDiff(`${label}：網頁 vs 原生`, key, lines, true)) ok = false;
          if (boxOk && box && await heldGrab(`${bkey}-settled`, box, true)) { if (!await heldDiff(`${label}：網頁 vs 原生（含照片四周底色、圓角）`, bkey, lines, true)) ok = false; }
          lines.push(`（烤色表 ${st?.bakeMs}ms）`);
          note(`修圖原生預覽 ${lines.slice(-2).join('；')}`);
        };
        await compare('原圖');
        click(await waitFor(() => document.querySelector('[data-edit-tab="filter"]') as HTMLElement | null, 8000, '濾鏡分頁')); await sleep(900);
        const card = await waitFor(() => Array.from(document.querySelectorAll<HTMLButtonElement>('[data-filter-card]')).find(b => /^F3$/.test(b.textContent?.trim() || '')), 8000, '濾鏡 F3');
        card.scrollIntoView({ block: 'nearest', inline: 'center' }); await sleep(400); click(card); await sleep(2500);
        await compare('濾鏡 F3');
        await qaOpenExposure(); await qaSetRange(35); await sleep(800);
        for (const [name, v] of [['對比', 30], ['色溫', -25], ['飽和', 20]] as const) {
          const b = findButton(new RegExp(name)); if (!b) { lines.push(`（找不到「${name}」）`); continue; }
          click(b); await sleep(700); await qaSetRange(v); await sleep(500);
        }
        await compare('濾鏡＋曝光、對比、色溫、飽和');
        /* 放大 3 倍、移開中心：原生只畫看得到的那一塊、用更清楚的那一張 */
        if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('放大 3 倍＋濾鏡＋調節'); (window as any).__abaiEditZoomTo(1); await sleep(1200); }
        else lines.push('（找不到放大的測試接口）');
        /* 12/21 第六輪：銳化、陰影／亮部也原生畫（跟原生存檔同一支 ABAIImageCore.sharpen／localTone；色表裡不再算陰影亮部）。
           網頁 vs 原生要一樣：銳化（細節）、陰影亮部（局部增益）、兩個一起＋放大 3 倍（同一個像素格子才看得出差）、改數值時原生不讓回網頁 */
        const setP = (window as any).__abaiQaSetParam as ((k: string, v: number) => boolean) | undefined;
        if (setP) {
          setP('sharpen', 60); await sleep(2500);
          await compare('銳化 60');
          setP('sharpen', 0); setP('shadows', 60); setP('highlights', -40); await sleep(2500);
          await compare('陰影 +60／亮部 −40');
          setP('sharpen', 45); await sleep(2500);
          await compare('陰影亮部＋銳化 45');
          if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('陰影亮部＋銳化＋放大 3 倍'); (window as any).__abaiEditZoomTo(1); await sleep(1200); }
          /* 改陰影數值：原生一直在畫面上（只換增益表，底圖不重傳） */
          { let stayed = !!state()?.shown; for (const v of [40, 20, 70]) { setP('shadows', v); await sleep(300); if (!state()?.shown) stayed = false; } await sleep(1500);
            lines.push(`${stayed ? '✓' : '✗'} 改陰影數值時原生不讓回網頁`); if (!stayed) ok = false; await compare('陰影改成 +70 之後'); }
          setP('sharpen', 0); setP('shadows', 0); setP('highlights', 0); await sleep(2000);
        } else lines.push('（找不到設定調整值的測試接口）');
        /* 12/21 第五輪：縮放、平移中原生照樣在畫（不換回網頁），每格跟著換位置；停下來後原生跟網頁畫的一樣。
           用動畫縮放（每格都觸發縮放元件的 onTransformed，跟手指縮放一樣一格一格動） */
        if ((window as any).__abaiEditZoomAnim) {
          const anim = async (label: string, k: number, ms: number, dx: number, dy: number) => {
            for (let w = 0; w < 40 && !state()?.shown; w++) await sleep(100);
            /* 12/21 第十輪：b4c1368e 實機第一組每 100ms 一格 50ms、來回 54ms（原生只花 4.5ms）→ 網頁主執行緒在忙（剛改完銳化、陰影，網頁還在背景重算）。
               先等網頁連續 10 格都 < 25ms（最多 6 秒）再開始，等了多久另外記下（改完參數後網頁忙多久，供下一步查） */
            { const tw = performance.now(); let calm = 0, tp = tw;
              while (calm < 10 && performance.now() - tw < 6000) { await new Promise(r => requestAnimationFrame(r)); const tn = performance.now(); calm = tn - tp < 25 ? calm + 1 : 0; tp = tn; }
              lines.push(`（${label} 開始前網頁忙了 ${Math.round(performance.now() - tw)}ms${calm < 10 ? '，6 秒還沒閒下來' : ''}）`); }
            const g0 = (state() as any)?.geomSends ?? 0, c0 = (state() as any)?.cubeSends ?? 0, l0 = (state() as any)?.lightSends ?? 0, n0 = (state() as any)?.needCube ?? 0;
            let frames = 0, hidden = 0, changed = 0, prevR = '', gapMax = 0, gapAt = 0, tPrev = performance.now();
            const slow: string[] = [];
            { const d0 = state() as any; if (d0) { d0.prepMax = 0; d0.rtMax = 0; d0.nDrawMax = 0; d0.nWaitMax = 0; d0.nSkips = 0; d0.nDraws = 0; d0.cacheBuilds = 0; d0.cacheHits = 0; } }
            const r0 = (window as any).__abaiEditRenders ?? 0;
            (window as any).__abaiEditZoomAnim(k, ms, dx, dy);
            const t0 = performance.now();
            while (performance.now() - t0 < ms + 300) { await new Promise(r => requestAnimationFrame(r)); const tn = performance.now(); if (tn - tPrev > gapMax) { gapMax = tn - tPrev; gapAt = tn - t0; } if (tn - tPrev > 25 && slow.length < 8) slow.push(`${Math.round(tn - t0)}ms 那格 ${Math.round(tn - tPrev)}`); tPrev = tn; frames++;
              if (!state()?.shown) hidden++;
              const r = view().getBoundingClientRect(), rk = `${r.left.toFixed(1)},${r.top.toFixed(1)},${r.width.toFixed(1)},${r.height.toFixed(1)}`; if (prevR && rk !== prevR) changed++; prevR = rk; }
            const sends = ((state() as any)?.geomSends ?? 0) - g0;
            let w = 0; for (; w < 30; w++) { const s2 = state(); if (s2 && s2.drawn >= s2.seq) break; await sleep(100); }
            /* 12/21 第七輪：c0b5e986 實機只跟了一半（19 格跟 10 次：排到下一格才送）、最長一格 63ms（每格都帶 190KB 色表過橋）。
               改成當格送、只送位置 → 要跟到八成、最長一格 ≤ 50ms（三格內）、縮放中送的都是不帶色表的輕量版、不能一直被要求補色表 */
            const renders = ((window as any).__abaiEditRenders ?? 0) - r0;
            const dd = state() as any;
            /* 12/21 第九輪：每格花在哪 —— 下一輪若還有慢格，看是網頁準備、過橋來回、原生準備、還是原生等畫布 */
            lines.push(`（${label} 每格分段：網頁送出前準備最多 ${(dd?.prepMax ?? 0).toFixed(1)}ms、送到原生再回來最多 ${(dd?.rtMax ?? 0).toFixed(1)}ms、原生每格準備最多 ${(dd?.nDrawMax ?? 0).toFixed(1)}ms、原生拿畫布等最多 ${(dd?.nWaitMax ?? 0).toFixed(1)}ms、原生畫了 ${dd?.nDraws ?? 0} 格／前面還在畫先跳過 ${dd?.nSkips ?? 0} 次；顏色快取：用了 ${dd?.cacheHits ?? 0} 格、建了 ${dd?.cacheBuilds ?? 0} 次、佔 ${(dd?.cacheMB ?? 0).toFixed(1)}MB；超過 25ms 的格：${slow.join('、') || '沒有'}；平均一格 ${frames ? Math.round((performance.now() - t0) / frames) : 0}ms）`);
            const cubes = ((state() as any)?.cubeSends ?? 0) - c0, lights = ((state() as any)?.lightSends ?? 0) - l0, needs = ((state() as any)?.needCube ?? 0) - n0;
            const why: string[] = [];
            if (hidden > 0) why.push('中途換回網頁');
            if (changed >= 4 && sends < changed * 0.8) why.push('原生沒跟上每一格');
            if (gapMax > 50) why.push(`有一格 ${Math.round(gapMax)}ms（卡一下，在動畫開始後 ${Math.round(gapAt)}ms${gapAt > ms ? '，動畫已結束' : ''}）`);
            /* 12/21 第七輪：14db729d 每次縮放動畫都有一格 65ms —— 縮放第一格設 editGesture 讓整個編輯器重畫。拿掉後縮放中應該 0 次 */
            if (renders > 0) why.push(`縮放中整個編輯器重畫了 ${renders} 次`);
            if (changed >= 4 && lights < Math.max(1, sends - 1)) why.push(`位置更新還在帶色表（輕量 ${lights}／帶色表 ${cubes}）`);
            if (needs > 2) why.push(`原生一直要求補色表 ${needs} 次`);
            /* 12/21 第十輪：縮放、平移中顏色沒變 → 原生大部分格子要直接用顏色快取（只取樣），不再每格重算整條修圖；建快取最多幾次 */
            { const nd = dd?.nDraws ?? 0, hit = dd?.cacheHits ?? 0, built = dd?.cacheBuilds ?? 0;
              if (nd >= 4 && hit < nd * 0.5) why.push(`原生顏色快取只用了 ${hit}／${nd} 格`);
              if (built > 2) why.push(`顏色沒變卻重建快取 ${built} 次`);
              if ((dd?.cacheMB ?? 0) > 48) why.push(`顏色快取佔 ${(dd?.cacheMB ?? 0).toFixed(0)}MB（上限 48）`); }
            const bad = why.length > 0;
            if (bad) ok = false;
            lines.push(`${bad ? '✗' : '✓'} ${label}：縮放中原生一直在畫（${frames} 格裡換回網頁 ${hidden} 格）、位置變了 ${changed} 格、原生跟著換位置 ${sends} 次（要 ≥ 八成）、最長一格 ${Math.round(gapMax)}ms（要 ≤ 50）、只送位置 ${lights} 次／帶色表 ${cubes} 次／補色表 ${needs} 次、編輯器重畫 ${renders} 次、最慢那格在開始後 ${Math.round(gapAt)}ms${bad ? '：' + why.join('、') : ''}`);
            await sleep(500);
          };
          /* 12/21 第十一輪：084c6054 實機修圖器閒著也每 100ms 卡一格（6 秒都沒閒下來）。分三段各 2 秒量慢格數，找來源：
             ① 照常 ② 暫停測試自己的記憶體回報（每 0.25 秒掃全部畫布、貼圖） ③ 再關掉原生預覽（網頁自己畫） */
          { const g = window as any;
            const measure = async () => { const t0 = performance.now(); let tp = t0, n = 0, slow = 0, worst = 0; const s0 = (state() as any)?.live ?? 0, d0 = (state() as any)?.nDraws ?? 0;
              while (performance.now() - t0 < 2000) { await new Promise(r => requestAnimationFrame(r)); const tn = performance.now(), dt = tn - tp; tp = tn; n++; if (dt > 25) slow++; worst = Math.max(worst, dt); }
              return `${n} 格、慢格 ${slow}、最慢 ${Math.round(worst)}ms、送原生 ${((state() as any)?.live ?? 0) - s0} 次`; };
            /* 12/21 第十三輪：fd98ec0f 實機三段都一樣每 100ms 卡一格 → 來源是測試工具的白屏監看（每 0.1 秒在主執行緒截整個畫面，約 40ms），
               使用者平常不會有。量流暢度時一律暫停它（跟其他流暢度測試一樣），這裡留一段對照證明 */
            const wp = async (on: boolean) => { try { await (await nativePlugin<{ whitePause(o: { on: boolean }): Promise<void> }>('ABAIQA'))?.whitePause({ on }); } catch { /* 舊版沒有 */ } };
            const a1 = await measure();
            await wp(true); g.__abaiQuietBeat = true; const a2 = await measure();
            lines.push(`（閒著卡頓來源對照：照常（測試白屏監看開著）${a1}／暫停測試白屏監看與記憶體回報 ${a2}）`);
            { const m = /慢格 (\d+)/.exec(a2); if (m && +m[1] > 2) { ok = false; lines.push(`✗ 暫停測試工具後修圖畫面閒著仍有 ${m[1]} 格慢格（要 ≤ 2）`); } }
            g.__wpResume = () => { void wp(false); };   // 縮放動畫量完再恢復
          }
          await anim('動畫放大到 2.2 倍並平移', 2.2, 450, -30, 20);
          await compare('縮放動畫停下後（2.2 倍）');
          await anim('動畫平移', 2.2, 300, 60, -40);
          /* 12/21 第十輪：放大中改顏色 → 顏色快取一定要丟掉重建（不然畫面停在舊顏色）。改完比對、再平移（用新的快取）再比對 */
          if (setP) {
            setP('shadows', 55); setP('sharpen', 35); await sleep(2500);
            await compare('放大 2.2 倍中改陰影＋銳化（快取要換新）');
            await anim('改顏色後再平移', 2.2, 300, -50, 30);
            await compare('改顏色後平移停下（用新的快取）');
            setP('shadows', 0); setP('sharpen', 0); await sleep(2000);
            await compare('放大中顏色改回原樣');
          }
          await anim('動畫縮回 1 倍', 1, 400, 0, 0);
          (window as any).__abaiEditZoomTo?.(1); await sleep(800);
          (window as any).__abaiQuietBeat = false; (window as any).__wpResume?.(); (window as any).__wpResume = null;
        } else lines.push('（找不到動畫縮放的測試接口）');
        /* 12/21 第五輪：裁切過的照片（只有裁切）也原生：原生從原圖裁同一塊、清楚度照網頁工作圖換算。網頁 vs 原生要一樣（一般、放大 3 倍） */
        if ((window as any).__abaiQaSetGeo) {
          (window as any).__abaiQaSetGeo({ aspect: 'free', crop: { x: 0.18, y: 0.12, w: 0.6, h: 0.7 } }); await sleep(2500);
          await compare('裁切（中間偏右下 60%×70%）');
          if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('裁切＋放大 3 倍'); (window as any).__abaiEditZoomTo(1); await sleep(1000); }
          /* 裁得很小（8%×8%）：網頁工作圖是從 2400 長邊的整張裁出來的，原生照同樣清楚度解（不會超過上限），兩邊要一樣 */
          (window as any).__abaiQaSetGeo({ aspect: 'free', crop: { x: 0.4, y: 0.4, w: 0.08, h: 0.08 } }); await sleep(2500);
          await compare('裁得很小（8%×8%）');
          (window as any).__abaiQaSetGeo({ aspect: 'orig', crop: { x: 0, y: 0, w: 1, h: 1 } }); await sleep(2500);
          lines.push(state()?.shown ? '✓ 裁切還原後原生接回' : '✗ 裁切還原後原生沒有接回');
          /* 12/21 第七輪：解碼大小要「剛好等於」網頁工作圖（以前裁切過解到 2400，還原後網頁回到 1800、原生還停在 2400 → 放大 3 倍看得出差） */
          { const sd = state() as any, want = Math.min(6144, Math.max(256, sd?.maxSide ?? 0)), good = !!sd?.maxSide && sd.nativeSide === want;
            if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} 裁切還原後原生解碼大小跟網頁工作圖一樣（原生 ${sd?.nativeSide ?? '-'}／網頁 ${sd?.maxSide ?? '-'}）`); }
          /* 12/21 第五輪：90 度轉向、翻轉也原生（原生先翻再轉、跟網頁同順序）。方向錯一點就會整張不一樣，比對會抓到 */
          const G0 = { quarter: 0, flipH: false, flipV: false, aspect: 'orig', crop: { x: 0, y: 0, w: 1, h: 1 } };
          (window as any).__abaiQaSetGeo({ ...G0, quarter: 1 }); await sleep(2500);
          await compare('順時針轉 90 度');
          (window as any).__abaiQaSetGeo({ ...G0, flipH: true }); await sleep(2500);
          await compare('左右翻轉');
          (window as any).__abaiQaSetGeo({ ...G0, quarter: 3, flipV: true, aspect: 'free', crop: { x: 0.1, y: 0.2, w: 0.7, h: 0.6 } }); await sleep(2500);
          await compare('轉 270 度＋上下翻轉＋裁切');
          if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('轉 270 度＋上下翻轉＋裁切＋放大 3 倍'); (window as any).__abaiEditZoomTo(1); await sleep(1000); }
          (window as any).__abaiQaSetGeo({ ...G0, quarter: 2 }); await sleep(2500);
          await compare('轉 180 度');
          /* 12/21 第五輪：拉正角度、構圖縮放平移也原生（整個構圖一個仿射矩陣，跟網頁同一份 geoAffine） */
          (window as any).__abaiQaSetGeo({ ...G0, angle: 7.5 }); await sleep(2500);
          await compare('拉正 7.5 度');
          (window as any).__abaiQaSetGeo({ ...G0, quarter: 1, flipH: true, angle: -12, aspect: 'free', crop: { x: 0.15, y: 0.1, w: 0.6, h: 0.75 } }); await sleep(2500);
          await compare('轉 90 度＋翻轉＋拉正 -12 度＋裁切');
          if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('轉 90 度＋翻轉＋拉正＋裁切＋放大 3 倍'); (window as any).__abaiEditZoomTo(1); await sleep(1000); }
          (window as any).__abaiQaSetGeo({ ...G0, zoom: 1.6, offset: { x: 0.08, y: -0.05 } }); await sleep(2500);
          await compare('構圖放大 1.6 倍＋平移');
          /* 梯形（透視）：原生用同一份 geoHomography 投影矩陣做透視轉換 */
          (window as any).__abaiQaSetGeo({ ...G0, zoom: 1, offset: { x: 0, y: 0 }, keyV: 25 }); await sleep(3000);
          await compare('垂直梯形 25');
          (window as any).__abaiQaSetGeo({ ...G0, quarter: 1, angle: 5, keyV: -15, keyH: 20, aspect: 'free', crop: { x: 0.1, y: 0.15, w: 0.75, h: 0.65 } }); await sleep(3000);
          await compare('轉 90＋拉正 5 度＋雙向梯形＋裁切');
          if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('轉 90＋拉正＋雙向梯形＋裁切＋放大 3 倍'); (window as any).__abaiEditZoomTo(1); await sleep(1000); }
          (window as any).__abaiQaSetGeo({ ...G0, angle: 0, zoom: 1, offset: { x: 0, y: 0 }, keyV: 0, keyH: 0 }); await sleep(2500);
          lines.push(state()?.shown ? '✓ 構圖全部還原後原生接回' : '✗ 構圖全部還原後原生沒有接回');
          { const sd = state() as any, want = Math.min(6144, Math.max(256, sd?.maxSide ?? 0)), good = !!sd?.maxSide && sd.nativeSide === want;
            if (!good) ok = false; lines.push(`${good ? '✓' : '✗'} 構圖還原後原生解碼大小跟網頁工作圖一樣（原生 ${sd?.nativeSide ?? '-'}／網頁 ${sd?.maxSide ?? '-'}）`); }
        } else lines.push('（找不到設定構圖的測試接口）');
        /* 拖滑桿：拖動中（按著）跟放手停一下（放手）都是原生畫：兩張要一樣 */
        const st0 = state();
        const sl = qaRange(); if (sl) {
          const key = `edit-drag-${Date.now() % 100000}`, el = view();
          const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
          /* 12/21 第二階段：拖滑桿中原生不再讓回網頁，每格換色表 → 按著（原生）跟放手（原生）同一個畫法。
             分 5 步拖（每步 40ms），檢查拖動中原生一直在畫面上、真的送了新顏色 */
          for (let w = 0; w < 40 && !state()?.shown; w++) await sleep(100);   // 先等原生接手（放大回 1 倍後要重送一次）
          const live0 = state()?.live ?? 0, async0 = (state() as any)?.asyncBakes ?? 0; let stayed = !!state()?.shown;
          /* 12/21 第三輪：拖動中每格多久（色表改背景執行緒烤，主執行緒不該被一顆 4～34ms 的色表卡住；先只記錄） */
          let gapMax = 0, gapOn = true, gapT = performance.now();
          const gapTick = (t: number) => { if (!gapOn) return; gapMax = Math.max(gapMax, t - gapT); gapT = t; requestAnimationFrame(gapTick); }; requestAnimationFrame(t => { gapT = t; requestAnimationFrame(gapTick); });
          sl.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
          for (let i = 1; i <= 5; i++) { set.call(sl, String(Number(sl.value) + 2)); sl.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40); if (!state()?.shown) stayed = false; }
          await sleep(300); if (!state()?.shown) stayed = false;
          const liveN = (state()?.live ?? 0) - live0, asyncN = ((state() as any)?.asyncBakes ?? 0) - async0; gapOn = false;
          await heldGrab(`${key}-held`, el, true);
          sl.dispatchEvent(new Event('change', { bubbles: true })); sl.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
          let w = 0; for (; w < 80; w++) { const st = state(); if (st && st.shown && st.seq > (st0?.seq ?? 0) && st.drawn >= st.seq) break; await sleep(100); }
          await sleep(400); await heldGrab(`${key}-settled`, el, true);
          if (!stayed || liveN < 1) { ok = false; lines.push(`✗ 拖滑桿中原生沒有一直畫：中途${stayed ? '沒' : '有'}換回網頁、拖動中送了 ${liveN} 版新顏色`); }
          else lines.push(`✓ 拖滑桿中原生一直畫：拖動中送了 ${liveN} 版新顏色（背景執行緒烤 ${asyncN} 顆）、烤色表最慢 ${(state() as any)?.liveBakeMax ?? '-'}ms`);
          lines.push(`（拖動中畫面最長一格 ${Math.round(gapMax)}ms）`);
          if (!await heldDiff('拖滑桿：網頁（按著）vs 原生（放手）', key, lines, true)) ok = false;
        }
        /* 12/21：切到「特效」分頁（沒開特效＝照片還是純顏色）原生照樣在畫、不換回網頁；點「柔光」讓回網頁畫特效；按「原始」關掉後原生再接手 */
        { const et = document.querySelector('button[data-edit-tab="effects"]') as HTMLElement | null;
          if (!et) lines.push('（找不到特效分頁）');
          else { for (let w = 0; w < 40 && !state()?.shown; w++) await sleep(100);
            const key = `edit-fxtab-${Date.now() % 100000}`, el = view(); await heldGrab(`${key}-held`, el, true);
            let stayed = !!state()?.shown; click(et);
            for (let i = 0; i < 12; i++) { await sleep(100); if (!state()?.shown) stayed = false; }
            await heldGrab(`${key}-settled`, el, true);
            if (!stayed) { ok = false; lines.push('✗ 切到特效分頁：原生換回網頁畫了（照片沒開特效，應該照樣原生）'); }
            else { lines.push('✓ 切到特效分頁：原生照樣在畫'); if (!await heldDiff('切分頁前 vs 切到特效分頁後', key, lines, true)) ok = false; }
            const soft = buttons().find(b => /柔光/.test(b.textContent || '') && visible(b));
            if (soft) { click(soft); let gone = false; for (let i = 0; i < 30 && !gone; i++) { await sleep(100); gone = !state()?.shown; }
              if (!gone) { ok = false; lines.push('✗ 點了柔光：原生沒讓回網頁（柔光不是純顏色，原生畫不出來）'); } else lines.push('✓ 點了柔光：讓回網頁畫特效');
              const none = buttons().find(b => (/^原始$/.test((b.textContent || '').trim()) || !!b.dataset.resetLook) && visible(b));
              if (none) { click(none); let back = false; for (let i = 0; i < 60 && !back; i++) { await sleep(100); const s2 = state(); back = !!s2?.shown && s2.drawn >= s2.seq; }
                if (!back) { ok = false; lines.push('✗ 按「原始」關掉特效後原生沒再接手'); } else lines.push('✓ 按「原始」後原生再接手'); }
              else lines.push('（找不到「原始」）'); }
            else lines.push('（找不到柔光）'); } }
        /* 12/22：iPhone 相機拍的是 HEIC、直式照片在畫面上常落在半個點的位置（例如 88.5 點）—— 上面用的橫式 JPEG 兩樣都碰不到。
           換一張細紋理的直式 HEIC 再比一次：解碼縮小的方法、放的位置都要跟網頁一樣（以前 HEIC 縮圖差很多、直式差 1.5 個像素） */
        await backHome(); await sleep(800);
        const portrait = await makeSized(3024, 4032, 1, false, { heic: true, detail: true });
        if (!/heic/.test(portrait.type)) lines.push('（這個版本的測試照片做不出 HEIC，略過直式 HEIC）');
        else {
          (window as any).__abaiQAFiles = () => [portrait];
          enterTool(TOOL_ENTRY.edit)(); await settle(); await sleep(2500);
          await compare('直式 HEIC 細紋理');
          if ((window as any).__abaiEditZoomTo?.(3)) { await sleep(1500); await compare('直式 HEIC 放大 3 倍'); (window as any).__abaiEditZoomTo(1); await sleep(1200); await compare('直式 HEIC 縮回 1 倍'); }
        }
        const st = state(); if (st?.errors) { ok = false; lines.push(`✗ 原生錯誤 ${st.errors} 次：${st.lastError}`); }
        return { ok, detail: lines.join('；') };
      } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { natRestore(); await backHome(); }
    } },
    { id: 'nativeCollageLayer', name: '原生照片層：編輯裡的拼圖＋創意拼圖，網頁畫 vs 原生畫（一般／放大 3 倍／單張濾鏡調節／整體濾鏡）', run: async () => {
      const lines: string[] = []; let ok = true;
      const f = await photos(5); (window as any).__abaiQAFiles = () => f;
      const setFlag = (on: boolean) => { try { if (on) localStorage.setItem('abaiNativeCollage', '1'); else localStorage.setItem('abaiNativeCollage', '0'); } catch { /* 無痕 */ } };
      const repaint = () => (window as any).__abaiCollageRepaint?.();
      try {
        setFlag(false);
        pickInto('collage')(f); await settle(); await sleep(1500);
        const st = document.querySelector('[data-creative-stage]') as HTMLElement | null; if (!st) return { ok: false, detail: '找不到畫面' };
        if (heldApi === undefined) heldApi = await nativePlugin<HeldApi>('ABAIQA').catch(() => null);
        let stage: HTMLElement = st;
        const compare = async (label: string, infoOnly = false) => {
          const st = stage;
          /* 12/8 深夜：實機放大 3 倍時，網頁那條畫法（當對照用）本身就會讓網頁程序記憶體超過上限被關（實機兩次都死在「構圖」那組的網頁對照），
             這條是原生出事時的備用路線，正解是原生涵蓋全部情況、不是讓網頁放大更省。
             實機放大的組改成只驗原生自己：等到原生畫完最新一版、有接手格子；網頁 vs 原生逐點比對在模擬器（CI）做 */
          if (!run.includes('heldci') && /放大/.test(label)) {
            setFlag(true); repaint(); await sleep(2500);
            let waited = 0; for (; waited < 150; waited++) { const ls = (window as any).__abaiLayerState; if (ls && ls.ready && ls.drawn >= ls.gen) break; await sleep(100); }
            const ls = (window as any).__abaiLayerState, good = waited < 150 && (ls?.punched ?? 0) > 0;
            if (!good && !infoOnly) ok = false;
            lines.push(`${good ? '✓' : '✗'} 實機原生（${label}）：${waited < 150 ? `${(waited / 10).toFixed(1)} 秒畫好` : '15 秒內沒畫好'}、原生接手 ${ls?.punched ?? 0} 格、新照片先由網頁頂著 ${ls?.waitNew ?? '-'} 次（12/8：原生畫好才挖空，挖空 0 格＝等不到放行，判失敗）（網頁對照在模擬器比）`);
            note(`原生照片層 ${lines[lines.length - 1]}`);
            return;
          }
          setFlag(false); repaint(); await sleep(900);
          /* 12/7 CI：整體柔光／光暈時模擬器的網頁要好幾秒才畫完，0.9 秒截到半成品（九宮格卡在 126 左右），參考圖本身就錯。特效類多等，並等畫面連續兩次一樣 */
          if (/柔光|光暈/.test(label)) { await sleep(4000); repaint(); await sleep(3000); }
          const key = `layer-${label}-${Date.now() % 100000}`;
          if (!await heldGrab(`${key}-held`, st, true)) { lines.push(`（${label}：截不到圖）`); return; }
          const webState = (window as any).__abaiWinOverlayKind?.() ?? '?';
          /* 網頁那張自己先驗：放大＋整體濾鏡時蓋著的那層要跟底下畫面構圖一樣（12/6：被背景分塊預備覆寫成第一張照片，比對的參考圖本身就錯） */
          const ov = (window as any).__abaiOverlayVsMain?.() as number | undefined;
          if (typeof ov === 'number' && ov >= 25) { ok = false; lines.push(`✗ ${label}：網頁蓋著的整體那層跟底下畫面對不上（平均差 ${ov}）`); }
          setFlag(true); repaint(); await sleep(2500); repaint(); await sleep(600);
          /* 等原生真的畫完網頁送的最新那一版才截圖（模擬器上原生慢的時候會截到上一版：12/6 CI「送了第 2 版、原生才畫到第 0 版」） */
          /* 最多等 15 秒（12/7 CI：前一項剛存完 4800 萬像素的檔，模擬器忙，5 秒內原生還沒畫出照片，截到只有底色） */
          let waited = 0;
          for (; waited < 150; waited++) { const ls = (window as any).__abaiLayerState; if (ls && ls.ready && ls.drawn >= ls.gen) break; await sleep(100); }
          if (waited >= 150) lines.push(`（${label}：等了 15 秒原生還沒畫好）`);
          await sleep(600);
          if (!await heldGrab(`${key}-settled`, st, true)) { lines.push(`（${label}：截不到圖）`); return; }
          const n0 = lines.length;
          /* 12/7 CI：剛進工具的第一組（一般大小）原生已回報畫好、截圖卻還是全空（模擬器剛存完大檔很忙，畫面晚好幾格才上屏）。
             沒過就等 3 秒、再等原生畫好、重截一次；兩次都沒過才算。紀錄會寫「重截過」 */
          let retried = false; const first: string[] = [];
          /* 12/14 實機：整體柔光（實機）光暈本身已完全對上（九宮格平均色一致、平均差 1.1），剩下的只有小方塊／格線硬邊的取樣細線（區塊 8.2）——
             跟修圖預覽同一類（截圖是螢幕縮小約 3 倍）。實機整體特效兩組比對前先輕微模糊 */
          const soft = /（實機）/.test(label);
          const firstOk = await heldDiff(`${label}：網頁 vs 原生`, key, first, soft);
          if (!firstOk) {
            /* 比對完截圖就被收掉了：網頁那張、原生那張都要重截 */
            retried = true; setFlag(false); repaint(); await sleep(/柔光|光暈/.test(label) ? 7000 : 2000);
            await heldGrab(`${key}-held`, st, true);
            setFlag(true); repaint(); await sleep(3000);
            for (let w = 0; w < 100; w++) { const ls = (window as any).__abaiLayerState; if (ls && ls.ready && ls.drawn >= ls.gen) break; await sleep(100); }
            await sleep(1000); await heldGrab(`${key}-settled`, st, true);
          }
          if (retried) lines.push(`（${label}：第一次截圖沒過，重截過）`);
          if (!retried) lines.push(...first);
          if (retried ? !await heldDiff(`${label}：網頁 vs 原生`, key, lines, soft) : !firstOk) { if (infoOnly) lines.push(`（${label}：只記錄不判定 —— 這個情況模擬器網頁參考圖本身不對）`); else ok = false; lines.push(`底色：${(window as any).__abaiLayerBacks ?? '（沒記到）'}；狀態：${JSON.stringify((window as any).__abaiLayerState ?? null)}；網頁那張的整體層：${webState}`); }
          /* 每比完一組就先寫進紀錄：後面那組萬一網頁程序被關，前面的結果還在（12/6 實機整項閃退、一組結果都沒留下） */
          /* 12/8 金字塔：畫進 GPU 貼圖再包回來的方向是實測的，記下結果（方向錯會整片對不上） */
          if (n0 === 0) { try { const t = await nativePlugin<{ timing(): Promise<any> }>('NativeCollageLayer').then(a => a.timing()); if (t?.levelFlip) lines.push(`（原生金字塔方向：${t.levelFlip}；用現成 ${t.levelHits ?? '-'}、退回 Lanczos ${t.levelMiss ?? '-'}）`); } catch { /* 舊版沒有 */ } }
          note(`原生照片層 ${lines.slice(n0).join('；')}`);
        };
        await compare('一般大小');
        /* 12/14：整體柔光／光暈交給原生（abaiNativeCollageSpatial，預設關）以前只在模擬器比網頁 vs 原生，模擬器 CI 停了之後沒人比。
           實機一般大小網頁不會被收掉 → 在這裡比，兩組都過才把開關預設打開 */
        { const setFx0 = (window as any).__abaiCollageSetPhotoFx;
          if (typeof setFx0 === 'function' && !run.includes('heldci')) {
            try { localStorage.setItem('abaiNativeCollageSpatial', '1'); } catch { /* 無痕 */ }
            await setFx0(null, false, { soft: 60, softThreshold: 80, softRadius: 100 }); await sleep(3000);
            await compare('一般大小＋整體柔光（實機）');
            await setFx0(null, false, { fringeIntensity: 60, fringeSize: 10, fringeFeather: 100 }); await sleep(3000);
            await compare('一般大小＋整體光暈（實機）');
            await setFx0(null, false, null); await sleep(2500);
          } }
        /* 放大 3 倍（原生層開著時捏合：順便比按著 vs 放手） */
        /* 12/21 第七輪：14db729d 實機在光暈比完、捏合到 3 倍時網頁程序被 iOS 收掉（前兩輪同一段都過）。先記一筆，萬一再發生知道是捏合那步 */
        note('原生照片層：清掉整體特效，開始捏合到 3 倍');
        const cv = st.querySelector('canvas') as HTMLCanvasElement | null; if (!cv) return { ok: false, detail: '找不到畫布' };
        const r = st.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, d0 = 30;
        const pe = (type: string, id: number, px: number) => ((st.querySelector('canvas') as HTMLCanvasElement | null) ?? cv).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: y, pointerType: 'touch', pointerId: id, isPrimary: id === 21 }));
        const raf = () => new Promise<number>(res => requestAnimationFrame(res));
        pe('pointerdown', 21, x - d0); await raf(); pe('pointerdown', 22, x + d0); await raf();
        for (let i = 1; i <= 16; i++) { const d = d0 * (1 + 2 * i / 16); pe('pointermove', 21, x - d); pe('pointermove', 22, x + d); await raf(); }
        const pinchKey = `layer-pinch-${Date.now() % 100000}`;
        await sleep(95); const g1 = await heldGrab(`${pinchKey}-held`, st, true);
        pe('pointerup', 22, x + d0 * 3); pe('pointerup', 21, x - d0 * 3); await sleep(2500);
        if (g1 && await heldGrab(`${pinchKey}-settled`, st, true) && !await heldDiff('原生層捏合', pinchKey, lines)) ok = false;
        await compare('放大 3 倍');
        /* 第二段：每張照片套濾鏡＋調節（色表交給原生）。網頁 vs 原生的顏色要一樣（同一份色表，門檻同上） */
        const setFx = (window as any).__abaiCollageSetPhotoFx;
        if (typeof setFx === 'function') {
          await setFx({ brightness: 18, contrast: 22, sat: -25, temp: 15 }, true); await sleep(2500);
          await compare('放大 3 倍＋濾鏡調節');
          /* 第三段（整體濾鏡交給原生）：預設還沒開，這一組用測試開關 abaiNativeCollageGlobal 打開來比。
             只在模擬器（CI）跑：實機上網頁那邊（放大＋整體濾鏡的網頁畫法）會讓網頁程序被關，這正是要用原生取代的那條路 */
          if (run.includes('heldci')) {
            try { localStorage.setItem('abaiNativeCollageGlobal', '1'); } catch { /* 無痕 */ }
            try {
              /* 先只有整體（照片沒調整）、再單張＋整體：分得出錯在整體色表本身還是合成 */
              await setFx(null, false, { exposure: 12, tint: 10 }); await sleep(2500);
              await compare('放大 3 倍＋只有整體調節');
              await setFx(null, true, { exposure: 12, tint: 10 }); await sleep(2500);
              await compare('放大 3 倍＋只有整體濾鏡');
              await setFx({ brightness: 18, contrast: 22, sat: -25, temp: 15 }, true, { exposure: 12, tint: 10 }); await sleep(2500);
              await compare('放大 3 倍＋單張＋整體濾鏡');
              /* 第四段（12/7）：整體特效（柔光／光暈）交給原生：網頁給長邊 800 的整張，原生算光暈層疊在原圖畫的照片上 */
              try { localStorage.setItem('abaiNativeCollageSpatial', '1'); } catch { /* 無痕 */ }
              await setFx(null, false, { soft: 60, softThreshold: 80, softRadius: 100 }); await sleep(3000);
              await compare('放大 3 倍＋整體柔光', true);
              await setFx(null, true, { fringeIntensity: 60, fringeSize: 10, fringeFeather: 100, exposure: 12 }); await sleep(3000);
              await compare('放大 3 倍＋整體光暈＋濾鏡', true);
              /* 單張照片自己的特效（沒有整體設定）：原生從原圖做小縮圖算光暈層，疊回照片 */
              await setFx({ soft: 60, softThreshold: 80, softRadius: 100, brightness: 10 }, false, null); await sleep(3000);
              /* 12/7 CI：沒有特效的放大 3 倍本身就差 7.2（一般大小 3.8）—— 網頁放大時用的是較小的照片（較糊），原生從原圖畫；
                 柔光把這個差再放大到 10.4。判定改用下面「一般大小＋單張柔光」（網頁在一般大小畫得準），這裡只記錄 */
              await compare('放大 3 倍＋單張柔光＋調節', true);
              /* 12/7 CI：放大 3 倍時模擬器網頁那張（蓋在上面的整體層）兩輪都是一樣的「卡在 126」，等多久都一樣 —— 網頁參考圖本身就不對，
                 原生那張跟一般大小的網頁畫法接近。改在一般大小（網頁走整張重畫的那條路）再比一次柔光、光暈：這兩組才是判定 */
              const pinch = async (from: number, to: number) => {
                pe('pointerdown', 21, x - from); await raf(); pe('pointerdown', 22, x + from); await raf();
                for (let i = 1; i <= 16; i++) { const d = from + (to - from) * i / 16; pe('pointermove', 21, x - d); pe('pointermove', 22, x + d); await raf(); }
                pe('pointerup', 22, x + to); pe('pointerup', 21, x - to); await sleep(2500);
              };
              await pinch(d0 * 3, d0);
              await setFx(null, false, { soft: 60, softThreshold: 80, softRadius: 100 }); await sleep(3000);
              await compare('一般大小＋整體柔光');
              await setFx(null, true, { fringeIntensity: 60, fringeSize: 10, fringeFeather: 100, exposure: 12 }); await sleep(3000);
              await compare('一般大小＋整體光暈＋濾鏡');
              await setFx({ soft: 60, softThreshold: 80, softRadius: 100, brightness: 10 }, false, null); await sleep(3000);
              /* 12/7 CI：一般大小也差在每格下緣（區塊最大 14.8）—— 網頁的單張柔光是在拼好的整張上算（光會越過格子邊），
                 原生是每張各自算。這條原生路線預設關著；改成「整張上算」之前只記錄 */
              await compare('一般大小＋單張柔光＋調節', true);
              /* 12/8 深夜：單張漏光、暗角、噪點也交給原生（逐點公式，在螢幕解析度算）。漏光、暗角兩邊算法一樣 → 判定；
                 噪點圖樣網頁每次開 App 重新亂數、原生固定種子，逐點本來就不同 → 只記錄 */
              await setFx({ leakOpacity: 60, leakAngle: 45, leakHue: 15, brightness: 10 }, false, null); await sleep(3000);
              await compare('一般大小＋單張漏光＋調節');
              await setFx({ vignette: 50 }, false, null); await sleep(3000);
              await compare('一般大小＋單張暗角');
              await setFx({ colorNoise: 40, vignette: 50 }, false, null); await sleep(3000);
              await compare('一般大小＋單張噪點＋暗角', true);
              /* 12/8 深夜：單張一般特效（fx 系列）交給原生 ABAIFx（同一套著色器、基準像素與解析度無關）→ 判定 */
              await setFx({ fxVhs: 60, brightness: 10 }, false, null); await sleep(3500);
              await compare('一般大小＋單張 VHS＋調節');
              await setFx({ fxBlocks: 60 }, false, null); await sleep(3500);
              await compare('一般大小＋單張故障方塊');
              /* 12/8：低保真也交給原生（色階圖從 App 內 lowfi-lut.png 載入；顆粒是固定雜湊，兩邊一樣）→ 判定 */
              await setFx({ fxLowfi: 50 }, false, null); await sleep(3500);
              await compare('一般大小＋單張低保真');
              await setFx({ brightness: 18, contrast: 22, sat: -25, temp: 15 }, true, null); await sleep(800);
              await pinch(d0, d0 * 3);
            } finally { natRestore(); setFlag(true); }
          } else {
            /* 實機：網頁那條（放大＋整體特效的網頁畫法）會讓網頁程序被關，不能拿來當參考圖；只驗原生自己：
               畫得出來（等到原生畫完最新一版）、畫面不是空的、沒有閃退。網頁 vs 原生的逐點比對在模擬器做 */
            try { localStorage.setItem('abaiNativeCollageSpatial', '1'); } catch { /* 無痕 */ }
            try {
              setFlag(true);
              for (const [label, own, lut, g] of [['整體柔光', null, false, { soft: 60, softThreshold: 80, softRadius: 100 }],
                ['整體光暈＋濾鏡', null, true, { fringeIntensity: 60, fringeSize: 10, fringeFeather: 100, exposure: 12 }],
                ['單張柔光＋調節', { soft: 60, softThreshold: 80, softRadius: 100, brightness: 10 }, false, null],
                ['單張漏光＋調節', { leakOpacity: 60, leakAngle: 45, leakHue: 15, brightness: 10 }, false, null],
                ['單張噪點＋暗角', { colorNoise: 40, vignette: 50 }, false, null],
                ['單張 VHS＋調節', { fxVhs: 60, brightness: 10 }, false, null],
                ['單張故障方塊', { fxBlocks: 60 }, false, null],
                ['單張低保真', { fxLowfi: 50 }, false, null]] as const) {
                await setFx(own, lut, g); repaint(); await sleep(3000);
                let waited = 0; for (; waited < 150; waited++) { const ls = (window as any).__abaiLayerState; if (ls && ls.ready && ls.drawn >= ls.gen) break; await sleep(100); }
                const ls = (window as any).__abaiLayerState;
                const good = waited < 150 && (ls?.punched ?? 0) > 0;
                if (!good) ok = false;
                lines.push(`${good ? '✓' : '✗'} 實機原生（放大 3 倍＋${label}）：${waited < 150 ? `${(waited / 10).toFixed(1)} 秒畫好` : '15 秒內沒畫好'}、原生接手 ${ls?.punched ?? 0} 格、收起 ${ls?.hides ?? '-'} 次（${ls?.hideWhy || ''}）、未就緒重畫 ${ls?.notReady ?? '-'} 次、網頁當場算 ${JSON.stringify((window as any).__abaiEagerWhy ?? {})}、光暈層 ${ls?.spatial || ls?.optics || '無'}`);
                note(`原生照片層 ${lines[lines.length - 1]}`);
              }
              await setFx({ brightness: 18, contrast: 22, sat: -25, temp: 15 }, true, null); await sleep(800);
            } finally { natRestore(); }
          }
        } else lines.push('（這版沒有套調整的測試入口）');
        /* P4（12/7）：構圖過（旋轉＋翻轉＋裁切）的照片：原生直接畫網頁烤好的那張（寫成原生檔），網頁 vs 原生要一樣 */
        const compose = (window as any).__abaiCollageComposePhoto;
        if (typeof compose === 'function') {
          const done = await compose(0, { angle: 7, flipH: true, crop: { x: 0.1, y: 0.05, w: 0.8, h: 0.85 } }); await sleep(2500);
          if (!done) { ok = false; lines.push('✗ 構圖過的照片：烤好的圖沒有寫成原生檔'); }
          else await compare('放大 3 倍＋第一張構圖（旋轉＋翻轉＋裁切）');
        }
        /* 12/8 ③：簡易拼圖加了文字（疊在照片上）原生照樣接手：網頁 vs 原生要一樣，而且原生真的有收格子 */
        if ((window as any).__abaiCollageAddText?.()) {
          await sleep(2500);
          await compare('放大 3 倍＋疊了文字');
          const why = (globalThis as any).__abaiLayerWhy; if (why) { ok = false; lines.push(`✗ 疊了文字原生沒接手：${why}`); }
        } else if (typeof (window as any).__abaiCollageAddText === 'function') { ok = false; lines.push('✗ 疊了文字：測試入口加不了文字（12/9：以前這裡默默跳過）'); }
        /* P4（12/7）：無縫交給原生（測試開關 abaiNativeCollageSeam）。原生照網頁無縫公式從原圖畫，網頁 vs 原生要一樣 */
        try {
          localStorage.setItem('abaiNativeCollageSeam', '1');
          await seamless(); await sleep(1500);
          await compare('放大 3 倍＋無縫');
          const ls = (window as any).__abaiLayerState; lines.push(`（無縫：原生收下 ${ls?.punched ?? '?'} 格）`);
          /* 12/8 ③：無縫＋照片自己的特效也交給原生（特效後的照片加權進無縫）。柔光（光暈層）、VHS（一般特效）各比一次 */
          localStorage.setItem('abaiNativeCollageSpatial', '1');
          for (const [label, fx] of [['柔光', { soft: 60, softThreshold: 80, softRadius: 100 }], ['VHS', { fxVhs: 60 }]] as const) {
            await (window as any).__abaiCollageSetPhotoFx?.(fx, false, null); await sleep(3500);
            await compare(`放大 3 倍＋無縫＋單張${label}`);
          }
          await (window as any).__abaiCollageSetPhotoFx?.({}, false, null); await sleep(1500);
        } finally { natRestore(); setFlag(true); }
        /* P4：創意拼圖（一張底圖＋預設圖案），一般大小和放大 3 倍各比一次網頁 vs 原生 */
        natRestore(); await backHome(); await sleep(1200);
        const f1 = await photos(1); (window as any).__abaiQAFiles = () => f1;
        enterTool(TOOL_ENTRY.collage)(); await settle(); await sleep(2500);
        const st2 = document.querySelector('[data-creative-stage]') as HTMLElement | null;
        if (!st2) lines.push('（創意拼圖：找不到畫面）');
        else {
          stage = st2;
          await compare('創意拼圖：一般大小');
          const cv2 = st2.querySelector('canvas') as HTMLCanvasElement | null;
          if (cv2) {
            const r2 = st2.getBoundingClientRect(), x2 = r2.left + r2.width / 2, y2 = r2.top + r2.height / 2;
            const pe2 = (type: string, id: number, px: number) => cv2.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: y2, pointerType: 'touch', pointerId: id, isPrimary: id === 21 }));
            pe2('pointerdown', 21, x2 - d0); await raf(); pe2('pointerdown', 22, x2 + d0); await raf();
            for (let i = 1; i <= 16; i++) { const d = d0 * (1 + 2 * i / 16); pe2('pointermove', 21, x2 - d); pe2('pointermove', 22, x2 + d); await raf(); }
            pe2('pointerup', 22, x2 + d0 * 3); pe2('pointerup', 21, x2 - d0 * 3); await sleep(2500);
            await compare('創意拼圖：放大 3 倍');
            /* 12/24：以前沒縮回來就接著比遮罩排版，第一組其實是在 3 倍下用一般大小的標準判（拼圖放大不補清楚是定案的做法）→ 先捏回一般大小 */
            pe2('pointerdown', 21, x2 - d0 * 4); await raf(); pe2('pointerdown', 22, x2 + d0 * 4); await raf();
            for (let i = 1; i <= 20; i++) { const d = d0 * (4 - 3.5 * i / 20); pe2('pointermove', 21, x2 - d); pe2('pointermove', 22, x2 + d); await raf(); }
            pe2('pointerup', 22, x2 + d0 * .5); pe2('pointerup', 21, x2 - d0 * .5); await sleep(2500);
            const k2 = (window as any).__abaiViewT?.()?.k; if (typeof k2 === 'number' && k2 > 1.05) { ok = false; lines.push(`✗ 創意拼圖：捏回一般大小後還在 ${k2.toFixed(2)} 倍`); }
          }
          /* P4（12/7）：遮罩排版（照片一側＋另一側是遮罩圖案）。照片照遮罩的裁切挖空、原生畫在底下；兩種方向各比一次 */
          for (const t of ['mask-right', 'mask-top']) {
            const tab = document.querySelector('[data-creative-tab="setting"]') as HTMLElement | null; if (tab) { click(tab); await sleep(800); }
            const btn = document.querySelector(`button[aria-label="遮罩排版 ${t}"]`) as HTMLElement | null;
            if (!btn) { lines.push(`（創意拼圖：找不到遮罩排版 ${t}）`); continue; }
            click(btn); await sleep(3500);
            await compare(`創意拼圖：遮罩排版 ${t}`);
          }
        }
        return { ok, detail: lines.join('；') || '（沒有截圖工具，略過）' };
      } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { natRestore(); await backHome(); await sleep(800); }
    } },
    { id: 'layoutPhotoSliders', name: '流暢度：跨頁拼圖選中照片後拖曝光（亮度、對比同一條運算）', run: () => layoutPhotoSliders() },
    /* 12/10 使用者回報：跨頁拼圖兩指縮放整個預覽時，右邊加號、預覽上方的物件會抖。
       兩指放大 1→2.2 倍再縮回，逐格記錄頁面、加號、每個物件的位置：
       頁面本身的軌跡要平順；加號相對頁面右緣、物件相對頁面（÷頁寬）應該固定 —— 逐格「來回跳」就是抖 */
    { id: 'layoutZoomJitter', name: '畫面：跨頁拼圖兩指縮放時加號與物件不能抖', run: async () => {
      const files = await photos(4, { mixed: true }); (window as any).__abaiQAFiles = () => files;
      enterTool(TOOL_ENTRY.layout)(); await settle(); await sleep(1500);
      const page = await waitFor(() => document.querySelector('[data-page-id]') as HTMLElement | null, 10000, '跨頁拼圖頁面');
      const raf = () => new Promise<number>(res => requestAnimationFrame(res));
      const pr0 = page.getBoundingClientRect(), cx = pr0.left + pr0.width / 2, cy = pr0.top + pr0.height / 2;
      const target = (document.elementFromPoint(cx, cy) as HTMLElement | null) ?? page;
      const touch = (id: number, x: number, y: number) => new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
      const fire = (type: string, pts: [number, number][], changed: [number, number][] = pts) => {
        const all = pts.map((p, i) => touch(i + 1, p[0], p[1])), ch = changed.map((p) => touch(pts.indexOf(p) + 1 || 1, p[0], p[1]));
        target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: all, targetTouches: all, changedTouches: ch }));
      };
      const plus = () => document.querySelector('[data-classic-add-page="1"]') as HTMLElement | null;
      const objs = () => [...document.querySelectorAll('[data-floating-id]')].slice(0, 6) as HTMLElement[];
      type F = { pl: number; pw: number; pt: number; plus?: number; plusY?: number; o: number[] };
      const frames: F[] = [];
      const grab = () => { const p = page.getBoundingClientRect(), q = plus()?.getBoundingClientRect();
        const lr = [...document.querySelectorAll('[data-page-id]')].map(e => e.getBoundingClientRect()).filter(r => r.height > 40).reduce((m, r) => Math.max(m, r.right), -1e9);
        frames.push({ pl: p.left, pw: p.width, pt: p.top, plus: q && q.width ? q.left - lr : undefined, plusY: q && q.width ? q.top + q.height / 2 - (p.top + p.height / 2) : undefined,   // 加號垂直置中：對頁面中心
          o: objs().map(e => { const r = e.getBoundingClientRect(); return (r.left + r.width / 2 - p.left) / Math.max(1, p.width); }) }); };
      const d0 = 40, steps = 30; const pp0 = (window as any).__abaiPlusPos || 0;
      fire('touchstart', [[cx - d0, cy]], [[cx - d0, cy]]); fire('touchstart', [[cx - d0, cy], [cx + d0, cy]], [[cx + d0, cy]]); await raf();
      for (let i = 1; i <= steps * 2; i++) {
        const k = i <= steps ? 1 + 1.2 * i / steps : 2.2 - 1.2 * (i - steps) / steps, d = d0 * k;
        fire('touchmove', [[cx - d, cy], [cx + d, cy]]); await raf(); grab();
      }
      fire('touchend', [[cx - d0, cy]], [[cx + d0, cy]]); fire('touchend', [], [[cx - d0, cy]]); await sleep(800);
      /* 逐格「來回跳」：二階差分（加速度）的正負號一直翻、幅度超過 0.5 點就是抖；頁面本身當基準一起報 */
      const jerk = (a: (number | undefined)[]) => { const v = a.filter((x): x is number => x != null); let mx = 0, flips = 0, prev = 0;
        for (let i = 2; i < v.length; i++) { const dd = v[i] - 2 * v[i - 1] + v[i - 2]; mx = Math.max(mx, Math.abs(dd)); if (Math.abs(dd) > .5 && prev && Math.sign(dd) !== Math.sign(prev)) flips++; if (Math.abs(dd) > .5) prev = dd; }
        return { mx, flips }; };
      const lines: string[] = []; let ok = true;
      const pj = jerk(frames.map(f => f.pl)), plj = jerk(frames.map(f => f.plus)), ply = jerk(frames.map(f => f.plusY));
      lines.push(`頁面左緣 最大加速度 ${pj.mx.toFixed(1)} 點、來回 ${pj.flips} 次（基準）`);
      lines.push(`（加號到最右頁右緣 逐格：${frames.slice(0, 40).map(f => f.plus == null ? '-' : f.plus.toFixed(1)).join(' ')}；頁數 ${document.querySelectorAll('[data-page-id]').length}；縮放中重擺加號 ${((window as any).__abaiPlusPos || 0) - pp0} 次／${steps * 2} 格）`);
      const okPlus = plj.flips <= 2 && ply.flips <= 2 && plj.mx <= 2 && ply.mx <= 2; if (!okPlus) ok = false;
      lines.push(`${okPlus ? '✓' : '✗'} 加號相對頁面：左右 最大跳 ${plj.mx.toFixed(1)} 點、來回 ${plj.flips} 次；上下 最大跳 ${ply.mx.toFixed(1)} 點、來回 ${ply.flips} 次（要 ≤2 點、≤2 次）`);
      const n = Math.max(0, ...frames.map(f => f.o.length));
      for (let j = 0; j < n; j++) { const s = frames.map(f => f.o[j]).filter((x): x is number => x != null), w = frames.map(f => f.pw);
        const dev = s.length ? Math.max(...s.map((x, i) => Math.abs(x - s[0]) * w[i])) : 0; const okO = dev <= 1.5; if (!okO) ok = false;
        lines.push(`${okO ? '✓' : '✗'} 物件 ${j + 1} 相對頁面的位置偏離 最大 ${dev.toFixed(1)} 點（要 ≤1.5）`); }
      if (!n) lines.push('（畫面上沒有物件）');
      return { ok, detail: lines.join('；') };
    } },
    /* 12/13 使用者：創意拼圖放大縮小有裁切、放手彈一下，跨頁拼圖（尤其佈局）也要查。
       整張畫面縮放＋選中佈局後縮放，每段逐格錄影；放手後 0.9 秒內頁面／佈局的大小位置不能再跳 */
    /* 12/21 跨頁拼圖長按互換的震動（跟創意拼圖一致）：長按拿起輕震 press、拖到另一格放下互換輕脆 snap，兩格照片真的對調 */
    { id: 'layoutSwapHaptic', name: '跨頁拼圖長按互換：拿起輕震、放下輕脆、兩格對調', run: async (): Promise<StepOut> => {
      const files = await photos(4); (window as any).__abaiQAFiles = () => files;
      enterTool(TOOL_ENTRY.layout)(); await settle(); await sleep(1500);
      const g = window as any; const lines: string[] = []; let ok = true;
      /* 跟 layoutPinchFilm 同一套：新增一個佈局、把測試照片填進去（填格入口只限專業測試） */
      if (!document.querySelector('[data-layout-wrapper]')) {
        const anyBtn = (re: RegExp) => (Array.from(document.querySelectorAll('button')) as HTMLButtonElement[]).find(b => re.test(`${b.title || ''} ${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)) ?? null;
        
        const nl = await waitFor(() => anyBtn(/新增佈局/), 4000, '新增佈局').catch(() => null); if (nl) { click(nl); await sleep(1500); }
        const tmpl = (Array.from(document.querySelectorAll('[data-layout-panel] button')) as HTMLButtonElement[]).filter(b => /^\d+張:/.test(b.title || ''));
        if (tmpl[1]) { click(tmpl[1]); await sleep(2000); }
      }
      const qa = () => g.__abaiLayoutQA;
      const host = document.querySelector<HTMLElement>('[data-layout-content-wrapper]'), id = host?.dataset.layoutId;
      if (!host || !id || !qa()?.fillTestLayout || !qa()?.cellUrls) return { ok: false, detail: '無法建立測試佈局' };
      await qa().fillTestLayout(id, files);
      await waitFor(() => qa().filledTestLayout(id) && host.querySelector('canvas[data-layout-photo-surface]'), 4500, '佈局實圖');
      await settle(); await sleep(600);
      const cells = Array.from(host.querySelectorAll<HTMLElement>('[data-cell-id]')).filter(el => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 20; });
      if (cells.length < 2) return { ok: false, detail: `佈局格子不夠：${cells.length}` };
      const a = cells[0], b = cells[1], ia = Number(a.getAttribute('data-cell-id')), ib = Number(b.getAttribute('data-cell-id'));
      const u0 = qa().cellUrls(id) as string[];
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      const ax = ra.left + ra.width / 2, ay = ra.top + ra.height / 2, bx = rb.left + rb.width / 2, by = rb.top + rb.height / 2;
      const target = (document.elementFromPoint(ax, ay) as HTMLElement | null) ?? a;
      const touch = (x: number, y: number) => new Touch({ identifier: 7, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
      const fire = (type: string, x: number, y: number, down: boolean) => { const t = touch(x, y); target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: down ? [t] : [], targetTouches: down ? [t] : [], changedTouches: [t] })); };
      const raf = () => new Promise<number>(res => requestAnimationFrame(res));
      g.__abaiHapticLog = [];
      fire('touchstart', ax, ay, true); await sleep(520);
      const picked = ((g.__abaiHapticLog || []) as { kind: string }[]).some(x => x.kind === 'press');
      /* 12/21 第三輪：跟著手指的縮圖只有 80 點寬，不准解開整張原圖（實機：放手後還佔 48MB，回主頁後 72MB） */
      const thumbLong = Number(g.__abaiSwapThumbFrom ?? -1);
      for (let i = 1; i <= 10; i++) { fire('touchmove', ax + (bx - ax) * i / 10, ay + (by - ay) * i / 10, true); await raf(); }
      await raf(); fire('touchend', bx, by, false); await sleep(700);
      const hl = ((g.__abaiHapticLog || []) as { kind: string }[]).map(x => x.kind), dropped = hl.includes('snap');
      const u1 = qa().cellUrls(id) as string[];
      const swapped = !!u0[ia] && !!u0[ib] && u0[ia] !== u0[ib] && u1[ia] === u0[ib] && u1[ib] === u0[ia] && u1.length === u0.length && u1.every((u, i) => i === ia || i === ib || u === u0[i]);
      if (!picked || !dropped) ok = false;
      lines.push(`${picked && dropped ? '✓' : '✗'} 震動：拿起 ${picked ? '有' : '沒有'}、放下互換 ${dropped ? '有' : '沒有'}（紀錄 ${hl.join(',') || '空'}）`);
      if (!swapped) ok = false;
      lines.push(`${swapped ? '✓' : '✗'} 只有那兩格照片對調（第 ${ia + 1}、${ib + 1} 格）：${swapped ? '是' : '否'}`);
      if (thumbLong > 1100) { ok = false; lines.push(`✗ 跟著手指的縮圖解開了 ${thumbLong} 長邊的大圖（要用 ≤1024 的預覽小副本）`); }
      else lines.push(thumbLong > 0 ? `✓ 跟著手指的縮圖用小副本：長邊 ${thumbLong}` : '（拿起時縮圖還沒解好，沒量到大小）');
      return { ok, detail: lines.join('；') };
    } },
    { id: 'layoutPinchFilm', name: '跨頁拼圖捏合（整頁、佈局）：不裁切、放手不彈（逐格錄影）', run: async () => {
      const files = await photos(4); (window as any).__abaiQAFiles = () => files;
      enterTool(TOOL_ENTRY.layout)(); await settle(); await sleep(1500);
      const vp = await waitFor(() => document.querySelector('[data-grid-preview-viewport]') as HTMLElement | null, 10000, '跨頁拼圖畫面');
      const page = await waitFor(() => document.querySelector('[data-page-id]') as HTMLElement | null, 10000, '跨頁拼圖頁面');
      const raf = () => new Promise<number>(res => requestAnimationFrame(res));
      const lines: string[] = []; let ok = true;
      /* hold（第十六輪）：不錄影，按著時停住截原尺寸畫面，放手後再截一次比清晰度 */
      const pinch = async (label: string, el: () => HTMLElement | null, from: number, to: number, hold = false) => {
        const pr = page.getBoundingClientRect(), cx = pr.left + pr.width / 2, cy = pr.top + pr.height / 2;
        const target = (document.elementFromPoint(cx, cy) as HTMLElement | null) ?? page;
        const spot = { getBoundingClientRect: () => ({ left: cx - 90, top: cy - 90, width: 180, height: 180 }) } as unknown as Element, hk = `layout-${Date.now() % 100000}`;
        const touch = (id: number, x: number, y: number) => new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, radiusX: 2, radiusY: 2, force: 1 } as TouchInit);
        const fire = (type: string, pts: [number, number][], changed: [number, number][]) => {
          const all = pts.map((p, i) => touch(i + 1, p[0], p[1])), ch = changed.map(p => touch(pts.indexOf(p) + 1 || 1, p[0], p[1]));
          target.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: all, targetTouches: all, changedTouches: ch }));
        };
        (window as any).__abaiFilmLog = []; const flT0 = performance.now();
        /* 12/15 re80：錄整個預覽區會錄到頁面旁的「＋」按鈕（放大時移出畫面被當成閃一下）→ 只錄頁面本身 */
        const on = hold ? false : await filmStart((document.querySelector('[data-page-id]') as HTMLElement | null) ?? vp);
        if (hold) await watchPause(true);
        fire('touchstart', [[cx - from, cy]], [[cx - from, cy]]); fire('touchstart', [[cx - from, cy], [cx + from, cy]], [[cx + from, cy]]); await raf();
        /* 12/14：整頁放大第一格「照片比頁面晚一格放大」→ 每格記頁面寬、照片層寬、照片層是哪一張（清晰／底圖），失敗時印出來 */
        const tl2: string[] = [], tz2 = performance.now(); let tlOn = true;
        const tick2 = () => { if (!tlOn) return; const p = (document.querySelector("[data-page-id]") as HTMLElement | null)?.getBoundingClientRect(), ph = (document.querySelector('[data-layout-photo-surface]') ?? Array.from(document.querySelectorAll<HTMLElement>('[data-grid-preview-viewport] img, [data-grid-preview-viewport] canvas, [data-grid-preview-viewport] svg, [data-grid-preview-viewport] [data-cell-id]')).sort((a, b) => b.getBoundingClientRect().width * b.getBoundingClientRect().height - a.getBoundingClientRect().width * a.getBoundingClientRect().height)[0]) as HTMLElement | null, q = ph?.getBoundingClientRect();
          tl2.push(`${Math.round(performance.now() - tz2)}:頁${p ? p.width.toFixed(1) : '-'}/照${q ? q.width.toFixed(1) : '-'}${ph ? (ph.tagName === 'CANVAS' && (ph as HTMLCanvasElement).width > 1 ? '清' : ph.tagName === 'CANVAS' ? '底' : ph.tagName.toLowerCase()) : ''}`); requestAnimationFrame(tick2); }; requestAnimationFrame(tick2);
        const owned = el()?.hasAttribute('data-layout-content-wrapper');
        const measure = () => {
          const box = el();
          const clip = box?.querySelector('[data-layout-photo-clip]');
          const surface = clip?.querySelector<HTMLCanvasElement>('canvas[data-layout-photo-surface]');
          if (!box || !clip || !surface?.width || !surface.height) return null;
          const b = box.getBoundingClientRect(), c = clip.getBoundingClientRect();
          if (!b.width || !b.height || !c.width || !c.height) return null;
          return [c.width/b.width, c.height/b.height, (c.left-b.left)/b.width, (c.top-b.top)/b.height];
        };
        const first = owned ? measure() : null;
        let lost = 0, drift = 0;
        const gaps: number[] = []; let lastT = await raf(); ((window as any).__abaiFilmLog as unknown[]).length = 0;
        for (let i = 1; i <= 20; i++) {
          const d = from + (to - from) * i / 20;
          const pts: [number, number][] = [[cx - d, cy], [cx + d, cy]];
          fire('touchmove', pts, pts); { const t = await raf(); gaps.push(t - lastT); lastT = t; }
          if (owned) {
            const current = measure(), r = el()?.getBoundingClientRect();
            if (!current || !first || !r) lost++;
            else current.forEach((v, j) => { drift = Math.max(drift, Math.abs(v - first[j]) * (j % 2 ? r.height : r.width)); });
          }
        }
        if (owned) {
          lines.push(label + ' 照片裁切層缺失 ' + lost + ' 格，最大相對偏差 ' + drift.toFixed(2) + ' 點');
          if (lost || drift > 2) ok = false;
        }
        tlOn = false; lines.push(`（時間線 ${label}：${tl2.slice(0, 10).join(' ')}）`);
        /* 12/24：沒開錄影時量真正的流暢度（跨頁拼圖兩指縮放以前沒量過）。手勢中重畫幾次、多大張、送出花多久一起記，卡的時候看得出是不是重畫造成的 */
        if (hold) {
          void watchPause(false);
          const paints = ((window as any).__abaiFilmLog || []) as { ev: string; ms?: number; px?: number }[], sorted = gaps.slice().sort((a, b) => a - b);
          const p90 = sorted[Math.floor(sorted.length * .9)] ?? 0, worst = sorted[sorted.length - 1] ?? 0, mean = gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length);
          const smooth = p90 <= 26 && worst <= 70, count = (ev: string) => paints.filter(e => e.ev === ev);
          if (!smooth && !realScreen()) ok = false;
          /* 第六十輪：清楚的那張改成在背後一格畫一條、畫好才換上 → 手指在動時不能再有一口氣畫一大張的（以前 420 萬像素停 74～78ms） */
          const whole = paints.filter(e => (e.ev === 'lay' || e.ev === 'base') && (e.px || 0) > 1.5e6).length; if (whole && !realScreen()) ok = false;
          lines.push(`${whole ? '✗' : '✓'} 分條畫（${label}）：手指在動時一口氣畫大張 ${whole} 次（要 0）；分 ${count('strip').length} 條（每條送出最久 ${Math.max(0, ...count('strip').map(e => e.ms || 0)).toFixed(1)}ms）、換上 ${count('swap').length + count('baseSwap').length} 次`);
          lines.push(`${smooth ? '✓' : realScreen() ? '（錄影中會慢，只記錄）' : '✗'} 跟手（${label}${realScreen() ? '' : '，沒開錄影'}）：20 格平均 ${mean.toFixed(1)}ms、九成在 ${p90.toFixed(0)}ms 內（要 ≤26）、最慢 ${worst.toFixed(0)}ms（要 ≤70）；手勢中重畫清晰層 ${count('lay').length} 次（最大 ${(Math.max(0, ...count('lay').map(e => e.px || 0)) / 1e6).toFixed(1)}M 像素、送出最久 ${Math.max(0, ...count('lay').map(e => e.ms || 0)).toFixed(0)}ms）、底圖 ${count('base').length} 次`);
        }
        /* 按著比兩次：剛停手那一刻（系統縮放那張，密度 1.2～2 倍，只要不明顯變糊）；按著不放、等畫面不再補畫（照實際倍率畫好、更大的照片也換好）→ 要跟放手完全一樣，不能放手才變清楚；等了多久也記下來 */
        const stopOk = hold ? await heldGrab(`${hk}-stop-held`, spot, false) : false; let halfOk = false;
        if (hold) {
          const log = ((window as any).__abaiFilmLog || []) as { t: number; ev: string }[], t0 = performance.now(), last = () => log.filter(e => ['lay', 'base', 'strip', 'swap', 'baseSwap'].includes(e.ev)).reduce((m, e) => Math.max(m, e.t), t0);
          /* 停手後補清楚的這半秒也逐格量：以前一口氣畫，剛好第二次捏下去會被卡住 */
          const rest: number[] = [], r0 = performance.now(); let lr = await raf(), slowAt = 0; while (performance.now() - r0 < 500) { const t = await raf(); rest.push(t - lr); if (t - lr >= Math.max(...rest)) slowAt = t; lr = t; }
          /* 最慢那格的前後畫了什麼：分得出是我們自己畫的，還是剛才測試截圖造成的 */
          const slowBy = log.filter(e => e.t <= slowAt && e.t >= slowAt - Math.max(0, ...rest) - 34).map(e => `${e.ev}${(((e as any).px || 0) / 1e6).toFixed(1)}M`).join('、') || '那時沒有在畫';
          halfOk = await heldGrab(`${hk}-half-held`, spot, false);   // 手指不放半秒就要清楚了
          { const slow = Math.max(0, ...rest), fine = slow <= 60; if (!fine && !realScreen()) ok = false;
            lines.push(`${fine ? '✓' : realScreen() ? '（錄影中會慢，只記錄）' : '✗'} 停手後變清楚時不卡（${label}）：最慢一格 ${slow.toFixed(0)}ms（要 ≤60；停手後第 ${Math.round(slowAt - r0)}ms，${slowBy}）`); }
          while (performance.now() - last() < 900 && performance.now() - t0 < 6000) await sleep(100);
          const took = Math.round(last() - t0), quick = took <= 2500; if (!quick) ok = false;
          lines.push(`${quick ? '✓' : '✗'} 按著不放，停手後 ${took}ms 到最清楚（${label}，要 ≤2500）`);
        }
        const heldOk = hold ? await heldGrab(`${hk}-held`, spot, false) : false;
        await raf(); const r0 = el()?.getBoundingClientRect();
        fire('touchend', [[cx - to, cy]], [[cx + to, cy]]); fire('touchend', [], [[cx - to, cy]]);
        const springSeg = label.includes('縮過下限');   // 這段放手後本來就會彈簧回位（大小往回變），只算捏合中與黑塊
        let dev = 0, dw = 0; const t0 = performance.now();
        while (performance.now() - t0 < 900) { await raf(); const r = el()?.getBoundingClientRect(); if (r && r0) { dev = Math.max(dev, Math.abs(r.left - r0.left), Math.abs(r.top - r0.top)); dw = Math.max(dw, Math.abs(r.width - r0.width) / Math.max(1, r0.width)); } }
        if (hold) { await sleep(1200);
          if (stopOk && await heldGrab(`${hk}-stop-settled`, spot, true)) {
            const tmp: string[] = []; await heldDiff(`${label}，剛停手那一刻`, `${hk}-stop`, tmp, true);
            const pct = Number(/按著是放手的 (\d+)%/.exec(tmp.join(' '))?.[1] ?? 100), big = /平均差 ([\d.]+)、區塊最大 ([\d.]+)/.exec(tmp.join(' ')),
              /* 跳位看比對出來的錯開；比較軟本來就會有小小的亮度差（實機 平均 1.8～2.3、區塊 9～19），差到這個的兩倍才算畫面不對 */
              moved = /整張錯開/.test(tmp.join(' ')) || !!big && (+big[1] > 4.5 || +big[2] > 38), least = realScreen() ? 90 : 65, fine = pct >= least && pct <= 155 && !moved;
            /* 12/26 使用者：放大縮小時解析度不能改變、不能變模糊 → 真螢幕標準維持 90%，不放寬（第六十一～六十三輪佈局放大 87～88%，還沒過）。
               系統快照是把那一刻的底圖重新取樣，固定只有 74～79%，只擋明顯變糊 */
            if (!fine) ok = false;
            lines.push(...tmp.map(x => x.startsWith('✗') && fine ? `（剛停手，${realScreen() ? '真螢幕要' : '系統快照只記錄，低於'} ${least}%${realScreen() ? '以上' : '才算糊'}）` + x.slice(1) : x));
          }
          if (halfOk && await heldGrab(`${hk}-half-settled`, spot, true)) { const tmp: string[] = []; await heldDiff(`${label}，手指不放半秒`, `${hk}-half`, tmp, true);
            const pct = Number(/按著是放手的 (\d+)%/.exec(tmp.join(' '))?.[1] ?? 100), fine = pct >= 90 && pct <= 111 && !/整張錯開/.test(tmp.join(' ')); if (!fine) ok = false;
            lines.push(`${fine ? '✓' : '✗'} 不用放手就變清楚（${label}）：停手半秒是放手後的 ${pct}%（要 90～111%）`); }
          if (heldOk && await heldGrab(`${hk}-settled`, spot, true)) { if (!await heldDiff(label + '，按著停住', hk, lines, true)) ok = false; } else { ok = false; lines.push(`✗ ${label}：截不到畫面`); } }
        const film = on ? await filmStop() : null;
        { const tmp: string[] = [];
          if (on && !filmJudge(label, to > from ? 'zoomIn' : 'zoomOut', film, tmp) && !(springSeg && tmp.filter(x => x.startsWith('✗')).every(x => x.includes('來回')))) {
            /* 12/14 結案（交接 12/14 最後一批）：跨頁佈局放大偶爾有 1 格照片晚一格（黑邊比前後多 1～3%），逐格看肉眼看不出 → 只有這一種、只有 1 格、而且差 <3% 時記錄不判 */
            /* 12/15 使用者：任何閃一下都要抓到 → 拿掉「只有 1 格、黑邊 <3% 已知不判」的例外，照實判；同時印出這段的重畫時間線找原因 */
            ok = false;
            const ev = (((window as any).__abaiFilmLog || []) as { t: number; ev: string; sig?: string }[]).map(e => `${e.ev}@${Math.round(e.t - flT0)}${e.sig ? `(${e.sig})` : ''}`);
            tmp.push(`（重畫時間線 ${label}：${ev.slice(0, 24).join(' ').slice(0, 900) || '沒有重畫'}）`);
          }
          lines.push(...(springSeg ? tmp.map(x => x.startsWith('✗') && x.includes('來回') ? '（參考：回彈）' + x.slice(1) : x) : tmp)); (window as any).__abaiFilmLog = null; }
        const bad = !springSeg && (dev > 1.5 || dw > 0.01); if (bad) ok = false;
        lines.push(`${bad ? '✗' : springSeg ? '（參考）' : '✓'} 放手不彈（${label}）：位置最多跳 ${dev.toFixed(1)} 點、大小變 ${(dw * 100).toFixed(1)}%`);
      };
      try {
        const pg = () => document.querySelector('[data-page-id]') as HTMLElement | null;
        await pinch('整頁放大', pg, 40, 110); await pinch('整頁縮小', pg, 110, 40);
        /* 第十四輪：縮過下限（0.4 倍）要有彈性、放手彈簧回到下限，不能硬卡住或停在下限以外 */
        { const g = globalThis as any, sp0 = g.__abaiGridSprings || 0;
          await pinch('整頁縮過下限', pg, 150, 20); await sleep(700);
          const sp = (g.__abaiGridSprings || 0) - sp0, sc = page.getBoundingClientRect().width;
          const okS = sp >= 1; if (!okS) ok = false;
          lines.push(`${okS ? '✓' : '✗'} 縮過下限放手彈簧回位：回彈 ${sp} 次、最後頁寬 ${sc.toFixed(1)}（要 ≥1 次）`);
          await pinch('整頁放回', pg, 40, 110); }
        /* 佈局：沒有就先新增一個（新增內容 → 新增佈局 → 第二個版型），點一下選中，再捏合縮放佈局 */
        if (!document.querySelector('[data-layout-wrapper]')) {
          /* 按鈕文字前面會多圖示名稱（例如「add新增內容」），不能用 ^…$ 比對 */
          /* 剛縮放完工具列可能還收著：等它出來（最多 4 秒）；還是沒有就列出看得到的按鈕 */
          /* 分頁列可以左右捲：按鈕可能捲在畫面外，「看得到」的篩選會漏掉 → 直接用標題找 */
          const anyBtn = (re: RegExp) => (Array.from(document.querySelectorAll('button')) as HTMLButtonElement[]).find(b => re.test(`${b.title || ''} ${b.getAttribute('aria-label') || ''} ${b.textContent || ''}`)) ?? null;
          const add = await waitFor(() => anyBtn(/新增內容/), 4000, '新增內容').catch(() => null);
          if (add) { click(add); await sleep(900); } else lines.push(`（找不到「新增內容」；看得到：${buttons().map(b => (b.title || b.textContent || '').trim().slice(0, 8)).filter(Boolean).slice(0, 20).join('、')}）`);
          const nl = await waitFor(() => anyBtn(/新增佈局/), 4000, '新增佈局').catch(() => null);
          if (nl) { click(nl); await sleep(1500); } else lines.push('（找不到「新增佈局」）');
          /* 版型卡片的標題是「N張: 名稱」（可能捲在畫面外，不用「看得到」篩選） */
          const tmpl = (Array.from(document.querySelectorAll('[data-layout-panel] button')) as HTMLButtonElement[]).filter(b => /^\d+張:/.test(b.title || ''));
          if (tmpl[1]) { click(tmpl[1]); await sleep(2000); } else lines.push(`（找不到佈局版型卡片：${tmpl.length} 張）`);
          lines.push(`（新增佈局後畫面上的佈局：${document.querySelectorAll('[data-layout-wrapper]').length} 個）`);
          /* 12/25 使用者要求：新增的佈局預設剛好填滿該頁 */
          { const lay = document.querySelector('[data-layout-wrapper]')?.getBoundingClientRect(), pgs = [...document.querySelectorAll('[data-page-id]')].map(e => e.getBoundingClientRect());
            const pr = lay && pgs.find(q => Math.abs(q.left + q.width / 2 - (lay.left + lay.width / 2)) < q.width / 2), off = lay && pr ? Math.max(Math.abs(lay.left - pr.left), Math.abs(lay.right - pr.right), Math.abs(lay.top - pr.top), Math.abs(lay.bottom - pr.bottom)) : NaN, okFill = off <= 1;
            if (!okFill) ok = false; lines.push(`${okFill ? '✓' : '✗'} 新增的佈局剛好填滿該頁：四邊最多差 ${Number.isNaN(off) ? '量不到' : off.toFixed(2) + ' 點'}`); }
        }
        const qa = () => (window as any).__abaiLayoutQA;
        const host = document.querySelector<HTMLElement>('[data-layout-content-wrapper]');
        const id = host?.dataset.layoutId;
        if (!id || !qa()?.fillTestLayout) throw Error('無法確認佈局歸屬');
        await qa().fillTestLayout(id, files);
        await waitFor(() => qa().filledTestLayout(id) && host.querySelector('canvas[data-layout-photo-surface]'), 4500, '佈局實圖');
        await settle();
        const lw = host;
        if (!lw) { ok = false; lines.push('畫面上沒有佈局，無法驗證'); }
        else {
          /* 第十六輪：有照片的整頁縮放，剛停手那一刻 vs 放手後要一樣清楚 */
          const selected = () => !!document.querySelector('[data-layout-chrome-box]');
          // 點外框只會冒泡到頁面。點格子才會選中整組。
          if (!selected()) {
            const cell = lw.querySelector<HTMLElement>('[data-cell-id]');
            if (cell) { click(cell); await sleep(800); }
          }
          if (!selected()) { ok = false; lines.push('未選中佈局，無法驗證'); }
          else {
            const ly = () => document.querySelector<HTMLElement>('[data-layout-content-wrapper][data-layout-id="' + CSS.escape(id) + '"]');
            const fraction = () => (ly()?.getBoundingClientRect().width ?? 0) / page.getBoundingClientRect().width;
            const start = fraction();
            await pinch('佈局放大', ly, 40, 90);
            const peak = fraction();
            await pinch('佈局縮小', ly, 90, 40);
            if (!qa().filledTestLayout(id)) throw Error('佈局照片在縮放中遺失');
            const end = fraction();
            lines.push('佈局相對頁寬 ' + [start,peak,end].map(x=>x.toFixed(3)).join('→'));
            if (!(peak > start * 1.05 && end < peak * .95)) ok = false;
            await pinch('佈局放大比清晰度', ly, 40, 80, true);
          }
          /* 放在最後：先縮放整頁的話佈局會捲出點得到的位置，後面選不中（51c35fe9） */
          await pinch('整頁放大比清晰度', pg, 40, 80, true); await pinch('整頁縮回', pg, 80, 40);
          { const g = window as any; lines.push(`（照片還沒準備好時留著上一張 ${g.__abaiSeamKept || 0} 次、GPU 被系統收走 ${g.__abaiSeamLost || 0} 次）`); }
        }
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}` + lines.join('；') }; }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/14 架構改正第 1 項：拼圖拖調節時顏色改由原生自己烤色表（網頁只送參數）。
       這項驗：同一組參數原生烤的 33³ 色表跟網頁 bakePhotoFxLut 一樣（不一樣畫面就會變色）、原生烤一顆多快（太慢拖滑桿會卡） */
    { id: 'nativeCollageLayerColour', name: '原生化：拼圖顏色原生自己算（色表 網頁 vs 原生逐格比對＋烤表速度）', run: async () => {
      const layer = await nativePlugin<{ available(): Promise<{ colour?: boolean }>; cubeParity(o: { fx: Record<string, unknown>; data: string }): Promise<{ ok: boolean; why?: string; diff?: number; max?: number; mean?: number; ms?: number }> }>('NativeCollageLayer').catch(() => null);
      if (!layer) return { ok: false, detail: '找不到原生照片層' };
      const av = await layer.available().catch(() => ({} as { colour?: boolean }));
      if (!av.colour) return { ok: false, detail: 'App 還是舊版（原生不會自己算顏色）' };
      const { bakePhotoFxLut, loadLut } = await import('./photoFx');
      for (const id of ['f1', 'f3', 'f10', 'f19']) await loadLut(id, `./luts/${id}.webp?v=2`, true);
      const cases: [string, Record<string, unknown>][] = [
        ['曝光+40', { exposure: 40 }], ['曝光−80', { exposure: -80 }], ['對比+60 亮度−20', { contrast: 60, brightness: -20 }],
        ['高光−70 陰影+70', { highlights: -70, shadows: 70 }], ['白+50 黑−50', { whites: 50, blacks: -50 }],
        ['色溫+80 色調−40', { temp: 80, tint: -40 }], ['飽和+80 自然+60', { sat: 80, vib: 60 }], ['飽和−100', { sat: -100 }],
        ['濾鏡 f1 100%', { lut: 'f1', lutAmount: 100 }], ['濾鏡 f3 60%＋曝光', { lut: 'f3', lutAmount: 60, exposure: 25 }],
        ['濾鏡 f10 35%＋對比＋色溫', { lut: 'f10', lutAmount: 35, contrast: 30, temp: -30 }], ['濾鏡 f19 100%＋全部調節', { lut: 'f19', lutAmount: 100, exposure: 10, contrast: 10, highlights: -20, shadows: 20, whites: 5, blacks: -5, temp: 10, tint: 5, sat: 10, vib: 10 }],
      ];
      const bad: string[] = [], ms: number[] = [], lines: string[] = [];
      for (const [name, fx] of cases) {
        const web = bakePhotoFxLut(fx as never, 33);
        if (!web) { bad.push(`${name}：網頁烤不出來`); continue; }
        let bin = ''; for (let i = 0; i < web.tex.length; i += 0x8000) bin += String.fromCharCode(...web.tex.subarray(i, i + 0x8000));
        const r = await layer.cubeParity({ fx, data: btoa(bin) }).catch(e => ({ ok: false, why: String(e) } as { ok: boolean; why?: string; diff?: number; max?: number; mean?: number; ms?: number }));
        if (!r.ok) { bad.push(`${name}：${r.why}`); continue; }
        ms.push(r.ms ?? 0);
        lines.push(`${name} 不同${r.diff}格 最大差${r.max} 平均${(r.mean ?? 0).toFixed(3)} ${Math.round(r.ms ?? 0)}ms`);
        /* 12/14 實機：每組參數都有約 18% 的格點差 1 階（最大 1～2、平均 0.13～0.2）—— 標準答案是 Chromium 產生、Mac 上原生逐位元一樣，
           手機上的網頁是 JavaScriptCore，數學函式最後一位不同、在四捨五入邊界上差 1。肉眼看不出 3 以下。
           門檻：最大差 ≤2、平均 <0.3（真的算錯會是整片差好幾階） */
        if ((r.max ?? 99) > 2 || (r.mean ?? 9) >= 0.3) bad.push(`${name} 差太多（最大 ${r.max}、平均 ${(r.mean ?? 0).toFixed(3)}）`);
      }
      const slow = Math.max(0, ...ms);
      /* 原生在收到參數的那一則訊息裡當場烤：一顆要在半格（8ms）內，最差（濾鏡不到 100% 要烤兩顆）也要 < 16ms */
      if (slow >= 16) bad.push(`原生烤一顆最慢 ${slow.toFixed(1)}ms（≥16ms 拖滑桿會掉格）`);
      log(`native colour ${lines.join('；')}`);
      return { ok: !bad.length, detail: `${cases.length} 組參數、最慢 ${slow.toFixed(1)}ms${bad.length ? '；' + bad.join('；') : '，全部一致'}` };
    } },
    /* 12/24：以前的測試把 18 個專案名額佔滿（使用者同意刪掉）。只刪主照片跟測試程式畫的合成照片「逐位元相同」的；讀不到、不一樣的一律不動 */
    { id: 'qaCleanProjects', name: '清掉以前測試存出來的專案（只刪主照片是測試合成圖的）', run: async () => {
      const T = await import('./toolDraft'), q = await nativePlugin<any>('ABAIQA').catch(() => null); if (!q) return { ok: false, detail: '沒有 QA 外掛' };
      const sum = async (b: ArrayBuffer) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b))).map(v => v.toString(16).padStart(2, '0')).join('');
      const mine = new Set<string>();
      for (const detail of [false, true]) for (const [w, h] of [[4032, 3024], [3024, 4032], [3000, 3000]]) for (let i = 0; i < 4; i++) {
        const { path } = await q.makePhoto({ w, h, i, png: false, detail }); mine.add(await sum(await (await fetch(fileSrc(path))).arrayBuffer()));
      }
      const list = await T.listEditableProjects(); let gone = 0, kept = 0, unread = 0;
      for (const p of list) {
        const d = await T.loadDraft(p.id).catch(() => null), h = d?.src ? await fetch(d.src).then(r => r.arrayBuffer()).then(sum).catch(() => '') : '';
        if (!h) { unread++; continue; }
        if (!mine.has(h)) { kept++; continue; }
        await T.removeEditableProject(p.id); gone++;
      }
      const left = (await T.listEditableProjects()).length;
      return { ok: left === list.length - gone, detail: `原本 ${list.length} 個、刪掉測試的 ${gone} 個、不是測試的留著 ${kept} 個、讀不到所以沒動 ${unread} 個、現在剩 ${left} 個` };
    } },
    /* 12/26 銳化換算法：雜點、細節、顏色、舊草稿的樣子、預覽跟存檔一不一樣，一次量完 */
    { id: 'sharpenClean', name: '銳化：雜點不放大、細節一樣清楚、不變色，舊草稿維持原本的樣子', run: async () => {
      const { sharpenReport } = await import('./nativeQASharpen'); const lines: string[] = []; let ok = true;
      for (const x of sharpenReport()) { ok &&= x.ok; lines.push(`${x.ok ? '✓' : '✗'} ${x.text}`); log(`銳化 ${x.ok ? '✓' : '✗'} ${x.text}`); }
      return { ok, detail: lines.join('；') };
    } },
    /* 12/26 新功能：ASCII 範圍「主體」＝iOS 原生主體辨識。只有主體上有字、換範圍時畫面不空白、存檔跟預覽同一個範圍 */
    { id: 'artSubject', name: '藝術效果：ASCII 範圍「主體」只在主體上有字，存檔一致', run: async () => {
      const { applePhoto, subjectSplit } = await import('./nativeQASubject'); const file = await applePhoto(); (window as any).__abaiQAFiles = () => [file];
      const lines: string[] = []; let ok = true; const say = (good: boolean, t: string) => { ok &&= good; lines.push(`${good ? '✓' : '✗'} ${t}`); log(`主體 ${good ? '✓' : '✗'} ${t}`); };
      const tap = (t: string) => { const b = [...document.querySelectorAll<HTMLButtonElement>('.art-panel button')].find(x => x.textContent?.trim() === t); if (!b) throw new Error('找不到「' + t + '」'); click(b); return b; };
      const inkShare = () => { const s = document.querySelector<HTMLElement>('.art-surface')!.getBoundingClientRect(), c = document.querySelector<HTMLCanvasElement>('canvas[aria-label="即時字符圖層"]')!, v = c.getBoundingClientRect();
        const W = 90, H = 120, t = document.createElement('canvas'); t.width = W; t.height = H; const g = t.getContext('2d', { willReadFrequently: true })!, k = c.width / v.width; g.imageSmoothingQuality = 'high';
        g.drawImage(c, (s.left - v.left) * k, (s.top - v.top) * k, s.width * k, s.height * k, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; t.width = 0;
        return subjectSplit((x, y) => d[(y * W + x) * 4 + 3] > 8, W, H); };
      try {
        enterTool(TOOL_ENTRY.art)(); await waitFor(() => document.querySelector('.art-panel') as any, 30000, '進入藝術效果'); await sleep(2500);
        tap('範圍'); await sleep(300); const names = [...document.querySelectorAll('.art-controls .art-presets button')].map(x => x.textContent?.trim()).join('、');
        say(names === '亮部、暗部、主體、邊緣、色彩', `選項順序：${names}`);
        const b = tap('主體'), t0 = performance.now(); let empty = 0, wait = 0;
        while (performance.now() - t0 < 15000) { await new Promise(r => requestAnimationFrame(r)); const v = inkShare(); if (v.inside + v.outside < .02) empty++; if (v.outside < .02 && v.inside > .5) break; }
        wait = Math.round(performance.now() - t0); await sleep(300);
        const p = inkShare(); say(p.inside > .8 && p.outside < .01, `預覽：主體上 ${(p.inside * 100).toFixed(0)}% 有字（要 >80）、主體外 ${(p.outside * 100).toFixed(1)}%（要 <1），按下後 ${wait}ms 換好`);
        say(empty === 0 && b.getAttribute('aria-pressed') === 'true', `換過去的途中沒有整片空白（${empty} 格），按鈕有亮`);
        tap('亮部'); await sleep(500); const l = inkShare(); say(l.outside > .3, `切回亮部：主體外也有字（${(l.outside * 100).toFixed(0)}%）`);
        tap('主體'); await sleep(250); const again = inkShare(); say(again.outside < .01 && again.inside > .8, '再按一次主體：馬上就好，不用重選');
        click(await waitFor(() => findButton(/^\s*儲存\s*$/), 10000, '儲存按鈕'));
        const im = await waitFor(() => { const x = document.querySelector<HTMLImageElement>('[data-export-media] img'); return x?.complete && x.naturalWidth ? x : null; }, 120000, '存檔完成'); await im.decode();
        const W = 360, H = 480, draw = (s: CanvasImageSource) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; c.width = 0; return d; };
        const src = await createImageBitmap(file), A = draw(im), B = draw(src); src.close();
        /* 字的筆畫之間本來就露出照片：每 6×6 一塊，塊裡最大的差超過 24 就算這塊有字 */
        const e = subjectSplit((x, y) => { let m = 0; for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const k = ((y * 6 + j) * W + x * 6 + i) * 4; m = Math.max(m, Math.abs(A[k + 1] - B[k + 1])); } return m > 24; }, W / 6, H / 6);
        say(e.inside > .8 && e.outside < .01, `存檔：主體上 ${(e.inside * 100).toFixed(0)}% 有字、主體外 ${(e.outside * 100).toFixed(1)}%`);
      } finally { delete (window as any).__abaiQAFiles; await backHome(); }
      return { ok, detail: lines.join('；') };
    } },
    { id: 'nativeParity', name: '原生化：照片處理 網頁 vs 原生（ΔE2000，每一項調節／濾鏡／光學／特效）', run: async () => {
      const { runNativeParity } = await import('./nativeParityQA');
      const { FX_DEFS } = await import('./glEffects');
      /* 12/24：以前拿到第一張素材是透明色卡（QA-alpha.png）：這個測試專用的原生入口不處理透明，低保真的顆粒格線又剛好壓在像素正中間，比出來的是假差異。
         這項只比顏色，改用不透明的照片；透明圖的存檔由 fullResAlpha 驗 */
      /* 12/24 晚：色卡是大塊純色，柔焦「挑最亮的一部分」差 1 階就整塊換邊；寬度剛好 1200 時低保真的顆粒格線又壓在像素正中央。
         兩種都不是真實照片會有的（Mac 上用同一份程式、兩張公開授權的真實照片比過：全部在原本的標準內）→ 改用真實相機照片，寬度避開 1200 */
      let real1 = null as { name: string; path: string } | null;
      for (const a of (await assets()).filter(x => /^CC0-.*\.dng$/i.test(x.name))) {
        const small = await (await import('./nativeImage')).nativeDownsample(a.path, 1184);
        if (small) { real1 = { name: a.name, path: small.path }; break; }
      }
      const c = document.createElement('canvas');
      if (real1) {
        const im = new Image(); im.src = fileSrc(real1.path); await im.decode();
        const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
        c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); im.removeAttribute('src');
      } else {
        const p = (await photos(1, { w: 1600, h: 1200 }))[0]; const im = new Image(); im.src = URL.createObjectURL(p); await im.decode();
        c.width = 1600; c.height = 1200; c.getContext('2d')!.drawImage(im, 0, 0);
      }
      const r = await runNativeParity(c, FX_DEFS.map(d => d.id), line => log(`native parity ${line}`));
      const size = `${c.width}×${c.height}`; c.width = c.height = 0;
      /* 跟回主頁一樣把可重建的快取全部放掉（這項不進工具，App 回主頁的回收不會跑） */
      try { (await import('./memoryPressure')).trimMemory('background'); } catch { /* 只是釋放 */ }
      return { ok: r.ok, detail: `${real1 ? `真實照片 ${real1.name}` : '合成照片'} ${size}：${r.detail}` };
    } },
    /* 文字／符號／物件 網頁 vs 原生比對已移除：原生拼圖改用網頁引擎畫圖（原生 JavaScriptCore 沒有 JIT，慢約 100 倍），兩邊本來就是同一份畫法。
       比對程式留在 utils/nativeObjectParityQA.ts，日後需要再接回來 */
    { id: 'tuneCollage', name: '流暢度：創意拼圖，單張照片拖調節（對照）', run: photoTune(enterTool(TOOL_ENTRY.collage), false, true) },
    { id: 'tuneCollageZoom', name: '流暢度：創意拼圖，放大後拖單張調節＋逐格錄影（縮放／平移／滑桿）', run: photoTune(enterTool(TOOL_ENTRY.collage), false, true, false, undefined, { zoom: 3 }) },
    { id: 'tuneCollageZoomFx', name: '流暢度：創意拼圖，套整體柔光、放大後拖單張調節＋逐格錄影', run: photoTune(enterTool(TOOL_ENTRY.collage), false, true, false, undefined, { zoom: 3, effect: '柔光' }) },
    { id: 'fxAfterTuneCollage', name: '穩定性：創意拼圖，四張各套濾鏡＋調節後，單張連按前面 8 個特效', run: () => fxAfterTune() },
    /* 12/7 實機清單「三張 RAW 導入或套柔光時網頁程序被關」：真實 RAW 三張導入編輯裡的拼圖，套整體柔光、再每張自己套柔光，每一步記可用記憶體 */
    { id: 'rawSoft3', name: '穩定性：三張真實 RAW 導入拼圖＋柔光（實機清單）', run: needAssets(RAW_RE, ' RAW', async () => {
      const lines: string[] = [];
      try {
        const f = await real(RAW_RE, 3); if (f.length < 3) return { ok: false, detail: `RAW 素材不到 3 張（${f.length}）` };
        crumb('三張 RAW：導入'); pickInto('collage')(f); await settle(); await sleep(4000); lines.push(`導入：可用 ${await memMB()}MB`);
        const setFx = (window as any).__abaiCollageSetPhotoFx; if (typeof setFx !== 'function') return { ok: false, detail: '這版沒有套特效的測試入口' };
        crumb('三張 RAW：整體柔光'); await setFx(null, false, { soft: 60, softThreshold: 80, softRadius: 100 }); await sleep(5000); lines.push(`整體柔光：可用 ${await memMB()}MB`);
        crumb('三張 RAW：每張柔光'); await setFx({ soft: 60, softThreshold: 80, softRadius: 100 }, false, null); await sleep(5000); lines.push(`每張柔光：可用 ${await memMB()}MB`);
        crumb('三張 RAW：存檔'); const r = await saveAndCheckMedia(false); lines.push(`存檔：${r.detail}`);
        return { ok: r.ok, detail: `沒有閃退；${lines.join('；')}` };
      } catch (e: any) { return { ok: false, detail: `失敗：${String(e?.message ?? e)}；${lines.join('；')}` }; }
      finally { const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(700); } await backHome(); await sleep(800); }
    }) },
    { id: 'importAllAtOnceCreative', name: '畫面：創意拼圖導入 4 張 4800 萬像素，進來時照片一次全部好（不能一張一張出現）', run: importAllAtOnce('collage', 4, '[data-creative-stage]') },
    { id: 'saveContinueEdit', name: '畫面：修圖存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: saveContinue('edit', 1) },
    { id: 'saveContinueLayout', name: '畫面：跨頁拼圖存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: saveContinue('layout', 3) },
    { id: 'saveContinueCreative', name: '畫面：創意拼圖存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: saveContinue('collage', 3) },
    { id: 'saveContinueBeauty', name: '畫面：美顏存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: async () => { let r: StepOut = { ok: true, detail: '' }; const d: string[] = []; for (let n = 0; n < 4; n++) { r = await saveContinue('beauty', 1, n)(); d.push(`第 ${n + 1} 遍：${r.detail}`); if (!r.ok) break; } return { ok: r.ok, detail: d.join('；') }; } },
    { id: 'saveContinueMatch', name: '畫面：仿色存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: saveContinue('match', 2) },
    { id: 'saveContinueArt', name: '畫面：藝術效果存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: saveContinue('art', 1) },
    { id: 'saveContinueDot', name: '畫面：點陣文字存檔後按「繼續編輯」，整個畫面跟存檔前一樣', run: saveContinue('dot', 1) },
    { id: 'saveContinueCollage', name: '畫面：創意拼圖套特效、存檔後按「繼續編輯」，畫面跟存檔前一樣（使用者回報局部白屏）', run: () => fxAfterTune(false, true) },
    { id: 'fxAfterTuneCollageRapid', name: '穩定性：創意拼圖，四張各套濾鏡＋調節後，快速連按柔光（實機清單：連按柔光閃退）', run: () => fxAfterTune(true) },
    { id: 'deepEdit', name: '全面操作：修圖（每個分頁、每個工具、每個滑桿）', run: explore(enterTool(TOOL_ENTRY.edit), () => photos(1), 120, { flowName: '流暢度：修圖' }) },
    /* 12/24：deepEdit 每個工具只拖第一支滑桿、同種按鈕略過，實際只量到兩支 → 特效和遮色片從來沒有逐一量過。
       這項逐一套每個特效、每種遮色片、每個調節，各拖一次：手指跟不跟得上、畫面真的更新了幾格、按著和放手一不一樣。
       用途：決定哪些還需要搬原生（順、而且按著＝放手的，搬了也看不出差別） */
    { id: 'editFluency', name: '流暢度：修圖每個特效、遮色片、調節逐一拖（跟手、畫面更新率、按著＝放手）', limitSec: 900, run: async (): Promise<StepOut> => {
      const f = await photos(1); (window as any).__abaiQAFiles = () => f;
      const rows: { name: string; f: Fluency; hit: number; n: number; same: boolean; byNative: number }[] = [], miss: string[] = [], diffs: string[] = []; const N = 40;
      const seen = (q: string) => [...document.querySelectorAll<HTMLElement>(q)].find(visible) ?? null;
      const tab = async (id: string) => { const b = seen(`[data-edit-tab="${id}"]`); if (!b) throw new Error(`找不到分頁 ${id}`); click(b); await sleep(700); };
      const box = () => seen('[data-editor-preview-box]');
      /* 每量完一支就復原到底：留著上一支的設定會變成「好幾項疊加」，那是另一種情況（最後一段專門量） */
      const undoAll = async () => { for (let i = 0; i < 12; i++) { const u = buttons().find(b => /^(undo|復原|撤銷|上一步)/i.test((b.getAttribute('aria-label') || b.textContent || '').trim())) as HTMLButtonElement | undefined; if (!u || u.disabled) return; click(u); await sleep(220); } };
      const only = (window as any).__efOnly as string | undefined, wanted = (name: string) => !only || new RegExp(only).test(name);
      const measure = async (name: string) => {
        if (!wanted(name)) return;
        const sl = visibleSliders().find(x => !x.disabled); if (!sl) { miss.push(name); return; }
        const work = startFrameProbe(), key = `ef-${rows.length}-${Date.now() % 100000}`; let hit = 0, n = 0, on = true, byNative = 0;
        /* 照片由原生那層畫的時候網頁不重畫：改數原生畫好幾版。該更新幾次＝滑桿真的換了幾個值（有的滑桿總共只有 36 格，拖 40 步也只會換 36 次） */
        const nat = () => { const d = (window as any).__abaiEditNativeState; return d?.shown ? d.drawn as number : -1; }; let lastN = nat(), lastV = sl.value;
        const trace: [number, string, number][] = (window as any).__abaiEditTrace = [], began = performance.now(); let tickAt = began; const stalls: string[] = []; const maskLog: string[] = name.includes('遮色片') ? (window as any).__abaiMaskLog = [] : [];
        work.begin(); const tick = () => { if (!on) return; const w = work.end(), d = nat(), nowT = performance.now(); if (nowT - tickAt > 40 && stalls.length < 6) stalls.push(`第 ${Math.round(tickAt - began)} 毫秒起停 ${Math.round(nowT - tickAt)}（${Object.entries(w).filter(([, v]) => v).map(([q, v]) => `${q} ${typeof v === 'number' ? Math.round(v * 10) / 10 : JSON.stringify(v)}`).join('、') || '沒有繪圖'}）`); tickAt = nowT; if (sl.value !== lastV) { lastV = sl.value; n++; } if (d >= 0 && d !== lastN) { hit++; byNative++; } else if (w['GL 繪圖'] || w['2D']) hit++; lastN = d; work.begin(); requestAnimationFrame(tick); }; requestAnimationFrame(tick);
        const el = box(); let same = true; const lines: string[] = [];
        const fl = await dragSlider(sl, N, undefined, async phase => {
          if (phase === 'held') { on = false; work.end(); if (el) { await sleep(300); await heldGrab(`${key}-held`, el, true); } }
          if (phase === 'settled' && el) { await sleep(500); if (await heldGrab(`${key}-settled`, el, true)) same = await heldDiff(name, key, lines, true);
            /* 清晰度那個數字在平的色塊上量到的是「有沒有加防斷層的細雜點」（不到 1 階）：整塊最多差 2 階以內看不出來，算一樣 */
            if (!same) { const m = /區塊最大 ([\d.]+)/.exec(lines[lines.length - 1] || ''); if (m && +m[1] <= 2) same = true; } } }).finally(() => { on = false; work.close(); (window as any).__abaiEditTrace = null; (window as any).__abaiMaskLog = undefined; }); if (maskLog.length) note(`遮色片每一步「${name}」（${began.toFixed(0)} 開始）：${maskLog.slice(0, 4).join('｜')}；準備過程 ${((window as any).__abaiMaskWarmWhy ?? []).join('、')}`);
        /* 原生畫好幾版：數每一個不同的版號。以前每個網頁畫格只看一次最新版號，同一格裡上屏兩版會少算（12/30 實機：高光上屏 37 版只數到 30） */
        const paints = new Set(trace.filter(v => v[1] === '畫').map(v => v[2])).size; if (byNative && paints > byNative) { hit += paints - byNative; byNative = paints; }
        if (stalls.length || hit < n * .9 || fl.first > 40) { const of = (q: string) => trace.filter(v => v[1] === q).map(v => v[2]), sum = (a: number[]) => a.length ? `${a.length} 次、中位 ${[...a].sort((x, y) => x - y)[a.length >> 1].toFixed(0)}、最久 ${Math.max(...a).toFixed(0)}（前六 ${a.slice(0, 6).map(v => v.toFixed(0)).join(' ')}）` : '0 次'; const mw = (window as any).__abaiMaskWarm; note(`修圖慢在哪「${name}」：${name.includes('遮色片') ? `遮色片提早準備 ${mw ? `在拖之前 ${(began - mw.at).toFixed(0)} 毫秒完成（${String(mw.key).slice(-60)}）` : '沒做'}；` : ''}背景算色表 ${sum(of('烤'))}；主執行緒準備 ${sum(of('備'))}；送到原生 ${sum(of('送'))}；上屏 ${of('畫').length} 次；停頓 ${stalls.join('、') || '沒有'}；第一格 ${JSON.stringify((fl as any).slowWhy ?? '')}`); }
        if (!same) diffs.push(lines.join('；'));
        rows.push({ name, f: fl, hit, n, same, byNative });
        if ((window as any).__qaDry) console.log(`PROFCUT ${name}`);
        note(`修圖逐一量「${name}」${fmt(fl)}；換了 ${n} 個值、畫面更新 ${hit} 次${byNative ? `（原生 ${byNative}）` : ''}${same ? '' : '；✗ 按著和放手不一樣'}`);
      };
      try {
        enterTool(TOOL_ENTRY.edit)(); await settle(); await sleep(2500);
        await tab('effects');
        const ids = [...document.querySelectorAll<HTMLElement>('[data-fx-tool]')].map(e => e.dataset.fxTool!).filter(x => x && x !== 'fxNone');
        for (const id of ids) {
          const card = seen(`[data-fx-tool="${id}"]`); if (!card) { miss.push(id); continue; }
          const name = (card.textContent || id).replace(/\s+/g, ' ').trim().slice(-14) || id;
          if (!wanted(`特效 ${name}`)) continue;
          crumb(`修圖逐一量：特效 ${name}`); card.scrollIntoView({ block: 'nearest', inline: 'center' }); click(card); await sleep(1400);
          if (!visibleSliders().some(x => !x.disabled)) { const d = card.querySelector<HTMLElement>('[aria-label="調整細項"]'); if (d) { click(d); await sleep(700); } }
          await measure(`特效 ${name}`);
          const back = seen('[aria-label="返回特效"]'); if (back) { click(back); await sleep(400); } else if (!seen('[data-fx-tool="fxNone"]')) await tab('effects');
          const none = seen('[data-fx-tool="fxNone"]'); if (none) { click(none); await sleep(500); }
        }
        await tab('adjust');
        const adj = buttons().filter(b => b.className.includes('w-16') && b.getBoundingClientRect().top > innerHeight * .5);
        for (const b of adj) { const name = (b.textContent || '').replace(/\s+/g, ' ').trim().slice(-10); crumb(`修圖逐一量：調節 ${name}`); b.scrollIntoView({ block: 'nearest', inline: 'center' }); click(b); await sleep(500);
          await measure(`調節 ${name}`); await undoAll(); }
        (window as any).__abaiMaskWarmWhy = [];
        await tab('mask');
        for (const [t, tn] of [['linear', '線性'], ['radial', '放射'], ['brush', '筆刷'], ['luma', '明度範圍']] as const) {
          if (!wanted(`${tn}遮色片 曝光`) && !wanted(`${tn}遮色片 色溫`)) continue;
          const pick = seen(`[data-mask-type="${t}"]`) ?? await (async () => { const add = buttons().find(b => /新增遮色片|^add$|^add /i.test(((b.getAttribute('aria-label') || '') + ' ' + (b.textContent || '')).trim())); if (add) { click(add); await sleep(600); } return seen(`[data-mask-type="${t}"]`); })();
          if (!pick) { miss.push(`遮色片 ${t}`); continue; }
          click(pick); await sleep(700);
          /* 明度範圍一選就有了，不用畫 */
          if (t !== 'luma') { const hit = document.querySelector<SVGRectElement>('#mask-svg-overlay #ui-bg-hit'); if (!hit) { miss.push(`遮色片 ${t} 畫布`); continue; }
          const r = hit.getBoundingClientRect(), y = r.top + r.height / 2, /* 範圍一畫出來，這塊觸控區就換掉了：後面的移動、放手要送到還在畫面上的那一層（真的手指本來就是這樣），不然 App 會以為手指一直按著 */
            pe = (type: string, x: number) => (hit.isConnected ? hit : document.querySelector('#mask-svg-overlay') ?? hit).dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: r.left + r.width * x, clientY: y }));
          pe('pointerdown', .3); await nextFrame(); for (let i = 1; i <= 8; i++) { pe('pointermove', .3 + .05 * i); await nextFrame(); } pe('pointerup', .7); } await sleep(800);
          /* 紅色範圍提示拖調整時會收起、放手再出現（本來就這樣設計）：先關掉，比的才是照片 */
          const eye = seen('[data-mask-overlay][aria-pressed="true"]'); if (eye) { click(eye); await sleep(500); }
          /* 筆刷畫完停在「編輯」那一頁：切到「調節」才有曝光、色溫 */
          const mode = seen('[data-mask-mode="edit"]'); if (mode) { click(mode); await sleep(500); }
          /* 參考線、把手、提示文字也是拖調整時收起、放手再出現：量這幾支時整層藏掉，按著跟放手比的才是照片本身 */
          const noGuides = document.createElement('style'); noGuides.textContent = '#mask-svg-overlay,[data-mask-tip]{visibility:hidden!important}'; document.head.append(noGuides);
          try {
          for (const [id, label] of [['maskExposure', '曝光'], ['maskTemp', '色溫']] as const) { const b = seen(`[data-mask-tool="${id}"]`); if (!b) { miss.push(`遮色片 ${t} ${label}`); continue; } b.scrollIntoView({ block: 'nearest', inline: 'center' }); click(b); await sleep(500); await measure(`${tn}遮色片 ${label}`); }
          } finally { noGuides.remove(); }
          await undoAll(); await tab('adjust'); await tab('mask');
        }
        /* 疊加：真的在修圖時常常是「濾鏡＋銳化＋陰影」都有了再拖別的 */
        await tab('adjust');
        for (const t of ['銳化', '陰影']) { const b = buttons().find(x => (x.textContent || '').includes(t)); if (!b) { miss.push(`疊加 ${t}`); continue; } b.scrollIntoView({ block: 'nearest', inline: 'center' }); click(b); await sleep(400); const sl = visibleSliders().find(x => !x.disabled); if (sl) await dragSlider(sl, 5); }
        for (const t of ['白色', '曝光', '飽和度']) { const b = buttons().find(x => (x.textContent || '').includes(t)); if (!b) continue; b.scrollIntoView({ block: 'nearest', inline: 'center' }); click(b); await sleep(500); await measure(`疊加（銳化＋陰影）再拖${t}`); }
        await tab('effects');
        for (const id of ['softLight', 'halation']) { const c = seen(`[data-fx-tool="${id}"]`); if (!c || !wanted(`疊加 ${id}`)) continue; c.scrollIntoView({ block: 'nearest', inline: 'center' }); click(c); await sleep(1500); await measure(`疊加（銳化＋陰影）再拖${id === 'softLight' ? '柔光' : '光暈'}`); const none = seen('[data-fx-tool="fxNone"]'); if (none) { click(none); await sleep(500); } }
        const slow = rows.filter(x => !smooth(x.f)), thin = rows.filter(x => x.hit < x.n * .8), ok = rows.length >= 20 && !slow.length && !diffs.length && !thin.length;
        const worst = [...rows].sort((a, b) => b.f.p90 - a.f.p90).slice(0, 5);
        return { ok, detail: [`逐一拖了 ${rows.length} 支滑桿`, `${slow.length ? '✗' : '✓'} 跟手：${slow.length ? slow.map(x => `「${x.name}」${fmt(x.f)}`).join('、') : '全部順（60Hz）'}`,
          `${thin.length ? '✗' : '✓'} 拖動中畫面更新：${thin.length ? thin.map(x => `「${x.name}」換了 ${x.n} 個值只更新 ${x.hit} 次`).join('、') : '沒有漏格'}`, `${diffs.length ? '✗' : '✓'} 按著＝放手：${diffs.length ? diffs.slice(0, 8).join('｜') : '都一樣'}`,
          `最慢五支：${worst.map(x => `「${x.name}」${fmt(x.f)}`).join('、')}`, miss.length ? `沒有滑桿或點不到：${miss.join('、')}` : ''].filter(Boolean).join('；') };
      } catch (e: any) { return { ok: false, detail: `出錯：${String(e?.message ?? e)}（已量 ${rows.length} 支）` }; }
      finally { await backHome(); }
    } },
    /* 12/25：剛進修圖頁時背景在準備縮圖、著色器、底圖，以前 2～3 秒那邊會卡一下（實機量到約 165 毫秒）。
       第一次：什麼都不碰，看 8 秒內最長停多久；第二次：一進來馬上拖曝光，看跟不跟手 */
    { id: 'editOpenCalm', name: '流暢度：剛進修圖頁 8 秒內背景準備不能讓畫面卡住；一進來馬上拖也要跟手', run: async (): Promise<StepOut> => {
      const out: string[] = []; let ok = true;
      for (const drag of [false, true]) {
        const f = await photos(1, { w: 4032, h: 3024 }); (window as any).__abaiQAFiles = () => f;
        crumb(`剛進修圖頁：${drag ? '馬上拖' : '不碰'}`);
        const turns: { at: number; ms: number; who: string }[] = (window as any).__abaiTurnLog = [];
        enterTool(TOOL_ENTRY.edit)();
        try {
          await waitFor(() => !document.querySelector('[data-editor-initial-loading],[data-import-spinner]') && [...document.querySelectorAll('[data-editor-preview-box] canvas')].some(visible) ? true : null, 45000, '修圖頁打開');
          if (drag) {
            const b = document.querySelector<HTMLElement>('[data-edit-tab="adjust"]'); if (!b) throw new Error('找不到調節分頁'); click(b); await nextFrame();
            const ex = await waitFor(() => buttons().find(x => (x.textContent || '').includes('曝光')) ?? null, 3000, '曝光'); click(ex);
            const sl = await waitFor(() => visibleSliders().find(x => !x.disabled) ?? null, 3000, '曝光滑桿'), t = await dragSlider(sl, 90), good = smooth(t);
            if (!good) ok = false; console.log('PROFCUT 剛進修圖頁 馬上拖'); out.push(`${good ? '✓' : '✗'} 一進來馬上拖曝光：${fmt(t)}`);
          } else {
            const t0 = performance.now(), work = startFrameProbe(), gaps: { at: number; ms: number; why: string }[] = []; let last = t0;
            try {
              await new Promise<void>(done => { work.begin(); const tick = () => { const n = performance.now(), w = work.end(), ms = n - last; last = n;
                if (ms > 34) gaps.push({ at: n - t0, ms, why: Object.entries(w).filter(([, v]) => v && v.ms >= 4).map(([k, v]) => `${k} ${v!.ms.toFixed(0)}`).join('＋') || '其他運算' });
                if (n - t0 < 8000) { work.begin(); requestAnimationFrame(tick); } else done(); }; requestAnimationFrame(tick); });
            } finally { work.close(); }
            for (const x of [...turns].sort((a, b) => b.ms - a.ms).slice(0, 12)) note(`剛進修圖頁 背景一段 ${x.ms.toFixed(0)}ms（${((x.at - t0) / 1000).toFixed(1)} 秒）${x.who}`);
            for (const g of gaps) note(`剛進修圖頁 停頓 ${g.ms.toFixed(0)}ms（${(g.at / 1000).toFixed(1)} 秒）${g.why}`);
            console.log('PROFCUT 剛進修圖頁 不碰');
            const late = gaps.filter(g => g.at > 500), worst = [...late].sort((a, b) => b.ms - a.ms).slice(0, 4), good = !late.some(g => g.ms > 100);
            if (!good) ok = false;
            out.push(`${good ? '✓' : '✗'} 不碰 8 秒：超過兩格的停頓 ${late.length} 次${worst.length ? `，最久 ${worst.map(g => `${g.ms.toFixed(0)}ms（${(g.at / 1000).toFixed(1)} 秒，${g.why}）`).join('、')}` : ''}`);
          }
        } catch (e: any) { ok = false; out.push(`✗ 出錯：${String(e?.message ?? e)}`); }
        finally { (window as any).__abaiTurnLog = undefined; await backHome(); await sleep(800); }
      }
      return { ok, detail: out.join('；') };
    } },
    /* 12/25：連續「進修圖 → 調一下 → 存 1200 萬像素 → 繼續編輯 → 回主頁」約 30 次，網頁程序的記憶體一直往上、最後被系統收掉（12/24 r39A、r39D）。
       手機量不到網頁程序佔多少，用兩個看得到的：36 次都不能被收掉、最後 6 次不能比前 6 次慢超過三成；電腦（蘋果核心）空跑時直接量那個程序的記憶體 */
    { id: 'saveLoop', name: '記憶體：連續存 36 張 1200 萬像素，不能被系統收掉、不能越存越慢', run: async (): Promise<StepOut> => {
      const mem = (window as any).__mem as undefined | (() => Promise<Record<string, number>>), N = +((window as any).__saveLoopN || (mem ? 10 : 36)), ms: number[] = [], mb: number[] = [];
      const file = await photos(1, { w: 4032, h: 3024 }); (window as any).__abaiQAFiles = () => file;
      const look = async (at: string) => { if (!mem) return; const m = await mem(); note(`連續存檔 記憶體 ${at}：網頁 ${(m.web || 0).toFixed(0)}MB、GPU ${(m.gpu || 0).toFixed(0)}MB；${heapTraceSummary()}`); if (at.startsWith('回主頁')) mb.push(m.web || 0);
        if ((window as any).__saveLoopStop === at) { note(`連續存檔 停在：${at}`); await sleep(9000); } };
      await look('開始');
      for (let k = 1; k <= N; k++) {
        crumb(`連續存檔 ${k}／${N}`); const t0 = performance.now();
        enterTool(TOOL_ENTRY.edit)(); await settle();
        const b = document.querySelector<HTMLElement>('[data-edit-tab="adjust"]'); if (b) { click(b); await sleep(300); }
        const tool = (window as any).__saveLoopTool; if (tool) { const t = buttons().find(x => (x.textContent || '').includes(tool)); if (t) { click(t); await sleep(300); } else note(`連續存檔 找不到 ${tool}`); }
        const sl = visibleSliders().find(x => !x.disabled); if (sl) await dragSlider(sl, 6);
        await look(`${k} 編輯中`);
        if ((window as any).__saveLoopEnterOnly) { await backHome(); await sleep(700); ms.push(performance.now() - t0); await look(`回主頁 ${k}`); continue; }   // 只查進出會不會累積
        const save = await waitFor(() => { const x = findButton(/^\s*儲存\s*$|^儲存$/) as HTMLButtonElement | null; return x && !x.disabled ? x : null; }, 20000, '儲存按鈕'); click(save);
        const item = await waitFor(() => findButton(/儲存圖片/), 3000, '儲存圖片').catch(() => null); if (item) click(item);
        const cont = await waitFor(() => findButton(/繼續編輯|繼續調整/), 120000, `第 ${k} 次存檔完成`); await sleep(600);
        await look(`${k} 成品頁`);
        if (mem && k === 1) { const im = document.querySelector<HTMLImageElement>('[data-export-screen] img'); if (im) note(`連續存檔 成品 ${im.naturalWidth}×${im.naturalHeight}、檔案 ${((await (await fetch(im.src)).blob()).size / 1e6).toFixed(1)}MB；原圖檔案 ${(file[0].size / 1e6).toFixed(1)}MB`); }
        click(cont); await sleep(900); await look(`${k} 繼續編輯`); await backHome(); await sleep(700);
        ms.push(performance.now() - t0); await look(`回主頁 ${k}`);
      }
      const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), first = avg(ms.slice(1, 7)), last = avg(ms.slice(-6)), slow = N > 12 && last > first * 1.3;
      const grow = mb.length > 4 ? (mb[mb.length - 1] - mb[2]) / (mb.length - 3) : 0, leak = grow > 8;
      return { ok: !slow && !leak, detail: `存了 ${N} 次都沒被收掉；${slow ? '✗' : '✓'} 每次平均：前 6 次 ${(first / 1000).toFixed(1)} 秒、最後 6 次 ${(last / 1000).toFixed(1)} 秒${mb.length ? `；${leak ? '✗' : '✓'} 回主頁時網頁程序 ${mb.map(x => x.toFixed(0)).join('→')}MB（每次多 ${grow.toFixed(1)}MB，要 ≤8）` : ''}` };
    } },
    /* 12/25 使用者：導入影片一開始是黑的；多支影片只有一支在播、其他被暫停；會不會卡；濾鏡／特效沒有縮圖；刪除慢半拍。
       三支影片（一支當底、兩支物件，App 裡每支都有聲音 —— iPhone 規定有聲音的 <video> 同時只能播一支，沒有聲音就測不到）一次驗五件事 */
    /* 12/26 使用者：剛進創意拼圖導入影片，一開始全黑、過幾秒才出現。以前的測試只看「影片有沒有進來」，沒有看那幾秒畫面是不是黑的 */
    { id: 'videoNoBlack', name: '創意拼圖剛導入影片：一格黑的都沒有（HDR 要轉檔的、播放器一開始交出黑畫面的）', run: async (): Promise<StepOut> => {
      const out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`影片不黑 ${good ? '✓' : '✗'} ${text}`); };
      const { importBlackWatch, blackVideoAtStart, starveVideo, asPreviewCopies } = await import('./nativeQAVideoGrab'), dry = !!(window as any).__qaDry;
      const hdr = async () => { const { registerPlugin } = await import('@capacitor/core'); return [nativeVideoFile({ path: (await registerPlugin<any>('ABAIQA').hdrClip({ seconds: 10 })).path, name: 'hdr.mp4', type: 'video/mp4' })]; };
      const go = async (name: string, files: File[], fake: (() => (() => void) & { count: () => number }) | null) => {
        await quiet(true); (window as any).__abaiQAFiles = () => files; const undo = fake?.() ?? null;
        try { crumb(`影片不黑：${name}`); const t0 = performance.now(); enterTool(TOOL_ENTRY.collage)(); const r = await importBlackWatch(t0);
          judge(r.seen > 0 && r.black === 0 && r.played, `${name}：${r.lift}ms 收掉載入動畫、${r.seen}ms 看到畫面、${r.play}ms 開始播，黑的 ${r.black} 格（共看 ${r.frames} 格）${undo ? `，播放器交出黑畫面 ${undo.count()} 次` : ''}`);
          if (!dry) judge(r.early === 0 && (r.heard > 0 || /HDR|顯示卡/.test(name)), `聲音：載入動畫還在時搶先出聲 ${r.early} 次、${r.heard}ms 開始有聲音`);
          judge(r.words.includes('影片準備中'), `載入動畫下面的字：${r.words.join('、') || '沒出現'}`);
          if (undo) judge(undo.count() > 0, `「${name}」真的有模擬到（${undo.count()} 次）`);
        } catch (e: any) { judge(false, `${name} 出錯：${String(e?.message ?? e)}`); }
        finally { undo?.(); await quiet(false); await backHome(); await sleep(1200); }
      };
      if (!dry) await go('HDR 10 秒', await hdr(), null);
      await go('一般影片', await soundClips(1), null);
      await go('播放器前 2 秒都是黑的', await soundClips(1), () => blackVideoAtStart(2000));
      /* 12/26 使用者第二次回報：載入動畫收掉後還是黑的 */
      { const back = await asPreviewCopies(); try { await go('只有顯示卡那條一直是黑的', dry ? await soundClips(1) : await hdr(), () => blackVideoAtStart(20000, true)); } finally { back(); } }
      await go('播到一半一直斷資料', await soundClips(1), () => starveVideo());
      const media = await soundClips(3); await go('一次三支', media, null);
      return { ok, detail: out.join('；') };
    } },
    /* 12/26 使用者第三次回報（下載的影片）：聲音先開始、畫面晚一點才開始的影片，空檔裡系統給的是全黑的一格。
       這一項拿 23 種格式的影片＋使用者的相機影片，一支一支導入：載入動畫收掉之後不可以黑、聲音不可以先出來、存檔讀到的第 0 秒也不可以黑 */
    /* 12/26 使用者：影片剛導入時，連旁邊的色塊遮罩都慢出來。這一項從原生看真正的螢幕，網頁這邊不讀任何畫布（讀了就會把問題蓋掉） */
    { id: 'videoScreen', name: '影片導入：螢幕上真正看到的（影片和旁邊的色塊都不可以晚出來）', run: async (): Promise<StepOut> => {
      const { registerPlugin } = await import('@capacitor/core'), eye = registerPlugin<any>('ABAIQA'), out: string[] = []; let ok = true;
      const big: { name: string; path: string }[] = ((await (qa as any)?.assets?.({ folder: 'formats' }))?.items ?? []).filter((x: any) => /4k|dji|hlg|late/i.test(x.name));
      const cases: [string, () => Promise<File[]>][] = [['一般影片', () => soundClips(1)], ['HDR', async () => [nativeVideoFile({ path: (await eye.hdrClip({ seconds: 10 })).path, name: 'hdr.mp4', type: 'video/mp4' })]],
        ...big.map(a => [a.name, async () => [nativeVideoFile({ path: a.path, name: a.name, type: 'video/mp4' })]] as [string, () => Promise<File[]>])];
      for (const [name, make] of cases) for (const old of [true, false]) {
        const files = await make(); await quiet(true); (window as any).__abaiQAFiles = () => files; (window as any).__abaiQANoStageCheck = old;
        try {
          crumb(`看螢幕：${name}${old ? '（舊做法）' : ''}`); await eye.eyeStart(); enterTool(TOOL_ENTRY.collage)();
          const covered = () => document.querySelector('[data-import-spinner]');
          await waitFor(covered, 10000, '載入動畫'); await waitFor(() => !covered() && document.querySelector('[data-creative-stage] canvas') ? true : null, 30000, '收掉載入動畫');
          const lift = Date.now(), tick: number[] = []; let who = ''; const t0 = performance.now(); let prev = t0;
          while (performance.now() - t0 < 1500) { await nextFrame(); const n = performance.now(); if (n - prev > 34) tick.push(Math.round(prev - t0), Math.round(n - prev)); prev = n;
            if (!who && n - t0 > 80) { const el = document.elementsFromPoint(innerWidth * .3, innerHeight * .4).slice(0, 14).map(x => { const c = getComputedStyle(x); return `${x.tagName.toLowerCase()}${x.id ? '#' + x.id : ''}.${String((x as any).className || '').slice(0, 40)}${c.opacity !== '1' ? ` 透明${c.opacity}` : ''}${c.visibility !== 'visible' ? ' 隱藏' : ''}`; });
              const an = document.getAnimations().filter(a => a.playState === 'running').slice(0, 8).map(a => `${(a as any).animationName || (a as any).transitionProperty || '動畫'}@${String(((a.effect as KeyframeEffect)?.target as any)?.className ?? '').slice(0, 30)}/${Math.round(Number(a.currentTime) || 0)}ms`); who = `最上面 ${el.join(' > ')}｜動畫 ${an.join('、') || '沒有'}`; } }
          await sleep(2000);
          const cv = [...document.querySelectorAll<HTMLCanvasElement>('[data-creative-stage] canvas')].map(x => x.getBoundingClientRect()).filter(r => r.width > 50).sort((x, y) => y.width * y.height - x.width * x.height)[0];
          const r = await eye.eyeStop({ rects: [[cv.left + cv.width * .06, cv.top + cv.height * .3, cv.width * .28, cv.height * .4], [cv.left + cv.width * .7, cv.top, cv.width * .3, cv.height], [innerWidth / 2 - 28, innerHeight / 2 - 40, 56, 90]] });
          /* 網頁說收掉了，螢幕上還會留載入動畫一兩格（看得到轉圈）：那幾張不算 */
          const after = (r.shots as number[][]).filter(s => s[0] >= lift && !(s[0] < lift + 200 && s[1] >= 97 && s[5] < 97)), black = after.filter(s => s[1] >= 80), lastBlack = black.length ? Math.round(black[black.length - 1][0] - lift) : 0;
          const side = after.filter(s => s[4] > 25), lastSide = side.length ? Math.round(side[side.length - 1][0] - lift) : 0;   // 右邊那一塊跟最後的樣子差很多＝色塊還沒出來
          const good = after.length > 10 && !black.length && !side.length, line = `${name}：收掉載入動畫後，螢幕上影片區黑到第 ${lastBlack}ms（${black.length} 張）、旁邊色塊到第 ${lastSide}ms 才對（${side.length} 張），共看 ${after.length} 張；開頭 ${after.slice(0, 8).map(s => `${Math.round(s[0] - lift)}:${s[1]}/${s[4]}`).join(' ')}`;
          note(`看螢幕 細節 ${name}${old ? '（舊）' : ''}：網頁卡住（第幾 ms、多久）${tick.join(',') || '沒有'}；全程 影片黑%/色塊差/轉圈處黑% ${(r.shots as number[][]).filter(s => s[0] > lift - 500 && s[0] < lift + 1200).map(s => `${Math.round(s[0] - lift)}:${s[1]}/${s[4]}/${s[5]}`).join(' ')}`); if (name === '一般影片') note(`看螢幕 細節 ${who}`);
          if (!old && !good) ok = false; const mark = old ? '舊做法' : good ? '✓' : '✗'; out.push(`${mark} ${line}`); note(`看螢幕 ${mark} ${line}`);
        } catch (e: any) { if (!old) ok = false; out.push(`✗ ${name} 出錯：${String(e?.message ?? e)}`); note(`看螢幕 ✗ ${name} 出錯：${String(e?.message ?? e)}`); await eye.eyeStop({ rects: [] }).catch(() => {}); }
        finally { delete (window as any).__abaiQANoStageCheck; await quiet(false); await backHome(); await sleep(800); }
      }
      return { ok, detail: out.join('；') };
    } },
    { id: 'videoFormats', name: '各種格式的影片導入：都不黑、聲音不搶先、存檔開頭也不黑', run: async (): Promise<StepOut> => {
      const list: { name: string; path: string }[] = ((await (qa as any)?.assets?.({ folder: 'formats' }))?.items ?? []).filter((x: any) => /\.(mov|mp4|m4v)$/i.test(x.name));
      if (!list.length) return { ok: true, detail: '沒有各種格式的測試影片（qa-assets/formats），這次沒測' };
      const out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`影片格式 ${good ? '✓' : '✗'} ${text}`); };
      const { importBlackWatch } = await import('./nativeQAVideoGrab'), { registerPlugin } = await import('@capacitor/core'), { fileSrc } = await import('./nativeBridge'), vw = registerPlugin<any>('VideoWriter');
      const darkAt = async (path: string, time: number) => {   // 存影片時讀到的那一格：暗點佔多少
        const o = await vw.frameOpen({ path, maxSide: 480 });
        try { const r = await vw.frameAt({ id: o.id, time }), bmp = await createImageBitmap(await (await fetch(fileSrc(r.path))).blob()), c = document.createElement('canvas'); c.width = c.height = 12;
          const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bmp, 0, 0, 12, 12); bmp.close(); const d = g.getImageData(0, 0, 12, 12).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] <= 90) n++; return n / 144; }
        finally { await vw.frameClose({ id: o.id }).catch(() => {}); }
      };
      for (const a of list) {
        const file = nativeVideoFile({ path: a.path, name: a.name, type: /\.mov$/i.test(a.name) ? 'video/quicktime' : 'video/mp4' }), fade = /fade/.test(a.name), mute = /noaudio/.test(a.name);
        await quiet(true); (window as any).__abaiQAFiles = () => [file];
        try { crumb(`影片格式：${a.name}`); const dark = await darkAt(a.path, 0), t0 = performance.now(); enterTool(TOOL_ENTRY.collage)(); const r = await importBlackWatch(t0);
          const line = `${a.name}：${r.lift}ms 收掉載入動畫、${r.seen}ms 看到畫面、${r.play}ms 開始播，黑的 ${r.black}／${r.frames} 格，搶先出聲 ${r.early} 次、${r.heard}ms 有聲音，存檔第 0 秒暗點 ${Math.round(dark * 100)}%`;
          judge(r.played && r.early === 0 && (mute || r.heard > 0) && (fade || (r.seen > 0 && r.black === 0 && dark < 0.8)), fade ? `（內容本來就從黑淡入）${line}` : line);
        } catch (e: any) { judge(false, `${a.name} 出錯：${String(e?.message ?? e)}`); }
        finally { await quiet(false); await backHome(); await sleep(800); }
      }
      const gone = await (qa as any).clearFormats?.(); note(`影片格式 測試影片已從手機刪掉 ${gone?.removed ?? '?'} 支`);
      return { ok, detail: out.join('；') };
    } },
    { id: 'collageVideos', name: '創意拼圖多支影片：一進來就有畫面、全部一起播、不卡、有縮圖、刪除立刻反應', run: async (): Promise<StepOut> => {
      await quiet(true);   // 白屏監看每 0.1 秒截一次整個畫面、每次卡 40～55ms：量影片時先停
      const out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`多支影片 ${good ? '✓' : '✗'} ${text}`); };
      const files = await soundClips(3); (window as any).__abaiQAFiles = () => files; const leftVideos = watchVideos();
      const idle = await idleFrames(); note(`多支影片 進去之前（主頁、什麼都沒播）：${idle}`);
      const lum = (src: CanvasImageSource, w: number, h: number) => { const c = document.createElement('canvas'); c.width = c.height = 12; const g = c.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(src, w * .3, h * .3, w * .4, h * .4, 0, 0, 12, 12); const d = g.getImageData(0, 0, 12, 12).data; let l = 0; for (let i = 0; i < d.length; i += 4) l += d[i] + d[i + 1] + d[i + 2]; return l / 144 / 3; };
      const stageCanvas = () => [...document.querySelectorAll<HTMLCanvasElement>('[data-creative-stage] canvas')].filter(c => c.width > 200 && visible(c)).sort((x, y) => y.width * y.height - x.width * x.height)[0] ?? null;
      const vids = () => [...document.querySelectorAll<HTMLVideoElement>('[data-abai-video-stage] video')].filter(v => v.src || v.currentSrc);
      try {
        crumb('多支影片：導入');
        const t0 = performance.now(); enterTool(TOOL_ENTRY.collage)();
        /* 從按下去到看到畫面：「讀取中」收掉之後，不可以有任何一格是黑的 */
        let seen = 0, blackMs = 0, last = performance.now(), covered = true, lines: string[] = [];
        await waitFor(() => document.querySelector('[data-creative-stage]'), 20000, '拼圖打開');
        for (;;) {
          await nextFrame(); const n = performance.now(), dt = n - last; last = n;
          const cover = !!document.querySelector('[data-import-spinner]'), c = stageCanvas();
          if (cover) { covered = true; if (n - t0 > 30000) break; continue; }
          if (covered) { covered = false; lines.push(`${Math.round(n - t0)}ms 收掉讀取中`); }
          const l = c ? lum(c, c.width, c.height) : 0;
          if (l < 14) { blackMs += dt; if (n - t0 > 30000) break; continue; }
          if (!seen) { seen = n; lines.push(`${Math.round(n - t0)}ms 看到畫面`); }
          if (n - seen > 1200) break;
        }
        judge(!!seen && blackMs < 20, `導入：${lines.join('、') || '一直沒有畫面'}，中間黑了 ${Math.round(blackMs)}ms`);
        await waitFor(() => vids().length >= 3 && [...document.querySelectorAll('[data-creative-stage]')].length ? true : null, 15000, '三支影片都進來'); await sleep(1500);
        crumb('多支影片：播放');
        /* 每一格看一次：各走了幾秒、最久多久沒有新畫面（循環影片轉回開頭那一下也算在內） */
        const watch = async (ms: number) => { const list = vids(), t = list.map(v => v.currentTime), run = list.map(() => 0), moved = list.map(() => performance.now()), stuck = list.map(() => 0), where = list.map(() => 0), s0 = performance.now(); let on = true;
          list.forEach((v, i) => { const cb = () => { const n = performance.now(); if (n - moved[i] > stuck[i]) { stuck[i] = n - moved[i]; where[i] = v.currentTime; } moved[i] = n; if (on) (v as any).requestVideoFrameCallback?.(cb); }; (v as any).requestVideoFrameCallback?.(cb); });
          while (performance.now() - s0 < ms) { await nextFrame(); const n = performance.now();
            list.forEach((v, i) => { const c = v.currentTime, d = c - t[i]; if (n - moved[i] > stuck[i]) { stuck[i] = n - moved[i]; where[i] = c; } if (!d) return; run[i] += d >= -.05 ? Math.max(0, d) : d + (v.duration || 0); t[i] = c; }); }
          on = false;
          return { list, run, stuck, where, sec: (performance.now() - s0) / 1000 }; };
        const w = await watch(7000), going = w.run.filter((r, i) => r > w.sec * .8 && w.stuck[i] < ((window as any).__qaDry ? 700 : 110)).length;
        judge(going === w.list.length, `同時播放：${going}／${w.list.length} 支在動（${w.sec.toFixed(1)} 秒內各走 ${w.run.map(r => r.toFixed(1)).join('、')} 秒；最久沒有新畫面 ${w.stuck.map((x, i) => `${Math.round(x)}ms（在 ${w.where[i].toFixed(1)} 秒）`).join('、')}）`);
        const snd = await previewAudioState(); if (snd.length || !(window as any).__qaDry) judge(snd.length === w.list.length && snd.every(x => x.playing && Math.abs(x.drift) < .1), `聲音：${snd.filter(x => x.playing).length}／${snd.length} 支有出聲，跟畫面差 ${snd.map(x => `${Math.round(x.drift * 1000)}ms`).join('、')}`);
        /* 接成連續的那一份：第二輪的畫面要跟第一輪同一個時間點一模一樣（沒有接錯、沒有黑格） */
        { const { loopOf, setRawTime } = await import('./videoLoop'), made = w.list.filter(v => loopOf(v)), diffs: number[] = [], cv = document.createElement('canvas'); cv.width = 54; cv.height = 96; const g = cv.getContext('2d', { willReadFrequently: true })!;
          const at = async (v: HTMLVideoElement, t: number) => { v.pause(); await new Promise<void>(ok => { const go = () => { v.removeEventListener('seeked', go); ok(); }; v.addEventListener('seeked', go); setTimeout(go, 1500); setRawTime(v, t); });
            /* 「跳到了」的通知有時比畫面早：等到連續兩次拿到同一張才算數 */
            let last = '', same = 0; for (let i = 0; i < 12 && same < 2; i++) { await sleep(80); g.drawImage(v, 0, 0, 54, 96); const d = g.getImageData(0, 0, 54, 96).data; let h = 0; for (let j = 0; j < d.length; j += 7) h = (h * 31 + d[j]) | 0; same = String(h) === last ? same + 1 : 0; last = String(h); } return g.getImageData(0, 0, 54, 96).data; };
          for (const v of made) { const l = loopOf(v)!; for (const t of [.05, 1.5]) { const a = await at(v, t), b = await at(v, l.period + t); let d = 0, sum = 0; for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { d += Math.abs(a[i + c] - b[i + c]); sum += b[i + c]; } diffs.push(sum ? d / (a.length * .75) : 255); } void v.play().catch(() => {}); }
          if (made.length || !(window as any).__qaDry) judge(made.length === w.list.length && diffs.every(d => d < 2), `轉回開頭不停頓：${made.length}／${w.list.length} 支接成連續，第二輪跟第一輪的畫面差 ${diffs.map(d => d.toFixed(1)).join('、')}`); await sleep(600); }
        /* 播放時的流暢度：螢幕每格間隔 */
        { const gaps: number[] = []; let p = await nextFrame().then(() => performance.now()); const e = p + 3000; while (p < e) { await nextFrame(); const n = performance.now(); gaps.push(n - p); p = n; }
          const q = [...gaps].sort((x, y) => x - y), med = q[q.length >> 1], p90 = q[Math.floor(q.length * .9)], worst = q[q.length - 1];
          judge(med <= 18.5 && p90 <= 25, `播放時每格 中位 ${med.toFixed(1)}ms、p90 ${p90.toFixed(1)}ms、最慢 ${worst.toFixed(0)}ms（約 ${Math.round(1000 * gaps.length / gaps.reduce((x, y) => x + y, 0))} 格）；${await phoneHealth()}；進去之前主頁：${idle}`); }
        console.log('PROFCUT 多支影片播放');
        { const { paintBreakdown, paintTrace, playLab } = await import('./nativeQAVideoGrab'), t = await paintBreakdown(); out.push(t); note('多支影片 ' + t); for (const r of await playLab(vids(), s => note('多支影片 拆開 ' + s), stageCanvas)) out.push(r); vids().forEach(v => { void v.play().catch(() => {}); }); const steps = await paintTrace(); out.push(steps[0]); { const { videoPathLog } = await import('./videoFrameGL'), l = videoPathLog.slice(-3); note('多支影片 影格走哪條：' + l.join('；')); if (!(window as any).__qaDry) judge(l.length > 0 && l.every(x => x.includes('用顯示卡')), `影格用顯示卡搬、顏色跟原本一樣：${l.join('；') || '沒有紀錄'}`); } for (const r of steps) note('多支影片 每步 ' + r); }
        crumb('多支影片：縮圖');
        const edit = document.querySelector<HTMLElement>('[aria-label="編輯"]'); if (edit) { click(edit); await sleep(600); }
        for (const [tab, sel] of [['濾鏡', '[data-lut-card]'], ['特效', '[data-fx-card]']] as const) {
          await tapText(new RegExp(`^${tab}$`)); await sleep(2500);
          const cards = [...document.querySelectorAll<HTMLElement>(sel)].filter(visible).slice(0, 6), ls: number[] = [];
          for (const c of cards) { const m = c.querySelector<HTMLImageElement | HTMLCanvasElement>('canvas,img'); const mw = m instanceof HTMLImageElement ? m.naturalWidth : m?.width ?? 0, mh = m instanceof HTMLImageElement ? m.naturalHeight : m?.height ?? 0; ls.push(m && mw > 1 ? lum(m, mw, mh) : 0); }
          judge(cards.length > 2 && ls.every(l => l > 14), `${tab}縮圖：${ls.filter(l => l > 14).length}／${cards.length} 張有畫面`);
        }
        crumb('多支影片：刪除');
        const del = await waitFor(() => document.querySelector<HTMLButtonElement>('button[title="刪除"]'), 5000, '刪除鍵').catch(() => null);
        if (!del) judge(false, '找不到刪除鍵');
        else { console.log('PROFCUT 刪除之前'); await sleep(300); const t = performance.now(); click(del); const sync = performance.now() - t; while (document.body.contains(del) && performance.now() - t < 3000) await nextFrame();
          const gone = performance.now() - t; await nextFrame(); await nextFrame(); const shown = performance.now() - t; judge(shown < 100, `刪除：按下那一刻 ${sync.toFixed(0)}ms、${gone.toFixed(0)}ms 反應、${shown.toFixed(0)}ms 上屏`); console.log('PROFCUT 刪除'); }
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); }
      finally { await quiet(false); await backHome(); await sleep(1600); const left = leftVideos(); judge(!left.n, left.text); }
      return { ok, detail: out.join('；') };
    } },
    /* 12/25 第五十八輪（使用者：放了影片後縮放時每個東西都錯位、播放一格一格、拖動縮放很卡；編輯完創意拼圖回主頁點工具很慢才開相簿）：
       ① 照片當底＋照片＋影片、② 影片當底＋照片＋影片（60 格的影片），邊播邊縮放、拖動，看三件事：
          照片跟影片是不是同一層（不同層就會錯位）、螢幕每格間隔、影片的新畫面有沒有都畫上去；
       ② 回主頁馬上點工具，量相簿多久滑出來；再量一次「相簿往下滑過很多張」之後（以前第一屏的縮圖會被擠掉、空等 0.6 秒） */
    { id: 'videoMixMove', name: '照片加影片：邊播邊縮放、拖動不錯位不卡；回主頁點工具馬上開相簿', run: async (): Promise<StepOut> => {
      await quiet(true);
      const g = globalThis as any, dry = !!(window as any).__qaDry, out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`照片加影片 ${good ? '✓' : '✗'} ${text}`); };
      const canvas = () => [...document.querySelectorAll<HTMLCanvasElement>('[data-creative-stage] canvas')].filter(c => c.width > 200 && visible(c)).sort((x, y) => y.width * y.height - x.width * x.height)[0] ?? null;
      const vids = () => [...document.querySelectorAll<HTMLVideoElement>('[data-abai-video-stage] video')].filter(v => v.src || v.currentSrc);
      const pe = (type: string, id: number, x: number, y: number) => canvas()?.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerType: 'touch', pointerId: id, isPrimary: id === 71 }));
      const layerOn = () => !!g.__abaiLayerState?.active;
      /** 做 act 的同時量：螢幕每格間隔、影片送出幾張新畫面、我們畫了幾次、每次多久 */
      const watch = async (name: string, act: () => Promise<void>, tail = 0) => {
        const list = vids(), cost: number[] = [], gaps: number[] = [], layer = { on: 0, n: 0 }; let on = true, fresh = 0;
        list.forEach(v => { const cb = () => { fresh++; if (on) (v as any).requestVideoFrameCallback?.(cb); }; (v as any).requestVideoFrameCallback?.(cb); });
        g.__abaiPaintCost = cost; const t0 = performance.now();
        const clock = (async () => { let p = await nextFrame().then(() => performance.now()); while (on) { await nextFrame(); const n = performance.now(); gaps.push(n - p); p = n; layer.n++; if (layerOn()) layer.on++; } })();
        try { await act(); if (tail) await sleep(tail); } finally { on = false; await clock; g.__abaiPaintCost = null; }
        const sec = (performance.now() - t0) / 1000, q = [...gaps].sort((a, b) => a - b), med = q[q.length >> 1], p90 = q[Math.floor(q.length * .9)], worst = q[q.length - 1], c = [...cost].sort((a, b) => a - b);
        const text = `${name}：每格 中位 ${med.toFixed(1)}、p90 ${p90.toFixed(1)}、最慢 ${worst.toFixed(0)}ms；影片新畫面 ${(fresh / sec / Math.max(1, list.length)).toFixed(0)} 張／秒／支、重畫 ${(cost.length / sec).toFixed(0)} 次／秒、每次 中位 ${(c[c.length >> 1] ?? 0).toFixed(1)}／p90 ${(c[Math.floor(c.length * .9)] ?? 0).toFixed(1)}ms；照片跟影片${layer.on ? `有 ${layer.on}／${layer.n} 格分兩層` : '同一層'}`;
        judge(!layer.on && med <= 18.5 && p90 <= (dry ? 40 : 25) && worst <= 90, text);
      };
      const scene = async (name: string, files: File[]) => {
        crumb(`照片加影片：${name}`); (window as any).__abaiQAFiles = () => files; enterTool(TOOL_ENTRY.collage)();
        const nVid = files.filter(f => /video|mp4/.test(f.type + f.name)).length;
        await waitFor(() => document.querySelector('[data-creative-stage]') && !document.querySelector('[data-import-spinner]') && vids().length >= nVid && canvas() ? true : null, 40000, '拼圖打開'); await sleep(2500);
        /* 點空白處：取消選取，兩指才是縮放整張 */
        const st = document.querySelector<HTMLElement>('[data-creative-stage]')!.getBoundingClientRect(); const cx = st.left + st.width / 2, cy = st.top + st.height / 2;
        const blank = async () => { pe('pointerdown', 71, cx, st.top + 3); await nextFrame(); pe('pointerup', 71, cx, st.top + 3); await sleep(500); };
        await blank(); note(`照片加影片 ${name}：原生照片層 ${layerOn() ? '開' : `關（${g.__abaiLayerWhy ?? ''}）`}`);
        await watch(`${name} 只播放`, async () => { await sleep(3000); });
        const pinch = async (a: number, b: number, n: number) => { pe('pointerdown', 71, cx - a, cy); await nextFrame(); pe('pointerdown', 72, cx + a, cy); await nextFrame();
          for (let i = 1; i <= n; i++) { const d = a + (b - a) * i / n; pe('pointermove', 71, cx - d, cy); pe('pointermove', 72, cx + d, cy); await nextFrame(); }
          pe('pointerup', 72, cx + b, cy); pe('pointerup', 71, cx - b, cy); };
        const k0 = +(g.__abaiViewT?.()?.k ?? 1); await watch(`${name} 放大`, () => pinch(50, 150, 40), 500); const k1 = +(g.__abaiViewT?.()?.k ?? 1);
        judge(k1 > k0 * 1.5, `${name}：真的放大了（${k0.toFixed(2)} → ${k1.toFixed(2)} 倍）`);
        await watch(`${name} 縮小`, () => pinch(150, 40, 40), 500); await sleep(600);
        /* 拖影片：點到它（選取框出現）再拖。影片物件放在畫面上的哪裡不固定，找幾個位置 */
        await blank(); const box = canvas()!.getBoundingClientRect(); let moved = false;
        for (const [fx, fy] of [[.5, .5], [.4, .6], [.6, .4], [.3, .3], [.7, .7]]) { const x = box.left + box.width * fx, y = box.top + box.height * fy; pe('pointerdown', 71, x, y); await nextFrame(); pe('pointerup', 71, x, y); await sleep(400);
          if (!document.querySelector('button[title="刪除"]')) continue; moved = true;
          await watch(`${name} 拖動`, async () => { pe('pointerdown', 71, x, y); await nextFrame(); for (let i = 1; i <= 60; i++) { pe('pointermove', 71, x + Math.sin(i / 8) * 60, y + Math.cos(i / 8) * 40 - 40); await nextFrame(); } pe('pointerup', 71, x, y); }); break; }
        if (!moved) out.push(`（${name}：點不到物件，拖動沒測到）`);
        note(`照片加影片 ${name}：${await phoneHealth()}`);
      };
      const press = async (label: string) => {
        delete (window as any).__abaiQAFiles; const b = findButton(TOOL_ENTRY.collage); if (!b) { judge(false, `${label}：找不到工具`); return; }
        const t = performance.now(); click(b); let host = 0, up = 0;
        while (performance.now() - t < 5000) { await nextFrame(); const s = document.querySelector<HTMLElement>('[data-gallery-sheet]'); if (!s) continue; host ||= performance.now() - t; if (s.getBoundingClientRect().top < innerHeight * .9) { up = performance.now() - t; break; } }
        judge(!!up && up < 250, `${label}：點下去 ${host ? host.toFixed(0) : '？'}ms 相簿建好、${up ? up.toFixed(0) : '超過 5000'}ms 開始滑出來`);
      };
      const shut = async () => { const s = document.querySelector<HTMLElement>('[data-gallery-sheet]'); if (!s) return; const c = [...s.querySelectorAll<HTMLElement>('button')].find(x => /返回|取消|關閉|close/i.test((x.getAttribute('aria-label') || '') + (x.textContent || ''))); if (c) click(c); await waitFor(() => !document.querySelector('[data-gallery-sheet]') ? true : null, 5000, '相簿關上').catch(() => null); await sleep(400); };
      try {
        const clips = await soundClips(2, 60), pics = await photos(2, { w: 3024, h: 4032 });
        await scene('照片當底', [...pics, ...clips]); await backHome(); await sleep(400);
        if (!dry) { await press('離開創意拼圖後馬上點工具'); await shut(); }
        /* 第五十九輪：影片一支一支收，全收完顯示卡環境要馬上關（4K 影片一張貼圖 32MB，以前要多等 5 秒） */
        { const { videoGlOpen } = await import('./videoFrameGL'), t = performance.now(); await waitFor(() => !vids().length ? true : null, 6000, '影片收完').catch(() => null); judge(!vids().length && !videoGlOpen(), `離開後影片剩 ${vids().length} 支（等了 ${Math.round(performance.now() - t)}ms）、影片用的顯示卡環境${videoGlOpen() ? '還開著' : '關了'}`); }
        await scene('影片當底', [clips[0], pics[0], clips[1]]); await backHome(); await sleep(1500);
        if (!dry) { await press('再點一次'); await sleep(900); const sc = document.querySelector<HTMLElement>('[data-gallery-sheet] .abg-scroll');
          if (sc) { for (let i = 0; i < 45; i++) { sc.scrollTop += 700; await sleep(110); } note(`照片加影片 相簿往下滑了 ${Math.round(sc.scrollTop)} 點`); }
          await shut(); await press('相簿往下滑過很多張之後再點'); await shut();
          /* 第五十九輪：剛存了一張新照片，還沒打開相簿就要在背景把新的第一屏備好（存一張合成測試圖） */
          const G = await import('./nativeGallery'), lib = await (await import('./nativePhotos')).nativePhotos(), { blobToNativeFile } = await import('./nativeImage'), n0 = G.galleryRewarms, top = G.cachedFirstPage('any')?.items[0]?.id;
          await lib!.save({ path: await blobToNativeFile(pics[0], 'jpg'), kind: 'photo' });
          await waitFor(() => G.galleryRewarms > n0 ? true : null, 12000, '背景重新備好第一屏').catch(() => null); await sleep(1200);
          const page = G.cachedFirstPage('any')?.items ?? [], ready = page.slice(0, G.FIRST_SCREEN).filter(a => G.isThumbDecoded(a.id)).length;
          judge(G.galleryRewarms > n0 && page[0]?.id !== top && ready === Math.min(G.FIRST_SCREEN, page.length), `存了新照片後：背景重新準備 ${G.galleryRewarms - n0} 次、第一張${page[0]?.id !== top ? '是新的' : '還是舊的'}、第一屏備好 ${ready} 張`);
          await press('剛存完新照片就點工具'); await shut(); }
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); }
      finally { await sleep(2200); /* 相簿關上 2 秒後才放縮圖，等它放完再量記憶體 */ await quiet(false); await shut().catch(() => null); await backHome(); await sleep(800); }
      return { ok, detail: out.join('；') };
    } },
    /* 只量、不判過不過：三支影片一起播時，手機上哪一種拿影格的方法最快（決定下一步怎麼改） */
    { id: 'videoGrab', name: '量測：影片的一格怎麼拿最快（三支一起播，八種做法）', run: async (): Promise<StepOut> => {
      const { videoGrabBench, videoColourAudit } = await import('./nativeQAVideoGrab'), files = await soundClips(3), urls = files.map(f => URL.createObjectURL(f));
      try { const tone = await videoColourAudit(urls, s => note('影片顏色 ' + s)), r = [...tone.map(x => x.line), ...await videoGrabBench(urls, s => note('拿影格 ' + s))]; return { ok: r.length > 0, detail: r.join('；') }; }
      finally { urls.forEach(u => URL.revokeObjectURL(u)); await sleep(500); }
    } },
    /* 12/25 iPhone 預設錄的是 HDR：網頁核心換算的顏色跟存檔差 7 階、而且每一格很貴 → 先轉一份跟存檔同一套顏色的預覽檔再播 */
    { id: 'hdrVideo', name: 'HDR 影片：第一格馬上出現、預覽跟存檔同一個顏色、多支一起播不卡', run: async (): Promise<StepOut> => {
      await quiet(true);   // 白屏監看每 0.1 秒截一次整個畫面、每次卡 40～55ms：量影片時先停
      const out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`HDR 影片 ${good ? '✓' : '✗'} ${text}`); };
      const { hdrVideoCheck } = await import('./nativeQAVideoGrab'), files: File[] = [], t0 = performance.now();
      { const { registerPlugin } = await import('@capacitor/core'), qa = registerPlugin<any>('ABAIQA'); for (let k = 0; k < 3; k++) files.push(nativeVideoFile({ path: (await qa.hdrClip({ seconds: 5, shift: k * 60 })).path, name: `hdr${k}.mp4`, type: 'video/mp4' })); }
      note(`HDR 影片 測試影片 ${files.length} 支，做了 ${Math.round(performance.now() - t0)}ms`);
      try { const { registerPlugin } = await import('@capacitor/core'), { nativePathOf } = await import('./nativeBridge'), r = await registerPlugin<any>('ABAIQA').hdrReads({ path: nativePathOf(URL.createObjectURL(files[0])) }), base = r.reads[0].px as number[];
        note(`HDR 影片 各種讀法跟存檔比：${r.reads.map((x: any) => `${x.name}（${x.tag}）${(x.px.reduce((t: number, p: number, i: number) => t + Math.abs(p - base[i]), 0) / base.length).toFixed(2)}`).join('、')}`); } catch (e: any) { note(`HDR 影片 讀法沒量到：${String(e?.message ?? e)}`); }
      const url = URL.createObjectURL(files[0]);
      try { crumb('HDR 影片：單支'); for (const r of await hdrVideoCheck(url, s => note('HDR 影片 單支 ' + s))) { if (!r.ok) ok = false; out.push(`${r.ok ? '✓' : '✗'} ${r.line}`); } } catch (e: any) { judge(false, `單支出錯：${String(e?.message ?? e)}`); } finally { URL.revokeObjectURL(url); }
      const leftVideos = watchVideos();
      (window as any).__abaiQAFiles = () => files; const { loopOf } = await import('./videoLoop');
      const vids = () => [...document.querySelectorAll<HTMLVideoElement>('[data-abai-video-stage] video')].filter(v => v.src || v.currentSrc);
      try {
        crumb('HDR 影片：三支進創意拼圖'); const t1 = performance.now(); enterTool(TOOL_ENTRY.collage)();
        await waitFor(() => document.querySelector('[data-creative-stage]') && !document.querySelector('[data-import-spinner]') && vids().length >= 3, 20000, '三支 HDR 進來'); const seen = performance.now() - t1;
        await waitFor(() => vids().every(v => loopOf(v) && v.currentTime > .1), 20000, '三支都開始播').catch(() => null); const all = performance.now() - t1;
        judge(vids().every(v => !!loopOf(v)) && all < 12000, `三支一起導入：${Math.round(seen)}ms 出現、${Math.round(all)}ms 全部開始播`); await sleep(1500);
        const gaps: number[] = []; let p = await nextFrame().then(() => performance.now()); const e = p + 4000; while (p < e) { await nextFrame(); const n = performance.now(); gaps.push(n - p); p = n; }
        const q = gaps.sort((x, y) => x - y), med = q[q.length >> 1], p90 = q[Math.floor(q.length * .9)];
        judge(med <= 18.5 && p90 <= 25, `播放時每格 中位 ${med.toFixed(1)}ms、p90 ${p90.toFixed(1)}ms、最慢 ${q[q.length - 1].toFixed(0)}ms`);
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); }
      finally { await quiet(false); await backHome(); await sleep(1600); const left = leftVideos(); judge(!left.n, left.text); }
      return { ok, detail: out.join('；') };
    } },
    /* 跨頁拼圖用同一套影片來源：畫面是 <video> 本人直接顯示，所以看「還沒有畫面時有沒有第一格頂著」 */
    { id: 'layoutVideos', name: '跨頁拼圖多支影片：一進來就有畫面、全部一起播、有聲音、不卡', run: async (): Promise<StepOut> => {
      await quiet(true);   // 白屏監看每 0.1 秒截一次整個畫面、每次卡 40～55ms：量影片時先停
      const out: string[] = []; let ok = true;
      const judge = (good: boolean, text: string) => { if (!good) ok = false; out.push(`${good ? '✓' : '✗'} ${text}`); note(`跨頁影片 ${good ? '✓' : '✗'} ${text}`); };
      const files = await soundClips(3); (window as any).__abaiQAFiles = () => files; const leftVideos = watchVideos();
      const vids = () => [...document.querySelectorAll<HTMLVideoElement>('#root video')].filter(v => (v.currentSrc || v.src) && visible(v));
      try {
        crumb('跨頁影片：導入'); const t0 = performance.now(); enterTool(TOOL_ENTRY.layout)();
        let first = 0, bare = 0; const t = () => performance.now() - t0;
        while (t() < 20000 && (!first || t() - first < 1500)) { await nextFrame(); if (document.querySelector('[data-import-spinner]')) continue; const list = vids(); if (list.length && !first) first = t();
          for (const v of list) if (!v.poster && v.readyState < 2) bare++; }
        judge(!!first && (!bare || !!(window as any).__qaDry), `導入：${first ? `${Math.round(first)}ms 出現` : '沒有出現'}，沒畫面可看的格數 ${bare}`);
        await waitFor(() => vids().length >= 3, 15000, '三支影片都進來'); await sleep(1500);
        const list = vids(), at = list.map(v => v.currentTime), run = list.map(() => 0), gaps: number[] = [], s0 = performance.now(); let p = s0;
        while (performance.now() - s0 < 5000) { await nextFrame(); const n = performance.now(); gaps.push(n - p); p = n; list.forEach((v, i) => { const d = v.currentTime - at[i]; run[i] += d >= -.05 ? Math.max(0, d) : d + (v.duration || 0); at[i] = v.currentTime; }); }
        const sec = (performance.now() - s0) / 1000, going = run.filter(r => r > sec * .75).length, q = gaps.sort((x, y) => x - y);
        judge(going === list.length, `同時播放：${going}／${list.length} 支在動（${sec.toFixed(1)} 秒內各走 ${run.map(r => r.toFixed(1)).join('、')} 秒）`);
        judge(q[q.length >> 1] <= 18.5 && q[Math.floor(q.length * .9)] <= 25, `播放時每格 中位 ${q[q.length >> 1].toFixed(1)}ms、p90 ${q[Math.floor(q.length * .9)].toFixed(1)}ms、最慢 ${q[q.length - 1].toFixed(0)}ms`);
        const snd = await previewAudioState(); if (snd.length || !(window as any).__qaDry) judge(snd.length === list.length && snd.every(x => x.playing && Math.abs(x.drift) < .1), `聲音：${snd.filter(x => x.playing).length}／${list.length} 支有出聲，跟畫面差 ${snd.map(x => `${Math.round(x.drift * 1000)}ms`).join('、')}`);
      } catch (e: any) { judge(false, `出錯：${String(e?.message ?? e)}`); }
      finally { await quiet(false); await backHome(); await sleep(1600); const left = leftVideos(); judge(!left.n, left.text); }
      return { ok, detail: out.join('；') };
    } },
    { id: 'deepBatch', name: '全面操作：批量修圖 3 張', run: explore(enterTool(TOOL_ENTRY.edit), () => photos(3, { mixed: true }), 80, { flowName: '流暢度：批量修圖' }) },
    { id: 'deepBeauty', name: '全面操作：人像', run: explore(enterTool(TOOL_ENTRY.beauty), () => photos(1), 60, { flowName: '流暢度：人像' }) },
    { id: 'deepMatch', name: '全面操作：仿色', run: explore(enterTool(TOOL_ENTRY.match), () => photos(2), 40, { flowName: '流暢度：仿色' }) },
    /* 12/24：「還有哪些預覽真的需要搬原生」用實機數字決定；藝術效果以前只測存檔，沒量過滑桿 */
    { id: 'deepArt', name: '全面操作：藝術效果', run: explore(enterTool(TOOL_ENTRY.art), () => photos(1), 40, { flowName: '流暢度：藝術效果' }) },
    { id: 'deepCollage', name: '全面操作：創意拼圖（排版、圖案、新增文字／圖形、特效）', run: explore(enterTool(TOOL_ENTRY.collage), () => photos(4), 140, { flowName: '流暢度：創意拼圖', stage: '[data-creative-stage]' }) },
    { id: 'deepEditCollage', name: '全面操作：編輯裡的拼圖', run: explore(pickInto('collage'), () => photos(5), 100, { flowName: '流暢度：編輯裡的拼圖', stage: '[data-creative-stage]' }) },
    { id: 'deepLayout', name: '全面操作：跨頁拼圖（頁面、新增、背景、動畫）', run: explore(enterTool(TOOL_ENTRY.layout), () => photos(4), 140, { flowName: '流暢度：跨頁拼圖', stage: 'canvas[data-layout-photo-surface], [data-layout-page] img, [data-floating-image], canvas[data-layout-base]', layoutProfile: true }) },
  ];
  /* 只跑某幾項（除錯用）：pro-1-編號:deep,flow ＝只跑 id 開頭是 deep 或 flow 的 */
  /* 指定這一版只跑哪幾項（桌面啟動檔每次都整套跑、又不能改它）：QA_FOCUS 有寫、而且還沒過期，就只跑這幾項。
     驗證完記得清空，過期也會自動失效 */
  const focus = !run.includes(':') && QA_FOCUS.only.length && Date.now() < Date.parse(QA_FOCUS.until) ? QA_FOCUS.only.join(',') : '';
  if (focus) note(`這一版指定只跑：${focus}（其他項目略過）`);
  const onlyRaw = ((run.split(':')[1] || focus) || '').split(',').filter(Boolean);
  const forceAll = onlyRaw.includes('all');
  const only = onlyRaw.filter(x => x !== 'all');
  const smartSkip = rounds === 1 && !only.length && !forceAll;
  /* CI 模擬器（12/6 總計畫 P2）：run 帶 heldci 時只判「按著 vs 放手」比對，流暢度只記錄不判（模擬器的速度沒有參考價值） */
  const heldOnly = run.includes('heldci');
  for (const test of ['layoutToneAudit', 'layoutToneWarmup']) {
    if (!only.includes(test)) continue;
    for (const optimized of [false, true]) steps.push({
      id: `${test}-${optimized ? 'candidate' : 'baseline'}`,
      name: `跨頁拼圖分段量測（${optimized ? '候選' : '基準'}）`,
      run: () => layoutPhotoSliders(optimized, test === 'layoutToneWarmup'),
    });
  }
  if (only.includes('layoutToneTransition')) steps.push({
    id: 'layoutToneTransition',
    name: '跨頁拼圖從原圖首次調整、與保留同一預覽再調整',
    run: () => layoutPhotoSliders(false, true, true),
  });
  if (only.includes('layoutToneExact')) {
    const snapshots = new Map<string, string>();
    let samples: File[] | undefined;
    for (const second of [false, true]) steps.push({
      id: `layoutToneExact-${second ? 'second' : 'first'}`,
      name: `跨頁拼圖原尺寸畫質與流暢度 A/B（第 ${second ? '2' : '1'} 組）`,
      run: async () => {
        const round = st.current?.round ?? 1;
        const optimized = round % 2 === 1 ? second : !second;
        const optimizedLabel = optimized ? '專用色表' : '基準';
        samples ??= await real(/^qa-f1-[1-5]\.jpg$/i, 4);
        if (samples.length !== 4) return { ok: false, detail: `需要 4 張指定實拍 JPG，目前 ${samples.length} 張` };
        const capture = async (name: string, slider: HTMLInputElement, photo: Element) => {
          const canvas = Array.from(photo.querySelectorAll('canvas')).reverse().find(c =>
            c.width > 1 && c.height > 1 && c.getBoundingClientRect().width > 0);
          if (!canvas) return `✗ ${name} 找不到調節後的預覽畫布`;
          const copy = document.createElement('canvas');
          const rect = canvas.getBoundingClientRect();
          try {
            copy.width = canvas.width; copy.height = canvas.height;
            const ctx = copy.getContext('2d', { colorSpace: 'display-p3' });
            if (!ctx) return `✗ ${name} 無法讀取預覽畫布`;
            ctx.drawImage(canvas, 0, 0);
            const pixels = ctx.getImageData(0, 0, copy.width, copy.height).data;
            if (!pixels[3] || !pixels[(pixels.length >>> 1) | 3]) return `✗ ${name} 預覽未讀到照片像素`;
            const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(pixels.buffer));
            const hex = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
            const key = `${round}|${name}`;
            const signature = `${slider.value}|${copy.width}×${copy.height}|${rect.x},${rect.y},${rect.width},${rect.height}|${hex}`;
            if (!second) { snapshots.set(key, signature); return `${name} 預覽 ${signature}`; }
            const same = snapshots.get(key) === signature;
            snapshots.delete(key);
            return `${same ? '✓' : '✗'} ${name} 預覽原尺寸像素、位置與滑桿值${same ? '一致' : '不同'}（${signature}）`;
          } finally { copy.width = copy.height = 1; }
        };
        const result = await layoutPhotoSliders(optimized, true, false, { files: samples, capture });
        return { ...result, detail: `${optimizedLabel}；${result.detail}` };
      },
    });
  }
  /* 平常的完整專業測試也跑（不用另外指定）：版面 9:16 大圖分塊存檔 */
  if (!only.length || only.includes('layout916')) steps.push({
    id: 'layout916', name: '跨頁拼圖：9:16 高解析度匯出',
    run: tool(TOOL_ENTRY.layout, () => photos(2, { w: 8064, h: 6048 }), /拼下一組/, 1, async () => {
      const openRatio = document.querySelector<HTMLElement>('[data-cross-ui="ratio"]'); if (openRatio) click(openRatio);
      const panel = await waitFor(() => document.querySelector('[data-page-ratio-panel]'), 5000, '比例面板');
      const pick = (label: string) => {
        const button = [...panel.querySelectorAll('button')].find(el => el.textContent?.trim() === label);
        if (!button) throw new Error('找不到比例：' + label);
        click(button);
      };
      pick('直式');
      await sleep(300);
      pick('9:16');
      await sleep(700);
    }),
  });
  if (only.includes('nativeComposeAudit')) steps.push({
    id: 'nativeComposeAudit', name: '單段影片合成：同作品 A/B',
    run: async () => {
      const f = [...await real(VIDEO_RE, 1), ...await real(PHOTO_RE, 1)];
      if (f.length !== 2) return { ok: false, detail: '需要一段影片和一張照片' };
      (window as any).__abaiQAFiles = () => f;
      const win = window as typeof window & { __abaiNativeCompositionQA?: { mode: 'baseline' | 'native'; used: boolean } };
      const details: string[] = [];
      let ok = true;
      try {
        enterTool(TOOL_ENTRY.collage)();
        await settle();
        for (const mode of ['baseline', 'native'] as const) {
          const audit = { mode, used: false };
          win.__abaiNativeCompositionQA = audit;
          const start = performance.now();
          const result = await saveAndCheckMedia(true);
          ok &&= result.ok && (mode === 'baseline' || audit.used);
          details.push(`${mode}：${result.detail}；${(performance.now() - start).toFixed(0)}ms；走 Metal：${audit.used}`);
          click(await waitFor(() => findButton(/繼續編輯/), 8000, '繼續編輯'));
          await sleep(800);
        }
        return { ok, detail: details.join('｜') };
      } finally {
        delete win.__abaiNativeCompositionQA;
        const cont = findButton(/繼續編輯/);
        if (cont) { click(cont); await sleep(700); }
        await backHome();
      }
    },
  });
  const productAuditId = ['nativeComposeProduct', 'nativeComposeJPEG', 'nativeComposePixels', 'nativeComposeRepeat', 'nativeComposeRepeatFull', 'nativeComposeRepeatRelease'].find(id => only.includes(id));
  if (productAuditId) steps.push({
    id: productAuditId, name: '單段影片合成：正式入口和回退',
    run: async () => {
      const win = window as typeof window & {
        __abaiNativeCompositionQA?: { mode: 'product' | 'product-baseline' | 'product-jpeg' | 'product-repeat'; used: boolean; capture?: boolean; compareRepeat?: boolean };
      };
      const compareRepeat = productAuditId === 'nativeComposeRepeat' || productAuditId === 'nativeComposeRepeatFull';
      const capture = productAuditId === 'nativeComposePixels' || productAuditId === 'nativeComposeRepeat';
      const releaseRepeat = productAuditId === 'nativeComposeRepeatRelease';
      const fixtures = releaseRepeat ? [
        { name: 'ABAI-QA-SDR-tone.mp4', modes: ['product-repeat'] },
        { name: 'ABAI-QA-HLG-tone.mov', modes: ['product-repeat'] },
      ] as const : compareRepeat || capture ? [{ name: 'ABAI-QA-SDR-tone.mp4', modes: ['product-baseline', compareRepeat ? 'product-repeat' : 'product-jpeg'] }] as const
        : productAuditId === 'nativeComposeJPEG' ? [{ name: 'ABAI-QA-SDR-tone.mp4', modes: ['product-jpeg'] }] as const : [
        { name: 'ABAI-QA-SDR-tone.mp4', modes: ['product-baseline', 'product'] },
        { name: 'ABAI-QA-HLG-tone.mov', modes: ['product'] },
      ] as const;
      const details: string[] = [];
      let ok = true;
      for (const { name, modes } of fixtures) {
        const asset = (await assets()).find(a => a.name === name);
        if (!asset) return { ok: false, detail: `缺少 ${name}` };
        const video = await asFile(asset);
        (window as any).__abaiQAFiles = () => [video];
        try {
          enterTool(TOOL_ENTRY.collage)();
          // Import selects the default layout once decoding finishes.
          await settle();
          const setting = await waitFor(() => document.querySelector<HTMLButtonElement>('[data-creative-tab="setting"]'), 10000, '排版分頁');
          click(setting);
          click(await waitFor(() => findButton(/^滿版$/), 5000, '滿版'));
          await waitFor(() => document.querySelector('[data-creative-texture][hidden]'), 5000, '套用滿版');
          for (const mode of modes) {
            const audit = { mode, used: false, capture, compareRepeat };
            win.__abaiNativeCompositionQA = audit;
            const start = performance.now();
            const result = await saveAndCheckMedia(true);
            const expected = mode !== 'product-baseline' && mode !== 'product-repeat' && name.endsWith('.mp4');
            ok &&= result.ok && result.detail.startsWith('影片 ') && audit.used === expected;
            details.push(`${name} ${mode}：${result.detail}；${(performance.now() - start).toFixed(0)}ms；走 Metal：${audit.used}`);
            click(await waitFor(() => findButton(/繼續編輯/), 8000, '繼續編輯'));
            await sleep(500);
          }
        } finally {
          delete win.__abaiNativeCompositionQA;
          const cont = findButton(/繼續編輯/);
          if (cont) { click(cont); await sleep(500); }
          await backHome();
        }
      }
      return { ok, detail: details.join('｜') };
    },
  });
  /* 12/7 G：有「呼吸」等動畫的影片作品也走原生合成（一個動畫循環每格畫全黑／全白兩張，之後每格影片由原生合成）。
     模擬器沒有影片素材：先用原生編碼器做一段 4 秒的測試影片（會動的漸層＋方塊）。同一個作品先照網頁逐格存、再走原生存，
     兩支成品在同幾個時間點縮成 32×32 逐點比（都是有損壓縮，門檻平均 4、最大 40），原生那次一定要真的走到原生合成 */
  /* 12/7 使用者：這一系列改動專業測試時全部都要測到 —— 不指定項目的完整測試也跑 */
  if (!only.length || only.includes('nativeComposeAnim')) steps.push({ id: 'nativeComposeAnim', name: '影片原生合成：有動畫（呼吸）的作品',
    run: async () => {
      const win = window as typeof window & { __abaiNativeCompositionQA?: { mode: 'product' | 'product-baseline'; used: boolean; oneCycle?: boolean } };
      type VW = { begin(o: object): Promise<{ id: number }>; append(o: { id: number; index: number; data: string }): Promise<void>; finish(o: { id: number }): Promise<{ path: string }> };
      const vw = await nativePlugin<VW>('VideoWriter'); if (!vw) return { ok: false, detail: '沒有原生影片編碼器' };
      const W = 640, H = 360, N = 120, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
      const { id } = await vw.begin({ width: W, height: H, fps: 30, bitrate: 6_000_000, codec: 'h264' });
      for (let i = 0; i < N; i++) {
        const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, `hsl(${i * 3} 70% 40%)`); gr.addColorStop(1, `hsl(${i * 3 + 120} 70% 60%)`);
        g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = '#fff'; g.fillRect(40 + i * 4, 120, 80, 80);
        await vw.append({ id, index: i, data: c.toDataURL('image/jpeg', 0.92).split(',')[1] });
      }
      const { path } = await vw.finish({ id });
      const video = await nativeVideoFile({ path, name: 'ABAI-QA-anim.mp4', type: 'video/mp4' });
      (window as any).__abaiQAFiles = () => [video];
      const grabs: Uint8ClampedArray[][] = [], lines: string[] = []; let ok = true;
      try {
        enterTool(TOOL_ENTRY.collage)(); await settle(); await sleep(2500);
        for (const mode of ['product-baseline', 'product'] as const) {
          const audit = { mode, used: false, oneCycle: true }; win.__abaiNativeCompositionQA = audit;
          (globalThis as any).__abaiVideoFallback = '';
          const t0 = performance.now(); const r = await saveAndCheckMedia(true);
          lines.push(`${mode === 'product' ? '原生' : '網頁'}：${r.detail}；${((performance.now() - t0) / 1000).toFixed(1)} 秒${mode === 'product' ? `；走原生：${audit.used}${audit.used ? '' : `（原因：${(globalThis as any).__abaiVideoFallback || '沒記到'}）`}` : ''}`);
          /* 12/14：動畫不是整數格、又重複不到兩次 → 設計上就走網頁逐格（12/7 實測網頁比原生快：原生每格要網頁畫兩張）。
             這種照設計走網頁不算失敗（成品下面照樣逐秒比），其他原因沒走原生才算 */
          const byDesign = /有動畫（沒有整數格循環/.test(String((globalThis as any).__abaiVideoFallback || ''));
          if (!r.ok || (mode === 'product' && !audit.used && !byDesign)) ok = false;
          if (mode === 'product' && !audit.used && byDesign) lines.push('（照設計走網頁逐格：動畫不是整數格循環，網頁比較快）');
          const v = document.querySelector('[data-export-screen] video') as HTMLVideoElement | null; const shots: Uint8ClampedArray[] = [];
          if (v) { v.pause(); for (const t of [0.4, 1.3, 2.6, 3.5]) { v.currentTime = Math.min(t, Math.max(0, v.duration - 0.1)); await new Promise(res => { v.onseeked = res; setTimeout(res, 3000); }); await sleep(150);
            const k = document.createElement('canvas'); k.width = k.height = 32; const kg = k.getContext('2d')!; kg.drawImage(v, 0, 0, 32, 32); shots.push(kg.getImageData(0, 0, 32, 32).data);
            /* 12/7 CI：原生前 1 秒整張對不上（之後都一樣），另存 320 像素的那一格給人看差在哪（CI 會把 qa-held 上傳） */
            if (t < 2) try {
              const big = document.createElement('canvas'); big.width = big.height = 320; big.getContext('2d')!.drawImage(v, 0, 0, 320, 320);
              const { Filesystem, Directory } = await import('@capacitor/filesystem');
              await Filesystem.writeFile({ path: `qa-held/anim-${mode}-${t}.png`, data: big.toDataURL('image/png').split(',')[1], directory: Directory.Documents, recursive: true });
              big.width = big.height = 1;
            } catch { /* 存不了就算了 */ } } }
          grabs.push(shots);
          click(await waitFor(() => findButton(/繼續編輯/), 8000, '繼續編輯')); await sleep(800);
        }
        const [a, b] = grabs;
        if (a.length !== 4 || b.length !== 4) { ok = false; lines.push('讀不到成品畫面'); }
        else for (let k = 0; k < 4; k++) {
          let sum = 0, mx = 0; for (let i = 0; i < a[k].length; i += 4) { const d = (Math.abs(a[k][i] - b[k][i]) + Math.abs(a[k][i + 1] - b[k][i + 1]) + Math.abs(a[k][i + 2] - b[k][i + 2])) / 3; sum += d; mx = Math.max(mx, d); }
          const mean = sum / 1024, good = mean < 4 && mx < 40; if (!good) ok = false;
          lines.push(`${good ? '✓' : '✗'} 第 ${[0.4, 1.3, 2.6, 3.5][k]} 秒 網頁 vs 原生 平均差 ${mean.toFixed(2)}、最大 ${mx.toFixed(0)}`);
        }
      } finally { delete win.__abaiNativeCompositionQA; const cont = findButton(/繼續編輯/); if (cont) { click(cont); await sleep(500); } await backHome(); }
      return { ok, detail: lines.join('；') };
    } });
  if (only.some(id => id.startsWith('globalTileAudit'))) for (const mode of ['pixels', 'speed'] as const) {
    steps.push({ id: 'globalTileAudit-' + mode, name: '整體濾鏡局部更新：' + mode,
      run: async () => {
        const audit = { enabled: true, checked: 0, mismatch: mode === 'pixels' ? 0 : -1, outputMismatch: 0, outputChecked: false, tiles: 0, scissor: true, clipped: 0, workerTune: true, workerFrames: 0, firstDraw: 0, firstSubmitted: 0, trial: 0, phases: mode === 'speed' ? [] as number[][] : undefined, resident: true, residentFrames: 0, rasterWeights: undefined as unknown, warmMs: mode === 'speed' ? [] as number[] : undefined, residentFirst: mode === 'speed' ? [] as number[] : undefined, workerFirst: mode === 'speed' ? [] as number[] : undefined, residentDiffs: [] as { changed: number; large: number; max: number; pixels: number; meanDE: number; withinOne: number; borderMax: number; sampleMode: number; stageError?: number[] }[] };
        const images: { path: string; data: string }[] = [];
        const saveVisualPair = mode === 'pixels' ? (legacy: HTMLCanvasElement, resident: HTMLCanvasElement, x: number, y: number) => {
          if (images.length >= 8) return;
          const pair = images.length / 4 + 1;
          const tile = document.createElement('canvas');
          const context = tile.getContext('2d')!;
          try {
            for (const [name, source] of [['legacy', legacy], ['resident', resident]] as const) {
              const size = Math.min(1, 640 / Math.max(source.width, source.height));
              tile.width = Math.round(source.width * size); tile.height = Math.round(source.height * size);
              context.drawImage(source, 0, 0, tile.width, tile.height);
              images.push({ path: `f1-visual-${pair}-${name}-view.png`, data: tile.toDataURL('image/png').split(',')[1] });
              tile.width = Math.min(416, source.width); tile.height = Math.min(280, source.height);
              const sx = Math.max(0, Math.min(source.width-tile.width, x-Math.floor(tile.width/2)));
              const sy = Math.max(0, Math.min(source.height-tile.height, y-Math.floor(tile.height/2)));
              context.drawImage(source, sx, sy, tile.width, tile.height, 0, 0, tile.width, tile.height);
              images.push({ path: `f1-visual-${pair}-${name}-seam.png`, data: tile.toDataURL('image/png').split(',')[1] });
            }
          } finally { tile.width = tile.height = 1; }
        } : undefined;
        const win = window as typeof window & { __abaiGlobalTileQA?: typeof audit & { saveVisualPair?: typeof saveVisualPair } };
        win.__abaiGlobalTileQA = Object.assign(audit, { saveVisualPair });
        try {
          const result = await photoTune(pickInto('collage'), true, false, mode === 'speed')();
          if (images.length) {
            const { Filesystem, Directory } = await import('@capacitor/filesystem');
            for (const image of images) await Filesystem.writeFile({ ...image, directory: Directory.Documents });
          }
          return { ...result, ok: (mode === 'pixels' ? images.length === 8 : result.ok && audit.residentFrames > 120),
            detail: `${result.detail}；視覺比對產物 ${images.length} 張，等待人工比對` + `；實際取樣模型 ${JSON.stringify(audit.rasterWeights ?? null)}；局部繪製 ${audit.tiles} 格，同色域剪裁 ${audit.clipped} 格，背景查表 ${audit.workerFrames} 格，像素比較 ${audit.checked} 次，差異 ${audit.mismatch}，濾鏡後 ${audit.outputChecked ? audit.outputMismatch : '未讀取'}；冷啟準備 ${audit.warmMs?.map(ms => ms.toFixed(0)).join('/') || '未執行'}ms；常駐 GPU ${audit.residentFrames} 格，成品比對 ${JSON.stringify(audit.residentDiffs)}` };
        } finally { delete win.__abaiGlobalTileQA; }
      },
    });
  }
  if (only.includes('realF1Acceptance')) {
    const hashes = new Map<string, string>();
    for (const candidate of [false, true]) steps.push({
      id: `realF1Acceptance-${candidate ? 'candidate' : 'legacy'}`,
      name: `真實照片 F1／放手前後與 PNG 匯出（${candidate ? '候選' : '基準'}）`,
      run: async () => {
        const chosen = (await assets()).filter(a => /^qa-f1-[1-5]\.jpg$/i.test(a.name));
        if (chosen.length !== 5) return { ok: false, detail: `需要 5 張實拍 JPG，目前 ${chosen.length} 張` };
        const f: File[] = [];
        for (const a of chosen) f.push(await asFile(a));
        const round = st.current?.round ?? 1;
        let stage: (() => { canvas: HTMLCanvasElement; overlay: boolean }) | undefined;
        let hash = '', size = 0;
        const frames: { path: string; data: string }[] = [];
        const captured: string[] = [];
        const audit = {
          forceLegacy: !candidate, enabled: false, scissor: false, workerTune: candidate, resident: false,
          checked: 0, mismatch: -1, outputMismatch: 0, outputChecked: false, tiles: 0, clipped: 0,
          workerFrames: 0, firstDraw: 0, firstSubmitted: 0, trial: 0, residentFrames: 0,
          residentDiffs: [], warmMs: [] as number[], workerFirst: [] as number[], residentFirst: [] as number[],
          recordStage(next: typeof stage) { stage = next; },
          async inspectExport(url: string) {
            const blob = await (await fetch(url)).blob();
            size = blob.size;
            const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
            hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
          },
        };
        const win = window as Window & { __abaiGlobalTileQA?: typeof audit };
        win.__abaiGlobalTileQA = audit;
        const capture = (phase: 'held' | 'release' | 'settled', tool: string) => {
          if (!stage) return;
          const frame = stage();
          if (phase === 'held' && !frame.overlay || phase === 'settled' && frame.overlay) return;
          const bitmap = document.createElement('canvas');
          try {
            const source = frame.canvas;
            const ratio = Math.min(1, 720 / Math.max(source.width, source.height));
            bitmap.width = Math.round(source.width * ratio);
            bitmap.height = Math.round(source.height * ratio);
            bitmap.getContext('2d')!.drawImage(source, 0, 0, bitmap.width, bitmap.height);
            frames.push({ path: `f1-release-${round}-${candidate ? 'candidate' : 'legacy'}-${tool}-${phase}.png`, data: bitmap.toDataURL('image/png').split(',')[1] });
            captured.push(`${tool}/${phase} ${source.width}×${source.height}`);
          } finally { bitmap.width = bitmap.height = 1; }
        };
        try {
          const result = await photoTune(pickInto('collage'), true, false, candidate, {
            files: f,
            capture,
            export: async () => {
              const result = await saveAndCheckMedia(false);
              if (!candidate && hash) hashes.set(String(round), hash);
              const baseline = hashes.get(String(round));
              const exact = !!hash && (!candidate || baseline === hash);
              return { ok: result.ok && exact,
                detail: `${result.detail}，原始檔 ${size} bytes，SHA-256 ${hash || '無'}${candidate ? `，與基準${exact ? '完全相同' : '不同'}` : ''}` };
            },
          })();
          if (frames.length) {
            const { Filesystem, Directory } = await import('@capacitor/filesystem');
            for (const frame of frames) await Filesystem.writeFile({ ...frame, directory: Directory.Documents });
          }
          return { ...result, ok: frames.length === 9 && (candidate ? result.ok : !!hash),
            detail: `${result.detail}；實際釋放前後 ${captured.join('、') || '未擷取'}；常駐 GPU ${audit.residentFrames} 格` };
        } finally { delete win.__abaiGlobalTileQA; }
      },
    });
  }

  /* 平常的完整專業測試也跑：創意拼圖三張 RAW 套柔光後存檔、跨頁拼圖影片＋RAW 草稿（相簿裡素材不夠就略過） */
  if (!only.length || only.some(id => id.startsWith('rawAndVideoStress'))) {
    const rawAuditWindow = window as Window & { __abaiRawExportAudit?: {
      format: 'png' | 'jpg' | 'heic';
      inspectOriginal: InspectTiledOriginal;
    } };
    steps.push({
      id: 'rawAndVideoStress-collage', name: '創意拼圖：三張 RAW（套特效後匯出）',
      run: async () => {
        const sources = await real(RAW_RE, 3);
        if (sources.length !== 3) return { ok: true, skipped: true, detail: '手機相簿裡不到三張 RAW，略過' };
        stabilityLog(`壓力測試：RAW 壓測：讀好三張 RAW（${(await assets()).filter(a => RAW_RE.test(a.name)).slice(0, 3).map(a => ((a.size || 0) / 1048576).toFixed(1) + 'MB').join('、')}），開始導入`);
        const formats = ['png', 'jpg', 'heic'] as const;
        const format = formats[((st.current?.round ?? 1) - 1) % formats.length];
        let original = '';
        let originalPassed = false;
        rawAuditWindow.__abaiRawExportAudit = {
          format,
          async inspectOriginal(path, blob, expected) {
            const { nativeImageSize } = await import('./nativeImage');
            const size = await nativeImageSize(path);
            const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
            const box = String.fromCharCode(...head.subarray(4, 8));
            const brands: string[] = [];
            if (box === 'ftyp' && head.length >= 12) {
              const end = Math.min(head.length, new DataView(head.buffer).getUint32(0));
              brands.push(String.fromCharCode(...head.subarray(8, 12)));
              for (let offset = 16; offset + 4 <= end; offset += 4) {
                brands.push(String.fromCharCode(...head.subarray(offset, offset + 4)));
              }
            }
            const encodedFormat = head[0] === 0x89 && head[1] === 0x50 ? 'png' :
              head[0] === 0xff && head[1] === 0xd8 ? 'jpg' :
              box === 'ftyp' && brands.some(brand => /^hei[cfmxs]$/.test(brand)) ? 'heic' : 'unknown';
            originalPassed = encodedFormat === format && size?.width === expected.width && size.height === expected.height;
            original = `${encodedFormat.toUpperCase()} ${size ? `${size.width}×${size.height}` : '讀不到原檔尺寸'}`;
          },
        };
        try {
          const result = await tool(TOOL_ENTRY.collage, async () => sources, /拼下一張/, 1, async () => {
            note('RAW 壓測：照片已導入');
            const edit = await waitFor(() => document.querySelector<HTMLButtonElement>('[data-creative-tab="objedit"]'), 10000, '照片編輯頁');
            click(edit);
            await sleep(600);
            const photo = await waitFor(() => {
              const cell = document.querySelector<HTMLElement>('[data-photo-count="3"] [data-photo-cell="0"]');
              return cell && visible(cell) ? cell : null;
            }, 8000, '三張底圖的第一格');
            const selectPhoto = () => {
              const rect = photo.getBoundingClientRect();
              return tapAt(rect.left + rect.width / 2, rect.top + rect.height / 2);
            };
            /* 點第一張照片選起來；沒出現「特效」就再點（最多 4 次），每次都記下當時看得到的按鈕，等不到時知道卡在哪 */
            let fxButton: HTMLButtonElement | null = null;
            for (let attempt = 1; attempt <= 4 && !fxButton; attempt++) {
              await selectPhoto();
              const until = performance.now() + 2500;
              while (performance.now() < until && !(fxButton = findButton(/^特效$/))) await sleep(100);
              if (!fxButton) note(`RAW 壓測：第 ${attempt} 次點照片後沒有「特效」；看得到的按鈕：${buttons().filter(visible).map(b => (b.textContent || b.getAttribute('aria-label') || '').trim()).filter(Boolean).slice(0, 24).join('、')}`);
            }
            if (!fxButton) throw new Error('等不到：照片特效（點了 4 次照片）');
            click(fxButton);
            const glow = await waitFor(() => buttons().find(b => b.textContent?.trim() === '柔光'), 8000, '柔光卡片');
            note('RAW 壓測：即將套用柔光');
            click(glow);
            await waitFor(() => glow.getAttribute('aria-pressed') === 'true', 5000, '柔光卡片選中');
            await sleep(800);
            note(`RAW 壓測：柔光已套用，即將儲存 ${format.toUpperCase()}`);
          })();
          return { ok: result.ok && originalPassed, detail: `${result.detail}；原檔：${original || '未取得分塊成品'}` };
        } finally {
          delete rawAuditWindow.__abaiRawExportAudit;
        }
      },
    }, {
      id: 'rawAndVideoStress-draft', name: '跨頁拼圖：兩段影片與三張 RAW 草稿',
      run: async () => {
        const { hasDraft, loadDraft } = await import('./collageDraft');
        if (hasDraft()) return { ok: true, skipped: true, detail: '手機已有跨頁拼圖草稿，保留原作品' };
        const files = [...await real(VIDEO_RE, 2), ...await real(RAW_RE, 3)];
        if (files.length !== 5) return { ok: true, skipped: true, detail: '手機相簿裡沒有兩段影片和三張 RAW，略過' };
        (window as any).__abaiQAFiles = () => files;
        try {
          enterTool(TOOL_ENTRY.layout)();
          await settle();
          await waitFor(() => hasDraft(), 25000, '草稿儲存');
          const draft = await loadDraft();
          const layers = (draft?.floatingImages || []).filter(x => x.src);
          const vids = layers.filter(x => x.isVideo);
          const photos = layers.filter(x => !x.isVideo);
          if (vids.length !== 2 || photos.length !== 3) {
            return { ok: false, detail: `從草稿讀回 ${vids.length} 段影片與 ${photos.length} 張照片` };
          }
          for (const photo of photos) {
            const image = new Image(); image.src = photo.src;
            await Promise.race([image.decode(), sleep(8000).then(() => { throw Error('照片草稿解碼逾時'); })]);
            if (!image.naturalWidth) return { ok: false, detail: '草稿照片沒有像素' };
          }
          for (const video of vids) {
            const el = document.createElement('video');
            try {
              el.preload = 'metadata'; el.src = video.src; el.load();
              await waitFor(() => el.videoWidth > 0, 8000, '草稿影片的畫面尺寸');
            } finally { el.removeAttribute('src'); el.load(); }
          }
          return { ok: true, detail: '正常寫入草稿，從儲存讀回兩段影片、三張 RAW 的預覽；全部解碼成功' };
        } finally { await backHome(); }
      },
    });
  }
  steps.push(...shellSteps(only, memMB), ...zoomSteps({ sleep, settle, photos, enter: t => enterTool(TOOL_ENTRY[t])(), backHome, heldGrab, heldDiff }), ...rareSteps({ sleep, settle, photos, enter: t => enterTool(TOOL_ENTRY[t])(), backHome }), ...dotSteps({ sleep, settle, photos, enter: t => enterTool(TOOL_ENTRY[t])(), backHome }), ...crosspageSteps({ touchHeader: only.includes('touchHeader'), tapAt, sleep, settle, memMB, photos, recBegin, recEnd, backHomeQA: backHome, enterLayout: enterTool(TOOL_ENTRY.layout) }));
  if (only.includes('editorHotspots')) steps.push({ id: 'editorHotspots', name: '流暢度：修圖指定濾鏡與遮色片', run: editorHotspots });
  steps.splice(0, steps.length, ...protectOrder(steps, only.length ? steps.filter(x => only.some(o => selectsStep(x.id, o))) : steps));
  const total = steps.length * rounds;
  const realAsked = only.includes('realScreen');
  if (only.includes('hostRec')) {
    const qr = await nativePlugin<any>('ABAIQA').catch(() => null);
    (window as any).__abaiHostRec = !!(await Promise.resolve(qr?.recHost?.({ on: true })).catch(() => null))?.ok;
    if ((window as any).__abaiHostRec) {
      const cover = document.createElement('div'); cover.style.cssText = 'position:fixed;inset:0;background:#ff00ff;z-index:2147483647';
      document.body.appendChild(cover); await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      const cal = Date.now(); await sleep(4000); const to = Date.now(); cover.remove(); await qr.recHost({ cal, to }); await sleep(300);
    }
    note(`錄螢幕：${(window as any).__abaiHostRec ? '改由 Mac 截真螢幕，手機不用按（閃一下抓不到）' : 'Mac 截圖模式沒開成'}`);
  } else if (realAsked || steps.slice(st.idx % steps.length).some(x => REC_ITEMS.test(x.id))) {
    note('要錄真正的螢幕：請在手機上按「錄製螢幕」（整輪只問這一次，最多等 20 分鐘）');
    const qr = await nativePlugin<any>('ABAIQA').catch(() => null);
    const r = await Promise.race([Promise.resolve(qr?.recStart?.({})).catch((e: unknown) => ({ ok: false, why: String(e) })), sleep(1200000).then(() => null)]) as { ok?: boolean; why?: string } | null;
    if (r?.ok) { await Promise.race([Promise.resolve(qr.recStop({ label: 'ask', keep: true })).catch(() => null), sleep(8000)]); note('錄螢幕：已允許');
      if (realAsked) { (window as any).__abaiReal = !!(await Promise.race([Promise.resolve(qr.recStart({ quiet: true, keepOld: true })).catch(() => null), sleep(8000).then(() => null)]))?.ok; note(`真螢幕模式：${(window as any).__abaiReal ? '開始（清晰度、位置用真螢幕量；跟手只記錄）' : '沒開成，照舊用系統快照'}`); } }
    else { recDenied = true; note(`錄螢幕：沒有開成（${r ? r.why || '沒有允許' : '20 分鐘內沒人按'}），要錄影的項目會標成沒測到`); }
  }
  (window as any).__abaiQAOldSave = true;
  for (; st.idx < total; st.idx++) {
    const round = Math.floor(st.idx / steps.length) + 1, step = steps[st.idx % steps.length];
    (window as any).__abaiRecKeep = steps.slice(st.idx % steps.length + 1).some(x => REC_ITEMS.test(x.id));
    if (st.idx % steps.length === 0 && st.roundMem[round] == null) { st.roundMem[round] = await memMB(); note(`── 第 ${round} 輪開始，可用記憶體 ${st.roundMem[round]}MB`); }
    const fp = smartSkip && !isProtect(step.id) ? await qaFingerprintOf(step.id) : null;
    if (fp) {
      const prev = passedLoad()[step.id];
      /* 連續乾淨通過 3 次以上的項目：有效期 30 天（一直沒問題的不用常跑）；其他 14 天 */
      if (prev && prev.fp === fp && Date.now() - prev.at < ((prev.streak ?? 1) >= 3 ? PASS_TTL_STABLE : PASS_TTL)) {
        const days = Math.max(0, Math.round((Date.now() - prev.at) / 86400000));
        st.results.push({ round, id: step.id, name: step.name, ok: true, skipped: true, sec: 0, detail: `略過：相關程式、原生程式、測試本身都跟上次乾淨通過時一樣（${days} 天前）` });
        proSave(st);
        note(`⏭ ${step.name}（第 ${round} 輪）　略過：相關程式沒改，上次乾淨通過（${days} 天前）`);
        continue;
      }
    }
    /* 12/30：沒等到「錄製螢幕」的允許還照跑，有兩項只看網頁就算過了 → 要錄真螢幕的直接標成沒測到，不花時間、也不算過 */
    if (recDenied && REC_ITEMS.test(step.id)) {
      st.results.push({ round, id: step.id, name: step.name, ok: false, sec: 0, detail: '✗ 沒測到：手機上沒有按「錄製螢幕」，真螢幕沒錄到' }); proSave(st);
      note(`❌ ${step.name}（第 ${round} 輪）　沒測到：沒有按「錄製螢幕」`); continue;
    }
    st.current = { id: step.id, name: step.name, round, at: Date.now() }; proSave(st);
    /* 原生全開模式：有些項目結束時會把自己用的開關關掉，每一項開始前重新打開 */
    natRestore();
    glHeavyTake();   // 清掉上一項留下的紀錄
    note(`開始：${step.name}（第 ${round} 輪）`);
    const retained = step.id === 'art' || step.id === 'batch20' ? canvasRetention(canvasSnapshot()) : null;
    let bigRefThumb = 0, studioPrewarm = false, min = Infinity, alive = true, canvasPeak = 0, gpuPeak = 0, gpuPeakTop = '', heapPeak = 0, heapPeakTop = '';
    const s = st;
    void (async () => { while (alive) {
      const m = await memMB(); const cm = canvasMB(); const gm = gpuTraceMB();
      /* 12/8 晚：JS 看得到的大塊（陣列、讀回像素、照片、ImageBitmap）；網頁程序被收掉時 1.6GB，畫布＋貼圖只佔 360MB */
      { const hm = heapTraceMB(); if (hm > heapPeak) { heapPeak = hm; heapPeakTop = heapTraceSummary(); if (s.current) { (s.current as any).heapMB = hm; (s.current as any).heapTop = heapPeakTop; proSave(s); } } }
      if (cm > canvasPeak) { canvasPeak = cm; if (s.current) { (s.current as any).canvasMB = cm; proSave(s); } }
      if (gm > gpuPeak) { gpuPeak = gm; if (gm >= 300) gpuPeakTop = gpuTraceTop(); if (s.current) { (s.current as any).gpuMB = gm; proSave(s); } }
      if (typeof m === 'number' && m > 0 && m < min) { min = m; if (s.current) { s.current.minMB = m; proSave(s); } }
      /* 12/8 深夜：仿色參考圖格子要用小縮圖（以前直接放 1600px 原圖，加多張參考圖時 223 張共 2.3GB，網頁程序被收掉） */
      /* 12/8 深夜：4800 萬像素不預先掛人像／仿色（各自整張解碼 190MB）；這一項沒點那兩個分頁，出現就是又預先掛了 */
      if (/^(edit48|editOpticNative2?)$/.test(step.id) && document.querySelector('[data-studio-host]>*')) studioPrewarm = true;   // 12/12 晚：1200 萬像素也不預先掛。12/26：外框一直都在（裡面是空的），要看裡面有沒有東西
      for (const im of document.querySelectorAll<HTMLImageElement>('[data-cm-ref] img')) if (im.naturalWidth > 400 && im.naturalHeight > 400) { bigRefThumb = Math.max(bigRefThumb, im.naturalWidth); break; }
      await sleep(500);
    } })();
    const t0 = Date.now(); const guardBase = ((window as any).__abaiGuardHits || []).length;
    /* 12/22：測到一半手機被拿去用（App 進背景），畫面停住、錄影中斷，量到的都不算數 → 標成沒測到，不能當成過 */
    let away = document.visibilityState === 'hidden'; const seeAway = () => { if (document.visibilityState === 'hidden') away = true; }; document.addEventListener('visibilitychange', seeAway);
    (window as any).__abaiResClip = null;
    let r: StepOut;
    /* 12/8 使用者回報：連點濾鏡時 App 頂部變白、一直閃。每一項都監看畫面頂部那一條（狀態列＋頂欄），變白就不算過 */
    const ww = await nativePlugin<{ whiteWatch(o: { on: boolean; h?: number }): Promise<{ samples: number; white: number; firstAt: number; maxLuma: number; transparentWhite: number }> }>('ABAIQA').catch(() => null);
    try { await ww?.whiteWatch({ on: true, h: 60 }); } catch { /* 舊版沒有這個功能 */ }
    /* 12/21：有設上限的項目（會等系統回應的捏合錄影）超過上限就算卡住、報最後做到哪一步，後面的項目照樣跑 */
    stepProg = '';
    try { const lim = step.limitSec; r = lim ? await Promise.race([step.run(), sleep(lim * 1000).then((): StepOut => ({ ok: false, detail: `✗ 測試卡住超過 ${lim} 秒（最後做到：${stepProg || '還沒開始'}）` }))]) : await step.run(); } catch (e: any) { r = { ok: false, detail: `失敗：${String(e?.message ?? e)}` }; }
    if (!(window as any).__abaiHostRec && REC_ITEMS.test(step.id) && !r.skipped && /真螢幕錄影[：]?沒開成/.test(r.detail)) r = { ...r, ok: false, detail: `✗ 真螢幕沒錄到，這一項不能算過；${r.detail}` };
    await watchPause(false);
    /* 12/24：逾時被放棄的項目還在背景跑、系統錄影也沒停 → 後面的項目被拖慢（r29B 玻璃那項每格 60ms 就是接在卡住的捏合後面量的）。先把它的錄影收掉 */
    if (/測試卡住超過/.test(r.detail)) { (window as any).__abaiFilmAll = false; try { await Promise.race([Promise.resolve((window as any).__abaiRecStop?.()), sleep(12000)]); } catch { /* 沒在錄 */ } note('（上一項逾時：後面項目的流暢度可能受影響，要單獨重跑才算數）'); }
    /* 12/12：原尺寸重建的殘差截斷量測（只記錄，先不判定；有數據再決定要不要改成更高精度） */
    { const rc = (window as any).__abaiResClip; (window as any).__abaiResClip = null;
      if (rc) r = { ...r, detail: `${r.detail}；（原尺寸重建：殘差截斷 ${rc.clip}/${rc.n}（${(rc.clip / Math.max(1, rc.n) * 1e6).toFixed(1)} ppm）、超過 8 階 ${rc.big}、最多差 ${rc.max} 階）` }; }
    /* 12/11：拼圖類測試自己沒回主頁（拼圖畫面還開著，照片當然還在）→ 記憶體檢查前統一回主頁 */
    /* 12/13：跨頁拼圖畫面也算（以前只認創意拼圖，跨頁測試沒回主頁就量 → 誤報「回主頁後還佔 72MB」） */
    if (document.querySelector('[data-creative-stage],[data-grid-preview-viewport]')) { try { await backHome(); await sleep(1500); } catch { /* 回不去照樣檢查 */ } }
    try {
      const w = await ww?.whiteWatch({ on: false });
      if (w && w.white > 0) r = { ...r, ok: false, detail: `${r.detail}；✗ 畫面頂部變白 ${w.white}/${w.samples} 次（第一次在 ${(w.firstAt / 1000).toFixed(1)} 秒，其中網頁透明時 ${w.transparentWhite} 次）` };
    } catch { /* 舊版沒有這個功能 */ }
    alive = false;
    document.removeEventListener('visibilitychange', seeAway);
    if (away && !r.skipped) r = { ...r, ok: false, detail: `✗ 測到一半 App 被切到背景，這一項不算數、要重跑；${r.detail}` };
    const res: ProResult = { round, id: step.id, name: step.name, ok: r.ok, ...(r.skipped ? { skipped: true } : {}), sec: Math.round((Date.now() - t0) / 1000), minMB: Number.isFinite(min) ? min : undefined, canvasMB: canvasPeak, canvasAfterMB: canvasMB(), detail: heapPeak >= 50 ? `${r.detail}；（記憶體最高時：${heapPeakTop}）` : r.detail };
    /* 12/8 晚：解碼的照片回主頁後要放掉（以前原生縮好的那幾張離開拼圖不放，每項累積 60MB，跑到第四項網頁程序 1.6GB 被收掉） */
    /* 12/8 深夜：大的 GPU 畫布不准開反鋸齒／深度緩衝（特效都是蓋滿整張的三角形，用不到；每個白吃好幾倍記憶體、記在網頁程序帳上） */
    if (studioPrewarm && !r.skipped) { res.ok = false; res.detail += '；✗ 超過 800 萬像素的照片也預先掛了人像／仿色（各自整張解碼，1200 萬像素多吃約 190MB）'; }
    if (bigRefThumb && !r.skipped) { res.ok = false; res.detail += `；✗ 仿色參考圖格子放了大圖（寬 ${bigRefThumb}px，要用 ≤400 的縮圖）`; }
    { const hv = glHeavyTake(); if (hv && !r.skipped) { res.ok = false; res.detail += `；✗ 大的 GPU 畫布開了反鋸齒／深度緩衝（白吃網頁程序記憶體）：${hv}`; } }
    /* 12/8 深夜：主頁主視覺離開時會放掉像素（HomePage dropHeroOnUnmount），回主頁那張一定要畫得出來 */
    { const hero = document.querySelector<HTMLImageElement>('.home-hero-art img');
      if (hero && !r.skipped && !res.crash) { for (let w = 0; w < 20 && !(hero.complete && hero.naturalWidth); w++) await sleep(100);
        if (!hero.naturalWidth) { res.ok = false; res.detail += '；✗ 回主頁後主視覺沒畫出來（放掉像素誤傷畫面上那張）'; } } }
    if (!r.skipped && !res.crash) { const th = (await import('./nativeGallery')).thumbsHeldMB(); if (th > 40) { res.ok = false; res.detail += `；✗ 回主頁後相簿縮圖還留著 ${th}MB（要 ≤40）`; } else if (th) res.detail += `；（相簿縮圖留 ${th}MB）`; }
    { const im = heapImgMB(); if (im > 30 && !r.skipped && !res.crash) { res.ok = false; res.detail += `；✗ 回主頁後解碼的照片還佔 ${im}MB（要 ≤30；開它的：${heapImgTop()}；拼圖畫面還在：${!!document.querySelector('[data-creative-stage]')}、跨頁畫面還在：${!!document.querySelector('[data-grid-preview-viewport]')}、分級圖還記著：${JSON.stringify((window as any).__abaiTierHeld?.() ?? null)}）`; } else if (im > 0) res.detail += `；（回主頁後解碼的照片 ${im}MB）`; }
    /* 2027/1/2：App 回主頁 0.8 秒後才統一收特效暫存（App.tsx），剛回來就量會量到還沒收的 → 超過才等，最多 4 秒；標準不變 */
    if (!r.skipped && !res.crash) for (let w = 0; w < 40 && gpuTraceMB() > 20; w++) await sleep(100);
    const gpuAfter = gpuTraceMB();
    /* 12/24：用過毛玻璃、馬賽克後，回主頁還留著 45～137MB 貼圖 → 從此超過 20MB 就算沒過，並列出是誰的 */
    if (gpuAfter > 20 && !r.skipped && !res.crash) { res.ok = false; res.detail += `；✗ 回主頁後 GPU 貼圖還佔 ${gpuAfter}MB（要 ≤20；${gpuTraceTop(3)}）`; }
    // 先記下同一時刻最大的畫布，再等待後續釋放。
    /* 殘留 >20MB 就列出來，依「開它的程式位置」合計前 5 名（12/5：原生比對後一直留 40MB，50MB 門檻看不到是誰） */
    const leak = (res.canvasAfterMB ?? 0) > 20 ? (() => {
      const list: string[] = (window as any).__qaCanvases?.() ?? []; const by = new Map<string, { mb: number; n: number; size: string }>();
      for (const x of list) { const k = x.split('@')[1] || x.split(' ').slice(2, 4).join(' '); const e = by.get(k) || { mb: 0, n: 0, size: x.split(' ')[0] }; e.mb += parseFloat(x.split(' ')[1]); e.n++; by.set(k, e); }
      return `；還佔著的（依來源合計）：${[...by].sort((a, b) => b[1].mb - a[1].mb).slice(0, 5).map(([k, e]) => `${e.mb.toFixed(1)}MB ${e.n} 張（${e.size}）${k}`).join('｜')}`;
    })() : '';
    if (retained && !r.skipped) {
      const immediate = retained();
      await sleep(3000);
      res.detail += `；畫布估算（較本項開始）：測項結束 ${immediate}；3 秒後 ${retained()}（總計 ${canvasMB()}MB）`;
    }
    /* 12/12：安全網（「畫面出了點問題」）被觸發就算失敗——用戶絕對不能看到那個畫面 */
    { const gh: string[] = (window as any).__abaiGuardHits || []; if (gh.length > guardBase && !res.crash) { res.ok = false; res.detail += `；✗ 出現「畫面出了點問題」安全網畫面 ${gh.length - guardBase} 次：${gh.slice(guardBase).join('／').slice(0, 400)}`; } }
    st.results.push(res);
    for (const x of r.extra || []) st.results.push({ round, id: step.id + ':flow', name: x.name, ok: x.ok, detail: x.detail });
    {
      const flowsOk = (r.extra || []).every(x => x.ok);
      const m = passedLoad();
      const fpNow = await qaFingerprintOf(step.id);
      /* streak：連續乾淨通過幾次（換了版本也累計；沒過就歸零＝刪掉） */
      if (fpNow && r.ok && !r.skipped && flowsOk && canvasPeak <= 400) m[step.id] = { fp: fpNow, at: Date.now(), streak: (m[step.id]?.streak ?? 0) + 1 };
      else delete m[step.id];
      passedSave(m);
    }
    if (step.id === QA_BACKUP && !r.ok) { note('✗ 使用者的草稿沒有備份成功：後面的測試都不跑'); st.idx = total - 1; }
    st.current = null; proSave(st);
    note(`${r.skipped ? '⏭' : res.ok ? '✅' : '❌'} ${step.name}（第 ${round} 輪）　${res.sec} 秒；網頁畫布最高 ${res.canvasMB}MB、回主頁後還佔 ${res.canvasAfterMB}MB${leak}；GPU 貼圖最高 ${gpuPeak}MB、回主頁後還佔 ${gpuAfter}MB${gpuPeakTop ? `（最高時吃最多的：${gpuPeakTop}）` : ''}；App 程序可用記憶體最低 ${res.minMB ?? '?'}MB；${res.detail}`);
    for (const x of r.extra || []) note(`${x.ok ? '✅' : '❌'} ${x.name}（第 ${round} 輪）　${x.detail}`);
  }
  /* 12/24：測試存出來的專案以前一直留著，把使用者 18 個專案的名額佔滿。收尾只刪「開跑前沒有、開跑後才出現」的 */
  if (st.projects && st.began) {
    const now = await projectIds(true), mine = (now ?? []).filter(k => !st!.projects!.includes(k.split('@')[0]) && Number(k.split('@')[1]) >= st!.began!);
    let gone = 0;
    for (const k of mine) { const [kind, id] = k.split('@')[0].split(/:(.*)/s);
      try { if (kind === 'layout') await (await import('./collageDraft')).deleteLayoutProject(id); else await (await import('./toolDraft')).removeEditableProject(id); gone++; } catch { /* 刪不掉就留著，下面會寫出來 */ } }
    note(`測試存出來的專案：${mine.length} 個，已收掉 ${gone} 個；原本的 ${st.projects.length} 個沒有動`);
  }
  const endMB = await memMB();
  const bad = st.results.filter(x => !x.ok), crashes = st.results.filter(x => x.crash);
  if ((window as any).__abaiReal) { (window as any).__abaiReal = false; const qr = await nativePlugin<any>('ABAIQA').catch(() => null); await Promise.race([Promise.resolve(qr?.recStop?.({ label: 'end' })).catch(() => null), sleep(8000)]); }
  log(`ABAIQA-SUMMARY ${JSON.stringify({ scenario: 'pro', run, rounds, total: st.results.length, failed: bad.length, crashes: crashes.length, startMB: st.startMB, endMB, roundMem: st.roundMem, results: st.results })}`);
  /* App 設定裡「複製穩定性紀錄」就能拿到整份結果（每一項上面已經各寫了一行）：最後再寫一份精簡總表 */
  for (const r of st.results.filter(x => !x.ok)) stabilityLog(`專業測試總表 ❌ ${r.name}（第 ${r.round} 輪）：${r.detail}`.slice(0, 480));
  note(`專業測試結束：${st.results.length} 項，❌ ${bad.length} 項沒過（其中 💥 閃退 ${crashes.length} 次）；開始 ${st.startMB}MB → 結束 ${endMB}MB`);
  try { localStorage.removeItem(PRO_KEY); } catch { /* ignore */ }
  try { for (const k of NAT_FLAGS) localStorage.removeItem(k); localStorage.removeItem('abaiqa:natSet'); } catch { /* 無痕 */ }
}

async function scenarioLayoutVideo() {
  /* 先做一段 4 秒的測試影片，當成「從相簿選的影片」 */
  const v = await encodeTest('native', 120);
  if (!v) { log('layoutvideo: could not make a test video'); return; }
  qaVideo = new File([v], 'qa.mp4', { type: 'video/mp4' });
  await provideFiles(1);
  const btn = await waitFor(() => findButton(TOOL_ENTRY.layout), 15000, '跨頁拼圖按鈕');
  click(btn);
  await sleep(6000);
  logButtons('layoutvideo editor');
  const save = await waitFor(() => findButton(/^(儲存|匯出|完成|下一步)/), 10000, '儲存按鈕').catch(() => null);
  if (!save) { log('layoutvideo: no save button'); return; }
  log(`layoutvideo: tap "${save.textContent?.trim()}"`);
  click(save);
  await sleep(2500);
  logButtons('layoutvideo after save');
  /* 有匯出選項的話再按一次確認 */
  const confirm = findButton(/^(儲存|匯出|開始|確定)/);
  if (confirm && confirm !== save) { log(`layoutvideo: confirm "${confirm.textContent?.trim()}"`); click(confirm); }
  let last = '';
  const t0 = Date.now();
  while (Date.now() - t0 < 90000) {
    await sleep(2000);
    const pct = (document.body.innerText.match(/\d{1,3}\s?%/g) || []).slice(0, 3).join(',');
    const state = `${pct} ${document.querySelector('video[src^="blob:"]') ? 'video-ready' : ''}`.trim();
    if (state !== last) { last = state; log(`layoutvideo +${Math.round((Date.now() - t0) / 1000)}s ${state || '(no percent)'}`); }
    if (/儲存影片|已存到相簿|儲存中/.test(document.body.innerText) && !pct) { log('layoutvideo: result page reached'); break; }
  }
  logButtons('layoutvideo end');
}

/* 用觸控事件點一下（React 的格子選取是接 touch 事件的） */
/* 12/14 實機：創意拼圖「點照片後找不到調節／F1」時，記下那一點最上面是什麼元素、畫面上有哪些分頁按鈕（找出是被什麼蓋住或選取狀態不對） */
function whatAt(x: number, y: number): string {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  const d = (e: HTMLElement | null) => e ? `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${[...e.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}${a.value ? '=' + a.value.slice(0, 12) : ''}]`).join('')}` : '無';
  const tabs = [...document.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height > 0).map(b => (b.textContent || '').trim()).filter(t => t && t.length <= 4).slice(0, 16).join('、');
  return `點的位置 ${Math.round(x)},${Math.round(y)} 最上面：${d(el)} ← ${d(el?.parentElement ?? null)}；看得到的短按鈕：${tabs}`;
}
async function tapAt(x: number, y: number) {
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  if (!el) return;
  const t = new Touch({ identifier: Date.now() % 100000, target: el, clientX: x, clientY: y });
  const ev = (type: string, list: Touch[]) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: [t] }));
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, pointerId: 7 }));
  ev('touchstart', [t]);
  await sleep(70);
  el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x, clientY: y, pointerType: 'touch', isPrimary: true, pointerId: 7 }));
  ev('touchend', []);
  el.click();
}
/* 每個佈局畫布：可見與否、尺寸、左右兩半中心的顏色（18,18,18＝空格子的深色＝圖不見了） */
function probeLayouts(tag: string) {
  const out = Array.from(document.querySelectorAll('canvas[data-layout-base], canvas[data-layout-photo-surface]')).map(n => {
    const c = n as HTMLCanvasElement, cs = getComputedStyle(c);
    let px = '';
    try {
      const g = c.getContext('2d')!;
      px = [0.25, 0.75].map(fx => Array.from(g.getImageData(Math.floor(c.width * fx), Math.floor(c.height / 2), 1, 1).data).join(',')).join(' / ');
    } catch (e: any) { px = `ERR ${String(e?.message ?? e)}`; }
    return `${c.hasAttribute('data-layout-base') ? 'base' : 'detail'} ${c.width}x${c.height} ${cs.display}/${cs.visibility} [${px}]`;
  });
  log(`${tag} layouts: ${out.join(' ; ') || '(none)'}`);
}
async function scenarioLayoutUndo() {
  await provideFiles(3, true);
  click(await waitFor(() => findButton(TOOL_ENTRY.layout), 15000, '跨頁拼圖按鈕'));
  await sleep(6000);
  click(await waitFor(() => findButton(/新增佈局/), 8000, '新增佈局')); await sleep(1500);
  const tmpl = buttons().filter(b => { const r = b.getBoundingClientRect(); return r.top > innerHeight * 0.6 && r.width < innerWidth / 3; });
  log(`layoutundo: ${tmpl.length} template cards`);
  if (tmpl[1]) click(tmpl[1]);
  await sleep(2000);
  const cells = Array.from(document.querySelectorAll('[data-cell-id]')) as HTMLElement[];
  log(`layoutundo: ${cells.length} cells`);
  for (const cell of cells.slice(0, 2)) {
    const r = cell.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    await tapAt(x, y); await sleep(600); await tapAt(x, y); await sleep(3500);
  }
  await tapAt(5, innerHeight * 0.4); await sleep(2500);
  probeLayouts('layoutundo filled');
  log('SHOT filled'); await sleep(2500);
  const undo = findButton(/^undo$/), redo = () => findButton(/^redo$/);
  if (undo) { click(undo); await sleep(2500); probeLayouts('layoutundo after undo'); log('SHOT undo'); await sleep(2500); }
  const r1 = redo(); if (r1) { click(r1); await sleep(3000); probeLayouts('layoutundo after redo'); log('SHOT redo'); await sleep(2500); }
  if (undo) { click(undo); await sleep(800); click(undo); await sleep(800); }
  for (let i = 0; i < 2; i++) { const r = redo(); if (r) { click(r); await sleep(900); } }
  await sleep(3000); probeLayouts('layoutundo after 2x undo/redo'); log('SHOT undo2'); await sleep(2500);
  const back = findButton(/返回主頁/);
  if (back) {
    click(back); await sleep(1500);
    const save = findButton(/^儲存$/); if (save) click(save);
    await sleep(4000);
    const mine = findButton(/^我的$/); if (mine) click(mine);
    await sleep(2000);
    const hist = Array.from(document.querySelectorAll('img')).filter(visible).map(i => i.closest('button')).find(Boolean) as HTMLButtonElement | undefined;
    log(`layoutundo: history item ${hist ? 'found' : 'missing'}`);
    if (hist) { click(hist); await sleep(8000); probeLayouts('layoutundo after draft resume'); log('SHOT draft'); await sleep(2500); }
  }
}

/* 奇數尺寸的影片（創意拼圖選 720／2K 時就是這種尺寸）：原生編碼直接輸出 vs 新流程（補成偶數＋播放檢查） */
async function scenarioOddVideo() {
  const { encodeCanvasFramesNative } = await import('./nativeVideo');
  const { encodeCanvasFrames, isPlayableVideo } = await import('./frameExactVideo');
  for (const [w, h] of [[719, 959], [720, 960], [1439, 1919]]) {
    const { c, draw } = testCanvas(w, h);
    try {
      const raw = await encodeCanvasFramesNative({ canvas: c, fps: 30, frames: 30, bitrate: 6_000_000, draw: i => draw(i) });
      log(`oddvideo ${w}x${h} native-raw: ${raw ? `${raw.size} bytes playable=${await isPlayableVideo(raw)}` : 'null'}`);
      if (raw) await playbackTest(raw);
    } catch (e: any) { log(`oddvideo ${w}x${h} native-raw FAILED: ${String(e?.message ?? e)}`); }
    try {
      const fixed = await encodeCanvasFrames({ canvas: c, fps: 30, frames: 30, bitrate: 6_000_000, draw: i => draw(i) });
      log(`oddvideo ${w}x${h} pipeline: ${fixed ? `${fixed.size} bytes playable=${await isPlayableVideo(fixed)}` : 'null'}`);
      if (fixed) await playbackTest(fixed);
    } catch (e: any) { log(`oddvideo ${w}x${h} pipeline FAILED: ${String(e?.message ?? e)}`); }
  }
}

/* 創意拼圖：選 720／1080 畫質匯出影片，記錄成品頁的影片狀態（能不能播、尺寸、檔案大小、錯誤） */
async function scenarioCreativeVideo() {
  await provideFiles(1);
  for (const q of ['720p']) {
    const home = findButton(/返回主頁/); if (home) { click(home); await sleep(2500); const d = findButton(/^放棄$/); if (d) { click(d); await sleep(2000); } }
    click(await waitFor(() => findButton(TOOL_ENTRY.collage), 15000, '創意拼圖按鈕'));
    await sleep(7000);
    const opt = await waitFor(() => findButton(/匯出選項/), 10000, '匯出選項');
    click(opt); await sleep(800);
    const qb = buttons().find(b => (b.textContent || '').trim() === q); if (qb) click(qb); else log(`creativevideo: no ${q} button`);
    await sleep(500); click(opt); await sleep(500);
    const save = await waitFor(() => findButton(/^儲存/), 8000, '儲存'); click(save); await sleep(1200);
    const sv = findButton(/儲存影片/); if (sv) click(sv);
    log(`creativevideo ${q}: export started`);
    const t0 = Date.now(); let last = '';
    while (Date.now() - t0 < 150000) {
      await sleep(2000);
      const pct = (document.body.innerText.match(/\d{1,3}\s?%/) || [''])[0];
      if (pct !== last) { last = pct; log(`creativevideo ${q} +${Math.round((Date.now() - t0) / 1000)}s ${pct}`); }
      const v = document.querySelector('[data-export-media] video') as HTMLVideoElement | null;
      if (v) {
        await sleep(3000);
        let size = -1; try { size = (await (await fetch(v.src)).blob()).size; } catch { /* */ }
        let px = '';
        try { const c = document.createElement('canvas'); c.width = 8; c.height = 8; const g = c.getContext('2d')!; g.drawImage(v, 0, 0, 8, 8); px = Array.from(g.getImageData(4, 4, 1, 1).data.slice(0, 3)).join(','); } catch (e: any) { px = 'ERR ' + e?.message; }
        const r = v.getBoundingClientRect();
        log(`creativevideo ${q} RESULT readyState=${v.readyState} ${v.videoWidth}x${v.videoHeight} dur=${v.duration} err=${v.error?.code ?? '-'} bytes=${size} box=${Math.round(r.width)}x${Math.round(r.height)} centerPx=${px}`);
        break;
      }
      if (/失敗|錯誤/.test(document.body.innerText)) { log(`creativevideo ${q} ERROR text: ${document.body.innerText.slice(0, 160).replace(/\s+/g, ' ')}`); break; }
    }
    logButtons(`creativevideo ${q} end`);
    const back = findButton(/^返回$|繼續編輯/); if (back) { click(back); await sleep(1500); }
  }
}

let running = false;
/** forced：原生直接叫的（外掛通不通都要跑） */
/* 原生特效（相機用的柔光、朦朧、低保真）：模擬器沒有相機，拿一張測試照片走拍照後的同一條處理 */
async function scenarioCamFx() {
  const { nativeImage, blobToNativeFile } = await import('./nativeImage');
  const { fileSrc } = await import('./nativeBridge');
  const img = await nativeImage();
  if (!img) { log('camfx: no NativeImage'); return; }
  const path = await blobToNativeFile(await makePhoto(), 'jpg');
  const px = async (p: string) => {
    const im = new Image(); im.src = fileSrc(p); await im.decode();
    const c = document.createElement('canvas'); c.width = 40; c.height = 30;
    const g = c.getContext('2d')!; g.drawImage(im, 0, 0, 40, 30);
    const d = g.getImageData(0, 0, 40, 30).data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
    return { w: im.naturalWidth, h: im.naturalHeight, mean: Math.round(sum / (d.length / 4 * 3)), center: Array.from(g.getImageData(20, 15, 1, 1).data.slice(0, 3)).join(',') };
  };
  for (const fx of [{ soft: 0, blur: 0, lowfi: 0 }, { soft: .7, blur: 0, lowfi: 0 }, { soft: 0, blur: .7, lowfi: 0 }, { soft: 0, blur: 0, lowfi: .5 }, { soft: .7, blur: .7, lowfi: .5 }]) {
    const t0 = performance.now();
    try {
      const r = await (img as any).render({ path, aspect: 2 / 3, fx, format: 'jpeg', quality: 0.9 });
      log(`camfx ${JSON.stringify(fx)} → ${JSON.stringify(await px(r.path))} in ${Math.round(performance.now() - t0)}ms`);
    } catch (e: any) { log(`camfx ${JSON.stringify(fx)} FAILED: ${String(e?.message ?? e)}`); }
  }
}

/* 廣色域存檔：一張 P3 純綠（sRGB 表示不出來的綠）走修圖存檔的原生路線，
   色彩表分別是「不變」與「黑白」：不變→綠要留在 P3 的綠（不能被夾成 sRGB 的綠）；黑白→不能透出綠色 */
async function scenarioWideSave() {
  const { nativeImage, blobToNativeFile } = await import('./nativeImage');
  const { fileSrc } = await import('./nativeBridge');
  const img = await nativeImage();
  if (!img) { log('widesave: no NativeImage'); return; }
  let step = 'make source';
  try {
    let src: Blob | null = null, kind = '';
    try {
      const c = document.createElement('canvas'); c.width = 800; c.height = 600;
      const g = c.getContext('2d', { colorSpace: 'display-p3' } as any) as CanvasRenderingContext2D | null;
      if (g) {
        g.fillStyle = 'color(display-p3 0 1 0)'; g.fillRect(0, 0, 800, 600);
        g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 200, 600);
        src = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png')); kind = 'p3 canvas';
      }
    } catch (e: any) { log(`widesave p3 canvas unavailable: ${e?.name}: ${e?.message}`); }
    if (!src) {
      try { const r = await fetch('https://webkit.org/blog-files/color-gamut/Webkit-logo-P3.png'); if (r.ok) { src = await r.blob(); kind = 'webkit P3 png'; } }
      catch (e: any) { log(`widesave fetch P3 sample failed: ${e?.message}`); }
    }
    if (!src) {
      const c = document.createElement('canvas'); c.width = 800; c.height = 600;
      const g = c.getContext('2d')!; g.fillStyle = 'rgb(0,255,0)'; g.fillRect(0, 0, 800, 600); g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, 200, 600);
      src = await new Promise<Blob | null>(r => c.toBlob(r, 'image/png')); kind = 'srgb canvas';
    }
    if (!src) { log('widesave: no source'); return; }
    log(`widesave source kind=${kind} bytes=${src.size}`);
    step = 'write source';
    const path = await blobToNativeFile(src, 'png');
    const N = 64, n = N ** 3;
    const mk = (gray: boolean) => {
      const f = new Float32Array(n * 4);
      for (let b = 0, i = 0; b < N; b++) for (let gg = 0; gg < N; gg++) for (let r = 0; r < N; r++, i++) {
        const R = r / (N - 1), G = gg / (N - 1), B = b / (N - 1), y = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        f[i * 4] = gray ? y : R; f[i * 4 + 1] = gray ? y : G; f[i * 4 + 2] = gray ? y : B; f[i * 4 + 3] = 1;
      }
      return f;
    };
    const read = async (p: string) => {
      const im = new Image(); im.src = fileSrc(p);
      await new Promise<void>((res, rej) => { im.onload = () => res(); im.onerror = () => rej(new Error('img load')); });
      const cv = document.createElement('canvas'); cv.width = 80; cv.height = 60;
      let p3: CanvasRenderingContext2D | null = null;
      try { p3 = cv.getContext('2d', { colorSpace: 'display-p3' } as any) as CanvasRenderingContext2D | null; } catch { p3 = null; }
      const x = p3 || cv.getContext('2d')!;
      x.drawImage(im, 0, 0, 80, 60);
      const at = (px: number) => { let d: Uint8ClampedArray; try { d = (x as any).getImageData(px, 30, 1, 1, { colorSpace: 'display-p3' }).data; } catch { d = x.getImageData(px, 30, 1, 1).data; } return Array.from(d.slice(0, 3)).join(','); };
      return `${im.naturalWidth}x${im.naturalHeight} green=${at(60)} gray=${at(5)} (${p3 ? 'p3' : 'srgb'} readback)`;
    };
    step = 'read source';
    log(`widesave source ${await read(path)}`);
    for (const gray of [false, true]) {
      step = 'write cube';
      const cubePath = await blobToNativeFile(new Blob([mk(gray).buffer]), 'cube');
      for (const format of ['heic10', 'jpeg', 'png']) {
        const t0 = performance.now();
        try {
          const r = await (img as any).render({ path, cubePath, cubeSize: N, format, quality: 1, hdr: true, keepGamut: true });
          const size = (await (await fetch(fileSrc(r.path))).blob()).size;
          log(`widesave ${gray ? 'gray' : 'identity'} ${format} → ${await read(r.path)} bytes=${size} in ${Math.round(performance.now() - t0)}ms`);
        } catch (e: any) { log(`widesave ${gray ? 'gray' : 'identity'} ${format} FAILED: ${String(e?.message ?? e)}`); }
      }
    }
    // 混合路線：網頁成品（這裡用一張黑白的）＋原圖超出 sRGB 的部分
    step = 'hybrid base';
    const bc = document.createElement('canvas'); bc.width = 800; bc.height = 600;
    const bg = bc.getContext('2d')!; bg.fillStyle = 'rgb(182,182,182)'; bg.fillRect(0, 0, 800, 600); bg.fillStyle = 'rgb(128,128,128)'; bg.fillRect(0, 0, 200, 600);
    const baseBlob = await new Promise<Blob | null>(r => bc.toBlob(r, 'image/png'));
    const basePath = await blobToNativeFile(baseBlob!, 'png');
    for (const format of ['heic10', 'jpeg']) {
      const t0 = performance.now();
      try {
        const r = await (img as any).render({ path, basePath, format, quality: 1, hdr: true, keepGamut: true });
        log(`widesave hybrid ${format} → ${await read(r.path)} in ${Math.round(performance.now() - t0)}ms`);
      } catch (e: any) { log(`widesave hybrid ${format} FAILED: ${String(e?.message ?? e)}`); }
    }
  } catch (e: any) { log(`widesave FAILED at ${step}: ${e?.name}: ${String(e?.message ?? e)} ${String(e?.stack ?? '').slice(0, 300)}`); }
}

/* 貼圖滑桿在真正的 WebKit 上的手感：創意拼圖加各類貼圖，每根滑桿模擬拖 40 格量每一格的間隔；
   再把發光打開重量一次（發光在 Safari 上最貴，實際使用最常開） */
async function scenarioStickerPerf() {
  await provideFiles(1);
  click(await waitFor(() => findButton(TOOL_ENTRY.collage), 15000, '創意拼圖按鈕'));
  await sleep(9000);
  const items = ['star-f', 'circle-o', 'line-wave', 'grid-cross', 'grid-dots', 'blur-star-f', '霧白邊框', 'hole-sb-cross-thin', 'line-stitch-plus'];
  const raf = () => new Promise<number>(r => requestAnimationFrame(r));
  const labelOf = (el: Element) => { const c = el.closest('.space-y-1\\.5'); const sp = c && c.querySelector('span'); return sp ? sp.textContent || '?' : '?'; };
  const drag = async (r: HTMLInputElement) => {
    const min = +r.min, max = +r.max, gaps: number[] = [];
    r.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    let last = await raf();
    for (let i = 1; i <= 40; i++) {
      const v = min + (max - min) * (0.3 + 0.4 * Math.sin(i / 40 * Math.PI));
      r.value = String(v); r.dispatchEvent(new Event('input', { bubbles: true }));
      const now = await raf(); gaps.push(now - last); last = now;
    }
    r.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await sleep(400);
    const s = [...gaps].sort((a, b) => b - a), avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    return `${avg.toFixed(0)}/${Math.round(s[0])}`;
  };
  const sliders = () => (Array.from(document.querySelectorAll('.slider-wrap input[type=range]')) as HTMLInputElement[]).filter(visible);
  /* 基準：模擬器什麼都不做時一格要多久（CI 的虛擬機可能本來就跑不到 60 格），沒有這個數字上面那些沒辦法解讀 */
  {
    const gaps: number[] = []; let last = await raf();
    for (let i = 0; i < 60; i++) { const now = await raf(); gaps.push(now - last); last = now; }
    const s2 = [...gaps].sort((a, b) => a - b);
    log(`stickerperf BASELINE idle: avg ${(gaps.reduce((a, b) => a + b, 0) / gaps.length).toFixed(1)}ms median ${s2[30].toFixed(1)} max ${s2[59].toFixed(0)}`);
  }
  for (const id of items) {
    const tab = document.querySelector('[data-creative-tab=add]') as HTMLElement | null; if (tab) click(tab); await sleep(800);
    const add = findButton(/^新增貼圖/); if (add) { click(add); await sleep(800); }
    const it = document.querySelector(`button[aria-label="${id}"]`) as HTMLElement | null;
    if (!it) { log(`stickerperf ${id}: not found`); continue; }
    click(it); await sleep(2500);
    const adj = findButton(/^圖形調整/); if (adj) { click(adj); await sleep(1500); }
    const out: string[] = [];
    for (const r of sliders()) out.push(`${labelOf(r)}:${await drag(r)}`);
    log(`stickerperf ${id} glow0  ${out.join('  ')}`);
    const glow = sliders().find(r => labelOf(r) === '發光');
    if (glow) {
      glow.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); glow.value = String(+glow.max * 0.7); glow.dispatchEvent(new Event('input', { bubbles: true }));
      await raf(); glow.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); await sleep(800);
      const out2: string[] = [];
      for (const r of sliders()) if (labelOf(r) !== '發光') out2.push(`${labelOf(r)}:${await drag(r)}`);
      log(`stickerperf ${id} glow70 ${out2.join('  ')}`);
    }
    const del = findButton(/^刪除$/); if (del) { click(del); await sleep(800); }
  }
}

/* 選取框與貼圖的距離（四邊）：新增前後各讀一次主畫布，變了的像素就是貼圖本身（選取框是畫布上方的 SVG，不在畫布裡），
   跟選取框的框線中心比，記下上、下、左、右各差幾個 CSS px。創意拼圖、跨頁拼圖各量一輪。 */
async function scenarioSelGap() {
  const items = ['circle-f', 'star-f', 'square-o', 'hole-love'];
  const measure = async (tool: string, addFlow: () => Promise<void>, frameOf: () => Element | null) => {
    for (const id of items) {
      const cv = [...document.querySelectorAll('canvas')].filter(c => visible(c)).sort((a, b) => b.width * b.height - a.width * a.height)[0] as HTMLCanvasElement | undefined;
      const g = cv?.getContext('2d');
      const before = g ? g.getImageData(0, 0, cv!.width, cv!.height).data.slice() : null;
      await addFlow();
      const it = document.querySelector(`button[aria-label="${id}"]`) as HTMLElement | null;
      if (!it) { log(`selgap ${tool} ${id}: not found`); continue; }
      click(it); await sleep(2500);
      const fe = frameOf();
      { const q = fe?.getBoundingClientRect(); log(`selgap shot ${id} t=${Math.round(performance.now())} frame css ${q?.left.toFixed(2)},${q?.top.toFixed(2)} ${q?.width.toFixed(2)}x${q?.height.toFixed(2)}`); }
      await sleep(9000);
      if (!fe || !cv || !g || !before) { log(`selgap ${tool} ${id}: no frame/canvas`); continue; }
      const fr = fe.getBoundingClientRect(), sw = parseFloat(getComputedStyle(fe).strokeWidth || '0') || 0;
      const after = g.getImageData(0, 0, cv.width, cv.height).data;
      const cr = cv.getBoundingClientRect(), sx = cv.width / cr.width, sy = cv.height / cr.height;
      let a = cv.width, b = cv.height, c = -1, e = -1;
      for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (Math.abs(after[i] - before[i]) + Math.abs(after[i + 1] - before[i + 1]) + Math.abs(after[i + 2] - before[i + 2]) > 60) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > e) e = y; }
      }
      const L = cr.left + a / sx, T = cr.top + b / sy, R = cr.left + (c + 1) / sx, B = cr.top + (e + 1) / sy;
      const f = (v: number) => v.toFixed(2);
      log(`selgap ${tool} ${id}: top ${f(T - fr.top - sw / 2)} bottom ${f(fr.bottom - sw / 2 - B)} left ${f(L - fr.left - sw / 2)} right ${f(fr.right - sw / 2 - R)} (frame ${f(fr.width)}x${f(fr.height)} sw ${sw} dpr ${devicePixelRatio} canvas ${cv.width}/${f(cr.width)})`);
      const del = findButton(/^刪除$/); if (del) { click(del); await sleep(1000); }
    }
  };
  await provideFiles(1);
  click(await waitFor(() => findButton(TOOL_ENTRY.collage), 15000, '創意拼圖按鈕'));
  await sleep(9000);
  await measure('creative', async () => {
    const tab = document.querySelector('[data-creative-tab=add]') as HTMLElement | null; if (tab) click(tab); await sleep(800);
    const add = findButton(/^新增貼圖/); if (add) { click(add); await sleep(800); }
  }, () => {
    return [...document.querySelectorAll('svg rect')].find(el => el.getAttribute('stroke') === '#fff' && !el.hasAttribute('data-base-selection-rect')) || null;
  });
}

/* 去背 PNG × 特效：做一張點陣風格的大張去背 PNG，匯入拼圖工具，逐一套用每個特效、濾鏡。
   每一步都先寫記錄再動手：如果 WebContent 被系統砍掉，記錄會停在出事的那一步。 */
async function makeAlphaPng(): Promise<File> {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 3000;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 3000; y += 30) for (let x = 0; x < 3000; x += 30) {
    g.fillStyle = `hsl(${(x + y) % 360},80%,55%)`; g.beginPath(); g.arc(x + 15, y + 15, 4 + ((x * 7 + y * 13) % 10), 0, Math.PI * 2); g.fill();
  }
  const blob: Blob = await new Promise(r => c.toBlob(b => r(b!), 'image/png'));
  c.width = c.height = 0;
  return new File([blob], 'dots.png', { type: 'image/png', lastModified: Date.now() });
}
async function scenarioAlphaFx(tool: string) {
  const base = await makePhoto(-1), alpha = await makeAlphaPng();
  log(`alphafx ${tool}: png ${alpha.size} bytes`);
  let calls = 0;
  (window as any).__abaiQAFiles = (filter: string) => { calls++; log(`import intercepted #${calls} (${filter})`); return calls === 1 ? [base] : [alpha]; };
  click(await waitFor(() => findButton(tool === 'layout' ? TOOL_ENTRY.layout : TOOL_ENTRY.collage), 15000, '拼圖按鈕'));
  await sleep(9000);
  if (tool === 'layout') {
    const add = findButton(/^新增內容$/); if (add) { click(add); await sleep(800); }
  } else {
    const tab = document.querySelector('[data-creative-tab=add]') as HTMLElement | null; if (tab) click(tab); await sleep(800);
  }
  const imp = findButton(/匯入圖片/); if (!imp) { log('alphafx: 找不到匯入圖片'); logButtons('alphafx'); return; }
  click(imp); await sleep(7000);
  if (tool === 'layout') {
    const els = [...document.querySelectorAll('[data-floating-id]')]; const el = els[els.length - 1] as HTMLElement | undefined;
    if (el) { const r = el.getBoundingClientRect(); await tapAt(r.left + r.width / 2, r.top + r.height / 2); await sleep(1500); }
  }
  const adj = findButton(/^圖片調整$/); if (!adj) { log('alphafx: 找不到圖片調整'); logButtons('alphafx'); return; }
  click(adj); await sleep(2500);
  const fxTab = [...buttons()].reverse().find(b => (b.textContent || '').trim() === '特效'); if (fxTab) click(fxTab); await sleep(2500);
  const ids = [...document.querySelectorAll('[data-fx-card]')].map(e => e.getAttribute('data-fx-card') || '').filter(Boolean);
  log(`alphafx ${tool}: ${ids.length} fx cards`);
  for (const id of ids) {
    log(`alphafx ${tool}: apply ${id}`);
    const el = document.querySelector(`[data-fx-card="${id}"]`) as HTMLElement | null; if (el) click(el);
    await sleep(2200);
    log(`alphafx ${tool}: ok ${id}`);
  }
  const fl = [...buttons()].reverse().find(b => (b.textContent || '').trim() === '濾鏡'); if (fl) click(fl); await sleep(2000);
  const luts = [...document.querySelectorAll('[data-lut-card]')].slice(0, 8) as HTMLElement[];
  for (const l of luts) { log(`alphafx ${tool}: lut ${l.getAttribute('data-lut-card')}`); click(l); await sleep(2000); }
  log(`alphafx ${tool}: done`);
}

/* 去背圖 × 調節滑桿：顏色（按住時 vs 放開閒置）與滑順度（每格幾毫秒）。
   alphaidle-<tool>-<alpha|opaque>。每個階段都寫記錄，CI 每 4 秒截一張圖可以對照。 */
async function makeTestPng(alpha: boolean): Promise<File> {
  const c = document.createElement('canvas'); c.width = 1600; c.height = 1600;
  const g = c.getContext('2d')!;
  if (!alpha) { g.fillStyle = '#000'; g.fillRect(0, 0, 1600, 1600); }
  g.fillStyle = 'rgb(200,40,40)'; g.beginPath(); g.arc(800, 800, 600, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(40,160,40,0.5)'; g.beginPath(); g.arc(800, 800, 200, 0, Math.PI * 2); g.fill();
  const blob: Blob = await new Promise(r => c.toBlob(b => r(b!), 'image/png'));
  c.width = c.height = 0;
  return new File([blob], alpha ? 'cut.png' : 'opaque.png', { type: 'image/png', lastModified: Date.now() });
}
async function scenarioAlphaIdle(tool: string, kind: string) {
  const base = await makePhoto(-1), img = await makeTestPng(kind !== 'opaque');
  let calls = 0;
  (window as any).__abaiQAFiles = () => { calls++; return calls === 1 ? [base] : [img]; };
  click(await waitFor(() => findButton(tool === 'layout' ? /^跨頁拼圖$|跨頁拼圖/ : TOOL_ENTRY.collage), 20000, '拼圖按鈕'));
  await sleep(9000);
  if (tool === 'layout') { const add = findButton(/^新增內容$/); if (add) { click(add); await sleep(800); } }
  else { const tab = document.querySelector('[data-creative-tab=add]') as HTMLElement | null; if (tab) click(tab); await sleep(800); }
  const imp = findButton(/匯入圖片/); if (!imp) { log('alphaidle: 找不到匯入圖片'); logButtons('alphaidle'); return; }
  click(imp); await sleep(6000);
  if (tool === 'layout') {
    const els = [...document.querySelectorAll('[data-floating-id]')]; const el = els[els.length - 1] as HTMLElement | undefined;
    if (el) { const r = el.getBoundingClientRect(); await tapAt(r.left + r.width / 2, r.top + r.height / 2); await sleep(1500); }
  }
  log(`alphaidle ${tool} ${kind}: REST (no edit) t=${Math.round(performance.now())}`);
  await sleep(6000);
  const adj = findButton(/^圖片調整$/); if (!adj) { log('alphaidle: 找不到圖片調整'); logButtons('alphaidle'); return; }
  click(adj); await sleep(2000);
  const tabs = [...buttons()].map(b => (b.textContent || '').trim()).filter(t => ['濾鏡', '調節', '特效', '造型', '外觀', '構圖'].includes(t));
  log(`alphaidle ${tool} ${kind}: tabs ${tabs.join(' ')}`);
  const tune = [...buttons()].reverse().find(b => (b.textContent || '').trim() === '調節'); if (tune) click(tune); await sleep(1200);
  const sat = buttons().find(b => /飽和度$/.test((b.textContent || '').trim()) && !/自然/.test(b.textContent || '')); if (sat) click(sat); await sleep(1200);
  const range = document.querySelector('input[type=range]') as HTMLInputElement | null;
  if (!range) { log('alphaidle: 沒有滑桿'); return; }
  // 拖滑桿 3 秒：每一格改一次值，量每格間隔
  const rr = range.getBoundingClientRect();
  range.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 9, pointerType: 'touch', clientX: rr.left + rr.width / 2, clientY: rr.top + rr.height / 2 }));
  const min = +range.min, max = +range.max;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  const gaps: number[] = []; let last = performance.now(); const t0 = last;
  while (performance.now() - t0 < 3000) {
    const ph = (performance.now() - t0) / 3000;
    const v = min + (max - min) * (0.5 + 0.45 * Math.sin(ph * Math.PI * 4));
    setter.call(range, String(Math.round(v)));
    range.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => requestAnimationFrame(r));
    const now = performance.now(); gaps.push(now - last); last = now;
  }
  gaps.sort((a, b) => a - b);
  const avg = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  log(`alphaidle ${tool} ${kind}: slider frames ${gaps.length} avg ${avg.toFixed(1)}ms p90 ${gaps[Math.floor(gaps.length * 0.9)].toFixed(1)}ms max ${gaps[gaps.length - 1].toFixed(1)}ms`);
  setter.call(range, String(Math.round(min + (max - min) * 0.85))); range.dispatchEvent(new Event('input', { bubbles: true }));
  log(`alphaidle ${tool} ${kind}: HOLDING t=${Math.round(performance.now())}`);
  await sleep(6000);
  range.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 9, pointerType: 'touch' }));
  range.dispatchEvent(new Event('change', { bubbles: true }));
  log(`alphaidle ${tool} ${kind}: RELEASED t=${Math.round(performance.now())}`);
  await sleep(9000);
  log(`alphaidle ${tool} ${kind}: IDLE done t=${Math.round(performance.now())}`);
}

/* 選中框四邊縫隙 × 縮放：用兩指 pointer 事件縮放貼圖本身、再縮放整個畫面，每一步量四邊（亞像素） */
async function scenarioZoomGap() {
  const raf = () => new Promise<number>(r => requestAnimationFrame(r));
  await provideFiles(1);
  click(await waitFor(() => findButton(TOOL_ENTRY.collage), 15000, '創意拼圖按鈕'));
  await sleep(9000);
  const tab = document.querySelector('[data-creative-tab=add]') as HTMLElement | null; if (tab) click(tab); await sleep(800);
  const add = findButton(/^新增貼圖/); if (add) { click(add); await sleep(800); }
  const it = document.querySelector('button[aria-label="square-f"]') as HTMLElement | null; if (it) click(it); await sleep(2500);
  const cv = () => [...document.querySelectorAll('canvas')].filter(c => visible(c)).sort((a, b) => b.width * b.height - a.width * a.height)[0] as HTMLCanvasElement;
  const frameEl = () => [...document.querySelectorAll('svg rect')].find(el => el.getAttribute('stroke') === '#fff' && !el.hasAttribute('data-base-selection-rect')) as SVGRectElement | undefined;
  const measure = (tag: string) => {
    const e = frameEl(); if (!e) { log(`zoomgap ${tag}: no frame`); return; }
    const r = e.getBoundingClientRect(), sw = parseFloat(getComputedStyle(e).strokeWidth) || 0;
    const c = cv(), cr = c.getBoundingClientRect(), sx = c.width / cr.width, sy = c.height / cr.height;
    const x0 = Math.max(0, Math.floor((r.left - 6 - cr.left) * sx)), y0 = Math.max(0, Math.floor((r.top - 6 - cr.top) * sy));
    const W = Math.min(c.width - x0, Math.ceil((r.width + 12) * sx)), H = Math.min(c.height - y0, Math.ceil((r.height + 12) * sy));
    if (W <= 0 || H <= 0) { log(`zoomgap ${tag}: off canvas`); return; }
    const d = c.getContext('2d')!.getImageData(x0, y0, W, H).data;
    const cov = (x: number, y: number) => { const i = (y * W + x) * 4; return Math.abs(d[i] - d[i + 2]) < 12 ? Math.min(d[i], d[i + 1], d[i + 2]) / 255 : 0; };
    const cx = Math.floor(W * 0.3), ry = Math.floor(H * 0.3);
    let fy = -1, ly = -1, fx = -1, lx = -1;
    for (let y = 0; y < H; y++) if (cov(cx, y) > 0.03) { fy = y; break; }
    for (let y = H - 1; y >= 0; y--) if (cov(cx, y) > 0.03) { ly = y; break; }
    for (let x = 0; x < W; x++) if (cov(x, ry) > 0.03) { fx = x; break; }
    for (let x = W - 1; x >= 0; x--) if (cov(x, ry) > 0.03) { lx = x; break; }
    const T = cr.top + (y0 + fy + 1 - cov(cx, fy)) / sy, B = cr.top + (y0 + ly + cov(cx, ly)) / sy;
    const L = cr.left + (x0 + fx + 1 - cov(fx, ry)) / sx, R = cr.left + (x0 + lx + cov(lx, ry)) / sx;
    const g = (v: number) => v.toFixed(3);
    log(`zoomgap ${tag}: T ${g(T - r.top - sw / 2)} B ${g(r.bottom - sw / 2 - B)} L ${g(L - r.left - sw / 2)} R ${g(r.right - sw / 2 - R)} | frame ${g(r.left)},${g(r.top)} ${g(r.width)}x${g(r.height)} canvas ${c.width}x${c.height} css ${g(cr.width)}x${g(cr.height)} @${g(cr.left)},${g(cr.top)} dpr ${devicePixelRatio}`);
  };
  const pinch = async (x: number, y: number, f: number) => {
    const c = cv(); const pe = (type: string, id: number, px: number, py: number) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: px, clientY: py, pointerType: 'touch', pointerId: id, isPrimary: id === 11 }));
    const d0 = 30;
    pe('pointerdown', 11, x - d0, y); await raf(); pe('pointerdown', 12, x + d0, y); await raf();
    for (let i = 1; i <= 8; i++) { const d = d0 * (1 + (f - 1) * i / 8); pe('pointermove', 11, x - d, y + i * 0.37); pe('pointermove', 12, x + d, y - i * 0.37); await raf(); }
    const d = d0 * f; pe('pointerup', 12, x + d, y); pe('pointerup', 11, x - d, y); await sleep(1500);
  };
  measure('start');
  for (let i = 0; i < 6; i++) {
    const e = frameEl(); if (!e) break; const r = e.getBoundingClientRect();
    await pinch(r.left + r.width / 2, r.top + r.height / 2, 1.13); measure(`obj${i}`);
    await sleep(2500);
  }
  for (let i = 0; i < 6; i++) {
    const c = cv().getBoundingClientRect();
    await pinch(c.left + 40, c.bottom - 40, 1.11); measure(`view${i}`);
    await sleep(2500);
  }
}

/* 選中框：進編輯 → 濾鏡選第三張 → 記下卡片位置（CI 截圖後放大看四個角）→ 特效選一張 → 模板 */
async function scenarioRings() {
  await provideFiles(1);
  const btn = await waitFor(() => findButton(TOOL_ENTRY.edit), 15000, '編輯按鈕');
  click(btn);
  await sleep(6000);
  const tab = (name: string) => buttons().find(b => (b.textContent || '').trim() === name);
  const rectOf = (el: Element) => { const r = el.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)}x${Math.round(r.height)}`; };
  const f = tab('濾鏡'); if (f) click(f);
  await sleep(1500);
  const cards = Array.from(document.querySelectorAll('[data-filter-card]')) as HTMLElement[];
  if (cards[2]) { click(cards[2]); await sleep(2500); const box = cards[2].firstElementChild || cards[2]; log(`rings filter card rect ${rectOf(box)} dpr ${devicePixelRatio}`); }
  await sleep(4000);
  const fx = tab('特效'); if (fx) click(fx);
  await sleep(1500);
  const fxCards = Array.from(document.querySelectorAll('[data-effect-card], [data-fx-card]')) as HTMLElement[];
  log(`rings fx cards ${fxCards.length}`);
  await sleep(4000);
}

// 合成滑桿事件後等到下一個動畫回呼，包含畫布重畫。不是手指到螢幕的延遲。
async function scenarioOccupancy() {
  const files = [await makeSized(4032, 3024, 0)];
  (window as any).__abaiQAFiles = () => files;
  click(await waitFor(() => findButton(TOOL_ENTRY.collage), 20000, '創意拼圖入口'));
  const tab = await waitFor(() => document.querySelector<HTMLElement>('[data-creative-tab="setting"]'), 30000, '排版');
  click(tab);
  const slider = await waitFor(() => document.querySelector<HTMLInputElement>('[data-creative-occupancy] input'), 10000, '佔比');
  await sleep(2000);
  const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  const label = () => document.querySelector('[data-creative-occupancy-value]')?.textContent;
  const samples: number[] = [];
  // 44 與 46 在介面都會四捨五入為 1/2.8。三段使用不同終值，同時核對數字和標籤。
  for (const start of [15, 95, 15]) {
    const before = label();
    await frame();
    const times: number[] = [];
    slider.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    for (let i = 0; i < 30; i++) {
      const t = performance.now();
      set.call(slider, String(start + (start === 15 ? i : -i)));
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await frame();
      times.push(performance.now() - t);
    }
    slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await sleep(500);
    const expected = start === 15 ? 44 : 66;
    const current = document.querySelector<HTMLInputElement>('[data-creative-occupancy] input');
    if (!current || Number(current.value) !== expected || label() !== (expected === 44 ? '1/2.8' : '1/3.6')) {
      throw Error('佔比未提交 ' + current?.value + ' ' + label());
    }
    samples.push(...times);
    log('occupancy ' + JSON.stringify({ before, after: label(), first: times[0], max: Math.max(...times) }));
  }
  samples.sort((a, b) => a - b);
  log('occupancy ' + JSON.stringify({ n: samples.length, median: samples[45], p95: samples[85], over50: samples.filter(t => t > 50).length }));
}

// 只用程式產生的色塊，不讀寫相簿。直接驗證畫布到最終 HEIC 的尺寸、接縫與色域。
async function scenarioPixelCheck() {
  const { drawCoveredPhoto } = await import('./coveredPhoto');
  const { exportHeic } = await import('./heicExport');
  const make = (w: number, h: number) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c.getContext('2d', { colorSpace: 'display-p3' })!;
  };
  const source = make(128, 96), frame = make(4032, 3024);
  source.fillStyle = 'color(display-p3 0 1 0)';
  source.fillRect(0, 0, 128, 96);
  source.fillStyle = '#808080';
  source.fillRect(0, 0, 64, 96);
  const split = 2016.375;
  drawCoveredPhoto(frame, source.canvas, 0, 0, 128, 96, 0, 0, split, 3024);
  drawCoveredPhoto(frame, source.canvas, 0, 0, 128, 96, split, 0, 4032 - split, 3024);
  const seam = frame.getImageData(2015, 0, 3, 3024).data;
  for (let i = 3; i < seam.length; i += 4) if (seam[i] !== 255) throw Error('拼圖接縫露底');
  const start = performance.now();
  const url = await exportHeic(frame.canvas);
  try {
    const ms = Math.round(performance.now() - start);
    const image = new Image(); image.src = url;
    await image.decode();
    const decoded = make(64, 48);
    decoded.drawImage(image, 0, 0, 64, 48);
    const sample = (x: number) => Array.from(decoded.getImageData(x, 24, 1, 1, { colorSpace:'display-p3' }).data);
    const green = sample(24), gray = sample(8);
    const size = [image.naturalWidth, image.naturalHeight];
    const maxError = Math.max(green[0], 255 - green[1], green[2], ...gray.slice(0, 3).map(v => Math.abs(v - 128)));
    log('pixelcheck ' + JSON.stringify({ size, ms, green, gray, maxError, holes: 0 }));
    if (size[0] !== 4032 || size[1] !== 3024 || maxError > 6) throw Error('HEIC 尺寸或色塊不符');
  } finally {
    URL.revokeObjectURL(url);
    frame.canvas.width = source.canvas.width = 1;
  }
}

export async function runNativeQA(forced?: string) {
  if (running) return;
  const probe = Promise.race([nativePlugin<QAApi>('ABAIQA'), new Promise<null>(r => setTimeout(() => r(null), 3000))]);
  qa = await probe;
  let scenario = forced || '';
  if (!scenario && qa) {
    try { scenario = (await qa.scenario()).scenario; } catch (e: any) { buf.push(`scenario() failed: ${String(e?.message ?? e)}`); }
  }
  if (!scenario) return;
  if (running) return;
  running = true;
  if (!qa) buf.push('plugin ABAIQA not reachable from web; logging through window.__abaiQALog');
  /* 測試時不要被「這版沒有原生功能」之類的提示框卡住，提示內容照樣記下來 */
  (window as any).__abaiRawAlert ??= window.alert.bind(window); (window as any).__abaiQARefs = true;   // 測試加的仿色參考圖不存進使用者的圖庫
  window.alert = (m?: unknown) => log(`alert: ${String(m)}`);
  window.addEventListener('error', e => log(`js error: ${e.message}`));
  window.addEventListener('unhandledrejection', e => log(`js rejection: ${String((e as PromiseRejectionEvent).reason?.message ?? (e as PromiseRejectionEvent).reason)}`));
  /* 模擬的手指也要送進原生（真手指原生自己收得到）。以前每個測試各送各的，漏送的項目等於沒測到原生縮放（51c35fe9 tuneCollageZoom） */
  { const api = nativePlugin<any>('NativeCollageLayer').catch(() => null); let nat: any = null; void api.then(a => { nat = a; });
    for (const [ev, type] of [['pointerdown', 'down'], ['pointermove', 'move'], ['pointerup', 'up'], ['pointercancel', 'up']] as const)
      window.addEventListener(ev, e => { if (e.isTrusted || e.pointerType !== 'touch' || !nat?.qaTouch || !(e.target instanceof Element) || !(e.target.closest('[data-creative-stage]') || e.target.closest('[data-stretch-handle]') && document.querySelector('[data-creative-stage]'))) return;   // 四邊的把手畫在畫面框外面（真手指原生一樣收得到）
        void nat.qaTouch({ type, id: e.pointerId, x: e.clientX, y: e.clientY }).catch(() => {}); }, true); }
  log(`start ${scenario}`);
  if (scenario === 'template-cold-scroll') {
    // No test runner, heavy GPU diagnostics, recording or photo writes.
    try {
      const cover = await waitFor(() => document.querySelector<HTMLElement>('.template-compare'), 4000, 'template cover');
      const scroller = cover.closest<HTMLElement>('.home-scroll');
      if (!scroller) throw Error('missing home scroll surface');
      const target = scroller.scrollTop + cover.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 75;
      const gaps: number[] = [];
      const info = await new Promise<{ readyMs: number; maxGap: number; frames: number; late: number }>((resolve, reject) => {
        let start = -1, prev = -1, ready = -1;
        function tick(t: number) {
          if (start < 0) start = t;
          const time = t - start;
          if (time <= 380) scroller!.scrollTop = target * (1 - Math.pow(1 - Math.min(1,time/350), 3));
          if (cover!.hasAttribute('data-compare-running') && ready < 0) ready = t;
          if (ready >= 0 && prev >= ready) gaps.push(t - prev);
          prev = t;
          if (ready >= 0 && t - ready >= 1000) {
            resolve({ readyMs:Math.round(ready-start), maxGap:Math.round(Math.max(...gaps)), frames:gaps.length, late:gaps.filter(gap=>gap>25).length });
          } else if (time < 4500) requestAnimationFrame(tick);
          else reject(Error('template divider did not start'));
        }
        requestAnimationFrame(tick);
      });
      log('template-cold-scroll result ' + JSON.stringify(info));
    } catch (e) { log('template-cold-scroll failed ' + String(e)); }
    return;
  }

  /* 1/2：ABAI 完全關著時點範本檔 → 打開 ABAI 並直接進到那份拼圖。電腦用「關掉再帶檔案網址打開」重現，測完只刪這次新增的那一份 */
  if (scenario === 'templatecold') {
    const say = (ok: boolean, m: string) => log(`${ok ? '✅' : '❌'} 冷啟動開範本：${m}`), box = () => (window as any).__abaiLayoutQA, t0 = performance.now();
    if (sessionStorage.getItem('abai-qa-cold2')) {   // 第二段：同一次開 App、網頁重新載入 → 不能再打開一次同一份範本
      sessionStorage.removeItem('abai-qa-cold2'); let again = false; while (performance.now() - t0 < 8000) { if (box()?.floats?.().length) { again = true; break; } await sleep(50); }
      say(!again, '網頁重新載入後不會又打開一次'); const { Filesystem, Directory } = await import('@capacitor/filesystem'); await Filesystem.deleteFile({ path: 'qa-cold.abaitemplate', directory: Directory.Documents }).catch(() => {});
      log('冷啟動開範本 結束'); return;
    }
    try {
      const url = (await (await import('@capacitor/app')).App.getLaunchUrl())?.url ?? ''; { const { Filesystem, Directory } = await import('@capacitor/filesystem'), here = (await Filesystem.getUri({ path: 'qa-cold.abaitemplate', directory: Directory.Documents })).uri; if (!url) { log(`範本位置 ${here}`); return; } if (url !== here) log(`⚠ 資料夾換了位置：${here}`); }   // 每次重裝資料夾位置會變，電腦先不帶檔案開一次問位置
      say(/\.abaitemplate$/i.test(url), 'iOS 帶著範本檔把 ABAI 叫起來');
      let n = 0; while (performance.now() - t0 < 30000) { n = box()?.floats?.().length ?? 0; if (n) break; await sleep(50); }
      say(n > 0, `自動進到拼圖，${n} 個物件；開 App 後 ${Math.round(performance.now())} 毫秒`);
      await sleep(3000); const f = box()?.floats?.() ?? [], slots = f.filter((_: any, i: number) => box().photo(i).slot);
      say(slots.length === 2, `空格子（要 2 個） ${slots.length} 個`); say(typeof (window as any).__abaiQAResume !== 'function', '沒有同時跳出「要繼續上次的編輯嗎」擋在上面');
      const { listLayoutProjects, deleteLayoutProject } = await import('./collageDraft'), born = Date.now() - performance.now(), mine = (await listLayoutProjects()).filter(v => v.at >= born);
      (window as any).__abaiQAExitAnswer = 'discard'; await backHome(); await sleep(1200);
      const left = (await listLayoutProjects()).filter(v => mine.some(m => m.id === v.id));
      if (mine.length === 1) { if (left.length) await deleteLayoutProject(mine[0].id); say(!(await listLayoutProjects()).some(v => v.id === mine[0].id), '只多了一份新的拼圖，測完已刪掉'); } else say(false, `新增了 ${mine.length} 份，沒有刪`);
    } catch (e) { say(false, String(e)); }
    await sleep(1500); sessionStorage.setItem('abai-qa-cold2', '1'); location.reload(); return;
  }

  /* 閃退時要知道「當時誰佔了記憶體」：GPU 貼圖記帳＋畫布用量，每 0.25 秒送給原生（見 utils/qaGpuTrace）。
     紀錄裡「被關掉前最後回報」就會帶著這一段，一次測試就能定位，不必為了找位置再跑一次 */
  try {
    const [{ installGpuTrace, gpuTraceSummary, heapTraceSummary }, { setStabilityExtra, stabilityBeatNow }] = await Promise.all([import('./qaGpuTrace'), import('./stability')]);
    installGpuTrace();
    setStabilityExtra(() => `｜畫布 ${canvasMB()}MB；${gpuTraceSummary()}；${heapTraceSummary()}`);
    window.setInterval(() => { if (!(window as any).__abaiQuietBeat) stabilityBeatNow(); }, 250);   // 12/21 第十一輪：量卡頓來源時可暫停
  } catch { /* 裝不上就照舊 */ }
  await sleep(4000);
  try {
    if (scenario.startsWith('full')) await scenarioFull(Number(scenario.split('-')[1]) || 1);
    else if (scenario.startsWith('stress')) await scenarioStress(Number(scenario.split('-')[1]) || 8);
    else if (scenario === 'save') await scenarioSave();
    else if (scenario === 'video') await scenarioVideo();
    else if (scenario === 'gallery') await scenarioGallery();
    else if (scenario === 'camfx') await scenarioCamFx();
    else if (scenario === 'occupancy') await scenarioOccupancy();
    else if (scenario === 'p0check') {
      const { verifyExports } = await import('../tests/quality/p0check');
      await verifyExports(log, () => encodeTest('native', 60));
    }
    else if (scenario === 'pixelcheck') await scenarioPixelCheck();
    else if (scenario === 'widesave') await scenarioWideSave();
    else if (scenario === 'stickerperf') await scenarioStickerPerf();
    else if (scenario === 'selgap') await scenarioSelGap();
    else if (scenario === 'zoomgap') await scenarioZoomGap();
    else if (scenario.startsWith('alphafx')) await scenarioAlphaFx(scenario.split('-')[1] || 'collage');
    else if (scenario.startsWith('alphaidle')) await scenarioAlphaIdle(scenario.split('-')[1] || 'collage', scenario.split('-')[2] || 'alpha');
    else if (scenario === 'rings') await scenarioRings();
    else if (scenario === 'layoutvideo') await scenarioLayoutVideo();
    else if (scenario.startsWith('pro-')) await scenarioPro(scenario);
    // draftsave 後重開執行 draftcheck，與自動儲存共用逐張曝光及復原檢查。
    else if (scenario === 'draftsave') await scenarioDraftPrep(true);
    else if (scenario === 'draftprep') await scenarioDraftPrep();
    else if (scenario === 'draftcheck') await scenarioDraftCheck();
    else if (scenario === 'layoutundo') await scenarioLayoutUndo();
    else if (scenario === 'oddvideo') await scenarioOddVideo();
    else if (scenario === 'creativevideo') await scenarioCreativeVideo();
    else if (scenario.startsWith('tool:')) await scenarioTool(scenario.slice(5));
    log(`end ${scenario}`);
  } catch (e: any) {
    log(`FAILED ${scenario}: ${String(e?.message ?? e)}`);
    logButtons('at failure');
  }
}
