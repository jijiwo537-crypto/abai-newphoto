import UIKit
import Capacitor

/// Owns the app window through UIKit's scene lifecycle.
/// The storyboard in UISceneManifest instantiates MainViewController (Capacitor).
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    /// App 完全關著時被檔案或連結叫起來：iOS 只從這裡交網址，不會再呼叫下面兩個。
    /// 這時網頁還沒載入，交給 Capacitor 記著，網頁準備好後用 getLaunchUrl 來拿。
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if !connectionOptions.urlContexts.isEmpty { self.scene(scene, openURLContexts: connectionOptions.urlContexts) }
        for activity in connectionOptions.userActivities { self.scene(scene, continue: activity) }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            _ = ApplicationDelegateProxy.shared.application(
                UIApplication.shared,
                open: context.url,
                options: [:]
            )
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(
            UIApplication.shared,
            continue: userActivity,
            restorationHandler: { _ in }
        )
    }
}
