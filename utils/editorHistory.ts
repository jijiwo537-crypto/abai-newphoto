/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { GeoParams } from './compose';
import { type EditorParams, withDefaults } from './editorParams';
/** 草稿裡留幾步復原紀錄（太多步、每步都是整份參數，存起來沒必要） */
export const DRAFT_HISTORY_MAX = 60;
/* ── 接續草稿時的資料檢查 ──
   草稿是存在手機裡的資料，可能是舊版存的、也可能存到一半被打斷。任何一項格式不對就當作沒有（不套用），
   絕不能讓它在畫面繪製時出錯（那會整個白畫面）。 */
export const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v);
export const safeClone = <T,>(v: T, fallback: T): T => { try { return v == null ? fallback : JSON.parse(JSON.stringify(v)); } catch { return fallback; } };
/** 一份「某張照片的調整」看起來是完整的：要有參數與構圖 */
export const validSnap = (v: unknown) => isObj(v) && isObj(v.params) && isObj(v.geo) && typeof v.selectedLutIdx === 'number';
/** 只留下格式正確、而且是這一批裡的（第幾張在範圍內）那些 */
export const cleanIndexed = (v: unknown, n: number, ok: (x: unknown) => boolean): Record<number, any> => {
  const out: Record<number, any> = {};
  if (!isObj(v)) return out;
  for (const [k, x] of Object.entries(v)) { const i = Number(k); if (Number.isInteger(i) && i >= 0 && i < n && ok(x)) out[i] = safeClone(x, null); }
  return out;
};
export const validHistoryItem = (v: unknown) => isObj(v) && isObj(v.params) && typeof v.selectedLutIdx === 'number';
/* ── 每張照片各自的復原紀錄（批量編輯）──
   切走時把這張的紀錄存起來、切回來還原。以前切一次就清空，批量裡只有「剛切過去、又動過」的那一張能復原。
   每張最多留 HIST_STASH_MAX 步（一步是一整份參數，二十張全留 500 步會白白吃記憶體）；存進草稿的更少。 */
export const HIST_STASH_MAX = 100;
export const DRAFT_OTHER_HISTORY_MAX = 30;
export type HistStash = { items: HistoryItem[]; idx: number };
/** 取一段長度不超過 max、一定包含目前那一步（idx）的連續區段，盡量靠近最新 */
export const windowOf = <T,>(items: T[], idx: number, max: number): { items: T[]; idx: number } => {
  const s = Math.min(Math.max(0, items.length - max), Math.max(0, idx));
  return { items: items.slice(s, s + max), idx: idx - s };
};
/** 還原時只留「來源清單跟現在一樣」的那一段（中間有人加照片、刪照片、合併過，更早的那幾步要退回舊清單，不能亂套） */
export const fitHistoryToList = (st: HistStash, list: string[]): HistStash | null => {
  if (!st || !Array.isArray(st.items) || !st.items.length || !st.items.every(validHistoryItem)) return null;
  const key = list.join('\n');
  let from = 0;
  for (let k = st.items.length - 1; k >= 0; k--) {
    const sr = st.items[k].srcs;
    if (sr && sr.join('\n') !== key) { from = k + 1; break; }
  }
  const idx = Math.max(0, Math.min(st.items.length - 1, Number(st.idx) || 0));
  if (idx < from) return null;
  return { items: st.items.slice(from).map(it => ({ ...it, params: withDefaults(it.params), srcs: [...list] })), idx: idx - from };
};
export interface HistoryItem {
  params: EditorParams;
  selectedLutIdx: number;
  /** 構圖是幾何操作，跟色彩參數分開存，撤銷時才不會只回復一半 */
  geo?: GeoParams;
  /** 這一步當下的來源圖清單。合併會把烤好的圖換成新來源，
      撤銷時要連來源一起換回去，不然只回復參數＝那一層永遠留在圖上。 */
  srcs?: string[];
  isSoftActive: boolean;
  isBlurActive: boolean;
  isGrainActive: boolean;
  isHalationActive: boolean;
  softManuallyAdjusted: boolean;
  blurManuallyAdjusted: boolean;
  grainManuallyAdjusted: boolean;
  halationManuallyAdjusted: boolean;
}

/* 編輯紀錄裡的濾鏡是記「第幾顆」。內建多一顆、或自訂的刪掉一顆，後面的號碼就會錯開，
   所以存的時候一起記下當時整排的代號（lutIds），打開時照代號換成現在的號碼；找不到（已刪除）就當作沒有濾鏡。
   12/31 以前存的沒有代號：那時內建固定 23 格（原始＋22 顆），自訂的從第 23 號開始。
   相機直接帶進來的不是存檔（沒有 __histKey），號碼就是現在的，不換算 */
const OLD_BUILT_IN = 23;
export const fixLutNumbers = <T,>(state: T, now: string[]): T => {
  const s = state as any;
  if (!isObj(s)) return state;
  const then: string[] | null = Array.isArray(s.lutIds) ? s.lutIds : null;
  if (!then && !('__histKey' in s)) return state;
  const added = now.findIndex(id => id.startsWith('user-lut-')), builtIn = added < 0 ? now.length : added;
  const map = (i: number) => then ? Math.max(0, now.indexOf(then[i])) : i < OLD_BUILT_IN ? i : i - OLD_BUILT_IN + builtIn < now.length ? i - OLD_BUILT_IN + builtIn : 0;
  const walk = (v: any): any => {
    if (Array.isArray(v)) { let hit = false; const out = v.map(x => { const y = walk(x); if (y !== x) hit = true; return y; }); return hit ? out : v; }
    if (!isObj(v) || Object.getPrototypeOf(v) !== Object.prototype) return v;
    let out = v as any;
    for (const [k, x] of Object.entries(v)) { const y = k === 'selectedLutIdx' && typeof x === 'number' ? map(x) : k === 'params' || k === 'geo' || k === 'lutIds' ? x : walk(x); if (y !== x) { if (out === v) out = { ...v }; out[k] = y; } }
    return out;
  };
  return walk(s);
};
