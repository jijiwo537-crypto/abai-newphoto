import {releasePictures,finishPictures,type PictureOutput} from '../utils/pictureOutput';
import { qaExpose } from '../utils/qaExpose';
import { haptic } from '../utils/haptics';
import React, { useEffect, useRef, useState } from 'react';
import { BusyLayer, HeldBusy, heldBusyShowing, afterBusyGone, finishHeldBusy } from './BusyLayer';
import { prepareFiles, shareFiles, shareSheet } from '../utils/shareAll';
import { isNative } from '../utils/native';
import { saveToPhotos, noteExportForReview } from '../utils/nativePhotos';

/**
 * 存檔按鈕（成品頁）。
 *
 * ‧ 網頁版：按下去叫出系統的分享面板，選「儲存 N 張圖片」相簿就直接收到；
 *   沒有 Web Share 的瀏覽器則退回一張一張下載。檔案在按鈕出現時就先備好 ——
 *   navigator.share 中間不能 await，一 await 就失去「暫時性啟用」，Safari 會擋掉。
 * ‧ App：成品一做好就自動存進相簿（按「儲存」就是存檔，不用再按一次），
 *   按鈕顯示「已存到相簿」；再按一次開啟分享。
 */
// 只保留進度，不長期持有成品 File。重掛同一份作品時可接回進行中的工作。
type SaveJob = { committed: number; running?: ReturnType<typeof saveToPhotos> };
const jobs = new Map<string, SaveJob>();
/** 成品頁準備好之前（App 還要等存相簿）蓋著的那一層：接手剛剛的「匯出中」，照原樣繼續顯示（見 BusyLayer） */
/** 上一層是有百分比／取消鍵的匯出畫面（兩個拼圖的影片匯出）：那種才照原樣接手 */
const wantsSnapshot = () => !!document.querySelector('[data-busy-layer]:not([data-held-busy])');
function coverLayer() {
  /* 存相簿一律用「儲存中」那一個元素：前一段還在就接著用（動畫不中斷），不在就自己開一個，播到存好為止。
     不再照抄上一層的內容接力 */
  if (heldBusyShowing() || !wantsSnapshot()) return <HeldBusy />;
  return (
    /* 全黑、不透明：後面的成品頁不能透出來。掀開時不淡出（淡出等於兩層疊在一起），成品頁準備好的那一格直接換過去。 */
    <BusyLayer continueLast data-abai-save-cover="" className="z-[10000] bg-black flex items-center justify-center" aria-label="儲存中">
      <div className="w-12 h-12 border-4 border-white/10 border-t-white rounded-full animate-spin" />
      <p style={{ position: 'absolute', left: 0, right: 0, top: 'calc(50% + 44px)', textAlign: 'center' }} className="text-lg font-black uppercase tracking-[0.3em] animate-pulse text-white">儲存中</p>
    </BusyLayer>
  );
}
/** 已經算過「儲存成功一次」的成品 */
const reviewCounted = new Set<string>();
type SaveProps = {
  picture?: PictureOutput;
  pngSource?: boolean;
  urls: string[];
  writeFiles?: typeof saveToPhotos;
  className?: string;
  /** 自己指定字樣，不給就依張數與類型自動決定 */
  label?: string;
  /** 這個工具的儲存要算進「請評分」的次數（編輯、仿色、創意拼圖、跨頁拼圖） */
  review?: boolean;
  onSaved?: () => void | Promise<unknown>;
};
export function SaveButton(props: SaveProps) {
  // 成品更換必須同步清除舊檔。等到 effect 才清，另一個 effect 仍會拿到上一批。
  return <SaveSession key={JSON.stringify([props.urls,props.picture?.format,props.picture?.width])} {...props} />;
}

