import { css, type Handle, type RemixNode } from 'remix/component';

import { routes } from '#/routes.ts';
import {
  colorTransition,
  lg,
  skipLink,
  sm,
  text,
  visuallyHidden,
  type Styles,
} from '#/ui/public/styles.ts';

import { getAdmin } from './context.tsx';
import { adminNav, isPageCurrent, isSectionActive, type NavSection } from './nav.ts';
import { Icon } from './public/icon.tsx';
import { NavCollapse } from './public/nav-collapse.tsx';

// A sidebar on wide screens and a menu under the header on narrow ones. The menu is a
// <details> element, so it opens without JavaScript. On wide screens, other sections' pages open
// beside the sidebar as a popover on hover; when the sidebar collapses to a rail of icons
// (NavCollapse), every section's pages open beside it on hover or focus.

/** While the wide-screen sidebar is collapsed: `data-nav="collapsed"` on <html>. */
const collapsed = ':where(html[data-nav="collapsed"]) &';
const railWidth = '4rem';
const sidebarWidth = '12.5rem';
const widthTransition = { transitionDuration: '200ms', transitionTimingFunction: 'var(--ease)' };

const borderColor = { borderColor: 'oklch(92.2% 0 none / 0.8)' };

// A section's link, pink while it's the current section
const sectionLink = css({
  display: 'flex',
  alignItems: 'center',
  gap: '0.75rem',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.5rem 0.5rem 0.625rem',
  ...text.sm,
  fontWeight: 500,
  textDecoration: 'none',
  ...colorTransition,
  outline: 'none',
  '&:focus-visible': { boxShadow: '0 0 0 2px var(--pink)' },
  color: 'var(--neutral-600)',
  '&:visited': { color: 'var(--neutral-600)' },
  '&:hover, &:has(+ :popover-open)': {
    backgroundColor: 'var(--neutral-100)',
    color: 'var(--neutral-900)',
  },
  '&[aria-current="page"]': {
    backgroundColor: 'rgb(229 0 130 / 0.1)',
    color: 'var(--pink-text)',
    '&:visited': { color: 'var(--pink-text)' },
  },
  [lg]: { [collapsed]: { justifyContent: 'center', paddingInline: 0 } },
});

// A section's label, which the collapsed rail hides
const label = css({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  // Still read out
  [lg]: { [collapsed]: visuallyHidden },
});

// The sign-out button, looking like the links around it
const sectionButton = css({
  boxSizing: 'border-box',
  width: '100%',
  cursor: 'pointer',
  appearance: 'none',
  border: 'none',
  backgroundColor: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
});

// A page within a section, inline under the current section or in a section's popover
const pageLink = css({
  display: 'block',
  borderRadius: '0.375rem',
  padding: '0.25rem 0.5rem',
  ...text.sm,
  textDecoration: 'none',
  ...colorTransition,
  outline: 'none',
  '&:focus-visible': { boxShadow: '0 0 0 2px var(--pink)' },
  color: 'var(--neutral-500)',
  '&:hover': { backgroundColor: 'var(--neutral-100)', color: 'var(--neutral-900)' },
  '&[aria-current="page"]': { fontWeight: 600, color: 'var(--neutral-900)' },
});

// A section's pages: inline under it while it's the current section, and a top-layer popover
// beside the sidebar when another section is hovered (or any section in the collapsed rail).
// Every rule is in this one style: each css() style is its own cascade layer, so a parent's style
// couldn't override `display` here.
const pageList = css({
  display: 'none',
  flexDirection: 'column',
  gap: '0.125rem',
  marginBlock: '0.125rem 0.25rem',
  marginLeft: '2.5rem',
  '&[data-current]:not([popover])': {
    display: 'flex',
    [lg]: { [collapsed]: { display: 'none' } },
  },
  '&[popover]': {
    position: 'fixed',
    inset: 'auto',
    margin: 0,
    height: 'auto',
    minWidth: '11rem',
    overflow: 'visible',
    borderRadius: '0.75rem',
    border: '1px solid',
    ...borderColor,
    backgroundColor: '#fff',
    padding: '0.5rem',
    boxShadow: 'var(--shadow-xl)',
    '@supports (position-area: block-end)': {
      // Sits just past the labels in the expanded sidebar, and outside the rail when collapsed
      marginInlineStart: '-4rem',
      positionArea: 'inline-end span-block-end',
      positionTryFallbacks: 'flip-block',
      [lg]: { [collapsed]: { marginInlineStart: '0.5rem' } },
    },
    // Bridges the gap from the section so the pointer can cross into the popover
    '&::before': {
      content: '""',
      position: 'absolute',
      insetBlock: 0,
      insetInlineEnd: '100%',
      inlineSize: '0.75rem',
    },
    [lg]: {
      '&:popover-open': { display: 'flex' },
    },
  },
});

