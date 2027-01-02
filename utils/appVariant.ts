/* 「ABAI 測試」（com.abai.photo.qa）是獨立的 App：固定測試入口編譯時帶 VITE_ABAI_APP=qa。
   它不能登入、不能用使用者那個 App 的回跳網址，資料都在自己的空間 */
export const IS_QA_APP = String((import.meta as any).env?.VITE_ABAI_APP ?? '') === 'qa';
