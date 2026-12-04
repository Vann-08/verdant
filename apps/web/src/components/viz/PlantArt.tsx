import { memo, type SVGProps } from 'react'
import type { ArtForm } from '../../domain/types'

/**
 * Procedural botanical illustrations. Each species is composed from parametric
 * leaves whose outline (blade shape + margin) follows the real plant's
 * morphology: ruffled lettuce rosettes, spoon-shaped pak choy, lobed arugula,
 * serrated mint, trifoliate strawberry and so on.
 */

type Shape = 'ovate' | 'spoon' | 'lance' | 'round' | 'arrow'
type Edge = 'smooth' | 'ruffle' | 'serrate' | 'lobe' | 'crinkle'

interface Leaf { a: number; len: number; wid: number; shape: Shape; edge: Edge; shade: number; petiole?: number; x?: number; y?: number; stalk?: string }

const W: Record<Shape, (s: number) => number> = {
  ovate: (s) => Math.pow(Math.sin(Math.PI * Math.min(1, s * 1.05)), 0.85) * (1 - 0.25 * s),
  round: (s) => Math.pow(Math.sin(Math.PI * s), 0.6),
  lance: (s) => Math.pow(Math.sin(Math.PI * s), 1.1) * (1 - 0.35 * s),
  spoon: (s) => (s < 0.38 ? 0.16 : Math.pow(Math.sin((Math.PI * (s - 0.38)) / 0.62), 0.7)),
  arrow: (s) => (s < 0.3 ? 0.07 : Math.pow(Math.sin((Math.PI * (s - 0.3)) / 0.7), 0.8) * (1 - 0.3 * (s - 0.3))),
}

const M: Record<Edge, (s: number) => number> = {
  smooth: () => 1,
  ruffle: (s) => 1 + 0.09 * Math.sin(s * 46),
  serrate: (s) => 1 + 0.13 * (((s * 11) % 1) - 0.5),
  lobe: (s) => (s < 0.18 ? 0.6 : 0.42 + 0.58 * Math.abs(Math.sin(s * Math.PI * 4.6))),
  crinkle: (s) => 1 + 0.16 * Math.sin(s * 70) * Math.sin(s * 9 + 1),
}

