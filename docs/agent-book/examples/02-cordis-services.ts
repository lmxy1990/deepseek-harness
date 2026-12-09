import assert from 'node:assert/strict'
import { Context, Service } from '@deepseek-ai/cordis'
interface Calculator { add(a: number, b: number): number }
declare module '@deepseek-ai/cordis' { interface Context { bookCalculator: Calculator } }
class FirstCalculator extends Service {
  constructor(ctx: Context) { super(ctx, 'bookCalculator') }
  add(a: number, b: number) { return a + b }
}
class SecondCalculator extends Service {
  constructor(ctx: Context) { super(ctx, 'bookCalculator') }
  add(a: number, b: number) { return Number(BigInt(a) + BigInt(b)) }
}
const ctx = new Context()
const observations: number[] = []
try {
  const first = ctx.plugin(FirstCalculator)
  await first
  await ctx.plugin({
    name: 'book-consumer', inject: ['bookCalculator'],
    apply(scope: Context) { observations.push(scope.bookCalculator.add(20, 22)) },
  })
  assert.deepEqual(observations, [42])
  await first.dispose()
  assert.equal(ctx.get('bookCalculator'), undefined)
  await ctx.plugin(SecondCalculator)
  assert.deepEqual(observations, [42, 42])
  const isolated = ctx.isolate('bookCalculator')
  await isolated.plugin(FirstCalculator)
  assert.equal(isolated.bookCalculator.add(1, 2), 3)
  assert.notEqual(isolated.bookCalculator, ctx.bookCalculator)
  console.log('服务替换、消费者重新激活、隔离作用域：通过')
} finally { await ctx.fiber.dispose() }
