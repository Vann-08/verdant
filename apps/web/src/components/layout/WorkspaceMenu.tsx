import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Building2, Check, ChevronDown, HardDrive, LogOut, Plus, Sprout } from 'lucide-react'
import { useSession } from '../../app/SessionProvider'
import { useT } from '../../i18n'

function useOutside(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', h)
    document.addEventListener('keydown', k)
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k) }
  }, [open, close])
  return ref
}

const panel = 'anim-rise absolute z-50 top-12 w-[min(300px,calc(100vw-24px))] overflow-hidden rounded-md border border-line bg-paper shadow-[0_18px_40px_-16px_rgb(20_43_36/.35)]'

/**
 * Workspace switcher shown above the page title. Personal and organization
 * workspaces share the same app; switching reloads that workspace's data.
 */
export function WorkspaceSwitcher({ subtitle }: { subtitle: ReactNode }) {
  const { identity, workspaces, workspace, selectWorkspace, refreshWorkspaces } = useSession()
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ref = useOutside(open, () => { setOpen(false); setCreating(false) })
  const cloud = identity?.mode === 'cloud'
  const wsName = (n: string) => t(n)

  const create = async (e: FormEvent) => {
    e.preventDefault()
    if (!identity || !name.trim()) return
    setBusy(true); setError(null)
    try {
      const id = await identity.createOrganization(name.trim())
      await refreshWorkspaces()
      selectWorkspace(id)
      setOpen(false); setCreating(false); setName('')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-w-0" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu"
        className="group flex max-w-full items-center gap-1 rounded text-left" title={t('Switch workspace')}>
        <span className="truncate text-[12px] text-ink-3 group-hover:text-ink-2">
          {workspace ? wsName(workspace.name) : ''}<span className="text-ink-3/70"> · </span>{subtitle}
        </span>
        <ChevronDown className="size-3.5 shrink-0 text-ink-3" />
      </button>
      {open && (
        <div className={`${panel} left-0`} role="menu">
          <p className="border-b border-line px-4 py-2.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-ink-3">{t('Workspaces')}</p>
          <ul className="max-h-[300px] overflow-y-auto py-1">
            {workspaces.map((w) => {
              const Icon = w.kind === 'personal' ? Sprout : Building2
              const active = w.id === workspace?.id
              return (
                <li key={w.id}>
                  <button role="menuitemradio" aria-checked={active} onClick={() => { if (!active) selectWorkspace(w.id); setOpen(false) }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ivory">
                    <span className="grid size-8 shrink-0 place-items-center rounded bg-forest-2 text-lime"><Icon className="size-4" strokeWidth={1.75} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-ink">{wsName(w.name)}</span>
                      <span className="block text-[11.5px] text-ink-3">{w.kind === 'personal' ? t('Personal') : t('Organization')}</span>
                    </span>
                    {active && <Check className="size-4 text-botanical" />}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="border-t border-line p-3">
            {!cloud && (
              <p className="flex gap-2 text-[12px] leading-snug text-ink-3">
                <HardDrive className="mt-0.5 size-3.5 shrink-0" />
                {t('Local mode: data stays in this browser. Organizations and shared farms need an account.')}
              </p>
            )}
            {cloud && !creating && (
              <button onClick={() => setCreating(true)} className="flex w-full items-center gap-2 rounded px-1 py-1.5 text-[13px] font-medium text-botanical hover:bg-ivory">
                <Plus className="size-4" /> {t('Create an organization')}
              </button>
            )}
            {cloud && creating && (
              <form onSubmit={create} className="space-y-2">
                <label className="block text-[12px] font-medium text-ink-2">{t('Organization name')}
                  <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required
                    className="mt-1 h-9 w-full rounded-[4px] border border-line-2 bg-ivory px-2.5 text-[13.5px] outline-none focus:border-botanical" />
                </label>
                {error && <p role="alert" className="text-[12px] text-[#8a3a24]">{error}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setCreating(false)} className="h-8 rounded px-3 text-[12.5px] text-ink-2 hover:bg-ivory">{t('Cancel')}</button>
                  <button disabled={busy} className="h-8 rounded bg-forest px-3 text-[12.5px] font-semibold text-lime disabled:opacity-60">{busy ? t('Please wait…') : t('Create')}</button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/** Avatar with the signed-in user's name, and sign-out in cloud mode. */
export function AccountMenu({ fallbackName }: { fallbackName: string }) {
  const { identity, user } = useSession()
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const ref = useOutside(open, () => setOpen(false))
  const cloud = identity?.mode === 'cloud'
  const name = (cloud ? user?.displayName : '') || fallbackName
  const initials = name.split(/\s+/).map((s) => s.match(/\p{L}/u)?.[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?'
  return (
    <div className="relative border-l border-line pl-3" ref={ref}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-2.5 rounded text-left" aria-label={t('Account')}>
        <span className="grid size-9 place-items-center rounded-full bg-botanical text-[12.5px] font-semibold text-lime">{initials}</span>
        <span className="hidden leading-tight xl:block">
          <span className="block text-[13px] font-semibold text-ink">{name}</span>
          <span className="block text-[11.5px] text-ink-3">{cloud ? user?.email : t('Local mode')}</span>
        </span>
      </button>
      {open && (
        <div className={`${panel} right-0`} role="menu">
          <div className="border-b border-line px-4 py-3">
            <p className="text-[13.5px] font-semibold text-ink">{name}</p>
            <p className="text-[12px] text-ink-3">{cloud ? user?.email : t('Not signed in. Data stays in this browser.')}</p>
          </div>
          {cloud && (
            <button role="menuitem" onClick={() => { setOpen(false); void identity?.signOut() }}
              className="flex w-full items-center gap-2 px-4 py-3 text-[13px] text-ink-2 hover:bg-ivory">
              <LogOut className="size-4" /> {t('Sign out')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
