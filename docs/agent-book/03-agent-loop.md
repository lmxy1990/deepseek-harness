# Agent Loop：消息、模型、工具与循环

## 本章目标

建立最小运行时模型：消息 + 模型 + 工具 + 控制循环。并理解还必须补上停止、错误和状态记录。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 一轮驱动 | kick() / turn() | `packages/core/agent-loop/src/agent.ts` |
| 请求前准备 | preStep() / prepareRequest() | 同上 |
| 工具往返 | step() 与工具结果提交 | 同上 |


## 最小循环

```mermaid
stateDiagram-v2
  [*] --> 收集输入
  收集输入 --> 请求模型
  请求模型 --> 判断响应
  判断响应 --> 执行工具: 有工具调用
  执行工具 --> 记录结果
  记录结果 --> 请求模型
  判断响应 --> 完成: 最终回答
  判断响应 --> 失败: 不可恢复错误
  完成 --> [*]
  失败 --> [*]
```

模型请求前，运行时构造消息和可用工具；响应后，区分最终文本、工具调用和异常。工具调用完成后，结果进入下一次请求。用户取消、超时、轮数限制、策略拒绝和模型错误都属于循环语义，而非外围小事。

## 状态与 Session

“状态”泛指运行时此刻需要知道的东西；“Session”通常指一次可追踪、可继续的交互及其持久化记录。两者不是互斥选项：Session 可作为历史事实来源，AgentLoop 仍持有当前轮的临时状态。把所有变量都叫 Session 会模糊持久数据和短暂执行状态。

## DSH 源码地图

`packages/core/agent-loop/src/index.ts` 提供 AgentLoop 服务；`agent.ts` 中的 `ReactLoopAgent` 组织 kick、turn、step、请求构造和工具处理。应结合该包 README 与 `tests/loop.spec.ts`、`tests/tool-calls.spec.ts` 阅读。具体符号可能随源码演进，以当前定义为准。

## Turn、Step 与请求序列

工程实现通常不会只有一个 `while`。一个 turn 代表一次用户目标的处理过程；一个 step 通常对应一次模型请求及其工具处理；一次请求序列还可能包含 admission、重试和压缩。命名这些层次，是为了让取消、状态显示、Session 事件和恢复都有明确位置。

```mermaid
flowchart TB
  T[Turn] --> S1[Step 1: 请求模型]
  S1 --> C1[工具调用/结果]
  C1 --> S2[Step 2: 请求模型]
  S2 --> C2[继续或最终回答]
  C2 --> E[Turn 结束原因]
```

## DSH Loop 的层次

```mermaid
flowchart TD
  K[kick：驱动器] --> T[turn：一次用户目标]
  T --> P[preStep：claim 输入、固定模型、解析工具、组装提示词]
  P --> R[prepareRequest：准备 adapter 调用]
  R --> B[buildRequest：记录请求头并派生消息]
  B --> S[step：消费模型流]
  S --> Q{工具调用?}
  Q -->|是| X[执行并追加 tool/result]
  X --> P
  Q -->|否| E[turn/end]
```

`turn` 是工作范围，`step` 是一次模型响应阶段，`request` 是一次 provider 调用。工具调用通常结束当前 step，却不结束当前 turn；压缩摘要或重试请求也不能直接等同于用户可见的普通 step。

## DSH 的阅读方法

先从 `ReactLoopAgent.kick()` 看驱动如何启动，再进入 `turn()` 和 `step()`，不要一开始就钻进 provider。接着看 `prepareRequest()` 与 `buildRequest()`，它们连接了 AgentLoop、SystemPrompt、Session 和 LLM。最后追工具批处理、`agent/*` 事件和 turn 结束原因。

`send()`、`followup()`、`steer()`、`inject()` 表达不同的输入时机；这比一个简单的 `messages.push()` 更精确。阅读时要问：消息进入哪个队列、何时被 claim、是否会唤醒 driver、取消后是否进入下一 turn。

## 停止条件清单

实现循环前列出停止条件：最终答案、用户取消、父级取消、达到步数或 token 限制、不可恢复错误、工具拒绝、Session 被释放。停止条件应写入可观察状态或事件，否则 UI 只能看到“突然没有反应”。

## 练习

画出一个 turn 中两次工具调用的事件顺序，并标出每一步的模型请求、Session append、工具执行和可能的取消点。再对照 `packages/core/agent-loop/tests/` 中的测试名称，找出哪些行为已经被验证。

## 思考题

1. `messages + model + tools + loop` 哪些属于模型协议，哪些属于运行时策略？
2. 在常见的工具往返中，为什么工具执行后通常还要再请求模型？什么情况下可以不再请求？
3. Turn、step 和单个 provider 请求之间是什么关系？
