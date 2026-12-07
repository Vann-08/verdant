import type {
  ConnectionState, EnvironmentTargets, GrowingCycle, IrrigationConfig, LightingConfig,
  MetricKey, PlantPreset, SensorReading, SensorSnapshot, SeriesPoint, TimeRange,
} from '../domain/types'
import { calcDLI, isInPhotoperiod, lightingEnergy, parseHM } from '../lib/horticulture'

/**
 * Hardware boundary.
 *
 * Everything the UI knows about the physical facility arrives through a
 * SensorSource. Today that is MockSensorSource, which simulates plausible
 * readings from the active targets. A future MqttSensorSource (ESP32 nodes
 * publishing to `verdant/<workspace>/<hardware id>/telemetry`), RestSensorSource or a Node-RED
 * flow only needs to implement this interface; no component changes.
 */
export interface SimContext {
  preset: PlantPreset
  /** The leading crop, with every planted tier and the total plant count. */
  cycle: GrowingCycle
  /** Canopy area of every planted tier (m²). */
  areaM2: number
  targets: EnvironmentTargets
  lighting: LightingConfig
  irrigation: IrrigationConfig
  fault: boolean
}

export interface SensorSource {
  readonly kind: 'mock' | 'mqtt' | 'rest' | 'node-red'
  /** Start streaming snapshots. Returns an unsubscribe function. */
  connect(getCtx: () => SimContext, onSnapshot: (s: SensorSnapshot, conn: ConnectionState) => void, intervalMs?: number): () => void
  fetchHistory(metric: MetricKey, range: TimeRange, ctx: SimContext): Promise<SeriesPoint[]>
  fetchDaily(metric: DailyMetric, days: number, ctx: SimContext): Promise<SeriesPoint[]>
}

export type DailyMetric = 'dli' | 'waterL' | 'energyKwh' | 'tempMean' | 'humidityMean'

export const METRIC_META: Record<MetricKey, { label: string; unit: string; decimals: number; help: string }> = {
  airTemp: { label: 'Air temperature', unit: '°C', decimals: 1, help: 'Dry-bulb air temperature at canopy height.' },
  humidity: { label: 'Relative humidity', unit: '%', decimals: 0, help: 'Water vapour in the air relative to saturation at the current temperature.' },
  co2: { label: 'CO₂', unit: 'ppm', decimals: 0, help: 'Carbon dioxide concentration. Enrichment to 800–1000 ppm speeds photosynthesis under strong light.' },
  ppfd: { label: 'Light intensity', unit: 'µmol/m²/s', decimals: 0, help: 'PPFD: photosynthetic photons (400–700 nm) landing on one square metre of canopy every second. An instantaneous rate.' },
  dli: { label: 'Daily light integral', unit: 'mol/m²/day', decimals: 1, help: 'DLI: the total photosynthetic light delivered over a day. DLI = PPFD × hours × 3600 ÷ 1,000,000.' },
  substrateMoisture: { label: 'Substrate moisture', unit: '%', decimals: 0, help: 'Volumetric water content of the growing plug or substrate.' },
  waterTemp: { label: 'Water temperature', unit: '°C', decimals: 1, help: 'Nutrient solution temperature. Warm water holds less oxygen and invites root disease.' },
  tankLevel: { label: 'Tank level', unit: '%', decimals: 0, help: 'Nutrient reservoir fill level.' },
  airflow: { label: 'Air circulation', unit: 'm/s', decimals: 2, help: 'Horizontal air speed across the canopy. Too little causes tipburn and disease.' },
}

// ---------- deterministic noise ----------
function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (s: string) => [...s].reduce((h, c) => (Math.imul(31, h) + c.charCodeAt(0)) | 0, 7)
const mid = (r: { min: number; max: number }) => (r.min + r.max) / 2
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n))

const STEP: Record<TimeRange, { stepMin: number; count: number }> = {
  '24h': { stepMin: 15, count: 96 },
  '7d': { stepMin: 60, count: 168 },
  '30d': { stepMin: 180, count: 240 },
}

/** Model value of a metric at a moment, without noise. */
function model(metric: MetricKey, at: Date, ctx: SimContext): number {
  const hour = at.getHours() + at.getMinutes() / 60
  const lit = ctx.lighting.on && isInPhotoperiod(ctx.lighting, hour)
  const t = ctx.targets
  switch (metric) {
    case 'airTemp': return lit ? mid(t.tempDay) + 0.3 : mid(t.tempNight) + 0.2
    case 'humidity': return mid(t.humidity) + (lit ? -2 : 3.5)
    case 'co2': return mid(t.co2) + (lit ? -40 : 90)
    case 'ppfd': return lit ? ctx.lighting.ppfd : 0
    case 'dli': return accumulatedDLI(ctx.lighting, at)
    case 'substrateMoisture': return mid(t.substrateMoisture) + 2
    case 'waterTemp': return mid(t.waterTemp) + (lit ? 0.4 : -0.3)
    case 'tankLevel': return 72
    case 'airflow': return (0.6 * t.airflowPct) / 100
  }
}

/** DLI accumulated since the start of today's photoperiod up to `at`. */
export function accumulatedDLI(l: LightingConfig, at: Date) {
  if (!l.on) return 0
  const hour = at.getHours() + at.getMinutes() / 60
  const start = parseHM(l.startTime)
  let elapsed = hour - start
  if (elapsed < 0) elapsed += 24
  return calcDLI(l.ppfd, Math.min(elapsed, l.photoperiod))
}

