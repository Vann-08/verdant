/**
 * VERDANT domain model.
 *
 * The app keeps six concerns strictly apart so that real hardware can replace
 * the mock layer later without touching the UI:
 *   1. SensorReading / SensorSnapshot   – what the facility measures (services/sensors)
 *   2. PlantPreset                      – static horticultural knowledge (data/presets)
 *   3. EnvironmentTargets               – the setpoints the climate system should hold
 *   4. LightingConfig                   – LED schedule and intensity
 *   5. IrrigationConfig                 – pump schedule
 *   6. GrowingCycle                     – what is planted, where and when
 */

/** Illustration form. Built-in presets use their own; custom plants pick the closest. */
export type ArtForm =
  | 'lettuce' | 'pakchoy' | 'spinach' | 'kale'
  | 'basil' | 'mint' | 'strawberry' | 'arugula'

/** Built-in ids equal their ArtForm; custom plants get "custom-<random>". */
export type PlantId = string

export interface Range { min: number; max: number }

export type Difficulty = 'Easy' | 'Moderate' | 'Advanced'

export type PhaseKey = 'germination' | 'seedling' | 'vegetative' | 'maturation' | 'harvest'

export interface PhaseSpec { key: PhaseKey; label: string; days: number; note: string }

export type LightingProfileKey = 'seedling' | 'vegetative' | 'flowering' | 'custom'

export interface LightRecipe { ppfd: number; photoperiod: number }

export interface PlantPreset {
  id: PlantId
  art: ArtForm
  custom?: boolean
  commonName: string
  scientificName: string
  family: string
  summary: string
  /** Days from sowing to first harvest (typical, range). */
  cycleDays: Range
  phases: PhaseSpec[] // sums to typical cycle length; last item is the harvest window
  difficulty: Difficulty
  method: string
  methodNote: string
  temperature: { day: Range; night: Range }
  humidity: Range
  co2: Range
  ppfd: Range & { target: number }
  dli: Range & { target: number }
  photoperiod: number
  /** Light recipes per lighting profile. Flowering only meaningful for fruiting crops. */
  light: { seedling: LightRecipe; vegetative: LightRecipe; flowering: LightRecipe | null }
  substrateMoisture: Range
  waterTemp: Range
  ec: Range
  ph: Range
  irrigation: { intervalMin: number; durationSec: number }
  /** Approximate fresh-weight yield per plant (g) used for harvest estimates. */
  yieldPerPlantG: number
  /** Canopy height at harvest (cm), for the reference growth curve. */
  maxHeightCm: number
  /** Net water uptake per plant at maturity (L/day). */
  waterPerPlantL: number
  notes: string[]
  /** Illustration tint. */
  tone: string
}

/**
 * One rack in the growing room. Every tier of a rack has the same tray, so
 * plant sites and canopy area are given per tier. Zone ids are rack id + tier
 * number ("A1" is rack A, bottom tier).
 */
export interface RackDef {
  id: string // e.g. "A"
  tiers: number // 1..12
  sites: number // plant sites per tier
  areaM2: number // canopy area per tier
}

export interface Zone {
  id: string // e.g. "A2"
  rack: string
  level: number // 1 = floor level
  capacity: number // plant sites in the tray
  areaM2: number
}

export interface Observation {
  id: string
  date: string // ISO date
  dap: number
  heightCm?: number
  leafCount?: number
  note: string
  photo?: string // data URL (kept small; resized client side)
}

/**
 * A crop growing on one or more tiers. Several cycles can run at once, each on
 * its own tiers (a whole rack, or single tiers), with its own planting date.
 */
export interface GrowingCycle {
  id: string
  presetId: PlantId
  plantingDate: string // ISO date (yyyy-mm-dd)
  plantCount: number
  zoneIds: string[]
  activatedAt: string
  observations: Observation[]
}

export type ValueSource = 'preset' | 'manual'

export interface EnvironmentTargets {
  source: ValueSource
  tempDay: Range
  tempNight: Range
  humidity: Range
  co2: Range
  substrateMoisture: Range
  waterTemp: Range
  airflowPct: number // fan duty cycle
}

export interface LightingConfig {
  on: boolean
  profile: LightingProfileKey
  ppfd: number // setpoint at canopy, µmol/m²/s
  startTime: string // "HH:MM"
  photoperiod: number // hours
  spectrum: { blue: number; red: number; farRed: number } // percent of output
  efficacy: number // µmol/J of fixtures
}

export interface IrrigationConfig {
  mode: 'auto' | 'manual'
  intervalMin: number
  durationSec: number
  flowLpm: number // per active zone manifold
  tankCapacityL: number
  pumpOverride: boolean
  lastRunAt: string | null
}

export type ConnectionState = 'online' | 'degraded' | 'offline'

export type MetricKey =
  | 'airTemp' | 'humidity' | 'co2' | 'ppfd' | 'dli'
  | 'substrateMoisture' | 'waterTemp' | 'tankLevel' | 'airflow'

export interface SensorReading {
  metric: MetricKey
  value: number
  unit: string
  at: number // epoch ms
  quality: 'measured' | 'simulated' | 'stale'
}

export type SensorSnapshot = Record<MetricKey, SensorReading>

export type TimeRange = '24h' | '7d' | '30d'

export interface SeriesPoint { t: number; v: number }

export interface Settings {
  facilityName: string
  operator: string
  dataSource: 'mock' | 'mqtt' | 'rest' | 'node-red'
  endpoint: string
  pollSeconds: number
  tariffPerKwh: number
  currency: string
  simulateFault: boolean
  notifications: { thresholds: boolean; irrigation: boolean; lighting: boolean }
}

export type PageKey =
  | 'overview' | 'library' | 'environment' | 'lighting'
  | 'irrigation' | 'growth' | 'analytics' | 'settings'
