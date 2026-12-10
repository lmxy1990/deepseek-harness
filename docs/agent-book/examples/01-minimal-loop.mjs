// 教学模型固定返回两步，用来观察协议，不代表真实模型推理。
import assert from 'node:assert/strict'
const messages = [{ role: 'user', content: '计算 20 + 22' }]
const tools = { add: ({ a, b }) => a + b }
function model(history) {
  if (history.at(-1).role === 'tool') return { role: 'assistant', content: `结果是 ${history.at(-1).content}` }
  return { role: 'assistant', call: { id: 'call-1', name: 'add', args: { a: 20, b: 22 } } }
}
for (let budget = 3; budget > 0; budget--) {
  const response = model(messages)
  messages.push(response)
  if (!response.call) break
  const { id, name, args } = response.call
  messages.push({ role: 'tool', callId: id, content: String(tools[name](args)) })
}
assert.equal(messages.at(-1).content, '结果是 42')
console.log(JSON.stringify(messages, null, 2))
