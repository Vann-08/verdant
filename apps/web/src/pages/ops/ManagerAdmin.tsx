import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Building2, Check, Download, Pencil, Plus, Trash2, UserPlus, X } from 'lucide-react'
import type { BuiltInRole } from '@verdant/domain/permissions'
import type { Person, Scope, Structure } from '../../domain/org'
import { useSession } from '../../app/SessionProvider'
import { useGrower } from '../../store/GrowerStore'
import { Confirm, PageHeader, SectionTitle } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { fmtDate } from '../../lib/horticulture'
import { useT } from '../../i18n'
import { Field, GrowerGate, todayISO } from '../grower/shared'
import { isoDaysAgo, useStructure, useWho } from './shared'

function LocalNote({ text }: { text: string }) {
  const { t } = useT()
  return <p className="rounded-md border border-dashed border-line-2 bg-paper px-5 py-4 text-[13px] text-ink-2">{t(text)}</p>
}

// ------------------------------------------------------------------ facilities

type Kind = 'facility' | 'room' | 'zone'

/** Manager: add, rename and remove facilities, rooms and zones. */
export function Facilities() {
  const { identity, workspace, can } = useSession()
  const { reload: reloadGrower } = useGrower()
  const { structure, error, reload } = useStructure()
  const { t } = useT()
  const toast = useToast()
  const [removing, setRemoving] = useState<{ kind: Kind; id: string; name: string } | null>(null)
  const org = identity!.org
  const ws = workspace!.id
  const may = (facilityId?: string) => org.editable && can('facility.manage', { facilityId })

  const run = async (f: () => Promise<void>, ok: string) => {
    try { await f(); toast({ tone: 'success', title: t(ok) }); reload(); reloadGrower() }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); throw e }
  }

  if (error) return <p role="alert" className="text-[13px] text-crit">{t(error)}</p>
  if (!structure) return <div className="skeleton h-64" aria-busy="true" />
  return (
    <div className="space-y-6">
      <PageHeader title={t('Facility Management')} lede={t('Facilities, the rooms inside them and the zones where crops grow. Everyone’s access follows this layout.')} />
      {!org.editable && <LocalNote text="Local mode has one fixed growing room. Sign in to an organization to add facilities, rooms and zones." />}
      {structure.facilities.map((f) => (
        <section key={f.id} className="rounded-md border border-line bg-paper">
          <header className="flex items-center gap-3 border-b border-line px-5 py-3">
            <Building2 className="size-4 text-botanical" />
            <Name value={t(f.name)} editable={may(f.id)} onSave={(n) => run(() => org.rename('facility', f.id, n), 'Renamed')} className="display text-[19px]" />
            {may() && <button className="ml-auto rounded p-1 text-ink-3 hover:text-crit" aria-label={t('Delete facility')} onClick={() => setRemoving({ kind: 'facility', id: f.id, name: f.name })}><Trash2 className="size-4" /></button>}
          </header>
          <ul className="divide-y divide-line">
            {structure.rooms.filter((r) => r.facilityId === f.id).map((r) => (
              <li key={r.id} className="px-5 py-3">
                <div className="flex items-center gap-2">
                  <Name value={t(r.name)} editable={may(f.id)} onSave={(n) => run(() => org.rename('room', r.id, n), 'Renamed')} className="text-[14px] font-semibold" />
                  {may(f.id) && <button className="ml-auto rounded p-1 text-ink-3 hover:text-crit" aria-label={t('Delete room')} onClick={() => setRemoving({ kind: 'room', id: r.id, name: r.name })}><Trash2 className="size-4" /></button>}
                </div>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {structure.zones.filter((z) => z.roomId === r.id).map((z) => (
                    <li key={z.id} className="flex items-center gap-1 rounded-full border border-line-2 bg-ivory py-0.5 pl-3 pr-1 text-[12.5px]">
                      <Name value={t(z.name)} editable={may(f.id)} onSave={(n) => run(() => org.rename('zone', z.id, n), 'Renamed')} />
                      {z.areaM2 != null && <span className="num text-ink-3">{z.areaM2} m²</span>}
                      {may(f.id) && <button className="rounded-full p-0.5 text-ink-3 hover:text-crit" aria-label={t('Delete zone')} onClick={() => setRemoving({ kind: 'zone', id: z.id, name: z.name })}><X className="size-3.5" /></button>}
                    </li>
                  ))}
                  {may(f.id) && <li><AddInline label={t('Add zone')} withArea onAdd={(n, a) => run(() => org.addZone(ws, f.id, r.id, n, a), 'Zone added')} /></li>}
                </ul>
              </li>
            ))}
            {may(f.id) && <li className="px-5 py-3"><AddInline label={t('Add room')} onAdd={(n) => run(() => org.addRoom(ws, f.id, n), 'Room added')} /></li>}
          </ul>
        </section>
      ))}
      {may() && <AddInline label={t('Add facility')} onAdd={(n) => run(() => org.addFacility(ws, n), 'Facility added')} />}
      {removing && (
        <Confirm title={t('Delete {name}?', { name: t(removing.name) })} tone="danger" confirmLabel={t('Delete')} onCancel={() => setRemoving(null)}
          body={t('Everything inside it is deleted too. A place with growing cycles on record cannot be deleted.')}
          onConfirm={async () => { try { await run(() => org.remove(removing.kind, removing.id), 'Deleted') } catch { /* toast shown */ } setRemoving(null) }} />
      )}
    </div>
  )
}

