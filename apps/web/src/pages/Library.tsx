import { useMemo, useState } from 'react'
import { CalendarDays, Check, Copy, Pencil, Plus, Search, Trash2, X } from 'lucide-react'
import type { Difficulty, PageKey, PlantPreset } from '../domain/types'
import { PresetEditor } from './PresetEditor'
import { leadOf, useApp } from '../store/AppStore'
import { PlantArt } from '../components/viz/PlantArt'
import { Confirm, Drawer, PageHeader, Segmented, Slider, SourceTag, Tip } from '../components/ui/primitives'
import { useToast } from '../components/ui/Toast'
import { addDays, calcDLI, fmtDate, lightsEndTime, parseISODate, toISODate } from '../lib/horticulture'
import { cycleAt, sortZoneIds } from '../lib/layout'
import { fmt } from '../lib/metrics'
import { METRIC_META } from '../services/sensors'
import { useT } from '../i18n'

const cardProps = (open: () => void) => ({
  role: 'button' as const, tabIndex: 0, onClick: open,
  onKeyDown: (e: React.KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open() } },
})

function Plate({ p, className = '', lit = true }: { p: PlantPreset; className?: string; lit?: boolean }) {
  const { t } = useT()
  return (
    <div className={`relative flex items-end justify-center overflow-hidden bg-forest-2 ${className}`}>
      <div className="absolute inset-x-[14%] top-3 h-[5px] rounded-full bg-[#f4f7e4] shadow-[0_0_18px_4px_rgb(238_243_207/.35)]" style={{ opacity: lit ? 1 : 0.2 }} />
      <div className="absolute inset-x-[10%] top-[18px] bottom-0" style={{ background: 'linear-gradient(to bottom, rgb(238 243 207 / .16), transparent 70%)', clipPath: 'polygon(6% 0, 94% 0, 100% 100%, 0 100%)' }} />
      <div className="absolute inset-x-0 bottom-0 h-[22%] bg-forest" />
      <PlantArt id={p.art} tone={p.tone} className="relative h-full max-h-[300px] w-auto" title={t('Illustration of {name}', { name: p.commonName })} />
    </div>
  )
}

function Difficulty({ d }: { d: Difficulty }) {
  const n = d === 'Easy' ? 1 : d === 'Moderate' ? 2 : 3
  const { t } = useT()
  return (
    <span className="inline-flex items-center gap-1.5" aria-label={t('Difficulty: {d}', { d })}>
      <span className="flex gap-[3px]">{[1, 2, 3].map((i) => <span key={i} className={`h-2.5 w-1 rounded-[1px] ${i <= n ? 'bg-forest' : 'bg-line-2'}`} />)}</span>
      {t(d)}
    </span>
  )
}

