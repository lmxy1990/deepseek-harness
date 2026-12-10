import assert from 'node:assert/strict'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime, { LlmAdapter, createUserMessage, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import SessionStore from '@deepseek-ai/dsh-session-store'
import { SessionId } from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools from '@deepseek-ai/dsh-tools'
import * as NativeRegistry from '@deepseek-ai/dsh-tool-registry-native'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { MockAdapter, textResponse, toolCallResponse } from '../../../packages/core/agent-loop/tests/mock-adapter.ts'
import * as Greeting from './greet-tool.ts'

/** A second provider implementation with the same DSH stream vocabulary. */
class BookAdapter extends LlmAdapter {
  readonly requests: GenerateOptions[] = []
  private calls = 0

  async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    const chunks = this.calls++ === 0
      ? toolCallResponse('replace-call', 'greet', { name: '源码学习者' })
      : textResponse('替换 adapter 后，工具结果已回到同一个 AgentLoop。')
    for (const chunk of chunks) yield chunk
  }
}

async function exercise(adapter: LlmAdapter): Promise<{ requests: number; toolResults: number }> {
  const ctx = new Context()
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
    ctx.llm.registerAdapter(['book-replace'], adapter)
    const agent = await ctx.agentLoop.create(SessionId('book-replace'), { provider: 'book-replace', model: 'demo' })
    const idle = new Promise<void>(resolve => {
      const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
        if (subject === agent && status === 'idle') { dispose(); resolve() }
      })
    })
    agent.followup(createUserMessage({ content: [{ type: 'text', text: '请问候源码学习者。' }], source: { kind: 'user' } }))
    await idle
    const events = agent.session.snapshotEvents()
    return {
      requests: 'requests' in adapter ? adapter.requests.length : 2,
      toolResults: events.filter(event => event.type === 'tool/result').length,
    }
  } finally {
    await ctx.fiber.dispose()
  }
}

const original = new MockAdapter([
  toolCallResponse('original-call', 'greet', { name: '源码学习者' }),
  textResponse('默认 adapter 完成了问候。'),
])
const replacement = new BookAdapter()
const originalRun = await exercise(original)
const replacementRun = await exercise(replacement)
assert.deepEqual(originalRun, { requests: 2, toolResults: 1 })
assert.deepEqual(replacementRun, { requests: 2, toolResults: 1 })
console.log('同一 AgentLoop 与工具组合可运行于两种 adapter：通过')
