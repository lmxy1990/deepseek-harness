# 源码阅读与验证方法

## 本章目标

建立可以重复执行的阅读方法：从一个具体行为出发，沿配置、插件、服务、事件和数据记录走到测试，再用实验验证理解。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 入口行为 | 用户输入 / profile | 启动配置与 AgentLoop |
| 中间事实 | Session events | `packages/core/session/` |
| 验证证据 | 测试与可运行示例 | `docs/agent-book/examples/` |


## 六步追踪法

```mermaid
flowchart LR
  U[明确行为问题] --> C[找到应用配置]
  C --> P[确认插件启用与依赖]
  P --> S[定位服务 provider]
  S --> X[追 consumer 调用]
  X --> D[检查事件 / Session 副作用]
  D --> T[测试与可运行实验]
  T --> U
```

每一步都问一个可回答的问题：

1. **行为**：用户看到了什么？先定义成功和失败的外部现象。
2. **配置**：哪个 profile/bundle 加载相关插件？代码存在不等于功能启用。
3. **Provider**：哪个插件提供注入的服务？服务定义和实现可能分属不同包。
4. **Consumer**：谁调用服务，调用发生在什么生命周期阶段？
5. **数据**：结果是否进入 Session？模型请求能否从持久数据重建？失败和取消如何表示？
6. **验证**：测试验证了哪个行为？还缺少恢复、卸载、并发或真实 provider 路径吗？

## 源码阅读卡

阅读核心函数时，先用“职责—输入—可观察结果—下一跳”建立函数卡。以下清单按 Agent 主线排序；它不是完整 API，且应以当前源码签名为准。

| 函数 | 阅读时要确认什么 | 下一跳 |
|---|---|---|
| `ReactLoopAgent.kick()` | driver 如何重复驱动 turn，错误和 idle 如何收口 | `turn()`、`wakeDriver()` |
| `ReactLoopAgent.turn()` | turn 如何 claim step、处理停止、追加生命周期事件 | `preStep()`、`step()` |
| `ReactLoopAgent.preStep()` | inbox、模型选择、工具快照、提示词与 waterfall 如何汇合 | `ToolStep.capture()`、`systemPrompt.assemble()` |
| `ReactLoopAgent.prepareRequest()` | 固定模型配置并绑定 prepared adapter call | `llm.prepareCall()` |
| `ReactLoopAgent.buildRequest()` | 请求 header/context 如何记录，消息如何从 surface 派生 | `session.deriveMessages()` |
| `ReactLoopAgent.step()` | 统一流如何变成 assistant 消息、tool call 和 step 结果 | `tools.execute()`、下一次 `preStep()` |
| `ToolStep.capture()` | 当前 Agent 可见的工具定义如何在 step 开始时捕获 | `ToolRegistry.getAll()` |
| `ToolsService.register()` | 工具定义如何进入作用域注册层、disposer 撤销什么 | `ToolStep.capture()` / `ToolsService.getAll()` |
| `ToolsService.execute()` | 执行请求如何经 waterfall、guard 与 executor 处理 | executor 实现 |
| `LlmRuntime.registerAdapter()` | provider 路由如何登记、冲突如何处理、registration 如何释放 | `packages/llm/llm/src/index.ts` → `prepareCall()` |
| `LlmRuntime.prepareCall()` | adapter 与模型元数据如何绑定到一次调用 | prepared call 的 `stream()` |
| `LlmRuntime.stream()` | 流请求如何路由与派发 | adapter `stream()` |
| `SystemPrompt.assemble()` | sections、context、tools 如何按 scope 组装 | `packages/core/system-prompt/src/index.ts` → `preStep()` / `step()` consumer |
| `SystemPrompt.refreshContext()` | 已组装 prompt 中动态 context 如何刷新 | `packages/core/system-prompt/src/index.ts` → `step()` 请求构造 |
| `Session.append()` | 接口在何处声明、实现如何校验并提交事件 | `packages/core/session/src/session.ts` → `packages/core/session-store/src/index.ts` |
| `Session.deriveMessages()` | surface 上的事件如何投影成请求消息 | `buildRequest()` |
| `SessionStore.flush()` | 哪些 `session/flush` 监听器完成或失败 | `packages/core/session-store/src/index.ts` → persistence plugin |
| `SessionPersistence.flush()` | persistence service 如何确认 durable | `packages/session/session-persistence/src/index.ts` → backend |
| `BasicCompactionEngine.compactIfNeeded()` | overflow 或压力触发时如何决定是否压缩 | `packages/compaction/compaction-basic/src/index.ts` → `compactPressure()`、region transaction |
| `selectCompactableRange()` | 哪段 surface 可压缩且需保留哪些节点 | `packages/compaction/compaction-basic/src/region.ts` → `compactSurfaceRegion()` |
| `compactSurfaceRegion()` | 开始/结束标记、稳定性检查和提交如何组成事务 | `packages/compaction/compaction-basic/src/region.ts` → Session append、flush option |
| `summarizeWithLlm()` | 摘要请求如何选择模型并标记 compaction purpose | `packages/compaction/compaction-basic/src/summarizer.ts` → `ctx.llm.stream()` |
| `CompactionEngine` | `packages/compaction/compaction/src/index.ts` | `ctx.compaction` 由哪个服务定义承载，provider 要实现哪些策略入口 | `BasicCompactionEngine` |
| `SessionPersistence` | `packages/session/session-persistence/src/index.ts` | durability backend 的抽象服务及其 create/open/flush 语义 | JSONL / SQLite backend |

