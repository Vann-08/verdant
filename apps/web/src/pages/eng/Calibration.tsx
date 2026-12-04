import { useState, type FormEvent } from 'react'
import { FlaskConical } from 'lucide-react'
import type { Calibration as Cal, Device, SensorMetric } from '../../domain/engineering'
import type { Structure } from '../../domain/org'
import { useSession } from '../../app/SessionProvider'
import { useApp } from '../../store/AppStore'
import { PageHeader, SectionTitle, SourceTag, StatusMark } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { fmtDate } from '../../lib/horticulture'
import { METRIC_META } from '../../services/sensors'
import { numLocale, useT } from '../../i18n'
import { Field } from '../grower/shared'
import { calibrationsDue, CALIBRATION_DAYS, EngGate, metricLabel, metricUnit, NotConnected, placeName, useEngineering } from './shared'

/** Engineer: compare a sensor with a reference instrument and record the offset. */
export default function Calibration() {
  const eng = useEngineering()
  const { t } = useT()
  return (
    <div className="space-y-6">
      <PageHeader title={t('Calibration')} lede={t('Hold a reference instrument next to a sensor, note both readings and save the offset. Every calibration is kept in the audit log.')} />
      <NotConnected text="Offsets are recorded but not applied to readings yet, because no sensor is connected. They will correct incoming readings once the device gateway arrives in Phase 6." />
      <EngGate state={eng}>{(data, structure) => <Body devices={data.devices} calibrations={data.calibrations} structure={structure} eng={eng} />}</EngGate>
    </div>
  )
}

