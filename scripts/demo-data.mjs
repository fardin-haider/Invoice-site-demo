import { createClient } from '@supabase/supabase-js'

const ownerIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const projectRefPattern = /^[a-z0-9]{20}$/
const demoClients = [
  {
    name: 'Jordan Sample',
    email: 'jordan@example.invalid',
    phone: '',
    address: '12 Sample Street, Dhaka',
    notes: 'Fictional sample customer.',
  },
  {
    name: 'Taylor Example',
    email: 'taylor@example.invalid',
    phone: '',
    address: '34 Sample Road, Chattogram',
    notes: 'Fictional sample customer.',
  },
  {
    name: 'Morgan Test',
    email: 'morgan@example.invalid',
    phone: '',
    address: '56 Example Lane, Sylhet',
    notes: 'Fictional sample customer.',
  },
]
const demoProducts = [
  {
    name: 'Sample notebook bundle',
    sku: 'SAMPLE-NOTEBOOK',
    description: 'A fictional sample product.',
    unit: 'bundle',
    unit_price_minor: 80000,
    currency: 'BDT',
    tax_rate_id: null,
  },
  {
    name: 'Example desk lamp',
    sku: 'SAMPLE-LAMP',
    description: 'A fictional sample product.',
    unit: 'piece',
    unit_price_minor: 120000,
    currency: 'BDT',
    tax_rate_id: null,
  },
  {
    name: 'Sample stationery set',
    sku: 'SAMPLE-STATIONERY',
    description: 'A fictional sample product.',
    unit: 'set',
    unit_price_minor: 65000,
    currency: 'BDT',
    tax_rate_id: null,
  },
]
const demoExpenses = [
  {
    description: 'Sample office supplies',
    category: 'Office supplies',
    vendor_name: 'Sample Stationers',
    amount_minor: 12500,
    method: 'cash',
  },
  {
    description: 'Example delivery cost',
    category: 'Shipping',
    vendor_name: 'Sample Courier',
    amount_minor: 8000,
    method: 'bank',
  },
  {
    description: 'Sample workspace expense',
    category: 'Workspace',
    vendor_name: 'Example Workspace',
    amount_minor: 25000,
    method: 'bkash',
  },
]
const tablesToClear = [
  'payment_refunds',
  'invoice_items',
  'payments',
  'invoices',
  'expenses',
  'clients',
  'products',
  'tax_rates',
  'invoice_designs',
  'settings',
  'activity_log',
]
const storageBuckets = ['business-logos', 'expense-receipts']

function requireValue(env, name) {
  const value = env[name]?.trim()
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

function isPublicKey(value) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(value)) return true
  try {
    const payload = JSON.parse(
      Buffer.from(value.split('.')[1], 'base64url').toString('utf8'),
    )
    return payload.role === 'anon'
  } catch {
    return false
  }
}

