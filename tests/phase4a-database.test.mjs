import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const owner = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222'
const q = (sql, params = []) => db.query(sql, params)
const one = async (sql, params = []) => (await q(sql, params)).rows[0]
async function asUser(id = owner) { await db.exec('RESET ROLE'); await q("SELECT set_config('request.jwt.claim.sub',$1,false)", [id]); await db.exec('SET ROLE authenticated') }
async function importRows(kind, rows, batch = randomUUID()) { return (await one('SELECT public.import_records($1,$2,$3,$4) AS result', [kind, JSON.stringify(rows), batch, 'fixture.csv'])).result }
const client = (name, email = '') => ({ name, email, phone: '', address: '', notes: '' })
const product = (name, price = '1250.50', extra = {}) => ({ name, sku: '', description: '', unit: 'piece', price, currency: 'BDT', tax_rate: '', ...extra })
const expense = (extra = {}) => ({ expense_date: '2026-02-01', description: 'Delivery', category: 'আমার বিভাগ', vendor_name: 'Vendor', amount: '12.50', currency: 'BDT', method: 'custom', custom_method_label: 'Cheque', ...extra })
let legacyClient, legacyProduct, legacyExpense, invoiceBefore, counterBefore
async function makeInvoice(clientId, productId = null) {
  await db.exec('RESET ROLE; SET ROLE service_role')
  const result = await one('SELECT public.save_invoice($1,NULL,$2,$3,true) AS id', [owner,
    JSON.stringify({ client_id: clientId, issue_date: '2026-10-19', due_date: '2099-12-31', design_key: 'clean', notes: '', terms: '' }),
    JSON.stringify([{ position: 0, product_id: productId, tax_rate_id: null, description: 'Item', quantity: '1.000', unit: 'piece', unit_price_minor: 10000, tax_name: '', tax_rate_bps: 0, tax_inclusive: false, discount_type: 'fixed', discount_input: 0, subtotal_minor: 10000, discount_minor: 0, tax_minor: 0, total_minor: 10000 }])])
  await asUser()
  return result.id
}
before(async () => {
  await db.exec(await readFile(new URL('./bootstrap.sql', import.meta.url), 'utf8'))
  await db.exec('CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT USAGE ON SCHEMA public,auth,storage TO service_role')
  const dir = new URL('../supabase/migrations/', import.meta.url)
  const files = (await readdir(dir)).sort()
  for (const name of files.filter(f => f < '202610190004')) await db.exec(await readFile(new URL(name, dir), 'utf8'))
  await q('INSERT INTO auth.users(id) VALUES($1),($2)', [owner, other])
  await asUser()
  await q("INSERT INTO public.settings(business_name) VALUES('Saved business')")
  legacyClient = await one("INSERT INTO public.clients(name,email) VALUES('Existing','existing@example.com') RETURNING *")
  legacyProduct = await one("INSERT INTO public.products(name,sku,unit_price_minor) VALUES('Existing product','OLD-1',12345) RETURNING *")
  legacyExpense = await one("INSERT INTO public.expenses(description,category,amount_minor,method) VALUES('Existing expense','Other',100,'cash') RETURNING *")
  const invoiceId = await makeInvoice(legacyClient.id)
  invoiceBefore = await one('SELECT * FROM public.invoices WHERE id=$1', [invoiceId])
  await db.exec('RESET ROLE')
  counterBefore = await one('SELECT * FROM private.invoice_counters WHERE owner_id=$1', [owner])
  await db.exec(await readFile(new URL('202610190004_phase4a_import.sql', dir), 'utf8'))
  await asUser()
})
after(() => db.close())
test('additive migration preserves Phase 3 data, invoices, counters and RLS', async () => {
  for (const [table, prior] of [['clients', legacyClient], ['products', legacyProduct], ['expenses', legacyExpense]]) {
    const { import_batch_id, ...after } = await one(`SELECT * FROM public.${table} WHERE id=$1`, [prior.id])
    assert.equal(import_batch_id, null); assert.deepEqual(after, prior)
  }
  assert.deepEqual(await one('SELECT * FROM public.invoices WHERE id=$1', [invoiceBefore.id]), invoiceBefore)
  await db.exec('RESET ROLE')
  assert.deepEqual(await one('SELECT * FROM private.invoice_counters WHERE owner_id=$1', [owner]), counterBefore)
  const secured = (await q("SELECT relname,relrowsecurity FROM pg_class WHERE relname IN ('clients','products','expenses','activity_log')")).rows
  assert.ok(secured.every(t => t.relrowsecurity))
  await asUser()
})
test('imports exact money, matches only existing own tax names, and logs batches', async () => {
  await q("INSERT INTO public.tax_rates(name,rate_bps) VALUES('VAT 15%',1500)")
  const result = await importRows('products', [product('বাংলা', '1250.50', { tax_rate: 'vat 15%' })])
  const row = await one('SELECT * FROM public.products WHERE import_batch_id=$1', [result.batch_id])
  assert.equal(row.unit_price_minor, 125050); assert.equal(row.owner_id, owner); assert.ok(row.tax_rate_id)
  const log = await one('SELECT * FROM public.activity_log WHERE id=$1', [result.batch_id])
  assert.equal(log.action, 'data_import'); assert.equal(log.metadata.count, 1); assert.deepEqual(log.metadata.row_ids, [row.id])
  await assert.rejects(importRows('products', [product('Unknown tax product', '10', { tax_rate: 'No such tax' })]), /Row 2.*tax rate/)
  const saved = await importRows('expenses', [expense()])
  const e = await one('SELECT * FROM public.expenses WHERE import_batch_id=$1', [saved.batch_id])
  assert.equal(e.amount_minor, 1250); assert.equal(new Date(e.expense_date).toISOString().slice(0, 10), '2026-02-01'); assert.equal(e.method, 'custom'); assert.equal(e.custom_method_label, 'Cheque'); assert.equal(e.category, 'আমার বিভাগ')
})
test('one invalid row rolls back every row and the activity log', async () => {
  const batch = randomUUID()
  await assert.rejects(importRows('products', [product('Would be valid'), product('Invalid decimal', '1.005')], batch), /Row 3.*Money/)
  assert.equal((await one('SELECT count(*)::int AS n FROM public.products WHERE import_batch_id=$1', [batch])).n, 0)
  assert.equal((await one('SELECT count(*)::int AS n FROM public.activity_log WHERE id=$1', [batch])).n, 0)
  await assert.rejects(importRows('expenses', [expense({ expense_date: '2026-02-30' })]), /Row 2/)
  await assert.rejects(importRows('expenses', [expense({ amount: '0' })]), /Row 2/)
  await assert.rejects(importRows('products', [product('Out of range', '90071992547409.92')]), /Row 2/)
})
test('duplicate checks normalize phone/email and SKU/name, including within a batch', async () => {
  await importRows('clients', [{ ...client('Phone'), phone: '+880 1700-123456' }])
  await assert.rejects(importRows('clients', [{ ...client('Duplicate phone'), phone: '০১৭০০১২৩৪৫৬' }]), /Duplicate client/)
  await assert.rejects(importRows('clients', [client('Duplicate email', 'EXISTING@example.com')]), /Duplicate client/)
  await assert.rejects(importRows('clients', [client('First', 'within@example.com'), client('Second', 'WITHIN@example.com')]), /Row 3.*Duplicate client/)
  assert.equal((await one("SELECT count(*)::int AS n FROM public.clients WHERE email='within@example.com'")).n, 0)
  await assert.rejects(importRows('products', [product(' existing   PRODUCT ')]), /Duplicate product/)
  await assert.rejects(importRows('products', [product('Different product', '10', { sku: 'old-1' })]), /Duplicate product/)
  const retired = await importRows('clients', [client('Retired', 'retired@example.com')])
  await q('SELECT public.undo_import($1)', [retired.batch_id])
  await importRows('clients', [client('Replacement', 'retired@example.com')])
})
test('retrying the same request is idempotent without duplicate rows', async () => {
  const batch = randomUUID(), rows = [expense({ description: 'Retry expense' })]
  assert.deepEqual(await importRows('expenses', rows, batch), await importRows('expenses', rows, batch))
  assert.equal((await one('SELECT count(*)::int AS n FROM public.expenses WHERE import_batch_id=$1', [batch])).n, 1)
  await assert.rejects(importRows('expenses', [expense({ description: 'Changed request' })], batch), /Batch already used/)
})
test('undo soft-deletes only that batch, keeps other rows and logs the action', async () => {
  const a = await importRows('expenses', [expense(), expense()]), b = await importRows('expenses', [expense()])
  assert.equal((await one('SELECT public.undo_import($1) AS n', [a.batch_id])).n, 2)
  assert.equal((await one('SELECT public.undo_import($1) AS n', [a.batch_id])).n, 0)
  assert.equal((await one('SELECT count(*)::int AS n FROM public.expenses WHERE import_batch_id=$1 AND deleted_at IS NOT NULL', [a.batch_id])).n, 2)
  assert.equal((await one('SELECT count(*)::int AS n FROM public.expenses WHERE import_batch_id=$1 AND deleted_at IS NULL', [b.batch_id])).n, 1)
  assert.equal((await one("SELECT count(*)::int AS n FROM public.activity_log WHERE action='data_import_undo' AND entity_id=$1", [a.batch_id])).n, 1)
  assert.equal((await one('SELECT deleted_at FROM public.expenses WHERE id=$1', [legacyExpense.id])).deleted_at, null)
})
test('undo refuses edited or referenced records and batch tags cannot change', async () => {
  const batch = await importRows('clients', [client('Will edit'), client('Unchanged')])
  await q("UPDATE public.clients SET name='Edited' WHERE import_batch_id=$1 AND name='Will edit'", [batch.batch_id])
  await assert.rejects(q('SELECT public.undo_import($1)', [batch.batch_id]), /edited or used/)
  assert.equal((await one('SELECT count(*)::int AS n FROM public.clients WHERE import_batch_id=$1 AND deleted_at IS NULL', [batch.batch_id])).n, 2)
  await assert.rejects(q('UPDATE public.clients SET import_batch_id=NULL WHERE import_batch_id=$1', [batch.batch_id]), /cannot be changed/)
  const linked = await importRows('clients', [client('Invoice client')])
  const row = await one('SELECT id FROM public.clients WHERE import_batch_id=$1', [linked.batch_id])
  await makeInvoice(row.id)
  await assert.rejects(q('SELECT public.undo_import($1)', [linked.batch_id]), /edited or used/)
})
test('RLS and invoker RPCs isolate owners; anonymous import/undo is denied', async () => {
  const batch = await importRows('expenses', [expense()])
  await asUser(other)
  assert.equal((await one('SELECT count(*)::int AS n FROM public.expenses WHERE import_batch_id=$1', [batch.batch_id])).n, 0)
  await assert.rejects(q('SELECT public.undo_import($1)', [batch.batch_id]), /not found/)
  const own = await importRows('clients', [{ ...client('Other owner'), owner_id: owner }])
  assert.equal((await one('SELECT owner_id FROM public.clients WHERE import_batch_id=$1', [own.batch_id])).owner_id, other)
  await assert.rejects(importRows('products', [product('Cross-owner tax', '10', { tax_rate: 'VAT 15%' })]), /tax rate/)
  await db.exec('RESET ROLE; SET ROLE anon')
  await assert.rejects(importRows('clients', [client('Anonymous')]), /permission denied/)
  await assert.rejects(q('SELECT public.undo_import($1)', [batch.batch_id]), /permission denied/)
  await db.exec('RESET ROLE')
  assert.equal((await one("SELECT count(*)::int AS n FROM pg_proc WHERE proname IN ('import_records','undo_import') AND prosecdef")).n, 0)
  await asUser()
})
test('row and payload validation reject empty or oversized imports', async () => {
  await assert.rejects(importRows('clients', []), /2,000/)
  await assert.rejects(importRows('clients', Array.from({ length: 2001 }, () => client('A'))), /2,000/)
  await assert.rejects(importRows('invoices', [client('Not allowed')]), /Invalid import kind/)
})
