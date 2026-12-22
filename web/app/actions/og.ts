import { readFileSync } from 'node:fs';

import { html } from 'remix/html-template';

import { getT, type SiteKey } from '#/lib/i18n.ts';
import { LOCALES, type Locale } from '#/lib/locales.ts';

import { selectBundledFonts } from './fonts.ts';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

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
  podcast: { eyebrow: 'title', title: 'nav.podcast', subtitle: 'description' },
} as const satisfies Record<string, Record<'eyebrow' | 'title' | 'subtitle', SiteKey>>;

export type OgCard = keyof typeof CARDS;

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

function cardSvg(locale: Locale, card: OgCard): string {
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

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
  <rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="#fafafa"/>
  <rect x="0" y="0" width="${OG_WIDTH}" height="10" fill="#e50082"/>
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

// Up to 18 small PNGs (6 cards × 3 languages), rendered on first request and reused in memory.
const renderedCards = new Map<string, Promise<Uint8Array>>();

export function parseOgParams(locale: string, card: string) {
  return (LOCALES as readonly string[]).includes(locale) && Object.hasOwn(CARDS, card)
    ? { locale: locale as Locale, card: card as OgCard }
    : null;
}

export async function renderOgCard(locale: Locale, card: OgCard): Promise<Uint8Array> {
  const key = `${locale}:${card}`;
  let pending = renderedCards.get(key);
  if (!pending) {
    pending = (async () => {
      selectBundledFonts();
      // Loaded lazily so idle processes and non-image tests don't pull libvips into memory
      const { default: sharp } = await import('sharp');
      const png = await sharp(Buffer.from(cardSvg(locale, card)))
        .png({ compressionLevel: 9 })
        .toBuffer();
      return new Uint8Array(png);
    })();
    pending.catch(() => renderedCards.delete(key));
    renderedCards.set(key, pending);
  }
  return pending;
}
