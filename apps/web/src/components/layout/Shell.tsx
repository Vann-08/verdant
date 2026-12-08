import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Bell, Check, ChevronDown, ChevronsLeft, ChevronsRight, MoreHorizontal, X } from 'lucide-react'
import { useApp, useDerived } from '../../store/AppStore'
import { PlantArt } from '../viz/PlantArt'
import { locale, useT, type Lang } from '../../i18n'
import { AccountMenu, WorkspaceSwitcher } from './WorkspaceMenu'
import { EXPERIENCE_ICON, EXPERIENCES, type Experience, type NavItem } from '../../app/navigation'

/** phone < 640 px: bottom tab bar · tablet 640–1023 px: icon rail · desktop: full sidebar */
type Size = 'phone' | 'tablet' | 'desktop'
function useSize(): Size {
  const get = (): Size => (typeof window === 'undefined' ? 'desktop' : window.innerWidth < 640 ? 'phone' : window.innerWidth < 1024 ? 'tablet' : 'desktop')
  const [size, setSize] = useState<Size>(get)
  useEffect(() => {
    const h = () => setSize(get())
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])
  return size
}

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

export interface NavProps {
  experience: Experience
  experiences: Experience[]
  items: NavItem[]
  active: string
  onNavigate: (item: string) => void
  onSwitch: (e: Experience) => void
}

