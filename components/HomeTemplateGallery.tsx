import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Plus, Star } from 'lucide-react';
import { RAW_ACCEPT } from '../utils/fileTypes';
import { t } from '../utils/locale';
import { HOME_TEMPLATES, homeTemplateRects, type HomeTemplate, type MultiPageTemplate } from '../utils/homeTemplates';
import { createTemplatePreview, readTemplatePreviews, saveTemplatePreview, type TemplatePreview } from '../utils/homeTemplatePreviews';

const FAVORITES_KEY = 'abai.home-template-favorites.v1';
const templatePositions = new Map(HOME_TEMPLATES.map((item, index) => [item.id, index]));
const privateSamples = import.meta.env.VITE_PRIVATE_TEMPLATE_PREVIEWS === '1';

function defaultPreview(item: HomeTemplate, slot: number): TemplatePreview | undefined {
  if (!privateSamples) return undefined;
  const photo = ((templatePositions.get(item.id) ?? 0) + slot) % 4 + 1;
  const folder = `${import.meta.env.BASE_URL}qa-template-previews/`;
  return {
    original: `${folder}photo-${photo}.jpg`,
    result: item.kind === 'edit' ? `${folder}${item.id}.jpg` : undefined,
  };
}
type Previews = Record<string, TemplatePreview>;
type PreviewTarget = { item: HomeTemplate; slot: number };
const slotKey = (item: HomeTemplate, slot: number) => `${item.id}:${slot}`;
function loadFavorites(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
    if (Array.isArray(saved)) return new Set(saved.filter((id): id is string => typeof id === 'string' && templatePositions.has(id)));
  } catch { /* Unavailable storage starts with an empty collection. */ }
  return new Set();
}

function Sample({ src, label, onPick, icon = 'plus' }: {
  src?: string; label: string; onPick: () => void; icon?: 'plus' | 'image';
}) {
  return <button type="button" className="template-sample" data-template-sample aria-label={label} onClick={onPick}>
    {src ? <img src={src} alt="" draggable={false} decoding="async" loading="lazy" /> : icon === 'image'
      ? <ImagePlus size={21} strokeWidth={1.3} aria-hidden="true" />
      : <Plus size={17} strokeWidth={1.35} aria-hidden="true" />}
  </button>;
}

