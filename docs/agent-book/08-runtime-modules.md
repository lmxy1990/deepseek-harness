# Agent Runtime 的功能模块

## 本章目标

把 Agent 从“一个循环”拆成可独立理解的工程职责，并用这些职责读 DSH 的包，而不是把目录名当架构。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 模型协议 | LlmRuntime / adapter | `packages/llm/llm/src/index.ts` |
| 行为控制 | AgentLoop | `packages/core/agent-loop/` |
| 事实与投影 | Session / compaction | `packages/core/session/`、`packages/compaction/` |


## 模块图

```mermaid
flowchart TB
  User[用户 / UI / SDK] --> Intake[输入与任务入口]
  Intake --> Loop[Agent Loop]
  Loop --> Context[请求上下文构造]
  Context --> LLM[LLM 协议适配]
  LLM --> Loop
  Loop --> Guard[策略 / 审批 / 预算]
  Guard --> Tools[工具定义与执行分派]
  Tools --> Env[文件 / Shell / 网络等环境]
  Env --> Loop
  Loop --> Session[事件日志与持久化]
  Session --> Projection[模型 / UI / 恢复投影]
  Projection --> Context
  Memory[检索记忆] --> Context
  Loop --> Observe[状态 / 日志 / 遥测]
```

箭头表示信息或控制关系，不意味着独立进程。一个职责可由多个插件实现，一个插件也可能同时参与多个职责。

## 职责表

| 职责 | 接收什么 | 产出什么 | 不应独占的决定 |
|---|---|---|---|
| 输入入口 | 用户文本、SDK 命令、继续消息 | 已分类并排队的输入 | 模型协议细节 |
| Loop | 输入、当前状态、模型观察 | 下一步、停止原因、生命周期事件 | provider 私有 HTTP 协议 |
| 上下文构造 | Session 投影、工具 schema、动态资料 | 一次请求的有序输入 | 外部副作用权限 |
| LLM adapter | 统一请求 | 统一流、消息、失败 | 是否执行工具或结束任务 |
| 工具层 | 工具调用意图、工具集 | 结构化结果或失败 | 越权绕过宿主策略 |
| 执行环境 | 已授权的操作 | 文件、进程、网络等事实 | 对话历史解释 |
| Session / persistence | 事件与 checkpoint | 可重建的持久记录 | UI 排版 |
| Projection | 持久事实和策略 | 消费者所需的视图 | 修改事实源来迎合单个消费者 |

策略、权限、取消、超时、资源回收和可观测性是横切责任。它们常通过执行器包装、事件钩子或专门插件接入，但必须明确哪个组件作最终决定、谁报告失败。

## 以文件读取请求为例

用户说“读取配置并解释”。入口把文本排入 Agent；Loop 准备本 step 的模型选择与工具集；上下文构造器把系统说明、可用工具和 Session 消息组成请求；adapter 将统一请求翻成供应商协议。模型若提出 `read_file`，工具层验证调用并经过策略，再把操作交给文件执行环境。结果进入 Session，下一 step 从记录派生消息，模型据此解释文件内容。

任何一步都可能失败：adapter 网络错误由请求/循环路径报告；权限拒绝不能伪装为空文件；文件读取超时不能自动证明没有副作用；Session checkpoint 失败时是否允许继续，取决于 durability policy。把错误职责也画进模块图，才能判断系统是否可恢复。

## 映射到 DSH

DSH 中，[Agent loop](../../packages/core/agent-loop/src/agent.ts) 编排 turn/step；[LLM runtime](../../packages/llm/llm/src/index.ts) 提供 adapter 路由；[Tools service](../../packages/core/tools/src/index.ts) 管注册、step 工具集与执行分派；[SystemPrompt](../../packages/core/system-prompt/src/index.ts) 组织提示词、动态 context 与 schema；[Session 接口](../../packages/core/session/src/session.ts) 与 [Session store](../../packages/core/session-store/src/index.ts) 提供事件和消息投影；[BasicCompactionEngine](../../packages/compaction/compaction-basic/src/index.ts) 实现一种上下文压力策略。文件和命令等能力由更具体的插件提供。

一个请求可以沿 `ReactLoopAgent.preStep()` → `prepareRequest()` → `ctx.llm` → `step()` 中的工具分支 → `ctx.tools.execute()` → Session 事件 → 下一次 `buildRequest()` 跟踪。模块分包不代表这些调用跨进程。

## 阅读练习

选“搜索代码并修改一个文件”。分别写出 Loop、LLM、工具、权限、文件系统、Session、UI/SDK 各自需要知道什么。再设想 adapter 超时和文件写入超时，说明二者的恢复语义为什么不同。

## 模块追踪实验

不要只根据包名给系统分层。选择一次 `read_file`、Shell 命令或其他工具调用，从 `ReactLoopAgent.preStep()` 开始记录每个对象经过哪个职责模块：模型选择、工具快照、prompt assembly、`buildRequest()`、adapter、tool execution、Session append。然后再反向检查每一步是“控制流”“数据投影”还是“外部副作用”。如果某个步骤同时承担三种责任，就继续往它依赖的 service/provider 拆。

实验完成后应能写出一张不依赖具体产品名称的表：每个模块的输入、输出、生命周期拥有者、失败拥有者和可替换点。这个表比记住 package 目录更适合迁移到其他 Agent 工程。

## 思考题

1. 为什么 LLM adapter 不应该决定 Agent 何时停止？
2. 工具 schema、授权判断和实际执行为何要区分？
3. 小型程序可以合并哪些模块实现，但仍要保留哪些责任边界？
