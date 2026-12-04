import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bell, ChevronsLeft, ChevronsRight, Droplets, Gauge, Leaf, LineChart, Menu, Settings2, Sprout, SunMedium, ThermometerSun, X,
} from 'lucide-react'
import type { PageKey } from '../../domain/types'
import { useApp, useDerived } from '../../store/AppStore'
import { PlantArt } from '../viz/PlantArt'
import { locale, useT, type Lang } from '../../i18n'

export const NAV: { key: PageKey; label: string; icon: typeof Gauge }[] = [
  { key: 'overview', label: 'Overview', icon: Gauge },
  { key: 'library', label: 'Plant Library', icon: Sprout },
  { key: 'environment', label: 'Growing Environment', icon: ThermometerSun },
  { key: 'lighting', label: 'Lighting Control', icon: SunMedium },
  { key: 'irrigation', label: 'Irrigation System', icon: Droplets },
  { key: 'growth', label: 'Growth Monitoring', icon: Leaf },
  { key: 'analytics', label: 'Analytics & Reports', icon: LineChart },
  { key: 'settings', label: 'System Settings', icon: Settings2 },
]

function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="5" fill="#d5e7a1" />
        <path d="M16 26c0-7.5 2.2-12.6 8.6-15.8-1 7.4-4.2 12.6-8.6 15.8Zm0 0c0-5.4-2.1-9.4-7.4-11.4 0 5.3 3 9.2 7.4 11.4Z" fill="#142B24" />
        <rect x="6" y="5" width="20" height="2" rx="1" fill="#142B24" opacity=".85" />
      </svg>
      {!compact && <span className="display text-[23px] font-[500] tracking-[0.14em] text-ivory">VERDANT</span>}
    </div>
  )
}

