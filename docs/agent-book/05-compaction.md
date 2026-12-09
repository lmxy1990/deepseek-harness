# 裁剪、摘要与压缩

## 本章目标

比较直接裁剪、选择性保留和摘要压缩，理解压缩是有损变换而非免费整理。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 触发判断 | compactIfNeeded() / compactPressure() | `packages/compaction/compaction-basic/src/index.ts` |
| 区间选择 | selectCompactableRange() | `packages/compaction/compaction-basic/src/region.ts` |
| 摘要生成 | summarizeWithLlm() | `packages/compaction/compaction-basic/src/summarizer.ts` |


## 策略演进

最简单的办法是只取最近 N 条消息；它实现简单，却可能切断工具调用与结果、丢失早期约束。更细的选择会按完整交互区间保留最近历史，并保留不可丢弃的消息。摘要则把较早内容转换成较短表示，再与最近原文共同使用。

```mermaid
flowchart TD
  H[完整对话历史] --> A[最近窗口裁剪]
  H --> B[按完整交互区间选择]
  H --> C[旧区间摘要 + 新区间原文]
  A --> L[预算下降但信息可能突失]
  B --> L
  C --> Q[预算下降且摘要可能遗漏细节]
```

“压缩”可以指降低请求表示长度的过程；“摘要”是其中一种语义变换。若摘要模型遗漏文件路径、决定或待办，后续 Agent 可能以错误前提行动。实现应定义何时触发、压缩哪一段、如何保留新近内容、失败时如何处理，以及压缩结果如何持久化。

## DSH 的 compaction

基础实现位于 `packages/compaction/compaction-basic/src/`。入口监听 Agent 生命周期事件并检查是否需要压缩；`region.ts` 选择可压缩范围，`summarizer.ts` 负责生成摘要。结合包内测试阅读压缩区间、失败与边界行为。token 测量可从 `packages/llm/token-meter/` 追踪。

## 压缩触发不是一个固定数字

压缩通常在请求前根据上下文窗口、已用 token、预留输出 token、headroom 和策略阈值决定。若只看当前输入长度，模型一开始生成长输出时仍可能溢出；若只看比例，又可能在短请求上频繁压缩。

```mermaid
flowchart TD
  Q[请求候选] --> M[Token meter]
  M --> P{超过阈值?}
  P -->|否| S[发送模型请求]
  P -->|是| R[选择可压缩区间]
  R --> U[生成摘要/替换 surface]
  U --> V[重新计算压力]
  V --> S
```

## DSH BasicCompactionEngine 的关键责任

`BasicCompactionEngine` 不只是调用一个摘要模型。它还需要确定路由模型、选择目标区间、保留最近内容、记录摘要调用和结果、避免并发压缩，并在压缩后重新评估请求。`selectCompactableRange()` 代表“哪些历史允许被替换”；`compactSurfaceRegion()` 代表“如何把替换写回 Session surface”；`summarizeWithLlm()` 代表“如何获得摘要”。

摘要调用使用 `purpose: 'compaction'`，这使它与用户请求区分开。阅读源码时检查摘要调用是否会再次触发普通 Agent Loop，检查它的 provider/model 来源，以及摘要失败后原始 surface 是否仍可恢复。

## 压缩质量的验证

压缩测试不应只断言字符串变短，还要验证：不可压缩事件未被删除；tool call/result 关联保持；摘要和引用事件可回放；token 预算重新计算；并发或重复触发不会破坏 surface。

## 练习

构造一个历史：用户要求、助手计划、工具调用、工具结果、助手总结。分别指出哪些内容可摘要、哪些必须原样保留，并解释为什么“最近 N 条消息”可能选出错误边界。

## 思考题

1. 裁剪、摘要和压缩分别改变什么？
2. 为什么压缩需要保留未完成 turn 的边界？
3. 摘要质量应该用哪些行为断言验证？
