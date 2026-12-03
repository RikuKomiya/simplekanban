import { describe, it } from 'node:test';
import { RuleTester } from 'oxlint/plugins-dev';
import plugin from './plugin.cjs';

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parserOptions: { lang: 'tsx' } },
});
const { rules } = plugin;

ruleTester.run('no-use-effect', rules['no-use-effect'], {
  valid: [
    'useSyncExternalStore(subscribe, getSnapshot);',
    'const onTick = useEffectEvent(() => {});',
    'useWindowSize();',
    'effects.useEffect(() => {});',
    'import { useEffect } from "./effects"; effects.useEffect(() => {});',
    'import { useMemo as run } from "react"; run(() => 1, []);',
  ],
  invalid: [
    {
      code: 'useEffect(() => {}, []);',
      errors: [{ messageId: 'noEffect' }],
    },
    {
      code: 'React.useEffect(() => {});',
      errors: [{ messageId: 'noEffect' }],
    },
    {
      code: 'useLayoutEffect(() => {}, [a]);',
      errors: [{ messageId: 'noEffect' }],
    },
    {
      code: 'React.useInsertionEffect(() => {});',
      errors: [{ messageId: 'noEffect' }],
    },
    {
      code: 'import { useEffect as run } from "react"; run(() => {}, []);',
      errors: [{ messageId: 'noEffect' }],
    },
    {
      code: 'import * as R from "react"; R.useEffect(() => {});',
      errors: [{ messageId: 'noEffect' }],
    },
    {
      code: 'import Lib from "react"; Lib.useLayoutEffect(() => {});',
      errors: [{ messageId: 'noEffect' }],
    },
  ],
});

ruleTester.run('no-generic-effect-hook', rules['no-generic-effect-hook'], {
  valid: [
    `function useWindowResize(handler) {
			const onResize = useEffectEvent(handler);
			useEffect(() => {
				const listener = () => onResize(window.innerWidth);
				window.addEventListener("resize", listener);
				return () => window.removeEventListener("resize", listener);
			}, []);
		}`,
    `function useRealtime(workspaceId, onEvent) {
			const handle = useEffectEvent(onEvent);
			useEffect(() => {
				const socket = new WebSocket(url(workspaceId));
				socket.addEventListener("message", (event) => handle(event));
				return () => socket.close();
			}, [workspaceId]);
		}`,
    `function useDocumentTitle(title) {
			useEffect(() => {
				document.title = title;
			}, [title]);
		}`,
  ],
  invalid: [
    {
      code: `function useMountEffect(effect) {
				useEffect(effect, []);
			}`,
      errors: [{ messageId: 'genericEffect' }],
    },
    {
      code: `function useMountEffect(effect) {
				const onMount = useEffectEvent(effect);
				useEffect(() => onMount(), []);
			}`,
      errors: [{ messageId: 'genericEffect' }],
    },
    {
      code: `const useUpdateEffect = (effect, deps) => {
				useEffect(() => {
					effect();
				}, deps);
			};`,
      errors: [{ messageId: 'genericEffect' }],
    },
    {
      code: `function useSubscription(subscribe, handler) {
				useEffect(() => {
					return subscribe(handler);
				}, [subscribe, handler]);
			}`,
      errors: [{ messageId: 'genericEffect' }],
    },
    {
      code: `import { useEffect as run } from "react";
			function useMountEffect(effect) {
				run(effect, []);
			}`,
      errors: [{ messageId: 'genericEffect' }],
    },
    {
      code: `function useStable(effect) {
				useEffect(useCallback(() => effect(), [effect]));
			}`,
      errors: [{ messageId: 'genericEffect' }],
    },
    {
      code: `function useLifecycle({ onMount }) {
				useLayoutEffect(() => {
					onMount?.();
				}, []);
			}`,
      errors: [{ messageId: 'genericEffect' }],
    },
  ],
});

ruleTester.run('no-comments', rules['no-comments'], {
  valid: [
    'const total = price * count;',
    '/// <reference types="vite/client" />',
    '// @ts-expect-error upstream type is wrong\nconst a = b;',
    'const mod = import(/* @vite-ignore */ url);',
    'const x = /* #__PURE__ */ make();',
    '// oxlint-disable-next-line no-console\nconsole.log(1);',
  ],
  invalid: [
    {
      code: '// 少し待ってからフォーカスする\nfocus();',
      errors: [{ messageId: 'noComment' }],
    },
    {
      code: '/** ユーザーを返す */\nfunction getUser() {}',
      errors: [{ messageId: 'noComment' }],
    },
    {
      code: 'const a = 1; /* inline */\n// TODO: later\nconst b = 2;',
      errors: [{ messageId: 'noComment' }, { messageId: 'noComment' }],
    },
    {
      code: '// biome-ignore lint/correctness/useExhaustiveDependencies: reset\nrun();',
      errors: [{ messageId: 'noComment' }],
    },
  ],
});
