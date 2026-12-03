import { lazy, Suspense, useMemo, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listClients } from '@/features/clients/api'
import { listProducts } from '@/features/products/api'
import { listTaxes } from '@/features/taxes/api'
import { loadSettings, logoUrl } from '@/features/settings/api'
import { loadInvoice, saveInvoice } from './api'
import { invoiceSchema, emptyLine, type InvoiceValues } from './schema'
import { InvoiceItemsEditor } from './InvoiceItemsEditor'
import {
  calculateLine,
  sumLines,
  formatMoney,
  decimalString,
} from '@/lib/money'
import { todayDhaka, addDays } from '@/lib/dates'
import type { Client, Product, TaxRate, InvoiceDisplay } from '@/types/entities'
import type { SettingsRow } from '@/types/database'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  PageHeader,
  Field,
  Select,
  Loading,
  ErrorMessage,
  Empty,
} from '@/components/Records'
const Preview = lazy(() => import('./pdf/InvoicePreview'))
type EditorData = {
  clients: Client[]
  products: Product[]
  taxes: TaxRate[]
  settings: SettingsRow | null
  source: Awaited<ReturnType<typeof loadInvoice>> | null
  logo: string | null
}
export function InvoiceForm() {
  const owner = useAuth().session!.user.id
  const { id } = useParams()
  const [params] = useSearchParams()
  const clone = params.get('clone')
  const q = useQuery({
    queryKey: ['invoice-editor', owner, id, clone],
    refetchOnWindowFocus: false,
    queryFn: async (): Promise<EditorData> => {
      const [clients, products, taxes, settings, source] = await Promise.all([
        listClients(owner),
        listProducts(owner),
        listTaxes(owner),
        loadSettings(owner),
        id || clone ? loadInvoice(owner, (id || clone)!) : null,
      ])
      return {
        clients,
        products,
        taxes,
        settings,
        source,
        logo: settings?.logo_path ? await logoUrl(settings.logo_path) : null,
      }
    },
  })
  if (q.isPending) return <Loading />
  if (q.error) return <ErrorMessage error={q.error} />
  if (!q.data?.settings)
    return (
      <Empty text="Save your business details in Settings before creating invoices." />
    )
  if (q.data.source && q.data.source.invoice.currency !== 'BDT')
    return (
      <Empty text="This editor supports BDT invoices. Existing invoices in other currencies can be viewed and downloaded, but cannot be edited or cloned here." />
    )
  if (id && q.data.source?.invoice.status !== 'draft')
    return (
      <>
        <Empty text="Issued invoices are locked. Open the invoice to edit notes or void it." />
        <Link to={`/invoices/${id}`}>Open invoice</Link>
      </>
    )
  return (
    <Editor key={id || clone || 'new'} owner={owner} id={id} data={q.data} />
  )
}
function Editor({
  owner,
  id,
  data,
}: {
  owner: string
  id?: string
  data: EditorData
}) {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  const [showPreview, setShowPreview] = useState(false)
  const settings = data.settings!
  const src = data.source
  const date = id ? src!.invoice.issue_date : todayDhaka()
  const form = useForm<InvoiceValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      client_id: src?.invoice.client_id ?? '',
      issue_date: date,
      due_date: id
        ? (src!.invoice.due_date ??
          addDays(date, settings.default_payment_terms_days))
        : addDays(date, settings.default_payment_terms_days),
      design_key: src?.invoice.design_key ?? 'clean',
      notes: src?.invoice.notes ?? settings.default_notes,
      terms: src?.invoice.terms ?? settings.default_terms,
      items: src?.items.length
        ? src.items.map((l) => ({
            product_id: l.product_id,
            tax_rate_id: l.tax_rate_id,
            description: l.description,
            unit: l.unit,
            quantity: String(l.quantity),
            unit_price: decimalString(l.unit_price_minor),
            discount_type: l.discount_type,
            discount_value: decimalString(l.discount_input),
          }))
        : [{ ...emptyLine }],
    },
  })
  const values = useWatch({ control: form.control }) as InvoiceValues
  const calculated = useMemo(() => {
    try {
      const lines = values.items.map((l) => {
        const tax = data.taxes.find((t) => t.id === l.tax_rate_id)
        return {
          ...calculateLine({
            ...l,
            tax_rate_bps: tax?.rate_bps ?? 0,
            tax_inclusive: tax?.is_inclusive ?? false,
          }),
          description: l.description,
          unit: l.unit,
          tax_name: tax?.name ?? '',
          tax_rate_bps: tax?.rate_bps ?? 0,
          tax_inclusive: tax?.is_inclusive ?? false,
        }
      })
      return { lines, totals: sumLines(lines), error: null }
    } catch (e) {
      return { lines: [], totals: null, error: e }
    }
  }, [values.items, data.taxes])
  const preview = useMemo<InvoiceDisplay>(
    () => ({
      invoice_number: id ? src!.invoice.invoice_number : null,
      status: 'draft',
      computed_status: 'draft',
      issue_date: values.issue_date,
      due_date: values.due_date,
      currency: 'BDT',
      ...(calculated.totals ?? {
        subtotal_minor: 0,
        discount_minor: 0,
        tax_minor: 0,
        total_minor: 0,
      }),
      paid_minor: 0,
      balance_due_minor: calculated.totals?.total_minor ?? 0,
      notes: values.notes,
      terms: values.terms,
      design_key: values.design_key,
      business: settings,
      client: data.clients.find((c) => c.id === values.client_id) ?? {
        name: 'Choose a client',
        email: '',
        phone: '',
        address: '',
      },
      items: calculated.lines,
      payments: [],
      logo_url: data.logo,
    }),
    [values, calculated, id, src, settings, data.clients, data.logo],
  )
  async function submit(v: InvoiceValues, issue: boolean) {
    setError(undefined)
    setBusy(true)
    try {
      const saved = await saveInvoice(
        id ?? null,
        id ? src!.invoice.updated_at : null,
        v,
        issue,
        Object.fromEntries(data.taxes.map((t) => [t.id, t.updated_at])),
      )
      await qc.invalidateQueries({ queryKey: ['invoices', owner] })
      await qc.invalidateQueries({ queryKey: ['invoice', owner, saved] })
      await qc.invalidateQueries({ queryKey: ['invoice-editor', owner] })
      nav(`/invoices/${saved}`)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <PageHeader
        title={id ? 'Edit draft' : src ? 'Clone invoice' : 'New invoice'}
        description="Build your invoice. Check the details. Issue when ready."
      />
      <ErrorMessage error={error} />
      <form onSubmit={form.handleSubmit((v) => submit(v, false))} noValidate>
        <fieldset disabled={busy} className="space-y-6">
          <section className="grid gap-5 rounded-xl border border-border bg-card p-6 sm:grid-cols-2">
            <Field
              label="Client"
              error={form.formState.errors.client_id?.message}
            >
              <Select {...form.register('client_id')}>
                <option value="">Choose a client</option>
                {data.clients
                  .filter((c) => !c.deleted_at && !c.archived_at)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="PDF design">
              <Select {...form.register('design_key')}>
                <option value="clean">Clean</option>
                <option value="classic">Classic</option>
                <option value="modern">Modern</option>
              </Select>
            </Field>
            <Field
              label="Issue date"
              error={form.formState.errors.issue_date?.message}
            >
              <Input
                type="date"
                {...form.register('issue_date', {
                  onChange: (e) => {
                    if (
                      !form.formState.dirtyFields.due_date &&
                      /^\d{4}-\d{2}-\d{2}$/.test(e.target.value)
                    )
                      form.setValue(
                        'due_date',
                        addDays(
                          e.target.value,
                          settings.default_payment_terms_days,
                        ),
                      )
                  },
                })}
              />
            </Field>
            <Field
              label="Due date"
              error={form.formState.errors.due_date?.message}
            >
              <Input type="date" {...form.register('due_date')} />
            </Field>
          </section>
          <InvoiceItemsEditor
            form={form}
            products={data.products}
            taxes={data.taxes}
          />
          <ErrorMessage error={calculated.error} />
          <section className="grid gap-5 rounded-xl border border-border bg-card p-6 sm:grid-cols-2">
            <Field label="Notes" error={form.formState.errors.notes?.message}>
              <Textarea {...form.register('notes')} />
            </Field>
            <Field label="Terms" error={form.formState.errors.terms?.message}>
              <Textarea {...form.register('terms')} />
            </Field>
          </section>
          {calculated.totals && (
            <div className="ml-auto max-w-sm rounded-xl border border-border bg-card p-6">
              {(
                [
                  ['Subtotal', calculated.totals.subtotal_minor],
                  ['Discount (net)', calculated.totals.discount_minor],
                  ['Tax', calculated.totals.tax_minor],
                  ['Total', calculated.totals.total_minor],
                ] as const
              ).map(([name, value]) => (
                <div
                  key={name}
                  className="flex justify-between gap-4 py-2 text-sm"
                >
                  <span>{name}</span>
                  <strong>{formatMoney(value)}</strong>
                </div>
              ))}
              <p className="mt-3 text-xs text-muted-foreground">
                Tax is rounded per line. Prices and totals are in BDT.
              </p>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy || !!calculated.error}>
              {busy ? 'Saving…' : 'Save draft'}
            </Button>
            <Button
              type="button"
              disabled={busy || !!calculated.error}
              onClick={form.handleSubmit((v) => {
                if (
                  confirm(
                    'Issue this invoice? Its number will be assigned and only notes can be edited afterward.',
                  )
                )
                  void submit(v, true)
              })}
            >
              Issue invoice
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setShowPreview(!showPreview)}
            >
              {showPreview ? 'Hide preview' : 'Live PDF preview'}
            </Button>
          </div>
        </fieldset>
      </form>
      {showPreview && !calculated.error && (
        <div className="mt-7">
          <Suspense fallback={<Loading />}>
            <Preview invoice={preview} />
          </Suspense>
        </div>
      )}
    </>
  )
}
