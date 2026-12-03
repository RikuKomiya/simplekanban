# SimpleKanban — Agent Guide

Linear ライクなカンバンタスク管理。設計契約は [ARCHITECTURE.md](./ARCHITECTURE.md) — **テーブル・型・エンドポイントを変える時は必ず両方更新する**。

## コマンド

```sh
bun install            # ルートで(Bun workspaces)
bun run build          # turbo: 全パッケージビルド(web の dist は server の assets になる)
bun run typecheck      # turbo: 全パッケージ tsc --noEmit + e2e
bun run test           # turbo: bun test(shared, cli)
bun run check          # oxfmt --check + oxlint ラチェット(CI と同じ)
bun run format         # oxfmt で整形
bun run test:e2e       # e2e(scripts/e2e-serve.sh が server :8790 / web :5190 を起動)
bun run test:tooling   # lint プラグインとラチェットのテスト
```

開発起動(2プロセス):
```sh
cd apps/server && bun run dev    # Bun.serve :8787、local.db に自動マイグレーション
cd apps/web && bun run dev       # vite :5173、/api を 8787 に proxy(WS 込み)
```

## 構成

- `packages/db` — Drizzle スキーマ + migrations。スキーマ変更後は `bun x drizzle-kit generate` で SQL 生成
- `packages/shared` — zod schemas / 入力 validation / typed `createApiClient` / 定数。**server と web と cli の契約はここ**
- `apps/server` — Hono。`src/app.ts` がランタイム非依存本体、`src/index.ts` が Workers(+ WorkspaceRoom DO)、`src/dev.ts` が Bun 開発エントリ
- `apps/web` — React 19 + TanStack Router/Query + Tailwind v4。デザイントークンは `src/styles/index.css`
- `packages/cli` — `kan` CLI(`node dist/index.js`)

## Agent 向け API アクセス

- API キー: Web の Settings → API Keys で発行(`sk_` プレフィックス、`Authorization: Bearer`)
- 機械可読仕様: `GET /api/v1/openapi.json`
- CLI: `kan auth login --url <url> --key <sk_...>` → 全コマンド `--json` 対応。`kan api <method> <path>` で任意エンドポイント
- mutation には `x-client-id` ヘッダを付けると WS echo 抑制される

## 規約

- **コメントは書かない**(`simplekanban/no-comments`)。理由はテスト・関数名・コミットメッセージ/PR で伝える
- **`apps/web` で `useEffect` / `useLayoutEffect` を使わない**(`simplekanban/no-use-effect`)。描画中の計算・イベントハンドラ・TanStack Query・`useSyncExternalStore`・`key` によるリセットで書く。外部の仕組みに繋ぐ専用フックだけ `.oxlintrc.json` で許可する
- lint を無効化するコメントは書かない。既存の違反は `lint/baseline.json` にあり、増やせない(直したら下がった baseline をコミットする)
- `.oxlintrc.json` / `.oxfmtrc.json` / `lefthook.yml` / `lint/baseline.json` は人の指示なしに変えない
- UI の振る舞いを変えたら `e2e/` のテストも足す・直す

- TypeScript strict / ESM / any 禁止。zod は v3 API(`zod ^3.25`)
- API レスポンスは `{data}` / `{error:{code,message}}` 封筒。Date は ISO 文字列に serialize
- issue の並びは fractional ordering(`sortOrderBetween`)。チーム内連番は INSERT 時に原子的採番
- mutation 時は activity 記録 + notification + realtime publish を忘れない(`apps/server/src/sideeffects.ts`)
