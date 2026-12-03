import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
export function NotFoundPage() { return <div className="grid min-h-screen place-items-center p-6 text-center"><div><p className="text-sm text-primary">404</p><h1 className="my-4 font-display text-4xl">This page isn’t here.</h1><Button asChild><Link to="/settings">Back to your workspace</Link></Button></div></div> }
