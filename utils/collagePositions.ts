// 原生回報的路徑與幾何記號仍共用插入順序，讓原本的淘汰規則保持不變。
// 只在收到新幾何時拆座標，之後依照片路徑及畫布寬度比對。
export class CollagePositions extends Set<string> {
  constructor() { super(); }
  private groups = new Map<string, Map<string, number[]>>();

  override add(key: string) {
    if (key.startsWith('#') && !this.has(key)) {
      const end = key.lastIndexOf('|') + 1;
      const group = key.slice(0, end);
      let entries = this.groups.get(group);
      if (!entries) this.groups.set(group, entries = new Map());
      entries.set(key, key.slice(end).split(',').map(Number));
    }
    return super.add(key);
  }

  override delete(key: string) {
    if (!super.delete(key)) return false;
    if (key.startsWith('#')) {
      const group = key.slice(0, key.lastIndexOf('|') + 1);
      const entries = this.groups.get(group);
      entries?.delete(key);
      if (!entries?.size) this.groups.delete(group);
    }
    return true;
  }

  override clear() {
    this.groups.clear();
    super.clear();
  }

  /** Exact and tolerance matches must obey the same gesture policy.
   * New photo paths are handled separately and must always wake the renderer. */
  consumeCovered(waiting: Set<string>, moving: boolean): boolean {
    let matched = false;
    for (const key of waiting) {
      if (this.covers(key)) {
        waiting.delete(key);
        matched = true;
      }
    }
    return matched && !moving;
  }

  covers(key: string): boolean {
    if (this.has(key)) return true;
    const end = key.lastIndexOf('|') + 1;
    const entries = this.groups.get(key.slice(0, end));
    if (!entries) return false;
    const v = key.slice(end).split(',').map(Number);
    // 半點為單位。原生格子可以更大，但照片本身的位置和尺寸都必須在一點內。
    for (const [k, w] of entries) {
      if (k.length - end > v.length * 6 || w.length !== v.length) continue;
      if (w.every((x, i) => i < 2 ? v[i] >= x - 2 : i < 4 ? v[i] <= x + 2 : Math.abs(x - v[i]) <= 2)) return true;
    }
    return false;
  }
}