// The section's name at the top of its pages, shown only in the collapsed rail's flyout
const flyoutTitle = css({
  display: 'none',
  padding: '0.25rem 0.5rem 0.5rem',
  ...text.xs,
  fontWeight: 600,
  letterSpacing: '0.025em',
  textTransform: 'uppercase',
  color: 'var(--neutral-900)',
  [lg]: { [collapsed]: { display: 'block' } },
});

function SectionLink(handle: Handle<{ section: NavSection; anchor?: string }>) {
  return () => {
    const { t, url, siteUrl } = getAdmin(handle);
    const { section, anchor } = handle.props;
    const active = isSectionActive(section, url.pathname);

    if (section.site) {
      return (
        <a href={siteUrl} target="_blank" rel="noreferrer" mix={sectionLink}>
          <Icon name={section.icon} size="1.25rem" />
          <span mix={label}>{t(section.label)}</span>
        </a>
      );
    }

    const { href } = section;
    if (section.signOut) {
      return (
        <form method="post" action={href} data-rmx-document>
          <button type="submit" mix={[sectionLink, sectionButton]}>
            <Icon name={section.icon} size="1.25rem" />
            <span mix={label}>{t(section.label)}</span>
          </button>
        </form>
      );
    }
    const anchorTarget = anchor && section.pages ? anchor : undefined;
    return (
      <div mix={anchorTarget ? css({ anchorName: anchorTarget }) : undefined} data-section>
        <a href={href} aria-current={active ? 'page' : undefined} mix={sectionLink}>
          <Icon name={section.icon} size="1.25rem" />
          <span mix={label}>{t(section.label)}</span>
        </a>
        {section.pages ? (
          <ul
            mix={[
              pageList,
              anchorTarget &&
                css({ '@supports (position-area: block-end)': { positionAnchor: anchorTarget } }),
            ]}
            data-current={active ? '' : undefined}
            popover={anchorTarget && !active ? 'auto' : undefined}
          >
            <li mix={flyoutTitle} aria-hidden="true">
              {t(section.label)}
            </li>
            {section.pages.map((page) => {
              const current = isPageCurrent(page, url);
              return (
                <li>
                  <a href={page.href} aria-current={current ? 'page' : undefined} mix={pageLink}>
                    {t(page.label)}
                  </a>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    );
  };
}

// The groups of sections, with a line between them
const navGroup = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '0.125rem',
  '& + &': { marginTop: '0.5rem', borderTop: '1px solid', ...borderColor, paddingTop: '0.5rem' },
});

function NavList(handle: Handle<{ sidebar?: boolean }>) {
  return () => {
    const { t } = getAdmin(handle);
    const { sidebar } = handle.props;
    return (
      <nav
        aria-label={t('nav.menu')}
        mix={css({
          display: 'flex',
          flexGrow: 1,
          flexDirection: 'column',
          gap: '0.25rem',
          overflowY: 'auto',
          padding: '0.75rem 0.5rem',
        })}
      >
        {adminNav.map((group, groupIndex) => (
          <div mix={navGroup}>
            {group.map((section, sectionIndex) => (
              <SectionLink
                section={section}
                anchor={sidebar ? `--nav-${groupIndex}-${sectionIndex}` : undefined}
              />
            ))}
          </div>
        ))}
      </nav>
    );
  };
}

// The site's title, or its first letter in a pink square on the collapsed rail
const brandInitial = css({
  display: 'none',
  width: '1.75rem',
  height: '1.75rem',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '0.5rem',
  backgroundColor: 'var(--pink)',
  ...text.sm,
  fontFamily: 'var(--font-body)',
  fontWeight: 900,
  color: '#fff',
  [lg]: { [collapsed]: { display: 'flex' } },
});

function Brand(handle: Handle<{ styles?: Styles }>) {
  return () => {
    const { t } = getAdmin(handle);
    const title = t('title');
    return (
      <a
        href={routes.admin.dashboard.href()}
        aria-label={title}
        mix={css({
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontFamily: 'var(--font-title)',
          ...text['2xl'],
          letterSpacing: '-0.025em',
          color: 'var(--neutral-900)',
          textTransform: 'uppercase',
          textDecoration: 'none',
          '&:hover': { color: 'var(--pink-text)' },
          // Last, so where it's put can set its line's height
          ...handle.props.styles,
        })}
      >
        <span mix={css({ [lg]: { [collapsed]: { display: 'none' } } })}>{title}</span>
        <span mix={brandInitial} aria-hidden="true">
          {title.charAt(0)}
        </span>
      </a>
    );
  };
}

export function AdminShell(handle: Handle<{ children?: RemixNode }>) {
  return () => {
    const { t, url } = getAdmin(handle);
    return (
      <div mix={css({ minHeight: '100vh', backgroundColor: '#fff' })}>
        <a href="#main" mix={skipLink}>
          {t('nav.skip')}
        </a>
        <aside
          mix={css({
            position: 'fixed',
            insetBlock: 0,
            left: 0,
            zIndex: 40,
            display: 'none',
            width: sidebarWidth,
            flexDirection: 'column',
            borderRight: '1px solid',
            ...borderColor,
            backgroundColor: '#fff',
            transitionProperty: 'width',
            ...widthTransition,
            [lg]: { display: 'flex', [collapsed]: { width: railWidth } },
          })}
        >
          <div
            mix={css({
              display: 'flex',
              height: '3.5rem',
              flexShrink: 0,
              alignItems: 'center',
              borderBottom: '1px solid',
              ...borderColor,
              paddingInline: '0.75rem',
              [lg]: { [collapsed]: { justifyContent: 'center', paddingInline: 0 } },
            })}
          >
            <Brand styles={text.lg} />
          </div>
          <NavList sidebar />
          <div
            mix={css({ flexShrink: 0, borderTop: '1px solid', ...borderColor, padding: '0.5rem' })}
          >
            <NavCollapse
              collapseLabel={t('nav.collapse')}
              expandLabel={t('nav.expand')}
              pathname={url.pathname}
            />
          </div>
        </aside>
        <div
          mix={css({
            transitionProperty: 'margin-left',
            ...widthTransition,
            [lg]: { marginLeft: sidebarWidth, [collapsed]: { marginLeft: railWidth } },
          })}
        >
          <header
            mix={css({
              position: 'sticky',
              top: 0,
              zIndex: 30,
              borderBottom: '1px solid',
              ...borderColor,
              backgroundColor: 'rgb(255 255 255 / 0.9)',
              backdropFilter: 'blur(24px)',
              [lg]: { display: 'none' },
            })}
          >
            {/*
              The menu's toggle is the whole bar, and says it's the menu. The site's name is a
              link, so it sits over the bar instead of in the toggle: a link in a toggle is two
              controls in one, which a keyboard or a screen reader can't tell apart.

              Keyed by the page, the menu is a new one, closed, on each: navigation would keep
              one that's open as it is, over the page it went to.
            */}
            <details data-rmx-key={url.pathname + url.search}>
              <summary
                aria-label={t('nav.menu')}
                mix={css({
                  display: 'flex',
                  height: '3.5rem',
                  cursor: 'pointer',
                  listStyle: 'none',
                  alignItems: 'center',
                  paddingInline: '0.75rem',
                  '&::-webkit-details-marker': { display: 'none' },
                })}
              >
                <Icon name="menu" size="1.5rem" mix={css({ color: 'var(--neutral-700)' })} />
              </summary>
              <div
                mix={css({
                  maxHeight: 'calc(100vh - 3.5rem)',
                  overflowY: 'auto',
                  borderTop: '1px solid',
                  ...borderColor,
                })}
              >
                <NavList />
              </div>
            </details>
            <Brand
              styles={{
                position: 'absolute',
                top: 0,
                // Past the bar's padding, the menu's icon and the space after it
                left: '2.75rem',
                maxWidth: 'calc(100% - 3.5rem)',
                height: '3.5rem',
                lineHeight: '3.5rem',
              }}
            />
          </header>
          {/*
            The skip link's target. It takes the focus without a ring: it isn't a control.

            Remix's navigation changes the page that's showing into the next one, and an element
            it keeps holds on to what was typed into it, ticked in it or picked in its client
            entries, so one page's form could open with another's values. The key keeps only a
            page's own elements: the same page comes back with what was entered, as when a save
            is turned down, and any other page starts from what the server sent.
          */}
          <main
            id="main"
            data-rmx-key={url.pathname}
            tabIndex={-1}
            mix={css({
              position: 'relative',
              zIndex: 20,
              padding: '1.5rem 1rem 4rem',
              '&:focus': { outline: 'none' },
              [sm]: { paddingInline: '1.5rem' },
              [lg]: { paddingInline: '2rem' },
            })}
          >
            {handle.props.children}
          </main>
        </div>
      </div>
    );
  };
}
