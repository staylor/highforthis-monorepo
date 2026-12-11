import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PassThrough } from 'node:stream';

import type { IPicture } from 'music-metadata';

import { UploadError } from '../mediaTypes.ts';

import type { CropInfo } from './Image.ts';
import Upload, { type FileData, type IncomingFile } from './Upload.ts';

interface AudioMetadata {
  title: string;
  description: string;
  type: string;
  images: CropInfo[];
  duration?: number;
}

// The extension a cover is stored under, by the type the file's tags give it
const COVER_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export default class Audio extends Upload {
  images: CropInfo[] = [];

  async extractCovers(pictures: IPicture[]): Promise<CropInfo[]> {
    const { default: sharp } = await import('sharp');
    const results = await Promise.allSettled(
      pictures.flatMap(({ data, format }, i) => {
        const ext = COVER_EXTENSIONS[format.toLowerCase()];
        if (!ext) {
          return [];
        }
        const coverName = `${this.basename}-cover-${i}.${ext}`;
        return [
          sharp(data)
            .autoOrient()
            .toFile(path.join(this.destination, coverName))
            .then((info) => ({
              fileName: coverName,
              fileSize: info.size,
              width: info.width,
              height: info.height,
            })),
        ];
      })
    );
    const written = results.flatMap((result) =>
      result.status === 'fulfilled' ? [result.value] : []
    );
    const failure = results.find((result) => result.status === 'rejected');
    if (failure) {
      await Promise.allSettled(
        written.map(({ fileName }) => fs.rm(path.join(this.destination, fileName), { force: true }))
      );
      throw failure.reason;
    }
    return written;
  }

  async save(file: IncomingFile): Promise<FileData> {
    const data = await super.save(file);
    const meta: AudioMetadata = {
      title: '',
      description: '',
      type: 'audio',
      images: [],
    };

    try {
      // Imported on first use, like the other libraries only uploads need
      const { parseStream } = await import('music-metadata');
      const fileStream = createReadStream(path.join(this.destination, this.fileName));
      // Pipe through PassThrough so music-metadata sniffs magic bytes instead of ReadStream.path
      const stream = fileStream.pipe(new PassThrough());
      const { common, format } = await parseStream(
        stream,
        { size: data.fileSize },
        { duration: true }
      ).finally(() => {
        stream.destroy();
        fileStream.destroy();
      });
      if (!format.container) {
        throw new UploadError(415, `${file.type} upload is not audio that can be read`);
      }
      if (common.picture?.length) {
        try {
          this.images = await this.extractCovers(common.picture);
          meta.images = this.images;
        } catch {
          // A corrupt embedded cover doesn't turn the audio itself down
        }
      }
      if (common.title) {
        meta.title = common.title;
      }
      if (format.duration) {
        meta.duration = format.duration;
      }
    } catch (error) {
      await this.removeLocalFiles();
      throw error instanceof UploadError
        ? error
        : new UploadError(415, `${file.type} upload is not audio that can be read`);
    }

    return { ...data, ...meta };
  }

  toArray() {
    return super.toArray().concat(
      this.images.map((image) => ({
        destination: this.destination,
        fileName: image.fileName,
      }))
    );
  }
}
