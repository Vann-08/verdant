import { useState, type FormEvent } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { DEVICE_KINDS, LIMITS, SENSOR_METRICS, type Device, type DeviceKind, type DeviceLimits, type SensorMetric } from '../../domain/engineering'
import type { Structure } from '../../domain/org'
import { useSession } from '../../app/SessionProvider'
import { Confirm, PageHeader, SectionTitle, StatusMark } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { fmtDate } from '../../lib/horticulture'
import { numLocale, useT } from '../../i18n'
import { Field } from '../grower/shared'
import { EngGate, KIND_LABEL, metricLabel, NotConnected, placeName, roomOptions, useEngineering } from './shared'

/** Engineer: register devices, place them, set their safety limits, retire them. */
export default function Devices() {
  const eng = useEngineering()
  const { t } = useT()
  return (
    <div className="space-y-6">
      <PageHeader title={t('Device Management')} lede={t('Register sensor nodes, light drivers, pumps and fans, place them in a room and zone, and set the safety limits every automation must respect.')} />
      <NotConnected text="Devices here are registered, not connected. VERDANT does not read from or switch any hardware yet; the device gateway arrives in Phase 6. Live readings elsewhere stay simulated." />
      <EngGate state={eng}>{(data, structure) => <DevicesBody devices={data.devices} structure={structure} eng={eng} />}</EngGate>
    </div>
  )
}

function DevicesBody({ devices, structure, eng }: { devices: Device[]; structure: Structure; eng: ReturnType<typeof useEngineering> }) {
  const { can } = useSession()
  const { t } = useT()
  const toast = useToast()
  const [editing, setEditing] = useState<string | null>(null)
  const [retiring, setRetiring] = useState<Device | null>(null)
  const [showRetired, setShowRetired] = useState(false)
  const may = (facilityId: string, roomId: string) => can('device.configure', { facilityId, roomId })
  const rooms = roomOptions(structure, may, t)
  const list = devices.filter((d) => showRetired || d.status === 'registered')
  const retired = devices.filter((d) => d.status === 'retired').length

  const run = async (f: () => Promise<unknown>, ok: string) => {
    try { await f(); toast({ tone: 'success', title: t(ok) }); eng.reload(); return true }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); return false }
  }

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      {rooms.length > 0 && <div className="min-w-0 xl:col-span-4"><RegisterForm structure={structure} rooms={rooms} onSave={(d) => run(() => eng.repo.addDevice(eng.ws, d), 'Device registered')} /></div>}
      <section className={`min-w-0 ${rooms.length ? 'xl:col-span-8' : 'xl:col-span-12'}`} aria-labelledby="devices-h">
        <SectionTitle id="devices-h" aside={retired > 0 && <label className="flex items-center gap-2 text-[12.5px] text-ink-2"><input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} />{t('Show {n} retired', { n: retired })}</label>}>{t('Registered devices')}</SectionTitle>
        {list.length === 0 ? (
          <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t(rooms.length ? 'No devices yet. Register the first one with the form.' : 'No devices registered in the rooms you can see.')}</p>
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line bg-paper">
            {list.map((d) => (
              <li key={d.id} className="px-4 py-3.5">
                <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold">{d.name} <span className="ml-1 text-[12px] font-normal text-ink-3">{t(KIND_LABEL[d.kind])}{d.model ? ` · ${d.model}` : ''}</span></p>
                    <p className="mt-0.5 text-[12.5px] text-ink-3">{placeName(structure, d.roomId, d.zoneId, t)}{d.position ? ` · ${d.position}` : ''}{d.hardwareId ? <> · <span className="num">{d.hardwareId}</span></> : null}</p>
                    {d.metrics.length > 0 && <p className="mt-1 text-[12.5px] text-ink-2">{d.metrics.map((m) => t(metricLabel(m))).join(', ')}</p>}
                    <LimitsSummary device={d} />
                  </div>
                  <div className="flex items-center gap-3">
                    {d.status === 'retired' ? <StatusMark status="idle" label={t('Retired')} /> : <StatusMark status="idle" label={t('Not connected')} />}
                    {d.status === 'registered' && may(d.facilityId, d.roomId) && (
                      <>
                        <button className="rounded p-1 text-ink-3 hover:text-ink" aria-label={t('Edit {name}', { name: d.name })} onClick={() => setEditing(editing === d.id ? null : d.id)}><Pencil className="size-4" /></button>
                        <button className="text-[12.5px] font-medium text-ink-3 hover:text-crit" onClick={() => setRetiring(d)}>{t('Retire')}</button>
                      </>
                    )}
                  </div>
                </div>
                {editing === d.id && <EditDevice device={d} onCancel={() => setEditing(null)} onSave={async (patch) => { if (await run(() => eng.repo.updateDevice(d, patch), 'Device updated')) setEditing(null) }} />}
                <p className="mt-1 text-[11.5px] text-ink-3">{t('Registered {d}', { d: fmtDate(d.createdAt.slice(0, 10)) })}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
      {retiring && (
        <Confirm title={t('Retire {name}?', { name: retiring.name })} tone="danger" confirmLabel={t('Retire')} onCancel={() => setRetiring(null)}
          body={t('It stays on record with its calibrations, but cannot be used again. Automation rules that use it are switched off.')}
          onConfirm={async () => { await run(() => eng.repo.updateDevice(retiring, { status: 'retired' }), 'Device retired'); setRetiring(null) }} />
      )}
    </div>
  )
}

function LimitsSummary({ device }: { device: Device }) {
  const { t } = useT()
  const defs = LIMITS[device.kind]
  if (!defs.length) return null
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px]">
      {defs.map((l) => (
        <div key={l.key} className="flex gap-1"><dt className="text-ink-3">{t(l.label)}</dt><dd className="num font-medium">{device.limits[l.key] != null ? `${device.limits[l.key]!.toLocaleString(numLocale())} ${l.unit}` : t('Not set')}</dd></div>
      ))}
    </dl>
  )
}

