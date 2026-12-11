import { ilike, or } from 'remix/data-table';

// Patterns for ILIKE, which match whatever the text's case. Search treats `%` and `_` as the
// characters themselves, not as wildcards.
const escape = (text: string) => text.replace(/[\\%_]/g, '\\$&');

/** Matches text that contains this */
export const containing = (text: string) => `%${escape(text)}%`;

/** Matches this text */
export const matching = (text: string) => escape(text);

/** The rows with the text in any of these columns, whatever its case */
export function anyContaining<TColumn extends string>(text: string, columns: readonly TColumn[]) {
  const pattern = containing(text);
  return or(...columns.map((column) => ilike(column, pattern)));
}

/**
 * A name as names are compared, without regard to case, accents or punctuation: "Dinosaur Jr." is
 * "dinosaur jr". Letters of every alphabet count, so "MØ" isn't "M" and "Ryuichi 坂本" isn't
 * "Ryuichi". A name with no letters or digits, like the band !!!, is itself in lowercase.
 */
export function normalizeName(name: string) {
  const key = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
  return key || name.trim().toLowerCase();
}
