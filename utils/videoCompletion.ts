// 只有錄影器確認停止後，最後一個片段和容器資訊才算交付完成。
export function collectRecording(rec: MediaRecorder, mime: string) {
  const chunks: Blob[] = [];
  let failed = false;
  const stopped = new Promise<void>(resolve => {
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onerror = () => { failed = true; resolve(); };
    rec.onstop = () => resolve();
  });
  return async (timeout = 8000) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([stopped, new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('影片錄製未完成，請重試')), timeout);
      })]);
      if (failed || !chunks.length) throw new Error('影片錄製失敗，請重試');
      return new Blob(chunks, { type: mime });
    } finally {
      clearTimeout(timer);
      rec.ondataavailable = rec.onerror = rec.onstop = null;
      chunks.length = 0;
    }
  };
}

// 僅供交付前驗證。容器能讀取尺寸，仍不能保證尾端有可解碼的畫面。
export function videoReachesEnd(blob: Blob, seconds: number): Promise<boolean> {
  if (!blob.size || !Number.isFinite(seconds) || seconds <= 0) return Promise.resolve(false);
  return new Promise(resolve => {
    const v = document.createElement('video');
    const url = URL.createObjectURL(blob);
    const tolerance = Math.min(0.15, seconds * 0.1);
    const target = seconds - Math.min(0.05, tolerance / 2);
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      v.onerror = v.onloadedmetadata = v.onseeked = null;
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 8000);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = () => finish(false);
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration) && v.duration < seconds - tolerance) return finish(false);
      v.onseeked = () => finish(v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0 &&
        v.currentTime >= seconds - tolerance);
      try { v.currentTime = Number.isFinite(v.duration) ? Math.min(target, v.duration - 0.001) : target; }
      catch { finish(false); }
    };
    v.src = url;
  });
}
export class IncompleteVideoError extends Error {}
