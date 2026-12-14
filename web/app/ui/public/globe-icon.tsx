import { css } from 'remix/component';

/** The globe that stands for the site's languages: the header's button, and their list in the phone's menu. */
export function GlobeIcon() {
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
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.5 3.75 5.5 3.75 9s-1.25 6.5-3.75 9c-2.5-2.5-3.75-5.5-3.75-9S9.5 5.5 12 3Z" />
    </svg>
  );
}
