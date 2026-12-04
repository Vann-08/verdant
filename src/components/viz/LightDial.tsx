import { useEffect, useState } from 'react'
import type { LightingConfig } from '../../domain/types'
import { calcDLI, fmtHM, parseHM } from '../../lib/horticulture'
import { fmt } from '../../lib/metrics'
import { useT } from '../../i18n'

const C = 160
const R = 118

const pt = (h: number, r: number) => {
  const a = ((h / 24) * 360 - 90) * (Math.PI / 180)
  return [C + r * Math.cos(a), C + r * Math.sin(a)]
}

function arc(h0: number, h1: number, r: number) {
  const span = h1 - h0
  if (span >= 24) return `M${C} ${C - r} A${r} ${r} 0 1 1 ${C - 0.01} ${C - r}`
  const [x0, y0] = pt(h0, r)
  const [x1, y1] = pt(h1, r)
  return `M${x0} ${y0} A${r} ${r} 0 ${span > 12 ? 1 : 0} 1 ${x1} ${y1}`
}

/** 24-hour clock face. Midnight at the top, the lit window as a lime arc. */
export function LightDial({ l }: { l: LightingConfig }) {
  const [now, setNow] = useState(new Date())
  const { t } = useT()
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 30000); return () => clearInterval(id) }, [])
  const h = now.getHours() + now.getMinutes() / 60
  const start = parseHM(l.startTime)
  const end = start + l.photoperiod
  const dli = calcDLI(l.ppfd, l.photoperiod)
  const [hx, hy] = pt(h, R + 22)
  const [hx0, hy0] = pt(h, 58)
  const [sx, sy] = pt(start, R + 32)
  const [ex, ey] = pt(end % 24, R + 32)
  return (
    <svg viewBox="-24 -24 368 368" className="mx-auto w-full max-w-[340px]" role="img" aria-label={t('Lights on {start} for {h} hours. DLI {dli}.', { start: l.startTime, h: l.photoperiod, dli: fmt(dli, 1) })}>
      <circle cx={C} cy={C} r={R} fill="none" stroke="#24463a" strokeWidth={26} />
      {/* night shading inside */}
      <circle cx={C} cy={C} r={R - 22} fill="#1b372e" />
      {l.on && <path d={arc(start, end, R)} fill="none" stroke="#D5E7A1" strokeWidth={26} strokeLinecap="butt" className="transition-all duration-500" />}
      {!l.on && <path d={arc(start, end, R)} fill="none" stroke="#D5E7A1" strokeOpacity={0.18} strokeWidth={26} strokeDasharray="3 5" />}
      {/* ticks */}
      {Array.from({ length: 96 }, (_, i) => {
        const hr = i / 4
        const major = i % 12 === 0
        const hour = i % 4 === 0
        const [x0, y0] = pt(hr, R - 13 - (major ? 10 : hour ? 6 : 3))
        const [x1, y1] = pt(hr, R - 13)
        return <line key={i} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#a7b9a0" strokeOpacity={major ? 0.9 : hour ? 0.45 : 0.2} strokeWidth={major ? 1.5 : 1} />
      })}
      {[0, 6, 12, 18].map((hr) => {
        const [x, y] = pt(hr, R - 38)
        return <text key={hr} x={x} y={y + 4} textAnchor="middle" fontSize="11" fill="#a7b9a0" fontFamily="Instrument Sans">{String(hr).padStart(2, '0')}</text>
      })}
      {/* start / end labels */}
      <text x={sx} y={sy + 4} textAnchor="middle" fontSize="11" fontWeight={600} fill="#D5E7A1" fontFamily="Instrument Sans">{l.startTime}</text>
      <text x={ex} y={ey + 4} textAnchor="middle" fontSize="11" fontWeight={600} fill="#D5A65A" fontFamily="Instrument Sans">{fmtHM(end)}</text>
      {/* now hand */}
      <line x1={hx0} y1={hy0} x2={hx} y2={hy} stroke="#F5F4ED" strokeWidth={2} strokeLinecap="round" />
      <circle cx={hx} cy={hy} r={3.5} fill="#F5F4ED" />
      {/* centre readout */}
      <text x={C} y={C - 16} textAnchor="middle" fontSize="11.5" fill="#a7b9a0" fontFamily="Instrument Sans">{t('Daily light integral')}</text>
      <text x={C} y={C + 22} textAnchor="middle" fontSize="44" fill="#F5F4ED" fontFamily="Newsreader" fontWeight={360}>{l.on ? fmt(dli, 1) : '0.0'}</text>
      <text x={C} y={C + 42} textAnchor="middle" fontSize="11.5" fill="#a7b9a0" fontFamily="Instrument Sans">mol/m²/day</text>
    </svg>
  )
}
