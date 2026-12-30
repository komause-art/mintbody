import { afterEach, describe, expect, it, vi } from 'vitest'
import { analyzeMealWithGemini } from '../gemini'

const ok = () =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"meals":[{"name":"ご飯","kcal":200}]}' }] } }] }))
const fail = (status: number) => new Response(JSON.stringify({ error: { message: `status ${status}` } }), { status })

function mockFetch(...replies: (() => Response)[]) {
  const fn = vi.fn(async (_url: string) => replies.shift()!())
  vi.stubGlobal('fetch', fn)
  return fn
}
const run = () => analyzeMealWithGemini({ apiKey: 'test', description: 'ご飯', retryDelayMs: 0 })

afterEach(() => vi.unstubAllGlobals())

describe('AI解析の自動やり直し', () => {
  it('混雑エラーは同じモデルで再試行する', async () => {
    const fetch = mockFetch(() => fail(503), ok)
    const result = await run()
    expect(result.ok && result.fallbackModel).toBe(undefined)
    expect(result.ok).toBe(true)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
  it('2回だめなら別のモデルに切り替える', async () => {
    const fetch = mockFetch(() => fail(503), () => fail(503), ok)
    const result = await run()
    expect(result.ok && result.fallbackModel).toBe('gemini-3.8-flash')
    expect(fetch.mock.calls[2][0]).toContain('gemini-3.8-flash')
  })
  it('全部だめなら最初のモデルのエラーを表示する', async () => {
    mockFetch(() => fail(503), () => fail(503), () => fail(404))
    const result = await run()
    expect(!result.ok && result.error).toContain('status 503')
  })
  it('APIキーの誤りなどは再試行しない', async () => {
    const fetch = mockFetch(() => fail(400))
    expect((await run()).ok).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
