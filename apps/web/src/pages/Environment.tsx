import { useEffect, useState } from 'react'
import { RotateCcw, Wind } from 'lucide-react'
import type { EnvironmentTargets, MetricKey, Range, TimeRange } from '../domain/types'
import { useApp } from '../store/AppStore'
import { useHistory } from '../store/useHistory'
import { METRIC_META } from '../services/sensors'
import { Confirm, PageHeader, Segmented, Slider, SourceTag } from '../components/ui/primitives'
import { HistoryChart, CHART } from '../components/viz/HistoryChart'
import { useToast } from '../components/ui/Toast'
import { fmt, fmtRange, targetFor } from '../lib/metrics'
import { useT } from '../i18n'
import { SensorRegistry } from '../components/SensorRegistry'

const CHARTABLE: { key: MetricKey; label: string; color: string }[] = [
  { key: 'airTemp', label: 'Temperature', color: CHART.c1 },
  { key: 'humidity', label: 'Humidity', color: CHART.c3 },
  { key: 'co2', label: 'CO₂', color: CHART.c2 },
  { key: 'substrateMoisture', label: 'Substrate', color: CHART.c1 },
  { key: 'airflow', label: 'Airflow', color: CHART.c3 },
]

export default function Environment() {
  const { state, preset, dispatch } = useApp()
  const toast = useToast()
  const [range, setRange] = useState<TimeRange>('24h')
  const [metric, setMetric] = useState<MetricKey>('airTemp')
  const [confirmReset, setConfirmReset] = useState(false)
  const hist = useHistory(metric, range)
  const band = metric === 'airTemp' ? undefined : targetFor(metric, state.targets, state.lighting, preset)
  const meta = METRIC_META[metric]
  const { t } = useT()

  return (
    <div className="space-y-8">
      <PageHeader
        title={t('Growing environment')}
        lede={t(state.targets.source === 'manual' ? 'Climate readings against the targets in force. Targets currently come from the {name} preset with manual changes.' : 'Climate readings against the targets in force. Targets currently come from the {name} preset.', { name: preset.commonName })}
      >
        <SourceTag kind={state.targets.source === 'manual' ? 'manual' : 'preset'} />
        <button className="btn btn-ghost" onClick={() => setConfirmReset(true)} disabled={state.targets.source === 'preset'}>
          <RotateCcw className="size-4" /> {t('Reset to preset')}
        </button>
      </PageHeader>

      <SensorRegistry />

      {/* History */}
      <section className="rounded-md border border-line bg-paper p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="display text-[20px]">{t('{m} history', { m: t(meta.label) })}</h2>
            <p className="text-[12.5px] text-ink-3">{metric === 'airTemp' ? t('Shaded band follows the lighting schedule: day target {d} °C, night target {n} °C.', { d: fmtRange(state.targets.tempDay), n: fmtRange(state.targets.tempNight) }) : t('Shaded band is the current target, {r} {u}.', { r: fmtRange(band!, metric === 'airflow' ? 1 : 0), u: meta.unit })}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Segmented ariaLabel={t('Parameter')} size="sm" value={metric} onChange={setMetric} options={CHARTABLE.map((c) => ({ value: c.key, label: t(c.label) }))} />
            <Segmented ariaLabel={t('Time range')} size="sm" value={range} onChange={setRange} options={[{ value: '24h', label: t('24 hours') }, { value: '7d', label: t('7 days') }, { value: '30d', label: t('30 days') }]} />
          </div>
        </div>
        <HistoryChart
          data={hist.data} loading={hist.loading} error={hist.error} retry={hist.retry} band={band} range={range}
          unit={meta.unit} name={t(meta.label)} decimals={meta.decimals} color={CHARTABLE.find((c) => c.key === metric)!.color} height={300}
          bandAt={metric === 'airTemp' ? (t) => targetFor('airTemp', state.targets, state.lighting, preset, new Date(t)) : undefined}
        />
      </section>

      <TargetEditor />

      {confirmReset && (
        <Confirm
          title={t('Reset targets to the preset?')}
          body={t('Your manual setpoints will be replaced with the recommended {name} values.', { name: t(preset.commonName).toLowerCase() })}
          confirmLabel={t('Reset targets')}
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => { dispatch({ type: 'targets/reset' }); setConfirmReset(false); toast({ tone: 'success', title: t('Targets reset'), body: t('{name} preset values restored.', { name: preset.commonName }) }) }}
        />
      )}
    </div>
  )
}

