import SwiftUI

/// Views in lines, as many to a line as fit, each line centered unless `alignment` says otherwise, as the website's
/// lineup sets its names. A view wider
/// than a line has the line to itself, at the line's width.
struct FlowLayout: Layout {
    var spacing: CGFloat
    var lineSpacing: CGFloat
    var alignment = HorizontalAlignment.center
    #if os(tvOS)
    /// Whether the views, each in a `LineItem`, take up the whole of their lines between them: the space before each one,
    /// and what's left at either end. Nothing moves, but a focus section then has no gaps to miss.
    var fillsLines = false
    #endif

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let lines = lines(fitting: proposal.width, subviews: subviews)
        let height = lines.map(\.height).reduce(0, +) + lineSpacing * CGFloat(max(lines.count - 1, 0))
        return CGSize(width: proposal.width ?? lines.map(\.width).max() ?? 0, height: height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for line in lines(fitting: bounds.width, subviews: subviews) {
            var x = bounds.minX + (alignment == .leading ? 0 : max(0, bounds.width - line.width) / 2)
            #if os(tvOS)
            var filled = bounds.minX
            #endif
            for (position, item) in line.items.enumerated() {
                let itemY = y + (line.height - item.size.height) / 2
                #if os(tvOS)
                if fillsLines {
                    let end = position == line.items.count - 1 ? max(bounds.maxX, x + item.size.width) : x + item.size.width
                    subviews[item.index].place(
                        at: CGPoint(x: filled, y: itemY), proposal: LineItem.proposal(width: end - filled, leadingSpace: x - filled))
                    filled = end
                } else {
                    subviews[item.index].place(at: CGPoint(x: x, y: itemY), proposal: ProposedViewSize(item.size))
                }
                #else
                _ = position
                subviews[item.index].place(at: CGPoint(x: x, y: itemY), proposal: ProposedViewSize(item.size))
                #endif
                x += item.size.width + spacing
            }
            y += line.height + lineSpacing
        }
    }

    private struct Line {
        var items: [(index: Int, size: CGSize)] = []
        var width: CGFloat = 0
        var height: CGFloat = 0
    }

    private func lines(fitting width: CGFloat?, subviews: Subviews) -> [Line] {
        let maximumWidth = width ?? .infinity
        var lines: [Line] = []
        var line = Line()
        for index in subviews.indices {
            var size = subviews[index].sizeThatFits(.unspecified)
            if size.width > maximumWidth {
                size = subviews[index].sizeThatFits(ProposedViewSize(width: maximumWidth, height: nil))
            }
            if !line.items.isEmpty, line.width + spacing + size.width > maximumWidth {
                lines.append(line)
                line = Line()
            }
            line.width += (line.items.isEmpty ? 0 : spacing) + size.width
            line.height = max(line.height, size.height)
            line.items.append((index, size))
        }
        if !line.items.isEmpty {
            lines.append(line)
        }
        return lines
    }
}

#if os(tvOS)
/// A view in a `FlowLayout` that fills its lines, which is as wide as the layout makes it, with the view where it would
/// have been without that.
struct LineItem: Layout {
    /// A layout can only hand its subviews a size, so the space before the view goes in place of the height, which a line
    /// of words has no use for.
    static func proposal(width: CGFloat, leadingSpace: CGFloat) -> ProposedViewSize {
        ProposedViewSize(width: width, height: leadingSpace)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let view = subviews.first else { return .zero }
        guard let width = proposal.width else { return view.sizeThatFits(.unspecified) }
        let size = view.sizeThatFits(ProposedViewSize(width: width - (proposal.height ?? 0), height: nil))
        return CGSize(width: proposal.height == nil ? size.width : width, height: size.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let leadingSpace = proposal.height ?? 0
        subviews.first?.place(
            at: CGPoint(x: bounds.minX + leadingSpace, y: bounds.minY),
            proposal: ProposedViewSize(width: bounds.width - leadingSpace, height: nil))
    }
}
#endif
