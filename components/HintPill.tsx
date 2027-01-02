import React, { useEffect, useRef, useState } from 'react';

export type Hint = { text: string; busy?: boolean } | null;

/** 照片上的小提示。樣子跟編輯「人像 → 修補」那顆同一款，全 App 的即時提示都用這一種 */
export const HINT_PILL = 'pointer-events-none px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-sm text-[12px] text-white/90 whitespace-nowrap';
export const HintBody: React.FC<{ hint: { text: string; busy?: boolean } }> = ({ hint }) => (
  <span className="flex items-center justify-center gap-2">
    {hint.busy && <span className="w-3 h-3 rounded-full border-2 border-white/25 border-t-white animate-spin" />}{hint.text}
  </span>
);

/** 辨識類動作共用：超過 400 毫秒才顯示「正在…」，顯示了至少留 500 毫秒（都不會一閃而過）；結果停 2.6 秒自己消失 */
export const useHint = (): { hint: Hint; busy: (text: string) => void; say: (text: string) => void; clear: () => void } => {
  const [hint, setHint] = useState<Hint>(null), timer = useRef(0), since = useRef(0);
  const api = useRef({
    busy: (text: string) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => { since.current = performance.now(); setHint({ text, busy: true }); }, 400); },
    say: (text: string) => { window.clearTimeout(timer.current); const show = () => { since.current = 0; setHint({ text }); timer.current = window.setTimeout(() => setHint(null), 2600); }, left = since.current ? 500 - (performance.now() - since.current) : 0; if (left > 0) timer.current = window.setTimeout(show, left); else show(); },
    clear: () => { window.clearTimeout(timer.current); since.current = 0; setHint(null); },
  }).current;
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { hint, ...api };
};

/** 淡入淡出的膠囊：消失途中文字留著，不會先變空再淡掉 */
export const HintPill: React.FC<{ hint: Hint; name: string; className?: string; style?: React.CSSProperties }> = ({ hint, name, className, style }) => {
  const last = useRef(hint); if (hint) last.current = hint;
  return <div data-hint={name} data-on={hint ? '1' : '0'} role="status" className={`${HINT_PILL} ${className ?? ''}`} style={{ ...style, opacity: hint ? 1 : 0, transition: 'opacity 180ms ease' }}>{last.current && <HintBody hint={last.current} />}</div>;
};
