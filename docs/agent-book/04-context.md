# 上下文窗口与上下文管理

## 本章目标

区分上下文窗口与上下文工程，并看清模型请求是运行时按需构造的视图，不必等同于完整 Session。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 系统说明 | SystemPrompt | `packages/core/system-prompt/src/index.ts` |
| 历史投影 | Session.deriveMessages() | `packages/core/session/src/session.ts`、`packages/core/session-store/src/index.ts` |
| 请求构造 | buildRequest() | `packages/core/agent-loop/src/agent.ts` |


## 有限输入预算

模型只能处理有限长度的请求。每次请求可能包含系统指令、工具说明、历史消息、当前用户输入，以及检索或运行时注入的资料。内容过长会超过限制，也会增加成本、延迟和注意力稀释。

```mermaid
flowchart LR
  S[系统指令] --> B[请求构造器]
  T[工具定义] --> B
  H[Session 历史] --> B
  U[当前输入] --> B
  K[检索/运行时上下文] --> B
  B --> Q[本次模型请求]
```

上下文管理回答的是：哪些信息在这一请求中可见、以什么顺序和形式出现、如何控制预算。它不只是删旧消息，也包括提示词组织、工具 schema、项目说明、检索结果和压缩策略。

## 请求字段从哪里来

```mermaid
flowchart TD
  A[SystemPrompt sections] --> R[请求前 assembled prompt]
  B[动态 context providers] --> R
  C[Resolved tools] --> R
  D[Session deriveMessages] --> R
  E[inbox 当前消息] --> R
  R --> F[模型请求：messages + tools + 调用参数]
  S[Session 事件] -.可重建来源.-> D
```

`sections` 和动态 context 负责说明当前环境，resolved tools 负责模型可提出的操作，`deriveMessages()` 负责历史消息投影，inbox 负责尚未进入历史投影的当前输入。它们都可能影响模型，但生命周期和持久化来源不同。

## 完整记录不等于完整提示

Session 保存可重建的交互事实；模型请求是根据 Session 与插件提供的内容构造的投影。某些产品会直接移除旧历史，另一些会保留摘要或关键事件。每种选择都改变模型能看到的证据，因此要能追踪和解释。

## DSH 对应实现

DSH 的 SystemPrompt 服务组织系统提示词、上下文、工具和变量；AgentLoop 在请求前准备并投影请求内容。可从 `packages/core/system-prompt/src/index.ts`、`packages/core/agent-loop/src/agent.ts` 和 `runtime-context.ts` 追踪。DSH 要求模型可见输入能够从 Session 事件重建，扩展此类输入时需检查对应事件记录。

## 请求构造的顺序

上下文不是把字符串拼接起来。一个更可靠的构造过程是先确定本次请求的目标模型和能力范围，再取得系统内容、工具声明、历史投影、当前输入和临时上下文，最后做预算检查。顺序会影响提示词优先级、缓存命中和压缩范围。

```mermaid
sequenceDiagram
  participant A as AgentLoop
  participant S as Session
  participant P as SystemPrompt
  participant T as Tools
  participant M as TokenMeter
  A->>S: 派生历史
  A->>P: assemble(scope, context)
  A->>T: resolve tool set
  A->>M: 计算请求压力
  M-->>A: 可发送或需要维护
```

## 直接裁剪为什么不够

裁剪最近消息可能留下孤立的 tool result，或者保留一条“继续上一计划”却删除了计划本身。更好的实现以语义区间为单位，至少保证 assistant tool call 与对应结果成组，并保留当前请求所依赖的系统说明。

## DSH 中的 admission

DSH 的提示词和工具不是在 Agent 创建时永久复制，而是在请求准备和 admission 阶段形成当前视图。这样插件可以贡献动态上下文，也能按 agent scope 改变可见工具。代价是：每个动态贡献都必须有明确生命周期和可重建来源。

## 练习

给一个包含系统提示词、三轮用户/助手消息、一次工具调用和一段运行时上下文的请求标记优先级。分别设计“只保留最近消息”和“按交互区间裁剪”的结果，说明哪一个更安全。

## 思考题

1. 为什么 Session 中存在的内容不一定都应该发送给模型？
2. 系统提示词、工具 schema、历史消息和运行时资料分别由谁构造？
3. 新增动态 context 时，如何保证恢复后能重建？
