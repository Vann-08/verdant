import type { Range, SeriesPoint } from '../../domain/types'

/** Minimal sparkline with the target band drawn behind the line. */
export function Sparkline({ data, band, height = 36, color = '#315C45', className = '' }: {
  data: SeriesPoint[]; band?: Range; height?: number; color?: string; className?: string
}) {
  if (data.length < 2) return <div style={{ height }} className={`skeleton ${className}`} />
  const w = 160
  const vals = data.map((d) => d.v)
  let lo = Math.min(...vals), hi = Math.max(...vals)
  if (band) { lo = Math.min(lo, band.min); hi = Math.max(hi, band.max) }
  const pad = (hi - lo) * 0.12 || 1
  lo -= pad; hi += pad
  const x = (i: number) => (i / (data.length - 1)) * w
  const y = (v: number) => height - ((v - lo) / (hi - lo)) * height
  const d = data.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const last = data[data.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className={`w-full ${className}`} style={{ height }} aria-hidden>
      {band && <rect x={0} width={w} y={y(band.max)} height={Math.max(1, y(band.min) - y(band.max))} fill="#D5E7A1" opacity={0.45} />}
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      <circle cx={x(data.length - 1)} cy={y(last.v)} r={2.5} fill={color} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** Horizontal gauge: scale, recommended band and current reading. */
export function RangeBar({ value, band, scale, className = '' }: { value: number | null; band: Range; scale: Range; className?: string }) {
  const p = (v: number) => Math.max(0, Math.min(100, ((v - scale.min) / (scale.max - scale.min)) * 100))
  const inBand = value != null && value >= band.min && value <= band.max
  return (
    <div className={`relative h-2 ${className}`} aria-hidden>
      <div className="absolute inset-x-0 top-[3px] h-[2px] bg-line-2" />
      <div className="absolute top-0 h-2 rounded-[1px] bg-lime" style={{ left: `${p(band.min)}%`, width: `${p(band.max) - p(band.min)}%` }} />
      {value != null && (
        <div className="absolute -top-[3px] h-[14px] w-[3px] -translate-x-1/2 rounded-full transition-[left] duration-700"
          style={{ left: `${p(value)}%`, background: inBand ? '#142B24' : '#b77a12' }} />
      )}
    </div>
  )
}
