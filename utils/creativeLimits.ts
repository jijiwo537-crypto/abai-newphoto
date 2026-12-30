/* 從 utils/creativeLogic.ts 原封搬出的頂層純邏輯（R32 第三步，工具自動挑選：沒有畫面、沒有 React），原文一字不改 */
import { isMobileDevice, MOBILE_MAX_PIXELS } from './exportLimits';
import { layoutGeometry } from './collageGeometry';
export const PREVIEW_TIER_CAP = 4096;
export const MAX_FINAL_DIM = 4096;
/** 導出畫布的總像素上限。真正把分頁殺掉的是「面積」不是「邊長」 */
/* 手機（iPhone 單張畫布上限約 1677 萬像素）壓在 1600 萬，超過畫布是空的、記憶體也會爆而閃退；電腦維持 2000 萬 */
export const MAX_EXPORT_PIXELS = isMobileDevice() ? MOBILE_MAX_PIXELS : 20_000_000;
/* 匯出的「底線解析度」（長邊）。
   如果成品最大只到原圖那麼大（finalScale 封頂 1.0）—— 照片小的時候，
   畫在上面的圖案、圖形、文字、連線、紋理就只分到那幾個像素，邊緣自然糊。
   實測（量「從一邊過渡到另一邊要幾個像素」）：
     原圖 900×600  → 成品 900×900   邊緣 2px，第 90 百分位 3px
     原圖 2400×3200 → 成品 3600×3200 邊緣 1px，第 90 百分位 1px（96% 的邊一個像素就過渡完）
   那些東西是用路徑畫的，給多少像素就有多利。所以長邊不足這個數就整張放大上去。
   照片本身不會因此多出細節（它在手機上本來就是被放大來看的），
   但所有邊緣會真正到達「一個像素過渡完」＝ 看不到鋸齒。 */
export const EXPORT_MIN_DIM = 3200;
/** IG 預覽裡「貼文與貼文之間」的間距。頭、尾、中間統一都用這個值 */
export const IG_GAP = 14;
/** 動態牆最上面與最下面多留的空間：多一點才滑得舒服 */
export const IG_EDGE = 48;
/** 動態影片的長邊上限。1440 已經比手機螢幕還細，再高只是白燒編碼時間 */
export const MOTION_MAX_DIM = 2160;
/* ── 拼圖裡有影片時的導出上限 ────────────────────────────────────────
   1440 是給「純動畫」訂的：那種畫面全部是路徑畫出來的，1440 已經看不出
   差別。但如果拼圖的底（或某個物件）本身就是一段 1080p／4K 的影片，
   1440 等於把使用者的素材降級 —— 那正是「原始品質導出」要避免的事。
   所以有影片參與時改吃這一組：長邊放到 2160、面積 5M。
   （面積才是真正會爆的那一項：MediaRecorder 一秒要吃 30~60 張，
   4K 那個量級手機的編碼器根本追不上，錄出來會掉格甚至整段失敗。） */
export const MOTION_MAX_DIM_VIDEO = 2160;
export const MOTION_MAX_PIXELS_VIDEO = 5_000_000;
/** 導出影片最長錄幾秒。素材再長也要有個底，不然一按下去就回不來了 */
export const MAX_VIDEO_SECONDS = 60;
/**
 * 播動畫時「一格」能用掉的像素上限。
 * 靜態時可以放到 56M（反正只烤一次），但動畫一秒要烤 30 次 ——
 * 照那個量級跑，手機的畫布記憶體幾秒內就會被系統回收（閃退回主畫面）。
 * 6M 對應到手機螢幕大約是 2 倍超取樣，正常倍率下完全用得到，
 * 只有「放到很大又同時在播」才會被壓下來。
 */
export const MAX_MOTION_PIXELS = 6_000_000;
/**
 * 預覽時「主畫布 + 三張遮罩暫存畫布」加起來的像素預算。
 * 一張畫布是 4 bytes/px，四張加起來就是 ×4 —— 8M 像素等於 128MB，
 * 手機瀏覽器到這個量級就開始被系統回收（就是主人遇到的閃退到主畫面）。
 */
export const MAX_PREVIEW_PIXELS = 56_000_000;
/* 超取樣：畫布要比螢幕上的裝置像素細幾倍。
   這是「畫質」唯一的旋鈕，而且從頭到尾只有這一個數字 ——
   下面所有跟倍率有關的計算都引用它，所以任何縮放倍率下的銳利度都一致。 */
export const SUPERSAMPLE = 1.8;
/** 放大中、整體有空間特效時，拼整張的那張最多幾個像素（見 renderToCanvas） */
export const ZOOM_COMP_PIXELS = 5_000_000;

/**
 * 這張拼圖在某個「畫布倍率」下，主畫布加三張遮罩暫存畫布總共要幾個像素。
 * 記憶體是四張一起算的 —— 只看主畫布會低估三倍，那正是手機被回收的原因。
 */
export const previewPixelsAt = (
  layout: string, bw: number, bh: number, maskScale: number, ps: number, maskCanvases: number,
  canvasRatio?: string,
) => {
  const g = layoutGeometry(layout, bw, bh, maskScale, canvasRatio);
  return (g.cw * g.ch + maskCanvases * g.mw * g.mh) * ps * ps;
};
