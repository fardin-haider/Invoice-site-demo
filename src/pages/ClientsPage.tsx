import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/features/auth/AuthProvider'
import { listClients, saveClient, updateClient } from '@/features/clients/api'
import { ClientForm } from '@/features/clients/ClientForm'
import type { ClientValues } from '@/features/clients/schema'
import type { Client } from '@/types/entities'
import { Button } from '@/components/ui/button'
import {
  PageHeader,
  Search,
  Select,
  ErrorMessage,
  Empty,
  Loading,
} from '@/components/Records'
export function ClientsPage() {
  const owner = useAuth().session!.user.id
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [scope, setScope] = useState('active')
  const [edit, setEdit] = useState<Client | null | undefined>(undefined)
  const query = useQuery({
    queryKey: ['clients', owner],
    queryFn: () => listClients(owner),
  })
  const mutation = useMutation({
    mutationFn: async (v: {
      save?: ClientValues
      id?: string
      patch?: { archived_at?: string | null; deleted_at?: string | null }
    }) =>
      v.save
        ? saveClient(owner, v.id, v.save)
        : updateClient(owner, v.id!, v.patch!),
    onSuccess: () => {
      setEdit(undefined)
      void qc.invalidateQueries({ queryKey: ['clients', owner] })
    },
  })
  const rows =
    query.data?.filter(
      (c) =>
        (scope === 'deleted'
          ? !!c.deleted_at
          : !c.deleted_at &&
            (scope === 'archived' ? !!c.archived_at : !c.archived_at)) &&
        `${c.name} ${c.email ?? ''} ${c.phone ?? ''}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) ?? []
  return (
    <>
      <PageHeader
        title="Clients"
        description="The people and businesses you sell to."
      >
        <Button
          onClick={() => {
            mutation.reset()
            setEdit(null)
          }}
        >
          New client
        </Button>
      </PageHeader>
      <ErrorMessage error={query.error || mutation.error} />
      {edit !== undefined && (
        <ClientForm
          key={edit?.id ?? 'new'}
          initial={edit ?? undefined}
          busy={mutation.isPending}
          onCancel={() => setEdit(undefined)}
          onSave={(save) => mutation.mutate({ save, id: edit?.id })}
        />
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_180px]">
        <Search
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email or phone"
        />
        <Select
          aria-label="Client archive filter"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        >
          <option value="active">Active</option>
          <option value="archived">Archived</option>
          <option value="deleted">Deleted</option>
        </Select>
      </div>
      {query.isPending ? (
        <Loading />
      ) : !rows.length ? (
        <Empty />
      ) : (
        <div className="space-y-3">
          {rows.map((c) => (
            <article
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card p-5"
            >
              <div>
                <Link
                  className="font-semibold hover:underline"
                  to={`/clients/${c.id}`}
                >
                  {c.name}
                </Link>
                <p className="mt-1 text-sm text-muted-foreground">
                  {[c.email, c.phone].filter(Boolean).join(' · ') ||
                    'No contact details'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!c.deleted_at && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setEdit(c)}
                  >
                    Edit
                  </Button>
                )}
                <Button
                  disabled={mutation.isPending}
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    mutation.mutate({
                      id: c.id,
                      patch: c.deleted_at
                        ? { deleted_at: null }
                        : {
                            archived_at: c.archived_at
                              ? null
                              : new Date().toISOString(),
                          },
                    })
                  }
                >
                  {c.deleted_at
                    ? 'Restore'
                    : c.archived_at
                      ? 'Unarchive'
                      : 'Archive'}
                </Button>
                {!c.deleted_at && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={mutation.isPending}
                    onClick={() => {
                      if (
                        confirm(
                          `Soft-delete ${c.name}? Existing invoices will be preserved.`,
                        )
                      )
                        mutation.mutate({
                          id: c.id,
                          patch: { deleted_at: new Date().toISOString() },
                        })
                    }}
                  >
                    Delete
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  )
}
