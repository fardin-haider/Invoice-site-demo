import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Moon, Sun } from 'lucide-react'
import { Button } from './ui/button'
const ThemeContext = createContext({ dark: false, toggle: () => {} })
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(() => {
    try { const theme = localStorage.getItem('invoice-demo-theme'); return theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches } catch { return false }
  })
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try { localStorage.setItem('invoice-demo-theme', dark ? 'dark' : 'light') } catch { /* Storage can be unavailable in private browsing. */ }
  }, [dark])
  return <ThemeContext.Provider value={{ dark, toggle: () => setDark(v => !v) }}>{children}</ThemeContext.Provider>
}
export function ThemeToggle() {
  const { dark, toggle } = useContext(ThemeContext)
  return <Button type="button" variant="ghost" size="icon" onClick={toggle} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}>{dark ? <Sun /> : <Moon />}</Button>
}
