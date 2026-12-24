import type { API } from 'typescript/sync';

import { loadTypes } from './types.ts';
import { findUnusedFields } from './unused-fields.ts';
import { shared, web } from './web.ts';

/**
 * An app's unused fields. Web's code uses shared's types, which TypeScript would read from a build
 * of shared. They're read from its source here, so that lint and the editor don't need one.
 */
export function findIn(api: API, root: string) {
  const paths = root === web ? { '@highforthis/shared/*': [`${shared}/src/*.ts`] } : undefined;
  using app = loadTypes(api, root, { paths, exclude: /\.(test|fixtures)\./ });
  return findUnusedFields(app);
}