function Sidebar({ page, go, collapsed, setCollapsed, mobileOpen, closeMobile }: {
  page: PageKey; go: (p: PageKey) => void; collapsed: boolean; setCollapsed: (v: boolean) => void; mobileOpen: boolean; closeMobile: () => void
}) {
  const { preset, state } = useApp()
  const { progress } = useDerived()
  const { t } = useT()
  const compact = collapsed && !mobileOpen
  return (
    <>
      {mobileOpen && <div className="anim-fade fixed inset-0 z-40 bg-forest/50 lg:hidden" onClick={closeMobile} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-forest text-sage transition-[width,transform] duration-300 ease-[var(--ease-out-quart)]
          ${compact ? 'lg:w-[76px]' : 'lg:w-[256px]'} w-[272px] ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
        aria-label={t("Main navigation")}
      >
        <div className={`flex h-16 items-center border-b border-white/8 ${compact ? 'justify-center px-0' : 'justify-between px-5'}`}>
          <Wordmark compact={compact} />
          <button className="text-sage hover:text-ivory lg:hidden" onClick={closeMobile} aria-label={t("Close menu")}><X className="size-5" /></button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-0.5">
            {NAV.map(({ key, label, icon: Icon }) => {
              const active = page === key
              return (
                <li key={key}>
                  <button
                    onClick={() => { go(key); closeMobile() }}
                    title={compact ? t(label) : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={`group relative flex h-10 w-full items-center gap-3 rounded-[4px] text-[13.5px] transition-colors
                      ${compact ? 'justify-center' : 'px-3'} ${active ? 'bg-forest-3 text-ivory' : 'hover:bg-forest-2 hover:text-ivory'}`}
                  >
                    <span className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-lime transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`} />
                    <Icon className={`size-[18px] shrink-0 ${active ? 'text-lime' : 'text-sage/80 group-hover:text-sage'}`} strokeWidth={1.75} />
                    {!compact && <span className="truncate">{t(label)}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Current crop: always visible context for every page */}
        <button
          onClick={() => { go('growth'); closeMobile() }}
          className={`mx-3 mb-3 rounded-md border border-white/8 bg-forest-2 text-left transition-colors hover:border-lime/30 ${compact ? 'p-1.5' : 'p-3'}`}
          title={compact ? t('{name}, day {d}', { name: preset.commonName, d: progress.dap }) : undefined}
        >
          <div className="flex items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded bg-forest-3">
              <PlantArt id={preset.art} tone={preset.tone} className="size-10" pot={false} />
            </div>
            {!compact && (
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-ivory">{t(preset.commonName)}</p>
                <p className="num text-[12px] text-sage">{t('Day {d}, {phase}', { d: progress.dap, phase: progress.phase.label })}</p>
              </div>
            )}
          </div>
          {!compact && (
            <div className="mt-3">
              <div className="h-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-lime transition-[width] duration-700" style={{ width: `${progress.pct}%` }} />
              </div>
              <p className="num mt-1.5 text-[11.5px] text-sage/80">{t('{p} plants in {z} zones', { p: state.cycle.plantCount, z: state.cycle.zoneIds.length })}</p>
            </div>
          )}
        </button>

        <button
          onClick={() => setCollapsed(!collapsed)}
          className="hidden h-11 items-center justify-center gap-2 border-t border-white/8 text-[12px] text-sage/80 hover:text-ivory lg:flex"
          aria-label={t(collapsed ? 'Expand sidebar' : 'Collapse sidebar')}
        >
          {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> {t('Collapse')}</>}
        </button>
      </aside>
    </>
  )
}

function Clock() {
  const [now, setNow] = useState(new Date())
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id) }, [])
  return (
    <div className="hidden items-baseline gap-2 md:flex">
      <span className="num text-[13px] font-semibold text-ink">{now.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      <span className="text-[12.5px] text-ink-3">{now.toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
    </div>
  )
}

function Connection() {
  const { live, state } = useApp()
  const { t } = useT()
  const c = live.connection
  const label = c === 'online' ? 'Simulated feed live' : c === 'offline' ? 'Gateway offline' : 'Connecting'
  const dot = c === 'online' ? 'bg-ok' : c === 'offline' ? 'bg-crit' : 'bg-warn'
  return (
    <div className="flex items-center gap-2 rounded-full border border-line bg-paper px-3 py-1.5 text-[12px]" title={t('Data source: {s}', { s: state.settings.dataSource.toUpperCase() })}>
      <span className="relative flex size-2">
        {c === 'online' && <span className={`absolute inset-0 animate-ping rounded-full ${dot} opacity-50`} />}
        <span className={`relative size-2 rounded-full ${dot}`} />
      </span>
      <span className="hidden font-medium text-ink-2 sm:inline">{t(label)}</span>
    </div>
  )
}

function Notifications() {
  const { state, dispatch } = useApp()
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const unread = state.notices.filter((n) => !n.read).length
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  const tone = { warn: 'bg-warn', success: 'bg-ok', info: 'bg-c3' }
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="relative grid size-9 place-items-center rounded-full text-ink-2 hover:bg-[#ebeae0]" aria-label={t('Notifications, {n} unread', { n: unread })} aria-expanded={open}>
        <Bell className="size-[18px]" strokeWidth={1.75} />
        {unread > 0 && <span className="num absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber px-1 text-[10px] font-bold text-forest">{unread}</span>}
      </button>
      {open && (
        <div className="anim-rise absolute right-0 top-11 z-50 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-md border border-line bg-paper shadow-[0_18px_40px_-16px_rgb(20_43_36/.35)]">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-[13px] font-semibold">{t('Notifications')}</p>
            <button className="text-[12px] font-medium text-botanical hover:underline disabled:opacity-40" disabled={!unread} onClick={() => dispatch({ type: 'notices/read' })}>{t('Mark all read')}</button>
          </div>
          <ul className="max-h-[380px] divide-y divide-line overflow-y-auto">
            {state.notices.length === 0 && <li className="px-4 py-6 text-center text-[13px] text-ink-3">{t('Nothing new. Alerts about thresholds, irrigation and lighting appear here.')}</li>}
            {state.notices.map((n) => (
              <li key={n.id} className={`flex gap-3 px-4 py-3 ${n.read ? '' : 'bg-lime-2/35'}`}>
                <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${tone[n.tone]}`} />
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-ink">{t(n.title, n.vars)}</p>
                  <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{t(n.body, n.vars)}</p>
                  <p className="mt-1 text-[11.5px] text-ink-3">{t(...timeAgo(n.at))}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Returns [template, vars] for t(). */
export function timeAgo(iso: string): [string, { n: number }] {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (m < 1) return ['Just now', { n: 0 }]
  if (m < 60) return ['{n} min ago', { n: m }]
  const h = Math.round(m / 60)
  if (h < 24) return ['{n} h ago', { n: h }]
  return ['{n} d ago', { n: Math.round(h / 24) }]
}

function LangSwitch() {
  const { lang, setLang } = useT()
  return (
    <div role="radiogroup" aria-label="Language / Bahasa" className="flex rounded-full border border-line bg-paper p-0.5 text-[11.5px] font-semibold">
      {(['en', 'id'] as Lang[]).map((l) => (
        <button key={l} role="radio" aria-checked={lang === l} onClick={() => setLang(l)} title={l === 'en' ? 'English' : 'Bahasa Indonesia'}
          className={`h-7 rounded-full px-2.5 transition-colors ${lang === l ? 'bg-forest text-lime' : 'text-ink-3 hover:text-ink'}`}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

function Profile() {
  const { state } = useApp()
  const { t } = useT()
  const initials = state.settings.operator.split(' ').map((s) => s[0]).slice(0, 2).join('')
  return (
    <div className="flex items-center gap-2.5 border-l border-line pl-3">
      <div className="grid size-9 place-items-center rounded-full bg-botanical text-[12.5px] font-semibold text-lime">{initials}</div>
      <div className="hidden leading-tight xl:block">
        <p className="text-[13px] font-semibold text-ink">{state.settings.operator}</p>
        <p className="text-[11.5px] text-ink-3">{t('Head grower')}</p>
      </div>
    </div>
  )
}

export function Shell({ page, go, children }: { page: PageKey; go: (p: PageKey) => void; children: ReactNode }) {
  const { state } = useApp()
  const { t } = useT()
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('verdant.sidebar') === '1' } catch { return false } })
  const [mobileOpen, setMobileOpen] = useState(false)
  useEffect(() => { try { localStorage.setItem('verdant.sidebar', collapsed ? '1' : '0') } catch { /* ignore */ } }, [collapsed])
  const current = NAV.find((n) => n.key === page)!
  return (
    <div className="min-h-screen">
      <Sidebar page={page} go={go} collapsed={collapsed} setCollapsed={setCollapsed} mobileOpen={mobileOpen} closeMobile={() => setMobileOpen(false)} />
      <div className={`transition-[padding] duration-300 ease-[var(--ease-out-quart)] ${collapsed ? 'lg:pl-[76px]' : 'lg:pl-[256px]'}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-ivory/92 px-4 backdrop-blur sm:px-6 lg:px-8">
          <button className="grid size-9 place-items-center rounded text-ink-2 hover:bg-[#ebeae0] lg:hidden" onClick={() => setMobileOpen(true)} aria-label={t("Open menu")}>
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[12px] text-ink-3">{state.settings.facilityName}</p>
            <p className="truncate text-[14px] font-semibold text-ink">{t(current.label)}</p>
          </div>
          <Clock />
          <LangSwitch />
          <Connection />
          <Notifications />
          <Profile />
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  )
}
