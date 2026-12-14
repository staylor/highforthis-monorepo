import { css, type Handle, type RemixNode } from 'remix/component';

import { englishIn } from '#/lib/locales.ts';

import { getApp } from './app-context.tsx';
import { lines } from './lines.tsx';
import { PageHeader } from './page-header.tsx';
import { quietButton } from './public/styles.ts';

const storeLink = css(quietButton);

/**
 * A page of the podcast's: its header, where else to listen, and the page's own part, which is
 * the episodes or one of them to play.
 */
export function Podcast(
  handle: Handle<{
    eyebrow?: RemixNode;
    /** Where the eyebrow links back to: the podcast, from one of its episodes */
    back?: string;
    title: string;
    /** In the site's title type, for the podcast's own page */
    display?: boolean;
    description: string;
    children?: RemixNode;
  }>
) {
  const { t, locale } = getApp(handle);
  const english = englishIn(locale);

  return () => {
    const { eyebrow, back, title, display, description, children } = handle.props;
    return (
      <article mix={css({ maxWidth: '48rem' })}>
        <PageHeader
          eyebrow={eyebrow}
          back={back}
          title={!display && english ? <span lang={english}>{title}</span> : title}
          display={display}
          lede={
            description ? (
              english ? (
                <span lang={english}>{lines(description)}</span>
              ) : (
                lines(description)
              )
            ) : undefined
          }
        />
        <div mix={css({ marginBottom: '2rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' })}>
          <a
            href="https://podcasts.apple.com/us/podcast/high-for-this/id1461883255"
            mix={storeLink}
          >
            {t('podcast.apple')}
          </a>
          <a href="https://open.spotify.com/show/7FDueRQTovjtNdcqEzfGgV" mix={storeLink}>
            {t('podcast.spotify')}
          </a>
        </div>
        {children}
      </article>
    );
  };
}
