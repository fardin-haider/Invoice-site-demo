import { RouterProvider } from 'react-router-dom'
import { SampleDataFooter } from '@/components/SampleDataFooter'
import { Providers } from './providers'
import { router } from './router'
export function App() { return <><Providers><RouterProvider router={router} /></Providers><SampleDataFooter /></> }
