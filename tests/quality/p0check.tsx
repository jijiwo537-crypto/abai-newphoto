import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { SaveButton } from '../../components/SaveButton';
import { renderBeautyOn } from '../../components/BeautyStudio';
import { writePhotoBatch, type saveToPhotos } from '../../utils/nativePhotos';
import { nativeImageSize } from '../../utils/nativeImage';
import { collectRecording, videoReachesEnd } from '../../utils/videoCompletion';
import { requireFullSize } from '../../utils/fullResExport';

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}
async function rejects(task: Promise<unknown>) {
  try { await task; return false; } catch { return true; }
}

// 真實 WebKit、原生暫存與檔案回讀。最後一個 Photos 寫入以測試替身取代，不動使用者相簿。
export async function verifyExports(log: (line: string) => void, makeVideo: () => Promise<Blob | null>) {
  const host = document.createElement('div');
  host.setAttribute('data-export-screen', '');
  document.body.appendChild(host);
  const root = createRoot(host);
  const urls: string[] = [];
  const picture = (width: number, height = 240) => {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#36975e'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#f72820'; ctx.fillRect(width - 12, height - 12, 12, 12);
    return new Promise<string>(resolve => c.toBlob(blob => {
      c.width = c.height = 0;
      const url = URL.createObjectURL(blob!);
      urls.push(url); resolve(url);
    }, 'image/png'));
  };
  const button = async (label: string, timeout = 10000) => {
    const start = performance.now();
    let text = '';
    while (performance.now() - start < timeout) {
      const b = host.querySelector<HTMLButtonElement>('[data-save-btn]');
      text = b?.textContent || '';
      if (b && !b.disabled && text.includes(label)) return b;
      await wait(40);
    }
    throw new Error(`等不到 ${label}，目前 ${text}`);
  };
  const writes: number[] = [], attempts: number[] = [];
  let failSecond = true;
  const writeFiles: typeof saveToPhotos = (files, buzz, confirmed) =>
    writePhotoBatch(files, async ({path}) => {
      const size = await nativeImageSize(path);
      check(size?.width, '無法讀取原生暫存');
      attempts.push(size.width);
      if (size.width === 322 && failSecond) { failSecond = false; throw new Error('QA 第二頁失敗'); }
      writes.push(size.width);
      return {saved: true, mode: 'qa'};
    }, !!buzz, confirmed);
  const show = (...images: string[]) => flushSync(() => root.render(<SaveButton urls={images} writeFiles={writeFiles} />));
  const originalFetch = window.fetch, originalWorker = window.Worker;
  const globals = window as Window & {__testMaxPixels?: number};
  const priorLimit = globals.__testMaxPixels;
  try {
    const [a,b,c,d,e] = await Promise.all([320,322,324,326,328].map(w => picture(w)));
    let failRead = true;
    window.fetch = (input, init) => {
      if (input === d && failRead) { failRead = false; return Promise.reject(Error('QA 讀取失敗')); }
      return originalFetch.call(window, input, init);
    };
    show(d);
    (await button('準備失敗')).click();
    await button('已存到相簿');
    check(writes.join() === '326', '讀取重試錯誤');
    log('R01 PASS preparation rejected → enabled retry → 326');
    show(a,b,c);
    (await button('重試剩餘 2')).click();
    await button('已存到相簿');
    check(writes.join() === '326,320,322,324', '重複或錯序 ' + writes);
    log('R02 PASS attempts=' + attempts + ' committed=' + writes);
    show(e);
    await button('已存到相簿');
    show(a,b,c);
    await button('已存到相簿');
    check(writes.join() === '326,320,322,324,328', '切換成品錯誤 ' + writes);
    log('R06 PASS A → B → A committed=' + writes);
    window.fetch = originalFetch;

    globals.__testMaxPixels = 19200;
    let workerFailures = 0;
    window.Worker = class {
      onerror?: (error: Error) => void;
      postMessage(m: {type: string}) {
        if (m.type === 'start') {
          workerFailures++;
          queueMicrotask(() => this.onerror?.(Error('QA encoder failure')));
        }
      }
      terminate() {}
    } as unknown as typeof Worker;
    check(await rejects(renderBeautyOn(a, [], 0, 320)), '重算失敗卻回傳工作圖');
    check(workerFailures === 2, '未執行兩次原尺寸嘗試 ' + workerFailures);
    window.Worker = originalWorker;
    log('R05 PASS beauty encoder failure twice, no empty canvas result');
    const full = requireFullSize(await renderBeautyOn(a, [], 0, 320));
    urls.push(full);
    const im = new Image(); im.src = full; await im.decode();
    check(im.naturalWidth === 320 && im.naturalHeight === 240, '重試尺寸不符');
    log('R03 PASS working=160x120 retry decoded=320x240');

    const fake = {} as MediaRecorder;
    const finish = collectRecording(fake, 'video/mp4');
    fake.ondataavailable?.call(fake, {data: new Blob(['partial'])} as BlobEvent);
    check(await rejects(finish(30)), '停止逾時卻回傳片段');
    check(!await videoReachesEnd(new Blob(), 2), '接受空檔');
    const movie = await makeVideo();
    check(movie, '無法建立測試影片');
    check(!await videoReachesEnd(movie, 4), '接受截短影片');
    check(await videoReachesEnd(movie, 2), '正常影片尾端解碼失敗');
    log('R04 PASS timeout + empty + 2s/4s rejected, 2s/2s decoded ' + movie.size);

    globals.__testMaxPixels = priorLimit;
    const large = await picture(4032, 3024);
    const started = performance.now();
    const output = requireFullSize(await renderBeautyOn(large, [], 0, 4032));
    urls.push(output);
    const decoded = new Image(); decoded.src = output; await decoded.decode();
    check(decoded.naturalWidth === 4032 && decoded.naturalHeight === 3024, '大圖尺寸不符');
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.drawImage(decoded, 4026, 3018, 1, 1, 0, 0, 1, 1);
    const rgba = probe.getImageData(0, 0, 1, 1).data;
    check(rgba[0] > 180 && rgba[1] < 100 && rgba[3] === 255, '大圖右下角色塊不符 ' + rgba);
    decoded.removeAttribute('src');
    log(`R03 large PASS decoded=4032x3024 edge=${rgba} ms=${Math.round(performance.now()-started)}`);

    const late = await picture(330);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    window.fetch = async (input, init) => {
      if (input === late) await gate;
      return originalFetch.call(window, input, init);
    };
    const start = performance.now();
    show(late);
    const retry = await button('準備失敗', 38000);
    const elapsed = Math.round(performance.now() - start);
    window.fetch = originalFetch;
    retry.click();
    await button('已存到相簿');
    release();
    await wait(500);
    check(elapsed >= 29500 && writes.join() === '326,320,322,324,328,330', '逾時後重複寫入 ' + writes);
    log(`R01 timeout PASS retryMs=${elapsed} late response ignored writes=${writes}`);
  } finally {
    window.Worker = originalWorker;
    window.fetch = originalFetch;
    globals.__testMaxPixels = priorLimit;
    root.unmount();
    host.remove();
    urls.forEach(u => URL.revokeObjectURL(u));
  }
}
