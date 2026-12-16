// 在 macOS 14+ 執行 node tests/quality/run.mjs。WebKit 使用獨立資料庫，不讀寫 App 或 Safari 的草稿。
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const here = fileURLToPath(new URL('.', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'abai-webkit-'));
try {
  const runner = join(dir, 'runner');
  execFileSync('swiftc', [join(here, 'WebKit.swift'), '-o', runner]);
  const html = join(dir, 'test.html');
  writeFileSync(html, `<!doctype html><meta charset="utf-8"><body><script>
    function report(v){window.webkit.messageHandlers.report.postMessage(JSON.stringify(v))}
    window.onerror=(m,s,l)=>report({m,s,l});
    window.onunhandledrejection=e=>report(String(e.reason));
  </script><script src="bundle.js"></script>`);
  for (const [entry, expected] of Object.entries({
    pages: { maxDelta:0, sizes:Array(3).fill([[1800,1800],[2400,2400]]), mismatch:0, seams:['100','000','000','000','111','100','010','111','001','001','001','010'], blocked:true, missingCell:true, missingSeam:true, blank:3, cancelled:true },
    carousel: { pages:3, cancel:true, resize:true, clamp:true },
    surface: { preserved:true, recovered:true, retried:true },
    range: { commits:[1,2,3,4], changes:[41,42], released:true },
    layer: { lateUpdates:0, staleReady:0, liveReady:1, listeners:0, hooks:false, firstGesture:true, reads:1 },
    layout: { zooms:3, closed:true, cancelled:12, shared:true, drawn:true, green:true },
    pixels: { space:'P3', total:48771072, largest:8386560, chunks:6, differences:0, holes:0 },
    drafts: { reuse:[true,0,0], repair:[true,1,true], initial:true, failedAsset:false, rollback:['A',30], failedMeta:false, atomic:['A',30],
      retry:'A', queued:'B', clearRace:'B', cancelled:false, crossTool:false, shared:true },
    exit: { saved:true, cancelled:true, keptAfterFailure:true, stayed:false, flag:true, exp:30 },
  })) {
    await build({
      entryPoints:[join(here, entry+'.ts')], bundle:true, platform:'browser', outfile:join(dir,'bundle.js'),
      loader:{'.jpg':'dataurl','.tsv':'text','.wasm':'empty'},
      define:{'import.meta.env':entry==='pages'?'{"DEV":true}':'{}','import.meta.env.DEV':entry==='pages'?'true':'false','process.env.NODE_ENV':'"production"'},
      logOverride:{'empty-import-meta':'silent'},
    });
    const result = JSON.parse(execFileSync(runner, [html], {encoding:'utf8', timeout:60000}));
    assert.deepEqual(result,expected);
    console.log(entry, result);
  }
} finally {
  rmSync(dir, { recursive:true, force:true });
}
