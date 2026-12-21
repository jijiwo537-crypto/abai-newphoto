import React from 'react';
import { SAVE_MENU_GLASS, SAVE_MENU_BUTTON } from '../utils/premiumGlass';
import { canExportHeic } from '../utils/heicExport';

type Format = 'jpg' | 'png' | 'heic';
export function EditorExportMenu({ cls, exportFormat, setExportFormat }: {
  cls: string;
  exportFormat: Format;
  setExportFormat: (format: Format) => void;
}) {
  return (
    <div role="dialog" aria-label="匯出選項" className={`${cls} rounded-xl p-3`} style={SAVE_MENU_GLASS}>
      <div className="text-xs text-white/50 mb-2">匯出格式</div>
      <div className="flex gap-2">
        {(['jpg', 'png'] as const).map(format => <button key={format} aria-pressed={exportFormat === format} onClick={() => setExportFormat(format)} className={`flex-1 py-2 rounded-lg text-xs ${exportFormat === format ? 'bg-white text-black' : SAVE_MENU_BUTTON}`}>{format.toUpperCase()}</button>)}
        <button disabled={!canExportHeic()} aria-pressed={exportFormat === 'heic'} onClick={() => setExportFormat('heic')} className={`flex-1 py-2 rounded-lg text-xs disabled:opacity-35 ${exportFormat === 'heic' ? 'bg-white text-black' : 'bg-[#303034]'}`}>HEIC</button>
      </div>
    </div>
  );
}

  // Keep only small placeholders for the off-screen result cards. The real
  // image still mounts at its original resolution near the active card.
export const createResultPoster = async (source: string, loadImg: (src: string) => Promise<HTMLImageElement>): Promise<string | null> => {
    let image: HTMLImageElement | undefined;
    const canvas = document.createElement('canvas');
    try {
      image = await loadImg(source);
      const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const poster = canvas.toDataURL('image/webp', 0.84);
      if (poster === 'data:,') return null;
      const warm = new Image();
      warm.src = poster;
      await warm.decode().catch(() => {});
      return poster;
    } catch { return null; }
    finally { canvas.width = canvas.height = 0; image?.removeAttribute('src'); }
  };
