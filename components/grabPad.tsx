import React from 'react';
import { uiPx } from '../utils/crossUi';
import { cornerGrab, sideGrab } from '../utils/selectionFrame';

/** 控制點外面看不見的感應範圍（放在控制點裡面，事件照樣冒到控制點）。w、h＝選取框在螢幕上的大小；範圍見 utils/selectionFrame */
export const grabPad = (at: 't' | 'r' | 'b' | 'l' | 'tl' | 'tr' | 'bl' | 'br', w: number, h: number) => {
  const horizontal = at === 't' || at === 'b', side = at.length === 1;
  const c = cornerGrab(w, h), s = horizontal ? sideGrab(w, h) : sideGrab(h, w);
  // 控制點中心往四個方向各伸多少
  const reach = (edge: 'l' | 'r' | 't' | 'b') => {
    if (!side) return at.includes(edge) ? c.out : edge === 'l' || edge === 'r' ? c.x : c.y;
    if ((edge === 't' || edge === 'b') !== horizontal) return s.long / 2;
    return at === edge ? s.out : s.in;
  };
  const l = reach('l'), t = reach('t');
  return <span data-grab-pad={at} aria-hidden="true" className="absolute block pointer-events-auto touch-none"
    style={{ left: '50%', top: '50%', width: uiPx(l + reach('r')), height: uiPx(t + reach('b')), marginLeft: uiPx(-l), marginTop: uiPx(-t) }} />;
};
