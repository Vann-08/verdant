import { useState, type FormEvent } from 'react'
import { PackagePlus, Plus, X } from 'lucide-react'
import { SENSOR_METRICS, type Device, type DeviceKind, type DeviceLimits, type SensorMetric } from '../../domain/engineering'
import type { RoomDevices } from '../../data-access'
import { useApp } from '../../store/AppStore'
import { useSession } from '../../app/SessionProvider'
import { useToast } from '../../components/ui/Toast'
import { Confirm, PageHeader, SectionTitle } from '../../components/ui/primitives'
import { ACTUATOR_KINDS, actuatorsFor, sensorsFor, type ActuatorKind } from '../../lib/facility'
import type { RackDef } from '../../domain/types'
import { useT } from '../../i18n'
import { Field } from '../grower/shared'
import { KIND_LABEL, metricLabel, NotConnected } from '../eng/shared'
import { LimitFields, limitsProblem } from '../eng/limits'

type RoomDevice = RoomDevices['devices'][number]
type Mode = 'sensors' | 'actuators'
interface NewOnTier { kind: DeviceKind; name: string; model: string | null; position: string | null; metrics: SensorMetric[]; limits: DeviceLimits }

/** A sample kit as devices: sensor channels with the same name become one node. */
function sampleNodes(mode: Mode, layout: RackDef[]): (NewOnTier & { tier: string | null })[] {
  if (mode === 'actuators') {
    return actuatorsFor(layout).map((a) => ({ kind: a.kind, name: a.id, model: a.model, position: a.mount, metrics: [], limits: {}, tier: a.zoneId?.toUpperCase() ?? null }))
  }
  const nodes = new Map<string, NewOnTier & { tier: string | null }>()
  for (const s of sensorsFor(layout)) {
    const n = nodes.get(s.id) ?? { kind: 'sensor_node', name: s.id, model: s.model, tier: s.zoneId?.toUpperCase() ?? null, position: s.mount, metrics: [], limits: {} }
    n.metrics.push(s.metric as SensorMetric)
    nodes.set(s.id, n)
  }
  return [...nodes.values()]
}

const COPY: Record<Mode, {
  title: string; lede: string; notConnected: string; none: string; noneYet: string; sampleBody: string; add: string; added: string; removed: string; sampleDone: string; roomTag: string
}> = {
  sensors: {
    title: 'Sensors',
    lede: 'Which sensors sit on each rack tier. Every rack and tier can have its own set, and the dashboard reads only the sensors listed here.',
    notConnected: 'Sensors here are registered, not connected. Their readings stay simulated until the device gateway arrives in Phase 6.',
    none: 'No sensors', noneYet: 'No sensors registered yet',
    sampleBody: 'The dashboard shows a sample kit until you add the first sensor. Add sensors tier by tier, or start from the sample kit and remove what you do not have.',
    add: 'Add sensor', added: 'Sensor added', removed: 'Sensor removed', sampleDone: 'Sample kit registered', roomTag: 'e.g. reservoir, air intake',
  },
  actuators: {
    title: 'Actuators',
    lede: 'Which lights, fans and pumps each rack tier has. Every rack and tier can have its own set, and the dashboard draws only what is listed here.',
    notConnected: 'Actuators here are registered, not connected. VERDANT does not switch any hardware until the device gateway arrives in Phase 6.',
    none: 'No actuators', noneYet: 'No actuators registered yet',
    sampleBody: 'The dashboard shows a sample kit (an LED bar on every tier, a fan per rack and one pump) until you add the first actuator. Add them tier by tier, or start from the sample kit and remove what you do not have.',
    add: 'Add actuator', added: 'Actuator added', removed: 'Actuator removed', sampleDone: 'Sample kit registered', roomTag: 'e.g. main pump, room fan',
  },
}

export const SensorsPage = () => <RackDevicesPage mode="sensors" />
export const ActuatorsPage = () => <RackDevicesPage mode="actuators" />

/**
 * Which devices sit on which rack tier, or at room level. Every rack and tier
 * can have its own set. They are the same rows as Device Management; the
 * dashboard reads them once at least one of the kind is registered.
 */
