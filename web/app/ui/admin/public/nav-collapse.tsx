import { clientEntry, css, on, ref, type Handle } from 'remix/component';

import { colorTransition, text } from '#/ui/public/styles.ts';

import { Icon } from './icon.tsx';

// Collapses the sidebar to a rail of icons, or expands it, and reveals a section's sub-pages as a
// popover beside the sidebar: on hover for inactive sections when expanded, and on hover or focus
// for every section with sub-pages when collapsed. The collapsed state is `data-nav="collapsed"`
// on <html>, which the admin document sets before first paint from the stored choice, and which
// client navigation keeps.

const STORAGE_KEY = 'adminNavCollapsed';
const OPEN_DELAY = 80;
const CLOSE_DELAY = 120;

function isCollapsed() {
  return document.documentElement.dataset.nav === 'collapsed';
}

function remember(collapsed: boolean) {
  try {
    if (collapsed) {
      localStorage.setItem(STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Storage can be off; the choice then lasts until the page is loaded again
  }
}

/**
 * Keeps `popover="auto"` on every sub-page list that opens beside the sidebar: inactive sections
 * when expanded, and the current section too when collapsed to the icon rail.
 */
function syncPopovers(aside: HTMLElement | null) {
  if (!aside) {
    return;
  }
  const collapsed = isCollapsed();
  for (const list of aside.querySelectorAll<HTMLElement>('[data-section] > ul')) {
    if (collapsed || !list.hasAttribute('data-current')) {
      if (!list.hasAttribute('popover')) {
        list.setAttribute('popover', 'auto');
      }
    } else if (list.hasAttribute('popover')) {
      list.removeAttribute('popover');
    }
  }
}

function positionFallback(section: HTMLElement, list: HTMLElement) {
  if (typeof CSS !== 'undefined' && CSS.supports('position-area', 'block-end')) {
    return;
  }
  const anchor = section.getBoundingClientRect();
  const box = list.getBoundingClientRect();
  const offset = isCollapsed() ? 8 : -64;
  list.style.left = `${anchor.right + offset}px`;
  list.style.top = `${Math.max(8, Math.min(anchor.top, window.innerHeight - box.height - 8))}px`;
}

function wireFlyouts(aside: HTMLElement, signal: AbortSignal) {
  const openTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();
  const closeTimers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  function clearOpen(section: HTMLElement) {
    const timer = openTimers.get(section);
    if (timer !== undefined) {
      clearTimeout(timer);
      openTimers.delete(section);
    }
  }

  function clearClose(section: HTMLElement) {
    const timer = closeTimers.get(section);
    if (timer !== undefined) {
      clearTimeout(timer);
      closeTimers.delete(section);
    }
  }

  function clearAllTimers() {
    for (const timer of openTimers.values()) {
      clearTimeout(timer);
    }
    openTimers.clear();
    for (const timer of closeTimers.values()) {
      clearTimeout(timer);
    }
    closeTimers.clear();
  }

  function show(section: HTMLElement) {
    clearOpen(section);
    clearClose(section);
    if (getComputedStyle(aside).display === 'none') {
      return;
    }
    const list = section.querySelector<HTMLElement>(':scope > ul[popover]');
    if (!list?.isConnected) {
      return;
    }
    if (!list.matches(':popover-open')) {
      list.showPopover({ source: section });
    }
    positionFallback(section, list);
  }

  function hide(section: HTMLElement) {
    clearOpen(section);
    clearClose(section);
    const list = section.querySelector<HTMLElement>(':scope > ul[popover]');
    if (list?.isConnected && list.matches(':popover-open')) {
      list.hidePopover();
    }
  }

  function hideAll() {
    clearAllTimers();
    for (const list of aside.querySelectorAll<HTMLElement>('[data-section] > ul[popover]')) {
      if (list.matches(':popover-open')) {
        list.hidePopover();
      }
    }
  }

  signal.addEventListener('abort', clearAllTimers, { once: true });

  aside.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType === 'touch') {
        return;
      }
      const section = (event.target as Element | null)?.closest<HTMLElement>('[data-section]');
      if (!section || section.contains(event.relatedTarget as Node | null)) {
        return;
      }
      clearClose(section);
      const list = section.querySelector<HTMLElement>(':scope > ul[popover]');
      if (!list || list.matches(':popover-open') || openTimers.has(section)) {
        return;
      }
      openTimers.set(
        section,
        setTimeout(() => show(section), OPEN_DELAY)
      );
    },
    { signal }
  );

  aside.addEventListener(
    'pointerout',
    (event) => {
      if (event.pointerType === 'touch') {
        return;
      }
      const section = (event.target as Element | null)?.closest<HTMLElement>('[data-section]');
      if (!section || section.contains(event.relatedTarget as Node | null)) {
        return;
      }
      clearOpen(section);
      const list = section.querySelector<HTMLElement>(':scope > ul[popover]');
      if (!list || !list.matches(':popover-open')) {
        return;
      }
      const focused = document.activeElement;
      if (list.contains(focused) || (isCollapsed() && section.contains(focused))) {
        return;
      }
      clearClose(section);
      closeTimers.set(
        section,
        setTimeout(() => hide(section), CLOSE_DELAY)
      );
    },
    { signal }
  );

  aside.addEventListener(
    'focusin',
    (event) => {
      const section = (event.target as Element | null)?.closest<HTMLElement>('[data-section]');
      for (const open of aside.querySelectorAll<HTMLElement>('[data-section] > ul[popover]')) {
        const owner = open.parentElement;
        if (
          open.matches(':popover-open') &&
          owner &&
          owner !== section &&
          !owner.matches(':hover')
        ) {
          hide(owner);
        }
      }
      if (!isCollapsed() || !section || section.contains(event.relatedTarget as Node | null)) {
        return;
      }
      show(section);
    },
    { signal }
  );

  aside.addEventListener(
    'focusout',
    (event) => {
      const section = (event.target as Element | null)?.closest<HTMLElement>('[data-section]');
      if (
        !section ||
        section.contains(event.relatedTarget as Node | null) ||
        section.matches(':hover')
      ) {
        return;
      }
      hide(section);
    },
    { signal }
  );

  aside.addEventListener(
    'click',
    (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      if ((event.target as Element | null)?.closest('a[href]')) {
        hideAll();
      }
    },
    { signal }
  );

  return hideAll;
}

