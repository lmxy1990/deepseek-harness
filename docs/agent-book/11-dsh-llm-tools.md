# DSH 的模型接入与工具执行

## 本章目标

分清统一 LLM 接口、provider adapter、工具定义、step 工具集和 executor，跟踪一次模型提出工具调用后宿主如何执行并记录结果。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| provider 路由 | LlmRuntime.registerAdapter() | `packages/llm/llm/src/index.ts` |
| 工具集合 | ToolsService.resolve() | `packages/core/tools/src/index.ts` |
| 副作用执行 | ToolsService.execute() | Tools executor 插件 |


## 一次工具往返

```mermaid
sequenceDiagram
  participant A as ReactLoopAgent
  participant L as LlmRuntime
  participant P as Adapter
  participant T as ToolsService
  participant X as Executor
  participant S as Session
  A->>L: prepareCall(config)
  A->>L: stream(request)
  L->>P: provider 协议请求
  P-->>L: 统一 StreamChunk
  L-->>A: assistant 响应 / tool calls
  A->>S: 记录 assistant/tool call 事实
  A->>T: execute(已解析调用, step toolSet)
  T->>X: 选定 executor 执行
  X-->>T: 结构化结果
  T-->>A: ToolBatchResult
  A->>S: 记录有序 tool result
  A->>A: 下一 step 重建请求
```

## LLM 层做什么

[LLM runtime](../../packages/llm/llm/src/index.ts) 中 `LlmAdapter` 表达 provider 适配器能力；`LlmRuntime.registerAdapter()` 把 provider 路由到 adapter；`prepareCall()` 解析实际调用准备，`stream()` 输出 DSH 统一流。这样 AgentLoop 不必为每个供应商协议重复编写对话控制。

流式 delta 是未完成响应的增量，不等于已经提交的 assistant 事件。Loop 根据最终流状态构造稳定消息、处理失败和结束原因。Adapter 转换协议，但不决定 DSH 是否执行工具、是否再问模型或何时结束 turn。

## Tools 层做什么

[ToolsService](../../packages/core/tools/src/index.ts) 的 `register()` 接受工具定义并返回生命周期 disposer；`resolve()` 根据 Agent、模型和当前上下文解析一个 step 可见的 `ResolvedToolSet`；`execute()` 将已解析的执行输入交给适用的 executor。Native executor 的安装见 [tool-executor-native](../../packages/core/tool-executor-native/src/index.ts)。

工具至少分为四种信息：给模型看的 name/description/parameters、程序的 execute 实现、结果 schema/presentation，以及宿主侧策略。schema 让模型知道可提出什么请求，但不是授权；模型返回一个合法名称也不代表操作一定成功。

工具集按 step 解析有明确用途：本次请求的 schema 与执行归属应对应同一组工具。读取 `resolve()` 时跟进其 disposer 和 executor 选择，不能仅凭“冻结工具集”推断插件卸载后的工具函数永远有效。

## 可运行实验

```sh
node --import tsx/esm docs/agent-book/examples/03-dsh-tools.ts
node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts
```

第一个实验组装 SystemPrompt、Tools、NativeExecutor 和问候工具，验证 schema、提示词贡献、执行结果与卸载清理；第二个实验进一步由 mock adapter 驱动真实 AgentLoop。它们不访问真实 provider。

## 阅读路径

从 `agent.ts` 的 `prepareRequest()`、`step()` 开始，跳到 `LlmRuntime.prepareCall()` 与 `stream()`，再看 `ToolsService.register()`、`resolve()`、`execute()` 和 executor 协议。最后查 `tool-calls.spec.ts`、工具批次测试和 adapter 测试，验证并行度、调用失败、结果排序及取消语义。

## 思考题

1. Adapter 收到模型 tool call 后，为什么仍由 Loop 决定派发？
2. 为什么请求中可见 schema 不能替代程序侧权限检查？
3. 注册 disposer、step toolSet disposer 与 executor 生命周期各自管理什么？
