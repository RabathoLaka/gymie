import SwiftUI
import WebKit
import HealthKit

@main
struct GymieApp: App {
    var body: some Scene {
        WindowGroup {
            if let host = Bundle.main.object(forInfoDictionaryKey: "GymieHost") as? String,
               host != "replace.invalid", host.range(of: "^[a-z0-9.-]+$", options: .regularExpression) != nil,
               let home = URL(string: "https://" + host + "/") {
                GymieBrowser(home: home)
            } else {
                Text("Set the dedicated private Gymie host before building this app.").padding()
            }
        }
    }
}

struct GymieBrowser: UIViewRepresentable {
    let home: URL
    func makeCoordinator() -> Coordinator { Coordinator(home: home) }
    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "gymieHealth")
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.load(URLRequest(url: home))
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) {}
    static func dismantleUIView(_ web: WKWebView, coordinator: Coordinator) {
        web.configuration.userContentController.removeScriptMessageHandler(forName: "gymieHealth", contentWorld: .page)
    }

    @MainActor final class Coordinator: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
        let home: URL
        private lazy var reader = HealthReader()
        private var busy = false
        private let consentKey = "gymie.authorised.health.connection"
        init(home: URL) { self.home = home }
        private func trusted(_ url: URL?) -> Bool {
            guard let url else { return false }
            return url.scheme == "https" && url.host == home.host && (url.port ?? 443) == 443 && url.user == nil && url.password == nil
        }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let url = action.request.url
            if trusted(url), action.targetFrame != nil { decisionHandler(.allow); return }
            if action.targetFrame?.isMainFrame == false, url?.scheme == "https",
               ["www.youtube-nocookie.com","www.youtube.com","open.spotify.com","embed.music.apple.com"].contains(url?.host ?? "") {
                decisionHandler(.allow); return
            }
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, let url, url.scheme == "https" {
                UIApplication.shared.open(url)
            }
        }
        func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                     initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
            guard frame.isMainFrame, trusted(frame.request.url), let controller = webView.window?.rootViewController,
                  controller.presentedViewController == nil else {completionHandler(false); return}
            let alert = UIAlertController(title: "Gymie", message: message, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in completionHandler(false) })
            alert.addAction(UIAlertAction(title: "Continue", style: .default) { _ in completionHandler(true) })
            controller.present(alert, animated: true)
        }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            guard message.frameInfo.isMainFrame, trusted(message.frameInfo.request.url), trusted(message.webView?.url),
                  message.frameInfo.securityOrigin.host == home.host, message.frameInfo.securityOrigin.protocol == "https",
                  let args = message.body as? [String:String], let action = args["action"],
                  let key = args["connection"], UUID(uuidString:key) != nil, !busy else {
                replyHandler(nil, "Open Gymie on the authorised device."); return
            }
            let saved = UserDefaults.standard.string(forKey: consentKey)
            if action == "disconnect" {
                if saved == key { UserDefaults.standard.removeObject(forKey: consentKey) }
                replyHandler(true,nil); return
            }
            guard HKHealthStore.isHealthDataAvailable(), action == "connect" || (action == "read" && saved == key) else {
                replyHandler(nil, "Connect Apple Health on this device first."); return
            }
            busy = true
            Task { @MainActor in
                defer { busy = false }
                do {
                    if action == "connect" {
                        guard let root = message.webView?.window?.rootViewController, root.presentedViewController == nil else {
                            replyHandler(nil,"Return to Gymie to connect."); return
                        }
                        let approved = await withCheckedContinuation { completion in
                            let alert = UIAlertController(title:"Connect Apple Health?", message:"Only use your own Gymie profile. This replaces any previous profile on this device. If account sync is on, readings will sync privately.", preferredStyle:.alert)
                            alert.addAction(UIAlertAction(title:"Cancel",style:.cancel){_ in completion.resume(returning:false)})
                            alert.addAction(UIAlertAction(title:"Connect",style:.default){_ in completion.resume(returning:true)})
                            root.present(alert,animated:true)
                        }
                        guard approved else {replyHandler(nil,"Connection cancelled.");return}
                        try await reader.authorise()
                        UserDefaults.standard.set(key,forKey:consentKey)
                    }
                    let records = await reader.read()
                    guard trusted(message.webView?.url) else {replyHandler(nil,"Session changed.");return}
                    replyHandler(records,nil)
                } catch {replyHandler(nil,"Health data is unavailable. Check Health permissions.")}
            }
        }
    }
}
