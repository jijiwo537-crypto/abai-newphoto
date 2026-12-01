/* 原生共用核心的「畫布」：讓網頁的繪圖程式（文字、符號、貼圖、圖形、動畫…）在 JavaScriptCore 裡原封不動地執行。
   document.createElement('canvas') 拿到的畫布、getContext('2d') 拿到的 context，每個指令都直接交給原生 ABAICanvas2D
   （CoreGraphics＋CoreText，跟 iOS 網頁畫布同一套字型引擎）當場畫 —— 要讀像素（getImageData 量字形邊界之類）也是真的像素。
   原生端提供一個函式 __nc(op, id, args)（ios/App/App/ABAICanvasHost.swift）。沒有 __nc（例如在 node 裡）時這個檔什麼都不做。
   狀態（顏色、字型、變換…）在這裡也留一份，讀取時直接回傳，不用每次問原生。 */
(function () {
  var G = typeof globalThis !== 'undefined' ? globalThis : this;
  if (typeof G.__nc !== 'function') return;
  var nc = G.__nc;

  function M(a, b, c, d, e, f) { this.a = a; this.b = b; this.c = c; this.d = d; this.e = e; this.f = f; }
  M.prototype.multiply = function (m) {
    return new M(this.a * m.a + this.c * m.b, this.b * m.a + this.d * m.b, this.a * m.c + this.c * m.d, this.b * m.c + this.d * m.d,
      this.a * m.e + this.c * m.f + this.e, this.b * m.e + this.d * m.f + this.f);
  };
  M.prototype.inverse = function () {
    var det = this.a * this.d - this.b * this.c; if (!det) return new M(NaN, NaN, NaN, NaN, NaN, NaN);
    return new M(this.d / det, -this.b / det, -this.c / det, this.a / det, (this.c * this.f - this.d * this.e) / det, (this.b * this.e - this.a * this.f) / det);
  };
  M.prototype.transformPoint = function (p) { return { x: this.a * p.x + this.c * p.y + this.e, y: this.b * p.x + this.d * p.y + this.f, z: 0, w: 1 }; };
  Object.defineProperty(M.prototype, 'is2D', { get: function () { return true; } });
  Object.defineProperty(M.prototype, 'isIdentity', { get: function () { return this.a === 1 && this.b === 0 && this.c === 0 && this.d === 1 && this.e === 0 && this.f === 0; } });
  ['m11', 'm12', 'm21', 'm22', 'm41', 'm42'].forEach(function (k, i) { Object.defineProperty(M.prototype, k, { get: function () { return this['abcdef'[i]]; } }); });
  G.DOMMatrix = function (init) { var v = Array.isArray(init) ? init : [1, 0, 0, 1, 0, 0]; M.call(this, v[0], v[1], v[2], v[3], v[4], v[5]); };
  G.DOMMatrix.prototype = M.prototype;

  /* Path2D：記下指令，用到時（fill／stroke／clip）整串交給原生 */
  function Path2D(src) {
    this._ops = [];
    if (typeof src === 'string') this._ops.push(['D', src]);
    else if (src && src._ops) this._ops = src._ops.slice();
  }
  var P = Path2D.prototype;
  P.moveTo = function (x, y) { this._ops.push(['M', +x, +y]); };
  P.lineTo = function (x, y) { this._ops.push(['L', +x, +y]); };
  P.closePath = function () { this._ops.push(['Z']); };
  P.quadraticCurveTo = function (a, b, x, y) { this._ops.push(['Q', +a, +b, +x, +y]); };
  P.bezierCurveTo = function (a, b, c, d, x, y) { this._ops.push(['C', +a, +b, +c, +d, +x, +y]); };
  P.arc = function (x, y, r, a0, a1, ccw) { this._ops.push(['A', +x, +y, +r, +a0, +a1, ccw ? 1 : 0]); };
  P.ellipse = function (x, y, rx, ry, rot, a0, a1, ccw) { this._ops.push(['E', +x, +y, +rx, +ry, +rot, +a0, +a1, ccw ? 1 : 0]); };
  P.rect = function (x, y, w, h) { this._ops.push(['R', +x, +y, +w, +h]); };
  P.roundRect = function (x, y, w, h, r) { this._ops.push(['RR', +x, +y, +w, +h, typeof r === 'number' ? r : Array.isArray(r) ? +(r[0] && r[0].x !== undefined ? r[0].x : r[0] || 0) : 0]); };
  P.arcTo = function (x1, y1, x2, y2, r) { this._ops.push(['AT', +x1, +y1, +x2, +y2, +r]); };
  P.addPath = function (p, m) { if (p && p._ops) this._ops.push(['P', p._ops, m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null]); };
  G.Path2D = Path2D;

  var nextId = 1;
  function Grad(id) { this._g = id; }
  Grad.prototype.addColorStop = function (o, c) { nc('stop', this._g, [+o, String(c)]); };
  function Pat(id) { this._p = id; }
  Pat.prototype.setTransform = function () {};

  var DEF = { fillStyle: '#000000', strokeStyle: '#000000', globalAlpha: 1, globalCompositeOperation: 'source-over', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
    miterLimit: 10, lineDashOffset: 0, shadowColor: 'rgba(0, 0, 0, 0)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, font: '10px sans-serif',
    textAlign: 'start', textBaseline: 'alphabetic', direction: 'ltr', letterSpacing: '0px', wordSpacing: '0px', fontKerning: 'auto', textRendering: 'auto',
    imageSmoothingEnabled: true, imageSmoothingQuality: 'low', filter: 'none', fontStretch: 'normal', fontVariantCaps: 'normal' };
  var NUM = { globalAlpha: 1, lineWidth: 1, miterLimit: 1, lineDashOffset: 1, shadowBlur: 1, shadowOffsetX: 1, shadowOffsetY: 1 };
  // 原生不處理的屬性：只存在這裡（讀得到、不影響畫面）。filter：iOS 的網頁畫布沒有 ctx.filter（設了讀回來還是 none），這裡一樣
  var LOCAL = { direction: 1, wordSpacing: 1, fontKerning: 1, textRendering: 1, fontStretch: 1, fontVariantCaps: 1, filter: 1 };

  function Ctx(canvas) { this.canvas = canvas; this._s = {}; for (var k in DEF) this._s[k] = DEF[k]; this._m = new M(1, 0, 0, 1, 0, 0); this._dash = []; this._stack = []; }
  var C = Ctx.prototype;
  Object.keys(DEF).forEach(function (k) {
    Object.defineProperty(C, k, {
      get: function () { return this._s[k]; },
      set: function (v) {
        if (NUM[k]) { v = +v; if (!isFinite(v)) return; if ((k === 'lineWidth' || k === 'miterLimit') && v <= 0) return; if (k === 'shadowBlur' && v < 0) return;
          if (k === 'globalAlpha' && (v < 0 || v > 1)) return; }
        if (k === 'filter') return;   // 跟 iOS 網頁畫布一樣：不支援 ctx.filter
        if (k === 'fillStyle' || k === 'strokeStyle') {
          if (v instanceof Grad) { this._s[k] = v; nc('style', this.canvas._id, [k, 'g', v._g]); return; }
          if (v instanceof Pat) { this._s[k] = v; nc('style', this.canvas._id, [k, 'p', v._p]); return; }
          var norm = nc('color', 0, [String(v)]); if (!norm) return;
          this._s[k] = norm; nc('set', this.canvas._id, [k, String(v)]); return;
        }
        if (k === 'font') { var ok = nc('set', this.canvas._id, [k, String(v)]); if (ok) this._s[k] = String(v); return; }
        if (k === 'shadowColor') { var sc = nc('color', 0, [String(v)]); if (!sc) return; this._s[k] = sc; nc('set', this.canvas._id, [k, String(v)]); return; }
        this._s[k] = v;
        if (!LOCAL[k]) nc('set', this.canvas._id, [k, k === 'letterSpacing' ? (parseFloat(v) || 0) : v]);
      },
    });
  });
  function call(ctx, m, args) { return nc('call', ctx.canvas._id, [m, args]); }
  C.save = function () { this._stack.push({ s: Object.assign({}, this._s), m: this._m, d: this._dash.slice() }); call(this, 'save', []); };
  C.restore = function () { var t = this._stack.pop(); if (!t) return; this._s = t.s; this._m = t.m; this._dash = t.d; call(this, 'restore', []); };
  C.reset = function () { for (var k in DEF) this._s[k] = DEF[k]; this._m = new M(1, 0, 0, 1, 0, 0); this._stack = []; this._dash = []; call(this, 'reset', []); };
  C.getTransform = function () { var m = this._m; return new M(m.a, m.b, m.c, m.d, m.e, m.f); };
  C.setTransform = function (a, b, c, d, e, f) {
    if (a && typeof a === 'object') { var o = a; a = o.a; b = o.b; c = o.c; d = o.d; e = o.e; f = o.f; }
    if (a === undefined) { a = 1; b = 0; c = 0; d = 1; e = 0; f = 0; }
    if (![a, b, c, d, e, f].every(isFinite)) return;
    this._m = new M(+a, +b, +c, +d, +e, +f); call(this, 'setTransform', [+a, +b, +c, +d, +e, +f]);
  };
  C.resetTransform = function () { this.setTransform(1, 0, 0, 1, 0, 0); };
  C.transform = function (a, b, c, d, e, f) { if (![a, b, c, d, e, f].every(isFinite)) return; var m = this._m.multiply(new M(a, b, c, d, e, f)); this.setTransform(m.a, m.b, m.c, m.d, m.e, m.f); };
  C.translate = function (x, y) { if (!isFinite(x) || !isFinite(y)) return; this.transform(1, 0, 0, 1, x, y); };
  C.scale = function (x, y) { if (!isFinite(x) || !isFinite(y)) return; this.transform(x, 0, 0, y, 0, 0); };
  C.rotate = function (a) { if (!isFinite(a)) return; var c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0); };
  C.setLineDash = function (d) { if (!d || d.some(function (v) { return !isFinite(v) || v < 0; })) return; var a = d.length % 2 ? d.concat(d) : d.slice(); this._dash = a; call(this, 'setLineDash', [a]); };
  C.getLineDash = function () { return this._dash.slice(); };
  ['beginPath', 'closePath'].forEach(function (m) { C[m] = function () { call(this, m, []); }; });
  ['moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo', 'arc', 'arcTo', 'ellipse', 'rect', 'fillRect', 'strokeRect', 'clearRect'].forEach(function (m) {
    C[m] = function () { var a = []; for (var i = 0; i < arguments.length; i++) a.push(typeof arguments[i] === 'boolean' ? (arguments[i] ? 1 : 0) : +arguments[i]); call(this, m, a); };
  });
  C.roundRect = function (x, y, w, h, r) { call(this, 'roundRect', [+x, +y, +w, +h, typeof r === 'number' ? r : Array.isArray(r) ? +(r[0] && r[0].x !== undefined ? r[0].x : r[0] || 0) : 0]); };
  // fill()／fill('evenodd')／fill(path)／fill(path, 'evenodd')；stroke、clip 同理
  ['fill', 'stroke', 'clip'].forEach(function (m) {
    C[m] = function (a, b) { if (a && a._ops) call(this, m, [a._ops, typeof b === 'string' ? b : 'nonzero']); else call(this, m, [null, typeof a === 'string' ? a : 'nonzero']); };
  });
  C.isPointInPath = function (a, b, c, d) { return a && a._ops ? !!call(this, 'isPointInPath', [a._ops, +b, +c, typeof d === 'string' ? d : 'nonzero']) : !!call(this, 'isPointInPath', [null, +a, +b, typeof c === 'string' ? c : 'nonzero']); };
  C.fillText = function (t, x, y, w) { call(this, 'fillText', [String(t), +x, +y, w === undefined ? -1 : +w]); };
  C.strokeText = function (t, x, y, w) { call(this, 'strokeText', [String(t), +x, +y, w === undefined ? -1 : +w]); };
  C.measureText = function (t) { return call(this, 'measureText', [String(t)]); };
  C.createLinearGradient = function (x0, y0, x1, y1) { return new Grad(nc('grad', 0, ['linear', +x0, +y0, +x1, +y1])); };
  C.createRadialGradient = function (x0, y0, r0, x1, y1, r1) { return new Grad(nc('grad', 0, ['radial', +x0, +y0, +r0, +x1, +y1, +r1])); };
  C.createPattern = function (img, rep) { var src = srcId(img); if (!src) return null; return new Pat(nc('pattern', 0, [src, rep == null ? 'repeat' : String(rep)])); };
  function srcId(img) { return img && (img._id || img._img) ? (img._id ? 'c' + img._id : 'i' + img._img) : null; }
  C.drawImage = function (img) {
    var src = srcId(img); if (!src) return;
    var a = []; for (var i = 1; i < arguments.length; i++) a.push(+arguments[i]);
    call(this, 'drawImage', [src, a]);
  };
  C.getImageData = function (x, y, w, h) { x = Math.floor(x); y = Math.floor(y); w = Math.floor(w); h = Math.floor(h);
    if (!(w > 0) || !(h > 0)) throw new RangeError('getImageData: 尺寸是 0');
    return { width: w, height: h, data: call(this, 'getImageData', [x, y, w, h]), colorSpace: 'srgb' }; };
  C.createImageData = function (w, h) { if (w && w.width) { h = w.height; w = w.width; } return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4), colorSpace: 'srgb' }; };
  C.putImageData = function (d, x, y) { call(this, 'putImageData', [d.data, d.width, d.height, Math.round(x), Math.round(y)]); };
  C.getContextAttributes = function () { return { alpha: true, colorSpace: 'srgb', desynchronized: false, willReadFrequently: false }; };

  /* 畫布：寬高改了就重新配置（跟網頁一樣：內容清空、狀態重設） */
  /* 畫布不用了（JS 回收）就請原生釋放那塊點陣：不然每開一張就永遠佔著記憶體。
     不用 FinalizationRegistry：它的通知要靠事件循環才會送出，共用核心跑在背景佇列上（沒有事件循環），永遠等不到。
     改成記每張畫布的弱參照，回收過後（__ncSweep，原生在 GC 之後呼叫；每開 64 張也掃一次）已經被回收的就釋放 */
  var live = [], made = 0;
  function sweep() {
    if (typeof WeakRef !== 'function') return 0;
    var keep = [], freed = 0;
    for (var i = 0; i < live.length; i++) { if (live[i].r.deref()) keep.push(live[i]); else { nc('free', live[i].id, []); freed++; } }
    live = keep; return freed;
  }
  G.__ncSweep = sweep;
  function Canvas(w, h) {
    this._w = w || 300; this._h = h || 150; this._id = nc('new', 0, [this._w, this._h]); this._ctx = null; this.style = {};
    if (typeof WeakRef === 'function') { live.push({ r: new WeakRef(this), id: this._id }); if (++made % 64 === 0) sweep(); }
  }
  Object.defineProperty(Canvas.prototype, 'width', { get: function () { return this._w; }, set: function (v) { v = Math.max(0, Math.floor(+v) || 0); this._w = v; nc('resize', this._id, [this._w, this._h]); if (this._ctx) this._ctx._reset(); } });
  Object.defineProperty(Canvas.prototype, 'height', { get: function () { return this._h; }, set: function (v) { v = Math.max(0, Math.floor(+v) || 0); this._h = v; nc('resize', this._id, [this._w, this._h]); if (this._ctx) this._ctx._reset(); } });
  Canvas.prototype.getContext = function (t) { if (t !== '2d') return null; return this._ctx || (this._ctx = new Ctx(this)); };
  Canvas.prototype.addEventListener = function () {}; Canvas.prototype.removeEventListener = function () {};
  Canvas.prototype.getBoundingClientRect = function () { return { x: 0, y: 0, left: 0, top: 0, width: this._w, height: this._h, right: this._w, bottom: this._h }; };
  C._reset = function () { for (var k in DEF) this._s[k] = DEF[k]; this._m = new M(1, 0, 0, 1, 0, 0); this._stack = []; this._dash = []; };
  /* new ImageData(w, h)／new ImageData(data, w, h) */
  G.ImageData = function (a, b, c) {
    if (typeof a === 'number') { this.width = a; this.height = b; this.data = new Uint8ClampedArray(a * b * 4); }
    else { this.data = a; this.width = b; this.height = c === undefined ? (a.length / 4 / b) : c; }
    this.colorSpace = 'srgb';
  };
  G.HTMLCanvasElement = Canvas; G.CanvasRenderingContext2D = Ctx; G.OffscreenCanvas = Canvas;
  /* 原生交進來的圖片（照片、貼圖）：ABAINative.image(id, w, h) */
  function Img(id, w, h) { this._img = id; this.width = this.naturalWidth = w; this.height = this.naturalHeight = h; this.complete = true; }
  G.ABAINativeImage = Img;
  G.HTMLImageElement = Img;

  var noop = function () {};
  var fonts = { check: function () { return true; }, load: function () { return Promise.resolve([]); }, ready: Promise.resolve(), add: noop, delete: noop, has: function () { return true; },
    addEventListener: noop, removeEventListener: noop, status: 'loaded', forEach: noop };
  if (typeof G.document === 'undefined') {
    G.document = { createElement: function (t) { return t === 'canvas' ? new Canvas() : { style: {}, setAttribute: noop, appendChild: noop, addEventListener: noop }; },
      fonts: fonts, head: { appendChild: noop }, body: { appendChild: noop }, addEventListener: noop, removeEventListener: noop, visibilityState: 'visible',
      documentElement: { style: {}, lang: 'zh-Hant', dataset: {}, classList: { contains: function () { return false; }, add: noop, remove: noop, toggle: noop }, setAttribute: noop, getAttribute: function () { return null; } },
      getElementById: function () { return null; }, querySelector: function () { return null; }, querySelectorAll: function () { return []; },
      createTextNode: function () { return {}; }, hidden: false };
  }
  if (typeof G.window === 'undefined') G.window = G;
  G.addEventListener = G.addEventListener || noop; G.removeEventListener = G.removeEventListener || noop; G.dispatchEvent = G.dispatchEvent || noop;
  G.Event = G.Event || function (t) { this.type = t; };
  G.devicePixelRatio = G.devicePixelRatio || 3;
  G.navigator = G.navigator || { userAgent: 'ABAINative', platform: 'iPhone', maxTouchPoints: 5 };
  G.performance = G.performance || { now: function () { return Date.now(); } };
  G.requestAnimationFrame = G.requestAnimationFrame || function (f) { return 0; };
  G.cancelAnimationFrame = G.cancelAnimationFrame || noop;
  /* 計時器：原生的 __ncTimer(ms, fn) 排在核心的同一條佇列上（ABAICore），回傳 id；__ncClear(id) 取消 */
  if (typeof G.__ncTimer === 'function') {
    G.setTimeout = function (f, ms) { var a = Array.prototype.slice.call(arguments, 2); return G.__ncTimer(+ms || 0, function () { f.apply(null, a); }); };
    G.clearTimeout = function (id) { if (id) G.__ncClear(id); };
    G.requestIdleCallback = function (f) { return G.__ncTimer(1, function () { f({ didTimeout: false, timeRemaining: function () { return 8; } }); }); };
    G.cancelIdleCallback = G.clearTimeout;
  } else { G.setTimeout = G.setTimeout || function () { return 0; }; G.clearTimeout = G.clearTimeout || noop; }
  G.localStorage = G.localStorage || { getItem: function () { return null; }, setItem: noop, removeItem: noop };
})();
