import { unsafeHTML, type Handle, type RemixNode } from 'remix/component';

import { inlineSiteCss, stylesheetHrefs } from '#/assets.ts';
import { DEFAULT_LOCALE, type Locale } from '#/lib/locales.ts';
import { rumConfig } from '#/lib/rum.ts';
import type { SharedImage } from '#/lib/shared-images.ts';
import type { Thing } from '#/lib/structured-data.ts';
import { AppProvider, type AppValue } from '#/ui/app-context.tsx';
import { Layout, Wrapper } from '#/ui/layout.tsx';
import { externalUrl } from '#/ui/public/media.ts';
import { TWITTER_USERNAME } from '#/ui/social-icons.tsx';

import { Announcer, Fonts, Scripts } from './document-parts.tsx';

/**
 * What a search engine and a shared link show of a page besides its title, and what they know the
 * page by.
 */
export interface PageMeta {
  /** The page's title on its own, without the site's name after it. */
  title: string;
  /** What the page holds, in a sentence or two. */
  description?: string;
  /** The page's own address: the one a search engine keeps it under, and a shared link goes to. */
  url?: string;
  /**
   * The page's address in each language, its own among them, so a search engine offers a reader
   * the page in theirs.
   */
  languages?: { locale: Locale; url: string }[];
  image: SharedImage;
  /** What Open Graph calls the page: a website, an article, a profile. */
  type: string;
  /** Asks search engines to leave the page out of their results, and still follow its links. */
  noindex?: boolean;
  /** What the page is about, in schema.org's terms. */
  data?: Thing[];
}

/** A picture above the fold, for a page to preload. */
export interface ImagePreload {
  src?: string;
  srcset?: string;
  sizes?: string;
  /** The screens that show it, where others show another. */
  media?: string;
}

/** A wide picture gets the large card, and a square one, such as an artist's, the small one. */
const isWide = ({ width, height }: SharedImage) =>
  width !== undefined && height !== undefined && width >= 600 && width > height;

/**
 * A page's structured data as JSON-LD, which a script element holds without running it. A `<` is
 * written as its escape, so nothing in the data can end the element.
 */
const jsonLd = (data: Thing[]) =>
  JSON.stringify({ '@context': 'https://schema.org', '@graph': data }).replace(/</g, '\\u003c');

/**
 * The tags a search result and a shared link are made from: the description, the page's own
 * address, Open Graph's and X's, and the page's structured data.
 */
function Meta(handle: Handle<{ meta: PageMeta; siteName: string }>) {
  return () => {
    const { meta, siteName } = handle.props;
    const { title, description, url, languages = [], image, type, noindex, data } = meta;
    const fallback = languages.find(({ locale }) => locale === DEFAULT_LOCALE);
    return (
      <>
        {description && <meta name="description" content={description} />}
        {noindex && <meta name="robots" content="noindex, follow" />}
        {url && <link rel="canonical" href={url} />}
        {languages.map((language) => (
          <link rel="alternate" hrefLang={language.locale} href={language.url} />
        ))}
        {/* The page for a reader whose language the site isn't in */}
        {fallback && <link rel="alternate" hrefLang="x-default" href={fallback.url} />}
        <meta property="og:site_name" content={siteName} />
        <meta property="og:type" content={type} />
        <meta property="og:title" content={title} />
        {description && <meta property="og:description" content={description} />}
        {url && <meta property="og:url" content={url} />}
        <meta property="og:image" content={image.url} />
        {image.width && image.height ? (
          <>
            <meta property="og:image:width" content={String(image.width)} />
            <meta property="og:image:height" content={String(image.height)} />
          </>
        ) : null}
        {image.alt && <meta property="og:image:alt" content={image.alt} />}
        <meta name="twitter:card" content={isWide(image) ? 'summary_large_image' : 'summary'} />
        <meta name="twitter:site" content={`@${TWITTER_USERNAME}`} />
        <meta name="twitter:creator" content={`@${TWITTER_USERNAME}`} />
        {data && data.length > 0 && (
          <script type="application/ld+json" innerHTML={unsafeHTML(jsonLd(data))} />
        )}
      </>
    );
  };
}

interface DocumentProps {
  app: AppValue;
  /** The page's title with the site's name, as a tab shows it. */
  title: string;
  /** Left out of a page that isn't one to find or share, as an error's isn't. */
  meta?: PageMeta;
  preloads?: ImagePreload[];
  layout?: 'app' | 'bare';
  /** The response's nonce, which the page's policy lets inline scripts run with. */
  nonce?: string;
  children?: RemixNode;
}

// Runs before first paint so dark mode and browser chrome color don't flash.
const darkModeScript = `try{if(localStorage.getItem('darkMode')){document.documentElement.classList.add('dark');var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#0a0a0a')}}catch(e){}`;

/** The <html> shell, <head> links and meta, and the layout choice. */
export function Document(handle: Handle<DocumentProps>) {
  return () => {
    const { app, title, meta, preloads, layout = 'app', nonce, children } = handle.props;
    const { podcastSettings, siteSettings } = app.root;
    const feedHref = externalUrl(podcastSettings?.feedLink);

    return (
      <html
        // English as the site's settings name it, which may say whose English it is
        lang={app.locale === DEFAULT_LOCALE ? siteSettings?.language || app.locale : app.locale}
        data-rmx-preserve-attrs="class"
      >
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width,initial-scale=1" />
          <meta name="theme-color" content="#fafafa" />
          <link rel="manifest" href={app.pages.manifest.href()} />
          <title>{title}</title>
          {meta && <Meta meta={meta} siteName={siteSettings?.siteTitle || app.t('title')} />}
          <script nonce={nonce} innerHTML={unsafeHTML(darkModeScript)} />
          {rumConfig && (
            <script
              nonce={nonce}
              innerHTML={unsafeHTML(
                `window.__OPENOBSERVE_RUM__=${JSON.stringify(rumConfig).replace(/</g, '\\u003c')};`
              )}
            />
          )}
          {preloads?.map(({ src, srcset, sizes, media }) => (
            <link
              key={srcset ?? src}
              rel="preload"
              as="image"
              href={srcset ? undefined : src}
              imageSrcSet={srcset}
              // An attribute that Remix's types leave out
              {...{ imagesizes: sizes }}
              media={media}
              fetchPriority="high"
            />
          ))}
          <Fonts title />
          {inlineSiteCss ? (
            <style innerHTML={unsafeHTML(inlineSiteCss)} />
          ) : (
            stylesheetHrefs.site.map((stylesheetHref) => (
              <link key={stylesheetHref} rel="stylesheet" href={stylesheetHref} />
            ))
          )}
          {layout === 'app' && feedHref && podcastSettings?.title && (
            <link
              rel="alternate"
              type="application/rss+xml"
              href={feedHref}
              title={podcastSettings.title}
            />
          )}
          <Scripts nonce={nonce} />
        </head>
        <body>
          <AppProvider value={app}>
            {layout === 'app' ? <Layout>{children}</Layout> : <Wrapper>{children}</Wrapper>}
          </AppProvider>
          <Announcer />
        </body>
      </html>
    );
  };
}
