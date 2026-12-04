import { useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import type { GardenCycle, Grade, HarvestRecord } from '../../domain/grower'
import { useGrower } from '../../store/GrowerStore'
import { Confirm, PageHeader, Segmented, SectionTitle, SourceTag } from '../../components/ui/primitives'
import { PlantArt } from '../../components/viz/PlantArt'
import { useToast } from '../../components/ui/Toast'
import { cycleProgress, fmtDate, toISODate } from '../../lib/horticulture'
import { numLocale, useT } from '../../i18n'
import { CyclePicker, Field, fmtWeight, GrowerGate, NoCycles, todayISO, useCanIn, useCycleLabel } from './shared'

const GRADE_LABEL: Record<Grade, string> = { premium: 'Premium', standard: 'Standard', reject: 'Not sellable' }

export default function Harvest() {
  return <GrowerGate><HarvestPage /></GrowerGate>
}

function HarvestPage() {
  const { data } = useGrower()
  const { t } = useT()
  const total = data.harvests.reduce((s, h) => s + h.weightG, 0)
  const month = toISODate(new Date()).slice(0, 7)
  const thisMonth = data.harvests.filter((h) => h.harvestedOn.startsWith(month)).reduce((s, h) => s + h.weightG, 0)
  const hasActive = data.cycles.some((c) => c.status === 'active')

  if (data.cycles.length === 0) return (
    <div>
      <PageHeader title={t('Harvest')} />
      <NoCycles body="Harvest forecasts come from each cycle's planting date and plant preset." />
    </div>
  )
  return (
    <div className="space-y-8">
      <PageHeader title={t('Harvest')} lede={t('When each crop will be ready, and what you have picked so far.')} />
      <dl className="grid grid-cols-2 border-y border-line sm:grid-cols-3">
        <div className="py-4 pr-4"><dt className="k">{t('Harvested in total')}</dt><dd className="display num mt-1 text-[24px]">{fmtWeight(total, numLocale())}</dd></div>
        <div className="border-l border-line py-4 pl-4"><dt className="k">{t('This month')}</dt><dd className="display num mt-1 text-[24px]">{fmtWeight(thisMonth, numLocale())}</dd></div>
        <div className="col-span-2 border-t border-line py-4 sm:col-span-1 sm:border-l sm:border-t-0 sm:pl-4"><dt className="k">{t('Harvest records')}</dt><dd className="display num mt-1 text-[24px]">{data.harvests.length}</dd></div>
      </dl>
      {hasActive && <Forecast />}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {hasActive && <div className="xl:col-span-5"><RecordForm /></div>}
        <div className={`min-w-0 ${hasActive ? 'xl:col-span-7' : 'xl:col-span-12'}`}><Records /></div>
      </section>
    </div>
  )
}

export function Forecast() {
  const { data, presetOf } = useGrower()
  const { t } = useT()
  const label = useCycleLabel()
  const rows = data.cycles.filter((c) => c.status === 'active').flatMap((c) => {
    const p = presetOf(c)
    if (!p) return []
    return [{ c, p, prog: cycleProgress(c, p) }]
  }).sort((a, b) => a.prog.harvestStart.getTime() - b.prog.harvestStart.getTime())
  return (
    <section aria-labelledby="fc-h">
      <SectionTitle id="fc-h" aside={<SourceTag kind="calculated" />}>{t('Harvest forecast')}</SectionTitle>
      <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-paper">
        {rows.map(({ c, p, prog }) => {
          const ready = prog.daysToHarvest === 0 && !prog.notStarted
          const late = new Date() > prog.harvestEnd
          return (
            <li key={c.id} className="flex items-center gap-4 px-4 py-3">
              <PlantArt id={p.art} tone={p.tone} growth={Math.max(0.15, prog.pct / 100)} pot={false} className="size-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold">{label(c)}</p>
                <p className="num text-[12px] text-ink-3">{fmtDate(prog.harvestStart, { day: 'numeric', month: 'short' })} – {fmtDate(prog.harvestEnd, { day: 'numeric', month: 'short' })} · {t('about {w}', { w: fmtWeight(c.plantCount * p.yieldPerPlantG, numLocale()) })}</p>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${late ? 'bg-[#fbf3f0] text-crit' : ready ? 'bg-lime/40 text-forest' : 'bg-ivory text-ink-2'}`}>
                {late ? t('Window passed') : ready ? t('Ready now') : t('in {n} days', { n: prog.daysToHarvest })}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/**
 * Records a harvest. On the Harvest pages the person picks the cycle. Given
 * `finish`, it is the last step of "Mark harvested" on one cycle: the final
 * pick is recorded and the cycle closes in the same go.
 */
export function RecordForm({ finish, onDone }: { finish?: GardenCycle; onDone?: () => void } = {}) {
  const { data, addHarvest, endCycle, presetOf } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const canIn = useCanIn()
  const label = useCycleLabel()
  const expectedG = finish ? finish.plantCount * (presetOf(finish)?.yieldPerPlantG ?? 0) : 0
  const cycles = finish ? [finish] : data.cycles.filter((c) => c.status === 'active' && canIn('harvest.record', c))
  const [cycleId, setCycleId] = useState(cycles[0]?.id ?? '')
  const [date, setDate] = useState(todayISO())
  const [weight, setWeight] = useState('')
  const [unit, setUnit] = useState<'g' | 'kg'>(expectedG >= 2000 ? 'kg' : 'g')
  const [plants, setPlants] = useState(finish ? String(finish.plantCount) : '')
  const [grade, setGrade] = useState<Grade>('standard')
  const [note, setNote] = useState('')
  const [last, setLast] = useState(false)
  const [busy, setBusy] = useState(false)
  const cycle = cycles.find((c) => c.id === cycleId) ?? cycles[0]
  const grams = Number(weight) * (unit === 'kg' ? 1000 : 1)
  const invalid = !cycle || !date || !(grams > 0) || date < (cycle?.plantingDate ?? '') || date > todayISO()
  const already = cycle ? data.harvests.filter((h) => h.cycleId === cycle.id) : []
  const closes = !!finish || last

  if (cycles.length === 0) return <p className="rounded-md border border-line bg-paper p-5 text-[13px] text-ink-2">{t('Your role cannot record harvests here.')}</p>
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (invalid || !cycle) return
    setBusy(true)
    try {
      await addHarvest(cycle, { harvestedOn: date, weightG: Math.round(grams * 10) / 10, plantCount: plants ? Number(plants) : undefined, grade, note: note.trim() || undefined })
      if (closes && canIn('growing_cycle.update', cycle)) await endCycle(cycle, 'harvested', date)
      toast({ tone: 'success', title: t(closes ? 'Harvest recorded, cycle closed' : 'Harvest recorded'), body: `${label(cycle, false)}, ${fmtWeight(grams, numLocale())}` })
      setWeight(''); setPlants(''); setNote(''); setLast(false)
      onDone?.()
    } catch (err) { toast({ tone: 'error', title: t('Could not save'), body: t((err as Error).message) }) } finally { setBusy(false) }
  }
  const closeOnly = async () => {
    if (!cycle) return
    setBusy(true)
    try {
      await endCycle(cycle, 'harvested', todayISO())
      toast({ tone: 'success', title: t('Cycle marked harvested'), body: label(cycle, false) })
      onDone?.()
    } catch (err) { toast({ tone: 'error', title: t('Could not update the cycle'), body: t((err as Error).message) }) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className={finish ? '' : 'rounded-md border border-line bg-paper p-5'}>
      {finish
        ? <p className="mb-4 text-[13px] leading-relaxed text-ink-2">{t('Record the final harvest. It is saved under Harvest and the cycle moves to past cycles.')}</p>
        : <h2 className="display mb-4 text-[20px]">{t('Record a harvest')}</h2>}
      <div className="grid grid-cols-2 gap-3">
        {!finish && <div className="col-span-2"><CyclePicker cycles={cycles} value={cycle?.id ?? ''} onChange={setCycleId} label={t('Cycle')} /></div>}
        <Field label={t('Date')}><input type="date" className="field num" value={date} max={todayISO()} min={cycle?.plantingDate} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t(finish ? 'Plants picked' : 'Plants picked (optional)')}><input type="number" min={1} className="field num" value={plants} onChange={(e) => setPlants(e.target.value)} /></Field>
        <Field label={t('Weight')} className="col-span-2">
          <div className="flex gap-2">
            <input type="number" min="0" step="any" required autoFocus={!!finish} className="field num" value={weight} onChange={(e) => setWeight(e.target.value)} />
            <Segmented ariaLabel={t('Unit')} value={unit} onChange={setUnit} options={[{ value: 'g', label: 'g' }, { value: 'kg', label: 'kg' }]} />
          </div>
        </Field>
        <div className="col-span-2"><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{t('Quality')}</span>
          <Segmented ariaLabel={t('Quality')} value={grade} onChange={setGrade} options={(['premium', 'standard', 'reject'] as const).map((g) => ({ value: g, label: t(GRADE_LABEL[g]) }))} />
        </div>
        <Field label={t('Notes')} className="col-span-2"><input className="field" maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('e.g. Outer leaves only')} /></Field>
      </div>
      {!finish && cycle && canIn('growing_cycle.update', cycle) && (
        <label className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" className="size-4 accent-[var(--color-botanical)]" checked={last} onChange={(e) => setLast(e.target.checked)} />
          {t('This was the last harvest. Mark the cycle harvested.')}
        </label>
      )}
      {date > todayISO() && <p className="mt-2 text-[12.5px] text-crit">{t('The harvest date cannot be in the future.')}</p>}
      <button className="btn btn-primary mt-4 w-full justify-center" disabled={invalid || busy}>{busy ? t('Please wait…') : t(finish ? 'Save harvest and close cycle' : 'Save harvest')}</button>
      {finish && already.length > 0 && (
        <p className="mt-3 text-center text-[12.5px] text-ink-3">
          {t('{n} harvests already recorded, {w} in total.', { n: already.length, w: fmtWeight(already.reduce((s, h) => s + h.weightG, 0), numLocale()) })}{' '}
          <button type="button" className="font-medium text-botanical hover:underline" disabled={busy} onClick={closeOnly}>{t('Close the cycle without another harvest')}</button>
        </p>
      )}
    </form>
  )
}

function Records() {
  const { data, removeHarvest } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const label = useCycleLabel()
  const canIn = useCanIn()
  const [remove, setRemove] = useState<HarvestRecord | null>(null)
  const rows = [...data.harvests].sort((a, b) => b.harvestedOn.localeCompare(a.harvestedOn) || b.createdAt.localeCompare(a.createdAt))
  return (
    <section aria-labelledby="rec-h">
      <SectionTitle id="rec-h">{t('Harvest records')}</SectionTitle>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t('Nothing harvested yet.')}</p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-paper">
          {rows.map((h) => {
            const c = data.cycles.find((x) => x.id === h.cycleId)
            return (
              <li key={h.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px]"><b className="num font-semibold">{fmtWeight(h.weightG, numLocale())}</b> <span className="text-ink-2">· {c ? label(c, false) : ''}</span></p>
                  <p className="num text-[12px] text-ink-3">{fmtDate(h.harvestedOn)} · {t(GRADE_LABEL[h.grade])}{h.plantCount ? ` · ${t('{n} plants', { n: h.plantCount })}` : ''}</p>
                  {h.note && <p className="mt-1 text-[12.5px] text-ink-2">{h.note}</p>}
                </div>
                {c && canIn('harvest.record', c) && <button className="rounded p-1 text-ink-3 hover:text-crit" onClick={() => setRemove(h)} aria-label={t('Delete harvest record')}><Trash2 className="size-4" /></button>}
              </li>
            )
          })}
        </ul>
      )}
      {remove && (
        <Confirm title={t('Delete this harvest record?')} body={t('{w} from {date} will be removed from your totals.', { w: fmtWeight(remove.weightG, numLocale()), date: fmtDate(remove.harvestedOn) })}
          confirmLabel={t('Delete')} tone="danger" onCancel={() => setRemove(null)}
          onConfirm={async () => {
            try { await removeHarvest(remove); toast({ tone: 'info', title: t('Harvest record deleted') }) }
            catch (e) { toast({ tone: 'error', title: t('Could not delete'), body: t((e as Error).message) }) }
            setRemove(null)
          }} />
      )}
    </section>
  )
}
