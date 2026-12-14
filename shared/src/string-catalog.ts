/**
 * The site's and the apps' strings are written once, in shared/strings/catalog.json, and the file
 * each platform reads is generated from it: i18next's JSON for the site, a string catalog for the
 * Apple apps and strings.xml for the Android ones. `pnpm strings` writes them, and they are
 * committed, so no platform's build needs this. TRANSLATIONS.md has how a string is written.
 */

/** A text, or one for each plural form its language has (one, other…), chosen by `{count}` */
type Text = string | Record<string, string>;

// An entry has a text under each language's code, and beside them the few fields that say where
// it goes. It's read from JSON that people write, so nothing about it is taken on trust.
type Entry = Record<string, unknown>;

export interface Catalog {
  /**
   * Each language's code, and the locale whose dates, times and numbers it follows: `"es": "es-MX"`.
   * The first is the one the strings are written in.
   */
  languages: Record<string, string>;
  /**
   * The apps' strings. A string's id is its key in the Apple apps' catalog, and in snake case its
   * name in the Android apps' resources: `showHistoryTitle` is `show_history_title`.
   */
  apps: Record<string, Entry>;
  /** The site's strings, by their i18next key: `shows.heading` */
  web: Record<string, Entry>;
}

const codes = (catalog: Catalog) => Object.keys(catalog.languages);

/** The Android apps, which can each reword a string that :core has for all three */
const ANDROID_APPS = ['app', 'wear', 'tv'];
const APP_FIELDS = ['note', 'translate', 'apple', 'android', 'reword'];
const WEB_FIELDS = ['translate'];
/** The plural forms there are, in the order CLDR lists them */
const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];
/** English that means something else in another place, so its translations may differ */
const AMBIGUOUS = new Set([
  // How many videos there are, and the videos of a year
  '{} videos',
]);

const isText = (value: unknown): value is Text =>
  typeof value === 'string' ||
  (typeof value === 'object' &&
    value !== null &&
    Object.values(value).every((form) => typeof form === 'string'));

const textIn = (entry: Entry, language: string) =>
  isText(entry[language]) ? entry[language] : undefined;

// French sets a space before : ; ! ? % and », and after «, that a line doesn't break at. A
// translator writes a plain space there, and the files get the one that holds.
const NO_BREAK = String.fromCharCode(0xa0);
const TYPESET: Record<string, (text: string) => string> = {
  fr: (text) => text.replaceAll(/ (?=[:;!?%»])/g, NO_BREAK).replaceAll(/(?<=«) /g, NO_BREAK),
};

/** A string's text in a language as that language's files have it, set as the language sets type */
function written(entry: Entry, language: string): Text | undefined {
  const text = textIn(entry, language);
  const typeset = TYPESET[language.split('-')[0]];
  if (text === undefined || !typeset) {
    return text;
  }
  return typeof text === 'string'
    ? typeset(text)
    : Object.fromEntries(Object.entries(text).map(([form, each]) => [form, typeset(each)]));
}

/** A text's forms, a text that isn't plural as its one form, in CLDR's order */
function forms(text: Text): [form: string, text: string][] {
  if (typeof text === 'string') {
    return [['other', text]];
  }
  return FORMS.filter((form) => form in text).map((form) => [form, text[form]]);
}

// --- Placeholders. A text names what is filled into it: "{date} · {show}". One that is a whole
// number says so, "{rank, number}", as a plural text's {count} always is.

interface Argument {
  name: string;
  number: boolean;
}

const PLACEHOLDER = /\{\s*(\w+)\s*(?:,\s*(\w+)\s*)?\}/g;

/** What a string is given to fill in, in the order its English has them */
function argumentsOf(source: Text): Argument[] {
  const found = new Map<string, Argument>();
  for (const [, text] of forms(source).toReversed()) {
    for (const [, name, type] of text.matchAll(PLACEHOLDER)) {
      const number = type === 'number' || (typeof source !== 'string' && name === 'count');
      found.set(name, { name, number: number || found.get(name)?.number === true });
    }
  }
  return [...found.values()];
}