function Name({ value, editable, onSave, className = '' }: { value: string; editable: boolean; onSave: (v: string) => Promise<void>; className?: string }) {
  const { t } = useT()
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(value)
  if (!edit) return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 ${className}`}>
      <span className="truncate">{value}</span>
      {editable && <button className="rounded p-0.5 text-ink-3 hover:text-botanical" aria-label={t('Rename {name}', { name: value })} onClick={() => { setV(value); setEdit(true) }}><Pencil className="size-3.5" /></button>}
    </span>
  )
  return (
    <form className="inline-flex items-center gap-1" onSubmit={async (e) => { e.preventDefault(); if (!v.trim()) return; try { await onSave(v.trim()); setEdit(false) } catch { /* toast shown */ } }}>
      <input autoFocus className="field h-8 w-44" maxLength={120} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setEdit(false)} aria-label={t('New name')} />
      <button className="rounded p-1 text-botanical" aria-label={t('Save')}><Check className="size-4" /></button>
    </form>
  )
}

function AddInline({ label, onAdd, withArea }: { label: string; onAdd: (name: string, areaM2: number | null) => Promise<void>; withArea?: boolean }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [area, setArea] = useState('')
  if (!open) return <button className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[12.5px] font-medium text-botanical hover:bg-ivory" onClick={() => setOpen(true)}><Plus className="size-3.5" />{label}</button>
  return (
    <form className="inline-flex flex-wrap items-center gap-1.5" onSubmit={async (e) => {
      e.preventDefault(); if (!name.trim()) return
      try { await onAdd(name.trim(), area ? Number(area) : null); setName(''); setArea(''); setOpen(false) } catch { /* toast shown */ }
    }}>
      <input autoFocus className="field h-8 w-44" maxLength={120} placeholder={t('Name')} value={name} onChange={(e) => setName(e.target.value)} aria-label={label} />
      {withArea && <input type="number" min="0.1" step="0.1" className="field num h-8 w-24" placeholder="m²" value={area} onChange={(e) => setArea(e.target.value)} aria-label={t('Area, m²')} />}
      <button className="btn btn-primary h-8">{t('Add')}</button>
      <button type="button" className="btn btn-ghost h-8" onClick={() => setOpen(false)}>{t('Cancel')}</button>
    </form>
  )
}

// ------------------------------------------------------------------ people

const ROLES: { key: BuiltInRole; label: string }[] = [
  { key: 'operator', label: 'Operator' }, { key: 'engineer', label: 'Engineer' }, { key: 'manager', label: 'Manager' }, { key: 'individual_grower', label: 'Grower' },
]
const roleLabel = (k: string) => ROLES.find((r) => r.key === k)?.label ?? k

function scopeLabel(s: Scope, st: Structure | null, t: (s: string, v?: Record<string, string | number>) => string) {
  if (s.type === 'workspace') return t('Whole organization')
  const f = st?.facilities.find((x) => x.id === s.facilityId)?.name ?? ''
  if (s.type === 'facility') return t(f)
  const r = st?.rooms.find((x) => x.id === s.roomId)?.name ?? ''
  return `${t(f)} · ${t(r)}`
}

/** Manager: people in the organization, their roles and where those apply. */
export function People() {
  const { identity, workspace, user, can } = useSession()
  const { structure } = useStructure()
  const { t } = useT()
  const toast = useToast()
  const [people, setPeople] = useState<Person[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<Person | null>(null)
  const org = identity!.org
  const ws = workspace!
  const load = useCallback(() => {
    org.people(ws.id).then((p) => { setPeople(p); setError(null) }).catch((e: Error) => setError(e.message))
  }, [org, ws.id])
  useEffect(() => { if (org.editable) load() }, [org, load])

  const run = async (f: () => Promise<void>, ok: string) => {
    try { await f(); toast({ tone: 'success', title: t(ok) }); load() }
    catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }); throw e }
  }

  if (!org.editable) return <div><PageHeader title={t('Employee Management')} /><LocalNote text="Local mode has one person and no accounts. Sign in and create an organization to invite people." /></div>
  if (ws.kind === 'personal') return <div><PageHeader title={t('Employee Management')} /><LocalNote text="This is your personal workspace. Create an organization from the workspace menu to add people." /></div>
  if (!can('users.manage')) return <div><PageHeader title={t('Employee Management')} /><LocalNote text="Your role cannot manage people here." /></div>
  return (
    <div className="space-y-8">
      <PageHeader title={t('Employee Management')} lede={t('Add people who already have a VERDANT account, give them a role, and limit it to one facility or room if needed.')} />
      <AddPerson structure={structure} onAdd={(email, role, scope) => run(() => org.addPerson(ws.id, email, role, scope), 'Person added')} />
      <section aria-labelledby="people-h">
        <SectionTitle id="people-h" aside={people ? t('{n} people', { n: people.length }) : ''}>{t('People')}</SectionTitle>
        {error && <p role="alert" className="text-[13px] text-crit">{t(error)}</p>}
        {!people && !error && <div className="skeleton h-40" />}
        {people && (
          <ul className="divide-y divide-line rounded-md border border-line bg-paper">
            {people.map((p) => {
              const self = p.userId === user?.id
              return (
                <li key={p.userId} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold">{p.displayName || p.email}{p.isOwner && <span className="ml-2 text-[12px] font-normal text-botanical">{t('Owner')}</span>}{self && <span className="ml-2 text-[12px] font-normal text-ink-3">{t('You')}</span>}</p>
                    <p className="truncate text-[12.5px] text-ink-3">{p.email} · {t('joined {date}', { date: fmtDate(p.joinedAt.slice(0, 10)) })}</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {p.grants.map((g) => (
                        <li key={g.id} className="flex items-center gap-1 rounded-full bg-ivory py-0.5 pl-3 pr-1 text-[12.5px]">
                          <b className="font-semibold">{t(roleLabel(g.roleKey))}</b><span className="text-ink-3">· {scopeLabel(g.scope, structure, t)}</span>
                          {!self && !(p.isOwner && g.scope.type === 'workspace' && g.roleKey === 'manager') && <button className="rounded-full p-0.5 text-ink-3 hover:text-crit" aria-label={t('Remove role')} onClick={() => void run(() => org.revoke(g.id), 'Role removed').catch(() => {})}><X className="size-3.5" /></button>}
                        </li>
                      ))}
                      {p.grants.length === 0 && <li className="text-[12.5px] text-ink-3">{t('No roles. They can see nothing here.')}</li>}
                    </ul>
                  </div>
                  {!self && (
                    <div className="flex shrink-0 gap-2">
                      <GrantRole structure={structure} onGrant={(role, scope) => run(() => org.grant(ws.id, p.userId, role, scope), 'Role added')} />
                      {!p.isOwner && <button className="btn btn-danger h-8" onClick={() => setRemoving(p)}>{t('Remove')}</button>}
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-2 text-[12px] text-ink-3">{t('Nobody can change their own roles, and the owner cannot be removed. Every change is recorded in the audit log.')}</p>
      </section>
      {removing && (
        <Confirm title={t('Remove {name}?', { name: removing.displayName || removing.email })} tone="danger" confirmLabel={t('Remove')} onCancel={() => setRemoving(null)}
          body={t('They lose access to this organization at once. Their past records stay.')}
          onConfirm={async () => { try { await run(() => org.removePerson(ws.id, removing.userId), 'Person removed') } catch { /* toast shown */ } setRemoving(null) }} />
      )}
    </div>
  )
}

function ScopeFields({ structure, scope, setScope }: { structure: Structure | null; scope: Scope; setScope: (s: Scope) => void }) {
  const { t } = useT()
  const value = scope.type === 'workspace' ? 'workspace' : scope.type === 'facility' ? `f:${scope.facilityId}` : `r:${scope.roomId}`
  return (
    <Field label={t('Where')}>
      <select className="field" value={value} onChange={(e) => {
        const v = e.target.value
        if (v === 'workspace') setScope({ type: 'workspace' })
        else if (v.startsWith('f:')) setScope({ type: 'facility', facilityId: v.slice(2) })
        else { const r = structure?.rooms.find((x) => x.id === v.slice(2)); setScope({ type: 'room', facilityId: r?.facilityId, roomId: r?.id }) }
      }}>
        <option value="workspace">{t('Whole organization')}</option>
        {structure?.facilities.map((f) => [
          <option key={f.id} value={`f:${f.id}`}>{t(f.name)}</option>,
          ...structure.rooms.filter((r) => r.facilityId === f.id).map((r) => <option key={r.id} value={`r:${r.id}`}>{`${t(f.name)} · ${t(r.name)}`}</option>),
        ])}
      </select>
    </Field>
  )
}

function AddPerson({ structure, onAdd }: { structure: Structure | null; onAdd: (email: string, role: string, scope: Scope) => Promise<void> }) {
  const { t } = useT()
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<BuiltInRole>('operator')
  const [scope, setScope] = useState<Scope>({ type: 'workspace' })
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    try { await onAdd(email.trim(), role, scope); setEmail('') } catch { /* toast shown */ } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid grid-cols-1 items-end gap-3 rounded-md border border-line bg-paper p-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
      <Field label={t('Email of their VERDANT account')}><input type="email" required className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></Field>
      <Field label={t('Role')}>
        <select className="field" value={role} onChange={(e) => setRole(e.target.value as BuiltInRole)}>{ROLES.map((r) => <option key={r.key} value={r.key}>{t(r.label)}</option>)}</select>
      </Field>
      <ScopeFields structure={structure} scope={scope} setScope={setScope} />
      <button className="btn btn-primary" disabled={busy || !email.trim()}><UserPlus className="size-4" />{t('Add person')}</button>
    </form>
  )
}

function GrantRole({ structure, onGrant }: { structure: Structure | null; onGrant: (role: string, scope: Scope) => Promise<void> }) {
  const { t } = useT()
  const [open, setOpen] = useState(false)
  const [role, setRole] = useState<BuiltInRole>('operator')
  const [scope, setScope] = useState<Scope>({ type: 'workspace' })
  if (!open) return <button className="btn btn-ghost h-8" onClick={() => setOpen(true)}><Plus className="size-4" />{t('Add role')}</button>
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); try { await onGrant(role, scope); setOpen(false) } catch { /* toast shown */ } }}>
      <Field label={t('Role')}><select className="field h-8" value={role} onChange={(e) => setRole(e.target.value as BuiltInRole)}>{ROLES.map((r) => <option key={r.key} value={r.key}>{t(r.label)}</option>)}</select></Field>
      <ScopeFields structure={structure} scope={scope} setScope={setScope} />
      <button className="btn btn-primary h-8">{t('Add')}</button>
      <button type="button" className="btn btn-ghost h-8" onClick={() => setOpen(false)}>{t('Cancel')}</button>
    </form>
  )
}

// ------------------------------------------------------------------ reports

type Period = '30' | '90' | '365' | 'all'

/** Manager: production records as CSV files. */
export function Reports() {
  return <GrowerGate><ReportsPage /></GrowerGate>
}

function csv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? '' : String(v)
    // Text starting with = + - @ (or tab / CR) runs as a formula in Excel and Sheets. Numbers stay numbers.
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return rows.map((r) => r.map(cell).join(',')).join('\n')
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ReportsPage() {
  const { data, placeOf } = useGrower()
  const { can, workspace } = useSession()
  const { t } = useT()
  const who = useWho()
  const [period, setPeriod] = useState<Period>('30')
  const since = period === 'all' ? '0000-00-00' : isoDaysAgo(Number(period))
  const cyc = (id: string) => data.cycles.find((c) => c.id === id)
  const where = (id: string) => { const c = cyc(id); const p = c && placeOf(c); return p ? [p.facilityName, p.roomName, p.zoneName] : ['', '', ''] }
  const harvests = data.harvests.filter((h) => h.harvestedOn >= since)
  const health = data.health.filter((h) => h.observedOn >= since)
  const care = data.care.filter((c) => c.doneAt && c.doneAt.slice(0, 10) >= since)
  const cycles = data.cycles.filter((c) => c.plantingDate >= since || !c.endedOn || c.endedOn >= since)
  const byCrop = Object.entries(harvests.reduce<Record<string, number>>((m, h) => { const n = cyc(h.cycleId)?.presetName ?? ''; m[n] = (m[n] ?? 0) + h.weightG; return m }, {})).sort((a, b) => b[1] - a[1])
  const slug = `${(workspace?.name ?? 'verdant').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayISO()}`

  const files = [
    { key: 'harvests', label: 'Harvests', n: harvests.length, make: () => csv([['date', 'crop', 'cycle', 'facility', 'room', 'zone', 'weight_g', 'plants', 'grade', 'recorded_by', 'note'],
      ...harvests.map((h) => [h.harvestedOn, cyc(h.cycleId)?.presetName, cyc(h.cycleId)?.name, ...where(h.cycleId), h.weightG, h.plantCount, h.grade, who(data.names, h.recordedBy), h.note])]) },
    { key: 'cycles', label: 'Growing cycles', n: cycles.length, make: () => csv([['crop', 'name', 'facility', 'room', 'zone', 'plants', 'planted', 'status', 'ended', 'harvested_g'],
      ...cycles.map((c) => [c.presetName, c.name, ...where(c.id), c.plantCount, c.plantingDate, c.status, c.endedOn, data.harvests.filter((h) => h.cycleId === c.id).reduce((s, h) => s + h.weightG, 0)])]) },
    { key: 'health', label: 'Health checks', n: health.length, make: () => csv([['date', 'crop', 'facility', 'room', 'zone', 'condition', 'symptoms', 'air_temp_c', 'humidity_pct', 'ph', 'ec_ms', 'water_temp_c', 'height_cm', 'leaf_count', 'recorded_by', 'note'],
      ...health.map((h) => [h.observedOn, cyc(h.cycleId)?.presetName, ...where(h.cycleId), h.condition, h.symptoms.join(' '), h.airTempC, h.humidityPct, h.ph, h.ecMs, h.waterTempC, h.heightCm, h.leafCount, who(data.names, h.recordedBy), h.note])]) },
    { key: 'care', label: 'Completed care tasks', n: care.length, make: () => csv([['done_at', 'due', 'task', 'crop', 'facility', 'room', 'zone', 'done_by'],
      ...care.map((c) => [c.doneAt, c.dueOn, c.taskKey === 'custom' ? c.title : c.taskKey.split(':')[0], cyc(c.cycleId)?.presetName, ...where(c.cycleId), who(data.names, c.doneBy)])]) },
  ]
  const mayExport = can('report.export')
  return (
    <div className="space-y-8">
      <PageHeader title={t('Reports')} lede={t('Download production records as CSV files for a spreadsheet or your accountant.')}>
        <label className="flex items-center gap-2 text-[12.5px] text-ink-2">{t('Period')}
          <select className="field h-9 w-auto" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
            <option value="30">{t('Last 30 days')}</option><option value="90">{t('Last 90 days')}</option><option value="365">{t('Last 12 months')}</option><option value="all">{t('All time')}</option>
          </select>
        </label>
      </PageHeader>
      <section aria-labelledby="exp-h">
        <SectionTitle id="exp-h">{t('Exports')}</SectionTitle>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {files.map((f) => (
            <li key={f.key} className="flex items-center gap-3 rounded-md border border-line bg-paper px-4 py-3">
              <div className="min-w-0 flex-1"><p className="text-[14px] font-semibold">{t(f.label)}</p><p className="text-[12.5px] text-ink-3">{t('{n} rows', { n: f.n })}</p></div>
              <button className="btn btn-ghost h-9" disabled={!mayExport || f.n === 0} onClick={() => download(`${slug}-${f.key}.csv`, f.make())}><Download className="size-4" />CSV</button>
            </li>
          ))}
        </ul>
        {!mayExport && <p className="mt-2 text-[12.5px] text-ink-3">{t('Your role cannot export reports.')}</p>}
      </section>
      <section aria-labelledby="sum-h">
        <SectionTitle id="sum-h">{t('Harvest by crop')}</SectionTitle>
        {byCrop.length === 0 ? <p className="border-y border-line py-5 text-[13px] text-ink-3">{t('Nothing harvested in this period.')}</p> : (
          <table className="w-full max-w-xl text-left text-[13px]">
            <tbody className="divide-y divide-line border-y border-line">
              {byCrop.map(([n, g]) => <tr key={n}><td className="py-2.5 font-medium">{t(n)}</td><td className="num py-2.5 text-right">{(g / 1000).toLocaleString(undefined, { maximumFractionDigits: 2 })} kg</td></tr>)}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
