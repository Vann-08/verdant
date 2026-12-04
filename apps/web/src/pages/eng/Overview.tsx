import { ArrowUpRight, Radio } from 'lucide-react'
import { DEVICE_KINDS, type Device } from '../../domain/engineering'
import { useSession } from '../../app/SessionProvider'
import { useApp } from '../../store/AppStore'
import { useFacility } from '../../store/useFacility'
import { PageHeader, SectionTitle, SourceTag, StatusMark } from '../../components/ui/primitives'
import { SENSOR_STATUS_LABEL, type SensorStatus } from '../../lib/facility'
import { METRIC_META } from '../../services/sensors'
import { numLocale, useT } from '../../i18n'
import { calibrationsDue, EngGate, KIND_LABEL, NotConnected, placeName, useEngineering } from './shared'

const STATUS_MARK: Record<SensorStatus, 'ok' | 'warn' | 'crit' | 'idle'> = { normal: 'ok', warning: 'warn', critical: 'crit', offline: 'crit', standby: 'idle' }
const SOURCE_LABEL = { mock: 'Simulated feed', mqtt: 'MQTT', rest: 'REST API', 'node-red': 'Node-RED' } as const

function Stat({ label, value, sub, href }: { label: string; value: string; sub?: string; href?: string }) {
  const { t } = useT()
  return (
    <div className="min-w-0 rounded-md border border-line bg-paper px-4 py-4">
      <dt className="k">{label}</dt>
      <dd className="display num mt-1 text-[28px] leading-tight">{value}</dd>
      {sub && <dd className="mt-0.5 text-[12px] text-ink-3">{sub}</dd>}
      {href && <dd className="mt-2"><a href={href} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-botanical hover:underline">{t('Open')}<ArrowUpRight className="size-3.5" /></a></dd>}
    </div>
  )
}

/** Engineer: devices, data feed health and what needs attention. */
export function TechnicalOverview() {
  const eng = useEngineering()
  const { t } = useT()
  const { state, live } = useApp()
  const { sensors } = useFacility()
  const counts = sensors.reduce<Record<SensorStatus, number>>((m, s) => ({ ...m, [s.status]: (m[s.status] ?? 0) + 1 }), { normal: 0, warning: 0, critical: 0, offline: 0, standby: 0 })
  const attention = sensors.filter((s) => s.status !== 'normal' && s.status !== 'standby')
  const age = live.lastUpdate ? Math.max(0, Math.round((Date.now() - live.lastUpdate) / 1000)) : null

  return (
    <div className="space-y-8">
      <PageHeader title={t('Technical Overview')} lede={t('Registered devices, the health of the data feed, and what needs an engineer’s attention.')} />
      <EngGate state={eng}>{(data, structure) => {
        const active = data.devices.filter((d) => d.status === 'registered')
        const due = calibrationsDue(data)
        const enabled = data.rules.filter((r) => r.enabled).length
        return (
          <>
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t('Device Management')} value={active.length.toLocaleString(numLocale())} sub={t('registered, none connected yet')} href="#/engineer/devices" />
              <Stat label={t('Automation Rules')} value={`${enabled}/${data.rules.length}`} sub={t('enabled, waiting for the gateway')} href="#/engineer/automation" />
              <Stat label={t('Calibration')} value={due.length.toLocaleString(numLocale())} sub={t('readings due for calibration')} href="#/engineer/calibration" />
              <Stat label={t('Data feed')} value={t(SOURCE_LABEL[state.settings.dataSource])} sub={live.connection === 'offline' ? t('No readings arriving') : age != null ? t('Last update {n} s ago', { n: age }) : t('Waiting for first reading')} href="#/engineer/mqtt" />
            </dl>
            <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
              <section className="min-w-0 xl:col-span-7" aria-labelledby="probes-h">
                <SectionTitle id="probes-h" aside={<SourceTag kind="simulated" />}>{t('Demo probes')}</SectionTitle>
                <p className="mb-3 text-[13px] text-ink-2">{t('The {n} probes of the demo growing room come from the simulated feed, including one simulated fault. They are not the devices you register.', { n: sensors.length })}</p>
                <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1">
                  {(Object.keys(counts) as SensorStatus[]).map((s) => <li key={s}><StatusMark status={STATUS_MARK[s]} label={`${t(SENSOR_STATUS_LABEL[s])} ${counts[s]}`} /></li>)}
                </ul>
                {attention.length === 0 ? <p className="border-y border-line py-4 text-[13px] text-ink-3">{t('Every probe is reporting within range.')}</p> : (
                  <ul className="divide-y divide-line rounded-md border border-line bg-paper">
                    {attention.map((s) => (
                      <li key={`${s.def.id}:${s.def.metric}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                        <span className="min-w-0"><b className="num font-semibold">{s.def.id}</b> · {t(METRIC_META[s.def.metric].label)} <span className="text-ink-3">· {t(s.def.mount)}</span></span>
                        <StatusMark status={STATUS_MARK[s.status]} label={t(SENSOR_STATUS_LABEL[s.status])} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="min-w-0 xl:col-span-5" aria-labelledby="kinds-h">
                <SectionTitle id="kinds-h" aside={t('{n} retired', { n: data.devices.length - active.length })}>{t('Registered devices')}</SectionTitle>
                {active.length === 0 ? <p className="rounded-md border border-dashed border-line-2 px-6 py-8 text-center text-[13px] text-ink-3">{t('Nothing registered yet.')} <a className="font-medium text-botanical hover:underline" href="#/engineer/devices">{t('Register a device')}</a></p> : (
                  <table className="w-full text-left text-[13px]">
                    <tbody className="divide-y divide-line border-y border-line">
                      {DEVICE_KINDS.map((k) => ({ k, list: active.filter((d) => d.kind === k) })).filter((r) => r.list.length).map(({ k, list }) => (
                        <tr key={k}><th scope="row" className="py-2.5 font-medium">{t(KIND_LABEL[k])}</th><td className="num py-2.5 text-right">{list.length}</td><td className="py-2.5 pl-4 text-right"><StatusMark status="idle" label={t('Not connected')} /></td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {due.length > 0 && <p className="mt-3 text-[12.5px] text-ink-2">{t('{n} readings are due for calibration, starting with {d}.', { n: due.length, d: `${due[0].device.name} (${placeName(structure, due[0].device.roomId, due[0].device.zoneId, t)})` })}</p>}
              </section>
            </div>
          </>
        )
      }}</EngGate>
    </div>
  )
}

/** Engineer: where device messages will appear, and the topics each device will use. */
export function MqttMonitoring() {
  const eng = useEngineering()
  const { workspace } = useSession()
  const { state } = useApp()
  const { t } = useT()
  const source = state.settings.dataSource
  const topicId = (d: Device) => (d.hardwareId || d.id.slice(0, 8)).toLowerCase()
  const wsSlug = workspace!.id.slice(0, 8)
  return (
    <div className="space-y-8">
      <PageHeader title={t('MQTT Monitoring')} lede={t('Live topics and messages from connected devices, and the topic each registered device will publish to.')} />
      <NotConnected text="No broker is connected, so no messages arrive. Live MQTT traffic appears here once the device gateway arrives in Phase 6." />
      <section aria-labelledby="src-h">
        <SectionTitle id="src-h" aside={<a href="#/engineer/diagnostics" className="inline-flex items-center gap-1 text-[12.5px] font-medium text-botanical hover:underline">{t('Change in System Diagnostics')}<ArrowUpRight className="size-3.5" /></a>}>{t('Data source')}</SectionTitle>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-2 rounded-md border border-line bg-paper px-5 py-4 text-[13px] sm:grid-cols-3">
          <div><dt className="k">{t('Source')}</dt><dd className="mt-0.5 font-medium">{t(SOURCE_LABEL[source])}</dd></div>
          <div><dt className="k">{t('Endpoint')}</dt><dd className="num mt-0.5">{source === 'mock' ? '–' : state.settings.endpoint || t('Not set')}</dd></div>
          <div><dt className="k">{t('Broker')}</dt><dd className="mt-0.5"><StatusMark status="idle" label={t('Not connected')} /></dd></div>
        </dl>
      </section>
      <section aria-labelledby="msgs-h">
        <SectionTitle id="msgs-h">{t('Messages')}</SectionTitle>
        <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-line-2 px-6 py-12 text-center">
          <Radio className="size-6 text-ink-3" strokeWidth={1.5} />
          <p className="text-[14px] font-semibold">{t('No broker connected')}</p>
          <p className="max-w-md text-[13px] text-ink-3">{t('Readings on the other screens come from the simulated feed. Nothing is subscribed to a broker yet.')}</p>
        </div>
      </section>
      <section aria-labelledby="topics-h">
        <SectionTitle id="topics-h" aside={t('Planned')}>{t('Topics per device')}</SectionTitle>
        <EngGate state={eng}>{(data, structure) => {
          const active = data.devices.filter((d) => d.status === 'registered')
          if (active.length === 0) return <p className="border-y border-line py-4 text-[13px] text-ink-3">{t('Register devices to see the topics they will use.')}</p>
          return (
            <div className="overflow-x-auto rounded-md border border-line bg-paper">
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead className="border-b border-line text-[12px] text-ink-3"><tr>{['Device', 'Place', 'Publishes', 'Listens to'].map((h) => <th key={h} className="px-4 py-2.5 font-medium">{t(h)}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {active.map((d) => {
                    const base = `verdant/${wsSlug}/${topicId(d)}`
                    return (
                      <tr key={d.id} className="align-top">
                        <td className="px-4 py-2.5 font-medium">{d.name}<span className="block text-[12px] font-normal text-ink-3">{t(KIND_LABEL[d.kind])}</span></td>
                        <td className="px-4 py-2.5 text-ink-2">{placeName(structure, d.roomId, d.zoneId, t)}</td>
                        <td className="num px-4 py-2.5 text-[12px]">{d.kind === 'sensor_node' ? <>{base}/telemetry<br /></> : null}{base}/status</td>
                        <td className="num px-4 py-2.5 text-[12px]">{d.kind === 'sensor_node' || d.kind === 'gateway' ? '–' : `${base}/cmd`}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        }}</EngGate>
        <p className="mt-2 text-[12px] text-ink-3">{t('Devices without a hardware ID use the start of their record ID. Commands will only be sent within each device’s safety limits.')}</p>
      </section>
    </div>
  )
}
