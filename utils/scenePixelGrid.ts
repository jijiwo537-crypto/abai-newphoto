/**
 * 共用的半開區間點陣邊界。相鄰的場景區域「一定」要把共用的邏輯邊緣交給這裡，不能各自取整寬度。
 * 像素中心落在 [left,right) 裡，這個像素才屬於那個區域
 *
 * 12/21 第十八輪（使用者：照片之間絕對不能有縫）：左邊那格的右邊＝x+寬，右邊那格的左邊＝自己的 x，
 * 兩個算出來差十億分之一，剛好落在半個像素時就會各取各的 → 隔開一個像素。往同一邊推萬分之一像素，兩邊一定取到同一個。
 */
export function scenePixelEdge(edge:number,scale=1,translation=0):number {
  return Math.ceil(edge*scale+translation-.5-1e-4);
}
