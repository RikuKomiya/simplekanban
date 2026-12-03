import { randomUUID } from 'node:crypto';
import type { Screen } from 'e2e';
import { expect } from 'e2e';

export type Account = {
  name: string;
  email: string;
  password: string;
};

export type Workspace = {
  name: string;
  teamName: string;
  teamKey: string;
};

export const newAccount = (): Account => {
  const id = randomUUID().slice(0, 8);
  return { name: `Tester ${id}`, email: `tester-${id}@example.test`, password: `pw-${id}-secret` };
};

export const newWorkspace = (): Workspace => {
  const id = randomUUID().slice(0, 6);
  return { name: `Acme ${id}`, teamName: 'Engineering', teamKey: 'ENG' };
};

export const signUp = async (screen: Screen, account: Account) => {
  await screen.getByLabel('Name').fill(account.name);
  await screen.getByLabel('Email').fill(account.email);
  await screen.getByLabel('Password').fill(account.password);
  await screen.getByRole('button', 'Create account').tap();
};

export const logIn = async (screen: Screen, account: Account) => {
  await screen.getByLabel('Email').fill(account.email);
  await screen.getByLabel('Password').fill(account.password);
  await screen.getByRole('button', 'Sign in').tap();
};

export const createWorkspace = async (screen: Screen, workspace: Workspace) => {
  await expect(screen.getByText('Create your workspace')).toBeVisible();
  await screen.getByLabel('Workspace name').fill(workspace.name);
  await screen.getByLabel('First team name').fill(workspace.teamName);
  await screen.getByLabel('Team key (used in IDs, e.g. ENG-42)').fill(workspace.teamKey);
  await screen.getByRole('button', 'Create workspace').tap();
  await expect(screen.getByRole('button', 'New issue')).toBeVisible({ timeout: 15_000 });
};
