/* 滑桿「走過的那一段是白的」：網頁的滑桿沒有這個功能，要自己告訴樣式白線從哪裡到哪裡（styles.css 的 --from、--to）。
   數值會變的地方很多（手指拖、雙擊歸零、復原、換一張照片、React 重新整理），一個一個去寫一定會漏，
   所以在最底層接：任何人改滑桿的 value，都會經過這裡 → 白線永遠跟鈕在同一個地方。
   只看不改：原本的設定照跑，只多寫兩個樣式變數。
   ‧ 這支一定要比 React 先載入（index.tsx 的第一個），React 才會用到包過的那一個 */

const THUMB = 23;
const at = (f: number) => `calc(${THUMB / 2}px + (100% - ${THUMB}px) * ${+f.toFixed(5)})`;

/** 白線的兩端。兩邊都有的滑桿（最小是負的、最大是正的）從 0 開始往左或往右；其他從最左邊開始 */
export const sliderSpan = (value: number, min: number, max: number): [string, string] => {
  const f = (v: number) => max > min ? Math.min(1, Math.max(0, (v - min) / (max - min))) : 0;
  if (!(min < 0 && max > 0)) return ['0px', at(f(value))];
  const a = f(0), b = f(value);
  return [at(Math.min(a, b)), at(Math.max(a, b))];
};

const paint = (el: HTMLInputElement) => {
  const [from, to] = sliderSpan(Number(el.value), el.min === '' ? 0 : Number(el.min), el.max === '' ? 100 : Number(el.max));
  const s = el.style;
  if (s.getPropertyValue('--to') !== to) s.setProperty('--to', to);
  if (s.getPropertyValue('--from') !== from) s.setProperty('--from', from);
};

const install = () => {
  if (typeof HTMLInputElement === 'undefined' || typeof document === 'undefined') return;
  const proto = HTMLInputElement.prototype, was = Object.getOwnPropertyDescriptor(proto, 'value');
  if (!was?.set || !was.get) return;
  Object.defineProperty(proto, 'value', {
    ...was,
    set(this: HTMLInputElement, v: any) { was.set!.call(this, v); if (this.type === 'range') paint(this); },
  });
  // 剛放上畫面時，數值剛好等於瀏覽器預設（正中間）的，React 不會再寫 value，只會寫 defaultValue
  const first = Object.getOwnPropertyDescriptor(proto, 'defaultValue');
  if (first?.set) Object.defineProperty(proto, 'defaultValue', {
    ...first,
    set(this: HTMLInputElement, v: any) { first.set!.call(this, v); if (this.type === 'range') paint(this); },
  });
  // 瀏覽器自己改的（鍵盤、輔助使用）不經過上面那個設定
  document.addEventListener('input', e => { const t = e.target; if (t instanceof HTMLInputElement && t.type === 'range') paint(t); }, true);
  // 範圍變了，或一開始就寫在屬性裡的
  new MutationObserver(list => { for (const m of list) if (m.target instanceof HTMLInputElement && m.target.type === 'range') paint(m.target); })
    .observe(document, { subtree: true, attributes: true, attributeFilter: ['min', 'max', 'value'] });
};
install();
