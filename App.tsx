import { recoveryMessage } from './utils/shellRecovery';
import { DEFAULT_PARAMS, resetPageScroll } from './utils/editorLogic';
import type { ProjectCopyCommitted } from './utils/projectCapacity';
import { HOME_TEMPLATES, type HomeTemplate, type CollageTemplate, type MultiPageTemplate, type EditTemplate } from './utils/homeTemplates';
import { createPortal } from 'react-dom';
import { useSyncExternalStore } from "react";
import { isMediaPickerOpen, watchMediaPicker } from "./utils/pickerVisibility";

import { slideBack, slideUp } from './utils/pageTransition';
import React, { useState, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { HomePage } from './components/HomePage';
import { warmCameraLuts } from './utils/cameraLuts';
import { warmFontSamples } from './utils/fonts';
import {warmLowfiLut} from './utils/lowfiLut';
import { enableLayoutPhotoTonePreview, releaseDetachedPhotoFx, warmEditorLuts } from './utils/photoFx';

type AppView = 'home' | 'camera' | 'editor' | 'collage' | 'layout' | 'beauty' | 'match' | 'art' | 'dotart';

const LUT_LIST = [
  { id: 'none', name: '原始', url: '' },
  { id: 'f1', name: 'F1', url: './luts/f1.webp?v=2' },
  { id: 'f2', name: 'F2', url: './luts/f2.webp?v=2' },
  { id: 'f3', name: 'F3', url: './luts/f3.webp?v=2' },
  { id: 'f4', name: 'F4', url: './luts/f4.webp?v=2' },
  { id: 'f5', name: 'F5', url: './luts/f5.webp?v=2' },
  { id: 'f6', name: 'F6', url: './luts/f6.webp?v=2' },
  { id: 'f7', name: 'F7', url: './luts/f7.webp?v=2' },
  { id: 'f8', name: 'F8', url: './luts/f8.webp?v=2' },
  { id: 'f9', name: 'F9', url: './luts/f9.webp?v=2' },
  { id: 'f10', name: 'F10', url: './luts/f10.webp?v=2' },
  { id: 'f11', name: 'F11', url: './luts/f11.webp?v=2' },
  { id: 'f12', name: 'F12', url: './luts/f12.webp?v=2' },
  { id: 'f13', name: 'F13', url: './luts/f13.webp?v=2' },
  { id: 'f14', name: 'F14', url: './luts/f14.webp?v=2' },
  { id: 'f15', name: 'F15', url: './luts/f15.webp?v=2' },
  { id: 'f16', name: 'F16', url: './luts/f16.webp?v=2' },
  { id: 'f17', name: 'F17', url: './luts/f17.webp?v=2' },
  /* F18 已刪除：內部編號與檔案不動（舊作品才不會套錯），只有名字往前一號 */
  { id: 'f19', name: 'F18', url: './luts/f19.webp?v=2' },
  { id: 'f20', name: 'F19', url: './luts/f20.webp?v=2' },
  { id: 'f21', name: 'F20', url: './luts/f21.webp?v=3' },
  { id: 'f22', name: 'F21', url: './luts/f22.webp?v=2' },
  { id: 'f23', name: 'F22', url: './luts/f23.webp?v=2' },
  { id: 'f24', name: 'F23', url: './luts/f24.png?v=2' },
  { id: 'f25', name: 'F24', url: './luts/f25.png?v=2' },
];

// 支援 RAW、HEIC，其他格式交給 ImageMagick 處理
/* 收哪些檔案統一由 utils/fileTypes 決定（不要在各檔案各寫一串，內容容易不一致）*/
const RAW_ACCEPT = SHARED_RAW_ACCEPT;

import { processImageFile as processImageFileRaw, normalizeImageFiles } from './utils/imageLoader';
/* 讀照片（同 processImageFile），順便在導入量測裡標出開始／結束的時間（見 utils/importHero 的 perfStart） */
const processImageFile: typeof processImageFileRaw = async (...a) => { perfMark('decode0'); try { return await processImageFileRaw(...a); } finally { perfMark('decode1'); } };
import { RAW_ACCEPT as SHARED_RAW_ACCEPT, MEDIA_ACCEPT, isRawFile } from './utils/fileTypes';
/** 跨頁拼圖一次最多導入幾張（相簿下方寫「選 1～20 張照片」） */
const LAYOUT_IMPORT_MAX = 20;
import { nativePathOf } from './utils/nativeBridge';
import { startStability } from './utils/stability';
import { resumeShots } from './utils/cameraShots';
import { BATCH_MAX, BATCH_RAW_MAX, BATCH_RAW_NOTE, batchCap } from './utils/batchLimit';
import { rawDevelopPreview, type RawLook } from './utils/nativeCamera';
import { upgradeImportHero, cancelImportHero, perfMark } from './utils/importHero';
import { setRawImportHint, setVideoImportHint } from './utils/importHint';
import { resumePreviewAudio, suspendPreviewAudio } from './utils/videoSource';
import { MotionTuner, motionTunerEnabled } from './components/MotionTuner';
import { applyCssMotion } from './utils/motionTimings';

/* 調整過的「返回滑走」時長寫進 CSS 變數 */
applyCssMotion();
import {
  draftTime as collageDraftTime,
  clearDraft as clearCollageDraft,
  listLayoutProjects, restoreLayoutProject, deleteLayoutProject, duplicateLayoutProject, loadLayoutProjectThumbnail,
} from './utils/collageDraft';
import {
  draftTime as toolDraftTime,
  draftTool,
  loadDraft as loadToolDraft, forgetMissingProject,
  clearDraft as clearToolDraft,
  listEditableProjects, removeEditableProject, duplicateEditableProject, loadEditableProjectThumbnail, type EditableProject, type ProjectStatus,
  type ToolKind,
} from './utils/toolDraft';
import type { ExitChoice, RequestExit } from './types';
import { watchAppUpdates } from './utils/appUpdate';
import { trimMemory, watchMemoryPressure } from './utils/memoryPressure';
import { isNative } from './utils/native';
import { nativeDialog, closeNativeDialog } from './utils/nativeGlass';
import { ImportSpinner } from './components/BusySpinner';
import { MOBILE_MAX_PIXELS } from './utils/exportLimits';

// 點擊與閒置預載共用瀏覽器的模組快取。預載失敗時仍允許點擊重試。
function tool<T extends React.ComponentType<any>>(load: () => Promise<{ default: T }>) {
  let ready: T | undefined;
  const Lazy = React.lazy(load);
  const Tool = (props: React.ComponentProps<T>) => {
    // 預載完成只能影響下一次進入，避免重畫時重建正在編輯的工具。
    const [Component] = React.useState(() => ready ?? Lazy);
    return React.createElement(Component, props);
  };
  return Object.assign(Tool, {
    warm: async () => {
      if (ready) return;
      try { ready = (await load()).default; }
      catch { /* 點擊時讓 React.lazy 再嘗試載入 */ }
    },
  });
}
const ImageEditor = tool(() => import('./components/ImageEditor').then(m => ({ default: m.ImageEditor })));
const CameraInterface = tool(() => import('./components/CameraInterface').then(m => ({ default: m.CameraInterface })));
const BeautyStudio = tool(() => import('./components/BeautyStudio').then(m => ({ default: m.BeautyStudio })));
const ColorMatchStudio = tool(() => import('./components/ColorMatchStudio').then(m => ({ default: m.ColorMatchStudio })));
const ArtStudio = tool(() => import('./components/ArtStudio').then(m => ({ default: m.ArtStudio })));
const DotArtStudio = tool(() => import('./components/DotArtStudio').then(m => ({ default: m.DotArtStudio })));
const GridLayoutTool = tool(() => import('./components/GridLayoutTool').then(m => ({ default: m.GridLayoutTool })));
const CollageTool = tool(() => import('./components/CollageTool').then(m => ({ default: m.CollageTool })));

/* 開場畫面還蓋著的時候一次把八個工具都載好：首頁一露出來，點哪個都直接進去、不轉圈。
   index.html 的 tryHide 等 __abaiToolsReady 才掀開（最多等 3 秒）；載失敗的那個，點下去時會再載一次 */
const TOOLS = [CameraInterface, ImageEditor, CollageTool, GridLayoutTool, BeautyStudio, ColorMatchStudio, ArtStudio, DotArtStudio];
let toolsWarming: Promise<void> | null = null;
function warmTools() {
  return toolsWarming ??= Promise.all(TOOLS.map(t => t.warm())).then(() => { (window as any).__abaiToolsReady = true; });
}

/* 進工具時整頁轉圈：現在應該永遠不會出現（只有載失敗重試時才有）。出現過幾次記下來給專業測試查 */
const ToolLoading: React.FC = () => {
  useEffect(() => { const w = window as any; w.__abaiToolSpinners = (w.__abaiToolSpinners ?? 0) + 1; }, []);
  return <ImportSpinner belowStatusBar />;
};

const TOOL_NAMES: Record<ToolKind | 'layout', string> = {
  layout: '跨頁拼圖',
  editor: '編輯',
  beauty: '美顏',
  collage: '創意拼圖',
  match: '仿色',
};

/** 匯入、開啟歷史作品與儲存草稿共用同一顆載入動畫，避免各處長得只「很像」。 */
/* 導入照片時的載入畫面：純黑底、一個細圓環，跟存檔、草稿的載入同一款。
   不加光暈、不放閃爍的文字，也不透出後面的主頁。 */
const AppLoadingIndicator: React.FC = () => (
  <div className="w-10 h-10 border-4 border-white/20 border-t-white rounded-full animate-spin" role="status" aria-label="載入中" />
);

/** 與從歷史紀錄進入編輯器時完全相同的暗色載入圓環與文字規格。 */
const HistoryLoadingIndicator: React.FC = () => (
  <div className="flex flex-col items-center gap-4 text-white">
    <div className="w-10 h-10 border-4 border-white/20 border-t-white rounded-full animate-spin" aria-label="正在儲存草稿" />
    <p className="text-[10px] font-black tracking-[0.2em] uppercase animate-pulse opacity-70">正在儲存草稿</p>
  </div>
);

const App: React.FC = () => {
  useEffect(() => {
    // 選用字型的下載不能卡住開機時等字型的那一步
    if (!document.getElementById('boot')) { warmFontSamples(); return; }
    const observer = new MutationObserver(() => {
      if (!document.getElementById('boot')) { observer.disconnect(); warmFontSamples(); }
    });
    observer.observe(document.body, { childList: true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => { void warmCameraLuts(LUT_LIST.map(lut => lut.url)); }, []);
  useEffect(() => { void warmEditorLuts(LUT_LIST); }, []);
  /* 編輯器濾鏡縮圖用的查色表：主頁一出現就（閒下來後）先載好，選照片、照片在飛的時候縮圖就能先算好 */
  useEffect(() => { const t = window.setTimeout(() => void import('./components/ImageEditor').then(m => m.warmFilterThumbLuts(LUT_LIST)).catch(() => undefined), 1200); return () => window.clearTimeout(t); }, []);
  useEffect(() => { void warmLowfiLut().catch(console.error); }, []);
  // 上次沒做完的東西一律先問過再接回去，不要一開 App 就直接跳進去。
  // 兩份草稿（經典拼圖／其他工具）取比較新的那一份。
  /* 首頁的「接續上次」卡要顯示時間，所以順便把草稿的時間戳一起記著 */
  const [resume, setResume] = useState<{ kind: ToolKind | 'layout'; at: number } | null>(() => {
    const c = collageDraftTime();
    const t = toolDraftTime();
    if (!c && !t) return null;
    if (c >= t) return { kind: 'layout', at: c };
    const tool = draftTool();
    return tool ? { kind: tool, at: t } : null;
  });

  const [resuming, setResuming] = useState(false);
  const resumeLock = useRef(false);
  /* 以前「被系統關掉就自動接回」的記號（已拿掉這個功能，一律先問）：舊版留下的兩筆資料清掉一次 */
  useState(() => { try { localStorage.removeItem('abai-active-tool'); localStorage.removeItem('abai-crash-log'); } catch { /* 私密瀏覽 */ } return 0; });
  const [toolDraftState, setToolDraftState] = useState<any>(null);
  const [currentView, setCurrentView] = useState<AppView>('home');
  const lastCommittedView = useRef<AppView>('home');
  const dockReturnFrom = lastCommittedView.current === 'home' ? undefined : lastCommittedView.current;
  useLayoutEffect(() => { lastCommittedView.current = currentView; }, [currentView]);
  const [editableProjects, setEditableProjects] = useState<EditableProject[]>([]);
  const [projectIndexReady, setProjectIndexReady] = useState(false);
  const [layoutProjects, setLayoutProjects] = useState<{id:string;at:number;status:ProjectStatus}[]>([]);
  useEffect(() => {
    if (currentView !== 'home') { setProjectIndexReady(false); return; }
    let live = true, refreshEpoch = 0;
    const refresh = () => {
      const epoch = ++refreshEpoch;
      void Promise.all([listEditableProjects(), listLayoutProjects()]).then(([tools, layouts]) => {
        if (live && epoch === refreshEpoch) {setEditableProjects(tools);setLayoutProjects(layouts);setProjectIndexReady(true);}
      }).catch(()=>{if (live && epoch === refreshEpoch) setProjectIndexReady(true);});
    };
    refresh();
    window.addEventListener('abai:projects-changed',refresh);
    return () => {live=false;window.removeEventListener('abai:projects-changed',refresh);};
  },[currentView]);
  useLayoutEffect(() => {
    if (currentView === 'layout' && isNative()) return enableLayoutPhotoTonePreview();
  }, [currentView]);
  /* 主畫面 App 不會自己換新版：回到前景時檢查，只在首頁才重新載入。 */
  /* 首頁第一次畫好之後立刻開始（那時還蓋著開場畫面） */
  useEffect(() => { void warmTools(); }, []);
  const currentViewRef = useRef(currentView);
  /* 穩定性紀錄（App 才有）：網頁程序被關掉、程式錯誤時記下「當時在哪個工具」（見 utils/stability） */
  useEffect(() => { startStability(() => currentViewRef.current); }, []);
  currentViewRef.current = currentView;
  const appUpdates = useRef<ReturnType<typeof watchAppUpdates> | null>(null);
  useEffect(() => {
    appUpdates.current = watchAppUpdates(() => currentViewRef.current === 'home');
    return () => appUpdates.current?.stop();
  }, []);
  useEffect(() => { if (currentView === 'home') appUpdates.current?.retry(); }, [currentView]);
  /* 拍完還沒沖好 App 就被關掉的照片：下次開 App 在首頁閒著時就接著做，不用等到再進相機 */
  useEffect(() => {
    if (currentView !== 'home' || !isNative()) return;
    const t = window.setTimeout(resumeShots, 4000);
    return () => window.clearTimeout(t);
  }, [currentView]);
  const [editorImage, setEditorImage] = useState<string | null>(null);
  /** 導入的是 RAW（有原生檔案）：一般編輯直接編 RAW。只有在編的正是這一張（src 一樣）時才算數 */
  const [editorRaw, setEditorRaw] = useState<{ src: string; path: string; protectEV: number; look: RawLook | null } | null>(null);
  /** 批量裡的 RAW：底圖網址 → RAW 檔（編輯器裡這幾張的曝光、白平衡、高光、陰影一樣在 RAW 上做） */
  const [editorRawMap, setEditorRawMap] = useState<Record<string, { path: string; protectEV: number; look: RawLook | null }>>({});
  /** 批量編輯：這次匯入的所有照片（只有一張時就是一般的單張編輯） */
  const [editorImages, setEditorImages] = useState<string[]>([]);
  /* 導入進編輯時替原始照片開的檔案網址。網址還在，瀏覽器就得一直扣著整份原檔（一張 3～10MB）——
     以前換成下一批照片後舊的從來沒收，每導入一次就多扣一份。換掉之後、確定沒在用了才收（15 秒後再確認一次）。
     只收這裡自己開的：草稿、最近使用的照片網址不是這裡開的，不碰 */
  const editorOwnedUrls = useRef(new Set<string>());
  const ownEditorUrl = (u: string) => { if (u.startsWith('blob:')) editorOwnedUrls.current.add(u); return u; };
  const editorRefsNow = useRef<{ list: string[]; one: string | null }>({ list: [], one: null });
  const [collageInitialFile, setCollageInitialFile] = useState<File | null>(null);
  /** 創意拼圖入口一次選了好幾個時，第一個之後的那些 */
  const [collageExtras, setCollageExtras] = useState<File[]>([]);
  /** 簡易拼圖（從編輯的導入相簿選「拼圖」進來）：同一個拼圖引擎，只留比例、圖片排版、無縫、濾鏡、調節 */
  const [collageSimple, setCollageSimple] = useState(false);
  const [collageTemplate, setCollageTemplate] = useState<CollageTemplate | null>(null);
  const [returnToTemplates, setReturnToTemplates] = useState(false);
  const [layoutInitialFiles, setLayoutInitialFiles] = useState<File[]>([]);
  const [layoutTemplate, setLayoutTemplate] = useState<MultiPageTemplate | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [collageKey, setCollageKey] = useState(0);
  const [creativeImporting, setCreativeImporting] = useState(false);
  const creativeImportFile = useRef<File | null>(null);
  useEffect(() => { if (!creativeImporting) setVideoImportHint(false); }, [creativeImporting]);   // 導入畫面收掉（不管成功失敗），影片的字也收掉
  const finishCreativeImport = useCallback((file: File) => {
    if (creativeImportFile.current !== file) return;
    creativeImportFile.current = null;
    setCreativeImporting(false);
    setRawImportHint(false);
  }, []);
  const [layoutKey, setLayoutKey] = useState(0);
  const [beautyImage, setBeautyImage] = useState<string | null>(null);
  const [matchImage, setMatchImage] = useState<string | null>(null);
  const [artImage, setArtImage] = useState<string | null>(null);
  const artFileInputRef = useRef<HTMLInputElement>(null);
  const dotArtInputRef = useRef<HTMLInputElement>(null);
  const [dotArtFiles, setDotArtFiles] = useState<File[]>([]);
  /** 從相簿點下去、原檔還沒到的時候：先進點陣文字，這是左下要先放的縮圖（undefined＝沒有在等） */
  const [dotArtThumb, setDotArtThumb] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const el = dotArtInputRef.current; if (!el) return;
    const begin = (e: Event) => { setDotArtFiles([]); setDotArtThumb((e as CustomEvent).detail?.thumb ?? null); setCurrentView('dotart'); };
    const fail = () => { setDotArtThumb(undefined); setDotArtFiles([]); setCurrentView(v => (v === 'dotart' ? 'home' : v)); };
    el.addEventListener('abai-pick-begin', begin); el.addEventListener('abai-pick-fail', fail);
    return () => { el.removeEventListener('abai-pick-begin', begin); el.removeEventListener('abai-pick-fail', fail); };
  }, []);
  const [matchRef, setMatchRef] = useState<string | null>(null);
  const [matchReferenceLoading,setMatchReferenceLoading]=useState(false);
  useEffect(() => {
    editorRefsNow.current = { list: [...editorImages, beautyImage, matchImage, matchRef, artImage].filter(Boolean) as string[], one: editorImage };
    // 人像、仿色（含參考圖）、藝術效果導入的照片也一樣：換掉、離開之後確定沒在用才收
    const inUse = (u: string) => editorRefsNow.current.one === u || editorRefsNow.current.list.includes(u);
    const stale = [...editorOwnedUrls.current].filter(u => !inUse(u));
    if (!stale.length) return;
    const t = window.setTimeout(() => {
      for (const u of stale) if (!inUse(u) && editorOwnedUrls.current.delete(u)) { try { URL.revokeObjectURL(u); } catch { /* 收過了 */ } }
    }, 15000);
    return () => clearTimeout(t);
  }, [editorImages, editorImage, beautyImage, matchImage, matchRef, artImage]);
  const [beautyKey, setBeautyKey] = useState(0);
  /* 從歷史紀錄點開來的那一筆是誰。工具再存一次的時候要沿用同一個 key，
     這樣才會「蓋掉同一筆」而不是又多一筆一模一樣的。開新的照片就清掉。 */
  const [histKey, setHistKey] = useState<string | null>(null);
  const [exitPromptOpen, setExitPromptOpen] = useState(false);
  const [exitPromptBusy, setExitPromptBusy] = useState(false);
  const exitPromptResolver = useRef<((choice: ExitChoice) => void) | null>(null);
  const exitSaveStartedAt = useRef(0);
  const exitCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* 儲存中的轉圈：存得快（多數情況）就完全不出現、直接離開；超過 250ms 才淡入，不會一閃 */
  const [exitSpinner, setExitSpinner] = useState(false);
  const exitSpinnerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopExitSpinner = useCallback(() => {
    if (exitSpinnerTimer.current) clearTimeout(exitSpinnerTimer.current);
    exitSpinnerTimer.current = null;
    setExitSpinner(false);
  }, []);

  const exitPending = useRef(false);
  const requestExit = useCallback<RequestExit>(async save => {
    if (exitPending.current) return 'cancel';
    exitPending.current = true;
    setExitPromptOpen(true);
    setExitPromptBusy(false);
    exitSaveStartedAt.current = 0;
    const choice = await new Promise<ExitChoice>(resolve => { exitPromptResolver.current = resolve; });
    if (choice === 'cancel') exitPending.current = false;
    if (choice !== 'save') return choice;
    /* 給專業測試：這次存檔本身花多久（離開的總耗時扣掉它，就是額外的等待；見 nativeQA 的 exitSaveTiming） */
    const saveT0 = performance.now();
    const timing = (ok: boolean) => { (window as any).__abaiExitTiming = { saveMs: Math.round(performance.now() - saveT0), ok, at: Date.now() }; };
    let failure: unknown;
    try {
      if (await save()) { timing(true); return 'save'; }
    } catch (error) { failure = error; }
    timing(false);
    exitPending.current = false;
    exitSaveStartedAt.current = 0;
    stopExitSpinner();
    setExitPromptBusy(false);
    setExitPromptOpen(false);
    alert(recoveryMessage(failure, 'save'));
    return 'cancel';
  }, [stopExitSpinner]);

  const resolveExit = useCallback((choice: ExitChoice) => {
    if (choice === 'cancel') setExitPromptOpen(false);
    else if (choice === 'save') {
      exitSaveStartedAt.current = performance.now();
      setExitPromptBusy(true);
      if (exitSpinnerTimer.current) clearTimeout(exitSpinnerTimer.current);
      exitSpinnerTimer.current = setTimeout(() => { exitSpinnerTimer.current = null; setExitSpinner(true); }, 250);
    }
    const resolve = exitPromptResolver.current;
    exitPromptResolver.current = null;
    resolve?.(choice);
  }, []);

  /* App 裡：「是否儲存為草稿」改用原生的詢問框（透明玻璃面板、玻璃膠囊按鈕）。
     原生的框按下去就收起來；儲存中的轉圈照舊由網頁那層顯示。外掛不在（舊版 App）才退回網頁的框 */
  const nativeAsk = isNative();
  const [webExitFallback, setWebExitFallback] = useState(false);
  useEffect(() => {
    if (!exitPromptOpen || exitPromptBusy || !nativeAsk || webExitFallback) return;
    let live = true;
    /* 只有手機上的自動測試（-abaiQA）會設這個：直接回答，不跳原生框 */
    const qa = (window as any).__abaiQAExitAnswer;
    if (qa === 'discard' || qa === 'save' || qa === 'cancel') { resolveExit(qa); return; }
    void nativeDialog({
      title: '是否儲存為草稿',
      buttons: [{ id: 'save', title: '儲存', role: 'primary' }, { id: 'discard', title: '放棄' }, { id: 'cancel', title: '取消' }],
      style: 'dark',
    }).then(id => {
      if (!live) return;
      if (id === null) { setWebExitFallback(true); return; }
      if (id === 'save' || id === 'discard' || id === 'cancel') resolveExit(id);
    });
    return () => { live = false; void closeNativeDialog(); };
  }, [exitPromptOpen, exitPromptBusy, nativeAsk, webExitFallback, resolveExit]);

  const finishExit = useCallback((complete?: () => void) => {
    /* 離開工具回主頁：目前的畫面往右滑走（見 utils/pageTransition） */
    const close = () => {
      exitCloseTimer.current = null;
      void slideBack(() => {
        exitPending.current = false;
        complete?.();
        stopExitSpinner();
        setExitPromptOpen(false);
        setExitPromptBusy(false);
      });
    };
    /* 以前存完還要硬等到滿 0.5 秒才離開（為了讓轉圈不要一閃）。轉圈改成慢才出現之後，這段等待沒有理由留著：存完立刻走 */
    exitSaveStartedAt.current = 0;
    close();
  }, [stopExitSpinner]);

  useEffect(() => () => {
    if (exitCloseTimer.current) clearTimeout(exitCloseTimer.current);
    if (exitSpinnerTimer.current) clearTimeout(exitSpinnerTimer.current);
  }, []);

  /** 創意拼圖：第一個當底，其餘的自動變成物件（相簿多選） */
  /* 拼圖的入口如果把 File 原封不動丟給工具、讓工具自己 createObjectURL ——
     所以 RAW／HEIC 這種瀏覽器讀不懂的檔案到那裡就是一張載不出來的 <img>，
     畫面空白。這裡先解碼成一般 JPEG 再交出去，工具那邊一行都不用改。
     一般的 JPEG/PNG 會原樣放行，不會多轉一次、也不會掉畫質。 */
  const handleImportToCollage = async (files: File | File[], simple = false, template?: CollageTemplate) => {
    // 創意拼圖收圖片與影片（第一個當底，其餘變成物件）。accept 只是選擇器提示，
    // 拖放／分享進來的檔案仍可能繞過它，因此在真正進工具前再做一次型別防線。
    const list = (Array.isArray(files) ? files : [files]).filter(file =>
      file.type.startsWith('image/') || file.type.startsWith('video/')
      || /\.(heic|heif|dng|cr2|cr3|nef|arw|orf|rw2|raf|srw|jpe?g|png|webp|gif|bmp|tiff?|mp4|mov|m4v|webm)$/i.test(file.name),
    ).slice(0, template?.count ?? 9);
    if (!list.length) {
      setCreativeImporting(false);
      setIsImporting(false);
      setRawImportHint(false);
      return;
    }
    creativeImportFile.current = null;
    setVideoImportHint(list.some(f => f.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(f.name)));
    setCreativeImporting(true);
    setIsImporting(false);
    setImportPreviewUrl(null);
    let ready = list;
    try {
      ready = await normalizeImageFiles(list);
    } catch (err) {
      console.error('Failed to process image:', err);
    }
    /* 工具的程式先載好才切過去：畫面停在「匯入中」，不會進去再整頁轉圈（以下各工具同） */
    await CollageTool.warm();
    creativeImportFile.current = ready[0];
    setToolDraftState(null);
    setHistKey(null);
    setCollageInitialFile(ready[0]);
    setCollageExtras(ready.slice(1));
    setCollageSimple(simple);
    setCollageTemplate(template ?? null);
    setReturnToTemplates(Boolean(template));
    setCollageKey(prev => prev + 1);
    setCurrentView('collage');
  };

  const handleImportToLayout = async (files: File[], template?: MultiPageTemplate) => {
    if (!files.length) return;
    setIsImporting(true);
    setImportPreviewUrl(null);
    let ready = files;
    try {
      ready = await normalizeImageFiles(files, (u) => setImportPreviewUrl(u));
      await GridLayoutTool.warm();
    } catch (err) {
      console.error('Failed to process image:', err);
    } finally {
      setIsImporting(false);
      setImportPreviewUrl(null);
    }
    /* 一定要把上一份的狀態清掉。
       這一支是「匯入新照片、開一份新的經典拼圖」——首頁的版型按鈕與成品頁的
       「拼下一組」都走這裡。只清 histKey 不夠，toolDraftState 會留著上一份
       （從最近作品點回來、或接續草稿時會被設起來），新開的那一份就照著它
       把舊的頁面全部還原回去 —— 那正是「拼下一組之後頁數還是上一份的」。
       創意拼圖與編輯那兩支本來就有清，這裡補上，三個入口的行為就一致了。 */
    setToolDraftState(null);
    setHistKey(null);
    setLayoutInitialFiles(ready);
    setLayoutTemplate(template ?? null);
    setReturnToTemplates(Boolean(template));
    setLayoutKey(prev => prev + 1);
    setCurrentView('layout');
  };
  const [editorFile, setEditorFile] = useState<File | null>(null);
  const [motionTunerOn] = useState(motionTunerEnabled);
  const [isImporting, setIsImporting] = useState(false);
  /* 載入動畫還蓋著的時候，影片不能先出聲（12/26 使用者） */
  const importCovered = creativeImporting || isImporting;
  useEffect(() => { if (!importCovered) return; suspendPreviewAudio(); return () => resumePreviewAudio(); }, [importCovered]);
  const mediaPickerOpen = useSyncExternalStore(watchMediaPicker, isMediaPickerOpen, () => false);
  /* 導入一結束（不管哪個工具、成功或失敗），「正在解析RAW」的提示都收掉 ——
     除了 RAW 剛進編輯器：編輯器自己的載入畫面接著顯示，等第一張 RAW 畫面出來才收（見 ImageEditor 的 rawFirstDone） */
  const rawHintToEditorRef = useRef(false);
  useEffect(() => {
    if (isImporting) return;
    /* 導入結束了卻還在主頁（讀檔失敗、取消、格式不支援）：過場的替身沒有地方落地，馬上收掉 */
    if (currentViewRef.current === 'home') cancelImportHero();
    if (rawHintToEditorRef.current) { rawHintToEditorRef.current = false; return; }
    setRawImportHint(false);
  }, [isImporting]);
  const [importPreviewUrl, setImportPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleGlobalImportClick = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  /** 批量裡的 RAW 由我們的 RAW 引擎從原檔原尺寸沖；不是 RAW、或沖不出來（網頁版）回 null，照一般圖片處理 */
  /** 批量裡的 RAW：跟單張 RAW 一樣，由我們的 RAW 引擎沖一張 2048 的底圖（無銳化、亮部保護），並記下它的 RAW 檔，
      編輯器裡這張的曝光、白平衡、高光、陰影就在 RAW 上做，存檔時從原檔原尺寸重沖。
      不是 RAW、或沖不出來（網頁版）回 null，照一般圖片處理 */
  const developRawForBatch = async (f: File, map: Record<string, { path: string; protectEV: number; look: RawLook | null }>): Promise<string | null> => {
    const rp = isRawFile(f) ? nativePathOf(f) : null;
    if (!rp) return null;
    const r = await rawDevelopPreview(rp, { exposure: 0, highlights: 0, shadows: 0 }, null, 2048, true).catch(() => null);
    if (!r) return null;
    map[r.url] = { path: rp, protectEV: 0, look: null };
    return r.url;
  };
  /** 批量編輯裡的「新增」：把選到的照片接在現有清單後面，不重開編輯器 */
  const addPhotosInputRef = useRef<HTMLInputElement>(null);
  const handleAddPhotosClick = useCallback(() => {
    addPhotosInputRef.current?.click();
  }, []);
  const handleAddPhotosChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    /* 批量最多 BATCH_MAX 張；含 RAW 時（已經在編輯器裡的或這次選的）最多 BATCH_RAW_MAX 張。
       多的直接不收（系統選擇器、網頁版擋不住張數），超額時說明實際上限 */
    const picked = Array.from(e.target.files || []) as File[];
    const hasRaw = picked.some(isRawFile) || Object.keys(editorRawMap).length > 0;
    const room = Math.max(0, batchCap(hasRaw) - editorImages.length);
    const files = picked.slice(0, room);
    if (picked.length > room) window.setTimeout(() => alert(hasRaw ? BATCH_RAW_NOTE : `批量編輯最多 ${BATCH_MAX} 張，超出的照片未加入。`), 0);
    if (files.length) {
      setIsImporting(true);
      try {
        const urls: string[] = [];
        const map: Record<string, { path: string; protectEV: number; look: RawLook | null }> = {};
        /* 同批量匯入：壞檔略過並記下檔名，好的照常加入；全部都打不開才當成失敗 */
        const bad: string[] = [];
        for (const f of files) {
          try { urls.push((await developRawForBatch(f, map)) ?? ownEditorUrl(await processImageFile(f, (u) => setImportPreviewUrl(u)))); }
          catch (err) { console.error('Failed to process image:', f.name, err); bad.push(f.name || '（未命名）'); }
        }
        if (!urls.length) throw new Error('全部都無法處理');
        if (bad.length) window.setTimeout(() => alert(`有${bad.length}張無法處理，已略過\n其餘${urls.length}張照常加入：` + '\n' + bad.slice(0, 5).join('\n') + (bad.length > 5 ? '\n' + `…等 ${bad.length} 張` : '')), 0);
        setEditorRawMap(prev => ({ ...prev, ...map }));
        setEditorImages(prev => [...prev, ...urls]);
      } catch (err) {
        console.error('Failed to process image:', err);
        alert(recoveryMessage(err, 'import'));
      } finally {
        setIsImporting(false);
        setImportPreviewUrl(null);
        setRawImportHint(false);
      }
    }
    if (addPhotosInputRef.current) addPhotosInputRef.current.value = '';
  };

  const collageFileInputRef = useRef<HTMLInputElement>(null);
  const templateFileInputRef = useRef<HTMLInputElement>(null);
  const handleUseTemplate = (template: HomeTemplate) => {
    const input = templateFileInputRef.current;
    if (!input) return;
    input.dataset.templateId = template.id;
    input.dataset.max = String(template.count);
    input.multiple = template.count > 1;
    input.toggleAttribute('data-creative-picker', template.kind === 'collage');
    input.dataset.pickHint = `最多選擇 ${template.count} 張照片`;
    input.click();
  };
  const layoutFileInputRef = useRef<HTMLInputElement>(null);
  const beautyFileInputRef = useRef<HTMLInputElement>(null);
  const matchFileInputRef = useRef<HTMLInputElement>(null);
  const matchRefInputRef = useRef<HTMLInputElement>(null);
  const handleCollageImportClick = () => {
    collageFileInputRef.current?.click();
  };
  /** 簡易拼圖的「拼下一張」：打開編輯的導入相簿，直接停在「拼圖」那一頁 */
  const handleSimpleCollageImportClick = () => {
    const el = fileInputRef.current;
    if (!el) return;
    el.setAttribute('data-pick-start', 'collage');
    el.click();
  };
  const handleBeautyImportClick = () => {
    beautyFileInputRef.current?.click();
  };

  // 美顏入口與編輯器共用同一套 RAW / HEIC 解碼流程
  const handleBeautyFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setIsImporting(true);
      setImportPreviewUrl(null);
      try {
        const objectUrl = await processImageFile(file, (previewUrl) => {
          setImportPreviewUrl(previewUrl);
        });
        await BeautyStudio.warm();
        setToolDraftState(null);
        setBeautyImage(ownEditorUrl(objectUrl));
        setBeautyKey(prev => prev + 1);
        setCurrentView('beauty');
      } catch (err) {
        console.error("Failed to process image:", err);
        alert(recoveryMessage(err, 'import'));
      } finally {
        setIsImporting(false);
        setImportPreviewUrl(null);
        setRawImportHint(false);
      }
    }
    if (beautyFileInputRef.current) {
      beautyFileInputRef.current.value = '';
    }
  };

  // ---- 仿色 ----
  const handleMatchImportClick = () => { matchFileInputRef.current?.click(); };
  const handleMatchRefClick = () => { matchRefInputRef.current?.click(); };
  const handleMatchFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setIsImporting(true);
      setImportPreviewUrl(null);
      try {
        const objectUrl = await processImageFile(file, (u) => setImportPreviewUrl(u));
        await ColorMatchStudio.warm();
        setMatchImage(ownEditorUrl(objectUrl));
        if (currentView !== 'match') { setMatchRef(null); setToolDraftState(null); }
        setCurrentView('match');
      } catch (err) {
        console.error('Failed to process image:', err);
        alert(recoveryMessage(err, 'import'));
      } finally { setIsImporting(false); setImportPreviewUrl(null); }
    }
    if (matchFileInputRef.current) matchFileInputRef.current.value = '';
  };
  const handleMatchRefChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // 導入參考圖時不能用全螢幕的黑色導入畫面蓋住原圖預覽，解 HEIC／RAW 時也一樣
      setMatchReferenceLoading(true);
      try {
        setMatchRef(ownEditorUrl(await processImageFile(file)));
      } catch (err) {
        console.error('Failed to process reference:', err);
        alert(recoveryMessage(err, 'import'));
      } finally { setMatchReferenceLoading(false); }
    }
    if (matchRefInputRef.current) matchRefInputRef.current.value = '';
  };

  // 美顏修完可直接接到現有編輯器套 LUT 濾鏡
  const handleBeautyToEditor = (dataUrl: string) => {
    setToolDraftState(null);
    setEditorImage(dataUrl);
    setEditorImages([dataUrl]);
    setEditorFile(null);
    setEditorKey(prev => prev + 1);
    setBeautyImage(null);
    setCurrentView('editor');
  };

  /* 相簿一關上就先蓋「匯入中」（見 utils/nativePhotos 的 abai-import-cover），不露出主頁；
     之後 handleFileChange 接手，做完照常收掉。沒有照片時相簿那邊會再送一次 false 收掉 */
  useEffect(() => {
    const on = (e: Event) => {
      const show = !!(e as CustomEvent).detail;
      if (show) { setImportPreviewUrl(null); setIsImporting(true); } else setIsImporting(false);
    };
    window.addEventListener('abai-import-cover', on);
    return () => window.removeEventListener('abai-import-cover', on);
  }, []);
  useEffect(() => {
    const on = (e: Event) => {
      const showing = (e as CustomEvent<boolean>).detail;
      if (showing || !creativeImportFile.current) setCreativeImporting(showing);
    };
    window.addEventListener('abai-creative-import-cover', on);
    return () => window.removeEventListener('abai-creative-import-cover', on);
  }, []);
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, template?: EditTemplate) => {
    /* 從 App 自己的相簿選的：上面那排選了哪一種（編輯／拼圖／批量編輯，見 utils/nativePhotos 的 data-pick-modes）。
       讀完就清掉，下一次沒有帶的（系統選擇器、網頁版）照原本：一張＝編輯、多張＝批量 */
    const pickMode = e.target.dataset.pickMode;
    delete e.target.dataset.pickMode;
    const picked = Array.from(e.target.files || []) as File[];
    if (pickMode === 'collage' && picked.length >= 2) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      void handleImportToCollage(picked, true);
      return;
    }
    /* 含 RAW 時最多 BATCH_RAW_MAX 張（相簿裡點的當下就擋了；系統選擇器、網頁版在這裡再擋一次） */
    const cap = template ? 1 : batchCap(picked.some(isRawFile));
    const files = picked.slice(0, cap);
    if (picked.length > cap) window.setTimeout(() => alert(cap === BATCH_RAW_MAX ? BATCH_RAW_NOTE : `批量編輯最多 ${cap} 張，超出的照片未加入。`), 0);
    const templateState = () => {
      if (!template) return null;
      const original = { params: DEFAULT_PARAMS, selectedLutIdx: 0 };
      const params = { ...DEFAULT_PARAMS, ...template.adjustments };
      return { params, selectedLutIdx: 0, history: { items: [original, { params, selectedLutIdx: 0 }], idx: 1 } };
    };
    if (files.length) {
      setIsImporting(true);
      setImportPreviewUrl(null);
      setEditorFile(files[0]);
      try {
        /* 單張 RAW、手機上有原生檔案：一般編輯直接編 RAW（底圖由原生從 RAW 沖，曝光、白平衡、高光、陰影都在 RAW 上做）。
           沖不出來（格式不支援、網頁版）就照舊解成一般照片 */
        if (files.length === 1 && isRawFile(files[0])) {
          setRawImportHint(true);
          const path = nativePathOf(files[0]);
          const r = path ? await rawDevelopPreview(path, { exposure: 0, highlights: 0, shadows: 0 }, null, 2048, true) : null;
          /* 穩定性紀錄裡留一筆：RAW 進編輯沒被當成 RAW 時，看這行就知道是哪一步（沒有原生路徑／沖不出來） */
          void import('./utils/stability').then(m => m.stabilityLog(`匯入 RAW：${files[0].name}，原生路徑${path ? '有' : '沒有'}，${r ? '用 RAW 引擎沖好' : '沖不出來，改當一般照片'}`)).catch(() => {});
          if (path && r) {
            await ImageEditor.warm();
            rawHintToEditorRef.current = true;
            upgradeImportHero(r.url);
            setEditorRaw({ src: r.url, path, protectEV: 0, look: null });
            setToolDraftState(templateState());
            if (template) { setHistKey(null); setReturnToTemplates(true); }
            setEditorImages([r.url]);
            setEditorImage(r.url);
            setEditorKey(prev => prev + 1);
            setCurrentView('editor');
            if (fileInputRef.current) fileInputRef.current.value = '';   // 才能再選同一個檔案
            return;
          }
        }
        // 一次選多張就全部解碼進來，編輯器裡再切換要看哪一張
        const urls: string[] = [];
        /* 裡面有 RAW：一樣顯示「正在解析RAW」，進編輯器後等第一張畫面出來才收 */
        if (files.some(isRawFile)) setRawImportHint(true);
        const rawMap: Record<string, { path: string; protectEV: number; look: RawLook | null }> = {};
        /* 一張壞檔不連累整批：打不開的略過並記下檔名，好的照常進編輯器；全部都打不開才當成失敗 */
        const bad: string[] = [];
        let firstGood: File | null = null;
        for (const f of files) {
          try {
            /* 批量裡的 RAW：一樣交給我們的 RAW 引擎（無銳化、亮部保護，跟單張 RAW 同一套），編輯時也在 RAW 上調。
               不讓網頁層把它當一般圖片解（iOS 的網頁層看得懂 DNG，但那是 Apple 沖好、有銳化的版本） */
            const ru = await developRawForBatch(f, rawMap);
            if (ru) urls.push(ru);
            else urls.push(ownEditorUrl(await processImageFile(f, (previewUrl) => {
              setImportPreviewUrl(previewUrl);
            })));
            firstGood ??= f;
          } catch (err) {
            if (files.length === 1) throw err;
            console.error('Failed to process image:', f.name, err);
            bad.push(f.name || '（未命名）');
          }
        }
        if (!urls.length) throw new Error('全部都無法處理');
        await ImageEditor.warm();
        if (firstGood && firstGood !== files[0]) setEditorFile(firstGood);
        if (bad.length) window.setTimeout(() => alert(`有${bad.length}張無法處理，已略過\n其餘${urls.length}張照常開啟：` + '\n' + bad.slice(0, 5).join('\n') + (bad.length > 5 ? '\n' + `…等 ${bad.length} 張` : '')), 0);
        setToolDraftState(templateState());
        if (template) { setHistKey(null); setReturnToTemplates(true); }
        if (Object.keys(rawMap).length) rawHintToEditorRef.current = true;
        setEditorRawMap(rawMap);
        setEditorImages(urls);
        setEditorImage(urls[0]);
        setEditorKey(prev => prev + 1);
        setCurrentView('editor');
      } catch (err) {
        console.error("Failed to process image:", err);
        alert(recoveryMessage(err, 'import'));
      } finally {
        setIsImporting(false);
        setImportPreviewUrl(null);
        setRawImportHint(false);
      }
    }
    // 清掉值，才能再選同一個檔案
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  /**
   * 儲存後保留草稿。放棄或完成才在離開工具時清除，以免過場中自動存檔又寫回去。
   *
   * 這幾個 callback 都用 useCallback 固定住：編輯器裡有「換照片就把參數歸零」
   * 的 effect 相依於 onCancel，函式每次 render 都變新的話，App 只要重新 render
   * 一次就會把使用者的調整整組打回預設（接續上次時剛好會踩到）。
   */
  const leaveTool = useCallback((keepDraft = false, cleanup?: () => void) => {
    finishExit(() => {
      if (!keepDraft) void clearToolDraft();
      setCurrentView('home');
      setToolDraftState(null);
      cleanup?.();
    });
  }, [finishExit]);

  const handleEditorCancel = useCallback((keepDraft = false) => {
    leaveTool(keepDraft, () => {
      setEditorImage(null);
      setEditorImages([]);
      setEditorRaw(null);
      setEditorRawMap({});
      setEditorFile(null);
    });
  }, [leaveTool]);
  const handleEditorSave = useCallback(() => handleEditorCancel(false), [handleEditorCancel]);

  /** 接續上次：經典拼圖自己會從草稿還原，其他工具要把照片與參數餵回去 */
  /* 按了「繼續編輯」一定要有結果：讀草稿期間蓋一層轉圈（批量的草稿要讀很多張，以前這段畫面毫無反應，
     看起來像停在主頁）；讀不到或出錯就明講，不會靜靜地什麼都不做 */
  /* 「繼續編輯」一定要有反應、而且不跳煩人的提示：一開 App 就先把草稿讀好、確認讀得出來，
     讀得出來才問；讀不出來（壞掉、過期）就直接收掉，根本不會問。按下「繼續編輯」時用的就是這份已經讀好的草稿 */
  const preloadedDraft = useRef<Promise<Awaited<ReturnType<typeof loadToolDraft>> | null> | null>(null);
  const [draftChecked, setDraftChecked] = useState(() => !resume || resume.kind === 'layout');
  useEffect(() => {
    if (draftChecked || !resume || resume.kind === 'layout') return;
    let live = true;
    const p = loadToolDraft().catch(() => null);
    preloadedDraft.current = p;
    // 背景讀取不阻擋首頁。只有仍是同一份草稿才顯示晚到的結果。
    void p.then(d => {
      if (!live) return;
      if (!d || currentViewRef.current !== 'home' || toolDraftTime() !== resume.at || collageDraftTime() >= resume.at) { preloadedDraft.current = null; setResume(null); }
      setDraftChecked(true);
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* 別人傳來的範本（.abaitemplate）：存成一份新的拼圖專案再打開，不動到手上的作品。
     正在編輯時先留著，回到主頁就打開 */
  const pendingTemplate = useRef<string | null>(null), openingTemplate = useRef(false);
  const openPendingTemplate = async () => {
    const text = pendingTemplate.current;
    if (!text || openingTemplate.current || resumeLock.current || currentViewRef.current !== 'home') return;
    openingTemplate.current = true; pendingTemplate.current = null;
    try {
      const [{ openTemplate }, { archiveLayoutProject, newLayoutProjectId }] = await Promise.all([import('./utils/layoutShare'), import('./utils/collageDraft')]);
      const draft = await openTemplate(text), id = newLayoutProjectId(), ok = await archiveLayoutProject(draft, id);
      for (const f of draft.floatingImages) if (f.slot && f.src) URL.revokeObjectURL(f.src);
      if (!ok) { alert('範本沒有存成功，請確認手機還有空間後再試一次。'); return; }
      await handleResume({ id, kind: 'layout' });
    } catch (e) { alert(/template-newer/.test(String(e)) ? '這個範本是用較新版的 ABAI 做的，請先更新。' : '這個範本無法打開，檔案可能不完整。'); }
    finally { openingTemplate.current = false; }
  };
  const openTemplateNow = useRef(openPendingTemplate); openTemplateNow.current = openPendingTemplate;
  useEffect(() => { if (currentView === 'home' && pendingTemplate.current) void openTemplateNow.current(); }, [currentView]);
  useEffect(() => {
    const take = (text: string) => { pendingTemplate.current = text; if (currentViewRef.current === 'home') void openTemplateNow.current(); else alert('收到範本了，回到主頁就會打開。'); };
    const onText = (e: Event) => take(String((e as CustomEvent).detail));
    window.addEventListener('abai:open-template', onText);
    let sub: { remove(): Promise<void> } | undefined, gone = false, last = '';
    if (isNative()) void (async () => {
      const [{ App: Shell }, { Filesystem, Encoding }] = await Promise.all([import('@capacitor/app'), import('@capacitor/filesystem')]);
      const TAKEN = 'abai-template-taken';
      const fromFile = async (url?: string) => {
        if (!url || url === last || !/^file:.*\.abaitemplate$/i.test(url)) return;
        last = url; try { sessionStorage.setItem(TAKEN, url); } catch { /* 無 */ }
        try {
          const size = (await Filesystem.stat({ path: url })).size; if (size > 4 * 1024 * 1024) throw new Error('template-too-big');
          const { data } = await Filesystem.readFile({ path: url, encoding: Encoding.UTF8 }); take(String(data));
        } catch { alert('這個範本無法打開，檔案可能不完整。'); }
        finally { last = ''; if (/\/Documents\/Inbox\//.test(url)) void Filesystem.deleteFile({ path: url }).catch(() => {}); }   // 系統放進 App 的那份副本，讀完就刪
      };
      const s = await Shell.addListener('appUrlOpen', ({ url }) => void fromFile(url)); if (gone) { void s.remove(); return; } sub = s;
      /* 原生會一直記著最後那個網址：網頁被系統收掉重來時不能再打開一次（同一次開 App 已經拿過的就不拿） */
      const first = (await Shell.getLaunchUrl())?.url; let taken: string | null = null; try { taken = sessionStorage.getItem(TAKEN); } catch { /* 無 */ }
      if (first !== taken) void fromFile(first);
    })();
    return () => { gone = true; window.removeEventListener('abai:open-template', onText); void sub?.remove(); };
  }, []);
  const handleResume = async (project?: {id:string;kind:ToolKind|'layout'}) => {
    if ((!resume && !project) || resumeLock.current) return;
    resumeLock.current = true;
    setResuming(true);
    try {
      if ((project?.kind ?? resume?.kind) === 'layout') {
        if (project && !(await restoreLayoutProject(project.id))) {
          alert('無法開啟這份專案，原始資料已保留，可以稍後再試。');
          return;
        }
        await GridLayoutTool.warm();
        setResume(null);
        setLayoutInitialFiles([]);
        setLayoutTemplate(null);
        setToolDraftState(null);
        setHistKey(null);
        setLayoutKey(k => k + 1);
        setCurrentView('layout');
        return;
      }
      const draft = await (project ? loadToolDraft(project.id) : (preloadedDraft.current ?? loadToolDraft())).catch(() => null);
      preloadedDraft.current = null;
      /* 讀取失敗仍保留入口，下次按下時重新讀取。 */
      if (!draft) {
        if (project && await forgetMissingProject(project.id).catch(() => false)) {
          window.dispatchEvent(new Event('abai:projects-changed'));
          alert('找不到這份專案，已更新專案清單。');
        } else alert(recoveryMessage(null, 'draft'));
        return;
      }
      await (draft.tool === 'editor' ? ImageEditor : draft.tool === 'beauty' ? BeautyStudio : draft.tool === 'match' ? ColorMatchStudio : CollageTool).warm();
      setToolDraftState(draft.state ?? null);
      /* 自動恢復也要延續原歷史項目的身份；否則工具會生成新 key，
         再次儲存時歷史中就會多出一份完全相同的項目。 */
      setHistKey(draft.state?.__histKey ?? null);
      if (draft.tool === 'editor') {
        /* 批量編輯：整批照片照草稿的順序接回來（每一張各自的調整在 state.batch 裡，編輯器自己套回去）。
           清單不完整（有照片沒存成功）就退回只接第一張，編輯器也會因為張數對不上而不套批量的那些 */
        const list: string[] = Array.isArray(draft.state?.batch?.list)
          ? draft.state.batch.list.map((x: { src?: string }) => x?.src).filter((u: unknown): u is string => typeof u === 'string' && !!u)
          : [];
        const batch = list.length > 1 && list.length === draft.state.batch.list.length ? list.slice(0, BATCH_MAX) : null;
        setEditorImage(batch ? batch[0] : draft.src);
        setEditorImages(batch ?? [draft.src]);
        setEditorFile(null);
        setEditorKey(prev => prev + 1);
        setCurrentView('editor');
      } else if (draft.tool === 'beauty') {
        setBeautyImage(draft.src);
        setBeautyKey(prev => prev + 1);
        setCurrentView('beauty');
      } else if (draft.tool === 'match') {
        setMatchImage(draft.src);
        setMatchRef(draft.state?.referenceSrc ?? null);
        setCurrentView('match');
      } else {
        // 拼貼原本就是吃 File，草稿的照片轉回 File 就能走同一條載入路徑
        const blob = await (await fetch(draft.src)).blob();
        setCollageInitialFile(new File([blob], 'resume', { type: blob.type || 'image/png' }));
        setCollageTemplate(null);
        setCollageSimple(draft.state?.simple === 1);
        setCollageKey(prev => prev + 1);
        setCurrentView('collage');
      }
      setResume(null);
      /* 批量草稿有幾張讀不回來：其他的照常接回，但要明講（不能默默少掉照片） */
      if (draft.lost && draft.lost > 0) window.setTimeout(() => alert(`有 ${draft.lost} 張照片沒能接回，其他的都已經回來了`), 700);
    } catch (error) {
      preloadedDraft.current = null;
      alert(recoveryMessage(error, 'draft'));
    } finally {
      resumeLock.current = false;
      setResuming(false);
    }
  };

  /** 開相機：程式還沒載好（剛開 App 就按）就先停在首頁，載好再滑上來，不會滑上來一頁轉圈 */
  const cameraOpening = useRef(false);
  const openCamera = () => {
    if (cameraOpening.current) return;
    cameraOpening.current = true;
    void CameraInterface.warm().then(() => {
      if (currentViewRef.current === 'home') return slideUp(() => setCurrentView('camera'));
    }).finally(() => { cameraOpening.current = false; });
  };

  /** 不接續：兩份草稿都收掉，從乾淨的首頁開始 */
  /* 回到主頁：導入過場的替身（掛在整個頁面上的那張照片）一定收掉。它只用在「從主頁飛進工具」，
     回到主頁代表這趟已經結束了 —— 不然還沒落地就返回時，它會蓋在主頁上最久 12 秒 */
  useEffect(() => { if (currentView === 'home') cancelImportHero(); }, [currentView]);
  /* 回到主頁：各工具登記的暫存（特效畫布、預覽副本、色彩表…）一起還回去。以前只有存檔成功或記憶體警告才清，
     專業測試看到在工具間來回後網頁畫布一路累積（21MB → 146MB）。清掉的東西下次用到時會照常重建 */
  useEffect(() => {
    if (currentView !== 'home') return;
    const t = window.setTimeout(() => {
      trimMemory('background');
      try { releaseDetachedPhotoFx(); } catch { /* 收不掉就算了 */ }
    }, 800);
    return () => window.clearTimeout(t);
  }, [currentView]);
  /* Cold home must not compete with a hidden editor or shader compilation
     while the user is already scrolling the gallery. Warm only after a quiet
     interval, and interrupt speculative work on actual interaction. */
  const [editorPrewarm, setEditorPrewarm] = useState<string | null>(null);
  const editorWarmPhase = useRef<'waiting' | 'mounting' | 'shaders' | 'done'>('waiting');
  const warmedEffect = useRef(0);
  const prewarmNoop = useCallback((..._a: unknown[]) => {}, []);
  useEffect(() => {
    if (currentView !== 'home' || editorWarmPhase.current === 'done') return;
    let disposed = false, timer = 0, unmountTimer = 0, idle = 0;
    let lastInput = performance.now();
    const quietFor = 8000;
    const activeGallery = () => !!document.querySelector('[data-compare-running="true"]');
    const available = () => !disposed && currentViewRef.current === 'home'
      && document.visibilityState === 'visible' && !activeGallery();
    const idleWork = (work: () => void) => {
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(deadline => {
        idle = 0;
        if (deadline.timeRemaining() >= 8) work();
        else if (available()) idleWork(work);
      });
      else timer = window.setTimeout(work, 120);
    };
    const canWork = () => available() && performance.now() - lastInput >= quietFor;
    const warmEffects = () => {
      void import('./utils/glEffects').then(({ FX_DEFS, warmFx }) => {
        const next = () => {
          if (!canWork()) return;
          if (warmedEffect.current >= FX_DEFS.length) { editorWarmPhase.current = 'done'; return; }
          try { warmFx(FX_DEFS[warmedEffect.current++].id); } catch { /* Retry on demand. */ }
          idleWork(next);
        };
        if (canWork()) idleWork(next);
      }).catch(() => { editorWarmPhase.current = 'done'; });
    };
    function schedule() {
      if (editorWarmPhase.current === 'done' || disposed) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!canWork()) return;
        idleWork(() => {
          if (!canWork()) return;
          if (editorWarmPhase.current === 'shaders') { warmEffects(); return; }
          editorWarmPhase.current = 'mounting';
          const c = document.createElement('canvas'); c.width = 120; c.height = 160;
          const g = c.getContext('2d');
          if (!g) { editorWarmPhase.current = 'done'; return; }
          const gr = g.createLinearGradient(0, 0, 120, 160);
          gr.addColorStop(0, '#6b8fb5'); gr.addColorStop(0.5, '#d9b38c'); gr.addColorStop(1, '#3a4a3f');
          g.fillStyle = gr; g.fillRect(0, 0, 120, 160);
          setEditorPrewarm(c.toDataURL('image/jpeg', .9));
          unmountTimer = window.setTimeout(() => {
            setEditorPrewarm(null);
            editorWarmPhase.current = 'shaders';
            warmEffects();
          }, 2600);
        });
      }, quietFor + 20);
    }
    const interrupt = () => {
      if (editorWarmPhase.current === 'done') return;
      lastInput = performance.now();
      window.clearTimeout(unmountTimer);
      if (idle) window.cancelIdleCallback(idle);
      idle = 0;
      if (editorWarmPhase.current === 'mounting') {
        setEditorPrewarm(null);
        editorWarmPhase.current = 'shaders';
      }
      schedule();
    };
    const events = ['pointerdown', 'scroll', 'visibilitychange'] as const;
    for (const event of events) document.addEventListener(event, interrupt, { passive: true, capture: true });
    schedule();
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      window.clearTimeout(unmountTimer);
      if (idle) window.cancelIdleCallback(idle);
      if (editorWarmPhase.current === 'mounting') editorWarmPhase.current = 'shaders';
      setEditorPrewarm(null);
      for (const event of events) document.removeEventListener(event, interrupt, true);
    };
  }, [currentView]);
  /* 記憶體快不夠（App 版由系統通知）或切到背景時，先把可以重建的快取放掉，降低被系統關掉的機會 */
  useEffect(() => watchMemoryPressure(), []);
  useEffect(() => {
    /* 切到背景就清快取只給網頁版（瀏覽器沒有記憶體警告可聽）。App 版有系統的記憶體警告（watchMemoryPressure），
       真的不夠時才清；不然每次切出去再回來，文字點陣、預覽圖全部要重做 —— 回來後一動就卡、字也可能沒置中 */
    const onHide = () => { if (document.visibilityState === 'hidden' && !isNative()) trimMemory('background'); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);

  const handleDiscardResume = async () => {
    setResume(null);
    await Promise.all([clearCollageDraft(), clearToolDraft()]);
  };

  /* 「要繼續上次的編輯嗎？」：App 裡改用原生的詢問框，深色玻璃（跟「儲存」旁 ⋯ 選單同一種材質）。外掛不在才用網頁的框 */
  /* 主頁一出來就問：開機畫面開始淡出（主頁已經畫好放在後面）的那一刻。
     原生的框疊在整個網頁上面，以前開機畫面還沒退就跳出來；後來改成退完再等 0.45 秒又太慢 */
  const [homeShown, setHomeShown] = useState(false);
  useEffect(() => {
    let t = 0;
    const done = () => !document.getElementById('boot') || !document.documentElement.classList.contains('booting');
    /* 主頁一露出來（開機畫面開始淡出的那一刻）就問，不再多等 */
    /* 主頁露出來（開機畫面開始淡出）之後再等 0.5 秒 */
    const go = () => { if (!t) t = window.setTimeout(() => setHomeShown(true), 500); };
    if (done()) { go(); return () => window.clearTimeout(t); }
    const ob = new MutationObserver(() => { if (done()) { ob.disconnect(); go(); } });
    ob.observe(document.body, { childList: true });
    ob.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => { ob.disconnect(); window.clearTimeout(t); };
  }, []);
  /* 上次沒做完的一律先問（不管是正常離開還是被系統關掉） */
  const resumeAsk = homeShown && draftChecked && !!resume && currentView === 'home';
  const [webResumeFallback, setWebResumeFallback] = useState(false);
  const resumeActs = useRef({ go: handleResume, drop: handleDiscardResume });
  resumeActs.current = { go: handleResume, drop: handleDiscardResume };
  useEffect(() => {
    if (!resumeAsk || resuming || !nativeAsk || webResumeFallback || !resume) return;
    let live = true;
    /* 手機上的自動測試（Debug 版、-abaiQA）用：詢問框出現期間可以直接選「繼續編輯」（原生框網頁點不到） */
    (window as any).__abaiQAResume = () => { void closeNativeDialog(); void resumeActs.current.go(); };
    void nativeDialog({
      title: '要繼續上次的編輯嗎？',
      message: `上次在「${TOOL_NAMES[resume.kind]}」還有沒完成的內容`,
      buttons: [{ id: 'resume', title: '繼續編輯', role: 'primary' }, { id: 'discard', title: '重新開始' }],
      style: 'dark',
    }).then(id => {
      if (!live) return;
      if (id === null) { setWebResumeFallback(true); return; }
      if (id === 'resume') void resumeActs.current.go();
      else if (id === 'discard') void resumeActs.current.drop();
    });
    return () => { live = false; delete (window as any).__abaiQAResume; void closeNativeDialog(); };
  }, [resumeAsk, resuming, nativeAsk, webResumeFallback, resume]);

  return (
    <div className="abai-shell">
     <div className="abai-frame">
      {/* 測試網站網址加上 ?motion：動畫時長面板 */}
      {motionTunerOn && <MotionTuner />}
      {creativeImporting && createPortal(
        <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black" data-creative-import-loading="1">
          <ImportSpinner belowStatusBar />
        </div>, document.body)}
      {(isImporting || (resuming && currentView === 'home')) && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black">
          <ImportSpinner belowStatusBar text={resuming && !isImporting ? '草稿還原中' : undefined} />
        </div>
      )}

      {/* 儲存中但還沒滿 250ms：只放一層看不見的擋板（存檔中不能再改圖），不變暗、不轉圈 */}
      {exitPromptOpen && exitPromptBusy && !exitSpinner && <div className="fixed inset-0 z-[300]" aria-hidden />}
      {exitPromptOpen && (!nativeAsk || webExitFallback || exitPromptBusy) && (!exitPromptBusy || exitSpinner) && (
        <div className={`fixed inset-0 z-[300] flex items-center justify-center bg-black/80 backdrop-blur-sm px-8 animate-in fade-in ${exitPromptBusy ? 'duration-300' : 'duration-200'}`}>
          <div role="dialog" aria-modal="true" aria-labelledby="exit-draft-title" className={`w-full max-w-[320px] min-h-[248px] p-6 text-center flex items-center justify-center ${exitPromptBusy ? 'bg-transparent' : 'rounded-3xl bg-[#141414] border border-white/10 shadow-2xl animate-in zoom-in-95 duration-200'}`}>
            {exitPromptBusy ? (
              <div className="animate-in fade-in duration-300" aria-live="polite">
                <HistoryLoadingIndicator />
              </div>
            ) : (
              <div className="w-full animate-in fade-in duration-200">
                <p id="exit-draft-title" className="text-white font-black tracking-wide">是否儲存為草稿</p>
                <div className="mt-6 flex flex-col gap-2">
                  <button onClick={() => resolveExit('save')} className="h-12 rounded-full bg-white text-black font-black tracking-widest text-sm active:scale-[0.98] transition-transform">儲存</button>
                  <button onClick={() => resolveExit('discard')} className="h-12 rounded-full border border-white/15 text-white/70 font-bold tracking-widest text-sm active:scale-[0.98] transition-transform">放棄</button>
                  <button onClick={() => resolveExit('cancel')} className="h-12 rounded-full border border-white/15 text-white/70 font-bold tracking-widest text-sm active:scale-[0.98] transition-transform">取消</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <input
        type="file"
        ref={addPhotosInputRef}
        className="hidden"
        data-max={Math.max(1, (Object.keys(editorRawMap).length ? BATCH_RAW_MAX : BATCH_MAX) - editorImages.length)}
        data-raw-max={Math.max(1, BATCH_RAW_MAX - editorImages.length)}
        multiple
        accept={RAW_ACCEPT}
        onChange={handleAddPhotosChange}
      />

      {/* 編輯可以一次選多張（批量編輯）；只選一張時就是一般的單張流程 */}
      <input
        type="file"
        ref={fileInputRef}
        data-import-hero="edit"
        data-pick-modes
        className="hidden"
        data-max={BATCH_MAX}
        data-raw-max={BATCH_RAW_MAX}
        multiple
        accept={RAW_ACCEPT}
        onChange={handleFileChange}
      />

      <input
        type="file"
        ref={collageFileInputRef}
        data-creative-picker=""
        className="hidden"
        accept={MEDIA_ACCEPT}
        multiple
        data-max={9}
        data-pick-hint="選 1～9 張照片"
        onChange={(e) => {
          const files = Array.from(e.target.files || []) as File[];
          if (files.length) handleImportToCollage(files);
          if (collageFileInputRef.current) collageFileInputRef.current.value = '';
        }}
      />

      <input type="file" ref={templateFileInputRef} data-home-template-input
        className="hidden" accept={RAW_ACCEPT} multiple onChange={e => {
          const template = HOME_TEMPLATES.find(item => item.id === e.currentTarget.dataset.templateId);
          const files = Array.from(e.currentTarget.files || []);
          delete e.currentTarget.dataset.templateId;
          if (template?.kind === 'edit' && files.length) {
            setCreativeImporting(false);
            void handleFileChange(e, template);
            e.currentTarget.value = '';
            return;
          }
          e.currentTarget.value = '';
          if (!template || !files.length) { setCreativeImporting(false); return; }
          if (template.kind === 'collage') { void handleImportToCollage(files, true, template); return; }
          setCreativeImporting(false);
          if (template.kind === 'pages') void handleImportToLayout(files.slice(0, template.count), template);
        }} />

      <input
        type="file"
        ref={beautyFileInputRef}
        data-import-hero="beauty"
        className="hidden"
        accept={RAW_ACCEPT}
        onChange={handleBeautyFileChange}
      />

      <input type="file" ref={matchFileInputRef} data-import-hero="match" className="hidden" accept={RAW_ACCEPT} onChange={handleMatchFileChange} />
      <input type="file" ref={matchRefInputRef} className="hidden" accept={RAW_ACCEPT} onChange={e => { resetPageScroll(); handleMatchRefChange(e); }} />

      <input 
        type="file" 
        data-allow-alpha=""
        ref={layoutFileInputRef} 
        className="hidden" 
        accept={MEDIA_ACCEPT}
        multiple
        data-max={LAYOUT_IMPORT_MAX}
        data-pick-hint={`選 1～${LAYOUT_IMPORT_MAX} 張照片`}
        onChange={(e) => {
          const files = (Array.from(e.target.files || []) as File[]).slice(0, LAYOUT_IMPORT_MAX);
          if (files.length > 0) handleImportToLayout(files);
          if (layoutFileInputRef.current) layoutFileInputRef.current.value = '';
        }}
      />

      {/* 上次還沒做完的東西：先問，不要直接跳進去（被系統關掉的那種會自動接回，見上面） */}
      {resumeAsk && (!nativeAsk || webResumeFallback) && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/80 backdrop-blur-sm px-8 animate-in fade-in duration-200">
          <div className="w-full max-w-[320px] rounded-3xl bg-[#141414] border border-white/10 p-6 text-center shadow-2xl animate-in zoom-in-95 duration-200">
            <p className="text-white font-black tracking-wide">要繼續上次的編輯嗎？</p>
            <p className="mt-2 text-[12px] leading-relaxed text-white/45">
              上次在「{TOOL_NAMES[resume.kind]}」還有沒完成的內容
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <button
                onClick={() => {void handleResume();}}
                disabled={resuming}
                className="h-12 rounded-full bg-white text-black font-black tracking-widest text-sm active:scale-95 transition-transform disabled:opacity-60"
              >
                {resuming ? '載入中…' : '繼續編輯'}
              </button>
              <button
                onClick={handleDiscardResume}
                disabled={resuming}
                className="h-12 rounded-full border border-white/15 text-white/70 font-bold tracking-widest text-sm active:scale-95 transition-transform disabled:opacity-60"
              >
                重新開始
              </button>
            </div>
          </div>
        </div>
      )}

      <React.Suspense fallback={<ToolLoading />}>
      {currentView === 'home' && (
        <HomePage 
          dockReturnFrom={dockReturnFrom}
          dockBlockReason={mediaPickerOpen ? 'picker' : resumeAsk || resuming ? 'dialog' : undefined}
          navigationBlocked={resumeAsk || resuming || isImporting || creativeImporting || mediaPickerOpen || !homeShown}
          projectIndexReady={projectIndexReady}
          projectDrafts={[
            ...(draftChecked && resume && !editableProjects.some(p=>p.at===resume.at) && !layoutProjects.some(p=>p.at===resume.at)
              ? [{id:'current',title:TOOL_NAMES[resume.kind],at:resume.at,status:'draft' as const,open:()=>{void handleResume();},
                  thumbnail:(signal?:AbortSignal)=>resume.kind==='layout'?loadLayoutProjectThumbnail(undefined,signal):loadEditableProjectThumbnail(undefined,signal),
                  duplicate:(ready?: ProjectCopyCommitted)=>resume.kind==='layout'?duplicateLayoutProject(undefined, copy => ready?.({ ...copy, id: 'layout:'+copy.id })):duplicateEditableProject(undefined, ready),
                  remove:async()=>{
                    const clear = resume.kind === 'layout' ? clearCollageDraft : clearToolDraft;
                    await clear();
                    preloadedDraft.current = null;
                    setResume(current => current?.at === resume.at && current.kind === resume.kind ? null : current);
                    return true;
                  }}] : []),
            ...editableProjects.map(project=>({id:project.id,title:TOOL_NAMES[project.tool],at:project.at,status:project.status,
              thumbnail:(signal?:AbortSignal)=>loadEditableProjectThumbnail(project.id,signal),
              duplicate:(ready?: ProjectCopyCommitted)=>duplicateEditableProject(project.id, ready),
              open:()=>{void handleResume({id:project.id,kind:project.tool});},
              remove:async()=>{
                const ok = await removeEditableProject(project.id);
                if (ok) {
                  setEditableProjects(list => list.filter(item => item.id !== project.id));
                  if (resume?.kind === project.tool && resume.at === project.at) preloadedDraft.current = null;
                  setResume(current => current?.kind === project.tool && current.at === project.at ? null : current);
                }
                return ok;
              }})),
            ...layoutProjects.map(project=>({id:'layout:'+project.id,title:TOOL_NAMES.layout,at:project.at,status:project.status,
              thumbnail:(signal?:AbortSignal)=>loadLayoutProjectThumbnail(project.id,signal),
              duplicate:(ready?: ProjectCopyCommitted)=>duplicateLayoutProject(project.id, copy => ready?.({ ...copy, id: 'layout:'+copy.id })),
              open:()=>{void handleResume({id:project.id,kind:'layout'});},
              remove:async()=>{
                const ok = await deleteLayoutProject(project.id);
                if (ok) {
                  setLayoutProjects(list => list.filter(item => item.id !== project.id));
                  if (resume?.kind === 'layout' && resume.at === project.at) preloadedDraft.current = null;
                  setResume(current => current?.kind === 'layout' && current.at === project.at ? null : current);
                  window.dispatchEvent(new Event('abai:projects-changed'));
                }
                return ok;
              }}))
          ].sort((a,b)=>b.at-a.at)}
          onOpenCamera={openCamera}
          onImportPhoto={handleGlobalImportClick} 
          onImportToCollage={handleCollageImportClick}
          onUseTemplate={handleUseTemplate}
          returnToTemplates={returnToTemplates}
          onTemplateReturnShown={() => setReturnToTemplates(false)}
          onOpenLayout={() => {
            layoutFileInputRef.current?.click();
          }}
          onOpenBeauty={handleBeautyImportClick}
          onOpenMatch={handleMatchImportClick}
          onOpenArt={() => { artFileInputRef.current?.click(); void ArtStudio.warm(); }}
          onOpenDotArt={() => {
            dotArtInputRef.current?.click();
            void DotArtStudio.warm();
            /* 使用者挑照片的這段時間，背景先把線稿模型下載、載好 */
            import('./utils/dotArt').then(m => m.warmLineArtModel()).catch(() => {});
          }}
        />
      )}

      <input ref={artFileInputRef} hidden type="file" accept={RAW_ACCEPT} onChange={async e => {
        const file=e.target.files?.[0];e.target.value='';if(!file)return;
        setIsImporting(true);setImportPreviewUrl(null);
        try {
          /* App 裡大照片先在原生端縮到藝術效果的工作尺寸，網頁不必解開整張原圖 */
          /* RAW 先用我們的 RAW 引擎沖（跟編輯器、其他工具同一個樣子），再從沖好的原生檔縮到工作尺寸 */
          const dev=isNative()&&isRawFile(file)?await processImageFile(file,u=>setImportPreviewUrl(u)).catch(()=>null):null;
          const capped=isNative()?await import('./utils/nativeImage').then(m=>m.nativeImportCapped(dev??file,MOBILE_MAX_PIXELS)).catch(()=>null):null;
          await ArtStudio.warm();
          setArtImage(capped??ownEditorUrl(dev??await processImageFile(file,u=>setImportPreviewUrl(u))));
          setCurrentView('art');
        } catch (error) { alert(recoveryMessage(error, 'import')); }
        finally { setIsImporting(false);setImportPreviewUrl(null); }
      }}/>
      {currentView === 'art' && artImage && <ArtStudio initialSrc={artImage} onClose={() => void slideBack(() => { setCurrentView('home'); setArtImage(null); })} />}
      {/* 點陣文字：一次一張（跟美顏、仿色一樣，點照片就直接進）。data-instant：相簿點下去就直接進工具，
          不另外顯示「匯入中」（工具裡本來就有轉圈），左下先放相簿的縮圖，原檔在背景拿好再交進來 */}
      <input ref={dotArtInputRef} hidden type="file" accept="image/*" data-instant onChange={e => {
        const files = [...(e.target.files || [])]; e.target.value = ''; if (!files.length) return;
        setDotArtFiles(files.slice(0, 1)); setCurrentView('dotart');
      }}/>
      {currentView === 'dotart' && (dotArtFiles.length > 0 || dotArtThumb !== undefined) && <DotArtStudio initialFiles={dotArtFiles} placeholderThumb={dotArtThumb} onClose={() => void slideBack(() => { setCurrentView('home'); setDotArtThumb(undefined); })} />}
      {currentView === 'match' && matchImage && (
        <ColorMatchStudio
          imageSrc={matchImage}
          referenceSrc={matchRef}
          referenceLoading={matchReferenceLoading}
          initialState={toolDraftState}
          onRequestExit={requestExit}
          onCancel={(keepDraft = false) => {
            leaveTool(keepDraft, () => { setMatchImage(null); setMatchRef(null); });
          }}
          onHome={() => leaveTool(false, () => { setMatchImage(null); setMatchRef(null); })}
          onImportNew={handleMatchImportClick}
          onSendToEditor={handleBeautyToEditor}
        />
      )}

      {currentView === 'beauty' && beautyImage && (
        <BeautyStudio
          key={beautyKey}
          imageSrc={beautyImage}
          initialState={toolDraftState}
          onRequestExit={requestExit}
          onCancel={(keepDraft) => {
            leaveTool(keepDraft, () => setBeautyImage(null));
          }}
          onHome={(keepDraft) => {
            leaveTool(keepDraft, () => setBeautyImage(null));
          }}
          onImportNew={handleBeautyImportClick}
          onSendToEditor={handleBeautyToEditor}
        />
      )}

      {currentView === 'layout' && (
        <GridLayoutTool 
          key={layoutKey}
          onRequestExit={requestExit}
          onHome={() => {
            finishExit(() => {
              setCurrentView('home');
              setLayoutInitialFiles([]);
              setLayoutTemplate(null);
            });
          }}
          initialFiles={layoutInitialFiles}
          initialTemplate={layoutTemplate}
          initialState={toolDraftState}
          histKey={histKey}
          lutList={LUT_LIST}
          onImportNew={() => {
            layoutFileInputRef.current?.click();
          }}
        />
      )}

      {currentView === 'collage' && (
        <CollageTool 
          key={collageKey}
          onRequestExit={requestExit}
          onHome={(keepDraft) => {
            leaveTool(keepDraft, () => {
              setCollageInitialFile(null);
              setCollageExtras([]);
              setCollageTemplate(null);
            });
          }}
          initialFile={collageInitialFile}
          onInitialImportSettled={creativeImportFile.current === collageInitialFile && collageInitialFile ? finishCreativeImport : undefined}
          initialExtras={collageExtras}
          initialTemplate={collageTemplate}
          initialState={toolDraftState}
          histKey={histKey}
          lutList={LUT_LIST}
          simple={collageSimple}
          onImportNew={collageSimple ? handleSimpleCollageImportClick : handleCollageImportClick}
        />
      )}

      {currentView === 'camera' && (
        <CameraInterface 
          onHome={() => setCurrentView('home')}
          lutList={LUT_LIST}
          onImportNew={handleGlobalImportClick}
        />
      )}

      {/* 開機預熱：主頁閒下來後，在看不見的地方用一張小圖把編輯器完整打開一次（約 2.5 秒）再關掉。
          第一次打開編輯器要做的準備（程式第一次執行的編譯、GPU 繪圖程式、濾鏡表格、背景的人像／仿色）
          都在這時候先做完 —— 使用者第一次真正導入時就跟第二次一樣快，不會「剛開始卡、之後不卡」。
          離開主頁（點任何工具）的那一刻立刻收掉，不會跟真正的編輯器同時存在 */}
      {editorPrewarm && currentView === 'home' && (
        <div data-prewarm aria-hidden style={{ position: 'fixed', left: 0, top: 0, width: '100vw', height: '100dvh', transform: 'translate3d(-300vw,0,0)', opacity: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: -1, contain: 'strict' }}>
          <React.Suspense fallback={null}>
          <ImageEditor prewarm compactBottomBar fullTabs imageSrc={editorPrewarm} lutList={LUT_LIST}
            onSave={prewarmNoop} onCancel={prewarmNoop} onHome={prewarmNoop} onImportNew={prewarmNoop} />
          </React.Suspense>
        </div>
      )}
      {currentView === 'editor' && editorImage && (
        <ImageEditor 
          key={editorKey}
          compactBottomBar
          fullTabs
          imageSrc={editorImage}
          raw={editorRaw && editorRaw.src === editorImage ? editorRaw : null}
          rawMap={editorRawMap}
          batchSrcs={editorImages}
          onAddPhotos={handleAddPhotosClick}
          initialState={toolDraftState}
          histKey={histKey}
          lutList={LUT_LIST}
          onSave={handleEditorSave}
          onCancel={handleEditorCancel}
          onHome={handleEditorSave}
          onRequestExit={requestExit}
          onImportNew={handleGlobalImportClick}
          originalFile={editorFile}
        />
      )}
      </React.Suspense>
     </div>
    </div>
  );
};

export default App;
