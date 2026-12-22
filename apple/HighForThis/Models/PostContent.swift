import Foundation
import HighForThisAPI
import SwiftUI

/// Lexical's text format bitmask, from `TEXT_TYPE_TO_FORMAT` in the lexical package.
nonisolated struct LexicalFormat: OptionSet {
    let rawValue: Int

    static let bold = LexicalFormat(rawValue: 1 << 0)
    static let italic = LexicalFormat(rawValue: 1 << 1)
    static let strikethrough = LexicalFormat(rawValue: 1 << 2)
    static let underline = LexicalFormat(rawValue: 1 << 3)
    static let code = LexicalFormat(rawValue: 1 << 4)
}

nonisolated enum LexicalRun: Equatable {
    case text(String, LexicalFormat = [])
    case lineBreak
}

nonisolated extension AttributedString {
    init(lexicalRuns runs: [LexicalRun]) {
        self.init()
        for run in runs {
            switch run {
            case .lineBreak:
                append(AttributedString("\n"))
            case .text(let text, let format):
                var piece = AttributedString(text)
                var intent: InlinePresentationIntent = []
                if format.contains(.bold) { intent.insert(.stronglyEmphasized) }
                if format.contains(.italic) { intent.insert(.emphasized) }
                if format.contains(.strikethrough) { intent.insert(.strikethrough) }
                if format.contains(.code) { intent.insert(.code) }
                if !intent.isEmpty { piece.inlinePresentationIntent = intent }
                if format.contains(.underline) { piece.underlineStyle = .single }
                append(piece)
            }
        }
    }
}

/// A post's content as the app shows it, flattened from the Lexical editor state the CMS saves. Like the website,
/// it skips text blocks with nothing in them and nodes it doesn't show.
nonisolated enum PostBlock: Equatable {
    case heading(level: Int, text: AttributedString)
    case paragraph(AttributedString)
    case quote(AttributedString)
    case code(AttributedString)
    /// A list, with the lists indented under its items
    case list(ListBlock)
    /// An Apple Music album. Its title is nil when neither Apple Music nor the post says which album it is.
    case album(title: AttributedString?, cover: URL?, url: URL?)
    case image(url: URL, aspectRatio: Double, altText: String)
    case video(Video_video)

    private typealias Node = PostQuery.Data.Post.EditorState.Root.Child

    static func blocks(in editorState: PostQuery.Data.Post.EditorState?) -> [PostBlock] {
        (editorState?.root?.children ?? []).compactMap { child in
            child.flatMap(block)
        }
    }

    private static func block(_ node: Node) -> PostBlock? {
        if let reference = node.asAlbumNode, let id = reference.albumId, !id.isEmpty {
            // What Apple Music has for the album now, or else what the post saved when the album was picked
            let album = reference.album
            let title = albumTitle(artist: album?.artistName ?? reference.artistName, name: album?.name ?? reference.name)
            let fallback = URL(string: "https://music.apple.com/us/album")?.appending(component: id, directoryHint: .notDirectory)
            let url = [album?.url, reference.url].lazy.compactMap { $0.flatMap(URL.webURL) }.first ?? fallback
            return .album(title: title, cover: album.flatMap { URL.appleMusicPicture($0.cover) }, url: url)
        }
        // Images and videos are element nodes too, without text, so they come first.
        if let image = node.asImageNode?.image {
            let altText = image.altText ?? ""
            if let crop = image.crops.filter({ $0.height > 0 }).best(forWidth: 640),
                let url = AppConfiguration.uploadURL(destination: image.destination, fileName: crop.fileName)
            {
                return .image(url: url, aspectRatio: Double(crop.width) / Double(crop.height), altText: altText)
            }
            // Without crops, the picture as it was uploaded, as the website shows it, if it's known how big it is: the
            // image holds its place by its shape while it loads.
            guard let width = image.width, let height = image.height, width > 0, height > 0,
                let url = AppConfiguration.uploadURL(destination: image.destination, fileName: image.fileName)
            else { return nil }
            return .image(url: url, aspectRatio: Double(width) / Double(height), altText: altText)
        }
        if let video = node.asVideoNode?.video {
            return .video(video.fragments.video_video)
        }
        // Lists are element nodes too. A checklist is bulleted, as the website shows one.
        if let list = node.asListNode {
            return ListBlock(numbered: list.listType?.value == .number, start: list.start ?? 1, entries: list.entries)
                .map(PostBlock.list)
        }
        guard let element = node.asElementNodeType, let text = text((element.children ?? []).compactMap { $0?.run }) else {
            return nil
        }
        if let heading = node.asHeadingNode {
            return .heading(level: heading.tag?.value?.level ?? 3, text: text)
        }
        // Lexical's names for the nodes, from which the API types them.
        return switch element.type {
        case "paragraph": .paragraph(text)
        case "quote": .quote(text)
        case "code": .code(text)
        default: nil
        }
    }

    /// An album's title as the website writes it, the album's name in italics, or nil without both its artist and
    /// its name.
    private static func albumTitle(artist: String?, name: String?) -> AttributedString? {
        guard let artist, let name, !artist.isEmpty, !name.isEmpty else { return nil }
        return AttributedString(lexicalRuns: [.text("\(artist) – "), .text(name, .italic)])
    }

    /// The text and line breaks in a block or a list item, or nil when it has no text.
    fileprivate static func text(_ runs: [LexicalRun]) -> AttributedString? {
        let hasText = runs.contains { run in
            if case .text(let text, _) = run { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } else { false }
        }
        return hasText ? AttributedString(lexicalRuns: runs) : nil
    }
}