function leafPath(l: Leaf) {
  const n = l.edge === 'smooth' ? 18 : 60
  const pts: [number, number][] = []
  const petiole = l.petiole ?? 0
  for (let i = 0; i <= n; i++) {
    const s = i / n
    const w = s < petiole ? 0.04 : W[l.shape]((s - petiole) / (1 - petiole)) * M[l.edge](s)
    pts.push([l.wid * w, -l.len * s])
  }
  const right = pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`)
  const left = [...pts].reverse().map(([x, y]) => `${(-x).toFixed(2)},${y.toFixed(2)}`)
  return `M0,0 L${right.join(' L')} L${left.join(' L')} Z`
}

function mix(hex: string, t: number) {
  // t < 0 darkens toward forest, t > 0 lightens toward lime/ivory
  const c = hex.match(/\w\w/g)!.map((h) => parseInt(h, 16))
  const target = t < 0 ? [20, 43, 36] : [228, 238, 190]
  const k = Math.abs(t)
  return `rgb(${c.map((v, i) => Math.round(v + (target[i] - v) * k)).join(',')})`
}

function rosette(count: number, spread: number, len: number, wid: number, shape: Shape, edge: Edge, opts: Partial<Leaf> = {}): Leaf[] {
  return Array.from({ length: count }, (_, i) => {
    const t = count === 1 ? 0.5 : i / (count - 1)
    const a = -spread / 2 + spread * t
    const center = 1 - Math.abs(t - 0.5) * 2
    return { a, len: len * (0.72 + 0.28 * center), wid, shape, edge, shade: -0.25 + center * 0.45, ...opts }
  })
}

const COMPOSE: Record<ArtForm, () => Leaf[]> = {
  lettuce: () => [
    ...rosette(7, 150, 42, 19, 'round', 'ruffle'),
    ...rosette(5, 100, 38, 18, 'round', 'ruffle', { shade: 0.25 }),
    ...rosette(3, 44, 30, 15, 'round', 'ruffle', { shade: 0.5 }),
  ],
  pakchoy: () => [
    ...rosette(5, 70, 52, 13, 'spoon', 'smooth', { stalk: '#eef1e2' }),
    ...rosette(3, 34, 46, 12, 'spoon', 'smooth', { shade: 0.2, stalk: '#f4f6ea' }),
  ],
  spinach: () => [
    ...rosette(7, 150, 40, 12, 'arrow', 'smooth'),
    ...rosette(4, 80, 34, 11, 'arrow', 'smooth', { shade: 0.15 }),
  ],
  kale: () => [
    ...rosette(5, 120, 54, 12, 'lance', 'crinkle', { petiole: 0.12 }),
    ...rosette(3, 60, 48, 11, 'lance', 'crinkle', { petiole: 0.1, shade: 0.15 }),
  ],
  basil: () => {
    const out: Leaf[] = []
    const nodes = [62, 46, 32, 20]
    nodes.forEach((y, i) => {
      const s = 1 - i * 0.18
      out.push({ a: -62 + i * 6, len: 22 * s, wid: 11 * s, shape: 'ovate', edge: 'smooth', shade: -0.1 + i * 0.15, y: -(92 - y) + 0 * i, x: 0 })
      out.push({ a: 62 - i * 6, len: 22 * s, wid: 11 * s, shape: 'ovate', edge: 'smooth', shade: -0.1 + i * 0.15, y: -(92 - y), x: 0 })
    })
    out.push({ a: 0, len: 14, wid: 7, shape: 'ovate', edge: 'smooth', shade: 0.6, y: -(92 - 14) })
    return out
  },
  mint: () => {
    const out: Leaf[] = []
    ;[[-8, 70], [8, 66]].forEach(([dx]) => {
      ;[64, 50, 37, 25, 15].forEach((y, i) => {
        const s = 1 - i * 0.14
        const base = { len: 16 * s, wid: 8.5 * s, shape: 'ovate' as const, edge: 'serrate' as const, shade: -0.2 + i * 0.18, y: -(92 - y) + (dx > 0 ? 6 : 0), x: dx * (1 - i * 0.12) }
        out.push({ ...base, a: -70 })
        out.push({ ...base, a: 70 })
      })
      out.push({ a: dx * 0.6, len: 10, wid: 5, shape: 'ovate', edge: 'serrate', shade: 0.6, y: -(92 - 10) + (dx > 0 ? 6 : 0), x: dx * 0.5 })
    })
    return out
  },
  strawberry: () => {
    const out: Leaf[] = []
    ;[-48, -14, 22, 52].forEach((a, i) => {
      const r = (a * Math.PI) / 180
      const L = 30 + (i % 2) * 6
      const tx = Math.sin(r) * L, ty = -Math.cos(r) * L
      ;[-38, 0, 38].forEach((d) => out.push({ a: a + d, len: 17, wid: 9.5, shape: 'ovate', edge: 'serrate', shade: -0.1 + (d === 0 ? 0.25 : 0), x: tx, y: ty }))
    })
    return out
  },
  arugula: () => [
    ...rosette(6, 120, 46, 9, 'lance', 'lobe', { petiole: 0.08 }),
    ...rosette(3, 50, 38, 8, 'lance', 'lobe', { petiole: 0.06, shade: 0.2 }),
  ],
}

const PETIOLES: Partial<Record<ArtForm, boolean>> = { strawberry: true }
const SCALE: Partial<Record<ArtForm, number>> = { basil: 0.8, mint: 0.8, strawberry: 1.1 }

export const PlantArt = memo(function PlantArt({ id, tone, growth = 1, className = '', pot = true, title, viewBox = '0 0 100 100', svgProps }: {
  id: ArtForm; tone: string; growth?: number; className?: string; pot?: boolean; title?: string
  viewBox?: string; svgProps?: SVGProps<SVGSVGElement>
}) {
  const leaves = COMPOSE[id]()
  const g = Math.max(0.12, Math.min(1, growth)) * (SCALE[id] ?? 1)
  const berry = tone
  if (id === 'strawberry') tone = '#4E7F45'
  const stem = id === 'basil' || id === 'mint'
  return (
    <svg viewBox={viewBox} {...svgProps} className={className} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <g transform={`translate(50 ${pot ? 86 : 96}) scale(${g}) translate(0 0)`}>
        {stem && (
          <g stroke={mix(tone, -0.45)} strokeWidth={1.6} strokeLinecap="round" fill="none">
            {id === 'basil' ? <path d="M0,0 L0,-78" /> : <><path d="M-2,0 C-6,-30 -8,-55 -4,-82" /><path d="M2,0 C6,-30 8,-50 4,-76" /></>}
          </g>
        )}
        {PETIOLES[id] && (
          <g stroke={mix(tone, -0.1)} strokeWidth={1.4} fill="none" strokeLinecap="round">
            {[-48, -14, 22, 52].map((a, i) => {
              const r = (a * Math.PI) / 180, L = 30 + (i % 2) * 6
              return <path key={a} d={`M0,0 Q${Math.sin(r) * L * 0.4},${-Math.cos(r) * L * 0.6} ${Math.sin(r) * L},${-Math.cos(r) * L}`} />
            })}
          </g>
        )}
        {leaves.map((l, i) => (
          <g key={i} transform={`translate(${l.x ?? 0} ${l.y ?? 0}) rotate(${l.a})`}>
            {l.stalk && <path d={`M-3,0 L-2.4,${-l.len * 0.42} L2.4,${-l.len * 0.42} L3,0 Z`} fill={l.stalk} stroke={mix(tone, -0.1)} strokeWidth={0.4} />}
            <path d={leafPath(l)} fill={mix(tone, l.shade)} stroke={mix(tone, -0.5)} strokeWidth={0.55} strokeLinejoin="round" />
            <path d={`M0,${-l.len * (l.petiole ?? (l.shape === 'spoon' ? 0.38 : l.shape === 'arrow' ? 0.3 : 0))} L0,${-l.len * 0.88}`} stroke={mix(tone, l.shade > 0.3 ? 0.1 : -0.35)} strokeWidth={0.5} opacity={0.7} />
          </g>
        ))}
        {id === 'strawberry' && g > 0.55 && (
          <g>
            <g transform="translate(-24 -6)">
              <path d="M0,-1 C-7,-1 -8,8 -4,14 C-2,17 2,17 4,14 C8,8 7,-1 0,-1 Z" fill={berry} stroke="#7a2a21" strokeWidth={0.5} />
              {[[-3, 4], [2, 3], [0, 8], [-2, 11], [3, 9]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={0.55} fill="#f1d27a" />)}
              <path d="M-4,0 L0,-3 L4,0 L1,-1 L0,1 L-1,-1 Z" fill="#3f6b3a" />
            </g>
            <g transform="translate(26 -16)">
              {[0, 72, 144, 216, 288].map((r) => <ellipse key={r} rx={2.4} ry={3.4} transform={`rotate(${r}) translate(0 -3.4)`} fill="#fbfaf5" stroke="#d9d5c4" strokeWidth={0.4} />)}
              <circle r={1.8} fill="#e2c35a" />
            </g>
          </g>
        )}
      </g>
      {pot && (
        <g>
          <path d="M37,86 L63,86 L60,97 L40,97 Z" fill="#2a2f2b" />
          <rect x={35} y={84} width={30} height={3.5} rx={0.8} fill="#3a413c" />
          <rect x={41} y={86.5} width={18} height={7} fill="#c9b994" opacity={0.85} />
          {[0, 1, 2, 3].map((i) => <line key={i} x1={42 + i * 5} y1={87} x2={42 + i * 5} y2={93} stroke="#a8986f" strokeWidth={0.5} />)}
        </g>
      )}
    </svg>
  )
})
