import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const owner = '11111111-1111-4111-8111-111111111111',
  other = '22222222-2222-4222-8222-222222222222',
  reportOwner = '33333333-3333-4333-8333-333333333333'
const q = (sql, args = []) => db.query(sql, args)
const one = async (sql, args = []) => (await q(sql, args)).rows[0]
let client, legacy, legacyPayment, legacyBefore, month, today
async function asUser(id = owner) {
  await db.exec('RESET ROLE')
  await q("SELECT set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('SET ROLE authenticated')
}
async function asService() {
  await db.exec('RESET ROLE; SET ROLE service_role')
}
async function invoice({
  total = 10000,
  subtotal = total,
  discount = 0,
  tax = 0,
  issue = true,
  date = today,
  due = '2099-12-31',
  user = owner,
  clientId = client.id,
} = {}) {
  await asService()
  const doc = {
    client_id: clientId,
    issue_date: date,
    due_date: due,
    design_key: 'clean',
    notes: 'Invoice note',
    terms: '',
  }
  const lines = [
    {
      position: 0,
      product_id: null,
      tax_rate_id: null,
      description: 'Item',
      quantity: '1.000',
      unit: 'piece',
      unit_price_minor: subtotal,
      tax_name: '',
      tax_rate_bps: 0,
      tax_inclusive: false,
      discount_type: 'fixed',
      discount_input: discount,
      subtotal_minor: subtotal,
      discount_minor: discount,
      tax_minor: tax,
      total_minor: total,
    },
  ]
  const { id } = await one(
    'SELECT public.save_invoice($1,NULL,$2,$3,$4) AS id',
    [user, JSON.stringify(doc), JSON.stringify(lines), issue],
  )
  await asUser(user)
  return one('SELECT * FROM public.invoice_balances WHERE id=$1', [id])
}
async function pay(i, amount, date = today, method = 'cash', label = null) {
  return one(
    "INSERT INTO public.payments(invoice_id,amount_minor,payment_date,method,custom_method_label,reference,notes) VALUES($1,$2,$3,$4,$5,'PRIVATE-REF','PRIVATE-NOTE') RETURNING *",
    [i.id, amount, date, method, label],
  )
}
async function refund(p, amount, date = today) {
  return one(
    "INSERT INTO public.payment_refunds(payment_id,invoice_id,currency,amount_minor,refund_date,reference,notes) VALUES($1,$2,$3,$4,$5,'PRIVATE-REFUND-REF','PRIVATE-REFUND-NOTE') RETURNING *",
    [p.id, p.invoice_id, p.currency, amount, date],
  )
}
async function balance(i) {
  return one('SELECT * FROM public.invoice_balances WHERE id=$1', [i.id])
}
async function voidInvoice(i, user = owner) {
  await asService()
  try {
    await q('SELECT public.void_invoice($1,$2)', [user, i.id])
  } finally {
    await asUser(user)
  }
}
before(async () => {
  await db.exec(
    await readFile(new URL('./bootstrap.sql', import.meta.url), 'utf8'),
  )
  await db.exec(
    'CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT USAGE ON SCHEMA public,auth,storage TO service_role',
  )
  const dir = new URL('../supabase/migrations/', import.meta.url),
    files = (await readdir(dir)).sort()
  for (const f of files.filter((f) => f < '202610190001'))
    await db.exec(await readFile(new URL(f, dir), 'utf8'))
  await q('INSERT INTO auth.users(id) VALUES($1),($2),($3)', [
    owner,
    other,
    reportOwner,
  ])
  await asUser()
  client = await one(
    "INSERT INTO public.clients(name) VALUES('Saved client') RETURNING *",
  )
  await q("INSERT INTO public.settings(business_name) VALUES('Saved business')")
  const dates = await one(
    "SELECT to_char((now() AT TIME ZONE 'Asia/Dhaka')::date,'YYYY-MM-DD') AS today,to_char(date_trunc('month',now() AT TIME ZONE 'Asia/Dhaka'),'YYYY-MM-DD') AS month",
  )
  today = dates.today
  month = dates.month
  legacy = await invoice()
  legacyPayment = await pay(legacy, 3000)
  legacyBefore = JSON.stringify(
    await one('SELECT * FROM public.invoices WHERE id=$1', [legacy.id]),
  )
  await db.exec('RESET ROLE')
  for (const f of files.filter((f) => f >= '202610190001' && f < '202610190004'))
    try {
      await db.exec(await readFile(new URL(f, dir), 'utf8'))
    } catch (e) {
      throw new Error(f + ': ' + e.message)
    }
  await asUser()
})
after(() => db.close())
test('populated Phase 2 upgrade preserves invoice and payment values and snapshots', async () => {
  assert.equal(
    JSON.stringify(
      await one('SELECT * FROM public.invoices WHERE id=$1', [legacy.id]),
    ),
    legacyBefore,
  )
  const p = await one('SELECT * FROM public.payments WHERE id=$1', [
    legacyPayment.id,
  ])
  assert.equal(p.amount_minor, 3000)
  const b = await balance(legacy)
  assert.equal(b.paid_minor, 3000)
  assert.equal(b.balance_due_minor, 7000)
  assert.equal(b.computed_status, 'partial')
})
test('net paid = payments minus refunds; balance = total minus net paid; status recomputes', async () => {
  const i = await invoice()
  const a = await pay(i, 3000)
  let b = await balance(i)
  assert.equal(b.paid_minor, 3000)
  assert.equal(b.balance_due_minor, 7000)
  assert.equal(b.computed_status, 'partial')
  const p = await pay(i, 7000)
  assert.equal((await balance(i)).computed_status, 'paid')
  await refund(p, 2000)
  b = await balance(i)
  assert.equal(b.paid_minor, 8000)
  assert.equal(b.balance_due_minor, 2000)
  assert.equal(b.computed_status, 'partial')
  await refund(p, 5000)
  await refund(a, 3000)
  b = await balance(i)
  assert.equal(b.paid_minor, 0)
  assert.equal(b.balance_due_minor, 10000)
  assert.equal(b.computed_status, 'unpaid')
  await pay(i, 10000)
  assert.equal((await balance(i)).computed_status, 'paid')
})
test('overpayments rejected on insert, edit and restore, including after refund and replacement', async () => {
  const i = await invoice()
  const p = await pay(i, 6000)
  await assert.rejects(pay(i, 4001), /exceeds/)
  await assert.rejects(
    q('UPDATE public.payments SET amount_minor=10001 WHERE id=$1', [p.id]),
    /exceeds/,
  )
  const b = await pay(i, 4000)
  await q('UPDATE public.payments SET deleted_at=now() WHERE id=$1', [b.id])
  await pay(i, 4000)
  await assert.rejects(
    q('UPDATE public.payments SET deleted_at=NULL WHERE id=$1', [b.id]),
    /exceeds/,
  )
  const r = await refund(p, 1000)
  await pay(i, 1000)
  await assert.rejects(
    q('UPDATE public.payment_refunds SET deleted_at=now() WHERE id=$1', [r.id]),
    /exceeds/,
  )
  assert.equal((await balance(i)).paid_minor, 10000)
})
test('refund limits, dates, immutability, negative values and soft deletion safeguards', async () => {
  const i = await invoice()
  const p = await pay(i, 6000)
  const r = await refund(p, 2000)
  await assert.rejects(refund(p, 4001), /exceeds/)
  await assert.rejects(refund(p, 0), /check constraint/)
  await assert.rejects(refund(p, -1), /check constraint/)
  await assert.rejects(refund(p, 1, '2000-01-01'), /precede/)
  await assert.rejects(
    q('UPDATE public.payment_refunds SET amount_minor=1 WHERE id=$1', [r.id]),
    /immutable/,
  )
  await assert.rejects(
    q('UPDATE public.payments SET amount_minor=1000 WHERE id=$1', [p.id]),
    /less than its refunds/,
  )
  await assert.rejects(
    q('UPDATE public.payments SET deleted_at=now() WHERE id=$1', [p.id]),
    /retained/,
  )
  await q('UPDATE public.payment_refunds SET deleted_at=now() WHERE id=$1', [
    r.id,
  ])
  assert.equal((await balance(i)).paid_minor, 6000)
  await q('UPDATE public.payment_refunds SET deleted_at=NULL WHERE id=$1', [
    r.id,
  ])
  assert.equal((await balance(i)).paid_minor, 4000)
  await q('UPDATE public.payment_refunds SET deleted_at=now() WHERE id=$1', [
    r.id,
  ])
  await q('UPDATE public.payments SET deleted_at=now() WHERE id=$1', [p.id])
  assert.equal((await balance(i)).paid_minor, 0)
  await assert.rejects(refund(p, 1), /Active payment/)
  await assert.rejects(
    q('DELETE FROM public.payments WHERE id=$1', [p.id]),
    /permission denied/,
  )
  await assert.rejects(
    q('DELETE FROM public.payment_refunds WHERE id=$1', [r.id]),
    /permission denied/,
  )
})
test('payments require issued invoices; void is blocked until net paid is zero', async () => {
  const draft = await invoice({ issue: false })
  await assert.rejects(pay(draft, 100), /active issued/)
  const i = await invoice()
  const p = await pay(i, 10000)
  await assert.rejects(voidInvoice(i), /Net paid must be zero/)
  await refund(p, 10000)
  await voidInvoice(i)
  assert.equal((await balance(i)).computed_status, 'void')
  await assert.rejects(pay(i, 1), /active issued/)
  await assert.rejects(refund(p, 1), /active issued/)
})
test('overdue takes precedence over partial; due today is not overdue; refunds reopen paid invoices', async () => {
  const i = await invoice({ due: '2000-01-01', date: '1999-12-01' })
  const p = await pay(i, 10000)
  assert.equal((await balance(i)).computed_status, 'paid')
  await refund(p, 1)
  const b = await balance(i)
  assert.equal(b.computed_status, 'overdue')
  assert.equal(b.is_partial, true)
  assert.equal(b.balance_due_minor, 1)
  const dueToday = await invoice({ due: today })
  await pay(dueToday, 3000)
  assert.equal((await balance(dueToday)).computed_status, 'partial')
})
test('money range and custom method validation remain database enforced', async () => {
  const i = await invoice()
  await assert.rejects(pay(i, 1, today, 'custom'), /check constraint/)
  await assert.rejects(pay(i, 0), /check constraint/)
  await assert.rejects(pay(i, -1), /check constraint/)
  await assert.rejects(pay(i, '9007199254740992'), /check constraint/)
  const p = await pay(i, 1, today, 'custom', 'Cheque')
  assert.equal(p.custom_method_label, 'Cheque')
  await assert.rejects(
    q(
      "INSERT INTO public.payments(invoice_id,amount_minor,currency,method) VALUES($1,1,'USD','cash')",
      [i.id],
    ),
    /currency must match/,
  )
})
test('public history is exactly date, amount and method, including refunds, without private data', async () => {
  const i = await invoice()
  const p = await pay(i, 10000, today, 'custom', 'Cheque')
  await refund(p, 1000)
  await asService()
  const { value } = await one(
    'SELECT public.public_invoice_lookup($1) AS value',
    [i.public_token],
  )
  await asUser()
  const history = value.document.payments
  assert.equal(history.length, 2)
  for (const row of history)
    assert.deepEqual(Object.keys(row).sort(), [
      'amount_minor',
      'method',
      'payment_date',
    ])
  assert.equal(history.find((p) => p.amount_minor < 0).amount_minor, -1000)
  assert.ok(history.every((p) => p.method === 'Cheque'))
  assert.equal(value.document.paid_minor, 9000)
  assert.ok(!JSON.stringify(value.document).includes('PRIVATE-'))
  assert.equal(value.document.business.business_name, 'Saved business')
  await q("UPDATE public.settings SET business_name='New settings name'")
  await asService()
  const changed = await one(
    'SELECT public.public_invoice_lookup($1) AS value',
    [i.public_token],
  )
  await asUser()
  assert.equal(changed.value.document.business.business_name, 'Saved business')
})
test('RLS isolates refunds, balance views, events and report; anon cannot access them', async () => {
  const i = await invoice()
  const p = await pay(i, 1000)
  await refund(p, 100)
  await asUser(other)
  for (const table of [
    'payments',
    'payment_refunds',
    'payment_events',
    'payment_balances',
    'invoice_balances',
    'expenses',
  ])
    assert.equal((await q(`SELECT * FROM public.${table}`)).rows.length, 0)
  await assert.rejects(refund(p, 1), /active issued/)
  const report = (await one("SELECT public.dashboard_report('BDT') AS r")).r
  assert.equal(report.total_sales_minor, '0')
  await assert.rejects(
    q(
      'INSERT INTO public.payment_refunds(owner_id,payment_id,invoice_id,amount_minor) VALUES($1,$2,$3,1)',
      [owner, p.id, i.id],
    ),
    /Authenticated owner/,
  )
  await db.exec('RESET ROLE; SET ROLE anon')
  for (const table of [
    'payment_refunds',
    'payment_events',
    'payment_balances',
    'expenses',
  ])
    await assert.rejects(
      q(`SELECT * FROM public.${table}`),
      /permission denied/,
    )
  await assert.rejects(
    q("SELECT public.dashboard_report('BDT')"),
    /permission denied/,
  )
  await asUser()
})
test('expenses and private storage enforce ownership, soft deletion, size/type configuration', async () => {
  const path = owner + '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'
  const e = await one(
    "INSERT INTO public.expenses(description,category,amount_minor,method,receipt_path) VALUES('Delivery','Shipping',2500,'bkash',$1) RETURNING *",
    [path],
  )
  await q(
    "INSERT INTO storage.objects(bucket_id,name) VALUES('expense-receipts',$1)",
    [path],
  )
  await assert.rejects(
    q(
      "INSERT INTO public.expenses(description,category,amount_minor,method,receipt_path) VALUES('Bad','X',1,'cash',$1)",
      [other + '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf'],
    ),
    /check constraint/,
  )
  await assert.rejects(
    q(
      "INSERT INTO public.expenses(description,category,amount_minor,method) VALUES('Bad','X',0,'cash')",
    ),
    /check constraint/,
  )
  await assert.rejects(
    q(
      "INSERT INTO public.expenses(description,category,amount_minor,method) VALUES('Bad','X',1,'custom')",
    ),
    /check constraint/,
  )
  await assert.rejects(
    q('DELETE FROM public.expenses WHERE id=$1', [e.id]),
    /permission denied/,
  )
  await asUser(other)
  assert.equal(
    (await q('SELECT * FROM public.expenses WHERE id=$1', [e.id])).rows.length,
    0,
  )
  assert.equal(
    (await q('SELECT * FROM storage.objects WHERE name=$1', [path])).rows
      .length,
    0,
  )
  await assert.rejects(
    q(
      "INSERT INTO storage.objects(bucket_id,name) VALUES('expense-receipts',$1)",
      [path],
    ),
    /row-level security/,
  )
  await asUser()
  await q('UPDATE public.expenses SET deleted_at=now() WHERE id=$1', [e.id])
  assert.equal(
    (
      await q(
        'SELECT * FROM public.expenses WHERE id=$1 AND deleted_at IS NULL',
        [e.id],
      )
    ).rows.length,
    0,
  )
  assert.equal(
    (await q('DELETE FROM storage.objects WHERE name=$1 RETURNING id', [path]))
      .rows.length,
    0,
  )
  await db.exec('RESET ROLE')
  const bucket = await one(
    "SELECT * FROM storage.buckets WHERE id='expense-receipts'",
  )
  assert.equal(bucket.public, false)
  assert.equal(bucket.file_size_limit, 5242880)
  assert.deepEqual(bucket.allowed_mime_types, [
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'application/pdf',
  ])
  await asUser()
})
test('dashboard: issued sales before tax minus expenses; net collected minus expenses; Dhaka months', async () => {
  await asUser(reportOwner)
  const c = await one(
    "INSERT INTO public.clients(name) VALUES('Report client') RETURNING *",
  )
  await q(
    "INSERT INTO public.settings(business_name) VALUES('Report business')",
  )
  const i = await invoice({
    user: reportOwner,
    clientId: c.id,
    date: month,
    total: 10350,
    subtotal: 10000,
    discount: 1000,
    tax: 1350,
  })
  const p = await pay(i, 5000, month)
  await refund(p, 1000, today)
  await q(
    "INSERT INTO public.expenses(expense_date,description,category,amount_minor,method) VALUES($1,'Cost','Stock',2000,'cash')",
    [month],
  )
  const deleted = await one(
    "INSERT INTO public.expenses(description,category,amount_minor,method) VALUES('Deleted','Stock',9999,'cash') RETURNING id",
  )
  await q('UPDATE public.expenses SET deleted_at=now() WHERE id=$1', [
    deleted.id,
  ])
  await q(
    "INSERT INTO public.expenses(description,category,amount_minor,currency,method) VALUES('Other currency','Stock',9999,'USD','cash')",
  )
  await invoice({ user: reportOwner, clientId: c.id, issue: false })
  const v = await invoice({ user: reportOwner, clientId: c.id })
  await voidInvoice(v, reportOwner)
  const before = (
    await one(
      "SELECT to_char((date_trunc('month',now() AT TIME ZONE 'Asia/Dhaka')-interval '1 day')::date,'YYYY-MM-DD') AS date",
    )
  ).date
  const old = await invoice({
    user: reportOwner,
    clientId: c.id,
    date: before,
    total: 100,
    due: before,
  })
  await pay(old, 100, before)
  const next = (
    await one(
      "SELECT to_char(date_trunc('month',now() AT TIME ZONE 'Asia/Dhaka')+interval '1 month','YYYY-MM-DD') AS date",
    )
  ).date
  await invoice({ user: reportOwner, clientId: c.id, date: next, total: 200 })
  await q('UPDATE public.invoices SET archived_at=now() WHERE id=$1', [i.id])
  // Database host timezone must not alter Bangladesh reporting dates.
  await db.exec("SET TIME ZONE 'America/Los_Angeles'")
  const r = (await one("SELECT public.dashboard_report('BDT') AS r")).r
  assert.equal(r.as_of, today)
  assert.equal(r.months.length, 6)
  const m = r.months.at(-1)
  assert.equal(m.month, month.slice(0, 7))
  assert.equal(m.sales_minor, '9000')
  assert.equal(m.expenses_minor, '2000')
  assert.equal(m.profit_minor, '7000')
  assert.equal(m.collected_minor, '4000')
  assert.equal(m.cash_minor, '2000')
  assert.equal(r.total_sales_minor, '10650')
  assert.equal(r.collected_minor, '4100')
  assert.equal(r.outstanding_minor, '6550')
  assert.equal(r.paid_this_month_minor, '4000')
  await refund(p, 4000, today)
  await q(
    "INSERT INTO public.expenses(description,category,amount_minor,method) VALUES('More cost','Stock',8000,'cash')",
  )
  const loss = (
    await one("SELECT public.dashboard_report('BDT') AS r")
  ).r.months.at(-1)
  assert.equal(loss.profit_minor, '-1000')
  assert.equal(loss.cash_minor, '-10000')
  await asUser()
})
