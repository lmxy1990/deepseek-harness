# DSH 的 Session、投影与恢复

# DSH 的 Session、投影与恢复

## 本章目标

理解 Session 事件日志如何支持对话重建、模型请求生成和恢复，而不是把它看成普通聊天数组。

## 事件到视图

```mermaid
flowchart TB
  A[Agent 操作] --> E[Session 事件追加]
  E --> L[持久化日志]
  L --> P[消息/状态投影]
  P --> Q[模型请求历史]
  L --> R[恢复与修复]
  P --> UI[客户端展示]
```

日志记录发生过的事实；投影按消费目的组织事实。一次工具调用、结果和错误必须保持可关联；界面视图与模型消息序列可能不同。扩展模型可见输入时，必须考虑它如何进入 Session 事件以及如何重建。

## DSH 阅读入口

Session 主实现见 `packages/core/session/src/index.ts`，事件类型见 `types.ts`，工具消息派生逻辑也在该包；surface replacement 与 repair 分别可从 `surface.ts`、`repair.ts` 追踪。Session 兼容性、SQLite schema 以及已发布数据的迁移有专门规则，修改之前应先读根 `AGENTS.md` 链接的持久化规范。

## 理解问题

1. 为什么界面投影不应默认成为唯一持久事实？
2. 新增一种模型可见数据时，需同时考虑哪些读取路径？
3. 未完成工具调用在恢复时如何避免被误报为成功？
