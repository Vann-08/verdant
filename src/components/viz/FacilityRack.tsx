import { useState } from 'react'
import type { PlantPreset, Zone } from '../../domain/types'
import { ZONES } from '../../lib/horticulture'
import { PlantArt } from './PlantArt'
import { useT } from '../../i18n'

// Crop windows (aspect 0.734) so short rosettes and tall herbs both fill a tray.
const CROP: Partial<Record<string, string>> = { pakchoy: '10 37 80 59', kale: '10 37 80 59', strawberry: '6 32 88 65', basil: '4 29 92 68', mint: '4 29 92 68' }

const RACK_W = 270
const GAP = 34
const LEVEL_H = 92
const TOP = 26
const LEFT = 18

interface Props {
  preset: PlantPreset
  activeZones: string[]
  growth: number // 0..1
  lit: boolean // lights currently on
  spectrumRed: number // percent, tints the light cone
  selected?: string | null
  onSelect?: (zone: Zone) => void
  plantsPerZone: number
}

/**
 * Cross-section of the growing room: three racks, four tiers each, an LED bar
 * above every tray. Active trays show the crop at its current size.
 */
export function FacilityRack({ preset, activeZones, growth, lit, spectrumRed, selected, onSelect, plantsPerZone }: Props) {
  const [hover, setHover] = useState<string | null>(null)
  const { t } = useT()
  const width = LEFT * 2 + RACK_W * 3 + GAP * 2
  const height = TOP + LEVEL_H * 4 + 40
  // warmer cone when the recipe is red-heavy
  const coneColor = spectrumRed > 72 ? '#f2c9b8' : '#eef3cf'
  const shown = Math.min(5, Math.max(1, Math.round(plantsPerZone / 14)))

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={t('Rack cross-section. {n} of 12 zones active.', { n: activeZones.length })}>
      <defs>
        <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={coneColor} stopOpacity="0.34" />
          <stop offset="1" stopColor={coneColor} stopOpacity="0" />
        </linearGradient>
        <linearGradient id="led" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#f7f9e6" />
          <stop offset="0.5" stopColor="#ffffff" />
          <stop offset="1" stopColor="#f7f9e6" />
        </linearGradient>
        <pattern id="grate" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 6 L6 0" stroke="#ffffff" strokeOpacity="0.05" strokeWidth="1" />
        </pattern>
      </defs>

      {/* floor */}
      <rect x={0} y={TOP + LEVEL_H * 4 + 6} width={width} height={34} fill="url(#grate)" />
      <line x1={0} x2={width} y1={TOP + LEVEL_H * 4 + 6} y2={TOP + LEVEL_H * 4 + 6} stroke="#a7b9a0" strokeOpacity="0.25" />

      {(['A', 'B', 'C'] as const).map((rack, ri) => {
        const rx = LEFT + ri * (RACK_W + GAP)
        return (
          <g key={rack}>
            {/* uprights */}
            <rect x={rx} y={TOP - 8} width={4} height={LEVEL_H * 4 + 14} fill="#36584a" />
            <rect x={rx + RACK_W - 4} y={TOP - 8} width={4} height={LEVEL_H * 4 + 14} fill="#36584a" />
            <text x={rx + RACK_W / 2} y={TOP + LEVEL_H * 4 + 28} textAnchor="middle" fill="#a7b9a0" fontSize="12" fontFamily="Instrument Sans" letterSpacing="0.5">{t('Rack {rack}', { rack })}</text>

            {[4, 3, 2, 1].map((level, li) => {
              const zone = ZONES.find((z) => z.rack === rack && z.level === level)!
              const active = activeZones.includes(zone.id)
              const y = TOP + li * LEVEL_H
              const isHi = hover === zone.id || selected === zone.id
              const on = active && lit
              return (
                <g
                  key={zone.id}
                  onMouseEnter={() => setHover(zone.id)} onMouseLeave={() => setHover(null)}
                  onClick={() => onSelect?.(zone)}
                  style={{ cursor: onSelect ? 'pointer' : 'default' }}
                  tabIndex={onSelect ? 0 : undefined}
                  onKeyDown={(e) => { if (e.key === 'Enter') onSelect?.(zone) }}
                  role={onSelect ? 'button' : undefined}
                  aria-label={t(active ? 'Zone {id}, active' : 'Zone {id}, idle', { id: zone.id })}
                >
                  <rect x={rx + 4} y={y} width={RACK_W - 8} height={LEVEL_H} fill={isHi ? '#ffffff' : 'transparent'} fillOpacity={isHi ? 0.04 : 0} />
                  {/* LED bar */}
                  <rect x={rx + 14} y={y + 4} width={RACK_W - 28} height={5} rx={1.5} fill={on ? 'url(#led)' : '#2c4a3e'} className={on ? 'led-glow' : ''} />
                  {on && <path d={`M${rx + 16} ${y + 9} L${rx + RACK_W - 16} ${y + 9} L${rx + RACK_W - 6} ${y + LEVEL_H - 14} L${rx + 6} ${y + LEVEL_H - 14} Z`} fill="url(#cone)" />}
                  {/* plants */}
                  {active && Array.from({ length: shown }, (_, i) => {
                    const slot = (RACK_W - 40) / shown
                    const size = Math.min(80, slot * 1.5)
                    return (
                      <PlantArt key={i} id={preset.art} tone={preset.tone} growth={0.45 + growth * 0.55} pot={false} viewBox={CROP[preset.art] ?? "18 50 64 47"}
                        svgProps={{ x: rx + 20 + i * slot + (slot - size) / 2, y: y + LEVEL_H - 12 - size * 0.734, width: size, height: size * 0.734, opacity: lit ? 1 : 0.7 }} />
                    )
                  })}
                  {/* tray */}
                  <rect x={rx + 10} y={y + LEVEL_H - 13} width={RACK_W - 20} height={7} rx={1} fill={active ? '#3b5d4d' : '#24463a'} />
                  <rect x={rx + 4} y={y + LEVEL_H - 6} width={RACK_W - 8} height={3} fill="#36584a" />
                  {/* zone tag */}
                  <g transform={`translate(${rx + 16} ${y + 24})`}>
                    <circle r={3} cx={0} cy={-3.5} fill={active ? (lit ? '#d5e7a1' : '#d5a65a') : '#4a6a5c'} />
                    <text x={7} y={0} fill={active ? '#f5f4ed' : '#6f8b7e'} fontSize="11" fontFamily="Instrument Sans" fontWeight={600}>{zone.id}</text>
                  </g>
                  {!active && <text x={rx + RACK_W / 2} y={y + LEVEL_H / 2 + 6} textAnchor="middle" fill="#6f8b7e" fontSize="11" fontFamily="Instrument Sans">{t('Idle')}</text>}
                  {isHi && <rect x={rx + 4.5} y={y + 0.5} width={RACK_W - 9} height={LEVEL_H - 1} fill="none" stroke="#d5e7a1" strokeOpacity={0.6} strokeDasharray="3 3" rx={2} />}
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}