const button = css({
  display: 'flex',
  width: '100%',
  alignItems: 'center',
  gap: '0.75rem',
  borderRadius: '0.5rem',
  border: 'none',
  backgroundColor: 'transparent',
  padding: '0.5rem 0.625rem',
  ...text.sm,
  fontFamily: 'inherit',
  fontWeight: 500,
  cursor: 'pointer',
  color: 'var(--neutral-500)',
  ...colorTransition,
  outline: 'none',
  '&:hover': { backgroundColor: 'var(--neutral-100)', color: 'var(--neutral-900)' },
  '&:focus-visible': { boxShadow: '0 0 0 2px var(--pink)' },
  '& svg': { flexShrink: 0, transitionProperty: 'transform', transitionDuration: '200ms' },
  '&[aria-expanded="false"] svg': { transform: 'rotate(180deg)' },
  '&[aria-expanded="false"]': { justifyContent: 'center', paddingInline: 0 },
  '&[aria-expanded="false"] span': { display: 'none' },
});

export const NavCollapse = clientEntry(
  import.meta.url,
  function NavCollapse(
    handle: Handle<{ collapseLabel: string; expandLabel: string; pathname?: string }>
  ) {
    // Rendered expanded on the server; the stored choice is read once the page is in the browser
    let collapsed = false;
    let aside: HTMLElement | null = null;
    let hideOpen: (() => void) | undefined;
    let lastPathname = handle.props.pathname;

    return () => {
      const { collapseLabel, expandLabel, pathname } = handle.props;
      const label = collapsed ? expandLabel : collapseLabel;

      handle.queueTask(() => {
        const nextCollapsed = isCollapsed();
        if (nextCollapsed !== collapsed) {
          collapsed = nextCollapsed;
          handle.update();
        }
        if (pathname !== lastPathname) {
          lastPathname = pathname;
          hideOpen?.();
        }
        syncPopovers(aside);
      });

      return (
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-label={label}
          title={collapsed ? label : undefined}
          mix={[
            button,
            ref((node, signal) => {
              aside = node.closest('aside');
              if (aside) {
                syncPopovers(aside);
                hideOpen = wireFlyouts(aside, signal);
              }
            }),
            on('click', () => {
              collapsed = !isCollapsed();
              if (collapsed) {
                document.documentElement.dataset.nav = 'collapsed';
              } else {
                delete document.documentElement.dataset.nav;
              }
              hideOpen?.();
              syncPopovers(aside);
              remember(collapsed);
              handle.update();
            }),
          ]}
        >
          <Icon name="chevronLeft" size="1rem" />
          <span>{collapseLabel}</span>
        </button>
      );
    };
  }
);
