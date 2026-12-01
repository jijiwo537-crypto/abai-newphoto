import Foundation
import Metal

/// 原生正式引擎：調節＋濾鏡＋HSL 逐像素在 GPU 上算（不經 8 位元色彩表）。
///
/// 公式是網頁 utils/lutGpu.ts 的 front()／vibrance()／hslAdjust()，但兩處照存檔用的 CPU 路線（photoPixelCore）：
/// 白平衡後的負值保留到肩部之後才夾、濾鏡混合在 HSL 之前。精度升級：
///  · 全程 32 位元浮點；色調曲線（1025 項）與曲線（256 項）放在浮點緩衝區自己內插（網頁是 16 位元貼圖）
///  · 濾鏡 LUT 是 32 位元浮點 3D 貼圖，在著色器裡自己做三線性內插
///  · 只在輸出 8 位元時抖色（輸出成 16 位元浮點時不抖）
/// 跟網頁版的外觀比對：ΔE2000（tests/native-parity/color/develop.swift）。
final class ABAIDevelop {
    static let shared = ABAIDevelop()
    let device: MTLDevice?
    private let queue: MTLCommandQueue?
    private var pipe8: MTLComputePipelineState?
    private var pipe16: MTLComputePipelineState?
    private let sampler: MTLSamplerState?
    private(set) var setupError: String?

    /// 跟 MSL 的 Uniforms 一一對應（全部 4 位元組欄位，沒有對齊問題）
    struct Uniforms {
        var linear: UInt32 = 0, hasWB: UInt32 = 0, hasTone: UInt32 = 0, hasCurve: UInt32 = 0
        var wb: (Float, Float, Float, Float, Float, Float, Float, Float, Float) = (1, 0, 0, 0, 1, 0, 0, 0, 1)
        var k: Float = 1, peak: Float = 1, sat: Float = 1, vib: Float = 0
        var hasHsl: UInt32 = 0, hasFilm: UInt32 = 0, filmMix: Float = 0, filmScale: Float = 1, filmOffset: Float = 0
        var dither: UInt32 = 1, flipY: UInt32 = 1, height: UInt32 = 0
        var hslH: (Float, Float, Float, Float, Float, Float, Float, Float) = (0, 0, 0, 0, 0, 0, 0, 0)
        var hslS: (Float, Float, Float, Float, Float, Float, Float, Float) = (0, 0, 0, 0, 0, 0, 0, 0)
        var hslL: (Float, Float, Float, Float, Float, Float, Float, Float) = (0, 0, 0, 0, 0, 0, 0, 0)
        /// 局部陰影／亮部（utils/localTone）：底圖貼圖＋增益表（1025 項）
        var hasLocal: UInt32 = 0
        var originY: UInt32 = 0, premultiplied: UInt32 = 0
    }

