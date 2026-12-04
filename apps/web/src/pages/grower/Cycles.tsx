import { useMemo, useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import type { GardenCycle } from '../../domain/grower'
import { PRESETS } from '../../data/presets'
import { useApp } from '../../store/AppStore'
import { useGrower } from '../../store/GrowerStore'
import { useSession } from '../../app/SessionProvider'
import { Confirm, Drawer, PageHeader, SectionTitle } from '../../components/ui/primitives'
import { RecordForm } from './Harvest'
import { PlantArt } from '../../components/viz/PlantArt'
import { PhaseTimeline } from '../../components/viz/PhaseTimeline'
import { useToast } from '../../components/ui/Toast'
import { cycleProgress, fmtDate } from '../../lib/horticulture'
import { numLocale, useT } from '../../i18n'
import { NoZone } from './FirstZone'
import { Field, fmtWeight, GrowerGate, placeLabel, todayISO, useCanIn, useCycleLabel } from './shared'

export default function Cycles() {
  return <GrowerGate><CyclesPage /></GrowerGate>
}

function CyclesPage() {
  const { data } = useGrower()
  const { holds } = useSession()
  const { t } = useT()
  const [adding, setAdding] = useState(false)
  const active = data.cycles.filter((c) => c.status === 'active').sort((a, b) => a.plantingDate.localeCompare(b.plantingDate))
  const past = data.cycles.filter((c) => c.status !== 'active').sort((a, b) => (b.endedOn ?? '').localeCompare(a.endedOn ?? ''))
  const mayStart = holds('growing_cycle.create')

  return (
    <div className="space-y-8">
      <PageHeader title={t('Growing Cycles')} lede={t('Every crop you are growing at once, each with its own planting date, phase and harvest window.')}>
        {mayStart && !adding && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" />{t('Start a cycle')}</button>}
      </PageHeader>

      {adding && <NewCycleForm onDone={() => setAdding(false)} />}

      {active.length === 0 && !adding && <FirstCycle canStart={mayStart} onStart={() => setAdding(true)} />}

      {active.length > 0 && (
        <section aria-labelledby="active-h">
          <SectionTitle id="active-h" aside={t('{n} growing', { n: active.length })}>{t('Growing now')}</SectionTitle>
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {active.map((c) => <CycleCard key={c.id} cycle={c} />)}
          </ul>
        </section>
      )}

      {past.length > 0 && <PastCycles cycles={past} />}
    </div>
  )
}

/** Offers the cycle already shown on My Garden as a starting point. */
function FirstCycle({ canStart, onStart }: { canStart: boolean; onStart: () => void }) {
  const { state, preset } = useApp()
  const { data, createCycle } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const canIn = useCanIn()
  const place = data.places.find((p) => p.zoneId === state.cycle.zoneIds[0]) ?? data.places.find((p) => canIn('growing_cycle.create', p))
  const copy = async () => {
    if (!place) return
    setBusy(true)
    try {
      await createCycle({ place, presetId: preset.id, presetName: preset.commonName, name: null, plantCount: state.cycle.plantCount, plantingDate: state.cycle.plantingDate })
      toast({ tone: 'success', title: t('Cycle added'), body: t('{name} is now in your growing cycles.', { name: t(preset.commonName) }) })
    } catch (e) { toast({ tone: 'error', title: t('Could not add the cycle'), body: t((e as Error).message) }) } finally { setBusy(false) }
  }
  return (
    <div className="grid grid-cols-1 overflow-hidden rounded-md border border-line bg-paper sm:grid-cols-[auto_minmax(0,1fr)]">
      <div className="grid place-items-center bg-forest p-6"><PlantArt id={preset.art} tone={preset.tone} className="size-28" /></div>
      <div className="p-6">
        <p className="display text-[22px] leading-tight">{t('No growing cycles yet')}</p>
        <p className="mt-1 max-w-lg text-[13.5px] leading-relaxed text-ink-2">{t('Add each crop you grow as its own cycle. Care reminders, health checks and harvest forecasts follow from its planting date.')}</p>
        {canStart && !data.places.some((p) => canIn('growing_cycle.create', p)) ? <div className="mt-4"><NoZone /></div> : canStart ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {place && <button className="btn btn-primary" disabled={busy} onClick={copy}>{t('Add the {crop} from My Garden', { crop: t(preset.commonName).toLowerCase() })}</button>}
            <button className="btn btn-ghost" onClick={onStart}>{t('Start a different crop')}</button>
          </div>
        ) : <p className="mt-4 text-[13px] text-ink-3">{t('Your role cannot start cycles here.')}</p>}
      </div>
    </div>
  )
}

function NewCycleForm({ onDone }: { onDone: () => void }) {
  const { state } = useApp()
  const { data, createCycle } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const canIn = useCanIn()
  const places = data.places.filter((p) => canIn('growing_cycle.create', p))
  const presets = useMemo(() => [...PRESETS, ...state.customPresets], [state.customPresets])
  const [presetId, setPresetId] = useState(presets[0]?.id ?? 'lettuce')
  const [name, setName] = useState('')
  const [date, setDate] = useState(todayISO())
  const [count, setCount] = useState('6')
  const [zone, setZone] = useState(places[0]?.zoneId ?? '')
  const [busy, setBusy] = useState(false)
  const preset = presets.find((p) => p.id === presetId)
  const n = Number(count)
  const invalid = !preset || !zone || !date || !Number.isInteger(n) || n < 1 || n > 100000

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const place = places.find((p) => p.zoneId === zone)
    if (invalid || !place || !preset) return
    setBusy(true)
    try {
      await createCycle({ place, presetId: preset.id, presetName: preset.commonName, name: name.trim() || null, plantCount: n, plantingDate: date })
      toast({ tone: 'success', title: t('Cycle started'), body: t('{name}, {n} plants, planted {date}.', { name: name.trim() || t(preset.commonName), n, date: fmtDate(date) }) })
      onDone()
    } catch (err) { toast({ tone: 'error', title: t('Could not start the cycle'), body: t((err as Error).message) }) } finally { setBusy(false) }
  }

  if (places.length === 0) return <NoZone />
  return (
    <form onSubmit={submit} className="rounded-md border border-line bg-paper p-5" aria-labelledby="new-cycle-h">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="new-cycle-h" className="display text-[20px]">{t('Start a cycle')}</h2>
          <p className="text-[12.5px] text-ink-3">{t('Care reminders and the harvest forecast come from the plant preset.')}</p>
        </div>
        <button type="button" className="rounded p-1 text-ink-3 hover:bg-ivory" onClick={onDone} aria-label={t('Close')}><X className="size-4" /></button>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={t('Plant')} className="lg:col-span-1">
          <select className="field" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
            {presets.map((p) => <option key={p.id} value={p.id}>{t(p.commonName)}</option>)}
          </select>
        </Field>
        <Field label={t('Nickname (optional)')}>
          <input className="field" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('e.g. Windowsill basil')} />
        </Field>
        <Field label={t('Planting date')}><input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={t('Number of plants')}><input type="number" min={1} max={100000} className="field num" value={count} onChange={(e) => setCount(e.target.value)} /></Field>
        <Field label={t('Where')}>
          <select className="field" value={zone} onChange={(e) => setZone(e.target.value)}>
            {places.map((p) => <option key={p.zoneId} value={p.zoneId}>{placeLabel(p, t)}</option>)}
          </select>
        </Field>
      </div>
      {preset && (
        <p className="mt-3 text-[12.5px] text-ink-3">
          {t('{name} takes about {a}–{b} days to first harvest, about {g} g per plant.', { name: t(preset.commonName), a: preset.cycleDays.min, b: preset.cycleDays.max, g: preset.yieldPerPlantG })}
        </p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{t('Cancel')}</button>
        <button className="btn btn-primary" disabled={invalid || busy}>{busy ? t('Please wait…') : t('Start cycle')}</button>
      </div>
    </form>
  )
}

function CycleCard({ cycle }: { cycle: GardenCycle }) {
  const { presetOf, placeOf, endCycle, data } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const label = useCycleLabel()
  const canIn = useCanIn()
  const [ending, setEnding] = useState<null | 'harvested' | 'ended'>(null)
  const [busy, setBusy] = useState(false)
  const preset = presetOf(cycle)
  const place = placeOf(cycle)
  const harvested = data.harvests.filter((h) => h.cycleId === cycle.id).reduce((s, h) => s + h.weightG, 0)

  const finish = async () => {
    if (!ending) return
    setBusy(true)
    try {
      await endCycle(cycle, ending, todayISO())
      toast({ tone: 'success', title: ending === 'harvested' ? t('Cycle marked harvested') : t('Cycle ended'), body: label(cycle, false) })
      setEnding(null)
    } catch (e) { toast({ tone: 'error', title: t('Could not update the cycle'), body: t((e as Error).message) }) } finally { setBusy(false) }
  }

  if (!preset) return (
    <li className="rounded-md border border-line bg-paper p-5">
      <p className="display text-[20px]">{label(cycle, false)}</p>
      <p className="mt-1 text-[13px] text-ink-3">{t('Custom plant saved in another browser. Its schedule shows once the preset is on this device.')}</p>
    </li>
  )
  const progress = cycleProgress(cycle, preset)
  return (
    <li className="flex min-w-0 flex-col rounded-md border border-line bg-paper">
      <div className="flex gap-4 p-5 pb-4">
        <div className="grid size-20 shrink-0 place-items-center rounded bg-ivory"><PlantArt id={preset.art} tone={preset.tone} growth={Math.max(0.15, progress.pct / 100)} className="size-[72px]" /></div>
        <div className="min-w-0 flex-1">
          <p className="display truncate text-[21px] leading-tight">{label(cycle, false)}</p>
          {cycle.name && <p className="truncate text-[12.5px] text-ink-3">{t(cycle.presetName)}</p>}
          <p className="mt-1 truncate text-[12.5px] text-ink-3">{place ? placeLabel(place, t) : ''}{place ? ' · ' : ''}{t('{n} plants', { n: cycle.plantCount.toLocaleString(numLocale()) })}</p>
          <p className="mt-2 text-[13px]">
            {progress.notStarted
              ? <span className="text-ink-2">{t('Planting on {date}', { date: fmtDate(cycle.plantingDate) })}</span>
              : <><b className="font-semibold">{t('Day {d}', { d: progress.dap })}</b> <span className="text-ink-2">· {t(progress.phase.label)}</span></>}
          </p>
        </div>
      </div>
      <div className="px-5"><PhaseTimeline preset={preset} progress={progress} compact /></div>
      <dl className="mt-4 grid grid-cols-2 border-t border-line text-[12.5px]">
        <div className="px-5 py-3"><dt className="k">{t('Harvest window')}</dt><dd className="num mt-0.5 font-semibold">{fmtDate(progress.harvestStart, { day: 'numeric', month: 'short' })} – {fmtDate(progress.harvestEnd, { day: 'numeric', month: 'short' })}</dd></div>
        <div className="border-l border-line px-5 py-3"><dt className="k">{harvested ? t('Harvested so far') : t('Expected yield')}</dt><dd className="num mt-0.5 font-semibold">{fmtWeight(harvested || cycle.plantCount * preset.yieldPerPlantG, numLocale())}</dd></div>
      </dl>
      {canIn('growing_cycle.update', cycle) && (
        <div className="mt-auto flex flex-wrap gap-2 border-t border-line px-5 py-3">
          <button className="btn btn-ghost h-8" onClick={() => setEnding('harvested')}>{t('Mark harvested')}</button>
          <button className="btn btn-ghost h-8 text-ink-2" onClick={() => setEnding('ended')}>{t('End without harvest')}</button>
        </div>
      )}
      {ending === 'harvested' && canIn('harvest.record', cycle) && (
        <Drawer onClose={() => setEnding(null)} labelledBy={`harvest-${cycle.id}`}>
          <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-5">
            <div>
              <p className="k">{t('Mark harvested')}</p>
              <h2 id={`harvest-${cycle.id}`} className="display text-[26px] leading-tight">{label(cycle, false)}</h2>
              <p className="mt-0.5 text-[12.5px] text-ink-3">{place ? placeLabel(place, t) : ''}{place ? ' · ' : ''}{t('{n} plants', { n: cycle.plantCount.toLocaleString(numLocale()) })} · {t('Expected about {w}', { w: fmtWeight(cycle.plantCount * preset.yieldPerPlantG, numLocale()) })}</p>
            </div>
            <button className="rounded p-1 text-ink-3 hover:text-ink" aria-label={t('Close')} onClick={() => setEnding(null)}><X className="size-5" /></button>
          </div>
          <div className="max-w-xl overflow-y-auto px-6 py-5"><RecordForm finish={cycle} onDone={() => setEnding(null)} /></div>
        </Drawer>
      )}
      {ending && !(ending === 'harvested' && canIn('harvest.record', cycle)) && (
        <Confirm busy={busy} onCancel={() => setEnding(null)} onConfirm={finish}
          title={ending === 'harvested' ? t('Mark this cycle harvested?') : t('End this cycle?')}
          body={t('{name} moves to past cycles and its care reminders stop. Health and harvest records are kept.', { name: label(cycle, false) })}
          confirmLabel={ending === 'harvested' ? t('Mark harvested') : t('End cycle')} tone={ending === 'ended' ? 'danger' : 'primary'} />
      )}
    </li>
  )
}

function PastCycles({ cycles }: { cycles: GardenCycle[] }) {
  const { data } = useGrower()
  const { t } = useT()
  const label = useCycleLabel()
  return (
    <section aria-labelledby="past-h">
      <SectionTitle id="past-h" aside={t('{n} finished', { n: cycles.length })}>{t('Past cycles')}</SectionTitle>
      <div className="overflow-x-auto rounded-md border border-line bg-paper">
        <table className="w-full min-w-[560px] text-left text-[13px]">
          <thead className="border-b border-line text-[12px] text-ink-3">
            <tr><th className="px-4 py-2.5 font-medium">{t('Crop')}</th><th className="px-4 py-2.5 font-medium">{t('Planted')}</th><th className="px-4 py-2.5 font-medium">{t('Finished')}</th><th className="px-4 py-2.5 font-medium">{t('Outcome')}</th><th className="px-4 py-2.5 text-right font-medium">{t('Harvested')}</th></tr>
          </thead>
          <tbody className="divide-y divide-line">
            {cycles.map((c) => {
              const g = data.harvests.filter((h) => h.cycleId === c.id).reduce((s, h) => s + h.weightG, 0)
              return (
                <tr key={c.id}>
                  <td className="px-4 py-2.5 font-medium">{label(c)}</td>
                  <td className="num px-4 py-2.5">{fmtDate(c.plantingDate)}</td>
                  <td className="num px-4 py-2.5">{c.endedOn ? fmtDate(c.endedOn) : ''}</td>
                  <td className="px-4 py-2.5">{c.status === 'harvested' ? t('Harvested') : t('Ended early')}</td>
                  <td className="num px-4 py-2.5 text-right">{g ? fmtWeight(g, numLocale()) : '–'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}
