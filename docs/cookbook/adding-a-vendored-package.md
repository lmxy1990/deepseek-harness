# 实操手册：添加一个 vendored 包


当 harness 需要引入另一个 Cordis 依赖（如 `@deepseek-ai/cordis-plugin-http`）时，可以将其作为固定版本的源码 **vendor** 到 `vendor/` 下，而非作为 NPM 依赖添加。本指南介绍新增 vendored 包时涉及的目录和配置。

## 1. 复制源码

```
vendor/<dir>/
  package.json     # from upstream; rescope the name, keep exports/type (publishable release member, no private flag)
  tsconfig.json    # extends ../../tsconfig.base.json (see configuration below)
  src/             # the upstream src/ verbatim
  README.md LICENSE # if upstream ships them
```

`tsconfig.json` 与其他 vendored 包保持一致：`rootDir: src`、`outDir: lib/types`、上游代码所需的严格性放宽项，以及对所导入的每个其他 vendored 包的 `references` 条目：

```jsonc
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "rootDir": "src", "outDir": "lib/types",
    "noUncheckedIndexedAccess": false, "exactOptionalPropertyTypes": false,
    "noImplicitOverride": false, "noUnusedLocals": false, "noUnusedParameters": false
  },
  "include": ["src"],
  "references": [{ "path": "../cordis" }, { "path": "../cosmokit" }]
}
```

`package.json` 的常见设置：改写 `name` 的 scope（[映射](../rescope.md)），保留上游的 `exports`/`type`；声明元数据指向 `lib/types`；发布 `.d.ts` 与 `.d.ts.map` 声明输出；在 `peerDependencies` 中列出其 Cordis 依赖（与上游 manifest（元数据清单）一致）。vendor 一个包往往意味着同时引入它的上游依赖（如 `@deepseek-ai/cordis-plugin-http` 会拉入 `@deepseek-ai/cordis-fetch-file`）。

vendored TypeScript 源码中的本地相对导入/导出在复制后使用显式 `.ts` 后缀。这是仓库本地构建与上游的差异：`rewriteRelativeImportExtensions` 输出 `.js` 运行时导入，而声明文件保留显式 `.ts` 后缀，使 NodeNext/Node16 的 TypeScript 消费方能够解析。

## 2. 在根配置中注册

| 文件 | 修改内容 |
|---|---|
| `tsconfig.base.json` | 在 `paths` 中添加 `"<npm-name>": ["./vendor/<dir>/src"]` |
| `tsconfig.host.json` | 在 `references` 中添加 `{ "path": "./vendor/<dir>" }`（置于 `packages/*` 条目之前；vendored 代码只经 host 聚合进图） |
| `scripts/rescope-vendor.ts` | 添加上游名称与作用域名称的映射；相关名称见 [重命名表](../rescope.md) |
以下由 glob 自动覆盖，无需手动编辑：根 `package.json` 的 workspaces（`vendor/*`）、`tsdown.config.ts`、`.oxlintrc.json`。默认 Vitest 包含规则不会发现 `vendor/` 下的测试；保留的回归测试应放在 `scripts/` 下，或注册显式测试目标。只有当构建配置与根默认值不同时（双 ESM/CJS 或多入口——参见 `vendor/schemastery` 和 `vendor/logger-console`），才需要单独的 `vendor/<dir>/tsdown.config.ts`；其入口应读取 `lib/types` 下输出的 JS。

## 3. 本地实验

```sh
pnpm run typecheck
pnpm run build
```

源码 `paths` 映射只在 `tsconfig.base.json` 存在一份，服务所有图。vendored 源码通过自身的 `vendor/<dir>/tsconfig.json` 加入 project-reference 图，而不是被直接拉入某个聚合 TypeScript 项目（[布局](../development.md#typescript-project-layout)）。