const NOISE: Record<MetricKey, number> = {
  airTemp: 0.35, humidity: 2.2, co2: 35, ppfd: 6, dli: 0, substrateMoisture: 1.6, waterTemp: 0.2, tankLevel: 0, airflow: 0.02,
}

function snapshotNoise(metric: MetricKey, rnd: () => number) {
  return (rnd() - 0.5) * 2 * NOISE[metric]
}

export class MockSensorSource implements SensorSource {
  readonly kind = 'mock' as const
  private tank = 74
  private moisture: number | null = null

  connect(getCtx: () => SimContext, onSnapshot: (s: SensorSnapshot, c: ConnectionState) => void, intervalMs = 3000) {
    const rnd = mulberry32(Date.now() & 0xffff)
    let last: SensorSnapshot | null = null
    const tick = () => {
      const ctx = getCtx()
      const now = new Date()
      if (ctx.fault) {
        if (last) {
          const stale = Object.fromEntries(Object.entries(last).map(([k, r]) => [k, { ...r, quality: 'stale' as const }])) as SensorSnapshot
          onSnapshot(stale, 'offline')
        }
        return
      }
      // Slow processes with memory: tank drains, substrate dries between irrigation events.
      this.tank = this.tank > 22 ? this.tank - 0.02 : 96
      const mTarget = model('substrateMoisture', now, ctx)
      this.moisture = this.moisture == null ? mTarget : this.moisture + (mTarget - this.moisture) * 0.15 - 0.05
      const snap = {} as SensorSnapshot
      for (const metric of Object.keys(METRIC_META) as MetricKey[]) {
        let v = model(metric, now, ctx) + snapshotNoise(metric, rnd)
        if (metric === 'tankLevel') v = this.tank
        if (metric === 'substrateMoisture') v = this.moisture + snapshotNoise(metric, rnd) * 0.3
        if (metric === 'ppfd' && v < 5) v = 0
        // humidity tends to creep up slightly under dense canopies late in the cycle
        if (metric === 'humidity') v += 1.5
        snap[metric] = {
          metric, value: clamp(v, 0, metric === 'co2' ? 5000 : 2000), unit: METRIC_META[metric].unit, at: now.getTime(), quality: 'simulated',
        } satisfies SensorReading
      }
      last = snap
      onSnapshot(snap, 'online')
    }
    tick()
    const id = setInterval(tick, intervalMs)
    return () => clearInterval(id)
  }

  /** Simulates a network round trip so the UI exercises its loading and error states. */
  async fetchHistory(metric: MetricKey, range: TimeRange, ctx: SimContext): Promise<SeriesPoint[]> {
    await delay(260 + Math.random() * 380)
    if (ctx.fault) throw new Error('Gateway did not respond within 5 s')
    const { stepMin, count } = STEP[range]
    const rnd = mulberry32(hash(metric + range + ctx.preset.id))
    const end = Math.floor(Date.now() / (stepMin * 60000)) * stepMin * 60000
    const out: SeriesPoint[] = []
    let drift = 0
    for (let i = count - 1; i >= 0; i--) {
      const at = new Date(end - i * stepMin * 60000)
      drift = drift * 0.86 + (rnd() - 0.5) * NOISE[metric] * 0.9
      let v = model(metric, at, ctx) + drift
      if (metric === 'ppfd') v = model('ppfd', at, ctx) * (0.98 + rnd() * 0.04)
      if (metric === 'dli') v = accumulatedDLI(ctx.lighting, at)
      if (metric === 'tankLevel') v = 96 - ((count - i) % 60) * 1.2
      out.push({ t: at.getTime(), v: Math.max(0, v) })
    }
    return out
  }

  async fetchDaily(metric: DailyMetric, days: number, ctx: SimContext): Promise<SeriesPoint[]> {
    await delay(240 + Math.random() * 300)
    if (ctx.fault) throw new Error('Gateway did not respond within 5 s')
    const rnd = mulberry32(hash(metric + days + ctx.preset.id + ctx.cycle.zoneIds.join('')))
    const today = new Date(); today.setHours(0, 0, 0, 0)
    const dliToday = calcDLI(ctx.lighting.ppfd, ctx.lighting.photoperiod)
    const area = ctx.areaM2
    const kwh = lightingEnergy({ ...ctx.lighting, on: true }, area).kwhPerDay
    const waterPerPlant = ctx.preset.waterPerPlantL
    const out: SeriesPoint[] = []
    for (let i = days - 1; i >= 0; i--) {
      const t = today.getTime() - i * 86_400_000
      const growth = 0.55 + 0.45 * ((days - i) / days) // plants drink more as they grow
      const r = rnd()
      let v = 0
      switch (metric) {
        case 'dli': v = r < 0.06 ? dliToday * 0.62 : dliToday * (0.96 + r * 0.06); break // occasional short day (maintenance)
        case 'waterL': v = ctx.cycle.plantCount * waterPerPlant * growth * (0.9 + r * 0.2); break
        case 'energyKwh': v = kwh * (0.97 + r * 0.05) + area * 1.9 /* HVAC + pumps baseline */; break
        case 'tempMean': v = (mid(ctx.targets.tempDay) * ctx.lighting.photoperiod + mid(ctx.targets.tempNight) * (24 - ctx.lighting.photoperiod)) / 24 + (r - 0.5) * 0.8; break
        case 'humidityMean': v = mid(ctx.targets.humidity) + 2 + (r - 0.5) * 5; break
      }
      out.push({ t, v })
    }
    return out
  }
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const sensorSource: SensorSource = new MockSensorSource()
