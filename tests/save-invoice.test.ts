import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  rpc: vi.fn(),
  rates: vi.fn(),
}))
vi.mock('../netlify/functions/lib/server', async () => {
  const actual = await vi.importActual<
    typeof import('../netlify/functions/lib/server')
  >('../netlify/functions/lib/server')
  return {
    ...actual,
    serverSupabase: () => ({
      auth: { getUser: mocks.getUser },
      rpc: mocks.rpc,
      from: () => ({ select: () => ({ eq: () => ({ is: () => ({ in: () => ({ limit: mocks.rates }) }) }) }) }),
    }),
  }
})
import { handler } from '../netlify/functions/save-invoice'
const owner = '11111111-1111-4111-8111-111111111111',
  client = '22222222-2222-4222-8222-222222222222',
  tax = '33333333-3333-4333-8333-333333333333'
const request = () => ({
  id: null,
  expected_updated_at: null,
  expected_tax_versions: { [tax]: '2026-10-18T00:00:00Z' },
  issue: true,
  owner_id: 'forged',
  total_minor: 1,
  values: {
    client_id: client,
    issue_date: '2026-10-18',
    due_date: '2026-11-17',
    design_key: 'clean',
    notes: '',
    terms: '',
    items: [
      {
        product_id: null,
        tax_rate_id: tax,
        description: 'বাংলা খাতা',
        quantity: '1',
        unit: 'piece',
        unit_price: '100.00',
        discount_type: 'percent',
        discount_value: '10',
        tax_rate_bps: 0,
        tax_inclusive: true,
        total_minor: 1,
      },
    ],
  },
})
const call = (body: unknown, authorization = 'Bearer user-token') =>
  (handler as Function)(
    {
      httpMethod: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
    {},
  )
beforeEach(() => {
  vi.resetAllMocks()
  mocks.getUser.mockResolvedValue({
    data: { user: { id: owner } },
    error: null,
  })
  mocks.rates.mockResolvedValue({
    data: [
      {
        id: tax,
        name: 'VAT',
        rate_bps: 1500,
        is_inclusive: false,
        updated_at: '2026-10-18T00:00:00Z',
      },
    ],
    error: null,
  })
  mocks.rpc.mockResolvedValue({ data: client, error: null })
})
it('rejects absent or invalid login before database access', async () => {
  expect((await call(request(), '')).statusCode).toBe(401)
  expect(mocks.rpc).not.toHaveBeenCalled()
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: {} })
  expect((await call(request())).statusCode).toBe(401)
  expect(mocks.rates).not.toHaveBeenCalled()
})
it('derives owner from verified auth and recalculates tax/totals on the server', async () => {
  expect((await call(request())).statusCode).toBe(200)
  const args = mocks.rpc.mock.calls[0][1]
  expect(mocks.getUser).toHaveBeenCalledWith('user-token')
  expect(args.p_owner).toBe(owner)
  expect(args.p_items[0]).toMatchObject({
    tax_rate_bps: 1500,
    tax_inclusive: false,
    total_minor: 10350,
    tax_minor: 1350,
  })
  expect(args.p_document).not.toHaveProperty('total_minor')
  expect(args.p_document).not.toHaveProperty('owner_id')
})
it('rejects invalid discounts and dates before saving', async () => {
  const r = request()
  r.values.items[0].discount_value = '101'
  expect((await call(r)).statusCode).toBe(400)
  expect(mocks.rpc).not.toHaveBeenCalled()
  r.values.items[0].discount_value = '0'
  r.values.issue_date = '2026-02-30'
  expect((await call(r)).statusCode).toBe(400)
})
it('scopes void actions to the verified owner', async () => {
  await call({ action: 'void', id: client, owner_id: 'forged' })
  expect(mocks.rpc).toHaveBeenCalledWith('void_invoice', {
    p_owner: owner,
    p_id: client,
  })
})

it('rejects tax changes since preview instead of silently changing amounts', async () => {
  const r = request()
  r.expected_tax_versions[tax] = 'old'
  expect((await call(r)).statusCode).toBe(400)
  expect(mocks.rpc).not.toHaveBeenCalled()
})

it('restricts methods, media type, base64, and UTF-8 byte size before auth/network work', async () => {
  const event = { httpMethod:'POST', headers:{authorization:'Bearer user-token','content-type':'application/json'},body:JSON.stringify(request()) }
  const invoke = (overrides: object) => (handler as Function)({...event,...overrides},{})
  expect((await invoke({httpMethod:'GET'})).headers.Allow).toBe('POST')
  expect((await invoke({headers:{authorization:'Bearer user-token','content-type':'text/plain'}})).statusCode).toBe(415)
  expect((await invoke({isBase64Encoded:true})).statusCode).toBe(415)
  expect((await invoke({body:'ক'.repeat(85000)})).statusCode).toBe(413)
  expect((await invoke({body:'x'.repeat(250001)})).statusCode).toBe(413)
  expect(mocks.getUser).not.toHaveBeenCalled()
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect((await invoke({body:'{invalid'})).statusCode).toBe(400)
})
it('never returns arbitrary database/exception messages even when they mention money', async () => {
  const secret = 'tax rate internal secret database relation owner_id'
  mocks.rpc.mockResolvedValue({data:null,error:{message:secret}})
  const result = await call(request())
  expect(result.statusCode).toBe(400)
  expect(result.body).not.toContain(secret)
  mocks.rates.mockRejectedValue(new Error(secret))
  const thrown = await call(request())
  expect(thrown.statusCode).toBe(503)
  expect(thrown.body).not.toContain(secret)
})
it('keeps audited actionable concurrency errors safe and bounded', async () => {
  mocks.rpc.mockResolvedValue({data:null,error:{message:'Invoice changed in another tab; reload before saving'}})
  expect((await call(request())).body).toContain('reload before saving')
  mocks.rpc.mockResolvedValue({data:'private unexpected result',error:null})
  const result = await call(request())
  expect(result.statusCode).toBe(503)
  expect(result.body).not.toContain('private')
})
