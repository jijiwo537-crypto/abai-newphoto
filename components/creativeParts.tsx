/* 從 components/CollageTool.tsx 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { swatchEdge } from '../utils/swatch';
import { hsvToHex, hexToHsv } from '../utils/hsv';
import { KeyboardSafeInput } from './KeyboardSafeInput';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Icon } from './Icon';
import { shapePickerSections, ShapeGlyph, HoleGlyph, SmoothRange } from './GridLayoutTool';
import { deferHeavyWork } from '../utils/photoFx';
import { holdPhotoInteraction } from '../utils/photoInteractionIdle';
import { useSmoothSlider, snapToStep } from '../utils/smoothSlider';
import { FULL } from '../utils/collageGeometry';
import { PARAM_GLYPH_URL, type ColorPickerProps, KOREAN_PRESETS } from '../utils/creativeLogic';
/* 真機 iOS 的 Canvas 字形取整與桌面 WebKit 不同；只在動畫 raster 與靜止
   fillText 之間補回同一個實測中心。 */
export const ReplayIcon: React.FC<{ size?: number }> = ({ size = 15 }) => (
  /* 箭頭與圓弧是同一個 path、一次描邊；半透明時交接處不會累加變白。 */
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth={1.7}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path transform="translate(.36 1.3)" d="M8.25 6.75H4.2V2.7 M4.45 6.55A8 8 0 1 1 4 14" />
  </svg>
);

/**
 * 圖形調整面板裡「點一下打開調色盤」的那一列。
 * 樣式跟連線顏色、文字的描邊／發光顏色逐項相同。
 */
/* 這裡刻意不放 key：兩顆顏色（點點、發光）是同一個父層的兩個相鄰子節點、
   標題又都叫「顏色」，拿 label 當 key 就變成**同一個父層裡兩個一樣的 key** ——
   React 的比對會亂掉：開開關關會愈疊愈多顆，切換的瞬間也會閃一下。
   它們的位置是固定的（左、右），本來就不需要 key。 */
export const shapeColorRow = (label: string, value: string, onOpen: () => void) => (
  <div
    className="h-[47px] flex items-center justify-between bg-[#111] px-3 border border-[#222] rounded-[6px] cursor-pointer hover:bg-[#151515] transition-colors"
    onClick={onOpen}
  >
    <span className="text-[10px] font-bold text-[#888]">{label}</span>
    <div className="flex items-center gap-2">
      <span className="text-[9px] font-mono text-white/40">{value}</span>
      <div className={`w-6 h-5 rounded-[4px] shadow-inner ${swatchEdge(value, 'border border-white/10')}`} style={{ backgroundColor: value }} />
    </div>
  </div>
);


/** 圖形調整面板用的滑桿。拖動中數字由這顆自己顯示（走即時通道時工具的狀態要放開才更新）；
    onActive：手指按上／放開（貼圖的滑桿用它走即時通道） */
