import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'

const db = new PGlite()
const owner = '11111111-1111-4111-8111-111111111111'
const other = '22222222-2222-4222-8222-222222222222'
const q = async (sql, params = []) => (await db.query(sql, params)).rows
async function role(name, uid = owner) {
  await db.exec('RESET ROLE')
  await q("SELECT set_config('request.jwt.claim.sub',$1,false)", [uid])
  await db.exec(`SET ROLE ${name}`)
}
before(async () => {
  await db.exec(await readFile(new URL('./bootstrap.sql', import.meta.url), 'utf8'))
  await db.exec('CREATE ROLE service_role NOLOGIN BYPASSRLS; GRANT USAGE ON SCHEMA public,auth,storage TO service_role')
  // Model Supabase's permissive initial API grants, not just vanilla Postgres.
  await db.exec('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role; ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role')
  const dir = new URL('../supabase/migrations/', import.meta.url)
  const files = (await readdir(dir)).filter(f => f.endsWith('.sql')).sort()
  for (const file of files.filter(f => f < '202610210001')) await db.exec(await readFile(new URL(file, dir), 'utf8'))
  await q('INSERT INTO auth.users VALUES ($1),($2)', [owner, other])
  await role('authenticated')
  await q("INSERT INTO public.settings(business_name) VALUES ('Retained business')")
  for (const bucket of ['business-logos', 'expense-receipts']) {
    await q('INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', [bucket, `${owner}/${owner}.png`])
  }
  await db.exec('RESET ROLE')
  for (const file of files.filter(f => f >= '202610210001')) await db.exec(await readFile(new URL(file, dir), 'utf8'))
})
after(() => db.close())

test('every application table has RLS, anon has no table/view access or column grants', async () => {
  await db.exec('RESET ROLE')
  const tables = await q("SELECT c.oid,n.nspname,c.relname,c.relrowsecurity,c.relkind,c.reloptions FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('public','private') AND c.relkind IN ('r','v')")
  assert.equal(tables.filter(t => t.relkind === 'r').length, 12)
  assert.equal(tables.filter(t => t.relkind === 'v').length, 3)
  for (const t of tables) {
    const name = `${t.nspname}.${t.relname}`
    if (t.relkind === 'r') assert.equal(t.relrowsecurity, true, name)
    else assert.ok(t.reloptions.includes('security_invoker=true'), name)
    for (const permission of ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
      assert.equal((await q('SELECT has_table_privilege($1,$2::oid,$3) AS yes', ['anon', t.oid, permission]))[0].yes, false, `${name}: anon ${permission}`)
    }
    for (const permission of ['SELECT', 'INSERT', 'UPDATE', 'REFERENCES']) {
      assert.equal((await q('SELECT has_any_column_privilege($1,$2::oid,$3) AS yes', ['anon', t.oid, permission]))[0].yes, false, `${name}: anon column ${permission}`)
    }
    assert.equal((await q("SELECT has_table_privilege('authenticated',$1::oid,'DELETE') AS yes", [t.oid]))[0].yes, false, name)
  }
})

test('all application functions fix search_path and allow only intended callers', async () => {
  await db.exec('RESET ROLE')
  const functions = await q("SELECT p.oid,p.proname,p.prosecdef,p.proconfig,pg_get_function_identity_arguments(p.oid) AS args FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','private')")
  const ownerRPCs = ['dashboard_report','import_key','import_phone','import_money','import_records','undo_import']
  const serverRPCs = ['save_invoice','void_invoice','public_invoice_lookup']
  const definers = ['assign_invoice_number','seed_invoice_designs','guard_payment','guard_refund', ...serverRPCs]
  assert.equal(functions.length, 17)
  for (const f of functions) {
    assert.ok(f.proconfig?.includes('search_path=""'), `${f.proname}: fixed empty search_path`)
    assert.equal(f.prosecdef, definers.includes(f.proname), f.proname)
    assert.equal((await q("SELECT has_function_privilege('anon',$1::oid,'EXECUTE') AS yes", [f.oid]))[0].yes, false, `${f.proname}: anon`)
    assert.equal((await q("SELECT has_function_privilege('authenticated',$1::oid,'EXECUTE') AS yes", [f.oid]))[0].yes, ownerRPCs.includes(f.proname), `${f.proname}: authenticated`)
    if (serverRPCs.includes(f.proname)) assert.equal((await q("SELECT has_function_privilege('service_role',$1::oid,'EXECUTE') AS yes", [f.oid]))[0].yes, true)
  }
})

test('no effective DELETE or ALL policy anywhere in application/storage schemas', async () => {
  await db.exec('RESET ROLE')
  assert.deepEqual(await q("SELECT schemaname,tablename,policyname FROM pg_policies WHERE schemaname IN ('public','private','storage') AND cmd IN ('DELETE','ALL')"), [])
  const buckets = await q('SELECT id,public,file_size_limit FROM storage.buckets ORDER BY id')
  assert.deepEqual(buckets.map(b => [b.id,b.public,Number(b.file_size_limit)]), [['business-logos',false,2097152],['expense-receipts',false,5242880]])
  assert.equal((await q("SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass"))[0].relrowsecurity, true)
})

test('logos and receipts remain readable only to their owner, immutable and undeletable', async () => {
  for (const bucket of ['business-logos','expense-receipts']) {
    await role('authenticated')
    assert.equal((await q('SELECT * FROM storage.objects WHERE bucket_id=$1',[bucket])).length, 1)
    await assert.rejects(q('INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', [bucket, `${other}/${other}.png`]), /row-level security/)
    assert.equal((await q('UPDATE storage.objects SET name=$1 WHERE bucket_id=$2 RETURNING id', [`${owner}/changed.png`,bucket])).length, 0)
    assert.equal((await q('DELETE FROM storage.objects WHERE bucket_id=$1 RETURNING id',[bucket])).length, 0)
    await role('authenticated', other)
    assert.deepEqual(await q('SELECT * FROM storage.objects WHERE bucket_id=$1',[bucket]), [])
    await role('anon', '')
    assert.deepEqual(await q('SELECT * FROM storage.objects WHERE bucket_id=$1',[bucket]), [])
    await assert.rejects(q('INSERT INTO storage.objects(bucket_id,name) VALUES ($1,$2)', [bucket, `${owner}/${other}.png`]), /row-level security/)
  }
  await role('authenticated')
  await assert.rejects(q("INSERT INTO storage.objects(bucket_id,name) VALUES ('expense-receipts',$1)", [`${owner}/arbitrary.svg`]), /row-level security/)
  await db.exec('RESET ROLE')
  assert.equal((await q('SELECT count(*)::int AS n FROM storage.objects'))[0].n, 2)
})
