import fs from 'node:fs';
import path from 'node:path';
import * as OpenCC from 'opencc-js';
const simplify = OpenCC.Converter({ from: 'tw', to: 'cn' });
// 保留人工校對過的簡中用語。自動轉換只套用到未指定的句子。
const overrides = {
  '修圖':'修图',
  '儲存':'保存',
  '儲存中':'保存中',
  '復原':'撤销',
  '重做':'重做',
  '遮色片':'蒙版',
  '佈局':'布局',
  '帳號':'账号',
  '影片':'视频',
  '透明度':'不透明度',
  '我的':'我的',
  '美顏':'美颜',
  '仿色':'色彩匹配',
  '正在儲存草稿':'正在保存草稿',
  '是否儲存為草稿':'是否保存为草稿',
  '歷史紀錄':'历史记录',
  '匯入照片':'导入照片',
  '匯入圖片':'导入图片',
  '匯入影片':'导入视频',
  '儲存圖片':'保存图片',
  '儲存影片':'保存视频',
  '登入':'登录',
  '立即登入':'立即登录',
  '輸入文字':'输入文字',
  '加入':'添加',
  '請在設定中允許 ABAI 取用這張照片，再重新選取。': '请在设置中允许 ABAI 访问这张照片，再重新选择。',
  '請檢查網路，在照片中下載原圖後再選一次。': '请检查网络，在照片中下载原图后再选一次。',
  '無法讀取照片，請在照片中確認原圖可開啟後重試。': '无法读取照片，请在照片中确认原图可打开后重试。',
  '收合': '收起',
  '相簿': '相册',
  '細調曝光、白平衡與明暗': '微调曝光、白平衡与明暗',
  '暫時無法儲存，請再試一次。': '暂时无法保存，请重试。',
  '新增濾鏡': '添加滤镜',
  '自訂{0}': '自定义{0}',
  '目前方案': '当前方案',
  '應用程式詳情': '应用详情',
  '組建版本': '构建版本',
  '在「專案」開啟已儲存的草稿。草稿保存在這台裝置，不會跨裝置同步。': '在「项目」打开已保存的草稿。草稿保存在这台设备，不会跨设备同步。',
  '刪除專案會影響已匯出的照片嗎？': '删除项目会影响已导出的照片吗？',
  '不會。刪除的是可續編的草稿，不會刪除相簿裡的成品。': '不会。删除的是可继续编辑的草稿，不会删除相册里的成品。',
  '所有': '全部',
  '專案分類': '项目分类',
  '還沒有已儲存的專案': '还没有已保存的项目',
  '還沒有專案': '还没有项目',
  '新增專案': '新建项目',
  '無法在這台裝置儲存收藏': '无法在这台设备保存收藏',
  '無法在這台裝置儲存預覽': '无法在这台设备保存预览',
  '有 {0} 張無法處理，已略過，其餘 {1} 張照常開啟：': '有 {0} 张无法处理，已略过，其余 {1} 张照常打开：',
  '無法讀取相簿。': '无法读取相册。',
};
const rows=fs.readFileSync('locales/copy.tsv','utf8').trimEnd().split('\n').slice(1).map(l=>l.split('\t').map(s=>s.replaceAll('\\n','\n')));
const catalog = Object.create(null);
const jaMeanings = Object.create(null);
for (const row of rows) {
  const [zh, en, ja, ko, meaning] = row;
  if (row.length !== 5 || row.some(cell => !cell.trim())) throw Error('翻譯欄位不完整 ' + zh);
  if (Object.hasOwn(catalog, zh)) throw Error('翻譯重複 ' + zh);
  jaMeanings[zh] = meaning;
  const hans = Object.hasOwn(overrides, zh) ? overrides[zh] : simplify(zh)
    .replaceAll('储存','保存').replaceAll('汇入','导入').replaceAll('影片','视频')
    .replaceAll('遮色片','蒙版').replaceAll('登入','登录').replaceAll('设定','设置')
    .replaceAll('联络','联系').replaceAll('视窗','窗口');
  catalog[zh] = { 'zh-Hans': hans, ja, ko, en };
}
const files={'utils/translations.json':JSON.stringify(catalog,null,2)+'\n'};
for(const [lang,label] of [['zh-Hans','簡體中文'],['ja','日文'],['ko','韓文'],['en','英文']]){
 const cell=s=>s.replaceAll('|','\\|').replaceAll('\n','<br>');
 const intro=lang==='ja' ? '\n日文採用適合手機按鈕的短名稱；中文回譯說明使用者在該功能中讀到的意思，而不是逐字翻譯。未改變語意的項目，回譯可以與原中文相同。WB＝白平衡、HEX＝十六進位色碼、RGB＝紅綠藍色彩通道。\n\n用語參考：[Apple 日本照片編輯指南](https://support.apple.com/ja-jp/guide/iphone/iphb08064d57/ios)、[Apple 切り取り指南](https://support.apple.com/ja-jp/guide/iphone/iph0f3ebb1dd/ios)、[Adobe 日本動畫編輯指南](https://helpx.adobe.com/jp/photoshop/desktop/add-video-and-animation/create-animation-frames/edit-animation-frames.html)。短標籤由 ABAI 按功能語境命名，並非照抄其他產品。\n' : '';
 files[`public/translations/${lang}.md`]=`# ABAI ${label}對照表\n\n介面字串；作品文字、符號與字體名稱不翻譯。\n${intro}\n| ${lang==='ja'?'原本繁體中文':'繁體中文'} | ${label}${lang==='ja'?' | 日文的中文意思':''} |\n|---|---|${lang==='ja'?'---|':''}\n`+Object.entries(catalog).map(([zh,v])=>`| ${cell(zh)} | ${cell(v[lang])}${lang==='ja'?' | '+cell(jaMeanings[zh]):''} |`).join('\n')+'\n';
}
// 驗證時只讀檔，不將新對照表直接覆蓋到工作樹。
if (process.argv.includes('--check')) {
  const stale = Object.entries(files).filter(([file, text]) =>
    !fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text
  ).map(([file]) => file);
  if (stale.length) {
    console.error('請用 scripts/build-translations.mjs 重新產生並核對 ' + stale.join('、'));
    process.exitCode = 1;
  }
} else {
  printPatch(files);
}

function printPatch(files) {
  console.log('*** Begin Patch');
  for(const [file,text] of Object.entries(files)){
   if(fs.existsSync(file)){
     console.log('*** Update File: '+path.resolve(file)+'\n@@');
     console.log(fs.readFileSync(file,'utf8').trimEnd().split('\n').map(l=>'-'+l).join('\n'));
   } else console.log('*** Add File: '+path.resolve(file));
   console.log(text.trimEnd().split('\n').map(l=>'+'+l).join('\n'));
  }
  console.log('*** End Patch');
}