nonisolated extension HeadingTag {
    var level: Int {
        switch self {
        case .h1: 1
        case .h2: 2
        case .h3: 3
        case .h4: 4
        case .h5: 5
        case .h6: 6
        }
    }
}

nonisolated extension PostQuery.Data.Post.EditorState.Root.Child.AsElementNodeType.Child {
    /// The text or the line break this is, or nil for another kind of node.
    var run: LexicalRun? {
        if asLinebreakNode != nil { return .lineBreak }
        return asTextNode.map { .text($0.text ?? "", LexicalFormat(rawValue: $0.format ?? 0)) }
    }
}

/// A list as a post shows it, numbered from `start` or bulleted, with the lists indented under its items.
nonisolated struct ListBlock: Equatable {
    /// One of a list's items: its text, and the lists indented under it.
    nonisolated struct Item: Equatable {
        /// The item's text, or nil for an item that only holds lists
        var text: AttributedString?
        var lists: [ListBlock] = []
    }

    var numbered: Bool
    var start: Int
    var items: [Item]

    init(numbered: Bool, start: Int, items: [Item]) {
        self.numbered = numbered
        self.start = start
        self.items = items
    }

    typealias Entry = PostQuery.Data.Post.EditorState.Root.Child.AsListNode.Entry

    /// The list in `entries`, or nil when no item has anything in it. A query's selections have a fixed depth, so a
    /// list comes as its entries: every item, nested list, text run and line break in it, in reading order, each
    /// with the index of the entry it's in, or none when it's one of the list's own items.
    init?(numbered: Bool, start: Int, entries: [Entry]) {
        // Each entry's own entries. One that claims to be in a later entry, or one that isn't there, is taken as the
        // list's own, so the entries are always a tree.
        var contents = Array(repeating: [Int](), count: entries.count)
        var items: [Int] = []
        for (index, entry) in entries.enumerated() {
            if let parent = entry.parentIndex, (0..<index).contains(parent) {
                contents[parent].append(index)
            } else {
                items.append(index)
            }
        }
        guard let list = Tree(entries: entries, contents: contents).list(numbered: numbered, start: start, items: items) else {
            return nil
        }
        self = list
    }

    /// A list's entries, with the indices of the entries in each one
    private nonisolated struct Tree {
        let entries: [Entry]
        let contents: [[Int]]

        /// The list whose items are the entries at `items`, as the website draws it: an item with nothing in it is left
        /// out, and an item that holds only lists is the one Lexical makes for a list indented under the item before
        /// it, so its lists go under that item.
        func list(numbered: Bool, start: Int, items: [Int]) -> ListBlock? {
            var listItems: [Item] = []
            for index in items where entries[index].type == "listitem" {
                let parts = contents[index]
                var runs: [LexicalRun] = []
                var lists: [ListBlock] = []
                for part in parts {
                    let entry = entries[part]
                    switch entry.type {
                    case "list":
                        let numbered = entry.listType?.value == .number
                        if let nested = list(numbered: numbered, start: entry.start ?? 1, items: contents[part]) {
                            lists.append(nested)
                        }
                    case "linebreak":
                        runs.append(.lineBreak)
                    case "text", "tab":
                        runs.append(.text(entry.text ?? "", LexicalFormat(rawValue: entry.format ?? 0)))
                    default:
                        break
                    }
                }
                if !parts.isEmpty, parts.allSatisfy({ entries[$0].type == "list" }), !listItems.isEmpty {
                    listItems[listItems.count - 1].lists += lists
                    continue
                }
                let text = PostBlock.text(runs)
                if text != nil || !lists.isEmpty {
                    listItems.append(Item(text: text, lists: lists))
                }
            }
            return listItems.isEmpty ? nil : ListBlock(numbered: numbered, start: start, items: listItems)
        }
    }
}
