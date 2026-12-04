import { useEffect, useState } from 'react'
import type { PageKey } from './domain/types'
import { AppProvider, useApp } from './store/AppStore'
import { ToastProvider, useToast } from './components/ui/Toast'
import { NAV, Shell } from './components/layout/Shell'
import Overview from './pages/Overview'
import Library from './pages/Library'
import Environment from './pages/Environment'
import Lighting from './pages/Lighting'
import Irrigation from './pages/Irrigation'
import Growth from './pages/Growth'
import Analytics from './pages/Analytics'
import SettingsPage from './pages/Settings'
import { I18nProvider, useT } from './i18n'

const readHash = (): PageKey => {
  const k = window.location.hash.replace(/^#\/?/, '') as PageKey
  return NAV.some((n) => n.key === k) ? k : 'overview'
}

function StorageWatcher() {
  const { storageError } = useApp()
  const toast = useToast()
  const { t } = useT()
  useEffect(() => { if (storageError) toast({ tone: 'error', title: t('Changes not saved'), body: t(storageError) }) }, [storageError, toast, t])
  return null
}

function Router() {
  const [page, setPage] = useState<PageKey>(readHash)
  const { t } = useT()
  useEffect(() => {
    const h = () => { setPage(readHash()); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])
  useEffect(() => { document.title = `${t(NAV.find((n) => n.key === page)!.label)} | VERDANT` }, [page, t])
  const go = (p: PageKey) => { window.location.hash = p }
  const pages: Record<PageKey, React.ReactNode> = {
    overview: <Overview go={go} />,
    library: <Library go={go} />,
    environment: <Environment />,
    lighting: <Lighting />,
    irrigation: <Irrigation />,
    growth: <Growth />,
    analytics: <Analytics />,
    settings: <SettingsPage />,
  }
  return (
    <Shell page={page} go={go}>
      <StorageWatcher />
      <div key={page} className="anim-fade">{pages[page]}</div>
    </Shell>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <AppProvider>
          <Router />
        </AppProvider>
      </ToastProvider>
    </I18nProvider>
  )
}
