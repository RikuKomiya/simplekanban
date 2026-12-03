import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { createWorkspace, newAccount, newWorkspace, signUp } from './support/session';

test('an issue created from the board gets a team identifier and accepts comments', async ({
  app,
  screen,
  browser,
}) => {
  const workspace = newWorkspace();

  await app.open('/signup');
  await signUp(screen, newAccount());
  await createWorkspace(screen, workspace);

  await screen.getByRole('button', 'New issue').tap();
  await screen.getByPlaceholder('Issue title').fill('Ship the e2e suite');
  await screen.getByRole('button', 'Create issue').tap();

  const card = screen.getByText('Ship the e2e suite');
  await expect(card).toBeVisible();
  await expect(screen.getByText(`${workspace.teamKey}-1`).first()).toBeVisible();

  await app.open((await browser.url()).replace(/\/team\/.*$/, `/issue/${workspace.teamKey}-1`));
  await expect(screen.getByDisplayValue('Ship the e2e suite')).toBeVisible();

  await screen.getByPlaceholder('Leave a comment…').fill('Looks good to me');
  await screen.getByRole('button', 'Comment').tap();
  await expect(screen.getByText('Looks good to me')).toBeVisible();

  await browser.reload();
  await expect(screen.getByText('Looks good to me')).toBeVisible();
});
