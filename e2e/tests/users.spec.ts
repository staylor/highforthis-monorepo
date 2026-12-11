import { randomBytes } from 'node:crypto';

import { credentials } from '../support/env.ts';
import { expect, test } from '../support/test.ts';
import { addedId, deleteRow, field, hydrated } from '../support/ui.ts';

test('adds a user, edits them and deletes them from the list', async ({
  page,
  prefix,
  graphql,
}) => {
  const name = `${prefix} User`;
  const email = `e2e-${prefix.slice(-8)}@example.com`;

  await page.goto('/admin/user/add');
  await expect(page.locator('link[href*="/assets/app/styles/public/admin"]')).toHaveCount(1);
  await field(page, 'Name').fill(name);
  await field(page, 'Email').fill(email);
  await field(page, 'Password').fill(randomBytes(12).toString('hex'));
  await field(page, 'Roles').selectOption(['editor']);
  await page.getByRole('button', { name: 'Add User' }).click();

  await expect(page.getByRole('heading', { name: 'Edit User' })).toBeVisible();
  await expect(page.getByText('User updated.')).toBeVisible();
  const id = await addedId(page, 'user');
  expect((await graphql.user(id))?.name).toBe(name);

  await hydrated(page);
  const password = field(page, 'Password');
  const replacement = randomBytes(12).toString('hex');
  const update = page.getByRole('button', { name: 'Update User' });
  await field(page, 'Bio').fill('Added by the end-to-end tests');
  await password.fill(replacement);
  // The add left ?message=updated in the URL. This edit still fails because another user owns the email.
  await field(page, 'Email').fill(credentials().email);
  await update.click();
  await expect(page.getByRole('alert')).toContainText('Email already exists.');
  await expect(password).toHaveValue(replacement);

  await field(page, 'Email').fill(email);
  await update.click();
  await expect
    .poll(async () => (await graphql.user(id))?.bio)
    .toBe('Added by the end-to-end tests');
  await expect(password).toHaveValue('');
  await page.reload();
  await expect(field(page, 'Bio')).toHaveValue('Added by the end-to-end tests');
  await expect(field(page, 'Name')).toHaveValue(name);

  await page.goto(`/admin/user?search=${encodeURIComponent(prefix)}`);
  const row = page.getByRole('row').filter({ hasText: name });
  await deleteRow(page, row);
  await expect(page.getByText('Deleted 1 user.')).toBeVisible();
  await expect(row).toHaveCount(0);
  expect(await graphql.user(id)).toBeNull();
});
