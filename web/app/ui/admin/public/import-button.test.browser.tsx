// The videos' import button while its import runs, in a browser (`pnpm test:browser`), since the
// navigation it hears of is the browser's.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it } from 'remix/test';

import { ImportButton } from './import-button.tsx';

describe('the import button', () => {
  for (const answered of [true, false]) {
    it(`can't be pressed again until the import ${answered ? 'answers' : 'fails'}`, async (t) => {
      const view = render(<ImportButton label="Import" importing="Importing…" />);
      t.after(view.cleanup);
      const button = view.$('button') as HTMLButtonElement;
      const form = view.$('form') as HTMLFormElement;
      assert.equal(new FormData(form).get('intent'), 'import');
      assert.equal(button.disabled, false);

      const finished = Promise.withResolvers<void>();
      finished.promise.catch(() => {});
      await view.act(() => {
        form.dispatchEvent(
          Object.assign(new Event('rmx:navigation', { bubbles: true }), {
            finished: finished.promise,
          })
        );
      });
      assert.equal(button.disabled, true);
      assert.equal(button.textContent, 'Importing…');

      await view.act(async () => {
        if (answered) finished.resolve();
        else finished.reject(new Error('No answer'));
        await finished.promise.catch(() => {});
      });
      assert.equal(button.disabled, false);
      assert.equal(button.textContent, 'Import');
    });
  }
});
