# DSH Agent Runtime 源码学习指南

[English](agent-runtime-source-guide.md) | 中文

本教程从最小的 Agent 模型开始，逐步说明 DeepSeek Harness 的 Cordis 插件运行时。需要追踪用户请求如何经过 Session、AgentLoop、LLM、工具、提示词组装、上下文压缩和插件组合，并用源码与测试验证理解时，请阅读本教程。

## 目录

- [0. 如何使用本指南](#0-how-to-use-this-guide)
- [1. 一页看懂整体模型](#1-one-page-model)
- [2. 一个任务如何从输入运行到完成](#2-one-task-from-input-to-completion)
- [3. Session 与模型消息](#3-session-and-model-messages)
- [4. AgentLoop、Turn 与 Step](#4-agentloop-turns-and-steps)
- [5. 系统提示词组装](#5-system-prompt-assembly)
- [6. LLM 请求准备与流式响应](#6-llm-preparation-and-streaming)
- [7. 工具与外部动作](#7-tools-and-external-actions)
- [8. 上下文压缩](#8-context-compaction)
- [9. Cordis 与 `ctx`](#9-cordis-and-ctx)
- [10. 重要能力都是插件](#10-everything-important-is-a-plugin)
- [11. 取消、错误与恢复](#11-cancellation-errors-and-recovery)
- [12. Profile、Bundle 与应用启动](#12-profiles-bundles-and-application-startup)
- [13. 分阶段源码阅读地图](#13-a-staged-source-reading-map)
- [14. 把测试当作可执行解释](#14-tests-as-executable-explanations)
- [附录 A：术语与事件](#appendix-a-terms-and-events)

<a id="0-how-to-use-this-guide"></a>

## 0. 如何使用本指南

这是一份以教程为主、以源码索引为辅的文档。先按章节顺序完整阅读一次，再使用源码位置和章节问题逐个复习具体能力。

每一章都采用同一种阅读方法：

```text
concept → runtime sequence → source symbols → design reason → tests → questions
```

文档给出源码位置时，请打开文件并搜索符号，不要依赖固定行号。实现移动后，源码仍然是事实来源。

本指南假定读者了解基础 TypeScript 和 Cordis。如果不熟悉 `ctx`、服务、effect、scope 或 waterfall 事件，请在第 9 章之前阅读 [Cordis primer](cordis-primer.zh.md)。

### 需要区分的概念

不要把下面这些概念混为一个词：

| 术语 | 本指南中的含义 |
| --- | --- |
| `messages` | 一次请求中模型可见的消息列表。 |
| Session | 可用于重建消息和投影的持久事件与事实。 |
| State | 从 Session 派生的当前视图，或由实时运行时对象暂时持有的状态。 |
| `ctx` | 提供服务、生命周期、事件和插件组合能力的 Cordis 上下文。 |
| AgentLoop | 驱动 Turn 和 Step 的服务。 |

### 问题

1. 系统中哪一部分是持久的：`messages`、Session，还是实时 Agent 对象？
2. 哪个对象让插件可以访问 `llm`、`tools` 和 `sessions`，而不必直接构造它们？
3. 为什么本指南把 Cordis 放在基础 Agent 流程之后介绍？

<a id="1-one-page-model"></a>

## 1. 一页看懂整体模型

最小但有用的 Agent 可以拆成四部分：

```text
messages + model + tools + loop
```

循环读取当前消息，请模型生成最终回答或动作，执行动作，追加结果，然后重复这一过程。

```mermaid
flowchart TD
    M[Messages] --> L[Loop]
    L -->|request| Model[Model]
    Model -->|final answer| Done[Return]
    Model -->|tool call| Tools[Tools]
    Tools -->|tool result| L
    L -->|append response and result| M
```

DSH 保留这个语义核心，但用基于 Session 的投影替代内存消息数组，用 Cordis 服务替代直接构造具体对象。

```mermaid
flowchart TD
    Session[Session events] --> Projection[Projection and deriveMessages]
    Projection --> Loop[AgentLoop]
    Loop --> Prompt[SystemPrompt]
    Prompt --> LLM[ctx.llm]
    LLM -->|final or tool call| Loop
    Loop --> Tools[ctx.tools]
    Tools -->|result| Loop
    Loop -->|append durable events| Session
    Runtime[ Cordis ctx ] -. provides .-> Session
    Runtime -. provides .-> Loop
    Runtime -. provides .-> LLM
    Runtime -. provides .-> Tools
```

因此，第一个心智模型是：

```text
Session → messages → AgentLoop → LLM → Tools → Session
```

第二个模型解释了 DSH 为什么可扩展：

```text
Cordis ctx → services + events + lifecycle → replaceable plugins
```

### 源码地图

- `packages/core/agent-loop/src/index.ts`: the `AgentLoop` service and Agent creation or resume.
- `packages/core/agent-loop/src/agent.ts`: the live Agent driver, step preparation, model stream, tool execution, and durable writes.
- `packages/core/session/src/index.ts`: Session append, event access, and `deriveMessages()`.
- `packages/llm/llm/src/index.ts`: the LLM service, adapter registration, call preparation, and streaming.
- `packages/core/tools/src/index.ts`: tool registration, resolution, policy, and execution.

### 问题

1. In the first diagram, what causes the loop to continue after a tool call?
2. 在 DSH 图中，哪些箭头表示持久写入，而不是普通的函数返回值？
3. Cordis 增加了哪些四部分最小 Agent 没有的能力？

<a id="2-one-task-from-input-to-completion"></a>

## 2. 一个任务如何从输入运行到完成

把本章当作总调用链来读。后续章节会逐个放大其中的方框。

```mermaid
sequenceDiagram
    participant App as Web / CLI / SDK
    participant Factory as AgentLoop
    participant Agent
    participant Session
    participant Prompt as SystemPrompt
    participant LLM
    participant Tools

    App->>Factory: create() or resume()
    Factory->>Session: create or open Session
    App->>Agent: send user message
    Agent->>Session: append inbox event
    Agent->>Session: append turn/start
    Agent->>Prompt: assemble(context, modelSelection, toolSet)
    Prompt-->>Agent: prompt assembly
    Agent->>Agent: dispatch agent/pre-step
    Agent->>Session: append step/start
    Agent->>LLM: prepareCall()
    Agent->>Session: deriveMessages()
    Agent->>LLM: stream(request)
    LLM-->>Agent: assistant stream
    alt final response
        Agent->>Session: append assistant/message
    else tool call
        Agent->>Session: append assistant message or attempt
        Agent->>Tools: execute(tool call batch)
        Tools-->>Agent: tool results
        Agent->>Session: append tool/call and tool/result
        Agent->>Agent: start next step
    end
    Agent->>Session: append step/end and turn/end
```

时序图中的名称是有意选择的。模型不会直接修改 Session，工具也不会直接决定 Turn 是否结束。AgentLoop 负责编排，Session 记录后续请求和恢复所需的事实。

### 运行时阅读顺序

1. Start at `AgentLoop.create()` or `AgentLoop.resume()` in `packages/core/agent-loop/src/index.ts`.
2. Follow the created `ReactLoopAgent` in `packages/core/agent-loop/src/agent.ts`.
3. Read `kick()`, `turn()`, `preStep()`, and `step()` in that order.
4. Follow `prepareRequest()` and `buildRequest()` when the step reaches model preparation.
5. Follow the `ctx.llm` and `ctx.tools` calls into their service implementations.
6. Follow each `session.append()` call back to `Session.commit()` and the relevant event type.

### 为什么要按这个顺序阅读

同一个 Agent 的一个 Turn 可以包含多个 Step。Step 是一次模型请求及其紧邻的工具工作，Turn 是负责输入接纳和 Step 序列的更大单位。如果把每次模型请求都当作独立会话，就会看不出 Session 与循环为什么必须协同。

### 问题

1. 第一个持久化的 Turn 标记写在哪里？
2. 哪个组件决定工具调用是否启动另一个 Step？
3. 发现请求组装问题后，应该阅读哪两个函数？

<a id="3-session-and-model-messages"></a>

## 3. Session 与模型消息

直接实现可以把 `messages` 保存在数组中。DSH 则把 Session 日志作为模型上下文的来源，并为每次请求派生消息列表。

```mermaid
flowchart LR
    Events[Durable Session events] --> Surface[Session surface]
    Surface --> Projection[Message projection]
    Projection --> Messages[deriveMessages()]
    Messages --> Request[LLM request]
    Events --> Recovery[Resume / fork / repair]
    Events --> UI[Transcript and projections]
```

关键区别是：

```text
messages = one request's model view
Session  = durable facts from which that view is reconstructed
```

`Session.append()` 校验并提交事件。`Session.deriveMessages()` 从已提交事件投影当前模型历史。`deriveEventMessage()` 负责单个事件到 message 的转换。

### 核心源码位置

- `packages/core/session/src/index.ts`: `Session.append()`, `Session.commit()`, `Session.deriveMessages()`, and `Session.deriveEventMessage()`.
- `packages/core/session/src/types.ts`: the `SessionEventMap`, message event types, request records, and surface metadata.
- `packages/core/session/src/surface.ts`: surface replacement and the rules for durable history changes.
- `packages/core/session/src/tool-history.ts`: model-visible tool history and declarations.

### 为什么 Session 比笼统的 state 对象更有用

实时 state 对象只能告诉你当前进程相信什么。Session 还记录事实如何成立，支持新进程重建同一视图，并为分叉、转录、修复和投影提供共同来源。

Session 不是全部运行时状态。Abort signal、执行中的 Promise、网络连接、锁和进程内缓存仍然是实时资源。Session 保存持久事实和结果，投影把这些事实转换为当前视图。

### 模型可见内容必须被记录

只要提示词、用户消息、工具声明、工具结果或其他输入到达模型，Session 就必须包含足以重建它的信息。因此，系统消息和工具历史不能只是组装一次后丢弃的局部变量。

### 问题

1. Session 事件与 `deriveMessages()` 返回的 message 有什么区别？
2. 哪些运行时值不应持久化为 Session 事实？
3. Session 日志为什么能帮助恢复后的 Agent 避免凭空创造历史？

<a id="4-agentloop-turns-and-steps"></a>

## 4. AgentLoop、Turn 与 Step

`AgentLoop` 是标准“调用模型、运行工具、重复执行”生命周期的默认驱动器。它创建或恢复 Agent，实时的 `ReactLoopAgent` 则驱动 Turn 和 Step。

```mermaid
flowchart TD
    Input[Inbox input] --> Turn[turn()]
    Turn --> Pre[preStep()]
    Pre -->|enter| Step[step()]
    Pre -->|reject| End[turn ends without model call]
    Step --> Request[prepareRequest and buildRequest]
    Request --> Stream[LLM stream]
    Stream -->|final| StepEnd[step/end]
    Stream -->|tool calls| Execute[tools.execute()]
    Execute --> Step
    StepEnd --> More{more input or tool work?}
    More -->|yes| Pre
    More -->|no| TurnEnd[turn/end]
```

当前源码中最重要的符号如下：

- `AgentLoop` in `packages/core/agent-loop/src/index.ts` provides `create()` and `resume()`.
- `ReactLoopAgent` in `packages/core/agent-loop/src/agent.ts` owns the live driver.
- `kick()` reserves the driver and repeatedly invokes `turn()`.
- `turn()` appends turn boundaries, proposes steps, handles step recovery, and decides when the turn closes.
- `preStep()` claims inbox input, resolves the model selection and tool set, assembles the prompt, and dispatches `agent/pre-step`.
- `step()` opens the step, prepares and freezes the request, consumes the LLM stream, executes tools, and settles durable assistant output.
- `prepareRequest()` resolves the request route and binds the LLM adapter before model-visible input is admitted.
- `buildRequest()` derives the Session messages and creates the immutable request sent to the adapter.

这些方法周围的事件监听器是扩展点，不是修改循环私有状态的入口。它们让插件贡献决策，同时让循环继续负责顺序、取消和持久化结算。

### 问题

1. 为什么 `preStep()` 与 `step()` 要分开？
2. Turn 与 Step 的区别是什么？
3. 如果 provider 和 model 固定得太晚，应该检查哪个方法？

<a id="5-system-prompt-assembly"></a>

## 5. 系统提示词组装

系统提示词不是藏在 `ctx` 里的一个字符串。`ctx.systemPrompt` 是一个服务，收集有序段落、运行时上下文、变量和工具 schema，然后为待执行的 Step 组装提示词。

```mermaid
flowchart TD
    PluginA[Prompt contribution plugin] --> Service[ctx.systemPrompt]
    PluginB[Runtime context provider] --> Service
    Tools[Resolved tool set] --> Service
    Selection[Provider / model selection] --> Service
    Service --> Assemble[assemble()]
    Assemble --> Refresh[refreshContext()]
    Refresh --> Project[Agent system-prompt projection]
    Project --> Event[Session system/message]
    Event --> Messages[Session.deriveMessages()]
    Messages --> LLM[LLM request]
```

主调用路径是：

```text
ReactLoopAgent.preStep()
  → systemPrompt.assemble(...)
  → agent/pre-step waterfall
  → systemPrompt.refreshContext(...)
  → this.systemPrompt.project(...)
  → session.append('system/message', ...)
  → session.deriveMessages()
  → llm.stream()
```

阅读 `packages/core/system-prompt/src/index.ts` 中的 `section()`、`context()`、`tools()`、`variable()`、`assemble()` 和 `refreshContext()`。再阅读 `packages/core/agent-loop/src/runtime-context.ts` 中 Agent 负责的持久提示词投影 `SystemPromptProjection.project()`，然后查看 `packages/core/agent-loop/src/agent.ts` 的提示词调用、`packages/core/session/src/types.ts` 的 `system/message` 事件，以及 `packages/core/session/src/index.ts` 的消息派生逻辑。

插件通过注册项贡献提示词，而不是修改 AgentLoop。系统提示词服务以确定性顺序排列贡献项，为当前组装解析变量，并可以把选定的工具声明投影到模型可见提示词或请求表示中。

提示词需要被记录，因为模型可见内容必须可重建。只存在于进程内的字符串不足以支持恢复、重放、请求重建或审计。Session surface 为当前提示词提供持久位置，同时允许提示词更新安全地替换有效的系统头部。

### 添加一个提示词段落

```ts ignore-check
ctx.systemPrompt.section({
  name: 'my-plugin:guidance',
  order: 500,
  text: 'Use the repository conventions when editing files.',
})
```

注册项归插件 scope 所有，并随 scope 一起移除。该段落会进入下一次适用的组装，AgentLoop 无需变化。

### 问题

1. 为什么 `ctx.systemPrompt` 要组装提示词，而不是暴露一个可变字符串？
2. 哪个事件让有效系统提示词可以从 Session 重建？
3. 要理解自定义提示词段落如何排序，应该看哪里？

<a id="6-llm-preparation-and-streaming"></a>

## 6. LLM 请求准备与流式响应

AgentLoop 不直接调用厂商 SDK。它请求 LLM 服务解析路由并准备 Adapter 调用，然后通过准备好的调用流式发送请求。

```mermaid
flowchart LR
    Agent[AgentLoop] --> Prepare[ctx.llm.prepareCall()]
    Prepare --> Route[provider / model adapter]
    Agent --> Assemble[immutable request]
    Route --> Stream[preparedCall.stream()]
    Assemble --> Stream
    Stream --> Chunks[usage / text / tool / finish chunks]
    Chunks --> Agent
```

按下面的顺序阅读 `packages/llm/llm/src/index.ts`：

1. `registerAdapter()` to see how providers become replaceable registrations.
2. `resolveModelInfo()` and `resolveCallConfig()` to see route and capability resolution.
3. `prepareCall()` to see the one-shot adapter binding.
4. `stream()` and the adapter-facing `forAdapter()` path to see dispatch and terminal chunks.

`packages/llm/llm/src/types.ts` 定义请求、流、Adapter、内容和能力类型。`packages/llm/llm-deepseek/`、`packages/llm/llm-pi-ai/` 等具体 provider package 在这些类型之后实现 provider 专用行为。

这种分离让循环不需要了解 provider 细节，也避免一次请求混用不同 Adapter generation 的能力。它还为插件提供了不修改 AgentLoop 就替换或增加 provider 的稳定位置。

### 问题

1. `prepareCall()` 绑定了哪些不应由之后的原始 `stream()` 调用重新发现的事实？
2. 增加新的 provider 专用 Adapter 时，应修改哪个 package？
3. 为什么 AgentLoop 应依赖 LLM 服务，而不是厂商 SDK？

<a id="7-tools-and-external-actions"></a>

## 7. 工具与外部动作

模型产生的 tool call 是指令，不是已经发生的外部副作用。工具流水线会校验调用、应用 scope 和策略、通过选定的执行器执行、渲染结果，并记录供下一次模型请求使用的结果。

```mermaid
sequenceDiagram
    participant LLM
    participant Agent
    participant Registry as Tool registry
    participant Policy
    participant Executor
    participant Session

    LLM->>Agent: tool call
    Agent->>Session: assistant message or attempt
    Agent->>Registry: resolve tool set
    Agent->>Policy: pre-execute checks
    Policy-->>Agent: allow / ask / deny
    Agent->>Executor: execute(call batch)
    Executor-->>Agent: canonical result and rendered result
    Agent->>Session: tool/call and tool/result
    Agent->>LLM: next request with result
```

阅读 `packages/core/tools/src/index.ts` 中的 `register()`、`resolve()`、`definitions()`、`checkGuards()` 和 `execute()`。阅读 native 与 PTC executor package，了解两种执行策略。阅读 `packages/core/session/src/tool-history.ts`，了解工具声明和之前的工具活动如何成为模型可见历史。

注册工具是一种扩展。工具定义负责名称、描述、输入 schema、输出声明和执行逻辑；注册表与执行器负责发现、校验、限制、并发、取消和记录。

```ts ignore-check
ctx.tools.register(defineTool({
  name: 'read_file',
  description: 'Read one text file.',
  parameters: { path: { type: 'string', required: true } },
  output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
  async execute({ path }, exec) {
    return readFile(path, { encoding: 'utf8', signal: exec.signal })
  },
}))
```

A normal tool failure is a result the model can process; it is not automatically a fatal turn error. Unknown outcomes, cancellation, or missing durable results have separate recovery semantics.

### 问题

1. 为什么工具注册与工具执行分离？
2. 哪个组件决定工具在当前 Step 中是否可见？
3. 为什么工具结果必须在下一次模型请求前写入 Session？

<a id="8-context-compaction"></a>

## 8. 上下文压缩

压缩是把旧 Session 历史转换为更小持久表示的受控过程，不是对内存数组执行 `slice(-N)`。

```mermaid
flowchart TD
    History[Growing Session surface] --> Meter[Token meter]
    Meter --> Pressure{pressure or overflow?}
    Pressure -->|no| Request[Normal request]
    Pressure -->|yes| Select[select compactable range]
    Select --> Preserve[keep system head and balanced tool history]
    Preserve --> Summarize[summary LLM call]
    Summarize --> Record[compaction events and replacement]
    Record --> Reproject[derive new messages]
    Reproject --> Request
```

阅读 `packages/compaction/compaction-basic/src/index.ts` 中的插件以及 `agent/pre-step`、`agent/request` 和 `agent/request-error` 监听器。阅读 `region.ts` 中的 `selectCompactableRange()` 和 surface 替换事务。阅读 `summarizer.ts` 中的辅助 LLM 调用与摘要封装。阅读 `packages/llm/token-meter/` 中的请求计价和压力测量。

压缩插件保护有效的系统头部，选择平衡的历史范围，持久记录摘要和替换，并且只有在新的 Session surface 能够重建请求时才重试。普通历史中较晚的 `system/message` 可以与 surface 节点 0 的系统头部区别处理。

压缩是插件，因为循环应负责执行顺序，而独立能力负责保留策略、token 测量、摘要生成和溢出恢复。其他插件可以裁剪工具结果或卸载图片，而不必重写循环。

### 问题

1. 为什么压缩是 Session 的变换，而不是修改内存中的消息数组？
2. 哪个系统提示词必须留在普通可压缩范围之外？
3. 哪个监听器处理 provider 确认的上下文窗口溢出？

<a id="9-cordis-and-ctx"></a>

## 9. Cordis 与 `ctx`

Cordis 提供运行时机制，DSH 提供 Agent 领域的服务和事件协议。

```mermaid
flowchart TD
    Cordis[Cordis] --> Context[ctx]
    Cordis --> Plugin[plugin loading]
    Cordis --> Inject[inject dependencies]
    Cordis --> Effects[effect and disposal]
    Cordis --> Events[typed events]
    Context --> DSH[DSH services]
    DSH --> Session[Session]
    DSH --> Loop[AgentLoop]
    DSH --> LLM[LLM]
    DSH --> Tools[Tools]
    DSH --> Prompt[SystemPrompt]
```

`ctx` 不是 `messages`，不是 Session，也不是完整的实时 Agent 状态。它是当前插件 scope 的服务上下文、生命周期所有者、事件分发器和组合入口。

`AgentLoop` 在 `packages/core/agent-loop/src/index.ts` 中通过 `inject` 列声明依赖。它从上下文接收 `agents`、`sessions`、`llm`、`tools`、`systemPrompt` 和 `sessionProjections`，而不是构造具体实现。因此，插件可以替换 Provider，而 Consumer 继续使用同一个服务定义。

使用 `ctx.on()` 参与事件，使用 `ctx.effect()` 管理需要显式清理的注册。注册 effect 归插件 scope 所有；卸载插件会移除其监听器、工具、Adapter 和其他所属资源。

阅读 [Cordis primer](cordis-primer.zh.md)，然后在各自所属的 package 中对照查看 `AgentLoop.inject`、`ctx.systemPrompt.section()`、`ctx.tools.register()` 和 `ctx.llm.registerAdapter()`。

### 问题

1. Cordis 了解 Agent 的哪些部分？哪些内容只有 DSH 才定义？
2. 为什么 `inject` 让实现可以被替换？
3. 插件 scope 卸载时，工具注册应该发生什么？

<a id="10-everything-important-is-a-plugin"></a>

## 10. 重要能力都是插件

“每种能力都是插件”不意味着每个辅助函数都能独立替换。它意味着主要运行时能力都有服务定义、Provider 或注册项、Consumer 和生命周期归属，并可通过 Cordis 组合。

```mermaid
flowchart LR
    Config[Profile and patch config] --> Composition[Plugin composition]
    Composition --> Services[ctx services]
    Services --> Loop[AgentLoop]
    Services --> LLM[LLM provider]
    Services --> Tools[Tool registry and executor]
    Services --> Session[Session store]
    Services --> Compaction[Compaction engine]
    Extension[Custom plugin] -->|register / listen / replace| Services
```

不同扩展方式的改动重量不同：

| 目标 | 首选扩展点 |
| --- | --- |
| Add a tool | `ctx.tools.register()` |
| Add prompt guidance | `ctx.systemPrompt.section()` |
| Add dynamic context | `ctx.systemPrompt.context()` |
| Adjust step admission | `agent/pre-step` |
| Adjust request policy | `agent/request` |
| React to model failure | `agent/request-error` |
| Observe or alter tool execution | `tools/pre-execute`, `tools/execute`, `tools/post-execute` |
| Add or replace a model route | `ctx.llm.registerAdapter()` |
| Add compaction behavior | Compaction service or listeners |
| Replace the entire lifecycle | A custom Agent or AgentLoop |

优先选择能够表达该行为的最小扩展点。AgentLoop 可以替换，但替换者必须继承 Turn 和 Step 顺序、Session 事件、取消、恢复以及模型可见内容重建等义务。

因此，“一切皆插件”这句话的含义是：

```text
Cordis provides the mechanism.
DSH defines the Agent semantics.
Plugins provide implementations and contributions.
Profiles choose the composition.
```

### 问题

1. 什么时候新行为应该是事件监听器，而不是新的 AgentLoop？
2. 通常哪种替换更轻量：新的 LLM Adapter，还是新的 AgentLoop？
3. 插件替换核心实现后，仍然必须遵守哪些义务？

<a id="11-cancellation-errors-and-recovery"></a>

## 11. 取消、错误与恢复

正常路径只是运行时的一部分。DSH 记录已经结算的结果，并把取消、Provider 错误、工具失败和未知外部副作用区分处理。

```mermaid
flowchart TD
    Work[LLM or tool work] --> Signal{AbortSignal?}
    Signal -->|aborted| Cancel[settle cancellation and preserve known output]
    Signal -->|active| Outcome{outcome}
    Outcome -->|success| Durable[append durable message or result]
    Outcome -->|provider error| Attempt[append assistant/attempt]
    Attempt --> Retry[request-error / retry / compaction]
    Outcome -->|tool failure| ToolResult[append structured tool result]
    Outcome -->|process loss| Unknown[repair as unknown outcome]
```

阅读 `packages/core/agent-loop/src/agent.ts` 中的驱动边界、流结算、请求错误和取消原因。阅读 `packages/core/session/src/repair.ts`，了解缺少结果的工具调用如何保守修复。阅读 `packages/core/agent-loop/src/assistant-stream.ts`，了解流式 Assistant 输出如何持久结算。

缺少工具结果不能证明工具没有产生副作用。因此，恢复逻辑区分“未开始”“已开始但没有结果”和分叉后继承的历史。只有工具语义或外部验证支持时，重试才是安全的。

源码和测试在这里尤其重要，因为失败保证属于 Agent 约定，而不是偶然的实现细节。

### 问题

1. 为什么缺少工具结果可能表示外部状态未知？
2. 流式 Assistant 响应被取消时，可以保留哪些输出？
3. 决定缺失结果是否可重试的策略在哪里？

<a id="12-profiles-bundles-and-application-startup"></a>

## 12. Profile、Bundle 与应用启动

Profile 是插件和配置的组合，不是 Agent 本身。受支持的启动器先创建应用上下文并挂载所选 Bundle，然后才提供 Agent 服务。

```mermaid
flowchart TD
    CLI[dsh --profile web/headless/sdk] --> Profile[profile selection]
    Profile --> Bundles[ordered bundles]
    Bundles --> Patch[cordis patch layers]
    Patch --> Loader[Cordis loader]
    Loader --> Context[application ctx]
    Context --> Services[LLM / Session / Tools / AgentLoop]
    Services --> Agent[Agent instance]
```

阅读 `docs/architecture.md` 中的应用启动规则和 Bundle 组合。然后查看 `packages/bundle/base/`、各 Profile 专用 Bundle 以及 `packages/boot/`，了解 Agent 创建前运行时如何组装。

这个区分有助于排查配置问题：缺少工具可能是注册、Bundle、Profile patch 或 Agent scope 问题。失败来源取决于哪个层负责组合。

### 问题

1. Profile 与 Agent 有什么区别？
2. Cordis 插件在哪个阶段成为应用上下文的一部分？
3. 如果 `ctx.llm` 不可用，应先检查哪些组合层？

<a id="13-a-staged-source-reading-map"></a>

## 13. 分阶段源码阅读地图

请按下面的顺序阅读，不要一次打开所有 package。

```mermaid
flowchart LR
    A[Minimal model] --> B[Full turn trace]
    B --> C[Session and messages]
    C --> D[AgentLoop]
    D --> E[System prompt]
    E --> F[LLM]
    F --> G[Tools]
    G --> H[Compaction]
    H --> I[Cordis]
    I --> J[Extension and replacement]
    J --> K[Recovery and startup]
```

### 阶段 1：建立词汇

阅读 `docs/architecture.md`、AgentLoop README、Session README、LLM README 和 tools README。不要试图记住所有选项，先识别每个 package 提供的服务及其 Consumer。

### 阶段 2：追踪一个 Step

阅读 `ReactLoopAgent.preStep()`、`turn()`、`step()`、`prepareRequest()` 和 `buildRequest()`。继续追踪它们对 `Session.deriveMessages()`、`Llm.prepareCall()`、`Llm.stream()` 和 `Tools.execute()` 的调用。

### 阶段 3：理解模型可见输入

阅读 `SystemPrompt.assemble()`、`SystemPrompt.refreshContext()`、Agent 提示词投影、`system/message` 和 `Session.deriveMessages()`。然后查看系统提示词 admission 与 projection 测试。

### 阶段 4：理解外部副作用

阅读工具注册与解析、选定的 executor、工具历史和工具调用测试。追踪一次成功调用和一次普通工具失败。

### 阶段 5：理解历史压缩

阅读 compaction README、`BasicCompactionEngine`、`selectCompactableRange()`、summarizer、token 测量和 Session surface 替换。

### 阶段 6：理解组合

阅读 Cordis primer、`AgentLoop.inject`、服务注册位置、生命周期 effect 以及 Profile 或 Bundle 配置。

### 问题

1. 学习压缩前应该完成哪个阶段？
2. 哪个源码符号连接了模型请求和持久化 Session 历史？
3. 为什么测试被放进阅读顺序，而不是留到最后？

<a id="14-tests-as-executable-explanations"></a>

## 14. 把测试当作可执行解释

源码解释机制，测试说明必须保持的行为。每个主题都应同时阅读一个实现文件和一个聚焦测试文件。

| 主题 | 起始测试 |
| --- | --- |
| Session 追加与派生 | `packages/core/session/tests/append.spec.ts`, `session.spec.ts` |
| Session 恢复与分叉 | `packages/core/session/tests/repair.spec.ts`, `fork.spec.ts` |
| Agent 循环 | `packages/core/agent-loop/tests/loop.spec.ts`, `resume.spec.ts` |
| 提示词接纳 | `packages/core/agent-loop/tests/system-prompt-admission.spec.ts` |
| 提示词投影 | `packages/core/agent-loop/tests/system-prompt-projection.spec.ts` |
| 请求重建 | `packages/core/agent-loop/tests/request-reconstruction.spec.ts` |
| 请求冻结 | `packages/core/agent-loop/tests/request-freeze.spec.ts` |
| 工具调用与顺序 | `packages/core/agent-loop/tests/tool-calls.spec.ts`, `tool-order.spec.ts` |
| 取消与生命周期 | `packages/core/agent-loop/tests/cancel.spec.ts`, `resource-lifecycle.spec.ts` |
| LLM 组装与流 | `packages/llm/llm/tests/assembler.spec.ts`, `assistant-stream.spec.ts` |
| 压缩 | `packages/compaction/compaction-basic/tests/compaction-basic.spec.ts`, `manual-compaction.spec.ts` |

测试结果出乎预期时，把它当作关于约定的问题。找到建立该行为的最小源码函数，再回到 package README 查看公开说明。

### 问题

1. 要验证提示词变化到达模型可见请求，应阅读哪个测试？
2. 要理解被中断的工具调用，应阅读哪个测试？
3. 测试如何揭示类型定义不明显的生命周期保证？

<a id="appendix-a-terms-and-events"></a>

## 附录 A：术语与事件

### 核心术语

| 术语 | 简要说明 |
| --- | --- |
| Agent | 一个 Session 及其 Turn 驱动器的实时所有者。 |
| Turn | 接纳输入并包含一个或多个 Step 的较大单位。 |
| Step | 一次准备好的模型请求及其紧邻的 Assistant/工具工作。 |
| Session | 持久事件历史，以及投影和模型上下文的来源。 |
| Projection | 从已提交 Session 事件折叠出的派生视图。 |
| Surface | 经过替换和分叉后的 Session 历史当前可见排列。 |
| Attempt | 已结算的 Assistant 生成结果，可能成为模型历史，也可能不成为。 |
| Adapter | LLM 服务背后的 provider 专用实现。 |
| 压缩 | A durable reduction of selected Session history. |

### 重要事件族

```text
turn/start, turn/end
step/start, step/end
user/message, system/message, developer/message
assistant/message, assistant/attempt
request/header, request/context
 tool/call, tool/result
compaction/start, compaction/summary, compaction/replacement
```

精确的事件 payload 和兼容性规则属于 Session 类型与格式文档。本列表只用于帮助你开始第一次源码搜索。

### 最终复习问题

1. 不打开源码，你能解释 `Session → messages → AgentLoop → LLM → tools → Session` 这条路径吗？
2. 你能分别说出添加工具、添加提示词指导和替换模型 provider 的一个位置吗？
3. 你能解释为什么自定义 AgentLoop 必须保留 Session 重建能力和生命周期语义吗？