function RangeInput({ label, value, onChange, unit, rec, step = 1 }: { label: string; value: Range; onChange: (r: Range) => void; unit: string; rec: Range; step?: number }) {
  const changed = value.min !== rec.min || value.max !== rec.max
  const invalid = value.min >= value.max
  const { t } = useT()
  return (
    <div className="py-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="text-[13px] font-medium text-ink-2">{t(label)}</span>
        <span className="text-[11.5px] text-ink-3">{t('Recommended')} <span className="num">{fmtRange(rec, step < 1 ? 1 : 0)}</span> {unit}</span>
      </div>
      <div className="flex items-center gap-2">
        <input type="number" step={step} className={`field num min-w-[72px] flex-1 ${invalid ? '!border-crit' : changed ? '!border-amber' : ''}`} value={value.min} onChange={(e) => onChange({ ...value, min: Number(e.target.value) })} aria-label={t('{k} minimum', { k: t(label) })} />
        <span className="text-ink-3">{t('to')}</span>
        <input type="number" step={step} className={`field num min-w-[72px] flex-1 ${invalid ? '!border-crit' : changed ? '!border-amber' : ''}`} value={value.max} onChange={(e) => onChange({ ...value, max: Number(e.target.value) })} aria-label={t('{k} maximum', { k: t(label) })} />
        <span className="w-10 shrink-0 text-[12px] text-ink-3">{unit}</span>
      </div>
      {invalid && <p className="mt-1 text-[12px] text-crit">{t('Minimum must be lower than maximum.')}</p>}
    </div>
  )
}

function TargetEditor() {
  const { state, preset, dispatch } = useApp()
  const toast = useToast()
  const [draft, setDraft] = useState<EnvironmentTargets>(state.targets)
  useEffect(() => setDraft(state.targets), [state.targets])
  const set = <K extends keyof EnvironmentTargets>(k: K) => (v: EnvironmentTargets[K]) => setDraft((d) => ({ ...d, [k]: v }))
  const dirty = JSON.stringify(draft) !== JSON.stringify(state.targets)
  const ranges: (keyof EnvironmentTargets)[] = ['tempDay', 'tempNight', 'humidity', 'co2', 'substrateMoisture', 'waterTemp']
  const { t } = useT()
  const invalid = ranges.some((k) => { const r = draft[k] as Range; return r.min >= r.max })

  return (
    <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
      <div className="xl:col-span-4">
        <h2 className="display text-[20px]">{t('Environmental targets')}</h2>
        <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
          {t('These setpoints drive the climate controller and every status indicator in VERDANT. Fields outlined in amber differ from the {name} recommendation.', { name: t(preset.commonName).toLowerCase() })}
        </p>
        <div className="mt-5 rounded-md border border-line bg-paper p-4">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-medium"><Wind className="size-4 text-botanical" /> {t('Air circulation')}</div>
          <Slider label={t('Fan duty')} unit="%" value={draft.airflowPct} min={0} max={100} step={5} onChange={set('airflowPct')} help="Horizontal airflow fans. 50–80 % duty gives roughly 0.3–0.5 m/s across the canopy." />
          <p className="num mt-2 text-[12px] text-ink-3">{t('About {v} m/s at canopy, target 0.30–0.50 m/s', { v: fmt((0.6 * draft.airflowPct) / 100, 2) })}</p>
        </div>
      </div>
      <form className="rounded-md border border-line bg-paper px-5 py-2 xl:col-span-8" onSubmit={(e) => {
        e.preventDefault()
        dispatch({ type: 'targets', patch: draft })
        toast({ tone: 'success', title: t('Targets saved'), body: t('The simulated climate controller is now holding the new setpoints.') })
      }}>
        <div className="grid divide-line sm:grid-cols-2 sm:gap-x-8">
          <RangeInput label="Air temperature, day" unit="°C" value={draft.tempDay} onChange={set('tempDay')} rec={preset.temperature.day} step={0.5} />
          <RangeInput label="Air temperature, night" unit="°C" value={draft.tempNight} onChange={set('tempNight')} rec={preset.temperature.night} step={0.5} />
          <RangeInput label="Relative humidity" unit="%" value={draft.humidity} onChange={set('humidity')} rec={preset.humidity} />
          <RangeInput label="CO₂" unit="ppm" value={draft.co2} onChange={set('co2')} rec={preset.co2} step={50} />
          <RangeInput label="Substrate moisture" unit="%" value={draft.substrateMoisture} onChange={set('substrateMoisture')} rec={preset.substrateMoisture} />
          <RangeInput label="Water temperature" unit="°C" value={draft.waterTemp} onChange={set('waterTemp')} rec={preset.waterTemp} step={0.5} />
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-line py-4">
          <button type="button" className="btn btn-ghost" disabled={!dirty} onClick={() => setDraft(state.targets)}>{t('Discard')}</button>
          <button type="submit" className="btn btn-primary" disabled={!dirty || invalid}>{t('Save targets')}</button>
        </div>
      </form>
    </section>
  )
}
