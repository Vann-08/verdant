import { useMemo, useState, type FormEvent } from 'react'
import { Check, Droplets, FlaskConical, ListChecks, Plus, Search, SunMedium, Trash2, Wheat, type LucideIcon } from 'lucide-react'
import { useGrower } from '../../store/GrowerStore'
import { useSession } from '../../app/SessionProvider'
import { PageHeader, SectionTitle } from '../../components/ui/primitives'
import { useToast } from '../../components/ui/Toast'
import { careList, type CareItem } from '../../lib/care'
import { fmtDate } from '../../lib/horticulture'
import { useT } from '../../i18n'
import { CyclePicker, Field, GrowerGate, NoCycles, shiftISO, todayISO, useCanIn, useCycleLabel } from './shared'

const ICON: Record<CareItem['kind'], LucideIcon> = { water: Droplets, feed: FlaskConical, light: SunMedium, check: Search, harvest: Wheat, custom: ListChecks }
const LOOK_BACK = 3
const LOOK_AHEAD = 7

export default function Care() {
  return <GrowerGate><CarePage /></GrowerGate>
}

function CarePage() {
  const { data, presetOf } = useGrower()
  const { holds } = useSession()
  const { t } = useT()
  const [adding, setAdding] = useState(false)
  const today = todayISO()
  const active = useMemo(() => data.cycles.filter((c) => c.status === 'active'), [data.cycles])
  const items = useMemo(
    () => careList(active.filter((c) => presetOf(c)), data.care, (c) => presetOf(c)!, shiftISO(today, -LOOK_BACK), shiftISO(today, LOOK_AHEAD)),
    [active, data.care, presetOf, today],
  )
  const overdue = items.filter((i) => i.due < today && !i.done)
  const todays = items.filter((i) => i.due === today)
  const upcoming = items.filter((i) => i.due > today)
  const left = todays.filter((i) => !i.done).length + overdue.length

  if (active.length === 0) return (
    <div>
      <PageHeader title={t('Care Schedule')} />
      <NoCycles body="Reminders for watering, feeding, light changes and check-ups appear here once something is growing." />
    </div>
  )
  return (
    <div className="space-y-8">
      <PageHeader title={t('Care Schedule')}
        lede={left ? t('{n} things to do today, across {c} growing cycles.', { n: left, c: active.length }) : t('All done for today. Next reminders are below.')}>
        {holds('task.assign') && !adding && <button className="btn btn-ghost" onClick={() => setAdding(true)}><Plus className="size-4" />{t('Add a task')}</button>}
      </PageHeader>
      {adding && <AddTask onDone={() => setAdding(false)} />}
      {overdue.length > 0 && <CareGroup id="overdue" title={t('Overdue')} aside={t('Last {n} days', { n: LOOK_BACK })} items={overdue} tone="warn" />}
      <CareGroup id="today" title={t('Today')} aside={fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })} items={todays} empty={t('Nothing due today.')} />
      <CareGroup id="upcoming" title={t('Next {n} days', { n: LOOK_AHEAD })} items={upcoming} empty={t('Nothing planned for the coming week.')} showDate />
      <p className="text-[12.5px] text-ink-3">{t('Reminders come from each plant preset: water every 2 days, nutrients weekly from the vegetative phase, a light change when the phase changes and a weekly check-up.')}</p>
    </div>
  )
}

export function CareGroup({ id, title, aside, items, empty, showDate, tone }: { id: string; title: string; aside?: string; items: CareItem[]; empty?: string; showDate?: boolean; tone?: 'warn' }) {
  return (
    <section aria-labelledby={`${id}-h`}>
      <SectionTitle id={`${id}-h`} aside={aside}>{title}</SectionTitle>
      {items.length === 0
        ? <p className="border-y border-line py-5 text-[13px] text-ink-3">{empty}</p>
        : <ul className={`divide-y divide-line overflow-hidden rounded-md border bg-paper ${tone === 'warn' ? 'border-warn/40' : 'border-line'}`}>{items.map((i) => <CareRow key={i.key} item={i} showDate={showDate || tone === 'warn'} />)}</ul>}
    </section>
  )
}

