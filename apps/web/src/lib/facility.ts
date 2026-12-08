import type { ConnectionState, GrowingCycle, LightingConfig, MetricKey, SensorSnapshot, Zone } from '../domain/types'
import { rangeStatus } from './horticulture'
import { tierHeightM } from './layout'
import type { RackDef } from '../domain/types'

/**
 * Sensors installed in the growing room, placed on the configured racks.
 *
 * The mock feed produces one room-level reading per metric. Real rooms are not
 * uniform: warm air rises, the lowest tier is the most humid, and each LED bar
 * delivers slightly different PPFD. zoneAdjust() applies those gradients so
 * every sensor and every zone shows a plausible, internally consistent value.
 * A real adapter would supply per-sensor readings directly and skip this step.
 */

const KNOWN_BIAS: Record<string, Partial<Record<MetricKey, number>>> = {
  A: { airTemp: 0, humidity: 0, co2: 10, airflow: 0.02 },
  B: { airTemp: 0.15, humidity: 2, co2: -15, airflow: -0.03 }, // middle rack, least air exchange
  C: { airTemp: -0.2, humidity: -1, co2: 20, airflow: 0.04 },
}
const hash01 = (s: string) => {
  let h = 7
  for (const c of s) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0
  return ((h >>> 0) % 1000) / 1000
}
/** Small, stable per-rack offsets so racks do not read identically. */
function rackBias(rack: string, metric: MetricKey): number {
  const known = KNOWN_BIAS[rack]
  if (known) return known[metric] ?? 0
  const r = hash01(metric + rack) - 0.5
  switch (metric) {
    case 'airTemp': return r * 0.4
    case 'humidity': return r * 3
    case 'co2': return r * 40
    case 'airflow': return r * 0.08
    default: return 0
  }
}

export const zoneById = (zones: Zone[], id: string) => zones.find((z) => z.id === id)
export const isActive = (cycles: GrowingCycle[], zoneId: string) => cycles.some((c) => c.zoneIds.includes(zoneId))

/** Plants per zone: the cycle total spread over its zones, remainder to the first zones. */
export function plantsInZone(cycle: GrowingCycle | undefined, zoneId: string) {
  if (!cycle) return 0
  const i = cycle.zoneIds.indexOf(zoneId)
  if (i < 0) return 0
  const n = cycle.zoneIds.length
  return Math.floor(cycle.plantCount / n) + (i < cycle.plantCount % n ? 1 : 0)
}

