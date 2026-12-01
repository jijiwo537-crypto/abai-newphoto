/* gen-icons.cjs 用：把每個圖案圖示畫成 44×44 的格子（選中白、沒選中 #555），React／元件由 Vite 正常解析 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { PatternIcon } from '../../../components/PatternIcon';
import { PATTERN_ORDER } from '../../../utils/pickerOrder';

export function renderIcons(host: HTMLElement): string[] {
  const cells: { s: string; on: boolean }[] = [];
  for (const s of PATTERN_ORDER) for (const on of [true, false]) cells.push({ s, on });
  createRoot(host).render(<>{cells.map(({ s, on }) => (
    <div key={s + on} data-icon={`pat-${s}-${on ? 'on' : 'off'}`}
      style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', color: on ? '#ffffff' : '#555555' }}>
      <PatternIcon s={s} />
    </div>))}</>);
  return PATTERN_ORDER;
}
