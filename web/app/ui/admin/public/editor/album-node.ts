import {
  $applyNodeReplacement,
  DecoratorNode,
  type NodeKey,
  type SerializedLexicalNode,
  type Spread,
} from 'lexical';

import type { AppleMusicAlbum } from '#/types/graphql.ts';

type AlbumPreview = Pick<AppleMusicAlbum, 'artistName' | 'name' | 'cover'>;
export type PickedAlbum = AlbumPreview & { id: string };

type SerializedAlbum = Spread<
  {
    albumId: string;
    album?: AlbumPreview | null;
  },
  SerializedLexicalNode
>;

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
  static importJSON({ albumId, album }: SerializedAlbum) {
    return $createAlbumNode(albumId, album ?? null);
  }
  exportJSON(): SerializedAlbum {
    return { type: 'album', version: 1, albumId: this.__albumId };
  }

  isInline(): false {
    return false;
  }

  createDOM(): HTMLElement {
    const block = document.createElement('div');
    const heading = document.createElement('h3');
    heading.className = 'editor-heading-h3';
    const album = this.__album;
    heading.textContent = album
      ? `${album.artistName} – ${album.name}`
      : `Apple Music · ${this.__albumId}`;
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
  return $applyNodeReplacement(new AlbumNode(id, album));
}
