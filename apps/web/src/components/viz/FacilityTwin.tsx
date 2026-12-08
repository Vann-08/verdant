import type { GrowingCycle, PlantPreset, RackDef, Zone } from '../../domain/types'
import { fansOn, hasPump, lightsOn, plantsInZone, tierHeightM, type ActuatorDef, type SensorState } from '../../lib/facility'
import { cycleAt } from '../../lib/layout'
import type { Severity } from '../../store/useFacility'
import { PlantArt } from './PlantArt'
import { fmt } from '../../lib/metrics'
import { useT } from '../../i18n'

// Crop windows (aspect 0.734) so short rosettes and tall herbs both fill a tray.
const CROP: Partial<Record<string, string>> = { pakchoy: '10 37 80 59', kale: '10 37 80 59', strawberry: '6 32 88 65', basil: '4 29 92 68', mint: '4 29 92 68' }

const AXIS = 80
const RW = 232
const GAP = 36
const TOP = 48
const SLOTS = 8

const STATUS_FILL: Record<SensorState['status'], string> = { normal: '#8fbf7a', warning: '#e0a43a', critical: '#e0674f', offline: '#8b938e', standby: '#4f6e61' }
const SEV_STROKE: Record<Severity, string> = { critical: '#e0674f', warning: '#e0a43a', info: '#a7b9a0' }

interface Props {
  layout: RackDef[]
  zones: Zone[]
  cycles: GrowingCycle[]
  presetOf: (c: GrowingCycle) => PlantPreset
  /** 0..1 through the cycle. */
  growthOf: (c: GrowingCycle) => number
  lit: boolean
  lightsEnabled: boolean
  pumpRunning: boolean
  sensors: SensorState[]
  /** Lights, fans and pumps in the room; a tier without a light has no LED bar. */
  actuators: ActuatorDef[]
  zoneAlerts: Record<string, Severity>
  selected: string | null
  onSelect: (zoneId: string) => void
  /** Rack slots in this drawing, so a short last row keeps the same scale as full rows. */
  columns?: number
  /** Tier count to size for, so every row has the same tier height. */
  tierCount?: number
}

/**
 * Front elevation of the growing room: every configured rack and tier, the LED
 * bar over every tray, the crop on each tray, irrigation risers and every
 * installed sensor in place.
 */
