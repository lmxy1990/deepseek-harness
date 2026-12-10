# 本地开发

本页记录从源码阅读和本地运行 DeepSeek Harness 所需的基本步骤，不包含发布或贡献流程。

## 环境

根目录 `package.json` 声明了 Node.js 与 pnpm 版本要求。安装依赖：

```sh
pnpm install
```

运行需要模型服务的功能时，在环境变量或根目录 `.env` 中设置 `DEEPSEEK_API_KEY`。不要把密钥提交到 Git。

## 构建与运行

```sh
pnpm run build:artifacts
pnpm dsh web
```

开发 Web 界面时可运行：

```sh
pnpm run dev:web
```

其他常用入口：

```sh
pnpm dsh --profile headless "总结当前工作区"
pnpm run test
pnpm run typecheck
pnpm run lint
```

测试、类型检查和 lint 都是可选的本地学习工具，不会通过 Git hook 或远端工作流自动执行。

## 阅读源码

- [架构概览](architecture.md)
- [包目录说明](../packages/README.md)
- [Cordis 教程](cordis-tutorial/index.md)
- [测试说明](testing.md)
