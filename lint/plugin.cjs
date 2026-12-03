const calleeName = (node) => {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
    return node.property.name;
  }
  return null;
};

const EFFECT_HOOKS = new Set(['useEffect', 'useLayoutEffect', 'useInsertionEffect']);

const EFFECT_HOOK_SOURCES = new Set(['react']);

const reactImports = () => ({
  hooks: new Map([...EFFECT_HOOKS].map((name) => [name, name])),
  namespaces: new Set(['React']),
});

const recordReactImport = (node, imports) => {
  if (!EFFECT_HOOK_SOURCES.has(node.source.value)) return;
  for (const specifier of node.specifiers) {
    if (specifier.type !== 'ImportSpecifier') {
      imports.namespaces.add(specifier.local.name);
    } else if (EFFECT_HOOKS.has(specifier.imported.name)) {
      imports.hooks.set(specifier.local.name, specifier.imported.name);
    }
  }
};

const effectHookName = (node, imports) => {
  const { callee } = node;
  if (callee.type === 'Identifier') return imports.hooks.get(callee.name) ?? null;
  if (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    callee.object.type === 'Identifier' &&
    imports.namespaces.has(callee.object.name) &&
    EFFECT_HOOKS.has(callee.property.name)
  ) {
    return callee.property.name;
  }
  return null;
};

const FUNCTION_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

const enclosingFunction = (node) => {
  let current = node.parent;
  while (current && !FUNCTION_TYPES.has(current.type)) current = current.parent;
  return current ?? null;
};

const bindingNames = (pattern, names) => {
  if (!pattern) return;
  if (pattern.type === 'Identifier') names.add(pattern.name);
  if (pattern.type === 'AssignmentPattern') bindingNames(pattern.left, names);
  if (pattern.type === 'RestElement') bindingNames(pattern.argument, names);
  if (pattern.type === 'ArrayPattern') {
    for (const element of pattern.elements) bindingNames(element, names);
  }
  if (pattern.type === 'ObjectPattern') {
    for (const property of pattern.properties) {
      bindingNames(property.type === 'Property' ? property.value : property, names);
    }
  }
};

const callerSuppliedFunctions = (fn) => {
  const names = new Set();
  for (const param of fn.params) bindingNames(param, names);
  if (fn.body.type !== 'BlockStatement') return names;
  for (const statement of fn.body.body) {
    if (statement.type !== 'VariableDeclaration') continue;
    for (const { id, init } of statement.declarations) {
      if (
        init?.type === 'CallExpression' &&
        calleeName(init.callee) === 'useEffectEvent' &&
        init.arguments[0]?.type === 'Identifier' &&
        names.has(init.arguments[0].name)
      ) {
        bindingNames(id, names);
      }
    }
  }
  return names;
};

const directlyCalled = (root, names) => {
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop();
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'Identifier' &&
      names.has(node.callee.name)
    ) {
      return node.callee.name;
    }
    for (const [key, value] of Object.entries(node)) {
      if (key === 'parent') continue;
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child.type === 'string' && !FUNCTION_TYPES.has(child.type)) {
          stack.push(child);
        }
      }
    }
  }
  return null;
};

const LINT_DISABLE = /^\s*(oxlint|eslint)-(disable|enable)\b/;

const MACHINE_READ_COMMENT = [
  /^\/\s*<reference\s/,
  /^\s*@ts-(expect-error|ignore|nocheck|check)\b/,
  /^\s*(@vite-ignore|webpack[A-Z]\w*:)/,
  /^\s*[@#]__(PURE|NO_SIDE_EFFECTS)__\s*$/,
];

const rules = {
  'no-comments': {
    meta: {
      type: 'problem',
      schema: [],
      messages: {
        noComment: [
          'コメントは書けません。コメントは、そのコードを書き換える人にしか届かず、強制もできません。伝えたいことに合う手段を選んでください。',
          '- 理由を知らずに消されるのを防ぎたい: それを消すと落ちるテストを書く',
          '- テストで再現できない回避策: 名前の付いた関数に隔離する(例: waitForWebSocketReconnect())',
          '- いつ消してよいか: issue や上流のバージョンに紐づける',
          '- 経緯や判断の理由: コミットメッセージか PR に書く',
          '- コードが何をしているかの説明: 変数名・関数名を直して、説明が要らないコードにする',
          '- 使わなくなったコード: 消す。履歴は git にある',
        ].join('\n'),
      },
    },
    create(context) {
      return {
        Program() {
          for (const comment of context.sourceCode.getAllComments()) {
            if (comment.type !== 'Line' && comment.type !== 'Block') continue;
            if (LINT_DISABLE.test(comment.value)) continue;
            if (MACHINE_READ_COMMENT.some((p) => p.test(comment.value))) continue;
            context.report({ loc: comment.loc, messageId: 'noComment' });
          }
        },
      };
    },
  },
  'no-use-effect': {
    meta: {
      type: 'problem',
      schema: [],
      messages: {
        noEffect: [
          '{{name}} は画面や機能のコードでは使えません。やりたいことに合う書き方を選んでください。',
          '- props や state から値を作る: 描画中に計算する。state を戻したいときは key を変える',
          '- ユーザーの操作に反応する: その操作のイベントハンドラに書く',
          '- サーバーから読み込む: TanStack Query の useQuery / useMutation',
          '- 外部の今の値を読む: useSyncExternalStore。zustand の store はそのままフックで読む',
          '- URL の状態に合わせる: TanStack Router の search params / loader',
          '- フォームに初期値を入れる: defaultValue、または初期値ごとに key を変えて作り直す',
          '- 一度だけの初期化: コンポーネントの外(モジュールの読み込み時)で呼ぶ',
          'どれにも当てはまらないときは、その外部の仕組み専用のフックを作り、.oxlintrc.json の許可リストに足す相談をしてください。任意の関数を受け取って実行するだけのフック(useMountEffect など)は作れません。',
        ].join('\n'),
      },
    },
    create(context) {
      const imports = reactImports();
      return {
        ImportDeclaration: (node) => recordReactImport(node, imports),
        CallExpression(node) {
          const name = effectHookName(node, imports);
          if (name) {
            context.report({ node, messageId: 'noEffect', data: { name } });
          }
        },
      };
    },
  },
  'no-generic-effect-hook': {
    meta: {
      type: 'problem',
      schema: [],
      messages: {
        genericEffect:
          '呼び出し側から渡された関数 {{name}} を effect の中でそのまま実行しています。これは名前を変えた useEffect で、禁止の抜け道になります。フックがやることを中に固定し、渡された関数は外部のイベントが起きたときにだけ呼んでください(例: window の resize リスナーや WebSocket の message ハンドラの中)。',
      },
    },
    create(context) {
      const imports = reactImports();
      return {
        ImportDeclaration: (node) => recordReactImport(node, imports),
        CallExpression(node) {
          if (!effectHookName(node, imports)) return;
          const fn = enclosingFunction(node);
          const [effect] = node.arguments;
          if (!fn || !effect) return;
          const names = callerSuppliedFunctions(fn);
          const body =
            effect.type === 'CallExpression' && calleeName(effect.callee) === 'useCallback'
              ? (effect.arguments[0] ?? effect)
              : effect;
          const name =
            effect.type === 'Identifier' && names.has(effect.name)
              ? effect.name
              : directlyCalled(body, names);
          if (name) {
            context.report({
              node,
              messageId: 'genericEffect',
              data: { name },
            });
          }
        },
      };
    },
  },
};

module.exports = { meta: { name: 'simplekanban' }, rules };