/** A text with its literal stretches and its placeholders each written a platform's way */
function render(
  text: string,
  literal: (text: string) => string,
  placeholder: (name: string) => string
) {
  let rendered = '';
  let end = 0;
  for (const match of text.matchAll(PLACEHOLDER)) {
    rendered += literal(text.slice(end, match.index)) + placeholder(match[1]);
    end = match.index + match[0].length;
  }
  return rendered + literal(text.slice(end));
}

/** A format string's specifier for one of its arguments, numbered when there is more than one */
function specifier(args: Argument[], name: string, types: { text: string; number: string }) {
  const index = args.findIndex((argument) => argument.name === name);
  const type = args[index]?.number ? types.number : types.text;
  return { index: index + 1, type };
}

// A text that takes arguments is a format string, where a percent sign is written twice
const percent = (args: Argument[]) => (text: string) =>
  args.length > 0 ? text.replaceAll('%', '%%') : text;

// --- The site: i18next's JSON, a file to a language

const webText = (text: string) =>
  render(
    text,
    (literal) => literal,
    (name) => `{{${name}}}`
  );

/** A site string's texts: its own, or those of the app string it's the same as */
function webSource(catalog: Catalog, entry: Entry): Entry {
  return typeof entry.sameAs === 'string' ? (catalog.apps[entry.sameAs] ?? {}) : entry;
}

function webFile(catalog: Catalog, language: string) {
  const tree: Record<string, unknown> = {};
  const set = (key: string, value: string) => {
    const path = key.split('.');
    let node = tree;
    for (const part of path.slice(0, -1)) {
      node[part] ??= {};
      node = node[part] as Record<string, unknown>;
    }
    node[path.at(-1) ?? key] = value;
  };
  for (const [key, entry] of Object.entries(catalog.web)) {
    const text = written(webSource(catalog, entry), language);
    if (typeof text === 'string') {
      set(key, webText(text));
    } else if (text) {
      // i18next keeps each plural form under the key with the form after it: count_one
      for (const [form, each] of forms(text)) {
        set(`${key}_${form}`, webText(each));
      }
    }
  }
  return `${JSON.stringify(tree, null, 2)}\n`;
}

// --- The Apple apps: one string catalog, with every language in it

function appleText(text: string, args: Argument[]) {
  return render(text, percent(args), (name) => {
    const { index, type } = specifier(args, name, { text: '@', number: 'lld' });
    return args.length > 1 ? `%${index}$${type}` : `%${type}`;
  });
}

/** JSON as Xcode writes a string catalog: keys in order, and a space each side of a colon */
function xcodeJson(value: unknown, indent = ''): string {
  if (typeof value !== 'object' || value === null) {
    return JSON.stringify(value);
  }
  const inner = `${indent}  `;
  const fields = Object.entries(value).map(
    ([key, field]) => `${inner}${JSON.stringify(key)} : ${xcodeJson(field, inner)}`
  );
  return `{\n${fields.join(',\n')}\n${indent}}`;
}

const byName = ([a]: [string, unknown], [b]: [string, unknown]) =>
  a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true }) || (a < b ? -1 : 1);

function appleFile(catalog: Catalog) {
  const languages = codes(catalog);
  const [source] = languages;
  const strings: [string, unknown][] = [];
  for (const [id, entry] of Object.entries(catalog.apps)) {
    const english = textIn(entry, source);
    if (entry.apple === false || !english) {
      continue;
    }
    const args = argumentsOf(english);
    const unit = (text: string) => ({
      stringUnit: { state: 'translated', value: appleText(text, args) },
    });
    const localizations: Record<string, unknown> = {};
    for (const language of languages.toSorted()) {
      const text = written(entry, language);
      if (typeof text === 'string') {
        localizations[language] = unit(text);
      } else if (text) {
        const plural = Object.fromEntries(
          forms(text)
            .map(([form, each]): [string, unknown] => [form, unit(each)])
            .toSorted(byName)
        );
        localizations[language] = { variations: { plural } };
      }
    }
    // A string that takes arguments has their types in its key, which Swift reads them from
    const name = typeof entry.apple === 'string' ? entry.apple : id;
    const key = [name, ...args.map(({ number }) => (number ? '%lld' : '%@'))].join(' ');
    strings.push([
      key,
      {
        ...(typeof entry.note === 'string' ? { comment: entry.note } : {}),
        extractionState: 'manual',
        localizations,
        ...(entry.translate === false ? { shouldTranslate: false } : {}),
      },
    ]);
  }
  const file = {
    sourceLanguage: source,
    strings: Object.fromEntries(strings.toSorted(byName)),
    version: '1.0',
  };
  return `${xcodeJson(file)}\n`;
}

