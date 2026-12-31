import { qaExpose } from '../utils/qaExpose';
import { MembershipPlans } from './MembershipPlans';
import { lifetimeMembership } from '../utils/lifetimeMembership';
import { HomeTemplateGallery } from './HomeTemplateGallery';
import type { HomeTemplate } from '../utils/homeTemplates';
import { useDockReturnReady, type DockReturnCase, type DockExit } from '../utils/dockReturnTiming';
import { mediaPickerExit, watchMediaPicker } from '../utils/pickerVisibility';
import { transitionDone } from '../utils/pageTransition';
import type { ProjectCopyCommitted } from '../utils/projectCapacity';
import { House, Grid2X2, Folder, UserRound, Plus, Ellipsis, Trash2, CopyPlus } from 'lucide-react';
import { copyStabilityReport } from '../utils/stability';
import { dropImgOnUnmount } from '../utils/imgRelease';
import { AbaiLogo } from './AbaiLogo';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { sec as motionSec, ms as motionMs } from '../utils/motionTimings';
import { Icon } from './Icon';
import { LOCALES, changeLocale, getLocale, t } from '../utils/locale';
import { isNative } from '../utils/native';
import { nativeDialog, closeNativeDialog, openGlassMenu, closeNativeProjectMenu, nativeSheet, closeNativeSheet, onNativeSheet, useNativeHomeTabs, type NativeSheetPage } from '../utils/nativeGlass';
import { haptic } from '../utils/haptics';
import {
  type AuthUser, isAuthReady, authErrText, getUser, onAuthChange,
  signUpWithPassword, signInWithPassword, sendPasswordReset,
  sendEmailOtp, verifyEmailOtp, signInWithProvider, signOut, deleteAccount,
} from '../utils/auth';
import { loadAvatar, saveAvatarFromFile, removeAvatar } from '../utils/avatar';
import { installHomeScroll } from '../utils/homeScroll';
import { PREMIUM_GLASS } from '../utils/premiumGlass';
import { makeProjectCoverCache, type ProjectCoverCache } from '../utils/projectCoverCache';

