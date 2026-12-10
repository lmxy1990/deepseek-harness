# Session、短期状态与长期记忆

## 本章目标

避免把日志、上下文、摘要、状态和记忆混为一个概念。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 事实记录 | Session events | `packages/core/session/src/` |
| 请求历史 | deriveMessages() | `packages/core/session/src/session.ts`、`packages/core/session-store/src/index.ts` |
| 长期用途 | 独立记忆/检索插件 | 按实际 profile 查配置 |


## 按生命周期区分

```mermaid
flowchart TB
  E[持久事件日志 Session] --> P[请求历史投影]
  E --> R[恢复与重建]
  W[当前轮临时状态] --> P
  M[可检索的跨任务记忆] --> P
  C[压缩摘要] --> P
```

Session 是一次交互的可追溯记录；当前轮状态服务于正在执行的控制流程；压缩摘要是历史的有损表示；长期记忆通常指跨 Session 保存、之后按需检索的信息。检索记忆不是原始事件，也不能自动保证正确、相关或仍然有效。

“短期记忆”常被用来描述上下文窗口或当前 Session，但这是比喻，不是统一技术定义。设计时要明确数据由谁写入、保存多久、如何更新、如何删除、如何进入模型请求，以及错误信息如何纠正。

## DSH 的 Session 取向

DSH Session 以事件记录为基础，并通过投影供运行时和界面读取。Session 接口定义见 `packages/core/session/src/session.ts`，事件日志、surface 与 `deriveMessages()` 的运行实现集中在 `packages/core/session-store/src/index.ts`；事件类型定义则从 `packages/core/session/src/types.ts` 继续追踪。Agent 请求历史由 Session 事件派生，而不是把每种派生视图都当成另一份权威存储。Session 事件格式有兼容要求，修改前应阅读根 `AGENTS.md` 指向的持久化规范。

## Session 是事实，记忆是用途

一个可靠的设计先保存发生过的事实，再为不同用途建立投影。消息投影服务模型，事件投影服务 UI，摘要投影服务上下文预算，检索索引服务跨任务查找。它们都可以来自同一事实源，但不应互相覆盖。

```mermaid
flowchart LR
  E[Session 事件] --> H[消息历史]
  E --> U[UI 投影]
  E --> C[压缩 surface]
  E --> I[检索索引]
  H --> R[请求重建]
  C --> R
  I --> X[按需注入]
```

## Session 与数据库记录的区别

Session 记录不仅是聊天文本，还包含请求边界、工具调用、结果、错误、取消和插件产生的持久事件。事件必须可验证、可版本化、可按顺序重放。数据库表可以存储这些内容，但“使用数据库”不自动带来事件语义。

DSH 的 `Session.append()` 负责把事件加入日志并更新相关派生视图；`commit()` 和 `session/event`、`session/flush` 事件把内存事实连接到持久化插件。`deriveMessages()` 产生模型消息，不能反过来作为完整 Session 的替代。

## 长期记忆的最小闭环

长期记忆至少要有写入判定、规范化、存储、检索、来源和过期策略。把整个 Session 无条件写进向量库通常会带来噪声、隐私和错误传播；“模型提到过”也不等于“应该长期记住”。

## 练习

分别定义“本轮临时状态”“Session 事件”“压缩摘要”“长期记忆”的写入者、保留期、读取者和删除方式。任何一项无法回答这四个问题时，都还不是清晰的工程设计。

## 思考题

1. Session、摘要、长期记忆各自代表什么生命周期？
2. 为什么“保留全部对话”与“模型能看到全部对话”是两回事？
3. 写入长期记忆前应考虑哪些来源和隐私条件？
