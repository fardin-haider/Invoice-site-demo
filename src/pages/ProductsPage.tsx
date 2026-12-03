import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listProducts, saveProduct } from '@/features/products/api'
import { listTaxes } from '@/features/taxes/api'
import { ProductForm } from '@/features/products/ProductForm'
import type { ProductValues } from '@/features/products/schema'
import type { Product } from '@/types/entities'
import { Button } from '@/components/ui/button'
import {
  PageHeader,
  Search,
  ErrorMessage,
  Empty,
  Loading,
} from '@/components/Records'
import { formatMoney } from '@/lib/money'
export function ProductsPage() {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [edit, setEdit] = useState<Product | null | undefined>()
  const q = useQuery({
    queryKey: ['products', owner],
    queryFn: () => listProducts(owner),
  })
  const taxes = useQuery({
    queryKey: ['taxes', owner],
    queryFn: () => listTaxes(owner),
  })
  const m = useMutation({
    mutationFn: (v: ProductValues) => saveProduct(owner, edit?.id, v),
    onSuccess: () => {
      setEdit(undefined)
      void qc.invalidateQueries({ queryKey: ['products', owner] })
    },
  })
  const rows =
    q.data?.filter((p) =>
      `${p.name} ${p.sku ?? ''}`.toLowerCase().includes(search.toLowerCase()),
    ) ?? []
  return (
    <>
      <PageHeader
        title="Products"
        description="Your catalog, ready for the next invoice."
      >
        <Button
          onClick={() => {
            m.reset()
            setEdit(null)
          }}
        >
          New product
        </Button>
      </PageHeader>
      <ErrorMessage error={q.error || taxes.error || m.error} />
      {edit !== undefined && (
        <ProductForm
          key={edit?.id ?? 'new'}
          initial={edit ?? undefined}
          taxes={taxes.data ?? []}
          busy={m.isPending}
          onSave={(v) => m.mutate(v)}
          onCancel={() => setEdit(undefined)}
        />
      )}
      <Search
        className="mb-5"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search products or SKU"
      />
      {q.isPending ? (
        <Loading />
      ) : !rows.length ? (
        <Empty />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {rows.map((p) => (
            <article
              key={p.id}
              className="rounded-xl border border-border bg-card p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold">{p.name}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {p.sku || 'No SKU'} · {p.unit}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setEdit(p)}
                  disabled={p.currency !== 'BDT'}
                >
                  Edit
                </Button>
              </div>
              <p className="my-4 text-sm text-muted-foreground">
                {p.description}
              </p>
              <p className="text-lg font-semibold text-primary">
                {formatMoney(p.unit_price_minor, p.currency)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {taxes.data?.find((t) => t.id === p.tax_rate_id)?.name ||
                  'No default tax'}
              </p>
            </article>
          ))}
        </div>
      )}
    </>
  )
}
