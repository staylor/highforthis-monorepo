import { colorTransition, text, type Styles } from './public/styles.ts';

/**
 * The panel of one of the header's menus, as the browser's popover, which is centered on the
 * screen until it's told where to go. It hangs under the button with the anchor's name, from the
 * button's left edge (`start`) or its right (`end`). A browser that can't tie the two together yet
 * puts it at `inset`, under the header.
 */
export const menuPanel = (anchor: string, side: 'start' | 'end', inset: string) =>
  ({
    inset,
    margin: 0,
    '@supports (position-area: block-end)': {
      inset: 'auto',
      marginTop: '0.5rem',
      positionAnchor: anchor,
      positionArea: `block-end span-inline-${side === 'start' ? 'end' : 'start'}`,
      positionTryFallbacks: 'flip-block, flip-inline, flip-block flip-inline',
    },
    maxHeight: 'calc(100dvh - 5rem)',
    overflowY: 'auto',
    borderRadius: '0.75rem',
    border: '1px solid light-dark(var(--neutral-200), rgb(255 255 255 / 0.1))',
    backgroundColor: 'light-dark(#fff, var(--surface-dark))',
    boxShadow: 'var(--shadow-lg)',
    color: 'inherit',
  }) satisfies Styles;

/** A choice in a menu's panel */
export const menuRow = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '1rem',
  borderRadius: '0.5rem',
  padding: '0.5rem 0.75rem',
  ...text.sm,
  fontWeight: 500,
  whiteSpace: 'nowrap',
} satisfies Styles;

/** A choice that isn't the one the page is */
export const menuChoice = {
  ...menuRow,
  ...colorTransition,
  '&:hover': { backgroundColor: 'light-dark(var(--neutral-100), rgb(255 255 255 / 0.05))' },
} satisfies Styles;
