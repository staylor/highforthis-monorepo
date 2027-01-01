#if os(iOS) && canImport(CarPlay)
import CarPlay
import UIKit

/// A CarPlay list's rows, kept from one update of the list to the next, so an update gives CarPlay the rows it already
/// has rather than new ones.
///
/// A row whose picture has changed is the exception: it's replaced. CarPlay can miss `setImage(_:)` on a row it's still
/// setting up, and giving it the same row again doesn't always draw the picture, but it draws a new row as it's given.
struct CarPlayRows<Key: Hashable> {
    private struct Row {
        let item: CPListItem
        /// The picture the row was made with.
        let picture: UIImage?
    }

    private var rows: [Key: Row] = [:]
    private var previousRows: [Key: Row] = [:]

    /// Starts an update of the list. Rows that aren't asked for again before the next one are forgotten.
    mutating func beginUpdate() {
        previousRows = rows
        rows = [:]
    }

    /// The row for `key`: the one the list already had, with its words brought up to date, or a new one if the list
    /// had none or had it with another picture.
    mutating func row(for key: Key, text: String, detail: String, picture: UIImage?) -> CPListItem {
        let item: CPListItem
        if let previous = previousRows[key], previous.picture === picture {
            item = previous.item
            if item.text != text {
                item.setText(text)
            }
            if item.detailText != detail {
                item.setDetailText(detail)
            }
        } else {
            item = CPListItem(text: text, detailText: detail, image: picture)
        }
        rows[key] = Row(item: item, picture: picture)
        return item
    }

    /// Forgets every row.
    mutating func removeAll() {
        rows = [:]
        previousRows = [:]
    }
}
#endif
