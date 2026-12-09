# 源码阅读与验证方法

## 本章目标

建立可以重复执行的阅读方法：从一个具体行为出发，沿配置、插件、服务、事件和数据记录走到测试，再用实验验证理解。

## 本章源码映射

| 本章概念 | DSH 对应 | 首要阅读位置 |
|---|---|---|
| 入口行为 | 用户输入 / profile | 启动配置与 AgentLoop |
| 中间事实 | Session events | `packages/core/session/` |
| 验证证据 | 测试与可运行示例 | `docs/agent-book/examples/` |


## 六步追踪法

```mermaid
flowchart LR
  U[明确行为问题] --> C[找到应用配置]
  C --> P[确认插件启用与依赖]
  P --> S[定位服务 provider]
  S --> X[追 consumer 调用]
  X --> D[检查事件 / Session 副作用]
  D --> T[测试与可运行实验]
  T --> U
```

每一步都问一个可回答的问题：

1. **行为**：用户看到了什么？先定义成功和失败的外部现象。
2. **配置**：哪个 profile/bundle 加载相关插件？代码存在不等于功能启用。
3. **Provider**：哪个插件提供注入的服务？服务定义和实现可能分属不同包。
4. **Consumer**：谁调用服务，调用发生在什么生命周期阶段？
5. **数据**：结果是否进入 Session？模型请求能否从持久数据重建？失败和取消如何表示？
6. **验证**：测试验证了哪个行为？还缺少恢复、卸载、并发或真实 provider 路径吗？

## 以一次工具调用为例

从 `packages/core/agent-loop/src/agent.ts` 的工具调用处理处开始，追到 `ctx.tools.execute()`；再到 `packages/core/tools/src/index.ts` 的 executor 选择和执行；继续追工具结果如何追加到 `agent.session`，以及下一步 `buildRequest()` 如何使用投影消息。然后从 profile 配置确认相应工具插件和 executor 确实会加载。最后对照 AgentLoop 和 Tools 的测试，分别确认选择、执行、失败报告和结果回传。

源码阅读时使用符号名和文件路径，不依赖可能漂移的行号。可用 `rg -n "execute\(|deriveMessages\(|prepareRequest\(" packages` 搜索调用点，再用测试名称定位行为证据。Mermaid 图应表达你已经从代码确认的调用关系，不应把概念图误当实现证明。

## 读完本书后的下一步

从 [DSH 架构图](../architecture.md) 选择子系统，再读其包 README、服务类型、provider、consumer 和测试。Cordis 的 API 语义见 [Cordis Primer](../cordis-primer.md)，动手教程见 [Cordis tutorial](../cordis-tutorial/index.zh.md)。涉及外部产品的当前功能时，查对应厂商官方文档并注明检索日期；不要用产品宣传页推断未公开的内部实现。

## 思考题

1. 为什么从一个可观察行为开始，比从 package 目录浏览更容易得到完整调用链？
2. 测试通过能证明哪些事实，又不能证明哪些部署配置事实？
3. 如果你发现模型可见信息没有对应 Session 记录，应如何验证恢复是否会丢失它？
