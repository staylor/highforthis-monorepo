import {
  $applyNodeReplacement,
  DecoratorNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical';

/** An album as the editor shows it: its artist and name, with its cover and its page when known. */
interface AlbumPreview {
  artistName: string;
  name: string;
  cover?: string | null;
  url?: string | null;
}
/** An album picked from Apple Music's catalog, which always has its cover */
export type PickedAlbum = AlbumPreview & { id: string; cover: string };

// this data gets saved: the album's catalog ID, with its artist, name and page as the editor last
// knew them, for the site to show when Apple Music can't be asked
type SavedAlbum = Spread<
  { albumId: string; artistName?: string; name?: string; url?: string },
  SerializedLexicalNode
>;

// what a node is made from: GraphQL adds what Apple Music has now, and a pasted node is as saved
type SerializedAlbum = Spread<{ album?: AlbumPreview | null }, SavedAlbum>;

// The albums this page has shown with their covers, so that a pasted one, which arrives as it's
// saved, shows its cover too
const shown = new Map<string, AlbumPreview>();

export default class AlbumNode extends DecoratorNode<null> {
  __albumId: string;
  __album: AlbumPreview | null;

  constructor(albumId: string, album: AlbumPreview | null, key?: NodeKey) {
    super(key);
    this.__albumId = albumId;
    this.__album = album;
  }

  static getType() {
    return 'album';
  }
  static clone(node: AlbumNode) {
    return new AlbumNode(node.__albumId, node.__album, node.__key);
  }
  static importJSON({ albumId, album, artistName, name, url }: SerializedAlbum) {
    // what Apple Music has now, or what this page last showed, or the title the post saved
    const saved = artistName && name ? { artistName, name, url } : null;
    return $createAlbumNode(albumId, album ?? shown.get(albumId) ?? saved);
  }
  exportJSON(): SavedAlbum {
    const saved: SavedAlbum = { type: 'album', version: 1, albumId: this.__albumId };
    const album = this.__album;
    if (album) {
      saved.artistName = album.artistName;
      saved.name = album.name;
      if (album.url) {
        saved.url = album.url;
      }
    }
    return saved;
  }

  isInline(): false {
    return false;
  }

  createDOM(): HTMLElement {
    const block = document.createElement('div');
    const heading = document.createElement('h3');
    heading.className = 'editor-heading-h3';
    const album = this.__album;
    if (album) {
      // the album's name in italics, as the site shows it
      const name = document.createElement('em');
      name.textContent = album.name;
      heading.append(`${album.artistName} – `, name);
    } else {
      heading.textContent = `Apple Music · ${this.__albumId}`;
    }
    block.append(heading);
    if (album?.cover) {
      const img = document.createElement('img');
      img.className = 'editor-image';
      img.alt = '';
      img.src = album.cover;
      block.append(img);
    }
    return block;
  }

  updateDOM(): false {
    return false;
  }
  decorate(): null {
    return null;
  }
}

export function $createAlbumNode(id: string, album: AlbumPreview | null): AlbumNode {
  if (album?.cover) {
    shown.set(id, album);
  }
  return $applyNodeReplacement(new AlbumNode(id, album));
}
