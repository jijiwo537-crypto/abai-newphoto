
export interface CameraSettings {
  kelvin: number;
  focalLength: string;
  exposure: string;
}

/** 使用者離開編輯工具時對目前工作的處理方式。 */
export type ExitChoice = 'save' | 'discard' | 'cancel';

/** 只有使用者選擇儲存才建立快照。寫入失敗視為取消離開。 */
export type RequestExit = (save: () => Promise<boolean>) => Promise<ExitChoice>;
