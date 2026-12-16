import { css } from 'remix/component';

/** The magnifying glass that stands for the site's search, in the header. */
export function SearchIcon() {
  return () => (
    <svg
      aria-hidden="true"
      mix={css({ width: '1.25rem', height: '1.25rem', flexShrink: 0 })}
      fill="none"
      stroke="currentColor"
      stroke-width={1.75}
      stroke-linecap="round"
      stroke-linejoin="round"
      viewBox="0 0 24 24"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}
