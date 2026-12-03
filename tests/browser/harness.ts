import { pdfFixture } from '../pdf-fixture'
import { makePdf, printPdf, saveBlob } from '../../src/features/invoices/pdf/export'
import { exportReceipt } from '../../src/features/payments/receipt'
import { xlsxBlob, csvText } from '../../src/features/export/format'
import { uploadLogo, logoUrl } from '../../src/features/settings/api'
import { uploadReceipt, receiptUrl } from '../../src/features/expenses/api'
import type { InvoiceBalance, PaymentBalance } from '../../src/types/entities'

const owner = '11111111-1111-4111-8111-111111111111'
const invoice = { ...pdfFixture, id:owner, owner_id:owner, business_snapshot:pdfFixture.business,client_snapshot:pdfFixture.client } as InvoiceBalance
const payment = {id:owner,invoice_id:owner,currency:'BDT',amount_minor:11500,payment_date:'2026-10-18',method:'bkash',custom_method_label:null,refunded_minor:0} as PaymentBalance
const w = window as unknown as {fixture:typeof pdfFixture; result:unknown; smokeError:string; ready:boolean}
w.fixture = pdfFixture
w.ready = true
document.querySelector('#run')!.addEventListener('click', async () => {
  try {
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 8
    canvas.getContext('2d')!.fillRect(0,0,8,8)
    const png = await new Promise<Blob>(resolve => canvas.toBlob(b => resolve(b!),'image/png'))
    const logoPath = await uploadLogo(owner,new File([png],'logo.png',{type:'image/png'}))
    const signedLogo = await logoUrl(logoPath)
    const sizes: number[] = []
    for (const design_key of ['clean','classic','modern'] as const) {
      const blob = await makePdf({...pdfFixture,design_key,logo_url:signedLogo})
      if (!(await blob.text()).startsWith('%PDF-')) throw new Error('Invalid PDF')
      sizes.push(blob.size)
      const frame = document.createElement('iframe'); frame.src = URL.createObjectURL(blob); frame.title = design_key; document.body.appendChild(frame)
    }
    const receiptPath = await uploadReceipt(owner,new File([await makePdf(pdfFixture)],'receipt.pdf',{type:'application/pdf'}))
    const signedReceipt = await receiptUrl(receiptPath)
    const response = await fetch(signedReceipt); if (!response.ok) throw new Error('Signed receipt blocked')
    const dataset = {name:'Clients',headers:['Name','Email'],rows:[['বাংলা গ্রাহক','test@example.com']]}
    const xlsx = await xlsxBlob([dataset]); saveBlob(xlsx,'smoke.xlsx')
    const csv = csvText(dataset); saveBlob(new Blob([csv]),'smoke.csv')
    const worker = new Worker(new URL('../../src/features/import/parse.worker.ts',import.meta.url),{type:'module'})
    const parse = (name:string,buffer:ArrayBuffer) => new Promise<unknown>((resolve,reject) => {
      worker.onmessage = e => e.data.error ? reject(new Error(e.data.error)) : resolve(e.data.sheets)
      worker.onerror = e => reject(new Error(e.message)); worker.postMessage({name,buffer},[buffer])
    })
    const csvSheets = await parse('smoke.csv',new TextEncoder().encode(csv).buffer)
    const xlsxSheets = await parse('smoke.xlsx',await xlsx.arrayBuffer()); worker.terminate()
    w.result = {sizes,logoPath,receiptPath,csvSheets,xlsxSheets}
  } catch (error) { w.smokeError = String(error) }
})
document.querySelector('#print')!.addEventListener('click', () => { void printPdf(pdfFixture).catch(e => {w.smokeError=String(e)}) })
document.querySelector('#receipt')!.addEventListener('click', () => { void exportReceipt(invoice,payment).catch(e => {w.smokeError=String(e)}) })
