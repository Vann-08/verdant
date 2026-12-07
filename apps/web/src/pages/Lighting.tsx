import { useState } from 'react'
import { Lightbulb, LightbulbOff, Sparkles } from 'lucide-react'
import type { LightingProfileKey } from '../domain/types'
import { useApp, useDerived } from '../store/AppStore'
import { areaOf, plantedZones } from '../lib/layout'
import { useHistory } from '../store/useHistory'
import { Confirm, PageHeader, Segmented, Slider, SourceTag, StatusMark, Switch, Tip } from '../components/ui/primitives'
import { LightDial } from '../components/viz/LightDial'
import { ScheduleBar } from '../components/viz/ScheduleBar'
import { HistoryChart } from '../components/viz/HistoryChart'
import { useToast } from '../components/ui/Toast'
import { METRIC_META, accumulatedDLI } from '../services/sensors'
import { calcDLI, lightingEnergy, lightsEndTime, parseHM, rangeStatus, suggestedProfile } from '../lib/horticulture'
import { fmt, isLitNow } from '../lib/metrics'
import { useT } from '../i18n'
import { useSession } from '../app/SessionProvider'
import { ReadOnlyNote, type PageMode } from '../components/ui/PageMode'

const PROFILE_LABEL: Record<LightingProfileKey, string> = { seedling: 'Seedling', vegetative: 'Vegetative', flowering: 'Flowering', custom: 'Custom' }

/**
 * `control` (operator): switch the lights and watch them; the recipe is read-only.
 * `configure` (engineer): set the recipe and schedule; no manual switching.
 * `full`: both, for a grower's own garden.
 */
