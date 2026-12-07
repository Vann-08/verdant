import { useMemo } from 'react'
import type { EnvironmentTargets, MetricKey, PageKey, PlantPreset } from '../domain/types'
import { useApp, useDerived } from './AppStore'
import { METRIC_META } from '../services/sensors'
import { isLitNow, targetFor, fmt, fmtRange } from '../lib/metrics'
import { readSensor, sensorKey, type SensorDef, type SensorState } from '../lib/facility'

export type Severity = 'critical' | 'warning' | 'info'

export interface ActiveAlert {
  id: string
  severity: Severity
  /** English templates, translated at render time. */
  title: string
  detail: string
  vars: Record<string, string | number>
  zoneId?: string
  sensor?: string
  page: PageKey
}

const RANK: Record<Severity, number> = { critical: 0, warning: 1, info: 2 }

/** Live state of every installed sensor plus the alerts they raise. */
export function useFacility() {
  const { state, preset, live, zones, sensors: defs, presetOf } = useApp()
  const { dli } = useDerived()
  const lit = isLitNow(state.lighting)

  const sensors = useMemo<SensorState[]>(() => defs.map((def) =>
    readSensor(def, live.snapshot, live.connection, zones, state.cycles, state.lighting, lit, targetFor(def.metric, state.targets, state.lighting, preset)),
  ), [defs, live.snapshot, live.connection, zones, state.cycles, state.lighting, state.targets, preset, lit])

  const alerts = useMemo<ActiveAlert[]>(() => {
    const out: ActiveAlert[] = []
    if (live.connection === 'offline') {
      out.push({ id: 'gateway', severity: 'critical', title: 'Sensor gateway offline', detail: 'No readings are arriving. Values on screen are the last ones received and are marked Stale.', vars: {}, page: 'settings' })
    }
    for (const s of sensors) {
      const m = METRIC_META[s.def.metric]
      const band = targetFor(s.def.metric, state.targets, state.lighting, preset)
      if (s.status === 'offline' && live.connection !== 'offline') {
        out.push({
          id: sensorKey(s.def), severity: 'warning', title: 'Sensor {id} not reporting',
          detail: '{m} probe in zone {z}, last reading {n} min ago. Check its cable and power.',
          vars: { id: s.def.id, m: m.label, z: s.def.zoneId ?? '—', n: s.lastSeen ? Math.round((Date.now() - s.lastSeen) / 60000) : 0 },
          zoneId: s.def.zoneId, sensor: sensorKey(s.def), page: 'environment',
        })
      }
      if ((s.status === 'warning' || s.status === 'critical') && s.value != null) {
        out.push({
          id: sensorKey(s.def), severity: s.status, title: s.value > band.max ? '{m} above target at {id}' : '{m} below target at {id}',
          detail: 'Reads {v} {u} against {r} {u}.',
          vars: { m: m.label, id: s.def.id, v: fmt(s.value, m.decimals), u: m.unit, r: fmtRange(band, m.decimals > 1 ? 1 : 0) },
          zoneId: s.def.zoneId, sensor: sensorKey(s.def), page: 'environment',
        })
      }
    }
    const tank = live.snapshot?.tankLevel.value
    if (tank != null && tank < 30) out.push({ id: 'tank', severity: 'warning', title: 'Reservoir below 30 %', detail: 'Top up the nutrient solution before the next pulses.', vars: {}, page: 'irrigation' })
    if (!state.lighting.on) out.push({ id: 'lights', severity: 'info', title: 'Grow lights switched off', detail: 'Plants receive no light until the fixtures are switched back on.', vars: {}, page: 'lighting' })
    else if (dli < preset.dli.min || dli > preset.dli.max) out.push({ id: 'dli', severity: 'warning', title: 'Planned DLI outside the {name} range', detail: '{v} mol/m²/day planned, {a}–{b} recommended.', vars: { name: preset.commonName, v: fmt(dli, 1), a: preset.dli.min, b: preset.dli.max }, page: 'lighting' })
    for (const c of state.cycles) {
      if (c.id === state.leadId) continue
      const p = presetOf(c)
      const clash = climateClash(p, state.targets)
      if (clash) out.push({ id: 'clash:' + c.id, severity: 'warning', title: '{name} prefers a different climate', detail: clash, vars: { name: p.commonName, lead: preset.commonName, ...climateVars(p) }, zoneId: c.zoneIds[0], page: 'environment' })
    }
    return out.sort((a, b) => RANK[a.severity] - RANK[b.severity])
  }, [sensors, live.connection, live.snapshot, state.targets, state.lighting, state.cycles, state.leadId, presetOf, preset, dli])

  return { sensors, alerts, lit }
}

export const metricsWithSensors = (defs: SensorDef[]): MetricKey[] => [...new Set(defs.map((s) => s.metric))]

const overlaps = (a: { min: number; max: number }, b: { min: number; max: number }) => a.min <= b.max && b.min <= a.max

/**
 * The room holds one climate. When a crop that does not lead the room wants
 * a day temperature or humidity that does not overlap the targets in force,
 * returns an English explanation; otherwise null.
 */
export function climateClash(p: PlantPreset, targets: EnvironmentTargets): string | null {
  const temp = !overlaps(p.temperature.day, targets.tempDay)
  const hum = !overlaps(p.humidity, targets.humidity)
  if (temp && hum) return 'Wants {t} °C and {h} % humidity, outside the room targets that follow {lead}.'
  if (temp) return 'Wants {t} °C by day, outside the room targets that follow {lead}.'
  if (hum) return 'Wants {h} % humidity, outside the room targets that follow {lead}.'
  return null
}
export const climateVars = (p: PlantPreset) => ({ t: `${p.temperature.day.min}–${p.temperature.day.max}`, h: `${p.humidity.min}–${p.humidity.max}` })
