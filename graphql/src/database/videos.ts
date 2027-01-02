import { sql, type Database } from 'remix/data-table';

import { videos, videoThumbnailRows } from './tables.ts';

/** Hold the video steady through a write. Imports take this lock before replacing thumbnails too. */
export async function videoForUpdate(tx: Database, id: string) {
  if (tx.dialect === 'postgres') {
    await tx.exec(sql`select id from "Video" where id = ${id} for update`);
  }
  return tx.find(videos, id, { with: { thumbnails: videoThumbnailRows } });
}
