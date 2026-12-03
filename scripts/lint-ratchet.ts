import { existsSync, readFileSync, writeFileSync } from 'node:fs';

export type Diagnostic = {
  filename: string;
  code: string;
  message: string;
  help: string | undefined;
  line: number;
  column: number;
};

export type Baseline = Record<string, Record<string, number>>;

export type Regression = {
  filename: string;
  code: string;
  allowed: number;
  diagnostics: Diagnostic[];
};

const BASELINE_PATH = 'lint/baseline.json';
const OXLINT_CONFIG_PATH = '.oxlintrc.json';

const LINT_DISABLE = /(?:\/\/|\/\*)\s*(?:oxlint|eslint)-(?:disable|enable)\b/;

export const lintDisableComments = (filename: string, source: string): Diagnostic[] =>
  source.split('\n').flatMap((text, index) => {
    const column = text.search(LINT_DISABLE);
    if (column < 0) return [];
    return [
      {
        filename,
        code: 'simplekanban(no-lint-disable)',
        message:
          'lint を無効化するコメントは書けません。エラーメッセージが案内している書き方で、指摘された箇所そのものを直してください。ルールが間違っていると考えるなら、無効化せずにルールの修正を人に相談してください。',
        help: undefined,
        line: index + 1,
        column: column + 1,
      },
    ];
  });

const groupByFileAndCode = (diagnostics: Diagnostic[]) => {
  const groups = new Map<string, Map<string, Diagnostic[]>>();
  for (const diagnostic of diagnostics) {
    const byCode = groups.get(diagnostic.filename) ?? new Map();
    byCode.set(diagnostic.code, [...(byCode.get(diagnostic.code) ?? []), diagnostic]);
    groups.set(diagnostic.filename, byCode);
  }
  return groups;
};

const sortBaseline = (baseline: Baseline): Baseline =>
  Object.fromEntries(
    Object.keys(baseline)
      .sort()
      .map((filename) => [
        filename,
        Object.fromEntries(
          Object.keys(baseline[filename])
            .sort()
            .map((code) => [code, baseline[filename][code]]),
        ),
      ]),
  );

export const ratchet = (diagnostics: Diagnostic[], baseline: Baseline, scope?: string[]) => {
  const groups = groupByFileAndCode(diagnostics);
  const regressions: Regression[] = [];
  const inScope = (filename: string) => !scope || scope.includes(filename);
  const next: Baseline = Object.fromEntries(
    Object.entries(baseline).filter(([filename]) => !inScope(filename)),
  );

  for (const [filename, byCode] of groups) {
    for (const [code, found] of byCode) {
      const allowed = baseline[filename]?.[code] ?? 0;
      if (found.length > allowed) {
        regressions.push({ filename, code, allowed, diagnostics: found });
      }
      const kept = Math.min(found.length, allowed);
      if (kept > 0) next[filename] = { ...next[filename], [code]: kept };
    }
  }

  return { regressions, baseline: sortBaseline(next) };
};

export type RaisedEntry = {
  filename: string;
  code: string;
  before: number;
  after: number;
};

export const raisedEntries = (before: Baseline, after: Baseline): RaisedEntry[] =>
  Object.entries(after).flatMap(([filename, byCode]) =>
    Object.entries(byCode).flatMap(([code, count]) => {
      const allowed = before[filename]?.[code] ?? 0;
      return count > allowed ? [{ filename, code, before: allowed, after: count }] : [];
    }),
  );

const baselineAt = (spec: string): Baseline | undefined => {
  const shown = Bun.spawnSync(['git', 'show', spec], { stderr: 'ignore' });
  return shown.exitCode === 0 ? JSON.parse(shown.stdout.toString()) : undefined;
};

const guard = (baseRef: string) => {
  const root = Bun.spawnSync(['git', 'rev-parse', '--show-toplevel']).stdout.toString().trim();
  const workingPath = `${root}/${BASELINE_PATH}`;
  if (!root || !existsSync(workingPath)) {
    console.error(`lint: ${BASELINE_PATH} is missing from the working tree.`);
    process.exit(1);
  }
  const head = baselineAt(`${baseRef}:${BASELINE_PATH}`);
  if (!head) return;
  const staged = baselineAt(`:${BASELINE_PATH}`) ?? {};
  const working: Baseline = JSON.parse(readFileSync(workingPath, 'utf8'));
  const raised = new Set(
    [...raisedEntries(head, staged), ...raisedEntries(head, working)].map(
      (entry) => `  ${entry.filename}: ${entry.code} ${entry.before} -> ${entry.after}`,
    ),
  );
  if (raised.size === 0) return;
  console.error(
    `lint: ${BASELINE_PATH} may only go down. These entries went up from ${baseRef}:\n${[...raised].join('\n')}\nFix the violations instead. A renamed file does not inherit its old path's debt: ask a person to rewrite the baseline for the new path.`,
  );
  process.exit(1);
};

