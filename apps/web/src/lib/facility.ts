import type { ConnectionState, GrowingCycle, LightingConfig, MetricKey, SensorSnapshot, Zone } from '../domain/types'
import { ZONES, rangeStatus } from './horticulture'

/**
 * Physical layout of Growing Room 1 and the sensors installed in it.
 *
 * The mock feed produces one room-level reading per metric. Real rooms are not
 * uniform: warm air rises, the lowest tier is the most humid, and each LED bar
 * delivers slightly different PPFD. zoneAdjust() applies those gradients so
 * every sensor and every zone shows a plausible, internally consistent value.
 * A real adapter would supply per-sensor readings directly and skip this step.
 */

export type Rack = 'A' | 'B' | 'C'
export const RACKS: Rack[] = ['A', 'B', 'C']
export const TIERS = [4, 3, 2, 1] as const
/** Tier deck height above the floor in metres (top of tray). */
export const TIER_HEIGHT_M: Record<number, number> = { 1: 0.35, 2: 0.95, 3: 1.55, 4: 2.15 }

const RACK_BIAS: Record<Rack, Partial<Record<MetricKey, number>>> = {
  A: { airTemp: 0, humidity: 0, co2: 10, airflow: 0.02 },
  B: { airTemp: 0.15, humidity: 2, co2: -15, airflow: -0.03 }, // middle rack, least air exchange
  C: { airTemp: -0.2, humidity: -1, co2: 20, airflow: 0.04 },
}
const hash01 = (s: string) => {
  let h = 7
  for (const c of s) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0
  return ((h >>> 0) % 1000) / 1000
}

export const zoneById = (id: string) => ZONES.find((z) => z.id === id)!
export const isActive = (cycle: GrowingCycle, zoneId: string) => cycle.zoneIds.includes(zoneId)

/** Plants per zone: the cycle total spread over its zones, remainder to the first zones. */
export function plantsInZone(cycle: GrowingCycle, zoneId: string) {
  const i = cycle.zoneIds.indexOf(zoneId)
  if (i < 0) return 0
  const n = cycle.zoneIds.length
  return Math.floor(cycle.plantCount / n) + (i < cycle.plantCount % n ? 1 : 0)
}

/** Room reading → reading at a given zone. Returns null when nothing is measured there. */
export function zoneAdjust(metric: MetricKey, room: number, zone: Zone, active: boolean): number | null {
  const tier = zone.level - 2.5
  const bias = RACK_BIAS[zone.rack][metric] ?? 0
  switch (metric) {
    case 'airTemp': return room + tier * 0.3 + bias
    case 'humidity': return room - tier * 1.1 + bias
    case 'co2': return room + bias
    case 'airflow': return Math.max(0, room + bias - Math.abs(tier) * 0.02)
    case 'ppfd': return active ? room * (0.965 + hash01('ppfd' + zone.id) * 0.07) : 0
    case 'substrateMoisture': return active ? room + (hash01('sm' + zone.id) - 0.5) * 6 : null
    default: return room
  }
}

// ---------- Sensor registry ----------
export type SensorStatus = 'normal' | 'warning' | 'critical' | 'offline' | 'standby'

export interface SensorDef {
  id: string
  metric: MetricKey
  model: string
  /** Zone the probe sits in; reservoir probes have none. */
  zoneId?: string
  /** Where it is mounted, as an English template for t(). */
  mount: string
  /** Simulated hardware fault, so the offline state is visible in the demo. */
  offlineSinceMin?: number
}

const perRack = (r: Rack): SensorDef[] => [
  { id: `TH-${r}4`, metric: 'airTemp', model: 'SHT45', zoneId: `${r}4`, mount: 'Canopy, top tier' },
  { id: `TH-${r}4`, metric: 'humidity', model: 'SHT45', zoneId: `${r}4`, mount: 'Canopy, top tier' },
  { id: `TH-${r}1`, metric: 'airTemp', model: 'SHT45', zoneId: `${r}1`, mount: 'Canopy, bottom tier' },
  { id: `TH-${r}1`, metric: 'humidity', model: 'SHT45', zoneId: `${r}1`, mount: 'Canopy, bottom tier' },
  { id: `CO2-${r}`, metric: 'co2', model: 'SCD41', zoneId: `${r}3`, mount: 'Rack upright, mid height' },
  { id: `PAR-${r}2`, metric: 'ppfd', model: 'SQ-500', zoneId: `${r}2`, mount: 'Tray centre, canopy level' },
  { id: `SM-${r}3`, metric: 'substrateMoisture', model: 'TEROS 10', zoneId: `${r}3`, mount: 'Root plug, tray centre', offlineSinceMin: r === 'B' ? 17 : undefined },
  { id: `AF-${r}`, metric: 'airflow', model: 'FS7', zoneId: `${r}2`, mount: 'Across canopy, aisle side' },
]

export const SENSORS: SensorDef[] = [
  ...RACKS.flatMap(perRack),
  { id: 'WT-R1', metric: 'waterTemp', model: 'DS18B20', mount: 'Nutrient reservoir' },
  { id: 'LV-R1', metric: 'tankLevel', model: 'Ultrasonic', mount: 'Nutrient reservoir' },
]

export const sensorKey = (s: SensorDef) => `${s.id}:${s.metric}`

export interface SensorState {
  def: SensorDef
  value: number | null
  status: SensorStatus
  /** Unix ms of the last reading received. */
  lastSeen: number | null
}

export function readSensor(
  def: SensorDef, snap: SensorSnapshot | null, conn: ConnectionState, cycle: GrowingCycle, lighting: LightingConfig, lit: boolean,
  band: { min: number; max: number },
): SensorState {
  const zone = def.zoneId ? zoneById(def.zoneId) : undefined
  const active = zone ? isActive(cycle, zone.id) : true
  const room = snap?.[def.metric]
  if (def.offlineSinceMin != null) return { def, value: null, status: 'offline', lastSeen: Date.now() - def.offlineSinceMin * 60000 }
  if (!room) return { def, value: null, status: conn === 'offline' ? 'offline' : 'standby', lastSeen: null }
  const value = zone ? zoneAdjust(def.metric, room.value, zone, active) : room.value
  const lastSeen = room.at
  if (conn === 'offline' || room.quality === 'stale') return { def, value, status: 'offline', lastSeen }
  if (value == null) return { def, value, status: 'standby', lastSeen }
  // PAR sensors on idle trays or during the dark period have nothing to judge against.
  if (def.metric === 'ppfd' && (!active || !lit || !lighting.on)) return { def, value, status: 'standby', lastSeen }
  const s = rangeStatus(value, band)
  return { def, value, status: s === 'ok' ? 'normal' : s === 'warn' ? 'warning' : 'critical', lastSeen }
}

export const SENSOR_STATUS_LABEL: Record<SensorStatus, string> = {
  normal: 'Normal', warning: 'Warning', critical: 'Critical', offline: 'Offline', standby: 'Standby',
}
