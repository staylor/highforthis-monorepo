import { credentials } from '../support/env.ts';
import { expect, test } from '../support/test.ts';
import { hydrated } from '../support/ui.ts';

// Signing out ends the session, and the other tests share one, so this signs in on its own
test.use({ storageState: { cookies: [], origins: [] } });

// Chromium's virtual authenticator stands in for Touch ID or a security key: it answers the
// browser's WebAuthn prompts as soon as they open.
test('adds a passkey, signs in with it and removes it', async ({ page, prefix, graphql }) => {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  const { email, password } = credentials();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log In' }).click();
  await expect(page).toHaveURL('/admin');

  const name = `${prefix} Passkey`;
  try {
    await page.goto('/admin/passkeys');
    await expect(page.getByRole('heading', { name: 'Passkeys', level: 1 })).toBeVisible();
    // A name typed before the page hydrates stays in the field, but the button needs it hydrated
    await page.getByLabel('Passkey name').fill(name);
    const row = page.getByRole('listitem').filter({ hasText: name });
    await hydrated(page);
    await page.getByRole('button', { name: 'Add passkey' }).click();
    await expect(row.getByText('Not used yet')).toBeVisible();
    expect((await graphql.passkeys()).some((passkey) => passkey.name === name)).toBe(true);

    // Signing out keeps the authenticator, so the passkey can sign back in
    await page.getByRole('button', { name: 'Log Out' }).click();
    await expect(page).toHaveURL('/login');
    await hydrated(page);
    await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
    await expect(page).toHaveURL('/admin');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

    await page.goto('/admin/passkeys');
    await expect(row.getByText(/^Last used /)).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await row.getByRole('button', { name: 'Remove' }).click();
    await expect(row).toBeHidden();
    expect((await graphql.passkeys()).some((passkey) => passkey.name === name)).toBe(false);
  } finally {
    await graphql.removeMatchingPasskeys(prefix);
  }
});
