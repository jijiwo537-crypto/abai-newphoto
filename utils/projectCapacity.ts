/* 12/26（使用者要求）：專案數量不再有上限（以前 18 個）。開 App 只讀一份小清單，照片是打開那一份專案時才讀；
   會隨數量變多的只有「專案」頁的封面，那裡只留螢幕附近的（見 HomePage 的 ProjectCover）。真的存不下時由資料庫回報失敗，不會動到既有專案 */
export type ProjectCopyCommitted = (copy: { id: string; at: number }) => void;

export const EDITABLE_PROJECT_STORE = { database: 'abai-tools', stores: ['draft'], index: 'projects:v1' };
export const LAYOUT_PROJECT_STORE = { database: 'abai-collage', stores: ['meta', 'blobs'], index: 'projects:index' };
