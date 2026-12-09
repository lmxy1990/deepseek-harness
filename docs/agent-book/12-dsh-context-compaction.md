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
  participant T as Tools.resolve
  participant P as SystemPrompt.assemble
  participant R as RuntimeContextProjection
  participant S as Session
  participant C as Compaction
  participant M as 模型
  A->>T: 解析本 step 工具集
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

## 思考题

1. Cordis `ctx` 与模型请求里的 context 有何不同？
2. 为什么已提交的压缩摘要不能简单理解为删除旧 Session 事件？
3. 摘要期间 Session 发生变化时，为什么要在提交前重新检查稳定性？
