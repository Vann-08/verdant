import { useMemo, useState } from 'react'
import { ArrowUpRight, Building2 } from 'lucide-react'
import { useGrower } from '../../store/GrowerStore'
import { PageHeader, SectionTitle, StatusMark } from '../../components/ui/primitives'
import { PlantArt } from '../../components/viz/PlantArt'
import { careList } from '../../lib/care'
import { cycleProgress, fmtDate } from '../../lib/horticulture'
import { numLocale, useT } from '../../i18n'
import { GrowerGate, placeLabel, todayISO } from '../grower/shared'
import { useStructure } from './shared'

const CONDITION_STATUS = { good: 'ok', fair: 'warn', poor: 'crit' } as const

/** Operator: every room the person can see, with what grows there and what is due. */
export function Rooms() {
  return <GrowerGate><RoomsPage /></GrowerGate>
}

function RoomsPage() {
  const { data, presetOf } = useGrower()
  const { structure, error } = useStructure()
  const { t } = useT()
  const today = todayISO()
  const due = useMemo(() => {
    const active = data.cycles.filter((c) => c.status === 'active' && presetOf(c))
    return careList(active, data.care, (c) => presetOf(c)!, today, today).filter((i) => !i.done)
  }, [data.cycles, data.care, presetOf, today])

  if (error) return <p role="alert" className="text-[13px] text-crit">{t(error)}</p>
  if (!structure) return <div className="skeleton h-64" aria-busy="true" />
  const rooms = structure.rooms
  return (
    <div className="space-y-8">
      <PageHeader title={t('Growing Rooms')} lede={t('Every room you are assigned to, with its crops and what is due today.')} />
      {rooms.length === 0 && <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t('You are not assigned to any room yet.')}</p>}
      {structure.facilities.map((f) => {
        const list = rooms.filter((r) => r.facilityId === f.id)
        if (list.length === 0) return null
        return (
          <section key={f.id} aria-label={t(f.name)}>
            <SectionTitle aside={t('{n} rooms', { n: list.length })}><span className="inline-flex items-center gap-2"><Building2 className="size-4 text-botanical" />{t(f.name)}</span></SectionTitle>
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {list.map((r) => {
                const zones = structure.zones.filter((z) => z.roomId === r.id)
                const cycles = data.cycles.filter((c) => c.roomId === r.id && c.status === 'active')
                const plants = cycles.reduce((s, c) => s + c.plantCount, 0)
                const open = due.filter((i) => cycles.some((c) => c.id === i.cycleId)).length
                const crops = [...new Set(cycles.map((c) => t(c.presetName)))]
                return (
                  <li key={r.id} className="flex flex-col rounded-md border border-line bg-paper">
                    <div className="p-5">
                      <p className="display text-[21px] leading-tight">{t(r.name)}</p>
                      <p className="mt-1 text-[12.5px] text-ink-3">{t('{z} zones · {c} active cycles · {p} plants', { z: zones.length, c: cycles.length, p: plants.toLocaleString(numLocale()) })}</p>
                      <p className="mt-3 min-h-[20px] text-[13px] text-ink-2">{crops.length ? crops.join(', ') : t('Nothing planted')}</p>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line px-5 py-3 text-[12.5px]">
                      {open ? <StatusMark status="warn" label={t('{n} tasks due today', { n: open })} /> : <StatusMark status="ok" label={t('Nothing due today')} />}
                      <a href="#/operator/zones" className="inline-flex items-center gap-1 font-medium text-botanical hover:underline">{t('Zones')} <ArrowUpRight className="size-3.5" /></a>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

/** Operator: zone by zone, what is planted and how it is doing. */
export function Zones() {
  return <GrowerGate><ZonesPage /></GrowerGate>
}

function ZonesPage() {
  const { data, presetOf } = useGrower()
  const { t } = useT()
  const roomIds = [...new Set(data.places.map((p) => p.roomId))]
  const [room, setRoom] = useState('all')
  const places = data.places.filter((p) => room === 'all' || p.roomId === room)
  const lastHealth = (cycleId: string) => data.health.filter((h) => h.cycleId === cycleId).sort((a, b) => b.observedOn.localeCompare(a.observedOn))[0]
  return (
    <div className="space-y-6">
      <PageHeader title={t('Growing Zones')} lede={t('Zone by zone: what is planted, its phase, harvest window and latest health check.')}>
        {roomIds.length > 1 && (
          <label className="flex items-center gap-2 text-[12.5px] text-ink-2">{t('Room')}
            <select className="field h-9 w-auto" value={room} onChange={(e) => setRoom(e.target.value)}>
              <option value="all">{t('All rooms')}</option>
              {roomIds.map((id) => { const p = data.places.find((x) => x.roomId === id)!; return <option key={id} value={id}>{t(p.facilityName)} · {t(p.roomName)}</option> })}
            </select>
          </label>
        )}
      </PageHeader>
      <div className="overflow-x-auto rounded-md border border-line bg-paper">
        <table className="w-full min-w-[720px] text-left text-[13px]">
          <thead className="border-b border-line text-[12px] text-ink-3">
            <tr>{['Zone', 'Crop', 'Plants', 'Phase', 'Harvest window', 'Latest check'].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{t(h)}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {places.map((z) => {
              const cycles = data.cycles.filter((c) => c.zoneId === z.zoneId && c.status === 'active')
              if (cycles.length === 0) return (
                <tr key={z.zoneId} className="text-ink-3"><td className="px-4 py-2.5 font-medium text-ink">{placeLabel(z, t)}</td><td className="px-4 py-2.5" colSpan={5}>{t('Empty')}</td></tr>
              )
              return cycles.map((c, i) => {
                const p = presetOf(c)
                const prog = p ? cycleProgress(c, p) : null
                const h = lastHealth(c.id)
                return (
                  <tr key={c.id}>
                    <td className="px-4 py-2.5 font-medium">{i === 0 ? placeLabel(z, t) : ''}</td>
                    <td className="px-4 py-2.5"><span className="flex items-center gap-2">{p && <PlantArt id={p.art} tone={p.tone} pot={false} className="size-7" />}{c.name || t(c.presetName)}</span></td>
                    <td className="num px-4 py-2.5">{c.plantCount.toLocaleString(numLocale())}</td>
                    <td className="px-4 py-2.5">{prog ? `${t(prog.phase.label)}, ${t('day {d}', { d: prog.dap })}` : '–'}</td>
                    <td className="num px-4 py-2.5">{prog ? `${fmtDate(prog.harvestStart, { day: 'numeric', month: 'short' })} – ${fmtDate(prog.harvestEnd, { day: 'numeric', month: 'short' })}` : '–'}</td>
                    <td className="px-4 py-2.5">{h ? <span className="flex items-center gap-2"><StatusMark status={CONDITION_STATUS[h.condition]} label={fmtDate(h.observedOn, { day: 'numeric', month: 'short' })} /></span> : <span className="text-ink-3">{t('None yet')}</span>}</td>
                  </tr>
                )
              })
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
