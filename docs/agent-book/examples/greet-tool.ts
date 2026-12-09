import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
export const name = 'book-greet-tool'
export const inject = ['tools', 'systemPrompt']
export function apply(ctx: Context) {
  ctx.systemPrompt.section({ name: 'book:greeting', order: 500, text: '需要问候某人时，可以使用 greet 工具。' })
  ctx.tools.register(defineTool({
    name: 'greet', description: '返回对指定姓名的中文问候。',
    parameters: { name: { type: 'string', required: true, description: '被问候者的姓名。' } },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args) { return `你好，${args.name}！` },
  }))
}
