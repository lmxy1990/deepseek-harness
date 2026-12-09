# 在 DSH 中使用内置 ctx

# 在 DSH 中使用内置 ctx

## 本章目标

学会从已有 DSH 插件反向理解内置 `ctx`：它暴露哪些服务、插件如何注入，以及如何把贡献挂入运行时。

## 阅读一个插件

```mermaid
flowchart LR
  Y[cordis.yml 插件行] --> P[插件入口]
  P --> I[inject 声明依赖]
  I --> C[ctx 上的服务]
  P --> R[register / on 注册贡献]
  R --> U[Agent、工具或 UI 消费]
```

第一步从插件入口和包 README 找出 `apply`、`inject`、配置 schema；第二步追 `ctx.xxx` 对应的服务定义及 provider；第三步查注册返回的 disposer 和插件卸载行为；最后定位 consumer 与测试。不要仅凭服务名猜实现。

## 常见贡献点

模型 adapter 注册到 `ctx.llm`；模型可调用工具注册到 `ctx.tools`；提示词内容由 SystemPrompt 能力组织；Agent 生命周期可通过类型化事件扩展；持久 Session 行为必须遵循事件日志规则。具体 API 以各包 README、类型和示例为准，推荐先看 [扩展指南](../architecture.md#where-new-behavior-goes) 与 [工具教程](../cordis-tutorial/07-into-the-harness.md)。

## 实操检查清单

1. 找到服务定义、服务提供者和消费者三个角色。
2. 确认插件是否在目标 profile/bundle 中加载。
3. 确认贡献通过 Cordis 生命周期管理，且卸载时清理。
4. 为模型可见的新输入设计持久事件和恢复路径。
5. 运行与该贡献对应的测试，不把临时 demo 当作受支持应用入口。

## 理解问题

1. 为什么只在插件中调用 `ctx.tools.register()` 仍不足以证明用户能用到工具？
2. 如何判断服务由哪个插件提供、哪个插件消费？
3. 扩展提示词时，怎样维持 Session 可重建性？