/** Lists the experiences this person holds. Hidden when they hold only one. */
function RoleSwitcher({ experience, experiences, onSwitch, compact, tone = 'dark' }: Pick<NavProps, 'experience' | 'experiences' | 'onSwitch'> & { compact?: boolean; tone?: 'dark' | 'light' }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  const meta = EXPERIENCES.find((e) => e.key === experience)!
  const Icon = EXPERIENCE_ICON[experience]
  const many = experiences.length > 1
  const dark = tone === 'dark'
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => many && setOpen(!open)} aria-haspopup={many ? 'menu' : undefined} aria-expanded={many ? open : undefined}
        title={compact ? t(meta.label) : t('Switch role')} disabled={!many}
        className={`flex w-full items-center gap-2.5 rounded-[4px] text-left transition-colors disabled:cursor-default ${compact ? 'h-10 justify-center' : 'px-3 py-2'}
          ${dark ? 'border border-white/10 bg-forest-2 text-ivory enabled:hover:border-lime/30' : 'border border-line bg-paper text-ink enabled:hover:border-line-2'}`}>
        <Icon className={`size-4 shrink-0 ${dark ? 'text-lime' : 'text-botanical'}`} strokeWidth={1.75} />
        {!compact && (
          <span className="min-w-0 flex-1">
            <span className={`block text-[11px] ${dark ? 'text-sage/80' : 'text-ink-3'}`}>{t('Viewing as')}</span>
            <span className="block truncate text-[13.5px] font-semibold">{t(meta.label)}</span>
          </span>
        )}
        {!compact && many && <ChevronDown className={`size-4 shrink-0 ${dark ? 'text-sage' : 'text-ink-3'}`} />}
      </button>
      {open && (
        <div role="menu" className={`anim-rise absolute z-[60] mt-1.5 w-[260px] overflow-hidden rounded-md border border-line bg-paper py-1 text-ink shadow-[0_18px_40px_-16px_rgb(20_43_36/.35)] ${compact ? 'left-full top-0 ml-2 mt-0' : 'left-0'}`}>
          {experiences.map((k) => {
            const m = EXPERIENCES.find((e) => e.key === k)!
            const I = EXPERIENCE_ICON[k]
            return (
              <button key={k} role="menuitemradio" aria-checked={k === experience} onClick={() => { setOpen(false); onSwitch(k) }}
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left hover:bg-ivory">
                <span className="grid size-8 shrink-0 place-items-center rounded bg-forest-2 text-lime"><I className="size-4" strokeWidth={1.75} /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-medium">{t(m.label)}</span>
                  <span className="block text-[11.5px] text-ink-3">{t(m.blurb)}</span>
                </span>
                {k === experience && <Check className="size-4 text-botanical" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Sidebar({ nav, compact, open, size, collapsed, setCollapsed, close }: {
  nav: NavProps; compact: boolean; open: boolean; size: Size; collapsed: boolean; setCollapsed: (v: boolean) => void; close: () => void
}) {
  const { preset, state } = useApp()
  const { progress } = useDerived()
  const { t } = useT()
  const width = open ? 'w-[280px]' : size === 'phone' ? 'w-[280px]' : compact ? 'w-[76px]' : 'w-[256px]'
  const hidden = size === 'phone' && !open
  const growItem = nav.items.find((i) => i.view.kind === 'page' && i.view.page === 'growth')
  return (
    <>
      {open && <div className="anim-fade fixed inset-0 z-40 bg-forest/50" onClick={close} />}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex flex-col bg-forest text-sage transition-[width,transform] duration-300 ease-[var(--ease-out-quart)] ${width} ${hidden ? '-translate-x-full' : 'translate-x-0'}`}
        aria-label={t('Main navigation')} inert={hidden || undefined}
      >
        <div className={`flex h-16 shrink-0 items-center border-b border-white/8 ${compact ? 'justify-center px-0' : 'justify-between px-5'}`}>
          <Wordmark compact={compact} />
          {open && <button className="text-sage hover:text-ivory" onClick={close} aria-label={t('Close menu')}><X className="size-5" /></button>}
        </div>

        <div className="px-3 pt-4">
          <RoleSwitcher experience={nav.experience} experiences={nav.experiences} onSwitch={(e) => { nav.onSwitch(e); close() }} compact={compact} />
        </div>

        <nav className="scrollbar-none flex-1 overflow-y-auto px-3 py-3 [@media(max-height:820px)]:py-2">
          <ul className="space-y-0.5">
            {nav.items.map(({ key, label, icon: Icon, view }) => {
              const active = nav.active === key
              return (
                <li key={key}>
                  <button
                    onClick={() => { nav.onNavigate(key); close() }}
                    title={compact ? t(label) : undefined}
                    aria-current={active ? 'page' : undefined}
                    className={`group relative flex h-10 w-full items-center [@media(max-height:820px)]:h-9 [@media(max-height:700px)]:h-8 gap-3 rounded-[4px] text-[13.5px] transition-colors
                      ${compact ? 'justify-center' : 'px-3'} ${active ? 'bg-forest-3 text-ivory' : 'hover:bg-forest-2 hover:text-ivory'}`}
                  >
                    <span className={`absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-lime transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`} />
                    <Icon className={`size-[18px] shrink-0 ${active ? 'text-lime' : 'text-sage/80 group-hover:text-sage'}`} strokeWidth={1.75} />
                    {!compact && <span className="min-w-0 flex-1 truncate text-left">{t(label)}</span>}
                    {!compact && view.kind === 'planned' && <span className="rounded-[3px] border border-white/10 px-1.5 text-[10.5px] text-sage/70">{view.phase ? t('Phase {n}', { n: view.phase }) : t('Planned')}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* Current crop: always visible context, when this role has a crop page */}
        {growItem && (
          <button
            onClick={() => { nav.onNavigate(growItem.key); close() }}
            className={`mx-3 mb-3 rounded-md border border-white/8 bg-forest-2 text-left [@media(max-height:760px)]:hidden transition-colors hover:border-lime/30 ${compact ? 'p-1.5' : 'p-3'}`}
            title={compact ? t('{name}, day {d}', { name: preset.commonName, d: progress.dap }) : undefined}
          >
            <div className="flex items-center gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded bg-forest-3">
                <PlantArt id={preset.art} tone={preset.tone} className="size-10" pot={false} />
              </div>
              {!compact && (
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-ivory">{t(preset.commonName)}</p>
                  <p className="num text-[12px] text-sage">{state.cycles.length ? t('Day {d}, {phase}', { d: progress.dap, phase: progress.phase.label }) : t('Nothing planted')}</p>
                </div>
              )}
            </div>
            {!compact && (
              <div className="mt-3">
                <div className="h-1 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full rounded-full bg-lime transition-[width] duration-700" style={{ width: `${progress.pct}%` }} />
                </div>
                <p className="num mt-1.5 text-[11.5px] text-sage/80">{t(state.cycles.length > 1 ? '{p} plants in {z} zones, {c} crops' : '{p} plants in {z} zones', { p: state.cycles.reduce((n, c) => n + c.plantCount, 0), z: state.cycles.reduce((n, c) => n + c.zoneIds.length, 0), c: state.cycles.length })}</p>
              </div>
            )}
          </button>
        )}

        {size === 'desktop' && !open && (
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="flex h-11 shrink-0 items-center justify-center gap-2 border-t border-white/8 text-[12px] text-sage/80 hover:text-ivory"
            aria-label={t(collapsed ? 'Expand sidebar' : 'Collapse sidebar')}
          >
            {collapsed ? <ChevronsRight className="size-4" /> : <><ChevronsLeft className="size-4" /> {t('Collapse')}</>}
          </button>
        )}
        {size === 'tablet' && !open && (
          <button onClick={() => setCollapsed(false)} className="flex h-11 shrink-0 items-center justify-center border-t border-white/8 text-sage/80 hover:text-ivory" aria-label={t('Expand sidebar')}>
            <ChevronsRight className="size-4" />
          </button>
        )}
      </aside>
    </>
  )
}

/** Phone: four main screens of the role plus More, which opens the full menu. */
function TabBar({ nav, onMore }: { nav: NavProps; onMore: () => void }) {
  const { t } = useT()
  const tabs = nav.items.filter((i) => i.tab).slice(0, 4)
  const activeInTabs = tabs.some((i) => i.key === nav.active)
  const cell = 'flex min-h-[56px] flex-1 flex-col items-center justify-start gap-1 px-0.5 pb-1.5 pt-2 text-[10.5px] font-medium leading-tight'
  return (
    <nav aria-label={t('Main screens')} className="fixed inset-x-0 bottom-0 z-40 border-t border-white/8 bg-forest pb-[env(safe-area-inset-bottom,0px)]">
      <ul className="flex">
        {tabs.map(({ key, label, icon: Icon }) => {
          const active = nav.active === key
          return (
            <li key={key} className="flex min-w-0 flex-1">
              <button onClick={() => nav.onNavigate(key)} aria-current={active ? 'page' : undefined} className={`${cell} ${active ? 'text-lime' : 'text-sage/80'}`}>
                <Icon className="size-5" strokeWidth={1.75} />
                <span className="line-clamp-2 text-center">{t(label)}</span>
              </button>
            </li>
          )
        })}
        <li className="flex min-w-0 flex-1">
          <button onClick={onMore} className={`${cell} ${activeInTabs ? 'text-sage/80' : 'text-lime'}`} aria-label={t('More screens')}>
            <MoreHorizontal className="size-5" strokeWidth={1.75} />
            <span>{t('More')}</span>
          </button>
        </li>
      </ul>
    </nav>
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

export function Shell({ nav, title, children }: { nav: NavProps; title: string; children: ReactNode }) {
  const { state } = useApp()
  const { t } = useT()
  const size = useSize()
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem('verdant.sidebar') === '1' } catch { return false } })
  const [open, setOpen] = useState(false) // tablet: rail expanded over content · phone: More drawer
  useEffect(() => { try { localStorage.setItem('verdant.sidebar', collapsed ? '1' : '0') } catch { /* ignore */ } }, [collapsed])
  useEffect(() => { setOpen(false) }, [size])
  // On a tablet the rail's expand button opens the full menu over the content instead.
  const setCollapsedFor = (v: boolean) => { if (size === 'tablet') setOpen(!v); else setCollapsed(v) }
  const compact = !open && (size === 'tablet' || (size === 'desktop' && collapsed))
  const pad = size === 'phone' ? '' : size === 'tablet' ? 'pl-[76px]' : collapsed ? 'pl-[76px]' : 'pl-[256px]'
  return (
    <div className="min-h-screen">
      <Sidebar nav={nav} compact={compact} open={open} size={size} collapsed={collapsed} setCollapsed={setCollapsedFor} close={() => setOpen(false)} />
      <div className={`transition-[padding] duration-300 ease-[var(--ease-out-quart)] ${pad} ${size === 'phone' ? 'pb-[calc(64px+env(safe-area-inset-bottom,0px))]' : ''}`}>
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-ivory/92 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="min-w-0 flex-1">
            <WorkspaceSwitcher subtitle={state.settings.facilityName} />
            <p className="truncate text-[14px] font-semibold text-ink">{t(title)}</p>
          </div>
          <Clock />
          <LangSwitch />
          <Connection />
          <Notifications />
          <AccountMenu fallbackName={state.settings.operator} />
        </header>
        <main className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
      {size === 'phone' && <TabBar nav={nav} onMore={() => setOpen(true)} />}
    </div>
  )
}
