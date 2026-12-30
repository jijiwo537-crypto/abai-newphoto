import React, { Activity, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { editorTurn } from '../utils/editorWarmup';

/* 第一次點某個分頁會慢一拍（12/30 使用者；WebKit 實測「圖案」第一次 460ms、第二次 69ms）：
   那一整頁的程式第一次跑、圖示第一次算、字型第一次排，全擠在手指放開的那一刻。
   所以工具打開之後，趁手沒碰螢幕的空檔，先在看不見的地方把每一頁建立一次、排版一次，然後丟掉。
   - 建立在「不在文件裡」的節點上：畫面、querySelector 都看不到它
   - Activity hidden：只算、不跑任何 effect、不接 ref，不會動到作品或計時器
   - 分批、可以被手指打斷；一次 App 執行期間每一頁只做一次 */
export type PanelJob = { id: string; render: () => React.ReactNode };
const done = new Set<string>();
/** 專業測試：做過哪幾頁、各花多久 */
export const panelWarmLog: { id: string; ms: number }[] = [];

/** 排版一次：字型、圖示第一次排的時間在這裡先付掉。同一段同步工作裡放進去又拿掉，畫面不會畫到 */
function layoutOnce(from: HTMLElement) {
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true'); box.inert = true;
  box.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:360px;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict;z-index:-1';
  for (const n of Array.from(from.childNodes)) box.appendChild(n.cloneNode(true));
  box.querySelectorAll('video,audio,iframe,canvas,input[type=file]').forEach(e => e.remove());
  for (const n of Array.from(box.children) as HTMLElement[]) n.style?.removeProperty('display');
  document.body.appendChild(box);
  try { void box.offsetHeight; } finally { box.remove(); }
}

class Quiet extends React.Component<{ onFail: () => void; children?: React.ReactNode }, { bad: boolean }> {
  declare props: Readonly<{ onFail: () => void; children?: React.ReactNode }>;
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.bad ? null : this.props.children; }
}

export function PanelWarmup({ scope, ready, jobs }: { scope: string; /** 工具已經可以用了 */ ready: boolean; jobs: PanelJob[] }) {
  const latest = useRef(jobs); latest.current = jobs;
  const [now, setNow] = useState<{ id: string; host: HTMLElement } | null>(null);
  const todo = jobs.filter(j => !done.has(`${scope}:${j.id}`)).map(j => j.id).join();
  useEffect(() => {
    if (!ready || !todo) return;
    let alive = true;
    void (async () => {
      for (const id of todo.split(',')) {
        await editorTurn(() => !alive); if (!alive) return;
        const t0 = performance.now(), host = document.createElement('div');
        setNow({ id, host });
        /* 低優先度建立：等它真的長出來（最多兩秒，手在動就讓它慢慢來） */
        while (alive && !host.childNodes.length && performance.now() - t0 < 2000) await new Promise(r => setTimeout(r, 16));
        if (!alive) return;
        if (host.childNodes.length) { await editorTurn(() => !alive); if (!alive) return; layoutOnce(host); }
        done.add(`${scope}:${id}`); panelWarmLog.push({ id: `${scope}:${id}`, ms: Math.round(performance.now() - t0) });
        setNow(null);
      }
    })();
    return () => { alive = false; setNow(null); };
  }, [scope, ready, todo]);
  if (!now) return null;
  const job = latest.current.find(j => j.id === now.id);
  return job ? createPortal(<Activity mode="hidden"><Quiet key={now.id} onFail={() => { done.add(`${scope}:${now.id}`); }}><Job run={job.render} /></Quiet></Activity>, now.host) : null;
}
const Job = ({ run }: { run: () => React.ReactNode }) => <>{run()}</>;
