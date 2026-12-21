import { fileURLToPath } from 'node:url';

/**
 * sharp draws words in the fonts fontconfig finds, and a server's image may have none: each letter
 * then comes out as an empty box. So what the server draws with words in it, the share cards
 * (og.ts) and the map of the shows' preview (shows-map.ts), brings its own font, the site's Inter
 * in `og-fonts`, and is drawn with it alone on every machine. Without the second setting, a Mac
 * would look among its own fonts with Core Text. Both are read once, when the process first draws
 * words, so whatever draws words calls this before it does: if one didn't and drew first, every
 * picture after it would have boxes for letters too.
 */
export function selectBundledFonts() {
  process.env.FONTCONFIG_FILE = fileURLToPath(new URL('./og-fonts/fonts.conf', import.meta.url));
  process.env.PANGOCAIRO_BACKEND = 'fontconfig';
}
