import { useRef, useState, type FormEvent } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import { SYMPTOMS, type Condition, type GardenCycle, type HealthEntry, type ManualReadings, type Symptom } from '../../domain/grower'
import type { PlantPreset, Range } from '../../domain/types'
import { useGrower } from '../../store/GrowerStore'
import { Confirm, PageHeader, Segmented, SectionTitle, SourceTag, StatusMark } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { daysBetween, fmtDate, parseISODate, rangeStatus } from '../../lib/horticulture'
import { resizeImage } from '../../lib/image'
import { useT } from '../../i18n'
import { CyclePicker, Field, GrowerGate, NoCycles, todayISO, useCanIn, useCycleLabel } from './shared'

const SYMPTOM_LABEL: Record<Symptom, string> = {
  'yellowing': 'Yellowing leaves', 'brown-tips': 'Brown leaf tips', 'wilting': 'Wilting', 'spots': 'Spots on leaves',
  'pests': 'Insects or pests', 'mould': 'Mould or rot', 'leggy': 'Tall, thin stems', 'slow-growth': 'Slow growth',
}
/** First things to check. General guidance, not a diagnosis. */
const SYMPTOM_HINT: Record<Symptom, string> = {
  'yellowing': 'Often a nutrient shortage or pH outside range. Check EC and pH first.',
  'brown-tips': 'Usually nutrients too strong or low humidity. Lower EC slightly.',
  'wilting': 'Too little water, roots too warm, or root rot. Feel the medium and check water temperature.',
  'spots': 'Can be fungal or water left on leaves under strong light. Improve airflow.',
  'pests': 'Look under leaves. Remove affected leaves and isolate the plant if you can.',
  'mould': 'Too humid or too little airflow. Lower humidity and space plants out.',
  'leggy': 'Light too weak or too far away. Raise intensity or lower the lamp.',
  'slow-growth': 'Check light hours, temperature and nutrient strength against the preset.',
}
const CONDITION_LABEL: Record<Condition, string> = { good: 'Healthy', fair: 'Needs attention', poor: 'Unwell' }
const CONDITION_STATUS = { good: 'ok', fair: 'warn', poor: 'crit' } as const

type ReadingKey = keyof ManualReadings
const READINGS: { key: ReadingKey; label: string; unit: string; step: string; range: (p: PlantPreset) => Range }[] = [
  { key: 'airTempC', label: 'Air temperature', unit: '°C', step: '0.1', range: (p) => p.temperature.day },
  { key: 'humidityPct', label: 'Humidity', unit: '%', step: '1', range: (p) => p.humidity },
  { key: 'ph', label: 'pH', unit: '', step: '0.1', range: (p) => p.ph },
  { key: 'ecMs', label: 'EC', unit: 'mS/cm', step: '0.01', range: (p) => p.ec },
  { key: 'waterTempC', label: 'Water temperature', unit: '°C', step: '0.1', range: (p) => p.waterTemp },
]

export default function Health() {
  return <GrowerGate><HealthPage /></GrowerGate>
}

function HealthPage() {
  const { data } = useGrower()
  const { t } = useT()
  const active = data.cycles.filter((c) => c.status === 'active')
  const [cycleId, setCycleId] = useState(active[0]?.id ?? '')
  const cycle = data.cycles.find((c) => c.id === cycleId) ?? active[0]
  if (!cycle) return (
    <div>
      <PageHeader title={t('Plant Health')} />
      <NoCycles body="Health checks belong to a growing cycle. Start one, then log how the plants look and any readings you take by hand." />
    </div>
  )
  const entries = data.health.filter((h) => h.cycleId === cycle.id).sort((a, b) => b.observedOn.localeCompare(a.observedOn) || b.createdAt.localeCompare(a.createdAt))
  return (
    <div className="space-y-8">
      <PageHeader title={t('Plant Health')} lede={t('Log how your plants look, any symptoms, and readings you take by hand. Useful when you have no sensors.')}>
        {active.length > 1 && <div className="w-full sm:w-72"><CyclePicker cycles={active} value={cycle.id} onChange={setCycleId} label={t('Cycle')} /></div>}
      </PageHeader>
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="xl:col-span-5"><HealthForm cycle={cycle} /></div>
        <div className="min-w-0 xl:col-span-7"><HealthLog cycle={cycle} entries={entries} /></div>
      </section>
    </div>
  )
}

