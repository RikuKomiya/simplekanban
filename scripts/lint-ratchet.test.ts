import { describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Baseline,
  type Diagnostic,
  lintDisableComments,
  raisedEntries,
  ratchet,
} from './lint-ratchet';

const diagnostic = (filename: string, code: string): Diagnostic => ({
  filename,
  code,
  message: `${code} message`,
  help: undefined,
  line: 1,
  column: 1,
});

const repoRoot = join(import.meta.dir, '..');
const BASELINE = 'lint/baseline.json';
const baselineText = (baseline: Baseline) => `${JSON.stringify(baseline, null, '\t')}\n`;

const tempRepo = (baseline: Baseline) => {
  const dir = mkdtempSync(join(tmpdir(), 'lint-ratchet-'));
  symlinkSync(join(repoRoot, 'node_modules'), join(dir, 'node_modules'));
  mkdirSync(join(dir, 'lint'));
  writeFileSync(
    join(dir, '.oxlintrc.json'),
    JSON.stringify({
      ignorePatterns: ['node_modules/**'],
      rules: { 'no-console': 'error' },
    }),
  );
  writeFileSync(join(dir, 'a.ts'), 'console.log("a");\n');
  writeFileSync(join(dir, BASELINE), baselineText(baseline));
  const git = (...args: string[]) => Bun.spawnSync(['git', ...args], { cwd: dir });
  git('init', '-q');
  git('add', BASELINE);
  git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init');
  const write = (next: Baseline) => writeFileSync(join(dir, BASELINE), baselineText(next));
  return { dir, git, write };
};

describe('ratchet', () => {
  test('passes when every file stays within its baseline', () => {
    const result = ratchet(
      [diagnostic('a.tsx', 'react(refs)'), diagnostic('a.tsx', 'react(refs)')],
      { 'a.tsx': { 'react(refs)': 2 } },
    );

    expect(result.regressions).toEqual([]);
    expect(result.baseline).toEqual({ 'a.tsx': { 'react(refs)': 2 } });
  });

  test('reports a rule that gained violations in a file', () => {
    const result = ratchet(
      [diagnostic('a.tsx', 'react(refs)'), diagnostic('a.tsx', 'react(refs)')],
      { 'a.tsx': { 'react(refs)': 1 } },
    );

    expect(result.regressions).toEqual([
      {
        filename: 'a.tsx',
        code: 'react(refs)',
        allowed: 1,
        diagnostics: [diagnostic('a.tsx', 'react(refs)'), diagnostic('a.tsx', 'react(refs)')],
      },
    ]);
  });

  test('treats files and rules missing from the baseline as zero', () => {
    const result = ratchet([diagnostic('new.ts', 'eslint(no-console)')], {
      'a.tsx': { 'react(refs)': 1 },
    });

    expect(result.regressions.map((r) => [r.filename, r.allowed])).toEqual([['new.ts', 0]]);
  });

  test('lowers the baseline when violations are fixed and drops empty entries', () => {
    const result = ratchet(
      [diagnostic('a.tsx', 'react(refs)'), diagnostic('c.tsx', 'react(purity)')],
      {
        'a.tsx': { 'react(refs)': 3, 'react(purity)': 1 },
        'b.tsx': { 'react(refs)': 1 },
        'c.tsx': { 'react(purity)': 1 },
      },
    );

    expect(result.regressions).toEqual([]);
    expect(result.baseline).toEqual({
      'a.tsx': { 'react(refs)': 1 },
      'c.tsx': { 'react(purity)': 1 },
    });
  });

  test('keeps baseline entries outside the linted scope', () => {
    const result = ratchet([], { 'a.tsx': { 'react(refs)': 1 }, 'b.tsx': { 'react(refs)': 2 } }, [
      'a.tsx',
    ]);

    expect(result.baseline).toEqual({ 'b.tsx': { 'react(refs)': 2 } });
  });
});

describe('raisedEntries', () => {
  test('lists counts that went up and entries that are new', () => {
    expect(
      raisedEntries(
        { 'a.ts': { x: 1, y: 3 }, 'b.ts': { x: 1 } },
        { 'a.ts': { x: 2, y: 1 }, 'c.ts': { x: 1 } },
      ),
    ).toEqual([
      { filename: 'a.ts', code: 'x', before: 1, after: 2 },
      { filename: 'c.ts', code: 'x', before: 0, after: 1 },
    ]);
  });

  test('is empty when every count stayed or went down', () => {
    expect(raisedEntries({ 'a.ts': { x: 3 }, 'b.ts': { x: 1 } }, { 'a.ts': { x: 3 } })).toEqual([]);
  });
});