function RackDevicesPage({ mode }: { mode: Mode }) {
  const app = useApp()
  const { state, roomDevices, refreshDevices } = app
  const sample = mode === 'sensors' ? app.sensorsSample : app.actuatorsSample
  const { identity, workspace, can } = useSession()
  const { t } = useT()
  const toast = useToast()
  const c = COPY[mode]
  const [adding, setAdding] = useState<string | null>(null) // tier, or '' for room level
  const [retiring, setRetiring] = useState<RoomDevice | null>(null)
  const [busy, setBusy] = useState(false)

  const scope = roomDevices ? { facilityId: roomDevices.facilityId, roomId: roomDevices.roomId } : undefined
  const canEdit = !!roomDevices && can('device.configure', scope)
  const devices = (roomDevices?.devices ?? []).filter((d) => (mode === 'sensors' ? d.kind === 'sensor_node' : d.kind !== 'sensor_node'))
  const tiersInLayout = new Set(state.layout.flatMap((r) => Array.from({ length: r.tiers }, (_, i) => `${r.id}${i + 1}`.toUpperCase())))
  const stranded = devices.filter((d) => d.tier && !tiersInLayout.has(d.tier.toUpperCase()))

  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await f(); await refreshDevices(); toast({ tone: 'success', title: t(ok) }); return true }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); return false }
    finally { setBusy(false) }
  }

  const add = (tier: string | null, d: NewOnTier) =>
    identity!.eng.addDevice(workspace!.id, {
      facilityId: roomDevices!.facilityId, roomId: roomDevices!.roomId,
      zoneId: tier ? roomDevices!.tierZones[tier] ?? null : null, hardwareId: null, ...d,
    })

  const registerSample = () => run(async () => {
    for (const n of sampleNodes(mode, state.layout)) {
      if (n.tier && !roomDevices!.tierZones[n.tier]) continue
      const { tier, ...d } = n
      await add(tier, d)
    }
  }, c.sampleDone)

  const onTier = (tier: string | null) => devices.filter((d) => (tier == null ? d.tier == null : d.tier?.toUpperCase() === tier))
  const row = (key: string, tier: string | null, label: string, tag: string, enabled: boolean) => (
    <TierRow key={key} mode={mode} label={label} tag={tag} devices={onTier(tier)} canEdit={enabled}
      adding={adding === (tier ?? '')} busy={busy} onAdd={() => setAdding(adding === (tier ?? '') ? null : tier ?? '')} onRetire={setRetiring}
      onSave={async (d) => { if (await run(() => add(tier, d), c.added)) setAdding(null) }} />
  )

  return (
    <div className="space-y-6">
      <PageHeader title={t(c.title)} lede={t(c.lede)} />
      <NotConnected text={c.notConnected} />

      {!roomDevices ? (
        <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t('Save the rack layout first. Devices are placed on its tiers.')}</p>
      ) : (
        <>
          {sample && (
            <div className="flex flex-wrap items-center gap-4 rounded-md border border-line bg-ivory px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{t(c.noneYet)}</p>
                <p className="mt-0.5 text-[13px] text-ink-2">{t(c.sampleBody)}</p>
              </div>
              {canEdit && <button className="btn btn-ghost" disabled={busy} onClick={registerSample}><PackagePlus className="size-4" />{t('Start from the sample kit')}</button>}
            </div>
          )}

          {state.layout.map((rack) => (
            <section key={rack.id} aria-labelledby={`${mode}-rack-${rack.id}`}>
              <SectionTitle id={`${mode}-rack-${rack.id}`}>{t('Rack {r}', { r: rack.id })}</SectionTitle>
              <ul className="divide-y divide-line rounded-md border border-line bg-paper">
                {Array.from({ length: rack.tiers }, (_, i) => rack.tiers - i).map((level) => {
                  const tier = `${rack.id}${level}`.toUpperCase()
                  return row(tier, tier, t('Tier {n}', { n: level }), tier, canEdit && !!roomDevices.tierZones[tier])
                })}
              </ul>
            </section>
          ))}

          <section aria-labelledby={`${mode}-room-level`}>
            <SectionTitle id={`${mode}-room-level`}>{t('Room level')}</SectionTitle>
            <ul className="rounded-md border border-line bg-paper">{row('room', null, t('Not on a rack'), t(c.roomTag), canEdit)}</ul>
            {mode === 'actuators' && <p className="mt-2 text-[12.5px] text-ink-3">{t('A light driver at room level is treated as lighting every tier.')}</p>}
          </section>

          {stranded.length > 0 && (
            <p className="text-[12.5px] text-ink-3">{t('{n} devices sit on tiers that are no longer in the layout and are not shown on the dashboard: {list}.', { n: stranded.length, list: stranded.map((d) => `${d.name} (${d.tier})`).join(', ') })}</p>
          )}
        </>
      )}

      {retiring && (
        <Confirm title={t('Remove {name}?', { name: retiring.name })} tone="danger" confirmLabel={t('Remove')} busy={busy} onCancel={() => setRetiring(null)}
          body={t('It is retired: the dashboard stops showing it, and it stays on record in Device Management.')}
          onConfirm={async () => { await run(() => identity!.eng.updateDevice(retiring as Device, { status: 'retired' }), c.removed); setRetiring(null) }} />
      )}
    </div>
  )
}