function Specs({ p, dense }: { p: PlantPreset; dense?: boolean }) {
  const { t } = useT()
  const rows: [string, React.ReactNode, string?][] = [
    ['Growing duration', t('{a}–{b} days', { a: p.cycleDays.min, b: p.cycleDays.max })],
    ['Temperature', t('{a}–{b} °C day', { a: p.temperature.day.min, b: p.temperature.day.max })],
    ['Humidity', `${p.humidity.min}–${p.humidity.max} % RH`],
    ['PPFD', `${p.ppfd.min}–${p.ppfd.max} µmol/m²/s`, METRIC_META.ppfd.help],
    ['DLI', `${p.dli.min}–${p.dli.max} mol/m²/day`, METRIC_META.dli.help],
    ['Photoperiod', t('{h} h light', { h: p.photoperiod })],
    ['Method', t(p.method)],
    ['Difficulty', <Difficulty key="difficulty" d={p.difficulty} />],
  ]
  return (
    <dl className={`divide-y divide-line text-[12.5px] ${dense ? '' : ''}`}>
      {rows.map(([k, v, help]) => (
        <div key={k} className="flex items-baseline justify-between gap-3 py-[7px]">
          <dt className="flex items-center gap-1 text-ink-3">{t(k)}{help && <Tip text={help} />}</dt>
          <dd className="num text-right font-medium text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function Library({ go }: { go: (p: PageKey) => void }) {
  const { state, presets, dispatch } = useApp()
  const toast = useToast()
  const [open, setOpen] = useState<PlantPreset | null>(null)
  const [editor, setEditor] = useState<{ initial?: PlantPreset } | null>(null)
  const [q, setQ] = useState('')
  const [level, setLevel] = useState<'all' | Difficulty>('all')
  const { t } = useT()

  const list = useMemo(() => presets.filter((p) =>
    (level === 'all' || p.difficulty === level) &&
    (q === '' || `${p.commonName} ${t(p.commonName)} ${p.scientificName} ${p.method} ${t(p.method)}`.toLowerCase().includes(q.toLowerCase())),
  ), [q, level, presets, t])

  const leadCycle = leadOf(state)
  const active = presets.find((p) => p.id === leadCycle.presetId)!
  const rest = list.filter((p) => p.id !== active.id)
  const showActive = list.some((p) => p.id === active.id)

  return (
    <div>
      <PageHeader
        title={t('Plant library')}
        lede={t(state.customPresets.length ? '{n} crop presets with climate, lighting and irrigation targets, {c} of them your own. Open a preset to plan a cycle and activate it across the growing room.' : '{n} crop presets with climate, lighting and irrigation targets. Open a preset to plan a cycle and activate it across the growing room.', { n: presets.length, c: state.customPresets.length })}
      >
        <button className="btn btn-primary" onClick={() => setEditor({})}><Plus className="size-4" /> {t('Add plant')}</button>
        <label className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-3" />
          <input className="field w-56 pl-8" placeholder={t('Search crops or methods')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={t('Search presets')} />
        </label>
        <Segmented ariaLabel={t('Filter by difficulty')} value={level} onChange={setLevel} size="md"
          options={[{ value: 'all', label: t('All') }, { value: 'Easy', label: t('Easy') }, { value: 'Moderate', label: t('Moderate') }, { value: 'Advanced', label: t('Advanced') }]} />
      </PageHeader>

      {showActive && (
        <div {...cardProps(() => setOpen(active))} className="group mb-6 cursor-pointer grid w-full overflow-hidden rounded-md border border-botanical/40 bg-paper text-left transition-shadow hover:shadow-[0_10px_30px_-18px_rgb(20_43_36/.5)] md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <Plate p={active} className="h-60 md:h-full md:min-h-[300px]" />
          <div className="flex flex-col gap-4 p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-[3px] bg-lime px-2 py-0.5 text-[11.5px] font-semibold text-forest"><Check className="size-3" /> {t('Growing now')}</span>
                <h2 className="display mt-2 text-[32px] font-[400] leading-tight">{t(active.commonName)}</h2>
                <p className="display text-[15px] italic text-ink-3">{active.scientificName}</p>
              </div>
              <span className="text-[12.5px] font-medium text-botanical group-hover:underline">{t('Plan a new cycle')}</span>
            </div>
            <p className="max-w-xl text-[13.5px] leading-relaxed text-ink-2">{t(active.summary)}</p>
            <div className="grid gap-x-8 sm:grid-cols-2"><Specs p={{ ...active }} /></div>
          </div>
        </div>
      )}

      {rest.length === 0 && !showActive && (
        <div className="rounded-md border border-dashed border-line-2 p-10 text-center">
          <p className="display text-[20px]">{t('No presets match "{q}"', { q })}</p>
          <p className="mt-1 text-[13px] text-ink-3">{t('Try a crop name like basil, or a method like NFT.')}</p>
          <button className="btn btn-ghost mt-4" onClick={() => { setQ(''); setLevel('all') }}>{t('Clear filters')}</button>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {rest.map((p) => (
          <div key={p.id} {...cardProps(() => setOpen(p))} className="group flex cursor-pointer flex-col overflow-hidden rounded-md border border-line bg-paper text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-botanical/50 hover:shadow-[0_14px_30px_-20px_rgb(20_43_36/.55)]">
            <Plate p={p} className="h-44" />
            <div className="flex flex-1 flex-col px-4 pb-3 pt-4">
              <div className="flex items-start justify-between gap-2">
                <h3 className="display min-w-0 text-[22px] leading-tight">{t(p.commonName)}</h3>
                {state.cycles.some((c) => c.presetId === p.id) && <span className="mt-1 inline-flex shrink-0 items-center gap-1 rounded-[3px] bg-lime px-1.5 py-0.5 text-[10.5px] font-semibold text-forest"><Check className="size-3" />{t('Growing now')}</span>}
                {p.custom && <span className="mt-1 shrink-0 rounded-[3px] border border-amber-ink/40 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-ink">{t('Custom')}</span>}
              </div>
              <p className="display mb-2 truncate text-[13.5px] italic text-ink-3">{p.scientificName}</p>
              <Specs p={p} dense />
              <span className="mt-auto pt-3 text-[12.5px] font-medium text-botanical opacity-70 transition-opacity group-hover:opacity-100">{t('Configure preset')}</span>
            </div>
          </div>
        ))}
        <button onClick={() => setEditor({})} className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-md border border-dashed border-line-2 p-6 text-center transition-colors hover:border-botanical hover:bg-lime-2/30">
          <span className="grid size-11 place-items-center rounded-full bg-forest text-lime"><Plus className="size-5" /></span>
          <span className="display text-[20px]">{t('Add a plant')}</span>
          <span className="max-w-[220px] text-[12.5px] text-ink-3">{t('Start from a built-in crop and set your own climate, light and irrigation targets.')}</span>
        </button>
      </div>

      {open && <PresetPanel p={open} onClose={() => setOpen(null)} onActivated={() => { setOpen(null); go('overview') }}
        onEdit={(p) => { setOpen(null); setEditor({ initial: p }) }}
        onDeleted={() => setOpen(null)} />}
      {editor && (
        <PresetEditor initial={editor.initial} onClose={() => setEditor(null)} onSave={(p) => {
          const isNew = !state.customPresets.some((x) => x.id === p.id)
          dispatch({ type: 'preset/save', preset: p })
          setEditor(null)
          setOpen(p)
          toast({ tone: 'success', title: t(isNew ? '{name} added to the library' : '{name} updated', { name: p.commonName }), body: isNew ? t('Configure a cycle below to start growing it.') : undefined })
        }} />
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------

function PresetPanel({ p, onClose, onActivated, onEdit, onDeleted }: { p: PlantPreset; onClose: () => void; onActivated: () => void; onEdit: (p: PlantPreset) => void; onDeleted: () => void }) {
  const { state, cycle: leadCycle, preset: leadPreset, presetOf, zones: allZones, dispatch, plant } = useApp()
  const toast = useToast()
  const mine = state.cycles.find((c) => c.presetId === p.id)
  const isCurrent = !!mine
  const { t } = useT()

  // Start from this crop's own tiers, else the first rack with nothing planted.
  const freeRack = state.layout.find((r) => allZones.every((z) => z.rack !== r.id || !cycleAt(state.cycles, z.id)))
  const [plantingDate, setPlantingDate] = useState(toISODate(new Date()))
  const [zones, setZones] = useState<string[]>(mine ? mine.zoneIds : freeRack ? allZones.filter((z) => z.rack === freeRack.id).map((z) => z.id) : [])
  const [plants, setPlants] = useState(mine ? mine.plantCount : 240)
  const [leadPick, setLeadPick] = useState(mine ? mine.id === leadCycle.id : false)
  const [ppfd, setPpfd] = useState(p.light.vegetative.ppfd)
  const [hours, setHours] = useState(p.light.vegetative.photoperiod)
  const [start, setStart] = useState(state.lighting.startTime)
  const [interval, setIntervalMin] = useState(p.irrigation.intervalMin)
  const [duration, setDuration] = useState(p.irrigation.durationSec)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const capacity = allZones.filter((z) => zones.includes(z.id)).reduce((s, z) => s + z.capacity, 0)
  // Crops whose tiers this selection takes over.
  const replaced = state.cycles.filter((c) => c.zoneIds.some((z) => zones.includes(z)))
  const takesAllOf = (c: { zoneIds: string[] }) => c.zoneIds.every((z) => zones.includes(z))
  // The new crop must lead when the leading crop loses all its tiers.
  const mustLead = takesAllOf(leadCycle)
  const lead = mustLead || leadPick
  const dli = calcDLI(ppfd, hours)
  const dliOk = dli >= p.dli.min && dli <= p.dli.max
  const totalDays = p.phases.reduce((s, x) => s + x.days, 0)
  const harvestStart = addDays(parseISODate(plantingDate || toISODate(new Date())), totalDays - p.phases[p.phases.length - 1].days)

  const errors: string[] = []
  if (!plantingDate) errors.push(t('Choose a planting date.'))
  if (zones.length === 0) errors.push(t('Select at least one growing zone.'))
  if (plants < 1) errors.push(t('Enter how many plants you are cultivating.'))
  if (plants > capacity && zones.length) errors.push(t('{n} plants exceed the {c} sites in the selected zones.', { n: plants, c: capacity }))

  const activate = async () => {
    setBusy(true)
    try {
      await plant({ presetId: p.id, plantingDate, plantCount: plants, zoneIds: zones, ppfd, photoperiod: hours, startTime: start, intervalMin: interval, durationSec: duration, lead })
    } catch (e) {
      setBusy(false)
      toast({ tone: 'error', title: t('Could not plant {name}', { name: t(p.commonName) }), body: t((e as Error).message) })
      return
    }
    {
      setBusy(false)
      setConfirm(false)
      toast(lead
        ? { tone: 'success', title: t('{name} preset activated', { name: t(p.commonName) }), body: t('Targets, lighting ({ppfd} µmol/m²/s for {h} h) and irrigation are now set for {n} zones.', { ppfd, h: hours, n: zones.length }) }
        : { tone: 'success', title: t('{name} planted', { name: t(p.commonName) }), body: t('{n} plants in {zones}. Room climate still follows {lead}.', { n: plants, zones: sortZoneIds(state.layout, zones).join(', '), lead: t(leadPreset.commonName) }) })
      onActivated()
    }
  }

  const toggleZone = (id: string) => setZones((z) => (z.includes(id) ? z.filter((x) => x !== id) : sortZoneIds(state.layout, [...z, id])))
  const toggleRack = (rack: string) => {
    const ids = allZones.filter((z) => z.rack === rack).map((z) => z.id)
    const all = ids.every((id) => zones.includes(id))
    setZones((z) => (all ? z.filter((x) => !ids.includes(x)) : sortZoneIds(state.layout, [...new Set([...z, ...ids])])))
  }

  return (
    <Drawer onClose={onClose} labelledBy="preset-title">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-6">
        <p className="text-[13px] text-ink-3">{t(p.custom ? 'Custom plant' : 'Built-in preset')}</p>
        <div className="flex items-center gap-1.5">
          {p.custom ? (
            <>
              <button className="btn btn-ghost h-8 px-3" onClick={() => onEdit(p)}><Pencil className="size-3.5" /> {t('Edit')}</button>
              <button className="btn btn-danger h-8 px-3" onClick={() => setConfirmDelete(true)} disabled={isCurrent} title={isCurrent ? t('This plant is growing now. End its cycle first.') : undefined}><Trash2 className="size-3.5" /> {t('Delete')}</button>
            </>
          ) : (
            <button className="btn btn-ghost h-8 px-3" onClick={() => onEdit(p)}><Copy className="size-3.5" /> {t('Duplicate as custom')}</button>
          )}
        </div>
        <button onClick={onClose} className="grid size-9 place-items-center rounded-full hover:bg-[#ebeae0]" aria-label={t('Close')}><X className="size-5" /></button>
      </div>

      <div className="grid flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        {/* Profile */}
        <div className="border-line md:border-r">
          <Plate p={p} className="h-56" />
          <div className="space-y-6 p-6">
            <div>
              <h2 id="preset-title" className="display text-[32px] leading-tight">{t(p.commonName)}</h2>
              <p className="display text-[15px] italic text-ink-3">{p.scientificName}, {p.family}</p>
              <p className="mt-3 text-[13.5px] leading-relaxed text-ink-2">{t(p.summary)}</p>
            </div>

            <section>
              <div className="mb-2 flex items-center justify-between"><h3 className="text-[13px] font-semibold">{t('Recommended conditions')}</h3><SourceTag kind="preset" /></div>
              <dl className="divide-y divide-line border-y border-line text-[12.5px]">
                {[
                  ['Air temperature, day', `${p.temperature.day.min}–${p.temperature.day.max} °C`],
                  ['Air temperature, night', `${p.temperature.night.min}–${p.temperature.night.max} °C`],
                  ['Relative humidity', `${p.humidity.min}–${p.humidity.max} %`],
                  ['CO₂', `${p.co2.min}–${p.co2.max} ppm`],
                  ['Substrate moisture', `${p.substrateMoisture.min}–${p.substrateMoisture.max} %`],
                  ['Water temperature', `${p.waterTemp.min}–${p.waterTemp.max} °C`],
                  ['EC', `${p.ec.min}–${p.ec.max} mS/cm`],
                  ['pH', `${p.ph.min}–${p.ph.max}`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-[7px]"><dt className="text-ink-3">{t(k)}</dt><dd className="num font-medium">{v}</dd></div>
                ))}
              </dl>
            </section>

            <section>
              <h3 className="mb-2 text-[13px] font-semibold">{t('Recommended lighting schedule')}</h3>
              <table className="w-full text-[12.5px]">
                <thead><tr className="border-b border-line text-left text-ink-3"><th className="py-1.5 font-normal">{t('Profile')}</th><th className="font-normal">PPFD</th><th className="font-normal">{t('Hours')}</th><th className="text-right font-normal">DLI</th></tr></thead>
                <tbody className="num divide-y divide-line">
                  {(['seedling', 'vegetative', 'flowering'] as const).map((k) => {
                    const r = p.light[k]
                    return (
                      <tr key={k}>
                        <td className="py-[7px] text-ink-2">{t(k[0].toUpperCase() + k.slice(1))}</td>
                        {r ? <><td>{r.ppfd}</td><td>{r.photoperiod} {t('h')}</td><td className="text-right font-medium">{fmt(calcDLI(r.ppfd, r.photoperiod), 1)}</td></>
                          : <td colSpan={3} className="text-ink-3">{t('Not used, leafy crops are harvested before flowering')}</td>}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>

            <section>
              <h3 className="mb-2 text-[13px] font-semibold">{t('Estimated harvest period')}</h3>
              <p className="text-[13px] leading-relaxed text-ink-2">
                {t('First harvest {a}–{b} days after sowing. Grown with {m}: {note}', { a: p.cycleDays.min, b: p.cycleDays.max, m: t(p.method).toLowerCase(), note: t(p.methodNote) })}
              </p>
              <ul className="mt-3 space-y-1.5 text-[12.5px] text-ink-2">
                {p.notes.map((n) => <li key={n} className="flex gap-2"><span className="mt-[7px] size-1 shrink-0 rounded-full bg-botanical" />{t(n)}</li>)}
              </ul>
            </section>
          </div>
        </div>

        {/* Configuration */}
        <form className="space-y-7 bg-paper p-6" onSubmit={(e) => { e.preventDefault(); if (!errors.length) setConfirm(true) }}>
          <div>
            <h3 className="display text-[22px]">{t('Configure this cycle')}</h3>
            <p className="text-[12.5px] text-ink-3">{t('Defaults come from the preset. Anything you change here is saved as a manual setting.')}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 flex items-center gap-1.5 text-[13px] font-medium text-ink-2"><CalendarDays className="size-3.5" /> {t('Planting date')}</span>
              <input type="date" className="field num" value={plantingDate} onChange={(e) => setPlantingDate(e.target.value)} required />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t('Number of plants')}</span>
              <input type="number" min={1} className="field num" value={plants} onChange={(e) => setPlants(Math.max(0, Number(e.target.value)))} />
            </label>
          </div>

          <fieldset>
            <legend className="mb-2 flex w-full items-baseline justify-between text-[13px] font-medium text-ink-2">
              {t('Growing zones')} <span className="num text-[12px] font-normal text-ink-3">{t('{n} selected, {c} plant sites', { n: zones.length, c: capacity })}</span>
            </legend>
            <p className="mb-2 text-[11.5px] text-ink-3">{t('Pick whole racks or single tiers. Other crops can keep growing on the tiers you leave out.')}</p>
            <div className="overflow-x-auto pb-1">
              <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${state.layout.length}, minmax(84px, 1fr))` }}>
                {state.layout.map((rack) => {
                  const ids = allZones.filter((z) => z.rack === rack.id).map((z) => z.id)
                  const whole = ids.every((id) => zones.includes(id))
                  return (
                    <div key={rack.id} className="space-y-1.5">
                      {[...ids].reverse().map((id) => {
                        const on = zones.includes(id)
                        const other = cycleAt(state.cycles, id)
                        const otherName = other && other.presetId !== p.id ? t(presetOf(other).commonName) : null
                        return (
                          <button type="button" key={id} onClick={() => toggleZone(id)} aria-pressed={on}
                            title={otherName ? t('{crop} grows here now', { crop: otherName }) : undefined}
                            className={`flex h-9 w-full items-center justify-between gap-1 rounded-[4px] border px-2.5 text-[12.5px] font-medium transition-colors ${on ? 'border-forest bg-forest text-lime' : otherName ? 'border-line-2 bg-[#f1efe4] text-ink-3 hover:border-botanical' : 'border-line-2 bg-white text-ink-2 hover:border-botanical'}`}>
                            <span>{id}</span>
                            {on ? <Check className="size-3.5 shrink-0" /> : otherName && <span className="truncate text-[10.5px] font-normal">{otherName}</span>}
                          </button>
                        )
                      })}
                      <button type="button" onClick={() => toggleRack(rack.id)} aria-pressed={whole}
                        className="w-full text-center text-[11px] text-ink-3 hover:text-botanical hover:underline">{t('Rack {rack}', { rack: rack.id })} · {t(whole ? 'clear' : 'whole rack')}</button>
                    </div>
                  )
                })}
              </div>
            </div>
            {replaced.length > 0 && (
              <p className="mt-2 rounded-[4px] border border-warn/40 bg-[#fbf1df] px-3 py-2 text-[12px] text-ink-2">
                {t('Takes over tiers from: {list}.', { list: replaced.map((c) => `${t(presetOf(c).commonName)} (${c.zoneIds.filter((z) => zones.includes(z)).join(', ')}${takesAllOf(c) ? ', ' + t('cycle ends') : ''})`).join('; ') })}
              </p>
            )}
          </fieldset>

          <div className="rounded-[4px] border border-line bg-ivory p-4">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-0.5 size-4 accent-[#1f4d3d]" checked={lead} disabled={mustLead} onChange={(e) => setLeadPick(e.target.checked)} />
              <span>
                <span className="block text-[13px] font-medium text-ink">{t('Room climate follows this crop')}</span>
                <span className="block text-[12px] text-ink-3">{mustLead
                  ? t('Required: {lead} loses all its tiers.', { lead: t(leadPreset.commonName) })
                  : t('The room has one air volume, one lighting schedule and one nutrient line. Leave this off to keep them on {lead}.', { lead: t(leadPreset.commonName) })}</span>
              </span>
            </label>
          </div>

          {lead && <>
          <div className="space-y-5">
            <Slider label={t('Lighting intensity')} help={METRIC_META.ppfd.help} unit="µmol/m²/s" value={ppfd} min={100} max={600} step={5} onChange={setPpfd}
              marks={[{ at: p.ppfd.min, label: `${p.ppfd.min}` }, { at: p.ppfd.max, label: `${p.ppfd.max}` }]} />
            <Slider label={t('Daily lighting duration')} unit="h" value={hours} min={8} max={24} step={0.5} onChange={setHours} />
            <div className={`flex items-center justify-between rounded-[4px] border px-4 py-3 ${dliOk ? 'border-botanical/30 bg-lime-2/50' : 'border-warn/40 bg-[#fbf1df]'}`}>
              <div>
                <p className="flex items-center gap-1.5 text-[12.5px] text-ink-2">{t('Resulting DLI')} <Tip text="DLI = PPFD × hours × 3600 ÷ 1,000,000" /></p>
                <p className="text-[11.5px] text-ink-3">{t('Recommended {a}–{b} mol/m²/day', { a: p.dli.min, b: p.dli.max })}</p>
              </div>
              <p className="display num text-[28px] leading-none">{fmt(dli, 1)}<span className="ml-1 font-sans text-[12px] text-ink-3">mol/m²/day</span></p>
            </div>
            {!dliOk && <p className="-mt-3 text-[12px] text-warn">{t(dli < p.dli.min ? 'Below the recommended DLI. Expect slower growth and lighter heads.' : 'Above the recommended DLI. Risk of tipburn or light stress, and higher energy use.')}</p>}
            <label className="block max-w-[200px]">
              <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t('Lights on at')}</span>
              <input type="time" className="field num" value={start} onChange={(e) => setStart(e.target.value || '06:00')} />
              <span className="mt-1 block text-[11.5px] text-ink-3">{t('Off at {time}', { time: lightsEndTime({ ...state.lighting, startTime: start, photoperiod: hours }) })}</span>
            </label>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            <Slider label={t('Irrigation every')} unit="min" value={interval} min={15} max={360} step={15} onChange={setIntervalMin} />
            <Slider label={t('Irrigation duration')} unit="min" value={duration / 60} display={fmt(duration / 60, 1)} min={1} max={30} step={0.5} onChange={(v) => setDuration(Math.round(v * 60))} />
          </div>
          </>}

          <div className="rounded-[4px] border border-line bg-ivory p-4 text-[12.5px]">
            <div className="flex justify-between"><span className="text-ink-3">{t('Estimated first harvest')}</span><span className="num font-semibold">{fmtDate(harvestStart)}</span></div>
            <div className="mt-1 flex justify-between"><span className="text-ink-3">{t('Expected yield')}</span><span className="num font-semibold">{fmt((plants * p.yieldPerPlantG) / 1000, 1)} kg</span></div>
          </div>

          {errors.length > 0 && (
            <ul className="space-y-1 rounded-[4px] border border-crit/25 bg-[#fbf3f0] p-3 text-[12.5px] text-crit" role="alert">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}

          <div className="sticky bottom-0 -mx-6 -mb-6 border-t border-line bg-paper/95 px-6 py-4 backdrop-blur">
            <button type="submit" className="btn btn-primary h-12 w-full justify-center text-[14px]" disabled={errors.length > 0}>
              {t(lead ? 'Activate Growing Preset' : 'Plant on selected tiers')}
            </button>
          </div>
        </form>
      </div>

      {confirm && (
        <Confirm
          title={t(lead ? 'Activate {name}?' : 'Plant {name}?', { name: t(p.commonName) })}
          body={<>
            {t('{n} {name} plants start in {zones} on {date}.', { n: plants, name: t(p.commonName).toLowerCase(), zones: sortZoneIds(state.layout, zones).join(', '), date: fmtDate(parseISODate(plantingDate)) })}{' '}
            {replaced.map((c) => takesAllOf(c)
              ? t('The {cur} cycle on {z} ends.', { cur: t(presetOf(c).commonName).toLowerCase(), z: c.zoneIds.join(', ') })
              : t('{cur} gives up {z} and keeps growing on its other tiers.', { cur: t(presetOf(c).commonName), z: c.zoneIds.filter((z) => zones.includes(z)).join(', ') })).join(' ')}{' '}
            {t(lead ? 'Climate targets, the lighting schedule and irrigation switch to this crop.' : 'Climate targets, lighting and irrigation stay on {lead}.', { lead: t(leadPreset.commonName) })}
          </>}
          confirmLabel={t(busy ? 'Activating' : lead ? 'Activate preset' : 'Plant')}
          busy={busy}
          onCancel={() => !busy && setConfirm(false)}
          onConfirm={activate}
        />
      )}
      {confirmDelete && (
        <Confirm title={t('Delete {name}?', { name: p.commonName })} tone="danger" confirmLabel={t('Delete plant')}
          body={t("This custom preset is removed from the library. Past cycles are not affected. This can't be undone.")}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => { dispatch({ type: 'preset/delete', id: p.id }); setConfirmDelete(false); toast({ tone: 'info', title: t('{name} deleted', { name: p.commonName }) }); onDeleted() }} />
      )}
    </Drawer>
  )
}
