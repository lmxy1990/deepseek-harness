# DSH 核心准则


## 概述

编写 DeepSeek Harness 代码的规则，风格沿用 [C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines)。每条规则有一个稳定编号，以及 [G.1](general.md#g1) 规定的各个部分。

## 分组

- [G：通用](general.md)
  - [G.1：每条规则都按标准格式编写](general.md#g1)
  - [G.2：避免在公共接口参数中使用回调](general.md#g2)
  - [G.4：只存储状态，用函数或方法计算派生值](general.md#g4)
  - [G.5：不要嵌套条件表达式，操作数保持字面量级别](general.md#g5)
  - [G.6：不在基础设施中实现特定业务的诉求](general.md#g6)
  - [G.7：在集成处将外部数据转换为领域类型](general.md#g7)
  - [G.8：让类型无法表示无效状态](general.md#g8)
- [F：前端](frontend.md)
  - [F.1：布局和动画优先用 CSS 与浏览器机制，不用 JS 实时标定](frontend.md#f1)
- [B：后端](backend.md)
  - [B.1：用生命周期事件驱动插件工作，而不是用轮询 Agent 状态的循环](backend.md#b1)
  - [B.2：通过注册表注册独立条目，不要把它们列在单个插件的配置中](backend.md#b2)
- [D：数据交换](data-exchange.md)
- [P：提示词](prompt.md)
  - [P.1：把工具说明写进它的 schema 描述，不要写进系统提示词段落](prompt.md#p1)

## 地位与范围

本准则整理了 DeepSeek Harness 代码中的设计习惯，供阅读和本地实验时参考，不是贡献要求或提交门禁。

一条规则若在代码实现其他功能时依然适用，就属于本准则。例如关于接口、类型、错误、资源所有权、并发、状态、组件结构和数据格式的规则。

业务领域规则不属于本准则。规定某个功能、子系统或产品决策必须如何运作的规则，放在拥有这条规则的文档里：包 README、[子系统页面](../subsystems/README.md)或 [Agent Note](../../.agents/notes/README.md)。针对某类产物已知缺陷的审查规则见[防御性模式](../defensive-patterns/README.md)。

## 引言

本准则采用接近 C++ Core Guidelines 的格式，展示原则、原因、示例和适用范围，便于结合源码理解设计取舍。

可按关注主题阅读[通用](general.md)及其他分组，并结合[防御性模式](../defensive-patterns/README.md)中的案例理解其适用情形。
