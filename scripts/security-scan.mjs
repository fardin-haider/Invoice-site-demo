import { readdir, readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { join, relative } from 'node:path'

export function secretKinds(text) {
  const found = new Set()
  if (/\bsb_secret_[A-Za-z0-9_-]{20,}/.test(text)) found.add('Supabase secret key')
  if (/\bre_[A-Za-z0-9_-]{20,}\b/.test(text)) found.add('possible Resend key')
  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(text)) found.add('private key')
  for (const match of text.matchAll(/\beyJ[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+/g)) {
    try { if (JSON.parse(Buffer.from(match[1], 'base64url')).role === 'service_role') found.add('service-role JWT') } catch { /* not a JWT */ }
  }
  return [...found]
}
export async function filesIn(dir) {
  const files = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isSymbolicLink()) throw new Error(`Unexpected symlink: ${path}`)
    if (entry.isDirectory()) files.push(...await filesIn(path))
    else if (entry.isFile()) files.push(path)
  }
  return files
}
export async function serverVariableNames(root = process.cwd()) {
  const names = new Set(['SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY', 'RESEND_API_KEY', 'DATABASE_URL', 'SUPABASE_DB_PASSWORD', 'SUPABASE_ACCESS_TOKEN', 'NETLIFY_AUTH_TOKEN'])
  for (const path of await filesIn(join(root, 'netlify/functions'))) {
    const code = await readFile(path, 'utf8')
    for (const m of code.matchAll(/process\.env(?:\.([A-Z][A-Z0-9_]*)|\[['"]([A-Z][A-Z0-9_]*)['"]\])/g)) names.add(m[1] || m[2])
  }
  const example = await readFile(join(root, '.env.example'), 'utf8')
  for (const m of example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)) if (!m[1].startsWith('VITE_')) names.add(m[1])
  return [...names]
}
export function bundleFindings(text, variables) {
  // Exact public names are safe; the server name SUPABASE_URL is otherwise forbidden.
  const withoutPublicNames = text.replaceAll('VITE_SUPABASE_URL', '').replaceAll('VITE_SUPABASE_ANON_KEY', '')
  return [...new Set([
    ...secretKinds(text),
    ...['service_role', 'sb_secret_', ...variables].filter(name => withoutPublicNames.toLowerCase().includes(name.toLowerCase())).map(name => `forbidden marker: ${name}`),
  ])]
}
async function scanBundle(dir) {
  const variables = await serverVariableNames()
  const files = await filesIn(dir)
  if (!files.some(f => f.endsWith('.js'))) throw new Error('No JavaScript bundle found; build first.')
  let failures = 0
  for (const path of files) {
    if (/^\.env(?:\.|$)/.test(path.split(/[\\/]/).at(-1))) { failures++; console.error(`${relative(dir,path)}: environment file in output`) }
    const found = bundleFindings(await readFile(path, 'utf8'), variables)
    if (found.length) { failures++; console.error(`${relative(dir,path)}: ${found.join(', ')}`) }
  }
  if (failures) throw new Error(`Bundle security check failed (${failures} files). Values are redacted.`)
  console.log(`PASS: ${files.length} build files scanned; no privileged key markers or server-only variables.`)
}
function scanHistory() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const commits = git('rev-list', '--all').trim().split('\n')
  const blobs = new Map()
  const envs = new Set()
  // Inspect every reachable commit/tree, so renamed .env files cannot evade the scan.
  for (const commit of commits) {
    for (const entry of git('ls-tree','-r','-z',commit).split('\0').filter(Boolean)) {
      const [meta,path] = entry.split('\t'); const [,type,oid] = meta.split(' ')
      if (type !== 'blob') continue
      blobs.set(oid, path)
      const base = path.split('/').at(-1)
      if (/^\.env(?:\.|$)/.test(base) && !/\.(example|sample|template)$/.test(base)) envs.add(path)
    }
  }
  let failures = envs.size
  for (const path of envs) console.error(`Tracked real-env filename: ${path}`)
  for (const [oid,path] of blobs) {
    const kinds = secretKinds(git('cat-file','blob',oid))
    if (kinds.length) { failures++; console.error(`${oid.slice(0,12)} ${path}: ${kinds.join(', ')}`) }
  }
  console.log(`Scanned ${commits.length} reachable commits, ${blobs.size} unique blobs; ${failures} findings. Values never printed.`)
  if (failures) throw new Error('History secret scan failed. Review and rotate affected credentials.')
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    if (process.argv[2] === '--history') scanHistory()
    else await scanBundle(process.argv[2] || 'dist')
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
