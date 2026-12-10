import { RouterProvider } from 'react-router-dom'
import { DemoBanner } from '@/components/DemoBanner'
import { Providers } from './providers'
import { router } from './router'
export function App() { return <><DemoBanner /><Providers><RouterProvider router={router} /></Providers></> }
