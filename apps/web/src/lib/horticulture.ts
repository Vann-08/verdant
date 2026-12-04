import type { GrowingCycle, LightingConfig, PhaseSpec, PlantPreset, Range, Zone } from '../domain/types'
import { locale } from '../i18n'

/** DLI (mol·m⁻²·d⁻¹) = PPFD (µmol·m⁻²·s⁻¹) × hours × 3600 s/h ÷ 1,000,000 µmol/mol */
export function calcDLI(ppfd: number, hours: number): number {
  return (ppfd * hours * 3600) / 1_000_000
}

/** Inverse of calcDLI: PPFD needed to hit a DLI in a given photoperiod. */
export function ppfdForDLI(dli: number, hours: number): number {
  return hours > 0 ? (dli * 1_000_000) / (hours * 3600) : 0
}

export const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d

export type Status = 'ok' | 'warn' | 'crit' | 'idle'

/** In range → ok, within 10% of the band width outside → warn, beyond → crit. */
export function rangeStatus(value: number, r: Range): Status {
  if (value >= r.min && value <= r.max) return 'ok'
  const span = Math.max(r.max - r.min, Math.abs(r.max) * 0.05, 1)
  const off = value < r.min ? r.min - value : value - r.max
  return off <= span * 0.35 ? 'warn' : 'crit'
}

export const STATUS_LABEL: Record<Status, string> = { ok: 'In range', warn: 'Drifting', crit: 'Out of range', idle: 'Idle' }

// ---------- dates ----------
const DAY = 86_400_000
export const toISODate = (d: Date) => {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}
export const parseISODate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY)
export const daysBetween = (a: Date, b: Date) => Math.floor((stripTime(b).getTime() - stripTime(a).getTime()) / DAY)
const stripTime = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate())

export const fmtDate = (d: Date | string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  (typeof d === 'string' ? parseISODate(d) : d).toLocaleDateString(locale(), opts)

// ---------- growing cycle ----------
export interface CycleProgress {
  dap: number // days after planting (0 on planting day)
  totalDays: number
  pct: number // 0..100
  phaseIndex: number
  phase: PhaseSpec
  dayInPhase: number
  harvestStart: Date
  harvestEnd: Date
  daysToHarvest: number
  phaseStarts: number[] // DAP at which each phase starts
  notStarted: boolean
}

export function cycleProgress(cycle: Pick<GrowingCycle, 'plantingDate'>, preset: PlantPreset, now = new Date()): CycleProgress {
  const planted = parseISODate(cycle.plantingDate)
  const rawDap = daysBetween(planted, now)
  const dap = Math.max(0, rawDap)
  const phaseStarts: number[] = []
  let acc = 0
  for (const p of preset.phases) { phaseStarts.push(acc); acc += p.days }
  const totalDays = acc
  const harvestStartDap = phaseStarts[phaseStarts.length - 1]
  let phaseIndex = preset.phases.length - 1
  for (let i = 0; i < preset.phases.length; i++) {
    if (dap < phaseStarts[i] + preset.phases[i].days) { phaseIndex = i; break }
  }
  return {
    dap,
    totalDays,
    pct: Math.min(100, (dap / totalDays) * 100),
    phaseIndex,
    phase: preset.phases[phaseIndex],
    dayInPhase: dap - phaseStarts[phaseIndex] + 1,
    harvestStart: addDays(planted, harvestStartDap),
    harvestEnd: addDays(planted, totalDays),
    daysToHarvest: Math.max(0, harvestStartDap - dap),
    phaseStarts,
    notStarted: rawDap < 0,
  }
}

// ---------- lighting ----------
export const parseHM = (s: string) => { const [h, m] = s.split(':').map(Number); return h + m / 60 }
export const fmtHM = (hours: number) => {
  const h = ((Math.floor(hours) % 24) + 24) % 24
  const m = Math.round((hours % 1) * 60)
  return `${String(h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`
}
export const lightsEndTime = (l: LightingConfig) => fmtHM(parseHM(l.startTime) + l.photoperiod)

/** Is "hour" (0–24 float) inside the photoperiod window, handling midnight wrap? */
export function isInPhotoperiod(l: LightingConfig, hour: number) {
  const start = parseHM(l.startTime)
  const end = start + l.photoperiod
  return end <= 24 ? hour >= start && hour < end : hour >= start || hour < end - 24
}

export const ZONES: Zone[] = (['A', 'B', 'C'] as const).flatMap((rack) =>
  [1, 2, 3, 4].map((level) => ({ id: `${rack}${level}`, rack, level, capacity: 72, areaM2: 2.4 })),
)

export function litArea(cycle: GrowingCycle) {
  return ZONES.filter((z) => cycle.zoneIds.includes(z.id)).reduce((s, z) => s + z.areaM2, 0)
}

/** Electrical load of the fixtures over the lit area (W) and daily energy (kWh). */
export function lightingEnergy(l: LightingConfig, areaM2: number) {
  const watts = l.on ? (l.ppfd * areaM2) / l.efficacy : 0
  return { watts, kwhPerDay: (watts * l.photoperiod) / 1000 }
}

/** Phase-appropriate lighting profile suggestion. */
export function suggestedProfile(preset: PlantPreset, phaseIndex: number): 'seedling' | 'vegetative' | 'flowering' {
  if (phaseIndex <= 1) return 'seedling'
  if (preset.light.flowering && phaseIndex >= 3) return 'flowering'
  return 'vegetative'
}

/** Logistic reference curve for canopy height (cm) at a given day after planting. */
export const referenceHeight = (p: PlantPreset, dap: number, total: number) => p.maxHeightCm / (1 + Math.exp(-(8 / total) * (dap - total * 0.5)))
