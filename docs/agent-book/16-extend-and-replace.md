# 扩展与替换 DSH 能力

# 扩展与替换 DSH 能力

## 本章目标

把“插件化，所以一切都能替换”转化为可验证的工程步骤：识别扩展点、满足角色和语义、通过配置组成。

## 新增还是替换

```mermaid
flowchart TD
  G[新需求] --> Q{已有能力接口?}
  Q -->|有| N{增加实现还是替换 provider?}
  Q -->|没有| D[定义服务、provider、consumer]
  N -->|增加| A[注册新工具/adapter]
  N -->|替换| R[同接口实现 + 配置 patch]
  A --> T[profile 装配与测试]
  R --> T
```

新增工具通常保留现有工具集；替换服务提供者则需要确认消费者依赖的语义完整。Loop 是关键编排点，改动它会影响 Session、SDK、恢复和快照；仓库约定优先使用已文档化扩展点，而不是直接修改核心循环。

## DSH 的配置与安全边界

DSH 通过 profile、bundle 和有序 patch 组成插件树。架构文档指出配置行可以替换或插入；实际 patch 的路径、目标 profile 和插件可用性应以当前配置与命令验证。新能力必须考虑模型可见内容持久记录、权限、错误处理、测试、README 和 JSDoc。不要把“Cordis 可加载插件”误解为“无需应用支持即可任意覆盖内部行为”。

## 实操路线

可先用仓库的 [Cordis 教程](../cordis-tutorial/index.md) 创建插件，再阅读 [LLM adapter 教程](../cookbook/adding-an-llm-adapter.md) 或 [tool 教程](../cookbook/adding-a-tool.md)。变更公开或持久化行为前遵守根 `AGENTS.md` 的升级和 Session 格式要求。仅在本地验证，不要用绕开 profile 启动约束的私有入口。

## 理解问题

1. 插件可以加载，是否意味着能安全替换任意服务？需要哪些兼容条件？
2. 添加工具与替换工具 provider 对依赖者的影响有什么不同？
3. 为什么修改 AgentLoop 的风险高于增加一个独立工具？
