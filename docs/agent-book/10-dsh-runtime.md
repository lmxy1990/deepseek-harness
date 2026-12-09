# DSH 的运行时总图

# DSH 的运行时总图

## 本章目标

从产品启动到一次模型工具往返，建立 DSH 的端到端阅读路线。

## 启动与请求

```mermaid
flowchart TB
  L[dsh profile 启动] --> C[Cordis 加载插件树]
  C --> S[服务注册与依赖注入]
  S --> A[Agent / Session]
  A --> P[SystemPrompt 与上下文投影]
  P --> M[LLM Runtime]
  M -->|工具调用| T[Tools 与执行环境]
  T --> E[Session 事件]
  E --> A
  M -->|最终响应| E
```

DSH 的架构原则是通过 profile 与插件配置组成应用，不把一个固定的大循环写死为唯一扩展方式。启动组合决定哪些实现存在；服务依赖让消费者使用能力；事件和 effect 管理生命周期。模型可见信息需要能从 Session 日志重建，这是检查扩展是否完整的重要问题。

## 建议源码顺序

1. 先读 [架构文档](../architecture.md)，理解 profile、bundle 和插件。
2. 读 `packages/core/agent-loop/src/index.ts` 与 `agent.ts`，定位 create/resume 和 turn/step。
3. 追踪 `ctx.llm`、`ctx.tools`、`ctx.session` 的消费。
4. 再读对应测试：loop、tool calls、request reconstruction、resume。

具体 profile 是运行配置事实，阅读时可用仓库文档说明的 `dsh --dump-config` 入口检查当前组装结果；不要从单个包推断所有 profile 都加载相同插件。

## 理解问题

1. profile 与 AgentLoop 分别决定什么？
2. 如何从一次工具调用追踪到 Session 记录？
3. 为什么只看 package 目录不足以知道某功能是否在某 profile 启用？
