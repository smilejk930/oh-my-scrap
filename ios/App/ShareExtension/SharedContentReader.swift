import ImageIO
import UIKit
import UniformTypeIdentifiers

/// 다른 앱이 공유 시트로 보낸 내용에서 링크·글·이미지를 읽습니다.
enum SharedContentReader {
    struct Content {
        var item: SharedInbox.Item
        /// 다 쓴 뒤 지워야 하는 임시 파일
        var image: URL?
    }

    /// 저장할 수 있는 링크나 이미지가 없으면 nil입니다.
    static func read(_ items: [NSExtensionItem]) async -> Content? {
        let providers = items.flatMap { $0.attachments ?? [] }
        var texts: [String] = []

        // 글자 수 제한에 링크가 잘리지 않도록 링크를 맨 앞에 둡니다.
        for provider in providers {
            if let url = await loadWebURL(provider) { texts.append(url.absoluteString) }
        }
        texts += items.compactMap { $0.attributedContentText?.string }
        for provider in providers {
            if let text = await loadText(provider) { texts.append(text) }
        }

        var seen = Set<String>()
        let text = texts
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty && seen.insert($0).inserted }
            .joined(separator: "\n")
        let title = items.compactMap { $0.attributedTitle?.string }.first ?? ""

        var item = SharedInbox.Item()
        item.title = String(title.trimmingCharacters(in: .whitespacesAndNewlines).prefix(SharedInbox.maxTitleLength))
        item.text = String(text.prefix(SharedInbox.maxTextLength))

        var image: URL?
        for provider in providers where image == nil {
            image = await loadImage(provider)
        }
        if let image, let type = imageType(of: image) {
            item.imageFile = "image.\(type.preferredFilenameExtension ?? "img")"
            item.imageType = type.preferredMIMEType ?? "image/png"
            item.imageName = providers.compactMap(\.suggestedName).first ?? "shared-screenshot"
        }

        guard image != nil || containsWebLink(item.title + "\n" + item.text) else { return nil }
        return Content(item: item, image: image)
    }

    private static func isWebURL(_ url: URL) -> Bool {
        ["http", "https"].contains(url.scheme?.lowercased() ?? "")
    }

    private static func containsWebLink(_ text: String) -> Bool {
        guard let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue) else {
            return false
        }
        let range = NSRange(text.startIndex..., in: text)
        return detector.matches(in: text, range: range).contains { $0.url.map(isWebURL) ?? false }
    }

    private static func loadWebURL(_ provider: NSItemProvider) async -> URL? {
        guard provider.canLoadObject(ofClass: URL.self) else { return nil }
        return await withCheckedContinuation { continuation in
            _ = provider.loadObject(ofClass: URL.self) { url, _ in
                // 다른 앱의 file:// 주소는 링크로 다루지 않습니다.
                continuation.resume(returning: url.flatMap { isWebURL($0) ? $0 : nil })
            }
        }
    }

    private static func loadText(_ provider: NSItemProvider) async -> String? {
        guard provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
              provider.canLoadObject(ofClass: String.self) else { return nil }
        return await withCheckedContinuation { continuation in
            _ = provider.loadObject(ofClass: String.self) { text, _ in
                continuation.resume(returning: text)
            }
        }
    }

    // MARK: - 이미지

    private static func loadImage(_ provider: NSItemProvider) async -> URL? {
        guard provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) else { return nil }
        if let file = await loadImageFile(provider) { return file }
        return await loadImageObject(provider)
    }

    private static func loadImageFile(_ provider: NSItemProvider) async -> URL? {
        await withCheckedContinuation { continuation in
            _ = provider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, _ in
                // 받은 파일은 이 블록이 끝나면 지워지므로 바로 복사합니다.
                continuation.resume(returning: url.flatMap(copyImage))
            }
        }
    }

    /// 스크린샷 편집 화면처럼 파일이 아닌 UIImage로 넘기는 앱이 있습니다.
    private static func loadImageObject(_ provider: NSItemProvider) async -> URL? {
        await withCheckedContinuation { continuation in
            provider.loadItem(forTypeIdentifier: UTType.image.identifier, options: nil) { value, _ in
                guard let data = (value as? UIImage)?.pngData(), data.count <= SharedInbox.maxImageBytes else {
                    continuation.resume(returning: nil)
                    return
                }
                let target = temporaryFile()
                do {
                    try data.write(to: target)
                    continuation.resume(returning: target)
                } catch {
                    continuation.resume(returning: nil)
                }
            }
        }
    }

    private static func copyImage(_ source: URL) -> URL? {
        guard let size = try? source.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              size > 0, size <= SharedInbox.maxImageBytes,
              imageType(of: source) != nil else { return nil }
        let target = temporaryFile()
        do {
            try FileManager.default.copyItem(at: source, to: target)
            return target
        } catch {
            return nil
        }
    }

    /// 보낸 앱이 알려 준 형식 대신 파일 내용으로 확인합니다. SVG처럼 사진이 아닌 형식은 nil입니다.
    private static func imageType(of file: URL) -> UTType? {
        guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
              let identifier = CGImageSourceGetType(source),
              let type = UTType(identifier as String),
              type.conforms(to: .image), !type.conforms(to: .svg) else { return nil }
        return type
    }

    private static func temporaryFile() -> URL {
        FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    }
}
