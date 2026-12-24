import path from 'node:path';

// Where things are in this repository

export const web = path.join(import.meta.dirname, '../..');
export const repository = path.dirname(web);
export const shared = path.join(repository, 'shared');
