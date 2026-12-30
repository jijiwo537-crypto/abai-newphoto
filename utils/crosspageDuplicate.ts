/** 複製一頁時，讓新佈局跟新圖層的上下順序跟原頁一樣。
 *
 * 佈局的 z＝「底下有幾個自由圖層」（見 GridLayoutTool 的 layerStack）。複製出來的自由圖層是接在整串最後面，
 * 佈局如果沿用舊的 z，就會全部掉到這些新圖層底下 —— 原本蓋在照片上的佈局，在新頁會被照片蓋住，輸出也一樣。
 * @param sourceIndices 原頁的自由圖層在整串裡的位置（由小到大）
 * @param total 複製之前整串有幾個自由圖層
 * 佈局之間同 z 時看陣列順序，所以先照原本的上下排好再算。 */
export function restackCopiedLayouts<T extends { z?: number }>(layouts: T[], sourceIndices: number[], total: number): T[] {
  return layouts.map((layout, order) => ({ layout, order }))
    .sort((a, b) => (a.layout.z ?? 0) - (b.layout.z ?? 0) || a.order - b.order)
    .map(({ layout }) => {
      const z = layout.z ?? 0;
      const below = sourceIndices.filter(i => i < z).length;
      return below ? { ...layout, z: total + below } : layout;
    });
}
