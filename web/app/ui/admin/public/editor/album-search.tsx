import { css, on, type Handle } from 'remix/component';

import { routes } from '#/routes.ts';
import type { AlbumCoversAdminQuery } from '#/types/graphql.ts';
import { button, input } from '#/ui/admin/public/styles.ts';
import { sm, text } from '#/ui/public/styles.ts';

import type { PickedAlbum } from './album-node.ts';

export interface AlbumSearchLabels {
  album: string;
  search: string;
  empty: string;
  failed: string;
  loading: string;
}

export function AlbumSearch(
  handle: Handle<{
    labels: AlbumSearchLabels;
    onPick: (album: PickedAlbum) => void;
  }>
) {
  let term = '';
  let albums: PickedAlbum[] = [];
  let message = '';
  let pending: AbortController | undefined;
  handle.signal.addEventListener('abort', () => pending?.abort());

  async function search() {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    albums = [];
    message = '';
    if (!term.trim()) {
      handle.update();
      return;
    }
    const { labels } = handle.props;
    message = labels.loading;
    handle.update();
    const url = new URL(routes.admin.mediaPicker.href({ type: 'album' }), window.location.href);
    url.searchParams.set('search', term.trim());
    try {
      const response = await fetch(url, {
        signal: request.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) throw new Error(String(response.status));
      const result: AlbumCoversAdminQuery['appleMusicAlbums'] = await response.json();
      if (request.signal.aborted) return;
      albums = result.albums;
      message = result.error || (albums.length ? '' : labels.empty);
    } catch {
      if (request.signal.aborted) return;
      message = labels.failed;
    }
    handle.update();
  }

  return () => {
    const { labels, onPick } = handle.props;
    return (
      <div
        mix={css({
          display: 'grid',
          gridTemplateRows: 'auto minmax(0, 1fr)',
          gap: '1rem',
          height: '100%',
          paddingRight: '1.5rem',
        })}
      >
        <div
          mix={css({
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.5rem',
            [sm]: { flexWrap: 'nowrap' },
          })}
        >
          {/* The dialog would otherwise open with its focus on its close button */}
          <input
            type="search"
            enterKeyHint="search"
            autofocus
            aria-label={labels.search}
            placeholder={labels.search}
            mix={[
              css(input),
              on('input', (event) => {
                term = event.currentTarget.value;
              }),
              on('keydown', (event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (event.isComposing || event.keyCode === 229) {
                    return;
                  }
                  void search();
                }
              }),
            ]}
          />
          <button type="button" mix={[css(button()), on('click', () => void search())]}>
            {labels.search}
          </button>
        </div>
        <div mix={css({ overflowY: 'auto' })}>
          <p role="status">{message}</p>
          {albums.map((album) => (
            <button
              type="button"
              key={album.id}
              mix={[
                css({
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  padding: '0.375rem',
                  textAlign: 'left',
                  cursor: 'pointer',
                  ...text.sm,
                  '&:hover': { backgroundColor: 'var(--neutral-100)' },
                }),
                on('click', () => onPick(album)),
              ]}
            >
              <img src={album.cover} alt="" loading="lazy" width={64} height={64} />
              <span>
                <strong>{album.name}</strong>
                <br />
                {album.artistName}
              </span>
            </button>
          ))}
        </div>
      </div>
    );
  };
}
