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

    @Test func formatBitsMatchLexical() {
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

    @Test func blocksFollowTheEditorState() async throws {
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
        guard case .video(let video) = try #require(blocks.last), blocks.count == 5 else {
            Issue.record("Expected the video last, in five blocks: \(blocks)")
            return
        }
        #expect(video.dataId == "fbFeM3QW8Cc")
    }

    @Test func albumReferencesKeepTheirPlaceAboveEditorialText() async {
        let link = "https://music.apple.com/us/album/example/123"
        let cover = "https://example.com/cover.jpg"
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
                .album(title: Self.albumTitle("Artist", "Title"), cover: URL(string: cover), url: URL(string: link)),
                .paragraph(AttributedString("My pick")),
                .album(title: nil, cover: nil, url: URL(string: "https://music.apple.com/us/album/456")),
            ])
    }

    @Test func albumsShowWhatThePostSavedUntilAppleMusicAnswers() async {
        let saved = "https://music.apple.com/us/album/saved/123"
        let live = "https://music.apple.com/us/album/live/123"
        let cover = "https://example.com/cover.jpg"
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
                .album(title: Self.albumTitle("Artist", "Live"), cover: URL(string: cover), url: URL(string: live)),
                .album(title: nil, cover: nil, url: URL(string: "https://music.apple.com/us/album/456")),
            ])
    }

    @Test func listsAreNumberedFromTheirStartOrBulleted() async {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ListNode>(
                        children: [
                            Mock<ListItemNode>(children: [Mock<TextNode>(format: 1, text: "First")]),
                            Mock<ListItemNode>(children: [Mock<TextNode>(text: " ")]),
                            Mock<ListItemNode>(children: [
                                Mock<TextNode>(text: "Second"), Mock<LinebreakNode>(), Mock<TextNode>(text: "line"),
                            ]),
                        ],
                        listType: .case(.number),
                        start: 3,
                        type: "list"
                    ),
                    Mock<ListNode>(
                        children: [Mock<ListItemNode>(children: [Mock<TextNode>(text: "Done")])],
                        listType: .case(.check),
                        type: "list"
                    ),
                ])
            )
        )

        #expect(
            PostBlock.blocks(in: editorState) == [
                .list(
                    numbered: true,
                    start: 3,
                    items: [
                        AttributedString(lexicalRuns: [.text("First", .bold)]),
                        AttributedString(lexicalRuns: [.text("Second"), .lineBreak, .text("line")]),
                    ]
                ),
                .list(numbered: false, start: 1, items: [AttributedString("Done")]),
            ]
        )
    }

    @Test func emptyTextAndUnsupportedNodesAreSkipped() async {
        let editorState = await PostQuery.Data.Post.EditorState.from(
            Mock<EditorState>(
                root: Mock<ElementNode>(children: [
                    Mock<ElementNode>(children: [Mock<TextNode>(text: "  "), Mock<LinebreakNode>()], type: "paragraph"),
                    Mock<ElementNode>(children: [Mock<TextNode>(text: "Cell")], type: "table"),
                    Mock<ListNode>(children: [Mock<ListItemNode>(children: [Mock<TextNode>(text: " ")])], listType: .case(.bullet)),
                    Mock<HeadingNode>(children: [], tag: .case(.h2)),
                    Mock<ImageNode>(image: Mock<ImageUpload>(crops: [])),
                    nil,
                ])
            )
        )

        #expect(PostBlock.blocks(in: editorState).isEmpty)
    }
}
