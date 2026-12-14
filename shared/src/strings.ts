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
