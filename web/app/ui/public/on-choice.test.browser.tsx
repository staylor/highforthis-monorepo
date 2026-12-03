// The menus that act on a choice, such as the year picker and the admin's filters. They run in a
// browser (`pnpm test:browser`), since the keys and the changes are the browser's.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { onChoice } from './on-choice.ts';

function renderMenu(t: TestContext) {
  const chosen: string[] = [];
  const { $, cleanup } = render(
    <select mix={onChoice((menu) => chosen.push(menu.value))}>
      <option>2024</option>
      <option>2025</option>
      <option>2026</option>
    </select>
  );
  t.after(cleanup);
  const select = $('select') as HTMLSelectElement;
  return {
    chosen,
    key: (name: string) =>
      select.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })),
    change(value: string) {
      select.value = value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    },
    leave: () => select.dispatchEvent(new FocusEvent('blur')),
  };
}

describe('onChoice', () => {
  it('acts at once on a choice from an open menu', (t) => {
    const { chosen, change } = renderMenu(t);
    change('2025');
    assert.deepEqual(chosen, ['2025']);
  });

  it('waits for Enter while the arrow keys change a closed menu', (t) => {
    const { chosen, key, change } = renderMenu(t);
    key('ArrowDown');
    change('2025');
    key('ArrowDown');
    change('2026');
    assert.deepEqual(chosen, []);

    key('Enter');
    assert.deepEqual(chosen, ['2026']);
    // nothing is left to act on
    key('Enter');
    assert.deepEqual(chosen, ['2026']);
  });

  it('acts on a choice the keyboard made once it leaves the menu', (t) => {
    const { chosen, key, change, leave } = renderMenu(t);
    // typing a year picks it in a closed menu, as an arrow key does
    key('2');
    change('2025');
    assert.deepEqual(chosen, []);

    leave();
    assert.deepEqual(chosen, ['2025']);
    leave();
    assert.deepEqual(chosen, ['2025']);
  });

  it('acts on the choice Enter makes in an open menu', (t) => {
    const { chosen, key, change } = renderMenu(t);
    key('ArrowDown');
    key('Enter');
    change('2025');
    assert.deepEqual(chosen, ['2025']);
  });

  it('acts at once on a choice made well after the key that opened the menu', async (t) => {
    const { chosen, key, change } = renderMenu(t);
    key('ArrowDown');
    await new Promise((resolve) => setTimeout(resolve, 150));
    change('2026');
    assert.deepEqual(chosen, ['2026']);
  });
});
