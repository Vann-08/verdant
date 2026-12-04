import { useState, type FormEvent } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { ACTION_DEVICE, ruleProblem, SENSOR_METRICS, type Device, type Rule, type RuleAction, type RuleInput, type SensorMetric } from '../../domain/engineering'
import type { Structure } from '../../domain/org'
import { useSession } from '../../app/SessionProvider'
import { Confirm, PageHeader, SectionTitle, StatusMark, Switch } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { numLocale, useT } from '../../i18n'
import { Field } from '../grower/shared'
import { EngGate, metricLabel, metricUnit, NotConnected, placeName, roomOptions, useEngineering } from './shared'

const ACTIONS: { value: RuleAction; label: string; unit?: string; valueLabel?: string }[] = [
  { value: 'notify', label: 'Notify the team' },
  { value: 'lights_off', label: 'Turn lights off' },
  { value: 'lights_dim', label: 'Dim lights to', unit: 'µmol/m²/s', valueLabel: 'Light intensity' },
  { value: 'pump_run', label: 'Run pump for', unit: 's', valueLabel: 'Run time' },
  { value: 'fan_set', label: 'Set fan speed to', unit: '%', valueLabel: 'Fan speed' },
]

/** Engineer: if-this-then-that rules, checked against each device's safety limits. */
export default function Automation() {
  const eng = useEngineering()
  const { t } = useT()
  return (
    <div className="space-y-6">
      <PageHeader title={t('Automation Rules')} lede={t('When a reading crosses a threshold, notify the team or act on a device, always within that device’s safety limits.')} />
      <NotConnected text="Rules are saved and checked against each device’s safety limits, but they do not run yet. They start acting on real devices once the device gateway arrives in Phase 6." />
      <EngGate state={eng}>{(data, structure) => <Body rules={data.rules} devices={data.devices} structure={structure} eng={eng} />}</EngGate>
    </div>
  )
}

