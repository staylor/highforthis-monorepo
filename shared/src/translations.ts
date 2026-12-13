import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The site, the Apple apps and the Android apps each keep their strings in their platform's own
 * format. This reads all three and says where a translation is missing, broken, or at odds with
 * another one. TRANSLATIONS.md, at the top of the repository, is the guide for whoever translates.
 */

/** A string's text: the text itself, or one text for each plural category (one, other…) */
export type Text = string | Record<string, string>;

export interface Entry {
  surface: 'web' | 'apple' | 'android';
  /** Where it is, as someone would look it up: "shows.heading", "showCount %lld", "wear play" */
  key: string;
  source: Text;
  /** Its text in each other language that has one */
  translations: Record<string, Text>;
  /** A rewording of another entry, such as the watch's shorter labels: free to differ from it */
  variant?: boolean;
  /** A rewording of some languages' text alone, which the other languages can do without */
  partial?: boolean;
}

/** English that means something else in another place, so its translations may differ */
const AMBIGUOUS = new Set([
  // A heading for statistics about shows, and a button that shows statistics
  'show stats',
  // How many videos there are, and the videos of a year
  '{} videos',
]);

const PLURAL_SUFFIX = /_(zero|one|two|few|many|other)$/;

function flatten(tree: Record<string, unknown>, prefix = '', flat: Record<string, string> = {}) {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === 'string') {
      flat[prefix + key] = value;
    } else if (value && typeof value === 'object') {
      flatten(value as Record<string, unknown>, `${prefix}${key}.`, flat);
    }
  }
  return flat;
}

/** i18next's keys as texts: `count_one` and `count_other` are the plural forms of `count`. */
function i18nextTexts(json: string): Map<string, Text> {
  const flat = flatten(JSON.parse(json));
  const texts = new Map<string, Text>();
  for (const [key, value] of Object.entries(flat)) {
    const base = key.replace(PLURAL_SUFFIX, '');
    if (base === key || !(`${base}_other` in flat)) {
      texts.set(key, value);
      continue;
    }
    const forms = (texts.get(base) ?? {}) as Record<string, string>;
    forms[key.slice(base.length + 1)] = value;
    texts.set(base, forms);
  }
  return texts;
}

/** The site's strings, from the text of the English file and of each other language's. */
export function webEntries(source: string, translated: Record<string, string>): Entry[] {
  const entries = new Map<string, Entry>();
  for (const [key, text] of i18nextTexts(source)) {
    entries.set(key, { surface: 'web', key, source: text, translations: {} });
  }
  for (const [locale, json] of Object.entries(translated)) {
    for (const [key, text] of i18nextTexts(json)) {
      // A translation of nothing has no English, which is what gives it away later
      const entry = entries.get(key) ?? { surface: 'web', key, source: '', translations: {} };
      entry.translations[locale] = text;
      entries.set(key, entry);
    }
  }
  return [...entries.values()];
}

interface StringUnit {
  stringUnit?: { state?: string; value?: string };
  variations?: { plural?: Record<string, StringUnit> };
}

function catalogText(localization: StringUnit | undefined): Text | undefined {
  const plural = localization?.variations?.plural;
  if (plural) {
    return Object.fromEntries(
      Object.entries(plural).map(([category, unit]) => [category, unit.stringUnit?.value ?? ''])
    );
  }
  return localization?.stringUnit?.value;
}

/** The Apple apps' strings, from the text of their string catalog. */
export function appleEntries(catalog: string): Entry[] {
  const { sourceLanguage, strings } = JSON.parse(catalog) as {
    sourceLanguage: string;
    strings: Record<
      string,
      { shouldTranslate?: boolean; localizations?: Record<string, StringUnit> }
    >;
  };
  const entries: Entry[] = [];
  for (const [key, { shouldTranslate, localizations = {} }] of Object.entries(strings)) {
    const source = catalogText(localizations[sourceLanguage]);
    if (shouldTranslate === false || source === undefined) {
      continue;
    }
    const translations: Record<string, Text> = {};
    for (const [locale, localization] of Object.entries(localizations)) {
      const text = catalogText(localization);
      if (locale !== sourceLanguage && text !== undefined) {
        translations[locale] = text;
      }
    }
    entries.push({ surface: 'apple', key, source, translations });
  }
  return entries;
}

