# DSH 的运行时总图

## 本章目标

从应用组合一路跟到一次工具往返，理解 AgentLoop、Cordis 服务、Session 和 provider adapter 之间真实的调用次序。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 组合入口 | Profile / Cordis Loader | `profiles/`、bundle 配置与 Loader |
| 循环实现 | ReactLoopAgent | `packages/core/agent-loop/src/agent.ts` |
| 请求事实 | request/header 与 Session | `buildRequest()`、`packages/core/session/` |


## 从启动组合到请求闭环

```mermaid
flowchart TB
  Profile[dsh profile / bundle] --> Loader[Cordis Loader]
  Loader --> Plugins[插件依赖与服务 provider]
  Plugins --> Factory[AgentLoop create / resume]
  Factory --> Agent[ReactLoopAgent]
  Agent --> Pre[preStep: 选模型 / 工具 / prompt]
  Pre --> Request[prepareRequest + buildRequest]
  Request --> LLM[ctx.llm adapter stream]
  LLM --> Decision{最终文本还是工具调用?}
  Decision -->|工具调用| Execute[ctx.tools.execute]
  Execute --> Events[assistant / tool Session events]
  Events --> Pre
  Decision -->|最终文本| End[turn 结束 / 状态通知]
```

图中的插件组合决定有哪些实现可用；一次 Agent 实例再持有自己的 Session、输入队列和当前活动阶段。Profile 是否启用某插件，要看实际 Loader 配置，不能从 package 存在推断。

## 从 API 到单次 step

1. [AgentLoop 服务](../../packages/core/agent-loop/src/index.ts) 的 `create()` 建立 Agent 与 Session；`resume()` 从持久化会话恢复所需状态并创建运行实例。两者不是简单构造同一个空对象。
2. [ReactLoopAgent](../../packages/core/agent-loop/src/agent.ts) 的 `kick()` 持有 driver，反复调用 `turn()`，直到没有待继续工作或发生终止。
3. `turn()` 建立 turn 生命周期并调用 `preStep()`。`preStep()` claim 输入、固定当前模型选择、调用 `tools.resolve()`、`systemPrompt.assemble()`，再通过 `agent/pre-step` waterfall 允许 admission、checkpoint、compaction 等插件参与。
4. `prepareRequest()` 发出 `agent/request` waterfall，调用 `llm.prepareCall()` 解析 adapter 与有效调用参数。模型选择要在 step 准备前完成；请求钩子不能悄悄更换已固定的 provider/model。
5. `buildRequest()` 记录 canonical request header 和必要的工具变更事件，从 Session 的 surface 派生消息，构造冻结的请求。运行时并非每次都把整份事件日志直接发送给模型。
6. `step()` 消费统一流。文本、工具调用和结束原因走不同处理路径；工具执行结果被记录后，后续 step 再从新 Session surface 构造请求。

## 完整追踪一次请求

```mermaid
sequenceDiagram
  participant I as inbox
  participant A as AgentLoop
  participant P as SystemPrompt / Tools
  participant S as Session
  participant L as LlmRuntime
  participant X as Tool executor
  I->>A: followup / claim 当前输入
  A->>A: turn/start → preStep
  A->>P: assemble prompt、resolve tools
  A->>S: 追加 request/header 与 request/context
  A->>L: prepareCall → stream
  L-->>A: assistant 流与 tool call
  A->>S: assistant/message、tool/call
  A->>X: execute 已解析工具
  X-->>A: tool/result
  A->>S: 追加结果与 step/end
  A->>A: 下一 step 重新派生请求
  A->>S: turn/end
```

阅读这条链时，先问每个节点产生了什么事实，再问这些事实由哪个投影消费者读取。`request/header` 不是模型正文，`assistant/message` 也不是 provider 原始流；它们分别服务于恢复、审计和后续请求构造。可运行示例会打印实际事件顺序：

```sh
node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts
```

## 调用链的三个时间尺度

| 单位 | 含义 | 典型事件/实现 |
|---|---|---|
| turn | 一段被 Agent 驱动器作为整体管理的工作 | `turn/start`、`turn/end`，`turn()` |
| step | 一次模型响应及其工具处理阶段 | `step/start`，`preStep()`、`step()` |
| request | 一次实际 provider 调用；某些准备/重试路径还会影响请求系列 | `prepareRequest()`、`buildRequest()`、`llm/stream` |

因此一个 turn 可以包含多个 step；一个 step 通常有一次模型请求，但压缩摘要等独立 LLM 用途不应混淆成普通用户响应。工具调用本身不是模型执行动作，而是响应中由宿主解释并派发的结构化请求。

## 建议源码顺序与验证

先读 `agent-loop/src/index.ts` 的 create/resume，再按 `agent.ts` 中 `kick()` → `turn()` → `preStep()` → `prepareRequest()` → `buildRequest()` → `step()` 跟读。之后对照 `loop.spec.ts`、`tool-calls.spec.ts`、`request-reconstruction.spec.ts` 与 `resume.spec.ts`，确认测试分别覆盖什么，而不把一个通过结果泛化成所有 profile 行为。

运行完整 mock 往返：

```sh
node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts
```

该实验启动真实 DSH AgentLoop 服务，但模型 adapter 是固定响应，不联网。它验证一 turn、两 step、工具结果进入下一请求，以及 Session 事件序列；不验证真实 provider、权限弹窗或完整应用 profile。

## 思考题

1. Profile、Cordis Loader 和 AgentLoop 分别决定什么？
2. `preStep()` 与 `buildRequest()` 各自处理哪些输入？
3. 一个工具调用往返中，哪些事实必须在下一次请求前能从 Session 重建？
