import { useCallback, useEffect, useState } from 'react'
import type { PageKey } from './domain/types'
import { AppProvider, useApp } from './store/AppStore'
import { ToastProvider, useToast } from './components/ui/Toast'
import { Shell, type NavProps } from './components/layout/Shell'
import { itemForPage, NAVIGATION, parseHash, toHash, type Experience, type NavItem, type View } from './app/navigation'
import { PlannedPage } from './app/PlannedPage'
import { PermissionsMatrix } from './app/PermissionsMatrix'
import { GrowerProvider } from './store/GrowerStore'
import { RackLayoutPage } from './pages/settings/RackLayout'
import { ActuatorsPage, SensorsPage } from './pages/settings/RackDevices'
import GrowerCycles from './pages/grower/Cycles'
import GrowerCare from './pages/grower/Care'
import GrowerHealth from './pages/grower/Health'
import GrowerHarvest from './pages/grower/Harvest'
import { Rooms, Zones } from './pages/ops/RoomsZones'
import { Activities, HarvestRecords } from './pages/ops/Activities'
import { Business, HarvestForecast, Resources } from './pages/ops/ManagerInsights'
import { Facilities, People, Reports } from './pages/ops/ManagerAdmin'
import { MqttMonitoring, TechnicalOverview } from './pages/eng/Overview'
import Devices from './pages/eng/Devices'
import Automation from './pages/eng/Automation'
import Calibration from './pages/eng/Calibration'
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

function StorageWatcher() {
  const { storageError } = useApp()
  const toast = useToast()
  const { t } = useT()
  useEffect(() => { if (storageError) toast({ tone: 'error', title: t('Changes not saved'), body: t(storageError) }) }, [storageError, toast, t])
  return null
}

const LAST_EXP = 'verdant.experience'

/**
 * Routes are #/<experience>/<screen>. Guards: an experience the person does
 * not hold, or a screen they lack the permission for, falls back to one they
 * can open. v1 links (#overview, #lighting...) land on the same page in the
 * person's current role. The server still checks every action.
 */
function Router() {
  const { experiences, holds } = useSession()
  const { t } = useT()
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const h = () => { setHash(window.location.hash); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', h)
    return () => window.removeEventListener('hashchange', h)
  }, [])

  const visible = useCallback((e: Experience) => NAVIGATION[e].filter((i) => !i.permission || holds(i.permission)), [holds])
  const preferred = (): Experience => {
    let last: string | null = null
    try { last = localStorage.getItem(LAST_EXP) } catch { /* ignore */ }
    return experiences.find((e) => e === last) ?? experiences[0]
  }

  // Resolve the address to something this person may open.
  const parsed = parseHash(hash)
  let experience: Experience = parsed.experience && experiences.includes(parsed.experience) ? parsed.experience : preferred()
  let item: NavItem | undefined
  if (parsed.legacy) {
    const p = parsed.legacy as PageKey
    const home = [experience, ...experiences.filter((e) => e !== experience)].find((e) => visible(e).some((i) => i.view.kind === 'page' && i.view.page === p))
    if (home) { experience = home; item = visible(home).find((i) => i.view.kind === 'page' && i.view.page === p) }
  } else if (parsed.experience === experience) {
    item = visible(experience).find((i) => i.key === parsed.item)
  }
  item ??= visible(experience)[0]
  const target = item ? toHash({ experience, item: item.key }) : ''

  useEffect(() => {
    if (target && window.location.hash !== target) window.history.replaceState(null, '', target)
    try { localStorage.setItem(LAST_EXP, experience) } catch { /* ignore */ }
  }, [target, experience])
  useEffect(() => { if (item) document.title = `${t(item.label)} | VERDANT` }, [item, t])

  const navigate = (e: Experience, key: string) => { window.location.hash = toHash({ experience: e, item: key }) }
  // Pages written for v1 ask for another page by its v1 name.
  const go = (p: PageKey) => {
    const e = [experience, ...experiences.filter((x) => x !== experience)].find((x) => visible(x).some((i) => i.view.kind === 'page' && i.view.page === p))
    const i = e && itemForPage(e, p)
    if (e && i) navigate(e, i.key)
  }

  if (!item) return <Splash message={t('Your role in this workspace has no screens yet.')} onRetry={() => window.location.reload()} />
  const nav: NavProps = {
    experience, experiences, items: visible(experience), active: item.key,
    onNavigate: (k) => navigate(experience, k),
    onSwitch: (e) => navigate(e, visible(e)[0]?.key ?? ''),
  }
  return (
    <Shell nav={nav} title={item.label}>
      <StorageWatcher />
      <div key={`${experience}/${item.key}`} className="anim-fade"><ViewFor view={item.view} item={item} go={go} /></div>
    </Shell>
  )
}

function ViewFor({ view, item, go }: { view: View; item: NavItem; go: (p: PageKey) => void }) {
  if (view.kind === 'planned') return <PlannedPage item={item} phase={view.phase} summary={view.summary} />
  if (view.kind === 'role-page') {
    switch (view.page) {
      case 'permissions-matrix': return <PermissionsMatrix />
      case 'rack-layout': return <RackLayoutPage />
      case 'room-sensors': return <SensorsPage />
      case 'room-actuators': return <ActuatorsPage />
      case 'grower-cycles': return <GrowerCycles />
      case 'grower-care': return <GrowerCare />
      case 'grower-health': return <GrowerHealth />
      case 'grower-harvest': return <GrowerHarvest />
      case 'ops-rooms': return <Rooms />
      case 'ops-zones': return <Zones />
      case 'ops-activities': return <Activities />
      case 'ops-harvests': return <HarvestRecords />
      case 'mgr-business': return <Business />
      case 'mgr-facilities': return <Facilities />
      case 'mgr-forecast': return <HarvestForecast />
      case 'mgr-resources': return <Resources />
      case 'mgr-people': return <People />
      case 'mgr-reports': return <Reports />
      case 'eng-technical': return <TechnicalOverview />
      case 'eng-devices': return <Devices />
      case 'eng-automation': return <Automation />
      case 'eng-mqtt': return <MqttMonitoring />
      case 'eng-calibration': return <Calibration />
    }
  }
  switch (view.page) {
    case 'overview': return <Overview go={go} />
    case 'library': return <Library go={go} />
    case 'environment': return <Environment />
    case 'lighting': return <Lighting mode={view.mode} />
    case 'irrigation': return <Irrigation mode={view.mode} />
    case 'growth': return <Growth />
    case 'analytics': return <Analytics />
    case 'settings': return <SettingsPage />
  }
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
      <GrowerProvider workspaceId={workspace.id}>
        <Router />
      </GrowerProvider>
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
