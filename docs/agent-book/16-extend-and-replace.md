# 扩展与替换 DSH 能力

## 本章目标

把“一切皆插件”转成实际决策：何时新增工具或 provider，何时替换现有实现，何时必须改变核心流程，以及如何验证组合结果。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 新增能力 | 工具或独立插件 | `packages/core/tools/` 与 cookbook |
| 替换模型实现 | LlmAdapter 注册 | `packages/llm/llm/src/index.ts` |
| 组合验证 | profile、测试、生命周期 | 配置与对应测试 |


## 先找合适的扩展点

```mermaid
flowchart TD
  R[新需求] --> Q{已有服务或事件能表达吗?}
  Q -->|新增独立能力| A[增加插件 / 工具 / adapter]
  Q -->|替换实现| P[实现相同服务并更新组合配置]
  Q -->|没有合适扩展点| C[确认是否需要核心 API 变化]
  A --> V[类型、生命周期、权限与错误验证]
  P --> V
  C --> V
  V --> T[测试 + profile 运行验证]
```

优先沿已有服务定义、事件和扩展 API 实现。新增工具通常只增加一项可用能力；替换 provider 则影响所有注入该服务的消费者。改变 `agent-loop` 会牵动请求、事件、恢复和 SDK 投影，属于更宽的行为变化。DSH 架构对新行为优先使用扩展点，而不是随意修改核心 Loop。

## 替换不是改一个类名

替代实现至少要检查：

- 消费者实际依赖的方法和返回语义是否完整。
- 注册是否随 Cordis 生命周期撤销，provider 更新后 consumer 如何重新激活。
- 错误、取消、并发和资源释放是否保持预期。
- 模型可见输入是否仍写入 Session 并可恢复。
- profile/bundle 的插件解析与配置是否真的加载了新实现。

Cordis 允许插件组合，不自动保证任意两个插件组合都兼容。运行配置是系统行为的一部分，不能仅凭源码类型通过就宣称替换有效。

## 练习：从工具到 adapter

先运行 `docs/agent-book/examples/03-dsh-tools.ts`，识别工具 provider、schema 消费者和执行器；再读 [添加工具教程](../cookbook/adding-a-tool.md)。然后阅读 [添加 LLM adapter 教程](../cookbook/adding-an-llm-adapter.md)，比较 adapter 与工具的责任：adapter 转换模型协议，Loop 决定是否执行工具，工具执行器负责外部动作。不要通过独立 package bin 或 demo 作为 DSH 应用启动入口；应用运行须经支持的 `dsh` profile。

真正改动仓库功能时，还应查看 `docs/architecture.md`、对应包 README、升级指南和 Session 格式要求。这里的练习说明设计关系，不替代包的权威 API 文档。

## 可运行实验：替换 provider 而不改 Loop

```sh
node --import tsx/esm docs/agent-book/examples/05-replace-llm-provider.ts
```

这个实验在同一个 Cordis `Context` 中先注册一个 `book-replace` adapter，完成一次 `ctx.llm.stream()`，再释放旧注册并让第二个 adapter 接管同一 provider。调用方只依赖 provider 名称和统一流接口，没有改变。真实应用中还要用 profile/bundle 组合和 AgentLoop 验证模型元数据、错误、取消、Session checkpoint 及切换期间的可用性；这个最小实验只证明 provider 注册与替换关系。

```mermaid
sequenceDiagram
  participant C as Consumer
  participant R as LlmRuntime
  participant A as 第一 adapter
  participant B as 替换 adapter
  C->>R: stream(provider=book-replace)
  R->>A: 转发请求
  A-->>C: 第一实现
  Note over R,A: 释放旧 registration
  C->>R: 同样的 stream 请求
  R->>B: 转发请求
  B-->>C: 替换实现
```

## 思考题

1. 增加一个新工具和替换 `ctx.llm` provider，影响范围有什么区别？
2. 一个替代 provider 类型兼容但生命周期不兼容，会出现什么问题？
3. 哪些证据能证明 profile 确实加载了预期实现？
