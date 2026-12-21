import { batchCap } from '../utils/batchLimit';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ms as motionMs, sheetOpenEase, sheetCloseEase } from '../utils/motionTimings';

/* ── 只用 transform 的「放大＋裁切」動畫（FLIP）──
 * 原本用 clip-path 的 inset 做裁切：iOS 的瀏覽器引擎沒辦法把 clip-path 交給 GPU，每一格都要主執行緒重畫整張大圖，容易掉格。
 * 改成：外框負責「裁切窗＋縮放位移」（overflow: hidden），裡面的內容反向縮放回原本的比例 —— 兩個都只是 transform，
 * 整段交給 GPU 合成，主執行緒再忙也不掉格。中間的比例要逐格算（只給頭尾兩格，中途會被拉扁），所以照速度曲線預先算 40 格。
 * 狀態：tx／ty 位移、s 縮放、ix／iy 元素自己座標上左右／上下各裁掉多少（w×h 是元素沒變形時的大小） */
type CropState = { tx: number; ty: number; s: number; ix: number; iy: number; o?: number };
const bezierEase = (x1: number, y1: number, x2: number, y2: number) => (t: number) => {
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 30; i++) { u = (lo + hi) / 2; const x = 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u; if (x < t) lo = u; else hi = u; }
  return 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
};
const IOS_EASE = bezierEase(0.32, 0.72, 0, 1);
function flipCrop(outer: HTMLElement, inners: HTMLElement[], w: number, h: number, a: CropState, b: CropState,
  duration: number, fill: 'none' | 'forwards' = 'none', ease: (t: number) => number = IOS_EASE): Promise<void> {
  /* 每一格在同一個 requestAnimationFrame 裡同時寫外框和內層的 transform：
     兩個分開的 GPU 動畫在 iOS 上起跑時間可能差一格，裁切和位置會對不上（看起來跑位、或直接跳到終點）；
     同一格一起寫就絕對同步，而且只改 transform（不重畫圖），120Hz 照樣跑得動 */
  const op = a.o != null || b.o != null;
  const set = (p: number) => {
    const L = (x: number, y: number) => x + (y - x) * p;
    const s = L(a.s, b.s), ix = L(a.ix, b.ix), iy = L(a.iy, b.iy);
    const sx = Math.max(1e-4, (w - 2 * ix) / w), sy = Math.max(1e-4, (h - 2 * iy) / h);
    outer.style.transform = `translate3d(${L(a.tx, b.tx)}px,${L(a.ty, b.ty)}px,0) scale(${s * sx},${s * sy})`;
    if (op) outer.style.opacity = String(L(a.o ?? 1, b.o ?? 1));
    for (const el of inners) el.style.transform = `scale(${1 / sx},${1 / sy})`;
  };
  set(0);
  return new Promise(resolve => {
    let t0 = -1;
    const step = (now: number) => {
      if (t0 < 0) t0 = now;   // 從第一個真正畫出來的格子起算，不會一開始就跳一段
      const t = duration > 0 ? Math.min(1, (now - t0) / duration) : 1;
      set(ease(t));
      if (t < 1) { requestAnimationFrame(step); return; }
      if (fill === 'none') { outer.style.transform = ''; if (op) outer.style.opacity = ''; for (const el of inners) el.style.transform = ''; }
      resolve();
    };
    requestAnimationFrame(step);
  });
}
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { prepareFiles, shareSheet } from '../utils/shareAll';
import { useNativeGlass } from '../utils/nativeGlass';
import { haptic } from '../utils/haptics';
import { setStatusBarHidden } from '../utils/native';
import { nativePathOf } from '../utils/nativeBridge';
import { nativeDownsample } from '../utils/nativeImage';

/** 大圖用的螢幕版（原生縮到長邊 1600）：照片網址 → 縮好的檔案網址。存在元件外，關掉大圖再打開不用重做 */
const screenCache: Record<string, string> = {};

/* ── 相機的相簿 ───────────────────────────────────────────────────────
 * 格狀列表：越新的越下面（打開時停在最底），右上圓形勾選鈕 → 點照片勾選 → 下面一條按鈕：愛心、分享、編輯、刪除。
 * 元件內的 index 一律是「畫面上的順序」（舊→新）；交給外面之前才換回 photos 的 index（新→舊）。
 * 左下圓鈕＝回相機（整頁往下滑走）。
 * 點一張照片：全螢幕看大圖（左右滑換張、向下滑關閉）；RAW 照片才顯示 RAW 沖洗入口。
 * App 裡這些按鈕都是原生的液態玻璃按鈕（見 utils/nativeGlass）；網頁版用長得一樣的網頁按鈕。 */

interface GalleryOverlayProps {
  photos: string[];
  /** 小預覽；格狀列表從不解碼原解析度的照片 */
  thumbs?: Record<string, string>;
  onClose: () => void;
  /** 開始往下滑走的那一刻（onClose 要等滑完才呼叫） */
  onCloseStart?: () => void;
  /** 刪掉這幾張（index） */
  onDelete: (indices: number[]) => void;
  /** 編輯（相機的編輯；RAW 會先沖洗） */
  onEdit: (src: string, index: number) => void;
  /** 專業編輯（全部分頁：模板、人像、仿色…） */
  /** 一次編輯好幾張 */
  onEditMany?: (indices: number[]) => void;
  /** 有 RAW 的那幾張（角落標一個 RAW） */
  rawShots?: Set<string>;
  /** 編輯頁覆蓋相簿時，暫停原生按鈕。 */
  suspended?: boolean;
  favorites?: Set<string>;
  /** 把這幾張設成（取消）愛心 */
  onFavorite?: (srcs: string[], on: boolean) => void;
  /** 大圖正在看哪一張（RAW 照片：相機先在背景沖好編輯用的底圖） */
  onViewing?: (src: string) => void;
  /** 大圖右上的標籤（例如拍照時用的濾鏡「F3」） */
  labelOf?: (src: string) => string | null;
}

