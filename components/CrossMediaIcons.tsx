import React from 'react';

/** 主頁「專案」的資料夾：主頁、專案空白頁、跨頁媒體的「檔案」都用這一條，永遠一模一樣（原生版見 NativeGlassPlugin.projectFolderPath） */
export const PROJECT_FOLDER_PATH = "M4.05 20L3 7Q2.85 5 5 5H10.4Q11.5 5 12 5.7L14.3 8H22Q24.2 8 24 10L23.05 20Q22.85 22 21.05 22H6.05Q4.2 22 4.05 20Z";

/* 三個圖標畫在同一個 27×26 的格子裡：同樣的寬高、同樣的線寬與圓角，並排時才會一樣重、一樣高 */
const Icon = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 27 26" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
export const MediaPhotoIcon = () => <Icon><rect x="3" y="5" width="21" height="17" rx="3.2" /><circle cx="9" cy="10.6" r="1.75" /><path d="M3.6 19.6L8.9 15.4Q10 14.6 11 15.5L13.6 17.8M12.4 16.8L16.7 12.9Q17.8 12 18.9 12.9L23.8 17.1" /></Icon>;
export const MediaVideoIcon = () => <Icon><rect x="3" y="5" width="21" height="17" rx="3.2" /><path d="M11.4 10.3L16.4 13.5L11.4 16.7Z" fill="currentColor" /></Icon>;
export const MediaFileIcon = () => <Icon><path d={PROJECT_FOLDER_PATH} /></Icon>;

/* 跨頁拼圖選中照片時的四個按鈕：同一個 24 格子、都畫到 3.2～20.8、同樣的線寬，並排才會一樣大。
   原生工具列用的圖片從同一份線條產生（改了要重跑 node scripts/build-photo-tool-icons.cjs） */
import PHOTO_TOOL_ICONS from '../utils/photoToolIcons.json';
const tool = (id: keyof typeof PHOTO_TOOL_ICONS) => () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PHOTO_TOOL_ICONS[id] }} />;
export const PhotoReplaceIcon = tool('photo-replace'), PhotoEditIcon = tool('photo-edit'), PhotoStyleIcon = tool('photo-style'), PhotoCutoutIcon = tool('photo-cutout');
