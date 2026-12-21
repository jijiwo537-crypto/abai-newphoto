import path from 'path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import crypto from 'crypto';
import { localizeUI } from './scripts/localize-ui';

/* 仿色保護膚色（找臉）用的 MediaPipe 執行檔（wasm）：放在自己網站的 mediapipe/ 底下，不連外部 CDN。
   開發時直接從 node_modules 送出去；建置時複製進輸出資料夾。 */
const mediapipeWasm = () => {
  const dir = path.resolve(__dirname, 'node_modules/@mediapipe/tasks-vision/wasm');
  return {
    name: 'mediapipe-wasm',
    configureServer(server: any) {
      server.middlewares.use('/mediapipe', (req: any, res: any, next: any) => {
        const f = path.join(dir, path.basename((req.url || '').split('?')[0]));
        if (!fs.existsSync(f)) return next();
        res.setHeader('Content-Type', f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript');
        fs.createReadStream(f).pipe(res);
      });
    },
    writeBundle(opts: any) {
      const out = path.join(opts.dir || path.resolve(__dirname, 'dist'), 'mediapipe');
      fs.mkdirSync(out, { recursive: true });
      // 最低系統是 iOS 16.4，一定支援 SIMD：不帶「沒有 SIMD」那一份（少約 9.6 MB）
      for (const f of fs.readdirSync(dir)) if (!f.includes('nosimd')) fs.copyFileSync(path.join(dir, f), path.join(out, f));
    },
  };
};


/* 專業測試的「聰明略過」：建置時替每個工具算一個指紋 ——
   那個工具的元件，加上它一路 import 到的每一支自己寫的程式（遞迴），再加上全體共用的部分
   （App 外殼、測試程式本身、套件版本鎖定檔、全部原生 Swift 程式碼）。
   任何一個字有改，指紋就不同；指紋沒變而且上次乾淨通過的項目，專業測試才會略過（見 utils/nativeQA.ts）。 */
const qaFingerprints = () => {
  const root = __dirname;
  const ENTRIES = ['components/ImageEditor.tsx', 'components/CollageTool.tsx', 'components/GridLayoutTool.tsx', 'components/BeautyStudio.tsx', 'components/ColorMatchStudio.tsx',
    'components/ArtStudio.tsx', 'components/DotArtStudio.tsx', 'components/CameraInterface.tsx'];
  /* 原生程式分組（12/6）：每個測試項目只看跟它有關的那幾組，改相機不會讓拼圖重跑。QAPlugin（測試本身）不算：改測試方法時加 QA_RULES_VERSION。
     沒列到的 Swift 檔都算 core（照片引擎、外掛註冊、穩定性…），幾乎所有項目都看 core */
  const NATIVE_GROUPS: Record<string, RegExp> = {
    qa: /^QAPlugin\.swift$/,
    camera: /^(NativeCameraPlugin|ABAICameraFx|ABAIDateStamp)\.swift$/,
    video: /^(VideoWriterPlugin|ABAIVideoCompositor)\.swift$/,
    layer: /^NativeCollageLayerPlugin\.swift$/,
    jsc: /^(ABAICollage\w*|ABAICanvas\w*|ABAIGLHost|ABAICore|ABAIFont\w*|ABAIPattern|ABAISVGPath|ABAILayoutTemplates|ABAIMaskSelection|ABAIColorPicker)\.swift$/,
  };
  const GLOBAL = ['App.tsx', 'index.tsx', 'components/HomePage.tsx', 'utils/nativeBridge.ts', 'package-lock.json', 'index.html', 'styles.css'];
  const fileHash = (f: string) => { try { return crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex'); } catch { return 'missing'; } };
  const walk = (d: string, out: string[]) => { if (!fs.existsSync(d)) return out; for (const n of fs.readdirSync(d)) { const f = path.join(d, n); const st = fs.statSync(f); if (st.isDirectory()) walk(f, out); else if (/\.(swift|m|h|metal|plist)$/.test(n)) out.push(f); } return out; };
  return {
    name: 'qa-fingerprints',
    apply: 'build' as const,
    generateBundle(this: any) {
      const local = (id: string) => { const f = id.split('?')[0]; return f.startsWith(root) && !f.includes('node_modules') && fs.existsSync(f) ? f : null; };
      const closure = (start: string) => {
        const seen = new Set<string>(), stack = [start];
        while (stack.length) {
          const id = stack.pop()!; if (seen.has(id)) continue; seen.add(id);
          const info = this.getModuleInfo(id); if (!info) continue;
          for (const x of [...info.importedIds, ...info.dynamicallyImportedIds]) if (local(x) && !seen.has(x)) stack.push(x);
        }
        return [...seen].map(local).filter(Boolean).sort() as string[];
      };
      const h = crypto.createHash('sha1');
      for (const g of GLOBAL) h.update(g + fileHash(path.join(root, g)));
      /* 測試程式本身（nativeQA.ts）不整份算進來：只是加量測、改回報文字，不該讓 35 項全部重跑。
         改到「測試怎麼做、怎麼判定」時，把 nativeQA.ts 裡的 QA_RULES_VERSION 加一，全部項目就會重跑 */
      const rules = (fs.readFileSync(path.join(root, 'utils/nativeQA.ts'), 'utf8').match(/QA_RULES_VERSION\s*=\s*(\d+)/) || [])[1] || 'none';
      h.update('qa-rules' + rules);
      /* 原生程式不再整包算進共用指紋：分組另外算（見 NATIVE_GROUPS），每個項目只看它用到的組 */
      const groups: Record<string, ReturnType<typeof crypto.createHash>> = {};
      for (const f of walk(path.join(root, 'ios'), []).sort()) {
        const name = path.basename(f);
        const g = Object.keys(NATIVE_GROUPS).find(k => NATIVE_GROUPS[k].test(name)) ?? 'core';
        if (g === 'qa') continue;
        (groups[g] ??= crypto.createHash('sha1')).update(path.relative(root, f) + fileHash(f));
      }
      const native: Record<string, string> = {};
      for (const [k, v] of Object.entries(groups)) native[k] = v.digest('hex').slice(0, 16);
      const tools: Record<string, string> = {};
      for (const e of ENTRIES) {
        const abs = path.join(root, e);
        if (!this.getModuleInfo(abs)) continue;   // 這一頁沒用到這個工具
        const t = crypto.createHash('sha1');
        for (const f of closure(abs)) t.update(path.relative(root, f) + fileHash(f));
        tools[e] = t.digest('hex').slice(0, 16);
      }
      this.emitFile({ type: 'asset', fileName: 'qa-fingerprints.json', source: JSON.stringify({ global: h.digest('hex').slice(0, 16), tools, native }) });
    },
  };
};

export default defineConfig(() => {
    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
      },
      // 用相對路徑輸出，網站放在網域根目錄或 GitHub Pages 的 /<repo>/ 子路徑都能正常載入
      base: './',
      // 第二個頁面 order.html：調整圖案／圖形排列順序用的小工具（給主人排好再把順序貼回來）
      build: {
        rollupOptions: {
          input: {
            main: path.resolve(__dirname, 'index.html'),
            order: path.resolve(__dirname, 'order.html'),
            // 第三個頁面 animation-tuner.html：調整每個動畫的預設參數（預覽就是真正的創意拼圖）
            animationTuner: path.resolve(__dirname, 'animation-tuner.html'),
            // 原生拼圖畫面的畫圖引擎頁（只畫拼圖、沒有介面；原生用 WKWebView 開它，見 utils/collageRendererPage.ts）
            collageRenderer: path.resolve(__dirname, 'collage-renderer.html'),
          },
        },
      },
      plugins: [localizeUI(), react(), mediapipeWasm(), qaFingerprints()],
      /* libraw-wasm 自己會開一個 module worker（new Worker(new URL('./worker.js', import.meta.url))）。
         Vite 的依賴預先打包會把那支 worker 的路徑弄丟，開發伺服器會一直
         「找不到 worker.js」然後整頁重載。排除掉就照原樣載入，
         正式建置本來就會正確切成獨立 chunk，不受影響。 */
      optimizeDeps: {
        exclude: ['libraw-wasm'],
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
