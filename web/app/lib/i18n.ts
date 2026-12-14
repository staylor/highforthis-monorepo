import { readFileSync } from 'node:fs';

import {
  catalog,
  typeset,
  type CatalogText as Text,
  type SiteKey,
} from '@highforthis/shared/strings';

import { DEFAULT_LOCALE, FORMATS, LOCALES, type Locale } from './locales.ts';

export type { SiteKey };
export type SiteTFunction = (key: SiteKey, values?: Record<string, unknown>) => string;
export type TFunction = (key: string, values?: Record<string, unknown>) => string;

type Entry = Record<string, unknown>;

const PLACEHOLDER = /\{\s*(\w+)\s*(?:,\s*(\w+)\s*)?\}/g;
const ADMIN_PLACEHOLDER = /\{\{\s*(\w+)\s*(?:,\s*(\w+)\s*)?\}\}/g;

/** Which placeholders of a catalog entry are whole numbers, as its English says */
function numberArgs(source: Text): Set<string> {
  const numbers = new Set<string>();
  const samples = typeof source === 'string' ? [source] : Object.values(source);
  for (const text of samples) {
    for (const [, name, type] of text.matchAll(PLACEHOLDER)) {
      if (type === 'number' || (typeof source !== 'string' && name === 'count')) {
        numbers.add(name);
      }
    }
  }
  return numbers;
}

interface Compiled {
  text: Text;
  numbers: Set<string>;
}

const apps = catalog.apps as Record<string, Entry>;
const web = catalog.web as Record<SiteKey, Entry>;

const siteTranslators = Object.fromEntries(
  LOCALES.map((locale) => {
    const plurals = new Intl.PluralRules(FORMATS[locale]);
    const numbers = new Intl.NumberFormat(FORMATS[locale]);
    const entries = new Map<SiteKey, Compiled>();
    for (const [key, raw] of Object.entries(web) as [SiteKey, Entry][]) {
      const entry = typeof raw.sameAs === 'string' ? apps[raw.sameAs] : raw;
      const source = entry[DEFAULT_LOCALE] as Text;
      const localized = typeset(locale, (entry[locale] ?? source) as Text);
      entries.set(key, { text: localized, numbers: numberArgs(source) });
    }
    const t: SiteTFunction = (key, values) => {
      const entry = entries.get(key);
      if (!entry) {
        return key;
      }
      const template =
        typeof entry.text === 'string'
          ? entry.text
          : (entry.text[plurals.select(Number(values?.count ?? 0))] ?? entry.text.other);
      if (!values) {
        return template;
      }
      return template.replaceAll(PLACEHOLDER, (match, name: string, type?: string) => {
        const value = values[name];
        if (value === undefined || value === null) {
          return match;
        }
        return (type === 'number' || entry.numbers.has(name)) && typeof value === 'number'
          ? numbers.format(value)
          : String(value);
      });
    };
    return [locale, t];
  })
) as Record<Locale, SiteTFunction>;

export function getT(locale: Locale = DEFAULT_LOCALE): SiteTFunction {
  return siteTranslators[locale];
}

let adminTranslator: TFunction | undefined;

/** Admin strings load on first use, so public pages never read them. */
export function getAdminT(): TFunction {
  if (adminTranslator) {
    return adminTranslator;
  }
  const tree: Record<string, unknown> = JSON.parse(
    readFileSync(new URL('./admin/strings.en.json', import.meta.url), 'utf8')
  );
  const plurals = new Intl.PluralRules(FORMATS.en);
  const numbers = new Intl.NumberFormat(FORMATS.en);
  const lookup = (key: string): string | undefined => {
    let node: unknown = tree;
    for (const part of key.split('.')) {
      if (typeof node !== 'object' || node === null) {
        return undefined;
      }
      node = (node as Record<string, unknown>)[part];
    }
    return typeof node === 'string' ? node : undefined;
  };
  adminTranslator = (key, values) => {
    let template = lookup(key);
    if (template === undefined && values && typeof values.count === 'number') {
      const form =
        values.count === 0 && lookup(`${key}_zero`) !== undefined
          ? 'zero'
          : plurals.select(values.count);
      template = lookup(`${key}_${form}`) ?? lookup(`${key}_other`);
    }
    if (template === undefined) {
      return key;
    }
    return values
      ? template.replaceAll(ADMIN_PLACEHOLDER, (match, name: string, type?: string) => {
          const value = values[name];
          if (value === undefined || value === null) {
            return match;
          }
          return type === 'number' && typeof value === 'number'
            ? numbers.format(value)
            : String(value);
        })
      : template;
  };
  return adminTranslator;
}
