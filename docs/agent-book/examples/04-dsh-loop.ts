import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { createUserMessage } from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as NativeRegistry from '@deepseek-ai/dsh-tool-registry-native'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
// 复用当前源码树的脚本适配器：它不请求外部模型，也不依赖测试运行器。
import { MockAdapter, toolCallResponse, textResponse } from '../../../packages/core/agent-loop/tests/mock-adapter.ts'
import * as Greeting from './greet-tool.ts'

const ctx = new Context()
const adapter = new MockAdapter([
  toolCallResponse('book-greet', 'greet', { name: '源码学习者' }),
  textResponse('问候已完成。'),
])
try {
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(LlmRuntime)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(Tools)
  await ctx.plugin(NativeRegistry)
  await ctx.plugin(AgentRegistry)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(Greeting)
  ctx.llm.registerAdapter(['mock'], adapter)
  const agent = await ctx.agentLoop.create(SessionId('book-loop'), { provider: 'mock', model: 'mock' })
  const idle = new Promise<void>(resolve => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') { dispose(); resolve() }
    })
  })
  agent.followup(createUserMessage({ content: [{ type: 'text', text: '请问候源码学习者。' }], source: { kind: 'user' } }))
  await idle
  assert.equal(adapter.requests.length, 2)
  const events = agent.session.snapshotEvents()
  assert.equal(events.filter(event => event.type === 'turn/start').length, 1)
  assert.equal(events.filter(event => event.type === 'step/start').length, 2)
  assert.equal(events.filter(event => event.type === 'assistant/message').length, 2)
  assert.equal(events.filter(event => event.type === 'tool/result').length, 1)
  assert.ok(JSON.stringify(adapter.requests[1]?.messages).includes('你好，源码学习者！'))
  console.log('真实 DSH Loop：一个 turn、两个 step、工具结果回传、正常停止：通过')
  console.log(events.map(event => event.type).join(' → '))
} finally { await ctx.fiber.dispose() }
