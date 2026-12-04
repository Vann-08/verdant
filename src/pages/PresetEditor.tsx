import { useId, useState } from 'react'
import { X } from 'lucide-react'
import type { ArtForm, Difficulty, PhaseSpec, PlantPreset, Range } from '../domain/types'
import { ART_FORMS, PRESETS } from '../data/presets'
import { Drawer, Tip } from '../components/ui/primitives'
import { PlantArt } from '../components/viz/PlantArt'
import { calcDLI, round } from '../lib/horticulture'
import { fmt } from '../lib/metrics'
import { METRIC_META } from '../services/sensors'
import { useT } from '../i18n'

const TONES = ['#7FA35A', '#5E8F4E', '#3F7A45', '#2F5E3E', '#5C9A6A', '#8AA34A', '#B5483C', '#C0782E', '#7A5A9A']
const METHODS = ['NFT hydroponics', 'Deep water culture', 'Ebb and flow', 'Substrate drip', 'Aeroponics', 'Microgreen trays']

const blank = (from: PlantPreset): PlantPreset => ({
  ...structuredClone(from),
  id: `custom-${Math.random().toString(36).slice(2, 9)}`,
  custom: true,
  commonName: '',
  scientificName: '',
  summary: '',
  notes: [],
})

/** Form for creating or editing a custom plant preset. */
export function PresetEditor({ initial, onSave, onClose }: { initial?: PlantPreset; onSave: (p: PlantPreset) => void; onClose: () => void }) {
  const editing = !!initial?.custom
  const { t } = useT()
  const [base, setBase] = useState(initial?.custom ? initial.id : (initial?.id ?? 'lettuce'))
  const [p, setP] = useState<PlantPreset>(() => (initial?.custom ? structuredClone(initial) : { ...blank(initial ?? PRESETS[0]), commonName: initial ? `${t(initial.commonName)} (${t('custom')})` : '', scientificName: initial?.scientificName ?? '' }))
  const [notesText, setNotesText] = useState((initial?.custom ? initial.notes : []).join('\n'))
  const [tried, setTried] = useState(false)

  const set = <K extends keyof PlantPreset>(k: K, v: PlantPreset[K]) => setP((x) => ({ ...x, [k]: v }))
  const dli = calcDLI(p.ppfd.target, p.photoperiod)
  const cycle = p.phases.reduce((s, x) => s + x.days, 0)

  const startFrom = (id: string) => {
    const src = PRESETS.find((x) => x.id === id)!
    setBase(id)
    setP((x) => ({ ...structuredClone(src), id: x.id, custom: true, commonName: x.commonName, scientificName: x.scientificName, summary: x.summary, notes: x.notes }))
  }

  const ranges: [string, Range][] = [
    ['Day temperature', p.temperature.day], ['Night temperature', p.temperature.night], ['Humidity', p.humidity], ['CO₂', p.co2],
    ['PPFD', p.ppfd], ['DLI', p.dli], ['Substrate moisture', p.substrateMoisture], ['Water temperature', p.waterTemp], ['EC', p.ec], ['pH', p.ph], ['Growing duration', p.cycleDays],
  ]
  const errors: string[] = []
  if (!p.commonName.trim()) errors.push(t('Give the plant a name.'))
  ranges.forEach(([k, r]) => { if (!(r.min < r.max)) errors.push(t('{k}: minimum must be lower than maximum.', { k: t(k) })) })
  if (p.ppfd.target < p.ppfd.min || p.ppfd.target > p.ppfd.max) errors.push(t('PPFD target must sit inside its range.'))
  if (p.phases.some((x) => !(x.days > 0))) errors.push(t('Every growth phase needs at least 1 day.'))
  if (!(p.photoperiod > 0 && p.photoperiod <= 24)) errors.push(t('Photoperiod must be between 1 and 24 hours.'))
  if (!(p.irrigation.intervalMin > 0 && p.irrigation.durationSec > 0)) errors.push(t('Irrigation interval and duration must be above zero.'))

  const save = () => {
    setTried(true)
    if (errors.length) return
    const out: PlantPreset = {
      ...p,
      commonName: p.commonName.trim(),
      scientificName: p.scientificName.trim() || t('Species not set'),
      summary: p.summary.trim() || t('Custom preset based on {name}.', { name: t(PRESETS.find((x) => x.id === base)?.commonName ?? 'a built-in crop').toLowerCase() }),
      notes: notesText.split('\n').map((s) => s.trim()).filter(Boolean),
      dli: { ...p.dli, target: round(dli, 1) },
      light: { ...p.light, vegetative: { ppfd: p.ppfd.target, photoperiod: p.photoperiod } },
      custom: true,
    }
    onSave(out)
  }

  return (
    <Drawer onClose={onClose} labelledBy="editor-title">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-6">
        <h2 id="editor-title" className="display text-[22px]">{editing ? t('Edit {name}', { name: initial!.commonName }) : t('Add a plant')}</h2>
        <button onClick={onClose} className="grid size-9 place-items-center rounded-full hover:bg-[#ebeae0]" aria-label={t('Close')}><X className="size-5" /></button>
      </div>

      <form className="flex-1 overflow-y-auto" onSubmit={(e) => { e.preventDefault(); save() }}>
        <div className="grid gap-0 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Identity + preview */}
          <div className="space-y-5 border-line bg-paper p-6 md:border-r">
            <div className="relative flex h-48 items-end justify-center overflow-hidden rounded-md bg-forest-2">
              <div className="absolute inset-x-[14%] top-3 h-[5px] rounded-full bg-[#f4f7e4] shadow-[0_0_18px_4px_rgb(238_243_207/.35)]" />
              <div className="absolute inset-x-0 bottom-0 h-[22%] bg-forest" />
              <PlantArt id={p.art} tone={p.tone} className="relative h-full w-auto" />
            </div>

            {!editing && (
              <Field label="Start from" hint="Copies every target from a built-in crop. Adjust what differs.">
                <select className="field" value={base} onChange={(e) => startFrom(e.target.value)}>
                  {PRESETS.map((x) => <option key={x.id} value={x.id}>{t(x.commonName)}</option>)}
                </select>
              </Field>
            )}
            <Field label="Common name"><input className={`field ${tried && !p.commonName.trim() ? '!border-crit' : ''}`} value={p.commonName} onChange={(e) => set('commonName', e.target.value)} placeholder={t('e.g. Red oak lettuce')} autoFocus /></Field>
            <Field label="Scientific name"><input className="field italic" value={p.scientificName} onChange={(e) => set('scientificName', e.target.value)} placeholder={t('e.g. Lactuca sativa')} /></Field>
            <Field label="Family"><input className="field" value={p.family} onChange={(e) => set('family', e.target.value)} /></Field>
            <Field label="Description"><textarea rows={3} className="field h-auto py-2" value={p.summary} onChange={(e) => set('summary', e.target.value)} placeholder={t('What makes this crop different, risks to watch')} /></Field>

            <div>
              <p className="mb-2 text-[13px] font-medium text-ink-2">{t('Illustration')}</p>
              <div className="grid grid-cols-4 gap-2">
                {ART_FORMS.map((a) => (
                  <button type="button" key={a.art} onClick={() => set('art', a.art as ArtForm)} aria-pressed={p.art === a.art} title={t(a.label)}
                    className={`grid aspect-square place-items-center rounded-[4px] border bg-forest-2 transition-colors ${p.art === a.art ? 'border-lime ring-2 ring-botanical' : 'border-transparent hover:border-sage'}`}>
                    <PlantArt id={a.art} tone={p.tone} className="size-full" pot={false} />
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={t('Colour')}>
                {TONES.map((c) => (
                  <button type="button" key={c} role="radio" aria-checked={p.tone === c} aria-label={t('Colour {c}', { c })} onClick={() => set('tone', c)}
                    className={`size-7 rounded-full border-2 ${p.tone === c ? 'border-forest' : 'border-transparent'}`} style={{ background: c }} />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Difficulty">
                <select className="field" value={p.difficulty} onChange={(e) => set('difficulty', e.target.value as Difficulty)}>
                  {['Easy', 'Moderate', 'Advanced'].map((d) => <option key={d} value={d}>{t(d)}</option>)}
                </select>
              </Field>
              <Field label="Growing method">
                <select className="field" value={p.method} onChange={(e) => set('method', e.target.value)}>
                  {[...new Set([p.method, ...METHODS])].map((m) => <option key={m} value={m}>{t(m)}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Method note"><input className="field" value={p.methodNote} onChange={(e) => set('methodNote', e.target.value)} /></Field>
          </div>

          {/* Targets */}
          <div className="space-y-7 p-6">
            <Section title="Climate">
              <RangeRow label="Day temperature" unit="°C" r={p.temperature.day} step={0.5} onChange={(r) => set('temperature', { ...p.temperature, day: r })} />
              <RangeRow label="Night temperature" unit="°C" r={p.temperature.night} step={0.5} onChange={(r) => set('temperature', { ...p.temperature, night: r })} />
              <RangeRow label="Relative humidity" unit="%" r={p.humidity} onChange={(r) => set('humidity', r)} />
              <RangeRow label="CO₂" unit="ppm" r={p.co2} step={50} onChange={(r) => set('co2', r)} />
            </Section>

            <Section title="Lighting">
              <RangeRow label="PPFD range" unit="µmol/m²/s" r={p.ppfd} step={10} help={METRIC_META.ppfd.help} onChange={(r) => set('ppfd', { ...p.ppfd, ...r })} />
              <div className="grid grid-cols-2 gap-3">
                <Num label="PPFD target" unit="µmol/m²/s" v={p.ppfd.target} step={5} onChange={(v) => set('ppfd', { ...p.ppfd, target: v })} />
                <Num label="Photoperiod" unit="h" v={p.photoperiod} step={0.5} onChange={(v) => set('photoperiod', v)} />
              </div>
              <RangeRow label="Recommended DLI" unit="mol/m²/day" r={p.dli} step={0.5} help={METRIC_META.dli.help} onChange={(r) => set('dli', { ...p.dli, ...r })} />
              <div className={`flex items-center justify-between rounded-[4px] border px-4 py-3 ${dli >= p.dli.min && dli <= p.dli.max ? 'border-botanical/30 bg-lime-2/50' : 'border-warn/40 bg-[#fbf1df]'}`}>
                <p className="text-[12.5px] text-ink-2">{t('Target DLI from PPFD × photoperiod')}</p>
                <p className="display num text-[24px] leading-none">{fmt(dli, 1)}<span className="ml-1 font-sans text-[12px] text-ink-3">mol/m²/day</span></p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Num label="Seedling PPFD" unit="µmol/m²/s" v={p.light.seedling.ppfd} step={5} onChange={(v) => set('light', { ...p.light, seedling: { ...p.light.seedling, ppfd: v } })} />
                <Num label="Seedling photoperiod" unit="h" v={p.light.seedling.photoperiod} step={0.5} onChange={(v) => set('light', { ...p.light, seedling: { ...p.light.seedling, photoperiod: v } })} />
              </div>
              <label className="flex items-center gap-2 text-[13px] text-ink-2">
                <input type="checkbox" checked={!!p.light.flowering} onChange={(e) => set('light', { ...p.light, flowering: e.target.checked ? { ppfd: Math.round(p.ppfd.target * 1.1), photoperiod: p.photoperiod } : null })} className="size-4 accent-[#315C45]" />
                {t('Fruiting crop, add a flowering light recipe')}
              </label>
              {p.light.flowering && (
                <div className="grid grid-cols-2 gap-3">
                  <Num label="Flowering PPFD" unit="µmol/m²/s" v={p.light.flowering.ppfd} step={5} onChange={(v) => set('light', { ...p.light, flowering: { ...p.light.flowering!, ppfd: v } })} />
                  <Num label="Flowering photoperiod" unit="h" v={p.light.flowering.photoperiod} step={0.5} onChange={(v) => set('light', { ...p.light, flowering: { ...p.light.flowering!, photoperiod: v } })} />
                </div>
              )}
            </Section>

            <Section title="Root zone and irrigation">
              <RangeRow label="Substrate moisture" unit="%" r={p.substrateMoisture} onChange={(r) => set('substrateMoisture', r)} />
              <RangeRow label="Water temperature" unit="°C" r={p.waterTemp} step={0.5} onChange={(r) => set('waterTemp', r)} />
              <RangeRow label="EC" unit="mS/cm" r={p.ec} step={0.1} onChange={(r) => set('ec', r)} />
              <RangeRow label="pH" unit="" r={p.ph} step={0.1} onChange={(r) => set('ph', r)} />
              <div className="grid grid-cols-2 gap-3">
                <Num label="Irrigate every" unit="min" v={p.irrigation.intervalMin} step={15} onChange={(v) => set('irrigation', { ...p.irrigation, intervalMin: v })} />
                <Num label="Pulse duration" unit="min" v={round(p.irrigation.durationSec / 60, 1)} step={0.5} onChange={(v) => set('irrigation', { ...p.irrigation, durationSec: Math.round(v * 60) })} />
              </div>
            </Section>

            <Section title="Growth cycle">
              <RangeRow label="Days to first harvest" unit="days" r={p.cycleDays} onChange={(r) => set('cycleDays', r)} />
              <div>
                <p className="mb-2 flex items-baseline justify-between text-[13px] font-medium text-ink-2">{t('Phase lengths')} <span className="num text-[12px] font-normal text-ink-3">{t('{n} days in total', { n: cycle })}</span></p>
                <div className="grid grid-cols-5 gap-2">
                  {p.phases.map((ph, i) => (
                    <label key={ph.key} className="min-w-0">
                      <span className="mb-1 block truncate text-[11.5px] text-ink-3">{t(ph.label)}</span>
                      <input type="number" min={1} className="field num px-2" value={ph.days} aria-label={t('{p} days', { p: t(ph.label) })}
                        onChange={(e) => set('phases', p.phases.map((x, j): PhaseSpec => (j === i ? { ...x, days: Number(e.target.value) } : x)))} />
                    </label>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <Num label="Yield per plant" unit="g" v={p.yieldPerPlantG} step={5} onChange={(v) => set('yieldPerPlantG', v)} />
                <Num label="Height at harvest" unit="cm" v={p.maxHeightCm} onChange={(v) => set('maxHeightCm', v)} />
                <Num label="Water uptake" unit="L/day" v={p.waterPerPlantL} step={0.01} onChange={(v) => set('waterPerPlantL', v)} />
              </div>
              <Field label="Grower notes" hint="One per line. Shown on the preset."><textarea rows={3} className="field h-auto py-2" value={notesText} onChange={(e) => setNotesText(e.target.value)} /></Field>
            </Section>
          </div>
        </div>

        <div className="sticky bottom-0 border-t border-line bg-paper/95 px-6 py-4 backdrop-blur">
          {tried && errors.length > 0 && (
            <ul className="mb-3 space-y-0.5 text-[12.5px] text-crit" role="alert">{errors.slice(0, 4).map((e) => <li key={e}>{e}</li>)}</ul>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-ghost" onClick={onClose}>{t('Cancel')}</button>
            <button type="submit" className="btn btn-primary">{t(editing ? 'Save changes' : 'Add to library')}</button>
          </div>
        </div>
      </form>
    </Drawer>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { t } = useT()
  return <section className="space-y-3"><h3 className="border-b border-line pb-2 text-[13.5px] font-semibold">{t(title)}</h3>{children}</section>
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const { t } = useT()
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t(label)}</span>
      {children}
      {hint && <span className="mt-1 block text-[11.5px] text-ink-3">{t(hint)}</span>}
    </label>
  )
}

function Num({ label, unit, v, step = 1, onChange }: { label: string; unit: string; v: number; step?: number; onChange: (v: number) => void }) {
  const id = useId()
  const { t } = useT()
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block truncate text-[12.5px] text-ink-2">{t(label)}</label>
      <div className="relative">
        <input id={id} type="number" step={step} className="field num pr-14" value={Number.isFinite(v) ? v : ''} onChange={(e) => onChange(Number(e.target.value))} />
        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-ink-3">{t(unit)}</span>
      </div>
    </div>
  )
}

function RangeRow({ label, unit, r, step = 1, onChange, help }: { label: string; unit: string; r: Range; step?: number; onChange: (r: Range) => void; help?: string }) {
  const bad = !(r.min < r.max)
  const { t } = useT()
  return (
    <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
      <span className="flex min-w-0 items-center gap-1 text-[13px] text-ink-2"><span className="truncate">{t(label)}</span>{help && <Tip text={help} />}</span>
      <input type="number" step={step} className={`field num ${bad ? '!border-crit' : ''}`} value={r.min} aria-label={t('{k} minimum', { k: t(label) })} onChange={(e) => onChange({ ...r, min: Number(e.target.value) })} />
      <div className="relative">
        <input type="number" step={step} className={`field num ${unit ? 'pr-16' : ''} ${bad ? '!border-crit' : ''}`} value={r.max} aria-label={t('{k} maximum', { k: t(label) })} onChange={(e) => onChange({ ...r, max: Number(e.target.value) })} />
        {unit && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10.5px] text-ink-3">{t(unit)}</span>}
      </div>
    </div>
  )
}

