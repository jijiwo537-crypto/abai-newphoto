// 一格只保留一個候選解析度。網址可能在一輪縮放中來回，必須按工作身分判斷。
export class LayoutPhotoJobs {
  private candidate?: { url: string; controller: AbortController };
  private bake?: { key: string };

  changeSource(visible: string, url: string, prepare: (signal: AbortSignal) => Promise<void>) {
    if (this.candidate?.url === url) return;
    this.cancelSource();
    if (visible === url) return;
    const job = { url, controller: new AbortController() };
    this.candidate = job;
    return prepare(job.controller.signal).finally(() => {
      if (this.candidate === job) this.candidate = undefined;
    });
  }

  private cancelSource() {
    this.candidate?.controller.abort();
    this.candidate = undefined;
  }

  // 每次繪製都要核對，包含復原到已快取的成品、又開始拖同一個值。
  select(key: string, live: boolean) {
    if (live || this.bake?.key !== key) this.bake = undefined;
  }

  async afterIdle(key: string, idle: () => Promise<void>, apply: () => void) {
    if (this.bake?.key === key) return;
    const job = { key };
    this.bake = job;
    try {
      await idle();
      if (this.bake === job) apply();
    } finally {
      if (this.bake === job) this.bake = undefined;
    }
  }

  dispose() {
    this.cancelSource();
    this.bake = undefined;
  }
}

export async function prepareLayoutPhoto(image: HTMLImageElement, signal: AbortSignal,
    ready: () => Promise<boolean>, swap: () => void) {
  try { await image.decode(); } catch { return; }
  if (signal.aborted || !image.naturalWidth || !image.naturalHeight) return;
  if (await ready() && !signal.aborted) swap();
}
