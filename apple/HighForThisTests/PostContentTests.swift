import ApolloTestSupport
import Foundation
import HighForThisAPI
import HighForThisAPITestMocks
import SwiftUI
import Testing

@testable import HighForThis

struct PostContentTests {
    /// An album's title as a block has it: its artist, then its name in italics
    private static func albumTitle(_ artist: String, _ name: String) -> AttributedString {
        var name = AttributedString(name)
        name.inlinePresentationIntent = .emphasized
        return AttributedString("\(artist) – ") + name
    }

    /// One of a list's entries as GraphQL gives them: an item, a list, a text run or a line break, in the entry at
    /// `parent`, or without one, one of the list's own items
    private nonisolated static func entry(
        _ type: String, in parent: Int? = nil, text: String? = nil, format: Int? = nil, listType: GraphQLEnum<ListType>? = nil,
        start: Int? = nil
    ) -> Mock<ListEntry> {
        Mock<ListEntry>(format: format, listType: listType, parentIndex: parent, start: start, text: text, type: type)
    }

    @Test func `Format bits match Lexical`() {
        #expect(LexicalFormat(rawValue: 11) == [.bold, .italic, .underline])
        #expect(LexicalFormat(rawValue: 20) == [.strikethrough, .code])
    }

    @Test func formatsCombine() {
        let text = AttributedString(lexicalRuns: [
            .text("bold italic", [.bold, .italic]),
            .text(" underlined", .underline),
            .lineBreak,
            .text("plain"),
        ])

        #expect(String(text.characters) == "bold italic underlined\nplain")
        let runs = Array(text.runs)
        #expect(runs.count == 3)
        #expect(runs[0].inlinePresentationIntent == [.stronglyEmphasized, .emphasized])
        #expect(runs[1].underlineStyle == Text.LineStyle.single)
        #expect(runs[2].inlinePresentationIntent == nil)
        #expect(runs[2].underlineStyle == nil)
    }