/** 相簿左下回相機的圓鈕 */
const BACK_CIRCLE = 54;
/** 大圖下面的圓鈕、膠囊高度 */
const CIRCLE = 49;

/* 選取的樣子跟其他功能導入照片（NativeGallery）一樣：照片縮小、白框、右上角照點的順序標號碼 */
const SEL_CSS = `
@keyframes cg-pop { from { transform: scale(.86); opacity: 0 } to { transform: scale(1); opacity: 1 } }
.cg-cell, .cg-cell img { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; -webkit-user-drag: none; -webkit-tap-highlight-color: transparent; }
.cg-cell img { transition: transform .32s cubic-bezier(0.32,0.72,0,1); }
.cg-cell .dim { position: absolute; inset: 0; background: rgba(0,0,0,.38); opacity: 0; transition: opacity .2s ease; pointer-events: none; }
.cg-cell.sel .dim { opacity: 1 }
@keyframes cg-check { from { transform: translate(-50%,-50%) scale(.6); opacity: 0 } to { transform: translate(-50%,-50%) scale(1); opacity: 1 } }
.cg-cell .chk { position: absolute; left: 50%; top: 50%; width: 34px; height: 34px; color: #fff;
  display: flex; align-items: center; justify-content: center; transform: translate(-50%,-50%);
  filter: drop-shadow(0 1px 2px rgba(0,0,0,.45)) drop-shadow(0 0 6px rgba(0,0,0,.25));
  animation: cg-check .2s cubic-bezier(0.32,0.72,0,1); pointer-events: none; }
`;