type OxlintJson = {
  diagnostics: {
    filename: string;
    code?: string;
    message: string;
    help?: string;
    labels: { span: { line: number; column: number } }[];
  }[];
};

const runOxlint = (paths: string[]): Diagnostic[] => {
  const result = Bun.spawnSync(['node_modules/.bin/oxlint', '--format', 'json', ...paths], {
    stderr: 'inherit',
  });
  const output = result.stdout.toString();
  let parsed: OxlintJson;
  try {
    parsed = JSON.parse(output.slice(output.indexOf('{')));
  } catch {
    process.stdout.write(output);
    throw new Error('oxlint did not return JSON');
  }
  return parsed.diagnostics.map((d) => ({
    filename: d.filename,
    code: d.code ?? 'parse-error',
    message: d.message,
    help: d.help,
    line: d.labels[0]?.span.line ?? 0,
    column: d.labels[0]?.span.column ?? 0,
  }));
};

const LINTED_FILE = /\.(c|m)?(j|t)sx?$/;

const lintedFiles = (paths: string[]): string[] => {
  const listed = Bun.spawnSync([
    'git',
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    ...paths,
  ]);
  const config: { ignorePatterns?: string[] } = JSON.parse(
    readFileSync(OXLINT_CONFIG_PATH, 'utf8'),
  );
  const ignored = (config.ignorePatterns ?? []).map((pattern) => new Bun.Glob(pattern));
  return listed.stdout
    .toString()
    .split('\n')
    .filter((filename) => LINTED_FILE.test(filename) && existsSync(filename))
    .filter((filename) => !ignored.some((glob) => glob.match(filename)));
};

const formatRegression = (regression: Regression) => {
  const header =
    regression.allowed === 0
      ? `${regression.filename}: ${regression.code}`
      : `${regression.filename}: ${regression.code} (${regression.diagnostics.length} found, ${regression.allowed} allowed by ${BASELINE_PATH})`;
  const lines = regression.diagnostics.map((d) =>
    [
      `  ${d.filename}:${d.line}:${d.column} ${d.message}`,
      d.help ? `    help: ${d.help}` : undefined,
    ]
      .filter(Boolean)
      .join('\n'),
  );
  return [header, ...lines].join('\n');
};

const main = () => {
  const args = process.argv.slice(2);
  if (args.includes('--guard')) {
    const baseIndex = args.indexOf('--base');
    guard(baseIndex >= 0 ? (args[baseIndex + 1] ?? 'HEAD') : 'HEAD');
    return;
  }
  const writeBaseline = args.includes('--write-baseline');
  const paths = args.filter((arg) => !arg.startsWith('--')).filter((arg) => LINTED_FILE.test(arg));
  if (args.some((arg) => !arg.startsWith('--')) && paths.length === 0) return;

  const targets = paths.length > 0 ? paths : ['.'];
  const diagnostics = [
    ...runOxlint(targets),
    ...lintedFiles(targets).flatMap((filename) =>
      lintDisableComments(filename, readFileSync(filename, 'utf8')),
    ),
  ];
  const baseline: Baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
  const scope = paths.length > 0 ? paths : undefined;

  if (writeBaseline) {
    const full: Baseline = ratchet([], baseline, scope).baseline;
    for (const [filename, byCode] of groupByFileAndCode(diagnostics)) {
      full[filename] = Object.fromEntries([...byCode].map(([code, found]) => [code, found.length]));
    }
    writeFileSync(BASELINE_PATH, `${JSON.stringify(sortBaseline(full), null, '\t')}\n`);
    return;
  }

  const result = ratchet(diagnostics, baseline, scope);
  if (!scope) {
    const reported = new Set(diagnostics.map((d) => d.code));
    const next = result.baseline;
    for (const [filename, byCode] of Object.entries(baseline)) {
      for (const [code, count] of Object.entries(byCode)) {
        if (!reported.has(code)) {
          next[filename] = { ...next[filename], [code]: count };
        }
      }
    }
    const nextText = `${JSON.stringify(sortBaseline(next), null, '\t')}\n`;
    if (nextText !== readFileSync(BASELINE_PATH, 'utf8')) {
      writeFileSync(BASELINE_PATH, nextText);
      console.log(`lint: fixed violations lowered ${BASELINE_PATH}. Commit it with your change.`);
    }
  }

  if (result.regressions.length > 0) {
    console.error(result.regressions.map(formatRegression).join('\n\n'));
    console.error(
      `\nlint: ${result.regressions.length} rule(s) gained violations. Fix them; ${BASELINE_PATH} only lists debt that already existed. A renamed file does not inherit its old path's debt: ask a person to run \`bun scripts/lint-ratchet.ts --write-baseline <new path>\`.`,
    );
    process.exit(1);
  }
};

if (import.meta.main) main();
