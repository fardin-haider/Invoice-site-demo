import EmbeddedPostgres from 'embedded-postgres'
import { Client } from 'pg'
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'node:net'
import { randomBytes, randomUUID } from 'node:crypto'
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
  const rows = JSON.stringify([{ name: 'Concurrent import', email: 'race@example.com', phone: '', address: '', notes: '' }])
  const outcomes = await Promise.allSettled(connections.map(c => c.query('SELECT public.import_records($1,$2,$3,$4)', ['clients', rows, randomUUID(), 'race.csv'])))
  assert.equal(outcomes.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(outcomes.filter(r => r.status === 'rejected' && /Duplicate client/.test(r.reason.message)).length, 11)
  assert.equal((await admin.query("SELECT count(*)::int AS n FROM public.clients WHERE email='race@example.com'")).rows[0].n, 1)
  console.log('PASS: concurrent duplicate imports commit exactly one complete batch')
  const batch = randomUUID()
  const expense = JSON.stringify([{ expense_date: '2026-02-01', description: 'Retry race', category: 'Other', vendor_name: '', amount: '12.50', currency: 'BDT', method: 'cash', custom_method_label: '' }])
  const retries = await Promise.all(connections.map(c => c.query('SELECT public.import_records($1,$2,$3,$4) AS result', ['expenses', expense, batch, 'expense.csv'])))
  assert.ok(retries.every(r => r.rows[0].result.count === 1))
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM public.expenses WHERE import_batch_id=$1', [batch])).rows[0].n, 1)
  console.log('PASS: concurrent retries of one batch are idempotent')
  const undo = await Promise.all(connections.map(c => c.query('SELECT public.undo_import($1) AS count', [batch])))
  assert.equal(undo.reduce((sum, r) => sum + r.rows[0].count, 0), 1)
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM public.expenses WHERE import_batch_id=$1 AND deleted_at IS NOT NULL', [batch])).rows[0].n, 1)
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM private.invoice_counters')).rows[0].n, 0)
  assert.equal((await admin.query('SELECT count(*)::int AS n FROM public.invoices')).rows[0].n, 0)
  console.log('PASS: concurrent undo soft-deletes once and imports never touch invoices or counters')
} finally {
  await Promise.allSettled(connections.map((c) => c.end()))
  if (admin) await admin.end()
  await pg.stop()
  await rm(temporaryDirectory, { recursive: true, force: true })
}
