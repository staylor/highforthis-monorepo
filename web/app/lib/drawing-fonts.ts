import { fileURLToPath } from 'node:url';

/**
 * What makes sharp draw words in the site's own Inter (`og-fonts`), and in it alone, on every
 * machine. It otherwise takes the fonts fontconfig finds, and a server's image may have none: each
 * letter then comes out as an empty box. Without the second setting, a Mac would look among its own
 * fonts with Core Text. Both go in the environment, and are read once, when the process first draws
 * words.
 */
export const DRAWING_FONTS = {
  FONTCONFIG_FILE: fileURLToPath(new URL('../actions/og-fonts/fonts.conf', import.meta.url)),
  PANGOCAIRO_BACKEND: 'fontconfig',
};
