import SwiftUI

struct FeedList<Filter: Hashable, Item: FeedItem, Rows: View>: View {
    let feed: CursorFeed<Filter, Item>
    let filter: Filter
    let emptyTitle: LocalizedStringResource
    let systemImage: String
    @ViewBuilder let rows: ([Item]) -> Rows
    @Environment(Freshness.self) private var freshness: Freshness?

    private var isCurrentFilter: Bool { feed.filter == filter }

    var body: some View {
        List {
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
                    .foregroundStyle(.tint)
                }
                .listRowSeparatorHidden()
                .spacedListRow()
                .disabled(feed.isLoading || feed.error != nil)
                .accessibilityIdentifier("load-more")
            }
        }
        .listStyle(.plain)
        .id(filter)
        .overlay {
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
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if isCurrentFilter, !feed.items.isEmpty, let error = feed.error {
                RetryBanner(error: error, isLoading: feed.isLoading) { await feed.retry() }
            }
        }
        .task(id: filter) { await feed.load(filter) }
        .refreshable(isLoading: feed.isLoading) { await feed.load(filter, refresh: true) }
        // Back after a while away, what it lists may be out of date
        .onChange(of: freshness?.generation) {
            guard feed.filter == filter else { return }
            Task { await feed.load(filter, refresh: true) }
        }
    }
}
