# DSH 的模型接入与工具执行

## 本章目标

分清统一 LLM 接口、provider adapter、工具定义、step 工具集和 executor，跟踪一次模型提出工具调用后宿主如何执行并记录结果。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| provider 路由 | LlmRuntime.registerAdapter() | `packages/llm/llm/src/index.ts` |
| step 工具快照 | ToolStep.capture() / ToolRegistry.getAll() | `packages/core/tools/src/step.ts`、`packages/core/tools/src/index.ts` |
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

[ToolsService](../../packages/core/tools/src/index.ts) 的 `register()` 接受工具定义并返回生命周期 disposer；AgentLoop 在 `preStep()` 中通过 `ToolStep.capture()` 从 `ToolRegistry.getAll(agent)` 捕获本 step 声明的工具；`execute()` 将已解析的执行输入交给适用的 executor。原生工具根注册表的安装见 [tool-registry-native](../../packages/core/tool-registry-native/src/index.ts)。

原生根注册表负责把作用域可见的工具交给模型作为直接调用项；具体工具实现由工具定义和共享执行流水线承载。工具至少分为四种信息：给模型看的 name/description/parameters、程序的 execute 实现、结果 schema/presentation，以及宿主侧策略。schema 让模型知道可提出什么请求，但不是授权；模型返回一个合法名称也不代表操作一定成功。

工具集按 step 解析有明确用途：本次请求的 schema 与执行归属应对应同一组工具。阅读 `ToolStep.capture()` 与 `ToolsService.getAll()` 时跟进 step 快照、作用域可见性和 executor 选择，不能仅凭“冻结工具集”推断插件卸载后的工具函数永远有效。

## 可运行实验

```sh
node --import tsx/esm docs/agent-book/examples/03-dsh-tools.ts
node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts
```

第一个实验组装 SystemPrompt、Tools、NativeRegistry 和问候工具，验证 schema、提示词贡献、执行结果与卸载清理；第二个实验进一步由 mock adapter 驱动真实 AgentLoop。它们不访问真实 provider。

## 阅读路径

从 `agent.ts` 的 `prepareRequest()`、`step()` 开始，跳到 `LlmRuntime.prepareCall()` 与 `stream()`，再看 `ToolsService.register()`、`ToolStep.capture()`、`ToolsService.execute()` 和 executor 协议。最后查 `tool-calls.spec.ts`、工具批次测试和 adapter 测试，验证并行度、调用失败、结果排序及取消语义。

## 核心函数阅读卡

| 函数 / 类型 | 文件 | 输入 | 关键责任 | 下游 |
|---|---|---|---|---|
| `LlmRuntime.registerAdapter()` | `packages/llm/llm/src/index.ts` | provider 名称与 `LlmAdapter` | 建立 provider → adapter 路由，并把注册绑定到生命周期 | `prepareCall()` / `stream()` |
| `LlmRuntime.prepareCall()` | 同上 | provider、model、call config | 解析 adapter、模型元数据和有效调用配置 | prepared call 的 `stream()` |
| `LlmRuntime.stream()` | 同上 | 统一 `GenerateOptions` | 路由到 adapter 并输出统一 `StreamChunk` | `ReactLoopAgent.step()` |
| `ToolStep.capture()` | `packages/core/tools/src/step.ts` | `ToolRegistry`、Agent | 捕获本 step 可见工具并得到稳定声明集 | prompt assembly、tool execution |
| `ToolsService.register()` | `packages/core/tools/src/index.ts` | `ToolDefinition` | 把工具、guidance 和生命周期注册到当前 scope | `getAll()` / SystemPrompt |
| `ToolsService.execute()` | 同上 | tool batch、Agent、signal | 经过 guard/waterfall、选择 root/executor、返回批次结果 | AgentLoop 记录 `tool/result` |

把 LLM 与 Tool 两条线并排看会更清楚：adapter 解决“怎么和模型说话”，Tools 解决“模型提出的动作如何映射到宿主能力”。它们在 `ReactLoopAgent` 汇合，但互相不应该接管对方的控制责任。

## 实验：区分 schema、调用意图和真正执行

先运行 `03-dsh-tools.ts`，只观察工具注册和直接执行；再运行 `04-dsh-loop.ts`，观察模型返回 tool call 后由 Loop 派发执行。对照两次实验回答：

1. `greet` 的 schema 在哪一步进入模型请求？
2. 模型返回 `name = greet` 后，哪个组件确认它属于当前 step 的工具集合？
3. 哪个组件真正调用 `execute()`？
4. 工具结果由谁写入 Session，又由谁在下一次请求中重新投影为 message？

最后阅读 `ToolsService.execute()` 周围的 waterfall/guard 分支和工具批次测试。若只看“成功返回字符串”的 happy path，就会错过 Agent 工具层最重要的权限、取消、失败和并发语义。

## 思考题

1. Adapter 收到模型 tool call 后，为什么仍由 Loop 决定派发？
2. 为什么请求中可见 schema 不能替代程序侧权限检查？
3. 注册 disposer、step toolSet disposer 与 executor 生命周期各自管理什么？