function HealthForm({ cycle }: { cycle: GardenCycle }) {
  const { presetOf, addHealth } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const canIn = useCanIn()
  const preset = presetOf(cycle)
  const [date, setDate] = useState(todayISO())
  const [condition, setCondition] = useState<Condition>('good')
  const [symptoms, setSymptoms] = useState<Symptom[]>([])
  const [readings, setReadings] = useState<Partial<Record<ReadingKey, string>>>({})
  const [height, setHeight] = useState('')
  const [leaves, setLeaves] = useState('')
  const [note, setNote] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const dap = date ? daysBetween(parseISODate(cycle.plantingDate), parseISODate(date)) : 0

  if (!canIn('activity.log', cycle)) return <p className="rounded-md border border-line bg-paper p-5 text-[13px] text-ink-2">{t('Your role can read health checks for this cycle but not add them.')}</p>

  const toggle = (s: Symptom) => setSymptoms((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))
  const pick = async (f?: File) => {
    if (!f) return
    if (!f.type.startsWith('image/')) { toast({ tone: 'error', title: t('Not an image'), body: t('Choose a JPG, PNG or HEIC photo.') }); return }
    try { setPhoto(await resizeImage(f, 480)) } catch { toast({ tone: 'error', title: t('Photo could not be read'), body: t('Try a different file.') }) }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!date || dap < 0) return
    const r: ManualReadings = {}
    for (const { key } of READINGS) { const v = readings[key]; if (v !== undefined && v !== '' && Number.isFinite(Number(v))) r[key] = Number(v) }
    setBusy(true)
    try {
      await addHealth(cycle, { observedOn: date, condition, symptoms, ...r, heightCm: height ? Number(height) : undefined, leafCount: leaves ? Number(leaves) : undefined, note: note.trim() || undefined, photo: photo ?? undefined })
      toast({ tone: 'success', title: t('Health check saved') })
      setSymptoms([]); setReadings({}); setHeight(''); setLeaves(''); setNote(''); setPhoto(null); setCondition('good')
    } catch (err) { toast({ tone: 'error', title: t('Could not save'), body: t((err as Error).message) }) } finally { setBusy(false) }
  }

  return (
    <form onSubmit={submit} className="rounded-md border border-line bg-paper p-5">
      <h2 className="display text-[20px]">{t('Health check')}</h2>
      <p className="mb-4 text-[12.5px] text-ink-3">{t('Manual entries. They never overwrite sensor data.')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <Field label={t('Date')}><input type="date" className="field num" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div><span className="mb-1 block text-[12.5px] font-medium text-ink-2">{t('How do they look?')}</span>
          <Segmented ariaLabel={t('Condition')} value={condition} onChange={setCondition}
            options={(['good', 'fair', 'poor'] as const).map((c) => ({ value: c, label: t(CONDITION_LABEL[c]) }))} />
        </div>
      </div>
      <p className={`num mt-1.5 text-[12px] ${dap < 0 ? 'text-crit' : 'text-ink-3'}`}>{dap < 0 ? t('Date is before planting.') : t('Day {d} after planting', { d: dap })}</p>

      <fieldset className="mt-4">
        <legend className="mb-1.5 text-[12.5px] font-medium text-ink-2">{t('Symptoms')}</legend>
        <div className="flex flex-wrap gap-1.5">
          {SYMPTOMS.map((s) => {
            const on = symptoms.includes(s)
            return <button type="button" key={s} aria-pressed={on} onClick={() => toggle(s)}
              className={`h-8 rounded-full border px-3 text-[12.5px] transition-colors ${on ? 'border-botanical bg-botanical text-ivory' : 'border-line-2 bg-ivory text-ink-2 hover:border-botanical'}`}>{t(SYMPTOM_LABEL[s])}</button>
          })}
        </div>
        {symptoms.length > 0 && (
          <ul className="mt-3 space-y-1.5 rounded-[4px] bg-ivory p-3 text-[12.5px] leading-snug text-ink-2">
            {symptoms.map((s) => <li key={s}><b className="font-semibold text-ink">{t(SYMPTOM_LABEL[s])}.</b> {t(SYMPTOM_HINT[s])}</li>)}
          </ul>
        )}
      </fieldset>

      <fieldset className="mt-4">
        <legend className="mb-1.5 text-[12.5px] font-medium text-ink-2">{t('Readings taken by hand (optional)')}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {READINGS.map((r) => {
            const v = readings[r.key]
            const range = preset ? r.range(preset) : null
            const status = range && v !== undefined && v !== '' ? rangeStatus(Number(v), range) : null
            return (
              <Field key={r.key} label={`${t(r.label)}${r.unit ? `, ${r.unit}` : ''}`}>
                <input type="number" step={r.step} className="field num" value={v ?? ''} onChange={(e) => setReadings((x) => ({ ...x, [r.key]: e.target.value }))} />
                {range && <span className="mt-1 flex items-center gap-1.5 text-[11.5px] text-ink-3">{status && <StatusMark status={status} />}{t('Target {a}–{b}', { a: range.min, b: range.max })}</span>}
              </Field>
            )
          })}
          <Field label={t('Height, cm')}><input type="number" step="0.1" min="0" className="field num" value={height} onChange={(e) => setHeight(e.target.value)} /></Field>
          <Field label={t('Leaf count')}><input type="number" min="0" className="field num" value={leaves} onChange={(e) => setLeaves(e.target.value)} /></Field>
        </div>
      </fieldset>

      <Field label={t('Notes')} className="mt-4">
        <textarea rows={3} maxLength={2000} className="field h-auto py-2" placeholder={t('What you saw and what you did about it')} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <div className="mt-3 flex items-center gap-4 rounded-[4px] border border-dashed border-line-2 p-3" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]) }}>
        {photo ? <img src={photo} alt={t('Selected')} className="h-16 w-20 rounded object-cover" /> : <div className="grid h-16 w-20 place-items-center rounded bg-ivory text-ink-3"><Camera className="size-5" /></div>}
        <p className="min-w-0 flex-1 text-[12.5px] text-ink-3">{t('Photo diary. Resized to 480 px before saving.')}</p>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
        {photo ? <button type="button" className="btn btn-ghost h-8" onClick={() => setPhoto(null)}>{t('Remove')}</button>
          : <button type="button" className="btn btn-ghost h-8" onClick={() => fileRef.current?.click()}><ImagePlus className="size-4" />{t('Browse')}</button>}
      </div>
      <button className="btn btn-primary mt-4 w-full justify-center" disabled={busy || !date || dap < 0}>{busy ? t('Please wait…') : t('Save health check')}</button>
    </form>
  )
}

