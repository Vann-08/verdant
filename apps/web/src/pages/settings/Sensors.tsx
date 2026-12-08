import { useState, type FormEvent } from 'react'
import { PackagePlus, Plus, X } from 'lucide-react'
import { SENSOR_METRICS, type Device, type SensorMetric } from '../../domain/engineering'
import type { RoomSensors } from '../../data-access'
import { useApp } from '../../store/AppStore'
import { useSession } from '../../app/SessionProvider'
import { useToast } from '../../components/ui/Toast'
import { Confirm, PageHeader, SectionTitle } from '../../components/ui/primitives'
import { sensorsFor } from '../../lib/facility'
import type { RackDef } from '../../domain/types'
import { useT } from '../../i18n'
import { Field } from '../grower/shared'
import { metricLabel, NotConnected } from '../eng/shared'

type RoomDevice = RoomSensors['devices'][number]

/** The sample kit as sensor nodes: one node per name, measuring each of its channels. */
function sampleNodes(layout: RackDef[]) {
  const nodes = new Map<string, { name: string; model: string; tier: string | null; position: string; metrics: SensorMetric[] }>()
  for (const s of sensorsFor(layout)) {
    const n = nodes.get(s.id) ?? { name: s.id, model: s.model, tier: s.zoneId?.toUpperCase() ?? null, position: s.mount, metrics: [] }
    n.metrics.push(s.metric as SensorMetric)
    nodes.set(s.id, n)
  }
  return [...nodes.values()]
}

/**
 * Which sensors sit on which rack tier, or at room level. Every rack and tier
 * can have its own set. These are the same sensor nodes as Device Management;
 * the dashboard reads them once at least one is registered.
 */
export function SensorsPage() {
  const { state, roomSensors, sensorsSample, refreshSensors } = useApp()
  const { identity, workspace, can } = useSession()
  const { t } = useT()
  const toast = useToast()
  const [adding, setAdding] = useState<string | null>(null) // tier, or '' for room level
  const [retiring, setRetiring] = useState<RoomDevice | null>(null)
  const [busy, setBusy] = useState(false)

  const scope = roomSensors ? { facilityId: roomSensors.facilityId, roomId: roomSensors.roomId } : undefined
  const canEdit = !!roomSensors && can('device.configure', scope)
  const devices = roomSensors?.devices ?? []
  const tiersInLayout = new Set(state.layout.flatMap((r) => Array.from({ length: r.tiers }, (_, i) => `${r.id}${i + 1}`.toUpperCase())))
  const stranded = devices.filter((d) => d.tier && !tiersInLayout.has(d.tier.toUpperCase()))

  const run = async (f: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try { await f(); await refreshSensors(); toast({ tone: 'success', title: t(ok) }); return true }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); return false }
    finally { setBusy(false) }
  }

  const add = (tier: string | null, d: { name: string; model: string | null; position: string | null; metrics: SensorMetric[] }) =>
    identity!.eng.addDevice(workspace!.id, {
      kind: 'sensor_node', facilityId: roomSensors!.facilityId, roomId: roomSensors!.roomId,
      zoneId: tier ? roomSensors!.tierZones[tier] ?? null : null, hardwareId: null, limits: {}, ...d,
    })

  const registerSample = () => run(async () => {
    for (const n of sampleNodes(state.layout)) {
      if (n.tier && !roomSensors!.tierZones[n.tier]) continue
      await add(n.tier, { name: n.name, model: n.model, position: n.position, metrics: n.metrics })
    }
  }, 'Sample kit registered')

  const onTier = (tier: string | null) => devices.filter((d) => (tier == null ? d.tier == null : d.tier?.toUpperCase() === tier))

  return (
    <div className="space-y-6">
      <PageHeader title={t('Sensors')} lede={t('Which sensors sit on each rack tier. Every rack and tier can have its own set, and the dashboard reads only the sensors listed here.')} />
      <NotConnected text="Sensors here are registered, not connected. Their readings stay simulated until the device gateway arrives in Phase 6." />

      {!roomSensors ? (
        <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t('Save the rack layout first. Sensors are placed on its tiers.')}</p>
      ) : (
        <>
          {sensorsSample && (
            <div className="flex flex-wrap items-center gap-4 rounded-md border border-line bg-ivory px-5 py-4">
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold">{t('No sensors registered yet')}</p>
                <p className="mt-0.5 text-[13px] text-ink-2">{t('The dashboard shows a sample kit until you add the first sensor. Add sensors tier by tier, or start from the sample kit and remove what you do not have.')}</p>
              </div>
              {canEdit && <button className="btn btn-ghost" disabled={busy} onClick={registerSample}><PackagePlus className="size-4" />{t('Start from the sample kit')}</button>}
            </div>
          )}

          {state.layout.map((rack) => (
            <section key={rack.id} aria-labelledby={`rack-${rack.id}`}>
              <SectionTitle id={`rack-${rack.id}`}>{t('Rack {r}', { r: rack.id })}</SectionTitle>
              <ul className="divide-y divide-line rounded-md border border-line bg-paper">
                {Array.from({ length: rack.tiers }, (_, i) => rack.tiers - i).map((level) => {
                  const tier = `${rack.id}${level}`.toUpperCase()
                  return (
                    <TierRow key={tier} label={t('Tier {n}', { n: level })} tag={tier} devices={onTier(tier)}
                      canEdit={canEdit && !!roomSensors.tierZones[tier]} adding={adding === tier} busy={busy}
                      onAdd={() => setAdding(adding === tier ? null : tier)} onRetire={setRetiring}
                      onSave={async (d) => { if (await run(() => add(tier, d), 'Sensor added')) setAdding(null) }} />
                  )
                })}
              </ul>
            </section>
          ))}

          <section aria-labelledby="room-level">
            <SectionTitle id="room-level">{t('Room level')}</SectionTitle>
            <ul className="rounded-md border border-line bg-paper">
              <TierRow label={t('Not on a rack')} tag={t('e.g. reservoir, air intake')} devices={onTier(null)} canEdit={canEdit}
                adding={adding === ''} busy={busy} onAdd={() => setAdding(adding === '' ? null : '')} onRetire={setRetiring}
                onSave={async (d) => { if (await run(() => add(null, d), 'Sensor added')) setAdding(null) }} />
            </ul>
          </section>

          {stranded.length > 0 && (
            <p className="text-[12.5px] text-ink-3">{t('{n} sensors sit on tiers that are no longer in the layout and are not shown on the dashboard: {list}.', { n: stranded.length, list: stranded.map((d) => `${d.name} (${d.tier})`).join(', ') })}</p>
          )}
        </>
      )}

      {retiring && (
        <Confirm title={t('Remove {name}?', { name: retiring.name })} tone="danger" confirmLabel={t('Remove')} busy={busy} onCancel={() => setRetiring(null)}
          body={t('It is retired: the dashboard stops showing it, and it stays on record in Device Management with its calibrations.')}
          onConfirm={async () => { await run(() => identity!.eng.updateDevice(retiring as Device, { status: 'retired' }), 'Sensor removed'); setRetiring(null) }} />
      )}
    </div>
  )
}

