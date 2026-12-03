import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ownerA = '11111111-1111-4111-8111-111111111111'
const ownerB = '22222222-2222-4222-8222-222222222222'
let clientA, clientB
const query = (sql, values = []) => db.query(sql, values)
const one = async (sql, values = []) => (await query(sql, values)).rows[0]
async function asOwner(owner = ownerA) {
  await db.exec('RESET ROLE')
  await query("SELECT set_config('request.jwt.claim.sub', $1, false)", [owner])
  await db.exec('SET ROLE authenticated')
}
async function invoice(total = 10000, extra = '') {
  return one(
    `INSERT INTO public.invoices(client_id, status, subtotal_minor, total_minor ${extra ? ', ' + extra.split('=')[0] : ''}) VALUES ($1, 'issued', $2, $2 ${extra ? ', ' + extra.slice(extra.indexOf('=') + 1) : ''}) RETURNING *`,
    [clientA.id, total],
  )
}
async function pay(inv, amount, extra = {}) {
  return one(
    `INSERT INTO public.payments(invoice_id, amount_minor, method, currency) VALUES ($1, $2, $3, $4) RETURNING *`,
    [inv.id, amount, extra.method ?? 'cash', extra.currency ?? 'BDT'],
  )
}
async function balance(inv) {
  return one('SELECT * FROM public.invoice_balances WHERE id=$1', [inv.id])
}

before(async () => {
  await db.exec(
    await readFile(new URL('./bootstrap.sql', import.meta.url), 'utf8'),
  )
  const directory = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(directory))
    .filter((f) => f.startsWith('20261013') && f.endsWith('.sql'))
    .sort())
    await db.exec(await readFile(new URL(file, directory), 'utf8'))
  await query('INSERT INTO auth.users(id) VALUES ($1), ($2)', [ownerA, ownerB])
  await asOwner(ownerA)
  clientA = await one(
    "INSERT INTO public.clients(name) VALUES ('Business A client') RETURNING *",
  )
  await asOwner(ownerB)
  clientB = await one(
    "INSERT INTO public.clients(name) VALUES ('Business B client') RETURNING *",
  )
  await asOwner(ownerA)
})
after(async () => {
  await db.close()
})

