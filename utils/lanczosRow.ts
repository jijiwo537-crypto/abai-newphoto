/* 影片縮小的第一趟：先橫的（1/2）。
 *
 * 12×12 點一次算完，每個像素要取 144 次；三支大影片一起播就把顯示卡吃滿（實機每格 29 毫秒）。
 * 這套權重橫的跟直的可以分開算：先橫 12 點、再直 12 點，結果一樣，取樣少到約四分之一。
 * 中間那張用 16 位元小數存：權重有負的，存成 0～255 會被切掉、邊緣就不一樣了。
 * 手機開不了 16 位元畫布就回 null，呼叫端照舊一次算完。 */
export const LANCZOS = 'const float W[12]=float[12](-.0078,-.0637,-.0719,.1409,.5732,.9441,.9441,.5732,.1409,-.0719,-.0637,-.0078);';
/** 第二趟（直的）：貼在呼叫端的著色器裡。mid＝(1/貼圖寬, 有幾列, 1/貼圖高, 開關) */
export const LANCZOS_COLUMN = 'vec4 column(sampler2D t,float v,float py,vec4 mid){vec4 s=vec4(0.);float n=0.;for(int y=0;y<12;y++){float q=clamp((v+py*(float(y)-5.5)/3.)*mid.y,.5,mid.y-.5);s+=textureLod(t,vec2(gl_FragCoord.x*mid.x,q*mid.z),0.)*W[y];n+=W[y];}return s/n;}';
const VERT = '#version 300 es\nvoid main(){gl_Position=vec4(vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.),0.,1.);}';
const FRAG = `#version 300 es
precision highp float;uniform sampler2D t;uniform vec4 a;uniform float lod;out vec4 o;${LANCZOS}
void main(){vec2 p=vec2(a.x+gl_FragCoord.x*a.y,gl_FragCoord.y*a.w);vec4 s=vec4(0.);float n=0.;
for(int x=0;x<12;x++){s+=textureLod(t,p+vec2(a.z*(float(x)-5.5)/3.,0.),lod)*W[x];n+=W[x];}o=s/n;}`;

export class LanczosRow {
  private tw = 0; private th = 0;
  private constructor(private gl: WebGL2RenderingContext, private prog: WebGLProgram, private tex: WebGLTexture, private fbo: WebGLFramebuffer, private at: WebGLUniformLocation, private lod: WebGLUniformLocation) {}
  static open(gl: WebGL2RenderingContext): LanczosRow | null {
    if (!gl.getExtension('EXT_color_buffer_half_float') && !gl.getExtension('EXT_color_buffer_float')) return null;
    const p = gl.createProgram()!;
    for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const o = gl.createShader(k)!; gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); gl.deleteShader(o); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return null; }
    return new LanczosRow(gl, p, gl.createTexture()!, gl.createFramebuffer()!, gl.getUniformLocation(p, 'a')!, gl.getUniformLocation(p, 'lod')!);
  }
  /** 原圖已經綁在 0 號貼圖。x0／xw：取原圖橫的哪一段；w：成品幾欄；px：成品一欄在原圖多寬；rows：那一層縮圖有幾列。
   *  做完 0 號換成中間那張，回傳第二趟要的 mid；畫到哪裡、用哪支程式、視窗由呼叫端自己再設 */
  run(x0: number, xw: number, w: number, px: number, rows: number, lod: number): [number, number, number, number] | null {
    const { gl } = this, src = gl.getParameter(gl.TEXTURE_BINDING_2D) as WebGLTexture;
    if (w > this.tw || rows > this.th) {
      this.tw = Math.max(this.tw, w); this.th = Math.max(this.th, rows);
      gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, this.tw, this.th, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindTexture(gl.TEXTURE_2D, src);
      if (!ok) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.tw = this.th = 0; return null; }
    } else gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.useProgram(this.prog); gl.viewport(0, 0, w, rows); gl.uniform4f(this.at, x0, xw / w, px, 1 / rows); gl.uniform1f(this.lod, lod);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    return [1 / this.tw, rows, 1 / this.th, 1];
  }
  close() { const { gl } = this; gl.deleteTexture(this.tex); gl.deleteFramebuffer(this.fbo); gl.deleteProgram(this.prog); this.tw = this.th = 0; }
}