function isServiceKey(value) {
  if (/^sb_secret_[A-Za-z0-9_-]+$/.test(value)) return true
  try {
    const payload = JSON.parse(
      Buffer.from(value.split('.')[1], 'base64url').toString('utf8'),
    )
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

export function readDemoConfig(env) {
  const projectRef = requireValue(env, 'DEMO_PROJECT_REF')
  const confirmation = requireValue(env, 'DEMO_RESET_CONFIRM')
  const urlValue = requireValue(env, 'SUPABASE_URL')
  const anonKey = requireValue(env, 'VITE_SUPABASE_ANON_KEY')
  const serviceKey = requireValue(env, 'SUPABASE_SERVICE_ROLE_KEY')
  const ownerId = requireValue(env, 'DEMO_OWNER_ID')
  const ownerEmail = requireValue(env, 'DEMO_OWNER_EMAIL')
  const ownerPassword = requireValue(env, 'DEMO_OWNER_PASSWORD')

  if (!projectRefPattern.test(projectRef))
    throw new Error('DEMO_PROJECT_REF must be the demo Supabase project ref.')
  if (confirmation !== projectRef)
    throw new Error('DEMO_RESET_CONFIRM must exactly match DEMO_PROJECT_REF.')
  if (!ownerIdPattern.test(ownerId))
    throw new Error('DEMO_OWNER_ID must be the dedicated demo user UUID.')
  if (ownerEmail.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail))
    throw new Error('DEMO_OWNER_EMAIL must be a valid demo account email.')
  if (ownerPassword.length < 8)
    throw new Error('DEMO_OWNER_PASSWORD must contain at least 8 characters.')

  let url
  try {
    url = new URL(urlValue)
  } catch {
    throw new Error('SUPABASE_URL must be the exact demo project URL.')
  }
  if (
    url.protocol !== 'https:' ||
    url.hostname !== `${projectRef}.supabase.co` ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('SUPABASE_URL must exactly match DEMO_PROJECT_REF.')
  if (!isPublicKey(anonKey))
    throw new Error('VITE_SUPABASE_ANON_KEY must be a publishable/anon key.')
  if (!isServiceKey(serviceKey))
    throw new Error('SUPABASE_SERVICE_ROLE_KEY must be a server-only service key.')

  return {
    url: url.origin,
    anonKey,
    serviceKey,
    ownerId,
    ownerEmail,
    ownerPassword,
  }
}

function check(result, operation) {
  if (result.error)
    throw new Error(`Demo data operation failed (${operation}): ${result.error.code ?? 'unknown error'}`)
  return result.data
}

function dateOffset(days) {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const today = new Date(
    Date.UTC(
      Number(parts.find((part) => part.type === 'year').value),
      Number(parts.find((part) => part.type === 'month').value) - 1,
      Number(parts.find((part) => part.type === 'day').value),
    ),
  )
  today.setUTCDate(today.getUTCDate() + days)
  return today.toISOString().slice(0, 10)
}

async function removeOwnerStorage(admin, ownerId) {
  for (const bucket of storageBuckets) {
    const paths = []
    for (let offset = 0; ; offset += 1000) {
      const entries = check(
        await admin.storage.from(bucket).list(ownerId, { limit: 1000, offset }),
        `list ${bucket}`,
      )
      paths.push(
        ...entries
          .filter((entry) => entry.id)
          .map((entry) => `${ownerId}/${entry.name}`),
      )
      if (entries.length < 1000) break
    }
    for (let start = 0; start < paths.length; start += 100) {
      check(
        await admin.storage.from(bucket).remove(paths.slice(start, start + 100)),
        `clear ${bucket}`,
      )
    }
  }
}

async function clearOwnerData(admin, ownerId) {
  for (const table of tablesToClear) {
    check(
      await admin.from(table).delete().eq('owner_id', ownerId),
      `clear ${table}`,
    )
  }
  await removeOwnerStorage(admin, ownerId)
}

async function insertInvoice(admin, ownerId, clientId, product, values) {
  const total = product.unit_price_minor
  const item = {
    position: 0,
    product_id: product.id,
    tax_rate_id: null,
    description: product.name,
    quantity: '1.000',
    unit: product.unit,
    unit_price_minor: total,
    tax_name: '',
    tax_rate_bps: 0,
    tax_inclusive: false,
    discount_type: 'fixed',
    discount_input: 0,
    subtotal_minor: total,
    discount_minor: 0,
    tax_minor: 0,
    total_minor: total,
  }
  return check(
    await admin.rpc('save_invoice', {
      p_owner: ownerId,
      p_id: null,
      p_document: {
        client_id: clientId,
        design_key: values.designKey,
        issue_date: values.issueDate,
        due_date: values.dueDate,
        notes: 'Synthetic sample invoice.',
        terms: 'Sample terms. No payment is due.',
      },
      p_items: [item],
      p_issue: true,
    }),
    'create sample invoice',
  )
}

async function seedOwnerData(admin, owner, userClient) {
  const settings = {
    owner_id: owner.id,
    business_name: 'Sample Goods Co.',
    address: '100 Example Road, Dhaka',
    email: 'shop@example.invalid',
    phone: '',
    website: '',
    tax_id: 'SAMPLE-0001',
    default_currency: 'BDT',
    default_payment_terms_days: 30,
    payment_instructions: 'Sample payment instructions only.',
    default_notes: 'Synthetic sample invoice.',
    default_terms: 'Sample terms. No payment is due.',
  }
  check(await userClient.from('settings').insert(settings), 'create demo settings')

  const clients = check(
    await userClient
      .from('clients')
      .insert(demoClients.map((client) => ({ ...client, owner_id: owner.id })))
      .select('id'),
    'create sample clients',
  )
  const products = check(
    await userClient
      .from('products')
      .insert(demoProducts.map((product) => ({ ...product, owner_id: owner.id })))
      .select('id,name,unit,unit_price_minor'),
    'create sample products',
  )

  const invoicePlans = [
    { client: 0, product: 0, issueOffset: -6, designKey: 'clean' },
    { client: 1, product: 1, issueOffset: -3, designKey: 'classic' },
    { client: 2, product: 2, issueOffset: -1, designKey: 'modern' },
  ]
  const invoices = []
  for (const plan of invoicePlans) {
    invoices.push(
      await insertInvoice(
        admin,
        owner.id,
        clients[plan.client].id,
        products[plan.product],
        {
          issueDate: dateOffset(plan.issueOffset),
          dueDate: dateOffset(plan.issueOffset + 30),
          designKey: plan.designKey,
        },
      ),
    )
  }

  check(
    await userClient.from('payments').insert([
      {
        owner_id: owner.id,
        invoice_id: invoices[0],
        amount_minor: products[0].unit_price_minor,
        currency: 'BDT',
        payment_date: dateOffset(-5),
        method: 'bkash',
      },
      {
        owner_id: owner.id,
        invoice_id: invoices[1],
        amount_minor: 45000,
        currency: 'BDT',
        payment_date: dateOffset(-2),
        method: 'cash',
      },
    ]),
    'create sample payments',
  )

  check(
    await userClient
      .from('expenses')
      .insert(
        demoExpenses.map((expense, index) => ({
          ...expense,
          owner_id: owner.id,
          expense_date: dateOffset(-index),
          currency: 'BDT',
        })),
      ),
    'create sample expenses',
  )
}

export async function resetAndSeedDemo(env = process.env) {
  const config = readDemoConfig(env)
  const admin = createClient(config.url, config.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const userClient = createClient(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: authData, error: authError } =
    await userClient.auth.signInWithPassword({
      email: config.ownerEmail,
      password: config.ownerPassword,
    })
  if (authError || !authData.user)
    throw new Error('Could not authenticate the configured demo owner.')
  if (authData.user.id !== config.ownerId)
    throw new Error('The configured credentials do not match DEMO_OWNER_ID.')
  const ownerResult = check(
    await admin.auth.admin.getUserById(config.ownerId),
    'verify demo owner',
  )
  check(
    await admin.auth.admin.updateUserById(config.ownerId, {
      app_metadata: {
        ...ownerResult.user.app_metadata,
        demo_data_owner: true,
      },
    }),
    'mark demo owner for SQL seed',
  )

  await clearOwnerData(admin, config.ownerId)
  await seedOwnerData(admin, authData.user, userClient)
  await userClient.auth.signOut()
  console.log('Demo data reset and reseeded successfully.')
}