function SwipePages({ item, previews, pick }: { item: MultiPageTemplate; previews: Previews; pick: (slot: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [settled, setSettled] = useState(true);
  const settleTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);
  const restingPhoto = (previews[slotKey(item, active)] ?? defaultPreview(item, active))?.original;
  const status = (i: number) => `第 ${i + 1} 頁`;
  return <div className="template-library-cover template-page-cover" style={{ aspectRatio: item.ratio.replace(':', ' / ') }}>
      <div ref={track} className="template-page-track" data-template-page-track
        onScroll={e => {
          const el = e.currentTarget;
          setSettled(false);
          if (el.clientWidth) setActive(Math.max(0, Math.min(item.count - 1, Math.round(el.scrollLeft / el.clientWidth))));
          window.clearTimeout(settleTimer.current);
          settleTimer.current = window.setTimeout(() => setSettled(true), 120);
        }}>
        {Array.from({ length: item.count }, (_, i) => <div key={i} className="template-page-slide">
          <Sample src={(previews[slotKey(item, i)] ?? defaultPreview(item, i))?.original} label={`${t('選擇預覽照片')}：${status(i)}`} onPick={() => pick(i)} icon="image" />
        </div>)}
      </div>
      {/* A single cover fills the viewport once native snapping has stopped.
          Do not show fractional strips from the neighbouring slide at rest. */}
      {settled && restingPhoto && <img className="template-page-resting-image" src={restingPhoto} alt="" aria-hidden="true" decoding="async" loading="lazy" draggable={false} />}
      <div className="template-page-dots" role="group" aria-label={t('預覽頁數')}>
        {Array.from({ length: item.count }, (_, i) => {
          const distance = Math.abs(active - i);
          const selected = distance === 0;
          const diameter = Math.max(2.8, 5.5 - distance * 0.9);
          return <button key={i} type="button" aria-label={status(i)} aria-current={selected ? 'page' : undefined}
            onClick={() => { const el = track.current, slide = el?.children[i]; if (el && slide) el.scrollTo({
              left: el.scrollLeft + slide.getBoundingClientRect().left - el.getBoundingClientRect().left,
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
            }); }}><span style={{ width: diameter, height: diameter }} /></button>;
        })}
      </div>
  </div>;
}

function CompareCover({ ratio, value, pick }: { ratio: string; value?: TemplatePreview; pick: () => void }) {
  const node = useRef<HTMLDivElement>(null);
  const original = value?.original;
  const result = value?.result;
  useEffect(() => {
    const cover = node.current;
    if (!cover || !original || !result) return;
    const images = [...cover.querySelectorAll<HTMLImageElement>('.template-compare-image')];
    if (images.length !== 2) return;
    let live = true, started = false, painted = false, visible = false;
    let frame = 0;
    const updatePlayback = () => {
      if (!live) return;
      if (painted && visible) cover.setAttribute('data-compare-running', 'true');
      else cover.removeAttribute('data-compare-running');
    };
    const prepare = () => {
      if (started || !live) return;
      started = true;
      // Fetch/decode only nearby pairs, before they scroll into view.
      for (const img of images) img.loading = 'eager';
      void Promise.all(images.map(img => img.decode())).then(() => {
        if (!live) return;
        cover.setAttribute('data-compare-ready', 'true');
        // Give WebKit a chance to paint the paused, composited layers.
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            if (!live) return;
            painted = true;
            updatePlayback();
          });
        });
      }).catch(() => { /* Keep the static result if either asset fails. */ });
    };
    let near: IntersectionObserver | undefined, view: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined') {
      near = new IntersectionObserver(([entry]) => {
        cover.toggleAttribute('data-compare-near', entry.isIntersecting);
        if (entry.isIntersecting) prepare();
      }, { rootMargin: '440px 0px' });
      view = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting && entry.intersectionRatio >= .15;
        if (visible) prepare();
        updatePlayback();
      }, { threshold: .15 });
      near.observe(cover);
      view.observe(cover);
    } else {
      visible = true;
      prepare();
    }
    return () => {
      live = false;
      near?.disconnect(); view?.disconnect();
      cancelAnimationFrame(frame);
      cover.removeAttribute('data-compare-near');
      cover.removeAttribute('data-compare-ready');
      cover.removeAttribute('data-compare-running');
    };
  }, [original, result]);
  return <div ref={node} className="template-library-cover template-compare"
    style={{ aspectRatio: ratio.replace(':', ' / ') }}>
    {value?.result ? <>
      <img className="template-compare-image" src={value.result} decoding="async" loading="lazy" alt={t('成品')} draggable={false} />
      <div className="template-compare-mask">
        <img className="template-compare-image template-compare-before" src={value.original} decoding="async" loading="lazy" alt={t('原圖')} draggable={false} />
        <div className="template-compare-divider" data-template-compare aria-hidden="true" />
      </div>
      <button className="template-compare-pick" aria-label={t('更換預覽照片')} type="button" onClick={pick} />
    </> : <>
      <Sample label={t('選擇預覽照片')} onPick={pick} icon="image" />
    </>}
    {value?.result && <div className="template-compare-labels" aria-hidden="true">
      <span lang="en">Before</span><span lang="en">After</span>
    </div>}
  </div>;
}

