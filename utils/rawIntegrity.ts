/* RAW 檔是否完整（R20）：TIFF 架構的 RAW（DNG、NEF、ARW、CR2…）裡記著每一塊影像資料在檔案的哪裡、多長。
   只要有任何一塊的結尾超出檔案長度，就是下載／傳輸沒完成的截斷檔 —— 這種檔常常還讀得出內嵌的小預覽，
   但那不是 RAW 本身，不能拿來頂替。不是 TIFF 架構的格式（CR3、RAF…）不判斷，一律當作完整。 */
/** buf 可以只是檔案開頭（totalSize 給整個檔案長度）：讀不到的地方當作不知道，不判成截斷 */
export function rawLooksTruncated(buf: ArrayBuffer, totalSize = buf.byteLength): boolean {
  const size = totalSize, have = buf.byteLength;
  if (size < 8 || have < 8) return size < 8;
  const v = new DataView(buf);
  const bo = v.getUint16(0);
  if (bo !== 0x4949 && bo !== 0x4d4d) return false;         // 不是 TIFF 架構：不判斷
  const le = bo === 0x4949;
  const magic = v.getUint16(2, le);
  if (magic !== 42 && magic !== 0x4f52 && magic !== 0x5352) return false;   // 42＝TIFF；ORF 的變體也走 TIFF 結構
  const u16 = (o: number) => v.getUint16(o, le), u32 = (o: number) => v.getUint32(o, le);
  const TYPE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
  const queue = [u32(4)], seen = new Set<number>();
  let ifds = 0;
  while (queue.length) {
    const off = queue.shift()!;
    if (!off || seen.has(off)) continue;
    seen.add(off);
    if (++ifds > 64) break;                                // 結構怪異：不再追，也不判成截斷
    if (off + 2 > size) return true;                       // 目錄本身在檔尾之後
    if (off + 2 > have) continue;                          // 在沒讀進來的部分：不知道
    const n = u16(off);
    if (off + 2 + n * 12 + 4 > size) return true;
    if (off + 2 + n * 12 + 4 > have) continue;
    const vals = (e: number): number[] | null => {
      const type = u16(e + 2), count = u32(e + 4), w = TYPE[type] ?? 0;
      if ((type !== 3 && type !== 4 && type !== 13) || !count || count > 1_000_000) return null;
      const at = count * w <= 4 ? e + 8 : u32(e + 8);
      if (at + count * w > size) return [Infinity];
      if (at + count * w > have) return null;              // 沒讀進來：不知道
      const out: number[] = [];
      for (let i = 0; i < count; i++) out.push(type === 3 ? u16(at + i * 2) : u32(at + i * 4));
      return out;
    };
    const tags = new Map<number, number[] | null>();
    for (let i = 0; i < n; i++) { const e = off + 2 + i * 12; tags.set(u16(e), vals(e)); }
    for (const [o, c] of [[273, 279], [324, 325]]) {      // 條帶、圖塊的位置與長度
      const offs = tags.get(o), lens = tags.get(c);
      if (!offs || !lens) continue;
      if (offs.includes(Infinity) || lens.includes(Infinity)) return true;
      for (let i = 0; i < Math.min(offs.length, lens.length); i++) if (offs[i] + lens[i] > size) return true;
    }
    for (const t of [330]) for (const x of tags.get(t) ?? []) { if (x === Infinity || x >= size) return true; queue.push(x); }   // 子目錄（DNG 的主影像在這裡）
    queue.push(u32(off + 2 + n * 12));                     // 下一個目錄
  }
  return false;
}
