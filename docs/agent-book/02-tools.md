# 给模型工具

## 本章目标

理解工具调用是模型与程序之间的协议，不是模型直接获得操作系统权限。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 工具注册 | ToolsService.register() | `packages/core/tools/src/index.ts` |
| step 工具快照 | ToolStep.capture() / ToolRegistry.getAll() | `packages/core/tools/src/step.ts`、`packages/core/tools/src/index.ts` |
| 工具执行 | ToolsService.execute() 与 executor | `packages/core/tool-registry-native/src/index.ts` |


## 工具调用分工

工具通常包含可供模型理解的名称、用途和参数 schema，以及由宿主程序执行的实现。模型生成结构化调用意图；运行时校验并派发；工具结果再作为观察交还模型。

```mermaid
sequenceDiagram
  participant M as 模型
  participant T as 工具注册表
  participant H as 工具实现
  M->>T: 名称与参数
  T->>T: 检查是否注册及参数
  T->>H: 执行
  H-->>T: 结果或错误
  T-->>M: 工具结果消息
```

模型提出调用，不代表调用一定会执行。运行时可依据权限、策略、参数和执行环境拒绝、要求审批或限制能力。Shell、文件系统、网络等工具尤其需要明确隔离范围和失败语义。

## 工具的闭环位置

只把工具 schema 放进提示词并不足够：必须有执行器识别模型返回的调用、产生结果，并以协议要求的关联标识回填对话。没有回填，模型看不到操作效果；没有停止条件，循环可能无限继续。

```mermaid
flowchart TB
  S[工具定义与 schema] --> M[模型选择工具]
  M --> V[运行时校验与策略]
  V --> E[执行器]
  E --> R[结果记录]
  R --> C[后续模型请求]
```

## DSH 对应实现

DSH 的 `ctx.tools` 管理注册和执行，`packages/core/tools/src/index.ts` 是核心入口；工具定义也会参与系统提示词的模型可见内容。AgentLoop 消费模型返回的 tool calls，并把执行结果写入 Session。实际添加工具的仓库指南是 [adding-a-tool](../cookbook/adding-a-tool.md)。

## 工具定义的四个部分

一个可用工具至少有四层：模型看到的名称和描述、参数 schema、程序执行函数、用户看到的结果呈现。生产系统还要增加权限策略、超时、取消、输出大小限制和错误分类。

```mermaid
flowchart TB
  D[定义] --> S[模型 schema]
  D --> E[执行器]
  D --> R[结果 schema / UI 展示]
  E --> P[权限、超时、取消]
  P --> O[外部副作用]
  O --> R
```

如果只有执行函数没有 schema，模型不知道如何调用；只有 schema 没有执行函数，模型只能“假装调用”；只有原始输出没有结构化结果，UI 和后续模型都难以稳定处理。

## 工具结果不是普通字符串

工具结果至少应能区分成功、业务失败、参数错误、权限拒绝、超时和未知结果。把所有情况拼成一段字符串会让模型无法判断是否可以修正参数、是否应该请求用户批准，或是否已经发生了不可逆副作用。

在 DSH 中，`ToolsService.register()` 要求工具提供模型定义和输出呈现信息，并返回 disposer。工具注册、schema 暴露和执行器选择是三个相互关联但不同的步骤；阅读 `packages/core/tools/src/index.ts` 时应分别追踪 `register()`、`ToolStep.capture()` 对当前 Agent 工具声明的快照，以及 `execute()`。

## 练习：设计一个只读工具

设计 `read_text_file`，先不要实现文件读取：写出名称、用途、参数、成功结果、文件不存在、权限拒绝和内容过大的结果。然后回答：哪些字段给模型看，哪些字段只给 UI，看似相同的错误为什么不能都叫“失败”？

## 思考题

1. 为什么模型生成的参数需要在运行时再次校验？
2. 工具实现返回结果后，为什么还需要再调用模型？
3. “模型可见的工具”与“进程实际可执行的权限”应当如何区分？