调试时为每个节点记录三项：进入函数前的关键对象、函数提交的事件或效果、返回后由哪个 consumer 接手。私有函数可以重命名；阅读卡的价值是建立关系，不是背诵符号。

## 动手追踪实验

1. 运行 `node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts`，保存事件输出。
2. 不看输出，先根据第 10 章的图写下你预测的事件顺序，再比较实际结果。
3. 搜索入口：`rg -n "private async (kick|turn|preStep|step|prepareRequest)|private buildRequest" packages/core/agent-loop/src/agent.ts`。
4. 以调试器启动：`node --inspect-brk --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts`，在 `preStep()`、`buildRequest()` 和工具执行调用处观察对象变化。
5. 检查 `adapter.requests[1].messages`，确认第二次请求包含工具结果；再查看 `agent.session.snapshotEvents()`，区分事件日志和模型消息投影。
6. 运行 provider 替换示例，确认相同 AgentLoop/工具往返可由不同 adapter 完成。
7. 最后读 `loop.spec.ts`、`tool-calls.spec.ts` 和 `resume.spec.ts`，把每项实验观察对应到行为测试；不要把 mock 实验当作真实网络 provider 的验证。

该实验命令只启动学习示例，不是 DSH 应用入口。若本地调试器未配置 TypeScript source map，先通过输出和断点路径确认实际加载的源码文件。

## 以一次工具调用为例

从 `packages/core/agent-loop/src/agent.ts` 的工具调用处理处开始，追到 `ctx.tools.execute()`；再到 `packages/core/tools/src/index.ts` 的 executor 选择和执行；继续追工具结果如何追加到 `agent.session`，以及下一步 `buildRequest()` 如何使用投影消息。然后从 profile 配置确认相应工具插件和 executor 确实会加载。最后对照 AgentLoop 和 Tools 的测试，分别确认选择、执行、失败报告和结果回传。

源码阅读时使用符号名和文件路径，不依赖可能漂移的行号。可用 `rg -n "execute\(|deriveMessages\(|prepareRequest\(" packages` 搜索调用点，再用测试名称定位行为证据。Mermaid 图应表达你已经从代码确认的调用关系，不应把概念图误当实现证明。

## DSH 全景源码地图

