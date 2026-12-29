/**
 * 原生外殼（Capacitor）的橋接。
 *
 * 這個檔案只有一條規矩：**網頁版跑起來，要跟沒有這個檔案時一模一樣。**
 * 所以每一個原生外掛都用 `await import(...)` 延遲載入 —— Vite 會把它們切成
 * 獨立的 chunk，瀏覽器永遠不會去下載，也就談不上影響。
 *
 * 唯一靜態引入的是 @capacitor/core。它在網頁裡只是一層很薄的空殼，
 * isNativePlatform() 直接回 false，不碰 DOM、不發請求、不註冊任何東西。
 */
import { Capacitor } from '@capacitor/core';
import { nativePlugin } from './nativeBridge';

/**
 * 現在是不是跑在包好的 App 裡？
 *
 * 注意：**「加到主畫面」的 PWA 一樣回 false**。那個本質上還是 Safari，
 * 走的是網頁那條路 —— 這正是我們要的，不能讓現有使用者的行為變掉。
 */
/** 「加到主畫面」的網頁版（不是包好的 App）。那一版的 WebKit 有自己的視窗怪現象，
 *  幾個工具要額外補償；包好的 App 沒有這個現象，套了反而整個畫面往下移 */
export const isHomeScreenWebApp = (): boolean =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true && !isNative();

export { isNative } from './isNative';
import { isNative } from './isNative';
import { IS_QA_APP } from './appVariant';

/**
 * App 的自訂網址協定。第三方登入授權完，系統瀏覽器要靠它把使用者送回 App。
 * 這個字串必須同時對上三個地方，改一個就要改三個：
 *   ① capacitor.config.ts 的 appId
 *   ② iOS 專案 Info.plist 的 CFBundleURLSchemes
 *   ③ Supabase 後台 → Authentication → URL Configuration → Redirect URLs
 */
export const APP_SCHEME = IS_QA_APP ? 'com.abai.photo.qa' : 'com.abai.photo';

/**
 * App 啟動時做一次的原生設定。網頁環境會在第一行就回去，一個外掛都不會載。
 *
 * 狀態列：字設成白色，畫面延伸到狀態列和動態島後面，跟「加到主畫面」的版本一樣
 * （版面是照那一版調的；index.html 也讓 App 走 navigator.standalone 那條判斷）。
 * 另外裝上系統照片選擇器、觸覺回饋、照實際記憶體調整的照片快取預算。
 */
