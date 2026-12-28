// 手機測項在電腦上用 WebKit（跟 iPhone 同一個核心）空跑：跟 tests/native-parity/scene/qa-dry.cjs 同一份假的原生接口，只是把 Chrome 換成 WebKit。
// Chrome 抓不到的問題（WebGL 畫布顯示、圖層順序、只有 WebKit 才有的行為）在這裡先抓。用法見 qa-dry.sh。
import AppKit
import WebKit
/* 這次開起來之後才出現的 WebKit 程序各佔多少記憶體（跟 iPhone 用來決定要不要收掉的是同一種算法：phys_footprint） */
func webkitMB(since: UInt64) -> [String: Double] {
  var pids = [pid_t](repeating: 0, count: 4096); let n = Int(proc_listallpids(&pids, Int32(pids.count * MemoryLayout<pid_t>.size))); var out: [String: Double] = [:]
  for p in pids.prefix(max(0, n)) {
    var b = proc_bsdinfo(); guard proc_pidinfo(p, PROC_PIDTBSDINFO, 0, &b, Int32(MemoryLayout<proc_bsdinfo>.size)) > 0, b.pbi_start_tvsec >= since, b.pbi_uid == getuid() else { continue }
    var path = [CChar](repeating: 0, count: 4096); proc_pidpath(p, &path, 4096); let f = String(cString: path); guard f.contains("com.apple.WebKit.") else { continue }
    var r = rusage_info_v4(); let ok = withUnsafeMutablePointer(to: &r) { $0.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { proc_pid_rusage(p, RUSAGE_INFO_V4, $0) } }; guard ok == 0 else { continue }
    out[f.contains("WebContent") ? "web" : f.contains("GPU") ? "gpu" : "net", default: 0] += Double(r.ri_phys_footprint) / 1048576
  }
  return out
}
let launchedAt = UInt64(Date().timeIntervalSince1970) - 1
final class D: NSObject, WKNavigationDelegate, WKScriptMessageHandler, WKScriptMessageHandlerWithReply, WKUIDelegate {
  var w: WKWebView!, win: NSWindow!, shot = 0, busy = false; let dir = ProcessInfo.processInfo.environment["SHOTS"], all = ProcessInfo.processInfo.environment["VERBOSE"] != nil
  override init() {
    super.init(); let a = CommandLine.arguments, c = WKWebViewConfiguration(); c.websiteDataStore = .nonPersistent()
    if #available(macOS 14, *) { c.preferences.inactiveSchedulingPolicy = .none }   // 視窗不在螢幕上：計時器不要被放慢
    let pre = """
    {const H=window.webkit.messageHandlers;window.__say=m=>{H.say.postMessage(String(m))};window.__shot=o=>H.shot.postMessage(o);window.__mem=()=>H.shot.postMessage({mem:1});/* 視窗不在螢幕上時 WebKit 把計時器放慢到一秒一次、停掉畫面回呼 → 兩種都改由外面每 16 毫秒推一下 */
      let id=1e6;const raf=new Map(),tm=new Map();window.requestAnimationFrame=f=>{raf.set(++id,f);return id;};window.cancelAnimationFrame=i=>{raf.delete(i);};
      window.setTimeout=(f,ms=0,...a)=>{tm.set(++id,{at:performance.now()+(+ms||0),f:()=>typeof f==='function'?f(...a):(0,eval)(f)});return id;};window.clearTimeout=i=>{tm.delete(i);};
      window.setInterval=(f,ms=0,...a)=>{const i=++id,go=()=>{tm.set(i,{at:performance.now()+Math.max(4,+ms||0),f:()=>{go();f(...a);}});};go();return i;};window.clearInterval=window.clearTimeout;
      const run=f=>{try{f();}catch(e){__say('js error '+(e&&e.stack||e));}};
      window.__tick=()=>{const n=performance.now();for(const [i,t] of [...tm])if(t.at<=n&&tm.has(i)){tm.delete(i);run(t.f);}const q=[...raf];raf.clear();if(q.length&&window.__slow){const e=performance.now()+window.__slow;while(performance.now()<e);}for(const [,f] of q)run(()=>f(n));};
      for(const [k,v] of [['hidden',false],['visibilityState','visible']])Object.defineProperty(document,k,{configurable:true,get:()=>v});addEventListener('error',e=>__say('js error '+e.message));}
    """
    /* STILL=1：視窗不在螢幕上時 CSS 過場不會前進（預覽會一直停在透明）→ 直接跳到過場的終點，要看畫面的測項用 */
    let still = ProcessInfo.processInfo.environment["STILL"] == nil ? "" : "addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='*{transition:none!important;animation:none!important}';document.head.append(s);});"
    let slow = ProcessInfo.processInfo.environment["SLOW"].flatMap { Int($0) } ?? 0   // 每一格多佔幾毫秒：假裝是比較慢的手機
    /* PROF=1：每量完一支滑桿，印出畫布／GPU 動作裡最花時間的（WebKit 沒有外部的效能分析可以接，直接包一層量） */
    let prof = """
    {const T=new Map(),add=(k,ms)=>{const o=T.get(k)||[0,0,0];o[0]+=ms;o[1]++;o[2]=Math.max(o[2],ms);T.set(k,o);};
      const where=()=>(new Error().stack||'').split('\\n').slice(2,7).map(l=>l.replace(/@.*\\/([^/?]+)(\\?[^:]*)?(:\\d+):\\d+$/,'@$1$3')).join('<');
      const wrap=(P,name,ks)=>{if(!P)return;for(const k of ks||Object.getOwnPropertyNames(P)){const d=Object.getOwnPropertyDescriptor(P,k);if(!d||typeof d.value!=='function'||k==='constructor')continue;const f=d.value;
        P[k]=function(...a){const t=performance.now();try{return f.apply(this,a);}finally{const ms=performance.now()-t;add(name+'.'+k,ms);if(ms>=3)add('  慢:'+name+'.'+k+' '+where(),ms);}};}};
      wrap(self.CanvasRenderingContext2D&&CanvasRenderingContext2D.prototype,'2d',['drawImage','getImageData','putImageData','fillRect','createImageData']);wrap(self.WebGL2RenderingContext&&WebGL2RenderingContext.prototype,'gl2');wrap(self.WebGLRenderingContext&&WebGLRenderingContext.prototype,'gl1');
      /* 佔住超過 25 毫秒的一段：是哪個回呼、誰排的（畫面回呼、計時器、React 排程的訊息） */
      const timed=(kind,f,by)=>function(...a){const t=performance.now();try{return f.apply(this,a);}finally{const ms=performance.now()-t;add(kind,ms);if(ms>=25)__say('長段 '+ms.toFixed(0)+'ms @'+(t/1000).toFixed(2)+' '+kind+' '+(f.name||'')+' ←'+by);}};
      const R=window.requestAnimationFrame;window.requestAnimationFrame=f=>R(timed('畫面回呼',f,where()));
      const S=window.setTimeout;window.setTimeout=(f,ms,...a)=>S(typeof f==='function'?timed('計時器',f,where()):f,ms,...a);
      const M=Object.getOwnPropertyDescriptor(MessagePort.prototype,'onmessage');if(M)Object.defineProperty(MessagePort.prototype,'onmessage',{...M,set(f){M.set.call(this,typeof f==='function'?timed('訊息',f,where()):f);}});
      const L=console.log;console.log=(...a)=>{L.apply(console,a);const m=String(a[0]);if(m.startsWith('PROFCUT')){__say('量 '+m+'\\n'+[...T].sort((x,y)=>y[1][0]-x[1][0]).slice(0,14).map(([k,o])=>'   '+o[0].toFixed(0)+'ms／'+o[1]+' 次／最久 '+o[2].toFixed(0)+'  '+k).join('\\n'));T.clear();}};}
    """
    c.userContentController.add(self, name: "say"); c.userContentController.add(self, name: "bridge")
    c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "shot")
    c.userContentController.addUserScript(WKUserScript(source: "window.__slow=\(slow);\n" + still + pre + "\n" + (ProcessInfo.processInfo.environment["PROF"] != nil ? prof : "") + "\n" + (try! String(contentsOfFile: a[2], encoding: .utf8)), injectionTime: .atDocumentStart, forMainFrameOnly: true))
    w = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: c); w.uiDelegate = self; w.navigationDelegate = self
    win = NSWindow(contentRect: w.frame, styleMask: [.borderless], backing: .buffered, defer: false); win.contentView = w
    Timer.scheduledTimer(withTimeInterval: 0.016, repeats: true) { _ in if !self.busy { self.busy = true; self.w.evaluateJavaScript("window.__tick&&__tick();0") { _, _ in self.busy = false } } }
    w.load(URLRequest(url: URL(string: a[1])!)); DispatchQueue.main.asyncAfter(deadline: .now() + 600) { print("等太久（10 分鐘）"); exit(3) }
  }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.name == "say", let s = m.body as? String else { return }
    if all || s.range(of: "修圖逐一量「|^量 |✅|❌|💥|js error|出錯", options: .regularExpression) != nil { print(String(s.prefix(6000))); fflush(stdout) }
    if s.contains("ABAIQA-SUMMARY") { exit(s.contains("\"ok\":false") || !s.contains("\"ok\":true") ? 1 : 0) }
  }
  func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage, replyHandler r: @escaping (Any?, String?) -> Void) {
    if let o = m.body as? [String: Any], o["mem"] != nil { r(webkitMB(since: launchedAt), nil); return }
    guard let o = m.body as? [String: Any] else { return r(nil, "格式不對") }
    let n = { (k: String) in CGFloat((o[k] as? NSNumber)?.doubleValue ?? 0) }, c = WKSnapshotConfiguration(); c.rect = CGRect(x: n("x"), y: n("y"), width: n("width"), height: n("height")); c.afterScreenUpdates = true
    w.takeSnapshot(with: c) { im, e in
      guard let t = im?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) else { return r(nil, "截圖失敗 \(String(describing: e))") }
      if let d = self.dir { self.shot += 1; try? p.write(to: URL(fileURLWithPath: d).appendingPathComponent(String(format: "%03d-", self.shot) + "\(o["key"] ?? "x").png")) }
      r(p.base64EncodedString(), nil) }
  }
  func webView(_ v: WKWebView, runJavaScriptAlertPanelWithMessage s: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping () -> Void) { h() }
  func webView(_ v: WKWebView, runJavaScriptConfirmPanelWithMessage s: String, initiatedByFrame f: WKFrameInfo, completionHandler h: @escaping (Bool) -> Void) { h(true) }
  func webViewWebContentProcessDidTerminate(_ v: WKWebView) { print("💥 網頁程序被關掉"); exit(4) }
  func webView(_ v: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) { print("打不開：\(e)"); exit(4) }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited); let d = D(); app.run()
