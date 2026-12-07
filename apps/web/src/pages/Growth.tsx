import { useMemo, useRef, useState } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from 'recharts'
import type { GrowingCycle, Observation } from '../domain/types'
import { useApp } from '../store/AppStore'
import { Confirm, PageHeader, SourceTag } from '../components/ui/primitives'
import { PhaseTimeline } from '../components/viz/PhaseTimeline'
import { PlantArt } from '../components/viz/PlantArt'
import { CHART } from '../components/viz/HistoryChart'
import { useToast } from '../components/ui/Toast'
import { cycleProgress, daysBetween, fmtDate, parseISODate, referenceHeight, toISODate } from '../lib/horticulture'
import { fmt } from '../lib/metrics'
import { useT } from '../i18n'
import { resizeImage } from '../lib/image'

const STAGE_GROWTH = [0.18, 0.36, 0.65, 0.88, 1]

const expected = referenceHeight

export default function Growth() {
  const { state } = useApp()
  const { t } = useT()
  if (state.cycles.length === 0) return (
    <div className="space-y-8">
      <PageHeader title={t('Growth monitoring')} lede={t('Nothing is planted on the racks. Pick a crop in the plant library and choose its racks or tiers.')} />
    </div>
  )
  return <GrowthLog />
}

function GrowthLog() {
  const { state, cycle: lead, presetOf, removeObservation } = useApp()
  // Several crops can grow at once; each keeps its own growth log.
  const [selId, setSelId] = useState(lead.id)
  const cycle = state.cycles.find((c) => c.id === selId) ?? lead
  const preset = presetOf(cycle)
  const progress = cycleProgress(cycle, preset)
  const toast = useToast()
  const [remove, setRemove] = useState<Observation | null>(null)
  const obs = cycle.observations
  const { t } = useT()

  const curve = useMemo(() => {
    const rows: { dap: number; expected: number; observed?: number }[] = []
    for (let d = 0; d <= progress.totalDays; d++) rows.push({ dap: d, expected: expected(preset, d, progress.totalDays) })
    return rows
  }, [preset, progress.totalDays])
  const points = obs.filter((o) => o.heightCm != null).map((o) => ({ dap: o.dap, observed: o.heightCm! }))
  const lastObs = points[points.length - 1]
  const delta = lastObs ? lastObs.observed - expected(preset, lastObs.dap, progress.totalDays) : null

  return (
    <div className="space-y-8">
      <PageHeader title={t('Growth monitoring')} lede={t('{name}, {n} plants in {zones}. Planted {date}.', { name: t(preset.commonName), n: cycle.plantCount, zones: cycle.zoneIds.join(', '), date: fmtDate(cycle.plantingDate) })}>
        {state.cycles.length > 1 && (
          <label className="flex items-center gap-2 text-[13px] text-ink-2">{t('Crop')}
            <select className="field h-9 min-w-[200px]" value={cycle.id} onChange={(e) => setSelId(e.target.value)}>
              {state.cycles.map((c) => <option key={c.id} value={c.id}>{t(presetOf(c).commonName)} · {c.zoneIds.join(', ')}</option>)}
            </select>
          </label>
        )}
      </PageHeader>

      {/* Stage journey */}
      <section className="overflow-hidden rounded-md border border-line bg-paper">
        <div className="grid grid-cols-5 border-b border-line">
          {preset.phases.map((ph, i) => {
            const cur = i === progress.phaseIndex
            const past = i < progress.phaseIndex
            return (
              <div key={ph.key} className={`relative flex flex-col items-center px-1 pb-3 pt-4 sm:px-3 ${cur ? 'bg-forest text-ivory' : ''} ${i ? 'border-l border-line' : ''}`}>
                <PlantArt id={preset.art} tone={preset.tone} growth={STAGE_GROWTH[i]} className={`h-20 w-20 sm:h-28 sm:w-28 ${!past && !cur ? 'opacity-35 grayscale' : ''}`} />
                <p className={`mt-1 text-center text-[12px] font-semibold sm:text-[13px] ${cur ? 'text-lime' : past ? 'text-ink' : 'text-ink-3'}`}>{t(ph.label)}</p>
                <p className={`num text-[11px] ${cur ? 'text-sage' : 'text-ink-3'}`}>{t('Day {a}–{b}', { a: progress.phaseStarts[i], b: progress.phaseStarts[i] + ph.days })}</p>
              </div>
            )
          })}
        </div>
        <div className="px-5 py-5">
          <PhaseTimeline preset={preset} progress={progress} plantingDate={cycle.plantingDate} />
          <p className="mt-4 max-w-2xl text-[13px] leading-relaxed text-ink-2"><b className="font-semibold text-ink">{t('{p}, day {a} of {b}.', { p: progress.phase.label, a: progress.dayInPhase, b: progress.phase.days })}</b> {t(progress.phase.note)}</p>
        </div>
        <dl className="grid grid-cols-2 border-t border-line sm:grid-cols-4">
          {[
            ['Current stage', t(progress.phase.label)],
            ['Planting date', fmtDate(cycle.plantingDate)],
            ['Days after planting', t('{d} DAP', { d: progress.dap })],
            ['Estimated harvest', fmtDate(progress.harvestStart)],
          ].map(([k, v], i) => (
            <div key={k} className={`px-5 py-4 ${i ? 'sm:border-l' : ''} ${i % 2 ? 'border-l' : ''} border-line ${i < 2 ? 'border-b sm:border-b-0' : ''}`}>
              <dt className="text-[12px] text-ink-3">{t(k)}</dt>
              <dd className="display num mt-1 text-[22px] leading-tight">{v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="rounded-md border border-line bg-paper p-5 xl:col-span-7">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="display text-[20px]">{t('Growth history')}</h2>
            {delta != null && <span className="text-[12.5px] text-ink-2">{t(delta >= 0 ? 'Latest reading is {v} cm above the reference curve' : 'Latest reading is {v} cm below the reference curve', { v: fmt(Math.abs(delta), 1) })}</span>}
          </div>
          <p className="mb-4 text-[12.5px] text-ink-3">{t('Canopy height from your observations against a reference growth curve for {name}.', { name: t(preset.commonName).toLowerCase() })}</p>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={curve} margin={{ top: 8, right: 12, bottom: 4, left: -8 }}>
                <CartesianGrid vertical={false} stroke={CHART.grid} />
                <XAxis dataKey="dap" type="number" domain={[0, progress.totalDays]} tickLine={false} axisLine={{ stroke: CHART.grid }} label={{ value: t('Days after planting'), position: 'insideBottomRight', offset: -2, fontSize: 11, fill: CHART.ink3 }} />
                <YAxis tickLine={false} axisLine={false} width={54} unit=" cm" />
                <Tooltip content={({ active, payload }) => active && payload?.length ? (
                  <div className="rounded-[4px] border border-line bg-paper px-3 py-2 text-[12px] shadow-lg">
                    <p className="mb-1 text-ink-3">{t('Day {d}', { d: payload[0].payload.dap })}</p>
                    {payload.map((p) => <p key={String(p.name)} className="flex gap-3"><span className="text-ink-2">{p.name}</span><span className="num ml-auto font-semibold">{fmt(Number(p.value), 1)} cm</span></p>)}
                  </div>) : null} />
                <ReferenceLine x={progress.dap} stroke="#202824" strokeDasharray="3 3" label={{ value: t('Today'), position: 'insideTopLeft', fontSize: 11, fill: '#202824' }} />
                <Line dataKey="expected" name={t('Reference')} stroke={CHART.c2} strokeWidth={2} strokeDasharray="5 4" dot={false} />
                <Scatter data={points} dataKey="observed" name={t('Observed')} fill={CHART.c1} line={{ stroke: CHART.c1, strokeWidth: 2 }} shape={(p: { cx?: number; cy?: number }) => <circle cx={p.cx} cy={p.cy} r={5} fill={CHART.c1} stroke="#FBFAF5" strokeWidth={2} />} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex gap-5 text-[12px] text-ink-2">
            <span className="flex items-center gap-2"><span className="h-[2px] w-4 bg-c1" />{t('Observed height')}</span>
            <span className="flex items-center gap-2"><span className="h-0 w-4 border-t-2 border-dashed border-c2" />{t('Reference curve')}</span>
          </div>
        </div>
        <div className="xl:col-span-5"><ObservationForm cycle={cycle} onSaved={() => toast({ tone: 'success', title: t('Observation saved'), body: t('Added to the growth log.') })} /></div>
      </section>

      <section>
        <h2 className="display mb-4 text-[20px]">{t('Development log')}</h2>
        {obs.length === 0 ? (
          <div className="rounded-md border border-dashed border-line-2 px-6 py-12 text-center">
            <p className="display text-[20px]">{t('No observations yet')}</p>
            <p className="mt-1 text-[13px] text-ink-3">{t('Record height, leaf count and a photo every few days to track this cycle against the reference curve.')}</p>
          </div>
        ) : (
          <ol className="relative space-y-0 border-l border-line-2 pl-6">
            {[...obs].reverse().map((o) => (
              <li key={o.id} className="relative pb-6">
                <span className="absolute -left-[29px] top-1.5 size-2.5 rounded-full border-2 border-ivory bg-botanical" />
                <div className="grid gap-4 rounded-md border border-line bg-paper p-4 sm:grid-cols-[1fr_auto]">
                  <div>
                    <p className="text-[12px] text-ink-3"><span className="num font-semibold text-ink">{t('Day {d}', { d: o.dap })}</span>, {fmtDate(o.date)}</p>
                    <p className="mt-1.5 text-[13.5px] leading-relaxed">{(o.note && t(o.note)) || <span className="text-ink-3">{t('No note')}</span>}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-[12px] text-ink-2">
                      {o.heightCm != null && <span>{t('Height')} <b className="num">{fmt(o.heightCm, 1)} cm</b></span>}
                      {o.leafCount != null && <span>{t('Leaves')} <b className="num">{o.leafCount}</b></span>}
                      <SourceTag kind="manual" />
                      <button className="ml-auto inline-flex items-center gap-1 text-ink-3 hover:text-crit" onClick={() => setRemove(o)} aria-label={t('Delete observation')}><Trash2 className="size-3.5" /> {t('Delete')}</button>
                    </div>
                  </div>
                  {o.photo && <img src={o.photo} alt={t('Crop on day {d}', { d: o.dap })} className="h-28 w-40 rounded object-cover" />}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {remove && (
        <Confirm title={t('Delete this observation?')} body={t("Day {d} entry from {date} will be removed from the log. This can't be undone.", { d: remove.dap, date: fmtDate(remove.date) })}
          confirmLabel={t('Delete observation')} tone="danger" onCancel={() => setRemove(null)}
          onConfirm={() => { const id = remove.id; setRemove(null); removeObservation(cycle.id, id).then(() => toast({ tone: 'info', title: t('Observation deleted') }), (e: Error) => toast({ tone: 'error', title: t('Could not delete the observation'), body: t(e.message) })) }} />
      )}
    </div>
  )
}

function ObservationForm({ cycle, onSaved }: { cycle: GrowingCycle; onSaved: () => void }) {
  const { addObservation } = useApp()
  const toast = useToast()
  const [date, setDate] = useState(toISODate(new Date()))
  const [height, setHeight] = useState('')
  const [leaves, setLeaves] = useState('')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [loadingPhoto, setLoadingPhoto] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const { t } = useT()
  const dap = date ? daysBetween(parseISODate(cycle.plantingDate), parseISODate(date)) : 0
  const invalid = !cycle.id || !date || dap < 0 || (!height && !leaves && !note && !photo)

  const pick = async (f?: File) => {
    if (!f) return
    if (!f.type.startsWith('image/')) { toast({ tone: 'error', title: t('Not an image'), body: t('Choose a JPG, PNG or HEIC photo.') }); return }
    setLoadingPhoto(true)
    try { setPhoto(await resizeImage(f)) } catch { toast({ tone: 'error', title: t('Photo could not be read'), body: t('Try a different file.') }) } finally { setLoadingPhoto(false) }
  }

  return (
    <form className="rounded-md border border-line bg-paper p-5" onSubmit={(e) => {
      e.preventDefault()
      if (!cycle.id) return
      addObservation(cycle.id, { id: Math.random().toString(36).slice(2), date, dap, heightCm: height ? Number(height) : undefined, leafCount: leaves ? Number(leaves) : undefined, note: note.trim(), photo: photo ?? undefined }).then(() => {
        setHeight(''); setLeaves(''); setNote(''); setPhoto(null)
        onSaved()
      }, (e: Error) => toast({ tone: 'error', title: t('Could not save the observation'), body: t(e.message) }))
    }}>
      <h2 className="display text-[20px]">{t('Record observation')}</h2>
      <p className="mb-4 text-[12.5px] text-ink-3">{t('Manual entries. They never overwrite sensor data.')}</p>
      <div className="grid grid-cols-3 gap-3">
        <label className="col-span-3 sm:col-span-1"><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{t('Date')}</span><input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{t('Height, cm')}</span><input type="number" step="0.1" min="0" className="field num" value={height} onChange={(e) => setHeight(e.target.value)} /></label>
        <label><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{t('Leaf count')}</span><input type="number" min="0" className="field num" value={leaves} onChange={(e) => setLeaves(e.target.value)} /></label>
      </div>
      <p className={`num mt-1.5 text-[12px] ${dap < 0 ? 'text-crit' : 'text-ink-3'}`}>{dap < 0 ? t('Date is before planting.') : t('Day {d} after planting', { d: dap })}</p>
      <label className="mt-3 block"><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{t('Notes')}</span>
        <textarea rows={3} className="field h-auto py-2" placeholder={t('Colour, uniformity, pests, actions taken')} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div
        className="mt-3 flex items-center gap-4 rounded-[4px] border border-dashed border-line-2 p-3"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]) }}
      >
        {photo ? <img src={photo} alt={t('Selected')} className="h-16 w-20 rounded object-cover" /> : <div className="grid h-16 w-20 place-items-center rounded bg-ivory text-ink-3">{loadingPhoto ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : <Camera className="size-5" />}</div>}
        <div className="flex-1 text-[12.5px]">
          <p className="font-medium">{t('Growth photo')}</p>
          <p className="text-ink-3">{t('Drop an image here or browse. Resized to 640 px.')}</p>
        </div>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        {photo ? <button type="button" className="btn btn-ghost h-8" onClick={() => setPhoto(null)}>{t('Remove')}</button>
          : <button type="button" className="btn btn-ghost h-8" onClick={() => fileRef.current?.click()}><ImagePlus className="size-4" />{t('Browse')}</button>}
      </div>
      <button type="submit" className="btn btn-primary mt-4 w-full justify-center" disabled={invalid}>{t('Save observation')}</button>
    </form>
  )
}
