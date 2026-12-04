import type { ReactNode } from 'react'
import { Sprout } from 'lucide-react'
import type { GardenCycle, Place } from '../../domain/grower'
import { useGrower } from '../../store/GrowerStore'
import { useSession } from '../../app/SessionProvider'
import { toISODate } from '../../lib/horticulture'
import { useT } from '../../i18n'

export const todayISO = () => toISODate(new Date())
export const shiftISO = (iso: string, days: number) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + days); return toISODate(d) }

/** Shows loading and errors for the grower pages, then the page. */
export function GrowerGate({ children }: { children: ReactNode }) {
  const { status, error, reload } = useGrower()
  const { t } = useT()
  if (status === 'loading') return <div className="space-y-4" aria-busy="true" aria-label={t('Loading')}><div className="skeleton h-24" /><div className="skeleton h-64" /></div>
  if (status === 'error') return (
    <div className="rounded-md border border-dashed border-crit/30 bg-[#fbf3f0] p-8 text-center">
      <p className="text-[14px] font-semibold text-crit">{t("Couldn't load your garden records")}</p>
      <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-2">{t(error ?? 'Something went wrong.')}</p>
      <button className="btn btn-ghost mt-4" onClick={reload}>{t('Try again')}</button>
    </div>
  )
  return <>{children}</>
}

/** "Basil · Main" style label. */
export function useCycleLabel() {
  const { placeOf } = useGrower()
  const { t } = useT()
  return (c: GardenCycle, withPlace = true) => {
    const name = c.name || t(c.presetName)
    const p = placeOf(c)
    return withPlace && p ? `${name} · ${placeLabel(p, t)}` : name
  }
}

/** Hides the default Home / Indoor names a personal workspace starts with. */
export function placeLabel(p: Place, t: (s: string) => string) {
  const parts = [p.facilityName === 'Home' ? '' : t(p.facilityName), p.roomName === 'Indoor' ? '' : t(p.roomName), p.zoneName === 'Main' ? t('Main zone') : p.zoneName]
  return parts.filter(Boolean).join(' · ')
}

/** UI hint: may the user do this in the cycle's room? The server checks again. */
export function useCanIn() {
  const { can } = useSession()
  return (permission: Parameters<typeof can>[0], c: { facilityId: string; roomId: string }) => can(permission, { facilityId: c.facilityId, roomId: c.roomId })
}

export function NoCycles({ body }: { body: string }) {
  const { t } = useT()
  return (
    <div className="rounded-md border border-dashed border-line-2 px-6 py-12 text-center">
      <Sprout className="mx-auto size-7 text-botanical" strokeWidth={1.5} />
      <p className="display mt-2 text-[20px]">{t('No growing cycles yet')}</p>
      <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-3">{t(body)}</p>
      <a href="#/grower/cycles" className="btn btn-primary mt-4 inline-flex">{t('Start a cycle')}</a>
    </div>
  )
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`block min-w-0 ${className}`}><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{label}</span>{children}</label>
}

/** Select of active cycles; hidden behind a fixed label when there is only one. */
export function CyclePicker({ cycles, value, onChange, label }: { cycles: GardenCycle[]; value: string; onChange: (id: string) => void; label: string }) {
  const name = useCycleLabel()
  return (
    <Field label={label}>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {cycles.map((c) => <option key={c.id} value={c.id}>{name(c)}</option>)}
      </select>
    </Field>
  )
}

export const fmtWeight = (g: number, locale: string) =>
  g >= 1000 ? `${(g / 1000).toLocaleString(locale, { maximumFractionDigits: 2 })} kg` : `${Math.round(g).toLocaleString(locale)} g`