export function CareRow({ item, showDate }: { item: CareItem; showDate?: boolean }) {
  const { data, completeReminder, setTaskDone, removeCare } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const label = useCycleLabel()
  const canIn = useCanIn()
  const [busy, setBusy] = useState(false)
  const cycle = data.cycles.find((c) => c.id === item.cycleId)!
  const Icon = ICON[item.kind]
  const vars = item.vars.phase ? { ...item.vars, phase: t(String(item.vars.phase)).toLowerCase() } : item.vars
  const mayTick = canIn('task.complete', cycle)
  const mayDelete = item.kind === 'custom' && canIn('task.assign', cycle)
  const future = item.due > todayISO()

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    try { await f() } catch (e) { toast({ tone: 'error', title: t('Could not save'), body: t((e as Error).message) }) } finally { setBusy(false) }
  }
  const toggle = () => run(async () => {
    if (item.kind === 'custom') await setTaskDone(item.record!, !item.done)
    else if (item.done) await removeCare(item.record!)
    else { await completeReminder(cycle, item.key.split('|')[1], item.due); toast({ tone: 'success', title: t('Marked done'), body: t(item.title, vars) }) }
  })

  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <button onClick={toggle} disabled={!mayTick || busy || (future && !item.done)} role="checkbox" aria-checked={item.done}
        aria-label={item.done ? t('Mark not done') : t('Mark done')}
        title={future && !item.done ? t('Can be ticked off on the day') : undefined}
        className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-[4px] border transition-colors disabled:opacity-40 ${item.done ? 'border-botanical bg-botanical text-ivory' : 'border-line-2 bg-ivory hover:border-botanical'}`}>
        {busy ? <span className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent" /> : item.done && <Check className="size-4" strokeWidth={2.5} />}
      </button>
      <Icon className={`mt-1 size-4 shrink-0 ${item.done ? 'text-ink-3' : 'text-botanical'}`} strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        <p className={`text-[13.5px] font-semibold ${item.done ? 'text-ink-3 line-through' : 'text-ink'}`}>{item.kind === 'custom' ? item.title : t(item.title, vars)}</p>
        {item.detail && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-2">{t(item.detail, vars)}</p>}
        <p className="mt-1 text-[12px] text-ink-3">{label(cycle)}{showDate ? ` · ${fmtDate(item.due, { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}</p>
      </div>
      {mayDelete && (
        <button className="mt-0.5 rounded p-1 text-ink-3 hover:text-crit" disabled={busy} onClick={() => run(() => removeCare(item.record!))} aria-label={t('Delete task')}><Trash2 className="size-4" /></button>
      )}
    </li>
  )
}

function AddTask({ onDone }: { onDone: () => void }) {
  const { data, addTask } = useGrower()
  const { t } = useT()
  const toast = useToast()
  const canIn = useCanIn()
  const cycles = data.cycles.filter((c) => c.status === 'active' && canIn('task.assign', c))
  const [cycleId, setCycleId] = useState(cycles[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [due, setDue] = useState(todayISO())
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const c = cycles.find((x) => x.id === cycleId)
    if (!c || !title.trim() || !due) return
    setBusy(true)
    try { await addTask(c, title.trim(), due); toast({ tone: 'success', title: t('Task added') }); onDone() }
    catch (err) { toast({ tone: 'error', title: t('Could not add the task'), body: t((err as Error).message) }) }
    finally { setBusy(false) }
  }
  if (cycles.length === 0) return null
  return (
    <form onSubmit={submit} className="grid grid-cols-1 items-end gap-3 rounded-md border border-line bg-paper p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1fr)_auto]">
      <Field label={t('Task')}><input autoFocus required maxLength={200} className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('e.g. Clean the reservoir')} /></Field>
      <CyclePicker cycles={cycles} value={cycleId} onChange={setCycleId} label={t('For')} />
      <Field label={t('Due')}><input type="date" className="field num" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      <div className="flex gap-2">
        <button type="button" className="btn btn-ghost" onClick={onDone}>{t('Cancel')}</button>
        <button className="btn btn-primary" disabled={busy || !title.trim()}>{t('Add')}</button>
      </div>
    </form>
  )
}
