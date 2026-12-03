import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { createWorkspace, newAccount, newWorkspace, signUp } from './support/session';

test('an API key is shown once after creation and listed afterwards', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/signup');
  await signUp(screen, newAccount());
  await createWorkspace(screen, newWorkspace());

  await app.open((await browser.url()).replace(/\/team\/.*$/, '/settings/api-keys'));
  await screen.getByPlaceholder('Key name (e.g. CLI on laptop)').fill('CI agent');
  await screen.getByRole('button', 'Create key').tap();

  await expect(screen.getByText("Copy your new key now — you won't see it again.")).toBeVisible();
  await expect(screen.getByText(/^sk_[\w-]{20,}$/)).toBeVisible();
  await expect(screen.getByText('CI agent').first()).toBeVisible();

  await browser.reload();
  await expect(screen.getByText('CI agent').first()).toBeVisible();
  await expect(screen.getByText(/^sk_[\w-]{20,}$/)).toBeHidden();
});
