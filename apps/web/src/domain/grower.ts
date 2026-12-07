/**
 * Phase 3: the grower's records. Several growing cycles can run at once, each
 * in one zone. Care reminders are generated from the cycle's plant preset;
 * only completions and custom tasks are stored. Health entries hold manual
 * readings and are never mixed with sensor data.
 */
import type { PlantId } from './types'

/** A zone someone can plant in, with where it sits. */
export interface Place {
  facilityId: string
  facilityName: string
  roomId: string
  roomName: string
  zoneId: string
  zoneName: string
}

export type CycleStatus = 'active' | 'harvested' | 'ended'

export interface GardenCycle {
  id: string
  facilityId: string
  roomId: string
  zoneId: string
  presetId: PlantId
  /** Copy of the preset's name, for members who do not have a custom preset. */
  presetName: string
  /** Optional nickname, such as "Basil on the windowsill". */
  name: string | null
  plantCount: number
  plantingDate: string // yyyy-mm-dd
  status: CycleStatus
  endedOn: string | null
  createdAt: string
  createdBy?: string
  /** Rack tiers the cycle covers on the dashboard ("A1", "A2"), when it is on the racks. */
  tiers?: string[]
}

export interface NewCycle {
  place: Place
  presetId: PlantId
  presetName: string
  name: string | null
  plantCount: number
  plantingDate: string
}

/** A custom task (taskKey 'custom') or the completion of a generated reminder ('water:2026-12-05'). */
export interface CareRecord {
  id: string
  cycleId: string
  taskKey: string
  title: string | null
  dueOn: string
  doneAt: string | null
  doneBy?: string | null
}

export type Condition = 'good' | 'fair' | 'poor'

export const SYMPTOMS = ['yellowing', 'brown-tips', 'wilting', 'spots', 'pests', 'mould', 'leggy', 'slow-growth'] as const
export type Symptom = (typeof SYMPTOMS)[number]

export interface ManualReadings {
  airTempC?: number
  humidityPct?: number
  ph?: number
  ecMs?: number
  waterTempC?: number
}

export interface HealthEntry extends ManualReadings {
  id: string
  cycleId: string
  observedOn: string
  condition: Condition
  symptoms: Symptom[]
  heightCm?: number
  leafCount?: number
  note?: string
  photo?: string
  createdAt: string
  recordedBy?: string
}

export type NewHealthEntry = Omit<HealthEntry, 'id' | 'cycleId' | 'createdAt' | 'recordedBy'>

export type Grade = 'premium' | 'standard' | 'reject'

export interface HarvestRecord {
  id: string
  cycleId: string
  harvestedOn: string
  weightG: number
  plantCount?: number
  grade: Grade
  note?: string
  createdAt: string
  recordedBy?: string
}

export type NewHarvest = Omit<HarvestRecord, 'id' | 'cycleId' | 'createdAt' | 'recordedBy'>

/** Everything the grower pages show for one workspace. */
export interface GrowerData {
  places: Place[]
  cycles: GardenCycle[]
  care: CareRecord[]
  health: HealthEntry[]
  harvests: HarvestRecord[]
  /** Display names of the people who appear in these records, by user id. */
  names: Record<string, string>
}
