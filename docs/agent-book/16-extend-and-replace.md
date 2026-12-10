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

真正改动实现时，应先从本书的源码映射进入对应包 README、服务类型、provider、consumer 和测试；涉及持久化事件时还要确认当前 Session 格式与恢复行为。这里的练习说明设计关系，不替代包的 API 文档。

## 可运行实验：替换 provider 而不改 Loop

```sh
node --import tsx/esm docs/agent-book/examples/05-replace-llm-provider.ts
```

这个实验分别创建两套相同的 Cordis/AgentLoop 组合，只替换注册到同一 provider 名称 `book-replace` 的 adapter：第一套使用仓库的 `MockAdapter`，第二套使用本书的 `BookAdapter`。两次运行都经过同一个 AgentLoop、同一个 `greet` 工具和相同的 Session 观察逻辑，并都完成“两次模型请求 + 一次工具结果”。它证明的是：consumer 和 Loop 只依赖统一 LLM 接口时，可以在不修改它们的情况下换掉 adapter 实现。它不是同一运行中对 adapter 做热切换；真实应用还要通过 profile/bundle 组合验证实际加载的实现、模型元数据、错误、取消和 Session checkpoint。

```mermaid
sequenceDiagram
  participant C as Consumer
  participant R as LlmRuntime
  participant A as 第一 adapter
  participant B as 替换 adapter
  C->>R: stream(provider=book-replace)
  R->>A: 转发请求
  A-->>C: 第一实现
  Note over C,R: 第二次实验重新创建相同组合，仅更换 adapter
  C->>R: 相同 provider / 相同 AgentLoop 调用
  R->>B: 转发请求
  B-->>C: 替换实现
```

## 扩展点决策表

| 需求 | 首选扩展点 | 通常不需要改 | 必须额外验证 |
|---|---|---|---|
| 增加一个文件/业务操作 | `ctx.tools.register()` | AgentLoop、LLM adapter | schema、guard、失败、结果呈现、Session 记录 |
| 接入新的模型供应商协议 | `ctx.llm.registerAdapter()` | AgentLoop、Tools | model metadata、stream 转换、错误、取消 |
| 增加系统说明或动态环境资料 | `ctx.systemPrompt.section()` / `context()` | provider adapter | 顺序、scope、模型可见性、恢复 |
| 在 step 前增加策略 | `agent/pre-step` 等已有事件 | Loop 主控制流 | waterfall/next、取消、重复执行 |
| 替换压缩策略实现 | `ctx.compaction` 的 `CompactionEngine` provider | AgentLoop、Tools、LLM adapter | range、摘要失败、并发、Session surface |
| 替换 Session 后端 | `ctx.sessionPersistence` 的 `SessionPersistence` provider | AgentLoop 的基本控制 | flush、恢复、兼容格式、失败保证 |

这张表体现“一切皆插件”的真正价值：新算法如果能满足既有 seam，就可以只替换对应 provider，其他模块保持不动；如果需求跨越多个 seam，就应明确每一层的责任，而不是把逻辑塞进一个万能插件。

## 替换 provider 的验证清单

以 `05-replace-llm-provider.ts` 为最小例子，替换 adapter 后至少验证五件事：consumer 不需要改调用代码；新实现能够注册到预期 route；相同 AgentLoop 与工具组合仍能完成任务；错误与取消语义仍然成立；模型可见输入和关键结果仍可由 Session 恢复。若要研究“运行中卸载旧 adapter 再由新 adapter 接管”，还需要单独编写生命周期实验，不能由当前示例推断。生产 profile 还要额外验证配置确实选择了新实现，而不是只在测试 Context 中成功。

## 思考题

1. 增加一个新工具和替换 `ctx.llm` provider，影响范围有什么区别？
2. 一个替代 provider 类型兼容但生命周期不兼容，会出现什么问题？
3. 哪些证据能证明 profile 确实加载了预期实现？
