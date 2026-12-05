const EditorState = `#graphql
  interface LexicalNode {
    type: String
    version: Int
  }

  interface ElementNodeType implements LexicalNode {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    type: String
    version: Int
  }

  enum ElementDirection {
    ltr
    rtl
  }

  enum HeadingTag {
    h1
    h2
    h3
    h4
    h5
    h6
  }

  enum ListType {
    bullet
    check
    number
  }

  enum TextModeType {
    normal
    token
    segmented
  }

  union EditorNode = AlbumNode | ElementNode | CodeNode | HeadingNode | ImageNode | LinebreakNode | ListItemNode | ListNode | QuoteNode | TextNode | VideoNode

  type AlbumNode implements LexicalNode {
    albumId: String
    # What Apple Music has for the album now: null when it has none, or can't be asked
    album: AppleMusicAlbum
    # The album's artist, name and Apple Music page as the post saved them, to show without album
    artistName: String
    name: String
    url: String
    type: String
    version: Int
  }

  type CodeNode implements LexicalNode & ElementNodeType {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    language: String
    type: String
    version: Int
  }

  type ElementNode implements LexicalNode & ElementNodeType {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    type: String
    version: Int
  }

  type HeadingNode implements LexicalNode & ElementNodeType {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    tag: HeadingTag
    type: String
    version: Int
  }

  type ImageNode implements LexicalNode & ElementNodeType {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    image: ImageUpload
    size: String
    type: String
    version: Int
  }

  type LinebreakNode implements LexicalNode {
    type: String
    version: Int
  }

  type ListItemNode implements LexicalNode & ElementNodeType {
    checked: Boolean
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    type: String
    value: Int
    version: Int
  }

  """A descendant of a list in reading order. A direct child's parentIndex is null."""
  type ListEntry {
    parentIndex: Int
    type: String!
    listType: ListType
    start: Int
    text: String
    format: Int
  }

  type ListNode implements LexicalNode & ElementNodeType {
    """All list items, nested lists, text runs and line breaks at every depth."""
    entries: [ListEntry!]!
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    listType: ListType
    start: Int
    type: String
    version: Int
  }

  type QuoteNode implements LexicalNode & ElementNodeType {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    type: String
    version: Int
  }

  type TextNode implements LexicalNode {
    detail: Int
    format: Int
    mode: TextModeType
    style: String
    text: String
    textFormat: Int
    textStyle: String
    type: String
    version: Int
  }

  type VideoNode implements LexicalNode & ElementNodeType {
    children: [EditorNode]
    direction: ElementDirection
    format: Int
    indent: Int
    video: Video
    type: String
    version: Int
  }

  input EditorNodeInput {
    children: [EditorNodeInput]
    direction: ElementDirection
    format: Int
    indent: Int
    type: String
    version: Int
    # Text
    detail: Int
    mode: TextModeType
    style: String
    text: String
    textFormat: Int
    textStyle: String
    # Apple Music album: its catalog ID, and its artist, name and page as they were when saved
    albumId: String
    artistName: String
    name: String
    url: String
    # Code
    language: String
    # Heading (h1–h6) or list (ul, ol)
    tag: String
    # Image
    imageId: String
    size: String
    # List
    listType: ListType
    start: Int
    # List item
    checked: Boolean
    value: Int
    # Video
    videoId: String
  }

  input RootNodeInput {
    children: [EditorNodeInput]
    direction: ElementDirection
    format: Int
    indent: Int
    type: String
    version: Int
  }

  type EditorState {
    """Complete Lexical JSON with media previews for the admin editor."""
    forEditing: String!
    root: ElementNode
  }

  input EditorStateInput {
    root: RootNodeInput
  }
`;

export default EditorState;