export async function setupNativeShell(): Promise<void> {
  if (!isNative()) return;
  /* 自動測試（只有 CI 用啟動參數打開時才會做事；不等下面任何一步） */
  (window as any).__abaiQA = (s: string) => { void import('./nativeQA').then(m => m.runNativeQA(s)).catch(e => ((window as any).__abaiQALog ||= []).push(`import failed ${String(e)}`)); };
  /* 正式版（Release）沒有自動測試外掛：連測試程式都不載入 */
  // The QA build is also used normally. Ask for an actual scenario before
  // parsing the diagnostic bundle and all of its image/rendering dependencies.
  if (Capacitor.isPluginAvailable('ABAIQA')) {
    void nativePlugin<{ scenario(): Promise<{ scenario: string }> }>('ABAIQA')
      .then(plugin => plugin?.scenario()).then(result => {
        if (result?.scenario) (window as any).__abaiQA(result.scenario);
      }).catch(e => ((window as any).__abaiQALog ||= []).push(`scenario probe failed ${String(e)}`));
  }
  /* 原生功能：系統照片選擇器、觸覺回饋、照系統實際記憶體調整的照片快取預算 */
  try {
    const [{ installNativeFilePicker }, { prepareHaptics }, { watchNativeMemoryBudget }] = await Promise.all([
      import('./nativePhotos'), import('./haptics'), import('./nativeImage'),
    ]);
    installNativeFilePicker();
    /* 相簿的去背判斷先在背景做好（見 utils/nativeGallery 的 warmGalleryAlpha） */
    void import('./nativeGallery').then(m => m.warmGalleryAlpha()).catch(() => {});
    prepareHaptics();
    /* iPhone 的網頁沒有 navigator.vibrate：App 裡接到原生的觸覺回饋，原本寫好的震動點就都會震 */
    const { haptic } = await import('./haptics');
    try {
      Object.defineProperty(navigator, 'vibrate', {
        configurable: true,
        value: (pattern: number | number[]) => {
          const ms = Array.isArray(pattern) ? Math.max(0, ...pattern) : pattern;
          if (ms > 0) haptic(ms >= 30 ? 'snap' : 'press');
          return true;
        },
      });
    } catch { /* 改不了就算了 */ }
    void watchNativeMemoryBudget();
    syncSpinners();
    /* 測試期的保險：這版 App 沒有包到原生外掛的話（打包時漏了步驟），直接講清楚，
       不要默默退回網頁的選照片和存檔，讓人以為是 bug */
    const { nativePlugin } = await import('./nativeBridge');
    if (!(await nativePlugin('NativePhotos'))) {
      setTimeout(() => alert('這個版本沒有包到 ABAI 的原生功能（系統相簿、直接存相簿等）。\n請在 Mac 上執行 ios/prepare-device.sh 重新打包後再裝一次。'), 1500);
    }
  } catch { /* 舊版 App 沒有這些外掛：照網頁的方式跑 */ }
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    // Capacitor 的命名是以「背景」為準：Style.Dark ＝ 深色背景，所以字是白的。
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setOverlaysWebView({ overlay: true });
  } catch {
    /* 外掛沒裝、或這個平台不支援，就當作沒這回事 —— 不能因此讓 App 起不來 */
  }
}

/* 畫面上先後出現的轉圈（相簿讀檔 → 匯入、匯出 → 存相簿）其實是不同的元素，
   各自從頭開始轉，接手的那一下會「跳一格」，看起來像兩段轉圈。
   App 裡把所有轉圈的動畫都對齊同一個時鐘：換手時角度連續，看起來就是同一個一直在轉。 */
function syncSpinners() {
  const align = (root: ParentNode) => {
    /* 在畫面畫出來之前就對齊（不等下一格），才不會先轉一格再跳 */
    const els = root.querySelectorAll?.('.animate-spin, .animate-pulse') ?? [];
    els.forEach(el => el.getAnimations?.().forEach(a => { try { if (a.startTime !== 0) a.startTime = 0; } catch { /* 不支援就算了 */ } }));
  };
  new MutationObserver(list => {
    let hit = false;
    for (const m of list) m.addedNodes.forEach(n => { if (n.nodeType === 1) hit = true; });
    if (hit) { align(document); rememberBusyLabel(); }
  }).observe(document.body, { childList: true, subtree: true });
}

/* 記住最近一次全畫面轉圈下方的字（「儲存中」「正在匯出成品」…）：
   成品頁等存相簿時蓋的那一層用同一句，看起來就是同一段 */
function rememberBusyLabel() {
  const el = document.querySelector('[data-busy-label]') as HTMLElement | null;
  if (el && !el.closest('[data-abai-save-cover]')) (window as any).__abaiBusyLabel = { text: el.textContent || '', cls: el.className, at: Date.now() };
}

/** 看大圖時把狀態列收起來（跟系統相簿一樣），離開再放回來。網頁版、外掛不在就什麼都不做 */
export async function setStatusBarHidden(hidden: boolean): Promise<void> {
  if (!isNative()) return;
  try {
    const { StatusBar, Animation } = await import('@capacitor/status-bar');
    if (hidden) await StatusBar.hide({ animation: Animation.Fade });
    else await StatusBar.show({ animation: Animation.Fade });
  } catch { /* 不支援就算了 */ }
}
