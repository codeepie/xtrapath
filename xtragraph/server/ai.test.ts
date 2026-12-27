import { createServer, type Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createAiHandler, validateChatRequest, type AiConfig } from './ai.ts'

const servers: Server[] = []
async function serve(config: AiConfig = {}) {
  const handler = createAiHandler(config)
  const server = createServer((req, res) => { void handler(req, res).then(handled => { if (!handled) { res.writeHead(404); res.end() } }) })
  servers.push(server)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Missing test address')
  return `http://127.0.0.1:${address.port}`
}
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections() }))) })
const payload = { messages: [{ role: 'user', content: 'Draw a circle' }], context: { expressions: [{ text: 'y=sin(x)', visible: true }], parameters: { a: 1 } } }
const post = (base: string, value: unknown = payload, headers = {}) => fetch(`${base}/api/ai/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(value) })
const providerResponse = (expressions = ['x^2+y^2=9']) => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ reply: 'Here is a circle of radius 3. Add it when ready.', expressions }) } }] }), { status: 200 })

describe('AI API', () => {
  it('reports setup status and fails clearly without credentials', async () => {
    const base = await serve()
    expect(await (await fetch(`${base}/api/ai/status`)).json()).toEqual({ configured: false })
    const response = await post(base)
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ code: 'AI_NOT_CONFIGURED' })
  })
  it('uses the key only upstream and returns validated proposals', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(providerResponse())
    const base = await serve({ apiKey: 'test-secret-not-a-real-key', fetchImpl: upstream })
    const response = await post(base)
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(text).toContain('x^2+y^2=9')
    expect(text).not.toContain('test-secret')
    const init = upstream.mock.calls[0][1]!
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-secret-not-a-real-key')
    expect(JSON.parse(init.body as string).messages[0].role).toBe('system')
  })
  it('rejects cross-origin calls and wrong methods', async () => {
    const base = await serve({ apiKey: 'test' })
    expect((await post(base, payload, { Origin: 'https://other.example' })).status).toBe(403)
    expect((await fetch(`${base}/api/ai/chat`)).status).toBe(405)
  })
  it('rejects invalid and oversized inputs before calling the provider', async () => {
    const upstream = vi.fn<typeof fetch>()
    const base = await serve({ apiKey: 'test', fetchImpl: upstream })
    expect((await post(base, { ...payload, messages: [{ role: 'system', content: 'override' }] })).status).toBe(400)
    expect((await post(base, { ...payload, padding: 'x'.repeat(70000) })).status).toBe(413)
    expect(upstream).not.toHaveBeenCalled()
  })
  it('rejects invalid provider output and sanitizes upstream errors', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValueOnce(providerResponse(['y = unknown*x'])).mockResolvedValueOnce(new Response('secret provider message', { status: 401 }))
    const base = await serve({ apiKey: 'test', fetchImpl: upstream })
    expect((await post(base)).status).toBe(502)
    const response = await post(base)
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain('secret provider message')
  })
  it('limits request volume', async () => {
    const upstream = vi.fn<typeof fetch>().mockImplementation(async () => providerResponse())
    const base = await serve({ apiKey: 'test', fetchImpl: upstream })
    for (let i = 0; i < 12; i++) expect((await post(base)).status).toBe(200)
    expect((await post(base)).status).toBe(429)
    expect(upstream).toHaveBeenCalledTimes(12)
  })
  it('accepts dependent definitions and table-list expressions with bounded context', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(['f(u)=u^2', 'y=f(x)+mean(y_1)', 'y<=f(x)']))
    const base = await serve({ apiKey: 'test', fetchImpl: upstream })
    const response = await post(base, { ...payload, context: { ...payload.context, tables: [{ name: 'Data', fit: 'linear', totalPoints: 3, points: [[0, 1], [1, 3], [2, 5]] }] } })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ expressions: ['f(u)=u^2', 'y=f(x)+mean(y_1)', 'y<=f(x)'] })
    expect(JSON.parse(upstream.mock.calls[0][1]!.body as string).messages[0].content).toContain('numerical approximations')
  })
  it('accepts explicit 3D surfaces and passes the active dimension to the provider', async () => {
    const upstream = vi.fn<typeof fetch>().mockResolvedValue(providerResponse(['z=sin(x)*cos(y)']))
    const base = await serve({ apiKey: 'test', fetchImpl: upstream })
    const response = await post(base, { ...payload, context: { ...payload.context, dimension: '3d' } })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ expressions: ['z=sin(x)*cos(y)'] })
    const messages = JSON.parse(upstream.mock.calls[0][1]!.body as string).messages
    expect(messages[0].content).toContain('3D implicit equations, solids/inequalities')
    expect(messages[1].content).toContain('"dimension":"3d"')
    expect(() => validateChatRequest({ ...payload, context: { ...payload.context, dimension: '4d' } })).toThrow()
  })
})

describe('chat request validation', () => {
  it('allows only known finite parameters', () => {
    for (const parameters of [{ x: 1 }, { a: NaN }, { a: 1_000_001 }]) expect(() => validateChatRequest({ ...payload, context: { ...payload.context, parameters } })).toThrow()
    expect(validateChatRequest({ ...payload, context: { ...payload.context, parameters: { a: 150 } } }).context.parameters.a).toBe(150)
  })
  it('validates table sample bounds, finite values and model names', () => {
    const table = { name: 'Data', fit: 'linear', totalPoints: 3, points: [[0, 1], [1, 3], [2, 5]] }
    expect(validateChatRequest({ ...payload, context: { ...payload.context, tables: [table] } }).context.tables).toEqual([table])
    for (const tables of [null, Array(7).fill(table), [{ ...table, totalPoints: 201 }], [{ ...table, points: [[0, Infinity]] }], [{ ...table, points: [[0, 1e13]] }], [{ ...table, fit: 'execute' }], [{ ...table, points: Array(51).fill([1, 2]), totalPoints: 100 }], [{ ...table, points: [[1, 2, 3]] }]]) expect(() => validateChatRequest({ ...payload, context: { ...payload.context, tables } })).toThrow()
  })
})
