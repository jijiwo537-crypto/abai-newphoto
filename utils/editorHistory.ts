/* 從 utils/editorLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { GeoParams } from './compose';
import { type EditorParams, DEFAULT_PARAMS } from './editorParams';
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
  return { items: st.items.slice(from).map(it => ({ ...it, params: { ...DEFAULT_PARAMS, ...it.params } as EditorParams, srcs: [...list] })), idx: idx - from };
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
