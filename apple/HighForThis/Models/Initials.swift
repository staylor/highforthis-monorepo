import Foundation

nonisolated extension String {
    /// A name's initials, which stand in for a picture where there's none, as on the website: Madison Square Garden
    /// is MSG. Small words are left out, unless the name has nothing else.
    var initials: String {
        let words = split(whereSeparator: \.isWhitespace)
        let kept = words.filter { !smallWords.contains($0.lowercased()) }
        return (kept.isEmpty ? words : kept).prefix(3).compactMap(\.first).map(String.init).joined().uppercased()
    }
}

private nonisolated let smallWords: Set<String> = ["a", "and", "at", "of", "the", "&"]
