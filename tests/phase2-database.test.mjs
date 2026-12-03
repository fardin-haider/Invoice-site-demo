import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const owner = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
let client, legacy, deleted, legacyNumber, legacyCounter
const q = (sql, values = []) => db.query(sql, values)
const one = async (sql, values = []) => (await q(sql, values)).rows[0]
async function asUser(id = owner) {
  await db.exec('RESET ROLE')
  await q("SELECT set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('SET ROLE authenticated')
}
async function asService() {
  await db.exec('RESET ROLE; SET ROLE service_role')
}
const doc = () => ({
  client_id: client.id,
  issue_date: '2026-10-18',
  due_date: '2026-11-17',
  design_key: 'clean',
  notes: 'ধন্যবাদ',
  terms: '৩০ দিনের মধ্যে পরিশোধ',
})
const items = () => [
  {
    position: 0,
    product_id: null,
    tax_rate_id: null,
    description: 'বাংলা খাতা',
    quantity: '1.000',
    unit: 'piece',
    unit_price_minor: 10000,
    tax_name: '',
    tax_rate_bps: 0,
    tax_inclusive: false,
    discount_type: 'percent',
    discount_input: 0,
    subtotal_minor: 10000,
    discount_minor: 0,
    tax_minor: 0,
    total_minor: 10000,
  },
]
async function save(
  id = null,
  issue = false,
  document = doc(),
  lines = items(),
) {
  await asService()
  const r = await one('SELECT public.save_invoice($1,$2,$3,$4,$5) AS id', [
    owner,
    id,
    JSON.stringify(document),
    JSON.stringify(lines),
    issue,
  ])
  return r.id
}
async function row(id) {
  await db.exec('RESET ROLE')
  return one(
    'SELECT *,updated_at::text AS exact_updated_at FROM public.invoices WHERE id=$1',
    [id],
  )
}
async function lookup(token) {
  await asService()
  return (
    await one('SELECT public.public_invoice_lookup($1) AS value', [token])
  ).value
}
before(async () => {
  await db.exec(
    await readFile(new URL('./bootstrap.sql', import.meta.url), 'utf8'),
  )
  await db.exec(
    'CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT USAGE ON SCHEMA public,auth,storage TO service_role',
  )
  const dir = new URL('../supabase/migrations/', import.meta.url)
  const migrations = (await readdir(dir)).sort()
  for (const file of migrations.filter((f) => f.startsWith('20261013')))
    await db.exec(await readFile(new URL(file, dir), 'utf8')).catch((e) => {
      throw new Error(file + ': ' + e.message)
    })
  await q('INSERT INTO auth.users(id) VALUES($1),($2)', [owner, other])
  await asUser()
  client = await one(
    "INSERT INTO public.clients(name,address) VALUES('বাংলা গ্রাহক','ঢাকা, বাংলাদেশ') RETURNING *",
  )
  await q(
    "INSERT INTO public.settings(business_name,logo_path) VALUES('বাংলা ব্যবসা',$1)",
    [owner + '/logo.png'],
  )
  legacy = await one(
    "INSERT INTO public.invoices(client_id,status,subtotal_minor,total_minor) VALUES($1,'issued',10000,10000) RETURNING *",
    [client.id],
  )
  legacyNumber = legacy.invoice_number
  deleted = await one(
    'INSERT INTO public.invoices(client_id) VALUES($1) RETURNING *',
    [client.id],
  )
  await q('UPDATE public.invoices SET deleted_at=now() WHERE id=$1', [
    deleted.id,
  ])
  await db.exec('RESET ROLE')
  legacyCounter = (
    await one(
      'SELECT last_value FROM private.invoice_counters WHERE owner_id=$1',
      [owner],
    )
  ).last_value
  for (const file of migrations.filter((f) => f.startsWith('20261018')))
    await db.exec(await readFile(new URL(file, dir), 'utf8')).catch((e) => {
      throw new Error(file + ': ' + e.message)
    })
})
after(async () => db.close())
test('upgrade preserves existing invoices, totals, counters and ownership', async () => {
  const old = await row(legacy.id)
  assert.equal(old.invoice_number, legacyNumber)
  assert.equal(Number(old.total_minor), 10000)
  assert.equal(old.owner_id, owner)
  assert.match(old.public_token, /^[0-9a-f]{64}$/)
  assert.equal(
    (
      await one(
        'SELECT last_value FROM private.invoice_counters WHERE owner_id=$1',
        [owner],
      )
    ).last_value,
    legacyCounter,
  )
  assert.equal(
    (
      await one(
        'SELECT count(*) AS n FROM public.invoice_designs WHERE owner_id=$1',
        [owner],
      )
    ).n,
    3,
  )
})
test('new drafts have no number; issue uses existing lifetime counter', async () => {
  const id = await save()
  const d = await row(id)
  assert.equal(d.invoice_number, null)
  await save(id, true, { ...doc(), expected_updated_at: d.exact_updated_at })
  const i = await row(id)
  assert.equal(i.status, 'issued')
  assert.notEqual(i.invoice_number, legacyNumber)
  assert.equal(i.business_snapshot.business_name, 'বাংলা ব্যবসা')
  assert.equal(i.client_snapshot.name, 'বাংলা গ্রাহক')
})
test('authenticated and anonymous users cannot execute public or server write RPCs', async () => {
  for (const role of ['anon', 'authenticated']) {
    await db.exec(`RESET ROLE; SET ROLE ${role}`)
    await assert.rejects(
      q("SELECT public.public_invoice_lookup(repeat('a',64))"),
      /permission denied/,
    )
    await assert.rejects(
      q('SELECT public.save_invoice($1,NULL,$2,$3,false)', [
        owner,
        JSON.stringify(doc()),
        JSON.stringify(items()),
      ]),
      /permission denied/,
    )
  }
})
test('direct invoice writes cannot bypass server calculations or issuance', async () => {
  const id = await save()
  await asUser()
  await assert.rejects(
    q("UPDATE public.invoices SET status='issued' WHERE id=$1", [id]),
    /permission denied/,
  )
  await assert.rejects(
    q('INSERT INTO public.invoices(client_id) VALUES($1)', [client.id]),
    /permission denied/,
  )
  await assert.rejects(
    q('UPDATE public.invoice_items SET total_minor=1 WHERE invoice_id=$1', [
      id,
    ]),
    /permission denied/,
  )
})
test('only notes/archive are editable after issuance; items and financial fields are locked', async () => {
  const id = await save(null, true)
  await asUser()
  await q(
    "UPDATE public.invoices SET notes='Updated note',archived_at=now() WHERE id=$1",
    [id],
  )
  await db.exec('RESET ROLE')
  await assert.rejects(
    q("UPDATE public.invoices SET terms='Changed' WHERE id=$1", [id]),
    /locked/,
  )
  await assert.rejects(
    q(
      "UPDATE public.invoice_items SET description='Changed' WHERE invoice_id=$1",
      [id],
    ),
    /only change on active drafts/,
  )
  await assert.rejects(
    save(id, false, {
      ...doc(),
      expected_updated_at: (await row(id)).exact_updated_at,
    }),
    /Only your active drafts/,
  )
  await asUser(other)
  assert.equal(
    (
      await q(
        "UPDATE public.invoices SET notes='No' WHERE id=$1 RETURNING id",
        [id],
      )
    ).rows.length,
    0,
  )
})
test('save is atomic and detects stale edits', async () => {
  const id = await save()
  const original = await row(id)
  await assert.rejects(
    save(
      id,
      false,
      { ...doc(), expected_updated_at: original.exact_updated_at },
      [{ ...items()[0], product_id: '33333333-3333-4333-8333-333333333333' }],
    ),
    /Product unavailable/,
  )
  assert.equal(
    (await row(id)).updated_at.toISOString(),
    original.updated_at.toISOString(),
  )
  await save(id, false, {
    ...doc(),
    expected_updated_at: original.exact_updated_at,
    notes: 'First edit',
  })
  await assert.rejects(
    save(id, false, {
      ...doc(),
      expected_updated_at: original.exact_updated_at,
      notes: 'Stale edit',
    }),
    /another tab/,
  )
  assert.equal((await row(id)).notes, 'First edit')
})
test('cross-owner clients and taxes cannot enter an invoice', async () => {
  await asUser(other)
  const c = await one(
    "INSERT INTO public.clients(name) VALUES('Other client') RETURNING id",
  )
  await assert.rejects(
    save(null, false, { ...doc(), client_id: c.id }),
    /active client/,
  )
})
test('tax snapshots and public first-view timestamp stay stable', async () => {
  await asUser()
  const tax = await one(
    "INSERT INTO public.tax_rates(name,rate_bps,is_inclusive) VALUES('VAT',1500,true) RETURNING id",
  )
  const id = await save(null, true, doc(), [
    {
      ...items()[0],
      tax_rate_id: tax.id,
      tax_name: 'VAT',
      tax_rate_bps: 1500,
      tax_inclusive: true,
      unit_price_minor: 11500,
      tax_minor: 1500,
      total_minor: 11500,
    },
  ])
  const inv = await row(id)
  assert.equal(inv.viewed_at, null)
  const result = await lookup(inv.public_token)
  assert.equal(result.document.items[0].tax_name, 'VAT')
  const first = (await row(id)).viewed_at
  await asUser()
  await q(
    "UPDATE public.tax_rates SET name='Changed',rate_bps=2000 WHERE id=$1",
    [tax.id],
  )
  await lookup(inv.public_token)
  assert.equal((await row(id)).viewed_at.toISOString(), first.toISOString())
  assert.equal(result.document.items[0].tax_inclusive, true)
})
test('wrong token, draft and deleted invoice all return null without marking views', async () => {
  const id = await save()
  const d = await row(id)
  const gone = await row(deleted.id)
  assert.equal(await lookup('a'.repeat(64)), null)
  assert.equal(await lookup(d.public_token), null)
  assert.equal(await lookup(gone.public_token), null)
  assert.equal((await row(id)).viewed_at, null)
})
test('public response is one invoice display payload; void remains visible', async () => {
  const id = await save(null, true)
  let i = await row(id)
  await asService()
  await q('SELECT public.void_invoice($1,$2)', [owner, id])
  const result = await lookup(i.public_token)
  assert.equal(result.document.status, 'void')
  assert.equal(result.document.computed_status, 'void')
  const text = JSON.stringify(result.document)
  for (const forbidden of [
    'owner_id',
    'public_token',
    'client_id',
    'invoice_id',
    'logo_path',
  ])
    assert.ok(!text.includes(forbidden))
  assert.equal(result.document.items.length, 1)
  assert.equal(result.logo_path, owner + '/logo.png')
})
test('issued logo is retained by storage policy', async () => {
  await asUser()
  await q(
    "INSERT INTO storage.objects(bucket_id,name) VALUES('business-logos',$1)",
    [owner + '/logo.png'],
  )
  const result = await q(
    'DELETE FROM storage.objects WHERE name=$1 RETURNING id',
    [owner + '/logo.png'],
  )
  assert.equal(result.rows.length, 0)
})
test('existing payment safeguards still work with restricted invoice permissions', async () => {
  const id = await save(null, true)
  await asUser()
  await q(
    "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES($1,6000,'cash')",
    [id],
  )
  await assert.rejects(
    q(
      "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES($1,5000,'cash')",
      [id],
    ),
    /exceeds/,
  )
  await asService()
  await assert.rejects(
    q('SELECT public.void_invoice($1,$2)', [owner, id]),
    /Remove active payments/,
  )
})
