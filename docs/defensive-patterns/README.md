# 防御性模式


本目录整理了阅读源码时值得留意的实现模式，按「规则 + 它所防止的缺陷」说明。每条模式介绍应成立的条件、适用范围、例外和正反示例，供理解代码设计时参考，不是提交或评审门禁。

<a id="why-these-rules"></a>

## 这些规则背后的思想

下面五条习惯覆盖了绝大部分内容，每一页都是它们在某类制品上的落地：

- **把正确性显式化。** 把它写进结构——具名调用点、显式生命周期、显式条件与类型——而不是事后用时序去补偿。
- **只留一个真相。** 一份数据一条读取路径，一个事实一个正家，共享状态一个所有者。
- **走注册面扩展。** 新能力靠注册接入；既有载体不再承接新逻辑，而不是在它内部长出分支。
- **把改动面压成评审面。** 改动只包含其声明的行为变化所需的行；迁移是搬代码而不是重写；涉及性能的改动附带测量。
- **让结论可复查。** 设计判断尽量对应到具体代码、可重复的操作或明确的数据，而不是依赖记忆。

| 你在改什么 | 读哪篇 |
|---|---|
| 包导出面、包形态、构建面、依赖声明 | [package-surface.md](package-surface.md) |
| 远程服务、`@Remote` 方法、API 分发、API 层的业务归属 | [remote-and-api.md](remote-and-api.md) |
| 客户端组件、slots、store、hooks、effect、样式表选择器 | [client-components.md](client-components.md) |
| Session 读取、持有、会话节点、renderer | [conversation-and-session.md](conversation-and-session.md) |
| 时序、状态表示、共享归属、去中心化、重构、迁移、性能证据、清理、回调、子进程 | [general.md](general.md) |

类型定义与各子系统语义见 [subsystems/](../subsystems/README.md)；本目录整理实现模式，语义页说明类型的含义。带编号的代码设计规则见 [DSH 核心准则](../core-guidelines/README.md)。