export const GalleryOverlay: React.FC<GalleryOverlayProps> = ({
  photos, thumbs = {}, onClose, onCloseStart, onDelete, onEdit, onEditMany, rawShots, suspended = false, favorites, onFavorite, labelOf, onViewing,
}) => {
  /* 畫面上的順序：舊的在上、新的在下（photos 本身是新→舊） */
  const shown = useMemo(() => [...photos].reverse(), [photos]);
  const orig = (d: number) => photos.length - 1 - d;
  const [closing, setClosing] = useState(false);
  const [entered, setEntered] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [viewer, setViewer] = useState<number | null>(null);
  const [closingViewer, setClosingViewer] = useState(false);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => setEntered(true)); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, []);

  /* 照片少了（刪掉）：選取、大圖的位置跟著修正 */
  useEffect(() => {
    setSelected(prev => new Set([...prev].filter(i => i < photos.length)));
    if (viewer !== null && viewer >= photos.length) setViewer(photos.length ? photos.length - 1 : null);
  }, [photos.length]);

  const close = () => {
    if (closing) return;
    setClosing(true);
    onCloseStart?.();
    window.setTimeout(onClose, motionMs('camGallerySheetClose'));
  };

  const share = async (idx: number[]) => {
    const urls = idx.map(i => shown[i]).filter(Boolean);
    if (!urls.length) return;
    const files = await prepareFiles(urls, 'abai');
    await shareSheet(files);
  };
  const remove = (idx: number[]) => {
    if (!idx.length) return;
    if (!window.confirm(idx.length > 1 ? `刪除這 ${idx.length} 張照片？` : '刪除這張照片？')) return;
    haptic('press');
    onDelete(idx.map(orig));
    setSelected(new Set());
    if (idx.length > 1 || photos.length <= 1) setSelecting(false);
  };
  const toggleFav = (idx: number[]) => {
    const srcs = idx.map(i => shown[i]).filter(Boolean);
    if (!srcs.length || !onFavorite) return;
    const allOn = srcs.every(s => favorites?.has(s));
    haptic('tick');
    onFavorite(srcs, !allOn);
  };
  const selectedIdx = [...selected].sort((a, b) => a - b);

  /* ── 原生按鈕 ── */
  const backRef = useRef<HTMLButtonElement>(null);
  const selectRef = useRef<HTMLButtonElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const favAll = selectedIdx.length > 0 && selectedIdx.every(i => favorites?.has(shown[i]));
  /** 批量編輯一次最多 BATCH_MAX 張（含 RAW 時 BATCH_RAW_MAX 張）：選超過就不給編輯鍵 */
  const canEdit = selectedIdx.length <= batchCap(selectedIdx.some(i => rawShots?.has(shown[i])));
  /** 多選編輯：照拍的先後（舊→新）交出去 */
  const editSelected = () => {
    if (!selectedIdx.length) return;
    if (onEditMany) onEditMany(selectedIdx.map(orig));
    else onEdit(shown[selectedIdx[0]], orig(selectedIdx[0]));
  };
  const grid = useNativeGlass('camera-gallery', !closing && !suspended && viewer === null, () => [
    { kind: 'circle', id: 'select', el: selectRef.current, symbol: selecting ? 'xmark' : 'checkmark.square', pointSize: selecting ? 17 : 20, enabled: photos.length > 0 },
    ...(selecting ? [
      { kind: 'capsule' as const, el: actionsRef.current, buttons: [
        { id: 'fav', symbol: favAll ? 'heart.fill' : 'heart', tint: 'white' as const, enabled: selectedIdx.length > 0 },
        { id: 'share', symbol: 'square.and.arrow.up', enabled: selectedIdx.length > 0 },
        ...(canEdit ? [{ id: 'edit', symbol: 'slider.horizontal.3', enabled: selectedIdx.length > 0 }] : []),
        { id: 'delete', symbol: 'trash', enabled: selectedIdx.length > 0 },
      ] },
    ] : [
      { kind: 'circle' as const, id: 'back', symbol: 'camera', pointSize: 22, el: backRef.current },
    ]),
  ], id => {
    if (id === 'select') { setSelecting(v => !v); setSelected(new Set()); }
    else if (id === 'back') close();
    else if (id === 'fav') toggleFav(selectedIdx);
    else if (id === 'share') void share(selectedIdx);
    else if (id === 'edit') { if (canEdit) editSelected(); }
    else if (id === 'delete') remove(selectedIdx);
    /* 原生按鈕照網頁元素「當下」的位置擺：一定要等相簿滑到定位才量（以前寫死 420ms，配的是 380ms 的動畫；
       動畫時長一改，量的時候相簿還在半路，多選鈕就偏下、返回鈕量到螢幕外而不見） */
  }, [selecting, selectedIdx.join(','), favAll, photos.length, canEdit], motionMs('camGallerySheet') + 40);
  const hideWeb = grid.native ? 'invisible' : '';

  /* 先把最新那幾張的螢幕版準備好（原生縮圖，很快）：第一次點開就是清楚的在飛 */
  useEffect(() => {
    let n = 0;
    for (const p of [...shown].reverse()) {
      if (n++ >= 9) break;
      const path = nativePathOf(p);
      if (!path || screenCache[p]) continue;
      void nativeDownsample(path, 1600).then(r => { if (r?.url) screenCache[p] = r.url; });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown.length]);

  /* 打開時停在最底（最新的那幾張），跟系統相簿一樣 */
  const scrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);
  /* 新拍的照片加進來（在最下面）：本來就在底部的話跟著停在底部 */
  const prevCount = useRef(photos.length);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && photos.length > prevCount.current && el.scrollHeight - el.scrollTop - el.clientHeight < 240) el.scrollTop = el.scrollHeight;
    prevCount.current = photos.length;
  }, [photos.length]);

  const tapPhoto = (i: number) => {
    if (selecting) {   // 多選時點照片不震
      setSelected(prev => { const n = new Set(prev); if (n.has(i)) n.delete(i); else n.add(i); return n; });
      return;
    }
    setViewer(i);
  };

  const webCircle = 'rounded-full bg-white/10 border border-white/15 backdrop-blur-xl flex items-center justify-center active:scale-90 transition-transform shadow-2xl';

  /* 掛在 body 上：相機頁（.safe-top）從狀態列下面才開始，放在裡面的話照片捲不到螢幕最上面 */
  return createPortal(
    <div data-camera-gallery
      /* 上升、下降各自的時長和曲線（照參考影片逐格量出來的，見 utils/motionTimings 的 sheetOpenEase／sheetCloseEase） */
      style={closing || !entered
        ? { transitionDuration: `${motionMs('camGallerySheetClose')}ms`, transitionTimingFunction: sheetCloseEase(), willChange: 'transform', backfaceVisibility: 'hidden' }
        : { transitionDuration: `${motionMs('camGallerySheet')}ms`, transitionTimingFunction: sheetOpenEase(), willChange: 'transform', backfaceVisibility: 'hidden' }}
      className={`fixed inset-0 bg-black text-white z-50 transition-transform duration-[380ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${closing || !entered ? 'translate-y-full' : 'translate-y-0'}`}>

      <style>{SEL_CSS}</style>
      {/* 上方沒有黑色遮罩：照片捲上去會一路滑到螢幕最上面，沒有模糊漸層。
          44pt 的圓鈕浮在照片上面，貼著狀態列下緣、靠右 20pt */}
      <header className="absolute left-0 right-0 top-0 z-20 pr-5 pl-5 flex justify-end items-start pointer-events-none" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
        <button ref={selectRef} onClick={() => { setSelecting(v => !v); setSelected(new Set()); }} disabled={!photos.length}
          aria-label={selecting ? '取消選取' : '選取照片'}
          className={`pointer-events-auto w-11 h-11 rounded-full bg-white/10 border border-white/15 backdrop-blur-xl flex items-center justify-center disabled:opacity-30 ${hideWeb}`}>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {selecting ? <path d="M6.5 6.5l11 11m0-11-11 11" /> : <><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="m8 12.3 2.8 2.8L16.2 9" /></>}
          </svg>
        </button>
      </header>
      <div ref={scrollRef} className="absolute inset-0 overflow-y-auto no-scrollbar" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 54px)', paddingBottom: `calc(max(env(safe-area-inset-bottom), 16px) + ${BACK_CIRCLE + 56}px)` }}>
        {photos.length === 0 ? (
          /* 沒有照片：原本的圖示和文字，放在整個螢幕的正中央（不跟著上下的內距偏） */
          <div className="fixed inset-0 flex flex-col items-center justify-center opacity-40 pointer-events-none select-none">
            <Icon name="no_photography" className="text-6xl mb-4" />
            <p>尚未拍攝或導入任何照片</p>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-[2px]">
            {shown.map((src, idx) => {
              const order = selecting ? [...selected].indexOf(idx) + 1 : 0;
              const on = order > 0;
              return (
                <button key={src} data-cg-idx={idx} onClick={() => tapPhoto(idx)} aria-label={`照片 ${idx + 1}`}
                  className={`cg-cell${on ? ' sel' : ''} relative aspect-square overflow-hidden bg-white/10`}>
                  {thumbs[src] && <img src={thumbs[src]} decoding="async" alt="" draggable={false} className="w-full h-full object-cover pointer-events-none" />}
                  {/* 有 RAW 的照片：左下角標 RAW（跟照片 App 一樣） */}
                  {rawShots?.has(src) && (
                    <span className="absolute left-1.5 bottom-1.5 px-1 h-[15px] rounded-[4px] bg-black/55 text-white text-[9px] font-bold leading-[15px] tracking-[0.04em] pointer-events-none"
                      /* 正在看大圖的那一張：標示快速淡掉；按返回時馬上淡回來，下滑返回則等圖飛回格子就定位才淡回來 */
                      style={{ opacity: viewer === idx && !closingViewer ? 0 : 1, transition: 'opacity 160ms ease' }}>RAW</span>
                  )}
                  {favorites?.has(src) && (
                    <span className="absolute left-2 top-2 pointer-events-none drop-shadow-[0_1px_3px_rgba(0,0,0,.6)]"><svg width="16" height="16" viewBox="0 0 24 24" fill="#fff"><path d="M12 21.1 10.6 20C5.1 15.5 2 12.8 2 9.3 2 6.4 4.3 4 7.2 4c1.8 0 3.6.9 4.8 2.3C13.2 4.9 15 4 16.8 4 19.7 4 22 6.4 22 9.3c0 3.5-3.1 6.2-8.6 10.7L12 21.1Z" /></svg></span>
                  )}
                  {/* 選中：跟導入相簿同一個樣子 —— 照片稍微變暗、正中間一個白色的勾（沒有外框、不縮小、沒有角落圓圈） */}
                  <span className="dim" />
                  {on && (
                    <span className="chk" aria-hidden>
                      <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"><path d="M4.6 12.9l4.6 4.5L19.6 6.8" /></svg>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 下面回相機；選取時換成整批操作按鈕。 */}
      {/* 多選時的膠囊比回相機鈕低：跟螢幕底部的空隙只留一半 */}
      <div className="absolute left-0 right-0 flex items-center justify-between px-6 pointer-events-none" style={{ bottom: selecting ? 'calc(max(env(safe-area-inset-bottom), 16px) / 2 + 15px)' : 'calc(max(env(safe-area-inset-bottom), 16px) + 36px)', height: BACK_CIRCLE }}>
        {!selecting ? (
          <>
            <button ref={backRef} aria-label="回相機" onClick={close} className={`pointer-events-auto ${webCircle} ${hideWeb}`} style={{ width: BACK_CIRCLE, height: BACK_CIRCLE }}>
              <Icon name="photo_camera" className="text-[25px] text-white" />
            </button>
          </>
        ) : (
          <div ref={actionsRef} style={{ width: canEdit ? 248 : 188 }} className={`pointer-events-auto mx-auto h-[48px] rounded-full bg-white/10 border border-white/15 backdrop-blur-xl flex items-center justify-around px-2 ${hideWeb}`}>
            {([['fav', favAll ? 'favorite' : 'favorite_border', () => toggleFav(selectedIdx)],
               ['share', 'ios_share', () => void share(selectedIdx)],
               ['edit', 'tune', editSelected],
               ['delete', 'delete', () => remove(selectedIdx)]] as const).filter(([id]) => id !== 'edit' || canEdit).map(([id, icon, fn]) => (
              <button key={id} aria-label={({ fav: '收藏', share: '分享', edit: '編輯', delete: '刪除' })[id]}
                aria-pressed={id === 'fav' ? favAll : undefined} onClick={fn} disabled={!selectedIdx.length} className="w-12 h-12 flex items-center justify-center disabled:opacity-30 active:scale-90 transition-transform">
                <Icon name={icon} className="text-[22px] text-white" />
              </button>
            ))}
          </div>
        )}
      </div>

      {viewer !== null && shown[viewer] && (
        <PhotoViewer
          photos={shown} thumbs={thumbs} index={viewer} closing={closingViewer} suspended={suspended} rawShots={rawShots}
          onIndex={setViewer}
          onClose={() => { setClosingViewer(true); window.setTimeout(() => { setViewer(null); setClosingViewer(false); }, motionMs('camViewerFade') + 10); }}
          onDismissed={() => setViewer(null)}
          cellOf={i => scrollRef.current?.querySelector<HTMLElement>(`[data-cg-idx="${i}"]`) ?? null}
          favorites={favorites}
          labelOf={labelOf}
          onShare={i => void share([i])}
          onViewing={i => onViewing?.(shown[i])}
          onEdit={i => onEdit(shown[i], orig(i))}
          onFavorite={i => toggleFav([i])}
          onDelete={i => remove([i])}
        />
      )}
    </div>,
    document.body,
  );
};

/* ── 大圖 ───────────────────────────────────────────────────────────
 * 整個螢幕黑底（狀態列收起來）、照片置中，左右滑換張、往下滑關閉。
 * 下面：分享（圓）｜RAW 沖洗、編輯、愛心（膠囊）｜刪除（圓），貼近螢幕底部、左右對稱。右上：濾鏡標籤。
 * 掛在 body 上：相機頁（.safe-top）從狀態列下面才開始，放在裡面的話蓋不到最上面那一條。 */
const PhotoViewer: React.FC<{
  photos: string[]; thumbs: Record<string, string>; index: number; closing: boolean; suspended?: boolean; rawShots?: Set<string>;
  onIndex: (i: number) => void; onClose: () => void;
  /** 下滑關閉：圖已經飛回格子裡了，直接拿掉大圖 */
  onDismissed: () => void;
  /** 相簿裡這一張的格子（飛回去的目標） */
  cellOf: (i: number) => HTMLElement | null;
  favorites?: Set<string>; labelOf?: (src: string) => string | null;
  onShare: (i: number) => void; onViewing: (i: number) => void; onEdit: (i: number) => void;
  onFavorite: (i: number) => void; onDelete: (i: number) => void;
}> = ({ photos, thumbs, index, closing, suspended = false, rawShots, onIndex, onClose, onDismissed, cellOf, favorites, labelOf, onShare, onViewing, onEdit, onFavorite, onDelete }) => {
  const pager = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const bg = useRef<HTMLDivElement>(null);
  /* 下滑關閉：只動那一張圖（不動整頁，所以不會抖）。base＝圖沒變形時的位置 */
  const drag = useRef<{ x: number; y: number; active: boolean; id: number; img?: HTMLElement | null; pic?: HTMLImageElement | null; base?: DOMRect; dx: number; dy: number; s: number; t0: number; vy: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [flying, setFlying] = useState(false);
  /* 打開：相簿裡的小圖放大到大圖的位置（除了圖都是黑的），就定位後才出現按鈕、換成原圖 */
  const [opening, setOpening] = useState(true);
  const ghost = useRef<HTMLImageElement>(null);
  const ghostBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const cell = cellOf(index), g = ghost.current, box = ghostBox.current, src = photos[index];
    /* 飛的那張：有螢幕版就用螢幕版（清楚），沒有就用縮圖；飛的途中不換來源（換 src 的那一下可能是空白的） */
    const tsrc = screenCache[src] || thumbs[src] || src;
    if (!cell || !g || !box) { setOpening(false); return; }
    let alive = true;
    const cellImg = cell.querySelector('img') as HTMLImageElement | null;
    /* 畫質：原圖很快就能解好（相機剛拍的、已經快取的）就直接用原圖飛；來不及才先用小縮圖，落地後再柔和地換成原圖 */
    const im = new Image(); im.src = tsrc;
    const full = new Image(); full.src = src;
    const fullReady = full.decode().then(() => true, () => false);
    const go = async () => {
      /* 不等原圖：手指一放就開始飛（原圖已經解好就直接用原圖，不然先用縮圖、解好再換上去） */
      const useFull = full.complete && full.naturalWidth > 0;
      if (!alive) return;
      const pic = useFull ? full : im;
      const W = window.innerWidth, H = window.innerHeight;
      const ar = (pic.naturalWidth && pic.naturalHeight) ? pic.naturalWidth / pic.naturalHeight : (im.naturalWidth / Math.max(1, im.naturalHeight)) || 1;
      let w = W, h = W / ar; if (h > H) { h = H; w = H * ar; }
      const B = { left: (W - w) / 2, top: (H - h) / 2, width: w, height: h };
      g.src = useFull ? src : tsrc;
      g.style.opacity = '1';
      Object.assign(box.style, { left: `${B.left}px`, top: `${B.top}px`, width: `${w}px`, height: `${h}px`, visibility: 'visible' });
      const C = cell.getBoundingClientRect();
      const k = Math.max(C.width / w, C.height / h);
      const ix = Math.max(0, (w - C.width / k) / 2), iy = Math.max(0, (h - C.height / k) / 2);
      const tx = C.left + C.width / 2 - (B.left + w / 2), ty = C.top + C.height / 2 - (B.top + h / 2);
      if (cellImg) cellImg.style.visibility = 'hidden';
      const dur = motionMs('camGalleryOpen');
      bg.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur * 0.7, easing: 'ease-out', fill: 'forwards' });
      await flipCrop(box, [g], w, h, { tx, ty, s: k, ix, iy }, { tx: 0, ty: 0, s: 1, ix: 0, iy: 0 }, dur);
      if (cellImg) cellImg.style.visibility = '';
      if (!alive) return;
      /* 落地：底下的大圖（原圖）解好才露出來，替身再用 0.22 秒淡掉 —— 沒有閃一下，畫質是慢慢變清楚 */
      await fullReady;
      const pageImg = curImg();
      await pageImg?.decode?.().catch(() => {});
      if (!alive) return;
      setOpening(false);
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (!alive || !ghost.current) return;
      await ghost.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: motionMs('camGalleryOpenFade'), easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
      if (alive && ghostBox.current) ghostBox.current.style.visibility = 'hidden';
    };
    im.decode().then(go, go);
    return () => { alive = false; if (cellImg) cellImg.style.visibility = ''; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const EASE = 'cubic-bezier(0.32,0.72,0,1)';
  /** 這一張最上面那層（原圖；進編輯時是螢幕版） */
  const curImg = () => { const list = pager.current?.children[index]?.querySelectorAll('img'); return (list && list.length ? list[list.length - 1] : null) as HTMLImageElement | null; };
  /* 螢幕大小的版本（原生縮到長邊 1600）：看大圖、進編輯時墊在底下 */
  const [screens, setScreens] = useState<Record<string, string>>(() => ({ ...screenCache }));
  useEffect(() => {
    let alive = true;
    for (const i of [index, index - 1, index + 1]) {
      const p = photos[i];
      if (!p || screenCache[p]) continue;
      const path = nativePathOf(p);
      if (!path) continue;
      void nativeDownsample(path, 1600).then(r => {
        if (!r?.url) return;
        screenCache[p] = r.url;
        if (alive) setScreens(prev => ({ ...prev, [p]: r.url }));
      });
    }
    return () => { alive = false; };
  }, [index, photos]);
  /* 下拉時鎖住左右翻頁。不能把捲動容器改成 overflow: hidden —— 這個容器開著強制對齊（snap-mandatory），
     iOS 在改回來時會用歸零的位置重新對齊，就跳到第一張。改成攔下觸控的移動（不讓瀏覽器拿去捲），
     鎖住期間的捲動事件也不算換頁；放開時位置若被動過就放回目前這一張 */
  const pagerLocked = useRef(false);
  const lockPager = (on: boolean) => {
    const el = pager.current; if (!el) return;
    pagerLocked.current = on;
    if (!on) {
      const left = indexRef.current * el.clientWidth;
      if (Math.abs(el.scrollLeft - left) > 1) el.scrollLeft = left;
    }
  };
  useEffect(() => {
    const el = pager.current; if (!el) return;
    const stop = (e: TouchEvent) => { if (pagerLocked.current && e.cancelable) e.preventDefault(); };
    el.addEventListener('touchmove', stop, { passive: false });
    return () => el.removeEventListener('touchmove', stop);
  }, []);
  const indexRef = useRef(index);
  indexRef.current = index;
  const dragScale = (dy: number) => 1 - 0.38 * Math.min(1, Math.max(0, dy) / (window.innerHeight * 0.55));
  const startDrag = (d: NonNullable<typeof drag.current>) => {
    d.active = true;
    /* 動的是這一張整格（底下的螢幕版和上面的原圖一起），比例照上面那層圖算 */
    d.pic = curImg();
    d.img = (pager.current?.children[index] as HTMLElement | undefined) ?? null;
    if (d.img) { d.img.style.transform = ''; d.base = d.img.getBoundingClientRect(); d.img.style.willChange = 'transform'; }
    lockPager(true);
    setDragging(true);
  };
  const moveDrag = (d: NonNullable<typeof drag.current>, dx: number, dy: number) => {
    const now = performance.now();
    d.vy = (dy - d.dy) / Math.max(1, now - d.t0); d.t0 = now;
    d.dx = dx; d.dy = dy < 0 ? dy * 0.3 : dy; d.s = dragScale(dy);
    if (d.img) d.img.style.transform = `translate3d(${d.dx}px,${d.dy}px,0) scale(${d.s})`;
  };
  const endDrag = (d: NonNullable<typeof drag.current>, cancel: boolean) => {
    const img = d.img;
    const v = performance.now() - d.t0 > 120 ? 0 : d.vy;   // 停住一下才放手＝沒有甩
    const dismiss = !cancel && (d.dy > 110 || (d.dy > 40 && v > 0.5));
    const cell = dismiss ? cellOf(index) : null;
    if (!img || !d.base) { if (dismiss) onClose(); else { setDragging(false); lockPager(false); } return; }
    const from = { transform: img.style.transform || 'none' };
    if (!dismiss) {
      img.animate([from, { transform: 'translate3d(0,0,0) scale(1)' }], { duration: motionMs('camGalleryBounce'), easing: EASE }).finished.then(() => {
        img.style.transform = ''; img.style.willChange = '';
        lockPager(false);
        setDragging(false);
      }).catch(() => {});
      return;
    }
    /* 鬆手：縮小的圖飛回相簿裡這一張的格子（裁成正方形），黑底同時淡掉、露出相簿 */
    setFlying(true);
    cell?.scrollIntoView({ block: 'nearest' });
    /* 大圖的元素是撐滿整塊（object-fit: contain），真正的圖是中間那一塊：縮放比例照「圖」算，裁切照「元素」算 */
    const B = d.base, C = cell?.getBoundingClientRect();
    const nw = d.pic?.naturalWidth || B.width, nh = d.pic?.naturalHeight || B.height;
    const fit = Math.min(B.width / nw, B.height / nh);
    const Pw = nw * fit, Ph = nh * fit;
    const cellImg = cell?.querySelector('img') as HTMLImageElement | null;
    if (cellImg) cellImg.style.visibility = 'hidden';
    const dur = motionMs('camGalleryClose');
    bg.current?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur * 0.85, easing: 'ease-out', fill: 'forwards' });
    const done = () => { if (cellImg) cellImg.style.visibility = ''; onDismissed(); };
    if (C && C.width > 0) {
      const k = Math.max(C.width / Pw, C.height / Ph);
      const ix = Math.max(0, (B.width - C.width / k) / 2), iy = Math.max(0, (B.height - C.height / k) / 2);
      const tx = C.left + C.width / 2 - (B.left + B.width / 2), ty = C.top + C.height / 2 - (B.top + B.height / 2);
      /* 飛回格子用獨立的替身（掛在最外層、固定位置的那一張），不去縮放相簿裡這一頁本身：
         這一頁在左右翻頁的捲動容器裡，直接縮它在 iOS 上會留下條狀殘影、旁邊那一頁露出半張。
         替身用畫面上已經解好的那一層圖（同一個網址，快取裡現成的），解好才換上，換的那一格看不出來 */
      const box = ghostBox.current, g = ghost.current;
      const layers = Array.from(img.querySelectorAll('img')) as HTMLImageElement[];
      const shown = [...layers].reverse().find(el => el.complete && el.naturalWidth > 0) ?? null;
      if (box && g && shown) {
        g.getAnimations().forEach(a => a.cancel());
        g.style.opacity = '1';
        g.src = shown.currentSrc || shown.src;
        const P = { left: B.left + (B.width - Pw) / 2, top: B.top + (B.height - Ph) / 2 };
        const k2 = Math.max(C.width / Pw, C.height / Ph);
        const jx = Math.max(0, (Pw - C.width / k2) / 2), jy = Math.max(0, (Ph - C.height / k2) / 2);
        const tx2 = C.left + C.width / 2 - (P.left + Pw / 2), ty2 = C.top + C.height / 2 - (P.top + Ph / 2);
        void g.decode().catch(() => {}).then(() => {
          Object.assign(box.style, { left: `${P.left}px`, top: `${P.top}px`, width: `${Pw}px`, height: `${Ph}px`, visibility: 'visible' });
          const run = flipCrop(box, [g], Pw, Ph, { tx: d.dx, ty: d.dy, s: d.s, ix: 0, iy: 0 }, { tx: tx2, ty: ty2, s: k2, ix: jx, iy: jy }, dur, 'forwards');
          /* 替身第一格已經擺好（flipCrop 同步寫入起點），同一格把整個翻頁容器藏起來 */
          if (pager.current) pager.current.style.visibility = 'hidden';
          void run.finally(done);
        });
        return;
      }
      img.style.overflow = 'hidden';
      flipCrop(img, Array.from(img.children) as HTMLElement[], B.width, B.height,
        { tx: d.dx, ty: d.dy, s: d.s, ix: 0, iy: 0 }, { tx, ty, s: k, ix, iy }, dur, 'forwards').finally(done);
      return;
    }
    img.animate([from, { transform: `translate3d(${d.dx}px,${window.innerHeight}px,0) scale(${d.s * 0.8})`, opacity: 0 }], { duration: dur, easing: EASE, fill: 'forwards' }).finished.catch(() => {}).finally(done);
  };
  /* 兩指放大看細節（跟照片 App 一樣）：放大、跟著手指移動，手放開就彈回原本大小。
     動的是這一張整格（底下的螢幕版和上面的原圖一起），用 transform（GPU 合成，不重畫） */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ el: HTMLElement; d0: number; mx: number; my: number; cx: number; cy: number; s: number; tx: number; ty: number } | null>(null);
  /* 放大過之後，剩下的手指在全部離開之前不再拿來翻頁、下滑 */
  const pinchTail = useRef(false);
  const startPinch = () => {
    const pts = [...touches.current.values()];
    const el = pager.current?.children[index] as HTMLElement | undefined;
    if (pts.length < 2 || !el) return;
    const [a, b] = pts;
    const r = el.getBoundingClientRect();
    el.getAnimations().forEach(x => x.cancel());
    el.style.transform = ''; el.style.willChange = 'transform';
    pinch.current = { el, d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2,
      cx: r.left + r.width / 2, cy: r.top + r.height / 2, s: 1, tx: 0, ty: 0 };
    pinchTail.current = true;
    lockPager(true);
    setDragging(true);
  };
  const movePinch = () => {
    const p = pinch.current, pts = [...touches.current.values()];
    if (!p || pts.length < 2) return;
    const [a, b] = pts;
    const raw = Math.hypot(a.x - b.x, a.y - b.y) / p.d0;
    /* 只能放大（最大 6 倍），不能縮到比原本小 */
    const s = Math.min(6, Math.max(1, raw));
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    /* 兩指一開始捏的那一點，一直跟在兩指中間 */
    p.s = s; p.tx = mx - p.cx - s * (p.mx - p.cx); p.ty = my - p.cy - s * (p.my - p.cy);
    p.el.style.transform = `translate3d(${p.tx}px,${p.ty}px,0) scale(${p.s})`;
  };
  const endPinch = () => {
    const p = pinch.current; if (!p) return;
    pinch.current = null;
    const el = p.el;
    el.animate([{ transform: el.style.transform || 'none' }, { transform: 'translate3d(0,0,0) scale(1)' }],
      { duration: motionMs('camGalleryBounce'), easing: EASE }).finished.catch(() => {}).finally(() => {
      if (pinch.current?.el === el) return;
      el.style.transform = ''; el.style.willChange = '';
      if (!touches.current.size) { lockPager(false); setDragging(false); }
    });
  };
  const shareRef = useRef<HTMLButtonElement>(null);
  const midRef = useRef<HTMLDivElement>(null);
  const delRef = useRef<HTMLButtonElement>(null);
  /* 打開時直接停在點到的那一張（不要從第一張滑過去） */
  useEffect(() => {
    const el = pager.current; if (!el) return;
    el.scrollLeft = index * el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* 打開的動畫結束（照片出現）時再確認一次位置真的在點到的那一張 */
  useEffect(() => {
    if (opening) return;
    const el = pager.current; if (!el) return;
    const left = indexRef.current * el.clientWidth;
    if (Math.abs(el.scrollLeft - left) > 1) el.scrollLeft = left;
  }, [opening]);
  const onScroll = () => {
    const el = pager.current; if (!el || pagerLocked.current) return;
    const i = Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
    /* 手指翻頁一次最多一張（scrollSnapStop: always）。一下差兩張以上一定不是使用者滑的（例如 iOS 重新排版時把位置歸零）：
       放回目前這一張，不換頁 */
    if (Math.abs(i - index) > 1) { el.scrollLeft = index * el.clientWidth; return; }
    if (i !== index && i >= 0 && i < photos.length) onIndex(i);
  };
  const src = photos[index];
  /* RAW 照片不再有另外一顆 RAW 鈕：一般編輯就直接在 RAW 上調。看到這一張時請相機先在背景沖好底圖 */
  const isRaw = false;
  useEffect(() => { if (rawShots?.has(src)) onViewing(index); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [src]);
  const fav = !!favorites?.has(src);
  const label = labelOf?.(src) ?? null;
  /* 看大圖時收起狀態列；進編輯（suspended）、關掉時放回來 */
  const barHidden = !closing && !suspended;
  useEffect(() => { void setStatusBarHidden(barHidden); }, [barHidden]);
  useEffect(() => () => { void setStatusBarHidden(false); }, []);
  const glass = useNativeGlass('camera-viewer', !closing && !suspended && !dragging && !opening, () => [
    { kind: 'circle', id: 'share', symbol: 'square.and.arrow.up', pointSize: 21, el: shareRef.current },
    { kind: 'capsule', el: midRef.current, pad: 0, buttons: [
      { id: 'edit', symbol: 'slider.horizontal.3', pointSize: 21 },
      { id: 'fav', symbol: fav ? 'heart.fill' : 'heart', tint: 'white', pointSize: 21 },
    ] },
    { kind: 'circle', id: 'delete', symbol: 'trash', pointSize: 21, el: delRef.current },
  ], id => {
    if (id === 'share') onShare(index);
    else if (id === 'edit') onEdit(index);
    else if (id === 'fav') onFavorite(index);
    else if (id === 'delete') onDelete(index);
  }, [index, fav, isRaw], 240);
  const hideWeb = glass.native ? 'invisible' : '';
  const webCircle = 'rounded-full bg-white/10 border border-white/15 backdrop-blur-xl flex items-center justify-center active:scale-90 transition-transform';

  return createPortal(
    <div ref={root} data-camera-viewer style={{ transitionDuration: `${motionMs('camViewerFade')}ms` }} className={`fixed inset-0 z-[60] text-white select-none transition-opacity duration-[300ms] ${closing ? 'opacity-0' : ''}`}>
      {/* 黑底：打開的動畫開始前是透明的（之前一掛上就是全黑，等動畫開始又從透明淡入 —— 就是那一下閃） */}
      <div ref={bg} className="absolute inset-0 bg-black pointer-events-none" style={{ opacity: opening ? 0 : 1 }} />
      <div ref={ghostBox} aria-hidden className="fixed z-[5] pointer-events-none overflow-hidden" style={{ visibility: 'hidden', transformOrigin: 'center', willChange: 'transform' }}>
        <img ref={ghost} alt="" className="absolute inset-0 w-full h-full object-contain" style={{ transformOrigin: 'center', willChange: 'transform' }} />
      </div>
      <div ref={pager} onScroll={onScroll} className="absolute inset-0 flex overflow-x-auto snap-x snap-mandatory no-scrollbar"
        style={{ touchAction: 'pan-x', opacity: opening ? 0 : 1 }}
        onPointerDown={e => {
          if (e.pointerType !== 'touch' || flying) return;
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touches.current.size >= 2) {
            /* 第二根手指放下：不是下滑關閉，是放大。下滑拖到一半的先彈回去 */
            const d = drag.current; drag.current = null;
            if (d?.active) endDrag(d, true);
            if (!pinch.current && !opening) startPinch();
            return;
          }
          if (drag.current || pinchTail.current) return;
          drag.current = { x: e.clientX, y: e.clientY, active: false, id: e.pointerId, dx: 0, dy: 0, s: 1, t0: performance.now(), vy: 0 };
        }}
        onPointerMove={e => {
          if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current) { movePinch(); return; }
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          const dx = e.clientX - d.x, dy = e.clientY - d.y;
          if (!d.active) {
            if (dy > 10 && dy > Math.abs(dx) * 1.2) { startDrag(d); d.x = e.clientX; d.y = e.clientY - 1; }
            else return;
          }
          moveDrag(d, e.clientX - d.x, e.clientY - d.y);
        }}
        onPointerUp={e => {
          touches.current.delete(e.pointerId);
          if (pinch.current) { if (touches.current.size < 2) endPinch(); return; }
          if (pinchTail.current) { if (!touches.current.size) { pinchTail.current = false; lockPager(false); setDragging(false); } return; }
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          drag.current = null;
          if (d.active) endDrag(d, false);
        }}
        onPointerCancel={e => {
          touches.current.delete(e.pointerId);
          if (pinch.current) { if (touches.current.size < 2) endPinch(); return; }
          if (pinchTail.current) { if (!touches.current.size) { pinchTail.current = false; lockPager(false); setDragging(false); } return; }
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          drag.current = null;
          if (d.active) endDrag(d, true);
        }}>
        {photos.map((p, i) => {
          const near = Math.abs(i - index) <= 1;
          /* 底下一層：螢幕大小的版本（沒有就用縮圖）；上面一層：原圖（解好之前是透明的，底下那層頂著，不會先變糊再變清楚）。
             進編輯時（suspended）只留底下那層：原圖的記憶體讓給編輯頁，回來時看到的還是清楚的 */
          /* 每一層都只會「加上去」、不會換掉（換 src 的那一下可能是空白的，看起來就是閃黑） */
          return (
            <div key={p} className="relative w-full h-full shrink-0 snap-center flex items-center justify-center" style={{ scrollSnapStop: 'always' }}>
              {thumbs[p] && <img src={thumbs[p]} alt="" className="absolute inset-0 w-full h-full object-contain" draggable={false} />}
              {screens[p] && <img src={screens[p]} alt="" decoding="async" className="absolute inset-0 w-full h-full object-contain" draggable={false} />}
              {!suspended && near && <img src={p} alt="" decoding="async" className="absolute inset-0 w-full h-full object-contain allow-callout" draggable={false} />}
            </div>
          );
        })}
      </div>
      {/* 拖的時候畫面上只有圖：標籤、按鈕都收起來 */}
      {label && !dragging && !opening && (
        <span className="absolute right-6 h-[26px] px-[9px] rounded-full bg-white/[0.14] backdrop-blur-xl flex items-center text-white text-[13px] font-bold tracking-[0.03em] leading-none pointer-events-none"
          style={{ top: 'max(calc(env(safe-area-inset-top) - 22px), 10px)' }}>#{label}</span>
      )}
      <div className={`absolute left-0 right-0 flex items-center justify-between px-[34px] transition-opacity duration-200 ${dragging || opening ? 'opacity-0 pointer-events-none' : ''}`} style={{ transitionDuration: `${motionMs('camViewerButtons')}ms`, bottom: 'max(calc(env(safe-area-inset-bottom) - 5px), 14px)', height: CIRCLE }}>
        <button ref={shareRef} aria-label="分享" onClick={() => onShare(index)} className={`${webCircle} ${hideWeb}`} style={{ width: CIRCLE, height: CIRCLE }}>
          <Icon name="ios_share" className="text-[23px] text-white" />
        </button>
        <div ref={midRef} className={`h-full ${isRaw ? 'w-[166px]' : 'w-[118px]'} rounded-full bg-white/10 border border-white/15 backdrop-blur-xl flex items-center justify-around px-0 ${hideWeb}`}>
          <button aria-label="編輯" onClick={() => onEdit(index)} className="w-10 h-10 flex items-center justify-center active:opacity-65"><Icon name="tune" className="text-[23px] text-white" /></button>
          <button aria-label="愛心" onClick={() => onFavorite(index)} className="w-10 h-10 flex items-center justify-center active:opacity-65"><Icon name={fav ? 'favorite' : 'favorite_border'} className="text-[23px] text-white" /></button>
        </div>
        <button ref={delRef} aria-label="刪除" onClick={() => onDelete(index)} className={`${webCircle} ${hideWeb}`} style={{ width: CIRCLE, height: CIRCLE }}>
          <Icon name="delete" className="text-[23px] text-white" />
        </button>
      </div>
    </div>,
    document.body,
  );
};