export default function Lighting({ mode = 'full' }: { mode?: PageMode }) {
  const { state, preset, live, dispatch, zones } = useApp()
  const { holds } = useSession()
  const canSwitch = mode !== 'configure' && holds('lighting.control')
  const canSet = mode !== 'control' && holds('lighting.configure')
  const { progress, dli } = useDerived()
  const toast = useToast()
  const l = state.lighting
  const { t } = useT()
  const [confirmOff, setConfirmOff] = useState(false)
  const hist = useHistory('ppfd', '24h')
  const planted = plantedZones(state.cycles)
  const area = areaOf(zones, planted)
  const energy = lightingEnergy(l, area)
  const lit = isLitNow(l)
  const now = new Date()
  const h = now.getHours() + now.getMinutes() / 60
  const start = parseHM(l.startTime)
  const hoursToChange = lit ? ((start + l.photoperiod - h) % 24 + 24) % 24 : ((start - h) % 24 + 24) % 24
  const phaseText = !l.on ? 'Switched off' : lit ? (h - start < 0.25 && h >= start ? 'Sunrise ramp' : 'Photoperiod') : 'Dark period'
  const rec = suggestedProfile(preset, progress.phaseIndex)
  const recRecipe = (rec === 'flowering' ? preset.light.flowering : preset.light[rec])!
  const matchesRec = l.ppfd === recRecipe.ppfd && l.photoperiod === recRecipe.photoperiod
  const dliStatus = rangeStatus(dli, preset.dli)
  const cost = energy.kwhPerDay * state.settings.tariffPerKwh
  const delivered = accumulatedDLI(l, now)

  const setProfile = (p: LightingProfileKey) => {
    dispatch({ type: 'lighting/profile', profile: p })
    if (p !== 'custom') toast({ tone: 'info', title: t('{p} profile applied', { p: PROFILE_LABEL[p] }), body: t('Recipe from the {name} preset.', { name: t(preset.commonName).toLowerCase() }) })
  }

  const setEnd = (v: string) => {
    if (!v) return
    let hrs = parseHM(v) - start
    if (hrs <= 0) hrs += 24
    dispatch({ type: 'lighting', patch: { photoperiod: Math.round(hrs * 4) / 4 } })
  }

  return (
    <div className="space-y-8">
      <PageHeader title={t(mode === 'configure' ? 'Lighting Configuration' : mode === 'control' ? 'Growing Schedule' : 'Lighting control')} lede={t('Sole-source horticultural LEDs across the active zones. PPFD is the instantaneous intensity at the canopy; DLI is the total delivered over the day.')}>
        {canSwitch && <><span className="text-[13px] text-ink-2">{t(l.on ? 'Grow lights enabled' : 'Grow lights disabled')}</span>
        <Switch label={t('Grow lights')} checked={l.on} onChange={(v) => {
          if (!v) setConfirmOff(true)
          else { dispatch({ type: 'lighting', patch: { on: true } }); toast({ tone: 'success', title: t('Grow lights on'), body: t('Following the {a}–{b} schedule.', { a: l.startTime, b: lightsEndTime(l) }) }) }
        }} /></>}
        {!canSwitch && <span className="text-[13px] text-ink-2">{t(l.on ? 'Grow lights enabled' : 'Grow lights disabled')}</span>}
      </PageHeader>
      {mode === 'control' && <ReadOnlyNote text="The light recipe and schedule are set by engineers under Lighting Configuration. Here you can switch the lights and follow the day." />}
      {mode === 'configure' && <ReadOnlyNote text="Recipe and schedule only. Operators switch the lights on and off from their Growing Schedule. Changes apply to the simulated feed until devices are connected." />}

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Dial */}
        <div className="flex flex-col rounded-md bg-forest p-6 text-ivory xl:col-span-5">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-[12.5px] text-sage">{t('24-hour schedule')}</p>
              <p className="display text-[22px]">{t('{a} to {b}', { a: l.startTime, b: lightsEndTime(l) })}</p>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] ${lit ? 'border-lime/40 text-lime' : 'border-white/15 text-sage'}`}>
              {lit ? <Lightbulb className="size-3.5" /> : <LightbulbOff className="size-3.5" />}{t(phaseText)}
            </span>
          </div>
          <div className="flex flex-1 items-center py-4"><LightDial l={l} /></div>
          <p className="text-center text-[12.5px] text-sage">
            {l.on ? t(lit ? 'Lights off in {h} h {m} min' : 'Lights on in {h} h {m} min', { h: Math.floor(hoursToChange), m: Math.round((hoursToChange % 1) * 60) }) : t('Schedule paused until lights are re-enabled')}
          </p>
        </div>

        {/* Parameters */}
        <div className="rounded-md border border-line bg-paper xl:col-span-7">
          <dl className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3">
            <Param k="PPFD setpoint" help={METRIC_META.ppfd.help} v={fmt(l.ppfd, 0)} u="µmol/m²/s" tag="manual" note={t('Recommended {a}–{b}', { a: preset.ppfd.min, b: preset.ppfd.max })} />
            <Param k="PPFD at canopy" v={live.snapshot ? fmt(live.snapshot.ppfd.value, 0) : '—'} u="µmol/m²/s" tag="simulated" note={t(lit ? 'Quantum sensor, zone A2' : 'Lights are off')} />
            <Param k="Photoperiod" v={fmt(l.photoperiod, l.photoperiod % 1 ? 2 : 0)} u={t('h/day')} tag="manual" note={t('Recommended {h} h', { h: preset.photoperiod })} />
            <Param k="DLI" help={METRIC_META.dli.help} v={fmt(dli, 1)} u="mol/m²/day" tag="calculated" note={<StatusMark status={dliStatus} label={t('Target {a}–{b}', { a: preset.dli.min, b: preset.dli.max })} />} />
            <Param k="Lighting phase" v={t(phaseText)} tag="calculated" note={t('Profile: {p}', { p: PROFILE_LABEL[l.profile] })} serif />
            <Param k="Daily energy" help={t('Fixture load = PPFD × lit area ({a} m²) ÷ efficacy ({e} µmol/J).', { a: fmt(area, 1), e: l.efficacy })} v={fmt(energy.kwhPerDay, 1)} u="kWh" tag="calculated" note={t('{kw} kW load, about {cur} {cost}/day', { kw: fmt(energy.watts / 1000, 2), cur: state.settings.currency, cost: fmt(cost, 0) })} />
          </dl>
          <div className="border-t border-line px-5 py-4">
            <p className="flex items-center gap-1.5 text-[12px] text-ink-3">{t('How DLI is calculated')} <Tip text="Each µmol of photons per second over the photoperiod adds up to moles per day." /></p>
            <p className="num mt-1 text-[14px] text-ink">
              {fmt(l.ppfd, 0)} µmol/m²/s × {fmt(l.photoperiod, 2).replace(/[.,]00$/, '')} h × {fmt(3600, 0)} s ÷ {fmt(1000000, 0)} = <b className="font-semibold">{fmt(dli, 2)} mol/m²/day</b>
            </p>
          </div>
          <div className="border-t border-line px-5 py-4">
            <div className="flex items-baseline justify-between text-[12px]">
              <span className="text-ink-3">{t('Delivered in the current photoperiod')}</span>
              <span className="num text-ink-2"><b className="font-semibold text-ink">{fmt(delivered, 1)}</b> {t('of {v} mol/m²', { v: fmt(dli, 1) })}</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-botanical transition-[width] duration-700" style={{ width: `${dli ? (delivered / dli) * 100 : 0}%` }} />
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 rounded-md border border-line bg-paper p-5 xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="display text-[20px]">{t(canSet ? 'Controls' : 'Light recipe')}</h2>
            {canSet ? <Segmented ariaLabel={t('Lighting profile')} value={l.profile} onChange={setProfile}
              options={(['seedling', 'vegetative', 'flowering', 'custom'] as const).map((p) => ({
                value: p, label: t(PROFILE_LABEL[p]),
                disabled: p === 'flowering' && !preset.light.flowering,
                title: p === 'flowering' && !preset.light.flowering ? t('{name} is harvested before flowering', { name: preset.commonName }) : undefined,
              }))} /> : <span className="text-[13px] text-ink-2">{t('Profile: {p}', { p: PROFILE_LABEL[l.profile] })}</span>}
          </div>
          {canSet ? (<>
          <Slider label={t('Light intensity (PPFD)')} unit="µmol/m²/s" value={l.ppfd} min={50} max={600} step={5} help={METRIC_META.ppfd.help}
            onChange={(v) => dispatch({ type: 'lighting', patch: { ppfd: v } })}
            marks={[{ at: preset.ppfd.min, label: t('Min {v}', { v: preset.ppfd.min }) }, { at: preset.ppfd.max, label: t('Max {v}', { v: preset.ppfd.max }) }]} />
          <Slider label={t('Photoperiod')} unit="h" value={l.photoperiod} min={6} max={24} step={0.5}
            onChange={(v) => dispatch({ type: 'lighting', patch: { photoperiod: v } })}
            marks={[{ at: 12, label: `12 ${t('h')}` }, { at: 18, label: `18 ${t('h')}` }]} />
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-2">{t('Daily schedule')} <Tip text="Drag the lit window to move it, or drag either edge to change the photoperiod. Snaps to 15 minutes." /></p>
            <ScheduleBar lighting={l} irrigation={state.irrigation} editable onChange={(startTime, photoperiod) => dispatch({ type: 'lighting', patch: { startTime, photoperiod } })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t('Lights on')}</span>
              <input type="time" className="field num" value={l.startTime} onChange={(e) => e.target.value && dispatch({ type: 'lighting', patch: { startTime: e.target.value } })} />
            </label>
            <label>
              <span className="mb-1.5 block text-[13px] font-medium text-ink-2">{t('Lights off')}</span>
              <input type="time" className="field num" value={lightsEndTime(l)} onChange={(e) => setEnd(e.target.value)} />
            </label>
          </div>
          </>) : (<>
            <dl className="grid grid-cols-2 gap-4 text-[13px] sm:grid-cols-4">
              <div><dt className="text-ink-3">{t('PPFD setpoint')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{fmt(l.ppfd, 0)}</dd></div>
              <div><dt className="text-ink-3">{t('Photoperiod')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{fmt(l.photoperiod, l.photoperiod % 1 ? 1 : 0)} {t('h')}</dd></div>
              <div><dt className="text-ink-3">{t('Lights on')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{l.startTime}</dd></div>
              <div><dt className="text-ink-3">{t('Lights off')}</dt><dd className="num mt-0.5 text-[18px] font-semibold">{lightsEndTime(l)}</dd></div>
            </dl>
            <ScheduleBar lighting={l} irrigation={state.irrigation} />
          </>)}
          <div>
            <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-ink-2">{t('Spectrum mix')} <Tip text="Blue (400–500 nm) keeps plants compact; red (600–700 nm) drives photosynthesis; far-red (700–750 nm) promotes leaf expansion and flowering." /></p>
            <div className="flex h-7 gap-[2px] overflow-hidden rounded-[3px]">
              <div className="grid place-items-center bg-[#3a5fb0] text-[11px] font-semibold text-white" style={{ width: `${l.spectrum.blue}%` }}>{l.spectrum.blue}%</div>
              <div className="grid place-items-center bg-[#c0443a] text-[11px] font-semibold text-white" style={{ width: `${l.spectrum.red}%` }}>{t('Red')} {l.spectrum.red}%</div>
              <div className="grid place-items-center bg-[#6e2433] text-[11px] font-semibold text-white" style={{ width: `${l.spectrum.farRed}%` }}>{l.spectrum.farRed}%</div>
            </div>
            <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-3"><span>{t('Blue')}</span><span>{t('Far-red')}</span></div>
          </div>
        </div>

        <div className="space-y-6 xl:col-span-5">
          <div className={`rounded-md border p-5 ${matchesRec ? 'border-line bg-paper' : 'border-botanical/30 bg-lime-2/45'}`}>
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 size-4 shrink-0 text-botanical" />
              <div className="flex-1">
                <p className="text-[13px] font-semibold">{t('Recommended for {name}, {p} phase', { name: t(preset.commonName).toLowerCase(), p: t(progress.phase.label).toLowerCase() })}</p>
                <p className="num mt-1 text-[13px] text-ink-2">{t('{p} recipe: {ppfd} µmol/m²/s for {h} h, DLI {dli}', { p: PROFILE_LABEL[rec], ppfd: recRecipe.ppfd, h: recRecipe.photoperiod, dli: fmt(calcDLI(recRecipe.ppfd, recRecipe.photoperiod), 1) })}</p>
                {matchesRec
                  ? <p className="mt-3 text-[12.5px] text-ok">{t('Current settings match the recommendation.')}</p>
                  : canSet ? <button className="btn btn-primary mt-3 h-8" onClick={() => setProfile(rec)}>{t('Apply recommendation')}</button>
                    : <p className="mt-3 text-[12.5px] text-ink-3">{t('An engineer can apply it under Lighting Configuration.')}</p>}
              </div>
            </div>
          </div>
          <div className="rounded-md border border-line bg-paper p-5">
            <p className="mb-3 text-[13px] font-semibold">{t('DLI at {v} µmol/m²/s by photoperiod', { v: l.ppfd })}</p>
            <table className="num w-full text-[12.5px]">
              <tbody className="divide-y divide-line">
                {[12, 14, 16, 18, 20].map((hrs) => {
                  const v = calcDLI(l.ppfd, hrs)
                  const ok = v >= preset.dli.min && v <= preset.dli.max
                  return (
                    <tr key={hrs} className={hrs === l.photoperiod ? 'font-semibold' : ''}>
                      <td className="py-1.5 text-ink-2">{hrs} {t('h')}</td>
                      <td className="w-1/2 py-1.5"><div className="h-1.5 rounded-full bg-line"><div className={`h-full rounded-full ${ok ? 'bg-botanical' : 'bg-amber'}`} style={{ width: `${Math.min(100, (v / 30) * 100)}%` }} /></div></td>
                      <td className="py-1.5 text-right">{fmt(v, 1)} mol</td>
                      <td className="w-20 py-1.5 text-right text-[11.5px] text-ink-3">{t(ok ? 'In range' : v < preset.dli.min ? 'Too low' : 'Too high')}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="rounded-md border border-line bg-paper p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-[20px]">{t('Canopy PPFD, last 24 hours')}</h2>
          <span className="text-[12px] text-ink-3">{t('Simulated quantum sensor, 15-minute samples')}</span>
        </div>
        <HistoryChart data={hist.data} loading={hist.loading} error={hist.error} retry={hist.retry} range="24h" unit="µmol/m²/s" name="PPFD" decimals={0} step zeroBased height={220} color="#BF7E0E" />
      </section>

      {confirmOff && (
        <Confirm
          title={t('Turn the grow lights off?')}
          body={t('All fixtures in {n} active zones switch off until you turn them back on. At this point the plants have received {got} of their {dli} mol/m²/day.', { n: planted.length, got: fmt(calcDLI(l.ppfd, Math.min(l.photoperiod, Math.max(0, ((h - start) % 24 + 24) % 24))), 1), dli: fmt(dli, 1) })}
          confirmLabel={t('Turn lights off')} tone="danger"
          onCancel={() => setConfirmOff(false)}
          onConfirm={() => { dispatch({ type: 'lighting', patch: { on: false } }); dispatch({ type: 'notice', notice: { tone: 'warn', title: 'Grow lights switched off', body: 'Manual override from Lighting Control.' } }); setConfirmOff(false); toast({ tone: 'warn', title: t('Grow lights off'), body: t('Turn them back on to resume the schedule.') }) }}
        />
      )}
    </div>
  )
}

function Param({ k, v, u, tag, note, help, serif }: { k: string; v: string; u?: string; tag: 'manual' | 'simulated' | 'calculated'; note: React.ReactNode; help?: string; serif?: boolean }) {
  const { t } = useT()
  return (
    <div className="bg-paper px-5 py-4">
      <div className="flex items-center justify-between gap-2">
        <dt className="flex items-center gap-1 text-[12px] text-ink-3">{t(k)}{help && <Tip text={help} />}</dt>
        <SourceTag kind={tag} />
      </div>
      <dd className="mt-2">
        <span className={`display num leading-none text-ink ${serif ? 'text-[22px]' : 'text-[30px] font-[380]'}`}>{v}</span>
        {u && <span className="ml-1 text-[11.5px] text-ink-3">{u}</span>}
        <div className="mt-1.5 text-[12px] text-ink-2">{note}</div>
      </dd>
    </div>
  )
}