describe('lint-ratchet command', () => {
  const run = (dir: string, args: string[] = []) => {
    const result = Bun.spawnSync(['bun', join(repoRoot, 'scripts/lint-ratchet.ts'), ...args], {
      cwd: dir,
    });
    const after: Baseline = JSON.parse(readFileSync(join(dir, BASELINE), 'utf8'));
    rmSync(dir, { recursive: true, force: true });
    return {
      exitCode: result.exitCode,
      output: result.stdout.toString() + result.stderr.toString(),
      baseline: after,
    };
  };

  test('lowers the baseline when violations went down', () => {
    const { dir } = tempRepo({ 'a.ts': { 'eslint(no-console)': 3 } });

    const result = run(dir);

    expect(result.exitCode).toBe(0);
    expect(result.baseline).toEqual({ 'a.ts': { 'eslint(no-console)': 1 } });
  }, 20_000);

  test('passes and keeps the entries of a rule that no longer reports anywhere', () => {
    const { dir } = tempRepo({
      'a.ts': { 'eslint(no-console)': 1, 'eslint(no-debugger)': 1 },
    });

    const result = run(dir);

    expect(result.exitCode).toBe(0);
    expect(result.baseline).toEqual({
      'a.ts': { 'eslint(no-console)': 1, 'eslint(no-debugger)': 1 },
    });
  }, 20_000);

  test('fails when violations went up', () => {
    const { dir } = tempRepo({ 'a.ts': { 'eslint(no-console)': 0 } });

    const result = run(dir);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('eslint(no-console)');
  }, 20_000);

  test('--guard passes when the baseline only went down', () => {
    const { dir, write } = tempRepo({
      'a.ts': { 'eslint(no-console)': 3 },
      'b.ts': { 'eslint(no-console)': 1 },
    });
    write({ 'a.ts': { 'eslint(no-console)': 1 } });

    expect(run(dir, ['--guard']).exitCode).toBe(0);
  }, 20_000);

  test('--guard fails on a raised count that is staged', () => {
    const { dir, git, write } = tempRepo({
      'a.ts': { 'eslint(no-console)': 1 },
    });
    write({ 'a.ts': { 'eslint(no-console)': 2 } });
    git('add', BASELINE);
    write({ 'a.ts': { 'eslint(no-console)': 1 } });

    const result = run(dir, ['--guard']);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('a.ts: eslint(no-console) 1 -> 2');
  }, 20_000);

  test('--guard reads the baseline from the repository root when run from a subdirectory', () => {
    const { dir, write } = tempRepo({ 'a.ts': { 'eslint(no-console)': 1 } });
    write({ 'a.ts': { 'eslint(no-console)': 2 } });

    const result = Bun.spawnSync(['bun', join(repoRoot, 'scripts/lint-ratchet.ts'), '--guard'], {
      cwd: join(dir, 'lint'),
    });
    rmSync(dir, { recursive: true, force: true });

    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain('a.ts: eslint(no-console) 1 -> 2');
  }, 20_000);

  test('--guard fails when the baseline is missing from the working tree', () => {
    const { dir } = tempRepo({ 'a.ts': { 'eslint(no-console)': 1 } });
    rmSync(join(dir, BASELINE));

    const result = Bun.spawnSync(['bun', join(repoRoot, 'scripts/lint-ratchet.ts'), '--guard'], {
      cwd: dir,
    });
    rmSync(dir, { recursive: true, force: true });

    expect(result.exitCode).toBe(1);
  }, 20_000);

  test('--guard fails on a new entry in the working tree', () => {
    const { dir, write } = tempRepo({ 'a.ts': { 'eslint(no-console)': 1 } });
    write({
      'a.ts': { 'eslint(no-console)': 1 },
      'c.ts': { 'eslint(no-debugger)': 1 },
    });

    const result = run(dir, ['--guard']);

    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('c.ts: eslint(no-debugger) 0 -> 1');
  }, 20_000);

  test('--guard passes when the base ref has no baseline yet', () => {
    const { dir, git, write } = tempRepo({ 'a.ts': { 'eslint(no-console)': 1 } });
    git('checkout', '-q', '--orphan', 'empty');
    git('rm', '-q', '--cached', BASELINE);
    git(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'empty',
    );
    write({ 'a.ts': { 'eslint(no-console)': 5 } });

    expect(run(dir, ['--guard']).exitCode).toBe(0);
  }, 20_000);

  test('--guard --base compares a committed baseline against another ref', () => {
    const { dir, git, write } = tempRepo({ 'a.ts': { 'eslint(no-console)': 1 } });
    git('branch', 'base');
    write({ 'a.ts': { 'eslint(no-console)': 2 } });
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'raise');

    const sameAsHead = Bun.spawnSync(
      ['bun', join(repoRoot, 'scripts/lint-ratchet.ts'), '--guard'],
      {
        cwd: dir,
      },
    );
    const result = run(dir, ['--guard', '--base', 'base']);

    expect(sameAsHead.exitCode).toBe(0);
    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('a.ts: eslint(no-console) 1 -> 2');
    expect(result.output).toContain('went up from base');
  }, 20_000);
});