function androidText(xml: string) {
  return xml
    .trim()
    .replaceAll(/\\(['"@?])/g, '$1')
    .replaceAll('\\n', '\n')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
}

/** The strings in one of Android's strings.xml files, without the ones marked untranslatable. */
export function androidTexts(xml: string): Map<string, Text> {
  const texts = new Map<string, Text>();
  const body = xml.replaceAll(/<!--[\s\S]*?-->/g, '');
  for (const [, name, attributes, text] of body.matchAll(
    /<string\s+name="([^"]+)"([^>]*)>([\s\S]*?)<\/string>/g
  )) {
    if (!attributes.includes('translatable="false"')) {
      texts.set(name, androidText(text));
    }
  }
  for (const [, name, items] of body.matchAll(
    /<plurals\s+name="([^"]+)"[^>]*>([\s\S]*?)<\/plurals>/g
  )) {
    const forms: Record<string, string> = {};
    for (const [, quantity, text] of items.matchAll(
      /<item\s+quantity="(\w+)">([\s\S]*?)<\/item>/g
    )) {
      forms[quantity] = androidText(text);
    }
    texts.set(name, forms);
  }
  return texts;
}

/** A resource folder's language, as a BCP 47 tag: `values-es` is es and `values-es-rMX` es-MX. */
export function androidLocale(folder: string) {
  const plain = /^values-([a-z]{2,3})(?:-r([A-Z]{2}))?$/.exec(folder);
  if (plain) {
    return plain[2] ? `${plain[1]}-${plain[2]}` : plain[1];
  }
  return /^values-b\+(.+)$/.exec(folder)?.[1].replaceAll('+', '-');
}

/**
 * The Android apps' strings. `modules` is each module's strings.xml files by resource folder
 * (`values`, `values-es`…). :core declares every string, and an app's own file rewords some.
 */
export function androidEntries(modules: Record<string, Record<string, string>>): Entry[] {
  const shared = androidTexts(modules.core?.values ?? '');
  const entries: Entry[] = [];
  for (const [module, folders] of Object.entries(modules)) {
    const variant = module !== 'core';
    const byName = new Map<string, Entry>();
    for (const [name, source] of androidTexts(folders.values ?? '')) {
      byName.set(name, {
        surface: 'android',
        key: `${module} ${name}`,
        source,
        translations: {},
        ...(variant && { variant }),
      });
    }
    for (const [folder, xml] of Object.entries(folders)) {
      const locale = androidLocale(folder);
      if (!locale) {
        continue;
      }
      for (const [name, text] of androidTexts(xml)) {
        // An app can reword a translation alone, when only that language's text doesn't fit
        const entry: Entry = byName.get(name) ?? {
          surface: 'android',
          key: `${module} ${name}`,
          source: (variant && shared.get(name)) || '',
          translations: {},
          variant: true,
          partial: true,
        };
        entry.translations[locale] = text;
        byName.set(name, entry);
      }
    }
    entries.push(...byName.values());
  }
  return entries;
}

const forms = (text: Text) =>
  typeof text === 'string' ? [['', text] as const] : Object.entries(text);

/** What a text fills in: i18next's {{names}} and <Tags>, and printf's %1$s, %d, %@ and %lld */
function placeholders(text: string) {
  const found = new Set<string>();
  for (const [, name] of text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) {
    found.add(`{{${name}}}`);
  }
  for (const [, tag] of text.matchAll(/<(\w+)>/g)) {
    found.add(`<${tag}>`);
  }
  let position = 0;
  for (const [, index, type] of text.matchAll(/%(?:(\d+)\$)?(lld|ld|[@dsf])/g)) {
    position += 1;
    found.add(`%${index ?? position}$${type === '@' ? 's' : type.replace(/^l+/, '')}`);
  }
  return found;
}