export const ShapeSliderC: React.FC<{ label: string; value: number; min: number; max: number; onVal: (v: number) => void; onActive?: (a: boolean) => void }> = ({ label, value, min, max, onVal, onActive }) => {
  const [shown, setShown] = useState(value);
  const dragging = useRef(false);
  useEffect(() => { if (!dragging.current) setShown(value); }, [value]);
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between items-center">
        <span className="text-[11px] font-bold text-white/70">{label}</span>
        <span className="text-xs font-sans tabular-nums font-bold bg-white/10 px-2 py-0.5 rounded text-white">{shown}</span>
      </div>
      {/* 全 App 的滑桿軌道統一成同一種細度（跟「編輯」的濾鏡滑桿一樣） */}
      <div className="slider-wrap" style={{ height: 16 }}>
        <SmoothRange
          min={min} max={max} step={1} value={value}
          onValue={v => { const r = Math.round(v); setShown(r); onVal(r); }}
          onInteractionChange={a => { dragging.current = a; onActive?.(a); if (!a) setShown(value); }}
          className="premium-slider w-full"
          style={{ touchAction: 'none' }}
        />
      </div>
    </div>
  );
};
export const shapeSlider = (label: string, value: number, min: number, max: number, onVal: (v: number) => void, onActive?: (a: boolean) => void) => (
  <ShapeSliderC key={label} label={label} value={value} min={min} max={max} onVal={onVal} onActive={onActive} />
);
export const ParamGlyph = ({ k }: { k: string }) => (
  <span aria-hidden className="block w-[19px] h-[19px] bg-current" style={{ WebkitMaskImage: PARAM_GLYPH_URL[k], maskImage: PARAM_GLYPH_URL[k], WebkitMaskSize: '100% 100%', maskSize: '100% 100%' }} />
);
export type ParamItem = { key: string; label: string; icon: React.ReactNode; value: number; def: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean };
export const ParamStrip: React.FC<{ items: ParamItem[]; onActive?: (a: boolean) => void }> = ({ items, onActive }) => {
  const [active, setActive] = useState(items[0]?.key);
  const cur = items.find(i => i.key === active && !i.disabled) || items.find(i => !i.disabled) || items[0];
  if (!cur) return null;
  return (
    <div data-param-strip>
      <div className="px-2">{shapeSlider(cur.label, cur.value, cur.min, cur.max, cur.onChange, onActive)}</div>
      <div className="flex justify-center gap-0.5 mt-3">
        {items.map(it => {
          const on = it.key === cur.key;
          return (
            <button key={it.key} data-param-key={it.key} disabled={it.disabled} aria-pressed={on} onClick={() => setActive(it.key)}
              className={`flex flex-col items-center gap-1 shrink-0 w-[52px] ${it.disabled ? 'opacity-30' : ''}`}>
              <div className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors duration-150 ${on ? 'bg-white text-black' : 'bg-white/[0.06] text-white/60'}`}>{it.icon}</div>
              <span className={`text-[9px] font-bold tracking-tighter whitespace-nowrap ${on ? 'text-white' : 'text-white/40'}`}>{it.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
export const ColorPickerEmbedded: React.FC<ColorPickerProps> = ({ color, onChange, onClose, title, swatches }) => {
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const [hexInput, setHexInput] = useState(color);

  /* 拖色相／飽和度／明度時，白點只看自己的狀態，顏色一幀交給編輯器一次 ——
     如果每動一下就讓整個編輯器重畫一次，白點要等它畫完才前進。
     編輯器晚一幀回傳的舊顏色不能把白點拉回去：自己送出去的顏色一律略過。 */
  const colorFrame = useRef(0), colorPending = useRef<string | null>(null), sentColors = useRef<string[]>([]);
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange;
  const queueColor = (hex: string) => {
    sentColors.current = [...sentColors.current.slice(-7), hex.toUpperCase()];
    colorPending.current = hex;
    if (!colorFrame.current) colorFrame.current = requestAnimationFrame(() => {
      colorFrame.current = 0; const h = colorPending.current; colorPending.current = null; if (h) onChangeRef.current(h);
    });
  };
  useEffect(() => () => { if (colorFrame.current) { cancelAnimationFrame(colorFrame.current); const h = colorPending.current; if (h) onChangeRef.current(h); } }, []);

  useEffect(() => { 
    if (sentColors.current.includes(color.toUpperCase())) return;
    setHexInput((prev) => {
      if (color.toUpperCase() !== prev.toUpperCase()) {
        setHsv(hexToHsv(color));
        return color.toUpperCase();
      }
      return prev;
    });
  }, [color]);

  const handleHsvChange = (key: string, val: string) => {
    const newHsv = { ...hsv, [key]: Number(val) };
    setHsv(newHsv as any);
    const newHex = hsvToHex(newHsv.h, newHsv.s, newHsv.v);
    setHexInput(newHex);
    queueColor(newHex);
  };

  const handleHexInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value.toUpperCase();
    if (val.length > 0 && !val.startsWith('#')) val = '#' + val;
    setHexInput(val);
    
    if (/^#[0-9A-F]{6}$/i.test(val)) {
      setHsv(hexToHsv(val));
      onChange(val);
    }
  };

  const handlePresetClick = (p: string) => {
    setHsv(hexToHsv(p));
    setHexInput(p);
    onChange(p);
  };

  // 前段跟經典拼圖同一組色票（相近的顏色排在一起），後段保留原本的灰階
  const PRESET_COLORS = KOREAN_PRESETS;

  return (
    <div className="h-full flex flex-col animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex justify-between items-center mb-3">
        <button onClick={onClose} className="flex items-center gap-2 text-[#888] hover:text-white transition-colors">
          <ArrowLeft size={14} />
          <span className="text-[10px] font-bold tracking-widest uppercase">返回</span>
        </button>
        <KeyboardSafeInput
          type="text"
          value={hexInput}
          onChange={handleHexInputChange}
          maxLength={7}
          aria-label="色號"
          style={{ fontSize: 16 }}
          className="shrink-0 h-8 w-[86px] bg-[#1A1A1A] border border-[#333] rounded-[7px] px-2 text-white font-mono text-xs outline-none focus:border-white/50"
        />
      </div>
      
      <div className="flex-1 flex flex-col space-y-3">
        <div className="space-y-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
              <span>色相</span>
              <span className="text-white/40">{Math.round(hsv.h)}°</span>
            </div>
            <div className="slider-wrap" style={{ height: 6 }}><input type="range" min="0" max="360" value={hsv.h} onInput={e => handleHsvChange('h', (e.target as HTMLInputElement).value)} className="designer-color-slider w-full" style={{ ['--bar' as any]: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }} /></div>
          </div>
          <div className="grid grid-cols-2 gap-x-7 gap-y-4">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
                <span>飽和度</span>
                <span className="text-white/40">{Math.round(hsv.s)}%</span>
              </div>
              <div className="slider-wrap" style={{ height: 6 }}><input type="range" min="0" max="100" value={hsv.s} onInput={e => handleHsvChange('s', (e.target as HTMLInputElement).value)} className="designer-color-slider w-full" style={{ ['--bar' as any]: `linear-gradient(to right, #808080, ${hsvToHex(hsv.h, 100, 100)})` }} /></div>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center text-[9px] font-bold text-[#666] tracking-tighter uppercase">
                <span>明度</span>
                <span className="text-white/40">{Math.round(hsv.v)}%</span>
              </div>
              <div className="slider-wrap" style={{ height: 6 }}><input type="range" min="0" max="100" value={hsv.v} onInput={e => handleHsvChange('v', (e.target as HTMLInputElement).value)} className="designer-color-slider w-full" style={{ ['--bar' as any]: `linear-gradient(to right, #000, ${hsvToHex(hsv.h, hsv.s, 100)})` }} /></div>
            </div>
          </div>
          {/* 預設是韓系拼貼常用色（與經典拼圖同一組）；呼叫端可以換掉 */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-0.5 py-0.5 mt-2">
            {/* 遮罩／紋理的色票也和其他顏色工具一致：第一格永遠是自訂色，
                不必先離開色票頁才找得到完整調色盤。 */}
            <label
              title="自訂顏色"
              aria-label="自訂顏色"
              className="w-8 h-8 rounded-full shrink-0 relative cursor-pointer flex items-center justify-center overflow-hidden active:scale-90 transition-transform"
              style={{ background: 'conic-gradient(#f43,#fa3,#fd3,#3d6,#3cf,#63f,#f3a,#f43)' }}
            >
              <span className="absolute inset-[5px] rounded-full bg-[#080808] flex items-center justify-center">
                <Icon name="colorize" className="text-[13px] text-white" />
              </span>
              <input type="color" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff'}
                onChange={e => handlePresetClick(e.target.value.toUpperCase())}
                className="absolute inset-0 opacity-0 cursor-pointer" aria-label="自訂顏色" />
            </label>
            {(swatches || KOREAN_PRESETS).map(c => {
              const active = c.toUpperCase() === (color || '').toUpperCase();
              return (
                <button
                  key={c}
                  onClick={() => handlePresetClick(c)}
                  title={c}
                  className={`shrink-0 w-8 h-8 rounded-[7px] transition-all active:scale-90 ${
                    active ? 'border-2 border-white' : swatchEdge(c, 'border border-white/20')
                  }`}
                  style={{ backgroundColor: c }}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};

/** 「新增圖形」的整片清單。只在選中的那一顆換了才重畫（見 shapePickRef） */
export const CreativeShapePicker = React.memo(({ selectedId, onPick }: { selectedId?: string; onPick: (it: any) => void }) => (
  <>
    {shapePickerSections().map(([label, list]) => (
      <div key={label} className="mb-3">
        <div className="text-[9px] font-bold text-[#666] mb-1.5 tracking-widest">{label}</div>
        <div className="grid grid-cols-6 gap-2">
          {list.map(it => (
            <button
              key={it.id}
              onClick={() => onPick(it)}
              aria-label={'label' in it ? String(it.label) : it.id}
              title={'label' in it ? String(it.label) : it.id}
              aria-pressed={selectedId === it.id}
              className={`h-11 rounded-[10px] bg-white/5 border ${selectedId === it.id ? 'border-white' : 'border-white/10 hover:border-white/30'} hover:bg-white/10 active:scale-95 transition-all flex items-center justify-center text-white/85`}
            >
              {(it as any).hole
                ? <HoleGlyph s={(it as any).hole} filled={(it as any).filled} />
                : <ShapeGlyph item={it as any} />}
            </button>
          ))}
        </div>
      </div>
    ))}
  </>
));
/** 包住選中框／控制點／工具列這幾塊畫面：平常跟著工具一起重畫；
    拖佔比的期間，工具不重新整理，只有這裡被 bus 叫醒、用最新的即時佔比重算一次位置。 */
export const LiveChrome: React.FC<{ bus: Set<() => void>; render: () => React.ReactNode }> = ({ bus, render }) => {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(n => n + 1); bus.add(f); return () => { bus.delete(f); }; }, [bus]);
  return <>{render()}</>;
};

/* ── 滑桿為什麼會頓、這裡怎麼解 ────────────────────────────────────────
   iOS 的觸控事件是 120Hz 在送的（ProMotion），而我們每收到一次 input
   就要重畫一整張全解析度的拼圖。畫一張要十幾到幾十毫秒的話，
   一秒 120 次的請求等於「還沒畫完就又被要求重畫」——
   畫面看起來卡、CPU／GPU 全程滿載，手機就開始發燙。

   解法是把輸入「收斂到每一幀最多一次」（rAF coalescing，瀏覽器自己的
   pointerrawupdate／getCoalescedEvents 也是同一個思路）：
   手指滑動時把最新的值記下來，一格畫面只送出一次。
   中間被跳過的那些值本來就畫不出來（螢幕一格只能顯示一張），
   所以**畫質、效果、成品完全不受影響**，只是不再做白工。
   放開手指時一定會補送最後一個值，所以最終停在哪就是哪。 */
export const useRafOnChange = (onChange: (v: number) => void) => {
  const pending = React.useRef<number | null>(null);
  const raf = React.useRef(0);
  const cb = React.useRef(onChange);
  cb.current = onChange;
  React.useEffect(() => () => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = 0;
    pending.current = null;
  }, []);
  const push = React.useCallback((v: number) => {
    deferHeavyWork();
    pending.current = v;
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const q = pending.current;
      pending.current = null;
      if (q !== null) cb.current(q);
    });
  }, []);
  const flush = React.useCallback(() => {
    if (raf.current) { cancelAnimationFrame(raf.current); raf.current = 0; }
    const q = pending.current;
    pending.current = null;
    if (q !== null) cb.current(q);
  }, []);
  return { push, flush };
};

/**
 * 滑桿的回饋由這個小元件自己處理。大的編輯器只在手勢結束時提交 state，它的繪製排程每格讀最新的值
 */
/** 掛上之後（以及 k 變了之後）趁瀏覽器空檔跑一次 run；卸載就取消。visible：掛著的期間設成 true */
/** 貼圖調整面板開著時：閒置時先畫一次「這個貼圖底下的畫面」並快取，面板關掉就放掉 */
export const TunePrewarm=({id,target,pass,paint}:{id:string;target:{current:string|null};pass:{current:boolean};paint:{current:(()=>void)|null|undefined}})=>{
  useEffect(()=>{
    const ric=(window as any).requestIdleCallback as ((f:()=>void,o?:any)=>number)|undefined;
    const go=()=>{target.current=id;pass.current=true;try{paint.current?.();}finally{pass.current=false;}};
    const h=ric?ric(go,{timeout:800}):window.setTimeout(go,250);
    return ()=>{if(ric)(window as any).cancelIdleCallback?.(h);else window.clearTimeout(h);if(target.current===id)target.current=null;};
  },[id,target,pass,paint]);
  return null;
};
export const IdleOnce=({k,run,visible}:{k:string;run:()=>void;visible?:{current:boolean}})=>{
  const runRef=useRef(run);runRef.current=run;
  useEffect(()=>{if(!visible)return;visible.current=true;return ()=>{visible.current=false;};},[visible]);
  useEffect(()=>{
    const ric=(window as any).requestIdleCallback as ((f:()=>void,o?:any)=>number)|undefined;
    const id=ric?ric(()=>runRef.current(),{timeout:1500}):window.setTimeout(()=>runRef.current(),300);
    return ()=>{if(ric)(window as any).cancelIdleCallback?.(id);else window.clearTimeout(id);};
  },[k]);
  return null;
};
/** 只有一根軌道的滑桿，同樣把輸入收斂到每一幀一次 */
export const RafRange = ({ min, max, step, value, onChange }: any) => {
  const { push, flush } = useRafOnChange(onChange);
  const release=React.useRef<(()=>void)|null>(null);
  const finish=()=>{flush();release.current?.();release.current=null;};
  React.useEffect(()=>()=>{release.current?.();},[]);
  return (
    <div className="slider-wrap w-full" style={{height:16}}>
    <input
      type="range" min={min} max={max} step={step} value={value}
      onChange={e => push(Number(e.target.value))}
      onPointerUp={finish}
      onPointerCancel={finish}
      onTouchEnd={finish}
      onKeyUp={flush}
      onPointerDown={e => {e.stopPropagation();release.current?.();release.current=holdPhotoInteraction();}}
      className="premium-slider w-full"
    />
    </div>
  );
};

/* wide＝圓點用「寬的那一種」（跟特效細項的並排滑桿同一顆）。
   只有指定要換的那幾頁會傳，其他地方維持原樣。 */
export const CompactSlider = ({ label, value, min, max, onChange, step = "any", decimals = 0, fixedDecimals = false, onCommit, wide = false, format, loop = false }: any) => {
  const safeMin = Number.isFinite(Number(min)) ? Number(min) : 0;
  const requestedMax = Number.isFinite(Number(max)) ? Number(max) : 100;
  const safeMax = Math.max(safeMin, requestedMax);
  const numericValue = Number(value);
  const safeValue = Math.max(safeMin, Math.min(safeMax, Number.isFinite(numericValue) ? numericValue : safeMin));
  // 白點跟著手指連續走，交給編輯器的值一幀一次、照原本的刻度取整（utils/smoothSlider）
  const { shown, input, end } = useSmoothSlider(safeValue, safeMin, safeMax, step, v => { deferHeavyWork(); onChange(v); }, onCommit);
  const label2 = snapToStep(shown, safeMin, safeMax, step);
  return (
  <div className="flex flex-col">
    <div className="flex justify-between text-[10px] font-bold text-[#888] mb-2 uppercase tracking-widest">
      <span>{label}</span>
      {/* 小數位要能顯示出來，不然 1.25 跟 1.5 在畫面上都是 1，看起來就像滑桿沒作用 */}
      <span className="text-white font-sans tabular-nums">
        {format ? format(label2) : decimals > 0 ? (fixedDecimals ? label2.toFixed(decimals) : label2.toFixed(decimals).replace(/\.?0+$/, '') || '0') : Math.round(label2)}
      </span>
    </div>
    {/* onCommit：手指／滑鼠放開時才觸發（動畫頁拿它來自動重播） */}
    <div className="slider-wrap" style={{ height: 16 }}>
      <input type="range" min={safeMin} max={safeMax} step="any" value={shown}
        onChange={e => input(Number(e.target.value))}
        onPointerUp={end}
        onPointerCancel={end}
        onTouchEnd={end}
        onKeyUp={end}
        className={`${wide ? 'slim-slider' : 'premium-slider'} w-full${loop ? ' loop-slider' : ''}`} style={loop ? { '--fill': (shown - safeMin) / Math.max(1e-9, safeMax - safeMin) } as React.CSSProperties : undefined} onPointerDown={e => e.stopPropagation()} />
    </div>
  </div>
  );
};

export const LayoutIcon = ({ type, active }: any) => {
  const pos = type.split('-')[1];
  // 滿版：整個方塊都是照片，不存在遮罩分區。
  if (type === FULL) {
    return (
      <div className={`w-5 h-5 rounded-[2px] border transition-all shrink-0 ${active ? 'border-white scale-110 shadow-lg' : 'border-[#444]'}`} />
    );
  }
  // 四周包圍：畫成一個「框」，中間留白就是那張原圖
  if (pos === 'around') {
    return (
      <div className={`w-5 h-5 rounded-[2px] border ${active ? 'border-white scale-110 shadow-lg' : 'border-[#333]'} relative overflow-hidden transition-all shrink-0`}>
        <div className={`absolute inset-0 transition-colors ${active ? 'bg-white' : 'bg-[#333]'}`} />
        <div className="absolute inset-[4px] bg-[#111] rounded-[1px]" />
      </div>
    );
  }
  return (
    <div className={`w-5 h-5 rounded-[2px] border ${active ? 'border-white scale-110 shadow-lg' : 'border-[#333]'} relative overflow-hidden transition-all shrink-0`}>
      <div className={`absolute transition-colors ${active ? 'bg-white' : 'bg-[#333]'} ${pos === 'top' ? 'top-0 left-0 right-0 h-1/2' : pos === 'bottom' ? 'bottom-0 left-0 right-0 h-1/2' : pos === 'left' ? 'top-0 left-0 bottom-0 w-1/2' : 'top-0 right-0 bottom-0 w-1/2'}`} />
    </div>
  );
};
