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

  private reopen = () => {
    try { window.location.reload(); } catch { this.setState({ failed: false }); }
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div data-crash-guard role="alert"
        style={{ position: 'fixed', inset: 0, zIndex: 2147483647, background: '#000', color: '#fff',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 32, textAlign: 'center' }}>
        <div style={{ fontSize: 16, fontWeight: 600 }}>畫面出了點問題</div>
        <div style={{ fontSize: 13, color: 'rgba(255,255,255,.6)', lineHeight: 1.6 }}>編輯中的內容已經自動保存<br />重新開啟後可以繼續編輯</div>
        <button onClick={this.reopen}
          style={{ marginTop: 6, padding: '12px 28px', borderRadius: 999, background: '#fff', color: '#000', fontSize: 15, fontWeight: 600, border: 0 }}>
          重新開啟
        </button>
      </div>
    );
  }
}
