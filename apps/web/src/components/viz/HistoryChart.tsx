import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { Range, SeriesPoint, TimeRange } from '../../domain/types'
import { ChartSkeleton, ErrorState } from '../ui/primitives'
import { fmt } from '../../lib/metrics'
import { locale, translate } from '../../i18n'

export const CHART = { c1: '#1E7B4E', c2: '#BF7E0E', c3: '#3168B8', grid: '#E7E6DC', ink3: '#75807A', band: '#D5E7A1' }

export const tickTime = (range: TimeRange | 'days') => (t: number) => {
  const d = new Date(t)
  if (range === '24h') return d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short' })
}

const fullTime = (t: number) => new Date(t).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const fullDay = (t: number) => new Date(t).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })

interface TipRow { name: string; value: number; color: string }
export function ChartTooltip({ active, payload, label, unit, decimals = 1, day, band }: {
  active?: boolean; payload?: { name?: string; value?: number | number[]; color?: string; stroke?: string; fill?: string; payload?: { band?: number[] } }[]; label?: number
  unit: string; decimals?: number; day?: boolean; band?: Range
}) {
  if (!active || !payload?.length || label == null) return null
  const rows: TipRow[] = payload.filter((p) => !Array.isArray(p.value)).map((p) => ({ name: p.name ?? '', value: Number(p.value), color: p.stroke ?? p.color ?? p.fill ?? CHART.c1 }))
  const pb = payload[0]?.payload?.band
  if (!band && pb) band = { min: pb[0], max: pb[1] }
  return (
    <div className="rounded-[4px] border border-line bg-paper px-3 py-2 text-[12px] shadow-[0_8px_24px_-12px_rgb(20_43_36/.4)]">
      <p className="mb-1 text-ink-3">{day ? fullDay(label) : fullTime(label)}</p>
      {rows.map((r) => (
        <p key={r.name} className="flex items-center gap-2">
          <span className="h-[2px] w-3 rounded" style={{ background: r.color }} />
          <span className="text-ink-2">{r.name}</span>
          <span className="num ml-auto pl-3 font-semibold text-ink">{fmt(r.value, decimals)} {unit}</span>
        </p>
      ))}
      {band && <p className="mt-1 text-[11px] text-ink-3">{translate('Target {a}–{b}', { a: band.min, b: band.max })} {unit}</p>}
    </div>
  )
}

interface Common { loading: boolean; error: string | null; retry: () => void; height?: number }

/** Single measured series over time with the recommended band shaded. */
export function HistoryChart({ data, band, bandAt, range, unit, name, decimals = 1, color = CHART.c1, loading, error, retry, height = 260, step, zeroBased }: Common & {
  data: SeriesPoint[] | null; band?: Range; range: TimeRange; unit: string; name: string; decimals?: number; color?: string; step?: boolean
  /** Time-varying target, e.g. day/night temperature. Drawn as a stepped band. */
  bandAt?: (t: number) => Range; zeroBased?: boolean
}) {
  if (error) return <div style={{ height }}><ErrorState message={error} onRetry={retry} /></div>
  if (loading || !data) return <ChartSkeleton height={height} />
  const rows = bandAt ? data.map((d) => { const r = bandAt(d.t); return { ...d, band: [r.min, r.max] } }) : data
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <defs>
            <linearGradient id={`fill-${name.replace(/\W/g, '')}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity={0.14} />
              <stop offset="1" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          {band && <ReferenceArea y1={band.min} y2={band.max} fill={CHART.band} fillOpacity={0.45} stroke="none" ifOverflow="extendDomain" />}
          <XAxis dataKey="t" type="number" domain={['dataMin', 'dataMax']} scale="time" tickFormatter={tickTime(range)} tickLine={false} axisLine={{ stroke: CHART.grid }} minTickGap={40} />
          <YAxis domain={[zeroBased ? 0 : 'auto', 'auto']} tickLine={false} axisLine={false} width={48} tickFormatter={(v) => fmt(v, decimals > 1 ? 1 : 0)} />
          {bandAt && <Area type="stepAfter" dataKey="band" name={translate('Target')} stroke="none" fill={CHART.band} fillOpacity={0.5} isAnimationActive={false} activeDot={false} legendType="none" tooltipType="none" />}
          <Tooltip content={<ChartTooltip unit={unit} decimals={decimals} band={band} />} cursor={{ stroke: '#202824', strokeWidth: 1, strokeDasharray: '3 3' }} />
          <Area type={step ? 'stepAfter' : 'monotone'} dataKey="v" name={name} stroke={color} strokeWidth={2} fill={`url(#fill-${name.replace(/\W/g, '')})`} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: '#FBFAF5' }} animationDuration={700} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Daily totals as thin bars with an optional target line. */
export function DailyBars({ data, unit, name, decimals = 1, color = CHART.c1, loading, error, retry, height = 220, target, targetLabel }: Common & {
  data: SeriesPoint[] | null; unit: string; name: string; decimals?: number; color?: string; target?: number | Range; targetLabel?: string
}) {
  if (error) return <div style={{ height }}><ErrorState message={error} onRetry={retry} /></div>
  if (loading || !data) return <ChartSkeleton height={height} />
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          {typeof target === 'object' && target && <ReferenceArea y1={target.min} y2={target.max} fill={CHART.band} fillOpacity={0.45} stroke="none" />}
          <XAxis dataKey="t" tickFormatter={tickTime('days')} tickLine={false} axisLine={{ stroke: CHART.grid }} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} width={48} tickFormatter={(v) => fmt(v, 0)} />
          <Tooltip content={<ChartTooltip unit={unit} decimals={decimals} day band={typeof target === 'object' ? target : undefined} />} cursor={{ fill: '#202824', fillOpacity: 0.05 }} />
          <Bar dataKey="v" name={name} fill={color} fillOpacity={0.88} radius={[3, 3, 0, 0]} maxBarSize={16} animationDuration={700} />
          {typeof target === 'number' && <ReferenceLine y={target} stroke="#202824" strokeDasharray="4 4" label={{ value: targetLabel, position: 'insideTopRight', fontSize: 11, fill: CHART.ink3 }} />}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Two series on one shared axis (same unit), e.g. day vs night temperature. */
export function DualLine({ data, unit, a, b, height = 240, decimals = 1 }: {
  data: { t: number; a: number; b: number }[]; unit: string; a: string; b: string; height?: number; decimals?: number
}) {
  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <CartesianGrid vertical={false} stroke={CHART.grid} />
          <XAxis dataKey="t" tickFormatter={tickTime('days')} tickLine={false} axisLine={{ stroke: CHART.grid }} minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} width={48} domain={['auto', 'auto']} />
          <Tooltip content={<ChartTooltip unit={unit} decimals={decimals} day />} />
          <Line dataKey="a" name={a} stroke={CHART.c1} strokeWidth={2} dot={false} />
          <Line dataKey="b" name={b} stroke={CHART.c2} strokeWidth={2} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
