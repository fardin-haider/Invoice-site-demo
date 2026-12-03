import { BusinessBrand } from './BusinessBrand'
import { NavLink } from 'react-router-dom'
import {
  LayoutDashboard,
  UsersRound,
  Package,
  FileText,
  Wallet,
  Receipt,
  Download,
  Upload,
  Settings2,
} from 'lucide-react'
const links = [
  ['/dashboard', 'Dashboard', LayoutDashboard],
  ['/clients', 'Clients', UsersRound],
  ['/products', 'Products', Package],
  ['/invoices', 'Invoices', FileText],
  ['/payments', 'Payments', Wallet],
  ['/expenses', 'Expenses', Receipt],
  ['/export', 'Export', Download],
  ['/import', 'Import', Upload],
] as const
export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <NavLink
        to="/settings"
        onClick={onNavigate}
        className="mb-12 flex items-center gap-3 px-3"
      >
        <BusinessBrand />
      </NavLink>
      <p className="mb-3 px-4 text-[10px] font-semibold tracking-[.18em] text-sidebar-foreground/40">
        WORKSPACE
      </p>
      <nav aria-label="Main navigation" className="space-y-1.5">
        {links.map(([to, label, Icon]) => (
          <NavLink
            key={to}
            to={to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `nav-link ${isActive ? 'nav-active' : ''}`
            }
          >
            <Icon className="size-[18px]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto pt-12">
        <NavLink
          to="/settings"
          onClick={onNavigate}
          className={({ isActive }) =>
            `nav-link ${isActive ? 'nav-active' : ''}`
          }
        >
          <Settings2 className="size-[18px]" />
          Settings
        </NavLink>
        <p className="mt-6 px-4 text-[10px] text-sidebar-foreground/35">
          YOUR BUSINESS, IN ORDER.
        </p>
      </div>
    </div>
  )
}
