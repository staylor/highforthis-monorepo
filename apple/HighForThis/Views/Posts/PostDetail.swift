import HighForThisAPI
import SwiftUI

struct PostDetail: View {
    let slug: String
    let title: String
    @State private var loadedTitle: String?

    var body: some View {
        QueryView(PostQuery(slug: slug)) { data in
            if let post = data.post {
                PostReader(post: post)
                    .onChange(of: post.title, initial: true) { loadedTitle = $1 }
            } else {
                NotFoundView()
            }
        }
        .detailTitle(loadedTitle ?? title)
    }
}

private struct PostReader: View {
    let post: PostQuery.Data.Post
    @State private var blocks: [PostBlock] = []

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 20) {
                DetailHeader(eyebrow: post.date.map { Text(Date(apiTimestamp: $0), format: .postedDay) }, title: post.title)
                ForEach(blocks.enumerated(), id: \.offset) { index, block in
                    PostBlockView(block: block)
                        .focusableForReading()
                        .accessibilityIdentifier("post-block-\(index)")
                        .padding(.top, block.spacingAbove)
                }
            }
            #if os(macOS)
            .lineSpacing(4)
            .macPage(width: 680)
            #else
            .frame(maxWidth: .readable(680), alignment: .leading)
            .padding()
            .frame(maxWidth: .infinity)
            #endif
        }
        .task(id: post.editorState) { blocks = PostBlock.blocks(in: post.editorState) }
    }
}

private struct PostBlockView: View {
    let block: PostBlock

    var body: some View {
        switch block {
        case .heading(let level, let text):
            if level == 3 {
                // Album titles, as posts wrote them before album blocks
                RuledTitle(title: Text(text))
                    .selectableText()
            } else {
                Text(text)
                    .font(level == 1 ? .app(.title).bold() : level == 2 ? .app(.title2).bold() : .app(.title3).weight(.black))
                    .fixedSize(horizontal: false, vertical: true)
                    .selectableText()
                    .accessibilityAddTraits(.isHeader)
            }
        case .album(let title, let cover, let url):
            VStack(alignment: .leading, spacing: 10) {
                RuledTitle(title: title.map { Text($0) } ?? Text(.albumOnAppleMusic))
                if let cover {
                    RemoteImage(url: cover)
                        .frame(maxWidth: 640)
                        .clipShape(.rect(cornerRadius: 8))
                        .accessibilityHidden(true)
                }
                if let url {
                    WebsiteButton(title: .listenOnAppleMusic, destination: url)
                }
            }
        case .paragraph(let text):
            Text(text)
                .fixedSize(horizontal: false, vertical: true)
                .selectableText()
        case .quote(let text):
            Text(text)
                .italic()
                .fixedSize(horizontal: false, vertical: true)
                .selectableText()
                .padding(.leading, 16)
                .overlay(alignment: .leading) {
                    Rectangle().fill(.tint).frame(width: 3)
                }
        case .code(let text):
            #if os(tvOS)
            // The remote can't scroll sideways through text that doesn't take focus, so long lines wrap.
            Text(text)
                .font(.app(.body).monospaced())
                .padding()
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(.quaternary, in: .rect(cornerRadius: 8))
            #else
            ScrollView(.horizontal) {
                Text(text)
                    .font(.app(.body).monospaced())
                    .selectableText()
                    .padding()
            }
            .background(.quaternary, in: .rect(cornerRadius: 8))
            #endif
        case .list(let list):
            ListBlockView(list: list)
        case .image(let url, let aspectRatio, let altText):
            RemoteImage(url: url, aspectRatio: aspectRatio)
                .clipShape(.rect(cornerRadius: 8))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(altText)
                .accessibilityHidden(altText.isEmpty)
                .accessibilityAddTraits(.isImage)
        case .video(let video):
            VideoLink(video: video, isCard: true)
        }
    }
}

/// A list's items beside their markers, which have a column of their own, numbers lined up on the right, so the items
/// line up too. A list indented under an item is drawn the same way, under the item's text.
private struct ListBlockView: View {
    let list: ListBlock

    var body: some View {
        Grid(alignment: .leadingFirstTextBaseline, horizontalSpacing: 8, verticalSpacing: 8) {
            ForEach(list.items.enumerated(), id: \.offset) { index, item in
                let marker = list.numbered ? "\(list.start + index)." : "•"
                GridRow {
                    Text(verbatim: marker)
                        .monospacedDigit()
                        .gridColumnAlignment(.trailing)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 8) {
                        if let text = item.text {
                            Text(text)
                                .fixedSize(horizontal: false, vertical: true)
                                .selectableText()
                                // VoiceOver reads an item's number with it, though not a bullet
                                .accessibilityLabel(
                                    Text(verbatim: list.numbered ? "\(marker) \(String(text.characters))" : String(text.characters)))
                        }
                        ForEach(item.lists.enumerated(), id: \.offset) { _, nested in
                            ListBlockView(list: nested)
                        }
                    }
                }
            }
        }
        .padding(.leading, 8)
    }
}

extension PostBlock {
    /// Room above a heading, beyond the blocks' spacing, outside the tvOS focus highlight. After a paragraph, the website
    /// leaves 48 points above an album title: the paragraph's margin and the title's own.
    fileprivate var spacingAbove: CGFloat {
        if case .album = self { return 28 }
        guard case .heading(let level, _) = self else { return 0 }
        return level == 3 ? 28 : 8
    }
}

/// A title as the website draws an h3: bold, over a dashed rule as wide as the title and its padding.
private struct RuledTitle: View {
    let title: Text

    var body: some View {
        title
            .font(.app(.title2).bold())
            .fixedSize(horizontal: false, vertical: true)
            .padding(EdgeInsets(top: 4, leading: 2, bottom: 6, trailing: 24))
            .overlay(alignment: .bottom) {
                DashedRule()
                    .stroke(.tint, style: StrokeStyle(lineWidth: 2, dash: [6, 5]))
                    .frame(height: 2)
                    .accessibilityHidden(true)
            }
            .accessibilityAddTraits(.isHeader)
    }
}

private nonisolated struct DashedRule: Shape {
    func path(in rect: CGRect) -> Path {
        Path { path in
            path.move(to: CGPoint(x: rect.minX, y: rect.midY))
            path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
        }
    }
}
