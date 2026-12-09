# DSH 的提示词、上下文与压缩

# DSH 的提示词、上下文与压缩

## 本章目标

从系统提示词组装走到请求 admission 和 compaction，理解 DSH 如何管理模型可见内容。

## 请求形成

```mermaid
flowchart LR
  I[静态指令/变量] --> SP[SystemPrompt]
  X[插件注入上下文] --> SP
  T[工具定义] --> SP
  S[Session 派生历史] --> B[Agent 请求构造]
  SP --> B
  B --> A[请求 admission]
  A --> M[LLM]
  A -->|压力过高| C[Compaction]
  C --> B
```

提示词组装、运行时上下文注入与历史压缩是相关但不同的机制。前两者决定当前请求添加什么；压缩改变可供后续请求使用的历史表示。系统需要让提示词来源明确，并防止插件注入变成不可追踪的隐藏输入。

## DSH 实现位置

`packages/core/system-prompt/src/index.ts` 提供 section、context、tools、variable、assemble 等组织能力；AgentLoop 的 `prepareRequest()`、`buildRequest()` 及 runtime context 负责请求准备。`packages/compaction/compaction-basic/src/index.ts` 响应 Agent 生命周期并判断是否压缩；`region.ts` 选择区间，`summarizer.ts` 生成摘要。可结合 `packages/llm/token-meter/` 理解 token 压力的来源。

## 阅读与验证

分别检查：注入内容是否进入请求、是否有 Session 事件支持重建、token 预算是否覆盖工具与系统内容、压缩后交互结构是否完整、摘要失败会如何表现。使用对应包测试作为行为依据，而不是仅凭函数名推断。

## 理解问题

1. SystemPrompt 装配和 Session 历史压缩的输入分别是什么？
2. 注入内容可重建为何是工程要求，而不只是调试便利？
3. token 计量遗漏工具 schema 会造成什么决策偏差？
