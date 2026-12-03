import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import {
  listExpenses,
  saveExpense,
  deleteExpense,
  uploadReceipt,
  receiptUrl,
  expenseValues,
  RECEIPT_TYPES,
} from '@/features/expenses/api'
import {
  Field,
  Select,
  PageHeader,
  ErrorMessage,
  Loading,
  Empty,
} from '@/components/Records'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { methods, methodLabel, sumMinor } from '@/lib/finance'
import { formatMoney, decimalString } from '@/lib/money'
import { todayDhaka } from '@/lib/dates'
import type { Expense } from '@/types/entities'
export function ExpensesPage() {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [error, setError] = useState<unknown>()
  const [busy, setBusy] = useState(false)
  const [success, setSuccess] = useState('')
  const [editing, setEditing] = useState(false)
  const [record, setRecord] = useState<Expense | null>(null)
  const [date, setDate] = useState(todayDhaka)
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('')
  const [vendor, setVendor] = useState('')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('cash')
  const [customLabel, setCustomLabel] = useState('')
  const [receiptPath, setReceiptPath] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [filterCategory, setFilterCategory] = useState('')
  const [filterMethod, setFilterMethod] = useState('')
  const [search, setSearch] = useState('')
  const q = useQuery({
    queryKey: ['expenses', owner],
    queryFn: () => listExpenses(owner),
  })
  async function action(fn: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError(undefined)
    setSuccess('')
    try {
      await fn()
      await qc.invalidateQueries()
      setSuccess(message)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  function edit(expense: Expense | null) {
    setRecord(expense)
    setEditing(true)
    setError(undefined)
    setSuccess('')
    setDate(expense?.expense_date || todayDhaka())
    setDescription(expense?.description || '')
    setCategory(expense?.category || '')
    setVendor(expense?.vendor_name || '')
    setAmount(expense ? decimalString(expense.amount_minor) : '')
    setMethod(expense?.method || 'cash')
    setCustomLabel(expense?.custom_method_label || '')
    setReceiptPath(expense?.receipt_path || null)
    setFile(null)
  }
  if (q.isPending) return <Loading />
  if (q.error) return <ErrorMessage error={q.error} />
  const rows = (q.data || []).filter(
    (e) =>
      (!from || e.expense_date >= from) &&
      (!to || e.expense_date <= to) &&
      (!filterCategory || e.category === filterCategory) &&
      (!filterMethod || e.method === filterMethod) &&
      `${e.description} ${e.vendor_name}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  )
  let totals: { currency: string; amount: number }[] = []
  let totalError: unknown
  try {
    totals = [...new Set(rows.map((e) => e.currency))].map((currency) => ({
      currency,
      amount: sumMinor(
        rows.filter((e) => e.currency === currency).map((e) => e.amount_minor),
      ),
    }))
  } catch (e) {
    totalError = e
  }
  return (
    <>
      <PageHeader
        title="Expenses"
        description="Track costs and keep private receipts."
      >
        <Button disabled={busy} onClick={() => edit(null)}>
          Add expense
        </Button>
      </PageHeader>
      <ErrorMessage error={error || totalError} />
      {success && (
        <p role="status" className="mb-4 text-primary">
          {success}
        </p>
      )}
      {editing && (
        <form
          className="mb-6 grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            void action(async () => {
              const values = {
                date,
                description,
                category,
                vendor,
                amount,
                method,
                customLabel,
                receiptPath,
              }
              expenseValues(values)
              let path = receiptPath
              if (file) {
                path = await uploadReceipt(owner, file)
                setReceiptPath(path)
                setFile(null)
              }
              await saveExpense(owner, record?.id || null, {
                ...values,
                receiptPath: path,
              })
              setEditing(false)
            }, 'Expense saved.')
          }}
        >
          <h2 className="text-lg font-semibold sm:col-span-2">
            {record ? 'Edit expense' : 'New expense'}
          </h2>
          <Field label="Date">
            <Input
              required
              type="date"
              value={date}
              disabled={busy}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label={`Amount (${record?.currency || 'BDT'})`}>
            <Input
              required
              inputMode="decimal"
              value={amount}
              disabled={busy}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
          <Field label="Description">
            <Input
              required
              maxLength={1000}
              value={description}
              disabled={busy}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field label="Category">
            <Input
              required
              maxLength={100}
              list="expense-categories"
              value={category}
              disabled={busy}
              onChange={(e) => setCategory(e.target.value)}
            />
          </Field>
          <datalist id="expense-categories">
            {[
              ...new Set([
                'Stock',
                'Delivery',
                'Rent',
                'Utilities',
                'Supplies',
                ...(q.data || []).map((e) => e.category),
              ]),
            ].map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <Field label="Vendor name">
            <Input
              maxLength={200}
              value={vendor}
              disabled={busy}
              onChange={(e) => setVendor(e.target.value)}
            />
          </Field>
          <Field label="Payment method">
            <Select
              value={method}
              disabled={busy}
              onChange={(e) => setMethod(e.target.value)}
            >
              {methods.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          {method === 'custom' && (
            <Field label="Custom method label">
              <Input
                required
                maxLength={100}
                value={customLabel}
                disabled={busy}
                onChange={(e) => setCustomLabel(e.target.value)}
              />
            </Field>
          )}
          <Field
            label="Receipt (optional)"
            hint="PNG, JPEG, WebP, GIF or PDF. Maximum 5 MB. Private storage."
          >
            <Input
              key={record?.id || 'new'}
              type="file"
              accept={RECEIPT_TYPES.join(',')}
              disabled={busy}
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </Field>
          {receiptPath && (
            <div className="text-sm">
              Receipt attached.{' '}
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setReceiptPath(null)
                  setFile(null)
                }}
              >
                Detach receipt
              </Button>
            </div>
          )}
          <div className="flex gap-3 sm:col-span-2">
            <Button disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="From date">
          <Input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="To date">
          <Input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Field label="Category filter">
          <Select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {[...new Set((q.data || []).map((e) => e.category))]
              .sort()
              .map((c) => (
                <option key={c}>{c}</option>
              ))}
          </Select>
        </Field>
        <Field label="Method filter">
          <Select
            value={filterMethod}
            onChange={(e) => setFilterMethod(e.target.value)}
          >
            <option value="">All methods</option>
            {methods.map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Description or vendor">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
      </div>
      {from && to && from > to && (
        <p role="alert">From date must not be after To date.</p>
      )}
      {totals.map((t) => (
        <p key={t.currency} className="mb-5 rounded-xl bg-muted/50 p-4">
          Filtered expenses ({t.currency}):{' '}
          <strong>{formatMoney(t.amount, t.currency)}</strong>
        </p>
      ))}
      {!rows.length ? (
        <Empty text="No expenses match these filters." />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>
                {[
                  'Date / description',
                  'Category / vendor',
                  'Method',
                  'Amount',
                  'Actions',
                ].map((h) => (
                  <th key={h} className="p-4">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="border-t">
                  <td className="p-4">
                    {e.expense_date}
                    <p>{e.description}</p>
                  </td>
                  <td className="p-4">
                    {e.category}
                    <p className="text-muted-foreground">{e.vendor_name}</p>
                  </td>
                  <td className="p-4">
                    {methodLabel(e.method, e.custom_method_label)}
                  </td>
                  <td className="p-4 whitespace-nowrap">
                    {formatMoney(e.amount_minor, e.currency)}
                  </td>
                  <td className="p-4">
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => edit(e)}
                      >
                        Edit
                      </Button>
                      {e.receipt_path && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            const tab = window.open('about:blank', '_blank')
                            void action(async () => {
                              if (!tab)
                                throw new Error(
                                  'Allow pop-ups to view receipts.',
                                )
                              tab.opener = null
                              try {
                                tab.location.href = await receiptUrl(
                                  e.receipt_path!,
                                )
                              } catch (error) {
                                tab.close()
                                throw error
                              }
                            }, 'Receipt opened. Link expires in five minutes.')
                          }}
                        >
                          View receipt
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          if (
                            confirm(
                              'Soft delete this expense? Its receipt will be retained.',
                            )
                          )
                            void action(
                              () => deleteExpense(owner, e.id),
                              'Expense soft deleted.',
                            )
                        }}
                      >
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
