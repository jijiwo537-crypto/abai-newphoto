// 創意拼圖的畫面程式已從 CollageTool.tsx 拆到 utils/collage*.ts（網頁與原生共用）。
// 檢查原始碼的測試一律讀這份合併內容，拆檔後斷言仍指向同一段程式。
import {readFileSync,readdirSync} from 'node:fs';
const root=new URL('../',import.meta.url);
export const creativeSource=()=>[ 'components/CollageTool.tsx',...readdirSync(new URL('utils/',root)).filter(f=>/^collage.*\.ts$/.test(f)).sort().map(f=>'utils/'+f)].map(p=>readFileSync(new URL(p,root),'utf8')).join('\n');
