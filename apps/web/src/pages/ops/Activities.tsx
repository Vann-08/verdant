import { useMemo, useState } from 'react'
import { ClipboardCheck, HeartPulse, Sprout, Wheat, type LucideIcon } from 'lucide-react'
import { useGrower } from '../../store/GrowerStore'
import { PageHeader, SectionTitle } from '../../components/ui/primitives'
import { careList } from '../../lib/care'
import { fmtDate } from '../../lib/horticulture'
import { numLocale, useT } from '../../i18n'
import { CareGroup } from '../grower/Care'
import { Forecast, RecordForm } from '../grower/Harvest'
import { fmtWeight, GrowerGate, NoCycles, placeLabel, shiftISO, todayISO, useCycleLabel } from '../grower/shared'
import { isoDaysAgo, useWho } from './shared'

/** Operator: the shift's tasks grouped by room, and a log of what was done where. */
export function Activities() {
  return <GrowerGate><ActivitiesPage /></GrowerGate>
}

const KIND: Record<string, string> = { water: 'watering', feed: 'feeding', light: 'light change', check: 'check-up', harvest: 'harvest' }

interface LogItem { at: string; day: string; icon: LucideIcon; text: string; vars: Record<string, string | number>; cycleId: string; who?: string | null }

function ActivitiesPage() {
  const { data, presetOf, placeOf } = useGrower()
  const { t } = useT()
  const who = useWho()
  const label = useCycleLabel()
  const today = todayISO()
  const active = useMemo(() => data.cycles.filter((c) => c.status === 'active'), [data.cycles])
  const items = useMemo(
    () => careList(active.filter((c) => presetOf(c)), data.care, (c) => presetOf(c)!, shiftISO(today, -3), today),
    [active, data.care, presetOf, today],
  ).filter((i) => i.due === today || !i.done)

  const rooms = [...new Set(active.map((c) => c.roomId))]
  const log = useMemo(() => {
    const since = isoDaysAgo(7)
    const out: LogItem[] = []
    for (const r of data.care) if (r.doneAt && r.doneAt.slice(0, 10) >= since) out.push({ at: r.doneAt, day: r.doneAt.slice(0, 10), icon: ClipboardCheck, text: r.taskKey === 'custom' ? 'Completed “{task}”' : 'Completed a {kind} reminder', vars: { task: r.title ?? '', kind: t(KIND[r.taskKey.split(':')[0]] ?? 'care') }, cycleId: r.cycleId, who: r.doneBy })
    for (const h of data.health) if (h.observedOn >= since) out.push({ at: h.createdAt, day: h.observedOn, icon: HeartPulse, text: 'Health check: {c}', vars: { c: t(h.condition === 'good' ? 'Healthy' : h.condition === 'fair' ? 'Needs attention' : 'Unwell') }, cycleId: h.cycleId, who: h.recordedBy })
    for (const h of data.harvests) if (h.harvestedOn >= since) out.push({ at: h.createdAt, day: h.harvestedOn, icon: Wheat, text: 'Harvested {w}', vars: { w: fmtWeight(h.weightG, numLocale()) }, cycleId: h.cycleId, who: h.recordedBy })
    for (const c of data.cycles) if (c.createdAt.slice(0, 10) >= since) out.push({ at: c.createdAt, day: c.createdAt.slice(0, 10), icon: Sprout, text: 'Started a cycle of {n} plants', vars: { n: c.plantCount }, cycleId: c.id, who: c.createdBy })
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40)
  }, [data, t])

  if (active.length === 0) return <div><PageHeader title={t('Daily Activities')} /><NoCycles body="Shift tasks appear here once a cycle is growing in a room you are assigned to." /></div>
  return (
    <div className="space-y-8">
      <PageHeader title={t('Daily Activities')} lede={t('Today’s tasks room by room, and a log of what the team did this week.')} />
      <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
        <div className="min-w-0 space-y-8 xl:col-span-7">
          {rooms.map((roomId) => {
            const inRoom = items.filter((i) => data.cycles.find((c) => c.id === i.cycleId)?.roomId === roomId)
            const place = placeOf(active.find((c) => c.roomId === roomId)!)
            const name = place ? [t(place.facilityName), t(place.roomName)].join(' · ') : ''
            return <CareGroup key={roomId} id={`room-${roomId}`} title={name} aside={t('{n} open', { n: inRoom.filter((i) => !i.done).length })} items={inRoom} empty={t('Nothing due today.')} showDate />
          })}
        </div>
        <section aria-labelledby="log-h" className="min-w-0 xl:col-span-5">
          <SectionTitle id="log-h" aside={t('Last 7 days')}>{t('Activity log')}</SectionTitle>
          {log.length === 0 ? <p className="border-y border-line py-5 text-[13px] text-ink-3">{t('Nothing recorded this week.')}</p> : (
            <ol className="divide-y divide-line rounded-md border border-line bg-paper">
              {log.map((l, i) => {
                const c = data.cycles.find((x) => x.id === l.cycleId)
                const p = c && placeOf(c)
                return (
                  <li key={i} className="flex gap-3 px-4 py-3">
                    <l.icon className="mt-0.5 size-4 shrink-0 text-botanical" strokeWidth={1.75} />
                    <div className="min-w-0">
                      <p className="text-[13px]"><b className="font-semibold">{who(data.names, l.who)}</b> {t(l.text, l.vars).replace(/^./, (x) => x.toLowerCase())}</p>
                      <p className="text-[12px] text-ink-3">{c ? label(c, false) : ''}{p ? ` · ${placeLabel(p, t)}` : ''} · {fmtDate(l.day, { weekday: 'short', day: 'numeric', month: 'short' })}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  )
}

/** Operator: harvests per zone and crop, with who recorded them. */
export function HarvestRecords() {
  return <GrowerGate><HarvestRecordsPage /></GrowerGate>
}

function HarvestRecordsPage() {
  const { data, placeOf } = useGrower()
  const { t } = useT()
  const who = useWho()
  const label = useCycleLabel()
  const months = [...new Set(data.harvests.map((h) => h.harvestedOn.slice(0, 7)))].sort().reverse()
  const [month, setMonth] = useState('all')
  const rows = data.harvests.filter((h) => month === 'all' || h.harvestedOn.startsWith(month)).sort((a, b) => b.harvestedOn.localeCompare(a.harvestedOn))
  const total = rows.reduce((s, h) => s + h.weightG, 0)
  const hasActive = data.cycles.some((c) => c.status === 'active')
  return (
    <div className="space-y-8">
      <PageHeader title={t('Harvest Records')} lede={t('Harvests per zone and crop with weight, grade and who recorded them.')}>
        {months.length > 0 && (
          <label className="flex items-center gap-2 text-[12.5px] text-ink-2">{t('Month')}
            <select className="field h-9 w-auto" value={month} onChange={(e) => setMonth(e.target.value)}>
              <option value="all">{t('All')}</option>
              {months.map((m) => <option key={m} value={m}>{fmtDate(m + '-01', { month: 'long', year: 'numeric' })}</option>)}
            </select>
          </label>
        )}
      </PageHeader>
      {hasActive && <Forecast />}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {hasActive && <div className="xl:col-span-4"><RecordForm /></div>}
        <div className={`min-w-0 ${hasActive ? 'xl:col-span-8' : 'xl:col-span-12'}`}>
          <SectionTitle aside={t('{n} records, {w}', { n: rows.length, w: fmtWeight(total, numLocale()) })}>{t('Records')}</SectionTitle>
          <div className="overflow-x-auto rounded-md border border-line bg-paper">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="border-b border-line text-[12px] text-ink-3">
                <tr>{['Date', 'Crop', 'Zone', 'Weight', 'Grade', 'Recorded by'].map((h) => <th key={h} className={`px-4 py-2.5 font-medium ${h === 'Weight' ? 'text-right' : ''}`}>{t(h)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-3">{t('Nothing harvested yet.')}</td></tr>}
                {rows.map((h) => {
                  const c = data.cycles.find((x) => x.id === h.cycleId)
                  const p = c && placeOf(c)
                  return (
                    <tr key={h.id}>
                      <td className="num px-4 py-2.5">{fmtDate(h.harvestedOn)}</td>
                      <td className="px-4 py-2.5">{c ? label(c, false) : ''}</td>
                      <td className="px-4 py-2.5">{p ? placeLabel(p, t) : ''}</td>
                      <td className="num px-4 py-2.5 text-right font-semibold">{fmtWeight(h.weightG, numLocale())}</td>
                      <td className="px-4 py-2.5">{t(h.grade === 'premium' ? 'Premium' : h.grade === 'standard' ? 'Standard' : 'Not sellable')}</td>
                      <td className="px-4 py-2.5">{who(data.names, h.recordedBy)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}
