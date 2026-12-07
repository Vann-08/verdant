import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { SeriesPoint } from '../domain/types'
import { findPreset } from '../data/presets'
import { useApp } from '../store/AppStore'
import { sensorSource, type DailyMetric } from '../services/sensors'
import { targetsFromPreset, lightingFromPreset } from '../store/defaults'
import { PageHeader, ChartSkeleton, ErrorState, Tip } from '../components/ui/primitives'
import { CHART, ChartTooltip, DailyBars, tickTime } from '../components/viz/HistoryChart'
import { useToast } from '../components/ui/Toast'
import { addDays, calcDLI, toISODate } from '../lib/horticulture'
import { areaOf } from '../lib/layout'
import { fmt } from '../lib/metrics'
import { useT } from '../i18n'

const METRICS: DailyMetric[] = ['dli', 'waterL', 'energyKwh', 'tempMean', 'humidityMean']
type Data = Record<DailyMetric, SeriesPoint[]>

export default function Analytics() {
  const { state, cycle: lead, simContext, presets, zones: allZones } = useApp()
  const toast = useToast()
  const [plant, setPlant] = useState<string>(lead.presetId)
  const [zone, setZone] = useState<string>('all')
  const today = toISODate(new Date())
  const [from, setFrom] = useState(toISODate(addDays(new Date(), -29)))
  const [to, setTo] = useState(today)
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [nonce, setNonce] = useState(0)
  const { t } = useT()

  const preset = findPreset(plant, state.customPresets)
  // A plant that is growing now uses its own cycle's tiers and plant count.
  const growing = state.cycles.find((c) => c.presetId === plant)
  const isCurrent = !!growing
  const ownZones = growing?.zoneIds ?? lead.zoneIds
  const zones = zone === 'all' ? ownZones : [zone]

  useEffect(() => {
    let alive = true
    setData(null); setError(null)
    const base = simContext()
    const p = findPreset(plant, state.customPresets)
    const areaM2 = areaOf(allZones, zones)
    const ctx = growing ? { ...base, preset: p, areaM2, cycle: { ...growing, zoneIds: zones, plantCount: Math.round(growing.plantCount * zones.length / growing.zoneIds.length) } } : {
      ...base, preset: p, areaM2, targets: targetsFromPreset(p), lighting: lightingFromPreset(p, 'vegetative', base.lighting),
      cycle: { ...base.cycle, presetId: p.id, zoneIds: zones, plantCount: zones.length * 68 },
    }
    Promise.all(METRICS.map((m) => sensorSource.fetchDaily(m, 90, ctx))).then(
      (rows) => alive && setData(Object.fromEntries(METRICS.map((m, i) => [m, rows[i]])) as Data),
      (e: Error) => alive && setError(e.message),
    )
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plant, zone, nonce, state.settings.simulateFault, state.lighting.ppfd, state.lighting.photoperiod])

  const rangeOk = from && to && from <= to
  const filtered = useMemo(() => {
    if (!data || !rangeOk) return null
    const a = new Date(from).setHours(0, 0, 0, 0), b = new Date(to).setHours(23, 59, 59, 999)
    return Object.fromEntries(METRICS.map((m) => [m, data[m].filter((p) => p.t >= a && p.t <= b)])) as Data
  }, [data, from, to, rangeOk])

  const sum = (m: DailyMetric) => filtered ? filtered[m].reduce((s, p) => s + p.v, 0) : 0
  const avg = (m: DailyMetric) => filtered && filtered[m].length ? sum(m) / filtered[m].length : 0
  const days = filtered?.dli.length ?? 0
  const plants = growing ? Math.round(growing.plantCount * zones.length / growing.zoneIds.length) : zones.length * 68
  const dliAttain = Math.min(1.05, avg('dli') / preset.dli.target)
  const projectedKg = (plants * preset.yieldPerPlantG * (0.75 + 0.25 * dliAttain)) / 1000
  const cycleLen = preset.phases.reduce((s, p) => s + p.days, 0)
  const energyPerKg = days ? (avg('energyKwh') * cycleLen) / projectedKg : 0
  const waterPerKg = days ? (avg('waterL') * cycleLen) / projectedKg : 0

  const ppfdSeries = filtered?.dli.map((p) => ({ t: p.t, v: p.v / (lightingFromPreset(preset).photoperiod * 0.0036) })) ?? []
  const biomass = Array.from({ length: cycleLen + 1 }, (_, d) => ({ t: d, v: (projectedKg / (1 + Math.exp(-(9 / cycleLen) * (d - cycleLen * 0.6)))) }))

  const exportCsv = () => {
    if (!filtered) return
    const rows = [['date', 'dli_mol_m2_day', 'water_l', 'energy_kwh', 'temp_mean_c', 'rh_mean_pct']]
    filtered.dli.forEach((p, i) => rows.push([toISODate(new Date(p.t)), ...METRICS.map((m) => filtered[m][i].v.toFixed(2))]))
    const blob = new Blob([rows.map((r) => r.join(',')).join('\n')], { type: 'text/csv' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = `verdant-${plant}-${from}-to-${to}.csv`; a.click()
    URL.revokeObjectURL(a.href)
    toast({ tone: 'success', title: t('Report exported'), body: t('{n} days of {name} data saved as CSV.', { n: days, name: t(preset.commonName).toLowerCase() }) })
  }

  const loading = !data && !error
  const retry = () => setNonce((n) => n + 1)

  return (
    <div className="space-y-6">
      <PageHeader title={t('Analytics and reports')} lede={t('Daily aggregates from the simulated sensor feed. Filter by crop, zone and dates, then export the table for reporting.')}>
        <button className="btn btn-ghost" onClick={exportCsv} disabled={!filtered || !days}><Download className="size-4" /> {t('Export CSV')}</button>
      </PageHeader>

      {/* Filters: one row above all charts */}
      <div className="flex flex-wrap items-end gap-3 rounded-md border border-line bg-paper px-4 py-3">
        <label className="min-w-[160px]"><span className="mb-1 block text-[12px] text-ink-3">{t('Plant type')}</span>
          <select className="field" value={plant} onChange={(e) => { setPlant(e.target.value); setZone('all') }}>
            {presets.map((p) => <option key={p.id} value={p.id}>{t(p.commonName)}{state.cycles.some((c) => c.presetId === p.id) ? ` (${t('current cycle')})` : ''}</option>)}
          </select>
        </label>
        <label className="min-w-[140px]"><span className="mb-1 block text-[12px] text-ink-3">{t('Growing zone')}</span>
          <select className="field" value={zone} onChange={(e) => setZone(e.target.value)}>
            <option value="all">{t('All active zones ({n})', { n: ownZones.length })}</option>
            {ownZones.map((z) => <option key={z} value={z}>{t('Zone {id}', { id: z })}</option>)}
          </select>
        </label>
        <label><span className="mb-1 block text-[12px] text-ink-3">{t('From')}</span><input type="date" className="field num" value={from} min={toISODate(addDays(new Date(), -89))} max={to} onChange={(e) => setFrom(e.target.value)} /></label>
        <label><span className="mb-1 block text-[12px] text-ink-3">{t('To')}</span><input type="date" className="field num" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} /></label>
        <div className="flex gap-1.5 pb-0.5">
          {[7, 30, 90].map((n) => (
            <button key={n} className="btn btn-ghost h-8 px-2.5 text-[12px]" onClick={() => { setFrom(toISODate(addDays(new Date(), -(n - 1)))); setTo(today) }}>{t('{d} d', { d: n })}</button>
          ))}
        </div>
        {!isCurrent && <p className="w-full text-[12px] text-amber-ink">{t("Showing simulated history for a past {name} cycle, using that preset's default recipe.", { name: t(preset.commonName).toLowerCase() })}</p>}
        {!rangeOk && <p className="w-full text-[12px] text-crit">{t('The start date must be on or before the end date.')}</p>}
      </div>

      {error ? <ErrorState message={error} onRetry={retry} /> : (
        <>
          {/* KPI tiles */}
          <section className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line lg:grid-cols-4">
            <Kpi k="Average DLI" v={fmt(avg('dli'), 1)} u="mol/m²/day" note={t('Target {v} for {name}', { v: preset.dli.target, name: t(preset.commonName).toLowerCase() })} loading={loading} />
            <Kpi k="Water consumed" v={fmt(sum('waterL'), 0)} u="L" note={t('{v} L per day over {n} days', { v: fmt(avg('waterL'), 0), n: days })} loading={loading} />
            <Kpi k="Electricity used" v={fmt(sum('energyKwh'), 0)} u="kWh" note={t('{cur} {cost} at {rate}/kWh', { cur: state.settings.currency, cost: fmt(sum('energyKwh') * state.settings.tariffPerKwh, 0), rate: fmt(state.settings.tariffPerKwh, 0) })} loading={loading} />
            <Kpi k="Projected harvest" v={fmt(projectedKg, 0)} u="kg" note={t('{n} plants, {p}% of target light', { n: plants, p: fmt(dliAttain * 100, 0) })} loading={loading} tip="Fresh weight estimate: plants × typical yield per plant, scaled by how much of the target DLI was delivered." />
          </section>

          <section className="grid gap-6 xl:grid-cols-2">
            <Panel title="Daily light integral" sub="Shaded band is the recommended DLI range">
              <DailyBars data={filtered?.dli ?? null} loading={loading} error={null} retry={retry} unit="mol/m²/day" name="DLI" target={{ min: preset.dli.min, max: preset.dli.max }} color={CHART.c1} />
            </Panel>
            <Panel title="Mean PPFD during photoperiod" sub="Derived from DLI and photoperiod">
              <SimpleLine data={ppfdSeries} loading={loading} unit="µmol/m²/s" name="PPFD" color={CHART.c2} band={{ min: preset.ppfd.min, max: preset.ppfd.max }} decimals={0} />
            </Panel>
            <Panel title="Air temperature, daily mean" sub="24-hour mean of day and night periods">
              <SimpleLine data={filtered?.tempMean ?? []} loading={loading} unit="°C" name={t('Temperature')} color={CHART.c1} />
            </Panel>
            <Panel title="Relative humidity, daily mean" sub="Shaded band is the recommended range">
              <SimpleLine data={filtered?.humidityMean ?? []} loading={loading} unit="%" name={t('Humidity')} color={CHART.c3} band={preset.humidity} decimals={0} />
            </Panel>
            <Panel title="Water consumption" sub="Net daily uptake in litres">
              <DailyBars data={filtered?.waterL ?? null} loading={loading} error={null} retry={retry} unit="L" name={t('Water')} decimals={0} color={CHART.c3} />
            </Panel>
            <Panel title="Electricity consumption" sub="LED fixtures plus HVAC and pump baseline">
              <DailyBars data={filtered?.energyKwh ?? null} loading={loading} error={null} retry={retry} unit="kWh" name={t('Electricity')} decimals={0} color={CHART.c2} />
            </Panel>
          </section>

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <Panel title="Estimated biomass accumulation" sub={t('Fresh weight across a {n}-day {name} cycle', { n: cycleLen, name: t(preset.commonName).toLowerCase() })} className="xl:col-span-7">
              {loading ? <ChartSkeleton /> : (
                <div className="h-[220px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={biomass} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
                      <CartesianGrid vertical={false} stroke={CHART.grid} />
                      <XAxis dataKey="t" type="number" domain={[0, cycleLen]} tickLine={false} axisLine={{ stroke: CHART.grid }} tickFormatter={(d) => t('Day {d}', { d })} minTickGap={30} />
                      <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => fmt(v, 0)} />
                      <Tooltip content={({ active, payload }) => active && payload?.length ? <div className="rounded-[4px] border border-line bg-paper px-3 py-2 text-[12px] shadow-lg"><p className="text-ink-3">{t('Day {d}', { d: payload[0].payload.t })}</p><p className="num font-semibold">{t('{v} kg estimated', { v: fmt(Number(payload[0].value), 1) })}</p></div> : null} />
                      <Area dataKey="v" stroke={CHART.c1} strokeWidth={2} fill={CHART.c1} fillOpacity={0.1} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Panel>
            <Panel title="Harvest performance" sub="Estimated resource use per kilogram" className="xl:col-span-5">
              <dl className="divide-y divide-line text-[13px]">
                {[
                  ['Projected fresh weight', `${fmt(projectedKg, 1)} kg`],
                  ['Yield per plant', `${fmt((projectedKg * 1000) / Math.max(1, plants), 0)} g`],
                  ['Electricity per kg', `${fmt(energyPerKg, 1)} kWh/kg`],
                  ['Water per kg', `${fmt(waterPerKg, 1)} L/kg`],
                  ['Light per cycle', `${fmt(calcDLI(lightingFromPreset(preset).ppfd, lightingFromPreset(preset).photoperiod) * cycleLen, 0)} mol/m²`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between py-2.5"><dt className="text-ink-3">{t(k)}</dt><dd className="num font-semibold">{loading ? <span className="skeleton inline-block h-4 w-16" /> : v}</dd></div>
                ))}
              </dl>
              <p className="mt-3 text-[11.5px] leading-snug text-ink-3">{t("Estimates assume the preset's typical yield and the electricity and water use in the selected date range.")}</p>
            </Panel>
          </section>
        </>
      )}
    </div>
  )
}

function Kpi({ k, v, u, note, loading, tip }: { k: string; v: string; u: string; note: string; loading: boolean; tip?: string }) {
  const { t } = useT()
  return (
    <div className="bg-paper px-5 py-4">
      <p className="flex items-center gap-1 text-[12px] text-ink-3">{t(k)}{tip && <Tip text={tip} />}</p>
      {loading ? <div className="skeleton mt-2 h-8 w-24" /> : <p className="mt-1"><span className="display num text-[32px] font-[380] leading-none">{v}</span><span className="ml-1 text-[12px] text-ink-3">{u}</span></p>}
      <p className="mt-1.5 text-[12px] text-ink-2">{note}</p>
    </div>
  )
}

function Panel({ title, sub, children, className = '' }: { title: string; sub: string; children: React.ReactNode; className?: string }) {
  const { t } = useT()
  return (
    <div className={`rounded-md border border-line bg-paper p-5 ${className}`}>
      <h2 className="display text-[18px]">{t(title)}</h2>
      <p className="mb-4 text-[12px] text-ink-3">{t(sub)}</p>
      {children}
    </div>
  )
}

function SimpleLine({ data, loading, unit, name, color, band, decimals = 1 }: { data: SeriesPoint[]; loading: boolean; unit: string; name: string; color: string; band?: { min: number; max: number }; decimals?: number }) {
  const { t } = useT()
  if (loading) return <ChartSkeleton />
  if (!data.length) return <div className="grid h-[220px] place-items-center text-[13px] text-ink-3">{t('No data in this date range')}</div>
  return (
    <div className="h-[220px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          {band && <ReferenceArea y1={band.min} y2={band.max} fill={CHART.band} fillOpacity={0.45} stroke="none" ifOverflow="extendDomain" />}
          <XAxis dataKey="t" tickFormatter={tickTime('days')} tickLine={false} axisLine={{ stroke: CHART.grid }} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} width={48} domain={['auto', 'auto']} tickFormatter={(v) => fmt(v, decimals)} />
          <Tooltip content={<ChartTooltip unit={unit} decimals={decimals} day band={band} />} cursor={{ stroke: '#202824', strokeDasharray: '3 3' }} />
          <Line dataKey="v" name={name} stroke={color} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: '#FBFAF5', strokeWidth: 2 }} animationDuration={700} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
