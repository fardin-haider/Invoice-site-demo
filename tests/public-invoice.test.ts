import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), createSignedUrl: vi.fn() }))
vi.mock('../netlify/functions/lib/server', async () => {
  const actual = await vi.importActual<
    typeof import('../netlify/functions/lib/server')
  >('../netlify/functions/lib/server')
  return {
    ...actual,
    serverSupabase: () => ({
      rpc: mocks.rpc,
      storage: { from: () => ({ createSignedUrl: mocks.createSignedUrl }) },
    }),
  }
})
import { handler } from '../netlify/functions/public-invoice'
const call = (token: string, method = 'GET') =>
  (handler as Function)(
    { httpMethod: method, queryStringParameters: { token } },
    {},
  )
beforeEach(() => {
  vi.resetAllMocks()
})
it('invalid, wrong, draft and deleted tokens have identical no-store responses', async () => {
  mocks.rpc.mockResolvedValue({ data: null, error: null })
  const invalid = await call('invalid')
  for (const token of ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64)])
    expect(await call(token)).toEqual(invalid)
  expect(invalid.statusCode).toBe(404)
  expect(invalid.headers['Cache-Control']).toContain('no-store')
  expect(invalid.headers['Netlify-CDN-Cache-Control']).toBe('no-store')
})
it('returns only display data and a five-minute signed logo URL', async () => {
  mocks.rpc.mockResolvedValue({
    data: {
      document: {
        invoice_number: 'INV-1',
        status: 'void',
        business: { business_name: 'বাংলা ব্যবসা' },
        client: { name: 'বাংলা গ্রাহক' },
        items: [],
        payments: [],
        owner_id: 'forbidden',
        public_token: 'forbidden',
      },
      logo_path: 'private/logo.png',
    },
    error: null,
  })
  mocks.createSignedUrl.mockResolvedValue({
    data: { signedUrl: 'https://example.com/signed-logo' },
    error: null,
  })
  const result = await call('a'.repeat(64))
  expect(result.statusCode).toBe(200)
  expect(mocks.createSignedUrl).toHaveBeenCalledWith('private/logo.png', 300)
  const body = JSON.parse(result.body)
  expect(body.logo_url).toBe('https://example.com/signed-logo')
  expect(body.status).toBe('void')
  expect(body).not.toHaveProperty('owner_id')
  expect(body).not.toHaveProperty('logo_path')
  expect(body).not.toHaveProperty('public_token')
})
it('rejects non-GET and fails closed on database errors', async () => {
  expect((await call('a'.repeat(64), 'POST')).statusCode).toBe(405)
  mocks.rpc.mockResolvedValue({ data: null, error: { message: 'internal' } })
  const result = await call('a'.repeat(64))
  expect(result.statusCode).toBe(503)
  expect(result.body).not.toContain('internal')
})

it('strips notes, references and internal IDs from every public payment/refund', async () => {
  mocks.rpc.mockResolvedValue({
    data: {
      document: {
        invoice_number: 'INV-1',
        business: {},
        client: {},
        items: [],
        payments: [
          {
            payment_date: '2026-10-19',
            amount_minor: 1000,
            method: 'custom',
            custom_method_label: 'Cheque',
            id: 'private',
            owner_id: 'private',
            reference: 'private-ref',
            notes: 'private-note',
          },
          {
            payment_date: '2026-10-20',
            amount_minor: -100,
            method: 'bank',
            payment_id: 'private',
            notes: 'private-refund',
          },
        ],
      },
    },
    error: null,
  })
  const result = await call('a'.repeat(64))
  expect(JSON.parse(result.body).payments).toEqual([
    { payment_date: '2026-10-19', amount_minor: 1000, method: 'Cheque' },
    { payment_date: '2026-10-20', amount_minor: -100, method: 'bank' },
  ])
  expect(result.body).not.toContain('private')
})

it('strips internal fields from nested business, client and items too', async () => {
  mocks.rpc.mockResolvedValue({data:{document:{
    business:{business_name:'Shop',owner_id:'private-owner',logo_path:'private-path',notes:'private-note'},
    client:{name:'Client',id:'private-client',notes:'private-note'},
    items:[{description:'Book',owner_id:'private-owner',product_id:'private-product',notes:'private-note'}],
    payments:[],
  }},error:null})
  const response = await call('a'.repeat(64))
  expect(response.statusCode).toBe(200)
  expect(response.body).not.toContain('private')
  expect(JSON.parse(response.body).items).toEqual([{description:'Book'}])
})
it('rejects duplicate tokens and GET bodies without database work', async () => {
  const event = {httpMethod:'GET',queryStringParameters:{token:'a'.repeat(64)}}
  const duplicates = await (handler as Function)({...event,multiValueQueryStringParameters:{token:['a'.repeat(64),'b'.repeat(64)]}}, {})
  expect(duplicates).toEqual(await call('invalid'))
  expect((await (handler as Function)({...event,body:'unexpected'},{})).statusCode).toBe(400)
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('fails closed without partial output when the display response exceeds 1 MiB', async () => {
  mocks.rpc.mockResolvedValue({data:{document:{business:{},client:{},items:[],payments:[],notes:'ক'.repeat(400000)}},error:null})
  const response = await call('a'.repeat(64))
  expect(response.statusCode).toBe(503)
  expect(Buffer.byteLength(response.body)).toBeLessThan(200)
  expect(response.headers['Cache-Control']).toContain('no-store')
})
