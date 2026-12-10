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
3. `turn()` 建立 turn 生命周期并调用 `preStep()`。`preStep()` claim 输入、固定当前模型选择、通过 `ToolStep.capture()` 读取当前 Agent 可见工具、调用 `systemPrompt.assemble()`，再通过 `agent/pre-step` waterfall 允许 admission、checkpoint、compaction 等插件参与。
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
  A->>P: ToolStep.capture + assemble prompt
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

## 调用链逐步核对

| 阶段 | 首要函数 | 输入与输出 | 观察重点 |
|---|---|---|---|
| 输入唤醒 | `followup()`、`kick()` | 新消息进入 inbox，driver 开始工作 | inbox 是否被本 turn 或下一 turn claim |
| Turn/step 准备 | `turn()`、`preStep()` | claim 消息、模型选择、工具快照、prompt assembly | `agent/pre-step` 可否拒绝或改写进入请求的消息 |
| 请求准备 | `prepareRequest()` | 固定的模型选择变成 prepared call/config | `agent/request` 不可在此时暗中改变 provider/model |
| 请求构造 | `buildRequest()` | Session surface、请求头、工具 schema 变为 `GenerateOptions` | 事件日志不是直接发送给模型的消息数组 |
| 流处理 | `step()` | 消费 `StreamChunk` 并组装 assistant 响应 | 中间 delta 与稳定的 `assistant/message` 不同 |
| 工具往返 | `ToolsService.execute()` | 已声明调用经策略与 executor 得到 batch result | 工具结果追加后，下一 step 再派生消息 |
| 持久检查点 | `SessionStore.flush()` | 分发 `session/flush` 监听器 | checkpoint policy 在 provider/副作用边界前等待 flush |

表中的函数名是导航入口，不意味着一行函数调用就完成该阶段；继续沿其内部 helper、事件监听器和相邻测试追踪。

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

## 核心函数阅读卡

| 函数 | 上游 | 主要输入 | 主要输出 / 副作用 | 下一跳 | 阅读问题 |
|---|---|---|---|---|---|
| `ReactLoopAgent.kick()` | `followup()` 唤醒 driver | 当前 Agent phase、inbox | 连续驱动 turn，直到没有继续工作 | `turn()` | 为什么 driver 用循环而不是一次调用只跑一个 turn？ |
| `ReactLoopAgent.preStep()` | `turn()` | inbox target、turn/step 位置、model selection | claim 输入、`ToolStep.capture()`、`SystemPrompt.assemble()`、`agent/pre-step` waterfall | `prepareRequest()` | 为什么工具快照和 prompt assembly 必须发生在请求构造之前？ |
| `ReactLoopAgent.prepareRequest()` | `step()` | 已固定的 model selection、请求配置 | `agent/request` waterfall、`llm.prepareCall()` | `buildRequest()` | 哪些字段允许插件调整，哪些模型选择已经不能被偷偷替换？ |
| `ReactLoopAgent.buildRequest()` | `step()` | Session surface、assembly、prepared call、turn/step | request header/context 事件、冻结的 `GenerateOptions` | provider stream | 为什么不能直接把 Session 全量事件数组当作 `messages`？ |
| `ReactLoopAgent.step()` | `turn()` | `PreparedStep` | 消费模型流、提交 assistant/tool 事实、执行工具、决定 step 是否继续 | 下一 `preStep()` 或 `turn/end` | tool call 与最终文本为什么都由同一个 Loop 处理而不是 adapter 决定？ |

阅读这些函数时，不要只看返回值。每到一个函数先记下三件事：它读取了哪些长期事实、提交了哪些 Session 事件、调用了哪些可替换服务。这样才能把“控制流”与“插件提供的能力”分开。

## 预测、运行、观察、对照

先不要运行示例，自己预测一次“用户要求问候 → 模型调用 `greet` → 模型给最终答案”会经历几个 step、产生哪些关键 Session 事件。然后运行：

```sh
node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts
```

把输出分成四列：Loop 生命周期、请求事实、模型消息事实、工具事实。再打开 `packages/core/agent-loop/tests/loop.spec.ts`、`tool-calls.spec.ts` 和 `request-reconstruction.spec.ts`，找出测试分别在证明哪一列。实验的目标不是记住事件顺序，而是训练自己把“运行时发生了什么”映射回“哪段代码提交了这个事实”。

## 思考题

1. Profile、Cordis Loader 和 AgentLoop 分别决定什么？
2. `preStep()` 与 `buildRequest()` 各自处理哪些输入？
3. 一个工具调用往返中，哪些事实必须在下一次请求前能从 Session 重建？