function Body({ devices, calibrations, structure, eng }: { devices: Device[]; calibrations: Cal[]; structure: Structure; eng: ReturnType<typeof useEngineering> }) {
  const { can } = useSession()
  const { t } = useT()
  const toast = useToast()
  const nodes = devices.filter((d) => d.kind === 'sensor_node' && d.status === 'registered' && d.metrics.length > 0)
  const mine = nodes.filter((d) => can('sensor.calibrate', { facilityId: d.facilityId, roomId: d.roomId }))
  const due = calibrationsDue({ devices, calibrations, rules: [] })
  const history = [...calibrations].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const n = (v: number, m: SensorMetric) => v.toLocaleString(numLocale(), { maximumFractionDigits: Math.max(METRIC_META[m].decimals, 2) })

  const save = async (device: Device, c: Pick<Cal, 'metric' | 'referenceValue' | 'deviceValue' | 'note'>) => {
    try { await eng.repo.addCalibration(eng.ws, device, c); toast({ tone: 'success', title: t('Calibration saved') }); eng.reload(); return true }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); return false }
  }

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      <div className="min-w-0 space-y-6 xl:col-span-5">
        {mine.length > 0 ? <CalForm devices={mine} structure={structure} onSave={save} />
          : <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t(nodes.length ? 'Your role cannot calibrate the sensors you can see.' : 'Register a sensor node under Device Management to calibrate it.')}</p>}
        <section aria-labelledby="due-h">
          <SectionTitle id="due-h" aside={t('Every {n} days', { n: CALIBRATION_DAYS })}>{t('Due for calibration')}</SectionTitle>
          {due.length === 0 ? <p className="border-y border-line py-4 text-[13px] text-ink-3">{t(nodes.length ? 'Every sensor is within its calibration period.' : 'No sensor nodes registered.')}</p> : (
            <ul className="divide-y divide-line rounded-md border border-line bg-paper">
              {due.map((d) => (
                <li key={`${d.device.id}:${d.metric}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-[13px]">
                  <span className="min-w-0"><b className="font-semibold">{d.device.name}</b> · {t(metricLabel(d.metric))}</span>
                  <StatusMark status="warn" label={d.last ? t('Last {d}', { d: fmtDate(d.last.slice(0, 10), { day: 'numeric', month: 'short' }) }) : t('Never calibrated')} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <section className="min-w-0 xl:col-span-7" aria-labelledby="hist-h">
        <SectionTitle id="hist-h" aside={t('{n} records', { n: history.length })}>{t('History')}</SectionTitle>
        <div className="overflow-x-auto rounded-md border border-line bg-paper">
          <table className="w-full min-w-[600px] text-left text-[13px]">
            <thead className="border-b border-line text-[12px] text-ink-3">
              <tr>{['Date', 'Sensor', 'Reading', 'Reference', 'Sensor said', 'Offset'].map((h) => <th key={h} className={`px-4 py-2.5 font-medium ${['Reference', 'Sensor said', 'Offset'].includes(h) ? 'text-right' : ''}`}>{t(h)}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {history.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-ink-3">{t('No calibrations recorded yet.')}</td></tr>}
              {history.map((c) => {
                const d = devices.find((x) => x.id === c.deviceId)
                return (
                  <tr key={c.id}>
                    <td className="num px-4 py-2.5">{fmtDate(c.createdAt.slice(0, 10))}</td>
                    <td className="px-4 py-2.5">{d?.name ?? '–'}{c.note && <span className="block text-[12px] text-ink-3">{c.note}</span>}</td>
                    <td className="px-4 py-2.5">{t(metricLabel(c.metric))}</td>
                    <td className="num px-4 py-2.5 text-right">{n(c.referenceValue, c.metric)}</td>
                    <td className="num px-4 py-2.5 text-right">{n(c.deviceValue, c.metric)}</td>
                    <td className="num px-4 py-2.5 text-right font-semibold">{c.offset > 0 ? '+' : ''}{n(c.offset, c.metric)} {metricUnit(c.metric)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function CalForm({ devices, structure, onSave }: { devices: Device[]; structure: Structure; onSave: (d: Device, c: Pick<Cal, 'metric' | 'referenceValue' | 'deviceValue' | 'note'>) => Promise<boolean> }) {
  const { t } = useT()
  const { live } = useApp()
  const [deviceId, setDeviceId] = useState(devices[0].id)
  const device = devices.find((d) => d.id === deviceId) ?? devices[0]
  const [metric, setMetric] = useState<SensorMetric>(device.metrics[0])
  const m = device.metrics.includes(metric) ? metric : device.metrics[0]
  const simulated = live.snapshot?.[m]?.value
  const [reference, setReference] = useState('')
  const [reading, setReading] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const unit = metricUnit(m)
  const ref = Number(reference); const dev = Number(reading)
  const valid = reference !== '' && reading !== '' && Number.isFinite(ref) && Number.isFinite(dev)
  const offset = valid ? Math.round((ref - dev) * 1000) / 1000 : null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    const ok = await onSave(device, { metric: m, referenceValue: ref, deviceValue: dev, note: note.trim() || null })
    setBusy(false)
    if (ok) { setReference(''); setReading(''); setNote('') }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-md border border-line bg-paper p-5" aria-labelledby="cal-h">
      <h2 id="cal-h" className="display flex items-center gap-2 text-[19px]"><FlaskConical className="size-4 text-botanical" />{t('Record a calibration')}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('Sensor node')}>
          <select className="field" value={device.id} onChange={(e) => setDeviceId(e.target.value)}>
            {devices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
        <Field label={t('Reading')}>
          <select className="field" value={m} onChange={(e) => setMetric(e.target.value as SensorMetric)}>
            {device.metrics.map((x) => <option key={x} value={x}>{t(metricLabel(x))}</option>)}
          </select>
        </Field>
      </div>
      <p className="text-[12px] text-ink-3">{placeName(structure, device.roomId, device.zoneId, t)}{device.position ? ` · ${device.position}` : ''}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t('Reference instrument')} (${unit})`}><input type="number" step="any" className="field num" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        <Field label={`${t('Sensor reading')} (${unit})`}><input type="number" step="any" className="field num" value={reading} onChange={(e) => setReading(e.target.value)} /></Field>
      </div>
      {simulated != null && (
        <p className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
          <SourceTag kind="simulated" />
          {t('The simulated feed reads {v} {u} right now. This sensor is not connected, so type what its display or serial log shows.', { v: simulated.toLocaleString(numLocale(), { maximumFractionDigits: METRIC_META[m].decimals }), u: unit })}
          <button type="button" className="font-medium text-botanical hover:underline" onClick={() => setReading(String(Math.round(simulated * 100) / 100))}>{t('Use simulated value')}</button>
        </p>
      )}
      <Field label={t('Note')}><input className="field" value={note} maxLength={200} placeholder={t('e.g. Reference: Testo 605i, serial 42')} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="flex items-baseline justify-between border-t border-line pt-3">
        <span className="k">{t('Offset to apply')}</span>
        <span className="display num text-[22px]">{offset == null ? '–' : `${offset > 0 ? '+' : ''}${offset.toLocaleString(numLocale())} ${unit}`}</span>
      </div>
      <button className="btn btn-primary w-full" disabled={busy || !valid}>{t('Save calibration')}</button>
    </form>
  )
}
