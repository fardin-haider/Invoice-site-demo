import EmbeddedPostgres from 'embedded-postgres'
import { Client } from 'pg'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
import assert from 'node:assert/strict'
// Optional native PostgreSQL check: see README. Never connects to Supabase.
const root = fileURLToPath(new URL('../', import.meta.url))
const temporaryDirectory = await mkdtemp(join(tmpdir(), 'invoice-demo-pg-'))
const probe = createServer()
await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
const port = probe.address().port
await new Promise((resolve) => probe.close(resolve))
const password = randomBytes(24).toString('hex')
const pg = new EmbeddedPostgres({
  databaseDir: join(temporaryDirectory, 'data'),
  user: 'postgres',
  password,
  port,
  persistent: false,
  postgresFlags: ['-h', '127.0.0.1', '-k', temporaryDirectory],
  onLog: () => {},
  onError: () => {},
})
let admin
const connections = []
try {
  await pg.initialise()
  await pg.start()
  const config = {
    host: '127.0.0.1',
    port,
    user: 'postgres',
    password,
    database: 'postgres',
  }
  admin = new Client(config)
  await admin.connect()
  await admin.query(await readFile(join(root, 'tests/bootstrap.sql'), 'utf8'))
  await admin.query(
    'CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT USAGE ON SCHEMA public,auth,storage TO service_role',
  )
  for (const file of (
    await readdir(join(root, 'supabase/migrations'))
  ).sort()) {
    await admin.query(
      await readFile(join(root, 'supabase/migrations', file), 'utf8'),
    )
    console.log('Applied', file)
  }
  const owner = '11111111-1111-4111-8111-111111111111'
  await admin.query('INSERT INTO auth.users(id) VALUES ($1)', [owner])
  for (let i = 0; i < 12; i++) {
    const c = new Client(config)
    await c.connect()
    await c.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ])
    await c.query('SET ROLE authenticated')
    connections.push(c)
  }
  const client = (
    await connections[0].query(
      "INSERT INTO public.clients(name) VALUES ('Concurrent test') RETURNING id",
    )
  ).rows[0]
  await connections[0].query(
    "INSERT INTO public.settings(business_name) VALUES ('Concurrency business')",
  )
  const document = {
    client_id: client.id,
    issue_date: '2026-10-18',
    due_date: '2026-11-17',
    design_key: 'clean',
    notes: '',
    terms: '',
  }
  const lines = [
    {
      position: 0,
      product_id: null,
      tax_rate_id: null,
      description: 'Test item',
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
  for (const c of connections) await c.query('SET ROLE service_role')
  const save = async (c, id = null, issue = true, doc = document) =>
    (
      await c.query('SELECT public.save_invoice($1,$2,$3,$4,$5) AS id', [
        owner,
        id,
        JSON.stringify(doc),
        JSON.stringify(lines),
        issue,
      ])
    ).rows[0].id
  const ids = await Promise.all(connections.map((c) => save(c)))
  const invoices = (
    await admin.query('SELECT * FROM public.invoices ORDER BY invoice_number')
  ).rows
  assert.equal(new Set(invoices.map((i) => i.invoice_number)).size, 12)
  console.log('PASS: 12 concurrent issuances received unique numbers')
  const draft = await save(connections[0], null, false)
  const expected = (
    await admin.query(
      'SELECT updated_at::text AS stamp FROM public.invoices WHERE id=$1',
      [draft],
    )
  ).rows[0].stamp
  const issuance = await Promise.allSettled(
    connections.map((c) =>
      save(c, draft, true, { ...document, expected_updated_at: expected }),
    ),
  )
  assert.equal(issuance.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(issuance.filter((r) => r.status === 'rejected').length, 11)
  console.log(
    'PASS: competing Issue actions on one draft committed exactly once',
  )
  const invoice = invoices[0]
  for (const c of connections) await c.query('SET ROLE authenticated')
  const payments = await Promise.allSettled(
    connections.map((c) =>
      c.query(
        "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES ($1,6000,'cash')",
        [invoice.id],
      ),
    ),
  )
  assert.equal(payments.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(
    payments.filter(
      (r) => r.status === 'rejected' && /exceeds/.test(r.reason.message),
    ).length,
    11,
  )
  console.log('PASS: existing no-overpayment protection survives Phase 2')

  const original = (
    await admin.query('SELECT * FROM public.payments WHERE invoice_id=$1', [
      invoice.id,
    ])
  ).rows[0]
  const refund = (c, amount) =>
    c.query(
      'INSERT INTO public.payment_refunds(payment_id,invoice_id,amount_minor) VALUES($1,$2,$3) RETURNING id',
      [original.id, invoice.id, amount],
    )
  const refunds = await Promise.allSettled(
    connections.map((c) => refund(c, 4000)),
  )
  assert.equal(refunds.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(
    refunds.filter(
      (r) => r.status === 'rejected' && /exceeds/.test(r.reason.message),
    ).length,
    11,
  )
  const refundId = refunds.find((r) => r.status === 'fulfilled').value.rows[0]
    .id
  console.log('PASS: competing refunds cannot exceed the original payment')
  // Net paid is 2000. Only one 6000 replacement can fit.
  const replacements = await Promise.allSettled(
    connections.map((c) =>
      c.query(
        "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES($1,6000,'bank')",
        [invoice.id],
      ),
    ),
  )
  assert.equal(replacements.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(
    replacements.filter(
      (r) => r.status === 'rejected' && /exceeds/.test(r.reason.message),
    ).length,
    11,
  )
  await assert.rejects(
    connections[0].query(
      'UPDATE public.payment_refunds SET deleted_at=now() WHERE id=$1',
      [refundId],
    ),
    /exceeds/,
  )
  console.log(
    'PASS: post-refund replacement payments and refund deletion preserve the balance',
  )
  // A stale repeatable-read transaction must abort rather than validate an old balance.
  await connections[0].query('BEGIN ISOLATION LEVEL REPEATABLE READ')
  await connections[0].query(
    'SELECT * FROM public.invoice_balances WHERE id=$1',
    [invoice.id],
  )
  await connections[1].query(
    "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES($1,2000,'cash')",
    [invoice.id],
  )
  await assert.rejects(
    connections[0].query(
      "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES($1,2000,'cash')",
      [invoice.id],
    ),
    /serialize/,
  )
  await connections[0].query('ROLLBACK')
  const b = (
    await connections[1].query(
      'SELECT * FROM public.invoice_balances WHERE id=$1',
      [invoice.id],
    )
  ).rows[0]
  assert.equal(Number(b.paid_minor), 10000)
  assert.equal(Number(b.balance_due_minor), 0)
  console.log(
    'PASS: repeatable-read stale payment snapshots fail with serialization error',
  )
  // Voiding vs a fresh payment: exactly one succeeds, leaving a valid invoice.
  const raceInvoice = invoices[1]
  const races = await Promise.allSettled([
    connections[2].query(
      "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES($1,1,'cash')",
      [raceInvoice.id],
    ),
    (async () => {
      await connections[3].query('SET ROLE service_role')
      return connections[3].query('SELECT public.void_invoice($1,$2)', [
        owner,
        raceInvoice.id,
      ])
    })(),
  ])
  assert.equal(races.filter((r) => r.status === 'fulfilled').length, 1)
  const raceBalance = (
    await admin.query('SELECT * FROM public.invoice_balances WHERE id=$1', [
      raceInvoice.id,
    ])
  ).rows[0]
  assert.ok(
    raceBalance.status === 'void'
      ? Number(raceBalance.paid_minor) === 0
      : Number(raceBalance.paid_minor) === 1,
  )
  console.log('PASS: payment vs void race cannot leave money on a void invoice')
  for (const c of connections) await c.query('SET ROLE service_role')
  await Promise.all(
    connections.map((c) =>
      c.query('SELECT public.public_invoice_lookup($1)', [
        invoice.public_token,
      ]),
    ),
  )
  const first = (
    await admin.query(
      'SELECT viewed_at::text AS stamp FROM public.invoices WHERE id=$1',
      [invoice.id],
    )
  ).rows[0].stamp
  await connections[0].query('SELECT public.public_invoice_lookup($1)', [
    invoice.public_token,
  ])
  assert.equal(
    (
      await admin.query(
        'SELECT viewed_at::text AS stamp FROM public.invoices WHERE id=$1',
        [invoice.id],
      )
    ).rows[0].stamp,
    first,
  )
  console.log('PASS: concurrent public views preserve the first-view timestamp')
} finally {
  await Promise.allSettled(connections.map((c) => c.end()))
  if (admin) await admin.end()
  await pg.stop()
  await rm(temporaryDirectory, { recursive: true, force: true })
}
