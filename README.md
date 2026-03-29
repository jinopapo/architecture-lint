# architecture-lint

Mermaid で書いたディレクトリ依存図から、`eslint-plugin-boundaries` を使う ESLint 設定を生成する CLI です。
依存ルールは Mermaid の矢印をそのまま `boundaries/element-types` に変換します。
自己依存を含め、Mermaid に明示していない依存は許可されません。
`subgraph` を使って同一レイヤーを表現した場合は、同一レイヤー内の依存に循環がないことも検証します。

## 使い方

```bash
npm install
node ./bin/architecture-lint.js ./examples/sample.mmd
```

生成先プロジェクトでは `eslint-plugin-boundaries` を別途インストールしてください。

```bash
npm install -D eslint eslint-plugin-boundaries
```

出力例:

```js
import boundaries from "eslint-plugin-boundaries";

export default [
  {
    plugins: {
      boundaries
    },
    settings: {
      "boundaries/elements": [
        { type: "apps_web", pattern: "apps/web/**/*" },
        { type: "packages_feature", pattern: "packages/feature/**/*" },
        { type: "packages_shared", pattern: "packages/shared/**/*" }
      ]
    },
    rules: {
      "boundaries/element-types": [
        "error",
        {
          default: "disallow",
          rules: [
            { from: "apps_web", allow: ["packages_feature", "packages_shared"] },
            { from: "packages_feature", allow: ["packages_shared"] },
            { from: "packages_shared", allow: [] }
          ]
        }
      ]
    }
  }
];
```

## Mermaid の書式

`graph` / `flowchart` と `A --> B` 形式をサポートします。ノードにはエイリアスをつけられ、エイリアス定義が後ろにあっても解決されます。

```mermaid
flowchart LR
  app[apps/web] --> feature[packages/feature]
  app --> shared[packages/shared]
  feature --> shared
```

同一レイヤー依存を扱いたい場合は `subgraph` でグルーピングします。同一 `subgraph` 内の依存も、Mermaid に明示したものだけが対象で、さらに循環がない場合のみ許可されます。

```mermaid
flowchart TD
  subgraph domain [domain]
    user[packages/domain-user] --> order[packages/domain-order]
  end

  app[apps/web] --> user
```

次のような同一レイヤー内の循環依存はエラーになります。

```mermaid
flowchart TD
  subgraph domain [domain]
    user[packages/domain-user] --> order[packages/domain-order]
    order --> user
  end
```

## オプション

```bash
node ./bin/architecture-lint.js input.mmd --output eslint.config.js
node ./bin/architecture-lint.js input.mmd --format legacy
node ./bin/architecture-lint.js input.mmd --base-dir src
```

`--format legacy` を使うと `.eslintrc.cjs` 向けの CommonJS 形式を出力します。
`--base-dir` を使うと、`apps/web/**/*` の代わりに `src/apps/web/**/*` のようなグロブを生成できます。

## 典型的なワークフロー

```bash
node ./bin/architecture-lint.js ./architecture.mmd --base-dir src --output eslint.config.js
```

```js
import generatedConfig from "./eslint.config.js";

export default [
  ...generatedConfig
];
```
