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
 * Makes a popover of every sub-page list that opens beside the sidebar: inactive sections when
 * expanded, and the current section too when collapsed to the icon rail.
 */
function syncPopovers(aside: HTMLElement) {
  for (const list of aside.querySelectorAll<HTMLElement>('[data-section] > ul')) {
    list.popover = isCollapsed() || !list.hasAttribute('data-current') ? 'auto' : null;
  }
}

/** The section an event enters or leaves, or null when it moves within one. */
function crossedSection({ target, relatedTarget }: PointerEvent | FocusEvent) {
  const section = (target as Element).closest<HTMLElement>('[data-section]');
  return section?.contains(relatedTarget as Node | null) ? null : section;
}

// Opening one list closes any other, as `popover="auto"` does, so there's only ever one open and
// one timer: to open the section the pointer is over, or to close the list it left.
function wireFlyouts(aside: HTMLElement, signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const popoverOf = (section: HTMLElement) =>
    section.querySelector<HTMLElement>(':scope > ul[popover]');

  const open = (section: HTMLElement) => popoverOf(section)?.showPopover({ source: section });

  function close() {
    clearTimeout(timer);
    aside.querySelector<HTMLElement>(':popover-open')?.hidePopover();
  }

  function closeUnlessFocused() {
    const list = aside.querySelector(':popover-open');
    const holder = isCollapsed() ? list?.parentElement : list;
    if (!holder?.contains(document.activeElement)) {
      close();
    }
  }

  signal.addEventListener('abort', () => clearTimeout(timer));

  aside.addEventListener(
    'pointerover',
    (event) => {
      const section = crossedSection(event);
      if (section && popoverOf(section) && event.pointerType !== 'touch') {
        clearTimeout(timer);
        timer = setTimeout(() => open(section), OPEN_DELAY);
      }
    },
    { signal }
  );

  aside.addEventListener(
    'pointerout',
    (event) => {
      if (crossedSection(event) && event.pointerType !== 'touch') {
        clearTimeout(timer);
        timer = setTimeout(closeUnlessFocused, CLOSE_DELAY);
      }
    },
    { signal }
  );

  aside.addEventListener(
    'focusin',
    (event) => {
      const section = crossedSection(event);
      if (section && isCollapsed()) {
        open(section);
      }
    },
    { signal }
  );

  aside.addEventListener(
    'focusout',
    (event) => {
      const section = crossedSection(event);
      if (section && !section.matches(':hover')) {
        popoverOf(section)?.hidePopover();
      }
    },
    { signal }
  );

  aside.addEventListener(
    'click',
    (event) => {
      const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (!newTab && (event.target as Element).closest('a')) {
        close();
      }
    },
    { signal }
  );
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
  function NavCollapse(handle: Handle<{ collapseLabel: string; expandLabel: string }>) {
    // Rendered expanded on the server; the stored choice is read once the page is in the browser
    let collapsed = false;
    let aside: HTMLElement;

    return () => {
      const { collapseLabel, expandLabel } = handle.props;
      const label = collapsed ? expandLabel : collapseLabel;

      // After each navigation too, which renders this again and can change the current section
      handle.queueTask(() => {
        if (collapsed !== isCollapsed()) {
          collapsed = !collapsed;
          handle.update();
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
              aside = node.closest('aside')!;
              wireFlyouts(aside, signal);
            }),
            on('click', () => {
              collapsed = !collapsed;
              if (collapsed) {
                document.documentElement.dataset.nav = 'collapsed';
              } else {
                delete document.documentElement.dataset.nav;
              }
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
