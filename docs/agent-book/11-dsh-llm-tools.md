# DSH 的模型接入与工具执行

# DSH 的模型接入与工具执行

## 本章目标

跟踪模型 adapter、统一调用服务、工具 schema 和工具执行的职责分工。

## 模型侧与执行侧

```mermaid
sequenceDiagram
  participant A as AgentLoop
  participant P as SystemPrompt
  participant L as LlmRuntime
  participant D as Provider Adapter
  participant T as Tools
  A->>P: 组装请求上下文
  A->>L: prepareCall / stream
  L->>D: provider 请求
  D-->>L: 流式响应
  L-->>A: 文本或工具调用
  A->>T: 执行已注册工具
  T-->>A: 结果
  A->>A: 记录并决定下一步
```

LLM adapter 处理供应商差异；AgentLoop 拥有循环决策；Tools 服务拥有能力注册与派发。分离后可替换模型适配器而保留循环，也可添加工具而不改模型通信层。

## 阅读入口

模型实现从 `packages/llm/llm/src/index.ts` 的 `LlmRuntime` 和 `types.ts` 开始；添加 adapter 的步骤见 [adding-an-llm-adapter](../cookbook/adding-an-llm-adapter.md)。工具服务从 `packages/core/tools/src/index.ts` 开始；AgentLoop 的响应处理在 `packages/core/agent-loop/src/agent.ts`。SystemPrompt 如何获得工具定义见 `packages/core/system-prompt/` 及工具包实现。

读源码时沿着接口追三段：调用请求从哪产生、provider 结果如何规范化、模型工具调用由谁执行并记录。不要把 adapter 的工具调用结果误认为工具已经执行。

## 理解问题

1. 更换 LLM adapter 时，哪些循环行为原则上不必改变？
2. 工具 schema 是由模型供应商执行，还是由 DSH 暴露并执行？
3. 流式响应中途失败，哪些层分别需要处理错误？
