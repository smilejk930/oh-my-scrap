import Foundation

/// 공유 확장이 받은 내용을 앱에 넘기는 보관함입니다. 앱과 확장이 함께 쓰는 App Group 폴더에 한 건만 둡니다.
enum SharedInbox {
    static let appGroup = "group.app.ohmyscrap"
    // Android ShareIntentPlugin, public/sw.js의 MAX_SHARED_IMAGE_BYTES와 같은 값입니다.
    static let maxImageBytes = 15 * 1024 * 1024
    static let maxTitleLength = 500
    static let maxTextLength = 4000

    struct Item: Codable {
        var title = ""
        var text = ""
        /// 같은 폴더에 있는 이미지 파일 이름
        var imageFile: String?
        var imageName: String?
        var imageType: String?
    }

    enum InboxError: Error {
        case containerUnavailable
    }

    private static let itemFile = "item.json"

    private static func pendingFolder() -> URL? {
        FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent("PendingShare", isDirectory: true)
    }

    static var hasPending: Bool {
        guard let folder = pendingFolder() else { return false }
        return FileManager.default.fileExists(atPath: folder.appendingPathComponent(itemFile).path)
    }

    /// 앱이 쓰다 만 내용을 읽지 않도록, 옆 폴더에 다 쓴 다음 이름을 바꿉니다. 이전에 보관한 공유는 대신합니다.
    static func save(_ item: Item, image: URL?) throws {
        guard let pending = pendingFolder() else { throw InboxError.containerUnavailable }
        let files = FileManager.default
        let draft = pending.deletingLastPathComponent()
            .appendingPathComponent("ShareDraft-\(UUID().uuidString)", isDirectory: true)
        try files.createDirectory(at: draft, withIntermediateDirectories: true)
        do {
            if let image, let name = item.imageFile {
                try files.copyItem(at: image, to: draft.appendingPathComponent(name))
            }
            try JSONEncoder().encode(item).write(to: draft.appendingPathComponent(itemFile))
            if files.fileExists(atPath: pending.path) { try files.removeItem(at: pending) }
            try files.moveItem(at: draft, to: pending)
        } catch {
            try? files.removeItem(at: draft)
            throw error
        }
    }

    /// 보관한 공유를 꺼냅니다. 앱 전용 폴더로 옮긴 뒤 읽으므로 같은 공유를 두 번 처리하지 않습니다.
    static func take() throws -> (item: Item, image: URL?)? {
        guard hasPending, let pending = pendingFolder() else { return nil }
        let files = FileManager.default
        let folder = files.temporaryDirectory.appendingPathComponent("shared-item", isDirectory: true)
        if files.fileExists(atPath: folder.path) { try files.removeItem(at: folder) }
        try files.moveItem(at: pending, to: folder)

        let data = try Data(contentsOf: folder.appendingPathComponent(itemFile))
        let item = try JSONDecoder().decode(Item.self, from: data)
        return (item, item.imageFile.map { folder.appendingPathComponent($0) })
    }
}
