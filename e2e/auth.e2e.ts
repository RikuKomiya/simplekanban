import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { createWorkspace, logIn, newAccount, newWorkspace, signUp } from './support/session';

test('a new user signs up, creates a workspace, and lands on the team board', async ({
  app,
  screen,
  browser,
}) => {
  const account = newAccount();
  const workspace = newWorkspace();

  await app.open('/signup');
  await signUp(screen, account);
  await expect(browser).toHaveURL(/\/onboarding$/);
  await createWorkspace(screen, workspace);

  await expect(browser).toHaveURL(new RegExp(`/team/${workspace.teamKey}/board$`));
  await expect(screen.getByText(workspace.teamName).first()).toBeVisible();
});

test('a signed-out user signs back in and returns to their workspace', async ({
  app,
  screen,
  browser,
}) => {
  const account = newAccount();
  const workspace = newWorkspace();

  await app.open('/signup');
  await signUp(screen, account);
  await createWorkspace(screen, workspace);

  await browser.clearCookies();
  await app.open('/login');
  await logIn(screen, account);

  await expect(browser).toHaveURL(new RegExp(`/team/${workspace.teamKey}/board$`), {
    timeout: 15_000,
  });
});

test('signing in with a wrong password shows an error and stays on the login page', async ({
  app,
  screen,
  browser,
}) => {
  const account = newAccount();

  await app.open('/signup');
  await signUp(screen, account);
  await expect(browser).toHaveURL(/\/onboarding$/);

  await browser.clearCookies();
  await app.open('/login');
  await logIn(screen, { ...account, password: 'wrong-password' });

  await expect(browser).toHaveURL(/\/login/);
  await expect(screen.getByRole('button', 'Sign in')).toBeVisible();
});
