import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Building2,
  FileText,
  Wallet,
  Check,
  Save,
  LoaderCircle,
  ShieldCheck,
  Globe2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { SettingsRow } from '@/types/database'
import {
  currencies,
  defaults,
  settingsSchema,
  settingsFormValues,
  SETTINGS_TEXT_LIMIT,
  previewNumber,
  type SettingsValues,
} from './schema'
import { saveSettings, settingsKey } from './api'
import { LogoUpload } from './LogoUpload'
function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <div className="flex gap-3 border-b border-border px-5 py-5 sm:px-7">
        <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-primary/7 text-primary">
          {icon}
        </span>
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {description}
          </p>
        </div>
      </div>
      <div className="space-y-6 p-5 sm:p-7">{children}</div>
    </section>
  )
}
export function SettingsForm({
  owner,
  initial,
}: {
  owner: string
  initial: SettingsRow | null
}) {
  const [uploading, setUploading] = useState(false)
  const [notice, setNotice] = useState('')
  const [saveError, setSaveError] = useState('')
  const queryClient = useQueryClient()
  const form = useForm<SettingsValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: settingsFormValues(initial),
  })
  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isDirty, isSubmitting },
  } = form
  const mutation = useMutation({
    mutationFn: (values: SettingsValues) => saveSettings(owner, values),
  })
  const busy = uploading || mutation.isPending || isSubmitting
  function field(
    name: keyof SettingsValues,
    label: string,
    options: {
      area?: boolean
      type?: string
      placeholder?: string
      hint?: string
      full?: boolean
    } = {},
  ) {
    const error = errors[name]
    const props = {
      id: name,
      ...register(
        name,
        name === 'default_payment_terms_days' ? { valueAsNumber: true } : {},
      ),
      'aria-invalid': !!error,
      'aria-describedby': error
        ? `${name}-error`
        : options.hint
          ? `${name}-hint`
          : undefined,
      placeholder: options.placeholder,
    }
    return (
      <div className={options.full ? 'sm:col-span-2' : ''}>
        <label htmlFor={name} className="field-label">
          {label}
          {name === 'business_name' && (
            <span className="ml-1 text-primary">*</span>
          )}
        </label>
        {name === 'primary_color' || name === 'accent_color' ? (
          <div className="flex items-center gap-3">
            <Input
              {...props}
              type="text"
              spellCheck={false}
              placeholder={defaults[name]}
            />
            <input
              type="color"
              aria-label={`${label} picker`}
              className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-input bg-background p-1"
              value={
                /^#[0-9a-f]{6}$/i.test(watch(name))
                  ? watch(name)
                  : defaults[name]
              }
              onChange={(event) =>
                setValue(name, event.target.value, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
            />
          </div>
        ) : options.area ? (
          <Textarea {...props} />
        ) : (
          <Input
            {...props}
            type={options.type || 'text'}
            min={options.type === 'number' ? 0 : undefined}
            max={options.type === 'number' ? 3650 : undefined}
          />
        )}
        {options.hint && (
          <p
            id={`${name}-hint`}
            className="mt-2 text-xs leading-5 text-muted-foreground"
          >
            {options.hint}
          </p>
        )}
        {error && (
          <p id={`${name}-error`} className="field-error">
            {error.message}
          </p>
        )}
      </div>
    )
  }
  const submit = handleSubmit(
    async (values) => {
      setNotice('')
      setSaveError('')
      try {
        const row = await mutation.mutateAsync(values)
        queryClient.setQueryData(settingsKey(owner), row)
        reset(settingsFormValues(row))
        setNotice('Your business settings have been saved.')
        // Retain previous uploads; removing a logo only clears the saved reference.
      } catch (err) {
        setSaveError(
          err &&
            typeof err === 'object' &&
            'message' in err &&
            typeof err.message === 'string'
            ? err.message
            : 'Could not save settings. Please try again.',
        )
      }
    },
    () => {
      setNotice('')
      setSaveError('Please correct the highlighted fields, then save again.')
    },
  )
  return (
    <form
      onSubmit={submit}
      onChangeCapture={() => {
        setNotice('')
        setSaveError('')
      }}
      noValidate
      className="grid items-start gap-7 xl:grid-cols-[minmax(0,1fr)_240px]"
    >
      <fieldset
        disabled={busy}
        className="min-w-0 space-y-6 disabled:opacity-80"
      >
        <Section
          icon={<Building2 className="size-4" />}
          title="Business profile"
          description="Your identity, contact details and registration information."
        >
          <LogoUpload
            owner={owner}
            path={watch('logo_path')}
            disabled={busy}
            onBusy={setUploading}
            onChange={(path) => {
              setValue('logo_path', path, { shouldDirty: true })
              setNotice('')
            }}
          />
          {errors.logo_path && (
            <p id="logo_path-error" className="field-error">
              {errors.logo_path.message}
            </p>
          )}
          <div className="h-px bg-border" />
          <div className="grid gap-5 sm:grid-cols-2">
            {field('primary_color', 'Invoice primary color', {
              hint: 'Optional. Leave blank to use the default color.',
            })}
            {field('accent_color', 'Invoice accent color', {
              hint: 'Optional. Leave blank to use the default color.',
            })}
            {field('business_name', 'Business name', {
              placeholder: 'e.g. Dhaka Paper Studio',
              full: true,
            })}
            {field('email', 'Business email', {
              type: 'email',
              placeholder: 'hello@yourbusiness.com',
            })}
            {field('phone', 'Phone number', {
              type: 'tel',
              placeholder: '+880 1XXX XXXXXX',
            })}
            {field('website', 'Website', {
              type: 'url',
              placeholder: 'https://yourbusiness.com',
            })}
            {field('tax_id', 'BIN / VAT number', {
              placeholder: 'Your tax registration number',
            })}
            {field('address', 'Business address', {
              area: true,
              placeholder: 'Street address, city, postal code, Bangladesh',
              full: true,
            })}
          </div>
        </Section>
        <Section
          icon={<FileText className="size-4" />}
          title="Invoice preferences"
          description="Set the defaults for your invoices."
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label className="field-label" htmlFor="default_currency">
                Default currency
              </label>
              <select
                id="default_currency"
                className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring/30"
                {...register('default_currency')}
                aria-invalid={!!errors.default_currency}
                aria-describedby={
                  errors.default_currency ? 'default_currency-error' : undefined
                }
              >
                {currencies.map((code) => (
                  <option key={code} value={code}>
                    {code === 'BDT' ? 'BDT — Bangladeshi Taka (৳)' : code}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs text-muted-foreground">
                Applies to new records only.
              </p>
              {errors.default_currency && (
                <p id="default_currency-error" className="field-error">
                  {errors.default_currency.message}
                </p>
              )}
            </div>
            {field('default_payment_terms_days', 'Payment due in (days)', {
              type: 'number',
              hint: 'Use 0 for payment due on receipt.',
            })}
            {field('invoice_number_pattern', 'Invoice number format', {
              full: true,
              hint: 'Use {YYYY} for the year and {SEQ:5} for a 5-digit counter. The counter never resets.',
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/70 px-4 py-3 text-xs">
            <span className="text-muted-foreground">
              Format preview · first number
            </span>
            <code className="font-medium text-primary">
              {previewNumber(watch('invoice_number_pattern'))}
            </code>
          </div>
        </Section>
        <Section
          icon={<Wallet className="size-4" />}
          title="Payment & wording"
          description="Helpful instructions and the small print, ready when you need them."
        >
          <div className="space-y-5">
            {field('payment_instructions', 'Payment instructions', {
              area: true,
              hint: `${watch('payment_instructions').length.toLocaleString('en')} / ${SETTINGS_TEXT_LIMIT.toLocaleString('en')} characters maximum.`,
              placeholder:
                'Bank details, bKash or Nagad number, and payment reference instructions.',
            })}
            {field('default_notes', 'Default invoice notes', {
              area: true,
              hint: `${watch('default_notes').length.toLocaleString('en')} / ${SETTINGS_TEXT_LIMIT.toLocaleString('en')} characters maximum.`,
              placeholder: 'Thank you for supporting our business.',
            })}
            {field('default_terms', 'Default terms & conditions', {
              area: true,
              hint: `${watch('default_terms').length.toLocaleString('en')} / ${SETTINGS_TEXT_LIMIT.toLocaleString('en')} characters maximum.`,
              placeholder: 'Your payment, delivery or return terms.',
            })}
          </div>
        </Section>
      </fieldset>
      <aside className="space-y-5 xl:sticky xl:top-6">
        <div className="rounded-xl border border-border bg-card p-5 shadow-xs">
          <span className="mb-4 grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
            <Check className="size-5" />
          </span>
          <h2 className="text-sm font-semibold">
            A little setup goes a long way.
          </h2>
          <p className="mt-3 text-xs leading-6 text-muted-foreground">
            Keep your business details current. These defaults will give your
            future invoices a consistent, professional touch.
          </p>
          <div className="my-5 h-px bg-border" />
          <div className="flex gap-2 text-xs leading-5 text-muted-foreground">
            <Globe2 className="mt-0.5 size-4 shrink-0 text-primary" />
            <span>
              Saved to your workspace.
              <br />
              Available on every device.
            </span>
          </div>
        </div>
        <div className="flex gap-2 px-2 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0" />
          <span>Private to your owner account.</span>
        </div>
      </aside>
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-card/95 px-5 py-4 shadow-sm backdrop-blur xl:col-span-2">
        <div className="min-w-0 flex-1">
          <p
            className="text-xs text-muted-foreground"
            role="status"
            aria-live="polite"
          >
            {isDirty
              ? 'You have unsaved changes.'
              : notice || 'No unsaved changes.'}
          </p>
          {saveError && (
            <p role="alert" className="field-error">
              {saveError}
            </p>
          )}
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" /> : <Save />}
          {uploading
            ? 'Uploading…'
            : mutation.isPending
              ? 'Saving…'
              : 'Save changes'}
        </Button>
      </div>
    </form>
  )
}
