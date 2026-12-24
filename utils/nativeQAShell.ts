import { recoveryMessage } from './shellRecovery';

// 只在明確指定時量首頁。可用記憶體不能當作 App footprint。
export function shellSteps(only: string[], available: () => Promise<number | string>) {
  if (!only.includes('shellHome')) return [];
  return [{ id: 'shellHome', name: '首頁工具與錯誤復原', run: async () => {
    const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-home-tile]'));
    const visible = tiles.filter(el => el.offsetWidth && el.offsetHeight).map(el => el.dataset.homeTile);
    const recovery = ['ENOSPC', 'iCloud', 'denied'].map(code => recoveryMessage({ code }, 'gallery'));
    /* 12/25：開場準備好就進，前提是進首頁後點任何工具都不轉圈 */
    const w = window as any, bootMs: number | null = w.__abaiBootMs ?? null, tools = w.__abaiBootTools === true, spinners: number = w.__abaiToolSpinners ?? 0;
    const boot = { 開場停毫秒: bootMs, 掀開時工具都載好: tools, 整頁轉圈次數: spinners };
    const detail = JSON.stringify({ boot, visible, recovery, freeMB: await available(),
      paint: performance.getEntriesByType('paint').map(({ name, startTime }) => [name, startTime]) });
    return { ok: new Set(visible).size === 8 && new Set(recovery).size === 3 && bootMs != null && bootMs <= 2000 && tools && !spinners, detail };
  }}];
}
