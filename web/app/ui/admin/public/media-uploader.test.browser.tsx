// The media uploader's progress, and what it says as each upload ends. It runs in a browser
// (`pnpm test:browser`), with the requests it sends held here instead.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { MediaUploader } from './media-uploader.tsx';

// An upload that goes nowhere: the test says how far it got and how it ended
class HeldRequest extends EventTarget {
  upload = new EventTarget();
  status = 0;
  responseText = '';
  aborted = false;
  open() {}
  send() {}
  abort() {
    this.aborted = true;
  }
}

function renderUploader(t: TestContext) {
  const requests: HeldRequest[] = [];
  const Real = globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest = class extends HeldRequest {
    constructor() {
      super();
      requests.push(this);
    }
  } as unknown as typeof XMLHttpRequest;
  const view = render(
    <MediaUploader
      editHref="/admin/media/{id}"
      labels={{
        dropFiles: 'Drop files here',
        chooseFiles: 'Choose files',
        edit: 'Edit',
        failed: 'Couldn’t upload this file.',
        uploaded: 'Uploaded {name}.',
      }}
    />
  );
  t.after(() => {
    globalThis.XMLHttpRequest = Real;
    view.cleanup();
  });

  return {
    ...view,
    requests,
    /** Picks a file with the file field, which uploads it. */
    choose(name: string) {
      const field = view.$('input[type="file"]') as HTMLInputElement;
      const files = new DataTransfer();
      files.items.add(new File(['sound'], name));
      field.files = files.files;
      field.dispatchEvent(new Event('change', { bubbles: true }));
    },
    said: () => view.$('[role="status"]')?.textContent,
  };
}

describe('MediaUploader', () => {
  it('shows an upload’s progress in a bar named for its file, then says it uploaded', async (t) => {
    const { $, act, requests, choose, said } = renderUploader(t);
    assert.equal(said(), '');

    await act(() => choose('wilco.mp3'));
    const bar = () => $('progress') as HTMLProgressElement | null;
    assert.equal(bar()?.getAttribute('aria-label'), 'wilco.mp3');
    assert.equal(bar()?.max, 100);

    await act(() => {
      requests[0].upload.dispatchEvent(
        new ProgressEvent('progress', { lengthComputable: true, loaded: 1, total: 2 })
      );
    });
    assert.equal(bar()?.value, 50);
    assert.equal(said(), '');

    await act(() => {
      requests[0].status = 200;
      requests[0].responseText = '["m1"]';
      requests[0].dispatchEvent(new Event('load'));
    });
    assert.equal(bar(), null);
    assert.equal($('a')?.getAttribute('href'), '/admin/media/m1');
    assert.equal($('a')?.textContent, 'Edit');
    assert.equal(said(), 'Uploaded wilco.mp3.');
  });

  it('says which upload failed, whether the server turned it down or never answered', async (t) => {
    const { $, $$, act, requests, choose, said } = renderUploader(t);

    await act(() => choose('spoon.mp3'));
    await act(() => {
      requests[0].status = 500;
      requests[0].responseText = 'Internal Server Error';
      requests[0].dispatchEvent(new Event('load'));
    });
    assert.equal($('progress'), null);
    assert.equal($('a'), null);
    assert.equal(said(), 'spoon.mp3 Couldn’t upload this file.');

    await act(() => choose('low.mp3'));
    assert.equal($$('progress').length, 1);
    await act(() => {
      requests[1].dispatchEvent(new Event('error'));
    });
    assert.equal($('progress'), null);
    assert.equal(said(), 'low.mp3 Couldn’t upload this file.');
  });

  it('aborts an in-flight upload when unmounted', async (t) => {
    const { act, requests, choose, cleanup } = renderUploader(t);

    await act(() => choose('long.mp3'));
    assert.equal(requests[0].aborted, false);

    cleanup();
    assert.equal(requests[0].aborted, true);
  });
});
