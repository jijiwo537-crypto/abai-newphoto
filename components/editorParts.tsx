/* 從 components/ImageEditor.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { dropImgOnUnmount } from '../utils/imgRelease';
import { haptic } from '../utils/haptics';
import { SLIDER_DOUBLE_TAP_EVENT } from '../utils/sliderTouch';
import { sliderHaptic } from '../utils/haptics';
import { effectControlValue, effectStoredValue, effectControlMin, effectControlStep, isContinuousEffectControl } from '../utils/effectControlValues';
import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { Icon } from './Icon';
import { MASK_GLYPH_URL, MASK_GLYPH_ICON } from '../utils/editorTools';
import { type ThumbEntry } from '../utils/editorThumbs';
import { type FastSliderProps } from '../utils/editorLogic';
export const MaskGlyph: React.FC<{ k: string; size?: number }> = ({ k, size = 18 }) => {
  if (MASK_GLYPH_ICON[k]) return <span aria-hidden className="inline-flex items-center justify-center shrink-0 leading-none" style={{ width: size, height: size, fontSize: size + 2 }}><Icon name={MASK_GLYPH_ICON[k]} className="!text-[1em] leading-none" /></span>;
  const url = MASK_GLYPH_URL[k];
  if (!url) return null;
  return <span aria-hidden className="inline-block shrink-0" style={{ width: size, height: size, backgroundColor: 'currentColor',
    WebkitMaskImage: url, maskImage: url, WebkitMaskSize: '100% 100%', maskSize: '100% 100%', WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat' }} />;
};

export const FastSlider = React.memo(({ 
    value, min, max, step, toolId, label, snapZero, 
    onUpdate, onInteractStart, onInteractEnd, onReset, onValueClick, disabled,
    softActive, onToggleSoft, blurActive, onToggleBlur, grainActive, onToggleGrain,
    halationActive, onToggleHalation, maskShowOverlay, onToggleMaskOverlay, onClearMask, isMaskCategory, maskLocked, compact, dense, onEdit
}: FastSliderProps) => {
    const inputRef = useRef<HTMLInputElement>(null);
    const valueTextRef = useRef<HTMLSpanElement>(null);
    // 存的舊門檻值跟現有作品相容；介面上的範圍代表最亮的前 N%，往右變大
    const displayValue = effectControlValue(toolId,value);
    const lastHapticValue = useRef(displayValue);

    useEffect(() => {
        if (inputRef.current) {
            inputRef.current.value = displayValue.toString();
        }
        if (valueTextRef.current) {
            valueTextRef.current.textContent = displayValue.toFixed(0);
        }
        lastHapticValue.current = displayValue;
    }, [value, toolId]);

    /* 雙擊白點（utils/sliderTouch 偵測）：跟雙擊標題同一個重置，並且震一下。
       onReset 有的是「300ms 內第二下才算」的那一支，所以連叫兩次 */
    useEffect(() => {
        const el = inputRef.current;
        if (!el) return;
        const h = () => {
            const fake = { type: 'doubletap', preventDefault() {}, stopPropagation() {} } as any;
            onReset(fake, toolId); onReset(fake, toolId);
            haptic('detentMajor');
        };
        el.addEventListener(SLIDER_DOUBLE_TAP_EVENT, h);
        return () => el.removeEventListener(SLIDER_DOUBLE_TAP_EVENT, h);
    }, [onReset, toolId]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        let val = parseFloat(e.target.value);
        if (snapZero && min < 0 && Math.abs(val) < 2) {
            val = 0;
            if (inputRef.current) {
                inputRef.current.value = "0";
            }
        }
        // 震動：經過 0（慢慢的才震）、拉到頭柔和一下 —— 全 App 的滑桿都是這一套（utils/haptics 的 sliderHaptic）
        sliderHaptic(lastHapticValue.current, val, min, max);
        lastHapticValue.current = val;
        if (valueTextRef.current) {
            valueTextRef.current.textContent = val.toFixed(0);
        }
        onUpdate(toolId,effectStoredValue(toolId,val));
    };

    const isLutAmount = toolId === 'lutAmount';

    return (
        <div className={`w-full ${disabled ? 'opacity-50 pointer-events-none' : ''}`}>
            <div className={`flex justify-between items-center cursor-pointer select-none ${compact ? 'leading-none' : 'mb-1 translate-y-2'}`} onDoubleClick={(e) => onReset(e, toolId)} title="雙擊重置">
                {isLutAmount ? (
                    <>
                        {/* 這裡本來是柔光／朦朧／光暈／噪點四顆特效鈕。
                            它們動到的是跟「特效」分頁同一組參數，兩邊互相牽動很容易搞混，
                            所以整組拿掉了 —— 特效一律從特效分頁開。
                            左上角改成跟其他滑桿一致的標題文字。 */}
                        <span className="font-black text-white/40 uppercase pointer-events-none text-[10px] tracking-[0.2em]">強度</span>
                        <span 
                            ref={valueTextRef}
                            className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2.5 py-0.5 rounded active:bg-white/20 transition-colors cursor-pointer select-none"
                            onClick={(e) => {
                                e.stopPropagation();
                                if (onValueClick) onValueClick(toolId);
                                else onReset(e, toolId);
                            }}
                            onTouchEnd={(e) => {
                                e.stopPropagation();
                                if (onValueClick) onValueClick(toolId);
                            }}
                        >
                            {displayValue.toFixed(0)}
                        </span>
                    </>
                ) : isMaskCategory ? (
                    <>
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-[calc(100%-3.5rem)] py-1">
                            {onToggleMaskOverlay && (
                                <button 
                                    disabled={maskLocked}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (maskLocked) return;
                                        onToggleMaskOverlay();
                                        e.currentTarget.blur();
                                    }}
                                    className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase transition-colors border shrink-0 ${maskLocked ? 'opacity-30' : ''} ${
                                        maskShowOverlay 
                                            ? 'bg-white text-black border-white shadow-lg font-black' 
                                            : 'bg-white/5 text-white/40 border-white/10 hover:text-white/60 hover:border-white/25'
                                    }`}
                                >
                                    <Icon name="visibility" className="text-[10px] shrink-0" fill={maskShowOverlay} />
                                    <span>顯示遮罩</span>
                                </button>
                            )}
                            {onToggleMaskOverlay && onClearMask && (
                                <button 
                                    disabled={maskLocked}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        if (maskLocked) return;
                                        onClearMask();
                                        e.currentTarget.blur();
                                    }}
                                    className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase transition-colors border shrink-0 bg-white/5 text-red-400 border-white/10 hover:bg-red-500 hover:text-white hover:border-red-500 ${maskLocked ? 'opacity-30' : ''}`}
                                >
                                    <Icon name="delete" className="text-[10px] shrink-0" />
                                    <span>清除遮色片</span>
                                </button>
                            )}
                        </div>
                        <span 
                            ref={valueTextRef}
                            className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2.5 py-0.5 rounded active:bg-white/20 transition-colors cursor-pointer select-none"
                            onClick={(e) => {
                                e.stopPropagation();
                                if (onValueClick) onValueClick(toolId);
                                else onReset(e, toolId);
                            }}
                            onTouchEnd={(e) => {
                                e.stopPropagation();
                                if (onValueClick) onValueClick(toolId);
                            }}
                        >
                            {displayValue.toFixed(0)}
                        </span>
                    </>
                ) : (
                    <>
                        <span className={`font-black text-white/40 uppercase pointer-events-none ${dense ? 'text-[9px] tracking-[0.12em] truncate' : 'text-[10px] tracking-[0.2em]'}`}>{label}</span>
                        {/* 數值與編輯鍵一起靠右，才不會被 justify-between 拆到三個地方 */}
                        <span className="shrink-0 flex items-center gap-2">
                            <span 
                                ref={valueTextRef}
                                className={`font-sans tabular-nums font-bold bg-white/10 rounded active:bg-white/20 transition-colors ${dense ? 'text-[10px] leading-none px-1.5 py-[4px]' : 'text-xs px-2 py-0.5'}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (onValueClick) onValueClick(toolId);
                                    else onReset(e, toolId); // 沒給 onValueClick 就退回用 onReset
                                }}
                                onTouchEnd={(e) => {
                                    e.stopPropagation();
                                    if (onValueClick) onValueClick(toolId);
                                }}
                            >
                                {displayValue.toFixed(0)}
                            </span>
                            {onEdit && (
                                <button
                                    aria-label="調整細項"
                                    onClick={(e) => { e.stopPropagation(); onEdit(); }}
                                    className="shrink-0 w-7 h-7 -my-1 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 active:scale-95 transition-[background-color,transform] text-white/80"
                                >
                                    <Icon name="edit" className="text-[15px]" />
                                </button>
                            )}
                        </span>
                    </>
                )}
            </div>

            <div style={dense ? {touchAction:'none'} : undefined} className={`slider-wrap relative flex items-center justify-center touch-none ${dense ? 'h-[26px]' : compact ? 'h-[30px]' : 'h-12'}`}>
                <input 
                    ref={inputRef}
                    type="range" aria-label={label} min={effectControlMin(toolId,min)} max={max} step={effectControlStep(toolId,step)}
                    data-smooth-range={isContinuousEffectControl(toolId)?'true':undefined}
                    defaultValue={displayValue}
                    data-fine-drag={dense ? 'true' : undefined}
                    style={dense ? {left:0,width:'100%',height:26,margin:'-13px 0 0',touchAction:'none','--thumb-w':'18px'} as React.CSSProperties : undefined}
                    disabled={disabled}
                    onChange={handleChange}
                    onPointerDown={onInteractStart}
                    onPointerUp={onInteractEnd}
                    onPointerCancel={onInteractEnd}
                    onKeyDown={onInteractStart}
                    onKeyUp={onInteractEnd}
                    className={dense ? 'custom-range dense' : compact ? 'custom-range compact' : 'custom-range'}
                />
            </div>
        </div>
    );
});
export type ThumbStore = React.MutableRefObject<Record<string, ThumbEntry>>;

/** 把一張算好的縮圖收進倉庫（重複使用同一張畫布，不要一直生新的） */
export function putThumb(store: ThumbStore, id: string, src: HTMLCanvasElement, sig = ''): void {
  if (!src.width || !src.height) return;
  let e = store.current[id];
  if (!e) e = store.current[id] = { cvs: document.createElement('canvas'), v: 0, sig: '' };
  const c = e.cvs;
  if (c.width !== src.width || c.height !== src.height) { c.width = src.width; c.height = src.height; }
  const sx = src.getContext('2d', { willReadFrequently: true });
  if (!sx) return;
  /* WebKit 偶爾會在兩張 GPU Canvas 用 drawImage 互拷時，先提交一部分紋理；
     使用者看到的就是縮圖半邊已套濾鏡、半邊仍是奇怪顏色。先讀成一張完整的
     CPU ImageData，再以單次 putImageData 發布，顯示端永遠只會拿到完整一幀。 */
  let frame: ImageData;
  try { frame = sx.getImageData(0, 0, src.width, src.height); }
  catch { return; }
  c.getContext('2d')!.putImageData(frame, 0, 0);
  e.pending = (e.pending || 0) + 1;   // 晚到的非同步快照不能蓋掉這一張
  /* 像素與備援畫布都完整寫完後才發布版本。 */
  e.sig = sig;
  e.v++;
}

/** 背景執行緒算好的像素直接寫進倉庫的畫布（不經過暫存畫布、不回讀） */
export function putThumbPixels(store: ThumbStore, id: string, px: Uint8ClampedArray, W: number, H: number, sig: string): void {
  let e = store.current[id];
  if (!e) e = store.current[id] = { cvs: document.createElement('canvas'), v: 0, sig: '' };
  const c = e.cvs;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  c.getContext('2d')!.putImageData(new ImageData(px, W, H), 0, 0);
  e.pending = (e.pending || 0) + 1;
  e.sig = sig;
  e.v++;
}

/**
 * 同 putThumb，但不做同步回讀：特效縮圖是 GPU 畫出來的，getImageData 會讓主執行緒
 * 等 GPU 把它畫完、再整塊搬回 CPU（一格一次，整排 20 幾次）—— 切到特效頁那一下的卡頓
 * 大半就是這個。createImageBitmap 是同一瞬間的完整快照（之後 src 被下一格覆蓋也不影響），
 * 非同步交付，交付後一次蓋進倉庫的畫布，所以顯示端一樣只會拿到完整的一幀。
 */
export function putThumbAsync(store: ThumbStore, id: string, src: HTMLCanvasElement, onReady: () => void, sig = ''): void {
  if (!src.width || !src.height) return;
  if (typeof createImageBitmap !== 'function') { putThumb(store, id, src, sig); onReady(); return; }
  let e = store.current[id];
  if (!e) e = store.current[id] = { cvs: document.createElement('canvas'), v: 0, sig: '' };
  const entry = e, token = (entry.pending = (entry.pending || 0) + 1);
  createImageBitmap(src).then(bmp => {
    if (entry.pending !== token || store.current[id] !== entry) { bmp.close(); return; }
    const c = entry.cvs;
    if (c.width !== bmp.width || c.height !== bmp.height) { c.width = bmp.width; c.height = bmp.height; }
    const g = c.getContext('2d')!;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'copy';
    g.drawImage(bmp, 0, 0); g.restore(); bmp.close();
    entry.pixels = undefined; entry.sig = sig; entry.v++;
    onReady();
  }).catch(() => { if (entry.pending === token) { putThumb(store, id, src); onReady(); } });
}

/** 已經掛在畫面上的縮圖格子，算好一張就直接叫它們自己重畫 */
export type ThumbPainters = React.MutableRefObject<Set<() => void>>;

/**
 * 卡片上的那一格縮圖。自己從倉庫把畫布畫過來 ——
 * 離開分頁再回來時這個節點會重建（內容是空的），這裡負責補畫回去。
 * 還沒算到自己那一格就先畫 fallback（濾鏡是「原始」、特效是沒套特效的底圖），
 * 整排才不會有空洞。
 *
 * 刻意不走 React state：縮圖是畫布，內容換了不需要重新 render。
 * 之前每送一批就 setState 一次，等於把整個編輯器重畫十幾遍，
 * 光是那些重畫就佔掉整輪的三分之二（量到特效整排 2292ms → 改成直接畫之後 780ms）。
 */
export const ThumbCanvas = React.memo<{
  store: ThumbStore; id: string; fallbackId?: string; painters: ThumbPainters; attr: string; name: string;
}>(({ store, id, fallbackId, painters, attr, name }) => {
  const host = useRef<HTMLDivElement>(null);
  const copy = useRef<HTMLCanvasElement | null>(null);
  const drawn = useRef('');
  /* 倉庫裡那張畫布本身就掛上來（搬節點，不複製像素）—— 跟創意拼圖的卡片同一招。
     不要每次進分頁都新建 20 幾張畫布、配置 GPU 記憶體再 putImageData 一整張，
     切到「濾鏡」「特效」那一下的延遲主要就是這個。
     還沒算到自己那一格時頂著的 fallback（大家共用同一張）才複製一份。 */
  const paint = useCallback(() => {
    const h = host.current;
    if (!h) return;
    const own = store.current[id];
    const e = own || (fallbackId ? store.current[fallbackId] : undefined);
    // 兩份都還沒有時清掉舊照片，不能把上一張／上一顆濾鏡的殘片冒充新縮圖。
    if (!e) { h.replaceChildren(); drawn.current = ''; return; }
    const key = `${own ? id : fallbackId}#${e.v}`;
    if (drawn.current === key && h.firstChild) return;      // 沒換內容就不要重畫
    drawn.current = key;
    let shown: HTMLCanvasElement;
    if (own && (!e.cvs.parentElement || e.cvs.parentElement === h)) shown = e.cvs;
    else {
      const c = (copy.current ||= document.createElement('canvas'));
      if (c.width !== e.cvs.width || c.height !== e.cvs.height) { c.width = e.cvs.width; c.height = e.cvs.height; }
      /* 一定要整張蓋掉（copy）：新的縮圖只要有一塊不是完全不透明，上一張的內容
         就會從那裡透出來，看起來就是「縮圖有一部分怪怪的」。 */
      const cx = c.getContext('2d')!;
      cx.save(); cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.filter = 'none'; cx.globalCompositeOperation = 'copy';
      cx.drawImage(e.cvs, 0, 0); cx.restore();
      shown = c;
    }
    shown.setAttribute(attr, name);
    shown.dataset.thumbReady = own ? '1' : '0';
    shown.className = 'absolute inset-0 w-full h-full object-cover';
    if (h.firstChild !== shown) h.replaceChildren(shown);
  }, [store, id, fallbackId, attr, name]);
  /* useLayoutEffect：卡片是每次進頁才掛上來的，排在 useEffect 的話
     瀏覽器會先畫一幀空白，下一幀才補上圖 —— 那就是「一進特效頁閃一下」。 */
  useLayoutEffect(() => {
    const set = painters.current;
    set.add(paint);
    paint();                                 // 剛掛上來（或換照片）先補畫一次
    const h = host.current;
    // 卸下時把倉庫的畫布還回去（拿下來），下一次進分頁才能直接再掛上
    return () => { set.delete(paint); drawn.current = ''; h?.replaceChildren(); const c = copy.current; if (c) { c.width = c.height = 1; copy.current = null; } };
  }, [painters, paint]);
  return <div ref={host} className="absolute inset-0" />;
});