const CONTACT_EMAIL = 'chi888969930522@gmail.com';
const CONTACT_MAILTO = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('ABAI 問題反饋')}`;
const CONTACT_IG = 'abai_is.perfect';
const CONTACT_IG_URL = 'https://www.instagram.com/abai_is.perfect/';
const SETTINGS_GLASS = PREMIUM_GLASS;

interface HomePageProps {
  onOpenCamera: () => void;
  onImportPhoto: () => void;
  onImportToCollage: () => void;
  onUseTemplate: (template: HomeTemplate) => void;
  returnToTemplates?: boolean;
  onTemplateReturnShown?: () => void;
  onOpenLayout: () => void;
  onOpenBeauty: () => void;
  onOpenMatch: () => void;
  onOpenArt: () => void;
  /** 點陣文字（圖片轉點字圖案） */
  onOpenDotArt?: () => void;
  projectDrafts?: ProjectCard[];
  projectIndexReady?: boolean;
  navigationBlocked?: boolean;
  dockReturnFrom?: DockReturnCase;
  dockBlockReason?: DockReturnCase | 'picker';
}

type ProjectFilter = 'all' | 'draft' | 'saved';
const PROJECT_FILTERS = [{id:'all',name:'所有'},{id:'draft',name:'草稿'},{id:'saved',name:'已儲存'}] as const;

type ProjectCard = {
  id: string;
  title: string;
  at: number;
  status: Exclude<ProjectFilter, 'all'>;
  open: () => void;
  remove?: () => Promise<boolean>;
  duplicate?: (onCommitted?: ProjectCopyCommitted) => Promise<boolean>;
  thumbnail?: (signal?: AbortSignal) => Promise<string | null>;
};

function ProjectCover({ project, cache, active, onMenu, menuOpen }: {
  project: ProjectCard;
  cache: ProjectCoverCache;
  active: boolean;
  menuOpen: boolean;
  onMenu: (el: HTMLButtonElement) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const cover = useRef(project);
  cover.current = project;
  const [retry, refresh] = useState(0);
  const preview = cache.url(project);
  const key = cache.keyOf(project);
  /* 專案沒有數量上限：離螢幕一頁以上的封面拿掉圖（小圖還留在快取，捲回來同一格就畫好），記憶體不跟著專案數變多 */
  const [near, setNear] = useState(true);
  useEffect(() => {
    const el = host.current;
    if (!active || !el || !('IntersectionObserver' in window)) return;
    const o = new IntersectionObserver(entries => setNear(entries[entries.length - 1].isIntersecting), { root: el.closest('[data-project-scroll]'), rootMargin: '100% 0px' });
    o.observe(el);
    return () => o.disconnect();
  }, [active]);
  useEffect(() => {
    const el = host.current;
    if (!active || !cover.current.thumbnail || !el) return;
    if (cache.url(cover.current)) {
      if (!preview) refresh(i => i + 1);
      return;
    }
    let live = true, visible = false, pending = false, timer = 0;
    const request = () => {
      if (!live || !visible || pending) return;
      if (cache.url(cover.current)) { refresh(i => i + 1); return; }
      const delay = cache.retryDelay(cover.current);
      if (delay > 0) {
        if (Number.isFinite(delay)) timer = window.setTimeout(request, delay + 12);
        return;
      }
      const work = cache.load(cover.current, 10);
      if (!work) return;
      pending = true;
      void work.then(() => {
        pending = false;
        if (!live) return;
        if (cache.url(cover.current)) refresh(i => i + 1);
        else request();
      });
    };
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      visible = entries.some(e => e.isIntersecting);
      window.clearTimeout(timer);
      if (visible) request();
    }, { root: el.closest('[data-project-scroll]'), rootMargin: '36px' }) : null;
    if (observer) observer.observe(el); else { visible = true; request(); }
    return () => { live = false; window.clearTimeout(timer); observer?.disconnect(); };
  }, [cache, key, active, retry]);
  return (
    <div ref={host} data-project-card={project.id} className="relative aspect-square min-w-0 overflow-hidden bg-[#191919]">
      <button type="button" onClick={project.open} aria-label={`開啟${project.title}專案`}
        className="absolute inset-0 flex items-center justify-center text-white/35">
        <Folder size={24} strokeWidth={1.6} aria-hidden="true" />
        {preview && near && <img src={preview} decoding="sync" onError={() => { cache.invalidate(project, preview); refresh(i => i + 1); }} alt=""
          className="absolute inset-0 h-full w-full object-cover" />}
      </button>
      {project.remove && <button type="button" data-project-more aria-label={`${project.title}專案選項`}
        aria-expanded={menuOpen} aria-haspopup="menu" onClick={event => onMenu(event.currentTarget)}
        className="absolute right-0 top-0 flex h-11 w-11 items-start justify-end pr-[7px] pt-[6px] text-white">
        <Ellipsis size={20} fill="currentColor" strokeWidth={1.7} aria-hidden="true" className="drop-shadow-[0_0_2px_rgba(0,0,0,0.3)]" />
      </button>}
    </div>
  );
}

/** Material Symbols 沒有 IG 的標誌，自己畫：圓角方框 + 鏡頭圓 + 右上角那點 */
const InstagramGlyph: React.FC<{ className?: string }> = ({ className = 'w-[18px] h-[18px]' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="5.4" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="12" cy="12" r="4.1" stroke="currentColor" strokeWidth="1.9" />
    <circle cx="17.2" cy="6.8" r="1.15" fill="currentColor" />
  </svg>
);

/** 還沒有內容的格子：跟上面那排功能按鈕同一個底色，不要另外畫斜線 */

/* ── 暫時的：拿來看效果用的示意圖 ──────────────────────────────
   主視覺、橫幅和推薦可以挑一張圖看看排起來長什麼樣。
   圖縮小後存在這台裝置的 localStorage，不會上傳任何地方。
   之後接上真的資料時，把 preview 這一整組（常數、狀態、那顆 input、
   以及各處的 onClick）拿掉就行，版面完全不用動。 */
const PREVIEW_KEY = (k: string) => `abai:preview:${k}`;
/** 橫幅本來自己一格，換成統一的鍵之後把舊的搬過來，已經挑過的圖不會不見 */
const PROMO_BG_KEY = 'abai:promoBg';
/** 各處示意圖縮到多大（長邊）。推薦卡片儲存較小的預覽 */
const PREVIEW_MAX: Record<string, number> = { hero: 1080, promo: 1080 };
const previewMaxOf = (k: string) => PREVIEW_MAX[k] ?? 720;

/** 這次打開 App，主頁入口方塊的進場已經播過了（之後回主頁直接在原位，不重播） */
let homeTilesEntered = false;
let homeFallbackDockEntered = false;
const TOOL_TILES = [
  { icon: 'collage_layout', label: '創意拼圖', key: 'collage' },
  { icon: 'grid_view', label: '跨頁拼圖', key: 'layout' },
  { icon: 'magic_button', label: '美顏', key: 'beauty' },
  { icon: 'palette_round', label: '仿色', key: 'match' },
] as const;

const TILE_RATIO = "3 / 4";

/** 修圖首頁只放五張直式推薦預覽；歷史專案完整留在「我的」。 */
const HOME_RECOMMENDATIONS = Array.from({ length: 5 }, (_, i) => ({
  name: `推薦 ${String(i + 1).padStart(2, '0')}`,
  key: `recommend${i}`,
}));

/* 驗證碼長度。
   OTP_LEN ＝ Supabase 後台設定的位數（預設 6）。打滿這個數字就自動送出，
             使用者不用再按一次「登入」。
   OTP_MAX ＝ 輸入框最多收幾位。後台的 OTP Length 可以調到 10，萬一哪天改了
             設定，多出來的位數也不會被輸入框吃掉，手動按登入照樣過得去。
   正不正確一律交給伺服器判斷，前端只管長度。 */
const OTP_LEN = 6;
const OTP_MAX = 10;

interface Account { kind: 'phone' | 'email'; id: string; at: number; photo: string | null }

/** 顯示用的名字：信箱就取 @ 前面那一段，手機號就整串 */
const displayName = (a: Account): string =>
  a.kind === 'email' ? (a.id.split('@')[0] || a.id) : a.id;

/** 把登入中的使用者換成畫面用的格式 */
const toAccount = (u: AuthUser | null): Account | null =>
  u ? { kind: 'email', id: u.email || u.id, at: u.createdAt, photo: u.photo } : null;

/**
 * 頭貼。優先序：
 *   ① 自己上傳的（存在這台裝置）—— 使用者親手挑的，最優先
 *   ② 第三方帶過來的（Google 有；Apple 與 Email 不給）
 *   ③ 名字第一個字做的字母頭貼 —— 讓沒有照片的帳號也長得像個帳號，
 *      而不是一律灰色人形。底色由名字算出來，同一個帳號永遠同一個顏色。
 *
 * ② 是外部網址，載不出來（沒網路、被擋掉）就自動退回 ③。
 */
const LETTER_HUES = [212, 340, 24, 152, 268, 46, 190, 320];

const SETTINGS_TITLE = { language: '語言', terms: '使用條款', privacy: '隱私權政策', contact: '問題反饋', faq: '常見問題', details: '應用程式詳情' } as const;
type ProfileDestination = keyof typeof SETTINGS_TITLE;

function ProfileGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return <section data-profile-group className="mb-[30px]" aria-label={t(title)}>
    <h2 className="mb-[8px] px-5 text-[14px] font-normal leading-5 text-[#929292]">{t(title)}</h2>
    <div className="overflow-hidden rounded-[22px] bg-[#1A1A1A]">{children}</div>
  </section>;
}

function ProfileRow({ title, value, action, href, divider = false }: {
  title: string; value?: string; action?: () => void; href?: string; divider?: boolean;
}) {
  const row = <><span className="min-w-0 flex-1 truncate text-left">{t(title)}</span>
    {value && <span className="min-w-0 max-w-[58%] shrink truncate text-right text-[#929292]">{value}</span>}
    {(action || href) && <svg aria-hidden="true" width="13" height="13" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[#717171]"><path d="m6 3 5 5-5 5" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" /></svg>}
  </>;
  const className = 'flex min-h-[52px] w-full items-center gap-2 px-5 py-2 text-[16px] leading-6 text-white';
  return <div>{divider && <div aria-hidden="true" className="mx-5 h-px bg-white/[0.08]" />}
    {href ? <a href={href} target={href.startsWith("mailto:") ? undefined : "_blank"} rel="noopener noreferrer" className={className}>{row}</a>
      : action ? <button type="button" onClick={action} className={className}>{row}</button>
      : <div className={className}>{row}</div>}
  </div>;
}

/* 使用條款／隱私權政策（範本，正式上架前請依實際營運主體與服務內容由法務確認） */
const LEGAL: Record<'terms' | 'privacy', { updated: string; intro?: string; sections: [string, string][] }> = {
  terms: {
    updated: '2026 年 11 月',
    sections: [
      ['一、服務說明', 'Abai 是獨立開發的影像編輯 App，提供照片與影片的編輯、拼圖、相機及特效等功能。使用 Abai 即表示您同意本條款。功能將隨版本持續更新與調整。'],
      ['二、您的內容', '您匯入、拍攝及製作的照片、影片與作品，權利均歸屬於您或原權利人，Abai 不主張任何權利。'],
      ['三、展示素材', 'App 內用於展示模板效果的人物照片，均已取得權利人授權，僅供展示，恕不提供下載或另作他用。'],
      ['四、帳號', '登入為選用功能，未登入亦可使用全部編輯功能。請妥善保管帳號資訊；可隨時於 App 內刪除帳號。'],
      ['五、使用規範', '1.請以合法、正當的方式使用 Abai。透過本 App 製作或分享的內容，不得侵害他人著作權、肖像權、隱私權或其他權益。\n\n2.不得將本 App 用於任何違法用途，亦不得利用本 App 製作或散布違法、不實、騷擾、歧視或其他違反公序良俗的內容。\n\n3.嚴禁對本 App 進行破解、反向工程、竄改或以任何方式干擾其正常運作；如有違反，Abai 保留依法追究其責任之權利。'],
      ['六、問題回報', 'Abai 會持續更新與改善功能。使用上如遇任何問題，歡迎透過「問題反饋」與我們聯繫，將儘速處理。'],
      ['七、條款修訂', '本條款如有修訂，將於 App 內公告，修訂後繼續使用即視為同意。本條款以中華民國法律為準據法。'],
      ['八、聯絡我們', `如有任何疑問或建議，請透過「問題反饋」聯繫：\n${CONTACT_EMAIL}`],
    ],
  },
  privacy: {
    updated: '2026 年 11 月',
    sections: [
      ['一、照片與影片', 'Abai 的所有編輯皆於您的裝置上完成，草稿亦僅儲存於本機。Abai 未設置自有伺服器，不會上傳您的照片或影片。'],
      ['二、裝置權限', '相機權限僅於拍攝時使用；照片權限僅於匯入照片或儲存作品時使用。您可隨時於系統設定中調整權限。'],
      ['三、帳號資料', '登入為選用功能。登入後，帳號資料由 Supabase 保存，僅用於辨識帳號，不包含任何照片或影片。使用 Google 或 Apple 登入時，另適用其隱私權政策。'],
      ['四、資料刪除', '您可於 App 內刪除帳號，帳號資料將一併刪除。裝置上的草稿可由您隨時自行刪除。'],
      ['五、政策修訂', '本政策如有修訂，將於 App 內公告。'],
      ['六、聯絡我們', `如對隱私權有任何疑問，請透過「問題反饋」聯繫：\n${CONTACT_EMAIL}`],
    ],
  },
};
/* 條款排版交給瀏覽器的標準中文排版（標點不會出現在行首）；不好看的地方直接微調文字 */
const LegalText: React.FC<{ doc: 'terms' | 'privacy' }> = ({ doc }) => {
  const d = LEGAL[doc];
  return (
    <div className="max-h-[56vh] overflow-y-auto overflow-x-hidden no-scrollbar pr-1 pl-2 flex flex-col gap-4 text-left" style={{ touchAction: 'pan-y', overflowWrap: 'anywhere' }}>
      {d.intro && <div className="text-[12px] leading-[1.75] text-white/75">{d.intro}</div>}
      <div className="text-[10px] text-white/35">最後更新：{d.updated}</div>
      {d.sections.map(([h, body]) => (
        <div key={h} className="flex flex-col gap-1.5">
          <div className="text-[12px] font-bold text-white/85">{h}</div>
          {/* 「\n\n」分段（同一條裡的幾段，段與段之間留一點距離）；「\n」是指定的換行（聯絡方式：Email 單獨一行） */}
          {/* 同一條裡分成幾點（「\n\n」隔開、開頭寫「1.」）：排成編號條列，編號吊在左邊、段距很小，看起來是一整塊 */}
          <div className="flex flex-col gap-1">
            {body.split('\n\n').map((para, pi) => {
              const num = /^(\d+)\./.exec(para);
              const text = num ? para.slice(num[0].length) : para;
              const lines = text.split('\n').map((line, k) => <React.Fragment key={k}>{k > 0 && <br />}{line}</React.Fragment>);
              return num
                ? <div key={pi} className="flex text-[11.5px] leading-[1.75] text-white/60"><span className="shrink-0 w-[1.1em] text-white/45 tabular-nums">{num[1]}.</span><span className="min-w-0 flex-1">{lines}</span></div>
                : <div key={pi} className="text-[11.5px] leading-[1.75] text-white/60">{lines}</div>;
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

/** 首頁的預覽圖（主視覺、橫幅、推薦格）：整個 App 只從 localStorage 讀一次，之後回到主頁直接用 */
let previewCache: Record<string, string> | null = null;
/** 字標的進場動畫已經播過（同一次打開 App 只播一次） */
let wordmarkShown = false;
function readPreviews(): Record<string, string> {
  const next: Record<string, string> = {};
  try {
    const keys = [
      'hero', 'promo',
      ...HOME_RECOMMENDATIONS.map(item => item.key),
    ];
    for (const k of keys) {
      const v = localStorage.getItem(PREVIEW_KEY(k));
      if (v) next[k] = v;
    }
    // 橫幅舊版存在自己那一格，搬過來（只搬一次，新的那格沒東西才搬）
    if (!next.promo) {
      const old = localStorage.getItem(PROMO_BG_KEY);
      if (old) { next.promo = old; try { localStorage.setItem(PREVIEW_KEY('promo'), old); } catch { /* 存不了沒關係 */ } }
    }
  } catch { /* 私密瀏覽會擋 */ }
  return next;
}
/* 主視覺的圖一直留一份已解碼的在記憶體：回到主頁時新的 <img> 第一格就畫得出來，不會先黑一下 */
const heroKeep = typeof Image !== 'undefined' ? new Image() : null;
function keepDecoded(src: string | null) {
  if (!heroKeep || !src || heroKeep.src === src) return;
  heroKeep.src = src; heroKeep.decode?.().catch(() => {});
}



/* Google 的四色標誌畫成 PNG（交給原生的登入面板用，原生沒有這個圖示）：只畫一次 */
/* 一定要寫 width/height：沒寫的 SVG 圖片預設是 300×150，畫進正方形畫布就被壓扁了（之前看起來「怪怪的」就是這個） */
const GOOGLE_G_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-2.7-.4-3.9H24v7.1h12.1c-.2 1.9-1.6 4.7-4.5 6.6l-.04.3 6.5 5 .5.05c4.1-3.8 6.5-9.4 6.5-15.1z"/> <path fill="#34A853" d="M24 46c5.9 0 10.9-1.9 14.5-5.3l-6.9-5.3c-1.8 1.3-4.3 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-.3 0-6.7 5.2-.1.3C8 41.1 15.4 46 24 46z"/> <path fill="#FBBC05" d="M11.5 28.5c-.5-1.4-.7-2.9-.7-4.5s.3-3.1.7-4.5l0-.3-6.8-5.3-.2.1C2.9 17.1 2 20.4 2 24s.9 6.9 2.5 9.9l7-5.4z"/> <path fill="#EA4335" d="M24 10.6c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4.500 29.9 2 24 2 15.4 2 8 6.9 4.5 14.1l7 5.4C13.3 14.3 18.2 10.6 24 10.6z"/></svg>';
let googlePng: Promise<string | undefined> | null = null;
const googleGlyphPng = () => googlePng ??= new Promise<string | undefined>(res => {
  const im = new Image();
  im.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 96;
      c.getContext('2d')!.drawImage(im, 0, 0, 96, 96);
      const u = c.toDataURL('image/png'); c.width = c.height = 0; res(u);
    } catch { res(undefined); }
  };
  im.onerror = () => res(undefined);
  im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(GOOGLE_G_SVG);
});

const AvatarView: React.FC<{
  local: string | null;
  account: Account | null;
  size: number;
}> = ({ local, account, size }) => {
  const [remoteBad, setRemoteBad] = useState(false);
  const remote = account?.photo || null;
  useEffect(() => { setRemoteBad(false); }, [remote]);

  const src = local || (!remoteBad ? remote : null);
  if (src) {
    return (
      <img
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setRemoteBad(true)}
        className="w-full h-full object-cover"
        draggable={false}
      />
    );
  }

  if (account) {
    const name = displayName(account).trim();
    const ch = (name[0] || '?').toUpperCase();
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    const hue = LETTER_HUES[h % LETTER_HUES.length];
    return (
      <span
        className="w-full h-full flex items-center justify-center font-bold text-white select-none"
        style={{
          fontSize: Math.round(size * 0.42),
          background: `linear-gradient(140deg, hsl(${hue} 46% 42%), hsl(${(hue + 26) % 360} 44% 30%))`,
        }}
      >
        {ch}
      </span>
    );
  }

  /* Material Symbols 的大小就是 font-size，所以用外面這層帶進去（Icon 會繼承）。
     排版跟上面那個字母版一樣用 flex 置中 —— 圖示字型的「字身框」比圖案本身高
     （上下各留了基線與行距的空間），只靠 leading-none 收不掉，
     那段空白會把人像往下擠，看起來就是「偏下、沒有在正中間」。 */
  return (
    <span
      className="w-full h-full flex items-center justify-center leading-none"
      style={{ fontSize: Math.round(size * 0.62) }}
    >
      {/* 圖示字型的 class 自己固定 24px，外層字級帶不進去：直接指定（比原本大一點） */}
      <Icon name="person" className="!text-[30px]" />
    </span>
  );
};

import { PROJECT_FOLDER_PATH } from './CrossMediaIcons';

const NAV_ITEMS = [
  { id: 'home', label: '首頁', icon: House, symbol: 'house', selectedSymbol: 'house.fill' },
  { id: 'lib', label: '模板', icon: Grid2X2, symbol: 'square.grid.2x2', selectedSymbol: 'square.grid.2x2.fill' },
  { id: 'projects', label: '專案', icon: Folder, symbol: 'folder', selectedSymbol: 'folder.fill' },
  { id: 'me', label: '我的', icon: UserRound, symbol: 'person', selectedSymbol: 'person.fill' },
] as const;
type HomeTab = typeof NAV_ITEMS[number]['id'];

export const HomePage: React.FC<HomePageProps> = ({
  onOpenCamera, onImportPhoto, onImportToCollage, onUseTemplate, returnToTemplates, onTemplateReturnShown, onOpenLayout, onOpenBeauty, onOpenMatch, onOpenArt, onOpenDotArt, projectDrafts = [], projectIndexReady = true, navigationBlocked, dockReturnFrom, dockBlockReason,

}) => {
  const [nav, setNav] = useState<HomeTab>(() => returnToTemplates ? 'lib' : 'home');
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>('all');
  const [projectsPrimed, setProjectsPrimed] = useState(false);
  const [projectCovers] = useState(makeProjectCoverCache);
  const projectScroll = useRef<HTMLDivElement>(null);
  const [hiddenRemovals, setHiddenRemovals] = useState<ReadonlySet<string>>(() => new Set());
  const visibleProjects = projectDrafts.filter(project => !hiddenRemovals.has(project.id) && (projectFilter === 'all' || project.status === projectFilter));
  const currentProjects = useRef(visibleProjects);
  currentProjects.current = visibleProjects;
  const projectsSignature = visibleProjects.map(projectCovers.keyOf).join('|');
  const allProjects = useRef(projectDrafts);
  allProjects.current = projectDrafts;
  const allProjectsSignature = projectDrafts.map(projectCovers.keyOf).join('|');
  useEffect(() => {
    projectCovers.prune(allProjects.current);
  }, [projectCovers, allProjectsSignature]);
  useEffect(() => {
    if (!currentProjects.current.length || navigationBlocked || nav === 'projects') return;
    // Warm only the first row; the visible grid takes priority once opened.
    const warm = () => { for (const item of currentProjects.current.slice(0, 3)) projectCovers.load(item); };
    if (typeof window.requestIdleCallback === 'function') {
      const idle = window.requestIdleCallback(warm);
      return () => window.cancelIdleCallback(idle);
    }
    const timer = window.setTimeout(warm, 240);
    return () => window.clearTimeout(timer);
  }, [projectCovers, projectsSignature, navigationBlocked, nav]);
  useEffect(() => () => {
    projectCovers.clear();
    void closeNativeProjectMenu();
  }, [projectCovers]);

  const chooseProjectFilter = (filter: ProjectFilter) => {
    setProjectMenu(null);
    setProjectFilter(filter);
    if (projectScroll.current) projectScroll.current.scrollTop = 0;
  };
  const [projectMenu, setProjectMenu] = useState<{ id: string; left: number; top: number; anchor: HTMLButtonElement } | null>(null);
  const projectAction = useRef<HTMLButtonElement>(null);
  const projectDeletePending = useRef(new Set<string>());
  const deleteProject = async (id: string) => {
    const remove = allProjects.current.find(project => project.id === id)?.remove;
    if (!remove || projectDeletePending.current.has(id)) return;
    projectDeletePending.current.add(id);
    setHiddenRemovals(prev => new Set(prev).add(id));
    try {
      if (!await remove()) throw new Error('project-delete-failed');
    } catch {
      projectDeletePending.current.delete(id);
      setHiddenRemovals(prev => {
        const next = new Set(prev); next.delete(id); return next;
      });
      alert(t('無法移除專案，請重試。'));
    }
  };
  const projectCopyPending = useRef(false);
  const copyProject = async (id: string) => {
    const source = allProjects.current.find(project => project.id === id);
    const copy = source?.duplicate;
    if (!source || !copy || projectCopyPending.current) return;
    projectCopyPending.current = true;
    try {
      if (!await copy(clone => projectCovers.shareDecodedCover(source, clone))) {
        alert(t('無法複製專案，請確認手機的儲存空間。'));
        return;
      }
      if (navRef.current === 'projects') {
        if (projectFilter === 'saved') chooseProjectFilter('draft');
        else if (projectScroll.current) projectScroll.current.scrollTop = 0;
      }
    } catch {
      alert(t('無法複製專案，請確認手機的儲存空間。'));
    } finally {
      projectCopyPending.current = false;
    }
  };
  /* 真機測試用：原生選單點不到，直接叫同一個複製流程 */
  useEffect(() => { (window as any).__abaiQANav = (id: HomeTab) => switchTab(id); });
  useEffect(() => { (window as any).__abaiQACopyProject = copyProject; });
  useEffect(() => {
    if (!projectMenu) return;
    projectAction.current?.focus({ preventScroll: true });
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProjectMenu(null);
        projectMenu.anchor.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [projectMenu]);
  const [planOpen, setPlanOpen] = useState(false);
  const [lifetime, setLifetime] = useState(false);
  useEffect(() => {
    let current = true;
    void lifetimeMembership().then(active => { if (current && active) setLifetime(true); }).catch(() => {});
    return () => { current = false; };
  }, []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsPage, setSettingsPage] = useState<ProfileDestination>('language');
  const [appInfo, setAppInfo] = useState<{ version: string; build: string } | null>(null);
  useEffect(() => {
    if (!isNative()) return;
    let active = true;
    void import('@capacitor/app').then(({ App }) => App.getInfo()).then(info => {
      if (active) setAppInfo({ version: info.version, build: info.build });
    }).catch(() => {});
    return () => { active = false; };
  }, []);
  const openProfile = (page: ProfileDestination) => { setSettingsPage(page); setSettingsOpen(true); };
  const faqSections = [
    { head: t('不登入也能修圖嗎？'), body: t('可以。你不需要登入就能使用編輯工具。') },
    { head: t('到哪裡繼續編輯？'), body: t('在「專案」開啟已儲存的草稿。草稿保存在這台裝置，不會跨裝置同步。') },
    { head: t('刪除專案會影響已匯出的照片嗎？'), body: t('不會。刪除的是可續編的草稿，不會刪除相簿裡的成品。') },
  ];
  const infoSections = settingsPage === 'faq' ? faqSections
    : [{ head: t('版本'), body: appInfo?.version || '—' }, ...(appInfo?.build ? [{ head: t('組建版本'), body: appInfo.build }] : [])];
  const [copied, setCopied] = useState(false);

  /* 首頁與靈感是同一條捲軸的上下兩段：往下滑就到靈感，搜尋欄剛好在第一屏外面。 */
  const scrollRef = useRef<HTMLDivElement>(null);
  const libBoxRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HomeTab>(nav);
  const returningToTemplates = useRef(Boolean(returnToTemplates));
  useLayoutEffect(() => {
    if (!returningToTemplates.current) return;
    returningToTemplates.current = false;
    if (scrollRef.current && libBoxRef.current) scrollRef.current.scrollTop = libBoxRef.current.offsetTop;
    onTemplateReturnShown?.();
  }, [onTemplateReturnShown]);
  const previousTab = useRef<HomeTab>('home');
  const reducedMotion = useReducedMotion();
  const tabTransition = reducedMotion ? 'none' : 'transform 560ms cubic-bezier(0.22,1,0.36,1)';
  const projectAdjacent = nav === 'projects' || previousTab.current === 'projects';
  const stacked = nav === 'home' || nav === 'lib';

  /* --- 登入 ---
     真的帳號系統（Supabase）。四條路：Email 驗證碼、Email＋密碼、
     Google、Apple。登入狀態由 SDK 保管，重開 App 還在。 */
  const [account, setAccount] = useState<Account | null>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  /** id＝輸入信箱那一頁｜code＝輸入驗證碼｜busy＝正在等伺服器 */
  const [step, setStep] = useState<'id' | 'code' | 'busy'>('id');
  /** 用驗證碼還是用密碼 */
  const [mode, setMode] = useState<'otp' | 'password'>('otp');
  const [idInput, setIdInput] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [loginNote, setLoginNote] = useState('');
  const [cooldown, setCooldown] = useState(0);
  /** 用信箱登入的那一區要不要展開（預設收起來，畫面才乾淨） */
  const [emailOpen, setEmailOpen] = useState(false);
  const [delOpen, setDelOpen] = useState(false);
  const [delBusy, setDelBusy] = useState(false);
  /** 帳號設定那一頁（點頭像列右邊的箭頭進去），登出與刪除帳號都收在裡面 */
  const [acctOpen, setAcctOpen] = useState(false);
  /** 登出前再問一次 */
  const [outOpen, setOutOpen] = useState(false);

  /* --- 頭貼 ---
     只存在這台裝置（localStorage），不會上傳雲端。換帳號就換一張。 */
  const [avatar, setAvatar] = useState<string | null>(null);
  const [avatarErr, setAvatarErr] = useState('');
  qaExpose({ homeNav: setNav, homeFilter: setProjectFilter, homeLogin: setLoginOpen, homeLoginErr: setLoginErr, homeLoginNote: setLoginNote, homeLoginStep: setStep, homeEmail: setEmailOpen, homeDelete: setDelOpen, homeDeleteBusy: setDelBusy, homeLogout: setOutOpen, homePlan: setPlanOpen, homeCopied: setCopied });
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setAvatar(account ? loadAvatar(account.id) : null);
    setAvatarErr('');
  }, [account?.id]);

  const pickAvatar = async (f?: File | null) => {
    if (!f || !account) return;
    setAvatarErr('');
    try { setAvatar(await saveAvatarFromFile(account.id, f)); }
    catch (e: any) { setAvatarErr(e?.message || '這張圖片讀不進來'); }
  };

  /* 開 App 先問一次「現在誰登入著」，之後靠 onAuthChange 跟著變 ——
     第三方登入導回來、token 自動換新、在別的分頁登出，都會走到這裡。 */
  useEffect(() => {
    let alive = true;
    getUser().then(u => { if (alive) setAccount(toAccount(u)); }).catch(() => {});
    const off = onAuthChange(u => setAccount(toAccount(u)));
    return () => { alive = false; off(); };
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const idOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(idInput.trim());
  const pwOk = pw.length >= 6;

  /* --- 「等伺服器」的狀態，一定要有辦法自己走出來 ---
     原本只要進了 busy，畫面上每一顆按鈕都跟著鎖住；只要那個請求沒有回來
     （網路斷了、第三方登入視窗被關掉、伺服器卡住），就再也沒有東西會把
     step 換回去 —— 使用者看到的就是「所有按鈕都按不動」。
     現在每次進 busy 都會記下「失敗要退回哪一頁」並上一個 25 秒的鬧鐘，
     時間到就自己退回去、留一句話說明；成功／失敗都會把鬧鐘關掉。 */
  const busyRef = useRef<{ back: 'id' | 'code'; oauth: boolean } | null>(null);
  const busyTimer = useRef<any>(null);

  const endBusy = () => {
    busyRef.current = null;
    if (busyTimer.current) { clearTimeout(busyTimer.current); busyTimer.current = null; }
  };

  const beginBusy = (back: 'id' | 'code' = 'id', oauth = false) => {
    endBusy();
    busyRef.current = { back, oauth };
    setStep('busy');
    busyTimer.current = setTimeout(() => {
      const b = busyRef.current;
      if (!b) return;
      endBusy();
      setStep(b.back);
      setLoginErr(b.oauth ? '這次登入沒有完成，再試一次看看' : '連線好像卡住了，再試一次看看');
    }, 25000);
  };

  /* 第三方登入會把整個瀏覽器帶去別的網站。使用者中途按返回／關掉那個分頁時，
     回到這裡不會有任何事件通知我們「它失敗了」—— 所以自己在畫面重新被看到的
     那一刻檢查：還停在 busy 而且還沒登入，就把畫面放回去。 */
  useEffect(() => {
    const back = () => {
      const b = busyRef.current;
      if (!b || !b.oauth) return;
      if (document.visibilityState !== 'visible') return;
      endBusy();
      setStep('id');
      setLoginErr('這次登入沒有完成，再試一次看看');
    };
    document.addEventListener('visibilitychange', back);
    window.addEventListener('pageshow', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      window.removeEventListener('pageshow', back);
      if (busyTimer.current) clearTimeout(busyTimer.current);
    };
  }, []);

  /* 登入成功（不管走哪條路）就把鬧鐘關掉，免得等一下才響、又跳出一句錯誤 */
  useEffect(() => { if (account) endBusy(); }, [account]);

  const openLogin = () => {
    endBusy();
    setStep('id'); setIdInput(''); setPw(''); setCode('');
    setLoginErr(''); setLoginNote(''); setCooldown(0); setMode('otp'); setEmailOpen(false);
    autoTried.current = '';   // 重開登入頁＝全新的一次，之前試過的驗證碼不算數
    setLoginOpen(true);
  };

  /** 統一的錯誤處理：把英文訊息換成中文，並把畫面收回可操作的狀態 */
  const fail = (e: any, back: 'id' | 'code' = 'id') => {
    endBusy();
    setLoginErr(authErrText(e));
    setStep(back);
  };

  /** 驗證碼那條路：寄六位數到信箱（沒帳號就順便建一個） */
  const sendCode = async () => {
    if (!isAuthReady) { setLoginErr('後端尚未設定'); return; }
    if (!idOk) { setLoginErr('請輸入正確的電子郵件'); return; }
    setLoginErr(''); setLoginNote(''); beginBusy('id');
    try {
      await sendEmailOtp(idInput);
      endBusy();
      setStep('code'); setCooldown(60);
    } catch (e) { fail(e); }
  };

  const [resending, setResending] = useState(false);
  const resendCode = async () => {
    if (resending || cooldown > 0) return;
    setResending(true);
    setLoginErr('');
    try {
      await sendEmailOtp(idInput);
      setCooldown(60);
    } catch (error) {
      if ((error as {status?:number})?.status === 429) setCooldown(60);
      setLoginErr(authErrText(error));
    } finally { setResending(false); }
  };

  const submitCode = async (value = code) => {
    if (value.length < OTP_LEN) { setLoginErr(`請輸入信裡的 ${OTP_LEN} 位數驗證碼`); return; }
    setLoginErr(''); beginBusy('code');
    try {
      await verifyEmailOtp(idInput, value);
      endBusy();
      setLoginOpen(false);
    } catch (e) { fail(e, 'code'); }
  };

  /* 打滿位數就自動送出，不用再按「登入」。
     autoTried 記住「這一組數字已經自動試過了」——不然驗證失敗回到 code
     這一頁時，長度還是滿的，會無限重試。使用者改動任何一位就會變成新的
     組合，那時候才允許再自動送一次。 */
  const autoTried = useRef('');
  useEffect(() => {
    if (step !== 'code') return;
    if (code.length !== OTP_LEN) return;
    if (autoTried.current === code) return;
    autoTried.current = code;
    submitCode(code);
  }, [code, step]);

  /** 密碼那條路：先試登入，沒有這個帳號就註冊 */
  const submitPassword = async (intent: 'in' | 'up') => {
    if (!isAuthReady) { setLoginErr('後端尚未設定'); return; }
    if (!idOk) { setLoginErr('請輸入正確的電子郵件'); return; }
    if (!pwOk) { setLoginErr('密碼至少要 6 個字'); return; }
    setLoginErr(''); setLoginNote(''); beginBusy('id');
    try {
      if (intent === 'in') { await signInWithPassword(idInput, pw); endBusy(); setLoginOpen(false); return; }
      const r = await signUpWithPassword(idInput, pw);
      endBusy();
      if (r.needVerify) { setStep('id'); setLoginNote('驗證信寄出去了，去信箱點一下就完成註冊'); }
      else setLoginOpen(false);
    } catch (e) { fail(e); }
  };

  const forgotPw = async () => {
    if (!idOk) { setLoginErr('請先輸入你的電子郵件'); return; }
    setLoginErr(''); beginBusy('id');
    try { await sendPasswordReset(idInput); endBusy(); setStep('id'); setLoginNote('重設密碼的信寄出去了'); }
    catch (e) { fail(e); }
  };

  const oauth = async (p: 'google' | 'apple') => {
    if (!isAuthReady) { setLoginErr('後端尚未設定'); return; }
    setLoginErr(''); beginBusy('id', true);
    try { await signInWithProvider(p); }   // 會跳走，回來時 onAuthChange 接手
    catch (e) { fail(e); }
  };

  /* ── 登入（App 裡）：三個登入方式改成原生的底部面板（深色玻璃；Apple 白底、Google 與電子郵件透明玻璃）──
     點電子郵件之後要打字（信箱、驗證碼），那兩頁照舊用網頁的面板。外掛不在才整個用網頁的 */
  const [webLogin, setWebLogin] = useState(false);
  const nativeLoginStep = isNative() && !webLogin && loginOpen && !emailOpen && step === 'id';
  const loginActs = useRef({ oauth, setEmailOpen, setLoginErr, setLoginNote, setLoginOpen });
  loginActs.current = { oauth, setEmailOpen, setLoginErr, setLoginNote, setLoginOpen };
  useEffect(() => {
    if (!nativeLoginStep) return;
    let live = true;
    void googleGlyphPng().then(g => live ? nativeDialog({
      title: '登入', message: loginErr || undefined, style: 'dark', bottom: true,
      buttons: [
        /* 視覺大小對齊（跟網頁版同一套量法）：蘋果標誌細長，要給大一點的框；Google 幾乎填滿方框；信封是扁的 */
        { id: 'apple', title: '使用 Apple 帳號登入', role: 'primary', symbol: 'apple.logo', iconSize: 20 },
        { id: 'google', title: '使用 Google 帳號登入', image: g, iconSize: 17 },
        { id: 'email', title: '使用電子郵件登入', symbol: 'envelope', iconSize: 18 },
      ],
    }) : null).then(id => {
      if (!live || id === undefined) return;
      const a = loginActs.current;
      if (id === null) { setWebLogin(true); return; }
      if (id === 'apple' || id === 'google') void a.oauth(id);
      else if (id === 'email') { a.setEmailOpen(true); a.setLoginErr(''); a.setLoginNote(''); }
      else if (id === '') a.setLoginOpen(false);
    });
    return () => { live = false; void closeNativeDialog(); };
  }, [nativeLoginStep, loginErr]);

  const [loggingOut, setLoggingOut] = useState(false);
  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await signOut();
      setAccount(null);
      setOutOpen(false);
      setAcctOpen(false);
    } catch { alert('登出失敗，請檢查連線後重試。'); }
    finally { setLoggingOut(false); }
  };

  /** 刪除帳號（App Store 規定一定要能在 App 裡刪） */
  const removeAccount = async () => {
    setDelBusy(true);
    const id = account?.id;
    try {
      await deleteAccount();
      /* 帳號都刪了，本機這張頭貼也不用留 */
      if (id) removeAvatar(id);
      setAccount(null); setAvatar(null); setDelOpen(false); setAcctOpen(false);
    }
    catch (e) { alert(authErrText(e)); }
    finally { setDelBusy(false); }
  };

  const switchTab = useCallback((id: HomeTab) => {
    const sc = scrollRef.current;
    const previous = navRef.current;
    if (previous !== id) previousTab.current = previous;
    navRef.current = id;
    if (id === 'projects') setProjectsPrimed(true);
    setProjectMenu(null);
    setNav(id);
    if (!sc || (id !== 'home' && id !== 'lib')) return;
    const top = id === 'lib' ? (libBoxRef.current?.offsetTop ?? sc.clientHeight) : 0;
    const behavior = (previous === 'home' || previous === 'lib') &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant';
    sc.scrollTo({ top, behavior });
  }, []);

  const goNav = switchTab;

  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const scrolling = installHomeScroll(sc);
    return scrolling.destroy;
  }, []);

  const [tilesEnter] = useState(() => { const first = !homeTilesEntered; homeTilesEntered = true; return first; });
  const tileIn = (i: number) => tilesEnter ? { className: ' home-tile-in', style: { ['--i' as string]: i } as React.CSSProperties } : { className: '', style: undefined };
  const tabBlocked = Boolean(navigationBlocked || planOpen || loginOpen || settingsOpen || acctOpen || outOpen || delOpen);
  useLayoutEffect(() => {
    if (!tabBlocked) return;
    setProjectMenu(null);
    projectCovers.clear();
    void closeNativeProjectMenu();
  }, [tabBlocked, projectCovers]);
  const [dockPageExiting, setDockPageExiting] = useState(() =>
    !!dockReturnFrom && document.documentElement.dataset.vt === 'back');
  useLayoutEffect(() => {
    if (!dockPageExiting) return;
    let alive = true;
    void transitionDone().then(() => { if (alive) setDockPageExiting(false); });
    return () => { alive = false; };
  }, [dockPageExiting]);
  const pickerExit = useSyncExternalStore(watchMediaPicker, mediaPickerExit, () => null);
  const [toolExit] = useState<DockExit | null>(() => dockPageExiting && dockReturnFrom
    ? { key: dockReturnFrom, start: performance.now(), duration: motionMs('pageBack') }
    : null);
  const dockReason = dockBlockReason ?? (settingsOpen ? 'settings' : loginOpen || acctOpen ? 'account' : outOpen || delOpen ? 'dialog' : undefined);
  const exitTiming = dockReason === 'picker' ? pickerExit : dockPageExiting && !tabBlocked ? toolExit : null;
  const { ready: dockReady, interactive: dockInteractive } = useDockReturnReady(
    tabBlocked || dockPageExiting, exitTiming);
  const useSystemTabs = useNativeHomeTabs(dockReady, nav, NAV_ITEMS, id => {
    const page = NAV_ITEMS.find(n => n.id === id);
    if (page) goNav(page.id);
  }, dockInteractive);
  const fallbackVisible = !useSystemTabs && dockReady;
  const fallbackEntry = useRef({ visible: false, cold: false });
  if (fallbackVisible && !fallbackEntry.current.visible) {
    fallbackEntry.current.cold = !homeFallbackDockEntered;
  }
  fallbackEntry.current.visible = fallbackVisible;
  useLayoutEffect(() => { if (fallbackVisible) homeFallbackDockEntered = true; }, [fallbackVisible]);

  /* 問題反饋的信箱：點下去直接開寄信畫面（系統郵件 App，收件人和主旨已填好），不再是複製。
     App 裡 Capacitor 會把 mailto: 交給系統開；網頁版由瀏覽器開預設郵件程式 */
  const openMail = () => {
    const url = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('ABAI 問題反饋')}`;
    try { window.location.href = url; } catch { void copyEmail(); }
  };
  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
    } catch {
      // 沒有剪貼簿權限（或不是安全來源）就退回選取複製
      const ta = document.createElement('textarea');
      ta.value = CONTACT_EMAIL;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      let done = false;
      try { done = document.execCommand('copy'); } catch { /* 下方提示 */ }
      document.body.removeChild(ta);
      if (!done) { alert(`無法複製，請手動記下：${CONTACT_EMAIL}`); return; }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };


  const tileAction: Record<string, () => void> = {
    collage: onImportToCollage,
    layout: onOpenLayout,
    beauty: onOpenBeauty,
    match: onOpenMatch,
  };

  /* ── 暫時的：示意圖（主視覺／橫幅／模板格子共用一套）──────────── */
  const previewInputRef = useRef<HTMLInputElement>(null);
  const previewKeyRef = useRef<string>('');
  /* 預覽圖在第一次畫面就讀好（同步、從記憶體快取）：之前放在 useEffect 裡，
     每次回到主頁的第一格都是空的，上方主視覺會先黑一格才出現 */
  const [previews, setPreviews] = useState<Record<string, string>>(() => previewCache ?? (previewCache = readPreviews()));
  useEffect(() => { previewCache = previews; }, [previews]);

  /** 點某一格 → 記住是哪一格，再叫出檔案選擇器（整頁共用同一顆 input） */
  const pickPreview = (key: string) => {
    previewKeyRef.current = key;
    previewInputRef.current?.click();
  };

  const takePreview = async (f?: File | null) => {
    const key = previewKeyRef.current;
    if (!f || !key) return;
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const i = new Image();
        i.onload = () => res(i);
        i.onerror = () => rej(new Error('decode failed'));
        i.src = url;
      });
      const sw = img.naturalWidth || 1, sh = img.naturalHeight || 1;
      // 縮小再存 —— 原圖直接塞 localStorage 會爆掉（上限大約 5MB）
      const s = Math.min(1, previewMaxOf(key) / Math.max(sw, sh));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(sw * s));
      cv.height = Math.max(1, Math.round(sh * s));
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
      const data = cv.toDataURL('image/jpeg', 0.86);
      setPreviews(prev => ({ ...prev, [key]: data }));
      try { localStorage.setItem(PREVIEW_KEY(key), data); }
      catch { /* 空間不夠或被擋就算了，畫面上還是看得到這一次的結果 */ }
    } catch { /* 這張讀不進來就維持原狀 */ }
    finally { URL.revokeObjectURL(url); }
  };

  /** 主視覺要畫哪一張：**只認自己匯入的那張**。
      沒挑的時候不要自動抓最近一張作品（recent[0]）—— 不然每存一次檔，
      首頁最上面那張大圖就自己換掉了，人沒挑過卻一直在變。
      現在沒匯入就是空的（點下去挑一張），存檔再也不會動到它。 */
  const heroSrc = previews.hero || null;
  /* 字標的淡入上升只在打開 App 的第一次播：之前每次回到主頁都會從透明重播一次，看起來就是「閃一下」 */
  const [wordmarkEnter] = useState(() => { const first = !wordmarkShown; wordmarkShown = true; return first; });
  keepDecoded(heroSrc);

  /* iOS 主畫面 Web App 的不透明狀態列會固定畫成黑色。viewport 在啟動時
     宣告為 cover 後，首頁只需補上狀態列背後的主視覺；所有實際內容仍留在
     WebKit 原來配置的位置，沒有用 transform 或 padding 去推動畫面。 */
  const standalone = typeof window !== 'undefined' && (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
  const [homeBarColor, setHomeBarColor] = useState('rgb(var(--abai-home-surface-rgb))');

  useEffect(() => {
    if (!heroSrc) {
      setHomeBarColor('rgb(var(--abai-home-surface-rgb))');
      return;
    }
    let active = true;
    const image = new Image();
    image.onload = () => {
      if (!active) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 32;
        canvas.height = 2;
        const context = canvas.getContext('2d', { willReadFrequently: true });
        if (!context) return;
        const width = image.naturalWidth || 1;
        const height = image.naturalHeight || 1;
        context.drawImage(image, 0, 0, width, Math.max(1, height * 0.08), 0, 0, 32, 2);
        const pixels = context.getImageData(0, 0, 32, 2).data;
        let red = 0, green = 0, blue = 0, count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          red += pixels[i]; green += pixels[i + 1]; blue += pixels[i + 2]; count++;
        }
        const hex = (value: number) => Math.round(value / Math.max(1, count)).toString(16).padStart(2, '0');
        setHomeBarColor(`#${hex(red)}${hex(green)}${hex(blue)}`);
      } catch { setHomeBarColor('rgb(var(--abai-home-surface-rgb))'); }
      /* 12/8 深夜：只取頂端顏色，取完就放掉解碼的像素（每回一次主頁多一張 810×1080，要等回收） */
      image.onerror = null; image.removeAttribute('src');
    };
    image.onerror = () => {
      if (!active) return;
      setHomeBarColor('rgb(var(--abai-home-surface-rgb))');
    };
    image.src = heroSrc;
    return () => { active = false; image.onload = image.onerror = null; image.removeAttribute('src'); };
  }, [heroSrc]);
  /* 12/8 深夜：離開主頁時畫面上那張主視覺放掉解碼像素（卸載後要等回收，實機每項留 17～20MB）。
     keepDecoded 另外留著一份，回主頁照樣立刻顯示。React 19 的 ref 收尾：只在卸載時跑（回呼要固定，不然每次重畫都會跑） */

  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const previousHtml = html.style.backgroundColor;
    const previousBody = body.style.backgroundColor;
    const surface = nav === 'home' ? homeBarColor : 'rgb(var(--abai-home-surface-rgb))';
    html.style.backgroundColor = surface;
    body.style.backgroundColor = surface;
    return () => {
      html.style.backgroundColor = previousHtml;
      body.style.backgroundColor = previousBody;
    };
  }, [homeBarColor, nav]);

  /** 整頁共用的那顆檔案選擇器（掛在最外層，見 return 最下面） */
  const previewInput = (
    <input
      ref={previewInputRef}
      type="file"
      accept="image/*"
      data-preview-pick=""
      className="hidden"
      onChange={e => { takePreview(e.target.files?.[0]); e.target.value = ''; }}
    />
  );

  /** 「立即使用」「查看全部」右邊那顆小箭頭，兩處共用 */
  const pillArrow = (
    <span
      aria-hidden
      className="material-symbols-outlined text-[15px]"
      style={{ fontVariationSettings: "'FILL' 0, 'wght' 500, 'opsz' 20" }}
    >
      chevron_right
    </span>
  );

  const openMailRef = useRef(openMail); openMailRef.current = openMail;
  /* ── 設定（App 裡改成原生的深色玻璃面板，跟儲存旁 ⋯ 選單同一種材質）──
     設定、語言、條款、隱私權每一頁都由原生面板顯示（原地換頁）；外掛不在才用網頁的面板 */
  const [webSettings, setWebSettings] = useState(false);
  const sheetActs = useRef<(id: string) => void>(() => {});
  sheetActs.current = (id: string) => {
    if (id === '__close') setSettingsOpen(false);
    else if (id === '__back') { if (settingsPage === 'contact') setSettingsPage('faq'); else setSettingsOpen(false); }
    else if (id === 'language' || id === 'terms' || id === 'privacy') setSettingsPage(id);
    else if (id === 'contact') setSettingsPage('contact');
    else if (id === 'mail') openMailRef.current();
    /* 穩定性紀錄（閃退、網頁程序被關掉…，見 utils/stability）：複製起來貼給開發者 */
    else if (id === 'stability') void copyStabilityReport().then(ok => { if (ok) { setCopied(true); setTimeout(() => setCopied(false), 1600); } });
    else if (id === 'ig') { try { window.open(CONTACT_IG_URL, '_blank', 'noopener'); } catch { /* 開不了 */ } }
    else if (id.startsWith('lang:')) changeLocale(id.slice(5) as Parameters<typeof changeLocale>[0]);
  };
  useEffect(() => {
    let off: (() => void) | null = null, alive = true;
    void onNativeSheet(id => sheetActs.current(id)).then(f => { if (alive) off = f; else f(); });
    return () => { alive = false; off?.(); };
  }, []);
  useEffect(() => {
    if (!settingsOpen || webSettings) { if (!settingsOpen) void closeNativeSheet(); return; }
    const title = t(SETTINGS_TITLE[settingsPage]);
    const page: NativeSheetPage = settingsPage === 'contact'
      ? { title, back: true, rows: [{ id: 'mail', title: CONTACT_EMAIL, symbol: 'envelope' }, { id: 'ig', title: CONTACT_IG, symbol: 'camera' }, { id: 'stability', title: t('複製穩定性紀錄'), symbol: 'doc.on.doc' }], foot: copied ? t('已複製') : '' }
      : settingsPage === 'language'
        ? { title, rows: LOCALES.map(l => ({ id: 'lang:' + l.id, title: l.name, checked: getLocale() === l.id })) }
        : settingsPage === 'terms' || settingsPage === 'privacy'
          ? { title, intro: LEGAL[settingsPage].intro, note: `最後更新：${LEGAL[settingsPage].updated}`,
              sections: LEGAL[settingsPage].sections.map(([head, body]) => ({ head, body })) }
          : { title, sections: infoSections, rows: settingsPage === 'faq' ? [{ id: 'contact', title: t('問題反饋') }] : undefined };
    void nativeSheet(page).then(ok => { if (!ok) setWebSettings(true); });
  }, [settingsOpen, settingsPage, webSettings, copied, appInfo]);
  useEffect(() => () => { void closeNativeSheet(); }, []);

  /** 修圖首頁的推薦：五格直式 3:4，每格都能自行上傳圖片預覽。 */
  const recommendationSection = (
    /* 高度維持原本兩排歷史紀錄所佔的空間，首頁其餘內容不會因換區塊而下移。 */
    <div className="h-[159px]">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[12px] font-bold tracking-[0.14em] text-white/55">為您推薦</span>
        <button
          onClick={() => goNav('lib')}
          className="flex items-center gap-0.5 text-[11px] tracking-[0.08em] text-white/35 active:scale-95 transition-transform"
        >
          查看全部
          {pillArrow}
        </button>
      </div>
      {/* 固定卡片寬度，不把五張硬擠進一屏；第五張自然被右側遮住，整列可左右滑。 */}
      <div className="-mr-5 overflow-x-auto no-scrollbar overscroll-x-contain">
      <div className="flex w-max gap-[5.333px] pr-5">
        {HOME_RECOMMENDATIONS.map(item => {
          const img = previews[item.key];
          return (
            <button
              key={item.key}
              onClick={() => pickPreview(item.key)}
              aria-label={`${item.name}：上傳預覽圖片`}
              className="home-recommendation-tile relative w-[110px] shrink-0 overflow-hidden flex items-center justify-center active:scale-[0.97] transition-transform duration-300 text-white/25"
              style={{ aspectRatio: TILE_RATIO }}
            >
              {img
                ? <img src={img} alt="" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
                : <Icon name="add" className="text-[19px]" />}
            </button>
          );
        })}
      </div>
      </div>
    </div>
  );

  return (
    <div
      className="w-full h-screen home-base-surface text-white font-sans flex flex-col overflow-hidden relative"
      /* cover 讓 CSS 視窗多出底部安全區；首頁原本已把分頁列排在舊視窗底端，
         所以只在主畫面 Web App 把這一項維持為修改前實際取得的 0px。 */
      style={standalone ? {
        '--abai-home-safe-bottom': '0px',
      } as React.CSSProperties : undefined}
    >
      {/* 主視覺搬到捲動區裡面去了（見下面）。標題列整個拿掉了 ——
           品牌字與聯絡鈕都在首頁那一頁裡，所以主視覺上面不再壓著任何一條。 */}

      {/* --- 內容 ---
           設計稿是 overflow:hidden，但那是在 844 高的框裡量的；矮一點的機型會被切掉，
           所以改成可捲動＋藏捲軸（設計稿本來就掛了 no-sb）。 */}
      {/* --- 修圖／模板 與 我的 ---
           兩頁疊在同一格裡，換頁時左右滑過去（直接抽換的話畫面會硬跳一下）。
           外面這一層負責「有多大」，裡面兩頁各自 absolute inset-0 疊著；
           分頁列不在這一層裡，所以它不會跟著滑。 */}
      <div className="relative flex-1 min-h-0 overflow-hidden">
      {/* --- 個人檔案（我）--- */}
      {(
        /* 上面那條標題列拿掉了，這裡自己補回它原本的高度（safe-area + 62px），
           這一頁的東西才會留在原來的位置，不會整組往上跑。
           不在「我的」的時候整頁移到右邊等著，而且不吃點擊。 */
        <div
          style={{
            transform: nav === 'me' ? 'translate3d(0,0,0)' : 'translate3d(100%,0,0)',
            transition: tabTransition,
            willChange: 'transform',
          }}
          inert={nav !== 'me'}
          className={`home-tab-content no-scrollbar absolute inset-0 z-[6] flex flex-col home-base-surface !pb-0 ${nav === 'me' ? '' : 'pointer-events-none'}`}
          data-profile-page
        >
          <span aria-hidden="true" className="home-edge-shade home-edge-shade--top z-[8]" />
          <header className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-transparent px-4 pb-3 pt-[calc(env(safe-area-inset-top,0px)+11px)]">
            <h1 className="relative text-center text-[17px] font-semibold leading-6">{t('個人資料')}</h1>
          </header>
          <div data-profile-scroll className="absolute inset-0 overflow-y-auto overscroll-none px-4 pb-[calc(env(safe-area-inset-bottom,0px)+84px)] pt-[calc(env(safe-area-inset-top,0px)+87px)] no-scrollbar">
            <ProfileGroup title="帳號">
              <ProfileRow title={account ? '帳號設定' : '登入'} value={account ? displayName(account) : undefined}
                action={() => { if (account) setAcctOpen(true); else openLogin(); }} />
            </ProfileGroup>
            <ProfileGroup title="方案">
              <ProfileRow title="目前方案" value={t(lifetime ? '終身會員' : '免費')} />
              <ProfileRow title="方案詳情" divider action={() => setPlanOpen(true)} />
            </ProfileGroup>
            <ProfileGroup title="關於">
              <ProfileRow title="Instagram" href={CONTACT_IG_URL} />
              <ProfileRow title="問題反饋" divider href={CONTACT_MAILTO} />
            </ProfileGroup>
            <ProfileGroup title="法律">
              <ProfileRow title="隱私權政策" action={() => openProfile('privacy')} />
              <ProfileRow title="使用條款" divider action={() => openProfile('terms')} />
            </ProfileGroup>
            <ProfileGroup title="應用程式詳情">
              <ProfileRow title="版本" value={appInfo?.version || "—"} />
            </ProfileGroup>
            <ProfileGroup title="語言">
              <ProfileRow title="語言" value={LOCALES.find(l => l.id === getLocale())?.name} action={() => openProfile('language')} />
            </ProfileGroup>
          </div>
        </div>
      )}

      <section aria-label={t('專案')} data-project-panel inert={nav !== 'projects'} aria-hidden={nav !== 'projects'}
          style={{
            transform: nav === 'projects' ? 'translate3d(0,0,0)' : nav === 'me' ? 'translate3d(-100%,0,0)' : 'translate3d(100%,0,0)',
            visibility: nav === 'projects' ? 'visible' : 'hidden',
            transition: projectAdjacent && !reducedMotion ? tabTransition + (nav === 'projects' ? '' : ', visibility 0s linear 560ms') : 'none',
            willChange: projectAdjacent ? 'transform' : undefined,
            backfaceVisibility: 'hidden',
          }}
          className="home-tab-content absolute inset-0 z-[7] flex flex-col home-base-surface !pb-0">
          <header className="pointer-events-none absolute inset-x-0 top-0 z-[3] h-[var(--project-header-height)] home-base-surface pt-[env(safe-area-inset-top,0px)]">
            <h1 className="relative grid h-11 place-items-center text-center text-[17px] font-semibold leading-6">{t('專案')}</h1>
            <div role="tablist" aria-label={t('專案分類')} className="relative pointer-events-auto mx-4 mt-[10px] mb-[9px] grid h-[42px] grid-cols-3 items-stretch">
              {PROJECT_FILTERS.map((filter, i) => (
                <button key={filter.id} type="button" role="tab" aria-selected={projectFilter === filter.id}
                  aria-controls="abai-project-gallery" id={`abai-project-filter-${filter.id}`} tabIndex={projectFilter === filter.id ? 0 : -1}
                  onClick={() => chooseProjectFilter(filter.id)}
                  onKeyDown={event => {
                    const offset = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                    if (!offset && event.key !== 'Home' && event.key !== 'End') return;
                    event.preventDefault();
                    const filters = PROJECT_FILTERS;
                    const next = filters[event.key === 'Home' ? 0 : event.key === 'End' ? filters.length - 1 : (i + offset + filters.length) % filters.length];
                    chooseProjectFilter(next.id);
                    document.getElementById(`abai-project-filter-${next.id}`)?.focus({ preventScroll: true });
                  }}
                  className={`relative min-w-0 px-1 text-center text-[15px] font-normal leading-6 ${projectFilter === filter.id ? 'text-white' : 'text-white/50'}`}>
                  {t(filter.name)}
                  <span aria-hidden="true" data-project-filter-line className={`pointer-events-none absolute inset-x-0 bottom-0 mx-auto h-0.5 w-[22px] rounded-full bg-current transition-opacity duration-150 motion-reduce:transition-none ${projectFilter === filter.id ? 'opacity-100' : 'opacity-0'}`} />
                </button>
              ))}
            </div>
          </header>
          <div ref={projectScroll} id="abai-project-gallery" role="tabpanel" aria-labelledby={`abai-project-filter-${projectFilter}`} data-project-scroll
            className="absolute inset-x-0 bottom-0 top-[var(--project-header-height)] overflow-y-auto overscroll-none no-scrollbar pb-[calc(env(safe-area-inset-bottom,0px)+84px)]">
            <div data-project-grid className="grid grid-cols-3 gap-[3px]">
              {projectsPrimed && visibleProjects.map(project => (
                <ProjectCover key={project.id} project={project} cache={projectCovers} active={nav === 'projects' && !tabBlocked} menuOpen={projectMenu?.id === project.id}
                  onMenu={anchor => {
                    const actions = [
                      { id:'copy-project', type:'action' as const, title:t('複製'), symbol:'plus.square.on.square' },
                      { id:'delete-project', type:'action' as const, title:t('刪除'), symbol:'trash', destructive:true },
                    ];
                    void openGlassMenu(anchor, actions, (id, value) => {
                      if (value !== 'tap' || navRef.current !== 'projects') return;
                      if (id === 'copy-project') void copyProject(project.id);
                      else if (id === 'delete-project') void deleteProject(project.id);
                    }, undefined, false, true).then(opened => {
                      if (opened || navRef.current !== 'projects' || !anchor.isConnected) return;
                      const r = (anchor.querySelector('svg') ?? anchor).getBoundingClientRect();
                      const width = Math.min(250, window.innerWidth - 16);
                      const left = Math.max(8, Math.min(window.innerWidth - width - 8, r.left - 2));
                      const top = r.top + 106 < window.innerHeight - 84 ? r.top : Math.max(8, r.bottom - 106);
                      setProjectMenu({ id:project.id, anchor, left, top });
                    }).catch(() => {});
                  }} />
              ))}
            </div>
            {projectIndexReady && !visibleProjects.length && (
              <div className="mt-16 flex flex-col items-center gap-4 text-white/55">
                <svg width="34" height="34" viewBox="0 0 27 26" fill="none" stroke="currentColor"
                  strokeWidth={1.35} strokeLinejoin="round" data-project-empty-icon aria-hidden="true">
                  <path d={PROJECT_FOLDER_PATH} />
                </svg>
                <p className="text-sm">{t(projectFilter === 'draft' ? '還沒有草稿' : projectFilter === 'saved' ? '還沒有已儲存的專案' : '還沒有專案')}</p>
                {projectFilter === 'all' && <button type="button" onClick={onImportPhoto} className="rounded-full bg-white/10 px-5 py-2.5 text-sm text-white">{t('新增專案')}</button>}
              </div>
            )}
          </div>
          {!tabBlocked && projectMenu && <div key={projectMenu.id} className="fixed inset-0 z-40 pointer-events-none">
            <div aria-hidden="true" className="absolute inset-0 pointer-events-auto" onClick={() => {
              setProjectMenu(null);
              projectMenu.anchor.focus({ preventScroll: true });
            }} />
            <motion.div role="menu" aria-label="專案選項"
              style={{ left: projectMenu.left, top: projectMenu.top, transformOrigin: 'top left' }}
              initial={reducedMotion ? false : { opacity: 0, scale: 0.58, borderRadius: 48 }}
              animate={{ opacity: 1, scale: 1, borderRadius: 30 }}
              transition={reducedMotion ? { duration: 0 } : { type: 'spring', duration: .38, bounce: .15 }}
              className="absolute pointer-events-auto w-[min(250px,calc(100vw-16px))] border border-white/15 bg-[#202020]/55 py-[9px] shadow-xl backdrop-blur-xl">
              <button ref={projectAction} type="button" role="menuitem" onClick={() => {
                setProjectMenu(null);
                projectMenu.anchor.focus({ preventScroll: true });
                void copyProject(projectMenu.id);
              }} className="flex h-[42px] w-full items-center gap-[16px] rounded-lg px-[29px] text-left text-[17px] font-normal text-white active:bg-white/10">
                <CopyPlus size={18} className="shrink-0" aria-hidden="true" />
                <span>{t('複製')}</span>
              </button>
              <button type="button" role="menuitem" onClick={() => {
                setProjectMenu(null);
                void deleteProject(projectMenu.id);
              }} className="flex h-[42px] w-full items-center gap-[16px] rounded-lg px-[29px] text-left text-[17px] font-normal text-[#ff6961] active:bg-white/10">
                <Trash2 size={18} className="shrink-0" aria-hidden="true" />
                <span>{t('刪除')}</span>
              </button>
            </motion.div>
          </div>}

      </section>

      {/* 首頁與模板可連續捲動，但只有點按分頁才切換選取狀態或主動捲動。 */}
      <div
        ref={scrollRef}
        inert={!stacked}
        /* 這個內距是拿來抵銷分頁列高度變化的：分頁列一矮，這一格就多長，
           貼著下緣排的那一疊東西就會跟著移動。內距補回同樣的量，可用高度不變，
           主頁上面所有東西就都待在原位。
           拿掉圖示時分頁列矮了 26px；字級 9→12px 之後又高回 5px，所以是 26-5=21。 */
        style={{
          overscrollBehavior: 'none',
          /* 兩頁一起平移：「我的」從右邊進來多少，這一頁就往左讓開多少，
             看起來是整條橫向的軌道在滑，而不是新的一頁蓋在舊的上面。 */
          transform: stacked ? 'translate3d(0,0,0)' : 'translate3d(-100%,0,0)',
          transition: tabTransition,
          willChange: 'transform',
        }}
        className={`home-scroll home-tab-content no-scrollbar absolute inset-0 z-[5] overflow-y-auto box-border ${stacked ? '' : 'pointer-events-none'}`}
      >
      {/* 這一疊是靠上半屏的 flex-1 撐著、貼著下緣排的，底部留白加大就等於整組一起往上。
           用 min-h 而不是 h：矮的機型內容會比這個高度還高，寫死高度會被切掉；
           撐開的話最多就是搜尋欄再往下一點，反正它本來就要在第一屏外面。 */}
      {/* pb 50 → 42：整疊往下 8px。
           廣告版位看得到的下緣與分頁列上緣原本差 24px，減三分之一就是 16px，
           所以整疊往下挪 8px。這一疊是貼著下緣排的，pb 少 8 就等於整組下移 8。
           主視覺與品牌字不在這個流裡（絕對定位），所以它們各自也加了同樣的 8px。 */}
      <div
        /* z-0：模板那一段是 z-[1]，往上滑的時候會蓋過這一屏（這一屏正在淡出）。
           這一層背景是透明的，不會反過來遮住模板。
           這裡有 transform／opacity，本來就是自己的堆疊環境，
           所以裡面那些 z-10 完全不受影響，排版也一個像素都沒動。
           home-hero：位移與淡出的動畫都掛在這個名字上（styles.css）。 */
        style={{ willChange: 'transform, opacity' }}
        /* 下面的內距是「整疊往上移多少」的調節閥：上半屏是 flex-1 吃剩餘高度的，
           這裡每多 1px，上半屏就矮 1px、下面那一疊連同品牌字就整組往上 1px。

           兩個貼著上半屏「下緣」排的東西會跟著動：品牌字那一組，以及主視覺
           下緣那道漸層。漸層不該跟著跑，所以它自己往下推了同樣的量補回來。
           右上角的聯絡鈕貼著上半屏「頂端」，不受這個數字影響，要動它得自己挪。

           這個 55 還有第二個工作：模板那一段的黑色遮罩，上緣比模板自己的
           頂端再高 41px；這一格的下緣＝模板的頂端，所以留白少於 41 的話，
           靜止時最後一排縮圖就已經踩進遮罩的羽化裡了。
           55 － 41 ＝ 靜止時還有 14px 的餘裕。

           ── min-h 為什麼是「一屏 ＋ 59px」而不是「一屏」──────────────
           歷史紀錄從一排變兩排，多了 72px。這一格如果還是剛好一屏，
           多出來的 72px 只能從上半屏挖 —— 主視覺、ABAI、下緣那道漸層
           就會整組往上 72px，那太多了。
           所以改成讓這一格比一屏高 59px：多出來的 72px 裡，59px 由這一格
           自己長高吸收（長出來的部分是最下面那段留白，落在畫面外，
           看不到也不影響任何東西），只剩 13px 由上半屏讓出來。
           結果：ABAI／主視覺／下緣漸層的位置一個像素都沒變（13px 剛好被
           「立即使用」上下間距各縮三分之一省下來的量抵銷掉），
           下面那一疊只往上 13px。 */
        /* 修圖頁內容整體上移 25px（正好是 75px 編輯鍵高度的三分之一）。
           relative top 只改這一屏的視覺位置，不改捲動長度，也不會推動下面的
           模板頁或旁邊的「我的」。右上聯絡鈕在自身 top 補回同樣的 25px。 */
        className="home-hero relative top-[-25px] z-0 min-h-[calc(100%_+_59px)] px-5 pb-[55px] flex flex-col box-border"
      >
        {/* --- 上半屏 ---
             參考圖上半是一整塊主視覺，品牌字壓在它的左下角。
             這一塊用 flex-1 把「一屏扣掉下面那一疊」剩下的高度全部吃掉 ——
             不管機型多高多矮，第一屏永遠剛剛好一屏，下面那一疊不會被擠出去，
             也不會反過來壓到上面（用 mt-auto 貼著下緣排的話，長一點就會打架）。
             -mx-5 是把它撐回滿版：文字與按鈕有 20px 邊界，主視覺沒有。 */}
        {/* 上下限放寬到「正常手機都碰不到」：碰到上限的話，多出來的高度就會掉到
             最下面變成一塊死留白，縮圖到分頁列的間距就不等於歷史紀錄的上緣間距了。
             52vh 只是防止極端視窗把主視覺撐得太誇張。 */}
        <div
          role="button"
          aria-label="換一張主視覺"
          onClick={() => pickPreview('hero')}
          className="relative shrink-0 flex-1 min-h-[130px] max-h-[52vh] -mx-5 overflow-hidden"
        >

          {/* 主視覺：預設用「最近一張作品」（參考圖上面那張照片就是歷史紀錄
               第一格的同一張）。點一下可以自己挑一張示意圖蓋過去，看排版效果。
               左邊那道壓黑的漸層已經拿掉了，照片整個滿版；
               下緣那道還留著 —— 它負責把照片收進黑色、跟下面那一排按鈕接起來，
               順便讓壓在上面的品牌字讀得到（品牌字剛好落在那一段裡）。 */}
          {heroSrc && (
            <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
              {/* 照片自己再慢一層（見 styles.css 的 .home-hero-art）：
                   上面那一屏已經只走 40% 的速度，照片在它裡面再往下補一點，
                   整體只走 30%，同時輕輕推近 —— 兩層速度差就是深度的來源。
                   上下各多留 10% 的餘裕，位移與推近時邊緣才不會露出空白。 */}
              <div className="absolute -inset-y-[10%] inset-x-0">
                <img ref={dropImgOnUnmount} src={heroSrc} alt="" className="w-full h-full object-cover" draggable={false} />
              </div>
              {/* 下緣多長 1px、左右也各多 1px：這道漸層的邊本來剛好壓在
                   overflow-hidden 的裁切線上，父層捲動時是連續（帶小數）的位移，
                   兩條邊落在同一個位置就會在某些格子上抗鋸齒出一條淺色的縫。
                   讓漸層的邊超出裁切線，就永遠不會有那條縫。 */}
              <div
                className="home-hero-fade absolute -inset-x-px -bottom-[4px] h-[calc(47%+4px)]"
                style={{ '--abai-fade-fallback': 'linear-gradient(to top,rgb(var(--abai-home-surface-rgb)) 0%,rgb(var(--abai-home-surface-rgb) / .92) 20%,rgb(var(--abai-home-surface-rgb) / .66) 44%,rgb(var(--abai-home-surface-rgb) / .3) 70%,rgb(var(--abai-home-surface-rgb) / 0) 100%)' } as React.CSSProperties}
              />
            </div>
          )}

          {/* 上面那排分頁字拿掉了 —— 分頁只留螢幕最下面那一條。
               它本來是絕對定位的，拿掉之後主視覺與品牌字的位置一個像素都沒動，
               只有聯絡鈕跟著往上補回原來的高度（本來是讓給那排字才往下的）。 */}

          {/* 聯絡鈕：圖示沒換，只是照參考圖改成細框的小圓。 */}

          {/* 品牌字：靠左、貼在主視覺左下角。
               字級與間距也照參考圖的比例縮到位（不置中，大小也要照參考圖）。
               字型、顏色、字重、文字內容都沒動。
               中間那行副標拿掉了，所以按鈕的上緣間距補回它原本佔的位置。 */}
          <div
            onClick={e => e.stopPropagation()}
            className="absolute left-5 right-5 bottom-[7px] flex flex-col items-start select-none"
          >
            {/* 字標改用向量（從原本的字標圖描出來的輪廓，誤差半個像素以內）：
                 圖片每次回到主頁都是新的元素、要重新解碼，偶爾有一格還沒畫出來＝閃一下；
                 向量是直接畫的、不用解碼，第一格就一定完整 —— 從根本上不會再閃 */}
            <AbaiLogo
              className={`${wordmarkEnter ? 'abai-wordmark-enter' : ''} block h-auto select-none pointer-events-none text-white`}
              /* 裁掉原檔透明留白後，以原本 ABAI 字樣的可視高度與左基準對齊；
                 圖片不參與父層尺寸計算，所以主視覺和下方工具位置完全不動。 */
              style={{ width: 'clamp(100px, 27vw, 116px)', aspectRatio: '737 / 342' }}
            />
          </div>
        </div>

        {/* 編輯 / 相機 —— 圖示與文字沒動，高度跟下面那排四個工具對齊（都是 75）。
 */}
        <div className="relative z-10 mt-[8px] shrink-0 flex gap-2">
          <button
            data-home-tile="edit"
            onClick={onImportPhoto}
            style={tileIn(0).style}
            className={"flex-1 h-[75px] rounded-[13px] bg-white text-black border-none flex items-center justify-center gap-[9px] p-3.5 active:scale-[0.98] transition-transform duration-300" + tileIn(0).className}
          >
            <span data-ht="icon" aria-hidden className="material-symbols-outlined text-[24px]" style={{ fontVariationSettings: "'FILL' 0, 'wght' 400, 'opsz' 24" }}>
              add_photo_alternate
            </span>
            <span data-ht="text" className="text-sm font-black tracking-[0.06em]">編輯</span>
          </button>
          <button
            data-home-tile="camera"
            onClick={onOpenCamera}
            style={tileIn(1).style}
            className={"home-tile home-tile-cam flex-1 h-[75px] rounded-[13px] text-white flex items-center justify-center gap-[9px] p-3.5 active:scale-[0.98] transition-[background-color,border-color,transform] duration-300" + tileIn(1).className}
          >
            <span data-ht="icon" className="inline-flex text-white/75"><Icon name="photo_camera" className="text-[24px] text-white/75" /></span>
            <span data-ht="text" className="text-sm font-black tracking-[0.06em]">相機</span>
          </button>
        </div>

        {/* 四個工具 —— 一樣只有尺寸照參考圖放大（64→75），圖示與文字沒換 */}
        <div className="relative z-10 mt-[11px] shrink-0 flex gap-2">
          {TOOL_TILES.map((t, ti) => (
            <button
              key={t.key}
              data-home-tile={t.key}
              onClick={tileAction[t.key]}
              style={tileIn(2 + ti).style}
              className={"home-tile home-tile-sm flex-1 min-w-0 h-[75px] rounded-[13px] text-white flex flex-col items-center justify-center gap-[9px] hover:border-white/20 active:scale-[0.98] transition-[background-color,border-color,transform] duration-300" + tileIn(2 + ti).className}
            >
              <span data-ht="icon" className="inline-flex text-white/70"><Icon name={t.icon} className="text-[22px] text-white/70" /></span>
              <span data-ht="text" className="text-[10px] font-bold tracking-[0.06em] text-white/75 whitespace-nowrap">{t.label}</span>
            </button>
          ))}
        </div>

        {/* 只有一個無障礙入口，標題和動作共用同一條水平基線 */}
        {/* 這一排兩個入口：藝術效果、點陣文字（各佔一半，同一個高度、同一條文字基線） */}
        <div className="relative z-10 mt-[14px] shrink-0 flex gap-2">
        <button
          type="button"
          aria-label="開啟藝術效果"
          data-home-tile="art"
          onClick={onOpenArt}
          style={tileIn(6).style}
          className={"home-tile relative flex-1 min-w-0 rounded-[14px] overflow-hidden text-left active:scale-[0.995] transition-transform duration-300" + tileIn(6).className}
        >
          {previews.promo && (
            <>
              <img src={previews.promo} alt="" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
              {/* 由左往右收黑：字壓在左邊，右邊完全乾淨。
                   右端一定要收到「全透明」，不能停在 rgba(0,0,0,.12) ——
                   那 12% 會像一層灰紗蓋在整張圖右半邊上。
                   中間照 smoothstep 取樣，透明度曲線沒有折角，看不到帶狀邊。 */}
              <div
                className="home-banner-fade absolute inset-0"
                style={{
                  '--abai-fade-fallback':
                    'linear-gradient(to right,'
                    + 'rgba(0,0,0,.88) 0%,rgba(0,0,0,.855) 8%,rgba(0,0,0,.789) 16%,rgba(0,0,0,.69) 24%,'
                    + 'rgba(0,0,0,.57) 32%,rgba(0,0,0,.44) 40%,rgba(0,0,0,.31) 48%,rgba(0,0,0,.19) 56%,'
                    + 'rgba(0,0,0,.092) 64%,rgba(0,0,0,.025) 72%,rgba(0,0,0,0) 80%,rgba(0,0,0,0) 100%)',
                } as React.CSSProperties}
              />
            </>
          )}
          <div className="relative px-[14px] pt-[30px] pb-4">
            <span data-ht="text" className="relative -top-1 block text-[16px] font-black tracking-[0.04em] text-white">藝術效果</span>
            <span data-ht="text" className="block text-[11px] leading-relaxed tracking-[0.04em] text-white/65 truncate">一鍵套用藝術風格</span>
            <span data-ht="pill" className="mt-3 h-[26px] w-fit pl-4 pr-3 rounded-full bg-white text-black text-[11px] font-black tracking-[0.06em] flex items-center gap-0.5 shrink-0">
              立即使用
              {pillArrow}
            </span>
          </div>
        </button>
        <button
          type="button"
          aria-label="開啟點陣文字"
          data-home-tile="dot"
          onClick={onOpenDotArt}
          style={tileIn(7).style}
          className={"home-tile relative flex-1 min-w-0 rounded-[14px] overflow-hidden text-left active:scale-[0.995] transition-transform duration-300" + tileIn(7).className}
        >
          <div className="relative px-[14px] pt-[30px] pb-4">
            <span data-ht="text" className="relative -top-1 block text-[16px] font-black tracking-[0.04em] text-white">點陣文字</span>
            <span data-ht="text" className="block text-[11px] leading-relaxed tracking-[0.04em] text-white/65 truncate">將圖片轉點陣圖案</span>
            <span data-ht="pill" className="mt-3 h-[26px] w-fit pl-4 pr-3 rounded-full bg-white text-black text-[11px] font-black tracking-[0.06em] flex items-center gap-0.5 shrink-0">
              立即使用
              {pillArrow}
            </span>
          </div>
        </button>
        </div>

        {/* 首頁只顯示推薦 */}
        <div className="relative z-10 mt-[12px] shrink-0">{recommendationSection}</div>
      </div>

      <div ref={libBoxRef} data-home-template-section className="home-template-join relative z-[1]">
        <HomeTemplateGallery onUse={onUseTemplate} />
      </div>

      </div>
      {stacked && <span aria-hidden="true" className="home-edge-shade home-edge-shade--top z-[5]" />}
      <span aria-hidden="true" className="home-edge-shade home-edge-shade--bottom z-[8]" data-native-dock={useSystemTabs || undefined} />
      </div>

      {!useSystemTabs && dockReady && (
        <nav aria-label="主導覽" inert={!dockInteractive} className="home-tabs-fallback" data-cold-entry={fallbackEntry.current.cold}>
          <div className="home-tabs-fallback-track">
            {NAV_ITEMS.map(item => (
              <button type="button" key={item.id} onClick={() => goNav(item.id)}
                aria-current={nav === item.id ? 'page' : undefined}>
                {item.id === 'projects' ? (
                  <svg width="20" height="20" viewBox="0 0 27 26" aria-hidden="true" data-project-dock-icon
                    fill={nav === 'projects' ? 'currentColor' : 'none'} stroke={nav === 'projects' ? 'none' : 'currentColor'} strokeWidth={1.8} strokeLinejoin="round">
                    <path d={PROJECT_FOLDER_PATH} />
                  </svg>
                ) : item.id === 'home' ? (
                  <svg width="20" height="20" viewBox="0 0 27 26" aria-hidden="true" data-home-dock-icon
                    fill={nav === 'home' ? 'currentColor' : 'none'} stroke={nav === 'home' ? 'none' : 'currentColor'} strokeWidth={1.8} strokeLinejoin="round">
                    <path d="M4.05 10.05 L12.4 3.4 Q13.5 2.4 14.6 3.4 L22.95 10.05 Q23.5 10.5 23.5 11.25 L23.5 21.8 Q23.5 23.5 21.8 23.5 L17.35 23.5 Q16.6 23.5 16.6 22.75 L16.6 17.3 Q16.6 16.1 15.4 16.1 L11.6 16.1 Q10.4 16.1 10.4 17.3 L10.4 22.75 Q10.4 23.5 9.65 23.5 L5.2 23.5 Q3.5 23.5 3.5 21.8 L3.5 11.25 Q3.5 10.5 4.05 10.05 Z" />
                  </svg>
                ) : nav !== item.id && (item.id === 'lib' || item.id === 'me') ? (
                  <svg width="20" height="20" viewBox="0 0 27 26" aria-hidden="true" data-spaced-dock-outline={item.id}
                    fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
                    {item.id === 'lib' ? [4, 14.7].flatMap(y => [4.5, 15.2].map(x =>
                      <rect key={`${x}-${y}`} x={x} y={y} width={7.3} height={7.3} rx={1.5} />
                    )) : <>
                      <circle cx={13.5} cy={7.425} r={4.125} />
                      <path d="M5 21.1 C5 17 8.7 14.6 13.5 14.6 C18.3 14.6 22 17 22 21.1 Q22 22.7 20.5 22.7 H6.5 Q5 22.7 5 21.1 Z" />
                    </>}
                  </svg>
                ) : <item.icon size={20} aria-hidden="true" />}
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </nav>
      )}

      {previewInput}

      {planOpen && <MembershipPlans lifetime={lifetime} onLifetimeChange={setLifetime} onDismiss={() => setPlanOpen(false)} reducedMotion={Boolean(reducedMotion)} />}

      {/* --- 登入 ---
           沒有後端可以驗，所以驗證碼收到就算過，帳號存在這台裝置上。
           畫面與流程都照真的做，之後接上伺服器只要換掉 sendCode／submitCode 兩支。 */}
      <AnimatePresence>
        {loginOpen && !nativeLoginStep && !(isNative() && !webLogin && !emailOpen && step === 'busy') && (
          <motion.div
            key="login"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionSec('homeBackdrop') }}
            /* 背景一律可以點掉。原本 busy 時連這裡也不給關，請求一卡住就真的
               出不去了；離開本來就代表「這次不登了」，順手把等待狀態一起收掉。 */
            onClick={() => { endBusy(); setStep('id'); setLoginOpen(false); }}
            className="absolute inset-0 z-[60] flex items-end justify-center bg-black/75 backdrop-blur-sm"
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: motionSec('homeLoginSheet'), ease: [0.16, 1, 0.3, 1] }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-[430px] rounded-t-[24px] bg-[#141414] border-t border-x border-white/10 px-6 pt-5 pb-[calc(var(--abai-home-safe-bottom,env(safe-area-inset-bottom,0px))+44px)]"
            >
              {/* 標題列：只有一顆關閉／返回，標題留白讓版面乾淨 */}
              <div className="flex items-start justify-between mb-6">
                <div className="pl-1.5 pt-1.5">
                  <p className="text-[22px] font-black tracking-[0.02em] text-white leading-tight">
                    {step === 'code' ? '輸入驗證碼' : '登入'}
                  </p>
                  {step === 'code' && (
                    <p className="mt-1.5 text-[12px] text-white/35 leading-relaxed">
                      驗證碼寄到 <span className="text-white/60">{idInput.trim()}</span>
                    </p>
                  )}
                </div>
                <button
                  onClick={() => {
                    // 驗證碼 → 回信箱畫面；信箱畫面 → 回三顆按鈕；再按才是關閉
                    // 卡在等待時按這顆＝「不等了」，把畫面放回信箱那一頁
                    if (step === 'busy') { endBusy(); setStep('id'); setLoginErr(''); return; }
                    if (step === 'code') { setStep('id'); return; }
                    if (emailOpen) { setEmailOpen(false); setLoginErr(''); setLoginNote(''); return; }
                    setLoginOpen(false);
                  }}
                  aria-label={(step === 'code' || emailOpen) ? '上一步' : '關閉視窗'}
                  className="shrink-0 w-8 h-8 -mr-1 -mt-0.5 rounded-full flex items-center justify-center text-white/35 hover:text-white hover:bg-white/[0.06] active:scale-90 transition-[color,background-color,transform] disabled:opacity-30"
                >
                  <Icon name={(step === 'code' || emailOpen) ? 'arrow_back' : 'close'} className="text-[18px]" />
                </button>
              </div>

              {/* 三個畫面（三顆按鈕／信箱／驗證碼）共用同一個最小高度，
                  切換的時候整片登入欄不會忽然縮一截。
                  170px＝三顆 50px 的按鈕加上兩個 10px 間距，也就是最高的那個狀態。 */}
              <div className="min-h-[170px]">
              {step === 'id' || step === 'busy' ? (
                <>
                  {/* ── 主要入口：Apple 與 Google ──────────────────────
                      一鍵登入放最上面（大多數人會用這個），Email 放下面。
                      iOS 上架規定：只要有 Google，就一定要有 Sign in with Apple。 */}
                  {!emailOpen && (
                  <>
                  <button
                    onClick={() => oauth('apple')}
                    disabled={step === 'busy'}
                    className="w-full h-[50px] rounded-[14px] bg-white text-black text-[15px] font-bold tracking-[0.01em] active:scale-[0.985] transition-transform disabled:opacity-30 flex items-center justify-center gap-2.5"
                  >
                    {/* Apple 官方標誌。viewBox 是 384×512，標誌只佔其中 364×448，
                        所以方框 B 畫出來只有 0.711B 寬、0.875B 高；Google 的 48×48
                        幾乎填滿，17px 方框就實打實畫出 15.3×15.6。
                        方框要 24px 畫出來才會是 17.1×21.0，跟 Google 那顆一樣大。

                        但方框直接放 24px 的話，它就比 Google 的 17px 多佔 7px 版面，
                        整組（圖示＋間距＋文字）被推著往右跑，字就跟 Google 那行對不齊。
                        所以外面套一個 17px 的框，讓 24px 的圖示溢出去畫：
                        看起來一樣大，但佔的版面跟 Google 完全相同 → 兩行字自動同一個中心。 */}
                    <span className="w-[17px] h-[17px] flex items-center justify-center shrink-0" aria-hidden>
                      {/* 往上 2.5px：蘋果的標誌上面那片葉子細、下面果身重，
                          幾何置中看起來會偏低，提一點才會跟旁邊的字齊平。 */}
                      <svg viewBox="0 0 384 512" className="w-[24px] h-[24px] shrink-0 relative top-[-2.5px]" fill="currentColor">
                        <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z" />
                      </svg>
                    </span>
                    使用 Apple 帳號登入
                  </button>
                  <button
                    onClick={() => oauth('google')}
                    disabled={step === 'busy'}
                    className="mt-2.5 w-full h-[50px] rounded-[14px] bg-white/[0.07] border border-white/10 text-white text-[15px] font-bold tracking-[0.01em] active:scale-[0.985] transition-transform disabled:opacity-30 flex items-center justify-center gap-2.5"
                  >
                    {/* Google 官方四色標誌 */}
                    <span className="w-[17px] h-[17px] flex items-center justify-center shrink-0" aria-hidden>
                      {/* 往上 0.5px：跟 Apple 那顆一樣，用 relative top 微調，
                          不佔版面所以水平位置不會被牽動。 */}
                      <svg viewBox="0 0 48 48" className="w-[17px] h-[17px] shrink-0 relative top-[-0.5px]">
                        <path fill="#4285F4" d="M45.1 24.5c0-1.6-.1-2.7-.4-3.9H24v7.1h12.1c-.2 1.9-1.6 4.7-4.5 6.6l-.04.3 6.5 5 .5.05c4.1-3.8 6.5-9.4 6.5-15.1z"/>
                        <path fill="#34A853" d="M24 46c5.9 0 10.9-1.9 14.5-5.3l-6.9-5.3c-1.8 1.3-4.3 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9.1l-.3 0-6.7 5.2-.1.3C8 41.1 15.4 46 24 46z"/>
                        <path fill="#FBBC05" d="M11.5 28.5c-.5-1.4-.7-2.9-.7-4.5s.3-3.1.7-4.5l0-.3-6.8-5.3-.2.1C2.9 17.1 2 20.4 2 24s.9 6.9 2.5 9.9l7-5.4z"/>
                        <path fill="#EA4335" d="M24 10.6c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 4.500 29.9 2 24 2 15.4 2 8 6.9 4.5 14.1l7 5.4C13.3 14.3 18.2 10.6 24 10.6z"/>
                      </svg>
                    </span>
                    使用 Google 帳號登入
                  </button>

                  {/* 點下去之後整片換成信箱登入的畫面（上面三顆會收起來） */}
                  <button
                    onClick={() => { setEmailOpen(true); setLoginErr(''); setLoginNote(''); }}
                    disabled={step === 'busy'}
                    className="mt-2.5 w-full h-[50px] rounded-[14px] bg-white/[0.07] border border-white/10 text-white text-[15px] font-bold tracking-[0.01em] active:scale-[0.985] transition-transform disabled:opacity-30 flex items-center justify-center gap-2.5"
                  >
                    <span className="w-[17px] h-[17px] flex items-center justify-center shrink-0" aria-hidden>
                      <Icon name="mail" className="text-[17px] leading-none" />
                    </span>
                    使用電子郵件登入
                  </button>
                  </>
                  )}

                  {emailOpen && (
                    <div>
                      <input
                        value={idInput}
                        onChange={e => { setIdInput(e.target.value); setLoginErr(''); setLoginNote(''); }}
                        inputMode="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        placeholder="電子郵件"
                        className="w-full h-[50px] px-4 rounded-[14px] bg-white/[0.05] border border-white/10 outline-none focus:border-white/25 text-[15px] text-white placeholder:text-white/20 transition-colors"
                      />
                      {/* 只留驗證碼這一條路：不用記密碼，也不會有忘記密碼那些分支 */}
                      <button
                        onClick={sendCode}
                        disabled={!idOk || step === 'busy'}
                        className="mt-2.5 w-full h-[50px] rounded-[14px] bg-white text-black text-[15px] font-bold tracking-[0.02em] disabled:opacity-20 active:scale-[0.985] transition-[opacity,transform] duration-200 flex items-center justify-center gap-2"
                      >
                        {step === 'busy'
                          ? <><span className="w-4 h-4 rounded-full border-2 border-black/25 border-t-black animate-spin" />請稍候</>
                          : '寄送驗證碼'}
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <input
                    value={code}
                    onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, OTP_MAX)); setLoginErr(''); }}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder={'•'.repeat(OTP_LEN)}
                    /* 字距從 0.5em 收到 0.32em：8～10 位的時候 0.5em 會擠到框外面 */
                    className="w-full h-[52px] px-4 rounded-[12px] bg-white/[0.05] border border-white/10 outline-none focus:border-white/30 text-center text-[22px] font-bold tabular-nums tracking-[0.32em] indent-[0.32em] text-white placeholder:text-white/20 transition-colors"
                  />
                  <div className="mt-3 flex justify-center">
                    <button
                      onClick={resendCode}
                      disabled={resending || cooldown > 0}
                      className="text-[11px] text-white/45 disabled:text-white/20 tracking-[0.06em]"
                    >
                      {cooldown > 0 ? `重新取得（${cooldown}）` : '重新取得驗證碼'}
                    </button>
                  </div>
                  <button
                    onClick={() => submitCode()}
                    disabled={code.length < OTP_LEN}
                    className="mt-4 w-full h-[52px] rounded-[12px] bg-white text-black text-[13px] font-black tracking-[0.1em] disabled:opacity-25 active:scale-[0.98] transition-[opacity,transform] duration-200 flex items-center justify-center gap-2"
                  >
                    登入
                  </button>
                </>
              )}
              </div>

              {loginErr &&<p className="mt-3 text-center text-[11px] text-white/50">{loginErr}</p>}
              {!loginErr && loginNote && <p className="mt-3 text-center text-[11px] text-white/45">{loginNote}</p>}

            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- 帳號設定 ---
           點頭像那一列右邊的箭頭進來，整頁從右邊滑進來（跟 iOS 的次頁一樣）。
           登出與刪除帳號都收在這裡，不要擺在「我的」首頁上。 */}
      <AnimatePresence>
        {acctOpen && account && (
          <motion.div
            key="acct"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: motionSec('homeAccountPage'), ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 z-[65] bg-black flex flex-col"
          >
            {/* 標題列：返回鍵跟「我的」那一頁的內距對齊 */}
            <div className="shrink-0 flex items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top,0px)+14px)] pb-3">
              <button
                onClick={() => setAcctOpen(false)}
                aria-label="返回"
                className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-white/60 hover:text-white active:scale-90 transition-[color,transform]"
              >
                <Icon name="arrow_back" className="text-[20px]" />
              </button>
              <p className="text-[17px] font-bold tracking-[0.02em]">帳號</p>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-6 pb-10">
              {/* --- 頭貼 ---
                  只存在這台裝置，不會上傳雲端，所以下面那行小字要講清楚。 */}
              <div className="mt-2 flex flex-col items-center">
                <button
                  onClick={() => avatarInputRef.current?.click()}
                  className="relative w-[96px] h-[96px] active:scale-[0.97] transition-transform"
                >
                  {/* 圓形裁切放在裡面這一層 —— 掛在外層的話，右下角那顆相機
                      也會被 overflow:hidden 沿著圓周切掉一半。 */}
                  <span className="w-full h-full rounded-full overflow-hidden bg-white/[0.05] border border-white/[0.14] flex items-center justify-center text-white/30">
                    <AvatarView local={avatar} account={account} size={96} />
                  </span>
                  {/* 還沒上傳才掛那顆加號，當作「這裡可以放東西」的提示。
                      上傳之後就拿掉 —— 頭貼本身已經是最好的說明，不用再壓一顆按鈕在上面。
                      （不管有沒有加號，點頭貼都能重選一張。）
                      往內縮 2px，圓心才會落在圓周上（正角落是在圓外面）。 */}
                  {!avatar && !account.photo && (
                    <span className="absolute right-[2px] bottom-[2px] w-[30px] h-[30px] rounded-full bg-white text-black border-[3px] border-black flex items-center justify-center">
                      <Icon name="add" className="text-[16px]" />
                    </span>
                  )}
                </button>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={e => { pickAvatar(e.target.files?.[0]); e.target.value = ''; }}
                />
                {avatarErr && <p className="mt-3 text-[11px] text-white/50">{avatarErr}</p>}
              </div>

              {/* 這一頁才把完整信箱寫出來（外面那一列只放名字） */}
              <div className="mt-7 rounded-[16px] bg-white/[0.05] border border-white/10 px-5 py-4">
                <p className="text-[11px] tracking-[0.1em] text-white/35">電子郵件</p>
                <p className="mt-1.5 text-[15px] font-bold leading-[1.34] break-all">{account.id}</p>
              </div>

              <button
                onClick={() => setOutOpen(true)}
                className="mt-6 w-full h-[50px] rounded-[14px] bg-white/[0.07] border border-white/10 text-[14px] font-bold tracking-[0.04em] text-white active:scale-[0.985] transition-transform"
              >
                登出
              </button>

              {/* App Store 審核指南 5.1.1(v)：App 內能註冊，就必須能在 App 內刪除帳號 */}
              <button
                onClick={() => setDelOpen(true)}
                className="mt-2.5 w-full h-[50px] rounded-[14px] border border-white/10 text-[14px] font-bold tracking-[0.04em] text-white/40 active:scale-[0.985] transition-transform"
              >
                刪除帳號
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --- 登出：按錯很煩，所以再問一次 --- */}
      <AnimatePresence>
        {outOpen && (
          <motion.div
            key="out"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionSec('homeBackdrop') }}
            onClick={() => setOutOpen(false)}
            className="absolute inset-0 z-[70] flex items-center justify-center px-8 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ duration: motionSec('homeDialog'), ease: [0.16, 1, 0.3, 1] }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-[320px] rounded-[20px] bg-[#141414] border border-white/10 p-6"
            >
              <p className="text-[15px] font-black tracking-[0.04em] text-white">確認登出帳號</p>
              <div className="mt-5 flex gap-3">
                <button
                  onClick={() => setOutOpen(false)}
                  className="flex-1 h-[46px] rounded-[12px] bg-white/[0.06] border border-white/10 text-[13px] font-bold text-white/70 active:scale-[0.98] transition-transform"
                >
                  取消
                </button>
                <button
                  onClick={logout} disabled={loggingOut}
                  className="flex-1 h-[46px] rounded-[12px] bg-white text-black text-[13px] font-black active:scale-[0.98] transition-transform"
                >
                  登出
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>


      {/* --- 刪除帳號：不可逆，所以一定要再問一次 --- */}
      <AnimatePresence>
        {delOpen && (
          <motion.div
            key="del"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: motionSec('homeBackdrop') }}
            onClick={() => !delBusy && setDelOpen(false)}
            className="absolute inset-0 z-[70] flex items-center justify-center px-8 bg-black/80 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={{ duration: motionSec('homeDialog'), ease: [0.16, 1, 0.3, 1] }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-[320px] rounded-[20px] bg-[#141414] border border-white/10 p-6"
            >
              <p className="text-[15px] font-black tracking-[0.04em] text-white">確認刪除帳號</p>
              <p className="mt-2 text-[12px] leading-relaxed text-white/45">刪除後會員資料無法復原</p>
              <div className="mt-5 flex gap-3">
                <button
                  onClick={() => setDelOpen(false)}
                  disabled={delBusy}
                  className="flex-1 h-[46px] rounded-[12px] bg-white/[0.06] border border-white/10 text-[13px] font-bold text-white/70 active:scale-[0.98] transition-transform disabled:opacity-30"
                >
                  取消
                </button>
                <button
                  onClick={removeAccount}
                  disabled={delBusy}
                  className="flex-1 h-[46px] rounded-[12px] bg-white text-black text-[13px] font-black active:scale-[0.98] transition-transform disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  {delBusy
                    ? <><span className="w-4 h-4 rounded-full border-2 border-black/25 border-t-black animate-spin" />刪除中</>
                    : '刪除'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
      {settingsOpen && (webSettings || !isNative()) && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: motionSec('homeSettingsBackdrop') }} className="fixed inset-0 z-[250] bg-black/35 flex items-center justify-center px-6" onClick={() => setSettingsOpen(false)}>
        {/* 從畫面中央由小變大彈出，收起時縮回中央 */}
        <motion.section role="dialog" aria-modal="true" aria-label={t(SETTINGS_TITLE[settingsPage])} className="w-full max-w-sm border border-white/15 rounded-3xl p-5" style={{ ...SETTINGS_GLASS, transformOrigin: '50% 50%' }} onClick={e => e.stopPropagation()}
          initial={{ opacity: 0, scale: 0.5 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}
          transition={{ type: 'spring', stiffness: 460, damping: 30, mass: 0.85, opacity: { duration: 0.16 } }}>
          <div className="flex items-center justify-between mb-4"><h2 className="pl-2 text-sm font-medium tracking-[.06em] text-white/90 flex items-center gap-1">{settingsPage === 'contact' && <button aria-label={t('返回')} onClick={() => setSettingsPage('faq')} className="-ml-2 w-7 h-7 flex items-center justify-center text-white/60"><Icon name="chevron_left" className="text-[20px]" /></button>}{t(SETTINGS_TITLE[settingsPage])}</h2>
            <button aria-label="關閉視窗" className="w-9 h-9 flex items-center justify-center text-white/65" onClick={() => setSettingsOpen(false)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
          </div>
          <AnimatePresence mode="wait" initial={false}><motion.div key={settingsPage} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
          {settingsPage === 'contact' ? <div className="relative">
              <div className="flex flex-col gap-2">
                {/* 電子郵件 —— 點下去直接開寄信畫面 */}
                <button
                  onClick={openMail}
                  className="w-full flex items-center gap-3 p-3 rounded-2xl premium-glass-button border border-white/10 text-left hover:bg-[#303032] active:scale-[0.98] transition-[background-color,transform] duration-300"
                >
                  <span className="w-9 h-9 shrink-0 rounded-full bg-white/[0.08] flex items-center justify-center text-white/90">
                    <Icon name="mail" className="text-[18px]" />
                  </span>
                  {/* 不用 truncate：窄螢幕寧可換行也不要把地址藏起來 */}
                  <span className="flex-1 min-w-0 text-[12px] leading-snug text-white/90 break-all">{CONTACT_EMAIL}</span>
                </button>

                {/* Instagram —— 點下去開連結 */}
                <a
                  href={CONTACT_IG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center gap-3 p-3 rounded-2xl premium-glass-button border border-white/10 hover:bg-[#303032] active:scale-[0.98] transition-[background-color,transform] duration-300"
                >
                  <span className="w-9 h-9 shrink-0 rounded-full bg-white/[0.08] flex items-center justify-center text-white/90">
                    <InstagramGlyph />
                  </span>
                  <span className="flex-1 min-w-0 text-[12px] leading-snug text-white/90 break-all">{CONTACT_IG}</span>
                </a>
              </div>
            {copied && <div className="mt-3 text-center text-[11px] tracking-[0.14em] text-white/45">已複製</div>}
          </div> : settingsPage === 'terms' || settingsPage === 'privacy' ? <LegalText doc={settingsPage} /> : settingsPage === 'language' ? <div className="flex flex-col gap-2">{LOCALES.map(l => <button key={l.id} lang={l.id} onClick={() => changeLocale(l.id)} aria-pressed={getLocale() === l.id}
            className={`premium-glass-button min-h-12 px-4 py-3 rounded-xl text-[13px] font-normal flex justify-between items-center border ${getLocale() === l.id ? 'border-white' : 'border-white/10'}`}>
            <span>{l.name}</span>{getLocale() === l.id && <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>}
          </button>)}</div> : <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto px-2 pb-1">
            {infoSections.map(section => <div key={section.head}><h3 className="mb-1 text-[14px] font-semibold">{section.head}</h3><p className="text-[13px] leading-relaxed text-white/65">{section.body}</p></div>)}
            {settingsPage === 'faq' && <button className="self-start min-h-11 text-[14px] font-medium text-white/85 underline" onClick={() => setSettingsPage('contact')}>{t('問題反饋')}</button>}
          </div>}
          </motion.div></AnimatePresence>
        </motion.section>
      </motion.div>}
      </AnimatePresence>
    </div>
  );
};
