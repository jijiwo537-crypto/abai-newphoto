import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

// 測試實際匯出的函式和依賴，不再從元件文字切出片段執行。
export async function loadUtility(file) {
  const entry = fileURLToPath(new URL('../../utils/' + file + '.ts', import.meta.url));
  const result = await build({
    entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'node',
    loader: { '.jpg': 'dataurl' }, define: { 'import.meta.env.DEV': 'false' },
  });
  return import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64'));
}
