# Cordis 如何组织插件

## 本章目标

理解 Cordis 提供的是插件装载、服务依赖、事件通信和效果清理机制。它是 DSH 插件化的工程底座，不是 Agent 策略或模型上下文。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 环境 | Cordis Context | `vendor/cordis/` 与 Cordis 教程 |
| 能力提供 | Service provider | 各 DSH 包入口的 `apply()` |
| 效果清理 | ctx.effect() / disposer | 插件注册实现与测试 |


## 最小关系

```mermaid
flowchart LR
  L[Loader / 插件配置] --> P[插件生命周期]
  P -->|提供| S[Context 服务]
  C[消费者插件 inject] --> S
  P --> E[事件与 effect 注册]
  D[插件卸载] -->|dispose| E
  D -->|撤销| S
```

Cordis 插件可以是带 `apply(ctx)` 的对象/函数，也可以是 `Service` 子类。服务提供者通过稳定 key（如 `ctx.llm`、`ctx.tools`、`ctx.sessions`）暴露能力；消费者用 `inject` 声明依赖。这样配置和依赖关系决定何时激活，而不是消费者手工猜启动顺序。

## Context、服务与事件

`Context` 是服务、插件作用域和事件 API 的运行环境。它不等于一个全局业务状态对象，也不等于模型 prompt context。查看 `vendor/cordis/src/context.ts` 理解 Context API；查看 `vendor/cordis/src/service.ts` 理解服务挂载；查看 `vendor/cordis/src/fiber.ts` 追踪插件加载和生命周期；查看 `vendor/cordis/src/events.ts` 理解 dispatch。

事件有明确分发语义：`emit` 观察通知，`parallel` 并发等待，`serial` 按序等待，`bail` 可提前给出结果，`waterfall` 由 listener 通过 `next()` 委托后续处理。Waterfall listener 若只是补充信息，必须调用 `next()`；不调用会短路后续链。

Cordis 的注册应随插件生命周期可撤销。`ctx.on()` 和 `ctx.effect()` 管理监听器及其他副作用；卸载时按注册关系清理。若替换 provider，既有消费者可能需要按 Cordis 生命周期重新激活，不能假设 Context 上的引用会自动热切换。

## 动手运行

运行服务替换示例：

```sh
node --import tsx/esm docs/agent-book/examples/02-cordis-services.ts
```

示例先加载服务提供者，再加载声明依赖的消费者；卸载原 provider 后，旧服务消失，加载新 provider 后消费者重新激活。它还创建隔离 Context，说明隔离作用域可以使用不同实现。对应源码可从 `vendor/cordis/src/context.ts` 的 `plugin()`、`isolate()` 以及 `vendor/cordis/src/fiber.ts` 的插件 Fiber 生命周期继续追踪。

## 插件化带来的能力和约束

Cordis 让 DSH 能把 LLM、工具、Loop 周边能力拆成可组合插件；部署可选择插件，扩展可增加 provider，配置也可替换特定实现。但“能装载”不等于“语义兼容”：替代者要满足消费者依赖的输入、结果、错误、生命周期和持久化要求。Cordis 不替你验证 Agent 语义正确。

Cordis 的操作型教程见 [Cordis tutorial](../cordis-tutorial/index.md)。

## 四个最小实验

学习 Cordis 不要从大型 DSH profile 开始。按下面顺序做四个小实验，每一步只增加一个概念：

1. **Service**：运行 `02-cordis-services.ts`，确认 `Service` 子类如何把能力挂到 `ctx.bookCalculator`。
2. **inject**：观察 consumer 的 `inject: ['bookCalculator']`，卸载 provider 后 consumer 为什么不应继续持有旧服务。
3. **effect / disposer**：阅读 `ToolsService.register()`，确认工具注册返回的清理逻辑如何跟随插件生命周期撤销。
4. **event / waterfall**：搜索 `ctx.on('agent/request'` 或 `ctx.on('tools/pre-execute'` 的 listener，特别观察带 `next()` 的 waterfall。对照 `vendor/cordis/src/events.ts` 的 waterfall 实现与 `packages/core/tools/src/events.ts` 的 `tools/pre-execute` 声明，确认返回决定值短路链条的含义；不要把所有事件都概括成必须调用 `next()`，只有 waterfall listener 需要按语义委托。

这四步对应 Cordis 最核心的运行关系：能力如何出现、消费者何时激活、副作用如何撤销、多个插件如何共同参与一条调用链。理解这些之后再看 DSH 的 profile/bundle，会比直接阅读一棵大型插件树容易得多。

## 可运行实验：waterfall 的委托与短路

```sh
node --import tsx/esm docs/agent-book/examples/07-tool-waterfall.ts
```

示例给 `tools/pre-execute` 注册两个 listener：第一个调用 `next()`，把决定权继续交给后续策略；第二个返回 `deny`，因此工具主体完全不会执行。工具调用仍会得到一个结构化失败结果，而不是让整批调用异常退出。这个实验把 waterfall 最关键的语义变成可观察行为：`next()` 表示继续委托，不调用它并返回决定值则会截断后续链。

## 从 Cordis 回到 DSH

DSH 的“一切皆插件”不是一句口号。可以把常见扩展分成三类：

| 类型 | 例子 | Cordis 提供的机制 | DSH 的语义责任 |
|---|---|---|---|
| 服务 provider | LLM runtime、Tools、Session store | Service / inject / 生命周期 | 定义统一能力接口与错误语义 |
| contribution | prompt section、tool definition、event listener | effect / scoped registration | 决定贡献如何进入请求或执行链 |
| 可替换实现 | LLM adapter、tool root、`SessionPersistence` backend | provider 注册、配置组合、dispose | 保证替换后 consumer 语义仍成立 |

因此 Cordis 解决的是“如何组合、注入和卸载”，而 AgentLoop、Session、Compaction 等插件各自解决的是业务语义。替换一个插件时要同时检查这两个层次。

## 思考题

1. `inject` 与直接 import 一个 provider 实现相比，分别表达了什么依赖？
2. provider 被卸载后，为什么消费者不能简单继续使用旧引用？
3. 哪些事件 listener 应调用 `next()`，什么情况下短路才是正确行为？