/** Room reading → reading at a given zone. Returns null when nothing is measured there. */
export function zoneAdjust(metric: MetricKey, room: number, zone: Zone, active: boolean): number | null {
  const tier = zone.level - 2.5
  const bias = rackBias(zone.rack, metric)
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
  /** Registered device id; the sample kit has none. */
  uid?: string
  /** Name shown on screen, such as TH-A4. */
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

/**
 * The demo sensor kit on each rack: climate probes on the top and bottom
 * tiers, CO₂ mid-height, PAR, substrate moisture and airflow on lower tiers.
 * Racks with fewer tiers get the same kit squeezed onto the tiers they have.
 */
const perRack = (r: RackDef): SensorDef[] => {
  const top = r.tiers
  const at = (n: number) => `${r.id}${Math.min(n, top)}`
  const out: SensorDef[] = [
    { id: `TH-${r.id}${top}`, metric: 'airTemp', model: 'SHT45', zoneId: at(top), mount: 'Canopy, top tier' },
    { id: `TH-${r.id}${top}`, metric: 'humidity', model: 'SHT45', zoneId: at(top), mount: 'Canopy, top tier' },
  ]
  if (top > 1) out.push(
    { id: `TH-${r.id}1`, metric: 'airTemp', model: 'SHT45', zoneId: at(1), mount: 'Canopy, bottom tier' },
    { id: `TH-${r.id}1`, metric: 'humidity', model: 'SHT45', zoneId: at(1), mount: 'Canopy, bottom tier' },
  )
  const mid = Math.max(1, top - 1)
  out.push(
    { id: `CO2-${r.id}`, metric: 'co2', model: 'SCD41', zoneId: at(mid), mount: 'Rack upright, mid height' },
    { id: `PAR-${r.id}${Math.min(2, top)}`, metric: 'ppfd', model: 'SQ-500', zoneId: at(2), mount: 'Tray centre, canopy level' },
    { id: `SM-${r.id}${Math.min(3, top)}`, metric: 'substrateMoisture', model: 'TEROS 10', zoneId: at(3), mount: 'Root plug, tray centre', offlineSinceMin: r.id === 'B' ? 17 : undefined },
    { id: `AF-${r.id}`, metric: 'airflow', model: 'FS7', zoneId: at(2), mount: 'Across canopy, aisle side' },
  )
  return out
}

/** Every installed sensor for a rack layout, plus the reservoir probes. */
export function sensorsFor(layout: RackDef[]): SensorDef[] {
  return [
    ...layout.flatMap(perRack),
    { id: 'WT-R1', metric: 'waterTemp', model: 'DS18B20', mount: 'Nutrient reservoir' },
    { id: 'LV-R1', metric: 'tankLevel', model: 'Ultrasonic', mount: 'Nutrient reservoir' },
  ]
}

export const sensorKey = (s: SensorDef) => `${s.uid ?? s.id}:${s.metric}`

/** A sensor node registered on a tier (or at room level), as the dashboard sees it. */
export interface RegisteredSensor { id: string; kind?: string; name: string; model: string | null; position: string | null; metrics: MetricKey[]; tier: string | null }

/**
 * The dashboard's channels from registered sensor nodes: one per metric.
 * A node on a tier that is no longer in the layout is left out.
 */
export function sensorsFromDevices(devices: RegisteredSensor[], layout: RackDef[]): SensorDef[] {
  const tiers = new Set(layout.flatMap((r) => Array.from({ length: r.tiers }, (_, i) => `${r.id}${i + 1}`.toUpperCase())))
  const zoneOf = new Map(layout.flatMap((r) => Array.from({ length: r.tiers }, (_, i) => [`${r.id}${i + 1}`.toUpperCase(), `${r.id}${i + 1}`] as const)))
  return devices
    .filter((d) => (d.kind ?? 'sensor_node') === 'sensor_node' && (d.tier == null || tiers.has(d.tier.toUpperCase())))
    .flatMap((d) => d.metrics.map((metric) => ({
      uid: d.id, id: d.name, metric, model: d.model ?? '—',
      zoneId: d.tier == null ? undefined : zoneOf.get(d.tier.toUpperCase()),
      mount: d.position || (d.tier == null ? 'Room level' : 'On the tier'),
    })))
}

export type ActuatorKind = 'light_driver' | 'pump' | 'fan'
export const ACTUATOR_KINDS: ActuatorKind[] = ['light_driver', 'fan', 'pump']

/** A light, fan or pump the dashboard draws. Room-level ones have no zone. */
export interface ActuatorDef {
  /** Registered device id; the sample kit has none. */
  uid?: string
  id: string
  kind: ActuatorKind
  model: string
  zoneId?: string
  mount: string
}

/** The demo kit: an LED bar over every tier, a fan per rack, one nutrient pump for the room. */
export function actuatorsFor(layout: RackDef[]): ActuatorDef[] {
  return [
    ...layout.flatMap((r) => [
      ...Array.from({ length: r.tiers }, (_, i): ActuatorDef => ({ id: `LED-${r.id}${i + 1}`, kind: 'light_driver', model: 'LED bar 120 W', zoneId: `${r.id}${i + 1}`, mount: 'Above the tray' })),
      { id: `FAN-${r.id}`, kind: 'fan', model: 'HAF 150 mm', zoneId: `${r.id}${Math.max(1, Math.ceil(r.tiers / 2))}`, mount: 'Rack upright, mid height' } satisfies ActuatorDef,
    ]),
    { id: 'PUMP-1', kind: 'pump', model: 'Submersible 40 W', mount: 'Nutrient reservoir' },
  ]
}

const isActuator = (k: string): k is ActuatorKind => k === 'light_driver' || k === 'pump' || k === 'fan'

/** Registered lights, fans and pumps as the dashboard sees them. Ones on removed tiers are left out. */
export function actuatorsFromDevices(devices: (Omit<RegisteredSensor, 'metrics'> & { kind: string })[], layout: RackDef[]): ActuatorDef[] {
  const zoneOf = new Map(layout.flatMap((r) => Array.from({ length: r.tiers }, (_, i) => [`${r.id}${i + 1}`.toUpperCase(), `${r.id}${i + 1}`] as const)))
  return devices.flatMap((d) => {
    if (!isActuator(d.kind)) return []
    const zoneId = d.tier == null ? undefined : zoneOf.get(d.tier.toUpperCase())
    if (d.tier != null && !zoneId) return []
    return [{ uid: d.id, id: d.name, kind: d.kind, model: d.model ?? '—', zoneId, mount: d.position || (d.tier == null ? 'Room level' : 'On the tier') }]
  })
}

/** Lights that shine on a tier: its own, or a room-level driver that serves every tier. */
export const lightsOn = (acts: ActuatorDef[], zoneId: string) => acts.filter((a) => a.kind === 'light_driver' && (a.zoneId === zoneId || a.zoneId == null))
export const fansOn = (acts: ActuatorDef[], zoneId: string) => acts.filter((a) => a.kind === 'fan' && a.zoneId === zoneId)
export const hasPump = (acts: ActuatorDef[]) => acts.some((a) => a.kind === 'pump')

export interface SensorState {
  def: SensorDef
  value: number | null
  status: SensorStatus
  /** Unix ms of the last reading received. */
  lastSeen: number | null
}

export function readSensor(
  def: SensorDef, snap: SensorSnapshot | null, conn: ConnectionState, zones: Zone[], cycles: GrowingCycle[], lighting: LightingConfig, lit: boolean,
  band: { min: number; max: number },
): SensorState {
  const zone = def.zoneId ? zoneById(zones, def.zoneId) : undefined
  const active = zone ? isActive(cycles, zone.id) : true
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

export { tierHeightM }