```mermaid
flowchart TB
  Input[User / SDK / Inbox] --> Loop[ReactLoopAgent]
  Cordis[Cordis Context / Plugin lifecycle] --> Loop
  Cordis --> Prompt[SystemPrompt]
  Cordis --> Tools[ToolsService]
  Cordis --> LLM[LlmRuntime]
  Cordis --> Compact[Compaction]
  Cordis --> Store[SessionStore / persistence]
  Loop --> Prompt
  Loop --> ToolStep[ToolStep.capture]
  ToolStep --> Tools
  Loop --> Session[Session events / surface]
  Prompt --> Request[buildRequest]
  Session --> Request
  Request --> LLM
  LLM --> Adapter[Provider Adapter]
  Adapter --> Loop
  Loop --> Tools
  Tools --> Executor[Tool executor / environment]
  Executor --> Loop
  Loop --> Session
  Compact --> Session
  Store --> Session
  Session --> Projection[deriveMessages / UI / resume projection]
  Projection --> Loop
```

把这张图当成导航而不是实现证明。真正阅读时，每条箭头都至少找到一个调用点、一个类型定义和一个测试。这样可以避免“看懂架构图，却不知道代码从哪里进去”的问题。

## 调试断点表

| 想观察的问题 | 建议断点 | 同时打印 |
|---|---|---|
| 一个 turn 为什么开始/结束 | `ReactLoopAgent.turn()` | phase、turn、inbox target |
| 本 step 为什么看到这些工具 | `preStep()` / `ToolStep.capture()` | `ctx.tools.getAll(agent)`、captured entries |
| 系统提示词从哪来 | `SystemPrompt.assemble()` | sections、context、tools |
| 最终请求为什么长这样 | `buildRequest()` | `deriveMessages()`、assembly、`GenerateOptions` |
| provider 实际收到什么 | `LlmRuntime.prepareCall()` / adapter `stream()` | provider、model、config、messages |
| tool call 为什么被执行/拒绝 | `ToolsService.execute()` | batch input、guards、selected root |
| Session 为什么出现某事件 | `Session.append()` | type、data、surface intent |
| 压缩为什么触发 | `compactIfNeeded()` | measurement、trigger、selected range |
| 恢复为什么和原运行不同 | `AgentLoop.resume()` / projection restore | persisted events、derived state |

## 常见误区表

| 误区 | 更准确的理解 |
|---|---|
| `ctx` 就是模型上下文 | Cordis `ctx` 是插件/服务运行环境；模型上下文由 prompt、Session projection、runtime context 等构造 |
| Session 就是 `messages[]` | Session 是事件事实源；`messages` 是面向模型的投影之一 |
| tool schema 出现在请求里就代表可以执行 | schema 只描述模型可提出的调用，执行仍受 step snapshot、guard、executor 和权限约束 |
| adapter 决定 Agent 是否继续 | adapter 负责协议转换；Loop 决定 tool call、继续 step、结束 turn |
| compaction 会删除历史 | DSH 的 compaction 主要改变后续 surface 表达，原始 append-only 事件仍用于审计与恢复 |
| 插件化意味着任何实现都能随便替换 | Cordis 解决装载与生命周期；替代实现仍必须满足 consumer 的语义、错误和持久化要求 |
| 看 package 名就知道运行时一定用了它 | 是否生效由 profile/bundle/patch 组合决定，源码存在不等于目标配置加载 |

## 读完本书后的下一步

从本书[运行时总图](10-dsh-runtime.md)选择子系统，再读其包 README、服务类型、provider、consumer 和测试。Cordis 的动手教程见 [Cordis tutorial](../cordis-tutorial/index.md)。涉及外部产品的当前功能时，查对应厂商官方文档并注明检索日期；不要用产品宣传页推断未公开的内部实现。

## 思考题

1. 为什么从一个可观察行为开始，比从 package 目录浏览更容易得到完整调用链？
2. 测试通过能证明哪些事实，又不能证明哪些部署配置事实？
3. 如果你发现模型可见信息没有对应 Session 记录，应如何验证恢复是否会丢失它？
