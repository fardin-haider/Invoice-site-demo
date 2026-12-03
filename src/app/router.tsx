import { ImportPage } from '@/features/import/ImportPage'
import { ExportPage } from '@/features/export/ExportPage'
import { ClientDetailPage } from '@/features/clients/ClientDetailPage'
import { TaxRatesPage } from '@/features/taxes/TaxRatesPage'
import { InvoiceForm } from '@/features/invoices/InvoiceForm'
import { InvoiceDetailPage } from '@/features/invoices/InvoiceDetailPage'
import { PublicInvoicePage } from '@/features/invoices/PublicInvoicePage'
import { createBrowserRouter, Navigate } from 'react-router-dom'
import { LoginPage } from '@/features/auth/LoginPage'
import { ProtectedRoute } from '@/features/auth/ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { ClientsPage } from '@/pages/ClientsPage'
import { ProductsPage } from '@/pages/ProductsPage'
import { InvoicesPage } from '@/pages/InvoicesPage'
import { ExpensesPage } from '@/pages/ExpensesPage'
import { PaymentsPage } from '@/pages/PaymentsPage'
export const router = createBrowserRouter([
  { path: '/public/invoices/:token', element: <PublicInvoicePage /> },
  { path: '/login', element: <LoginPage /> },
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <Navigate to="/settings" replace /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/import', element: <ImportPage /> },
          { path: '/export', element: <ExportPage /> },
          { path: '/dashboard', element: <DashboardPage /> },
          { path: '/clients/:id', element: <ClientDetailPage /> },
          { path: '/settings/taxes', element: <TaxRatesPage /> },
          { path: '/invoices/new', element: <InvoiceForm /> },
          { path: '/invoices/:id/edit', element: <InvoiceForm /> },
          { path: '/invoices/:id', element: <InvoiceDetailPage /> },
          { path: '/clients', element: <ClientsPage /> },
          { path: '/products', element: <ProductsPage /> },
          { path: '/invoices', element: <InvoicesPage /> },
          { path: '/payments', element: <PaymentsPage /> },
          { path: '/expenses', element: <ExpensesPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
])
