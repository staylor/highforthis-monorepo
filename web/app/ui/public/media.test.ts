import * as assert from 'remix/assert';
import { describe, it } from 'remix/test';

import { albumCoverPicture, artistArtworkPicture } from './media.ts';

const artwork = 'https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/64/cover.jpg';

describe("Apple Music's artwork", () => {
  it("is Apple's own WebP at each size a page asks for", () => {
    assert.equal(
      artistArtworkPicture(`${artwork}/{w}x{h}bb.jpg`).srcset,
      `${artwork}/300x300bb.webp 300w, ${artwork}/525x525bb.webp 525w, ${artwork}/600x600bb.webp 600w`
    );
    const cover = albumCoverPicture(`${artwork}/600x600bb.jpg`);
    assert.equal(cover.src, `${artwork}/640x640bb.webp`);
    assert.equal(
      cover.srcset,
      `${artwork}/320x320bb.webp 320w, ${artwork}/480x480bb.webp 480w, ${artwork}/640x640bb.webp 640w`
    );
  });

  it('leaves a cover from anywhere else as it is', () => {
    const elsewhere = 'https://covers.example/600x600bb.jpg';
    assert.deepEqual(albumCoverPicture(elsewhere), { src: elsewhere });
  });
});
