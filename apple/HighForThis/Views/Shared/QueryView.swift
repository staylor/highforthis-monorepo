import ApolloAPI
import SwiftUI

struct QueryView<Query: GraphQLQuery, Content: View>: View where Query.ResponseFormat == SingleResponseFormat {
    private let query: Query
    private let content: (Query.Data) -> Content
    @State private var state = QueryState<Query>()
    @Environment(Freshness.self) private var freshness: Freshness?

    init(_ query: Query, @ViewBuilder content: @escaping (Query.Data) -> Content) {
        self.query = query
        self.content = content
    }

    var body: some View {
        Group {
            if state.query == query, let data = state.data {
                content(data)
                    .retryBar(state.error, isLoading: state.isLoading) { await state.load(query, refresh: true) }
            } else if state.query == query, let error = state.error {
                LoadFailedView(error: error, isLoading: state.isLoading) {
                    await state.load(query, refresh: true)
                }
            } else {
                ProgressView(.loading)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .task(id: query) { await state.load(query) }
        .refreshable(isLoading: state.isLoading) { await state.load(query, refresh: true) }
        // Back after a while away, what it shows may be out of date
        .onChange(of: freshness?.generation) {
            guard state.query == query else { return }
            Task { await state.load(query, refresh: true) }
        }
    }
}

extension View {
    /// Pull to refresh, and on a Mac, a Refresh button with ⌘R, disabled while it's loading.
    func refreshable(isLoading: Bool, action: @escaping @MainActor @Sendable () async -> Void) -> some View {
        // In a task of its own, as SwiftUI can cancel the one it refreshes in once loading starts and a scroll view is
        // drawn again. On iOS 26.5, a post, an episode and the stats threw away the answer to every pull.
        refreshable { await Task { await action() }.value }
            #if os(macOS)
        .toolbar {
            ToolbarItem {
                Button(.refresh, systemImage: "arrow.clockwise") { Task { await action() } }
                .keyboardShortcut("r", modifiers: .command)
                .disabled(isLoading)
            }
        }
            #endif
    }
}

struct NotFoundView: View {
    var body: some View {
        ContentUnavailableView(.notFound, systemImage: "questionmark.circle")
    }
}

struct LoadFailedView: View {
    let error: any Error
    var isLoading = false
    let retry: () async -> Void

    var body: some View {
        ContentUnavailableView {
            Label(.couldNotLoad, systemImage: "exclamationmark.triangle")
        } description: {
            if let message = error.readerMessage { Text(message) }
        } actions: {
            Button(.tryAgain) { Task { await retry() } }
                .buttonStyle(.bordered)
                .disabled(isLoading)
                .accessibilityIdentifier("retry-load")
        }
    }
}

extension View {
    /// What went wrong and a retry, in a bar at the bottom of what's already loaded.
    func retryBar(_ error: (any Error)?, isLoading: Bool, retry: @escaping () async -> Void) -> some View {
        #if os(tvOS)
        // Below the content, as on tvOS 26 the remote can't move from a list to a button in a bar over it
        VStack(spacing: 0) {
            self
            if let error { RetryBanner(error: error, isLoading: isLoading, retry: retry).focusSection() }
        }
        #else
        safeAreaBar(edge: .bottom, spacing: 0) {
            if let error { RetryBanner(error: error, isLoading: isLoading, retry: retry) }
        }
        #endif
    }
}

/// It has no background of its own: the bar fades what scrolls under it, as the bar at the top does.
private struct RetryBanner: View {
    let error: any Error
    let isLoading: Bool
    let retry: () async -> Void

    var body: some View {
        VStack(spacing: 8) {
            Label(error.readerMessage ?? String(inAppLanguage: .couldNotLoad), systemImage: "exclamationmark.triangle")
                .font(.app(.callout))
                .multilineTextAlignment(.center)
            Button(.tryAgain) { Task { await retry() } }
                #if !os(tvOS)
            // On tvOS, the focus effect sets the colors.
            .tint(AccentText())
                #endif
                .disabled(isLoading)
                .accessibilityIdentifier("retry-load")
        }
        .frame(maxWidth: .infinity)
        .padding()
    }
}