function TierRow({ mode, label, tag, devices, canEdit, adding, busy, onAdd, onRetire, onSave }: {
  mode: Mode; label: string; tag: string; devices: RoomDevice[]; canEdit: boolean; adding: boolean; busy: boolean
  onAdd: () => void; onRetire: (d: RoomDevice) => void; onSave: (d: NewOnTier) => void
}) {
  const { t } = useT()
  const c = COPY[mode]
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="w-28 shrink-0">
          <p className="text-[13.5px] font-semibold">{label}</p>
          <p className="text-[11.5px] text-ink-3">{tag}</p>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap gap-2">
          {devices.length === 0 && <span className="py-1 text-[12.5px] text-ink-3">{t(c.none)}</span>}
          {devices.map((d) => (
            <span key={d.id} className="inline-flex items-center gap-2 rounded border border-line bg-ivory py-1 pl-2.5 pr-1.5 text-[12.5px]" title={d.position ?? undefined}>
              <span className="font-semibold">{d.name}</span>
              <span className="text-ink-3">{d.kind === 'sensor_node' ? d.metrics.map((m) => t(metricLabel(m))).join(', ') : t(KIND_LABEL[d.kind])}</span>
              {canEdit && <button className="rounded p-0.5 text-ink-3 hover:text-crit" aria-label={t('Remove {name}', { name: d.name })} onClick={() => onRetire(d)}><X className="size-3.5" /></button>}
            </span>
          ))}
        </div>
        {canEdit && <button className="btn btn-ghost h-8 px-2.5 text-[12.5px]" aria-expanded={adding} onClick={onAdd}><Plus className="size-3.5" />{t(c.add)}</button>}
      </div>
      {adding && <AddForm mode={mode} busy={busy} suggested={tag} onSave={onSave} />}
    </li>
  )
}

const PREFIX: Record<ActuatorKind | 'sensor_node', string> = { sensor_node: 'S', light_driver: 'LED', fan: 'FAN', pump: 'PUMP' }

function AddForm({ mode, busy, suggested, onSave }: { mode: Mode; busy: boolean; suggested: string; onSave: (d: NewOnTier) => void }) {
  const { t } = useT()
  const onTier = /^[A-Z]{1,3}\d+$/.test(suggested)
  const [kind, setKind] = useState<DeviceKind>(mode === 'sensors' ? 'sensor_node' : onTier ? 'light_driver' : 'pump')
  const nameFor = (k: DeviceKind) => `${PREFIX[k as keyof typeof PREFIX]}-${onTier ? suggested : '1'}`
  const [name, setName] = useState(nameFor(kind))
  const [model, setModel] = useState('')
  const [position, setPosition] = useState('')
  const [metrics, setMetrics] = useState<SensorMetric[]>(['airTemp', 'humidity'])
  const [limits, setLimits] = useState<DeviceLimits>({})
  const problem = !name.trim() ? 'Give it a name'
    : kind === 'sensor_node' && metrics.length === 0 ? 'Choose what this sensor node measures'
      : limitsProblem(kind, limits)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!problem) onSave({ kind, name: name.trim(), model: model.trim() || null, position: position.trim() || null, metrics: kind === 'sensor_node' ? metrics : [], limits })
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-md border border-line bg-ivory p-4">
      <div className={`grid grid-cols-1 gap-3 ${mode === 'actuators' ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {mode === 'actuators' && (
          <Field label={t('Kind')}>
            <select className="field" value={kind} onChange={(e) => { const k = e.target.value as DeviceKind; if (name === nameFor(kind)) setName(nameFor(k)); setKind(k); setLimits({}) }}>
              {ACTUATOR_KINDS.map((k) => <option key={k} value={k}>{t(KIND_LABEL[k])}</option>)}
            </select>
          </Field>
        )}
        <Field label={t('Name')}><input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('Model')}><input className="field" value={model} maxLength={80} placeholder={mode === 'sensors' ? 'SHT45' : 'LED bar 120 W'} onChange={(e) => setModel(e.target.value)} /></Field>
        <Field label={t('Position')}><input className="field" value={position} maxLength={80} placeholder={t(mode === 'sensors' ? 'e.g. Canopy, tray centre' : 'e.g. Above the tray')} onChange={(e) => setPosition(e.target.value)} /></Field>
      </div>
      {kind === 'sensor_node' ? (
        <fieldset>
          <legend className="mb-1.5 text-[12.5px] font-semibold text-ink">{t('Measures')}</legend>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-4">
            {SENSOR_METRICS.map((m) => (
              <label key={m} className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={metrics.includes(m)} onChange={(e) => setMetrics(e.target.checked ? [...metrics, m] : metrics.filter((x) => x !== m))} />
                {t(metricLabel(m))}
              </label>
            ))}
          </div>
        </fieldset>
      ) : <div className="max-w-xl"><LimitFields kind={kind} value={limits} onChange={setLimits} /></div>}
      {problem && name.trim() !== '' && <p className="text-[12.5px] text-crit">{t(problem)}</p>}
      <button className="btn btn-primary" disabled={busy || !!problem}><Plus className="size-4" />{t(COPY[mode].add)}</button>
    </form>
  )
}
