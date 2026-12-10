import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools, { defineTool } from '@deepseek-ai/dsh-tools'
import * as NativeRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { ToolCallId } from '@deepseek-ai/dsh-llm'

const ctx = new Context()
try {
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(Tools)
  await ctx.plugin(NativeRegistry)

  let executions = 0
  ctx.tools.register(defineTool({
    name: 'dangerous_demo',
    description: '仅用于演示工具策略 waterfall。',
    parameters: { value: { type: 'string', required: true } },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) {
      executions += 1
      return `executed:${args.value}`
    },
  }))

  const observed: string[] = []
  ctx.on('tools/pre-execute', async (exec, next) => {
    observed.push(`policy-a:${exec.name}`)
    return next()
  })
  ctx.on('tools/pre-execute', async (exec, _next) => {
    observed.push(`policy-b:${exec.name}`)
    return { kind: 'deny', reason: 'book policy denied this demo call' }
  })

  const result = await ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: ToolCallId('book-waterfall-1'),
      name: 'dangerous_demo',
      arguments: JSON.stringify({ value: 'hello' }),
    }],
    signal: new AbortController().signal,
  })

  assert.deepEqual(observed, ['policy-a:dangerous_demo', 'policy-b:dangerous_demo'])
  assert.equal(executions, 0)
  assert.equal(result.results[0]?.result.isError, true)
  console.log('tools/pre-execute waterfall：next() 委托、deny 短路、工具未执行：通过')
} finally {
  await ctx.fiber.dispose()
}
