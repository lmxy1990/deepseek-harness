# 从 AI 问答到 Agent

## 本章目标

理解 Agent 不是一种新的基础模型，而是把模型放进一个能读取输入、调用能力、观察结果并继续决策的软件运行时。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 模型输出 | AgentLoop / LLM 服务 | `packages/core/agent-loop/`、`packages/llm/llm/` |
| 外部动作 | Tools 与 executor | `packages/core/tools/` |
| 运行事实 | Session | `packages/core/session/` |


## 从一次回答开始

最简单的问答系统把用户文本交给模型，再把模型输出显示给用户。模型的输出是终点；它不能因为“说要查看文件”就真的读取文件。

```mermaid
sequenceDiagram
  participant U as 用户
  participant A as 应用
  participant M as 模型
  U->>A: 问题
  A->>M: 对话消息
  M-->>A: 文本答案
  A-->>U: 展示答案
```

当任务要求读取文件、搜索资料或执行命令时，纯文本回答无法完成外部操作。应用必须给模型一个受控的能力接口，并负责执行模型提出的操作。

## Agent 的最小定义

本书把 Agent Runtime 定义为一个循环式应用：它维护本轮可见上下文，把请求交给模型，根据模型响应选择继续回答或执行已授权的工具，再将观察结果交回模型。模型负责基于输入生成下一步；程序负责验证、执行、记录和停止。

```mermaid
flowchart LR
  U[用户目标] --> R[运行时构造请求]
  R --> M[模型决策]
  M -->|最终答复| U
  M -->|工具请求| X[运行时执行工具]
  X --> O[工具结果]
  O --> R
```

因此，“Agent 自主”不等于模型脱离程序独立运行。运行时仍控制哪些工具存在、何时执行、哪些结果能进入后续请求、何时停止，以及如何处理错误和取消。

## 一个工程而非模型底座的问题

模型可以提出计划，但运行时要定义计划如何执行、失败是否重试、历史如何持久化、权限如何判断、上下文如何缩减。不同产品的体验差异，常常来自这些工程决策，而不只是模型本身。

在 DSH 中，模型循环由 `packages/core/agent-loop` 实现，Session 由 `packages/core/session` 提供，工具和 LLM 则由各自服务及插件提供。整体架构见 [DSH 运行时总图](10-dsh-runtime.md)。

## 从“会生成文本”到“能完成任务”

把能力放进 Agent 之前，先区分三种输出：文本输出、结构化决策和外部副作用。文本输出可以直接展示；结构化决策需要被程序解释；副作用必须由程序执行并确认。这个区分能避免把模型的自我描述当成事实。

```mermaid
flowchart TD
  M[模型生成] --> T[文本]
  M --> D[结构化动作]
  D --> V[程序校验]
  V --> X[外部执行]
  X --> F[可观察事实]
  F --> M
```

## 第一个最小实现

学习 Agent 时可以先写一个内存版本：`messages` 保存消息，`model()` 返回最终文本或工具调用，`tools` 是名称到函数的映射，`while` 循环负责继续。这个版本故意没有 Session、压缩和并发，用来观察四个核心元素的关系。

伪代码如下：

```ts
while (true) {
  const response = await model({ messages, tools })
  messages.push(response.message)
  if (response.kind === 'final') return response.text
  const result = await tools[response.call.name](response.call.args)
  messages.push(result.message)
}
```

它不能直接用于生产，因为没有参数校验、权限、取消、重试、持久化和上下文预算。但它是很好的认知起点：后续所有复杂模块，都是在补足这些缺口。

## 本章小结

Agent 的核心不是“模型变成了人”，而是模型成为一个受控决策节点。模型给出下一步候选，运行时负责把候选变成可验证的动作，并把结果重新提供给模型。

## 思考题

1. 模型输出“我已经读取了文件”，和运行时实际调用文件工具有什么区别？
2. 哪些职责必须由运行时而不能只靠提示词保证？
3. 如果模型每次只回答、不执行操作，Agent Loop 还需要存在吗？
