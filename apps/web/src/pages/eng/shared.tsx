import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Unplug } from 'lucide-react'
import type { Device, DeviceKind, EngineeringData, SensorMetric } from '../../domain/engineering'
import type { Structure } from '../../domain/org'
import { useSession } from '../../app/SessionProvider'
import { METRIC_META } from '../../services/sensors'
import { useT } from '../../i18n'
import { useStructure } from '../ops/shared'

/** Loads the workspace's devices, calibrations and rules together with its layout. */
export function useEngineering() {
  const { identity, workspace } = useSession()
  const { structure, error: sErr } = useStructure()
  const [data, setData] = useState<EngineeringData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    if (!identity || !workspace) return
    let live = true
    identity.eng.load(workspace.id)
      .then((d) => { if (live) { setData(d); setError(null) } })
      .catch((e: Error) => { if (live) setError(e.message) })
    return () => { live = false }
  }, [identity, workspace, tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { data, structure, error: error ?? sErr, reload, repo: identity!.eng, ws: workspace!.id }
}

/** Skeleton or error until both the layout and the engineering records are loaded. */
export function EngGate({ state, children }: { state: ReturnType<typeof useEngineering>; children: (d: EngineeringData, s: Structure) => ReactNode }) {
  const { t } = useT()
  if (state.error) return (
    <div role="alert" className="rounded-md border border-dashed border-crit/30 bg-[#fbf3f0] p-8 text-center">
      <p className="text-[14px] font-semibold text-crit">{t('Couldn’t load the engineering records')}</p>
      <p className="mx-auto mt-1 max-w-md text-[13px] text-ink-2">{t(state.error)}</p>
      <button className="btn btn-ghost mt-4" onClick={state.reload}>{t('Try again')}</button>
    </div>
  )
  if (!state.data || !state.structure) return <div className="space-y-4" aria-busy="true" aria-label={t('Loading')}><div className="skeleton h-24" /><div className="skeleton h-64" /></div>
  return <>{children(state.data, state.structure)}</>
}

/** Plain statement that nothing on these pages reaches real hardware yet. */
export function NotConnected({ text }: { text: string }) {
  const { t } = useT()
  return (
    <p className="flex items-start gap-3 rounded-md border border-amber-ink/25 bg-[#fbf6e9] px-4 py-3 text-[13px] leading-relaxed text-ink-2">
      <Unplug className="mt-0.5 size-4 shrink-0 text-amber-ink" />
      <span>{t(text)}</span>
    </p>
  )
}

export const KIND_LABEL: Record<DeviceKind, string> = {
  sensor_node: 'Sensor node', light_driver: 'Light driver', pump: 'Pump', fan: 'Fan', gateway: 'Gateway',
}

export const metricLabel = (m: SensorMetric) => METRIC_META[m].label
export const metricUnit = (m: SensorMetric) => METRIC_META[m].unit

/** "Facility · Room · Zone" for a device or rule. */
export function placeName(s: Structure, roomId: string, zoneId: string | null | undefined, t: (s: string) => string) {
  const room = s.rooms.find((r) => r.id === roomId)
  const fac = room && s.facilities.find((f) => f.id === room.facilityId)
  const zone = zoneId ? s.zones.find((z) => z.id === zoneId) : null
  return [fac && t(fac.name), room && t(room.name), zone && t(zone.name)].filter(Boolean).join(' · ')
}

/** Calibrations older than this are due again. */
export const CALIBRATION_DAYS = 90

/** Metrics of registered sensor nodes with no calibration in the last 90 days. */
export function calibrationsDue(d: EngineeringData): { device: Device; metric: SensorMetric; last: string | null }[] {
  const cutoff = new Date(Date.now() - CALIBRATION_DAYS * 86_400_000).toISOString()
  const out: { device: Device; metric: SensorMetric; last: string | null }[] = []
  for (const dev of d.devices) {
    if (dev.kind !== 'sensor_node' || dev.status !== 'registered') continue
    for (const m of dev.metrics) {
      const last = d.calibrations.filter((c) => c.deviceId === dev.id && c.metric === m).map((c) => c.createdAt).sort().pop() ?? null
      if (!last || last < cutoff) out.push({ device: dev, metric: m, last })
    }
  }
  return out
}

/** Rooms the person may configure in, as select options. */
export function roomOptions(s: Structure, may: (facilityId: string, roomId: string) => boolean, t: (s: string) => string) {
  return s.rooms.filter((r) => may(r.facilityId, r.id)).map((r) => ({ id: r.id, facilityId: r.facilityId, label: placeName(s, r.id, null, t) }))
}
