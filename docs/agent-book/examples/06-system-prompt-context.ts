import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'

const ctx = new Context()
try {
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)

  let workspace = '/workspace/alpha'
  const disposeSection = ctx.systemPrompt.section({
    name: 'book:rule',
    order: 500,
    text: '修改文件前先读取目标文件。',
  })
  const disposeContext = ctx.systemPrompt.context({
    name: 'book:workspace',
    order: 500,
    text: () => `当前工作目录：${workspace}`,
  })

  const first = await ctx.systemPrompt.assemble()
  assert.ok(renderPrompt(first).includes('修改文件前先读取目标文件。'))
  assert.ok(first.contexts.some(item => item.text.includes('/workspace/alpha')))

  workspace = '/workspace/beta'
  const refreshed = ctx.systemPrompt.refreshContext(first)
  assert.ok(refreshed.contexts.some(item => item.text.includes('/workspace/beta')))
  assert.deepEqual(refreshed.contexts.map(item => item.name), first.contexts.map(item => item.name))

  disposeContext()
  disposeSection()
  const after = await ctx.systemPrompt.assemble()
  assert.ok(!renderPrompt(after).includes('修改文件前先读取目标文件。'))
  assert.ok(!after.contexts.some(item => item.text.includes('/workspace/')))

  console.log('SystemPrompt section、动态 context、refresh 与 disposer：通过')
} finally {
  await ctx.fiber.dispose()
}