    @Test func `Blocks follow the editor state`() async throws {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<HeadingNode>(children: [Mock<TextNode>(text: "Albums")], tag: .case(.h3)),
                    Mock<ElementNode>(
                        children: [Mock<TextNode>(format: 1, text: "Bold"), Mock<LinebreakNode>(), Mock<TextNode>(text: "next")],
                        type: "paragraph"
                    ),
                    Mock<ImageNode>(
                        image: Mock<ImageUpload>(
                            crops: [
                                Mock<ImageUploadCrop>(fileName: "cover-1200.jpg", height: 600, width: 1200),
                                Mock<ImageUploadCrop>(fileName: "cover-640.jpg", height: 320, width: 640),
                            ],
                            destination: "2023/12"
                        )
                    ),
                    Mock<QuoteNode>(children: [Mock<TextNode>(format: 2, text: "Quoted")], type: "quote"),
                    Mock<VideoNode>(video: Mock<Video>(dataId: "fbFeM3QW8Cc", id: "video")),
                ])
            )
        )

        let blocks = PostBlock.blocks(in: editorState)

        #expect(
            Array(blocks.prefix(4)) == [
                .heading(level: 3, text: AttributedString("Albums")),
                .paragraph(AttributedString(lexicalRuns: [.text("Bold", .bold), .lineBreak, .text("next")])),
                .image(
                    url: URL(string: "https://storage.googleapis.com/wonderboymusic/2023/12/cover-640.jpg")!, aspectRatio: 2, altText: ""),
                .quote(AttributedString(lexicalRuns: [.text("Quoted", .italic)])),
            ]
        )
        #expect(blocks.count == 5)
        let video = if case .video(let video) = blocks.last { video.dataId } else { String?.none }
        #expect(video == "fbFeM3QW8Cc")
    }

    @Test func `Album references keep their place above editorial text`() async {
        let link = "https://music.apple.com/us/album/example/123"
        let cover = "https://example.com/cover.jpg"
        let webP = URL(string: "https://example.com/cover.webp")
        let editor = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<AlbumNode>(
                        album: Mock<AppleMusicAlbum>(artistName: "Artist", cover: cover, name: "Title", url: link), albumId: "123"),
                    Mock<ElementNode>(children: [Mock<TextNode>(text: "My pick")], type: "paragraph"),
                    Mock<AlbumNode>(albumId: "456"),
                ]))
        )
        #expect(
            PostBlock.blocks(in: editor) == [
                .album(title: Self.albumTitle("Artist", "Title"), cover: webP, url: URL(string: link)),
                .paragraph(AttributedString("My pick")),
                .album(title: nil, cover: nil, url: URL(string: "https://music.apple.com/us/album/456")),
            ])
    }

    @Test func `Albums show what the post saved until Apple Music answers`() async {
        let saved = "https://music.apple.com/us/album/saved/123"
        let live = "https://music.apple.com/us/album/live/123"
        let cover = "https://example.com/cover.jpg"
        let webP = URL(string: "https://example.com/cover.webp")
        let editor = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<AlbumNode>(albumId: "123", artistName: "Artist", name: "Saved", url: saved),
                    Mock<AlbumNode>(
                        album: Mock<AppleMusicAlbum>(artistName: "Artist", cover: cover, name: "Live", url: live),
                        albumId: "123", artistName: "Artist", name: "Saved", url: saved),
                    // A title needs both its halves, and a link has to be a web page's
                    Mock<AlbumNode>(albumId: "456", artistName: "Artist", name: "", url: "music://456"),
                ]))
        )
        #expect(
            PostBlock.blocks(in: editor) == [
                .album(title: Self.albumTitle("Artist", "Saved"), cover: nil, url: URL(string: saved)),
                .album(title: Self.albumTitle("Artist", "Live"), cover: webP, url: URL(string: live)),
                .album(title: nil, cover: nil, url: URL(string: "https://music.apple.com/us/album/456")),
            ])
    }

    @Test func `Lists are numbered from their start, or bulleted`() async {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ListNode>(
                        entries: [
                            Self.entry("listitem"),
                            Self.entry("text", in: 0, text: "First", format: 1),
                            Self.entry("listitem"),
                            Self.entry("text", in: 2, text: " "),
                            Self.entry("listitem"),
                            Self.entry("text", in: 4, text: "Second"),
                            Self.entry("linebreak", in: 4),
                            Self.entry("text", in: 4, text: "line"),
                        ],
                        listType: .case(.number),
                        start: 3,
                        type: "list"
                    ),
                    Mock<ListNode>(
                        entries: [Self.entry("listitem"), Self.entry("text", in: 0, text: "Done")],
                        listType: .case(.check),
                        type: "list"
                    ),
                ])
            )
        )

        #expect(
            PostBlock.blocks(in: editorState) == [
                .list(
                    ListBlock(
                        numbered: true,
                        start: 3,
                        items: [
                            .init(text: AttributedString(lexicalRuns: [.text("First", .bold)])),
                            .init(text: AttributedString(lexicalRuns: [.text("Second"), .lineBreak, .text("line")])),
                        ]
                    )),
                .list(ListBlock(numbered: false, start: 1, items: [.init(text: AttributedString("Done"))])),
            ]
        )
    }

    @Test func `Nested lists go under the item they are indented under`() async {
        // Lexical keeps an indented list in an item of its own, after the item it's indented under
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ListNode>(
                        entries: [
                            Self.entry("listitem"),
                            Self.entry("text", in: 0, text: "Vinyl"),
                            Self.entry("listitem"),
                            Self.entry("list", in: 2, listType: .case(.number), start: 2),
                            Self.entry("listitem", in: 3),
                            Self.entry("text", in: 4, text: "Original pressing"),
                            Self.entry("listitem", in: 3),
                            Self.entry("text", in: 6, text: "Reissue"),
                            Self.entry("listitem", in: 3),
                            Self.entry("list", in: 8, listType: .case(.bullet), start: 1),
                            Self.entry("listitem", in: 9),
                            Self.entry("text", in: 10, text: "Colored", format: 2),
                            Self.entry("listitem"),
                            Self.entry("text", in: 12, text: "Tape"),
                        ],
                        listType: .case(.bullet),
                        start: 1,
                        type: "list"
                    )
                ])
            )
        )

        let colored = ListBlock(numbered: false, start: 1, items: [.init(text: AttributedString(lexicalRuns: [.text("Colored", .italic)]))])
        let pressings = ListBlock(
            numbered: true, start: 2,
            items: [.init(text: AttributedString("Original pressing")), .init(text: AttributedString("Reissue"), lists: [colored])])
        #expect(
            PostBlock.blocks(in: editorState) == [
                .list(
                    ListBlock(
                        numbered: false, start: 1,
                        items: [.init(text: AttributedString("Vinyl"), lists: [pressings]), .init(text: AttributedString("Tape"))]))
            ]
        )
    }

    @Test func `Lists show what they have, however they are nested`() async {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ListNode>(
                        entries: [
                            // A list indented with no item above it is in an item without text
                            Self.entry("listitem"),
                            Self.entry("list", in: 0, listType: .case(.bullet), start: 1),
                            Self.entry("listitem", in: 1),
                            Self.entry("text", in: 2, text: "Indented"),
                            // An indented list with nothing in it is left out
                            Self.entry("listitem"),
                            Self.entry("list", in: 4, listType: .case(.bullet), start: 1),
                            Self.entry("listitem", in: 5),
                            Self.entry("text", in: 6, text: " "),
                            // An entry whose parent isn't there, or comes after it, is one of the list's own
                            Self.entry("listitem", in: 99),
                            Self.entry("text", in: 8, text: "Last"),
                            Self.entry("listitem", in: 11),
                            Self.entry("text", in: 10, text: "After"),
                        ],
                        listType: .case(.number),
                        start: 1,
                        type: "list"
                    )
                ])
            )
        )

        let indented = ListBlock(numbered: false, start: 1, items: [.init(text: AttributedString("Indented"))])
        #expect(
            PostBlock.blocks(in: editorState) == [
                .list(
                    ListBlock(
                        numbered: true, start: 1,
                        items: [
                            .init(text: nil, lists: [indented]), .init(text: AttributedString("Last")),
                            .init(text: AttributedString("After")),
                        ]))
            ]
        )
    }

    @Test func `Images without crops show as uploaded when their size is known`() async {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ImageNode>(
                        image: Mock<ImageUpload>(
                            altText: "The stage", destination: "2024/05", fileName: "stage.jpg", height: 300, width: 400)
                    ),
                    // Without its size, it would have no room until it loaded
                    Mock<ImageNode>(image: Mock<ImageUpload>(destination: "2024/05", fileName: "crowd.jpg")),
                ])
            )
        )

        #expect(
            PostBlock.blocks(in: editorState) == [
                .image(
                    url: URL(string: "https://storage.googleapis.com/wonderboymusic/2024/05/stage.jpg")!, aspectRatio: 4.0 / 3.0,
                    altText: "The stage")
            ]
        )
    }

    @Test func `Empty text and unsupported nodes are skipped`() async {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ElementNode>(children: [Mock<TextNode>(text: "  "), Mock<LinebreakNode>()], type: "paragraph"),
                    Mock<ElementNode>(children: [Mock<TextNode>(text: "Cell")], type: "table"),
                    Mock<ListNode>(entries: [Self.entry("listitem"), Self.entry("text", in: 0, text: " ")], listType: .case(.bullet)),
                    Mock<HeadingNode>(children: [], tag: .case(.h2)),
                    Mock<ImageNode>(image: Mock<ImageUpload>(crops: [])),
                    nil,
                ])
            )
        )

        #expect(PostBlock.blocks(in: editorState).isEmpty)
    }
}
