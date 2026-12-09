# Agent Runtime 的功能模块

# Agent Runtime 的功能模块

## 本章目标

用稳定职责而非产品命名拆解 Agent 工程，让后续读 DSH 源码有地图。

## 功能分层

```mermaid
flowchart TB
  UI[UI / API / SDK] --> OR[编排与 Loop]
  OR --> CTX[上下文构造与压缩]
  OR --> LLM[模型接入]
  OR --> TOOL[工具注册与执行]
  TOOL --> ENV[执行环境与权限]
  OR --> SES[Session 与持久化]
  SES --> REC[恢复与重建]
  RET[检索/记忆] --> CTX
  OBS[日志、指标、反馈] --- OR
```

LLM 层处理 provider、请求和流式响应；Loop 决定何时调用模型、执行工具和停止；工具层定义模型可调用能力；执行环境管理文件、进程和沙箱；上下文层形成每次请求；Session 保存可追溯事实；compaction 降低输入成本；权限、恢复、UI、API 与可观测性横跨这些部分。

这些是职责分类，不要求每个项目都对应一个包。有的系统把多层放在一个进程或模块中，有的将执行环境隔离到远端。判断模块边界的关键是它是否拥有独立变化的策略和明确的输入输出。

## 从分类回看 DSH

DSH 以 Cordis 插件组装服务：`agent-loop`、`llm`、`tools`、`session`、`system-prompt`、`compaction` 等包分别承担相关职责。阅读 [architecture.md](../architecture.md) 获取仓库当前组成；本书后续章节解释关键路径，而不手工复制完整包目录。

## 理解问题

1. 为什么“LLM 接口”和“Agent Loop”通常不应是同一职责？
2. 权限检查应只放在工具 schema 中吗？为什么？
3. 哪些模块职责可以合并，哪些独立变化的策略值得拆开？
