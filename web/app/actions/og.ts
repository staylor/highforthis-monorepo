import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getT } from '#/lib/i18n.ts';
import { LOCALES, type Locale } from '#/lib/locales.ts';

export type OgCard = 'shows' | 'history' | 'stats-artist' | 'stats-venue' | 'posts' | 'podcast';

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const CARDS = new Set<OgCard>([
  'shows',
  'history',
  'stats-artist',
  'stats-venue',
  'posts',
  'podcast',
]);

let markBase64: string | undefined;
function brandMark(): string {
  markBase64 ??= readFileSync('./public/favicon.png').toString('base64');
  return markBase64;
}

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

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

function cardCopy(locale: Locale, card: OgCard) {
  const t = getT(locale);
  const brand = t('title');
  switch (card) {
    case 'shows':
      return {
        brand,
        eyebrow: t('shows.heading'),
        title: t('shows.recommended'),
        subtitle: t('shows.description'),
      };
    case 'history':
      return {
        brand,
        eyebrow: t('shows.heading'),
        title: t('shows.historyHeading'),
        subtitle: t('description'),
      };
    case 'stats-artist':
      return {
        brand,
        eyebrow: t('entity.stats.eyebrow'),
        title: t('entity.stats.artist'),
        subtitle: t('entity.stats.description.artist'),
      };
    case 'stats-venue':
      return {
        brand,
        eyebrow: t('entity.stats.eyebrow'),
        title: t('entity.stats.venue'),
        subtitle: t('entity.stats.description.venue'),
      };
    case 'posts':
      return {
        brand,
        eyebrow: t('posts.latest'),
        title: t('posts.heading'),
        subtitle: t('posts.description'),
      };
    case 'podcast':
      return {
        brand,
        eyebrow: brand,
        title: t('nav.podcast'),
        subtitle: t('description'),
      };
  }
}

function cardSvg(locale: Locale, card: OgCard): string {
  const { brand, eyebrow, title, subtitle } = cardCopy(locale, card);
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
  <image href="data:image/png;base64,${brandMark()}" x="88" y="84" width="88" height="88"/>
  <text x="198" y="139" font-family="${font}" font-size="28" font-weight="800" letter-spacing="3" fill="#262626">${escapeXml(brand.toUpperCase())}</text>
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

/**
 * sharp draws a card's words in the fonts fontconfig finds, and a server's image may have none: each
 * letter then comes out as an empty box. So the cards bring their own, the site's Inter in
 * `og-fonts`, and are drawn with it alone on every machine. Without the second setting, a Mac
 * would look among its own fonts with Core Text. Both are read when the first words are drawn.
 */
function useCardFonts() {
  process.env.FONTCONFIG_FILE = fileURLToPath(new URL('./og-fonts/fonts.conf', import.meta.url));
  process.env.PANGOCAIRO_BACKEND = 'fontconfig';
}

// Up to 18 small PNGs (6 cards × 3 languages), rendered on first request and reused in memory.
const renderedCards = new Map<string, Promise<Uint8Array>>();

export function parseOgParams(
  localeParam: string,
  cardParam: string
): { locale: Locale; card: OgCard } | null {
  if (!(LOCALES as readonly string[]).includes(localeParam)) {
    return null;
  }
  const name = cardParam as OgCard;
  if (!CARDS.has(name)) {
    return null;
  }
  return { locale: localeParam as Locale, card: name };
}

export async function renderOgCard(locale: Locale, card: OgCard): Promise<Uint8Array> {
  const key = `${locale}:${card}`;
  let pending = renderedCards.get(key);
  if (!pending) {
    pending = (async () => {
      useCardFonts();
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
