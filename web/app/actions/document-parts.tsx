import type { Handle } from 'remix/component';
import { ImportMap } from 'remix/component/server';

import { fontHrefs, scriptEntry } from '#/assets.ts';
import { srOnly } from '#/ui/public/styles.ts';

import { ANNOUNCER_ID } from './public/announce.ts';

// What the site's document and the admin's both have.

/** An image above the fold, for `HeadHints` to preload. */
export interface ImagePreload {
  src?: string;
  srcset?: string;
  sizes?: string;
}

/** Extracts an HTTP(S) origin from a URL string, or undefined for relative/invalid URLs. */
function originOf(url?: string | null) {
  if (!url || !URL.canParse(url)) return undefined;
  const { protocol, origin } = new URL(url);
  return protocol === 'https:' || protocol === 'http:' ? origin : undefined;
}

/**
 * Preloads a page's images above the fold, and preconnects to the origin of each one that's on
 * another site. The pictures the site resizes itself, under `/img/`, come from the page's own
 * origin, which the browser is already connected to.
 */
export function HeadHints(
  handle: Handle<{
    preload?: ImagePreload | null;
    preloads?: ImagePreload[];
  }>
) {
  return () => {
    const { preload, preloads = [] } = handle.props;
    const allPreloads = [...(preload ? [preload] : []), ...preloads].filter(
      (item) => item.src || item.srcset
    );
    const preconnects = [
      ...new Set(
        allPreloads
          .map((item) => originOf(item.src))
          .filter((origin): origin is string => Boolean(origin))
      ),
    ];

    return (
      <>
        {preconnects.map((origin) => (
          <link key={origin} rel="preconnect" href={origin} />
        ))}
        {allPreloads.map((item) => {
          const preloadAttrs = item.srcset
            ? ({
                imageSrcSet: item.srcset,
                ...(item.sizes ? { imagesizes: item.sizes } : {}),
              } as Record<string, string>)
            : { href: item.src };
          return (
            <link
              key={item.srcset ?? item.src}
              rel="preload"
              as="image"
              {...preloadAttrs}
              fetchPriority="high"
            />
          );
        })}
      </>
    );
  };
}

/** Preloads the Latin fonts shown above the fold, and links the favicon. */
export function Fonts(handle: Handle<{ title?: boolean }>) {
  return () => (
    <>
      <link
        rel="preload"
        href={fontHrefs.body}
        as="font"
        type="font/woff2"
        crossOrigin="anonymous"
      />
      {handle.props.title && (
        <link
          rel="preload"
          href={fontHrefs.title}
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      )}
      <link rel="shortcut icon" href="/favicon.png" type="image/png" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
    </>
  );
}

/**
 * Where the browser entry puts a page's title after a navigation in place, for a screen reader to
 * say. It's empty in the page as served: a screen reader says a loaded page's title itself.
 */
export function Announcer() {
  return () => <div id={ANNOUNCER_ID} role="status" mix={srOnly} />;
}

/**
 * The browser entry, which hydrates the page's client entries: its import map, the modules to
 * preload, and the entry itself. `nonce` is the response's, which the page's policy lets the
 * entry run with; Remix gives the import map its own.
 */
export function Scripts(handle: Handle<{ nonce?: string }>) {
  const { href, importMap, preloads } = scriptEntry;
  return () => (
    <>
      <ImportMap value={importMap} />
      {preloads.map((preloadHref) => (
        <link key={preloadHref} rel="modulepreload" href={preloadHref} />
      ))}
      <script type="module" src={href} nonce={handle.props.nonce}></script>
    </>
  );
}
