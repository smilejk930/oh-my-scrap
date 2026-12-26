import SwiftUI
import UIKit

/// 공유 시트에서 OhMyScrap을 고르면 나오는 화면입니다. 내용을 보관만 하고, 저장은 앱에서 이어서 합니다.
final class ShareViewController: UIViewController {
    private let model = ShareModel()

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(ShareColor.canvas)

        let host = UIHostingController(rootView: ShareView(model: model) { [weak self] in
            self?.extensionContext?.completeRequest(returningItems: nil)
        })
        host.view.backgroundColor = .clear
        host.view.translatesAutoresizingMaskIntoConstraints = false
        addChild(host)
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        host.didMove(toParent: self)

        let items = extensionContext?.inputItems.compactMap { $0 as? NSExtensionItem } ?? []
        Task { await model.receive(items) }
    }
}

@MainActor
final class ShareModel: ObservableObject {
    enum Phase {
        case loading, confirmReplace, saved, unsupported, failed
    }

    @Published private(set) var phase = Phase.loading
    private var content: SharedContentReader.Content?

    func receive(_ items: [NSExtensionItem]) async {
        guard let content = await SharedContentReader.read(items) else {
            phase = .unsupported
            return
        }
        self.content = content
        // 한 건만 보관하므로, 아직 앱에서 열지 않은 공유가 있으면 말없이 덮어쓰지 않고 묻습니다.
        if SharedInbox.hasPending {
            phase = .confirmReplace
        } else {
            save()
        }
    }

    func save() {
        guard let content else { return }
        do {
            try SharedInbox.save(content.item, image: content.image)
            phase = .saved
        } catch {
            NSLog("Failed to keep the shared content: %@", String(describing: error))
            phase = .failed
        }
        discard()
    }

    func discard() {
        if let image = content?.image { try? FileManager.default.removeItem(at: image) }
        content = nil
    }
}

private struct ShareView: View {
    @ObservedObject var model: ShareModel
    let close: () -> Void

    var body: some View {
        VStack(spacing: 24) {
            Spacer()
            message
            Spacer()
            buttons
        }
        .padding(24)
        .frame(maxWidth: 480)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder private var message: some View {
        switch model.phase {
        case .loading:
            ProgressView()
        case .confirmReplace:
            text("share.replaceTitle", "share.replaceMessage")
        case .saved:
            text("share.savedTitle", "share.savedMessage")
        case .unsupported:
            text("share.unsupportedTitle", "share.unsupportedMessage")
        case .failed:
            text("share.failedTitle", "share.failedMessage")
        }
    }

    @ViewBuilder private var buttons: some View {
        switch model.phase {
        case .loading:
            EmptyView()
        case .confirmReplace:
            VStack(spacing: 12) {
                Button("share.replace") { model.save() }
                    .buttonStyle(ShareButtonStyle(filled: true))
                Button("share.keep") {
                    model.discard()
                    close()
                }
                .buttonStyle(ShareButtonStyle(filled: false))
            }
        case .saved, .unsupported, .failed:
            Button("share.done", action: close)
                .buttonStyle(ShareButtonStyle(filled: true))
        }
    }

    private func text(_ title: LocalizedStringKey, _ message: LocalizedStringKey) -> some View {
        VStack(spacing: 8) {
            Text(title).font(.title3.weight(.semibold))
            Text(message).font(.body).foregroundColor(ShareColor.inkMuted)
        }
        .foregroundColor(ShareColor.ink)
        .multilineTextAlignment(.center)
        .accessibilityElement(children: .combine)
    }
}

private struct ShareButtonStyle: ButtonStyle {
    let filled: Bool

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.medium))
            .frame(maxWidth: .infinity, minHeight: 56)
            .foregroundColor(filled ? ShareColor.canvas : ShareColor.ink)
            .background(filled ? ShareColor.primary : ShareColor.tonal)
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .opacity(configuration.isPressed ? 0.8 : 1)
    }
}

/// src/index.css와 같은 색입니다.
private enum ShareColor {
    static let canvas = Color(red: 251 / 255, green: 251 / 255, blue: 251 / 255)
    static let primary = Color(red: 37 / 255, green: 37 / 255, blue: 37 / 255)
    static let tonal = Color(red: 235 / 255, green: 235 / 255, blue: 235 / 255)
    static let ink = Color(red: 11 / 255, green: 40 / 255, blue: 51 / 255)
    static let inkMuted = Color(red: 71 / 255, green: 93 / 255, blue: 101 / 255)
}