/** The Xcode project, which lists the apps' languages for its own editor to show */
const APPLE_PROJECT = 'apple/HighForThis.xcodeproj/project.pbxproj';

/**
 * An Xcode project's file with the catalog's languages as the ones it lists. Xcode builds every
 * language a string catalog has, listed or not, so this is for whoever opens the project.
 */
function appleProject(project: string, languages: string[]) {
  const [source, ...others] = languages;
  const list = /^(\t+)knownRegions = \([^)]*\);$/m;
  if (!list.test(project)) {
    throw new Error(`${APPLE_PROJECT} has no knownRegions to list the languages in`);
  }
  // A project file quotes a value that isn't a plain word: "pt-BR"
  const written = (region: string) => (/^\w+$/.test(region) ? region : JSON.stringify(region));
  return project.replace(list, (_, indent: string) =>
    [
      `${indent}knownRegions = (`,
      ...[source, 'Base', ...others].map((region) => `${indent}\t${written(region)},`),
      `${indent});`,
    ].join('\n')
  );
}

// --- The Android apps: a strings.xml to a module and a language

const snakeCase = (id: string) => id.replaceAll(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

const androidName = (id: string, entry: Entry) =>
  typeof entry.android === 'string' ? entry.android : snakeCase(id);

/** A language's resource folder: `values-es`, `values-pt-rBR`, and `values` for the source's */
function androidFolder(language: string, source: string) {
  if (language === source) {
    return 'values';
  }
  const [code, region] = language.split('-');
  return region ? `values-${code}-r${region}` : `values-${code}`;
}

function androidText(text: string, args: Argument[]) {
  const escaped = (literal: string) =>
    percent(args)(literal)
      .replaceAll('\\', '\\\\')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll(/['"]/g, '\\$&')
      .replaceAll('\n', '\\n');
  const rendered = render(text, escaped, (name) => {
    const { index, type } = specifier(args, name, { text: 's', number: 'd' });
    return `%${index}$${type}`;
  });
  // A resource that starts with @ or ? would be read as a reference to another one
  return rendered.replace(/^[@?]/, '\\$&');
}

const ANDROID_HEADER = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<!-- Generated from shared/strings/catalog.json by `pnpm strings`. Edit the catalog, not this file. -->',
];

function androidFile(catalog: Catalog, module: string, language: string) {
  const [source] = codes(catalog);
  const lines: string[] = [];
  for (const [id, entry] of Object.entries(catalog.apps)) {
    const english = textIn(entry, source);
    if (entry.android === false || !english) {
      continue;
    }
    // :core has every string, and an app only the ones it rewords
    const reword = (entry.reword ?? {}) as Record<string, Entry>;
    const texts = module === 'core' ? entry : reword[module];
    const text = texts && written(texts, language);
    if (!text) {
      continue;
    }
    const args = argumentsOf(english);
    const name = androidName(id, entry);
    if (typeof text === 'string') {
      const attributes = entry.translate === false ? ' translatable="false"' : '';
      lines.push(`    <string name="${name}"${attributes}>${androidText(text, args)}</string>`);
    } else {
      lines.push(
        ...(lines.length > 0 ? [''] : []),
        `    <plurals name="${name}">`,
        ...forms(text).map(
          ([form, each]) => `        <item quantity="${form}">${androidText(each, args)}</item>`
        ),
        '    </plurals>'
      );
    }
  }
  if (lines.length === 0) {
    return undefined;
  }
  return [...ANDROID_HEADER, '<resources>', ...lines, '</resources>', ''].join('\n');
}

const ANDROID_LANGUAGES = 'android/core/src/main/res/xml/locales_config.xml';

/**
 * The languages the Android apps are in. Android lists them as an app's choices in its own
 * settings (`android:localeConfig`), and the apps list them as theirs (`AppLanguage`).
 */
function androidLanguages(languages: string[]) {
  return [
    ...ANDROID_HEADER,
    '<locale-config xmlns:android="http://schemas.android.com/apk/res/android">',
    ...languages.map((language) => `    <locale android:name="${language}" />`),
    '</locale-config>',
    '',
  ].join('\n');
}

/**
 * Every file the catalog makes, by its path in the repository. Given a way to read the
 * repository's files, the Xcode project is one of them, with the catalog's languages listed.
 */
export function generate(catalog: Catalog, read?: (path: string) => string): Map<string, string> {
  const languages = codes(catalog);
  const [source] = languages;
  const files = new Map<string, string>();
  if (read) {
    files.set(APPLE_PROJECT, appleProject(read(APPLE_PROJECT), languages));
  }
  for (const language of languages) {
    files.set(`web/app/lib/strings.${language}.json`, webFile(catalog, language));
  }
  files.set('apple/HighForThis/Localizable.xcstrings', appleFile(catalog));
  for (const module of ['core', ...ANDROID_APPS]) {
    for (const language of languages) {
      const file = androidFile(catalog, module, language);
      if (file) {
        const folder = androidFolder(language, source);
        files.set(`android/${module}/src/main/res/${folder}/strings.xml`, file);
      }
    }
  }
  files.set(ANDROID_LANGUAGES, androidLanguages(languages));
  return files;
}

/**
 * Generated strings files in the repository that the catalog no longer makes: for a language that
 * was removed, or an Android app that no longer rewords anything.
 */
export function orphanPaths(
  files: Map<string, string>,
  listDir: (dir: string) => string[]
): string[] {
  const found: string[] = [];
  for (const name of listDir('web/app/lib')) {
    if (/^strings\..+\.json$/.test(name)) {
      found.push(`web/app/lib/${name}`);
    }
  }
  for (const module of ['core', ...ANDROID_APPS]) {
    const res = `android/${module}/src/main/res`;
    for (const folder of listDir(res)) {
      if (/^values(-.+)?$/.test(folder) && listDir(`${res}/${folder}`).includes('strings.xml')) {
        found.push(`${res}/${folder}/strings.xml`);
      }
    }
  }
  return found.filter((path) => !files.has(path)).toSorted();
}

// --- What is wrong with a catalog

const list = (items: Iterable<string>) => [...items].join(', ');

/** The tags a site string marks its text up with: <Bold>, <strong> */
const tagsOf = (text: string) =>
  list(Array.from(text.matchAll(/<\/?\w+>/g), ([tag]) => tag).toSorted());

/** A text as it compares with another: what it fills in, quotes, case and spacing aside */
const comparable = (text: string) =>
  text
    .replaceAll(PLACEHOLDER, '{}')
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/\s+/g, ' ')
    .trim()
    .toLowerCase();

function isFormatLocale(language: string, format: unknown) {
  if (typeof format !== 'string') {
    return false;
  }
  try {
    const code = new Intl.Locale(language);
    const locale = new Intl.Locale(format);
    return (
      locale.language === code.language &&
      Boolean(locale.region) &&
      (!code.region || locale.region === code.region) &&
      Intl.DateTimeFormat.supportedLocalesOf(format)[0] === format
    );
  } catch {
    return false;
  }
}

/** What is wrong with one string's texts, each as a line that starts with where it is */
function textProblems(catalog: Catalog, where: string, entry: Entry, source: Text): string[] {
  const found: string[] = [];
  const allLanguages = codes(catalog);
  const [sourceLanguage, ...others] = allLanguages;
  const filled = new Set(argumentsOf(source).map(({ name }) => name));
  const tags = tagsOf(forms(source)[0][1]);
  const languages = entry.translate === false ? [sourceLanguage] : allLanguages;
  for (const language of others.filter((other) => !languages.includes(other))) {
    if (entry[language] !== undefined) {
      found.push(`${where}: has ${language}, and isn't to be translated`);
    }
  }
  for (const language of languages) {
    const text = textIn(entry, language);
    if (text === undefined) {
      found.push(`${where}: no ${language}`);
      continue;
    }
    if (typeof text !== typeof source) {
      found.push(`${where}: ${language} and ${sourceLanguage} aren't both plural`);
      continue;
    }
    if (typeof text !== 'string') {
      const needed = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
      if (list(needed.toSorted()) !== list(Object.keys(text).toSorted())) {
        found.push(`${where}: ${language} needs the plural forms ${list(needed)}`);
      }
    }
    for (const [form, each] of forms(text)) {
      const at =
        typeof text === 'string' ? `${where}: ${language}` : `${where}: ${language} ${form}`;
      if (/[{}]/.test(each.replaceAll(PLACEHOLDER, ''))) {
        found.push(`${at} has a brace that isn't a placeholder's`);
      }
      for (const [, name, type] of each.matchAll(PLACEHOLDER)) {
        if (type !== undefined && type !== 'number') {
          found.push(`${at} has {${name}, ${type}}: a placeholder is text or a number`);
        }
      }
      const named = new Set(Array.from(each.matchAll(PLACEHOLDER), ([, name]) => name));
      const extra = [...named].filter((name) => !filled.has(name));
      // One form of a plural can do without the number: "un concierto"
      const missing =
        typeof text === 'string' ? [...filled].filter((name) => !named.has(name)) : [];
      if (extra.length > 0) {
        found.push(`${at} fills in ${list(extra)}, which ${sourceLanguage} doesn't`);
      }
      if (missing.length > 0) {
        found.push(`${at} leaves out ${list(missing)}`);
      }
      if (tagsOf(each) !== tags) {
        found.push(`${at} has the tags ${tagsOf(each) || 'none'}, not ${tags || 'none'}`);
      }
      if (each !== each.trim() || each === '') {
        found.push(`${at} is empty, or starts or ends with a space`);
      }
    }
  }
  return found;
}

/**
 * Where one English text is translated two ways. "Load More" is one string wherever it is, on the
 * site or in an app, so it has one translation: case, spacing and what it fills in aside. An
 * Android app's rewording of a string is free to differ from it.
 */
function inconsistencies(catalog: Catalog): string[] {
  const [sourceLanguage, ...others] = codes(catalog);
  const entries = [
    ...Object.entries(catalog.apps).map(([id, entry]) => [`apps.${id}`, entry] as const),
    ...Object.entries(catalog.web).map(([key, entry]) => [`web.${key}`, entry] as const),
  ];
  const found: string[] = [];
  for (const language of others) {
    // Each English text, with every way it's translated and where
    const ways = new Map<string, Map<string, string[]>>();
    for (const [where, entry] of entries) {
      const source = textIn(entry, sourceLanguage);
      const translation = textIn(entry, language);
      if (source === undefined || translation === undefined) {
        continue;
      }
      for (const [form, english] of forms(source)) {
        const translated = typeof translation === 'string' ? translation : translation[form];
        if (typeof translation !== typeof source || translated === undefined) {
          continue;
        }
        if (AMBIGUOUS.has(comparable(english))) {
          continue;
        }
        const byTranslation = ways.get(comparable(english)) ?? new Map<string, string[]>();
        const places = byTranslation.get(comparable(translated)) ?? [];
        byTranslation.set(comparable(translated), [...places, where]);
        ways.set(comparable(english), byTranslation);
      }
    }
    for (const [english, byTranslation] of ways) {
      if (byTranslation.size > 1) {
        const each = [...byTranslation].map(([text, places]) => `"${text}" (${list(places)})`);
        found.push(
          `"${english}" is translated ${byTranslation.size} ways in ${language}: ${each.join(' and ')}`
        );
      }
    }
  }
  return found;
}

/**
 * What is wrong with a catalog, one line for each problem: a string without a text in one of the
 * languages, plural forms a language needs or doesn't have, a placeholder English doesn't fill
 * in, a name two strings share, a field that isn't one, and English translated two ways.
 */
export function problems(catalog: Catalog): string[] {
  const languages = codes(catalog);
  if (languages.length === 0) {
    return ['languages: has no languages'];
  }
  const found: string[] = [];
  for (const [language, format] of Object.entries(catalog.languages)) {
    if (!isFormatLocale(language, format)) {
      found.push(
        `languages.${language}: ${String(format)} isn't a locale with a region for ${language}`
      );
    }
  }
  const [sourceLanguage] = languages;
  const names = new Map<string, string>();
  const claim = (name: string, where: string) => {
    const other = names.get(name);
    if (other) {
      found.push(`${where}: ${name} is also ${other}'s`);
    }
    names.set(name, where);
  };

  for (const [id, entry] of Object.entries(catalog.apps)) {
    const where = `apps.${id}`;
    if (!/^[a-z][A-Za-z0-9]*$/.test(id)) {
      found.push(`${where}: an app string's id is in camel case`);
    }
    const unknown = Object.keys(entry).filter(
      (field) => !languages.includes(field) && !APP_FIELDS.includes(field)
    );
    if (unknown.length > 0) {
      found.push(`${where}: ${list(unknown)} isn't a language or a field`);
    }
    const source = textIn(entry, sourceLanguage);
    if (source === undefined) {
      found.push(`${where}: no ${sourceLanguage}`);
      continue;
    }
    found.push(...textProblems(catalog, where, entry, source));
    if (entry.apple === false && entry.android === false) {
      found.push(`${where}: is in neither the Apple apps nor the Android ones`);
    }
    if (entry.apple !== false) {
      claim(`Apple's ${typeof entry.apple === 'string' ? entry.apple : id}`, where);
    }
    if (entry.android !== false) {
      claim(`Android's ${androidName(id, entry)}`, where);
    }
    for (const [module, texts] of Object.entries((entry.reword ?? {}) as Record<string, Entry>)) {
      if (!ANDROID_APPS.includes(module) || entry.android === false) {
        found.push(`${where}: ${module} isn't an Android app that can reword it`);
        continue;
      }
      // The same arguments as the string it rewords, which is what the code passes
      const reworded = { ...texts, translate: entry.translate };
      found.push(...textProblems(catalog, `${where} on ${module}`, reworded, source));
    }
  }

  const keys = Object.keys(catalog.web);
  for (const [key, entry] of Object.entries(catalog.web)) {
    const where = `web.${key}`;
    if (!/^[A-Za-z]\w*(\.[A-Za-z]\w*)*$/.test(key)) {
      found.push(`${where}: a site string's key is words with dots between them`);
    }
    if (keys.some((other) => other.startsWith(`${key}.`))) {
      found.push(`${where}: is a string, and other strings are under it`);
    }
    if ('sameAs' in entry) {
      const twin = typeof entry.sameAs === 'string' ? catalog.apps[entry.sameAs] : undefined;
      if (!twin || twin.translate === false) {
        found.push(`${where}: ${String(entry.sameAs)} isn't an app string it can be the same as`);
      }
      if (Object.keys(entry).length > 1) {
        found.push(`${where}: is the same as an app string, and has texts of its own`);
      }
      continue;
    }
    const unknown = Object.keys(entry).filter(
      (field) => !languages.includes(field) && !WEB_FIELDS.includes(field)
    );
    if (unknown.length > 0) {
      found.push(`${where}: ${list(unknown)} isn't a language or a field`);
    }
    const source = textIn(entry, sourceLanguage);
    if (source === undefined) {
      found.push(`${where}: no ${sourceLanguage}`);
      continue;
    }
    found.push(...textProblems(catalog, where, entry, source));
  }
  return [...found, ...inconsistencies(catalog)];
}
