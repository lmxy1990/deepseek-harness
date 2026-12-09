# 规划、持续执行与恢复

## 本章目标

理解持续完成任务需要规划以外的任务边界、执行观察、停止条件和恢复依据。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 继续驱动 | AgentLoop driver | `packages/core/agent-loop/src/agent.ts` |
| 恢复事实 | Session repair / resume | `packages/core/session/src/repair.ts`、`resume` 测试 |
| 未知工具结果 | ToolCallRecovery | `packages/core/session/src/repair.ts` |


## 从计划到闭环

模型可以输出计划，但每一步仍要变成可观察的动作，并根据实际结果更新计划。任务可能跨越多个模型请求、工具调用甚至进程重启，因此需要区分“继续本轮循环”和“从持久 Session 恢复”。

```mermaid
flowchart LR
  G[目标] --> P[当前计划/下一步]
  P --> A[受控动作]
  A --> O[观察结果]
  O --> D{完成或需调整?}
  D -->|调整| P
  D -->|完成| Z[总结并停止]
  O --> S[持久记录]
  S --> R[恢复时重建]
```

可恢复系统需要可靠记录已发生的事实，并识别未完成工具调用的状态；不能仅凭模型生成的“我做过了”推断副作用已成功。重试可能造成重复写入，因此工具应提供幂等策略或明确未知结果。取消、超时和部分失败都要成为可见状态。

## DSH 的相关模块

AgentLoop 管理 turn 与 step 生命周期；Session 记录事件；Session repair 逻辑处理未完成工具状态。可以从 `packages/core/agent-loop/`、`packages/core/session/src/repair.ts` 以及各自恢复测试阅读。任务规划、Todo、Goal 等能力是独立插件，不应误认为它们替代了底层循环。

## 继续运行的三种含义

“继续”可能表示继续当前 step、开始同一 turn 的下一步、或进程重启后从 Session 恢复。三者使用不同的状态来源：当前 step 需要内存中的 abort 和队列；下一步需要 turn/inbox 状态；重启恢复必须依赖已提交事件。

```mermaid
flowchart TB
  A[当前模型请求] --> B[工具仍在执行]
  B --> C[继续当前 step]
  A --> D[step 已结束，任务未完成]
  D --> E[下一 step/turn]
  A --> F[进程退出]
  F --> G[从 Session 重建]
```

## 未知结果是核心难题

网络超时不一定意味着外部操作没有发生。例如创建文件的请求在服务端成功后，客户端才断开。恢复系统必须把结果标成 unknown，而不是自动改成 failure；重试前要判断工具是否幂等，或者让用户确认。

DSH 的 `ToolCallRecovery`、`TOOL_NOT_STARTED` 和 `TOOL_OUTCOME_UNKNOWN` 表达了这种区别。阅读 `packages/core/session/src/repair.ts` 时重点看：哪些工具调用可以安全关闭、哪些只能标记未知、修复结果如何进入后续消息。

## 练习

为“发送邮件”设计超时后的恢复策略。说明为什么自动重试可能重复发送，以及 Session 应记录什么信息来支持人工判断。

## 思考题

1. 继续运行、继续对话和恢复进程分别意味着什么？
2. 为什么计划本身不能替代工具结果和 Session 事实？
3. 对非幂等工具，超时重试前必须知道什么？
