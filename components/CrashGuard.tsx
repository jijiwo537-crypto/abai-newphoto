import React from 'react';
import { stabilityLog } from '../utils/stability';

/* 最外層的安全網。
   React 18 沒有 ErrorBoundary 時，任何一個元件在畫面繪製時拋錯，整棵樹都會被卸掉，
   螢幕直接變成一片空白、什麼都按不了 —— 使用者看到的就是「閃退」。
   有了這層：出錯時改顯示一個能按的畫面，按「重新開啟」重新載入 App；
   編輯中的內容有自動草稿，重新開啟後會問「要不要繼續編輯」，所以不會丟東西。
   這裡刻意不依賴 App 裡的任何狀態或元件（它們可能正是壞掉的那個）。 */
type State = { failed: boolean };

export class CrashGuard extends React.Component<{ children: React.ReactNode }, State> {
  /* 專案沒裝 React 的型別定義，類別元件的 props／setState 要自己宣告（只是型別，不產生程式碼） */
  declare props: Readonly<{ children: React.ReactNode }>;
  declare setState: (s: State) => void;
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    try {
      const msg = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      const where = (info?.componentStack || '').trim().split('\n').slice(0, 3).map(s => s.trim()).join(' < ');
      try { const w = window as any; (w.__abaiGuardHits ||= []).push(`${msg.slice(0, 160)}｜${where.slice(0, 120)}`); } catch { /* 測試用計數 */ }
      stabilityLog(`⚠️ 畫面出錯被安全網接住：${msg.slice(0, 200)}｜${where.slice(0, 200)}`);
    } catch { /* 紀錄失敗也不能再出錯 */ }
  }

  /* 12/12 使用者要求：不准再出現「畫面出了點問題」的介面。
     改成靜默自動復原：先原地重畫（多數是一次性的狀態錯誤），10 秒內第 3 次才自動重新載入
     （有自動草稿會接回）；剛重新載入過 20 秒內就不再重載，只繼續原地重畫，避免無限重載。
     復原期間只顯示一片黑（跟 App 背景一樣），沒有任何文字或按鈕。 */
  private hits: number[] = [];
  private timer: any = 0;

  componentDidUpdate() {
    if (!this.state.failed || this.timer) return;
    const now = Date.now();
    this.hits = this.hits.filter(t => now - t < 10000); this.hits.push(now);
    let recentReload = false;
    try { recentReload = now - Number(sessionStorage.getItem('abai.guardReload') || 0) < 20000; } catch { /* 拿不到就當沒有 */ }
    if (this.hits.length >= 3 && !recentReload) {
      try { sessionStorage.setItem('abai.guardReload', String(now)); } catch { /* 無妨 */ }
      try { window.location.reload(); return; } catch { /* 退回原地重畫 */ }
    }
    this.timer = setTimeout(() => { this.timer = 0; this.setState({ failed: false }); }, this.hits.length > 1 ? 600 : 50);
  }

  componentWillUnmount() { clearTimeout(this.timer); }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div data-crash-guard aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 2147483647, background: '#000' }} />;
  }
}