function SaveSession({ picture, pngSource, urls, className, label, review = false, onSaved, writeFiles = saveToPhotos }: SaveProps) {
  const [files, setFiles] = useState<File[]>([]);
  /* App 裡直接存進相簿：按下去顯示「儲存中…」，存好變成「已存到相簿」，失敗就說原因 */
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [mediaReady, setMediaReady] = useState(false);
  const [prepareFailed, setPrepareFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [uncovered, setUncovered] = useState(false);
  const [remaining, setRemaining] = useState(0);
  qaExpose({ saveFailed: setPrepareFailed, saveRemaining: setRemaining, savePhase: setPhase });
  const buzz = useRef<'success' | 'error' | null>(null);
  const alive = useRef(false);
  const key = JSON.stringify([urls,picture?.format,picture?.width]);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const save = async (auto = false) => {
    if (!isNative()) { void shareFiles(files); return; }
    const job: SaveJob = jobs.get(key) ?? { committed: 0 };
    jobs.set(key, job);
    if (job.committed === files.length) { setPhase('saved'); setUncovered(true); return; }
    setPhase('saving');
    // 超時只允許離開，原生寫入結果未明之前不可重送。
    const timer = window.setTimeout(() => setUncovered(true), 30000);
    try {
      job.running ??= writeFiles(files.slice(job.committed), !auto, () => { job.committed++; })
        .finally(() => { job.running = undefined; });
      const r = await job.running;
      // Even if the preview has closed, the native operation may have committed.
      if (r?.status === 'saved' && onSaved) void Promise.resolve().then(onSaved).catch(console.error);
      if (!alive.current) return;
      if (!r && !job.committed) { setPhase('idle'); void shareSheet(files); return; }
      if (r?.status !== 'saved') throw new Error(r?.error || '請再試一次');
      if (auto) buzz.current = 'success';
      setPhase('saved');
      if (review && !reviewCounted.has(key)) { reviewCounted.add(key); noteExportForReview(); }
    } catch (error) {
      if (!alive.current) return;
      if (auto) buzz.current = 'error';
      setPhase('idle');
      setRemaining(files.length - job.committed);
      const reason = error instanceof Error ? error.message : String(error);
      const message = /denied|權限|authoriz/i.test(reason)
        ? '請在設定中允許加入照片後重試。' : reason;
      alert(`已儲存 ${job.committed}/${files.length}。可從第 ${job.committed + 1} 個檔案重試。\n${message}`);
    } finally {
      clearTimeout(timer);
      if (alive.current) setUncovered(true);
    }
  };

  useEffect(() => {
    if (!urls.length) return;
    let live = true;
    const fail = () => {
      if (!live) return;
      live = false;
      setPrepareFailed(true);
      finishHeldBusy();
    };
    const timer = window.setTimeout(fail, 30000);
    prepareFiles(urls, 'abai').then(fs => finishPictures(fs,picture,pngSource)).then(fs => {
      if (!live) { void releasePictures(fs); return; }
      if (fs.length !== urls.length) { void releasePictures(fs); fail(); }
      else setFiles(fs);
    }, fail).finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); };
  }, [key, attempt]);

  useEffect(() => {
    if (!isNative() || !files.length) return;
    void save(true);
  }, [files]);

  useEffect(() => () => {
    const pending = jobs.get(key)?.running;
    void Promise.resolve(pending).catch(()=>{}).then(()=>releasePictures(files));
  }, [files,key]);
  const ready = files.length > 0;
  const videos = files.filter(f => f.type.startsWith('video')).length;
  const text = label ?? (
    files.length > 1
      ? (videos ? `儲存全部 ${files.length} 個` : `儲存全部 ${files.length} 張`)
      : (videos ? '儲存影片' : '儲存圖片')
  );

  const btnRef = useRef<HTMLButtonElement>(null);
  /* 成品頁一出現就先被一層跟匯出時一模一樣的轉圈蓋住（同一個 BusyLayer、同一個位置），
     等到成品頁上的圖片／影片都真的解好、畫出來了才掀開 —— 不然匯出的轉圈一收，
     看到的會是「圖還沒出來的全黑成品頁」（大圖、影片解得慢時特別明顯）。
     App 另外還要等存進相簿完成：「看到成品頁」和「照片真的存好＋震動」是同一個瞬間。 */
  useEffect(() => {
    setMediaReady(false);
    if (!urls.length) return;
    let alive = true;
    const root = btnRef.current?.closest('[data-export-screen]') as HTMLElement | null;
    const media = root ? Array.from(root.querySelectorAll<HTMLImageElement | HTMLVideoElement>('img, video')) : [];
    const ready = (el: HTMLImageElement | HTMLVideoElement) => new Promise<void>(res => {
      if (el instanceof HTMLVideoElement) {
        if (el.readyState >= 2 || el.error) return res();
        el.addEventListener('loadeddata', () => res(), { once: true });
        el.addEventListener('error', () => res(), { once: true });
        return;
      }
      if (el.complete && el.naturalWidth) { el.decode().then(() => res(), () => res()); return; }
      if (el.complete) return res();   // 壞圖：不卡住
      el.addEventListener('load', () => { el.decode().then(() => res(), () => res()); }, { once: true });
      el.addEventListener('error', () => res(), { once: true });
    });
    /* 保險：最多等 8 秒，不讓畫面一直蓋著 */
    const all = Promise.race([Promise.all(media.map(ready)), new Promise<void>(r => setTimeout(r, 8000))]);
    /* 解好之後再等兩格，確定成品頁那一格已經畫到螢幕上才掀開 */
    all.then(() => requestAnimationFrame(() => requestAnimationFrame(() => { if (alive) setMediaReady(true); })));
    return () => { alive = false; };
  }, [key]);
  const covering = urls.length > 0 && !prepareFailed && (!mediaReady || (isNative() && !uncovered));
  /* 「儲存中」那層掀開了：這次 render 已經畫上螢幕（useEffect 在畫面更新之後才跑），這一刻震動 —— 看到成品頁跟震動是同一瞬間 */
  useEffect(() => {
    if (covering) return;
    const k = buzz.current;
    if (!k) return;
    buzz.current = null;
    /* 「儲存中」那一層是跨工具共用的同一個元素，最後一個人放手後還會多留 1.2 秒（讓算完圖接著存相簿接得上）——
       存相簿已經結束、不會再有人接手了，所以叫它下一格就拿掉；等它真的從畫面上消失、畫出去之後才震 */
    finishHeldBusy();
    afterBusyGone(() => haptic(k));
  }, [covering, key]);
  return (
    <>
    {covering && coverLayer()}
    <button
      ref={btnRef}
      data-save-btn=""
      /* App 裡存好之後（按鈕顯示「已存到相簿」），再按一次不是再存一份，而是叫出 iOS 原生的分享面板 */
      onClick={(e) => { e.stopPropagation(); if (prepareFailed) { setPrepareFailed(false); setAttempt(n => n + 1); return; } if (!ready) return; if (isNative() && phase === 'saved') void shareSheet(files); else void save(); }}
      disabled={(!ready && !prepareFailed) || phase === 'saving'}
      className={className ?? `h-12 rounded-full bg-white text-black font-black tracking-widest uppercase text-sm shadow-lg shadow-white/10 transition-all ${ready ? 'active:scale-95' : 'opacity-40'}`}
    >
      {prepareFailed ? '檔案準備失敗，點此重試' : !ready ? (isNative() ? '儲存中…' : '準備中…') : phase === 'saving' ? '儲存中…'
        : phase === 'saved' ? '已存到相簿' : remaining ? `重試剩餘 ${remaining} 個` : text}
    </button>
    {remaining > 0 && phase === 'idle' && files.some(f=>f.type==='image/x-adobe-dng') &&
      <button className="h-12 rounded-full px-4 text-white bg-white/10" onClick={e=>{
        e.stopPropagation(); void shareSheet(files.slice(-remaining));
      }}>分享未存檔案</button>}
    </>
  );
};
