// 僅供專業測試。這些數字是 JavaScript 呼叫時間，不是 GPU 完成或螢幕呈現時間。
type Phase = '2D' | '讀回' | '上傳' | 'GL 繪圖';
type Sample = { count: number; ms: number };
type FrameWork = Partial<Record<Phase, Sample>>;

export function startFrameProbe() {
  let frame: FrameWork | null = null;
  const restore: (() => void)[] = [];
  const instruments = new Map<object, Set<string>>();
  const patch = (ctor: { prototype: object } | undefined, phase: Phase, methods: string[]) => {
    if (!ctor) return;
    for (const method of methods) {
      let proto = ctor.prototype;
      let desc = Object.getOwnPropertyDescriptor(proto, method);
      while (!desc) {
        proto = Object.getPrototypeOf(proto);
        if (!proto) break;
        desc = Object.getOwnPropertyDescriptor(proto, method);
      }
      if (!desc?.configurable || typeof desc.value !== 'function') continue;
      let patched = instruments.get(proto);
      if (!patched) instruments.set(proto, patched = new Set());
      if (patched.has(method)) continue;
      patched.add(method);
      const original = desc.value;
      Object.defineProperty(proto, method, { ...desc, value(this: unknown, ...args: unknown[]) {
        if (!frame) return original.apply(this, args);
        const sample = frame[phase] ??= { count: 0, ms: 0 };
        const start = performance.now();
        try { return original.apply(this, args); }
        finally { sample.ms += performance.now() - start; sample.count++; }
      } });
      const descriptor = desc;
      restore.push(() => Object.defineProperty(proto, method, descriptor));
    }
  };
  try {
    const { CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D, WebGLRenderingContext, WebGL2RenderingContext } = globalThis;
    for (const ctor of [CanvasRenderingContext2D, OffscreenCanvasRenderingContext2D]) {
      patch(ctor, '2D', ['drawImage', 'clearRect', 'fillRect', 'fill', 'stroke', 'putImageData']);
      patch(ctor, '讀回', ['getImageData']);
    }
    for (const ctor of [WebGLRenderingContext, WebGL2RenderingContext]) {
      patch(ctor, '上傳', ['texImage2D', 'texSubImage2D', 'texImage3D', 'texSubImage3D', 'bufferData']);
      patch(ctor, 'GL 繪圖', ['drawArrays', 'drawElements', 'blitFramebuffer']);
      patch(ctor, '讀回', ['readPixels', 'getBufferSubData']);
    }
  } catch (error) {
    for (const close of restore.reverse()) close();
    throw error;
  }
  return {
    begin() { frame = {}; },
    end(): FrameWork { const result = frame ?? {}; frame = null; return result; },
    close() { frame = null; for (const close of restore.reverse()) close(); restore.length = 0; },
  };
}

export function summarizeFrameWork(frames: FrameWork[]): string {
  const phases: Phase[] = ['2D', '讀回', '上傳', 'GL 繪圖'];
  return phases.flatMap(phase => {
    const active = frames.flatMap(frame => frame[phase] ? [frame[phase]] : []);
    if (!active.length) return [];
    const sorted = active.map(sample => sample.ms).sort((a, b) => a - b);
    const calls = active.reduce((n, sample) => n + sample.count, 0);
    return [`${phase} ${calls} 次／${active.length} 格，呼叫 p90 ${sorted[Math.floor(sorted.length * .9)].toFixed(1)}ms`];
  }).join('；') || '未觀察到 Canvas／WebGL 呼叫';
}
