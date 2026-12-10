# 在 DSH 中使用内置 ctx

## 本章目标

从 DSH 插件代码识别 Cordis 的 Context、服务定义、provider 和 consumer，并运行一个已有的工具注册实验。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 服务消费 | ctx.systemPrompt / ctx.tools | 示例 `examples/greet-tool.ts` |
| 工具注册 | register() | `packages/core/tools/src/index.ts` |
| 插件卸载 | 插件 fiber / disposer | `examples/03-dsh-tools.ts` |


## 从 `ctx.xxx` 反查服务

```mermaid
flowchart LR
  Y[Profile / bundle 配置] --> P[插件 apply]
  P --> I[inject 服务名]
  I --> D[服务定义与类型]
  D --> V[Provider 注册实现]
  V --> C[Consumer 调用 ctx.xxx]
  C --> R[Agent / 请求 / Session 行为]
```

TypeScript 里出现 `ctx.tools`，只能说明 consumer 使用了 `tools` 服务。要理解能力，必须分别找出服务类型、谁挂载 provider、哪个配置启用了它、谁调用它，以及测试覆盖了什么。

## 用工具插件走一遍

本书提供一个复用 DSH 内置服务的最小实验：

```sh
node --import tsx/esm docs/agent-book/examples/03-dsh-tools.ts
```

它加载 SystemPrompt、Tools、Native Registry 和示例工具，检查注册工具的 schema 可被解析、提示词能装配、执行结果可读，并在插件卸载后检查工具和提示词贡献已清理。`greet-tool.ts` 的 `apply()` 调用 `ctx.tools.register()` 和 `ctx.systemPrompt.section()`；这两个注册效果归 Cordis 插件作用域管理。阅读 `examples/greet-tool.ts`，再对照 `packages/core/tools/src/index.ts` 的 `register()`、`getAll()`、`execute()`，以及 `packages/core/tool-registry-native/src/index.ts` 如何调用 `ctx.tools.setRoot()` 安装原生工具根注册表。

这段实验只验证服务层，不启动受支持的 DSH 应用，也不访问真实模型。实际应用入口由 profile/bundle 配置决定；不要由实验能运行推断工具已经进入某个产品 profile。

## 贡献点的选择

- 增加模型可调用能力：追 `ctx.tools` 与对应 executor。
- 增加提示词资料：追 SystemPrompt 的 section/context provider，并确认模型可见数据如何记录和重建。
- 接入模型协议：追 `ctx.llm` 的 adapter 注册和 provider 配置。
- 观察或扩展 Agent 生命周期：先查类型化事件及其 dispatch mode；waterfall 需遵守 `next()` 语义。
- 改变 Session 或恢复行为：从事件格式、投影、store 和测试整体阅读，不把持久化逻辑藏进临时插件状态。

## 实际阅读步骤

1. 从目标 profile 或 bundle 找到插件配置行，确认是否启用及覆盖了什么配置。
2. 在插件入口看 `inject`、`apply` 和配置类型。
3. 搜索服务声明和 provider 的挂载位置。
4. 找 consumer 的调用点以及它处理的错误、取消和卸载情况。
5. 找测试验证正常路径、失败路径和生命周期清理。

## 实操：从一个 `ctx.tools` 调用反查完整插件关系

以 `greet-tool.ts` 为起点，不要直接读 Tools 的所有实现，而是按 consumer → service → provider → composition 的顺序反查：

```mermaid
flowchart LR
  G[greet-tool apply] --> R[ctx.tools.register]
  R --> S[ToolsService]
  S --> N[Native tool registry root]
  N --> L[AgentLoop ToolStep.capture]
  L --> P[SystemPrompt assembly]
  L --> X[ToolsService.execute]
```

具体练习：

1. 在 `greet-tool.ts` 标出 `inject`，说明插件依赖哪些服务。
2. 跳到 `ToolsService.register()`，找 registration 是如何进入 scoped layer 的。
3. 跳到 `tool-registry-native`，确认 native root 如何安装到 `ctx.tools`。
4. 跳到 `ReactLoopAgent.preStep()`，确认本 step 为什么用 `ToolStep.capture()` 而不是每次执行时重新枚举所有工具。
5. 卸载 greeting 插件，再运行 prompt assembly，确认 schema 与 guidance 同时消失。

完成这组练习后，你应该能用同样方法反查 `ctx.llm`、`ctx.systemPrompt`、`ctx.sessions` 等服务，而不依赖别人告诉你“这个包是干什么的”。

## 实操：给内置 ctx 增加动态 context 与策略 listener

运行 `06-system-prompt-context.ts` 后，沿 `ctx.systemPrompt.context()` → `SystemPrompt.refreshContext()` 追踪动态资料；再运行 `07-tool-waterfall.ts`，沿 `ctx.on('tools/pre-execute', ...)` → `ToolExecutionPipeline` 追踪策略 waterfall。两个实验分别代表最常见的两类 DSH 插件贡献：**向模型请求增加资料**，以及**在已有执行路径上增加策略**。它们都不需要修改 AgentLoop。

## 实操：判断一个新需求应该挂在哪里

遇到新需求时先问“它改变的是能力、请求、策略还是持久事实”：新增模型可调用动作通常进入 `ctx.tools`；新增模型说明进入 SystemPrompt contribution；改变 provider 协议进入 `ctx.llm` adapter；改变 step 前策略优先找 `agent/pre-step` 等扩展事件；需要恢复的模型可见事实必须进入 Session。只有现有扩展点无法表达语义时，才考虑修改 AgentLoop 本身。

## 思考题

1. 怎样证明一个插件不仅存在于源码，而且在目标运行配置中生效？
2. 为什么工具 schema 可见不等于工具已具备执行能力？
3. 插件注入的动态上下文若会影响模型决策，如何在 Session 恢复时重建？
