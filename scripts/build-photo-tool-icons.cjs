/* 跨頁拼圖照片工具列的四個圖示：utils/photoToolIcons.json → 原生素材（CrosspageDock-photo-*） */
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const icons = Object.fromEntries(Object.entries(require('../utils/photoToolIcons.json')).map(([id, body]) => ['CrosspageDock-' + id, { body, size: 24, line: 1.85 }]));
/* 動畫頁「循環間隔」那排：跟網頁版同一份圖形（播放、暫停、從頭播） */
Object.assign(icons, {
  'CrosspageMotion-play': { size: 15, line: 0, fill: true, body: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>' },
  'CrosspageMotion-pause': { size: 15, line: 0, fill: true, body: '<rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/>' },
  'CrosspageMotion-replay': { size: 15, line: 1.7, body: '<path transform="translate(.36 1.3)" d="M8.25 6.75H4.2V2.7 M4.45 6.55A8 8 0 1 1 4 14"/>' },
});
const root = path.join(__dirname, '../ios/App/App/Assets.xcassets');
(async () => {
  const b = await chromium.launch(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {});
  for (const [name, { body, size, line, fill }] of Object.entries(icons)) {
    const dir = path.join(root, name + '.imageset'); fs.mkdirSync(dir, { recursive: true });
    for (const k of [1, 2, 3]) {
      const p = await b.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: k });
      await p.setContent(`<body style="margin:0;color:#fff"><svg style="display:block" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`);
      await p.screenshot({ path: path.join(dir, `icon-${k}x.png`), omitBackground: true }); await p.close();
    }
    fs.copyFileSync(path.join(root, 'CrosspageDock-background.imageset/Contents.json'), path.join(dir, 'Contents.json'));
  }
  await b.close();
})();
