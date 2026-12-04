import { useMemo } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useApp } from '../../store/AppStore'
import { useGrower } from '../../store/GrowerStore'
import { PageHeader, SectionTitle, SourceTag } from '../../components/ui/primitives'
import { CHART } from '../../components/viz/HistoryChart'
import { addDays, fmtDate } from '../../lib/horticulture'
import { fmt } from '../../lib/metrics'
import { numLocale, useT } from '../../i18n'
import { Forecast } from '../grower/Harvest'
import { fmtWeight, GrowerGate, NoCycles } from '../grower/shared'
import { AREA_PER_PLANT_M2, DAY_MS, expected, isoDaysAgo } from './shared'

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 px-4 py-4 first:pl-0">
      <dt className="k">{label}</dt>
      <dd className="display num mt-1 text-[26px] leading-tight">{value}</dd>
      {sub && <dd className="mt-0.5 text-[12px] text-ink-3">{sub}</dd>}
    </div>
  )
}

/** Manager: output per facility, upcoming harvests, what is growing. */
export function Business() {
  return <GrowerGate><BusinessPage /></GrowerGate>
}

function BusinessPage() {
  const { data, presetOf } = useGrower()
  const { t } = useT()
  const loc = numLocale()
  const active = data.cycles.filter((c) => c.status === 'active')
  const since30 = isoDaysAgo(30)
  const harvested30 = data.harvests.filter((h) => h.harvestedOn >= since30).reduce((s, h) => s + h.weightG, 0)
  const soon = new Date(Date.now() + 14 * DAY_MS)
  const due14 = active.reduce((s, c) => { const p = presetOf(c); if (!p) return s; const e = expected(c, p); return e.start <= soon ? s + e.grams : s }, 0)
  const plants = active.reduce((s, c) => s + c.plantCount, 0)
  const facilities = [...new Map(data.places.map((p) => [p.facilityId, p.facilityName])).entries()]

  return (
    <div className="space-y-8">
      <PageHeader title={t('Business Overview')} lede={t('What is growing, what was picked in the last 30 days, and what is due in the next two weeks.')} />
      <dl className="grid grid-cols-2 divide-line border-y border-line lg:grid-cols-4 lg:divide-x">
        <Kpi label={t('Active cycles')} value={String(active.length)} />
        <Kpi label={t('Plants growing')} value={plants.toLocaleString(loc)} />
        <Kpi label={t('Harvested, last 30 days')} value={fmtWeight(harvested30, loc)} />
        <Kpi label={t('Expected, next 14 days')} value={fmtWeight(due14, loc)} sub={t('Estimated from plant presets')} />
      </dl>
      {data.cycles.length === 0 ? <NoCycles body="Figures appear once growing cycles are recorded in this workspace." /> : (
        <>
          <section aria-labelledby="fac-h">
            <SectionTitle id="fac-h">{t('By facility')}</SectionTitle>
            <div className="overflow-x-auto rounded-md border border-line bg-paper">
              <table className="w-full min-w-[600px] text-left text-[13px]">
                <thead className="border-b border-line text-[12px] text-ink-3">
                  <tr>{['Facility', 'Rooms', 'Active cycles', 'Plants', 'Harvested, 30 days'].map((h, i) => <th key={h} className={`px-4 py-2.5 font-medium ${i ? 'text-right' : ''}`}>{t(h)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {facilities.map(([id, name]) => {
                    const cs = active.filter((c) => c.facilityId === id)
                    const ids = new Set(data.cycles.filter((c) => c.facilityId === id).map((c) => c.id))
                    const g = data.harvests.filter((h) => ids.has(h.cycleId) && h.harvestedOn >= since30).reduce((s, h) => s + h.weightG, 0)
                    return (
                      <tr key={id}>
                        <td className="px-4 py-2.5 font-medium">{t(name)}</td>
                        <td className="num px-4 py-2.5 text-right">{new Set(data.places.filter((p) => p.facilityId === id).map((p) => p.roomId)).size}</td>
                        <td className="num px-4 py-2.5 text-right">{cs.length}</td>
                        <td className="num px-4 py-2.5 text-right">{cs.reduce((s, c) => s + c.plantCount, 0).toLocaleString(loc)}</td>
                        <td className="num px-4 py-2.5 text-right">{g ? fmtWeight(g, loc) : '–'}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
          {active.length > 0 && <Forecast />}
        </>
      )}
    </div>
  )
}

/** Manager: expected harvests by week for the next eight weeks. */
export function HarvestForecast() {
  return <GrowerGate><ForecastPage /></GrowerGate>
}

const WEEKS = 8

function ForecastPage() {
  const { data, presetOf } = useGrower()
  const { t } = useT()
  const { weeks, crops } = useMemo(() => {
    const start = new Date(); start.setHours(0, 0, 0, 0)
    const weeks = Array.from({ length: WEEKS }, (_, i) => ({ i, from: addDays(start, i * 7), kg: 0, byCrop: {} as Record<string, number> }))
    const crops = new Set<string>()
    for (const c of data.cycles.filter((x) => x.status === 'active')) {
      const p = presetOf(c)
      if (!p) continue
      const e = expected(c, p)
      // The yield arrives on the first day of the harvest window, or today if the window is already open.
      const land = e.start < start ? start : e.start
      const w = Math.floor((land.getTime() - start.getTime()) / (7 * DAY_MS))
      if (w < 0 || w >= WEEKS || new Date() > e.end) continue
      const kg = e.grams / 1000
      weeks[w].kg += kg
      const name = t(c.presetName)
      weeks[w].byCrop[name] = (weeks[w].byCrop[name] ?? 0) + kg
      crops.add(name)
    }
    return { weeks, crops: [...crops].sort() }
  }, [data.cycles, presetOf, t])
  const chart = weeks.map((w) => ({ label: fmtDate(w.from, { day: 'numeric', month: 'short' }), kg: Math.round(w.kg * 100) / 100 }))
  const total = weeks.reduce((s, w) => s + w.kg, 0)

  return (
    <div className="space-y-8">
      <PageHeader title={t('Harvest Forecast')} lede={t('Expected harvests by week for the next {n} weeks, from what is planted today.', { n: WEEKS })} />
      {data.cycles.length === 0 ? <NoCycles body="The forecast is built from active growing cycles and their plant presets." /> : (
        <>
          <section className="rounded-md border border-line bg-paper p-5" aria-labelledby="fc-chart-h">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="fc-chart-h" className="display text-[20px]">{t('Expected harvest per week, kg')}</h2>
              <span className="flex items-center gap-2 text-[12.5px] text-ink-2">{t('{w} in total', { w: `${fmt(total, 1)} kg` })} <SourceTag kind="calculated" /></span>
            </div>
            <div className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ top: 8, right: 8, bottom: 0, left: -12 }} barCategoryGap="28%">
                  <CartesianGrid vertical={false} stroke={CHART.grid} />
                  <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: CHART.grid }} tick={{ fontSize: 11, fill: CHART.ink3 }} />
                  <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: CHART.ink3 }} width={48} />
                  <Tooltip cursor={{ fill: 'rgb(30 123 78 / .06)' }} content={({ active, payload }) => active && payload?.length ? (
                    <div className="rounded-[4px] border border-line bg-paper px-3 py-2 text-[12px] shadow-lg">
                      <p className="text-ink-3">{t('Week of {d}', { d: String(payload[0].payload.label) })}</p>
                      <p className="num font-semibold text-ink">{fmt(Number(payload[0].value), 1)} kg</p>
                    </div>) : null} />
                  <Bar dataKey="kg" name={t('Expected')} fill={CHART.c1} radius={[4, 4, 0, 0]} maxBarSize={48} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
          <section aria-labelledby="fc-table-h">
            <SectionTitle id="fc-table-h">{t('By crop')}</SectionTitle>
            <div className="overflow-x-auto rounded-md border border-line bg-paper">
              <table className="w-full min-w-[720px] text-left text-[12.5px]">
                <thead className="border-b border-line text-ink-3">
                  <tr><th className="px-3 py-2.5 font-medium">{t('Crop')}</th>{chart.map((w) => <th key={w.label} className="num px-3 py-2.5 text-right font-medium">{w.label}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {crops.length === 0 && <tr><td colSpan={WEEKS + 1} className="px-3 py-6 text-center text-ink-3">{t('No harvests expected in this period.')}</td></tr>}
                  {crops.map((name) => (
                    <tr key={name}><td className="px-3 py-2.5 font-medium">{name}</td>{weeks.map((w) => <td key={w.i} className="num px-3 py-2.5 text-right">{w.byCrop[name] ? fmt(w.byCrop[name], 1) : <span className="text-ink-3">·</span>}</td>)}</tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-[12px] text-ink-3">{t('Each cycle’s expected yield, in kg, is placed in the week its harvest window opens. Estimated from plant presets.')}</p>
          </section>
        </>
      )}
    </div>
  )
}

/** Manager: estimated electricity and water per cycle, with cost per kilogram. */
export function Resources() {
  return <GrowerGate><ResourcesPage /></GrowerGate>
}

function ResourcesPage() {
  const { data, presetOf } = useGrower()
  const { state } = useApp()
  const { t } = useT()
  const loc = numLocale()
  const { tariffPerKwh, currency } = state.settings
  const efficacy = state.lighting.efficacy
  const rows = data.cycles.filter((c) => c.status === 'active').flatMap((c) => {
    const p = presetOf(c)
    if (!p) return []
    const e = expected(c, p)
    const days = e.prog.totalDays
    const area = c.plantCount * AREA_PER_PLANT_M2
    // Lights run at the vegetative recipe for the whole cycle; water ramps up linearly to the mature uptake.
    const kwh = ((p.light.vegetative.ppfd * area) / efficacy) * p.light.vegetative.photoperiod * days / 1000
    const water = c.plantCount * p.waterPerPlantL * days / 2
    const kg = e.grams / 1000
    return [{ c, p, kwh, water, kg, cost: kwh * tariffPerKwh }]
  })
  const sum = rows.reduce((s, r) => ({ kwh: s.kwh + r.kwh, water: s.water + r.water, kg: s.kg + r.kg, cost: s.cost + r.cost }), { kwh: 0, water: 0, kg: 0, cost: 0 })
  const money = (n: number) => n.toLocaleString(loc, { style: 'currency', currency, maximumFractionDigits: currency === 'IDR' ? 0 : 2 })

  return (
    <div className="space-y-8">
      <PageHeader title={t('Resource Consumption')} lede={t('Electricity and water for each active cycle, estimated from its plant preset. No meters are connected yet.')} />
      {rows.length === 0 ? <NoCycles body="Estimates appear for active growing cycles." /> : (
        <>
          <dl className="grid grid-cols-2 border-y border-line lg:grid-cols-4">
            <Kpi label={t('Electricity, whole cycles')} value={`${fmt(sum.kwh, 0)} kWh`} sub={t('{v} kWh per kg', { v: fmt(sum.kwh / Math.max(sum.kg, 0.001), 1) })} />
            <Kpi label={t('Water, whole cycles')} value={`${fmt(sum.water, 0)} L`} sub={t('{v} L per kg', { v: fmt(sum.water / Math.max(sum.kg, 0.001), 1) })} />
            <Kpi label={t('Electricity cost')} value={money(sum.cost)} sub={t('{v} per kg', { v: money(sum.cost / Math.max(sum.kg, 0.001)) })} />
            <Kpi label={t('Expected yield')} value={`${fmt(sum.kg, 1)} kg`} />
          </dl>
          <section aria-labelledby="res-h">
            <SectionTitle id="res-h" aside={<SourceTag kind="calculated" />}>{t('By cycle')}</SectionTitle>
            <div className="overflow-x-auto rounded-md border border-line bg-paper">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="border-b border-line text-[12px] text-ink-3">
                  <tr>{['Crop', 'Plants', 'kWh', 'kWh per kg', 'Water, L', 'L per kg', 'Cost per kg'].map((h, i) => <th key={h} className={`px-4 py-2.5 font-medium ${i ? 'text-right' : ''}`}>{t(h)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.c.id}>
                      <td className="px-4 py-2.5 font-medium">{r.c.name || t(r.c.presetName)}</td>
                      <td className="num px-4 py-2.5 text-right">{r.c.plantCount.toLocaleString(loc)}</td>
                      <td className="num px-4 py-2.5 text-right">{fmt(r.kwh, 0)}</td>
                      <td className="num px-4 py-2.5 text-right">{fmt(r.kwh / r.kg, 1)}</td>
                      <td className="num px-4 py-2.5 text-right">{fmt(r.water, 0)}</td>
                      <td className="num px-4 py-2.5 text-right">{fmt(r.water / r.kg, 1)}</td>
                      <td className="num px-4 py-2.5 text-right">{money(r.cost / r.kg)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-ink-3">{t('Assumes {a} m² per plant, the vegetative light recipe for the whole cycle at {e} µmol/J, water uptake rising to the preset’s daily amount, and the tariff of {p} per kWh from System Settings.', { a: fmt(AREA_PER_PLANT_M2, 3), e: efficacy, p: money(tariffPerKwh) })}</p>
          </section>
        </>
      )}
    </div>
  )
}