function TemplateCard({ item, previews, favorite, onStar, onUse, onPick }: {
  item: HomeTemplate; previews: Previews; favorite: boolean;
  onStar: () => void; onUse: () => void; onPick: (slot: number) => void;
}) {
  const type = t(item.kind === 'edit' ? '編輯' : item.kind === 'pages' ? '跨頁拼圖' : '拼圖');
  const count = item.kind === 'pages' ? `${item.count} 頁` : `${item.count} ${t('張照片')}`;
  return <article className="template-library-card" aria-label={`${type} · ${count} · ${item.ratio}`} data-home-template={item.id}>
    {item.kind === 'pages' ? <SwipePages item={item} previews={previews} pick={onPick} />
      : item.kind === 'edit' ? <CompareCover ratio={item.ratio} value={previews[slotKey(item, 0)] ?? defaultPreview(item, 0)} pick={() => onPick(0)} />
      : <div className="template-library-cover template-collage-cover" style={{ aspectRatio: item.ratio.replace(':', ' / ') }}>
        {homeTemplateRects(item).map((r, i) => <div key={i} className="template-library-cover-cell" style={{
          left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%`,
        }}><Sample src={(previews[slotKey(item, i)] ?? defaultPreview(item, i))?.original} label={`選擇第 ${i + 1} 格預覽照片`} onPick={() => onPick(i)} /></div>)}
      </div>}
    <div className="template-library-actions">
      <button type="button" aria-pressed={favorite} aria-label={t('收藏模板')} className="template-library-star" data-haptic="tick" onClick={onStar}>
        <Star size={17} strokeWidth={1.55} fill={favorite ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
      <button className="template-library-use" type="button" data-haptic="press" onClick={onUse}>
        <span>{t('使用')}</span>
      </button>
    </div>
  </article>;
}

export function HomeTemplateGallery({ onUse }: { onUse: (item: HomeTemplate) => void }) {
  const [filter, setFilter] = useState<'all' | 'saved'>('all');
  const [favorites, setFavorites] = useState(loadFavorites);
  const favoritesRef = useRef(favorites);
  const [previews, setPreviews] = useState<Previews>({});
  const [notice, setNotice] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<PreviewTarget | null>(null);
  const processing = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    void readTemplatePreviews().then(stored => { if (mounted.current) setPreviews(current => ({ ...stored, ...current })); }).catch(() => {});
    return () => { mounted.current = false; };
  }, []);
  const toggle = (id: string) => {
    const next = new Set(favoritesRef.current);
    if (next.has(id)) next.delete(id); else next.add(id);
    favoritesRef.current = next;
    setFavorites(next);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify([...next]));
    } catch { setNotice(t('無法在這台裝置儲存收藏')); }
  };
  const pick = (item: HomeTemplate, slot: number) => {
    if (processing.current) return;
    target.current = { item, slot };
    input.current?.click();
  };

  const visible = filter === 'saved' ? HOME_TEMPLATES.filter(item => favorites.has(item.id)) : HOME_TEMPLATES;
  return <section className="template-library home-base-surface" aria-label={t('模板')}>
    <input type="file" hidden data-template-preview-input ref={input} accept={RAW_ACCEPT} onChange={async e => {
      const file = e.currentTarget.files?.[0];
      const choice = target.current;
      target.current = null; e.currentTarget.value = '';
      if (!file || !choice || processing.current) return;
      processing.current = true;
      setNotice('');
      try {
        const key = slotKey(choice.item, choice.slot);
        const preview = await createTemplatePreview(file, choice.item);
        if (mounted.current) setPreviews(current => ({ ...current, [key]: preview }));
        try { await saveTemplatePreview(key, preview); }
        catch { if (mounted.current) setNotice(t('無法在這台裝置儲存預覽')); }
      } catch { if (mounted.current) setNotice(t('無法讀取這張預覽照片')); }
      finally { processing.current = false; }
    }} />
    <div className="template-library-header">
      <h2>{t('模板')}</h2>
      <div className="template-library-filters" role="group" aria-label={t('模板分類')}>
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>{t('所有')}</button>
        <button type="button" aria-pressed={filter === 'saved'} onClick={() => setFilter('saved')}>
          {t('收藏')}
        </button>
      </div>
    </div>
    {notice && <p role="status" className="template-library-notice">{notice}</p>}
    {visible.length > 0 ? <div className="template-library-masonry" data-align-bottom={filter === 'all' || undefined}>
      {[0, 1].map(col => <div key={col} className="template-library-column">
        {visible.filter((_, i) => i % 2 === col).map(item =>
          <TemplateCard key={item.id} item={item} previews={previews} favorite={favorites.has(item.id)}
            onStar={() => toggle(item.id)} onUse={() => onUse(item)} onPick={slot => pick(item, slot)} />)}
      </div>)}
    </div> : <div className="template-library-empty">
      <Star size={28} strokeWidth={1.35} aria-hidden="true" />
      <p>{t('還沒有收藏的模板')}</p>
      <button type="button" onClick={() => setFilter('all')}>{t('瀏覽模板')}</button>
    </div>}
  </section>;
}
