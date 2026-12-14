import { readFileSync } from 'node:fs';

import type catalogJson from '@highforthis/shared/strings/catalog.json';

export type StringCatalog = typeof catalogJson;
export type SiteKey = keyof StringCatalog['web'];

/** A text, or one for each plural form its language has (one, other…), chosen by `{count}` */
export type CatalogText = string | Record<string, string>;

export const catalog: StringCatalog = JSON.parse(
  readFileSync(new URL('../strings/catalog.json', import.meta.url), 'utf8')
);

// French sets a space before : ; ! ? % and », and after «, that a line doesn't break at. A
// translator writes a plain space there, and the site and generated files get the one that holds.
const NO_BREAK = String.fromCharCode(0xa0);
const TYPESET: Record<string, (text: string) => string> = {
  fr: (text) => text.replaceAll(/ (?=[:;!?%»])/g, NO_BREAK).replaceAll(/(?<=«) /g, NO_BREAK),
};

/** A string's text in a language with that language's non-breaking spaces applied */
export function typeset<T extends CatalogText>(language: string, text: T): T {
  const space = TYPESET[language.split('-')[0]];
  if (!space) {
    return text;
  }
  return (
    typeof text === 'string'
      ? space(text)
      : Object.fromEntries(Object.entries(text).map(([form, each]) => [form, space(each)]))
  ) as T;
}

/** The plural forms there are, in the order CLDR lists them */
const FORMS = ['zero', 'one', 'two', 'few', 'many', 'other'];

/** A text's forms, a text that isn't plural as its one form, in CLDR's order */
export function forms(text: CatalogText): [form: string, text: string][] {
  if (typeof text === 'string') {
    return [['other', text]];
  }
  return FORMS.filter((form) => form in text).map((form) => [form, text[form]]);
}

// --- Placeholders. A text names what is filled into it: "{date} · {show}". One that is a whole
// number says so, "{rank, number}", as a plural text's {count} always is.

export interface Argument {
  name: string;
  number: boolean;
}

export const PLACEHOLDER = /\{\s*(\w+)\s*(?:,\s*(\w+)\s*)?\}/g;

/** What a string is given to fill in, in the order its English has them */
export function argumentsOf(source: CatalogText): Argument[] {
  const found = new Map<string, Argument>();
  for (const [, text] of forms(source).toReversed()) {
    for (const [, name, type] of text.matchAll(PLACEHOLDER)) {
      const number = type === 'number' || (typeof source !== 'string' && name === 'count');
      found.set(name, { name, number: number || found.get(name)?.number === true });
    }
  }
  return [...found.values()];
}
