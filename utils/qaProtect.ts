/* 實機測試的保護順序：備份使用者的草稿與專案一定最先做、還原一定最後做，不管測試項是從哪個檔案接進來的。
   12/30：跨頁拼圖的項目接在還原後面 → 還原做完、備份刪掉之後才開始測，寫進去的東西沒有人還原 */
export const QA_BACKUP = 'qaBackupUserData', QA_RESTORE = 'qaRestoreUserData';
export const isProtect = (id: string) => id === QA_BACKUP || id === QA_RESTORE;
/** all＝全部測試項（找得到備份、還原）；picked＝這次要跑的。沒點名也會自動加上備份和還原 */
export function protectOrder<T extends { id: string }>(all: T[], picked: T[]): T[] {
  const find = (id: string) => all.find(s => s.id === id), first = find(QA_BACKUP), last = find(QA_RESTORE), rest = picked.filter(s => !isProtect(s.id));
  if (!first || !last) throw Error('找不到備份或還原，不跑測試');
  if (!rest.length) return picked;   // 只單獨跑備份或還原：照點名的
  return [first, ...rest, last];
}

/** 頁面下方的選單與頂排錄影是兩個獨立測項。點名 crossMenu 不應要求錄製螢幕。 */
export function selectsStep(id: string, requested: string): boolean {
  return requested === 'crossMenu' ? id === requested : id.startsWith(requested);
}
