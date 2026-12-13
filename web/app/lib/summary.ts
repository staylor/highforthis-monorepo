/** About what a search result shows of a description before it cuts it off. */
const SUMMARY_LENGTH = 160;

/**
 * Text as a description of a page: on one line, and cut at a word with an ellipsis where it runs
 * past what a search result shows. Nothing when there's no text.
 */
export function summarize(text?: string | null, length = SUMMARY_LENGTH) {
  // A space that a line doesn't break at stays: French sets one before a colon
  const line = (text ?? '').replace(/[^\S\xa0]+/g, ' ').trim();
  if (line.length <= length) {
    return line || undefined;
  }
  const cut = line.slice(0, length);
  // Back to the last whole word, unless the cut fell between two, or that leaves too little to
  // say anything
  const words = line[length] === ' ' ? cut : cut.slice(0, cut.lastIndexOf(' '));
  return `${(words.length > length / 2 ? words : cut).replace(/[\s,;:.–—-]+$/, '')}…`;
}
