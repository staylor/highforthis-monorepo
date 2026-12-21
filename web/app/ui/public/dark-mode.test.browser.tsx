// The dark mode switch. It runs in a browser (`pnpm test:browser`), since reaching it with the
// keyboard is the browser's doing.
import * as assert from 'remix/assert';
import { render } from 'remix/component/test';
import { describe, it, type TestContext } from 'remix/test';

import { DarkMode } from './dark-mode.tsx';

/** Whether the server is told the reader is in the dark, by the cookie that goes with requests. */
const serverTold = () => document.cookie.split('; ').includes('darkMode=1');
const forget = () => {
  localStorage.removeItem('darkMode');
  document.cookie = 'darkMode=1; Path=/; Max-Age=0';
  document.documentElement.classList.remove('dark');
};

function renderSwitch(t: TestContext) {
  forget();
  const result = render(<DarkMode id="dark-mode" label="Enable Dark Mode!" />);
  t.after(() => {
    result.cleanup();
    forget();
  });
  return { ...result, input: result.$('input[type="checkbox"]') as HTMLInputElement };
}

describe('DarkMode', () => {
  it('can be reached with the keyboard, and is named for a screen reader', async (t) => {
    const { input } = renderSwitch(t);
    // A box that isn't displayed can't take focus
    input.focus();
    assert.equal(document.activeElement, input);
    assert.notEqual(getComputedStyle(input).display, 'none');
    assert.equal(input.getAttribute('aria-label'), 'Enable Dark Mode!');
  });

  it('switches the page to dark and back, and remembers the choice', async (t) => {
    const { input, act } = renderSwitch(t);
    await act(() => input.click());
    assert.ok(document.documentElement.classList.contains('dark'));
    assert.equal(localStorage.getItem('darkMode'), '1');
    assert.equal(input.checked, true);
    // The server draws a venue's map for the theme, and can only be told with a cookie
    assert.equal(serverTold(), true);

    await act(() => input.click());
    assert.ok(!document.documentElement.classList.contains('dark'));
    assert.equal(localStorage.getItem('darkMode'), null);
    assert.equal(serverTold(), false);
  });

  it('starts switched on when dark mode was chosen before', async (t) => {
    forget();
    localStorage.setItem('darkMode', '1');
    const result = render(<DarkMode id="dark-mode" label="Enable Dark Mode!" />);
    t.after(() => {
      result.cleanup();
      forget();
    });
    await result.act(() => {});
    assert.equal((result.$('input[type="checkbox"]') as HTMLInputElement).checked, true);
    // A choice made before the cookie went with it tells the server from the next page on
    assert.equal(serverTold(), true);
  });

  it("stops telling the server once the choice isn't kept", async (t) => {
    forget();
    document.cookie = 'darkMode=1; Path=/';
    const result = render(<DarkMode id="dark-mode" label="Enable Dark Mode!" />);
    t.after(() => {
      result.cleanup();
      forget();
    });
    await result.act(() => {});
    assert.equal((result.$('input[type="checkbox"]') as HTMLInputElement).checked, false);
    assert.equal(serverTold(), false);
  });

  it('keeps desktop and mobile switches in sync when one is flipped', async (t) => {
    forget();
    const view = render(
      <>
        <DarkMode id="dark-mode" label="Desktop" />
        <DarkMode id="dark-mode-mobile" label="Mobile" />
      </>
    );
    t.after(() => {
      view.cleanup();
      forget();
    });
    const desktop = view.$('#dark-mode') as HTMLInputElement;
    const mobile = view.$('#dark-mode-mobile') as HTMLInputElement;

    await view.act(() => desktop.click());
    assert.equal(desktop.checked, true);
    assert.equal(mobile.checked, true);

    await view.act(() => mobile.click());
    assert.equal(desktop.checked, false);
    assert.equal(mobile.checked, false);
  });
});
