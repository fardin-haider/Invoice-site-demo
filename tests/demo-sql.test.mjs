import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const ownerId = '11111111-1111-4111-8111-111111111111'
const otherId = '22222222-2222-4222-8222-222222222222'
const query = (sql, values = []) => db.query(sql, values)
const one = async (sql, values = []) => (await query(sql, values)).rows[0]

before(async () => {
  await db.exec(
    await readFile(new URL('./bootstrap.sql', import.meta.url), 'utf8'),
  )
  await db.exec('CREATE ROLE service_role NOLOGIN')
  const directory = new URL('../supabase/migrations/', import.meta.url)
  for (const file of (await readdir(directory))
    .filter((name) => name.endsWith('.sql'))
    .sort())
    await db.exec(await readFile(new URL(file, directory), 'utf8'))
  await db.exec(
    'ALTER TABLE auth.users ADD COLUMN raw_app_meta_data jsonb NOT NULL DEFAULT \'{}\'::jsonb',
  )
  await query(
    'INSERT INTO auth.users(id, raw_app_meta_data) VALUES ($1, $2), ($3, $4)',
    [ownerId, { demo_data_owner: true }, otherId, {}],
  )
})

after(async () => {
  await db.close()
})

test('seed and reset SQL create repeatable six-month owner-scoped sample ledgers', async () => {
  const seedSql = await readFile(
    new URL('../supabase/seed.sql', import.meta.url),
    'utf8',
  )
  const resetSql = await readFile(
    new URL('../supabase/reset.sql', import.meta.url),
    'utf8',
  )
  await db.exec(seedSql)

  const initial = await one(
    `SELECT
      (SELECT count(*) FROM public.clients WHERE owner_id=$1) AS clients,
      (SELECT count(*) FROM public.products WHERE owner_id=$1) AS products,
      (SELECT count(*) FROM public.invoices WHERE owner_id=$1) AS invoices,
      (SELECT count(*) FROM public.payments WHERE owner_id=$1) AS payments,
      (SELECT count(*) FROM public.payment_refunds WHERE owner_id=$1) AS refunds,
      (SELECT count(*) FROM public.expenses WHERE owner_id=$1) AS expenses,
      (SELECT count(*) FROM public.clients WHERE owner_id=$2) AS other_clients`,
    [ownerId, otherId],
  )
  assert.deepEqual(initial, {
    clients: 3,
    products: 3,
    invoices: 6,
    payments: 5,
    refunds: 1,
    expenses: 6,
    other_clients: 0,
  })

  const statuses = await query(
    'SELECT computed_status, count(*)::integer AS count FROM public.invoice_balances WHERE owner_id=$1 GROUP BY computed_status ORDER BY computed_status',
    [ownerId],
  )
  assert.deepEqual(
    Object.fromEntries(statuses.rows.map((row) => [row.computed_status, row.count])),
    { overdue: 1, paid: 2, partial: 2, unpaid: 1 },
  )
  const refund = await one(
    `SELECT r.amount_minor, p.amount_minor AS paid_minor
    FROM public.payment_refunds r
    JOIN public.payments p ON p.id = r.payment_id
    WHERE r.owner_id = $1`,
    [ownerId],
  )
  assert.equal(refund.amount_minor, refund.paid_minor)

  const ages = await one(
    `SELECT
      min(issue_date) >= ((now() AT TIME ZONE 'Asia/Dhaka')::date - interval '6 months')::date AS invoices_within_six_months,
      min(expense_date) >= ((now() AT TIME ZONE 'Asia/Dhaka')::date - interval '6 months')::date AS expenses_within_six_months
      FROM public.invoices i CROSS JOIN public.expenses e
      WHERE i.owner_id=$1 AND e.owner_id=$1`,
    [ownerId],
  )
  assert.equal(ages.invoices_within_six_months, true)
  assert.equal(ages.expenses_within_six_months, true)

  await db.exec(resetSql)
  const repeated = await one(
    `SELECT
      (SELECT count(*) FROM public.clients WHERE owner_id=$1) AS clients,
      (SELECT count(*) FROM public.products WHERE owner_id=$1) AS products,
      (SELECT count(*) FROM public.invoices WHERE owner_id=$1) AS invoices,
      (SELECT count(*) FROM public.payments WHERE owner_id=$1) AS payments,
      (SELECT count(*) FROM public.payment_refunds WHERE owner_id=$1) AS refunds,
      (SELECT count(*) FROM public.expenses WHERE owner_id=$1) AS expenses,
      (SELECT count(*) FROM public.clients WHERE owner_id=$2) AS other_clients`,
    [ownerId, otherId],
  )
  assert.deepEqual(repeated, initial)
})
