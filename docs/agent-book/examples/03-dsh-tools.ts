import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as NativeRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import * as Greeting from './greet-tool.ts'
const ctx = new Context()
try {
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(Tools)
  await ctx.plugin(NativeRegistry)
  const greeting = ctx.plugin(Greeting)
  await greeting
  const prompt = await ctx.systemPrompt.assemble()
  assert.ok(prompt.tools.some(tool => tool.name === 'greet'))
  assert.ok(renderPrompt(prompt).includes('需要问候某人'))
  const executed = await ctx.tools.execute({
    calls: [{ type: 'tool-call', id: ToolCallId('book-call-1'), name: 'greet', arguments: JSON.stringify({ name: '源码学习者' }) }],
    signal: new AbortController().signal,
  })
  assert.equal(executed.results[0]?.result.value, '你好，源码学习者！')
  await greeting.dispose()
  const after = await ctx.systemPrompt.assemble()
  assert.ok(!after.tools.some(tool => tool.name === 'greet'))
  assert.ok(!renderPrompt(after).includes('需要问候某人'))
  console.log('工具 schema、执行结果、提示词注入、卸载清理：通过')
} finally { await ctx.fiber.dispose() }
