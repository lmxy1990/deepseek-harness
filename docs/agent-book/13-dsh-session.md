# DSH 的 Session、投影与恢复

## 本章目标

沿着一条事件理解 DSH Session：事件如何追加，如何派生模型消息，压缩如何改变后续可见历史，以及恢复为何要依赖日志而不是内存对象。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 追加事实 | Session.append() | `packages/core/session/src/index.ts` |
| 持久检查点 | SessionStore.flush() | 同上；策略见 `packages/session/session-checkpoint-policy/` |
| 模型投影 | deriveMessages() | `packages/core/session/src/index.ts` |


## 从运行事实到模型请求

```mermaid
sequenceDiagram
  participant A as AgentLoop
  participant S as agent.session
  participant P as Session 投影
  participant L as 持久化存储
  participant M as 模型请求
  A->>S: append(user/assistant/tool 事件)
  S->>S: 更新当前 Session 视图
  S->>L: SessionStore.flush 分发持久化监听器
  A->>P: deriveMessages()
  P-->>A: surface 对应的消息序列
  A->>M: 发送重建后的请求
  L-->>S: reopen 时加载已持久化事件
```

DSH 把 Session 事件作为可重放的事实来源，把 `deriveMessages()` 等投影用于特定消费者。`agent.session` 是当前 Agent 使用的 Session 实例；`ctx.sessions` 是创建和管理 Session 的服务。不要把 Cordis 的 `ctx`、Agent 的 Session、模型请求的 `messages` 当成同一个对象。

## 追踪关键实现

1. 在 `packages/core/session/src/types.ts` 查看事件联合类型，辨认 user、assistant、tool、压缩和生命周期事件。
2. 在 `packages/core/session/src/index.ts` 查看 `Session.append()`、内部 `commit()`、`deriveMessages()` 和 `SessionStore.flush()`。`append()` 更新运行时日志；`flush()` 分发 `session/flush` 持久化检查点，不等同于固定某一种磁盘写入实现。
3. 在 `packages/session/session-checkpoint-policy/src/index.ts` 查看策略如何在模型派发、顶层工具副作用和 step 边界调用 `flush()`；再到 `packages/core/agent-loop/src/agent.ts` 查看事件追加与请求消息派生。
4. 在 `packages/compaction/compaction-basic/src/region.ts` 查看压缩事件如何替换后续 surface。它调整派生视图，不删除原始事件。
5. 从 `packages/core/session/tests/` 与 `packages/compaction/compaction-basic/tests/` 找重建、压缩和恢复测试。

```mermaid
flowchart LR
  E[追加的运行时事件] --> F[Session 当前视图]
  F --> D[deriveMessages 投影]
  D --> R[模型请求]
  E --> W[flush 分发持久化监听器]
  W --> O[持久化实现保存事件]
  O --> F
  C[Compaction 事件] --> D
```

“append-only”描述逻辑事件历史，不代表所有实现都在每次 append 时同步写磁盘。事件格式是持久数据协议的一部分；兼容性、schema 版本和迁移约束应按对应格式文档处理，不能只改 TypeScript 类型。

## 一个工具往返的事件与消息投影

一次简化的事件顺序可能是：

```text
user/message
request/header
assistant/message
tool/call
tool/result
step/end
assistant/message
turn/end
```

它不等于直接把事件数组发送给模型。`deriveMessages()` 会把可见事件投影成类似下面的消息序列：

```text
system
user
assistant（包含 tool call）
tool（对应 tool result）
assistant
```

压缩后，原始事件仍是事实来源；新的压缩 checkpoint 或 surface 规则改变后续投影所见的表示。恢复时要验证事件能否重建同一请求前缀，而不是只检查 UI 是否还能显示文本。

## 恢复时要问的问题

恢复不是把内存里的 Agent 对象冻住再解冻。系统需要重新加载 Session 事实、恢复必要运行状态、确定未完成工作如何处理，并从可重建的消息投影继续。对于工具调用尤其要区分“模型提出调用”“程序开始执行”“执行结果已记录”：恢复时不能凭一个 call 事件宣称副作用一定完成。

## 阅读与验证

使用 `rg -n "deriveMessages|append\(|flush|resume" packages/core/session/src packages/core/agent-loop/src` 建立调用关系，再分别打开实现和相邻测试。对你追踪的事件画出生产者、持久化者和投影消费者；若新增模型可见输入，确认恢复后仍能重建同一输入。

## 思考题

1. 为什么 Session 事件、UI 展示和模型 `messages` 需要分开看？
2. `append()` 成功是否能证明事件已持久化？还要追踪什么？
3. 如果恢复时看到工具调用事件，却看不到工具结果，应如何表达状态而不虚构成功？