function HealthLog({ cycle, entries }: { cycle: GardenCycle; entries: HealthEntry[] }) {
  const { presetOf, removeHealth } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const label = useCycleLabel()
  const [remove, setRemove] = useState<HealthEntry | null>(null)
  const preset = presetOf(cycle)
  return (
    <section aria-labelledby="log-h">
      <SectionTitle id="log-h" aside={label(cycle)}>{t('Health diary')}</SectionTitle>
      {entries.length === 0 ? (
        <div className="rounded-md border border-dashed border-line-2 px-6 py-12 text-center">
          <p className="display text-[20px]">{t('No health checks yet')}</p>
          <p className="mx-auto mt-1 max-w-sm text-[13px] text-ink-3">{t('A quick check every few days makes problems easier to spot early.')}</p>
        </div>
      ) : (
        <ol className="space-y-3">
          {entries.map((h) => {
            const dap = daysBetween(parseISODate(cycle.plantingDate), parseISODate(h.observedOn))
            const shown = READINGS.filter((r) => h[r.key] != null)
            return (
              <li key={h.id} className="grid grid-cols-1 gap-4 rounded-md border border-line bg-paper p-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <StatusMark status={CONDITION_STATUS[h.condition]} label={t(CONDITION_LABEL[h.condition])} />
                    <span className="text-[12px] text-ink-3"><span className="num font-semibold text-ink">{t('Day {d}', { d: dap })}</span>, {fmtDate(h.observedOn)}</span>
                    <SourceTag kind="manual" />
                  </div>
                  {h.symptoms.length > 0 && <p className="mt-2 flex flex-wrap gap-1.5">{h.symptoms.map((s) => <span key={s} className="rounded-full bg-ivory px-2.5 py-0.5 text-[12px] text-ink-2">{t(SYMPTOM_LABEL[s])}</span>)}</p>}
                  {h.note && <p className="mt-2 text-[13.5px] leading-relaxed">{h.note}</p>}
                  {(shown.length > 0 || h.heightCm != null || h.leafCount != null) && (
                    <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ink-2">
                      {shown.map((r) => {
                        const v = h[r.key]!
                        const st = preset ? rangeStatus(v, r.range(preset)) : null
                        return <div key={r.key} className="flex items-center gap-1"><dt>{t(r.label)}</dt><dd className="num font-semibold text-ink">{v}{r.unit ? ` ${r.unit}` : ''}</dd>{st && st !== 'ok' && <StatusMark status={st} />}</div>
                      })}
                      {h.heightCm != null && <div className="flex gap-1"><dt>{t('Height')}</dt><dd className="num font-semibold text-ink">{h.heightCm} cm</dd></div>}
                      {h.leafCount != null && <div className="flex gap-1"><dt>{t('Leaves')}</dt><dd className="num font-semibold text-ink">{h.leafCount}</dd></div>}
                    </dl>
                  )}
                  <button className="mt-2 inline-flex items-center gap-1 text-[12px] text-ink-3 hover:text-crit" onClick={() => setRemove(h)}><Trash2 className="size-3.5" />{t('Delete')}</button>
                </div>
                {h.photo && <img src={h.photo} alt={t('Plants on day {d}', { d: dap })} className="h-28 w-full rounded object-cover sm:w-40" />}
              </li>
            )
          })}
        </ol>
      )}
      {remove && (
        <Confirm title={t('Delete this health check?')} body={t("The entry from {date} will be removed. This can't be undone.", { date: fmtDate(remove.observedOn) })}
          confirmLabel={t('Delete')} tone="danger" onCancel={() => setRemove(null)}
          onConfirm={async () => {
            try { await removeHealth(remove); toast({ tone: 'info', title: t('Health check deleted') }) }
            catch (e) { toast({ tone: 'error', title: t('Could not delete'), body: t((e as Error).message) }) }
            setRemove(null)
          }} />
      )}
    </section>
  )
}
