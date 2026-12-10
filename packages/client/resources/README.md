---
description: "客户端资源通过已注册的协议提供方，将 URL 地址解析为各个 slot 组件可读取的实时值。"
kind: "package-reference"
---
# @deepseek-ai/dsh-client-resources


## 概述

当组件需要按 URL 地址读取由其他客户端包拥有的实时数据时，使用客户端资源，例如 tab 记录、链接或提及项。资源地址采用 `dsh-resource://<type>/…`；协议需要作用域时，将其编码在路径中。组件通过公开的 `useResource` hook 读取当前值和后续更新。未注册的协议以及 `sidebar://guide` 等非资源地址不会解析为资源。

## 目录

- [使用本包](#use-this-package)
  - [读取资源](#read-a-resource)
  - [提供协议](#provide-a-protocol)
  - [保持资源打开](#hold-a-resource-open)
- [实现原理](#understand-the-implementation)
  - [生命周期](#lifecycle)
  - [失败处理](#failures)
- [已知限制](#known-limitations-and-deferred-work)

-----

<a id="use-this-package"></a>
## 使用本包

挂载时无需额外配置：插件提供 `ctx.resources`，并通过 `ctx.slots.provideRoot` 注册 `resource` 根级 hook，因此任何作用域中的 slot 组件都能使用它。

<a id="read-a-resource"></a>
### 读取资源

每个 slot 组件的 props 都包含 `useResource`。`useResource<P>(address)` 以类型参数指定协议，返回 `{ status, value, failure }`：协议未注册或地址不是 `dsh-resource://` URL 时为 `none`；提供方尚未产出时为 `loading`；最新 `ok` 帧的值为 `live`；最新帧报告失败时为 `failed`，并在最后一个值旁提供失败信息。通过 hook 订阅资源会保持它处于打开状态；如果其他持有者已经打开资源，新挂载的组件会立即读取最新值。

<a id="provide-a-protocol"></a>
### 提供协议

协议所属的客户端包在 `ResourceProtocolMap` 中声明值类型，并将提供方注册为自身拥有的 effect。`open` 产出 `RemoteResult` 帧：先给出当前内容，之后每次变化产出一帧；失败使用 `ok: false` 帧，不抛出异常。收到 `signal` 中止后必须停止：

```ts ignore-check
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap { note: NoteView }
}

export const inject = ['resources']

export function apply(ctx) {
  ctx.effect(() => ctx.resources.register<'note'>({
    protocol: 'note',
    async *open(address, { signal }) {
      yield await readNote(address, signal)
      for await (const change of followNote(address, signal)) yield change
    },
  }), 'my-notes: note resource provider')
}
```

每个协议只能注册一个提供方；重复注册会抛错。地址已被持有时注册提供方会打开对应流；释放提供方会结束这些流，并使资源回到 `none`。

<a id="hold-a-resource-open"></a>
### 保持资源打开

`ctx.resources.pin(address, signal)` 无需订阅即可保持资源打开，直到 `signal` 中止。右侧 Sidebar 会在打开的 tab 记录存续期间固定其地址，因此切换 tab 卸载正文时不会关闭流，切回后仍可读取最新值。`ctx.resources.source(address)` 是 hook 背后的 observable，供 React 之外的调用方使用。

<a id="understand-the-implementation"></a>
## 实现原理

<a id="lifecycle"></a>
### 生命周期

每个地址对应一条记录，包含快照存储、持有者计数（hook 订阅者与 pin）和当前流的 `AbortController`。第一个持有者打开提供方的流，后续持有者共享该流；最后一个持有者释放时，中止流并将快照重置为空闲状态（有提供方时为 `loading`，没有时为 `none`）。记录保留到页面结束，以保证 `source()` 在 React 渲染与订阅之间以及 StrictMode 重新挂载时保持引用稳定。

<a id="failures"></a>
### 失败处理

失败通过帧传递，而不是抛出：提供方产出 `{ ok: false, error }` 后，资源状态变为 `failed`，并在最后一个值旁提供错误；下一帧 `ok` 会清除错误。流自行结束时保留最后状态。释放并中止流后到达的帧会被丢弃，迭代器会被归还。提供方流中抛出的异常属于编程错误，不会被捕获。

<a id="known-limitations-and-deferred-work"></a>
## 已知限制

- **记录保留到页面结束：** 最后一个持有者离开后，注册表仍保留该地址的记录，只清除其状态。内存随曾读取过的不同地址数量增长，而不是随读取次数增长。
- **提供方负责响应中止：** 注册表会丢弃已释放流后续产出的帧；如果提供方忽略 `signal`，它会继续工作，直到产出下一帧。
