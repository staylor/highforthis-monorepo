import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

import { mediaExtension, UploadError } from '../mediaTypes.ts';
import { CROP_WEBP, TILE_WIDTH, tileSource, toWatchJpeg, toWebp, watchName } from '../webpCrops.ts';

import Upload, { type FileData, type IncomingFile, type StoredImage } from './Upload.ts';

type CropSetting = {
  width: number | null;
  height: number | null;
};

/**
 * The size a crop is resized to. With both sides, it's cut to that shape, unless the image is
 * smaller than it on one side: then it's scaled to the other side instead. With one side, it's
 * scaled to that side. An image is never enlarged.
 */
function cropSize(
  { width, height }: CropSetting,
  image: { width: number; height: number }
): (number | null)[] {
  if (width && height) {
    if (width < image.width && height > image.height) {
      return [width];
    }
    if (height < image.height && width > image.width) {
      return [null, height];
    }
  }
  return [width, height];
}

export default class Image extends Upload {
  crops: StoredImage[] = [];
  /** The files made from the crops, which the media record doesn't name */
  private extras: string[] = [];

  constructor(
    uploadDir: string,
    private readonly cropSettings: CropSetting[]
  ) {
    super(uploadDir);
  }

  async handleCrop(src: string, size: (number | null)[]): Promise<StoredImage> {
    const { default: sharp } = await import('sharp');
    const [width = null, height = null] = size;
    // Originals keep their uploaded format (such as JPEG/PNG for podcast feeds), while crops are
    // served as WebP, or AVIF when uploaded as AVIF.
    const cropExt = this.ext === '.avif' ? '.avif' : '.webp';
    const cropName = `${this.basename}-${width || 0}x${height || 0}${cropExt}`;
    // Every frame of an animation, the right way up
    const crop = sharp(src, { animated: true })
      .autoOrient()
      .resize(width || undefined, height || undefined, { withoutEnlargement: true });
    const info = await (cropExt === '.webp' ? crop.webp(CROP_WEBP) : crop).toFile(
      path.join(this.destination, cropName)
    );
    // An animation's frames are stacked one above another, each pageHeight high
    return {
      fileName: cropName,
      fileSize: info.size,
      width: info.width,
      height: info.pageHeight ?? info.height,
    };
  }

  /**
   * Makes the image's crops, into `crops`, and then its tile and the watch's JPEGs, one at a time so
   * an animated image's frames aren't decoded many times at once. When one fails, the ones already
   * written stay listed so they're removed with the image.
   */
  async makeCrops(src: string, image: { width: number; height: number }) {
    // Each size once, by the name its file gets: two settings can come to the same size
    const sizes = new Map<string, (number | null)[]>();
    for (const setting of this.cropSettings) {
      const [width = null, height = null] = cropSize(setting, image);
      sizes.set(`${width || 0}x${height || 0}`, [width, height]);
    }
    this.crops = [];
    this.extras = [];
    for (const size of sizes.values()) {
      this.crops.push(await this.handleCrop(src, size));
    }
    const source = tileSource(this.crops);
    if (source) {
      await this.saveExtra(
        `${this.basename}-${TILE_WIDTH}w.webp`,
        await toWebp(path.join(this.destination, source.fileName), TILE_WIDTH)
      );
    }
    // Without crops, the watch asks for the image itself
    const shown = this.crops.length ? this.crops.map(({ fileName }) => fileName) : [this.fileName];
    for (const fileName of shown) {
      const name = watchName(fileName);
      if (name)
        await this.saveExtra(name, await toWatchJpeg(path.join(this.destination, fileName)));
    }
  }

  private async saveExtra(fileName: string, bytes: Buffer) {
    this.extras.push(fileName);
    await fs.promises.writeFile(path.join(this.destination, fileName), bytes);
  }

  async save(file: IncomingFile): Promise<FileData> {
    await this.setFileProps(file);
    // Imported on first use: libvips adds about 13 MB of RSS to every idle process.
    const { default: sharp } = await import('sharp');

    // The file as it was uploaded, until it's known whether it can be stored as it is
    const uploadPath = path.join(this.destination, `${this.basename}.upload`);
    const original = {
      width: 0,
      height: 0,
      fileSize: 0,
    };

    // Rejects if the upload is cut off, or if sharp can't read the image or make its crops, which
    // turns the upload down and removes what it wrote
    try {
      await pipeline(file.stream(), fs.createWriteStream(uploadPath));
      const metadata = await sharp(uploadPath).metadata();
      const format =
        metadata.format === 'heif' && metadata.compression === 'av1' ? 'avif' : metadata.format;
      this.mimeType = `image/${format}`;
      const extension = mediaExtension(this.mimeType);
      if (!extension) throw new UploadError(415, `Unsupported image format: ${format}`);
      this.ext = extension;
      this.fileName = this.basename + extension;
      const finalPath = path.join(this.destination, this.fileName);
      // The size it's shown at: phones save photos sideways, with EXIF saying which way is up
      original.width = metadata.autoOrient.width;
      original.height = metadata.autoOrient.height;

      // EXIF, XMP and IPTC metadata can say where a photo was taken, so an image with any is
      // written again without it, turned the right way up. Any other is stored as it was uploaded,
      // rather than compressed again, with every frame of an animation.
      if (metadata.exif || metadata.xmp || metadata.iptc) {
        await sharp(uploadPath, { animated: true }).autoOrient().keepIccProfile().toFile(finalPath);
        await fs.promises.rm(uploadPath);
      } else {
        // A header can survive a truncated upload. With no crops, nothing else decodes the pixels.
        if (this.cropSettings.length === 0) await sharp(uploadPath, { animated: true }).stats();
        await fs.promises.rename(uploadPath, finalPath);
      }
      original.fileSize = (await fs.promises.stat(finalPath)).size;

      await this.makeCrops(finalPath, original);
    } catch (error) {
      await Promise.all([fs.promises.rm(uploadPath, { force: true }), this.removeLocalFiles()]);
      const message = error instanceof Error ? error.message : '';
      throw /unsupported image format|corrupt|premature end/i.test(message)
        ? new UploadError(415, `${file.type} upload is not an image that can be read`)
        : error;
    }

    return {
      ...original,
      fileName: this.fileName,
      mimeType: this.mimeType,
      originalName: file.name,
      destination: this.relativeDestination(),
      title: '',
      caption: '',
      altText: '',
      type: 'image',
      crops: this.crops,
    };
  }

  toArray() {
    const names = [...this.crops.map(({ fileName }) => fileName), ...this.extras];
    return super
      .toArray()
      .concat(names.map((fileName) => ({ destination: this.destination, fileName })));
  }
}