function Body({ rules, devices, structure, eng }: { rules: Rule[]; devices: Device[]; structure: Structure; eng: ReturnType<typeof useEngineering> }) {
  const { can } = useSession()
  const { t } = useT()
  const toast = useToast()
  const [editing, setEditing] = useState<Rule | null>(null)
  const [removing, setRemoving] = useState<Rule | null>(null)
  const may = (facilityId: string, roomId: string) => can('automation.manage', { facilityId, roomId })
  const rooms = roomOptions(structure, may, t)

  const run = async (f: () => Promise<unknown>, ok: string) => {
    try { await f(); toast({ tone: 'success', title: t(ok) }); eng.reload(); return true }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); return false }
  }
  const toInput = (r: Rule): RuleInput => { const { id: _i, updatedAt: _u, ...rest } = r; return rest }

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      {rooms.length > 0 && (
        <div className="min-w-0 xl:col-span-5">
          <RuleForm key={editing?.id ?? 'new'} initial={editing} rooms={rooms} devices={devices}
            onCancel={editing ? () => setEditing(null) : undefined}
            onSave={async (input) => { const ok = await run(() => eng.repo.saveRule(eng.ws, input, editing?.id), editing ? 'Rule updated' : 'Rule saved'); if (ok) setEditing(null); return ok }} />
        </div>
      )}
      <section className={`min-w-0 ${rooms.length ? 'xl:col-span-7' : 'xl:col-span-12'}`} aria-labelledby="rules-h">
        <SectionTitle id="rules-h" aside={t('{n} enabled', { n: rules.filter((r) => r.enabled).length })}>{t('Rules')}</SectionTitle>
        {rules.length === 0 ? <p className="rounded-md border border-dashed border-line-2 px-6 py-10 text-center text-[13px] text-ink-3">{t('No rules yet.')}</p> : (
          <ul className="divide-y divide-line rounded-md border border-line bg-paper">
            {rules.map((r) => {
              const dev = devices.find((d) => d.id === r.deviceId)
              const problem = ruleProblem({ ...r, enabled: true }, dev)
              const editable = may(r.facilityId, r.roomId)
              return (
                <li key={r.id} className="flex items-start gap-3 px-4 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold">{r.name}</p>
                    <p className="mt-0.5 text-[13px] text-ink-2"><RuleSentence rule={r} device={dev} /></p>
                    <p className="mt-0.5 text-[12px] text-ink-3">{placeName(structure, r.roomId, null, t)} · {t('waits {n} min between runs', { n: r.cooldownMinutes })}</p>
                    {!r.enabled && problem && <p className="mt-1"><StatusMark status="warn" label={t(problem.msg, problem.vars)} /></p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch label={t('Enable {name}', { name: r.name })} checked={r.enabled} disabled={!editable || (!r.enabled && !!problem)}
                      onChange={(v) => run(() => eng.repo.saveRule(eng.ws, { ...toInput(r), enabled: v }, r.id), v ? 'Rule enabled' : 'Rule paused')} />
                    {editable && <button className="rounded p-1 text-ink-3 hover:text-ink" aria-label={t('Edit {name}', { name: r.name })} onClick={() => setEditing(r)}><Pencil className="size-4" /></button>}
                    {editable && <button className="rounded p-1 text-ink-3 hover:text-crit" aria-label={t('Delete {name}', { name: r.name })} onClick={() => setRemoving(r)}><Trash2 className="size-4" /></button>}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>
      {removing && (
        <Confirm title={t('Delete {name}?', { name: removing.name })} tone="danger" confirmLabel={t('Delete')} onCancel={() => setRemoving(null)}
          body={t('The rule is removed. The change is kept in the audit log.')}
          onConfirm={async () => { await run(() => eng.repo.deleteRule(removing), 'Rule deleted'); setRemoving(null) }} />
      )}
    </div>
  )
}

function RuleSentence({ rule, device }: { rule: Pick<Rule, 'metric' | 'op' | 'threshold' | 'action' | 'actionValue'>; device?: Device }) {
  const { t } = useT()
  const a = ACTIONS.find((x) => x.value === rule.action)!
  const n = (v: number) => v.toLocaleString(numLocale())
  const what = t(rule.op === 'above' ? 'If {m} goes above {v} {u}' : 'If {m} drops below {v} {u}', { m: t(metricLabel(rule.metric)), v: n(rule.threshold), u: metricUnit(rule.metric) })
  const act = `${t(a.label)}${a.unit && rule.actionValue != null ? ` ${n(rule.actionValue)} ${a.unit}` : ''}${device ? ` (${device.name})` : ''}`
  return <>{what}: {act.charAt(0).toLowerCase() + act.slice(1)}</>
}

function RuleForm({ initial, rooms, devices, onSave, onCancel }: {
  initial: Rule | null; rooms: { id: string; facilityId: string; label: string }[]; devices: Device[]
  onSave: (r: RuleInput) => Promise<boolean>; onCancel?: () => void
}) {
  const { t } = useT()
  const [name, setName] = useState(initial?.name ?? '')
  const [roomId, setRoomId] = useState(initial?.roomId ?? rooms[0].id)
  const [metric, setMetric] = useState<SensorMetric>(initial?.metric ?? 'airTemp')
  const [op, setOp] = useState<Rule['op']>(initial?.op ?? 'above')
  const [threshold, setThreshold] = useState(String(initial?.threshold ?? 28))
  const [action, setAction] = useState<RuleAction>(initial?.action ?? 'notify')
  const [deviceId, setDeviceId] = useState(initial?.deviceId ?? '')
  const [actionValue, setActionValue] = useState(initial?.actionValue != null ? String(initial.actionValue) : '')
  const [cooldown, setCooldown] = useState(String(initial?.cooldownMinutes ?? 15))
  const [enabled, setEnabled] = useState(initial?.enabled ?? true)
  const [busy, setBusy] = useState(false)
  const room = rooms.find((r) => r.id === roomId) ?? rooms[0]
  const need = ACTION_DEVICE[action]
  const a = ACTIONS.find((x) => x.value === action)!
  const options = need ? devices.filter((d) => d.kind === need && d.roomId === room.id && (d.status === 'registered' || d.id === deviceId)) : []

  const input: RuleInput = {
    facilityId: room.facilityId, roomId: room.id, name: name.trim(), enabled, metric, op, threshold: Number(threshold), action,
    deviceId: need ? deviceId || null : null, actionValue: a.unit && actionValue !== '' ? Number(actionValue) : null, cooldownMinutes: Number(cooldown),
  }
  const p = ruleProblem(input, devices.find((d) => d.id === input.deviceId))
  const problem = !input.name ? { msg: 'Give the rule a name' }
    : threshold === '' || Number.isNaN(input.threshold) ? { msg: 'Enter a threshold' }
      : cooldown === '' || input.cooldownMinutes < 0 || input.cooldownMinutes > 1440 ? { msg: 'Cooldown must be 0 to 1,440 minutes' }
        : p

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (problem) return
    setBusy(true)
    const ok = await onSave(input)
    setBusy(false)
    if (ok && !initial) setName('')
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-md border border-line bg-paper p-5" aria-labelledby="rule-h">
      <h2 id="rule-h" className="display text-[19px]">{t(initial ? 'Edit rule' : 'New rule')}</h2>
      <Field label={t('Name')}><input className="field" value={name} maxLength={80} placeholder={t('e.g. Cool down when hot')} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t('Room')}>
        <select className="field" value={room.id} disabled={!!initial} onChange={(e) => { setRoomId(e.target.value); setDeviceId('') }}>
          {rooms.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </Field>
      <fieldset className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
        <legend className="mb-1 text-[12.5px] font-semibold text-ink">{t('When')}</legend>
        <Field label={t('Reading')}>
          <select className="field" value={metric} onChange={(e) => setMetric(e.target.value as SensorMetric)}>
            {SENSOR_METRICS.map((m) => <option key={m} value={m}>{t(metricLabel(m))}</option>)}
          </select>
        </Field>
        <Field label={t('Goes')}>
          <select className="field" value={op} onChange={(e) => setOp(e.target.value as Rule['op'])}>
            <option value="above">{t('above')}</option><option value="below">{t('below')}</option>
          </select>
        </Field>
        <Field label={`${t('Threshold')} (${metricUnit(metric)})`}><input type="number" step="any" className="field num" value={threshold} onChange={(e) => setThreshold(e.target.value)} /></Field>
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-1 text-[12.5px] font-semibold text-ink">{t('Then')}</legend>
        <Field label={t('Action')}>
          <select className="field" value={action} onChange={(e) => { setAction(e.target.value as RuleAction); setDeviceId(''); setActionValue('') }}>
            {ACTIONS.map((x) => <option key={x.value} value={x.value}>{t(x.label)}</option>)}
          </select>
        </Field>
        {need && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t('Device')}>
              <select className="field" value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
                <option value="">{t(options.length ? 'Choose…' : 'None registered in this room')}</option>
                {options.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            {a.unit && <Field label={`${t(a.valueLabel!)} (${a.unit})`}><input type="number" step="any" className="field num" value={actionValue} onChange={(e) => setActionValue(e.target.value)} /></Field>}
          </div>
        )}
        <Field label={t('Wait between runs (min)')}><input type="number" min={0} max={1440} className="field num" value={cooldown} onChange={(e) => setCooldown(e.target.value)} /></Field>
      </fieldset>
      <label className="flex items-center justify-between gap-3 text-[13px]">{t('Enabled')}<Switch label={t('Enabled')} checked={enabled} onChange={setEnabled} /></label>
      {problem && name.trim() !== '' && <p role="status" className="text-[12.5px] text-crit">{t(problem.msg, (problem as { vars?: Record<string, string | number> }).vars)}</p>}
      <div className="flex gap-2">
        <button className="btn btn-primary flex-1" disabled={busy || !!problem}><Plus className="size-4" />{t(initial ? 'Save changes' : 'Save rule')}</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('Cancel')}</button>}
      </div>
    </form>
  )
}
