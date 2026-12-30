import { readCube } from './cubeReader';
self.onmessage = async ({ data }: MessageEvent<{ from: Blob | string }>) => {
  try { const lut = await readCube(data.from); (self as any).postMessage(lut, [lut.data.buffer]); }
  catch (e) { (self as any).postMessage({ error: e instanceof Error ? e.message : '無法讀取濾鏡檔' }); }
};
