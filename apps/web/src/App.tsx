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
import { SessionProvider, useSession } from './app/SessionProvider'
import { SignIn } from './app/SignIn'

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

/** Decides between sign-in, loading and the app for the chosen workspace. */
function Gate() {
  const { status, error, user, workspace, importedV1 } = useSession()
  const toast = useToast()
  const { t } = useT()
  useEffect(() => {
    if (importedV1) toast({ tone: 'success', title: t('Your garden came with you'), body: t('Plants and settings saved in this browser were copied into your personal workspace.') })
  }, [importedV1, toast, t])
  if (status === 'error') return <Splash message={error ?? t('Something went wrong.')} onRetry={() => window.location.reload()} />
  if (!user && status === 'signed-out') return <SignIn />
  if (status !== 'ready' || !workspace) return <Splash />
  return (
    <AppProvider key={workspace.id} workspaceId={workspace.id}>
      <Router />
    </AppProvider>
  )
}

function Splash({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  const { t } = useT()
  return (
    <div className="grid min-h-screen place-items-center bg-ivory px-4">
      <div className="text-center">
        <p className="display text-[22px] tracking-[0.14em] text-forest">VERDANT</p>
        {message
          ? <><p role="alert" className="mt-3 max-w-sm text-[14px] text-ink-2">{message}</p>
              <button onClick={onRetry} className="mt-4 h-10 rounded-[4px] bg-forest px-4 text-[13.5px] font-semibold text-lime">{t('Try again')}</button></>
          : <p className="mt-3 text-[13px] text-ink-3" aria-live="polite">{t('Loading your workspace…')}</p>}
      </div>
    </div>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <ToastProvider>
        <SessionProvider>
          <Gate />
        </SessionProvider>
      </ToastProvider>
    </I18nProvider>
  )
}
