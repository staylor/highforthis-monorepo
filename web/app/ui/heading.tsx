import { css, type Handle, type RemixNode } from 'remix/component';

import { lg, merge, text, type Styles } from './public/styles.ts';

// The headings inside a post, as its editor sets them. A page's own title is its PageHeader.

const heading = {
  display: 'block',
  marginBottom: '0.5rem',
  [lg]: { marginBottom: '0.75rem' },
} satisfies Styles;

// How a heading looks, by the size its author picked in the editor
const looks = {
  // The largest has a pink bar down its left
  h1: css(
    merge(heading, {
      borderLeft: '8px solid var(--pink)',
      paddingBlock: '0.5rem',
      paddingLeft: '0.625rem',
      fontWeight: 900,
      textTransform: 'uppercase',
      ...text['2xl'],
      [lg]: text['3xl'],
    })
  ),
  h2: css(merge(heading, { fontWeight: 700, textWrap: 'balance', ...text['2xl'] })),
  h3: css(
    merge(heading, {
      display: 'inline-block',
      marginTop: '1.5rem',
      borderBottom: '2px dashed var(--pink)',
      padding: '0.25rem 1.5rem 0.25rem 0.125rem',
      fontWeight: 700,
      ...text['2xl'],
    })
  ),
  h4: css(merge(heading, { fontWeight: 700, textWrap: 'balance', ...text.lg })),
};

export type HeadingLook = keyof typeof looks;

/** The sizes a heading comes in, largest first. */
export const headingLooks = Object.keys(looks) as HeadingLook[];

const tags = ['h2', 'h3', 'h4', 'h5', 'h6'] as const;

/**
 * A heading inside a post. Its look is the size its author picked. Its level is its place in the
 * page's outline, which starts under the page's title: a size is picked for how it looks, so it
 * can't say where the heading is in the page.
 */
export function PostHeading(
  handle: Handle<{ look: HeadingLook; level: number; lang?: string; children?: RemixNode }>
) {
  return () => {
    const { look, level, lang, children } = handle.props;
    const Tag = tags[Math.min(Math.max(level, 2), 6) - 2];
    return (
      <Tag lang={lang} mix={looks[look]}>
        {children}
      </Tag>
    );
  };
}