export function EditorExportCard({ src, index, isBatch, poster, near }: {
  src: string; index: number; isBatch: boolean; poster: string | null; near: boolean;
}) {
  const [decoded, setDecoded] = useState(false);
  useLayoutEffect(() => { if (!near) setDecoded(false); }, [near]);
  return (
    <div data-editor-export-card={index}
      className={`shrink-0 snap-center flex flex-col items-center gap-2 ${isBatch ? 'w-[80vw] h-[60vh] justify-center' : ''}`}
      style={{
        scrollSnapStop: 'always',
        ...(!decoded && poster ? { backgroundImage: `url("${poster}")`, backgroundPosition: 'center', backgroundRepeat: 'no-repeat', backgroundSize: 'contain', borderRadius: 4 } : {}),
      }}>
      <div data-export-media className="relative shadow-2xl rounded overflow-hidden max-h-[60vh]">
        {near && <img ref={dropImgOnUnmount} src={src} alt={`Final Result ${index + 1}`}
          decoding="async" onLoad={e => {
            const img = e.currentTarget;
            void img.decode().catch(() => {}).then(() => {
              if (img.isConnected && img.naturalWidth) setDecoded(true);
            });
          }}
          className="max-w-[80vw] max-h-[60vh] object-contain allow-callout relative z-10" />}
        <div className="absolute inset-0 pointer-events-none ring-1 ring-white/10 rounded" />
      </div>
    </div>
  );
}
