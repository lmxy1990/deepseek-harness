---
description: "查找从 V0 到工作区写入器版本的每个 Session 格式的完整持久化类型声明。"
---

# Session 持久化格式


## 概述

本参考用于查阅已存储 Session 代际的 header、事件信封与载荷类型。低于工作区写入器版本的每个格式都有中文说明与完整 schema 快照。当前格式使用生成的持久化目录。[版本真源](../../session-format-status.md)负责写入器常量与发布状态。

## 目录

- [格式参考](#formats)
- [范围与证据](#scope)
- [阅读说明](#maintenance)
- [开发备注](#dev-note)

-----

<a id="formats"></a>
## 格式参考

索引汇总现有快照与当前写入器常量。每个历史参考标明其来源检查点；Session 格式编号不能标识该格式内的每次事件载荷修订。

<!-- persistence-format-index:start -->

| 格式 | 来源 | 参考文档 | 机器 schema | 根类型 / 类型 |
|---|---|---|---|---|
| 0 | `dsh-v0.1.2-rc.1` | [V0](v0.md) | [JSON](v0.schema.json) | 54 / 415 |
| 1 | PR #3349 | [V1](v1.md) | [JSON](v1.schema.json) | 54 / 415 |
| 2 | `dsh-v0.1.3-alpha.2` | [V2](v2.md) | [JSON](v2.schema.json) | 56 / 435 |
| 3 | PR #4320 | [V3](v3.md) | [JSON](v3.schema.json) | 60 / 467 |
| 4 | 当前工作树 | [当前目录](../../persistence-catalog.md) | [JSON](../../persistence-schema.json) | 68 / 681 |

<!-- persistence-format-index:end -->

<a id="scope"></a>
## 范围与证据

每个 `vN.md` 文档包含 `kind: persistence-format` 声明，将每个根类型键绑定到已记录摘要，并附有完整的 `vN.schema.json`。根类型覆盖所选检查点的逻辑 Session header、物理 JSONL header、事件信封与所有第一方事件；每个根包含所有可达的声明类型。打包的物理 body 记录由各格式使用的 codec 负责。

V0 与 V2 使用[已收录预发布归档](../releases/README.md)中最后一个对应 tag。由于收录的 tag 没有 V1 写入器，V1 使用其参考文档中标识的中间源码树。V3 捕获 PR #4320 中 V4 写入器变更前已验证的目录。历史来源保留文件路径，不包含行号。快照保留历史可选字段与不透明值，不会将当前类型替换到旧格式中。历史标识符仅在 schema JSON 与已验证的生成 schema 区间中原样保留；人工说明遵循当前术语规则。

这些参考描述选定的 schema，不表示历史应用回放结果或迁移安全性。同版本内新增事件与可选载荷变更可以产生其他有效目录。预发布归档保留逐 tag 差异；[变更记录](../README.md)保留当前兼容性确认。这些格式快照不替代任何一种历史。

<a id="maintenance"></a>
## 阅读说明

本目录只作为 Session 历史格式的学习参考。每个 `vN.md` 对应一个来源检查点，并配有完整 schema；格式编号不代表该格式内每次事件载荷的所有修订。历史快照不会自动证明回放结果、编解码行为或迁移安全性。

阅读时以文档标明的来源 tag、源码路径和 schema 为准。个人实验中新建的格式记录可按需要整理，无需补齐本目录的覆盖范围或运行仓库检查。

<a id="dev-note"></a>
## 开发备注

无。
