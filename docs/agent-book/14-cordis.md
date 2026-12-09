# Cordis 如何组织插件

# Cordis 如何组织插件

## 本章目标

掌握 Cordis 的最小运行方式：插件在共享 Context 上注册服务、事件监听和可回收效果。

## Context 与依赖

```mermaid
flowchart TB
  C[共享 Context] --> A[插件 A 提供 service]
  C --> B[插件 B inject service]
  A --> E[事件/效果注册]
  B --> E
  L[插件卸载] --> D[清理注册与效果]
```

插件不只是一个目录，而是具有加载入口和生命周期的贡献者。服务定义描述消费者依赖，服务提供者把实现挂到 Context，消费者通过注入获得依赖。事件用于通知或扩展流程；effect 让注册随插件卸载而撤销。依赖顺序和缺失服务应明确处理。

## 为什么有利于 Agent 工程

如果模型接入、工具、Loop、Session 都通过插件提供，部署组合可以选择实现，扩展也能在不复制整个运行时的情况下增加能力。可插拔并非“任意替换都安全”：替代实现必须满足同一接口和语义，并保持日志、生命周期、错误和安全约束。

Cordis 本身不决定 Agent 的规划策略；它提供组织、依赖与生命周期机制。DSH 将 Agent 能力建立在这些机制上。深入 Cordis 概念见 [Cordis Primer](../cordis-primer.md)，逐步实践见 [Cordis tutorial](../cordis-tutorial/index.md)。

## 理解问题

1. Context 解决什么问题，为什么不等于一个全局业务状态对象？
2. 插件卸载时，事件监听和注册表条目应如何处理？
3. 插件化带来的自由度有哪些兼容与诊断成本？