describe('agent hooks', () => {
  const hook = (script: string, toolInput: Record<string, string>, cwd = repoRoot) => {
    const result = Bun.spawnSync(['bash', join(repoRoot, script)], {
      cwd,
      stdin: Buffer.from(JSON.stringify({ tool_input: toolInput })),
    });
    return { exitCode: result.exitCode, stdout: result.stdout.toString() };
  };

  for (const script of [
    '.claude/hooks/pre-protect-config.sh',
    '.codex/hooks/pre-protect-config.sh',
  ]) {
    test(`${script} lets a command name the baseline but not rewrite it with the write option`, () => {
      expect(hook(script, { command: `git add ${BASELINE}` }).exitCode).toBe(0);
      expect(
        hook(script, {
          command: 'bun scripts/lint-ratchet.ts --write-baseline',
        }).exitCode,
      ).toBe(2);
      expect(hook(script, { command: 'cat .oxlintrc.json' }).exitCode).toBe(2);
    });
  }

  test('the Claude hook still refuses editing the baseline by hand', () => {
    expect(
      hook('.claude/hooks/pre-protect-config.sh', {
        file_path: `/repo/${BASELINE}`,
      }).exitCode,
    ).toBe(2);
  });

  for (const script of ['.claude/hooks/pre-git-commit.sh', '.codex/hooks/pre-git-commit.sh']) {
    test(`${script} refuses a commit that raises the baseline`, () => {
      const { dir, write } = tempRepo({ 'a.ts': { 'eslint(no-console)': 1 } });
      write({ 'a.ts': { 'eslint(no-console)': 2 } });

      const results = [
        'git commit -am raise',
        'cd . && git commit -am raise',
        'git -c core.hooksPath=/dev/null commit -am raise',
      ].map((command) => hook(script, { command }, dir));
      rmSync(dir, { recursive: true, force: true });

      for (const result of results) {
        expect(result.exitCode).toBe(2);
        expect(result.stdout).toContain('a.ts: eslint(no-console) 1 -> 2');
      }
    }, 20_000);
  }
});

describe('lintDisableComments', () => {
  const found = (source: string) =>
    lintDisableComments('a.tsx', source).map((d) => [d.code, d.line]);

  test('reports every comment that turns a lint rule off or back on', () => {
    expect(
      found(
        [
          '/* oxlint-disable */',
          'run(); // oxlint-disable-line no-console',
          '// eslint-disable-next-line react-hooks/exhaustive-deps',
          'run();',
          '/* oxlint-enable */',
        ].join('\n'),
      ),
    ).toEqual([
      ['simplekanban(no-lint-disable)', 1],
      ['simplekanban(no-lint-disable)', 2],
      ['simplekanban(no-lint-disable)', 3],
      ['simplekanban(no-lint-disable)', 5],
    ]);
  });

  test('leaves other comments and code alone', () => {
    expect(
      found(
        [
          '// @ts-expect-error upstream type is wrong',
          'const disabled = isDisabled(oxlint);',
          '// the eslint config lives elsewhere',
        ].join('\n'),
      ),
    ).toEqual([]);
  });
});
