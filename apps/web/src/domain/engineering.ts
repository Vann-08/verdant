/**
 * Phase 5: engineering records. Devices are registered and placed but not yet
 * connected; automation rules are stored and checked against device safety
 * limits, and run only once the command service arrives (Phase 6).
 */
import type { MetricKey } from './types'

export type DeviceKind = 'sensor_node' | 'light_driver' | 'pump' | 'fan' | 'gateway'
export const DEVICE_KINDS: DeviceKind[] = ['sensor_node', 'light_driver', 'pump', 'fan', 'gateway']

/** Metrics a sensor node can report (DLI is calculated, never measured). */
export const SENSOR_METRICS: Exclude<MetricKey, 'dli'>[] = ['airTemp', 'humidity', 'co2', 'ppfd', 'substrateMoisture', 'waterTemp', 'tankLevel', 'airflow']
export type SensorMetric = (typeof SENSOR_METRICS)[number]

export interface DeviceLimits {
  max_ppfd?: number
  max_photoperiod_h?: number
  max_run_seconds?: number
  min_interval_minutes?: number
  min_pct?: number
  max_pct?: number
}

/** Which limits apply to each kind, with their allowed ranges. Mirrors check_device_limits() in the database. */
export const LIMITS: Record<DeviceKind, { key: keyof DeviceLimits; label: string; unit: string; min: number; max: number }[]> = {
  sensor_node: [],
  gateway: [],
  light_driver: [
    { key: 'max_ppfd', label: 'Maximum light intensity', unit: 'µmol/m²/s', min: 0, max: 2500 },
    { key: 'max_photoperiod_h', label: 'Maximum hours on per day', unit: 'h', min: 0, max: 24 },
  ],
  pump: [
    { key: 'max_run_seconds', label: 'Maximum run time', unit: 's', min: 1, max: 3600 },
    { key: 'min_interval_minutes', label: 'Minimum time between runs', unit: 'min', min: 0, max: 1440 },
  ],
  fan: [
    { key: 'min_pct', label: 'Minimum speed', unit: '%', min: 0, max: 100 },
    { key: 'max_pct', label: 'Maximum speed', unit: '%', min: 0, max: 100 },
  ],
}

export interface Device {
  id: string
  facilityId: string
  roomId: string
  zoneId: string | null
  kind: DeviceKind
  name: string
  model: string | null
  hardwareId: string | null
  position: string | null
  metrics: SensorMetric[]
  limits: DeviceLimits
  status: 'registered' | 'retired'
  lastSeenAt: string | null
  createdAt: string
}

export type NewDevice = Omit<Device, 'id' | 'status' | 'lastSeenAt' | 'createdAt'>

export interface Calibration {
  id: string
  deviceId: string
  metric: SensorMetric
  referenceValue: number
  deviceValue: number
  offset: number
  note: string | null
  recordedBy?: string
  createdAt: string
}

export type RuleAction = 'notify' | 'lights_off' | 'lights_dim' | 'pump_run' | 'fan_set'

export interface Rule {
  id: string
  facilityId: string
  roomId: string
  name: string
  enabled: boolean
  metric: SensorMetric
  op: 'above' | 'below'
  threshold: number
  action: RuleAction
  deviceId: string | null
  actionValue: number | null
  cooldownMinutes: number
  updatedAt: string
}

export type RuleInput = Omit<Rule, 'id' | 'updatedAt'>

export interface EngineeringData {
  devices: Device[]
  calibrations: Calibration[]
  rules: Rule[]
}

/** The device kind an action needs, or null for a notification. */
export const ACTION_DEVICE: Record<RuleAction, DeviceKind | null> = {
  notify: null, lights_off: 'light_driver', lights_dim: 'light_driver', pump_run: 'pump', fan_set: 'fan',
}

/**
 * The same safety check the database runs before saving a rule. Returns an
 * English message template and its values, or null when the rule is safe.
 */
export function ruleProblem(r: Pick<RuleInput, 'action' | 'deviceId' | 'actionValue' | 'cooldownMinutes' | 'enabled'>, device: Device | undefined): { msg: string; vars?: Record<string, string | number> } | null {
  const need = ACTION_DEVICE[r.action]
  if (!need) return null
  if (!device) return { msg: 'Choose a device for this action' }
  if (device.kind !== need) return { msg: 'This action needs a different kind of device' }
  if (device.status !== 'registered' && r.enabled) return { msg: 'That device is retired' }
  const v = r.actionValue
  const L = device.limits
  if (r.action === 'lights_dim') {
    if (v == null || v < 0) return { msg: 'Enter a light intensity' }
    if (L.max_ppfd != null && v > L.max_ppfd) return { msg: 'Exceeds the light driver’s limit of {n} µmol/m²/s', vars: { n: L.max_ppfd } }
  }
  if (r.action === 'pump_run') {
    if (!L.max_run_seconds) return { msg: 'Set the pump’s maximum run time before using it in a rule' }
    if (v == null || v <= 0 || v > L.max_run_seconds) return { msg: 'Exceeds the pump’s limit of {n} seconds', vars: { n: L.max_run_seconds } }
    if (L.min_interval_minutes != null && r.cooldownMinutes < L.min_interval_minutes) return { msg: 'Cooldown is shorter than the pump’s minimum interval of {n} minutes', vars: { n: L.min_interval_minutes } }
  }
  if (r.action === 'fan_set') {
    if (v == null || v < (L.min_pct ?? 0) || v > (L.max_pct ?? 100)) return { msg: 'Outside the fan’s allowed range of {a}–{b} %', vars: { a: L.min_pct ?? 0, b: L.max_pct ?? 100 } }
  }
  return null
}
