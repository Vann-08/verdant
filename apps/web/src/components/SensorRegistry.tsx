import { useMemo, useState } from 'react'
import type { MetricKey, SeriesPoint } from '../domain/types'
import { useApp } from '../store/AppStore'
import { useHistory } from '../store/useHistory'
import { useFacility } from '../store/useFacility'
import { METRIC_META } from '../services/sensors'
import { Segmented, SourceTag, Tip } from './ui/primitives'
import { Sparkline } from './viz/small'
import { SensorStatusMark } from './SensorStatus'
import { SensorDrawer } from './SensorDrawer'
import { fmt, fmtRange, targetFor } from '../lib/metrics'
import { isActive, sensorKey, zoneAdjust, zoneById, type SensorState } from '../lib/facility'
import { useT } from '../i18n'

const GROUPS: { key: string; label: string; match: (s: SensorState) => boolean }[] = [
  { key: 'A', label: 'Rack A', match: (s) => !!s.def.zoneId?.startsWith('A') },
  { key: 'B', label: 'Rack B', match: (s) => !!s.def.zoneId?.startsWith('B') },
  { key: 'C', label: 'Rack C', match: (s) => !!s.def.zoneId?.startsWith('C') },
  { key: 'R', label: 'Nutrient reservoir', match: (s) => !s.def.zoneId },
]
const COLS = 'md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]'

/** Vapour pressure deficit (kPa) from air temperature and RH (Tetens). */
const vpd = (tc: number, rh: number) => 0.6108 * Math.exp((17.27 * tc) / (tc + 237.3)) * (1 - rh / 100)

