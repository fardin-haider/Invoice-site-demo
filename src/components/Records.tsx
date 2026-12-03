import {
  useId,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
} from 'react'
import { Input } from './ui/input'
import { Button } from './ui/button'
export function PageHeader({
  title,
  description,
  children,
}: {
  title: string
  description: string
  children?: ReactNode
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="mb-2 text-xs uppercase tracking-widest text-primary">
          Your workspace
        </p>
        <h1 className="font-display text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </div>
  )
}
export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string
  error?: string
  hint?: string
  children: ReactNode
}) {
  const id = useId()
  const control = isValidElement(children)
    ? cloneElement(
        children as ReactElement<{
          id?: string
          'aria-labelledby'?: string
          'aria-describedby'?: string
          'aria-invalid'?: boolean
        }>,
        {
          id,
          'aria-labelledby': `${id}-label`,
          'aria-describedby': error
            ? `${id}-error`
            : hint
              ? `${id}-hint`
              : undefined,
          'aria-invalid': !!error,
        },
      )
    : children
  return (
    <div className="min-w-0">
      <label id={`${id}-label`} htmlFor={id} className="field-label">
        {label}
      </label>
      {control}
      {hint && (
        <span
          id={`${id}-hint`}
          className="mt-1 block text-xs text-muted-foreground"
        >
          {hint}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} role="alert" className="field-error block">
          {error}
        </span>
      )}
    </div>
  )
}
export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`h-11 w-full rounded-lg border border-input bg-background px-3 text-sm focus:outline-2 focus:outline-ring ${props.className ?? ''}`}
    />
  )
}
export function Search(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Input
      type="search"
      aria-label="Search records"
      placeholder="Search…"
      {...props}
    />
  )
}
export function ErrorMessage({ error }: { error: unknown }) {
  return error ? (
    <p
      role="alert"
      className="my-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
    >
      {message(error)}
    </p>
  ) : null
}
export function message(error: unknown) {
  return error && typeof error === 'object' && 'message' in error
    ? String(error.message)
    : 'Something went wrong. Please try again.'
}
export function Loading() {
  return (
    <p role="status" className="p-6 text-sm text-muted-foreground">
      Loading…
    </p>
  )
}
export function Empty({
  text = 'No matching records yet.',
}: {
  text?: string
}) {
  return (
    <p className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
      {text}
    </p>
  )
}
export function FormActions({
  busy,
  onCancel,
}: {
  busy: boolean
  onCancel: () => void
}) {
  return (
    <div className="flex gap-3 sm:col-span-2">
      <Button disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
      <Button
        type="button"
        variant="outline"
        onClick={onCancel}
        disabled={busy}
      >
        Cancel
      </Button>
    </div>
  )
}
