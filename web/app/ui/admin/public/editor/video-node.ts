import { $applyNodeReplacement, DecoratorNode } from 'lexical';
import type { NodeKey, SerializedLexicalNode, Spread } from 'lexical';

import { routes } from '#/routes.ts';
import type { Video } from '#/types/graphql.ts';
import { findThumbnail } from '#/ui/public/media.ts';

// this data gets saved
type SerializedVideoNode = Spread<{ videoId: string }, SerializedLexicalNode>;

// what a node is made from: GraphQL sends the video, and a pasted node has only its id
type SerializedVideoInput = Spread<
  { video?: Video | null; videoId?: string },
  SerializedLexicalNode
>;

// The videos this page has shown, so that a pasted one, which arrives as just its id, is drawn
const shown = new Map<string, Video>();

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  ...children: (Node | string)[]
) {
  const el = document.createElement(tag);
  if (className) {
    el.className = className;
  }
  el.append(...children);
  return el;
}

function playIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('viewBox', '0 0 24 24');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M8 5v14l11-7z');
  svg.append(path);
  return svg;
}

/**
 * The video as the editor shows it, the same as on the site: its thumbnail, which plays the video
 * in place when clicked, and its title.
 */
function renderVideo(video: Video) {
  const href = routes.video.href({ slug: video.slug });

  const figure = element('figure', '');
  const thumb = findThumbnail(video.thumbnails);
  if (thumb) {
    const img = element('img', '');
    img.src = thumb.url;
    img.alt = video.title;
    figure.append(img);
  }
  const caption = element('figcaption', '', video.title);
  caption.hidden = true;
  figure.append(element('div', 'play', element('div', '', playIcon())), caption);

  const link = element('a', '', figure);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    const iframe = element('iframe', '');
    iframe.src = `https://www.youtube.com/embed/${encodeURIComponent(video.dataId)}?autoplay=1`;
    link.replaceChildren(iframe);
  });

  const titleLink = element('a', '', video.title);
  titleLink.href = href;
  titleLink.target = '_blank';
  titleLink.rel = 'noreferrer';

  return [link, element('h3', '', titleLink)];
}

/**
 * A YouTube video in a post. It draws its own DOM in `createDOM`, so any UI framework (or none) can
 * host the editor; `decorate()` has nothing to render.
 */
export default class VideoNode extends DecoratorNode<null> {
  // A block of its own. Lexical wraps inline nodes at the root in a paragraph, which would change
  // how saved posts load.
  isInline(): false {
    return false;
  }

  __videoId: string;
  // null for a video pasted from a page that showed it into one that hasn't: it's saved by its
  // id, and drawn once the post is opened again
  __video: Video | null;

  static getType(): string {
    return 'video';
  }

  static clone(node: VideoNode): VideoNode {
    return new VideoNode(node.__videoId, node.__video, node.__key);
  }

  static importJSON({ video, videoId = '' }: SerializedVideoInput): VideoNode {
    const known = video ?? shown.get(videoId);
    return known ? $createVideoNode(known) : $applyNodeReplacement(new VideoNode(videoId, null));
  }

  exportJSON(): SerializedVideoNode {
    return {
      videoId: this.__videoId,
      type: 'video',
      version: 1,
    };
  }

  constructor(videoId: string, video: Video | null, key?: NodeKey) {
    super(key);
    this.__videoId = videoId;
    this.__video = video;
  }

  createDOM(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'editor-video';
    if (this.__video) {
      div.append(...renderVideo(this.__video));
    }
    return div;
  }

  updateDOM(): false {
    return false;
  }

  decorate(): null {
    return null;
  }
}

export function $createVideoNode(video: Video): VideoNode {
  shown.set(video.id, video);
  return $applyNodeReplacement(new VideoNode(video.id, video));
}