function LimitFields({ kind, value, onChange }: { kind: DeviceKind; value: DeviceLimits; onChange: (v: DeviceLimits) => void }) {
  const { t } = useT()
  const defs = LIMITS[kind]
  if (!defs.length) return null
  return (
    <fieldset className="grid grid-cols-2 gap-3">
      <legend className="col-span-2 mb-1 text-[12.5px] font-semibold text-ink">{t('Safety limits')}</legend>
      {defs.map((l) => (
        <Field key={l.key} label={`${t(l.label)} (${l.unit})`}>
          <input type="number" className="field num" min={l.min} max={l.max} step="any" value={value[l.key] ?? ''}
            onChange={(e) => onChange({ ...value, [l.key]: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </Field>
      ))}
    </fieldset>
  )
}

/** Same range checks as the database, so the form explains a refusal before saving. */
function limitsProblem(kind: DeviceKind, v: DeviceLimits): string | null {
  for (const l of LIMITS[kind]) {
    const x = v[l.key]
    if (x != null && (Number.isNaN(x) || x < l.min || x > l.max)) return 'A safety limit is outside its allowed range'
  }
  if (kind === 'fan' && v.min_pct != null && v.max_pct != null && v.min_pct > v.max_pct) return 'Minimum speed is above maximum speed'
  return null
}

function RegisterForm({ structure, rooms, onSave }: { structure: Structure; rooms: { id: string; facilityId: string; label: string }[]; onSave: (d: Parameters<ReturnType<typeof useEngineering>['repo']['addDevice']>[1]) => Promise<boolean> }) {
  const { t } = useT()
  const [kind, setKind] = useState<DeviceKind>('sensor_node')
  const [name, setName] = useState('')
  const [model, setModel] = useState('')
  const [hardwareId, setHardwareId] = useState('')
  const [roomId, setRoomId] = useState(rooms[0].id)
  const [zoneId, setZoneId] = useState('')
  const [position, setPosition] = useState('')
  const [metrics, setMetrics] = useState<SensorMetric[]>(['airTemp', 'humidity'])
  const [limits, setLimits] = useState<DeviceLimits>({})
  const [busy, setBusy] = useState(false)
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0]
  const zones = structure.zones.filter((z) => z.roomId === room.id)
  const problem = !name.trim() ? 'Give the device a name'
    : kind === 'sensor_node' && metrics.length === 0 ? 'Choose what this sensor node measures'
      : limitsProblem(kind, limits)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problem) return
    setBusy(true)
    const ok = await onSave({
      kind, name: name.trim(), model: model.trim() || null, hardwareId: hardwareId.trim() || null, facilityId: room.facilityId, roomId: room.id,
      zoneId: zoneId || null, position: position.trim() || null, metrics: kind === 'sensor_node' ? metrics : [], limits,
    })
    setBusy(false)
    if (ok) { setName(''); setHardwareId(''); setPosition('') }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-md border border-line bg-paper p-5" aria-labelledby="reg-h">
      <h2 id="reg-h" className="display text-[19px]">{t('Register a device')}</h2>
      <Field label={t('Kind')}>
        <select className="field" value={kind} onChange={(e) => { setKind(e.target.value as DeviceKind); setLimits({}) }}>
          {DEVICE_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}
        </select>
      </Field>
      <Field label={t('Name')}><input className="field" value={name} maxLength={80} placeholder={t('e.g. Rack A canopy node')} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Model')}><input className="field" value={model} maxLength={80} placeholder="ESP32-S3" onChange={(e) => setModel(e.target.value)} /></Field>
        <Field label={t('Hardware ID')}><input className="field num" value={hardwareId} maxLength={64} placeholder="a4:cf:12:…" onChange={(e) => setHardwareId(e.target.value)} /></Field>
      </div>
      <Field label={t('Room')}>
        <select className="field" value={room.id} onChange={(e) => { setRoomId(e.target.value); setZoneId('') }}>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('Zone')}>
          <select className="field" value={zoneId} onChange={(e) => setZoneId(e.target.value)}>
            <option value="">{t('Whole room')}</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{t(z.name)}</option>)}
          </select>
        </Field>
        <Field label={t('Position')}><input className="field" value={position} maxLength={80} placeholder={t('e.g. Rack A, tier 3')} onChange={(e) => setPosition(e.target.value)} /></Field>
      </div>
      {kind === 'sensor_node' && (
        <fieldset>
          <legend className="mb-1.5 text-[12.5px] font-semibold text-ink">{t('Measures')}</legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {SENSOR_METRICS.map((m) => (
              <label key={m} className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={metrics.includes(m)} onChange={(e) => setMetrics(e.target.checked ? [...metrics, m] : metrics.filter((x) => x !== m))} />
                {t(metricLabel(m))}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <LimitFields kind={kind} value={limits} onChange={setLimits} />
      {problem && name.trim() !== '' && <p className="text-[12.5px] text-crit">{t(problem)}</p>}
      <button className="btn btn-primary w-full" disabled={busy || !!problem}><Plus className="size-4" />{t('Register device')}</button>
    </form>
  )
}

function EditDevice({ device, onSave, onCancel }: { device: Device; onSave: (p: { name: string; position: string | null; limits: DeviceLimits }) => void; onCancel: () => void }) {
  const { t } = useT()
  const [name, setName] = useState(device.name)
  const [position, setPosition] = useState(device.position ?? '')
  const [limits, setLimits] = useState<DeviceLimits>(device.limits)
  const problem = !name.trim() ? 'Give the device a name' : limitsProblem(device.kind, limits)
  return (
    <form className="mt-3 space-y-3 rounded-md border border-line bg-ivory p-4" onSubmit={(e) => { e.preventDefault(); if (!problem) onSave({ name: name.trim(), position: position.trim() || null, limits }) }}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={t('Name')}><input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('Position')}><input className="field" value={position} maxLength={80} onChange={(e) => setPosition(e.target.value)} /></Field>
      </div>
      <LimitFields kind={device.kind} value={limits} onChange={setLimits} />
      <p className="text-[12px] text-ink-3">{t('Room and kind cannot change after registering. Retire the device and register it again to move it.')}</p>
      {problem && <p className="text-[12.5px] text-crit">{t(problem)}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={!!problem}>{t('Save')}</button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('Cancel')}</button>
      </div>
    </form>
  )
}
