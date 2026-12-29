import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

import { html } from 'remix/html-template';
import sharp from 'sharp';

import { DRAWING_FONTS } from './drawing-fonts.ts';
import { getT, type SiteKey } from './i18n.ts';
import { LOCALES, type Locale } from './locales.ts';

// The cards a text-first section's page is shared with, in each language. They only change with
// their words or their design, so they're files the site serves, and `pnpm share-cards` draws them
// again. The server never does: it takes nothing but types from here.

const WIDTH = 1200;
const HEIGHT = 630;
/** Where the site serves them from, under `public/` */
export const CARDS_DIR = './public/og';

/** What each card says: a line over its title, its title, and the words under it. */
const CARDS = {
  shows: { eyebrow: 'shows.heading', title: 'shows.recommended', subtitle: 'shows.description' },
  history: { eyebrow: 'shows.heading', title: 'shows.historyHeading', subtitle: 'description' },
  'stats-artist': {
    eyebrow: 'entity.stats.eyebrow',
    title: 'entity.stats.artist',
    subtitle: 'entity.stats.description.artist',
  },
  'stats-venue': {
    eyebrow: 'entity.stats.eyebrow',
    title: 'entity.stats.venue',
    subtitle: 'entity.stats.description.venue',
  },
  posts: { eyebrow: 'posts.latest', title: 'posts.heading', subtitle: 'posts.description' },
  places: { eyebrow: 'title', title: 'nav.places', subtitle: 'places.description' },
  podcast: { eyebrow: 'title', title: 'nav.podcast', subtitle: 'description' },
} as const satisfies Record<string, Record<'eyebrow' | 'title' | 'subtitle', SiteKey>>;

export type ShareCard = keyof typeof CARDS;

const escapeXml = (value: string) => String(html`${value}`);

/** Splits text onto at most `maxLines` lines of roughly `maxChars` characters each. */
function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const next = current ? `${current} ${word}` : word;
    if (next.length <= maxChars || !current) {
      current = next;
    } else if (lines.length + 1 < maxLines) {
      lines.push(current);
      current = word;
    } else {
      const rest = [current, ...words.slice(i)].join(' ');
      current = rest.length > maxChars ? `${rest.slice(0, maxChars - 1).trimEnd()}…` : rest;
      break;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

function cardSvg(locale: Locale, card: ShareCard): string {
  const t = getT(locale);
  const eyebrow = t(CARDS[card].eyebrow);
  const title = t(CARDS[card].title);
  const subtitle = t(CARDS[card].subtitle);
  const mark = readFileSync('./public/favicon.png', 'base64');
  const titleLines = wrapLines(title, 24, 2);
  const subtitleLines = wrapLines(subtitle, 62, 2);
  const titleSize = titleLines.length > 1 || title.length > 18 ? 64 : 76;
  const titleStartY = titleLines.length > 1 ? 334 : 368;
  const titleStep = titleSize + 12;
  const subtitleStartY = titleStartY + (titleLines.length - 1) * titleStep + 62;
  const font = 'Inter';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">
  <rect width="${WIDTH}" height="${HEIGHT}" fill="#fafafa"/>
  <rect x="0" y="0" width="${WIDTH}" height="10" fill="#e50082"/>
  <image href="data:image/png;base64,${mark}" x="88" y="84" width="88" height="88"/>
  <text x="198" y="139" font-family="${font}" font-size="28" font-weight="800" letter-spacing="3" fill="#262626">${escapeXml(t('title').toUpperCase())}</text>
  <text x="88" y="256" font-family="${font}" font-size="22" font-weight="700" letter-spacing="2.5" fill="#c70070">${escapeXml(eyebrow.toUpperCase())}</text>
  ${titleLines
    .map(
      (line, index) =>
        `<text x="88" y="${titleStartY + index * titleStep}" font-family="${font}" font-size="${titleSize}" font-weight="900" letter-spacing="-1.2" fill="#171717">${escapeXml(line)}</text>`
    )
    .join('\n  ')}
  ${subtitleLines
    .map(
      (line, index) =>
        `<text x="88" y="${subtitleStartY + index * 38}" font-family="${font}" font-size="28" font-weight="500" fill="#525252">${escapeXml(line)}</text>`
    )
    .join('\n  ')}
  <rect x="88" y="554" width="80" height="6" rx="3" fill="#e50082"/>
</svg>`;
}

/** Every card, by its path in `CARDS_DIR` */
export const shareCards = LOCALES.flatMap((locale) =>
  (Object.keys(CARDS) as ShareCard[]).map((card) => ({
    path: `${locale}/${card}.png`,
    draw: () => {
      Object.assign(process.env, DRAWING_FONTS);
      return sharp(Buffer.from(cardSvg(locale, card)))
        .png({ compressionLevel: 9 })
        .toBuffer();
    },
  }))
);

// What `pnpm share-cards` runs, and tests don't
if (import.meta.main) {
  const files = await Promise.all(
    shareCards.map(async ({ path, draw }) => ({ file: `${CARDS_DIR}/${path}`, png: await draw() }))
  );
  // A card or a language that's gone leaves no file behind
  rmSync(CARDS_DIR, { recursive: true, force: true });
  for (const { file, png } of files) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, png);
  }
  console.log(`Drew ${files.length} share cards in web/public/og`);
}
