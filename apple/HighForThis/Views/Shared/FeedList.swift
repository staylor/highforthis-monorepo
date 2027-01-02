import SwiftUI

struct FeedList<Filter: Hashable, Item: FeedItem, Rows: View>: View {
    let feed: CursorFeed<Filter, Item>
    let filter: Filter
    let emptyTitle: LocalizedStringResource
    let systemImage: String
    @ViewBuilder let rows: ([Item]) -> Rows

    private var isCurrentFilter: Bool { feed.filter == filter }

    var body: some View {
        PageList {
            rows(isCurrentFilter ? feed.items : [])
            if isCurrentFilter, feed.hasLoaded, feed.hasNextPage {
                Button {
                    Task { await feed.loadMore() }
                } label: {
                    HStack {
                        Spacer()
                        if feed.isLoading { ProgressView() } else { Text(.loadMore) }
                        Spacer()
                    }
                    .frame(minHeight: 44)
                    #if os(macOS)
                    .foregroundStyle(.accentText)
                    #else
                    .foregroundStyle(.tint)
                    #endif
                }
                .listRowSeparatorHidden()
                .spacedListRow()
                #if os(macOS)
                .buttonStyle(PillButtonStyle())
                .frame(maxWidth: 240)
                .frame(maxWidth: .infinity)
                .padding(.top, 12)
                #endif
                .disabled(feed.isLoading || feed.error != nil)
                .accessibilityIdentifier("load-more")
            }
        }
        .id(filter)
        .feedStates(feed, filter: filter, emptyTitle: emptyTitle, systemImage: systemImage)
    }
}

extension View {
    /// Loads a feed, and shows over this view, which has its items, that it's loading, that it's empty, or that it failed.
    /// A feed that's `shared` goes on loading when this screen goes, since the one that a link opens over it needs it too.
    func feedStates<Filter: Hashable, Item: FeedItem>(
        _ feed: CursorFeed<Filter, Item>, filter: Filter, emptyTitle: LocalizedStringResource, systemImage: String, shared: Bool = false
    ) -> some View {
        modifier(FeedStates(feed: feed, filter: filter, emptyTitle: emptyTitle, systemImage: systemImage, shared: shared))
    }
}

private struct FeedStates<Filter: Hashable, Item: FeedItem>: ViewModifier {
    let feed: CursorFeed<Filter, Item>
    let filter: Filter
    let emptyTitle: LocalizedStringResource
    let systemImage: String
    let shared: Bool
    @Environment(Freshness.self) private var freshness: Freshness?

    private var isCurrentFilter: Bool { feed.filter == filter }

    func body(content: Content) -> some View {
        content.overlay {
            if !isCurrentFilter {
                ProgressView(.loading).allowsHitTesting(false)
            } else if feed.items.isEmpty {
                if let error = feed.error {
                    LoadFailedView(error: error, isLoading: feed.isLoading) { await feed.retry() }
                } else if !feed.hasLoaded || feed.isLoading {
                    ProgressView(.loading).allowsHitTesting(false)
                } else {
                    ContentUnavailableView(emptyTitle, systemImage: systemImage).allowsHitTesting(false)
                }
            }
        }
        .retryBar(isCurrentFilter && !feed.items.isEmpty ? feed.error : nil, isLoading: feed.isLoading) { await feed.retry() }
        .task(id: filter) {
            if shared {
                // A shared feed can outlive both views and miss the change while neither is on screen.
                let generation = freshness?.generation
                await Task { await feed.load(filter, generation: generation) }.value
            } else {
                await feed.load(filter)
            }
        }
        .refreshable(isLoading: feed.isLoading) { await feed.load(filter, refresh: true) }
        // Back after a while away, what it lists may be out of date
        .onChange(of: freshness?.generation) { _, generation in
            guard feed.filter == filter, let generation else { return }
            Task { await feed.load(filter, generation: generation) }
        }
    }
}