function TierRow({ label, tag, devices, canEdit, adding, busy, onAdd, onRetire, onSave }: {
  label: string; tag: string; devices: RoomDevice[]; canEdit: boolean; adding: boolean; busy: boolean
  onAdd: () => void; onRetire: (d: RoomDevice) => void; onSave: (d: { name: string; model: string | null; position: string | null; metrics: SensorMetric[] }) => void
}) {
  const { t } = useT()
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className="w-28 shrink-0">
          <p className="text-[13.5px] font-semibold">{label}</p>
          <p className="text-[11.5px] text-ink-3">{tag}</p>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap gap-2">
          {devices.length === 0 && <span className="py-1 text-[12.5px] text-ink-3">{t('No sensors')}</span>}
          {devices.map((d) => (
            <span key={d.id} className="inline-flex items-center gap-2 rounded border border-line bg-ivory py-1 pl-2.5 pr-1.5 text-[12.5px]" title={d.position ?? undefined}>
              <span className="font-semibold">{d.name}</span>
              <span className="text-ink-3">{d.metrics.map((m) => t(metricLabel(m))).join(', ')}</span>
              {canEdit && <button className="rounded p-0.5 text-ink-3 hover:text-crit" aria-label={t('Remove {name}', { name: d.name })} onClick={() => onRetire(d)}><X className="size-3.5" /></button>}
            </span>
          ))}
        </div>
        {canEdit && <button className="btn btn-ghost h-8 px-2.5 text-[12.5px]" aria-expanded={adding} onClick={onAdd}><Plus className="size-3.5" />{t('Add sensor')}</button>}
      </div>
      {adding && <AddSensor busy={busy} suggested={tag} onSave={onSave} />}
    </li>
  )
}

function AddSensor({ busy, suggested, onSave }: { busy: boolean; suggested: string; onSave: (d: { name: string; model: string | null; position: string | null; metrics: SensorMetric[] }) => void }) {
  const { t } = useT()
  const [name, setName] = useState(/^[A-Z]{1,3}\d+$/.test(suggested) ? `S-${suggested}` : '')
  const [model, setModel] = useState('')
  const [position, setPosition] = useState('')
  const [metrics, setMetrics] = useState<SensorMetric[]>(['airTemp', 'humidity'])
  const problem = !name.trim() ? 'Give the sensor a name' : metrics.length === 0 ? 'Choose what this sensor node measures' : null
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!problem) onSave({ name: name.trim(), model: model.trim() || null, position: position.trim() || null, metrics })
  }
  return (
    <form onSubmit={submit} className="mt-3 space-y-3 rounded-md border border-line bg-ivory p-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label={t('Name')}><input className="field" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={t('Model')}><input className="field" value={model} maxLength={80} placeholder="SHT45" onChange={(e) => setModel(e.target.value)} /></Field>
        <Field label={t('Position')}><input className="field" value={position} maxLength={80} placeholder={t('e.g. Canopy, tray centre')} onChange={(e) => setPosition(e.target.value)} /></Field>
      </div>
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
      {problem && name.trim() !== '' && <p className="text-[12.5px] text-crit">{t(problem)}</p>}
      <button className="btn btn-primary" disabled={busy || !!problem}><Plus className="size-4" />{t('Add sensor')}</button>
    </form>
  )
}