/** A text as it compares with another surface's: placeholders, quotes, case and spacing aside */
function comparable(text: string) {
  return text
    .replaceAll(/\{\{\s*\w+\s*\}\}|%(?:\d+\$)?(?:lld|ld|[@dsf])/g, '{}')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const list = (items: Iterable<string>) => [...items].join(', ');

/** Every language that these strings have a translation in */
export function localesOf(entries: Entry[]) {
  return [...new Set(entries.flatMap((entry) => Object.keys(entry.translations)))].sort();
}

/**
 * What is wrong with the translations, one line for each problem: a string without a
 * translation in a language its surface has others in, a translation of a string that's gone,
 * plural forms a language needs or doesn't have, a placeholder English doesn't fill in, and
 * English translated two ways.
 */
export function problems(entries: Entry[]): string[] {
  const found: string[] = [];
  // A surface owes a translation in each language it has any in: the apps can have a language
  // before the site does
  const offered = new Map<Entry['surface'], string[]>();
  for (const entry of entries) {
    if (!offered.has(entry.surface)) {
      offered.set(entry.surface, localesOf(entries.filter((e) => e.surface === entry.surface)));
    }
  }
  for (const entry of entries) {
    const where = `${entry.surface} ${entry.key}`;
    if (entry.source === '') {
      found.push(`${where}: translated, but there is no string by that name to translate`);
      continue;
    }
    const filled = new Set(forms(entry.source).flatMap(([, text]) => [...placeholders(text)]));
    for (const locale of offered.get(entry.surface) ?? []) {
      const translation = entry.translations[locale];
      if (translation === undefined) {
        if (!entry.partial) {
          found.push(`${where}: no ${locale} translation`);
        }
        continue;
      }
      if (typeof entry.source === 'string') {
        if (typeof translation !== 'string') {
          found.push(`${where}: ${locale} has plural forms, and English doesn't`);
          continue;
        }
        const missing = [...filled].filter((item) => !placeholders(translation).has(item));
        if (missing.length > 0) {
          found.push(`${where}: ${locale} leaves out ${list(missing)}`);
        }
      } else {
        const needed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
        const given = typeof translation === 'string' ? [] : Object.keys(translation);
        if (list(needed.toSorted()) !== list(given.toSorted())) {
          found.push(
            `${where}: ${locale} needs the plural forms ${list(needed)}, and has ${list(given) || 'none'}`
          );
        }
      }
      for (const [, text] of forms(translation)) {
        const extra = [...placeholders(text)].filter((item) => !filled.has(item));
        if (extra.length > 0) {
          found.push(`${where}: ${locale} has ${list(extra)}, which English doesn't fill in`);
        }
      }
    }
  }

  for (const locale of localesOf(entries)) {
    // Each English text, with every way it's translated and where
    const ways = new Map<string, Map<string, string[]>>();
    for (const entry of entries) {
      const translation = entry.translations[locale];
      if (entry.variant || translation === undefined) {
        continue;
      }
      for (const [category, text] of forms(entry.source)) {
        const translated = typeof translation === 'string' ? translation : translation[category];
        const english = comparable(text);
        if (translated === undefined || typeof translation !== typeof entry.source) {
          continue;
        }
        if (AMBIGUOUS.has(english)) {
          continue;
        }
        const byTranslation = ways.get(english) ?? new Map<string, string[]>();
        const places = byTranslation.get(comparable(translated)) ?? [];
        places.push(`${entry.surface} ${entry.key}`);
        byTranslation.set(comparable(translated), places);
        ways.set(english, byTranslation);
      }
    }
    for (const [english, byTranslation] of ways) {
      if (byTranslation.size > 1) {
        const each = [...byTranslation].map(([text, places]) => `"${text}" (${list(places)})`);
        found.push(
          `"${english}" is translated ${byTranslation.size} ways in ${locale}: ${each.join(' and ')}`
        );
      }
    }
  }
  return found;
}

const read = (path: string) => readFileSync(path, 'utf8');

/** Every surface's strings, read from a checkout of the repository. */
export function repositoryEntries(root: string): Entry[] {
  const web = join(root, 'web/app/lib');
  const translated: Record<string, string> = {};
  for (const file of readdirSync(web)) {
    const locale = /^strings\.([\w-]+)\.json$/.exec(file)?.[1];
    if (locale && locale !== 'en') {
      translated[locale] = read(join(web, file));
    }
  }

  const android = join(root, 'android');
  const modules: Record<string, Record<string, string>> = {};
  for (const module of readdirSync(android)) {
    const resources = join(android, module, 'src/main/res');
    if (!existsSync(resources)) {
      continue;
    }
    for (const folder of readdirSync(resources)) {
      const strings = join(resources, folder, 'strings.xml');
      if (folder.startsWith('values') && existsSync(strings)) {
        modules[module] = { ...modules[module], [folder]: read(strings) };
      }
    }
  }

  return [
    ...webEntries(read(join(web, 'strings.en.json')), translated),
    ...appleEntries(read(join(root, 'apple/HighForThis/Localizable.xcstrings'))),
    ...androidEntries(modules),
  ];
}
