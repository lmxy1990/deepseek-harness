# 本地测试

测试用于学习代码行为和验证本地实验，不是提交或同步的前置门槛。

常用命令：

```sh
pnpm run test
pnpm run test:expected
pnpm run test:snapshot
pnpm run test:e2e
```

真实 API 测试需要设置 `DEEPSEEK_API_KEY`；未设置时相关测试会跳过。单个 Vitest 用例可用 `-t` 按名称筛选：

```sh
pnpm exec vitest run -t "用例名称"
```

测试快照和夹具属于程序测试数据，不是用户文档。阅读它们时，可从对应测试文件追踪其生成和比较方式。
