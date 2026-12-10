# Agent 工程实践：从 AI 问答到 DSH 插件化运行时

本教程面向希望理解并开发 Agent Runtime 的工程师，按“需求如何出现—工程如何应对—DSH 如何实现—开发者如何扩展”的顺序展开。它不要求先掌握 DSH，也不把 Agent 描述成神秘的模型能力：重点是模型调用、状态记录、工具执行、上下文构造和控制循环如何组成可靠的软件系统。

## 阅读路径

```mermaid
flowchart LR
  A[问答] --> B[工具调用]
  B --> C[Agent Loop]
  C --> D[上下文限制]
  D --> E[裁剪与压缩]
  E --> F[Session 与记忆]
  F --> G[规划、恢复与持续执行]
  G --> H[Agent Runtime 模块]
  H --> I[DSH 源码]
  I --> J[Cordis 插件实操]
```

每章先建立最小概念模型，再解释它解决的问题，最后指出 DSH 的实现位置。源码会演进，因此链接定位到文件或稳定的概念入口；阅读时以当前源码和测试为准。

## 章节

### 第一部分：从问答到可持续工作的 Agent

1. [从 AI 问答到 Agent](01-chat-to-agent.md)：模型只回答，还是能观察并改变外部世界？
2. [给模型工具](02-tools.md)：工具调用协议、执行器、结果回传与安全责任。
3. [Agent Loop](03-agent-loop.md)：消息、模型、工具和循环如何组成最小运行时。
4. [上下文窗口与上下文管理](04-context.md)：请求上下文如何构造，为什么不能把全部历史一直塞给模型。
5. [裁剪、摘要与压缩](05-compaction.md)：策略差异、信息损失与何时压缩。
6. [Session、短期状态与长期记忆](06-session-memory.md)：区分对话日志、运行状态、检索记忆和摘要。
7. [规划、持续执行与恢复](07-continuation.md)：任务拆分、继续运行、取消、失败和恢复。

### 第二部分：把 Agent 看成软件系统

8. [Agent Runtime 的功能模块](08-runtime-modules.md)：按职责拆解 LLM、Loop、工具、上下文、存储、策略与界面。
9. [同类编码 Agent 的共同问题](09-agent-products.md)：用统一工程维度理解 Codex、OpenCode、Claude Code 等产品，不以易变的功能清单代替架构分析。

### 第三部分：回到 DSH 源码

10. [DSH 的运行时总图](10-dsh-runtime.md)：从启动配置到 Session、AgentLoop 和模型请求。
11. [模型接入与工具执行](11-dsh-llm-tools.md)：LLM adapter、工具注册、模型可见 schema 和执行结果。
12. [提示词、上下文与压缩](12-dsh-context-compaction.md)：SystemPrompt、admission、token 压力与 compaction。
13. [Session、投影与恢复](13-dsh-session.md)：事件日志如何支撑请求重建和恢复。

### 第四部分：Cordis 与实战扩展

14. [Cordis 如何组织插件](14-cordis.md)：Context、服务注入、事件、生命周期和可卸载效果。
15. [在 DSH 中使用内置 ctx](15-use-dsh-ctx.md)：读懂现有插件如何注入依赖、注册工具和监听 Agent 事件。
16. [扩展与替换 DSH 能力](16-extend-and-replace.md)：新增工具、适配器，或通过配置替换插件实现。
17. [源码阅读与验证方法](17-reading-source.md)：从一个用户可见行为反向追踪到实现、测试和配置。

## 建议

第一次阅读按顺序完成前七章，避免先把“记忆”当成一个单一组件。之后可跳到当前任务对应的 DSH 章节。要编写实际 Cordis 插件，可并行阅读仓库的 [Cordis 实操教程](../cordis-tutorial/index.md)；本书负责把插件机制放回 Agent 工程问题中解释。

## 可运行示例

示例按学习顺序放在 `examples/`，均从仓库根目录执行：

| 示例 | 运行命令 | 验证内容 |
|---|---|---|
| 最小工具循环 | `node docs/agent-book/examples/01-minimal-loop.mjs` | 消息、模型决策、工具执行和结果回填 |
| Cordis 服务 | `node --import tsx/esm docs/agent-book/examples/02-cordis-services.ts` | 注入、provider 卸载/替换和隔离 Context |
| DSH 工具 | `node --import tsx/esm docs/agent-book/examples/03-dsh-tools.ts` | schema、提示词贡献、工具执行和 disposer |
| DSH AgentLoop | `node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts` | mock adapter 驱动真实 DSH Loop 的工具往返 |
| provider 替换 | `node --import tsx/esm docs/agent-book/examples/05-replace-llm-provider.ts` | 不修改 consumer，替换同一 provider 的 adapter |
| 动态 context | `node --import tsx/esm docs/agent-book/examples/06-system-prompt-context.ts` | section、动态 context、refresh 与 disposer |
| waterfall 策略 | `node --import tsx/esm docs/agent-book/examples/07-tool-waterfall.ts` | `next()` 委托、deny 短路与工具未执行 |

后六个 TypeScript 示例需要已安装仓库依赖。它们是源码学习实验，不代表独立应用启动方式；示例不访问真实模型服务。

## 源码实验读法

第 10～17 章按“概念 → 源码地图 → 核心函数阅读卡 → 预测行为 → 运行示例 → 观察 Session/请求 → 对照测试”的方式学习。前九章负责建立 Agent 工程认知，后八章负责把这些概念落到 DSH 的真实函数、服务、事件和插件生命周期。阅读时优先记录对象如何流动、谁提交事实、谁拥有失败，而不是背诵行号。