/** Every installed sensor with its location, live value, 24 h trend, range and status. */
export function SensorRegistry() {
  const { state, preset, live, zones, sensorsSample } = useApp()
  const { sensors } = useFacility()
  const { t } = useT()
  const [filter, setFilter] = useState<'all' | 'attention'>('all')
  const [open, setOpen] = useState<string | null>(null)
  // One history request per measured quantity; each sensor applies its own position offset.
  const h: Record<string, SeriesPoint[] | null> = {
    airTemp: useHistory('airTemp', '24h').data, humidity: useHistory('humidity', '24h').data, co2: useHistory('co2', '24h').data,
    ppfd: useHistory('ppfd', '24h').data, substrateMoisture: useHistory('substrateMoisture', '24h').data, airflow: useHistory('airflow', '24h').data,
    waterTemp: useHistory('waterTemp', '24h').data, tankLevel: useHistory('tankLevel', '24h').data,
  }
  const counts = useMemo(() => {
    const c = { normal: 0, warning: 0, critical: 0, offline: 0, standby: 0 }
    sensors.forEach((s) => c[s.status]++)
    return c
  }, [sensors])
  const shown = filter === 'all' ? sensors : sensors.filter((s) => s.status === 'warning' || s.status === 'critical' || s.status === 'offline')
  const openSensor = sensors.find((s) => sensorKey(s.def) === open)
  const snap = live.snapshot
  const roomVpd = snap ? vpd(snap.airTemp.value, snap.humidity.value) : null

  const trend = (s: SensorState) => {
    const raw = h[s.def.metric]
    if (!raw) return []
    const zone = s.def.zoneId ? zoneById(zones, s.def.zoneId) : null
    let rows = zone ? raw.map((p) => ({ t: p.t, v: zoneAdjust(s.def.metric, p.v, zone, isActive(state.cycles, zone.id)) ?? 0 })) : raw
    if (s.def.offlineSinceMin != null) rows = rows.filter((p) => p.t <= Date.now() - s.def.offlineSinceMin! * 60000)
    return rows
  }

  return (
    <section aria-labelledby="reg-h">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="reg-h" className="display flex items-center gap-2.5 text-[22px] font-[440]">{t('Sensors')} <SourceTag kind="simulated" /></h2>
          <p className="text-[12.5px] text-ink-3">{t('{n} channels on {m} nodes. Select a row for its history and mounting details.', { n: sensors.length, m: new Set(sensors.map((s) => s.def.uid ?? s.def.id)).size })}</p>
          {sensorsSample && <p className="text-[12.5px] text-amber-ink">{t('This is a sample kit. Add the sensors you really have on the Sensors page.')}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <p className="flex gap-3 text-[12px] text-ink-2">
            <span><b className="num">{counts.normal}</b> {t('Normal').toLowerCase()}</span>
            <span className={counts.warning ? 'text-warn' : ''}><b className="num">{counts.warning}</b> {t('Warning').toLowerCase()}</span>
            <span className={counts.critical ? 'text-crit' : ''}><b className="num">{counts.critical}</b> {t('Critical').toLowerCase()}</span>
            <span><b className="num">{counts.offline}</b> {t('Offline').toLowerCase()}</span>
            <span><b className="num">{counts.standby}</b> {t('Standby').toLowerCase()}</span>
          </p>
          <Segmented ariaLabel={t('Filter sensors')} size="sm" value={filter} onChange={setFilter} options={[{ value: 'all', label: t('All') }, { value: 'attention', label: t('Needs attention') }]} />
        </div>
      </div>

      <div className="border-y border-line">
        <div className={`hidden gap-4 border-b border-line py-2 text-[11.5px] text-ink-3 md:grid ${COLS}`}>
          <span>{t('Sensor')}</span><span>{t('Location')}</span><span>{t('Reading')}</span><span>{t('Last 24 hours')}</span><span>{t('Recommended')}</span><span className="text-right">{t('Status')}</span>
        </div>
        {GROUPS.map((g) => {
          const rows = shown.filter(g.match)
          if (!rows.length) return null
          return (
            <div key={g.key}>
              <p className="bg-paper py-1.5 pl-1 text-[12px] font-semibold text-ink-2">{t(g.label)}</p>
              <ul className="divide-y divide-line border-t border-line">
                {rows.map((s) => {
                  const meta = METRIC_META[s.def.metric]
                  const band = targetFor(s.def.metric, state.targets, state.lighting, preset)
                  const zone = s.def.zoneId ? zoneById(zones, s.def.zoneId) : null
                  return (
                    <li key={sensorKey(s.def)}>
                      <button onClick={() => setOpen(sensorKey(s.def))}
                        className={`grid w-full grid-cols-2 items-center gap-x-4 gap-y-1.5 py-2.5 pl-1 text-left transition-colors hover:bg-paper ${COLS}`}>
                        <span className="min-w-0">
                          <span className="tech block text-[13px] text-ink">{s.def.id}</span>
                          <span className="block text-[11px] text-ink-3">{s.def.model}</span>
                        </span>
                        <span className="min-w-0 text-[12.5px] max-md:text-right">
                          <span className="block truncate font-medium text-ink">{t(meta.label)}</span>
                          <span className="block truncate text-[11.5px] text-ink-3">{zone ? t('Zone {z}, {mount}', { z: zone.id, mount: t(s.def.mount).toLowerCase() }) : t(s.def.mount)}</span>
                        </span>
                        <span className="num text-[15px] font-semibold text-ink">{s.value == null ? '—' : fmt(s.value, meta.decimals)} <span className="text-[11px] font-normal text-ink-3">{meta.unit}</span></span>
                        <span className="max-md:order-last max-md:col-span-2"><Sparkline data={trend(s)} band={s.def.metric === 'ppfd' ? undefined : band} height={26} color={s.status === 'offline' ? '#8b938e' : '#315C45'} /></span>
                        <span className="num text-[12px] text-ink-2 max-md:text-right">{s.def.metric === 'ppfd' && s.status === 'standby' ? t('Lights off or tray idle') : `${fmtRange(band, meta.decimals > 1 ? 1 : 0)} ${meta.unit}`}</span>
                        <span className="text-right max-md:text-left"><SensorStatusMark status={s.status} />
                          {s.status === 'offline' && s.lastSeen && <span className="block text-[11px] text-ink-3">{t('{n} min ago', { n: Math.max(1, Math.round((Date.now() - s.lastSeen) / 60000)) })}</span>}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
        {shown.length === 0 && <p className="py-6 text-[13px] text-ink-2">{t('All sensors are reporting inside their target ranges.')}</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-[12.5px] text-ink-2">
        <span className="flex items-center gap-1.5">{t('Vapour pressure deficit')}<Tip text="VPD combines temperature and humidity into the drying power of the air. Leafy greens grow best around 0.8–1.1 kPa; lower values slow transpiration and calcium uptake (tipburn)." /></span>
        <span className="num font-semibold text-ink">{roomVpd == null ? '—' : `${fmt(roomVpd, 2)} kPa`}</span>
        <span className="text-ink-3">{t('Room average, target 0.8–1.1 kPa')}</span>
        <SourceTag kind="calculated" />
      </div>

      {openSensor && <SensorDrawer sensor={openSensor} all={sensors} onClose={() => setOpen(null)} onOpen={setOpen} />}
    </section>
  )
}

export type { MetricKey }