test('all nine business tables have RLS and SELECT/INSERT/UPDATE owner policies', async () => {
  await db.exec('RESET ROLE')
  const tables = await query(
    "SELECT relname, relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND relkind='r'",
  )
  assert.equal(tables.rows.length, 9)
  assert.ok(tables.rows.every((r) => r.relrowsecurity))
  const policies = await query(
    "SELECT * FROM pg_policies WHERE schemaname='public'",
  )
  assert.equal(policies.rows.length, 27)
  assert.ok(policies.rows.every((p) => p.cmd !== 'DELETE'))
  await asOwner()
})
test('owners cannot read, update, forge ownership, or hard-delete another owner data', async () => {
  assert.deepEqual((await query('SELECT id FROM public.clients')).rows, [
    { id: clientA.id },
  ])
  assert.equal(
    (
      await query(
        "UPDATE public.clients SET name='Intrusion' WHERE id=$1 RETURNING id",
        [clientB.id],
      )
    ).rows.length,
    0,
  )
  await assert.rejects(
    query(
      "INSERT INTO public.clients(owner_id, name) VALUES ($1, 'Intrusion')",
      [ownerB],
    ),
    /row-level security/,
  )
  await assert.rejects(
    query('UPDATE public.clients SET owner_id=$1 WHERE id=$2', [
      ownerB,
      clientA.id,
    ]),
    /ownership cannot be changed/,
  )
  await assert.rejects(
    query('DELETE FROM public.clients WHERE id=$1', [clientA.id]),
    /permission denied/,
  )
})
test('anonymous access is denied', async () => {
  await db.exec('RESET ROLE; SET ROLE anon')
  await assert.rejects(
    query('SELECT * FROM public.settings'),
    /permission denied/,
  )
  await assert.rejects(
    query('SELECT * FROM public.invoice_balances'),
    /permission denied/,
  )
  await asOwner()
})
test('cross-owner foreign keys cannot associate another owner client', async () => {
  await assert.rejects(
    query('INSERT INTO public.invoices(client_id) VALUES ($1)', [clientB.id]),
    /foreign key constraint/,
  )
})
test('private counters cannot be read or changed by the owner client', async () => {
  await assert.rejects(
    query('SELECT * FROM private.invoice_counters'),
    /permission denied/,
  )
  await assert.rejects(
    query('SELECT public.assign_invoice_number()'),
    /permission denied/,
  )
})
test('numbers are assigned, unique, immutable, and never reuse soft-deleted numbers', async () => {
  const a = await invoice()
  const b = await invoice()
  assert.notEqual(a.invoice_number, b.invoice_number)
  assert.match(a.invoice_number, /^INV-\d{4}-\d{5}$/)
  await query('UPDATE public.invoices SET deleted_at=now() WHERE id=$1', [a.id])
  const c = await invoice()
  assert.notEqual(c.invoice_number, a.invoice_number)
  await assert.rejects(
    query("UPDATE public.invoices SET invoice_number='manual' WHERE id=$1", [
      b.id,
    ]),
    /immutable/,
  )
  await assert.rejects(
    query(
      "INSERT INTO public.invoices(client_id, invoice_number) VALUES ($1, 'manual')",
      [clientA.id],
    ),
    /database assigns/,
  )
})
test('partial, paid, overdue, and balance are computed from active payments', async () => {
  const inv = await invoice()
  assert.equal((await balance(inv)).computed_status, 'unpaid')
  assert.equal((await balance(inv)).is_overdue, false)
  const first = await pay(inv, 3000)
  assert.equal((await balance(inv)).computed_status, 'partial')
  assert.equal(Number((await balance(inv)).balance_due_minor), 7000)
  await pay(inv, 7000)
  assert.equal((await balance(inv)).computed_status, 'paid')
  assert.equal(Number((await balance(inv)).balance_due_minor), 0)
  await query('UPDATE public.payments SET deleted_at=now() WHERE id=$1', [
    first.id,
  ])
  assert.equal(Number((await balance(inv)).balance_due_minor), 3000)
  await query(
    "UPDATE public.invoices SET issue_date=(now() AT TIME ZONE 'Asia/Dhaka')::date - 10, due_date=(now() AT TIME ZONE 'Asia/Dhaka')::date - 1 WHERE id=$1",
    [inv.id],
  )
  assert.equal((await balance(inv)).computed_status, 'overdue')
  assert.equal((await balance(inv)).is_partial, true)
  assert.equal((await balance(inv)).is_overdue, true)
})
test('overpayment inserts, edits, and restoration are rejected', async () => {
  const inv = await invoice()
  const a = await pay(inv, 6000)
  await assert.rejects(pay(inv, 4001), /exceeds the invoice balance/)
  const b = await pay(inv, 4000)
  await assert.rejects(
    query('UPDATE public.payments SET amount_minor=6001 WHERE id=$1', [a.id]),
    /exceeds the invoice balance/,
  )
  await query('UPDATE public.payments SET deleted_at=now() WHERE id=$1', [b.id])
  await pay(inv, 4000)
  await assert.rejects(
    query('UPDATE public.payments SET deleted_at=NULL WHERE id=$1', [b.id]),
    /exceeds the invoice balance/,
  )
  assert.equal(Number((await balance(inv)).balance_due_minor), 0)
})
test('total reductions, voiding, and deletion cannot invalidate existing payments', async () => {
  const inv = await invoice()
  await pay(inv, 6000)
  await assert.rejects(
    query(
      'UPDATE public.invoices SET subtotal_minor=5000, total_minor=5000 WHERE id=$1',
      [inv.id],
    ),
    /less than payments/,
  )
  await assert.rejects(
    query("UPDATE public.invoices SET status='void' WHERE id=$1", [inv.id]),
    /Remove active payments/,
  )
  await assert.rejects(
    query('UPDATE public.invoices SET deleted_at=now() WHERE id=$1', [inv.id]),
    /Remove active payments/,
  )
})
test('currency, positive amounts, custom label, and issued-invoice rules are enforced', async () => {
  const inv = await invoice()
  await assert.rejects(pay(inv, 1, { currency: 'USD' }), /currency must match/)
  await assert.rejects(pay(inv, 0), /check constraint/)
  await assert.rejects(pay(inv, -1), /check constraint/)
  await assert.rejects(pay(inv, 1, { method: 'custom' }), /check constraint/)
  await query("UPDATE public.invoices SET status='draft' WHERE id=$1", [inv.id])
  await assert.rejects(pay(inv, 1), /active issued invoice/)
})
test('one Settings record per owner; new fields and invoice patterns persist', async () => {
  await query(
    "INSERT INTO public.settings(business_name, email, website, tax_id, payment_instructions, default_notes, default_terms) VALUES ('Studio', 'hello@example.com', 'https://example.com', '123', 'bKash', 'Thank you', 'Due in 30 days')",
  )
  const row = await one('SELECT * FROM public.settings')
  assert.equal(row.email, 'hello@example.com')
  assert.equal(row.payment_instructions, 'bKash')
  await assert.rejects(
    query('INSERT INTO public.settings DEFAULT VALUES'),
    /unique constraint/,
  )
  await assert.rejects(
    query("UPDATE public.settings SET invoice_number_pattern='INV-{YYYY}'"),
    /check constraint/,
  )
  await assert.rejects(
    query(
      "UPDATE public.settings SET invoice_number_pattern='{SEQ:5}-{SEQ:5}'",
    ),
    /check constraint/,
  )
  await query("UPDATE public.settings SET invoice_number_pattern='INV-{SEQ:1}'")
  for (let index = 0; index < 12; index++) await invoice()
  const inv = await invoice()
  assert.match(inv.invoice_number, /^INV-\d{2,}$/) // counter exceeded width; must never truncate
  await query(
    "UPDATE public.settings SET invoice_number_pattern='INV-{YYYY}-{SEQ:5}'",
  )
})
test('tax inclusive flag/name are independent invoice-item snapshots', async () => {
  const tax = await one(
    "INSERT INTO public.tax_rates(name, rate_bps, is_inclusive) VALUES ('VAT', 1500, true) RETURNING *",
  )
  const inv = await invoice(11500)
  const item = await one(
    "INSERT INTO public.invoice_items(invoice_id, tax_rate_id, position, description, unit_price_minor, tax_rate_bps, tax_name, tax_inclusive, subtotal_minor, tax_minor, total_minor) VALUES ($1,$2,0,'Item',11500,1500,'VAT',true,10000,1500,11500) RETURNING *",
    [inv.id, tax.id],
  )
  await query(
    "UPDATE public.tax_rates SET name='Changed VAT', is_inclusive=false WHERE id=$1",
    [tax.id],
  )
  const saved = await one('SELECT * FROM public.invoice_items WHERE id=$1', [
    item.id,
  ])
  assert.equal(saved.tax_name, 'VAT')
  assert.equal(saved.tax_inclusive, true)
})
test('balance view respects owner RLS and storage restricts owner folders', async () => {
  await query(
    "INSERT INTO storage.objects(bucket_id, name) VALUES ('business-logos', $1)",
    [ownerA + '/logo.png'],
  )
  await assert.rejects(
    query(
      "INSERT INTO storage.objects(bucket_id,name) VALUES ('business-logos',$1)",
      [ownerB + '/logo.png'],
    ),
    /row-level security/,
  )
  await asOwner(ownerB)
  assert.equal(
    (await query('SELECT * FROM public.invoice_balances')).rows.length,
    0,
  )
  assert.equal((await query('SELECT * FROM storage.objects')).rows.length, 0)
  await asOwner()
})
