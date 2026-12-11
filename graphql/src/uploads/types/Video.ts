import { createReadStream } from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';

import { UploadError } from '../mediaTypes.ts';

import Upload, { type FileData, type IncomingFile } from './Upload.ts';

interface VideoMetadata {
  description: string;
  type: string;
  width?: number;
  height?: number;
  duration?: number;
}

export default class Video extends Upload {
  async save(file: IncomingFile): Promise<FileData> {
    const data = await super.save(file);
    const meta: VideoMetadata = {
      description: '',
      type: 'video',
    };

    try {
      // Imported on first use, like the other libraries only uploads need
      const { parseStream } = await import('music-metadata');
      const fileStream = createReadStream(path.join(this.destination, this.fileName));
      const stream = fileStream.pipe(new PassThrough());
      const { format } = await parseStream(stream, { size: data.fileSize }).finally(() => {
        stream.destroy();
        fileStream.destroy();
      });
      if (!format.container) {
        throw new UploadError(415, `${file.type} upload is not video that can be read`);
      }
      const video = format.trackInfo?.find((track) => track.video)?.video;

      if (video?.pixelWidth) {
        meta.width = video.pixelWidth;
      }

      if (video?.pixelHeight) {
        meta.height = video.pixelHeight;
      }

      if (format.duration) {
        meta.duration = format.duration;
      }
    } catch (error) {
      await this.removeLocalFiles();
      throw error instanceof UploadError
        ? error
        : new UploadError(415, `${file.type} upload is not video that can be read`);
    }

    return { ...data, ...meta };
  }
}
