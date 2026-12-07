import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import type { TimeRange } from '../domain/types'
import { useApp } from '../store/AppStore'
import { useHistory } from '../store/useHistory'
import { METRIC_META } from '../services/sensors'
import { Drawer, Segmented, SourceTag } from './ui/primitives'
import { HistoryChart, CHART } from './viz/HistoryChart'
import { SensorStatusMark } from './SensorStatus'
import { fmt, fmtRange, targetFor } from '../lib/metrics'
import { isActive, zoneAdjust, zoneById, tierHeightM, sensorKey, type SensorState } from '../lib/facility'
import { rackOfZone } from '../lib/layout'
import { locale, useT } from '../i18n'

/** Detail panel for one installed sensor: identity, mounting, live value, range and history. */
export function SensorDrawer({ sensor, all, onClose, onOpen }: { sensor: SensorState; all: SensorState[]; onClose: () => void; onOpen: (key: string) => void }) {
  const { state, preset, zones } = useApp()
  const { t } = useT()
  const [range, setRange] = useState<TimeRange>('24h')
  const d = sensor.def
  const meta = METRIC_META[d.metric]
  const zone = d.zoneId ? zoneById(zones, d.zoneId) : undefined
  const hist = useHistory(d.metric, range)
  const band = targetFor(d.metric, state.targets, state.lighting, preset)
  const data = useMemo(() => {
    if (!hist.data) return null
    let rows = zone ? hist.data.map((p) => ({ t: p.t, v: zoneAdjust(d.metric, p.v, zone, isActive(state.cycles, zone.id)) ?? 0 })) : hist.data
    if (d.offlineSinceMin != null) rows = rows.filter((p) => p.t <= Date.now() - d.offlineSinceMin! * 60000)
    return rows
  }, [hist.data, zone, d, state.cycles])
  const neighbours = all.filter((s) => s.def.zoneId && zone && rackOfZone(s.def.zoneId) === zone.rack && sensorKey(s.def) !== sensorKey(d))

  const rows: [string, React.ReactNode][] = [
    ['Measures', t(meta.label)],
    ['Location', zone ? t('Rack {r}, tier {l}, zone {z}', { r: zone.rack, l: zone.level, z: zone.id }) : t('Nutrient reservoir')],
    ['Mounting', t(d.mount)],
    ...(zone ? [['Deck height', `${fmt(tierHeightM(zone.level), 2)} m`] as [string, React.ReactNode]] : []),
    ['Hardware', d.model],
    ['Data source', <SourceTag key="source" kind="simulated" />],
    ['Last reading', sensor.lastSeen ? new Date(sensor.lastSeen).toLocaleTimeString(locale()) : '—'],
  ]

  return (
    <Drawer onClose={onClose} labelledBy="sensor-title">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-line px-6">
        <div className="flex items-baseline gap-3">
          <h2 id="sensor-title" className="tech text-[18px] text-ink">{d.id}</h2>
          <span className="text-[13px] text-ink-3">{t(meta.label)}</span>
        </div>
        <button onClick={onClose} className="grid size-9 place-items-center rounded-full hover:bg-[#ebeae0]" aria-label={t('Close')}><X className="size-5" /></button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="grid border-b border-line md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="border-line p-6 md:border-r">
            <p className="k">{t('Current reading')}</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="display num text-[44px] leading-none">{sensor.value == null ? '—' : fmt(sensor.value, meta.decimals)}</span>
              <span className="text-[13px] text-ink-3">{meta.unit}</span>
            </p>
            <div className="mt-3"><SensorStatusMark status={sensor.status} /></div>
            <p className="mt-4 text-[12.5px] text-ink-2">{t('Recommended {r} {u}', { r: fmtRange(band, meta.decimals > 1 ? 1 : 0), u: meta.unit })}</p>
            {d.offlineSinceMin != null && <p className="mt-3 border-l-2 border-warn pl-3 text-[12.5px] text-ink-2">{t('No reading for {n} min. Check the probe cable and the node power supply.', { n: d.offlineSinceMin })}</p>}
          </div>
          <dl className="divide-y divide-line px-6 py-3 text-[12.5px]">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-4 py-2"><dt className="text-ink-3">{t(k)}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
        </div>
        <section className="p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-[14px] font-semibold">{t('History')}</h3>
            <Segmented ariaLabel={t('Time range')} size="sm" value={range} onChange={setRange} options={[{ value: '24h', label: t('24 hours') }, { value: '7d', label: t('7 days') }, { value: '30d', label: t('30 days') }]} />
          </div>
          <HistoryChart data={data} loading={hist.loading} error={hist.error} retry={hist.retry} range={range} unit={meta.unit} name={d.id}
            decimals={meta.decimals} band={d.metric === 'airTemp' || d.metric === 'ppfd' ? undefined : band} step={d.metric === 'ppfd'} zeroBased={d.metric === 'ppfd'} color={CHART.c1} height={260}
            bandAt={d.metric === 'airTemp' ? (ts) => targetFor('airTemp', state.targets, state.lighting, preset, new Date(ts)) : undefined} />
        </section>
        {neighbours.length > 0 && (
          <section className="border-t border-line px-6 py-5">
            <h3 className="mb-2 text-[14px] font-semibold">{t('Other sensors on rack {r}', { r: zone!.rack })}</h3>
            <ul className="divide-y divide-line text-[12.5px]">
              {neighbours.map((s) => (
                <li key={sensorKey(s.def)}>
                  <button className="grid w-full grid-cols-[80px_minmax(0,1fr)_auto_auto] items-center gap-3 py-2 text-left hover:bg-ivory" onClick={() => onOpen(sensorKey(s.def))}>
                    <span className="tech">{s.def.id}</span>
                    <span className="truncate text-ink-2">{t(METRIC_META[s.def.metric].label)}</span>
                    <span className="num">{s.value == null ? '—' : `${fmt(s.value, METRIC_META[s.def.metric].decimals)} ${METRIC_META[s.def.metric].unit}`}</span>
                    <SensorStatusMark status={s.status} compact />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Drawer>
  )
}
