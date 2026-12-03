import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listTaxes, saveTax } from './api'
import { TaxRateForm } from './TaxRateForm'
import type { TaxValues } from './schema'
import type { TaxRate } from '@/types/entities'
import { Button } from '@/components/ui/button'
import { PageHeader, ErrorMessage, Empty, Loading } from '@/components/Records'
import { decimalString } from '@/lib/money'
export function TaxRatesPage() {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [edit, setEdit] = useState<TaxRate | null | undefined>()
  const q = useQuery({
    queryKey: ['taxes', owner],
    queryFn: () => listTaxes(owner),
  })
  const m = useMutation({
    mutationFn: (v: TaxValues) => saveTax(owner, edit?.id, v),
    onSuccess: () => {
      setEdit(undefined)
      void qc.invalidateQueries({ queryKey: ['taxes', owner] })
    },
  })
  return (
    <>
      <PageHeader
        title="Tax rates"
        description="Set the tax once. Reuse it across your catalog."
      >
        <Button onClick={() => setEdit(null)}>New tax rate</Button>
      </PageHeader>
      <ErrorMessage error={q.error || m.error} />
      {edit !== undefined && (
        <TaxRateForm
          key={edit?.id ?? 'new'}
          initial={edit ?? undefined}
          busy={m.isPending}
          onSave={(v) => m.mutate(v)}
          onCancel={() => setEdit(undefined)}
        />
      )}
      <p className="mb-5 text-sm text-muted-foreground">
        Changes apply to future issuance. Issued invoices retain their tax
        snapshots.
      </p>
      {q.isPending ? (
        <Loading />
      ) : !q.data?.length ? (
        <Empty />
      ) : (
        <div className="space-y-3">
          {q.data.map((t) => (
            <article
              key={t.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-5"
            >
              <div>
                <h2 className="font-semibold">{t.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {decimalString(t.rate_bps)}% ·{' '}
                  {t.is_inclusive ? 'Included in price' : 'Added to price'}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setEdit(t)}>
                Edit
              </Button>
            </article>
          ))}
        </div>
      )}
    </>
  )
}
