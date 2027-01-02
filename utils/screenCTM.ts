/** SVG 裡的東西在畫面上的位置。WebKit 的 getScreenCTM 不算外層的 CSS 縮放（預覽不是剛好 1 倍時就偏掉、大一圈），
 *  拿整個 SVG 實際的外框校正回來；本來就對的時候什麼都不變 */
export const screenCTM=(node:SVGGraphicsElement):DOMMatrix|null=>{
  const m=node.getScreenCTM?.(),svg=node instanceof SVGSVGElement?node:node.ownerSVGElement,q=svg?.getScreenCTM();if(!m||!svg||!q)return m??null;
  const box=svg.viewBox.baseVal,w=box?.width||svg.width.baseVal.value,h=box?.height||svg.height.baseVal.value,r=svg.getBoundingClientRect(),x0=box?.width?box.x:0,y0=box?.height?box.y:0;
  const pts=[[x0,y0],[x0+w,y0],[x0,y0+h],[x0+w,y0+h]].map(([x,y])=>[q.a*x+q.c*y+q.e,q.b*x+q.d*y+q.f]),l=Math.min(...pts.map(p=>p[0])),t=Math.min(...pts.map(p=>p[1])),wide=Math.max(...pts.map(p=>p[0]))-l;
  if(!(wide>0)||!(r.width>0))return m;const f=r.width/wide;
  return new DOMMatrix([f,0,0,f,r.left-f*l,r.top-f*t]).multiply(m);
};