    static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct U {
      uint linear, hasWB, hasTone, hasCurve;
      float wb[9];
      float k, peak, sat, vib;
      uint hasHsl, hasFilm; float filmMix, filmScale, filmOffset;
      uint dither, flipY, height;
      float hslH[8], hslS[8], hslL[8];
      uint hasLocal, originY, premultiplied;
    };
    constant float KNEE = 0.55;
    constant float HC[8] = {0., 30., 60., 120., 180., 240., 270., 300.};
    static float3 toLinear(float3 v){ return select(pow((v + .055) / 1.055, float3(2.4)), v / 12.92, v < float3(.04045)); }
    static float3 toSrgb(float3 v){ return select(1.055 * pow(max(v, 0.), float3(1. / 2.4)) - .055, v * 12.92, v < float3(.0031308)); }
    static float shoulder(float x, float peak){
      if (peak <= 1. || x <= KNEE) return x;
      float a = (peak - 1.) / (1. - KNEE), t = (x - KNEE) / (peak - KNEE);
      return KNEE + (1. - KNEE) * min(1., ((1. + a) * t) / (1. + a * t));
    }
    static float shoulderC(float x, float peak){ return x <= 0. ? 0. : clamp(shoulder(x, peak), 0., 1.); }
    static float table(constant float* t, int n, float x){ float f = clamp(x, 0., 1.) * float(n - 1); int i = min(int(f), n - 2); return mix(t[i], t[i + 1], f - float(i)); }
    static float3 hueMix(float3 c, float mx, float mn, float fmx, float fmn){ return mx > mn ? fmn + (fmx - fmn) * (c - mn) / (mx - mn) : float3(fmx); }
    static float3 front(float3 c, constant U& u, constant float* tone, constant float* curve){
      if (u.linear != 0) {
        c = toLinear(c);
        if (u.hasWB != 0) c = float3(u.wb[0]*c.r + u.wb[1]*c.g + u.wb[2]*c.b, u.wb[3]*c.r + u.wb[4]*c.g + u.wb[5]*c.b, u.wb[6]*c.r + u.wb[7]*c.g + u.wb[8]*c.b);
        // 負值（白平衡把飽和色推到色域外）先保留：跟存檔用的 CPU 路線一樣，肩部表在 ≤0 時取 0、其餘夾在 0…1
        c = c * u.k;
        if (u.peak > 1.) { float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); c = hueMix(c, mx, mn, shoulderC(mx, u.peak), shoulderC(mn, u.peak)); }
        c = toSrgb(clamp(c, 0., 1.));
      }
      if (u.hasTone != 0) { c = clamp(c, 0., 1.); float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)); c = hueMix(c, mx, mn, table(tone, 1025, mx), table(tone, 1025, mn)); }
      if (u.hasCurve != 0) {
        // 曲線：先總曲線（第 0 條），再各通道（1、2、3 條），每條 256 項（0…1）
        c = float3(table(curve + 256, 256, table(curve, 256, c.r)), table(curve + 512, 256, table(curve, 256, c.g)), table(curve + 768, 256, table(curve, 256, c.b)));
      }
      if (u.sat != 1.) {
        float l = dot(c, float3(.2126, .7152, .0722)), k = u.sat;
        if (k > 1.) { float3 d = c - l; for (int i = 0; i < 3; i++) { float di = d[i]; if (di > 0. && di * k > 1. - l) k = (1. - l) / di; else if (di < 0. && di * k < -l) k = l / -di; } }
        c = l + (c - l) * k;
      }
      return clamp(c, 0., 1.);
    }
    static float skinWeight(float3 c){
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), ch = mx - mn;
      if (mx <= 0. || ch <= 0.) return 0.;
      float s = ch / mx, h;
      if (mx == c.r) h = 60. * ((c.g - c.b) / ch); else if (mx == c.g) h = 60. * ((c.b - c.r) / ch + 2.); else h = 60. * ((c.r - c.g) / ch + 4.);
      if (h > 180.) h -= 360.;
      float hueW = smoothstep(-12., 5., h) * (1. - smoothstep(38., 55., h));
      float satW = smoothstep(.06, .15, s) * (1. - smoothstep(.6, .85, s));
      return hueW * satW * smoothstep(.03, .1, mx);
    }
    static float3 vibrance(float3 c, float vib){
      if (vib == 0.) return c;
      float avg = (c.r + c.g + c.b) * .33333, mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
      float s = mx == 0. ? 0. : (mx - mn) / mx;
      float k = vib > 0. ? 1. + vib * (1. - s * s) * (1. - .7 * skinWeight(c)) : max(0., 1. + vib);
      return clamp(avg + (c - avg) * k, 0., 1.);
    }
    static float gmod(float x, float y){ return x - y * floor(x / y); }
    static float3 hslAdjust(float3 c, constant U& u){
      float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), chroma = mx - mn;
      float tg = clamp((chroma - .03) / .09, 0., 1.), gate = tg * tg * (3. - 2. * tg);
      if (gate <= 0.) return c;
      float hue;
      if (mx == c.r) hue = 60. * gmod((c.g - c.b) / chroma, 6.); else if (mx == c.g) hue = 60. * ((c.b - c.r) / chroma + 2.); else hue = 60. * ((c.r - c.g) / chroma + 4.);
      if (hue < 0.) hue += 360.;
      float lgt = (mx + mn) * .5, sat = chroma / (1. - abs(mx + mn - 1.));
      int i0 = 7; for (int k = 0; k < 7; k++) { if (hue < HC[k + 1]) { i0 = k; break; } }
      float c0 = HC[i0], c1 = i0 == 7 ? 360. : HC[i0 + 1]; int i1 = i0 == 7 ? 0 : i0 + 1;
      float tt = c1 == c0 ? 0. : (hue - c0) / (c1 - c0), wb = tt * tt * (3. - 2. * tt), wa = 1. - wb;
      float dh = (u.hslH[i0] * wa + u.hslH[i1] * wb) * gate, ds = (u.hslS[i0] * wa + u.hslS[i1] * wb) * gate, dl = (u.hslL[i0] * wa + u.hslL[i1] * wb) * gate;
      float h2 = hue + dh; if (h2 < 0.) h2 += 360.; else if (h2 >= 360.) h2 -= 360.;
      float s2 = clamp(sat * (1. + ds), 0., 1.), l2 = clamp(dl >= 0. ? lgt + (1. - lgt) * dl : lgt * (1. + dl), 0., 1.);
      float cc = (1. - abs(2. * l2 - 1.)) * s2, hp = h2 / 60., xx = cc * (1. - abs(gmod(hp, 2.) - 1.));
      float3 o = hp < 1. ? float3(cc, xx, 0.) : hp < 2. ? float3(xx, cc, 0.) : hp < 3. ? float3(0., cc, xx) : hp < 4. ? float3(0., xx, cc) : hp < 5. ? float3(xx, 0., cc) : float3(cc, 0., xx);
      return clamp(o + (l2 - cc * .5), 0., 1.);
    }
    /* 濾鏡 LUT：自己讀 8 個格點、用 32 位元浮點做三線性內插（跟 CPU 的 photoPixelCore 同一種對法：座標＝顏色 × (size−1)）。
       不用硬體取樣器：GPU 的線性取樣內插權重精度有限，在濾鏡變化劇烈處會差到肉眼邊緣 */
    static float3 filmAt(texture3d<float> t, float3 c){
      int m = int(t.get_width()) - 1;
      float3 f = clamp(c, 0., 1.) * float(m);
      int3 i0 = min(int3(f), int3(m)), i1 = min(i0 + 1, int3(m));
      float3 d = f - float3(i0);
      float3 c000 = t.read(uint3(i0.x, i0.y, i0.z)).rgb, c100 = t.read(uint3(i1.x, i0.y, i0.z)).rgb;
      float3 c010 = t.read(uint3(i0.x, i1.y, i0.z)).rgb, c110 = t.read(uint3(i1.x, i1.y, i0.z)).rgb;
      float3 c001 = t.read(uint3(i0.x, i0.y, i1.z)).rgb, c101 = t.read(uint3(i1.x, i0.y, i1.z)).rgb;
      float3 c011 = t.read(uint3(i0.x, i1.y, i1.z)).rgb, c111 = t.read(uint3(i1.x, i1.y, i1.z)).rgb;
      float3 x00 = mix(c000, c100, d.x), x10 = mix(c010, c110, d.x), x01 = mix(c001, c101, d.x), x11 = mix(c011, c111, d.x);
      return mix(mix(x00, x10, d.y), mix(x01, x11, d.y), d.z);
    }
    /* 調色輪（utils/colorGrade：HDR 色輪 → 一級色輪／Log 色輪），同 ABAIColorCore.applyGrade */
    static float gss(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
    static float3 colourGrade(float3 c, constant float* g){
      float3 x = c;
      const float3 Kw = float3(.2126, .7152, .0722);
      if (g[0] != 0.) {
        float3 L = toLinear(clamp(x, 0., 1.));
        float ev = log2(max(dot(L, Kw), 1. / 4096.) / .18);
        float3 gain = 0.; float S = 1.;
        for (int i = 0; i < 6; i++) {
          constant float* z = g + 2 + i * 8;
          if (z[7] == 0.) continue;
          float t = z[1] < 1e-3 ? (ev >= z[0] ? 1. : 0.) : gss(z[0] - z[1] / 2., z[0] + z[1] / 2., ev);
          float w = z[2] > .5 ? 1. - t : t;
          gain += w * float3(z[3], z[4], z[5]); S *= 1. + (z[6] - 1.) * w;
        }
        L *= exp2(gain);
        float Y = dot(L, Kw); L = max(0., Y + S * (L - Y));
        L *= exp2(float3(g[50], g[51], g[52]));
        Y = dot(L, Kw); L = max(0., Y + g[53] * (L - Y));
        float m = max(L.r, max(L.g, L.b)); L *= m > 1. ? 1. / m : 1.;
        x = toSrgb(L);
      }
      if (g[1] != 0.) {
        constant float* w = g + 54;
        float3 off = float3(w[0], w[1], w[2]), Lf = float3(w[3], w[4], w[5]), E = float3(w[6], w[7], w[8]), K = float3(w[9], w[10], w[11]), M = float3(w[12], w[13], w[14]);
        float3 lS = float3(w[15], w[16], w[17]), lM = float3(w[18], w[19], w[20]), lH = float3(w[21], w[22], w[23]);
        float3 v = x + off; x = pow(max((v + Lf * (1. - v)) * K, 0.), E);
        float y0 = dot(x, Kw); x += pow(max((y0 + M.x * (1. - y0)) * M.z, 0.), M.y) - y0;
        float Y = dot(x, Kw);
        float wS = 1. - gss(.333 - .12, .333 + .12, Y), wH = gss(.55 - .12, .55 + .12, Y), wM = max(0., 1. - wS - wH);
        x = clamp(x + lS * wS + lM * wM + lH * wH, 0., 1.);
      }
      return clamp(x, 0., 1.);
    }
    /* 局部陰影／亮部：保邊底圖（聯合雙邊上取樣）→ 增益表 → 亮部保護 → 線性光裡乘回去（同 lutGpu 的 localTone） */
    static float3 localTone(float3 c, float2 uv, texture2d<float> base, constant float* gain){
      float Y = dot(c, float3(.2126, .7152, .0722));
      int2 sz = int2(base.get_width(), base.get_height()); float2 f = uv * float2(sz) - .5, fl = floor(f), t = f - fl;
      int2 m = sz - 1, p0 = clamp(int2(fl), int2(0), m), p1 = clamp(int2(fl) + 1, int2(0), m);
      float b00 = base.read(uint2(p0.x, p0.y)).r, b10 = base.read(uint2(p1.x, p0.y)).r, b01 = base.read(uint2(p0.x, p1.y)).r, b11 = base.read(uint2(p1.x, p1.y)).r;
      const float K = 1. / (.12 * .12);
      float w00 = (1. - t.x) * (1. - t.y) / (1. + (Y - b00) * (Y - b00) * K), w10 = t.x * (1. - t.y) / (1. + (Y - b10) * (Y - b10) * K);
      float w01 = (1. - t.x) * t.y / (1. + (Y - b01) * (Y - b01) * K), w11 = t.x * t.y / (1. + (Y - b11) * (Y - b11) * K);
      float ws = w00 + w10 + w01 + w11;
      float B = clamp(ws > 1e-6 ? (w00 * b00 + w10 * b10 + w01 * b01 + w11 * b11) / ws : (b00 + b10 + b01 + b11) * .25, 0., 1.);
      float g = table(gain, 1025, B);
      float3 l = toLinear(c);
      if (g > 1.) {
        float M = max(c.r, max(c.g, c.b)), mL = max(l.r, max(l.g, l.b)), tt = clamp((M - .75) / .25, 0., 1.);
        g = 1. + (g - 1.) * (1. - tt * tt * (3. - 2. * tt));
        if (mL > 1e-6) g = max(1., min(g, 1. / mL));
      }
      return toSrgb(clamp(l * g, 0., 1.));
    }
    static float hashq(uint2 q){ q = q * uint2(1597334673u, 3812015801u); uint n = (q.x ^ q.y) * 1597334673u; return float(n) * (1.0 / 4294967296.0); }
    static float3 develop(float3 base, float2 uv, constant U& u, constant float* tone, constant float* curve, constant float* gr, texture3d<float> film, texture2d<float> lbase, constant float* lgain, sampler s){
      if (u.hasLocal != 0) base = localTone(base, uv, lbase, lgain);
      // 順序跟存檔用的 CPU 路線（photoPixelCore）一樣：自然飽和度 → 濾鏡（依強度混合）→ HSL
      float3 c = vibrance(front(base, u, tone, curve), u.vib);
      if (u.hasFilm != 0) c = mix(c, filmAt(film, c), u.filmMix);
      if (u.hasHsl != 0) c = hslAdjust(c, u);
      return colourGrade(c, gr);
    }
    kernel void develop8(texture2d<float, access::read> src [[texture(0)]], texture3d<float> film [[texture(1)]],
                         texture2d<float, access::write> dst [[texture(2)]], sampler s [[sampler(0)]],
                         constant U& u [[buffer(0)]], constant float* tone [[buffer(1)]], constant float* curve [[buffer(2)]], constant float* gr [[buffer(3)]], texture2d<float> lbase [[texture(3)]], constant float* lgain [[buffer(4)]],
                         constant float2& editor [[buffer(5)]], constant float* mask [[buffer(6)]], texture2d<float, access::read> editorAlpha [[texture(4)]], uint2 gid [[thread_position_in_grid]]) {
      if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
      float4 px = src.read(gid);
      float3 o = editor.y > 0. ? px.rgb : develop(clamp(px.rgb, 0., 1.), (float2(gid) + .5) / float2(dst.get_width(), dst.get_height()), u, tone, curve, gr, film, lbase, lgain, s);
      // 與 photoPixelCore.sharpenDetailRows 相同：從原圖取四鄰，準確重現 JS 的差值截斷與右移。
      if (editor.x > 0. && all(gid > 0u) && gid.x + 1 < src.get_width() && gid.y + 1 < src.get_height()) {
        float3 neighbors = rint(255. * src.read(gid - uint2(1, 0)).rgb) + rint(255. * src.read(gid + uint2(1, 0)).rgb)
                         + rint(255. * src.read(gid - uint2(0, 1)).rgb) + rint(255. * src.read(gid + uint2(0, 1)).rgb);
        float3 detail = floor(trunc(rint(255. * px.rgb) - .25 * neighbors) * .5);
        o += detail * editor.x;
      }
      if (u.dither != 0) { uint row = gid.y + u.originY; uint2 q = uint2(gid.x, u.flipY != 0 ? (u.height - 1 - row) : row); float d = hashq(q) + hashq(q + uint2(7919u, 104729u)) - 1.; o = clamp(o + d / 255., 0., 1.); }
      if (mask[0] != 0.) {
        float2 p = float2(gid) + .5 - float2(mask[1], mask[2]) * float2(dst.get_width(), dst.get_height());
        float2 dir = float2(mask[3], mask[4]);
        float2 local = float2(dot(p, dir), dot(p, float2(-dir.y, dir.x)));
        float alpha;
        if (mask[0] == 3.) {
          alpha = editorAlpha.read(gid).r;
        } else if (mask[0] == 1.) {
          alpha = clamp(.5 - local.x / (2. * mask[5]), 0., 1.);
        } else {
          float radius = length(local / float2(mask[5], mask[6]));
          float t = clamp((radius - mask[7]) / (1. - mask[7]), 0., 1.);
          // Canvas has six linear segments through the smoothstep curve.
          float lower = floor(t * 6.) / 6., upper = min(1., lower + 1. / 6.);
          float position = t * 6. - floor(t * 6.);
          alpha = 1. - mix(smoothstep(0., 1., lower), smoothstep(0., 1., upper), position);
        }
        alpha = rint(alpha * 255.) / 255.;
        if (mask[8] != 0.) alpha = 1. - alpha;
        o = mix(px.rgb, rint(clamp(o, 0., 1.) * 255.) / 255., alpha);
      }
      dst.write(float4(o, px.a), gid);
    }
    kernel void develop16(texture2d<float, access::read> src [[texture(0)]], texture3d<float> film [[texture(1)]],
                          texture2d<float, access::write> dst [[texture(2)]], sampler s [[sampler(0)]],
                          constant U& u [[buffer(0)]], constant float* tone [[buffer(1)]], constant float* curve [[buffer(2)]], constant float* gr [[buffer(3)]], texture2d<float> lbase [[texture(3)]], constant float* lgain [[buffer(4)]],
                          uint2 gid [[thread_position_in_grid]]) {
      if (gid.x >= dst.get_width() || gid.y >= dst.get_height()) return;
      float4 px = src.read(gid);
      float3 base = u.premultiplied != 0 ? px.rgb / max(px.a, .00001f) : px.rgb;
      float3 rgb = develop(clamp(base, 0., 1.), (float2(gid) + .5) / float2(dst.get_width(), dst.get_height()), u, tone, curve, gr, film, lbase, lgain, s);
      dst.write(float4(u.premultiplied != 0 ? rgb * px.a : rgb, px.a), gid);
    }
    """

    private init() {
        device = MTLCreateSystemDefaultDevice()
        queue = device?.makeCommandQueue()
        var samp: MTLSamplerState? = nil
        if let d = device {
            do {
                let lib = try d.makeLibrary(source: ABAIDevelop.source, options: nil)
                pipe8 = try d.makeComputePipelineState(function: lib.makeFunction(name: "develop8")!)
                pipe16 = try d.makeComputePipelineState(function: lib.makeFunction(name: "develop16")!)
            } catch { setupError = "著色器：\(error)" }
            let sd = MTLSamplerDescriptor()
            sd.minFilter = .linear; sd.magFilter = .linear
            sd.sAddressMode = .clampToEdge; sd.tAddressMode = .clampToEdge; sd.rAddressMode = .clampToEdge
            samp = d.makeSamplerState(descriptor: sd)
        } else { setupError = "沒有 Metal 裝置" }
        sampler = samp
    }
    var ready: Bool { pipe8 != nil && pipe16 != nil && sampler != nil && queue != nil }

    /// 參數（跟網頁 EditorParams 同單位）→ GPU 的 uniforms 與兩張表。用 ABAIColorCore 同一套前置計算（白平衡矩陣、色調表）
    /// grade：調色輪，78 個浮點數 [有 HDR, 有一級, HDR 6 區 × 8, 全域 4, off L E K m logS logM logH 各 3]
    struct Prepared { var u: Uniforms; var tone: [Float]; var curve: [Float]; var grade: [Float]; var gain: [Float] = [1, 1] }
    /// local：編輯器在陰影或亮部不是 0 時用局部版（色調表不含陰影／亮部，改由底圖＋增益表在局部套）
    func prepare(_ p: ABAIColorCore.Params, filmSize: Int, local: Bool = false) -> Prepared {
        let useLocal = local && (p.shadows != 0 || p.highlights != 0)
        let st = ABAIColorCore.makeToneStage(p, noSH: useLocal)
        var u = Uniforms()
        u.linear = (st.wb != nil || st.ev != 0) ? 1 : 0
        if let m = st.wb { u.hasWB = 1; u.wb = (Float(m[0]), Float(m[1]), Float(m[2]), Float(m[3]), Float(m[4]), Float(m[5]), Float(m[6]), Float(m[7]), Float(m[8])) }
        u.k = Float(st.ev != 0 ? pow(2, st.ev) : 1); u.peak = Float(st.peak); u.sat = Float(st.sat)
        u.vib = Float(p.vib * 0.5 / 100)
        var tone: [Float] = [0, 1]
        if let t = st.tone { u.hasTone = 1; tone = t.map { Float($0) } }
        var curve = [Float](repeating: 0, count: 1024)
        for i in 0..<256 { for c in 0..<4 { curve[c * 256 + i] = Float(i) / 255 } }
        if let cv = p.curves { u.hasCurve = 1; for (c, t) in [cv.rgb, cv.r, cv.g, cv.b].enumerated() { for i in 0..<256 { curve[c * 256 + i] = Float(t[i]) / 255 } } }
        let hasHsl = !p.hsl.allSatisfy { $0.h == 0 && $0.s == 0 && $0.l == 0 }
        if hasHsl {
            u.hasHsl = 1
            var h = [Float](repeating: 0, count: 8), s = h, l = h
            for k in 0..<8 { h[k] = Float(p.hsl[k].h / 100 * 15); s[k] = Float(p.hsl[k].s / 100 * 0.5); l[k] = Float(p.hsl[k].l / 100 * 0.1) }
            u.hslH = (h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]); u.hslS = (s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7]); u.hslL = (l[0], l[1], l[2], l[3], l[4], l[5], l[6], l[7])
        }
        if filmSize > 0 && p.lutAmount > 0 { u.hasFilm = 1; u.filmMix = Float(p.lutAmount / 100); u.filmScale = Float(filmSize - 1) / Float(filmSize); u.filmOffset = 0.5 / Float(filmSize) }
        var grade = [Float](repeating: 0, count: 78)
        if let G = ABAIColorCore.makeGrade(p.grade) {
            if let z = G.hdrZ, let g = G.hdrG { grade[0] = 1; for i in 0..<48 { grade[2 + i] = Float(z[i]) }; for i in 0..<4 { grade[50 + i] = Float(g[i]) } }
            if G.wheels { grade[1] = 1; for (k, a) in [G.off, G.L, G.E, G.K, G.m, G.logS, G.logM, G.logH].enumerated() { for i in 0..<3 { grade[54 + k * 3 + i] = Float(a[i]) } } }
        }
        var prep = Prepared(u: u, tone: tone, curve: curve, grade: grade)
        if useLocal { prep.u.hasLocal = 1; prep.gain = ABAIColorCore.makeLocalGain(p).map { Float($0) } }
        return prep
    }

    /// 濾鏡（size³×3、8 位元）→ 32 位元浮點 3D 貼圖（64³ 約 4MB）
    func makeFilm(_ rgb: [UInt8], size: Int) -> MTLTexture? {
        guard let d = device else { return nil }
        let td = MTLTextureDescriptor()
        td.textureType = .type3D; td.pixelFormat = .rgba32Float; td.width = size; td.height = size; td.depth = size
        td.usage = .shaderRead; td.storageMode = .shared
        guard let t = d.makeTexture(descriptor: td) else { return nil }
        var h = [Float](repeating: 1, count: size * size * size * 4)
        for i in 0..<(size * size * size) { for c in 0..<3 { h[i * 4 + c] = Float(rgb[i * 3 + c]) / 255 } }
        h.withUnsafeBytes { t.replace(region: MTLRegionMake3D(0, 0, 0, size, size, size), mipmapLevel: 0, slice: 0, withBytes: $0.baseAddress!, bytesPerRow: size * 16, bytesPerImage: size * size * 16) }
        return t
    }
    private lazy var emptyFilm: MTLTexture? = makeFilm([0, 0, 0], size: 1)
    private lazy var emptyBase: MTLTexture? = makeLocalBase([0.5], 1, 1)
    /// 局部陰影／亮部的底圖（ABAIColorCore.buildLocalBase 的結果）→ 32 位元浮點貼圖
    func makeLocalBase(_ data: [Double], _ w: Int, _ h: Int) -> MTLTexture? {
        guard let d = device else { return nil }
        let td = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r32Float, width: w, height: h, mipmapped: false)
        td.usage = .shaderRead; td.storageMode = .shared
        guard let t = d.makeTexture(descriptor: td) else { return nil }
        let f = data.map { Float($0) }
        f.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: $0.baseAddress!, bytesPerRow: w * 4) }
        return t
    }

    /// src → dst（dst 是 rgba8Unorm 就抖色；rgba16Float 不抖）
    /// localBase：makeLocalBase 的結果（prep 用了局部時必須給）
    func run(_ prep: Prepared, src: MTLTexture, film: MTLTexture?, dst: MTLTexture, localBase: MTLTexture? = nil, dither: Bool = true, flipY: Bool = true, imageY: Int = 0, imageHeight: Int? = nil,
             premultiplied: Bool = false, editorSharpen: Double = 0, identityColour: Bool = false, editorMask: [Float] = [], editorMaskAlpha: MTLTexture? = nil) -> Bool {
        let half = dst.pixelFormat == .rgba16Float
        guard editorMask.isEmpty || (!half && editorMask.count == 9) else { return false }
        if editorMask.first == 3 {
            guard let editorMaskAlpha, editorMaskAlpha.width == dst.width, editorMaskAlpha.height == dst.height else { return false }
        }
        guard imageY >= 0, imageY <= Int(UInt32.max), let fullHeight = UInt32(exactly: imageHeight ?? dst.height),
              Int(fullHeight) >= dst.height + imageY, localBase == nil || imageY == 0 && Int(fullHeight) == dst.height,
              ready, let pipe = half ? pipe16 : pipe8, let q = queue, let cb = q.makeCommandBuffer(), let enc = cb.makeComputeCommandEncoder(),
              let f = film ?? emptyFilm else { return false }
        var u = prep.u; u.dither = dither && !half ? 1 : 0; u.flipY = flipY ? 1 : 0; u.height = fullHeight
        u.originY = UInt32(imageY); u.premultiplied = premultiplied ? 1 : 0
        if film == nil { u.hasFilm = 0 }
        if localBase == nil { u.hasLocal = 0 }
        guard let lb = localBase ?? emptyBase else { return false }
        enc.setComputePipelineState(pipe)
        enc.setTexture(src, index: 0); enc.setTexture(f, index: 1); enc.setTexture(dst, index: 2); enc.setTexture(lb, index: 3)
        enc.setSamplerState(sampler!, index: 0)
        enc.setBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 0)
        // 1025 個 Float 是 4100 bytes，超過 Metal inline setBytes 的上限。
        let tables = [prep.tone, prep.curve, prep.grade, prep.gain]
        for (index, table) in tables.enumerated() {
            let bound = table.withUnsafeBytes { bytes -> Bool in
                guard let address = bytes.baseAddress, !bytes.isEmpty else { return false }
                if bytes.count <= 4096 {
                    enc.setBytes(address, length: bytes.count, index: index + 1)
                } else {
                    guard let buffer = device?.makeBuffer(bytes: address, length: bytes.count, options: .storageModeShared) else { return false }
                    enc.setBuffer(buffer, offset: 0, index: index + 1)
                }
                return true
            }
            if !bound { enc.endEncoding(); return false }
        }
        if !half {
            enc.setTexture(editorMaskAlpha ?? lb, index: 4)
            var editor = SIMD2<Float>(Float(editorSharpen / 100 * 1.18 / 255), identityColour ? 1 : 0)
            enc.setBytes(&editor, length: MemoryLayout<SIMD2<Float>>.stride, index: 5)
            let mask = editorMask.isEmpty ? [Float(0)] : editorMask
            mask.withUnsafeBytes { enc.setBytes($0.baseAddress!, length: $0.count, index: 6) }
        }
        let w = pipe.threadExecutionWidth, h = max(1, pipe.maxTotalThreadsPerThreadgroup / w)
        enc.dispatchThreadgroups(MTLSize(width: (dst.width + w - 1) / w, height: (dst.height + h - 1) / h, depth: 1), threadsPerThreadgroup: MTLSize(width: w, height: h, depth: 1))
        enc.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        return cb.status == .completed
    }
}
