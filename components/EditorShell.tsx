import { useRef, useState } from 'react';
import type { HistoryItem } from '../utils/editorHistory';
import { HeldBusy } from './BusyLayer';

export function useEditorHistory() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  /* 陣列與游標各自用 setState 更新的話，同一拍被呼叫兩次（例如點濾鏡時
     選取與載入完成各記一次）就會「只多一筆、游標卻加了兩次」——
     游標指到陣列外，撤銷就會少退一步、重做整個按不動。
     所以真正的值放在 ref，setState 只是拿來重繪。 */
  const historyRef = useRef<HistoryItem[]>([]);
  const historyIdxRef = useRef(-1);
  const writeHistory = (arr: HistoryItem[], idx: number) => {
    historyRef.current = arr;
    historyIdxRef.current = idx;
    setHistory(arr);
    setHistoryIndex(idx);
  };
  return { history, historyIndex, historyRef, historyIdxRef, writeHistory };
}

export function useEditorSave() {
  const [saveState, setSaveState] = useState<'idle' | 'processing' | 'success'>('idle');
  const saveRequestRef = useRef(0);
  const saveBusyRef = useRef(false);
  /** 存檔中就等存完（背景工作在每一步之前都先等一下：不跟存檔搶記憶體、搶原生佇列） */
  const waitSaveIdle = () => new Promise<void>(res => {
    const check = () => { if (!saveBusyRef.current) res(); else window.setTimeout(check, 300); };
    check();
  });
  return { saveState, setSaveState, saveRequestRef, saveBusyRef, waitSaveIdle };
}

export function EditorSaveProgress() {
  return <HeldBusy label="儲存中" />;
}
