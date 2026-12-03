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
  for (const file of (await readdir(join(root, 'supabase/migrations')))
    .filter((f) => f.startsWith('20261013'))
    .sort()) {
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
  const insertInvoice = async (c) =>
    (
      await c.query(
        "INSERT INTO public.invoices(client_id,status,subtotal_minor,total_minor) VALUES ($1,'issued',10000,10000) RETURNING *",
        [client.id],
      )
    ).rows[0]
  const invoices = await Promise.all(connections.map(insertInvoice))
  assert.equal(new Set(invoices.map((i) => i.invoice_number)).size, 12)
  console.log(
    'PASS: 12 simultaneous invoice inserts received 12 unique numbers',
  )
  const inv = invoices[0]
  const payments = await Promise.allSettled(
    connections.map((c) =>
      c.query(
        "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES ($1,6000,'cash')",
        [inv.id],
      ),
    ),
  )
  assert.equal(payments.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(
    payments.filter(
      (r) =>
        r.status === 'rejected' &&
        /exceeds the invoice balance/.test(r.reason.message),
    ).length,
    11,
  )
  const balance = (
    await connections[0].query(
      'SELECT balance_due_minor,computed_status FROM public.invoice_balances WHERE id=$1',
      [inv.id],
    )
  ).rows[0]
  assert.equal(Number(balance.balance_due_minor), 4000)
  assert.equal(balance.computed_status, 'partial')
  console.log(
    'PASS: 12 competing payments accepted one and rejected 11 overpayments; balance 4000',
  )
  const paid = (
    await connections[0].query(
      'SELECT id FROM public.payments WHERE invoice_id=$1',
      [inv.id],
    )
  ).rows[0]
  const other = invoices[1]
  await connections[0].query('BEGIN')
  await connections[0].query(
    'UPDATE public.invoices SET subtotal_minor=5000,total_minor=5000 WHERE id=$1',
    [other.id],
  )
  const concurrentPay = connections[1].query(
    "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES ($1,6000,'bank')",
    [other.id],
  )
  await connections[0].query('COMMIT')
  await assert.rejects(concurrentPay, /exceeds the invoice balance/)
  console.log(
    'PASS: a payment waiting on a concurrent total reduction checks the new balance',
  )
  await connections[0].query('BEGIN ISOLATION LEVEL REPEATABLE READ')
  await connections[0].query('SELECT * FROM public.invoices WHERE id=$1', [
    inv.id,
  ])
  await connections[1].query(
    'UPDATE public.payments SET amount_minor=7000 WHERE id=$1',
    [paid.id],
  )
  await assert.rejects(
    connections[0].query(
      "INSERT INTO public.payments(invoice_id,amount_minor,method) VALUES ($1,4000,'cash')",
      [inv.id],
    ),
    /could not serialize/,
  )
  await connections[0].query('ROLLBACK')
  console.log(
    'PASS: stale repeatable-read transaction fails serialization instead of overpaying',
  )
} finally {
  await Promise.allSettled(connections.map((c) => c.end()))
  if (admin) await admin.end()
  await pg.stop()
  await rm(temporaryDirectory, { recursive: true, force: true })
}