export function FacilityTwin({ layout, zones, cycles, presetOf, growthOf, lit, lightsEnabled, pumpRunning, sensors, actuators, zoneAlerts, selected, onSelect, columns, tierCount }: Props) {
  const pump = hasPump(actuators)
  const { t } = useT()
  const maxTiers = tierCount ?? Math.max(...layout.map((r) => r.tiers))
  const slots = Math.max(columns ?? layout.length, layout.length)
  // Tall racks get shorter tiers so the drawing stays readable.
  const LH = maxTiers <= 4 ? 108 : maxTiers <= 6 ? 92 : 76
  const W = AXIS + RW * slots + GAP * (slots - 1) + 14
  const FLOOR = TOP + LH * maxTiers
  const H = FLOOR + 44
  const TIERS = Array.from({ length: maxTiers }, (_, i) => maxTiers - i)
  const activeZones = cycles.flatMap((c) => c.zoneIds)
  const rackX = (i: number) => AXIS + i * (RW + GAP)
  const tierY = (level: number) => TOP + (maxTiers - level) * LH

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="group" aria-label={t('Rack cross-section. {n} of {m} zones active.', { n: activeZones.length, m: zones.length })}>
      <defs>
        <linearGradient id="tw-cone" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#eef3cf" stopOpacity="0.26" />
          <stop offset="1" stopColor="#eef3cf" stopOpacity="0" />
        </linearGradient>
        <pattern id="tw-floor" width="7" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 7 L7 0" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="1" />
        </pattern>
      </defs>

      {/* height axis */}
      {TIERS.map((level) => {
        const y = tierY(level) + LH - 14
        return (
          <g key={level}>
            <line x1={AXIS - 14} x2={AXIS - 4} y1={y} y2={y} stroke="#a7b9a0" strokeOpacity="0.5" />
            <text x={AXIS - 18} y={y - 14} textAnchor="end" fontSize="12.5" fontWeight={600} fill="#c9d4c2" fontFamily="Instrument Sans">{t('Tier {n}', { n: level })}</text>
            <text x={AXIS - 18} y={y - 1} textAnchor="end" fontSize="11.5" fill="#a7b9a0" fontFamily="Instrument Sans">{fmt(tierHeightM(level), 2)} m</text>
          </g>
        )
      })}
      <line x1={AXIS - 9} x2={AXIS - 9} y1={TOP} y2={FLOOR} stroke="#a7b9a0" strokeOpacity="0.25" />

      {/* floor */}
      <rect x={0} y={FLOOR} width={W} height={H - FLOOR} fill="url(#tw-floor)" />
      <line x1={0} x2={W} y1={FLOOR} y2={FLOOR} stroke="#a7b9a0" strokeOpacity="0.35" />
      {layout.slice(1).map((_, i) => (
        <text key={i} x={rackX(i) + RW + GAP / 2} y={FLOOR + 18} textAnchor="middle" fontSize="11.5" fill="#6f8b7e" fontFamily="Instrument Sans">{t('Aisle')}</text>
      ))}

      {layout.map((def, ri) => {
        const rack = def.id
        const rx = rackX(ri)
        const rackTiers = TIERS.filter((l) => l <= def.tiers)
        const activeTiers = rackTiers.filter((l) => activeZones.includes(`${rack}${l}`))
        const crops = [...new Set(activeTiers.map((l) => cycleAt(cycles, `${rack}${l}`)!).map((c) => t(presetOf(c).commonName)))]
        const rackTop = tierY(def.tiers)
        const topActive = activeTiers.length ? Math.max(...activeTiers) : null
        const riserX = rx + RW - 10
        return (
          <g key={rack}>
            {/* header */}
            <text x={rx} y={rackTop - 18} fontSize="15" fontWeight={600} fill="#f5f4ed" fontFamily="Instrument Sans">{t('Rack {rack}', { rack })}</text>
            <text x={rx + RW} y={rackTop - 18} textAnchor="end" fontSize="12" fill="#a7b9a0" fontFamily="Instrument Sans">{t('{a} of {b} tiers active', { a: activeTiers.length, b: def.tiers })}</text>
            {crops.length > 0 && <text x={rx} y={rackTop - 34} fontSize="12" fill="#d5e7a1" fontFamily="Instrument Sans">{crops.length > 2 ? t('{n} crops', { n: crops.length }) : crops.join(' · ')}</text>}
            <line x1={rx} x2={rx + RW} y1={rackTop - 9} y2={rackTop - 9} stroke="#a7b9a0" strokeOpacity="0.25" />

            {/* uprights and feet */}
            <rect x={rx} y={rackTop - 4} width={4} height={FLOOR - rackTop + 4} fill="#3d5d50" />
            <rect x={rx + RW - 4} y={rackTop - 4} width={4} height={FLOOR - rackTop + 4} fill="#3d5d50" />
            <rect x={rx - 3} y={FLOOR - 3} width={10} height={3} fill="#4f6e61" />
            <rect x={rx + RW - 7} y={FLOOR - 3} width={10} height={3} fill="#4f6e61" />

            {/* irrigation supply riser */}
            {topActive != null && pump && (
              <g>
                <line x1={riserX} x2={riserX} y1={FLOOR} y2={tierY(topActive) + LH - 22} stroke={pumpRunning ? '#9cc3e8' : '#3168B8'} strokeOpacity={pumpRunning ? 0.95 : 0.6} strokeWidth={2.5} className={pumpRunning ? 'flow-line' : ''} />
                <title>{t('Nutrient supply riser, rack {rack}', { rack })}</title>
              </g>
            )}

            {rackTiers.map((level) => {
              const zone = zones.find((z) => z.rack === rack && z.level === level)!
              const cycle = cycleAt(cycles, zone.id)
              const active = !!cycle
              const preset = cycle ? presetOf(cycle) : null
              const growth = cycle ? growthOf(cycle) : 0
              const y = tierY(level)
              const lights = lightsOn(actuators, zone.id)
              const fans = fansOn(actuators, zone.id)
              const on = active && lit && lights.length > 0
              const plants = plantsInZone(cycle, zone.id)
              const filled = active ? Math.max(1, Math.round((plants / zone.capacity) * SLOTS)) : 0
              const slot = (RW - 56) / SLOTS
              const size = Math.min(LH - 34, slot * 1.45)
              const isSel = selected === zone.id
              const sev = zoneAlerts[zone.id]
              const zoneSensors = sensors.filter((s) => s.def.zoneId === zone.id)
              const trayY = y + LH - 14
              const ledState = !lights.length ? t('No light on this tier') : !active ? t('LED bar idle') : on ? t('LED bar on') : lightsEnabled ? t('LED bar off, dark period') : t('LED bar switched off')
              return (
                <g
                  key={zone.id}
                  role="button" tabIndex={0} aria-pressed={isSel}
                  aria-label={`${t(active ? 'Zone {id}, active' : 'Zone {id}, idle', { id: zone.id })}. ${preset ? t(preset.commonName) + ', ' + t('{a} of {b} sites planted', { a: plants, b: zone.capacity }) + '. ' : ''}${ledState}.`}
                  onClick={() => onSelect(zone.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(zone.id) } }}
                  className="cursor-pointer outline-none [&:focus-visible>.tw-focus]:opacity-100 [&:hover>.tw-hover]:opacity-100"
                >
                  <rect className="tw-hover opacity-0 transition-opacity" x={rx + 4} y={y} width={RW - 8} height={LH} fill="#ffffff" fillOpacity={0.035} />
                  {/* LED bar */}
                  {lights.length > 0 && (
                    <g>
                      <rect x={rx + 18} y={y + 5} width={RW - 36} height={5} rx={1} fill={on ? '#f4f7e4' : '#2c4a3e'} className={on ? 'led-glow' : ''} />
                      <rect x={rx + 18} y={y + 2} width={RW - 36} height={3} fill="#3d5d50" />
                      <title>{lights.map((a) => a.id).join(', ')}</title>
                    </g>
                  )}
                  {/* fans on this tier */}
                  {fans.map((f, i) => (
                    <g key={f.uid ?? f.id} transform={`translate(${rx + 14 + i * 14} ${y + 44})`}>
                      <circle r={5.5} fill="none" stroke="#9fb8a8" strokeWidth={1.2} />
                      <path d="M0 0 L0 -4.5 M0 0 L3.9 2.2 M0 0 L-3.9 2.2" stroke="#9fb8a8" strokeWidth={1.4} strokeLinecap="round" />
                      <title>{`${f.id}, ${t('Fan')}`}</title>
                    </g>
                  ))}
                  {on && <path d={`M${rx + 20} ${y + 10} L${rx + RW - 20} ${y + 10} L${rx + RW - 8} ${trayY} L${rx + 8} ${trayY} Z`} fill="url(#tw-cone)" />}

                  {/* plant sites */}
                  {Array.from({ length: SLOTS }, (_, i) => {
                    const cx = rx + 28 + i * slot + slot / 2
                    if (i < filled && preset) {
                      return (
                        <PlantArt key={i} id={preset.art} tone={preset.tone} growth={0.45 + growth * 0.55} pot={false} viewBox={CROP[preset.art] ?? '18 50 64 47'}
                          svgProps={{ x: cx - size / 2, y: trayY - size * 0.734 + 1, width: size, height: size * 0.734, opacity: on ? 1 : 0.72 }} />
                      )
                    }
                    return <circle key={i} cx={cx} cy={trayY - 2} r={2.6} fill="none" stroke="#6f8b7e" strokeOpacity={0.7} />
                  })}

                  {/* tray and deck */}
                  <rect x={rx + 12} y={trayY} width={RW - 24} height={6} rx={1} fill={active ? '#47695a' : '#2c4a3e'} />
                  <rect x={rx + 4} y={trayY + 6} width={RW - 8} height={3} fill="#3d5d50" />
                  {active && pump && <line x1={rx + 14} x2={riserX} y1={trayY + 3} y2={trayY + 3} stroke={pumpRunning ? '#9cc3e8' : '#3168B8'} strokeOpacity={pumpRunning ? 0.8 : 0.45} strokeWidth={1.2} />}

                  {/* zone label + occupancy */}
                  <g transform={`translate(${rx + 14} ${y + 27})`}>
                    <circle r={3.2} cx={2} cy={-4} fill={!active ? '#4f6e61' : on ? '#d5e7a1' : '#d5a65a'} />
                    <text x={10} y={0} fontSize="14" fontWeight={700} fill={active ? '#f5f4ed' : '#8ea597'} fontFamily="Instrument Sans">{zone.id}</text>
                    {preset && <text x={14 + zone.id.length * 9} y={0} fontSize="11.5" fill="#d5e7a1" fillOpacity={0.85} fontFamily="Instrument Sans">{short(t(preset.commonName))}</text>}
                  </g>
                  <text x={rx + RW - 16} y={y + 27} textAnchor="end" fontSize="12.5" fill={active ? '#c9d4c2' : '#6f8b7e'} fontFamily="Instrument Sans" className="num">
                    {active ? `${plants}/${zone.capacity}` : t('Idle')}
                  </text>

                  {/* sensors mounted in this zone */}
                  {zoneSensors.map((s, i) => {
                    const sx = rx + RW - 24 - i * 13
                    const sy = y + 38
                    return (
                      <g key={s.def.id + s.def.metric}>
                        <rect x={sx} y={sy} width={9} height={9} rx={1} fill={STATUS_FILL[s.status]} stroke="#142b24" strokeWidth={1} />
                        <title>{`${s.def.id}, ${t(s.def.metric === 'airTemp' ? 'Air temperature' : s.def.metric === 'humidity' ? 'Relative humidity' : s.def.metric === 'co2' ? 'CO₂' : s.def.metric === 'ppfd' ? 'Light intensity' : s.def.metric === 'substrateMoisture' ? 'Substrate moisture' : 'Air circulation')}`}</title>
                      </g>
                    )
                  })}

                  {/* alert ring, selection */}
                  {sev && !isSel && <rect x={rx + 5.5} y={y + 1.5} width={RW - 11} height={LH - 3} fill="none" stroke={SEV_STROKE[sev]} strokeOpacity={0.75} strokeWidth={1.5} />}
                  {isSel && <rect x={rx + 5} y={y + 1} width={RW - 10} height={LH - 2} fill="none" stroke="#d5e7a1" strokeWidth={2} />}
                  <rect className="tw-focus opacity-0" x={rx + 3} y={y - 1} width={RW - 6} height={LH + 2} fill="none" stroke="#f5f4ed" strokeDasharray="3 3" />
                </g>
              )
            })}
          </g>
        )
      })}
    </svg>
  )
}

const short = (s: string) => (s.length > 13 ? s.slice(0, 12) + '…' : s)
