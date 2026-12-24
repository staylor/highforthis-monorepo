import { API } from 'typescript/sync';

import { loadTypes } from './types.ts';
import { findUnusedFields, type UnusedFields } from './unused-fields.ts';

// Finds an app's unused fields for the editor, in a process of its own (plugin.ts)

export interface Found {
  root: string;
  /** Nothing where the code couldn't be looked at, as when a new query has no types yet */
  unused?: UnusedFields;
}

process.on('message', (root: string) => {
  const found: Found = { root, unused: find(root) };
  // The editor may have closed by now, which leaves nobody to tell
  process.send?.(found, undefined, {}, () => {});
});

function find(root: string) {
  using api = new API();
  try {
    return findUnusedFields(loadTypes(api, root));
  } catch {
    return undefined;
  }
}
