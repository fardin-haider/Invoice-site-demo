// Optional local browser verification. No real credentials or external writes.
import { chromium } from 'playwright'
import { build } from 'vite'
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import assert from 'node:assert/strict'
process.env.VITE_SUPABASE_URL = 'https://csp-test.supabase.co'
process.env.VITE_SUPABASE_ANON_KEY = 'sb_publishable_csp_fixture'
const root = resolve('work/csp-dist')
await build({ build:{outDir:root,rollupOptions:{input:['index.html','tests/browser/harness.html']}} })
const csp = (await readFile(resolve(root,'_headers'),'utf8')).match(/Content-Security-Policy: (.+)/)[1]
const types = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.ttf':'font/ttf','.svg':'image/svg+xml'}
const server = createServer(async (request,response) => {
  try {
    const path = new URL(request.url,'http://localhost').pathname
    const file = resolve(root, `.${path === '/' || !extname(path) ? '/index.html' : path}`)
    if (!file.startsWith(root + '/')) throw new Error('Invalid path')
    response.writeHead(200,{'Content-Type':types[extname(file)] || 'application/octet-stream','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff'})
    response.end(await readFile(file))
  } catch { response.writeHead(404); response.end() }
})
await new Promise(r => server.listen(0,'127.0.0.1',r))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',headless:true,args:['--no-sandbox']})
try {
  const context = await browser.newContext({acceptDownloads:true})
  const page = await context.newPage(); const violations = []; const downloads = []; const errors = []; const uploads = []
  await context.addInitScript(() => {document.addEventListener('securitypolicyviolation',event => { console.error(`CSP-VIOLATION ${event.effectiveDirective} ${event.blockedURI} ${event.sourceFile}:${event.lineNumber}:${event.columnNumber}`) })})
  page.on('console',msg => {if (msg.text().includes('CSP-VIOLATION')) violations.push(msg.text())})
  page.on('pageerror',e => errors.push(e.message)); page.on('download',d => downloads.push(d.suggestedFilename()))
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ1sAAAAASUVORK5CYII=','base64')
  await context.route('https://csp-test.supabase.co/**',async route => {
    const url = new URL(route.request().url()); const method = route.request().method()
    if (method === 'POST' && url.pathname.includes('/object/sign/')) {
      await route.fulfill({json:{signedURL:`${url.pathname.replace('/storage/v1','')}?token=fixture`}})
    } else if (method === 'POST' && url.pathname.includes('/object/')) {
      uploads.push(url.pathname); await route.fulfill({json:{Key:url.pathname.split('/object/')[1]}})
    } else if (url.pathname.endsWith('.pdf')) await route.fulfill({contentType:'application/pdf',body:'%PDF-1.7\n%%EOF'})
    else await route.fulfill({contentType:'image/png',body:png})
  })
  await page.goto(`${origin}/tests/browser/harness.html`)
  await page.waitForFunction(() => window.ready)
  const fixture = await page.evaluate(() => window.fixture)
  await page.click('#run')
  await page.waitForFunction(() => window.result || window.smokeError,{},{timeout:90000})
  assert.equal(await page.evaluate(() => window.smokeError),undefined)
  const result = await page.evaluate(() => window.result)
  assert.equal(result.sizes.length,3); assert.ok(result.sizes.every(n => n>1000))
  assert.equal(uploads.length,2)
  assert.ok(downloads.includes('smoke.csv') && downloads.includes('smoke.xlsx'))
  await Promise.all([page.waitForEvent('download',{timeout:30000}), page.click('#receipt')]).catch(async error => {console.error({smokeError:await page.evaluate(() => window.smokeError),errors,violations,downloads}); throw error})
  const popupPromise = page.waitForEvent('popup')
  await page.click('#print')
  const popup = await popupPromise
  await popup.waitForURL('blob:**',{timeout:30000}); await popup.close()
  await context.route('**/.netlify/functions/public-invoice?*',route => route.fulfill({json:fixture}))
  await page.goto(`${origin}/public/invoices/${'a'.repeat(64)}`)
  await Promise.all([page.waitForEvent('download',{timeout:30000}), page.getByRole('button',{name:/Download PDF/i}).click()])
  assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex, nofollow, noarchive')
  await page.goto(`${origin}/login`)
  await page.getByRole('button',{name:/sign in/i}).waitFor()
  assert.equal(await page.evaluate(() => window.smokeError),undefined)
  assert.deepEqual(violations,[]); assert.deepEqual(errors,[])
  await mkdir('work',{recursive:true})
  console.log(JSON.stringify({result,uploads,downloads,violations,errors},null,2))
  console.log('PASS: Chromium CSP smoke (mocked Supabase), PDF designs/preview/download/print navigation, receipt, worker CSV/XLSX, uploads/signed URLs, public page and login.')
} finally { await browser.close(); await new Promise(r => server.close(r)) }
