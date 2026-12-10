# DSH 的提示词、上下文与压缩

## 本章目标

理解三件经常被混为一谈的事：SystemPrompt 装配静态和动态说明；runtime context 把当前事实注入请求；compaction 改变后续请求所见的历史表面。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 静态提示词 | SystemPrompt.assemble() | `packages/core/system-prompt/src/index.ts` |
| 动态资料 | SystemPrompt.refreshContext() / context providers | 同上 |
| 压缩提交 | compactSurfaceRegion() | `packages/compaction/compaction-basic/src/region.ts` |


## 一次请求如何获得上下文

```mermaid
sequenceDiagram
  participant A as ReactLoopAgent.preStep
  participant T as ToolStep.capture
  participant P as SystemPrompt.assemble
  participant R as RuntimeContextProjection
  participant S as Session
  participant C as Compaction
  participant M as 模型
  A->>T: ToolStep.capture(ctx.tools, agent)
  A->>P: 当前 agent、模型、工具集
  P-->>A: 提示词、schema、context sections
  A->>R: 构造运行时上下文
  A->>S: deriveMessages()
  S-->>A: 当前 surface 对应的历史消息
  A->>M: system + 历史 + 本轮输入
  C-->>S: 压力策略可能改写后续 surface
```

DSH 的 Cordis `ctx` 是服务和插件环境，不是模型上下文。模型上下文由多条路径合成：`systemPrompt.assemble()` 的 sections 和 tools、请求构造的 `deriveMessages()`、runtime context projection、当前入箱消息等。某些动态 context 以 user-role 快照进入请求并持久记录，不能只凭“它出现在提示词”推断其存储形式。

## 提示词的添加与刷新

`packages/core/system-prompt/src/index.ts` 的 `SystemPrompt` 提供 `section()`、`context()`、`tools()`、`assemble()` 和 `refreshContext()`。section 是有序提示词内容；context 是动态运行时资料；tools 供 schema provider 贡献模型可见工具定义。注册由 scoped layer 管理，可卸载。

`assemble()` 在构造阶段统一解析这些贡献。`refreshContext()` 仅重新计算已注册 context，不重新接受 sections、工具、变量等整套装配。因此不能把刷新 context 当作重跑完整 prompt pipeline。

## 压力、摘要与保留

`packages/compaction/compaction-basic/src/index.ts` 中 `BasicCompactionEngine` 监听 `agent/pre-step`，计算 token 压力，必要时在模型请求前压缩；请求遇到 context-window overflow 时还有有界恢复路径。模型切换时会按新目标容量处理历史。具体阈值和保留量来自配置，不要把某个配置样例当作固定默认。

`compactIfNeeded()` / `compactPressure()` 负责测量和选择动作，`region.ts` 的 `selectCompactableRange()` 选可安全处理区间，`compactSurfaceRegion()` 执行事务：准备输入、调用 summarizer、再次检查历史是否发生变化，再提交 compaction 事件。`summarizer.ts` 的 `summarizeWithLlm()` 用目标模型重放相关上下文并生成摘要。

DSH 的 compaction 不是物理删除原始 append-only 事件。它提交新的压缩事实，使后续 `surface`/`deriveMessages()` 使用压缩后的表示；原始日志仍在。自动压缩处理开放 turn 与并发变更稳定性，手动压缩有不同的运行条件。不要把“摘要成功”误解为“数据库历史被删掉”。

## 阅读与运行

按这个顺序看 `agent.ts` 的 `preStep()` 和 `buildRequest()`，SystemPrompt 的 `assemble()` 与 `refreshContext()`，compaction 的 `compactIfNeeded()`、`compactSurfaceRegion()`、`summarizeWithLlm()`，最后看 `packages/compaction/compaction-basic/tests/compaction-basic.spec.ts`、`manual-compaction.spec.ts` 和 `runtime-context-admission.spec.ts`。

## 动手验证一次上下文变化

先运行 `node --import tsx/esm docs/agent-book/examples/04-dsh-loop.ts`，记录第一次和第二次模型请求的 `messages`。第一次请求重点看系统说明、当前用户输入和工具 schema；工具执行后再看第二次请求，确认工具结果来自 Session surface 的消息投影，而不是直接把上一次 provider 响应对象原样复用。

接着沿 `ReactLoopAgent.preStep()` → `SystemPrompt.assemble()` → `buildRequest()` 阅读，分别标出静态 section、动态 context、工具 schema、Session 历史和当前 inbox 输入进入请求的位置。最后阅读 `BasicCompactionEngine.compactIfNeeded()` 与 `compactSurfaceRegion()`，回答“压缩改变的是原始事件日志，还是之后用于 `deriveMessages()` 的 surface”。只有把这两条路径区分开，才算真正理解 DSH 的 context。

## 核心函数阅读卡

| 函数 | 读取什么 | 产生什么 | 为什么重要 |
|---|---|---|---|
| `SystemPrompt.assemble()` | 当前 scope 的 sections、context providers、tool step、model selection | 一次 prompt assembly | 决定本 step 的系统说明、动态资料和工具 schema |
| `SystemPrompt.refreshContext()` | 已装配 assembly 对应的动态 context providers | 刷新的 context snapshots | 说明“动态 context 刷新”不等于重跑全部 prompt assembly |
| `ReactLoopAgent.buildRequest()` | assembly、Session surface、runtime context、当前 step | 最终 `GenerateOptions` 与 request 事实 | 把多个来源合成为真正送给模型的请求 |
| `BasicCompactionEngine.compactIfNeeded()` | token 测量、触发原因、目标模型容量 | 不压缩或一次 compaction 结果 | 负责“是否需要压缩”的策略判断 |
| `selectCompactableRange()` | 当前 Session surface 与测量结果 | 可压缩区间 | 决定哪些历史允许被摘要替换 |
| `compactSurfaceRegion()` | 选定区间、summarizer、Session | compaction 事件和新的 surface 表达 | 负责稳定性检查与事务式提交，而不是简单删消息 |
| `summarizeWithLlm()` | 待压缩上下文、模型选择 | 摘要文本与 usage | 把摘要生成本身也作为一次受控模型调用 |

## 可运行实验：section 与动态 context

```sh
node --import tsx/esm docs/agent-book/examples/06-system-prompt-context.ts
```

这个实验同时注册一个静态 section 和一个动态 context。改变外部变量后调用 `refreshContext()`，可以观察到 context 内容更新而 sections 保持不变；释放 disposer 后，两种贡献都会从新的 assembly 中消失。它直接验证了“静态说明”和“动态运行资料”是两条不同的注册与刷新路径。

## 三份对象必须分开看

调试上下文时同时保存三份快照：`session.snapshotEvents()`、`session.deriveMessages()`、真正发给 adapter 的 `GenerateOptions.messages`。这三者经常不同。第一份是运行事实，第二份是 Session surface 的模型投影，第三份还可能叠加 system prompt、runtime context 与当前 step 的请求信息。

如果你只打印最终 `messages`，会误以为“上下文管理只是数组拼接”；如果只看 Session 事件，又会误以为“事件日志里的所有内容都会进入模型”。本章真正要建立的是这三层之间的映射关系。

## 思考题

1. Cordis `ctx` 与模型请求里的 context 有何不同？
2. 为什么已提交的压缩摘要不能简单理解为删除旧 Session 事件？
3. 摘要期间 Session 发生变化时，为什么要在提交前重新检查稳定性？
