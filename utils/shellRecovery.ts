// 不把含私人檔案路徑的底層錯誤交給使用者。
export function recoveryMessage(error: unknown, action: 'access' | 'gallery' | 'save' | 'draft' | 'import') {
  const e = error as { code?: unknown; name?: unknown; message?: unknown };
  if (error) console.error(`[${action}]`, error);   // 原始錯誤留在紀錄裡，方便查
  const detail = [e?.code, e?.name, e?.message, typeof error === 'string' ? error : ''].join(' ');
  if (/ENOSPC|QuotaExceeded|NSCocoaErrorDomain.*640|no space|disk full|空間不足/i.test(detail))
    return '儲存空間不足，請清出空間後重試。';
  if (action === 'access' || /denied|notallowederror|not[ _-]?authorized|未授權|權限|PHPhotosErrorDomain.*\b(?:3310|3311)\b/i.test(detail))
    return '請在設定中允許 ABAI 取用這張照片，再重新選取。';
  if (action === 'save') return '尚未儲存，請留在編輯頁，確認空間後再試。';
  if (action === 'draft') return '無法開啟這份專案，原始資料已保留，可以稍後再試。';
  if (/icloud|network|offline|網路|下載/i.test(detail))
    return '請檢查網路，在照片中下載原圖後再選一次。';
  return action === 'gallery' ? '無法讀取照片，請在照片中確認原圖可開啟後重試。' : '無法處理此圖片格式';
}
