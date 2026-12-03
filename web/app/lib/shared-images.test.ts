import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { artworkImage, uploadImage, videoImage } from './shared-images.ts';

const upload = (widths: [number, number][], altText: string | null = null) => ({
  destination: '2026/11',
  altText,
  crops: widths.map(([width, height]) => ({
    fileName: `picture-${width}x${height}.jpg`,
    width,
    height,
  })),
});

const stored = (fileName: string) =>
  `https://storage.googleapis.com/wonderboymusic/2026/11/${fileName}`;

describe('uploadImage', () => {
  it('is the narrowest size as wide as a shared link shows a picture', () => {
    const image = uploadImage(
      upload([
        [1600, 800],
        [150, 150],
        [1200, 600],
        [640, 320],
      ])
    );
    assert.deepEqual(image, {
      url: stored('picture-1200x600.jpg'),
      width: 1200,
      height: 600,
      alt: undefined,
    });
  });

  it('is the widest size there is when none is that wide', () => {
    const image = uploadImage(
      upload([
        [300, 300],
        [640, 362],
        [150, 150],
      ])
    );
    assert.equal(image?.url, stored('picture-640x362.jpg'));
    assert.equal(image?.width, 640);
    assert.equal(image?.height, 362);
  });

  it('leaves a picture at the size it was uploaded for a smaller one', () => {
    // A cover as it was uploaded, which is the only size past what a shared link shows
    const image = uploadImage(
      upload([
        [3000, 3000],
        [640, 640],
        [300, 300],
      ])
    );
    assert.equal(image?.url, stored('picture-640x640.jpg'));
  });

  it('is the size it was uploaded at when that is the only one', () => {
    assert.equal(uploadImage(upload([[3000, 2000]]))?.url, stored('picture-3000x2000.jpg'));
  });

  it("says what the picture shows: its own text, or failing that the page's", () => {
    assert.equal(uploadImage(upload([[640, 320]], 'A full room'), 'Wilco')?.alt, 'A full room');
    assert.equal(uploadImage(upload([[640, 320]]), 'Wilco')?.alt, 'Wilco');
  });

  it('is nothing without a picture, or for an upload that has no sizes', () => {
    assert.equal(uploadImage(undefined), undefined);
    assert.equal(uploadImage(null), undefined);
    assert.equal(uploadImage({ destination: '2026/11' }), undefined);
    assert.equal(uploadImage(upload([])), undefined);
  });
});

describe('artworkImage', () => {
  it("asks Apple Music for the artist's picture at the size it is shared", () => {
    assert.deepEqual(
      artworkImage({ url: 'https://is1-ssl.mzstatic.com/image/thumb/a.jpg/{w}x{h}bb.jpg' }, 'Low'),
      { url: 'https://is1-ssl.mzstatic.com/image/thumb/a.jpg/600x600bb.jpg', alt: 'Low' }
    );
  });

  it('is nothing for an artist without a picture', () => {
    assert.equal(artworkImage(null, 'Low'), undefined);
    assert.equal(artworkImage({ url: null }, 'Low'), undefined);
  });
});

describe('videoImage', () => {
  it("is the video's widest picture, named for the video", () => {
    const image = videoImage({
      title: 'Wilco, live',
      thumbnails: [
        { url: 'https://i.ytimg.com/vi/x/hqdefault.jpg', width: 480, height: 360 },
        { url: 'https://i.ytimg.com/vi/x/maxresdefault.jpg', width: 1920, height: 1080 },
        { url: 'https://i.ytimg.com/vi/x/default.jpg', width: 120, height: 90 },
      ],
    });
    assert.deepEqual(image, {
      url: 'https://i.ytimg.com/vi/x/maxresdefault.jpg',
      width: 1920,
      height: 1080,
      alt: 'Wilco, live',
    });
  });

  it('uses a small thumbnail when it is the only one', () => {
    const small = { url: 'https://i.ytimg.com/vi/x/default.jpg', width: 120, height: 90 };
    assert.deepEqual(videoImage({ title: 'Wilco, live', thumbnails: [small] }), {
      ...small,
      alt: 'Wilco, live',
    });
  });

  it('is nothing without a video, or for one without pictures', () => {
    assert.equal(videoImage(undefined), undefined);
    assert.equal(videoImage({ title: 'Wilco, live', thumbnails: [] }), undefined);
  });
});
