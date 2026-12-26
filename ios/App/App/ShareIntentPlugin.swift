import Capacitor
import UIKit

/// 공유 확장이 보관한 공유를 src/native/shareIntent.js에 전달합니다. 이름과 응답 형식은 Android ShareIntentPlugin과 같습니다.
@objc(ShareIntentPlugin)
final class ShareIntentPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "ShareIntentPlugin"
    let jsName = "ShareIntent"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "consumePending", returnType: CAPPluginReturnPromise)
    ]

    override func load() {
        // 확장은 앱을 직접 열 수 없으므로, 사용자가 앱으로 돌아올 때마다 확인합니다.
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(notifyIfPending),
            name: UIApplication.didBecomeActiveNotification,
            object: nil
        )
    }

    @objc private func notifyIfPending() {
        if SharedInbox.hasPending { notifyListeners("shareReceived", data: [:]) }
    }

    @objc func consumePending(_ call: CAPPluginCall) {
        do {
            guard let (item, image) = try SharedInbox.take() else {
                call.resolve(["received": false])
                return
            }
            var result: [String: Any] = ["received": true, "title": item.title, "text": item.text]
            if let image {
                result["image"] = [
                    "path": image.path,
                    "name": item.imageName ?? "",
                    "mimeType": item.imageType ?? ""
                ]
            }
            call.resolve(result)
        } catch {
            call.reject("Failed to read shared content", nil, error)
        }
    }
}
