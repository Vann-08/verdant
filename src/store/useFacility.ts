import { useMemo } from 'react'
import type { MetricKey, PageKey } from '../domain/types'
import { useApp, useDerived } from './AppStore'
import { METRIC_META } from '../services/sensors'
import { isLitNow, targetFor, fmt, fmtRange } from '../lib/metrics'
import { SENSORS, readSensor, sensorKey, type SensorState } from '../lib/facility'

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
  const { state, preset, live } = useApp()
  const { dli } = useDerived()
  const lit = isLitNow(state.lighting)

  const sensors = useMemo<SensorState[]>(() => SENSORS.map((def) =>
    readSensor(def, live.snapshot, live.connection, state.cycle, state.lighting, lit, targetFor(def.metric, state.targets, state.lighting, preset)),
  ), [live.snapshot, live.connection, state.cycle, state.lighting, state.targets, preset, lit])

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
    return out.sort((a, b) => RANK[a.severity] - RANK[b.severity])
  }, [sensors, live.connection, live.snapshot, state.targets, state.lighting, preset, dli])

  return { sensors, alerts, lit }
}

export const metricsWithSensors: MetricKey[] = [...new Set(SENSORS.map((s) => s.metric))]
