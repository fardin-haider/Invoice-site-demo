import { PageHeader } from '@/components/Records'
import { PaymentManager } from '@/features/payments/PaymentManager'
export function PaymentsPage() {
  return (
    <>
      <PageHeader
        title="Payments"
        description="Receipts, refunds and balances, in one place."
      />
      <PaymentManager />
    </>
  )
}
