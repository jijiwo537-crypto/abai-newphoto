import Cocoa
import WebKit
let id = UUID()
let app = NSApplication.shared
let config = WKWebViewConfiguration()
config.websiteDataStore = WKWebsiteDataStore(forIdentifier: id)
config.preferences.inactiveSchedulingPolicy = .none
var view: WKWebView?
func finish(_ status: Int32) {
    view = nil
    config.websiteDataStore = .nonPersistent()
    DispatchQueue.main.asyncAfter(deadline: .now()+0.2) {
        WKWebsiteDataStore.remove(forIdentifier: id) { _ in exit(status) }
    }
}
final class Report: NSObject, WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        print(message.body)
        finish(0)
    }
}
config.userContentController.add(Report(), name: "report")
view = WKWebView(frame: CGRect(x:0,y:0,width:390,height:844),configuration:config)
let file = URL(fileURLWithPath: CommandLine.arguments[1])
view!.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
DispatchQueue.main.asyncAfter(deadline:.now()+45) { print("timeout"); finish(2) }
app.run()
